# -*- coding: utf-8 -*-
import os
import time
import json
import logging
import re
import tempfile
import threading
from typing import List, Dict, Any, Optional
import httpx
from pathlib import Path
from public_urls import public_base_url

logger = logging.getLogger(__name__)


def _pool_env_file() -> Path:
    configured = os.getenv("AI_SETTINGS_FILE", "").strip()
    return Path(configured) if configured else Path(__file__).resolve().with_name(".env")
AI_ATTEMPT_TIMEOUT = 8.0
AI_GENERATION_BUDGET = 24.0
AI_UNAVAILABLE_MESSAGE = "Dịch vụ AI đang bận hoặc không khả dụng. Vui lòng thử lại sau."

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
RETIRED_PROVIDER_MODELS = {
    "groq": {"llama-3.3-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768"},
    "openrouter": {"deepseek/deepseek-r1:free", "google/gemini-2.0-flash-exp:free",
                   "qwen/qwen-2.5-72b-instruct:free", "meta-llama/llama-3.3-70b-instruct:free"},
}


def _parse_provider_keys(value: str) -> List[str]:
    keys = (item.replace('"', "").replace("'", "").strip() for item in re.split(r"[,;\r\n]+", value))
    return list(dict.fromkeys(key for key in keys if key))

PROVIDER_CONFIGS: Dict[str, Dict[str, Any]] = {
    "gemini": {
        "name": "Google Gemini",
        "description": "Hỗ trợ văn bản và hình ảnh. Hạn mức phụ thuộc vào model và dự án Google.",
        "env_var": "GEMINI_API_KEYS",
        "signup_url": "https://aistudio.google.com/app/apikey",
        "models": [
            "gemini-3.1-flash-lite",
            "gemini-3.5-flash-lite",
            "gemini-3.5-flash",
            "gemini-3.8-flash",
            "gemini-2.5-flash",
            "gemini-2.0-flash",
            "gemini-flash-latest"
        ],
        "default_model": "gemini-3.1-flash-lite",
        "type": "gemini"
    },
    "groq": {
        "name": "Groq Cloud (Siêu tốc LPU)",
        "description": "Chạy các mô hình GPT-OSS và Qwen trên Groq Cloud.",
        "env_var": "GROQ_API_KEYS",
        "signup_url": "https://console.groq.com/keys",
        "base_url": "https://api.groq.com/openai/v1/chat/completions",
        "models": [
            "openai/gpt-oss-20b",
            "openai/gpt-oss-120b",
            "qwen/qwen3.8-27b"
        ],
        "default_model": "openai/gpt-oss-20b",
        "type": "openai"
    },
    "openrouter": {
        "name": "OpenRouter (Free Models)",
        "description": "OpenRouter chọn mô hình miễn phí đang khả dụng qua openrouter/free.",
        "env_var": "OPENROUTER_API_KEYS",
        "signup_url": "https://openrouter.ai/keys",
        "base_url": "https://openrouter.ai/api/v1/chat/completions",
        "models": [
            "openrouter/free"
        ],
        "default_model": "openrouter/free",
        "type": "openai"
    },
}

class GeminiKeyTracker:
    def __init__(self, key: str, provider: str = "gemini"):
        self.key = key.strip()
        self.provider = provider
        self.cooling_until: float = 0.0
        self.request_count: int = 0
        self.error_count: int = 0
        self.last_error: Optional[str] = None

    def mark_rate_limited(self, cooldown_seconds: float = 65.0):
        self.cooling_until = time.time() + cooldown_seconds
        self.error_count += 1
        masked = f"...{self.key[-6:]}" if len(self.key) > 6 else "***"
        logger.warning(f"[{self.provider.upper()}] Key {masked} rate-limited (429). Cooldown: {cooldown_seconds}s")

    @property
    def is_available(self) -> bool:
        return time.time() > self.cooling_until

KeyTracker = GeminiKeyTracker

