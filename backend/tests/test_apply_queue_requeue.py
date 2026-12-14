# SPDX-License-Identifier: Apache-2.0
from datetime import timedelta

import pytest
from app.models.apply import (
    FAILURE_JOB_CLOSED,
    FAILURE_UNCONFIRMED,
    ITEM_STATUS_FAILED,
    ITEM_STATUS_RUNNING,
    ITEM_STATUS_SKIPPED,
    ITEM_STATUS_SUCCESS,
    QUEUE_STATUS_DONE,
    QUEUE_STATUS_FAILED,
    QUEUE_STATUS_PENDING,
    QUEUE_STATUS_SKIPPED,
    TASK_KIND_APPLY,
    ApplyQueueItem,
    ApplyTask,
    ApplyTaskItem,
)
from app.models.job import JOB_STATUS_APPLIED, JOB_STATUS_CLOSED, JOB_STATUS_OPEN, Job
from app.models.material import CandidateJob
from app.models.profile import utcnow
from app.models.resume import ResumeRecord
from app.models.tracker import (
    SOURCE_APPLY,
    SOURCE_MANUAL,
    STATUS_APPLIED,
    STATUS_INTERVIEW,
    ApplicationTrack,
    ApplicationTrackEvent,
)
from app.services import tracker
from app.services.apply import apply_service


def _queue_with_success(db, *, status=QUEUE_STATUS_DONE, track_status=STATUS_APPLIED):
    job = Job(title="Platform engineer", company="Example Company", status=JOB_STATUS_APPLIED)
    resume = ResumeRecord(title="Example resume")
    task = ApplyTask(kind=TASK_KIND_APPLY, succeeded=1, failed=2, processed=3, total=3)
    db.add_all([job, resume, task])
    db.flush()
    item = ApplyQueueItem(
        job_id=job.id,
        resume_id=resume.id,
        greeting="Example greeting",
        greeting_confirmed=True,
        image_ids=[12],
        status=status,
    )
    record = ApplyTaskItem(
        job_id=job.id, task_id=task.id, status=ITEM_STATUS_SUCCESS, finished_at=utcnow()
    )
    track = ApplicationTrack(job_id=job.id, status=track_status, source=SOURCE_APPLY)
    db.add_all([item, record, track])
    db.commit()
    return item, job, task, record, track


@pytest.mark.parametrize("requeue", [False, True])
def test_job_correction_updates_linked_records_once(db_session, client, requeue):
    item, job, task, record, track = _queue_with_success(db_session)
    progressed = ApplicationTrack(
        job_id=job.id,
        title="Updated job title",
        title_key="updated job title",
        source=SOURCE_APPLY,
        status=STATUS_INTERVIEW,
    )
    older = ApplyTaskItem(
        job_id=job.id,
        task_id=task.id,
        status=ITEM_STATUS_SUCCESS,
        finished_at=utcnow() - timedelta(days=1),
    )
    db_session.add_all([progressed, older])
    db_session.commit()
    old_updated_at = job.updated_at
    path = f"/api/jobs/{job.id}/revert-applied"
    payload = {"requeue": requeue, "reason": "Checked the conversation"} if requeue else {}

    response = client.post(path, json=payload)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["status"] == JOB_STATUS_OPEN
    assert result["requeued"] is requeue
    assert result["corrected_apply_record"] is True
    assert result["trashed_tracks"] == 1

    repeated = client.post(path, json=payload)
    assert repeated.status_code == 200
    assert repeated.json()["corrected"] is False
    assert repeated.json()["requeued"] is requeue

    db_session.expire_all()
    assert job.updated_at != old_updated_at
    assert item.status == (QUEUE_STATUS_PENDING if requeue else QUEUE_STATUS_SKIPPED)
    assert item.greeting_confirmed
    assert task.succeeded == 0 and task.failed == 3
    assert record.status == ITEM_STATUS_FAILED
    assert record.failure_category == FAILURE_UNCONFIRMED
    assert record.failure_detail == (
        "Checked the conversation" if requeue else "人工核对未送达，已纠正为未投递"
    )
    assert older.status == ITEM_STATUS_SUCCESS
    assert track.deleted_at is not None
    assert progressed.deleted_at is None


