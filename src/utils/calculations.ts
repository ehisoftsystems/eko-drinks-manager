import {
  AdjustmentType,
  Customer,
  CustomerCreditEntry,
  DrinkItem,
  Expense,
  InventoryAdjustment,
  PaymentLedgerEntry,
  PaymentMethod,
  PaymentStatus,
  PurchaseOrder,
  PurchaseOrderStatus,
  Sale,
  SaleItem,
  SaleUnitMode,
  Supplier,
  UnallocatedPayment,
} from '../types';
import { generateId, generateReceiptNumber } from './formatters';

export function getUnitCostPrice(item: DrinkItem): number {
  const perPkg = Math.max(1, item.unitsPerPackage);
  return Math.round((item.costPricePackage / perPkg) * 100) / 100;
}

export function calculateStockFromPackagesAndLoose(
  packages: number,
  looseUnits: number,
  unitsPerPackage: number
): number {
  const safePkg = Math.max(0, Math.floor(packages || 0));
  const safeLoose = Math.max(0, Math.floor(looseUnits || 0));
  const perPkg = Math.max(1, Math.floor(unitsPerPackage || 1));
  return safePkg * perPkg + safeLoose;
}

export function getUnitsPerSaleMode(
  unitsPerPackage: number,
  unitMode: SaleUnitMode
): { valid: boolean; units: number } {
  const perPkg = Math.max(1, Math.floor(unitsPerPackage || 1));
  switch (unitMode) {
    case 'single':
      return { valid: true, units: 1 };
    case 'package':
      return { valid: true, units: perPkg };
    case 'package_half':
      return perPkg % 2 === 0
        ? { valid: true, units: perPkg / 2 }
        : { valid: false, units: 0 };
    case 'package_quarter':
      return perPkg % 4 === 0
        ? { valid: true, units: perPkg / 4 }
        : { valid: false, units: 0 };
    case 'package_three_quarter':
      return perPkg % 4 === 0
        ? { valid: true, units: (perPkg * 3) / 4 }
        : { valid: false, units: 0 };
  }
}

export function getSaleModeUnitPrice(
  item: Pick<DrinkItem, 'sellingPricePackage' | 'sellingPriceSingle'>,
  unitMode: SaleUnitMode
): number {
  switch (unitMode) {
    case 'single':
      return item.sellingPriceSingle;
    case 'package':
      return item.sellingPricePackage;
    case 'package_three_quarter':
      return Math.round(item.sellingPricePackage * 0.75 * 100) / 100;
    case 'package_half':
      return Math.round(item.sellingPricePackage * 0.5 * 100) / 100;
    case 'package_quarter':
      return Math.round(item.sellingPricePackage * 0.25 * 100) / 100;
  }
}

export function getSaleModeLabel(
  item: Pick<DrinkItem, 'unit' | 'packageUnit'>,
  unitMode: SaleUnitMode
): string {
  switch (unitMode) {
    case 'single':
      return item.unit;
    case 'package':
      return item.packageUnit;
    case 'package_three_quarter':
      return `(3/4 ${item.packageUnit})`;
    case 'package_half':
      return `(1/2 ${item.packageUnit})`;
    case 'package_quarter':
      return `(1/4 ${item.packageUnit})`;
  }
}

export interface CartValidationResult {
  valid: boolean;
  totalStock: number;
  qtyAlreadyInCartUnits: number;
  availableUnits: number;
  maxAdditionalInSelectedMode: number;
  requestedUnits: number;
  errorMessage?: string;
}

