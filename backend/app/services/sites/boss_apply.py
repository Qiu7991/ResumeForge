# SPDX-License-Identifier: Apache-2.0
"""BOSS 沟通入口、跨页导航、招呼语填写、可信点击与发送结果判定。

入口和发送按钮都需要可信鼠标事件，窗口最小化时站点会忽略点击。
点击入口可能跳到同页或新标签页的聊天页，也可能打开详情页的打招呼弹窗。
只采用点击后新开的聊天标签页，避免向既有会话发送。
弹窗可能自动发送站点默认招呼语，确认结果时须区分默认话术与本次填写的正文。
"""

from __future__ import annotations

import logging
import time
from dataclasses import replace
from typing import TYPE_CHECKING, Any

from ...models.apply import (
    FAILURE_GREETING_MISSING,
    FAILURE_JOB_CLOSED,
    FAILURE_SELECTOR_INVALID,
    FAILURE_UNCONFIRMED,
)
from ..browser.cdp_client import CdpClient, CdpError
from ..browser.interaction import trusted_click
from ..browser.page_ready import wait_for_page_state
from .base import ApplyOutcome, SiteFailure
from .boss_apply_blocker import requirement_mismatch_failure
from .boss_apply_confirmation import verify_closed_dialog, wait_before_chat_send
from .boss_apply_image import BossGreetingImageMixin
from .boss_apply_scripts import (
    _apply_entry_script as _apply_entry_script,
)
from .boss_apply_scripts import (
    _chat_state_script as _chat_state_script,
)
from .boss_apply_scripts import (
    _click_apply_script as _click_apply_script,
)
from .boss_apply_scripts import (
    _click_script as _click_script,
)
from .boss_apply_scripts import (
    _click_send_script as _click_send_script,
)
from .boss_apply_scripts import (
    _entry_rect_script as _entry_rect_script,
)
from .boss_apply_scripts import (
    _entry_script as _entry_script,
)
from .boss_apply_scripts import (
    _fill_greeting_script as _fill_greeting_script,
)
from .boss_apply_scripts import (
    _greeting_state_script as _greeting_state_script,
)
from .boss_apply_scripts import (
    _send_rect_script as _send_rect_script,
)
from .boss_apply_scripts import (
    _submit_state_script as _submit_state_script,
)
from .boss_page import (
    _SELECTORS,
    CHAT_PAGE_PATH,
    _as_payload,
    _current_url,
    _readiness_script,
    blocker_failure,
    detect_blocker,
    same_target_page,
    selector_diagnostic,
)

logger = logging.getLogger(__name__)


def classify_submit_state(state: dict[str, Any], greeting: str = "") -> ApplyOutcome:
    """把发送后的页面状态判成成功/失败：登录失效或验证码立刻失败，成功标记才返回 success。"""
    blocker = detect_blocker(state)
    if blocker is not None:
        raise blocker_failure(blocker, state)
    if state.get("success") and not state.get("send_error"):
        return ApplyOutcome(success=True, greeting_sent=greeting)
    raise SiteFailure(
        FAILURE_UNCONFIRMED,
        state.get("send_error")
        or selector_diagnostic(state, "发送结果确认（匹配本次招呼语的本人消息）"),
        url=state.get("url") or "",
        title=state.get("title") or "",
    )


if TYPE_CHECKING:
    from ..browser.page_ready import ReadyWait


