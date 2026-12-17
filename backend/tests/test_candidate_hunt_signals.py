# SPDX-License-Identifier: Apache-2.0
from datetime import timedelta

import pytest
from app.models.job_seen import JobSeen
from app.models.material import CandidateJob
from app.models.profile import utcnow
from app.services.candidate_jobs_read import with_queue_flags
from app.services.job_hunt.base import JobStub
from app.services.job_hunt.candidate_signals import classify_recruiter_kind
from app.services.job_hunt.collect_results import stage_results
from app.services.job_hunt.collect_task import CollectTask
from app.services.job_hunt.sites.boss import BossAdapter


@pytest.mark.parametrize("tag", ["boss-online-tag", "boss-active-time", "inline"])
def test_recruiter(tag):
    detail = BossAdapter().parse_detail(
        f'<div class="job-sec-text">Dev</div><div data-v-x class="job-boss-info"><h2 class="name">王先生<span class="{tag}">在线</span></h2><div class="boss-info-attr">公司·产品经理</div></div>'
    )
    assert (detail.recruiter_name, detail.recruiter_title, detail.hr_active) == (
        "王先生",
        "产品经理",
        "在线",
    )


def test_roles():
    for title in ("招聘经理", "HR负责人", "人事主管", "hrbp"):
        assert classify_recruiter_kind(title) == "recruiter"
    for title in ("产品经理", "总经理", "CEO"):
        assert classify_recruiter_kind(title) == "decision_maker"
    assert classify_recruiter_kind("同事") == ""


@pytest.mark.parametrize(
    ("ages", "changed", "warning"),
    [
        ([25] * 5, False, False),
        ([15, 8, 0], False, True),
        ([21, 0], False, True),
        ([21, 7, 0], True, False),
    ],
)
def test_history(db_session, client, ages, changed, warning):
    stub = JobStub(title="Dev", company="Example", url="https://example.org/a")
    task = CollectTask(task_id="test", site_key="boss")

    def stage(persist=True):
        return stage_results(db_session, task, [stub], BossAdapter(), persist=persist)

    stage(False)
    now = utcnow()
    for age in ages:
        stage()
        sample = db_session.query(JobSeen).order_by(JobSeen.id.desc()).first()
        assert sample
        sample.seen_at = now - timedelta(days=age)
        sample.hr_active_time = "今日活跃" if age == ages[0] else ""
        sample.description_hash = "b" if changed and age == 0 else "a"
        db_session.commit()
    row = db_session.query(CandidateJob).one()
    row.recruiter_title = "CEO"
    db_session.commit()
    item = with_queue_flags(db_session, [row])[0]
    assert item.seen_count == len(ages)
    assert item.seen_days == len(set(ages))
    assert item.repeat_active_warning is warning
    assert item.hr_active == "今日活跃"
    assert item.recruiter_kind == "decision_maker"
    detail = client.get(f"/api/candidate-jobs/{row.id}").json()
    for key in (
        "recruiter_kind",
        "seen_count",
        "seen_days",
        "hr_active",
        "repeat_active_warning",
        "first_seen_at",
    ):
        assert detail[key] == item.model_dump(mode="json")[key]


def test_interest_extra(db_session):
    from app.services.apply.collector import Collector
    from app.services.sites.base import SearchResult
    from app.services.sites.boss import BossAdapter as InterestAdapter

    result = SearchResult(
        title="Dev", url="https://example.org/b", extra={"hr_name": "Alex", "hr_title": "HR"}
    )
    detail = {"extra": {"hr_name": "", "hr_title": "CEO", "hr_active_time": "在线"}}
    Collector._stage_candidate(db_session, InterestAdapter(), result, detail, None)
    row = db_session.query(CandidateJob).one()
    assert (row.recruiter_name, row.recruiter_title, row.hr_active) == ("Alex", "CEO", "在线")


def test_backfill_updates_sample(db_session):
    from app.services.job_hunt.candidate_jd_backfill import backfill_candidate_jd

    stub = JobStub(title="Dev", company="Example", url="https://example.org/c")
    task = CollectTask(task_id="test", site_key="boss")
    ids = stage_results(db_session, task, [stub], BossAdapter())
    html = '<div class="job-sec-text">Dev</div><div class="job-boss-info"><span class="name">Alex</span><span class="title">CEO</span>本周活跃</div>'
    backfill_candidate_jd(db_session, ids, fetch=lambda _: html, adapter=BossAdapter(), interval=0)
    row = db_session.query(CandidateJob).one()
    assert (row.recruiter_name, row.recruiter_title, row.hr_active) == ("Alex", "CEO", "本周活跃")
    sample = db_session.query(JobSeen).one()
    assert sample.description_hash and sample.hr_active_time == "本周活跃"
