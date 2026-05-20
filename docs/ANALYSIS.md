# ANALISIS MENDALAM: ATLAS SEMI-AUTONOMOUS AI TRADING PLATFORM

## 1. OVERVIEW SISTEM

**Tipe**: Semi-autonomous institutional AI trader dengan dashboard real-time
**Stack**: 
- Frontend: React 19 + TypeScript + Vite + Tailwind CSS
- Backend: Python FastAPI + SQLAlchemy ORM + SQLite
- Brokers: MetaTrader 5 (Forex/Gold), CCXT (Crypto), Polymarket API
**Fitur**: Auto-trading dengan logic SMC (Smart Money Concepts), signal locking, SL+/TP management

---

## 2. ARSITEKTUR SISTEM

### A. FRONTEND (React/TypeScript)
```
/
├── src/
│   ├── components/
│   ├── pages/
│   └── services/
├── vite.config.ts
├── tsconfig.json
├── tailwind.config.js
└── package.json
```
- **Vite**: Build tool modern untuk development server cepat
- **Tailwind CSS v4**: Utility-first CSS framework
- **Live WebSocket**: Real-time signal streaming dari backend

### B. BACKEND (Python FastAPI)
```
/backend/
├── main.py (Entry point FastAPI + lifespan manager)
├── requirements.txt (Dependencies)
├── atlas_trades.db (SQLite database)
├── executed_signals.txt (Signal history)
├── app/
│   ├── api/endpoints.py (REST + WebSocket routes)
│   ├── core/
│   │   ├── config.py (Settings dari .env)
│   │   ├── database.py (SQLAlchemy setup)
│   ├── models/
│   │   └── trade.py (Trade + Signal models)
│   └── services/
│       ├── trade_manager.py (Background monitoring loop)
│       ├── execution_engine.py (Order routing)
│       ├── analysis_service.py (SMC logic)
│       └── broker/
│           ├── base.py (Abstract broker interface)
│           ├── meta_api.py (MetaTrader 5)
│           ├── crypto_ccxt.py (Crypto exchanges)
│           └── polymarket_api.py (Prediction markets)
```

---

## 3. MEKANISME ENTRY TRADING (WORKFLOW)

### PHASE 1: SIGNAL DETECTION & LOCKING
**File**: `backend/app/services/analysis_service.py`
**Trigger**: Every 5 seconds (dari `_monitor_loop`)

**Logic SMC (Smart Money Concepts)**:
1. **Fetch M15 & M5 OHLC data** dari MT5 broker
2. **Detect BOS (Break of Structure)**
   - Bullish BOS: Price > previous 20-bar high
   - Bearish BOS: Price < previous 20-bar low
3. **Detect Liquidity Sweep**
   - Buy Sweep: Price touches M15 low 40 bar terakhir
   - Sell Sweep: Price touches M15 high 40 bar terakhir
4. **Detect Supply/Demand Zones**
   - M5 Support: Terendah 15 bar terakhir
   - M5 Resistance: Tertinggi 15 bar terakhir
5. **RSI Momentum**
   - RSI < 35 → BUY signal
   - RSI > 65 → SELL signal

**Signal Strength Hierarchy** (dari `analyze_symbol()`):
```
HIGHEST CONFIDENCE (95%):
├─ Buy Sweep (Liquidity bawah diambil) → BUY
├─ Sell Sweep (Liquidity atas diambil) → SELL

HIGH CONFIDENCE (85%):
├─ Bullish BOS + M5 Demand Zone → BUY
├─ Bearish BOS + M5 Supply Zone → SELL

MEDIUM CONFIDENCE (75%):
├─ M5 Demand Zone (Price di support) → BUY
├─ M5 Supply Zone (Price di resistance) → SELL
├─ RSI < 35 → BUY
├─ RSI > 65 → SELL

DEFAULT (70%):
└─ Follow last BOS direction
```

**Signal Locking** (dari `_check_and_execute_signals()`):
```python
# Jika signal BARU (not is_locked):
1. Deactivate old signals untuk symbol tersebut
2. COMPUTE dynamic levels:
   - SL = swing low (untuk BUY) atau swing high (untuk SELL)
   - TP = swing high (untuk BUY) atau swing low (untuk SELL)
   - TP2 = extended target di level 3x ATR
3. SAVE signal ke database sebagai "is_active=True"
4. LOCK levels → tidak boleh berubah sampai trade ditutup

# Jika signal LOCKED (already executing):
5. Use LOCKED levels untuk execution (no recomputation)
```

### PHASE 2: PRE-EXECUTION CHECKS
**File**: `backend/app/services/trade_manager.py` → `_check_and_execute_signals()`

