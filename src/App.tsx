import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Toaster, toast } from "react-hot-toast";
import { Lock, ArrowRight } from "lucide-react";
import MainLayout from "./components/layout/MainLayout";
import LandingPage from "./components/auth/LandingPage";
import VerificationLock from "./components/dashboard/VerificationLock";
import AdminPanel from "./components/dashboard/AdminPanel";
import MetricCard from "./components/ui/MetricCard";
import SignalCard from "./components/ui/SignalCard";
import StatusPanel from "./components/dashboard/StatusPanel";
import ProfileModal from "./components/dashboard/ProfileModal";
import SignalDetailsModal from "./components/dashboard/SignalDetailsModal";
import SignalSettingsModal from "./components/dashboard/SignalSettingsModal";
import TradingViewWidget from "./components/TradingViewWidget";
import PropFirmDashboard from "./components/PropFirmDashboard";
import {
  backtestSummary,
  journalEntries,
  notificationChannels,
  replayFrames,
  signals,
  type JournalEntry,
  type RiskLevel,
  type Signal,
  type TradeBias,
} from "./data/dashboardData";
import { HAS_BACKEND_ENDPOINT, HAS_WEBSOCKET_ENDPOINT, apiUrl, wsUrl } from "./utils/api";
import {
  computeLevels,
  fetchAllPrices,
  type BackendSignalData,
  type ComputedLevels,
  type LivePrice,
} from "./utils/priceEngine";
import { supabase } from "./utils/supabase";

type AppView = "landing" | "dashboard";
type DashboardPage = "Overview" | "Connect MT5" | "Terminal" | "Signals" | "Charts" | "Portfolio" | "Leaderboard" | "IB Gateway" | "Journal" | "Risk" | "Security" | "Admin";
type ManualMode = "AI Bias" | "Force Buy" | "Force Sell" | "Flat";
type FeedStatus = "connected" | "fallback" | "offline";
type ChartInterval = "5" | "15";

type RiskSettings = {
  risk_per_trade_pct: number;
  max_daily_loss_pct: number;
  risk_sizing_enabled: boolean;
  daily_loss_guard_enabled: boolean;
  smart_wait_enabled: boolean;
  lot_size: number;
  allowed_risk_levels: string[];
};

type ExtendedSignal = Signal & {
  backendData?: BackendSignalData;
  insights?: string[];
  technical_factors?: {
    structure?: string;
    liquidity?: string;
    confirmation?: string;
  };
};

type PositionRow = {
  ticket: string;
  symbol: string;
  side: string;
  lot: number;
  entry: string;
  sl: string;
  tp: string;
  pnl: number;
  exposure: number;
  source?: string;
};

type TerminalPosition = {
  ticket: string;
  symbol: string;
  side: string;
  volume: number;
  entry: number;
  sl: number;
  tp: number;
  pnl: number;
  exposure?: number;
  price_current?: number;
};

type Mt5Diagnostics = {
  initialized: boolean;
  terminal_connected: boolean;
  credentials: {
    login_configured: boolean;
    password_configured: boolean;
    server_configured: boolean;
    login_masked: string;
    server: string;
  };
  account: {
    login: number | null;
    server: string;
    name: string;
    company: string;
    currency: string;
    balance: number;
    equity: number;
  };
  account_match: boolean;
  symbols: Array<{ symbol: string; resolved: string | null; available: boolean }>;
  last_error?: { code: number | null; message: string };
};

type TerminalSnapshot = {
  account: { balance: number; equity: number; margin: number; free_margin: number; currency: string };
  mt5: Mt5Diagnostics;
  positions: TerminalPosition[];
  db_open_trades: Array<Record<string, unknown>>;
  risk_settings: RiskSettings;
  autopilot: { enabled: boolean; requires_manual_arm: boolean; lot_size: number };
  time: string;
};

type ChallengeRule = {
  id?: string;
  label: string;
  value: string;
  current: string;
  progress: number;
  status: string;
  tone: string;
  breached?: boolean;
};

type ChallengeStatus = {
  account_size: number;
  balance: number;
  equity: number;
  profit_target: number;
  current_profit: number;
  profit_left: number;
  daily_loss_left_pct: number;
  max_drawdown_left_pct: number;
  consistency_score: number;
  rules: ChallengeRule[];
  breach: boolean;
  phase: string;
};

type LeaderboardRow = {
  rank: number;
  name: string;
  roi: string;
  consistency: number;
  drawdown: string;
  badge: string;
};

type IbStatus = {
  status: string;
  account: Mt5Diagnostics["account"];
  server: string;
  required_next_step: string;
  checks: Array<{ label: string; ok: boolean; detail: string }>;
};

type DashboardSummary = {
  health: { api: string; mt5: string; websocket_connections: number; autopilot_enabled: boolean };
  challenge: { breach: boolean; current_profit: number; profit_left: number; consistency_score: number };
};

const defaultRiskSettings: RiskSettings = {
  risk_per_trade_pct: 0.65,
  max_daily_loss_pct: 2,
  risk_sizing_enabled: false,
  daily_loss_guard_enabled: true,
  smart_wait_enabled: true,
  lot_size: 1.0,
  allowed_risk_levels: ["Low", "Medium", "High", "Elevated"],
};

const riskMap: Record<RiskLevel, number> = {
  Low: 32,
  Medium: 58,
  High: 82,
  Elevated: 92,
};

const atrPctMap: Record<string, number> = {
  xauusd: 0.0014,
  btcusd: 0.009,
};

const openPositions: PositionRow[] = [
  { ticket: "286493695", symbol: "XAUUSD", side: "BUY", lot: 0.08, entry: "4680.30", sl: "4655.73", tp: "4713.06", pnl: 186.4, exposure: 38 },
  { ticket: "286493701", symbol: "BTCUSD", side: "SELL", lot: 0.02, entry: "103,840", sl: "104,620", tp: "102,280", pnl: -42.1, exposure: 24 },
  { ticket: "SIM-042", symbol: "NAS100", side: "BUY", lot: 0.1, entry: "21472", sl: "21410", tp: "21574", pnl: 76.5, exposure: 18 },
];

const leaderboardRows: LeaderboardRow[] = [
  { rank: 1, name: "DFX Alpha Desk", roi: "+18.6%", consistency: 92, drawdown: "3.1%", badge: "Elite Trader" },
  { rank: 2, name: "Jakarta Scalper", roi: "+14.2%", consistency: 87, drawdown: "4.4%", badge: "Risk Master" },
  { rank: 3, name: "London Session Pro", roi: "+11.9%", consistency: 81, drawdown: "5.2%", badge: "Sniper" },
  { rank: 4, name: "Busy Professional", roi: "+8.8%", consistency: 78, drawdown: "2.9%", badge: "Protected" },
];

const badgeRows = [
  { name: "Elite Trader", rule: "Profit konsisten selama 3 bulan", progress: 72 },
  { name: "Risk Master", rule: "Tidak menyentuh daily stop loss dalam 30 hari", progress: 86 },
  { name: "Sniper", rule: "Winrate di atas 80% dengan minimum 50 trades", progress: 64 },
];

const ibSteps = [
  { title: "Register", detail: "User membuat akun DFX dan verifikasi email.", status: "Ready" },
  { title: "IB Identification", detail: "Input nomor akun MT5 dan server broker mitra.", status: "Active" },
  { title: "Verification", detail: "Akun divalidasi terhadap referral DFX.", status: "Pending" },
  { title: "Connect MT5", detail: "Investor atau master password disimpan melalui vault terenkripsi.", status: "Locked" },
];

const challengeRules: ChallengeRule[] = [
  { label: "Profit target", value: "$10,000", current: "$8,420", progress: 84, status: "On track", tone: "emerald" },
  { label: "Daily loss", value: "3.0%", current: "1.2% used", progress: 40, status: "Safe", tone: "cyan" },
  { label: "Max drawdown", value: "10.0%", current: "4.6% used", progress: 46, status: "Controlled", tone: "amber" },
  { label: "Trading days", value: "10 days", current: "8 complete", progress: 80, status: "2 left", tone: "emerald" },
];

const pageDescriptions: Record<DashboardPage, string> = {
  Overview: "Challenge cockpit",
  "Connect MT5": "Bridge diagnostics",
  Terminal: "MT5 positions",
  Signals: "Execution queue",
  Charts: "Market view",
  Portfolio: "Prop analytics",
  Leaderboard: "Ranks & badges",
  "IB Gateway": "Access check",
  Journal: "Trade log",
  Risk: "Guard rails",
  Security: "Settings & vault",
  Admin: "Ops monitor",
};

function isTradeBias(value: unknown): value is TradeBias {
  return value === "BUY" || value === "SELL" || value === "WAIT" || value === "YES" || value === "NO";
}

function getBiasClasses(bias: TradeBias | string) {
  if (bias === "BUY" || bias === "YES") {
    return "border-emerald-400/35 bg-emerald-400/10 text-emerald-300";
  }

  if (bias === "SELL" || bias === "NO") {
    return "border-rose-400/35 bg-rose-400/10 text-rose-300";
  }

  return "border-amber-400/35 bg-amber-400/10 text-amber-300";
}

function formatMoney(value: number, currency = "USD", maximumFractionDigits = 0) {
  const safeValue = Number.isFinite(value) ? value : 0;
  return `${currency === "USD" ? "$" : `${currency} `}${safeValue.toLocaleString("en-US", { maximumFractionDigits })}`;
}

function formatLevel(value: number) {
  if (!value) return "-";
  return value.toLocaleString("en-US", { maximumFractionDigits: value > 10000 ? 0 : 2 });
}

function normalizeTerminalPosition(position: TerminalPosition): PositionRow {
  return {
    ticket: String(position.ticket),
    symbol: position.symbol,
    side: position.side,
    lot: Number(position.volume ?? 0),
    entry: formatLevel(Number(position.entry ?? 0)),
    sl: formatLevel(Number(position.sl ?? 0)),
    tp: formatLevel(Number(position.tp ?? 0)),
    pnl: Number(position.pnl ?? 0),
    exposure: Number(position.exposure ?? Math.min(100, Math.max(0, (position.volume ?? 0) * 100))),
    source: "MT5 live",
  };
}

