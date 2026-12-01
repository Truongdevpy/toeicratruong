import hashlib
from pathlib import Path
import subprocess
import sys
import tarfile

import pytest


ROOT = Path(__file__).resolve().parents[2]


@pytest.mark.parametrize("source_only", [True, False])
def test_release_archive_and_manifest_match_requested_mode(tmp_path, source_only):
    target = tmp_path / "release"
    command = [sys.executable, str(ROOT / "scripts/package-vps-release.py"), str(target)]
    expected = {"toeic-source.tar.gz"}
    if source_only:
        command.append("--source-only")
    else:
        content = tmp_path / "content"
        for path in ("web_ready/mock_tests", "dautoeic", "media"):
            (content / path).mkdir(parents=True)
        (content / "web_ready/tests_catalog.json").write_text('[{"id":"fixture"}]', encoding="utf-8")
        (content / "web_ready/mock_tests/fixture.json").write_text("{}", encoding="utf-8")
        command.extend(["--content", str(content)])
        expected.add("toeic-course-content.tar")

    subprocess.run(command, check=True, cwd=ROOT)

    assert {path.name for path in target.iterdir()} == expected | {"SHA256SUMS", "RELEASE.txt"}
    checksums = {}
    for line in (target / "SHA256SUMS").read_text(encoding="ascii").splitlines():
        digest, name = line.split("  ", 1)
        checksums[name] = digest
    assert checksums.keys() == expected
    for name, digest in checksums.items():
        with (target / name).open("rb") as archive:
            assert hashlib.file_digest(archive, "sha256").hexdigest() == digest
    with tarfile.open(target / "toeic-source.tar.gz") as archive:
        assert "docker-compose.prod.yml" in archive.getnames()
        assert "backend/platform.db" not in archive.getnames()
