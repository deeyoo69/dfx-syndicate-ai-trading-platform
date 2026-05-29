from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, time, timedelta, timezone
from enum import Enum
from typing import Optional

import numpy as np


JAKARTA_TZ = timezone(timedelta(hours=7))


class Regime(str, Enum):
    STRONG_TREND = "strong_trend"
    WEAK_TREND = "weak_trend"
    RANGING = "ranging"
    CHOPPY = "choppy"


@dataclass(frozen=True)
class StrategyConfig:
    tf_bias: str
    tf_zone: str
    tf_trigger: str
    magic: int
    risk_pct: float
    tp1_rr: float
    tp2_rr: float
    expiry_hours: int
    max_hold_hours: int = 0
    atr_min: float = 0.0
    atr_buffer_sl: float = 0.30
    max_spread: float = 5.0
    body_ratio_min: float = 0.60
    volume_multiplier: float = 1.20
    ob_lookback: int = 30
    ob_entry_zone_ratio: float = 1.0
    sl_min: float = 0.0
    sl_max: float = 0.0
    score_min: int = 65
    require_fvg_confluence: bool = False
    weekend_protection: bool = False
    overnight_be_required: bool = False
    force_close_at: Optional[str] = None
    force_close_friday: Optional[str] = None
    premarket_blackout: bool = False
    session_start: Optional[str] = None
    session_end: Optional[str] = None
    dxy_filter: bool = False
    eurusd_check: bool = False
    vix_proxy_filter: bool = False
    london_fix_blackout: Optional[tuple[str, str]] = None
    asia_range_min_usd: float = 0.0
    cooldown_sl_min: int = 0
    boe_preweek_swing_off: bool = False
    boe_week_lot_mult: float = 1.0
    weekend_lot_mult: float = 1.0
    earnings_blackout_h: int = 0
    earnings_blackout_swing_h: int = 0
    no_new_swing_after: Optional[str] = None


