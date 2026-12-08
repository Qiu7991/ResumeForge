# SPDX-License-Identifier: Apache-2.0
"""Omit embedded resume photos only from data shown to or by the assistant."""

from __future__ import annotations

import re
from typing import Any

# The serialized history may end inside the base64 data, before the JSON quote.
_IMAGE_DATA = re.compile(
    r"data:image/[a-z0-9.+_-]+;base64,[a-z0-9+/=_-]*", re.IGNORECASE | re.ASCII
)
_PHOTO_OMITTED = "照片已省略"


def omit_photo_data(text: str) -> str:
    return _IMAGE_DATA.sub(_PHOTO_OMITTED, text)


def resume_content_without_photo(content: dict[str, Any]) -> dict[str, Any]:
    """Copy the resume JSON while omitting image data from legacy and current fields."""

    def project(value: Any) -> Any:
        if isinstance(value, str):
            return omit_photo_data(value)
        if isinstance(value, dict):
            return {key: project(item) for key, item in value.items()}
        if isinstance(value, list):
            return [project(item) for item in value]
        return value

    # Legacy resumes always kept the dedicated photo field out of the context,
    # including old records with an invalid or incomplete image URL.
    projected = {key: project(value) for key, value in content.items() if key != "photo"}
    if content.get("photo"):
        projected["photo"] = _PHOTO_OMITTED
    return projected


def _strip_photo_from_content(content: dict) -> dict:
    """去掉简历里的照片，避免把几百 KB 的 base64 塞进模型上下文。

    **v2 结构（2026-11-08 修复）**：旧实现只 ``content.pop("photo")``——那是 v1 的扁平
    字段。2.0 的文档把照片放在 ``header.items[].value``（``key="photo"``、
    ``value="data:image/jpeg;base64,..."``）。实测一份简历 header 400,859 字节、
    其中照片 399,975 字节，即 97% 的体积都是它。

    这个体积有两个后果：
    1. 正文预算（4500 字节）永远不可能满足，裁剪逻辑把 skills/projects/education
       全摘了还是 403KB —— 用户要"改写项目经历"，而项目刚好被摘掉；
    2. 整份请求体远超 provider 限制，直接报错，界面表现为助手连试几轮工具后失败。

    只摘照片的值（置空），保留 item 本身：模型仍知道"这份简历有照片位"，
    路径 ``header.photo`` 依然能解析。
    """
    result = dict(content)
    # v1：顶层扁平字段。
    result.pop("photo", None)
    # v2：header.items 里的 photo item。
    header = result.get("header")
    if isinstance(header, dict):
        items = header.get("items")
        if isinstance(items, list):
            cleaned: list[Any] = []
            changed = False
            for item in items:
                if isinstance(item, dict) and item.get("key") == "photo":
                    value = item.get("value")
                    if isinstance(value, str) and value.startswith("data:"):
                        cleaned.append({**item, "value": ""})
                        changed = True
                        continue
                cleaned.append(item)
            if changed:
                result["header"] = {**header, "items": cleaned}
    return result
