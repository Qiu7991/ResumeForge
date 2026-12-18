# SPDX-License-Identifier: Apache-2.0
from types import SimpleNamespace

import pytest
from app.models.apply import (
    FAILURE_JOB_CLOSED,
    FAILURE_NETWORK_TIMEOUT,
    FAILURE_SITE_UNSUPPORTED,
    FAILURE_UNCONFIRMED,
)
from app.services.sites import boss_apply_confirmation as confirmation
from app.services.sites.base import SiteFailure
from app.services.sites.boss import BossAdapter
from app.services.sites.boss_apply import (
    _apply_entry_script,
    _chat_state_script,
    _submit_state_script,
)
from test_apply_boss_adapter_submit_confirmation import _dialog_responses
from test_boss_apply import (
    CHAT_URL,
    FAST_WAIT,
    GREETING,
    JOB_URL,
    READY_WAIT,
    MarkerClient,
    _chat_state,
    _responses,
)
from test_boss_apply_dialog import _probe_dom


def chat_client(*states):
    responses = _responses()
    responses["rf:chat-state"] = list(states)
    return MarkerClient(responses)


def probes(client, marker):
    return sum(marker in script for script in client.expressions)


def test_waits_for_connection_and_metadata_and_accepts_unknown():
    client = chat_client(
        _chat_state(ws_present=True, ws_connected=False),
        _chat_state(ws_present=True, ws_connected=True, conversation_loading=True),
        _chat_state(conversation_loading=False, conversation_uid=False),
        _chat_state(conversation_loading=None, conversation_uid=None, ws_present=None),
    )
    assert BossAdapter(ready_wait=READY_WAIT).fill_and_submit(client, {}, GREETING).success
    assert probes(client, "rf:chat-state") == 4


@pytest.mark.parametrize(
    ("fields", "category", "text"),
    [
        (dict(job_limit=1), FAILURE_JOB_CLOSED, "已下线"),
        (dict(ws_present=True, ws_connected=False), FAILURE_NETWORK_TIMEOUT, "聊天通道未连通"),
        (dict(conversation_uid=False), FAILURE_NETWORK_TIMEOUT, "会话信息加载中"),
    ],
)
def test_blocked_before_send(fields, category, text):
    client = chat_client(_chat_state(**fields))
    with pytest.raises(SiteFailure, match=text) as exc:
        BossAdapter(ready_wait=FAST_WAIT).fill_and_submit(client, {}, GREETING)
    assert exc.value.category == category
    assert client.pressed_points() == [(500, 200)]
    assert not probes(client, "rf:fill-greeting")


@pytest.mark.parametrize(
    ("has_client", "stop", "expected"), [(False, False, 1), (True, True, 1), (True, False, 0)]
)
def test_only_recovers_stalled_connections(monkeypatch, has_client, stop, expected):
    clock = iter([0, 4, 5, 6])
    monkeypatch.setattr(confirmation, "monotonic", lambda: next(clock))
    stalled = _chat_state(
        ws_present=True, ws_connected=False, ws_has_client=has_client, ws_should_stop_reconnect=stop
    )
    client = chat_client(stalled, stalled, stalled, _chat_state(ws_present=True, ws_connected=True))
    BossAdapter(ready_wait=READY_WAIT).fill_and_submit(client, {}, GREETING)
    assert probes(client, "rf:chat-reconnect") == expected
    if expected:
        assert "rf:chat-state" in client.expressions[2]


def test_queued_send_recovers_once_without_resending(monkeypatch):
    clock = iter([0, 0, 3, 4, 5])
    monkeypatch.setattr(confirmation, "monotonic", lambda: next(clock))
    responses = _responses()
    pending = dict(ws_present=True, ws_connected=False, ws_send_fail_count=1)
    responses["rf:submit-state"] = [pending] * 4 + [dict(success=True, sent_message=True)]
    client = MarkerClient(responses)
    assert BossAdapter(ready_wait=READY_WAIT).fill_and_submit(client, {}, GREETING).success
    assert probes(client, "rf:chat-reconnect") == probes(client, "rf:fill-greeting") == 1
    assert client.pressed_points() == [(500, 200), (900, 700)]


@pytest.mark.parametrize(
    ("state", "detail"),
    [
        (dict(matching_statuses=[dict(status=0)]), "发送中"),
        (dict(my_message_count=1, matching_count=0), "正文与本次招呼语不一致"),
        (dict(input_remaining=GREETING), "仍停留在输入框"),
    ],
)
def test_submit_timeout(state, detail):
    responses = _responses()
    responses["rf:submit-state"] = state
    client = MarkerClient(responses)
    with pytest.raises(SiteFailure, match=detail) as exc:
        BossAdapter(ready_wait=FAST_WAIT).fill_and_submit(client, {}, GREETING)
    assert exc.value.category == FAILURE_UNCONFIRMED
    assert "页面结构" not in exc.value.detail


