# SPDX-License-Identifier: Apache-2.0
"""boss_apply 的页面脚本构造器（纯 JS 模板片段，无业务流程）。

从 ``boss_apply.py`` 拆出：投递/沟通链路里所有 ``evaluate`` 用的脚本构造函数
与 ``_CHAT_INPUT_FINDER_JS`` 公共查找片段，便于独立审阅脚本本身；
业务流程编排与发送结果判定仍留在 ``boss_apply.py``。
"""

from __future__ import annotations

import json

from .boss_apply_chat_readiness import CHANGE_JOB, CHAT_FIELDS
from .boss_chat_guard import chat_scope_js
from .boss_page import _SELECTORS, _blocker_js

# Discovery and trusted clicking share the same boundary to avoid targeting a recommendation.
_ENTRY_FINDER_JS = """
  const HEADER = '.job-banner, .job-header, .job-detail-header, .job-detail-box, .job-primary';
  const STATUS = '.job-status, .job-closed, .job-offline, .job-invalid';
  const EXCLUDED = 'aside, [role=complementary], .job-side, [class*=sidebar], [class*=recommend], ' +
    '.job-detail-section, .job-sec, [data-testid="job-description"]';
  const labels = ['立即沟通', '继续沟通', '开始沟通', '投递简历', '立即申请'];
  const inMainJob = (node) => !node.closest(EXCLUDED);
  const visible = (node) => !!node.getClientRects().length &&
    getComputedStyle(node).visibility === 'visible';
  const label = (node) => (node.innerText || node.textContent ||
    node.getAttribute('aria-label') || node.getAttribute('title') || '').trim();
  const isApplyEntry = (item) => {
    if (!inMainJob(item) || !visible(item) || item.matches(':disabled, .disabled, [aria-disabled=true]')) {
      return false;
    }
    if (item.matches('.btn-online-apply') || item.hostname === 'xiaoyuan.zhipin.com') return false;
    const rect = item.getBoundingClientRect();
    return rect.width > 5 && rect.height > 5 && labels.some((word) => label(item).includes(word));
  };
  const headers = [...document.querySelectorAll(HEADER)].filter(inMainJob);
  const node = headers.flatMap((header) => [
    ...header.querySelectorAll(ENTRY),
    ...header.querySelectorAll("button, a, [role='button']")
  ]).find(isApplyEntry) ?? [...document.querySelectorAll(ENTRY)].find(isApplyEntry);
  const onlineScopes = headers.length ? headers :
    [document.querySelector('main, #main, .job-box, .job-detail') || document.body];
  const online_apply = !node && onlineScopes.some(root => root && [...root.querySelectorAll(
    '.btn-online-apply, a, button, [role=button], .btn'
  )].some(el => inMainJob(el) && !el.closest('header, #header, nav, .header, footer') &&
    visible(el) && (el.matches('.btn-online-apply') || el.hostname === 'xiaoyuan.zhipin.com' ||
      /立即网申|去网申|前往网申/.test(label(el)))));
  const closedStatus = /职位已关闭|职位已下线|停止招聘|岗位已关闭/;
  const closedLabel = /^(?:该)?(?:职位已关闭|职位已下线|停止招聘|岗位已关闭)/;
  const hasClosedText = (item, signal) => inMainJob(item) && visible(item) &&
    signal.test((item.innerText || item.textContent || '').trim());
  const scopeHasClosedLabel = (scope) => [...scope.querySelectorAll('*')].some(
    (item) => !item.childElementCount && hasClosedText(item, closedLabel)
  );
  const closed = !node && (
    [...document.querySelectorAll(STATUS)].some((item) => hasClosedText(item, closedStatus)) ||
    headers.some(scopeHasClosedLabel) ||
    (headers.length === 0 && [...document.querySelectorAll('main, #main, .job-box, .job-detail')]
      .filter(inMainJob).some(scopeHasClosedLabel))
  );
"""


def _entry_script(marker: str, *, click: bool) -> str:
    action = "node.click();" if click else ""
    return f"""(() => {{ /* {marker} */
  const ENTRY = {json.dumps(_SELECTORS["apply_entry"])};
{_blocker_js()}
{_ENTRY_FINDER_JS}
  if (node) {{ {action} }}
  return JSON.stringify({{
    ok: !!node, found: !!node, matched: node ? 1 : 0,
    label: node ? label(node) : '', url: location.href,
    title: document.title || '',
    closed, online_apply,
    captcha: shown(CAPTCHA),
    login_required: shown(LOGIN)
  }});
}})()"""


