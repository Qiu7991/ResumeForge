# SPDX-License-Identifier: Apache-2.0
"""Regression tests for profile and résumé text under the job prompt budgets."""

from __future__ import annotations

import json
from datetime import date

import pytest
from app.models.resume import ResumeRecord
from app.schemas.job_match import JobMatchResult, MatchCondition
from app.schemas.profile import EducationOut, ExperienceOut, ProfileOut, ProjectOut, SkillOut
from app.services.job.job_match import (
    MAX_MATCH_PROMPT_CHARS,
    _personal_source,
    build_match_messages,
)
from app.services.job.job_match_context import profile_text, resume_prompt_text
from app.services.job.job_match_evidence import validate_evidence
from app.services.job.profile_prompt import compact_profile_for_prompt
from app.services.job_hunt import scoring_service
from app.services.job_hunt.scoring import SemanticScore
from app.services.match_scoring import _estimate_years

_JD = {"title": "嵌入式开发", "company": "示例单位", "description": "调试固件和传感器"}


@pytest.fixture
def profile() -> ProfileOut:
    return ProfileOut(
        id=1,
        summary="按交付清单记录过程",
        educations=[
            EducationOut(id=i, school=f"示例院校 {i}", reference_file_name="x" * 250)
            for i in range(6)
        ],
        experiences=[
            ExperienceOut(id=1, company="示例单位", start_date="2022-01", end_date="2023-01")
        ],
        projects=[
            ProjectOut(
                id=i,
                name=f"匿名项目【{i:02}】",
                description="编写模块说明并记录交付结果。" * 12,
                highlights=f"完成第 {i} 项回退流程并记录验收结果",
                tech_stack="固件、传感器" if i == 14 else "示例工具",
                reference_file_name="fixture-" + "x" * 240 + ".txt",
            )
            for i in range(1, 15)
        ],
        skills=[SkillOut(id=i, name=f"示例技能【{i:02}】") for i in range(1, 76)],
    )


def test_legacy_cut_loses_tail_but_match_prompt_keeps_all_evidence(profile):
    raw = profile_text(profile)
    assert len(raw) > 15_000
    assert profile.projects[-1].name not in raw[:8_000]
    assert profile.skills[-1].name not in raw[:8_000]

    message = build_match_messages(_JD, raw, "")[1]["content"]
    prompt_profile = json.loads(message.split("<MATCH_DATA>\n")[1].split("\n</MATCH_DATA>")[0])[
        "profile"
    ]
    assert len(prompt_profile) < len(raw) / 2
    assert len(message) < MAX_MATCH_PROMPT_CHARS
    assert prompt_profile.index(profile.projects[-1].name) < prompt_profile.index(
        profile.projects[0].name
    )
    assert "reference_file_name" not in prompt_profile
    for project in profile.projects:
        assert all(
            value in prompt_profile
            for value in (project.name, project.description, project.highlights, project.tech_stack)
        )
    assert all(skill.name in prompt_profile for skill in profile.skills)

    project = profile.projects[-1]
    result = JobMatchResult(
        core_abilities=[
            MatchCondition(label="示例要求", status="matched", evidence=evidence)
            for evidence in (project.name, project.highlights, profile.skills[-1].name)
        ]
    )
    validate_evidence(result, _JD["description"], _personal_source(raw, ""))
    validate_evidence(result, _JD["description"], prompt_profile)


def test_profile_json_still_supports_experience_calculation(profile):
    assert _estimate_years(profile_text(profile), "", now=date(2024, 1, 1)) == 1.0


@pytest.mark.parametrize("text", ["  旧资料文本\n", '{"skills":["旧技能"]}', '["旧资料"]'])
def test_legacy_profile_text_passes_through(text):
    assert compact_profile_for_prompt(text, job_payload_data=_JD) == text


def test_explicit_skill_categories_are_rendered_on_separate_lines():
    raw = json.dumps(
        {
            "projects": [],
            "experiences": [],
            "skills": [
                {"category": "工具", "name": "工具甲"},
                {"category": "语言", "name": "语言乙"},
                {"category": "工具", "name": "工具丙", "level": "熟练"},
            ],
        }
    )
    assert (
        compact_profile_for_prompt(raw) == "## 专业技能\n工具：工具甲，工具丙（熟练）\n语言：语言乙"
    )


def test_match_prompt_enforces_combined_budget():
    jd = {"description": "示例岗位" * 1500}
    user_message = build_match_messages(jd, "资料" * 7000, "简历" * 7000)[1]["content"]
    assert len(user_message) <= MAX_MATCH_PROMPT_CHARS == 26_000


@pytest.mark.asyncio
@pytest.mark.parametrize("has_resume", [False, True])
async def test_score_texts_prioritizes_evidence_before_budgeting(
    profile, db_session, monkeypatch, has_resume
):
    record = (
        ResumeRecord(
            title="示例简历",
            language="zh-CN",
            content={
                "projects": [
                    {"name": "常规示例项目", "description": ["常规记录。" * 1500]},
                    {"name": "固件与传感器示例项目", "description": ["样例验收记录。"]},
                ]
            },
        )
        if has_resume
        else None
    )
    if record is not None:
        unranked_resume = resume_prompt_text(None, record)
        assert "固件与传感器示例项目" in unranked_resume
        assert "固件与传感器示例项目" not in unranked_resume[:6000]

    monkeypatch.setattr("app.services.profile.ai_profile.load_ai_profile", lambda db: profile)
    monkeypatch.setattr("app.services.apply.apply_service.resolve_resume", lambda *args: record)

    async def check_prompt(prompt):
        assert "## 项目经历" in prompt
        assert "第 3 句应优先举" not in prompt
        if has_resume:
            assert prompt.index("固件与传感器示例项目") < prompt.index("常规示例项目")
            assert "样例验收记录。" in prompt
        else:
            assert prompt.index(profile.projects[-1].name) < prompt.index(profile.projects[0].name)
            assert profile.skills[-1].name in prompt
            assert "reference_file_name" not in prompt
        return SemanticScore(ok=True), "example-model"

    monkeypatch.setattr(scoring_service, "call_scoring_model", check_prompt)
    await scoring_service.score_texts(
        db_session, title=_JD["title"], company=_JD["company"], jd=_JD["description"]
    )
