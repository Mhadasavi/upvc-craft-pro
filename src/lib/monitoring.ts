import * as Sentry from '@sentry/react';
import { Capacitor, registerPlugin } from '@capacitor/core';

interface NativeDiagnosticsPluginBridge {
  consumeLastNativeCrash(): Promise<{ hasCrash: boolean; crashJson?: string }>;
}

const NativeDiagnostics = registerPlugin<NativeDiagnosticsPluginBridge>('NativeDiagnostics');

export type MonitoringEnvironment = 'production' | 'staging' | 'development';
export type MonitoringSeverity = 'fatal' | 'error' | 'warning' | 'info';

export type BusinessOperationErrorCode =
  | 'QUOTE_SAVE_FAILED'
  | 'QUOTE_UPDATE_FAILED'
  | 'CAD_RENDER_FAILED'
  | 'INVOICE_CREATE_FAILED'
  | 'INVOICE_UPDATE_FAILED'
  | 'PDF_EXPORT_FAILED'
  | 'FILE_SHARE_FAILED'
  | 'SYNC_OPERATION_FAILED'
  | 'AUTH_OPERATION_FAILED'
  | 'API_REQUEST_FAILED'
  | 'WORKSHOP_OPERATION_FAILED'
  | 'OCR_EXTRACTION_FAILED'
  | 'GST_COMPLIANCE_FAILED'
  | 'NATIVE_ANDROID_CRASH'
  | 'REACT_RENDER_FAILED'
  | 'UNHANDLED_PROMISE_REJECTION'
  | 'UNCAUGHT_GLOBAL_ERROR';

export interface StructuredOperationErrorEvent {
  eventId: string;
  errorCode: BusinessOperationErrorCode;
  operation: string;
  screen: string;
  appVersion: string;
  environment: MonitoringEnvironment;
  platform: string;
  timestamp: string;
  correlationId: string;
  severity: MonitoringSeverity;
  errorName: string;
  errorMessage: string;
  metadata: Record<string, unknown>;
}

interface BufferedOfflineDiagnostic {
  payload: StructuredOperationErrorEvent;
  retries: number;
  expiresAt: number;
}

export interface MonitoringConfig {
  dsn: string;
  enabled: boolean;
  environment: MonitoringEnvironment;
  appVersion: string;
  release: string;
  platform: 'android' | 'ios' | 'web';
  testModeEnabled: boolean;
}

export interface ReportOperationFailureInput {
  errorCode: BusinessOperationErrorCode;
  operation: string;
  screen?: string;
  error?: unknown;
  severity?: MonitoringSeverity;
  correlationId?: string;
  metadata?: Record<string, unknown>;
  isExpectedValidation?: boolean;
}

export interface ReportOperationFailureResult {
  eventId: string;
  correlationId: string;
  recorded: boolean;
  queuedOffline: boolean;
  deduplicated: boolean;
}

declare const __APP_VERSION__: string | undefined;
declare const __APP_RELEASE__: string | undefined;

const OFFLINE_DIAGNOSTIC_STORAGE_KEY = 'upvc_diag_buffer_v1';
const MAX_OFFLINE_DIAGNOSTIC_EVENTS = 25;
const OFFLINE_DIAGNOSTIC_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours
const MAX_DIAGNOSTIC_FLUSH_RETRIES = 2;
const DEDUPE_COOLDOWN_MS = 30_000;

const PLACEHOLDER_DSNS = new Set([
  'https://your-public-key@o0.ingest.sentry.io/0',
  'your-sentry-dsn',
  'https://examplePublicKey@o0.ingest.sentry.io/0',
]);

const SENSITIVE_FIELD_RE =
  /password|passwd|secret|token|apikey|api_key|authorization|cookie|credential|gstin|pan|mobile|phone|email|address|customername|companyname|buyer|seller|items|payments|extracharges|bankdetails|signaturedataurl|upiid|totalamount|taxable|balancedue|unitrate|purchaserate/i;

