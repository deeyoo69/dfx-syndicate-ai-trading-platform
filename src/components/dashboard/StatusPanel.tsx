import { Activity, Server, Database, Shield, Zap } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

type StatusPanelProps = {
  feedStatus: 'connected' | 'fallback' | 'offline';
  mt5Status: boolean;
  latency?: number;
  autopilotEnabled: boolean;
  onToggleAutopilot: (enabled: boolean) => void;
};

export default function StatusPanel({ feedStatus, mt5Status, latency = 0, autopilotEnabled, onToggleAutopilot }: StatusPanelProps) {
  return (
    <div className="glass-panel p-5 rounded-xl border border-border-subtle">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-sm font-semibold text-text-primary">System Health</h2>
          <p className="text-xs text-text-secondary mt-0.5">Infrastructure & Connectivity</p>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-status-success/10 text-status-success text-xs font-medium">
          <Activity size={12} />
          Operational
        </div>
      </div>

      <div className="space-y-4">
        {/* Autopilot Toggle */}
        <div className="flex items-center justify-between p-3 rounded-lg bg-surface hover:bg-surface-hover transition-colors border border-border-subtle/50">
          <div className="flex items-center gap-3">
            <div className={twMerge(
              clsx(
                "p-2 rounded-lg transition-colors",
                autopilotEnabled ? "bg-brand-cyan/20 text-brand-cyan" : "bg-surface-hover text-text-secondary"
              )
            )}>
              <Zap size={16} fill={autopilotEnabled ? "currentColor" : "none"} />
            </div>
            <div>
              <div className="text-sm font-bold text-text-primary">AI Autopilot Bridge</div>
              <div className="text-xs text-text-secondary">
                {autopilotEnabled ? 'Automatically executing signals' : 'Manual execution only'}
              </div>
            </div>
          </div>
          <button
            onClick={() => onToggleAutopilot(!autopilotEnabled)}
            className={twMerge(
              clsx(
                "relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none",
                autopilotEnabled ? "bg-brand-cyan" : "bg-border-subtle"
              )
            )}
          >
            <span
              className={twMerge(
                clsx(
                  "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
                  autopilotEnabled ? "translate-x-6" : "translate-x-1"
                )
              )}
            />
          </button>
        </div>

        {/* Backend / Data Feed */}
        <div className="flex items-center justify-between p-3 rounded-lg bg-surface hover:bg-surface-hover transition-colors">
          <div className="flex items-center gap-3">
            <div className={twMerge(
              clsx(
                "p-2 rounded-lg",
                feedStatus === 'connected' ? "bg-status-success/10 text-status-success" : 
                feedStatus === 'fallback' ? "bg-status-warning/10 text-status-warning" : "bg-status-danger/10 text-status-danger"
              )
            )}>
              <Database size={16} />
            </div>
            <div>
              <div className="text-sm font-medium text-text-primary">AI Engine Feed</div>
              <div className="text-xs text-text-secondary">
                {feedStatus === 'connected' ? 'WebSocket Live' : feedStatus === 'fallback' ? 'Static Fallback' : 'Disconnected'}
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-sm font-mono text-text-primary">{latency}ms</div>
            <div className="text-[10px] uppercase tracking-wider text-text-secondary">Ping</div>
          </div>
        </div>

        {/* MT5 Bridge */}
        <div className="flex items-center justify-between p-3 rounded-lg bg-surface hover:bg-surface-hover transition-colors">
          <div className="flex items-center gap-3">
            <div className={twMerge(
              clsx(
                "p-2 rounded-lg",
                mt5Status ? "bg-status-success/10 text-status-success" : "bg-status-danger/10 text-status-danger"
              )
            )}>
              <Server size={16} />
            </div>
            <div>
              <div className="text-sm font-medium text-text-primary">MT5 Bridge</div>
              <div className="text-xs text-text-secondary">
                {mt5Status ? 'Terminal Attached' : 'Terminal Offline'}
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className={twMerge(
              clsx(
                "text-xs font-medium px-2 py-0.5 rounded",
                mt5Status ? "bg-status-success/10 text-status-success" : "bg-status-danger/10 text-status-danger"
              )
            )}>
              {mt5Status ? 'Active' : 'Error'}
            </div>
          </div>
        </div>

        {/* Risk Guard */}
        <div className="flex items-center justify-between p-3 rounded-lg bg-surface hover:bg-surface-hover transition-colors">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-status-success/10 text-status-success">
              <Shield size={16} />
            </div>
            <div>
              <div className="text-sm font-medium text-text-primary">Risk Guard</div>
              <div className="text-xs text-text-secondary">Active & Monitoring</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-text-primary">Max 3% / day</div>
          </div>
        </div>
      </div>
    </div>
  );
}
