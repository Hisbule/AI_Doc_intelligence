import os
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    DATABASE_URL: str = "sqlite:///./docintel.db"
    REDIS_URL: str = "redis://localhost:6379/0"
    USE_CELERY: bool = False

    LLM_PROVIDER: str = "heuristic"  # gemini | openai | groq | heuristic
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "llama-3.3-70b-versatile"

    UPLOAD_DIR: str = "./uploads"
    MAX_FILE_SIZE_MB: int = 100
    API_KEY: str = ""  # Optional header auth (X-API-Key) if non-empty
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173"
    EMBEDDING_DIM: int = 256


settings = Settings()
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