def _apply_entry_script() -> str:
    return _entry_script("rf:apply-entry", click=False)


def _click_apply_script() -> str:
    """旧的合成点击探针，仅保留用于离线对照；生产流程已改用可信鼠标事件。"""
    return _entry_script("rf:click-apply", click=True)


def _entry_rect_script() -> str:
    """定位沟通入口并返回其视口中心坐标（供可信鼠标点击）。"""
    return f"""(() => {{ /* rf:entry-rect */
  const ENTRY = {json.dumps(_SELECTORS["apply_entry"])};
{_blocker_js()}
{_ENTRY_FINDER_JS}
  let rect = null;
  if (node) {{ node.scrollIntoView({{ block: 'center' }}); rect = node.getBoundingClientRect(); }}
  const detailText = (...selectors) => selectors
    .flatMap((selector) => [...document.querySelectorAll(selector)])
    .map((el) => (el.innerText || el.textContent || '').trim()).find(Boolean) || '';
  return JSON.stringify({{
    ok: !!node, found: !!node, matched: node ? 1 : 0,
    label: node ? label(node) : '',
    x: rect ? rect.x + rect.width / 2 : 0,
    y: rect ? rect.y + rect.height / 2 : 0,
    width: rect ? rect.width : 0, height: rect ? rect.height : 0,
    url: location.href, title: document.title || '', closed, online_apply,
    detail_company: detailText('.sider-company .company-info a', '.company-info .name', '.company-info a'),
    detail_job_title: detailText('.job-banner h1', '.job-primary .name h1'),
    detail_recruiter: detailText('.job-boss-info .name').split(/\\r?\\n/, 1)[0].trim(),
    detail_job_id: location.pathname.match(/\\/job_detail\\/([A-Za-z0-9_~-]+)\\.html$/)?.[1] || '',
    captcha: shown(CAPTCHA), login_required: shown(LOGIN)
  }});
}})()"""


# 定位聊天输入框的公共 JS 片段（**填写与状态检查必须用同一份**，否则"检查说找到了、
# 填写却找不到"，两边各改一次就会漂移）。要求调用方先定义好 ``INPUT``。
#
# 三步走，**每一步都比上一步更宽松，但都守在"聊天/对话框容器内"**：
# 1. 现有的类选择器（覆盖现版与几个历史形态）；
# 2. 找**可见且未禁用**的那个（而不是第一个命中的）；
# 3. 站点把输入框的类名换掉时的兜底：在聊天 / 对话框容器里找 textarea / contenteditable。
#
# **容器兜底只认 textarea 与 contenteditable，绝不接受 `<input>`**——这一条是 2026-09-21 在
# 真实聊天页上实测撞出来的：聊天页在没有打开会话时**根本没有输入框**，而 `.chat-container`
# 里有一个「搜索30天内的联系人」的 `<input class="boss-search-input">`，它可见、未禁用、
# 尺寸也正常，于是"容器内找输入框"会**稳稳地命中搜索框**——差一步就把招呼语打进站点的搜索框。
# 消息框（textarea / contenteditable）与搜索框（input）在形态上本来就是两类，用这个区分比
# 用容器范围可靠得多。**选择器那条路仍然接受 input**（它可能是 `#chat-input` 这类明确命中的），
# 只是额外挡掉"看起来是搜索框"的——收紧兜底不能顺手把既有能力也砍掉。
#
# 这条纪律的方向始终是**"宁可不做，也不能做错"**：找不到会如实报"页面结构可能已变化"并停下，
# 而认错一次就是一条发错地方的消息。
_CHAT_INPUT_FINDER_JS = """
  const CHAT_SCOPES = ['.chat-container', '.chat-content', '.chat-box', '.dialog-wrap',
    '.dialog-container', '[class*=chat-]', '[class*=dialog]'];
  const SEARCH_WORDS = ['搜索', '查找', 'search'];
  const rectVisible = (node) => {
    if (!node) return false;
    const rect = node.getBoundingClientRect();
    return rect.width > 5 && rect.height > 5;
  };
  const looksLikeSearch = (node) => {
    const hint = (node.getAttribute('placeholder') || '') + ' ' +
      (node.getAttribute('aria-label') || '') + ' ' +
      ((node.getAttribute('class') || '') + ' ' + (node.getAttribute('type') || '')).toLowerCase();
    return SEARCH_WORDS.some((word) => hint.includes(word));
  };
  const basic = (node) => !!node && !node.disabled && !node.readOnly &&
    !looksLikeSearch(node) && rectVisible(node);
  // 选择器路径：**信我们自己的选择器**（它覆盖现版与几个历史形态，输入框可能是 input），
  // 只额外挡掉"看起来是搜索框"的，免得哪天选择器写宽了误伤。
  const usableBySelector = (node) => {
    if (!basic(node)) return false;
    if (node.isContentEditable) return true;
    const tag = (node.tagName || '').toLowerCase();
    if (tag === 'textarea') return true;
    if (tag === 'input') {
      const kind = (node.getAttribute('type') || 'text').toLowerCase();
      return kind === 'text' || kind === 'search';
    }
    return false;
  };
  // 容器兜底：**只认 textarea 与 contenteditable**。消息框不是这两者就是 input，
  // 而 input 在聊天页上十有八九是"搜索联系人"——实测就是这么撞上的。
  const usableByContainer = (node) => {
    if (!basic(node)) return false;
    const tag = (node.tagName || '').toLowerCase();
    return node.isContentEditable || tag === 'textarea';
  };
  const findChatInput = () => {
    const direct = [...document.querySelectorAll(INPUT)].find(usableBySelector);
    if (direct) return { node: direct, matched_by: 'selector' };
    for (const scope of CHAT_SCOPES) {
      for (const box of document.querySelectorAll(scope)) {
        const hit = [...box.querySelectorAll("textarea, [contenteditable='true']")]
          .find(usableByContainer);
        if (hit) return { node: hit, matched_by: 'container' };
      }
    }
    return { node: null, matched_by: '' };
  };
"""


