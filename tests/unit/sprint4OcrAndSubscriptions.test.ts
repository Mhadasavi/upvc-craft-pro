import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createGeminiOcrExtractHandler,
  normalizeExtractedOcrItems,
} from '../../supabase/functions/gemini-ocr-extract/handler';
import {
  createRazorpayWebhookHandler,
  verifyRazorpayWebhookSignature,
} from '../../supabase/functions/razorpay-webhook/handler';
import {
  BackendDatabaseError,
  SupabaseAdminRestGateway,
  type BackendGateway,
  type GstOperationRecord,
} from '../../supabase/functions/_shared/supabaseAdminClient';
import {
  canAccessFeature,
  canCreateQuotation,
  FREE_TIER_PDF_FOOTER_NOTE,
  SUBSCRIPTION_PLANS,
} from '../../src/utils/subscription';
import { INITIAL_BUSINESS_PROFILE, INITIAL_INVOICES, INITIAL_QUOTATIONS_LIST } from '../../src/data/initialData';
import { generateInvoicePrintHtml, generateQuotationPrintHtml } from '../../src/utils/printDocument';
import { BillingUpgradeModal } from '../../src/components/modals/BillingUpgradeModal';
import { WorkshopView } from '../../src/components/views/WorkshopView';
import { ReportsView } from '../../src/components/views/ReportsView';

function makeMockEnv(vars: Record<string, string>) {
  return { get: (k: string) => vars[k] };
}

function makeGateway(opts?: { rateAllowed?: boolean }): BackendGateway {
  return {
    verifyUser: async (auth) => (auth === 'Bearer valid-jwt' ? { id: 'u1', email: 'owner@shop.in' } : null),
    getMembership: async (orgId, userId) =>
      orgId === 'org-1' && userId === 'u1' ? { role: 'owner', status: 'active' } : null,
    getDefaultOrgForUser: async () => ({ orgId: 'org-1', role: 'owner' }),
    getInvoiceForOrg: async () => null,
    updateInvoiceComplianceFields: async () => {},
    consumeRateLimit: async () => ({
      allowed: opts?.rateAllowed ?? true,
      remaining: 10,
      retryAfterSeconds: opts?.rateAllowed === false ? 45 : 0,
    }),
    listConfigStatuses: async () => [],
    getConfigAndCredentials: async () => null,
    saveConfigAndCredentials: async () => {
      throw new Error('unused');
    },
    updateConfigConnectionHealth: async () => {},
    findOperationByIdempotencyOrActive: async () => null,
    createProcessingOperation: async (_op: GstOperationRecord) => ({ acquired: true }),
    updateOperationOutcome: async () => {},
    writeAuditLog: async () => {},
  };
}

test('normalizeExtractedOcrItems parses fenced JSON and normalizes fenestration units/qty/rate', () => {
  const items = normalizeExtractedOcrItems(
    '```json\n{"items":[{"typology":"3-Track Sliding Window","width":1500,"height":1200,"unit":"mm","qty":2,"rate":510,"locationTag":"Hall"},{"typology":"Casement Door","width":3,"height":7,"unit":"feet","qty":0,"rate":-5}]}\n```'
  );
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    typology: '3-Track Sliding Window',
    width: 1500,
    height: 1200,
    unit: 'mm',
    qty: 2,
    rate: 510,
    locationTag: 'Hall',
  });
  assert.equal(items[1].unit, 'ft');
  assert.equal(items[1].qty, 1);
  assert.equal(items[1].rate, 0);
});