MATRIX: dict[str, dict[str, StrategyConfig]] = {
    "XAUUSD": {
        "scalping": StrategyConfig(
            tf_bias="M15", tf_zone="M5", tf_trigger="M1",
            magic=110101, risk_pct=0.50, tp1_rr=1.5, tp2_rr=2.0,
            expiry_hours=2, atr_min=0.8, atr_buffer_sl=0.15,
            max_spread=3.0, body_ratio_min=0.65,
            sl_min=8, sl_max=18, ob_lookback=20, score_min=65,
            session_start="14:00", session_end="24:00",
            dxy_filter=True, london_fix_blackout=("18:45", "19:30"),
        ),
        "intraday": StrategyConfig(
            tf_bias="H1", tf_zone="M15", tf_trigger="M5",
            magic=110102, risk_pct=0.65, tp1_rr=2.0, tp2_rr=3.0,
            expiry_hours=8, atr_min=5.0, atr_buffer_sl=0.30,
            max_spread=3.0, body_ratio_min=0.60,
            sl_min=15, sl_max=40, ob_lookback=30, score_min=65,
            cooldown_sl_min=90,
        ),
        "swing": StrategyConfig(
            tf_bias="H4", tf_zone="H1", tf_trigger="M15",
            magic=110103, risk_pct=0.80, tp1_rr=2.5, tp2_rr=4.0,
            expiry_hours=36, max_hold_hours=48, atr_min=12.0,
            atr_buffer_sl=0.50, max_spread=4.0, body_ratio_min=0.55,
            sl_min=25, sl_max=70, ob_lookback=50, score_min=65,
            require_fvg_confluence=True, asia_range_min_usd=8.0,
        ),
    },
    "BTCUSD": {
        "scalping": StrategyConfig(
            tf_bias="M15", tf_zone="M5", tf_trigger="M1",
            magic=120101, risk_pct=0.50, tp1_rr=1.5, tp2_rr=2.0,
            expiry_hours=2, atr_min=200.0, atr_buffer_sl=0.20,
            max_spread=15.0, body_ratio_min=0.65, volume_multiplier=1.50,
            sl_min=100, sl_max=400, ob_lookback=20, ob_entry_zone_ratio=0.50,
            score_min=65, weekend_lot_mult=0.60,
        ),
        "intraday": StrategyConfig(
            tf_bias="H1", tf_zone="M15", tf_trigger="M5",
            magic=120102, risk_pct=0.65, tp1_rr=2.0, tp2_rr=3.0,
            expiry_hours=8, atr_min=500.0, atr_buffer_sl=0.30,
            max_spread=20.0, body_ratio_min=0.60, volume_multiplier=1.40,
            sl_min=200, sl_max=800, ob_lookback=30, ob_entry_zone_ratio=0.60,
            score_min=65, weekend_lot_mult=0.60,
        ),
        "swing": StrategyConfig(
            tf_bias="H4", tf_zone="H1", tf_trigger="M15",
            magic=120103, risk_pct=0.80, tp1_rr=2.5, tp2_rr=4.0,
            expiry_hours=36, max_hold_hours=48, atr_min=1500.0,
            atr_buffer_sl=0.50, max_spread=25.0, body_ratio_min=0.55,
            volume_multiplier=1.30, sl_min=500, sl_max=1500,
            ob_lookback=50, score_min=65, weekend_lot_mult=0.60,
            no_new_swing_after="SAT_10:00",
        ),
    },
    "GBPUSD": {
        "scalping": StrategyConfig(
            tf_bias="M15", tf_zone="M5", tf_trigger="M1",
            magic=130101, risk_pct=0.50, tp1_rr=1.5, tp2_rr=2.0,
            expiry_hours=2, atr_min=5.0, atr_buffer_sl=0.15,
            max_spread=2.0, body_ratio_min=0.65,
            sl_min=8, sl_max=18, ob_lookback=20, score_min=65,
            session_start="14:00", session_end="22:00", eurusd_check=True,
        ),
        "intraday": StrategyConfig(
            tf_bias="H1", tf_zone="M15", tf_trigger="M5",
            magic=130102, risk_pct=0.65, tp1_rr=2.0, tp2_rr=3.0,
            expiry_hours=8, atr_min=20.0, atr_buffer_sl=0.30,
            max_spread=2.5, body_ratio_min=0.60,
            sl_min=15, sl_max=30, ob_lookback=30, score_min=65,
            eurusd_check=True, boe_week_lot_mult=0.75,
        ),
        "swing": StrategyConfig(
            tf_bias="H4", tf_zone="H1", tf_trigger="M15",
            magic=130103, risk_pct=0.80, tp1_rr=2.5, tp2_rr=4.0,
            expiry_hours=36, max_hold_hours=48, atr_min=50.0,
            atr_buffer_sl=0.50, max_spread=3.0, body_ratio_min=0.55,
            sl_min=25, sl_max=60, ob_lookback=50, score_min=65,
            eurusd_check=True, weekend_protection=True, boe_preweek_swing_off=True,
        ),
    },
    "US100": {
        "scalping": StrategyConfig(
            tf_bias="M15", tf_zone="M5", tf_trigger="M1",
            magic=140101, risk_pct=0.50, tp1_rr=1.5, tp2_rr=2.0,
            expiry_hours=2, atr_min=8.0, atr_buffer_sl=0.20,
            max_spread=3.0, body_ratio_min=0.65,
            sl_min=10, sl_max=35, ob_lookback=20, score_min=65,
            session_start="15:30", session_end="22:00",
            premarket_blackout=True, weekend_protection=True,
            vix_proxy_filter=True, earnings_blackout_h=1,
        ),
        "intraday": StrategyConfig(
            tf_bias="H1", tf_zone="M15", tf_trigger="M5",
            magic=140102, risk_pct=0.65, tp1_rr=2.0, tp2_rr=3.0,
            expiry_hours=8, atr_min=30.0, atr_buffer_sl=0.30,
            max_spread=3.0, body_ratio_min=0.60,
            sl_min=20, sl_max=60, ob_lookback=30, score_min=65,
            session_start="14:00", session_end="22:00", force_close_at="22:00",
            weekend_protection=True, vix_proxy_filter=True, earnings_blackout_h=1,
        ),
        "swing": StrategyConfig(
            tf_bias="H4", tf_zone="H1", tf_trigger="M15",
            magic=140103, risk_pct=0.80, tp1_rr=2.5, tp2_rr=4.0,
            expiry_hours=36, max_hold_hours=48, atr_min=80.0,
            atr_buffer_sl=0.50, max_spread=4.0, body_ratio_min=0.55,
            sl_min=40, sl_max=120, ob_lookback=50, score_min=65,
            session_start="14:00", session_end="22:00",
            force_close_friday="21:45", weekend_protection=True,
            overnight_be_required=True, vix_proxy_filter=True,
            earnings_blackout_swing_h=24,
        ),
    },
}


