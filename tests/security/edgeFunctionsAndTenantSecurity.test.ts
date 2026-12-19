import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createEwayBillProxyHandler } from '../../supabase/functions/eway-bill-proxy/handler.ts';
import { createGstIntegrationConfigHandler } from '../../supabase/functions/gst-integration-config/handler.ts';
import { createEInvoiceProxyHandler } from '../../supabase/functions/e-invoice-proxy/handler.ts';
import { createWhatsappDispatchHandler } from '../../supabase/functions/whatsapp-dispatch/handler.ts';
import { decryptCredentials, encryptCredentials } from '../../supabase/functions/_shared/crypto.ts';
import { assertSafeAllowlistedUrl, safeUpstreamFetch } from '../../supabase/functions/_shared/ssrfAndProviders.ts';
import { redactSecrets, type EnvReader } from '../../supabase/functions/_shared/security.ts';
import type {
  BackendGateway,
  GstConfigStatus,
  GstOperationRecord,
  OrgRole,
} from '../../supabase/functions/_shared/supabaseAdminClient.ts';
import { sanitizeAppSettingsForStorage } from '../../src/utils/storage.ts';
import { INITIAL_APP_SETTINGS } from '../../src/data/initialData.ts';

function makeTestEnv(overrides: Record<string, string> = {}): EnvReader {
  const keyV1 = Buffer.from('0123456789abcdef0123456789abcdef').toString('base64');
  const map: Record<string, string> = {
    ALLOWED_ORIGINS: 'https://app.upvccraft.in',
    ENVIRONMENT: 'production',
    ALLOW_LOCALHOST_CORS: 'false',
    GST_CREDENTIALS_ENCRYPTION_KEY: keyV1,
    GST_CREDENTIALS_KEY_VERSION: '1',
    ...overrides,
  };
  return { get: (k: string) => map[k] };
}

class InMemoryBackendGateway implements BackendGateway {
  tokens = new Map<string, { id: string; email: string }>();
  memberships = new Map<string, { role: OrgRole; status: string }>();
  invoices = new Map<string, { id: string; orgId: string; invoice_number: string; status: string }>();
  configs = new Map<string, { status: GstConfigStatus; sealed: any }>();
  operations = new Map<string, GstOperationRecord>();
  rateCounts = new Map<string, number>();
  auditLogs: any[] = [];
  env: EnvReader;

  constructor(env: EnvReader) {
    this.env = env;
  }

