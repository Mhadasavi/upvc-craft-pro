# uPVC Craft Pro — Remaining Scope, Compliance & Operations Review Document

**Prepared For:** Product Manager (PM), Business Analyst (BA), and Chartered Accountant (CA) / GST Advisor  
**Prepared On:** 12 December 2026  
**Codebase Reference:** `uPVC Craft Pro — uPVC Quotation & GST Billing` (Multi-Tenant SaaS Web App)  
**Document Purpose:** Provide full context on **what is already built**, **what remains**, **why each remaining item matters legally or operationally**, and **specific decisions/sign-offs needed** before Phase 2/3 development.

> **Disclaimer for CA / Compliance Reviewers:** This is a product & technical specification document, not tax or legal advice. Every tax classification, HSN/SAC mapping, GST rate, E-Invoicing / E-Way Bill rule, and return export format described below should be validated by a practising GST professional against current CBIC notifications before commercial rollout across multiple fabricators.

---

## 1. Business & Product Context (For Reviewers)

### 1.1 Primary Operating Model
- **Core Business:** uPVC & Aluminium door/window **manufacturing (fabrication) + site installation**.
- **Physical Workflow:** Raw materials (6-meter uPVC extrusion profiles, glass sheets, GI steel reinforcement, hardware, mosquito mesh, gaskets) are purchased from suppliers → cut, welded, assembled, and glazed at the workshop → transported to the customer's building site → installed and handed over.
- **Commercial Scale Vision:** Built primarily for a **single-owner workshop** today, while being designed as a **multi-tenant SaaS application** that will be distributed to multiple uPVC/aluminium fabricator shop owners across India (who may operate under different GST schemes, turnover brackets, and state rules).

### 1.2 Technical Architecture Snapshot
- **Frontend:** React + TypeScript + Vite SPA with offline-first `localStorage` caching and multi-user tenant isolation.
- **Backend / Cloud DB:** Supabase PostgreSQL with Row-Level Security (`auth.uid() = user_id`), plus Supabase Edge Functions (`eway-bill-proxy`).
- **Document Output:** HTML templates, native browser print (with exact graphic/color retention), direct A4 PDF download (`html2canvas` + `jsPDF`), WhatsApp sharing, and UTF-8 BOM CSV exports for CA tools.

---

## 2. Baseline: What Is Already Implemented (Phase 1 Complete)

Reviewers do **not** need to re-request the following capabilities — they are already implemented and compiling cleanly in the current build:

