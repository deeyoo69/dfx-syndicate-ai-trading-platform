import React, { useState } from 'react';
import { ShieldAlert, Send, Clock, CheckCircle } from 'lucide-react';
import { supabase } from '../../utils/supabase';
import { toast } from 'react-hot-toast';

export default function VerificationLock({ 
  user, 
  profile,
  brokerAccount,
  needsInvestorPassword,
  onStatusChange 
}: { 
  user: any, 
  profile: any,
  brokerAccount?: any,
  needsInvestorPassword?: boolean,
  onStatusChange: (newStatus: string) => void
}) {
  const [mt5Login, setMt5Login] = useState(brokerAccount?.mt5_login || '');
  const [server, setServer] = useState(brokerAccount?.server || '');
  const [investorPassword, setInvestorPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const status = profile?.status || 'pending_broker';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const isUpdatingPassword = needsInvestorPassword && profile?.status === 'verified';
      const nextProfileStatus = isUpdatingPassword ? 'verified' : 'pending_verification';

      // 1. Cek apakah broker_accounts sudah ada
      const { data: existing } = await supabase
        .from('broker_accounts')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle();

      let brokerError;
      if (existing) {
        const { error } = await supabase.from('broker_accounts').update({
          mt5_login: mt5Login,
          server: server,
          investor_password: investorPassword,
          verified: isUpdatingPassword ? true : false,
          ib_verified: brokerAccount?.ib_verified ?? false
        }).eq('user_id', user.id);
        brokerError = error;
      } else {
        const { error } = await supabase.from('broker_accounts').insert({
          user_id: user.id,
          mt5_login: mt5Login,
          server: server,
          investor_password: investorPassword,
          verified: isUpdatingPassword ? true : false,
          ib_verified: brokerAccount?.ib_verified ?? false
        });
        brokerError = error;
      }

      if (brokerError) throw brokerError;

      // 2. Update status profile ke pending_verification (kecuali jika hanya update password)
      const { error: profileError } = await supabase
        .from('profiles')
        .update({ status: nextProfileStatus })
        .eq('id', user.id);

      if (profileError) throw profileError;

      toast.success(isUpdatingPassword ? "Kredensial berhasil diperbarui!" : "Akun disubmit untuk verifikasi!");
      onStatusChange(nextProfileStatus);

    } catch (error: any) {
      toast.error(error.message || error.details || "Gagal mengirim request");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-full flex flex-col items-center justify-center p-6 text-center">
      <div className="max-w-md w-full bg-[#0f1117]/80 backdrop-blur-xl border border-white/10 rounded-2xl p-8 shadow-2xl relative overflow-hidden">
        
        {/* Decorative Background */}
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-brand-cyan/10 rounded-full blur-3xl"></div>
        <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-blue-500/10 rounded-full blur-3xl"></div>

        {(status === 'pending_broker' || needsInvestorPassword) && (
          <div className="relative z-10">
            <div className="mx-auto w-16 h-16 rounded-full bg-amber-500/10 text-amber-400 flex items-center justify-center mb-6">
              <ShieldAlert size={32} />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">{needsInvestorPassword && brokerAccount ? 'Update Kredensial' : 'Akses Terkunci'}</h2>
            <p className="text-slate-400 text-sm mb-8 leading-relaxed">
              {needsInvestorPassword && brokerAccount 
                ? 'Sistem baru kami mewajibkan Investor Password (Read-Only) agar saldo bisa tersinkron otomatis. Silakan masukkan Investor Password MT5 Anda di bawah ini.' 
                : 'Untuk mengakses DFX Intelligence Hub, Anda wajib mendaftar akun MT5 JustMarkets melalui link IB kami dan memasukkan detailnya di bawah ini.'}
            </p>

            <form onSubmit={handleSubmit} className="space-y-4 text-left">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">MT5 Login (Nomor Akun)</label>
                <input 
                  type="text" 
                  required
                  value={mt5Login}
                  onChange={(e) => setMt5Login(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-brand-cyan transition-colors"
                  placeholder="Contoh: 84572819"
                />
              </div>
              
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Broker Server</label>
                <select 
                  required
                  value={server}
                  onChange={(e) => setServer(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-brand-cyan transition-colors appearance-none"
                >
                  <option value="" disabled>Pilih Server</option>
                  <option value="JustMarkets-Live">JustMarkets-Live</option>
                  <option value="JustMarkets-Demo">JustMarkets-Demo</option>
                  <option value="JustMarkets-Live2">JustMarkets-Live2</option>
                  <option value="JustMarkets-Demo2">JustMarkets-Demo2</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Investor Password (Read-Only)</label>
                <input 
                  type="password" 
                  required
                  value={investorPassword}
                  onChange={(e) => setInvestorPassword(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-brand-cyan transition-colors"
                  placeholder="Masukkan Investor Password Anda"
                />
                <p className="text-[10px] text-slate-500 mt-1">Kami HANYA membutuhkan Investor Password. Ini 100% aman karena tidak bisa digunakan untuk open/close posisi.</p>
              </div>

              <button 
                type="submit" 
                disabled={loading}
                className="w-full mt-6 bg-brand-cyan hover:bg-cyan-300 text-slate-950 font-bold py-3.5 rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? 'Menghubungkan...' : 'Hubungkan Akun MT5'}
                {!loading && <Send size={18} />}
              </button>
            </form>
          </div>
        )}

        {status === 'pending_verification' && (
          <div className="relative z-10 py-4">
            <div className="mx-auto w-16 h-16 rounded-full bg-brand-cyan/10 text-brand-cyan flex items-center justify-center mb-6">
              <Clock size={32} />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">Verifikasi Diproses</h2>
            <p className="text-slate-400 text-sm mb-6 leading-relaxed">
              Admin kami sedang memverifikasi nomor akun MT5 Anda dengan database IB JustMarkets. Proses ini biasanya memakan waktu 1x24 jam.
            </p>
            <div className="bg-black/20 border border-white/5 rounded-xl p-4 flex items-start gap-3 text-left">
              <CheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={18} />
              <div>
                <div className="text-sm font-semibold text-white">Akun berhasil disubmit</div>
                <div className="text-xs text-slate-500 mt-1">Harap pastikan Anda telah melakukan deposit agar akun terbaca aktif di sistem IB kami.</div>
              </div>
            </div>
            <button 
              onClick={() => window.location.reload()}
              className="mt-8 px-6 py-2 rounded-full border border-white/10 text-slate-400 hover:text-white hover:bg-white/5 transition-colors text-sm"
            >
              Refresh Status
            </button>
          </div>
        )}

      </div>
    </div>
  );
}