  async verifyUser(authHeader: string | null) {
    if (!authHeader) return null;
    const m = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!m) return null;
    return this.tokens.get(m[1].trim()) || null;
  }

  async getMembership(orgId: string, userId: string) {
    return this.memberships.get(`${orgId}:${userId}`) || null;
  }

  async getDefaultOrgForUser(userId: string) {
    for (const [k, v] of this.memberships.entries()) {
      const [orgId, uid] = k.split(':');
      if (uid === userId && v.status === 'active') return { orgId, role: v.role };
    }
    return null;
  }

  async getInvoiceForOrg(invoiceId: string, orgId: string) {
    const inv = this.invoices.get(invoiceId);
    if (!inv || inv.orgId !== orgId) return null;
    return inv;
  }

  async updateInvoiceComplianceFields() {}

  async consumeRateLimit(bucketKey: string, maxRequests: number, _windowSeconds?: number) {
    const count = (this.rateCounts.get(bucketKey) || 0) + 1;
    this.rateCounts.set(bucketKey, count);
    return {
      allowed: count <= maxRequests,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSeconds: count > maxRequests ? 60 : 0,
    };
  }

  async listConfigStatuses(orgId: string, integrationKind?: 'eway_bill' | 'e_invoice') {
    const res: GstConfigStatus[] = [];
    for (const entry of this.configs.values()) {
      if (entry.status.orgId === orgId && (!integrationKind || entry.status.integrationKind === integrationKind)) {
        res.push(entry.status);
      }
    }
    return res;
  }

  async getConfigAndCredentials(
    orgId: string,
    integrationKind: 'eway_bill' | 'e_invoice',
    provider: any,
    environment: any,
    gstin: string
  ) {
    for (const entry of this.configs.values()) {
      if (
        entry.status.orgId === orgId &&
        entry.status.integrationKind === integrationKind &&
        entry.status.provider === provider &&
        entry.status.environment === environment &&
        (entry.status.gstin === gstin || entry.status.gstin === '')
      ) {
        const creds = entry.sealed
          ? await decryptCredentials(entry.sealed, orgId, entry.status.id, this.env)
          : {};
        return { config: entry.status, credentials: creds };
      }
    }
    return null;
  }

  async saveConfigAndCredentials(params: any): Promise<GstConfigStatus> {
    const key = `${params.orgId}:${params.integrationKind}:${params.provider}:${params.environment}:${params.gstin}`;
    const existing = this.configs.get(key);
    const id = existing?.status.id || crypto.randomUUID();
    const creds = params.clearCredentials ? {} : { ...(params.credentials || {}) };
    const hasCred = Boolean(creds.apiKey || creds.clientSecret || creds.nicPassword);
    const sealed = hasCred ? await encryptCredentials(creds, params.orgId, id, this.env) : null;
    const status: GstConfigStatus = {
      id,
      orgId: params.orgId,
      gstin: params.gstin || '',
      integrationKind: params.integrationKind,
      provider: params.provider,
      environment: params.environment,
      enabled: Boolean(params.enabled),
      defaultDistanceKm: params.defaultDistanceKm || 25,
      hasApiKey: Boolean(creds.apiKey),
      hasClientId: Boolean(creds.clientId),
      hasClientSecret: Boolean(creds.clientSecret),
      hasNicUsername: Boolean(creds.nicUsername),
      hasNicPassword: Boolean(creds.nicPassword),
      credentialHint: creds.apiKey ? `${creds.apiKey.slice(0, 2)}****${creds.apiKey.slice(-4)}` : undefined,
      keyVersion: Number(this.env.get('GST_CREDENTIALS_KEY_VERSION') || '1'),
      connectionStatus: hasCred ? 'configured' : 'disconnected',
      lastConnectedAt: null,
      lastErrorSummary: null,
    };
    this.configs.set(key, { status, sealed });
    return status;
  }

  async updateConfigConnectionHealth(configId: string, status: 'verified' | 'error', errorSummary?: string | null) {
    for (const entry of this.configs.values()) {
      if (entry.status.id === configId) {
        entry.status.connectionStatus = status;
        entry.status.lastErrorSummary = errorSummary || null;
        if (status === 'verified') entry.status.lastConnectedAt = new Date().toISOString();
      }
    }
  }

  async findOperationByIdempotencyOrActive(params: {
    orgId: string;
    invoiceId: string;
    docKind: 'eway_bill' | 'e_invoice';
    actionType: 'generate' | 'cancel' | 'update_part_b' | 'reconcile';
    idempotencyKey?: string;
    operationId?: string;
  }) {
    for (const op of this.operations.values()) {
      if (op.org_id !== params.orgId) continue;
      if (params.operationId && op.operation_id === params.operationId) return op;
      if (params.idempotencyKey && op.idempotency_key === params.idempotencyKey) return op;
      if (
        op.invoice_id === params.invoiceId &&
        op.doc_kind === params.docKind &&
        op.action_type === params.actionType &&
        ['queued', 'processing', 'succeeded', 'outcome_unknown'].includes(op.status)
      ) {
        return op;
      }
    }
    return null;
  }

  async createProcessingOperation(op: GstOperationRecord) {
    for (const existing of this.operations.values()) {
      if (
        existing.org_id === op.org_id &&
        existing.invoice_id === op.invoice_id &&
        existing.doc_kind === op.doc_kind &&
        existing.action_type === op.action_type &&
        ['queued', 'processing'].includes(existing.status)
      ) {
        return { acquired: false, conflictOp: existing };
      }
    }
    this.operations.set(op.operation_id, { ...op });
    return { acquired: true };
  }

  async updateOperationOutcome(operationId: string, patch: Partial<GstOperationRecord>) {
    const existing = this.operations.get(operationId);
    if (existing) this.operations.set(operationId, { ...existing, ...patch });
  }

  async writeAuditLog(entry: any) {
    this.auditLogs.push(entry);
  }
}

