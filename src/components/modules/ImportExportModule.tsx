import React, { useState } from 'react';
import {
  Download,
  Upload,
  Database,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  RefreshCw,
} from 'lucide-react';
import {
  ActiveSession,
  AppDatabase,
  Customer,
  DrinkItem,
  Supplier,
} from '../../types';
import {
  escapeCsvCell,
  formatDateTime,
  generateId,
  parseCsvText,
} from '../../utils/formatters';
import { getPermissions } from '../../utils/permissions';
import { validateBackupPayload } from '../../utils/storage';
import { ThemeTokens } from '../../utils/theme';
import { Modal } from '../common/Modal';

interface ImportExportModuleProps {
  db: AppDatabase;
  session: ActiveSession;
  theme: ThemeTokens;
  onImportProducts: (items: DrinkItem[], duplicateStrategy: 'skip' | 'update') => void;
  onImportCustomers: (customers: Customer[], duplicateStrategy: 'skip' | 'update') => void;
  onImportSuppliers: (suppliers: Supplier[], duplicateStrategy: 'skip' | 'update') => void;
  onRestoreDatabase: (newDb: AppDatabase) => void;
  onResetToDemo: () => void;
  onBackupExported?: () => void;
  notify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

type ImportKind = 'products' | 'customers' | 'suppliers';

interface ParsedRowPreview {
  rowNum: number;
  raw: Record<string, string>;
  valid: boolean;
  errors: string[];
  isDuplicate: boolean;
  duplicateReason?: string;
}

export const ImportExportModule: React.FC<ImportExportModuleProps> = ({
  db,
  session,
  theme,
  onImportProducts,
  onImportCustomers,
  onImportSuppliers,
  onRestoreDatabase,
  onResetToDemo,
  onBackupExported,
  notify,
}) => {
  const [importKind, setImportKind] = useState<ImportKind>('products');
  const [duplicateStrategy, setDuplicateStrategy] = useState<'skip' | 'update'>('skip');
  const [previewRows, setPreviewRows] = useState<ParsedRowPreview[]>([]);
  const [fileName, setFileName] = useState('');

  // Backup restore confirmation state
  const [pendingRestoreDb, setPendingRestoreDb] = useState<AppDatabase | null>(null);
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);

  const perms = getPermissions(session.role);

