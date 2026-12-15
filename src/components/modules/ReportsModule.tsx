import React, { useMemo, useState } from 'react';
import {
  Printer,
  FileDown,
  MessageCircle,
  Mail,
  Search,
  Eye,
} from 'lucide-react';
import { ActiveSession, AppDatabase, Sale } from '../../types';
import {
  computeFinancialReport,
  getInvoiceBalance,
  ReportPeriod,
} from '../../utils/calculations';
import {
  buildFinancialReportHtml,
  downloadFinancialReportPdf,
  printIsolatedHtml,
} from '../../utils/documentActions';
import { formatCurrency, formatDateOnly, formatDateTime } from '../../utils/formatters';
import { getPermissions } from '../../utils/permissions';
import { ThemeTokens } from '../../utils/theme';
import { InvoiceModal } from '../common/InvoiceModal';
import { EmailShareModal } from '../common/EmailShareModal';
import { PrintPreviewModal } from '../common/PrintPreviewModal';

interface ReportsModuleProps {
  db: AppDatabase;
  session: ActiveSession;
  theme: ThemeTokens;
  onVoidInvoice?: (
    saleId: string,
    reason: string
  ) => { ok: boolean; error?: string };
  notify?: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

export const ReportsModule: React.FC<ReportsModuleProps> = ({
  db,
  session,
  theme,
  onVoidInvoice,
  notify,
}) => {
  const [period, setPeriod] = useState<ReportPeriod>('monthly');
  const [anchorDate, setAnchorDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [reopenedSale, setReopenedSale] = useState<Sale | null>(null);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);

  const c = db.businessDetails.currencySymbol;
  const perms = getPermissions(session.role);

  const report = useMemo(
    () =>
      computeFinancialReport(
        db.sales,
        db.paymentLedger,
        period,
        anchorDate,
        db.expenses ?? []
      ),
    [anchorDate, db.expenses, db.paymentLedger, db.sales, period]
  );

  const activeReopenedSale = useMemo(() => {
    if (!reopenedSale) return null;
    return db.sales.find((s) => s.id === reopenedSale.id) ?? reopenedSale;
  }, [db.sales, reopenedSale]);

  const searchedInvoices = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    return [...db.sales]
      .filter(
        (s) =>
          !q ||
          s.invoiceNumber.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          s.cashier.toLowerCase().includes(q)
      )
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [db.sales, invoiceSearch]);

  const shareReportText = [
    `${db.businessDetails.name} — ${period.toUpperCase()} Financial Report`,
    `Range: ${formatDateOnly(report.startDate.toISOString())} to ${formatDateOnly(
      report.endDate.toISOString()
    )}`,
    `Invoiced Sales (${report.invoicedCount}): ${formatCurrency(report.totalInvoicedSales, c)}`,
    `Actual Cash Collected: ${formatCurrency(report.totalCashCollectedInPeriod, c)}`,
    `Outstanding Receivables (All Time): ${formatCurrency(report.totalAllTimeReceivables, c)}`,
    `Cash: ${formatCurrency(report.channelBreakdown.cash, c)} | POS: ${formatCurrency(
      report.channelBreakdown.pos,
      c
    )} | Bank Transfer: ${formatCurrency(report.channelBreakdown.bankTransfer, c)}`,
    `COGS: ${formatCurrency(report.cogs, c)}`,
    `Gross Profit: ${formatCurrency(report.grossProfit, c)} (${report.grossProfitMarginPct}%)`,
    `Operating Expenses: ${formatCurrency(report.totalExpenses, c)}`,
    `Net Profit: ${formatCurrency(report.netProfit, c)} (${report.netProfitMarginPct}%)`,
  ].join('\n');

  const reportHtml = useMemo(
    () => buildFinancialReportHtml(report, db.businessDetails, db.isDemoData),
    [db.businessDetails, db.isDemoData, report]
  );

  const reportTitle = `${db.businessDetails.name} - ${period.toUpperCase()} Financial Report`;

  const handlePrintReport = () => {
    printIsolatedHtml(reportTitle, reportHtml);
    setPrintPreviewOpen(true);
    notify?.(
      'info',
      'Print Preview Ready',
      'Print dialog requested. You can also save PDF or download printable HTML from the preview.'
    );
  };

