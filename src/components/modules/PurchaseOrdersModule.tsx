import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Truck,
  Trash2,
  Eye,
  CreditCard,
  AlertCircle,
} from 'lucide-react';
import {
  ActiveSession,
  AppDatabase,
  PurchaseOrder,
  PurchaseOrderItem,
} from '../../types';
import {
  computePurchaseOrderStatus,
  getPurchaseOrderBalance,
  getUnitCostPrice,
} from '../../utils/calculations';
import {
  formatCurrency,
  formatDateTime,
  generateId,
  pluralizeUnit,
} from '../../utils/formatters';
import { getPermissions } from '../../utils/permissions';
import { ThemeTokens } from '../../utils/theme';
import { Modal } from '../common/Modal';

interface PurchaseOrdersModuleProps {
  db: AppDatabase;
  session: ActiveSession;
  theme: ThemeTokens;
  onCreatePurchaseOrder: (
    po: PurchaseOrder
  ) => { ok: boolean; error?: string };
  onRecordSupplierPayment: (params: {
    poId: string;
    amount: number;
    paymentMethod: 'Cash' | 'Bank Transfer' | 'POS Terminal';
    reference: string;
    notes: string;
  }) => { ok: boolean; error?: string };
  notify: (
    type: 'success' | 'error' | 'info',
    title: string,
    description?: string
  ) => void;
}

interface DraftPoRow {
  rowId: string;
  itemId: string;
  unitMode: 'package' | 'single';
  quantity: number;
  costInput: number;
}

