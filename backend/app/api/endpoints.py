import asyncio
import os
import random
from typing import Any, Optional
from datetime import datetime, timezone

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from pydantic import BaseModel, Field
import httpx
import MetaTrader5 as mt5

from app.core.database import get_db
from app.core.config import settings
from app.services.mock_data import MOCK_SIGNALS, JOURNAL, BACKTEST_SUMMARY
from app.services.trade_manager import trade_manager
from app.services.execution_engine import execution_engine
from app.services.broker.meta_api import mt5_broker
from app.services.analysis_service import analysis_service

router = APIRouter()

class ManualOverrideRequest(BaseModel):
    symbol: str
    override: str = Field(min_length=2, max_length=32)
    aggression: int = Field(ge=0, le=100)
    risk_cap: float = Field(ge=0.0, le=5.0)

class TradeExecutionRequest(BaseModel):
    symbol: str
    side: str = Field(description="BUY, SELL, YES, NO")
    amount: float = Field(gt=0.0)
    price: float | None = None
    sl: float | None = None
    tp: float | None = None
    strategy: str = Field(default="intraday")

class RiskSettingsRequest(BaseModel):
    risk_per_trade_pct: float = Field(default=0.65, ge=0.05, le=5.0)
    max_daily_loss_pct: float = Field(default=2.0, ge=0.1, le=20.0)
    risk_sizing_enabled: bool = True
    daily_loss_guard_enabled: bool = True
    smart_wait_enabled: bool = True
    lot_size: float = Field(default=1.0, ge=0.01, le=100.0)
    allowed_risk_levels: list[str] = Field(default=["Low", "Medium", "High", "Elevated"])

class ConnectionManager:
    def __init__(self) -> None:
        self.active_connections: list[WebSocket] = []

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def send_personal(self, payload: dict[str, Any], websocket: WebSocket) -> None:
        await websocket.send_json(payload)

    async def broadcast(self, payload: dict[str, Any]) -> None:
        dead_connections: list[WebSocket] = []

        for connection in self.active_connections:
            try:
                await connection.send_json(payload)
            except Exception:
                dead_connections.append(connection)

        for connection in dead_connections:
            self.disconnect(connection)

manager = ConnectionManager()

from app.services.trade_manager import trade_manager
trade_manager.on_notification.append(manager.broadcast)

def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()

async def build_live_payload(counter: int, strategy: Optional[str] = None, db: Optional[AsyncSession] = None) -> dict[str, Any]:
    symbols = ["XAUUSD", "BTCUSD"]
    symbol = symbols[counter % len(symbols)]

    strat = strategy or "intraday"
    analysis = await analysis_service.analyze_symbol(symbol, strategy=strat, db=db)

    # Include locked signal levels (SL/TP/TP2/entry) so frontend shows SAME values as MT5
    payload = {
        "id": f"{symbol.lower()}_{strat}",
        "symbol": symbol,
        "strategy": strat,
        "bias": analysis.get("bias", "WAIT"),
        "confidence": analysis.get("confidence", 50),
        "momentum": analysis.get("momentum", 50),
        "trend": analysis.get("trend", 50),
        "price": analysis.get("price", 0.0),
        "factors": analysis.get("factors", {}),
        "reasoning": analysis.get("reasoning", ""),
        "insights": analysis.get("insights", []),
        "technical_factors": analysis.get("technical_factors", {}),
        "type": "signal.update",
        "latency": random.randint(20, 45),
        "headline": f"{symbol} ({strat.title()}): Real-time analysis suggests {analysis['bias']} with {analysis['confidence']}% confidence.",
        "updatedAt": utc_now_iso(),
    }

    # Add locked signal levels if available (from analysis_service when signal is locked)
    if analysis.get("sl") is not None:
        payload["sl"] = analysis["sl"]
    if analysis.get("tp") is not None:
        payload["tp"] = analysis["tp"]
    if analysis.get("tp2") is not None:
        payload["tp2"] = analysis["tp2"]
    if analysis.get("entry_price") is not None:
        payload["entry_price"] = analysis["entry_price"]
    if analysis.get("rr") is not None:
        payload["rr"] = analysis["rr"]
    if analysis.get("is_locked"):
        payload["is_locked"] = True

    return payload

