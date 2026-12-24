# uPVC Craft Pro — Full UI/UX Audit, Repair & Real-Device Verification Report

**Date:** 2026-12-24  
**Auditor Role:** Senior Product Designer, Mobile UX Researcher, React Frontend Engineer, Accessibility Specialist & Android QA Engineer  
**Repositories Inspected:**
- Active Workspace: `C:\Users\uchau\antigravity\uPVC-Craft-Pro---UPVC-Quotation-&-Billing`
- Git / Vite / Android Mirror: `D:\study\Repo\upvc-craft-pro` (branch `sprint-4` @ `daf1f21`, preserving uncommitted `CHANGELOG.md` and `supabase/functions/gemini-ocr-extract/handler.ts`)

**Test Environments:**
1. **Web Browser:** `http://localhost:3000/` (Vite `8.3.4` + React `19.0.1`), tested across **Desktop (`1440×900`)** and **Mobile (`390×844`)** viewports in Light & Dark modes, EN/HI languages, Workshop Pro & Quick Shop modes.
2. **Physical Android Device:** `10BE3U0EAE000CP` (model `I2220` / Android `16` / SDK `36`, `1260×2800` @ `480dpi`, `com.upvccraftpro.app` v1.0 Capacitor `9.2.1`), tested via ADB (`screencap`, `uiautomator dump`, touch navigation, hardware Back key).

---

## 1. Executive Summary

### Baseline Verdict
The core domain workflows—parametric CAD elevations, multi-unit `soot` dimensions, multi-rate GST invoices, Workshop Pro vs. Quick Shop modes, offline sync queuing, and E-Signature/Lead CRM—are functionally rich, and **0 JavaScript runtime/console errors** were observed in the browser. However, **real-device (`1260×2800`) and responsive browser (`390×844` & `1440×900`) testing** uncovered several high-impact layout, navigation, SVG typography, and accessibility issues that directly hurt daily shop-floor usability:

- **Mobile Top Header Crowding (`Critical`):** Putting 7 interactive controls (`Synced`, Search, `EN` language, Dark Mode, Notification Bell, `RP` Avatar, Sign Out) on a single 64px mobile header crushes every page title down to 1–2 characters (`D...`, `N...`, `In...`, `C...`, `Q...`) on the real phone (`1260×2800`) and overlaps the Hamburger menu icon with the `Synced` pill at `390px` web width.
- **Desktop Header Right-Edge Clipping (`High`):** At `1440×900`, the fixed `w-72` Search bar + full `Standard Fab Rate Sheet: ACTIVE (INR ₹)` pill + `English EN` + owner name + `ADMIN` badge pushes `Ramesh Patel`, `ADMIN`, and `Sign Out` off the right edge of `<header>`.
- **Mobile Document Horizontal Drift & Wide Table Overflow (`Critical`):** `<main>` lacks `min-w-0` and `html, body` lack `overflow-x: clip`, allowing wide desktop tables (`Quotations` `1160px`, `Invoices` `1057px`, `Products & Rates` `980px`, `QuotationTable` `874px`) to push the page horizontally on mobile (`390px`), leaving a blank left gutter and clipping columns off both desktop (`1024px–1440px`) and phone screens.
- **Filter Bar Border Overflow (`High`):** On both Android (`04_invoices.png`, `06_quotations.png`) and Web Mobile (`step_70_shot_2_mobile_invoices.png`), un-wrapped status filter pills (`All Drafts Partially Paid Paid Cancelled` and `ALL DRAFT SENT CONFIRMED INVOICED`) jut right past their card container borders.
- **CAD SVG Annotation Collisions & Dark-Mode Contrast (`High`):** In `ParametricElevation.tsx` (`15_step2_config_inputs.png`, `16_dark_mode.png`), `SASH 01 (Fixed)` label cards (`96px`) are wider than narrow sash frames and get sliced by `SASH 02`; rotated Height pill `H: 60" (1524 mm)` overflows its `100px` pill rect; panel pills (`P1`, `P2`) touch; and the bottom sill specification caption becomes low-contrast dark grey on dark `#0f172a` in Dark Mode.
- **Nested Scroll & Clipped Proceed Bar in Quote Step 1 (`High`):** Customer cards use `max-h-[460px] overflow-y-auto` on mobile (causing nested scroll trapping), nest buttons inside interactive cards (`role="button"`), and force users to scroll past the entire customer list to reach `"Proceed to Step 2"`.
- **Accessibility & Microcopy Polish (`Medium`):** Numerous form `<label>`s lack `htmlFor`/`id` or `aria-label` attributes; primary buttons repeat `+` next to a `<Plus />` icon (`+ + New Customer`, `+ + Add Item...`); Dashboard toast covers `+ New Quotation`; and `OcrImportModal` lacks `Escape` dismissal.

