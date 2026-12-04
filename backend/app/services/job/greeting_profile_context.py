# SPDX-License-Identifier: Apache-2.0
"""招呼语的个人工具证据：JD 与资料库双向命中，只补真实存在的工具与特长。

**不编造**：只有 JD 与用户证据都出现过的工具才召回；**不刷屏**：最多 8 条、总长 600 字。只读 ``profile.skills``，不碰学历与联系方式。
"""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from ..profile.ai_profile import load_ai_profile

__all__ = [
    "build_profile_highlights",
    "extract_explicit_jd_matched_tools",
    "is_ai_coding_or_fde_job",
    "mentions_tool",
]

# 高信号具体工具；长词在前，避免 "Claude" 抢先命中 "Claude Code" 的场景。
_HIGH_SIGNAL_TOOLS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Claude Code", ("claude code",)),
    ("Claude", ("claude",)),
    ("Codex", ("codex",)),
    ("OpenCode", ("opencode", "open code")),
    ("WorkBuddy", ("workbuddy", "work buddy")),
    ("Agent Skills", ("agent skills", "agent skill")),
    ("Cursor", ("cursor",)),
    ("Windsurf", ("windsurf",)),
    ("Cline", ("cline",)),
    ("GitHub Copilot", ("github copilot", "copilot")),
    ("MCP", ("mcp",)),
    ("ComfyUI", ("comfyui",)),
    ("n8n", ("n8n",)),
    ("Dify", ("dify",)),
    ("Coze", ("coze", "扣子")),
    ("LangChain", ("langchain",)),
    ("LangGraph", ("langgraph",)),
    ("FastGPT", ("fastgpt",)),
    ("Playwright", ("playwright",)),
    ("Remotion", ("remotion",)),
    ("Midjourney", ("midjourney",)),
    ("飞书多维表格", ("飞书多维表格", "多维表格")),
    ("影刀RPA", ("影刀", "rpa")),
)

_ALIASES_BY_NAME = {name: aliases for name, aliases in _HIGH_SIGNAL_TOOLS}
# AI 编码 / FDE 岗位的强信号工具。
_AI_CODING_TOOL_ALIASES: tuple[str, ...] = (
    "codex",
    "claude code",
    "cursor",
    "workbuddy",
    "work buddy",
    "opencode",
    "open code",
    "windsurf",
    "cline",
    "aider",
    "agent skills",
    "agent skill",
)

_PROFILE_AI_CODING_ALIASES: tuple[str, ...] = (
    "codex",
    "claude code",
    "claude",
    "opencode",
    "open code",
    "workbuddy",
    "work buddy",
    "agent skills",
    "agent skill",
    "mcp",
    "cursor",
)

# 与 JD 共享的具体技术词（优先级 1 召回用）。
_TECH_TERMS: tuple[str, ...] = (
    "mcp",
    "rag",
    "function calling",
    "prompt",
    "playwright",
    "sql",
    "api",
    "http",
    "json",
    "schema",
    "低代码",
    "工作流",
    "python",
    "react",
    "vue",
    "agent",
    "智能体",
    "comfyui",
    "ffmpeg",
    "remotion",
    "typescript",
    "nextjs",
)

_AI_CODING_PHRASES: tuple[str, ...] = (
    "ai编码",
    "ai 编码",
    "ai编程",
    "ai 编程",
    "vibe coding",
    "ai工具内部落地",
    "ai 工具内部落地",
    "人效翻倍",
)

_ASCII_WORD_CHARS = frozenset("abcdefghijklmnopqrstuvwxyz0123456789")
_HEADER = "与本岗位直接相关的个人真实工具与特长（来自用户资料库）："
_MAX_ITEMS = 8
_MAX_TOTAL_CHARS = 600


def _is_ascii(value: str) -> bool:
    return all(ord(char) < 128 for char in value)


def _alias_present(lowered: str, alias: str) -> bool:
    """ASCII 别名按词边界匹配，中文别名直接子串匹配。"""
    alias_lowered = alias.lower()
    if not alias_lowered:
        return False
    if not _is_ascii(alias_lowered):
        return alias_lowered in lowered
    start = 0
    while True:
        index = lowered.find(alias_lowered, start)
        if index < 0:
            return False
        before = lowered[index - 1] if index > 0 else ""
        after_index = index + len(alias_lowered)
        after = lowered[after_index] if after_index < len(lowered) else ""
        if before not in _ASCII_WORD_CHARS and after not in _ASCII_WORD_CHARS:
            return True
        start = index + 1


