import {
  Customer,
  DrinkItem,
  Expense,
  PurchaseOrder,
  Sale,
  Supplier,
} from '../types';
import {
  calculateStockFromPackagesAndLoose,
  computeAdjustmentValues,
  computeFinancialReport,
  computePurchaseOrderStatus,
  executeCustomerPaymentAllocation,
  getPurchaseOrderBalance,
  getSaleModeLabel,
  getSaleModeUnitPrice,
  getUnitsPerSaleMode,
  previewPaymentAllocation,
  reconcileCustomerBalance,
  reconcileSupplierPayable,
  validateCartStockAddition,
  validateFinalSaleStock,
  voidSaleTransaction,
} from './calculations';
import { escapeCsvCell, formatStockBreakdown, parseCsvText } from './formatters';
import { assertPermission } from './permissions';
import { validateBackupPayload } from './storage';
import { createDemoDatabase } from '../data/demoData';
import {
  buildFinancialReportHtml,
  buildFinancialReportPdf,
  buildInvoiceHtml,
  buildInvoicePdf,
  buildPaymentReceiptHtml,
  buildPaymentReceiptPdf,
  buildThermalInvoiceHtml,
} from './documentActions';

export interface SelfTestResult {
  name: string;
  passed: boolean;
  details: string;
}