SESSION_RULES: dict[str, dict[str, list[tuple[time, time]]]] = {
    "XAUUSD": {
        "scalping": [(time(14, 0), time(23, 59))],
        "intraday": [(time(6, 0), time(23, 59))],
        "swing": [(time(0, 0), time(23, 59))],
    },
    "BTCUSD": {
        "scalping": [(time(0, 0), time(23, 59))],
        "intraday": [(time(0, 0), time(23, 59))],
        "swing": [(time(0, 0), time(23, 59))],
    },
    "GBPUSD": {
        "scalping": [(time(14, 0), time(22, 0))],
        "intraday": [(time(8, 0), time(23, 0))],
        "swing": [(time(6, 0), time(23, 59))],
    },
    "US100": {
        "scalping": [(time(15, 30), time(22, 0))],
        "intraday": [(time(14, 0), time(22, 30))],
        "swing": [(time(14, 0), time(22, 30))],
    },
}


REGIME_GATE = {
    Regime.STRONG_TREND: {"scalping": True, "intraday": True, "swing": True, "lot_mult": 1.00},
    Regime.WEAK_TREND: {"scalping": True, "intraday": True, "swing": True, "lot_mult": 0.80},
    Regime.RANGING: {"scalping": False, "intraday": False, "swing": True, "lot_mult": 0.60},
    Regime.CHOPPY: {"scalping": False, "intraday": False, "swing": False, "lot_mult": 0.00},
}


def normalize_symbol(symbol: str) -> str:
    value = symbol.upper().replace("/", "")
    for suffix in (".M", ".S", ".F", ".PRO", ".ECN", ".CASH"):
        if value.endswith(suffix):
            value = value[: -len(suffix)]
            break
    if value.endswith("I"):
        value = value[:-1]
    if value in {"NAS100", "USTEC"}:
        return "US100"
    return value


def get_config(symbol: str, strategy: str) -> Optional[StrategyConfig]:
    return MATRIX.get(normalize_symbol(symbol), {}).get((strategy or "intraday").lower())


def get_magic(symbol: str, strategy: str) -> int:
    cfg = get_config(symbol, strategy)
    if not cfg:
        raise ValueError(f"Magic number tidak ditemukan untuk {symbol}/{strategy}")
    return cfg.magic


def current_wib() -> datetime:
    return datetime.now(JAKARTA_TZ)


def is_in_time_window(now_time: time, start: time, end: time) -> bool:
    if start <= end:
        return start <= now_time <= end
    return now_time >= start or now_time <= end


def is_session_active(symbol: str, strategy: str, now: Optional[datetime] = None) -> bool:
    now_time = (now or current_wib()).time()
    windows = SESSION_RULES.get(normalize_symbol(symbol), {}).get((strategy or "intraday").lower(), [])
    return any(is_in_time_window(now_time, start, end) for start, end in windows)


def is_weekend(now: Optional[datetime] = None) -> bool:
    current = now or current_wib()
    return current.weekday() >= 5


def is_in_blackout(now: datetime, start_str: str, end_str: str) -> bool:
    start = parse_hhmm(start_str)
    end = parse_hhmm(end_str)
    return is_in_time_window(now.time(), start, end)


def parse_hhmm(value: str) -> time:
    hour, minute = value.split(":")
    if hour == "24":
        return time(23, 59)
    return time(int(hour), int(minute))


def estimate_session_quality(symbol: str, strategy: str, now: Optional[datetime] = None) -> float:
    return 0.9 if is_session_active(symbol, strategy, now) else 0.35


def candle_body_ratio(candle) -> float:
    high = float(candle[2])
    low = float(candle[3])
    if high <= low:
        return 0.0
    return abs(float(candle[4]) - float(candle[1])) / (high - low)


def true_ranges(rates: list) -> list[float]:
    if len(rates) < 2:
        return []
    ranges: list[float] = []
    prev_close = float(rates[0][4])
    for row in rates[1:]:
        high = float(row[2])
        low = float(row[3])
        ranges.append(max(high - low, abs(high - prev_close), abs(low - prev_close)))
        prev_close = float(row[4])
    return ranges


def atr_from_rates(rates: list, period: int = 14) -> float:
    ranges = true_ranges(rates)
    if not ranges:
        return 0.0
    window = ranges[-period:]
    return float(sum(window) / len(window))


