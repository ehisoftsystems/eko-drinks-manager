import React, { useMemo, useState } from 'react';
import {
  Printer,
  FileDown,
  MessageCircle,
  Mail,
  Copy,
  Check,
  Ban,
  AlertCircle,
} from 'lucide-react';
import { BusinessDetails, Sale } from '../../types';
import {
  buildInvoiceHtml,
  buildThermalInvoiceHtml,
  downloadInvoicePdf,
  printIsolatedHtml,
} from '../../utils/documentActions';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { getInvoiceBalance } from '../../utils/calculations';
import { ThemeTokens } from '../../utils/theme';
import { Modal } from './Modal';
import { EmailShareModal } from './EmailShareModal';
import { PrintPreviewModal } from './PrintPreviewModal';

interface InvoiceModalProps {
  open: boolean;
  onClose: () => void;
  sale: Sale | null;
  business: BusinessDetails;
  theme: ThemeTokens;
  isDemoData: boolean;
  canVoid?: boolean;
  onVoidInvoice?: (
    saleId: string,
    reason: string
  ) => { ok: boolean; error?: string };
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  open,
  onClose,
  sale,
  business,
  theme,
  isDemoData,
  canVoid = false,
  onVoidInvoice,
}) => {
  const [copied, setCopied] = useState(false);
  const [paperFormat, setPaperFormat] = useState<'a4' | 'thermal80'>('a4');
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);

  const [voidPromptOpen, setVoidPromptOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voidError, setVoidError] = useState('');

  const invoiceHtml = useMemo(() => {
    if (!sale) return '';
    return paperFormat === 'thermal80'
      ? buildThermalInvoiceHtml(sale, business, isDemoData)
      : buildInvoiceHtml(sale, business, isDemoData);
  }, [business, isDemoData, paperFormat, sale]);

  if (!sale) return null;

  const balance = getInvoiceBalance(sale);
  const c = business.currencySymbol;
  const isVoided = Boolean(sale.voided || sale.paymentStatus === 'Voided');

  const shareSummaryLines = [
    `${business.name}`,
    isVoided ? `*** VOIDED INVOICE (${sale.voidReason || 'Reversed'}) ***` : '',
    `Invoice: ${sale.invoiceNumber}`,
    `Date: ${formatDateTime(sale.date)}`,
    `Customer: ${sale.customerName}`,
    '--- Items ---',
    ...sale.items.map(
      (item) =>
        `${item.name} (${item.quantity} ${item.unitLabel}) - ${formatCurrency(item.lineTotal, c)}`
    ),
    '-------------',
    `Total: ${formatCurrency(sale.totalAmount, c)}`,
    (sale.creditApplied ?? 0) > 0
      ? `Advance Credit Applied: ${formatCurrency(sale.creditApplied!, c)}`
      : '',
    `Paid: ${formatCurrency(sale.amountPaid, c)} (${sale.paymentMethod})`,
    `Balance Due: ${formatCurrency(balance, c)}`,
    `Status: ${sale.paymentStatus}`,
    business.phone ? `Tel: ${business.phone}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareSummaryLines)}`;

  const handlePrint = () => {
    printIsolatedHtml(`Invoice ${sale.invoiceNumber}`, invoiceHtml, {
      paperWidthMm: paperFormat === 'thermal80' ? 80 : undefined,
    });
    setPrintPreviewOpen(true);
  };

  const handleSavePdf = () => {
    downloadInvoicePdf(sale, business, isDemoData);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareSummaryLines);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const area = document.createElement('textarea');
      area.value = shareSummaryLines;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleConfirmVoid = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onVoidInvoice) return;
    if (!voidReason.trim()) {
      setVoidError('Enter a clear reason for voiding this invoice.');
      return;
    }
    const res = onVoidInvoice(sale.id, voidReason.trim());
    if (!res.ok) {
      setVoidError(res.error || 'Could not void invoice.');
      return;
    }
    setVoidPromptOpen(false);
    setVoidReason('');
    setVoidError('');
    onClose();
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={`Invoice ${sale.invoiceNumber}`}
        subtitle="Switch between A4 and 80mm Thermal Receipt, save PDF, or share"
        size="lg"
      >
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPaperFormat('a4')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    paperFormat === 'a4'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  A4 Invoice
                </button>
                <button
                  type="button"
                  onClick={() => setPaperFormat('thermal80')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    paperFormat === 'thermal80'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  80mm Thermal
                </button>
              </div>

              <button
                type="button"
                onClick={handlePrint}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
              >
                <Printer className="w-3.5 h-3.5" />
                {paperFormat === 'thermal80' ? 'Print 80mm' : 'Print Invoice'}
              </button>
              <button
                type="button"
                onClick={handleSavePdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" />
                Save PDF
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>
              <button
                type="button"
                onClick={() => setEmailModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Mail className="w-3.5 h-3.5" />
                Email
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Text'}
              </button>
              {canVoid && onVoidInvoice && !isVoided && (
                <button
                  type="button"
                  onClick={() => {
                    setVoidReason('');
                    setVoidError('');
                    setVoidPromptOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Void Invoice
                </button>
              )}
            </div>
          </div>

          {paperFormat === 'thermal80' ? (
            /* 80mm Thermal Receipt Preview */
            <div className="mx-auto w-[300px] bg-white border border-slate-300 rounded-lg p-4 font-mono text-[11px] text-slate-900 shadow-sm space-y-2">
              {isDemoData && (
                <div className="border border-amber-400 text-amber-800 text-center text-[10px] font-bold py-0.5">
                  DEMO DATA RECEIPT
                </div>
              )}
              {isVoided && (
                <div className="border-2 border-red-700 text-red-800 text-center font-bold py-1 px-2">
                  *** VOIDED RECEIPT ***
                  {sale.voidReason && <div className="font-normal text-[10px]">{sale.voidReason}</div>}
                </div>
              )}
              <div className="text-center">
                <p className="font-bold text-xs">{business.name}</p>
                {business.address && <p className="text-[10px] text-slate-600">{business.address}</p>}
                {business.phone && <p className="text-[10px] text-slate-600">Tel: {business.phone}</p>}
              </div>
              <div className="border-t border-dashed border-slate-400 my-2" />
              <div className="flex justify-between">
                <span>Receipt #:</span>
                <span className="font-bold">{sale.invoiceNumber}</span>
              </div>
              <div className="flex justify-between">
                <span>Date:</span>
                <span>{formatDateTime(sale.date)}</span>
              </div>
              <div className="flex justify-between">
                <span>Customer:</span>
                <span className="truncate max-w-[160px]">{sale.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span>Cashier:</span>
                <span className="truncate max-w-[160px]">{sale.cashier}</span>
              </div>
              <div className="border-t border-dashed border-slate-400 my-2" />
              <div className="space-y-1.5">
                {sale.items.map((item, idx) => (
                  <div key={`${item.itemId}_${idx}`}>
                    <div className="font-bold">{item.name}</div>
                    <div className="flex justify-between tabular-nums">
                      <span>
                        {item.quantity} {item.unitLabel} x {formatCurrency(item.unitPrice, c)}
                      </span>
                      <span className="font-bold">{formatCurrency(item.lineTotal, c)}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="border-t border-dashed border-slate-400 my-2" />
              <div className="flex justify-between font-bold tabular-nums">
                <span>TOTAL</span>
                <span>{formatCurrency(sale.totalAmount, c)}</span>
              </div>
              {(sale.creditApplied ?? 0) > 0 && (
                <div className="flex justify-between tabular-nums">
                  <span>Credit Applied</span>
                  <span>{formatCurrency(sale.creditApplied!, c)}</span>
                </div>
              )}
              <div className="flex justify-between tabular-nums">
                <span>Paid ({sale.paymentMethod})</span>
                <span>{formatCurrency(sale.amountPaid, c)}</span>
              </div>
              {sale.splitPayments &&
                sale.splitPayments.map((part, idx) => (
                  <div key={`${part.method}_${idx}`} className="flex justify-between text-[10px] text-slate-600 pl-2 tabular-nums">
                    <span>{part.method}</span>
                    <span>{formatCurrency(part.amount, c)}</span>
                  </div>
                ))}
              <div className="flex justify-between font-bold tabular-nums">
                <span>BALANCE DUE</span>
                <span>{formatCurrency(balance, c)}</span>
              </div>
              <div className="flex justify-between">
                <span>Status:</span>
                <span className="font-bold">{sale.paymentStatus}</span>
              </div>
              <div className="border-t border-dashed border-slate-400 my-2" />
              <p className="text-center text-[10px] text-slate-600">
                Thank you for your patronage!
              </p>
            </div>
          ) : (
            /* Printable A4 Invoice Sheet */
            <div className="print-sheet bg-white border border-slate-200 rounded-lg p-6 text-slate-900">
              {isDemoData && (
                <div className="mb-3 px-2.5 py-1 bg-amber-50 border border-amber-200 rounded text-[11px] font-medium text-amber-800 inline-block">
                  DEMO DATA INVOICE
                </div>
              )}
              {isVoided && (
                <div className="mb-4 px-3.5 py-2.5 bg-red-50 border border-red-300 rounded-lg text-xs text-red-800">
                  <strong>VOIDED INVOICE</strong> — Reversed by{' '}
                  {sale.voidedBy || 'Administrator'} on{' '}
                  {formatDateTime(sale.voidedAt || '')}. Reason:{' '}
                  {sale.voidReason || 'Not specified'}
                </div>
              )}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">{business.name}</h3>
                  <p className="text-xs text-slate-600 mt-0.5">{business.address}</p>
                  <p className="text-xs text-slate-600">
                    {[business.phone, business.email].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="text-xs font-semibold text-slate-500">SALES INVOICE</p>
                  <p className="text-base font-mono font-bold text-slate-900 mt-0.5">
                    {sale.invoiceNumber}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {formatDateTime(sale.date)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-b border-slate-200 text-xs">
                <div>
                  <p className="font-semibold text-slate-500">Billed To</p>
                  <p className="font-semibold text-slate-900 text-sm mt-0.5">
                    {sale.customerName}
                  </p>
                  {sale.customerPhone && (
                    <p className="text-slate-600">{sale.customerPhone}</p>
                  )}
                </div>
                <div className="sm:text-right">
                  <p className="font-semibold text-slate-500">Transaction Details</p>
                  <p className="text-slate-700 mt-0.5">Cashier: {sale.cashier}</p>
                  <p className="text-slate-700">
                    Channel: {sale.paymentMethod} · Status:{' '}
                    <span className={`font-semibold ${isVoided ? 'text-red-700' : ''}`}>
                      {sale.paymentStatus}
                    </span>
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto mt-4">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="text-left py-2 font-semibold">Item</th>
                      <th className="text-left py-2 font-semibold">SKU</th>
                      <th className="text-right py-2 font-semibold">Qty</th>
                      <th className="text-right py-2 font-semibold">Units</th>
                      <th className="text-right py-2 font-semibold">Unit Price</th>
                      <th className="text-right py-2 font-semibold">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sale.items.map((item, idx) => (
                      <tr key={`${item.itemId}_${idx}`}>
                        <td className="py-2.5 font-medium text-slate-900">
                          {item.name}
                        </td>
                        <td className="py-2.5 font-mono text-slate-500">
                          {item.sku}
                        </td>
                        <td className="py-2.5 text-right tabular-nums">
                          {item.quantity} {item.unitLabel}
                        </td>
                        <td className="py-2.5 text-right tabular-nums text-slate-600">
                          {item.totalUnitsDeducted}
                        </td>
                        <td className="py-2.5 text-right tabular-nums">
                          {formatCurrency(item.unitPrice, c)}
                        </td>
                        <td className="py-2.5 text-right font-semibold tabular-nums">
                          {formatCurrency(item.lineTotal, c)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-200 flex flex-col sm:flex-row justify-between gap-4">
                <div className="text-xs text-slate-600 max-w-sm">
                  {sale.notes && (
                    <>
                      <p className="font-semibold text-slate-700">Notes</p>
                      <p className="mt-0.5">{sale.notes}</p>
                    </>
                  )}
                  {sale.installments.length > 0 && (
                    <div className="mt-3">
                      <p className="font-semibold text-slate-700">
                        Recorded Instalment Payments ({sale.installments.length})
                      </p>
                      <ul className="mt-1 space-y-0.5">
                        {sale.installments.map((inst) => (
                          <li key={inst.id} className="tabular-nums">
                            {inst.receiptNumber} · {formatDateTime(inst.date)} ·{' '}
                            {formatCurrency(inst.amount, c)} ({inst.paymentMethod})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="w-full sm:w-64 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Invoice Total</span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {formatCurrency(sale.totalAmount, c)}
                    </span>
                  </div>
                  {(sale.creditApplied ?? 0) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-600">Advance Credit Applied</span>
                      <span className="font-semibold tabular-nums text-indigo-700">
                        {formatCurrency(sale.creditApplied!, c)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-600">Total Amount Settled</span>
                    <span className="font-semibold tabular-nums text-emerald-700">
                      {formatCurrency(sale.amountPaid, c)}
                    </span>
                  </div>
                  {sale.splitPayments && sale.splitPayments.length > 0 && (
                    <div className="pl-2 space-y-0.5 text-[11px] text-slate-500">
                      {sale.splitPayments.map((part, idx) => (
                        <div key={`${part.method}_${idx}`} className="flex justify-between tabular-nums">
                          <span>
                            • {part.method}
                            {part.reference ? ` (${part.reference})` : ''}
                          </span>
                          <span>{formatCurrency(part.amount, c)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex justify-between pt-1.5 border-t border-slate-200 text-sm">
                    <span className="font-bold text-slate-900">Balance Due</span>
                    <span
                      className={`font-bold tabular-nums ${
                        balance > 0 ? 'text-red-600' : 'text-slate-900'
                      }`}
                    >
                      {formatCurrency(balance, c)}
                    </span>
                  </div>
                </div>
              </div>

              <p className="mt-6 pt-4 border-t border-dashed border-slate-200 text-center text-[11px] text-slate-500">
                Thank you for your patronage. Goods sold in good condition are subject to depot return rules.
              </p>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={voidPromptOpen}
        onClose={() => setVoidPromptOpen(false)}
        title={`Void Invoice ${sale.invoiceNumber}`}
        subtitle="Admin-only reversal: restores stock units, recalculates customer debt, and refunds applied advance credit."
        size="sm"
      >
        <form onSubmit={handleConfirmVoid} className="space-y-4">
          <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-900">
            This invoice remains in the audit history marked <strong>Voided</strong> and is excluded from financial revenue totals.
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Written Reason for Voiding *
            </label>
            <textarea
              rows={3}
              value={voidReason}
              onChange={(e) => {
                setVoidReason(e.target.value);
                if (voidError) setVoidError('');
              }}
              placeholder="e.g. Wrong crate quantity entered; customer returned goods immediately."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          {voidError && (
            <div className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{voidError}</span>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setVoidPromptOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
            >
              Confirm Void Invoice
            </button>
          </div>
        </form>
      </Modal>

      <PrintPreviewModal
        open={printPreviewOpen}
        onClose={() => setPrintPreviewOpen(false)}
        title={`Invoice_${sale.invoiceNumber}`}
        bodyHtml={invoiceHtml}
        theme={theme}
        onDownloadPdf={handleSavePdf}
        paperWidthMm={paperFormat === 'thermal80' ? 80 : undefined}
      />

      <EmailShareModal
        open={emailModalOpen}
        onClose={() => setEmailModalOpen(false)}
        defaultSubject={`${business.name} — Invoice ${sale.invoiceNumber}`}
        defaultBody={shareSummaryLines}
        theme={theme}
        onDownloadPdf={handleSavePdf}
      />
    </>
  );
};

