# SPDX-License-Identifier: Apache-2.0
"""Final credential filter for the explicitly selected tool data."""

import re
from typing import Any

from ...runtime.log_redact import MASK, redact_sensitive_text

_SECRET_FIELD = re.compile(
    r"(?ix)(?:api[\W_]*key|access[\W_]*key|(?:access|refresh|auth|session|security)[\W_]*token|"
    r"private[\W_]*key|client[\W_]*secret|password|passwd|credential|cookie|authorization|"
    r"session[\W_]*id|密钥|口令|密码|凭据|令牌)"
)
_PRIVATE_FIELDS = {"token", "secret", "photo", "photos", "photo_data", "photo_ref"}
_SECRET_LINE = re.compile(
    r"(?im)^([^\S\r\n]*(?:set-cookie|cookie|密钥|密码|口令|凭据|令牌|授权码|"
    r"(?:imap|smtp)[ _-]+(?:password|密码|授权码)|"
    r"(?:oauth(?:2)?[ _-]+)?(?:(?:access|refresh)[ _-]+)?token|"
    r"(?:authorization|auth|app)[ _-]+code)[^\S\r\n]*[:：=])[^\r\n]+"
)
_PRIVATE_KEY = re.compile(
    r"-----BEGIN [^-\r\n]*PRIVATE KEY-----.*?-----END [^-\r\n]*PRIVATE KEY-----", re.S
)
_URL_CREDENTIALS = re.compile(r"(https?://)[^\s/@]+:[^\s/@]+@", re.I)
_INLINE_DATA = re.compile(r"data:[^\s,]+;base64,[A-Za-z0-9+/=]+", re.I)


def is_sensitive_field(name: str) -> bool:
    return name.strip().lower() in _PRIVATE_FIELDS or bool(_SECRET_FIELD.search(name))


def sanitize(value: Any) -> Any:
    if isinstance(value, dict):
        # Form-like objects can encode credential fields as {label/name/key, value}.
        if any(
            isinstance(label, str) and is_sensitive_field(label)
            for label in (value.get("label"), value.get("name"), value.get("key"))
        ):
            return {}
        return {
            key: sanitize(item)
            for key, item in value.items()
            if not isinstance(key, str) or not is_sensitive_field(key)
        }
    if isinstance(value, list):
        return [sanitize(item) for item in value]
    if isinstance(value, str):
        text = _PRIVATE_KEY.sub(MASK, value)
        text = _INLINE_DATA.sub(MASK, text)
        text = _SECRET_LINE.sub(r"\1 " + MASK, text)
        text = _URL_CREDENTIALS.sub(r"\1", text)
        return redact_sensitive_text(text)
    return value
