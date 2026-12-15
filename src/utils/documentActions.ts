import { jsPDF } from 'jspdf';
import {
  BusinessDetails,
  PaymentLedgerEntry,
  Sale,
  UnallocatedPayment,
} from '../types';
import {
  FinancialReportSummary,
  getInvoiceBalance,
} from './calculations';
import {
  formatCurrency,
  formatDateOnly,
  formatDateTime,
} from './formatters';

function formatPdfCurrency(amount: number, symbol: string): string {
  const safeSymbol = symbol === '₦' ? 'NGN ' : `${symbol} `;
  const formatted = new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(Number.isFinite(amount) ? amount : 0));
  return `${amount < 0 ? '-' : ''}${safeSymbol}${formatted}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface PrintOptions {
  paperWidthMm?: number;
}

/**
 * Prints an isolated standalone HTML document using a hidden iframe
 * so sidebars, modals, and scroll containers never clip the printout.
 */
export function printIsolatedHtml(
  documentTitle: string,
  bodyHtml: string,
  options?: PrintOptions
): { triggered: boolean; error?: string } {
  try {
    const existing = document.getElementById('eko-isolated-print-frame');
    if (existing) {
      existing.remove();
    }

    const isThermal = options?.paperWidthMm === 80;
    const iframe = document.createElement('iframe');
    iframe.id = 'eko-isolated-print-frame';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';

    const pageCss = isThermal
      ? '@page { size: 80mm auto; margin: 4mm; }'
      : '@page { size: A4; margin: 14mm; }';

    const thermalCss = isThermal
      ? `
      body {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        color: #000000;
        background: #ffffff;
        margin: 0 auto;
        padding: 2mm 0;
        width: 72mm;
        max-width: 72mm;
        font-size: 11px;
        line-height: 1.35;
      }
      .t-center { text-align: center; }
      .t-right { text-align: right; }
      .t-bold { font-weight: 700; }
      .t-rule { border-top: 1px dashed #334155; margin: 6px 0; }
      .t-row { display: flex; justify-content: space-between; gap: 6px; padding: 1.5px 0; font-variant-numeric: tabular-nums; }
      .t-item { margin-bottom: 5px; }
      .t-item-name { font-weight: 700; }
      .t-void { border: 1.5px solid #991b1b; color: #991b1b; padding: 4px; text-align: center; font-weight: 700; margin-bottom: 6px; }
      .t-badge { border: 1px solid #92400e; color: #92400e; padding: 2px 4px; text-align: center; font-weight: 700; font-size: 9px; margin-bottom: 6px; }
      `
      : '';

    const fullHtml = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(documentTitle)}</title>
    <style>
      ${pageCss}
      * { box-sizing: border-box; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        color: #0f172a;
        background: #ffffff;
        margin: 0;
        padding: 0;
        font-size: 12px;
        line-height: 1.45;
      }
      .header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        border-bottom: 2px solid #e2e8f0;
        padding-bottom: 12px;
        margin-bottom: 16px;
      }
      .title { font-size: 18px; font-weight: 700; margin: 0 0 4px; }
      .muted { color: #475569; font-size: 11px; margin: 2px 0; }
      .badge {
        display: inline-block;
        background: #fef3c7;
        color: #92400e;
        border: 1px solid #fcd34d;
        padding: 2px 8px;
        font-size: 10px;
        font-weight: 700;
        border-radius: 4px;
        margin-bottom: 8px;
      }
      .void-banner {
        background: #fef2f2;
        color: #991b1b;
        border: 1.5px solid #fca5a5;
        padding: 8px 12px;
        font-size: 11px;
        border-radius: 6px;
        margin-bottom: 14px;
      }
      .grid-4 {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 10px;
        margin-bottom: 16px;
      }
      .grid-2 {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 14px;
        margin-bottom: 16px;
      }
      .card {
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        padding: 10px 12px;
      }
      .card-label { font-size: 10px; color: #64748b; font-weight: 600; text-transform: uppercase; }
      .card-value { font-size: 15px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
      table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 8px;
        font-size: 11px;
      }
      th {
        text-align: left;
        border-bottom: 1.5px solid #cbd5e1;
        padding: 6px 4px;
        color: #475569;
        font-weight: 600;
      }
      td {
        border-bottom: 1px solid #e2e8f0;
        padding: 6px 4px;
        font-variant-numeric: tabular-nums;
      }
      .right { text-align: right; }
      .bold { font-weight: 700; }
      .section-title { font-size: 13px; font-weight: 700; margin: 14px 0 6px; }
      .totals-box { width: 280px; margin-left: auto; margin-top: 12px; }
      .totals-row { display: flex; justify-content: space-between; padding: 4px 0; font-variant-numeric: tabular-nums; }
      .totals-final { border-top: 1.5px solid #0f172a; margin-top: 4px; padding-top: 6px; font-weight: 700; font-size: 13px; }
      .footer { margin-top: 24px; padding-top: 10px; border-top: 1px dashed #cbd5e1; text-align: center; font-size: 10px; color: #64748b; }
      ${thermalCss}
    </style>
  </head>
  <body>${bodyHtml}</body>
</html>`;

    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      iframe.remove();
      return { triggered: false, error: 'Unable to initialize print frame.' };
    }

    doc.open();
    doc.write(fullHtml);
    doc.close();

    iframe.contentWindow.focus();
    iframe.contentWindow.print();

    setTimeout(() => {
      iframe.remove();
    }, 60_000);

    return { triggered: true };
  } catch (err) {
    return {
      triggered: false,
      error: err instanceof Error ? err.message : 'Print failed.',
    };
  }
}

