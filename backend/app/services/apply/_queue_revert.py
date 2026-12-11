# SPDX-License-Identifier: Apache-2.0
"""Record closed jobs and return queue items to pending after manual verification."""

from sqlalchemy.orm import Session

from ...models.apply import (
    FAILURE_UNCONFIRMED,
    ITEM_STATUS_FAILED,
    ITEM_STATUS_SUCCESS,
    QUEUE_STATUS_DONE,
    QUEUE_STATUS_PENDING,
    QUEUE_STATUS_SKIPPED,
    ApplyQueueItem,
    ApplyTask,
    ApplyTaskItem,
)
from ...models.job import JOB_STATUS_APPLIED, JOB_STATUS_CLOSED, JOB_STATUS_OPEN, Job
from ...models.profile import utcnow
from ...models.tracker import (
    SOURCE_APPLY,
    STATUS_APPLIED,
    ApplicationTrack,
    ApplicationTrackEvent,
)
from ...schemas.apply import ApplyQueueItemOut
from .. import trash
from ._base import ApplyNotFound
from ._queue import _queue_out
from ._queue_resolve import _last_apply_results


def mark_queue_skipped(db: Session, job_id: int | None) -> None:
    if job_id is None:
        return
    db.query(ApplyQueueItem).filter(
        ApplyQueueItem.job_id == job_id, ApplyQueueItem.status == QUEUE_STATUS_PENDING
    ).update({ApplyQueueItem.status: QUEUE_STATUS_SKIPPED, ApplyQueueItem.updated_at: utcnow()})


def mark_job_closed(db: Session, job_id: int | None) -> None:
    if job_id is None:
        return
    db.query(Job).filter(Job.id == job_id, Job.status.in_((JOB_STATUS_OPEN, ""))).update(
        {Job.status: JOB_STATUS_CLOSED, Job.updated_at: utcnow()}
    )


def _correct_success(db: Session, job_id: int, reason: str) -> None:
    record = (
        db.query(ApplyTaskItem)
        .filter(
            ApplyTaskItem.job_id == job_id,
            ApplyTaskItem.status == ITEM_STATUS_SUCCESS,
            trash.live_only(ApplyTaskItem),
        )
        .order_by(ApplyTaskItem.finished_at.desc().nulls_last(), ApplyTaskItem.id.desc())
        .first()
    )
    if record is not None:
        record.status = ITEM_STATUS_FAILED
        record.failure_category = FAILURE_UNCONFIRMED
        record.failure_detail = (reason or "").strip() or "人工核对未送达，已退回待投递"
        task = db.get(ApplyTask, record.task_id)
        if task is not None:
            task.succeeded = max(0, task.succeeded - 1)
            task.failed += 1


def _trash_unadvanced_tracks(db: Session, job_id: int) -> None:
    has_progress = (
        db.query(ApplicationTrackEvent.id)
        .filter(
            ApplicationTrackEvent.track_id == ApplicationTrack.id,
            ApplicationTrackEvent.user_confirmed.is_(True),
            ApplicationTrackEvent.to_status.not_in(("", STATUS_APPLIED)),
        )
        .exists()
    )
    tracks = (
        db.query(ApplicationTrack)
        .filter(
            ApplicationTrack.job_id == job_id,
            ApplicationTrack.status == STATUS_APPLIED,
            ApplicationTrack.source == SOURCE_APPLY,
            trash.live_only(ApplicationTrack),
            ~has_progress,
        )
        .all()
    )
    for track in tracks:
        trash.soft_delete(db, "track", track)


def requeue_queue_item(db: Session, item_id: int, *, reason: str = "") -> ApplyQueueItemOut:
    while True:
        item = db.get(ApplyQueueItem, item_id, populate_existing=True)
        if item is None:
            raise ApplyNotFound("投递队列条目不存在或已被移除")
        old_status = item.status
        if old_status == QUEUE_STATUS_PENDING:
            break
        # Claim the transition before correcting linked records so a repeated request
        # cannot roll back another attempt or decrement the batch twice.
        updated = (
            db.query(ApplyQueueItem)
            .filter(ApplyQueueItem.id == item_id, ApplyQueueItem.status == old_status)
            .update(
                {ApplyQueueItem.status: QUEUE_STATUS_PENDING, ApplyQueueItem.updated_at: utcnow()}
            )
        )
        if updated:
            break

    job_id = item.job_id
    job = db.get(Job, job_id) if job_id is not None else None
    if old_status != QUEUE_STATUS_PENDING:
        if old_status == QUEUE_STATUS_DONE and job_id is not None:
            _correct_success(db, job_id, reason)
            if job is not None and job.status == JOB_STATUS_APPLIED:
                job.status = JOB_STATUS_OPEN
                job.updated_at = utcnow()
            _trash_unadvanced_tracks(db, job_id)
        elif (
            old_status == QUEUE_STATUS_SKIPPED
            and job is not None
            and job.status == JOB_STATUS_CLOSED
        ):
            job.status = JOB_STATUS_OPEN
            job.updated_at = utcnow()
            item.closed_alternatives = {}
        db.commit()
        db.refresh(item)
    last_apply = _last_apply_results(db, [job_id]).get(job_id) if job_id is not None else None
    return _queue_out(db, item, job, last_apply)
