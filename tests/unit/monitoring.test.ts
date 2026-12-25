import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  __setMonitoringTestConfigForUnitTests,
  enqueueOfflineDiagnostic,
  isMonitoringTestModeEnabled,
  loadOfflineDiagnosticQueue,
  redactSensitiveText,
  reportOperationFailure,
  sanitizeTelemetryMetadata,
  triggerControlledMonitoringTest,
  type StructuredOperationErrorEvent,
} from '../../src/lib/monitoring.ts';
import { AppErrorBoundary } from '../../src/components/common/AppErrorBoundary.tsx';
import {
  captureEdgeException,
  extractCorrelationId,
  parseSentryDsn,
  sanitizeEdgeErrorText,
  withEdgeObservability,
} from '../../supabase/functions/_shared/telemetry.ts';
import { evaluateCors, type EnvReader } from '../../supabase/functions/_shared/security.ts';
import { extractItemsFromDataUrlViaEdge } from '../../src/services/geminiOcrService.ts';
import { dispatchWhatsAppCloudApi } from '../../src/utils/pdfShare.ts';
import { fetchGstIntegrationStatuses } from '../../src/services/gstVaultService.ts';

function makeMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, val: string) {
      store.set(key, String(val));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

test('Monitoring privacy scrubber redacts Indian GSTINs, PANs, phones, emails, JWTs, and financial payloads', () => {
  const raw =
    'Customer 09AAACR5055K1Z7 mobile +91 9876543210 email owner@shop.in Bearer opaqueSecretToken123 jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig12345 ?quoteToken=tok_secret_99 PAN ABCDE1234F';
  const scrubbed = redactSensitiveText(raw, 500);

  assert.ok(!scrubbed.includes('09AAACR5055K1Z7'));
  assert.ok(!scrubbed.includes('9876543210'));
  assert.ok(!scrubbed.includes('owner@shop.in'));
  assert.ok(!scrubbed.includes('tok_secret_99'));
  assert.ok(!scrubbed.includes('opaqueSecretToken123'));
  assert.ok(!scrubbed.includes('ABCDE1234F'));
  assert.ok(!scrubbed.includes('eyJhbGciOiJIUzI1NiJ9'));
  assert.ok(scrubbed.includes('[REDACTED_GSTIN]'));
  assert.ok(scrubbed.includes('[REDACTED_PHONE]'));
  assert.ok(scrubbed.includes('[REDACTED_EMAIL]'));
  assert.ok(scrubbed.includes('Bearer [REDACTED]'));
  assert.ok(scrubbed.includes('[REDACTED_JWT]'));

  const sanitizedMeta = sanitizeTelemetryMetadata({
    itemCount: 4,
    entityType: 'quotation',
    customerName: 'Ramesh Verma',
    gstin: '09AAACR5055K1Z7',
    mobile: '9876543210',
    totalAmount: 145000,
    apiKey: 'AIzaSyTestSecretKey',
    nested: {
      billingAddress: '12 MG Road Noida',
      mode: 'quick',
    },
  });

  assert.equal(sanitizedMeta.itemCount, 4);
  assert.equal(sanitizedMeta.entityType, 'quotation');
  assert.equal(sanitizedMeta.customerName, '[REDACTED]');
  assert.equal(sanitizedMeta.gstin, '[REDACTED]');
  assert.equal(sanitizedMeta.mobile, '[REDACTED]');
  assert.equal(sanitizedMeta.totalAmount, '[REDACTED]');
  assert.equal(sanitizedMeta.apiKey, '[REDACTED]');
  assert.deepEqual(sanitizedMeta.nested, { billingAddress: '[REDACTED]', mode: 'quick' });
});

test('Controlled monitoring test triggers are blocked in default production mode and allowed only in test/staging mode', () => {
  __setMonitoringTestConfigForUnitTests({
    testModeEnabled: false,
    environment: 'production',
  });
  assert.equal(isMonitoringTestModeEnabled(), false);
  assert.throws(() => triggerControlledMonitoringTest('handled'), /disabled in production/i);

  __setMonitoringTestConfigForUnitTests({
    testModeEnabled: true,
    environment: 'staging',
  });
  assert.equal(isMonitoringTestModeEnabled(), true);
  const res = triggerControlledMonitoringTest('handled');
  assert.ok(res.eventId.length >= 8);
  assert.ok(res.correlationId.startsWith('corr-'));

  __setMonitoringTestConfigForUnitTests(null);
});

test('Expected validation failures stay low-noise and repeated sync errors deduplicate cleanly', () => {
  __setMonitoringTestConfigForUnitTests({
    enabled: false,
    environment: 'development',
    testModeEnabled: true,
  });

  const valRes = reportOperationFailure({
    errorCode: 'GST_COMPLIANCE_FAILED',
    operation: 'gst.readiness',
    error: 'Missing shipping pincode',
    isExpectedValidation: true,
  });
  assert.equal(valRes.recorded, false);
  assert.equal(valRes.deduplicated, false);

  const first = reportOperationFailure({
    errorCode: 'SYNC_OPERATION_FAILED',
    operation: 'sync.flush.quotation',
    error: new Error('Temporary cloud timeout'),
  });
  assert.equal(first.recorded, true);
  assert.equal(first.deduplicated, false);

  const duplicate = reportOperationFailure({
    errorCode: 'SYNC_OPERATION_FAILED',
    operation: 'sync.flush.quotation',
    error: new Error('Temporary cloud timeout'),
  });
  assert.equal(duplicate.deduplicated, true);
  assert.equal(duplicate.recorded, false);

  __setMonitoringTestConfigForUnitTests(null);
});

test('Offline diagnostic telemetry buffer is bounded to 25 items and deduplicated separately from syncQueue', () => {
  const originalLs = (globalThis as any).localStorage;
  (globalThis as any).localStorage = makeMemoryStorage();

  try {
    for (let i = 0; i < 32; i += 1) {
      const ev: StructuredOperationErrorEvent = {
        eventId: `evt-${i}`,
        errorCode: 'SYNC_OPERATION_FAILED',
        operation: `op-${i}`,
        screen: 'invoices',
        appVersion: '0.0.0',
        environment: 'production',
        platform: 'android',
        timestamp: new Date().toISOString(),
        correlationId: `corr-${i}`,
        severity: 'error',
        errorName: 'NetworkError',
        errorMessage: `Message ${i}`,
        metadata: {},
      };
      enqueueOfflineDiagnostic(ev);
    }

    const queued = loadOfflineDiagnosticQueue();
    assert.equal(queued.length, 25);
    assert.equal(queued[0].payload.eventId, 'evt-7');
    assert.equal(queued[24].payload.eventId, 'evt-31');
  } finally {
    (globalThis as any).localStorage = originalLs;
  }
});

test('AppErrorBoundary transitions cleanly and renders safe fallback UI with reference ID and no raw stack traces', () => {
  const derived = AppErrorBoundary.getDerivedStateFromError();
  assert.equal(derived.hasError, true);

  const boundary = new AppErrorBoundary({ children: React.createElement('div', null, 'OK') });
  boundary.state = { hasError: true, eventId: 'evt998877', retryCount: 0 };
  const html = renderToStaticMarkup(boundary.render() as React.ReactElement);

  assert.ok(html.includes('Something went wrong'));
  assert.ok(html.includes('evt998877'));
  assert.ok(!html.includes('TypeError:'));
  assert.ok(!html.includes('stack'));
});

test('Edge Function telemetry propagates safe X-Correlation-ID, formats Sentry envelopes cleanly, and catches unhandled exceptions', async () => {
  const env: EnvReader = {
    get: (k: string) =>
      ({
        ALLOWED_ORIGINS: 'https://app.upvccraft.in',
        ENVIRONMENT: 'production',
        SENTRY_DSN: 'https://abcd1234@o12345.ingest.sentry.io/67890',
        APP_RELEASE: 'upvc-craft-pro@1.0.0',
      })[k],
  };

  // Validate CORS allowlist allows & exposes x-correlation-id without wildcard *
  const cors = evaluateCors(
    new Request('https://edge.local/fn', {
      method: 'OPTIONS',
      headers: { Origin: 'https://app.upvccraft.in' },
    }),
    env
  );
  assert.equal(cors.allowed, true);
  assert.equal(cors.headers['Access-Control-Allow-Origin'], 'https://app.upvccraft.in');
  assert.ok(cors.headers['Access-Control-Allow-Headers'].includes('x-correlation-id'));
  assert.equal(cors.headers['Access-Control-Expose-Headers'], 'x-correlation-id');

  // Correlation ID extraction & sanitization
  const validCorr = extractCorrelationId(
    new Request('https://edge.local/fn', { headers: { 'x-correlation-id': 'corr-abc_123' } })
  );
  assert.equal(validCorr, 'corr-abc_123');

  const rejectedInvalidCorr = extractCorrelationId(
    new Request('https://edge.local/fn', { headers: { 'x-correlation-id': '<script>bad</script>' } })
  );
  assert.ok(rejectedInvalidCorr.startsWith('edge-'));

  // DSN parsing
  const parsedDsn = parseSentryDsn(env.get('SENTRY_DSN'));
  assert.deepEqual(parsedDsn, {
    publicKey: 'abcd1234',
    envelopeUrl: 'https://o12345.ingest.sentry.io/api/67890/envelope/',
  });
  assert.equal(parseSentryDsn('https://your-public-key@o0.ingest.sentry.io/0'), null);

  // Unhandled handler exception should return safe 500 + X-Correlation-ID + sanitized Sentry envelope
  const capturedPosts: Array<{ url: string; body: string }> = [];
  const mockFetch = async (url: string | URL | Request, init?: RequestInit) => {
    capturedPosts.push({ url: String(url), body: String(init?.body || '') });
    return new Response('{}', { status: 200 });
  };

  const wrapped = withEdgeObservability(
    'eway-bill-proxy',
    env,
    async () => {
      throw new Error('Crash with GSTIN 09AAACR5055K1Z7 and phone 9876543210');
    },
    mockFetch
  );

  const res = await wrapped(
    new Request('https://edge.local/fn', {
      method: 'POST',
      headers: { 'x-correlation-id': 'corr-edge-test-1' },
    })
  );

  assert.equal(res.status, 500);
  assert.equal(res.headers.get('X-Correlation-ID'), 'corr-edge-test-1');
  const body = (await res.json()) as Record<string, unknown>;
  assert.equal(body.ok, false);
  assert.equal(body.code, 'INTERNAL_SERVER_ERROR');
  assert.equal(body.correlationId, 'corr-edge-test-1');
  assert.ok(!JSON.stringify(body).includes('09AAACR5055K1Z7'));

  assert.equal(capturedPosts.length, 1);
  assert.equal(capturedPosts[0].url, 'https://o12345.ingest.sentry.io/api/67890/envelope/');
  assert.ok(!capturedPosts[0].body.includes('09AAACR5055K1Z7'));
  assert.ok(!capturedPosts[0].body.includes('9876543210'));
  assert.ok(sanitizeEdgeErrorText('Test 09AAACR5055K1Z7').includes('[REDACTED_GSTIN]'));
});

test('Photo OCR service returns friendly non-technical messages offline and when unconfigured', async () => {
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { onLine: false },
    });
    const offlineRes = await extractItemsFromDataUrlViaEdge({
      dataUrl: 'data:image/jpeg;base64,AA==',
      documentKind: 'measurement_sheet',
    });
    assert.equal(offlineRes.ok, false);
    assert.equal(offlineRes.code, 'OFFLINE');
    assert.ok(!/gemini-ocr-extract|GEMINI_API_KEY|ALLOWED_ORIGINS|npx supabase/i.test(offlineRes.error || ''));
    assert.ok(/offline/i.test(offlineRes.error || ''));

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { onLine: true },
    });
    const localRes = await extractItemsFromDataUrlViaEdge({
      dataUrl: 'data:image/jpeg;base64,AA==',
      documentKind: 'rate_card',
    });
    assert.equal(localRes.ok, false);
    assert.ok(!/gemini-ocr-extract|GEMINI_API_KEY|ALLOWED_ORIGINS|npx supabase/i.test(localRes.error || ''));

    const waRes = await dispatchWhatsAppCloudApi({
      recipientPhone: '9876543210',
      docType: 'quotation',
      docId: 'q1',
      docNumber: 'QUO-1',
      message: 'test',
    });
    assert.equal(waRes.ok, false);
    assert.ok(!/Supabase|Edge Function|whatsapp-dispatch/i.test(waRes.error || ''));

    const vaultRes = await fetchGstIntegrationStatuses({});
    assert.equal(vaultRes.ok, false);
    assert.ok(!/Supabase|Edge Function|gst-integration-config/i.test(vaultRes.error || ''));
  } finally {
    if (prevNavDesc) {
      Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    }
  }
});