export function buildFinancialReportHtml(
  report: FinancialReportSummary,
  business: BusinessDetails,
  isDemoData: boolean
): string {
  const c = business.currencySymbol;
  const rangeStr = `${formatDateOnly(report.startDate.toISOString())} to ${formatDateOnly(
    report.endDate.toISOString()
  )}`;

  const topValueRows = report.topProductsByValue
    .slice(0, 8)
    .map(
      (p) =>
        `<tr><td>${escapeHtml(p.name)}</td><td class="right">${p.unitsSold}</td><td class="right bold">${escapeHtml(
          formatCurrency(p.revenue, c)
        )}</td></tr>`
    )
    .join('');

  const expenseRows = report.expensesByCategory
    .slice(0, 8)
    .map(
      (e) =>
        `<tr><td>${escapeHtml(e.category)}</td><td class="right bold">${escapeHtml(
          formatCurrency(e.amount, c)
        )}</td></tr>`
    )
    .join('');

  return `
    ${isDemoData ? '<div class="badge">DEMO DATA REPORT</div>' : ''}
    <div class="header">
      <div>
        <h1 class="title">${escapeHtml(business.name)}</h1>
        <p class="muted">${escapeHtml(business.address)}</p>
        <p class="muted">${escapeHtml([business.phone, business.email].filter(Boolean).join(' · '))}</p>
      </div>
      <div style="text-align:right">
        <p class="bold" style="margin:0;font-size:13px;">${escapeHtml(
          report.period.toUpperCase()
        )} FINANCIAL REPORT</p>
        <p class="muted">${escapeHtml(rangeStr)}</p>
        <p class="muted">Generated: ${escapeHtml(formatDateTime(new Date().toISOString()))}</p>
      </div>
    </div>

    <div class="grid-4">
      <div class="card">
        <div class="card-label">Total Invoiced Sales</div>
        <div class="card-value">${escapeHtml(formatCurrency(report.totalInvoicedSales, c))}</div>
        <div class="muted">${report.invoicedCount} invoice(s)${report.voidedCount > 0 ? ` · ${report.voidedCount} voided` : ''}</div>
      </div>
      <div class="card">
        <div class="card-label">Cash Collected (Period)</div>
        <div class="card-value">${escapeHtml(formatCurrency(report.totalCashCollectedInPeriod, c))}</div>
        <div class="muted">Incl. ${escapeHtml(formatCurrency(report.installmentCashCollectedInPeriod, c))} instalments</div>
      </div>
      <div class="card">
        <div class="card-label">Gross Profit & COGS</div>
        <div class="card-value">${escapeHtml(formatCurrency(report.grossProfit, c))}</div>
        <div class="muted">${report.grossProfitMarginPct}% · COGS ${escapeHtml(formatCurrency(report.cogs, c))}</div>
      </div>
      <div class="card">
        <div class="card-label">Net Profit (After Expenses)</div>
        <div class="card-value">${escapeHtml(formatCurrency(report.netProfit, c))}</div>
        <div class="muted">${report.netProfitMarginPct}% · Expenses ${escapeHtml(formatCurrency(report.totalExpenses, c))}</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="section-title" style="margin-top:0">Collections by Payment Channel</div>
        <table>
          <tbody>
            <tr><td>Cash Collections</td><td class="right bold">${escapeHtml(formatCurrency(report.channelBreakdown.cash, c))}</td></tr>
            <tr><td>POS Terminal Collections</td><td class="right bold">${escapeHtml(formatCurrency(report.channelBreakdown.pos, c))}</td></tr>
            <tr><td>Bank Transfer Collections</td><td class="right bold">${escapeHtml(formatCurrency(report.channelBreakdown.bankTransfer, c))}</td></tr>
            <tr><td>Mixed / Instalment Deposits</td><td class="right bold">${escapeHtml(formatCurrency(report.channelBreakdown.installmentMixed, c))}</td></tr>
            <tr><td class="bold">Total Cash Collected</td><td class="right bold">${escapeHtml(formatCurrency(report.totalCashCollectedInPeriod, c))}</td></tr>
          </tbody>
        </table>
      </div>

      <div class="card">
        <div class="section-title" style="margin-top:0">Operating Expenses & Net Profit</div>
        ${
          report.expensesByCategory.length === 0
            ? '<p class="muted">No operating expenses recorded in this period.</p>'
            : `<table>
                <thead><tr><th>Expense Category</th><th class="right">Amount</th></tr></thead>
                <tbody>
                  ${expenseRows}
                  <tr><td class="bold">Total Operating Expenses</td><td class="right bold">${escapeHtml(formatCurrency(report.totalExpenses, c))}</td></tr>
                </tbody>
              </table>`
        }
        <p class="muted" style="margin-top:8px">All-Time Receivables: <strong>${escapeHtml(formatCurrency(report.totalAllTimeReceivables, c))}</strong></p>
      </div>
    </div>

    <div class="card">
      <div class="section-title" style="margin-top:0">Top-Selling Products</div>
      ${
        report.topProductsByValue.length === 0
          ? '<p class="muted">No product sales recorded in this period.</p>'
          : `<table>
              <thead><tr><th>Product</th><th class="right">Units</th><th class="right">Revenue</th></tr></thead>
              <tbody>${topValueRows}</tbody>
            </table>`
      }
    </div>

    <div class="footer">${escapeHtml(business.name)} · Financial Report</div>
  `;
}

