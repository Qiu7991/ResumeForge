# SPDX-License-Identifier: Apache-2.0
import ssl

import httpx
import pytest
from app.services import net_proxy as net
from app.services import net_tls

PROXY = net.ProxyInfo(url="http://127.0.0.1:7890", source=net.SOURCE_SYSTEM)


@pytest.fixture(autouse=True)
def clear_tls_record(monkeypatch):
    monkeypatch.setattr(net_tls, "_LAST_TLS", None)


@pytest.mark.parametrize("proxy", [None, PROXY])
@pytest.mark.parametrize("error", [ssl.SSLEOFError, ssl.SSLZeroReturnError, ssl.SSLError])
def test_tls_disconnect(proxy, error):
    exc = httpx.ConnectError("disconnected")
    exc.__cause__ = error("UNEXPECTED_EOF_WHILE_READING")
    kind, message, _ = net.classify_and_message(exc, proxy=proxy)
    assert kind == net.NET_PATH_CONNECT
    assert "证书" not in message and "中间人" not in message
    assert net.last_tls_failure() is None


@pytest.mark.parametrize(
    "cause",
    [
        ssl.SSLCertVerificationError("invalid"),
        ssl.SSLError("self-signed certificate"),
        ssl.SSLError("unknown ca"),
        RuntimeError("certificate_verify_failed"),
    ],
)
def test_certificate_failure(cause):
    exc = httpx.ConnectError("handshake")
    exc.__cause__ = cause
    assert net.classify_and_message(exc, proxy=PROXY)[0] == net.NET_PATH_TLS
    assert net.last_tls_failure() is not None


def test_tls_handshake_timeout_is_not_replayed():
    exc = httpx.ConnectTimeout("handshake timeout")
    exc.__cause__ = ssl.SSLError("handshake interrupted")
    assert net.classify_network_error(exc, PROXY) == net.NET_PATH_TIMEOUT


def test_proxy_refused():
    exc = httpx.ConnectError("All connection attempts failed")
    assert net.classify_network_error(exc, PROXY) == net.NET_PATH_PROXY_REFUSED
