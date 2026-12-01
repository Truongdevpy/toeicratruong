"""Validate the mounted content with the same loaders used by the learning API."""

import json
import sys
from pathlib import Path
from tempfile import TemporaryFile

from database import engine
from release_content import catalog_problems
from routers import practice, tests
from sqlite_backup import backup_directory, backup_interval_seconds, sqlite_file


def verify_storage(content: Path, database: Path | None, backups: Path) -> list[str]:
    directories = [
        content / "media" / "avatars",
        content / "media" / "cache" / "images",
        content / "media" / "cache" / "tts",
        content / "web_ready",
        content / "web_ready" / "mock_tests",
        content / "web_ready" / "practice_by_part",
    ]
    if database is not None:
        directories.extend((database.parent, backups))

    errors = []
    for directory in directories:
        try:
            directory.mkdir(parents=True, exist_ok=True)
            with TemporaryFile(dir=directory) as probe:
                probe.write(b"toeic")
                probe.flush()
        except OSError as error:
            errors.append(f"Không thể ghi vào {directory} ({type(error).__name__}). Kiểm tra quyền ghi của tài khoản chạy backend.")
    if database is not None:
        # An imported file may have different permissions from the state directory.
        for suffix in ("", "-wal", "-shm", "-journal"):
            path = database.with_name(database.name + suffix)
            try:
                with path.open("r+b"):
                    pass
            except FileNotFoundError:
                continue
            except OSError as error:
                errors.append(f"Không thể mở tệp SQLite để ghi {path} ({type(error).__name__}).")
    return errors


def verify_content() -> tuple[list[str], list[str]]:
    checks = []
    errors = catalog_problems(tests.DATA_DIR)
    if not errors:
        catalog = json.loads(tests.CATALOG_PATH.read_text(encoding="utf-8-sig"))
        available = tests.get_catalog(force_reload=True, use_disk_cache=False)
        full_tests = [entry for entry in available if (entry.get("test_type") or "lr_full") in {"lr", "lr_full"}
                      and set(entry.get("parts", ())) == set(range(1, 8))]
        if not any(tests._is_free_basic_test(entry["id"], entry.get("name") or "") for entry in full_tests):
            errors.append("Catalog thiếu đề cơ bản miễn phí có đủ Part 1–7 và audio theo câu.")
        checks.append(f"Catalog: {len(catalog)} mục có tệp, {len(available)} mục được API phục vụ, {len(full_tests)} đề đủ Part 1–7.")

    for part in range(1, 8):
        data = practice.get_cached_part_practice(part)
        count = sum(map(len, (data or {}).get("data_by_level", {}).values()))
        if count:
            checks.append(f"Practice Part {part}: {count} câu.")
        else:
            errors.append(f"Practice Part {part}: không có câu khả dụng. Kiểm tra web_ready/practice_by_part và các tệp media đã gắn.")
    return checks, errors


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        backup_interval_seconds()
    except ValueError as error:
        print(f"FAIL {error}")
        raise SystemExit(1) from None
    errors = verify_storage(tests.DATA_DIR, sqlite_file(engine.url), backup_directory())
    for error in errors:
        print(f"FAIL {error}")
    if errors:
        raise SystemExit(1)
    print("PASS Quyền ghi kho nội dung và volume SQLite/backup.")
    checks, errors = verify_content()
    for message in checks:
        print(f"PASS {message}")
    if errors:
        for message in errors[:12]:
            print(f"FAIL {message}")
        if len(errors) > 12:
            print(f"FAIL Còn {len(errors) - 12} lỗi khác trong kho nội dung.")
    raise SystemExit(bool(errors))
