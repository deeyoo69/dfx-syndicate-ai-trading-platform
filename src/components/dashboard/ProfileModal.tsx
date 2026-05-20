import { useState } from 'react';
import { X, User, Save, Shield, Lock, ChevronDown, ChevronUp } from 'lucide-react';
import { supabase } from '../../utils/supabase';
import { toast } from 'react-hot-toast';

export default function ProfileModal({
  user,
  profile,
  brokerAccount,
  onClose,
  onProfileUpdate
}: {
  user: any;
  profile: any;
  brokerAccount: any;
  onClose: () => void;
  onProfileUpdate: () => void;
}) {
  const [username, setUsername] = useState(profile?.username || '');
  const [saving, setSaving] = useState(false);
  const [showPasswordSection, setShowPasswordSection] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);

  const handleSave = async () => {
    if (!username.trim()) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ username: username.trim() })
        .eq('id', user.id);
      
      if (error) throw error;
      toast.success("Profile updated!");
      onProfileUpdate();
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Failed to update profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-surface border border-border-subtle rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border-subtle bg-surface-hover/30">
          <h2 className="text-lg font-bold text-text-primary flex items-center gap-2">
            <User size={20} className="text-brand-cyan" />
            My Profile
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-text-secondary hover:text-text-primary hover:bg-surface-hover transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* User Info */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-2">Username</label>
            <input 
              type="text" 
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Set your username"
              className="w-full bg-background border border-border-subtle rounded-lg px-4 py-2.5 text-sm text-text-primary focus:outline-none focus:border-brand-cyan focus:ring-1 focus:ring-brand-cyan transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-2">Email Address</label>
            <div className="w-full bg-background/50 border border-border-subtle rounded-lg px-4 py-2.5 text-sm text-text-secondary cursor-not-allowed">
              {profile?.email || user?.email}
            </div>
          </div>

          {/* Change Password Accordion */}
          <div className="border border-border-subtle rounded-lg overflow-hidden bg-background/30">
            <button 
              type="button"
              onClick={() => setShowPasswordSection(!showPasswordSection)}
              className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold text-text-primary hover:bg-surface-hover/50 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Lock size={16} className="text-brand-cyan" />
                Change Password
              </span>
              {showPasswordSection ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {showPasswordSection && (
              <div className="p-4 border-t border-border-subtle bg-background/50 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-text-secondary mb-1">New Password</label>
                  <input 
                    type="password" 
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-background border border-border-subtle rounded-lg px-4 py-2 text-sm text-text-primary focus:outline-none focus:border-brand-cyan transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-secondary mb-1">Confirm New Password</label>
                  <input 
                    type="password" 
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-background border border-border-subtle rounded-lg px-4 py-2 text-sm text-text-primary focus:outline-none focus:border-brand-cyan transition-colors"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (newPassword.length < 6) {
                      toast.error("Password must be at least 6 characters.");
                      return;
                    }
                    if (newPassword !== confirmPassword) {
                      toast.error("Passwords do not match.");
                      return;
                    }
                    setUpdatingPassword(true);
                    try {
                      const { error } = await supabase.auth.updateUser({ password: newPassword });
                      if (error) throw error;
                      toast.success("Password updated successfully!");
                      setNewPassword('');
                      setConfirmPassword('');
                      setShowPasswordSection(false);
                    } catch (err: any) {
                      toast.error(err.message || "Failed to update password");
                    } finally {
                      setUpdatingPassword(false);
                    }
                  }}
                  disabled={updatingPassword || !newPassword || !confirmPassword}
                  className="w-full bg-white/5 border border-white/10 hover:bg-brand-cyan/20 hover:border-brand-cyan/30 text-brand-cyan font-bold py-2 rounded-lg text-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {updatingPassword ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            )}
          </div>

          <hr className="border-border-subtle" />

          {/* MT5 Info */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-brand-cyan mb-3 flex items-center gap-2">
              <Shield size={14} /> Connected MT5 Account
            </label>
            
            {brokerAccount ? (
              <div className="bg-brand-cyan/5 border border-brand-cyan/20 rounded-xl p-4 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-text-secondary">Login ID</span>
                  <span className="text-sm font-mono font-bold text-text-primary">{brokerAccount.mt5_login}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-text-secondary">Server</span>
                  <span className="text-sm font-medium text-text-primary">{brokerAccount.server}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-text-secondary">Status</span>
                  {brokerAccount.verified ? (
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border border-status-success/30 bg-status-success/10 text-status-success">Verified</span>
                  ) : (
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border border-status-warning/30 bg-status-warning/10 text-status-warning">Pending</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-surface-hover border border-border-subtle rounded-xl p-4 text-center">
                <span className="text-sm text-text-secondary">No MT5 account connected yet.</span>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-5 border-t border-border-subtle bg-surface-hover/30 flex justify-end gap-3">
          <button 
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-semibold text-text-secondary hover:text-text-primary hover:bg-surface-hover transition-colors"
          >
            Cancel
          </button>
          <button 
            onClick={handleSave}
            disabled={saving || !username.trim()}
            className="flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-bold bg-brand-cyan text-background hover:bg-brand-cyan-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save size={16} />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}