export const PurchaseOrdersModule: React.FC<PurchaseOrdersModuleProps> = ({
  db,
  session,
  theme,
  onCreatePurchaseOrder,
  onRecordSupplierPayment,
  notify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Paid' | 'Partial' | 'Unpaid'>('all');
  const [supplierFilter, setSupplierFilter] = useState('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [supplierId, setSupplierId] = useState(db.suppliers[0]?.id ?? '');
  const [waybillNumber, setWaybillNumber] = useState('');
  const [poDate, setPoDate] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [rows, setRows] = useState<DraftPoRow[]>([]);
  const [initialPaid, setInitialPaid] = useState('0');
  const [initialMethod, setInitialMethod] = useState<
    'Cash' | 'Bank Transfer' | 'POS Terminal'
  >('Bank Transfer');
  const [initialRef, setInitialRef] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [updateProductCost, setUpdateProductCost] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewingPo, setViewingPo] = useState<PurchaseOrder | null>(null);
  const [payingPo, setPayingPo] = useState<PurchaseOrder | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<
    'Cash' | 'Bank Transfer' | 'POS Terminal'
  >('Bank Transfer');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payError, setPayError] = useState('');

  const perms = getPermissions(session.role);
  const c = db.businessDetails.currencySymbol;
  const purchaseOrders = db.purchaseOrders ?? [];

  const filteredPOs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...purchaseOrders]
      .filter((po) => {
        if (statusFilter !== 'all' && po.paymentStatus !== statusFilter) {
          return false;
        }
        if (supplierFilter !== 'all' && po.supplierId !== supplierFilter) {
          return false;
        }
        if (!q) return true;
        return (
          po.poNumber.toLowerCase().includes(q) ||
          po.supplierName.toLowerCase().includes(q) ||
          po.waybillNumber.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [purchaseOrders, search, statusFilter, supplierFilter]);

  const kpis = useMemo(() => {
    const totalBilled = purchaseOrders.reduce((s, po) => s + po.totalAmount, 0);
    const totalPaid = purchaseOrders.reduce((s, po) => s + po.amountPaid, 0);
    const totalPayable = purchaseOrders.reduce(
      (s, po) => s + getPurchaseOrderBalance(po),
      0
    );
    return {
      count: purchaseOrders.length,
      totalBilled,
      totalPaid,
      totalPayable,
    };
  }, [purchaseOrders]);

  const buildDefaultRow = (): DraftPoRow => {
    const first = db.inventory[0];
    return {
      rowId: generateId('porow'),
      itemId: first?.id ?? '',
      unitMode: 'package',
      quantity: 1,
      costInput: first?.costPricePackage ?? 0,
    };
  };

  const openCreateModal = () => {
    if (!perms.canManagePurchases) {
      notify(
        'error',
        'Permission denied',
        'Only Admin or Manager can record supplier restock invoices.'
      );
      return;
    }
    if (db.suppliers.length === 0 || db.inventory.length === 0) {
      notify(
        'error',
        'Missing prerequisites',
        'Add at least one Supplier and one Product before recording a Purchase Order.'
      );
      return;
    }
    setSupplierId(db.suppliers[0].id);
    setWaybillNumber('');
    setPoDate(new Date().toISOString().slice(0, 16));
    setRows([buildDefaultRow()]);
    setInitialPaid('0');
    setInitialMethod('Bank Transfer');
    setInitialRef('');
    setPoNotes('');
    setUpdateProductCost(false);
    setFormError('');
    setCreateOpen(true);
  };

  const computedItems: PurchaseOrderItem[] = useMemo(() => {
    return rows
      .map((r) => {
        const prod = db.inventory.find((i) => i.id === r.itemId);
        if (!prod) return null;
        const perPkg = Math.max(1, prod.unitsPerPackage);
        const qty = Math.max(0, Math.floor(r.quantity || 0));
        const cost = Math.max(0, Number(r.costInput) || 0);
        const totalUnitsAdded = r.unitMode === 'package' ? qty * perPkg : qty;
        const costPerPackage =
          r.unitMode === 'package' ? cost : Math.round(cost * perPkg * 100) / 100;
        const costPerUnit =
          r.unitMode === 'package'
            ? Math.round((cost / perPkg) * 100) / 100
            : cost;
        const lineTotal = Math.round(qty * cost * 100) / 100;

        return {
          itemId: prod.id,
          name: prod.name,
          sku: prod.sku,
          unitMode: r.unitMode,
          unitLabel: r.unitMode === 'package' ? prod.packageUnit : prod.unit,
          quantity: qty,
          unitsPerPackage: perPkg,
          totalUnitsAdded,
          costPerPackage,
          costPerUnit,
          lineTotal,
        };
      })
      .filter((x): x is PurchaseOrderItem => x !== null);
  }, [rows, db.inventory]);

  const draftTotal = useMemo(
    () =>
      Math.round(
        computedItems.reduce((sum, item) => sum + item.lineTotal, 0) * 100
      ) / 100,
    [computedItems]
  );

  const handleRowChange = (
    rowId: string,
    patch: Partial<DraftPoRow>
  ) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId) return row;
        const next = { ...row, ...patch };
        if (patch.itemId !== undefined || patch.unitMode !== undefined) {
          const prod = db.inventory.find((i) => i.id === next.itemId);
          if (prod) {
            next.costInput =
              next.unitMode === 'package'
                ? prod.costPricePackage
                : getUnitCostPrice(prod);
          }
        }
        return next;
      })
    );
    setFormError('');
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const supplier = db.suppliers.find((s) => s.id === supplierId);
    if (!supplier) {
      setFormError('Select a valid supplier.');
      return;
    }
    if (computedItems.length === 0 || computedItems.some((i) => i.quantity <= 0)) {
      setFormError('Add at least one product line with quantity greater than 0.');
      return;
    }
    if (draftTotal <= 0) {
      setFormError('Purchase order total must be greater than 0.');
      return;
    }

    const paidNum = Math.max(0, Math.round((Number(initialPaid) || 0) * 100) / 100);
    if (paidNum > draftTotal) {
      setFormError(
        `Initial payment (${formatCurrency(paidNum, c)}) cannot exceed PO total (${formatCurrency(draftTotal, c)}).`
      );
      return;
    }

    const isoDate = poDate ? new Date(poDate).toISOString() : new Date().toISOString();
    const seq = String(purchaseOrders.length + 1).padStart(4, '0');
    const poNumber = `PO-${isoDate.slice(0, 10).replace(/-/g, '')}-${seq}`;
    const paymentStatus = computePurchaseOrderStatus(draftTotal, paidNum);

    const newPo: PurchaseOrder = {
      id: generateId('po'),
      poNumber,
      date: isoDate,
      supplierId: supplier.id,
      supplierName: supplier.name,
      waybillNumber: waybillNumber.trim(),
      items: computedItems,
      totalAmount: draftTotal,
      amountPaid: paidNum,
      paymentStatus,
      payments:
        paidNum > 0
          ? [
              {
                id: generateId('spay'),
                date: isoDate,
                amount: paidNum,
                paymentMethod: initialMethod,
                reference: initialRef.trim(),
                notes: 'Initial deposit on restock invoice',
                recordedBy: session.fullName,
              },
            ]
          : [],
      updateProductCost: perms.canEditProductPrices ? updateProductCost : false,
      recordedBy: session.fullName,
      notes: poNotes.trim(),
    };

    const res = onCreatePurchaseOrder(newPo);
    if (!res.ok) {
      setFormError(res.error || 'Could not save Purchase Order.');
      return;
    }

    setCreateOpen(false);
  };

  const openPayModal = (po: PurchaseOrder) => {
    const balance = getPurchaseOrderBalance(po);
    if (balance <= 0) return;
    setPayingPo(po);
    setPayAmount(String(balance));
    setPayMethod('Bank Transfer');
    setPayRef('');
    setPayNotes('');
    setPayError('');
  };

  const handlePaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingPo) return;
    const balance = getPurchaseOrderBalance(payingPo);
    const amt = Math.round((Number(payAmount) || 0) * 100) / 100;
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError('Enter a payment amount greater than 0.');
      return;
    }
    if (amt > balance) {
      setPayError(
        `Payment exceeds remaining supplier balance of ${formatCurrency(balance, c)}.`
      );
      return;
    }

    const res = onRecordSupplierPayment({
      poId: payingPo.id,
      amount: amt,
      paymentMethod: payMethod,
      reference: payRef.trim(),
      notes: payNotes.trim(),
    });
    if (!res.ok) {
      setPayError(res.error || 'Payment failed.');
      return;
    }

    setPayingPo(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Supplier Purchases & Payables
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Receive restock invoices from suppliers, increment unit inventory automatically, and settle credit payables.
          </p>
        </div>
        {perms.canManagePurchases && (
          <button
            type="button"
            onClick={openCreateModal}
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
          >
            <Plus className="w-4 h-4" />
            Record Restock PO
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            Purchase Orders
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {kpis.count}
          </p>
          <p className="text-xs text-slate-500 mt-1">Total restock invoices</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            Total Stock Billed
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {formatCurrency(kpis.totalBilled, c)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Cumulative supplier value</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            Paid to Suppliers
          </p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {formatCurrency(kpis.totalPaid, c)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Settled invoices & deposits</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            Outstanding Payables
          </p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {formatCurrency(kpis.totalPayable, c)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Owed to distributors</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search PO #, waybill, supplier..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <select
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Suppliers</option>
            {db.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as 'all' | 'Paid' | 'Partial' | 'Unpaid'
              )
            }
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Payment Statuses</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Partial">Partial</option>
            <option value="Paid">Paid</option>
          </select>
        </div>
      </div>

      {/* PO History Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {filteredPOs.length === 0 ? (
          <div className="p-10 text-center">
            <Truck className="w-9 h-9 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">
              No supplier purchase orders recorded yet
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Use "Record Restock PO" when a supplier truck delivers stock on cash or credit terms.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-4">PO Number & Date</th>
                  <th className="py-3 px-4">Supplier & Waybill</th>
                  <th className="py-3 px-4 text-right">Items</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Paid</th>
                  <th className="py-3 px-4 text-right">Balance Owed</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredPOs.map((po) => {
                  const balance = getPurchaseOrderBalance(po);
                  return (
                    <tr key={po.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-slate-900">{po.poNumber}</p>
                        <p className="text-xs text-slate-500">
                          {formatDateTime(po.date)}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">
                          {po.supplierName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {po.waybillNumber
                            ? `Waybill: ${po.waybillNumber}`
                            : 'No waybill ref'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                        {po.items.length} line(s)
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatCurrency(po.totalAmount, c)}
                      </td>
                      <td className="py-3 px-4 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                        {formatCurrency(po.amountPaid, c)}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-amber-700 tabular-nums whitespace-nowrap">
                        {formatCurrency(balance, c)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            po.paymentStatus === 'Paid'
                              ? 'text-emerald-700'
                              : po.paymentStatus === 'Partial'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {po.paymentStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingPo(po)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View
                          </button>
                          {perms.canManagePurchases && balance > 0 && (
                            <button
                              type="button"
                              onClick={() => openPayModal(po)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg ${theme.primaryBtn}`}
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              Pay
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Purchase Order Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Record Supplier Restock Invoice (Purchase Order)"
        subtitle="Adds delivered units directly to inventory and tracks any remaining balance owed to the supplier."
        size="xl"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Supplier
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {db.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Waybill / Supplier Invoice #
              </label>
              <input
                type="text"
                value={waybillNumber}
                onChange={(e) => setWaybillNumber(e.target.value)}
                placeholder="e.g. NB-WB-9920"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Delivery Date & Time
              </label>
              <input
                type="datetime-local"
                value={poDate}
                onChange={(e) => setPoDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                Delivered Items
              </span>
              <button
                type="button"
                onClick={() => setRows((prev) => [...prev, buildDefaultRow()])}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Line
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {rows.map((row) => {
                const prod = db.inventory.find((i) => i.id === row.itemId);
                const perPkg = Math.max(1, prod?.unitsPerPackage ?? 1);
                const unitsAdded =
                  row.unitMode === 'package'
                    ? (row.quantity || 0) * perPkg
                    : row.quantity || 0;
                const lineTotal = (row.quantity || 0) * (row.costInput || 0);

                return (
                  <div
                    key={row.rowId}
                    className="p-3 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end"
                  >
                    <div className="md:col-span-4">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Product
                      </label>
                      <select
                        value={row.itemId}
                        onChange={(e) =>
                          handleRowChange(row.rowId, { itemId: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {db.inventory.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} ({i.size})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Unit Mode
                      </label>
                      <select
                        value={row.unitMode}
                        onChange={(e) =>
                          handleRowChange(row.rowId, {
                            unitMode: e.target.value as 'package' | 'single',
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="package">
                          {prod?.packageUnit ?? 'Package'} ({perPkg})
                        </option>
                        <option value="single">{prod?.unit ?? 'Unit'}</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Qty (+{unitsAdded} {pluralizeUnit(prod?.unit ?? 'unit', unitsAdded)})
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={row.quantity}
                        onChange={(e) =>
                          handleRowChange(row.rowId, {
                            quantity: Math.max(0, parseInt(e.target.value, 10) || 0),
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Cost / {row.unitMode === 'package' ? prod?.packageUnit ?? 'Pkg' : prod?.unit ?? 'Unit'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.costInput}
                        onChange={(e) =>
                          handleRowChange(row.rowId, {
                            costInput: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                      />
                    </div>

                    <div className="md:col-span-2 flex items-center justify-between gap-2">
                      <div className="text-right flex-1">
                        <p className="text-[11px] text-slate-500">Line Total</p>
                        <p className="text-sm font-semibold text-slate-900 tabular-nums">
                          {formatCurrency(lineTotal, c)}
                        </p>
                      </div>
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setRows((prev) =>
                              prev.filter((r) => r.rowId !== row.rowId)
                            )
                          }
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                          aria-label="Remove line"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Payment Terms & Admin Cost Update */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Initial Amount Paid ({c})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={initialPaid}
                onChange={(e) => {
                  setInitialPaid(e.target.value);
                  setFormError('');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Channel
              </label>
              <select
                value={initialMethod}
                onChange={(e) =>
                  setInitialMethod(
                    e.target.value as 'Cash' | 'Bank Transfer' | 'POS Terminal'
                  )
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
                <option value="POS Terminal">POS Terminal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Reference
              </label>
              <input
                type="text"
                value={initialRef}
                onChange={(e) => setInitialRef(e.target.value)}
                placeholder="Transfer ref / voucher"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-start gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={updateProductCost}
                disabled={!perms.canEditProductPrices}
                onChange={(e) => setUpdateProductCost(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                Update default product cost price in Inventory{' '}
                {!perms.canEditProductPrices && (
                  <span className="text-slate-400">(Admin only)</span>
                )}
              </span>
            </label>

            <div className="text-right">
              <p className="text-xs text-slate-500">
                Total Bill: <strong className="text-slate-900 tabular-nums">{formatCurrency(draftTotal, c)}</strong> ·
                Payable Balance:{' '}
                <strong className="text-amber-700 tabular-nums">
                  {formatCurrency(Math.max(0, draftTotal - (Number(initialPaid) || 0)), c)}
                </strong>
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Notes (Optional)
            </label>
            <input
              type="text"
              value={poNotes}
              onChange={(e) => setPoNotes(e.target.value)}
              placeholder="Delivery terms or damaged-crate notes..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          {formError && (
            <div className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-2 text-sm font-semibold rounded-lg ${theme.primaryBtn}`}
            >
              Confirm Delivery & Restock
            </button>
          </div>
        </form>
      </Modal>

      {/* View PO Modal */}
      {(() => {
        const activeViewingPo = viewingPo
          ? purchaseOrders.find((p) => p.id === viewingPo.id) ?? viewingPo
          : null;
        return (
          <Modal
            open={Boolean(activeViewingPo)}
            onClose={() => setViewingPo(null)}
            title={activeViewingPo ? `Purchase Order ${activeViewingPo.poNumber}` : ''}
            subtitle={
              activeViewingPo
                ? `${activeViewingPo.supplierName} · ${formatDateTime(activeViewingPo.date)}`
                : undefined
            }
            size="lg"
          >
            {activeViewingPo && (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs">
                  <div>
                    <p className="text-slate-500">Total Billed</p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {formatCurrency(activeViewingPo.totalAmount, c)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Paid So Far</p>
                    <p className="text-sm font-bold text-emerald-700 tabular-nums">
                      {formatCurrency(activeViewingPo.amountPaid, c)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Balance Owed</p>
                    <p className="text-sm font-bold text-amber-700 tabular-nums">
                      {formatCurrency(getPurchaseOrderBalance(activeViewingPo), c)}
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 uppercase">
                        <th className="py-2">Product</th>
                        <th className="py-2 text-right">Qty</th>
                        <th className="py-2 text-right">Units Added</th>
                        <th className="py-2 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeViewingPo.items.map((item, idx) => (
                        <tr key={`${item.itemId}_${idx}`}>
                          <td className="py-2 font-medium text-slate-900">
                            {item.name}
                          </td>
                          <td className="py-2 text-right">
                            {item.quantity} {item.unitLabel}
                          </td>
                          <td className="py-2 text-right tabular-nums">
                            +{item.totalUnitsAdded}
                          </td>
                          <td className="py-2 text-right font-semibold tabular-nums">
                            {formatCurrency(item.lineTotal, c)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {activeViewingPo.payments.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-700 uppercase mb-2">
                      Supplier Payment History
                    </h4>
                    <div className="space-y-1.5">
                      {activeViewingPo.payments.map((pay) => (
                        <div
                          key={pay.id}
                          className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-lg border border-slate-200"
                        >
                          <div>
                            <span className="font-medium text-slate-900">
                              {pay.paymentMethod}
                            </span>
                            {pay.reference && (
                              <span className="text-slate-500"> · {pay.reference}</span>
                            )}
                            <p className="text-[11px] text-slate-500">
                              {formatDateTime(pay.date)} by {pay.recordedBy}
                            </p>
                          </div>
                          <span className="font-semibold text-emerald-700 tabular-nums">
                            {formatCurrency(pay.amount, c)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </Modal>
        );
      })()}

      {/* Supplier Payment Modal */}
      <Modal
        open={Boolean(payingPo)}
        onClose={() => setPayingPo(null)}
        title="Record Supplier Payment"
        subtitle={
          payingPo
            ? `${payingPo.poNumber} · ${payingPo.supplierName}`
            : undefined
        }
        size="sm"
      >
        {payingPo && (
          <form onSubmit={handlePaySubmit} className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900">
              Remaining balance owed:{' '}
              <strong className="tabular-nums">
                {formatCurrency(getPurchaseOrderBalance(payingPo), c)}
              </strong>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Amount ({c})
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                max={getPurchaseOrderBalance(payingPo)}
                value={payAmount}
                onChange={(e) => {
                  setPayAmount(e.target.value);
                  setPayError('');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Channel
              </label>
              <select
                value={payMethod}
                onChange={(e) =>
                  setPayMethod(
                    e.target.value as 'Cash' | 'Bank Transfer' | 'POS Terminal'
                  )
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
                <option value="POS Terminal">POS Terminal</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Transfer / Voucher Reference
              </label>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="e.g. GTB-TRF-4402"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Notes (Optional)
              </label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {payError && (
              <div className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{payError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayingPo(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-4 py-2 text-sm font-semibold rounded-lg ${theme.primaryBtn}`}
              >
                Record Payment
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
