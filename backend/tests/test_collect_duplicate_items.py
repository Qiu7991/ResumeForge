# SPDX-License-Identifier: Apache-2.0
"""Both collection pipelines expose bounded details for jobs they skipped."""

from datetime import datetime
from types import SimpleNamespace

import pytest
from app.api import job_hunt_tasks
from app.models.job import Job
from app.models.material import CandidateJob
from app.services.apply import task_collect
from app.services.apply.collector_report import CollectReport
from app.services.apply.collector_summary import build_collection_counts
from app.services.apply.task_runner import TaskStopped
from app.services.job_hunt.collect_task import CollectTask
from app.services.sites.base import SearchPage, SearchResult
from test_collect_interest_source import (
    _card,
    _config,
    _FakeClock,
    _interest_payload,
    _InterestAdapter,
    _run,
    _ScriptedClient,
    _task,
)
from test_job_hunt_runner import FakeAdapter, fake_fetch

OLD_DATE = datetime(2019, 4, 25, 12, 30)
OLD_DATE_ISO = "2019-04-25T12:30:00+00:00"


def _seed_known(db, urls):
    live = Job(title="Product Designer", source_url=urls[0], created_at=OLD_DATE)
    candidate = CandidateJob(title="Developer", source_url=urls[1], created_at=OLD_DATE)
    deleted = Job(
        title="Researcher", source_url=urls[2], created_at=OLD_DATE, deleted_at=datetime(2024, 1, 1)
    )
    db.add_all([live, candidate, deleted])
    db.commit()
    return [
        ("existing_job", live.id, OLD_DATE_ISO),
        ("existing_candidate", candidate.id, OLD_DATE_ISO),
        ("trashed_job", deleted.id, OLD_DATE_ISO),
    ]


def _details(items):
    return [(item["reason"], item["existing_id"], item["existing_created_at"]) for item in items]


@pytest.mark.parametrize("source", ["interest", "search"])
def test_collector_keeps_first_saved_dates_in_task_history(db_session, client, source):
    cards = [_card(n) for n in (1, 2, 3, 1)]
    urls = [f"https://www.zhipin.com/job_detail/{card['encryptJobId']}.html" for card in cards]
    expected = _seed_known(db_session, urls)
    results = [
        SearchResult(
            title=card["jobName"],
            company=card["brandName"],
            location=card["unifyLocationDetail"],
            salary=card["salaryDesc"],
            url=url,
        )
        for card, url in zip(cards, urls, strict=True)
    ]
    task = _task(db_session)
    report = _run(
        db_session,
        task,
        _ScriptedClient({1: _interest_payload(1, cards, has_more=False, total=4)}),
        _InterestAdapter([SearchPage(results=results)]),
        _config(source=source),
    )

    assert report.collected == 0
    assert report.skipped == 4
    assert _details(report.duplicate_items) == [*expected, ("in_run", None, None)]
    if source == "interest":
        assert task.config["interest_previously_collected"] == 2
    assert report.duplicate_items[0] == {
        "title": cards[0]["jobName"],
        "company": cards[0]["brandName"],
        "city": cards[0]["unifyLocationDetail"],
        "salary": cards[0]["salaryDesc"],
        "source_url": urls[0],
        "reason": "existing_job",
        "existing_id": expected[0][1],
        "existing_created_at": OLD_DATE_ISO,
    }

    detail = client.get(f"/api/apply/tasks/{task.id}").json()
    [summary] = client.get("/api/apply/tasks/page?kind=collect").json()["items"]
    for payload in (detail, summary):
        assert payload["config"]["duplicate_items"] == report.duplicate_items
        assert payload["config"]["duplicate_items_total"] == 4
        assert payload["config"]["duplicate_items_truncated"] is False


def test_stopping_collector_preserves_list_duplicates(db_session):
    card = _card(1)
    url = f"https://www.zhipin.com/job_detail/{card['encryptJobId']}.html"
    db_session.add(Job(title=card["jobName"], source_url=url, created_at=OLD_DATE))
    task = _task(db_session)
    task.config = {"source": "interest"}
    browser = _ScriptedClient({1: _interest_payload(1, [card], has_more=True, total=2)})
    browser.close = lambda: None

    def checkpoint():
        if browser.requested_pages:
            raise TaskStopped()

    def stop_remaining(session, task, *_args, **_kwargs):
        task.status = "stopped"
        session.commit()

    runner = SimpleNamespace(
        _registry=object(),
        _backfill_job_ids=lambda _task: [],
        _load_config=lambda *_args, **_kwargs: _config(source="interest"),
        _collect_site_key=lambda _session: "fake",
        _collect_adapter=lambda *_args: _InterestAdapter(),
        _make_client=lambda _config: browser,
        _checkpoint=checkpoint,
        _sleeper=lambda _seconds: None,
        _clock=_FakeClock(),
        _record_sample_result=lambda *_args: None,
        _stop_remaining=stop_remaining,
    )
    task_collect.run_collect(
        runner,
        db_session,
        task,
        stopped_error=TaskStopped,
        wrap_client=lambda browser: browser,
        captures_root_factory=lambda: pytest.fail("No samples requested"),
    )
    assert task.status == "stopped"
    assert task.skipped == 1
    [item] = task.config["duplicate_items"]
    assert item["existing_created_at"] == OLD_DATE_ISO
    assert item["reason"] == "existing_job"


