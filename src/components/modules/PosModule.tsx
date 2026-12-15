import React, { useMemo, useState } from 'react';
import {
  Search,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  UserPlus,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  ActiveSession,
  AppDatabase,
  Customer,
  DrinkItem,
  PaymentMethod,
  Sale,
  SaleItem,
  SaleUnitMode,
  SplitPaymentPart,
} from '../../types';
import {
  computeSalePaymentStatus,
  getSaleModeLabel,
  getSaleModeUnitPrice,
  getUnitCostPrice,
  getUnitsPerSaleMode,
  validateCartStockAddition,
  validateFinalSaleStock,
} from '../../utils/calculations';
import {
  formatCurrency,
  formatShortStockBreakdown,
  generateId,
  generateInvoiceNumber,
} from '../../utils/formatters';
import { ThemeTokens } from '../../utils/theme';
import { Modal } from '../common/Modal';
import { InvoiceModal } from '../common/InvoiceModal';

interface PosModuleProps {
  db: AppDatabase;
  session: ActiveSession;
  theme: ThemeTokens;
  onCompleteSale: (
    sale: Sale,
    options?: { excessCreditAdded?: number }
  ) => { ok: boolean; error?: string };
  onQuickAddCustomer: (customer: Omit<Customer, 'id' | 'outstandingBalance'>) => Customer;
  notify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

interface CartLine {
  itemId: string;
  unitMode: SaleUnitMode;
  quantity: number;
}

interface SplitRow {
  rowId: string;
  method: 'Cash' | 'Bank Transfer' | 'POS Terminal';
  amount: string;
  reference: string;
}

export const PosModule: React.FC<PosModuleProps> = ({
  db,
  session,
  theme,
  onCompleteSale,
  onQuickAddCustomer,
  notify,
}) => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [stockError, setStockError] = useState<{
    productName: string;
    totalStock: number;
    inCart: number;
    available: number;
    maxAddable: number;
    unitLabel: string;
  } | null>(null);

  const [customerId, setCustomerId] = useState('walk-in');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [amountPaidInput, setAmountPaidInput] = useState('');
  const [notes, setNotes] = useState('');

  // Customer Advance Credit & Split Payment states
  const [applyCreditChecked, setApplyCreditChecked] = useState(true);
  const [customCreditInput, setCustomCreditInput] = useState('');
  const [saveExcessAsCredit, setSaveExcessAsCredit] = useState(false);

  const [splitMode, setSplitMode] = useState(false);
  const [splitRows, setSplitRows] = useState<SplitRow[]>([
    { rowId: 'sp_1', method: 'Cash', amount: '', reference: '' },
    { rowId: 'sp_2', method: 'Bank Transfer', amount: '', reference: '' },
  ]);

