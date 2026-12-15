import { ModuleId, UserRole } from '../types';

export interface RolePermissions {
  accessibleModules: ModuleId[];
  canAddEditProducts: boolean;
  canEditProductPrices: boolean;
  canDeleteProducts: boolean;
  canAdjustInventory: boolean;
  canManagePurchases: boolean;
  canManageExpenses: boolean;
  canOperatePOS: boolean;
  canVoidInvoices: boolean;
  canManageCustomersSuppliers: boolean;
  canDeleteProtectedRecords: boolean;
  canRecordInstallmentPayments: boolean;
  canViewReports: boolean;
  canViewAuditLogs: boolean;
  canManageCategoriesUnits: boolean;
  canManageStaffAccounts: boolean;
  canImportData: boolean;
  canExportBackup: boolean;
  canRestoreDatabase: boolean;
  canEditBusinessSettings: boolean;
}

const PERMISSION_MAP: Record<UserRole, RolePermissions> = {
  Admin: {
    accessibleModules: [
      'dashboard',
      'inventory',
      'purchases',
      'pos',
      'adjustments',
      'directory',
      'installments',
      'expenses',
      'reports',
      'import_export',
      'settings',
      'help',
    ],
    canAddEditProducts: true,
    canEditProductPrices: true,
    canDeleteProducts: true,
    canAdjustInventory: true,
    canManagePurchases: true,
    canManageExpenses: true,
    canOperatePOS: true,
    canVoidInvoices: true,
    canManageCustomersSuppliers: true,
    canDeleteProtectedRecords: true,
    canRecordInstallmentPayments: true,
    canViewReports: true,
    canViewAuditLogs: true,
    canManageCategoriesUnits: true,
    canManageStaffAccounts: true,
    canImportData: true,
    canExportBackup: true,
    canRestoreDatabase: true,
    canEditBusinessSettings: true,
  },
  Manager: {
    accessibleModules: [
      'dashboard',
      'inventory',
      'purchases',
      'pos',
      'adjustments',
      'directory',
      'installments',
      'expenses',
      'reports',
      'import_export',
      'help',
    ],
    canAddEditProducts: true,
    canEditProductPrices: false, // Only Admin may change existing product prices
    canDeleteProducts: false,
    canAdjustInventory: true,
    canManagePurchases: true,
    canManageExpenses: true,
    canOperatePOS: true,
    canVoidInvoices: false,
    canManageCustomersSuppliers: true,
    canDeleteProtectedRecords: false,
    canRecordInstallmentPayments: true,
    canViewReports: true,
    canViewAuditLogs: false,
    canManageCategoriesUnits: false,
    canManageStaffAccounts: false,
    canImportData: true,
    canExportBackup: true,
    canRestoreDatabase: false,
    canEditBusinessSettings: false,
  },
  Cashier: {
    accessibleModules: [
      'dashboard',
      'pos',
      'inventory',
      'installments',
      'reports',
      'help',
    ],
    canAddEditProducts: false,
    canEditProductPrices: false,
    canDeleteProducts: false,
    canAdjustInventory: false,
    canManagePurchases: false,
    canManageExpenses: false,
    canOperatePOS: true,
    canVoidInvoices: false,
    canManageCustomersSuppliers: false,
    canDeleteProtectedRecords: false,
    canRecordInstallmentPayments: true,
    canViewReports: true,
    canViewAuditLogs: false,
    canManageCategoriesUnits: false,
    canManageStaffAccounts: false,
    canImportData: false,
    canExportBackup: false,
    canRestoreDatabase: false,
    canEditBusinessSettings: false,
  },
};

export function getPermissions(role: UserRole): RolePermissions {
  return PERMISSION_MAP[role];
}

export function canAccessModule(role: UserRole, moduleId: ModuleId): boolean {
  return PERMISSION_MAP[role].accessibleModules.includes(moduleId);
}

export function assertPermission(
  role: UserRole,
  permission: keyof Omit<RolePermissions, 'accessibleModules'>,
  actionLabel: string
): { allowed: boolean; error?: string } {
  if (PERMISSION_MAP[role][permission]) {
    return { allowed: true };
  }
  return {
    allowed: false,
    error: `Permission denied: ${role} role is not permitted to ${actionLabel}.`,
  };
}