def _greeting_state_script() -> str:
    return f"""(() => {{ /* rf:greeting-state */
  const INPUT = {json.dumps(_SELECTORS["greeting_input"])};
{_CHAT_INPUT_FINDER_JS}
{_blocker_js()}
  const hit = findChatInput();
  const node = hit.node;
  return JSON.stringify({{
    url: location.href, title: document.title || '',
    found: !!node, matched: node ? 1 : 0,
    matched_by: hit.matched_by,
    required: !!(node && (node.required || node.getAttribute('required') !== null)),
    kind: node ? (node.isContentEditable ? 'contenteditable' : node.tagName.toLowerCase()) : '',
    captcha: shown(CAPTCHA),
    login_required: shown(LOGIN)
  }});
}})()"""


_CHAT_HISTORY_JS = r"""
  const header = scope ? document.querySelector(CONVERSATION) : null;
  const conversationTitle = (header?.innerText || header?.textContent || '').trim();
  const conversationJobHref = header?.querySelector('a[href*="/job_detail/"]')?.href || '';
  let conversationJobId = '';
  let cur = header?.__vue__;
  for (let level = 0; cur && level < 4 && !conversationJobId; level++, cur = cur.$parent) {
    conversationJobId = cur.selectedFriend?.encryptJobId || cur.currentFriend?.encryptJobId || '';
  }
  conversationJobId ||= conversationJobHref.match(/\/job_detail\/([A-Za-z0-9_~-]+)\.html(?:[?#]|$)/)?.[1] || '';
  const hasMessages = !!scope && [...scope.querySelectorAll('.message-item')]
    .some((el) => el.getClientRects().length && outsideChatList(el) &&
      getComputedStyle(el).visibility !== 'hidden');
  // The editor can appear before the history or the empty-conversation prompt.
  const historyReady = (node, count) => !!(scope && node && document.readyState === 'complete' &&
    (count || hasMessages || /正在与.{1,80}沟通/.test((scope.innerText || scope.textContent || '')
      .replace(/\s+/g, ' '))) &&
    ![...scope.querySelectorAll(".loading, [aria-busy='true']")].some((el) =>
      el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden'));
"""


