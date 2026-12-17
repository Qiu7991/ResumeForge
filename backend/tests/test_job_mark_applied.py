# SPDX-License-Identifier: Apache-2.0
from datetime import timedelta

import pytest
from app.models.apply import (
    FAILURE_JOB_CLOSED,
    ITEM_STATUS_FAILED,
    ITEM_STATUS_SKIPPED,
    ITEM_STATUS_SUCCESS,
    QUEUE_STATUS_DONE,
    QUEUE_STATUS_FAILED,
    QUEUE_STATUS_SKIPPED,
    TASK_KIND_APPLY,
    ApplyQueueItem,
    ApplyTask,
    ApplyTaskItem,
)
from app.models.external_resume import ExternalResume
from app.models.job import JOB_STATUS_APPLIED, JOB_STATUS_CLOSED, JOB_STATUS_OPEN, Job
from app.models.profile import utcnow
from app.models.resume import ResumeRecord
from app.models.tracker import SOURCE_APPLY, STATUS_APPLIED, STATUS_INTERVIEW, ApplicationTrack
from app.models.user_file import UserFile
from app.services import trash


def _make_job(db, status=JOB_STATUS_OPEN):
    job = Job(title="Platform engineer", company="Example company", status=status)
    db.add(job)
    db.flush()
    return job


@pytest.mark.parametrize(
    ("record_status", "queue_status", "job_status"),
    [
        (ITEM_STATUS_FAILED, QUEUE_STATUS_FAILED, JOB_STATUS_OPEN),
        (ITEM_STATUS_SKIPPED, QUEUE_STATUS_SKIPPED, JOB_STATUS_CLOSED),
    ],
)
def test_mark_applied_updates_linked_rows_once(
    db_session, client, record_status, queue_status, job_status
):
    db = db_session
    job = _make_job(db, job_status)
    resume = ResumeRecord(title="Queue resume")
    task = ApplyTask(kind=TASK_KIND_APPLY, total=3, processed=3, failed=2, skipped=1)
    db.add_all([resume, task])
    db.flush()
    item = ApplyQueueItem(
        job_id=job.id, status=queue_status, resume_id=resume.id, closed_alternatives={"results": []}
    )
    record = ApplyTaskItem(
        task_id=task.id,
        job_id=job.id,
        status=record_status,
        finished_at=utcnow(),
        failure_category=FAILURE_JOB_CLOSED,
        failure_detail="Closed",
        failure_step="submit",
        failure_target="apply",
        failure_reason="closed",
    )
    ignored = ApplyTaskItem(
        task_id=task.id,
        job_id=job.id,
        status=ITEM_STATUS_FAILED,
        finished_at=utcnow() + timedelta(seconds=1),
        deleted_at=utcnow(),
    )
    unfinished = ApplyTaskItem(task_id=task.id, job_id=job.id, status=ITEM_STATUS_FAILED)
    db.add_all([item, record, ignored, unfinished])
    db.commit()

    url = f"/api/jobs/{job.id}/mark-applied"
    response = client.post(url)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["status"] == JOB_STATUS_APPLIED
    assert result["marked"] and result["updated_queue"] and result["updated_apply_record"]
    assert result["created_track"]
    for row in (job, item, record, ignored, unfinished, task):
        db.refresh(row)
    assert job.status == JOB_STATUS_APPLIED
    assert item.status == QUEUE_STATUS_DONE
    assert item.closed_alternatives == {}
    assert record.status == ITEM_STATUS_SUCCESS
    assert not any(
        (
            record.failure_category,
            record.failure_detail,
            record.failure_step,
            record.failure_target,
            record.failure_reason,
        )
    )
    assert ignored.status == unfinished.status == ITEM_STATUS_FAILED
    assert task.succeeded == 1
    assert task.failed == (1 if record_status == ITEM_STATUS_FAILED else 2)
    assert task.skipped == (0 if record_status == ITEM_STATUS_SKIPPED else 1)

    track = db.get(ApplicationTrack, result["track_id"])
    assert track is not None
    assert (track.job_id, track.status, track.source, track.resume_id) == (
        job.id,
        STATUS_APPLIED,
        SOURCE_APPLY,
        resume.id,
    )

    repeated = client.post(url).json()
    assert repeated == {
        **result,
        "marked": False,
        "updated_queue": False,
        "updated_apply_record": False,
        "created_track": False,
    }
    db.refresh(task)
    assert task.succeeded == 1


def test_manual_mark_and_immediate_revert(db_session, client):
    db = db_session
    job = _make_job(db)
    db.commit()
    marked = client.post(f"/api/jobs/{job.id}/mark-applied", json={}).json()
    assert marked["created_track"] and marked["track_id"]
    assert not marked["updated_queue"] and not marked["updated_apply_record"]
    assert db.query(ApplyQueueItem).count() == db.query(ApplyTaskItem).count() == 0

    corrected = client.post(f"/api/jobs/{job.id}/revert-applied", json={}).json()
    assert corrected["corrected"] and corrected["trashed_tracks"] == 1
    track = db.get(ApplicationTrack, marked["track_id"])
    assert track is not None and trash.is_deleted(track)


def test_mark_applied_reuses_progress_after_job_rename(db_session, client):
    db = db_session
    job = _make_job(db)
    progress = ApplicationTrack(
        job_id=job.id, title="Previous title", company=job.company, status=STATUS_INTERVIEW
    )
    db.add(progress)
    db.commit()

    marked = client.post(f"/api/jobs/{job.id}/mark-applied").json()
    assert marked["track_id"] == progress.id
    assert not marked["created_track"]
    db.refresh(progress)
    assert progress.status == STATUS_INTERVIEW
    assert db.query(ApplicationTrack).count() == 1


def test_mark_applied_missing_or_trashed_job(db_session, client):
    job = _make_job(db_session)
    trash.soft_delete(db_session, "job", job)
    db_session.commit()

    assert client.post(f"/api/jobs/{job.id}/mark-applied").status_code == 404
    assert client.post(f"/api/jobs/{job.id + 1}/mark-applied").status_code == 404


def test_mark_applied_prefers_external_resume_from_latest_record(db_session, client):
    db = db_session
    job = _make_job(db)
    file = UserFile(
        sha256="0" * 64,
        disk_name="resume.txt",
        original_name="resume.txt",
        mime="text/plain",
        size=1,
        source_type="external_resume",
    )
    internal = ResumeRecord(title="Queue resume")
    task = ApplyTask(kind=TASK_KIND_APPLY, total=1, processed=1, failed=1)
    db.add_all([file, internal, task])
    db.flush()
    external = ExternalResume(file_id=file.id, original_file_id=file.id, name="Submitted resume")
    db.add(external)
    db.flush()
    db.add_all(
        [
            ApplyQueueItem(job_id=job.id, resume_id=internal.id),
            ApplyTaskItem(
                task_id=task.id,
                job_id=job.id,
                status=ITEM_STATUS_FAILED,
                external_resume_id=external.id,
                finished_at=utcnow(),
            ),
        ]
    )
    db.commit()

    response = client.post(f"/api/jobs/{job.id}/mark-applied", json={"applied_on": "2026-12-15"})
    assert response.status_code == 200, response.text
    track = db.get(ApplicationTrack, response.json()["track_id"])
    assert track is not None
    assert track.external_resume_id == external.id
    assert track.resume_id is None
    assert track.resume_title == external.name
    assert track.applied_at == "2026-12-15"
