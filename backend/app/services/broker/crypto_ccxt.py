import ccxt.async_support as ccxt
import os
from typing import Dict, Any, Optional
from app.services.broker.base import BaseBroker

class CCXTBroker(BaseBroker):
    def __init__(self, exchange_id: str = "binance"):
        api_key = os.getenv("CRYPTO_API_KEY", "")
        api_secret = os.getenv("CRYPTO_API_SECRET", "")
        
        exchange_class = getattr(ccxt, exchange_id)
        self.exchange = exchange_class({
            'apiKey': api_key,
            'secret': api_secret,
            'enableRateLimit': True,
            'options': {
                'defaultType': 'future'  # Use perps
            }
        })

    async def place_order(
        self,
        symbol: str,
        side: str,
        amount: float,
        price: Optional[float] = None,
        sl: Optional[float] = None,
        tp: Optional[float] = None,
        is_limit: bool = False
    ) -> Dict[str, Any]:
        
        normalized_symbol = f"{symbol}/USDT"  # Simple mapping, should be robust in prod
        order_type = "limit" if is_limit and price else "market"
        params = {}
        
        if sl:
            params['stopLossPrice'] = sl
        if tp:
            params['takeProfitPrice'] = tp

        try:
            # Note: This requires credentials to actually run on real CCXT
            # We will simulate if no API keys are provided
            if not self.exchange.apiKey:
                return {"status": "simulated", "symbol": symbol, "side": side, "amount": amount, "sl": sl, "tp": tp}
                
            response = await self.exchange.create_order(
                symbol=normalized_symbol,
                type=order_type,
                side=side.lower(),
                amount=amount,
                price=price,
                params=params
            )
            return {"status": "success", "order": response}
        except Exception as e:
            return {"status": "error", "detail": str(e)}

    async def get_position(self, symbol: str) -> Dict[str, Any]:
        return {"status": "mock", "size": 0}

    async def cancel_order(self, order_id: str, symbol: str) -> bool:
        return True

    async def close(self):
        await self.exchange.close()
