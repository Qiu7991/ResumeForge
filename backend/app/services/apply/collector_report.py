# SPDX-License-Identifier: Apache-2.0
"""Counters and bounded duplicate details for a Collector batch."""

from __future__ import annotations

from dataclasses import dataclass, field

from ...models.job import Job
from ...models.material import CandidateJob
from .. import trash
from ..collect_duplicates import (
    MAX_DUPLICATE_ITEMS,
    MAX_IN_RUN_DUPLICATE_ITEMS,
    DuplicateItem,
    build_duplicate_item,
)
from ..job.job_service import JobIdentityMatch
from ..sites.base import SearchResult


@dataclass
class CollectReport:
    """一次采集的统计结果。

    ``collected`` 是**已暂存**的候选数（不是"已进入岗位广场"）；``skipped`` 是重复数。
    """

    collected: int = 0
    skipped: int = 0
    pages: int = 0
    # 按用户填的学历 / 经验 / 薪资**明确筛掉**的条数（判断不了的不算，它们被保留了）。
    filtered: int = 0
    # 其中"跳过"里有几条是因为岗位广场的**回收站**里已经有一条（用户之前删过）。
    skipped_trashed: int = 0
    # 搜索采集里"暂存了、但正文（JD）为空"的条数。这是**站点漂移唯一留下的痕迹**：能翻到
    # 列表却读不出详情时，任务本身仍然是"成功"的，不计这个数就完全看不见——历史上"8 条岗位
    # JD 全空"的事故就是这么发生的。补详情模式有自己的账目（backfilled / backfill_skipped），
    # 两者刻意不混用，否则会把"用户点名去补"的语义算进"正常采集"的漂移里。
    detail_missing: int = 0
    # 「补齐详情」模式：成功补到的条数，以及因为"已经有描述 / 在回收站里 / 没有链接"跳过的条数。
    backfilled: int = 0
    backfill_skipped: int = 0
    blocked: int = 0  # 命中屏蔽清单被丢弃的条数：用户要知道"为什么这次采到的比往年少"
    # 翻页饱和提前停止的位置：站点从某一页起开始返回与前面**完全相同**的结果
    # （筛选组合下岗位总量就这么多，或站点对深层翻页重复推送），再翻只会原样重复到
    # 页数上限。0 表示没有触发（正常翻完或被上限/去重之外的路径终止）。
    pagination_stopped_at: int = 0
    # 「感兴趣」来源（source=interest）里失效岗位数与本轮扫描位置数（工作通二开）。
    interest_invalid: int = 0
    interest_scanned: int = 0
    unmapped_conditions: list[str] = field(default_factory=list)
    duplicate_items: list[DuplicateItem] = field(default_factory=list)
    skipped_in_run: int = 0
    in_run_duplicate_items: list[DuplicateItem] = field(default_factory=list)

    def skip_duplicate(
        self,
        result: SearchResult,
        existing: Job | CandidateJob | None = None,
        *,
        run_id: int | None = None,
        match_type: JobIdentityMatch = "",
    ) -> None:
        if (
            isinstance(existing, CandidateJob)
            and run_id is not None
            and existing.collect_task_id == run_id
        ):
            existing = None
        self.skipped += 1
        if existing is None:
            self.skipped_in_run += 1
            if len(self.in_run_duplicate_items) < MAX_IN_RUN_DUPLICATE_ITEMS:
                self.in_run_duplicate_items.append(build_duplicate_item(result))
            return
        if isinstance(existing, Job) and trash.is_deleted(existing):
            self.skipped_trashed += 1
        if len(self.duplicate_items) < MAX_DUPLICATE_ITEMS:
            self.duplicate_items.append(
                build_duplicate_item(result, existing, match_type=match_type)
            )
