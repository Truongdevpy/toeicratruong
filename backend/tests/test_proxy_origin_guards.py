import io
import socket

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from PIL import Image

from routers import media_proxy


def test_image_connection_uses_validated_address_and_keeps_tls_hostname(monkeypatch):
    host = "img.youtube.com"
    address = ("8.8.8.8", 443)
    calls = []

    def resolve(name, port, *, type):
        calls.append(("dns", name))
        return [(socket.AF_INET, type, socket.IPPROTO_TCP, "", address)]

    class ConnectedSocket:
        def settimeout(self, timeout):
            pass

        def connect(self, target):
            calls.append(("socket", target))

    class Response(io.BytesIO):
        status = 200

    class TLSConnection:
        def __init__(self, hostname, *, timeout):
            calls.append(("tls", hostname))
            self.timeout = timeout

        def request(self, method, target, *, headers):
            calls.append((method, target))
            self._create_connection((host, 443), self.timeout, None)

        def getresponse(self):
            return Response(b"image")

        def close(self):
            pass

    monkeypatch.setattr(media_proxy.socket, "getaddrinfo", resolve)
    monkeypatch.setattr(media_proxy.socket, "socket", lambda *_args: ConnectedSocket())
    monkeypatch.setattr(media_proxy.http.client, "HTTPSConnection", TLSConnection)
    assert media_proxy._fetch_safe_remote_bytes(f"https://{host}/image.png?v=1", {}) == b"image"
    assert calls == [("dns", host), ("tls", host), ("GET", "/image.png?v=1"), ("socket", address)]
    with pytest.raises(HTTPException) as error:
        media_proxy._resolve_image_host("https://example.com/image.png")
    assert error.value.status_code == 400
    assert len(calls) == 4


def test_full_disk_cache_still_serves_image_without_writing(monkeypatch, tmp_path):
    image = io.BytesIO()
    Image.new("RGB", (64, 64)).save(image, format="PNG")
    monkeypatch.setattr(media_proxy, "_fetch_safe_remote_bytes", lambda *_args: image.getvalue())
    monkeypatch.setattr(media_proxy, "IMAGE_CACHE_DIR", tmp_path)
    monkeypatch.setattr(media_proxy, "CACHE_MAP_FILE", tmp_path / "map.json")
    monkeypatch.setattr(media_proxy, "MAX_DISK_CACHE_BYTES", 1)
    app = FastAPI()
    app.include_router(media_proxy.router)
    result = TestClient(app).get("/api/media/proxy", params={"url": "https://img.youtube.com/sample.png"})
    assert result.status_code == 200
    assert result.headers["content-type"] == "image/webp"
    assert not list(tmp_path.iterdir())
