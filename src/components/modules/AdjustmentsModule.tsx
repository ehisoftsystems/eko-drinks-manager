import React, { useMemo, useState } from 'react';
import { Plus, Search, ArrowUpRight, ArrowDownRight, AlertCircle } from 'lucide-react';
import {
  ActiveSession,
  AdjustmentType,
  AppDatabase,
  InventoryAdjustment,
} from '../../types';
import {
  computeAdjustmentValues,
  getAdjustmentDirection,
  getUnitCostPrice,
  requiresAdjustmentReason,
} from '../../utils/calculations';
import {
  formatCurrency,
  formatDateTime,
  formatShortStockBreakdown,
  formatStockBreakdown,
  generateId,
  pluralizeUnit,
} from '../../utils/formatters';
import { getPermissions } from '../../utils/permissions';
import { ThemeTokens } from '../../utils/theme';
import { Modal } from '../common/Modal';

interface AdjustmentsModuleProps {
  db: AppDatabase;
  session: ActiveSession;
  theme: ThemeTokens;
  onRecordAdjustment: (
    adj: InventoryAdjustment
  ) => { ok: boolean; error?: string };
  notify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

const ADJUSTMENT_TYPES: AdjustmentType[] = [
  'Additional Stock (Purchase / Restock)',
  'Return of Sold Items',
  'Broken / Damaged / Busted Drinks',
  'Personal Consumption',
  'Gifted / Given Out',
  'Other',
];

export const AdjustmentsModule: React.FC<AdjustmentsModuleProps> = ({
  db,
  session,
  theme,
  onRecordAdjustment,
  notify,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [confirmStep, setConfirmStep] = useState(false);

  const [itemId, setItemId] = useState(db.inventory[0]?.id ?? '');
  const [adjustmentType, setAdjustmentType] = useState<AdjustmentType>(
    'Additional Stock (Purchase / Restock)'
  );
  const [customDirection, setCustomDirection] = useState<'in' | 'out'>('out');

  // Unit vs Crate/Pack entry mode
  const [entryMode, setEntryMode] = useState<'single' | 'package'>('package');
  const [quantityUnits, setQuantityUnits] = useState('1');
  const [quantityPackages, setQuantityPackages] = useState('1');
  const [looseUnits, setLooseUnits] = useState('0');
  const [costPricePerUnit, setCostPricePerUnit] = useState('');
  const [costPricePerPackage, setCostPricePerPackage] = useState('');

  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [adjDate, setAdjDate] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [formError, setFormError] = useState('');

  const perms = getPermissions(session.role);
  const c = db.businessDetails.currencySymbol;

  const selectedProduct = useMemo(
    () => db.inventory.find((i) => i.id === itemId),
    [db.inventory, itemId]
  );

  const direction = getAdjustmentDirection(adjustmentType, customDirection);
  const reasonRequired = requiresAdjustmentReason(adjustmentType);

  const computed = useMemo(() => {
    const perPkg = selectedProduct?.unitsPerPackage ?? 1;
    const defaultUnitCost = selectedProduct ? getUnitCostPrice(selectedProduct) : 0;
    const defaultPkgCost = selectedProduct ? selectedProduct.costPricePackage : 0;

    return computeAdjustmentValues({
      entryMode,
      unitsPerPackage: perPkg,
      singleQty: parseInt(quantityUnits, 10) || 0,
      packageQty: parseInt(quantityPackages, 10) || 0,
      looseQty: parseInt(looseUnits, 10) || 0,
      costPerUnitInput:
        costPricePerUnit !== '' ? Number(costPricePerUnit) : defaultUnitCost,
      costPerPackageInput:
        costPricePerPackage !== '' ? Number(costPricePerPackage) : defaultPkgCost,
    });
  }, [
    costPricePerPackage,
    costPricePerUnit,
    entryMode,
    looseUnits,
    quantityPackages,
    quantityUnits,
    selectedProduct,
  ]);

  const openModal = () => {
    if (!perms.canAdjustInventory) {
      notify(
        'error',
        'Permission Denied',
        'Your role is not permitted to record inventory adjustments.'
      );
      return;
    }
    const first = db.inventory[0];
    setItemId(first?.id ?? '');
    setAdjustmentType('Additional Stock (Purchase / Restock)');
    setCustomDirection('out');
    setEntryMode('package');
    setQuantityUnits('1');
    setQuantityPackages('1');
    setLooseUnits('0');
    setCostPricePerUnit(first ? String(getUnitCostPrice(first)) : '0');
    setCostPricePerPackage(first ? String(first.costPricePackage) : '0');
    setReason('');
    setReference('');
    setAdjDate(new Date().toISOString().slice(0, 16));
    setFormError('');
    setConfirmStep(false);
    setModalOpen(true);
  };

  const handleProductChange = (newId: string) => {
    setItemId(newId);
    const prod = db.inventory.find((i) => i.id === newId);
    if (prod) {
      setCostPricePerUnit(String(getUnitCostPrice(prod)));
      setCostPricePerPackage(String(prod.costPricePackage));
    }
  };

  const handleSwitchEntryMode = (nextMode: 'single' | 'package') => {
    setEntryMode(nextMode);
    setFormError('');
    if (selectedProduct) {
      if (nextMode === 'package' && costPricePerPackage === '') {
        setCostPricePerPackage(String(selectedProduct.costPricePackage));
      } else if (nextMode === 'single' && costPricePerUnit === '') {
        setCostPricePerUnit(String(getUnitCostPrice(selectedProduct)));
      }
    }
  };

  const handleValidateBeforeConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!selectedProduct) {
      setFormError('Please select a product.');
      return;
    }
    if (computed.totalUnits <= 0) {
      setFormError(
        entryMode === 'package'
          ? `Enter at least 1 ${selectedProduct.packageUnit} or loose ${selectedProduct.unit}.`
          : `Quantity in individual ${selectedProduct.unit}s must be greater than 0.`
      );
      return;
    }
    if (reasonRequired && !reason.trim()) {
      setFormError(
        `A reason is mandatory for "${adjustmentType}" adjustments.`
      );
      return;
    }
    if (direction === 'out' && computed.totalUnits > selectedProduct.stockQty) {
      setFormError(
        `Cannot remove ${computed.totalUnits} ${selectedProduct.unit}(s): only ${selectedProduct.stockQty} currently in stock.`
      );
      return;
    }
    setConfirmStep(true);
  };

