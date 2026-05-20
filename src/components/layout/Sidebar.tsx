import { LayoutDashboard, Activity, BarChart2, Shield, Settings, Users, ArrowRightLeft, Target, ShieldAlert, LogOut, X, MoreHorizontal } from 'lucide-react';
import { supabase } from '../../utils/supabase';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

type SidebarProps = {
  activePage: string;
  onPageChange: (page: string) => void;
  isAdmin?: boolean;
  isOpen?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
};

const navItems = [
  { name: 'Overview', icon: LayoutDashboard },
  { name: 'Terminal', icon: Activity },
  { name: 'Signals', icon: Target },
  { name: 'Charts', icon: BarChart2 },
  { name: 'Portfolio', icon: Users },
  { name: 'Journal', icon: ArrowRightLeft },
  { name: 'Risk', icon: Shield },
  { name: 'Security', icon: Settings },
  { name: 'Admin', icon: ShieldAlert },
];

const primaryMobileItems = ['Overview', 'Terminal', 'Signals', 'Charts', 'Portfolio'];

export default function Sidebar({ activePage, onPageChange, isAdmin, isOpen = false, onOpen, onClose }: SidebarProps) {
  const handleLogout = async () => {
    await supabase.auth.signOut();
    window.location.reload();
  };

  const visibleNavItems = navItems.filter((item) => {
    if (item.name === 'Admin' && !isAdmin) return false;
    if ((item.name === 'Risk' || item.name === 'Security') && !isAdmin) return false;
    return true;
  });

  const mobileItems = visibleNavItems.filter((item) => primaryMobileItems.includes(item.name));
  const activeMobileItem = mobileItems.some((item) => item.name === activePage);

  return (
    <>
    <div
      className={twMerge(
        clsx(
          "fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity lg:hidden",
          isOpen ? "opacity-100" : "pointer-events-none opacity-0"
        )
      )}
      onClick={onClose}
    />

    <aside
      className={twMerge(
        clsx(
          "fixed left-0 top-0 z-50 flex h-dvh w-[min(20rem,88vw)] flex-col border-r border-border-subtle bg-surface shadow-2xl transition-transform duration-300 lg:w-64 lg:translate-x-0 lg:shadow-none",
          isOpen ? "translate-x-0" : "-translate-x-full"
        )
      )}
    >
      <div className="flex h-16 items-center justify-between border-b border-border-subtle px-5 lg:px-6">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-brand-cyan/20 text-brand-cyan flex items-center justify-center font-bold">
            D
          </div>
          <div>
            <h1 className="text-sm font-bold text-text-primary tracking-wide">DFX AI</h1>
            <p className="text-[10px] text-text-secondary uppercase tracking-widest">Institutional</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-2 text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary lg:hidden"
          aria-label="Close navigation"
        >
          <X size={18} />
        </button>
      </div>
      
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
        {visibleNavItems.map((item) => {
          const isActive = activePage === item.name;
          const Icon = item.icon;
          
          return (
            <button
              key={item.name}
              onClick={() => onPageChange(item.name)}
              className={twMerge(
                clsx(
                  "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                  isActive 
                    ? "bg-brand-cyan/10 text-brand-cyan" 
                    : "text-text-secondary hover:text-text-primary hover:bg-surface-hover"
                )
              )}
            >
              <Icon size={18} className={isActive ? "text-brand-cyan" : "text-text-secondary"} />
              {item.name}
            </button>
          );
        })}
      </nav>
      
      <div className="p-4 border-t border-border-subtle space-y-3">
        <div className="bg-surface-hover rounded-lg p-3">
          <p className="text-[10px] uppercase text-text-secondary font-semibold mb-1 tracking-wider">Status</p>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-status-success shadow-[0_0_8px_rgba(16,185,129,0.5)]"></span>
            <span className="text-xs text-text-primary">System Online</span>
          </div>
        </div>
        
        <button 
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-white/5 bg-white/5 hover:bg-rose-500/10 hover:text-rose-400 hover:border-rose-500/20 text-sm font-medium text-text-secondary transition-all"
        >
          <LogOut size={16} />
          Logout
        </button>
      </div>
    </aside>

    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#10131a]/95 px-2 pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-16px_40px_rgba(0,0,0,0.35)] backdrop-blur-xl lg:hidden">
      <div className="mx-auto grid max-w-md grid-cols-6 gap-1">
        {mobileItems.map((item) => {
          const isActive = activePage === item.name;
          const Icon = item.icon;

          return (
            <button
              key={item.name}
              type="button"
              onClick={() => onPageChange(item.name)}
              className={twMerge(
                clsx(
                  "flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg px-1 text-[10px] font-semibold transition-colors",
                  isActive ? "bg-brand-cyan/12 text-brand-cyan" : "text-text-secondary hover:bg-white/5 hover:text-text-primary"
                )
              )}
            >
              <Icon size={17} className={isActive ? "text-brand-cyan" : "text-text-secondary"} />
              <span className="max-w-full truncate">{item.name}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onOpen}
          className={twMerge(
            clsx(
              "flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg px-1 text-[10px] font-semibold transition-colors",
              activeMobileItem ? "text-text-secondary hover:bg-white/5 hover:text-text-primary" : "bg-brand-cyan/12 text-brand-cyan"
            )
          )}
        >
          <MoreHorizontal size={17} className={activeMobileItem ? "text-text-secondary" : "text-brand-cyan"} />
          <span>More</span>
        </button>
      </div>
    </nav>
    </>
  );
}