class BossApplyMixin(BossGreetingImageMixin):
    """BOSS 自动沟通流程：可信点击沟通入口 → 跨页进入聊天页 → 填招呼语 → 可信点击发送。

    ``BossGreetingImageMixin`` 是同一张卡的另一半（招呼语送达后再补发一条图片消息），
    单独成模块只是因为本文件贴着 500 行预算；对外仍然只有 ``BossAdapter`` 一个入口，
    发图走 ``adapter.upload_greeting_images(client, paths)``。
    """

    if TYPE_CHECKING:
        _ready_wait: ReadyWait

    def _wait_state(
        self,
        client: CdpClient,
        initial: dict[str, Any],
        script: str,
        *,
        ready,
        expected: str,
        probe_override=None,
        timeout_category: str = FAILURE_SELECTOR_INVALID,
        timeout_seconds: float | None = None,
    ) -> dict[str, Any]:
        first = True

        def _probe() -> Any:
            nonlocal first
            if first:
                first = False
                return initial
            if probe_override is not None:
                try:
                    return probe_override()
                except CdpError:
                    return {}
            try:
                value = _as_payload(client.evaluate(script))
            except CdpError:
                # 点击入口会触发整页导航，导航瞬间的 evaluate 可能短暂失败——
                # 这属于"新文档还没就绪"，按未就绪继续轮询，而不是直接打死整个投递。
                return {}
            return value if isinstance(value, dict) else {}

        def _blocker(state: dict[str, Any]) -> SiteFailure | None:
            kind = detect_blocker(state)
            return blocker_failure(kind, state) if kind is not None else None

        def _timeout(state: dict[str, Any]) -> SiteFailure:
            return SiteFailure(
                timeout_category,
                selector_diagnostic(state, expected),
                url=state.get("url") or "",
                title=state.get("title") or "",
            )

        config = self._ready_wait
        if timeout_seconds is not None:
            config = replace(config, timeout=min(config.timeout, timeout_seconds))
        return wait_for_page_state(
            _probe,
            is_ready=ready,
            blocker=_blocker,
            on_timeout=_timeout,
            config=config,
        )

    def _ensure_apply_entry(self, state: dict[str, Any]) -> None:
        blocker = detect_blocker(state)
        if blocker is not None:
            raise blocker_failure(blocker, state)
        present = state.get("found")
        if present is None:
            present = int(state.get("matched", 0) or 0) > 0
        if present:
            return
        if state.get("closed"):
            # 页面还在、JD 还在，但招聘方已关闭这个职位——没有沟通入口不是我们的故障。
            # 单独分类并软跳过，避免它被记成「选择器失效」还触发熔断。
            raise SiteFailure(
                FAILURE_JOB_CLOSED,
                "该岗位已关闭（页面显示「职位已关闭」），无法再投递；请把它移出投递队列",
                url=state.get("url") or "",
                title=state.get("title") or "",
            )
        raise SiteFailure(
            FAILURE_SELECTOR_INVALID,
            selector_diagnostic(state, "“立即沟通 / 继续沟通”入口"),
            url=state.get("url") or "",
            title=state.get("title") or "",
        )

    def _trusted_click(self, client: CdpClient, x: float, y: float) -> None:
        """在视口坐标上发起可信鼠标点击。

        实现已提到 ``services/browser/interaction.py``（网申填表要用同一套），这里保留
        方法只是为了让子类与既有测试仍能按原样调用/patch 它。
        """
        trusted_click(client, x, y)

    def _page_snapshot(self, client: CdpClient) -> set[str]:
        """当前全部 page 目标的 id 快照（供"点击后新开标签页"比对）。"""
        try:
            return {
                str(item.get("id", ""))
                for item in client.list_targets()
                if item.get("type") == "page"
            }
        except CdpError:
            return set()

    def _wait_document_complete(self, client: CdpClient) -> None:
        """点击入口前等页面脚本装载完（``readyState === "complete"``）。

        2026-11-04 连错 3 次的根因：BOSS 岗位详情是「先出 HTML、再挂事件」——「立即沟通」
        按钮在文档 ``loading`` 阶段就已经在 DOM 里（实测 0.03s 就出现），而 Vue 到 ~0.6s
        才挂 click 处理器、2.4s 才 ``complete``。入场探针只看「入口在不在」，于是点击发生在
        **处理器绑定之前**：可信事件打在一个还没接线的按钮上，页面纹丝不动，也没有任何报错，
        最后在「等聊天输入框」上超时，被误报成「页面结构变化 / 选择器失效」。

        等 ``complete`` 之后再点击，并额外留一小段时间给框架补绑事件。超时**不失败**：
        个别慢网/被拦截的页面本来就 Cannot 保证 complete，继续点击至少还能把真实状态写进诊断。
        """
        timeout_seconds = self._ready_wait.timeout
        deadline = time.monotonic() + max(timeout_seconds, 0.0)
        state: dict[str, Any] = {}
        while True:
            try:
                value = _as_payload(client.evaluate(_readiness_script(_SELECTORS["apply_entry"])))
                state = value if isinstance(value, dict) else {}
            except CdpError:
                state = {}
            if state.get("ready_state") == "complete":
                break
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                logger.warning(
                    "岗位详情页未在 %.1fs 内完成加载（readyState=%s），仍继续点击入口",
                    timeout_seconds,
                    state.get("ready_state") or "unknown",
                )
                break
            time.sleep(min(0.3, remaining))
        # complete 通常已在框架 mount 之后，但「complete 后异步补绑」也见过；这 250ms 是兜底，
        # 不值得再开一轮轮询。
        time.sleep(0.25)

    def open_apply(self, client: CdpClient, job: Any) -> None:
        """打开岗位页并等待「立即沟通 / 继续沟通」入口就绪。"""
        url = getattr(job, "source_url", "") or ""
        if not url:
            raise SiteFailure(FAILURE_SELECTOR_INVALID, "该岗位没有投递链接，无法自动投递")
        _current_url(client)
        client.navigate(url)
        initial = _as_payload(client.evaluate(_apply_entry_script()))
        state = initial if isinstance(initial, dict) else {}
        state = self._wait_state(
            client,
            state,
            _apply_entry_script(),
            # 已关闭的页面永远等不到入口：把 closed 也当成"可以收工"，
            # 交给 _ensure_apply_entry 报出具体原因，而不是白等满 15 秒。
            ready=lambda item: (
                (bool(item.get("found")) and same_target_page(str(item.get("url") or ""), url))
                or bool(item.get("closed"))
            ),
            expected="“立即沟通 / 继续沟通”入口",
        )
        # 入口出现 ≠ 能点：必须等页面脚本装载完，否则点击会打在一个还没绑事件的按钮上。
        self._wait_document_complete(client)
        # 等待期间页面可能重渲染，重新确认入口仍在（坐标也会在 fill_and_submit 里重取）。
        refreshed = _as_payload(client.evaluate(_apply_entry_script()))
        state = refreshed if isinstance(refreshed, dict) else state
        self._ensure_apply_entry(state)

    def _wait_entry_rect(self, client: CdpClient) -> dict[str, Any]:
        """在岗位详情页拿到沟通入口的真实坐标。"""
        try:
            initial = _as_payload(client.evaluate(_entry_rect_script()))
        except CdpError:
            initial = {}
        state = initial if isinstance(initial, dict) else {}
        state = self._wait_state(
            client,
            state,
            _entry_rect_script(),
            ready=lambda item: (
                bool(item.get("closed"))
                or (bool(item.get("found")) and float(item.get("width", 0) or 0) > 0)
            ),
            expected="可点击的“立即沟通 / 继续沟通”入口",
        )
        self._ensure_apply_entry(state)
        return state

    def _wait_chat_ready(
        self,
        client: CdpClient,
        *,
        known_page_ids: set[str] | None = None,
        require_chat_page: bool = False,
    ) -> dict[str, Any]:
        """点击入口后等待聊天输入框。只收养点击前 ``known_page_ids`` 快照以外的新聊天标签页，
        避免向旧会话发送招呼语。
        """

        def _read_state() -> dict[str, Any]:
            value = _as_payload(client.evaluate(_chat_state_script()))
            state = value if isinstance(value, dict) else {}
            if (failure := requirement_mismatch_failure(state)) is not None:
                raise failure
            return state

        try:
            initial = _read_state()
        except CdpError:
            # 点击入口触发整页导航，第一次探测就可能撞上"执行上下文已销毁"。
            initial = {}
        adopted: dict[str, bool] = {"done": False}

        def _ready(state: dict[str, Any]) -> bool:
            return bool(
                state.get("input_found") and (not require_chat_page or state.get("on_chat"))
            )

        def _probe() -> dict[str, Any]:
            value = _read_state()
            if _ready(value):
                return value
            # 当前页还没就绪：若允许，把"点击后新出现的聊天标签页"收养过来再探一次。
            if known_page_ids is not None and not adopted["done"]:
                adopted["done"] = True  # 无论结果如何只尝试一次，避免反复跳标签页
                candidate = self._new_chat_tab_id(client, known_page_ids)
                if candidate:
                    switch = getattr(client, "switch_to_target", None)
                    if switch is not None and switch(candidate):
                        logger.info("聊天页在新标签页打开，已切换过去继续投递")
                        try:
                            value = _read_state()
                        except CdpError:
                            value = {}
            return value

        state = self._wait_state(
            client,
            initial,
            _chat_state_script(),
            probe_override=_probe,
            ready=_ready,
            expected="聊天页输入框（点击沟通后进入 /web/geek/chat）",
        )
        return state

    def _new_chat_tab_id(self, client: CdpClient, known_page_ids: set[str]) -> str:
        """在标签页列表里找出点击后新出现的聊天页目标 id；没有返回空串。"""
        try:
            targets = client.list_targets()
        except CdpError:
            return ""
        for item in targets:
            if item.get("type") != "page":
                continue
            target_id = str(item.get("id", ""))
            url = str(item.get("url") or "")
            if not target_id or target_id in known_page_ids:
                continue
            if CHAT_PAGE_PATH in url:
                return target_id
        return ""

    def _wait_send_ready(self, client: CdpClient) -> dict[str, Any]:
        """填入招呼语后等待发送按钮变为可用（disabled class 移除），返回其坐标。"""
        try:
            initial = _as_payload(client.evaluate(_send_rect_script()))
        except CdpError:
            initial = {}
        state = initial if isinstance(initial, dict) else {}
        state = self._wait_state(
            client,
            state,
            _send_rect_script(),
            ready=lambda item: (
                bool(item.get("found"))
                and not item.get("disabled")
                and float(item.get("width", 0) or 0) > 0
            ),
            expected="可点击的“发送”按钮（填入招呼语后启用）",
        )
        return state

    def fill_and_submit(
        self, client: CdpClient, data: dict[str, Any], greeting: str
    ) -> ApplyOutcome:
        """执行一次投递：可信点击沟通入口 → 进聊天页 → 填招呼语 → 可信点击发送，再确认结果。"""
        greeting = (greeting or "").strip()
        entry = self._wait_entry_rect(client)

        if not greeting:
            raise SiteFailure(
                FAILURE_GREETING_MISSING,
                "该岗位投递必须填写招呼语：请在投递队列里为它填写，或设置默认招呼语",
                url=entry.get("url") or "",
                title=entry.get("title") or "",
            )

        page_ids_before_click = self._page_snapshot(client)
        self._trusted_click(client, float(entry["x"]), float(entry["y"]))
        chat_state = self._wait_chat_ready(client, known_page_ids=page_ids_before_click)
        mode = chat_state.get("mode")
        if mode not in ("chat_page", "startchat_dialog"):
            mode = (
                "chat_page"
                if chat_state.get("on_chat")
                else ("startchat_dialog" if chat_state.get("dialog") else "auto")
            )
        if mode == "chat_page":
            chat_state = wait_before_chat_send(self, client, chat_state, data, entry)
        before_count = int(chat_state.get("my_message_count") or 0)
        result = self._send_greeting(client, greeting, mode=mode, before_count=before_count)
        if (
            mode == "startchat_dialog"
            and result.get("dialog_closed")
            and not (result.get("success") or result.get("send_error"))
        ):
            result = verify_closed_dialog(self, client, greeting, result, data, entry)
        return classify_submit_state(result, greeting=greeting)

    def _send_greeting(
        self,
        client: CdpClient,
        greeting: str,
        *,
        mode: str,
        before_count: int,
        allow_draft_retry: bool = True,
    ) -> dict[str, Any]:
        filled = _as_payload(client.evaluate(_fill_greeting_script(greeting)))
        fill_state = filled if isinstance(filled, dict) else {}
        if fill_state.get("ok") is not True:
            raise SiteFailure(
                FAILURE_SELECTOR_INVALID,
                selector_diagnostic(fill_state, "可写入的聊天输入框"),
                url=fill_state.get("url") or "",
                title=fill_state.get("title") or "",
            )

        send = self._wait_send_ready(client)
        self._trusted_click(client, float(send["x"]), float(send["y"]))

        submit_script = _submit_state_script(greeting, mode=mode, before_count=before_count)
        result = self._probe_submit_state(client, submit_script)
        expected_draft = "".join(greeting.split())

        def can_retry(state: dict[str, Any]) -> bool:
            draft = "".join(str(state.get("input_remaining") or "").split())
            return (
                not state.get("success")
                and not state.get("send_error")
                and not detect_blocker(state)
                and int(state.get("my_message_count") or 0) <= before_count
                and draft == expected_draft
            )

        if allow_draft_retry and mode == "chat_page" and can_retry(result):
            time.sleep(min(self._ready_wait.poll_interval, 0.4))
            result = self._probe_submit_state(client, submit_script)
            if can_retry(result):
                send = _as_payload(client.evaluate(_send_rect_script()))
                if isinstance(send, dict) and send.get("found") and not send.get("disabled"):
                    self._trusted_click(client, float(send["x"]), float(send["y"]))
        return self._wait_state(
            client,
            result,
            submit_script,
            ready=lambda item: bool(
                item.get("success") or item.get("send_error") or item.get("dialog_closed")
            ),
            expected="发送结果确认（匹配本次招呼语的本人消息）",
            timeout_category=FAILURE_UNCONFIRMED,
        )

    @staticmethod
    def _probe_submit_state(client: CdpClient, script: str) -> dict[str, Any]:
        try:
            result = _as_payload(client.evaluate(script))
        except CdpError:
            return {}
        return result if isinstance(result, dict) else {}


__all__ = [
    "BossApplyMixin",
    "_apply_entry_script",
    "_chat_state_script",
    "_click_apply_script",
    "_click_script",
    "_click_send_script",
    "_entry_rect_script",
    "_fill_greeting_script",
    "_greeting_state_script",
    "_send_rect_script",
    "_submit_state_script",
    "classify_submit_state",
]
