# SPDX-License-Identifier: Apache-2.0
"""BOSS 聊天通道与会话探针。"""

from contextlib import suppress
from typing import Any

from ..browser.cdp_client import CdpClient, CdpError

CHAT_FIELDS = """
    ...(() => {
      const ws = window.ChatWebsocket;
      let ed;
      for (let el = document.querySelector('#chat-input, .chat-input'); el; el = el.parentElement) {
        if (el.__vue__ && 'conversationLoading$' in el.__vue__) {
          ed = el.__vue__;
          break;
        }
      }
      const chatEl = document.querySelector('.chat-conversation');
      let chat = chatEl?.__vue__, sf;
      for (let level = 0; chat && level < 4 && !sf; level++, chat = chat.$parent) {
        sf = chat.selectedFriend || chat.currentFriend;
      }
      const conv = ed?.conversation$;
      return {
        ws_present: !!ws, ws_connected: !!ws?.client?.isConnected?.(),
        ws_has_client: !!ws?.client, ws_should_stop_reconnect: !!ws?.shouldStopReconnect,
        ws_send_fail_count: Array.isArray(ws?.sendFailMsgs) ? ws.sendFailMsgs.length : 0,
        conversation_loading: ed ? !!ed.conversationLoading$ : null,
        conversation_uid: conv || sf ? !!(conv?.uid || conv?.friendId || sf?.friendId || sf?.uid) : null,
        job_limit: Number(conv?.jobLimit || 0)
      };
    })(),
"""

CHANGE_JOB = """
    change_job_dialog: (() => {
      const dialog = [...document.querySelectorAll(
        '.change-job-tip-dialog, .dialog-wrapV2, .dialog-wrap, .dialog-container, [role=dialog]'
      )].find(el => visible(el) && (el.matches('.change-job-tip-dialog') ||
        /您与该Boss已沟通过|更换沟通职位将通知Boss/i.test(el.innerText)));
      if (!dialog) return null;
      const button = [...dialog.querySelectorAll(
        'button, a, .btn, [role=button], .boss-dialog__button, .boss-dialog__footer span'
      )]
        .find(el => visible(el) && el.innerText.includes('沟通新职位'));
      if (!button) return {found: false};
      const r = button.getBoundingClientRect();
      return {found: true, x: (r.x || 0) + r.width / 2, y: (r.y || 0) + r.height / 2};
    })(),
"""


def reconnect(client: CdpClient, *, queued: bool) -> None:
    # 在页面内再次判断，避免探测与执行之间首连已恢复。
    action = (
        "if (ws.sendFailMsgs?.length) ws.forceReconnection?.();"
        if queued
        else "if (!ws.client) ws.init?.(); else if (ws.shouldStopReconnect) ws.forceReconnection?.();"
    )
    with suppress(CdpError):
        client.evaluate(f"""(() => {{ /* rf:chat-reconnect */
          const ws = window.ChatWebsocket;
          if (!ws || ws.client?.isConnected?.()) return;
          {action}
        }})()""")


def submit_diagnostic(state: dict[str, Any], before_count: int) -> str:
    channel = f"ws_connected={state.get('ws_connected')}，ws_send_fail_count={state.get('ws_send_fail_count')}"
    if any(s.get("status") == 0 or s.get("loading") for s in state.get("matching_statuses") or []):
        return f"招呼语已点击发送，但气泡停留在「发送中」未收到 BOSS 送达回执，{channel}"
    count = int(state.get("my_message_count") or 0)
    if count > before_count and state.get("matching_count") == 0:
        return "聊天中出现新本人消息，但正文与本次招呼语不一致，未确认送达"
    if count <= before_count and state.get("input_remaining"):
        return "招呼语仍停留在输入框中，点击发送可能未生效"
    return (
        f"招呼语发送结果未确认，URL={state.get('url')}，本人消息数={before_count}→{count}，"
        f"{channel}，弹窗={state.get('dialog') or '无'}"
    )
