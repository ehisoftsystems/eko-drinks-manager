import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  CreditCard,
  AlertTriangle,
  Receipt,
  CheckCircle2,
  Printer,
} from 'lucide-react';
import {
  ActiveSession,
  AppDatabase,
  Customer,
  PaymentLedgerEntry,
  PaymentMethod,
  Sale,
  UnallocatedPayment,
} from '../../types';
import {
  AgeingBucket,
  getAgeingBucket,
  getInvoiceAgeDays,
  getInvoiceBalance,
  previewPaymentAllocation,
} from '../../utils/calculations';
import { formatCurrency, formatDateOnly, formatDateTime } from '../../utils/formatters';
import { ThemeTokens } from '../../utils/theme';
import { Modal } from '../common/Modal';
import { PaymentReceiptModal } from '../common/PaymentReceiptModal';

interface InstallmentsModuleProps {
  db: AppDatabase;
  session: ActiveSession;
  theme: ThemeTokens;
  preselectedCustomerId?: string | null;
  onClearPreselectedCustomer?: () => void;
  onRecordPayment: (params: {
    customerId: string;
    customerName: string;
    amountReceived: number;
    paymentMethod: PaymentMethod;
    reference: string;
    notes: string;
    targetSaleId?: string;
  }) => {
    receiptNumber: string;
    entries: PaymentLedgerEntry[];
    unallocated: UnallocatedPayment | null;
  };
  onApplyCustomerCredit?: (params: {
    customerId: string;
    targetSaleId?: string;
  }) => {
    ok: boolean;
    error?: string;
    appliedAmount?: number;
    receiptNumber?: string;
  };
  notify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

type InstallmentsTab = 'debts' | 'ledger' | 'ageing';

export const InstallmentsModule: React.FC<InstallmentsModuleProps> = ({
  db,
  theme,
  preselectedCustomerId,
  onClearPreselectedCustomer,
  onRecordPayment,
  onApplyCustomerCredit,
  notify,
}) => {
  const [tab, setTab] = useState<InstallmentsTab>('debts');
  const [ledgerSearch, setLedgerSearch] = useState('');

  // Payment modal state
  const [payingCustomer, setPayingCustomer] = useState<Customer | null>(null);
  const [allocationTarget, setAllocationTarget] = useState<string>('FIFO');
  const [amountInput, setAmountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');

  // Receipt modal state
  const [activeReceipt, setActiveReceipt] = useState<{
    receiptNumber: string;
    entries: PaymentLedgerEntry[];
    unallocated: UnallocatedPayment | null;
  } | null>(null);

  const c = db.businessDetails.currencySymbol;

  // Open payment modal automatically if navigated from Directory Quick Pay
  useEffect(() => {
    if (preselectedCustomerId) {
      const found = db.customers.find((cust) => cust.id === preselectedCustomerId);
      if (found && found.outstandingBalance > 0) {
        setTab('debts');
        openPaymentModal(found);
      }
      onClearPreselectedCustomer?.();
    }
  }, [preselectedCustomerId]);

  const summary = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const monthStr = now.toISOString().slice(0, 7);

    let totalReceivables = 0;
    let overdue90Plus = 0;

    for (const sale of db.sales) {
      const bal = getInvoiceBalance(sale);
      if (bal > 0) {
        totalReceivables += bal;
        if (getInvoiceAgeDays(sale.date, now) > 90) {
          overdue90Plus += bal;
        }
      }
    }

    let collectedToday = 0;
    let collectedThisMonth = 0;
    for (const entry of db.paymentLedger) {
      if (entry.date.slice(0, 10) === todayStr) collectedToday += entry.amountApplied;
      if (entry.date.slice(0, 7) === monthStr) collectedThisMonth += entry.amountApplied;
    }

    return {
      totalReceivables,
      collectedToday,
      collectedThisMonth,
      overdue90Plus,
    };
  }, [db.paymentLedger, db.sales]);

  const debtors = useMemo(() => {
    return db.customers
      .filter((cust) => cust.outstandingBalance > 0)
      .map((cust) => {
        const unpaidInvoices = db.sales
          .filter((s) => s.customerId === cust.id && getInvoiceBalance(s) > 0)
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        const oldestAgeDays =
          unpaidInvoices.length > 0
            ? getInvoiceAgeDays(unpaidInvoices[0].date)
            : 0;
        return {
          customer: cust,
          unpaidInvoices,
          oldestAgeDays,
          ageingBucket: getAgeingBucket(oldestAgeDays),
        };
      })
      .sort((a, b) => b.oldestAgeDays - a.oldestAgeDays);
  }, [db.customers, db.sales]);

