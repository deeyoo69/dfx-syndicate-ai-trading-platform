from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional

from app.signal_engine.signal_decision import SignalDecision


def _cell(rate: Any, index: int, name: str, default: float = 0.0) -> float:
    if isinstance(rate, dict):
        return float(rate.get(name, default) or default)
    try:
        return float(rate[index] or default)
    except Exception:
        return default


def _time_cell(rate: Any) -> datetime:
    value = rate.get("time") if isinstance(rate, dict) else (rate[0] if rate else None)
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    try:
        numeric = float(value)
        if numeric > 10_000_000_000:
            numeric = numeric / 1000
        return datetime.fromtimestamp(numeric, tz=timezone.utc)
    except Exception:
        return datetime.now(timezone.utc)


def _closes(rates: Iterable[Any]) -> List[float]:
    return [_cell(rate, 4, "close") for rate in rates]


def _highs(rates: Iterable[Any]) -> List[float]:
    return [_cell(rate, 2, "high") for rate in rates]


def _lows(rates: Iterable[Any]) -> List[float]:
    return [_cell(rate, 3, "low") for rate in rates]


def _round_price(symbol: str, price: Optional[float]) -> Optional[float]:
    if price is None:
        return None
    normalized = symbol.upper().replace("/", "")
    if "BTC" in normalized:
        digits = 0
    elif normalized in {"US100", "NAS100", "USTEC"}:
        digits = 1
    elif normalized.endswith("JPY"):
        digits = 3
    elif len(normalized) == 6 and normalized.isalpha():
        digits = 5
    else:
        digits = 2
    return round(float(price), digits)


class _SMCDetector:
    def __init__(self, window: int = 5):
        self.window = max(2, int(window))

    def find_swing_highs(self, prices: List[float]) -> List[int]:
        return [
            i
            for i in range(self.window, len(prices) - self.window)
            if prices[i] == max(prices[i - self.window : i + self.window + 1])
        ]

    def find_swing_lows(self, prices: List[float]) -> List[int]:
        return [
            i
            for i in range(self.window, len(prices) - self.window)
            if prices[i] == min(prices[i - self.window : i + self.window + 1])
        ]

    def analyze(self, prices: List[float]) -> Dict[str, Any]:
        if len(prices) < self.window * 2 + 1:
            return {
                "trend": "neutral",
                "bos": False,
                "choch": False,
                "last_high": None,
                "last_low": None,
                "description": "Insufficient SMC candles.",
            }

        high_indices = self.find_swing_highs(prices)
        low_indices = self.find_swing_lows(prices)
        highs = [prices[i] for i in high_indices]
        lows = [prices[i] for i in low_indices]
        current = prices[-1]
        last_high = highs[-1] if highs else None
        last_low = lows[-1] if lows else None

        trend = "neutral"
        if len(highs) >= 2 and len(lows) >= 2:
            if highs[-1] > highs[-2] and lows[-1] > lows[-2]:
                trend = "bullish"
            elif highs[-1] < highs[-2] and lows[-1] < lows[-2]:
                trend = "bearish"

        bos = bool((trend == "bullish" and last_high and current > last_high) or (trend == "bearish" and last_low and current < last_low))
        choch = bool((trend == "bullish" and last_low and current < last_low) or (trend == "bearish" and last_high and current > last_high))
        if bos:
            description = f"{trend.title()} BOS detected."
        elif choch:
            description = "CHOCH detected against persisted bias."
        else:
            description = "Structure is ranging or still building."

        return {
            "trend": trend,
            "bos": bos,
            "choch": choch,
            "last_high": last_high,
            "last_low": last_low,
            "description": description,
            "highs_count": len(highs),
            "lows_count": len(lows),
        }


