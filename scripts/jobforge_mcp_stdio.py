# SPDX-License-Identifier: Apache-2.0
"""Forward newline-delimited MCP messages to the local JobForge HTTP endpoint."""

import argparse
import http.client
import json
import os
import sys
from typing import Any
from urllib.parse import SplitResult, urlsplit

DEFAULT_URL = "http://127.0.0.1:8013/mcp"


def parse_url(value: str) -> SplitResult:
    try:
        url = urlsplit(value)
        if (
            url.scheme in {"http", "https"}
            and url.hostname in {"127.0.0.1", "::1", "localhost"}
            and url.username is None
            and not url.fragment
            and url.port != 0
        ):
            return url
    except ValueError:
        pass
    raise argparse.ArgumentTypeError("use an HTTP(S) URL on 127.0.0.1, ::1 or localhost")


def _forward(url: SplitResult, message: Any) -> Any:
    connector = http.client.HTTPSConnection if url.scheme == "https" else http.client.HTTPConnection
    # Explicit socket connection avoids environment proxies and does not follow redirects.
    host = "127.0.0.1" if url.hostname == "localhost" else url.hostname
    if host is None:
        raise ValueError("Missing loopback host")
    connection = connector(host, url.port, timeout=30)
    try:
        path = url.path or "/"
        if url.query:
            path += "?" + url.query
        connection.request(
            "POST",
            path,
            body=json.dumps(message).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json, text/event-stream",
            },
        )
        response = connection.getresponse()
        payload = response.read()
        if response.status in {202, 204} and not payload:
            return None
        if response.getheader("Content-Type", "").split(";", 1)[0] == "application/json":
            result = json.loads(payload)
            if isinstance(result, list) or (
                isinstance(result, dict) and result.get("jsonrpc") == "2.0"
            ):
                return result
        raise ValueError(f"Unexpected HTTP response ({response.status})")
    finally:
        connection.close()


def _report_error(message: Any) -> Any:
    if isinstance(message, list):
        return [reply for item in message if (reply := _report_error(item)) is not None] or None
    if not isinstance(message, dict) or "id" not in message:
        return None
    return {
        "jsonrpc": "2.0",
        "id": message["id"],
        "error": {"code": -32000, "message": "无法连接本机求职通 MCP 服务，请检查服务状态和地址。"},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--url", type=parse_url, default=os.environ.get("JOBFORGE_MCP_URL", DEFAULT_URL)
    )
    args = parser.parse_args()
    for line in sys.stdin.buffer:
        if not line.strip():
            continue
        try:
            message = json.loads(line)
        except (ValueError, RecursionError):
            print(
                json.dumps(
                    {
                        "jsonrpc": "2.0",
                        "id": None,
                        "error": {"code": -32700, "message": "Invalid JSON"},
                    }
                ),
                flush=True,
            )
            continue
        try:
            result = _forward(args.url, message)
        except (OSError, http.client.HTTPException, ValueError, RecursionError):
            print("JobForge MCP: local HTTP request failed.", file=sys.stderr, flush=True)
            result = _report_error(message)
        if result is not None:
            print(json.dumps(result, ensure_ascii=True), flush=True)


if __name__ == "__main__":
    main()