export function validateCartStockAddition(
  item: DrinkItem,
  existingCartItems: Array<{
    itemId: string;
    unitMode: SaleUnitMode;
    quantity: number;
    unitsPerPackage: number;
  }>,
  unitMode: SaleUnitMode,
  addQuantity: number,
  replaceMode = false
): CartValidationResult {
  const totalStock = Math.max(0, Math.floor(item.stockQty));
  const perPkg = Math.max(1, Math.floor(item.unitsPerPackage));
  const modeSpec = getUnitsPerSaleMode(perPkg, unitMode);
  const modeLabel = getSaleModeLabel(item, unitMode);

  // Sum units already in cart for this product across all unit modes
  const qtyAlreadyInCartUnits = existingCartItems
    .filter((c) => c.itemId === item.id && !(replaceMode && c.unitMode === unitMode))
    .reduce((sum, c) => {
      const cSpec = getUnitsPerSaleMode(perPkg, c.unitMode);
      return sum + c.quantity * (cSpec.valid ? cSpec.units : 0);
    }, 0);

  const availableUnits = Math.max(0, totalStock - qtyAlreadyInCartUnits);

  if (!modeSpec.valid || modeSpec.units <= 0) {
    return {
      valid: false,
      totalStock,
      qtyAlreadyInCartUnits,
      availableUnits,
      maxAdditionalInSelectedMode: 0,
      requestedUnits: 0,
      errorMessage: `${modeLabel} is not available for ${item.name} because ${perPkg} ${item.unit}(s)/${item.packageUnit} cannot split evenly into whole ${item.unit}s.`,
    };
  }

  const multiplier = modeSpec.units;
  const maxAdditionalInSelectedMode = Math.floor(availableUnits / multiplier);
  const requestedUnits = Math.max(0, Math.floor(addQuantity)) * multiplier;

  if (addQuantity <= 0) {
    return {
      valid: false,
      totalStock,
      qtyAlreadyInCartUnits,
      availableUnits,
      maxAdditionalInSelectedMode,
      requestedUnits,
      errorMessage: 'Quantity must be at least 1.',
    };
  }

  if (requestedUnits > availableUnits) {
    return {
      valid: false,
      totalStock,
      qtyAlreadyInCartUnits,
      availableUnits,
      maxAdditionalInSelectedMode,
      requestedUnits,
      errorMessage: `Insufficient stock for ${item.name}. Total stock: ${totalStock} ${item.unit}(s), Already in cart: ${qtyAlreadyInCartUnits} ${item.unit}(s), Available: ${availableUnits} ${item.unit}(s), Max addable (${modeLabel}): ${maxAdditionalInSelectedMode}.`,
    };
  }

  return {
    valid: true,
    totalStock,
    qtyAlreadyInCartUnits,
    availableUnits,
    maxAdditionalInSelectedMode,
    requestedUnits,
  };
}

