# Changelog

All notable changes to **uPVC Craft Pro** (UPVC Quotation, Live CAD & Billing Suite) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

---

## [2027-01-01]

### Added — Phases 1–4 Competitor Consolidation (Catalog, Aluminium, Workshop Nesting, Multi-Format Exports, Voice AI & Governance)
- **Phase 1 — Master Indian Catalog, Aluminium Support & Workshop Savings**:
  - Expanded [`initialData.ts`](src/data/initialData.ts) & [`src/modules/upvc/index.ts`](src/modules/upvc/index.ts) with 17 Indian/European profile brands (REHAU, VEKA, aluplast, Deceuninck, Kommerling, Fenesta, Prominance, Aparna Venster, Encraft, SIMTA Astrix, Durakraft, Weatherseal, NCL Wintech, Sudhakar, Geplast, Lesso, Baydee), 7 series depth families, grouped Glass Matrix (`SGU`, `DGU`, `Acoustic Laminated`, `TGU`), and 12 Ancillary & Allied uPVC items with dedicated **Ancillaries** filter tab and **+ Load Master Brands** button in [`ProductsRatesView.tsx`](src/components/views/ProductsRatesView.tsx).
  - Created [`src/modules/aluminium/index.ts`](src/modules/aluminium/index.ts) (`aluminium` industry module) with Powder Coated / Anodised / Wood-Grain finishes, area & weight-based integer-paise pricing (`calculateAluminiumEstimate`), series presets, and hardware presets.
  - Added usable `offcut_inventory` store ([`storage.ts`](src/utils/storage.ts), [`supabaseService.ts`](src/services/supabaseService.ts), [`syncQueue.ts`](src/utils/syncQueue.ts)) and upgraded `optimizeBarCutting()` in [`workshopUtils.ts`](src/utils/workshopUtils.ts) to consume matching off-cuts (`≥ 800mm`) before fresh 6000mm bars with 1-click **Save Leftovers to Off-Cut Stock**.
  - Added 2D Shelf-Next-Fit / Guillotine glass nesting optimizer (`optimizeGlassSheets`) with rotation, edge-trim, kerf, and interactive SVG sheet layout in [`WorkshopView.tsx`](src/components/views/WorkshopView.tsx).
  - Added printable A4 Grid & `100×50mm` Thermal cutting sticker templates (`generateCuttingLabelsPrintHtml` in [`printDocument.ts`](src/utils/printDocument.ts)).
  - Added Site-vs-Quote Measurement Lock (`quotedWidthMm`/`quotedHeightMm`) & variance detection (`> 5mm` amber, `> 15mm` red) in [`WorkshopView.tsx`](src/components/views/WorkshopView.tsx).
- **Phase 2 — Sales Velocity, Multi-Format Exports & Procurement**:
  - Added integer-paise-safe 3-Tier **Package Comparison Quotes** (Economy / Standard / Premium) across [`phase2WorkshopDocs.ts`](src/utils/phase2WorkshopDocs.ts), [`printDocument.ts`](src/utils/printDocument.ts), [`PrintQuoteModal.tsx`](src/components/modals/PrintQuoteModal.tsx), and [`PublicQuoteView.tsx`](src/components/views/PublicQuoteView.tsx).
  - Added zero-dependency pure-TS OpenXML `.xlsx` & `.docx` binary exporters ([`exportFormats.ts`](src/utils/exportFormats.ts)) and the **Builder / Architect BOQ** (`builder_boq`) landscape quotation template.
  - Added consolidated **Raw Material Supplier PO** (net of off-cuts; PDF, Excel, WhatsApp; strict `staff` cost-masking) and **7-Document Work-Order Production Pack** inside [`WorkshopView.tsx`](src/components/views/WorkshopView.tsx).
  - Added color-coded Project Tags (`Urgent`, `Villa`, `Builder`, `Commercial`, `Repeat`) with filter chips on [`QuotationsView.tsx`](src/components/views/QuotationsView.tsx) & [`CustomersView.tsx`](src/components/views/CustomersView.tsx) and `reorderLevel` Low-Stock Alert banners on [`DashboardView.tsx`](src/components/views/DashboardView.tsx) & [`WorkshopView.tsx`](src/components/views/WorkshopView.tsx).
- **Phase 3 — AI Voice-to-Estimate, Team Governance & Portability**:
  - Added JWT-protected [`gemini-voice-estimate`](supabase/functions/gemini-voice-estimate/handler.ts) Edge Function (`verify_jwt = true`), per-org monthly AI quotas (`free: 5`, `starter: 20`, `pro: 100`, `business: 500` in [`subscription.ts`](src/utils/subscription.ts)), [`geminiVoiceService.ts`](src/services/geminiVoiceService.ts) (cloud AI + offline Hindi/English/Hinglish parser), and [`VoiceEstimateModal.tsx`](src/components/modals/VoiceEstimateModal.tsx).
  - Added Maker-Checker approval workflow (`pending_approval` status, `requireApprovalForStaffQuotes` toggle in [`SettingsView.tsx`](src/components/views/SettingsView.tsx), owner/admin **Approve** button & staff share lock in [`QuotationsView.tsx`](src/components/views/QuotationsView.tsx)).
  - Upgraded `exportDatabaseBackup` / `restoreDatabaseBackup` in [`storage.ts`](src/utils/storage.ts) to Backup v2 envelope with backward-compatible v1 loading and safe `merge` / `replace` modes.
  - Added **Email** quote dispatch (`mailto:` builder in [`emailDispatch.ts`](src/utils/emailDispatch.ts)) in [`PrintQuoteModal.tsx`](src/components/modals/PrintQuoteModal.tsx).
- **Phase 4 — Migrations, Security & QA**:
  - Added idempotent RLS-enforced SQL migrations [`0008`](supabase/migrations/202701010008_offcut_inventory_and_site_variance.sql), [`0009`](supabase/migrations/202701010009_phase2_tiers_tags_reorder.sql), [`0010`](supabase/migrations/202701010010_phase3_voice_quota_and_approval.sql), and [`0011`](supabase/migrations/202701010011_phase4_consolidation_logs_and_presets.sql) covering `offcut_inventory`, `package_tiers`, `tags`, `reorder_level`, `ai_usage_monthly`, `ai_usage_logs`, `quote_approval_status`, `site_measurement_variance`, and `aluminium_catalog_presets`.
  - Added unit & security suites: [`phase1CatalogAndWorkshop.test.ts`](tests/unit/phase1CatalogAndWorkshop.test.ts), [`phase2ExportsAndProcurement.test.ts`](tests/unit/phase2ExportsAndProcurement.test.ts), [`phase3VoiceGovernanceBackup.test.ts`](tests/unit/phase3VoiceGovernanceBackup.test.ts), and [`phase4RbacAndMigrations.test.ts`](tests/security/phase4RbacAndMigrations.test.ts).

---

## [2026-12-26]

### Changed
- **Compact UPVC Window / Door Typology Selector & Distinct Technical SVGs**:
  - Redesigned [`ProductSelector.tsx`](src/components/quotation/ProductSelector.tsx) into a clean, compact SaaS typology picker (`rounded-[11px]`, crisp border-first cards without heavy shadows, blue selected fill/border/checkmark, `~148px` min height, semantic full-card `<button type="button">` with `aria-pressed` & focus rings, `role="tablist"`/`role="tab"` category navigation with mobile `.no-scrollbar` horizontal swipe in [`index.css`](src/index.css), and responsive `1/2/3/4/5`-column grid breakpoints tuned for Android phones, tablets, laptops, and large desktops).
  - Fixed live rate resolution in [`ProductSelector.tsx`](src/components/quotation/ProductSelector.tsx) so cards display active customized shop rates and pricing units (`/sq.ft` vs `/unit` for `fixed_unit`, or graceful fallback) from `rateSheet` instead of static defaults.
  - Upgraded [`MiniDiagramThumbnail.tsx`](src/components/diagram/MiniDiagramThumbnail.tsx) with crisp `viewBox="0 0 64 44"` technical vector schematics distinguishing every typology (`top-hung-vent` awning triangle, `upvc-louver-vent` blades, `tilt-turn-win` dual-axis action, `combination-win` fixed+casement mullion, `french-door`, `folding-bifold-door`, `fixed-sliding-door`, `fixed-glass-partition`, `3track` mesh panel, `4track` bi-parting arrows, and `custom-upvc-product`).
- **Action-Adjacent & Auto-Focused Form Validation (Options 1 + 2 + 4)**:
  - Added [`formFocus.ts`](src/utils/formFocus.ts) (`focusInvalidField`) to smoothly scroll validation-failed inputs into view and focus them across [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx), [`CustomersView.tsx`](src/components/views/CustomersView.tsx), [`CustomerModal.tsx`](src/components/modals/CustomerModal.tsx), and [`CustomerDetailModal.tsx`](src/components/modals/CustomerDetailModal.tsx).
  - Replaced silent native browser `required` tooltips with `noValidate` and post-submit inline field errors under Name/Mobile, moved `<ErrorAlert />` and `<DuplicateCustomerAlert />` right above **Save** / **Proceed** buttons (contextualizing stepper vs bottom-action errors), and made the Step 1 Invoice Continue CTA interactive so mobile taps immediately reveal why Save/Proceed is blocked without scrolling up.
- **Compact Step 1 Client Picker & Sticky Mobile Proceed Bar**:
  - Redesigned the Step 1 existing-client cards in [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx) into compact 2-line rows with inline `View / Edit / Delete` icon buttons (cutting vertical card height ~65%), prioritized the active customer first, added top-6 pagination (`Show All Clients (+N more)`) while keeping search across all clients, and added a sticky mobile `Selected Client -> Step 2: Add Items` bottom bar above Android navigation tabs.
