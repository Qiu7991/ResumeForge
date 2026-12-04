# SPDX-License-Identifier: Apache-2.0
"""招呼语的个人工具证据：双向命中、资料库召回、提示词注入与定向修订。

全部使用「示例」前缀的虚构公司、岗位与技能，不出现真实个人信息。
"""

from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace

from app.services.job.greeting_generator import build_greeting_messages, generate_greeting
from app.services.job.greeting_profile_context import (
    build_profile_highlights,
    extract_explicit_jd_matched_tools,
)
from app.services.job.greeting_quality import inspect_greeting

_JD = {
    "title": "AI 编码工程师",
    "description": "需要 Codex 与 Claude Code 完成端到端交付。",
}
_RESUME = "示例简历：Codex、Claude Code、Agent Skills。"


def test_extract_tools_requires_both_jd_and_evidence():
    """只有 JD 与用户证据同时出现的工具才算命中。"""
    job = {
        "title": "AI 编码工程师",
        "description": "需要 Codex、Claude Code 与 WorkBuddy 交付经验。",
    }
    evidence = "示例简历：Codex、Claude Code、WorkBuddy、ComfyUI。"
    matched = extract_explicit_jd_matched_tools(job, evidence)

    assert matched == ["Claude Code", "Codex", "WorkBuddy"]
    assert "Claude" not in matched

    # JD 提了 Cursor，但用户证据里没有：绝不命中。
    cursor_job = {"title": "内容运营", "description": "熟悉 Cursor 优先。"}
    assert "Cursor" not in extract_explicit_jd_matched_tools(
        cursor_job, "示例简历：内容选题与复盘。"
    )

    # 用户证据有 ComfyUI，但 JD 没提：绝不命中。
    comfy_job = {"title": "AI 编码工程师", "description": "负责 AI 编码工具落地。"}
    assert "ComfyUI" not in extract_explicit_jd_matched_tools(
        comfy_job, "示例简历：ComfyUI 工作流。"
    )


def test_build_profile_highlights_recalls_only_relevant_skills(db_session, monkeypatch):
    """20 多条技能里精准召回末尾的主力工具，且不读取学历与联系方式。"""
    skills = [SimpleNamespace(name=f"示例通用技能{i:02d}") for i in range(20)]
    skills.extend(
        SimpleNamespace(name=name)
        for name in ("Codex", "Claude Code", "OpenCode", "Agent Skills", "WorkBuddy")
    )
    profile = SimpleNamespace(
        name="示例候选人",
        phone="13800000000",
        educations=[SimpleNamespace(school="示例大学", major="示例专业")],
        skills=skills,
    )
    monkeypatch.setattr(
        "app.services.job.greeting_profile_context.load_ai_profile",
        lambda _db: profile,
    )

    job = {"title": "AI 编码工程师", "description": "负责 AI 编码工具与 Agent 工作流落地。"}
    text = build_profile_highlights(db_session, job)

    assert text.startswith("与本岗位直接相关的个人真实工具与特长（来自用户资料库）：")
    for name in ("Codex", "Claude Code", "OpenCode", "Agent Skills", "WorkBuddy"):
        assert f"- {name}" in text
    for private in ("示例大学", "示例专业", "13800000000", "示例候选人"):
        assert private not in text


def test_build_greeting_messages_injects_highlights_and_tool_hint():
    messages = build_greeting_messages(
        _JD,
        _RESUME,
        profile_highlights=(
            "与本岗位直接相关的个人真实工具与特长（来自用户资料库）：\n- Codex\n- Claude Code"
        ),
    )
    serialized = messages[-1]["content"].split("<GREETING_DATA>\n", 1)[1]
    payload = json.loads(serialized.rsplit("\n</GREETING_DATA>", 1)[0])
    assert "Codex" in payload["profile_highlights"]

    system = messages[0]["content"]
    assert "本岗位命中的真实工具名" in system
    assert "Claude Code" in system
    assert "AI 编码 / FDE 岗位开场特例" in system

    # 普通内容运营岗：不触发 AI/FDE 开场特例，也不点名工具。
    plain = build_greeting_messages(
        {"title": "内容运营", "description": "负责图文选题与数据复盘。"},
        "示例简历：内容运营。",
    )
    plain_system = plain[0]["content"]
    assert "本岗位命中的真实工具名" not in plain_system
    assert "AI 编码 / FDE 岗位开场特例" not in plain_system


def test_inspect_greeting_flags_missing_named_tools():
    draft = (
        "您好，我熟悉 AI 编码工具，能把需求梳理、方案设计和上线验证串成完整闭环。"
        "过往项目里我负责拆解任务、检查质量并沉淀可复用流程。"
        "关注贵司在示例业务场景上的推进节奏，希望有机会和您进一步沟通。"
    )
    issues = inspect_greeting(draft, job_payload_data=_JD, resume_text=_RESUME)

    assert any(issue.code == "jd_tool_omitted" and issue.severity == "hard" for issue in issues)

    fixed = draft.replace("AI 编码工具", "Codex")
    fixed_issues = inspect_greeting(fixed, job_payload_data=_JD, resume_text=_RESUME)
    assert not any(issue.code == "jd_tool_omitted" for issue in fixed_issues)


class _ScriptedProvider:
    """按调用顺序返回脚本化文本，统计模型调用次数。"""

    def __init__(self, replies: list[str]) -> None:
        self.replies = list(replies)
        self.calls = 0

    async def chat(self, _messages, thinking: bool = False) -> str:
        self.calls += 1
        return self.replies[min(self.calls - 1, len(self.replies) - 1)]


def test_generate_greeting_revises_when_named_tools_are_missing():
    first = (
        "您好，我在示例项目里负责需求梳理、流程设计和上线验证，能把零散环节串成稳定的交付链路。"
        "过往项目中我习惯先做小范围验证，再逐步补齐细节，保证每个环节都能复用。"
        "关注贵司在示例业务场景上的推进节奏，希望有机会进一步沟通。"
    )
    revised = (
        "您好，我用 Codex 和 Claude Code 把示例项目的需求梳理到交付验证串成闭环，"
        "能把零散环节做成稳定可复用的流程。在示例项目中我负责需求拆解与质量检查，"
        "形成了可复用的交付节奏。关注贵司在示例业务场景上的推进，希望有机会和您进一步沟通。"
    )
    provider = _ScriptedProvider([first, revised])

    result = asyncio.run(generate_greeting(provider, _JD, _RESUME))

    assert provider.calls == 2
    assert "Codex" in result
    assert "Claude Code" in result
