# SPDX-License-Identifier: Apache-2.0

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from app.models.apply import (
    FAILURE_CAPTCHA_REQUIRED,
    FAILURE_JOB_CLOSED,
    QUEUE_STATUS_PENDING,
    QUEUE_STATUS_SKIPPED,
    ApplyQueueItem,
    ApplyTask,
)
from app.models.job import JOB_STATUS_CLOSED, JOB_STATUS_OPEN, Job
from app.models.profile import utcnow
from app.models.resume import ResumeRecord
from app.services import browser_gate
from app.services.apply import _queue_alternatives
from app.services.browser.browser_inputs import BrowserError
from app.services.browser.cdp_client import CdpClient
from app.services.job_hunt import collect_task
from app.services.sites.base import SiteFailure
from test_apply_queue_external_resume import _external
from test_apply_task_runner import FakeAdapter, _item_statuses, _runner, _setup_task, _wait
from test_boss_closed_alternatives import COMPANY, NEW_JOB, ORIGINAL, ROOT, TILDE_COMPANY, TILDE_JOB

PROBE = {
    "company_jobs_url": COMPANY,
    "probed_at": "2026-10-01T12:00:00+00:00",
    "candidates": [
        {
            "title": "Platform Engineer II",
            "url": NEW_JOB,
            "salary": "20K",
            "recruiter": "Example recruiter",
            "location": "Example City",
            "similarity": 0.9,
        },
    ],
}


def _closed_item(db):
    job = Job(
        title="Platform Engineer",
        company="Example Company",
        status=JOB_STATUS_CLOSED,
        salary="10K",
        location="Original city",
        source_url=ORIGINAL,
    )
    db.add(job)
    db.flush()
    item = ApplyQueueItem(
        job_id=job.id,
        job_title=job.title,
        company=job.company,
        greeting="Example greeting",
        greeting_confirmed=True,
        image_ids=[21, 22],
        status=QUEUE_STATUS_SKIPPED,
        updated_at=utcnow() - timedelta(days=1),
    )
    db.add(item)
    db.commit()
    return item, job


def test_manual_probe_adds_candidates_and_closes_the_temporary_tab(client, db_session, monkeypatch):
    item, job = _closed_item(db_session)
    browser = Mock(spec=CdpClient)
    browser.new_tab.return_value = "probe-tab"

    def read_alternatives(*_args, **_kwargs):
        assert browser_gate.browser_occupier() == "closed_probe"
        return PROBE

    probe = Mock(side_effect=read_alternatives)
    registry = Mock()
    registry.resolve_for_job.return_value = SimpleNamespace(probe_closed_alternatives=probe)
    monkeypatch.setattr(
        _queue_alternatives,
        "get_browser_manager",
        lambda _db: SimpleNamespace(client=lambda: browser),
    )
    monkeypatch.setattr(_queue_alternatives, "get_registry", lambda: registry)
    path = f"/api/apply/queue/{item.id}/probe-alternatives"

    assert client.get("/api/apply/queue").json()["items"][0]["closed_alternatives"] is None
    response = client.post(path)
    assert response.status_code == 200, response.text
    assert response.json()["closed_alternatives"] == PROBE
    assert response.json()["status"] == QUEUE_STATUS_SKIPPED
    assert client.get("/api/apply/queue").json()["items"][0]["closed_alternatives"] == PROBE
    assert probe.call_args.kwargs == {"open_original": True}
    assert probe.call_args.args[0] is browser
    assert probe.call_args.args[1].id == job.id
    browser.send.assert_called_once_with("Target.closeTarget", {"targetId": "probe-tab"}, timeout=1)
    browser.close.assert_called_once()

    probe.side_effect = None
    probe.return_value = {}
    response = client.post(path)
    assert response.status_code == 502
    assert client.get("/api/apply/queue").json()["items"][0]["closed_alternatives"] == PROBE


def test_manual_probe_requires_a_running_application_browser(client, db_session, monkeypatch):
    item, _ = _closed_item(db_session)
    manager = Mock()
    manager.client.side_effect = BrowserError("Start the application browser first")
    monkeypatch.setattr(_queue_alternatives, "get_browser_manager", lambda _db: manager)

    response = client.post(f"/api/apply/queue/{item.id}/probe-alternatives")

    assert response.status_code == 409
    assert response.json()["detail"] == "Start the application browser first"
    assert not item.closed_alternatives
    manager.start.assert_not_called()


