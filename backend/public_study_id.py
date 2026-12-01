import re


_SOURCE_MARKER = re.compile(r"study[-_]?4|dau(?:toeic|english)?[_.-]|tooich|(?:crack|eco)[-_]?toeic", re.IGNORECASE)
_PUBLIC_ID = re.compile(r"bai-[0-9a-f]{16}")


def public_study_id(value: str) -> str:
    if not _SOURCE_MARKER.search(value):
        return value
    # Keep in sync with frontend/src/utils/publicStudyId.ts.
    hash_value = 0xcbf29ce484222325
    for byte in value.lower().encode("utf-8"):
        hash_value = ((hash_value ^ byte) * 0x100000001b3) & 0xffffffffffffffff
    return f"bai-{hash_value:016x}"


def resolve_public_id(value: str, candidates) -> str:
    if _PUBLIC_ID.fullmatch(value):
        return next((candidate for candidate in candidates if public_study_id(candidate) == value), value)
    return value
