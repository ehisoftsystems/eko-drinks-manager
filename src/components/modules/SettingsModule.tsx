import React, { useEffect, useState } from 'react';
import {
  Building2,
  Tags,
  Users,
  History,
  Plus,
  Trash2,
  Edit2,
  Upload,
  Check,
} from 'lucide-react';
import {
  ActiveSession,
  AppDatabase,
  BusinessDetails,
  StaffAccount,
  ThemeId,
  UserRole,
} from '../../types';
import { formatDateTime, generateId } from '../../utils/formatters';
import { getPermissions } from '../../utils/permissions';
import { ThemeTokens } from '../../utils/theme';
import { Modal } from '../common/Modal';

interface SettingsModuleProps {
  db: AppDatabase;
  session: ActiveSession;
  theme: ThemeTokens;
  onUpdateBusiness: (details: BusinessDetails) => void;
  onUpdateCategoriesAndUnits: (params: {
    categories: string[];
    singleUnits: string[];
    packageUnits: string[];
  }) => void;
  onSaveStaff: (staff: StaffAccount, isNew: boolean) => void;
  onDeleteStaff: (staffId: string) => void;
  onSwitchToCleanProduction: (params: {
    businessName: string;
    address: string;
    phone: string;
    email: string;
    adminFullName: string;
    adminUsername: string;
    adminPassword: string;
  }) => void;
  notify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

type SettingsTab = 'business' | 'categories' | 'staff' | 'audit';

export const SettingsModule: React.FC<SettingsModuleProps> = ({
  db,
  session,
  theme,
  onUpdateBusiness,
  onUpdateCategoriesAndUnits,
  onSaveStaff,
  onDeleteStaff,
  onSwitchToCleanProduction,
  notify,
}) => {
  const [tab, setTab] = useState<SettingsTab>('business');

  // Business form state
  const [bizName, setBizName] = useState(db.businessDetails.name);
  const [bizAddress, setBizAddress] = useState(db.businessDetails.address);
  const [bizPhone, setBizPhone] = useState(db.businessDetails.phone);
  const [bizEmail, setBizEmail] = useState(db.businessDetails.email);
  const [currencySymbol, setCurrencySymbol] = useState(
    db.businessDetails.currencySymbol
  );
  const [selectedTheme, setSelectedTheme] = useState<ThemeId>(
    db.businessDetails.theme
  );
  const [idleLockMinutes, setIdleLockMinutes] = useState<number>(
    db.businessDetails.idleLockMinutes ?? 15
  );

  useEffect(() => {
    setBizName(db.businessDetails.name);
    setBizAddress(db.businessDetails.address);
    setBizPhone(db.businessDetails.phone);
    setBizEmail(db.businessDetails.email);
    setCurrencySymbol(db.businessDetails.currencySymbol);
    setSelectedTheme(db.businessDetails.theme);
    setIdleLockMinutes(db.businessDetails.idleLockMinutes ?? 15);
  }, [db.businessDetails]);

  // Categories & units state
  const [newCategory, setNewCategory] = useState('');
  const [newSingleUnit, setNewSingleUnit] = useState('');
  const [newPackageUnit, setNewPackageUnit] = useState('');

  // Staff modal state
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffAccount | null>(null);
  const [staffName, setStaffName] = useState('');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<UserRole>('Cashier');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffAvatar, setStaffAvatar] = useState('');
  const [staffActive, setStaffActive] = useState(true);

  // Switch from Demo Data to Production modal
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [prodAdminName, setProdAdminName] = useState('');
  const [prodAdminUser, setProdAdminUser] = useState('admin');
  const [prodAdminPass, setProdAdminPass] = useState('');

  const [auditFilter, setAuditFilter] = useState('');

  const perms = getPermissions(session.role);

  const handleSaveBusiness = (e: React.FormEvent) => {
    e.preventDefault();
    if (!perms.canEditBusinessSettings) {
      notify('error', 'Permission Denied', 'Only Administrators can update business settings.');
      return;
    }
    onUpdateBusiness({
      name: bizName.trim() || 'Eko Drinks Manager',
      address: bizAddress.trim(),
      phone: bizPhone.trim(),
      email: bizEmail.trim(),
      currencySymbol: currencySymbol.trim() || '₦',
      theme: selectedTheme,
      idleLockMinutes,
    });
  };

