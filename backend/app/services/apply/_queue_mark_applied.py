# SPDX-License-Identifier: Apache-2.0
"""Synchronize a manually confirmed application."""

from datetime import date

from sqlalchemy.orm import Session

from ...models.apply import (
    ITEM_STATUS_FAILED,
    ITEM_STATUS_SKIPPED,
    ITEM_STATUS_SUCCESS,
    QUEUE_STATUS_DONE,
    ApplyQueueItem,
    ApplyTask,
    ApplyTaskItem,
)
from ...models.job import JOB_STATUS_APPLIED, Job
from ...models.profile import utcnow
from ...models.tracker import ApplicationTrack
from ...schemas.job import JobMarkAppliedResult
from .. import tracker, trash
from ._base import ApplyNotFound


def _confirm_record(db: Session, record: ApplyTaskItem | None) -> bool:
    if record is None or record.status not in (ITEM_STATUS_FAILED, ITEM_STATUS_SKIPPED):
        return False
    previous_status = record.status
    record.status = ITEM_STATUS_SUCCESS
    record.failure_category = ""
    record.failure_detail = ""
    record.failure_step = ""
    record.failure_target = ""
    record.failure_reason = ""
    task = db.get(ApplyTask, record.task_id)
    if task is not None:
        task.succeeded += 1
        if previous_status == ITEM_STATUS_FAILED:
            task.failed = max(0, task.failed - 1)
        else:
            task.skipped = max(0, task.skipped - 1)
    return True


def _record_track(
    db: Session,
    job: Job,
    record: ApplyTaskItem | None,
    queue_item: ApplyQueueItem | None,
    applied_on: date | None,
) -> tuple[ApplicationTrack | None, bool]:
    existing = (
        db.query(ApplicationTrack)
        .filter(ApplicationTrack.job_id == job.id, trash.live_only(ApplicationTrack))
        .order_by(ApplicationTrack.id.desc())
        .first()
    )
    if existing is not None:
        return existing, False
    delivery = next(
        (
            item
            for item in (record, queue_item)
            if item and (item.resume_id or item.external_resume_id)
        ),
        None,
    )
    company = next(
        (
            name.strip()
            for name in (job.company, record and record.company, queue_item and queue_item.company)
            if name and name.strip()
        ),
        "",
    )
    return tracker.record_applied(
        db,
        company=company,
        title=job.title,
        job_id=job.id,
        applied_on=applied_on.isoformat() if applied_on else "",
        resume_id=delivery.resume_id if delivery else None,
        resume_title=delivery.resume_title if isinstance(delivery, ApplyTaskItem) else "",
        external_resume_id=delivery.external_resume_id if delivery else None,
        user_confirmed=True,
    )


def mark_job_applied(
    db: Session, job_id: int, *, applied_on: date | None = None
) -> JobMarkAppliedResult:
    now = utcnow()
    # Start with a write to serialize corrections before reading linked rows.
    marked = bool(
        db.query(Job)
        .filter(Job.id == job_id, Job.status != JOB_STATUS_APPLIED, trash.live_only(Job))
        .update({Job.status: JOB_STATUS_APPLIED, Job.updated_at: now})
    )
    job = db.get(Job, job_id, populate_existing=True)
    if job is None or trash.is_deleted(job):
        raise ApplyNotFound("岗位不存在或已被删除")

    item = db.query(ApplyQueueItem).filter_by(job_id=job_id).one_or_none()
    updated_queue = item is not None and item.status != QUEUE_STATUS_DONE
    if item is not None and updated_queue:
        item.status = QUEUE_STATUS_DONE
        item.closed_alternatives = {}
        item.updated_at = now

    record = (
        db.query(ApplyTaskItem)
        .filter(ApplyTaskItem.job_id == job_id, trash.live_only(ApplyTaskItem))
        .order_by(ApplyTaskItem.finished_at.desc().nulls_last(), ApplyTaskItem.id.desc())
        .first()
    )
    updated_apply_record = _confirm_record(db, record)
    track, created_track = _record_track(db, job, record, item, applied_on)
    result = JobMarkAppliedResult(
        job_id=job.id,
        status=job.status,
        updated_at=job.updated_at,
        marked=marked,
        updated_queue=updated_queue,
        updated_apply_record=updated_apply_record,
        track_id=track.id if track else None,
        created_track=created_track,
    )
    db.commit()
    return result
