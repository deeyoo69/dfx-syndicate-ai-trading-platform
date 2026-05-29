from __future__ import annotations

import time
import logging
import asyncio
from datetime import datetime, timezone
from typing import Any, Dict, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

import MetaTrader5 as mt5
from app.core.config import settings
from app.signal_engine.signal_decision import SignalDecision
from app.signal_engine.foolfx_primary_engine import foolfx_primary_engine
from app.signal_engine.signal_cache import signal_level_cache
from app.signal_engine.magic_numbers import resolve_strategy_magic
from app.services.analysis_service import analysis_service
from app.services.broker.meta_api import mt5_broker
from app.services.strategy_matrix import get_config, normalize_symbol

TIMEFRAME_MAP = {
    "M1": mt5.TIMEFRAME_M1,
    "M5": mt5.TIMEFRAME_M5,
    "M15": mt5.TIMEFRAME_M15,
    "H1": mt5.TIMEFRAME_H1,
    "H4": mt5.TIMEFRAME_H4,
}

logger = logging.getLogger("app.signal_engine.router")

def dict_to_signal_decision(data: Dict[str, Any], source_engine: str) -> SignalDecision:
    """
    Converts legacy DFX analysis dictionary output to canonical SignalDecision.
    """
    bias = str(data.get("bias", "WAIT") or "WAIT").upper()
    action = "WAIT"
    if bias in {"BUY", "SELL"}:
        action = bias
        
    symbol = str(data.get("symbol", "") or "")
    strategy = str(data.get("strategy", "") or "")
    confidence = int(data.get("confidence") or 0)
    score = int(data.get("confluence_score") or data.get("confidence") or 0)
    reason = str(data.get("reasoning") or data.get("reason") or "")
    
    entry = data.get("entry_price") or data.get("price")
    sl = data.get("sl")
    tp1 = data.get("tp") or data.get("tp1")
    tp2 = data.get("tp2") or data.get("take_profit_2")
    tp3 = data.get("tp3")
    
    rr_val = data.get("rr")
    rr_float = None
    if isinstance(rr_val, (int, float)):
        rr_float = float(rr_val)
    elif isinstance(rr_val, str) and ":" in rr_val:
        try:
            rr_float = float(rr_val.split(":")[1])
        except Exception:
            pass
            
    setup_type = str(data.get("setup_type") or "legacy")
    
    timeframe_context = {
        "timeframe": data.get("timeframe"),
        "tf_bias": data.get("tf_bias"),
        "tf_zone": data.get("tf_zone"),
        "tf_trigger": data.get("tf_trigger"),
    }
    
    raw_context = {k: v for k, v in data.items() if k not in {
        "symbol", "strategy", "bias", "confidence", "confluence_score",
        "reasoning", "reason", "entry_price", "price", "sl", "tp", "tp1", "tp2", "rr"
    }}
    
    decision = SignalDecision(
        signal_id=data.get("signal_id") or "",
        action=action,
        symbol=symbol,
        strategy=strategy,
        confidence=confidence,
        score=score,
        reason=reason,
        entry=entry,
        sl=sl,
        tp1=tp1,
        tp2=tp2,
        tp3=tp3,
        rr=rr_float,
        setup_type=setup_type,
        timeframe_context=timeframe_context,
        trend_bias=data.get("trend_bias") or {},
        liquidity_context=data.get("liquidity_context") or {},
        smc_context=data.get("smc_context") or {},
        invalidation=data.get("invalidation") or "",
        source_engine=source_engine,
        candle_time=datetime.now(timezone.utc),
        created_at=datetime.now(timezone.utc),
        raw_context=raw_context,
    )
    return decision.ensure_signal_id()


