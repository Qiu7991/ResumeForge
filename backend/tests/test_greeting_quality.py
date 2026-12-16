# SPDX-License-Identifier: Apache-2.0
"""招呼语质量检查与自动修订的离线测试。"""

from __future__ import annotations

import pytest
from app.schemas.setting import LLMConfig
from app.services.job.greeting_generator import generate_greeting
from app.services.job.greeting_quality import inspect_greeting
from app.services.llm.base import BaseLLMProvider, LLMError

_GOOD_GREETING = (
    "您好，做过需求梳理到上线验证的产品闭环。"
    "这个岗位强调用户研究与原型设计，我在智能文档助手里都实际跑通过。"
    "项目里我先梳理使用场景和痛点，再设计关键流程与可交互 Demo，最后按反馈迭代。"
    "我习惯先用低成本原型验证关键假设，再推进细节。"
    "关注贵司在需求协同场景上的体验优化，希望有机会和您进一步沟通。"
)

#: 正向收尾（结合对方具体业务方向 + 约聊），用来钉住"它不再被当成套话"。
_BUSINESS_DIRECTION_ENDING = (
    "关注贵司在电商视觉出图与短视频脚本上的 AI 提效探索，希望有机会和您进一步沟通。"
)


def test_qualified_human_like_sample_has_no_issues() -> None:
    assert 85 <= len(_GOOD_GREETING) <= 185
    assert inspect_greeting(_GOOD_GREETING) == []


@pytest.mark.parametrize(
    "text",
    [
        "您好，认真看了贵司的岗位 JD。",
        "您好，我的项目经历和岗位比较对应。",
    ],
)
def test_template_cliche_is_hard_issue(text: str) -> None:
    issues = inspect_greeting(text)
    assert any(issue.code == "template_cliche" and issue.severity == "hard" for issue in issues)


def test_business_direction_ending_is_not_a_template_cliche() -> None:
    """结合具体业务方向收尾是规范写法，不能被当成套话误杀。"""
    issues = inspect_greeting(_BUSINESS_DIRECTION_ENDING)
    assert not any(issue.code == "template_cliche" for issue in issues)
    assert not any(issue.code == "unwanted_share_offer" for issue in issues)


@pytest.mark.parametrize(
    "text",
    [
        "如果方便，我愿意分享这套工作流和提示词细节。",
        "需要的话我可以把网站 Demo 发给您上手看看。",
    ],
)
def test_unwanted_share_offer_is_hard_issue(text: str) -> None:
    issues = inspect_greeting(text)
    offers = [issue for issue in issues if issue.code == "unwanted_share_offer"]
    assert [(issue.code, issue.severity) for issue in offers] == [("unwanted_share_offer", "hard")]
    assert offers[0].message == (
        "不要主动承诺分享或发送演示、工作流、提示词、Demo 或细节；"
        "改为结合贵司具体业务方向自然收尾促成沟通"
    )


@pytest.mark.parametrize(
    "text",
    [
        "您好，岗位要求「负责需求分析、原型设计、用户研究、上线验收」，我做过类似事情。",
        "您好，岗位写着“负责需求分析、原型设计、用户研究、上线验收”，我做过类似事情。",
    ],
)
def test_jd_quote_dump_is_hard_issue(text: str) -> None:
    issues = inspect_greeting(text)
    assert any(issue.code == "jd_quote_dump" and issue.severity == "hard" for issue in issues)


def test_education_and_cohort_leak_is_hard_issue() -> None:
    for text in (
        "您好，我是本科学历，做过需求梳理。",
        "您好，我是 26 届应届生，做过需求梳理。",
        "您好，我毕业于示例学院，做过需求梳理。",
    ):
        issues = inspect_greeting(text)
        assert any(
            issue.code == "education_or_cohort_leak" and issue.severity == "hard"
            for issue in issues
        )