| Module | What Exists Today in the App | Key Files |
|---|---|---|
| **Multi-Shop Tax Setup** | Shop registration scheme (`Regular Taxpayer`, `Composition Dealer`, `Unregistered`), optional `E-Invoicing (IRN & QR)` toggle, Credit/Debit Note prefixes & sequences, shop GSTIN + PIN + Bank/UPI + separate print logo. | `SettingsView.tsx`, `types/index.ts` |
| **Parametric Quotation & Workshop Cut-List** | 17 window/door/ventilator typologies (`in`/`mm`/`ft`), live SVG elevation diagrams, hardware/glass/mesh packages, `auto` / `custom_sqft` / `fixed_unit` pricing, extra charges, auto/manual round-off, plus theoretical **Fabrication Cut-List & 6m Stick Estimator**. | `NewQuotationBuilder.tsx`, `CutListModal.tsx` |
| **Multi-Rate GST Invoice Engine** | Per-item **HSN/SAC**, per-item **GST Slab** (`0%`, `5%`, `12%`, `18%`, `28%`, `Exempt`, `Nil`, `Non-GST`), **Tax-Exclusive vs. Tax-Inclusive** pricing mode, **Item-Level Discount** (`%` or `₹`), **Bill-Level Discount** (`%` or `₹` proportionately allocated across tax slabs), `CGST+SGST` vs. `IGST` with plain-language Place-of-Supply reason banner, CBIC Rule 46 16-char validation, frozen `taxSnapshot` on issued bills. | `CreateInvoiceView.tsx`, `calculations.ts` |
| **Document Types & Lifecycle** | Automatically switches between **Tax Invoice** (`Regular`), **Bill of Supply** (`Composition` / all-exempt, zero GST collected), and **Commercial Bill** (`Unregistered`). Supports **`Draft`**, **`Issued` (`pending`/`partially_paid`/`paid`)**, and **`Cancelled`** states, with both **Cancel (with reason)** and **Delete** options plus local **Audit Trail** logging. | `InvoicesView.tsx`, `printDocument.ts`, `App.tsx` |
| **Credit Notes & Debit Notes** | Issue GST **Credit Notes** (sales return, rate reduction, post-sale discount) and **Debit Notes** (under-billing, extra charges) linked to original invoices; auto-adjusts customer balance due, printable HTML note slip, and updates CA summary liability. | `CreateNoteModal.tsx`, `printDocument.ts` |
| **E-Way Bill Integration** | NIC v1.04 JSON download (`EWB_xxx.json`), **Part-A Slip Only** vs **Combined Part-A + Part-B**, **Sub-Supply Type** (`Supply`, `Job Work`, `SKD/CKD`, `Own Use`, `Export`), **Ship-To GSTIN**, **Delivery Date**, 180-day invoice age warning, Printable Form GST EWB-01 slip (`View / Print EWB Slip`), and configurable Supabase Edge Proxy (`Sandbox` / `ClearTax` / `Masters India` / `Custom`). | `ewayBillService.ts`, `GenerateEWayBillModal.tsx`, `supabase/functions/eway-bill-proxy/index.ts` |
| **CA Reports v2 & ITC Ledger** | Period presets (`This Month`, `Last Month`, `Quarter`, `FY`, `All`, `Custom`). Includes **Rate-Wise GST Breakup CSV**, **GSTR-1 Outward Sales CSV (rate-split rows)**, **HSN/SAC Table 12 Summary CSV**, **Vendor Purchase Bills & ITC Ledger CRUD + GSTR-3B Net Liability**, **Credit/Debit Notes CSV**, **E-Way Bill Register CSV**, **Payment Receipts CSV**, **Party Receivables & Ageing (`0-30 / 31-60 / 61-90 / 90+`) CSV**, **Audit Trail CSV**, A4 CA Audit PDF, and explicit *"Return Preparation Export — Not a Filed Return"* disclaimers. | `ReportsView.tsx`, `caReports.ts` |
| **Data Portability** | Full JSON Backup Export & JSON Backup Restore inside Settings. | `storage.ts`, `SettingsView.tsx` |

---

## 3. Immediate Pre-Production Actions (Already Built — Waiting on Setup / CA Check)

Before external users go live on cloud sync and portal integrations:

1. **Apply Updated Cloud SQL Schema:** Execute `supabase_schema.sql` updates (`purchase_entries`, `credit_debit_notes`, `invoices_status_check` allowing `'draft'`, and E-Way Bill columns) in the Supabase Dashboard SQL Editor.
2. **E-Invoicing Status Verification & Multi-Tenant SaaS Configurability (`Setup-1` Resolved for SaaS):** Checking the owner's GSTIN on `einvoice1.gst.gov.in` returned:  
   > *"This taxpayer is enabled VOLUNTORILY for e-Invoicing as his/her Aggregate Annual Turnover (AATO) is less than Rs 5 Crores."*  
   - **Owner Business Action:** Founder will confirm with CA whether to keep or deactivate voluntary e-invoicing for their own GSTIN.
   - **SaaS Product Decision (Confirmed):** Because different fabricator tenants operate under different GST schemes, turnovers, and portal statuses, the SaaS app provides **all** E-Invoicing options to end users (`Not Applicable / Disabled`, `Voluntary Enabled (AATO < ₹5 Cr)`, `Mandatory (AATO ≥ ₹5 Cr)`), automatic B2B/SEZ/Export vs. B2C filtering, `Flexible` vs. `Strict` IRN enforcement, optional B2C UPI payment QR, manual IRN/Signed QR entry, and free NIC e-Invoice JSON (`v1.1`) offline export.
