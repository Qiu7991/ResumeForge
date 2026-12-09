# SPDX-License-Identifier: Apache-2.0
from typing import Any

from sqlalchemy import literal, select, union_all
from sqlalchemy.orm import Session

from ...models.external_resume import ExternalResume
from ...models.resume import ResumeRecord
from ..trash import get_live
from .inputs import RecordNotFound, ResumeDetail, Resumes


def list_resumes(db: Session, args: Resumes) -> dict[str, Any]:
    internal = select(
        ResumeRecord.id,
        ResumeRecord.title.label("name"),
        literal("internal").label("kind"),
        ResumeRecord.job_id,
        ResumeRecord.updated_at,
    ).where(ResumeRecord.deleted_at.is_(None))
    external = select(
        ExternalResume.id,
        ExternalResume.name,
        literal("external").label("kind"),
        ExternalResume.job_id,
        ExternalResume.updated_at,
    ).where(ExternalResume.deleted_at.is_(None))
    if args.kind == "internal":
        listing = internal.subquery()
    elif args.kind == "external":
        listing = external.subquery()
    else:
        listing = union_all(internal, external).subquery()
    offset = (args.page - 1) * args.page_size
    rows = (
        db.execute(
            select(listing)
            .order_by(listing.c.updated_at.desc(), listing.c.kind, listing.c.id.desc())
            .offset(offset)
            .limit(args.page_size + 1)
        )
        .mappings()
        .all()
    )
    return {
        "items": [dict(row) for row in rows[: args.page_size]],
        "page": args.page,
        "page_size": args.page_size,
        "has_more": len(rows) > args.page_size,
    }


def get_resume_detail(db: Session, args: ResumeDetail) -> dict[str, Any]:
    if args.kind == "external":
        external = get_live(db, ExternalResume, args.resume_id)
        if external is None:
            raise RecordNotFound("找不到该外部简历，或简历已移入回收站。")
        return {
            "id": external.id,
            "kind": args.kind,
            "name": external.name,
            "job_id": external.job_id,
            "updated_at": external.updated_at,
            "note": external.note,
            "text": external.text,
        }
    internal = get_live(db, ResumeRecord, args.resume_id)
    if internal is None:
        raise RecordNotFound("找不到该内部简历，或简历已移入回收站。")
    return {
        "id": internal.id,
        "kind": args.kind,
        "name": internal.title,
        "job_id": internal.job_id,
        "updated_at": internal.updated_at,
        "note": internal.note,
        "content": internal.content,
    }