  const handleAddCategory = () => {
    const val = newCategory.trim();
    if (!val) return;
    if (db.categories.some((c) => c.toLowerCase() === val.toLowerCase())) {
      notify('error', 'Duplicate Category', `"${val}" already exists.`);
      return;
    }
    onUpdateCategoriesAndUnits({
      categories: [...db.categories, val],
      singleUnits: db.singleUnits,
      packageUnits: db.packageUnits,
    });
    setNewCategory('');
  };

  const handleRemoveCategory = (cat: string) => {
    if (db.inventory.some((i) => i.category === cat)) {
      notify('error', 'Category In Use', `Products are still assigned to "${cat}".`);
      return;
    }
    onUpdateCategoriesAndUnits({
      categories: db.categories.filter((c) => c !== cat),
      singleUnits: db.singleUnits,
      packageUnits: db.packageUnits,
    });
  };

  const handleAddSingleUnit = () => {
    const val = newSingleUnit.trim();
    if (!val) return;
    if (db.singleUnits.some((u) => u.toLowerCase() === val.toLowerCase())) return;
    onUpdateCategoriesAndUnits({
      categories: db.categories,
      singleUnits: [...db.singleUnits, val],
      packageUnits: db.packageUnits,
    });
    setNewSingleUnit('');
  };

  const handleRemoveSingleUnit = (u: string) => {
    if (db.inventory.some((i) => i.unit === u)) {
      notify('error', 'Unit In Use', `Products are still using "${u}".`);
      return;
    }
    onUpdateCategoriesAndUnits({
      categories: db.categories,
      singleUnits: db.singleUnits.filter((x) => x !== u),
      packageUnits: db.packageUnits,
    });
  };

  const handleAddPackageUnit = () => {
    const val = newPackageUnit.trim();
    if (!val) return;
    if (db.packageUnits.some((u) => u.toLowerCase() === val.toLowerCase())) return;
    onUpdateCategoriesAndUnits({
      categories: db.categories,
      singleUnits: db.singleUnits,
      packageUnits: [...db.packageUnits, val],
    });
    setNewPackageUnit('');
  };

  const handleRemovePackageUnit = (u: string) => {
    if (db.inventory.some((i) => i.packageUnit === u)) {
      notify('error', 'Package Unit In Use', `Products are still using "${u}".`);
      return;
    }
    onUpdateCategoriesAndUnits({
      categories: db.categories,
      singleUnits: db.singleUnits,
      packageUnits: db.packageUnits.filter((x) => x !== u),
    });
  };

  const openAddStaffModal = () => {
    setEditingStaff(null);
    setStaffName('');
    setStaffUsername('');
    setStaffPassword('');
    setStaffRole('Cashier');
    setStaffPhone('');
    setStaffEmail('');
    setStaffAvatar('');
    setStaffActive(true);
    setStaffModalOpen(true);
  };

