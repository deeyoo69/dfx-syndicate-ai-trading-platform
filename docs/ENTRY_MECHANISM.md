# DETAIL MEKANISME ENTRY & TRADE EXECUTION

## ENTRY STRATEGY: SMC (Smart Money Concepts) + Technical Analysis

### 1. SIGNAL DETECTION PIPELINE

#### 1.1 Data Collection
```python
# From: analysis_service.py → analyze_symbol()
# Collect OHLC data dari MetaTrader 5

m15_rates = await mt5_broker.get_ohlc(symbol, mt5.TIMEFRAME_M15, 60)
m5_rates = await mt5_broker.get_ohlc(symbol, mt5.TIMEFRAME_M5, 40)
price = await mt5_broker.get_current_price(symbol)

# Extract candle components
m5_closes = [r[4] for r in m5_rates]   # Close prices
m5_highs = [r[2] for r in m5_rates]    # High prices
m5_lows = [r[3] for r in m5_rates]     # Low prices
m15_highs = [r[2] for r in m15_rates]
m15_lows = [r[3] for r in m15_rates]
```

#### 1.2 SMC Market Structure Detection

**A. Break of Structure (BOS)**
```python
# Deteksi apakah harga break level structure sebelumnya

prev_high = max(m5_highs[-20:-5])      # 20-5=15 candles terakhir (exclude recent)
prev_low = min(m5_lows[-20:-5])

is_bullish_bos = price > prev_high      # Harga break above resistance
is_bearish_bos = price < prev_low       # Harga break below support

# Logic:
# - Bullish BOS = struktur naik berlanjut, bullish signal
# - Bearish BOS = struktur turun berlanjut, bearish signal
```

**B. Liquidity Sweep Detection**
```python
# Deteksi apakah market sweep (trigger) liquidity zones

m15_low_liq = min(m15_lows[-40:])       # Terendah 40 bar terakhir M15
m15_high_liq = max(m15_highs[-40:])     # Tertinggi 40 bar terakhir M15

is_buy_sweep = price <= m15_low_liq * 1.0005
    # Harga touch/slightly below terendah M15
    # = liquidity bawah sudah diambil
    # = smart money sudah buy stop liquidity
    # = reversal bullish diharapkan

is_sell_sweep = price >= m15_high_liq * 0.9995
    # Harga touch/slightly above tertinggi M15
    # = liquidity atas sudah diambil
    # = smart money sudah sell stop liquidity
    # = reversal bearish diharapkan
```

**C. Supply & Demand Zone Detection**
```python
# Identifikasi zone support & resistance terdekat

m5_support = min(m5_lows[-15:])         # Support = terendah 15 bar M5
m5_resistance = max(m5_highs[-15:])     # Resistance = tertinggi 15 bar M5

is_m5_demand = price <= m5_support * 1.002
    # Harga di demand zone (support area)
    # = potential buy area (supply sudah habis)

is_m5_supply = price >= m5_resistance * 0.998
    # Harga di supply zone (resistance area)
    # = potential sell area (demand sudah habis)
```

**D. RSI Momentum Detection**
```python
# Calculate RSI untuk momentum strength

diff = [m5_closes[i] - m5_closes[i-1] for i in range(1, len(m5_closes))]
up = sum([d for d in diff if d > 0])           # Total up movement
down = abs(sum([d for d in diff if d < 0]))   # Total down movement

rsi = 100 - (100 / (1 + up/max(1, down)))

# Interpretation:
# RSI < 35  = Oversold → potential bounce up → BUY
# RSI > 65  = Overbought → potential bounce down → SELL
# 35-65     = Neutral
```

### 2. SIGNAL STRENGTH HIERARCHY (Priority)