**Critical Rules** (enforced pada line 35-39):
1. **ONE TRADE PER SYMBOL MAX**
   - Jika sudah ada OPEN trade → SKIP semua signal baru
   - Check di database (`Trade.status == OPEN`) 
   - Check di MT5 langsung (`mt5.positions_get()`)
   
2. **COOLDOWN 60 DETIK**
   - Setelah execution attempt → wait 60s sebelum signal berikutnya
   - Prevent spam/multiple entries

3. **ANTI-SPAM LOCK**
   - Per-symbol execution lock (`self._executing_symbols` set)
   - Jika sedang execute → skip

**Check Sequence**:
```
1. Cek: Is symbol already executing? → SKIP if yes
2. Cek: Is 60s cooldown active? → SKIP if yes
3. Cek: Is OPEN trade exist? → SKIP if yes
4. Cek: Position exist di MT5? → SKIP if yes
5. Get analysis (akan return locked signal kalau ada)
6. Jika signal LOCKED → use locked levels
7. Jika signal BARU → compute + lock levels
8. Proceed to execution
```

### PHASE 3: EXECUTION (Order Placement)
**File**: `backend/app/services/execution_engine.py`

**Broker Routing**:
```python
if "BTC"/"ETH"/"SOL" in symbol:
    route_to = CCXTBroker()  # Crypto
elif "XAU"/"EUR"/"JPY" in symbol:
    route_to = MetaApiBroker()  # Forex/MT5
else:
    route_to = PolymarketBroker()  # Prediction markets
```

**Order Execution (MetaTrader 5)**:
```python
# Step 1: Market order dengan dynamic filling modes
filling_modes = [FOK, IOC, RETURN]  # Fallback strategies

# Step 2: Validate SL/TP (broker requirements)
if SL_distance < min_stoplevel:
    adjust_SL_further()

# Step 3: Submit ke MT5 dengan SL/TP
request = {
    "action": TRADE_ACTION_DEAL,
    "symbol": symbol_variant,  # e.g. "XAUUSD.m"
    "volume": lot_size,
    "type": BUY/SELL,
    "price": current_price,
    "sl": sl_price,
    "tp": tp_price,
    "deviation": 20,
    "magic": 123456,
    "type_filling": filling_mode
}

result = mt5.order_send(request)
```

**Database Logging**:
```python
# Jika order success:
new_trade = Trade(
    market_type=MarketType.FOREX,
    symbol=symbol,
    direction=side,
    entry_price=result.price,
    stop_loss=sl_price,
    take_profit=tp_price,
    size=lot_size,
    status=TradeStatus.OPEN,
    external_id=ticket_number
)
db.add(new_trade)
await db.commit()
```

---

## 4. TRADE MANAGEMENT & MONITORING

**File**: `backend/app/services/trade_manager.py` → `_process_trades()`
**Loop Interval**: Every 5 seconds

### 4.1 SYNC MT5 → DATABASE
```python
# Get semua open positions dari MT5
mt5_positions = mt5.positions_get()
mt5_tickets = {pos.ticket: pos for pos in mt5_positions}

# Get semua open trades dari DB
db_trades = db.execute(Trade.status == OPEN)

# ADOPTION: Kalau MT5 punya position tapi DB belum tahu
for mt5_pos:
    if not exists_in_db:
        # Create trade record + shadow signal untuk dashboard sync
        create_trade_record()
        create_shadow_signal()

# SYNC SL/TP: MT5 adalah source of truth untuk live positions
for db_trade:
    if db_trade.sl != mt5_pos.sl:
        db_trade.sl = mt5_pos.sl  # Update dari MT5
```

### 4.2 BREAK-EVEN LOGIC
**Trigger**: When trade is 50% towards TP

```python
# If price moved 50% dari entry → TP distance:
if (100% - 50%) * (TP - Entry) achieved:
    # SL originally below/above entry?
    if is_sl_at_original_level:
        # Move SL to Break-Even (Entry price)
        new_sl = entry_price
        mt5.order_send({
            "action": TRADE_ACTION_SLTP,
            "position": ticket,
            "sl": new_sl,
            "tp": take_profit
        })
        log("SL moved to Break-Even")
```

### 4.3 LIQUIDITY SWEEP PROTECTION (SL+)
**Detection**: M15 swing levels dan liquidity zones

```python
# Get M15 candles (20 bar)
m15_rates = mt5_broker.get_ohlc(symbol, TIMEFRAME_M15, 20)

# Detect swing structure
swing_high = max(m15_highs)
swing_low = min(m15_lows)

# Detect sweep (reversal)
recent_candles = last 2 candles
is_swept = (candle.high > swing_high AND candle.close < swing_high) OR
           (candle.low < swing_low AND candle.close > swing_low)

if is_swept AND in_profit:
    # Move SL to Break-Even (protective)
    sl = entry_price
    modify_position()
elif is_swept AND in_loss:
    # Close immediately (cut loss on reversal)
    close_position()
    trade.exit_reason = "REVERSAL EXIT"
```