  const openEditStaffModal = (s: StaffAccount) => {
    setEditingStaff(s);
    setStaffName(s.fullName);
    setStaffUsername(s.username);
    setStaffPassword(s.password);
    setStaffRole(s.role);
    setStaffPhone(s.phone);
    setStaffEmail(s.email);
    setStaffAvatar(s.avatarUrl || '');
    setStaffActive(s.active);
    setStaffModalOpen(true);
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setStaffAvatar(String(reader.result || ''));
    };
    reader.readAsDataURL(file);
  };

  const handleSaveStaffForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffName.trim() || !staffUsername.trim() || !staffPassword) {
      notify('error', 'Missing Fields', 'Name, username, and password are required.');
      return;
    }
    const duplicateUser = db.staffAccounts.some(
      (s) =>
        s.username.toLowerCase() === staffUsername.trim().toLowerCase() &&
        s.id !== editingStaff?.id
    );
    if (duplicateUser) {
      notify('error', 'Duplicate Username', 'That username is already assigned.');
      return;
    }

    if (
      editingStaff &&
      editingStaff.id === session.userId &&
      (!staffActive || staffRole !== 'Admin')
    ) {
      notify(
        'error',
        'Safety Guard',
        'You cannot disable your own active Administrator account or downgrade your own role.'
      );
      return;
    }

    const payload: StaffAccount = {
      id: editingStaff?.id ?? generateId('usr'),
      fullName: staffName.trim(),
      username: staffUsername.trim(),
      password: staffPassword,
      role: staffRole,
      phone: staffPhone.trim(),
      email: staffEmail.trim(),
      avatarUrl: staffAvatar || undefined,
      active: staffActive,
      isDemo: db.isDemoData ? editingStaff?.isDemo ?? false : false,
      createdAt: editingStaff?.createdAt ?? new Date().toISOString(),
    };

    onSaveStaff(payload, !editingStaff);
    setStaffModalOpen(false);
  };

  const handleTryDeleteStaff = (s: StaffAccount) => {
    if (s.id === session.userId) {
      notify('error', 'Action Blocked', 'You cannot delete your own logged-in account.');
      return;
    }
    const remainingActiveAdmins = db.staffAccounts.filter(
      (a) => a.id !== s.id && a.role === 'Admin' && a.active
    );
    if (remainingActiveAdmins.length === 0) {
      notify('error', 'Action Blocked', 'At least one active Administrator must remain.');
      return;
    }
    onDeleteStaff(s.id);
  };

  const handleConfirmSwitchToProd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodAdminName.trim() || !prodAdminUser.trim() || prodAdminPass.length < 6) {
      notify('error', 'Invalid Credentials', 'Enter name, username, and min 6-char password.');
      return;
    }
    onSwitchToCleanProduction({
      businessName: bizName,
      address: bizAddress,
      phone: bizPhone,
      email: bizEmail,
      adminFullName: prodAdminName,
      adminUsername: prodAdminUser,
      adminPassword: prodAdminPass,
    });
    setProdModalOpen(false);
  };

  const filteredLogs = db.auditLogs.filter((l) => {
    const q = auditFilter.trim().toLowerCase();
    return (
      !q ||
      l.user.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      l.module.toLowerCase().includes(q) ||
      l.details.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('business')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              tab === 'business'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Business Profile & Theme
          </button>
          <button
            type="button"
            onClick={() => setTab('categories')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              tab === 'categories'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Tags className="w-3.5 h-3.5" />
            Categories & Units
          </button>
          <button
            type="button"
            onClick={() => setTab('staff')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              tab === 'staff'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Staff Accounts
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              tab === 'audit'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Audit Logs ({db.auditLogs.length})
          </button>
        </div>

        {db.isDemoData && perms.canRestoreDatabase && (
          <button
            type="button"
            onClick={() => setProdModalOpen(true)}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0"
          >
            Clear Demo Data & Go Live
          </button>
        )}
      </div>

      {/* Tab 1: Business Profile & Theme */}
      {tab === 'business' && (
        <form
          onSubmit={handleSaveBusiness}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 max-w-3xl"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Business Name
              </label>
              <input
                type="text"
                value={bizName}
                onChange={(e) => setBizName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Currency Symbol
              </label>
              <input
                type="text"
                value={currencySymbol}
                onChange={(e) => setCurrencySymbol(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Phone Number
              </label>
              <input
                type="text"
                value={bizPhone}
                onChange={(e) => setBizPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Email Address
              </label>
              <input
                type="email"
                value={bizEmail}
                onChange={(e) => setBizEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Shop / Depot Address
              </label>
              <input
                type="text"
                value={bizAddress}
                onChange={(e) => setBizAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Auto-Lock Idle Screen Timeout
              </label>
              <select
                value={idleLockMinutes}
                onChange={(e) => setIdleLockMinutes(Number(e.target.value))}
                className="w-full sm:w-72 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value={0}>Off (Manual Lock Only)</option>
                <option value={5}>Lock after 5 minutes of inactivity</option>
                <option value={15}>Lock after 15 minutes of inactivity (Recommended)</option>
                <option value={30}>Lock after 30 minutes of inactivity</option>
              </select>
              <p className="text-[11px] text-slate-500 mt-1">
                Protects unattended POS registers without clearing your open cart or active session.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <p className="text-xs font-semibold text-slate-800">
              Application Branding Theme
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSelectedTheme('drinks_man')}
                className={`text-left p-4 rounded-xl border transition-colors ${
                  selectedTheme === 'drinks_man'
                    ? 'border-indigo-600 bg-indigo-50/50'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">
                    Theme A: Drinks Man
                  </span>
                  {selectedTheme === 'drinks_man' && (
                    <Check className="w-4 h-4 text-indigo-600" />
                  )}
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Indigo accent & dark slate executive business management palette.
                </p>
                <div className="mt-2.5 flex gap-1.5">
                  <span className="w-5 h-5 rounded bg-indigo-600 inline-block" />
                  <span className="w-5 h-5 rounded bg-slate-900 inline-block" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedTheme('drinks_biz_invent')}
                className={`text-left p-4 rounded-xl border transition-colors ${
                  selectedTheme === 'drinks_biz_invent'
                    ? 'border-emerald-600 bg-emerald-50/50'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">
                    Theme B: Drinks Biz Invent
                  </span>
                  {selectedTheme === 'drinks_biz_invent' && (
                    <Check className="w-4 h-4 text-emerald-600" />
                  )}
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Emerald green accent & dark slate retail inventory palette.
                </p>
                <div className="mt-2.5 flex gap-1.5">
                  <span className="w-5 h-5 rounded bg-emerald-600 inline-block" />
                  <span className="w-5 h-5 rounded bg-slate-900 inline-block" />
                </div>
              </button>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className={`px-5 py-2.5 text-xs font-semibold rounded-lg ${theme.primaryBtn}`}
            >
              Save Business Settings
            </button>
          </div>
        </form>
      )}

      {/* Tab 2: Categories & Units */}
      {tab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Categories */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Drink Categories ({db.categories.length})
            </h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="New category..."
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={handleAddCategory}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${theme.primaryBtn}`}
              >
                Add
              </button>
            </div>
            <ul className="divide-y divide-slate-100 text-xs">
              {db.categories.map((cat) => (
                <li key={cat} className="py-2 flex items-center justify-between">
                  <span className="text-slate-800">{cat}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCategory(cat)}
                    className="p-1 text-slate-400 hover:text-red-600"
                    title="Remove category"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Single Units */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Single Units ({db.singleUnits.length})
            </h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={newSingleUnit}
                onChange={(e) => setNewSingleUnit(e.target.value)}
                placeholder="e.g. Bottle, Can..."
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={handleAddSingleUnit}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${theme.primaryBtn}`}
              >
                Add
              </button>
            </div>
            <ul className="divide-y divide-slate-100 text-xs">
              {db.singleUnits.map((u) => (
                <li key={u} className="py-2 flex items-center justify-between">
                  <span className="text-slate-800">{u}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveSingleUnit(u)}
                    className="p-1 text-slate-400 hover:text-red-600"
                    title="Remove unit"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Package Units */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Package Units ({db.packageUnits.length})
            </h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={newPackageUnit}
                onChange={(e) => setNewPackageUnit(e.target.value)}
                placeholder="e.g. Crate, Carton..."
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={handleAddPackageUnit}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${theme.primaryBtn}`}
              >
                Add
              </button>
            </div>
            <ul className="divide-y divide-slate-100 text-xs">
              {db.packageUnits.map((u) => (
                <li key={u} className="py-2 flex items-center justify-between">
                  <span className="text-slate-800">{u}</span>
                  <button
                    type="button"
                    onClick={() => handleRemovePackageUnit(u)}
                    className="p-1 text-slate-400 hover:text-red-600"
                    title="Remove package unit"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Tab 3: Staff Accounts */}
      {tab === 'staff' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Staff Accounts & Roles
              </h2>
              <p className="text-xs text-slate-500">
                Create accounts, assign roles, update passwords, and manage access.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddStaffModal}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
            >
              <Plus className="w-4 h-4" />
              Add Staff Account
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left py-3 px-4 font-semibold">Staff Member</th>
                  <th className="text-left py-3 px-4 font-semibold">Username</th>
                  <th className="text-left py-3 px-4 font-semibold">Role</th>
                  <th className="text-left py-3 px-4 font-semibold">Contact</th>
                  <th className="text-left py-3 px-4 font-semibold">Status</th>
                  <th className="text-right py-3 px-4 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.staffAccounts.map((staff) => (
                  <tr key={staff.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        {staff.avatarUrl ? (
                          <img
                            src={staff.avatarUrl}
                            alt={staff.fullName}
                            className="w-8 h-8 rounded-full object-cover border border-slate-200"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 font-bold flex items-center justify-center">
                            {staff.fullName.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="font-semibold text-slate-900">
                            {staff.fullName}
                          </p>
                          {staff.isDemo && (
                            <span className="text-[10px] font-semibold text-amber-700">
                              DEMO ACCOUNT
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">
                      {staff.username}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800">
                      {staff.role}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <p>{staff.phone || '—'}</p>
                      <p className="text-[11px] text-slate-400">{staff.email}</p>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          staff.active ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {staff.active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditStaffModal(staff)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                          title="Edit Staff Account"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTryDeleteStaff(staff)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                          title="Delete Staff Account"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Audit Logs */}
      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">
              System Operational Audit Trail
            </h2>
            <input
              type="text"
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              placeholder="Filter audit logs..."
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg min-w-[220px]"
            />
          </div>
          <div className="overflow-x-auto max-h-[520px]">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left py-2.5 px-4 font-semibold">Timestamp</th>
                  <th className="text-left py-2.5 px-4 font-semibold">User & Role</th>
                  <th className="text-left py-2.5 px-4 font-semibold">Module</th>
                  <th className="text-left py-2.5 px-4 font-semibold">Action</th>
                  <th className="text-left py-2.5 px-4 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(log.date)}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800">
                      {log.user} ({log.role})
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{log.module}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Staff Add/Edit Modal */}
      <Modal
        open={staffModalOpen}
        onClose={() => setStaffModalOpen(false)}
        title={editingStaff ? `Edit ${editingStaff.fullName}` : 'Add Staff Account'}
        size="md"
      >
        <form onSubmit={handleSaveStaffForm} className="space-y-3.5 text-xs">
          <div className="flex items-center gap-4 pb-2">
            {staffAvatar ? (
              <img
                src={staffAvatar}
                alt="Staff avatar preview"
                className="w-14 h-14 rounded-full object-cover border border-slate-200"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-lg font-bold text-slate-500">
                {staffName ? staffName.charAt(0).toUpperCase() : '?'}
              </div>
            )}
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer font-medium text-slate-700">
              <Upload className="w-3.5 h-3.5" />
              Upload Profile Photo
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Role *
              </label>
              <select
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Admin">Admin</option>
                <option value="Manager">Manager</option>
                <option value="Cashier">Cashier</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Username *
              </label>
              <input
                type="text"
                value={staffUsername}
                onChange={(e) => setStaffUsername(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Password *
              </label>
              <input
                type="text"
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Phone
              </label>
              <input
                type="text"
                value={staffPhone}
                onChange={(e) => setStaffPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Email
              </label>
              <input
                type="email"
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={staffActive}
              onChange={(e) => setStaffActive(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span className="font-medium text-slate-700">
              Account Active (permitted to sign in)
            </span>
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setStaffModalOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-2 rounded-lg font-semibold ${theme.primaryBtn}`}
            >
              Save Staff Account
            </button>
          </div>
        </form>
      </Modal>

      {/* Clear Demo Data & Go Live Modal */}
      <Modal
        open={prodModalOpen}
        onClose={() => setProdModalOpen(false)}
        title="Clear DEMO DATA & Initialize Live Business"
        size="sm"
      >
        <form onSubmit={handleConfirmSwitchToProd} className="space-y-3 text-xs">
          <p className="text-slate-600 leading-relaxed">
            This clears all sample drinks, demo customers, sample invoices, and
            demo accounts, creating a clean production database using your
            business details above.
          </p>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Administrator Full Name *
            </label>
            <input
              type="text"
              value={prodAdminName}
              onChange={(e) => setProdAdminName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Admin Username *
            </label>
            <input
              type="text"
              value={prodAdminUser}
              onChange={(e) => setProdAdminUser(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Admin Password (min 6 chars) *
            </label>
            <input
              type="password"
              value={prodAdminPass}
              onChange={(e) => setProdAdminPass(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setProdModalOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-2 rounded-lg font-semibold ${theme.primaryBtn}`}
            >
              Initialize Clean Database
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