**TIER 1 - HIGHEST CONFIDENCE (95%)**
```
if is_buy_sweep:
    bias = "BUY"
    confidence = 95
    reasoning = "CHOCH/SWEEP: Likuiditas Bawah Diambil. Reversal BUY!"
    # Smart money trigger liquidity supply bawah
    # Reversal bullish tingkat confidence tertinggi

elif is_sell_sweep:
    bias = "SELL"
    confidence = 95
    reasoning = "CHOCH/SWEEP: Likuiditas Atas Diambil. Reversal SELL!"
    # Smart money trigger liquidity supply atas
    # Reversal bearish tingkat confidence tertinggi
```

**TIER 2 - HIGH CONFIDENCE (85%)**
```
elif is_bullish_bos and is_m5_demand:
    bias = "BUY"
    confidence = 85
    reasoning = "BOS: Struktur Bullish Lanjut. Entry di Demand."
    # BOS up + entry di demand zone = strong confluence

elif is_bearish_bos and is_m5_supply:
    bias = "SELL"
    confidence = 85
    reasoning = "BOS: Struktur Bearish Lanjut. Entry di Supply."
    # BOS down + entry di supply zone = strong confluence
```

**TIER 3 - MEDIUM CONFIDENCE (75%)**
```
elif is_m5_demand or rsi < 35:
    bias = "BUY"
    confidence = 75
    reasoning = "Struktur Bullish: Harga di area Demand."
    # Either demand zone OR oversold RSI

elif is_m5_supply or rsi > 65:
    bias = "SELL"
    confidence = 75
    reasoning = "Struktur Bearish: Harga di area Supply."
    # Either supply zone OR overbought RSI
```

**DEFAULT - MEDIUM CONFIDENCE (70%)**
```
else:
    # No strong signal, follow structure
    bias = "BUY" if is_bullish_bos else "SELL"
    confidence = 70
    reasoning = f"Following Market Structure: {'Bullish' if is_bullish_bos else 'Bearish'} BOS."
```

### 3. SIGNAL LOCKING MECHANISM

**Purpose**: Menghindari reentry di level berbeda, keep consistency MT5 execution

#### 3.1 Lock Decision
```python
# From: trade_manager.py → _check_and_execute_signals()

# CHECK 1: Apakah sudah ada signal active untuk symbol ini?
existing_signal = await db.execute(
    select(Signal).where(
        Signal.symbol == symbol.upper(),
        Signal.is_active == True
    )
)

is_locked = existing_signal is not None
```

#### 3.2 Jika Signal BARU (is_locked = False)
```python
# Step 1: Deactivate semua old signals untuk symbol
await db.execute(text(
    f"UPDATE signals SET is_active = 0 WHERE symbol = '{symbol.upper()}'"
))

# Step 2: Compute dynamic entry levels
dynamic = await self._compute_dynamic_levels(
    symbol, 
    curr_price, 
    bias  # BUY atau SELL
)
# Result:
# {
#     "entry_low": price - atr*0.1,
#     "entry_high": price + atr*0.2,
#     "sl": calculated_stop_loss,
#     "tp": calculated_take_profit,
#     "tp2": extended_target
# }

# Step 3: Save signal ke DB sebagai ACTIVE
new_sig = Signal(
    market_type=MarketType.FOREX,
    symbol=symbol.upper(),
    bias=bias,
    confidence=confidence,
    entry_price=curr_price,
    stop_loss=dynamic["sl"],
    take_profit=dynamic["tp"],
    take_profit_2=dynamic["tp2"],
    reasoning=reasoning,
    is_active=True  # ← LOCKED
)
db.add(new_sig)
await db.commit()

# Step 4: Use these locked levels untuk execution
sl_price = dynamic["sl"]
tp_price = dynamic["tp"]
```

#### 3.3 Jika Signal LOCKED (is_locked = True)
```python
# Use existing locked signal levels (TIDAK recompute)
sl_price = analysis.get("sl")      # Dari DB signal
tp_price = analysis.get("tp")      # Dari DB signal

# Alasan: Agar MT5 execution konsisten, 
# tidak akan ada slippage di level karena market structure berubah
```