---

## 2. Complete Screen & Feature Inventory

| # | Route / View / Modal | Key File | Workspace Mode | Audit Status (Web + Android) |
| :- | :--- | :--- | :--- | :--- |
| 1 | Auth Screen (Sign In / Register / Reset / Demo) | `src/components/auth/AuthScreen.tsx` | All | Audited Web Desktop & Code |
| 2 | Account Status Gate (Pending / Suspended) | `src/components/auth/AccountStatusScreen.tsx` | All | Code Inspected (Cloud-gated) |
| 3 | Workspace Mode Chooser Modal | `src/components/modals/WorkspaceModeModal.tsx` | First Launch | Audited Web Desktop & Code |
| 4 | Persistent Header, Search Popover, Notifications & Photo Sheet | `src/components/layout/Header.tsx` | All | Audited Web (Desktop+Mobile) & Android Real Device |
| 5 | Sidebar (Desktop Collapsible) & Mobile Slide-Over Drawer | `src/components/layout/Sidebar.tsx` | Quick (6) / Pro (11) | Audited Web (Desktop+Mobile) & Android Real Device |
| 6 | Mobile Bottom Navigation Bar (4 primary tabs) | `src/components/layout/MobileBottomNav.tsx` | All (`< md`) | Audited Web Mobile & Android Real Device |
| 7 | Dashboard (Onboarding, 4 Quick Mode Cards, KPIs, Workflow, Recent Quotes) | `src/components/views/DashboardView.tsx` | Quick & Pro | Audited Web (Desktop+Mobile) & Android Real Device |
| 8 | New Quotation Builder — Step 1 (Client Picker & Quick Registration) | `src/components/views/NewQuotationBuilder.tsx` | Quick & Pro | Audited Web & Android Real Device |
| 9 | New Quotation Builder — Step 2 (Typologies, Soot Configurator, CAD Studio, Live Pricing, Items Table, Extra Charges) | `NewQuotationBuilder.tsx`, `ProductSelector.tsx`, `ConfigurationForm.tsx`, `ParametricElevation.tsx`, `LivePricingCard.tsx`, `QuotationTable.tsx`, `SummaryBar.tsx` | Quick & Pro | Audited Web (Desktop+Mobile) & Android Real Device |
| 10 | New Quotation Builder — Step 3 (Review, GST, Round-Off & Milestones) | `src/components/views/NewQuotationBuilder.tsx` | Quick & Pro | Audited Web (Desktop+Mobile) |
| 11 | AI Photo / OCR Importer Modal (`Scan Paper / Photo`) | `src/components/modals/OcrImportModal.tsx` | Quick & Pro | Audited Web Desktop & Code |
| 12 | Quotations Directory (Filter, Search, Revisions, Share Link, Portal) | `src/components/views/QuotationsView.tsx` | Pro (Sidebar) | Audited Web (Desktop+Mobile) & Android Real Device |
| 13 | Create & Edit Invoice Wizard (3-Step GST Rule 46, Catalog, HSN, EWB) | `src/components/views/CreateInvoiceView.tsx` | Quick & Pro | Audited Web (Desktop+Mobile) & Android Real Device |
| 14 | Invoices & Payments Ledger + Credit/Debit Notes | `src/components/views/InvoicesView.tsx` | Quick & Pro | Audited Web (Desktop+Mobile) & Android Real Device |
| 15 | Workshop & Challans (Jobs, Rule 55 Challans, 6m 1D Optimizer, Warranty) | `src/components/views/WorkshopView.tsx` | Pro (Pro+ Plan) | Audited Web (Desktop+Mobile) & Android Real Device |
| 16 | Customers CRM & Lead Pipeline (`New Enquiry` → `Won`) | `src/components/views/CustomersView.tsx` | Quick & Pro | Audited Web (Desktop+Mobile) & Android Real Device |
| 17 | Products & Master Rate Sheet (+ Custom Profile Brands) | `src/components/views/ProductsRatesView.tsx` | Pro (Sidebar) | Audited Web (Desktop+Mobile) & Android Real Device |
| 18 | CA Reports, GSTR-1/3B, Purchase ITC, Expenses & Bank Recon | `src/components/views/ReportsView.tsx` | Pro (Business Plan) | Audited Web (Desktop+Mobile) & Android Real Device |
| 19 | Settings (5 Sub-Tabs, Dark/Light, EN/HI, Quick/Pro Mode, Org/Team/GST Vault, Billing Card) | `src/components/views/SettingsView.tsx` | Quick & Pro | Audited Web (Desktop+Mobile) & Android Real Device |
| 20 | Upgrade & Razorpay Plans Modal (`₹799–₹2,499`) | `src/components/modals/BillingUpgradeModal.tsx` | All | Audited Web Desktop & Code |
| 21 | Admin Console (Super Admin User Approvals) | `src/components/views/AdminPanelView.tsx` | Pro (`super_admin`) | Audited Web Desktop & Code |
| 22 | Public Quote Approval Portal (`?quoteToken=`, E-Signature & Site Photos) | `src/components/views/PublicQuoteView.tsx`, `SignaturePadCanvas.tsx` | Public Link | Code Inspected (Token-gated) |
| 23 | Modals (Customer, Cut-List, Print Quote, Invoice Detail, Record Payment, EWB, Create Note) | `src/components/modals/*` | Context-triggered | Code Inspected |