### 4.4 TRADE CLOSURE DETECTION & JOURNALING
**Trigger**: Position tidak ada di MT5 lagi

```python
if db_trade.external_id not in mt5_tickets:
    # Trade sudah ditutup
    trade.status = CLOSED
    trade.exit_price = get_current_price() # dari broker
    
    # Accurate exit reason detection (tolerance 0.3% dari entry price)
    tolerance = entry_price * 0.003
    
    if abs(exit_price - take_profit_2) < tolerance:
        exit_reason = "HIT TP2"  # Multi-target hit
        daily_stats.tp_hits += 1
    elif abs(exit_price - take_profit) < tolerance:
        exit_reason = "HIT TP1"  # Primary target hit
        daily_stats.tp_hits += 1
    elif abs(exit_price - stop_loss) < tolerance:
        exit_reason = "SL HIT"  # Stop loss hit
        daily_stats.sl_hits += 1
    else:
        # Fallback: determine by profit/loss
        if (is_buy AND exit_price >= entry_price) OR 
           (is_sell AND exit_price <= entry_price):
            exit_reason = "HIT TP1"
        else:
            exit_reason = "SL HIT"
    
    # Deactivate signal untuk symbol
    db.execute(f"UPDATE signals SET is_active=0 WHERE symbol='{symbol}'")
    
    # Log untuk journal
    log(f"[{symbol}] {exit_reason} | Entry: {entry_price} | Exit: {exit_price}")
```

---

## 5. CRITICAL CONFIGURATION & SETTINGS

### 5.1 ENVIRONMENT VARIABLES (.env)
```env
# MetaTrader 5
MT5_LOGIN=12345678
MT5_PASSWORD=your_password
MT5_SERVER=FXOpen-Real

# Auto-Trading
AUTO_EXECUTE=true
LOT_SIZE=0.01

# Notifications
DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...
TELEGRAM_BOT_TOKEN=123456:ABCdef...
TELEGRAM_CHAT_ID=987654321
```

### 5.2 SYMBOLS MONITORED
```python
# Hard-coded dalam _check_and_execute_signals()
symbols = ["XAUUSD", "BTCUSD"]  # line 352

# Untuk support lebih banyak: extend list ini
```

### 5.3 DYNAMIC LEVEL COMPUTATION
```python
# Method: _compute_dynamic_levels()
# Input: symbol, current_price, bias (BUY/SELL)

# FOR BTC:
atr_pct = 0.015  # 1.5% ATR
is_btc = True

# FOR GOLD/OTHER:
atr_pct = 0.0035  # 0.35% ATR
is_btc = False

atr = price * atr_pct

# Calculate from M15 swing structure
m15_highs = [r[2] for r in m15_rates]
m15_lows = [r[3] for r in m15_rates]
swing_high = max(m15_highs)
swing_low = min(m15_lows)

# BUY levels:
SL = min(swing_low, price - atr*1.5)
TP = max(swing_high, price + atr*2.0)
TP2 = price + atr*3.0

# SELL levels:
SL = max(swing_high, price + atr*1.5)
TP = min(swing_low, price - atr*2.0)
TP2 = price - atr*3.0
```

---

## 6. REST API & WEBSOCKET ENDPOINTS

