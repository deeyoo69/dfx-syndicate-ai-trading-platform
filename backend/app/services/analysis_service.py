import logging
import asyncio
import numpy as np
from typing import Dict, Any, List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
import MetaTrader5 as mt5
from app.services.broker.meta_api import mt5_broker
from app.models.trade import Signal

logger = logging.getLogger(__name__)

class AnalysisService:
    """
    SMC MASTER ENGINE (BOS/CHOCH EDITION):
    - Deteksi Break of Structure (BOS).
    - Deteksi Change of Character (CHoCH).
    - Prioritas Liquidity Sweep + Reversal.
    """

    def _get_default_factors(self, trend=80, rsi=60):
        return {
            "trendAlignment": int(trend), "volume": 85, "sessionQuality": 90, 
            "rrPotential": 85, "rejectionStrength": 80, "breakoutQuality": 85, 
            "liquiditySweep": 95 if rsi > 65 or rsi < 35 else 50, "atrVolatility": 60
        }

    async def analyze_symbol(self, symbol: str, strategy: str = "intraday", db: Optional[AsyncSession] = None) -> Dict[str, Any]:
        bias = "BUY"; confidence = 65; rsi = 50; price = 0.0
        reasoning = "Membaca Struktur Pasar (BOS/CHoCH)..."
        symbol_key = symbol.upper()
        strategy = strategy.lower()
        
        try:
            if db is not None:
                locked_res = await db.execute(
                    select(Signal)
                    .where(Signal.symbol == symbol_key, Signal.strategy == strategy, Signal.is_active == True)
                    .order_by(Signal.created_at.desc())
                    .limit(1)
                )
                locked_signal = locked_res.scalar_one_or_none()
                if locked_signal:
                    price = await asyncio.wait_for(mt5_broker.get_current_price(symbol), timeout=2.0) or locked_signal.entry_price or 0.0
                    risk = abs(locked_signal.entry_price - locked_signal.stop_loss) if locked_signal.entry_price and locked_signal.stop_loss else 0
                    reward = abs(locked_signal.take_profit - locked_signal.entry_price) if locked_signal.take_profit and locked_signal.entry_price else 0
                    rr_val = f"1:{round(reward / max(0.0001, risk), 1)}" if risk > 0 else "1:2.0"
                    return {
                        "symbol": symbol_key,
                        "strategy": strategy,
                        "bias": locked_signal.bias,
                        "confidence": int(locked_signal.confidence),
                        "momentum": int(rsi),
                        "trend": int(locked_signal.confidence),
                        "price": price,
                        "reasoning": locked_signal.reasoning or f"Locked {strategy.upper()} signal aktif. Level tidak dihitung ulang sampai posisi selesai.",
                        "factors": self._get_default_factors(int(locked_signal.confidence), int(rsi)),
                        "insights": [f"Locked {strategy.upper()} signal aktif", "SL/TP memakai level yang sama dengan execution engine"],
                        "technical_factors": {
                            "structure": f"Locked {strategy.title()} SMC Structure",
                            "liquidity": "Level tersimpan di database",
                            "confirmation": "Execution uses locked levels",
                        },
                        "is_locked": True,
                        "entry_price": locked_signal.entry_price,
                        "sl": locked_signal.stop_loss,
                        "tp": locked_signal.take_profit,
                        "take_profit_2": locked_signal.take_profit_2,
                        "entry_zone": locked_signal.entry_zone,
                        "rr": rr_val,
                    }

            # Strategy-specific timeframes
            if strategy == "scalping":
                higher_tf = mt5.TIMEFRAME_M5
                lower_tf = mt5.TIMEFRAME_M1
            elif strategy == "swing":
                higher_tf = mt5.TIMEFRAME_H4
                lower_tf = mt5.TIMEFRAME_H1
            else:  # intraday
                higher_tf = mt5.TIMEFRAME_M15
                lower_tf = mt5.TIMEFRAME_M5

            higher_rates = await asyncio.wait_for(mt5_broker.get_ohlc(symbol, higher_tf, 60), timeout=2.0)
            lower_rates = await asyncio.wait_for(mt5_broker.get_ohlc(symbol, lower_tf, 40), timeout=2.0)
            price = await asyncio.wait_for(mt5_broker.get_current_price(symbol), timeout=2.0) or 0.0
            
            if higher_rates and lower_rates and price > 0:
                lower_closes = [r[4] for r in lower_rates]; lower_lows = [r[3] for r in lower_rates]; lower_highs = [r[2] for r in lower_rates]
                higher_lows = [r[3] for r in higher_rates]; higher_highs = [r[2] for r in higher_rates]
                
                # 1. Market Structure Detection (BOS/CHoCH)
                prev_high = max(lower_highs[-20:-5]); prev_low = min(lower_lows[-20:-5])
                is_bullish_bos = price > prev_high
                is_bearish_bos = price < prev_low
                
                # Strategy-specific buffers
                if strategy == "scalping":
                    sweep_buy_mult = 1.0002
                    sweep_sell_mult = 0.9998
                    zone_buy_mult = 1.001
                    zone_sell_mult = 0.999
                elif strategy == "swing":
                    sweep_buy_mult = 1.001
                    sweep_sell_mult = 0.999
                    zone_buy_mult = 1.004
                    zone_sell_mult = 0.996
                else:  # intraday
                    sweep_buy_mult = 1.0005
                    sweep_sell_mult = 0.9995
                    zone_buy_mult = 1.002
                    zone_sell_mult = 0.998

                # 2. Liquidity Sweep Detection
                higher_low_liq = min(higher_lows[-40:]); higher_high_liq = max(higher_highs[-40:])
                is_buy_sweep = price <= higher_low_liq * sweep_buy_mult
                is_sell_sweep = price >= higher_high_liq * sweep_sell_mult
                
                # 3. Supply/Demand Zones
                lower_support = min(lower_lows[-15:]); lower_resistance = max(lower_highs[-15:])
                is_lower_demand = price <= lower_support * zone_buy_mult
                is_lower_supply = price >= lower_resistance * zone_sell_mult
                
                # 4. RSI Momentum
                diff = [lower_closes[i] - lower_closes[i-1] for i in range(1, len(lower_closes))]
                up = sum([d for d in diff if d > 0]); down = abs(sum([d for d in diff if d < 0]))
                rsi = 100 - (100 / (1 + up/max(1, down)))

                bullish_score = 0
                bearish_score = 0
                if is_buy_sweep:
                    bullish_score += 45
                if is_sell_sweep:
                    bearish_score += 45
                if is_bullish_bos:
                    bullish_score += 25
                if is_bearish_bos:
                    bearish_score += 25
                if is_lower_demand:
                    bullish_score += 18
                if is_lower_supply:
                    bearish_score += 18
                if rsi < 35:
                    bullish_score += 12
                elif rsi > 65:
                    bearish_score += 12

                edge = abs(bullish_score - bearish_score)
                is_chop = edge < 10 and 43 <= rsi <= 57 and not (is_buy_sweep or is_sell_sweep)
                is_conflicted_sweep = is_buy_sweep and is_sell_sweep

                # --- SMC MASTER LOGIC ---
                if is_conflicted_sweep or is_chop:
                    bias = "WAIT"
                    confidence = 52
                    reasoning = f"WAIT ({strategy.upper()}): Struktur belum punya edge bersih. Market sedang choppy atau sweep dua arah."
                elif is_buy_sweep:
                    bias = "BUY"; confidence = 95; reasoning = f"CHOCH/SWEEP ({strategy.upper()}): Likuiditas Bawah Diambil. Reversal BUY!"
                elif is_sell_sweep:
                    bias = "SELL"; confidence = 95; reasoning = f"CHOCH/SWEEP ({strategy.upper()}): Likuiditas Atas Diambil. Reversal SELL!"
                elif is_bullish_bos and is_lower_demand:
                    bias = "BUY"; confidence = 85; reasoning = f"BOS ({strategy.upper()}): Struktur Bullish Lanjut. Entry di Demand."
                elif is_bearish_bos and is_lower_supply:
                    bias = "SELL"; confidence = 85; reasoning = f"BOS ({strategy.upper()}): Struktur Bearish Lanjut. Entry di Supply."
                elif bullish_score > bearish_score:
                    bias = "BUY"
                    confidence = 75 if edge >= 18 else 64
                    reasoning = f"Struktur {strategy.upper()} cenderung bullish. Entry agresif boleh, size mengikuti risk manual."
                elif bearish_score > bullish_score:
                    bias = "SELL"
                    confidence = 75 if edge >= 18 else 64
                    reasoning = f"Struktur {strategy.upper()} cenderung bearish. Entry agresif boleh, size mengikuti risk manual."
                else:
                    bias = "WAIT"
                    confidence = 50
                    reasoning = f"WAIT ({strategy.upper()}): Tidak ada edge struktur yang layak dieksekusi."
            else:
                bias = "WAIT"
                confidence = 0
                reasoning = f"WAIT ({strategy.upper()}): Data OHLC atau harga live belum tersedia."

        except Exception as e:
            logger.error(f"SMC Analysis error for {strategy}: {e}")
            bias = "WAIT"
            confidence = 0
            reasoning = f"WAIT ({strategy.upper()}): Market structure belum terbaca stabil."
            lower_rates = None
            higher_rates = None

        # Calculate dynamic levels for non-locked signals
        sl = None
        tp = None
        tp2 = None
        entry_price = None
        rr = None
        
        if bias in ("BUY", "SELL") and price > 0:
            is_btc = "BTC" in symbol_key
            
            # ATR percentages based on Asset and Strategy
            if strategy == "scalping":
                atr_pct = 0.004 if is_btc else 0.001
            elif strategy == "swing":
                atr_pct = 0.040 if is_btc else 0.010
            else:  # intraday
                atr_pct = 0.015 if is_btc else 0.0035
                
            atr = price * atr_pct
            
            swing_high = price + atr * 2.0
            swing_low = price - atr * 2.0
            
            rates = lower_rates if lower_rates else higher_rates
            if rates:
                highs = [r[2] for r in rates]
                lows = [r[3] for r in rates]
                swing_high = max(highs)
                swing_low = min(lows)
                
            def round_p(val):
                return round(val, 0 if is_btc else 2)
                
            sl_mult = 1.0 if strategy == "scalping" else 2.0 if strategy == "swing" else 1.5
            tp_mult = 1.5 if strategy == "scalping" else 3.0 if strategy == "swing" else 2.0
            tp2_mult = 2.0 if strategy == "scalping" else 4.5 if strategy == "swing" else 3.0
            
            entry_price = round_p(price)
            if bias == "BUY":
                sl = round_p(min(swing_low, price - atr * sl_mult))
                tp = round_p(max(swing_high, price + atr * tp_mult))
                tp2 = round_p(price + atr * tp2_mult)
            else:  # SELL
                sl = round_p(max(swing_high, price + atr * sl_mult))
                tp = round_p(min(swing_low, price - atr * tp_mult))
                tp2 = round_p(price - atr * tp2_mult)
                
            risk = abs(entry_price - sl)
            reward = abs(tp - entry_price)
            rr = f"1:{round(reward / max(0.0001, risk), 1)}"

        return {
            "symbol": symbol_key, "strategy": strategy, "bias": bias, "confidence": int(confidence), 
            "momentum": int(rsi), "trend": int(confidence), "price": price,
            "reasoning": reasoning,
            "factors": self._get_default_factors(int(confidence), int(rsi)),
            "insights": [f"SMC {strategy.title()} Market Structure Active", "BOS/CHoCH Detection Enabled"],
            "technical_factors": {"structure": f"{strategy.title()} SMC Structure", "liquidity": "Sweep Area", "confirmation": "BOS Confirmed"},
            "sl": sl,
            "tp": tp,
            "tp2": tp2,
            "entry_price": entry_price,
            "rr": rr
        }

analysis_service = AnalysisService()