  const downloadFile = (content: string, name: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadTemplate = (kind: ImportKind) => {
    if (kind === 'products') {
      const headers = [
        'name',
        'sku',
        'category',
        'size',
        'unit',
        'packageUnit',
        'unitsPerPackage',
        'costPricePackage',
        'sellingPricePackage',
        'sellingPriceSingle',
        'stockQty',
        'minAlertQty',
        'supplierName',
        'description',
      ];
      const sample = [
        'Gulder Lager Beer',
        'DRK-GULD-60',
        'Lager Beer',
        '60cl',
        'Bottle',
        'Crate',
        '12',
        '10200',
        '12000',
        '1050',
        '48',
        '24',
        'Nigerian Breweries Depot Ikeja',
        '60cl Gulder bottle, 12 per crate',
      ];
      downloadFile(
        `${headers.join(',')}\n${sample.map(escapeCsvCell).join(',')}\n`,
        'eko_products_template.csv',
        'text/csv;charset=utf-8;'
      );
    } else if (kind === 'customers') {
      const headers = ['name', 'phone', 'email', 'address'];
      const sample = [
        'Surulere Palace Bar',
        '+234 803 555 0199',
        'palacebar@example.ng',
        '12 Bode Thomas, Surulere, Lagos',
      ];
      downloadFile(
        `${headers.join(',')}\n${sample.map(escapeCsvCell).join(',')}\n`,
        'eko_customers_template.csv',
        'text/csv;charset=utf-8;'
      );
    } else {
      const headers = ['name', 'contactPerson', 'phone', 'email', 'address'];
      const sample = [
        'International Breweries Plc',
        'Segun Adeyinka',
        '+234 802 440 8821',
        'depot@intbrew.ng',
        'Sagamu Expressway Depot',
      ];
      downloadFile(
        `${headers.join(',')}\n${sample.map(escapeCsvCell).join(',')}\n`,
        'eko_suppliers_template.csv',
        'text/csv;charset=utf-8;'
      );
    }
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const matrix = parseCsvText(text);
      if (matrix.length < 2) {
        notify('error', 'Empty CSV', 'CSV file must contain a header row and at least one data row.');
        setPreviewRows([]);
        return;
      }

      const headers = matrix[0].map((h) => h.trim());
      const rows: ParsedRowPreview[] = matrix.slice(1).map((cells, idx) => {
        const raw: Record<string, string> = {};
        headers.forEach((h, colIdx) => {
          raw[h] = cells[colIdx] ?? '';
        });

        const errors: string[] = [];
        let isDuplicate = false;
        let duplicateReason = '';

        if (importKind === 'products') {
          if (!raw.name) errors.push('Missing name');
          if (!raw.sku) errors.push('Missing SKU');
          const upp = Number(raw.unitsPerPackage);
          if (!Number.isFinite(upp) || upp < 1) errors.push('unitsPerPackage must be >= 1');
          const cost = Number(raw.costPricePackage);
          if (!Number.isFinite(cost) || cost < 0) errors.push('Invalid costPricePackage');
          const sellPkg = Number(raw.sellingPricePackage);
          if (!Number.isFinite(sellPkg) || sellPkg < 0) errors.push('Invalid sellingPricePackage');
          const sellSingle = Number(raw.sellingPriceSingle);
          if (!Number.isFinite(sellSingle) || sellSingle < 0) errors.push('Invalid sellingPriceSingle');
          const stock = Number(raw.stockQty ?? 0);
          if (!Number.isFinite(stock) || stock < 0) errors.push('stockQty cannot be negative');

          const dup = db.inventory.find(
            (p) => p.sku.toLowerCase() === (raw.sku || '').toLowerCase()
          );
          if (dup) {
            isDuplicate = true;
            duplicateReason = `Matches existing SKU ${dup.sku}`;
          }
        } else if (importKind === 'customers') {
          if (!raw.name) errors.push('Missing customer name');
          if (!raw.phone) errors.push('Missing phone');
          const dup = db.customers.find(
            (c) =>
              c.phone.replace(/\s+/g, '') === (raw.phone || '').replace(/\s+/g, '') ||
              c.name.toLowerCase() === (raw.name || '').toLowerCase()
          );
          if (dup) {
            isDuplicate = true;
            duplicateReason = `Matches customer "${dup.name}"`;
          }
        } else {
          if (!raw.name) errors.push('Missing company name');
          if (!raw.phone) errors.push('Missing phone');
          const dup = db.suppliers.find(
            (s) => s.name.toLowerCase() === (raw.name || '').toLowerCase()
          );
          if (dup) {
            isDuplicate = true;
            duplicateReason = `Matches supplier "${dup.name}"`;
          }
        }

        return {
          rowNum: idx + 2,
          raw,
          valid: errors.length === 0,
          errors,
          isDuplicate,
          duplicateReason,
        };
      });

      setPreviewRows(rows);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCommitImport = () => {
    const validRows = previewRows.filter((r) => r.valid);
    if (validRows.length === 0) {
      notify('error', 'No Valid Rows', 'Fix validation errors before importing.');
      return;
    }

    if (importKind === 'products') {
      const supplierByName = new Map(
        db.suppliers.map((s) => [s.name.toLowerCase(), s.id])
      );
      const parsed: DrinkItem[] = validRows.map(({ raw }) => ({
        id: generateId('item'),
        name: raw.name,
        sku: raw.sku.toUpperCase(),
        category: raw.category || db.categories[0] || 'Lager Beer',
        size: raw.size || '60cl',
        unit: raw.unit || 'Bottle',
        packageUnit: raw.packageUnit || 'Crate',
        unitsPerPackage: Math.max(1, Math.floor(Number(raw.unitsPerPackage) || 1)),
        costPricePackage: Math.max(0, Number(raw.costPricePackage) || 0),
        sellingPricePackage: Math.max(0, Number(raw.sellingPricePackage) || 0),
        sellingPriceSingle: Math.max(0, Number(raw.sellingPriceSingle) || 0),
        stockQty: Math.max(0, Math.floor(Number(raw.stockQty) || 0)),
        minAlertQty: Math.max(0, Math.floor(Number(raw.minAlertQty) || 12)),
        supplierId:
          supplierByName.get((raw.supplierName || '').toLowerCase()) ?? '',
        description: raw.description || '',
      }));
      onImportProducts(parsed, duplicateStrategy);
    } else if (importKind === 'customers') {
      const parsed: Customer[] = validRows.map(({ raw }) => ({
        id: generateId('cust'),
        name: raw.name,
        phone: raw.phone,
        email: raw.email || '',
        address: raw.address || '',
        outstandingBalance: 0,
      }));
      onImportCustomers(parsed, duplicateStrategy);
    } else {
      const parsed: Supplier[] = validRows.map(({ raw }) => ({
        id: generateId('sup'),
        name: raw.name,
        contactPerson: raw.contactPerson || '',
        phone: raw.phone,
        email: raw.email || '',
        address: raw.address || '',
      }));
      onImportSuppliers(parsed, duplicateStrategy);
    }

    setPreviewRows([]);
    setFileName('');
  };

  const handleExportFullBackup = () => {
    const json = JSON.stringify(db, null, 2);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(
      json,
      `eko_drinks_backup_${stamp}.json`,
      'application/json;charset=utf-8;'
    );
    onBackupExported?.();
    notify('success', 'Full Backup Exported', 'Complete database snapshot downloaded.');
  };

  const handleBackupFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!perms.canRestoreDatabase) {
      notify(
        'error',
        'Permission Denied',
        'Only Administrators can restore a database backup.'
      );
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const validation = validateBackupPayload(parsed);
        if (!validation.valid || !validation.database) {
          notify('error', 'Invalid Backup File', validation.error || 'Malformed JSON backup.');
          return;
        }
        setPendingRestoreDb(validation.database);
        setRestoreConfirmOpen(true);
      } catch {
        notify('error', 'Invalid JSON', 'Selected file could not be parsed as JSON.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmRestore = () => {
    if (!pendingRestoreDb || !perms.canRestoreDatabase) return;
    onRestoreDatabase(pendingRestoreDb);
    setPendingRestoreDb(null);
    setRestoreConfirmOpen(false);
  };

  const validCount = previewRows.filter((r) => r.valid).length;
  const errorCount = previewRows.filter((r) => !r.valid).length;
  const dupCount = previewRows.filter((r) => r.isDuplicate).length;

  return (
    <div className="space-y-6">
      {/* CSV Import Section */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
              <FileSpreadsheet className={`w-4 h-4 ${theme.primaryText}`} />
              CSV / Spreadsheet Bulk Import
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Download a template, upload CSV rows, inspect validation & duplicate checks, then commit.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['products', 'Products'],
                ['customers', 'Customers'],
                ['suppliers', 'Suppliers'],
              ] as Array<[ImportKind, string]>
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setImportKind(k);
                  setPreviewRows([]);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  importKind === k
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => handleDownloadTemplate(importKind)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Download {importKind} CSV Template
          </button>

          <label
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer ${theme.primaryBtn}`}
          >
            <Upload className="w-3.5 h-3.5" />
            Upload CSV File
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvUpload}
              className="hidden"
            />
          </label>

          <div className="flex items-center gap-2 text-xs text-slate-600 ml-auto">
            <span>Duplicate handling:</span>
            <select
              value={duplicateStrategy}
              onChange={(e) =>
                setDuplicateStrategy(e.target.value as 'skip' | 'update')
              }
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
            >
              <option value="skip">Skip Existing Duplicates</option>
              <option value="update">Update Existing Records</option>
            </select>
          </div>
        </div>

        {previewRows.length > 0 && (
          <div className="space-y-3 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <span>
                  File: <strong>{fileName}</strong>
                </span>
                <span className="text-emerald-700 font-medium">
                  Valid: {validCount}
                </span>
                <span className="text-red-600 font-medium">
                  Errors: {errorCount}
                </span>
                <span className="text-amber-700 font-medium">
                  Duplicates: {dupCount}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewRows([])}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 bg-white"
                >
                  Clear Preview
                </button>
                <button
                  type="button"
                  onClick={handleCommitImport}
                  disabled={validCount === 0}
                  className={`px-3.5 py-1.5 rounded-lg font-semibold disabled:opacity-50 ${theme.primaryBtn}`}
                >
                  Commit {validCount} Valid Row(s)
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-72">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="text-left py-2 px-3 font-semibold">Row</th>
                    <th className="text-left py-2 px-3 font-semibold">Name</th>
                    <th className="text-left py-2 px-3 font-semibold">Identifier</th>
                    <th className="text-left py-2 px-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewRows.map((r) => (
                    <tr key={r.rowNum}>
                      <td className="py-2 px-3 tabular-nums text-slate-500">
                        #{r.rowNum}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-900">
                        {r.raw.name || '—'}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-600">
                        {r.raw.sku || r.raw.phone || '—'}
                      </td>
                      <td className="py-2 px-3">
                        {!r.valid ? (
                          <span className="text-red-600 font-medium">
                            Invalid: {r.errors.join(', ')}
                          </span>
                        ) : r.isDuplicate ? (
                          <span className="text-amber-700 font-medium">
                            Duplicate ({r.duplicateReason}) — Will {duplicateStrategy}
                          </span>
                        ) : (
                          <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Ready
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Full Database Backup & Restore */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
            <Database className={`w-4 h-4 ${theme.primaryText}`} />
            Export Complete Database Backup
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Downloads a full JSON snapshot containing Business Settings,
            Categories, Units, Staff Accounts, Inventory, Suppliers, Customers,
            Sales Invoices, Purchase Orders, Expenses, Inventory Adjustments, Payment Ledger, and Audit Logs.
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            Last backup:{' '}
            <span className="font-semibold text-slate-700">
              {db.lastBackupAt ? formatDateTime(db.lastBackupAt) : 'Not recorded yet'}
            </span>
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={handleExportFullBackup}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg ${theme.primaryBtn}`}
            >
              <Download className="w-4 h-4" />
              Export Full JSON Backup
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            Restore Database Backup (Administrator Only)
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Restoring a backup replaces every record in localStorage. Always
            export a current snapshot before performing a restore.
          </p>
          {perms.canRestoreDatabase ? (
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-red-300 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer">
                <Upload className="w-4 h-4" />
                Select Backup JSON to Restore
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleBackupFileSelect}
                  className="hidden"
                />
              </label>

              {!db.isDemoData && (
                <button
                  type="button"
                  onClick={onResetToDemo}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Load Demo Dataset
                </button>
              )}
            </div>
          ) : (
            <p className="text-xs font-medium text-red-600 pt-1">
              Restricted: Only Administrators are permitted to restore backups.
            </p>
          )}
        </div>
      </div>

      {/* Destructive Restore Confirmation Modal */}
      <Modal
        open={restoreConfirmOpen}
        onClose={() => {
          setRestoreConfirmOpen(false);
          setPendingRestoreDb(null);
        }}
        title="Confirm Destructive Database Restoration"
        size="sm"
      >
        {pendingRestoreDb && (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 leading-relaxed">
              <strong>Warning:</strong> Proceeding will permanently overwrite all
              current business data, inventory, sales, and customer balances with
              the selected backup file.
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1 tabular-nums">
              <p>
                Backup Business: <strong>{pendingRestoreDb.businessDetails.name}</strong>
              </p>
              <p>Products: {pendingRestoreDb.inventory.length}</p>
              <p>Customers: {pendingRestoreDb.customers.length}</p>
              <p>Sales Invoices: {pendingRestoreDb.sales.length}</p>
              <p>Staff Accounts: {pendingRestoreDb.staffAccounts.length}</p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setRestoreConfirmOpen(false);
                  setPendingRestoreDb(null);
                }}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRestore}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold"
              >
                Overwrite & Restore Backup
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
