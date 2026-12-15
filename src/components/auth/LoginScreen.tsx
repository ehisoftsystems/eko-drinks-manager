import React, { useState } from 'react';
import {
  Wine,
  Lock,
  User,
  ShieldCheck,
  AlertCircle,
  ArrowRight,
  Building2,
} from 'lucide-react';
import { AppDatabase, StaffAccount } from '../../types';
import { getThemeTokens } from '../../utils/theme';
import { PWAInstallButton } from '../common/PWAInstallButton';

interface LoginScreenProps {
  db: AppDatabase;
  onLogin: (account: StaffAccount) => void;
  onInitializeProduction: (params: {
    businessName: string;
    address: string;
    phone: string;
    email: string;
    adminFullName: string;
    adminUsername: string;
    adminPassword: string;
  }) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  db,
  onLogin,
  onInitializeProduction,
}) => {
  const [mode, setMode] = useState<'login' | 'setup_prod'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  // Production setup fields
  const [bizName, setBizName] = useState('');
  const [bizAddress, setBizAddress] = useState('');
  const [bizPhone, setBizPhone] = useState('');
  const [bizEmail, setBizEmail] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminUser, setAdminUser] = useState('admin');
  const [adminPass, setAdminPass] = useState('');

  const theme = getThemeTokens(db.businessDetails.theme);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const found = db.staffAccounts.find(
      (s) =>
        s.username.toLowerCase() === username.trim().toLowerCase() &&
        s.password === password
    );
    if (!found) {
      setError('Invalid username or password. Please check your credentials.');
      return;
    }
    if (!found.active) {
      setError(
        'This staff account has been disabled. Contact your Administrator.'
      );
      return;
    }
    onLogin(found);
  };

  const handleDemoQuickLogin = (demoUser: StaffAccount) => {
    setError('');
    onLogin(demoUser);
  };

  const handleSetupProd = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!bizName.trim() || !adminName.trim() || !adminUser.trim() || adminPass.length < 6) {
      setError(
        'Please enter Business Name, Admin Full Name, Username, and a password of at least 6 characters.'
      );
      return;
    }
    onInitializeProduction({
      businessName: bizName,
      address: bizAddress,
      phone: bizPhone,
      email: bizEmail,
      adminFullName: adminName,
      adminUsername: adminUser,
      adminPassword: adminPass,
    });
  };

  const demoAccounts = db.isDemoData
    ? db.staffAccounts.filter((a) => a.isDemo && a.active)
    : [];

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Brand Panel */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-7 flex flex-col justify-between text-slate-100">
          <div>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center">
                <Wine className={`w-5 h-5 ${theme.sidebarAccent}`} />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight text-white">
                  Eko Drinks Manager
                </h1>
                <p className="text-xs text-slate-400">
                  {theme.brandTitle} Edition
                </p>
              </div>
            </div>

            <h2 className="mt-8 text-2xl font-bold text-white leading-snug">
              {db.businessDetails.name}
            </h2>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              Complete point-of-sale, crate-and-bottle stock tracking, customer
              instalment collections, and financial reporting for Nigerian
              drinks depots and retail outlets.
            </p>

            {db.isDemoData ? (
              <div className="mt-6 p-3.5 rounded-xl bg-amber-950/50 border border-amber-800/60 text-amber-200 text-xs leading-relaxed">
                <p className="font-semibold text-amber-100">
                  DEMO DATA Workspace Active
                </p>
                <p className="mt-1">
                  Sample Nigerian beverage inventory, invoices, and demo staff
                  accounts are loaded for preview. You can switch to a clean
                  production business workspace at any time.
                </p>
              </div>
            ) : (
              <div className="mt-6 p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-800/60 text-emerald-200 text-xs leading-relaxed">
                <p className="font-semibold text-emerald-100">
                  Production Workspace Active
                </p>
                <p className="mt-1">
                  Live business records only. Demonstration login shortcuts are
                  disabled.
                </p>
              </div>
            )}
          </div>

          <div className="mt-8 pt-5 border-t border-slate-800 flex flex-wrap items-end justify-between gap-3 text-xs text-slate-400">
            <div className="space-y-1">
              <p>{db.businessDetails.address}</p>
              {db.businessDetails.phone && <p>{db.businessDetails.phone}</p>}
            </div>
            <PWAInstallButton variant="login" />
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-7 sm:p-8 flex flex-col justify-between">
          {mode === 'login' ? (
            <div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Staff Sign In
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Enter your assigned staff username and password.
                  </p>
                </div>
                {db.isDemoData && (
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setMode('setup_prod');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    Start Production Setup
                  </button>
                )}
              </div>

              {error && (
                <div className="mt-4 flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="login-username"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Username
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-username"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Enter username"
                      className={`w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 ${theme.primaryRing}`}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className={`w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 ${theme.primaryRing}`}
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-lg transition-colors ${theme.primaryBtn}`}
                >
                  Sign In to Workspace
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              {db.isDemoData && demoAccounts.length > 0 && (
                <div className="mt-7 pt-5 border-t border-slate-200">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <p className="text-xs font-semibold text-slate-700">
                      DEMO DATA Quick Access (Development & Preview Only)
                    </p>
                    <span className="text-[11px] font-medium text-amber-700">
                      Sample Accounts
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {demoAccounts.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => handleDemoQuickLogin(acc)}
                        className="text-left p-3 rounded-lg border border-slate-200 hover:border-slate-400 hover:bg-slate-50 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-900">
                            {acc.role}
                          </span>
                          <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                        </div>
                        <p className="text-[11px] font-mono text-slate-600 mt-1">
                          {acc.username} / {acc.password}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Initialize Production Business
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Clears all DEMO DATA and creates a clean live database.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setMode('login');
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
                >
                  Back to Sign In
                </button>
              </div>

              {error && (
                <div className="mt-4 flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSetupProd} className="mt-5 space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Business Name *
                    </label>
                    <input
                      type="text"
                      value={bizName}
                      onChange={(e) => setBizName(e.target.value)}
                      placeholder="e.g. Victoria Island Drinks Depot"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      value={bizPhone}
                      onChange={(e) => setBizPhone(e.target.value)}
                      placeholder="+234 803 ..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Business Address
                    </label>
                    <input
                      type="text"
                      value={bizAddress}
                      onChange={(e) => setBizAddress(e.target.value)}
                      placeholder="Shop address, Lagos"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Business Email
                    </label>
                    <input
                      type="email"
                      value={bizEmail}
                      onChange={(e) => setBizEmail(e.target.value)}
                      placeholder="sales@yourbusiness.ng"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Admin Full Name *
                    </label>
                    <input
                      type="text"
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      placeholder="Owner Name"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Admin Username *
                    </label>
                    <input
                      type="text"
                      value={adminUser}
                      onChange={(e) => setAdminUser(e.target.value)}
                      placeholder="admin"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Admin Password *
                    </label>
                    <input
                      type="password"
                      value={adminPass}
                      onChange={(e) => setAdminPass(e.target.value)}
                      placeholder="Min 6 chars"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className={`w-full py-2.5 px-4 text-sm font-semibold rounded-lg transition-colors ${theme.primaryBtn}`}
                >
                  Create Clean Production Workspace
                </button>
              </form>
            </div>
          )}

          <p className="mt-6 text-[11px] text-slate-400">
            Session is stored in sessionStorage; business ledger persists in browser localStorage.
          </p>
        </div>
      </div>
    </div>
  );
};