const CAPTURED_ERROR_INSTANCES = new WeakSet<object>();
const recentErrorTimestamps = new Map<string, number>();

let initialized = false;
let globalListenersAttached = false;
let currentScreenContext = 'dashboard';
let cachedTestConfigOverride: Partial<MonitoringConfig> | null = null;

function readViteEnv(): Record<string, string | boolean | undefined> {
  try {
    return (import.meta as unknown as { env?: Record<string, string | boolean | undefined> }).env || {};
  } catch {
    return {};
  }
}

export function getMonitoringConfig(): MonitoringConfig {
  const env = readViteEnv();
  const rawDsn = String(env.VITE_SENTRY_DSN || '').trim();
  const dsn = rawDsn && !PLACEHOLDER_DSNS.has(rawDsn) && /^https?:\/\/.+@.+/i.test(rawDsn) ? rawDsn : '';

  const rawEnv = String(env.VITE_APP_ENV || env.MODE || (env.PROD ? 'production' : 'development'))
    .trim()
    .toLowerCase();
  const environment: MonitoringEnvironment =
    rawEnv === 'production' || rawEnv === 'prod'
      ? 'production'
      : rawEnv === 'staging' || rawEnv === 'preview'
      ? 'staging'
      : 'development';

  const pkgVer =
    String(env.VITE_APP_VERSION || (typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '') || '0.0.0').trim() ||
    '0.0.0';
  const release =
    String(
      env.VITE_APP_RELEASE ||
        (typeof __APP_RELEASE__ !== 'undefined' ? __APP_RELEASE__ : '') ||
        `upvc-craft-pro@${pkgVer}`
    ).trim() || `upvc-craft-pro@${pkgVer}`;

  let platform: 'android' | 'ios' | 'web' = 'web';
  try {
    if (Capacitor.isNativePlatform()) {
      const capPlat = Capacitor.getPlatform();
      platform = capPlat === 'ios' ? 'ios' : 'android';
    }
  } catch {
    platform = 'web';
  }

  const testFlag = String(env.VITE_ENABLE_MONITORING_TEST || '').trim().toLowerCase() === 'true';
  const testModeEnabled = Boolean(env.DEV === true || testFlag);

  const base: MonitoringConfig = {
    dsn,
    enabled: Boolean(dsn),
    environment,
    appVersion: pkgVer,
    release,
    platform,
    testModeEnabled,
  };

  return cachedTestConfigOverride ? { ...base, ...cachedTestConfigOverride } : base;
}

export function __setMonitoringTestConfigForUnitTests(override: Partial<MonitoringConfig> | null): void {
  cachedTestConfigOverride = override;
  if (!override) {
    recentErrorTimestamps.clear();
  }
}

export function createCorrelationId(): string {
  return `corr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createDiagnosticEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  }
  return `evt${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Strips PII, Indian GSTINs/PANs, mobile numbers, emails, JWTs, API keys, and query tokens.
 */
export function redactSensitiveText(input: string, maxLen = 400): string {
  const s = String(input || '').trim();
  if (!s) return '';
  return s
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g, '[REDACTED_JWT]')
    .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]')
    .replace(/([?&](?:key|token|secret|apikey|auth|sig|quoteToken)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/gi, '[REDACTED_GSTIN]')
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, '[REDACTED_PAN]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]')
    .replace(/(?<![0-9.])(?:\+91[\s-]?)?[6-9]\d{9}(?![0-9])/g, '[REDACTED_PHONE]')
    .slice(0, maxLen);
}

/**
 * Sanitizes error metadata objects recursively, redacting sensitive keys and strings.
 */
export function sanitizeTelemetryMetadata(value: unknown, depth = 0): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  if (depth > 3) return { truncated: true };

  const out: Record<string, unknown> = {};
  for (const [key, rawVal] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_FIELD_RE.test(key)) {
      out[key] = '[REDACTED]';
      continue;
    }
    if (rawVal === null || rawVal === undefined) {
      continue;
    }
    if (typeof rawVal === 'string') {
      out[key] = redactSensitiveText(rawVal, 160);
    } else if (typeof rawVal === 'number' || typeof rawVal === 'boolean') {
      out[key] = rawVal;
    } else if (Array.isArray(rawVal)) {
      out[key] = `[Array(${rawVal.length})]`;
    } else if (typeof rawVal === 'object') {
      out[key] = sanitizeTelemetryMetadata(rawVal, depth + 1);
    }
  }
  return out;
}

