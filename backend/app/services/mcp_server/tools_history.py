# SPDX-License-Identifier: Apache-2.0
from typing import Any

from sqlalchemy.orm import Query, Session

from ...models.interview import InterviewSession
from ...models.interview_experience import InterviewExperience
from ...models.interview_review_record import InterviewReviewRecord
from ...models.tracker import ApplicationTrack
from .inputs import Applications


def _recent(
    query: Query[Any],
    model: type[ApplicationTrack | InterviewExperience | InterviewReviewRecord | InterviewSession],
    args: Applications,
) -> list[Any]:
    if args.job_id is not None:
        query = query.filter(model.job_id == args.job_id)
    if args.company:
        query = query.filter(model.company.contains(args.company, autoescape=True))
    return query.order_by(model.updated_at.desc(), model.id.desc()).limit(args.limit).all()


def list_applications_and_interviews(db: Session, args: Applications) -> dict[str, Any]:
    applications = _recent(
        db.query(
            ApplicationTrack.id,
            ApplicationTrack.job_id,
            ApplicationTrack.company,
            ApplicationTrack.title,
            ApplicationTrack.status,
            ApplicationTrack.stage_note,
            ApplicationTrack.applied_at,
            ApplicationTrack.status_date,
            ApplicationTrack.channel,
            ApplicationTrack.updated_at,
        ).filter(ApplicationTrack.deleted_at.is_(None)),
        ApplicationTrack,
        args,
    )
    experiences = _recent(
        db.query(InterviewExperience).filter(InterviewExperience.deleted_at.is_(None)),
        InterviewExperience,
        args,
    )
    reviews = _recent(
        db.query(InterviewReviewRecord).filter(InterviewReviewRecord.deleted_at.is_(None)),
        InterviewReviewRecord,
        args,
    )
    sessions = _recent(db.query(InterviewSession), InterviewSession, args)
    return {
        "applications": [dict(row._mapping) for row in applications],
        "interview_experiences": [
            {
                "id": row.id,
                "job_id": row.job_id,
                "company": row.company,
                "position": row.position,
                "round_type": row.round_type,
                "interview_date": row.interview_date,
                "summary": (row.content or "")[:400],
                "updated_at": row.updated_at,
            }
            for row in experiences
        ],
        "interview_reviews": [
            {
                "id": row.id,
                "job_id": row.job_id,
                "company": row.company,
                "job_title": row.job_title,
                "question_count": len(row.questions or []),
                "summary": (row.analysis or {}).get("summary", ""),
                "updated_at": row.updated_at,
            }
            for row in reviews
        ],
        "mock_interviews": [
            {
                "id": row.id,
                "job_id": row.job_id,
                "company": row.company,
                "job_title": row.job_title,
                "status": row.status,
                "summary": (row.report or {}).get("summary", ""),
                "updated_at": row.updated_at,
            }
            for row in sessions
        ],
    }
