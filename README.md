# uPVC Craft Pro — UPVC Quotation, CAD & Billing System

A modern, multi-tenant fenestration estimation, dynamic parametric CAD elevation, workshop cut-list, and GST tax invoicing application designed specifically for Indian UPVC window and door fabrication shops, contractors, and dealers.

---

## 🛠️ Tech Stack Used

The application is built using a modern web stack supporting both **Supabase PostgreSQL Cloud Sync** and **Local-First Multi-Account Storage**, with zero external CAD bloat and responsive cross-device usability:

### **Frontend Core & Framework**
* **[React 19](https://react.dev/) (`v19.0.1`)**: Component-driven user interface leveraging concurrent rendering features, functional state management, and declarative UI patterns.
* **[TypeScript](https://www.typescriptlang.org/) (`v7.0.2` / `v5.x`)**: End-to-end static typing across fenestration engineering domain models (`QuotationItem`, `Invoice`, `Customer`, `RateSheetItem`, `ProfileBrandOption`, `WorkshopCutItem`, `AdminUserAccount`), calculation formulas, and UI component props.

### **Styling & Design System**
* **[Tailwind CSS v4](https://tailwindcss.com/) (`v4.3.3`)**: Next-generation utility-first CSS engine powered by `@tailwindcss/vite` with CSS-first configuration, Light & Dark theme support, and specialized `@media print` rules for crisp A4 paper layouts.
* **[Lucide React](https://lucide.dev/) (`v0.546.0`)**: Vector iconography for fenestration actions, toolbars, and system navigation.
* **Typography**:
  * **Inter**: Clean sans-serif typeface for UI controls, form fields, and administrative schedules.
  * **JetBrains Mono**: Monospaced typeface for dimensional readouts, GSTIN codes, and currency tabular formatting.

### **Parametric CAD & Visualization**
* **Native SVG (Scalable Vector Graphics)**: Custom-built parametric vector rendering engine (`ParametricElevation.tsx`, `elevationSvg.ts`) generating real-time CAD elevations directly from dimensional inputs with zero third-party Canvas/WebGL dependencies.
* **[Motion](https://motion.dev/) (`v12.23.24`)**: UI elevation animations and layout transitions.

### **Build Tooling & Bundling**
* **[Vite 8](https://vite.dev/) (`v8.3.0`)**: Frontend build tool with instant Hot Module Replacement (HMR) and Rollup/ESM production bundles.
* **[@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react) (`v6.1.1`)**: React Fast Refresh and compiler optimizations.
* **[esbuild](https://esbuild.github.io/) (`v0.25.0`)**: Fast TypeScript transpilation.

### **Backend, Auth & Multi-Tenant Cloud Sync**
* **[Supabase](https://supabase.com/) (`@supabase/supabase-js` `v2.118.0`)**: Cloud authentication and PostgreSQL persistence with Row Level Security (RLS), `SECURITY DEFINER` super-admin helpers (`is_super_admin`, `admin_get_user_stats`), role/status protection trigger (`protect_profile_role_status`), and full normalized tables via [`supabase_schema.sql`](supabase_schema.sql).
* **Local Multi-Account Mode**: Built-in `localStorage` fallback allowing independent local accounts and a Demo Shop workspace when Supabase keys are omitted.
* **[Express](https://expressjs.com/) (`v4.21.2`)**, **[@google/genai](https://www.npmjs.com/package/@google/genai) (`v2.4.0`)**, **[dotenv](https://github.com/motdotla/dotenv) (`v17.2.3`)**: Server runtime and environment utilities.

### **Client-Side Storage & Printing Subsystem**
* **Tenant-Scoped Web Storage (`localStorage`)**: Per-user scoped persistence (`storage.ts`) for offline caching, UI preferences (`theme`, `language`, onboarding state), and instant startup hydration.
* **Multi-Template Print & PDF Engine (`printDocument.ts`, `pdfShare.ts`)**: Synchronous in-DOM A4 printing (`#applet-print-container`), downloadable standalone HTML fallback, client-side PDF export & WhatsApp Web/native sharing (`jspdf`, `html2canvas`), selectable dimension units (`Inches + mm`, `All (in + mm + ft)`, `in`, `mm`, `ft`), and smart `{DocNumber}_{Customer Name}.pdf` naming.

---

## 🚀 Key Features

| Feature | Description |
| :--- | :--- |
| **Multi-Tenant Auth & Super Admin Console** | Email/password signup & login, Pending/Suspended account gate (`AccountStatusScreen`), role-protected `Admin Console` (`AdminPanelView`) with user approval, suspension, role management, tenant usage stats, and signup policy SQL helpers. |
| **Quotation Builder (Simple & Advanced Modes)** | Sequential 3-step quotation workflow (`Customer -> CAD Studio -> Review`) with custom uPVC Profile Brands manager, hardware/accessory toggles (Rollers, Crescent Lock, SS304 Mesh, Installation Charges), Custom ₹/sq.ft or Fixed Unit pricing, duplicate-safe Extra Charges, and **Round Off (Nearest ₹1)**. |
| **Custom uPVC Profile Brands** | Add supplier brands (e.g., Kommerling, Rehau, Veka, Prominance) with foil finish mapping (`White`, `Wooden Foil`, `Anthracite Grey`) in **Products & Rates**, **Settings**, or mid-quote inside the configurator. |
| **Parametric CAD Elevation Engine** | Real-time SVG window/door elevations with frame miters, sashes, sliding arrows, openable swing lines, foil colors, and zoom/pan controls. |
| **Workshop Cut-List Optimizer** | Automated 45° miter saw cut-lists with welding burn-off allowance, steel reinforcement lengths, and glass daylight sizes. |
| **GSTIN Intelligence & PAN Decoder** | Pan-India GST state detection, PAN entity-type identification, persistent customer directory, and separate Shipping / Site Address support. |
| **GST Rule 46 Invoice Wizard & Payment Ledger** | Full-screen 3-step Create & Edit Invoice workflow with `Regular` / `Composition` / `Unregistered` schemes (auto-switching *Tax Invoice*, *Bill of Supply*, *Commercial Bill*), Product Catalog dropdown, 4-unit dimension entry (`in`, `mm`, `cm`, `ft`), per-item **HSN / SAC** & GST slabs, Tax-Exclusive/Inclusive pricing, item & bill-level discounts, **Place of Supply** selector, **12-digit E-Way Bill** & **Vehicle No.** check (>₹50,000), Reverse Charge (`Yes/No`), Amount Chargeable in Words, statutory declaration, **Round Off (Nearest ₹1)**, duplicate-safe extra charges, and payment history (UPI, NEFT, Cash, Cheque). |
| **Multi-Tenant SaaS E-Invoicing (IRN / QR)** | Per-shop E-Invoicing modes (`Disabled`, `Voluntary Enabled < ₹5 Cr`, `Mandatory ≥ ₹5 Cr`) with direct `einvoice1.gst.gov.in` lookup, automatic B2B/SEZ/Export vs. B2C filtering, `Flexible` vs. `Strict` policy, **NIC e-Invoice JSON (`v1.1`)** export (`eInvoiceService.ts`), post-issue IRN/`SignedQRCode` attachment, pure-SVG QR rendering (`qrSvg.ts`) on all 3 invoice templates, and optional **Scan & Pay UPI QR**. |
| **E-Way Bill, Credit/Debit Notes & CA Reports** | NIC v1.04 E-Way Bill JSON & GSP proxy (`ewayBillService.ts`), GST **Credit & Debit Notes** (`CreateNoteModal.tsx`), Purchase ITC Ledger & GSTR-3B net liability, Rate-Wise GST, HSN Table 12, and GSTR-1 CSV (with `IRN` & `E-Invoice Status`) exports (`ReportsView.tsx`, `caReports.ts`). |
| **Print Templates, Dimension Toggle & PDF Naming** | 4 quotation layouts (*Architectural CAD*, *Executive B2B*, *Luxury Proposal*, *Workshop Slip*) and 3 invoice layouts (*Standard GST*, *Executive B2B*, *Luxury Tax Bill*) with per-item HSN/SAC column, selectable dimension units (`in + mm`, `all`, `in`, `mm`, `ft`), and `{Number}_{Customer Name}.pdf` saving. |
| **Bilingual UI & Theme Engine** | Instant **English / हिंदी (Hindi)** switching across Dashboard, Header, Sidebar, and Settings, plus persistent **Light / Dark Mode**. |

---

## 📁 Project Structure

```
├── architecture.md                    # System architecture, formulas & schemas
├── CHANGELOG.md                       # Chronological release & change log
├── docs/                              # PM/BA/CA scope & GST compliance review docs
├── index.html                         # Application HTML shell
├── package.json                       # Dependencies & scripts
├── supabase_schema.sql                # PostgreSQL schema, triggers, RPCs & RLS policies
├── tsconfig.json                      # TypeScript settings
├── vite.config.ts                     # Vite configuration (port 3000)
└── src/
    ├── main.tsx                       # React application root
    ├── App.tsx                        # Workspace state, cloud hydration, routing & modals
    ├── index.css                      # Tailwind v4 setup & @media print rules
    ├── context/
    │   ├── AuthContext.tsx            # Supabase Cloud & Local multi-account auth provider
    │   └── LanguageContext.tsx        # English / Hindi i18n provider
    ├── data/
    │   └── initialData.ts             # UPVC typologies, profile brands & baseline rates
    ├── services/
    │   └── supabaseService.ts         # Cloud CRUD, embedded-join fallback & Admin RPCs
    ├── types/
    │   └── index.ts                   # Domain TypeScript interfaces
    ├── utils/
    │   ├── calculations.ts            # Area, pricing, round-off, e-Invoice rules & cut-list math
    │   ├── caReports.ts               # GSTR-1, HSN Table 12, ITC & CA audit CSV/PDF exports
    │   ├── eInvoiceService.ts         # NIC e-Invoice JSON v1.1 payload builder & validator
    │   ├── elevationSvg.ts            # Standalone SVG CAD generator for print exports
    │   ├── ewayBillService.ts         # NIC v1.04 E-Way Bill JSON & GSP proxy client
    │   ├── gstLookup.ts               # Indian GSTIN, Place of Supply, E-Way Bill & HSN presets
    │   ├── language.ts                # Translation dictionary (EN / HI)
    │   ├── pdfShare.ts                # Client-side PDF generation & WhatsApp sharing
    │   ├── printDocument.ts           # Print/PDF dispatcher, filename builder & HTML templates
    │   ├── qrSvg.ts                   # Pure-TS ISO 18004 QR SVG generator (IRP & UPI QR)
    │   ├── storage.ts                 # User-scoped localStorage persistence
    │   ├── supabaseClient.ts          # Initialized Supabase client helper
    │   └── theme.ts                   # Light / Dark theme persistence
    └── components/
        ├── auth/                      # Login/Signup (`AuthScreen`) & Pending/Suspended gate
        ├── diagram/                   # Parametric SVG CAD elevations & thumbnails
        ├── layout/                    # Persistent Header & Sidebar navigation
        ├── modals/                    # Customer, Cut-List, EWB, Notes, Invoice Detail & Print modals
        ├── quotation/                 # Configurator, LivePricingCard, ProductSelector & SummaryBar
        └── views/                     # Dashboard, Builder, Invoices, CRM, Rates, Reports, Settings & Admin
```

---

## 💻 Getting Started

### **Prerequisites**
* [Node.js](https://nodejs.org/) (version 18 or higher recommended)
* `npm`

### **Installation**
1. Clone the repository and navigate into the project directory:
   ```bash
   git clone <repository-url>
   cd uPVC-Craft-Pro---UPVC-Quotation-&-Billing
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Configure environment variables (for Supabase Cloud Mode):
   ```bash
   cp .env.example .env
   ```
   * Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` to connect PostgreSQL.
   * Run [`supabase_schema.sql`](supabase_schema.sql) once in your **Supabase SQL Editor** to create tables, triggers (`handle_new_user`, `protect_profile_role_status`), RPCs (`is_super_admin`, `admin_get_user_stats`), and tenant-isolated RLS policies.
   * *(If Supabase env variables are omitted, the app runs automatically in Local Multi-Account Mode with a Demo Shop option).*

4. Start the development server:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` (or access via your LAN IP when testing email confirmation / mobile browsers, ensuring the URL is listed in Supabase **Authentication → URL Configuration → Redirect URLs**).

---

## 📋 Available Scripts

* `npm run dev` — Launches the Vite development server on port 3000 (`--host=0.0.0.0`).
* `npm run build` — Compiles TypeScript and creates an optimized production bundle in `dist/`.
* `npm run preview` — Locally previews the production build.
* `npm run lint` — Runs TypeScript type-checking (`tsc --noEmit`).

---

## 📄 Documentation

* Detailed technical architecture, cut-list math, GST rules, and SVG geometry: [architecture.md](architecture.md)
* Release history and detailed fix log: [CHANGELOG.md](CHANGELOG.md)