export function validateFinalSaleStock(
  cartItems: SaleItem[],
  inventory: DrinkItem[]
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const requestedByItem = new Map<string, number>();

  for (const line of cartItems) {
    const prev = requestedByItem.get(line.itemId) ?? 0;
    requestedByItem.set(line.itemId, prev + line.totalUnitsDeducted);
  }

  for (const [itemId, totalRequested] of requestedByItem.entries()) {
    const product = inventory.find((p) => p.id === itemId);
    if (!product) {
      errors.push(`Product (${itemId}) no longer exists in inventory.`);
      continue;
    }
    if (totalRequested <= 0) {
      errors.push(`Invalid requested quantity for ${product.name}.`);
      continue;
    }
    if (totalRequested > product.stockQty) {
      errors.push(
        `${product.name}: Requested ${totalRequested} ${product.unit}(s), but only ${product.stockQty} available.`
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

export function computeSalePaymentStatus(
  totalAmount: number,
  amountPaid: number
): PaymentStatus {
  const roundedTotal = Math.round(totalAmount * 100) / 100;
  const roundedPaid = Math.round(amountPaid * 100) / 100;
  if (roundedPaid >= roundedTotal) return 'Paid';
  if (roundedPaid > 0) return 'Installment';
  return 'Unpaid';
}

export function getInvoiceBalance(sale: Sale): number {
  if (sale.voided || sale.paymentStatus === 'Voided') return 0;
  return Math.max(0, Math.round((sale.totalAmount - sale.amountPaid) * 100) / 100);
}

/**
 * Reconciles a customer's outstanding balance strictly from their actual unpaid (non-voided) invoices.
 */
export function reconcileCustomerBalance(
  customerId: string,
  sales: Sale[]
): number {
  const sum = sales
    .filter((s) => s.customerId === customerId && !s.voided)
    .reduce((acc, s) => acc + getInvoiceBalance(s), 0);
  return Math.round(sum * 100) / 100;
}

export function reconcileAllCustomerBalances(
  customers: Customer[],
  sales: Sale[]
): Customer[] {
  return customers.map((c) => ({
    ...c,
    outstandingBalance: reconcileCustomerBalance(c.id, sales),
  }));
}

export function reconcileCustomerCredit(
  customerId: string,
  creditLedger: CustomerCreditEntry[]
): number {
  const sum = creditLedger
    .filter((e) => e.customerId === customerId)
    .reduce(
      (acc, e) => (e.type === 'credit_added' ? acc + e.amount : acc - e.amount),
      0
    );
  return Math.max(0, Math.round(sum * 100) / 100);
}

export function reconcileAllCustomerCredits(
  customers: Customer[],
  creditLedger: CustomerCreditEntry[]
): Customer[] {
  return customers.map((c) => ({
    ...c,
    advanceCredit: reconcileCustomerCredit(c.id, creditLedger),
  }));
}

export function getPurchaseOrderBalance(po: PurchaseOrder): number {
  return Math.max(0, Math.round((po.totalAmount - po.amountPaid) * 100) / 100);
}

export function computePurchaseOrderStatus(
  totalAmount: number,
  amountPaid: number
): PurchaseOrderStatus {
  const roundedTotal = Math.round(totalAmount * 100) / 100;
  const roundedPaid = Math.round(amountPaid * 100) / 100;
  if (roundedPaid >= roundedTotal) return 'Paid';
  if (roundedPaid > 0) return 'Partial';
  return 'Unpaid';
}

export function reconcileSupplierPayable(
  supplierId: string,
  purchaseOrders: PurchaseOrder[]
): number {
  const sum = purchaseOrders
    .filter((po) => po.supplierId === supplierId)
    .reduce((acc, po) => acc + getPurchaseOrderBalance(po), 0);
  return Math.round(sum * 100) / 100;
}

export function reconcileAllSupplierPayables(
  suppliers: Supplier[],
  purchaseOrders: PurchaseOrder[]
): Supplier[] {
  return suppliers.map((s) => ({
    ...s,
    outstandingPayable: reconcileSupplierPayable(s.id, purchaseOrders),
  }));
}

export interface AllocationPreviewLine {
  saleId: string;
  invoiceNumber: string;
  invoiceDate: string;
  invoiceTotal: number;
  balanceBefore: number;
  amountApplied: number;
  balanceAfter: number;
}

export interface PaymentAllocationPreview {
  lines: AllocationPreviewLine[];
  totalReceived: number;
  totalAllocated: number;
  unallocatedAmount: number;
}

/**
 * Mandatory Payment-Engine Rules:
 * 1. Allocate to oldest unpaid invoice first (FIFO by date asc) unless targetSaleId is specified.
 * 2. Never overpay any invoice.
 * 3. Unallocated excess cash is explicitly tracked, never silently absorbed.
 */
export function previewPaymentAllocation(
  customerId: string,
  amountReceived: number,
  sales: Sale[],
  targetSaleId?: string
): PaymentAllocationPreview {
  const cleanAmount = Math.max(0, Math.round(amountReceived * 100) / 100);

  let candidateInvoices = sales
    .filter((s) => s.customerId === customerId && getInvoiceBalance(s) > 0)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  if (targetSaleId && targetSaleId !== 'FIFO') {
    candidateInvoices = candidateInvoices.filter((s) => s.id === targetSaleId);
  }

  let remaining = cleanAmount;
  const lines: AllocationPreviewLine[] = [];

  for (const inv of candidateInvoices) {
    if (remaining <= 0) break;
    const balanceBefore = getInvoiceBalance(inv);
    const amountApplied = Math.min(remaining, balanceBefore);
    const balanceAfter = Math.round((balanceBefore - amountApplied) * 100) / 100;

    lines.push({
      saleId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: inv.date,
      invoiceTotal: inv.totalAmount,
      balanceBefore,
      amountApplied: Math.round(amountApplied * 100) / 100,
      balanceAfter,
    });

    remaining = Math.round((remaining - amountApplied) * 100) / 100;
  }

  const totalAllocated = Math.round(
    lines.reduce((sum, l) => sum + l.amountApplied, 0) * 100
  ) / 100;
  const unallocatedAmount = Math.round((cleanAmount - totalAllocated) * 100) / 100;

  return {
    lines,
    totalReceived: cleanAmount,
    totalAllocated,
    unallocatedAmount,
  };
}

export interface ExecuteAllocationResult {
  updatedSales: Sale[];
  updatedCustomers: Customer[];
  newLedgerEntries: PaymentLedgerEntry[];
  unallocatedRecord: UnallocatedPayment | null;
  newCreditEntry: CustomerCreditEntry | null;
  receiptNumber: string;
  preview: PaymentAllocationPreview;
}

export function executeCustomerPaymentAllocation(params: {
  customerId: string;
  customerName: string;
  amountReceived: number;
  paymentMethod: PaymentMethod;
  reference: string;
  notes: string;
  recordedBy: string;
  targetSaleId?: string;
  sales: Sale[];
  customers: Customer[];
  existingReceiptCount: number;
  existingCreditLedger?: CustomerCreditEntry[];
  dateIso?: string;
}): ExecuteAllocationResult {
  const {
    customerId,
    customerName,
    amountReceived,
    paymentMethod,
    reference,
    notes,
    recordedBy,
    targetSaleId,
    sales,
    customers,
    existingReceiptCount,
    existingCreditLedger = [],
    dateIso = new Date().toISOString(),
  } = params;

  const preview = previewPaymentAllocation(
    customerId,
    amountReceived,
    sales,
    targetSaleId
  );

  const receiptNumber = generateReceiptNumber(existingReceiptCount);
  const newLedgerEntries: PaymentLedgerEntry[] = [];
  const lineBySaleId = new Map(preview.lines.map((l) => [l.saleId, l]));

  const updatedSales = sales.map((sale) => {
    const line = lineBySaleId.get(sale.id);
    if (!line || line.amountApplied <= 0) return sale;

    const newAmountPaid = Math.min(
      sale.totalAmount,
      Math.round((sale.amountPaid + line.amountApplied) * 100) / 100
    );
    const newStatus = computeSalePaymentStatus(sale.totalAmount, newAmountPaid);

    newLedgerEntries.push({
      id: generateId('ldg'),
      receiptNumber,
      date: dateIso,
      customerId,
      customerName,
      saleId: sale.id,
      invoiceNumber: sale.invoiceNumber,
      amountApplied: line.amountApplied,
      invoiceTotal: sale.totalAmount,
      balanceBefore: line.balanceBefore,
      balanceAfter: line.balanceAfter,
      paymentMethod,
      reference,
      notes,
      recordedBy,
    });

    return {
      ...sale,
      amountPaid: newAmountPaid,
      paymentStatus: newStatus,
      installments: [
        ...sale.installments,
        {
          id: generateId('inst'),
          date: dateIso,
          amount: line.amountApplied,
          paymentMethod,
          notes,
          receiptNumber,
          recordedBy,
          reference,
        },
      ],
    };
  });

  const unallocatedRecord: UnallocatedPayment | null =
    preview.unallocatedAmount > 0
      ? {
          id: generateId('unalloc'),
          receiptNumber,
          date: dateIso,
          customerId,
          customerName,
          totalReceived: preview.totalReceived,
          totalAllocated: preview.totalAllocated,
          unallocatedAmount: preview.unallocatedAmount,
          paymentMethod,
          reference,
          notes,
          recordedBy,
        }
      : null;

  const newCreditEntry: CustomerCreditEntry | null =
    preview.unallocatedAmount > 0
      ? {
          id: generateId('cred'),
          date: dateIso,
          customerId,
          customerName,
          type: 'credit_added',
          amount: preview.unallocatedAmount,
          source: `Overpayment saved from ${receiptNumber}`,
          referenceId: receiptNumber,
          recordedBy,
        }
      : null;

  const nextCreditLedger = newCreditEntry
    ? [newCreditEntry, ...existingCreditLedger]
    : existingCreditLedger;

  const updatedCustomers = reconcileAllCustomerCredits(
    reconcileAllCustomerBalances(customers, updatedSales),
    nextCreditLedger
  );

  return {
    updatedSales,
    updatedCustomers,
    newLedgerEntries,
    unallocatedRecord,
    newCreditEntry,
    receiptNumber,
    preview,
  };
}

/**
 * Voids an invoice cleanly: restores inventory units, reconciles customer debt,
 * and refunds any Customer Advance Credit that was applied to that invoice.
 */
export function voidSaleTransaction(params: {
  saleId: string;
  voidedBy: string;
  reason: string;
  sales: Sale[];
  inventory: DrinkItem[];
  customers: Customer[];
  creditLedger: CustomerCreditEntry[];
  dateIso?: string;
}): {
  ok: boolean;
  error?: string;
  updatedSales: Sale[];
  updatedInventory: DrinkItem[];
  updatedCustomers: Customer[];
  updatedCreditLedger: CustomerCreditEntry[];
  voidedSale?: Sale;
} {
  const {
    saleId,
    voidedBy,
    reason,
    sales,
    inventory,
    customers,
    creditLedger,
    dateIso = new Date().toISOString(),
  } = params;

  const target = sales.find((s) => s.id === saleId);
  if (!target) {
    return {
      ok: false,
      error: 'Invoice not found.',
      updatedSales: sales,
      updatedInventory: inventory,
      updatedCustomers: customers,
      updatedCreditLedger: creditLedger,
    };
  }
  if (target.voided || target.paymentStatus === 'Voided') {
    return {
      ok: false,
      error: 'Invoice has already been voided.',
      updatedSales: sales,
      updatedInventory: inventory,
      updatedCustomers: customers,
      updatedCreditLedger: creditLedger,
    };
  }
  if (!reason.trim()) {
    return {
      ok: false,
      error: 'A written reason is required to void an invoice.',
      updatedSales: sales,
      updatedInventory: inventory,
      updatedCustomers: customers,
      updatedCreditLedger: creditLedger,
    };
  }

  const restoreUnitsByItem = new Map<string, number>();
  for (const line of target.items) {
    restoreUnitsByItem.set(
      line.itemId,
      (restoreUnitsByItem.get(line.itemId) ?? 0) + line.totalUnitsDeducted
    );
  }

  const updatedInventory = inventory.map((item) => {
    const addBack = restoreUnitsByItem.get(item.id) ?? 0;
    return addBack > 0 ? { ...item, stockQty: item.stockQty + addBack } : item;
  });

  const updatedSale: Sale = {
    ...target,
    paymentStatus: 'Voided',
    voided: true,
    voidedAt: dateIso,
    voidedBy,
    voidReason: reason.trim(),
  };

  const updatedSales = sales.map((s) => (s.id === saleId ? updatedSale : s));

  let updatedCreditLedger = creditLedger;
  if ((target.creditApplied ?? 0) > 0 && target.customerId !== 'walk-in') {
    const refundEntry: CustomerCreditEntry = {
      id: generateId('cred'),
      date: dateIso,
      customerId: target.customerId,
      customerName: target.customerName,
      type: 'credit_added',
      amount: target.creditApplied!,
      source: `Credit restored from voided ${target.invoiceNumber}`,
      referenceId: target.invoiceNumber,
      recordedBy: voidedBy,
    };
    updatedCreditLedger = [refundEntry, ...creditLedger];
  }

  const updatedCustomers = reconcileAllCustomerCredits(
    reconcileAllCustomerBalances(customers, updatedSales),
    updatedCreditLedger
  );

  return {
    ok: true,
    updatedSales,
    updatedInventory,
    updatedCustomers,
    updatedCreditLedger,
    voidedSale: updatedSale,
  };
}

export type AgeingBucket = '0–30 days' | '31–60 days' | '61–90 days' | 'Over 90 days';

export function getInvoiceAgeDays(invoiceDateIso: string, referenceDate = new Date()): number {
  const invTime = new Date(invoiceDateIso).getTime();
  if (Number.isNaN(invTime)) return 0;
  const diffMs = referenceDate.getTime() - invTime;
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function getAgeingBucket(ageDays: number): AgeingBucket {
  if (ageDays <= 30) return '0–30 days';
  if (ageDays <= 60) return '31–60 days';
  if (ageDays <= 90) return '61–90 days';
  return 'Over 90 days';
}

export function getAdjustmentDirection(
  type: AdjustmentType,
  customDirection?: 'in' | 'out'
): 'in' | 'out' {
  if (
    type === 'Additional Stock (Purchase / Restock)' ||
    type === 'Return of Sold Items'
  ) {
    return 'in';
  }
  if (
    type === 'Broken / Damaged / Busted Drinks' ||
    type === 'Personal Consumption' ||
    type === 'Gifted / Given Out'
  ) {
    return 'out';
  }
  return customDirection ?? 'out';
}

export function requiresAdjustmentReason(type: AdjustmentType): boolean {
  return (
    type === 'Broken / Damaged / Busted Drinks' ||
    type === 'Personal Consumption' ||
    type === 'Gifted / Given Out' ||
    type === 'Other'
  );
}

export function computeAdjustmentValues(params: {
  entryMode: 'single' | 'package';
  unitsPerPackage: number;
  singleQty: number;
  packageQty: number;
  looseQty: number;
  costPerUnitInput: number;
  costPerPackageInput: number;
}): {
  totalUnits: number;
  costPricePerUnit: number;
  costPricePerPackage: number;
  totalCostValue: number;
} {
  const perPkg = Math.max(1, Math.floor(params.unitsPerPackage || 1));

  if (params.entryMode === 'package') {
    const pkgQty = Math.max(0, Math.floor(params.packageQty || 0));
    const loose = Math.max(0, Math.floor(params.looseQty || 0));
    const totalUnits = pkgQty * perPkg + loose;
    const costPerPkg = Math.max(0, Number(params.costPerPackageInput) || 0);
    const exactUnitCost = costPerPkg / perPkg;
    const costPricePerUnit = Math.round(exactUnitCost * 100) / 100;
    const totalCostValue =
      Math.round((pkgQty * costPerPkg + loose * exactUnitCost) * 100) / 100;
    return {
      totalUnits,
      costPricePerUnit,
      costPricePerPackage: Math.round(costPerPkg * 100) / 100,
      totalCostValue,
    };
  }

  const totalUnits = Math.max(0, Math.floor(params.singleQty || 0));
  const unitCost = Math.max(0, Number(params.costPerUnitInput) || 0);
  return {
    totalUnits,
    costPricePerUnit: Math.round(unitCost * 100) / 100,
    costPricePerPackage: Math.round(unitCost * perPkg * 100) / 100,
    totalCostValue: Math.round(totalUnits * unitCost * 100) / 100,
  };
}

export function computeStockValuation(inventory: DrinkItem[]): number {
  const total = inventory.reduce((sum, item) => {
    return sum + item.stockQty * getUnitCostPrice(item);
  }, 0);
  return Math.round(total * 100) / 100;
}

export type ReportPeriod = 'daily' | 'weekly' | 'monthly' | 'annual';

export interface FinancialReportSummary {
  period: ReportPeriod;
  startDate: Date;
  endDate: Date;
  invoicedCount: number;
  voidedCount: number;
  totalInvoicedSales: number;
  amountCollectedFromPeriodSales: number;
  installmentCashCollectedInPeriod: number;
  totalCashCollectedInPeriod: number;
  outstandingReceivablesOnPeriodSales: number;
  totalAllTimeReceivables: number;
  channelBreakdown: {
    cash: number;
    pos: number;
    bankTransfer: number;
    installmentMixed: number;
  };
  cogs: number;
  grossProfit: number;
  grossProfitMarginPct: number;
  totalExpenses: number;
  netProfit: number;
  netProfitMarginPct: number;
  expensesByCategory: Array<{ category: string; amount: number }>;
  topProductsByQty: Array<{
    itemId: string;
    name: string;
    sku: string;
    unitsSold: number;
    revenue: number;
  }>;
  topProductsByValue: Array<{
    itemId: string;
    name: string;
    sku: string;
    unitsSold: number;
    revenue: number;
  }>;
  periodSales: Sale[];
}

export function getPeriodBounds(
  period: ReportPeriod,
  anchorDateStr: string
): { startDate: Date; endDate: Date } {
  const anchor = anchorDateStr ? new Date(anchorDateStr) : new Date();
  const safe = Number.isNaN(anchor.getTime()) ? new Date() : anchor;

  const startDate = new Date(safe);
  const endDate = new Date(safe);

  if (period === 'daily') {
    startDate.setHours(0, 0, 0, 0);
    endDate.setHours(23, 59, 59, 999);
  } else if (period === 'weekly') {
    const day = safe.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    startDate.setDate(safe.getDate() + diffToMon);
    startDate.setHours(0, 0, 0, 0);
    endDate.setTime(startDate.getTime());
    endDate.setDate(startDate.getDate() + 6);
    endDate.setHours(23, 59, 59, 999);
  } else if (period === 'monthly') {
    startDate.setDate(1);
    startDate.setHours(0, 0, 0, 0);
    endDate.setMonth(safe.getMonth() + 1, 0);
    endDate.setHours(23, 59, 59, 999);
  } else {
    startDate.setMonth(0, 1);
    startDate.setHours(0, 0, 0, 0);
    endDate.setMonth(11, 31);
    endDate.setHours(23, 59, 59, 999);
  }

  return { startDate, endDate };
}

export function computeFinancialReport(
  sales: Sale[],
  paymentLedger: PaymentLedgerEntry[],
  period: ReportPeriod,
  anchorDateStr: string,
  expenses: Expense[] = []
): FinancialReportSummary {
  const { startDate, endDate } = getPeriodBounds(period, anchorDateStr);
  const startMs = startDate.getTime();
  const endMs = endDate.getTime();

  const inRange = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= startMs && t <= endMs;
  };

  const allPeriodSales = sales.filter((s) => inRange(s.date));
  const voidedCount = allPeriodSales.filter((s) => s.voided || s.paymentStatus === 'Voided').length;
  const periodSales = allPeriodSales.filter((s) => !s.voided && s.paymentStatus !== 'Voided');
  const activeSaleIds = new Set(sales.filter((s) => !s.voided && s.paymentStatus !== 'Voided').map((s) => s.id));
  const periodLedger = paymentLedger.filter((p) => inRange(p.date) && activeSaleIds.has(p.saleId));
  const periodExpenses = expenses.filter((e) => inRange(e.date));

  const totalInvoicedSales = periodSales.reduce((sum, s) => sum + s.totalAmount, 0);

  const channelBreakdown = {
    cash: 0,
    pos: 0,
    bankTransfer: 0,
    installmentMixed: 0,
  };

  const addToChannel = (method: PaymentMethod, amount: number) => {
    if (method === 'Cash') channelBreakdown.cash += amount;
    else if (method === 'POS Terminal') channelBreakdown.pos += amount;
    else if (method === 'Bank Transfer') channelBreakdown.bankTransfer += amount;
    else channelBreakdown.installmentMixed += amount;
  };

  // Initial cash collected at time of sale (excluding later instalments & previously collected advance credit)
  let initialDepositSum = 0;
  for (const s of periodSales) {
    const laterInstallmentSum = s.installments.reduce((acc, i) => acc + i.amount, 0);
    const creditUsed = s.creditApplied ?? 0;
    const initialCashDeposit = Math.max(0, s.amountPaid - laterInstallmentSum - creditUsed);
    initialDepositSum += initialCashDeposit;

    if (s.splitPayments && s.splitPayments.length > 0 && initialCashDeposit > 0) {
      for (const part of s.splitPayments) {
        addToChannel(part.method, part.amount);
      }
    } else {
      addToChannel(s.paymentMethod, initialCashDeposit);
    }
  }

  let installmentCashCollectedInPeriod = 0;
  for (const entry of periodLedger) {
    installmentCashCollectedInPeriod += entry.amountApplied;
    addToChannel(entry.paymentMethod, entry.amountApplied);
  }

  const totalCashCollectedInPeriod =
    Math.round((initialDepositSum + installmentCashCollectedInPeriod) * 100) / 100;

  const amountCollectedFromPeriodSales = periodSales.reduce(
    (sum, s) => sum + s.amountPaid,
    0
  );
  const outstandingReceivablesOnPeriodSales = periodSales.reduce(
    (sum, s) => sum + getInvoiceBalance(s),
    0
  );
  const totalAllTimeReceivables = sales
    .filter((s) => !s.voided && s.paymentStatus !== 'Voided')
    .reduce((sum, s) => sum + getInvoiceBalance(s), 0);

  let cogs = 0;
  const productAgg = new Map<
    string,
    { itemId: string; name: string; sku: string; unitsSold: number; revenue: number }
  >();

  for (const sale of periodSales) {
    for (const line of sale.items) {
      cogs += line.costPricePerUnit * line.totalUnitsDeducted;
      const existing = productAgg.get(line.itemId) ?? {
        itemId: line.itemId,
        name: line.name,
        sku: line.sku,
        unitsSold: 0,
        revenue: 0,
      };
      existing.unitsSold += line.totalUnitsDeducted;
      existing.revenue += line.lineTotal;
      productAgg.set(line.itemId, existing);
    }
  }

  cogs = Math.round(cogs * 100) / 100;
  const grossProfit = Math.round((totalInvoicedSales - cogs) * 100) / 100;
  const grossProfitMarginPct =
    totalInvoicedSales > 0
      ? Math.round((grossProfit / totalInvoicedSales) * 1000) / 10
      : 0;

  const expenseMap = new Map<string, number>();
  let totalExpenses = 0;
  for (const exp of periodExpenses) {
    totalExpenses += exp.amount;
    expenseMap.set(exp.category, (expenseMap.get(exp.category) ?? 0) + exp.amount);
  }
  totalExpenses = Math.round(totalExpenses * 100) / 100;
  const netProfit = Math.round((grossProfit - totalExpenses) * 100) / 100;
  const netProfitMarginPct =
    totalInvoicedSales > 0
      ? Math.round((netProfit / totalInvoicedSales) * 1000) / 10
      : 0;

  const expensesByCategory = Array.from(expenseMap.entries())
    .map(([category, amount]) => ({
      category,
      amount: Math.round(amount * 100) / 100,
    }))
    .sort((a, b) => b.amount - a.amount);

  const aggList = Array.from(productAgg.values());
  const topProductsByQty = [...aggList]
    .sort((a, b) => b.unitsSold - a.unitsSold)
    .slice(0, 8);
  const topProductsByValue = [...aggList]
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  return {
    period,
    startDate,
    endDate,
    invoicedCount: periodSales.length,
    voidedCount,
    totalInvoicedSales: Math.round(totalInvoicedSales * 100) / 100,
    amountCollectedFromPeriodSales:
      Math.round(amountCollectedFromPeriodSales * 100) / 100,
    installmentCashCollectedInPeriod:
      Math.round(installmentCashCollectedInPeriod * 100) / 100,
    totalCashCollectedInPeriod,
    outstandingReceivablesOnPeriodSales:
      Math.round(outstandingReceivablesOnPeriodSales * 100) / 100,
    totalAllTimeReceivables: Math.round(totalAllTimeReceivables * 100) / 100,
    channelBreakdown: {
      cash: Math.round(channelBreakdown.cash * 100) / 100,
      pos: Math.round(channelBreakdown.pos * 100) / 100,
      bankTransfer: Math.round(channelBreakdown.bankTransfer * 100) / 100,
      installmentMixed: Math.round(channelBreakdown.installmentMixed * 100) / 100,
    },
    cogs,
    grossProfit,
    grossProfitMarginPct,
    totalExpenses,
    netProfit,
    netProfitMarginPct,
    expensesByCategory,
    topProductsByQty,
    topProductsByValue,
    periodSales,
  };
}

export function summarizeAdjustmentsForDashboard(
  adjustments: InventoryAdjustment[],
  now = new Date()
) {
  const todayStr = now.toISOString().slice(0, 10);
  const monthPrefix = now.toISOString().slice(0, 7);

  let todaysCount = 0;
  let receivedThisMonthUnits = 0;
  let issuedThisMonthUnits = 0;
  let monthlyDamagesValue = 0;
  let monthlyDamagesUnits = 0;

  for (const adj of adjustments) {
    const adjDay = adj.date.slice(0, 10);
    const adjMonth = adj.date.slice(0, 7);
    if (adjDay === todayStr) {
      todaysCount += 1;
    }
    if (adjMonth === monthPrefix) {
      if (adj.direction === 'in') {
        receivedThisMonthUnits += adj.quantity;
      } else {
        issuedThisMonthUnits += adj.quantity;
      }
      if (adj.adjustmentType === 'Broken / Damaged / Busted Drinks') {
        monthlyDamagesUnits += adj.quantity;
        monthlyDamagesValue += adj.totalCostValue;
      }
    }
  }

  return {
    todaysCount,
    receivedThisMonthUnits,
    issuedThisMonthUnits,
    monthlyDamagesUnits,
    monthlyDamagesValue: Math.round(monthlyDamagesValue * 100) / 100,
  };
}