  const handleCommitAdjustment = () => {
    if (!selectedProduct) return;
    const pkgQty = Math.max(0, parseInt(quantityPackages, 10) || 0);
    const looseQty = Math.max(0, parseInt(looseUnits, 10) || 0);

    const adj: InventoryAdjustment = {
      id: generateId('adj'),
      date: adjDate ? new Date(adjDate).toISOString() : new Date().toISOString(),
      adjustmentType,
      itemId: selectedProduct.id,
      itemName: selectedProduct.name,
      quantity: computed.totalUnits,
      costPricePerUnit: computed.costPricePerUnit,
      totalCostValue: computed.totalCostValue,
      direction,
      reason: reason.trim() || adjustmentType,
      reference: reference.trim() || `ADJ-${Date.now().toString().slice(-5)}`,
      recordedBy: session.fullName,
      entryMode,
      packageQty: entryMode === 'package' ? pkgQty : undefined,
      looseQty: entryMode === 'package' ? looseQty : undefined,
      packageUnitLabel:
        entryMode === 'package' ? selectedProduct.packageUnit : undefined,
      costPricePerPackage:
        entryMode === 'package' ? computed.costPricePerPackage : undefined,
    };

    const res = onRecordAdjustment(adj);
    if (!res.ok) {
      setFormError(res.error || 'Adjustment failed.');
      setConfirmStep(false);
      return;
    }
    setModalOpen(false);
  };

