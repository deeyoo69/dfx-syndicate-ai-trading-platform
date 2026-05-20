export type TradeBias = "BUY" | "SELL" | "WAIT" | "YES" | "NO";
export type RiskLevel = "Low" | "Medium" | "High" | "Elevated";

export type Signal = {
  id: string;
  market?: string;
  strategy?: string;
  symbol: string;
  tvSymbol: string;
  bias: TradeBias;
  confidence: number;
  risk: RiskLevel;
  setupGrade: string;
  directionProbability: number;
  rrEstimation: string;
  entryZone: string;
  sl: string;
  tp: string;
  atr: string;
  session: string;
  trend: string;
  lastUpdate: string;
  pnl: number;
  change24h: number;
  tags: string[];
  entryReasoning: string[];
  whyThisSetupExists: string[];
  invalidation: string[];
  bestScenario: string[];
  worstScenario: string[];
  management: string[];
  suggestedAction: string[];
  m15: {
    momentum: number;
    structure: string;
    supplyDemand: string;
    liquidity: string;
    volatility: string;
    trendContext: string;
  };
  m5: {
    trigger: string;
    candleClose: string;
    liquiditySweep: string;
    rejection: string;
    breakout: string;
    execution: string;
  };
  factors: {
    trendAlignment: number;
    volume: number;
    sessionQuality: number;
    rrPotential: number;
    rejectionStrength: number;
    breakoutQuality: number;
    liquiditySweep: number;
    atrVolatility: number;
  };
};

export type HeatmapItem = {
  symbol: string;
  bias: TradeBias;
  score: number;
  delta: number;
  note: string;
};

export type MarketFlowEvent = {
  time: string;
  title: string;
  detail: string;
  tone: "bull" | "bear" | "neutral";
};

export type JournalEntry = {
  time: string;
  symbol: string;
  bias: TradeBias;
  confidence: number;
  resultR: string;
  note: string;
};

export type ReplayFrame = {
  label: string;
  timeframe: string;
  title: string;
  detail: string;
  action: string;
};

