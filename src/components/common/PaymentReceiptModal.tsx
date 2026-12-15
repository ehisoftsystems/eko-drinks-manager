import React, { useMemo, useState } from 'react';
import {
  Printer,
  FileDown,
  MessageCircle,
  Mail,
  Copy,
  Check,
} from 'lucide-react';
import {
  BusinessDetails,
  PaymentLedgerEntry,
  UnallocatedPayment,
} from '../../types';
import {
  buildPaymentReceiptHtml,
  downloadPaymentReceiptPdf,
  printIsolatedHtml,
} from '../../utils/documentActions';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { ThemeTokens } from '../../utils/theme';
import { Modal } from './Modal';
import { EmailShareModal } from './EmailShareModal';
import { PrintPreviewModal } from './PrintPreviewModal';

interface PaymentReceiptModalProps {
  open: boolean;
  onClose: () => void;
  receiptNumber: string;
  entries: PaymentLedgerEntry[];
  unallocated?: UnallocatedPayment | null;
  business: BusinessDetails;
  theme: ThemeTokens;
  isDemoData: boolean;
}

export const PaymentReceiptModal: React.FC<PaymentReceiptModalProps> = ({
  open,
  onClose,
  receiptNumber,
  entries,
  unallocated,
  business,
  theme,
  isDemoData,
}) => {
  const [copied, setCopied] = useState(false);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);

  const receiptHtml = useMemo(
    () =>
      open && (entries.length > 0 || unallocated)
        ? buildPaymentReceiptHtml(
            receiptNumber,
            entries,
            unallocated,
            business,
            isDemoData
          )
        : '',
    [business, entries, isDemoData, open, receiptNumber, unallocated]
  );

  if (!open || (!entries.length && !unallocated)) return null;

  const first = entries[0];
  const customerName = first?.customerName ?? unallocated?.customerName ?? '';
  const dateStr = first?.date ?? unallocated?.date ?? new Date().toISOString();
  const paymentMethod = first?.paymentMethod ?? unallocated?.paymentMethod ?? 'Cash';
  const recordedBy = first?.recordedBy ?? unallocated?.recordedBy ?? '';
  const reference = first?.reference ?? unallocated?.reference ?? '';
  const notes = first?.notes ?? unallocated?.notes ?? '';

  const totalAllocated = entries.reduce((sum, e) => sum + e.amountApplied, 0);
  const unallocatedAmt = unallocated?.unallocatedAmount ?? 0;
  const totalReceived = totalAllocated + unallocatedAmt;
  const c = business.currencySymbol;

  const textSummary = [
    `${business.name} — Payment Receipt`,
    `Receipt: ${receiptNumber}`,
    `Date: ${formatDateTime(dateStr)}`,
    `Customer: ${customerName}`,
    `Method: ${paymentMethod}${reference ? ` (Ref: ${reference})` : ''}`,
    `Total Received: ${formatCurrency(totalReceived, c)}`,
    `Allocated to Invoices: ${formatCurrency(totalAllocated, c)}`,
    ...entries.map(
      (e) =>
        `- ${e.invoiceNumber}: Applied ${formatCurrency(e.amountApplied, c)} (Bal: ${formatCurrency(e.balanceBefore, c)} -> ${formatCurrency(e.balanceAfter, c)})`
    ),
    unallocatedAmt > 0
      ? `Unallocated Excess Cash: ${formatCurrency(unallocatedAmt, c)}`
      : '',
    `Recorded By: ${recordedBy}`,
  ]
    .filter(Boolean)
    .join('\n');

  const handlePrint = () => {
    printIsolatedHtml(`Receipt ${receiptNumber}`, receiptHtml);
    setPrintPreviewOpen(true);
  };

  const handleSavePdf = () => {
    downloadPaymentReceiptPdf(
      receiptNumber,
      entries,
      unallocated,
      business,
      isDemoData
    );
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(textSummary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const area = document.createElement('textarea');
      area.value = textSummary;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={`Payment Receipt ${receiptNumber}`}
        subtitle="Instalment collection allocation receipt"
        size="lg"
      >
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
              >
                <Printer className="w-3.5 h-3.5" />
                Print Receipt
              </button>
              <button
                type="button"
                onClick={handleSavePdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" />
                Save as PDF
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(textSummary)}`}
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
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <div className="print-sheet bg-white border border-slate-200 rounded-lg p-6 text-slate-900">
            {isDemoData && (
              <div className="mb-3 px-2.5 py-1 bg-amber-50 border border-amber-200 rounded text-[11px] font-medium text-amber-800 inline-block">
                DEMO DATA RECEIPT
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{business.name}</h3>
                <p className="text-xs text-slate-600 mt-0.5">{business.address}</p>
                <p className="text-xs text-slate-600">{business.phone}</p>
              </div>
              <div className="sm:text-right">
                <p className="text-xs font-semibold text-slate-500">
                  INSTALMENT PAYMENT RECEIPT
                </p>
                <p className="text-base font-mono font-bold text-slate-900 mt-0.5">
                  {receiptNumber}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  {formatDateTime(dateStr)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-b border-slate-200 text-xs">
              <div>
                <p className="font-semibold text-slate-500">Received From</p>
                <p className="text-sm font-semibold text-slate-900 mt-0.5">
                  {customerName}
                </p>
              </div>
              <div className="sm:text-right">
                <p className="font-semibold text-slate-500">Payment Details</p>
                <p className="text-slate-700 mt-0.5">
                  Method: {paymentMethod}
                  {reference ? ` · Ref: ${reference}` : ''}
                </p>
                <p className="text-slate-700">Collected By: {recordedBy}</p>
              </div>
            </div>

            {entries.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="text-left py-2 font-semibold">Invoice #</th>
                      <th className="text-right py-2 font-semibold">Invoice Total</th>
                      <th className="text-right py-2 font-semibold">Balance Before</th>
                      <th className="text-right py-2 font-semibold">Amount Applied</th>
                      <th className="text-right py-2 font-semibold">Balance After</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {entries.map((entry) => (
                      <tr key={entry.id}>
                        <td className="py-2.5 font-mono font-medium text-slate-900">
                          {entry.invoiceNumber}
                        </td>
                        <td className="py-2.5 text-right tabular-nums text-slate-600">
                          {formatCurrency(entry.invoiceTotal, c)}
                        </td>
                        <td className="py-2.5 text-right tabular-nums text-slate-700">
                          {formatCurrency(entry.balanceBefore, c)}
                        </td>
                        <td className="py-2.5 text-right tabular-nums font-semibold text-emerald-700">
                          {formatCurrency(entry.amountApplied, c)}
                        </td>
                        <td className="py-2.5 text-right tabular-nums font-medium text-slate-900">
                          {formatCurrency(entry.balanceAfter, c)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-5 pt-4 border-t border-slate-200 flex flex-col sm:flex-row justify-between gap-4 text-xs">
              <div className="text-slate-600 max-w-sm">
                {notes && (
                  <>
                    <p className="font-semibold text-slate-700">Notes</p>
                    <p className="mt-0.5">{notes}</p>
                  </>
                )}
                {unallocatedAmt > 0 && (
                  <div className="mt-2 p-2.5 rounded bg-amber-50 border border-amber-200 text-amber-900">
                    <p className="font-semibold">Unallocated Excess Cash Recorded</p>
                    <p className="mt-0.5 tabular-nums">
                      {formatCurrency(unallocatedAmt, c)} exceeded the selected
                      invoice balance and is recorded separately as unallocated
                      cash (not absorbed).
                    </p>
                  </div>
                )}
              </div>

              <div className="w-full sm:w-64 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">Total Cash Received</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(totalReceived, c)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Allocated to Invoices</span>
                  <span className="font-semibold tabular-nums text-emerald-700">
                    {formatCurrency(totalAllocated, c)}
                  </span>
                </div>
                {unallocatedAmt > 0 && (
                  <div className="flex justify-between text-amber-800">
                    <span>Unallocated Excess</span>
                    <span className="font-semibold tabular-nums">
                      {formatCurrency(unallocatedAmt, c)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </Modal>

      <PrintPreviewModal
        open={printPreviewOpen}
        onClose={() => setPrintPreviewOpen(false)}
        title={`Receipt_${receiptNumber}`}
        bodyHtml={receiptHtml}
        theme={theme}
        onDownloadPdf={handleSavePdf}
      />

      <EmailShareModal
        open={emailModalOpen}
        onClose={() => setEmailModalOpen(false)}
        defaultSubject={`${business.name} — Payment Receipt ${receiptNumber}`}
        defaultBody={textSummary}
        theme={theme}
        onDownloadPdf={handleSavePdf}
      />
    </>
  );
};