const VALID_BILL = {
  fromGstin: '09AABCU9603R1ZL',
  toGstin: '09AABCU9603R1ZL',
  docNo: 'INV-26-27-001',
  docDate: '17/12/2026',
  fromPincode: 201301,
  toPincode: 201309,
  transMode: '1',
  transDistance: '30',
  vehicleNo: 'UP16AB1234',
  totalValue: 60000,
  cgstValue: 5400,
  sgstValue: 5400,
  igstValue: 0,
  cessValue: 0,
  otherValue: 0,
  totInvValue: 70800,
  itemList: [{ hsnCode: 39252000, taxableAmount: 60000 }],
};

function setupEnvAndGateway() {
  const env = makeTestEnv();
  const gw = new InMemoryBackendGateway(env);
  gw.tokens.set('jwt-owner-a', { id: 'user-a', email: 'owner@orga.in' });
  gw.tokens.set('jwt-staff-a', { id: 'staff-a', email: 'staff@orga.in' });
  gw.tokens.set('jwt-owner-b', { id: 'user-b', email: 'owner@orgb.in' });
  gw.memberships.set('org-a:user-a', { role: 'owner', status: 'active' });
  gw.memberships.set('org-a:staff-a', { role: 'staff', status: 'active' });
  gw.memberships.set('org-b:user-b', { role: 'owner', status: 'active' });
  gw.invoices.set('inv-a-1', { id: 'inv-a-1', orgId: 'org-a', invoice_number: 'INV-A-001', status: 'pending' });
  gw.invoices.set('inv-b-1', { id: 'inv-b-1', orgId: 'org-b', invoice_number: 'INV-B-001', status: 'pending' });
  return { env, gw };
}

test('Unauthenticated requests, untrusted CORS origins, invalid methods & oversized payloads are rejected', async () => {
  const { env, gw } = setupEnvAndGateway();
  const handler = createEwayBillProxyHandler({ env, gateway: gw });

  // Missing JWT -> 401
  const noAuth = await handler(
    new Request('https://edge.local/eway-bill-proxy', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoiceId: 'inv-a-1', bill: VALID_BILL }),
    })
  );
  assert.equal(noAuth.status, 401);

  // Untrusted CORS origin -> 403
  const badCors = await handler(
    new Request('https://edge.local/eway-bill-proxy', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil-attacker.example' },
    })
  );
  assert.equal(badCors.status, 403);
  assert.equal(badCors.headers.get('access-control-allow-origin'), null);

  // Disallowed HTTP method GET -> 405
  const badMethod = await handler(
    new Request('https://edge.local/eway-bill-proxy', {
      method: 'GET',
      headers: { Origin: 'https://app.upvccraft.in', Authorization: 'Bearer jwt-owner-a' },
    })
  );
  assert.equal(badMethod.status, 405);

  // Wrong Content-Type -> 415
  const badCt = await handler(
    new Request('https://edge.local/eway-bill-proxy', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', Authorization: 'Bearer jwt-owner-a', 'Content-Type': 'text/plain' },
      body: 'hello',
    })
  );
  assert.equal(badCt.status, 415);

  // Oversized payload -> 413
  const huge = 'x'.repeat(300000);
  const tooBig = await handler(
    new Request('https://edge.local/eway-bill-proxy', {
      method: 'POST',
      headers: {
        Origin: 'https://app.upvccraft.in',
        Authorization: 'Bearer jwt-owner-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ invoiceId: 'inv-a-1', pad: huge }),
    })
  );
  assert.equal(tooBig.status, 413);
});

