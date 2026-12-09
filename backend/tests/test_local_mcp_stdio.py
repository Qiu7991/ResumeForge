# SPDX-License-Identifier: Apache-2.0
import json
import subprocess
import sys
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from typing import Any

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "jobforge_mcp_stdio.py"


@pytest.fixture
def local_http() -> Iterator[tuple[str, list[dict[str, Any]]]]:
    seen: list[dict[str, Any]] = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            assert self.path == "/mcp"
            assert self.headers["Accept"] == "application/json, text/event-stream"
            request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            seen.append(request)
            if "id" not in request:
                self.send_response(202)
                self.end_headers()
                return
            body = {"jsonrpc": "2.0", "id": request["id"], "result": {"method": request["method"]}}
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(body).encode())

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/mcp", seen
        finally:
            server.shutdown()
            thread.join(timeout=5)


def test_stdio_relay_prefers_cli_and_preserves_line_framing(local_http, monkeypatch):
    url, seen = local_http
    monkeypatch.setenv("JOBFORGE_MCP_URL", "http://example.invalid/mcp")
    monkeypatch.setenv("HTTP_PROXY", "http://example.invalid")
    messages = [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize"},
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        {"jsonrpc": "2.0", "id": "工作", "method": "tools/list"},
    ]
    payload = "\n".join(json.dumps(message) for message in messages) + "\n{\n"
    proc = subprocess.run(
        [sys.executable, str(SCRIPT), "--url", url],
        input=payload,
        text=True,
        encoding="utf-8",
        capture_output=True,
        timeout=10,
        check=True,
    )
    responses = [json.loads(line) for line in proc.stdout.splitlines()]
    assert seen == messages
    assert [item["id"] for item in responses] == [1, "工作", None]
    assert responses[2]["error"]["code"] == -32700
    assert proc.stderr == ""


def test_stdio_environment_and_loopback_only(local_http, monkeypatch):
    url, seen = local_http
    monkeypatch.setenv("JOBFORGE_MCP_URL", url)
    proc = subprocess.run(
        [sys.executable, str(SCRIPT)],
        input='{"jsonrpc":"2.0","method":"ping","id":1}\n',
        text=True,
        capture_output=True,
        timeout=10,
        check=True,
    )
    assert json.loads(proc.stdout)["result"]["method"] == "ping"
    assert len(seen) == 1
    rejected = subprocess.run(
        [sys.executable, str(SCRIPT), "--url", "http://example.invalid/mcp"],
        text=True,
        capture_output=True,
        timeout=10,
        check=False,
    )
    assert rejected.returncode == 2 and not rejected.stdout