async function fetchBackendJson<T>(path: string): Promise<T> {
  const response = await fetch(apiUrl(path));
  if (!response.ok) {
    throw new Error(`${path} unavailable`);
  }
  return (await response.json()) as T;
}

function mergeSignalUpdate(current: ExtendedSignal, payload: Record<string, unknown>): ExtendedSignal {
  const nextBias = isTradeBias(payload.bias) ? payload.bias : current.bias;
  const nextConfidence = typeof payload.confidence === "number" ? payload.confidence : current.confidence;
  const momentum = typeof payload.momentum === "number" ? payload.momentum : current.m15.momentum;
  const trend = typeof payload.trend === "number" ? payload.trend : current.factors.trendAlignment;
  const backendData: BackendSignalData = {
    bias: nextBias === "BUY" || nextBias === "SELL" || nextBias === "WAIT" ? nextBias : undefined,
    confidence: nextConfidence,
    sl: typeof payload.sl === "number" ? payload.sl : undefined,
    tp: typeof payload.tp === "number" ? payload.tp : undefined,
    tp2: typeof payload.tp2 === "number" ? payload.tp2 : undefined,
    entry_price: typeof payload.entry_price === "number" ? payload.entry_price : undefined,
    is_locked: Boolean(payload.is_locked),
    reasoning: typeof payload.reasoning === "string" ? payload.reasoning : undefined,
    insights: Array.isArray(payload.insights) ? payload.insights.filter((item): item is string => typeof item === "string") : undefined,
    technical_factors:
      payload.technical_factors && typeof payload.technical_factors === "object"
        ? (payload.technical_factors as BackendSignalData["technical_factors"])
        : undefined,
  };

  return {
    ...current,
    bias: nextBias,
    confidence: nextConfidence,
    trend: typeof payload.headline === "string" ? payload.headline : current.trend,
    lastUpdate: "Live backend",
    m15: {
      ...current.m15,
      momentum,
    },
    factors: {
      ...current.factors,
      trendAlignment: trend,
      volume: typeof payload.factors === "object" && payload.factors !== null ? current.factors.volume : current.factors.volume,
    },
    backendData,
    insights: backendData.insights,
    technical_factors: backendData.technical_factors,
  };
}

function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-lg border border-white/10 bg-[#121722]/88 p-4 shadow-[0_14px_45px_rgba(0,0,0,0.22)] ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-300/75">DFX control layer</p>
          <h2 className="mt-1 text-base font-semibold text-white">{title}</h2>
          {subtitle ? <p className="mt-1 text-sm text-slate-400">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function OldMetricCard({
  label,
  value,
  detail,
  tone = "text-white",
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: string;
}) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <div className={`mt-2 text-2xl font-semibold ${tone}`}>{value}</div>
      {detail ? <p className="mt-1 text-xs leading-5 text-slate-400">{detail}</p> : null}
    </div>
  );
}

