# Production Error Monitoring & Alerting Implementation — uPVC Craft Pro

This document details the production observability, error reporting, privacy scrubbing, source-map pipeline, Android native crash bridge, Supabase Edge Function instrumentation, and verification workflow implemented in **uPVC Craft Pro**.

---

## 1. Architecture & Monitoring Ownership

| Application Layer | Mechanism | Owner |
| :--- | :--- | :--- |
| **React 19 Web & WebView UI** | `@sentry/react` (`^11.29.0`) + `AppErrorBoundary` + `SectionErrorBoundary` | `src/lib/monitoring.ts`, `src/components/common/AppErrorBoundary.tsx` |
| **Global Browser / WebView Exceptions** | Deduplicated `window.onerror` & `window.unhandledrejection` handlers | `src/lib/monitoring.ts` |
| **Structured Business Operations** | `reportOperationFailure(...)`, `addOperationBreadcrumb(...)`, `createCorrelationId()` | Service & view boundaries (`pdfShare.ts`, `ewayBillService.ts`, `eInvoiceService.ts`, `geminiOcrService.ts`, `gstVaultService.ts`, `AuthContext.tsx`, `App.tsx`) |
| **Android Native JVM Runtime** | `NativeDiagnosticsPlugin` + chained `Thread.UncaughtExceptionHandler` in `MainActivity.java` forwarding persisted crashes to Sentry on next launch | `android/app/src/main/java/com/upvccraftpro/app/{MainActivity.java,NativeDiagnosticsPlugin.java}` |
| **Backend (Supabase Edge Functions)** | `withEdgeObservability(...)`, `extractCorrelationId(...)`, `logEdgeOperation(...)`, and zero-dependency HTTP Sentry envelope dispatcher (`captureEdgeException(...)`) | `supabase/functions/_shared/telemetry.ts` + all 6 Edge Function handlers |
| **Source Maps & Releases** | `@sentry/vite-plugin` (`^11.29.0`) uploading private `'hidden'` source maps when `SENTRY_AUTH_TOKEN` is set, then deleting `./dist/**/*.map` before publishing | `vite.config.ts`, `.github/workflows/ci.yml` |

### Why `@sentry/capacitor` and `@capacitor-firebase/crashlytics` Were Evaluated Instead of Blindly Added
- **`@sentry/capacitor@4.6.0`** pins peer dependency `"@sentry/react": "10.76.2"`, which conflicts with `@sentry/react@11.29.0` (React 19 support).
- **`@capacitor-firebase/crashlytics@9.0.0`** requires `firebase@^13.4.0` plus an active `android/app/google-services.json` Firebase configuration (`android/app/build.gradle` currently applies `com.google.gms.google-services` only if `google-services.json` exists, and no `google-services.json` is provisioned in the repo). Installing Crashlytics without `google-services.json` adds unverified Gradle risk or `FirebaseApp` initialization failures.
- Instead, `MainActivity.java` installs a chained `Thread.UncaughtExceptionHandler` backed by `SharedPreferences` and `NativeDiagnosticsPlugin`, which consumes and clears the last sanitized JVM crash on next startup inside `initMonitoring()` and submits `NATIVE_ANDROID_CRASH` directly to Sentry alongside R8 ProGuard keep rules in `android/app/proguard-rules.pro`.

---

## 2. Structured Business-Operation Error Codes & Boundaries

Every unexpected technical failure emits a sanitized `StructuredOperationErrorEvent`:
- **Fields captured**: `eventId`, `errorCode`, `operation`, `screen`, `appVersion`, `environment`, `platform`, `timestamp`, `correlationId`, `severity`, `errorName`, `errorMessage`, `metadata` (strictly non-PII keys such as `itemCount`, `entityType`, `provider`, `environment`, `isOnline`).
- **Standardized Error Codes**:
  - `QUOTE_SAVE_FAILED`, `QUOTE_UPDATE_FAILED` (`src/App.tsx`)
  - `INVOICE_CREATE_FAILED`, `INVOICE_UPDATE_FAILED` (`src/App.tsx`)
  - `CAD_RENDER_FAILED` (`src/components/views/NewQuotationBuilder.tsx` + `SectionErrorBoundary`)
  - `PDF_EXPORT_FAILED`, `FILE_SHARE_FAILED` (`src/utils/pdfShare.ts`, surfaced safely with `Ref: <eventId>` in `PrintQuoteModal.tsx` & `InvoiceDetailModal.tsx`)
  - `SYNC_OPERATION_FAILED` (`src/App.tsx` offline queue flush & cloud persistence boundaries)
  - `AUTH_OPERATION_FAILED` (`src/context/AuthContext.tsx` — invalid user password/email stays an expected validation breadcrumb)
  - `OCR_EXTRACTION_FAILED` (`src/services/geminiOcrService.ts`)
  - `GST_COMPLIANCE_FAILED` (`src/utils/ewayBillService.ts`, `src/utils/eInvoiceService.ts`)
  - `API_REQUEST_FAILED` (`src/utils/pdfShare.ts` WhatsApp dispatch, `src/services/gstVaultService.ts`)
  - `WORKSHOP_OPERATION_FAILED`, `NATIVE_ANDROID_CRASH`, `REACT_RENDER_FAILED`, `UNHANDLED_PROMISE_REJECTION`, `UNCAUGHT_GLOBAL_ERROR`

