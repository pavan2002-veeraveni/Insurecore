from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "InsureCore Analytics and Calculation Service"
    app_env: str = "local"
    analytics_internal_api_key: str = "dev_internal_key"
    database_url: str | None = None


settings = Settings()