def _chat_state_script() -> str:
    """点击沟通入口后的页面状态：是否已到聊天页、输入框是否可用、当前会话是谁。

    ready 判据只看"可见的聊天输入框"——现版是整页跳转到 ``/web/geek/chat``，
    但保留对"页内聊天弹层"形态的兼容；``on_chat`` / ``position`` / ``name`` 仅作诊断。
    """
    return f"""(() => {{ /* rf:chat-state */
  const INPUT = {json.dumps(_SELECTORS["greeting_input"])};
{_blocker_js()}
  const url = location.href;
  const onChat = /\\/web\\/geek\\/chat/.test(url);
{chat_scope_js()}
  const scope = onChat ? chatScope() : null;
{_CHAT_HISTORY_JS}
  const visible = (node) => {{
    if (!node || node.disabled) return false;
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return rect.width > 5 && rect.height > 5 &&
      style.display !== 'none' && style.visibility !== 'hidden' && style.visibility !== 'collapse' &&
      node.checkVisibility?.({{ opacityProperty: true, visibilityProperty: true }}) !== false;
  }};
  const node = [...document.querySelectorAll(INPUT)].find((el) => visible(el) && !el.readOnly);
  const inputFound = !!node && (!onChat || !!scope);
  const mine = [...(scope || document).querySelectorAll({json.dumps(_SELECTORS["my_message"])})]
    .filter((node) => node.getClientRects().length &&
      getComputedStyle(node).visibility !== 'hidden' && outsideChatList(node));
  const startchatDialog = [...document.querySelectorAll('.startchat-dialog, .dialog-container')]
    .find((el) => visible(el) &&
      (el.classList.contains('startchat-dialog') || !!el.querySelector('textarea, .send-message')));
  const text = (sel) => {{
    const hit = document.querySelector(sel);
    return hit ? (hit.innerText || '').trim() : '';
  }};
  // 遮罩或其他弹窗可能排在真实提示之前，采集所有可见容器的正文。
  const dialogs = [...document.querySelectorAll(
      '.dialog-wrap, .dialog-container, .boss-popup__wrapper, .boss-layer__wrapper, ' +
      '[role=dialog], .modal-mask, [class*=modal], [class*=dialog]'
    )].filter(visible).map((n) => (n.innerText || '').trim()).filter(Boolean);
  return JSON.stringify({{
{CHAT_FIELDS}
{CHANGE_JOB}
    input_remaining: (node?.value || node?.textContent || '').trim(),
    url, title: document.title || '',
    on_chat: onChat,
    mode: onChat && !!node ? 'chat_page' : (startchatDialog && !!node ? 'startchat_dialog' : ''),
    my_message_count: mine.length,
    history_ready: historyReady(node, mine.length),
    conversation_title: conversationTitle, conversation_job_href: conversationJobHref,
    conversation_job_id: conversationJobId,
    found: inputFound, input_found: inputFound, matched: inputFound ? 1 : 0,
    kind: node ? (node.isContentEditable ? 'contenteditable' : node.tagName.toLowerCase()) : '',
    position: text('.position-name, .chat-position-content .position-name').slice(0, 60),
    name: text('.name-text, .chat-person .name, .geek-chat-name').slice(0, 30),
    dialog: (dialogs[0] || '').slice(0, 120),
    dialogs,
    captcha: shown(CAPTCHA),
    login_required: shown(LOGIN),
    ready_state: document.readyState || '',
    visibility: document.visibilityState || '',
    focused: document.hasFocus()
  }});
}})()"""


def _fill_greeting_script(greeting: str) -> str:
    return f"""(() => {{ /* rf:fill-greeting */
  const INPUT = {json.dumps(_SELECTORS["greeting_input"])};
  const TEXT = {json.dumps(greeting)};
{_CHAT_INPUT_FINDER_JS}
  const hit = findChatInput();
  const node = hit.node;
  if (!node) return JSON.stringify({{ ok: false, matched: 0, matched_by: '',
    url: location.href, title: document.title }});
  node.focus();
  if (node.isContentEditable) {{
    node.textContent = TEXT;
  }} else {{
    const owner = node.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype :
      HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(owner, 'value');
    if (setter && setter.set) setter.set.call(node, TEXT); else node.value = TEXT;
  }}
  try {{
    node.dispatchEvent(new InputEvent('input', {{
      bubbles: true, inputType: 'insertText', data: TEXT
    }}));
  }} catch (error) {{
    node.dispatchEvent(new Event('input', {{ bubbles: true }}));
  }}
  node.dispatchEvent(new Event('change', {{ bubbles: true }}));
  const value = node.isContentEditable ? node.textContent : node.value;
  return JSON.stringify({{ ok: value === TEXT, matched: 1, value,
    matched_by: hit.matched_by,
    url: location.href, title: document.title }});
}})()"""


