from __future__ import annotations

from datetime import datetime, timezone
from hashlib import sha1
from typing import Any, Dict, Literal, Optional

from pydantic import BaseModel, Field


SignalAction = Literal["WAIT", "BUY", "SELL"]
SignalSourceEngine = Literal["foolfx_primary", "dfx_legacy"]


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(value: datetime | str | None) -> str:
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()
    if value:
        return str(value)
    return utc_now().isoformat()


def deterministic_signal_id(
    *,
    symbol: str,
    strategy: str,
    candle_time: datetime | str | None,
    action: str,
    setup_type: str,
    source_engine: str,
) -> str:
    raw = "|".join(
        [
            str(symbol or "").upper().replace("/", ""),
            str(strategy or "").lower(),
            _iso(candle_time),
            str(action or "WAIT").upper(),
            str(setup_type or "unknown").lower(),
            str(source_engine or "").lower(),
        ]
    )
    digest = sha1(raw.encode("utf-8")).hexdigest()[:14]
    return f"sig_{digest}"


class SignalDecision(BaseModel):
    signal_id: str = ""
    action: SignalAction = "WAIT"
    symbol: str
    strategy: str
    confidence: int = Field(default=0, ge=0, le=100)
    score: int = Field(default=0, ge=0, le=100)
    reason: str = ""
    entry: Optional[float] = None
    sl: Optional[float] = None
    tp1: Optional[float] = None
    tp2: Optional[float] = None
    tp3: Optional[float] = None
    rr: Optional[float] = None
    setup_type: str = "wait"
    timeframe_context: Dict[str, Any] = Field(default_factory=dict)
    trend_bias: Dict[str, Any] = Field(default_factory=dict)
    liquidity_context: Dict[str, Any] = Field(default_factory=dict)
    smc_context: Dict[str, Any] = Field(default_factory=dict)
    invalidation: str = ""
    source_engine: SignalSourceEngine
    candle_time: datetime = Field(default_factory=utc_now)
    created_at: datetime = Field(default_factory=utc_now)
    raw_context: Optional[Dict[str, Any]] = None

    def ensure_signal_id(self) -> "SignalDecision":
        if not self.signal_id:
            self.signal_id = deterministic_signal_id(
                symbol=self.symbol,
                strategy=self.strategy,
                candle_time=self.candle_time,
                action=self.action,
                setup_type=self.setup_type,
                source_engine=self.source_engine,
            )
        return self

    @property
    def material_fingerprint(self) -> str:
        raw = "|".join(
            [
                self.action,
                str(round(float(self.confidence or 0) / 5) * 5),
                self.setup_type,
                str(self.entry),
                str(self.sl),
                str(self.tp1),
                str(self.tp2),
                str(self.tp3),
                str(self.rr),
            ]
        )
        return sha1(raw.encode("utf-8")).hexdigest()

    def to_analysis_payload(self) -> Dict[str, Any]:
        self.ensure_signal_id()
        status = "WAIT" if self.action == "WAIT" else "ACTIVE"
        return {
            "signal_id": self.signal_id,
            "signal_unique_key": self.signal_id,
            "symbol": self.symbol,
            "strategy": self.strategy,
            "bias": self.action,
            "direction": self.action,
            "confidence": int(self.confidence or 0),
            "score": int(self.score or 0),
            "confluence_score": int(self.score or self.confidence or 0),
            "price": self.entry,
            "entry_price": self.entry,
            "sl": self.sl,
            "tp": self.tp1,
            "tp1": self.tp1,
            "tp2": self.tp2,
            "tp3": self.tp3,
            "rr": self.rr,
            "rr_value": self.rr,
            "reasoning": self.reason,
            "reason": self.reason,
            "setup_type": self.setup_type,
            "timeframe_context": self.timeframe_context,
            "trend_bias": self.trend_bias,
            "liquidity_context": self.liquidity_context,
            "smc_context": self.smc_context,
            "invalidation": self.invalidation,
            "source_engine": self.source_engine,
            "candle_time": _iso(self.candle_time),
            "created_at": _iso(self.created_at),
            "raw_context": self.raw_context or {},
            "lifecycle_status": status,
            "is_locked": False,
            "material_fingerprint": self.material_fingerprint,
        }
