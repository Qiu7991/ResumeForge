# SPDX-License-Identifier: Apache-2.0
"""Verify a closed BOSS greeting dialog in the target conversation."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from ...models.apply import FAILURE_SELECTOR_INVALID, FAILURE_UNCONFIRMED
from ..browser.cdp_client import CdpClient, CdpError
from .base import SiteFailure
from .boss_apply_scripts import _submit_state_script
from .boss_chat_guard import match_keys, squash

if TYPE_CHECKING:
    from .boss_apply import BossApplyMixin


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
            if exc.category != FAILURE_SELECTOR_INVALID:
                raise
            raise _unconfirmed(
                dialog, f"招呼语弹窗已关闭，未能打开岗位对应的聊天：{exc.detail}"
            ) from exc
        except CdpError as exc:
            raise _unconfirmed(dialog, f"招呼语弹窗已关闭，未能打开岗位对应的聊天：{exc}") from exc
        state = adapter._probe_submit_state(client, script)

    keys = match_keys(
        str(data.get("target_company") or ""), str(data.get("target_job_title") or "")
    )
    seen_empty = False

    def history_ready(item: dict[str, Any]) -> bool:
        nonlocal seen_empty
        if item.get("send_error"):
            return True
        title = squash(str(item.get("conversation_title") or ""))
        ready = (
            item.get("on_chat") and item.get("history_ready") and all(key in title for key in keys)
        )
        if not ready or item.get("my_message_count") != 0:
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
    if state.get("my_message_count") != 0:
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
