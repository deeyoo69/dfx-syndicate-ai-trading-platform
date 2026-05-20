import { Target, TrendingUp, TrendingDown, Clock, AlertTriangle, Play, Settings2 } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

type SignalCardProps = {
  symbol: string;
  bias: 'BUY' | 'SELL' | 'WAIT';
  confidence: number;
  risk: string;
  entryZone?: string;
  tp?: string;
  sl?: string;
  rr?: string;
  trend?: string;
  strategy?: string;
  isAdmin?: boolean;
  onExecute?: () => void;
  onDetails?: () => void;
  onSettings?: () => void;
};

export default function SignalCard({
  symbol,
  bias,
  confidence,
  risk,
  entryZone,
  tp,
  sl,
  rr,
  trend,
  strategy,
  isAdmin,
  onExecute,
  onDetails,
  onSettings
}: SignalCardProps) {
  
  const isBuy = bias === 'BUY';
  const isSell = bias === 'SELL';
  
  const biasColor = isBuy 
    ? 'text-status-success' 
    : isSell ? 'text-status-danger' : 'text-status-warning';
    
  const biasBg = isBuy 
    ? 'bg-status-success/10' 
    : isSell ? 'bg-status-danger/10' : 'bg-status-warning/10';

  return (
    <div className="glass-panel p-5 rounded-xl border border-border-subtle relative overflow-hidden group hover:border-border-subtle/80 transition-colors">
      {/* Header */}
      <div className="flex justify-between items-start mb-4">
        <div className="flex items-center gap-3">
          <div className={twMerge(clsx("w-10 h-10 rounded-lg flex items-center justify-center", biasBg))}>
            {isBuy ? <TrendingUp className={biasColor} size={20} /> : 
             isSell ? <TrendingDown className={biasColor} size={20} /> :
             <Clock className={biasColor} size={20} />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-text-primary text-lg">{symbol}</h3>
              {strategy && (
                <span className={twMerge(clsx(
                  "text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded tracking-wider border",
                  strategy === 'scalping' ? "bg-cyan-500/10 text-brand-cyan border-brand-cyan/20" :
                  strategy === 'swing' ? "bg-amber-500/10 text-status-warning border-status-warning/20" :
                  "bg-purple-500/10 text-purple-400 border-purple-400/20"
                ))}>
                  {strategy}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className={twMerge(clsx("font-semibold", biasColor))}>{bias}</span>
              <span className="text-text-secondary">• {trend || 'Analyzing'}</span>
            </div>
          </div>
        </div>
        <button 
          onClick={onSettings}
          className="text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
        >
          <Settings2 size={18} />
        </button>
      </div>

      {/* Confidence Bar */}
      <div className="mb-4">
        <div className="flex justify-between text-xs mb-1.5">
          <span className="text-text-secondary">AI Confidence</span>
          <span className="text-text-primary font-medium">{confidence}%</span>
        </div>
        <div className="h-1.5 w-full bg-surface-hover rounded-full overflow-hidden">
          <div 
            className={twMerge(clsx("h-full rounded-full transition-all duration-1000", 
              confidence >= 80 ? "bg-status-success" : 
              confidence >= 60 ? "bg-status-warning" : "bg-status-danger"
            ))}
            style={{ width: `${confidence}%` }}
          />
        </div>
      </div>

      {/* Signal Details */}
      <div className="grid grid-cols-2 gap-y-3 gap-x-4 mb-5 text-sm">
        <div>
          <span className="text-xs text-text-secondary block mb-0.5">Risk Level</span>
          <div className="flex items-center gap-1.5 text-text-primary">
            <AlertTriangle size={14} className={risk === 'High' ? 'text-status-danger' : 'text-status-warning'} />
            {risk}
          </div>
        </div>
        <div>
          <span className="text-xs text-text-secondary block mb-0.5">Risk Reward</span>
          <span className="text-text-primary font-mono">{rr || '-'}</span>
        </div>
        <div>
          <span className="text-xs text-text-secondary block mb-0.5">Entry Zone</span>
          <span className="text-text-primary font-mono">{entryZone || '-'}</span>
        </div>
        <div>
          <span className="text-xs text-text-secondary block mb-0.5">Take Profit</span>
          <span className="text-status-success font-mono">{tp || '-'}</span>
        </div>
        <div className="col-span-2">
          <span className="text-xs text-text-secondary block mb-0.5">Stop Loss</span>
          <span className="text-status-danger font-mono">{sl || '-'}</span>
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-3 mt-auto">
        <button 
          onClick={onExecute}
          disabled={bias === 'WAIT'}
          className="flex-1 bg-brand-cyan hover:bg-brand-cyan-hover disabled:bg-surface-hover disabled:text-text-secondary text-[#000] font-bold py-2.5 rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          {isAdmin ? (
            <>
              <Play size={16} fill="currentColor" />
              {bias === 'WAIT' ? 'Waiting' : 'Execute'}
            </>
          ) : (
            <>
              <Target size={16} />
              {bias === 'WAIT' ? 'Waiting' : 'Copy Signal'}
            </>
          )}
        </button>
        <button 
          onClick={onDetails}
          className="px-4 py-2.5 border border-border-subtle hover:bg-surface-hover rounded-lg text-sm font-medium transition-colors cursor-pointer"
        >
          Details
        </button>
      </div>
    </div>
  );
}
