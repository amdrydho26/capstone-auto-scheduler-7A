from typing import List, Union
from pydantic import AnyHttpUrl, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "SIPMA - Sistem Informasi Penjadwalan Mata Kuliah Akademik"
    API_V1_STR: str = "/api/v1"
    
    DATABASE_URL: str = "sqlite:///./scheduler.db"
    
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://localhost:3000",
        "http://127.0.0.1:5173",
    ]
    
    SOLVER_TIME_LIMIT_SECONDS: int = 300
    SOLVER_WORKERS: int = 8
    
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="allow",
    )


settings = Settings()