- **Mobile-First Quotation Metadata Header**:
  - Replaced the wrapped multi-row dark header ribbon on `< sm` viewports in [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx) with a clean light 2-row metadata card featuring `Quote No`, active `Client`, item/unit badge, and a symmetrical 3-column `Date | Valid Upto | Term` grid with `.date-input-no-icon` in [`index.css`](src/index.css) (eliminating Android WebView's duplicate calendar icon and aligning Stepper horizontal padding `px-3 sm:px-6`), and removed the `• Vector CAD` suffix from the Step 2 stepper subtitle.
- **Two-Row Segmented Control for Measurement Unit**:
  - Redesigned the **Measurement Unit** selector in [`ConfigurationForm.tsx`](src/components/quotation/ConfigurationForm.tsx) into a unified 3-column, 2-row segmented control (`Inches`, `In + Soot`, `Soot` / `mm`, `cm`, `Feet`) inside a `rounded-[14px]` neutral track (`p-[5px]`, `gap-[3px]`, `min-h-[44px]` touch segments, active blue fill + checkmark icon, active-unit badge, `aria-pressed`, and arrow-key navigation) while preserving all existing `toInches`/`fromInches`/`inchesToInchesAndSoot` conversion semantics.
- **Typology & Client Toggle Deselection & Disabled Configuration Lock**:
  - Enabled clicking/tapping an already-selected typology card ([`ProductSelector.tsx`](src/components/quotation/ProductSelector.tsx)) or existing customer row ([`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx)) again to deselect it cleanly.
  - Locked **Dimensions & Configuration** ([`ConfigurationForm.tsx`](src/components/quotation/ConfigurationForm.tsx)) via a disabled `<fieldset>` (`opacity-50 pointer-events-none`), disabled mode toggle, and amber unlock prompt until a window/door typology is selected, and populated **Standard Configuration (Product Specific)** controls across `combination-win`, `folding-bifold-door`, `fixed-glazed-win`, `fixed-glass-partition`, and `custom-upvc-product` so no typology renders an empty configuration box.
- **Mobile Drawer Edge Swipe Across Multi-Step Flows & Full Mobile Item Card Specs**:
  - Updated [`backNavigation.ts`](src/utils/backNavigation.ts) & [`drawerSwipe.ts`](src/utils/drawerSwipe.ts) (`hasBlockingDrawerOverlay`, `{ blocksDrawerSwipe: false }` on step-history hooks in [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx) and [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx)) so left-edge sidebar swipes work across Quotations, Step 2/3, and Invoices instead of being blocked by step history.
  - Upgraded mobile `< md` cards in [`QuotationTable.tsx`](src/components/quotation/QuotationTable.tsx) via shared helpers (`renderItemSpecsBadges`, `renderItemTaxDiscountControls`, `renderInlinePriceControl`) to display Profile Brand, Glass Package, Hardware/Accessories summary, editable HSN / GST % / `+GST Excl|Incl` / Discount controls, and inline Rate editing matching desktop.
- **Single Step 2 Add Action on Android & Cleaner Design Preview Header**:
  - Removed the duplicate inline **Add** button on mobile viewports (`hidden md:flex` in [`ConfigurationForm.tsx`](src/components/quotation/ConfigurationForm.tsx)), keeping the thumb-friendly sticky **`Add to Quote`** bar active only once a typology is selected (`currentStep === 2 && Boolean(typologyId)` in [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx)).
  - Refined the preview header in [`ParametricElevation.tsx`](src/components/diagram/ParametricElevation.tsx) to **`Design Preview`** + **`Opening Size: ...`** using exact `widthDimLabel × heightDimLabel` (`actualW`/`actualH`), eliminating CAD jargon and dimension mismatches for sizes below `12"`.

---

## [2026-12-25]

### Added
- **Production Error Monitoring & Observability**:
  - Integrated **`@sentry/react` (`^11.29.0`)** & **`@sentry/vite-plugin` (`^11.29.0`)** via [`src/lib/monitoring.ts`](src/lib/monitoring.ts), initialized at bootstrap in [`src/main.tsx`](src/main.tsx), with `production`/`staging`/`development` environment separation, release identification (`upvc-craft-pro@<version>`), strict PII/GSTIN/mobile/financial redaction (`redactSensitiveText`, `sanitizeTelemetryMetadata`), 30s signature deduplication, and a bounded 25-item offline diagnostic queue (`upvc_diag_buffer_v1`) isolated from [`syncQueue.ts`](src/utils/syncQueue.ts).
  - Added top-level [`AppErrorBoundary`](src/components/common/AppErrorBoundary.tsx) and isolated [`SectionErrorBoundary`](src/components/common/AppErrorBoundary.tsx) (wrapping [`ParametricElevation`](src/components/diagram/ParametricElevation.tsx) in [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx)) showing friendly recovery controls + diagnostic reference IDs (`eventId`) without exposing raw stack traces.
  - Configured hidden source-map upload in [`vite.config.ts`](vite.config.ts) & [`.github/workflows/ci.yml`](.github/workflows/ci.yml) guarded on `SENTRY_AUTH_TOKEN` (deleting `./dist/**/*.map` immediately after upload so public builds never expose source maps).
  - Instrumented key business boundaries with standardized error codes (`QUOTE_SAVE_FAILED`, `QUOTE_UPDATE_FAILED`, `CAD_RENDER_FAILED`, `INVOICE_CREATE_FAILED`, `PDF_EXPORT_FAILED`, `FILE_SHARE_FAILED`, `SYNC_OPERATION_FAILED`, `AUTH_OPERATION_FAILED`, `OCR_EXTRACTION_FAILED`, `GST_COMPLIANCE_FAILED`, `API_REQUEST_FAILED`) and `X-Correlation-ID` propagation across [`pdfShare.ts`](src/utils/pdfShare.ts), [`PrintQuoteModal.tsx`](src/components/modals/PrintQuoteModal.tsx), [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx), [`geminiOcrService.ts`](src/services/geminiOcrService.ts), [`ewayBillService.ts`](src/utils/ewayBillService.ts), [`eInvoiceService.ts`](src/utils/eInvoiceService.ts), [`gstVaultService.ts`](src/services/gstVaultService.ts), [`AuthContext.tsx`](src/context/AuthContext.tsx), and [`App.tsx`](src/App.tsx).
  - Added native Android JVM uncaught-exception capture & JS bridge ([`NativeDiagnosticsPlugin.java`](android/app/src/main/java/com/upvccraftpro/app/NativeDiagnosticsPlugin.java), [`MainActivity.java`](android/app/src/main/java/com/upvccraftpro/app/MainActivity.java), [`proguard-rules.pro`](android/app/proguard-rules.pro)) cleanly forwarding previous native crashes to Sentry on next launch, plus [`withEdgeObservability`](supabase/functions/_shared/telemetry.ts) and `x-correlation-id` CORS handling ([`security.ts`](supabase/functions/_shared/security.ts)) across all 6 Supabase Edge Functions.
  - Added staging-only diagnostic verification triggers guarded behind `isMonitoringTestModeEnabled()` in [`SettingsView.tsx`](src/components/views/SettingsView.tsx), updated [`.env.example`](.env.example), documented architecture & Sentry setup in [`ERROR_MONITORING_IMPLEMENTATION.md`](ERROR_MONITORING_IMPLEMENTATION.md), and added [`tests/unit/monitoring.test.ts`](tests/unit/monitoring.test.ts).
  - **Native Android Print (`PrintManager`)**: Added [`NativePrintPlugin.java`](android/app/src/main/java/com/upvccraftpro/app/NativePrintPlugin.java) registered in [`MainActivity.java`](android/app/src/main/java/com/upvccraftpro/app/MainActivity.java) and wired [`printDocument.ts`](src/utils/printDocument.ts) so every **Print** button opens Android's native `PrintManager` / Save-as-PDF dialog instead of no-op `window.print()`, and simplified the [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx) mobile menu label to **`Print`** (`sm:hidden` so web desktop shows only one **`Print`** button).
  - **Searchable Visual Product Picker for Invoice Step 2**: Created [`ProductCatalogModal.tsx`](src/components/modals/ProductCatalogModal.tsx) (using `ModalShell` + `<MiniDiagramThumbnail>` + live search + category pills + clean SKU/HSN/rate badges) and replaced the cramped native `<select>` dropdown in [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx) so mobile & desktop users can easily browse, search, and identify catalog products without `[SKU]` prefix clutter.
  - **Streamlined Sidebar & Dashboard Header**: Removed redundant `New Quotation` / `Quick Quote` and `Create Invoice` navigation shortcuts from [`Sidebar.tsx`](src/components/layout/Sidebar.tsx) and removed the duplicate top **`New Quotation`** button from [`DashboardView.tsx`](src/components/views/DashboardView.tsx) (keeping `Create Quotation` in Dashboard Quick Actions and inside **Quotations** / **Invoices** views).
  - **Strict 10-Digit Mobile Number Validation**: Added shared [`phoneValidation.ts`](src/utils/phoneValidation.ts) (`validateIndianMobile`, `sanitizePhoneInput`, `extractIndianMobileDigits`) with a static visual `+91` prefix badge, numeric `inputMode="numeric"` keypads, space/non-digit stripping while typing, automatic normalization of pasted `+91`/`0` prefixes to clean 10 digits, live inline feedback, and submission blocking across [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), [`CustomersView.tsx`](src/components/views/CustomersView.tsx) (Customer & Lead forms), [`CustomerModal.tsx`](src/components/modals/CustomerModal.tsx), [`CustomerDetailModal.tsx`](src/components/modals/CustomerDetailModal.tsx), [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx) (also gating Step 2 unlock until a valid 10-digit mobile is entered), and [`SettingsView.tsx`](src/components/views/SettingsView.tsx), plus automatic `91` country-code prepending for `wa.me` links in [`pdfShare.ts`](src/utils/pdfShare.ts).
  - **Duplicate Customer Detection & Backend DB Enforcement**: Added [`customerDedup.ts`](src/utils/customerDedup.ts) (`findDuplicateCustomer`) and [`DuplicateCustomerAlert.tsx`](src/components/common/DuplicateCustomerAlert.tsx) across [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), [`CustomersView.tsx`](src/components/views/CustomersView.tsx), [`CustomerModal.tsx`](src/components/modals/CustomerModal.tsx), [`CustomerDetailModal.tsx`](src/components/modals/CustomerDetailModal.tsx), and [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx) to allow same names with different mobiles, prompt **"Use Existing Customer"** vs explicit confirmation for shared mobiles, and block exact Name+Mobile or GSTIN duplicates; enforced mobile validation in [`supabaseService.ts`](src/services/supabaseService.ts) (`dbSaveCustomer`, `dbSaveLead`) and PostgreSQL triggers via [`202612260007_customer_mobile_validation_and_dedup.sql`](supabase/migrations/202612260007_customer_mobile_validation_and_dedup.sql) and [`supabase_schema.sql`](supabase_schema.sql).
  - **Hindi Error Localization & Per-Error Translate Toggle**: Added [`errorTranslator.ts`](src/utils/errorTranslator.ts) and [`ErrorAlert.tsx`](src/components/common/ErrorAlert.tsx) (plus EN/HI toggle inside [`DuplicateCustomerAlert.tsx`](src/components/common/DuplicateCustomerAlert.tsx)) across forms, validation inputs, modals, OCR, auth, and quote/invoice wizards so error messages automatically display in Hindi when app language is set to `हिंदी` and feature a crisp **`हिंदी` / `EN`** translate pill right beside every error for instant 1-tap previewing.
  - **Quotation Builder Top Ribbon & Header Readability Polish**: Added an explicit **`Quote No:`** / **`कोटे. नं.:`** label in both [`Header.tsx`](src/components/layout/Header.tsx) and [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), fixed the client slot width with ellipsis truncation (`sm:w-[175px] md:w-[205px]`) so long client names never shift `Date`, `Valid Upto`, or validity controls, hid the `0 Items (0 Units)` counter during Step 1 when no items exist yet, and upgraded the Step 2+ items counter to a high-contrast badge.
  - **Step 2 Explicit Item Entry, Unit Layout Stability & Full Hindi Error Dictionary**: Cleared preselected typology, predefined dimensions (`48×60`), and default quantity (`2`) on [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx) Step 2 so users explicitly pick products and enter measurements/quantities; removed the technical extrusion subtitle in [`ProductSelector.tsx`](src/components/quotation/ProductSelector.tsx); anchored the 3-column `Width (W)` / `Height (H)` / `Quantity` layout and placed the Soot guide below the Area summary in [`ConfigurationForm.tsx`](src/components/quotation/ConfigurationForm.tsx) so toggling `In + Soot` never shifts controls; and replaced partial word-swaps with full fluent Hindi translations across OCR, Auth, GST Vault, WhatsApp Dispatch, Portal, and Backup errors in [`errorTranslator.ts`](src/utils/errorTranslator.ts).
  - **Global Modal Scroll Lock & Clean Step 2 / Step 3 Separation**: Added reference-counted `useBodyScrollLock(isLocked)` in [`backNavigation.ts`](src/utils/backNavigation.ts) locking both `<html>` & `<body>` (`overflow: hidden`, `overscrollBehavior: contain`) plus `overscroll-contain` backdrop/sheet guards across [`CutListModal.tsx`](src/components/modals/CutListModal.tsx), [`PrintQuoteModal.tsx`](src/components/modals/PrintQuoteModal.tsx), [`ModalShell.tsx`](src/components/common/ModalShell.tsx), [`CustomerDetailModal.tsx`](src/components/modals/CustomerDetailModal.tsx), [`CustomerModal.tsx`](src/components/modals/CustomerModal.tsx), [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx), [`GenerateEWayBillModal.tsx`](src/components/modals/GenerateEWayBillModal.tsx), [`RecordPaymentModal.tsx`](src/components/modals/RecordPaymentModal.tsx), [`CreateNoteModal.tsx`](src/components/modals/CreateNoteModal.tsx), and [`WorkspaceModeModal.tsx`](src/components/modals/WorkspaceModeModal.tsx) so underlying pages never scroll behind open modals; removed the redundant **`Print Quotation`** button from Step 2 [`QuotationTable.tsx`](src/components/quotation/QuotationTable.tsx) and moved **`Additional Charges & Transportation`**, **`SummaryBar`**, **`Save Quote`**, **`Print Preview`**, and the 4-button finalization footer (**`Save Quotation`**, **`Print / Save PDF`**, **`Share WhatsApp`**, **`Create GST Invoice`**) out of Step 2 and top dark ribbon in [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx) exclusively into **Step 3: Review, GST & Finalization**.
  - **Hindi Localization & Clean Copy in Photo Scanner Modal**: Removed all `Gemini Vision` branding/copy and technical compression subtext from [`OcrImportModal.tsx`](src/components/modals/OcrImportModal.tsx) and added full English/Hindi localization across its header, instructions, action buttons (`Take Photo`/`फोटो लें`, `Gallery`/`गैलरी`, `Add Row`/`पंक्ति जोड़ें`), empty state, table columns, and footer actions (plus Step 2 **`Scan Paper / Photo`** button in [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx)).

### Changed
- **Comprehensive UI/UX Polish (Priorities 1, 2 & 3)**:
  - **Shared ModalShell & Zero Native Browser Dialogs**: Created [`ModalShell.tsx`](src/components/common/ModalShell.tsx) (`max-h-[90dvh]`, Escape + Android hardware Back support) and [`ConfirmDialog.tsx`](src/components/common/ConfirmDialog.tsx), adopted across [`BillingUpgradeModal.tsx`](src/components/modals/BillingUpgradeModal.tsx), [`OcrImportModal.tsx`](src/components/modals/OcrImportModal.tsx), [`QuotationTable.tsx`](src/components/quotation/QuotationTable.tsx) (line-item delete confirmation), [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx) (line-item delete confirmation), [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx) (line-item delete confirmation), [`QuotationsView.tsx`](src/components/views/QuotationsView.tsx), and [`InvoicesView.tsx`](src/components/views/InvoicesView.tsx); updated remaining dialogs to dynamic viewport heights (`dvh`), and replaced all `alert()` / `window.confirm()` calls across [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), [`CustomerModal.tsx`](src/components/modals/CustomerModal.tsx), [`CustomerDetailModal.tsx`](src/components/modals/CustomerDetailModal.tsx), [`ReportsView.tsx`](src/components/views/ReportsView.tsx), [`SettingsView.tsx`](src/components/views/SettingsView.tsx), [`AdminPanelView.tsx`](src/components/views/AdminPanelView.tsx), and [`Header.tsx`](src/components/layout/Header.tsx) with inline validation and in-app confirmation modals.
  - **Mobile Touch & Builder Ergonomics**: Streamlined mobile cards in [`QuotationsView.tsx`](src/components/views/QuotationsView.tsx) and [`InvoicesView.tsx`](src/components/views/InvoicesView.tsx) with `min-h-[40px]` primary buttons plus an unclipped **`More`** overflow action menu (with outside-tap dismissal, smart first-card downward placement, and click bubbling isolation on invoice rows), decluttered [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx) on mobile (4 labeled primary actions + **`More`** menu, collapsible **`Print Setup`**, tighter nested padding, and left-aligned Seller/Invoice meta stacking on `< sm`), added Android/mobile left-edge swipe-right to open and swipe-left to close gestures with live 1:1 finger tracking, background page scroll-lock (`touch-none` backdrop + `overscroll-contain`), and smooth `300ms` cubic-bezier easing for the navigation drawer via [`drawerSwipe.ts`](src/utils/drawerSwipe.ts), [`backNavigation.ts`](src/utils/backNavigation.ts), [`Sidebar.tsx`](src/components/layout/Sidebar.tsx), and [`App.tsx`](src/App.tsx), added a sticky Step 2 mobile subtotal & **`Add to Quote`** bar in [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), and added mobile stage tabs (`Approval | Workshop | Dispatch`) in [`DashboardView.tsx`](src/components/views/DashboardView.tsx).
  - **Dark Mode, Bilingual Coverage, Collapsible Settings & Guided Empty States**: Expanded Dark Mode contrast rules for teal/orange/rose badges in [`index.css`](src/index.css), extended full EN/HI localization across [`language.ts`](src/utils/language.ts), [`LanguageContext.tsx`](src/context/LanguageContext.tsx), [`QuotationsView.tsx`](src/components/views/QuotationsView.tsx), [`InvoicesView.tsx`](src/components/views/InvoicesView.tsx), [`CustomersView.tsx`](src/components/views/CustomersView.tsx) (Directory & Lead Pipeline), [`ProductsRatesView.tsx`](src/components/views/ProductsRatesView.tsx), [`WorkshopView.tsx`](src/components/views/WorkshopView.tsx), [`ReportsView.tsx`](src/components/views/ReportsView.tsx), [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx), and [`AdminPanelView.tsx`](src/components/views/AdminPanelView.tsx), collapsed infrequent Team & Branch GSTIN setup behind a toggle in [`SettingsView.tsx`](src/components/views/SettingsView.tsx), added action-oriented empty states across views, and added regression coverage in [`tests/unit/uiAuditRegression.test.ts`](tests/unit/uiAuditRegression.test.ts).
- **User-Friendly App-Wide Error & Status Messages**:
  - Replaced internal developer/infrastructure wording (`gemini-ocr-extract`, `eway-bill-proxy`, `npx supabase`, `GEMINI_API_KEY`, `ALLOWED_ORIGINS`, `RAZORPAY_WEBHOOK_SECRET`, `Migration 0001`, `Edge Function`, `Supabase Cloud`, and raw Postgres/RLS details) with plain, non-technical shop-owner messages (backed by Sentry `Ref:` IDs for technical errors) across [`geminiOcrService.ts`](src/services/geminiOcrService.ts), [`OcrImportModal.tsx`](src/components/modals/OcrImportModal.tsx), [`ewayBillService.ts`](src/utils/ewayBillService.ts), [`eInvoiceService.ts`](src/utils/eInvoiceService.ts), [`gstVaultService.ts`](src/services/gstVaultService.ts), [`pdfShare.ts`](src/utils/pdfShare.ts), [`BillingUpgradeModal.tsx`](src/components/modals/BillingUpgradeModal.tsx), [`SettingsView.tsx`](src/components/views/SettingsView.tsx), [`PublicQuoteView.tsx`](src/components/views/PublicQuoteView.tsx), [`AuthContext.tsx`](src/context/AuthContext.tsx), [`supabaseService.ts`](src/services/supabaseService.ts), [`storage.ts`](src/utils/storage.ts), [`PrintQuoteModal.tsx`](src/components/modals/PrintQuoteModal.tsx), [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx), and [`App.tsx`](src/App.tsx).
- **Clean Web vs. Android Header Chrome & Dashboard Polish**:
  - Removed the `"Common tasks"` / `"सामान्य कार्य"` subtitle badge from the Quick Actions header and simplified `"Order & Dispatch Pipeline"` in [`DashboardView.tsx`](src/components/views/DashboardView.tsx) and [`language.ts`](src/utils/language.ts) (removing the redundant `UPVC Workshop` pill, lifecycle subtitle, and total-quotes-as-orders badge).
  - Removed the static `"Standard Fab Rate Sheet: Active (INR ₹)"` pill/modal from [`Header.tsx`](src/components/layout/Header.tsx) and replaced `"Quick Fab Rate Tier 1 • Active"` in [`Sidebar.tsx`](src/components/layout/Sidebar.tsx) with the live workspace mode & plan tier (`Workshop Pro • ...` / `Quick Shop • ...`).
  - Scoped the steady-state `"Synced"` status button in [`Header.tsx`](src/components/layout/Header.tsx) to native Capacitor Android (`Capacitor.isNativePlatform()`) so the web app header remains uncluttered while online, while still displaying sync/offline alerts if connectivity drops or items are queued, and widened the global search bar (`xl:w-[360px] 2xl:w-[400px]`) so its full placeholder displays cleanly without truncating.

---

## [2026-12-24]

### Changed
- **Comprehensive Mobile-First UI/UX Audit & Layout Hardening (`UX-01` – `UX-10`)**:
  - Added global viewport overflow guard (`overflow-x: clip`, `min-w-0 w-full` flex container constraints) across [`src/index.css`](src/index.css) and [`src/App.tsx`](src/App.tsx), moved mobile toast notifications above [`MobileBottomNav.tsx`](src/components/layout/MobileBottomNav.tsx) (`bottom-20 md:bottom-6`), and passed `onSignOut` into [`Sidebar.tsx`](src/components/layout/Sidebar.tsx).
  - Compacted [`Header.tsx`](src/components/layout/Header.tsx) on mobile viewports (`hidden md:flex` for Language/Theme toggles and `hidden md:inline-flex` for Sign Out while exposing Language, Light/Dark Theme, and Sign Out cleanly inside both the mobile Profile Action Sheet and mobile Slide-Over Drawer in [`Sidebar.tsx`](src/components/layout/Sidebar.tsx)), fixed notification badge corner inset placement (`top-0.5 right-0.5`), and kept 1440px desktop header search/actions inside bounds; added EN/HI translations for `nav.workshop` and `nav.admin` in [`language.ts`](src/utils/language.ts).
  - Replaced rigid desktop-only wide tables with responsive dual layouts (**Mobile Card List** `md:hidden` + scrollable **Desktop Table** `hidden md:block overflow-x-auto`) in [`DashboardView.tsx`](src/components/views/DashboardView.tsx) (Recent Quotations & Orders, with separated `gap-2.5` bordered action buttons), [`QuotationsView.tsx`](src/components/views/QuotationsView.tsx), [`InvoicesView.tsx`](src/components/views/InvoicesView.tsx), [`ProductsRatesView.tsx`](src/components/views/ProductsRatesView.tsx), and [`QuotationTable.tsx`](src/components/quotation/QuotationTable.tsx).
  - Enhanced [`ParametricElevation.tsx`](src/components/diagram/ParametricElevation.tsx) SVG layout: enlarged window/door frame bounds, added dynamic height pill & sliding sash overlay badges rendered cleanly above sashes to eliminate overlapping `100" P1` / `W:` text collisions, and improved dark-mode contrast for bottom sill engineering callouts.
  - Polished responsive controls, nested-interactive removal, pluralization (`1 Item`), `Escape` key dismissal on [`OcrImportModal.tsx`](src/components/modals/OcrImportModal.tsx) and [`BillingUpgradeModal.tsx`](src/components/modals/BillingUpgradeModal.tsx), duplicate `+` cleanup, and accessible `htmlFor`/`id`/`aria-label` associations across [`AuthScreen.tsx`](src/components/auth/AuthScreen.tsx), [`ConfigurationForm.tsx`](src/components/quotation/ConfigurationForm.tsx), [`DashboardView.tsx`](src/components/views/DashboardView.tsx), [`CustomersView.tsx`](src/components/views/CustomersView.tsx), [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx), and [`ReportsView.tsx`](src/components/views/ReportsView.tsx).
  - Added route- and step-level viewport scroll reset (`window.scrollTo({ top: 0, left: 0, behavior: 'auto' })`) on navigation in [`App.tsx`](src/App.tsx) and [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx) so opening a quotation from Dashboard's **Recent Quotations & Orders** (or switching tabs/steps) always opens at the top of the screen.
  - Added `@capacitor/app` + [`backNavigation.ts`](src/utils/backNavigation.ts) hybrid Android Back navigation across [`App.tsx`](src/App.tsx), [`Header.tsx`](src/components/layout/Header.tsx), [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx), and modal views: hardware Back now dismisses open drawers/sheets/modals in LIFO order, steps back through visited wizard steps, returns to callers on uncommitted drill-downs, **pops submitted quotation/invoice forms after save** so Back from post-save directories lands on **Dashboard (Home)** instead of reopening a cleared form, and prompts `"Press back again to exit"` at Dashboard.
  - Refined Login & Register views ([`AuthScreen.tsx`](src/components/auth/AuthScreen.tsx) & [`AuthContext.tsx`](src/context/AuthContext.tsx)): removed internal developer/environment strings (`No Cloud Keys Configured`, `VITE_SUPABASE_URL`, `.env` notices, `Multi-User Workspace v1.0`, `HSN 7610` mismatch) and added a compact mobile brand header so Sign In / Register Shop inputs fit immediately above the fold on Android phones.
  - Updated [`gemini-ocr-extract`](supabase/functions/gemini-ocr-extract/handler.ts) `DEFAULT_GEMINI_OCR_MODELS` to `['gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-flash-lite-latest']` (removing deprecated `gemini-2.5-flash` that returned 404).
  - Documented baseline findings, before/after verification, and regression tests in [`UI_UX_AUDIT_REPORT.md`](UI_UX_AUDIT_REPORT.md) and [`tests/unit/uiAuditRegression.test.ts`](tests/unit/uiAuditRegression.test.ts).

---

## [2026-12-23]

### Added
- **Gemini AI Photo / OCR Importer (`gemini-ocr-extract`)**:
  - Created JWT-protected Supabase Edge Function [`gemini-ocr-extract`](supabase/functions/gemini-ocr-extract/index.ts) (with [`deno.json`](supabase/functions/gemini-ocr-extract/deno.json) import map for `npm:@google/genai@^2.4.0` and `verify_jwt = true` in [`supabase/config.toml`](supabase/config.toml)) using `@google/genai` server-side with `GEMINI_API_KEY` from Supabase secrets, org membership & role checks, rate limiting, strict payload limits, and JSON normalization (`normalizeExtractedOcrItems`) for handwritten measurement sheets and printed rate cards.
  - Added [`geminiOcrService.ts`](src/services/geminiOcrService.ts) (client-side image compression before upload using `supabase.functions.invoke`) and interactive review modal [`OcrImportModal.tsx`](src/components/modals/OcrImportModal.tsx) with separate **Take Photo** (`@capacitor/camera` / `capture="environment"`) and **Gallery** buttons wired to **"Scan Paper / Photo"** in [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx) and [`ProductsRatesView.tsx`](src/components/views/ProductsRatesView.tsx), plus Capacitor Android CORS origins (`https://localhost`, `capacitor://localhost`) in [`security.ts`](supabase/functions/_shared/security.ts).
- **Subscription Tiers (`free` / `starter` / `pro` / `business`) & Razorpay Webhook Stub**:
  - Added [`202612230005_subscription_tiers_razorpay_and_ocr.sql`](supabase/migrations/202612230005_subscription_tiers_razorpay_and_ocr.sql) and [`supabase_schema.sql`](supabase_schema.sql) updates (`organizations.subscription_tier`, `subscription_status`, Razorpay customer/subscription IDs, and locked `subscription_events` table).
  - Created [`subscription.ts`](src/utils/subscription.ts) and [`BillingUpgradeModal.tsx`](src/components/modals/BillingUpgradeModal.tsx) (Monthly/Annual INR plans ₹799, ₹1,499, ₹2,499), updated [`AuthContext.tsx`](src/context/AuthContext.tsx), [`Sidebar.tsx`](src/components/layout/Sidebar.tsx), [`App.tsx`](src/App.tsx), [`WorkshopView.tsx`](src/components/views/WorkshopView.tsx), [`ReportsView.tsx`](src/components/views/ReportsView.tsx), [`SettingsView.tsx`](src/components/views/SettingsView.tsx), and [`printDocument.ts`](src/utils/printDocument.ts) (10 quotes/mo + subtle PDF footer on Free, Workshop/6m Optimizer on `pro`+, Rule 55 Challans/CA Reports/E-Invoicing on `business`).
  - Added [`razorpay-webhook`](supabase/functions/razorpay-webhook/index.ts) Edge Function stub verifying `X-Razorpay-Signature` HMAC-SHA256 via Web Crypto and added unit/security tests in [`tests/unit/sprint4OcrAndSubscriptions.test.ts`](tests/unit/sprint4OcrAndSubscriptions.test.ts).
- **GitHub Actions Edge Function Deploy Workflow**:
  - Added [`.github/workflows/deploy-edge-functions.yml`](.github/workflows/deploy-edge-functions.yml) (`workflow_dispatch`) to deploy `gemini-ocr-extract`, `razorpay-webhook`, or all Edge Functions from GitHub using `SUPABASE_ACCESS_TOKEN` (`--remote=<ref> --yes` for non-interactive Supabase CLI v3) without needing a local Windows CLI binary.
- **Digital E-Signature & Site Photos in Client Approval Portal (`?quoteToken=`)**:
  - Created [`SignaturePadCanvas.tsx`](src/components/quotation/SignaturePadCanvas.tsx) using HTML5 `<canvas>` with Pointer Events (`touch-action: none`) so customers can sign smoothly on mobile phones or via WhatsApp links.
  - Added client-side image compression and Supabase Storage upload helpers (`uploadOrEncodeQuotationSitePhoto`, `uploadOrEncodeSignatureDataUrl`, `MAX_QUOTE_SITE_PHOTOS = 3`) in [`mediaStorageService.ts`](src/services/mediaStorageService.ts) for up to 3 site-reference photos per quotation (with compressed Data URL offline fallback).
  - Updated [`PublicQuoteView.tsx`](src/components/views/PublicQuoteView.tsx), [`QuotationsView.tsx`](src/components/views/QuotationsView.tsx) (1-tap in-app **Open Approval Portal** action), [`PrintQuoteModal.tsx`](src/components/modals/PrintQuoteModal.tsx), [`App.tsx`](src/App.tsx), [`supabaseService.ts`](src/services/supabaseService.ts), [`supabase_schema.sql`](supabase_schema.sql), and migration [`202612230004_quote_signatures_photos_and_crm_leads.sql`](supabase/migrations/202612230004_quote_signatures_photos_and_crm_leads.sql) (`get_public_quote_by_token`, `approve_public_quote_by_token`, `attach_public_quote_photos_by_token`, and Storage buckets `quote-site-photos` / `quote-signatures`).
  - Updated [`printDocument.ts`](src/utils/printDocument.ts) (`generateQuotationPrintHtml` across `architectural`, `compact`, and `premium` templates) to embed the **Digitally Approved** badge, customer signature thumbnail, signer name, approval timestamp, and attached site reference photos.
- **Lightweight CRM Lead Pipeline & Follow-Up Reminders**:
  - Added `LeadStage` (`New Enquiry`, `Site Measured`, `Quote Sent`, `Follow-Up Due`, `Won`, `Lost`) and `CrmLead` types in [`src/types/index.ts`](src/types/index.ts), pure pipeline & bilingual EN/HI WhatsApp reminder helpers in [`leadPipeline.ts`](src/utils/leadPipeline.ts), local persistence (`STORAGE_KEYS.LEADS`) in [`storage.ts`](src/utils/storage.ts), demo leads in [`initialData.ts`](src/data/initialData.ts), and multi-tenant RLS-protected `crm_leads` persistence (`dbFetchLeads`, `dbSaveLead`, `dbDeleteLead`) in [`supabaseService.ts`](src/services/supabaseService.ts) & [`App.tsx`](src/App.tsx).
  - Enhanced [`CustomersView.tsx`](src/components/views/CustomersView.tsx) with a **Lead Pipeline** sub-tab supporting stage filters, inline stage progression, follow-up due badges, 1-click **Message on WhatsApp** reminders, and direct **Quote** conversion.
  - Added [`tests/unit/sprint3PortalAndLeads.test.ts`](tests/unit/sprint3PortalAndLeads.test.ts) and updated [`tests/security/schemaAndStaticSecurity.test.ts`](tests/security/schemaAndStaticSecurity.test.ts).

### Fixed
- **Edge Function Organization Membership Check (`FORBIDDEN_ORG` False Positive Fix)**:
  - Hardened [`SupabaseAdminRestGateway`](supabase/functions/_shared/supabaseAdminClient.ts) so `serviceHeaders` supports both legacy `service_role` JWTs and `sb_secret_` API keys (omitting invalid `Bearer sb_secret_...` headers on PostgREST calls), `getMembership` / `getDefaultOrgForUser` safely fall back to the verified caller's JWT under RLS (`authenticated` role) if `service_role` lacks table grants, and non-OK PostgREST errors throw `BackendDatabaseError` (`502 BACKEND_DB_ERROR`) across all 5 Edge Functions (`gemini-ocr-extract`, `eway-bill-proxy`, `e-invoice-proxy`, `gst-integration-config`, `whatsapp-dispatch`) instead of misleadingly returning `403 FORBIDDEN_ORG` ("You do not belong to the specified organization.").
  - Added idempotent migration [`202612230006_grant_service_role_and_membership_repair.sql`](supabase/migrations/202612230006_grant_service_role_and_membership_repair.sql) and updated [`supabase_schema.sql`](supabase_schema.sql) to explicitly grant `service_role` table/sequence/routine privileges and backfill any `auth.users` missing an active `organization_members` row; also surfaced `organization_members` lookup warnings in [`AuthContext.tsx`](src/context/AuthContext.tsx).
  - Updated [`gemini-ocr-extract`](supabase/functions/gemini-ocr-extract/handler.ts) to default to `gemini-flash-latest` with optional `GEMINI_MODEL` env override and automatic `404` model-lifecycle fallback (`gemini-flash-latest` → `gemini-3.5-flash-lite` → `gemini-2.5-flash`).
- **Profile Photo Sheet Cancellation (Android Back Button & Outside Tap)**:
  - Replaced `@capacitor/camera` `CameraSource.Prompt` (whose native `CameraBottomSheetDialogFragment` could ignore Android Back and outside touches) with explicit `takePhotoDataUrl()` (`CameraSource.Camera`) and `pickGalleryPhotoDataUrl()` (`CameraSource.Photos`) helpers in [`nativeMedia.ts`](src/utils/nativeMedia.ts).
  - Replaced the immediate `handleAvatarTrigger` call in [`Header.tsx`](src/components/layout/Header.tsx) with a dismissible React **Profile & Photo Options** bottom sheet/modal (`isPhotoSheetOpen`) featuring explicit **Take Photo**, **Choose from Gallery**, **Remove Profile Photo**, **Shop & Profile Settings**, and **Cancel** buttons, full outside-backdrop tap dismissal, `Escape` key support, and `popstate` history integration so pressing the Android hardware Back button closes the sheet cleanly without exiting or opening a secondary file picker on cancel.
- **Android Status Bar & Edge-to-Edge Header Overlap**:
  - Switched [`capacitor.config.ts`](capacitor.config.ts) `SystemBars.insetsHandling` explicitly to `'native'` (`style: 'DEFAULT'`) and removed `viewport-fit=cover` from [`index.html`](index.html) so Android 15/16 (`targetSdk 36`) pads the WebView cleanly below the system status bar and above the navigation bar, preventing the top bar from covering Menu, Sync, Language, and Logout buttons; also added CSS safe-area fallback padding in [`Header.tsx`](src/components/layout/Header.tsx), [`Sidebar.tsx`](src/components/layout/Sidebar.tsx), and [`App.tsx`](src/App.tsx).
- **Android Studio / Gradle AGP Compatibility (`AGP 9.0.0` & `compileSdk 36`)**:
  - Downgraded Android Gradle Plugin from `9.4.1` to `9.0.0` in [`android/build.gradle`](android/build.gradle) and [`android/capacitor-cordova-android-plugins/build.gradle`](android/capacitor-cordova-android-plugins/build.gradle), aligned [`android/variables.gradle`](android/variables.gradle) to `compileSdkVersion = 36` / `targetSdkVersion = 36` with AndroidX `core:1.17.0` / `activity:1.12.2` resolution rules, and added [`scripts/patch-android-agp.mjs`](scripts/patch-android-agp.mjs) to `npm run cap:sync` so Capacitor syncs preserve AGP `9.0.0`.

### Added
- **Capacitor Android Wrapper & Native Device Integrations**:
  - Installed `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/camera`, `@capacitor/share`, `@capacitor/network`, and `@capacitor/filesystem`, created [`capacitor.config.ts`](capacitor.config.ts) (`webDir: "dist"` preserving Cloudflare Pages [`wrangler.jsonc`](wrangler.jsonc) web builds), scaffolded [`android/`](android/), updated [`.gitignore`](.gitignore) for Gradle/APK artifacts, and added `cap:sync` / `cap:open` scripts in [`package.json`](package.json).
  - Updated [`pdfShare.ts`](src/utils/pdfShare.ts) to save generated PDFs to `Directory.Cache` via `@capacitor/filesystem` and open the native Android share sheet via `@capacitor/share` when running inside Capacitor native Android (for 1-tap WhatsApp attachment), while retaining Web Share / download fallback on browsers.
  - Wired `@capacitor/network` inside [`syncQueue.ts`](src/utils/syncQueue.ts) (`createNetworkFlushMonitor`, `describeSyncStatus`) and [`App.tsx`](src/App.tsx) to track live online/offline state, emit reactive queue updates (`SYNC_QUEUE_UPDATED_EVENT`), enqueue offline cloud saves, and auto-flush queued mutations when connectivity returns; added [`nativeMedia.ts`](src/utils/nativeMedia.ts) for `@capacitor/camera` profile photo capture.
- **Mobile Field Ergonomics (`360px–412px`), Bottom Bar & Offline Sync Badge**:
  - Added [`MobileBottomNav.tsx`](src/components/layout/MobileBottomNav.tsx) on mobile viewports (`md:hidden`) for the 4 primary actions (**Home**, **Quote**, **Invoices**, **Customers**) with `viewport-fit=cover` safe-area support in [`index.html`](index.html), updated [`Sidebar.tsx`](src/components/layout/Sidebar.tsx) with a slide-over mobile drawer, and removed desktop left-rail offsets on narrow screens in [`App.tsx`](src/App.tsx).
  - Updated [`Header.tsx`](src/components/layout/Header.tsx) with a responsive mobile search toggle and live offline sync status pill (`Offline — N quotes queued`, `Syncing (N)...`, or `Synced`), added `inputMode="decimal"` to numeric dimension/rate/amount inputs across [`ConfigurationForm.tsx`](src/components/quotation/ConfigurationForm.tsx), [`LivePricingCard.tsx`](src/components/quotation/LivePricingCard.tsx), [`QuotationTable.tsx`](src/components/quotation/QuotationTable.tsx), [`SummaryBar.tsx`](src/components/quotation/SummaryBar.tsx), [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), and [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx), and added [`tests/unit/mobileAndSync.test.ts`](tests/unit/mobileAndSync.test.ts).

---

## [2026-12-22]

### Added
- **Beginner-Friendly Step-by-Step PDF User Guide**:
  - Created [`docs/uPVC_Craft_Pro_User_Guide.pdf`](docs/uPVC_Craft_Pro_User_Guide.pdf) — a plain-English, step-by-step operational manual covering Quick vs. Pro mode, bilingual EN/हिंदी usage, Shop Setup, Products & Rates, Customers, Quotations with Indian Soot (`1 in = 8 soot`), Workshop & 6m Bar Optimizer, GST Invoices, E-Way Bill / E-Invoicing, CA Reports & Bank Reco, Staff Role protections, Weekly Backups, and FAQ.
- **Indian Soot Measurement Support (`in`, `in-soot`, `soot`, `mm`, `cm`, `ft`)**:
  - Extended `MeasurementUnit` and `QuotationItem` (`rawWidthSoot`, `rawHeightSoot`) in [`src/types/index.ts`](src/types/index.ts) and added exact soot helpers (`SOOT_PER_INCH = 8`, `MM_PER_SOOT = 3.175`, `inchesAndSootToInches`, `sootToMm`, `inchesToMm`, `inchesToInchesAndSoot`, `formatInchesAndSoot`) in [`calculations.ts`](src/utils/calculations.ts).
  - Enabled paired `In + Soot` (0–7 soot) and standalone `Soot` / `cm` inputs inside [`ConfigurationForm.tsx`](src/components/quotation/ConfigurationForm.tsx), [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx), and [`SettingsView.tsx`](src/components/views/SettingsView.tsx), preserving sub-millimeter precision across [`ParametricElevation.tsx`](src/components/diagram/ParametricElevation.tsx), [`QuotationTable.tsx`](src/components/quotation/QuotationTable.tsx), cut-lists, and `sq.ft` billing.
  - Added unit test suite [`tests/unit/sootDimensions.test.ts`](tests/unit/sootDimensions.test.ts) covering soot-to-mm, `"in + soot"`, cut-lists, and `sq.ft` billing math.
- **Staff Role (`orgRole === 'staff'`) Cost & Margin Redaction**:
  - Added `canViewCostAndMargins` RBAC helper in [`src/core/tenancy/index.ts`](src/core/tenancy/index.ts) and threaded `user.orgRole` from [`App.tsx`](src/App.tsx) into [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), [`ProductsRatesView.tsx`](src/components/views/ProductsRatesView.tsx), and [`WorkshopView.tsx`](src/components/views/WorkshopView.tsx).
  - Hid internal profile/hardware/installation cost breakdowns and custom cost overrides in [`LivePricingCard.tsx`](src/components/quotation/LivePricingCard.tsx), internal add-on surcharge rates in [`ConfigurationForm.tsx`](src/components/quotation/ConfigurationForm.tsx) and [`SettingsView.tsx`](src/components/views/SettingsView.tsx), job cost & profit margin %/₹ and raw material avg costs in [`WorkshopView.tsx`](src/components/views/WorkshopView.tsx), and master base rates in [`ProductsRatesView.tsx`](src/components/views/ProductsRatesView.tsx) while preserving staff quote creation and customer-facing PDF generation.
  - Added SSR security/RBAC test suite [`tests/security/staffRoleRedaction.test.ts`](tests/security/staffRoleRedaction.test.ts) verifying redacted HTML output for `"staff"` vs privileged roles.
- **Workspace UI Mode (`Quick Shop Mode` vs. `Workshop Pro Mode`)**:
  - Added `WorkspaceMode` (`'quick' | 'pro'`) to [`src/types/index.ts`](src/types/index.ts) and [`initialData.ts`](src/data/initialData.ts), persisted per user in [`storage.ts`](src/utils/storage.ts) (`STORAGE_KEYS.WORKSPACE_MODE`, `getStoredWorkspaceMode`, `setStoredWorkspaceMode`) as well as organization `app_settings`.
  - Created first-launch bilingual chooser [`WorkspaceModeModal.tsx`](src/components/modals/WorkspaceModeModal.tsx) and added a **Workspace UI Mode** switcher inside [`SettingsView.tsx`](src/components/views/SettingsView.tsx) so shops can toggle modes cleanly with zero data loss.
  - Updated [`Sidebar.tsx`](src/components/layout/Sidebar.tsx) and [`Header.tsx`](src/components/layout/Header.tsx) in `'quick'` mode to show only **Dashboard**, **Quick Quote**, **Customers**, **Invoices**, **Payments**, and **Settings**, while hiding Workshop & Challans, 1D Optimizer, CA Reports, and E-Invoicing controls across [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx), [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx), and [`SettingsView.tsx`](src/components/views/SettingsView.tsx).
  - Updated [`DashboardView.tsx`](src/components/views/DashboardView.tsx) and [`language.ts`](src/utils/language.ts) so `'quick'` mode displays 4 large touch-friendly action cards (**New Quote**, **Add Customer**, **Create Invoice**, **Record Payment**) with full **English / हिंदी** labels, added persistence/translation tests in [`tests/unit/workshopAndAccounting.test.ts`](tests/unit/workshopAndAccounting.test.ts), and wired a dedicated **Payments & Collections** tab view in [`InvoicesView.tsx`](src/components/views/InvoicesView.tsx) and [`App.tsx`](src/App.tsx).

### Changed
- **Elevation Precision & Configurator Initialization**: Updated [`ParametricElevation.tsx`](src/components/diagram/ParametricElevation.tsx) to label true soot/inch dimensions in exact millimeters (`inchesToMm`) while clamping small SVG proportions cleanly, and added `initialAdvancedMode` support to [`ConfigurationForm.tsx`](src/components/quotation/ConfigurationForm.tsx).

---

## [2026-12-19]

### Added
- **Hardened Multi-Tenant Architecture, Vault & Edge Functions**:
  - Added database migrations [`202612170001_organizations_multitenancy_rls.sql`](supabase/migrations/202612170001_organizations_multitenancy_rls.sql), [`202612170002_gst_vault_operations_audit_ratelimit.sql`](supabase/migrations/202612170002_gst_vault_operations_audit_ratelimit.sql), and [`202612190003_workshop_operations_expenses_storage_portal.sql`](supabase/migrations/202612190003_workshop_operations_expenses_storage_portal.sql) introducing organization workspaces, RBAC memberships (`owner`/`admin`/`accountant`/`staff`), `org_gstins` branches, AES-256-GCM GST/GSP credential vault, operation idempotency (`gst_operations`), rate limits, audit logs, and Storage buckets (`company-logos`, `user-avatars`).
  - Hardened Edge Functions (`gst-integration-config`, `eway-bill-proxy`, `e-invoice-proxy`) with `verify_jwt = true`, CORS allowlists, org/role verification, SSRF guards, EWB `update_part_b` / `cancel` isolated adapters, and E-Invoice `cancel` / `generate_ewb_by_irn` guards returning `501` until certified GSP/IRP onboarding is configured.
  - Added authenticated [`whatsapp-dispatch`](supabase/functions/whatsapp-dispatch/handler.ts) Edge Function (`WHATSAPP_CLOUD_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID`) and wired **Cloud WA** dispatch actions in [`pdfShare.ts`](src/utils/pdfShare.ts), [`PrintQuoteModal.tsx`](src/components/modals/PrintQuoteModal.tsx), and [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx).
- **Track B — Workshop Operations, Delivery Challans, Inventory & Warranty**:
  - Created [`WorkshopView.tsx`](src/components/views/WorkshopView.tsx) and [`workshopUtils.ts`](src/utils/workshopUtils.ts) (wired into [`Sidebar.tsx`](src/components/layout/Sidebar.tsx), [`Header.tsx`](src/components/layout/Header.tsx), and [`App.tsx`](src/App.tsx)) supporting 8-stage Fabrication Job Cards & margin tracking, CGST Rule 55 Delivery Challans + consolidated invoicing, raw material stock movements, a 1D First-Fit Decreasing 6000mm bar cut nesting optimizer (`optimizeBarCutting`), and 10Y/1Y warranty service tickets with full Supabase cloud persistence (`dbFetch*` / `dbSave*` / `dbDelete*`).
- **Track C — Expenses Day Book, Bank CSV Reconciliation, Quote Portal, Team & Multi-Industry**:
  - Added Tab 6 (`expenses_bank`) in [`ReportsView.tsx`](src/components/views/ReportsView.tsx) and [`caReports.ts`](src/utils/caReports.ts) for Non-GST Workshop Expenses Day Book (`exportExpensesDayBookCsv`), Bank Statement CSV import & reconciliation (`parseBankStatementCsv`), plus E-Invoice Register CSV (`exportEInvoicesCsv`) in Tab 5.
  - Added Quotation Revision Snapshots (`R1`, `R2`...) in [`QuotationsView.tsx`](src/components/views/QuotationsView.tsx) and token-gated `?quoteToken=` **Customer 1-Click Approval Portal** ([`PublicQuoteView.tsx`](src/components/views/PublicQuoteView.tsx)) with `get_public_quote_by_token` / `approve_public_quote_by_token` RPCs and local fallback.
  - Added Team Member RBAC management, active Organization switcher (`switchOrganization` in [`AuthContext.tsx`](src/context/AuthContext.tsx)), Multi-GSTIN branch manager with 1-click **"Use for Billing"** switching, and industry switcher presets (`wooden-doors`, `interiors-services`, `architectural_gates`) across [`SettingsView.tsx`](src/components/views/SettingsView.tsx), [`ProductsRatesView.tsx`](src/components/views/ProductsRatesView.tsx), and [`calculations.ts`](src/utils/calculations.ts).
  - Added Supabase Storage upload offloading ([`mediaStorageService.ts`](src/services/mediaStorageService.ts)), offline mutation queue flushing ([`syncQueue.ts`](src/utils/syncQueue.ts)), Vite manual chunking ([`vite.config.ts`](vite.config.ts)), CI pipeline ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)), and comprehensive unit & security test suites (`26` passing tests).

### Fixed
- **Honest GSTIN Lookup & Hardcoded Fallbacks**: Stopped [`gstLookup.ts`](src/utils/gstLookup.ts) from synthesizing fake company names, addresses, mobile numbers, emails, and `"Verified"` badges for unknown 15-character GSTINs; aligned [`CustomerModal.tsx`](src/components/modals/CustomerModal.tsx), [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx), and [`eInvoiceService.ts`](src/utils/eInvoiceService.ts) to remove hardcoded state/`400001` PIN/demo-party fallbacks.
- **Unified Multi-Rate Quotation Totals & Customer State**: Added `computeQuotationTotals` in [`calculations.ts`](src/utils/calculations.ts) so [`DashboardView.tsx`](src/components/views/DashboardView.tsx), [`QuotationsView.tsx`](src/components/views/QuotationsView.tsx), [`App.tsx`](src/App.tsx) revision snapshots/WhatsApp totals, and `dbSaveQuotation` include `extraCharges`, discounts, mixed GST slabs, and `taxpayerScheme` consistently; persisted `state`/`shippingState` in Step-1 quick customer creation.
- **Multi-User Organization Scoping & Cloud Deletes**: Replaced strict `.eq('user_id', userId)` filters in [`supabaseService.ts`](src/services/supabaseService.ts) with `org_id`/RLS-compatible scoping so invited team members can access shared org records, updated [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx) tax badge to render dynamic rates/schemes, added `dbDeleteChallan`/`dbDeleteJob`/`dbDeleteExpense`, and blocked consolidating Delivery Challans across different customers.
- **Bank CSV Header Parsing**: Fixed `parseBankStatementCsv` in [`caReports.ts`](src/utils/caReports.ts) so `"Description"` no longer matches the `"cr"` credit substring check.

---

## [2026-12-17]

### Added
- **Multi-Tenant SaaS E-Invoicing Configurability (`Setup-1` & Track A1 Foundation)**:
  - Added `EInvoiceConfig`, `EInvoiceApplicabilityMode` (`disabled` | `voluntary` | `mandatory`), `EInvoiceGenerationMode` (`manual` | `nic_json` | `gsp_api`), and `EInvoiceEnforcementPolicy` (`flexible` | `strict`) in [`src/types/index.ts`](src/types/index.ts) and [`initialData.ts`](src/data/initialData.ts).
  - Added `resolveEInvoiceConfig()` and `evaluateInvoiceEInvoiceApplicability()` in [`calculations.ts`](src/utils/calculations.ts) to automatically determine IRN eligibility per document (`Tax Invoice` B2B/SEZ/Export vs. auto-skipped `B2C`, `Bill of Supply`, and `Commercial Bill`).
  - Upgraded [`SettingsView.tsx`](src/components/views/SettingsView.tsx) with per-shop E-Invoicing applicability mode, direct `einvoice1.gst.gov.in` GSTIN verification link, IRN generation workflow, Flexible/Strict policy, transaction scope checkboxes (`B2B`, `SEZ/Export`, `Credit/Debit Notes`, `Auto-skip B2C`), and an optional **Print UPI Scan & Pay QR Code** toggle.
- **NIC e-Invoice JSON (`v1.1`) Export & Pure-TS QR Rendering**:
  - Created [`eInvoiceService.ts`](src/utils/eInvoiceService.ts) (`validateEInvoiceReadiness`, `buildNicEInvoicePayload`, `downloadNicEInvoiceJson`) for free portal bulk upload on `einvoice1.gst.gov.in`.
  - Created pure-TypeScript ISO/IEC 18004 QR SVG generator [`qrSvg.ts`](src/utils/qrSvg.ts) supporting both UPI payment URIs and long IRP `SignedQRCode` JWT payloads with zero external runtime dependencies.
  - Updated all 3 invoice templates (`standard`, `compact`, `premium`) in [`printDocument.ts`](src/utils/printDocument.ts) to render the statutory **GST e-Invoice (IRN / Ack No. / Ack Date / IRP Signed QR)** block (never fabricating fake QR codes when `signedQrData` is absent) and optional **SCAN & PAY UPI** QR inside Bank Settlement Details.
- **Invoice Creation, Post-Issue IRN Controls & GSTR-1 Export**:
  - Added Buyer Tax Category selector (`Unregistered B2C`, `Registered B2B`, `Composition`, `SEZ`, `Export`), above-the-fold Step 3 **E-Invoicing** card (`IRN`, `Ack No.`, `Ack Date`, `SignedQRCode`, `Download NIC e-Invoice JSON`), and Strict-mode finalization check in [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx).
  - Added top toolbar **`e-Invoice / IRN`** button and top-of-modal **GST e-Invoice** drawer (`NIC e-Invoice JSON` + `+ Attach IRN / QR`) in [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx).
  - Added `IRN` and `E-Invoice Status` columns to GSTR-1 Sales CSV exports in [`caReports.ts`](src/utils/caReports.ts) and updated [`docs/PM_BA_CA_Review_Remaining_Scope.md`](docs/PM_BA_CA_Review_Remaining_Scope.md).

### Fixed
- **Settings State Sync & Config Resolution**: Fixed `resolveEInvoiceConfig` priority and removed stale-closure overwrites between `onUpdateProfile` and `onUpdateAppSettings` in [`App.tsx`](src/App.tsx) and [`SettingsView.tsx`](src/components/views/SettingsView.tsx).
- **Invoice Modal Close (`X`) Button Overflow**: Separated the modal title + `X` Close button from the wrapping action toolbar in [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx) so `X` is never clipped off-screen, and added `Esc` key / backdrop-click closing.
- **Step 3 Print Format**: Replaced raw `window.print()` on the Step 3 **Print** button in [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx) with `generateInvoicePrintHtml` + `printDocument` so Step 3 prints the formatted A4 Tax Invoice instead of the dark-mode wizard UI.

---

## [2026-12-06]

### Added
- **Indian GST Rule 46 & Rule 138 Tax Invoice Compliance**:
  - Added **Place of Supply (`<State Name> (<2-digit Code>)`)** dropdown (`PLACE_OF_SUPPLY_OPTIONS`, `resolvePlaceOfSupply()`), **Tax Payable on Reverse Charge (`Yes / No`)**, **12-digit E-Way Bill No.** (`isValidEWayBillNumber()`), mandatory **Vehicle No. & E-Way Bill No.** validation on invoices exceeding ₹50,000, **Amount Chargeable in Words** (`numberToIndianCurrencyWords()` formatted as `Rupees ... Only`), and **Invoice Declaration** text (`appSettings.invoice.declaration`) across [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx), [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx), [`printDocument.ts`](src/utils/printDocument.ts), [`gstLookup.ts`](src/utils/gstLookup.ts), [`supabaseService.ts`](src/services/supabaseService.ts), and [`supabase_schema.sql`](supabase_schema.sql).
- **Round Off (Nearest ₹1) Across Quotations & Invoices**:
  - Updated `computeGstTotals(taxableSubtotal, gstRate, applyRoundOff)` and added `formatRoundOff()` in [`calculations.ts`](src/utils/calculations.ts), `roundOff` / `autoRoundOff` fields in [`src/types/index.ts`](src/types/index.ts), live checkboxes in [`SummaryBar.tsx`](src/components/quotation/SummaryBar.tsx), [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), [`PrintQuoteModal.tsx`](src/components/modals/PrintQuoteModal.tsx), [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx), and [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx), printed **Round Off** rows across quotation/invoice templates in [`printDocument.ts`](src/utils/printDocument.ts), and Supabase JSONB/column persistence while keeping legacy document totals unchanged.
- **Per-Item HSN / SAC Support for Mixed Invoices**:
  - Added `hsnCode` to `QuotationItem` ([`src/types/index.ts`](src/types/index.ts)) and exported `COMMON_HSN_CODES` suggestions in [`gstLookup.ts`](src/utils/gstLookup.ts) (`39252000` uPVC, `76101000` Aluminium, `70071900`, `70080090`, `73141990`, `83024190`, `995461` Installation SAC).
  - Added per-row and quick-add editable **HSN / SAC** inputs in [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx) and [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx), plus an **HSN / SAC** table column and `Mixed (...)` consignee header indicator across all 3 invoice templates in [`printDocument.ts`](src/utils/printDocument.ts).
- **Product Catalog Dropdown & 4-Unit Dimension Entry in Invoices**:
  - Added a grouped **Select Product** catalog dropdown (`rateSheet` passed from [`App.tsx`](src/App.tsx)) with custom item support and automatic ₹/sq.ft rate fill in Step 2 of [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx).
  - Added selectable measurement units (**Inches `in`**, **Millimeters `mm`**, **Centimeters `cm`**, **Feet `ft`**) with Width × Height inputs and automatic `Sq.Ft` calculation (plus manual override and inline table editing).

### Changed
- **Full-Screen 3-Step Create & Edit Invoice Wizard**:
  - Redesigned [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx) into a clean full-screen 3-step workflow (*Step 1: Buyer & Dispatch*, *Step 2: Items & Freight*, *Step 3: Tax Review & Finalize*) matching `NewQuotationBuilder.tsx`.
  - Updated **Edit Invoice** in [`App.tsx`](src/App.tsx), [`InvoicesView.tsx`](src/components/views/InvoicesView.tsx), and [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx) to open directly inside [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx) at **Step 2**, preserving locked `invoiceNumber`, recorded `payments`, `advanceReceived`, and original `QuotationItem` specifications while enabling full-screen inline item editing.
  - Aligned default `appSettings.invoice.hsnCode` in [`initialData.ts`](src/data/initialData.ts) to `39252000` and updated the GST note in [`SettingsView.tsx`](src/components/views/SettingsView.tsx).

### Fixed
- **Clean Blank Initial Invoice Items & Customer Import Integrity**:
  - Removed pre-populated sample items and placeholder qty/sq.ft/rate defaults when creating a new invoice in [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx).
  - Removed hardcoded quick-test GSTIN preset chips and ensured picking an existing customer preserves company name, contact person, address, city, and GSTIN (`preserveExistingDetails` flag in `handleGstChange`).
- **Duplicate Extra Charge Preset Prevention**:
  - Prevented duplicate additions of `Transportation / Freight`, `Loading & Unloading`, and `Crane / Hoisting` across [`CreateInvoiceView.tsx`](src/components/views/CreateInvoiceView.tsx), [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx), and [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), switching added presets to a `✓ ... Added` badge and enabling inline ₹ amount editing.

---

## [2026-12-05]

### Added
- **Multi-Tenant Authentication & Cloud Sync (Phase 1 & Phase 2)**:
  - Added [`AuthContext.tsx`](src/context/AuthContext.tsx), [`AuthScreen.tsx`](src/components/auth/AuthScreen.tsx), and [`AccountStatusScreen.tsx`](src/components/auth/AccountStatusScreen.tsx) supporting Supabase Cloud Auth as well as Local Multi-Account Mode and Demo Shop fallback.
  - Added `emailRedirectTo` origin forwarding on signup and an inline **Resend verification email** button on `AuthScreen` when login reports unconfirmed email.
  - Added [`supabase_schema.sql`](supabase_schema.sql) and [`supabaseService.ts`](src/services/supabaseService.ts) with tenant-isolated tables, RLS policies, schema grants, `is_super_admin()` helper, `protect_profile_role_status()` role/status tamper-guard trigger, and `admin_get_user_stats()` aggregate RPC.
  - Added **Admin Console** ([`AdminPanelView.tsx`](src/components/views/AdminPanelView.tsx)) accessible exclusively to `super_admin` users (`Sidebar` + `Header` routing) to search/filter workshops, approve pending accounts, suspend/activate access, toggle roles, view aggregate tenant counts (`customers`, `quotations`, `invoices`), and copy Supabase signup-mode SQL helpers.
- **First-Login Workshop Onboarding Checklist**:
  - Added a dismissible 4-step **Complete Your Workshop Setup** card in [`DashboardView.tsx`](src/components/views/DashboardView.tsx) tracking Shop Address & Phone, GSTIN Registration, Bank & UPI Details, and Company Logo with direct navigation to the Shop Identity settings tab.
- **Custom uPVC Profile Brands & Foil Series Manager**:
  - Added `ProfileBrandOption` ([`src/types/index.ts`](src/types/index.ts)) and `DEFAULT_PROFILE_BRANDS` ([`src/data/initialData.ts`](src/data/initialData.ts)) persisted under `app_settings`.
  - Enabled adding and removing custom supplier profile brands (with automatic White / Wooden Foil / Anthracite Grey CAD mapping) across [`ProductsRatesView.tsx`](src/components/views/ProductsRatesView.tsx), [`SettingsView.tsx`](src/components/views/SettingsView.tsx), and inline (`+ Add Brand`) inside [`ConfigurationForm.tsx`](src/components/quotation/ConfigurationForm.tsx).
- **Flexible Item Pricing Modes**:
  - Added `PricingMode` (`auto` from rate sheet, `custom_sqft` rate override, and `fixed_unit` lump-sum price per unit) in [`LivePricingCard.tsx`](src/components/quotation/LivePricingCard.tsx), [`QuotationTable.tsx`](src/components/quotation/QuotationTable.tsx), [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx), and Supabase persistence (`__pricingMode` / `__fixedUnitPrice` inside `quotation_items.accessories` JSONB).
- **Selectable Print Dimension Units & Smart PDF Filenames**:
  - Added `DimensionDisplayMode` (`in-mm`, `all`, `in`, `mm`, `ft`) selector to both [`PrintQuoteModal.tsx`](src/components/modals/PrintQuoteModal.tsx) and [`InvoiceDetailModal.tsx`](src/components/modals/InvoiceDetailModal.tsx), backed by shared lossless helper `getItemDimensionDisplays` in [`calculations.ts`](src/utils/calculations.ts) and wired across all preview and printable HTML templates in [`printDocument.ts`](src/utils/printDocument.ts).
  - Added `buildDocumentBaseTitle` / `buildDocumentFilename` in [`printDocument.ts`](src/utils/printDocument.ts) and temporary `document.title` binding during `window.print()` so **Print / Save as PDF** and **Download Document** default to `{Quotation/Invoice Number}_{Customer Name}` (e.g., `QUO-2026-100_Dwarka Infocom Private Limited.pdf`).
- **Shop City, State, PIN & Email Inputs**:
  - Added **City**, **State**, **PIN Code**, and **Shop Email Address** inputs inside **Settings → Shop Identity** ([`SettingsView.tsx`](src/components/views/SettingsView.tsx)) with automatic state detection from GSTIN prefix.

### Changed
- Renamed `Site Fitting & Silicone Sealing` / `Site Fitting & Weather Seal` labels to **Installation Charges** across printouts ([`PrintQuoteModal.tsx`](src/components/modals/PrintQuoteModal.tsx), [`printDocument.ts`](src/utils/printDocument.ts)) and builder/settings UI ([`ConfigurationForm.tsx`](src/components/quotation/ConfigurationForm.tsx), [`SummaryBar.tsx`](src/components/quotation/SummaryBar.tsx), [`LivePricingCard.tsx`](src/components/quotation/LivePricingCard.tsx), [`SettingsView.tsx`](src/components/views/SettingsView.tsx)).
- Removed `Tier: ...` rate tier label and `Tag:` prefix from printed quotation/invoice descriptions, as well as `Scope: Supply Only (No on-site fitting)` and `Supply Only (No Fitting)` text when installation is unchecked.

### Fixed
- **Shop Profile Auto-Reset During Setup**: Fixed cloud hydration race condition in [`App.tsx`](src/App.tsx) (`hasUserEditedProfileRef`), guarded unsaved edits against `useEffect([profile])` overwrites in [`SettingsView.tsx`](src/components/views/SettingsView.tsx), enforced 15-char `gstin` sanitization in [`supabaseService.ts`](src/services/supabaseService.ts), and surfaced cloud upsert errors via toast instead of silently ignoring failures.
- **Saved Supabase Quotations Not Appearing**: Fixed `hasHydratedCloudRef` cancellation race caused by `onAuthStateChange` object reference updates in [`App.tsx`](src/App.tsx), added separate-query fallback in `dbFetchQuotations` / `dbFetchInvoices` ([`supabaseService.ts`](src/services/supabaseService.ts)) when PostgREST embedded joins fail, and added a visible retry banner on cloud fetch failures.
- **Hardware & Rollers Cost Calculation**: Fixed `hardwareCostPerUnit` in [`NewQuotationBuilder.tsx`](src/components/views/NewQuotationBuilder.tsx) and `getHardwareCostPerUnit()` in [`calculations.ts`](src/utils/calculations.ts) so unchecking **Heavy Duty Rollers** (or both hardware checkboxes) properly reduces hardware cost to ₹300 or ₹0 instead of keeping a ₹300 floor.
- **Hardcoded `Maharashtra` & `Pune` Print Addresses**: Replaced hardcoded `, Maharashtra` on customer site addresses with `customer.shippingState || parseGstinStructure(customer.gstin)` lookup, removed `'Pune'` / `'Maharashtra'` initial seed defaults for new accounts, and skipped blank city/state/pin separators in print templates.
- **Onboarding Setup Card Flash on Refresh**: Decoupled `dbFetchBusinessProfile` from the full multi-table `Promise.all` fetch in [`App.tsx`](src/App.tsx) and suppressed rendering the setup checklist during initial cloud profile hydration (`isCloudProfileHydrating`), auto-dismissing once all 4 items are complete.

---

## [2026-10-24]

### Fixed
- **SummaryBar & Step 2 Progression ReferenceError**:
  - Fixed `Uncaught ReferenceError: hasItems is not defined` in [`SummaryBar.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/quotation/SummaryBar.tsx) by declaring `const hasItems = items.length > 0;`, enabling seamless progression to Step 2 and clean button guarding.
  - Resolved strict TypeScript checks across [`InvoiceDetailModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/InvoiceDetailModal.tsx), [`CustomerDetailModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/CustomerDetailModal.tsx), [`NewQuotationBuilder.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/views/NewQuotationBuilder.tsx), [`printDocument.ts`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/utils/printDocument.ts), and [`src/types/index.ts`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/types/index.ts) with `npx tsc --noEmit` passing with 0 errors.

### Added
- **Full CRUD Operations for Existing Customers Across Workspace**:
  - **Quotation Builder Step 1 Client Management** ([`NewQuotationBuilder.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/views/NewQuotationBuilder.tsx)):
    - **Read / View**: Added a 1-click **View Details** button (`Eye` icon) on every existing customer card in "Choose Existing Customer" mode to inspect complete customer profiles, financial balances, quotation histories, and invoices via [`CustomerDetailModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/CustomerDetailModal.tsx).
    - **Update / Edit**: Added an **Edit Details** button (`Edit2` icon) on each customer card in the selection grid AND on the right-hand **Selected Client for Quote** spotlight card. Users can now modify contact name, company name, phone, email, billing address, city, shipping address, and GSTIN directly from the quotation builder without navigating away. Changes instantly sync to the active quotation and persist to the master database.
    - **Delete**: Added a **Delete** button (`Trash2` icon) on customer cards with an explicit confirmation dialog. Deleting a customer removes them from the database and automatically resets the active quotation customer if they were currently selected (properly re-engaging sequential step locks).
    - **Switch / Change Client**: Added a convenient **"Switch or Change Client"** button on the Selected Client card to quickly deselect or pick another customer account.
  - **Quotation Client Modal CRUD Integration** ([`CustomerModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/CustomerModal.tsx)):
    - Added inline **Edit** (`Edit2`) and **Delete** (`Trash2` with confirmation) action buttons to each customer item on the "Quotation Clients" selection tab.
    - Clicking Edit transitions to a dedicated "Edit Customer Information" view with all customer fields pre-filled, saving updates back to the master registry and updating active selection.
  - **Tax Invoice Customer Record Picker** ([`CreateInvoiceView.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/views/CreateInvoiceView.tsx)):
    - Added an **"Or Pick Existing Customer Record"** quick selector dropdown, allowing users to choose an existing customer and auto-populate company name, phone, billing address, shipping address, and GSTIN in one click.
  - **Database & State Synchronization** ([`App.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/App.tsx) & [`DashboardView.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/views/DashboardView.tsx)):
    - Connected `handleUpdateCustomer` and `handleDeleteCustomer` to `NewQuotationBuilder` and `DashboardView`.
    - Automatically clears active quotation customer when the selected customer is deleted, keeping quotation gating consistent.

### Changed
- **Quotation Builder Step 1 Header Streamlined**:
  - Removed the redundant quotation number badge prefix and the duplicate right-hand side `Quotation Date` and `Valid Until` cards from the "Step 1: Customer Details & Job Information" card in [`NewQuotationBuilder.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/views/NewQuotationBuilder.tsx), since all of these fields are already prominently featured and interactively editable directly in the top persistent action ribbon.

### Added
- **Sequential Step Gating & Project-Wide Validations**:
  - **Enforced Step-by-Step Quotation Progression**:
    - **Step 1 Client Gate**: Disabled access to Step 2 (Product Studio) and Step 3 (Review & Finalize) until a valid customer has been selected or registered. When no customer is selected, Step 2 and Step 3 in the stepper strip are visually locked (`<Lock /> Locked` badge, opacity reduction, `cursor-not-allowed`) and user attempts to click them are guarded with clear user prompts.
    - **Step 1 Placeholder State**: Added an empty/unselected client state card in Step 1 explaining that a customer must be chosen to unlock Step 2, featuring a disabled `Proceed to Step 2` button until selection.
    - **Step 2 Items Gate**: Disabled access to Step 3 until at least one window or door configuration has been added. Step 3 in the stepper strip and the bottom `Proceed to Step 3` button remain locked until `items.length > 0`.
    - **Fresh Quotation Reset**: Initialized fresh quotations with an empty customer state (`{ id: '', name: '', mobile: '', address: '', city: '' }`) so new estimates always enforce Step 1 customer assignment.
  - **Quotation Action & Dimension Validations**:
    - **Dimension Validation in CAD Studio** ([`ConfigurationForm.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/quotation/ConfigurationForm.tsx)): Disabled `+ Add Item to Current Quotation` if Width, Height, or Quantity is zero or negative, accompanied by an inline warning alert.
    - **Summary Bar Guarding** ([`SummaryBar.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/quotation/SummaryBar.tsx)): Disabled `Save Quotation`, `Save PDF`, `Share WhatsApp`, and `Create GST Invoice` buttons if quotation has no items, with a contextual warning banner.
    - **Quotation Finalize Guarding** ([`App.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/App.tsx)): Prevented saving, WhatsApp sharing, or GST invoice creation without a valid customer and configured items.
  - **Create Invoice & Modal Validations**:
    - **Create Invoice Gating** ([`CreateInvoiceView.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/views/CreateInvoiceView.tsx)): Added validation requiring customer name, mobile, and at least one line item before invoice creation. Added advance payment check preventing advance receipts from exceeding total invoice amount, plus inline dismissible error banners and disabled generate buttons.
    - **Invoice Edit & Payment Limits** ([`InvoiceDetailModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/InvoiceDetailModal.tsx)): Added validation preventing blank customer names/mobiles, empty item lists, and payments exceeding remaining balance due.
    - **Customer Directory Validations** ([`CustomerModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/CustomerModal.tsx) & [`CustomerDetailModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/CustomerDetailModal.tsx)): Enforced required customer names and 10-digit mobile number checks before saving new or updated customer records.
- **Invoice Notes & Special Terms Persistence, View-Mode Rendering & Full Print Integration**:
  - **Full Lifecycle Notes Support**: Enabled entering and editing custom notes and special terms across both initial invoice creation (`CreateInvoiceView.tsx`) and the detailed invoice editor (`InvoiceDetailModal.tsx`).
  - **Auto-Inheritance from Quotation**: When generating a GST invoice from a quotation or selecting a quote in `CreateInvoiceView.tsx`, custom quotation notes are automatically carried over into the invoice's special terms.
  - **Dedicated View-Mode Presentation**: Resolved the issue where notes appeared "not saved" by adding a dedicated view card in `InvoiceDetailModal.tsx` and dynamically binding the modal's Terms section to `invoice.notes` with a clean fallback to default 10-Year warranty terms.
  - **Universal Statutory Print Integration**: Enhanced all 3 invoice print templates (`standard`, `compact`, `premium`) and quotation templates in `src/utils/printDocument.ts` to cleanly format and print `Special Terms & Notes` with preserved whitespace and HTML safety.
  - **Instant Modal State Synchronization**: Enhanced `InvoicesView.tsx` to immediately sync `selectedInvoice` state upon saving edits, guaranteeing real-time UI updates without latency.
  - **Live Unsaved Edits Printing**: Implemented `getEffectiveInvoice()` in `InvoiceDetailModal.tsx` so clicking Print or Download Standalone HTML immediately incorporates any in-flight edits even prior to pressing Save Changes.
- **Tailored Hindi Localization Scope (Dashboard, Navigation & Settings Focus)**:
  - Scoped Hindi language support specifically to the **Main Dashboard** (`DashboardView.tsx`), top **Header** navigation & search, **Sidebar** navigation tabs, and **Shop Settings** (`SettingsView.tsx`).
  - Restored clean, standard English industry terms across the **Quotation Builder** (`SummaryBar.tsx`, CAD elevation canvas, profile brands, hardware, glass specifications) and **Invoice Billing & Calculation** workflows, keeping technical fenestration terminology unambiguous and standard.
- **Hindi Language Support (हिंदी भाषा विकल्प)**:
  - Implemented an internationalization (i18n) engine (`src/utils/language.ts` and `src/context/LanguageContext.tsx`) supporting seamless switching between **English (`en`)** and **Hindi (`hi`)**.
  - **1-Click Header Language Toggle**: Added an accessible language toggle button (`[🌐 English / हिंदी]` with `EN`/`हिं` indicator badge) in the top persistent header navigation (`Header.tsx`) for instant 1-click toggling from any screen.
  - **Language Preferences in Shop Settings**: Added a dedicated **Application Language / भाषा** management section in `SettingsView.tsx` with interactive selection cards for English and हिंदी (Hindi).
  - **Full Workspace Localization**: Localized primary navigation tabs (Sidebar), Header search placeholders & live tab titles, Dashboard metrics, greeting banners, quick action buttons, workshop fabrication & dispatch pipeline stages, and Recent Quotations table filters.
  - **Persistent Storage & HTML Lang Synchronization**: Language preference is automatically persisted to `localStorage` (`upvc_app_language`) and synchronizes with `document.documentElement.lang` for accessible browser and screen reader rendering.
- **Shipping Address Option with "Same as Billing Address" Checkmark**:
  - Integrated dedicated Shipping / Consignee Address configuration alongside Registered Billing Address across **Create Invoice** (`CreateInvoiceView.tsx`), **Invoice Detail / Edit Modal** (`InvoiceDetailModal.tsx`), **Customer Directory Modal** (`CustomerModal.tsx`), and **Customer Detail Modal** (`CustomerDetailModal.tsx`).
  - Added interactive **"Same as billing address"** checkmark toggle: when checked, automatically populates and synchronizes shipping address, city, and state with the billing address in real-time; when unchecked, enables full customization of a separate physical site delivery / installation destination.
  - Enhanced all 3 statutory invoice print layouts (`standard`, `compact`, `premium`) in `printDocument.ts` to prominently itemize both **Billed To / Buyer** and **Shipped To / Consignee** (with a `(Same as Billing Address)` indicator when unified) matching official GST statutory tax requirements.
  - Updated `PrintQuoteModal.tsx` across all 4 quotation templates to reflect customer shipping / site installation addresses when specified.
- **Invoice Editing Parity with Create Invoice**:
  - **Native Calendar View for Invoice Date & Due Date**: Replaced manual text typing for invoice date in `InvoiceDetailModal.tsx` and `CreateInvoiceView.tsx` with native HTML5 `<input type="date">` calendar pickers, offering instant visual date selection while retaining formatted Indian business display dates (`DD MMM YYYY`).
  - **Transportation & Additional Freight Editor**: Brought full feature parity to Edit Invoice by implementing the interactive "Additional Charges & Transportation" editor with one-click presets (*Transportation / Freight ₹1,500*, *Loading & Unloading ₹800*, *Crane / Hoisting Lifting ₹2,500*, and expandable *+ Custom Fee* form) directly within `InvoiceDetailModal.tsx`.
  - **Dynamic Real-Time Recalculations**: Live recalculation of taxable subtotal (items + freight), statutory GST (intra-state CGST+SGST 9%+9% or inter-state IGST 18%), and net balance due when editing transportation charges or fenestration quantities.
  - **Invoice Notes & Special Terms Editor**: Added invoice notes / special warranty terms textarea to `InvoiceDetailModal.tsx` edit mode with automatic persistence.
  - **1-Click Edit Action from Invoices Table**: Added an instant **Edit Invoice** action button (`Edit2` icon) directly in the invoice list table within `InvoicesView.tsx` to launch the modal directly in edit mode.
- **Multiple Document Print Templates & Configurable Print Options**:
  - **4 Distinct Professional Quotation Templates**:
    - `Architectural CAD Specification` (`architectural`): Full engineering blueprint with vector elevation diagrams, dimension badges, DIN EN 12608 Class A notes, 10-Year profile warranty, milestones, and dual signatures.
    - `Executive B2B / Contractor Schedule` (`compact`): High-density tabular layout optimized for builders, civil contractors, and commercial BOQs with dual dimensions (inches + mm) and condensed financial summary.
    - `Luxury Villa / Client Presentation Proposal` (`premium`): Deep navy & gold gradient header banner, prestige value proposition badges (German Engineering, Acoustic Shielding, Anti-UV Guarantee, Multi-Point Security), elegant item cards with elevation diagrams, and gold-accented totals.
    - `Workshop Fabrication & Site Installation Slip` (`workshop`): Dedicated production and installation slip displaying window tags, CAD diagrams, cutting dimensions in both inches and exact mm, profile brand and glass packages, a 6-point on-site installation quality checklist, and **zero pricing/financial data** to keep workshop operations clean and protected.
  - **3 Distinct Statutory & Commercial Invoice Templates**:
    - `Standard Official GST Tax Invoice` (`standard`): Official statutory tax invoice layout with CGST/SGST/IGST breakdown, HSN 76101000, bank settlement, and payment ledger.
    - `Executive B2B Commercial Invoice` (`compact`): High-density corporate invoice layout with concise metadata, PO reference, and tax computation.
    - `Luxury Branded Tax Bill` (`premium`): Styled navy and gold header banner, gilded status badges (Paid/Due), official company emblem, and 10-Year Warranty certification seal.
  - **Interactive Template Selector & Print Options Toolbar**:
    - Integrated segmented template selectors and live option checkboxes into both `PrintQuoteModal` and `InvoiceDetailModal`: `CAD Elevations`, `Bank / UPI Details`, and `Terms & Scope` for quotes; `Bank Details` and `Payment History` for invoices.
    - Both the live on-screen modal viewport (`.printable-sheet`), the direct browser print / PDF output (`window.print()`), and downloaded standalone HTML files (`downloadPrintableHtml`) dynamically mirror the active template and option toggles.
  - **Default Print Template Preferences in Shop Settings**:
    - Added "Default Print Template" dropdown selectors in `SettingsView` under both Quotation Settings and Invoice Settings, persisting user template defaults across sessions.
- **Interactive Notification Center & Activity Dropdown**:
  - Activated the header notification bell (`Bell` icon) with a full-featured dropdown panel.
  - Dynamically calculates live shop activity: pending quotations awaiting customer follow-up, confirmed orders ready for 45° profile cutting in workshop, and invoices with outstanding balance due.
  - Includes real-time unread counter badge, "Mark read" button, filter tabs (`All`, `Unread`, `Orders`, `Payments`), outside click auto-dismissal, and 1-click direct navigation to the target quotation or invoice.
- **Distinct Company Brand Emblem vs User Profile Picture**:
  - Added dedicated **Company Logo / Brand Emblem** (`companyLogoUrl` in `BusinessProfile`) in Shop Settings: strictly printed on official Quotation Preview sheets (`PrintQuoteModal`), tax invoices, and downloaded PDF documents (`printDocument.ts`).
  - Separated the **User Profile Picture** (`avatarUrl`): displayed exclusively within the app (in the top header navigation blue circle) with a fallback to user initials (`RP`), and explicitly prevented from printing on any customer documents.
  - Added independent upload and removal controls for both the official company emblem and user profile photo in `SettingsView` (under *Shop Identity*).
- **Complete Product Catalog & Master Rate Sheet Synchronization**:
  - Synchronized `INITIAL_RATE_SHEET` with `PRODUCT_TYPOLOGIES` to include all 17 standard UPVC product typologies (7 Windows, 6 Doors, 2 Ventilators, 2 Custom/Partitions), adding the missing `custom-upvc-product` rate entry.
  - Implemented automatic backward-compatibility migration in `App.tsx` ensuring stored browser profiles automatically merge any missing typologies from the master rate book.
  - Upgraded **Products & Master Rate Sheet** view (`ProductsRatesView.tsx`) with category filter tabs (`All`, `Windows`, `Doors`, `Ventilators`, `Custom`), real-time search, visual CAD preview thumbnails for each typology, and benchmark comparison indicators.
- **Light Mode & Dark Mode Theme Engine**:
  - Implemented persistent theme management (`src/utils/theme.ts`) with automatic detection of system preference (`prefers-color-scheme`) and persistence across browser sessions via `localStorage`.
  - Added dedicated **Light Mode / Dark Mode toggle button** in the top persistent `Header` (Sun/Moon icon with animated transitions and tooltips).
  - Added accessible quick toggle button in the bottom section of `Sidebar` (supporting both expanded and collapsed icon-only states).
  - Added **Theme & Visual Appearance** management section in `SettingsView` (under Shop Identity) with interactive preview cards for Light Mode and Dark Mode.
  - Comprehensive dark mode CSS styling in `src/index.css` supporting dark navy backgrounds (`#0b1120`, `#0f172a`), refined slate borders, high-contrast typography, custom dark scrollbars, and dark form controls.
  - Protected printable documents and A4 print simulation sheets (`.printable-sheet`) to preserve crisp white paper fidelity for accurate quotation and invoice printing.

### Fixed
- **Create GST Invoice from Quotation & Summary Bar**:
  - Fixed an uncaught runtime exception (`TypeError: Cannot read properties of undefined (reading 'reduce')`) triggered when clicking the "Create GST Invoice" button in `SummaryBar.tsx`, caused by passing the React synthetic mouse event object directly as the quotation parameter to `handleFinalizeInvoice`.
  - Added strict object signature validation (`isRealQuote`) in `handleFinalizeInvoice` in `App.tsx` and wrapped the click handler `() => onFinalizeInvoice()` in `SummaryBar.tsx`.
  - Added `handleFinalizeFromSummary` in `NewQuotationBuilder.tsx` to construct and pass the complete quotation snapshot (with line items, dimensions, extra charges, and customer details).
  - Ensured quotations finalized into invoices are automatically added to/updated in the quotations registry (`quotations`) with `status: 'invoiced'`.
  - Added empty quotation item validation with user-friendly alerts preventing creation of zero-item invoices.
  - Implemented automatic focus and opening (`initialSelectedInvoiceId`) in `InvoicesView.tsx` so the newly generated GST Invoice immediately opens in `InvoiceDetailModal` for instant inspection, payment recording, and printing.
  - Added a 1-click "Create GST Invoice" action directly in `PrintQuoteModal.tsx` top action bar for rapid quotation-to-invoice conversion during print preview.
- **Print Button Action & Native Print Dialog Activation**:
  - Eliminated the confusing "Print Ready" button state toggle loop in `PrintQuoteModal`, `InvoiceDetailModal`, and `CutListModal`.
  - Replaced the failing offscreen iframe mechanism (`top: -9999px; opacity: 0;` which Chromium silently blocked) with direct, synchronous in-DOM printing via `#applet-print-container` and `window.print()`.
  - Clicking "Print / Save as PDF" immediately and reliably triggers the browser's native print / save dialog on the first click and subsequent clicks without getting stuck in a toggling state.

### Changed
- **Sidebar Bottom Bar Cleanup**:
  - Removed the Appearance/Theme switch toggle row from the bottom of `Sidebar.tsx` (both expanded and collapsed states), keeping the sidebar uncluttered and focused on core navigation, while preserving primary theme toggling via the top `Header` button and `SettingsView` preferences.
- **Dark Mode UI Overhaul & Contrast Optimization (Dashboard & Center Panels)**:
  - **4 Top Summary Metric Cards**: Restored high-contrast legibility for Fabrication and Monthly Sales values with bright vibrant accents (`dark:text-indigo-400`, `dark:text-emerald-400`); replaced blinding pastel sticker badges with subtle translucent pills (`dark:bg-*-500/15`, `dark:border-*-500/30`, `dark:text-*-400`); enhanced borders and hover elevation states (`dark:bg-slate-900/90`, `dark:border-slate-800`).
  - **Quick Actions Panel**: Enhanced action buttons with dark surface depth (`dark:bg-slate-800/60`, `dark:border-slate-800`), refined icon wrappers (`dark:bg-slate-900`, `dark:border-slate-700`), crisp typography (`dark:text-slate-200`), and smooth accent hover halos.
  - **Fabrication & Order Pipeline (Stages 1, 2 & 3)**: Fixed unreadable dark-on-dark headings (`text-indigo-950` -> `dark:text-indigo-200`, `text-emerald-950` -> `dark:text-emerald-200`) and subtext (`dark:text-indigo-300/80`, `dark:text-emerald-300/80`); elevated column backings (`dark:bg-slate-950/60`, `dark:bg-indigo-950/25`, `dark:bg-emerald-950/25`); styled inner order cards (`dark:bg-slate-900`, `dark:border-slate-800`, `dark:shadow-md`); updated action buttons (WhatsApp, Cut-List, Bill, Dispatch Update) to dark-mode translucent buttons with crisp borders.
  - **Recent Quotations Table & Filters**: Transformed table container, search bar, and status/date dropdown selectors with dark slate inputs and subtle focus rings; updated table head (`dark:bg-slate-950/70`, `dark:text-slate-400`); restyled quotation rows with subtle hover transitions (`dark:hover:bg-slate-800/40`), vibrant quote reference numbers (`dark:text-blue-400`), and balanced status badges (`draft`, `sent`, `confirmed`, `invoiced`).
  - **Global Dark Mode CSS Rules (`src/index.css`)**: Switched blunt card overrides to 0-specificity `:where()` selectors so Tailwind `dark:` classes take proper precedence; added comprehensive dark-mode adaptations for all pastel badges, borders, opacity tints, and colored headings across the entire application.

---

## [2026-10-21]

### Added
- **Sequential Step Gating & Project-Wide Validations**:
  - **Enforced Step-by-Step Quotation Progression**:
    - **Step 1 Client Gate**: Disabled access to Step 2 (Product Studio) and Step 3 (Review & Finalize) until a valid customer has been selected or registered. When no customer is selected, Step 2 and Step 3 in the stepper strip are visually locked (`<Lock /> Locked` badge, opacity reduction, `cursor-not-allowed`) and user attempts to click them are guarded with clear user prompts.
    - **Step 1 Placeholder State**: Added an empty/unselected client state card in Step 1 explaining that a customer must be chosen to unlock Step 2, featuring a disabled `Proceed to Step 2` button until selection.
    - **Step 2 Items Gate**: Disabled access to Step 3 until at least one window or door configuration has been added. Step 3 in the stepper strip and the bottom `Proceed to Step 3` button remain locked until `items.length > 0`.
    - **Fresh Quotation Reset**: Initialized fresh quotations with an empty customer state (`{ id: '', name: '', mobile: '', address: '', city: '' }`) so new estimates always enforce Step 1 customer assignment.
  - **Quotation Action & Dimension Validations**:
    - **Dimension Validation in CAD Studio** ([`ConfigurationForm.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/quotation/ConfigurationForm.tsx)): Disabled `+ Add Item to Current Quotation` if Width, Height, or Quantity is zero or negative, accompanied by an inline warning alert.
    - **Summary Bar Guarding** ([`SummaryBar.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/quotation/SummaryBar.tsx)): Disabled `Save Quotation`, `Save PDF`, `Share WhatsApp`, and `Create GST Invoice` buttons if quotation has no items, with a contextual warning banner.
    - **Quotation Finalize Guarding** ([`App.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/App.tsx)): Prevented saving, WhatsApp sharing, or GST invoice creation without a valid customer and configured items.
  - **Create Invoice & Modal Validations**:
    - **Create Invoice Gating** ([`CreateInvoiceView.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/views/CreateInvoiceView.tsx)): Added validation requiring customer name, mobile, and at least one line item before invoice creation. Added advance payment check preventing advance receipts from exceeding total invoice amount, plus inline dismissible error banners and disabled generate buttons.
    - **Invoice Edit & Payment Limits** ([`InvoiceDetailModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/InvoiceDetailModal.tsx)): Added validation preventing blank customer names/mobiles, empty item lists, and payments exceeding remaining balance due.
    - **Customer Directory Validations** ([`CustomerModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/CustomerModal.tsx) & [`CustomerDetailModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/CustomerDetailModal.tsx)): Enforced required customer names and 10-digit mobile number checks before saving new or updated customer records.
- **High-Legibility Enlarged Elevation CAD & Measurement Badges**:
  - Enlarged CAD elevation diagrams to 155px × 112px (2.4x display area) in both the Print Preview modal and downloaded documents.
  - Increased dimension typography with bold 10.5px white font inside high-contrast navy pills, with clear boundary ticks and dimension lines.
  - Added dedicated high-contrast measurement badges (e.g., `48" W × 60" H`) directly underneath the CAD diagrams in table schedules for crystal-clear legibility.
- **Vector Elevation CAD Diagrams with Dimension Annotations**:
  - Built standalone SVG elevation generator (`generateElevationSvgString` & `ElevationDiagram`) featuring proportional aspect ratio scaling, UPVC profile foils (White, Wooden, Grey), sash overlaps, sliding directional arrows, casement swing triangles, and louver ventilator blades.
  - Real-time engineering dimension annotations on both axes: horizontal width dimension line with boundary ticks and width pill (`W"`), and vertical height dimension line with boundary ticks and height pill (`H"`).
  - Integrated live elevation diagrams into the **Print & PDF Preview Modal** (`PrintQuoteModal`), replacing static thumbnails.
  - Added the **"Elevation (CAD)"** column into downloaded standalone quotation documents (`generateQuotationPrintHtml`), embedding crisp vector diagrams directly into offline HTML/PDF quotation schedules.
- **Flexible Site Fitting & Weather Sealing Fee**:
  - Added support for "Free / Waived (₹0)" site fitting while keeping installation and silicone weather sealing in the written scope of work.
  - Support for custom rates per sq.ft (e.g. ₹0, ₹40 standard rate, or custom numeric values).
  - Added "Supply Only" option to disable site fitting when client handles installation.
  - Added 1-click **"Waive Fee"** / **"Restore ₹40"** toggle button directly on the quotation financial summary bar.
  - Dynamic scope text in printed quotation: *"Site Installation & Weather Sealing (Included Free)"* vs *"On-Site Fitting & Silicone Sealing Included"* vs *"Supply Only"*.
- **Additional Charges & Custom Line Items**:
  - Created interactive **"Additional Charges & Transportation"** panel in both **New Quotation Builder** (Studio and Review steps) and **Create Tax Invoice View**.
  - One-click presets for common Indian fabrication logistics:
    - `+ Transportation / Freight` (₹1,500)
    - `+ Loading & Unloading` (₹800)
    - `+ Crane / Hoisting Lifting` (₹2,500)
    - `+ Custom Fee` (custom label and ₹ value)
  - Integrated additional charges into composite taxable subtotal attracting standard 18% GST (CGST 9% + SGST 9% or IGST 18%).
  - Added full itemization of extra charges in printed quotations, invoice tables, invoice detail modal, and downloaded HTML/PDF documents.
- **Fabrication Workflow Pipeline on Dashboard**:
  - Added interactive Kanban-style production tracking section showing active orders categorized into:
    - *Pending Confirmation*
    - *Ready for Fabrication*
    - *Ready for Installation*
  - Instant 1-click status transitions to advance orders through fabrication phases.
- **Actionable Dashboard Summary Cards**:
  - Upgraded dashboard overview with 4 prioritized, clickable metric cards:
    - *Quotations Awaiting Approval*
    - *Orders Ready for Fabrication*
    - *Outstanding Payments*
    - *Sales This Month*
  - Clicking any metric filters and navigates directly to the relevant records.
- **Quick Actions & Table Filters**:
  - Added dashboard shortcut buttons: *"Add Customer"*, *"Create Invoice"*, and *"Record Payment"*.
  - Added real-time search, date range filters, and status tabs above the dashboard quotations table.

### Changed
- **Compact Welcome Header**: Reduced oversized purple banner into a sleek, functional header with a primary "+ New Quotation" action button to maximize vertical screen space.
- **Unified Review Step Ledger**: Removed duplicate "Comprehensive Financial Summary" card and duplicate Additional Charges block from Step 3, anchoring single authoritative `SummaryBar` and dedicated commercial warranty panel.
- **Detailed Print Breakdown**: Itemized Material Fabrication Base and Site Fitting & Weather Sealing (with Free / Waived and Supply Only indicators) separately instead of lumping into a single figure.
- **Invoice Conversion Integration**: Enhanced quotation-to-invoice finalization to carry over all extra charges, fitting specifications, and line items without race conditions.

### Fixed
- **Persistent Quick Presets Bar**: Quick preset buttons (`+ Transportation`, `+ Loading & Unloading`, `+ Crane / Hoisting`, `+ Custom Fee`) now remain permanently visible after selecting a preset, allowing users to add multiple presets consecutively without the preset buttons disappearing.
- **Duplicate Plus Icon**: Removed the redundant duplicate `+` sign on "+ New Quotation" and "+ Add Charge" buttons.
- **Context-Aware Extra Charge Icons**: Custom charges no longer default to the transportation truck icon; icons dynamically resolve based on charge label (Transportation, Loading/Handling, Crane/Hoisting, or generic Tag).
- **Waive Off Button Alignment**: Positioned the "Waive Off" toggle directly alongside the "Site Fitting & Weather Seal:" label on the left, keeping the monetary value cleanly aligned on the right.
- **Download Document Handler**: Fixed inverted argument bug in `downloadPrintableHtml` where HTML content was passed as the filename, causing downloads to break or save corrupted files.
- **Interactive Browser Print Header**: Added top toolbar button in downloaded standalone HTML files allowing direct 1-click printing and saving as PDF.

---

## [2026-10-20]

### Added
- **Sequential Step Gating & Project-Wide Validations**:
  - **Enforced Step-by-Step Quotation Progression**:
    - **Step 1 Client Gate**: Disabled access to Step 2 (Product Studio) and Step 3 (Review & Finalize) until a valid customer has been selected or registered. When no customer is selected, Step 2 and Step 3 in the stepper strip are visually locked (`<Lock /> Locked` badge, opacity reduction, `cursor-not-allowed`) and user attempts to click them are guarded with clear user prompts.
    - **Step 1 Placeholder State**: Added an empty/unselected client state card in Step 1 explaining that a customer must be chosen to unlock Step 2, featuring a disabled `Proceed to Step 2` button until selection.
    - **Step 2 Items Gate**: Disabled access to Step 3 until at least one window or door configuration has been added. Step 3 in the stepper strip and the bottom `Proceed to Step 3` button remain locked until `items.length > 0`.
    - **Fresh Quotation Reset**: Initialized fresh quotations with an empty customer state (`{ id: '', name: '', mobile: '', address: '', city: '' }`) so new estimates always enforce Step 1 customer assignment.
  - **Quotation Action & Dimension Validations**:
    - **Dimension Validation in CAD Studio** ([`ConfigurationForm.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/quotation/ConfigurationForm.tsx)): Disabled `+ Add Item to Current Quotation` if Width, Height, or Quantity is zero or negative, accompanied by an inline warning alert.
    - **Summary Bar Guarding** ([`SummaryBar.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/quotation/SummaryBar.tsx)): Disabled `Save Quotation`, `Save PDF`, `Share WhatsApp`, and `Create GST Invoice` buttons if quotation has no items, with a contextual warning banner.
    - **Quotation Finalize Guarding** ([`App.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/App.tsx)): Prevented saving, WhatsApp sharing, or GST invoice creation without a valid customer and configured items.
  - **Create Invoice & Modal Validations**:
    - **Create Invoice Gating** ([`CreateInvoiceView.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/views/CreateInvoiceView.tsx)): Added validation requiring customer name, mobile, and at least one line item before invoice creation. Added advance payment check preventing advance receipts from exceeding total invoice amount, plus inline dismissible error banners and disabled generate buttons.
    - **Invoice Edit & Payment Limits** ([`InvoiceDetailModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/InvoiceDetailModal.tsx)): Added validation preventing blank customer names/mobiles, empty item lists, and payments exceeding remaining balance due.
    - **Customer Directory Validations** ([`CustomerModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/CustomerModal.tsx) & [`CustomerDetailModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/CustomerDetailModal.tsx)): Enforced required customer names and 10-digit mobile number checks before saving new or updated customer records.
- **Repository & Workspace Standardization**:
  - Initialized official GitHub repository at `https://github.com/Mhadasavi/upvc-craft-pro.git`.
  - Configured PyCharm project configuration (`.idea/modules.xml`, `.idea/vcs.xml`) with standard naming:
    - Project Name: `uPVC-Craft-Pro`
    - Root Directory: `upvc-craft-pro`
    - Application Title: `uPVC Craft Pro`
- **Smart Sequential Quotation Numbering**:
  - Implemented automatic sequential quote numbering (`getNextQuotationNumber`) supporting custom formats (e.g., `JS-26-27-100`).
  - Saved quotation format preferences in app settings with persistence across browser sessions.
- **Three-Step Quotation Workflow**:
  - **Step 1: Customer Details**: Customer selection, GSTIN verification, and site address.
  - **Step 2: CAD Studio & Estimator**: Interactive window/door typologies, parametric elevation, profiles, hardware, and glass options.
  - **Step 3: Review & Finalize**: Itemized ledger, commercial terms, warranty milestones, and saving/printing.
- **GSTIN Auto-Fill & Indian Tax Intelligence**:
  - Integrated 15-digit GSTIN parser and verification with auto-fill for customer name, trade name, state code, PAN, and registered address.
  - Support for Intra-State (CGST 9% + SGST 9%) and Inter-State (IGST 18%) tax calculations.
- **Customer Directory**:
  - Full customer management with search, direct quotation assignment, and quick registration modal.
- **Official GST Tax Invoicing Suite**:
  - Standalone tax invoice generation with advance payment receipts (UPI, NEFT, Cash, Cheque) and milestone tracking (50% Advance, 40% Dispatch, 10% Handover).
  - Invoice payment history ledger, outstanding balance due calculations, and payment recording modal.
- **A4 Standalone Printable Documents**:
  - Standalone, high-fidelity printable HTML generator for Quotations and Tax Invoices.
  - Direct print preview modal and 1-click HTML document download.
- **WhatsApp Direct Dispatch**:
  - Generates pre-formatted quotation and invoice summary messages with direct `wa.me` sharing.

### Fixed
- **Create GST Invoice from Quotation & Summary Bar**:
  - Fixed an uncaught runtime exception (`TypeError: Cannot read properties of undefined (reading 'reduce')`) triggered when clicking the "Create GST Invoice" button in `SummaryBar.tsx`, caused by passing the React synthetic mouse event object directly as the quotation parameter to `handleFinalizeInvoice`.
  - Added strict object signature validation (`isRealQuote`) in `handleFinalizeInvoice` in `App.tsx` and wrapped the click handler `() => onFinalizeInvoice()` in `SummaryBar.tsx`.
  - Added `handleFinalizeFromSummary` in `NewQuotationBuilder.tsx` to construct and pass the complete quotation snapshot (with line items, dimensions, extra charges, and customer details).
  - Ensured quotations finalized into invoices are automatically added to/updated in the quotations registry (`quotations`) with `status: 'invoiced'`.
  - Added empty quotation item validation with user-friendly alerts preventing creation of zero-item invoices.
  - Implemented automatic focus and opening (`initialSelectedInvoiceId`) in `InvoicesView.tsx` so the newly generated GST Invoice immediately opens in `InvoiceDetailModal` for instant inspection, payment recording, and printing.
  - Added a 1-click "Create GST Invoice" action directly in `PrintQuoteModal.tsx` top action bar for rapid quotation-to-invoice conversion during print preview.
- **Print Button Action & Native Print Dialog Activation**:
  - Eliminated the confusing "Print Ready" button state toggle loop in `PrintQuoteModal`, `InvoiceDetailModal`, and `CutListModal`.
  - Replaced the failing offscreen iframe mechanism (`top: -9999px; opacity: 0;` which Chromium silently blocked) with direct, synchronous in-DOM printing via `#applet-print-container` and `window.print()`.
  - Clicking "Print / Save as PDF" immediately and reliably triggers the browser's native print / save dialog on the first click and subsequent clicks without getting stuck in a toggling state.

### Changed
- **Quotation Workflow Entry Point**: Configured "New Quotation" action to always start at Step 1 (Customer Details) instead of jumping directly into the CAD Studio.
- **Form Layout Organization**: Reorganized quotation header controls into structured left-aligned sequences and right-aligned action buttons (Save, Share, Print).
- **Default Quotation Item List**: Initialized new quotation item list as empty by default rather than pre-populating with a dummy item.
- **Item Deduplication Logic**: Adding an item with identical typologies, dimensions, brand, and specifications now increments the quantity of the existing line item instead of creating duplicates.

### Fixed
- **Quotation Date Input & Display**: Fixed date format mismatch (`DD/MM/YYYY` display vs `YYYY-MM-DD` HTML5 date picker input).
- **Duplicate Quotation Header Inputs**: Removed duplicate quote number and calendar inputs.
- **GST Badge Visibility**: Fixed 18% GST badge clipping by anchoring the financial summary at the footer of the quotation builder.

---

## [2026-10-19]

### Added
- **Sequential Step Gating & Project-Wide Validations**:
  - **Enforced Step-by-Step Quotation Progression**:
    - **Step 1 Client Gate**: Disabled access to Step 2 (Product Studio) and Step 3 (Review & Finalize) until a valid customer has been selected or registered. When no customer is selected, Step 2 and Step 3 in the stepper strip are visually locked (`<Lock /> Locked` badge, opacity reduction, `cursor-not-allowed`) and user attempts to click them are guarded with clear user prompts.
    - **Step 1 Placeholder State**: Added an empty/unselected client state card in Step 1 explaining that a customer must be chosen to unlock Step 2, featuring a disabled `Proceed to Step 2` button until selection.
    - **Step 2 Items Gate**: Disabled access to Step 3 until at least one window or door configuration has been added. Step 3 in the stepper strip and the bottom `Proceed to Step 3` button remain locked until `items.length > 0`.
    - **Fresh Quotation Reset**: Initialized fresh quotations with an empty customer state (`{ id: '', name: '', mobile: '', address: '', city: '' }`) so new estimates always enforce Step 1 customer assignment.
  - **Quotation Action & Dimension Validations**:
    - **Dimension Validation in CAD Studio** ([`ConfigurationForm.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/quotation/ConfigurationForm.tsx)): Disabled `+ Add Item to Current Quotation` if Width, Height, or Quantity is zero or negative, accompanied by an inline warning alert.
    - **Summary Bar Guarding** ([`SummaryBar.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/quotation/SummaryBar.tsx)): Disabled `Save Quotation`, `Save PDF`, `Share WhatsApp`, and `Create GST Invoice` buttons if quotation has no items, with a contextual warning banner.
    - **Quotation Finalize Guarding** ([`App.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/App.tsx)): Prevented saving, WhatsApp sharing, or GST invoice creation without a valid customer and configured items.
  - **Create Invoice & Modal Validations**:
    - **Create Invoice Gating** ([`CreateInvoiceView.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/views/CreateInvoiceView.tsx)): Added validation requiring customer name, mobile, and at least one line item before invoice creation. Added advance payment check preventing advance receipts from exceeding total invoice amount, plus inline dismissible error banners and disabled generate buttons.
    - **Invoice Edit & Payment Limits** ([`InvoiceDetailModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/InvoiceDetailModal.tsx)): Added validation preventing blank customer names/mobiles, empty item lists, and payments exceeding remaining balance due.
    - **Customer Directory Validations** ([`CustomerModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/CustomerModal.tsx) & [`CustomerDetailModal.tsx`](file:///C:/Users/uchau/antigravity/uPVC-Craft-Pro---UPVC-Quotation-&-Billing/src/components/modals/CustomerDetailModal.tsx)): Enforced required customer names and 10-digit mobile number checks before saving new or updated customer records.
- **Core Domain Engine & Architecture**:
  - Architectural setup of React 19 + TypeScript + Vite 8 + Tailwind CSS.
  - Master UPVC Profile & Hardware Rate Sheet with brand presets (Kommerling, Fenesta, Aluplast, Deceuninck).
  - Profile foil color selections: White, Golden Oak, Dark Oak, Anthracite Grey, Walnut.
  - Glass package configurator: Single 5mm Toughened, Double Glazed Unit (DGU 5-12-5), Frosted/Opaque, Tinted.
- **Parametric SVG Elevation Drafter**:
  - Real-time CAD elevation renderer with dynamic scaling, frame profiles, sash divisions, glass reflections, and dimension lines.
  - Support for major window & door typologies:
    - 2-Track Sliding Window
    - 3-Track Sliding Window (with Mosquito Mesh provision)
    - Casement Openable Window
    - Fixed Architectural Glazing
    - Tilt & Turn Window
    - Louvered Ventilator with Exhaust Fan Cutout
    - 2-Track Sliding Balcony Door
    - Casement Door
- **Workshop Cut-List Engine**:
  - Automatic calculation of fabrication cutting lengths for outer frames, sash profiles, glazing beads, and galvanized steel reinforcements (1.2mm / 1.5mm GI).
- **Offline-First Storage Engine**:
  - LocalStorage database abstraction with automatic initialization from default mock data and fallback recovery.
