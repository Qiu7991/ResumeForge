# SPDX-License-Identifier: Apache-2.0
"""BOSS dialog closure requires evidence from the real conversation."""

import pytest
from app.models.apply import FAILURE_UNCONFIRMED
from app.services.sites.base import SiteFailure
from app.services.sites.boss import BossAdapter
from app.services.sites.boss_apply import _submit_state_script
from test_boss_apply import (
    CHAT_URL,
    FAST_WAIT,
    GREETING,
    JOB_URL,
    MarkerClient,
    _chat_state,
    _entry_rect,
    _send_rect,
)
from test_boss_apply_dialog import _bubble, _probe_dom, _startchat_dialog_state


def _dialog_responses(*, count=0, sent=False, closed_on_chat=False):
    history = {
        "on_chat": True,
        "history_ready": True,
        "my_message_count": count,
        "success": sent,
        "url": CHAT_URL,
        "conversation_title": "Example employer · Platform engineer",
    }
    return {
        "rf:entry-rect": [
            _entry_rect(),
            _entry_rect(label="继续沟通", x=510.0),
        ],
        "rf:chat-state": [_startchat_dialog_state(), _chat_state()],
        "rf:fill-greeting": {"ok": True, "value": GREETING},
        "rf:send-rect": _send_rect(),
        "rf:submit-state": {
            "success": False,
            "dialog_closed": True,
            "on_chat": closed_on_chat,
            "url": CHAT_URL if closed_on_chat else JOB_URL,
        },
        "rf:chat-history": history if closed_on_chat else [{"url": JOB_URL}, history],
    }


@pytest.mark.parametrize("closed_on_chat", [False, True])
def test_closed_dialog_checks_existing_greeting_without_resending(closed_on_chat):
    client = MarkerClient(_dialog_responses(count=1, sent=True, closed_on_chat=closed_on_chat))

    result = BossAdapter(ready_wait=FAST_WAIT).fill_and_submit(client, {}, GREETING)

    assert result.success and result.greeting_sent == GREETING
    expected = [(500.0, 200.0), (900.0, 700.0)]
    if not closed_on_chat:
        expected.append((510.0, 200.0))
    assert client.pressed_points() == expected


@pytest.mark.parametrize("resent", [True, False])
@pytest.mark.parametrize("pk_card", [False, True])
def test_empty_conversation_resends_exactly_once_and_requires_confirmation(resent, pk_card):
    responses = _dialog_responses()
    if pk_card:
        history = _probe_dom(
            '<section><header class="chat-conversation">岗位</header>'
            '<ul><li class="message-item item-friend">你与该职位竞争者PK情况</li></ul>'
            '<textarea class="chat-input"></textarea></section>',
            CHAT_URL,
            _submit_state_script(GREETING, mode="chat_history"),
        )
        assert history["history_ready"] and history["has_messages"]
        assert history["my_message_count"] == 0
        responses["rf:chat-history"] = [{"url": JOB_URL}, history]
    responses["rf:submit-state"] = [
        responses["rf:submit-state"],
        {"success": resent, "input_remaining": "" if resent else GREETING, "url": CHAT_URL},
    ]
    client = MarkerClient(responses)
    adapter = BossAdapter(ready_wait=FAST_WAIT)

    if resent:
        result = adapter.fill_and_submit(client, {}, GREETING)
        assert result.success and result.greeting_sent == GREETING
    else:
        with pytest.raises(SiteFailure) as exc:
            adapter.fill_and_submit(client, {}, GREETING)
        assert exc.value.category == FAILURE_UNCONFIRMED
        assert "补发" in exc.value.detail
    assert sum("rf:chat-history" in script for script in client.expressions) == 3
    assert client.pressed_points() == [
        (500.0, 200.0),
        (900.0, 700.0),
        (510.0, 200.0),
        (900.0, 700.0),
    ]


def test_error_toast_blocks_dialog_success_and_prevents_fallback_send():
    responses = _dialog_responses()
    responses["rf:submit-state"] = {
        **responses["rf:submit-state"],
        "success": True,
        "send_error": "发送失败，请稍后再试",
    }
    client = MarkerClient(responses)

    with pytest.raises(SiteFailure) as exc:
        BossAdapter(ready_wait=FAST_WAIT).fill_and_submit(client, {}, GREETING)

    assert exc.value.category == FAILURE_UNCONFIRMED
    assert "发送失败" in exc.value.detail
    assert client.pressed_points() == [(500.0, 200.0), (900.0, 700.0)]


def test_does_not_resend_in_an_unrelated_empty_conversation():
    client = MarkerClient(_dialog_responses(closed_on_chat=True))

    with pytest.raises(SiteFailure) as exc:
        BossAdapter(ready_wait=FAST_WAIT).fill_and_submit(
            client,
            {"target_company": "Different employer", "target_job_title": "Designer"},
            GREETING,
        )

    assert exc.value.category == FAILURE_UNCONFIRMED
    assert "目标岗位" in exc.value.detail
    assert client.pressed_points() == [(500.0, 200.0), (900.0, 700.0)]