@pytest.mark.parametrize(
    "text",
    [
        "您好，第一行。\n第二行。",
        "您好，先做需求梳理。\n1. 再做原型。",
        "您好，先做需求梳理。\n- 再做原型。",
        "您好，这个岗位很合适！",
        "您好，这个岗位很合适😀。",
        "您好，太短了。",
        "您好，" + "做" * 218,
    ],
)
def test_format_or_length_is_hard_issue(text: str) -> None:
    issues = inspect_greeting(text)
    assert any(issue.code == "format_or_length" and issue.severity == "hard" for issue in issues)


def test_length_between_186_and_220_is_soft_issue() -> None:
    text = "您好，" + "做" * 183
    assert len(text) == 186
    issues = inspect_greeting(text)
    assert [(issue.code, issue.severity) for issue in issues] == [("format_or_length", "soft")]
    assert "185 字以内" in issues[0].message


def test_length_around_85_and_185_has_no_issues() -> None:
    for total in (85, 185):
        text = "您好，" + "做" * (total - 3)
        assert len(text) == total
        assert not any(issue.code == "format_or_length" for issue in inspect_greeting(text))


def test_focus_project_missing_is_hard_issue() -> None:
    issues = inspect_greeting(_GOOD_GREETING, focus_project="另一个项目（演示）")
    assert any(
        issue.code == "focus_project_missing" and issue.severity == "hard" for issue in issues
    )


def test_company_name_with_college_word_does_not_trigger_education_leak() -> None:
    text = _GOOD_GREETING.replace("我在智能文档助手里", "我在星河学院项目里")
    issues = inspect_greeting(
        text,
        job_payload_data={"company": "星河学院科技有限公司", "title": "内容运营专员"},
    )
    assert not any(issue.code == "education_or_cohort_leak" for issue in issues)


def test_focus_project_with_college_word_does_not_trigger_education_leak() -> None:
    text = _GOOD_GREETING.replace("智能文档助手", "学院风内容项目")
    issues = inspect_greeting(
        text,
        job_payload_data={"company": "示例企业", "title": "内容运营专员"},
        focus_project="学院风内容项目（演示）",
    )
    assert not any(issue.code == "education_or_cohort_leak" for issue in issues)


def test_focus_project_missing_is_skipped_when_absent_from_resume() -> None:
    issues = inspect_greeting(
        _GOOD_GREETING,
        focus_project="另一个项目",
        resume_text="这份简历里没有那个项目。",
    )
    assert not any(issue.code == "focus_project_missing" for issue in issues)


class _ScriptedProvider(BaseLLMProvider):
    def __init__(self, responses: list[str | LLMError]):
        super().__init__(LLMConfig(base_url="http://fake", model="fake-model"))
        self.responses = responses
        self.flags: list[bool] = []
        self.calls: list[list[dict[str, str]]] = []

    async def chat(self, messages: list[dict], *, thinking: bool = True) -> str:
        self.calls.append(messages)
        self.flags.append(thinking)
        response = self.responses[min(len(self.calls) - 1, len(self.responses) - 1)]
        if isinstance(response, LLMError):
            raise response
        return response

    async def stream_chat(self, messages: list[dict]):  # pragma: no cover - 未用到
        yield ""


@pytest.mark.asyncio
async def test_generate_greeting_uses_one_call_when_first_draft_is_clean() -> None:
    provider = _ScriptedProvider([_GOOD_GREETING])

    result = await generate_greeting(provider, {"title": "产品专员"}, "")

    assert result == _GOOD_GREETING
    assert len(provider.calls) == 1
    assert provider.flags == [True]