### 4. DYNAMIC LEVEL COMPUTATION

**File**: `trade_manager.py` → `_compute_dynamic_levels()`

#### 4.1 ATR Calculation
```python
is_btc = "BTC" in symbol.upper()

if is_btc:
    atr_pct = 0.015   # 1.5% untuk BTC (volatile)
else:
    atr_pct = 0.0035  # 0.35% untuk Gold/Others (less volatile)

atr = price * atr_pct
```

#### 4.2 Swing Structure Detection
```python
# Get M15 candles (30 bars)
m15_rates = await mt5_broker.get_ohlc(symbol, mt5.TIMEFRAME_M15, 30)
m15_highs = [r[2] for r in m15_rates]
m15_lows = [r[3] for r in m15_rates]

swing_high = max(m15_highs)  # Highest high dalam 30 M15 bars
swing_low = min(m15_lows)    # Lowest low dalam 30 M15 bars
```

#### 4.3 Level Calculation for BUY Signal
```python
if bias == "BUY":
    # SL: Below swing low (proteksi downside)
    sl = min(swing_low, price - atr * 1.5)
    
    # TP: At swing high (realistic target)
    tp = max(swing_high, price + atr * 2.0)
    
    # TP2: Extended target (greed level, optional close half)
    tp2 = price + atr * 3.0
    
    # Entry Zone (untuk visual di chart)
    entry_low = price - atr * 0.1
    entry_high = price + atr * 0.2
    
    return {
        "entry_low": round_p(entry_low),
        "entry_high": round_p(entry_high),
        "sl": round_p(sl),
        "tp": round_p(tp),
        "tp2": round_p(tp2)
    }
```

#### 4.4 Level Calculation for SELL Signal
```python
elif bias == "SELL":
    # SL: Above swing high (proteksi upside)
    sl = max(swing_high, price + atr * 1.5)
    
    # TP: At swing low (realistic target)
    tp = min(swing_low, price - atr * 2.0)
    
    # TP2: Extended target
    tp2 = price - atr * 3.0
    
    # Entry Zone
    entry_high = price + atr * 0.1
    entry_low = price - atr * 0.2
    
    return {
        "entry_low": round_p(entry_low),
        "entry_high": round_p(entry_high),
        "sl": round_p(sl),
        "tp": round_p(tp),
        "tp2": round_p(tp2)
    }
```

#### 4.5 Rounding Function
```python
def round_p(val):
    return round(val, 0 if is_btc else 2)
    # BTC: round to nearest integer (2650)
    # Gold: round to 2 decimals (2650.45)
```

### 5. PRE-EXECUTION VALIDATION

**File**: `trade_manager.py` → `_check_and_execute_signals()`

#### 5.1 One Trade Per Symbol Check
```python
# Query database untuk open trade
stmt = select(Trade).where(
    Trade.symbol.like(f"%{base_sym}%"),  # Base symbol match
    Trade.status == TradeStatus.OPEN      # Only open trades
)
open_res = await db.execute(stmt)

if open_res.scalars().first():
    # Ada open trade untuk symbol ini
    # SKIP execution, don't create new entry
    continue
```

#### 5.2 MetaTrader 5 Position Check
```python
# Double-check di MT5 langsung (jangan hanya rely DB)
target_symbol = await mt5_broker._find_symbol(symbol)  # Find variant (XAUUSD.m, etc)

if target_symbol:
    mt5_positions = mt5.positions_get(symbol=target_symbol)
    if mt5_positions and len(mt5_positions) > 0:
        # Position exists in MT5
        # SKIP execution
        continue
```

#### 5.3 Cooldown Check
```python
# 60 detik cooldown per symbol setelah execution attempt
last_exec = self.last_execution_times.get(symbol)

if last_exec and (datetime.now() - last_exec).total_seconds() < 60:
    # Cooldown masih aktif
    continue
```