export const signals: Signal[] = [
  {
    id: "xauusd",
    symbol: "XAUUSD",
    tvSymbol: "OANDA:XAUUSD",
    bias: "WAIT",
    confidence: 0,
    risk: "Medium",
    setupGrade: "Awaiting AI",
    directionProbability: 50,
    rrEstimation: "N/A",
    entryZone: "Scanning...",
    sl: "0.00",
    tp: "0.00",
    atr: "0.00",
    session: "London / New York overlap",
    trend: "Neutral",
    lastUpdate: "Awaiting backend...",
    pnl: 0,
    change24h: 0,
    tags: ["MOMENTUM AKTIF", "LIQUIDITY RECLAIM", "FLEXIBLE ENTRY"],
    entryReasoning: ["Menunggu konfirmasi dari AI Engine..."],
    whyThisSetupExists: ["Scanning market structure..."],
    invalidation: ["N/A"],
    bestScenario: ["N/A"],
    worstScenario: ["N/A"],
    management: ["N/A"],
    suggestedAction: ["Boleh entry normal dengan risk kecil-menengah."],
    m15: {
      momentum: 82,
      structure: "Higher high / higher low tetap intact.",
      supplyDemand: "Mini demand bertahan di bawah entry reclaim.",
      liquidity: "Buy-side liquidity berada di atas high sesi London.",
      volatility: "Volatilitas sehat, tidak terlalu liar dan tidak terlalu datar.",
      trendContext: "Intraday bullish dengan pullback dangkal."
    },
    m5: {
      trigger: "Sweep low kecil + bullish reclaim.",
      candleClose: "Body close bullish valid di atas resistance mikro.",
      liquiditySweep: "Sell-side liquidity minor sudah tersapu satu kali.",
      rejection: "Lower wick kuat dan close near high candle.",
      breakout: "Kualitas breakout cukup bersih untuk execution cepat.",
      execution: "Boleh market execution saat close atau limit pada retest tipis."
    },
    factors: {
      trendAlignment: 84,
      volume: 76,
      sessionQuality: 88,
      rrPotential: 81,
      rejectionStrength: 74,
      breakoutQuality: 73,
      liquiditySweep: 71,
      atrVolatility: 68
    }
  },
  {
    id: "btcusd",
    symbol: "BTCUSD",
    tvSymbol: "BINANCE:BTCUSDT",
    bias: "WAIT",
    confidence: 0,
    risk: "High",
    setupGrade: "Awaiting AI",
    directionProbability: 50,
    rrEstimation: "N/A",
    entryZone: "Scanning...",
    sl: "0.00",
    tp: "0.00",
    atr: "0.00",
    session: "US crypto flow",
    trend: "Neutral",
    lastUpdate: "Awaiting backend...",
    pnl: 0,
    change24h: 0,
    tags: ["FADE BREAKOUT", "ATR TINGGI", "RISK-AWARE"],
    entryReasoning: ["Menunggu konfirmasi dari AI Engine..."],
    whyThisSetupExists: ["Scanning market structure..."],
    invalidation: ["N/A"],
    bestScenario: ["N/A"],
    worstScenario: ["N/A"],
    management: ["N/A"],
    suggestedAction: ["Pantau candle close M5 berikutnya untuk konfirmasi lanjutan."],
    m15: {
      momentum: 67,
      structure: "Failed breakout di atas high intraday.",
      supplyDemand: "Supply mini aktif di area premium range.",
      liquidity: "Sell-side liquidity berada di bawah low Asia.",
      volatility: "ATR tinggi, market bergerak cepat dan tidak stabil.",
      trendContext: "Rotasi bearish intraday dengan tekanan squeeze."
    },
    m5: {
      trigger: "Fake breakout + bearish engulf close.",
      candleClose: "Body close bearish menelan dua candle sebelumnya.",
      liquiditySweep: "Buy-side liquidity kecil sudah tersapu.",
      rejection: "Upper wick panjang menandakan distribusi cepat.",
      breakout: "Kualitas breakdown cukup layak tetapi masih agresif.",
      execution: "Lebih aman scale-in daripada full size sekali entry."
    },
    factors: {
      trendAlignment: 70,
      volume: 72,
      sessionQuality: 76,
      rrPotential: 69,
      rejectionStrength: 79,
      breakoutQuality: 64,
      liquiditySweep: 75,
      atrVolatility: 86
    }
  },
  {
    id: "poly_btc_above_105k",
    market: "POLYMARKET",
    symbol: "POLY_BTC_ABOVE_105K",
    tvSymbol: "BITSTAMP:BTCUSD",
    bias: "YES",
    confidence: 88,
    risk: "Low",
    setupGrade: "Event Driven",
    directionProbability: 84,
    rrEstimation: "1:1.8",
    entryZone: "$0.52 - $0.58",
    sl: "Manual Cut ($0.35)",
    tp: "Contract Win ($1.00)",
    atr: "N/A",
    session: "BTC 5M Interval",
    trend: "Bullish Accumulation",
    lastUpdate: "02 detik lalu",
    pnl: 0,
    change24h: 8.5,
    tags: ["BTC Prediction", "High conviction", "Polymarket"],
    entryReasoning: [
      "Orderbook liquidity mendukung kenaikan harga YES secara signifikan.",
      "Sentiment BTC di XAU/BTC correlation sangat kuat pada timeframe M15.",
      "Whale bid detected pada level $0.55 di Polymarket orderbook."
    ],
    whyThisSetupExists: [
      "High-probability setup berdasarkan momentum BTC yang reclaim zona M5.",
      "Sering terjadi spike harga YES saat BTC mendekati level psikologis 105k.",
      "RR sangat menarik (1:1.8) untuk scalping event."
    ],
    invalidation: [
      "BTC drop di bawah $103.5k dengan volume tinggi.",
      "Volume bid YES menghilang dari orderbook.",
      "Contract mendekati waktu kadaluarsa tanpa pergerakan harga."
    ],
    bestScenario: [
      "Price hit $1.00 pada saat expiry.",
      "Spike cepat ke $0.85 memungkinkan partial profit lebih awal."
    ],
    worstScenario: [
      "Contract kadaluarsa di $0 (Loss penuh).",
      "Liquiditas menguap mendadak."
    ],
    management: [
      "Hold sampai resolusi atau cut manual di $0.35.",
      "Gunakan dana menganggur, bukan margin."
    ],
    suggestedAction: [
      "Eksekusi YES di range 0.52 - 0.58",
      "Monitor BTC spot price secara intensif."
    ],
    m15: {
      momentum: 92,
      structure: "BTC reclaim 104k, M15 bullish structure intact.",
      supplyDemand: "Demand BTC kuat, Bid side Polymarket tebal.",
      liquidity: "Buy-side liquidity BTC masih jauh di atas.",
      volatility: "Standard intraday volatility.",
      trendContext: "Bullish alignment."
    },
    m5: {
      trigger: "BTC Reclaim M5 Zone.",
      candleClose: "Momentum bid YES stabil.",
      liquiditySweep: "N/A",
      rejection: "Rejection bawah dari 0.52 sangat kuat.",
      breakout: "Valid.",
      execution: "Manual."
    },
    factors: {
      trendAlignment: 94,
      volume: 88,
      sessionQuality: 82,
      rrPotential: 89,
      rejectionStrength: 85,
      breakoutQuality: 88,
      liquiditySweep: 50,
      atrVolatility: 92
    }
  },
  {
    id: "nas100",
    symbol: "NAS100",
    tvSymbol: "CAPITALCOM:US100",
    bias: "BUY",
    confidence: 63,
    risk: "Medium",
    setupGrade: "Aggressive setup",
    directionProbability: 61,
    rrEstimation: "1:2.0 → 1:2.4",
    entryZone: "21462 - 21478",
    sl: "21410",
    tp: "21574 / 21605",
    atr: "46",
    session: "Pre NY momentum",
    trend: "Bullish but unstable",
    lastUpdate: "11 detik lalu",
    pnl: 380.1,
    change24h: 0.3,
    tags: ["Session-driven", "Aggressive", "Need monitoring"],
    entryReasoning: [
      "M15 masih menjaga bias bullish walau impuls belum terlalu rapi.",
      "M5 menunjukkan reclaim kecil setelah flush ke liquidity pocket.",
      "RR masih layak untuk approach agresif selama close berikutnya tidak melemah."
    ],
    whyThisSetupExists: [
      "Index sering bergerak tajam menjelang pembukaan NY sehingga AI memberi ruang untuk eksekusi lebih cepat.",
      "Tidak ada keharusan menunggu demand besar selama momentum intraday masih aktif.",
      "Setup diklasifikasikan layak, bukan ideal."
    ],
    invalidation: [
      "Reclaim gagal dan price kembali di bawah low flush.",
      "M5 close bearish penuh menelan candle impuls.",
      "Session NY open memicu distribusi cepat dari resistance mikro."
    ],
    bestScenario: [
      "Price squeeze naik menuju session high.",
      "Runner dapat memanfaatkan short covering.",
      "Trade management aktif bisa memperbaiki expectancy."
    ],
    worstScenario: [
      "Setup hanya menghasilkan bounce sesaat.",
      "Volatilitas membuka risiko fake move dua arah.",
      "RR gagal berkembang bila market breadth melemah."
    ],
    management: [
      "Gunakan size konservatif.",
      "Wajib quick reduce bila candle follow-through lemah.",
      "Break-even lebih cepat dari biasanya."
    ],
    suggestedAction: [
      "Boleh dieksekusi bila trader nyaman dengan setup agresif.",
      "Jangan overstay.",
      "Fokus pada reaksi 2 candle M5 berikutnya."
    ],
    m15: {
      momentum: 64,
      structure: "Bullish ringan, tetapi masih noisy.",
      supplyDemand: "Demand tipis di bawah range berjalan.",
      liquidity: "Target liquidity berada di session high dekat resistance mikro.",
      volatility: "Volatilitas cukup cepat dan responsif terhadap pembukaan NY.",
      trendContext: "Uptrend intraday namun belum sepenuhnya stabil."
    },
    m5: {
      trigger: "Flush low kecil lalu reclaim.",
      candleClose: "Close bullish valid tapi belum dominan.",
      liquiditySweep: "Sweep kecil cukup untuk memicu responsive buying.",
      rejection: "Lower wick terlihat, namun belum ekstrem.",
      breakout: "Breakout quality menengah.",
      execution: "Cocok untuk partial entry dan monitoring rapat."
    },
    factors: {
      trendAlignment: 63,
      volume: 66,
      sessionQuality: 74,
      rrPotential: 67,
      rejectionStrength: 60,
      breakoutQuality: 59,
      liquiditySweep: 65,
      atrVolatility: 71
    }
  }
];