  // Quick add customer modal
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustEmail, setNewCustEmail] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');

  // Completed invoice modal
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);

  const c = db.businessDetails.currencySymbol;
  const itemMap = useMemo(
    () => new Map(db.inventory.map((i) => [i.id, i])),
    [db.inventory]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.inventory.filter((item) => {
      const matchSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q);
      const matchCat =
        selectedCategory === 'all' || item.category === selectedCategory;
      return matchSearch && matchCat;
    });
  }, [db.inventory, search, selectedCategory]);

  const enrichedCartItems: SaleItem[] = useMemo(() => {
    return cart
      .map((line) => {
        const prod = itemMap.get(line.itemId);
        if (!prod) return null;
        const perPkg = Math.max(1, prod.unitsPerPackage);
        const modeSpec = getUnitsPerSaleMode(perPkg, line.unitMode);
        if (!modeSpec.valid) return null;
        const totalUnitsDeducted = line.quantity * modeSpec.units;
        const unitPrice = getSaleModeUnitPrice(prod, line.unitMode);
        const unitLabel = getSaleModeLabel(prod, line.unitMode);
        return {
          itemId: prod.id,
          name: prod.name,
          sku: prod.sku,
          unitMode: line.unitMode,
          unitLabel,
          quantity: line.quantity,
          unitsPerPackage: perPkg,
          totalUnitsDeducted,
          unitPrice,
          costPricePerUnit: getUnitCostPrice(prod),
          lineTotal: Math.round(unitPrice * line.quantity * 100) / 100,
        };
      })
      .filter((x): x is SaleItem => Boolean(x));
  }, [cart, itemMap]);

  const subtotal = useMemo(
    () =>
      Math.round(
        enrichedCartItems.reduce((sum, l) => sum + l.lineTotal, 0) * 100
      ) / 100,
    [enrichedCartItems]
  );

  const selectedCustomer = useMemo(
    () => db.customers.find((cust) => cust.id === customerId),
    [db.customers, customerId]
  );
  const availableAdvanceCredit =
    customerId !== 'walk-in' ? Math.max(0, selectedCustomer?.advanceCredit ?? 0) : 0;
  const maxApplicableCredit = Math.min(availableAdvanceCredit, subtotal);
  const creditApplied = !applyCreditChecked
    ? 0
    : customCreditInput !== ''
      ? Math.min(maxApplicableCredit, Math.max(0, parseFloat(customCreditInput) || 0))
      : maxApplicableCredit;
  const roundedCreditApplied = Math.round(creditApplied * 100) / 100;
  const netDueAfterCredit = Math.max(
    0,
    Math.round((subtotal - roundedCreditApplied) * 100) / 100
  );

  const validSplitParts: SplitPaymentPart[] = useMemo(() => {
    if (!splitMode) return [];
    return splitRows
      .map((r) => ({
        method: r.method,
        amount: Math.max(0, Math.round((parseFloat(r.amount) || 0) * 100) / 100),
        reference: r.reference.trim() || undefined,
      }))
      .filter((p) => p.amount > 0);
  }, [splitMode, splitRows]);

  const splitSum = useMemo(
    () =>
      Math.round(
        validSplitParts.reduce((s, p) => s + p.amount, 0) * 100
      ) / 100,
    [validSplitParts]
  );

  const parsedCashPaid = splitMode
    ? splitSum
    : amountPaidInput === ''
      ? netDueAfterCredit
      : Math.max(0, Math.round((parseFloat(amountPaidInput) || 0) * 100) / 100);

  const cashApplied = Math.min(netDueAfterCredit, parsedCashPaid);
  const excessPaid = Math.max(
    0,
    Math.round((parsedCashPaid - netDueAfterCredit) * 100) / 100
  );
  const totalSettled = Math.min(
    subtotal,
    Math.round((roundedCreditApplied + cashApplied) * 100) / 100
  );
  const outstandingDue = Math.max(
    0,
    Math.round((subtotal - totalSettled) * 100) / 100
  );

  const getCartUnitsForProduct = (prodId: string) =>
    enrichedCartItems
      .filter((l) => l.itemId === prodId)
      .reduce((s, l) => s + l.totalUnitsDeducted, 0);

  const handleAddToCart = (prod: DrinkItem, unitMode: SaleUnitMode) => {
    setStockError(null);
    const existingCartSimple = cart.map((l) => ({
      itemId: l.itemId,
      unitMode: l.unitMode,
      quantity: l.quantity,
      unitsPerPackage: itemMap.get(l.itemId)?.unitsPerPackage ?? 1,
    }));

    const check = validateCartStockAddition(
      prod,
      existingCartSimple,
      unitMode,
      1,
      false
    );

    if (!check.valid) {
      setStockError({
        productName: prod.name,
        totalStock: check.totalStock,
        inCart: check.qtyAlreadyInCartUnits,
        available: check.availableUnits,
        maxAddable: check.maxAdditionalInSelectedMode,
        unitLabel: getSaleModeLabel(prod, unitMode),
      });
      return;
    }

    setCart((prev) => {
      const idx = prev.findIndex(
        (l) => l.itemId === prod.id && l.unitMode === unitMode
      );
      if (idx >= 0) {
        return prev.map((l, i) =>
          i === idx ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [...prev, { itemId: prod.id, unitMode, quantity: 1 }];
    });
  };

  const handleUpdateLineQty = (
    itemId: string,
    unitMode: SaleUnitMode,
    newQty: number
  ) => {
    setStockError(null);
    if (newQty <= 0) {
      setCart((prev) =>
        prev.filter((l) => !(l.itemId === itemId && l.unitMode === unitMode))
      );
      return;
    }

    const prod = itemMap.get(itemId);
    if (!prod) return;

    const existingCartSimple = cart.map((l) => ({
      itemId: l.itemId,
      unitMode: l.unitMode,
      quantity: l.quantity,
      unitsPerPackage: itemMap.get(l.itemId)?.unitsPerPackage ?? 1,
    }));

    const check = validateCartStockAddition(
      prod,
      existingCartSimple,
      unitMode,
      newQty,
      true
    );

    if (!check.valid) {
      setStockError({
        productName: prod.name,
        totalStock: check.totalStock,
        inCart: check.qtyAlreadyInCartUnits,
        available: check.availableUnits,
        maxAddable: check.maxAdditionalInSelectedMode,
        unitLabel: getSaleModeLabel(prod, unitMode),
      });
      return;
    }

    setCart((prev) =>
      prev.map((l) =>
        l.itemId === itemId && l.unitMode === unitMode
          ? { ...l, quantity: newQty }
          : l
      )
    );
  };

  const handleClearCart = () => {
    setCart([]);
    setStockError(null);
    setAmountPaidInput('');
    setCustomCreditInput('');
    setSaveExcessAsCredit(false);
    setSplitMode(false);
    setSplitRows([
      { rowId: 'sp_1', method: 'Cash', amount: '', reference: '' },
      { rowId: 'sp_2', method: 'Bank Transfer', amount: '', reference: '' },
    ]);
    setNotes('');
  };

  const handleCreateQuickCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim() || !newCustPhone.trim()) {
      notify('error', 'Missing Details', 'Customer name and phone are required.');
      return;
    }
    const created = onQuickAddCustomer({
      name: newCustName.trim(),
      phone: newCustPhone.trim(),
      email: newCustEmail.trim(),
      address: newCustAddress.trim(),
    });
    setCustomerId(created.id);
    setCustomCreditInput('');
    setNewCustName('');
    setNewCustPhone('');
    setNewCustEmail('');
    setNewCustAddress('');
    setCustomerModalOpen(false);
  };

  const handleCheckout = () => {
    setStockError(null);
    if (enrichedCartItems.length === 0) {
      notify('error', 'Empty Cart', 'Add at least one drink item before completing sale.');
      return;
    }

    const finalCheck = validateFinalSaleStock(enrichedCartItems, db.inventory);
    if (!finalCheck.valid) {
      notify('error', 'Stock Validation Failed', finalCheck.errors.join(' '));
      return;
    }

    if (customerId === 'walk-in' && outstandingDue > 0) {
      notify(
        'error',
        'Customer Account Required',
        'Walk-in guest sales must be paid in full. Select or create a customer account for instalment/credit sales.'
      );
      return;
    }

    if (splitMode && validSplitParts.length === 0 && netDueAfterCredit > 0) {
      notify('error', 'Enter Split Amounts', 'Enter at least one split payment amount or turn off Split Payment.');
      return;
    }

    const customer = db.customers.find((cust) => cust.id === customerId);
    const paymentStatus = computeSalePaymentStatus(subtotal, totalSettled);
    const invoiceNumber = generateInvoiceNumber(db.sales.length);

    let resolvedMethod: PaymentMethod = paymentMethod;
    let resolvedSplitPayments: SplitPaymentPart[] | undefined;

    if (splitMode && validSplitParts.length > 0 && cashApplied > 0) {
      resolvedMethod =
        validSplitParts.length === 1 ? validSplitParts[0].method : 'Installment Mixed';
      // Scale/cap split parts so they never exceed cashApplied if customer gave excess cash change
      let remainingCap = cashApplied;
      const cappedParts: SplitPaymentPart[] = [];
      for (const part of validSplitParts) {
        if (remainingCap <= 0) break;
        const amt = Math.min(remainingCap, part.amount);
        cappedParts.push({
          ...part,
          amount: Math.round(amt * 100) / 100,
        });
        remainingCap = Math.round((remainingCap - amt) * 100) / 100;
      }
      resolvedSplitPayments = cappedParts;
    }

    const newSale: Sale = {
      id: generateId('sale'),
      invoiceNumber,
      date: new Date().toISOString(),
      customerId: customer ? customer.id : 'walk-in',
      customerName: customer ? customer.name : 'Walk-in Customer',
      customerPhone: customer ? customer.phone : '',
      items: enrichedCartItems,
      totalAmount: subtotal,
      amountPaid: totalSettled,
      creditApplied: roundedCreditApplied > 0 ? roundedCreditApplied : undefined,
      paymentMethod: resolvedMethod,
      splitPayments: resolvedSplitPayments,
      paymentStatus,
      installments: [],
      cashier: session.fullName,
      notes: notes.trim(),
    };

    const excessCreditAdded =
      customer && customer.id !== 'walk-in' && saveExcessAsCredit && excessPaid > 0
        ? excessPaid
        : 0;

    const res = onCompleteSale(newSale, { excessCreditAdded });
    if (!res.ok) {
      notify('error', 'Sale Rejected', res.error || 'Could not commit sale.');
      return;
    }

    setCompletedSale(newSale);
    handleClearCart();
    setCustomerId('walk-in');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left: Product Catalog */}
      <div className="lg:col-span-7 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search drinks by name or SKU..."
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === 'all'
                  ? theme.navActive
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              All Drinks
            </button>
            {db.categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategory === cat
                    ? theme.navActive
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {stockError && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
            <div className="flex items-center gap-2 font-semibold text-red-900">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Stock Limit Reached — {stockError.productName}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 tabular-nums">
              <div>
                <span className="text-red-600">Total Stock:</span>{' '}
                <strong>{stockError.totalStock}</strong>
              </div>
              <div>
                <span className="text-red-600">In Cart:</span>{' '}
                <strong>{stockError.inCart}</strong>
              </div>
              <div>
                <span className="text-red-600">Available:</span>{' '}
                <strong>{stockError.available}</strong>
              </div>
              <div>
                <span className="text-red-600">Max Addable ({stockError.unitLabel}):</span>{' '}
                <strong>{stockError.maxAddable}</strong>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filteredProducts.map((prod) => {
            const inCartUnits = getCartUnitsForProduct(prod.id);
            const remainingUnits = Math.max(0, prod.stockQty - inCartUnits);
            const canAddPkg = remainingUnits >= prod.unitsPerPackage;
            const canAddSingle = remainingUnits >= 1;

            const fractionalModes: Array<{
              mode: SaleUnitMode;
              shortLabel: string;
            }> = [
              { mode: 'package_quarter', shortLabel: '1/4' },
              { mode: 'package_half', shortLabel: '1/2' },
              { mode: 'package_three_quarter', shortLabel: '3/4' },
            ];

            return (
              <div
                key={prod.id}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                        {prod.name}
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {prod.size} · {prod.sku} · {prod.category}
                      </p>
                    </div>
                  </div>
                  <p
                    className={`mt-2 text-xs tabular-nums font-medium ${
                      remainingUnits === 0
                        ? 'text-red-600'
                        : remainingUnits <= prod.minAlertQty
                          ? 'text-amber-700'
                          : 'text-slate-600'
                    }`}
                  >
                    Available: {formatShortStockBreakdown({ ...prod, stockQty: remainingUnits })}{' '}
                    ({remainingUnits} {prod.unit}s)
                  </p>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleAddToCart(prod, 'package')}
                      disabled={!canAddPkg}
                      className={`px-2.5 py-2 rounded-lg text-left border transition-colors ${
                        canAddPkg
                          ? 'border-slate-200 hover:border-slate-400 bg-slate-50 hover:bg-slate-100'
                          : 'border-slate-100 bg-slate-50 opacity-50 cursor-not-allowed'
                      }`}
                    >
                      <span className="block text-[11px] text-slate-500 truncate">
                        +1 {prod.packageUnit} ({prod.unitsPerPackage})
                      </span>
                      <span className="block text-xs font-bold text-slate-900 tabular-nums">
                        {formatCurrency(prod.sellingPricePackage, c)}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAddToCart(prod, 'single')}
                      disabled={!canAddSingle}
                      className={`px-2.5 py-2 rounded-lg text-left border transition-colors ${
                        canAddSingle
                          ? 'border-slate-200 hover:border-slate-400 bg-slate-50 hover:bg-slate-100'
                          : 'border-slate-100 bg-slate-50 opacity-50 cursor-not-allowed'
                      }`}
                    >
                      <span className="block text-[11px] text-slate-500 truncate">
                        +1 {prod.unit}
                      </span>
                      <span className="block text-xs font-bold text-slate-900 tabular-nums">
                        {formatCurrency(prod.sellingPriceSingle, c)}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {fractionalModes.map(({ mode, shortLabel }) => {
                      const spec = getUnitsPerSaleMode(prod.unitsPerPackage, mode);
                      const fracPrice = getSaleModeUnitPrice(prod, mode);
                      const canAddFrac = spec.valid && remainingUnits >= spec.units;
                      const disabledTitle = !spec.valid
                        ? `${shortLabel} ${prod.packageUnit} requires a pack size divisible evenly into whole ${prod.unit}s`
                        : !canAddFrac
                          ? `Requires ${spec.units} ${prod.unit}(s); only ${remainingUnits} available`
                          : `Add ${shortLabel} ${prod.packageUnit} (${spec.units} ${prod.unit}s)`;

                      return (
                        <button
                          key={mode}
                          type="button"
                          title={disabledTitle}
                          onClick={() => handleAddToCart(prod, mode)}
                          disabled={!canAddFrac}
                          className={`px-2 py-1.5 rounded-lg text-left border transition-colors ${
                            canAddFrac
                              ? 'border-slate-200 hover:border-slate-400 bg-white hover:bg-slate-50'
                              : 'border-slate-100 bg-slate-50 opacity-45 cursor-not-allowed'
                          }`}
                        >
                          <span className="block text-[10px] font-medium text-slate-500 whitespace-nowrap truncate">
                            +{shortLabel} {prod.packageUnit}
                            {spec.valid ? ` (${spec.units})` : ''}
                          </span>
                          <span className="block text-[11px] font-bold text-slate-800 tabular-nums truncate">
                            {spec.valid ? formatCurrency(fracPrice, c) : 'N/A'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Customer Running Invoice */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 lg:sticky lg:top-20">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <ShoppingCart className={`w-4 h-4 ${theme.primaryText}`} />
            <h2 className="text-sm font-bold text-slate-900">
              Current Sales Invoice
            </h2>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={handleClearCart}
              className="text-xs font-medium text-red-600 hover:text-red-700"
            >
              Clear Cart
            </button>
          )}
        </div>

        {/* Customer Selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">
              Customer Account
            </label>
            <button
              type="button"
              onClick={() => setCustomerModalOpen(true)}
              className={`inline-flex items-center gap-1 text-xs font-medium ${theme.primaryText} hover:underline`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              New Customer
            </button>
          </div>
          <select
            value={customerId}
            onChange={(e) => {
              setCustomerId(e.target.value);
              setCustomCreditInput('');
              setApplyCreditChecked(true);
              setSaveExcessAsCredit(false);
            }}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="walk-in">Guest Walk-in Customer (Full Cash/POS)</option>
            {db.customers.map((cust) => (
              <option key={cust.id} value={cust.id}>
                {cust.name} ({cust.phone})
                {cust.outstandingBalance > 0
                  ? ` — Bal: ${formatCurrency(cust.outstandingBalance, c)}`
                  : ''}
                {(cust.advanceCredit ?? 0) > 0
                  ? ` — Credit: ${formatCurrency(cust.advanceCredit!, c)}`
                  : ''}
              </option>
            ))}
          </select>
          {selectedCustomer && selectedCustomer.outstandingBalance > 0 && (
            <p className="text-[11px] text-amber-700 tabular-nums">
              Existing Outstanding Balance:{' '}
              <strong>{formatCurrency(selectedCustomer.outstandingBalance, c)}</strong>
            </p>
          )}
          {availableAdvanceCredit > 0 && (
            <div className="p-2.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyCreditChecked}
                    onChange={(e) => setApplyCreditChecked(e.target.checked)}
                    className="rounded border-indigo-300"
                  />
                  Apply Customer Advance Credit
                </label>
                <span className="font-bold tabular-nums">
                  Avail: {formatCurrency(availableAdvanceCredit, c)}
                </span>
              </div>
              {applyCreditChecked && subtotal > 0 && (
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span>Credit applied to this invoice:</span>
                  <input
                    type="number"
                    min={0}
                    max={maxApplicableCredit}
                    step="0.01"
                    value={customCreditInput === '' ? String(maxApplicableCredit) : customCreditInput}
                    onChange={(e) => setCustomCreditInput(e.target.value)}
                    className="w-28 px-2 py-1 text-right bg-white border border-indigo-300 rounded tabular-nums font-semibold"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Cart Lines */}
        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border-y border-slate-200">
          {enrichedCartItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Select drinks on the left to start building an invoice.
            </div>
          ) : (
            enrichedCartItems.map((line) => (
              <div
                key={`${line.itemId}_${line.unitMode}`}
                className="py-3 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900 truncate">
                    {line.name}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {formatCurrency(line.unitPrice, c)} / {line.unitLabel} (
                    {line.totalUnitsDeducted} units)
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateLineQty(
                        line.itemId,
                        line.unitMode,
                        line.quantity - 1
                      )
                    }
                    className="p-1 rounded border border-slate-200 hover:bg-slate-100"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    value={line.quantity}
                    onChange={(e) =>
                      handleUpdateLineQty(
                        line.itemId,
                        line.unitMode,
                        Math.max(1, parseInt(e.target.value, 10) || 1)
                      )
                    }
                    className="w-12 text-center py-1 border border-slate-200 rounded text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateLineQty(
                        line.itemId,
                        line.unitMode,
                        line.quantity + 1
                      )
                    }
                    className="p-1 rounded border border-slate-200 hover:bg-slate-100"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>

                <div className="text-right w-20 shrink-0">
                  <p className="font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(line.lineTotal, c)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleUpdateLineQty(line.itemId, line.unitMode, 0)}
                  className="p-1 text-slate-400 hover:text-red-600"
                  aria-label="Remove item"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Totals & Payment */}
        <div className="space-y-3 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-600">Invoice Subtotal</span>
            <span className="font-semibold tabular-nums">
              {formatCurrency(subtotal, c)}
            </span>
          </div>
          {roundedCreditApplied > 0 && (
            <div className="flex justify-between text-indigo-700">
              <span>Advance Credit Applied</span>
              <span className="font-semibold tabular-nums">
                -{formatCurrency(roundedCreditApplied, c)}
              </span>
            </div>
          )}
          <div className="flex justify-between text-sm font-bold text-slate-900">
            <span>Net Cash/POS Due</span>
            <span className="tabular-nums">{formatCurrency(netDueAfterCredit, c)}</span>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={splitMode}
                onChange={(e) => setSplitMode(e.target.checked)}
                className="rounded border-slate-300"
              />
              Split payment across channels
            </label>
            {splitMode && (
              <button
                type="button"
                onClick={() =>
                  setSplitRows((prev) => [
                    ...prev,
                    { rowId: generateId('sp'), method: 'POS Terminal', amount: '', reference: '' },
                  ])
                }
                className={`text-[11px] font-semibold ${theme.primaryText} hover:underline`}
              >
                + Add Channel
              </button>
            )}
          </div>

          {splitMode ? (
            <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-lg p-3">
              {splitRows.map((row) => (
                <div key={row.rowId} className="grid grid-cols-12 gap-1.5 items-center">
                  <select
                    value={row.method}
                    onChange={(e) =>
                      setSplitRows((prev) =>
                        prev.map((r) =>
                          r.rowId === row.rowId
                            ? { ...r, method: e.target.value as 'Cash' | 'Bank Transfer' | 'POS Terminal' }
                            : r
                        )
                      )
                    }
                    className="col-span-5 px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  >
                    <option value="Cash">Cash</option>
                    <option value="POS Terminal">POS Terminal</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="Amount"
                    value={row.amount}
                    onChange={(e) =>
                      setSplitRows((prev) =>
                        prev.map((r) =>
                          r.rowId === row.rowId ? { ...r, amount: e.target.value } : r
                        )
                      )
                    }
                    className="col-span-4 px-2 py-1.5 text-xs border border-slate-300 rounded bg-white tabular-nums"
                  />
                  <input
                    type="text"
                    placeholder="Ref"
                    value={row.reference}
                    onChange={(e) =>
                      setSplitRows((prev) =>
                        prev.map((r) =>
                          r.rowId === row.rowId ? { ...r, reference: e.target.value } : r
                        )
                      )
                    }
                    className="col-span-2 px-1.5 py-1.5 text-[11px] border border-slate-300 rounded bg-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setSplitRows((prev) =>
                        prev.length > 1 ? prev.filter((r) => r.rowId !== row.rowId) : prev
                      )
                    }
                    className="col-span-1 text-slate-400 hover:text-red-600 flex justify-center"
                    aria-label="Remove split row"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex justify-between text-[11px] pt-1 border-t border-slate-200">
                <span className="text-slate-600">Split Channels Total</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {formatCurrency(splitSum, c)}
                </span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Payment Channel
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="POS Terminal">POS Terminal</option>
                  <option value="Installment Mixed">Installment Mixed</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Cash/POS Received ({c})
                  </label>
                  {netDueAfterCredit > 0 && (
                    <div className="flex gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setAmountPaidInput(String(netDueAfterCredit))}
                        className={`${theme.primaryText} hover:underline`}
                      >
                        Full
                      </button>
                      <button
                        type="button"
                        onClick={() => setAmountPaidInput('0')}
                        className="text-slate-500 hover:underline"
                      >
                        Credit
                      </button>
                    </div>
                  )}
                </div>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={amountPaidInput}
                  onChange={(e) => setAmountPaidInput(e.target.value)}
                  placeholder={netDueAfterCredit > 0 ? String(netDueAfterCredit) : '0.00'}
                  className="w-full px-3 py-2 text-xs tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {excessPaid > 0 && customerId !== 'walk-in' && (
            <label className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 cursor-pointer">
              <input
                type="checkbox"
                checked={saveExcessAsCredit}
                onChange={(e) => setSaveExcessAsCredit(e.target.checked)}
                className="rounded border-amber-400"
              />
              <span>
                Save excess <strong>{formatCurrency(excessPaid, c)}</strong> as Customer Advance Credit for future purchases
              </span>
            </label>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Internal Sale Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional delivery or credit agreement notes..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-600">Total Settled (Credit + Cash)</span>
              <span className="font-semibold text-emerald-700 tabular-nums">
                {formatCurrency(totalSettled, c)}
              </span>
            </div>
            {excessPaid > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">
                  {customerId !== 'walk-in' && saveExcessAsCredit
                    ? 'Added to Customer Credit'
                    : 'Customer Change'}
                </span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formatCurrency(excessPaid, c)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-700 font-semibold">
                Outstanding Invoice Balance
              </span>
              <span
                className={`font-bold tabular-nums ${
                  outstandingDue > 0 ? 'text-red-600' : 'text-slate-900'
                }`}
              >
                {formatCurrency(outstandingDue, c)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCheckout}
            disabled={enrichedCartItems.length === 0}
            className={`w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${theme.primaryBtn}`}
          >
            <CheckCircle2 className="w-4 h-4" />
            Complete Sale & Generate Invoice
          </button>
        </div>
      </div>

      {/* Quick Add Customer Modal */}
      <Modal
        open={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        title="New Customer Account"
        subtitle="Create a customer during POS checkout"
        size="sm"
      >
        <form onSubmit={handleCreateQuickCustomer} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Customer Name *
            </label>
            <input
              type="text"
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
              placeholder="e.g. Victoria Lounge"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Phone Number *
            </label>
            <input
              type="text"
              value={newCustPhone}
              onChange={(e) => setNewCustPhone(e.target.value)}
              placeholder="+234 803 ..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Email</label>
            <input
              type="email"
              value={newCustEmail}
              onChange={(e) => setNewCustEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Address</label>
            <input
              type="text"
              value={newCustAddress}
              onChange={(e) => setNewCustAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCustomerModalOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-2 rounded-lg font-semibold ${theme.primaryBtn}`}
            >
              Save & Select
            </button>
          </div>
        </form>
      </Modal>

      <InvoiceModal
        open={Boolean(completedSale)}
        onClose={() => setCompletedSale(null)}
        sale={completedSale}
        business={db.businessDetails}
        theme={theme}
        isDemoData={db.isDemoData}
      />
    </div>
  );
};