def _send_rect_script() -> str:
    """定位聊天页发送按钮并返回坐标；空内容时按钮带 ``disabled`` class，一并上报。"""
    return f"""(() => {{ /* rf:send-rect */
  const SEND = {json.dumps(_SELECTORS["greeting_send"])};
{_blocker_js()}
  const visible = (node) => {{
    if (!node) return false;
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return rect.width > 5 && rect.height > 5 &&
      style.display !== 'none' && style.visibility !== 'hidden';
  }};
  const label = (node) => ((node.innerText || node.textContent ||
    node.getAttribute('aria-label') || node.getAttribute('title') || '')).trim();
  const candidates = [...new Set([
    ...document.querySelectorAll(SEND),
    ...document.querySelectorAll("button, [role='button']")
  ])];
  const sendWords = ['发送', '发出', '发送消息'];
  const isSend = (node) => !node.disabled &&
    !node.classList.contains('disabled') &&
    sendWords.some((word) => label(node).includes(word));
  const node = candidates.find((item) => visible(item) && isSend(item));
  const anySend = candidates.find((item) => visible(item) &&
    sendWords.some((word) => label(item).includes(word)));
  let rect = null;
  if (node) {{ node.scrollIntoView({{ block: 'center' }}); rect = node.getBoundingClientRect(); }}
  return JSON.stringify({{
    ok: !!node, found: !!node,
    matched: candidates.filter((n) => visible(n) &&
      sendWords.some((w) => label(n).includes(w))).length,
    disabled: !!anySend && !node,
    label: node ? label(node) : (anySend ? label(anySend) : ''),
    x: rect ? rect.x + rect.width / 2 : 0,
    y: rect ? rect.y + rect.height / 2 : 0,
    width: rect ? rect.width : 0, height: rect ? rect.height : 0,
    url: location.href, title: document.title || '',
    captcha: shown(CAPTCHA), login_required: shown(LOGIN)
  }});
}})()"""


def _click_send_script() -> str:
    """旧的合成点击探针，仅保留用于离线对照；生产流程已改用可信鼠标事件。"""
    return f"""(() => {{ /* rf:click-send */
  const SEND = {json.dumps(_SELECTORS["greeting_send"])};
  const scope = document.querySelector(
    '.dialog-container, .chat-container, .conversation-container, [class*=chat]'
  ) || document;
  const candidates = [...new Set([
    ...scope.querySelectorAll(SEND),
    ...scope.querySelectorAll("button, [role='button']")
  ])];
  const label = (node) => ((node.innerText || node.textContent ||
    node.getAttribute('aria-label') || node.getAttribute('title') || '')).trim();
  const node = candidates.find((item) => item.getClientRects().length &&
    !item.disabled && ['发送', '发出', '发送消息'].some((word) => label(item).includes(word)));
  if (node) node.click();
  return JSON.stringify({{
    ok: !!node, matched: node ? 1 : 0, label: node ? label(node) : '',
    url: location.href, title: document.title || ''
  }});
}})()"""


def _click_script(selector: str, marker: str) -> str:
    return f"""(() => {{ /* {marker} */
  const node = document.querySelector({json.dumps(selector)});
  if (!node) return JSON.stringify({{ ok: false, matched: 0 }});
  node.click();
  return JSON.stringify({{ ok: true, matched: 1 }});
}})()"""


