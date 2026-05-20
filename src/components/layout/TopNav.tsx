import { Bell, Search, Wifi, WifiOff, Server, Clock, Menu } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

type TopNavProps = {
  feedStatus: 'connected' | 'fallback' | 'offline';
  mt5Status: boolean;
  time: string;
  profile?: any;
  onOpenProfile?: () => void;
  onOpenMenu?: () => void;
};

export default function TopNav({ feedStatus, mt5Status, time, profile, onOpenProfile, onOpenMenu }: TopNavProps) {
  const getInitials = () => {
    if (profile?.username) {
      return profile.username.substring(0, 2).toUpperCase();
    }
    return "TX";
  };

  return (
    <header className="glass sticky top-0 z-30 flex min-h-16 items-center justify-between gap-3 border-x-0 border-t-0 border-b-0 bg-surface/85 px-3 py-2 shadow-sm sm:px-4 lg:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMenu}
          className="rounded-lg border border-white/10 bg-white/5 p-2 text-text-secondary transition-colors hover:bg-white/10 hover:text-text-primary lg:hidden"
          aria-label="Open navigation"
        >
          <Menu size={18} />
        </button>
        <div className="min-w-0 lg:hidden">
          <p className="text-xs font-bold text-text-primary">DFX AI</p>
          <p className="text-[10px] uppercase tracking-[0.14em] text-text-secondary">{mt5Status ? 'MT5 Bridge' : 'Mobile Hub'}</p>
        </div>
        <div className="relative hidden w-64 lg:block">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
          <input 
            type="text" 
            placeholder="Search symbol, ticket..." 
            className="w-full bg-surface-hover border border-border-subtle rounded-lg py-1.5 pl-9 pr-4 text-sm text-text-primary focus:outline-none focus:border-brand-cyan/50 focus:ring-1 focus:ring-brand-cyan/50 transition-colors"
          />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-4 lg:gap-6">
        <div className="hidden items-center gap-4 text-xs sm:flex">
          {/* Feed Status */}
          <div className="flex items-center gap-1.5">
            {feedStatus === 'connected' ? (
              <Wifi size={14} className="text-status-success" />
            ) : feedStatus === 'fallback' ? (
              <Wifi size={14} className="text-status-warning" />
            ) : (
              <WifiOff size={14} className="text-status-danger" />
            )}
            <span className={twMerge(
              clsx(
                "font-medium",
                feedStatus === 'connected' ? "text-status-success" : 
                feedStatus === 'fallback' ? "text-status-warning" : "text-status-danger"
              )
            )}>
              {feedStatus === 'connected' ? 'Feed Live' : feedStatus === 'fallback' ? 'Local DB' : 'Offline'}
            </span>
          </div>

          <div className="w-px h-4 bg-border-subtle"></div>

          {/* MT5 Status */}
          <div className="flex items-center gap-1.5">
            <Server size={14} className={mt5Status ? "text-status-success" : "text-status-danger"} />
            <span className={twMerge(
              clsx(
                "font-medium",
                mt5Status ? "text-text-primary" : "text-status-danger"
              )
            )}>
              MT5 {mt5Status ? 'Bridge' : 'Offline'}
            </span>
          </div>

          <div className="w-px h-4 bg-border-subtle"></div>

          {/* Clock */}
          <div className="flex items-center gap-1.5 text-text-secondary font-mono">
            <Clock size={14} />
            <span>{time}</span>
          </div>
        </div>

        <div className="flex items-center gap-1 text-xs sm:hidden">
          {feedStatus === 'connected' ? (
            <Wifi size={15} className="text-status-success" />
          ) : feedStatus === 'fallback' ? (
            <Wifi size={15} className="text-status-warning" />
          ) : (
            <WifiOff size={15} className="text-status-danger" />
          )}
          <span className="font-mono text-text-secondary">{time.slice(0, 5)}</span>
        </div>

        <div className="flex items-center gap-3">
          <button className="relative hidden rounded-lg p-2 text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary sm:block">
            <Bell size={18} />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-brand-cyan"></span>
          </button>
          <button 
            onClick={onOpenProfile}
            className="w-8 h-8 rounded-full bg-gradient-to-tr from-brand-cyan to-blue-500 p-[2px] hover:scale-105 transition-transform"
          >
            <div className="w-full h-full rounded-full bg-surface flex items-center justify-center text-xs font-bold text-text-primary">
              {getInitials()}
            </div>
          </button>
        </div>
      </div>
    </header>
  );
}