function Meter({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
        <span>{label}</span>
        <span className="text-slate-200">{Math.round(value)}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white/10">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}

function StatusPill({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${className}`}>
      {children}
    </span>
  );
}

export default function App() {
  const [user, setUser] = useState<any>(null);

  const [profile, setProfile] = useState<any>(null);
  const [userBrokerAccount, setUserBrokerAccount] = useState<any>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [activeDetailsSignal, setActiveDetailsSignal] = useState<any | null>(null);
  const [activeSettingsSignal, setActiveSettingsSignal] = useState<any | null>(null);

  const [showResetPasswordModal, setShowResetPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [resettingPassword, setResettingPassword] = useState(false);
  
  const [symbolSettings, setSymbolSettings] = useState<Record<string, any>>(() => {
    try {
      const saved = localStorage.getItem("dfx_symbol_settings");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const saveSymbolSettings = (symbol: string, settings: any) => {
    setSymbolSettings((prev) => {
      const next = { ...prev, [symbol]: { ...prev[symbol], ...settings } };
      try {
        localStorage.setItem("dfx_symbol_settings", JSON.stringify(next));
      } catch (err) {
        console.error("Failed to save symbol settings to localStorage:", err);
      }
      return next;
    });
  };

  useEffect(() => {
    // 1. Get active session on mount
    const initSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          setUser(session.user);
          setView("dashboard");
        }
      } catch (err) {
        console.error("Session fetch error:", err);
      }
    };
    initSession();

    // 2. Listen to auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        setUser(session.user);
        setView("dashboard");
      } else {
        setUser(null);
        setView("landing");
        setProfile(null);
        setUserBrokerAccount(null);
      }

      if ((event as string) === 'PASSWORD_RESET') {
        setShowResetPasswordModal(true);
        setView("landing");
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (user) {
      setLoadingProfile(true);
      const fetchProfile = async () => {
        try {
          const { data } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
          if (data) {
            setProfile(data);
          } else {
            setProfile({ status: 'pending_broker' });
          }

          // Fetch broker account gracefully
          const { data: brokerData } = await supabase.from('broker_accounts').select('*').eq('user_id', user.id).maybeSingle();
          if (brokerData) {
            setUserBrokerAccount(brokerData);
          }
        } catch (err) {
          console.error("Profile fetch error:", err);
          setProfile({ status: 'pending_broker' });
        } finally {
          setLoadingProfile(false);
        }
      };
      fetchProfile();
    }
  }, [user]);

  const [view, setView] = useState<AppView>("landing");
  const [page, setPage] = useState<DashboardPage>("Overview");
  const [selectedStrategy, setSelectedStrategy] = useState<"scalping" | "intraday" | "swing">("intraday");
  const [selectedId, setSelectedId] = useState("xauusd_intraday");
  const [mode] = useState<"Semi-autonomous" | "Discretionary assist">("Semi-autonomous");
  const [manualMode, setManualMode] = useState<ManualMode>("AI Bias");
  const [aggression, setAggression] = useState(68);
  const [chartInterval, setChartInterval] = useState<ChartInterval>("15");
  const [replayIndex, setReplayIndex] = useState(2);
  const [clock, setClock] = useState(new Date());
  const [loadingKey, setLoadingKey] = useState<string | null>(null);

  const initialSignals = useMemo<ExtendedSignal[]>(() => {
    const list: ExtendedSignal[] = [];
    for (const strat of ["scalping", "intraday", "swing"] as const) {
      for (const sig of signals) {
        list.push({
          ...sig,
          id: `${sig.id}_${strat}`,
          strategy: strat,
        });
      }
    }
    return list;
  }, []);

  const [liveSignals, setLiveSignals] = useState<ExtendedSignal[]>(initialSignals);

  const handleStrategyChange = (newStrategy: "scalping" | "intraday" | "swing") => {
    setSelectedStrategy(newStrategy);
    const currentSymbol = liveSignals.find((s) => s.id === selectedId)?.symbol || "XAUUSD";
    setSelectedId(`${currentSymbol.toLowerCase()}_${newStrategy}`);
  };
  const [journalData, setJournalData] = useState<JournalEntry[]>(journalEntries);
  const [livePrices, setLivePrices] = useState<Record<string, LivePrice>>({});
  const [stableLevels, setStableLevels] = useState<Record<string, ComputedLevels>>({});
  const [dailyStats, setDailyStats] = useState({ tp_hits: 0, sl_hits: 0, total_points: 0 });
  const [riskSettings, setRiskSettings] = useState<RiskSettings>(defaultRiskSettings);
  const [riskStatus, setRiskStatus] = useState("Risk guard mengikuti setting dashboard.");
  const [controlStatus, setControlStatus] = useState("Operator belum mengirim override.");
  const [notificationStatus, setNotificationStatus] = useState("Belum ada ping notifikasi yang dikirim.");
  const [feedState, setFeedState] = useState<{
    status: FeedStatus;
    label: string;
    latency: number;
    feed: string;
  }>({
    status: "fallback",
    label: "Local fallback",
    latency: 0,
    feed: "Static dataset",
  });
  const [terminalData, setTerminalData] = useState<TerminalSnapshot | null>(null);
  const [challengeStatus, setChallengeStatus] = useState<ChallengeStatus | null>(null);
  const [leaderboardData, setLeaderboardData] = useState<LeaderboardRow[] | null>(null);
  const [ibStatus, setIbStatus] = useState<IbStatus | null>(null);
  const [mt5Diagnostics, setMt5Diagnostics] = useState<Mt5Diagnostics | null>(null);
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary | null>(null);

  const activeSignal = useMemo<ExtendedSignal>(() => {
    return liveSignals.find((signal) => signal.id === selectedId) ?? liveSignals[0] ?? signals[0];
  }, [liveSignals, selectedId]);

  const activeLevels = stableLevels[activeSignal.id] ?? null;
  const activeReplay = replayFrames[replayIndex] ?? replayFrames[0];
  const riskMeter = riskMap[activeSignal.risk] ?? 50;
  const clockLabel = clock.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const activeDiagnostics = mt5Diagnostics ?? terminalData?.mt5 ?? null;
  const terminalPositions = useMemo<PositionRow[]>(() => {
    if (terminalData?.positions?.length) {
      return terminalData.positions.map(normalizeTerminalPosition);
    }
    return openPositions;
  }, [terminalData]);
  const activeChallengeRules = challengeStatus?.rules?.length ? challengeStatus.rules : challengeRules;
  const activeChallenge = challengeStatus ?? {
    account_size: 100000,
    balance: 100000,
    equity: 108420,
    profit_target: 10000,
    current_profit: 8420,
    profit_left: 1580,
    daily_loss_left_pct: 1.8,
    max_drawdown_left_pct: 5.4,
    consistency_score: 87,
    rules: challengeRules,
    breach: false,
    phase: "Phase 1 Evaluation",
  };
  const activeLeaderboardRows = leaderboardData?.length ? leaderboardData : leaderboardRows;
  const terminalAccount = terminalData?.account ?? {
    balance: activeChallenge.balance,
    equity: userBrokerAccount?.equity ?? activeChallenge.equity,
    margin: 0,
    free_margin: 0,
    currency: "USD",
  };

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    async function refreshPrices() {
      const prices = await fetchAllPrices();
      if (Object.keys(prices).length > 0) {
        setLivePrices(prices);
      }
    }

    refreshPrices();
    const timer = window.setInterval(refreshPrices, 10000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (Object.keys(livePrices).length === 0) return;

    setStableLevels((previous) => {
      const next = { ...previous };

      for (const [symbolId, livePrice] of Object.entries(livePrices)) {
        const signal = liveSignals.find((item) => item.id === symbolId);
        next[symbolId] = computeLevels(
          livePrice,
          "BUY",
          atrPctMap[symbolId] ?? 0.001,
          signal?.bias === "BUY" || signal?.bias === "SELL" || signal?.bias === "WAIT" ? signal.bias : undefined,
          signal?.backendData
        );
      }

      return next;
    });
  }, [livePrices, liveSignals]);

  useEffect(() => {
    async function refreshDashboardSurfaces() {
      if (!HAS_BACKEND_ENDPOINT) return;

      try {
        const data = await fetchBackendJson<TerminalSnapshot>("/api/terminal");
        setTerminalData(data);
        setMt5Diagnostics(data.mt5);
        setRiskSettings({ ...defaultRiskSettings, ...data.risk_settings });
      } catch {
        setTerminalData((current) => current);
      }

      try {
        const data = await fetchBackendJson<ChallengeStatus>("/api/challenge/status");
        setChallengeStatus(data);
      } catch {
        setChallengeStatus((current) => current);
      }

      try {
        const data = await fetchBackendJson<{ rows: LeaderboardRow[] }>("/api/leaderboard");
        if (Array.isArray(data.rows)) setLeaderboardData(data.rows);
      } catch {
        setLeaderboardData((current) => current);
      }

      try {
        const data = await fetchBackendJson<IbStatus>("/api/ib/status");
        setIbStatus(data);
      } catch {
        setIbStatus((current) => current);
      }

      try {
        const data = await fetchBackendJson<{ diagnostics: Mt5Diagnostics }>("/api/mt5/diagnostics");
        setMt5Diagnostics(data.diagnostics);
      } catch {
        setMt5Diagnostics((current) => current);
      }

      try {
        const data = await fetchBackendJson<DashboardSummary>("/api/dashboard/summary");
        setDashboardSummary(data);
      } catch {
        setDashboardSummary((current) => current);
      }
    }

    refreshDashboardSurfaces();
    const timer = window.setInterval(refreshDashboardSurfaces, 7000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    async function fetchSignals() {
      if (!HAS_BACKEND_ENDPOINT) return;

      try {
        const response = await fetch(apiUrl("/api/signals"));
        if (!response.ok) throw new Error("signals unavailable");
        const data = await response.json();
        const items = Array.isArray(data.items) ? data.items : [];
        setLiveSignals((current) =>
          current.map((signal) => {
            const payload = items.find((item: Record<string, unknown>) => 
              item.id === signal.id || 
              (item.symbol === signal.symbol && item.strategy === signal.strategy)
            );
            return payload ? mergeSignalUpdate(signal, payload) : signal;
          })
        );
        setFeedState({ status: "connected", label: "Backend sync", latency: 42, feed: "FastAPI polling" });
      } catch {
        setFeedState((current) => (current.status === "connected" ? current : { ...current, status: "fallback", label: "Fallback data" }));
      }
    }

    async function fetchJournal() {
      if (!HAS_BACKEND_ENDPOINT) return;

      try {
        const response = await fetch(apiUrl("/api/journal"));
        if (!response.ok) throw new Error("journal unavailable");
        const data = await response.json();
        if (Array.isArray(data.items)) {
          setJournalData(data.items);
        }
      } catch {
        setJournalData((current) => (current.length ? current : journalEntries));
      }
    }

    async function fetchDailyStats() {
      if (!HAS_BACKEND_ENDPOINT) return;

      try {
        const response = await fetch(apiUrl("/api/stats/daily"));
        if (!response.ok) throw new Error("daily stats unavailable");
        const data = await response.json();
        setDailyStats({
          tp_hits: Number(data.tp_hits ?? 0),
          sl_hits: Number(data.sl_hits ?? 0),
          total_points: Number(data.total_points ?? 0),
        });
      } catch {
        setDailyStats((current) => current);
      }
    }

    async function fetchRiskSettings() {
      if (!HAS_BACKEND_ENDPOINT) return;

      try {
        const response = await fetch(apiUrl("/api/risk/settings"));
        if (!response.ok) throw new Error("risk settings unavailable");
        const data = await response.json();
        if (data.settings) {
          setRiskSettings({ ...defaultRiskSettings, ...data.settings });
        }
      } catch {
        setRiskSettings((current) => current);
      }
    }

    fetchSignals();
    fetchJournal();
    fetchDailyStats();
    fetchRiskSettings();

    const timer = window.setInterval(() => {
      fetchSignals();
      fetchJournal();
      fetchDailyStats();
      fetchRiskSettings();
    }, 5000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let disposed = false;

    if (!HAS_WEBSOCKET_ENDPOINT) {
      setFeedState((current) => ({ ...current, status: "fallback", label: "Fallback data" }));
      return () => {
        disposed = true;
      };
    }

    try {
      socket = new WebSocket(wsUrl("/ws/live"));
      socket.onopen = () => {
        if (!disposed) {
          setFeedState({ status: "connected", label: "Websocket live", latency: 18, feed: "FastAPI stream" });
        }
      };
      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as Record<string, unknown>;
          if (typeof payload.latency === "number") {
            setFeedState({ status: "connected", label: "Websocket live", latency: payload.latency, feed: "FastAPI stream" });
          }
          if (typeof payload.id === "string") {
            if (payload.action) {
               toast(`Action: ${payload.action} on ${payload.id}` as string, { icon: '⚡' });
            } else if (payload.note) {
               toast(`Update: ${payload.note}` as string, { icon: 'ℹ️' });
            } else if (payload.headline) {
               toast(payload.headline as string, { icon: '🔔' });
            }
            setLiveSignals((current) =>
              current.map((signal) => (signal.id === payload.id ? mergeSignalUpdate(signal, payload) : signal))
            );
          }
        } catch {
          setFeedState((current) => ({ ...current, status: "fallback" }));
        }
      };
      socket.onerror = () => {
        if (!disposed) {
          setFeedState({ status: "fallback", label: "Polling fallback", latency: 0, feed: "HTTP/local data" });
        }
      };
      socket.onclose = () => {
        if (!disposed) {
          setFeedState((current) => (current.status === "connected" ? { ...current, status: "fallback", label: "Socket closed" } : current));
        }
      };
    } catch {
      setFeedState({ status: "fallback", label: "Socket unavailable", latency: 0, feed: "Local data" });
    }

    return () => {
      disposed = true;
      socket?.close();
    };
  }, []);

  async function saveRiskSettings(nextSettings: RiskSettings) {
    setRiskSettings(nextSettings);
    try {
      const response = await fetch(apiUrl("/api/risk/settings"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextSettings),
      });

      if (!response.ok) throw new Error("risk update failed");
      const data = await response.json();
      setRiskSettings({ ...nextSettings, ...(data.settings ?? {}) });
      setRiskStatus("Risk settings tersimpan ke backend.");
    } catch {
      setRiskStatus("Risk settings tersimpan lokal. Backend belum aktif atau tidak merespons.");
    }
  }

  async function triggerOverride(nextMode: ManualMode) {
    setManualMode(nextMode);
    setLoadingKey(nextMode);

    try {
      const response = await fetch(apiUrl("/api/manual-override"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: activeSignal.symbol,
          override: nextMode,
          aggression,
          risk_cap: Number(riskSettings.risk_per_trade_pct.toFixed(2)),
        }),
      });

      if (!response.ok) throw new Error("override failed");
      setControlStatus(`${nextMode} dikirim ke backend untuk ${activeSignal.symbol}.`);
    } catch {
      setControlStatus(`${nextMode} tersimpan lokal untuk ${activeSignal.symbol}. Jalankan FastAPI agar sinkron realtime.`);
    } finally {
      setLoadingKey(null);
    }
  }

  async function triggerNotification(channel: "discord" | "telegram") {
    setLoadingKey(channel);
    try {
      const response = await fetch(apiUrl(`/api/notify/${channel}-test`), { method: "POST" });
      if (!response.ok) throw new Error("notification failed");
      setNotificationStatus(`${channel} test notification terkirim dari backend.`);
    } catch {
      setNotificationStatus(`${channel} test disimpan lokal. Backend belum aktif atau webhook belum siap.`);
    } finally {
      setLoadingKey(null);
    }
  }

  function renderConnectMt5Page() {
    const diagnostics = activeDiagnostics;
    const checks = ibStatus?.checks ?? [
      { label: "MT5 login env", ok: Boolean(diagnostics?.credentials.login_configured), detail: diagnostics?.credentials.login_masked || "Waiting for backend" },
      { label: "Broker server env", ok: Boolean(diagnostics?.credentials.server_configured), detail: diagnostics?.credentials.server || "Waiting for backend" },
      { label: "Terminal session", ok: Boolean(diagnostics?.terminal_connected), detail: diagnostics?.terminal_connected ? "Terminal connected" : "Terminal offline" },
      { label: "Account match", ok: Boolean(diagnostics?.account_match), detail: diagnostics?.account_match ? "Account aligned" : "Awaiting account match" },
    ];
    const bridgeLive = Boolean(diagnostics?.terminal_connected);

    return (
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[1fr,420px]">
        <div className="grid min-h-0 gap-4">
          <div className="grid gap-4 md:grid-cols-4">
            <OldMetricCard label="Terminal" value={bridgeLive ? "Connected" : "Offline"} detail={diagnostics?.last_error?.message || "Diagnostics endpoint pending"} tone={bridgeLive ? "text-emerald-300" : "text-amber-200"} />
            <OldMetricCard label="Env login" value={diagnostics?.credentials.login_configured ? "Present" : "Missing"} detail={diagnostics?.credentials.login_masked || "MT5_LOGIN"} />
            <OldMetricCard label="Server" value={diagnostics?.credentials.server_configured ? "Present" : "Missing"} detail={diagnostics?.credentials.server || "MT5_SERVER"} />
            <OldMetricCard label="Account" value={diagnostics?.account.login ? String(diagnostics.account.login) : "Waiting"} detail={diagnostics?.account.server || "No active account"} tone={diagnostics?.account_match ? "text-emerald-300" : "text-slate-200"} />
          </div>

          <Panel title="Connect MT5 diagnostics" subtitle="Status koneksi membaca .env lokal dan terminal MT5 tanpa menyimpan credential dari UI." className="min-h-0 overflow-hidden">
            <div className="grid h-full min-h-0 gap-4 lg:grid-cols-2">
              <div className="space-y-3 overflow-y-auto pr-1">
                {checks.map((check) => (
                  <div key={check.label} className="rounded-lg border border-white/10 bg-black/20 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-semibold text-white">{check.label}</span>
                      <StatusPill className={check.ok ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300" : "border-amber-400/30 bg-amber-400/10 text-amber-300"}>
                        {check.ok ? "OK" : "Check"}
                      </StatusPill>
                    </div>
                    <p className="mt-2 text-sm leading-6 text-slate-400">{check.detail}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                <h3 className="text-sm font-semibold text-white">Symbol availability</h3>
                <div className="mt-4 space-y-3">
                  {(diagnostics?.symbols?.length ? diagnostics.symbols : [
                    { symbol: "XAUUSD", resolved: null, available: false },
                    { symbol: "BTCUSD", resolved: null, available: false },
                    { symbol: "NAS100", resolved: null, available: false },
                  ]).map((symbol) => (
                    <div key={symbol.symbol} className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
                      <div>
                        <div className="font-semibold text-white">{symbol.symbol}</div>
                        <div className="text-xs text-slate-500">{symbol.resolved || "Not resolved"}</div>
                      </div>
                      <StatusPill className={symbol.available ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300" : "border-white/10 bg-white/5 text-slate-400"}>
                        {symbol.available ? "Available" : "Offline"}
                      </StatusPill>
                    </div>
                  ))}
                </div>
                <div className="mt-4 rounded-lg border border-cyan-300/20 bg-cyan-300/10 p-3 text-sm leading-6 text-cyan-50">
                  {ibStatus?.required_next_step ?? "Backend diagnostics akan muncul saat FastAPI aktif."}
                </div>
              </div>
            </div>
          </Panel>
        </div>

        <div className="grid min-h-0 gap-4">
          <Panel title="Account mirror" subtitle="Read-only snapshot dari MT5 bridge.">
            <div className="grid gap-3">
              <OldMetricCard label="Name" value={diagnostics?.account.name || "Unavailable"} detail={diagnostics?.account.company || "No account data"} />
              <OldMetricCard label="Balance" value={formatMoney(diagnostics?.account.balance ?? terminalAccount.balance, diagnostics?.account.currency || terminalAccount.currency || "USD")} detail="Account balance" tone="text-cyan-200" />
              <OldMetricCard label="Equity" value={formatMoney(diagnostics?.account.equity ?? terminalAccount.equity, diagnostics?.account.currency || terminalAccount.currency || "USD")} detail="Floating equity" tone="text-emerald-200" />
            </div>
          </Panel>

          <Panel title="Bridge policy" subtitle="Credential tetap di environment lokal.">
            <div className="space-y-3 text-sm text-slate-300">
              {[
                ["Credential source", ".env: MT5_LOGIN, MT5_PASSWORD, MT5_SERVER"],
                ["UI storage", "Disabled for this phase"],
                ["Execution link", terminalData?.autopilot.enabled ? "Autopilot enabled" : "Manual arm / standby"],
                ["Fallback mode", bridgeLive ? "Live values active" : "Dashboard uses safe fallback"],
              ].map(([label, detail]) => (
                <div key={label} className="rounded-lg border border-white/10 bg-black/20 p-3">
                  <div className="font-semibold text-white">{label}</div>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{detail}</p>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    );
  }

  function renderTerminalPage() {
    const currency = terminalAccount.currency || "USD";
    const floatingPnl = terminalPositions.reduce((total, position) => total + position.pnl, 0);
    const bridgeLive = Boolean(activeDiagnostics?.terminal_connected);

    return (
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[1fr,420px]">
        <div className="grid min-h-0 gap-4">
          <div className="grid gap-4 md:grid-cols-4">
            <OldMetricCard label="Balance" value={formatMoney(terminalAccount.balance, currency)} detail={bridgeLive ? "Read from MT5 account" : "Fallback challenge balance"} />
            <OldMetricCard label="Equity" value={formatMoney(terminalAccount.equity, currency)} detail={bridgeLive ? "MT5 bridge live" : "MT5 offline fallback"} tone="text-cyan-200" />
            <OldMetricCard label="Floating PnL" value={`${floatingPnl >= 0 ? "+" : ""}${formatMoney(floatingPnl, currency, 2)}`} detail={`${terminalPositions.length} open positions`} tone={floatingPnl >= 0 ? "text-emerald-300" : "text-rose-300"} />
            <OldMetricCard label="Bridge" value={bridgeLive ? "Live" : "Offline"} detail={activeDiagnostics?.last_error?.message || feedState.feed} tone={bridgeLive ? "text-emerald-300" : "text-amber-200"} />
          </div>

          <Panel title="MT5 bridge terminal" subtitle="Equity, balance, posisi terbuka, dan state eksekusi dalam satu hub." className="min-h-0 overflow-hidden">
            <div className="h-full min-h-0 overflow-auto rounded-lg border border-white/10 bg-black/20">
              <div className="grid grid-cols-[110px,100px,70px,90px,100px,100px,100px,90px] gap-3 border-b border-white/10 bg-[#0f1724] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                <div>Ticket</div>
                <div>Symbol</div>
                <div>Side</div>
                <div>Lot</div>
                <div>Entry</div>
                <div>SL</div>
                <div>TP</div>
                <div>PnL</div>
              </div>
              {terminalPositions.map((position) => (
                <div key={position.ticket} className="grid grid-cols-[110px,100px,70px,90px,100px,100px,100px,90px] gap-3 border-b border-white/8 px-4 py-4 text-sm text-slate-300">
                  <div className="font-mono text-xs text-slate-500">{position.ticket}</div>
                  <div className="font-semibold text-white">{position.symbol}</div>
                  <div><StatusPill className={getBiasClasses(position.side)}>{position.side}</StatusPill></div>
                  <div>{position.lot.toFixed(2)}</div>
                  <div>{position.entry}</div>
                  <div className="text-rose-200">{position.sl}</div>
                  <div className="text-emerald-200">{position.tp}</div>
                  <div className={position.pnl >= 0 ? "font-semibold text-emerald-300" : "font-semibold text-rose-300"}>
                    {position.pnl >= 0 ? "+" : ""}${position.pnl.toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <div className="grid min-h-0 gap-4">
          <Panel title="Execution modes" subtitle="Manual signal dan auto mode sesuai PRD.">
            <div className="space-y-3">
              {[
                ["Manual Mode", "Notifikasi sinyal dengan tombol klik-untuk-eksekusi.", mode === "Discretionary assist" ? "Active" : "Standby"],
                ["Auto Mode", "Eksekusi instan mengikuti parameter risiko user.", mode === "Semi-autonomous" ? "Active" : "Standby"],
                ["Hard Stop", "Menutup posisi dan menonaktifkan execution saat daily loss tercapai.", riskSettings.daily_loss_guard_enabled ? "Armed" : "Off"],
              ].map(([title, detail, status]) => (
                <div key={title} className="rounded-lg border border-white/10 bg-black/20 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold text-white">{title}</span>
                    <StatusPill className={status === "Active" || status === "Armed" ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300" : "border-white/10 bg-white/5 text-slate-400"}>{status}</StatusPill>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-slate-400">{detail}</p>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Exposure heatmap" subtitle="Distribusi risiko posisi.">
            <div className="space-y-4">
              {(terminalPositions || []).map((position) => (
                <Meter key={position.ticket} label={`${position.symbol} exposure`} value={position.exposure} tone={position.pnl >= 0 ? "bg-emerald-300" : "bg-rose-300"} />
              ))}
            </div>
          </Panel>
        </div>
      </div>
    );
  }

  function renderOverviewPage() {
    const isAdmin = profile?.status === 'vip' || profile?.status === 'admin';
    const userOpenPositions = isAdmin ? (terminalPositions || []) : (userBrokerAccount?.open_positions || []);
    const floatingPnl = userOpenPositions.reduce((total: number, pos: any) => total + (Number(pos.pnl) || 0), 0);
    const passedRules = activeChallengeRules.filter((rule) => !rule.breached && rule.progress < 100).length;

    const currentEquity = isAdmin ? terminalAccount.equity : (userBrokerAccount?.equity ?? activeChallenge.equity);
    const hasSufficientEquity = isAdmin || currentEquity >= 15;

    return (
      <div className="grid h-full min-h-0 gap-6 xl:grid-cols-[1fr,360px]">
        {/* Main Column */}
        <div className="flex flex-col gap-6">
          {/* Top Metrics */}
          <div className="grid gap-4 md:grid-cols-4">
            <MetricCard 
              label="Equity" 
              value={formatMoney(currentEquity)} 
              detail={isAdmin ? "Live Admin Terminal" : (userBrokerAccount ? "Live MT5 Balance" : `${((activeChallenge.current_profit / activeChallenge.profit_target) * 100).toFixed(1)}% toward target`)}
              trend="up"
              trendValue={userBrokerAccount ? undefined : "+1.2%"}
            />
            <MetricCard 
              label="Floating P&L" 
              value={`${floatingPnl >= 0 ? "+" : ""}$${floatingPnl.toFixed(2)}`} 
              detail={`${userOpenPositions.length} open positions`}
              trend={floatingPnl >= 0 ? "up" : "down"}
              trendValue={floatingPnl >= 0 ? "+$12" : "-$12"}
            />
            <MetricCard 
              label="Rules Safe" 
              value={`${passedRules}/${activeChallengeRules.length}`} 
              detail={activeChallenge.breach ? "Breach detected" : "No breach detected"}
            />
            
            <div className="rounded-xl border border-border-subtle bg-surface-hover/30 p-4 flex flex-col justify-center">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-text-secondary mb-2">Connected MT5</p>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-sm text-text-secondary">Login:</span>
                <span className="font-mono font-bold text-brand-cyan">{userBrokerAccount?.mt5_login || 'Not Connected'}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-text-secondary">Server:</span>
                <span className="font-semibold text-text-primary text-xs">{userBrokerAccount?.server || 'N/A'}</span>
              </div>
            </div>
          </div>

          {/* Active Signals Grid */}
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <h2 className="text-lg font-bold text-text-primary">Live Signals & Execution</h2>
              <div className="flex items-center gap-1 rounded-lg bg-black/40 p-1 border border-white/5">
                {(["scalping", "intraday", "swing"] as const).map((strat) => (
                  <button
                    key={strat}
                    onClick={() => handleStrategyChange(strat)}
                    className={`px-3 py-1 text-xs font-semibold rounded-md capitalize transition-all ${
                      selectedStrategy === strat
                        ? "bg-brand-cyan text-slate-950 shadow-[0_0_8px_rgba(103,232,249,0.3)]"
                        : "text-text-secondary hover:text-text-primary hover:bg-white/5"
                    }`}
                  >
                    {strat}
                  </button>
                ))}
              </div>
            </div>
            <div className="relative">
              {!hasSufficientEquity && (
                <div className="absolute inset-0 z-10 backdrop-blur-[6px] bg-background/40 flex flex-col items-center justify-center rounded-2xl border border-white/10">
                  <div className="bg-rose-500/10 p-4 rounded-full mb-3 border border-rose-500/20">
                    <Lock className="text-rose-400" size={32} />
                  </div>
                  <h3 className="text-xl font-bold text-white mb-2">Insufficient Balance</h3>
                  <p className="text-sm text-slate-300 text-center max-w-[280px] leading-relaxed">
                    A minimum balance of <span className="font-bold text-rose-400">$15</span> is required to unlock AI Signals & Live Execution.
                  </p>
                  <button className="mt-5 px-6 py-2.5 bg-brand-cyan text-slate-950 font-bold rounded-lg hover:bg-brand-cyan-hover transition-transform hover:scale-105 active:scale-95 shadow-[0_0_15px_rgba(103,232,249,0.3)]">
                    Top Up Balance
                  </button>
                </div>
              )}
              <div className={`grid gap-4 md:grid-cols-2 transition-all duration-500 ${!hasSufficientEquity ? 'opacity-30 select-none pointer-events-none grayscale-[50%]' : ''}`}>
                {liveSignals.filter(s => s.strategy === selectedStrategy).slice(0, 4).map((signal) => {
                  const customLot = symbolSettings[signal.symbol]?.lotSize ?? 0.1;
                  const personalLot = symbolSettings[signal.symbol]?.personalLot ?? 0.02;
                  return (
                    <SignalCard 
                      key={signal.id}
                      symbol={signal.symbol}
                      bias={signal.bias as any}
                      confidence={signal.confidence}
                      risk={signal.risk}
                      entryZone={signal.backendData?.entry_price ? String(signal.backendData.entry_price) : undefined}
                      tp={signal.backendData?.tp ? String(signal.backendData.tp) : undefined}
                      sl={signal.backendData?.sl ? String(signal.backendData.sl) : undefined}
                      trend={signal.trend}
                      isAdmin={profile?.status === 'vip' || profile?.status === 'admin'}
                      onDetails={() => setActiveDetailsSignal(signal)}
                      onSettings={() => setActiveSettingsSignal(signal)}
                      onExecute={async () => {
                        if (profile?.status === 'vip' || profile?.status === 'admin') {
                          try {
                            const response = await fetch(apiUrl("/api/trade/execute"), {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                symbol: signal.symbol,
                                side: signal.bias,
                                amount: customLot,
                                price: signal.backendData?.entry_price ?? null,
                                sl: signal.backendData?.sl ?? null,
                                tp: signal.backendData?.tp ?? null,
                                strategy: signal.strategy
                              })
                            });
                            if (!response.ok) {
                              toast.error("Gagal eksekusi ke MT5! Pastikan terminal terhubung.");
                            } else {
                              toast.success(`Sukses mengeksekusi ${signal.bias} ${signal.symbol} ke MT5! (Size: ${customLot} lots)`);
                            }
                          } catch (err) {
                            toast.error("Gagal menghubungi server backend!");
                          }
                        } else {
                          toast.success(`Silakan Copy sinyal ${signal.symbol} ini secara manual ke MT4/MT5 Anda. (Menggunakan size ${personalLot} lots)`, { duration: 4000 });
                        }
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right Sidebar */}
        <div className="flex flex-col gap-6">
          <StatusPanel 
            feedStatus={feedState.status} 
            mt5Status={mt5Diagnostics?.terminal_connected ?? false} 
            latency={feedState.latency}
            autopilotEnabled={terminalData?.autopilot?.enabled ?? false}
            onToggleAutopilot={async (enabled) => {
              try {
                const response = await fetch(apiUrl("/api/manual-override"), {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    symbol: activeSignal?.symbol || "XAUUSD",
                    override: enabled ? "AI Bias" : "Flat",
                    aggression: 68,
                    risk_cap: riskSettings?.risk_per_trade_pct || 1.0
                  })
                });
                if (response.ok) {
                  setTerminalData((current) => {
                    if (!current) return current;
                    return {
                      ...current,
                      autopilot: {
                        ...current.autopilot,
                        enabled: enabled,
                      },
                    };
                  });
                  toast.success(enabled ? "AI Autopilot Bridge diaktifkan!" : "AI Autopilot Bridge dinonaktifkan.");
                } else {
                  toast.error("Gagal merubah status bridge AI.");
                }
              } catch(e) {
                console.error(e);
                toast.error("Gagal menghubungi server backend.");
              }
            }}
          />
          
          <div className="glass-panel p-5 rounded-xl border border-border-subtle">
            <h2 className="text-sm font-semibold text-text-primary mb-4">Challenge Rules</h2>
            <div className="space-y-4">
              {activeChallengeRules.map((rule) => (
                <div key={rule.label}>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-text-secondary">{rule.label}</span>
                    <span className="text-text-primary">{rule.current}</span>
                  </div>
                  <div className="h-1.5 w-full bg-surface-hover rounded-full overflow-hidden">
                    <div 
                      className={`h-full rounded-full transition-all duration-1000 ${
                        rule.tone === 'emerald' ? 'bg-status-success' : 
                        rule.tone === 'amber' ? 'bg-status-warning' : 
                        rule.tone === 'cyan' ? 'bg-brand-cyan' : 'bg-status-danger'
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, rule.progress))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  function renderSignalsPage() {
    const reasoning = activeSignal.insights?.length ? activeSignal.insights : activeSignal.entryReasoning;

    return (
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[360px,1fr]">
        <Panel 
          title="Signal list" 
          subtitle="Pilih instrumen tanpa scroll halaman panjang." 
          className="min-h-0 overflow-hidden"
          action={
            <div className="flex items-center gap-1 rounded bg-black/40 p-0.5 border border-white/5">
              {(["scalping", "intraday", "swing"] as const).map((strat) => (
                <button
                  key={strat}
                  onClick={() => handleStrategyChange(strat)}
                  className={`px-2 py-0.5 text-[10px] font-semibold rounded capitalize transition-all ${
                    selectedStrategy === strat
                      ? "bg-brand-cyan text-slate-950 shadow-[0_0_6px_rgba(103,232,249,0.3)]"
                      : "text-text-secondary hover:text-text-primary hover:bg-white/5"
                  }`}
                >
                  {strat.substring(0, 3)}
                </button>
              ))}
            </div>
          }
        >
          <div className="h-full space-y-3 overflow-y-auto pr-1">
            {liveSignals.filter(s => s.strategy === selectedStrategy).map((signal) => (
              <button
                key={signal.id}
                type="button"
                onClick={() => setSelectedId(signal.id)}
                className={`w-full rounded-lg border p-4 text-left transition ${
                  selectedId === signal.id ? "border-cyan-300/35 bg-cyan-300/10" : "border-white/10 bg-black/20 hover:bg-white/[0.06]"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-white">{signal.symbol}</div>
                    <div className="mt-1 text-xs text-slate-400">{signal.session}</div>
                  </div>
                  <StatusPill className={getBiasClasses(signal.bias)}>{signal.bias}</StatusPill>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded bg-white/[0.04] p-2">
                    <div className="text-slate-500">Conf</div>
                    <div className="font-semibold text-white">{signal.confidence}%</div>
                  </div>
                  <div className="rounded bg-white/[0.04] p-2">
                    <div className="text-slate-500">Risk</div>
                    <div className="font-semibold text-white">{signal.risk}</div>
                  </div>
                  <div className="rounded bg-white/[0.04] p-2">
                    <div className="text-slate-500">RR</div>
                    <div className="font-semibold text-white">{signal.rrEstimation}</div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </Panel>

        <div className="grid min-h-0 gap-4 xl:grid-rows-[auto,1fr]">
          <div className="grid gap-4 md:grid-cols-3">
            <OldMetricCard label="Entry zone" value={activeLevels?.entryZone ?? activeSignal.entryZone} />
            <OldMetricCard label="Stop loss" value={activeLevels?.sl ?? activeSignal.sl} tone="text-rose-200" />
            <OldMetricCard label="Take profit" value={activeLevels?.tp ?? activeSignal.tp} tone="text-emerald-200" />
          </div>

          <Panel title={`${activeSignal.symbol} setup brief`} subtitle="Analisa dipisah ke panel internal agar layar tetap pendek." className="min-h-0 overflow-hidden">
            <div className="grid h-full min-h-0 gap-4 lg:grid-cols-2">
              <div className="space-y-4 overflow-y-auto pr-1">
                <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                  <h3 className="text-sm font-semibold text-white">Execution reasoning</h3>
                  <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-300">
                    {reasoning.map((item) => (
                      <li key={item} className="flex gap-3">
                        <span className="mt-2 h-1.5 w-1.5 rounded-full bg-cyan-300" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                  <h3 className="text-sm font-semibold text-white">Invalidation</h3>
                  <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-300">
                    {(activeLevels?.analysis.invalidation ?? activeSignal.invalidation).map((item) => (
                      <li key={item} className="flex gap-3">
                        <span className="mt-2 h-1.5 w-1.5 rounded-full bg-rose-300" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="space-y-4 overflow-y-auto pr-1">
                <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                  <h3 className="text-sm font-semibold text-white">Factor stack</h3>
                  <div className="mt-4 space-y-4">
                    <Meter label="Momentum M15" value={activeSignal.m15.momentum} tone="bg-cyan-300" />
                    <Meter label="Trend alignment" value={activeSignal.factors.trendAlignment} tone="bg-emerald-300" />
                    <Meter label="Breakout quality" value={activeSignal.factors.breakoutQuality} tone="bg-fuchsia-300" />
                    <Meter label="Risk pressure" value={riskMeter} tone="bg-amber-300" />
                  </div>
                </div>

                <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                  <h3 className="text-sm font-semibold text-white">Management</h3>
                  <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-300">
                    {activeSignal.management.map((item) => (
                      <li key={item} className="flex gap-3">
                        <span className="mt-2 h-1.5 w-1.5 rounded-full bg-emerald-300" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    );
  }

  function renderChartsPage() {
    return (
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[1fr,360px]">
        <Panel
          title={`${activeSignal.symbol} live chart`}
          subtitle="TradingView embed dipasang sebagai layar kerja utama."
          action={
            <div className="flex rounded-lg border border-white/10 bg-black/20 p-1">
              {(["5", "15"] as ChartInterval[]).map((interval) => (
                <button
                  key={interval}
                  type="button"
                  onClick={() => setChartInterval(interval)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold ${chartInterval === interval ? "bg-cyan-300 text-slate-950" : "text-slate-300 hover:bg-white/10"}`}
                >
                  M{interval}
                </button>
              ))}
            </div>
          }
          className="min-h-0"
        >
          <div className="h-[calc(100vh-250px)] min-h-[420px]">
            <TradingViewWidget symbol={activeSignal.tvSymbol} interval={chartInterval} />
          </div>
        </Panel>

        <div className="grid min-h-0 gap-4">
          <Panel title="M15 context" subtitle="Arah dan lokasi." className="min-h-0 overflow-hidden">
            <ul className="max-h-[240px] space-y-3 overflow-y-auto text-sm leading-6 text-slate-300">
              <li><span className="text-slate-500">Structure:</span> {activeSignal.m15.structure}</li>
              <li><span className="text-slate-500">Supply / demand:</span> {activeSignal.m15.supplyDemand}</li>
              <li><span className="text-slate-500">Liquidity:</span> {activeSignal.m15.liquidity}</li>
              <li><span className="text-slate-500">Volatility:</span> {activeSignal.m15.volatility}</li>
            </ul>
          </Panel>
          <Panel title="M5 trigger" subtitle="Eksekusi dan validasi." className="min-h-0 overflow-hidden">
            <ul className="max-h-[260px] space-y-3 overflow-y-auto text-sm leading-6 text-slate-300">
              <li><span className="text-slate-500">Trigger:</span> {activeSignal.m5.trigger}</li>
              <li><span className="text-slate-500">Candle close:</span> {activeSignal.m5.candleClose}</li>
              <li><span className="text-slate-500">Sweep:</span> {activeSignal.m5.liquiditySweep}</li>
              <li><span className="text-slate-500">Execution:</span> {activeSignal.m5.execution}</li>
            </ul>
          </Panel>
        </div>
      </div>
    );
  }

  function renderAnalyticsPage() {
    return (
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[1fr,420px]">
        <Panel title="Prop firm analytics" subtitle="Kalender PnL, equity curve, dan metrics akun." className="min-h-0 overflow-y-auto">
          <PropFirmDashboard 
            isAdmin={profile?.status === 'vip' || profile?.status === 'admin'}
            userBrokerAccount={userBrokerAccount}
            onNavigateToGateway={() => setPage("IB Gateway")}
          />
        </Panel>

        <div className="grid min-h-0 gap-4">
          <Panel title="Backtest summary" subtitle="Ringkasan performa model." className="min-h-0">
            <div className="grid gap-3 sm:grid-cols-2">
              <OldMetricCard label="Win rate" value={backtestSummary.winRate} />
              <OldMetricCard label="Expectancy" value={backtestSummary.expectancy} tone="text-emerald-200" />
              <OldMetricCard label="Profit factor" value={backtestSummary.profitFactor} />
              <OldMetricCard label="Max drawdown" value={backtestSummary.maxDrawdown} tone="text-rose-200" />
            </div>
            <p className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3 text-sm leading-6 text-slate-300">{backtestSummary.note}</p>
          </Panel>

          <Panel title="Trade replay" subtitle="Step engine dapat dipilih langsung." className="min-h-0 overflow-hidden">
            <div className="space-y-4">
              <input
                type="range"
                min={0}
                max={replayFrames.length - 1}
                value={replayIndex}
                onChange={(event) => setReplayIndex(Number(event.target.value))}
                className="w-full accent-cyan-300"
              />
              <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">{activeReplay.label}</p>
                    <h3 className="mt-1 text-lg font-semibold text-white">{activeReplay.title}</h3>
                  </div>
                  <StatusPill className="border-white/10 bg-white/5 text-slate-300">{activeReplay.timeframe}</StatusPill>
                </div>
                <p className="mt-3 text-sm leading-6 text-slate-300">{activeReplay.detail}</p>
                <div className="mt-3 rounded-lg border border-cyan-300/20 bg-cyan-300/10 p-3 text-sm font-medium text-cyan-100">{activeReplay.action}</div>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    );
  }

  function renderLeaderboardPage() {
    return (
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[1fr,420px]">
        <Panel title="Competitive leaderboard" subtitle="Peringkat berbasis ROI, consistency score, dan kontrol drawdown." className="min-h-0 overflow-hidden">
          <div className="h-full min-h-0 overflow-auto rounded-lg border border-white/10 bg-black/20">
            <div className="grid grid-cols-[70px,minmax(180px,1fr),100px,140px,120px,150px] gap-3 border-b border-white/10 bg-[#0f1724] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
              <div>Rank</div>
              <div>Trader</div>
              <div>ROI</div>
              <div>Consistency</div>
              <div>Drawdown</div>
              <div>Badge</div>
            </div>
            {activeLeaderboardRows.map((row) => (
              <div key={row.rank} className="grid grid-cols-[70px,minmax(180px,1fr),100px,140px,120px,150px] gap-3 border-b border-white/8 px-4 py-4 text-sm text-slate-300">
                <div className="font-mono text-cyan-200">#{row.rank}</div>
                <div className="font-semibold text-white">{row.name}</div>
                <div className="font-semibold text-emerald-300">{row.roi}</div>
                <div>
                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-cyan-300" style={{ width: `${row.consistency}%` }} />
                    </div>
                    <span className="w-8 text-right text-xs">{row.consistency}</span>
                  </div>
                </div>
                <div>{row.drawdown}</div>
                <div><StatusPill className="border-amber-300/25 bg-amber-300/10 text-amber-200">{row.badge}</StatusPill></div>
              </div>
            ))}
          </div>
        </Panel>

        <div className="grid min-h-0 gap-4">
          <Panel title="Badge engine" subtitle="Achievement prop-firm untuk retensi user.">
            <div className="space-y-4">
              {badgeRows.map((badge) => (
                <div key={badge.name} className="rounded-lg border border-white/10 bg-black/20 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold text-white">{badge.name}</div>
                      <p className="mt-1 text-xs leading-5 text-slate-400">{badge.rule}</p>
                    </div>
                    <span className="font-mono text-sm text-cyan-200">{badge.progress}%</span>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-emerald-300" style={{ width: `${badge.progress}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Contest snapshot" subtitle="Monthly trading contest readiness.">
            <div className="grid gap-3 sm:grid-cols-2">
              <OldMetricCard label="Contest pool" value="$5,000" detail="Sponsored prizes placeholder" />
              <OldMetricCard label="Eligible users" value="126" detail="IB verified accounts" tone="text-cyan-200" />
              <OldMetricCard label="Top analyst" value="#1" detail="DFX Alpha Desk" tone="text-emerald-200" />
              <OldMetricCard label="DD cap" value="<5%" detail="Ranking safety rule" tone="text-amber-200" />
            </div>
          </Panel>
        </div>
      </div>
    );
  }

  function renderIBGatewayPage() {
    const steps = ibStatus?.checks?.length
      ? ibStatus.checks.map((check, index) => ({
          title: check.label,
          detail: check.detail,
          status: check.ok ? (index < 2 ? "Ready" : "Active") : "Pending",
        }))
      : ibSteps;

    return (
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[1fr,420px]">
        <Panel title="IB validation gateway" subtitle="Onboarding flow untuk membuka akses engine hanya bagi akun referral DFX." className="min-h-0 overflow-y-auto">
          <div className="grid gap-4 md:grid-cols-2">
            {steps.map((step, index) => (
              <div key={step.title} className="rounded-lg border border-white/10 bg-black/20 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">Step {index + 1}</p>
                    <h3 className="mt-1 font-semibold text-white">{step.title}</h3>
                  </div>
                  <StatusPill className={step.status === "Ready" || step.status === "Active" ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300" : step.status === "Pending" ? "border-amber-400/30 bg-amber-400/10 text-amber-300" : "border-white/10 bg-white/5 text-slate-400"}>{step.status}</StatusPill>
                </div>
                <p className="mt-3 text-sm leading-6 text-slate-400">{step.detail}</p>
              </div>
            ))}
          </div>
        </Panel>

        <div className="grid min-h-0 gap-4">
          <Panel title="Account verification" subtitle="UI gateway, belum mengubah backend validator.">
            <div className="space-y-3">
              <label className="block">
                <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">MT5 account number</span>
                <input className="mt-2 w-full rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-sm text-white outline-none focus:border-cyan-300/50" readOnly value={activeDiagnostics?.account.login ?? activeDiagnostics?.credentials.login_masked ?? ""} />
              </label>
              <label className="block">
                <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Broker server</span>
                <input className="mt-2 w-full rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-sm text-white outline-none focus:border-cyan-300/50" readOnly value={activeDiagnostics?.credentials.server ?? ""} />
              </label>
              <button type="button" className="w-full rounded-lg bg-cyan-300 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-cyan-200">
                {ibStatus?.status === "verified" ? "IB Access Verified" : "Verify IB Access"}
              </button>
              <div className="rounded-lg border border-white/10 bg-black/20 p-3 text-sm leading-6 text-slate-300">
                {ibStatus?.required_next_step ?? "Menunggu backend /api/ib/status."}
              </div>
            </div>
          </Panel>

          <Panel title="Access tiers" subtitle="Monetization sesuai PRD.">
            <div className="space-y-3">
              {[
                ["Free", "Manual signal dan basic portfolio analytics"],
                ["Pro", "Autonomous execution dan advanced risk management"],
                ["Institutional", "Profit sharing untuk akun di atas $50k"],
              ].map(([tier, detail]) => (
                <div key={tier} className="rounded-lg border border-white/10 bg-black/20 p-3">
                  <div className="font-semibold text-white">{tier}</div>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{detail}</p>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    );
  }

  function renderJournalPage() {
    return (
      <Panel
        title="Auto journal trading"
        subtitle="Tabel dibatasi tinggi layar dan scroll hanya di dalam tabel."
        action={
          <div className="flex gap-5 text-right">
            <div>
              <div className="text-[10px] uppercase tracking-[0.16em] text-slate-500">Daily points</div>
              <div className={`text-lg font-bold ${dailyStats.total_points >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                {dailyStats.total_points >= 0 ? "+" : ""}{dailyStats.total_points.toFixed(1)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.16em] text-slate-500">TP / SL</div>
              <div className="text-lg font-bold text-white">{dailyStats.tp_hits} / {dailyStats.sl_hits}</div>
            </div>
          </div>
        }
        className="h-full min-h-0 overflow-hidden"
      >
        <div className="h-full min-h-0 overflow-hidden rounded-lg border border-white/10 bg-black/20">
          <div className="grid grid-cols-[86px,120px,90px,100px,minmax(240px,1fr)] gap-3 border-b border-white/10 bg-[#0f1724] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
            <div>Time</div>
            <div>Pair</div>
            <div>Bias</div>
            <div>Result</div>
            <div>Note</div>
          </div>
          <div className="h-[calc(100vh-245px)] min-h-[360px] overflow-auto">
            {journalData.length > 0 ? (
              journalData.map((entry, index) => (
                <div key={`${entry.time}-${entry.symbol}-${index}`} className="grid grid-cols-[86px,120px,90px,100px,minmax(240px,1fr)] gap-3 border-b border-white/8 px-4 py-4 text-sm text-slate-300">
                  <div className="font-mono text-xs text-slate-500">{entry.time}</div>
                  <div className="font-semibold text-white">{entry.symbol}</div>
                  <div><StatusPill className={getBiasClasses(entry.bias)}>{entry.bias}</StatusPill></div>
                  <div className={entry.resultR.startsWith("+") || entry.resultR.includes("TP") ? "font-semibold text-emerald-300" : "font-semibold text-rose-300"}>{entry.resultR}</div>
                  <div className="leading-6 text-slate-400">{entry.note}</div>
                </div>
              ))
            ) : (
              <div className="grid h-full place-items-center text-sm text-slate-500">Belum ada jurnal di database.</div>
            )}
          </div>
        </div>
      </Panel>
    );
  }

  function renderRiskPage() {
    return (
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[1fr,420px]">
        <Panel title="Manual risk and override" subtitle="Kontrol sizing, guard harian, dan bias manual." className="min-h-0 overflow-y-auto">
          <div className="space-y-5">
            <div>
              <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                <span>Aggression profile</span>
                <span>{aggression}%</span>
              </div>
              <input type="range" min={40} max={95} value={aggression} onChange={(event) => setAggression(Number(event.target.value))} className="w-full accent-cyan-300" />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                <span>Risk per equity</span>
                <span>{riskSettings.risk_per_trade_pct.toFixed(2)}%</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={5}
                step={0.05}
                value={riskSettings.risk_per_trade_pct}
                onChange={(event) => saveRiskSettings({ ...riskSettings, risk_per_trade_pct: Number(event.target.value) })}
                className="w-full accent-fuchsia-300"
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                <span>Max daily loss</span>
                <span>{riskSettings.max_daily_loss_pct.toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={10}
                step={0.1}
                value={riskSettings.max_daily_loss_pct}
                onChange={(event) => saveRiskSettings({ ...riskSettings, max_daily_loss_pct: Number(event.target.value) })}
                className="w-full accent-amber-300"
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                <span>Default / Fixed Lot Size</span>
                <span>{riskSettings.lot_size ? riskSettings.lot_size.toFixed(2) : "0.01"} Lot</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0.01}
                  max={100}
                  step={0.01}
                  value={riskSettings.lot_size || 0.01}
                  onChange={(event) => {
                    const val = Number(event.target.value);
                    setRiskSettings({ ...riskSettings, lot_size: val });
                  }}
                  className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-slate-200 focus:border-cyan-300/30 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => saveRiskSettings(riskSettings)}
                  className="rounded-lg border border-cyan-300/35 bg-cyan-300/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-cyan-200 hover:bg-cyan-300/20 whitespace-nowrap transition-all duration-200 active:scale-95"
                >
                  Save Lot
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ["risk_sizing_enabled", "Risk sizing"],
                ["daily_loss_guard_enabled", "Daily guard"],
                ["smart_wait_enabled", "Smart WAIT"],
              ].map(([key, label]) => {
                const settingKey = key as keyof RiskSettings;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => saveRiskSettings({ ...riskSettings, [settingKey]: !riskSettings[settingKey] })}
                    className={`rounded-lg border px-3 py-3 text-xs font-semibold uppercase tracking-[0.12em] ${
                      riskSettings[settingKey] ? "border-cyan-300/35 bg-cyan-300/10 text-cyan-200" : "border-white/10 bg-white/5 text-slate-400"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3">
              {(["AI Bias", "Force Buy", "Force Sell", "Flat"] as ManualMode[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => triggerOverride(item)}
                  className={`rounded-lg border px-3 py-3 text-sm font-semibold transition ${
                    manualMode === item ? "border-cyan-300/35 bg-cyan-300/10 text-cyan-200" : "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                  }`}
                >
                  {loadingKey === item ? "Processing..." : item}
                </button>
              ))}
            </div>

            <div className="rounded-lg border border-cyan-300/20 bg-cyan-300/10 p-4 text-sm leading-6 text-cyan-50">{riskStatus}</div>
            <div className="rounded-lg border border-white/10 bg-black/20 p-4 text-sm leading-6 text-slate-300">{controlStatus}</div>
          </div>
        </Panel>

        <div className="grid min-h-0 gap-4">
          <Panel title="Notification bridge" subtitle="Discord dan Telegram test ping.">
            <div className="space-y-3">
              {notificationChannels.map((channel) => {
                const key = channel.name.toLowerCase() as "discord" | "telegram";
                return (
                  <div key={channel.name} className="rounded-lg border border-white/10 bg-black/20 p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="font-semibold text-white">{channel.name}</div>
                        <div className="mt-1 text-xs leading-5 text-slate-400">{channel.description}</div>
                        <div className="mt-2 text-[10px] uppercase tracking-[0.16em] text-cyan-300/75">{channel.route}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => triggerNotification(key)}
                        className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-white/10"
                      >
                        {loadingKey === key ? "Sending" : "Ping"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-slate-300">{notificationStatus}</div>
          </Panel>

          <Panel title="Confidence policy" subtitle="Rangka kontrol probabilitas.">
            <div className="space-y-3 text-sm text-slate-300">
              {[
                ["90-100", "Strong setup", "Entry penuh sesuai risk plan."],
                ["75-89", "Good setup", "Entry normal dengan manajemen standar."],
                ["60-74", "Aggressive setup", "Risk lebih kecil dan monitoring rapat."],
                ["40-59", "Weak setup", "Small risk atau wait sesuai session."],
              ].map(([range, label, detail]) => (
                <div key={range} className="rounded-lg border border-white/10 bg-black/20 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold text-white">{label}</span>
                    <span className="font-mono text-xs text-slate-400">{range}</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{detail}</p>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    );
  }

  function renderSecurityPage() {
    const diagnostics = activeDiagnostics;
    const controls = [
      { label: "Credential storage", value: "Env only", detail: "UI tidak menyimpan login, password, atau server MT5." },
      { label: "Manual override", value: manualMode, detail: controlStatus },
      { label: "Risk guard", value: riskSettings.daily_loss_guard_enabled ? "Armed" : "Off", detail: `${riskSettings.max_daily_loss_pct.toFixed(1)}% daily cap` },
      { label: "API health", value: dashboardSummary?.health.api ?? "Local", detail: dashboardSummary ? `${dashboardSummary.health.websocket_connections} websocket clients` : "Backend summary pending" },
    ];

    return (
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[1fr,420px]">
        <Panel title="Settings and security" subtitle="Kontrol akses, kebijakan credential, dan audit koneksi." className="min-h-0 overflow-y-auto">
          <div className="grid gap-4 md:grid-cols-2">
            {controls.map((item) => (
              <div key={item.label} className="rounded-lg border border-white/10 bg-black/20 p-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">{item.label}</p>
                <div className="mt-2 text-xl font-semibold text-white">{item.value}</div>
                <p className="mt-2 text-sm leading-6 text-slate-400">{item.detail}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-4">
            <h3 className="text-sm font-semibold text-white">Environment validation</h3>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {[
                ["MT5_LOGIN", diagnostics?.credentials.login_configured],
                ["MT5_PASSWORD", diagnostics?.credentials.password_configured],
                ["MT5_SERVER", diagnostics?.credentials.server_configured],
              ].map(([label, ok]) => (
                <div key={String(label)} className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-xs text-slate-300">{label}</span>
                    <StatusPill className={ok ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300" : "border-amber-400/30 bg-amber-400/10 text-amber-300"}>
                      {ok ? "Set" : "Missing"}
                    </StatusPill>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Ganti Password Section */}
          <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-4">
            <h3 className="text-sm font-semibold text-white mb-4">Ganti Password</h3>
            <form onSubmit={async (e) => {
              e.preventDefault();
              const newPwd = (e.currentTarget.elements.namedItem('securityNewPassword') as HTMLInputElement).value;
              const confirmPwd = (e.currentTarget.elements.namedItem('securityConfirmPassword') as HTMLInputElement).value;
              if (newPwd.length < 6) {
                toast.error("Password harus minimal 6 karakter.");
                return;
              }
              if (newPwd !== confirmPwd) {
                toast.error("Password baru dan konfirmasi tidak cocok.");
                return;
              }
              toast.loading("Memperbarui password...", { id: "sec_pwd_loading" });
              try {
                const { error } = await supabase.auth.updateUser({ password: newPwd });
                if (error) throw error;
                toast.success("Password berhasil diperbarui!", { id: "sec_pwd_loading" });
                e.currentTarget.reset();
              } catch (err: any) {
                toast.error(err.message || "Gagal memperbarui password", { id: "sec_pwd_loading" });
              }
            }} className="space-y-4 max-w-md">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Password Baru</label>
                  <input 
                    name="securityNewPassword"
                    type="password" 
                    required
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-cyan transition-colors"
                    placeholder="••••••••"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Konfirmasi Password Baru</label>
                  <input 
                    name="securityConfirmPassword"
                    type="password" 
                    required
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-cyan transition-colors"
                    placeholder="••••••••"
                  />
                </div>
              </div>
              <button 
                type="submit" 
                className="px-4 py-2 bg-brand-cyan hover:bg-cyan-300 text-slate-950 font-bold rounded-lg text-sm transition-all active:scale-95"
              >
                Perbarui Password
              </button>
            </form>
          </div>
        </Panel>

        <div className="grid min-h-0 gap-4">
          <Panel title="Session policy" subtitle="Read-only controls for this build.">
            <div className="space-y-3">
              {[
                ["Two-factor auth", "Planned for auth phase", "Pending"],
                ["Credential vault", "Deferred; env source remains canonical", "Locked"],
                ["Audit trail", "Trade and override events stay in backend flow", "Active"],
                ["Provider isolation", "Signal logic remains untouched", "Protected"],
              ].map(([title, detail, status]) => (
                <div key={title} className="rounded-lg border border-white/10 bg-black/20 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold text-white">{title}</span>
                    <StatusPill className="border-white/10 bg-white/5 text-slate-300">{status}</StatusPill>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{detail}</p>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Backend alignment" subtitle="Surface baru yang sudah disiapkan.">
            <div className="space-y-3 text-xs leading-5 text-slate-400">
              {["/api/dashboard/summary", "/api/terminal", "/api/mt5/diagnostics", "/api/challenge/status", "/api/leaderboard", "/api/ib/status", "/api/admin/overview"].map((endpoint) => (
                <div key={endpoint} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 font-mono text-slate-300">{endpoint}</div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    );
  }

    function renderAdminPage() {
    return <AdminPanel currentUser={user} />;
  }

  function renderCurrentPage() {
    if (page === "Connect MT5") return renderConnectMt5Page();
    if (page === "Terminal") return renderTerminalPage();
    if (page === "Signals") return renderSignalsPage();
    if (page === "Charts") return renderChartsPage();
    if (page === "Portfolio") return renderAnalyticsPage();
    if (page === "Leaderboard") return renderLeaderboardPage();
    if (page === "IB Gateway") return renderIBGatewayPage();
    if (page === "Journal") return renderJournalPage();
    if (page === "Risk") return renderRiskPage();
    if (page === "Security") return renderSecurityPage();
    if (page === "Admin") return renderAdminPage();
    return renderOverviewPage();
  }

  
  if (view === "landing") {
    return <LandingPage onEnter={(u) => { setUser(u); setView("dashboard"); }} />;
  }

  if (view === "dashboard") {
    if (loadingProfile) {
      return <div className="min-h-screen bg-[#070b12] flex items-center justify-center text-brand-cyan">Loading Profile...</div>;
    }
    
    const isRegularMember = profile && profile.status !== 'vip' && profile.status !== 'admin';
    const needsInvestorPassword = isRegularMember && !userBrokerAccount?.investor_password;

    if (profile && (profile.status === 'pending_broker' || profile.status === 'pending_verification' || needsInvestorPassword)) {
      return (
        <MainLayout activePage="IB Gateway" onPageChange={() => {}} feedStatus="offline" mt5Status={false} time={clockLabel} isAdmin={profile?.status === 'vip' || profile?.status === 'admin'}>
           <VerificationLock 
              user={user} 
              profile={profile} 
              brokerAccount={userBrokerAccount}
              needsInvestorPassword={needsInvestorPassword}
              onStatusChange={(s) => setProfile({...profile, status: s})} 
            />
        </MainLayout>
      );
    }
  }

  const isMt5Connected = mt5Diagnostics?.terminal_connected ?? false;

  return (
    <>
    <Toaster position="top-right" toastOptions={{ style: { background: "#1C1F26", color: "#fff", border: "1px solid #2B303B" } }} />
    <MainLayout
      activePage={page}
      onPageChange={(p) => setPage(p as any)}
      feedStatus={feedState.status}
      mt5Status={isMt5Connected}
      time={clockLabel}
      isAdmin={profile?.status === 'vip' || profile?.status === 'admin'}
      profile={profile}
      onOpenProfile={() => setShowProfileModal(true)}
    >
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-text-primary tracking-tight">{page === "Overview" ? "Challenge Cockpit" : page}</h1>
        <p className="mt-1 text-sm text-text-secondary">{pageDescriptions[page]}</p>
      </div>
      <div className="min-h-[calc(100vh-12rem)]">
        {renderCurrentPage()}
      </div>
    </MainLayout>

    {showProfileModal && (
      <ProfileModal 
        user={user}
        profile={profile}
        brokerAccount={userBrokerAccount}
        onClose={() => setShowProfileModal(false)}
        onProfileUpdate={() => {
          // Refetch profile
          const fetchProfile = async () => {
            const { data } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
            if (data) setProfile(data);
          };
          fetchProfile();
        }}
      />
    )}

    {activeDetailsSignal && (
      <SignalDetailsModal 
        signal={activeDetailsSignal}
        isAdmin={profile?.status === 'vip' || profile?.status === 'admin'}
        onClose={() => setActiveDetailsSignal(null)}
        onExecute={async () => {
          const signal = activeDetailsSignal;
          const customLot = symbolSettings[signal.symbol]?.lotSize ?? 0.1;
          try {
            const response = await fetch(apiUrl("/api/trade/execute"), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                symbol: signal.symbol,
                side: signal.bias,
                amount: customLot,
                price: signal.backendData?.entry_price ?? null,
                sl: signal.backendData?.sl ?? null,
                tp: signal.backendData?.tp ?? null
              })
            });
            if (!response.ok) {
              toast.error("Gagal eksekusi ke MT5! Pastikan terminal terhubung.");
            } else {
              toast.success(`Sukses mengeksekusi ${signal.bias} ${signal.symbol} ke MT5! (Size: ${customLot} lots)`);
            }
          } catch (err) {
            toast.error("Gagal menghubungi server backend!");
          }
        }}
      />
    )}

    {activeSettingsSignal && (
      <SignalSettingsModal 
        signal={activeSettingsSignal}
        isAdmin={profile?.status === 'vip' || profile?.status === 'admin'}
        currentSettings={symbolSettings[activeSettingsSignal.symbol] || {}}
        onSave={(newSettings) => saveSymbolSettings(activeSettingsSignal.symbol, newSettings)}
        onClose={() => setActiveSettingsSignal(null)}
      />
    )}

    {showResetPasswordModal && (
      <div className="fixed inset-0 z-[110] flex items-center justify-center bg-background/85 backdrop-blur-md p-4">
        <div className="w-full max-w-md bg-[#0f1117]/95 border border-white/10 rounded-3xl p-8 shadow-2xl relative">
          <div className="text-center mb-8">
            <div className="inline-flex h-16 w-16 place-items-center rounded-2xl bg-brand-cyan text-2xl font-black text-slate-950 shadow-[0_0_30px_rgba(34,211,238,0.4)] mb-6">D</div>
            <h2 className="text-2xl font-bold text-white mb-2">Set Password Baru</h2>
            <p className="text-sm text-slate-400">
              Silakan masukkan password baru Anda untuk mengamankan akun.
            </p>
          </div>

          <form onSubmit={async (e) => {
            e.preventDefault();
            if (newPassword.length < 6) {
              toast.error("Password harus minimal 6 karakter.");
              return;
            }
            if (newPassword !== confirmNewPassword) {
              toast.error("Password baru dan konfirmasi tidak cocok.");
              return;
            }
            setResettingPassword(true);
            try {
              const { error } = await supabase.auth.updateUser({ password: newPassword });
              if (error) throw error;
              toast.success("Password berhasil diperbarui!");
              setShowResetPasswordModal(false);
              setNewPassword('');
              setConfirmNewPassword('');
              // Clean recovery URL query parameters
              window.history.replaceState(null, '', window.location.pathname);
            } catch (err: any) {
              toast.error(err.message || "Gagal memperbarui password");
            } finally {
              setResettingPassword(false);
            }
          }} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Password Baru</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                <input 
                  type="password" 
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-sm text-white focus:outline-none focus:border-brand-cyan transition-colors"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Konfirmasi Password Baru</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                <input 
                  type="password" 
                  required
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-sm text-white focus:outline-none focus:border-brand-cyan transition-colors"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <button 
              type="submit" 
              disabled={resettingPassword}
              className="w-full mt-6 bg-brand-cyan hover:bg-cyan-300 text-slate-950 font-bold py-3.5 rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {resettingPassword ? 'Menyimpan...' : 'Simpan Password Baru'}
              {!resettingPassword && <ArrowRight size={18} />}
            </button>
          </form>
        </div>
      </div>
    )}
    </>
  );
}