---

## 3. Audit Coverage & Untested Areas

- **Covered Directly in Browser (`localhost:3000`, Local/Demo Mode):** AuthScreen, WorkspaceModeModal, Dashboard (Pro & Quick), NewQuotationBuilder (Steps 1/2/3 + OCR Modal + Light/Dark), CreateInvoiceView, QuotationsView, InvoicesView, WorkshopView, CustomersView & Lead Pipeline, ProductsRatesView, ReportsView, SettingsView (incl. BillingUpgradeModal, Light/Dark, EN/HI), AdminPanelView at both `1440×900` and `390×844`.
- **Covered Directly on Physical Phone (`10BE3U0EAE000CP`, Android 16 / SDK 36):** Dashboard, Mobile Drawer, Quote Builder Step 1 & Step 2 CAD Studio, Dark Mode CAD Studio, Profile Photo Action Sheet + Android Hardware Back button dismissal, Invoices, Customers, Quotations, Workshop & Challans, Products & Rates, CA Reports, Settings, Create Invoice.
- **Untested Live Runtime Flows (Code-Inspected Only):**
  - Authenticated Supabase Cloud sync states (`pendingSyncQueue > 0`, cloud Storage uploads, live Edge Function OCR response rendering) — because `.env` has no `VITE_SUPABASE_URL` in this local workspace.
  - Token-gated external browser `?quoteToken=` portal (`PublicQuoteView.tsx`) and live Razorpay Checkout.
  - Native Android `@capacitor/camera` hardware shutter capture (verified Sheet open & Back dismissal via ADB; camera hardware shutter requires manual human tap).
  - External Google Fonts (`fonts.gstatic.com` `.woff2` showed `status: 0` in offline/restricted webview browser check; falls back cleanly to system UI & monospace fonts).

---

## 4. Detailed Findings & Recommended Fixes

### Critical Issues

#### `UX-01` — Mobile Top Header Title Crushed to Single Letter & Overlapped by Synced Pill
- **Severity:** Critical
- **Screens:** Global Header (`Header.tsx`) across every mobile screen
- **Evidence:**
  - Android Device (`01_app_current.png`, `03_quote_builder.png`, `06_quotations.png`, `08_products_rates.png`): Title reads `D...`, `N...`, `Q...`, `P...`.
  - Web `390×844` (`step_70_shot_2_mobile_invoices.png`, `step_54_shot_1_mobile_dashboard_top.png`): `Synced` badge overlaps the Hamburger (`≡`) button by ~89% (`x=257` vs `x=253`), and title disappears completely.
- **Root Cause:** 7 items in the right cluster (`Synced` pill + Search + `EN` + Theme + Bell + Avatar + Sign Out) leave near-zero horizontal space on 360–420px screens.
- **Recommended Fix:** On mobile (`< md`), hide `Language`, `Theme`, and `Sign Out` from the congested top bar (`hidden md:inline-flex`), placing crisp **Language (EN/हि)**, **Theme (Light/Dark)**, and **Sign Out** quick-controls inside both the **Mobile Drawer footer** and **Profile & Photo Action Sheet**. Fix the Notification Bell badge sizing (`top-1 right-1 min-w-[15px] h-[15px] text-[9px]`) and compact the mobile Synced pill (`px-2 py-0.5 text-[10px]`) so the screen title renders clearly in full (`Dashboard`, `Quotations`, `Customers`, etc.).
- **Acceptance Criteria:** On `390×844` Web and `1260×2800` Android, Hamburger (`≡`), full screen title, Synced badge, Search, Bell, and Avatar sit cleanly with zero overlap and `>= 4px` horizontal clearance.