### Correlation ID Flow (`X-Correlation-ID`)
1. Frontend services generate `corr-<ts>-<rand>` via `createCorrelationId()` and pass `x-correlation-id` headers to `supabase.functions.invoke(...)`.
2. `supabase/functions/_shared/security.ts` permits and exposes `x-correlation-id` within the strict `ALLOWED_ORIGINS` CORS allowlist (never `*`).
3. `supabase/functions/_shared/telemetry.ts` validates incoming `X-Correlation-ID` (or creates `edge-<uuid>`), returns `X-Correlation-ID` in response headers, includes it in single-line JSON logs, and attaches `correlation_id` to any Edge Sentry exception event.

---

## 3. Privacy, Redaction & Offline Diagnostic Buffering

- **Redaction Rules (`redactSensitiveText` & `sanitizeTelemetryMetadata`)**:
  - Automatically masks Indian GSTINs (`[REDACTED_GSTIN]`), PAN numbers (`[REDACTED_PAN]`), 10-digit Indian mobile numbers (`[REDACTED_PHONE]`), emails (`[REDACTED_EMAIL]`), JWTs (`[REDACTED_JWT]`), Bearer tokens, and sensitive query parameters (`?quoteToken=`, `?key=`, `?token=`, `?sig=`).
  - Recursively strips sensitive object keys (`password`, `secret`, `token`, `apiKey`, `authorization`, `gstin`, `mobile`, `phone`, `email`, `address`, `customerName`, `companyName`, `items`, `payments`, `extraCharges`, `bankDetails`, `signatureDataUrl`, `upiId`, `totalAmount`, `taxable`, `balanceDue`).
  - `beforeSend` and `beforeBreadcrumb` also strip request bodies, cookies, request headers, and truncate user info strictly to an opaque prefix ID.
- **Deduplication & Low-Noise Rules**:
  - Expected validation failures (`isExpectedValidation: true`) record an `info` breadcrumb instead of triggering error alerts.
  - Identical `(errorCode, operation, message)` signatures are deduplicated for `30_000 ms` (`WeakSet` also avoids double-reporting rethrown `Error` instances across boundary and global listeners).
- **Offline Diagnostic Buffer (`upvc_diag_buffer_v1`)**:
  - Separate from business mutation `syncQueue.ts` (`upvc_offline_sync_queue_v1`).
  - Stores at most **25** pre-redacted error summaries with **48-hour TTL** and max **2** flush retries on online reconnect (`flushOfflineTelemetryQueue`).

---

## 4. Environment Variables & Release / Source-Map Workflow

Configure non-secret public variables in Cloudflare Pages / Vite builds and sensitive tokens in GitHub Actions / Supabase Edge secrets (see `.env.example`):

| Variable | Where Set | Purpose |
| :--- | :--- | :--- |
| `VITE_SENTRY_DSN` | Vite / Cloudflare Pages public env | Enables browser/Android Sentry reporting |
| `VITE_APP_ENV` | Vite / Cloudflare Pages (`production` / `staging`) | Separates staging vs production incidents |
| `VITE_APP_RELEASE` | Build/CI (`upvc-craft-pro@<version-or-sha>`) | Matches JS bundles to uploaded source maps |
| `VITE_ENABLE_MONITORING_TEST` | Staging/Dev **only** (`false` in prod) | Exposes Settings synthetic verification buttons |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | GitHub Actions secrets (**never `VITE_*`**) | Uploads private hidden source maps via `@sentry/vite-plugin` and deletes `.map` files from `dist/` immediately afterward |
| `SENTRY_DSN`, `APP_RELEASE` | Supabase Edge Function secrets (`npx supabase secrets set`) | Enables unhandled exception reporting from Edge Functions |

---

## 5. Manual Sentry Dashboard & Alert Setup (Required When Provisioning Project)

Because no live Sentry DSN or organization credentials exist in this workspace, configure these alerts directly in Sentry after creating your **React** project:
1. **High-Impact Issue Alert**: Trigger immediately when a new `level:fatal` or `error_code IN [REACT_RENDER_FAILED, NATIVE_ANDROID_CRASH, GST_COMPLIANCE_FAILED, INVOICE_CREATE_FAILED, PDF_EXPORT_FAILED]` issue occurs in `environment:production` (`> 1` event in 5 minutes) -> notify Email/Slack/PagerDuty.
2. **Backend Spike Alert**: Filter `server_name:supabase-edge` + `environment:production` -> alert when unhandled `status >= 500` events exceed `3` in 10 minutes.
3. **Spike Protection**: Enable **Inbound Filters** for legacy browsers and configure a monthly **Rate Limit / Quota Cap** appropriate for solo-developer tier budgets.

---

## 6. Controlled End-to-End Verification Steps

1. In development (`npm run dev`) or a staging build with `VITE_ENABLE_MONITORING_TEST=true` and `VITE_SENTRY_DSN` set, open **Settings -> Shop & Workspace -> Staging Diagnostics Verification**.
2. Click **Test Handled Diagnostic Event** and **Test Unhandled Rejection**; verify each produces a reference/correlation ID and arrives scrubbed in Sentry under `environment=staging`.
3. Note: these buttons are omitted completely from default production builds, and `triggerControlledMonitoringTest(...)` throws if invoked outside test/staging mode.

---

## 7. Automated Verification Executed

- **TypeScript (`tsc --noEmit`)**, **Full Unit & Security Test Suite (`npm test`, including `tests/unit/monitoring.test.ts` and `tests/security/`)**, **Vite 8 Production Build (`npm run build`, confirming clean chunking and zero `.map` files in `dist/`)**, **Capacitor Android Sync (`npm run cap:sync`)**, and **Android Gradle Build (`assembleDebug`)** were verified on the final code; see the handoff summary for exact pass/fail and device-status details.