def adx_from_rates(rates: list, period: int = 14) -> float:
    if len(rates) < period + 2:
        return 20.0

    plus_dm: list[float] = []
    minus_dm: list[float] = []
    trs: list[float] = []

    for prev, curr in zip(rates[:-1], rates[1:]):
        prev_high, prev_low, prev_close = float(prev[2]), float(prev[3]), float(prev[4])
        high, low = float(curr[2]), float(curr[3])
        up_move = high - prev_high
        down_move = prev_low - low
        plus_dm.append(up_move if up_move > down_move and up_move > 0 else 0.0)
        minus_dm.append(down_move if down_move > up_move and down_move > 0 else 0.0)
        trs.append(max(high - low, abs(high - prev_close), abs(low - prev_close)))

    trs_window = trs[-period:]
    tr_sum = sum(trs_window)
    if tr_sum <= 0:
        return 20.0
    plus_di = 100.0 * (sum(plus_dm[-period:]) / tr_sum)
    minus_di = 100.0 * (sum(minus_dm[-period:]) / tr_sum)
    denom = plus_di + minus_di
    if denom <= 0:
        return 20.0
    return float(abs(plus_di - minus_di) / denom * 100.0)


def ema(values: list[float], period: int) -> list[float]:
    if not values:
        return []
    alpha = 2 / (period + 1)
    output = [float(values[0])]
    for value in values[1:]:
        output.append((float(value) * alpha) + (output[-1] * (1 - alpha)))
    return output


def detect_regime_from_rates(rates: list) -> tuple[Regime, dict]:
    if len(rates) < 25:
        return Regime.WEAK_TREND, {"adx": 22.0, "slope": 0.06, "atr": 0.0, "atr_ratio": 1.0}

    closes = [float(row[4]) for row in rates]
    ema20 = ema(closes, 20)
    atr_now = atr_from_rates(rates[-30:], 14)
    atr_avg = float(np.mean(true_ranges(rates[-100:]) or [atr_now or 1.0]))
    adx = adx_from_rates(rates, 14)
    slope = abs(ema20[-1] - ema20[-6]) / atr_now if len(ema20) >= 6 and atr_now > 0 else 0.0
    atr_ratio = atr_now / atr_avg if atr_avg > 0 else 1.0

    if atr_ratio > 2.5:
        regime = Regime.CHOPPY
    elif adx > 30 and slope > 0.15:
        regime = Regime.STRONG_TREND
    elif adx > 20 and slope > 0.05:
        regime = Regime.WEAK_TREND
    else:
        regime = Regime.RANGING

    return regime, {"adx": round(adx, 2), "slope": round(slope, 4), "atr": atr_now, "atr_ratio": round(atr_ratio, 2)}


def regime_lot_multiplier(regime: Regime, strategy: str) -> tuple[bool, float]:
    gate = REGIME_GATE[regime]
    return bool(gate[(strategy or "intraday").lower()]), float(gate["lot_mult"])


def adaptive_atr_gate_from_rates(rates: list, current_atr: float) -> tuple[bool, str]:
    ranges = true_ranges(rates[-100:])
    if len(ranges) < 20 or current_atr <= 0:
        return True, "ATR history terbatas, memakai hard floor config."
    p30 = float(np.percentile(ranges, 30))
    p70 = float(np.percentile(ranges, 70))
    if current_atr < p30:
        return False, f"ATR {current_atr:.2f} terlalu rendah (< P30={p30:.2f})"
    if current_atr > p70 * 2.5:
        return False, f"ATR {current_atr:.2f} ekstrem (> 2.5x P70={p70 * 2.5:.2f})"
    return True, f"ATR {current_atr:.2f} normal (P30={p30:.2f}, P70={p70:.2f})"


def find_order_block(zone_rates: list, bias: str, lookback: int = 30) -> dict:
    candles = zone_rates[-max(3, lookback):]
    if not candles:
        return {"valid": False}

    target = None
    if bias == "BUY":
        for row in reversed(candles):
            if float(row[4]) < float(row[1]):
                target = row
                break
    else:
        for row in reversed(candles):
            if float(row[4]) > float(row[1]):
                target = row
                break

    if target is None:
        target = candles[-2] if len(candles) >= 2 else candles[-1]

    top = max(float(target[1]), float(target[2]), float(target[4]))
    bottom = min(float(target[1]), float(target[3]), float(target[4]))
    last_price = float(candles[-1][4])
    previously_touched = bottom <= last_price <= top
    return {"valid": True, "top": top, "bottom": bottom, "previously_touched": previously_touched}