#### `UX-02` — Mobile Horizontal Overflow Causes Left-Gutter Viewport Shift & Hidden Table Columns
- **Severity:** Critical
- **Screens:** `App.tsx`, `QuotationsView.tsx`, `InvoicesView.tsx`, `ProductsRatesView.tsx`, `QuotationTable.tsx`, `ReportsView.tsx`, `DashboardView.tsx`
- **Evidence:**
  - Web `390×844` (`step_54_shot_1_mobile_dashboard_top.png`, `step_63_shot_1_mobile_quote_step2_cad.png`): Layout shifts right by ~185–250px leaving a blank left strip and squeezing content into a narrow column.
  - Web `390×844` & Android (`04_invoices.png`, `06_quotations.png`, `step_70_shot_2_mobile_invoices.png`): Tables (`1160px`, `1057px`, `980px`, `874px`) exceed the `385px` mobile viewport and clip columns.
- **Root Cause:** Flex containers in `App.tsx` (`flex-1 flex flex-col`) omit `min-w-0`, `html/body` lack `overflow-x: clip`, `InvoicesView.tsx` table lacks an `overflow-x-auto` wrapper, and major tables lack mobile card views (`md:hidden`).
- **Recommended Fix:**
  1. Add `min-w-0 w-full` on the workspace frame and `<main>` in `App.tsx`, and `overflow-x: clip` on `html, body` in `index.css`.
  2. Add dedicated responsive **Mobile Card Views (`md:hidden`)** for **Quotations Directory**, **Invoices & Payments Ledger**, **Quotation Step 2 Items (`QuotationTable`)**, and **Products & Rates**, while keeping full desktop `<table>` inside `overflow-x-auto` (`hidden md:block`).
  3. Wrap `ReportsView` & `DashboardView` tables cleanly in `overflow-x-auto w-full` so they never push document width past `100vw`.
- **Acceptance Criteria:** `document.documentElement.scrollWidth <= window.innerWidth` across all 11 tabs at `390×844` and `1440×900`; 0 blank left-gutter shifts; all row actions accessible on mobile cards without horizontal scrolling.

---

### High Issues

#### `UX-03` — Desktop Top Header Right Edge Clips User Name, Admin Badge & Sign Out at 1440px
- **Severity:** High
- **Screens:** Global Header (`Header.tsx`) on Desktop (`1280×720` – `1440×900`)
- **Evidence:** `step_6.png`, `step_18_shot_2.png`, `step_18_shot_3.png`, `step_24_shot_2.png`: `Ramesh Patel`, `ADMIN`, and `Sign Out` clip off the right edge of `<header>`.
- **Root Cause:** Combined widths of `Standard Fab Rate Sheet: ACTIVE (INR ₹)` (`lg:flex`), `w-72` search box, `English EN`, and user text block exceed `1184px` (`1440 - 256px` sidebar).
- **Recommended Fix:** Show full `Standard Fab Rate Sheet` text only at `2xl:` (use compact `Rates: ₹` pill at `lg:`/`xl:`), constrain search width (`w-44 lg:w-48 xl:w-60`), compact `EN`/`हि` on `md–xl` (`English` on `2xl:`), and clamp owner name (`max-w-[100px] truncate hidden xl:flex`) so `RP` Avatar + `Sign Out` remain 100% visible from `768px` to `1440px+`.
- **Acceptance Criteria:** At `1440×900` with Sidebar expanded, `Avatar`, `Ramesh Patel`, `ADMIN`, and `Sign Out` all sit inside viewport bounds (`right <= 1440`).

#### `UX-04` — Wide Desktop Tables Clip `Actions` Column at 1024px–1440px
- **Severity:** High
- **Screens:** `QuotationsView.tsx`, `InvoicesView.tsx`, `ProductsRatesView.tsx`
- **Evidence:** `step_18_shot_2.png` (Quotations `1160px` clips action icons past `Eye`), `step_18_shot_3.png` (Invoices `1057px` half-clips Trash icon and wraps Issue Date into 7 narrow lines), `step_24_shot_2.png` (Products `980px` clips `Action`/`Std`).
- **Root Cause:** `min-w-[1160px]` / `table-fixed` exceeds the ~`1120px` content column at `1440px` (`1440 - 256 - 48`).
- **Recommended Fix:** Tune desktop column widths (`min-w-[940px]` instead of `1160px` in Quotations with compact `whitespace-nowrap` cells, `whitespace-nowrap` on Invoice Issue Date, and tighter `ProductsRatesView` table padding) inside `overflow-x-auto` so every column including all `Actions` fits comfortably within `1440px`.
- **Acceptance Criteria:** All columns and action buttons in `QuotationsView`, `InvoicesView`, and `ProductsRatesView` are completely visible without horizontal scroll at `1440×900`.

