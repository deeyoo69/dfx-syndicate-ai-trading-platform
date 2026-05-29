from pathlib import Path

from dotenv import load_dotenv
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[3]
ENV_FILES = (
    ROOT_DIR / ".env.local",
    ROOT_DIR / ".env",
    ROOT_DIR / "backend" / ".env",
)

for env_file in ENV_FILES:
    load_dotenv(env_file, override=False)

class Settings(BaseSettings):
    PROJECT_NAME: str = "DFX Syndicate"
    DATABASE_URL: str = ""
    SUPABASE_DATABASE_URL: str = ""
    SUPABASE_DB_URL: str = ""
    SQLITE_DATABASE_URL: str = "sqlite+aiosqlite:///./atlas_trades.db"
    
    # MetaTrader 5 Settings
    MT5_LOGIN: int = 0
    MT5_PASSWORD: str = ""
    MT5_SERVER: str = ""
    AUTO_EXECUTE: bool = False
    REQUIRE_MANUAL_ARM: bool = True
    LOT_SIZE: float = 1.0

    SIGNAL_ENGINE_MODE: str = "foolfx_primary"
    ALLOW_FOOLFX_PRIMARY_EXECUTION: bool = False
    MT5_ORDER_SEND_ENABLED: bool = False
    BACKEND_TRADING_ENABLED: bool = False
    ALLOW_REAL_ORDER_SEND: bool = False


    @property
    def signal_engine_mode_normalized(self) -> str:
        value = str(self.SIGNAL_ENGINE_MODE or "").strip().lower()
        return value if value in {"foolfx_primary", "dfx_legacy"} else "foolfx_primary"

    @property
    def effective_database_url(self) -> str:
        return (
            self.DATABASE_URL
            or self.SUPABASE_DATABASE_URL
            or self.SUPABASE_DB_URL
            or self.SQLITE_DATABASE_URL
        )

    @property
    def using_supabase(self) -> bool:
        return bool(self.DATABASE_URL or self.SUPABASE_DATABASE_URL or self.SUPABASE_DB_URL)
    
    model_config = SettingsConfigDict(
        env_file=tuple(str(path) for path in ENV_FILES),
        extra="ignore",
    )

settings = Settings()
