# Eko Drinks Manager / Drinks Biz Invent

Complete retail and wholesale beverage business management application designed for Nigerian drinks depots, supermarkets, liquor stores, and neighbourhood drinks shops.

## Technology Stack
- **React 19** + **TypeScript** + **Vite**
- **Tailwind CSS v4**
- **Lucide React** icons
- **Browser `localStorage`** for persistent application data
- **Browser `sessionStorage`** for active staff login session

## Installation Instructions
1. Ensure **Node.js 20+** and **npm** are installed.
2. In the project root directory, install dependencies:
   ```bash
   npm install
   ```

## Development Startup Instructions
Start the local development server on port `3000`:
```bash
npm run dev
```
Open your browser to `http://localhost:3000`.

## Production Build Instructions
Type-check and compile the production bundle:
```bash
npm run lint
npm run build
```
Preview the compiled production build locally:
```bash
npm run preview
```

## Demonstration Mode vs. Production Workspace
- Initial launch provides clearly labeled **DEMO DATA** with Nigerian drinks catalog, sample customers/suppliers, invoices, instalments, and sample accounts (`admin / admin123`, `manager / manager123`, `cashier / cashier123`).
- To start with a clean live business database, click **Start Production Setup** on the login screen or **Clear Demo Data & Go Live** inside **Settings**.

## Core Modules
1. **Dashboard**: Business KPIs, adjustment summary, daily/weekly/monthly sales vs collection charts, category valuation, low-stock alerts, recent activities, and audit preview.
2. **Drink Inventory**: Individual-unit stock storage (`stockQty`), readable crate + bottle formatting, price RBAC, and transaction-safe deletion.
3. **Sales & POS Register**: Searchable catalog, crate/single additions, strict oversell validation, walk-in or customer account sales, printable/PDF/WhatsApp/Email invoices.
4. **Inventory Adjustments**: Purchases/Restocks, Sold Item Returns, Broken/Damaged Drinks, Personal Consumption, Gifted, and Other adjustments with mandatory reasons and cost valuation preview.
5. **Directory Ledger**: Customer accounts (with invoice history & quick pay) and Drink suppliers.
6. **Instalment Payments**: FIFO and specific-invoice allocation engine, overpayment prevention, unallocated cash separation, Payment Ledger, printable receipts, and 0–30 / 31–60 / 61–90 / 90+ day Ageing Report.
7. **Financial Reports**: Daily, Weekly, Monthly, and Annual summaries separating Invoiced Sales from Cash Collected, with channel breakdown, COGS, Gross Profit, Margin, and Top Products.
8. **Import & Export**: CSV import with preview, validation, and duplicate handling; full JSON backup export and Admin-only database restore.
9. **Settings**: Business profile, Theme A (*Drinks Man* Indigo) / Theme B (*Drinks Biz Invent* Emerald), Categories & Units, Staff Accounts with avatars, and Audit Logs.
10. **Help & User Manual**: 16-chapter plain-language business manual (including Windows Setup Guide) and an executable System Verification Test Suite.

## Testing Checklist
- [ ] Verify package-to-single-unit calculation (e.g., 5 crates x 12 + 4 loose = 64 units)
- [ ] Verify stock deduction after POS sale and blocking of overselling across crate + loose cart lines
- [ ] Verify customer creation during POS checkout and walk-in credit restriction
- [ ] Verify part-payment and full-payment sales update invoice status and customer balance
- [ ] Verify FIFO oldest-invoice-first and specific-invoice payment allocation
- [ ] Verify unallocated excess cash is recorded separately without overpaying invoices
- [ ] Verify customer outstanding balances always reconcile with unpaid invoice sums
- [ ] Verify inventory adjustments (restock, damages with mandatory reason, negative-stock block)
- [ ] Verify Admin, Manager, and Cashier role restrictions across all modules
- [ ] Verify CSV import validation/duplicate detection and full JSON backup export/restore
- [ ] Run built-in verification suite under **Help & Manual → System Logic Verification Tests**
"# eko-drinks-manager" 