export function buildInvoiceHtml(
  sale: Sale,
  business: BusinessDetails,
  isDemoData: boolean
): string {
  const c = business.currencySymbol;
  const balance = getInvoiceBalance(sale);
  const rows = sale.items
    .map(
      (item) =>
        `<tr>
          <td>${escapeHtml(item.name)}</td>
          <td>${escapeHtml(item.sku)}</td>
          <td class="right">${item.quantity} ${escapeHtml(item.unitLabel)}</td>
          <td class="right">${item.totalUnitsDeducted}</td>
          <td class="right">${escapeHtml(formatCurrency(item.unitPrice, c))}</td>
          <td class="right bold">${escapeHtml(formatCurrency(item.lineTotal, c))}</td>
        </tr>`
    )
    .join('');

  const splitRows =
    sale.splitPayments && sale.splitPayments.length > 0
      ? sale.splitPayments
          .map(
            (p) =>
              `<div class="totals-row muted"><span>• ${escapeHtml(p.method)}${p.reference ? ` (${escapeHtml(p.reference)})` : ''}</span><span>${escapeHtml(formatCurrency(p.amount, c))}</span></div>`
          )
          .join('')
      : '';

  return `
    ${isDemoData ? '<div class="badge">DEMO DATA INVOICE</div>' : ''}
    ${
      sale.voided || sale.paymentStatus === 'Voided'
        ? `<div class="void-banner"><strong>VOIDED INVOICE</strong> — Reversed by ${escapeHtml(sale.voidedBy || 'Admin')} on ${escapeHtml(formatDateTime(sale.voidedAt || ''))}. Reason: ${escapeHtml(sale.voidReason || 'Not specified')}</div>`
        : ''
    }
    <div class="header">
      <div>
        <h1 class="title">${escapeHtml(business.name)}</h1>
        <p class="muted">${escapeHtml(business.address)}</p>
        <p class="muted">${escapeHtml([business.phone, business.email].filter(Boolean).join(' · '))}</p>
      </div>
      <div style="text-align:right">
        <p class="bold" style="margin:0;font-size:13px;">SALES INVOICE</p>
        <p class="bold" style="margin:2px 0;font-size:15px;">${escapeHtml(sale.invoiceNumber)}</p>
        <p class="muted">${escapeHtml(formatDateTime(sale.date))}</p>
      </div>
    </div>

    <div class="grid-2">
      <div>
        <p class="card-label" style="margin:0">Billed To</p>
        <p class="bold" style="margin:3px 0">${escapeHtml(sale.customerName)}</p>
        ${sale.customerPhone ? `<p class="muted">${escapeHtml(sale.customerPhone)}</p>` : ''}
      </div>
      <div style="text-align:right">
        <p class="card-label" style="margin:0">Transaction Details</p>
        <p class="muted">Cashier: ${escapeHtml(sale.cashier)}</p>
        <p class="muted">Channel: ${escapeHtml(sale.paymentMethod)} · Status: ${escapeHtml(sale.paymentStatus)}</p>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th>SKU</th>
          <th class="right">Qty</th>
          <th class="right">Units</th>
          <th class="right">Unit Price</th>
          <th class="right">Line Total</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="totals-box">
      <div class="totals-row"><span>Invoice Total</span><span class="bold">${escapeHtml(formatCurrency(sale.totalAmount, c))}</span></div>
      ${
        (sale.creditApplied ?? 0) > 0
          ? `<div class="totals-row"><span>Advance Credit Applied</span><span class="bold">${escapeHtml(formatCurrency(sale.creditApplied!, c))}</span></div>`
          : ''
      }
      <div class="totals-row"><span>Total Amount Settled</span><span class="bold">${escapeHtml(formatCurrency(sale.amountPaid, c))}</span></div>
      ${splitRows}
      <div class="totals-row totals-final"><span>Balance Due</span><span>${escapeHtml(formatCurrency(balance, c))}</span></div>
    </div>

    ${sale.notes ? `<p class="muted" style="margin-top:14px"><strong>Notes:</strong> ${escapeHtml(sale.notes)}</p>` : ''}
    <div class="footer">Thank you for your patronage.</div>
  `;
}

