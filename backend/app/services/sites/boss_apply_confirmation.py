# SPDX-License-Identifier: Apache-2.0
"""Check the BOSS target conversation and verify sends after a greeting dialog closes."""

from __future__ import annotations

import re
from time import monotonic
from typing import TYPE_CHECKING, Any
from urllib.parse import urlsplit

from ...models.apply import (
    FAILURE_JOB_CLOSED,
    FAILURE_NETWORK_TIMEOUT,
    FAILURE_REQUIREMENT_MISMATCH,
    FAILURE_SELECTOR_INVALID,
    FAILURE_UNCONFIRMED,
)
from ..browser.cdp_client import CdpClient, CdpError
from .base import SiteFailure
from .boss_apply_chat_readiness import reconnect, submit_diagnostic
from .boss_apply_scripts import _chat_state_script, _send_rect_script, _submit_state_script
from .boss_chat_guard import squash
from .boss_page import detect_blocker

if TYPE_CHECKING:
    from .boss_apply import BossApplyMixin


_JOB_PATH = re.compile(r"/job_detail/([A-Za-z0-9_~-]+)\.html$")
_COMPANY_SUFFIX = re.compile(r"(股份有限公司|有限责任公司|有限公司)$")


def matches_target_conversation(
    state: dict[str, Any], data: dict[str, Any], anchors: dict[str, Any]
) -> bool:
    job_id = anchors.get("detail_job_id")
    chat_job_id = state.get("conversation_job_id")
    if job_id and not chat_job_id:
        chat_job = _JOB_PATH.search(urlsplit(str(state.get("conversation_job_href") or "")).path)
        chat_job_id = chat_job[1] if chat_job else ""
    if job_id and job_id == chat_job_id:
        return True

    jobs = [
        squash(str(value))
        for value in (data.get("target_job_title"), anchors.get("detail_job_title"))
        if value
    ]
    company = squash(str(data.get("target_company") or ""))
    parties = [
        squash(str(value))
        for value in (
            company,
            _COMPANY_SUFFIX.sub("", company),
            anchors.get("detail_company"),
            anchors.get("detail_recruiter"),
        )
        if value
    ]
    title = squash(str(state.get("conversation_title") or ""))
    if not any(
        anchors.get(key)
        for key in ("detail_job_id", "detail_job_title", "detail_company", "detail_recruiter")
    ):
        # Older callers may provide only one of the two title keys.
        return (not jobs or any(job in title for job in jobs)) and (not company or company in title)
    return any(job and job in title for job in jobs) and any(
        party and party in title for party in parties
    )


def wait_before_chat_send(
    adapter: BossApplyMixin,
    client: CdpClient,
    state: dict[str, Any],
    data: dict[str, Any],
    anchors: dict[str, Any],
) -> dict[str, Any]:
    started = monotonic()
    recovered = confirmed = False

    def disconnected(item):
        return item.get("ws_present") and item.get("ws_connected") is not True

    def ready(item):
        nonlocal recovered, confirmed
        if (
            item.get("job_limit") == 1
            and item.get("conversation_loading") is not True
            and matches_target_conversation(item, data, anchors)
        ):
            raise SiteFailure(
                FAILURE_JOB_CLOSED,
                "对方职位已下线，暂时无法发送消息",
                url=item.get("url") or "",
                title=item.get("title") or "",
            )
        dialog = item.get("change_job_dialog")
        if dialog and item.get("on_chat"):
            if dialog.get("found") and not confirmed:
                confirmed = True
                adapter._trusted_click(client, float(dialog["x"]), float(dialog["y"]))
            return False
        if disconnected(item):
            if (
                not recovered
                and monotonic() - started > 4
                and (item.get("ws_should_stop_reconnect") or item.get("ws_has_client") is False)
            ):
                recovered = True
                reconnect(client, queued=False)
            return False
        return bool(
            item.get("on_chat")
            and item.get("input_found")
            and item.get("history_ready")
            and (item.get("conversation_loading") is None or item["conversation_loading"] is False)
            and (item.get("conversation_uid") is None or item["conversation_uid"] is True)
            and matches_target_conversation(item, data, anchors)
        )

    return adapter._wait_state(
        client,
        state,
        _chat_state_script(),
        ready=ready,
        expected="目标岗位会话就绪",
        timeout_seconds=10.0,
        timeout_category=FAILURE_NETWORK_TIMEOUT,
        timeout_detail=lambda item: (
            "聊天通道未连通，未点击发送"
            if disconnected(item)
            else "目标岗位会话信息加载中，未点击发送"
        ),
    )