def trade_pnl_value(trade: Any) -> float:
    if trade.pnl is not None:
        return float(trade.pnl)

    exit_price = trade.exit_price or trade.entry_price
    is_win = (trade.direction == "BUY" and exit_price >= trade.entry_price) or (
        trade.direction == "SELL" and exit_price <= trade.entry_price
    )
    return 2000.0 if is_win else -1000.0

def serialize_db_trade(trade: Any) -> dict[str, Any]:
    return {
        "id": trade.id,
        "symbol": trade.symbol,
        "strategy": getattr(trade, "strategy", "intraday") or "intraday",
        "side": trade.direction,
        "volume": float(trade.size or 0.0),
        "entry": float(trade.entry_price or 0.0),
        "sl": float(trade.stop_loss or 0.0),
        "tp": float(trade.take_profit or 0.0),
        "tp2": float(trade.take_profit_2 or 0.0),
        "pnl": float(trade.pnl or 0.0),
        "status": getattr(trade.status, "value", str(trade.status)),
        "external_id": trade.external_id,
        "updated_at": trade.updated_at.isoformat() if trade.updated_at else None,
    }

async def fetch_trade_snapshots(db: AsyncSession) -> dict[str, Any]:
    from sqlalchemy import select
    from app.models.trade import Trade, TradeStatus

    open_stmt = select(Trade).where(Trade.status == TradeStatus.OPEN).order_by(Trade.updated_at.desc())
    closed_stmt = select(Trade).where(Trade.status == TradeStatus.CLOSED).order_by(Trade.updated_at.asc())

    open_result = await db.execute(open_stmt)
    closed_result = await db.execute(closed_stmt)
    open_trades = open_result.scalars().all()
    closed_trades = closed_result.scalars().all()

    closed_pnl = [trade_pnl_value(trade) for trade in closed_trades]
    gross_profit = sum(value for value in closed_pnl if value > 0)
    gross_loss = abs(sum(value for value in closed_pnl if value < 0))
    wins = len([value for value in closed_pnl if value > 0])
    losses = len([value for value in closed_pnl if value <= 0])
    total = wins + losses
    trading_days = len({trade.updated_at.strftime("%Y-%m-%d") for trade in closed_trades if trade.updated_at})

    return {
        "open": [serialize_db_trade(trade) for trade in open_trades],
        "closed": [serialize_db_trade(trade) for trade in closed_trades],
        "stats": {
            "closed_trades": total,
            "wins": wins,
            "losses": losses,
            "win_rate": round((wins / total) * 100, 1) if total else 0.0,
            "gross_profit": round(gross_profit, 2),
            "gross_loss": round(gross_loss, 2),
            "profit_factor": round(gross_profit / gross_loss, 2) if gross_loss else (round(gross_profit, 2) if gross_profit else 0.0),
            "net_profit": round(sum(closed_pnl), 2),
            "trading_days": trading_days,
        },
    }

def pct(value: float, total: float) -> int:
    if total <= 0:
        return 0
    return max(0, min(100, round((value / total) * 100)))

