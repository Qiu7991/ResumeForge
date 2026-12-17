# SPDX-License-Identifier: Apache-2.0
"""自研求职采集的通用层：翻页、去重、进度上报。平台无关。

分工：**适配器**（``sites/``）只回答「搜索 URL 怎么拼、页面怎么解析」；本模块回答
「翻几页、哪些重复了、什么情况下停」。与既有 ``services/apply/collector.py`` 的关系：
那是投递台"采集→暂存备选岗位"的编排（直接落库），这里只产出内存里的 ``JobStub``
列表——入库/入队是后续层（API / J7 断点续采）的事，两层各自独立演进。

取页面走**注入的抓取器**（``fetch(url) -> html``）：生产用 ``cdp_fetcher``（复用
既有 CDP 客户端与 ``page_ready`` 等待原语，不自建浏览器管理），测试注入假抓取器
（夜间无登录态，E17）。

停止语义（按页判断，先到先停）：
- 翻满 ``max_pages``；
- 某页解析结果为空（翻过头了）；
- 某页的岗位**全部**是已见过的 URL（站点开始重复推送，再翻只会原样循环）；
- ``on_progress`` 回调返回 False（调用方主动喊停）；
- 抓取/解析抛异常（记录后停止——站点改版或风控，继续翻没有意义）。
"""

from __future__ import annotations

import hashlib
import json
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from .base import HuntCriteria, JobParseError, JobSiteAdapter, JobStub

logger = logging.getLogger(__name__)

DEFAULT_MAX_PAGES = 10


@dataclass
class HuntCursor:
    """断点续采游标：记录「哪个站点、哪批条件、翻到第几页、见过哪些 URL」。

    中断后带着同一游标再跑，从 ``last_page + 1`` 继续翻、已见 URL 直接按重复计，
    不会重复采（J7）。序列化成 dict 存 KV（``cursor_store.py``）。
    """

    site_key: str
    criteria_hash: str
    last_page: int = 0
    done_urls: set[str] = field(default_factory=set)

    def to_dict(self) -> dict:
        return {
            "site_key": self.site_key,
            "criteria_hash": self.criteria_hash,
            "last_page": self.last_page,
            "done_urls": sorted(self.done_urls),
        }

    @classmethod
    def from_dict(cls, data: object) -> HuntCursor | None:
        if not isinstance(data, dict):
            return None
        site = str(data.get("site_key") or "")
        h = str(data.get("criteria_hash") or "")
        if not site or not h:
            return None
        try:
            last_page = int(data.get("last_page") or 0)
        except (TypeError, ValueError):
            last_page = 0
        raw_urls = data.get("done_urls")
        urls = {str(u) for u in raw_urls} if isinstance(raw_urls, list) else set()
        return cls(site_key=site, criteria_hash=h, last_page=max(last_page, 0), done_urls=urls)


def hash_criteria(site_key: str, criteria: dict | HuntCriteria | None) -> str:
    """「站点 + 搜索条件」的稳定短哈希（游标定位键；与页码/时序无关）。"""
    query = criteria_from(criteria)
    payload = json.dumps(
        {
            "site": site_key,
            "keywords": query.keywords,
            "city": query.city,
            "page_size": query.page_size,
            "extra": query.extra,
        },
        ensure_ascii=False,
        sort_keys=True,
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:16]


@dataclass
class HuntReport:
    """一次采集的结果与账目。

    ``stubs`` 是**本条 URL 首次出现**的岗位（跨页重复已去重）；``duplicates`` 是
    被去重跳过的条数；``stopped_reason`` 说明翻页为何停（见模块 docstring）。
    ``next_cursor`` 是本次跑完后的游标（J7 断点续采：中断后带着它重跑即可续）；
    ``resumed_from_page`` 非 0 表示本次是从该页之后继续的。
    """

    stubs: list[JobStub] = field(default_factory=list)
    pages_fetched: int = 0
    duplicates: int = 0
    stopped_reason: str = ""
    errors: list[str] = field(default_factory=list)
    # 实际翻到的页码清单（断点续采 J7 用它登记游标）。
    visited_pages: list[int] = field(default_factory=list)
    # J7：跑完后可续的游标；resumed_from_page > 0 = 本次是续跑。
    next_cursor: HuntCursor | None = None
    resumed_from_page: int = 0


def criteria_from(value: dict | HuntCriteria | None) -> HuntCriteria:
    """把 dict / HuntCriteria / None 统一成 ``HuntCriteria``（多余键不炸，进 extra）。"""
    if value is None:
        return HuntCriteria()
    if isinstance(value, HuntCriteria):
        return value
    known = {k: value[k] for k in ("keywords", "city", "page_size") if k in value}
    extra = {k: v for k, v in value.items() if k not in ("keywords", "city", "page_size")}
    return HuntCriteria(extra=extra, **known)


