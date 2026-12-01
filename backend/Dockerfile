# syntax=docker/dockerfile:1
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app/backend

# FFmpeg trims dictation audio. CA certificates verify external API TLS.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates ffmpeg \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 toeic \
    && useradd --uid 10001 --gid toeic --no-create-home --home-dir /tmp toeic

COPY backend/requirements.txt ./
RUN --mount=type=cache,target=/root/.cache/pip python -m pip install --upgrade 'pip>=26.3' \
    && python -m pip install -r requirements.txt

COPY --chown=toeic:toeic backend/ ./
COPY --chown=toeic:toeic frontend/src/data/gamePhotoBank.json frontend/src/data/samplePhotoPaths.json /app/frontend/src/data/
# The deployment mounts the durable content directory here, including writable media.
RUN install -d -m 0750 -o toeic -g toeic \
    /app/backend/state /app/backend/logs /app/backend/backups \
    /app/data/data/media /app/data/data/web_ready

ENV DATABASE_URL=sqlite:////app/backend/state/platform.db \
    AI_SETTINGS_FILE=/app/backend/state/ai-settings.env
USER toeic
# Import the production application against in-memory SQLite to catch missing dependencies at build time.
RUN DATABASE_URL=sqlite:///:memory: python -c "from main import app; from google.auth.transport.requests import Request"
EXPOSE 8001
# Port 8001 is private. Only the reverse proxy may supply forwarded headers.
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8001", "--workers", "1", "--proxy-headers", "--forwarded-allow-ips=*", "--no-access-log", "--log-level", "warning"]