test('Cross-tenant org spoofing, cross-org invoice ownership, and role permissions are strictly enforced', async () => {
  const { env, gw } = setupEnvAndGateway();
  const ewbHandler = createEwayBillProxyHandler({ env, gateway: gw });
  const cfgHandler = createGstIntegrationConfigHandler({ env, gateway: gw });

  // User A attempts to target Org B -> 403
  const spoofOrg = await ewbHandler(
    new Request('https://edge.local/eway-bill-proxy', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', Authorization: 'Bearer jwt-owner-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ orgId: 'org-b', invoiceId: 'inv-b-1', bill: VALID_BILL }),
    })
  );
  assert.equal(spoofOrg.status, 403);

  // User A (in Org A) attempts to generate EWB for Org B's invoice -> 404 INVOICE_NOT_FOUND
  const crossInv = await ewbHandler(
    new Request('https://edge.local/eway-bill-proxy', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', Authorization: 'Bearer jwt-owner-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ orgId: 'org-a', invoiceId: 'inv-b-1', bill: VALID_BILL }),
    })
  );
  assert.equal(crossInv.status, 404);

  // Staff role in Org A cannot save GST vault secrets -> 403
  const staffCfg = await cfgHandler(
    new Request('https://edge.local/gst-integration-config', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', Authorization: 'Bearer jwt-staff-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save',
        orgId: 'org-a',
        provider: 'sandbox',
        environment: 'sandbox',
        enabled: true,
        credentials: { apiKey: 'secret_live_key_1234', clientSecret: 'super_secret_5678' },
      }),
    })
  );
  assert.equal(staffCfg.status, 403);
});

test('Credential Vault encrypts secrets with AES-256-GCM, supports key rotation, rejects cross-org tamper & never returns plaintext secrets', async () => {
  const { env, gw } = setupEnvAndGateway();
  const cfgHandler = createGstIntegrationConfigHandler({ env, gateway: gw });

  const saveRes = await cfgHandler(
    new Request('https://edge.local/gst-integration-config', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', Authorization: 'Bearer jwt-owner-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save',
        orgId: 'org-a',
        provider: 'sandbox',
        environment: 'sandbox',
        gstin: '09AABCU9603R1ZL',
        enabled: true,
        defaultDistanceKm: 40,
        credentials: { apiKey: 'sbx_key_998877', clientSecret: 'sbx_sec_554433' },
      }),
    })
  );
  assert.equal(saveRes.status, 200);
  const saveBody = await saveRes.text();
  assert.equal(saveBody.includes('sbx_key_998877'), false);
  assert.equal(saveBody.includes('sbx_sec_554433'), false);

  // Status endpoint returns status flags only, zero secrets
  const statusRes = await cfgHandler(
    new Request('https://edge.local/gst-integration-config', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', Authorization: 'Bearer jwt-staff-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'status', orgId: 'org-a' }),
    })
  );
  assert.equal(statusRes.status, 200);
  const statusText = await statusRes.text();
  assert.equal(statusText.includes('sbx_key_998877'), false);
  const statusJson = JSON.parse(statusText);
  assert.equal(statusJson.configs[0].hasApiKey, true);
  assert.equal(statusJson.configs[0].credentialHint, 'sb****8877');

  // Cross-org ciphertext transplant rejected via AAD check
  const sealed = await encryptCredentials({ apiKey: 'secret_x' }, 'org-a', 'cfg-1', env);
  await assert.rejects(() => decryptCredentials(sealed, 'org-b', 'cfg-1', env));

  // Key rotation v1 -> v2 decrypts v1 ciphertext via GST_CREDENTIALS_PREVIOUS_KEYS_JSON
  const keyV1 = env.get('GST_CREDENTIALS_ENCRYPTION_KEY')!;
  const keyV2 = Buffer.from('fedcba9876543210fedcba9876543210').toString('base64');
  const rotatedEnv = makeTestEnv({
    GST_CREDENTIALS_KEY_VERSION: '2',
    GST_CREDENTIALS_ENCRYPTION_KEY: keyV2,
    GST_CREDENTIALS_PREVIOUS_KEYS_JSON: JSON.stringify({ '1': keyV1 }),
  });
  const decryptedWithOldKey = await decryptCredentials(sealed, 'org-a', 'cfg-1', rotatedEnv);
  assert.equal(decryptedWithOldKey.apiKey, 'secret_x');

  // Settings client sanitizer strips legacy plaintext secrets + redactSecrets masks sensitive fields
  const pollutedSettings = {
    ...INITIAL_APP_SETTINGS,
    invoice: {
      ...INITIAL_APP_SETTINGS.invoice,
      ewayGsp: {
        enabled: true,
        provider: 'custom' as any,
        environment: 'sandbox' as const,
        proxyUrl: 'http://127.0.0.1:9000',
        apiKey: 'leaked_key',
        clientSecret: 'leaked_secret',
        nicPassword: 'leaked_password',
      },
    },
  };
  const cleanSettings = sanitizeAppSettingsForStorage(pollutedSettings);
  assert.equal((cleanSettings.invoice.ewayGsp as any).apiKey, undefined);
  assert.equal((cleanSettings.invoice.ewayGsp as any).proxyUrl, undefined);
  assert.equal(cleanSettings.invoice.ewayGsp?.provider, 'sandbox');

  const redacted = redactSecrets({ authorization: 'Bearer abc.def.ghi', nested: { nicPassword: 'secret' } }) as any;
  assert.equal(redacted.authorization, '[REDACTED]');
  assert.equal(redacted.nested.nicPassword, '[REDACTED]');
});

