# SPDX-License-Identifier: Apache-2.0
"""Render compact profile text for job prompts."""

from __future__ import annotations

import json
import re
from typing import Any

from ...schemas.profile import ProfileOut
from .jd_relevance import reorder_projects_by_relevance

_BASIC_FIELDS = {
    "name": "姓名",
    "gender": "性别",
    "birth_year": "出生年份",
    "phone": "电话",
    "email": "邮箱",
    "city": "现居城市",
    "target_city": "意向城市",
    "job_intent": "求职意向",
    "personal_website": "个人网站",
    "github": "GitHub",
    "wechat": "微信",
    "birth_date": "出生日期",
    "id_type": "证件类型",
    "id_number": "证件号码",
    "country_region": "国家或地区",
    "native_place": "籍贯",
    "political_status": "政治面貌",
    "family_info": "家庭信息",
    "expected_salary": "期望薪资",
    "qq": "QQ",
    "advisor": "导师",
    "research_direction": "研究方向",
    "preferred_industry": "意向行业",
}
_DATES = {"start_date": "开始", "end_date": "结束"}
_REFERENCE = {"reference_content": "参考资料"}
_EDUCATION_FIELDS = {
    "school": "学校",
    "major": "专业",
    "degree": "学历",
    "study_mode": "学习形式",
    "degree_type": "学位",
    "department": "院系",
    **_DATES,
    "gpa": "GPA",
    "cet4_score": "四级成绩",
    "cet6_score": "六级成绩",
    "courses": "课程",
    "achievements": "成绩与成果",
    **_REFERENCE,
}
_EXPERIENCE_FIELDS = {
    "role": "职责",
    **_DATES,
    "description": "描述",
    **_REFERENCE,
}
_PROJECT_FIELDS = {
    "role": "职责",
    **_DATES,
    "tech_stack": "技术栈",
    "description": "描述",
    "highlights": "亮点",
    **_REFERENCE,
}
_SECTIONS = {
    "educations": "教育经历",
    "experiences": "实习/工作经历",
    "projects": "项目经历",
    "skills": "专业技能",
    "campus_experiences": "校园经历",
    "awards": "获奖",
}
_DATA_HEADING = re.compile(r"(?m)^([^\S\n]*)(?=##)")


def _text(value: object) -> str:
    # Keep Markdown headings in profile values inside the generated project blocks.
    return _DATA_HEADING.sub(r"\1\\", value.strip()) if isinstance(value, str) else ""


def _labeled_fields(row: dict[str, Any], labels: dict[str, str]) -> list[str]:
    return [f"{label}：{value}" for key, label in labels.items() if (value := _text(row.get(key)))]


def _entry_lines(rows: list[dict[str, Any]], labels: dict[str, str]) -> list[str]:
    return [f"- {' | '.join(fields)}" for row in rows if (fields := _labeled_fields(row, labels))]


def _project_lines(rows: list[dict[str, Any]]) -> list[str]:
    lines = []
    for row in rows:
        name = _text(row.get("name"))
        fields = _labeled_fields(row, _PROJECT_FIELDS)
        if name or fields:
            lines.extend([f"### {name or '未命名项目'}", *fields])
    return lines


def _skill_lines(rows: list[dict[str, Any]]) -> list[str]:
    categories: dict[str, list[str]] = {}
    for row in rows:
        name = _text(row.get("name"))
        if not name:
            continue
        level = _text(row.get("level"))
        category = _text(row.get("category"))
        categories.setdefault(category, []).append(f"{name}（{level}）" if level else name)
    return [
        f"{category}：{'，'.join(skills)}" if category else "，".join(skills)
        for category, skills in categories.items()
    ]


def _render_profile(profile: dict[str, Any], job_payload_data: dict[str, Any] | None) -> str:
    basic_fields = _labeled_fields(profile, _BASIC_FIELDS)
    if _text(profile.get("phone")):
        basic_fields.extend(_labeled_fields(profile, {"phone_country_code": "电话区号"}))
    summary = _text(profile.get("summary"))
    sections = [
        ("基本信息", basic_fields),
        ("个人总结", [summary] if summary else []),
        (_SECTIONS["educations"], _entry_lines(profile.get("educations", []), _EDUCATION_FIELDS)),
        (
            _SECTIONS["experiences"],
            _entry_lines(profile.get("experiences", []), {"company": "单位", **_EXPERIENCE_FIELDS}),
        ),
        (_SECTIONS["projects"], _project_lines(profile.get("projects", []))),
        (_SECTIONS["skills"], _skill_lines(profile.get("skills", []))),
        (
            _SECTIONS["campus_experiences"],
            _entry_lines(
                profile.get("campus_experiences", []),
                {"organization": "组织", **_EXPERIENCE_FIELDS},
            ),
        ),
        (
            _SECTIONS["awards"],
            _entry_lines(
                profile.get("awards", []), {"name": "奖项", "date": "日期", "description": "描述"}
            ),
        ),
    ]
    body = "\n".join(line for title, lines in sections if lines for line in (f"## {title}", *lines))
    if job_payload_data:
        body = reorder_projects_by_relevance(body, job_payload_data, annotate_top=False)
    return body


def profile_prompt_text(
    profile: ProfileOut, *, job_payload_data: dict[str, Any] | None = None
) -> str:
    """Format the AI profile snapshot for the model without its JSON metadata."""
    return _render_profile(profile.model_dump(exclude={"photo"}), job_payload_data)


def compact_profile_for_prompt(
    raw_profile_text: str, *, job_payload_data: dict[str, Any] | None = None
) -> str:
    """Compact ProfileOut JSON while accepting older free-text inputs verbatim."""
    try:
        profile = json.loads(raw_profile_text)
    except json.JSONDecodeError:
        return raw_profile_text
    if not isinstance(profile, dict) or not {"projects", "skills", "experiences"} <= profile.keys():
        return raw_profile_text
    for key in _SECTIONS:
        rows = profile.get(key, [])
        if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
            return raw_profile_text
    return _render_profile(profile, job_payload_data)
