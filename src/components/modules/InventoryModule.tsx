import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  Eye,
  AlertTriangle,
  Package,
  Lock,
} from 'lucide-react';
import { ActiveSession, AppDatabase, DrinkItem } from '../../types';
import {
  calculateStockFromPackagesAndLoose,
  getUnitCostPrice,
} from '../../utils/calculations';
import {
  formatCurrency,
  formatStockBreakdown,
  generateId,
} from '../../utils/formatters';
import { getPermissions } from '../../utils/permissions';
import { ThemeTokens } from '../../utils/theme';
import { Modal } from '../common/Modal';

interface InventoryModuleProps {
  db: AppDatabase;
  session: ActiveSession;
  theme: ThemeTokens;
  onAddProduct: (
    item: Omit<DrinkItem, 'id'>,
    openingPackages: number,
    openingLoose: number
  ) => void;
  onUpdateProduct: (item: DrinkItem) => void;
  onDeleteProduct: (itemId: string) => void;
  notify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

type StockFilter = 'all' | 'healthy' | 'low' | 'out';

export const InventoryModule: React.FC<InventoryModuleProps> = ({
  db,
  session,
  theme,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  notify,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DrinkItem | null>(null);
  const [viewingItem, setViewingItem] = useState<DrinkItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<DrinkItem | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState(db.categories[0] ?? 'Lager Beer');
  const [size, setSize] = useState('60cl');
  const [unit, setUnit] = useState(db.singleUnits[0] ?? 'Bottle');
  const [packageUnit, setPackageUnit] = useState(db.packageUnits[0] ?? 'Crate');
  const [unitsPerPackage, setUnitsPerPackage] = useState('12');
  const [costPricePackage, setCostPricePackage] = useState('');
  const [sellingPricePackage, setSellingPricePackage] = useState('');
  const [sellingPriceSingle, setSellingPriceSingle] = useState('');
  const [openingPackages, setOpeningPackages] = useState('0');
  const [openingLoose, setOpeningLoose] = useState('0');
  const [minAlertQty, setMinAlertQty] = useState('24');
  const [supplierId, setSupplierId] = useState(db.suppliers[0]?.id ?? '');
  const [description, setDescription] = useState('');

  const perms = getPermissions(session.role);
  const c = db.businessDetails.currencySymbol;

  const supplierMap = useMemo(
    () => new Map(db.suppliers.map((s) => [s.id, s])),
    [db.suppliers]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.inventory.filter((item) => {
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      const matchesCategory =
        categoryFilter === 'all' || item.category === categoryFilter;

      let matchesStock = true;
      if (stockFilter === 'out') matchesStock = item.stockQty <= 0;
      else if (stockFilter === 'low')
        matchesStock = item.stockQty > 0 && item.stockQty <= item.minAlertQty;
      else if (stockFilter === 'healthy')
        matchesStock = item.stockQty > item.minAlertQty;

      return matchesSearch && matchesCategory && matchesStock;
    });
  }, [categoryFilter, db.inventory, search, stockFilter]);

  const openAddModal = () => {
    if (!perms.canAddEditProducts) {
      notify('error', 'Permission Denied', 'Only Admin or Manager can add products.');
      return;
    }
    setEditingItem(null);
    setName('');
    setSku(`DRK-${Math.floor(1000 + Math.random() * 9000)}`);
    setCategory(db.categories[0] ?? 'Lager Beer');
    setSize('60cl');
    setUnit(db.singleUnits[0] ?? 'Bottle');
    setPackageUnit(db.packageUnits[0] ?? 'Crate');
    setUnitsPerPackage('12');
    setCostPricePackage('');
    setSellingPricePackage('');
    setSellingPriceSingle('');
    setOpeningPackages('0');
    setOpeningLoose('0');
    setMinAlertQty('24');
    setSupplierId(db.suppliers[0]?.id ?? '');
    setDescription('');
    setFormModalOpen(true);
  };

  const openEditModal = (item: DrinkItem) => {
    if (!perms.canAddEditProducts) {
      notify('error', 'Permission Denied', 'Cashiers cannot edit product details.');
      return;
    }
    setEditingItem(item);
    setName(item.name);
    setSku(item.sku);
    setCategory(item.category);
    setSize(item.size);
    setUnit(item.unit);
    setPackageUnit(item.packageUnit);
    setUnitsPerPackage(String(item.unitsPerPackage));
    setCostPricePackage(String(item.costPricePackage));
    setSellingPricePackage(String(item.sellingPricePackage));
    setSellingPriceSingle(String(item.sellingPriceSingle));
    setMinAlertQty(String(item.minAlertQty));
    setSupplierId(item.supplierId);
    setDescription(item.description);
    setFormModalOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const perPkg = Math.max(1, parseInt(unitsPerPackage, 10) || 1);
    const costPkg = Math.max(0, parseFloat(costPricePackage) || 0);
    const sellPkg = Math.max(0, parseFloat(sellingPricePackage) || 0);
    const sellSingle = Math.max(0, parseFloat(sellingPriceSingle) || 0);
    const alertQty = Math.max(0, parseInt(minAlertQty, 10) || 0);

    if (!name.trim() || !sku.trim()) {
      notify('error', 'Missing Information', 'Product name and SKU are required.');
      return;
    }

    const duplicateSku = db.inventory.some(
      (p) =>
        p.sku.toLowerCase() === sku.trim().toLowerCase() &&
        p.id !== editingItem?.id
    );
    if (duplicateSku) {
      notify('error', 'Duplicate SKU', `SKU "${sku.trim()}" already exists.`);
      return;
    }

    if (editingItem) {
      const updated: DrinkItem = {
        ...editingItem,
        name: name.trim(),
        sku: sku.trim().toUpperCase(),
        category,
        size: size.trim(),
        unit,
        packageUnit,
        unitsPerPackage: perPkg,
        // Respect price-editing permission for existing products
        costPricePackage: perms.canEditProductPrices
          ? costPkg
          : editingItem.costPricePackage,
        sellingPricePackage: perms.canEditProductPrices
          ? sellPkg
          : editingItem.sellingPricePackage,
        sellingPriceSingle: perms.canEditProductPrices
          ? sellSingle
          : editingItem.sellingPriceSingle,
        // Stock qty is NEVER altered directly via ordinary product editing
        stockQty: editingItem.stockQty,
        minAlertQty: alertQty,
        supplierId,
        description: description.trim(),
      };
      onUpdateProduct(updated);
      setFormModalOpen(false);
    } else {
      const pkgs = Math.max(0, parseInt(openingPackages, 10) || 0);
      const loose = Math.max(0, parseInt(openingLoose, 10) || 0);
      const initialStockUnits = calculateStockFromPackagesAndLoose(
        pkgs,
        loose,
        perPkg
      );

      onAddProduct(
        {
          name: name.trim(),
          sku: sku.trim().toUpperCase(),
          category,
          size: size.trim(),
          unit,
          packageUnit,
          costPricePackage: costPkg,
          sellingPricePackage: sellPkg,
          sellingPriceSingle: sellSingle,
          stockQty: initialStockUnits,
          minAlertQty: alertQty,
          unitsPerPackage: perPkg,
          supplierId,
          description: description.trim(),
        },
        pkgs,
        loose
      );
      setFormModalOpen(false);
    }
  };

  const handleConfirmDelete = () => {
    if (!deletingItem) return;
    if (!perms.canDeleteProducts) {
      notify('error', 'Permission Denied', 'Only Administrators can delete products.');
      setDeletingItem(null);
      return;
    }
    const usedInSales = db.sales.some((s) =>
      s.items.some((i) => i.itemId === deletingItem.id)
    );
    const usedInAdj = db.inventoryAdjustments.some(
      (a) => a.itemId === deletingItem.id
    );
    const usedInPOs = (db.purchaseOrders ?? []).some((po) =>
      po.items.some((i) => i.itemId === deletingItem.id)
    );
    if (usedInSales || usedInAdj || usedInPOs) {
      notify(
        'error',
        'Deletion Blocked',
        `${deletingItem.name} has recorded sales, adjustment, or purchase order history and cannot be deleted.`
      );
      setDeletingItem(null);
      return;
    }
    onDeleteProduct(deletingItem.id);
    setDeletingItem(null);
  };

  const previewOpeningUnits = calculateStockFromPackagesAndLoose(
    parseInt(openingPackages, 10) || 0,
    parseInt(openingLoose, 10) || 0,
    parseInt(unitsPerPackage, 10) || 1
  );

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search drink name or SKU..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            aria-label="Filter by category"
          >
            <option value="all">All Categories</option>
            {db.categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['all', 'All'],
                ['healthy', 'In Stock'],
                ['low', 'Low Stock'],
                ['out', 'Out'],
              ] as Array<[StockFilter, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStockFilter(val)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  stockFilter === val
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {perms.canAddEditProducts && (
          <button
            type="button"
            onClick={openAddModal}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
          >
            <Plus className="w-4 h-4" />
            Add Drink Product
          </button>
        )}
      </div>

      {/* Inventory Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="p-12 text-center">
            <Package className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="mt-2 text-sm font-semibold text-slate-900">
              No drink products match your filter
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Adjust your search terms or add a new beverage SKU.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left py-3 px-4 font-semibold">Product & SKU</th>
                  <th className="text-left py-3 px-4 font-semibold">Category</th>
                  <th className="text-left py-3 px-4 font-semibold">Stock Breakdown</th>
                  <th className="text-right py-3 px-4 font-semibold">Cost / Pkg</th>
                  <th className="text-right py-3 px-4 font-semibold">Sell / Pkg</th>
                  <th className="text-right py-3 px-4 font-semibold">Sell / Unit</th>
                  <th className="text-left py-3 px-4 font-semibold">Supplier</th>
                  <th className="text-right py-3 px-4 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item) => {
                  const isOut = item.stockQty <= 0;
                  const isLow = item.stockQty > 0 && item.stockQty <= item.minAlertQty;
                  const sup = supplierMap.get(item.supplierId);

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">
                          {item.name} ({item.size})
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {item.sku} · {item.unitsPerPackage} {item.unit}s/{item.packageUnit}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{item.category}</td>
                      <td className="py-3 px-4">
                        <p
                          className={`font-medium tabular-nums ${
                            isOut
                              ? 'text-red-600'
                              : isLow
                                ? 'text-amber-700'
                                : 'text-slate-900'
                          }`}
                        >
                          {formatStockBreakdown(
                            item.stockQty,
                            item.unitsPerPackage,
                            item.packageUnit,
                            item.unit
                          )}
                        </p>
                        {(isOut || isLow) && (
                          <p className="text-[11px] text-red-600 inline-flex items-center gap-1 mt-0.5">
                            <AlertTriangle className="w-3 h-3" />
                            {isOut
                              ? 'Out of stock'
                              : `Below alert threshold (${item.minAlertQty})`}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-600">
                        {formatCurrency(item.costPricePackage, c)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold text-slate-900">
                        {formatCurrency(item.sellingPricePackage, c)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-800">
                        {formatCurrency(item.sellingPriceSingle, c)}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {sup?.name ?? '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingItem(item)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {perms.canAddEditProducts && (
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                              title="Edit Product"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {perms.canDeleteProducts && (
                            <button
                              type="button"
                              onClick={() => setDeletingItem(item)}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                              title="Delete Product"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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

      {/* Add / Edit Modal */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editingItem ? `Edit ${editingItem.name}` : 'Add New Drink Product'}
        subtitle={
          editingItem
            ? 'Stock quantities are locked here and must move via Sales or Inventory Adjustments.'
            : 'Opening stock is converted to individual units automatically.'
        }
        size="lg"
      >
        <form onSubmit={handleSaveForm} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Product Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Star Lager Beer"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                SKU Code *
              </label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {db.categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Size (e.g. 33cl, 60cl, 1L)
              </label>
              <input
                type="text"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Supplier
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">No supplier assigned</option>
                {db.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Single Unit
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {db.singleUnits.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Package Unit
              </label>
              <select
                value={packageUnit}
                onChange={(e) => setPackageUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {db.packageUnits.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Units per Package *
              </label>
              <input
                type="number"
                min={1}
                value={unitsPerPackage}
                onChange={(e) => setUnitsPerPackage(e.target.value)}
                className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg"
                required
              />
            </div>
          </div>

          {/* Pricing Section */}
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-800">
                Pricing ({c})
              </p>
              {editingItem && !perms.canEditProductPrices && (
                <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 font-medium">
                  <Lock className="w-3 h-3" />
                  Only Admin can change existing product prices
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Cost Price / {packageUnit}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={costPricePackage}
                  onChange={(e) => setCostPricePackage(e.target.value)}
                  disabled={Boolean(editingItem && !perms.canEditProductPrices)}
                  className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Selling Price / {packageUnit}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={sellingPricePackage}
                  onChange={(e) => setSellingPricePackage(e.target.value)}
                  disabled={Boolean(editingItem && !perms.canEditProductPrices)}
                  className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Selling Price / {unit}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={sellingPriceSingle}
                  onChange={(e) => setSellingPriceSingle(e.target.value)}
                  disabled={Boolean(editingItem && !perms.canEditProductPrices)}
                  className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-500"
                  required
                />
              </div>
            </div>
          </div>

          {/* Stock & Alert Section */}
          {editingItem ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-xs font-semibold text-slate-700">
                  Current Stock (Locked)
                </p>
                <p className="text-sm font-bold text-slate-900 mt-1 tabular-nums">
                  {formatStockBreakdown(
                    editingItem.stockQty,
                    editingItem.unitsPerPackage,
                    editingItem.packageUnit,
                    editingItem.unit
                  )}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Use Inventory Adjustments or Sales to change stock.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Low-Stock Alert Threshold ({unit}s)
                </label>
                <input
                  type="number"
                  min={0}
                  value={minAlertQty}
                  onChange={(e) => setMinAlertQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg"
                  required
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Opening {packageUnit}s
                </label>
                <input
                  type="number"
                  min={0}
                  value={openingPackages}
                  onChange={(e) => setOpeningPackages(e.target.value)}
                  className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Opening Loose {unit}s
                </label>
                <input
                  type="number"
                  min={0}
                  value={openingLoose}
                  onChange={(e) => setOpeningLoose(e.target.value)}
                  className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Low-Stock Alert ({unit}s)
                </label>
                <input
                  type="number"
                  min={0}
                  value={minAlertQty}
                  onChange={(e) => setMinAlertQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <p className="sm:col-span-3 text-xs text-slate-600 tabular-nums">
                Calculated Opening Stock:{' '}
                <strong>
                  {formatStockBreakdown(
                    previewOpeningUnits,
                    parseInt(unitsPerPackage, 10) || 1,
                    packageUnit,
                    unit
                  )}
                </strong>
              </p>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional storage notes or pack details..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setFormModalOpen(false)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-2 text-xs font-semibold rounded-lg ${theme.primaryBtn}`}
            >
              {editingItem ? 'Save Product Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Product Detail Modal */}
      <Modal
        open={Boolean(viewingItem)}
        onClose={() => setViewingItem(null)}
        title={viewingItem ? `${viewingItem.name} (${viewingItem.size})` : ''}
        subtitle={viewingItem ? `SKU: ${viewingItem.sku} · ${viewingItem.category}` : ''}
      >
        {viewingItem && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500">Current Stock On Hand</p>
              <p className="text-base font-bold text-slate-900 mt-1 tabular-nums">
                {formatStockBreakdown(
                  viewingItem.stockQty,
                  viewingItem.unitsPerPackage,
                  viewingItem.packageUnit,
                  viewingItem.unit
                )}
              </p>
              <p className="text-slate-500 mt-1 tabular-nums">
                Cost Valuation:{' '}
                {formatCurrency(
                  viewingItem.stockQty * getUnitCostPrice(viewingItem),
                  c
                )}{' '}
                ({formatCurrency(getUnitCostPrice(viewingItem), c)} / {viewingItem.unit})
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg border border-slate-200">
                <p className="text-slate-500">Package Pricing ({viewingItem.packageUnit})</p>
                <p className="font-semibold text-slate-900 mt-1 tabular-nums">
                  Cost: {formatCurrency(viewingItem.costPricePackage, c)}
                </p>
                <p className="font-semibold text-emerald-700 tabular-nums">
                  Sell: {formatCurrency(viewingItem.sellingPricePackage, c)}
                </p>
              </div>
              <div className="p-3 rounded-lg border border-slate-200">
                <p className="text-slate-500">Single Unit ({viewingItem.unit})</p>
                <p className="font-semibold text-slate-900 mt-1 tabular-nums">
                  Unit Cost: {formatCurrency(getUnitCostPrice(viewingItem), c)}
                </p>
                <p className="font-semibold text-emerald-700 tabular-nums">
                  Sell Single: {formatCurrency(viewingItem.sellingPriceSingle, c)}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 space-y-1">
              <p className="font-semibold text-slate-800">Supplier & Notes</p>
              <p className="text-slate-600">
                Supplier: {supplierMap.get(viewingItem.supplierId)?.name ?? 'Unassigned'}
              </p>
              {supplierMap.get(viewingItem.supplierId)?.phone && (
                <p className="text-slate-500">
                  Contact: {supplierMap.get(viewingItem.supplierId)?.contactPerson} ·{' '}
                  {supplierMap.get(viewingItem.supplierId)?.phone}
                </p>
              )}
              {viewingItem.description && (
                <p className="text-slate-600 pt-1">{viewingItem.description}</p>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deletingItem)}
        onClose={() => setDeletingItem(null)}
        title="Delete Drink Product"
        size="sm"
      >
        {deletingItem && (
          <div className="space-y-4 text-xs">
            <p className="text-slate-700 leading-relaxed">
              Are you sure you want to delete{' '}
              <strong>{deletingItem.name}</strong> ({deletingItem.sku})? Products
              with existing sales or inventory adjustments cannot be deleted.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