class JobHuntRunner:
    """采集编排器：拼 URL → 取页面 → 解析 → 翻页 → 去重。"""

    def __init__(self, adapter: JobSiteAdapter, *, max_pages: int | None = None) -> None:
        self._adapter = adapter
        self._max_pages = max_pages if max_pages is not None else adapter.max_pages()

    def run(
        self,
        criteria: dict | HuntCriteria | None = None,
        *,
        fetch: Callable[[str], str] | None = None,
        on_progress: Callable[[int, int, int], bool | None] | None = None,
        on_duplicate: Callable[[JobStub], None] | None = None,
        cursor: HuntCursor | None = None,
        client: Any = None,
    ) -> HuntReport:
        """跑一次采集。

        Args:
            criteria: 搜索条件（dict 或 ``HuntCriteria``）。
            fetch: 取页面回调（url → HTML）。必填——生产用 ``cdp_fetcher(client)``，
                测试注入假抓取器。
            on_progress: 每页回调 ``(page, new_count, total)``；返回 False 主动停止。
            on_duplicate: 每条因链接重复被跳过的岗位。
            cursor: 断点游标（J7）。给了就 ``site``/``hash`` 匹配则从 last_page+1 续翻，
                已见 URL 按重复计；site/hash 不匹配时按从头开始。
            client: CDP 客户端（可选）。给了就交给 ``adapter.fetch_page()``，让它决定
                每一页怎么取——BOSS 需要「第 1 页导航、后续滚动加载」，而它**不吃 URL 的
                page 参数**，逐页导航拿到的永远是同一批（这是"全是重复"的根因）。
                不传时退回 ``fetch(url)``，与既有行为完全一致（现有测试全走这条）。

        Returns:
            ``HuntReport``——翻页/去重/停止的账目 + ``next_cursor``（可存起来下次续）。
        """
        report = HuntReport()
        if fetch is None:
            # 快速失败：没有抓取器就不该开始（也避免 RuntimeError 被下面的逐页
            # except 吞成一笔"抓取失败"账目）。
            raise RuntimeError(
                f"平台 {self._adapter.key} 的自研采集需要页面抓取器："
                "请注入 fetch 回调（生产用 cdp_fetcher(client)，测试注入假抓取器）"
            )
        query = criteria_from(criteria)
        seen: set[str] = set()
        start_page = 1
        if cursor is not None and cursor.site_key == self._adapter.key:
            seen |= cursor.done_urls
            start_page = max(cursor.last_page + 1, 1)
            report.resumed_from_page = cursor.last_page

        def _finalize(result: HuntReport) -> HuntReport:
            # 游标只记**成功解析**的页（visited_pages 在 try 通过后才追加）；
            # 出错中断时已完成页照常可续。
            last = result.visited_pages[-1] if result.visited_pages else start_page - 1
            result.next_cursor = HuntCursor(
                site_key=self._adapter.key,
                criteria_hash=hash_criteria(self._adapter.key, criteria),
                last_page=last,
                done_urls=set(seen),
            )
            return result

        for page in range(start_page, self._max_pages + 1):
            url = self._adapter.build_search_url(query, page)
            try:
                # 有 client 时交给适配器决定取页方式（BOSS 第 2 页起滚动加载）；
                # 没有时退回「导航 + 取 HTML」，与既有行为一致。
                html = (
                    self._adapter.fetch_page(client, url, page, fetch=fetch)
                    if client is not None
                    else fetch(url)
                )
                page_stubs = self._adapter.parse_list(html)
            except JobParseError as exc:
                report.errors.append(f"第 {page} 页解析失败：{exc.detail}")
                report.stopped_reason = "parse_error"
                return _finalize(report)
            except Exception as exc:  # noqa: BLE001 — 抓取层异常按页记账并停，不炸整个 run
                report.errors.append(f"第 {page} 页抓取失败：{exc.__class__.__name__}: {exc}")
                report.stopped_reason = "fetch_error"
                return _finalize(report)
            report.pages_fetched += 1
            report.visited_pages.append(page)
            previous_urls = (
                seen.copy() if self._adapter.scroll_accumulates_cards and page > 1 else set()
            )
            fresh: list[JobStub] = []
            for stub in page_stubs:
                if not stub.url:
                    continue  # 没有链接的卡片无法去重也无法投递，直接丢弃
                key = dedup_key(stub.url)
                if key in previous_urls:
                    continue
                if key in seen:
                    report.duplicates += 1
                    if on_duplicate is not None:
                        on_duplicate(stub)
                    continue
                seen.add(key)
                fresh.append(stub)
            if not page_stubs:
                report.stopped_reason = "no_results"
                return _finalize(report)
            if not fresh:
                report.stopped_reason = "repeated_page"
                return _finalize(report)
            report.stubs.extend(fresh)
            if on_progress is not None:
                keep_going = on_progress(page, len(fresh), len(report.stubs))
                if keep_going is False:
                    report.stopped_reason = "stopped"
                    return _finalize(report)
        report.stopped_reason = "max_pages"
        return _finalize(report)


