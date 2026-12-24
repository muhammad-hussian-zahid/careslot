from functools import lru_cache

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_DEV_JWT_SECRET = "development-only-change-me"


class Settings(BaseSettings):
    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:54322/postgres"
    jwt_secret: str = DEFAULT_DEV_JWT_SECRET
    access_token_minutes: int = 15
    refresh_token_days: int = 14
    frontend_origin: str = "http://localhost:3000"
    environment: str = "development"
    db_pool_size: int = 5
    db_max_overflow: int = 10
    db_pool_timeout: int = 30
    db_pool_recycle: int = 1800
    clinic_timezone: str = "Asia/Karachi"
    # Shared with the Next.js BFF. When set, the API trusts the client IP the BFF forwards in
    # X-Forwarded-For (for rate limiting) only on requests carrying this secret. Empty = never trust it.
    proxy_shared_secret: str = ""
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @model_validator(mode="after")
    def validate_runtime_settings(self) -> "Settings":
        if self.access_token_minutes < 1 or self.refresh_token_days < 1:
            raise ValueError("Token lifetimes must be at least 1 unit")
        if self.environment.strip().lower() == "production":
            if self.jwt_secret == DEFAULT_DEV_JWT_SECRET or len(self.jwt_secret) < 32:
                raise ValueError("JWT_SECRET must be at least 32 characters and not the development default in production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()