export function buildThermalInvoiceHtml(
  sale: Sale,
  business: BusinessDetails,
  isDemoData: boolean
): string {
  const c = business.currencySymbol;
  const balance = getInvoiceBalance(sale);

  const itemsHtml = sale.items
    .map(
      (item) => `
      <div class="t-item">
        <div class="t-item-name">${escapeHtml(item.name)}</div>
        <div class="t-row">
          <span>${item.quantity} ${escapeHtml(item.unitLabel)} x ${escapeHtml(formatCurrency(item.unitPrice, c))}</span>
          <span class="t-bold">${escapeHtml(formatCurrency(item.lineTotal, c))}</span>
        </div>
      </div>`
    )
    .join('');

  const splitHtml =
    sale.splitPayments && sale.splitPayments.length > 0
      ? sale.splitPayments
          .map(
            (p) =>
              `<div class="t-row"><span>  ${escapeHtml(p.method)}</span><span>${escapeHtml(formatCurrency(p.amount, c))}</span></div>`
          )
          .join('')
      : '';

  return `
    ${isDemoData ? '<div class="t-badge">DEMO DATA RECEIPT</div>' : ''}
    ${
      sale.voided || sale.paymentStatus === 'Voided'
        ? `<div class="t-void">*** VOIDED RECEIPT ***<br/>${escapeHtml(sale.voidReason || '')}</div>`
        : ''
    }
    <div class="t-center">
      <div class="t-bold" style="font-size:13px;">${escapeHtml(business.name)}</div>
      ${business.address ? `<div>${escapeHtml(business.address)}</div>` : ''}
      ${business.phone ? `<div>Tel: ${escapeHtml(business.phone)}</div>` : ''}
    </div>
    <div class="t-rule"></div>
    <div class="t-row"><span>Receipt #:</span><span class="t-bold">${escapeHtml(sale.invoiceNumber)}</span></div>
    <div class="t-row"><span>Date:</span><span>${escapeHtml(formatDateTime(sale.date))}</span></div>
    <div class="t-row"><span>Customer:</span><span>${escapeHtml(sale.customerName)}</span></div>
    <div class="t-row"><span>Cashier:</span><span>${escapeHtml(sale.cashier)}</span></div>
    <div class="t-rule"></div>
    ${itemsHtml}
    <div class="t-rule"></div>
    <div class="t-row t-bold"><span>TOTAL</span><span>${escapeHtml(formatCurrency(sale.totalAmount, c))}</span></div>
    ${
      (sale.creditApplied ?? 0) > 0
        ? `<div class="t-row"><span>Credit Applied</span><span>${escapeHtml(formatCurrency(sale.creditApplied!, c))}</span></div>`
        : ''
    }
    <div class="t-row"><span>Paid (${escapeHtml(sale.paymentMethod)})</span><span>${escapeHtml(formatCurrency(sale.amountPaid, c))}</span></div>
    ${splitHtml}
    <div class="t-row t-bold"><span>BALANCE DUE</span><span>${escapeHtml(formatCurrency(balance, c))}</span></div>
    <div class="t-row"><span>Status:</span><span class="t-bold">${escapeHtml(sale.paymentStatus)}</span></div>
    <div class="t-rule"></div>
    <div class="t-center">
      <div>Thank you for your patronage!</div>
      <div style="font-size:9px;margin-top:2px;">Goods sold in good condition.</div>
    </div>
  `;
}

