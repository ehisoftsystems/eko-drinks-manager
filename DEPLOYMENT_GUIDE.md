# Eko Drinks Manager / Drinks Biz Invent — Production Deployment, Setup & Backup Guide

> **Important Architecture Note:**  
> Eko Drinks Manager is a 100% browser-based (client-side) Vite + React application. It stores all business records in the browser's `localStorage` (`eko_drinks_manager_db_v1`) and active staff login sessions in `sessionStorage` (`eko_drinks_manager_session_v1`).
>
> Because `localStorage` belongs to the **specific PC, browser, and URL (origin)** you open it on:
> - Always use the **exact same browser and exact same URL/port**.
> - Never use Incognito/Private mode or run "Clear site data / cookies & local storage" without exporting a JSON backup first.
> - Different PCs or browsers do not automatically sync live transactions unless you transfer a JSON backup file (or later connect a shared cloud backend).

---

## PART 1: Deploy on a Shop PC for Production

### 1. Build & Run the App Locally on Windows

1. **Install Node.js LTS:**
   - Download and install **Node.js LTS (v20 or v22)** from [https://nodejs.org/](https://nodejs.org/).
2. **Place the Project Folder on the PC:**
   - Extract or copy the project folder to a permanent path, e.g. `C:\EkoDrinksManager`.
3. **Install Dependencies, Build for Production, and Install Offline Static Server:**
   - Open **Command Prompt** or **PowerShell** inside `C:\EkoDrinksManager` and run:
     ```bat
     npm install
     npm run build
     npm install -g serve
     ```
   - `npm run build` compiles the production bundle into `C:\EkoDrinksManager\dist`.
   - Installing `serve` globally lets the shop PC run the app completely **offline** without internet access.
4. **Test on a Fixed Local Port (`4173`):**
   ```bat
   serve -s dist -l 4173
   ```
   - Open Google Chrome or Microsoft Edge and visit `http://localhost:4173`.
   - **Important:** Always keep the same port (`4173`). Changing ports later (e.g., switching to `3000`) creates a separate browser origin with an empty database.

---

### 2. Create a Desktop Icon / App Launcher

#### Option A: One-Click Hidden Server + Standalone App Window (Windows)

1. Inside `C:\EkoDrinksManager`, create a file named `launch-eko-drinks.vbs` (using Notepad → Save As → *All Files*):
   ```vbscript
   Set WshShell = CreateObject("WScript.Shell")
   ' Start the local production server hidden on port 4173 if not already running
   WshShell.Run "cmd /c netstat -ano | findstr :4173 >nul || serve -s C:\EkoDrinksManager\dist -l 4173", 0, False
   WScript.Sleep 1500
   ' Launch Chrome in standalone App Window mode (replace chrome.exe with msedge.exe if using Edge)
   WshShell.Run "chrome.exe --app=http://localhost:4173", 1, False
   ```
   *(If Windows says it cannot find `chrome.exe`, use `"C:\Program Files\Google\Chrome\Application\chrome.exe" --app=http://localhost:4173` or `msedge.exe --app=http://localhost:4173`.)*

2. **Put the Launcher on the Desktop:**
   - Right-click `launch-eko-drinks.vbs` → **Show more options** → **Send to** → **Desktop (create shortcut)**.
   - On the Desktop, rename the shortcut to **Eko Drinks Manager**.
   - Right-click the shortcut → **Properties** → **Change Icon...** → pick an icon (e.g. from `%SystemRoot%\System32\shell32.dll` or a custom `.ico`) → **OK**.

#### Option B: Auto-Start Server on Boot + Chrome/Edge Desktop App Shortcut
1. Press `Win + R`, type `shell:startup`, and press **Enter**.
2. Create a file `start-eko-server.bat` inside that Startup folder containing:
   ```bat
   @echo off
   serve -s C:\EkoDrinksManager\dist -l 4173
   ```
   *(Right-click a shortcut to it → Properties → Run: **Minimized**.)*
3. Open `http://localhost:4173` in Chrome/Edge → click the browser menu (`⋮` or `⋯`) → **Cast, save, and share** / **Apps** → **Install page as app...** (or **Create shortcut** with **Open as window** checked).

---

### 3. Setup the Store & Staff Users (Go Live)

1. Double-click your **Eko Drinks Manager** desktop icon.
2. On the Sign-In screen, click **Start Production Setup** (top-right button on the login panel).  
   *(If you are already logged into a demo account, go to **Settings → Clear Demo Data & Go Live**.)*
3. Enter your real business and primary **Administrator** details:
   - **Business Name**, **Phone Number**, **Business Address**, **Business Email**
   - **Admin Full Name**, **Admin Username**, **Admin Password** (at least 6 characters)
4. Click **Create Clean Production Workspace**. All demo products, sample invoices, and demo accounts are removed.
5. Sign in with your new Admin username and password, then open **Settings**:
   - **Business Profile, Theme & Auto-Lock:** Verify currency symbol (`₦`), choose **Theme A: Drinks Man** (Indigo & Dark Slate) or **Theme B: Drinks Biz Invent** (Emerald & Dark Slate), set **Auto-Lock Idle Screen Timeout** (`5`, `15`, or `30` minutes) to lock unattended POS terminals automatically, and click **Save Business Settings**.
   - **Categories & Units:** Add or customize drink categories, single units (`Bottle`, `Can`, `Sachet`, `PET Bottle`), and package units (`Crate`, `Pack`, `Carton`) *before* importing stock.
   - **Staff Accounts:** Click **Add Staff Account** to create logins for your team:
     - **Admin:** Full privileges including price changes, **voiding invoices** with a written reason, updating default cost prices from Purchase Orders, staff management, database restore, and audit logs.
     - **Manager:** Can record sales, add/edit products (without changing existing prices), record **Supplier Purchase Orders**, **Operating Expenses**, and inventory adjustments, manage customers/suppliers, collect instalments, export daily backups, and view reports.
     - **Cashier:** Can operate **Sales & POS** (including **Split Payments**, **Customer Advance Credit** auto-apply, and **80mm Thermal / A4 Receipts**), collect customer payments, view inventory, and view reports (blocked from voiding invoices, changing prices, editing products, expenses/purchases, or deleting records).

---

### 4. Mass Import Existing Stock (and Suppliers / Customers) from CSV

> **Recommended Order:** Import **Suppliers** first if your product spreadsheet includes a `supplierName` column, so products automatically link to their supplier records.

1. Open **Import & Export** from the sidebar.
2. Select **Products** (or **Suppliers** / **Customers** first) and click **Download products CSV Template** (downloads `eko_products_template.csv`).
3. Open the file in **Microsoft Excel**, **LibreOffice Calc**, or **Google Sheets** and populate the exact columns:

| Column Header | Description / Rule | Example |
|---|---|---|
| `name` | Drink name | `Star Lager Beer` |
| `sku` | Unique product code (uppercase) | `DRK-STAR-60` |
| `category` | Drink category | `Lager Beer` |
| `size` | Volume / pack size | `60cl` |
| `unit` | Individual selling unit | `Bottle` |
| `packageUnit` | Bulk package unit | `Crate` |
| `unitsPerPackage` | Individual units per package (minimum `1`) | `12` |
| `costPricePackage` | Cost per package — **numbers only, no `₦` or commas** | `9600` |
| `sellingPricePackage` | Selling price per package — **numbers only** | `11400` |
| `sellingPriceSingle` | Selling price per single unit — **numbers only** | `1000` |
| `stockQty` | **MUST be total individual units** (e.g., 5 crates of 12 + 4 bottles = `64`) | `64` |
| `minAlertQty` | Low-stock alert threshold in **individual units** | `24` |
| `supplierName` | Matching supplier name (optional) | `Nigerian Breweries Depot Ikeja` |
| `description` | Optional notes | `60cl bottle, 12 per crate` |

4. Save the file as **CSV UTF-8 (Comma delimited) (`.csv`)**.
5. In **Import & Export**:
   - Choose **Duplicate handling**: `Skip Existing Duplicates` or `Update Existing Records` *(updating existing Customers or Suppliers safely preserves their reconciled Advance Credits and Supplier Payables)*.
   - Click **Upload CSV File** and select your `.csv`.
   - Check the preview summary (`Valid`, `Errors`, `Duplicates`) and fix any invalid rows if flagged.
   - Click **Commit X Valid Row(s)**.
6. **Ongoing Restocks After Launch:** Once initial stock is imported, record new brewery/distributor deliveries through **Supplier Purchases** (for billed restock invoices and credit payables) or **Adjustments** (for free bonus stock/returns).

---

### 5. Daily Backup to Online Storage (Recommended Setup)

#### Recommended Cloud Storage: **Google Drive for Desktop** (or **Microsoft OneDrive**)
- **Why:** Google Drive provides **15 GB free storage**, built-in **30-day file version history**, and automatic background syncing to the cloud whenever internet is connected—even if the shop operates offline during the day.

#### Setup Steps
1. Install **Google Drive for Desktop** on the shop PC and sign in with your business Google account.
2. Create a backup folder inside your synced Drive, e.g.:  
   `G:\My Drive\EkoDrinksBackups\` *(or `C:\Users\<YourName>\OneDrive\EkoDrinksBackups\`)*.
3. **Daily Closing Export (30 seconds — Built-in 24-Hour Reminder):**
   - If more than 24 hours have passed since the last backup, Admins and Managers automatically see a top banner in the app with a 1-click **Backup Now** button. You can also open **Import & Export** at any time and click **Export Full JSON Backup**.
   - This downloads `eko_drinks_backup_YYYY-MM-DD.json` containing Business Settings, Categories, Units, Staff Accounts, Inventory, Suppliers, Customers, Sales Invoices, **Supplier Purchase Orders**, **Operating Expenses**, **Customer Advance Credits**, Adjustments, Payment Ledger, and Audit Logs.
4. **Automate Moving Backups into Google Drive:**
   - Create `C:\EkoDrinksManager\sync-backups.bat`:
     ```bat
     @echo off
     move /Y "%USERPROFILE%\Downloads\eko_drinks_backup_*.json" "G:\My Drive\EkoDrinksBackups\" >nul 2>&1
     ```
   - Open **Windows Task Scheduler** → **Create Basic Task** → Trigger: **Daily** at shop closing time (e.g. `8:30 PM`) → Action: **Start a program** → browse to `C:\EkoDrinksManager\sync-backups.bat`.
   - Google Drive automatically uploads every daily `.json` snapshot to the cloud.
5. **Restoring from Backup:**
   - On any PC/browser running Eko Drinks Manager, sign in as **Admin**, open **Import & Export**, click **Select Backup JSON to Restore**, select the latest `eko_drinks_backup_YYYY-MM-DD.json` from Google Drive, and confirm **Overwrite & Restore Backup**.

---

## PART 2: Free Online Hosting & InfinityFree Evaluation

### Will InfinityFree Hosting Be Ideal?

**Short answer:** It *can* serve the built `dist/` files because the app is pure static HTML/CSS/JS, **but InfinityFree is NOT ideal for a production business POS.**

**Why InfinityFree has drawbacks for production POS use:**
1. **Anti-bot JS/AES challenge (`?i=1`):** Free subdomains can trigger browser cookie redirects that interfere with offline caching and smooth reloads.
2. **SSL & Domain Fragility:** Free SSL setup can require manual renewal/Cloudflare configuration; changing between `http://` and `https://` or switching domains makes `localStorage` appear empty.
3. **Server Speed & Limits:** Slower shared hosting, daily hit/inode limits, and manual FTP/File Manager uploads for every update.
4. **No Shared Database:** Hosting on InfinityFree still stores data in **each browser's `localStorage`**, not in InfinityFree's MySQL database.

### Recommended Free Hosting Companies (Much Better Alternatives)

| Provider | Free Tier | Why It Fits Better |
|---|---|---|
| **Cloudflare Pages** *(Top Recommendation)* | Unlimited bandwidth & requests | Fast global CDN (strong routing across Nigeria/Africa), automatic HTTPS, zero cold starts, easy drag-and-drop `dist/` upload or Git auto-deploy. |
| **Netlify** | 100 GB bandwidth/month | **Netlify Drop** lets you drag-and-drop `dist/` online in seconds with instant HTTPS and custom site names. |
| **Vercel** | 100 GB bandwidth/month | Fast static edge hosting, automatic HTTPS, free `.vercel.app` domain. |

---

### Step-by-Step: Deploy Online for Production

#### Step 1: Build Production Files
In your project folder, run:
```bash
npm install
npm run build
```
This creates the `dist/` folder ready for upload.

#### Step 2: Upload to Free Hosting

- **Option A — Cloudflare Pages (Recommended):**
  1. Sign up for free at [https://dash.cloudflare.com/](https://dash.cloudflare.com/).
  2. Go to **Workers & Pages → Create → Pages → Drag and drop your files** (*Direct Upload*).
  3. Name your project (e.g., `eko-drinks-depot`) and click **Create project**.
  4. Drag and drop your `dist` folder → click **Deploy site**.
  5. Open your permanent HTTPS URL (e.g., `https://eko-drinks-depot.pages.dev`).

- **Option B — Netlify Drop (Fastest):**
  1. Sign up at [https://app.netlify.com/](https://app.netlify.com/) and open **Netlify Drop** (`app.netlify.com/drop`).
  2. Drag and drop the `dist` folder into the browser window.
  3. Rename the site under **Site configuration → Change site name** to get a clean permanent HTTPS link (e.g., `https://eko-drinks-depot.netlify.app`).

- ***(If using InfinityFree anyway):***
  1. Create a site in your InfinityFree client area and open **File Manager** (or connect with FileZilla FTP).
  2. Open `/htdocs/` and upload the **contents inside `dist/`** (`index.html` and `assets/`), not the `dist` folder wrapper itself.
  3. Enable Free SSL in the InfinityFree panel and always access via `https://`.

#### Step 3: Offline PWA Setup & Usage Rules for Online Hosting
- **True Offline Launch (PWA Enabled):** Eko Drinks Manager includes a built-in **Service Worker** and **Web App Manifest**. On your shop PC or tablet:
  1. Open your live `https://...` URL **once** while connected to the internet.
  2. Click the **Install App** button in the app header (or login screen) in Google Chrome / Microsoft Edge — or on iPhone/iPad tap **Share → Add to Home Screen**.
  3. Wait a few seconds for the Service Worker to cache the app files. Once installed as a desktop/home-screen app, it launches and operates **100% offline even after restarting the PC** (an amber `Offline Mode` badge appears automatically whenever internet is off).
- Always stick to the **exact same `https://` URL** on your shop PC/tablet because `localStorage` is saved **per browser and origin**:
  - For a **single shop counter PC**, all sales and stock stay saved in that browser, and you export daily backups to Google Drive via **Import & Export → Export Full JSON Backup**.
  - To inspect the latest shop numbers from another device (e.g., owner's laptop at home), restore that day's JSON backup file via **Import & Export → Select Backup JSON to Restore**.

#### Step 4: Setup Store, Users & Mass Import Stock Online
1. Open your live `https://...` URL and click **Start Production Setup** → enter Business details + Admin credentials → click **Create Clean Production Workspace**.
2. Sign in as **Admin** → go to **Settings**:
   - Confirm **Business Profile, Theme & Auto-Lock** (`₦`, Drinks Man or Drinks Biz Invent, and recommended 15-minute Idle Screen Lock).
   - Configure **Categories & Units** (`Bottle`, `Can`, `Crate`, `Pack`, `Carton`).
   - Add **Managers** and **Cashiers** under **Staff Accounts**.
3. Open **Import & Export**:
   - Download `eko_suppliers_template.csv` (optional first step) and `eko_products_template.csv`.
   - Fill in stock quantities in **total individual units** (e.g., `64` bottles, not `5` crates) and prices as plain numbers without `₦` or commas.
   - Save as `.csv`, upload, verify the preview table, and click **Commit Valid Row(s)**.
4. Record subsequent supplier deliveries via **Supplier Purchases** and daily shop overheads (diesel, offloading, rent, salaries) via **Expenses** so **Financial Reports** reflects true **Net Profit**.
5. Export a daily JSON backup at closing time (via the **Backup Now** 24-hour reminder banner or **Import & Export → Export Full JSON Backup**) and store it in your synced Google Drive or OneDrive folder. Use the top header **Lock** button whenever stepping away from the register.