  const filteredAdjustments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.inventoryAdjustments.filter((adj) => {
      const matchSearch =
        !q ||
        adj.itemName.toLowerCase().includes(q) ||
        adj.reference.toLowerCase().includes(q) ||
        adj.reason.toLowerCase().includes(q);
      const matchType =
        typeFilter === 'all' || adj.adjustmentType === typeFilter;
      const adjDay = adj.date.slice(0, 10);
      const matchFrom = !dateFrom || adjDay >= dateFrom;
      const matchTo = !dateTo || adjDay <= dateTo;
      return matchSearch && matchType && matchFrom && matchTo;
    });
  }, [dateFrom, dateTo, db.inventoryAdjustments, search, typeFilter]);

  const pkgLabel = selectedProduct?.packageUnit || 'Crate / Pack';
  const unitLabel = selectedProduct?.unit || 'Unit';

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product, ref, or reason..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Adjustment Types</option>
            {ADJUSTMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
            aria-label="Date from"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
            aria-label="Date to"
          />
        </div>

        {perms.canAdjustInventory && (
          <button
            type="button"
            onClick={openModal}
            disabled={db.inventory.length === 0}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${theme.primaryBtn}`}
          >
            <Plus className="w-4 h-4" />
            Record Stock Adjustment
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredAdjustments.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">
            No inventory adjustments match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left py-3 px-4 font-semibold">Date</th>
                  <th className="text-left py-3 px-4 font-semibold">Product</th>
                  <th className="text-left py-3 px-4 font-semibold">Adjustment Type</th>
                  <th className="text-right py-3 px-4 font-semibold">Units</th>
                  <th className="text-right py-3 px-4 font-semibold">Financial Impact</th>
                  <th className="text-left py-3 px-4 font-semibold">Reason & Ref</th>
                  <th className="text-left py-3 px-4 font-semibold">Staff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAdjustments.map((adj) => (
                  <tr key={adj.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 tabular-nums text-slate-600 whitespace-nowrap">
                      {formatDateTime(adj.date)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {adj.itemName}
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          adj.direction === 'in'
                            ? 'text-emerald-700'
                            : 'text-red-600'
                        }`}
                      >
                        {adj.direction === 'in' ? (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDownRight className="w-3.5 h-3.5" />
                        )}
                        {adj.adjustmentType}
                      </span>
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-semibold tabular-nums ${
                        adj.direction === 'in' ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      <p>
                        {adj.direction === 'in' ? '+' : '-'}
                        {adj.quantity} units
                      </p>
                      {adj.entryMode === 'package' &&
                        adj.packageUnitLabel &&
                        ((adj.packageQty || 0) > 0 || (adj.looseQty || 0) > 0) && (
                          <p className="text-[11px] font-normal text-slate-500">
                            {adj.packageQty || 0}{' '}
                            {pluralizeUnit(adj.packageUnitLabel, adj.packageQty || 0)}
                            {(adj.looseQty || 0) > 0 ? ` + ${adj.looseQty} loose` : ''}
                          </p>
                        )}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-slate-900">
                      <p className="font-semibold">
                        {formatCurrency(adj.totalCostValue, c)}
                      </p>
                      {adj.entryMode === 'package' &&
                      adj.packageUnitLabel &&
                      adj.costPricePerPackage !== undefined ? (
                        <p className="text-[11px] text-slate-500">
                          {formatCurrency(adj.costPricePerPackage, c)}/{adj.packageUnitLabel}
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-500">
                          {formatCurrency(adj.costPricePerUnit, c)}/unit
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <p>{adj.reason}</p>
                      <p className="text-[11px] font-mono text-slate-400">
                        Ref: {adj.reference}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{adj.recordedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Inventory Adjustment"
        subtitle="Enter in Crate/Pack or Individual Units with cost valuation & audit logging"
        size="md"
      >
        {formError && (
          <div className="mb-3 flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        {!confirmStep ? (
          <form onSubmit={handleValidateBeforeConfirm} className="space-y-3.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Product *
              </label>
              <select
                value={itemId}
                onChange={(e) => handleProductChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {db.inventory.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.size}) — Current: {item.stockQty} {item.unit}s
                  </option>
                ))}
              </select>
              {selectedProduct && (
                <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  Current Stock:{' '}
                  {formatShortStockBreakdown(selectedProduct)} ({selectedProduct.stockQty}{' '}
                  {selectedProduct.unit}s) · {selectedProduct.unitsPerPackage}{' '}
                  {selectedProduct.unit}s per {selectedProduct.packageUnit}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Adjustment Type *
                </label>
                <select
                  value={adjustmentType}
                  onChange={(e) =>
                    setAdjustmentType(e.target.value as AdjustmentType)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {ADJUSTMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Stock Direction
                </label>
                {adjustmentType === 'Other' ? (
                  <select
                    value={customDirection}
                    onChange={(e) =>
                      setCustomDirection(e.target.value as 'in' | 'out')
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="in">Stock In (+)</option>
                    <option value="out">Stock Out (-)</option>
                  </select>
                ) : (
                  <div className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 font-medium text-slate-700">
                    {direction === 'in' ? 'Stock In (+)' : 'Stock Out (-)'}
                  </div>
                )}
              </div>
            </div>

            {/* Unit Entry Mode Selector: Crate/Pack vs Single Unit */}
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">
                  Adjustment Unit Option
                </span>
                <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  <button
                    type="button"
                    onClick={() => handleSwitchEntryMode('package')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      entryMode === 'package'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {pkgLabel} ({selectedProduct?.unitsPerPackage ?? 1}{' '}
                    {pluralizeUnit(unitLabel, selectedProduct?.unitsPerPackage ?? 1)})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchEntryMode('single')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      entryMode === 'single'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Single {unitLabel}
                  </button>
                </div>
              </div>

              {entryMode === 'package' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Number of {pluralizeUnit(pkgLabel, 2)} *
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={quantityPackages}
                      onChange={(e) => setQuantityPackages(e.target.value)}
                      className="w-full px-3 py-2 text-sm tabular-nums bg-white border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      + Loose {pluralizeUnit(unitLabel, 2)}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={looseUnits}
                      onChange={(e) => setLooseUnits(e.target.value)}
                      className="w-full px-3 py-2 text-sm tabular-nums bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Cost per {pkgLabel} ({c}) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={costPricePerPackage}
                      onChange={(e) => setCostPricePerPackage(e.target.value)}
                      className="w-full px-3 py-2 text-sm tabular-nums bg-white border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Quantity (Individual {pluralizeUnit(unitLabel, 2)}) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={quantityUnits}
                      onChange={(e) => setQuantityUnits(e.target.value)}
                      className="w-full px-3 py-2 text-sm tabular-nums bg-white border border-slate-300 rounded-lg"
                      required
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Cost Price / {unitLabel} ({c}) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={costPricePerUnit}
                      onChange={(e) => setCostPricePerUnit(e.target.value)}
                      className="w-full px-3 py-2 text-sm tabular-nums bg-white border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                </div>
              )}

              {selectedProduct && (
                <p className="text-[11px] text-slate-600 tabular-nums pt-1 border-t border-slate-200">
                  Converted Stock Movement:{' '}
                  <strong>
                    {formatStockBreakdown(
                      computed.totalUnits,
                      selectedProduct.unitsPerPackage,
                      selectedProduct.packageUnit,
                      selectedProduct.unit
                    )}
                  </strong>{' '}
                  · Derived Unit Cost:{' '}
                  <strong>{formatCurrency(computed.costPricePerUnit, c)}</strong>/{unitLabel}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={adjDate}
                  onChange={(e) => setAdjDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Waybill / Reference #
                </label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="e.g. NB-WB-104"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Reason {reasonRequired ? '*' : '(Optional)'}
              </label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  reasonRequired
                    ? 'Mandatory explanation for damages, consumption, gifts, or other adjustments...'
                    : 'Delivery or return details...'
                }
                required={reasonRequired}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span className="text-slate-600">Preview Financial Cost Impact</span>
              <span className="text-sm font-bold text-slate-900 tabular-nums">
                {direction === 'in' ? '+' : '-'}
                {formatCurrency(computed.totalCostValue, c)}
              </span>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-4 py-2 rounded-lg font-semibold ${theme.primaryBtn}`}
              >
                Preview & Confirm
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <p className="font-semibold text-slate-900 text-sm">
                Confirm Stock Adjustment Impact
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <span className="text-slate-500">Product:</span>{' '}
                  <strong>{selectedProduct?.name}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Type:</span>{' '}
                  <strong>{adjustmentType}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Adjustment Quantity:</span>{' '}
                  <strong className="tabular-nums">
                    {direction === 'in' ? '+' : '-'}
                    {computed.totalUnits} {pluralizeUnit(unitLabel, computed.totalUnits)}
                    {entryMode === 'package'
                      ? ` (${Number(quantityPackages) || 0} ${pluralizeUnit(
                          pkgLabel,
                          Number(quantityPackages) || 0
                        )}${
                          Number(looseUnits) > 0 ? ` + ${looseUnits} loose` : ''
                        })`
                      : ''}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Cost Basis:</span>{' '}
                  <strong className="tabular-nums">
                    {entryMode === 'package'
                      ? `${formatCurrency(computed.costPricePerPackage, c)}/${pkgLabel}`
                      : `${formatCurrency(computed.costPricePerUnit, c)}/${unitLabel}`}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Current Stock:</span>{' '}
                  <strong className="tabular-nums">
                    {selectedProduct?.stockQty} {selectedProduct?.unit}s
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">New Stock After:</span>{' '}
                  <strong className="tabular-nums">
                    {selectedProduct
                      ? direction === 'in'
                        ? selectedProduct.stockQty + computed.totalUnits
                        : selectedProduct.stockQty - computed.totalUnits
                      : 0}{' '}
                    {selectedProduct?.unit}s
                  </strong>
                </div>
                <div className="col-span-2 pt-1 border-t border-slate-200">
                  <span className="text-slate-500">Total Cost Value Impact:</span>{' '}
                  <strong className="text-sm tabular-nums">
                    {formatCurrency(computed.totalCostValue, c)}
                  </strong>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmStep(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700"
              >
                Back to Edit
              </button>
              <button
                type="button"
                onClick={handleCommitAdjustment}
                className={`px-4 py-2 rounded-lg font-semibold ${theme.primaryBtn}`}
              >
                Commit Adjustment
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