export function buildPaymentReceiptHtml(
  receiptNumber: string,
  entries: PaymentLedgerEntry[],
  unallocated: UnallocatedPayment | null | undefined,
  business: BusinessDetails,
  isDemoData: boolean
): string {
  const c = business.currencySymbol;
  const first = entries[0];
  const customerName = first?.customerName ?? unallocated?.customerName ?? '';
  const dateStr = first?.date ?? unallocated?.date ?? new Date().toISOString();
  const paymentMethod = first?.paymentMethod ?? unallocated?.paymentMethod ?? 'Cash';
  const recordedBy = first?.recordedBy ?? unallocated?.recordedBy ?? '';
  const reference = first?.reference ?? unallocated?.reference ?? '';
  const totalAllocated = entries.reduce((sum, e) => sum + e.amountApplied, 0);
  const unallocatedAmt = unallocated?.unallocatedAmount ?? 0;
  const totalReceived = totalAllocated + unallocatedAmt;

  const rows = entries
    .map(
      (e) =>
        `<tr>
          <td>${escapeHtml(e.invoiceNumber)}</td>
          <td class="right">${escapeHtml(formatCurrency(e.invoiceTotal, c))}</td>
          <td class="right">${escapeHtml(formatCurrency(e.balanceBefore, c))}</td>
          <td class="right bold">${escapeHtml(formatCurrency(e.amountApplied, c))}</td>
          <td class="right">${escapeHtml(formatCurrency(e.balanceAfter, c))}</td>
        </tr>`
    )
    .join('');

  return `
    ${isDemoData ? '<div class="badge">DEMO DATA RECEIPT</div>' : ''}
    <div class="header">
      <div>
        <h1 class="title">${escapeHtml(business.name)}</h1>
        <p class="muted">${escapeHtml(business.address)}</p>
        <p class="muted">${escapeHtml(business.phone)}</p>
      </div>
      <div style="text-align:right">
        <p class="bold" style="margin:0;font-size:13px;">INSTALMENT PAYMENT RECEIPT</p>
        <p class="bold" style="margin:2px 0;font-size:15px;">${escapeHtml(receiptNumber)}</p>
        <p class="muted">${escapeHtml(formatDateTime(dateStr))}</p>
      </div>
    </div>

    <div class="grid-2">
      <div>
        <p class="card-label" style="margin:0">Received From</p>
        <p class="bold" style="margin:3px 0">${escapeHtml(customerName)}</p>
      </div>
      <div style="text-align:right">
        <p class="card-label" style="margin:0">Payment Details</p>
        <p class="muted">Method: ${escapeHtml(paymentMethod)}${reference ? ` · Ref: ${escapeHtml(reference)}` : ''}</p>
        <p class="muted">Collected By: ${escapeHtml(recordedBy)}</p>
      </div>
    </div>

    ${
      entries.length > 0
        ? `<table>
            <thead>
              <tr>
                <th>Invoice #</th>
                <th class="right">Invoice Total</th>
                <th class="right">Balance Before</th>
                <th class="right">Amount Applied</th>
                <th class="right">Balance After</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>`
        : ''
    }

    <div class="totals-box">
      <div class="totals-row"><span>Total Cash Received</span><span class="bold">${escapeHtml(formatCurrency(totalReceived, c))}</span></div>
      <div class="totals-row"><span>Allocated to Invoices</span><span class="bold">${escapeHtml(formatCurrency(totalAllocated, c))}</span></div>
      ${
        unallocatedAmt > 0
          ? `<div class="totals-row"><span>Saved as Customer Advance Credit</span><span class="bold">${escapeHtml(formatCurrency(unallocatedAmt, c))}</span></div>`
          : ''
      }
    </div>

    <div class="footer">${escapeHtml(business.name)} · Instalment Receipt</div>
  `;
}