3. **E-Way Bill API Deployment Choice (PM / Founder Decision):** Decide whether each distributed shop will bring their own GSP API credentials + NIC API Sub-User, or whether the SaaS owner will host a shared/master GSP reseller account inside `supabase/functions/eway-bill-proxy`. *(Note: Free NIC JSON bulk upload on `ewaybillgst.gov.in` works immediately without any GSP subscription).*

---

## 4. Remaining Items — Detailed Specification for PM / BA / CA Review

Remaining work is grouped into three logical tracks:
- **Track A:** Remaining GST Compliance & Commercial Billing Polish *(High / Medium Priority)*
- **Track B:** Fabrication Workshop Operations, Challans & Inventory *(Core Competitive Differentiator)*
- **Track C:** Accounting Depth & Multi-User Scale *(Future Phase)*

---

### Track A — Remaining GST Compliance & Commercial Polish

#### A1. E-Invoicing Configurability, NIC JSON & Live IRP / GSP API Integration
- **What Is Built (Phase 1.5 SaaS Options):**
  - Multi-mode **E-Invoicing Setup** per shop (`Disabled / Not Applicable`, `Voluntary Enabled (< ₹5 Cr)`, `Mandatory (≥ ₹5 Cr)`) with direct `einvoice1.gst.gov.in` GSTIN status lookup link.
  - Automatic transaction-level applicability filtering (**B2B, SEZ, Export** vs. auto-skipped **B2C**, Composition Bills of Supply, and Unregistered Commercial Bills).
  - Tenant-selectable workflow (`Manual IRN / Ack / SignedQRCode`, `NIC Offline JSON v1.1 Export`, `Live GSP API`) and enforcement policy (`Flexible` warn-only vs. `Strict` block without IRN), plus optional **B2C UPI Scan & Pay QR**.
  - Statutory **e-Invoice (IRN / Ack / Signed QR)** rendering across all 3 invoice print templates (`standard`, `compact`, `premium`) without ever fabricating fake QR codes.
- **Remaining Live API Scope (Phase 2):**
  1. New Supabase Edge Function `einvoice-proxy` (supporting Sandbox / ClearTax / Masters India IRP endpoints, idempotent `DocNo` retries, and secret redaction).
  2. Live 1-click IRP generation & 24-hour IRP cancellation (`IRN Pending` → `IRN Generated` / `Failed` → `Cancelled`) + optional **2-in-1 E-Invoice + E-Way Bill** call when consignment > ₹50,000.
  3. Dedicated **E-Invoice Register & CSV** tab in CA Reports (GSTR-1 CSV already includes `IRN` & `E-Invoice Status` columns).
- **Questions for CA / PM:**
  - *CA:* Confirm if any specific state/trade cases require overriding default B2C exclusion or Credit/Debit Note IRN handling.
  - *PM:* Prioritize `einvoice-proxy` Edge Function alongside `Setup-2` GSP reseller decision.

#### A2. Product Catalog Master (`ProductsRatesView` Upgrade: SKU, Item Type, UQC & Default Tax)
- **Business Context:** Currently `ProductsRatesView` stores typology name, category, and `baseRatePerSqFt`. HSN/SAC defaults sit globally in Invoice Settings (`39252000`), and users pick item-level GST rates manually on invoice lines.
- **Why It Matters:** A distributed uPVC/aluminium app handles finished windows, standalone glass panes, hardware spares (rollers, handles, mesh), raw extrusion bars, and installation/repair services — each potentially having a distinct **SKU**, **UQC** (`SQF`, `NOS`, `MTR`, `KGS`, `SET`), **HSN/SAC**, and **GST rate** with historical effective dates.
- **Proposed Scope:**
  1. Extend `RateSheetItem` into a full Item & Service Master: `sku`, `itemType` (`finished_goods` | `raw_material` | `service` | `charge`), `defaultHsnSac`, `defaultGstRate`, `defaultTaxCategory`, `uqc`, `defaultPricingMode`, and `effectiveFrom` date.
  2. Allow users to add custom non-typology items to the catalog (e.g., `"Toughened Glass 5mm"`, `"SS 304 Mosquito Mesh"`, `"Site Installation Service SAC 9954"`).
  3. Auto-populate HSN, UQC, GST %, and Tax Category when selected in `CreateInvoiceView` and `NewQuotationBuilder`.
