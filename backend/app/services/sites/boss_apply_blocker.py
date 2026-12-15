# SPDX-License-Identifier: Apache-2.0
"""BOSS 在打开沟通窗口时给出的岗位门槛拦截。"""

import re
from typing import Any

from ...models.apply import FAILURE_REQUIREMENT_MISMATCH
from .base import SiteFailure
from .boss_page import detect_blocker

_MISMATCH_TEXT = re.compile(
    "工作经历不匹配|工作经验不匹配|学历不匹配|年龄不匹配|性别不匹配|"
    "与该岗位要求不匹配|不符合该岗位要求|简历与该岗位不匹配"
)


def requirement_mismatch_failure(state: dict[str, Any]) -> SiteFailure | None:
    if state.get("input_found") or state.get("on_chat") or detect_blocker(state):
        return None
    dialogs = state.get("dialogs")
    if not isinstance(dialogs, list):
        return None
    for text in dialogs:
        if not isinstance(text, str):
            continue
        text = " ".join(text.split())
        match = _MISMATCH_TEXT.search(text)
        if match:
            start = max(0, match.start() - 24)
            excerpt = text[start : start + 160]
            return SiteFailure(
                FAILURE_REQUIREMENT_MISMATCH,
                f"BOSS 在点击「立即沟通」后拦截了沟通，弹窗提示「{excerpt}」。"
                "可前往 BOSS 个人中心核对在线简历的工作经历或身份，也可直接跳过该岗位。",
                url=state.get("url") or "",
                title=state.get("title") or "",
            )
    return None
