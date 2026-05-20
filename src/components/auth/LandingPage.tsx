import React, { useState } from 'react';
import { ensureUserProfile, supabase } from '../../utils/supabase';
import { toast } from 'react-hot-toast';
import { ArrowRight, Lock, Mail, User, ShieldCheck, Zap, BarChart3, ChevronRight, CheckCircle2 } from 'lucide-react';

export default function LandingPage({ onEnter }: { onEnter: (user: any) => void }) {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);

  const IB_LINK = "https://one.justmarkets.link/a/e6m8h0axau";

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isLogin) {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        if (data.user) await ensureUserProfile(data.user);
        toast.success("Welcome back to DFX Syndicate");
        onEnter(data.user);
      } else {
        const { data, error } = await supabase.auth.signUp({ 
          email, 
          password,
          options: {
            data: { username }
          }
        });
        if (error) throw error;
        if (data.user) await ensureUserProfile(data.user);
        toast.success("Registrasi berhasil! Silakan login.");
        setIsLogin(true);
      }
    } catch (error: any) {
      toast.error(error.message || "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      toast.error("Silakan masukkan alamat email Anda.");
      return;
    }
    setLoading(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      if (error) throw error;
      toast.success("Link reset password telah dikirim ke email Anda! Silakan cek kotak masuk.");
      setIsForgotPassword(false);
      setIsLogin(true);
    } catch (error: any) {
      toast.error(error.message || "Gagal mengirim link reset password");
    } finally {
      setLoading(false);
    }
  };

  if (!showAuth) {
    return (
      <main className="min-h-screen overflow-x-hidden overflow-y-auto bg-[#070b12] text-slate-100">
        {/* Navigation */}
        <nav className="fixed top-0 w-full z-50 bg-[#070b12]/80 backdrop-blur-md border-b border-white/5">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:h-20 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-cyan text-base font-black text-slate-950 shadow-[0_0_15px_rgba(34,211,238,0.3)] sm:h-10 sm:w-10 sm:text-lg">D</div>
              <div className="min-w-0 truncate font-bold tracking-tight text-white">DFX Syndicate</div>
            </div>
            <button 
              onClick={() => setShowAuth(true)}
              className="shrink-0 rounded-full border border-brand-cyan/30 px-4 py-2 text-sm font-medium text-brand-cyan transition-colors hover:bg-brand-cyan/10 sm:px-6 sm:py-2.5"
            >
              Member Login
            </button>
          </div>
        </nav>

        {/* Hero Section */}
        <div className="relative overflow-hidden px-4 pb-14 pt-28 sm:px-6 sm:pb-20 sm:pt-32 lg:pt-44 lg:pb-28">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-brand-cyan/20 via-[#070b12] to-[#070b12]"></div>
          
          <div className="relative mx-auto max-w-7xl text-center">
            <div className="mb-6 inline-flex max-w-full items-center gap-2 rounded-full border border-brand-cyan/20 bg-brand-cyan/10 px-3 py-2 text-xs font-medium text-brand-cyan sm:mb-8 sm:px-4 sm:text-sm">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-cyan opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-brand-cyan"></span>
              </span>
              V2 Institutional Hub Now Live
            </div>
            
            <h1 className="mx-auto mb-6 max-w-4xl text-4xl font-extrabold tracking-normal text-white sm:text-5xl md:text-7xl">
              Trade Like a <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500">Syndicate.</span>
            </h1>
            
            <p className="mx-auto mb-8 max-w-3xl text-base leading-7 text-slate-400 sm:mb-12 md:text-xl">
              Dapatkan akses eksklusif ke AI Trading Engine, Sinyal Premium, dan Dashboard Eksekusi Otomatis. 100% GRATIS khusus untuk member IB JustMarkets kami.
            </p>

            <div className="mx-auto flex max-w-md flex-col items-stretch justify-center gap-3 sm:max-w-none sm:flex-row sm:items-center sm:gap-6">
              <a 
                href={IB_LINK} 
                target="_blank" 
                rel="noreferrer"
                className="group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-brand-cyan px-5 py-3.5 text-sm font-bold text-slate-950 shadow-[0_0_40px_rgba(34,211,238,0.4)] transition-all hover:scale-105 sm:w-auto sm:px-8 sm:py-4 sm:text-base"
              >
                <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform"></div>
                1. Daftar Broker via IB
                <ArrowRight size={20} />
              </a>
              
              <button 
                onClick={() => {
                  setIsLogin(false);
                  setShowAuth(true);
                  setIsForgotPassword(false);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-full border border-white/10 bg-white/5 px-5 py-3.5 text-sm font-semibold text-white transition-all hover:bg-white/10 sm:w-auto sm:px-8 sm:py-4 sm:text-base"
              >
                2. Buat Akun Dashboard
                <ChevronRight size={20} />
              </button>
            </div>
            
            <p className="mx-auto mt-5 max-w-sm text-sm leading-6 text-slate-500 sm:max-w-none">
              Sudah punya akun JustMarkets di bawah IB kami? Langsung buat akun dashboard.
            </p>
          </div>
        </div>

        {/* Features Section */}
        <div className="mx-auto max-w-7xl border-t border-white/5 px-4 py-12 sm:px-6 sm:py-20 lg:py-24">
          <div className="grid gap-4 md:grid-cols-3 md:gap-8">
            <div className="group rounded-2xl border border-white/5 bg-surface p-5 transition-colors hover:border-brand-cyan/30 sm:rounded-3xl sm:p-8">
              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-cyan/10 text-brand-cyan transition-transform group-hover:scale-110 sm:mb-6 sm:h-14 sm:w-14">
                <Zap size={28} />
              </div>
              <h3 className="text-xl font-bold text-white mb-3">AI Auto Execution</h3>
              <p className="text-slate-400 leading-relaxed">
                Tidak perlu eksekusi manual. Hubungkan MT5 Anda dan biarkan AI kami melakukan eksekusi Buy/Sell otomatis berdasarkan sinyal probabilitas tinggi.
              </p>
            </div>
            
            <div className="group rounded-2xl border border-white/5 bg-surface p-5 transition-colors hover:border-brand-cyan/30 sm:rounded-3xl sm:p-8">
              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-500/10 text-blue-400 transition-transform group-hover:scale-110 sm:mb-6 sm:h-14 sm:w-14">
                <ShieldCheck size={28} />
              </div>
              <h3 className="text-xl font-bold text-white mb-3">Strict Risk Guard</h3>
              <p className="text-slate-400 leading-relaxed">
                Atur sendiri Fixed Lot Size dan Max Daily Loss Anda. Sistem kami akan memblokir eksekusi secara otomatis jika batas kerugian harian Anda tercapai.
              </p>
            </div>

            <div className="group rounded-2xl border border-white/5 bg-surface p-5 transition-colors hover:border-brand-cyan/30 sm:rounded-3xl sm:p-8">
              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400 transition-transform group-hover:scale-110 sm:mb-6 sm:h-14 sm:w-14">
                <BarChart3 size={28} />
              </div>
              <h3 className="text-xl font-bold text-white mb-3">Live Performance</h3>
              <p className="text-slate-400 leading-relaxed">
                Akses metrik performa real-time, jurnal trading otomatis, dan heatmap aset yang sedang trending (XAUUSD, BTCUSD, NAS100).
              </p>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // Auth Modal View
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-x-hidden bg-[#070b12] p-4 py-20 text-slate-100 sm:py-16"
      style={{
        backgroundImage: "linear-gradient(135deg, rgba(7,11,18,0.95) 0%, rgba(7,11,18,0.8) 100%), url('https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?q=80&w=2070&auto=format&fit=crop')",
        backgroundSize: 'cover',
        backgroundPosition: 'center'
      }}
    >
      <button 
        onClick={() => {
          setShowAuth(false);
          setIsForgotPassword(false);
        }}
        className="absolute left-4 top-5 flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-2 text-sm text-slate-300 backdrop-blur-md transition-colors hover:text-white sm:left-8 sm:top-8"
      >
        <ArrowRight className="rotate-180" size={20} /> Kembali
      </button>

      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0f1117]/90 p-5 shadow-2xl backdrop-blur-2xl sm:rounded-3xl sm:p-8">
        {isForgotPassword ? (
          <>
            <div className="text-center mb-8">
              <div className="inline-flex h-16 w-16 place-items-center rounded-2xl bg-brand-cyan text-2xl font-black text-slate-950 shadow-[0_0_30px_rgba(34,211,238,0.4)] mb-6">D</div>
              <h1 className="text-2xl font-bold text-white mb-2">Lupa Password?</h1>
              <p className="text-sm text-slate-400">
                Masukkan email terdaftar untuk menerima link reset password.
              </p>
            </div>

            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                  <input 
                    type="email" 
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-black/40 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-sm text-white focus:outline-none focus:border-brand-cyan transition-colors"
                    placeholder="investor@example.com"
                  />
                </div>
              </div>

              <button 
                type="submit" 
                disabled={loading}
                className="w-full mt-6 bg-brand-cyan hover:bg-cyan-300 text-slate-950 font-bold py-3.5 rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? 'Mengirim...' : 'Kirim Link Reset'}
                {!loading && <ArrowRight size={18} />}
              </button>
            </form>

            <div className="mt-6 text-center text-sm text-slate-400">
              <button 
                type="button"
                onClick={() => setIsForgotPassword(false)}
                className="text-brand-cyan hover:text-cyan-300 font-bold"
              >
                Kembali ke Login
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="text-center mb-8">
              <div className="inline-flex h-16 w-16 place-items-center rounded-2xl bg-brand-cyan text-2xl font-black text-slate-950 shadow-[0_0_30px_rgba(34,211,238,0.4)] mb-6">D</div>
              <h1 className="text-2xl font-bold text-white mb-2">{isLogin ? 'Member Login' : 'Buat Akun Member'}</h1>
              <p className="text-sm text-slate-400">
                {isLogin ? 'Masuk ke dalam dashboard eksekusi.' : 'Daftar untuk request akses ke dalam sistem.'}
              </p>
            </div>

            <form onSubmit={handleAuth} className="space-y-4">
              {!isLogin && (
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Username / Nickname</label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                    <input 
                      type="text" 
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full bg-black/40 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-sm text-white focus:outline-none focus:border-brand-cyan transition-colors"
                      placeholder="TraderPro123"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                  <input 
                    type="email" 
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-black/40 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-sm text-white focus:outline-none focus:border-brand-cyan transition-colors"
                    placeholder="investor@example.com"
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-xs font-medium text-slate-400">Password</label>
                  {isLogin && (
                    <button 
                      type="button" 
                      onClick={() => setIsForgotPassword(true)}
                      className="text-xs text-brand-cyan hover:text-cyan-300 transition-colors"
                    >
                      Lupa Password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                  <input 
                    type="password" 
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-black/40 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-sm text-white focus:outline-none focus:border-brand-cyan transition-colors"
                    placeholder="••••••••"
                  />
                </div>
              </div>

              {!isLogin && (
                <div className="bg-brand-cyan/10 border border-brand-cyan/20 rounded-xl p-4 mt-2">
                  <h4 className="text-sm font-semibold text-brand-cyan mb-2 flex items-center gap-2">
                    <ShieldCheck size={16} /> Syarat Approval:
                  </h4>
                  <ul className="space-y-2">
                    <li className="text-xs text-slate-300 flex items-start gap-2">
                      <CheckCircle2 size={14} className="text-brand-cyan shrink-0 mt-0.5" />
                      Mendaftar via link IB resmi JustMarkets.
                    </li>
                    <li className="text-xs text-slate-300 flex items-start gap-2">
                      <CheckCircle2 size={14} className="text-brand-cyan shrink-0 mt-0.5" />
                      Melakukan deposit minimum.
                    </li>
                  </ul>
                  <a href={IB_LINK} target="_blank" rel="noreferrer" className="block w-full text-center mt-3 text-xs font-bold text-brand-cyan hover:underline">
                    Klik di sini untuk daftar Broker
                  </a>
                </div>
              )}

              <button 
                type="submit" 
                disabled={loading}
                className="w-full mt-6 bg-brand-cyan hover:bg-cyan-300 text-slate-950 font-bold py-3.5 rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? 'Processing...' : (isLogin ? 'Access Terminal' : 'Create Account')}
                {!loading && <ArrowRight size={18} />}
              </button>
            </form>

            <div className="mt-6 text-center text-sm text-slate-400">
              {isLogin ? "Belum menjadi member? " : "Sudah punya akun? "}
              <button 
                type="button"
                onClick={() => setIsLogin(!isLogin)}
                className="text-brand-cyan hover:text-cyan-300 font-bold"
              >
                {isLogin ? 'Daftar Sekarang' : 'Login ke Dashboard'}
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