function extractSanitizedErrorParts(err: unknown): { name: string; message: string; errorObj?: Error } {
  if (err instanceof Error) {
    return {
      name: redactSensitiveText(err.name || 'Error', 80) || 'Error',
      message: redactSensitiveText(err.message || 'Operation failed', 320) || 'Operation failed',
      errorObj: err,
    };
  }
  if (typeof err === 'string') {
    return {
      name: 'OperationError',
      message: redactSensitiveText(err, 320) || 'Operation failed',
    };
  }
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    return {
      name: redactSensitiveText(String(obj.name || 'OperationError'), 80) || 'OperationError',
      message: redactSensitiveText(String(obj.message || obj.error || 'Operation failed'), 320) || 'Operation failed',
    };
  }
  return { name: 'OperationError', message: 'Unexpected operation failure' };
}

function isOnlineNavigator(): boolean {
  try {
    return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  } catch {
    return true;
  }
}

export function loadOfflineDiagnosticQueue(): BufferedOfflineDiagnostic[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OFFLINE_DIAGNOSTIC_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter(
      (entry): entry is BufferedOfflineDiagnostic =>
        Boolean(entry?.payload?.eventId) && typeof entry.expiresAt === 'number' && entry.expiresAt > now
    );
  } catch {
    return [];
  }
}

function saveOfflineDiagnosticQueue(entries: BufferedOfflineDiagnostic[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      OFFLINE_DIAGNOSTIC_STORAGE_KEY,
      JSON.stringify(entries.slice(-MAX_OFFLINE_DIAGNOSTIC_EVENTS))
    );
  } catch {
    // Ignore storage quota errors so diagnostic buffering never disrupts user workflows
  }
}

export function enqueueOfflineDiagnostic(payload: StructuredOperationErrorEvent): void {
  const existing = loadOfflineDiagnosticQueue();
  const deduped = existing.filter(
    (item) =>
      !(
        item.payload.errorCode === payload.errorCode &&
        item.payload.operation === payload.operation &&
        item.payload.errorMessage === payload.errorMessage
      )
  );
  deduped.push({
    payload,
    retries: 0,
    expiresAt: Date.now() + OFFLINE_DIAGNOSTIC_TTL_MS,
  });
  saveOfflineDiagnosticQueue(deduped.slice(-MAX_OFFLINE_DIAGNOSTIC_EVENTS));
}

function shouldDeduplicate(signature: string): boolean {
  const now = Date.now();
  const prev = recentErrorTimestamps.get(signature);
  if (prev !== undefined && now - prev < DEDUPE_COOLDOWN_MS) {
    return true;
  }
  recentErrorTimestamps.set(signature, now);
  if (recentErrorTimestamps.size > 100) {
    for (const [k, ts] of recentErrorTimestamps.entries()) {
      if (now - ts > DEDUPE_COOLDOWN_MS) recentErrorTimestamps.delete(k);
    }
  }
  return false;
}

function sanitizeSentryEvent(event: Sentry.ErrorEvent): Sentry.ErrorEvent | null {
  try {
    if (event.message) {
      event.message = redactSensitiveText(event.message, 400);
    }
    if (event.exception?.values) {
      event.exception.values = event.exception.values.map((ex) => ({
        ...ex,
        value: ex.value ? redactSensitiveText(ex.value, 400) : ex.value,
      }));
    }
    if (event.request) {
      delete event.request.data;
      delete event.request.cookies;
      if (event.request.headers) {
        event.request.headers = {};
      }
      if (event.request.url) {
        event.request.url = redactSensitiveText(event.request.url, 300);
      }
    }
    if (event.user) {
      event.user = event.user.id ? { id: String(event.user.id).slice(0, 16) } : undefined;
    }
    if (event.extra) {
      event.extra = sanitizeTelemetryMetadata(event.extra);
    }
    if (event.breadcrumbs) {
      event.breadcrumbs = event.breadcrumbs.map((b) => sanitizeSentryBreadcrumb(b)).filter(Boolean) as Sentry.Breadcrumb[];
    }
  } catch {
    // Fallback cleanly without blocking event transmission
  }
  return event;
}