class GeminiPoolService:
    def __init__(self, *, persist_metrics: bool = False):
        self._lock = threading.RLock()
        self._persist_metrics = persist_metrics
        self.trackers_by_provider: Dict[str, List[KeyTracker]] = {
            "gemini": [],
            "groq": [],
            "openrouter": [],
        }
        self.indices_by_provider: Dict[str, int] = {
            "gemini": 0,
            "groq": 0,
            "openrouter": 0,
        }
        self.active_models: Dict[str, str] = {
            provider: config["default_model"] for provider, config in PROVIDER_CONFIGS.items()
        }
        self.primary_provider: str = "gemini"
        self.failover_order: List[str] = ["gemini", "groq", "openrouter"]
        self.models_priority = [
            "gemini-3.1-flash-lite",
            "gemini-3.5-flash-lite",
            "gemini-3.5-flash",
            "gemini-3.8-flash",
            "gemini-2.5-flash",
            "gemini-2.0-flash",
            "gemini-flash-latest"
        ]
        self._load_all_keys()

    @property
    def trackers(self) -> List[KeyTracker]:
        return self.trackers_by_provider.get("gemini", [])

    @trackers.setter
    def trackers(self, val: List[KeyTracker]):
        self.trackers_by_provider["gemini"] = val

    @property
    def _current_index(self) -> int:
        return self.indices_by_provider.get("gemini", 0)

    @_current_index.setter
    def _current_index(self, val: int):
        self.indices_by_provider["gemini"] = val

    def _load_keys(self):
        self._load_provider_keys("gemini")

    @staticmethod
    def _read_dotenv_map() -> Dict[str, str]:
        data: Dict[str, str] = {}
        try:
            env_path = _pool_env_file()
            if env_path.exists():
                for line in env_path.read_text(encoding="utf-8-sig").splitlines():
                    stripped = line.strip()
                    if not stripped or stripped.startswith("#") or "=" not in stripped:
                        continue
                    k, v = stripped.split("=", 1)
                    data[k.strip()] = v.strip().strip('"').strip("'")
        except Exception as exc:
            logger.debug("Failed reading .env settings: %s", exc)
        return data

    @staticmethod
    def _persist_env_updates(updates: Dict[str, str]) -> None:
        try:
            env_path = _pool_env_file()
            lines = env_path.read_text(encoding="utf-8").splitlines() if env_path.exists() else []
            remaining = dict(updates)
            for i, line in enumerate(lines):
                for k in list(remaining.keys()):
                    if line.startswith(f"{k}="):
                        val = str(remaining.pop(k)).replace('"', '\"')
                        lines[i] = f'{k}="{val}"'
                        break
            for k, v in remaining.items():
                val = str(v).replace('"', '\"')
                lines.append(f'{k}="{val}"')
            tmp_env = env_path.with_suffix(".tmp")
            try:
                with os.fdopen(os.open(tmp_env, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as output:
                    output.write("\n".join(lines) + "\n")
                tmp_env.replace(env_path)
            finally:
                tmp_env.unlink(missing_ok=True)
        except Exception as e:
            logger.warning(f"Failed to persist AI settings to .env: {type(e).__name__}")

    def update_provider_settings(
        self,
        primary_provider: Optional[str] = None,
        failover_order: Optional[List[str]] = None,
        active_models: Optional[Dict[str, str]] = None,
    ) -> None:
        with self._lock:
            env_updates: Dict[str, str] = {}
            if primary_provider is not None and primary_provider in PROVIDER_CONFIGS:
                self.primary_provider = primary_provider
                os.environ["AI_PRIMARY_PROVIDER"] = primary_provider
                env_updates["AI_PRIMARY_PROVIDER"] = primary_provider
            if isinstance(failover_order, list) and failover_order:
                clean_order = [p for p in failover_order if isinstance(p, str) and p in PROVIDER_CONFIGS]
                if clean_order:
                    self.failover_order = clean_order
                    joined = ",".join(clean_order)
                    os.environ["AI_FAILOVER_ORDER"] = joined
                    env_updates["AI_FAILOVER_ORDER"] = joined
            if isinstance(active_models, dict):
                for p_id, model in active_models.items():
                    if isinstance(p_id, str) and p_id in PROVIDER_CONFIGS and isinstance(model, str) and model.strip():
                        clean_model = self._resolve_provider_model(p_id, model)
                        self.active_models[p_id] = clean_model
                        if p_id == "gemini" and clean_model not in self.models_priority:
                            self.models_priority.insert(0, clean_model)
                serialized = json.dumps(self.active_models, ensure_ascii=False)
                os.environ["AI_ACTIVE_MODELS"] = serialized
                env_updates["AI_ACTIVE_MODELS"] = serialized
            if env_updates:
                self._persist_env_updates(env_updates)

    def _load_all_keys(self):
        for provider in PROVIDER_CONFIGS:
            self._load_provider_keys(provider)

        dotenv_map = self._read_dotenv_map()
        raw_primary = dotenv_map.get("AI_PRIMARY_PROVIDER") or os.getenv("AI_PRIMARY_PROVIDER", "gemini")
        self.primary_provider = raw_primary.strip().lower()
        if self.primary_provider not in PROVIDER_CONFIGS:
            self.primary_provider = "gemini"

        raw_order = (dotenv_map.get("AI_FAILOVER_ORDER") or os.getenv("AI_FAILOVER_ORDER", "")).strip()
        if raw_order:
            order = [p.strip().lower() for p in raw_order.split(",") if p.strip().lower() in PROVIDER_CONFIGS]
            if order:
                self.failover_order = order
        else:
            self.failover_order = ["gemini", "groq", "openrouter"]

        raw_models = (dotenv_map.get("AI_ACTIVE_MODELS") or os.getenv("AI_ACTIVE_MODELS", "")).strip()
        if raw_models:
            try:
                loaded_models = json.loads(raw_models)
                if isinstance(loaded_models, dict):
                    for p_id, m_name in loaded_models.items():
                        if p_id in PROVIDER_CONFIGS and isinstance(m_name, str) and m_name.strip():
                            clean_m = self._resolve_provider_model(p_id, m_name)
                            self.active_models[p_id] = clean_m
                            if p_id == "gemini" and clean_m not in self.models_priority:
                                self.models_priority.insert(0, clean_m)
            except (ValueError, TypeError):
                pass

    @staticmethod
    def _resolve_provider_model(provider: str, model: str) -> str:
        name = model.strip()
        config = PROVIDER_CONFIGS.get(provider)
        if not config:
            return ""
        allowed_models = set(config.get("models") or ())
        if name in RETIRED_PROVIDER_MODELS.get(provider, ()) or name not in allowed_models:
            return config["default_model"]
        return name

    def _load_provider_keys(self, provider: str):
        config = PROVIDER_CONFIGS.get(provider)
        if not config:
            return

        env_var = config["env_var"]
        raw_keys = None
        try:
            env_path = _pool_env_file()
            if env_path.exists():
                primary_val = None
                fallback_val = ""
                for line in env_path.read_text(encoding="utf-8-sig").splitlines():
                    stripped = line.strip()
                    if not stripped or stripped.startswith("#"):
                        continue
                    if stripped.startswith(f"{env_var}="):
                        val = stripped.split("=", 1)[1].strip().strip('"').strip("'")
                        primary_val = val
                    elif provider == "gemini" and stripped.startswith("GEMINI_API_KEY="):
                        val = stripped.split("=", 1)[1].strip().strip('"').strip("'")
                        if val:
                            fallback_val = val
                if os.getenv("AI_SETTINGS_FILE") and primary_val is not None:
                    raw_keys = primary_val
                else:
                    raw_keys = primary_val or fallback_val or None
        except Exception as exc:
            logger.debug("Failed reading provider %s keys from .env: %s", provider, exc)

        if raw_keys is None:
            raw_keys = os.getenv(env_var, "")
            if not raw_keys and provider == "gemini":
                raw_keys = os.getenv("GEMINI_API_KEY", "")

        keys = _parse_provider_keys(raw_keys)
        self.trackers_by_provider[provider] = [KeyTracker(k, provider=provider) for k in keys]
        self.indices_by_provider[provider] = 0
        logger.info(f"[AIPool] Loaded {len(self.trackers_by_provider[provider])} key(s) for provider {provider}")

    def add_key(self, key: str) -> int:
        return self.add_provider_key("gemini", key)

    def add_provider_key(self, provider: str, key: str) -> int:
        with self._lock:
            existing = [t.key for t in self.trackers_by_provider.get(provider, [])]
            combined = list(dict.fromkeys([*existing, *_parse_provider_keys(key)]))
            if combined == existing:
                return len(existing)
            return self.set_provider_keys(provider, ",".join(combined))

    def set_keys(self, new_keys_raw: str) -> int:
        return self.set_provider_keys("gemini", new_keys_raw)

    def set_provider_keys(self, provider: str, new_keys_raw: str) -> int:
        with self._lock:
            config = PROVIDER_CONFIGS.get(provider)
            if not config:
                return 0
            keys = _parse_provider_keys(new_keys_raw or "")
            env_var = config["env_var"]
            raw_keys = ",".join(keys)
            env_path = _pool_env_file()
            names = {env_var}
            if provider == "gemini":
                names.add("GEMINI_API_KEY")
            lines = env_path.read_text(encoding="utf-8-sig").splitlines() if env_path.exists() else []
            lines = [line for line in lines if line.partition("=")[0].strip() not in names]
            lines.append(f'{env_var}="{raw_keys}"')
            fd, temp_name = tempfile.mkstemp(dir=env_path.parent, prefix=env_path.name + ".")
            temp_path = Path(temp_name)
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as output:
                    output.write("\n".join(lines) + "\n")
                temp_path.replace(env_path)
            finally:
                temp_path.unlink(missing_ok=True)

            existing = {tracker.key: tracker for tracker in self.trackers_by_provider[provider]}
            self.trackers_by_provider[provider] = [
                existing[key] if key in existing else KeyTracker(key, provider=provider) for key in keys
            ]
            self.indices_by_provider[provider] = 0
            os.environ[env_var] = raw_keys

            logger.info(f"[AIPool] Updated {provider} key pool with {len(keys)} key(s)")
            return len(keys)

    def delete_key(self, identifier: str) -> bool:
        return self.delete_provider_key("gemini", identifier)

    def delete_provider_key(self, provider: str, identifier: str) -> bool:
        with self._lock:
            trackers = self.trackers_by_provider.get(provider, [])
            target_clean = identifier.strip()
            idx_to_del = None
            for i, t in enumerate(trackers):
                masked = f"{t.key[:6]}...{t.key[-4:]}" if len(t.key) >= 12 else ("..." + t.key[-4:] if len(t.key) >= 4 else "***")
                if str(i + 1) == target_clean or t.key == target_clean or masked == target_clean or t.key.endswith(target_clean):
                    idx_to_del = i
                    break
            if idx_to_del is not None:
                remaining_keys = [t.key for i, t in enumerate(trackers) if i != idx_to_del]
                self.set_provider_keys(provider, ",".join(remaining_keys))
                return True
            return False

    def replace_key(self, key_id: int, key: str) -> bool:
        return self.replace_provider_key("gemini", key_id, key)

    def replace_provider_key(self, provider: str, key_id: int, key: str) -> bool:
        with self._lock:
            trackers = self.trackers_by_provider.get(provider, [])
            clean_key = re.sub(r'[\r\n"\']', "", key).strip()
            if not clean_key or key_id < 1 or key_id > len(trackers):
                return False
            keys = [t.key for t in trackers]
            keys[key_id - 1] = clean_key
            self.set_provider_keys(provider, ",".join(keys))
            return True

    def get_keys_status(self) -> List[Dict[str, Any]]:
        return self.get_provider_keys_status("gemini")

    def get_provider_keys_status(self, provider: str) -> List[Dict[str, Any]]:
        now = time.time()
        results = []
        with self._lock:
            trackers = list(self.trackers_by_provider.get(provider, []))
        stored = {}
        if self._persist_metrics:
            from ai_key_metrics import key_fingerprint, read_key_metrics
            stored = read_key_metrics(provider, [tracker.key for tracker in trackers])
        for idx, t in enumerate(trackers):
            success_count, error_count, last_error = t.request_count, t.error_count, t.last_error
            if stored:
                success_count, error_count, last_error = stored.get(
                    key_fingerprint(t.key), (success_count, error_count, last_error)
                )
            is_avail = t.is_available
            cooling_seconds = max(0, int(t.cooling_until - now)) if not is_avail else 0
            if len(t.key) >= 12:
                masked = f"{t.key[:6]}...{t.key[-4:]}"
            elif len(t.key) >= 4:
                masked = f"...{t.key[-4:]}"
            else:
                masked = "***"
            results.append({
                "id": idx + 1,
                "masked_key": masked,
                "is_available": is_avail,
                "cooling_seconds": cooling_seconds,
                "request_count": success_count,
                "success_count": success_count,
                "error_count": error_count,
                "last_error": last_error,
                "status": "ready" if is_avail else ("cooling" if cooling_seconds > 0 else "error")
            })
        return results

    def _record_attempt(self, tracker: KeyTracker, error: Optional[str] = None, cooldown: float = 0) -> None:
        with self._lock:
            if error:
                tracker.error_count += 1
                tracker.last_error = error
                if cooldown:
                    tracker.cooling_until = max(tracker.cooling_until, time.time() + cooldown)
            else:
                tracker.request_count += 1
        if self._persist_metrics:
            from ai_key_metrics import record_key_attempt
            record_key_attempt(tracker.provider, tracker.key, error)

    def get_all_providers_status(self) -> Dict[str, Any]:
        providers_data = {}
        for p_id, conf in PROVIDER_CONFIGS.items():
            keys = self.get_provider_keys_status(p_id)
            available_count = sum(1 for k in keys if k["is_available"])
            providers_data[p_id] = {
                "id": p_id,
                "name": conf["name"],
                "description": conf["description"],
                "signup_url": conf["signup_url"],
                "models": conf["models"],
                "active_model": self.active_models.get(p_id, conf["default_model"]),
                "keys_count": len(keys),
                "available_keys": available_count,
                "keys": keys,
                "type": conf["type"]
            }
        return {
            "primary_provider": self.primary_provider,
            "failover_order": self.failover_order,
            "providers": providers_data
        }

    def _get_next_tracker(self, provider: str = "gemini") -> Optional[KeyTracker]:
        with self._lock:
            trackers = list(self.trackers_by_provider.get(provider, []))
            if not trackers:
                return None
            total = len(trackers)
            current_idx = self.indices_by_provider.get(provider, 0) % total
            for _ in range(total):
                tracker = trackers[current_idx]
                current_idx = (current_idx + 1) % total
                self.indices_by_provider[provider] = current_idx
                if tracker.is_available:
                    return tracker
            return min(trackers, key=lambda t: t.cooling_until)

    def _get_next_available_tracker(self, provider: str, excluded_keys: set[str]) -> Optional[KeyTracker]:
        with self._lock:
            trackers = list(self.trackers_by_provider.get(provider, []))
            if not trackers:
                return None
            total = len(trackers)
            current_idx = self.indices_by_provider.get(provider, 0) % total
            for offset in range(total):
                index = (current_idx + offset) % total
                tracker = trackers[index]
                if tracker.key not in excluded_keys and tracker.is_available:
                    self.indices_by_provider[provider] = (index + 1) % total
                    return tracker
            return None

    @staticmethod
    def _rate_limit_cooldown(response: httpx.Response) -> float:
        try:
            error = response.json().get("error", {})
            details = json.dumps(error).lower()
            retry_match = re.search(r'\"retryDelay\"\s*:\s*\"([0-9.]+)s\"', json.dumps(error))
            if retry_match:
                return min(max(float(retry_match.group(1)), 60.0), 86400.0)
            if any(term in details for term in ("per_day", "per day", "daily", "/day")):
                return 86400.0
        except (ValueError, TypeError, AttributeError):
            pass
        return 65.0

    def generate_text(
        self,
        prompt: str,
        temperature: float = 0.3,
        system_instruction: str = "Bạn là chuyên gia luyện thi TOEIC 990 hàng đầu."
    ) -> str:
        res = self.generate_content(
            system_instruction=system_instruction,
            user_prompt=prompt,
            temperature=temperature
        )
        return res.get("text", "")

    def generate_content(
        self,
        system_instruction: str,
        user_prompt: str,
        max_tokens: int = 2048,
        temperature: float = 0.7,
        response_mime_type: Optional[str] = None,
        inline_parts: Optional[List[Dict[str, Any]]] = None,
        *,
        feature: str = "general",
        task_type: str = "general",
        user_id: Optional[int] = None,
        request_id: Optional[str] = None,
        prompt_version: str = "v1",
        allowed_providers: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """Stable gateway entrypoint with backward-compatible pool routing."""
        started = time.perf_counter()
        result = self._generate_content(
            system_instruction=system_instruction,
            user_prompt=user_prompt,
            max_tokens=max_tokens,
            temperature=temperature,
            response_mime_type=response_mime_type,
            inline_parts=inline_parts,
            allowed_providers=allowed_providers,
        )
        try:
            from ai_gateway_metrics import record_ai_gateway_metric
            record_ai_gateway_metric(
                result=result,
                feature=feature,
                task_type=task_type,
                user_id=user_id,
                request_id=request_id,
                prompt_version=prompt_version,
                input_chars=len(system_instruction or "") + len(user_prompt or ""),
                latency_ms=(time.perf_counter() - started) * 1000,
            )
        except Exception as exc:
            logger.debug("AI gateway telemetry unavailable: %s", type(exc).__name__)
        return result

    def _generate_content(
        self,
        system_instruction: str,
        user_prompt: str,
        max_tokens: int = 2048,
        temperature: float = 0.7,
        response_mime_type: Optional[str] = None,
        inline_parts: Optional[List[Dict[str, Any]]] = None,
        allowed_providers: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """
        Unified Multi-Provider Generation with automatic failover:
        Primary Provider -> Failover Chain (Gemini, Groq, OpenRouter).
        """
        # Build candidate providers sequence starting with primary provider
        candidates = [self.primary_provider]
        for p in self.failover_order:
            if p not in candidates and p in PROVIDER_CONFIGS:
                candidates.append(p)
        if allowed_providers is not None:
            allowed = {p for p in allowed_providers if p in PROVIDER_CONFIGS}
            candidates = [p for p in candidates if p in allowed]

        deadline = time.monotonic() + AI_GENERATION_BUDGET
        for provider in candidates:
            if time.monotonic() >= deadline:
                break
            trackers = self.trackers_by_provider.get(provider, [])
            if not trackers:
                continue

            if provider == "gemini":
                res = self._call_gemini(
                    system_instruction=system_instruction,
                    user_prompt=user_prompt,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    response_mime_type=response_mime_type,
                    inline_parts=inline_parts,
                    deadline=deadline,
                )
                if res.get("success"):
                    return res
                logger.warning("[AIPool] Gemini unavailable, trying next provider")

            elif provider in ("groq", "openrouter"):
                res = self._call_openai_compatible(
                    provider=provider,
                    system_instruction=system_instruction,
                    user_prompt=user_prompt,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    response_mime_type=response_mime_type,
                    deadline=deadline,
                )
                if res.get("success"):
                    return res
                logger.warning("[AIPool] %s unavailable, trying next provider", provider)

        return {
            "success": False,
            "text": "",
            "quiz": None,
            "error": AI_UNAVAILABLE_MESSAGE,
        }

    def _call_gemini(
        self,
        system_instruction: str,
        user_prompt: str,
        max_tokens: int = 2048,
        temperature: float = 0.7,
        response_mime_type: Optional[str] = None,
        inline_parts: Optional[List[Dict[str, Any]]] = None,
        deadline: Optional[float] = None,
    ) -> Dict[str, Any]:
        trackers = self.trackers_by_provider.get("gemini", [])
        if not trackers:
            return {"success": False, "error": "Chưa có Gemini API key nào được cấu hình."}

        max_attempts = len(trackers)
        attempted_keys: set[str] = set()
        deadline = deadline if deadline is not None else time.monotonic() + AI_GENERATION_BUDGET

        payload = {
            "system_instruction": {
                "parts": [{"text": system_instruction}]
            },
            "contents": [
                {
                    "role": "user",
                    "parts": [{"text": user_prompt}] + (inline_parts if inline_parts else [])
                }
            ],
            "generationConfig": {
                "temperature": temperature,
                "topP": 0.9,
                "maxOutputTokens": max_tokens,
                **({"responseMimeType": response_mime_type} if response_mime_type else {})
            }
        }

        # Use active model first, then models_priority
        active_model = self.active_models.get("gemini", "gemini-3.1-flash-lite")
        models_to_try = [active_model] + [m for m in self.models_priority if m != active_model]

        for _ in range(max_attempts):
            tracker = self._get_next_available_tracker("gemini", attempted_keys)
            if not tracker:
                break
            attempted_keys.add(tracker.key)
            last_error = None
            cooldown = 0

            for model_name in models_to_try:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    break
                url = f"{GEMINI_API_BASE}/{model_name}:generateContent"
                try:
                    with httpx.Client(timeout=min(AI_ATTEMPT_TIMEOUT, remaining)) as client:
                        response = client.post(
                            url,
                            json=payload,
                            headers={"Content-Type": "application/json", "x-goog-api-key": tracker.key},
                        )

                    if response.status_code == 200:
                        data = response.json()
                        candidates = data.get("candidates") or []
                        if candidates:
                            parts = candidates[0].get("content", {}).get("parts") or []
                            non_thought_texts = [
                                p.get("text", "")
                                for p in parts
                                if isinstance(p, dict) and not p.get("thought") and p.get("text")
                            ]
                            if non_thought_texts:
                                raw_text = "\n".join(non_thought_texts)
                            else:
                                raw_text = parts[0].get("text", "") if parts and isinstance(parts[0], dict) else ""
                            if not raw_text:
                                last_error = "EMPTY_RESPONSE"
                                continue
                            parsed_quiz = self._extract_quiz_from_text(raw_text)
                            clean_text = self._strip_quiz_json_block(raw_text)
                            if not clean_text and raw_text:
                                clean_text = raw_text.strip()

                            self._record_attempt(tracker)
                            return {
                                "success": True,
                                "text": clean_text,
                                "quiz": parsed_quiz,
                                "key_used": f"...{tracker.key[-6:]}",
                                "model": model_name,
                                "provider": "gemini"
                            }

                    if response.status_code == 429 or "RESOURCE_EXHAUSTED" in response.text:
                        last_error = "HTTP_429"
                        cooldown = self._rate_limit_cooldown(response)
                        break

                    last_error = f"HTTP_{response.status_code}" if response.status_code != 200 else "EMPTY_RESPONSE"
                    if response.status_code == 404:
                        continue

                    if response.status_code in (400, 401, 403):
                        cooldown = 300 if response.status_code in (401, 403) else 0
                        break

                    if response.status_code >= 500:
                        cooldown = 15
                        break

                except Exception as e:
                    last_error = "TIMEOUT" if isinstance(e, httpx.TimeoutException) else type(e).__name__
                    cooldown = 10
                    break

            if last_error:
                self._record_attempt(tracker, last_error, cooldown)
            if time.monotonic() >= deadline:
                break

        return {
            "success": False,
            "text": "",
            "quiz": None,
            "error": AI_UNAVAILABLE_MESSAGE,
        }

    def _call_openai_compatible(
        self,
        provider: str,
        system_instruction: str,
        user_prompt: str,
        max_tokens: int = 2048,
        temperature: float = 0.7,
        response_mime_type: Optional[str] = None,
        deadline: Optional[float] = None,
    ) -> Dict[str, Any]:
        config = PROVIDER_CONFIGS.get(provider)
        if not config:
            return {"success": False, "error": f"Provider {provider} không được hỗ trợ."}

        trackers = self.trackers_by_provider.get(provider, [])
        if not trackers:
            return {"success": False, "error": f"Chưa có API key cho {config['name']}."}

        active_model = self.active_models.get(provider, config["default_model"])
        configured_models = config.get("models") or [active_model]
        models_to_try = [active_model] + [m for m in configured_models if m != active_model]
        headers_extra = {}
        if provider == "openrouter":
            headers_extra["HTTP-Referer"] = public_base_url()
            headers_extra["X-Title"] = "TOEIC Master AI"

        sys_lower = (system_instruction or "").lower()
        usr_lower = (user_prompt or "").lower()
        expects_array = ("json array" in sys_lower or "json array" in usr_lower or "mảng json" in sys_lower or "mảng json" in usr_lower)
        use_json_format = bool(response_mime_type == "application/json" and not expects_array)

        attempted: set[str] = set()
        deadline = deadline if deadline is not None else time.monotonic() + AI_GENERATION_BUDGET

        for _ in range(len(trackers)):
            tracker = self._get_next_available_tracker(provider, attempted)
            if not tracker:
                break
            attempted.add(tracker.key)

            headers = {
                "Authorization": f"Bearer {tracker.key}",
                "Content-Type": "application/json",
                **headers_extra
            }

            last_error = None
            cooldown = 0
            for model in models_to_try:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    break
                payload: Dict[str, Any] = {
                    "model": model,
                    "messages": [
                        {"role": "system", "content": system_instruction},
                        {"role": "user", "content": user_prompt}
                    ],
                    "temperature": temperature,
                    "max_tokens": max_tokens
                }
                if use_json_format:
                    payload["response_format"] = {"type": "json_object"}

                try:
                    with httpx.Client(timeout=min(AI_ATTEMPT_TIMEOUT, remaining)) as client:
                        resp = client.post(config["base_url"], json=payload, headers=headers)
                    remaining = deadline - time.monotonic()
                    if resp.status_code == 400 and "response_format" in payload and remaining > 0:
                        with httpx.Client(timeout=min(AI_ATTEMPT_TIMEOUT, remaining)) as client:
                            payload_no_fmt = {k: v for k, v in payload.items() if k != "response_format"}
                            resp = client.post(config["base_url"], json=payload_no_fmt, headers=headers)

                    if resp.status_code == 200:
                        data = resp.json()
                        choices = data.get("choices") or []
                        if choices:
                            raw_text = choices[0].get("message", {}).get("content", "")
                            if not raw_text:
                                last_error = "EMPTY_RESPONSE"
                                continue
                            parsed_quiz = self._extract_quiz_from_text(raw_text)
                            clean_text = self._strip_quiz_json_block(raw_text)
                            if not clean_text and raw_text:
                                clean_text = raw_text.strip()

                            self._record_attempt(tracker)
                            return {
                                "success": True,
                                "text": clean_text,
                                "quiz": parsed_quiz,
                                "key_used": f"...{tracker.key[-6:]}",
                                "model": model,
                                "provider": provider
                            }
                        last_error = "EMPTY_RESPONSE"
                    elif resp.status_code == 429:
                        cooldown = self._rate_limit_cooldown(resp)
                        last_error = "HTTP_429"
                        break
                    elif resp.status_code in (400, 404):
                        last_error = f"HTTP_{resp.status_code}"
                        continue
                    elif resp.status_code in (401, 403):
                        cooldown = 300
                        last_error = f"HTTP_{resp.status_code}"
                        break
                    elif resp.status_code >= 500:
                        cooldown = 15
                        last_error = f"HTTP_{resp.status_code}"
                        break
                    else:
                        last_error = f"HTTP_{resp.status_code}"
                except Exception as e:
                    last_error = "TIMEOUT" if isinstance(e, httpx.TimeoutException) else type(e).__name__
                    cooldown = 10
                    break

            if last_error:
                self._record_attempt(tracker, last_error, cooldown)
            if time.monotonic() >= deadline:
                break

        return {
            "success": False,
            "text": "",
            "quiz": None,
            "error": AI_UNAVAILABLE_MESSAGE,
        }

    def _extract_quiz_from_text(self, text: str) -> Optional[Dict[str, Any]]:
        """Parses embedded ```json ... ``` quiz blocks generated by the DeepTutor prompt."""
        if "```json" not in text:
            return None
        try:
            match = re.search(r"```json\s*(\{[\s\S]*?\})\s*```", text)
            if match:
                parsed = json.loads(match.group(1))
                if parsed.get("has_quiz") and parsed.get("quiz"):
                    raw_q = parsed["quiz"]
                    opts = raw_q.get("options", {})
                    opt_list = []
                    if isinstance(opts, dict):
                        for letter in ["A", "B", "C", "D"]:
                            if letter in opts:
                                opt_list.append(f"{letter}. {opts[letter]}")
                    elif isinstance(opts, list):
                        opt_list = opts

                    ans_letter = str(raw_q.get("correct_answer") or raw_q.get("correct") or "A").upper()[:1]
                    return {
                        "question": raw_q.get("question", ""),
                        "options": opt_list,
                        "correct": ans_letter,
                        "correct_answer": ans_letter,
                        "explanation": raw_q.get("explanation", "")
                    }
        except Exception as e:
            logger.debug(f"Failed to parse quiz json: {e}")
        return None

    def _strip_quiz_json_block(self, text: str) -> str:
        """Removes the raw json block from the visible text response."""
        return re.sub(r"```json\s*\{[\s\S]*?\}\s*```", "", text).strip()

    def test_key_by_id(self, key_id: int) -> Dict[str, Any]:
        return self.test_provider_key_by_id("gemini", key_id)

    def test_provider_key_by_id(self, provider: str, key_id: int) -> Dict[str, Any]:
        if isinstance(key_id, bool) or not isinstance(key_id, int):
            return {"success": False, "error": "key_id phải là số nguyên hợp lệ."}
        trackers = self.trackers_by_provider.get(provider, [])
        if key_id < 1 or key_id > len(trackers):
            return {"success": False, "error": f"Không tìm thấy API key #{key_id} của {provider}."}
        if provider == "gemini":
            return self.test_connection(trackers[key_id - 1].key)
        return self.test_provider_connection(provider, trackers[key_id - 1].key)

    def test_connection(self, test_key: Optional[str] = None) -> Dict[str, Any]:
        return self.test_provider_connection("gemini", test_key)

    def test_provider_connection(self, provider: str, test_key: Optional[str] = None) -> Dict[str, Any]:
        config = PROVIDER_CONFIGS.get(provider)
        if not config:
            return {"success": False, "error": f"Provider {provider} không tồn tại."}

        key_to_use = test_key.strip() if isinstance(test_key, str) and test_key.strip() else None
        if not key_to_use:
            tracker = self._get_next_tracker(provider)
            if not tracker:
                return {
                    "success": False,
                    "error": f"Chưa có API key nào cho {config['name']}."
                }
            key_to_use = tracker.key

        masked = f"{key_to_use[:6]}...{key_to_use[-4:]}" if len(key_to_use) >= 12 else "***"
        start_time = time.time()

        if provider == "gemini":
            payload = {
                "contents": [
                    {
                        "role": "user",
                        "parts": [{"text": "Reply with only the word: OK"}]
                    }
                ],
                "generationConfig": {
                    "maxOutputTokens": 20,
                    "temperature": 0.1
                }
            }
            last_error = None
            models_to_try = dict.fromkeys([self.active_models.get("gemini", "gemini-3.1-flash-lite"), *self.models_priority])
            deadline = time.monotonic() + AI_ATTEMPT_TIMEOUT
            for model in models_to_try:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    break
                url = f"{GEMINI_API_BASE}/{model}:generateContent"
                try:
                    with httpx.Client(timeout=remaining) as client:
                        resp = client.post(
                            url,
                            json=payload,
                            headers={"Content-Type": "application/json", "x-goog-api-key": key_to_use},
                        )
                    elapsed = round((time.time() - start_time) * 1000)
                    if resp.status_code == 200:
                        data = resp.json()
                        candidates = data.get("candidates") or []
                        parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
                        txt = "\n".join(
                            part["text"].strip()
                            for part in parts
                            if isinstance(part, dict) and not part.get("thought")
                            and isinstance(part.get("text"), str) and part["text"].strip()
                        )
                        if not txt:
                            last_error = "Google Gemini không trả về nội dung kiểm thử."
                            continue
                        return {
                            "success": True,
                            "provider": "gemini",
                            "model": model,
                            "latency_ms": elapsed,
                            "reply": txt.strip(),
                            "masked_key": masked,
                            "message": f"Kết nối Google Gemini thành công ({model}, {elapsed}ms)!"
                        }
                    elif resp.status_code == 429:
                        last_error = "Lỗi 429: Rate limit / Quota exceeded"
                        break
                    elif resp.status_code == 400:
                        last_error = "Lỗi 400: Yêu cầu không hợp lệ"
                        break
                    elif resp.status_code in (401, 403):
                        last_error = f"Lỗi {resp.status_code}: Gemini từ chối API key hoặc quyền truy cập."
                        break
                    else:
                        last_error = f"Lỗi HTTP {resp.status_code}"
                        if resp.status_code != 404:
                            break
                except Exception as e:
                    logger.warning("[GeminiPool] Gemini test connection failed (%s)", type(e).__name__)
                    last_error = f"Không thể kết nối đến Google Gemini API ({type(e).__name__})"
                    break

            return {
                "success": False,
                "provider": "gemini",
                "masked_key": masked,
                "error": last_error or "Không thể kết nối đến Google Gemini API"
            }

        else:
            # Groq and OpenRouter
            model = self.active_models.get(provider, config["default_model"])
            headers = {
                "Authorization": f"Bearer {key_to_use}",
                "Content-Type": "application/json"
            }
            if provider == "openrouter":
                headers["HTTP-Referer"] = public_base_url()
                headers["X-Title"] = "TOEIC Master AI"

            payload = {
                "model": model,
                "messages": [
                    {"role": "user", "content": "Reply with only the word: OK"}
                ],
                "max_tokens": 128,
                "temperature": 0.1
            }

            try:
                with httpx.Client(timeout=AI_ATTEMPT_TIMEOUT) as client:
                    resp = client.post(config["base_url"], json=payload, headers=headers)
                elapsed = round((time.time() - start_time) * 1000)
                if resp.status_code == 200:
                    data = resp.json()
                    choices = data.get("choices") or []
                    txt = (choices[0].get("message", {}).get("content") or "").strip() if choices else ""
                    if not txt:
                        return {
                            "success": False,
                            "provider": provider,
                            "masked_key": masked,
                            "error": f"{config['name']} không trả về nội dung kiểm thử.",
                        }
                    return {
                        "success": True,
                        "provider": provider,
                        "model": model,
                        "latency_ms": elapsed,
                        "reply": txt.strip(),
                        "masked_key": masked,
                        "message": f"Kết nối {config['name']} thành công ({model}, {elapsed}ms)!"
                    }
                elif resp.status_code == 429:
                    return {
                        "success": False,
                        "provider": provider,
                        "masked_key": masked,
                        "error": f"Lỗi 429: Rate limit / Hết hạn mức lượt gọi của {config['name']}"
                    }
                elif resp.status_code == 401 or resp.status_code == 403:
                    return {
                        "success": False,
                        "provider": provider,
                        "masked_key": masked,
                        "error": f"Lỗi {resp.status_code}: API key không hợp lệ hoặc không có quyền truy cập."
                    }
                elif resp.status_code == 404:
                    return {
                        "success": False,
                        "provider": provider,
                        "masked_key": masked,
                        "error": f"Lỗi 404: Model {model} hiện không khả dụng trên {config['name']}.",
                    }
                else:
                    return {
                        "success": False,
                        "provider": provider,
                        "masked_key": masked,
                        "error": f"Lỗi HTTP {resp.status_code}"
                    }
            except Exception as e:
                logger.warning("[GeminiPool] Provider %s test connection failed (%s)", provider, type(e).__name__)
                return {
                    "success": False,
                    "provider": provider,
                    "masked_key": masked,
                    "error": f"Lỗi kết nối {config['name']} ({type(e).__name__})"
                }

gemini_pool = GeminiPoolService(persist_metrics=True)
ai_pool = gemini_pool