def test_empty_dialog_waits_before_resending():
    responses = _dialog_responses()
    responses["rf:chat-state"].append(_chat_state(conversation_loading=True))
    client = MarkerClient(responses)
    with pytest.raises(SiteFailure, match="会话信息加载中"):
        BossAdapter(ready_wait=FAST_WAIT).fill_and_submit(client, {}, GREETING)
    assert probes(client, "rf:fill-greeting") == 1


def test_change_job_click_once():
    state = _probe_dom(
        '<div class="dialog-wrapV2 change-job-tip-dialog"><div class="boss-dialog__footer">'
        '<span class="boss-dialog__button">沟通新职位</span></div></div>',
        CHAT_URL,
        _chat_state_script(),
    )
    client = chat_client(state, state, _chat_state(conversation_uid=False), _chat_state())
    BossAdapter(ready_wait=READY_WAIT).fill_and_submit(client, {}, GREETING)
    assert client.pressed_points() == [(500, 200), (50, 50), (900, 700)]
    assert probes(client, "rf:chat-state") == 4


def test_online_apply():
    html = '<a class="btn btn-online-apply" href="https://xiaoyuan.zhipin.com">立即网申</a>'
    state = _probe_dom(html, JOB_URL, _apply_entry_script())
    assert state["online_apply"]
    assert not _probe_dom(f"<aside>{html}</aside>", JOB_URL, _apply_entry_script())["online_apply"]
    client = MarkerClient({"rf:apply-entry": state})
    with pytest.raises(SiteFailure, match="立即网申") as exc:
        BossAdapter(ready_wait=FAST_WAIT).open_apply(client, SimpleNamespace(source_url=JOB_URL))
    assert exc.value.category == FAILURE_SITE_UNSUPPORTED
    assert probes(client, "rf:apply-entry") == 1


@pytest.mark.parametrize(
    "script", [_chat_state_script(), _submit_state_script(GREETING, mode="chat_page")]
)
def test_vue_and_socket_probe(script):
    state = _probe_dom(
        '<div><textarea class="chat-input"></textarea></div>',
        CHAT_URL,
        script,
        setup_js="""
        window.ChatWebsocket = {client:{isConnected:()=>false},sendFailMsgs:[1]};
        document.querySelector('div').__vue__ = {conversationLoading$:true,conversation$:{uid:7,jobLimit:1}};
    """,
    )
    assert state["ws_present"] and not state["ws_connected"] and state["ws_send_fail_count"] == 1
    assert state["conversation_loading"] and state["conversation_uid"] and state["job_limit"] == 1


def test_stale_or_loading_job_limit_does_not_close_target():
    responses = _responses()
    responses["rf:entry-rect"]["detail_job_id"] = "new"
    responses["rf:chat-state"] = [
        _chat_state(conversation_job_id="old", job_limit=1),
        _chat_state(conversation_job_id="new", job_limit=1, conversation_loading=True),
        _chat_state(conversation_job_id="new", job_limit=0, conversation_loading=False),
    ]
    client = MarkerClient(responses)
    assert BossAdapter(ready_wait=READY_WAIT).fill_and_submit(client, {}, GREETING).success
    assert probes(client, "rf:chat-state") == 3


def test_previous_online_apply_page_is_ignored(monkeypatch):
    client = MarkerClient(
        {
            "rf:apply-entry": [
                {"online_apply": True, "url": JOB_URL.replace("new.html", "old.html")},
                {"found": True, "url": JOB_URL},
            ]
        }
    )
    adapter = BossAdapter(ready_wait=READY_WAIT)
    monkeypatch.setattr(adapter, "_wait_document_complete", lambda client: None)
    adapter.open_apply(client, SimpleNamespace(source_url=JOB_URL))
    assert probes(client, "rf:apply-entry") == 3


@pytest.mark.parametrize(
    "html",
    [
        '<header id="header"><a href="https://xiaoyuan.zhipin.com">校招</a></header>',
        '<div class="job-banner"></div><main><button>立即网申</button></main>',
    ],
)
def test_online_apply_ignores_unrelated_links(html):
    assert not _probe_dom(html, JOB_URL, _apply_entry_script())["online_apply"]


@pytest.mark.parametrize("friend", ["selectedFriend", "currentFriend"])
def test_friend_on_parent_vue_instance(friend):
    state = _probe_dom(
        '<div class="chat-conversation"></div>',
        CHAT_URL,
        _chat_state_script(),
        setup_js=f"document.querySelector('div').__vue__ = {{$parent: {{{friend}: {{friendId: 7}}}}}};",
    )
    assert state["conversation_uid"] is True


@pytest.mark.parametrize("field", ["matching_count", "ws_send_fail_count", "my_message_count"])
def test_draft_with_send_evidence_never_reclicks(field):
    responses = _responses()
    draft = {"input_remaining": GREETING, field: 1}
    responses["rf:submit-state"] = [draft, draft, draft, {"success": True, "sent_message": True}]
    client = MarkerClient(responses)
    assert BossAdapter(ready_wait=READY_WAIT).fill_and_submit(client, {}, GREETING).success
    assert client.pressed_points() == [(500, 200), (900, 700)]
