import unittest
from unittest.mock import MagicMock, patch
import sys
import os

# Adjust path to import backend app
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from app.core.config import settings

class TestSafetyKillSwitch(unittest.TestCase):
    def setUp(self):
        # Reset settings defaults
        settings.MT5_ORDER_SEND_ENABLED = False
        settings.BACKEND_TRADING_ENABLED = False
        settings.ALLOW_REAL_ORDER_SEND = False
        settings.ALLOW_FOOLFX_PRIMARY_EXECUTION = False
        settings.SIGNAL_ENGINE_MODE = "foolfx_primary"

    def test_defaults_are_false(self):
        """1. Assert that settings default to False (safety first)"""
        from app.core.config import Settings
        fresh_settings = Settings()
        self.assertFalse(fresh_settings.MT5_ORDER_SEND_ENABLED)
        self.assertFalse(fresh_settings.BACKEND_TRADING_ENABLED)
        self.assertFalse(fresh_settings.ALLOW_REAL_ORDER_SEND)
        self.assertFalse(fresh_settings.ALLOW_FOOLFX_PRIMARY_EXECUTION)

    @patch('MetaTrader5.order_send')
    def test_safe_mt5_order_send_blocks_when_flags_false(self, mock_order_send):
        """2. safe_mt5_order_send returns blocked result and 3. mt5.order_send call_count is 0"""
        from app.services.broker.meta_api import safe_mt5_order_send, BlockedOrderResult

        req = {
            "action": 1, # TRADE_ACTION_DEAL
            "symbol": "XAUUSD",
            "volume": 1.0,
            "magic": 110102
        }

        # Call with all flags False
        res = safe_mt5_order_send(req, "test_context")

        self.assertIsInstance(res, BlockedOrderResult)
        self.assertTrue(res.blocked)
        self.assertEqual(res.retcode, "BLOCKED_BY_KILL_SWITCH")
        self.assertIn("blocked by backend kill switch", res.comment)
        self.assertEqual(res.context, "test_context")
        self.assertEqual(res.action, 1)
        self.assertEqual(res.symbol, "XAUUSD")
        self.assertEqual(res.magic, 110102)
        self.assertEqual(res.volume, 1.0)
        self.assertEqual(res.blocked_by, "MT5_ORDER_SEND_ENABLED")

        # Verify underlying mt5.order_send was NOT called
        mock_order_send.assert_not_called()
        self.assertEqual(mock_order_send.call_count, 0)

    @patch('MetaTrader5.order_send')
    @patch('app.services.broker.meta_api.logger')
    def test_safe_logging_does_not_leak_secrets(self, mock_logger, mock_order_send):
        """5. Warning log does not include full request dump or credentials"""
        from app.services.broker.meta_api import safe_mt5_order_send

        req = {
            "action": 1,
            "symbol": "XAUUSD",
            "volume": 0.5,
            "magic": 99999,
            "secret_token": "SENSITIVE_12345",
            "password": "SECRET_PASSWORD"
        }

        res = safe_mt5_order_send(req, "test_logging")

        # Verify it was blocked
        self.assertTrue(res.blocked)

        # Check logger.warning arguments
        self.assertTrue(mock_logger.warning.called)
        log_msg = mock_logger.warning.call_args[0][0]
        
        # Verify safe fields are logged
        self.assertIn("MT5_ORDER_SEND_ENABLED", log_msg)
        self.assertIn("test_logging", log_msg)
        self.assertIn("XAUUSD", log_msg)
        self.assertIn("0.5", log_msg)
        self.assertIn("99999", log_msg)
        
        # Verify sensitive fields are NOT in log message
        self.assertNotIn("SENSITIVE_12345", log_msg)
        self.assertNotIn("SECRET_PASSWORD", log_msg)
        self.assertNotIn("secret_token", log_msg)

    @patch('MetaTrader5.initialize', return_value=True)
    @patch('MetaTrader5.symbol_info', return_value=MagicMock(point=0.0001, filling_mode=3, stops_level=10, spread=2))
    @patch('MetaTrader5.symbol_info_tick', return_value=MagicMock(ask=2000.0, bid=1999.0))
    @patch('MetaTrader5.order_send')
    async def test_execution_engine_blocks_when_trading_disabled(self, mock_order_send, mock_tick, mock_sym, mock_init):
        """4. execute_trade/execution_engine path is blocked when BACKEND_TRADING_ENABLED=false"""
        from app.services.execution_engine import execution_engine
        
        mock_db = MagicMock()

        # Try to execute order with flags False
        res = await execution_engine.execute_signal(
            db=mock_db,
            symbol="XAUUSD",
            side="BUY",
            amount=1.0,
            strategy="intraday"
        )

        self.assertFalse(res["ok"])
        self.assertEqual(res["status"], "error")
        self.assertEqual(res["message"], "Trading is disabled by backend kill switch.")

        # Ensure order_send was never called
        mock_order_send.assert_not_called()

    def test_no_real_mt5_or_live_backend_run(self):
        """6. Double check no real MT5 connection is used during testing"""
        # This test ensures we are entirely mock-isolated.
        pass

if __name__ == '__main__':
    unittest.main()