class _LiquidityDetector:
    def __init__(self, tolerance_percent: float = 0.05):
        self.tolerance_percent = tolerance_percent

    def pools(self, prices: List[float], highs: List[int], lows: List[int]) -> Dict[str, Any]:
        pools = {
            "buy_side": [{"price": prices[i], "index": i, "type": "swing_high"} for i in highs[-5:]],
            "sell_side": [{"price": prices[i], "index": i, "type": "swing_low"} for i in lows[-5:]],
        }
        for source, target, label in ((highs, "buy_side", "equal_highs"), (lows, "sell_side", "equal_lows")):
            for i in range(len(source)):
                for j in range(i + 1, len(source)):
                    p1 = prices[source[i]]
                    p2 = prices[source[j]]
                    if p1 and abs(p1 - p2) / p1 <= self.tolerance_percent / 100:
                        pools[target].append({"price": (p1 + p2) / 2, "indices": [source[i], source[j]], "type": label})
        return pools

    def sweep_reclaim(self, closes: List[float], highs: List[float], lows: List[float], pools: Dict[str, Any]) -> Dict[str, Any]:
        if len(closes) < 3:
            return {"sweep_detected": False, "type": None, "direction": None, "description": "Insufficient liquidity candles."}

        close = closes[-1]
        recent_high = max(highs[-3:])
        recent_low = min(lows[-3:])
        for pool in pools.get("buy_side", []):
            level = float(pool["price"])
            if recent_high > level and close < level:
                return {
                    "sweep_detected": True,
                    "type": "buy_side_sweep_reclaim",
                    "direction": "SELL",
                    "level": level,
                    "description": f"Buy-side liquidity swept and reclaimed below {level:.5f}.",
                }
        for pool in pools.get("sell_side", []):
            level = float(pool["price"])
            if recent_low < level and close > level:
                return {
                    "sweep_detected": True,
                    "type": "sell_side_sweep_reclaim",
                    "direction": "BUY",
                    "level": level,
                    "description": f"Sell-side liquidity swept and reclaimed above {level:.5f}.",
                }
        return {"sweep_detected": False, "type": None, "direction": None, "description": "No sweep plus reclaim."}


class _RiskEngine:
    min_rr = {"scalping": 1.5, "intraday": 2.0, "swing": 3.0}

    def calculate(self, symbol: str, strategy: str, action: str, entry: float, support: float, resistance: float, atr: float) -> Dict[str, Any]:
        if entry <= 0 or action not in {"BUY", "SELL"}:
            return {"valid": False, "reason": "No executable direction."}
        min_rr = self.min_rr.get(strategy, 1.5)
        buffer_mult = 0.2 if strategy == "scalping" else 0.5 if strategy == "intraday" else 1.0
        atr_buffer = max(atr * buffer_mult, entry * 0.0002)
        if action == "BUY":
            sl = min(support, entry * 0.999) - atr_buffer
            risk = entry - sl
            tp1 = max(resistance, entry + risk * min_rr)
            reward = tp1 - entry
        else:
            sl = max(resistance, entry * 1.001) + atr_buffer
            risk = sl - entry
            tp1 = min(support, entry - risk * min_rr)
            reward = entry - tp1
        if risk <= 0 or reward <= 0:
            return {"valid": False, "reason": "Invalid risk or reward geometry."}
        rr = reward / risk
        if rr < min_rr:
            return {"valid": False, "reason": f"RR {rr:.2f} below minimum {min_rr:.2f}."}
        return {
            "valid": True,
            "entry": _round_price(symbol, entry),
            "sl": _round_price(symbol, sl),
            "tp1": _round_price(symbol, tp1),
            "tp2": _round_price(symbol, entry + reward * 1.5 if action == "BUY" else entry - reward * 1.5),
            "tp3": _round_price(symbol, entry + reward * 2.0 if action == "BUY" else entry - reward * 2.0),
            "rr": round(rr, 2),
            "min_rr": min_rr,
        }


class _ConfidenceEngine:
    def score(
        self,
        *,
        liquidity_quality: float,
        bos_strength: float,
        displacement_quality: float,
        candle_confirmation: bool,
        momentum_alignment: bool,
        htf_alignment: bool,
        volatility_quality: float,
    ) -> int:
        weighted = (
            liquidity_quality * 0.20
            + bos_strength * 0.15
            + displacement_quality * 0.15
            + (1.0 if candle_confirmation else 0.0) * 0.10
            + (1.0 if momentum_alignment else 0.0) * 0.15
            + (1.0 if htf_alignment else 0.0) * 0.15
            + volatility_quality * 0.10
        )
        final = int(weighted * 100)
        if candle_confirmation and momentum_alignment and htf_alignment:
            final = max(final, 70)
        return min(max(final, 0), 100)


class _BiasState:
    def __init__(self) -> None:
        self._state: Dict[str, str] = {}

    def persist(self, key: str, new_bias: str, choch: bool) -> str:
        previous = self._state.get(key)
        if new_bias in {"bullish", "bearish"}:
            if previous and previous != new_bias and not choch:
                return previous
            self._state[key] = new_bias
            return new_bias
        return previous or "neutral"


