# uPVC Craft Pro — Phase 3 Roadmap & TODO

> **Status Overview:**
> - **Phase 1 (Completed):** Multi-tenant Supabase schema & RLS, cloud/local auth (`AuthContext`), user-scoped storage, custom ₹/sq.ft & fixed unit pricing.
> - **Phase 2 (Completed):** In-app Super Admin Console (`AdminPanelView`), pending/suspended status gate (`AccountStatusScreen`), workshop onboarding checklist, custom uPVC Profile Brands manager, selectable print dimension units (`in`, `mm`, `ft`, `in + mm`, `all`), `{DocNo}_{Customer}.pdf` export, and WhatsApp PDF sharing.

---

## Phase 3 Requirements

### 3.1 Team Accounts & Granular Role-Based Access (RBAC)
- [ ] Introduce `organization_id` / `shop_id` tenant grouping so multiple staff members can share one shop's customers, quotations, invoices, and rate sheets.
- [ ] Add Shop Owner **Team Management** tab in Settings to invite/deactivate staff by email.
- [ ] Add scoped workshop roles:
  - `shop_owner` — Full access, bank/UPI settings, delete permissions, team management.
  - `estimator` — Create/edit customers & quotations, view rate sheet, share PDFs.
  - `accountant` — Manage invoices, record payments, GST reports.
  - `workshop_operator` — Read-only access to **Workshop Slip**, **Cut-List Optimizer**, and fabrication stage toggles (no pricing/rate visibility).
- [ ] Update PostgreSQL RLS policies (`supabase_schema.sql`) to scope shared data via `shop_id` instead of single `auth.uid() = user_id`.

### 3.2 Supabase Storage for Logos & Avatars (Media Offloading)
- [ ] Create Supabase Storage buckets (`company-logos`, `user-avatars`) with tenant-scoped storage policies.
- [ ] Compress & upload uploaded Company Logos and Profile Photos to Supabase Storage instead of storing base64 Data URLs inside `business_profile` / `localStorage`.
- [ ] Add image CORS handling so external storage URLs render reliably inside client-side PDF generation (`html2canvas` / `jspdf`).

### 3.3 WhatsApp Cloud API & Payment Gateway Automation
- [ ] **Server-side PDF WhatsApp Dispatch:** Add a Supabase Edge Function / Express endpoint calling Meta WhatsApp Business Cloud API so Desktop & Mobile users can send attached PDF quotations/invoices directly without manual chat attachment.
- [ ] **Dynamic UPI / Razorpay Payment Links:** Embed clickable payment links alongside QR codes on invoices and auto-record confirmed payments into `invoice_payments` via webhook.

### 3.4 Customer Share Links & Digital Quote Approval
- [ ] Generate secure shareable read-only quotation links (`/quote/:token`) so clients can view CAD elevations, specifications, and PDF breakdown online.
- [ ] Add **1-Click Approve Quote** button on the client portal link that automatically updates quotation status from `sent` → `confirmed` and notifies the shop dashboard.
- [ ] Track quotation revision history (`QUO-2026-100-R1`, `R2`) instead of overwriting previous customer negotiations.

### 3.5 Extrusion Stock, Bar Nesting Optimization & Reports
- [ ] **1D Bar Cutting Optimizer (6m Stock Nesting):** Group 45° frame/sash cut lengths across an order into 6000mm (or 5800mm) standard uPVC profile bars and compute exact offcut scrap %.
- [ ] **Inventory Tracking:** Track stock of uPVC profile sticks (by brand/foil), GI reinforcement sections, glass sheets, and hardware sets with low-stock alerts.
- [ ] **Monthly GSTR-1 / Sales Summary Export:** Export CSV / Excel sales & GST summaries (B2B GSTIN invoices vs B2C, CGST/SGST/IGST totals) for CA / tax filing.

### 3.6 SaaS Admin Enhancements & Plan Controls
- [ ] Add subscription tier, expiry date, and per-shop usage limits (max quotes/month or seat count) inside **Admin Console** (`AdminPanelView.tsx`).
- [ ] Add one-click Admin toggle UI for **Require Admin Approval vs Instant Active** stored in an `app_platform_config` table (replacing manual SQL snippets).
- [ ] Add **Global Default Rate Book / Profile Brand Presets** managed by `super_admin` for newly onboarded workshops.

### 3.7 Testing, Reliability & Performance Optimization
- [ ] Add automated unit tests (Vitest) for `src/utils/calculations.ts`, `src/utils/gstLookup.ts`, dimension conversions (`in`/`mm`/`ft`), and cut-list formulas.
- [ ] Add offline-to-cloud sync queue & conflict indicators when edits are made without internet connectivity.
- [ ] Configure Vite code-splitting (`manualChunks` in `vite.config.ts`) to keep initial main JS bundle under 500 KB.
- [ ] **(Optional — Enterprise On-Premises / Option B in [`architecture.md`](architecture.md)):** Build standalone Express/Prisma REST backend (`/api/v1`) and `docker-compose.yml` for self-hosted factory servers.