def has_fvg_overlap(zone_rates: list, ob: dict) -> bool:
    if not ob.get("valid") or len(zone_rates) < 3:
        return False
    ob_bottom = float(ob["bottom"])
    ob_top = float(ob["top"])
    for i in range(2, len(zone_rates)):
        first = zone_rates[i - 2]
        third = zone_rates[i]
        bullish_gap_bottom = float(first[2])
        bullish_gap_top = float(third[3])
        bearish_gap_bottom = float(third[2])
        bearish_gap_top = float(first[3])
        gaps = []
        if bullish_gap_top > bullish_gap_bottom:
            gaps.append((bullish_gap_bottom, bullish_gap_top))
        if bearish_gap_top > bearish_gap_bottom:
            gaps.append((bearish_gap_bottom, bearish_gap_top))
        if any(max(ob_bottom, low) <= min(ob_top, high) for low, high in gaps):
            return True
    return False


def is_near_psych_level(symbol: str, price: float) -> bool:
    normalized = normalize_symbol(symbol)
    step = 500.0 if normalized == "BTCUSD" else 50.0 if normalized == "US100" else 10.0 if normalized == "XAUUSD" else 0.005
    tolerance = 5.0 if normalized in {"BTCUSD", "US100", "XAUUSD"} else 0.0005
    nearest = round(price / step) * step
    return abs(price - nearest) <= tolerance


def premium_discount_position(rates: list, price: float, bias: str) -> bool:
    if not rates:
        return False
    highs = [float(row[2]) for row in rates]
    lows = [float(row[3]) for row in rates]
    high = max(highs)
    low = min(lows)
    if high <= low:
        return False
    position = (price - low) / (high - low)
    return position <= 0.38 if bias == "BUY" else position >= 0.62


def volume_multiple(rates: list, lookback: int = 20) -> float:
    if len(rates) < 3:
        return 1.0
    volumes = [float(row[5]) if len(row) > 5 else 1.0 for row in rates[-lookback:]]
    avg = sum(volumes[:-1]) / max(1, len(volumes) - 1)
    return volumes[-1] / avg if avg > 0 else 1.0


def score_setup(
    ob: dict,
    has_fvg: bool,
    near_psych_level: bool,
    volume_mult: float,
    htf_bos_aligned: bool,
    session_quality: float,
    in_premium_discount: bool,
    spread: float,
    spread_normal: float,
    news_in_45min: bool,
    adx: float,
) -> tuple[int, list[str]]:
    score = 0
    reasons: list[str] = []

    if ob.get("valid"):
        if not ob.get("previously_touched"):
            score += 30
            reasons.append("OB fresh +30")
        else:
            score += 15
            reasons.append("OB valid retest +15")
    if has_fvg:
        score += 25
        reasons.append("FVG overlap +25")
    if near_psych_level:
        score += 20
        reasons.append("Level psikologikal +20")
    if volume_mult >= 1.5:
        score += 15
        reasons.append(f"Volume {volume_mult:.1f}x rata-rata +15")
    if htf_bos_aligned:
        score += 15
        reasons.append("HTF BOS searah +15")
    if session_quality >= 0.7:
        score += 10
        reasons.append(f"Sesi berkualitas {session_quality:.1f} +10")
    if in_premium_discount:
        score += 10
        reasons.append("Premium/discount zone +10")

    if spread_normal > 0 and spread > spread_normal * 1.5:
        score -= 20
        reasons.append(f"Spread lebar {spread:.1f}/{spread_normal:.1f} -20")
    if news_in_45min:
        score -= 25
        reasons.append("News tier-1 <45 menit -25")
    if adx < 20:
        score -= 10
        reasons.append(f"ADX {adx:.1f} ranging -10")

    return max(0, score), reasons


def get_entry_params(score: int, strategy: str) -> Optional[dict]:
    strategy = (strategy or "intraday").lower()
    if score < 50:
        return None
    if score < 65:
        if strategy != "scalping":
            return None
        return {"risk_multiplier": 0.70, "partial_close_pct": 0.50, "grade": "MARGINAL"}
    if score < 80:
        return {"risk_multiplier": 1.00, "partial_close_pct": 0.50, "grade": "STANDARD"}
    if score < 95:
        return {"risk_multiplier": 1.00, "partial_close_pct": 0.40, "grade": "HIGH_CONF"}
    return {"risk_multiplier": 1.00, "partial_close_pct": 0.30, "grade": "A_PLUS"}


def weekend_lot_multiplier(symbol: str, cfg: StrategyConfig, now: Optional[datetime] = None) -> float:
    if normalize_symbol(symbol) == "BTCUSD" and is_weekend(now):
        return cfg.weekend_lot_mult
    return 1.0
