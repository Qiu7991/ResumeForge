# SPDX-License-Identifier: Apache-2.0
from typing import Any

from sqlalchemy.orm import Session

from ...models.company_research import CompanyResearchRun
from ...models.job import Job
from ...models.material import CandidateJob
from ...models.tracker import ApplicationTrack
from ..candidate_jobs import _filtered_query as candidate_query
from ..candidate_jobs import candidate_or_none
from ..job.company_research_store import normalize_company_name
from ..job.job_queries import filtered_query, jobs_by_ids
from .inputs import CandidateJobDetail, CandidateJobs, JobDetail, RecordNotFound, SearchJobs


def _job_summary(job: Job) -> dict[str, Any]:
    return {
        "id": job.id,
        "folder_id": job.folder_id,
        "folder_name": job.folder_name,
        "title": job.title,
        "company": job.company,
        "salary": job.salary,
        "location": job.location,
        "status": job.status,
        "favorite": job.favorite,
        "updated_at": job.updated_at,
    }


def search_jobs(db: Session, args: SearchJobs) -> dict[str, Any]:
    query = filtered_query(
        db, args.keyword, "", args.status, args.favorite, "", folder_id=args.folder_id
    )
    if args.company:
        query = query.filter(Job.company.contains(args.company, autoescape=True))
    total = query.count()
    rows = (
        query.order_by(Job.updated_at.desc(), Job.id.desc())
        .offset((args.page - 1) * args.page_size)
        .limit(args.page_size)
        .all()
    )
    return {
        "items": [_job_summary(job) for job in rows],
        "total": total,
        "page": args.page,
        "page_size": args.page_size,
    }


def get_job_detail(db: Session, args: JobDetail) -> dict[str, Any]:
    jobs, _ = jobs_by_ids(db, [args.job_id])
    if not jobs:
        raise RecordNotFound("找不到该岗位，或岗位已移入回收站。")
    job = jobs[0]
    research_query = db.query(CompanyResearchRun).filter(CompanyResearchRun.brief_markdown != "")
    company = normalize_company_name(job.company)
    research = (
        research_query.filter(
            (CompanyResearchRun.job_id == job.id) | (CompanyResearchRun.company == company)
            if company
            else CompanyResearchRun.job_id == job.id
        )
        .order_by(CompanyResearchRun.created_at.desc(), CompanyResearchRun.id.desc())
        .first()
    )
    tracks = (
        db.query(ApplicationTrack.id, ApplicationTrack.status, ApplicationTrack.updated_at)
        .filter(ApplicationTrack.job_id == job.id, ApplicationTrack.deleted_at.is_(None))
        .order_by(ApplicationTrack.updated_at.desc(), ApplicationTrack.id.desc())
        .limit(20)
        .all()
    )
    return {
        **_job_summary(job),
        "job_type": job.job_type,
        "description": job.description,
        "requirements": job.requirements,
        "additional_info": job.additional_info,
        "keywords": job.keywords,
        "source": job.origin_source or job.source,
        "posted_at": job.posted_at,
        "note": job.note,
        "company_background": research.brief_markdown if research else None,
        "applications": [dict(track._mapping) for track in tracks],
    }


def _candidate_summary(job: CandidateJob) -> dict[str, Any]:
    reason = (job.score_payload or {}).get("reason")
    return {
        "id": job.id,
        "title": job.title,
        "company": job.company,
        "salary": job.salary,
        "location": job.location,
        "source": job.source,
        "job_type": job.job_type,
        "status": job.status,
        "imported_job_id": job.imported_job_id,
        "score_total": job.score_total,
        "score_reason": reason[:300] if isinstance(reason, str) else "",
        "updated_at": job.updated_at,
    }


def list_candidate_jobs(db: Session, args: CandidateJobs) -> dict[str, Any]:
    query = candidate_query(db, status=args.status, keyword=args.keyword)
    if args.imported is not None:
        query = query.filter((CandidateJob.imported_job_id.is_not(None)) == args.imported)
    if args.min_score is not None:
        query = query.filter(CandidateJob.score_total >= args.min_score)
    total = query.count()
    rows = (
        query.order_by(CandidateJob.created_at.desc(), CandidateJob.id.desc())
        .offset((args.page - 1) * args.page_size)
        .limit(args.page_size)
        .all()
    )
    return {
        "items": [_candidate_summary(job) for job in rows],
        "total": total,
        "page": args.page,
        "page_size": args.page_size,
    }


def get_candidate_job_detail(db: Session, args: CandidateJobDetail) -> dict[str, Any]:
    job = candidate_or_none(db, args.candidate_id)
    if job is None:
        raise RecordNotFound("找不到该候选岗位，或岗位已移入回收站。")
    return {
        **_candidate_summary(job),
        "raw_text": job.raw_text,
        "description": job.description,
        "requirements": job.requirements,
        "additional_info": job.additional_info,
        "note": job.note,
        "score": {key: value for key, value in (job.score_payload or {}).items() if key != "error"},
        "scored_at": job.scored_at,
    }