def _submit_state_script(greeting: str = "", *, mode: str = "auto", before_count: int = 0) -> str:
    marker = "rf:chat-history" if mode == "chat_history" else "rf:submit-state"
    return f"""(() => {{ /* {marker} */
{_blocker_js()}
  const TEXT = {json.dumps(greeting.strip())};
  const MINE = {json.dumps(_SELECTORS["my_message"])};
  const INPUT = {json.dumps(_SELECTORS["greeting_input"])};
  const MODE = {json.dumps(mode)};
  const BEFORE_COUNT = {json.dumps(before_count)};
{_CHAT_INPUT_FINDER_JS}
{chat_scope_js()}
  const onChat = /\\/web\\/geek\\/chat/.test(location.href);
  const effectiveMode = MODE === 'auto' ? (onChat ? 'chat_page' : 'startchat_dialog') : MODE;
  const norm = (raw) => raw.replace(/\\s+/g, ' ').trim();
  const target = norm(TEXT);
  const textOf = (el) => el.innerText || el.textContent || '';
  const visible = (el) => !!el.getClientRects().length &&
    getComputedStyle(el).visibility !== 'hidden';
  const scope = onChat ? chatScope() : null;
{_CHAT_HISTORY_JS}
  const dialogMode = effectiveMode === 'startchat_dialog';
  const liveSend = effectiveMode === 'chat_page';
  const visibleDialog = dialogMode && [...document.querySelectorAll('.startchat-dialog, .dialog-container')]
    .find((el) => visible(el) &&
      (el.classList.contains('startchat-dialog') || !!el.querySelector('textarea, .send-message')));
  const messageScope = dialogMode ? visibleDialog : scope;
  const outgoing = [...(messageScope ? messageScope.querySelectorAll(MINE) : [])]
    .filter((node) => visible(node) && outsideChatList(node));
  const eligible = liveSend ? outgoing.slice(BEFORE_COUNT) : outgoing;
  const matchesBubble = (node) => {{
    const body = node.querySelector('.text-content, .message-text') ||
      node.querySelector('.message-content .text, .message-content') || node;
    const raw = textOf(body);
    if (!target || norm(raw) === target) return !!target;
    const metadata = /^(已读|未读|送达|已送达|发送失败|\\d{{1,2}}:\\d{{2}})$/;
    return norm(raw.split('\\n').filter((line) => !metadata.test(line.trim())).join(' ')) === target;
  }};
  const matching = eligible.filter(matchesBubble);
  const failSelector = ".status-error, .status-fail, .icon-fail, .message-fail, [data-status='failed']";
  const sendingSelector = ".status-loading, .status-sending, .icon-sending, [data-status='sending']";
  const deliveredSelector = ".status-delivery, .status-read, [data-status='delivered'], [data-status='read']";
  const hasStatus = (node, selector) =>
    node.matches(selector) || !!node.querySelector(selector);
  const statusText = (node) => norm(textOf(node)).replace(target, '').trim();
  const isFailed = (node) => hasStatus(node, failSelector) ||
    node.__vue__?.message?.status === 4 || statusText(node).includes('发送失败');
  const isDelivered = (node) => {{
    const status = node.__vue__?.message?.status;
    if (isFailed(node) || status === 0 || hasStatus(node, sendingSelector)) return false;
    const deliveredText = /(?:^|\\s)(已读|未读|送达|已送达)(?:\\s|$)/;
    return status === 1 || status === 2 || hasStatus(node, deliveredSelector) ||
      [...node.querySelectorAll('.message-status')].some((el) => deliveredText.test(norm(textOf(el)))) ||
      deliveredText.test(statusText(node));
  }};
  const failedBubble = matching.some(isFailed);
  const sentMessage = matching.some(isDelivered);
  const notices = [...document.querySelectorAll(
    ".toast, .el-message, .ant-message, .message-tip, .error-tip, [role='alert'], [class*='toast']"
  )].filter(visible).map((node) => norm(textOf(node)));
  const sendError = failedBubble ? '本人消息显示发送失败' : (notices.find((text) =>
    /发送失败|频繁|上限|无法发送|发送.{{0,8}}受限|请稍后再试/.test(text)) || '');
  const node = onChat ? findChatInput().node : null;
  const inputRemaining = node
    ? ((node.isContentEditable ? node.textContent : node.value) || '').trim() : '';
  const dialogClosed = MODE === 'startchat_dialog' && !visibleDialog;
  return JSON.stringify({{
{CHAT_FIELDS}
    matching_count: matching.length,
    matching_statuses: matching.map(el => ({{status: el.__vue__?.message?.status ?? null,
      loading: hasStatus(el, sendingSelector), failed: isFailed(el)}})),
    dialog: [...document.querySelectorAll('.dialog-wrapV2, .dialog-wrap, .dialog-container, [role=dialog]')]
      .filter(visible).map(el => textOf(el)).join(' ').slice(0, 160),
    url: location.href, title: document.title || '',
    captcha: shown(CAPTCHA),
    login_required: shown(LOGIN),
    sent_message: sentMessage,
    success: !sendError && sentMessage,
    send_error: sendError, on_chat: onChat, history_ready: historyReady(node, outgoing.length),
    conversation_title: conversationTitle, conversation_job_href: conversationJobHref,
    conversation_job_id: conversationJobId,
    has_messages: hasMessages,
    my_message_count: outgoing.length,
    matched: outgoing.length,
    mode: effectiveMode, dialog_closed: dialogClosed,
    input_remaining: inputRemaining, before_count: BEFORE_COUNT
  }});
}})()"""