export const heatmap: HeatmapItem[] = [
  { symbol: "XAUUSD", bias: "BUY", score: 78, delta: 1.9, note: "Buyer masih dominan di atas demand mini" },
  { symbol: "BTCUSD", bias: "SELL", score: 69, delta: -0.8, note: "Fake breakout membuka rotasi turun" },
  { symbol: "NAS100", bias: "BUY", score: 63, delta: 0.3, note: "Agresif, butuh follow-through cepat" }
];

export const marketFlow: MarketFlowEvent[] = [
  {
    time: "14:05",
    title: "London bid rotation",
    detail: "Aliran beli emas dan euro masih terjaga, pullback dangkal lebih banyak diserap.",
    tone: "bull"
  },
  {
    time: "14:11",
    title: "Micro liquidity sweep",
    detail: "XAUUSD menyapu low kecil M5 lalu reclaim dalam satu candle close.",
    tone: "bull"
  },
  {
    time: "14:16",
    title: "Crypto fake breakout",
    detail: "BTCUSD gagal follow-through di atas high intraday dan membentuk upper wick distribusi.",
    tone: "bear"
  },
  {
    time: "14:21",
    title: "NY pre-open check",
    detail: "Fokus pada percepatan volume indeks; AI tetap fleksibel namun menurunkan size default.",
    tone: "neutral"
  }
];