- **Questions for CA / BA:**
  - *CA:* Which UQC codes should be standard for uPVC/aluminium billing (`SQF` vs `SQM` vs `NOS` for windows, `OTH` for installation)?
  - *BA:* Should fabricators be allowed to create ad-hoc line items not in the catalog, or auto-save custom items to the master?

#### A3. Customer Master Enhancements (Multi-Site Addresses, Customer Classification & Credit Terms)
- **Business Context:** Currently each `Customer` has one billing address, one shipping address (`sameAsBilling` flag), and `customerType` exists in TypeScript types without a dedicated management UI in `CustomersView` / `CustomerModal`.
- **Why It Matters:** Builders, contractors, and repeat residential clients frequently place orders across **multiple construction sites/projects** under the same legal company & GSTIN. Different project sites can even be in different states (affecting `Place of Supply` and `IGST` vs `CGST+SGST`), and B2B vs `SEZ` / `Composition` / `Export` buyers require distinct GSTR-1 handling.
- **Proposed Scope:**
  1. Add Customer Classification dropdown (`Registered Regular`, `Registered Composition`, `Unregistered / Consumer`, `SEZ Unit / Developer`, `Export`) with automatic GSTR-1 & IGST rules (e.g., SEZ defaults to Inter-State IGST).
  2. Support an array of **Saved Project / Delivery Sites** per customer (Site Label, Address, City, State, 6-digit PIN Code, optional Site/Ship-To GSTIN) selectable with 1 click in Step 1 of Quotations & Invoices.
  3. Add commercial controls: `creditLimit`, `paymentTermsDays`, `openingBalance`, and `gstinVerifiedAt` timestamp/source note.
- **Questions for BA / CA:**
  - *BA:* Should `openingBalance` factor into the **Party-Wise Receivables** report in CA Reports?
  - *CA:* For SEZ supplies ("with payment of tax" vs "without payment under LUT"), do any target shop owners supply to SEZ projects needing LUT endorsement on the invoice?

#### A4. Quotation Builder Parity & Service / Composite Supply Distinction
- **Business Context:** Per-item GST slabs, Inclusive/Exclusive pricing toggle, Item Discounts, and Bill-Level Discounts are currently live inside **Invoice Builder (`CreateInvoiceView`)**, whereas **Quotation Builder (`NewQuotationBuilder`)** still computes a single global `gstRate` across all items.
- **Why It Matters:** Salespeople/owners negotiating quotes often give a **10% discount** or quote an **"all-inclusive GST rate per sq.ft"** during estimation. When converting that Quotation → Invoice (`handleFinalizeInvoice`), itemized discounts and tax rates should carry over cleanly with zero manual re-entry.
- **Proposed Scope:**
  1. Add per-item & bill-level discount (`%` or `₹`) and Exclusive/Inclusive GST rate toggle to `NewQuotationBuilder` and `PrintQuoteModal`.
  2. Add clear Supply Nature tag on Quotations/Invoices: **Supply of Fabricated Windows (Goods)** vs **Composite Goods + Installation** vs **Pure Installation / Repair Service (SAC 9954xx)**.
- **Questions for CA:**
  - *CA:* When the workshop supplies & installs custom uPVC windows at a customer site under one contract rate, should the recommended default be **Composite Supply of Goods (`HSN 39252000`)** with installation included, OR split line-items (**Goods HSN 39252000** + **Installation Service SAC 9954xx**)? Does either qualify as a Works Contract (immovable property / 18% SAC 9954) in specific commercial projects?

