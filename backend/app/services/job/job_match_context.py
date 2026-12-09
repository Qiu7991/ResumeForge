# SPDX-License-Identifier: Apache-2.0
"""岗位匹配分析所需的个人资料与简历来源快照。

**唯一的取数口径**：`services.profile.ai_profile.load_ai_profile`——「我的资料」页
**当前选中的组** + **未隐藏字段**。单岗匹配、批量匹配、横向对比都走这里，因此三者看到
的资料永远一致；用户切组后新发起的分析自动跟随，已生成结论不受影响。

历史说明：F2 曾让三链外消费者读 `load_all_consumed_profile`（不按组限制，R-64）。
2026-10-28 用户要求统一为"当前组 + 去隐藏"，本模块随之切换；旧入口仍保留给网申重叠值
裁决等确实需要全量分区的场景，**AI 取数不得再直接使用它**。
"""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy.orm import Session

from ...models.job import Job
from ...models.profile import UserProfile
from ...schemas.profile import ProfileOut
from ...schemas.profile_projection import ConsumedProfile
from ..profile.ai_profile import load_ai_profile
from ..profile.profile_service import (
    legacy_profile_is_empty,
    project_legacy_profile_from_consumed,
    to_profile_out,
)
from .job_match_sources import resolve_match_resume
from .profile_prompt import profile_prompt_text


def _is_empty_user_profile(profile: UserProfile) -> bool:
    return not any(
        [
            profile.name,
            profile.phone,
            profile.email,
            profile.summary,
            profile.job_intent,
            profile.educations,
            profile.experiences,
            profile.projects,
            profile.skills,
        ]
    )


def profile_is_empty(profile: ProfileOut | UserProfile | ConsumedProfile) -> bool:
    """判断用户是否完全没有可用于匹配的资料（旧协议口径，三种来源同一答案）。"""
    if isinstance(profile, ConsumedProfile):
        return legacy_profile_is_empty(project_legacy_profile_from_consumed(profile))
    if isinstance(profile, ProfileOut):
        return legacy_profile_is_empty(profile)
    return _is_empty_user_profile(profile)


def profile_text(profile: ProfileOut | UserProfile | ConsumedProfile) -> str:
    """用旧协议 JSON 序列化资料，供证据核对与工作年限计算。"""
    if isinstance(profile, ConsumedProfile):
        profile = project_legacy_profile_from_consumed(profile)
    snapshot = profile if isinstance(profile, ProfileOut) else to_profile_out(profile)
    return json.dumps(
        snapshot.model_dump(mode="json", exclude={"photo"}),
        ensure_ascii=False,
    )


def resume_prompt_text(
    db: Session | None,
    record: Any,
    *,
    job_payload_data: dict[str, Any] | None = None,
    annotate_relevance: bool = True,
) -> str:
    """把一份简历压成**给模型看的紧凑文本**（标题 + 正文 markdown）。

    为什么不用 ``json.dumps(content)``：v2 文档是带 id / layout / placement 的富结构，
    一份正常简历序列化后能有 3 万字符，调用方按预算截断后会丢掉后面的项目和技能。
    markdown 导出同一份简历只有 3–4 千字符，7 个项目全在里面。

    ``job_payload_data`` 非空时，按与 JD 的相关度重排项目。``annotate_relevance``
    控制是否添加招呼语专用的项目提示。
    """
    from ..resume.document_io import document_for_record, ensure_document_version
    from ..resume.markdown_export import export_markdown

    content = getattr(record, "content", None) or {}
    try:
        if db is not None:
            document, _report = document_for_record(db, record)
        else:
            document = ensure_document_version(
                content,
                language=getattr(record, "language", None),
                format_config=getattr(record, "format_config", None),
            )
        body = export_markdown(
            document,
            language=getattr(record, "language", None) or "zh-CN",
            format_config=getattr(record, "format_config", None) or {},
        )
    except Exception:  # noqa: BLE001 - 渲染失败不能连带把招呼语/匹配打断
        body = json.dumps(content, ensure_ascii=False)
    if job_payload_data:
        from .jd_relevance import reorder_projects_by_relevance

        body = reorder_projects_by_relevance(
            body, job_payload_data, annotate_top=annotate_relevance
        )
    title = str(getattr(record, "title", "") or "").strip()
    job_title = str(getattr(record, "job_title", "") or "").strip()
    header = f"# {title}" if title else ""
    if job_title:
        header += f"（求职意向：{job_title}）"
    return f"{header}\n\n{body}".strip()


def job_resume_text(db: Session, job: Job, resume_id: int | None = None) -> str:
    """岗位对应简历（绑定/默认）的序列化文本；没有简历时是空串。

    单岗匹配与批量匹配共用这一处序列化，避免两条链路对"模型看到的简历"出现差异。
    产出的是**紧凑 markdown**（见 :func:`resume_prompt_text`），不是 JSON。
    """
    resume = resolve_match_resume(db, job, resume_id)
    if resume is None:
        return ""
    return resume_prompt_text(db, resume)


def match_source_texts(
    db: Session,
    job: Job,
    *,
    profile: ProfileOut | UserProfile | None = None,
    resume_id: int | None = None,
) -> tuple[ProfileOut | UserProfile, str, str]:
    """返回岗位匹配所需的资料文本与岗位对应简历文本（当前组 + 去隐藏）。"""
    current = profile or load_ai_profile(db)
    return current, profile_text(current), job_resume_text(db, job, resume_id)


__all__ = [
    "job_resume_text",
    "match_source_texts",
    "profile_is_empty",
    "profile_prompt_text",
    "profile_text",
    "resume_prompt_text",
]
