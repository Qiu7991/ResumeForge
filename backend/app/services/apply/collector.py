# SPDX-License-Identifier: Apache-2.0
"""岗位采集与暂存，统一处理翻页、去重、限速和暂停。"""

from __future__ import annotations

import logging
import random
import time
from collections.abc import Callable, Sequence
from dataclasses import replace
from typing import Any

from sqlalchemy.orm import Session

from ...models.apply import (
    FAILURE_CAPTCHA_REQUIRED,
    FAILURE_LOGIN_REQUIRED,
)
from ...models.job import Job
from ...models.material import CandidateJob
from ...models.profile import utcnow
from ...schemas.apply import CollectConfigIn
from ...schemas.job import RECOGNITION_SOURCE_COLLECT
from .. import trash
from ..candidate_jobs import stage_candidate_job
from ..collect_duplicates import known_job_detail, known_record_detail
from ..job.job_service import refresh_job_keywords
from ..job_hunt.company_name import (
    is_anonymous_company,
    is_full_company_name,
    should_replace_company,
)
from ..job_hunt.company_sync import sync_company_name_by_url
from ..sites.base import CollectQuery, FilterResolution, SearchResult, SiteAdapter, SiteFailure
from .collect_filters import FilterTally, job_type_from_code
from .collector_interest import collect_interest
from .collector_report import CollectReport
from .collector_search import collect_search
from .collector_summary import build_task_config_summary

logger = logging.getLogger(__name__)

# 采集来源标注。字面量定义在 ``schemas/job.py``（与读取白名单同一处），这里只是沿用旧名字，
# 避免"两个模块各写一遍字符串、改一处漏一处"——那个坑已经以 500 的形式发作过一次。
COLLECT_RECOGNITION_SOURCE = RECOGNITION_SOURCE_COLLECT
MAX_COLLECT_PAGES = 30


def _detail_identity(result: SearchResult, detail: dict[str, Any]) -> tuple[str, str]:
    detail_company = str(detail.get("company", "")).strip()
    company = (
        detail_company
        if should_replace_company(result.company, detail_company)
        else (result.company or detail_company)
    )
    return result.title or str(detail.get("job_title", "")), company


