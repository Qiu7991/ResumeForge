# SPDX-License-Identifier: Apache-2.0
"""Account for duplicates and stage the results of a keyword collection."""

import logging

from sqlalchemy.orm import Session

from ...models.material import CANDIDATE_JOB_PENDING, CandidateJob
from ..candidate_jobs import stage_candidate_job
from ..collect_duplicates import known_job_of, known_record_of
from ..sites.base import SearchResult
from .base import JobSiteAdapter, JobStub
from .collect_task import CollectTask
from .runner import dedup_key
from .sites.boss_font import salary_for_display

logger = logging.getLogger(__name__)


def stub_salary(stub: JobStub) -> str:
    return salary_for_display(stub.salary_decoded, stub.salary_raw, ok=stub.salary_decoded_ok).strip()


def list_result(stub: JobStub) -> SearchResult:
    return SearchResult(
        title=stub.title.strip(),
        company=stub.company.strip(),
        location=stub.location.strip(),
        salary=stub_salary(stub),
        url=stub.url.strip(),
    )


def deduplicate_keywords(task: CollectTask, stubs: list[JobStub]) -> list[JobStub]:
    unique: list[JobStub] = []
    seen: set[str] = set()
    for stub in stubs:
        key = dedup_key(stub.url)
        if not key:
            continue
        if key in seen:
            task.record_duplicate(list_result(stub))
            continue
        seen.add(key)
        unique.append(stub)
    return unique


def stage_results(
    session: Session,
    task: CollectTask,
    stubs: list[JobStub],
    adapter: JobSiteAdapter,
    *,
    persist: bool = True,
) -> list[int]:
    """Check existing rows even on stop, then stage new rows if requested."""
    created: dict[int, None] = {}
    duplicates = 0
    for stub in stubs:
        result = list_result(stub)
        if not result.title:
            continue
        existing = known_record_of(session, result, job=known_job_of(session, result))
        if existing is not None:
            if isinstance(existing, CandidateJob) and existing.id in created:
                existing = None
            task.record_duplicate(result, existing)
            duplicates += 1
            continue
        if not persist:
            continue
        candidate = stage_candidate_job(
            session,
            title=result.title,
            company=result.company,
            location=result.location,
            salary=result.salary,
            source_url=result.url,
            source=adapter.name,
            task_id=None,
            job_type=stub.job_type.strip(),
        )
        candidate.status = CANDIDATE_JOB_PENDING
        created[candidate.id] = None

    if persist:
        session.commit()
        task.duplicates = duplicates
        logger.info("采集落暂存区：新建 %s 条，重复跳过 %s 条", len(created), duplicates)
    return list(created)