def test_probe_and_switch_target_accept_tilde_ids(client, db_session, monkeypatch):
    item, job = _closed_item(db_session)
    original = f"{ROOT}/job_detail/sampleClosedId~.html"
    job.source_url = f"{original}?tracking=fixture"
    db_session.commit()
    browser = Mock(spec=CdpClient)
    browser.new_tab.return_value = "probe-tab"
    browser.navigate.return_value = {}
    browser.evaluate.side_effect = [
        {"url": original, "company_url": f"{ROOT}/gongsi/sampleCompanyId~.html?tracking=fixture"},
        {
            "url": f"{TILDE_COMPANY}?tracking=fixture",
            "items": [{"title": job.title, "url": f"{TILDE_JOB}?tracking=fixture"}],
        },
    ]
    monkeypatch.setattr(
        _queue_alternatives,
        "get_browser_manager",
        lambda _db: SimpleNamespace(client=lambda: browser),
    )
    path = f"/api/apply/queue/{item.id}"

    response = client.post(f"{path}/probe-alternatives")
    assert response.status_code == 200, response.text
    result = response.json()["closed_alternatives"]
    assert result["company_jobs_url"] == TILDE_COMPANY
    assert [candidate["url"] for candidate in result["candidates"]] == [TILDE_JOB]
    assert [call.args[0] for call in browser.navigate.call_args_list] == [original, TILDE_COMPANY]

    response = client.post(
        f"{path}/switch-target",
        json={"url": f"{result['candidates'][0]['url']}?tracking=switch"},
    )
    assert response.status_code == 200, response.text
    assert response.json()["source_url"] == TILDE_JOB
    assert response.json()["status"] == QUEUE_STATUS_PENDING
    db_session.refresh(job)
    assert job.source_url == TILDE_JOB


def test_manual_probe_does_not_open_a_tab_during_collection(client, db_session, monkeypatch):
    item, _ = _closed_item(db_session)
    manager = Mock()
    collector = SimpleNamespace(active=lambda: object())
    monkeypatch.setattr(collect_task, "get_collect_manager", lambda: collector)
    monkeypatch.setattr(_queue_alternatives, "get_browser_manager", manager)

    response = client.post(f"/api/apply/queue/{item.id}/probe-alternatives")

    assert response.status_code == 409
    assert "岗位采集正在运行" in response.json()["detail"]
    manager.assert_not_called()


@pytest.mark.parametrize("external", [False, True])
def test_switch_preserves_materials_and_updates_target(client, db_session, external):
    item, job = _closed_item(db_session)
    item.closed_alternatives = PROBE
    if external:
        item.external_resume_id = _external(client, "Example resume.txt")["id"]
    else:
        resume = ResumeRecord(title="Example resume")
        db_session.add(resume)
        db_session.flush()
        item.resume_id = resume.id
    db_session.commit()
    original_ids = (item.resume_id, item.external_resume_id)
    previous_update = item.updated_at
    duplicate_not_queued = Job(title="Imported candidate", source_url=NEW_JOB)
    db_session.add(duplicate_not_queued)
    db_session.commit()

    payload = {"url": NEW_JOB}
    if not external:
        payload.update(title=" Platform Engineer II ", salary="20K", location="Example City")
    response = client.post(f"/api/apply/queue/{item.id}/switch-target", json=payload)

    assert response.status_code == 200, response.text
    data = response.json()
    assert data["id"] == item.id
    assert data["source_url"] == NEW_JOB
    assert data["status"] == QUEUE_STATUS_PENDING
    assert data["greeting_confirmed"] is False
    assert data["greeting"] == "Example greeting"
    assert data["image_ids"] == [21, 22]
    assert (data["resume_id"], data["external_resume_id"]) == original_ids
    assert data["closed_alternatives"] is None
    db_session.expire_all()
    assert item.updated_at > previous_update
    assert (item.resume_id, item.external_resume_id) == original_ids
    assert item.closed_alternatives == {}
    assert job.source_url == NEW_JOB
    assert job.status == JOB_STATUS_OPEN
    assert (job.title, job.salary, job.location) == (
        ("Platform Engineer", "10K", "Original city")
        if external
        else ("Platform Engineer II", "20K", "Example City")
    )
    assert item.job_title == job.title == data["job_title"]