@pytest.mark.asyncio
async def test_greeting_degrades_once_and_requests_plain_text() -> None:
    provider = _ScriptedProvider([LLMError("参数错误（HTTP 400）"), " ", _GOOD_GREETING])
    assert await generate_greeting(provider, {}, "") == _GOOD_GREETING
    assert provider.flags == [True, False, False]
    original, retry = provider.calls[-2:]
    assert [message["role"] for message in retry] == ["system", "user"]
    assert "禁止输出工具调用" not in original[-1]["content"]
    assert retry[-1]["content"].startswith(original[-1]["content"])
    assert "禁止输出工具调用" in retry[-1]["content"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("reason", "hint"),
    [("tool_calls", "工具调用"), ("length", "降低思考强度"), ("stop", "正文为空")],
)
async def test_empty_preview_reports_reason(reason: str, hint: str) -> None:
    from app.schemas.apply import GreetingPreviewRequest
    from app.services.apply.greeting_preview import GreetingPreviewPrep, run_greeting_preview
    from app.services.llm.usage import build_usage

    provider = _ScriptedProvider([" "])
    provider.last_usage = build_usage("fake", elapsed_ms=0, finish_reason=reason)
    result = await run_greeting_preview(
        GreetingPreviewPrep(provider=provider), GreetingPreviewRequest(job_id=1)
    )
    assert result.source == "default"
    assert hint in result.error
    assert provider.flags == [True, True]


@pytest.mark.asyncio
async def test_generate_greeting_revises_once_and_returns_the_better_draft() -> None:
    first = "您好，认真看了贵司的岗位 JD。"
    provider = _ScriptedProvider([first, _GOOD_GREETING])

    result = await generate_greeting(provider, {"title": "产品专员"}, "")

    assert result == _GOOD_GREETING
    assert len(provider.calls) == 2
    assert provider.flags == [True, True]
    assert "必须处理的缺陷" in provider.calls[1][-1]["content"]
    assert "template_cliche" in provider.calls[1][-1]["content"]


@pytest.mark.asyncio
async def test_generate_greeting_revises_away_a_share_offer() -> None:
    """首稿主动送资料时，必须触发单次修订并采用去掉承诺的修订稿。"""
    first = _GOOD_GREETING.replace(
        "关注贵司在需求协同场景上的体验优化，希望有机会和您进一步沟通。",
        "如果方便，我愿意分享这套工作流和提示词细节。",
    )
    provider = _ScriptedProvider([first, _GOOD_GREETING])

    result = await generate_greeting(provider, {"title": "产品专员"}, "")

    assert result == _GOOD_GREETING
    assert len(provider.calls) == 2
    revision_system = provider.calls[1][0]["content"]
    revision_user = provider.calls[1][-1]["content"]
    assert "unwanted_share_offer" in revision_user
    assert "不要主动承诺分享工作流、提示词、Demo 或细节" in revision_system


@pytest.mark.asyncio
async def test_generate_greeting_falls_back_to_first_when_revision_raises() -> None:
    first = "您好，认真看了贵司的岗位 JD。"
    provider = _ScriptedProvider([first, LLMError("修订请求失败", retryable=True)])

    result = await generate_greeting(provider, {"title": "产品专员"}, "")

    assert result == first
    assert len(provider.calls) == 2


@pytest.mark.asyncio
async def test_preview_handles_legacy_provider_without_exposing_internal_error() -> None:
    from app.schemas.apply import GreetingPreviewRequest
    from app.services.apply.greeting_preview import GreetingPreviewPrep, run_greeting_preview

    class LegacyProvider:
        async def chat(self, messages: list[dict]) -> str:
            raise RuntimeError("private details")

    result = await run_greeting_preview(
        GreetingPreviewPrep(provider=LegacyProvider(), default_greeting="fallback"),
        GreetingPreviewRequest(job_id=1),
    )
    assert result.greeting == "fallback"
    assert "生成异常" in result.error
    assert "private details" not in result.error


@pytest.mark.asyncio
async def test_greeting_does_not_repeat_rejected_parameter_fallback() -> None:
    provider = _ScriptedProvider([LLMError("参数错误（HTTP 400）")])
    with pytest.raises(LLMError, match="HTTP 400"):
        await generate_greeting(provider, {}, "")
    assert provider.flags == [True, False]


def test_greeting_quality_exports_inspect_function() -> None:
    from app.services.job import greeting_quality

    assert "inspect_greeting" in greeting_quality.__all__
    assert "GreetingIssue" in greeting_quality.__all__
