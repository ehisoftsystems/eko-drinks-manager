import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Trash2,
  Receipt,
  Calendar,
  AlertCircle,
} from 'lucide-react';
import {
  ActiveSession,
  AppDatabase,
  Expense,
  ExpenseCategory,
} from '../../types';
import {
  formatCurrency,
  formatDateTime,
  generateId,
} from '../../utils/formatters';
import { getPermissions } from '../../utils/permissions';
import { ThemeTokens } from '../../utils/theme';
import { Modal } from '../common/Modal';

interface ExpensesModuleProps {
  db: AppDatabase;
  session: ActiveSession;
  theme: ThemeTokens;
  onAddExpense: (expense: Expense) => { ok: boolean; error?: string };
  onDeleteExpense: (expenseId: string) => { ok: boolean; error?: string };
  notify: (
    type: 'success' | 'error' | 'info',
    title: string,
    description?: string
  ) => void;
}

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Generator Fuel & Diesel',
  'Electricity & Utilities',
  'Staff Salaries & Wages',
  'Shop Rent & Levies',
  'Transport & Offloading',
  'POS & Bank Charges',
  'Maintenance & Repairs',
  'Other Expense',
];

export const ExpensesModule: React.FC<ExpensesModuleProps> = ({
  db,
  session,
  theme,
  onAddExpense,
  onDeleteExpense,
  notify,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [category, setCategory] = useState<ExpenseCategory>(
    'Generator Fuel & Diesel'
  );
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<
    'Cash' | 'Bank Transfer' | 'POS Terminal'
  >('Cash');
  const [reference, setReference] = useState('');
  const [expenseDate, setExpenseDate] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [formError, setFormError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);

  const perms = getPermissions(session.role);
  const c = db.businessDetails.currencySymbol;
  const expenses = db.expenses ?? [];

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...expenses]
      .filter((e) => {
        if (categoryFilter !== 'all' && e.category !== categoryFilter) {
          return false;
        }
        const day = e.date.slice(0, 10);
        if (dateFrom && day < dateFrom) return false;
        if (dateTo && day > dateTo) return false;
        if (!q) return true;
        return (
          e.description.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          e.reference.toLowerCase().includes(q) ||
          e.recordedBy.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [expenses, search, categoryFilter, dateFrom, dateTo]);

  const summary = useMemo(() => {
    const monthPrefix = new Date().toISOString().slice(0, 7);
    const filteredTotal = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);
    const monthTotal = expenses
      .filter((e) => e.date.slice(0, 7) === monthPrefix)
      .reduce((sum, e) => sum + e.amount, 0);

    const byCategory = new Map<string, number>();
    for (const e of filteredExpenses) {
      byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount);
    }
    const topCategoryEntry = Array.from(byCategory.entries()).sort(
      (a, b) => b[1] - a[1]
    )[0];

    return {
      filteredTotal,
      monthTotal,
      count: filteredExpenses.length,
      topCategoryName: topCategoryEntry?.[0] ?? 'None',
      topCategoryValue: topCategoryEntry?.[1] ?? 0,
    };
  }, [expenses, filteredExpenses]);

  const openModal = () => {
    if (!perms.canManageExpenses) {
      notify(
        'error',
        'Permission denied',
        'Only Admin or Manager can record operating expenses.'
      );
      return;
    }
    setCategory('Generator Fuel & Diesel');
    setDescription('');
    setAmount('');
    setPaymentMethod('Cash');
    setReference('');
    setExpenseDate(new Date().toISOString().slice(0, 16));
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Enter a valid expense amount greater than 0.');
      return;
    }
    if (!description.trim()) {
      setFormError('Provide a short description for this expense.');
      return;
    }

    const isoDate = expenseDate
      ? new Date(expenseDate).toISOString()
      : new Date().toISOString();

    const newExpense: Expense = {
      id: generateId('exp'),
      date: isoDate,
      category,
      description: description.trim(),
      amount: Math.round(numericAmount * 100) / 100,
      paymentMethod,
      reference: reference.trim(),
      recordedBy: session.fullName,
    };

    const res = onAddExpense(newExpense);
    if (!res.ok) {
      setFormError(res.error || 'Could not save expense.');
      return;
    }

    setModalOpen(false);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const res = onDeleteExpense(deleteTarget.id);
    if (!res.ok) {
      notify('error', 'Delete failed', res.error);
    }
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Operating Expenses</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track fuel, power, transport, salaries, and shop overheads to calculate true Net Profit.
          </p>
        </div>
        {perms.canManageExpenses && (
          <button
            type="button"
            onClick={openModal}
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
          >
            <Plus className="w-4 h-4" />
            Record Expense
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            Filtered Total
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {formatCurrency(summary.filteredTotal, c)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {summary.count} expense {summary.count === 1 ? 'entry' : 'entries'}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            This Month Outflow
          </p>
          <p className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">
            {formatCurrency(summary.monthTotal, c)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Deducted from Gross Profit
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:col-span-2">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            Highest Expense Category (Filtered)
          </p>
          <p className="text-lg font-bold text-slate-900 mt-1 truncate">
            {summary.topCategoryName}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {formatCurrency(summary.topCategoryValue, c)} in selected range
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search description, ref, staff..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none"
          >
            <option value="all">All Categories</option>
            {EXPENSE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Filter from date"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Filter to date"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            {(dateFrom || dateTo || categoryFilter !== 'all' || search) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('all');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 rounded-lg whitespace-nowrap shrink-0"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {filteredExpenses.length === 0 ? (
          <div className="p-10 text-center">
            <Receipt className="w-9 h-9 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">
              No operating expenses found
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Record fuel, salaries, utilities, or transport costs to see true Net Profit in Financial Reports.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Channel & Ref</th>
                  <th className="py-3 px-4">Recorded By</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  {perms.canDeleteProtectedRecords && (
                    <th className="py-3 px-4 text-right">Action</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {formatDateTime(exp.date)}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {exp.category}
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-xs">
                      {exp.description}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {exp.paymentMethod}
                      {exp.reference ? ` · ${exp.reference}` : ''}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {exp.recordedBy}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-rose-700 tabular-nums whitespace-nowrap">
                      {formatCurrency(exp.amount, c)}
                    </td>
                    {perms.canDeleteProtectedRecords && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(exp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg"
                          aria-label={`Delete expense ${exp.description}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Expense Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Operating Expense"
        subtitle="Expenses reduce Net Profit in Financial Reports without altering inventory counts."
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Expense Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Amount ({c})
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setFormError('');
                }}
                placeholder="e.g. 25000"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Description / Narration
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                setFormError('');
              }}
              placeholder="e.g. 25L diesel for cold-room generator"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(
                    e.target.value as 'Cash' | 'Bank Transfer' | 'POS Terminal'
                  )
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="POS Terminal">POS Terminal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reference (Optional)
              </label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Receipt / Transfer Ref"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Date & Time
              </label>
              <input
                type="datetime-local"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {formError && (
            <div className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-2 text-sm font-semibold rounded-lg ${theme.primaryBtn}`}
            >
              Save Expense
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Operating Expense"
        size="sm"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Remove <strong>{deleteTarget.category}</strong> (
              {formatCurrency(deleteTarget.amount, c)}) — "{deleteTarget.description}"?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
              >
                Delete Expense
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