def test_switch_rejects_a_job_already_queued_and_rolls_back(client, db_session):
    item, job = _closed_item(db_session)
    item.closed_alternatives = PROBE
    duplicate = Job(
        title="Existing target",
        source_url="http://zhipin.com/job_detail/new-demo.html?from=fixture",
    )
    db_session.add(duplicate)
    db_session.flush()
    db_session.add(ApplyQueueItem(job_id=duplicate.id))
    db_session.commit()
    before = item.updated_at

    response = client.post(f"/api/apply/queue/{item.id}/switch-target", json={"url": NEW_JOB})

    assert response.status_code == 409
    assert response.json()["detail"] == "该岗位已在投递队列中，请打开已有条目"
    db_session.expire_all()
    assert item.status == QUEUE_STATUS_SKIPPED
    assert item.greeting_confirmed is True
    assert item.closed_alternatives == PROBE
    assert item.updated_at == before
    assert (job.source_url, job.status) == (ORIGINAL, JOB_STATUS_CLOSED)


def test_two_switches_cannot_claim_the_same_target(client, db_session, monkeypatch):
    first, _ = _closed_item(db_session)
    second, second_job = _closed_item(db_session)
    second_job.source_url = f"{ROOT}/job_detail/another-closed.html"
    db_session.commit()
    paths = [f"/api/apply/queue/{item.id}/switch-target" for item in (first, second)]
    both_read_original = Barrier(2, timeout=5)
    original_read = _queue_alternatives._closed_target

    def read_original(db, item_id):
        target = original_read(db, item_id)
        both_read_original.wait()
        return target

    monkeypatch.setattr(_queue_alternatives, "_closed_target", read_original)
    with ThreadPoolExecutor(max_workers=2) as workers:
        responses = list(workers.map(lambda path: client.post(path, json={"url": NEW_JOB}), paths))

    assert sorted(response.status_code for response in responses) == [200, 409]
    db_session.expire_all()
    assert db_session.query(Job).filter(Job.source_url == NEW_JOB).count() == 1
    assert {first.status, second.status} == {QUEUE_STATUS_PENDING, QUEUE_STATUS_SKIPPED}


@pytest.mark.parametrize(
    "url",
    [
        "ftp://www.zhipin.com/job_detail/new-demo.html",
        "https://zhipin.com.example.test/job_detail/new-demo.html",
        "https://elsewhere.test/?job=https://www.zhipin.com/job_detail/new-demo.html",
        f"{ROOT}/job_detail/",
        COMPANY,
        ORIGINAL + "?tracking=duplicate",
    ],
)
def test_switch_rejects_invalid_or_same_target(client, db_session, url):
    item, _ = _closed_item(db_session)
    response = client.post(f"/api/apply/queue/{item.id}/switch-target", json={"url": url})
    assert response.status_code == 400


def test_requeue_clears_stale_alternatives(client, db_session):
    item, job = _closed_item(db_session)
    item.closed_alternatives = PROBE
    db_session.commit()

    response = client.post(f"/api/apply/queue/{item.id}/requeue")

    assert response.status_code == 200, response.text
    assert response.json()["closed_alternatives"] is None
    db_session.expire_all()
    assert job.status == JOB_STATUS_OPEN


@pytest.mark.parametrize("blocked", [False, True])
def test_closed_failure_probes_after_soft_skip_and_the_batch_continues(
    db_session, blocked, caplog, monkeypatch
):
    task = _setup_task(db_session, 2, breaker_threshold=1)
    adapter = FakeAdapter(fail_categories=[FAILURE_JOB_CLOSED, None])
    probe = Mock(return_value=PROBE)
    if blocked:
        probe.side_effect = SiteFailure(FAILURE_CAPTCHA_REQUIRED, "Example blocker")
    monkeypatch.setattr(adapter, "probe_closed_alternatives", probe, raising=False)
    runner = _runner(adapter)

    runner.start(task.id)
    _wait(runner)

    db_session.expire_all()
    [closed_job, open_job] = db_session.query(Job).order_by(Job.id).all()
    assert closed_job.status == JOB_STATUS_CLOSED
    assert open_job.status != JOB_STATUS_CLOSED
    assert _item_statuses(db_session, task.id) == ["skipped", "success"]
    stored = db_session.get(ApplyTask, task.id)
    assert (stored.status, stored.failed, stored.skipped, stored.succeeded) == (
        "completed",
        0,
        1,
        1,
    )
    closed_item = db_session.query(ApplyQueueItem).filter_by(job_id=closed_job.id).one()
    assert closed_item.status == QUEUE_STATUS_SKIPPED
    assert closed_item.closed_alternatives == ({} if blocked else PROBE)
    probe.assert_called_once()
    assert probe.call_args.kwargs == {"open_original": False}
    if blocked:
        assert "Could not save closed-job alternatives" in caplog.text
