# SPDX-License-Identifier: Apache-2.0
"""Duplicate details shared by the two collection pipelines."""

from datetime import UTC
from typing import Literal, TypedDict

from sqlalchemy.orm import Session

from ..models.job import Job
from ..models.material import CandidateJob
from . import trash
from .candidate_jobs import find_staged_candidate
from .job.job_service import find_job_by_identity
from .sites.base import SearchResult

MAX_DUPLICATE_ITEMS = 200
DuplicateReason = Literal["existing_job", "existing_candidate", "trashed_job", "in_run"]


class DuplicateItem(TypedDict):
    title: str
    company: str
    city: str
    salary: str
    source_url: str
    reason: DuplicateReason
    existing_id: int | None
    existing_created_at: str | None


def known_job_of(session: Session, result: SearchResult) -> Job | None:
    return find_job_by_identity(
        session, title=result.title, company=result.company, source_url=result.url
    )


def known_record_of(
    session: Session, result: SearchResult, *, job: Job | None
) -> Job | CandidateJob | None:
    if job is not None:
        return job
    return find_staged_candidate(
        session, title=result.title, company=result.company, source_url=result.url
    )


def build_duplicate_item(
    result: SearchResult, existing: Job | CandidateJob | None = None
) -> DuplicateItem:
    reason: DuplicateReason = "in_run"
    created_at = None
    if existing is not None:
        if isinstance(existing, Job):
            reason = "trashed_job" if trash.is_deleted(existing) else "existing_job"
            created_at = existing.created_at or existing.deleted_at
        else:
            reason = "existing_candidate"
            created_at = existing.created_at
    if created_at is not None and created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=UTC)
    return {
        "title": result.title,
        "company": result.company,
        "city": result.location,
        "salary": result.salary,
        "source_url": result.url,
        "reason": reason,
        "existing_id": existing.id if existing is not None else None,
        "existing_created_at": created_at.isoformat() if created_at is not None else None,
    }