#### `UX-05` — Status Filter Pills Overflow Card Border on Mobile
- **Severity:** High
- **Screens:** `InvoicesView.tsx` (`04_invoices.png`, `step_70_shot_2`), `QuotationsView.tsx` (`06_quotations.png`)
- **Evidence:** `Cancelled` pill extends past the white card container in `InvoicesView`; `ALL DRAFT SENT CONFIRMED INVOICED` track protrudes past the right border in `QuotationsView`; search input `w-72` in `QuotationsView` prevents clean fluid width on `< 360px`.
- **Root Cause:** Unwrapped flex pill rows (`flex items-center`) without `flex-wrap` and fixed `w-72` input width.
- **Recommended Fix:** Use `flex flex-wrap items-center gap-1.5 w-full sm:w-auto` on status pill strips and `w-full sm:w-72` on search wrappers.
- **Acceptance Criteria:** All filter chips wrap cleanly inside card borders on `360px–420px` mobile screens with zero edge protrusion.

#### `UX-06` — `ParametricElevation.tsx` CAD SVG Overlapping Labels, Clipped Height Pill & Dark-Mode Contrast
- **Severity:** High
- **Screens:** Quote Builder Step 2 CAD Studio (`15_step2_config_inputs.png`, `16_dark_mode.png`, `step_12_shot_2.png`)
- **Evidence:**
  - `SASH 01 (Fixed)` label card (`width="96"`) overlaps and is sliced by `SASH 02` (`individualW ≈ 89px`).
  - Left Height pill `H: 60" (1524 mm)` is clipped top/bottom inside its fixed `height="100"` pill rect.
  - Panel width badges `P1: 24.0" (610)` and `P2: 24.0" (610)` touch at center (and collide on 3/4-track windows).
  - Bottom sill specification text (`#565e74`) is low-contrast in Dark Mode (`16_dark_mode.png`), and bright dots create visual noise.
- **Root Cause:** Hardcoded label box dimensions (`width="96"`, `height="100"`, `width="84"`) rendered inside individual sash `<g>` loops instead of an adaptive top `<g>` overlay; hardcoded light-mode hex fill on sill label.
- **Recommended Fix:** Render sash badges dynamically sized to `Math.max(54, Math.min(92, individualW - 14))` in an overlay pass; size Height pill dynamically (`Math.max(118, heightText.length * 6.8 + 20)`); adapt Panel pills (`P1: 24"` when narrow); scale frame slightly larger (`410×250` inside `viewBox="0 0 560 360"`); soften Dark Mode blueprint grid (`dark:opacity-20`) and use `fill-slate-600 dark:fill-slate-300` on sill label.
- **Acceptance Criteria:** Zero text clipping or sash overlap on 2-, 3-, and 4-track windows and `in-soot` values; crisp contrast on both Light & Dark modes.

#### `UX-07` — Quote Builder Step 1 Nested Scroll Trap, Invalid Nested Buttons & Buried Mobile CTA
- **Severity:** High
- **Screens:** `NewQuotationBuilder.tsx` Step 1 (`12_quote_step2_cad.png`, `12b_step1_proceed.png`, `step_8.png`)
- **Evidence:** Nested `max-h-[460px] overflow-y-auto` traps touch scrolling on mobile; `<div role="button">` wraps interactive View/Edit/Delete `<button>`s; `"Proceed to Step 2"` is buried far below customer cards on phones; `"Edit Details"` and `"Confirmed ✓"` wrap onto 2 lines.
- **Root Cause:** Scroll container lacks `lg:` breakpoint scoping; card wrapper uses `role="button"`; pill badges lack `whitespace-nowrap`.
- **Recommended Fix:** Scope inner list scroll to desktop (`lg:max-h-[500px] lg:overflow-y-auto`), replace outer `role="button"` container with a clean semantic clickable select zone separate from the action toolbar, add `whitespace-nowrap`, and show a compact mobile `"Proceed to Step 2 →"` banner/CTA when a client is active.
- **Acceptance Criteria:** Smooth single-axis scrolling on mobile; zero nested interactive elements; 1-tap access to Step 2 once client is selected.

---

### Medium & Low Issues