function sanitizeSentryBreadcrumb(breadcrumb: Sentry.Breadcrumb): Sentry.Breadcrumb | null {
  return {
    ...breadcrumb,
    message: breadcrumb.message ? redactSensitiveText(breadcrumb.message, 240) : breadcrumb.message,
    data: breadcrumb.data ? sanitizeTelemetryMetadata(breadcrumb.data) : undefined,
  };
}

function dispatchToSentry(event: StructuredOperationErrorEvent, rawError?: unknown): string | null {
  const cfg = getMonitoringConfig();
  if (!cfg.enabled) return null;
  try {
    const sentryId = Sentry.withScope((scope) => {
      scope.setLevel(event.severity);
      scope.setTag('error_code', event.errorCode);
      scope.setTag('operation', event.operation);
      scope.setTag('screen', event.screen);
      scope.setTag('platform', event.platform);
      scope.setTag('environment', event.environment);
      scope.setTag('correlation_id', event.correlationId);
      scope.setContext('operation_diagnostic', {
        eventId: event.eventId,
        errorCode: event.errorCode,
        operation: event.operation,
        screen: event.screen,
        correlationId: event.correlationId,
        appVersion: event.appVersion,
        platform: event.platform,
        timestamp: event.timestamp,
        ...event.metadata,
      });
      if (rawError instanceof Error) {
        CAPTURED_ERROR_INSTANCES.add(rawError);
        return Sentry.captureException(rawError);
      }
      const synthetic = new Error(`[${event.errorCode}] ${event.operation}: ${event.errorMessage}`);
      synthetic.name = event.errorName;
      CAPTURED_ERROR_INSTANCES.add(synthetic);
      return Sentry.captureException(synthetic);
    });
    return sentryId || event.eventId;
  } catch {
    return null;
  }
}

export function flushOfflineTelemetryQueue(): { sent: number; remaining: number } {
  const cfg = getMonitoringConfig();
  const queue = loadOfflineDiagnosticQueue();
  if (queue.length === 0) return { sent: 0, remaining: 0 };
  if (!cfg.enabled || !isOnlineNavigator()) {
    return { sent: 0, remaining: queue.length };
  }

  let sent = 0;
  const keep: BufferedOfflineDiagnostic[] = [];
  for (const item of queue) {
    const delivered = dispatchToSentry({
      ...item.payload,
      metadata: {
        ...item.payload.metadata,
        replayedFromOfflineBuffer: true,
        retryCount: item.retries + 1,
      },
    });
    if (delivered) {
      sent += 1;
    } else if (item.retries + 1 < MAX_DIAGNOSTIC_FLUSH_RETRIES) {
      keep.push({
        ...item,
        retries: item.retries + 1,
      });
    }
  }
  saveOfflineDiagnosticQueue(keep);
  return { sent, remaining: keep.length };
}

export function setMonitoringScreenContext(screen: string): void {
  const cleanScreen = String(screen || 'unknown').trim().slice(0, 64) || 'unknown';
  currentScreenContext = cleanScreen;
  const cfg = getMonitoringConfig();
  if (cfg.enabled) {
    try {
      Sentry.setTag('screen', cleanScreen);
    } catch {
      // Ignore
    }
  }
}

