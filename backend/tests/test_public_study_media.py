from hashlib import sha256

from fastapi.staticfiles import StaticFiles
from fastapi.testclient import TestClient

import main
from public_study_media import decode_media_asset, public_media_payload, public_media_url


def test_study_asset_alias_preserves_audio_ranges_and_legacy_extensions(monkeypatch, tmp_path):
    folder = tmp_path / "dictation_trimmed"
    folder.mkdir()
    (folder / "clip 1.mp3").write_bytes(b"abcdefghij")
    monkeypatch.setitem(main._study_media_roots, "/dautoeic_media/", StaticFiles(directory=tmp_path))
    source = "/dautoeic_media/dictation_trimmed/clip%201.mp3"
    url = public_media_url(source)
    assert url.startswith("/api/media/asset/trimmed/")
    assert source not in url and "dautoeic" not in url
    assert decode_media_asset(url.rsplit("/", 1)[1]) == "/dautoeic_media/dictation_trimmed/clip 1.mp3"
    client = TestClient(main.app)
    response = client.get(url, headers={"Range": "bytes=2-5"})
    assert response.status_code == 206
    assert response.headers["content-range"] == "bytes 2-5/10"
    assert response.content == b"cdef"
    assert client.head(url).status_code == 200
    assert client.get(url.removesuffix(".mp3") + ".png").status_code == 404


def test_media_payload_aliases_nested_sources_and_keeps_public_links():
    source = "/media/study4/example.jpg"
    output = public_media_payload({"items": [{"image": source, "description": "Study4"}], "avatar": "/avatars/p.png"})
    assert output["items"][0]["image"] == public_media_url(source)
    assert output["items"][0]["description"] == "Study4"
    assert output["avatar"] == "/avatars/p.png"


def test_registered_photo_uses_the_original_file_for_get_head_and_range(monkeypatch, tmp_path):
    source = "/media/study4/study4_Toeic_Lr_Collection_2/TOEIC LR Collection 2 Test 6/q1_1_updated_resized.1823b116.jpg"
    path = tmp_path / source.removeprefix("/media/")
    path.parent.mkdir(parents=True)
    path.write_bytes(b"photo bytes")
    monkeypatch.setitem(main._study_media_roots, "/media/", StaticFiles(directory=tmp_path))
    key = sha256(source.encode()).hexdigest()[:32]
    url = f"/api/media/asset/photo/{key}.jpg"
    client = TestClient(main.app)

    assert client.get(url).content == b"photo bytes"
    assert client.head(url).headers["content-type"] == "image/jpeg"
    assert client.get(url, headers={"Range": "bytes=0-4"}).content == b"photo"
    assert client.get(url.removesuffix(".jpg") + ".png").status_code == 404