def build_challenge_payload(account: dict[str, Any], trade_snapshot: dict[str, Any]) -> dict[str, Any]:
    initial_balance = 100000.0
    profit_target = 10000.0
    risk_settings = trade_manager.get_risk_settings()
    daily_loss_limit_pct = float(risk_settings.get("max_daily_loss_pct", 3.0) or 3.0)
    max_drawdown_pct = 10.0
    trading_days_target = 10

    net_profit = float(trade_snapshot["stats"]["net_profit"])
    equity = float(account.get("equity") or 0.0)
    if equity <= 0:
        equity = initial_balance + net_profit

    balance = float(account.get("balance") or 0.0)
    if balance <= 0:
        balance = initial_balance + net_profit

    current_profit = equity - initial_balance
    daily_points = float(trade_manager.daily_stats.get("total_points", 0.0) or 0.0)
    daily_loss_used_pct = abs(min(0.0, daily_points)) / initial_balance * 100
    drawdown_used_pct = abs(min(0.0, current_profit)) / initial_balance * 100
    trading_days = int(trade_snapshot["stats"]["trading_days"])

    rules = [
        {
            "id": "profit-target",
            "label": "Profit target",
            "value": f"${profit_target:,.0f}",
            "current": f"${current_profit:,.0f}",
            "progress": pct(max(current_profit, 0.0), profit_target),
            "status": "On track" if current_profit < profit_target else "Passed",
            "tone": "emerald",
            "breached": False,
        },
        {
            "id": "daily-loss",
            "label": "Daily loss",
            "value": f"{daily_loss_limit_pct:.1f}%",
            "current": f"{daily_loss_used_pct:.2f}% used",
            "progress": pct(daily_loss_used_pct, daily_loss_limit_pct),
            "status": "Safe" if daily_loss_used_pct < daily_loss_limit_pct else "Breach",
            "tone": "cyan" if daily_loss_used_pct < daily_loss_limit_pct else "rose",
            "breached": daily_loss_used_pct >= daily_loss_limit_pct,
        },
        {
            "id": "max-drawdown",
            "label": "Max drawdown",
            "value": f"{max_drawdown_pct:.1f}%",
            "current": f"{drawdown_used_pct:.2f}% used",
            "progress": pct(drawdown_used_pct, max_drawdown_pct),
            "status": "Controlled" if drawdown_used_pct < max_drawdown_pct else "Breach",
            "tone": "amber" if drawdown_used_pct < max_drawdown_pct else "rose",
            "breached": drawdown_used_pct >= max_drawdown_pct,
        },
        {
            "id": "trading-days",
            "label": "Trading days",
            "value": f"{trading_days_target} days",
            "current": f"{trading_days} complete",
            "progress": pct(trading_days, trading_days_target),
            "status": "Complete" if trading_days >= trading_days_target else f"{max(0, trading_days_target - trading_days)} left",
            "tone": "emerald",
            "breached": False,
        },
    ]

    return {
        "account_size": initial_balance,
        "balance": round(balance, 2),
        "equity": round(equity, 2),
        "profit_target": profit_target,
        "current_profit": round(current_profit, 2),
        "profit_left": round(max(0.0, profit_target - current_profit), 2),
        "daily_loss_left_pct": round(max(0.0, daily_loss_limit_pct - daily_loss_used_pct), 2),
        "max_drawdown_left_pct": round(max(0.0, max_drawdown_pct - drawdown_used_pct), 2),
        "consistency_score": max(0, min(100, 72 + min(20, trade_snapshot["stats"]["closed_trades"] * 2))),
        "rules": rules,
        "breach": any(rule["breached"] for rule in rules),
        "phase": "Phase 1 Evaluation",
        "time": utc_now_iso(),
    }


@router.get("/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "timestamp": utc_now_iso(),
    }

