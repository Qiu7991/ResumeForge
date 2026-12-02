# SPDX-License-Identifier: Apache-2.0
"""批量招呼语步骤：真实简历正文与配置必须透传给生成器。"""

from __future__ import annotations

from app.models.job import Job
from app.models.resume import ResumeRecord
from app.schemas.apply import ApplyConfigIn
from app.services.apply import save_apply_config
from app.services.assistant_task_handler_match_greeting import _greeting_one
from app.services.resume.document_io import ensure_document_version


def _content() -> dict:
    return ensure_document_version(
        {
            "name": "示例候选人",
            "job_intent": "产品专员",
            "summary": "做过需求梳理到上线验证的示例项目。",
            "projects": [
                {
                    "name": "PROJECT-SENTINEL 产品闭环",
                    "description": [
                        "负责需求分析、原型设计与迭代验证。",
                        "把使用场景整理成可执行的流程。",
                    ],
                }
            ],
            "skills": [{"name": "需求分析"}],
        },
        language="zh-CN",
        format_config={},
    )


def _job(db_session, title: str) -> Job:
    job = Job(title=title, company="示例企业", source="示例招聘", source_url="u")
    db_session.add(job)
    db_session.commit()
    return job


def test_greeting_one_passes_real_resume_text_and_config(db_session, monkeypatch):
    job = _job(db_session, "产品专员")
    resume = ResumeRecord(
        title="示例简历",
        job_id=job.id,
        job_title="产品专员",
        content=_content(),
        language="zh-CN",
        format_config={},
    )
    db_session.add(resume)
    db_session.commit()
    save_apply_config(
        db_session,
        ApplyConfigIn(
            greeting_baseline="BASELINE-SENTINEL：先给结论，再贴岗位。",
            greeting_with_salutation=False,
        ),
    )

    captured: dict[str, object] = {}

    async def _fake_generate(provider, payload_data, resume_text, **kwargs):
        captured["payload"] = payload_data
        captured["resume_text"] = resume_text
        captured.update(kwargs)
        return "您好，按真实简历生成的示例文案。"

    monkeypatch.setattr("app.services.job.job_match.generate_greeting", _fake_generate)

    greeting = _greeting_one(db_session, job, object(), "")

    assert greeting == "您好，按真实简历生成的示例文案。"
    assert "PROJECT-SENTINEL" in str(captured["resume_text"])
    assert "需求分析" in str(captured["resume_text"])
    assert captured["greeting_baseline"] == "BASELINE-SENTINEL：先给结论，再贴岗位。"
    assert captured["greeting_with_salutation"] is False


def test_greeting_one_is_safe_when_resume_is_missing(db_session, monkeypatch):
    job = _job(db_session, "测试工程师")
    save_apply_config(db_session, ApplyConfigIn(greeting_baseline="BASELINE-SENTINEL"))

    captured: dict[str, object] = {}

    async def _fake_generate(provider, payload_data, resume_text, **kwargs):
        captured["resume_text"] = resume_text
        return "您好，没有简历时的安全示例文案。"

    monkeypatch.setattr("app.services.job.job_match.generate_greeting", _fake_generate)

    greeting = _greeting_one(db_session, job, object(), "")

    assert greeting == "您好，没有简历时的安全示例文案。"
    assert captured["resume_text"] == ""


def test_greeting_one_keeps_template_fallback_without_provider(db_session):
    job = _job(db_session, "测试工程师")
    save_apply_config(db_session, ApplyConfigIn(default_greeting="默认示例文案"))

    assert _greeting_one(db_session, job, None, "模板示例文案") == "模板示例文案"
    assert _greeting_one(db_session, job, None, "") == "默认示例文案"
