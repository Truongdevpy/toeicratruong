"""Keep application errors and audit events in a bounded UTF-8 log."""

import logging
import os
from logging.handlers import RotatingFileHandler
from pathlib import Path


class ApplicationLogFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        return record.name in {"main", "security", "gemini_pool", "sqlite_backup", "routers.admin", "routers.auth",
                               "email_service", "services.email_service"}


def configure_file_logging() -> None:
    log_file = os.getenv("APP_LOG_FILE", "").strip()
    env = os.getenv("ENVIRONMENT", "development").strip().lower()
    if not log_file and env not in {"production", "prod", "staging"}:
        return

    path = Path(log_file) if log_file else Path(__file__).resolve().parent / "logs" / "app.log"
    path = path.resolve()
    root = logging.getLogger()
    if any(isinstance(handler, RotatingFileHandler) and handler.baseFilename == str(path) for handler in root.handlers):
        return

    path.parent.mkdir(parents=True, exist_ok=True)
    # The active file plus four rotated files gives five files total.
    handler = RotatingFileHandler(path, maxBytes=5 * 1024 * 1024, backupCount=4, encoding="utf-8")
    handler.setLevel(logging.INFO)
    handler.addFilter(ApplicationLogFilter())
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s"))
    root.addHandler(handler)
    root.setLevel(logging.INFO)
