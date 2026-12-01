from io import BytesIO

from fastapi import HTTPException, UploadFile
from PIL import Image


def validate_image_bytes(data: bytes, expected_format: str) -> None:
    try:
        with Image.open(BytesIO(data), formats=[expected_format]) as image:
            if image.width * image.height > 24_000_000:
                raise HTTPException(413, "Ảnh vượt quá giới hạn 24 megapixel.")
            image.verify()
    except (OSError, SyntaxError, ValueError, Image.DecompressionBombError):
        raise HTTPException(400, "Nội dung ảnh không khớp định dạng hoặc tệp ảnh bị hỏng.") from None


async def read_image_upload(file: UploadFile, max_bytes: int, *, allow_gif: bool = False) -> tuple[bytes, str]:
    formats = {"image/png": ("PNG", ".png"), "image/jpeg": ("JPEG", ".jpg"), "image/webp": ("WEBP", ".webp")}
    if allow_gif:
        formats["image/gif"] = ("GIF", ".gif")
    claimed = (file.content_type or "").split(";", 1)[0].strip().lower()
    if claimed not in formats:
        allowed = "PNG, JPG, WEBP hoặc GIF" if allow_gif else "PNG, JPG hoặc WEBP"
        raise HTTPException(400, f"Định dạng ảnh phải là {allowed}.")
    data = await file.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise HTTPException(413, f"Ảnh vượt quá {max_bytes // (1024 * 1024)}MB.")
    expected, extension = formats[claimed]
    validate_image_bytes(data, expected)
    return data, extension


_AUDIO_MIME_ALIASES = {
    "video/webm": "audio/webm",
    "video/mp4": "audio/mp4",
    "audio/x-m4a": "audio/mp4",
    "audio/m4a": "audio/mp4",
    "audio/x-wav": "audio/wav",
    "audio/wave": "audio/wav",
    "audio/mp3": "audio/mpeg",
    "application/ogg": "audio/ogg",
}


def _detect_audio_mime(data: bytes) -> str | None:
    if data.startswith(b"RIFF") and data[8:12] == b"WAVE" and b"fmt " in data[:512]:
        return "audio/wav"
    if data.startswith(b"\x1a\x45\xdf\xa3") and b"webm" in data[:64] and (
        b"A_OPUS" in data[:4096] or b"A_VORBIS" in data[:4096]
    ):
        return "audio/webm"
    if data.startswith(b"OggS\x00") and (b"OpusHead" in data[:512] or b"\x01vorbis" in data[:512]):
        return "audio/ogg"
    ftyp_size = int.from_bytes(data[:4], "big")
    if data[4:8] == b"ftyp" and 16 <= ftyp_size <= len(data) and (
        b"mp4a" in data or b"Opus" in data
    ) and b"mdat" in data:
        return "audio/mp4"

    offset = 0
    if data.startswith(b"ID3") and len(data) >= 10:
        # The ID3 size consists of four syncsafe bytes.
        for byte in data[6:10]:
            if byte > 127:
                return None
            offset = (offset << 7) | byte
        offset += 10 + (10 if data[3] == 4 and data[5] & 0x10 else 0)
    if len(data) - offset >= 24:
        first, second, third = data[offset:offset + 3]
        if (
            first == 0xFF and second & 0xE0 == 0xE0
            and second & 0x18 != 0x08 and second & 0x06 == 0x02
            and third >> 4 not in (0, 15) and third & 0x0C != 0x0C
        ):
            return "audio/mpeg"
    return None


async def read_audio_upload(file: UploadFile, max_bytes: int) -> tuple[bytes, str]:
    claimed = (file.content_type or "").split(";", 1)[0].strip().lower()
    claimed = _AUDIO_MIME_ALIASES.get(claimed, claimed)
    if claimed not in {"", "application/octet-stream", "audio/wav", "audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg"}:
        raise HTTPException(400, "Định dạng tệp ghi âm không hợp lệ.")
    data = await file.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise HTTPException(413, f"Tệp ghi âm vượt quá {max_bytes // (1024 * 1024)}MB.")
    actual = _detect_audio_mime(data)
    if actual is None or claimed not in {"", "application/octet-stream", actual}:
        raise HTTPException(400, "Nội dung tệp ghi âm không đúng định dạng WAV, WebM, MP4, Ogg hoặc MP3.")
    return data, actual