#### 5.4 Execution Lock Check
```python
# Prevent simultaneous execution untuk symbol yang sama
if symbol in self._executing_symbols:
    print(f"[SKIP] {symbol} execution already in progress")
    continue
```

### 6. EXECUTION & ORDER PLACEMENT

**File**: `execution_engine.py` → `execute_signal()`

#### 6.1 Market Type Routing
```python
def _determine_market(self, symbol: str) -> MarketType:
    symbol = symbol.upper()
    
    if "BTC" in symbol or "ETH" in symbol or "SOL" in symbol:
        return MarketType.CRYPTO      # → CCXTBroker
    elif "XAU" in symbol or "EUR" in symbol or "JPY" in symbol:
        return MarketType.FOREX       # → MetaApiBroker (MT5)
    else:
        return MarketType.POLYMARKET  # → PolymarketBroker
```

#### 6.2 Order Type Decision
```python
market_type = self._determine_market(symbol)

if market_type == MarketType.CRYPTO:
    broker = self.crypto_broker
    is_limit = True   # Crypto = limit order (CCXT exchange)
elif market_type == MarketType.FOREX:
    broker = self.meta_broker
    is_limit = False  # Forex = market order (MT5 terminal)
else:
    broker = self.polymarket_broker
    is_limit = True   # Polymarket = limit order (CLOB)
```

#### 6.3 MT5 Order Execution
**File**: `broker/meta_api.py` → `place_order()`

```python
# Step 1: Find correct symbol variant (XAUUSD → XAUUSD.m or GOLD.m)
variations = [symbol, symbol+".m", symbol+".pro", ...]
target_symbol = None

for v in variations:
    if mt5.symbol_select(v, True):
        target_symbol = v
        break

if not target_symbol:
    return {"status": "error", "message": f"{symbol} not found"}

# Step 2: Get current price & symbol info
curr_tick = mt5.symbol_info_tick(target_symbol)
curr_price = curr_tick.ask if side == "BUY" else curr_tick.bid

symbol_info = mt5.symbol_info(target_symbol)
point = symbol_info.point
```

#### 6.4 SL/TP Validation Against Broker Rules
```python
# Brokers have minimum stop level requirements
stoplevel = symbol_info.stops_level * point
min_dist = stoplevel + (symbol_info.spread * point)

# Validate SL distance
if final_sl > 0:
    dist = abs(curr_price - final_sl)
    if dist < min_dist:
        # SL too close, adjust
        if side == "BUY":
            final_sl = curr_price - min_dist
        else:
            final_sl = curr_price + min_dist
```

#### 6.5 Try Different Filling Modes (Fallback)
```python
# Different brokers/symbols need different filling modes
filling_modes = [
    mt5.ORDER_FILLING_FOK,     # Fill or Kill (strict)
    mt5.ORDER_FILLING_IOC,     # Immediate or Cancel
    mt5.ORDER_FILLING_RETURN   # Return (partial allowed)
]

for mode in filling_modes:
    request = {
        "action": mt5.TRADE_ACTION_DEAL,
        "symbol": target_symbol,
        "volume": amount,
        "type": mt5.ORDER_TYPE_BUY if side == "BUY" else mt5.ORDER_TYPE_SELL,
        "price": curr_price,
        "sl": final_sl,
        "tp": final_tp,
        "deviation": 20,
        "magic": 123456,
        "comment": "Atlas AI Autopilot",
        "type_time": mt5.ORDER_TIME_GTC,
        "type_filling": mode,
    }
    
    result = mt5.order_send(request)
    if result.retcode == mt5.TRADE_RETCODE_DONE:
        break  # Success
```

#### 6.6 Secondary SL/TP Adjustment
```python
# If order filled but SL/TP not set (common issue)
if sl or tp:
    ticket = result.order
    
    for retry in range(5):
        await asyncio.sleep(1.0)  # Wait for position to settle
        
        modify_request = {
            "action": mt5.TRADE_ACTION_SLTP,
            "symbol": target_symbol,
            "position": ticket,
            "sl": final_sl,
            "tp": final_tp,
        }
        
        mod_res = mt5.order_send(modify_request)
        if mod_res.retcode == mt5.TRADE_RETCODE_DONE:
            break  # Successfully set SL/TP
```