@pytest.mark.parametrize("requeue", [False, True])
def test_job_correction_without_a_queue_item(db_session, client, requeue):
    job = Job(
        title="Platform engineer",
        status=JOB_STATUS_APPLIED,
        source_url="https://www.zhipin.com/job_detail/example.html",
    )
    db_session.add(job)
    db_session.commit()
    path = f"/api/jobs/{job.id}/revert-applied"

    for _ in range(2):
        response = client.post(path, json={"requeue": requeue})
        assert response.status_code == 200, response.text
        assert response.json()["requeued"] is requeue
        assert response.json()["corrected_apply_record"] is False

    queued = db_session.query(ApplyQueueItem).filter_by(job_id=job.id).all()
    assert len(queued) == int(requeue)
    if requeue:
        assert queued[0].status == QUEUE_STATUS_PENDING


def test_corrected_skipped_job_can_be_manually_added_again(db_session, client):
    item, job, *_ = _queue_with_success(db_session)
    job.source_url = "https://www.zhipin.com/job_detail/example.html"
    db_session.commit()
    assert client.post(f"/api/jobs/{job.id}/revert-applied", json={}).status_code == 200

    response = client.post(
        "/api/apply/queue", json={"items": [{"job_id": job.id, "confirm_unanalyzed": True}]}
    )

    assert response.status_code == 200, response.text
    db_session.refresh(item)
    assert item.status == QUEUE_STATUS_PENDING
    assert item.greeting_confirmed


def test_job_correction_does_not_enqueue_unsupported_jobs_partway(db_session, client):
    job = Job(title="Offline role", status=JOB_STATUS_APPLIED)
    db_session.add(job)
    db_session.commit()

    response = client.post(f"/api/jobs/{job.id}/revert-applied", json={"requeue": True})

    assert response.status_code == 409
    db_session.refresh(job)
    assert job.status == JOB_STATUS_APPLIED


def test_done_requeue_corrects_latest_success_and_preserves_materials(db_session, client):
    item, job, task, record, track = _queue_with_success(db_session)
    finished_at = record.finished_at
    assert finished_at is not None
    older = ApplyTaskItem(
        job_id=job.id,
        task_id=task.id,
        status=ITEM_STATUS_SUCCESS,
        finished_at=finished_at - timedelta(days=1),
    )
    deleted = ApplyTaskItem(
        job_id=job.id,
        task_id=task.id,
        status=ITEM_STATUS_SUCCESS,
        finished_at=finished_at + timedelta(days=1),
        deleted_at=utcnow(),
    )
    db_session.add_all([older, deleted])
    db_session.commit()

    path = f"/api/apply/queue/{item.id}/requeue"
    response = client.post(path)
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == QUEUE_STATUS_PENDING
    assert data["greeting"] == "Example greeting"
    assert data["greeting_confirmed"] is True
    assert data["resume_id"] == item.resume_id
    assert data["image_ids"] == [12]
    assert data["last_apply_status"] == ITEM_STATUS_FAILED
    assert data["last_failure_category"] == FAILURE_UNCONFIRMED
    assert data["last_failure_detail"] == "人工核对未送达，已退回待投递"
    [listed] = client.get("/api/apply/queue").json()["items"]
    assert listed["last_failure_detail"] == data["last_failure_detail"]

    assert client.post(path).json() == data
    db_session.expire_all()
    assert record.status == ITEM_STATUS_FAILED
    assert record.failure_category == FAILURE_UNCONFIRMED
    assert record.failure_detail == "人工核对未送达，已退回待投递"
    assert older.status == deleted.status == ITEM_STATUS_SUCCESS
    assert (task.succeeded, task.failed, task.processed) == (0, 3, 3)
    assert job.status == JOB_STATUS_OPEN
    assert track.deleted_at is not None


@pytest.mark.parametrize("status", [QUEUE_STATUS_FAILED, QUEUE_STATUS_SKIPPED])
def test_retry_other_states_leaves_successful_history_alone(db_session, status):
    item, job, task, record, track = _queue_with_success(db_session, status=status)

    result = apply_service.requeue_queue_item(db_session, item.id)

    assert result.status == QUEUE_STATUS_PENDING
    assert record.status == ITEM_STATUS_SUCCESS
    assert (task.succeeded, task.failed) == (1, 2)
    assert job.status == JOB_STATUS_APPLIED
    assert track.deleted_at is None


