# QA Deep Audit Report — Final (Steps 1–5)

**Date:** 2027-01-01  
**Repository:** `D:\study\Repo\upvc-craft-pro` (`Mhadasavi/upvc-craft-pro`)  
**Scope:** Full baseline health, exhaustive UI/button/a11y/i18n audit of all **46 UI components**, deep functional/math/export tests, security/RBAC/offline-sync checks, and Capacitor Android sync.

---

## 1. Final Command Verification

| Command | Result | Details |
| --- | --- | --- |
| `npm run lint` (`tsc --noEmit`) | **PASS (0 errors)** | Strict TypeScript clean |
| `npm test` | **PASS (114 / 114)** | 0 failed, 0 cancelled, 0 skipped (`~2.94s`) |
| `npm run build` (`vite build`) | **PASS (`594ms`)** | 2,166 modules transformed; chunk advisory on `feature-reports` (`674.5 kB`) & `index` (`962.1 kB`) |
| `npm run cap:sync` | **PASS (`0.098s`)** | 5 Android plugins synced + AGP `9.0.0` pinned in `capacitor-cordova-android-plugins/build.gradle` |

---

## 2. Module & Feature Test Matrix

| Area / Module | Status | Evidence / Test Coverage |
| --- | --- | --- |
| **Workspace Modes (`quick` / `pro`)** | **Passed** | Persists via `setStoredWorkspaceMode`/`getStoredWorkspaceMode` (`qaDeepFunctional.test.ts`) |
| **6-Unit Measurement Math** (`in`, `in-soot`, `soot`, `mm`, `cm`, `ft`) | **Passed** | Covers `0`, decimals, fractional soot (`2.5 soot = 0.3125"`), and `4ft 3in 4 soot = 51.5"` (`qaDeepFunctional.test.ts`, `sootDimensions.test.ts`) |
| **Integer-Paise Money & GST Math** | **Passed** | Inclusive/exclusive tax, bill discounts, round-off (nearest ₹1), intra CGST+SGST vs inter IGST (`qaDeepFunctional.test.ts`, `gstCalculations.test.ts`) |
| **Master Catalog & Aluminium Module** | **Passed** | 17 brands, 7 series depths, SGU/DGU/Acoustic Laminated/TGU glass matrix, 12 ancillaries, Aluminium finishes + area/weight paise math (`phase1CatalogAndWorkshop.test.ts`) |
| **Parametric CAD SVG (`elevationSvg.ts`)** | **Passed** | Narrow ventilator `400×300mm` & wide slider `4500×2400mm` render valid SVG with zero `NaN`/`Infinity`/`undefined` (`qaDeepFunctional.test.ts`) |
| **1D 6000mm Optimizer + Off-Cut Reuse** | **Passed** | Consumes usable off-cuts (`≥ 800mm`) before fresh bars, preserves exact stick length invariants, reports savings (`phase1CatalogAndWorkshop.test.ts`, `qaDeepFunctional.test.ts`) |
| **2D Glass Sheet Optimizer + SVG** | **Passed** | Zero overlaps, respects `edgeTrimMm` & `kerfMm`, supports `2440×1830` & `2140×1525`, handles oversized panes without crashing (`phase1CatalogAndWorkshop.test.ts`, `qaDeepFunctional.test.ts`) |
| **Site-vs-Quote Variance & 7-Doc Pack** | **Passed** | Locked quoted W×H, `>5mm` amber / `>15mm` red flags, all 7 production pack HTML docs + A4/Thermal stickers (`phase1CatalogAndWorkshop.test.ts`, `phase2ExportsAndProcurement.test.ts`) |
| **Exports & Public Portal** | **Passed** | 5 Quote templates + 3 Invoice templates, Package Comparison tiers, `.xlsx` & `.docx` OOXML ZIPs, Supplier PO, `mailto:` Email (`phase2ExportsAndProcurement.test.ts`, `qaDeepFunctional.test.ts`) |
| **GSTIN Mod-36, EWB, Rule 55 & CA Reports** | **Passed** | Valid/invalid checksum rejection, 12-digit EWB check, GSTR-1/HSN summary builders, Bank CSV parser (`qaDeepFunctional.test.ts`, `einvoiceAndEwayBill.test.ts`) |
| **AI Voice / OCR Quotas & Edge Functions** | **Passed** | Monthly caps (`5/20/100/500`), offline Hindi/English/Hinglish parser, JWT enforcement on all 7 functions (`phase3VoiceGovernanceBackup.test.ts`, `phase4RbacAndMigrations.test.ts`) |
| **Maker-Checker Approval Workflow** | **Passed** | `staff` & `accountant` cannot approve or share `pending_approval` quotes (`phase4RbacAndMigrations.test.ts`) |
| **Backup v2 Export & Restore** | **Fixed & Passed** | Added Merge/Replace UI toggle + full state reload for Workshop/Leads/Offcuts/Expenses (`SettingsView.tsx`, `App.tsx`, `qaDeepFunctional.test.ts`) |
| **RBAC Cost-Masking & Secret Scan** | **Passed** | `staff` sees zero cost multipliers/PO costs/margins; zero secrets in `src/` (`phase4RbacAndMigrations.test.ts`, `qaDeepSecurity.test.ts`) |
| **Offline Sync Queue (`syncQueue.ts`)** | **Passed** | Deduplicates repeated edits, tracks offline counts, clears cleanly on flush (`qaDeepFunctional.test.ts`, `mobileAndSync.test.ts`) |
| **i18n EN / HI Parity** | **Passed** | `392` EN / `392` HI keys — 0 missing |
| **Capacitor Android Sync** | **Passed** | `npm run cap:sync` clean, 5 plugins synced, AGP `9.0.0` pinned |

