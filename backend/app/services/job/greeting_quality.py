# SPDX-License-Identifier: Apache-2.0
"""招呼语的确定性质量检查（零模型调用）。

生成招呼语后先跑这里：模板套话、主动送资料承诺、整段照抄 JD、学历/届别泄露、
格式或长度不合格、指定项目缺失，六类问题都能在本地判定。它只用于**修订或选择
更优草稿**，不改变用户最终看到的事实；所有判断都基于传入文本，不读取数据库、
不记录个人信息。
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Literal

from .greeting_profile_context import extract_explicit_jd_matched_tools, mentions_tool

__all__ = ["GreetingIssue", "inspect_greeting"]


@dataclass(frozen=True)
class GreetingIssue:
    """一条招呼语缺陷（``hard`` 必须修订，``soft`` 只建议优化）。"""

    code: str
    message: str
    severity: Literal["hard", "soft"]


#: 常见 AI 群发套话。保留最短的 "比较对应" / "很感兴趣"：即使前面换了主语，
#: 这两个短语仍然会暴露模板感。
_TEMPLATE_CLICHES: tuple[str, ...] = (
    "认真看了贵司",
    "和我的项目经历比较对应",
    "比较对应",
    "简历已附",
    "很感兴趣",
    "尊敬的领导",
    "期待您的回复",
)

#: 主动承诺展示/分享/发送资料。约聊导向的招呼语不该靠"送资料"换回复：
#: 它既暴露不确定感，也容易让 HR 觉得重点是作品而不是岗位匹配。
_UNWANTED_SHARE_RE = re.compile(
    r"(?:分享|发送|发给您?|发您|展示|演示|提供).{0,12}"
    r"(?:演示|工作流|提示词|成片|作品|细节|Demo|demo|代码|源码|链接)"
    r"|(?:愿意分享|可以分享|把.{0,12}(?:发给您|发您)|发给您?上手看看|上手看看)"
)

#: 「...」与 “...” 内的整段 JD 搬运判定。
_QUOTE_RE = re.compile(r"「([^」]*)」|“([^”]*)”")

#: 学历、届别与在校身份词。届别同时覆盖 "26届" / "2026届" / "26 届"。
_EDUCATION_RE = re.compile(
    r"(?:本科|硕士|博士|研究生|专科|学士|应届|毕业|就读于?|学院|大学|学历|"
    r"(?:(?:19|20)\d{2}|\d{2})\s*届)"
)

#: 分点符号：行首或句间出现 "1." / "- " / "•" 等。
_BULLET_RE = re.compile(r"(?:^|[。；;！？\n])\s*(?:\d+[.、)]|[-•·])\s*")

#: 常见 emoji 区段（含变体选择符）。不追求穷举，覆盖聊天里最常见的表情即可。
_EMOJI_RE = re.compile(r"[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]")

#: 项目名末尾的括号副标题：``项目名（说明）`` -> ``项目名``。
_PROJECT_SUBTITLE_RE = re.compile(r"\s*[（(][^（）()]*[）)]\s*$")


def _template_cliche_issue(text: str) -> GreetingIssue | None:
    hits = [phrase for phrase in _TEMPLATE_CLICHES if phrase in text]
    if not hits:
        return None
    return GreetingIssue(
        code="template_cliche",
        message=f"出现模板套话：{'、'.join(hits)}；换成具体事实和自然表达",
        severity="hard",
    )


def _unwanted_share_offer_issue(text: str) -> GreetingIssue | None:
    if not _UNWANTED_SHARE_RE.search(text):
        return None
    return GreetingIssue(
        code="unwanted_share_offer",
        message="不要主动承诺分享或发送演示、工作流、提示词、Demo 或细节；改为结合贵司具体业务方向自然收尾促成沟通",
        severity="hard",
    )


def _jd_quote_dump_issue(text: str) -> GreetingIssue | None:
    for match in _QUOTE_RE.finditer(text):
        quoted = match.group(1) if match.group(1) is not None else match.group(2)
        if quoted is None:
            continue
        if len(quoted) > 18 or quoted.count("、") >= 2:
            return GreetingIssue(
                code="jd_quote_dump",
                message="引号内是整段 JD 转述；改为用自己的话说清对得上的点",
                severity="hard",
            )
    return None


def _education_context_fragments(
    job_payload_data: dict[str, Any] | None,
    focus_project: str,
) -> set[str]:
    """收集岗位字段/项目名中「含学历词但不是学历词本身」的片段。

    公司名可能叫「星河学院科技有限公司」、项目名可能叫「学院风内容项目」；这些
    片段本身不是候选人的学历信息。把它们从待检文本里剥掉再查，避免误杀；但裸的
    「学院」「大学」仍会保留下来，真正写了学历时照样能命中。
    """
    values: list[str] = []
    if isinstance(job_payload_data, dict):
        values.extend(str(job_payload_data.get(key) or "") for key in ("company", "title"))
    values.append(str(focus_project or ""))

    fragments: set[str] = set()
    for value in values:
        lowered = value.casefold()
        size = len(lowered)
        for start in range(size):
            for end in range(start + 2, size + 1):
                piece = lowered[start:end]
                if _EDUCATION_RE.search(piece) and not _EDUCATION_RE.fullmatch(piece):
                    fragments.add(piece)
    return fragments


def _without_context_fragments(
    text: str,
    job_payload_data: dict[str, Any] | None,
    focus_project: str,
) -> str:
    cleaned = text.casefold()
    fragments = _education_context_fragments(job_payload_data, focus_project)
    # 先剥长片段再剥短片段，避免短片段先替换后长片段已经对不上。
    for fragment in sorted(fragments, key=len, reverse=True):
        if fragment:
            cleaned = cleaned.replace(fragment, "")
    return cleaned


def _education_leak_issue(
    text: str,
    job_payload_data: dict[str, Any] | None,
    focus_project: str,
) -> GreetingIssue | None:
    cleaned = _without_context_fragments(text, job_payload_data, focus_project)
    match = _EDUCATION_RE.search(cleaned)
    if match is None:
        return None
    return GreetingIssue(
        code="education_or_cohort_leak",
        message=f"出现学历或届别信息「{match.group(0)}」；这类信息留给简历",
        severity="hard",
    )


def _format_or_length_issues(text: str) -> list[GreetingIssue]:
    problems: list[str] = []
    hard = False
    if "\n" in text or "\r" in text:
        problems.append("包含换行")
        hard = True
    if _BULLET_RE.search(text):
        problems.append("包含分点符号")
        hard = True
    if "!" in text or "！" in text:
        problems.append("包含感叹号")
        hard = True
    if _EMOJI_RE.search(text):
        problems.append("包含 emoji")
        hard = True

    length = len(text.strip())
    if length < 85:
        problems.append(f"长度不足 85 字（{length} 字）")
        hard = True
    elif length > 220:
        problems.append(f"长度超过 220 字（{length} 字）")
        hard = True

    if hard:
        return [
            GreetingIssue(
                code="format_or_length",
                message="；".join(problems) or "格式或长度不合格",
                severity="hard",
            )
        ]
    if 186 <= length <= 220:
        return [
            GreetingIssue(
                code="format_or_length",
                message=f"长度 {length} 字，建议精简到 185 字以内",
                severity="soft",
            )
        ]
    return []


def _core_project_name(focus_project: str) -> str:
    core = focus_project.strip()
    while True:
        stripped = _PROJECT_SUBTITLE_RE.sub("", core).strip()
        if stripped == core:
            return core
        core = stripped


def _focus_project_issue(
    text: str,
    focus_project: str,
    resume_text: str,
) -> GreetingIssue | None:
    if not focus_project.strip():
        return None
    core = _core_project_name(focus_project)
    if not core:
        return None
    if resume_text.strip() and core.casefold() not in resume_text.casefold():
        # 用户指定的项目根本不在简历里：提示词已要求忽略这个名字，不能反过来
        # 把模型没写它判成缺陷。
        return None
    if core.casefold() in text.casefold():
        return None
    return GreetingIssue(
        code="focus_project_missing",
        message=f"指定项目「{core}」没有出现在招呼语里",
        severity="hard",
    )


def _jd_tool_omitted_issue(
    text: str,
    job_payload_data: dict[str, Any] | None,
    resume_text: str,
    profile_highlights: str,
) -> GreetingIssue | None:
    """JD 点名且用户真实掌握的工具，一个都没写出来时判硬缺陷。"""
    matched = extract_explicit_jd_matched_tools(
        job_payload_data, resume_text, profile_highlights
    )
    if not matched:
        return None
    if any(mentions_tool(text, name) for name in matched):
        return None
    return GreetingIssue(
        code="jd_tool_omitted",
        message=(
            f"JD 明确要求且你真实掌握的工具（{'、'.join(matched[:3])}）在招呼语里一个都没写出；"
            "请直接写出其中最核心的 1–3 个工具原名，不要只写泛称"
        ),
        severity="hard",
    )


def inspect_greeting(
    text: str,
    *,
    job_payload_data: dict[str, Any] | None = None,
    focus_project: str = "",
    resume_text: str = "",
    profile_highlights: str = "",
    with_salutation: bool = True,
) -> list[GreetingIssue]:
    """对一版招呼语做六类确定性检查，返回全部缺陷（可能为空）。"""
    raw = text or ""
    issues: list[GreetingIssue] = []
    template_issue = _template_cliche_issue(raw)
    if template_issue is not None:
        issues.append(template_issue)
    share_offer_issue = _unwanted_share_offer_issue(raw)
    if share_offer_issue is not None:
        issues.append(share_offer_issue)
    quote_issue = _jd_quote_dump_issue(raw)
    if quote_issue is not None:
        issues.append(quote_issue)
    education_issue = _education_leak_issue(raw, job_payload_data, focus_project)
    if education_issue is not None:
        issues.append(education_issue)
    issues.extend(_format_or_length_issues(raw))
    project_issue = _focus_project_issue(raw, focus_project, resume_text)
    if project_issue is not None:
        issues.append(project_issue)
    tool_issue = _jd_tool_omitted_issue(raw, job_payload_data, resume_text, profile_highlights)
    if tool_issue is not None:
        issues.append(tool_issue)
    # with_salutation 目前不改变检查口径：开/关只影响第 1 句是否带「您好，」，
    # 长度与六类缺陷的判定一致。保留参数是为了与生成调用方的签名对齐。
    _ = with_salutation
    return issues