function triggerPdfDownload(doc: jsPDF, filename: string): string {
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export function buildFinancialReportPdf(
  report: FinancialReportSummary,
  business: BusinessDetails,
  isDemoData: boolean
): { doc: jsPDF; filename: string } {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const c = business.currencySymbol;
  let y = 48;

  const line = (text: string, x = 44, size = 10, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.text(text, x, y);
  };

  if (isDemoData) {
    doc.setTextColor(180, 83, 9);
    line('DEMO DATA REPORT', 44, 9, true);
    doc.setTextColor(15, 23, 42);
    y += 16;
  }

  line(business.name, 44, 16, true);
  line(`${report.period.toUpperCase()} FINANCIAL REPORT`, 380, 12, true);
  y += 16;
  line(business.address || '', 44, 9);
  line(
    `${formatDateOnly(report.startDate.toISOString())} - ${formatDateOnly(
      report.endDate.toISOString()
    )}`,
    380,
    9
  );
  y += 12;
  line([business.phone, business.email].filter(Boolean).join(' | '), 44, 9);
  y += 14;
  doc.setDrawColor(203, 213, 225);
  doc.line(44, y, 550, y);
  y += 22;

  line('EXECUTIVE SUMMARY', 44, 11, true);
  y += 16;
  const summaryRows = [
    [
      `Total Invoiced Sales (${report.invoicedCount} active${report.voidedCount > 0 ? `, ${report.voidedCount} voided` : ''})`,
      formatPdfCurrency(report.totalInvoicedSales, c),
    ],
    [
      'Actual Cash Collected in Period',
      formatPdfCurrency(report.totalCashCollectedInPeriod, c),
    ],
    [
      'Instalment Recoveries in Period',
      formatPdfCurrency(report.installmentCashCollectedInPeriod, c),
    ],
    [
      'All-Time Outstanding Receivables',
      formatPdfCurrency(report.totalAllTimeReceivables, c),
    ],
    ['Cost of Goods Sold (COGS)', formatPdfCurrency(report.cogs, c)],
    [
      `Gross Profit (${report.grossProfitMarginPct}% margin)`,
      formatPdfCurrency(report.grossProfit, c),
    ],
    ['Operating Expenses (Period)', formatPdfCurrency(report.totalExpenses, c)],
    [
      `Net Profit (${report.netProfitMarginPct}% margin)`,
      formatPdfCurrency(report.netProfit, c),
    ],
  ];

  for (const [label, val] of summaryRows) {
    line(label, 48, 10, false);
    doc.setFont('helvetica', 'bold');
    doc.text(val, 540, y, { align: 'right' });
    y += 16;
  }

  y += 10;
  doc.line(44, y, 550, y);
  y += 20;

  line('COLLECTIONS BY PAYMENT CHANNEL', 44, 11, true);
  y += 16;
  const channelRows = [
    ['Cash Collections', formatPdfCurrency(report.channelBreakdown.cash, c)],
    ['POS Terminal Collections', formatPdfCurrency(report.channelBreakdown.pos, c)],
    [
      'Bank Transfer Collections',
      formatPdfCurrency(report.channelBreakdown.bankTransfer, c),
    ],
    [
      'Mixed / Instalment Deposits',
      formatPdfCurrency(report.channelBreakdown.installmentMixed, c),
    ],
  ];

  for (const [label, val] of channelRows) {
    line(label, 48, 10, false);
    doc.setFont('helvetica', 'bold');
    doc.text(val, 540, y, { align: 'right' });
    y += 16;
  }

  if (report.expensesByCategory.length > 0) {
    y += 10;
    doc.line(44, y, 550, y);
    y += 20;
    line('OPERATING EXPENSES BY CATEGORY', 44, 11, true);
    y += 16;
    for (const expCat of report.expensesByCategory.slice(0, 8)) {
      if (y > 740) {
        doc.addPage();
        y = 48;
      }
      line(expCat.category, 48, 9, false);
      doc.setFont('helvetica', 'bold');
      doc.text(formatPdfCurrency(expCat.amount, c), 540, y, { align: 'right' });
      y += 14;
    }
  }

  y += 10;
  doc.line(44, y, 550, y);
  y += 20;

  line('TOP-SELLING PRODUCTS (PERIOD)', 44, 11, true);
  y += 16;
  if (report.topProductsByValue.length === 0) {
    line('No product sales recorded during this period.', 48, 10);
  } else {
    line('Product', 48, 9, true);
    doc.text('Units', 400, y, { align: 'right' });
    doc.text('Revenue', 540, y, { align: 'right' });
    y += 14;
    for (const p of report.topProductsByValue.slice(0, 10)) {
      if (y > 760) {
        doc.addPage();
        y = 48;
      }
      line(p.name.slice(0, 48), 48, 9, false);
      doc.text(String(p.unitsSold), 400, y, { align: 'right' });
      doc.text(formatPdfCurrency(p.revenue, c), 540, y, { align: 'right' });
      y += 14;
    }
  }

  const filename = `Eko_Drinks_Report_${report.period}_${report.startDate
    .toISOString()
    .slice(0, 10)}.pdf`;
  return { doc, filename };
}

export function downloadFinancialReportPdf(
  report: FinancialReportSummary,
  business: BusinessDetails,
  isDemoData: boolean
): string {
  const { doc, filename } = buildFinancialReportPdf(report, business, isDemoData);
  return triggerPdfDownload(doc, filename);
}

export function buildInvoicePdf(
  sale: Sale,
  business: BusinessDetails,
  isDemoData: boolean
): { doc: jsPDF; filename: string } {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const c = business.currencySymbol;
  const balance = getInvoiceBalance(sale);
  let y = 48;

  if (isDemoData) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(180, 83, 9);
    doc.text('DEMO DATA INVOICE', 44, y);
    doc.setTextColor(15, 23, 42);
    y += 16;
  }

  if (sale.voided || sale.paymentStatus === 'Voided') {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(153, 27, 27);
    doc.text(
      `VOIDED INVOICE (${sale.voidedBy || 'Admin'}) — ${sale.voidReason || 'No reason'}`,
      44,
      y
    );
    doc.setTextColor(15, 23, 42);
    y += 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(business.name, 44, y);
  doc.setFontSize(12);
  doc.text(`INVOICE ${sale.invoiceNumber}`, 550, y, { align: 'right' });
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(business.address || '', 44, y);
  doc.text(formatDateTime(sale.date), 550, y, { align: 'right' });
  y += 14;
  doc.text(`Customer: ${sale.customerName} ${sale.customerPhone ? `(${sale.customerPhone})` : ''}`, 44, y);
  doc.text(`Cashier: ${sale.cashier}`, 550, y, { align: 'right' });
  y += 18;

  doc.setDrawColor(203, 213, 225);
  doc.line(44, y, 550, y);
  y += 16;

  doc.setFont('helvetica', 'bold');
  doc.text('Item', 44, y);
  doc.text('Qty', 320, y, { align: 'right' });
  doc.text('Units', 380, y, { align: 'right' });
  doc.text('Unit Price', 460, y, { align: 'right' });
  doc.text('Line Total', 550, y, { align: 'right' });
  y += 10;
  doc.line(44, y, 550, y);
  y += 14;

  doc.setFont('helvetica', 'normal');
  for (const item of sale.items) {
    if (y > 740) {
      doc.addPage();
      y = 48;
    }
    doc.text(item.name.slice(0, 38), 44, y);
    doc.text(`${item.quantity} ${item.unitLabel}`, 320, y, { align: 'right' });
    doc.text(String(item.totalUnitsDeducted), 380, y, { align: 'right' });
    doc.text(formatPdfCurrency(item.unitPrice, c), 460, y, { align: 'right' });
    doc.text(formatPdfCurrency(item.lineTotal, c), 550, y, { align: 'right' });
    y += 15;
  }

  y += 8;
  doc.line(44, y, 550, y);
  y += 18;

  doc.setFont('helvetica', 'bold');
  doc.text('Invoice Total:', 360, y);
  doc.text(formatPdfCurrency(sale.totalAmount, c), 550, y, { align: 'right' });
  y += 15;
  if ((sale.creditApplied ?? 0) > 0) {
    doc.setFont('helvetica', 'normal');
    doc.text('Advance Credit Applied:', 360, y);
    doc.text(formatPdfCurrency(sale.creditApplied!, c), 550, y, { align: 'right' });
    y += 15;
  }
  doc.setFont('helvetica', 'bold');
  doc.text(`Paid (${sale.paymentMethod}):`, 360, y);
  doc.text(formatPdfCurrency(sale.amountPaid, c), 550, y, { align: 'right' });
  y += 15;
  if (sale.splitPayments && sale.splitPayments.length > 0) {
    doc.setFont('helvetica', 'normal');
    for (const part of sale.splitPayments) {
      doc.text(`  - ${part.method}:`, 360, y);
      doc.text(formatPdfCurrency(part.amount, c), 550, y, { align: 'right' });
      y += 13;
    }
    doc.setFont('helvetica', 'bold');
  }
  doc.setFontSize(11);
  doc.text('Balance Due:', 360, y);
  doc.text(formatPdfCurrency(balance, c), 550, y, { align: 'right' });

  const filename = `Invoice_${sale.invoiceNumber}.pdf`;
  return { doc, filename };
}

export function downloadInvoicePdf(
  sale: Sale,
  business: BusinessDetails,
  isDemoData: boolean
): string {
  const { doc, filename } = buildInvoicePdf(sale, business, isDemoData);
  return triggerPdfDownload(doc, filename);
}

export function buildPaymentReceiptPdf(
  receiptNumber: string,
  entries: PaymentLedgerEntry[],
  unallocated: UnallocatedPayment | null | undefined,
  business: BusinessDetails,
  isDemoData: boolean
): { doc: jsPDF; filename: string } {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const c = business.currencySymbol;
  const first = entries[0];
  const customerName = first?.customerName ?? unallocated?.customerName ?? '';
  const dateStr = first?.date ?? unallocated?.date ?? new Date().toISOString();
  const paymentMethod = first?.paymentMethod ?? unallocated?.paymentMethod ?? 'Cash';
  const recordedBy = first?.recordedBy ?? unallocated?.recordedBy ?? '';
  const totalAllocated = entries.reduce((sum, e) => sum + e.amountApplied, 0);
  const unallocatedAmt = unallocated?.unallocatedAmount ?? 0;
  const totalReceived = totalAllocated + unallocatedAmt;
  let y = 48;

  if (isDemoData) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(180, 83, 9);
    doc.text('DEMO DATA RECEIPT', 44, y);
    doc.setTextColor(15, 23, 42);
    y += 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(business.name, 44, y);
  doc.setFontSize(12);
  doc.text(`RECEIPT ${receiptNumber}`, 550, y, { align: 'right' });
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Received From: ${customerName}`, 44, y);
  doc.text(formatDateTime(dateStr), 550, y, { align: 'right' });
  y += 14;
  doc.text(`Method: ${paymentMethod}`, 44, y);
  doc.text(`Collected By: ${recordedBy}`, 550, y, { align: 'right' });
  y += 18;

  doc.setDrawColor(203, 213, 225);
  doc.line(44, y, 550, y);
  y += 16;

  if (entries.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.text('Invoice #', 44, y);
    doc.text('Before', 330, y, { align: 'right' });
    doc.text('Applied', 440, y, { align: 'right' });
    doc.text('After', 550, y, { align: 'right' });
    y += 10;
    doc.line(44, y, 550, y);
    y += 14;

    doc.setFont('helvetica', 'normal');
    for (const e of entries) {
      doc.text(e.invoiceNumber, 44, y);
      doc.text(formatPdfCurrency(e.balanceBefore, c), 330, y, { align: 'right' });
      doc.text(formatPdfCurrency(e.amountApplied, c), 440, y, { align: 'right' });
      doc.text(formatPdfCurrency(e.balanceAfter, c), 550, y, { align: 'right' });
      y += 15;
    }
    y += 8;
    doc.line(44, y, 550, y);
    y += 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.text('Total Cash Received:', 340, y);
  doc.text(formatPdfCurrency(totalReceived, c), 550, y, { align: 'right' });
  y += 15;
  doc.text('Allocated to Invoices:', 340, y);
  doc.text(formatPdfCurrency(totalAllocated, c), 550, y, { align: 'right' });
  if (unallocatedAmt > 0) {
    y += 15;
    doc.text('Unallocated Excess Cash:', 340, y);
    doc.text(formatPdfCurrency(unallocatedAmt, c), 550, y, { align: 'right' });
  }

  const filename = `Receipt_${receiptNumber}.pdf`;
  return { doc, filename };
}

export function downloadPaymentReceiptPdf(
  receiptNumber: string,
  entries: PaymentLedgerEntry[],
  unallocated: UnallocatedPayment | null | undefined,
  business: BusinessDetails,
  isDemoData: boolean
): string {
  const { doc, filename } = buildPaymentReceiptPdf(
    receiptNumber,
    entries,
    unallocated,
    business,
    isDemoData
  );
  return triggerPdfDownload(doc, filename);
}