def _job_text(job_payload_data: dict[str, Any] | None) -> str:
    if not isinstance(job_payload_data, dict):
        return ""
    keys = ("title", "description", "requirements", "additional_info")
    return "\n".join(str(job_payload_data.get(key) or "") for key in keys)


def _match_tool_names(text: str) -> list[str]:
    """按工具表顺序返回命中的具体工具名（Claude Code 吸收孤立 Claude）。"""
    lowered = (text or "").lower()
    hits = [
        name
        for name, aliases in _HIGH_SIGNAL_TOOLS
        if any(_alias_present(lowered, alias) for alias in aliases)
    ]
    return [name for name in hits if name != "Claude"] if "Claude Code" in hits else hits


def mentions_tool(text: str, canonical_name: str) -> bool:
    """文本是否点到了某个具体工具名（大小写不敏感，复用别名口径）。"""
    lowered = (text or "").lower()
    aliases = _ALIASES_BY_NAME.get(canonical_name)
    if not aliases:
        return False
    if any(_alias_present(lowered, alias) for alias in aliases):
        return True
    # 招呼语写到家族名（Claude）也算点出了 Claude Code，总比空泛统称具体。
    return canonical_name == "Claude Code" and _alias_present(lowered, "claude")


def is_ai_coding_or_fde_job(job_payload_data: dict[str, Any] | None) -> bool:
    """JD 是否明确要求 AI 编码工具、FDE 或 AI 工具内部落地。"""
    lowered = _job_text(job_payload_data).lower()
    if not lowered:
        return False
    if _alias_present(lowered, "fde") or "前沿部署" in lowered:
        return True
    if any(_alias_present(lowered, alias) for alias in _AI_CODING_TOOL_ALIASES):
        return True
    return any(phrase in lowered for phrase in _AI_CODING_PHRASES)


def extract_explicit_jd_matched_tools(
    job_payload_data: dict[str, Any] | None,
    *evidence_texts: str,
) -> list[str]:
    """JD 明确提到、且用户证据里真实存在的工具名（保序去重，最多 6 个）。"""
    jd_names = set(_match_tool_names(_job_text(job_payload_data)))
    evidence_names = set(_match_tool_names("\n".join(str(t or "") for t in evidence_texts)))
    if "Claude" in jd_names and "Claude Code" in evidence_names:
        # JD 只写家族名、证据写的是具体版本：按具体版本名计命中。
        jd_names.discard("Claude")
        jd_names.add("Claude Code")
    matched = [
        name for name, _ in _HIGH_SIGNAL_TOOLS if name in jd_names and name in evidence_names
    ]
    return matched[:6]


def _skill_texts(profile: Any) -> list[str]:
    texts: list[str] = []
    for skill in getattr(profile, "skills", None) or []:
        name = skill.get("name", "") if isinstance(skill, dict) else getattr(skill, "name", "")
        text = str(name or "").strip()
        if text:
            texts.append(text)
    return texts


def build_profile_highlights(db: Session, job_payload_data: dict[str, Any] | None) -> str:
    """按 JD 从个人资料库精准召回真实工具与特长；无命中返回空串。"""
    try:
        profile = load_ai_profile(db)
    except Exception:  # noqa: BLE001 - 资料库异常不能中断招呼语主流程
        return ""
    items = _skill_texts(profile)
    if not items:
        return ""
    jd_text = _job_text(job_payload_data).lower()
    jd_tools = [
        alias for name in _match_tool_names(jd_text) for alias in _ALIASES_BY_NAME.get(name, ())
    ]
    jd_terms = [term for term in _TECH_TERMS if _alias_present(jd_text, term)]
    ai_job = is_ai_coding_or_fde_job(job_payload_data)
    lowered_items = [item.lower() for item in items]
    selected: list[str] = []
    seen: set[str] = set()
    for priority in (1, 2, 3):
        for item, lowered in zip(items, lowered_items, strict=True):
            if item in seen:
                continue
            if priority == 1:
                hit = any(_alias_present(lowered, alias) for alias in jd_tools)
            elif priority == 2:
                hit = ai_job and any(
                    _alias_present(lowered, alias) for alias in _PROFILE_AI_CODING_ALIASES
                )
            else:
                hit = any(_alias_present(lowered, term) for term in jd_terms)
            if hit:
                seen.add(item)
                selected.append(item)
    lines: list[str] = []
    total = len(_HEADER)
    for item in selected:
        line = f"- {item}"
        if len(lines) >= _MAX_ITEMS or total + len(line) + 1 > _MAX_TOTAL_CHARS:
            break
        lines.append(line)
        total += len(line) + 1
    return f"{_HEADER}\n" + "\n".join(lines) if lines else ""
