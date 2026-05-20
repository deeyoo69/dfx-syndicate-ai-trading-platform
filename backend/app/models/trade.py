from datetime import datetime, timezone
import enum
from sqlalchemy import String, Float, Integer, DateTime, Enum, Text, Boolean
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

def utc_now():
    return datetime.now(timezone.utc)

class MarketType(str, enum.Enum):
    CRYPTO = "CRYPTO"
    FOREX = "FOREX"
    POLYMARKET = "POLYMARKET"

class TradeStatus(str, enum.Enum):
    PENDING = "PENDING"
    OPEN = "OPEN"
    CLOSED = "CLOSED"
    CANCELLED = "CANCELLED"

class Trade(Base):
    __tablename__ = "trades"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    
    market_type: Mapped[MarketType] = mapped_column(Enum(MarketType, name="market_type"), nullable=False)
    symbol: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    strategy: Mapped[str] = mapped_column(String(20), default="intraday", server_default="intraday", nullable=False, index=True)
    direction: Mapped[str] = mapped_column(String(10), nullable=False) # BUY/SELL or YES/NO
    
    # Pricing info
    entry_price: Mapped[float] = mapped_column(Float, nullable=False)
    stop_loss: Mapped[float] = mapped_column(Float, nullable=True)
    take_profit: Mapped[float] = mapped_column(Float, nullable=True)
    take_profit_2: Mapped[float] = mapped_column(Float, nullable=True)
    
    # Sizing info
    size: Mapped[float] = mapped_column(Float, nullable=False) # Lots for forex, Amount for Crypto/Polymarket
    
    # Result
    exit_price: Mapped[float] = mapped_column(Float, nullable=True)
    exit_reason: Mapped[str] = mapped_column(String(50), nullable=True) # HIT TP1, HIT TP2, SL HIT
    pnl: Mapped[float] = mapped_column(Float, nullable=True)
    
    status: Mapped[TradeStatus] = mapped_column(Enum(TradeStatus, name="trade_status"), default=TradeStatus.PENDING, nullable=False)
    
    # MT5 / Exchange Mapping
    external_id: Mapped[str] = mapped_column(String(100), nullable=True, index=True) # MT5 Ticket
    
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

class Signal(Base):
    __tablename__ = "signals"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    market_type: Mapped[MarketType] = mapped_column(Enum(MarketType, name="market_type"), nullable=False)
    symbol: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    strategy: Mapped[str] = mapped_column(String(20), default="intraday", server_default="intraday", nullable=False, index=True)
    bias: Mapped[str] = mapped_column(String(10), nullable=False)
    confidence: Mapped[int] = mapped_column(Integer, nullable=False)
    
    # Locked Levels for Persistence
    entry_price: Mapped[float] = mapped_column(Float, nullable=True)
    stop_loss: Mapped[float] = mapped_column(Float, nullable=True)
    take_profit: Mapped[float] = mapped_column(Float, nullable=True)
    take_profit_2: Mapped[float] = mapped_column(Float, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    
    reasoning: Mapped[str] = mapped_column(Text, nullable=True)
    entry_zone: Mapped[str] = mapped_column(String(100), nullable=True)
    
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
