import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  FileText,
  CreditCard,
  Users,
  Truck,
} from 'lucide-react';
import { ActiveSession, AppDatabase, Customer, Sale, Supplier } from '../../types';
import { getInvoiceBalance } from '../../utils/calculations';
import { formatCurrency, formatDateOnly } from '../../utils/formatters';
import { getPermissions } from '../../utils/permissions';
import { ThemeTokens } from '../../utils/theme';
import { Modal } from '../common/Modal';
import { InvoiceModal } from '../common/InvoiceModal';

interface DirectoryModuleProps {
  db: AppDatabase;
  session: ActiveSession;
  theme: ThemeTokens;
  onAddCustomer: (c: Omit<Customer, 'id' | 'outstandingBalance'>) => void;
  onUpdateCustomer: (c: Customer) => void;
  onDeleteCustomer: (id: string) => void;
  onAddSupplier: (s: Omit<Supplier, 'id'>) => void;
  onUpdateSupplier: (s: Supplier) => void;
  onDeleteSupplier: (id: string) => void;
  onJumpToQuickPayment: (customerId: string) => void;
  notify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

export const DirectoryModule: React.FC<DirectoryModuleProps> = ({
  db,
  session,
  theme,
  onAddCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
  onAddSupplier,
  onUpdateSupplier,
  onDeleteSupplier,
  onJumpToQuickPayment,
  notify,
}) => {
  const [tab, setTab] = useState<'customers' | 'suppliers'>('customers');
  const [search, setSearch] = useState('');

  // Customer modal
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custAddress, setCustAddress] = useState('');

  // Customer invoices modal
  const [viewingCustomer, setViewingCustomer] = useState<Customer | null>(null);
  const [reopeningSale, setReopeningSale] = useState<Sale | null>(null);