class SignalEngineRouter:
    """
    Router that directs analysis calls strictly to the active signal engine
    configured via SIGNAL_ENGINE_MODE.
    """
    
    async def route(
        self,
        symbol: str,
        strategy: str,
        db: Optional[AsyncSession] = None,
        profile_name: Optional[str] = None,
    ) -> SignalDecision:
        t0 = time.perf_counter()
        mode = settings.signal_engine_mode_normalized
        symbol_key = normalize_symbol(symbol)
        strategy = (strategy or "intraday").lower()
        
        # Check active locked signals from DB to keep the dashboard locked
        if db is not None:
            from app.models.trade import Signal
            try:
                locked_res = await db.execute(
                    select(Signal)
                    .where(
                        Signal.symbol.in_([symbol_key, "NAS100" if symbol_key == "US100" else symbol_key]),
                        Signal.strategy == strategy,
                        Signal.is_active == True
                    )
                    .order_by(Signal.created_at.desc())
                    .limit(1)
                )
                locked_signal = locked_res.scalar_one_or_none()
                if locked_signal:
                    try:
                        price = await asyncio.wait_for(mt5_broker.get_current_price(symbol), timeout=2.0) or locked_signal.entry_price or 0.0
                    except Exception:
                        price = locked_signal.entry_price or 0.0
                    
                    confidence = int(locked_signal.confidence)
                    score = int(getattr(locked_signal, "confluence_score", None) or confidence)
                    reason = locked_signal.reasoning or f"Locked {strategy.upper()} signal aktif. Level tidak dihitung ulang."
                    
                    decision = SignalDecision(
                        action=locked_signal.bias,
                        symbol=symbol_key,
                        strategy=strategy,
                        confidence=confidence,
                        score=score,
                        reason=reason,
                        entry=locked_signal.entry_price,
                        sl=locked_signal.stop_loss,
                        tp1=locked_signal.take_profit,
                        tp2=locked_signal.take_profit_2,
                        setup_type="locked",
                        source_engine=mode,
                        candle_time=locked_signal.created_at or datetime.now(timezone.utc),
                        created_at=locked_signal.created_at or datetime.now(timezone.utc),
                        raw_context={
                            "is_locked": True,
                            "lifecycle_status": locked_signal.lifecycle_status,
                            "broker_ticket": locked_signal.broker_ticket,
                        }
                    )
                    decision.ensure_signal_id()
                    latency = (time.perf_counter() - t0) * 1000.0
                    
                    # Structured Log
                    logger.info(
                        "[SIGNAL_ROUTER] Locked signal retrieved | Mode: %s | Symbol: %s | Strategy: %s | "
                        "Action: %s | Confidence: %d | Source: %s | Latency: %.2fms",
                        mode, symbol_key, strategy, decision.action, decision.confidence, mode, latency
                    )
                    return decision
            except Exception as e:
                logger.error("[SIGNAL_ROUTER] Error checking locked signal: %s", e)

        # Non-locked path: route based on mode
        if mode == "dfx_legacy":
            # --- ONLY DFX LEGACY ENGINE RUNS ---
            try:
                data = await analysis_service.analyze_symbol(symbol, strategy, db, profile_name)
                decision = dict_to_signal_decision(data, source_engine="dfx_legacy")
            except Exception as exc:
                logger.error("[SIGNAL_ROUTER] DFX legacy engine execution failed: %s", exc, exc_info=True)
                decision = SignalDecision(
                    action="WAIT",
                    symbol=symbol_key,
                    strategy=strategy,
                    reason=f"WAIT: DFX legacy engine error: {exc.__class__.__name__}",
                    source_engine="dfx_legacy",
                ).ensure_signal_id()
        else:
            # --- ONLY FOOLFX PRIMARY ENGINE RUNS ---
            try:
                cfg = get_config(symbol_key, strategy)
                if cfg is None:
                    decision = SignalDecision(
                        action="WAIT",
                        symbol=symbol_key,
                        strategy=strategy,
                        reason=f"WAIT: Strategy Matrix v2 belum punya config untuk {symbol_key}/{strategy}.",
                        source_engine="foolfx_primary",
                    ).ensure_signal_id()
                else:
                    bias_tf = TIMEFRAME_MAP[cfg.tf_bias]
                    zone_tf = TIMEFRAME_MAP[cfg.tf_zone]
                    trigger_tf = TIMEFRAME_MAP[cfg.tf_trigger]
                    magic_number = resolve_strategy_magic(symbol_key, strategy)

                    bias_rates = await asyncio.wait_for(mt5_broker.get_ohlc(symbol, bias_tf, 120), timeout=2.0)
                    zone_rates = await asyncio.wait_for(mt5_broker.get_ohlc(symbol, zone_tf, max(60, cfg.ob_lookback + 10)), timeout=2.0)
                    trigger_rates = await asyncio.wait_for(mt5_broker.get_ohlc(symbol, trigger_tf, 50), timeout=2.0)
                    current_price = await asyncio.wait_for(mt5_broker.get_current_price(symbol), timeout=2.0) or 0.0

                    decision = foolfx_primary_engine.analyze(
                        symbol=symbol_key,
                        strategy=strategy,
                        bias_rates=bias_rates,
                        zone_rates=zone_rates,
                        trigger_rates=trigger_rates,
                        current_price=current_price,
                        timeframe_context={
                            "tf_bias": cfg.tf_bias,
                            "tf_zone": cfg.tf_zone,
                            "tf_trigger": cfg.tf_trigger,
                        }
                    )
                    
                    # Anti-Flickering: Signal Level Cache Logic
                    # Cache key: symbol + strategy + magic_number
                    cache_key = f"{symbol_key}:{strategy}:{magic_number}"
                    
                    if decision.action == "WAIT":
                        # Clear cache when signal becomes WAIT
                        if signal_level_cache.clear(symbol_key, strategy, magic_number, reason="signal_became_wait"):
                            logger.info("[SIGNAL_CACHE] WAIT decision cleared cache | Key: %s", cache_key)
                    else:
                        # Decision is BUY or SELL - check cache
                        cached = signal_level_cache.get(symbol_key, strategy, magic_number)
                        
                        if cached is not None and cached.bias == decision.action:
                            # Cache HIT: Same bias, reuse cached levels (anti-flicker)
                            decision.entry = cached.entry
                            decision.sl = cached.sl
                            decision.tp1 = cached.tp
                            decision.tp2 = cached.tp
                            logger.info(
                                "[SIGNAL_CACHE] Reused cached levels (anti-flicker) | Key: %s | Bias: %s | "
                                "Entry: %.5f | SL: %.5f | TP: %.5f",
                                cache_key, decision.action, cached.entry, cached.sl, cached.tp
                            )
                        elif cached is not None and cached.bias != decision.action:
                            # Bias changed direction: clear old cache and create new
                            signal_level_cache.clear(symbol_key, strategy, magic_number, reason=f"bias_changed_from_{cached.bias}_to_{decision.action}")
                            candle_time = datetime.now(timezone.utc)
                            if len(trigger_rates) >= 1:
                                try:
                                    candle_time = trigger_rates[-1].get("time") if isinstance(trigger_rates[-1], dict) else datetime.now(timezone.utc)
                                    if not isinstance(candle_time, datetime):
                                        candle_time = datetime.fromtimestamp(float(candle_time) / 1000 if float(candle_time) > 10000000000 else float(candle_time), tz=timezone.utc)
                                except Exception:
                                    candle_time = datetime.now(timezone.utc)
                            
                            signal_level_cache.set(
                                symbol_key, strategy, magic_number,
                                bias=decision.action,
                                entry=decision.entry or 0.0,
                                sl=decision.sl or 0.0,
                                tp=decision.tp1 or 0.0,
                                candle_time=candle_time,
                                signal_id=decision.signal_id,
                                expires_at=None
                            )
                            logger.info(
                                "[SIGNAL_CACHE] Direction change: cleared old, locked new | Key: %s | "
                                "New Bias: %s | Entry: %.5f | SL: %.5f | TP: %.5f",
                                cache_key, decision.action, decision.entry, decision.sl, decision.tp1
                            )
                        else:
                            # No cache: create new cache entry (lock levels from completed candle close)
                            candle_time = datetime.now(timezone.utc)
                            if len(trigger_rates) >= 1:
                                try:
                                    candle_time = trigger_rates[-1].get("time") if isinstance(trigger_rates[-1], dict) else datetime.now(timezone.utc)
                                    if not isinstance(candle_time, datetime):
                                        candle_time = datetime.fromtimestamp(float(candle_time) / 1000 if float(candle_time) > 10000000000 else float(candle_time), tz=timezone.utc)
                                except Exception:
                                    candle_time = datetime.now(timezone.utc)
                            
                            signal_level_cache.set(
                                symbol_key, strategy, magic_number,
                                bias=decision.action,
                                entry=decision.entry or 0.0,
                                sl=decision.sl or 0.0,
                                tp=decision.tp1 or 0.0,
                                candle_time=candle_time,
                                signal_id=decision.signal_id,
                                expires_at=None
                            )
                            logger.info(
                                "[SIGNAL_CACHE] New signal locked levels | Key: %s | Bias: %s | "
                                "Entry: %.5f | SL: %.5f | TP: %.5f",
                                cache_key, decision.action, decision.entry, decision.sl, decision.tp1
                            )
            except Exception as exc:
                logger.error("[SIGNAL_ROUTER] FOOLFX primary engine execution failed: %s", exc, exc_info=True)
                decision = SignalDecision(
                    action="WAIT",
                    symbol=symbol_key,
                    strategy=strategy,
                    reason=f"WAIT: FOOLFX primary engine error: {exc.__class__.__name__}",
                    source_engine="foolfx_primary",
                ).ensure_signal_id()
                
        latency = (time.perf_counter() - t0) * 1000.0
        
        # Structured Log
        logger.info(
            "[SIGNAL_ROUTER] Analysis complete | Mode: %s | Symbol: %s | Strategy: %s | "
            "Action: %s | Confidence: %d | Source: %s | Latency: %.2fms",
            mode, symbol_key, strategy, decision.action, decision.confidence, decision.source_engine, latency
        )
        return decision

signal_engine_router = SignalEngineRouter()
