from __future__ import annotations

from pathlib import Path
from typing import Dict, List

from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BASE_DIR.parent
ENV_FILE_PATH = PROJECT_ROOT / ".env"
DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = DATA_DIR / "uploads"
DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE_PATH),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "LinkedIn AI Growth Agent"
    app_env: str = "development"
    secret_key: str = "dev-local-secret-change-in-production-32bytes"
    encryption_key: str = ""
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    database_url: str = f"sqlite:///{(DATA_DIR / 'linkedin_agent.db').as_posix()}"

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_embedding_model: str = "text-embedding-004"

    linkedin_client_id: str = ""
    linkedin_client_secret: str = ""
    linkedin_redirect_uri: str = "http://localhost:8001/api/v1/linkedin/callback"
    linkedin_api_version: str = "202601"
    linkedin_scopes: str = "openid profile email w_member_social"

    default_timezone: str = "Asia/Kolkata"
    max_upload_mb: int = 8
    rate_limit_per_minute: int = 120

    @property
    def cors_origins(self) -> List[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")


_settings_instance: Settings | None = None


def get_settings() -> Settings:
    global _settings_instance
    if _settings_instance is None:
        _settings_instance = Settings()
    return _settings_instance


def reload_settings() -> Settings:
    global _settings_instance
    _settings_instance = Settings()
    return _settings_instance


def update_env_values(updates: Dict[str, str]) -> Settings:
    """Persist user-provided integration keys into local .env and reload settings."""
    existing_lines: List[str] = []
    if ENV_FILE_PATH.exists():
        existing_lines = ENV_FILE_PATH.read_text(encoding="utf-8").splitlines()

    parsed: Dict[str, str] = {}
    order: List[str] = []
    for line in existing_lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        key = k.strip()
        parsed[key] = v.strip()
        order.append(key)

    for k, v in updates.items():
        clean_val = v.replace("\r", "").replace("\n", "").strip()
        if clean_val:
            parsed[k] = clean_val
            if k not in order:
                order.append(k)

    out_lines = [f"{k}={parsed[k]}" for k in order if k in parsed]
    ENV_FILE_PATH.write_text("\n".join(out_lines) + "\n", encoding="utf-8")
    return reload_settings()
