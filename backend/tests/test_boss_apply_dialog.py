# SPDX-License-Identifier: Apache-2.0
"""startchat 对话框形态与聊天输入框容器内兜底（从 test_boss_apply.py 拆出）。

``MarkerClient``/常量/state helper 留在主文件（test_boss_apply.py）。
"""

import json
import shutil
import subprocess
from pathlib import Path

import pytest
from app.services.sites.base import SiteFailure
from app.services.sites.boss import BossAdapter
from app.services.sites.boss_apply import (
    _chat_state_script,
    _entry_rect_script,
    _fill_greeting_script,
    _greeting_state_script,
    _submit_state_script,
    classify_submit_state,
)
from app.services.sites.boss_apply_confirmation import matches_target_conversation
from test_boss_apply import (
    CHAT_URL,
    GREETING,
    JOB_URL,
    READY_WAIT,
    MarkerClient,
    _chat_state,
    _entry_rect,
)

_JSDOM = Path(__file__).resolve().parents[2] / "frontend" / "node_modules" / "jsdom"
_MISMATCH_BODY = "您的工作经历与该岗位要求不匹配，得到回复的概率较低，建议您选择其他职位沟通。"


def _probe_dom(html: str, url: str, script: str, *, setup_js: str = "") -> dict:
    node = shutil.which("node")
    if node is None or not _JSDOM.is_dir():
        pytest.skip("Node.js and frontend jsdom are required to run the BOSS chat script")
    setup = f"""
const {{ JSDOM }} = require({json.dumps(str(_JSDOM))});
const {{ window }} = new JSDOM({json.dumps("<title>岗位详情</title>" + html)}, {{
  url: {json.dumps(url)},
}});
const {{ document, location, getComputedStyle, HTMLElement }} = window;
Object.defineProperty(document, 'readyState', {{ value: 'complete' }});
HTMLElement.prototype.getClientRects = function () {{
  return this.closest('[hidden]') ? [] : [{{}}];
}};
HTMLElement.prototype.scrollIntoView = function () {{}};
HTMLElement.prototype.getBoundingClientRect = function () {{
  const size = this.closest('[hidden]') ? 0 : 100;
  return {{ width: size, height: size }};
}};
Object.defineProperty(HTMLElement.prototype, 'innerText', {{
  get() {{ return this.textContent; }},
}});
"""
    result = subprocess.run(
        [node, "-"],
        input=f"{setup}\n{setup_js}\nconsole.log({script});",
        encoding="utf-8",
        capture_output=True,
        check=True,
        timeout=20,
    )
    return json.loads(result.stdout)


def _probe_chat_state(html: str, url: str = JOB_URL) -> dict:
    return _probe_dom(html, url, _chat_state_script())


def test_entry_rect_captures_target_anchors_from_job_detail():
    state = _probe_dom(
        '<section class="job-banner"><h1>AI产品运维</h1><button>立即沟通</button></section>'
        '<aside class="sider-company"><div class="company-info">'
        '<a><img src="/logo.png"></a><a>蕉下</a></div></aside>'
        '<div class="job-boss-info"><span class="name">张女士\n刚刚活跃</span></div>',
        JOB_URL + "?source=queue",
        _entry_rect_script(),
    )
    assert state["found"]
    assert state["detail_company"] == "蕉下"
    assert state["detail_job_title"] == "AI产品运维"
    assert state["detail_recruiter"] == "张女士"
    assert state["detail_job_id"] == "new"


@pytest.mark.parametrize("loading", [False, True])
def test_chat_state_reports_header_and_empty_history_readiness(loading):
    busy = '<div class="loading"></div>' if loading else ""
    state = _probe_chat_state(
        '<section><header class="chat-conversation">张女士 蕉下 AI产品运维'
        '<a href="/job_detail/new.html">查看职位</a></header>'
        f'<p>正在与张女士沟通</p>{busy}<textarea class="chat-input"></textarea></section>',
        CHAT_URL,
    )
    assert state["history_ready"] is (not loading)
    assert state["conversation_job_href"].endswith("/job_detail/new.html")
    assert state["conversation_job_id"] == "new"
    assert "蕉下 AI产品运维" in state["conversation_title"]


