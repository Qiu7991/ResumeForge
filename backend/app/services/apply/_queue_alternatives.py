# SPDX-License-Identifier: Apache-2.0
"""Probe and replace closed application targets without changing delivery materials."""

from __future__ import annotations

import logging
from typing import Any
from urllib.parse import urlsplit

from sqlalchemy.orm import Session

from ...models.apply import (
    FAILURE_JOB_CLOSED,
    ITEM_STATUS_RUNNING,
    QUEUE_STATUS_PENDING,
    QUEUE_STATUS_SKIPPED,
    ApplyQueueItem,
    ApplyTaskItem,
)
from ...models.job import JOB_STATUS_CLOSED, JOB_STATUS_OPEN, Job
from ...models.profile import utcnow
from ...schemas.apply import (
    ApplyQueueItemOut,
    ClosedAlternativesOut,
    QueueSwitchTargetRequest,
)
from ..browser.browser_inputs import BrowserError
from ..browser.cdp_client import CdpClient, CdpError
from ..browser_gate import claim_closed_probe
from ..sites.boss_closed_alternatives import canonical_boss_job_url
from ..sites.registry import SiteRegistry, get_registry
from ._base import ApplyBadRequest, ApplyConflict, ApplyNotFound, ApplyServiceError
from ._queue import _queue_out
from ._queue_resolve import _last_apply_results
from ._site_browser import get_browser_manager

logger = logging.getLogger(__name__)


def _closed_target(db: Session, item_id: int) -> tuple[ApplyQueueItem, Job, ApplyTaskItem | None]:
    item = db.get(ApplyQueueItem, item_id)
    if item is None:
        raise ApplyNotFound("投递队列条目不存在或已被移除")
    job = db.get(Job, item.job_id) if item.job_id is not None else None
    if job is None or job.deleted_at is not None:
        raise ApplyNotFound("关联的岗位不存在或已被删除")
    last = _last_apply_results(db, [job.id]).get(job.id)
    if last is not None and last.status == ITEM_STATUS_RUNNING:
        raise ApplyConflict("该岗位正在投递，请等本次投递结束后再试")
    closed = job.status == JOB_STATUS_CLOSED or (
        last is not None and last.failure_category == FAILURE_JOB_CLOSED
    )
    if item.status != QUEUE_STATUS_SKIPPED or not closed:
        raise ApplyConflict("该队列条目当前不处于岗位已关闭状态，请刷新队列")
    return item, job, last


def _probe(
    registry: SiteRegistry, client: CdpClient, job: Job, *, open_original: bool = False
) -> dict[str, Any]:
    adapter = registry.resolve_for_job(job)
    probe = getattr(adapter, "probe_closed_alternatives", None)
    result = probe(client, job, open_original=open_original) if callable(probe) else None
    return ClosedAlternativesOut.model_validate(result).model_dump() if result else {}


def _store_probe(
    db: Session, item_id: int, job_id: int, source_url: str, result: dict[str, Any]
) -> bool:
    # A slow probe must never restore alternatives after a concurrent switch or requeue.
    same_source = (
        db.query(Job.id)
        .filter(Job.id == job_id, Job.source_url == source_url, Job.deleted_at.is_(None))
        .exists()
    )
    updated = (
        db.query(ApplyQueueItem)
        .filter(
            ApplyQueueItem.id == item_id,
            ApplyQueueItem.job_id == job_id,
            ApplyQueueItem.status == QUEUE_STATUS_SKIPPED,
            same_source,
        )
        .update({ApplyQueueItem.closed_alternatives: result, ApplyQueueItem.updated_at: utcnow()})
    )
    db.commit()
    return bool(updated)


def probe_closed_job_after_skip(
    db: Session, job_id: int | None, client: CdpClient, registry: SiteRegistry
) -> None:
    """Best effort, after the original skip transaction is committed."""
    if job_id is None:
        return
    try:
        item = (
            db.query(ApplyQueueItem).filter_by(job_id=job_id, status=QUEUE_STATUS_SKIPPED).first()
        )
        job = db.get(Job, job_id) if item is not None else None
        if item is None or job is None or job.deleted_at is not None:
            return
        source_url = job.source_url
        result = _probe(registry, client, job)
        if result:
            _store_probe(db, item.id, job_id, source_url, result)
    except Exception:  # noqa: BLE001 - the optional probe must not interrupt a delivery batch
        logger.warning(
            "Could not save closed-job alternatives for job_id=%s", job_id, exc_info=True
        )
        db.rollback()