def dedup_key(url: str) -> str:
    """URL 归一化：去 fragment 与尾部空白（query 保留——那是翻页/筛选的一部分）。"""
    return url.strip().split("#", 1)[0]


def cdp_fetcher(
    client: Any,
    adapter: JobSiteAdapter | None = None,
    *,
    page_kind: str = "list",
    timeout_seconds: float = 20.0,
    poll_interval: float = 0.4,
    content_wait_seconds: float = 8.0,
) -> Callable[[str], str]:
    """生产抓取器：复用既有 CDP 客户端（导航 + 就绪等待 + 取 outerHTML）。

    就绪等待分两层，**两层的必要性都是实测出来的**：

    1. **文档就绪**（``readyState``）：复用 ``services/browser/page_ready`` 的轮询原语。
    2. **内容就绪**（列表容器出现）：BOSS 这类 Vue 站点 ``readyState=complete`` 时
       搜索结果是**异步后到**的——实测在真实浏览器里直接取 outerHTML 拿到的是空壳
       （岗位卡片 0 张），而同一页面等一两秒再取就是 15 张。只等 DOT ready 会得到
       「页面里没有岗位卡片」的假失败。

    内容就绪的判据由适配器提供，**按页面类型分开问**：

    - ``page_kind="list"`` → ``adapter.content_ready_selector()``（搜索结果页）
    - ``page_kind="detail"`` → ``adapter.detail_ready_selector()``（岗位详情页）

    分开是必须的，不是洁癖。2026-11-11 实测：详情补抓错用了列表页的选择器，
    BOSS 详情页永远等不到 ``li.job-card-box``（真实夹具里详情页出现 0 次、列表页
    出现 15 次），于是每一条都白等满 8 秒超时后**拿半渲染的 DOM 去解析**——
    整段正文变成技能标签（220 号："PostgreSQL MySQL LangChain…"）、或停在半句话
    （216 号结尾「…任职」）。同样的详情页夹具静态解析是完整的（501 字），
    失败形态是「JD 不全」而不是报错，所以只吃夹具的测试发现不了。

    适配器不声明时退化为「等固定时长」，保证通用层不依赖任何具体站点。
    """
    from ..browser.page_ready import ReadyWait, wait_for_page_state

    selector = ""
    probe_name = "detail_ready_selector" if page_kind == "detail" else "content_ready_selector"
    probe = getattr(adapter, probe_name, None)
    if callable(probe):
        try:
            selector = probe() or ""
        except Exception:  # noqa: BLE001 — 适配器实现异常不应让抓取整体失败
            selector = ""

    def _count_matches() -> int:
        expr = f"document.querySelectorAll({json.dumps(selector)}).length" if selector else "0"
        value = client.evaluate(expr)
        return int(value) if isinstance(value, (int, float)) else 0

    def fetch(url: str) -> str:
        client.navigate(url)
        wait_for_page_state(
            lambda: {"readyState": client.evaluate("document.readyState")},
            is_ready=lambda state: state.get("readyState") in ("interactive", "complete"),
            on_timeout=lambda state: TimeoutError(f"页面加载超时：{url}（state={state}）"),
            config=ReadyWait(timeout=timeout_seconds, poll_interval=poll_interval),
        )

        # 第二层：等内容渲染出来。没声明选择器时用固定短等（保守，不拖慢其它站点）。
        if selector:
            try:
                wait_for_page_state(
                    lambda: {"hits": _count_matches()},
                    is_ready=lambda state: int(state.get("hits") or 0) > 0,
                    on_timeout=lambda state: TimeoutError(
                        f"内容未渲染：{url}（等待 {selector} 超时，hits={state.get('hits')}）"
                    ),
                    config=ReadyWait(timeout=content_wait_seconds, poll_interval=poll_interval),
                )
            except TimeoutError:
                # 内容没等到也不直接失败：交给适配器判定（它可能能解析别的结构，
                # 或抛出带中文诊断的 JobParseError，比通用层的超时消息更有用）。
                logger.info("内容就绪等待超时，仍尝试解析：%s", url)
        else:
            time.sleep(min(1.5, content_wait_seconds))

        html = client.evaluate("document.documentElement.outerHTML")
        if not isinstance(html, str) or not html:
            raise JobParseError("页面内容为空", site_key="")
        return html

    return fetch


__all__ = [
    "JobHuntRunner",
    "HuntReport",
    "HuntCursor",
    "hash_criteria",
    "criteria_from",
    "cdp_fetcher",
    "DEFAULT_MAX_PAGES",
]