#### `UX-08` — Accessibility: Missing Programmatic Label Associations & Modal `Escape` Handling
- **Severity:** Medium
- **Screens:** `AuthScreen.tsx`, `ConfigurationForm.tsx`, `NewQuotationBuilder.tsx`, `OcrImportModal.tsx`, `CreateInvoiceView.tsx`, `ProductsRatesView.tsx`, `SettingsView.tsx`
- **Evidence:** Web browser audit reported unassociated labels on login inputs, dimension/date/table inputs, and `Escape` failing to close `OcrImportModal`.
- **Recommended Fix:** Add explicit `htmlFor`/`id` pairs on `AuthScreen`, `ConfigurationForm` dimensions, and date inputs; add descriptive `aria-label`s to `ProductsRatesView` / `QuotationTable` inline inputs; add `Escape` keydown listener in `OcrImportModal` and fix copy (`Take Photo` / `Gallery`).

#### `UX-09` — Duplicate `+` Prefixes, Dashboard Toast Overlap & Text Truncation
- **Severity:** Medium
- **Screens:** `App.tsx`, `DashboardView.tsx`, `ConfigurationForm.tsx`, `CustomersView.tsx`, `NewQuotationBuilder.tsx`, `BillingUpgradeModal.tsx`
- **Evidence:**
  - Toast at `fixed top-20 right-6` overlaps Dashboard `+ New Quotation` (`step_6.png`).
  - Buttons show double `+`: `<Plus /> + Add Item to Current Quotation`, `<UserPlus /> + New Customer`, `<UserPlus /> + New Lead`.
  - `"Configured Products ( 1 Items)"` pluralization bug in Step 3 (`NewQuotationBuilder.tsx`).
  - Dashboard Quick Action subtitles truncate with ellipsis (`Register customer or comp...`); `ConfigurationForm` 6-unit selector wraps `"Feet (ft)"` alone onto row 2 (`step_12_shot_2.png`).
- **Recommended Fix:** Move toast to `bottom-20 md:bottom-6 right-4 sm:right-6`; remove duplicate `+ ` in button strings; fix `(1 Item)` / `(2 Items)` singular/plural; allow clean wrapping on Quick Action descriptions; make Unit selector compact (`in`, `In+Soot`, `Soot`, `mm`, `cm`, `ft`) in a neat `grid-cols-3 sm:inline-flex` bar.

#### `UX-10` — Modal Polish & Hindi Label Coverage Gaps (`Low`)
- **Severity:** Low
- **Screens:** `BillingUpgradeModal.tsx`, `SettingsView.tsx`, `Sidebar.tsx`
- **Evidence:** `"Switch to Free Trial / Micro"` wraps across 2 lines; some Pro tabs (`Workshop & Challans`, `Admin Console`) remain English-only when Hindi (`हि`) is toggled.
- **Recommended Fix:** Shorten/pad `BillingUpgradeModal` Free button (`whitespace-nowrap`), and add `Workshop & Challans` / `Admin Console` EN/HI keys in `language.ts` & `Sidebar.tsx` / `Header.tsx`.

---

## 5. Ranked Fix Plan (Ordered by User Impact)

1. **`UX-01` & `UX-02` (Critical):** Declutter mobile Header (move secondary controls into Drawer + Profile Sheet cleanly while preserving desktop controls), fix `min-w-0` / `overflow-x: clip`, and add responsive Mobile Cards for Quotations, Invoices, QuotationTable, and Products & Rates.
2. **`UX-03`, `UX-04`, `UX-05` (High):** Eliminate desktop Header 1440px right-edge clipping, fix wide desktop table column clipping, and wrap mobile filter pills cleanly inside card borders.
3. **`UX-06` & `UX-07` (High):** Fix `ParametricElevation.tsx` CAD label collisions/Height clipping/Dark Mode contrast, remove Quote Step 1 nested mobile scroll & nested interactive elements, and add quick mobile Step 2 proceed CTA.
4. **`UX-08`, `UX-09`, `UX-10` (Medium/Low):** Wire `htmlFor`/`id` and `aria-label` attributes, add `Escape` handler to `OcrImportModal`, relocate toast away from header CTAs, fix duplicate `+` icons & `1 Items` pluralization, fix 6-unit bar wrapping, and update `CHANGELOG.md`/`README.md`.

---

## 6. Verification & Issue Status Tracker