test('gemini-ocr-extract Edge Function enforces JWT, org isolation, 501 missing secret, and returns normalized OCR JSON', async () => {
  const env = makeMockEnv({ GEMINI_API_KEY: 'test-key-123', ENVIRONMENT: 'development' });
  const handler = createGeminiOcrExtractHandler({
    env,
    gateway: makeGateway(),
    generateJsonText: async () =>
      JSON.stringify({
        items: [{ typology: '2-Track Sliding Window', width: 48, height: 60, unit: 'in', qty: 3, rate: 420 }],
      }),
  });

  // Unauthenticated blocked
  const unauth = await handler(
    new Request('https://example.supabase.co/functions/v1/gemini-ocr-extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' },
      body: JSON.stringify({ documentKind: 'measurement_sheet', imageBase64: 'data:image/jpeg;base64,' + 'A'.repeat(64) }),
    })
  );
  assert.equal(unauth.status, 401);

  // Cross-org spoofing blocked
  const crossOrg = await handler(
    new Request('https://example.supabase.co/functions/v1/gemini-ocr-extract', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-jwt',
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
      },
      body: JSON.stringify({
        orgId: 'org-other',
        documentKind: 'measurement_sheet',
        imageBase64: 'data:image/jpeg;base64,' + 'A'.repeat(64),
      }),
    })
  );
  assert.equal(crossOrg.status, 403);

  // Valid authorized OCR extraction succeeds
  const validRes = await handler(
    new Request('https://example.supabase.co/functions/v1/gemini-ocr-extract', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-jwt',
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
      },
      body: JSON.stringify({
        orgId: 'org-1',
        documentKind: 'measurement_sheet',
        imageBase64: 'data:image/jpeg;base64,' + 'A'.repeat(64),
      }),
    })
  );
  assert.equal(validRes.status, 200);
  const body = (await validRes.json()) as any;
  assert.equal(body.ok, true);
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].typology, '2-Track Sliding Window');

  // Missing GEMINI_API_KEY fails transparently with 501
  const noKeyHandler = createGeminiOcrExtractHandler({
    env: makeMockEnv({ ENVIRONMENT: 'development' }),
    gateway: makeGateway(),
  });
  const missingKeyRes = await noKeyHandler(
    new Request('https://example.supabase.co/functions/v1/gemini-ocr-extract', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-jwt',
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
      },
      body: JSON.stringify({
        orgId: 'org-1',
        documentKind: 'rate_card',
        imageBase64: 'data:image/png;base64,' + 'A'.repeat(64),
      }),
    })
  );
  assert.equal(missingKeyRes.status, 501);
});

test('Subscription tier matrix, 10-quote monthly limit on Free tier, and PDF footer note work accurately', () => {
  assert.deepEqual(
    SUBSCRIPTION_PLANS.map((p) => p.monthlyPriceInr),
    [0, 799, 1499, 2499]
  );

  assert.equal(canAccessFeature('free', 'unlimited_quotes'), false);
  assert.equal(canAccessFeature('free', 'workshop_optimizer'), false);
  assert.equal(canAccessFeature('starter', 'unlimited_quotes'), true);
  assert.equal(canAccessFeature('starter', 'workshop_optimizer'), false);
  assert.equal(canAccessFeature('pro', 'workshop_optimizer'), true);
  assert.equal(canAccessFeature('pro', 'ca_reports'), false);
  assert.equal(canAccessFeature('pro', 'rule55_challans'), false);
  assert.equal(canAccessFeature('business', 'rule55_challans'), true);
  assert.equal(canAccessFeature('business', 'ca_reports'), true);
  assert.equal(canAccessFeature('business', 'e_invoicing'), true);

  const tenDecQuotes = Array.from({ length: 10 }, (_, idx) => ({
    ...INITIAL_QUOTATIONS_LIST[0],
    id: `q-${idx}`,
    createdAt: '2026-12-10T10:00:00.000Z',
  }));
  const refDate = new Date('2026-12-23T10:00:00.000Z');
  const freeQuota = canCreateQuotation('free', tenDecQuotes, refDate);
  assert.equal(freeQuota.allowed, false);
  assert.equal(freeQuota.usedThisMonth, 10);
  assert.equal(freeQuota.limit, 10);

  const starterQuota = canCreateQuotation('starter', tenDecQuotes, refDate);
  assert.equal(starterQuota.allowed, true);
  assert.equal(starterQuota.limit, null);

  const freeQuoteHtml = generateQuotationPrintHtml(
    INITIAL_QUOTATIONS_LIST[0].quoteNumber,
    INITIAL_QUOTATIONS_LIST[0].date,
    INITIAL_QUOTATIONS_LIST[0].validUntil,
    INITIAL_QUOTATIONS_LIST[0].customer,
    INITIAL_QUOTATIONS_LIST[0].items,
    INITIAL_BUSINESS_PROFILE,
    [],
    'architectural',
    { subscriptionTier: 'free' }
  );
  assert.ok(freeQuoteHtml.includes(FREE_TIER_PDF_FOOTER_NOTE));

  const starterInvHtml = generateInvoicePrintHtml(INITIAL_INVOICES[0], INITIAL_BUSINESS_PROFILE, 'standard', {
    subscriptionTier: 'starter',
  });
  assert.equal(starterInvHtml.includes(FREE_TIER_PDF_FOOTER_NOTE), false);

  const billingModalHtml = renderToStaticMarkup(
    React.createElement(BillingUpgradeModal, {
      isOpen: true,
      onClose: () => {},
      currentTier: 'free',
      quotesUsedThisMonth: 4,
    })
  );
  assert.match(billingModalHtml, /799/);
  assert.match(billingModalHtml, /1,499/);
  assert.match(billingModalHtml, /2,499/);

  const gatedWorkshopHtml = renderToStaticMarkup(
    React.createElement(WorkshopView, {
      subscriptionTier: 'starter',
      profile: INITIAL_BUSINESS_PROFILE,
      customers: [],
      quotations: [],
      challans: [],
      jobs: [],
      stockItems: [],
      stockMovements: [],
      serviceTickets: [],
      onSaveChallan: () => {},
      onDeleteChallan: () => {},
      onConvertChallansToInvoice: () => {},
      onSaveJob: () => {},
      onDeleteJob: () => {},
      onSaveStockItem: () => {},
      onRecordStockMovement: () => {},
      onSaveServiceTicket: () => {},
    })
  );
  assert.match(gatedWorkshopHtml, /Workshop Pro/);

  const gatedReportsHtml = renderToStaticMarkup(
    React.createElement(ReportsView, {
      subscriptionTier: 'pro',
      invoices: [],
      purchases: [],
      businessProfile: INITIAL_BUSINESS_PROFILE,
      onAddPurchase: () => {},
      onUpdatePurchase: () => {},
      onDeletePurchase: () => {},
    })
  );
  assert.match(gatedReportsHtml, /Business Plan/);
});