def _probe_in_browser(db: Session, job: Job) -> dict[str, Any]:
    try:
        client = get_browser_manager(db).client()
    except (BrowserError, CdpError) as exc:
        raise ApplyConflict(str(exc)) from exc
    target_id = ""
    try:
        # Use a temporary tab so a manual check never navigates a page the user already opened.
        target_id = client.new_tab()
        if not target_id:
            raise CdpError("未能打开探测标签页")
        return _probe(get_registry(), client, job, open_original=True)
    except Exception as exc:  # noqa: BLE001 - expose a retryable error for the manual action
        logger.warning("Manual closed-job alternative probe failed", exc_info=True)
        raise ApplyServiceError(
            "未能读取公司在招职位，请检查专用浏览器中的 BOSS 登录状态后重试", 502
        ) from exc
    finally:
        try:
            if target_id:
                client.send("Target.closeTarget", {"targetId": target_id}, timeout=1)
        except CdpError:
            logger.debug("Temporary company probe tab could not be closed", exc_info=True)
        finally:
            client.close()


def probe_queue_alternatives(db: Session, item_id: int) -> ApplyQueueItemOut:
    item, job, last = _closed_target(db, item_id)
    if not canonical_boss_job_url(job.source_url):
        raise ApplyBadRequest("该岗位没有可探测的 BOSS 直聘岗位链接")
    source_url = job.source_url
    with claim_closed_probe() as blocker:
        if blocker:
            raise ApplyConflict(blocker)
        result = _probe_in_browser(db, job)
        if not result:
            raise ApplyServiceError(
                "未找到公司在招职位页，请检查专用浏览器中的 BOSS 登录状态后重试", 502
            )
        if not _store_probe(db, item_id, job.id, source_url, result):
            raise ApplyConflict("探测期间岗位已变更，请刷新队列")
    db.refresh(item)
    return _queue_out(db, item, job, last)


def switch_queue_target(
    db: Session, item_id: int, payload: QueueSwitchTargetRequest
) -> ApplyQueueItemOut:
    target = canonical_boss_job_url(payload.url)
    if not target:
        raise ApplyBadRequest("请输入完整的 BOSS 直聘岗位链接")
    item, job, last = _closed_target(db, item_id)
    if target == canonical_boss_job_url(job.source_url):
        raise ApplyBadRequest("新链接与已关闭岗位相同，请选择其他在招岗位")
    now = utcnow()
    # Claim the transition before checking conflicts. SQLite serializes these writes so two
    # queue items cannot both claim the same target between the lookup and commit.
    changed = (
        db.query(ApplyQueueItem)
        .filter(
            ApplyQueueItem.id == item_id,
            ApplyQueueItem.job_id == job.id,
            ApplyQueueItem.status == QUEUE_STATUS_SKIPPED,
        )
        .update(
            {
                ApplyQueueItem.status: QUEUE_STATUS_PENDING,
                ApplyQueueItem.greeting_confirmed: False,
                ApplyQueueItem.closed_alternatives: {},
                ApplyQueueItem.updated_at: now,
            }
        )
    )
    if not changed:
        db.rollback()
        raise ApplyConflict("岗位已变更，请刷新队列后重试")
    near_matches = (
        db.query(Job.source_url)
        .join(ApplyQueueItem, ApplyQueueItem.job_id == Job.id)
        .filter(Job.id != job.id, Job.source_url.contains(urlsplit(target).path, autoescape=True))
    )
    if any(canonical_boss_job_url(url) == target for (url,) in near_matches):
        db.rollback()
        raise ApplyConflict("该岗位已在投递队列中，请打开已有条目")
    job.source_url = target
    job.status = JOB_STATUS_OPEN
    job.updated_at = now
    if payload.title:
        job.title = item.job_title = payload.title
    if payload.salary:
        job.salary = payload.salary
    if payload.location:
        job.location = payload.location
    db.commit()
    db.refresh(item)
    return _queue_out(db, item, job, last)