  const handleSavePdf = () => {
    const filename = downloadFinancialReportPdf(
      report,
      db.businessDetails,
      db.isDemoData
    );
    notify?.('success', 'PDF Downloaded', `Saved ${filename}`);
  };

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['daily', 'weekly', 'monthly', 'annual'] as ReportPeriod[]).map(
              (p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                    period === p
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p}
                </button>
              )
            )}
          </div>

          <input
            type="date"
            value={anchorDate}
            onChange={(e) => setAnchorDate(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            aria-label="Report reference date"
          />

          <span className="text-xs text-slate-500">
            {formatDateOnly(report.startDate.toISOString())} —{' '}
            {formatDateOnly(report.endDate.toISOString())}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrintReport}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
          >
            <Printer className="w-3.5 h-3.5" />
            Print Report
          </button>
          <button
            type="button"
            onClick={handleSavePdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" />
            Save PDF
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(shareReportText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 whitespace-nowrap shrink-0"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            WhatsApp
          </a>
          <button
            type="button"
            onClick={() => setEmailModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Mail className="w-3.5 h-3.5" />
            Email
          </button>
        </div>
      </div>

      {/* Printable Financial Summary */}
      <div className="print-sheet space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">
              Total Invoiced Sales
            </p>
            <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
              {formatCurrency(report.totalInvoicedSales, c)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              {report.invoicedCount} active invoice(s)
              {report.voidedCount > 0 ? ` · ${report.voidedCount} voided` : ''}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">
              Cash Collected (Period)
            </p>
            <p className="mt-1.5 text-xl font-bold text-emerald-700 tabular-nums">
              {formatCurrency(report.totalCashCollectedInPeriod, c)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              POS deposits + {formatCurrency(report.installmentCashCollectedInPeriod, c)} instalments
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">
              Outstanding Receivables
            </p>
            <p className="mt-1.5 text-xl font-bold text-amber-700 tabular-nums">
              {formatCurrency(report.totalAllTimeReceivables, c)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Period unpaid: {formatCurrency(report.outstandingReceivablesOnPeriodSales, c)}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">
              Gross Profit & Margin
            </p>
            <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
              {formatCurrency(report.grossProfit, c)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              Margin: {report.grossProfitMarginPct}% · COGS: {formatCurrency(report.cogs, c)}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">
              Net Profit (After Expenses)
            </p>
            <p
              className={`mt-1.5 text-xl font-bold tabular-nums ${
                report.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              {formatCurrency(report.netProfit, c)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              Net margin: {report.netProfitMarginPct}% · Exp: {formatCurrency(report.totalExpenses, c)}
            </p>
          </div>
        </div>

        {/* Channel Collections, Operating Expenses & Top Products */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Collections by Payment Channel
              </h2>
              <div className="divide-y divide-slate-100 text-xs">
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-600">Cash Collections</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(report.channelBreakdown.cash, c)}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-600">POS Terminal Collections</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(report.channelBreakdown.pos, c)}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-600">Bank Transfer Collections</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(report.channelBreakdown.bankTransfer, c)}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-600">Mixed / Instalment Deposits</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(report.channelBreakdown.installmentMixed, c)}
                  </span>
                </div>
                <div className="pt-3 flex justify-between text-sm font-bold text-slate-900">
                  <span>Total Cash Collected</span>
                  <span className="tabular-nums text-emerald-700">
                    {formatCurrency(report.totalCashCollectedInPeriod, c)}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Operating Expenses & Net Profit
                </h2>
                <span className="text-xs font-semibold tabular-nums text-slate-600">
                  Total: {formatCurrency(report.totalExpenses, c)}
                </span>
              </div>
              {report.expensesByCategory.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  No operating expenses recorded in this {period} period.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {report.expensesByCategory.map((exp) => (
                    <div key={exp.category} className="py-2 flex justify-between gap-2">
                      <span className="text-slate-600 truncate">{exp.category}</span>
                      <span className="font-semibold tabular-nums shrink-0 text-slate-900">
                        {formatCurrency(exp.amount, c)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div className="pt-3 border-t border-slate-200 flex justify-between text-sm font-bold">
                <span className="text-slate-900">Net Profit</span>
                <span
                  className={`tabular-nums ${
                    report.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {formatCurrency(report.netProfit, c)}
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Top-Selling Products (Period)
            </h2>
            {report.topProductsByValue.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No sales recorded during the selected {period} period.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
                <div>
                  <p className="font-semibold text-slate-500 mb-2">
                    By Revenue Value
                  </p>
                  <ul className="divide-y divide-slate-100">
                    {report.topProductsByValue.slice(0, 5).map((p) => (
                      <li key={p.itemId} className="py-2 flex justify-between gap-2">
                        <span className="truncate font-medium text-slate-800">
                          {p.name}
                        </span>
                        <span className="tabular-nums font-semibold shrink-0">
                          {formatCurrency(p.revenue, c)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-500 mb-2">
                    By Individual Units Sold
                  </p>
                  <ul className="divide-y divide-slate-100">
                    {report.topProductsByQty.slice(0, 5).map((p) => (
                      <li key={p.itemId} className="py-2 flex justify-between gap-2">
                        <span className="truncate font-medium text-slate-800">
                          {p.name}
                        </span>
                        <span className="tabular-nums font-semibold shrink-0">
                          {p.unitsSold} units
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Historical Invoice Search & Reopen */}
      <div className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Historical Invoices & Receipts
            </h2>
            <p className="text-xs text-slate-500">
              Search and reopen any recorded sales invoice
            </p>
          </div>
          <div className="relative min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={invoiceSearch}
              onChange={(e) => setInvoiceSearch(e.target.value)}
              placeholder="Search invoice #, customer, or cashier..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {searchedInvoices.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No invoices match your search.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left py-3 px-4 font-semibold">Invoice #</th>
                  <th className="text-left py-3 px-4 font-semibold">Date</th>
                  <th className="text-left py-3 px-4 font-semibold">Customer</th>
                  <th className="text-left py-3 px-4 font-semibold">Channel</th>
                  <th className="text-right py-3 px-4 font-semibold">Total</th>
                  <th className="text-right py-3 px-4 font-semibold">Paid</th>
                  <th className="text-right py-3 px-4 font-semibold">Balance</th>
                  <th className="text-left py-3 px-4 font-semibold">Status</th>
                  <th className="text-right py-3 px-4 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {searchedInvoices.map((sale) => {
                  const bal = getInvoiceBalance(sale);
                  const isVoided = Boolean(sale.voided || sale.paymentStatus === 'Voided');
                  return (
                    <tr
                      key={sale.id}
                      className={isVoided ? 'bg-red-50/40 text-slate-500' : 'hover:bg-slate-50/70'}
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                        <span className={isVoided ? 'line-through text-slate-400' : ''}>
                          {sale.invoiceNumber}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {formatDateTime(sale.date)}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {sale.customerName}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {sale.splitPayments && sale.splitPayments.length > 0
                          ? `Split (${sale.splitPayments.length})`
                          : sale.paymentMethod}
                      </td>
                      <td
                        className={`py-3 px-4 text-right tabular-nums font-medium ${
                          isVoided ? 'line-through text-slate-400' : ''
                        }`}
                      >
                        {formatCurrency(sale.totalAmount, c)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-emerald-700">
                        {formatCurrency(sale.amountPaid, c)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold text-red-600">
                        {formatCurrency(bal, c)}
                      </td>
                      <td className="py-3 px-4 font-medium">
                        <span
                          className={
                            isVoided
                              ? 'text-red-700 font-semibold'
                              : sale.paymentStatus === 'Paid'
                                ? 'text-emerald-700'
                                : sale.paymentStatus === 'Installment'
                                  ? 'text-amber-700'
                                  : 'text-red-600'
                          }
                        >
                          {sale.paymentStatus}
                        </span>
                        {isVoided && sale.voidReason && (
                          <span className="block text-[11px] text-red-600 truncate max-w-[160px]">
                            {sale.voidReason}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setReopenedSale(sale)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-100 text-slate-700 bg-white"
                        >
                          <Eye className="w-3 h-3" />
                          Reopen
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <InvoiceModal
        open={Boolean(activeReopenedSale)}
        onClose={() => setReopenedSale(null)}
        sale={activeReopenedSale}
        business={db.businessDetails}
        theme={theme}
        isDemoData={db.isDemoData}
        canVoid={perms.canVoidInvoices}
        onVoidInvoice={onVoidInvoice}
      />

      <PrintPreviewModal
        open={printPreviewOpen}
        onClose={() => setPrintPreviewOpen(false)}
        title={reportTitle}
        bodyHtml={reportHtml}
        theme={theme}
        onDownloadPdf={handleSavePdf}
      />

      <EmailShareModal
        open={emailModalOpen}
        onClose={() => setEmailModalOpen(false)}
        defaultTo={db.businessDetails.email}
        defaultSubject={`${db.businessDetails.name} — ${period.toUpperCase()} Financial Report`}
        defaultBody={shareReportText}
        theme={theme}
        onDownloadPdf={handleSavePdf}
      />
    </div>
  );
};