  const openPaymentModal = (cust: Customer) => {
    setPayingCustomer(cust);
    setAllocationTarget('FIFO');
    setAmountInput('');
    setPaymentMethod('Cash');
    setReference('');
    setNotes('');
  };

  const payingCustomerInvoices = useMemo(() => {
    if (!payingCustomer) return [];
    return db.sales
      .filter((s) => s.customerId === payingCustomer.id && getInvoiceBalance(s) > 0)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [db.sales, payingCustomer]);

  const livePreview = useMemo(() => {
    if (!payingCustomer) return null;
    const amt = Math.max(0, parseFloat(amountInput) || 0);
    return previewPaymentAllocation(
      payingCustomer.id,
      amt,
      db.sales,
      allocationTarget
    );
  }, [allocationTarget, amountInput, db.sales, payingCustomer]);

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingCustomer) return;
    const amt = parseFloat(amountInput) || 0;
    if (amt <= 0) {
      notify('error', 'Invalid Amount', 'Enter a payment amount greater than zero.');
      return;
    }

    const result = onRecordPayment({
      customerId: payingCustomer.id,
      customerName: payingCustomer.name,
      amountReceived: amt,
      paymentMethod,
      reference: reference.trim() || `PAY-${Date.now().toString().slice(-5)}`,
      notes: notes.trim(),
      targetSaleId: allocationTarget,
    });

