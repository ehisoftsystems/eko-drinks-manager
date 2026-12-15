import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  SlidersHorizontal,
  BookUser,
  CreditCard,
  BarChart3,
  ArrowLeftRight,
  Settings,
  HelpCircle,
  Wine,
  LogOut,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Truck,
  Receipt,
  Lock,
  Download,
} from 'lucide-react';
import {
  ActiveSession,
  AppDatabase,
  BusinessDetails,
  Customer,
  CustomerCreditEntry,
  DrinkItem,
  Expense,
  InventoryAdjustment,
  ModuleId,
  PaymentLedgerEntry,
  PaymentMethod,
  PurchaseOrder,
  Sale,
  StaffAccount,
  Supplier,
} from './types';
import { createCleanProductionDatabase, createDemoDatabase } from './data/demoData';
import {
  computePurchaseOrderStatus,
  computeSalePaymentStatus,
  executeCustomerPaymentAllocation,
  getPurchaseOrderBalance,
  getUnitCostPrice,
  previewPaymentAllocation,
  reconcileAllCustomerBalances,
  reconcileAllCustomerCredits,
  reconcileAllSupplierPayables,
  validateFinalSaleStock,
  voidSaleTransaction,
} from './utils/calculations';
import {
  formatCurrency,
  formatDateTime,
  generateId,
  generateReceiptNumber,
} from './utils/formatters';
import {
  assertPermission,
  canAccessModule,
  getPermissions,
} from './utils/permissions';
import {
  createAuditEntry,
  loadDatabase,
  loadSession,
  saveDatabase,
  saveSession,
} from './utils/storage';
import { getThemeTokens } from './utils/theme';
import { LoginScreen } from './components/auth/LoginScreen';
import { LockScreenOverlay } from './components/auth/LockScreenOverlay';
import { ToastContainer, ToastMessage } from './components/common/Toast';
import { PWAInstallButton } from './components/common/PWAInstallButton';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { DashboardModule } from './components/modules/DashboardModule';
import { InventoryModule } from './components/modules/InventoryModule';
import { PurchaseOrdersModule } from './components/modules/PurchaseOrdersModule';
import { PosModule } from './components/modules/PosModule';
import { AdjustmentsModule } from './components/modules/AdjustmentsModule';
import { DirectoryModule } from './components/modules/DirectoryModule';
import { InstallmentsModule } from './components/modules/InstallmentsModule';
import { ExpensesModule } from './components/modules/ExpensesModule';
import { ReportsModule } from './components/modules/ReportsModule';
import { ImportExportModule } from './components/modules/ImportExportModule';
import { SettingsModule } from './components/modules/SettingsModule';
import { HelpModule } from './components/modules/HelpModule';

interface NavItem {
  id: ModuleId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'pos', label: 'Sales & POS', icon: ShoppingCart },
  { id: 'inventory', label: 'Drink Inventory', icon: Package },
  { id: 'purchases', label: 'Supplier Purchases', icon: Truck },
  { id: 'adjustments', label: 'Adjustments', icon: SlidersHorizontal },
  { id: 'installments', label: 'Instalments', icon: CreditCard },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'directory', label: 'Directory Ledger', icon: BookUser },
  { id: 'reports', label: 'Financial Reports', icon: BarChart3 },
  { id: 'import_export', label: 'Import & Export', icon: ArrowLeftRight },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'help', label: 'Help & Manual', icon: HelpCircle },
];

