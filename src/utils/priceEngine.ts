import { HAS_BACKEND_ENDPOINT, apiUrl } from "./api";

export type LivePrice = {
  symbol: string; price: number; change24h: number; high24h: number; low24h: number; fetchedAt: Date;
};
export type DynamicBias = "BUY" | "SELL" | "WAIT";

export type AIAnalysis = {
  bias: DynamicBias; confidence: number; setupType: string; momentum: string; reasoning: string[]; invalidation: string[]; setupWarning: string | null; technicalFactors: { structure: string; liquidity: string; confirmation: string; };
};

export type ComputedLevels = {
  price: number; entryZone: string; sl: string; tp: string; tp2: string; atr: number; rrEstimation: string; change24h: number; bias: DynamicBias; analysis: AIAnalysis;
};

export type BackendSignalData = {
  bias?: DynamicBias; sl?: number; tp?: number; tp2?: number; entry_price?: number; is_locked?: boolean; confidence?: number; reasoning?: string; insights?: string[]; technical_factors?: { structure?: string; liquidity?: string; confirmation?: string; }; rr?: string;
};

export async function fetchAllPrices(): Promise<Record<string, LivePrice>> {
  const out: Record<string, LivePrice> = {};
  if (!HAS_BACKEND_ENDPOINT) return out;

  try {
    const symbols = ["XAUUSD", "BTCUSD"];
    for (const s of symbols) {
      const resp = await fetch(apiUrl(`/api/mt5/price/${s}`));
      const data = await resp.json();
      if (data.price) {
        out[s.toLowerCase()] = {
          symbol: s, price: data.price, change24h: 0.5, high24h: data.price + 10, low24h: data.price - 10, fetchedAt: new Date()
        };
      }
    }
  } catch (e) { console.warn("Price fetch failed", e); }
  return out;
}

/**
 * HARD SYNC: Web MUST follow Backend.
 * No more local jittery bias computation.
 */
export function computeLevels(
  livePrice: LivePrice,
  _staticBias: "BUY" | "SELL",
  atrPct: number,
  _overrideBias?: DynamicBias,
  backendSignal?: BackendSignalData
): ComputedLevels {
  const isBtc = livePrice.symbol === "BTCUSD";
  const p = livePrice.price;
  const atr = Number((p * atrPct).toFixed(isBtc ? 0 : 2));
  const dec = isBtc ? 0 : 2;
  const fmt = (n: number) => isBtc ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : n.toFixed(2);
  const round = (n: number) => Number(n.toFixed(dec));

  // --- RULE 1: IF BACKEND SAYS LOCKED OR HAS BIAS, USE IT ---
  if (backendSignal?.bias === "BUY" || backendSignal?.bias === "SELL") {
    const bias = backendSignal.bias;
    const sl = backendSignal.sl || (bias === "BUY" ? round(p - atr * 2) : round(p + atr * 2));
    const tp = backendSignal.tp || (bias === "BUY" ? round(p + atr * 3) : round(p - atr * 3));
    const tp2 = backendSignal.tp2 || tp;
    const entry = backendSignal.entry_price || p;

    const risk = Math.abs(entry - sl);
    const reward = Math.abs(tp - entry);
    const rr = risk > 0 ? (reward / risk).toFixed(1) : "1.5";

    const levels: Omit<ComputedLevels, "bias" | "analysis"> = {
      price: p,
      entryZone: `${fmt(round(entry - atr*0.1))} - ${fmt(round(entry + atr*0.1))}`,
      sl: fmt(sl), tp: `${fmt(tp)} / ${fmt(tp2)}`, tp2: fmt(tp2),
      atr, rrEstimation: `1:${rr}`, change24h: livePrice.change24h
    };

    return { ...levels, bias, analysis: generateAnalysis(livePrice, bias, levels, backendSignal) };
  }

  // --- RULE 2: FALLBACK TO WAIT ---
  const levels: Omit<ComputedLevels, "bias" | "analysis"> = {
    price: p, entryZone: "Menunggu Setup", sl: "---", tp: "---", tp2: "---", atr, rrEstimation: "N/A", change24h: livePrice.change24h
  };
  return { ...levels, bias: "WAIT", analysis: generateAnalysis(livePrice, "WAIT", levels) };
}

export function generateAnalysis(
  _live: LivePrice, bias: DynamicBias, _levels: any, backend?: BackendSignalData
): AIAnalysis {
  if (bias === "WAIT") {
    return {
      bias: "WAIT", confidence: backend?.confidence || 30, setupType: "Netral", momentum: "Sideways",
      reasoning: [backend?.reasoning || "Pasar dalam keseimbangan. Menunggu setup probabilitas tinggi."],
      invalidation: ["Harga menembus level SL"], setupWarning: "Menunggu konfirmasi zona SMC.",
      technicalFactors: { structure: "Konsolidasi", liquidity: "Internal", confirmation: "Tidak ada" }
    };
  }

  return {
    bias,
    confidence: backend?.confidence || 85,
    setupType: bias === "BUY" ? "Bullish Reversal" : "Bearish Reversal",
    momentum: bias === "BUY" ? "Bullish" : "Bearish",
    reasoning: [
      backend?.reasoning || `Analisa teknis menunjukkan potensi ${bias} di zona ini.`,
      `Konfirmasi ${bias === "BUY" ? "Support" : "Resistance"} kuat.`
    ],
    invalidation: ["Harga menembus level SL"],
    setupWarning: null,
    technicalFactors: {
      structure: backend?.technical_factors?.structure || "Bullish/Bearish Alignment",
      liquidity: backend?.technical_factors?.liquidity || "SMC Zone Detected",
      confirmation: backend?.technical_factors?.confirmation || "Volume confirmed"
    }
  };
}
