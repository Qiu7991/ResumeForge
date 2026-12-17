# SPDX-License-Identifier: Apache-2.0
"""Duplicate details shared by the two collection pipelines."""

from datetime import UTC
from typing import Literal, TypedDict

from sqlalchemy.orm import Session

from ..models.job import Job
from ..models.material import CandidateJob
from . import trash
from .candidate_jobs import find_staged_candidate_detail
from .job.job_service import JobIdentityMatch, find_by_job_identity_detail
from .sites.base import SearchResult

MAX_DUPLICATE_ITEMS = 200
MAX_IN_RUN_DUPLICATE_ITEMS = 50
DuplicateReason = Literal["existing_job", "existing_candidate", "trashed_job", "in_run"]


class DuplicateItem(TypedDict):
    title: str
    company: str
    city: str
    salary: str
    source_url: str
    source: str
    job_type: str
    reason: DuplicateReason
    existing_id: int | None
    existing_created_at: str | None
    match_type: JobIdentityMatch
    existing_title: str
    existing_score: int | None


def known_job_of(session: Session, result: SearchResult) -> Job | None:
    return known_job_detail(session, result)[0]


def known_job_detail(session: Session, result: SearchResult) -> tuple[Job | None, JobIdentityMatch]:
    return find_by_job_identity_detail(
        session, Job, title=result.title, company=result.company, source_url=result.url
    )


def known_record_of(
    session: Session, result: SearchResult, *, job: Job | None
) -> Job | CandidateJob | None:
    return known_record_detail(session, result, job_match=(job, ""))[0]


def known_record_detail(
    session: Session, result: SearchResult, *, job_match: tuple[Job | None, JobIdentityMatch]
) -> tuple[Job | CandidateJob | None, JobIdentityMatch]:
    if job_match[0] is not None:
        return job_match
    return find_staged_candidate_detail(
        session, title=result.title, company=result.company, source_url=result.url
    )


def build_duplicate_item(
    result: SearchResult,
    existing: Job | CandidateJob | None = None,
    *,
    match_type: JobIdentityMatch = "",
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
        "source": result.source,
        "job_type": str((result.extra or {}).get("job_type") or ""),
        "reason": reason,
        "match_type": match_type if existing is not None else "",
        "existing_title": existing.title if existing is not None else "",
        "existing_score": existing.score_total if isinstance(existing, CandidateJob) else None,
        "existing_id": existing.id if existing is not None else None,
        "existing_created_at": created_at.isoformat() if created_at is not None else None,
    }