#### A5. Purchase ITC Ledger Depth (Multi-Line Bills, Vendor Payments & GSTR-2B Reconciliation)
- **Business Context:** Currently `PurchaseEntry` records one summary row per supplier bill (1 HSN, 1 GST slab, `itcEligible: true/false`).
- **Why It Matters:** Real supplier invoices (from profile extruders like Kommerling/Deceuninck or glass distributors) often contain mixed HSNs/rates on one bill, may be paid in installments (`Vendor Payables`), and **CA reconciliation requires tracking whether a bill actually appeared in the portal GSTR-2B before claiming Input Tax Credit** (Section 16(2)(aa) & Section 17(5) blocked credits).
- **Proposed Scope:**
  1. Optional multi-line items inside Purchase Bills (allowing mixed HSN & GST slabs per supplier invoice).
  2. **Supplier / Vendor Master** + payment tracking (`Unpaid`, `Partially Paid`, `Paid`) to see Vendor Payables alongside Customer Receivables.
  3. **GSTR-2B Reconciliation Status** per purchase bill: `Pending Verification`, `Matched in GSTR-2B (Eligible)`, `Mismatch / Missing in 2B (Hold ITC)`, `Ineligible / Blocked u/s 17(5)`. Filter CA GSTR-3B Net Liability calculation cleanly by reconciliation status.
- **Questions for CA:**
  - *CA:* Should the app default net GSTR-3B ITC totals to **only `Matched in GSTR-2B` bills**, or show two columns: *"Books ITC (All Recorded)"* vs *"Claimable ITC (GSTR-2B Verified)"*?

#### A6. Multi-Invoice Payment Allocation, Receipt Vouchers & Advance Tax Option
- **Business Context:** Payments currently attach inside one specific invoice (`UPI`, `NEFT`, `Cash`, `Cheque`).
- **Why It Matters:** Builders/contractors often send one lump-sum RTGS/cheque (e.g., ₹2,00,000) settling 3 separate invoices at once, or pay via **Card / POS**, or pay an advance *before* an invoice exists. Furthermore, while advances for **goods** do not attract GST on receipt (`Notification 66/2017-CT`), advances for **pure services** legally require a **GST Receipt Voucher** (`GSTR-1 Table 11`).
- **Proposed Scope:**
  1. Add `Card` payment mode alongside `UPI / NEFT / Cash / Cheque`.
  2. **Customer Payment & Multi-Invoice Allocation** modal: enter one receipt amount and allocate portions across multiple open invoices (or store unapplied customer advance credit).
  3. Printable **Official Payment Receipt Voucher PDF**, with an optional toggle: *"Advance for Pure Service (Track for GSTR-1 Table 11 Receipt Voucher)"*.

#### A7. Configurable Issued-Invoice Edit Lock Policy
- **Business Context:** Right now, an owner can both edit an issued invoice (`CreateInvoiceView` edit mode, updating `taxSnapshot` with an audit log) AND choose between **Cancel (with reason)** or **Delete**.
- **Why It Matters:** For strict CA audit compliance (especially once GST returns are filed for a month), editing an already-issued tax invoice silently changes prior-month liability unless blocked.
- **Proposed Scope:**
  - Add a Business Settings preference:
    - **Flexible Single-Owner Mode** *(current default)*: Drafts + unfiled invoices editable; Audit Trail tracks edits.
    - **Strict CA Audit Lock Mode**: Once an invoice moves from `Draft` → `Issued` (or after period lock date), line items/GST/buyer are locked read-only; only Payments, E-Way Bill Part-B vehicle updates, **Cancel (with reason)**, or **Credit/Debit Notes** are allowed.

---

### Track B — Fabrication Workshop Operations, Challans & Inventory *(Core Differentiator)*

#### B1. Delivery Challans (`CGST Rule 55`) & Non-Sale Movements
- **Business Context:** Fabricators frequently transport finished windows to a customer site in batches for installation *before* raising the final Tax Invoice, or send glass/frames out for toughening/coating (**Job Work**), or move exhibition samples. Sending goods without a Tax Invoice or **Delivery Challan** is a compliance risk during road transit checks.
- **Proposed Scope:**
  1. New **Delivery Challan** document type with unique FY series (`DC-26-27-001`) and print/PDF template.
  2. Movement reasons: `Supply on Approval / Installation Batches`, `Job Work`, `Warranty Replacement`, `Own Branch / Exhibition`, `Return`.
  3. Direct **1-click link from Delivery Challan → E-Way Bill JSON / GSP API** and **Convert Challan(s) → Final Tax Invoice** (preventing double billing of partially delivered batches).
