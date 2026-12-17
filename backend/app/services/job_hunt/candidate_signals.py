# SPDX-License-Identifier: Apache-2.0
import re
from typing import Literal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ...models.job_seen import JobSeen
from ...models.material import CandidateJob
from ...models.profile import utcnow


def classify_recruiter_kind(title: str) -> Literal["decision_maker", "recruiter", ""]:
    if re.search(
        "HR|招聘|人事|人力资源|猎头|猎聘顾问|人才顾问|人才发展|雇主品牌|校招|社招", title, re.I
    ):
        return "recruiter"
    if re.search(
        "创始人|CEO|CTO|COO|CIO|CPO|董事长|总经理|总裁|VP|合伙人|老板|总监|负责人|主管|经理|组长|架构师|技术专家|研发|算法|产品|运营|项目|店长|主理人|Lead|Head|Director|Manager",
        title,
        re.I,
    ):
        return "decision_maker"
    return ""


def batch_candidate_signals(db: Session, rows: list[CandidateJob]) -> dict[int, dict[str, object]]:
    urls = {r.source_url for r in rows if r.source_url}
    seen = JobSeen
    active = func.coalesce(
        func.nullif(func.trim(seen.hr_active_time), ""), func.nullif(func.trim(seen.hr_active), "")
    )
    samples = (
        select(
            seen.source_url,
            seen.seen_at,
            seen.description_hash,
            func.first_value(active)
            .over(
                partition_by=seen.source_url,
                order_by=(active.is_(None), seen.seen_at.desc(), seen.id.desc()),
            )
            .label("latest"),
        )
        .where(seen.source_url.in_(urls))
        .subquery()
        .c
    )
    stats = select(
        samples.source_url,
        func.count(),
        func.count(func.distinct(func.date(samples.seen_at))),
        func.min(samples.seen_at),
        func.max(samples.latest),
        func.count(func.distinct(func.nullif(func.trim(samples.description_hash), ""))),
    ).group_by(samples.source_url)
    history = (
        {
            url: (count, days, first, latest, hashes)
            for url, count, days, first, latest, hashes in db.execute(stats)
        }
        if urls
        else {}
    )
    now = utcnow()
    out = {}
    for row in rows:
        count, days, first, latest, hashes = history.get(row.source_url, (0, 0, None, "", 0))
        age = (now - first).days if first else 0
        status = (row.hr_active or "").strip() or latest or ""
        frequent = (days >= 3 and age >= 14) or (days >= 2 and age >= 21)
        live = bool(re.search("在线|刚刚|今日|今天|小时前|分钟前|本周|true", status, re.I))
        out[row.id] = dict(
            recruiter_kind=classify_recruiter_kind(row.recruiter_title or ""),
            hr_active=status,
            seen_count=count,
            seen_days=days,
            first_seen_at=first,
            repeat_active_warning=frequent and (live or days >= 4) and hashes < 2,
        )
    return out