### 6.1 REST ENDPOINTS (dari `endpoints.py`)

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/` | Root health check |
| GET | `/api/health` | Service status |
| GET | `/api/signals` | Get all active signals |
| GET | `/api/signals/{symbol}` | Get signal untuk specific symbol |
| GET | `/api/journal` | Get trade history |
| GET | `/api/stats/daily` | Daily win/loss stats |
| GET | `/api/backtest/summary` | Backtest statistics |
| GET | `/api/mt5/status` | MT5 connection status |
| GET | `/api/mt5/price/{symbol}` | Get current price dari MT5 |
| GET | `/api/mt5/account` | Get account balance/currency |
| POST | `/api/trade/execute` | Manual trade execution |
| POST | `/api/manual-override` | Enable/disable autopilot |
| WebSocket | `/ws/live` | Real-time signal stream |

### 6.2 WEBSOCKET PAYLOAD (Real-time)
```json
{
  "id": "xauusd",
  "symbol": "XAUUSD",
  "bias": "BUY",
  "confidence": 95,
  "momentum": 72,
  "trend": 85,
  "price": 2650.45,
  "sl": 2640.0,
  "tp": 2670.0,
  "tp2": 2680.0,
  "entry_price": 2650.45,
  "is_locked": true,
  "reasoning": "CHOCH/SWEEP: Likuiditas Bawah Diambil. Reversal BUY!",
  "type": "signal.update",
  "latency": 32,
  "updatedAt": "2026-05-13T10:30:45.123Z"
}
```

---

## 7. DATABASE SCHEMA

### Trade Table
```sql
CREATE TABLE trades (
    id INTEGER PRIMARY KEY,
    market_type ENUM(CRYPTO, FOREX, POLYMARKET),
    symbol VARCHAR(50),
    direction VARCHAR(10),  -- BUY/SELL
    entry_price FLOAT,
    stop_loss FLOAT,
    take_profit FLOAT,
    take_profit_2 FLOAT,
    size FLOAT,  -- lot size
    exit_price FLOAT,
    exit_reason VARCHAR(50),  -- HIT TP1, HIT TP2, SL HIT, REVERSAL EXIT
    pnl FLOAT,
    status ENUM(PENDING, OPEN, CLOSED, CANCELLED),
    external_id VARCHAR(100),  -- MT5 ticket
    created_at DATETIME,
    updated_at DATETIME
);
```

### Signal Table
```sql
CREATE TABLE signals (
    id INTEGER PRIMARY KEY,
    market_type ENUM(CRYPTO, FOREX, POLYMARKET),
    symbol VARCHAR(50),
    bias VARCHAR(10),  -- BUY/SELL
    confidence INTEGER,
    entry_price FLOAT,
    stop_loss FLOAT,
    take_profit FLOAT,
    take_profit_2 FLOAT,
    is_active BOOLEAN,  -- signal masih berlaku?
    reasoning TEXT,
    entry_zone VARCHAR(100),
    created_at DATETIME
);
```

---

## 8. SECURITY & SENSITIVE DATA

### 8.1 CRITICAL ENVIRONMENT VARIABLES
- `MT5_LOGIN`: Account number (sensitive)
- `MT5_PASSWORD`: Account password (sensitive)
- `MT5_SERVER`: Server hostname
- `DISCORD_WEBHOOK_URL`: Webhook secret
- `TELEGRAM_BOT_TOKEN`: API token

### 8.2 PROTECTION
- **.gitignore** mengeclude `.env` files
- Use `.env.example` untuk template
- Never commit `atlas_trades.db` (live trade history)
- Never commit `executed_signals.txt` (signal history)
- Store credentials dalam system environment atau `.env.local`

---

## 9. EXECUTION FLOW DIAGRAM

```
┌─────────────────────────────────────────────────────────┐
│ BACKGROUND TRADE MANAGER (asyncio task)                │
│ Runs: Every 5 seconds in FastAPI lifespan               │
└─────────────────────────────────────────────────────────┘
             │
             ├─→ _process_trades()
             │   ├─ Sync MT5 positions ↔ Database
             │   ├─ Manage SL+/Break-Even
             │   └─ Detect & Journal closures
             │
             └─→ _check_and_execute_signals()
                 ├─ Check: Open trade exists? → SKIP
                 ├─ Check: Symbol cooldown active? → SKIP
                 ├─ Check: Already executing? → SKIP
                 ├─ Get Analysis (SMC logic)
                 │   ├─ Detect BOS/CHoCH
                 │   ├─ Detect Liquidity Sweep
                 │   ├─ Detect Supply/Demand
                 │   └─ Calculate RSI
                 ├─ Lock Signal (jika baru)
                 │   ├─ Compute dynamic SL/TP/TP2
                 │   └─ Save ke database
                 └─ Execute Trade (via ExecutionEngine)
                     ├─ Route ke broker (MT5/CCXT/Polymarket)
                     ├─ Place order dengan SL/TP
                     └─ Log ke database

┌──────────────────────────────────┐
│ FRONTEND (WebSocket listener)    │
│ Real-time signal updates         │
└──────────────────────────────────┘
```

---

## 10. POTENTIAL IMPROVEMENTS & NOTES

### Scaling
- Tambah lebih banyak symbols ke monitoring list
- Implement risk management (max DD, equity %)
- Add correlation analysis untuk multi-symbol management

### Robustness
- Better error handling untuk MT5 disconnections
- Retry logic untuk failed orders
- Graceful degradation kalau analysis timeout

### Notifications
- Send Discord/Telegram alerts pada signal lock, order execution, TP/SL hit
- Dashboard WebSocket sudah real-time, tapi push notifications bagus untuk mobile

### Performance
- Cache OHLC data untuk mengurangi MT5 queries
- Use websocket instead of polling untuk price updates
- Batch signal analysis untuk multiple symbols

---

## 11. QUICK START

```bash
# Backend
cd backend
pip install -r requirements.txt
cp .env.example .env
# Edit .env dengan MT5 credentials
python main.py

# Frontend (buka terminal baru)
npm install
npm run dev

# Open http://localhost:5173
```

---

**Last Updated**: 2026-05-13
**Version**: 1.0.0 (Atlas AI Trader)
