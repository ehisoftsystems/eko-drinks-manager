import React, { useState } from 'react';
import {
  BookOpen,
  PlayCircle,
  CheckCircle2,
  AlertCircle,
  Download,
  Server,
} from 'lucide-react';
import deploymentGuideMarkdown from '../../../DEPLOYMENT_GUIDE.md?raw';
import { runCoreBusinessLogicTests, SelfTestResult } from '../../utils/selfTests';
import { ThemeTokens } from '../../utils/theme';

interface HelpModuleProps {
  theme: ThemeTokens;
}

interface ManualSection {
  id: string;
  title: string;
  body: string[];
}

const MANUAL_SECTIONS: ManualSection[] = [
  {
    id: 'welcome',
    title: '01. Welcome and Overview',
    body: [
      'Eko Drinks Manager (also selectable as Drinks Biz Invent) is built for Nigerian beverage depots, supermarkets, liquor stores, wholesalers, and neighbourhood drinks shops.',
      'Unlike basic stock lists, this system connects Drink Inventory, Supplier Purchases & Payables, Point-of-Sale Register, Customer Advance Credits & Instalment Ledgers, Operating Expenses, Stock Adjustments, and Net Profit Reporting in one reliable ledger where every naira and every bottle is accounted for.',
    ],
  },
  {
    id: 'first-day',
    title: '02. First-Day Setup',
    body: [
      'When starting for real business use, click "Start Production Setup" on the sign-in page (or "Clear Demo Data & Go Live" inside Settings) so sample demo records are completely removed before entering real stock.',
      'Next, go to Settings > Business Profile to confirm your shop name, Lagos/Nigeria address, phone number, email, currency symbol (₦), Auto-Lock Idle Timeout, and preferred visual theme (Drinks Man Indigo or Drinks Biz Invent Emerald).',
    ],
  },
  {
    id: 'roles',
    title: '03. Signing In and Staff Roles',
    body: [
      'Administrator (Admin): Full system privileges including price changes, voiding invoices with a written reason, updating default product costs from purchase orders, deleting eligible unused records, managing staff accounts, restoring backups, and viewing audit logs.',
      'Manager: Can operate POS, add/edit products (without altering existing prices), receive Supplier Purchase Orders & pay supplier payables, record Operating Expenses & Inventory Adjustments, manage customers/suppliers, collect instalments, and export daily backups.',
      'Cashier: Operates the POS Sales Register (including split payments and advance credit auto-apply), collects customer instalment payments, views inventory stock levels, and views financial reports. Cashiers cannot void invoices, edit products/prices, manage expenses/purchases, or delete records.',
    ],
  },
  {
    id: 'dashboard',
    title: '04. Dashboard',
    body: [
      'The Dashboard gives an instant daily pulse: Total Invoiced Sales, Actual Cash Collected, Outstanding Customer Instalments, Cost Stock Valuation, and Low-Stock Warnings — plus a live summary strip for Operating Expenses (This Month), Supplier Payables Owed, and Customer Advance Credits.',
      'Click any summary card to jump straight to that module. Use the Daily / Weekly / Monthly chart toggle to compare invoiced sales against actual cash received (excluding voided invoices).',
    ],
  },
  {
    id: 'inventory',
    title: '05. Drink Inventory',
    body: [
      'Stock is ALWAYS stored internally in individual units (bottles, cans, sachets) so crate sales and loose single-bottle sales stay 100% accurate.',
      'For example, 8 crates + 4 loose bottles of Star 60cl (12 per crate) is stored as 100 bottles and displayed in plain crate + bottle format.',
      'Stock quantities cannot be typed over while editing a product. All stock increases or decreases must pass through Sales, Supplier Purchase Orders, Invoice Voiding, or Inventory Adjustments so nothing goes missing untracked.',
    ],
  },
  {
    id: 'pos-split',
    title: '06. Sales, POS Register, Fractional Packs & Split Payments',
    body: [
      'Search drinks by name or SKU on the left, and click +1 Crate/Pack/Carton, +1/4, +1/2, +3/4, or +1 Bottle/Can to add to the invoice on the right. Fractional packs automatically bill at 1/4 (25%), 1/2 (50%), or 3/4 (75%) of the full package price and deduct exact whole units (fractional buttons that cannot divide evenly into whole units are automatically disabled).',
      'The register enforces strict stock validation across Full, 3/4, 1/2, 1/4, and Single lines of the same drink. Accept a single channel (Cash, Bank Transfer, POS Terminal) OR turn on "Split Payment" to divide a checkout across multiple channels.',
      'Select Walk-in Customer for full-payment counter sales, or choose/create a Customer Account for part-payment or credit invoices. Any customer Advance Credit on file is applied automatically at checkout before calculating remaining cash due.',
    ],
  },
  {
    id: 'receipts-void',
    title: '07. 80mm Thermal Receipts & Invoice Voiding',
    body: [
      'After checkout (or when reopening any invoice from Financial Reports or Directory Ledger), toggle between "A4 Invoice" and "80mm Thermal" to preview or print compact POS thermal receipts, save PDF invoices, or share via WhatsApp/Email.',
      'Controlled Invoice Reversal (Admin Only): If a cashier makes a serious billing error, an Administrator can open the invoice and click "Void Invoice" with a mandatory written reason. Voiding marks the invoice Voided, automatically restores all stock units back into inventory, removes the debt from the customer balance, and refunds any Advance Credit used — leaving a permanent audit trail.',
    ],
  },
  {
    id: 'advance-credit',
    title: '08. Customer Advance Credit & Auto-Apply',
    body: [
      'Whenever a customer pays more than they owe — either when collecting debt in Instalment Payments OR when overpaying at the POS counter — the excess money is automatically saved to their Customer Advance Credit Wallet and logged in the Advance Credit Ledger.',
      'Next time that customer buys at the POS register, their available Advance Credit is automatically applied to reduce their bill (or settle it completely). You can also apply Advance Credit directly toward any existing unpaid invoice from the Instalment Payments module.',
    ],
  },
  {
    id: 'installments',
    title: '09. Instalment Payments & Ageing Report',
    body: [
      'Customer Debts lists every account with unpaid or part-paid invoices. When recording a payment, the engine defaults to FIFO (oldest unpaid invoice first) or lets you pick one specific invoice.',
      'Every payment produces a grouped Receipt Number, updates the Payment Ledger, reconciles the customer balance, converts any excess payment into Advance Credit (never silently absorbed into an invoice), and feeds the 0–30 / 31–60 / 61–90 / 90+ Days Ageing Report.',
    ],
  },
  {
    id: 'purchases',
    title: '10. Supplier Purchases & Payables',
    body: [
      'Record multi-line restock deliveries from breweries and distributors (waybill/PO number, supplier, Crate/Pack or Single unit quantities, cost per package, and initial payment status: Paid, Partial, or Unpaid credit).',
      'Confirming a Purchase Order automatically adds the delivered units into Drink Inventory, updates Supplier Payables Owed, and optionally lets Administrators update each product’s default cost price. Settle unpaid supplier bills later using the "Pay Supplier" button with full payment history.',
    ],
  },
  {
    id: 'adjustments',
    title: '11. Inventory Adjustments',
    body: [
      'Record non-purchase stock movements here: Additional Stock, Return of Sold Items, Broken / Damaged / Busted Drinks, Personal Consumption, Gifted / Given Out, and Other.',
      'You can enter quantities in Crate / Pack (with cost per crate/pack) or Single Units. Damages, consumption, gifts, and Other adjustments require a written reason and automatically calculate the financial cost impact before confirmation.',
    ],
  },
  {
    id: 'expenses',
    title: '12. Operating Expenses & Net Profit',
    body: [
      'Log daily shop and depot running costs across 8 Nigerian beverage business categories: Generator Fuel & Diesel, Shop Rent & Rates, Staff Salaries & Wages, Transport & Offloading, Ice Blocks / Cooling & Power, Security & Levies, Repairs & Maintenance, and Other.',
      'Every expense recorded feeds directly into Financial Reports so you always know your true bottom-line Net Profit (Gross Profit minus Operating Expenses), not just gross sales.',
    ],
  },
  {
    id: 'directory',
    title: '13. Directory Ledger',
    body: [
      'Manage Customer Accounts and Drink Suppliers in one place. View each customer’s Outstanding Debt alongside their Advance Credit balance, and inspect each supplier’s Outstanding Payable balance.',
      'From any customer row, click "Invoices" to inspect their invoice history or "Pay" to jump directly to Instalment Payments. Customers/suppliers with active balances or transaction history are protected against accidental deletion.',
    ],
  },
  {
    id: 'reports',
    title: '14. Financial Reports',
    body: [
      'Switch between Daily, Weekly, Monthly, and Annual reports. Invoiced Sales (excluding voided invoices) is kept separate from Cash Collected (actual inflows across Cash, POS Terminal, Bank Transfer, and Instalment settlements).',
      'Reports display COGS, Gross Profit & Margin, Operating Expenses by category, True Net Profit & Net Margin, Top-Selling Products, and let you Print Report, Save PDF, or share via WhatsApp/Email.',
    ],
  },
  {
    id: 'import-export',
    title: '15. Import, Export & Daily Backup Reminder',
    body: [
      'Use CSV templates to bulk-import Products, Customers, or Suppliers with row-by-row validation and duplicate handling (Skip or Update) without erasing existing customer credits or supplier payables.',
      '24-Hour Backup Reminder: If more than 24 hours have passed since the last full JSON backup, Administrators and Managers see a top reminder banner with a 1-click "Backup Now" button. Only Administrators can restore a database JSON backup.',
    ],
  },
  {
    id: 'settings-lock',
    title: '16. Settings, Themes & Screen Lock Security',
    body: [
      'Update Business Profile details, switch between Theme A (Drinks Man) and Theme B (Drinks Biz Invent), manage categories/units/staff accounts, and audit system logs.',
      'Screen Lock Protection: Click the Lock icon in the top header whenever stepping away from the counter, or set the Auto-Lock Idle Timeout (5, 15, or 30 minutes, or Off) in Settings. Unlocking requires the active staff member’s password (or any active Admin override) while keeping your open POS cart intact.',
    ],
  },
  {
    id: 'windows-setup',
    title: '17. Windows & Offline PWA Setup Guide',
    body: [
      'Cloudflare / Online PWA (No Local Server Needed): Open your live HTTPS shop link once while connected to the internet, then click "Install App" in the header (or on the login screen) in Chrome/Edge. The built-in Service Worker caches the app locally so it launches and runs 100% offline even after restarting the PC.',
      'Local Shop PC Setup (Zero Internet Required): Install Node.js LTS (v20+) from nodejs.org, extract the project folder (e.g., C:\\EkoDrinksManager), run: npm install && npm run build && npm install -g serve, then start on a fixed port with: serve -s dist -l 4173.',
      'Always use the exact same URL/port on the counter PC so browser storage stays consistent, and export daily JSON backups to Google Drive.',
    ],
  },
  {
    id: 'daily-routine',
    title: '18. Daily Operating Routine',
    body: [
      'Morning: Review Dashboard low-stock alerts and confirm opening float. Log morning brewery/distributor truck restocks in Supplier Purchases.',
      'During the Day: Process counter & wholesale orders in Sales & POS (auto-applying any customer Advance Credit), collect customer debt instalments, and record fuel/offloading costs in Expenses.',
      'Closing: Open Financial Reports (Daily) to reconcile Cash, POS Terminal, and Bank Transfer totals and review Net Profit, log any broken bottles in Adjustments, click Backup Now if prompted, and Lock or Sign Out.',
    ],
  },
  {
    id: 'connections',
    title: '19. How the Modules Connect',
    body: [
      'Supplier Purchases add stock units & track Supplier Payables -> Inventory stores stock in individual units -> POS deducts units, applies Advance Credits, accepts Split Payments & creates Invoices -> Overpayments add Customer Advance Credit -> Instalment Payments settle Invoices -> Operating Expenses deduct from Gross Profit -> Financial Reports & Dashboard unify every live ledger.',
    ],
  },
  {
    id: 'troubleshooting',
    title: '20. Common Problems and Solutions',
    body: [
      'Problem: "Cannot complete walk-in sale with balance due." Solution: Walk-in sales must be paid in full; select or create a named customer account for part-payments or credit.',
      'Problem: "Product price fields or Void Invoice button missing." Solution: Only an Administrator can edit prices on existing products or void invoices. Sign in as Admin.',
      'Problem: "Cannot delete a product, customer, or supplier." Solution: Records with sales, purchase orders, adjustments, active advance credit, or unpaid balances are protected for audit integrity.',
    ],
  },
];

