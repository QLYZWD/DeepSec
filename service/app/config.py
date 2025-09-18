from pydantic import BaseSettings, Field
from typing import Optional


class Settings(BaseSettings):
    llm_base_url: str = Field("https://api.openai.com/v1", env="LLM_BASE_URL")
    llm_api_key: str = Field("", env="LLM_API_KEY")
    llm_model: str = Field("gpt-4o-mini", env="LLM_MODEL")
    server_host: str = Field("0.0.0.0", env="SERVER_HOST")
    server_port: int = Field(8000, env="SERVER_PORT")
    log_level: str = Field("INFO", env="LOG_LEVEL")

    class Config:
        env_file = ".env"
        case_sensitive = False


settings = Settings()