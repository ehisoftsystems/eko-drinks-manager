import { DrinkItem } from '../types';

export function formatCurrency(amount: number, symbol = '₦'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return `${safe < 0 ? '-' : ''}${symbol}${formatted}`;
}

export function formatCurrencyCompact(amount: number, symbol = '₦'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(safe) >= 1_000_000) {
    return `${symbol}${(safe / 1_000_000).toFixed(2)}M`;
  }
  if (Math.abs(safe) >= 100_000) {
    return `${symbol}${(safe / 1_000).toFixed(1)}K`;
  }
  return formatCurrency(safe, symbol);
}

export function pluralizeUnit(unit: string, count: number): string {
  if (count === 1) return unit;
  const lower = unit.toLowerCase();
  if (lower.endsWith('s') || lower.endsWith('ch') || lower.endsWith('sh')) {
    return lower.endsWith('s') ? unit : `${unit}es`;
  }
  if (lower.endsWith('y') && !/[aeiou]y$/i.test(lower)) {
    return `${unit.slice(0, -1)}ies`;
  }
  return `${unit}s`;
}

/**
 * Formats stock in individual units into readable package + loose breakdown.
 * Example: 100 bottles with 12 per crate -> "8 crates + 4 bottles (100 bottles total)"
 */
export function formatStockBreakdown(
  stockQty: number,
  unitsPerPackage: number,
  packageUnit: string,
  singleUnit: string
): string {
  const total = Math.max(0, Math.floor(stockQty));
  const perPkg = Math.max(1, Math.floor(unitsPerPackage));
  const packages = Math.floor(total / perPkg);
  const loose = total % perPkg;

  const pkgLabel = pluralizeUnit(packageUnit, packages).toLowerCase();
  const singleLabel = pluralizeUnit(singleUnit, loose).toLowerCase();
  const totalLabel = pluralizeUnit(singleUnit, total).toLowerCase();

  if (perPkg <= 1) {
    return `${total} ${totalLabel}`;
  }

  if (packages > 0 && loose > 0) {
    return `${packages} ${pkgLabel} + ${loose} ${singleLabel} (${total} ${totalLabel} total)`;
  }
  if (packages > 0) {
    return `${packages} ${pkgLabel} (${total} ${totalLabel} total)`;
  }
  return `${loose} ${singleLabel} (${total} ${totalLabel} total)`;
}

export function formatShortStockBreakdown(item: DrinkItem): string {
  const total = Math.max(0, Math.floor(item.stockQty));
  const perPkg = Math.max(1, Math.floor(item.unitsPerPackage));
  const packages = Math.floor(total / perPkg);
  const loose = total % perPkg;
  if (perPkg <= 1) return `${total} ${pluralizeUnit(item.unit, total)}`;
  if (packages > 0 && loose > 0) {
    return `${packages} ${pluralizeUnit(item.packageUnit, packages)} + ${loose} ${pluralizeUnit(item.unit, loose)}`;
  }
  if (packages > 0) {
    return `${packages} ${pluralizeUnit(item.packageUnit, packages)}`;
  }
  return `${loose} ${pluralizeUnit(item.unit, loose)}`;
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-NG', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateOnly(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-NG', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

export function generateId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function generateInvoiceNumber(existingSalesCount: number): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const seq = String(existingSalesCount + 1).padStart(4, '0');
  return `INV-${y}${m}${d}-${seq}`;
}

export function generateReceiptNumber(existingCount: number): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const seq = String(existingCount + 1).padStart(4, '0');
  return `RCP-${y}${m}${d}-${seq}`;
}

export function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function parseCsvText(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentCell.trim());
        if (currentRow.some((cell) => cell !== '')) rows.push(currentRow);
        currentRow = [];
        currentCell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentCell.trim());
        if (currentRow.some((cell) => cell !== '')) rows.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((cell) => cell !== '')) {
    rows.push(currentRow);
  }
  return rows;
}
