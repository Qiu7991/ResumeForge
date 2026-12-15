# SPDX-License-Identifier: Apache-2.0
"""Check the BOSS target conversation and verify sends after a greeting dialog closes."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Any
from urllib.parse import urlsplit

from ...models.apply import (
    FAILURE_REQUIREMENT_MISMATCH,
    FAILURE_SELECTOR_INVALID,
    FAILURE_UNCONFIRMED,
)
from ..browser.cdp_client import CdpClient, CdpError
from .base import SiteFailure
from .boss_apply_scripts import _chat_state_script, _submit_state_script
from .boss_chat_guard import squash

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
    return adapter._wait_state(
        client,
        state,
        _chat_state_script(),
        ready=lambda item: bool(
            item.get("on_chat")
            and item.get("input_found")
            and item.get("history_ready")
            and matches_target_conversation(item, data, anchors)
        ),
        expected="目标岗位的聊天记录加载完成",
        timeout_seconds=5.0,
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