@pytest.mark.parametrize("progress", ["interview", "confirmed_event", "manual_track"])
def test_requeue_preserves_progress(db_session, progress):
    track_status = STATUS_INTERVIEW if progress == "interview" else STATUS_APPLIED
    item, _, _, record, track = _queue_with_success(db_session, track_status=track_status)
    if progress == "confirmed_event":
        db_session.add(
            ApplicationTrackEvent(
                track_id=track.id, to_status=STATUS_INTERVIEW, user_confirmed=True
            )
        )
    if progress == "manual_track":
        track.source = SOURCE_MANUAL
    db_session.commit()

    apply_service.requeue_queue_item(db_session, item.id, reason="  Checked the site  ")

    assert track.deleted_at is None
    assert track.status == track_status
    assert record.failure_detail == "Checked the site"


def test_missing_queue_item_returns_404(client):
    assert client.post("/api/apply/queue/999999/requeue").status_code == 404


def test_requeue_closed_job_reopens_it_and_preserves_history(db_session, client):
    item, job, task, record, track = _queue_with_success(db_session, status=QUEUE_STATUS_SKIPPED)
    job.status = JOB_STATUS_CLOSED
    job.updated_at = utcnow() - timedelta(days=1)
    record.status = ITEM_STATUS_SKIPPED
    record.failure_category = FAILURE_JOB_CLOSED
    task.succeeded = 0
    task.skipped = 1
    db_session.commit()
    before = job.updated_at

    response = client.post(f"/api/apply/queue/{item.id}/requeue")

    assert response.status_code == 200
    assert response.json()["status"] == QUEUE_STATUS_PENDING
    db_session.expire_all()
    assert job.status == JOB_STATUS_OPEN
    assert job.updated_at > before
    assert record.status == ITEM_STATUS_SKIPPED
    assert record.failure_category == FAILURE_JOB_CLOSED
    assert task.skipped == 1
    assert track.deleted_at is None


def test_success_after_requeue_restores_original_track(db_session):
    job = Job(title="Platform engineer", company="Example Company", status=JOB_STATUS_APPLIED)
    db_session.add(job)
    db_session.flush()
    item = ApplyQueueItem(job_id=job.id, status=QUEUE_STATUS_DONE)
    db_session.add(item)
    target = {"company": job.company, "title": job.title, "job_id": job.id}
    tracker.record_applied(db_session, **target, applied_on="2026-09-17")
    db_session.commit()
    (track,) = tracker.list_tracks(db_session)

    result = apply_service.requeue_queue_item(db_session, item.id)
    assert result.status == QUEUE_STATUS_PENDING
    assert track.deleted_at is not None
    assert tracker.list_tracks(db_session) == []

    tracker.record_applied(
        db_session, **target, applied_on="2026-09-19", source=SOURCE_MANUAL, user_confirmed=True
    )
    db_session.commit()

    (restored,) = tracker.list_tracks(db_session)
    assert restored.id == track.id
    assert restored.deleted_at is None
    assert restored.applied_at == "2026-09-19"
    assert restored.status == STATUS_APPLIED
    assert restored.source == SOURCE_MANUAL
    event = (
        db_session.query(ApplicationTrackEvent)
        .filter_by(track_id=track.id, status_date=restored.applied_at)
        .one()
    )
    assert (event.from_status, event.to_status, event.user_confirmed) == ("", STATUS_APPLIED, True)


def test_source_and_latest_active_score_in_queue_outlets(db_session, client):
    item, job, task, _, _ = _queue_with_success(db_session, status=QUEUE_STATUS_PENDING)
    now = utcnow()
    job.source_url = "https://example.com/jobs/platform"
    db_session.add_all(
        [
            CandidateJob(imported_job_id=job.id, score_total=60, scored_at=now),
            CandidateJob(imported_job_id=job.id, score_total=105, scored_at=now),
            CandidateJob(imported_job_id=job.id, score_total=20, scored_at=now - timedelta(days=1)),
            CandidateJob(imported_job_id=job.id, score_total=None, scored_at=now),
            CandidateJob(imported_job_id=job.id, score_total=10, scored_at=now, deleted_at=now),
            ApplyTaskItem(
                job_id=job.id, task_id=task.id, status=ITEM_STATUS_RUNNING, started_at=now
            ),
        ]
    )
    db_session.commit()

    listing = client.get("/api/apply/queue")
    assert listing.status_code == 200
    row = listing.json()["items"][0]
    assert row["source_url"] == job.source_url
    assert row["candidate_score"] == 100
    assert row["last_apply_status"] == ITEM_STATUS_RUNNING
    assert row["last_apply_at"] is None
    assert row["last_failure_detail"] == ""
    single = apply_service.requeue_queue_item(db_session, item.id)
    assert single.source_url == job.source_url
    assert single.candidate_score == 100
