import logging
from typing import Dict, Any, Optional
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.trade import Trade, MarketType, TradeStatus
from app.services.broker.crypto_ccxt import CCXTBroker
from app.services.broker.polymarket_api import PolymarketBroker
from app.services.broker.meta_api import MetaApiBroker

logger = logging.getLogger(__name__)

class ExecutionEngine:
    def __init__(self):
        self.crypto_broker = CCXTBroker()
        self.polymarket_broker = PolymarketBroker()
        self.meta_broker = MetaApiBroker()
        
    def _determine_market(self, symbol: str) -> MarketType:
        symbol = symbol.upper()
        mt5_symbols = {"XAUUSD", "BTCUSD", "ETHUSD"}
        if symbol.startswith("POLY_"):
            return MarketType.POLYMARKET
        if symbol in mt5_symbols or "XAU" in symbol or "EUR" in symbol or "JPY" in symbol:
            return MarketType.FOREX
        if "BTC" in symbol or "ETH" in symbol or "SOL" in symbol:
            return MarketType.CRYPTO
        return MarketType.POLYMARKET

    async def execute_signal(
        self,
        db: AsyncSession,
        symbol: str,
        side: str,
        amount: float,
        price: Optional[float] = None,
        sl: Optional[float] = None,
        tp: Optional[float] = None,
        strategy: str = "intraday"
    ) -> Dict[str, Any]:
        """Routes the execution to the correct broker and logs to database."""
        
        market_type = self._determine_market(symbol)
        
        # 1. Routing
        kwargs = {}
        if market_type == MarketType.CRYPTO:
            broker = self.crypto_broker
            is_limit = True if price else False
        elif market_type == MarketType.FOREX:
            broker = self.meta_broker
            is_limit = False # MT typically market executes unless pending
            # Assign strategy-specific MT5 magic numbers
            magic_map = {
                "scalping": 123401,
                "intraday": 123402,
                "swing": 123403
            }
            kwargs["magic"] = magic_map.get(strategy.lower(), 123402)
        else: # POLYMARKET
            broker = self.polymarket_broker
            is_limit = True # Polymarket is CLOB limit order driven
            
        # --- SAFETY KILL SWITCH: block unless ALL flags are true ---
        from app.core.config import settings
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
            logger.warning(
                f"[SAFETY KILLED] execution_engine.execute_signal blocked. "
                f"Blocked by: {' | '.join(_blocked_by)}"
            )
            return {"status": "error", "message": f"Trading blocked by kill switch. Disabled flags: {', '.join(_blocked_by)}", "ok": False}

        try:
            exchange_response = await broker.place_order(
                symbol=symbol,
                side=side,
                amount=amount,
                price=price,
                sl=sl,
                tp=tp,
                is_limit=is_limit,
                **kwargs
            )
            
            # 3. Database Logging
            is_success = exchange_response.get("status") in ["success", "simulated"]
            status = TradeStatus.OPEN if is_success else TradeStatus.PENDING
            
            ticket = str(exchange_response.get("ticket", ""))
            
            new_trade = Trade(
                market_type=market_type,
                symbol=symbol,
                strategy=strategy.lower(),
                direction=side,
                entry_price=exchange_response.get("price") or price or 0.0,
                stop_loss=sl,
                take_profit=tp,
                size=amount,
                status=status,
                external_id=ticket
            )
            
            db.add(new_trade)
            await db.commit()
            await db.refresh(new_trade)
            
            logger.info(f"[DATABASE] {'SUCCESS' if is_success else 'PENDING/FAILED'}: Trade {new_trade.id} ({strategy}) for {symbol} committed to DB. Status: {status}")
            
            return {
                "ok": is_success,
                "msg": exchange_response.get("message", f"Trade executed securely via {broker.__class__.__name__}"),
                "trade_id": new_trade.id,
                "exchange_data": exchange_response
            }
            
        except Exception as e:
            logger.error(f"Execution failed for {symbol}: {e}")
            return {
                "ok": False,
                "msg": "Execution engine failure",
                "detail": str(e)
            }

execution_engine = ExecutionEngine()