def test_collector_classifies_candidate_staged_earlier_in_same_batch_as_in_run(db_session):
    results = [
        SearchResult(title="Designer", company="Example Lab", url=f"https://example.com/jobs/{index}")
        for index in range(2)
    ]
    task = _task(db_session)
    report = _run(
        db_session,
        task,
        _ScriptedClient({}),
        _InterestAdapter([SearchPage(results=results)]),
        _config(source="search"),
    )
    assert report.collected == 1
    assert _details(report.duplicate_items) == [("in_run", None, None)]
    assert report.duplicate_items[0]["source_url"] == results[1].url


@pytest.mark.parametrize("stopped", [False, True])
def test_keyword_task_reports_persisted_and_page_duplicates(db_session, monkeypatch, stopped):
    urls = [f"https://fake.example/job/{title}.html" for title in ("A", "B", "C")]
    expected = _seed_known(db_session, urls)
    pages = {1: ["A", "B", "C", "D"], 2: ["A", "E"]}

    class Manager:
        task = CollectTask(task_id="test-run", site_key="fake")

        def active(self):
            return None

        def get(self, task_id):
            return self.task if task_id == self.task.task_id else None

        def start(self, *, worker, **_kwargs):
            worker(self.task)
            return self.task

    manager = Manager()

    def fetch(url):
        if stopped and "page=2" in url:
            manager.task._stop.set()
        return fake_fetch(url)

    monkeypatch.setattr(
        job_hunt_tasks, "get_registry", lambda: SimpleNamespace(resolve=lambda _key: FakeAdapter(pages))
    )
    monkeypatch.setattr(job_hunt_tasks, "get_collect_manager", lambda: manager)
    monkeypatch.setattr(job_hunt_tasks, "acquire_client", lambda _db: object())
    monkeypatch.setattr("app.services.browser_gate.ensure_browser_free", lambda: None)
    monkeypatch.setattr("app.services.job_hunt.runner.cdp_fetcher", lambda *_args: fetch)
    monkeypatch.setattr("app.services.session_scope.open_session", lambda: db_session)
    req = job_hunt_tasks.JobHuntTaskStartIn(
        site_key="fake", keyword_list=["first", "second"], max_pages=2, auto_score=False
    )

    response = job_hunt_tasks.start_collect_task(req, db_session)

    assert response["status"] == ("stopped" if stopped else "completed")
    assert response["candidate_count"] == (0 if stopped else 2)
    assert db_session.query(CandidateJob).count() == (1 if stopped else 3)
    state = job_hunt_tasks.get_collect_task("test-run")
    result = job_hunt_tasks.get_collect_task_result("test-run")
    in_run = [("in_run", None, None)] * (1 if stopped else 7)
    for payload in (state, result):
        assert payload["duplicate_items_total"] == len(in_run) + len(expected)
        assert _details(payload["duplicate_items"]) == [*in_run, *expected]
    assert result["duplicate_items"][-1]["source_url"] == urls[2]


def test_both_pipelines_keep_first_200_details_and_count_every_duplicate():
    report = CollectReport()
    task = CollectTask(task_id="test-run", site_key="fake")
    for index in range(203):
        result = SearchResult(title=f"Job {index}", url=f"https://example.com/{index}")
        report.skip_duplicate(result)
        task.record_duplicate(result)

    config = build_collection_counts(report, source="search")
    assert config["duplicate_items_truncated"] is True
    for payload in (config, task.snapshot(), task.full_result()):
        assert payload["duplicate_items_total"] == 203
        assert [item["title"] for item in payload["duplicate_items"]] == [
            f"Job {index}" for index in range(200)
        ]
    task.snapshot()["duplicate_items"][0]["title"] = "Changed outside the task"
    assert task.duplicate_items[0]["title"] == "Job 0"