| Issue ID | Screen(s) | Severity | Status | Verification Evidence |
| :--- | :--- | :--- | :--- | :--- |
| `UX-01` | Mobile Header & Notification Bell (`Header.tsx`, `Sidebar.tsx`) | Critical | **Fixed and verified** | Android `01_app_current.png`, `02_drawer.png`, `03_quote_builder_final.png`, `11_profile_sheet.png`; Web `step_22_shot_1_mobile_390_dashboard.png`, `step_82_shot_1_followup_mobile_390_dark_new_quotation.png` |
| `UX-02` | `App.tsx`, Wide Tables & Mobile Cards (`DashboardView`, `QuotationsView`, `InvoicesView`, `ProductsRatesView`, `QuotationTable`) | Critical | **Fixed and verified** | Web `390×844` `htmlWidth = 384.8px <= 390px` across Dashboard, Quotations, Invoices, Products & QuotationTable; Android `user_open_screen_after.png`, `06_quotations.png`, `07b_invoice_cards.png`, `09b_rates_mobile_cards.png` |
| `UX-03` | Desktop Header (`1440×900`) | High | **Fixed and verified** | Web `step_20_shot_1_desktop_1440_dashboard.png` (`Sign Out` right edge `1414.4px <= 1440px`) |
| `UX-04` | Desktop Tables (`QuotationsView`, `InvoicesView`, `ProductsRatesView`) | High | **Fixed and verified** | Web `step_80.png` (Quotations all 9 action icons visible, right edge `1389.2px <= 1440px`), `step_20_shot_3_desktop_1440_invoices.png`, `step_8_shot_1_desktop_products.png` |
| `UX-05` | Mobile Status Filter Pills (`InvoicesView`, `QuotationsView`) | High | **Fixed and verified** | Android `06_quotations.png`, `07_invoices.png`; Web `step_26_shot_1_mobile_390_quotations.png`, `step_26_shot_2_mobile_390_invoices.png` |
| `UX-06` | `ParametricElevation` CAD Studio SVG | High | **Fixed and verified** | Unit test `ParametricElevation` + Web `step_55_shot_2_mobile_390_cad_light_svg.png` & DOM SVG overlap check (`overlaps: []`, `clippedLabels: []` across all 12 labels, Light & Dark) |
| `UX-07` | Quote Step 1 Customer List & CTA (`NewQuotationBuilder.tsx`) | High | **Fixed and verified** | Android `03_quote_builder_final.png`, `04_quote_step2_cad_top.png`, `04e_cad_svg_light_2.png` (`Edit Details` / `Confirmed ✓` single-line, quick mobile CTA) |
| `UX-08` | Accessibility Labels & Modal `Escape` Handling | Medium | **Fixed and verified** | `OcrImportModal` & `BillingUpgradeModal` close cleanly on `Escape`; `htmlFor`/`id` & `aria-label` wired across auth, builder, invoice & rate forms |
| `UX-09` | Toast Position, Double `+`, Pluralization & 6-Unit Grid | Medium | **Fixed and verified** | Web `step_55_shot_1_mobile_390_cad_light_units.png`, Android `04c_quote_step2_config.png` (3×2 unit grid), `08_customers.png` (clean `+ New Customer`), bottom toast |
| `UX-10` | Billing CTA & Hindi Nav Labels | Low | **Fixed and verified** | Unit test `Sidebar` + Android `02_drawer.png`, `language.ts` (`nav.workshop`, `nav.admin` in EN/HI) |

---

## 7. Before vs. After Visual Verification Inventory

- **Before (Web Browser):** `audit-screenshots/before/web/` — 16 screenshots covering `1440×900` and `390×844` baseline defects (`step_2.png` through `step_82_shot_4_mobile_products.png`).
- **Before (Physical Android `10BE3U0EAE000CP`):** `audit-screenshots/before/android/` — 19 screenshots (`01_app_current.png` through `17b_after_back.png`).
- **After (Web Browser):** `audit-screenshots/after/web/` — Key verified states:
  - Desktop `1440×900`: `step_20_shot_1_desktop_1440_dashboard.png`, `step_80.png` (Quotations with all 9 actions), `step_20_shot_3_desktop_1440_invoices.png`, `step_8_shot_1_desktop_products.png`, `step_8_shot_2_desktop_ocr_modal_open.png`, `step_14_shot_1_desktop_upgrade_modal_verified.png`.
  - Mobile `390×844`: `step_22_shot_1_mobile_390_dashboard.png`, `step_22_shot_2_mobile_390_drawer.png`, `step_26_shot_1_mobile_390_quotations.png`, `step_26_shot_2_mobile_390_invoices.png`, `step_49_shot_1_mobile_390_products_top.png`, `step_49_shot_2_mobile_390_products_cards.png`, `step_55_shot_1_mobile_390_cad_light_units.png`, `step_55_shot_2_mobile_390_cad_light_svg.png`, `step_55_shot_3_mobile_390_cad_light_table.png`, `step_82_shot_1_followup_mobile_390_dark_new_quotation.png`.