@pytest.mark.parametrize("history_probe", [False, True])
@pytest.mark.parametrize("friend_field", ["selectedFriend", "currentFriend"])
def test_chat_probes_match_job_id_from_vue_without_a_link(history_probe, friend_field):
    state = _probe_dom(
        '<section><header class="chat-conversation">蕉下<button>查看职位</button></header></section>',
        CHAT_URL,
        _submit_state_script(mode="chat_history") if history_probe else _chat_state_script(),
        setup_js=(
            f"const parent = {json.dumps({friend_field: {'encryptJobId': 'new_~-'}})};"
            "document.querySelector('.chat-conversation').__vue__ = "
            "{$parent: {$parent: {$parent: parent}}};"
        ),
    )
    assert state["conversation_job_href"] == ""
    assert state["conversation_job_id"] == "new_~-"
    data = {"target_company": "深圳减字科技有限公司", "target_job_title": "AI产品运维"}
    assert matches_target_conversation(state, data, {"detail_job_id": "new_~-"})
    assert not matches_target_conversation(state, data, {"detail_job_id": "other"})


@pytest.mark.parametrize(
    ("modal_class", "heading", "body", "late"),
    [
        ("boss-popup__wrapper", "工作经历不匹配", _MISMATCH_BODY, False),
        ("boss-layer__wrapper", "学历不匹配", "", True),
    ],
)
def test_requirement_mismatch_stops_on_the_first_blocked_probe(modal_class, heading, body, late):
    state = _probe_chat_state(
        '<div class="modal-mask"></div><div role="dialog">站内通知</div>'
        f'<div class="{modal_class}"><h2>{heading}</h2><p>{body}</p><button>个人中心</button></div>'
    )
    states = [{}, state] if late else [state]
    client = MarkerClient(
        {
            "rf:entry-rect": _entry_rect(label="立即沟通"),
            "rf:chat-state": [*states, _chat_state()],
        },
        targets_after_click=[{"id": "other-chat", "type": "page", "url": CHAT_URL}],
    )

    with pytest.raises(SiteFailure) as raised:
        BossAdapter(ready_wait=READY_WAIT).fill_and_submit(client, {}, GREETING)

    assert raised.value.category == "requirement_mismatch"
    assert raised.value.url == JOB_URL
    assert raised.value.title == "岗位详情"
    assert heading in raised.value.detail
    assert body in raised.value.detail
    assert "个人中心核对在线简历" in raised.value.detail
    assert sum("rf:chat-state" in script for script in client.expressions) == len(states)
    assert client.pressed_points() == [(500.0, 200.0)]
    assert client.switch_calls == []


@pytest.mark.parametrize(
    ("html", "url", "has_input"),
    [
        ('<div class="dialog-container">学历不匹配<textarea></textarea></div>', JOB_URL, True),
        ('<div class="message-dialog">工作经历不匹配</div>', CHAT_URL, False),
        ('<div role="dialog" hidden>学历不匹配</div>', JOB_URL, False),
        ('<div role="dialog" style="visibility:hidden">年龄不匹配</div>', JOB_URL, False),
    ],
)
def test_requirement_text_outside_a_visible_blocking_dialog_does_not_stop_waiting(
    html, url, has_input
):
    state = _probe_chat_state(html, url)
    assert state["input_found"] is has_input
    ready = _chat_state()
    client = MarkerClient({"rf:chat-state": [state, ready]})

    result = BossAdapter(ready_wait=READY_WAIT)._wait_chat_ready(client)

    assert result == (state if has_input else ready)


# ===== startchat 对话框形态（2026-09-20 真实发现：新会话不跳聊天页，详情页弹出打招呼对话框；
# 发送按钮是 div.send-message，不是 button）=====


def _startchat_dialog_state(**overrides):
    state = {
        "on_chat": False,
        "input_found": True,
        "found": True,
        "kind": "textarea",
        "position": "全栈工程师",
        "name": "中先生",
        "url": JOB_URL,
        "title": "岗位详情",
        "dialog": "打招呼 发送 已开启消息订阅",
    }
    state.update(overrides)
    return state