export function addOperationBreadcrumb(params: {
  category: string;
  message: string;
  level?: 'info' | 'warning' | 'error';
  data?: Record<string, unknown>;
}): void {
  const cfg = getMonitoringConfig();
  if (!cfg.enabled) return;
  try {
    Sentry.addBreadcrumb({
      category: params.category,
      message: redactSensitiveText(params.message, 220),
      level: params.level || 'info',
      data: params.data ? sanitizeTelemetryMetadata(params.data) : undefined,
      timestamp: Date.now() / 1000,
    });
  } catch {
    // Non-fatal
  }
}

export function reportOperationFailure(input: ReportOperationFailureInput): ReportOperationFailureResult {
  const cfg = getMonitoringConfig();
  const correlationId = input.correlationId || createCorrelationId();
  const eventId = createDiagnosticEventId();
  const screen = input.screen || currentScreenContext || 'unknown';
  const severity: MonitoringSeverity = input.severity || 'error';
  const parts = extractSanitizedErrorParts(input.error);

  if (parts.errorObj) {
    CAPTURED_ERROR_INSTANCES.add(parts.errorObj);
  }

  // Expected validation feedback should never flood high-severity incidents
  if (input.isExpectedValidation) {
    addOperationBreadcrumb({
      category: input.operation,
      message: `${input.errorCode}: ${parts.message}`,
      level: 'info',
      data: {
        ...(input.metadata ? sanitizeTelemetryMetadata(input.metadata) : {}),
        correlationId,
        expectedValidation: true,
      },
    });
    return {
      eventId,
      correlationId,
      recorded: false,
      queuedOffline: false,
      deduplicated: false,
    };
  }

  const signature = `${input.errorCode}:${input.operation}:${parts.message}`;
  if (shouldDeduplicate(signature)) {
    return {
      eventId,
      correlationId,
      recorded: false,
      queuedOffline: false,
      deduplicated: true,
    };
  }

  const structuredEvent: StructuredOperationErrorEvent = {
    eventId,
    errorCode: input.errorCode,
    operation: input.operation,
    screen,
    appVersion: cfg.appVersion,
    environment: cfg.environment,
    platform: cfg.platform,
    timestamp: new Date().toISOString(),
    correlationId,
    severity,
    errorName: parts.name,
    errorMessage: parts.message,
    metadata: {
      ...sanitizeTelemetryMetadata(input.metadata),
      isOnline: isOnlineNavigator(),
    },
  };

  if (cfg.environment === 'development') {
    console.warn('[Monitoring]', structuredEvent.errorCode, structuredEvent.operation, {
      eventId: structuredEvent.eventId,
      correlationId: structuredEvent.correlationId,
      errorMessage: structuredEvent.errorMessage,
    });
  }

  if (!isOnlineNavigator()) {
    enqueueOfflineDiagnostic(structuredEvent);
    return {
      eventId,
      correlationId,
      recorded: true,
      queuedOffline: true,
      deduplicated: false,
    };
  }

  const sentryId = dispatchToSentry(structuredEvent, parts.errorObj || input.error);
  return {
    eventId: sentryId || eventId,
    correlationId,
    recorded: Boolean(sentryId || cfg.environment === 'development'),
    queuedOffline: false,
    deduplicated: false,
  };
}

function attachGlobalListeners(): void {
  if (globalListenersAttached || typeof window === 'undefined') return;
  globalListenersAttached = true;

  window.addEventListener('error', (evt: ErrorEvent) => {
    if (evt.error && typeof evt.error === 'object' && CAPTURED_ERROR_INSTANCES.has(evt.error)) {
      return;
    }
    reportOperationFailure({
      errorCode: 'UNCAUGHT_GLOBAL_ERROR',
      operation: 'window.onerror',
      error: evt.error || evt.message || 'Uncaught window error',
      severity: 'error',
      metadata: {
        lineno: evt.lineno || 0,
        colno: evt.colno || 0,
      },
    });
  });

  window.addEventListener('unhandledrejection', (evt: PromiseRejectionEvent) => {
    const reason = evt.reason;
    if (reason && typeof reason === 'object' && CAPTURED_ERROR_INSTANCES.has(reason)) {
      return;
    }
    const msg = reason instanceof Error ? reason.message : String(reason || '');
    if (/AbortError|cancelled/i.test(msg)) return;
    reportOperationFailure({
      errorCode: 'UNHANDLED_PROMISE_REJECTION',
      operation: 'window.unhandledrejection',
      error: reason,
      severity: 'error',
    });
  });

  window.addEventListener('online', () => {
    void flushOfflineTelemetryQueue();
  });
}

