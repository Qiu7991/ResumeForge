# SPDX-License-Identifier: Apache-2.0
"""跨表同 URL 的公司全名同步（正式岗位 ↔ 备选岗位）。

同一岗位可能同时存在于 ``Job`` 与 ``CandidateJob``：采集先落候选，导入后再落正式岗位；
补抓详情时只更新了其中一边，用户就会在另一边继续看到品牌短名。URL 是这两行之间最可靠
的关联键——但 BOSS 的 ``?query`` 只是追踪参数（岗位 ID 在路径里），比对前必须归一。

本模块只改内存里的对象，**不提交事务**：调用方（采集器 / 导入 / 补抓）各自决定事务边界。
"""

from __future__ import annotations

from sqlalchemy.orm import Session

from ...models.job import Job
from ...models.material import CandidateJob
from .company_name import (
    is_anonymous_company,
    is_truncated_company,
    looks_like_company_name,
    should_replace_company,
)


def normalize_source_url(url: str) -> str:
    """去首尾空白与 ``#fragment``；BOSS 岗位详情链接同时去掉 ``?query``。"""
    text = (url or "").strip().split("#", 1)[0]
    if not text:
        return ""
    if "zhipin.com" in text and "/job_detail/" in text:
        # 岗位 ID 在路径里，查询串只带追踪参数；去掉它才能与不同来源的链接对齐。
        text = text.split("?", 1)[0]
    return text


def _rows_by_url(db: Session, target_key: str) -> list[Job | CandidateJob]:
    """按归一化 URL 取在库行：先用前缀 LIKE 收窄，再在 Python 里精确校验。"""
    pattern = f"{target_key}%"
    rows: list[Job | CandidateJob] = []
    for model in (Job, CandidateJob):
        query = db.query(model).filter(model.deleted_at.is_(None), model.source_url.like(pattern))
        rows.extend(
            row for row in query.all() if normalize_source_url(row.source_url) == target_key
        )
    return rows


def sync_company_name_by_url(db: Session, *, source_url: str, company: str) -> int:
    """把 ``company`` 同步给同 URL 的所有在库岗位，返回更新条数（不 commit）。"""
    target_key = normalize_source_url(source_url)
    name = (company or "").strip()
    if (
        not target_key
        or not looks_like_company_name(name)
        or is_anonymous_company(name)
        or is_truncated_company(name)
    ):
        return 0
    updated = 0
    for row in _rows_by_url(db, target_key):
        if should_replace_company(row.company or "", name):
            row.company = name[:128]
            updated += 1
    return updated


def resolve_known_company_by_url(db: Session, *, source_url: str, current: str) -> str:
    """同 URL 的其它行里若有更完整的公司名，返回它；否则原样返回 ``current``。"""
    best = (current or "").strip()
    target_key = normalize_source_url(source_url)
    if not target_key:
        return best
    for row in _rows_by_url(db, target_key):
        candidate = (row.company or "").strip()
        if should_replace_company(best, candidate):
            best = candidate
    return best


__all__ = [
    "normalize_source_url",
    "resolve_known_company_by_url",
    "sync_company_name_by_url",
]