def wait_for_submit(
    adapter: BossApplyMixin,
    client: CdpClient,
    script: str,
    before_count: int,
    greeting: str,
    mode: str,
    *,
    allow_draft_retry: bool = True,
) -> dict[str, Any]:
    queued_since = None
    recovered = False
    expected = "".join(greeting.split())
    check_draft = allow_draft_retry and mode == "chat_page" and bool(expected)
    draft_seen = False

    def ready(item):
        nonlocal queued_since, recovered, check_draft, draft_seen
        if item.get("success") or item.get("send_error") or item.get("dialog_closed"):
            return True
        # 站点触发发送后会同步清空草稿。仅前两次探测均无发送迹象时允许重按。
        if check_draft:
            if (
                "".join(str(item.get("input_remaining") or "").split()) != expected
                or int(item.get("my_message_count") or 0) > before_count
                or item.get("ws_send_fail_count", 0) != 0
                or item.get("matching_count", 0) != 0
            ):
                check_draft = False
            elif draft_seen:
                check_draft = False
                send = adapter._probe_submit_state(client, _send_rect_script())
                if send.get("found") and not send.get("disabled") and not detect_blocker(send):
                    adapter._trusted_click(client, float(send["x"]), float(send["y"]))
            else:
                draft_seen = True
        if not (
            item.get("ws_present")
            and item.get("ws_connected") is False
            and (item.get("ws_send_fail_count") or 0) > 0
        ):
            queued_since = None
        elif not recovered:
            now = monotonic()
            if queued_since is None:
                queued_since = now
            elif now - queued_since > 3:
                recovered = True
                reconnect(client, queued=True)
        return False

    return adapter._wait_state(
        client,
        adapter._probe_submit_state(client, script),
        script,
        ready=ready,
        expected="发送结果确认",
        timeout_category=FAILURE_UNCONFIRMED,
        timeout_detail=lambda item: submit_diagnostic(item, before_count),
    )


def _unconfirmed(state: dict[str, Any], detail: str) -> SiteFailure:
    return SiteFailure(
        FAILURE_UNCONFIRMED, detail, url=state.get("url") or "", title=state.get("title") or ""
    )


def verify_closed_dialog(
    adapter: BossApplyMixin,
    client: CdpClient,
    greeting: str,
    dialog: dict[str, Any],
    data: dict[str, Any],
    anchors: dict[str, Any],
) -> dict[str, Any]:
    script = _submit_state_script(greeting, mode="chat_history")
    state = adapter._probe_submit_state(client, script)
    if state.get("send_error"):
        return state
    if not (dialog.get("on_chat") or state.get("on_chat")):
        try:
            entry = adapter._wait_entry_rect(client)
            known_pages = adapter._page_snapshot(client)
            adapter._trusted_click(client, float(entry["x"]), float(entry["y"]))
            adapter._wait_chat_ready(client, known_page_ids=known_pages, require_chat_page=True)
        except SiteFailure as exc:
            if exc.category not in (FAILURE_SELECTOR_INVALID, FAILURE_REQUIREMENT_MISMATCH):
                raise
            # 招呼语已尝试发送，打开记录受阻时仍需保留未确认状态。
            raise _unconfirmed(
                dialog, f"招呼语弹窗已关闭，未能打开岗位对应的聊天：{exc.detail}"
            ) from exc
        except CdpError as exc:
            raise _unconfirmed(dialog, f"招呼语弹窗已关闭，未能打开岗位对应的聊天：{exc}") from exc
        state = adapter._probe_submit_state(client, script)

    seen_empty = False

    def is_empty(item: dict[str, Any]) -> bool:
        return item.get("my_message_count") == 0

    def history_ready(item: dict[str, Any]) -> bool:
        nonlocal seen_empty
        if item.get("send_error"):
            return True
        ready = (
            item.get("on_chat")
            and item.get("history_ready")
            and matches_target_conversation(item, data, anchors)
        )
        if not ready or not is_empty(item) or item.get("input_remaining"):
            seen_empty = False
            return bool(ready)
        # Give a newly opened conversation another probe to render its history before resending.
        already_empty = seen_empty
        seen_empty = True
        return already_empty

    state = adapter._wait_state(
        client,
        state,
        script,
        ready=history_ready,
        expected="弹窗关闭后核验目标岗位的聊天记录",
        timeout_category=FAILURE_UNCONFIRMED,
    )
    if state.get("success") or state.get("send_error"):
        return state
    if not is_empty(state):
        raise _unconfirmed(state, "聊天中未找到匹配本次招呼语的本人消息，未补发")
    if state.get("input_remaining"):
        raise _unconfirmed(state, "聊天编辑器已有草稿，未补发招呼语")

    latest = wait_before_chat_send(
        adapter, client, adapter._probe_submit_state(client, _chat_state_script()), data, anchors
    )
    if latest.get("my_message_count") or latest.get("input_remaining"):
        raise _unconfirmed(latest, "等待期间出现本人消息或草稿，未补发招呼语")
    try:
        result = adapter._send_greeting(
            client, greeting, mode="chat_page", before_count=0, allow_draft_retry=False
        )
    except SiteFailure as exc:
        if exc.category not in (FAILURE_SELECTOR_INVALID, FAILURE_UNCONFIRMED):
            raise
        raise _unconfirmed(state, f"空会话补发招呼语后未确认送达：{exc.detail}") from exc
    except CdpError as exc:
        raise _unconfirmed(state, f"空会话补发招呼语时无法核验：{exc}") from exc
    if result.get("send_error"):
        raise _unconfirmed(state, f"空会话补发招呼语失败：{result['send_error']}")
    return result