export const HelpModule: React.FC<HelpModuleProps> = ({ theme }) => {
  const [activeTab, setActiveTab] = useState<'manual' | 'deploy' | 'tests'>('manual');
  const [testResults, setTestResults] = useState<SelfTestResult[] | null>(null);

  const handleRunTests = () => {
    setTestResults(runCoreBusinessLogicTests());
  };

  const handleDownloadMarkdownGuide = () => {
    const blob = new Blob([deploymentGuideMarkdown], {
      type: 'text/markdown;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Eko_Drinks_Manager_Deployment_Guide.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const passedCount = testResults ? testResults.filter((r) => r.passed).length : 0;

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('manual')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              activeTab === 'manual'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Business User Manual ({MANUAL_SECTIONS.length} Guides)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('deploy')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              activeTab === 'deploy'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            Deployment, Hosting & Backup Guide
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tests')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              activeTab === 'tests'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PlayCircle className="w-3.5 h-3.5" />
            System Logic Verification Tests
          </button>
        </div>

        <button
          type="button"
          onClick={handleDownloadMarkdownGuide}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
        >
          <Download className="w-3.5 h-3.5" />
          Download Deployment Guide (.md)
        </button>
      </div>

      {activeTab === 'manual' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {MANUAL_SECTIONS.map((sec) => (
            <div
              key={sec.id}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5"
            >
              <h3 className="text-sm font-bold text-slate-900">{sec.title}</h3>
              {sec.body.map((p, i) => (
                <p key={i} className="text-xs text-slate-600 leading-relaxed">
                  {p}
                </p>
              ))}
            </div>
          ))}
        </div>
      ) : activeTab === 'deploy' ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Production Deployment, CSV Import, Cloud Backup & Free Hosting Manual
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Complete Markdown reference covering Local Shop PC setup, Desktop Launcher, CSV bulk import, Google Drive daily backup, and Cloudflare Pages / Netlify / InfinityFree hosting.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadMarkdownGuide}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Save Eko_Drinks_Manager_Deployment_Guide.md
            </button>
          </div>
          <pre className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed overflow-x-auto max-h-[640px]">
            {deploymentGuideMarkdown}
          </pre>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Automated Business Integrity Verification
                {testResults ? ` (${passedCount}/${testResults.length} Passed)` : ''}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Executes live assertions against unit conversion, fractional pack pricing
                (1/4, 1/2, 3/4), oversell blocking, FIFO/specific payment allocation,
                Customer Advance Credit, Operating Expenses & Net Profit, Supplier Purchase
                Orders, Split Payments, Void Invoice reversal, CSV roundtrip, JSON backup
                hydration, PDF/thermal document generation, and RBAC rules.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunTests}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
            >
              <PlayCircle className="w-4 h-4" />
              Run Verification Suite
            </button>
          </div>

          {testResults && (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {testResults.map((res) => (
                <div
                  key={res.name}
                  className="p-3.5 flex items-start gap-3 text-xs"
                >
                  {res.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="font-semibold text-slate-900">{res.name}</p>
                    <p className="text-slate-600 mt-0.5">{res.details}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
