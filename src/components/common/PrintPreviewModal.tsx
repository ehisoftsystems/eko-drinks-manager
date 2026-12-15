import React from 'react';
import { Printer, FileDown, Download } from 'lucide-react';
import { printIsolatedHtml } from '../../utils/documentActions';
import { ThemeTokens } from '../../utils/theme';
import { Modal } from './Modal';

interface PrintPreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  bodyHtml: string;
  theme: ThemeTokens;
  onDownloadPdf: () => void;
  paperWidthMm?: number;
}

const PREVIEW_EXTRA_CSS = `
  .void-banner { background: #fef2f2; color: #991b1b; border: 1.5px solid #fca5a5; padding: 8px 12px; font-size: 11px; border-radius: 6px; margin-bottom: 14px; }
  .t-center { text-align: center; }
  .t-right { text-align: right; }
  .t-bold { font-weight: 700; }
  .t-rule { border-top: 1px dashed #334155; margin: 6px 0; }
  .t-row { display: flex; justify-content: space-between; gap: 6px; padding: 1.5px 0; font-variant-numeric: tabular-nums; }
  .t-item { margin-bottom: 5px; }
  .t-item-name { font-weight: 700; }
  .t-void { border: 1.5px solid #991b1b; color: #991b1b; padding: 4px; text-align: center; font-weight: 700; margin-bottom: 6px; }
  .t-badge { border: 1px solid #92400e; color: #92400e; padding: 2px 4px; text-align: center; font-weight: 700; font-size: 9px; margin-bottom: 6px; }
`;

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  open,
  onClose,
  title,
  bodyHtml,
  theme,
  onDownloadPdf,
  paperWidthMm,
}) => {
  if (!open) return null;

  const isThermal = paperWidthMm === 80;
  const safeTitle = title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const handleTriggerPrint = () => {
    printIsolatedHtml(title, bodyHtml, { paperWidthMm });
  };

  const handleDownloadHtml = () => {
    const pageCss = isThermal
      ? '@page { size: 80mm auto; margin: 4mm; }'
      : '@page { size: A4; margin: 14mm; }';
    const bodyWidthCss = isThermal
      ? 'font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; width: 72mm; max-width: 72mm; margin: 12px auto; font-size: 11px; line-height: 1.35;'
      : 'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; max-width: 820px; margin: 24px auto; padding: 0 16px; font-size: 12px; line-height: 1.45;';
    const htmlDoc = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${safeTitle}</title>
    <style>
      ${pageCss}
      body { ${bodyWidthCss} }
      .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 12px; margin-bottom: 16px; }
      .title { font-size: 18px; font-weight: 700; margin: 0 0 4px; }
      .muted { color: #475569; font-size: 11px; margin: 2px 0; }
      .badge { display: inline-block; background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; padding: 2px 8px; font-size: 10px; font-weight: 700; border-radius: 4px; margin-bottom: 8px; }
      .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
      .grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; margin-bottom: 16px; }
      .card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; }
      .card-label { font-size: 10px; color: #64748b; font-weight: 600; text-transform: uppercase; }
      .card-value { font-size: 15px; font-weight: 700; margin-top: 4px; }
      table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 11px; }
      th { text-align: left; border-bottom: 1.5px solid #cbd5e1; padding: 6px 4px; color: #475569; font-weight: 600; }
      td { border-bottom: 1px solid #e2e8f0; padding: 6px 4px; }
      .right { text-align: right; }
      .bold { font-weight: 700; }
      .section-title { font-size: 13px; font-weight: 700; margin: 14px 0 6px; }
      .totals-box { width: 260px; margin-left: auto; margin-top: 12px; }
      .totals-row { display: flex; justify-content: space-between; padding: 4px 0; }
      .totals-final { border-top: 1.5px solid #0f172a; margin-top: 4px; padding-top: 6px; font-weight: 700; font-size: 13px; }
      .footer { margin-top: 24px; padding-top: 10px; border-top: 1px dashed #cbd5e1; text-align: center; font-size: 10px; color: #64748b; }
      ${PREVIEW_EXTRA_CSS}
    </style>
  </head>
  <body>${bodyHtml}<script>window.onload = function() { window.print(); };</script></body>
</html>`;
    const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const previewBodyCss = isThermal
    ? 'font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;color:#000;background:#fff;margin:16px auto;padding:12px;width:72mm;max-width:72mm;font-size:11px;line-height:1.35;border:1px solid #cbd5e1;'
    : 'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;background:#fff;margin:0;padding:20px;font-size:12px;line-height:1.45;';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Print Preview — ${title}`}
      subtitle="If your browser preview blocks the print dialog, download PDF or Printable HTML"
      size="xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTriggerPrint}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
            >
              <Printer className="w-3.5 h-3.5" />
              Print Now
            </button>
            <button
              type="button"
              onClick={onDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5" />
              Save as PDF
            </button>
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download Printable HTML
            </button>
          </div>
        </div>

        <div className="bg-slate-100 p-4 rounded-lg border border-slate-200 overflow-auto max-h-[60vh]">
          <iframe
            title={`Print preview for ${title}`}
            srcDoc={`<!doctype html><html><head><meta charset="utf-8" /><style>body{${previewBodyCss}}.header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #e2e8f0;padding-bottom:12px;margin-bottom:16px}.title{font-size:18px;font-weight:700;margin:0 0 4px}.muted{color:#475569;font-size:11px;margin:2px 0}.badge{display:inline-block;background:#fef3c7;color:#92400e;border:1px solid #fcd34d;padding:2px 8px;font-size:10px;font-weight:700;border-radius:4px;margin-bottom:8px}.grid-4{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px}.grid-2{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin-bottom:16px}.card{border:1px solid #cbd5e1;border-radius:6px;padding:10px 12px}.card-label{font-size:10px;color:#64748b;font-weight:600;text-transform:uppercase}.card-value{font-size:15px;font-weight:700;margin-top:4px}table{width:100%;border-collapse:collapse;margin-top:8px;font-size:11px}th{text-align:left;border-bottom:1.5px solid #cbd5e1;padding:6px 4px;color:#475569;font-weight:600}td{border-bottom:1px solid #e2e8f0;padding:6px 4px}.right{text-align:right}.bold{font-weight:700}.section-title{font-size:13px;font-weight:700;margin:14px 0 6px}.totals-box{width:260px;margin-left:auto;margin-top:12px}.totals-row{display:flex;justify-content:space-between;padding:4px 0}.totals-final{border-top:1.5px solid #0f172a;margin-top:4px;padding-top:6px;font-weight:700;font-size:13px}.footer{margin-top:24px;padding-top:10px;border-top:1px dashed #cbd5e1;text-align:center;font-size:10px;color:#64748b}${PREVIEW_EXTRA_CSS}</style></head><body>${bodyHtml}</body></html>`}
            className="w-full h-[520px] bg-white rounded border border-slate-200"
          />
        </div>
      </div>
    </Modal>
  );
};