    setPayingCustomer(null);
    setActiveReceipt(result);
  };

  const filteredLedger = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return db.paymentLedger.filter(
      (e) =>
        !q ||
        e.customerName.toLowerCase().includes(q) ||
        e.invoiceNumber.toLowerCase().includes(q) ||
        e.receiptNumber.toLowerCase().includes(q)
    );
  }, [db.paymentLedger, ledgerSearch]);

  const ageingBuckets = useMemo(() => {
    const order: AgeingBucket[] = [
      '0–30 days',
      '31–60 days',
      '61–90 days',
      'Over 90 days',
    ];
    const groups: Record<
      AgeingBucket,
      { total: number; invoices: Array<{ sale: Sale; balance: number; ageDays: number }> }
    > = {
      '0–30 days': { total: 0, invoices: [] },
      '31–60 days': { total: 0, invoices: [] },
      '61–90 days': { total: 0, invoices: [] },
      'Over 90 days': { total: 0, invoices: [] },
    };

    for (const sale of db.sales) {
      const bal = getInvoiceBalance(sale);
      if (bal <= 0) continue;
      const ageDays = getInvoiceAgeDays(sale.date);
      const bucket = getAgeingBucket(ageDays);
      groups[bucket].total += bal;
      groups[bucket].invoices.push({ sale, balance: bal, ageDays });
    }

    return order.map((bucket) => ({
      bucket,
      ...groups[bucket],
    }));
  }, [db.sales]);

  const handleOpenReceiptFromLedger = (receiptNumber: string) => {
    const entries = db.paymentLedger.filter(
      (e) => e.receiptNumber === receiptNumber
    );
    const unallocated =
      db.unallocatedPayments.find((u) => u.receiptNumber === receiptNumber) ??
      null;
    setActiveReceipt({ receiptNumber, entries, unallocated });
  };

  return (
    <div className="space-y-5">
      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total Receivables</p>
          <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
            {formatCurrency(summary.totalReceivables, c)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {debtors.length} customers with open balances
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Collected Today</p>
          <p className="mt-1.5 text-xl font-bold text-emerald-700 tabular-nums">
            {formatCurrency(summary.collectedToday, c)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Instalments applied today
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Collected This Month</p>
          <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
            {formatCurrency(summary.collectedThisMonth, c)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Receivables recovered this month
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Overdue 90+ Days</p>
          <p
            className={`mt-1.5 text-xl font-bold tabular-nums ${
              summary.overdue90Plus > 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {formatCurrency(summary.overdue90Plus, c)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            High-priority ageing debt
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('debts')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'debts'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            A. Customer Debts ({debtors.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'ledger'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            B. Payment Ledger ({db.paymentLedger.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('ageing')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'ageing'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            C. Ageing Report
          </button>
        </div>

        {tab === 'ledger' && (
          <div className="relative min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={ledgerSearch}
              onChange={(e) => setLedgerSearch(e.target.value)}
              placeholder="Search customer, invoice, or receipt..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        )}
      </div>

      {/* Tab A: Customer Debts */}
      {tab === 'debts' && (
        <div className="space-y-4">
          {debtors.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <p className="mt-2 text-sm font-semibold text-slate-900">
                Zero Outstanding Customer Debts
              </p>
              <p className="text-xs text-slate-500 mt-1">
                All customer invoices are currently settled in full.
              </p>
            </div>
          ) : (
            debtors.map(({ customer, unpaidInvoices, oldestAgeDays, ageingBucket }) => (
              <div
                key={customer.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {customer.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {customer.phone} · Oldest invoice: {oldestAgeDays} days (
                      <span
                        className={
                          oldestAgeDays > 90
                            ? 'text-red-600 font-semibold'
                            : 'text-slate-700 font-medium'
                        }
                      >
                        {ageingBucket}
                      </span>
                      )
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    {(customer.advanceCredit ?? 0) > 0 && (
                      <div className="sm:text-right">
                        <p className="text-[11px] text-indigo-600">Advance Credit</p>
                        <p className="text-sm font-bold text-indigo-700 tabular-nums">
                          {formatCurrency(customer.advanceCredit!, c)}
                        </p>
                      </div>
                    )}
                    <div className="sm:text-right">
                      <p className="text-[11px] text-slate-500">Total Outstanding</p>
                      <p className="text-base font-bold text-red-600 tabular-nums">
                        {formatCurrency(customer.outstandingBalance, c)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openPaymentModal(customer)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      Record Payment
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-100">
                        <th className="text-left py-2 font-semibold">Invoice #</th>
                        <th className="text-left py-2 font-semibold">Invoice Date</th>
                        <th className="text-right py-2 font-semibold">Age</th>
                        <th className="text-right py-2 font-semibold">Invoice Total</th>
                        <th className="text-right py-2 font-semibold">Paid So Far</th>
                        <th className="text-right py-2 font-semibold">Balance Due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {unpaidInvoices.map((inv) => {
                        const bal = getInvoiceBalance(inv);
                        const age = getInvoiceAgeDays(inv.date);
                        return (
                          <tr key={inv.id}>
                            <td className="py-2 font-mono font-medium text-slate-900">
                              {inv.invoiceNumber}
                            </td>
                            <td className="py-2 text-slate-600">
                              {formatDateOnly(inv.date)}
                            </td>
                            <td className="py-2 text-right tabular-nums text-slate-600">
                              {age}d ({getAgeingBucket(age)})
                            </td>
                            <td className="py-2 text-right tabular-nums">
                              {formatCurrency(inv.totalAmount, c)}
                            </td>
                            <td className="py-2 text-right tabular-nums text-emerald-700">
                              {formatCurrency(inv.amountPaid, c)}
                            </td>
                            <td className="py-2 text-right font-semibold tabular-nums text-red-600">
                              {formatCurrency(bal, c)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab B: Payment Ledger */}
      {tab === 'ledger' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredLedger.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500">
                No payment ledger entries match your search.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="text-left py-3 px-4 font-semibold">Receipt #</th>
                      <th className="text-left py-3 px-4 font-semibold">Date</th>
                      <th className="text-left py-3 px-4 font-semibold">Customer</th>
                      <th className="text-left py-3 px-4 font-semibold">Invoice #</th>
                      <th className="text-right py-3 px-4 font-semibold">Bal Before</th>
                      <th className="text-right py-3 px-4 font-semibold">Applied</th>
                      <th className="text-right py-3 px-4 font-semibold">Bal After</th>
                      <th className="text-left py-3 px-4 font-semibold">Method & Staff</th>
                      <th className="text-right py-3 px-4 font-semibold">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLedger.map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                          {entry.receiptNumber}
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {formatDateTime(entry.date)}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {entry.customerName}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700">
                          {entry.invoiceNumber}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-slate-600">
                          {formatCurrency(entry.balanceBefore, c)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-semibold text-emerald-700">
                          {formatCurrency(entry.amountApplied, c)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-medium text-slate-900">
                          {formatCurrency(entry.balanceAfter, c)}
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          <p>{entry.paymentMethod}</p>
                          <p className="text-[11px] text-slate-400">
                            {entry.recordedBy}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenReceiptFromLedger(entry.receiptNumber)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                          >
                            <Printer className="w-3 h-3" />
                            Print
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {db.unallocatedPayments.length > 0 && (
            <div className="bg-white border border-amber-200 rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-bold text-amber-900 inline-flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Overpayment & Unallocated Cash Records (Credited to Customer Account)
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-amber-100 text-slate-500">
                      <th className="text-left py-2 font-semibold">Receipt #</th>
                      <th className="text-left py-2 font-semibold">Customer</th>
                      <th className="text-right py-2 font-semibold">Received</th>
                      <th className="text-right py-2 font-semibold">Allocated</th>
                      <th className="text-right py-2 font-semibold">Saved Credit</th>
                      <th className="text-left py-2 font-semibold">Recorded By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-50">
                    {db.unallocatedPayments.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2 font-mono font-medium">
                          {u.receiptNumber}
                        </td>
                        <td className="py-2">{u.customerName}</td>
                        <td className="py-2 text-right tabular-nums">
                          {formatCurrency(u.totalReceived, c)}
                        </td>
                        <td className="py-2 text-right tabular-nums">
                          {formatCurrency(u.totalAllocated, c)}
                        </td>
                        <td className="py-2 text-right tabular-nums font-bold text-amber-800">
                          {formatCurrency(u.unallocatedAmount, c)}
                        </td>
                        <td className="py-2 text-slate-600">{u.recordedBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {(db.customerCreditLedger ?? []).length > 0 && (
            <div className="bg-white border border-indigo-200 rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-bold text-indigo-900">
                Customer Advance Credit Ledger ({(db.customerCreditLedger ?? []).length})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-indigo-100 text-slate-500">
                      <th className="text-left py-2 font-semibold">Date</th>
                      <th className="text-left py-2 font-semibold">Customer</th>
                      <th className="text-left py-2 font-semibold">Movement</th>
                      <th className="text-left py-2 font-semibold">Source / Reference</th>
                      <th className="text-right py-2 font-semibold">Amount</th>
                      <th className="text-left py-2 font-semibold pl-3">Staff</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-indigo-50">
                    {(db.customerCreditLedger ?? []).map((entry) => (
                      <tr key={entry.id}>
                        <td className="py-2 text-slate-600 whitespace-nowrap">
                          {formatDateTime(entry.date)}
                        </td>
                        <td className="py-2 font-medium text-slate-900">
                          {entry.customerName}
                        </td>
                        <td
                          className={`py-2 font-semibold ${
                            entry.type === 'credit_added'
                              ? 'text-emerald-700'
                              : 'text-indigo-700'
                          }`}
                        >
                          {entry.type === 'credit_added' ? '+ Credit Added' : '- Credit Applied'}
                        </td>
                        <td className="py-2 text-slate-600">{entry.source}</td>
                        <td className="py-2 text-right tabular-nums font-bold">
                          {entry.type === 'credit_added' ? '+' : '-'}
                          {formatCurrency(entry.amount, c)}
                        </td>
                        <td className="py-2 text-slate-600 pl-3">{entry.recordedBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab C: Ageing Report */}
      {tab === 'ageing' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {ageingBuckets.map((b) => (
              <div
                key={b.bucket}
                className="bg-white border border-slate-200 rounded-xl p-4"
              >
                <p className="text-xs font-medium text-slate-500">{b.bucket}</p>
                <p
                  className={`mt-1.5 text-lg font-bold tabular-nums ${
                    b.bucket === 'Over 90 days' && b.total > 0
                      ? 'text-red-600'
                      : 'text-slate-900'
                  }`}
                >
                  {formatCurrency(b.total, c)}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {b.invoices.length} unpaid invoice(s)
                </p>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="text-left py-3 px-4 font-semibold">Ageing Bracket</th>
                    <th className="text-left py-3 px-4 font-semibold">Customer</th>
                    <th className="text-left py-3 px-4 font-semibold">Invoice #</th>
                    <th className="text-left py-3 px-4 font-semibold">Invoice Date</th>
                    <th className="text-right py-3 px-4 font-semibold">Days Old</th>
                    <th className="text-right py-3 px-4 font-semibold">Balance Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ageingBuckets.flatMap((b) =>
                    b.invoices.map(({ sale, balance, ageDays }) => (
                      <tr key={sale.id}>
                        <td
                          className={`py-3 px-4 font-semibold ${
                            b.bucket === 'Over 90 days'
                              ? 'text-red-600'
                              : b.bucket === '61–90 days'
                                ? 'text-amber-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {b.bucket}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {sale.customerName}
                        </td>
                        <td className="py-3 px-4 font-mono">{sale.invoiceNumber}</td>
                        <td className="py-3 px-4 text-slate-600">
                          {formatDateOnly(sale.date)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {ageDays} days
                        </td>
                        <td className="py-3 px-4 text-right font-bold tabular-nums text-red-600">
                          {formatCurrency(balance, c)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Payment Allocation Modal */}
      <Modal
        open={Boolean(payingCustomer)}
        onClose={() => setPayingCustomer(null)}
        title={
          payingCustomer
            ? `Record Instalment Payment — ${payingCustomer.name}`
            : ''
        }
        subtitle={
          payingCustomer
            ? `Total Customer Balance: ${formatCurrency(payingCustomer.outstandingBalance, c)}`
            : ''
        }
        size="lg"
      >
        {payingCustomer && (
          <form onSubmit={handleConfirmPayment} className="space-y-4 text-xs">
            {(payingCustomer.advanceCredit ?? 0) > 0 && onApplyCustomerCredit && (
              <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-indigo-900">
                <div>
                  <p className="font-semibold">
                    Available Customer Advance Credit:{' '}
                    <span className="tabular-nums">
                      {formatCurrency(payingCustomer.advanceCredit!, c)}
                    </span>
                  </p>
                  <p className="text-[11px] text-indigo-700">
                    Settle unpaid invoices immediately without collecting new cash.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const res = onApplyCustomerCredit({
                      customerId: payingCustomer.id,
                      targetSaleId: allocationTarget,
                    });
                    if (!res.ok) {
                      notify('error', 'Credit Apply Failed', res.error);
                    } else {
                      setPayingCustomer(null);
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white whitespace-nowrap shrink-0"
                >
                  Apply Advance Credit
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Allocation Mode
                </label>
                <select
                  value={allocationTarget}
                  onChange={(e) => setAllocationTarget(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="FIFO">
                    Oldest Unpaid Invoices First (FIFO Automatic)
                  </option>
                  {payingCustomerInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      Specific: {inv.invoiceNumber} (Bal:{' '}
                      {formatCurrency(getInvoiceBalance(inv), c)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700">
                    Amount Received ({c}) *
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setAmountInput(String(payingCustomer.outstandingBalance))
                    }
                    className={`${theme.primaryText} hover:underline`}
                  >
                    Full Balance
                  </button>
                </div>
                <input
                  type="number"
                  min={0.01}
                  step="0.01"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as PaymentMethod)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="POS Terminal">POS Terminal</option>
                  <option value="Installment Mixed">Installment Mixed</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Bank / POS Reference
                </label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="e.g. GTB-TRF-9201"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Notes
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional receipt notes..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {/* Live Allocation Preview */}
            {livePreview && livePreview.totalReceived > 0 && (
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                <p className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                  <Receipt className="w-4 h-4 text-slate-500" />
                  Live Allocation Preview (Before Confirmation)
                </p>
                {livePreview.lines.length > 0 && (
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="text-left py-1.5 font-semibold">Invoice #</th>
                        <th className="text-right py-1.5 font-semibold">Before</th>
                        <th className="text-right py-1.5 font-semibold">Applied</th>
                        <th className="text-right py-1.5 font-semibold">After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {livePreview.lines.map((line) => (
                        <tr key={line.saleId}>
                          <td className="py-1.5 font-mono font-medium">
                            {line.invoiceNumber}
                          </td>
                          <td className="py-1.5 text-right tabular-nums">
                            {formatCurrency(line.balanceBefore, c)}
                          </td>
                          <td className="py-1.5 text-right tabular-nums font-semibold text-emerald-700">
                            {formatCurrency(line.amountApplied, c)}
                          </td>
                          <td className="py-1.5 text-right tabular-nums font-medium">
                            {formatCurrency(line.balanceAfter, c)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {livePreview.unallocatedAmount > 0 && (
                  <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-amber-900">
                    <strong>Excess Cash Warning:</strong>{' '}
                    {formatCurrency(livePreview.unallocatedAmount, c)} exceeds
                    the target invoice balance(s) and will be recorded separately
                    as <strong>Unallocated Cash</strong> (never overpaying any
                    invoice).
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayingCustomer(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-4 py-2 rounded-lg font-semibold ${theme.primaryBtn}`}
              >
                Confirm & Generate Receipt
              </button>
            </div>
          </form>
        )}
      </Modal>

      <PaymentReceiptModal
        open={Boolean(activeReceipt)}
        onClose={() => setActiveReceipt(null)}
        receiptNumber={activeReceipt?.receiptNumber ?? ''}
        entries={activeReceipt?.entries ?? []}
        unallocated={activeReceipt?.unallocated}
        business={db.businessDetails}
        theme={theme}
        isDemoData={db.isDemoData}
      />
    </div>
  );
};
