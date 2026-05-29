from typing import Dict, Any, Optional
import asyncio
from datetime import datetime, timezone
import os
import MetaTrader5 as mt5
import logging
from app.services.broker.base import BaseBroker

logger = logging.getLogger(__name__)

class BlockedOrderResult:
    def __init__(self, comment, context, action, symbol, magic, volume, blocked_by):
        self.blocked = True
        self.retcode = "BLOCKED_BY_KILL_SWITCH"
        self.comment = comment
        self.order = 0
        self.price = 0.0
        self.context = context
        self.action = action
        self.symbol = symbol
        self.magic = magic
        self.volume = volume
        self.blocked_by = blocked_by

def safe_mt5_order_send(request: dict, context: str = "") -> Any:
    from app.core.config import settings

    mt5_enabled = getattr(settings, "MT5_ORDER_SEND_ENABLED", False)
    backend_enabled = getattr(settings, "BACKEND_TRADING_ENABLED", False)
    allow_real = getattr(settings, "ALLOW_REAL_ORDER_SEND", False)
    allow_foolfx = getattr(settings, "ALLOW_FOOLFX_PRIMARY_EXECUTION", False)
    engine_mode = getattr(settings, "SIGNAL_ENGINE_MODE", "foolfx_primary")

    is_foolfx = (str(engine_mode).strip().lower() == "foolfx_primary")

    blocked = False
    blocked_by = ""

    if not mt5_enabled:
        blocked = True
        blocked_by = "MT5_ORDER_SEND_ENABLED"
    elif not backend_enabled:
        blocked = True
        blocked_by = "BACKEND_TRADING_ENABLED"
    elif not allow_real:
        blocked = True
        blocked_by = "ALLOW_REAL_ORDER_SEND"
    elif is_foolfx and not allow_foolfx:
        blocked = True
        blocked_by = "ALLOW_FOOLFX_PRIMARY_EXECUTION"

    action = request.get("action")
    symbol = request.get("symbol", "")
    magic = request.get("magic", 0)
    volume = request.get("volume", 0.0)

    if blocked:
        logger.warning(
            f"[SAFETY KILLED] mt5.order_send call BLOCKED. "
            f"Blocked by: {blocked_by} | Context: {context} | Action: {action} | "
            f"Symbol: {symbol} | Volume: {volume} | Magic: {magic}"
        )
        return BlockedOrderResult(
            comment=f"MT5 order_send blocked by backend kill switch: {blocked_by} is False",
            context=context,
            action=action,
            symbol=symbol,
            magic=magic,
            volume=volume,
            blocked_by=blocked_by
        )

    logger.info(
        f"[ORDER SEND] Executing mt5.order_send via safe wrapper. "
        f"Context: {context} | Action: {action} | Symbol: {symbol} | Volume: {volume} | Magic: {magic}"
    )
    return mt5.order_send(request)