export const journalEntries: JournalEntry[] = [
  {
    time: "12:58",
    symbol: "XAUUSD",
    bias: "BUY",
    confidence: 76,
    resultR: "+1.3R",
    note: "Entry bertahap berhasil, runner kena BE setelah impuls melambat."
  },
  {
    time: "11:24",
    symbol: "BTCUSD",
    bias: "SELL",
    confidence: 68,
    resultR: "-1.0R",
    note: "Setup agresif valid tetapi terkena sweep kedua sebelum rotasi turun berlanjut."
  },
  {
    time: "10:47",
    symbol: "NAS100",
    bias: "BUY",
    confidence: 62,
    resultR: "+0.8R",
    note: "Bounce cepat, profit diamankan lebih awal karena breadth tidak mendukung."
  }
];

export const replayFrames: ReplayFrame[] = [
  {
    label: "Step 1",
    timeframe: "M15",
    title: "Arah market terdeteksi",
    detail: "AI membaca impuls bullish M15 dan menandai demand mini sebagai area re-entry probabilistik.",
    action: "Context locked"
  },
  {
    label: "Step 2",
    timeframe: "M5",
    title: "Liquidity sweep kecil",
    detail: "Low minor disapu cepat, memberi sinyal bahwa stop retail sudah dibersihkan tanpa merusak bias utama.",
    action: "Watch trigger"
  },
  {
    label: "Step 3",
    timeframe: "M5",
    title: "Bullish close confirmation",
    detail: "Candle close kembali di atas micro resistance, mengubah skenario dari wait menjadi executable.",
    action: "Execute staged entry"
  },
  {
    label: "Step 4",
    timeframe: "M5",
    title: "1R tercapai",
    detail: "Setelah impuls lanjutan, sistem memindahkan SL ke break-even dan melepas sebagian posisi.",
    action: "Protect capital"
  },
  {
    label: "Step 5",
    timeframe: "M5",
    title: "Hybrid trailing stop",
    detail: "Stop mengikuti HL M5 dengan buffer ATR untuk menjaga ruang napas harga.",
    action: "Let winner run"
  }
];

export const backtestSummary = {
  sample: "6 bulan | 1.248 setup | XAUUSD, BTCUSD, NAS100",
  winRate: "58.4%",
  expectancy: "+0.41R / trade",
  maxDrawdown: "-6.8R",
  aggressiveShare: "29%",
  profitFactor: "1.63",
  note:
    "Model semi-autonomous tampil paling baik ketika setup agresif tetap dibatasi oleh candle close M5, RR layak, dan session participation yang jelas."
};

export const notificationChannels = [
  {
    name: "Discord",
    route: "POST /api/notify/discord-test",
    description: "Webhook ringkas untuk signal push, invalidation alert, dan update PNL."
  },
  {
    name: "Telegram",
    route: "POST /api/notify/telegram-test",
    description: "Bot message untuk trade summary, alert break-even, dan emergency override."
  }
];
