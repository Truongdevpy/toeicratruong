"""Verify the catalog and its backing files in the deployment content mount."""

import argparse
import json
from pathlib import Path


def catalog_problems(content_dir: Path) -> list[str]:
    web_ready = content_dir / "web_ready"
    try:
        catalog = json.loads((web_ready / "tests_catalog.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return ["web_ready/tests_catalog.json is missing or unreadable"]
    if not isinstance(catalog, list) or not catalog:
        return ["web_ready/tests_catalog.json must contain at least one exam"]

    problems = []
    seen = set()
    try:
        mock_dir = (web_ready / "mock_tests").resolve()
        filenames = {path.name for path in mock_dir.iterdir()}
    except FileNotFoundError:
        filenames = set()
    except (OSError, RuntimeError):
        return ["web_ready/mock_tests is missing or unreadable"]
    for index, entry in enumerate(catalog, start=1):
        if not isinstance(entry, dict) or not isinstance(entry.get("id"), str) or not entry["id"].strip():
            problems.append(f"catalog row {index}: missing exam ID")
            continue
        exam_id = entry["id"].lower()
        if exam_id in seen:
            problems.append(f"catalog row {index}: duplicate exam ID")
            continue
        seen.add(exam_id)
        name = entry.get("file_name") or f"{entry['id']}.json"
        if not isinstance(name, str) or not name.endswith(".json") or any(character in name for character in ('/', '\\', ':', '\x00')):
            problems.append(f"catalog row {index}: invalid question file")
            continue
        path = mock_dir / name
        try:
            available = name in filenames and path.resolve().is_relative_to(mock_dir) and path.is_file()
        except (OSError, RuntimeError):
            available = False
        if not available:
            problems.append(f"catalog row {index}: question file unavailable ({name})")
    return problems


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("content_dir", type=Path)
    args = parser.parse_args()
    problems = catalog_problems(args.content_dir)
    if problems:
        print(f"Exam catalog invalid ({len(problems)} finding(s)).")
        for problem in problems[:8]:
            print(problem)
        return 1
    print("Exam catalog contains entries and all question files are present.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
