import { useState } from 'react';
import { X, Shield, Award, Settings, Bell, Sliders, Check } from 'lucide-react';
import { toast } from 'react-hot-toast';

type SignalSettingsModalProps = {
  signal: any;
  isAdmin: boolean;
  currentSettings: any;
  onSave: (settings: any) => void;
  onClose: () => void;
};

export default function SignalSettingsModal({ signal, isAdmin, currentSettings, onSave, onClose }: SignalSettingsModalProps) {
  // Initialize states with fallback values matching the schema
  const [lotSize, setLotSize] = useState(currentSettings?.lotSize ?? 0.1);
  const [autopilotEnabled, setAutopilotEnabled] = useState(currentSettings?.autopilotEnabled ?? true);
  const [discordAlerts, setDiscordAlerts] = useState(currentSettings?.discordAlerts ?? true);
  const [telegramAlerts, setTelegramAlerts] = useState(currentSettings?.telegramAlerts ?? true);
  const [riskCap, setRiskCap] = useState(currentSettings?.riskCap ?? 1.5);
  
  // Member specific settings
  const [personalLot, setPersonalLot] = useState(currentSettings?.personalLot ?? 0.02);
  const [browserAlerts, setBrowserAlerts] = useState(currentSettings?.browserAlerts ?? true);
  const [soundAlerts, setSoundAlerts] = useState(currentSettings?.soundAlerts ?? true);
  const [minConfidenceFilter, setMinConfidenceFilter] = useState(currentSettings?.minConfidenceFilter ?? 65);

  const handleSave = () => {
    const updatedSettings = isAdmin 
      ? {
          lotSize,
          autopilotEnabled,
          discordAlerts,
          telegramAlerts,
          riskCap
        }
      : {
          personalLot,
          browserAlerts,
          soundAlerts,
          minConfidenceFilter
        };

    onSave(updatedSettings);
    toast.success(`${signal.symbol} parameters updated successfully!`, {
      icon: '⚙️',
      style: {
        background: '#1C1F26',
        color: '#FFF',
        border: '1px solid #30363D'
      }
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md transition-opacity duration-300">
      <div className="glass-panel w-full max-w-lg max-h-[90vh] overflow-hidden rounded-2xl flex flex-col shadow-2xl border border-border-subtle animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-white/10 bg-[#0F1117]/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-brand-cyan/10 border border-brand-cyan/20 text-brand-cyan">
              <Settings size={20} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-text-primary tracking-tight">
                {signal.symbol} <span className="text-brand-cyan capitalize">({signal.strategy || 'Intraday'})</span> Config
              </h2>
              <p className="text-xs text-text-secondary mt-0.5">Customize algorithmic execution settings</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="text-text-secondary hover:text-text-primary bg-white/5 hover:bg-white/10 p-2 rounded-lg transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {/* Role Status Tag */}
          <div className="flex items-center gap-2 px-4 py-3 rounded-lg border border-white/5 bg-white/[0.02]">
            {isAdmin ? (
              <>
                <Shield className="text-brand-cyan shrink-0" size={16} />
                <div className="text-xs text-slate-300">
                  <span className="font-bold text-brand-cyan">Admin Command Center</span>: These settings globally control FastAPI execution limits for {signal.symbol}.
                </div>
              </>
            ) : (
              <>
                <Award className="text-emerald-400 shrink-0" size={16} />
                <div className="text-xs text-slate-300">
                  <span className="font-bold text-emerald-300">Personal Sizing Matrix</span>: These configurations only apply to your local copying operations.
                </div>
              </>
            )}
          </div>

          {isAdmin ? (
            /* ADMIN SETTINGS FORM */
            <div className="space-y-5">
              
              {/* Autopilot toggle */}
              <div className="p-4 rounded-xl border border-white/5 bg-black/25 flex items-center justify-between">
                <div>
                  <span className="text-sm font-semibold text-text-primary block">AI Symbol Autopilot</span>
                  <span className="text-xs text-text-secondary">Allow trade engine to automatically enter BUY/SELL on new AI bias</span>
                </div>
                <button
                  onClick={() => setAutopilotEnabled(!autopilotEnabled)}
                  className={`w-12 h-6 rounded-full p-0.5 transition-colors duration-200 cursor-pointer focus:outline-none ${
                    autopilotEnabled ? 'bg-brand-cyan' : 'bg-surface-hover border border-white/10'
                  }`}
                >
                  <div className={`w-5 h-5 rounded-full bg-[#0F1117] transition-transform duration-200 ${
                    autopilotEnabled ? 'translate-x-6' : 'translate-x-0'
                  }`} />
                </button>
              </div>

              {/* Lot size slider */}
              <div className="p-4 rounded-xl border border-white/5 bg-black/25 space-y-3">
                <div className="flex justify-between items-center text-sm">
                  <span className="font-semibold text-text-primary flex items-center gap-1.5">
                    <Sliders size={14} className="text-brand-cyan" /> Execution Lot Sizing
                  </span>
                  <span className="font-mono font-bold text-brand-cyan">{lotSize.toFixed(2)} lots</span>
                </div>
                <input 
                  type="range" 
                  min={0.01} 
                  max={2.0} 
                  step={0.01}
                  value={lotSize} 
                  onChange={(e) => setLotSize(Number(e.target.value))}
                  className="w-full h-1.5 bg-surface-hover rounded-lg appearance-none cursor-pointer accent-brand-cyan"
                />
                <div className="flex justify-between text-[10px] text-text-secondary font-mono">
                  <span>0.01 Min</span>
                  <span>1.00 Default</span>
                  <span>2.00 Max</span>
                </div>
              </div>

              {/* Risk Sizing Cap */}
              <div className="p-4 rounded-xl border border-white/5 bg-black/25 space-y-3">
                <div className="flex justify-between items-center text-sm">
                  <span className="font-semibold text-text-primary">Max Sizing Risk Cap</span>
                  <span className="font-mono font-bold text-brand-cyan">{riskCap.toFixed(1)}%</span>
                </div>
                <input 
                  type="range" 
                  min={0.1} 
                  max={5.0} 
                  step={0.1}
                  value={riskCap} 
                  onChange={(e) => setRiskCap(Number(e.target.value))}
                  className="w-full h-1.5 bg-surface-hover rounded-lg appearance-none cursor-pointer accent-brand-cyan"
                />
                <div className="flex justify-between text-[10px] text-text-secondary font-mono">
                  <span>0.1% Min</span>
                  <span>2.0% Safe</span>
                  <span>5.0% Max</span>
                </div>
              </div>

              {/* Alert Notification Channels */}
              <div className="p-4 rounded-xl border border-white/5 bg-black/25 space-y-3">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Bell size={14} className="text-brand-cyan" /> Global Alerts Routing
                </span>
                
                <div className="space-y-2 pt-1">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-xs text-slate-300">Telegram Instant Signal Push</span>
                    <input 
                      type="checkbox" 
                      checked={telegramAlerts} 
                      onChange={(e) => setTelegramAlerts(e.target.checked)}
                      className="rounded border-white/10 bg-black/40 text-brand-cyan focus:ring-0 focus:ring-offset-0 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-xs text-slate-300">Discord Rich Webhook Alerts</span>
                    <input 
                      type="checkbox" 
                      checked={discordAlerts} 
                      onChange={(e) => setDiscordAlerts(e.target.checked)}
                      className="rounded border-white/10 bg-black/40 text-brand-cyan focus:ring-0 focus:ring-offset-0 cursor-pointer"
                    />
                  </label>
                </div>
              </div>

            </div>
          ) : (
            /* MEMBER SETTINGS FORM */
            <div className="space-y-5">
              
              {/* Personal lot size limit */}
              <div className="p-4 rounded-xl border border-white/5 bg-black/25 space-y-3">
                <div className="flex justify-between items-center text-sm">
                  <span className="font-semibold text-text-primary flex items-center gap-1.5">
                    <Sliders size={14} className="text-emerald-400" /> Personal Copy Size
                  </span>
                  <span className="font-mono font-bold text-emerald-400">{personalLot.toFixed(2)} lots</span>
                </div>
                <input 
                  type="range" 
                  min={0.01} 
                  max={0.5} 
                  step={0.01}
                  value={personalLot} 
                  onChange={(e) => setPersonalLot(Number(e.target.value))}
                  className="w-full h-1.5 bg-surface-hover rounded-lg appearance-none cursor-pointer accent-emerald-400"
                />
                <div className="flex justify-between text-[10px] text-text-secondary font-mono">
                  <span>0.01 Min</span>
                  <span>0.02 Default</span>
                  <span>0.50 Max</span>
                </div>
                <p className="text-[10px] text-text-secondary">
                  Your MT5 bridge will execute copy trades using this precise size.
                </p>
              </div>

              {/* Confidence safety filter */}
              <div className="p-4 rounded-xl border border-white/5 bg-black/25 space-y-3">
                <div className="flex justify-between items-center text-sm">
                  <span className="font-semibold text-text-primary flex items-center gap-1.5">
                    Confidence Safeguard
                  </span>
                  <span className="font-mono font-bold text-emerald-400">{minConfidenceFilter}%</span>
                </div>
                <input 
                  type="range" 
                  min={50} 
                  max={95} 
                  step={1}
                  value={minConfidenceFilter} 
                  onChange={(e) => setMinConfidenceFilter(Number(e.target.value))}
                  className="w-full h-1.5 bg-surface-hover rounded-lg appearance-none cursor-pointer accent-emerald-400"
                />
                <div className="flex justify-between text-[10px] text-text-secondary font-mono">
                  <span>50% Low Fit</span>
                  <span>75% High conviction</span>
                  <span>95% Strict</span>
                </div>
                <p className="text-[10px] text-text-secondary">
                  Skip trade entries or trigger a warning if the AI confidence rating is below this cap.
                </p>
              </div>

              {/* Personal Local Notifications */}
              <div className="p-4 rounded-xl border border-white/5 bg-black/25 space-y-3">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Bell size={14} className="text-emerald-400" /> Local Client Notifications
                </span>
                
                <div className="space-y-2 pt-1">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-xs text-slate-300">Live Client Push Pop-ups</span>
                    <input 
                      type="checkbox" 
                      checked={browserAlerts} 
                      onChange={(e) => setBrowserAlerts(e.target.checked)}
                      className="rounded border-white/10 bg-black/40 text-emerald-400 focus:ring-0 focus:ring-offset-0 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-xs text-slate-300">Play Audio chime on entry trigger</span>
                    <input 
                      type="checkbox" 
                      checked={soundAlerts} 
                      onChange={(e) => setSoundAlerts(e.target.checked)}
                      className="rounded border-white/10 bg-black/40 text-emerald-400 focus:ring-0 focus:ring-offset-0 cursor-pointer"
                    />
                  </label>
                </div>
              </div>

            </div>
          )}

        </div>

        {/* Footer Actions */}
        <div className="p-5 border-t border-white/10 bg-[#0F1117]/80 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-3 border border-border-subtle hover:bg-surface-hover rounded-xl text-sm font-semibold transition-colors cursor-pointer text-center text-slate-300"
          >
            Cancel
          </button>
          
          <button
            onClick={handleSave}
            className={`flex-1 font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              isAdmin 
                ? 'bg-brand-cyan hover:bg-brand-cyan-hover text-slate-950' 
                : 'bg-emerald-500 hover:bg-emerald-600 text-white'
            }`}
          >
            <Check size={16} />
            Save Parameters
          </button>
        </div>

      </div>
    </div>
  );
}