test('Razorpay webhook verifies HMAC-SHA256 signature and updates subscription tier cleanly', async () => {
  const secret = 'rzp_wh_test_secret_12345';
  const payload = JSON.stringify({
    event: 'subscription.activated',
    payload: {
      subscription: {
        entity: {
          id: 'sub_rzp_123',
          customer_id: 'cust_rzp_456',
          plan_id: 'plan_pro_monthly',
          notes: { org_id: 'org-1' },
        },
      },
    },
  });

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  const validHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  assert.equal(await verifyRazorpayWebhookSignature(payload, validHex, secret), true);
  assert.equal(await verifyRazorpayWebhookSignature(payload, 'deadbeef', secret), false);

  const env = makeMockEnv({
    RAZORPAY_WEBHOOK_SECRET: secret,
    RAZORPAY_PLAN_PRO_MONTHLY: 'plan_pro_monthly',
  });
  const handler = createRazorpayWebhookHandler({ env, gateway: makeGateway() });

  const badSig = await handler(
    new Request('https://example.supabase.co/functions/v1/razorpay-webhook', {
      method: 'POST',
      headers: { 'x-razorpay-signature': '0000' },
      body: payload,
    })
  );
  assert.equal(badSig.status, 401);

  const okRes = await handler(
    new Request('https://example.supabase.co/functions/v1/razorpay-webhook', {
      method: 'POST',
      headers: { 'x-razorpay-signature': validHex },
      body: payload,
    })
  );
  assert.equal(okRes.status, 200);
  const okJson = (await okRes.json()) as any;
  assert.equal(okJson.verified, true);
  assert.equal(okJson.subscriptionTier, 'pro');
  assert.equal(okJson.subscriptionStatus, 'active');
});