test('SSRF guards block localhost, cloud metadata, private IPs, HTTP, and 3xx redirects', async () => {
  assert.throws(() => assertSafeAllowlistedUrl('http://api.sandbox.co.in/authenticate', ['api.sandbox.co.in']));
  assert.throws(() => assertSafeAllowlistedUrl('https://169.254.169.254/latest/meta-data', ['169.254.169.254']));
  assert.throws(() => assertSafeAllowlistedUrl('https://localhost/ewb', ['localhost']));
  assert.throws(() => assertSafeAllowlistedUrl('https://127.0.0.1/ewb', ['127.0.0.1']));
  assert.throws(() => assertSafeAllowlistedUrl('https://[::1]/ewb', ['::1']));
  assert.throws(() => assertSafeAllowlistedUrl('https://evil.example.com/ewb', ['api.sandbox.co.in']));

  const redirectFetch = async () => new Response('', { status: 302, headers: { location: 'http://169.254.169.254' } });
  const redirRes = await safeUpstreamFetch(
    'https://api.sandbox.co.in/authenticate',
    { method: 'POST' },
    ['api.sandbox.co.in'],
    redirectFetch as any
  );
  assert.equal(redirRes.ok, false);
  assert.equal(redirRes.redirectBlocked, true);
});

test('Live EWB flow enforces idempotency, rate limits, timeout outcome_unknown, and safe reconciliation', async () => {
  const { env, gw } = setupEnvAndGateway();
  await gw.saveConfigAndCredentials({
    orgId: 'org-a',
    actorUserId: 'user-a',
    integrationKind: 'eway_bill',
    provider: 'sandbox',
    environment: 'sandbox',
    gstin: '09AABCU9603R1ZL',
    enabled: true,
    defaultDistanceKm: 30,
    credentials: { apiKey: 'sbx_key_test12', clientSecret: 'sbx_sec_test12' },
  });

  // Client attempting to supply credentials inline must be rejected -> 400
  const unsafeHandler = createEwayBillProxyHandler({ env, gateway: gw });
  const rejectCreds = await unsafeHandler(
    new Request('https://edge.local/eway-bill-proxy', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', Authorization: 'Bearer jwt-owner-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ orgId: 'org-a', invoiceId: 'inv-a-1', credentials: { apiKey: 'spoof' }, bill: VALID_BILL }),
    })
  );
  assert.equal(rejectCreds.status, 400);

  // 1. Timeout on EWB generation -> 504 + outcome_unknown
  let callCount = 0;
  const timeoutFetch = async (url: any) => {
    callCount += 1;
    if (String(url).includes('/authenticate')) {
      return new Response(JSON.stringify({ access_token: 'tok-live-123' }), { status: 200 });
    }
    const abortErr = new Error('UPSTREAM_TIMEOUT');
    abortErr.name = 'AbortError';
    throw abortErr;
  };
  const timeoutHandler = createEwayBillProxyHandler({ env, gateway: gw, fetchImpl: timeoutFetch as any });
  const tRes = await timeoutHandler(
    new Request('https://edge.local/eway-bill-proxy', {
      method: 'POST',
      headers: {
        Origin: 'https://app.upvccraft.in',
        Authorization: 'Bearer jwt-owner-a',
        'Content-Type': 'application/json',
        'x-idempotency-key': 'idem-timeout-1',
      },
      body: JSON.stringify({ orgId: 'org-a', invoiceId: 'inv-a-1', provider: 'sandbox', environment: 'sandbox', bill: VALID_BILL }),
    })
  );
  assert.equal(tRes.status, 504);
  const tBody = await tRes.json();
  assert.ok(tBody.operationId);

  // Retrying while outcome_unknown MUST be blocked -> 409 OUTCOME_UNKNOWN_RECONCILE_REQUIRED
  const blockedRetry = await timeoutHandler(
    new Request('https://edge.local/eway-bill-proxy', {
      method: 'POST',
      headers: {
        Origin: 'https://app.upvccraft.in',
        Authorization: 'Bearer jwt-owner-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ orgId: 'org-a', invoiceId: 'inv-a-1', provider: 'sandbox', environment: 'sandbox', bill: VALID_BILL }),
    })
  );
  assert.equal(blockedRetry.status, 409);
  const blockedJson = await blockedRetry.json();
  assert.equal(blockedJson.code, 'OUTCOME_UNKNOWN_RECONCILE_REQUIRED');

  // Reconcile operation with portal-confirmed 12-digit EBN -> 200
  const recRes = await timeoutHandler(
    new Request('https://edge.local/eway-bill-proxy', {
      method: 'POST',
      headers: {
        Origin: 'https://app.upvccraft.in',
        Authorization: 'Bearer jwt-owner-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'reconcile',
        orgId: 'org-a',
        invoiceId: 'inv-a-1',
        operationId: tBody.operationId,
        resolvedStatus: 'succeeded',
        ewayBillNo: '181000012345',
      }),
    })
  );
  assert.equal(recRes.status, 200);

  // Subsequent generate call replays stored EBN without hitting upstream again
  const prevCalls = callCount;
  const replayRes = await timeoutHandler(
    new Request('https://edge.local/eway-bill-proxy', {
      method: 'POST',
      headers: {
        Origin: 'https://app.upvccraft.in',
        Authorization: 'Bearer jwt-owner-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ orgId: 'org-a', invoiceId: 'inv-a-1', provider: 'sandbox', environment: 'sandbox', bill: VALID_BILL }),
    })
  );
  assert.equal(replayRes.status, 200);
  const replayJson = await replayRes.json();
  assert.equal(replayJson.idempotentReplay, true);
  assert.equal(replayJson.ewayBillNo, '181000012345');
  assert.equal(callCount, prevCalls);
});

