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
    "这个岗位强调用户研究与原型设计，这两块我在智能文档助手里都实际做过。"
    "项目里我先梳理使用场景和痛点，再设计关键流程与可交互 Demo，最后按反馈迭代。"
    "我习惯把模糊需求拆成可验证的小步骤。"
    "如果方便，我愿意分享演示和细节。"
)


def test_qualified_human_like_sample_has_no_issues() -> None:
    assert inspect_greeting(_GOOD_GREETING) == []


def test_template_cliche_is_hard_issue() -> None:
    issues = inspect_greeting("您好，认真看了贵司的岗位 JD。")
    assert any(issue.code == "template_cliche" and issue.severity == "hard" for issue in issues)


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
        "您好，" + "做" * 201,
    ],
)
def test_format_or_length_is_hard_issue(text: str) -> None:
    issues = inspect_greeting(text)
    assert any(issue.code == "format_or_length" and issue.severity == "hard" for issue in issues)


def test_length_between_171_and_200_is_soft_issue() -> None:
    text = "您好，" + "做" * 168
    assert len(text) == 171
    issues = inspect_greeting(text)
    assert [(issue.code, issue.severity) for issue in issues] == [("format_or_length", "soft")]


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
        self.calls: list[list[dict[str, str]]] = []

    async def chat(self, messages: list[dict], *, thinking: bool = True) -> str:
        self.calls.append(messages)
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


@pytest.mark.asyncio
async def test_generate_greeting_revises_once_and_returns_the_better_draft() -> None:
    first = "您好，认真看了贵司的岗位 JD。"
    provider = _ScriptedProvider([first, _GOOD_GREETING])

    result = await generate_greeting(provider, {"title": "产品专员"}, "")

    assert result == _GOOD_GREETING
    assert len(provider.calls) == 2
    assert "必须处理的缺陷" in provider.calls[1][-1]["content"]
    assert "template_cliche" in provider.calls[1][-1]["content"]


@pytest.mark.asyncio
async def test_generate_greeting_falls_back_to_first_when_revision_raises() -> None:
    first = "您好，认真看了贵司的岗位 JD。"
    provider = _ScriptedProvider([first, LLMError("修订请求失败", retryable=True)])

    result = await generate_greeting(provider, {"title": "产品专员"}, "")

    assert result == first
    assert len(provider.calls) == 2


def test_greeting_quality_exports_inspect_function() -> None:
    from app.services.job import greeting_quality

    assert "inspect_greeting" in greeting_quality.__all__
    assert "GreetingIssue" in greeting_quality.__all__
