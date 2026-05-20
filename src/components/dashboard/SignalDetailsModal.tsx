import { X, TrendingUp, TrendingDown, Clock, AlertTriangle, Play, Copy, Award, Shield, Cpu } from 'lucide-react';
import { toast } from 'react-hot-toast';

type SignalDetailsModalProps = {
  signal: any;
  isAdmin: boolean;
  onClose: () => void;
  onExecute?: () => void;
};

export default function SignalDetailsModal({ signal, isAdmin, onClose, onExecute }: SignalDetailsModalProps) {
  const isBuy = signal.bias === 'BUY' || signal.bias === 'YES';
  const isSell = signal.bias === 'SELL' || signal.bias === 'NO';
  
  const biasColor = isBuy 
    ? 'text-status-success' 
    : isSell ? 'text-status-danger' : 'text-status-warning';
    
  const biasBg = isBuy 
    ? 'bg-status-success/10' 
    : isSell ? 'bg-status-danger/10' : 'bg-status-warning/10';

  const biasBorder = isBuy 
    ? 'border-status-success/30' 
    : isSell ? 'border-status-danger/30' : 'border-status-warning/30';

  const entryZone = signal.backendData?.entry_price ? String(signal.backendData.entry_price) : signal.entryZone;
  const tp = signal.backendData?.tp ? String(signal.backendData.tp) : signal.tp;
  const sl = signal.backendData?.sl ? String(signal.backendData.sl) : signal.sl;

  const handleCopy = () => {
    const copyText = `Signal: ${signal.symbol}\nBias: ${signal.bias}\nEntry Zone: ${entryZone}\nTake Profit: ${tp}\nStop Loss: ${sl}`;
    navigator.clipboard.writeText(copyText);
    toast.success('Signal parameters copied to clipboard!', {
      icon: '📋',
      style: {
        background: '#1C1F26',
        color: '#FFF',
        border: '1px solid #30363D'
      }
    });
  };

  const activeReasoning = signal.backendData?.insights?.length 
    ? signal.backendData.insights 
    : (signal.entryReasoning?.length ? signal.entryReasoning : ["Scanning for trade triggers in live orderbook."]);

  const activeInvalidation = signal.backendData?.technical_factors?.confirmation 
    ? [signal.backendData.technical_factors.confirmation]
    : (signal.invalidation?.length ? signal.invalidation : ["Price invalidates the bias upon structure breach."]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md transition-opacity duration-300">
      <div className="glass-panel w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-2xl flex flex-col shadow-2xl border border-border-subtle animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-white/10 bg-[#0F1117]/80">
          <div className="flex items-center gap-3">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center border ${biasBg} ${biasBorder}`}>
              {isBuy ? <TrendingUp className={biasColor} size={22} /> : 
               isSell ? <TrendingDown className={biasColor} size={22} /> :
               <Clock className={biasColor} size={22} />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-text-primary tracking-tight">{signal.symbol}</h2>
                <span className={`inline-flex items-center px-2 py-0.5 text-xs font-semibold rounded-full border ${biasBg} ${biasColor} ${biasBorder}`}>
                  {signal.bias}
                </span>
                {signal.market === 'POLYMARKET' && (
                  <span className="text-[10px] bg-brand-cyan/10 text-brand-cyan px-2 py-0.5 rounded border border-brand-cyan/20 font-bold uppercase tracking-wider">
                    Polymarket
                  </span>
                )}
              </div>
              <p className="text-xs text-text-secondary mt-0.5">
                Session: <span className="font-semibold text-text-primary">{signal.session}</span>
              </p>
            </div>
          </div>
          
          <button 
            onClick={onClose}
            className="text-text-secondary hover:text-text-primary bg-white/5 hover:bg-white/10 p-2 rounded-lg transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {/* Admin vs Member Specific Badges */}
          <div className="flex items-center gap-2 px-4 py-3 rounded-lg border border-white/5 bg-white/[0.02]">
            {isAdmin ? (
              <>
                <Shield className="text-brand-cyan shrink-0" size={16} />
                <div className="text-xs text-slate-300">
                  <span className="font-bold text-brand-cyan">Admin Dashboard Mode</span>: Full execution engine telemetry and instant MT5 routing is active.
                </div>
              </>
            ) : (
              <>
                <Award className="text-emerald-400 shrink-0" size={16} />
                <div className="text-xs text-slate-300">
                  <span className="font-bold text-emerald-300">VIP Member Intelligence</span>: Copy signal details to MT4/MT5. Smart trade advice is customized below.
                </div>
              </>
            )}
          </div>

          {/* AI Confidence & Sizing Grid */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="glass p-4 rounded-xl border border-white/5 bg-black/20 flex flex-col justify-between">
              <div className="flex justify-between items-center text-xs mb-2">
                <span className="text-text-secondary font-medium uppercase tracking-wider">AI Confidence Score</span>
                <span className="text-text-primary font-bold text-sm">{signal.confidence}%</span>
              </div>
              <div className="h-2 w-full bg-surface-hover rounded-full overflow-hidden mb-1">
                <div 
                  className={`h-full rounded-full transition-all duration-1000 ${
                    signal.confidence >= 80 ? "bg-status-success" : 
                    signal.confidence >= 60 ? "bg-status-warning" : "bg-status-danger"
                  }`}
                  style={{ width: `${signal.confidence}%` }}
                />
              </div>
              <p className="text-[10px] text-text-secondary">
                Calculated across multi-timeframe order flow and retail liquidity sweeps.
              </p>
            </div>

            <div className="glass p-4 rounded-xl border border-white/5 bg-black/20 flex items-center justify-between">
              <div>
                <span className="text-text-secondary text-xs uppercase tracking-wider block mb-1">Trade Risk Assessment</span>
                <span className={`text-base font-bold flex items-center gap-1.5 ${
                  signal.risk === 'High' || signal.risk === 'Elevated' ? 'text-status-danger' : 
                  signal.risk === 'Medium' ? 'text-status-warning' : 'text-status-success'
                }`}>
                  <AlertTriangle size={16} />
                  {signal.risk} Risk Profile
                </span>
              </div>
              <div className="text-right">
                <span className="text-text-secondary text-[10px] uppercase tracking-wider block">Est. Reward/Risk</span>
                <span className="text-sm font-semibold text-text-primary">{signal.rrEstimation || '1:2.0'}</span>
              </div>
            </div>
          </div>

          {/* Trigger Targets (Monospace Levels) */}
          <div className="glass p-5 rounded-xl border border-white/5 bg-[#0F1117]/60">
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Target Activation Levels</h3>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div className="p-3 bg-white/[0.02] border border-white/5 rounded-lg">
                <span className="text-[10px] text-text-secondary uppercase tracking-wider block mb-1">Entry Zone</span>
                <span className="font-mono text-sm font-bold text-text-primary">{entryZone || 'Market Price'}</span>
              </div>
              <div className="p-3 bg-status-success/5 border border-status-success/10 rounded-lg">
                <span className="text-[10px] text-status-success uppercase tracking-wider block mb-1">Take Profit</span>
                <span className="font-mono text-sm font-bold text-status-success">{tp || '-'}</span>
              </div>
              <div className="p-3 bg-status-danger/5 border border-status-danger/10 rounded-lg">
                <span className="text-[10px] text-status-danger uppercase tracking-wider block mb-1">Stop Loss</span>
                <span className="font-mono text-sm font-bold text-status-danger">{sl || '-'}</span>
              </div>
            </div>
          </div>

          {/* SMC Telemetry & Technical Context */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <Cpu size={14} className="text-brand-cyan" /> Smart Money SMC Analysis
            </h3>
            
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="p-4 rounded-xl border border-white/5 bg-black/20 text-xs space-y-2">
                <div className="font-bold text-text-primary text-xs border-b border-white/5 pb-1">M15 Timeframe Structure</div>
                <p className="text-slate-300 leading-relaxed">{signal.m15?.structure || 'Market structure is fully intact and aligned with current setup bias.'}</p>
                <div className="text-[10px] text-text-secondary flex justify-between">
                  <span>Supply/Demand: {signal.m15?.supplyDemand || 'Mini demand zone'}</span>
                  <span>Trend: {signal.trend}</span>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-white/5 bg-black/20 text-xs space-y-2">
                <div className="font-bold text-text-primary text-xs border-b border-white/5 pb-1">M5 Live Executions</div>
                <p className="text-slate-300 leading-relaxed">{signal.m5?.trigger || 'Awaiting structural breakout or micro liquidity sweeps.'}</p>
                <div className="text-[10px] text-text-secondary flex justify-between">
                  <span>Sweep Status: {signal.m5?.liquiditySweep || 'Completed'}</span>
                  <span>Close: {signal.m5?.candleClose || 'Bullish close'}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Reasoning & Invalidation */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="p-4 rounded-xl border border-white/5 bg-black/20 text-xs">
              <h4 className="font-semibold text-text-primary mb-2 text-xs flex items-center gap-1.5 uppercase tracking-wider">
                <span className="w-1.5 h-1.5 rounded-full bg-brand-cyan" /> Execution Reasoning
              </h4>
              <ul className="space-y-1.5 text-slate-300 leading-relaxed">
                {activeReasoning.map((item: string, idx: number) => (
                  <li key={idx} className="flex gap-2 items-start">
                    <span className="text-brand-cyan shrink-0 mt-0.5">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-xl border border-white/5 bg-black/20 text-xs">
              <h4 className="font-semibold text-text-primary mb-2 text-xs flex items-center gap-1.5 uppercase tracking-wider">
                <span className="w-1.5 h-1.5 rounded-full bg-status-danger" /> Invalidation Rules
              </h4>
              <ul className="space-y-1.5 text-slate-300 leading-relaxed">
                {activeInvalidation.map((item: string, idx: number) => (
                  <li key={idx} className="flex gap-2 items-start">
                    <span className="text-status-danger shrink-0 mt-0.5">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Educational / Trading Tip */}
          <div className="p-4 rounded-xl border border-brand-cyan/20 bg-brand-cyan/5 text-xs text-brand-cyan leading-relaxed">
            <span className="font-bold">Trade Strategy Hint:</span> {signal.suggestedAction?.[0] || 'Observe immediate reaction inside the Entry Zone. Keep default lot sizes in line with account risk limits.'}
          </div>

        </div>

        {/* Footer Actions */}
        <div className="p-5 border-t border-white/10 bg-[#0F1117]/80 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-3 border border-border-subtle hover:bg-surface-hover rounded-xl text-sm font-semibold transition-colors cursor-pointer text-center text-text-primary"
          >
            Close Details
          </button>
          
          {isAdmin ? (
            <button
              onClick={() => {
                if (onExecute) onExecute();
                onClose();
              }}
              disabled={signal.bias === 'WAIT'}
              className="flex-1 bg-brand-cyan hover:bg-brand-cyan-hover disabled:bg-surface-hover disabled:text-text-secondary text-[#000] font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Play size={16} fill="currentColor" />
              {signal.bias === 'WAIT' ? 'Awaiting AI Trigger' : 'Execute Live MT5'}
            </button>
          ) : (
            <button
              onClick={handleCopy}
              className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Copy size={16} />
              Copy Parameters
            </button>
          )}
        </div>

      </div>
    </div>
  );
}
