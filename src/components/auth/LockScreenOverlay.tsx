import React, { useState } from 'react';
import { Lock, LogOut, ShieldCheck, AlertCircle } from 'lucide-react';
import { ActiveSession, StaffAccount } from '../../types';
import { ThemeTokens } from '../../utils/theme';

interface LockScreenOverlayProps {
  businessName: string;
  theme: ThemeTokens;
  session: ActiveSession;
  staffAccount?: StaffAccount;
  onUnlock: (password: string) => { ok: boolean; error?: string };
  onSwitchUser: () => void;
}

export const LockScreenOverlay: React.FC<LockScreenOverlayProps> = ({
  businessName,
  theme,
  session,
  staffAccount,
  onUnlock,
  onSwitchUser,
}) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onUnlock(password);
    if (!res.ok) {
      setError(res.error || 'Incorrect password.');
    } else {
      setPassword('');
      setError('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-screen-title"
    >
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
        <div className="bg-slate-900 px-6 py-5 text-white flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <h2
              id="lock-screen-title"
              className="text-base font-bold truncate"
            >
              Session Locked
            </h2>
            <p className="text-xs text-slate-300 truncate">{businessName}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Signed in as</p>
              <p className="text-sm font-semibold text-slate-900 truncate">
                {session.fullName}
              </p>
              <p className="text-xs text-slate-500">
                @{session.username} · {session.role}
              </p>
            </div>
            <ShieldCheck className="w-5 h-5 text-slate-400 shrink-0" />
          </div>

          <p className="text-xs text-slate-600">
            Enter your password to resume work. Unsaved items in your register remain intact.
          </p>

          <div>
            <label
              htmlFor="lock-password-input"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Staff Password
            </label>
            <input
              id="lock-password-input"
              type="password"
              autoFocus
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder="Enter password to unlock"
              className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 ${theme.primaryRing}`}
            />
          </div>

          {session.isDemoSession && staffAccount?.password && (
            <button
              type="button"
              onClick={() => {
                setPassword(staffAccount.password);
                setError('');
              }}
              className="text-xs text-slate-500 hover:text-slate-800 underline"
            >
              Demo mode: auto-fill demo password
            </button>
          )}

          {error && (
            <div className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={onSwitchUser}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Switch User
            </button>
            <button
              type="submit"
              className={`px-4 py-2 text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
            >
              Unlock Register
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