def test_fill_and_submit_supports_startchat_dialog_form():
    """新会话对话框形态：输入框在 .dialog-container 里、发送按钮是 .send-message、
    此用例通过本人消息的送达证明确认成功。"""

    class DialogClient(MarkerClient):
        """对话流程全部发生在岗位详情页上（无导航）。"""

        def __init__(self):
            super().__init__(
                {
                    "rf:entry-rect": _entry_rect(),
                    "rf:greeting-state": _startchat_dialog_state(),
                    "rf:fill-greeting": {
                        "ok": True,
                        "matched": 1,
                        "value": GREETING,
                        "url": JOB_URL,
                        "title": "岗位详情",
                    },
                    "rf:submit-state": [
                        {
                            "url": JOB_URL,
                            "title": "岗位详情",
                            "captcha": False,
                            "login_required": False,
                            "sent_message": True,
                            "success": True,
                            "matched": 0,
                        },
                    ],
                }
            )
            # rf:chat-state 由等待循环使用：直接给对话框态（输入框已在）。
            self.responses.setdefault("rf:chat-state", [_startchat_dialog_state()])
            # rf:send-rect：对话框里的 div.send-message（可见、可用）。
            self.responses["rf:send-rect"] = [
                {
                    "found": True,
                    "disabled": False,
                    "matched": 1,
                    "label": "发送",
                    "x": 640.0,
                    "y": 420.0,
                    "width": 68,
                    "height": 28,
                    "url": JOB_URL,
                    "title": "岗位详情",
                }
            ]

    client = DialogClient()
    outcome = BossAdapter(ready_wait=READY_WAIT).fill_and_submit(client, {}, GREETING)

    assert outcome.success is True
    assert outcome.greeting_sent == GREETING


def _bubble(body: str, status: str = "") -> str:
    return (
        '<li data-mid="1" class="message-item item-myself"><div class="message-content">'
        f'<div class="text">{status}<p><span class="text-content">{body}</span></p></div></div></li>'
    )


@pytest.mark.parametrize(
    ("status", "vue_status", "sent", "failed"),
    [
        ('<i class="message-status status-loading"></i>', None, False, False),
        ('<i class="message-status status-error"></i>', None, False, True),
        ("", None, False, False),
        ('<i class="message-status status-delivery">送达</i>', None, True, False),
        ('<i class="message-status status-read">已读</i>', None, True, False),
        ('<i class="message-status">未读</i>', None, True, False),
        ("", 1, True, False),
        ("", 2, True, False),
        ('<i class="message-status status-delivery">送达</i>', 0, False, False),
        ('<i class="message-status status-delivery">送达</i>', 4, False, True),
    ],
)
def test_real_boss_message_status_controls_delivery(status, vue_status, sent, failed):
    html = (
        '<section><header class="chat-conversation">张女士 蕉下 AI产品运维'
        '<a href="/job_detail/new.html?source=chat">查看职位</a></header>'
        f"<ul>{_bubble('历史消息')}{_bubble(GREETING, status)}</ul><textarea></textarea></section>"
    )
    setup = (
        "document.querySelector('li:last-child').__vue__ = "
        f"{{message: {{status: {json.dumps(vue_status)}}}}};"
    )
    state = _probe_dom(
        html,
        CHAT_URL,
        _submit_state_script(GREETING, mode="chat_page", before_count=1),
        setup_js=setup,
    )
    assert state["sent_message"] is sent
    assert state["success"] is sent
    assert state["send_error"] == ("本人消息显示发送失败" if failed else "")
    assert state["before_count"] == 1
    assert state["conversation_job_href"].endswith("/job_detail/new.html?source=chat")


@pytest.mark.parametrize(
    ("body", "before_count", "notice"),
    [(GREETING, 1, ""), (GREETING + "或其他岗位", 0, ""), (GREETING, 0, "发送失败")],
)
def test_chat_rejects_existing_or_different_messages_and_send_errors(body, before_count, notice):
    bubble = _bubble(body, '<i class="message-status">送达</i>')
    state = _probe_dom(
        f'<section><header class="chat-conversation">岗位</header><ul>{bubble}</ul></section>'
        f'<div class="toast">{notice}</div>',
        CHAT_URL,
        _submit_state_script(GREETING, mode="chat_page", before_count=before_count),
    )
    assert state["success"] is False


@pytest.mark.parametrize("closed", [False, True])
def test_dialog_toast_and_residual_body_do_not_confirm_delivery(closed):
    dialog = (
        "" if closed else f'<div class="startchat-dialog">{GREETING}<textarea></textarea></div>'
    )
    state = _probe_dom(
        f'{dialog}<div class="toast">沟通成功</div>',
        JOB_URL,
        _submit_state_script(GREETING, mode="startchat_dialog"),
    )
    assert state["sent_message"] is False
    assert state["success"] is False
    assert state["dialog_closed"] is closed