---

## 3. Bugs Fixed & Files Modified During QA Audit

1. **Added missing `aria-label` on 6 modal close (`X`) buttons:**
   - `src/components/modals/CreateNoteModal.tsx`
   - `src/components/modals/CustomerDetailModal.tsx`
   - `src/components/modals/CustomerModal.tsx`
   - `src/components/modals/CutListModal.tsx`
   - `src/components/modals/GenerateEWayBillModal.tsx`
   - `src/components/modals/RecordPaymentModal.tsx`
2. **Mobile export parity in `src/components/modals/PrintQuoteModal.tsx`:**
   - Added **Compare 3 Tiers**, **Export Excel (`.xlsx`)**, **Export Word (`.docx`)**, and **Email Quote Summary** into the mobile **More** dropdown and ensured **More** is always accessible on mobile viewports.
3. **Package tier persistence in `src/components/views/PublicQuoteView.tsx`:**
   - Persisted `selectedPackageTierId` in `persistLocalPortalPatch()` on both tier selection and approval.
4. **Full Backup v2 state hydration + Merge/Replace toggle:**
   - `src/App.tsx`: Updated `handleRestoreBackup()` to accept `mode: 'replace' | 'merge'` and reload `leads`, `challans`, `jobs`, `stockItems`, `stockMovements`, `offcutItems`, `serviceTickets`, `expenses`, and `bankTransactions` immediately without requiring a browser refresh.
   - `src/components/views/SettingsView.tsx`: Added a **Merge (Safe) / Replace All** selector next to **Restore Backup (JSON)**.
5. **New automated QA suites:**
   - `tests/unit/qaDeepFunctional.test.ts`
   - `tests/security/qaDeepSecurity.test.ts`

---

## 4. Known Low-Priority / Operational Notes
- **Bundle chunk-size advisory:** `index` (`962 kB`) and `feature-reports` (`674.5 kB`) exceed Vite's `600 kB` advisory limit (non-blocking).
- **Cloud deployment checklist:** Apply Supabase migrations `0008`–`0011` and deploy `gemini-voice-estimate` (with `GEMINI_API_KEY` secret) before enabling cloud voice AI & off-cut sync in production.
- **Explicit `type="button"` hygiene:** 108 non-form buttons omit `type="button"` (verified 0 inside `<form>` elements).
