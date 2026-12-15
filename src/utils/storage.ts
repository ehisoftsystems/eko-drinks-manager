import { createDemoDatabase } from '../data/demoData';
import { ActiveSession, AppDatabase, AuditLog, UserRole } from '../types';
import {
  reconcileAllCustomerBalances,
  reconcileAllCustomerCredits,
  reconcileAllSupplierPayables,
} from './calculations';
import { generateId } from './formatters';

export const DB_STORAGE_KEY = 'eko_drinks_manager_db_v1';
export const SESSION_STORAGE_KEY = 'eko_drinks_manager_session_v1';

export function loadDatabase(): AppDatabase {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (!raw) {
      const demo = createDemoDatabase();
      saveDatabase(demo);
      return demo;
    }
    const parsed = JSON.parse(raw) as Partial<AppDatabase>;
    if (!parsed || !Array.isArray(parsed.staffAccounts) || !parsed.businessDetails) {
      const demo = createDemoDatabase();
      saveDatabase(demo);
      return demo;
    }
    const creditLedger = Array.isArray(parsed.customerCreditLedger)
      ? parsed.customerCreditLedger
      : [];
    const expenses = Array.isArray(parsed.expenses) ? parsed.expenses : [];
    const purchaseOrders = Array.isArray(parsed.purchaseOrders)
      ? parsed.purchaseOrders
      : [];

    const hydrated: AppDatabase = {
      version: parsed.version || '1.0.0',
      isDemoData: Boolean(parsed.isDemoData),
      lastBackupAt: parsed.lastBackupAt,
      businessDetails: {
        ...parsed.businessDetails,
        idleLockMinutes:
          typeof parsed.businessDetails.idleLockMinutes === 'number'
            ? parsed.businessDetails.idleLockMinutes
            : 15,
      },
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      singleUnits: Array.isArray(parsed.singleUnits) ? parsed.singleUnits : ['Bottle', 'Can'],
      packageUnits: Array.isArray(parsed.packageUnits) ? parsed.packageUnits : ['Crate', 'Carton', 'Pack'],
      staffAccounts: parsed.staffAccounts,
      inventory: Array.isArray(parsed.inventory) ? parsed.inventory : [],
      suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      sales: Array.isArray(parsed.sales) ? parsed.sales : [],
      inventoryAdjustments: Array.isArray(parsed.inventoryAdjustments)
        ? parsed.inventoryAdjustments
        : [],
      paymentLedger: Array.isArray(parsed.paymentLedger) ? parsed.paymentLedger : [],
      unallocatedPayments: Array.isArray(parsed.unallocatedPayments)
        ? parsed.unallocatedPayments
        : [],
      customerCreditLedger: creditLedger,
      expenses,
      purchaseOrders,
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
    hydrated.customers = reconcileAllCustomerCredits(
      reconcileAllCustomerBalances(hydrated.customers, hydrated.sales),
      creditLedger
    );
    hydrated.suppliers = reconcileAllSupplierPayables(
      hydrated.suppliers,
      purchaseOrders
    );
    return hydrated;
  } catch {
    const demo = createDemoDatabase();
    saveDatabase(demo);
    return demo;
  }
}

export function saveDatabase(db: AppDatabase): void {
  localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
}

export function loadSession(): ActiveSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveSession;
    if (!parsed?.userId || !parsed?.role) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: ActiveSession | null): void {
  if (!session) {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } else {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  }
}

export function createAuditEntry(params: {
  user: string;
  role: UserRole;
  action: string;
  module: string;
  details: string;
}): AuditLog {
  return {
    id: generateId('aud'),
    date: new Date().toISOString(),
    user: params.user,
    role: params.role,
    action: params.action,
    module: params.module,
    details: params.details,
  };
}

export function validateBackupPayload(
  raw: unknown
): { valid: boolean; error?: string; database?: AppDatabase } {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Backup file is not a valid JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  const requiredArrays = [
    'categories',
    'staffAccounts',
    'inventory',
    'suppliers',
    'customers',
    'sales',
    'inventoryAdjustments',
    'paymentLedger',
    'auditLogs',
  ];

  for (const key of requiredArrays) {
    if (!Array.isArray(obj[key])) {
      return { valid: false, error: `Invalid backup schema: missing or invalid "${key}" array.` };
    }
  }

  if (!obj.businessDetails || typeof obj.businessDetails !== 'object') {
    return { valid: false, error: 'Invalid backup schema: missing businessDetails.' };
  }

  const staff = obj.staffAccounts as Array<Record<string, unknown>>;
  const hasAdmin = staff.some((s) => s.role === 'Admin' && s.active !== false);
  if (!hasAdmin) {
    return { valid: false, error: 'Backup must contain at least one active Admin account.' };
  }

  const db = obj as unknown as AppDatabase;
  const creditLedger = Array.isArray(db.customerCreditLedger)
    ? db.customerCreditLedger
    : [];
  const expenses = Array.isArray(db.expenses) ? db.expenses : [];
  const purchaseOrders = Array.isArray(db.purchaseOrders)
    ? db.purchaseOrders
    : [];
  const reconciledCustomers = reconcileAllCustomerCredits(
    reconcileAllCustomerBalances(db.customers, db.sales),
    creditLedger
  );
  const reconciledSuppliers = reconcileAllSupplierPayables(
    db.suppliers,
    purchaseOrders
  );

  return {
    valid: true,
    database: {
      ...db,
      isDemoData: Boolean(db.isDemoData),
      businessDetails: {
        ...db.businessDetails,
        idleLockMinutes:
          typeof db.businessDetails.idleLockMinutes === 'number'
            ? db.businessDetails.idleLockMinutes
            : 15,
      },
      singleUnits: Array.isArray(db.singleUnits) ? db.singleUnits : ['Bottle', 'Can'],
      packageUnits: Array.isArray(db.packageUnits) ? db.packageUnits : ['Crate', 'Carton', 'Pack'],
      unallocatedPayments: Array.isArray(db.unallocatedPayments) ? db.unallocatedPayments : [],
      customerCreditLedger: creditLedger,
      expenses,
      purchaseOrders,
      customers: reconciledCustomers,
      suppliers: reconciledSuppliers,
    },
  };
}