test('E-Way Bill rate limiting enforces per-user quota (429)', async () => {
  const { env, gw } = setupEnvAndGateway();
  const handler = createEwayBillProxyHandler({ env, gateway: gw });
  for (let i = 0; i < 10; i++) {
    await gw.consumeRateLimit('ewb:user:user-a', 10, 60);
  }
  const res = await handler(
    new Request('https://edge.local/eway-bill-proxy', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', Authorization: 'Bearer jwt-owner-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ orgId: 'org-a', invoiceId: 'inv-a-1', bill: VALID_BILL }),
    })
  );
  assert.equal(res.status, 429);
  assert.ok(res.headers.get('retry-after'));
});

test('E-Invoice proxy validates schema cleanly, never fabricates IRNs, and supports verified reconciliation', async () => {
  const { env, gw } = setupEnvAndGateway();
  const einvHandler = createEInvoiceProxyHandler({ env, gateway: gw });

  const unrec = await einvHandler(
    new Request('https://edge.local/e-invoice-proxy', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', Authorization: 'Bearer jwt-owner-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orgId: 'org-a',
        invoiceId: 'inv-a-1',
        payload: {
          TranDtls: { SupTyp: 'B2B' },
          DocDtls: { No: 'INV-A-001', Dt: '17/12/2026' },
          SellerDtls: { Gstin: '09AABCU9603R1ZL' },
          BuyerDtls: { Gstin: '09AABCU9603R1ZL' },
          ItemList: [{ HsnCd: '39252000', AssAmt: 1000, CgstAmt: 90, SgstAmt: 90, IgstAmt: 0 }],
          ValDtls: { AssVal: 1000, CgstVal: 90, SgstVal: 90, IgstVal: 0, OthChrg: 0, RndOffAmt: 0, TotInvVal: 1180 },
        },
      }),
    })
  );
  assert.equal(unrec.status, 501);
  const unrecJson = await unrec.json();
  assert.equal(unrecJson.code, 'IRP_ADAPTER_NOT_CONFIGURED');

  // Reconcile verified portal IRN
  const validIrn = 'B'.repeat(64);
  const rec = await einvHandler(
    new Request('https://edge.local/e-invoice-proxy', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', Authorization: 'Bearer jwt-owner-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'reconcile',
        orgId: 'org-a',
        invoiceId: 'inv-a-1',
        irn: validIrn,
        ackNo: '123456',
      }),
    })
  );
  assert.equal(rec.status, 200);
  const recJson = await rec.json();
  assert.equal(recJson.irn, validIrn);

  // Cancel IRN without live IRP credentials -> 501 transparent block
  const einvCancel = await einvHandler(
    new Request('https://edge.local/e-invoice-proxy', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', Authorization: 'Bearer jwt-owner-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'cancel',
        orgId: 'org-a',
        invoiceId: 'inv-a-1',
        irn: validIrn,
        cnlRsn: '1',
        cnlRem: 'Duplicate',
      }),
    })
  );
  assert.equal(einvCancel.status, 501);
});