### 7. POST-EXECUTION LOGGING

**File**: `execution_engine.py` → Create Trade record

```python
# Determine success status
is_success = exchange_response.get("status") in ["success", "simulated"]
status = TradeStatus.OPEN if is_success else TradeStatus.PENDING

# Create database record
new_trade = Trade(
    market_type=market_type,
    symbol=symbol,
    direction=side,                    # BUY atau SELL
    entry_price=exchange_response.get("price") or price or 0.0,
    stop_loss=sl,
    take_profit=tp,
    size=amount,                       # Lot size
    status=status,
    external_id=ticket                 # MT5 ticket number
)

db.add(new_trade)
await db.commit()
await db.refresh(new_trade)

# Log result
return {
    "ok": is_success,
    "msg": f"Trade executed via {broker.__class__.__name__}",
    "trade_id": new_trade.id,
    "exchange_data": exchange_response
}
```

---

## EXECUTION TIMELINE EXAMPLE

**Signal**: XAUUSD di 2650.50, BUY signal detected dengan confidence 95%

```
T+0s:
├─ Analysis deteksi: is_buy_sweep = True
├─ Confidence = 95%
├─ Reasoning: "CHOCH/SWEEP: Likuiditas Bawah Diambil"

T+1s:
├─ _check_and_execute_signals() trigger
├─ Check: No open trade? ✓
├─ Check: No position di MT5? ✓
├─ Check: Cooldown passed? ✓
├─ Get analysis → bias = BUY

T+2s:
├─ is_locked = False (signal baru)
├─ Compute dynamic levels:
│  ├─ ATR = 2650 * 0.0035 = 9.275
│  ├─ SL = min(2640, 2650 - 13.9) = 2636.1
│  ├─ TP = max(2660, 2650 + 18.55) = 2668.55
│  └─ TP2 = 2650 + 27.825 = 2677.825
├─ Save Signal (is_active=True)

T+3s:
├─ execute_signal() call
├─ Market type = FOREX → use MetaApiBroker
├─ Find symbol: XAUUSD.m ✓
├─ Get current price: 2650.50

T+4s:
├─ Place market order:
│  ├─ Side: BUY
│  ├─ Volume: 0.01 lot
│  ├─ Price: 2650.50 (ask price)
│  ├─ SL: 2636.1
│  ├─ TP: 2668.55
├─ Filling mode FOK → SUCCESS
├─ Ticket: 123456789

T+5s:
├─ Secondary SL/TP adjustment
├─ Confirm SL=2636.1, TP=2668.55 set ✓

T+6s:
├─ Create Trade record in DB:
│  ├─ status = OPEN
│  ├─ external_id = 123456789
├─ Update trade_manager.last_execution_times[XAUUSD] = now()
├─ Add XAUUSD to cooldown (60s)

T+7s:
└─ Broadcast to WebSocket:
   └─ {"type": "trade.executed", "symbol": "XAUUSD", ...}

[MONITORING]
T+10s onwards:
├─ Every 5s: _process_trades() checks position status
├─ Monitor for:
│  ├─ SL hit? → Close, log "SL HIT"
│  ├─ TP hit? → Close, log "HIT TP1" or "HIT TP2"
│  ├─ 50% progress? → Move SL to BE
│  └─ Liquidity sweep? → SL+ or close
```

---

**Key Takeaways**:
1. **SMC-based entry** menggunakan BOS, CHOCH, liquidity sweep detection
2. **Signal locking** mencegah reentry di level berbeda
3. **Dynamic levels** dihitung dari swing structure + ATR
4. **MT5 validation** memastikan broker rules compliant
5. **Post-execution** di-monitor continuous untuk SL+, BE, dan management