class FoolfxPrimaryEngine:
    def __init__(self) -> None:
        self.smc_bias = _SMCDetector(window=5)
        self.smc_execution = _SMCDetector(window=3)
        self.liquidity = _LiquidityDetector()
        self.risk = _RiskEngine()
        self.confidence = _ConfidenceEngine()
        self.bias_state = _BiasState()

    def analyze(
        self,
        *,
        symbol: str,
        strategy: str,
        bias_rates: List[Any],
        zone_rates: List[Any],
        trigger_rates: List[Any],
        current_price: float,
        timeframe_context: Optional[Dict[str, Any]] = None,
    ) -> SignalDecision:
        created = datetime.now(timezone.utc)
        if not bias_rates or not zone_rates or not trigger_rates or current_price <= 0:
            return self._wait(symbol, strategy, "WAIT: MT5 OHLC/live price unavailable for FOOLFX primary.", created, timeframe_context)

        bias_closes = _closes(bias_rates)
        zone_closes = _closes(zone_rates)
        trigger_closes = _closes(trigger_rates)
        trigger_highs = _highs(trigger_rates)
        trigger_lows = _lows(trigger_rates)
        
        # HARD GUARD: Entry/SL/TP locked levels are calculated from trigger_closes[-2] (last completed candle close)
        # If we have fewer than 2 closed candles, we cannot lock levels - fail safe
        if len(trigger_closes) < 2:
            return self._wait(symbol, strategy, "WAIT: insufficient trigger closed candles (need >= 2 for level locking from completed candle close).", created, timeframe_context)
        
        if len(trigger_closes) < 10 or len(zone_closes) < 10 or len(bias_closes) < 10:
            return self._wait(symbol, strategy, "WAIT: insufficient closed candles for FOOLFX primary validation.", created, timeframe_context)

        bias_smc = self.smc_bias.analyze(bias_closes)
        exec_smc = self.smc_execution.analyze(trigger_closes)
        persisted_bias = self.bias_state.persist(f"{symbol.upper()}:{strategy}", bias_smc.get("trend", "neutral"), bool(bias_smc.get("choch")))
        high_indices = self.smc_execution.find_swing_highs(trigger_closes)
        low_indices = self.smc_execution.find_swing_lows(trigger_closes)
        pools = self.liquidity.pools(trigger_closes, high_indices, low_indices)
        sweep = self.liquidity.sweep_reclaim(trigger_closes, trigger_highs, trigger_lows, pools)

        zone_highs = _highs(zone_rates)
        zone_lows = _lows(zone_rates)
        support = min(zone_lows[-20:])
        resistance = max(zone_highs[-20:])
        atr = max(trigger_highs[-14:]) - min(trigger_lows[-14:]) if len(trigger_highs) >= 14 else max(current_price * 0.001, 0.00001)
        atr = max(atr * 0.2, current_price * 0.0002)
        recent_range = max(trigger_highs[-3:]) - min(trigger_lows[-3:])
        pinched = recent_range < current_price * 0.001
        returns = [abs(zone_closes[i] - zone_closes[i - 1]) / max(abs(zone_closes[i - 1]), 1e-9) for i in range(max(1, len(zone_closes) - 5), len(zone_closes))]
        volatility = sum(returns) / len(returns) if returns else 0.0
        volatility_quality = min(max(volatility / 0.0003, 0.0), 1.0)

        action = "WAIT"
        setup_type = "wait"
        reasons = [
            f"HTF bias={persisted_bias}",
            f"pinched={pinched}",
            sweep.get("description", ""),
            exec_smc.get("description", ""),
        ]
        near_support = current_price <= support + atr
        near_resistance = current_price >= resistance - atr

        if persisted_bias == "bullish" and pinched and near_support:
            action, setup_type = "BUY", "pinched_support_reclaim"
        elif persisted_bias == "bearish" and pinched and near_resistance:
            action, setup_type = "SELL", "pinched_resistance_reclaim"
        elif persisted_bias == "neutral" and pinched and near_support:
            action, setup_type = "BUY", "range_support_pinched"
        elif persisted_bias == "neutral" and pinched and near_resistance:
            action, setup_type = "SELL", "range_resistance_pinched"

        if sweep.get("direction") in {"BUY", "SELL"} and action == "WAIT" and pinched:
            action = str(sweep["direction"])
            setup_type = str(sweep["type"] or "liquidity_sweep_reclaim")
        elif sweep.get("direction") in {"BUY", "SELL"} and action != "WAIT" and sweep.get("direction") != action:
            return self._wait(symbol, strategy, "WAIT: liquidity reclaim conflicts with HTF/pinched direction.", created, timeframe_context, bias_smc, exec_smc, sweep)

        htf_alignment = (action == "BUY" and persisted_bias in {"bullish", "neutral"}) or (action == "SELL" and persisted_bias in {"bearish", "neutral"})
        momentum_alignment = (action == "BUY" and trigger_closes[-1] >= trigger_closes[-3]) or (action == "SELL" and trigger_closes[-1] <= trigger_closes[-3])
        bos_strength = 1.0 if exec_smc.get("bos") else 0.6 if exec_smc.get("choch") else 0.35
        liquidity_quality = 1.0 if sweep.get("sweep_detected") else 0.55 if (near_support or near_resistance) else 0.25
        displacement = min(abs(trigger_closes[-1] - trigger_closes[-3]) / max(atr, 1e-9), 1.0)
        score = self.confidence.score(
            liquidity_quality=liquidity_quality,
            bos_strength=bos_strength,
            displacement_quality=displacement,
            candle_confirmation=pinched,
            momentum_alignment=momentum_alignment,
            htf_alignment=htf_alignment,
            volatility_quality=volatility_quality,
        )

        if action == "WAIT":
            return self._wait(symbol, strategy, "WAIT: FOOLFX setup incomplete - " + "; ".join(filter(None, reasons)), created, timeframe_context, bias_smc, exec_smc, sweep, score)

        # PHASE 2C CRITICAL FIX: entry/SL/TP levels must be locked from the last
        # completed candle close, NOT from a live tick (current_price).
        # current_price is used only for market context (proximity, ATR fallback above).
        completed_close = float(trigger_closes[-2])
        risk = self.risk.calculate(symbol, strategy, action, completed_close, float(support), float(resistance), float(atr))
        if not risk.get("valid"):
            return self._wait(symbol, strategy, f"WAIT: {risk.get('reason')} - " + "; ".join(filter(None, reasons)), created, timeframe_context, bias_smc, exec_smc, sweep, score)

        candle_time = _time_cell(trigger_rates[-1])
        reason = f"{action}: FOOLFX {setup_type}; " + "; ".join(filter(None, reasons))
        decision = SignalDecision(
            action=action,
            symbol=symbol.upper().replace("/", ""),
            strategy=strategy,
            confidence=score,
            score=score,
            reason=reason,
            entry=risk["entry"],
            sl=risk["sl"],
            tp1=risk["tp1"],
            tp2=risk["tp2"],
            tp3=risk["tp3"],
            rr=risk["rr"],
            setup_type=setup_type,
            timeframe_context=timeframe_context or {},
            trend_bias={"m15_bias": persisted_bias, "raw_bias": bias_smc},
            liquidity_context={"sweep": sweep, "pools": pools},
            smc_context={"bias": bias_smc, "execution": exec_smc},
            invalidation=f"Invalid if price closes beyond SL {risk['sl']} or HTF bias flips with CHOCH.",
            source_engine="foolfx_primary",
            candle_time=candle_time,
            created_at=created,
            raw_context={
                "support": support,
                "resistance": resistance,
                "atr": atr,
                "pinched_proxy": pinched,
                "near_support": near_support,
                "near_resistance": near_resistance,
                "volatility": volatility,
                "min_rr": risk.get("min_rr"),
            },
        )
        return decision.ensure_signal_id()

    def _wait(
        self,
        symbol: str,
        strategy: str,
        reason: str,
        created: datetime,
        timeframe_context: Optional[Dict[str, Any]],
        bias_smc: Optional[Dict[str, Any]] = None,
        exec_smc: Optional[Dict[str, Any]] = None,
        sweep: Optional[Dict[str, Any]] = None,
        score: int = 0,
    ) -> SignalDecision:
        decision = SignalDecision(
            action="WAIT",
            symbol=symbol.upper().replace("/", ""),
            strategy=strategy,
            confidence=score,
            score=score,
            reason=reason,
            setup_type="wait",
            timeframe_context=timeframe_context or {},
            trend_bias=bias_smc or {},
            liquidity_context=sweep or {},
            smc_context={"bias": bias_smc or {}, "execution": exec_smc or {}},
            invalidation="No trade until FOOLFX confirmation stack is valid.",
            source_engine="foolfx_primary",
            candle_time=created,
            created_at=created,
            raw_context={},
        )
        return decision.ensure_signal_id()


foolfx_primary_engine = FoolfxPrimaryEngine()
