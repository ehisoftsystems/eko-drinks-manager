import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  Wallet,
  Clock,
  Package,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight,
  History,
} from 'lucide-react';
import { ActiveSession, AppDatabase, ModuleId } from '../../types';
import {
  computeStockValuation,
  getInvoiceBalance,
  getUnitCostPrice,
  summarizeAdjustmentsForDashboard,
} from '../../utils/calculations';
import {
  formatCurrency,
  formatCurrencyCompact,
  formatDateTime,
  formatShortStockBreakdown,
} from '../../utils/formatters';
import { getPermissions } from '../../utils/permissions';
import { ThemeTokens } from '../../utils/theme';

interface DashboardModuleProps {
  db: AppDatabase;
  session: ActiveSession;
  theme: ThemeTokens;
  onNavigate: (module: ModuleId) => void;
}

type ChartRange = 'daily' | 'weekly' | 'monthly';

export const DashboardModule: React.FC<DashboardModuleProps> = ({
  db,
  session,
  theme,
  onNavigate,
}) => {
  const [chartRange, setChartRange] = useState<ChartRange>('daily');
  const c = db.businessDetails.currencySymbol;
  const perms = getPermissions(session.role);

  const metrics = useMemo(() => {
    const activeSales = db.sales.filter(
      (s) => !s.voided && s.paymentStatus !== 'Voided'
    );
    const activeSaleIds = new Set(activeSales.map((s) => s.id));

    const totalInvoicedSales = activeSales.reduce(
      (s, inv) => s + inv.totalAmount,
      0
    );

    // Cash collected = initial cash deposits (excluding advance credit & later instalments) + active ledger collections
    const initialDeposits = activeSales.reduce((sum, inv) => {
      const laterInst = inv.installments.reduce((acc, i) => acc + i.amount, 0);
      const creditUsed = inv.creditApplied ?? 0;
      return sum + Math.max(0, inv.amountPaid - laterInst - creditUsed);
    }, 0);
    const ledgerCollections = db.paymentLedger
      .filter((entry) => activeSaleIds.has(entry.saleId))
      .reduce((sum, entry) => sum + entry.amountApplied, 0);
    const totalCashCollected = initialDeposits + ledgerCollections;

    const outstandingInstallments = activeSales.reduce(
      (sum, inv) => sum + getInvoiceBalance(inv),
      0
    );

    const stockValuation = computeStockValuation(db.inventory);
    const lowStockItems = db.inventory.filter(
      (item) => item.stockQty <= item.minAlertQty
    );

    const currentMonthPrefix = new Date().toISOString().slice(0, 7);
    const monthlyExpenses = (db.expenses ?? [])
      .filter((e) => e.date.slice(0, 7) === currentMonthPrefix)
      .reduce((sum, e) => sum + e.amount, 0);

    const totalSupplierPayables = db.suppliers.reduce(
      (sum, sup) => sum + (sup.outstandingPayable ?? 0),
      0
    );

    const totalCustomerAdvanceCredit = db.customers.reduce(
      (sum, cust) => sum + (cust.advanceCredit ?? 0),
      0
    );

    return {
      activeInvoiceCount: activeSales.length,
      totalInvoicedSales,
      totalCashCollected,
      outstandingInstallments,
      stockValuation,
      lowStockItems,
      monthlyExpenses,
      totalSupplierPayables,
      totalCustomerAdvanceCredit,
    };
  }, [
    db.customers,
    db.expenses,
    db.inventory,
    db.paymentLedger,
    db.sales,
    db.suppliers,
  ]);

  const adjSummary = useMemo(
    () => summarizeAdjustmentsForDashboard(db.inventoryAdjustments),
    [db.inventoryAdjustments]
  );

  const categoryValuation = useMemo(() => {
    const map = new Map<string, { category: string; units: number; value: number }>();
    for (const item of db.inventory) {
      const cur = map.get(item.category) ?? {
        category: item.category,
        units: 0,
        value: 0,
      };
      cur.units += item.stockQty;
      cur.value += item.stockQty * getUnitCostPrice(item);
      map.set(item.category, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.value - a.value);
  }, [db.inventory]);

  const chartSeries = useMemo(() => {
    const now = new Date();
    const activeSales = db.sales.filter(
      (s) => !s.voided && s.paymentStatus !== 'Voided'
    );
    const activeSaleIds = new Set(activeSales.map((s) => s.id));
    const activeLedger = db.paymentLedger.filter((p) =>
      activeSaleIds.has(p.saleId)
    );
    const buckets: Array<{ label: string; invoiced: number; collected: number }> = [];

    if (chartRange === 'daily') {
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString('en-NG', {
          month: 'short',
          day: 'numeric',
        });
        const invoiced = activeSales
          .filter((s) => s.date.slice(0, 10) === key)
          .reduce((sum, s) => sum + s.totalAmount, 0);
        const initialOnDay = activeSales
          .filter((s) => s.date.slice(0, 10) === key)
          .reduce((sum, s) => {
            const instSum = s.installments.reduce((a, b) => a + b.amount, 0);
            const creditUsed = s.creditApplied ?? 0;
            return sum + Math.max(0, s.amountPaid - instSum - creditUsed);
          }, 0);
        const ledgerOnDay = activeLedger
          .filter((p) => p.date.slice(0, 10) === key)
          .reduce((sum, p) => sum + p.amountApplied, 0);
        buckets.push({ label, invoiced, collected: initialOnDay + ledgerOnDay });
      }
    } else if (chartRange === 'weekly') {
      for (let w = 5; w >= 0; w--) {
        const end = new Date(now);
        end.setDate(now.getDate() - w * 7);
        end.setHours(23, 59, 59, 999);
        const start = new Date(end);
        start.setDate(end.getDate() - 6);
        start.setHours(0, 0, 0, 0);

        const label = `${start.toLocaleDateString('en-NG', {
          month: 'short',
          day: 'numeric',
        })}`;
        const inWeek = (iso: string) => {
          const t = new Date(iso).getTime();
          return t >= start.getTime() && t <= end.getTime();
        };

        const invoiced = activeSales
          .filter((s) => inWeek(s.date))
          .reduce((sum, s) => sum + s.totalAmount, 0);
        const initial = activeSales
          .filter((s) => inWeek(s.date))
          .reduce((sum, s) => {
            const instSum = s.installments.reduce((a, b) => a + b.amount, 0);
            const creditUsed = s.creditApplied ?? 0;
            return sum + Math.max(0, s.amountPaid - instSum - creditUsed);
          }, 0);
        const ledger = activeLedger
          .filter((p) => inWeek(p.date))
          .reduce((sum, p) => sum + p.amountApplied, 0);
        buckets.push({ label, invoiced, collected: initial + ledger });
      }
    } else {
      for (let m = 5; m >= 0; m--) {
        const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
        const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleDateString('en-NG', { month: 'short', year: '2-digit' });
        const invoiced = activeSales
          .filter((s) => s.date.slice(0, 7) === prefix)
          .reduce((sum, s) => sum + s.totalAmount, 0);
        const initial = activeSales
          .filter((s) => s.date.slice(0, 7) === prefix)
          .reduce((sum, s) => {
            const instSum = s.installments.reduce((a, b) => a + b.amount, 0);
            const creditUsed = s.creditApplied ?? 0;
            return sum + Math.max(0, s.amountPaid - instSum - creditUsed);
          }, 0);
        const ledger = activeLedger
          .filter((p) => p.date.slice(0, 7) === prefix)
          .reduce((sum, p) => sum + p.amountApplied, 0);
        buckets.push({ label, invoiced, collected: initial + ledger });
      }
    }

    return buckets;
  }, [chartRange, db.paymentLedger, db.sales]);

  const maxChartVal = Math.max(
    1,
    ...chartSeries.map((b) => Math.max(b.invoiced, b.collected))
  );

  const recentActivities = useMemo(() => {
    const items: Array<{ id: string; date: string; title: string; detail: string }> = [];
    for (const s of db.sales.slice(0, 5)) {
      items.push({
        id: s.id,
        date: s.date,
        title: `Sale ${s.invoiceNumber}`,
        detail: `${s.customerName} · ${formatCurrency(s.totalAmount, c)} (${s.paymentStatus})`,
      });
    }
    for (const p of db.paymentLedger.slice(0, 5)) {
      items.push({
        id: p.id,
        date: p.date,
        title: `Payment ${p.receiptNumber}`,
        detail: `${p.customerName} · ${formatCurrency(p.amountApplied, c)} on ${p.invoiceNumber}`,
      });
    }
    for (const a of db.inventoryAdjustments.slice(0, 5)) {
      items.push({
        id: a.id,
        date: a.date,
        title: `Adjustment: ${a.itemName}`,
        detail: `${a.direction === 'in' ? '+' : '-'}${a.quantity} units · ${a.adjustmentType}`,
      });
    }
    return items
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 7);
  }, [c, db.inventoryAdjustments, db.paymentLedger, db.sales]);

  const totalCatValue = categoryValuation.reduce((s, x) => s + x.value, 0);

  return (
    <div className="space-y-6">
      {/* 5 Business Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Invoiced Sales</span>
            <TrendingUp className={`w-4 h-4 ${theme.primaryText}`} />
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">
            {formatCurrencyCompact(metrics.totalInvoicedSales, c)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {formatCurrency(metrics.totalInvoicedSales, c)} · {metrics.activeInvoiceCount} invoices
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Cash Collected</span>
            <Wallet className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">
            {formatCurrencyCompact(metrics.totalCashCollected, c)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {formatCurrency(metrics.totalCashCollected, c)} actual inflows
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('installments')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Outstanding Instalments</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">
            {formatCurrencyCompact(metrics.outstandingInstallments, c)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {formatCurrency(metrics.outstandingInstallments, c)} receivables
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Stock Valuation</span>
            <Package className="w-4 h-4 text-slate-600" />
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">
            {formatCurrencyCompact(metrics.stockValuation, c)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {db.inventory.length} SKUs at cost
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Low-Stock Warnings</span>
            <AlertTriangle
              className={`w-4 h-4 ${
                metrics.lowStockItems.length > 0 ? 'text-red-600' : 'text-emerald-600'
              }`}
            />
          </div>
          <p
            className={`mt-2 text-xl font-bold tabular-nums ${
              metrics.lowStockItems.length > 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {metrics.lowStockItems.length}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {metrics.lowStockItems.length > 0
              ? 'Products at or below threshold'
              : 'All stock levels healthy'}
          </p>
        </button>
      </div>

      {/* Inventory Adjustment Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Inventory Adjustment Summary
          </h2>
          {perms.canAdjustInventory && (
            <button
              type="button"
              onClick={() => onNavigate('adjustments')}
              className={`inline-flex items-center gap-1 text-xs font-medium ${theme.primaryText} hover:underline`}
            >
              Open Adjustments
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
          <div>
            <p className="text-xs text-slate-500">Today&apos;s Adjustments</p>
            <p className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
              {adjSummary.todaysCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Stock Received This Month</p>
            <p className="text-lg font-bold text-emerald-700 tabular-nums mt-0.5 inline-flex items-center gap-1">
              <ArrowUpRight className="w-4 h-4" />
              {adjSummary.receivedThisMonthUnits} units
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Stock Issued This Month</p>
            <p className="text-lg font-bold text-slate-900 tabular-nums mt-0.5 inline-flex items-center gap-1">
              <ArrowDownRight className="w-4 h-4 text-amber-600" />
              {adjSummary.issuedThisMonthUnits} units
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Monthly Damages</p>
            <p className="text-lg font-bold text-red-600 tabular-nums mt-0.5">
              {adjSummary.monthlyDamagesUnits} units ({formatCurrency(adjSummary.monthlyDamagesValue, c)})
            </p>
          </div>
        </div>
      </div>

      {/* Expenses, Supplier Payables & Advance Credit Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate(perms.canManageExpenses ? 'expenses' : 'reports')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">
            Operating Expenses (This Month)
          </p>
          <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
            {formatCurrency(metrics.monthlyExpenses, c)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Deducted from Gross Profit in Financial Reports
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(perms.canManagePurchases ? 'purchases' : 'directory')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">
            Supplier Payables Owed
          </p>
          <p
            className={`mt-1 text-lg font-bold tabular-nums ${
              metrics.totalSupplierPayables > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {formatCurrency(metrics.totalSupplierPayables, c)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {(db.purchaseOrders ?? []).length} purchase invoice(s) tracked
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('installments')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">
            Customer Advance Credits
          </p>
          <p className="mt-1 text-lg font-bold text-emerald-700 tabular-nums">
            {formatCurrency(metrics.totalCustomerAdvanceCredit, c)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Auto-applicable on next POS purchase or invoice
          </p>
        </button>
      </div>

      {/* Charts & Category Valuation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Sales vs Cash Collections
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Invoiced value compared against actual cash received
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['daily', 'weekly', 'monthly'] as ChartRange[]).map((range) => (
                <button
                  key={range}
                  type="button"
                  onClick={() => setChartRange(range)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                    chartRange === range
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {range}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-5 text-xs text-slate-600 mb-4">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-3 h-3 rounded-sm inline-block"
                style={{ backgroundColor: theme.chartBarPrimary }}
              />
              Invoiced Sales
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm inline-block bg-emerald-600" />
              Cash Collected
            </span>
          </div>

          <div className="grid grid-cols-6 sm:grid-cols-7 gap-2 items-end h-52 pt-4 border-b border-slate-200">
            {chartSeries.map((bucket) => {
              const invHeight = Math.round((bucket.invoiced / maxChartVal) * 100);
              const colHeight = Math.round((bucket.collected / maxChartVal) * 100);
              return (
                <div
                  key={bucket.label}
                  className="flex flex-col items-center justify-end h-full gap-1.5"
                >
                  <div className="w-full flex items-end justify-center gap-1 flex-1">
                    <div
                      title={`Invoiced: ${formatCurrency(bucket.invoiced, c)}`}
                      className="w-3 sm:w-4 rounded-t transition-all"
                      style={{
                        height: `${Math.max(bucket.invoiced > 0 ? 6 : 2, invHeight)}%`,
                        backgroundColor: theme.chartBarPrimary,
                      }}
                    />
                    <div
                      title={`Collected: ${formatCurrency(bucket.collected, c)}`}
                      className="w-3 sm:w-4 rounded-t bg-emerald-600 transition-all"
                      style={{
                        height: `${Math.max(bucket.collected > 0 ? 6 : 2, colHeight)}%`,
                      }}
                    />
                  </div>
                  <span className="text-[11px] text-slate-500 pb-1 text-center truncate max-w-full">
                    {bucket.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Stock Valuation by Category */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Stock Valuation by Category
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Cost value distribution across drink categories
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className={`text-xs font-medium ${theme.primaryText} hover:underline`}
            >
              Inventory
            </button>
          </div>

          {categoryValuation.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500 py-10">
              No inventory items recorded yet.
            </div>
          ) : (
            <div className="space-y-3 flex-1">
              {categoryValuation.slice(0, 7).map((cat) => {
                const pct =
                  totalCatValue > 0
                    ? Math.round((cat.value / totalCatValue) * 100)
                    : 0;
                return (
                  <div key={cat.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 truncate pr-2">
                        {cat.category}
                      </span>
                      <span className="tabular-nums text-slate-600 shrink-0">
                        {formatCurrency(cat.value, c)} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: theme.chartBarPrimary,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Low Stock Products + Recent Activities + Audit Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Low-Stock Alert List
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className={`text-xs font-medium ${theme.primaryText} hover:underline`}
            >
              Manage Stock
            </button>
          </div>
          {metrics.lowStockItems.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              All products are currently above their minimum alert thresholds.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="text-left py-2 font-semibold">Drink</th>
                    <th className="text-left py-2 font-semibold">Current Stock</th>
                    <th className="text-right py-2 font-semibold">Alert Level</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {metrics.lowStockItems.slice(0, 6).map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 font-medium text-slate-900">
                        {item.name}
                        <span className="block text-[11px] text-slate-500">
                          {item.size} · {item.sku}
                        </span>
                      </td>
                      <td className="py-2.5 text-red-600 font-semibold tabular-nums">
                        {formatShortStockBreakdown(item)} ({item.stockQty})
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-slate-600">
                        {item.minAlertQty} {item.unit}s
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Recent Operational Activities
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className={`text-xs font-medium ${theme.primaryText} hover:underline`}
              >
                View Reports
              </button>
            </div>
            {recentActivities.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No recent transactions recorded.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 text-xs">
                {recentActivities.map((act) => (
                  <li key={act.id} className="py-2 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{act.title}</p>
                      <p className="text-slate-500 truncate">{act.detail}</p>
                    </div>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {formatDateTime(act.date)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-slate-500" />
                Audit Log Preview
              </h3>
              {perms.canViewAuditLogs && (
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className={`text-xs font-medium ${theme.primaryText} hover:underline`}
                >
                  Full Audit Trail
                </button>
              )}
            </div>
            <ul className="space-y-1.5 text-[11px] text-slate-600">
              {db.auditLogs.slice(0, 3).map((log) => (
                <li key={log.id} className="flex items-start justify-between gap-2">
                  <span className="truncate">
                    <strong className="text-slate-800">{log.action}</strong> — {log.details}
                  </span>
                  <span className="text-slate-400 shrink-0">{log.role}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
