export type UserRole = 'Admin' | 'Manager' | 'Cashier';

export type ThemeId = 'drinks_man' | 'drinks_biz_invent';

export type ModuleId =
  | 'dashboard'
  | 'inventory'
  | 'purchases'
  | 'pos'
  | 'adjustments'
  | 'directory'
  | 'installments'
  | 'expenses'
  | 'reports'
  | 'import_export'
  | 'settings'
  | 'help';

export interface BusinessDetails {
  name: string;
  address: string;
  phone: string;
  email: string;
  currencySymbol: string;
  theme: ThemeId;
  idleLockMinutes?: number; // 0 = disabled, default 15
}

export interface StaffAccount {
  id: string;
  fullName: string;
  username: string;
  password: string;
  role: UserRole;
  phone: string;
  email: string;
  avatarUrl?: string;
  active: boolean;
  isDemo?: boolean;
  createdAt: string;
}

export interface DrinkItem {
  id: string;
  name: string;
  sku: string;
  category: string;
  size: string;
  unit: string;
  packageUnit: string;
  costPricePackage: number;
  sellingPricePackage: number;
  sellingPriceSingle: number;
  stockQty: number; // Always stored in individual units
  minAlertQty: number; // In individual units
  unitsPerPackage: number;
  supplierId: string;
  description: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  outstandingPayable?: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  outstandingBalance: number;
  advanceCredit?: number;
}

export type PaymentMethod =
  | 'Cash'
  | 'Bank Transfer'
  | 'POS Terminal'
  | 'Installment Mixed';

export type PaymentStatus = 'Paid' | 'Installment' | 'Unpaid' | 'Voided';

export interface SplitPaymentPart {
  method: 'Cash' | 'Bank Transfer' | 'POS Terminal';
  amount: number;
  reference?: string;
}

export type SaleUnitMode =
  | 'package'
  | 'package_three_quarter'
  | 'package_half'
  | 'package_quarter'
  | 'single';

export interface SaleItem {
  itemId: string;
  name: string;
  sku: string;
  unitMode: SaleUnitMode;
  unitLabel: string;
  quantity: number; // Quantity of packages, fractional packages, or single units sold
  unitsPerPackage: number;
  totalUnitsDeducted: number; // Exact individual units deducted
  unitPrice: number; // Selling price per full/fractional package or per single unit
  costPricePerUnit: number; // Cost per single unit at time of sale
  lineTotal: number;
}

export interface InstallmentPayment {
  id: string;
  date: string;
  amount: number;
  paymentMethod: PaymentMethod;
  notes: string;
  receiptNumber: string;
  recordedBy: string;
  reference: string;
}

export interface Sale {
  id: string;
  invoiceNumber: string;
  date: string;
  customerId: string; // 'walk-in' for guest walk-in
  customerName: string;
  customerPhone: string;
  items: SaleItem[];
  totalAmount: number;
  amountPaid: number;
  creditApplied?: number; // Portion of amountPaid settled via Customer Advance Credit
  paymentMethod: PaymentMethod;
  splitPayments?: SplitPaymentPart[];
  paymentStatus: PaymentStatus;
  installments: InstallmentPayment[];
  cashier: string;
  notes: string;
  voided?: boolean;
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
}

export interface PaymentLedgerEntry {
  id: string;
  receiptNumber: string;
  date: string;
  customerId: string;
  customerName: string;
  saleId: string;
  invoiceNumber: string;
  amountApplied: number;
  invoiceTotal: number;
  balanceBefore: number;
  balanceAfter: number;
  paymentMethod: PaymentMethod;
  reference: string;
  notes: string;
  recordedBy: string;
}

export interface UnallocatedPayment {
  id: string;
  receiptNumber: string;
  date: string;
  customerId: string;
  customerName: string;
  totalReceived: number;
  totalAllocated: number;
  unallocatedAmount: number;
  paymentMethod: PaymentMethod;
  reference: string;
  notes: string;
  recordedBy: string;
}

export interface CustomerCreditEntry {
  id: string;
  date: string;
  customerId: string;
  customerName: string;
  type: 'credit_added' | 'credit_applied';
  amount: number;
  source: string;
  referenceId?: string;
  recordedBy: string;
}

export type ExpenseCategory =
  | 'Generator Fuel & Diesel'
  | 'Electricity & Utilities'
  | 'Staff Salaries & Wages'
  | 'Shop Rent & Levies'
  | 'Transport & Offloading'
  | 'POS & Bank Charges'
  | 'Maintenance & Repairs'
  | 'Other Expense';

export interface Expense {
  id: string;
  date: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  paymentMethod: 'Cash' | 'Bank Transfer' | 'POS Terminal';
  reference: string;
  recordedBy: string;
}

export type PurchaseOrderStatus = 'Paid' | 'Partial' | 'Unpaid';

export interface PurchaseOrderItem {
  itemId: string;
  name: string;
  sku: string;
  unitMode: 'package' | 'single';
  unitLabel: string;
  quantity: number;
  unitsPerPackage: number;
  totalUnitsAdded: number;
  costPerPackage: number;
  costPerUnit: number;
  lineTotal: number;
}

export interface SupplierPayment {
  id: string;
  date: string;
  amount: number;
  paymentMethod: 'Cash' | 'Bank Transfer' | 'POS Terminal';
  reference: string;
  notes: string;
  recordedBy: string;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  date: string;
  supplierId: string;
  supplierName: string;
  waybillNumber: string;
  items: PurchaseOrderItem[];
  totalAmount: number;
  amountPaid: number;
  paymentStatus: PurchaseOrderStatus;
  payments: SupplierPayment[];
  updateProductCost: boolean;
  recordedBy: string;
  notes: string;
}

export type AdjustmentType =
  | 'Additional Stock (Purchase / Restock)'
  | 'Return of Sold Items'
  | 'Broken / Damaged / Busted Drinks'
  | 'Personal Consumption'
  | 'Gifted / Given Out'
  | 'Other';

export interface InventoryAdjustment {
  id: string;
  date: string;
  adjustmentType: AdjustmentType;
  itemId: string;
  itemName: string;
  quantity: number; // Always in individual units
  costPricePerUnit: number;
  totalCostValue: number;
  direction: 'in' | 'out';
  reason: string;
  reference: string;
  recordedBy: string;
  entryMode?: 'single' | 'package';
  packageQty?: number;
  looseQty?: number;
  packageUnitLabel?: string;
  costPricePerPackage?: number;
}

export interface AuditLog {
  id: string;
  date: string;
  user: string;
  role: UserRole;
  action: string;
  module: string;
  details: string;
}

export interface AppDatabase {
  version: string;
  isDemoData: boolean;
  lastBackupAt?: string;
  businessDetails: BusinessDetails;
  categories: string[];
  singleUnits: string[];
  packageUnits: string[];
  staffAccounts: StaffAccount[];
  inventory: DrinkItem[];
  suppliers: Supplier[];
  customers: Customer[];
  sales: Sale[];
  inventoryAdjustments: InventoryAdjustment[];
  paymentLedger: PaymentLedgerEntry[];
  unallocatedPayments: UnallocatedPayment[];
  customerCreditLedger?: CustomerCreditEntry[];
  expenses?: Expense[];
  purchaseOrders?: PurchaseOrder[];
  auditLogs: AuditLog[];
}

export interface ActiveSession {
  userId: string;
  username: string;
  fullName: string;
  role: UserRole;
  loginAt: string;
  isDemoSession: boolean;
}