test('EWB Part-B/Cancel lifecycle adapters and WhatsApp Cloud Dispatch enforce auth & fail transparently when unconfigured', async () => {
  const { env, gw } = setupEnvAndGateway();
  const ewbHandler = createEwayBillProxyHandler({ env, gateway: gw });
  const partBRes = await ewbHandler(
    new Request('https://edge.local/eway-bill-proxy', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', Authorization: 'Bearer jwt-owner-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_part_b',
        orgId: 'org-a',
        invoiceId: 'inv-a-1',
        ewayBillNo: '181000012345',
        vehicleNo: 'UP16XY9999',
        fromPlace: 'Noida',
        fromState: 9,
      }),
    })
  );
  assert.equal(partBRes.status, 501);

  const waHandler = createWhatsappDispatchHandler({ env, gateway: gw });
  const unauthWa = await waHandler(
    new Request('https://edge.local/whatsapp-dispatch', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', 'Content-Type': 'application/json' },
      body: JSON.stringify({ docId: 'q1', docNumber: 'QUO-1', recipientPhone: '9876543210', message: 'Hi' }),
    })
  );
  assert.equal(unauthWa.status, 401);

  const uncfgWa = await waHandler(
    new Request('https://edge.local/whatsapp-dispatch', {
      method: 'POST',
      headers: { Origin: 'https://app.upvccraft.in', Authorization: 'Bearer jwt-owner-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ orgId: 'org-a', docId: 'q1', docNumber: 'QUO-1', recipientPhone: '9876543210', message: 'Hi' }),
    })
  );
  assert.equal(uncfgWa.status, 501);
});
