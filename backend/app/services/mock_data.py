from typing import Any, Dict, List

MOCK_SIGNALS: List[Dict[str, Any]] = [
    {
        "symbol": "XAUUSD",
        "market": "FOREX",
        "bias": "BUY",
        "confidence": 82,
        "risk": "Medium",
        "directionProbability": 78,
        "rrEstimation": "1:2.8 -> 1:3.2",
        "entryZone": "M5 Demand Zone / Reclaim Level",
        "sl": "4752.45",
        "entry_low": "4761.50",
        "entry_high": "4766.80",
        "tp": "4788.15",
        "session": "London / New York overlap",
        "headline": "M15 SWEEP DETECTED: XAUUSD menyapu sell-side liquidity, siap ekspansi ke zona premium.",
        "reasoning": [
            "M15 Market Structure tetap Bullish (Trend Alignment).",
            "M15 baru saja menyapu liquidity bawah (Inducement).",
            "M5 Change of Character (CHoCH) sudah terkonfirmasi.",
            "Harga saat ini berada di Zona M5 Demand yang sangat kuat.",
        ],
        "invalidation": [
            "M5 close di bawah level sweep low.",
            "Gagal reclaim area FVG M15.",
        ],
        "bestScenario": [
            "Expansi cepat menuju Daily High.",
            "Trailing mengikuti Higher Low M5 + ATR.",
        ],
        "worstScenario": [
            "Fake reclaim memicu stop loss.",
        ],
        "management": [
            "Break-even setelah 1R profit.",
            "Aggressive entry di M5 Zone.",
        ],
    },
    {
        "symbol": "BTCUSD",
        "market": "CRYPTO",
        "bias": "SELL",
        "confidence": 71,
        "risk": "High",
        "directionProbability": 68,
        "rrEstimation": "1:2.4 -> 1:3.0",
        "entryZone": "M5 Supply / Premium Range",
        "sl": "98500.00",
        "entry_low": "97800.00",
        "entry_high": "98200.00",
        "tp": "94200.00",
        "session": "US crypto flow",
        "headline": "BTCUSD: Momentum Bearish M15 aktif setelah gagal reclaim High, target liquidity bawah.",
        "reasoning": [
            "Failed Breakout (SFP) pada Premium Range M15.",
            "M15 Sweep High detected, distribusi agresif di M5.",
            "Struktur M5 sudah Break of Structure (BOS) ke bawah.",
            "ATR tinggi mendukung pergerakan volatil ke target.",
        ],
        "invalidation": [
            "Buyer reclaim High di atas M5 Supply.",
            "Volume beli tiba-tiba meledak (Short Squeeze).",
        ],
        "bestScenario": [
            "Flush tajam ke level support psikologis.",
        ],
        "worstScenario": [
            "Whipsaw di area ekuilibrium.",
        ],
        "management": [
            "Gunakan size 0.5% karena volatilitas tinggi.",
            "Partial profit di TP1 tanpa menunggu TP2.",
        ],
    },
    {
        "symbol": "POLY_BTC_ABOVE_105K",
        "market": "POLYMARKET",
        "bias": "YES",
        "confidence": 88,
        "risk": "Low",
        "directionProbability": 84,
        "rrEstimation": "1:1.8",
        "entryZone": "$0.52 - $0.58",
        "sl": "Manual Cut ($0.35)",
        "tp": "Contract Win ($1.00)",
        "session": "BTC 5M Interval",
        "headline": "POLYMARKET: High conviction on BTC reclaiming 105k in next 15 minutes.",
        "reasoning": [
            "Orderbook liquidity mendukung kenaikan harga YES.",
            "Sentiment BTC di XAU/BTC correlation sangat kuat.",
            "Whale bid detected pada level $0.55.",
        ],
        "invalidation": [
            "BTC drop di bawah $103.5k.",
            "Volume bid YES menghilang.",
        ],
        "bestScenario": [
            "Price hit $1.00 on expiry.",
        ],
        "worstScenario": [
            "Contract expires at $0.",
        ],
        "management": [
            "Hold till resolution.",
        ],
    },
    {
        "symbol": "POLY_ETH_PUMP_24H",
        "market": "POLYMARKET",
        "bias": "YES",
        "confidence": 75,
        "risk": "Medium",
        "directionProbability": 70,
        "rrEstimation": "1:2.0",
        "entryZone": "$0.40 - $0.45",
        "sl": "Manual Cut ($0.20)",
        "tp": "Contract Win ($1.00)",
        "session": "ETH Intraday",
        "headline": "POLYMARKET: ETH ETF flow news might spark 24h pump, YES shares undervalued.",
        "reasoning": [
            "News spike expected in next 4 hours.",
            "ETH structure reclaim valid.",
        ],
        "invalidation": [
            "Negative news outlet confirmation.",
        ],
        "bestScenario": [
            "Price pump to $1.00.",
        ],
        "worstScenario": [
            "Expiry at $0.",
        ],
        "management": [
            "Partial profit at $0.75.",
        ],
    },
]

JOURNAL: List[Dict[str, Any]] = [
    {
        "time": "14:15",
        "symbol": "XAUUSD",
        "bias": "BUY",
        "confidence": 84,
        "resultR": "+3.1R",
        "note": "M15 Sweep -> M5 Entry Zone. Reclaim sukses, target premium dicapai.",
    },
    {
        "time": "13:42",
        "symbol": "BTCUSD",
        "bias": "SELL",
        "confidence": 72,
        "resultR": "+2.0R",
        "note": "SFP M15, eksekusi agresif di M5 Supply. Profit tercapai di discount low.",
    },
    {
        "time": "12:10",
        "symbol": "XAUUSD",
        "bias": "BUY",
        "confidence": 79,
        "resultR": "-1.0R",
        "note": "M5 Entry valid tapi terkena fakeout berita mendadak sebelum arah lanjut.",
    },
]

BACKTEST_SUMMARY: Dict[str, Any] = {
    "sample": "6 bulan | SMC/ICT Logic | XAUUSD, BTCUSD, Polymarket",
    "winRate": "64.8%",
    "expectancy": "+0.52R / trade",
    "profitFactor": "1.89",
    "maxDrawdown": "-4.8R",
    "aggressiveShare": "35%",
}
