# SPDX-License-Identifier: Apache-2.0
"""备选岗位的只读查询（批量按 id 取存活候选 + 列表出口注水）。

从 api/candidate_jobs.py 搬来：services/candidate_jobs.py 已贴着 500 行预算，而
"按 id 批量取候选 + 只认未删除"是导出/批量操作共用的存在性校验。为什么放服务层：
这套取数口径属于备选岗位域，路由只该把缺失 id 映射成 404。

``with_queue_flags``（二开 2026-11-10，随 action 机制迁移到这里）：给候选列表补
「是否已在投递队列」与「采集时间」。路由侧（action）与工具侧共用。
"""

from __future__ import annotations

from sqlalchemy.orm import Session

from ..models.job import Job
from ..models.material import CANDIDATE_JOB_IMPORTED, CandidateJob
from ..schemas.material import CandidateJobOut
from .apply._queue import queued_job_ids
from .candidate_origin import is_collected_candidate
from .job_hunt.candidate_scoring import candidate_jd_experience
from .trash import live_only


def candidates_by_ids(
    db: Session, candidate_ids: list[int]
) -> tuple[list[CandidateJob], list[int]]:
    """按给定 id 顺序返回存活候选与缺失 id（回收站里的算"不存在"）。

    缺失 id 交给调用方映射成 404：错误形状是接口层契约，不归服务层管。
    """
    if not candidate_ids:
        return [], []
    rows = (
        db.query(CandidateJob)
        .filter(CandidateJob.id.in_(candidate_ids), live_only(CandidateJob))
        .all()
    )
    by_id = {candidate.id: candidate for candidate in rows}
    ordered = [by_id[candidate_id] for candidate_id in candidate_ids if candidate_id in by_id]
    missing = [candidate_id for candidate_id in candidate_ids if candidate_id not in by_id]
    return ordered, missing


def with_queue_flags(db: Session, rows: list[CandidateJob]) -> list[CandidateJobOut]:
    """给一批候选补上「是否已在投递队列」「采集时间」与「原岗位是否还在」。

    **一次查询算完全部**（``queued_job_ids`` 与存活 ``Job.id`` 都走 ``WHERE id IN (...)``），
    不逐条查：采集结果一次上百条，逐条查会让打开这一块随条数线性变慢。

    这些字段都只增不改：``status`` / ``imported_job_id`` 的语义原样保留——前端已有代码
    依赖它们，这里只是多给三条**它本来要自己算**的信息。
    """
    queued = queued_job_ids(db, [row.imported_job_id for row in rows])
    # 一次查出这批候选关联的**存活**正式岗位 id（回收站里的不算）：逐条查会让这块随
    # 采集量线性变慢，而这里要回答的只是"原岗位还在不在"。
    linked_job_ids = {int(row.imported_job_id) for row in rows if row.imported_job_id}
    live_job_ids: set[int] = set()
    if linked_job_ids:
        live_job_ids = {
            int(job_id)
            for (job_id,) in db.query(Job.id)
            .filter(Job.id.in_(linked_job_ids), live_only(Job))
            .all()
        }
    from .job_hunt.candidate_signals import batch_candidate_signals

    signals = batch_candidate_signals(db, rows)
    out: list[CandidateJobOut] = []
    for row in rows:
        item = CandidateJobOut.model_validate(row)
        out.append(
            item.model_copy(
                update={
                    **signals[row.id],
                    "jd_experience": candidate_jd_experience(row),
                    "in_apply_queue": bool(
                        row.imported_job_id and int(row.imported_job_id) in queued
                    ),
                    # 已导入、但关联的正式岗位已不在岗位广场（彻底删除或进了回收站）。
                    "imported_job_missing": bool(
                        row.status == CANDIDATE_JOB_IMPORTED
                        and not (row.imported_job_id and int(row.imported_job_id) in live_job_ids)
                    ),
                    # 采集来的候选才有「采集时间」；手动粘贴的留空（界面显示为"手动添加"）。
                    #
                    # **判据不能只看 ``collect_task_id``**：那一列是 1.x 采集批次的 int id，
                    # 而自研采集用的是内存 UUID 任务号、只能传 None——只看它会让自研采集的
                    # 岗位整列显示「手动添加」（2026-11-13 用户反馈的现象）。
                    # `is_collected_candidate` 按 `source` 补上那部分，见它的 docstring。
                    "collected_at": (
                        row.created_at
                        if row.collect_task_id or is_collected_candidate(row.source)
                        else None
                    ),
                }
            )
        )
    return out


__all__ = ["candidates_by_ids", "with_queue_flags"]
