import asyncio
import httpx
import logging
import sys
import json
import os
from typing import Optional
from datetime import datetime, timedelta, timezone
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

print("DEBUG: Loading TradeManager dependencies...")
sys.stdout.flush()

import MetaTrader5 as mt5
print("DEBUG: MetaTrader5 imported successfully.")
sys.stdout.flush()

from app.core.database import AsyncSessionLocal
from app.models.trade import Trade, TradeStatus, MarketType, Signal
from app.services.broker.meta_api import mt5_broker, safe_mt5_order_send
from app.services.execution_engine import execution_engine
from app.services.analysis_service import analysis_service
from app.signal_engine.magic_numbers import resolve_strategy_magic, resolve_strategy_from_magic
from app.signal_engine.signal_cache import signal_level_cache
from app.services.directional_guard import check_directional_conflict

print("DEBUG: All TradeManager services loaded.")
sys.stdout.flush()

logger = logging.getLogger(__name__)


class TradeManager:
    """
    Background worker that runs 24/7 inside the FastAPI lifespan.
    Monitors trades, applies SL+/BE, and executes locked signals.

    CRITICAL RULES:
    1. ONE trade per symbol max. If OPEN trade exists, no new signal, no execution.
    2. Signal LOCKED until SL or TP is hit. No bias flip while running.
    3. Use LOCKED signal levels for MT5 execution. Never re-compute at execution time.
    4. 60-second cooldown per symbol after any execution attempt.
    """
    def __init__(self):
        from app.core.config import settings
        self.is_running = False
        self._task: Optional[asyncio.Task] = None
        self.autopilot_enabled = settings.AUTO_EXECUTE and not settings.REQUIRE_MANUAL_ARM
        self.requires_manual_arm = settings.REQUIRE_MANUAL_ARM
        self.lot_size = settings.LOT_SIZE
        self.history_file = "executed_signals.txt"
        self.executed_signal_ids = self._load_history()
        self.daily_stats = {"tp_hits": 0, "sl_hits": 0, "total_points": 0.0}
        self.symbol_cooldowns = {}
        self.last_execution_times = {}
        self.signal_retry_counts = {}
        # ANTI-SPAM: Per-symbol execution lock
        self._executing_symbols: set = set()

        self.risk_settings_file = "risk_settings.json"
        self.risk_settings = self._load_risk_settings()
        self._daily_anchor_date = datetime.now().date()
        self._daily_start_equity: Optional[float] = None
        self.on_notification = []

    async def _send_notification(self, payload: dict):
        for cb in getattr(self, "on_notification", []):
            try:
                await cb(payload)
            except Exception as e:
                logger.error(f"Failed to call notification callback: {e}")

    def _load_risk_settings(self) -> dict:
        default_settings = {
            "risk_per_trade_pct": 0.65,
            "max_daily_loss_pct": 2.0,
            "risk_sizing_enabled": True,
            "daily_loss_guard_enabled": True,
            "smart_wait_enabled": True,
            "lot_size": self.lot_size,
            "allowed_risk_levels": ["Low", "Medium", "High", "Elevated"],
        }
        if os.path.exists(self.risk_settings_file):
            try:
                with open(self.risk_settings_file, "r") as f:
                    saved = json.load(f)
                    # Merge to keep system robust to additions
                    merged = {**default_settings, **saved}
                    self.lot_size = merged.get("lot_size", self.lot_size)
                    return merged
            except Exception as e:
                print(f"[WARNING] Gagal memuat {self.risk_settings_file}: {e}")
        return default_settings

    def _save_risk_settings(self):
        try:
            with open(self.risk_settings_file, "w") as f:
                json.dump(self.risk_settings, f, indent=4)
            print(f"[SUCCESS] Risk settings disimpan ke {self.risk_settings_file}")
        except Exception as e:
            print(f"[ERROR] Gagal menyimpan risk settings: {e}")

    def get_risk_settings(self) -> dict:
        return dict(self.risk_settings)

    def update_risk_settings(self, payload: dict) -> dict:
        numeric_limits = {
            "risk_per_trade_pct": (0.05, 5.0),
            "max_daily_loss_pct": (0.1, 20.0),
            "lot_size": (0.01, 100.0),
        }
        for key, value in payload.items():
            if key in numeric_limits:
                lo, hi = numeric_limits[key]
                self.risk_settings[key] = max(lo, min(hi, float(value)))
            elif key in {"risk_sizing_enabled", "daily_loss_guard_enabled", "smart_wait_enabled"}:
                self.risk_settings[key] = bool(value)
            elif key == "allowed_risk_levels":
                self.risk_settings[key] = list(value)

        if "lot_size" in self.risk_settings:
            self.lot_size = self.risk_settings["lot_size"]

        self._save_risk_settings()
        return self.get_risk_settings()

    async def _daily_loss_limit_hit(self) -> tuple[bool, dict]:
        if not self.risk_settings.get("daily_loss_guard_enabled", True):
            return False, {"reason": "daily loss guard disabled"}

        today = datetime.now().date()
        account = await mt5_broker.get_balance()
        equity = float(account.get("equity") or 0)
        if equity <= 0:
            return False, {"reason": "equity unavailable"}

        if self._daily_anchor_date != today or not self._daily_start_equity:
            self._daily_anchor_date = today
            self._daily_start_equity = equity

        start_equity = self._daily_start_equity or equity
        drawdown_pct = max(0.0, ((start_equity - equity) / start_equity) * 100.0)
        max_loss = float(self.risk_settings.get("max_daily_loss_pct", 2.0))
        return drawdown_pct >= max_loss, {
            "start_equity": start_equity,
            "equity": equity,
            "drawdown_pct": drawdown_pct,
            "max_daily_loss_pct": max_loss,
        }

    def _load_history(self) -> set:
        import os
        if os.path.exists(self.history_file):
            try:
                with open(self.history_file, "r") as f:
                    return set(line.strip() for line in f if line.strip())
            except:
                return set()
        return set()

    def _save_history(self, sig_id: str):
        sig_id = sig_id.strip()
        try:
            with open(self.history_file, "a") as f:
                f.write(f"{sig_id}\n")
            self.executed_signal_ids.add(sig_id)
        except Exception as e:
            logger.error(f"Failed to save history: {e}")

    def _base_symbol(self, symbol: str) -> str:
        base = symbol.upper().replace("/", "")
        for suffix in (".M", ".S", ".F", ".PRO", ".ECN"):
            if base.endswith(suffix):
                return base[: -len(suffix)]
        if base.endswith("I"):
            return base[:-1]
        return base

    def _normalize_strategy(self, strategy: Optional[str]) -> str:
        return (strategy or "intraday").strip().lower()

    def _signal_age_seconds(self, created_at: Optional[datetime]) -> float:
        if not created_at:
            return 999.0
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        return max(0.0, (datetime.now(timezone.utc) - created_at.astimezone(timezone.utc)).total_seconds())

    async def _safe_deactivate_signals(
        self,
        db: AsyncSession,
        *,
        symbol: Optional[str] = None,
        strategy: Optional[str] = None,
        reason: str = "",
    ) -> bool:
        where_parts = []
        params = {}
        if symbol:
            where_parts.append("symbol = :symbol")
            params["symbol"] = self._base_symbol(symbol)
        if strategy:
            where_parts.append("strategy = :strategy")
            params["strategy"] = self._normalize_strategy(strategy)

        where_clause = f" WHERE {' AND '.join(where_parts)}" if where_parts else ""
        try:
            async with db.begin_nested():
                await db.execute(text(f"UPDATE signals SET is_active = false{where_clause}"), params)
            return True
        except SQLAlchemyError as exc:
            logger.warning(
                "[SELF-HEALING] Signal unlock skipped%s: %s",
                f" ({reason})" if reason else "",
                exc,
            )
            return False

    async def _self_heal_stale_signals(self, db: AsyncSession, mt5_positions, db_trades: list[Trade]) -> None:
        try:
            async with db.begin_nested():
                sig_stmt = select(Signal).where(Signal.is_active.is_(True))
                sig_res = await db.execute(sig_stmt)
                active_signals = list(sig_res.scalars().all())
        except SQLAlchemyError as exc:
            logger.warning("[SELF-HEALING] Active signal scan skipped: %s", exc)
            return

        for active_sig in active_signals:
            strategy = self._normalize_strategy(active_sig.strategy)
            symbol = active_sig.symbol
            target_magic = resolve_strategy_magic(symbol, strategy)

            has_mt5_pos = False
            if mt5_positions and target_magic is not None:
                sig_base = self._base_symbol(symbol)
                for pos in mt5_positions:
                    pos_base = self._base_symbol(pos.symbol)
                    if pos_base == sig_base and getattr(pos, "magic", 0) == target_magic:
                        has_mt5_pos = True
                        break

            has_db_trade = any(
                self._base_symbol(t.symbol) == self._base_symbol(symbol)
                and self._normalize_strategy(getattr(t, "strategy", None)) == strategy
                for t in db_trades
            )

            if has_mt5_pos or has_db_trade:
                continue

            signal_age = self._signal_age_seconds(active_sig.created_at)
            if signal_age > 45:
                active_sig.is_active = False
                db.add(active_sig)
                logger.info(
                    "[SELF-HEALING] Unlocked stale %s signal for %s "
                    "(No active trade/position found after %.1fs)",
                    strategy.upper(),
                    symbol,
                    signal_age,
                )

    def start(self):
        print(f"DEBUG: TradeManager.start() called. is_running={self.is_running}")
        if not self.is_running:
            self.is_running = True
            print("="*60)
            print("STARTING DFX SYNDICATE TRADE MANAGER IN BRUTAL MODE")
            print(f"Autopilot: {self.autopilot_enabled} | Manual arm required: {self.requires_manual_arm} | Lot: {self.lot_size}")
            print("="*60)
            self._task = asyncio.create_task(self._monitor_loop())
            print(f"DEBUG: Task created: {self._task}")

    async def stop(self):
        self.is_running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        logger.info("DFX Syndicate Trade Manager stopped.")

    async def _get_current_price(self, symbol: str) -> float:
        price = await mt5_broker.get_current_price(symbol)
        if price:
            return price
        return 103500.0 if "BTC" in symbol.upper() else 2650.0 if "XAU" in symbol.upper() else 1.0

    async def _compute_dynamic_levels(self, symbol: str, price: float, bias: str, strategy: str = "intraday"):
        """Compute SL/TP/TP2 using strategy-specific swing structures and volatility."""
        is_btc = "BTC" in symbol.upper()
        strategy = strategy.lower()

        # ATR percentages based on Asset and Strategy
        if strategy == "scalping":
            atr_pct = 0.004 if is_btc else 0.001
            tf = mt5.TIMEFRAME_M5
        elif strategy == "swing":
            atr_pct = 0.040 if is_btc else 0.010
            tf = mt5.TIMEFRAME_H4
        else:  # intraday
            atr_pct = 0.015 if is_btc else 0.0035
            tf = mt5.TIMEFRAME_M15

        atr = price * atr_pct

        rates = await mt5_broker.get_ohlc(symbol, tf, 30)
        swing_high = price + atr * 2.0
        swing_low = price - atr * 2.0

        if rates:
            highs = [r[2] for r in rates]
            lows = [r[3] for r in rates]
            swing_high = max(highs)
            swing_low = min(lows)

        def round_p(val):
            return round(val, 0 if is_btc else 2)

        # Multipliers based on strategy
        sl_mult = 1.0 if strategy == "scalping" else 2.0 if strategy == "swing" else 1.5
        tp_mult = 1.5 if strategy == "scalping" else 3.0 if strategy == "swing" else 2.0
        tp2_mult = 2.0 if strategy == "scalping" else 4.5 if strategy == "swing" else 3.0

        if bias == "BUY":
            sl = round_p(min(swing_low, price - atr * sl_mult))
            tp = round_p(max(swing_high, price + atr * tp_mult))
            tp2 = round_p(price + atr * tp2_mult)
            entry_low = round_p(price - atr * 0.1)
            entry_high = round_p(price + atr * 0.2)
            return {"entry_low": entry_low, "entry_high": entry_high, "sl": sl, "tp": tp, "tp2": tp2}
        elif bias == "SELL":
            sl = round_p(max(swing_high, price + atr * sl_mult))
            tp = round_p(min(swing_low, price - atr * tp_mult))
            tp2 = round_p(price - atr * tp2_mult)
            entry_high = round_p(price + atr * 0.1)
            entry_low = round_p(price - atr * 0.2)
            return {"entry_low": entry_low, "entry_high": entry_high, "sl": sl, "tp": tp, "tp2": tp2}
        return None

    def _get_smc_swing_levels(self, highs: list, lows: list, confirm: int = 2):
        swing_highs = []
        swing_lows = []
        n = len(highs)
        for i in range(confirm, n - confirm):
            if all(highs[i] > highs[i - j] for j in range(1, confirm + 1)) and \
               all(highs[i] > highs[i + j] for j in range(1, confirm + 1)):
                swing_highs.append(highs[i])
            if all(lows[i] < lows[i - j] for j in range(1, confirm + 1)) and \
               all(lows[i] < lows[i + j] for j in range(1, confirm + 1)):
                swing_lows.append(lows[i])
        swing_high = swing_highs[-1] if swing_highs else max(highs)
        swing_low  = swing_lows[-1]  if swing_lows  else min(lows)
        return swing_high, swing_low

    def _detect_liquidity_sweep(self, highs: list, lows: list, closes: list, swing_high: float, swing_low: float) -> dict:
        if len(highs) < 2:
            return {"swept_high": False, "swept_low": False}
        recent_highs  = highs[-2:]
        recent_lows   = lows[-2:]
        recent_closes = closes[-2:]
        swept_high = any(h > swing_high and c < swing_high for h, c in zip(recent_highs, recent_closes))
        swept_low = any(l < swing_low and c > swing_low for l, c in zip(recent_lows, recent_closes))
        return {"swept_high": swept_high, "swept_low": swept_low}

    # =========================================================================
    # PROCESS EXISTING TRADES (Sync DB <-> MT5)
    # =========================================================================
    async def _process_trades(self, db: AsyncSession):
        await mt5_broker._ensure_initialized()
        mt5_positions = mt5.positions_get()
        mt5_tickets = {str(p.ticket): p for p in mt5_positions} if mt5_positions else {}

        stmt = select(Trade).where(Trade.status == TradeStatus.OPEN)
        res = await db.execute(stmt)
        db_trades = list(res.scalars().all())

        # ---- SELF-HEALING: Unlock stale signals with no active trades/positions ----
        sig_stmt = select(Signal).where(Signal.is_active == True)
        sig_res = await db.execute(sig_stmt)
        active_signals = list(sig_res.scalars().all())

        for active_sig in active_signals:
            strategy = active_sig.strategy
            symbol = active_sig.symbol

            target_magic = resolve_strategy_magic(symbol, strategy)

            # Check if there is any active MT5 position for this symbol and strategy magic number
            has_mt5_pos = False
            if mt5_positions:
                for pos in mt5_positions:
                    pos_base = self._base_symbol(pos.symbol)
                    sig_base = self._base_symbol(symbol)
                    if pos_base == sig_base and getattr(pos, "magic", 0) == target_magic:
                        has_mt5_pos = True
                        break

            # Check if there is any open DB trade for this symbol and strategy
            has_db_trade = any(
                self._base_symbol(t.symbol) == self._base_symbol(symbol) and t.strategy == strategy
                for t in db_trades
            )

            if not has_mt5_pos and not has_db_trade:
                signal_age = (datetime.now() - active_sig.created_at).total_seconds() if active_sig.created_at else 999
                if signal_age > 45:  # Unlock if stale for more 45 seconds
                    active_sig.is_active = False
                    db.add(active_sig)
                    logger.info(f"[SELF-HEALING] Unlocked stale {strategy.upper()} signal for {symbol} (No active trade/position found after {signal_age:.1f}s)")


        # SYNC: MT5 -> DB (Adopt orphan positions with strategy magic numbers)
        for ticket, pos in mt5_tickets.items():
            existing = next((t for t in db_trades if t.external_id == ticket), None)
            if not existing:
                print(f"[SYNC] Orphan position found (Ticket {ticket}). Adopting into DB...")
                direction = "BUY" if pos.type == mt5.POSITION_TYPE_BUY else "SELL"

                # Determine strategy from MT5 Magic Number
                magic_num = getattr(pos, "magic", 0)
                pos_strategy = resolve_strategy_from_magic(pos.symbol, magic_num)

                new_trade = Trade(
                    market_type=MarketType.FOREX,
                    symbol=pos.symbol, strategy=pos_strategy, direction=direction,
                    entry_price=pos.price_open, stop_loss=pos.sl, take_profit=pos.tp,
                    size=pos.volume, status=TradeStatus.OPEN, external_id=ticket
                )
                db.add(new_trade)

                # --- AUTO-LOCK SIGNAL FOR WEB AI ---
                base_symbol = self._base_symbol(pos.symbol)
                # Clear old signals for this strategy
                await db.execute(
                    text("UPDATE signals SET is_active = false WHERE symbol = :symbol AND strategy = :strategy"),
                    {"symbol": base_symbol, "strategy": pos_strategy},
                )
                # Create shadow signal for dashboard sync
                shadow_sig = Signal(
                    market_type=MarketType.FOREX, symbol=base_symbol, strategy=pos_strategy,
                    bias=direction, confidence=95, entry_price=pos.price_open,
                    stop_loss=pos.sl, take_profit=pos.tp, is_active=True,
                    reasoning=f"[ADOPTED] {pos_strategy.upper()} position {ticket} detected in MT5. Locking dashboard."
                )
                db.add(shadow_sig)

                await db.commit()
                db_trades.append(new_trade)
                print(f"[SYNC] Dashboard LOCKED for {base_symbol} {pos_strategy.upper()} (Adopted from MT5)")
            else:
                # SYNC SL/TP from MT5 to DB (MT5 is source of truth for running positions)
                updated_existing = False
                if existing.entry_price == 0:
                    existing.entry_price = pos.price_open
                    updated_existing = True
                if existing.stop_loss != pos.sl or existing.take_profit != pos.tp:
                    existing.stop_loss = pos.sl
                    existing.take_profit = pos.tp
                    updated_existing = True
                if updated_existing:
                    db.add(existing)

        # SYNC: DB -> MT5 (Detect closures + journaling)
        for trade in db_trades:
            if not trade.external_id:
                continue

            trade_strategy = getattr(trade, "strategy", "intraday") or "intraday"

            if trade.external_id not in mt5_tickets:
                # ---- TRADE CLOSED ----
                print(f"[{trade.symbol}] ({trade_strategy}) Position {trade.external_id} no longer in MT5. Closing in DB...")

                trade.status = TradeStatus.CLOSED
                trade.updated_at = datetime.now()

                # Clear Signal Cache on Close
                closed_magic = resolve_strategy_magic(trade.symbol, trade_strategy)
                signal_level_cache.clear(trade.symbol, trade_strategy, closed_magic, reason="position_closed_detected")

                # Cooldown per symbol + strategy
                strategy_key = f"{trade.symbol}_{trade_strategy}".upper()
                self.symbol_cooldowns[strategy_key] = datetime.now()
                base_sym = self._base_symbol(trade.symbol)
                self.symbol_cooldowns[f"{base_sym}_{trade_strategy}".upper()] = datetime.now()

                # Fetch exit price from MT5 deal history
                if not trade.exit_price:
                    trade.exit_price = await self._get_current_price(trade.symbol)

                ep = trade.exit_price or 0.0

                # --- ACCURATE JOURNALING ---
                tolerance = trade.entry_price * 0.003

                if trade.take_profit_2 and abs(ep - trade.take_profit_2) < tolerance:
                    trade.exit_reason = "HIT TP2"
                    self.daily_stats["tp_hits"] += 1
                elif trade.take_profit and abs(ep - trade.take_profit) < tolerance:
                    trade.exit_reason = "HIT TP1"
                    self.daily_stats["tp_hits"] += 1
                elif trade.stop_loss and abs(ep - trade.stop_loss) < tolerance:
                    trade.exit_reason = "SL HIT"
                    self.daily_stats["sl_hits"] += 1
                else:
                    is_win = (trade.direction == "BUY" and ep >= trade.entry_price) or \
                             (trade.direction == "SELL" and ep <= trade.entry_price)
                    trade.exit_reason = "HIT TP1" if is_win else "SL HIT"
                    if is_win:
                        self.daily_stats["tp_hits"] += 1
                    else:
                        self.daily_stats["sl_hits"] += 1

                # Deactivate the locked signal for this symbol and strategy
                base_symbol = self._base_symbol(trade.symbol)
                await db.execute(
                    text("UPDATE signals SET is_active = false WHERE symbol = :symbol AND strategy = :strategy"),
                    {"symbol": base_symbol, "strategy": trade_strategy},
                )

                db.add(trade)
                print(f"[JOURNAL] {trade.symbol} ({trade_strategy}) -> {trade.exit_reason} | Entry: {trade.entry_price} | Exit: {ep}")
                continue

            # ---- TRADE STILL OPEN: Manage it ----
            pos = mt5_tickets[trade.external_id]
            curr_price = await self._get_current_price(trade.symbol)
            if not curr_price:
                continue

            # Break-Even logic (move SL to entry when 50% to TP)
            if trade.take_profit and trade.entry_price:
                total_dist = abs(trade.take_profit - trade.entry_price)
                if total_dist > 0:
                    current_dist = abs(curr_price - trade.entry_price)
                    progress = current_dist / total_dist
                    is_profit = (trade.direction == "BUY" and curr_price > trade.entry_price) or \
                                (trade.direction == "SELL" and curr_price < trade.entry_price)

                    if is_profit and progress > 0.5:
                        is_sl_at_orig = (trade.direction == "BUY" and (trade.stop_loss or 0) < trade.entry_price) or \
                                        (trade.direction == "SELL" and (trade.stop_loss or 0) > trade.entry_price)
                        if is_sl_at_orig:
                            trade.stop_loss = trade.entry_price
                            request = {
                                "action": mt5.TRADE_ACTION_SLTP,
                                "symbol": pos.symbol,
                                "position": pos.ticket,
                                "sl": float(trade.stop_loss),
                                "tp": float(trade.take_profit),
                            }
                            safe_mt5_order_send(request, "break_even")
                            logger.info(f"[AUTOPILOT] SL moved to Break-Even for {trade.symbol} ({trade_strategy})")
                            await self._send_notification({
                                "id": f"{trade.symbol}_{trade_strategy}",
                                "headline": f"🛡️ Break-Even Activated: SL moved to entry ({trade.entry_price}) for {trade.symbol} ({trade_strategy.upper()})",
                                "note": "Position secured at entry price."
                            })

            # Liquidity Sweep Protection (SMC Reversal Exit using strategy-specific timeframes)
            reversal_tf = mt5.TIMEFRAME_M15
            if trade_strategy == "scalping":
                reversal_tf = mt5.TIMEFRAME_M5
            elif trade_strategy == "swing":
                reversal_tf = mt5.TIMEFRAME_H4

            rates = await mt5_broker.get_ohlc(trade.symbol, reversal_tf, 20)
            if rates:
                h = [r[2] for r in rates]
                l = [r[3] for r in rates]
                c = [r[4] for r in rates]
                sh, slw = self._get_smc_swing_levels(h, l)
                sweep = self._detect_liquidity_sweep(h, l, c, sh, slw)

                should_exit_smc = (trade.direction == "BUY" and sweep["swept_high"]) or \
                                  (trade.direction == "SELL" and sweep["swept_low"])

                if should_exit_smc:
                    logger.warning(f"[LIQUIDITY EXIT] REVERSAL DETECTED for {trade.symbol} ({trade_strategy}). SL+ (BE).")

                    if (trade.direction == "BUY" and curr_price > trade.entry_price) or \
                       (trade.direction == "SELL" and curr_price < trade.entry_price):
                        # In profit -> move SL to Break Even
                        trade.stop_loss = trade.entry_price
                        modify_req = {
                            "action": mt5.TRADE_ACTION_SLTP,
                            "symbol": pos.symbol,
                            "position": pos.ticket,
                            "sl": float(trade.stop_loss),
                            "tp": float(trade.take_profit),
                        }
                        safe_mt5_order_send(modify_req, "reversal_be")
                        logger.info(f"[AUTOPILOT] Reversal -> SL moved to Break-Even for {trade.symbol} ({trade_strategy})")
                        await self._send_notification({
                            "id": f"{trade.symbol}_{trade_strategy}",
                            "headline": f"⚠️ SMC Reversal Reached: SL+ (BE) activated at {trade.entry_price} for {trade.symbol} ({trade_strategy.upper()})",
                            "note": "Reversal detected in profit zone. Position secured."
                        })
                    else:
                        # In loss -> close immediately
                        logger.warning(f"[AUTOPILOT] Reversal in LOSS zone. Closing {trade.symbol} ({trade_strategy}).")
                        trade.exit_reason = "REVERSAL EXIT"
                        close_type = mt5.ORDER_TYPE_SELL if trade.direction == "BUY" else mt5.ORDER_TYPE_BUY
                        tick = mt5.symbol_info_tick(pos.symbol)
                        if tick:
                            close_req = {
                                "action": mt5.TRADE_ACTION_DEAL,
                                "symbol": pos.symbol,
                                "volume": pos.volume,
                                "type": close_type,
                                "position": pos.ticket,
                                "price": tick.bid if trade.direction == "BUY" else tick.ask,
                                "deviation": 20,
                                "magic": resolve_strategy_magic(pos.symbol, trade_strategy),
                                "comment": "SMC Reversal Exit",
                                "type_time": mt5.ORDER_TIME_GTC,
                                "type_filling": mt5.ORDER_FILLING_FOK,
                            }
                            safe_mt5_order_send(close_req, "reversal_close")
                            await self._send_notification({
                                "id": f"{trade.symbol}_{trade_strategy}",
                                "headline": f"🚨 SMC Reversal Exit: Closed {trade.symbol} ({trade_strategy.upper()}) in loss zone to protect capital",
                                "note": "Exited trade due to SMC structure shift."
                            })
                    continue

            db.add(trade)

        await db.commit()

    # =========================================================================
    # CHECK & EXECUTE SIGNALS (Signal Lock + MT5 Execution)
    # =========================================================================
    async def _check_and_execute_signals(self, db: AsyncSession):
        from app.core.config import settings
        if not getattr(settings, "BACKEND_TRADING_ENABLED", False):
            return
        symbols = ["XAUUSD", "BTCUSD"]
        strategies = ["scalping", "intraday", "swing"]

        for symbol in symbols:
            target_symbol = await mt5_broker._find_symbol(symbol)
            if not target_symbol:
                print(f"[ERROR] Cannot find {symbol} in MT5")
                continue

            base_sym = symbol.upper()

            # ---- CHECK GLOBAL ACTIVE POSITIONS FOR THE SYMBOL ----
            # Get open positions in MT5 directly
            mt5_positions = mt5.positions_get(symbol=target_symbol) or []

            # Get open trades in local DB directly
            check_open = select(Trade).where(
                Trade.symbol.like(f"%{base_sym}%"),
                Trade.status == TradeStatus.OPEN
            )
            open_res = await db.execute(check_open)
            open_db_trades = list(open_res.scalars().all())

            # Auto-close stale DB trades if no matching MT5 positions are open
            if open_db_trades and len(mt5_positions) == 0:
                for stale_trade in open_db_trades:
                    stale_trade.status = TradeStatus.CLOSED
                    stale_trade.exit_reason = "MT5 POSITION CLOSED"
                    stale_trade.exit_price = await self._get_current_price(stale_trade.symbol)
                    stale_trade.updated_at = datetime.now()
                    db.add(stale_trade)
                await db.execute(
                    text("UPDATE signals SET is_active = false WHERE symbol = :symbol"),
                    {"symbol": base_sym},
                )
                await db.commit()
                open_db_trades = []
                print(f"[SYNC] Cleared stale DB trade(s) for {symbol}; no open MT5 position found.")

            # STRICT NO HEDGING RULE: Is there an active position globally for this symbol?
            has_active_position = len(mt5_positions) > 0 or len(open_db_trades) > 0

            for strategy in strategies:
                strategy_key = f"{symbol}_{strategy}".upper()

                # ---- ANTI-SPAM: Skip if currently executing this strategy ----
                if strategy_key in self._executing_symbols:
                    continue

                # ---- COOLDOWN CHECK: 60 seconds per strategy ----
                last_exec = self.last_execution_times.get(strategy_key)
                if last_exec and (datetime.now() - last_exec).total_seconds() < 60:
                    continue

                # ---- GET ANALYSIS (will return locked signal if exists) ----
                analysis = await analysis_service.analyze_symbol(symbol, strategy=strategy, db=db)
                bias = analysis.get("bias")
                confidence = analysis.get("confidence", 0)
                curr_price = analysis.get("price", 0)
                reasoning = analysis.get("reasoning", "")
                is_locked = analysis.get("is_locked", False)

                if bias == "WAIT":
                    continue

                # --- LOCK NEW SIGNAL IF NOT ALREADY LOCKED ---
                if not is_locked:
                    # Deactivate old signals for this symbol and strategy
                    await db.execute(
                        text("UPDATE signals SET is_active = false WHERE symbol = :symbol AND strategy = :strategy"),
                        {"symbol": base_sym, "strategy": strategy},
                    )
                    # Compute dynamic levels
                    dynamic = await self._compute_dynamic_levels(symbol, curr_price, bias, strategy=strategy)
                    if not dynamic:
                        continue
                    # Save new locked signal
                    new_sig = Signal(
                        market_type=MarketType.FOREX,
                        symbol=base_sym,
                        strategy=strategy,
                        bias=bias,
                        confidence=confidence,
                        entry_price=curr_price,
                        stop_loss=dynamic["sl"],
                        take_profit=dynamic["tp"],
                        take_profit_2=dynamic["tp2"],
                        entry_zone=f"{dynamic['entry_low']} - {dynamic['entry_high']}",
                        reasoning=reasoning,
                        is_active=True
                    )
                    db.add(new_sig)
                    await db.commit()
                    logger.info(f"[SIGNAL LOCK] Locked new {strategy.upper()} {bias} setup for {symbol} | SL: {dynamic['sl']} | TP: {dynamic['tp']} | Zone: {dynamic['entry_low']} - {dynamic['entry_high']}")

                    sl_price = dynamic["sl"]
                    tp_price = dynamic["tp"]
                    entry_low = dynamic["entry_low"]
                    entry_high = dynamic["entry_high"]
                else:
                    sl_price = analysis.get("sl")
                    tp_price = analysis.get("tp")
                    if not sl_price or not tp_price:
                        continue

                    entry_zone = analysis.get("entry_zone")
                    entry_low, entry_high = None, None
                    if entry_zone:
                        try:
                            low_str, high_str = entry_zone.split(" - ")
                            entry_low = float(low_str)
                            entry_high = float(high_str)
                        except:
                            pass
                    if not entry_low or not entry_high:
                        # Fallback ATR-based zone
                        entry_price = analysis.get("entry_price") or curr_price
                        is_btc = "BTC" in symbol.upper()
                        atr_pct = 0.004 if is_btc else 0.001 if strategy == "scalping" else 0.040 if is_btc else 0.010 if strategy == "swing" else 0.015 if is_btc else 0.0035
                        atr = entry_price * atr_pct
                        if bias == "BUY":
                            entry_low = round(entry_price - atr * 0.1, 0 if is_btc else 2)
                            entry_high = round(entry_price + atr * 0.2, 0 if is_btc else 2)
                        else:
                            entry_high = round(entry_price + atr * 0.1, 0 if is_btc else 2)
                            entry_low = round(entry_price - atr * 0.2, 0 if is_btc else 2)

                # ---- ENTRY ZONE TOUCH CHECK ----
                inside_zone = entry_low <= curr_price <= entry_high
                if not inside_zone:
                    print(f"[AUTOPILOT] {symbol} {strategy.upper()} {bias} at {curr_price} is OUTSIDE Entry Zone ({entry_low} - {entry_high}). Awaiting entry touch...")
                    continue

                # ---- EXECUTION DECISION ----
                # directional guard check passing strategy + magic_number
                open_positions_for_guard = []
                for pos in mt5_positions:
                    open_positions_for_guard.append({
                        "symbol": pos.symbol,
                        "strategy": resolve_strategy_from_magic(pos.symbol, getattr(pos, "magic", 0)),
                        "magic_number": getattr(pos, "magic", 0),
                        "side": "BUY" if pos.type == mt5.POSITION_TYPE_BUY else "SELL",
                    })
                for t in open_db_trades:
                    if t.external_id and any(str(pos.ticket) == str(t.external_id) for pos in mt5_positions):
                        continue
                    t_magic = resolve_strategy_magic(t.symbol, t.strategy)
                    open_positions_for_guard.append({
                        "symbol": t.symbol,
                        "strategy": t.strategy,
                        "magic_number": t_magic,
                        "side": t.direction,
                    })

                magic_number = resolve_strategy_magic(symbol, strategy)
                guard_res = check_directional_conflict(
                    symbol=symbol,
                    side=bias,
                    confluence_score=confidence,
                    open_positions=open_positions_for_guard,
                    strategy=strategy,
                    magic_number=magic_number,
                )
                if not guard_res.get("allowed", False):
                    # Skip execution if guard blocks it
                    continue

                limit_hit, limit_meta = await self._daily_loss_limit_hit()
                if limit_hit:
                    continue

                # ---- EXECUTE IN MT5 (with lock to prevent spam) ----
                self._executing_symbols.add(strategy_key)
                try:
                    order_amount = self.lot_size
                    if self.risk_settings.get("risk_sizing_enabled", True):
                        risk_volume = await mt5_broker.calculate_risk_volume(
                            symbol=symbol,
                            entry_price=curr_price,
                            sl=sl_price,
                            risk_percent=float(self.risk_settings.get("risk_per_trade_pct", 0.65)),
                        )
                        if risk_volume:
                            order_amount = risk_volume

                    print(f"[AUTOPILOT] EXECUTING {symbol} {strategy.upper()} {bias} at {curr_price} | SL: {sl_price} | TP: {tp_price}")

                    self.last_execution_times[strategy_key] = datetime.now()

                    res = await execution_engine.execute_signal(
                        db=db,
                        symbol=symbol,
                        side=bias,
                        amount=order_amount,
                        sl=sl_price,
                        tp=tp_price,
                        strategy=strategy
                    )

                    sig_id = f"{symbol}_{strategy}_{bias}_{datetime.now().strftime('%Y%m%d_%H%M')}"
                    if res.get("ok"):
                        logger.info(f"[AUTOPILOT] SUCCESS: {symbol} {strategy.upper()} {bias} trade opened!")
                        self._save_history(sig_id)

                        # Update the trade record with TP2
                        trade_id = res.get("trade_id")
                        if trade_id:
                            tp2_val = analysis.get("tp2") or (dynamic["tp2"] if not is_locked else None)
                            if tp2_val:
                                trade_rec = await db.get(Trade, trade_id)
                                if trade_rec:
                                    trade_rec.take_profit_2 = tp2_val
                                    db.add(trade_rec)
                                    await db.commit()
                    else:
                        logger.error(f"[AUTOPILOT] FAILED: {res.get('msg')} | {res.get('detail', '')}")
                        # Immediately unlock the signal since execution failed
                        await db.execute(
                            text("UPDATE signals SET is_active = false WHERE symbol = :symbol AND strategy = :strategy"),
                            {"symbol": base_sym, "strategy": strategy},
                        )
                        await db.commit()
                        logger.info(f"[SELF-HEALING] Immediately unlocked {strategy.upper()} signal for {symbol} due to failed execution")

                finally:
                    self._executing_symbols.discard(strategy_key)

    # =========================================================================
    # MONITOR LOOP
    # =========================================================================
    async def _monitor_loop(self):
        while self.is_running:
            try:
                async with AsyncSessionLocal() as session:
                    # ALWAYS sync trades from MT5 to DB (adopt positions, detect SL/TP hits, close stale DB trades)
                    await self._process_trades(session)

                    if self.autopilot_enabled:
                        print(f"[{datetime.now().strftime('%H:%M:%S')}] AI Scanning Market...")
                        await self._check_and_execute_signals(session)

            except Exception as e:
                print(f"[ERROR] [TRADE MANAGER] {type(e).__name__}: {e}")
                import traceback
                traceback.print_exc()

            await asyncio.sleep(5)

trade_manager = TradeManager()