- **Questions for CA:**
  - *CA:* In this state, how does the CA prefer handling batched site deliveries before handover — issue Tax Invoice upfront on dispatch, or move goods on Delivery Challan and consolidate into one Tax Invoice upon installation?

#### B2. Site Measurements, Order → Job Cards & Installation Tracker
- **Business Context:** Right now the app jumps directly from `Quotation` → `Cut-List (calculated on the fly)` → `Invoice`. Payment status (`paid` / `pending`) is the only indicator, which doesn't tell the workshop whether a window has been cut, welded, glazed, or installed!
- **Proposed Scope:**
  1. **Site Measurement Log:** Opening-by-opening site measurements, room tags, site photos/notes, and revision history prior to quotation lock.
  2. **Confirmed Sales Order & Fabrication Job Card:** Convert an approved Quotation into a locked Job Card (`JOB-26-27-001`) with operational stages:  
     `Measured` → `Order Confirmed (Advance)` → `Cutting` → `Welding & Reinforcement` → `Glazing & Hardware` → `QC Passed` → `Dispatched` → `Installed & Client Sign-off`.
  3. Decouple **Production / Installation Status** cleanly from **Billing / Payment Status** (an invoice being `Paid` does not mean installation is finished, and vice versa).

#### B3. Raw Material Inventory, 6m Bar Wastage & Job Profitability Costing
- **Business Context:** Raw uPVC profiles arrive in standard **6-meter (5800mm–6000mm usable) extrusion sticks**. Poor off-cut management directly erodes fabricator profit margins, yet Purchase Bills currently do not update workshop stock.
- **Proposed Scope:**
  1. **Raw Material Stock Master:** Track quantities (separately from purchase cost & selling value!) for uPVC profile series (Outer Frame, Sash, Mullion, Glazing Bead), glass panes (sq.ft), GI reinforcement, handles/locks/rollers, mesh, and gaskets.
  2. **Stock Movements:** Inward Stock receipt (linked to Vendor Purchase Bills) → Material Issue to Job Card → Usable Off-Cut Return vs Scrap/Wastage log → Low-Stock alerts.
  3. **1D Linear Cut Optimization & Wastage Report:** Group cuts across an entire Job Card to minimize leftover off-cuts on 6m sticks.
  4. **Estimated vs. Actual Job Profitability:** Compare Quoted Value vs. Actual Consumed Profile/Glass/Hardware + Labour + Wastage. *(Clearly labeled as operational estimate if indirect overheads like electricity/rent are not entered).*
- **Questions for CA / BA:**
  - *CA:* For inventory valuation at year-end, should costing track **Weighted Average** or **FIFO**?

#### B4. Warranty & Post-Installation Service Tickets
- **Business Context:** Quotations promise a **10-year profile warranty** and **1-year hardware warranty**, but there is no tracking of actual installation date or service visits.
- **Proposed Scope:** Store handover/warranty start date per Job/Invoice, log service requests, and tag visits as **Free Warranty Replacement** (check if Delivery Challan needed) vs **Chargeable Repair** (creates GST Tax Invoice).

---

### Track C — Accounting Depth & Multi-User Scale *(Future Phase)*

| Item | Description & Why Deferred to Later |
|---|---|
| **Non-GST Expenses, Day Book & Cash/Bank Book** | Track workshop rent, electricity, wages, conveyance, and daily cash/bank opening-closing balances so owners get true net business profit beyond GST reports. |
| **Bank Reconciliation** | Import bank CSV statements and match against customer Payment Receipts & vendor payouts. |
| **Multi-GSTIN / Multi-Branch Support** | Allow one SaaS owner account to hold separate GST registrations across different states (each maintaining isolated Tax Invoice sequences and GSTR exports). |
| **Granular Staff RBAC Permissions** | Separate logins for `Billing Operator`, `Workshop Supervisor`, `Inventory Keeper`, and `Read-Only CA Access` (skipped while single-owner operated). |

---

## 5. Pre-Distribution SaaS Compliance Checklist (For Multi-Shop Rollout)

