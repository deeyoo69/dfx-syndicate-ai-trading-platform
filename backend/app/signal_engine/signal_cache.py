from datetime import datetime, timezone
import logging
from typing import Dict, Optional, Tuple

logger = logging.getLogger("app.signal_engine.signal_cache")

class CachedSignalLevels:
    def __init__(
        self,
        symbol: str,
        strategy: str,
        magic_number: int,
        bias: str,
        entry: float,
        sl: float,
        tp: float,
        candle_time: datetime,
        signal_id: Optional[str] = None,
        created_at: Optional[datetime] = None,
        expires_at: Optional[datetime] = None,
    ):
        self.symbol = symbol.upper()
        self.strategy = strategy.lower()
        self.magic_number = int(magic_number)
        self.bias = bias.upper()
        self.entry = float(entry)
        self.sl = float(sl)
        self.tp = float(tp)
        self.candle_time = candle_time
        self.signal_id = signal_id
        self.created_at = created_at or datetime.now(timezone.utc)
        self.expires_at = expires_at

class SignalLevelCache:
    def __init__(self):
        self._cache: Dict[Tuple[str, str, int], CachedSignalLevels] = {}

    def get(self, symbol: str, strategy: str, magic_number: int) -> Optional[CachedSignalLevels]:
        key = (symbol.upper(), strategy.lower(), int(magic_number))
        return self._cache.get(key)

    def set(
        self,
        symbol: str,
        strategy: str,
        magic_number: int,
        bias: str,
        entry: float,
        sl: float,
        tp: float,
        candle_time: datetime,
        signal_id: Optional[str] = None,
        expires_at: Optional[datetime] = None,
    ) -> CachedSignalLevels:
        key = (symbol.upper(), strategy.lower(), int(magic_number))
        created_at = datetime.now(timezone.utc)
        item = CachedSignalLevels(
            symbol=symbol,
            strategy=strategy,
            magic_number=magic_number,
            bias=bias,
            entry=entry,
            sl=sl,
            tp=tp,
            candle_time=candle_time,
            signal_id=signal_id,
            created_at=created_at,
            expires_at=expires_at,
        )
        self._cache[key] = item
        logger.info(
            "[SIGNAL_CACHE] Locked levels | Key: %s | Bias: %s | Entry: %.5f | SL: %.5f | TP: %.5f | Candle Time: %s",
            f"{key[0]}:{key[1]}:{key[2]}", bias.upper(), entry, sl, tp, candle_time.isoformat()
        )
        return item

    def clear(self, symbol: str, strategy: str, magic_number: int, reason: str = "") -> bool:
        key = (symbol.upper(), strategy.lower(), int(magic_number))
        if key in self._cache:
            removed = self._cache.pop(key)
            logger.info(
                "[SIGNAL_CACHE] Released levels | Key: %s | Reason: %s | Was: Bias=%s, Entry=%.5f",
                f"{key[0]}:{key[1]}:{key[2]}", reason, removed.bias, removed.entry
            )
            return True
        return False

    def clear_all(self):
        self._cache.clear()
        logger.info("[SIGNAL_CACHE] Cleared all cached levels")

signal_level_cache = SignalLevelCache()
