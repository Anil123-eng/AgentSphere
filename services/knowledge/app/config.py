from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    service_name: str = "agentsphere-knowledge"
    environment: str = "development"
    log_level: str = "info"
    knowledge_service_token: str = "local-knowledge-service-token"
    max_document_characters: int = 2_000_000
    request_timeout_seconds: float = 30.0


@lru_cache
def get_settings() -> Settings:
    return Settings()