- **After (Physical Android `10BE3U0EAE000CP`):** `audit-screenshots/after/android/` — `01_app_current.png`, `02_drawer.png`, `03_quote_builder_final.png`, `04_quote_step2_cad_top.png`, `04b_quote_step2_cad_mid.png`, `04c_quote_step2_config.png`, `04d_cad_svg_light.png`, `04e_cad_svg_light_2.png`, `05b_cad_svg_dark.png`, `06_quotations.png`, `07_invoices.png`, `07b_invoice_cards.png`, `08_customers.png`, `09_products_rates.png`, `09b_rates_mobile_cards.png`, `10_settings.png`, `11_profile_sheet.png`, `11b_after_back.png`, `12_workshop.png`, `13_reports.png`, `user_open_screen_after.png` (Dashboard Recent Quotations mobile cards & separated action buttons).

---

## 8. Regression Test & Build Verification Summary

Executed after the final code edit:
- **TypeScript (`node .\node_modules\typescript\bin\tsc --noEmit`):** 0 errors.
- **Unit & Security Suite (`node --import tsx --test "tests/**/*.test.ts"`):** **56 / 56 passed** (0 failed, 0 skipped), including 5 UI/UX regression tests in `tests/unit/uiAuditRegression.test.ts` alongside all GST, Soot dimension, E-Invoice/E-Way Bill, RBAC staff redaction, RLS, Vault, and Capacitor sync tests.
- **Vite Production Build (`npm run cap:sync` -> `vite build` + Capacitor sync + AGP `9.0.0` patch):** Succeeded (`dist/` bundled, synced to `android/app/src/main/assets/public`).
- **Android Debug APK (`.\gradlew.bat assembleDebug` + `adb -s 10BE3U0EAE000CP install -r`):** `BUILD SUCCESSFUL` (179 tasks), installed onto `10BE3U0EAE000CP`.
- **Web Browser Checks (`http://localhost:3000/`):** 0 console errors, 0 failed network requests (`>= 400` across 50 requests).

---

## 9. Modified Files & Remaining Limitations

### Modified & Added Source Files
- Modified UI & Styling: `src/index.css`, `src/App.tsx`, `src/components/layout/Header.tsx`, `src/components/layout/Sidebar.tsx`, `src/utils/language.ts`, `src/components/auth/AuthScreen.tsx`, `src/components/diagram/ParametricElevation.tsx`, `src/components/modals/BillingUpgradeModal.tsx`, `src/components/modals/OcrImportModal.tsx`, `src/components/quotation/ConfigurationForm.tsx`, `src/components/quotation/QuotationTable.tsx`, `src/components/views/CreateInvoiceView.tsx`, `src/components/views/CustomersView.tsx`, `src/components/views/DashboardView.tsx`, `src/components/views/InvoicesView.tsx`, `src/components/views/NewQuotationBuilder.tsx`, `src/components/views/ProductsRatesView.tsx`, `src/components/views/QuotationsView.tsx`, `src/components/views/ReportsView.tsx`.
- Documentation & Tests: `CHANGELOG.md`, `README.md`, `UI_UX_AUDIT_REPORT.md`, `tests/unit/uiAuditRegression.test.ts`, `audit-screenshots/` *(uncommitted verification artifacts; leave untracked or ignore per release preference)*.
- Preserved Untouched Pre-Existing Work: `supabase/functions/gemini-ocr-extract/handler.ts`.

### Remaining Notes & Testing Limitations
1. **Android System Hardware `Back` Key Navigation (`@capacitor/app` + `backNavigation.ts`):** Initially, pressing Android hardware Back exited `MainActivity` even when the Profile Action Sheet was open; installed `@capacitor/app` (`^9.0.3`) and implemented LIFO overlay dismissal + hybrid back-stack + double-back exit (`"Press back again to exit"`) on Dashboard, popping committed creation forms after save so Back returns to **Dashboard** cleanly.
2. **Desktop-to-Mobile Live Window Resize Transition:** Because `App.tsx` and `Header.tsx` animate sidebar offset (`transition-all duration-300`), rapidly shrinking a desktop browser window (`1440px -> 390px`) shows a 300ms transition slide while `256px -> 0px` settles; native `390×844` mobile browsers and physical Android screens render at `x=0` immediately with zero gutter.
3. **Cloud-Dependent Live Flows Untested Here:** Supabase Cloud Storage image uploads, pending offline sync badge increments (`> 0` queued), and `?quoteToken=` external browser portal runtime were code-verified and covered by unit tests rather than live cloud endpoints (workspace `.env` runs in Local/Demo Mode).

