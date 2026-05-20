import { useEffect, useState } from 'react';
import { supabase } from '../../utils/supabase';
import { CheckCircle, XCircle, ShieldAlert, Users, Activity, RefreshCw, Trash2, AlertTriangle } from 'lucide-react';
import { toast } from 'react-hot-toast';

export default function AdminPanel(_props: { currentUser: any }) {
  const [pendingRequests, setPendingRequests] = useState<any[]>([]);
  const [activeMembers, setActiveMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    setLoading(true);
    try {
      // Fetch broker accounts
      const { data: brokerData, error: brokerError } = await supabase
        .from('broker_accounts')
        .select('*')
        .order('created_at', { ascending: false });

      if (brokerError) throw brokerError;

      // Fetch profiles
      const { data: profilesData, error: profilesError } = await supabase
        .from('profiles')
        .select('id, email, username, status');

      if (profilesError) throw profilesError;

      // Merge data
      const mergedData = (brokerData || []).map((broker: any) => {
        const userProfile = (profilesData || []).find((p: any) => p.id === broker.user_id);
        return {
          ...broker,
          profiles: userProfile || null
        };
      });
      
      setPendingRequests(mergedData.filter((d: any) => !d.verified) || []);
      setActiveMembers(mergedData.filter((d: any) => d.verified) || []);
    } catch (err: any) {
      toast.error(err.message || "Failed to fetch data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleApprove = async (brokerId: string, userId: string) => {
    try {
      const { error: bError } = await supabase
        .from('broker_accounts')
        .update({ verified: true, ib_verified: true })
        .eq('id', brokerId);
      if (bError) throw bError;

      const { error: pError } = await supabase
        .from('profiles')
        .update({ status: 'verified' })
        .eq('id', userId);
      if (pError) throw pError;

      toast.success("User approved successfully!");
      fetchData();
    } catch (err: any) {
      toast.error(err.message || "Failed to approve user");
    }
  };

  const handleReject = async (brokerId: string, userId: string) => {
    try {
      const { error: bError } = await supabase
        .from('broker_accounts')
        .delete()
        .eq('id', brokerId);
      if (bError) throw bError;

      const { error: pError } = await supabase
        .from('profiles')
        .update({ status: 'pending_broker' })
        .eq('id', userId);
      if (pError) throw pError;

      toast.success("Request rejected.");
      fetchData();
    } catch (err: any) {
      toast.error(err.message || "Failed to reject request");
    }
  };

  const handleRevoke = async (brokerId: string, userId: string) => {
    if (!window.confirm("Yakin ingin menghapus dan memblokir akses member ini?")) return;
    try {
      const { error: bError } = await supabase
        .from('broker_accounts')
        .delete()
        .eq('id', brokerId);
      if (bError) throw bError;

      const { error: pError } = await supabase
        .from('profiles')
        .update({ status: 'pending_broker' })
        .eq('id', userId);
      if (pError) throw pError;

      toast.success("Member access revoked.");
      fetchData();
    } catch (err: any) {
      toast.error(err.message || "Failed to revoke user");
    }
  };

  const isInactive = (lastActive: string, equity: number) => {
    if (equity === 0) return true;
    if (!lastActive) return true; // Belum pernah terkoneksi robot EA
    const lastDate = new Date(lastActive);
    const now = new Date();
    const diffDays = Math.floor((now.getTime() - lastDate.getTime()) / (1000 * 3600 * 24));
    return diffDays >= 30; // 1 Bulan tidak aktif
  };

  return (
    <div className="space-y-6">
      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#0f1117] border border-white/5 rounded-2xl p-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <ShieldAlert size={24} />
            </div>
            <div>
              <div className="text-sm text-slate-400 font-medium">Pending Verifications</div>
              <div className="text-2xl font-bold text-white mt-1">{pendingRequests.length}</div>
            </div>
          </div>
        </div>
        <div className="bg-[#0f1117] border border-white/5 rounded-2xl p-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-brand-cyan/10 text-brand-cyan flex items-center justify-center">
              <Users size={24} />
            </div>
            <div>
              <div className="text-sm text-slate-400 font-medium">Total Active Members</div>
              <div className="text-2xl font-bold text-white mt-1">{activeMembers.length}</div>
            </div>
          </div>
        </div>
        <div className="bg-[#0f1117] border border-white/5 rounded-2xl p-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <Activity size={24} />
            </div>
            <div>
              <div className="text-sm text-slate-400 font-medium">System Status</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">Online</div>
            </div>
          </div>
        </div>
      </div>

      {/* Pending Requests Table */}
      <div className="bg-[#0f1117] border border-amber-500/20 rounded-2xl overflow-hidden relative">
        <div className="absolute top-0 left-0 w-1 h-full bg-amber-500"></div>
        <div className="px-6 py-5 border-b border-white/5 flex items-center justify-between bg-amber-500/5">
          <h2 className="text-lg font-bold text-amber-500">IB Verification Queue</h2>
          <button 
            onClick={fetchData}
            disabled={loading}
            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
          >
            <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
        
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white/5 text-xs uppercase tracking-wider text-slate-400 font-semibold border-b border-white/5">
                <th className="p-4">User</th>
                <th className="p-4">MT5 Login</th>
                <th className="p-4">Server</th>
                <th className="p-4">Date</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-500">Loading requests...</td>
                </tr>
              ) : pendingRequests.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-500">No pending verifications at the moment.</td>
                </tr>
              ) : (
                pendingRequests.map((req) => (
                  <tr key={req.id} className="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                    <td className="p-4">
                      <div className="font-medium text-white">{req.profiles?.username || 'Unknown'}</div>
                      <div className="text-xs text-slate-500">{req.profiles?.email}</div>
                    </td>
                    <td className="p-4 font-mono text-brand-cyan">{req.mt5_login}</td>
                    <td className="p-4 text-slate-300 text-sm">{req.server}</td>
                    <td className="p-4 text-slate-500 text-xs">
                      {new Date(req.created_at).toLocaleString()}
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button 
                          onClick={() => handleReject(req.id, req.user_id)}
                          className="px-3 py-1.5 rounded-lg border border-rose-500/20 text-rose-400 hover:bg-rose-500/10 text-xs font-semibold transition-colors flex items-center gap-1"
                        >
                          <XCircle size={14} /> Reject
                        </button>
                        <button 
                          onClick={() => handleApprove(req.id, req.user_id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 text-xs font-bold transition-colors flex items-center gap-1"
                        >
                          <CheckCircle size={14} /> Approve
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Active Members Table */}
      <div className="bg-[#0f1117] border border-brand-cyan/20 rounded-2xl overflow-hidden relative">
        <div className="absolute top-0 left-0 w-1 h-full bg-brand-cyan"></div>
        <div className="px-6 py-5 border-b border-white/5 flex items-center justify-between bg-brand-cyan/5">
          <h2 className="text-lg font-bold text-brand-cyan">Active Members & Equity Tracking</h2>
        </div>
        
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white/5 text-xs uppercase tracking-wider text-slate-400 font-semibold border-b border-white/5">
                <th className="p-4">Member Info</th>
                <th className="p-4">MT5 Detail</th>
                <th className="p-4">Live Equity</th>
                <th className="p-4">Open Positions</th>
                <th className="p-4">Last Active / Sync</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-500">Loading members...</td>
                </tr>
              ) : activeMembers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-500">No active members yet.</td>
                </tr>
              ) : (
                activeMembers.map((member) => {
                  const inactive = isInactive(member.last_active, member.equity);
                  
                  return (
                    <tr key={member.id} className={`border-b border-white/5 transition-colors ${inactive ? 'bg-rose-500/5' : 'hover:bg-white/[0.02]'}`}>
                      <td className="p-4">
                        <div className="font-medium text-white flex items-center gap-2">
                          {member.profiles?.username || 'Unknown'}
                          {inactive && <span title="Inactive for 30 days or 0 Equity"><AlertTriangle size={14} className="text-rose-500" /></span>}
                        </div>
                        <div className="text-xs text-slate-500">{member.profiles?.email}</div>
                      </td>
                      <td className="p-4">
                        <div className="font-mono text-brand-cyan text-sm">{member.mt5_login}</div>
                        <div className="text-xs text-slate-500">{member.server}</div>
                      </td>
                      <td className="p-4">
                        <div className={`font-bold ${inactive ? 'text-rose-400' : 'text-emerald-400'}`}>
                          ${member.equity ? member.equity.toLocaleString(undefined, { minimumFractionDigits: 2 }) : '0.00'}
                        </div>
                      </td>
                      <td className="p-4">
                        <div className="flex flex-col gap-1 max-h-24 overflow-y-auto pr-2 custom-scrollbar">
                          {member.open_positions && Array.isArray(member.open_positions) && member.open_positions.length > 0 ? (
                            member.open_positions.map((pos: any, idx: number) => (
                              <div key={idx} className={`text-[10px] font-bold px-2 py-1 rounded border inline-flex items-center justify-between w-full max-w-[140px] ${pos.type === 'BUY' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' : 'bg-rose-500/10 border-rose-500/20 text-rose-400'}`}>
                                <span>{pos.type} {pos.symbol}</span>
                                <span>{pos.lot} L</span>
                              </div>
                            ))
                          ) : (
                            <span className="text-xs text-slate-600 font-medium italic">No Active Trades</span>
                          )}
                        </div>
                      </td>
                      <td className="p-4 text-slate-400 text-xs">
                        {member.last_active ? new Date(member.last_active).toLocaleString() : 'Never Connected'}
                        {inactive && <div className="text-rose-500 text-[10px] mt-1 font-semibold">WARNING: INACTIVE</div>}
                      </td>
                      <td className="p-4 text-right">
                        <button 
                          onClick={() => handleRevoke(member.id, member.user_id)}
                          className="px-3 py-1.5 rounded-lg border border-rose-500/20 text-rose-400 hover:bg-rose-500 hover:text-white text-xs font-semibold transition-colors inline-flex items-center gap-1"
                        >
                          <Trash2 size={14} /> Delete / Revoke
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