export function initMonitoring(): MonitoringConfig {
  const cfg = getMonitoringConfig();
  attachGlobalListeners();
  if (initialized) return cfg;
  initialized = true;

  if (!cfg.enabled) {
    return cfg;
  }

  try {
    Sentry.init({
      dsn: cfg.dsn,
      environment: cfg.environment,
      release: cfg.release,
      attachStacktrace: true,
      maxBreadcrumbs: 40,
      tracesSampleRate: cfg.environment === 'production' ? 0.1 : 0.2,
      ignoreErrors: [
        'ResizeObserver loop limit exceeded',
        'ResizeObserver loop completed with undelivered notifications.',
        'Non-Error promise rejection captured',
        'AbortError',
      ],
      beforeSend: (event) => sanitizeSentryEvent(event),
      beforeBreadcrumb: (breadcrumb) => sanitizeSentryBreadcrumb(breadcrumb),
    });
    Sentry.setTag('platform', cfg.platform);
    Sentry.setTag('app_version', cfg.appVersion);
    Sentry.setContext('runtime_meta', {
      platform: cfg.platform,
      appVersion: cfg.appVersion,
      environment: cfg.environment,
    });
    if (isOnlineNavigator()) {
      void flushOfflineTelemetryQueue();
    }
    if (cfg.platform === 'android') {
      void NativeDiagnostics.consumeLastNativeCrash()
        .then((res) => {
          if (!res?.hasCrash || !res.crashJson) return;
          const parsed = JSON.parse(res.crashJson) as {
            exceptionClass?: string;
            message?: string;
            thread?: string;
            timestamp?: number;
          };
          reportOperationFailure({
            errorCode: 'NATIVE_ANDROID_CRASH',
            operation: 'android.native.uncaught_exception',
            screen: 'android_runtime',
            error: new Error(`${parsed.exceptionClass || 'NativeException'}: ${parsed.message || 'Crash'}`),
            severity: 'fatal',
            metadata: {
              thread: parsed.thread || 'unknown',
              crashTimestamp: parsed.timestamp,
            },
          });
        })
        .catch(() => {
          // Ignore when native plugin is unavailable
        });
    }
  } catch (err) {
    console.warn('[Monitoring] Initialization failed safely:', err);
  }

  return cfg;
}

export function isMonitoringTestModeEnabled(): boolean {
  return getMonitoringConfig().testModeEnabled;
}

/**
 * Controlled verification helper for development or explicitly flagged staging environments only.
 * Refuses to execute in default production builds.
 */
export function triggerControlledMonitoringTest(kind: 'handled' | 'promise'): ReportOperationFailureResult {
  if (!isMonitoringTestModeEnabled()) {
    throw new Error('Controlled monitoring test triggers are disabled in production builds.');
  }
  const correlationId = createCorrelationId();
  addOperationBreadcrumb({
    category: 'monitoring.verification',
    message: `Controlled test triggered (${kind})`,
    level: 'info',
    data: { kind, correlationId, syntheticTest: true },
  });

  if (kind === 'promise') {
    const err = new Error('Controlled staging verification unhandled promise rejection');
    Promise.reject(err);
    return {
      eventId: createDiagnosticEventId(),
      correlationId,
      recorded: true,
      queuedOffline: false,
      deduplicated: false,
    };
  }

  return reportOperationFailure({
    errorCode: 'QUOTE_SAVE_FAILED',
    operation: 'monitoring.controlled_verification',
    screen: currentScreenContext,
    error: new Error('Controlled staging verification handled business error'),
    severity: 'warning',
    correlationId,
    metadata: { syntheticTest: true },
  });
}