@pytest.mark.parametrize("job_href", ["", "/job_detail/new.html?from=chat"])
def test_closed_dialog_toast_requires_history_and_accepts_brand_or_job_id(job_href):
    responses = _dialog_responses(count=1, sent=True, closed_on_chat=True)
    responses["rf:entry-rect"] = _entry_rect(
        detail_company="" if job_href else "蕉下",
        detail_job_id="new",
        detail_job_title="AI产品运维",
    )
    old_bubble = _bubble(GREETING, '<i class="message-status status-delivery">送达</i>')
    responses["rf:submit-state"] = _probe_dom(
        '<div class="toast">沟通成功</div>'
        f'<section><header class="chat-conversation">旧会话</header><ul>{old_bubble}</ul></section>',
        CHAT_URL,
        _submit_state_script(GREETING, mode="startchat_dialog"),
    )
    responses["rf:chat-history"].update(
        conversation_title="张女士 蕉下 AI产品运维", conversation_job_href=job_href
    )
    client = MarkerClient(responses)
    outcome = BossAdapter(ready_wait=FAST_WAIT).fill_and_submit(
        client,
        {"target_company": "深圳减字科技有限公司", "target_job_title": "AI产品运维"},
        GREETING,
    )

    assert outcome.success
    assert any("rf:chat-history" in expression for expression in client.expressions)
    assert client.pressed_points() == [(500.0, 200.0), (900.0, 700.0)]


@pytest.mark.parametrize("target_ready", [True, False])
def test_chat_page_waits_for_target_and_loaded_history_before_filling(target_ready):
    responses = _dialog_responses()
    responses["rf:entry-rect"] = _entry_rect(detail_job_id="new")
    responses["rf:chat-state"] = [
        _chat_state(conversation_job_href="/job_detail/old.html"),
        _chat_state(conversation_job_href="/job_detail/new.html", history_ready=False),
        _chat_state(
            conversation_job_href="/job_detail/new.html",
            history_ready=target_ready,
            my_message_count=3,
        ),
    ]
    responses["rf:submit-state"] = {"success": True, "sent_message": True}
    client = MarkerClient(responses)
    adapter = BossAdapter(ready_wait=FAST_WAIT)
    if target_ready:
        assert adapter.fill_and_submit(client, {}, GREETING).success
        fill_index = next(
            i for i, script in enumerate(client.expressions) if "rf:fill-greeting" in script
        )
        assert sum("rf:chat-state" in script for script in client.expressions[:fill_index]) == 3
        assert any("const BEFORE_COUNT = 3;" in script for script in client.expressions)
    else:
        with pytest.raises(SiteFailure, match="目标岗位"):
            adapter.fill_and_submit(client, {}, GREETING)
        assert all("rf:fill-greeting" not in script for script in client.expressions)
        assert client.pressed_points() == [(500.0, 200.0)]


def test_nonempty_chat_without_matching_greeting_does_not_resend():
    client = MarkerClient(_dialog_responses(count=1))

    with pytest.raises(SiteFailure) as exc:
        BossAdapter(ready_wait=FAST_WAIT).fill_and_submit(client, {}, GREETING)

    assert exc.value.category == FAILURE_UNCONFIRMED
    assert client.pressed_points() == [(500.0, 200.0), (900.0, 700.0), (510.0, 200.0)]


def test_missing_continue_chat_entry_is_unconfirmed():
    responses = _dialog_responses()
    responses["rf:entry-rect"] = [_entry_rect(), _entry_rect(found=False, matched=0)]
    client = MarkerClient(responses)

    with pytest.raises(SiteFailure) as exc:
        BossAdapter(ready_wait=FAST_WAIT).fill_and_submit(client, {}, GREETING)

    assert exc.value.category == FAILURE_UNCONFIRMED
    assert "未能打开" in exc.value.detail
    assert client.pressed_points() == [(500.0, 200.0), (900.0, 700.0)]


def test_requirement_mismatch_when_reopening_chat_leaves_previous_send_unconfirmed():
    responses = _dialog_responses()
    responses["rf:chat-state"] = [
        _startchat_dialog_state(),
        {"url": JOB_URL, "dialogs": ["工作经验不匹配"]},
    ]
    client = MarkerClient(responses)

    with pytest.raises(SiteFailure) as exc:
        BossAdapter(ready_wait=FAST_WAIT).fill_and_submit(client, {}, GREETING)

    assert exc.value.category == FAILURE_UNCONFIRMED
    assert "工作经验不匹配" in exc.value.detail
    assert client.pressed_points() == [(500.0, 200.0), (900.0, 700.0), (510.0, 200.0)]