Before distributing this software commercially to external uPVC/aluminium fabricators:
- [ ] **CA Review Complete:** Tax categories, Bill of Supply layout, Credit/Debit Notes, Discounts, and Place of Supply logic signed off.
- [ ] **Reconciliation Test Run:** Run 1 full sample month of invoices, Credit Notes, Purchase Bills, and E-Way Bills through the app CSVs and reconcile totals to a CA-prepared GSTR-1 & GSTR-3B return.
- [ ] **Period-Lock Policy Confirmed:** Decide default Draft vs. Issued locking behavior for external shops.
- [ ] **Cloud DB Security & Audit Trail:** Migrate local `AuditEvent` storage to a dedicated Supabase `audit_events` PostgreSQL table with append-only policy.
- [ ] **SaaS EWB / IRP Distribution Model Decided:** Each shop uses own GSP credentials vs. centralized platform GSP reseller plan.

---

## 6. Reviewer Sign-Off Sheet (Please Complete & Return)

| Ref | Topic / Remaining Feature | Priority Recommendation | Reviewer Decision (`Build Next` / `Modify` / `Defer`) | CA / BA / PM Comments |
|---|---|---|---|---|
| **Setup-1** | Voluntary E-Invoicing (IRN) decision on owner GSTIN & SaaS options | SaaS Options Built / Owner CA Pending | Built (SaaS) / CA Check (Owner) | Owner checking own GSTIN with CA; SaaS now provides full user-selectable modes (Disabled / Voluntary / Mandatory), B2B/B2C rules, Strict/Flexible policy, NIC JSON v1.1 export, and IRN/Signed QR print rendering. |
| **Setup-2** | GSP Master Account vs. Shop-Owned Credentials for EWB/IRN | PM Decision | | |
| **A1** | Live E-Invoice IRP API + Signed QR on Invoice PDF | P0/P1 (If IRN Active) | | |
| **A2** | Product Master: SKU, Item Type, UQC & Default HSN/GST % | Built | Built | Added SKU, itemType, UQC, HSN/SAC, default GST/tax category, pricing mode & custom item/service creation in Products & Master Rate Sheet; auto-populates in Invoice & Quotation builders. |
| **A3** | Multi-Site Delivery Addresses & Customer Type UI + SEZ/LUT | Built | Built | Added Customer Type classification UI, Saved Delivery Sites editor/picker, opening balance, credit limit, payment terms & SEZ/Export 0% LUT support + receivables tracking. |
| **A4** | Quotation Builder Tax/Discount Parity & Composite vs. Works Contract rule | Built | Built | Added per-item HSN/GST/tax-inclusive/discount, bill-level discount, Supply Nature classifier (`goods` / `composite_installation` / `service`), and parity conversion into Invoices & PDFs. |
| **A5** | Multi-Line Purchase Bills, Vendor Payables & GSTR-2B Reconciliation Status | Built | Built | Added Vendor Directory, Multi-Line mixed-HSN/rate purchase bills, GSTR-2B status (`Books ITC` vs `Claimable 2B ITC`), and vendor payment/payable tracking. |
| **A6** | Multi-Invoice Payment Allocation + Receipt Voucher PDF (`Card` mode) | Built | Built | Added `Card` payment mode, Multi-Invoice FIFO/manual allocation & unapplied advance modal, GSTR-1 Table 11 Service Advance flag, and printable Official Receipt Voucher PDF. |
| **A7** | Strict Issued-Invoice Edit Lock (Credit/Debit Note only after issue) | Built | Built | Added `Flexible` vs `Strict CA Audit Lock` policy + GST Period Lock Date in Settings, enforced in Invoice list, Detail modal, and Create/Edit Invoice wizard. |
| **B1** | Delivery Challan (`Rule 55`) + Batched Delivery → Consolidated Invoice | P1 (Workshop) | | |
| **B2** | Site Measurements + Fabrication Job Cards + Installation Status Tracker | P1 (Workshop) | | |
| **B3** | Raw Material Stock (6m bars, glass, hardware) + Wastage + Job Margin | P1 (Workshop) | | |
| **B4** | Warranty Tracking & Service Tickets | P2 | | |
| **C1** | Expenses, Day/Cash/Bank Book, Bank Reco, Multi-GSTIN, Staff Roles | P2 (Later) | | |
