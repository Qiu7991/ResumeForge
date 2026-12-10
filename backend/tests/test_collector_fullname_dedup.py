# SPDX-License-Identifier: Apache-2.0
"""Deduplicate enriched collection results before staging."""

import pytest
from app.models.job import Job
from app.models.material import CandidateJob
from app.models.profile import utcnow
from app.services.candidate_jobs import stage_candidate_job
from app.services.sites.base import SearchPage, SearchResult
from test_collect_interest_source import (
    _config,
    _interest_payload,
    _InterestAdapter,
    _run,
    _ScriptedClient,
    _task,
)

SHORT_COMPANY = "星河科技"
FULL_COMPANY = "星河信息科技有限公司"
TITLE = "智能应用工程师"
OLD_URL = "https://example.com/old"


@pytest.mark.parametrize("source", ["interest", "search"])
@pytest.mark.parametrize("existing", ["active", "trashed", "pending", "other_title"])
def test_collection_rechecks_identity_after_fetching_full_name(db_session, source, existing):
    if existing == "pending":
        stage_candidate_job(db_session, title=TITLE, company=FULL_COMPANY, source_url=OLD_URL)
    else:
        db_session.add(
            Job(
                title="数据分析工程师" if existing == "other_title" else TITLE,
                company=FULL_COMPANY,
                source_url=OLD_URL,
                deleted_at=utcnow() if existing == "trashed" else None,
            )
        )
    task = _task(db_session)
    card = {
        "encryptJobId": "fictionalnew0000000000000",
        "securityId": "fictional",
        "jobName": TITLE,
        "brandName": SHORT_COMPANY,
        "cityName": "地点A",
        "jobValidStatus": 1,
    }
    client = _ScriptedClient({1: _interest_payload(1, [card], has_more=False, total=1)})
    page = SearchPage(
        page=1,
        has_next=False,
        results=[SearchResult(title=TITLE, company=SHORT_COMPANY, url="https://example.com/new")],
    )

    class Adapter(_InterestAdapter):
        def fetch_job_detail(self, client, url):
            return {"company": FULL_COMPANY, "description": "岗位详情"}

    report = _run(db_session, task, client, Adapter([page]), _config(source=source, keywords=[TITLE]))

    assert report.collected == int(existing == "other_title")
    assert report.skipped == int(existing != "other_title")
    assert report.skipped_trashed == int(existing == "trashed")
    expected_reason = {"active": "existing_job", "trashed": "trashed_job", "pending": "existing_candidate"}
    if existing in expected_reason:
        [item] = task.config["duplicate_items"]
        assert item["reason"] == expected_reason[existing]
        assert item["company"] == FULL_COMPANY
        assert item["source_url"] != OLD_URL
    else:
        assert task.config["duplicate_items"] == []
    candidates = db_session.query(CandidateJob).all()
    assert len(candidates) == int(existing in {"pending", "other_title"})
    if candidates:
        assert candidates[0].company == FULL_COMPANY
        assert (candidates[0].source_url == OLD_URL) == (existing == "pending")
