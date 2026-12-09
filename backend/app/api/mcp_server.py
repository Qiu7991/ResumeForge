# SPDX-License-Identifier: Apache-2.0
"""Loopback-only Streamable HTTP and its local settings API."""

import json
import sys
from typing import Any
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, StrictBool
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from ..config import BACKEND_DIR
from ..database import get_db
from ..middleware.loopback_origin import is_non_cross_site_request
from ..services.mcp_server.protocol import dispatch_request, error
from ..services.mcp_server.registry import TOOLS
from ..services.mcp_server.settings import is_enabled, save_enabled

router = APIRouter(tags=["local-mcp-server"])
_LOOPBACK_PEERS = {"127.0.0.1", "::1", "testclient"}
_LOOPBACK_HOSTS = {"127.0.0.1", "::1", "localhost"}
_NO_STORE = {"Cache-Control": "no-store"}
_MAX_BODY_BYTES = 256 * 1024


class McpSettings(BaseModel):
    enabled: StrictBool


def _is_local(request: Request) -> bool:
    if request.client is None or request.client.host not in _LOOPBACK_PEERS:
        return False
    if not is_non_cross_site_request(request):
        return False
    try:
        host = urlsplit("//" + request.headers.get("host", ""))
        origin = request.headers.get("origin")
        if origin is not None:
            source = urlsplit(origin)
            if (
                source.scheme not in {"http", "https"}
                or source.path
                or source.query
                or source.fragment
                or source.username is not None
                or source.port == 0
            ):
                return False
        allowed = (
            _LOOPBACK_HOSTS | {"testserver"}
            if request.client.host == "testclient"
            else _LOOPBACK_HOSTS
        )
        return bool(
            host.hostname in allowed
            and host.username is None
            and not (host.path or host.query or host.fragment)
            and host.port != 0
        )
    except ValueError:
        return False


def _rpc_reply(body: Any, status: int = 200) -> Response:
    return JSONResponse(body, status_code=status, headers=_NO_STORE)


def _invalid_constant(_value: str) -> None:
    raise ValueError("Non-finite JSON constant")


@router.post("/mcp", include_in_schema=False)
async def mcp_post(request: Request) -> Response:
    if not _is_local(request):
        return _rpc_reply(error(-32000, "本机 MCP 服务仅接受回环访问。"), 403)
    if (
        request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
        != "application/json"
    ):
        return _rpc_reply(error(-32600, "请求需要 application/json。"), 415)
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > _MAX_BODY_BYTES:
            return _rpc_reply(error(-32600, "请求正文过大。"), 413)
        raw.extend(chunk)
    try:
        body = json.loads(raw, parse_constant=_invalid_constant)
    except (ValueError, RecursionError):
        status, reply = await run_in_threadpool(dispatch_request, None, parse_error=True)
    else:
        status, reply = await run_in_threadpool(dispatch_request, body)
    if reply is None:
        return Response(status_code=status, headers=_NO_STORE)
    return _rpc_reply(reply, status)


@router.get("/mcp", include_in_schema=False)
def mcp_get(request: Request) -> Response:
    if not _is_local(request):
        return _rpc_reply(error(-32000, "本机 MCP 服务仅接受回环访问。"), 403)
    return Response(status_code=405, headers={**_NO_STORE, "Allow": "POST, DELETE"})


@router.delete("/mcp", include_in_schema=False)
def mcp_delete(request: Request) -> Response:
    if not _is_local(request):
        return _rpc_reply(error(-32000, "本机 MCP 服务仅接受回环访问。"), 403)
    return Response(status_code=204, headers=_NO_STORE)


def _require_local(request: Request) -> None:
    if not _is_local(request):
        raise HTTPException(403, "本机 MCP 服务仅接受回环访问。")


@router.get("/api/mcp-server/status")
def mcp_status(
    request: Request, response: Response, db: Session = Depends(get_db)
) -> dict[str, Any]:
    _require_local(request)
    response.headers.update(_NO_STORE)
    endpoint = str(request.url.replace(path="/mcp", query=""))
    script = BACKEND_DIR.parent / "scripts" / "jobforge_mcp_stdio.py"
    return {
        "enabled": is_enabled(db),
        "endpoint_url": endpoint,
        "tools": list(TOOLS),
        "tool_count": len(TOOLS),
        "stdio": {"command": sys.executable, "args": [str(script), "--url", endpoint]},
    }


@router.put("/api/mcp-server/settings", response_model=McpSettings)
def mcp_settings(
    request: Request, response: Response, payload: McpSettings, db: Session = Depends(get_db)
) -> McpSettings:
    _require_local(request)
    save_enabled(db, payload.enabled)
    response.headers.update(_NO_STORE)
    return payload
