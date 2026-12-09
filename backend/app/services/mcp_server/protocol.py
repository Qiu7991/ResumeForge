# SPDX-License-Identifier: Apache-2.0
import logging
from typing import Any

from sqlalchemy.orm import Session

from ...config import get_settings
from ...database import SessionLocal
from ...runtime import dataset_scope
from .registry import TOOLS, call_tool
from .settings import is_enabled

PROTOCOL_VERSION = "2025-03-26"
logger = logging.getLogger(__name__)


def request_id(value: Any) -> str | int | None:
    if isinstance(value, str) or type(value) is int:
        return value
    return None


def error(code: int, message: str, rpc_id: str | int | None = None) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": rpc_id, "error": {"code": code, "message": message}}


def _dispatch(
    db: Session, body: Any, server_version: str, *, in_batch: bool = False
) -> dict[str, Any] | None:
    if not isinstance(body, dict):
        return error(-32600, "无效的 JSON-RPC 请求。")
    rpc_id = request_id(body.get("id"))
    method = body.get("method")
    if body.get("jsonrpc") != "2.0" or not isinstance(method, str) or not method:
        return error(-32600, "无效的 JSON-RPC 请求。", rpc_id)
    if "id" not in body:
        return None  # Notifications never invoke request handlers or get a response.
    if rpc_id is None:
        return error(-32600, "请求 ID 必须是字符串或整数。")
    params = body.get("params", {})
    if not isinstance(params, dict):
        return error(-32602, "参数必须为 JSON 对象。", rpc_id)
    if method == "initialize":
        if in_batch:
            return error(-32600, "initialize 必须单独发送。", rpc_id)
        if not isinstance(params.get("protocolVersion"), str):
            return error(-32602, "initialize 需要 protocolVersion。", rpc_id)
        result = {
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": {"name": "jobforge", "version": server_version},
        }
    elif method == "ping":
        result = {}
    elif method == "tools/list":
        result = {"tools": [tool.definition(name) for name, tool in TOOLS.items()]}
    elif method == "tools/call":
        name = params.get("name")
        tool = TOOLS.get(name) if isinstance(name, str) else None
        arguments = params.get("arguments", {})
        if tool is None or not isinstance(arguments, dict):
            return error(-32602, "未知工具，或 arguments 不是 JSON 对象。", rpc_id)
        try:
            result = call_tool(db, tool, arguments)
        except Exception as exc:  # noqa: BLE001 - never return DB errors or user data in diagnostics
            logger.error("Local MCP tool failed: %s (%s)", name, type(exc).__name__)
            db.rollback()
            return error(-32603, "无法读取工具所需的数据。", rpc_id)
    else:
        return error(-32601, "不支持的 MCP 方法。", rpc_id)
    return {"jsonrpc": "2.0", "id": rpc_id, "result": result}


def dispatch(db: Session, body: Any, server_version: str) -> Any:
    if isinstance(body, list):
        if not body:
            return error(-32600, "请求批次不能为空。")
        replies = [_dispatch(db, item, server_version, in_batch=True) for item in body]
        return [reply for reply in replies if reply is not None] or None
    return _dispatch(db, body, server_version)


def dispatch_request(body: Any, *, parse_error: bool = False) -> tuple[int, Any]:
    rpc_id = request_id(body.get("id")) if isinstance(body, dict) else None
    try:
        # /mcp is outside /api, so lease the active dataset before opening the session.
        with dataset_scope.acquire_lease("local-mcp-server"), SessionLocal() as db:
            if not is_enabled(db):
                return 403, error(-32000, "请先在求职通设置中启用对外 MCP 服务。", rpc_id)
            if parse_error:
                return 400, error(-32700, "请求正文不是有效 JSON。")
            reply = dispatch(db, body, get_settings().app_version)
    except dataset_scope.DatasetScopeError:
        return 409, error(-32000, "数据集正在切换，请稍后重试。", rpc_id)
    return (202, None) if reply is None else (200, reply)
