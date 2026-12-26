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
* **[Vite 8](https://vite.dev/) (`v8.3.0`)**: Frontend build tool with instant Hot Module Replacement (HMR) and Rollup/ESM production bundles outputting to `dist/` for both **Cloudflare Pages** (`wrangler.jsonc`) and **Capacitor Android**.
* **[Capacitor Android](https://capacitorjs.com/) (`v9.2.1`)**: Native Android wrapper (`capacitor.config.ts`, `android/`) sharing 100% of the React/Vite codebase with `@capacitor/app`, `@capacitor/share`, `@capacitor/filesystem`, `@capacitor/network`, and `@capacitor/camera`.
* **[@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react) (`v6.1.1`)**: React Fast Refresh and compiler optimizations.
* **[esbuild](https://esbuild.github.io/) (`v0.25.0`)**: Fast TypeScript transpilation.

### **Backend, Auth & Multi-Tenant Cloud Sync**
* **[@supabase/supabase-js](https://supabase.com/) (`v2.118.0`)**: Cloud authentication, Storage buckets (`company-logos`, `user-avatars`, `quote-site-photos`, `quote-signatures`), Edge Functions (`gst-integration-config`, `eway-bill-proxy`, `e-invoice-proxy`, `whatsapp-dispatch`, `gemini-ocr-extract`, `razorpay-webhook`), and PostgreSQL persistence with organization-scoped Row Level Security (RLS), `is_org_member`/`has_org_role`, `service_role` Edge grants ([`202612230006`](supabase/migrations/202612230006_grant_service_role_and_membership_repair.sql)), encrypted AES-256-GCM GST credential vault, operation idempotency, and audit logs via [`supabase_schema.sql`](supabase_schema.sql) and [`supabase/migrations/`](supabase/migrations/).
* **Local Multi-Account Mode & Offline Sync Queue**: Built-in `localStorage` fallback allowing independent local accounts, Demo Shop workspace, and automatic offline mutation queuing ([`syncQueue.ts`](src/utils/syncQueue.ts)) that flushes pending saves upon reconnecting.
* **[Express](https://expressjs.com/) (`v4.21.2`)**, **[@google/genai](https://www.npmjs.com/package/@google/genai) (`v2.4.0`)**, **[dotenv](https://github.com/motdotla/dotenv) (`v17.2.3`)**: Server runtime and environment utilities.

### **Client-Side Storage & Printing Subsystem**
* **Tenant-Scoped Web Storage (`localStorage`)**: Per-user scoped persistence (`storage.ts`) for offline caching, UI preferences (`theme`, `language`, onboarding state), and instant startup hydration.
* **Multi-Template Print & PDF Engine (`printDocument.ts`, `pdfShare.ts`)**: Synchronous in-DOM A4 printing (`#applet-print-container`), downloadable standalone HTML fallback, client-side PDF export & WhatsApp Web/Cloud API/native sharing (`jspdf`, `html2canvas`), selectable dimension units (`Inches + mm`, `All (in + mm + ft)`, `in`, `mm`, `ft`), and smart `{DocNumber}_{Customer Name}.pdf` naming.

---

## 🚀 Key Features

| Feature | Description |
| :--- | :--- |
| **Workspace UI Mode (`Quick` / `Pro`)** | First-launch & Settings mode switcher ([`WorkspaceModeModal.tsx`](src/components/modals/WorkspaceModeModal.tsx), `storage.ts`, `app_settings`): **Quick Shop Mode (Simple)** streamlines Sidebar to 6 essentials (*Dashboard, Quick Quote, Customers, Invoices, Payments, Settings*) with 4 large bilingual (EN/HI) touch action cards and hides ERP/1D Optimizer/CA Reports/E-Invoicing without losing any data; **Workshop Pro Mode** unlocks the full ERP suite. |
| **Multi-Tenant Organizations & RBAC** | Multi-organization membership (`owner`, `admin`, `accountant`, `staff`) where **`staff`** role hides purchase cost rates, profile cost breakdowns, add-on surcharges, and profit margin %/₹ across Quotation Builder, LivePricingCard, WorkshopView, and Rate Settings while still creating customer-facing selling-price quotes and PDFs; active workspace & multi-GSTIN branch switcher, Super Admin Console (`AdminPanelView`), and server-side encrypted GST/GSP Credential Vault (`gstVaultService.ts`). |
| **Quotation Builder, E-Signature & Client Portal** | Sequential 3-step quotation workflow (`Customer -> CAD Studio -> Review`), saved Revision Snapshots (`R1`, `R2`...), custom uPVC Profile Brands manager, hardware/accessory toggles, duplicate-safe Extra Charges, **Round Off (Nearest ₹1)**, and token-gated `?quoteToken=` **Customer Approval Portal** ([`PublicQuoteView.tsx`](src/components/views/PublicQuoteView.tsx)) with a touch-friendly HTML5 Canvas **E-Signature Pad** ([`SignaturePadCanvas.tsx`](src/components/quotation/SignaturePadCanvas.tsx)), up to **3 compressed Site-Reference Photos** uploaded via [`mediaStorageService.ts`](src/services/mediaStorageService.ts), and embedded customer signature thumbnail + approval timestamp on approved PDFs ([`printDocument.ts`](src/utils/printDocument.ts)). |
| **AI Photo / OCR Importer (Gemini Vision)** | Authenticated Edge Function ([`gemini-ocr-extract`](supabase/functions/gemini-ocr-extract/index.ts)) powered by `@google/genai` (`GEMINI_API_KEY` server secret) + **"Scan Paper / Photo"** review modal ([`OcrImportModal.tsx`](src/components/modals/OcrImportModal.tsx)) in Quotation Builder & Master Rate Sheet to extract structured `typology, width, height, unit, qty, rate` rows from handwritten site sheets or printed rate cards. |
| **SaaS Subscription Tiers & Razorpay Billing** | Tiered organization billing (`free`, `starter` ₹799, `pro` ₹1,499, `business` ₹2,499/mo + annual plans) via [`subscription.ts`](src/utils/subscription.ts) & [`BillingUpgradeModal.tsx`](src/components/modals/BillingUpgradeModal.tsx), enforcing 10 quotes/mo + subtle PDF footer on Free, Workshop/6m Optimizer on `pro`+, Rule 55 Challans/CA Reports/E-Invoicing on `business`, and HMAC-SHA256 webhook verification stub ([`razorpay-webhook`](supabase/functions/razorpay-webhook/index.ts)). |
| **Customer CRM & Lead Pipeline** | Full customer registry plus a lightweight **Lead Pipeline & Follow-Up** tab (`New Enquiry`, `Site Measured`, `Quote Sent`, `Follow-Up Due`, `Won`, `Lost`) in [`CustomersView.tsx`](src/components/views/CustomersView.tsx) tracking customer name, phone, site area, estimated sq.ft, next follow-up date, cloud/local sync ([`supabaseService.ts`](src/services/supabaseService.ts), [`storage.ts`](src/utils/storage.ts)), and **1-click WhatsApp** bilingual (EN/HI) reminder messages ([`leadPipeline.ts`](src/utils/leadPipeline.ts)). |
| **Workshop Ops, Rule 55 Challans & 1D 6m Optimizer** | Dedicated **Workshop & Challans** module (`WorkshopView.tsx`, `workshopUtils.ts`) tracking 8-stage fabrication job cards & margins, CGST Rule 55 Delivery Challans + same-customer consolidated invoicing, raw material stock movements, 1D First-Fit Decreasing 6000mm bar cut optimization, and 10Y/1Y warranty service tickets. |
| **Custom uPVC Profile Brands & Multi-Industry Modules** | Supplier profile brands with CAD foil mapping (`White`, `Wooden Foil`, `Anthracite Grey`) plus switchable vertical catalog presets for **Wooden Doors**, **Architectural Gates**, and **Interior Contracting Services** (`src/modules/`). |
| **Parametric CAD Elevation & Cut-Lists** | Real-time SVG window/door elevations with frame miters, sashes, sliding arrows, openable swing lines, foil colors, zoom/pan controls, **6-unit measurement entry** (`in`, `in-soot`, `soot`, `mm`, `cm`, `ft` where `1 in = 8 soot = 25.4 mm`), and 45° miter saw cut-lists with welding burn-off, steel reinforcement, and glass daylight sizes. |
| **GSTIN Validation & Customer Registry** | Pan-India GSTIN format + Mod-36 checksum & PAN entity-type decoder (never fabricating unverified party names), persistent custom GST directory, and separate Shipping / Site Address + multi-site support. |
| **GST Rule 46 Invoice Wizard & Payment Ledger** | Full-screen 3-step Create & Edit Invoice workflow with `Regular` / `Composition` / `Unregistered` schemes (*Tax Invoice*, *Bill of Supply*, *Commercial Bill*), Product Catalog dropdown, **6-unit dimension entry** (`in`, `in-soot`, `soot`, `mm`, `cm`, `ft`), per-item **HSN / SAC** & mixed GST slabs, Tax-Exclusive/Inclusive pricing, item & bill-level discounts, **Place of Supply**, **12-digit E-Way Bill** & **Vehicle No.** checks, Reverse Charge, Amount in Words, **Round Off**, and multi-invoice payment receipts. |
| **E-Invoicing (IRN/QR) & E-Way Bill Lifecycle** | Per-shop E-Invoicing (`Disabled`, `Voluntary < ₹5 Cr`, `Mandatory ≥ ₹5 Cr`), NIC e-Invoice JSON (`v1.1`), pure-TS ISO 18004 QR rendering (`qrSvg.ts`), authenticated GSP proxy hooks for EWB generation / Part-B updates / cancellation, and transparent `501` guards when live GSP/IRP onboarding is pending. |
| **CA Reports, Expenses Day Book & Bank Reconciliation** | Purchase ITC Ledger, GSTR-3B net liability, Rate-Wise GST, HSN Table 12, GSTR-1 & E-Invoice Register CSV exports, Non-GST Expenses Day Book, and Bank Statement CSV Reconciliation (`ReportsView.tsx`, `caReports.ts`). |
| **Print Templates, WhatsApp PDF & Cloud API** | 4 quotation layouts & 3 invoice layouts, Rule 55 Delivery Challan PDFs, client-side PDF sharing + authenticated Meta WhatsApp Cloud API Edge Function dispatch (`whatsapp-dispatch`). |
| **Production Error Monitoring & Observability** | Sentry React + Vite hidden source-map upload (`@sentry/react`, `@sentry/vite-plugin`), recoverable React `AppErrorBoundary`, PII/GSTIN-redacted business error codes, `X-Correlation-ID` tracing across all 6 Supabase Edge Functions ([`_shared/telemetry.ts`](supabase/functions/_shared/telemetry.ts)), Android native JVM crash bridge ([`NativeDiagnosticsPlugin.java`](android/app/src/main/java/com/upvccraftpro/app/NativeDiagnosticsPlugin.java)), and [`ERROR_MONITORING_IMPLEMENTATION.md`](ERROR_MONITORING_IMPLEMENTATION.md). |
| **Bilingual UI, Mobile Field UX & Theme Engine** | Instant **English / हिंदी (Hindi)** switching across Dashboard, Header, Sidebar, Bottom Bar, and Settings, persistent **Light / Dark Mode**, responsive `360px–412px` mobile layout with a compact **4-action Mobile Bottom Navigation Bar** ([`MobileBottomNav.tsx`](src/components/layout/MobileBottomNav.tsx)), slide-over menu drawer, `inputMode="decimal"` mobile keypads on dimension/rate inputs, and a live Header offline sync badge (`Offline — N quotes queued` / `Synced`). |

---

## 📁 Project Structure

```
├── .github/workflows/ci.yml                   # Typecheck, unit/security tests & production build CI
├── .github/workflows/deploy-edge-functions.yml # 1-click GitHub Actions deploy for Supabase Edge Functions
├── android/                           # Capacitor native Android wrapper project (Gradle & AndroidManifest)
├── architecture.md                    # System architecture, formulas & schemas
├── capacitor.config.ts                # Capacitor config (`webDir: "dist"` shared with Cloudflare Pages)
├── CHANGELOG.md                       # Chronological release & change log
├── docs/                              # Beginner PDF User Guide & PM/BA/CA GST compliance docs
├── index.html                         # Application HTML shell
├── package.json                       # Dependencies & scripts
├── supabase_schema.sql                # Base PostgreSQL schema, triggers, RPCs & RLS policies
├── supabase/
│   ├── config.toml                    # Edge Function config (`verify_jwt = true` enforced)
│   ├── functions/                     # `gst-integration-config`, `eway-bill-proxy`, `e-invoice-proxy`, `whatsapp-dispatch`, `gemini-ocr-extract`, `razorpay-webhook`
│   └── migrations/                    # Incremental SQL migrations (`0001`–`0006`)
├── tests/
│   ├── security/                      # Edge Function auth, SSRF, vault, RLS & Staff redaction tests
│   └── unit/                          # GST, E-Invoice/EWB, Soot units, UI/UX audit, uPVC CAD/PDF & Workshop tests
├── UI_UX_AUDIT_REPORT.md              # Full web + real-Android UI/UX audit report & verification log
├── tsconfig.json                      # TypeScript settings
├── vite.config.ts                     # Vite 8 configuration (port 3000 & manualChunks)
└── src/
    ├── main.tsx                       # React application root
    ├── App.tsx                        # Workspace state, cloud hydration, sync queue & routing
    ├── index.css                      # Tailwind v4 setup & @media print rules
    ├── context/
    │   ├── AuthContext.tsx            # Cloud org/session auth & Local multi-account provider
    │   └── LanguageContext.tsx        # English / Hindi i18n provider
    ├── core/                          # Shared GST & tenancy core modules
    ├── data/
    │   └── initialData.ts             # UPVC typologies, profile brands & baseline rates
    ├── modules/                       # Vertical domain modules (`upvc`, `wooden-doors`, `interiors-services`)
    ├── services/
    │   ├── gstVaultService.ts         # Encrypted server-side GSP credential status/save client
    │   ├── mediaStorageService.ts     # Supabase Storage logo & avatar uploader
    │   └── supabaseService.ts         # Org-scoped Cloud CRUD, portal RPCs & team/branch management
    ├── types/
    │   └── index.ts                   # Domain TypeScript interfaces
    ├── utils/
    │   ├── calculations.ts            # Minor-unit paise math, quote/invoice totals, cut-list & industry presets
    │   ├── caReports.ts               # GSTR-1, E-Invoice, HSN Table 12, ITC, Expenses & Bank CSV utils
    │   ├── eInvoiceService.ts         # NIC e-Invoice JSON v1.1 payload builder & validator
    │   ├── elevationSvg.ts            # Standalone SVG CAD generator for print exports
    │   ├── ewayBillService.ts         # NIC v1.04 E-Way Bill JSON & GSP proxy client
    │   ├── gstLookup.ts               # Indian GSTIN, checksum, Place of Supply & HSN utilities
    │   ├── language.ts                # Translation dictionary (EN / HI)
    │   ├── pdfShare.ts                # Client-side PDF export, WhatsApp Web & Cloud API dispatch
    │   ├── printDocument.ts           # Print/PDF dispatcher, filename builder & HTML templates
    │   ├── qrSvg.ts                   # Pure-TS ISO 18004 QR SVG generator (IRP & UPI QR)
    │   ├── storage.ts                 # User-scoped localStorage persistence
    │   ├── supabaseClient.ts          # Initialized Supabase client helper
    │   ├── syncQueue.ts               # Offline cloud mutation queue helpers
    │   ├── theme.ts                   # Light / Dark theme persistence
    │   └── workshopUtils.ts           # 1D 6m bar nesting optimizer, Rule 55 challans, warranty & margins
    └── components/
        ├── auth/                      # Login/Signup (`AuthScreen`) & Pending/Suspended gate
        ├── diagram/                   # Parametric SVG CAD elevations & thumbnails
        ├── layout/                    # Persistent Header & Sidebar navigation
        ├── modals/                    # Customer, Cut-List, EWB, Notes, Invoice Detail, Print & Workspace Mode modals
        ├── quotation/                 # Configurator, LivePricingCard, ProductSelector & SummaryBar
        └── views/                     # Dashboard, Builder, Workshop, Public Portal, Invoices, CRM, Rates, Reports, Settings & Admin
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
   * Run [`supabase_schema.sql`](supabase_schema.sql) followed by the migrations in [`supabase/migrations/`](supabase/migrations/) (`0001`–`0007`) in your **Supabase SQL Editor** to create tables, multi-tenant org/RBAC policies, encrypted GST vault, workshop tables, public portal RPCs, subscription billing, customer mobile/dedup triggers, and storage buckets.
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
* `npm test` — Runs the full unit and security test suite (`tests/unit/*.test.ts` and `tests/security/*.test.ts`).
* `npm run cap:sync` — Builds `dist/`, syncs assets/plugins to `android/`, and pins AGP `9.0.0` via [`scripts/patch-android-agp.mjs`](scripts/patch-android-agp.mjs).
* `npm run cap:open` — Opens the native Android project in Android Studio (`npx cap open android`).

---

## 📄 Documentation

* Beginner-friendly, step-by-step operations manual (PDF): [uPVC_Craft_Pro_User_Guide.pdf](docs/uPVC_Craft_Pro_User_Guide.pdf)
* Detailed technical architecture, cut-list math, GST rules, and SVG geometry: [architecture.md](architecture.md)
* Production error monitoring, Sentry, Edge tracing & Android crash bridge: [ERROR_MONITORING_IMPLEMENTATION.md](ERROR_MONITORING_IMPLEMENTATION.md)
* Release history and detailed fix log: [CHANGELOG.md](CHANGELOG.md)