class MetaApiBroker(BaseBroker):
    """
    Local MetaTrader 5 Broker implementation.
    Connects to the MT5 terminal running on the local Windows machine.
    """
    def __init__(self, account_id: Optional[str] = None):
        self.account_id = account_id
        self.initialized = False

    def _mask_login(self, login: int) -> str:
        if not login:
            return ""
        value = str(login)
        if len(value) <= 4:
            return "*" * len(value)
        return f"{value[:2]}***{value[-2:]}"

    def _last_error(self) -> Dict[str, Any]:
        try:
            code, message = mt5.last_error()
            return {"code": code, "message": str(message)}
        except Exception as exc:
            return {"code": None, "message": str(exc)}

    def _position_to_dict(self, position: Any) -> Dict[str, Any]:
        opened_at = None
        if getattr(position, "time", None):
            opened_at = datetime.fromtimestamp(position.time, timezone.utc).isoformat()

        side = "BUY" if getattr(position, "type", None) == mt5.POSITION_TYPE_BUY else "SELL"
        return {
            "ticket": str(getattr(position, "ticket", "")),
            "symbol": getattr(position, "symbol", ""),
            "side": side,
            "volume": float(getattr(position, "volume", 0.0) or 0.0),
            "entry": float(getattr(position, "price_open", 0.0) or 0.0),
            "sl": float(getattr(position, "sl", 0.0) or 0.0),
            "tp": float(getattr(position, "tp", 0.0) or 0.0),
            "pnl": float(getattr(position, "profit", 0.0) or 0.0),
            "swap": float(getattr(position, "swap", 0.0) or 0.0),
            "commission": float(getattr(position, "commission", 0.0) or 0.0),
            "price_current": float(getattr(position, "price_current", 0.0) or 0.0),
            "comment": getattr(position, "comment", ""),
            "magic": getattr(position, "magic", None),
            "opened_at": opened_at,
            "exposure": min(100, max(0, round(float(getattr(position, "volume", 0.0) or 0.0) * 100))),
        }

    async def _ensure_initialized(self) -> bool:
        if self.initialized:
            return True

        login = int(os.getenv("MT5_LOGIN", 0))
        password = os.getenv("MT5_PASSWORD", "")
        server = os.getenv("MT5_SERVER", "")

        print(f"[MT5] Attempting to connect to Account: {login} on {server}...")

        # Initialize MT5
        if not mt5.initialize():
            print(f"[MT5] ERROR: Initialization FAILED. Make sure MT5 terminal is OPEN on your Desktop.")
            logger.error(f"MT5 initialize failed, error code: {mt5.last_error()}")
            return False

        # Check if already logged in to the right account
        account_info = mt5.account_info()
        if account_info is not None and account_info.login == login:
            print(f"[MT5] OK: Connected successfully to Account {login}")
            self.initialized = True
            return True

        # If credentials provided, perform login
        if login and password and server:
            authorized = mt5.login(login=login, password=password, server=server)
            if not authorized:
                print(f"[MT5] ERROR: LOGIN FAILED for {login}. Check your Password & Server name in .env")
                logger.error(f"MT5 login failed for account {login}, error: {mt5.last_error()}")
                return False
            print(f"[MT5] OK: Logged in successfully to {login}")

        self.initialized = True
        return True

    async def _find_symbol(self, symbol: str) -> Optional[str]:
        """Intelligently finds the correct symbol name in MT5 (e.g. XAUUSD -> XAUUSD.m)"""
        if not await self._ensure_initialized():
            return None

        s = symbol.upper().replace("/", "")

        variations = [
            s,
            f"{s}.m",
            f"{s}.s",
            f"{s}.f",
            f"{s}.pro",
            f"{s}.ecn",
            f"{s}i",
        ]
        if "XAUUSD" in s or "GOLD" in s:
            variations.extend(["XAUUSD", "GOLD", "XAUUSD.m", "XAUUSD.s", "XAUUSD.f", "GOLD.m", "GOLD.s", "GOLD.f", "XAUUSD.pro"])

        for v in variations:
            if mt5.symbol_select(v, True):
                return v

        symbols = mt5.symbols_get()
        if not symbols:
            return None

        def base_name(name: str) -> str:
            return name.upper().replace("/", "").split(".", 1)[0]

        for item in symbols:
            name = item.name
            normalized = base_name(name)
            if normalized == s or normalized.startswith(s) or s.startswith(normalized):
                if mt5.symbol_select(name, True):
                    return name

        return None

    async def get_current_price(self, symbol: str) -> Optional[float]:
        target_symbol = await self._find_symbol(symbol)
        if not target_symbol:
            return None

        tick = mt5.symbol_info_tick(target_symbol)
        if tick is None:
            # Re-initialize if tick fails (possible connection loss)
            self.initialized = False
            return None

        return tick.bid

    async def place_order(
        self,
        symbol: str,
        side: str,
        amount: float, # Lots
        price: Optional[float] = None,
        sl: Optional[float] = None,
        tp: Optional[float] = None,
        is_limit: bool = False,
        **kwargs
    ) -> Dict[str, Any]:
        from app.core.config import settings
        if not getattr(settings, "BACKEND_TRADING_ENABLED", False) or not getattr(settings, "ALLOW_REAL_ORDER_SEND", False):
            logger.warning(
                f"[SAFETY KILLED] place_order BLOCKED early. "
                f"BACKEND_TRADING_ENABLED={getattr(settings, 'BACKEND_TRADING_ENABLED', False)} | "
                f"ALLOW_REAL_ORDER_SEND={getattr(settings, 'ALLOW_REAL_ORDER_SEND', False)}"
            )
            return {"status": "error", "message": "Trading is disabled by backend kill switch."}

        if not await self._ensure_initialized():
            return {"status": "error", "message": "MT5 not connected"}

        target_symbol = await self._find_symbol(symbol)
        if not target_symbol:
            return {"status": "error", "message": f"{symbol} not found in MT5"}

        symbol_info = mt5.symbol_info(target_symbol)
        print(f"DEBUG: Found Symbol: {target_symbol}, Filling Mode Mask: {symbol_info.filling_mode}")

        # Market Order
        point = symbol_info.point
        order_type = mt5.ORDER_TYPE_BUY if side == "BUY" else mt5.ORDER_TYPE_SELL
        curr_tick = mt5.symbol_info_tick(target_symbol)
        curr_price = curr_tick.ask if side == "BUY" else curr_tick.bid

        # Step 1: Try Market Order with different filling modes
        filling_modes = [mt5.ORDER_FILLING_FOK, mt5.ORDER_FILLING_IOC, mt5.ORDER_FILLING_RETURN]
        last_error = ""
        result = None

        # Validate and prepare SL/TP for initial request
        final_sl = float(sl) if sl else 0.0
        final_tp = float(tp) if tp else 0.0

        # Check if SL is too close (Broker requirement)
        if final_sl > 0:
            stoplevel = getattr(symbol_info, "stops_level", 0) * point
            min_dist = stoplevel + (getattr(symbol_info, "spread", 0) * point)
            dist = abs(curr_price - final_sl)
            if dist < min_dist:
                final_sl = (curr_price - min_dist) if side == "BUY" else (curr_price + min_dist)

        magic = kwargs.get("magic", 123456)

        for mode in filling_modes:
            request = {
                "action": mt5.TRADE_ACTION_DEAL,
                "symbol": target_symbol,
                "volume": amount,
                "type": order_type,
                "price": curr_price,
                "sl": final_sl,
                "tp": final_tp,
                "deviation": 20,
                "magic": magic,
                "comment": "Atlas AI Autopilot",
                "type_time": mt5.ORDER_TIME_GTC,
                "type_filling": mode,
            }
            result = safe_mt5_order_send(request, "place_order")
            if result.retcode == mt5.TRADE_RETCODE_DONE:
                break
            last_error = result.comment

        if result.retcode != mt5.TRADE_RETCODE_DONE:
            print(f"[MT5 ERROR] Order rejected for {target_symbol}. Retcode: {result.retcode}, Comment: {result.comment}")
            return {"status": "error", "message": f"Order failed (Code {result.retcode}): {result.comment}"}

        # Step 2: Update SL and TP if provided
        if sl or tp:
            ticket = result.order
            print(f"DEBUG: Attempting to set SL/TP for ticket {ticket}...")

            # Retry loop for SL/TP to ensure the position is active
            for _ in range(5):
                await asyncio.sleep(1.0) # Wait for position to settle

                # Check Min Stop Level
                stoplevel = getattr(symbol_info, "stops_level", 0) * point
                tick = mt5.symbol_info_tick(target_symbol)
                min_dist = stoplevel + (symbol_info.spread * point)

                final_sl = float(sl) if sl else 0.0
                final_tp = float(tp) if tp else 0.0

                # Validate SL distance
                if final_sl > 0:
                    dist = abs(tick.bid - final_sl) if side == "BUY" else abs(tick.ask - final_sl)
                    if dist < min_dist:
                        # Nudge it further
                        final_sl = (tick.bid - min_dist) if side == "BUY" else (tick.ask + min_dist)

                modify_request = {
                    "action": mt5.TRADE_ACTION_SLTP,
                    "symbol": target_symbol,
                    "position": ticket,
                    "sl": final_sl,
                    "tp": final_tp,
                }
                mod_res = safe_mt5_order_send(modify_request, "modify_sltp")
                if mod_res.retcode == mt5.TRADE_RETCODE_DONE:
                    print(f"DEBUG: SL/TP set successfully for ticket {ticket}")
                    break
                else:
                    print(f"DEBUG: SL/TP attempt failed: {mod_res.comment}. Retrying...")

        return {
            "status": "success",
            "ticket": result.order,
            "price": result.price or curr_price
        }

    async def calculate_risk_volume(self, symbol: str, entry_price: float, sl: Optional[float], risk_percent: float) -> Optional[float]:
        if not sl or risk_percent <= 0:
            return None
        if not await self._ensure_initialized():
            return None

        target_symbol = await self._find_symbol(symbol)
        if not target_symbol:
            return None

        account_info = mt5.account_info()
        symbol_info = mt5.symbol_info(target_symbol)
        if account_info is None or symbol_info is None:
            return None

        stop_distance = abs(float(entry_price) - float(sl))
        tick_size = getattr(symbol_info, "trade_tick_size", 0) or getattr(symbol_info, "point", 0)
        tick_value = getattr(symbol_info, "trade_tick_value", 0)
        if stop_distance <= 0 or tick_size <= 0 or tick_value <= 0:
            return None

        risk_money = float(account_info.equity) * (risk_percent / 100.0)
        loss_per_lot = (stop_distance / tick_size) * tick_value
        if loss_per_lot <= 0:
            return None

        raw_volume = risk_money / loss_per_lot
        min_volume = getattr(symbol_info, "volume_min", 0.01) or 0.01
        max_volume = getattr(symbol_info, "volume_max", raw_volume) or raw_volume
        step = getattr(symbol_info, "volume_step", 0.01) or 0.01

        stepped = round(raw_volume / step) * step
        volume = max(min_volume, min(max_volume, stepped))
        decimals = max(0, len(str(step).split(".")[-1].rstrip("0")) if "." in str(step) else 0)
        return round(volume, decimals)

    async def get_balance(self) -> Dict[str, Any]:
        if not await self._ensure_initialized():
            return {"balance": 0, "equity": 0, "margin": 0, "free_margin": 0, "currency": ""}

        account_info = mt5.account_info()
        if account_info is None:
            return {"balance": 0, "equity": 0, "margin": 0, "free_margin": 0, "currency": ""}

        return {
            "balance": account_info.balance,
            "equity": account_info.equity,
            "margin": account_info.margin,
            "free_margin": account_info.margin_free,
            "currency": account_info.currency
        }

    async def get_positions(self) -> list[Dict[str, Any]]:
        if not await self._ensure_initialized():
            return []

        positions = mt5.positions_get()
        if not positions:
            return []

        return [self._position_to_dict(position) for position in positions]

    async def get_diagnostics(self) -> Dict[str, Any]:
        login = int(os.getenv("MT5_LOGIN", 0))
        password = os.getenv("MT5_PASSWORD", "")
        server = os.getenv("MT5_SERVER", "")

        connected = await self._ensure_initialized()
        account_info = mt5.account_info() if connected else None
        if connected and account_info is None:
            self.initialized = False
            connected = False

        account_login = int(account_info.login) if account_info is not None else None
        account_server = getattr(account_info, "server", "") if account_info is not None else ""
        account_match = bool(account_login and login and account_login == login)
        if account_info is not None and not login:
            account_match = True

        symbols: list[Dict[str, Any]] = []
        if connected:
            for symbol in ["XAUUSD", "BTCUSD", "NAS100"]:
                target = await self._find_symbol(symbol)
                symbols.append({
                    "symbol": symbol,
                    "resolved": target,
                    "available": bool(target),
                })

        return {
            "initialized": bool(self.initialized),
            "terminal_connected": bool(connected and account_info is not None),
            "credentials": {
                "login_configured": bool(login),
                "password_configured": bool(password),
                "server_configured": bool(server),
                "login_masked": self._mask_login(login),
                "server": server,
            },
            "account": {
                "login": account_login,
                "server": account_server,
                "name": getattr(account_info, "name", "") if account_info is not None else "",
                "company": getattr(account_info, "company", "") if account_info is not None else "",
                "currency": getattr(account_info, "currency", "") if account_info is not None else "",
                "balance": float(getattr(account_info, "balance", 0.0) or 0.0) if account_info is not None else 0.0,
                "equity": float(getattr(account_info, "equity", 0.0) or 0.0) if account_info is not None else 0.0,
            },
            "account_match": account_match,
            "symbols": symbols,
            "last_error": self._last_error(),
        }

    async def get_position(self, symbol: str) -> Dict[str, Any]:
        if not await self._ensure_initialized():
            return {"status": "error"}

        # Use smart symbol finder
        target = await self._find_symbol(symbol)
        if not target:
            # Also try raw positions_get without symbol filter
            positions = mt5.positions_get()
            if positions:
                for p in positions:
                    if symbol.upper().replace("/","") in p.symbol.upper().replace(".","").replace("/",""):
                        return {"status": "open", "size": p.volume, "price": p.price_open, "ticket": p.ticket}
            return {"status": "none", "size": 0}

        positions = mt5.positions_get(symbol=target)
        if not positions:
            return {"status": "none", "size": 0}

        return {"status": "open", "size": positions[0].volume, "price": positions[0].price_open, "ticket": positions[0].ticket}

    async def cancel_order(self, order_id: str, symbol: str) -> bool:
        return True

    async def get_ohlc(self, symbol: str, timeframe: int, count: int = 20) -> Optional[list]:
        """
        Fetch candle data (OHLC) from MT5 for market structure analysis.
        timeframe: mt5.TIMEFRAME_M5, etc.
        """
        if not await self._ensure_initialized():
            return None

        target_symbol = await self._find_symbol(symbol)
        if not target_symbol:
            return None

        rates = mt5.copy_rates_from_pos(target_symbol, timeframe, 0, count)
        if rates is None:
            logger.error(f"Failed to copy rates for {target_symbol}")
            return None

        return rates.tolist()

mt5_broker = MetaApiBroker()