class Collector:
    """采集编排器（翻页 + 去重 + 限速 + 可暂停）。"""

    def __init__(self, *, max_pages: int = MAX_COLLECT_PAGES) -> None:
        self._max_pages = max_pages

    def run(
        self,
        *,
        session: Session,
        task: Any,
        client: Any,
        adapter: SiteAdapter,
        config: CollectConfigIn,
        checkpoint: Callable[[], None],
        sleeper: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
        backfill_job_ids: Sequence[int] | None = None,
        backfill_candidate_ids: Sequence[int] | None = None,
        backfill_include_short_company: bool = False,
        report: CollectReport | None = None,
    ) -> CollectReport:
        """一次采集。``backfill_job_ids`` / ``backfill_candidate_ids`` 非空时改成**只补详情**。

        几种模式共用同一套浏览器会话、详情抓取、限速与进度上报，区别只在"这一批岗位从哪儿来"：
        搜索模式从关键词翻页来，补详情模式由用户点名，interest 模式读 BOSS 的「感兴趣」列表
        （2026-11-09）。暂停/停止、进度显示、失败语义全都不用重写一遍。
        """
        if report is None:
            report = CollectReport()
        # 站点侧筛选：**整个批次只解析一次**——校验编码要读一次站点清单，逐页重复读没有意义。
        # 解析不出来（站点改版 / 清单读不到）时按"这次没筛"如实记账，绝不发未经校验的编码：
        # 旧编码在站点看来同样"合法"，发出去会静默筛错，比不筛更糟。
        site_filters = FilterResolution()
        if not backfill_job_ids and not backfill_candidate_ids and config.source != "interest":
            # **补详情模式不解析站点筛选**：按用户点名的岗位逐个打开详情，不走搜索；
            # interest 模式同理（个人固定列表没有筛选维度）。照解析一遍可能白开一次搜索页。
            try:
                site_filters = adapter.prepare_collect_filters(config.filters, client)
            except Exception:  # noqa: BLE001 - 读清单失败不该让整次采集失败
                logger.warning("解析站点筛选条件失败，本次不按站点条件筛选", exc_info=True)
                site_filters = FilterResolution(unapplied=list(config.filters or {}))
        query = CollectQuery(
            keywords=list(config.keywords),
            city=config.city,
            salary_min=config.salary_min,
            experience=config.experience,
            education=config.education,
            job_type=config.job_type,
            filters=dict(site_filters.params),
            # 用户显式在站点筛选里选过求职类型（哪怕选的是「不限」）→ 压住旧的岗位类型映射，
            # 否则"选了不限"会静默变成"只采某一类岗位"（清单 §15.4-1）。
            skip_job_type_mapping=site_filters.job_type_selected,
        )
        unmapped: set[str] = set()
        tally = FilterTally()

        if backfill_job_ids or backfill_candidate_ids:
            self._backfill(
                session=session,
                task=task,
                client=client,
                adapter=adapter,
                config=config,
                checkpoint=checkpoint,
                sleeper=sleeper,
                clock=clock,
                job_ids=list(backfill_job_ids or ()),
                include_short_company=backfill_include_short_company,
                report=report,
            )
            self._backfill_candidates(
                session=session,
                task=task,
                client=client,
                adapter=adapter,
                config=config,
                checkpoint=checkpoint,
                sleeper=sleeper,
                clock=clock,
                candidate_ids=list(backfill_candidate_ids or ()),
                include_short_company=backfill_include_short_company,
                report=report,
            )
        elif config.source == "interest":
            collect_interest(
                self,
                session=session,
                task=task,
                client=client,
                adapter=adapter,
                config=config,
                checkpoint=checkpoint,
                sleeper=sleeper,
                clock=clock,
                report=report,
            )
        else:
            collect_search(
                self,
                session=session,
                task=task,
                client=client,
                adapter=adapter,
                config=config,
                checkpoint=checkpoint,
                sleeper=sleeper,
                clock=clock,
                report=report,
                query=query,
                unmapped=unmapped,
                tally=tally,
            )

        report.unmapped_conditions = sorted(unmapped)
        summary = build_task_config_summary(
            report,
            query=query,
            adapter=adapter,
            tally=tally,
            site_filters=site_filters,
            backfill_job_ids=backfill_job_ids,
            backfill_candidate_ids=backfill_candidate_ids,
            source=config.source,
        )
        if summary:
            task.config = {**(task.config or {}), **summary}
        # 进度口径只能有一处实现（搜索算 collected、补详情算 backfilled）。此前收尾又按搜索口径
        # 写了一遍 processed/succeeded/skipped，补详情模式下会把 _update_task_progress 刚写入的
        # 值覆盖回 0——界面于是显示「已处理 0/N」。收尾统一走同一个方法（它自带 commit）。
        self._update_task_progress(session, task, report)
        return report

    def _stage_or_skip_duplicate(
        self,
        session: Session,
        adapter: SiteAdapter,
        result: SearchResult,
        detail: dict[str, Any],
        task_id: int | None,
        report: CollectReport,
        *,
        job_type: str = "",
    ) -> bool:
        title, company = _detail_identity(result, detail)
        enriched = replace(result, company=company, title=title)
        existing, match_type = known_record_detail(
            session, enriched, job_match=known_job_detail(session, enriched)
        )
        if existing is not None:
            report.skip_duplicate(enriched, existing, run_id=task_id, match_type=match_type)
            return False
        self._stage_candidate(session, adapter, result, detail, task_id, job_type=job_type)
        return True

    @staticmethod
    def _stage_candidate(
        session: Session,
        adapter: SiteAdapter,
        result: SearchResult,
        detail: dict[str, Any],
        task_id: int | None,
        job_type: str = "",
    ) -> None:
        """把一条采集结果放进暂存区（**不 commit**，由 ``run`` 统一提交）。

        详情抓失败时 ``detail`` 是空字典，这时仍然要暂存：标题 / 公司 / 城市 / 薪资 / 链接
        都已经拿到了，缺的只是 JD——把整条丢掉等于"因为拿不到详情就连岗位都不要了"。

        岗位类型**优先取接口自带的逐条编码**：未选筛选条件时，调用方传进来的
        ``job_type`` 是空串，但接口的 ``jobType`` 仍能说明这条岗位是社招/实习/校招。
        接口没给编码（DOM 兜底路径）时退回原行为——空串仍是空串，配置了档位仍写该档位。
        """
        from_result = job_type_from_code((result.extra or {}).get("job_type_code"))
        resolved_job_type = from_result or (job_type or "").strip()
        title, company = _detail_identity(result, detail)
        if is_full_company_name(company):
            sync_company_name_by_url(session, source_url=result.url, company=company)
        candidate = stage_candidate_job(
            session,
            title=title,
            company=company,
            location=result.location,
            salary=result.salary,
            source_url=result.url,
            description=str(detail.get("description", "")),
            requirements=str(detail.get("requirements", "")),
            # 福利待遇 / 公司介绍这类第三段：不带上就会一路丢到导入之后，
            # 「其他招聘信息」永远是空的。
            additional_info=str(detail.get("additional_info", "")),
            source=result.source or adapter.display_name,
            task_id=task_id,
            job_type=resolved_job_type,
        )

        extra = dict(result.extra or {})
        detail_extra = detail.get("extra")
        if isinstance(detail_extra, dict):
            extra.update({key: value for key, value in detail_extra.items() if value})
        candidate.recruiter_name = str(extra.get("hr_name") or "").strip()[:64]
        candidate.recruiter_title = str(extra.get("hr_title") or "").strip()[:64]
        candidate.hr_active = str(
            extra.get("hr_active_time") or extra.get("hr_active") or ""
        ).strip()[:64]

    def _backfill(
        self,
        *,
        session: Session,
        task: Any,
        client: Any,
        adapter: SiteAdapter,
        config: CollectConfigIn,
        checkpoint: Callable[[], None],
        sleeper: Callable[[float], None],
        clock: Callable[[], float],
        job_ids: list[int],
        include_short_company: bool = False,
        report: CollectReport,
    ) -> None:
        """给点名的岗位补抓详情（修"当年详情没抓到、JD 为空"的历史数据）。

        与搜索流程共用同一套详情抓取与限速，所以暂停/停止语义一致：只补空
        （``include_short_company`` 时只升级公司名、不覆盖已有 JD），跳过回收站与无链接。
        """
        for job_id in job_ids:
            checkpoint()
            job = trash.get_live(session, Job, job_id)
            if job is None:
                report.backfill_skipped += 1
                continue
            has_desc = bool((job.description or "").strip())
            needs_company = (
                include_short_company
                and not is_full_company_name(job.company or "")
                and not is_anonymous_company(job.company or "")
            )
            if not (job.source_url or "").strip() or (has_desc and not needs_company):
                report.backfill_skipped += 1
                continue
            # 复用同一套详情抓取：只需要一个 URL。
            detail = self._fetch_detail(adapter, client, job.source_url)
            updated = False
            description = str(detail.get("description") or "").strip()
            # **只补空**：用户可能自己改过 JD，自动流程绝不覆盖他的劳动成果。
            if not has_desc and description:
                job.description = description
                requirements = str(detail.get("requirements") or "").strip()
                if requirements:
                    job.requirements = requirements
                additional = str(detail.get("additional_info") or "").strip()
                if additional:
                    job.additional_info = additional
                # 技能标签是从 JD 解析出来的，补到正文后必须重算，否则搜索/匹配仍按空标签走。
                refresh_job_keywords(job)
                updated = True
            detail_company = str(detail.get("company") or "").strip()
            if should_replace_company(job.company or "", detail_company):
                job.company = detail_company[:128]
                sync_company_name_by_url(session, source_url=job.source_url, company=job.company)
                updated = True
            if updated:
                job.updated_at = utcnow()
                report.backfilled += 1
            else:
                report.backfill_skipped += 1
            self._update_task_progress(session, task, report)
            self._pace(
                config.interval_seconds, config.interval_jitter_seconds, checkpoint, sleeper, clock
            )

    def _backfill_candidates(
        self,
        *,
        session: Session,
        task: Any,
        client: Any,
        adapter: SiteAdapter,
        config: CollectConfigIn,
        checkpoint: Callable[[], None],
        sleeper: Callable[[float], None],
        clock: Callable[[], float],
        candidate_ids: list[int],
        include_short_company: bool = False,
        report: CollectReport,
    ) -> None:
        """给待导入候选补详情/公司全名（与 ``_backfill`` 同构，读写 ``CandidateJob``）。

        升级候选公司名后同步同 URL 的正式岗位，避免"同一岗位两边名字不一致"。
        """
        for candidate_id in candidate_ids:
            checkpoint()
            candidate = trash.get_live(session, CandidateJob, candidate_id)
            if candidate is None:
                report.backfill_skipped += 1
                continue
            has_desc = bool(
                (candidate.description or "").strip() or (candidate.raw_text or "").strip()
            )
            needs_company = (
                include_short_company
                and not is_full_company_name(candidate.company or "")
                and not is_anonymous_company(candidate.company or "")
            )
            if not (candidate.source_url or "").strip() or (has_desc and not needs_company):
                report.backfill_skipped += 1
                continue
            detail = self._fetch_detail(adapter, client, candidate.source_url)
            updated = False
            description = str(detail.get("description") or "").strip()
            if not has_desc and description:
                candidate.description = description
                requirements = str(detail.get("requirements") or "").strip()
                if requirements:
                    candidate.requirements = requirements
                additional = str(detail.get("additional_info") or "").strip()
                if additional:
                    candidate.additional_info = additional
                updated = True
            detail_company = str(detail.get("company") or "").strip()
            if should_replace_company(candidate.company or "", detail_company):
                candidate.company = detail_company[:128]
                sync_company_name_by_url(
                    session, source_url=candidate.source_url, company=candidate.company
                )
                updated = True
            if updated:
                candidate.updated_at = utcnow()
                report.backfilled += 1
            else:
                report.backfill_skipped += 1
            self._update_task_progress(session, task, report)
            self._pace(
                config.interval_seconds, config.interval_jitter_seconds, checkpoint, sleeper, clock
            )

    def _fetch_detail(self, adapter: SiteAdapter, client: Any, url: str) -> dict[str, Any]:
        """按 URL 尽力抓取岗位详情；失败不影响主流程（列表信息已经够用）。

        为什么收 URL 字符串而不是 ``SearchResult``：搜索路径手里有完整的 ``SearchResult``，补详情
        路径只有一条 ``source_url``。以前为了复用签名，补详情那边临时拼了个 ``SearchResult(url=...)``
        ——而它的 ``title`` 是**无默认值的必填第一个字段**，于是补详情主路径每次必抛 ``TypeError``
        （会被运行器当成内部错误、整批置失败）。这里只用到 URL，就只收 URL：既不再依赖那个假对象，
        将来给 ``SearchResult`` 加必填字段也不会再波及这里。
        """
        fetch = getattr(adapter, "fetch_job_detail", None)
        if fetch is None:
            return {}
        try:
            return fetch(client, url) or {}
        except SiteFailure as exc:
            if exc.category in {FAILURE_LOGIN_REQUIRED, FAILURE_CAPTCHA_REQUIRED}:
                raise
            logger.warning("采集岗位详情失败（不影响主流程）：%s", exc.detail)
            return {}

    @staticmethod
    def _update_task_progress(session: Session, task: Any, report: CollectReport) -> None:
        # "干成了几件"在两种模式下是不同的字段：搜索采集算 collected，补详情算 backfilled。
        # 界面上统一显示成「已处理 N/M」，所以这里合成一个口径——否则补详情时进度会一直停在 0。
        done = report.collected + report.backfilled
        task.processed = done
        task.succeeded = done
        task.skipped = report.skipped + report.backfill_skipped
        task.config = {
            **(task.config or {}),
            "blocked": report.blocked,
        }  # 14E：屏蔽命中数随进度落库
        session.commit()

    @staticmethod
    def _pace(
        interval: int,
        jitter: int,
        checkpoint: Callable[[], None],
        sleeper: Callable[[float], None],
        clock: Callable[[], float],
    ) -> None:
        total = max(0, interval)
        if jitter:
            total += random.uniform(0, jitter)
        end = clock() + total
        while True:
            checkpoint()
            remaining = end - clock()
            if remaining <= 0:
                return
            sleeper(min(0.2, remaining))


__all__ = ["COLLECT_RECOGNITION_SOURCE", "MAX_COLLECT_PAGES", "CollectReport", "Collector"]