  // Supplier modal
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supAddress, setSupAddress] = useState('');

  const perms = getPermissions(session.role);
  const c = db.businessDetails.currencySymbol;

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.customers.filter(
      (cust) =>
        !q ||
        cust.name.toLowerCase().includes(q) ||
        cust.phone.toLowerCase().includes(q) ||
        cust.email.toLowerCase().includes(q)
    );
  }, [db.customers, search]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.suppliers.filter(
      (sup) =>
        !q ||
        sup.name.toLowerCase().includes(q) ||
        sup.contactPerson.toLowerCase().includes(q) ||
        sup.phone.toLowerCase().includes(q)
    );
  }, [db.suppliers, search]);

  const openAddCustomer = () => {
    setEditingCustomer(null);
    setCustName('');
    setCustPhone('');
    setCustEmail('');
    setCustAddress('');
    setCustModalOpen(true);
  };

  const openEditCustomer = (cust: Customer) => {
    setEditingCustomer(cust);
    setCustName(cust.name);
    setCustPhone(cust.phone);
    setCustEmail(cust.email);
    setCustAddress(cust.address);
    setCustModalOpen(true);
  };

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!custName.trim() || !custPhone.trim()) {
      notify('error', 'Missing Details', 'Customer name and phone are required.');
      return;
    }
    if (editingCustomer) {
      onUpdateCustomer({
        ...editingCustomer,
        name: custName.trim(),
        phone: custPhone.trim(),
        email: custEmail.trim(),
        address: custAddress.trim(),
      });
    } else {
      onAddCustomer({
        name: custName.trim(),
        phone: custPhone.trim(),
        email: custEmail.trim(),
        address: custAddress.trim(),
      });
    }
    setCustModalOpen(false);
  };

  const handleTryDeleteCustomer = (cust: Customer) => {
    if (!perms.canDeleteProtectedRecords) {
      notify('error', 'Permission Denied', 'Only Administrators can delete customers.');
      return;
    }
    if (cust.outstandingBalance > 0) {
      notify(
        'error',
        'Deletion Blocked',
        `${cust.name} has an outstanding balance of ${formatCurrency(cust.outstandingBalance, c)}.`
      );
      return;
    }
    if ((cust.advanceCredit ?? 0) > 0) {
      notify(
        'error',
        'Deletion Blocked',
        `${cust.name} holds an active advance credit of ${formatCurrency(cust.advanceCredit ?? 0, c)}.`
      );
      return;
    }
    const hasSales = db.sales.some((s) => s.customerId === cust.id);
    const hasLedgerHistory =
      db.paymentLedger.some((p) => p.customerId === cust.id) ||
      (db.customerCreditLedger ?? []).some((e) => e.customerId === cust.id);
    if (hasSales || hasLedgerHistory) {
      notify(
        'error',
        'Deletion Blocked',
        `${cust.name} has historical invoices or payment ledger entries and must remain in the ledger.`
      );
      return;
    }
    onDeleteCustomer(cust.id);
  };

  const openAddSupplier = () => {
    setEditingSupplier(null);
    setSupName('');
    setSupContact('');
    setSupPhone('');
    setSupEmail('');
    setSupAddress('');
    setSupModalOpen(true);
  };

  const openEditSupplier = (sup: Supplier) => {
    setEditingSupplier(sup);
    setSupName(sup.name);
    setSupContact(sup.contactPerson);
    setSupPhone(sup.phone);
    setSupEmail(sup.email);
    setSupAddress(sup.address);
    setSupModalOpen(true);
  };

  const handleSaveSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim() || !supPhone.trim()) {
      notify('error', 'Missing Details', 'Company name and phone are required.');
      return;
    }
    if (editingSupplier) {
      onUpdateSupplier({
        ...editingSupplier,
        name: supName.trim(),
        contactPerson: supContact.trim(),
        phone: supPhone.trim(),
        email: supEmail.trim(),
        address: supAddress.trim(),
      });
    } else {
      onAddSupplier({
        name: supName.trim(),
        contactPerson: supContact.trim(),
        phone: supPhone.trim(),
        email: supEmail.trim(),
        address: supAddress.trim(),
      });
    }
    setSupModalOpen(false);
  };

  const handleTryDeleteSupplier = (sup: Supplier) => {
    if (!perms.canDeleteProtectedRecords) {
      notify('error', 'Permission Denied', 'Only Administrators can delete suppliers.');
      return;
    }
    const linkedProducts = db.inventory.some((i) => i.supplierId === sup.id);
    if (linkedProducts) {
      notify(
        'error',
        'Deletion Blocked',
        `${sup.name} is linked to active inventory products. Reassign products first.`
      );
      return;
    }
    if ((sup.outstandingPayable ?? 0) > 0) {
      notify(
        'error',
        'Deletion Blocked',
        `${sup.name} has an unpaid payable balance of ${formatCurrency(sup.outstandingPayable ?? 0, c)}.`
      );
      return;
    }
    const hasPurchaseOrders = (db.purchaseOrders ?? []).some(
      (po) => po.supplierId === sup.id
    );
    if (hasPurchaseOrders) {
      notify(
        'error',
        'Deletion Blocked',
        `${sup.name} has recorded purchase order history and must remain in the ledger.`
      );
      return;
    }
    onDeleteSupplier(sup.id);
  };

  const activeViewingCustomer = useMemo(() => {
    if (!viewingCustomer) return null;
    return db.customers.find((x) => x.id === viewingCustomer.id) ?? viewingCustomer;
  }, [db.customers, viewingCustomer]);

  const activeReopeningSale = useMemo(() => {
    if (!reopeningSale) return null;
    return db.sales.find((s) => s.id === reopeningSale.id) ?? reopeningSale;
  }, [db.sales, reopeningSale]);

  const customerInvoices = useMemo(() => {
    if (!activeViewingCustomer) return [];
    return db.sales
      .filter((s) => s.customerId === activeViewingCustomer.id)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [activeViewingCustomer, db.sales]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('customers')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'customers'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Customer Accounts ({db.customers.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('suppliers')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'suppliers'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              Drink Suppliers ({db.suppliers.length})
            </button>
          </div>

          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === 'customers'
                  ? 'Search customers...'
                  : 'Search suppliers...'
              }
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {perms.canManageCustomersSuppliers && (
          <button
            type="button"
            onClick={tab === 'customers' ? openAddCustomer : openAddSupplier}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
          >
            <Plus className="w-4 h-4" />
            {tab === 'customers' ? 'Add Customer' : 'Add Supplier'}
          </button>
        )}
      </div>

      {tab === 'customers' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredCustomers.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              No customers match your search.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="text-left py-3 px-4 font-semibold">Customer Name</th>
                    <th className="text-left py-3 px-4 font-semibold">Phone & Email</th>
                    <th className="text-left py-3 px-4 font-semibold">Address</th>
                    <th className="text-right py-3 px-4 font-semibold">Outstanding Balance</th>
                    <th className="text-right py-3 px-4 font-semibold">Advance Credit</th>
                    <th className="text-right py-3 px-4 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCustomers.map((cust) => (
                    <tr key={cust.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {cust.name}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <p>{cust.phone}</p>
                        {cust.email && (
                          <p className="text-[11px] text-slate-400">{cust.email}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {cust.address || '—'}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-bold tabular-nums ${
                          cust.outstandingBalance > 0
                            ? 'text-red-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {formatCurrency(cust.outstandingBalance, c)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-semibold tabular-nums ${
                          (cust.advanceCredit ?? 0) > 0
                            ? 'text-indigo-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {formatCurrency(cust.advanceCredit ?? 0, c)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingCustomer(cust)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 text-slate-700 hover:bg-slate-100"
                          >
                            <FileText className="w-3 h-3" />
                            Invoices
                          </button>
                          {cust.outstandingBalance > 0 && (
                            <button
                              type="button"
                              onClick={() => onJumpToQuickPayment(cust.id)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium ${theme.primaryBtn}`}
                            >
                              <CreditCard className="w-3 h-3" />
                              Pay
                            </button>
                          )}
                          {perms.canManageCustomersSuppliers && (
                            <button
                              type="button"
                              onClick={() => openEditCustomer(cust)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                              title="Edit Customer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {perms.canDeleteProtectedRecords && (
                            <button
                              type="button"
                              onClick={() => handleTryDeleteCustomer(cust)}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                              title="Delete Customer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredSuppliers.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              No suppliers match your search.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="text-left py-3 px-4 font-semibold">Company Name</th>
                    <th className="text-left py-3 px-4 font-semibold">Contact Person</th>
                    <th className="text-left py-3 px-4 font-semibold">Phone & Email</th>
                    <th className="text-left py-3 px-4 font-semibold">Address</th>
                    <th className="text-right py-3 px-4 font-semibold">Payable Owed</th>
                    <th className="text-right py-3 px-4 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSuppliers.map((sup) => (
                    <tr key={sup.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {sup.name}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {sup.contactPerson || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <p>{sup.phone}</p>
                        {sup.email && (
                          <p className="text-[11px] text-slate-400">{sup.email}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {sup.address || '—'}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-bold tabular-nums ${
                          (sup.outstandingPayable ?? 0) > 0
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {formatCurrency(sup.outstandingPayable ?? 0, c)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          {perms.canManageCustomersSuppliers && (
                            <button
                              type="button"
                              onClick={() => openEditSupplier(sup)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                              title="Edit Supplier"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {perms.canDeleteProtectedRecords && (
                            <button
                              type="button"
                              onClick={() => handleTryDeleteSupplier(sup)}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                              title="Delete Supplier"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Customer Form Modal */}
      <Modal
        open={custModalOpen}
        onClose={() => setCustModalOpen(false)}
        title={editingCustomer ? 'Edit Customer Account' : 'Add Customer Account'}
        size="sm"
      >
        <form onSubmit={handleSaveCustomer} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Customer Name *
            </label>
            <input
              type="text"
              value={custName}
              onChange={(e) => setCustName(e.target.value)}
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
              value={custPhone}
              onChange={(e) => setCustPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Email</label>
            <input
              type="email"
              value={custEmail}
              onChange={(e) => setCustEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Address</label>
            <input
              type="text"
              value={custAddress}
              onChange={(e) => setCustAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCustModalOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-2 rounded-lg font-semibold ${theme.primaryBtn}`}
            >
              Save Customer
            </button>
          </div>
        </form>
      </Modal>

      {/* Supplier Form Modal */}
      <Modal
        open={supModalOpen}
        onClose={() => setSupModalOpen(false)}
        title={editingSupplier ? 'Edit Drink Supplier' : 'Add Drink Supplier'}
        size="sm"
      >
        <form onSubmit={handleSaveSupplier} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Company Name *
            </label>
            <input
              type="text"
              value={supName}
              onChange={(e) => setSupName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Contact Person
            </label>
            <input
              type="text"
              value={supContact}
              onChange={(e) => setSupContact(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Phone Number *
            </label>
            <input
              type="text"
              value={supPhone}
              onChange={(e) => setSupPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Email</label>
            <input
              type="email"
              value={supEmail}
              onChange={(e) => setSupEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Address</label>
            <input
              type="text"
              value={supAddress}
              onChange={(e) => setSupAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSupModalOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-2 rounded-lg font-semibold ${theme.primaryBtn}`}
            >
              Save Supplier
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer Associated Invoices Modal */}
      <Modal
        open={Boolean(activeViewingCustomer)}
        onClose={() => setViewingCustomer(null)}
        title={activeViewingCustomer ? `${activeViewingCustomer.name} — Invoices` : ''}
        subtitle={
          activeViewingCustomer
            ? `Reconciled Outstanding Balance: ${formatCurrency(activeViewingCustomer.outstandingBalance, c)}`
            : ''
        }
        size="lg"
      >
        {activeViewingCustomer && (
          <div className="space-y-3">
            {customerInvoices.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No invoices recorded for this customer yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="text-left py-2 font-semibold">Invoice #</th>
                      <th className="text-left py-2 font-semibold">Date</th>
                      <th className="text-right py-2 font-semibold">Total</th>
                      <th className="text-right py-2 font-semibold">Paid</th>
                      <th className="text-right py-2 font-semibold">Balance</th>
                      <th className="text-right py-2 font-semibold">View</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customerInvoices.map((inv) => {
                      const bal = getInvoiceBalance(inv);
                      return (
                        <tr key={inv.id}>
                          <td className="py-2.5 font-mono font-medium">
                            {inv.invoiceNumber}
                          </td>
                          <td className="py-2.5 text-slate-600">
                            {formatDateOnly(inv.date)}
                          </td>
                          <td className="py-2.5 text-right tabular-nums">
                            {formatCurrency(inv.totalAmount, c)}
                          </td>
                          <td className="py-2.5 text-right tabular-nums text-emerald-700">
                            {formatCurrency(inv.amountPaid, c)}
                          </td>
                          <td
                            className={`py-2.5 text-right font-semibold tabular-nums ${
                              bal > 0 ? 'text-red-600' : 'text-slate-700'
                            }`}
                          >
                            {formatCurrency(bal, c)}
                          </td>
                          <td className="py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => setReopeningSale(inv)}
                              className={`text-xs font-medium ${theme.primaryText} hover:underline`}
                            >
                              Open
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      <InvoiceModal
        open={Boolean(activeReopeningSale)}
        onClose={() => setReopeningSale(null)}
        sale={activeReopeningSale}
        business={db.businessDetails}
        theme={theme}
        isDemoData={db.isDemoData}
      />
    </div>
  );
};
