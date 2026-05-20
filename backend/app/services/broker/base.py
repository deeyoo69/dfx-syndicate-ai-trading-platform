from abc import ABC, abstractmethod
from typing import Dict, Any, Optional

class BaseBroker(ABC):
    """Abstract base class for all broker execution plugins."""

    @abstractmethod
    async def place_order(
        self,
        symbol: str,
        side: str,  # 'BUY' / 'SELL' / 'YES' / 'NO'
        amount: float,
        price: Optional[float] = None,
        sl: Optional[float] = None,
        tp: Optional[float] = None,
        is_limit: bool = False,
        **kwargs
    ) -> Dict[str, Any]:
        """Place an order execution request to the broker."""
        pass
    
    @abstractmethod
    async def get_position(self, symbol: str) -> Dict[str, Any]:
        """Fetch the current position size & unrealized PNL for a symbol."""
        pass

    @abstractmethod
    async def cancel_order(self, order_id: str, symbol: str) -> bool:
        """Cancel an open limit or stop order."""
        pass