@router.get("/system-status")
async def system_status(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    # mt5_connected
    mt5_connected = False
    try:
        mt5_connected = bool(await mt5_broker._ensure_initialized())
    except Exception:
        pass

    # supabase_connected
    supabase_connected = False
    try:
        from sqlalchemy import text
        res = await db.execute(text("SELECT 1"))
        if res is not None:
            supabase_connected = True
    except Exception:
        pass

    # active_positions (read-only count)
    active_positions = 0
    try:
        if mt5_connected:
            positions = mt5.positions_get()
            if positions is not None:
                active_positions = len(positions)
    except Exception:
        pass

    # pending_orders (read-only count)
    pending_orders = 0
    try:
        if mt5_connected:
            orders = mt5.orders_get()
            if orders is not None:
                pending_orders = len(orders)
    except Exception:
        pass

    return {
        "mt5_connected": mt5_connected,
        "supabase_connected": supabase_connected,
        "active_positions": active_positions,
        "pending_orders": pending_orders,
        "engine_mode": settings.SIGNAL_ENGINE_MODE,
        "allow_foolfx_primary_execution": settings.ALLOW_FOOLFX_PRIMARY_EXECUTION,
        "mt5_order_send_enabled": settings.MT5_ORDER_SEND_ENABLED,
        "backend_trading_enabled": settings.BACKEND_TRADING_ENABLED,
        "allow_real_order_send": settings.ALLOW_REAL_ORDER_SEND,
        "signal_engine_mode": settings.SIGNAL_ENGINE_MODE,
        "timestamp": utc_now_iso(),
    }

@router.get("/signals")
async def get_signals(strategy: Optional[str] = Query(None), db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    items = []
    strategies = [strategy] if strategy else ["scalping", "intraday", "swing"]

    for strat in strategies:
        for index, s in enumerate(MOCK_SIGNALS):
            if s.get("market") != "POLYMARKET":
                items.append(await build_live_payload(index, strategy=strat, db=db))
            else:
                items.append({**s, "id": f"{s['symbol'].lower()}_{strat}", "strategy": strat, "lastUpdate": "Just now"})
    return {
        "items": items,
        "time": utc_now_iso(),
    }

@router.get("/signals/{symbol}")
async def get_signal(symbol: str, strategy: Optional[str] = Query(None), db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    normalized = symbol.upper()
    strat = strategy or "intraday"
    for index, signal in enumerate(MOCK_SIGNALS):
        if signal["symbol"] == normalized:
            return await build_live_payload(index, strategy=strat, db=db)
    return {
        "status": "not_found",
        "symbol": normalized,
        "time": utc_now_iso(),
    }

@router.get("/backtest/summary")
async def get_backtest_summary() -> dict[str, Any]:
    return {
        **BACKTEST_SUMMARY,
        "time": utc_now_iso(),
    }

@router.get("/journal")
async def get_journal(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    from sqlalchemy import select, or_
    from app.models.trade import Trade, TradeStatus

    stmt = select(Trade).where(
        or_(Trade.status == TradeStatus.CLOSED, Trade.status == TradeStatus.OPEN)
    ).order_by(Trade.updated_at.desc())
    result = await db.execute(stmt)
    trades = result.scalars().all()

    items = []
    for t in trades:
        is_open = t.status == TradeStatus.OPEN

        # Display status: Use stored exit_reason directly
        # CLEAN: Just "HIT TP1", "HIT TP2", "SL HIT", "REVERSAL EXIT", or "RUNNING"
        if is_open:
            display_status = "RUNNING"
        elif t.exit_reason:
            display_status = t.exit_reason
        else:
            # Fallback if no exit_reason stored
            ep = t.exit_price or t.entry_price
            is_win = (t.direction == "BUY" and ep >= t.entry_price) or \
                     (t.direction == "SELL" and ep <= t.entry_price)
            display_status = "HIT TP1" if is_win else "SL HIT"

        # AI note based on direction
        ai_note = "M15 Reclaim + M5 Demand Zone entry." if t.direction == "BUY" else "M15 Sweep + M5 Supply Zone entry."

        items.append({
            "time": t.updated_at.strftime("%H:%M"),
            "symbol": t.symbol,
            "bias": t.direction,
            "confidence": 80,  # Display confidence
            "resultR": display_status,
            "note": f"AI: {ai_note} Entry: {t.entry_price:.2f} | SL: {t.stop_loss or 0:.2f} | TP: {t.take_profit or 0:.2f}",
        })

    return {
        "items": items,
        "time": utc_now_iso(),
    }

@router.get("/stats/daily")
async def get_daily_stats() -> dict[str, Any]:
    return {
        **trade_manager.daily_stats,
        "time": utc_now_iso(),
    }

@router.get("/stats/calendar")
async def get_calendar_stats(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    from sqlalchemy import select
    from app.models.trade import Trade, TradeStatus
    import random
    from datetime import datetime

    stmt = select(Trade).where(Trade.status == TradeStatus.CLOSED).order_by(Trade.updated_at.asc())
    result = await db.execute(stmt)
    trades = result.scalars().all()

    daily_pnl = {}

    for t in trades:
        date_str = t.updated_at.strftime("%Y-%m-%d")
        if date_str not in daily_pnl:
            daily_pnl[date_str] = {"pnl": 0.0, "trades": 0}

        # Determine PnL
        if t.pnl is not None:
            pnl = t.pnl
        else:
            ep = t.exit_price or t.entry_price
            is_win = (t.direction == "BUY" and ep >= t.entry_price) or \
                     (t.direction == "SELL" and ep <= t.entry_price)
            # Simulated PnL for demo purposes if not available
            # Assume risk is 1%, reward is 2%. On a 100k account, risk is 1000, reward is 2000.
            pnl = 2000.0 if is_win else -1000.0

        daily_pnl[date_str]["pnl"] += pnl
        daily_pnl[date_str]["trades"] += 1

    # Format for frontend
    calendar_data = [
        {"date": date, "pnl": round(data["pnl"], 2), "trades": data["trades"]}
        for date, data in daily_pnl.items()
    ]

    return {
        "calendar": calendar_data,
        "time": utc_now_iso(),
    }

@router.get("/stats/prop-firm")
async def get_prop_firm_stats(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    from sqlalchemy import select
    from app.models.trade import Trade, TradeStatus

    stmt = select(Trade).where(Trade.status == TradeStatus.CLOSED).order_by(Trade.updated_at.asc())
    result = await db.execute(stmt)
    trades = result.scalars().all()

    initial_balance = 100000.0
    current_equity = initial_balance
    equity_curve = [{"date": "Start", "equity": initial_balance}]

    wins = 0
    losses = 0
    gross_profit = 0.0
    gross_loss = 0.0

    for t in trades:
        date_str = t.updated_at.strftime("%Y-%m-%d")

        # Determine PnL
        if t.pnl is not None:
            pnl = t.pnl
        else:
            ep = t.exit_price or t.entry_price
            is_win = (t.direction == "BUY" and ep >= t.entry_price) or \
                     (t.direction == "SELL" and ep <= t.entry_price)
            # Simulated PnL
            pnl = 2000.0 if is_win else -1000.0

        current_equity += pnl

        if len(equity_curve) > 0 and equity_curve[-1]["date"] == date_str:
            equity_curve[-1]["equity"] = round(current_equity, 2)
        else:
            equity_curve.append({"date": date_str, "equity": round(current_equity, 2)})

        if pnl > 0:
            wins += 1
            gross_profit += pnl
        else:
            losses += 1
            gross_loss += abs(pnl)

    total_trades = wins + losses
    win_rate = (wins / total_trades * 100) if total_trades > 0 else 0
    profit_factor = (gross_profit / gross_loss) if gross_loss > 0 else (gross_profit if gross_profit > 0 else 0)
    avg_win = (gross_profit / wins) if wins > 0 else 0
    avg_loss = (gross_loss / losses) if losses > 0 else 0

    return {
        "stats": {
            "winRate": round(win_rate, 1),
            "profitFactor": round(profit_factor, 2),
            "averageWin": round(avg_win, 2),
            "averageLoss": round(avg_loss, 2),
            "totalTrades": total_trades,
            "netProfit": round(current_equity - initial_balance, 2)
        },
        "equityCurve": equity_curve,
        "time": utc_now_iso()
    }

@router.get("/dashboard/summary")
async def get_dashboard_summary(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    account = await mt5_broker.get_balance()
    diagnostics = await mt5_broker.get_diagnostics()
    trade_snapshot = await fetch_trade_snapshots(db)
    challenge = build_challenge_payload(account, trade_snapshot)

    active_signal: dict[str, Any]
    try:
        active_signal = await build_live_payload(0, db=db)
    except Exception:
        fallback = next((item for item in MOCK_SIGNALS if item.get("market") != "POLYMARKET"), MOCK_SIGNALS[0])
        active_signal = {
            "symbol": fallback.get("symbol", "XAUUSD"),
            "bias": fallback.get("bias", "WAIT"),
            "confidence": fallback.get("confidence", 0),
        }

    return {
        "account": account,
        "daily": trade_manager.daily_stats,
        "active_signal": active_signal,
        "challenge": {
            "phase": challenge["phase"],
            "breach": challenge["breach"],
            "current_profit": challenge["current_profit"],
            "profit_left": challenge["profit_left"],
            "consistency_score": challenge["consistency_score"],
        },
        "health": {
            "api": "ok",
            "mt5": "connected" if diagnostics["terminal_connected"] else "offline",
            "websocket_connections": len(manager.active_connections),
            "autopilot_enabled": trade_manager.autopilot_enabled,
        },
        "time": utc_now_iso(),
    }

@router.get("/terminal")
async def get_terminal_snapshot(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    diagnostics = await mt5_broker.get_diagnostics()
    account = await mt5_broker.get_balance()
    positions = await mt5_broker.get_positions()
    trade_snapshot = await fetch_trade_snapshots(db)

    return {
        "account": account,
        "mt5": diagnostics,
        "positions": positions,
        "db_open_trades": trade_snapshot["open"],
        "risk_settings": trade_manager.get_risk_settings(),
        "autopilot": {
            "enabled": trade_manager.autopilot_enabled,
            "requires_manual_arm": trade_manager.requires_manual_arm,
            "lot_size": trade_manager.lot_size,
        },
        "time": utc_now_iso(),
    }

@router.get("/mt5/diagnostics")
async def get_mt5_diagnostics() -> dict[str, Any]:
    diagnostics = await mt5_broker.get_diagnostics()
    return {"diagnostics": diagnostics, "time": utc_now_iso()}

@router.get("/challenge/status")
async def get_challenge_status(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    account = await mt5_broker.get_balance()
    trade_snapshot = await fetch_trade_snapshots(db)
    return build_challenge_payload(account, trade_snapshot)

@router.get("/leaderboard")
async def get_leaderboard(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    account = await mt5_broker.get_balance()
    trade_snapshot = await fetch_trade_snapshots(db)
    stats = trade_snapshot["stats"]
    equity = float(account.get("equity") or 100000.0 + stats["net_profit"])
    roi = ((equity - 100000.0) / 100000.0) * 100
    consistency = max(30, min(96, 70 + stats["win_rate"] * 0.2 - min(20, stats["losses"] * 2)))
    drawdown = max(0.0, abs(min(0.0, equity - 100000.0)) / 100000.0 * 100)

    rows = [
        {
            "rank": 1,
            "name": "DFX Alpha Desk",
            "roi": "+18.6%",
            "consistency": 92,
            "drawdown": "3.1%",
            "badge": "Elite Trader",
        },
        {
            "rank": 2,
            "name": "Connected MT5 Account",
            "roi": f"{roi:+.1f}%",
            "consistency": round(consistency),
            "drawdown": f"{drawdown:.1f}%",
            "badge": "Live" if account.get("equity") else "Offline",
        },
        {
            "rank": 3,
            "name": "Jakarta Scalper",
            "roi": "+14.2%",
            "consistency": 87,
            "drawdown": "4.4%",
            "badge": "Risk Master",
        },
        {
            "rank": 4,
            "name": "London Session Pro",
            "roi": "+11.9%",
            "consistency": 81,
            "drawdown": "5.2%",
            "badge": "Sniper",
        },
    ]

    return {
        "rows": rows,
        "source": "derived-from-local-trades",
        "stats": stats,
        "time": utc_now_iso(),
    }

@router.get("/ib/status")
async def get_ib_status() -> dict[str, Any]:
    diagnostics = await mt5_broker.get_diagnostics()
    credentials = diagnostics["credentials"]
    checks = [
        {
            "label": "MT5 login env",
            "ok": credentials["login_configured"],
            "detail": credentials["login_masked"] or "MT5_LOGIN belum terisi",
        },
        {
            "label": "Broker server env",
            "ok": credentials["server_configured"],
            "detail": credentials["server"] or "MT5_SERVER belum terisi",
        },
        {
            "label": "Terminal session",
            "ok": diagnostics["terminal_connected"],
            "detail": "Terminal connected" if diagnostics["terminal_connected"] else "Buka MT5 desktop lalu reload dashboard",
        },
        {
            "label": "Account match",
            "ok": diagnostics["account_match"],
            "detail": "Env login cocok dengan terminal" if diagnostics["account_match"] else "Cek akun MT5 yang sedang login",
        },
    ]

    status = "verified" if all(item["ok"] for item in checks) else "action_required"
    return {
        "status": status,
        "account": diagnostics["account"],
        "server": credentials["server"],
        "required_next_step": "IB referral validator belum diaktifkan; fase ini hanya validasi lokal/env." if status == "verified" else "Lengkapi .env dan pastikan terminal MT5 terbuka.",
        "checks": checks,
        "time": utc_now_iso(),
    }

@router.get("/admin/overview")
async def get_admin_overview(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    diagnostics = await mt5_broker.get_diagnostics()
    trade_snapshot = await fetch_trade_snapshots(db)
    open_count = len(trade_snapshot["open"])

    metrics = [
        {"label": "Active users", "value": "1", "detail": "Local operator session"},
        {"label": "IB validations", "value": "0", "detail": "Validator backend belum aktif"},
        {"label": "Signal providers", "value": "2", "detail": "XAUUSD dan BTCUSD analysis stream"},
        {"label": "Alerts queue", "value": str(len(manager.active_connections)), "detail": "Websocket clients connected"},
    ]
    queues = [
        {"title": "MT5 bridge", "detail": "Connected" if diagnostics["terminal_connected"] else "Terminal offline or credentials incomplete", "status": "Healthy" if diagnostics["terminal_connected"] else "Review"},
        {"title": "Open trade audit", "detail": f"{open_count} DB trade(s) open", "status": "Watch" if open_count else "Clear"},
        {"title": "Execution engine", "detail": "Autopilot enabled" if trade_manager.autopilot_enabled else "Manual arm required", "status": "Active" if trade_manager.autopilot_enabled else "Standby"},
        {"title": "Notification delivery", "detail": f"{len(manager.active_connections)} live dashboard connection(s)", "status": "Healthy"},
    ]

    return {
        "metrics": metrics,
        "queues": queues,
        "provider_status": {
            "mt5": "connected" if diagnostics["terminal_connected"] else "offline",
            "signals": "available",
            "database": "available",
        },
        "time": utc_now_iso(),
    }

@router.get("/risk/settings")
async def get_risk_settings() -> dict[str, Any]:
    return {
        "settings": trade_manager.get_risk_settings(),
        "time": utc_now_iso(),
    }

@router.post("/risk/settings")
async def update_risk_settings(payload: RiskSettingsRequest) -> dict[str, Any]:
    settings = trade_manager.update_risk_settings(payload.model_dump())
    await manager.broadcast({"type": "risk.settings.updated", "settings": settings, "time": utc_now_iso()})
    return {"ok": True, "settings": settings, "time": utc_now_iso()}

@router.get("/autopilot/status")
async def get_autopilot_status(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    from sqlalchemy import select
    from app.models.trade import Trade, TradeStatus

    await mt5_broker._ensure_initialized()
    mt5_positions = mt5.positions_get() or []

    stmt = select(Trade).where(Trade.status == TradeStatus.OPEN).order_by(Trade.updated_at.desc())
    result = await db.execute(stmt)
    open_trades = result.scalars().all()

    return {
        "enabled": trade_manager.autopilot_enabled,
        "requires_manual_arm": trade_manager.requires_manual_arm,
        "lot_size": trade_manager.lot_size,
        "risk_settings": trade_manager.get_risk_settings(),
        "mt5_positions": [
            {
                "ticket": position.ticket,
                "symbol": position.symbol,
                "volume": position.volume,
                "price_open": position.price_open,
                "sl": position.sl,
                "tp": position.tp,
                "profit": position.profit,
            }
            for position in mt5_positions
        ],
        "db_open_trades": [
            {
                "id": trade.id,
                "symbol": trade.symbol,
                "direction": trade.direction,
                "entry_price": trade.entry_price,
                "sl": trade.stop_loss,
                "tp": trade.take_profit,
                "tp2": trade.take_profit_2,
                "external_id": trade.external_id,
                "updated_at": trade.updated_at.isoformat() if trade.updated_at else None,
            }
            for trade in open_trades
        ],
        "time": utc_now_iso(),
    }

@router.post("/manual-override")
async def manual_override(payload: ManualOverrideRequest) -> dict[str, Any]:
    event = {
        "type": "manual.override",
        "symbol": payload.symbol.upper(),
        "override": payload.override,
        "aggression": payload.aggression,
        "risk_cap": payload.risk_cap,
        "time": utc_now_iso(),
    }
    if payload.override == "Flat":
        trade_manager.autopilot_enabled = False
    elif payload.override == "AI Bias":
        trade_manager.autopilot_enabled = True
    trade_manager.update_risk_settings({"risk_per_trade_pct": payload.risk_cap})

    await manager.broadcast(event)
    return {"ok": True, "event": event}

@router.post("/trade/execute")
async def execute_trade(payload: TradeExecutionRequest, db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    # --- SAFETY KILL SWITCH: block unless ALL flags are true ---
    _trading_enabled = getattr(settings, "BACKEND_TRADING_ENABLED", False)
    _order_send_enabled = getattr(settings, "MT5_ORDER_SEND_ENABLED", False)
    _real_order_allowed = getattr(settings, "ALLOW_REAL_ORDER_SEND", False)
    _all_flags_ok = _trading_enabled and _order_send_enabled and _real_order_allowed

    # Additional gate for foolfx_primary engine mode
    _engine_mode = str(getattr(settings, "SIGNAL_ENGINE_MODE", "foolfx_primary")).strip().lower()
    if _engine_mode == "foolfx_primary":
        _foolfx_allowed = getattr(settings, "ALLOW_FOOLFX_PRIMARY_EXECUTION", False)
        _all_flags_ok = _all_flags_ok and _foolfx_allowed

    if not _all_flags_ok:
        _blocked_by = []
        if not _trading_enabled: _blocked_by.append("BACKEND_TRADING_ENABLED")
        if not _order_send_enabled: _blocked_by.append("MT5_ORDER_SEND_ENABLED")
        if not _real_order_allowed: _blocked_by.append("ALLOW_REAL_ORDER_SEND")
        if _engine_mode == "foolfx_primary" and not getattr(settings, "ALLOW_FOOLFX_PRIMARY_EXECUTION", False):
            _blocked_by.append("ALLOW_FOOLFX_PRIMARY_EXECUTION")
        logger.warning(f"[SAFETY KILLED] execute_trade blocked. Blocked by: {' | '.join(_blocked_by)}")
        return {"ok": False, "status": "blocked", "message": f"Trading blocked by kill switch. Disabled flags: {', '.join(_blocked_by)}"}

    result = await execution_engine.execute_signal(
        db=db, symbol=payload.symbol, side=payload.side, amount=payload.amount,
        price=payload.price, sl=payload.sl, tp=payload.tp, strategy=payload.strategy
    )
    if result.get("ok"):
        await manager.broadcast({"type": "trade.executed", "symbol": payload.symbol, "side": payload.side, "strategy": payload.strategy, "result": result})
    return result

async def build_notification_test(channel: str) -> dict[str, Any]:
    event = {
        "type": "notification.test",
        "channel": channel,
        "message": f"{channel.title()} test notification received by backend",
        "time": utc_now_iso(),
    }
    await manager.broadcast(event)
    return {"ok": True, "event": event}

@router.post("/notify/discord-test")
async def discord_notification_test() -> dict[str, Any]:
    return await build_notification_test("discord")

@router.post("/notify/telegram-test")
async def telegram_notification_test() -> dict[str, Any]:
    return await build_notification_test("telegram")

@router.get("/mt5/status")
async def get_mt5_status() -> dict[str, Any]:
    connected = await mt5_broker._ensure_initialized()
    return {"status": "connected" if connected else "disconnected", "time": utc_now_iso()}

@router.get("/mt5/price/{symbol}")
async def get_mt5_price(symbol: str) -> dict[str, Any]:
    price = await mt5_broker.get_current_price(symbol.upper())
    if price is None:
        # Fallback to mock price if MT5 is not connected or symbol not found
        mock_price = 103500.0 if "BTC" in symbol.upper() else 2650.0 if "XAU" in symbol.upper() else 1.0
        return {
            "symbol": symbol.upper(),
            "price": mock_price,
            "status": "mock",
            "time": utc_now_iso(),
            "message": "Fallback to mock price"
        }
    return {
        "symbol": symbol.upper(),
        "price": price,
        "status": "live",
        "time": utc_now_iso()
    }

@router.get("/mt5/account")
async def get_mt5_account() -> dict[str, Any]:
    return await mt5_broker.get_balance()

@router.websocket("/ws/live")
async def websocket_live(websocket: WebSocket, token: str | None = Query(default=None)) -> None:
    await manager.connect(websocket)
    counter = 0
    try:
        while True:
            try:
                message = await asyncio.wait_for(websocket.receive_text(), timeout=10.0)
                await manager.send_personal({"type": "client.echo", "message": message, "time": utc_now_iso()}, websocket)
            except asyncio.TimeoutError:
                # For websocket, we need a session.
                # Since it's a long running loop, we should create a session per check if needed,
                # or just use the global engine.
                from app.core.database import AsyncSessionLocal
                async with AsyncSessionLocal() as db:
                    strategies = ["scalping", "intraday", "swing"]
                    strat = strategies[counter % len(strategies)]
                    sym_idx = counter // len(strategies)
                    payload = await build_live_payload(sym_idx, strategy=strat, db=db)
                    await manager.send_personal(payload, websocket)
                counter += 1
    except WebSocketDisconnect:
        manager.disconnect(websocket)