export default function App() {
  const [db, setDb] = useState<AppDatabase>(() => loadDatabase());
  const [session, setSession] = useState<ActiveSession | null>(() => loadSession());
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [preselectedCustomerId, setPreselectedCustomerId] = useState<string | null>(
    null
  );
  const [isLocked, setIsLocked] = useState(false);
  const [backupBannerDismissed, setBackupBannerDismissed] = useState(false);

  const theme = useMemo(
    () => getThemeTokens(db.businessDetails.theme),
    [db.businessDetails.theme]
  );

  useEffect(() => {
    saveDatabase(db);
  }, [db]);

  useEffect(() => {
    saveSession(session);
  }, [session]);

  const idleLockMinutes = db.businessDetails.idleLockMinutes ?? 15;
  useEffect(() => {
    if (!session || isLocked || idleLockMinutes <= 0) return;
    const timeoutMs = idleLockMinutes * 60 * 1000;
    let timerId = 0;

    const resetIdleTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        setIsLocked(true);
      }, timeoutMs);
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    activityEvents.forEach((ev) =>
      window.addEventListener(ev, resetIdleTimer, { passive: true })
    );
    resetIdleTimer();

    return () => {
      window.clearTimeout(timerId);
      activityEvents.forEach((ev) =>
        window.removeEventListener(ev, resetIdleTimer)
      );
    };
  }, [idleLockMinutes, isLocked, session]);

  const notify = useCallback(
    (type: 'success' | 'error' | 'info', title: string, description?: string) => {
      const id = generateId('toast');
      setToasts((prev) => [...prev, { id, type, title, description }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleLogin = (account: StaffAccount) => {
    const newSession: ActiveSession = {
      userId: account.id,
      username: account.username,
      fullName: account.fullName,
      role: account.role,
      loginAt: new Date().toISOString(),
      isDemoSession: Boolean(account.isDemo),
    };
    setSession(newSession);
    setIsLocked(false);
    setActiveModule('dashboard');
    setDb((prev) => ({
      ...prev,
      auditLogs: [
        createAuditEntry({
          user: account.fullName,
          role: account.role,
          action: 'User Signed In',
          module: 'Authentication',
          details: `${account.role} session started.`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', `Welcome back, ${account.fullName}`);
  };

  const handleLogout = () => {
    if (session) {
      setDb((prev) => ({
        ...prev,
        auditLogs: [
          createAuditEntry({
            user: session.fullName,
            role: session.role,
            action: 'User Signed Out',
            module: 'Authentication',
            details: 'Session closed.',
          }),
          ...prev.auditLogs,
        ],
      }));
    }
    setIsLocked(false);
    setSession(null);
  };

  const handleUnlock = (password: string): { ok: boolean; error?: string } => {
    if (!session) return { ok: false, error: 'No active session.' };
    const account = db.staffAccounts.find((s) => s.id === session.userId);
    if (!account || !account.active) {
      return { ok: false, error: 'Staff account is inactive or unavailable.' };
    }
    if (account.password !== password) {
      return { ok: false, error: 'Incorrect password. Try again or switch user.' };
    }
    setIsLocked(false);
    notify('info', 'Register Unlocked');
    return { ok: true };
  };

  const handleInitializeProduction = (params: {
    businessName: string;
    address: string;
    phone: string;
    email: string;
    adminFullName: string;
    adminUsername: string;
    adminPassword: string;
  }) => {
    const cleanDb = createCleanProductionDatabase({
      ...params,
      theme: db.businessDetails.theme,
    });
    setDb(cleanDb);
    const adminAcc = cleanDb.staffAccounts[0];
    setSession({
      userId: adminAcc.id,
      username: adminAcc.username,
      fullName: adminAcc.fullName,
      role: adminAcc.role,
      loginAt: new Date().toISOString(),
      isDemoSession: false,
    });
    setIsLocked(false);
    setActiveModule('dashboard');
    notify(
      'success',
      'Production Workspace Ready',
      'Demo records cleared. You are signed in as Administrator.'
    );
  };

  const handleNavigate = (mod: ModuleId) => {
    if (!session) return;
    if (!canAccessModule(session.role, mod)) {
      notify(
        'error',
        'Access Restricted',
        `${session.role} role cannot open that module.`
      );
      return;
    }
    setActiveModule(mod);
    setMobileNavOpen(false);
  };

  // --- Inventory Handlers ---
  const handleAddProduct = (
    itemData: Omit<DrinkItem, 'id'>,
    openingPackages: number,
    openingLoose: number
  ) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canAddEditProducts',
      'add inventory products'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }

    const newItem: DrinkItem = { ...itemData, id: generateId('item') };
    const unitCost = getUnitCostPrice(newItem);
    const openingAdj: InventoryAdjustment | null =
      newItem.stockQty > 0
        ? {
            id: generateId('adj'),
            date: new Date().toISOString(),
            adjustmentType: 'Additional Stock (Purchase / Restock)',
            itemId: newItem.id,
            itemName: newItem.name,
            quantity: newItem.stockQty,
            costPricePerUnit: unitCost,
            totalCostValue: Math.round(newItem.stockQty * unitCost * 100) / 100,
            direction: 'in',
            reason: `Opening stock (${openingPackages} ${newItem.packageUnit}s + ${openingLoose} ${newItem.unit}s)`,
            reference: `OPEN-${newItem.sku}`,
            recordedBy: session.fullName,
          }
        : null;

    setDb((prev) => ({
      ...prev,
      inventory: [newItem, ...prev.inventory],
      inventoryAdjustments: openingAdj
        ? [openingAdj, ...prev.inventoryAdjustments]
        : prev.inventoryAdjustments,
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: 'Product Added',
          module: 'Drink Inventory',
          details: `Added ${newItem.name} (${newItem.sku}) with ${newItem.stockQty} ${newItem.unit}s opening stock.`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', 'Product Created', `${newItem.name} added to inventory.`);
  };

  const handleUpdateProduct = (updated: DrinkItem) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canAddEditProducts',
      'edit inventory products'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    setDb((prev) => ({
      ...prev,
      inventory: prev.inventory.map((i) => (i.id === updated.id ? updated : i)),
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: 'Product Updated',
          module: 'Drink Inventory',
          details: `Updated product details for ${updated.name} (${updated.sku}).`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', 'Product Updated', `${updated.name} saved.`);
  };

  const handleDeleteProduct = (itemId: string) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canDeleteProducts',
      'delete inventory products'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    const target = db.inventory.find((i) => i.id === itemId);
    setDb((prev) => ({
      ...prev,
      inventory: prev.inventory.filter((i) => i.id !== itemId),
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: 'Product Deleted',
          module: 'Drink Inventory',
          details: `Deleted product ${target?.name ?? itemId} (${target?.sku ?? ''}).`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', 'Product Deleted');
  };

  // --- POS Sale Handler (Atomic Stock Validation + Deduction + Credit & Balance Reconciliation) ---
  const handleCompleteSale = (
    sale: Sale,
    options?: { excessCreditAdded?: number }
  ): { ok: boolean; error?: string } => {
    if (!session) return { ok: false, error: 'Not signed in.' };
    const perm = assertPermission(session.role, 'canOperatePOS', 'record sales');
    if (!perm.allowed) return { ok: false, error: perm.error };

    const stockCheck = validateFinalSaleStock(sale.items, db.inventory);
    if (!stockCheck.valid) {
      return { ok: false, error: stockCheck.errors.join(' ') };
    }

    const deductions = new Map<string, number>();
    for (const line of sale.items) {
      deductions.set(
        line.itemId,
        (deductions.get(line.itemId) ?? 0) + line.totalUnitsDeducted
      );
    }

    const creditUsed = Math.max(0, sale.creditApplied ?? 0);
    const excessCredit = Math.max(0, options?.excessCreditAdded ?? 0);

    setDb((prev) => {
      const updatedInventory = prev.inventory.map((prod) => {
        const dec = deductions.get(prod.id) ?? 0;
        if (dec === 0) return prod;
        return { ...prod, stockQty: Math.max(0, prod.stockQty - dec) };
      });
      const updatedSales = [sale, ...prev.sales];

      const newCreditEntries: CustomerCreditEntry[] = [];
      if (creditUsed > 0 && sale.customerId !== 'walk-in') {
        newCreditEntries.push({
          id: generateId('cred'),
          date: sale.date,
          customerId: sale.customerId,
          customerName: sale.customerName,
          type: 'credit_applied',
          amount: creditUsed,
          source: `Applied at POS checkout (${sale.invoiceNumber})`,
          referenceId: sale.invoiceNumber,
          recordedBy: session.fullName,
        });
      }
      if (excessCredit > 0 && sale.customerId !== 'walk-in') {
        newCreditEntries.push({
          id: generateId('cred'),
          date: sale.date,
          customerId: sale.customerId,
          customerName: sale.customerName,
          type: 'credit_added',
          amount: excessCredit,
          source: `POS overpayment saved (${sale.invoiceNumber})`,
          referenceId: sale.invoiceNumber,
          recordedBy: session.fullName,
        });
      }

      const nextCreditLedger = [
        ...newCreditEntries,
        ...(prev.customerCreditLedger ?? []),
      ];

      const updatedCustomers = reconcileAllCustomerCredits(
        reconcileAllCustomerBalances(prev.customers, updatedSales),
        nextCreditLedger
      );

      return {
        ...prev,
        inventory: updatedInventory,
        sales: updatedSales,
        customers: updatedCustomers,
        customerCreditLedger: nextCreditLedger,
        auditLogs: [
          createAuditEntry({
            user: session.fullName,
            role: session.role,
            action: 'Sale Completed',
            module: 'Sales & POS',
            details: `Issued ${sale.invoiceNumber} to ${sale.customerName} for ${formatCurrency(
              sale.totalAmount,
              prev.businessDetails.currencySymbol
            )} (${sale.paymentStatus})${
              creditUsed > 0
                ? `, credit applied ${formatCurrency(
                    creditUsed,
                    prev.businessDetails.currencySymbol
                  )}`
                : ''
            }${
              excessCredit > 0
                ? `, excess saved to advance credit ${formatCurrency(
                    excessCredit,
                    prev.businessDetails.currencySymbol
                  )}`
                : ''
            }.`,
          }),
          ...prev.auditLogs,
        ],
      };
    });

    notify(
      'success',
      `Sale Completed (${sale.invoiceNumber})`,
      `Total ${formatCurrency(sale.totalAmount, db.businessDetails.currencySymbol)}`
    );
    return { ok: true };
  };

  const handleQuickAddCustomer = (
    custData: Omit<Customer, 'id' | 'outstandingBalance'>
  ): Customer => {
    const newCustomer: Customer = {
      ...custData,
      id: generateId('cust'),
      outstandingBalance: 0,
    };
    setDb((prev) => ({
      ...prev,
      customers: [newCustomer, ...prev.customers],
      auditLogs: session
        ? [
            createAuditEntry({
              user: session.fullName,
              role: session.role,
              action: 'Customer Created',
              module: 'Sales & POS',
              details: `Quick-created customer ${newCustomer.name} (${newCustomer.phone}).`,
            }),
            ...prev.auditLogs,
          ]
        : prev.auditLogs,
    }));
    notify('success', 'Customer Added', newCustomer.name);
    return newCustomer;
  };

  // --- Inventory Adjustment Handler ---
  const handleRecordAdjustment = (
    adj: InventoryAdjustment
  ): { ok: boolean; error?: string } => {
    if (!session) return { ok: false, error: 'Not signed in.' };
    const perm = assertPermission(
      session.role,
      'canAdjustInventory',
      'adjust inventory'
    );
    if (!perm.allowed) return { ok: false, error: perm.error };

    const target = db.inventory.find((i) => i.id === adj.itemId);
    if (!target) return { ok: false, error: 'Product not found.' };
    if (adj.direction === 'out' && adj.quantity > target.stockQty) {
      return {
        ok: false,
        error: `Stock cannot become negative. Available: ${target.stockQty}, Requested Out: ${adj.quantity}.`,
      };
    }

    setDb((prev) => ({
      ...prev,
      inventory: prev.inventory.map((i) =>
        i.id === adj.itemId
          ? {
              ...i,
              stockQty:
                adj.direction === 'in'
                  ? i.stockQty + adj.quantity
                  : Math.max(0, i.stockQty - adj.quantity),
            }
          : i
      ),
      inventoryAdjustments: [adj, ...prev.inventoryAdjustments],
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: `Stock Adjustment (${adj.direction === 'in' ? '+' : '-'}${adj.quantity})`,
          module: 'Inventory Adjustments',
          details: `${adj.adjustmentType} on ${adj.itemName}${
            adj.entryMode === 'package' && adj.packageUnitLabel
              ? ` (${adj.packageQty || 0} ${adj.packageUnitLabel}${
                  (adj.looseQty || 0) > 0 ? ` + ${adj.looseQty} loose` : ''
                }${
                  adj.costPricePerPackage !== undefined
                    ? ` @ ${formatCurrency(
                        adj.costPricePerPackage,
                        prev.businessDetails.currencySymbol
                      )}/${adj.packageUnitLabel}`
                    : ''
                })`
              : ''
          }: ${adj.reason} (Ref: ${adj.reference}).`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', 'Inventory Adjustment Recorded', `${adj.itemName} updated.`);
    return { ok: true };
  };

  // --- Directory CRUD ---
  const handleAddCustomer = (c: Omit<Customer, 'id' | 'outstandingBalance'>) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canManageCustomersSuppliers',
      'add customer accounts'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    handleQuickAddCustomer(c);
  };

  const handleUpdateCustomer = (updated: Customer) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canManageCustomersSuppliers',
      'update customer accounts'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    setDb((prev) => ({
      ...prev,
      customers: reconcileAllCustomerCredits(
        reconcileAllCustomerBalances(
          prev.customers.map((c) => (c.id === updated.id ? updated : c)),
          prev.sales
        ),
        prev.customerCreditLedger ?? []
      ),
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: 'Customer Updated',
          module: 'Directory Ledger',
          details: `Updated customer details for ${updated.name}.`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', 'Customer Updated', updated.name);
  };

  const handleDeleteCustomer = (id: string) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canDeleteProtectedRecords',
      'delete customer accounts'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    const target = db.customers.find((c) => c.id === id);
    setDb((prev) => ({
      ...prev,
      customers: prev.customers.filter((c) => c.id !== id),
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: 'Customer Deleted',
          module: 'Directory Ledger',
          details: `Deleted customer ${target?.name ?? id}.`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', 'Customer Deleted');
  };

  const handleAddSupplier = (s: Omit<Supplier, 'id'>) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canManageCustomersSuppliers',
      'add suppliers'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    const newSup: Supplier = { ...s, id: generateId('sup') };
    setDb((prev) => ({
      ...prev,
      suppliers: [newSup, ...prev.suppliers],
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: 'Supplier Added',
          module: 'Directory Ledger',
          details: `Added supplier ${newSup.name}.`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', 'Supplier Added', newSup.name);
  };

  const handleUpdateSupplier = (updated: Supplier) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canManageCustomersSuppliers',
      'update suppliers'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    setDb((prev) => ({
      ...prev,
      suppliers: reconcileAllSupplierPayables(
        prev.suppliers.map((s) => (s.id === updated.id ? updated : s)),
        prev.purchaseOrders ?? []
      ),
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: 'Supplier Updated',
          module: 'Directory Ledger',
          details: `Updated supplier ${updated.name}.`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', 'Supplier Updated', updated.name);
  };

  const handleDeleteSupplier = (id: string) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canDeleteProtectedRecords',
      'delete suppliers'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    const target = db.suppliers.find((s) => s.id === id);
    setDb((prev) => ({
      ...prev,
      suppliers: prev.suppliers.filter((s) => s.id !== id),
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: 'Supplier Deleted',
          module: 'Directory Ledger',
          details: `Deleted supplier ${target?.name ?? id}.`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', 'Supplier Deleted');
  };

  // --- Instalment Payment Allocation ---
  const handleRecordInstallmentPayment = (params: {
    customerId: string;
    customerName: string;
    amountReceived: number;
    paymentMethod: PaymentMethod;
    reference: string;
    notes: string;
    targetSaleId?: string;
  }) => {
    const uniqueReceipts = new Set(
      db.paymentLedger
        .map((e) => e.receiptNumber)
        .concat(db.unallocatedPayments.map((u) => u.receiptNumber))
    );

    const result = executeCustomerPaymentAllocation({
      ...params,
      recordedBy: session?.fullName ?? 'Staff',
      sales: db.sales,
      customers: db.customers,
      existingReceiptCount: uniqueReceipts.size,
      existingCreditLedger: db.customerCreditLedger ?? [],
    });

    setDb((prev) => ({
      ...prev,
      sales: result.updatedSales,
      customers: result.updatedCustomers,
      paymentLedger: [...result.newLedgerEntries, ...prev.paymentLedger],
      unallocatedPayments: result.unallocatedRecord
        ? [result.unallocatedRecord, ...prev.unallocatedPayments]
        : prev.unallocatedPayments,
      customerCreditLedger: result.newCreditEntry
        ? [result.newCreditEntry, ...(prev.customerCreditLedger ?? [])]
        : prev.customerCreditLedger ?? [],
      auditLogs: session
        ? [
            createAuditEntry({
              user: session.fullName,
              role: session.role,
              action: `Payment Collected (${result.receiptNumber})`,
              module: 'Instalment Payments',
              details: `Collected ${formatCurrency(
                params.amountReceived,
                prev.businessDetails.currencySymbol
              )} from ${params.customerName}; allocated ${formatCurrency(
                result.preview.totalAllocated,
                prev.businessDetails.currencySymbol
              )}${
                result.newCreditEntry
                  ? `, saved ${formatCurrency(
                      result.newCreditEntry.amount,
                      prev.businessDetails.currencySymbol
                    )} to Advance Credit`
                  : ''
              }.`,
            }),
            ...prev.auditLogs,
          ]
        : prev.auditLogs,
    }));

    notify(
      'success',
      `Payment Recorded (${result.receiptNumber})`,
      result.newCreditEntry
        ? `Allocated ${formatCurrency(
            result.preview.totalAllocated,
            db.businessDetails.currencySymbol
          )} + ${formatCurrency(
            result.newCreditEntry.amount,
            db.businessDetails.currencySymbol
          )} saved as Advance Credit`
        : `Allocated ${formatCurrency(
            result.preview.totalAllocated,
            db.businessDetails.currencySymbol
          )}`
    );

    return {
      receiptNumber: result.receiptNumber,
      entries: result.newLedgerEntries,
      unallocated: result.unallocatedRecord,
    };
  };

  const handleApplyCustomerCredit = (params: {
    customerId: string;
    targetSaleId?: string;
  }): {
    ok: boolean;
    error?: string;
    appliedAmount?: number;
    receiptNumber?: string;
  } => {
    if (!session) return { ok: false, error: 'Not signed in.' };
    const perm = assertPermission(
      session.role,
      'canRecordInstallmentPayments',
      'apply customer advance credit'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return { ok: false, error: perm.error };
    }

    const customer = db.customers.find((c) => c.id === params.customerId);
    const availableCredit = Math.max(0, customer?.advanceCredit ?? 0);
    if (!customer || availableCredit <= 0) {
      return { ok: false, error: 'No available customer advance credit.' };
    }

    const preview = previewPaymentAllocation(
      customer.id,
      availableCredit,
      db.sales,
      params.targetSaleId
    );
    if (preview.totalAllocated <= 0) {
      return {
        ok: false,
        error: 'Customer has no unpaid invoices to settle with advance credit.',
      };
    }

    const uniqueReceipts = new Set(
      db.paymentLedger
        .map((e) => e.receiptNumber)
        .concat(db.unallocatedPayments.map((u) => u.receiptNumber))
    );
    const receiptNumber = generateReceiptNumber(uniqueReceipts.size);
    const dateIso = new Date().toISOString();
    const lineBySaleId = new Map(preview.lines.map((l) => [l.saleId, l]));
    const newLedgerEntries: PaymentLedgerEntry[] = [];

    const updatedSales = db.sales.map((sale) => {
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
        customerId: customer.id,
        customerName: customer.name,
        saleId: sale.id,
        invoiceNumber: sale.invoiceNumber,
        amountApplied: line.amountApplied,
        invoiceTotal: sale.totalAmount,
        balanceBefore: line.balanceBefore,
        balanceAfter: line.balanceAfter,
        paymentMethod: 'Cash',
        reference: 'ADV-CREDIT',
        notes: 'Settled using Customer Advance Credit',
        recordedBy: session.fullName,
      });

      return {
        ...sale,
        amountPaid: newAmountPaid,
        creditApplied: Math.round(((sale.creditApplied ?? 0) + line.amountApplied) * 100) / 100,
        paymentStatus: newStatus,
        installments: [
          ...sale.installments,
          {
            id: generateId('inst'),
            date: dateIso,
            amount: line.amountApplied,
            paymentMethod: 'Cash' as PaymentMethod,
            notes: 'Settled using Customer Advance Credit',
            receiptNumber,
            recordedBy: session.fullName,
            reference: 'ADV-CREDIT',
          },
        ],
      };
    });

    const creditAppliedEntry: CustomerCreditEntry = {
      id: generateId('cred'),
      date: dateIso,
      customerId: customer.id,
      customerName: customer.name,
      type: 'credit_applied',
      amount: preview.totalAllocated,
      source: `Applied to unpaid invoice(s) (${receiptNumber})`,
      referenceId: receiptNumber,
      recordedBy: session.fullName,
    };

    const nextCreditLedger = [
      creditAppliedEntry,
      ...(db.customerCreditLedger ?? []),
    ];
    const updatedCustomers = reconcileAllCustomerCredits(
      reconcileAllCustomerBalances(db.customers, updatedSales),
      nextCreditLedger
    );

    setDb((prev) => ({
      ...prev,
      sales: updatedSales,
      customers: updatedCustomers,
      paymentLedger: [...newLedgerEntries, ...prev.paymentLedger],
      customerCreditLedger: nextCreditLedger,
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: `Advance Credit Applied (${receiptNumber})`,
          module: 'Instalment Payments',
          details: `Applied ${formatCurrency(
            preview.totalAllocated,
            prev.businessDetails.currencySymbol
          )} from ${customer.name} advance credit to unpaid invoice(s).`,
        }),
        ...prev.auditLogs,
      ],
    }));

    notify(
      'success',
      `Advance Credit Applied (${receiptNumber})`,
      `${formatCurrency(preview.totalAllocated, db.businessDetails.currencySymbol)} settled.`
    );
    return {
      ok: true,
      appliedAmount: preview.totalAllocated,
      receiptNumber,
    };
  };

  // --- Controlled Invoice Reversal (Admin Only) ---
  const handleVoidInvoice = (
    saleId: string,
    reason: string
  ): { ok: boolean; error?: string } => {
    if (!session) return { ok: false, error: 'Not signed in.' };
    const perm = assertPermission(
      session.role,
      'canVoidInvoices',
      'void sales invoices'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return { ok: false, error: perm.error };
    }

    const res = voidSaleTransaction({
      saleId,
      voidedBy: session.fullName,
      reason,
      sales: db.sales,
      inventory: db.inventory,
      customers: db.customers,
      creditLedger: db.customerCreditLedger ?? [],
    });

    if (!res.ok || !res.voidedSale) {
      return { ok: false, error: res.error };
    }

    setDb((prev) => ({
      ...prev,
      sales: res.updatedSales,
      inventory: res.updatedInventory,
      customers: res.updatedCustomers,
      customerCreditLedger: res.updatedCreditLedger,
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: `Invoice Voided (${res.voidedSale!.invoiceNumber})`,
          module: 'Financial Reports',
          details: `Voided ${res.voidedSale!.invoiceNumber} (${formatCurrency(
            res.voidedSale!.totalAmount,
            prev.businessDetails.currencySymbol
          )}) — Reason: ${reason.trim()}. Stock restored & balances reconciled.`,
        }),
        ...prev.auditLogs,
      ],
    }));

    notify(
      'success',
      `Invoice ${res.voidedSale.invoiceNumber} Voided`,
      'Stock units restored and customer balance updated.'
    );
    return { ok: true };
  };

  // --- Operating Expenses Handlers ---
  const handleAddExpense = (
    expense: Expense
  ): { ok: boolean; error?: string } => {
    if (!session) return { ok: false, error: 'Not signed in.' };
    const perm = assertPermission(
      session.role,
      'canManageExpenses',
      'record operating expenses'
    );
    if (!perm.allowed) return { ok: false, error: perm.error };

    setDb((prev) => ({
      ...prev,
      expenses: [expense, ...(prev.expenses ?? [])],
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: 'Expense Recorded',
          module: 'Expenses',
          details: `${expense.category}: ${expense.description} (${formatCurrency(
            expense.amount,
            prev.businessDetails.currencySymbol
          )}, ${expense.paymentMethod}).`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify(
      'success',
      'Expense Recorded',
      `${expense.category} — ${formatCurrency(expense.amount, db.businessDetails.currencySymbol)}`
    );
    return { ok: true };
  };

  const handleDeleteExpense = (
    expenseId: string
  ): { ok: boolean; error?: string } => {
    if (!session) return { ok: false, error: 'Not signed in.' };
    const perm = assertPermission(
      session.role,
      'canDeleteProtectedRecords',
      'delete operating expenses'
    );
    if (!perm.allowed) return { ok: false, error: perm.error };

    const target = (db.expenses ?? []).find((e) => e.id === expenseId);
    setDb((prev) => ({
      ...prev,
      expenses: (prev.expenses ?? []).filter((e) => e.id !== expenseId),
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: 'Expense Deleted',
          module: 'Expenses',
          details: `Removed expense ${target?.description ?? expenseId} (${formatCurrency(
            target?.amount ?? 0,
            prev.businessDetails.currencySymbol
          )}).`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', 'Expense Deleted');
    return { ok: true };
  };

  // --- Supplier Purchase Orders & Payables Handlers ---
  const handleCreatePurchaseOrder = (
    po: PurchaseOrder
  ): { ok: boolean; error?: string } => {
    if (!session) return { ok: false, error: 'Not signed in.' };
    const perm = assertPermission(
      session.role,
      'canManagePurchases',
      'create supplier purchase orders'
    );
    if (!perm.allowed) return { ok: false, error: perm.error };

    const perms = getPermissions(session.role);
    const allowCostUpdate = po.updateProductCost && perms.canEditProductPrices;

    const unitsAddedByItem = new Map<string, number>();
    const newPkgCostByItem = new Map<string, number>();
    for (const line of po.items) {
      unitsAddedByItem.set(
        line.itemId,
        (unitsAddedByItem.get(line.itemId) ?? 0) + line.totalUnitsAdded
      );
      if (allowCostUpdate && line.costPerPackage > 0) {
        newPkgCostByItem.set(line.itemId, line.costPerPackage);
      }
    }

    setDb((prev) => {
      const updatedInventory = prev.inventory.map((item) => {
        const added = unitsAddedByItem.get(item.id) ?? 0;
        const nextCost = newPkgCostByItem.get(item.id);
        if (added === 0 && nextCost === undefined) return item;
        return {
          ...item,
          stockQty: item.stockQty + added,
          costPricePackage: nextCost !== undefined ? nextCost : item.costPricePackage,
        };
      });

      const nextPOs = [po, ...(prev.purchaseOrders ?? [])];
      const updatedSuppliers = reconcileAllSupplierPayables(
        prev.suppliers,
        nextPOs
      );

      return {
        ...prev,
        inventory: updatedInventory,
        purchaseOrders: nextPOs,
        suppliers: updatedSuppliers,
        auditLogs: [
          createAuditEntry({
            user: session.fullName,
            role: session.role,
            action: `Purchase Order Recorded (${po.poNumber})`,
            module: 'Supplier Purchases',
            details: `Restocked ${po.items.length} line(s) from ${po.supplierName}, total ${formatCurrency(
              po.totalAmount,
              prev.businessDetails.currencySymbol
            )}, paid ${formatCurrency(
              po.amountPaid,
              prev.businessDetails.currencySymbol
            )} (${po.paymentStatus}).`,
          }),
          ...prev.auditLogs,
        ],
      };
    });

    notify(
      'success',
      `Purchase Order Recorded (${po.poNumber})`,
      `Stock incremented and supplier ledger updated.`
    );
    return { ok: true };
  };

  const handleRecordSupplierPayment = (params: {
    poId: string;
    amount: number;
    paymentMethod: 'Cash' | 'Bank Transfer' | 'POS Terminal';
    reference: string;
    notes: string;
  }): { ok: boolean; error?: string } => {
    if (!session) return { ok: false, error: 'Not signed in.' };
    const perm = assertPermission(
      session.role,
      'canManagePurchases',
      'record supplier payable settlements'
    );
    if (!perm.allowed) return { ok: false, error: perm.error };

    const targetPo = (db.purchaseOrders ?? []).find((p) => p.id === params.poId);
    if (!targetPo) return { ok: false, error: 'Purchase order not found.' };

    const balance = getPurchaseOrderBalance(targetPo);
    if (balance <= 0) {
      return { ok: false, error: 'This purchase order is already fully paid.' };
    }

    const applied = Math.min(
      Math.max(0, Math.round(params.amount * 100) / 100),
      balance
    );
    if (applied <= 0) {
      return { ok: false, error: 'Enter a valid payment amount greater than zero.' };
    }

    const dateIso = new Date().toISOString();
    setDb((prev) => {
      const nextPOs = (prev.purchaseOrders ?? []).map((po) => {
        if (po.id !== params.poId) return po;
        const newAmountPaid = Math.min(
          po.totalAmount,
          Math.round((po.amountPaid + applied) * 100) / 100
        );
        return {
          ...po,
          amountPaid: newAmountPaid,
          paymentStatus: computePurchaseOrderStatus(po.totalAmount, newAmountPaid),
          payments: [
            ...po.payments,
            {
              id: generateId('spay'),
              date: dateIso,
              amount: applied,
              paymentMethod: params.paymentMethod,
              reference: params.reference,
              notes: params.notes,
              recordedBy: session.fullName,
            },
          ],
        };
      });

      const updatedSuppliers = reconcileAllSupplierPayables(
        prev.suppliers,
        nextPOs
      );

      return {
        ...prev,
        purchaseOrders: nextPOs,
        suppliers: updatedSuppliers,
        auditLogs: [
          createAuditEntry({
            user: session.fullName,
            role: session.role,
            action: `Supplier Paid (${targetPo.poNumber})`,
            module: 'Supplier Purchases',
            details: `Paid ${formatCurrency(
              applied,
              prev.businessDetails.currencySymbol
            )} to ${targetPo.supplierName} via ${params.paymentMethod}.`,
          }),
          ...prev.auditLogs,
        ],
      };
    });

    notify(
      'success',
      `Supplier Payment Recorded`,
      `${formatCurrency(applied, db.businessDetails.currencySymbol)} applied to ${targetPo.poNumber}.`
    );
    return { ok: true };
  };

  // --- Import / Export / Restore ---
  const handleImportProducts = (
    items: DrinkItem[],
    duplicateStrategy: 'skip' | 'update'
  ) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canImportData',
      'import product CSV records'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    setDb((prev) => {
      const nextInv = [...prev.inventory];
      let added = 0;
      let updated = 0;

      for (const incoming of items) {
        const idx = nextInv.findIndex(
          (p) => p.sku.toLowerCase() === incoming.sku.toLowerCase()
        );
        if (idx >= 0) {
          if (duplicateStrategy === 'update') {
            nextInv[idx] = { ...incoming, id: nextInv[idx].id };
            updated++;
          }
        } else {
          nextInv.unshift(incoming);
          added++;
        }
      }

      return {
        ...prev,
        inventory: nextInv,
        auditLogs: [
          createAuditEntry({
            user: session.fullName,
            role: session.role,
            action: 'CSV Products Imported',
            module: 'Import & Export',
            details: `Added ${added} product(s), updated ${updated} duplicate(s).`,
          }),
          ...prev.auditLogs,
        ],
      };
    });
    notify('success', 'Product Import Complete');
  };

  const handleImportCustomers = (
    customers: Customer[],
    duplicateStrategy: 'skip' | 'update'
  ) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canImportData',
      'import customer CSV records'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    setDb((prev) => {
      const nextCust = [...prev.customers];
      let added = 0;
      let updated = 0;

      for (const incoming of customers) {
        const idx = nextCust.findIndex(
          (c) =>
            c.phone.replace(/\s+/g, '') === incoming.phone.replace(/\s+/g, '') ||
            c.name.toLowerCase() === incoming.name.toLowerCase()
        );
        if (idx >= 0) {
          if (duplicateStrategy === 'update') {
            nextCust[idx] = {
              ...nextCust[idx],
              name: incoming.name,
              phone: incoming.phone,
              email: incoming.email,
              address: incoming.address,
            };
            updated++;
          }
        } else {
          nextCust.unshift(incoming);
          added++;
        }
      }

      return {
        ...prev,
        customers: reconcileAllCustomerCredits(
          reconcileAllCustomerBalances(nextCust, prev.sales),
          prev.customerCreditLedger ?? []
        ),
        auditLogs: [
          createAuditEntry({
            user: session.fullName,
            role: session.role,
            action: 'CSV Customers Imported',
            module: 'Import & Export',
            details: `Added ${added} customer(s), updated ${updated} duplicate(s).`,
          }),
          ...prev.auditLogs,
        ],
      };
    });
    notify('success', 'Customer Import Complete');
  };

  const handleImportSuppliers = (
    suppliers: Supplier[],
    duplicateStrategy: 'skip' | 'update'
  ) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canImportData',
      'import supplier CSV records'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    setDb((prev) => {
      const nextSup = [...prev.suppliers];
      let added = 0;
      let updated = 0;

      for (const incoming of suppliers) {
        const idx = nextSup.findIndex(
          (s) => s.name.toLowerCase() === incoming.name.toLowerCase()
        );
        if (idx >= 0) {
          if (duplicateStrategy === 'update') {
            nextSup[idx] = { ...nextSup[idx], ...incoming, id: nextSup[idx].id };
            updated++;
          }
        } else {
          nextSup.unshift(incoming);
          added++;
        }
      }

      return {
        ...prev,
        suppliers: reconcileAllSupplierPayables(
          nextSup,
          prev.purchaseOrders ?? []
        ),
        auditLogs: [
          createAuditEntry({
            user: session.fullName,
            role: session.role,
            action: 'CSV Suppliers Imported',
            module: 'Import & Export',
            details: `Added ${added} supplier(s), updated ${updated} duplicate(s).`,
          }),
          ...prev.auditLogs,
        ],
      };
    });
    notify('success', 'Supplier Import Complete');
  };

  const handleRestoreDatabase = (newDb: AppDatabase) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canRestoreDatabase',
      'restore database backups'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    const restoredWithAudit: AppDatabase = {
      ...newDb,
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: 'Database Restored',
          module: 'Import & Export',
          details: `Restored backup for "${newDb.businessDetails.name}".`,
        }),
        ...newDb.auditLogs,
      ],
    };
    setDb(restoredWithAudit);
    notify('success', 'Database Restored', 'Backup snapshot is now active.');
  };

  const handleResetToDemo = () => {
    if (!session || session.role !== 'Admin') return;
    const demo = createDemoDatabase();
    setDb(demo);
    notify('info', 'Demo Dataset Loaded', 'Demonstration data restored.');
  };

  const handleMarkBackupCompleted = () => {
    const nowIso = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      lastBackupAt: nowIso,
      auditLogs: session
        ? [
            createAuditEntry({
              user: session.fullName,
              role: session.role,
              action: 'Database Backup Exported',
              module: 'Import & Export',
              details: 'Exported full JSON database backup.',
            }),
            ...prev.auditLogs,
          ]
        : prev.auditLogs,
    }));
  };

  const handleQuickDailyBackup = () => {
    const nowIso = new Date().toISOString();
    const snapshot: AppDatabase = { ...db, lastBackupAt: nowIso };
    const json = JSON.stringify(snapshot, null, 2);
    const stamp = nowIso.slice(0, 10);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eko_drinks_backup_${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    handleMarkBackupCompleted();
    setBackupBannerDismissed(true);
    notify(
      'success',
      'Daily Backup Exported',
      `Saved eko_drinks_backup_${stamp}.json. Next reminder in 24 hours.`
    );
  };

  // --- Settings Handlers ---
  const handleUpdateBusiness = (details: BusinessDetails) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canEditBusinessSettings',
      'update business settings'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    setDb((prev) => ({
      ...prev,
      businessDetails: details,
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: 'Business Settings Updated',
          module: 'Settings',
          details: `Updated business profile & theme (${details.theme}).`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', 'Business Settings Saved');
  };

  const handleUpdateCategoriesAndUnits = (params: {
    categories: string[];
    singleUnits: string[];
    packageUnits: string[];
  }) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canManageCategoriesUnits',
      'manage categories and units'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    setDb((prev) => ({
      ...prev,
      ...params,
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: 'Categories & Units Updated',
          module: 'Settings',
          details: 'Updated drink categories or measurement units.',
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', 'Categories & Units Updated');
  };

  const handleSaveStaff = (staff: StaffAccount, isNew: boolean) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canManageStaffAccounts',
      'manage staff accounts'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    setDb((prev) => ({
      ...prev,
      staffAccounts: isNew
        ? [...prev.staffAccounts, staff]
        : prev.staffAccounts.map((s) => (s.id === staff.id ? staff : s)),
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: isNew ? 'Staff Account Created' : 'Staff Account Updated',
          module: 'Settings',
          details: `${staff.fullName} (${staff.role}) — ${staff.active ? 'Active' : 'Disabled'}.`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', isNew ? 'Staff Account Created' : 'Staff Account Updated');
  };

  const handleDeleteStaff = (staffId: string) => {
    if (!session) return;
    const perm = assertPermission(
      session.role,
      'canManageStaffAccounts',
      'delete staff accounts'
    );
    if (!perm.allowed) {
      notify('error', 'Permission Denied', perm.error);
      return;
    }
    const target = db.staffAccounts.find((s) => s.id === staffId);
    setDb((prev) => ({
      ...prev,
      staffAccounts: prev.staffAccounts.filter((s) => s.id !== staffId),
      auditLogs: [
        createAuditEntry({
          user: session.fullName,
          role: session.role,
          action: 'Staff Account Deleted',
          module: 'Settings',
          details: `Removed staff account ${target?.fullName ?? staffId}.`,
        }),
        ...prev.auditLogs,
      ],
    }));
    notify('success', 'Staff Account Removed');
  };

  const perms = session ? getPermissions(session.role) : null;
  const backupOverdue = (() => {
    if (!session || !perms?.canExportBackup || backupBannerDismissed) return false;
    if (!db.lastBackupAt) return true;
    const lastMs = new Date(db.lastBackupAt).getTime();
    if (Number.isNaN(lastMs)) return true;
    return Date.now() - lastMs > 24 * 60 * 60 * 1000;
  })();

  if (!session) {
    return (
      <>
        <LoginScreen
          db={db}
          onLogin={handleLogin}
          onInitializeProduction={handleInitializeProduction}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <OfflineIndicator />
      </>
    );
  }

  const currentStaffAccount = db.staffAccounts.find(
    (s) => s.id === session.userId
  );

  const permittedNav = NAV_ITEMS.filter((item) =>
    canAccessModule(session.role, item.id)
  );
  const currentNav =
    permittedNav.find((n) => n.id === activeModule) ?? permittedNav[0];

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col bg-slate-900 text-slate-100 border-r border-slate-800 transition-all duration-200 shrink-0 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
              <Wine className={`w-5 h-5 ${theme.sidebarAccent}`} />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  Eko Drinks
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  {theme.brandTitle}
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {permittedNav.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? theme.navActive
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800">
          {!sidebarCollapsed && (
            <div className="px-2 pb-2 text-[11px] text-slate-400">
              <p className="font-semibold text-slate-200 truncate">
                {session.fullName}
              </p>
              <p>Role: {session.role}</p>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-slate-900 text-slate-100 flex flex-col z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <Wine className={`w-5 h-5 ${theme.sidebarAccent}`} />
                <span className="text-sm font-bold text-white">
                  Eko Drinks Manager
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {permittedNav.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium ${
                      active
                        ? theme.navActive
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-800">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out ({session.role})</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-slate-900 truncate">
                {currentNav?.label ?? 'Dashboard'}
              </h1>
              <p className="text-[11px] text-slate-500 truncate">
                {db.businessDetails.name}
                {db.isDemoData ? ' · DEMO DATA' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:block text-right">
              <p className="text-xs font-semibold text-slate-900">
                {session.fullName}
              </p>
              <p className="text-[11px] text-slate-500">{session.role}</p>
            </div>
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => setIsLocked(true)}
              title="Lock Screen"
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Lock</span>
            </button>
            {activeModule !== 'pos' && (
              <button
                type="button"
                onClick={() => handleNavigate('pos')}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
              >
                Open POS
              </button>
            )}
          </div>
        </header>

        {backupOverdue && (
          <div className="no-print bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-amber-900">
              <strong>Daily Backup Reminder:</strong>{' '}
              {db.lastBackupAt
                ? `Last database backup was ${formatDateTime(db.lastBackupAt)}.`
                : 'No backup has been exported yet.'}{' '}
              Download a fresh JSON snapshot to protect against browser data loss.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleQuickDailyBackup}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Export Daily Backup
              </button>
              <button
                type="button"
                onClick={() => setBackupBannerDismissed(true)}
                className="px-2 py-1 text-xs font-medium text-amber-800 hover:text-amber-950"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeModule === 'dashboard' && (
            <DashboardModule
              db={db}
              session={session}
              theme={theme}
              onNavigate={handleNavigate}
            />
          )}

          {activeModule === 'inventory' && (
            <InventoryModule
              db={db}
              session={session}
              theme={theme}
              onAddProduct={handleAddProduct}
              onUpdateProduct={handleUpdateProduct}
              onDeleteProduct={handleDeleteProduct}
              notify={notify}
            />
          )}

          {activeModule === 'purchases' && (
            <PurchaseOrdersModule
              db={db}
              session={session}
              theme={theme}
              onCreatePurchaseOrder={handleCreatePurchaseOrder}
              onRecordSupplierPayment={handleRecordSupplierPayment}
              notify={notify}
            />
          )}

          {activeModule === 'pos' && (
            <PosModule
              db={db}
              session={session}
              theme={theme}
              onCompleteSale={handleCompleteSale}
              onQuickAddCustomer={handleQuickAddCustomer}
              notify={notify}
            />
          )}

          {activeModule === 'adjustments' && (
            <AdjustmentsModule
              db={db}
              session={session}
              theme={theme}
              onRecordAdjustment={handleRecordAdjustment}
              notify={notify}
            />
          )}

          {activeModule === 'directory' && (
            <DirectoryModule
              db={db}
              session={session}
              theme={theme}
              onAddCustomer={handleAddCustomer}
              onUpdateCustomer={handleUpdateCustomer}
              onDeleteCustomer={handleDeleteCustomer}
              onAddSupplier={handleAddSupplier}
              onUpdateSupplier={handleUpdateSupplier}
              onDeleteSupplier={handleDeleteSupplier}
              onJumpToQuickPayment={(custId) => {
                setPreselectedCustomerId(custId);
                handleNavigate('installments');
              }}
              notify={notify}
            />
          )}

          {activeModule === 'installments' && (
            <InstallmentsModule
              db={db}
              session={session}
              theme={theme}
              preselectedCustomerId={preselectedCustomerId}
              onClearPreselectedCustomer={() => setPreselectedCustomerId(null)}
              onRecordPayment={handleRecordInstallmentPayment}
              onApplyCustomerCredit={handleApplyCustomerCredit}
              notify={notify}
            />
          )}

          {activeModule === 'expenses' && (
            <ExpensesModule
              db={db}
              session={session}
              theme={theme}
              onAddExpense={handleAddExpense}
              onDeleteExpense={handleDeleteExpense}
              notify={notify}
            />
          )}

          {activeModule === 'reports' && (
            <ReportsModule
              db={db}
              session={session}
              theme={theme}
              onVoidInvoice={handleVoidInvoice}
              notify={notify}
            />
          )}

          {activeModule === 'import_export' && (
            <ImportExportModule
              db={db}
              session={session}
              theme={theme}
              onImportProducts={handleImportProducts}
              onImportCustomers={handleImportCustomers}
              onImportSuppliers={handleImportSuppliers}
              onRestoreDatabase={handleRestoreDatabase}
              onResetToDemo={handleResetToDemo}
              onBackupExported={handleMarkBackupCompleted}
              notify={notify}
            />
          )}

          {activeModule === 'settings' && (
            <SettingsModule
              db={db}
              session={session}
              theme={theme}
              onUpdateBusiness={handleUpdateBusiness}
              onUpdateCategoriesAndUnits={handleUpdateCategoriesAndUnits}
              onSaveStaff={handleSaveStaff}
              onDeleteStaff={handleDeleteStaff}
              onSwitchToCleanProduction={handleInitializeProduction}
              notify={notify}
            />
          )}

          {activeModule === 'help' && <HelpModule theme={theme} />}
        </main>
      </div>

      {isLocked && (
        <LockScreenOverlay
          businessName={db.businessDetails.name}
          theme={theme}
          session={session}
          staffAccount={currentStaffAccount}
          onUnlock={handleUnlock}
          onSwitchUser={handleLogout}
        />
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <OfflineIndicator />
    </div>
  );
}