export function runCoreBusinessLogicTests(): SelfTestResult[] {
  const results: SelfTestResult[] = [];

  // 1. Package-to-single-unit calculation
  const stockUnits = calculateStockFromPackagesAndLoose(5, 4, 12);
  const formattedStock = formatStockBreakdown(100, 12, 'Crate', 'Bottle');
  results.push({
    name: 'Package-to-single-unit conversion & formatting',
    passed:
      stockUnits === 64 &&
      formattedStock === '8 crates + 4 bottles (100 bottles total)',
    details: `5 crates + 4 bottles (12/crate) = ${stockUnits} units; 100 units -> "${formattedStock}"`,
  });

  // 2. Oversell blocking across package + single cart lines
  const testItem: DrinkItem = {
    id: 't1',
    name: 'Test Lager',
    sku: 'TST-1',
    category: 'Lager Beer',
    size: '60cl',
    unit: 'Bottle',
    packageUnit: 'Crate',
    costPricePackage: 9600,
    sellingPricePackage: 11400,
    sellingPriceSingle: 1000,
    stockQty: 15, // 1 crate + 3 bottles
    minAlertQty: 12,
    unitsPerPackage: 12,
    supplierId: 's1',
    description: '',
  };
  const existingCart = [
    { itemId: 't1', unitMode: 'package' as const, quantity: 1, unitsPerPackage: 12 },
  ];
  const oversellCheck = validateCartStockAddition(testItem, existingCart, 'single', 5);
  const validCheck = validateCartStockAddition(testItem, existingCart, 'single', 3);
  results.push({
    name: 'POS cart overselling block (mixed package & single)',
    passed:
      !oversellCheck.valid &&
      oversellCheck.availableUnits === 3 &&
      oversellCheck.maxAdditionalInSelectedMode === 3 &&
      validCheck.valid,
    details: `Stock 15, in cart 12 -> available 3; adding 5 blocked (${!oversellCheck.valid}), adding 3 allowed (${validCheck.valid}).`,
  });

  // 3. Final sale atomic validation
  const finalFail = validateFinalSaleStock(
    [
      {
        itemId: 't1',
        name: 'Test Lager',
        sku: 'TST-1',
        unitMode: 'single',
        unitLabel: 'Bottle',
        quantity: 20,
        unitsPerPackage: 12,
        totalUnitsDeducted: 20,
        unitPrice: 1000,
        costPricePerUnit: 800,
        lineTotal: 20000,
      },
    ],
    [testItem]
  );
  results.push({
    name: 'Atomic final sale stock validation rejects oversale',
    passed: !finalFail.valid && finalFail.errors.length === 1,
    details: finalFail.errors[0] || 'Passed',
  });

  // 4. FIFO payment allocation + unallocated cash + balance reconciliation
  const sampleCustomer: Customer = {
    id: 'c1',
    name: 'Test Lounge',
    phone: '0800',
    email: '',
    address: '',
    outstandingBalance: 15000,
  };
  const sampleSales: Sale[] = [
    {
      id: 's_old',
      invoiceNumber: 'INV-OLD',
      date: '2026-01-01T10:00:00.000Z',
      customerId: 'c1',
      customerName: 'Test Lounge',
      customerPhone: '0800',
      items: [],
      totalAmount: 10000,
      amountPaid: 4000, // 6000 balance
      paymentMethod: 'Cash',
      paymentStatus: 'Installment',
      installments: [],
      cashier: 'Cashier',
      notes: '',
    },
    {
      id: 's_new',
      invoiceNumber: 'INV-NEW',
      date: '2026-02-01T10:00:00.000Z',
      customerId: 'c1',
      customerName: 'Test Lounge',
      customerPhone: '0800',
      items: [],
      totalAmount: 9000,
      amountPaid: 0, // 9000 balance
      paymentMethod: 'Cash',
      paymentStatus: 'Unpaid',
      installments: [],
      cashier: 'Cashier',
      notes: '',
    },
  ];

  const fifoResult = executeCustomerPaymentAllocation({
    customerId: 'c1',
    customerName: 'Test Lounge',
    amountReceived: 18000, // 6000 on OLD + 9000 on NEW + 3000 unallocated
    paymentMethod: 'Bank Transfer',
    reference: 'TRF-1',
    notes: 'Test',
    recordedBy: 'Admin',
    sales: sampleSales,
    customers: [sampleCustomer],
    existingReceiptCount: 0,
  });

  const reconciledAfter = reconcileCustomerBalance('c1', fifoResult.updatedSales);
  results.push({
    name: 'FIFO payment allocation & unallocated cash tracking',
    passed:
      fifoResult.newLedgerEntries.length === 2 &&
      fifoResult.newLedgerEntries[0].invoiceNumber === 'INV-OLD' &&
      fifoResult.newLedgerEntries[0].amountApplied === 6000 &&
      fifoResult.newLedgerEntries[1].invoiceNumber === 'INV-NEW' &&
      fifoResult.newLedgerEntries[1].amountApplied === 9000 &&
      fifoResult.unallocatedRecord?.unallocatedAmount === 3000 &&
      reconciledAfter === 0 &&
      fifoResult.updatedCustomers[0].outstandingBalance === 0,
    details: `Allocated ₦6,000 to INV-OLD, ₦9,000 to INV-NEW, unallocated ₦${fifoResult.unallocatedRecord?.unallocatedAmount ?? 0}, balance reconciled to ₦${reconciledAfter}.`,
  });

  // 5. Specific invoice allocation prevents overpayment
  const specificPreview = previewPaymentAllocation('c1', 12000, sampleSales, 's_new');
  results.push({
    name: 'Specific-invoice allocation prevents overpayment',
    passed:
      specificPreview.lines.length === 1 &&
      specificPreview.lines[0].amountApplied === 9000 &&
      specificPreview.unallocatedAmount === 3000,
    details: `Paid ₦12,000 toward ₦9,000 invoice -> applied ₦9,000, unallocated ₦${specificPreview.unallocatedAmount}.`,
  });

  // 6. Financial report COGS & Gross Profit calculation
  const reportSales: Sale[] = [
    {
      id: 'sr1',
      invoiceNumber: 'INV-R1',
      date: new Date().toISOString(),
      customerId: 'walk-in',
      customerName: 'Walk-in',
      customerPhone: '',
      items: [
        {
          itemId: 'i1',
          name: 'Drink A',
          sku: 'DA',
          unitMode: 'package',
          unitLabel: 'Crate',
          quantity: 2,
          unitsPerPackage: 12,
          totalUnitsDeducted: 24,
          unitPrice: 12000,
          costPricePerUnit: 800,
          lineTotal: 24000,
        },
      ],
      totalAmount: 24000,
      amountPaid: 10000,
      paymentMethod: 'Cash',
      paymentStatus: 'Installment',
      installments: [],
      cashier: 'Cashier',
      notes: '',
    },
  ];
  const report = computeFinancialReport(
    reportSales,
    [],
    'daily',
    new Date().toISOString().slice(0, 10)
  );
  results.push({
    name: 'Financial report separates Invoiced vs Cash Collected & computes COGS',
    passed:
      report.totalInvoicedSales === 24000 &&
      report.totalCashCollectedInPeriod === 10000 &&
      report.cogs === 19200 &&
      report.grossProfit === 4800 &&
      report.grossProfitMarginPct === 20,
    details: `Invoiced ₦24,000, Cash Collected ₦10,000, COGS ₦19,200, Gross Profit ₦4,800 (${report.grossProfitMarginPct}%).`,
  });

  // 7. RBAC permissions check
  const cashierEdit = assertPermission('Cashier', 'canAddEditProducts', 'edit products');
  const managerRestore = assertPermission('Manager', 'canRestoreDatabase', 'restore database');
  const adminRestore = assertPermission('Admin', 'canRestoreDatabase', 'restore database');
  results.push({
    name: 'RBAC permission enforcement across Admin, Manager, Cashier',
    passed: !cashierEdit.allowed && !managerRestore.allowed && adminRestore.allowed,
    details: 'Cashier blocked from product edits; Manager blocked from DB restore; Admin permitted.',
  });

  // 8. Crate / Pack vs Single-Unit inventory adjustment valuation
  const crateWithLoose = computeAdjustmentValues({
    entryMode: 'package',
    unitsPerPackage: 12,
    singleQty: 0,
    packageQty: 5,
    looseQty: 4,
    costPerUnitInput: 0,
    costPerPackageInput: 9600,
  });
  const crateOnly = computeAdjustmentValues({
    entryMode: 'package',
    unitsPerPackage: 24,
    singleQty: 0,
    packageQty: 3,
    looseQty: 0,
    costPerUnitInput: 0,
    costPerPackageInput: 7200,
  });
  const singleMode = computeAdjustmentValues({
    entryMode: 'single',
    unitsPerPackage: 12,
    singleQty: 10,
    packageQty: 0,
    looseQty: 0,
    costPerUnitInput: 800,
    costPerPackageInput: 0,
  });
  results.push({
    name: 'Crate/Pack & Single-Unit inventory adjustment calculation',
    passed:
      crateWithLoose.totalUnits === 64 &&
      crateWithLoose.costPricePerUnit === 800 &&
      crateWithLoose.costPricePerPackage === 9600 &&
      crateWithLoose.totalCostValue === 51200 &&
      crateOnly.totalUnits === 72 &&
      crateOnly.costPricePerUnit === 300 &&
      crateOnly.totalCostValue === 21600 &&
      singleMode.totalUnits === 10 &&
      singleMode.costPricePerPackage === 9600 &&
      singleMode.totalCostValue === 8000,
    details: `5 Crates + 4 Bottles @ ₦9,600/Crate = ${crateWithLoose.totalUnits} units (₦${crateWithLoose.costPricePerUnit}/unit, total ₦${crateWithLoose.totalCostValue}); 3 Packs @ ₦7,200/Pack = ${crateOnly.totalUnits} units (₦${crateOnly.totalCostValue}); Single 10 units @ ₦800 = ₦${singleMode.totalCostValue}.`,
  });

  // 9. Customer Advance Credit from overpayment + POS creditApplied non-double-counting
  const todayIso = new Date().toISOString();
  const todayDate = todayIso.slice(0, 10);
  const creditAddedFromFifo = fifoResult.newCreditEntry;
  const creditAppliedSale: Sale = {
    id: 'sr_cred',
    invoiceNumber: 'INV-CRED1',
    date: todayIso,
    customerId: 'c1',
    customerName: 'Test Lounge',
    customerPhone: '0800',
    items: [
      {
        itemId: 'i1',
        name: 'Drink A',
        sku: 'DA',
        unitMode: 'package',
        unitLabel: 'Crate',
        quantity: 1,
        unitsPerPackage: 12,
        totalUnitsDeducted: 12,
        unitPrice: 12000,
        costPricePerUnit: 800,
        lineTotal: 12000,
      },
    ],
    totalAmount: 12000,
    amountPaid: 12000,
    creditApplied: 3000, // 3,000 settled from existing advance credit, 9,000 new cash
    paymentMethod: 'Cash',
    paymentStatus: 'Paid',
    installments: [],
    cashier: 'Cashier',
    notes: '',
  };
  const creditReport = computeFinancialReport([creditAppliedSale], [], 'daily', todayDate);
  results.push({
    name: 'Customer Advance Credit accumulates overpayment & prevents cash double-counting',
    passed:
      Boolean(creditAddedFromFifo) &&
      creditAddedFromFifo?.amount === 3000 &&
      fifoResult.updatedCustomers[0].advanceCredit === 3000 &&
      creditReport.totalInvoicedSales === 12000 &&
      creditReport.totalCashCollectedInPeriod === 9000 &&
      creditReport.channelBreakdown.cash === 9000,
    details: `Overpayment saved ₦${creditAddedFromFifo?.amount ?? 0} advance credit; next ₦12,000 sale with ₦3,000 creditApplied counts ₦${creditReport.totalCashCollectedInPeriod} new cash.`,
  });

  // 10. Operating Expenses & True Net Profit calculation
  const sampleExpenses: Expense[] = [
    {
      id: 'exp1',
      date: todayIso,
      category: 'Generator Fuel & Diesel',
      description: 'Diesel top-up',
      amount: 1500,
      paymentMethod: 'Cash',
      reference: 'FUEL-1',
      recordedBy: 'Manager',
    },
    {
      id: 'exp2',
      date: todayIso,
      category: 'Transport & Offloading',
      description: 'Truck offloading',
      amount: 500,
      paymentMethod: 'Cash',
      reference: 'TRN-1',
      recordedBy: 'Manager',
    },
  ];
  const profitReport = computeFinancialReport(
    reportSales,
    [],
    'daily',
    todayDate,
    sampleExpenses
  );
  results.push({
    name: 'Operating Expenses & Net Profit deduction from Gross Profit',
    passed:
      profitReport.grossProfit === 4800 &&
      profitReport.totalExpenses === 2000 &&
      profitReport.netProfit === 2800 &&
      profitReport.expensesByCategory.length === 2,
    details: `Gross Profit ₦${profitReport.grossProfit} - Expenses ₦${profitReport.totalExpenses} = Net Profit ₦${profitReport.netProfit}.`,
  });

  // 11. Supplier Purchase Order balance, status & payable reconciliation
  const sampleSupplier: Supplier = {
    id: 'sup1',
    name: 'NB Depot',
    contactPerson: 'Chidi',
    phone: '0801',
    email: '',
    address: '',
  };
  const samplePOs: PurchaseOrder[] = [
    {
      id: 'po1',
      poNumber: 'PO-001',
      date: todayIso,
      supplierId: sampleSupplier.id,
      supplierName: sampleSupplier.name,
      waybillNumber: 'WB-1',
      items: [],
      totalAmount: 100000,
      amountPaid: 40000,
      paymentStatus: computePurchaseOrderStatus(100000, 40000),
      payments: [],
      updateProductCost: false,
      recordedBy: 'Admin',
      notes: '',
    },
  ];
  const poBal = getPurchaseOrderBalance(samplePOs[0]);
  const supPayable = reconcileSupplierPayable('sup1', samplePOs);
  results.push({
    name: 'Supplier Purchase Order balance, status & payable reconciliation',
    passed:
      samplePOs[0].paymentStatus === 'Partial' &&
      poBal === 60000 &&
      supPayable === 60000 &&
      computePurchaseOrderStatus(100000, 100000) === 'Paid' &&
      computePurchaseOrderStatus(100000, 0) === 'Unpaid',
    details: `PO ₦100,000 with ₦40,000 paid -> status ${samplePOs[0].paymentStatus}, payable ₦${supPayable}.`,
  });

  // 12. Split Payments breakdown & Controlled Invoice Voiding
  const splitSale: Sale = {
    id: 'sp1',
    invoiceNumber: 'INV-SPLIT',
    date: todayIso,
    customerId: 'c1',
    customerName: 'Test Lounge',
    customerPhone: '0800',
    items: [
      {
        itemId: 't1',
        name: 'Test Lager',
        sku: 'TST-1',
        unitMode: 'single',
        unitLabel: 'Bottle',
        quantity: 5,
        unitsPerPackage: 12,
        totalUnitsDeducted: 5,
        unitPrice: 1000,
        costPricePerUnit: 800,
        lineTotal: 5000,
      },
    ],
    totalAmount: 5000,
    amountPaid: 4500,
    creditApplied: 1000,
    paymentMethod: 'Installment Mixed',
    splitPayments: [
      { method: 'Cash', amount: 1500 },
      { method: 'Bank Transfer', amount: 2000, reference: 'GTB-88' },
    ],
    paymentStatus: 'Installment',
    installments: [],
    cashier: 'Cashier',
    notes: '',
  };
  const splitReport = computeFinancialReport([splitSale], [], 'daily', todayDate);
  const voidRes = voidSaleTransaction({
    saleId: 'sp1',
    voidedBy: 'Admin User',
    reason: 'Duplicate entry',
    sales: [splitSale],
    inventory: [{ ...testItem, stockQty: 10 }],
    customers: [{ ...sampleCustomer, outstandingBalance: 500, advanceCredit: 0 }],
    creditLedger: [],
    dateIso: todayIso,
  });
  const postVoidReport = computeFinancialReport(voidRes.updatedSales, [], 'daily', todayDate);
  results.push({
    name: 'Split Payments channel attribution & Void Invoice reversal',
    passed:
      splitReport.channelBreakdown.cash === 1500 &&
      splitReport.channelBreakdown.bankTransfer === 2000 &&
      splitReport.totalCashCollectedInPeriod === 3500 &&
      voidRes.ok &&
      voidRes.updatedInventory[0].stockQty === 15 &&
      voidRes.updatedCustomers[0].outstandingBalance === 0 &&
      voidRes.updatedCustomers[0].advanceCredit === 1000 &&
      postVoidReport.totalInvoicedSales === 0 &&
      postVoidReport.voidedCount === 1,
    details: `Split Cash ₦${splitReport.channelBreakdown.cash} + Transfer ₦${splitReport.channelBreakdown.bankTransfer}; after voiding stock restored to ${voidRes.updatedInventory[0].stockQty}, debt ₦${voidRes.updatedCustomers[0].outstandingBalance}, credit refunded ₦${voidRes.updatedCustomers[0].advanceCredit}.`,
  });

  // 13. CSV escape & parse roundtrip
  const csvRow = [
    escapeCsvCell('Star Lager, 60cl'),
    escapeCsvCell('Line "Special" Crate'),
    escapeCsvCell('12000'),
  ].join(',');
  const parsedMatrix = parseCsvText(`name,notes,price\n${csvRow}\n`);
  results.push({
    name: 'CSV bulk import parser & cell escaping roundtrip',
    passed:
      parsedMatrix.length === 2 &&
      parsedMatrix[1][0] === 'Star Lager, 60cl' &&
      parsedMatrix[1][1] === 'Line "Special" Crate' &&
      parsedMatrix[1][2] === '12000',
    details: `Parsed ${parsedMatrix.length} CSV rows preserving quoted commas and quotes cleanly.`,
  });

  // 14. Backup validation & legacy hydration check
  const demoSnapshot = createDemoDatabase();
  const legacyPayload = {
    businessDetails: demoSnapshot.businessDetails,
    categories: demoSnapshot.categories,
    singleUnits: demoSnapshot.singleUnits,
    packageUnits: demoSnapshot.packageUnits,
    staffAccounts: demoSnapshot.staffAccounts,
    inventory: demoSnapshot.inventory,
    suppliers: demoSnapshot.suppliers,
    customers: demoSnapshot.customers,
    sales: demoSnapshot.sales,
    paymentLedger: demoSnapshot.paymentLedger,
    unallocatedPayments: demoSnapshot.unallocatedPayments,
    inventoryAdjustments: demoSnapshot.inventoryAdjustments,
    auditLogs: demoSnapshot.auditLogs,
    // deliberately omit expenses, purchaseOrders, customerCreditLedger, idleLockMinutes
  };
  const hydratedCheck = validateBackupPayload(legacyPayload);
  const badBackup = validateBackupPayload({ businessDetails: null });
  results.push({
    name: 'JSON backup validation & legacy schema hydration',
    passed:
      hydratedCheck.valid &&
      Array.isArray(hydratedCheck.database?.expenses) &&
      Array.isArray(hydratedCheck.database?.purchaseOrders) &&
      Array.isArray(hydratedCheck.database?.customerCreditLedger) &&
      hydratedCheck.database?.businessDetails.idleLockMinutes === 15 &&
      !badBackup.valid,
    details: 'Legacy backup hydrated with expenses/POs/creditLedger defaults; malformed JSON rejected.',
  });

  // 15. Print HTML, 80mm thermal & PDF generation + Demo dataset integrity
  const a4Html = buildInvoiceHtml(splitSale, demoSnapshot.businessDetails, true);
  const thermalHtml = buildThermalInvoiceHtml(splitSale, demoSnapshot.businessDetails, true);
  const reportHtml = buildFinancialReportHtml(profitReport, demoSnapshot.businessDetails, true);
  const receiptHtml = buildPaymentReceiptHtml(
    'RCP-TEST-1',
    fifoResult.newLedgerEntries,
    fifoResult.unallocatedRecord,
    demoSnapshot.businessDetails,
    true
  );
  const invPdf = buildInvoicePdf(splitSale, demoSnapshot.businessDetails, true);
  const repPdf = buildFinancialReportPdf(profitReport, demoSnapshot.businessDetails, true);
  const rcpPdf = buildPaymentReceiptPdf(
    'RCP-TEST-1',
    fifoResult.newLedgerEntries,
    fifoResult.unallocatedRecord,
    demoSnapshot.businessDetails,
    true
  );
  const demoPOs = demoSnapshot.purchaseOrders ?? [];
  const demoExps = demoSnapshot.expenses ?? [];
  results.push({
    name: 'Document printing (A4/80mm thermal), PDF export & demo data integrity',
    passed:
      a4Html.includes('INV-SPLIT') &&
      thermalHtml.includes('INV-SPLIT') &&
      thermalHtml.includes('Thank you for your patronage') &&
      reportHtml.includes('Net Profit') &&
      receiptHtml.includes('RCP-TEST-1') &&
      invPdf.filename === 'Invoice_INV-SPLIT.pdf' &&
      repPdf.filename.startsWith('Eko_Drinks_Report_') &&
      rcpPdf.filename === 'Receipt_RCP-TEST-1.pdf' &&
      demoSnapshot.inventory.length >= 10 &&
      demoPOs.length >= 1 &&
      demoExps.length >= 3,
    details: `Generated A4, 80mm thermal, receipt, and PDF documents cleanly; demo dataset verified (${demoSnapshot.inventory.length} drinks, ${demoSnapshot.sales.length} sales, ${demoPOs.length} POs, ${demoExps.length} expenses).`,
  });

  // 16. Fractional package sales (1/4, 1/2, 3/4 Crate/Pack) & Option A divisibility check
  const pkg12 = { ...testItem, sellingPricePackage: 10800, unitsPerPackage: 12, stockQty: 14 };
  const pkg6 = { ...testItem, id: 't6', sellingPricePackage: 360000, unitsPerPackage: 6, stockQty: 6 };
  const qSpec12 = getUnitsPerSaleMode(pkg12.unitsPerPackage, 'package_quarter');
  const hSpec12 = getUnitsPerSaleMode(pkg12.unitsPerPackage, 'package_half');
  const tqSpec12 = getUnitsPerSaleMode(pkg12.unitsPerPackage, 'package_three_quarter');
  const qPrice12 = getSaleModeUnitPrice(pkg12, 'package_quarter');
  const hPrice12 = getSaleModeUnitPrice(pkg12, 'package_half');
  const tqPrice12 = getSaleModeUnitPrice(pkg12, 'package_three_quarter');

  const qSpec6 = getUnitsPerSaleMode(pkg6.unitsPerPackage, 'package_quarter');
  const hSpec6 = getUnitsPerSaleMode(pkg6.unitsPerPackage, 'package_half');
  const tqSpec6 = getUnitsPerSaleMode(pkg6.unitsPerPackage, 'package_three_quarter');

  const fracCart = [
    { itemId: pkg12.id, unitMode: 'package_half' as const, quantity: 1, unitsPerPackage: 12 }, // 6 units
    { itemId: pkg12.id, unitMode: 'package_quarter' as const, quantity: 1, unitsPerPackage: 12 }, // 3 units (total 9; 5 left)
  ];
  const fracThreeQuarterBlocked = validateCartStockAddition(pkg12, fracCart, 'package_three_quarter', 1); // needs 9, only 5 left
  const fracQuarterAllowed = validateCartStockAddition(pkg12, fracCart, 'package_quarter', 1); // needs 3, 5 left
  const nonDivisibleBlocked = validateCartStockAddition(pkg6, [], 'package_quarter', 1);
  const labelHalf = getSaleModeLabel(pkg12, 'package_half');

  results.push({
    name: 'Fractional pack sales (1/4, 1/2, 3/4 Crate/Pack) & Option A whole-unit rule',
    passed:
      qSpec12.valid &&
      qSpec12.units === 3 &&
      hSpec12.valid &&
      hSpec12.units === 6 &&
      tqSpec12.valid &&
      tqSpec12.units === 9 &&
      qPrice12 === 2700 &&
      hPrice12 === 5400 &&
      tqPrice12 === 8100 &&
      !qSpec6.valid &&
      hSpec6.valid &&
      hSpec6.units === 3 &&
      !tqSpec6.valid &&
      !fracThreeQuarterBlocked.valid &&
      fracQuarterAllowed.valid &&
      !nonDivisibleBlocked.valid &&
      labelHalf === '(1/2 Crate)',
    details: `12/crate @ ₦10,800 -> 1/4=3u (₦${qPrice12}), 1/2=6u (₦${hPrice12}), 3/4=9u (₦${tqPrice12}); 6/crate disables 1/4 & 3/4 while enabling 1/2=3u; cart stock block verified.`,
  });

  return results;
}