def test_dialog_draft_still_present_is_not_success():
    """对话框开着、草稿没发出去（state.success=False）——按失败处理并给诊断。"""
    state = {
        "url": JOB_URL,
        "title": "岗位详情",
        "success": False,
        "sent_message": False,
        "matched": 0,
    }
    with pytest.raises(SiteFailure):
        classify_submit_state(state, greeting=GREETING)


# ===== 聊天输入框的容器内兜底（2026-09-21）=====
#
# 站点改版时最先失效的是"靠类名找控件"。沟通入口与发送按钮早有文本兜底，输入框此前**只认
# 类选择器**——类名一改就整条投递流程失败，报的还是"页面结构可能已变化"这种没法自救的话。
# 现在的兜底刻意**只退到容器里**，绝不退成"页面上任意一个 textarea"：站点头部也有搜索框，
# 认错它的后果是把招呼语打进站点的搜索框，比"找不到、如实报错"糟得多。


def test_greeting_state_and_fill_share_one_input_finder():
    """填写与状态检查必须用**同一份**定位实现。各写一份的下场是"检查说找到了、填写却找不到"，
    而两边各自还能单独通过测试。"""
    state_script = _greeting_state_script()
    fill_script = _fill_greeting_script(GREETING)

    assert "const findChatInput" in state_script
    assert "const findChatInput" in fill_script

    # 整段定位逻辑（作用域、判定、兜底）必须逐字相同，而不只是"都叫这个名字"。
    def finder(script: str) -> str:
        return script.split("const CHAT_SCOPES")[1].split("const findChatInput")[0]

    assert finder(state_script) == finder(fill_script)
    # 状态检查要如实报出"是怎么找到的"，否则兜底生效时用户与我们都看不出发生过降级。
    assert "matched_by" in state_script
    assert "matched_by" in fill_script


def test_input_fallback_stays_inside_chat_containers():
    """兜底的作用域必须限定在聊天 / 对话框容器内 —— 这条是防止有人为了"更稳"把它放宽。"""
    script = _fill_greeting_script(GREETING)
    scopes = script.split("const CHAT_SCOPES = [")[1].split("];")[0]
    for scope in (".chat-container", ".dialog-wrap", "[class*=chat-]", "[class*=dialog]"):
        assert scope in scopes
    # 兜底查询走的是容器内的 box.querySelectorAll，而不是再来一次全局 document 查询。
    assert "box.querySelectorAll(" in script
    assert 'document.querySelectorAll("textarea' not in script


def test_container_fallback_refuses_plain_inputs():
    """**容器兜底只认 textarea / contenteditable，绝不接受 `<input>`。**

    这是 2026-09-21 在真实聊天页上撞出来的：聊天页没打开会话时根本没有输入框，而
    `.chat-container` 里躺着一个「搜索30天内的联系人」的 `<input class="boss-search-input">`
    ——可见、未禁用、尺寸正常。放宽到 input 就等于把招呼语打进站点的搜索框。"""
    script = _fill_greeting_script(GREETING)
    container_rule = script.split("const usableByContainer = ")[1].split("const findChatInput")[0]
    assert "isContentEditable" in container_rule
    assert "textarea" in container_rule
    assert "'input'" not in container_rule
    # 兜底查询本身也只列 textarea 与 contenteditable。
    assert 'box.querySelectorAll("textarea, [contenteditable=' in script


def test_selector_path_still_accepts_inputs_it_deliberately_matches():
    """收紧兜底不能顺手把既有能力也砍掉：选择器明确命中的输入框（可能是 `#chat-input`）照旧可用。"""
    script = _fill_greeting_script(GREETING)
    selector_rule = script.split("const usableBySelector = ")[1].split("const usableByContainer")[0]
    assert "tag === 'input'" in selector_rule


def test_search_looking_boxes_are_rejected_on_both_paths():
    """占位文案里写着"搜索/查找/search"的一律不认——两道闸都要有。"""
    script = _fill_greeting_script(GREETING)
    assert "looksLikeSearch" in script
    assert "'搜索'" in script and "'search'" in script
    basic = script.split("const basic = ")[1].split("const usableBySelector")[0]
    assert "looksLikeSearch(node)" in basic