test('SupabaseAdminRestGateway handles missing service_role grants via verified JWT fallback and surfaces DB failures cleanly', async () => {
  const env = makeMockEnv({
    SUPABASE_URL: 'https://demo.supabase.co',
    SUPABASE_ANON_KEY: 'anon-key-1',
    SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test_key_123',
    GEMINI_API_KEY: 'test-key-123',
    ENVIRONMENT: 'development',
  });

  const seenHeaders: Array<{ url: string; auth: string | null; apikey: string | null }> = [];
  const mockFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const hdrs = new Headers(init?.headers);
    seenHeaders.push({ url, auth: hdrs.get('Authorization'), apikey: hdrs.get('apikey') });

    if (url.endsWith('/auth/v1/user')) {
      return new Response(JSON.stringify({ id: 'u-live', email: 'owner@shop.in' }), { status: 200 });
    }
    if (url.includes('/rest/v1/organization_members')) {
      // Simulate missing service_role grant (403 42501) on apikey=sb_secret_..., while authenticated user JWT succeeds under RLS
      if (hdrs.get('apikey') === 'sb_secret_test_key_123') {
        return new Response(JSON.stringify({ code: '42501', message: 'permission denied for table organization_members' }), {
          status: 403,
        });
      }
      if (hdrs.get('Authorization') === 'Bearer user-live-jwt') {
        if (url.includes('org-real')) {
          return new Response(JSON.stringify([{ role: 'owner', status: 'active' }]), { status: 200 });
        }
        return new Response(JSON.stringify([]), { status: 200 });
      }
    }
    if (url.includes('/rest/v1/rpc/check_and_consume_rate_limit')) {
      return new Response(JSON.stringify([{ allowed: true, remaining: 14, retry_after_seconds: 0 }]), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  };

  const gw = new SupabaseAdminRestGateway(env, mockFetch as any);
  const ocrHandler = createGeminiOcrExtractHandler({
    env,
    gateway: gw,
    generateJsonText: async () =>
      JSON.stringify({
        items: [{ typology: '2-Track Sliding Window', width: 48, height: 60, unit: 'in', qty: 1, rate: 420 }],
      }),
  });

  // 1. Service role 403 falls back cleanly to verified caller JWT under RLS
  const okRes = await ocrHandler(
    new Request('https://demo.supabase.co/functions/v1/gemini-ocr-extract', {
      method: 'POST',
      headers: {
        Origin: 'http://localhost:3000',
        Authorization: 'Bearer user-live-jwt',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        orgId: 'org-real',
        documentKind: 'measurement_sheet',
        imageBase64: 'data:image/jpeg;base64,' + 'A'.repeat(64),
      }),
    })
  );
  assert.equal(okRes.status, 200);
  // sb_secret_ key must NOT send invalid `Authorization: Bearer sb_secret_...`
  const serviceCall = seenHeaders.find((h) => h.apikey === 'sb_secret_test_key_123');
  assert.ok(serviceCall);
  assert.equal(serviceCall.auth, null);

  // 2. Genuine non-member still returns strict 403 FORBIDDEN_ORG
  const foreignRes = await ocrHandler(
    new Request('https://demo.supabase.co/functions/v1/gemini-ocr-extract', {
      method: 'POST',
      headers: {
        Origin: 'http://localhost:3000',
        Authorization: 'Bearer user-live-jwt',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        orgId: 'org-foreign',
        documentKind: 'measurement_sheet',
        imageBase64: 'data:image/jpeg;base64,' + 'A'.repeat(64),
      }),
    })
  );
  assert.equal(foreignRes.status, 403);
  const foreignJson = (await foreignRes.json()) as any;
  assert.equal(foreignJson.code, 'FORBIDDEN_ORG');

  // 3. When both service_role & user JWT PostgREST calls fail with 500, surface 502 BACKEND_DB_ERROR instead of misleading FORBIDDEN_ORG
  const failingGw = new SupabaseAdminRestGateway(
    env,
    (async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: 'u-live', email: 'owner@shop.in' }), { status: 200 });
      }
      return new Response(JSON.stringify({ code: 'XX000', message: 'db down' }), { status: 500 });
    }) as any
  );
  const failHandler = createGeminiOcrExtractHandler({ env, gateway: failingGw });
  const dbErrRes = await failHandler(
    new Request('https://demo.supabase.co/functions/v1/gemini-ocr-extract', {
      method: 'POST',
      headers: {
        Origin: 'http://localhost:3000',
        Authorization: 'Bearer user-live-jwt',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        orgId: 'org-real',
        documentKind: 'measurement_sheet',
        imageBase64: 'data:image/jpeg;base64,' + 'A'.repeat(64),
      }),
    })
  );
  assert.equal(dbErrRes.status, 502);
  const dbErrJson = (await dbErrRes.json()) as any;
  assert.equal(dbErrJson.code, 'BACKEND_DB_ERROR');
  assert.ok(new BackendDatabaseError('test') instanceof Error);
});
