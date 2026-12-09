# SPDX-License-Identifier: Apache-2.0
"""Read cached job mail without loading mailbox settings or contacting a provider."""

from pathlib import PureWindowsPath
from typing import Any

from sqlalchemy import Row, and_, func, or_, select
from sqlalchemy.orm import Session, load_only

from ...models.job import Job
from ...models.mail_account import MAIL_FOLDER_SENT, MailFolder
from ...models.mail_content import MailAttachment, MailMessage, MailThread
from ...models.tracker import ApplicationTrack
from ...runtime.dataset_scope import current_dataset_id
from ..mail.html_sanitize import html_to_text
from ..mail.queries import apply_message_view, message_matches_keyword
from .inputs import JobMailDetail, JobMails, RecordNotFound

_linked_job_id = func.coalesce(MailThread.linked_job_id, ApplicationTrack.job_id)
_IS_SENT = or_(MailMessage.is_sent.is_(True), MailFolder.role == MAIL_FOLDER_SENT)
_SUMMARY_COLUMNS = (
    MailMessage.id,
    MailMessage.subject,
    MailMessage.from_name,
    MailMessage.from_address,
    MailMessage.to_list,
    MailMessage.cc_list,
    MailMessage.received_at,
    MailMessage.snippet,
    MailMessage.has_attachment,
    MailMessage.remote_deleted_at,
)


def _job_messages(dataset_id: str):
    stmt = (
        select(
            MailMessage,
            _linked_job_id.label("linked_job_id"),
            Job.title.label("linked_job_title"),
            Job.company.label("linked_company"),
            ApplicationTrack.id.label("linked_track_id"),
            ApplicationTrack.status.label("linked_track_status"),
            _IS_SENT.label("is_sent"),
        )
        .join(
            MailFolder,
            and_(
                MailFolder.id == MailMessage.folder_id,
                MailFolder.dataset_key == dataset_id,
                MailFolder.account_id == MailMessage.account_id,
            ),
        )
        .outerjoin(
            MailThread,
            and_(
                MailThread.id == MailMessage.thread_id,
                MailThread.dataset_key == dataset_id,
                MailThread.account_id == MailMessage.account_id,
            ),
        )
        .outerjoin(
            ApplicationTrack,
            and_(
                ApplicationTrack.id == MailThread.linked_track_id,
                ApplicationTrack.deleted_at.is_(None),
            ),
        )
        .outerjoin(Job, and_(Job.id == _linked_job_id, Job.deleted_at.is_(None)))
        .where(MailMessage.dataset_key == dataset_id)
    )
    # Keep locally retained messages that were deleted on the mail server.
    return apply_message_view(stmt, "job")


def _addresses(rows: list | None) -> list[dict[str, str]]:
    return [
        {key: row[key] for key in ("name", "address") if isinstance(row.get(key), str)}
        for row in rows or []
        if isinstance(row, dict)
    ]


def _summary(row: Row) -> dict[str, Any]:
    message: MailMessage = row[0]
    return {
        "id": message.id,
        "subject": message.subject,
        "from_name": message.from_name,
        "from_address": message.from_address,
        "to": _addresses(message.to_list),
        "cc": _addresses(message.cc_list),
        "received_at": message.received_at,
        "snippet": message.snippet,
        "has_attachment": message.has_attachment,
        "remote_deleted": message.remote_deleted_at is not None,
        "linked_job_id": row.linked_job_id,
        "linked_job_title": row.linked_job_title,
        "linked_company": row.linked_company,
        "linked_track_id": row.linked_track_id,
        "linked_track_status": row.linked_track_status,
        "is_sent": row.is_sent,
    }


def list_job_mails(db: Session, args: JobMails) -> dict[str, Any]:
    stmt = _job_messages(current_dataset_id())
    if args.keyword:
        stmt = stmt.where(message_matches_keyword(args.keyword))
    if args.job_id is not None:
        stmt = stmt.where(_linked_job_id == args.job_id)
    if args.exclude_sent:
        stmt = stmt.where(~_IS_SENT)
    matching_ids = stmt.with_only_columns(MailMessage.id).subquery()
    total = db.scalar(select(func.count()).select_from(matching_ids)) or 0
    rows = db.execute(
        stmt.options(load_only(*_SUMMARY_COLUMNS, raiseload=True))
        .order_by(MailMessage.received_at.desc(), MailMessage.id.desc())
        .offset((args.page - 1) * args.page_size)
        .limit(args.page_size)
    )
    return {
        "items": [_summary(row) for row in rows],
        "total": total,
        "page": args.page,
        "page_size": args.page_size,
    }


def get_job_mail_detail(db: Session, args: JobMailDetail) -> dict[str, Any]:
    dataset_id = current_dataset_id()
    row = db.execute(
        _job_messages(dataset_id)
        .where(MailMessage.id == args.mail_id)
        .options(
            load_only(
                *_SUMMARY_COLUMNS,
                MailMessage.sent_at,
                MailMessage.body_text,
                MailMessage.body_html,
                raiseload=True,
            )
        )
    ).one_or_none()
    if row is None:
        raise RecordNotFound("找不到该求职邮件。")
    message: MailMessage = row[0]
    attachments = db.execute(
        select(MailAttachment.filename, MailAttachment.size_bytes, MailAttachment.content_type)
        .where(
            MailAttachment.message_id == message.id,
            MailAttachment.dataset_key == dataset_id,
        )
        .order_by(MailAttachment.id)
    )
    return {
        **_summary(row),
        "sent_at": message.sent_at,
        "body_text": message.body_text or html_to_text(message.body_html),
        "attachments": [
            {
                "filename": PureWindowsPath(filename).name,
                "size_bytes": size,
                "content_type": mime,
            }
            for filename, size, mime in attachments
        ],
    }
