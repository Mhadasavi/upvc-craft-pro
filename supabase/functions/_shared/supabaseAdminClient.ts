// Minimal dependency-free Supabase Auth + PostgREST admin client for Edge Functions.
// Uses SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY strictly on the server side.

import {
  buildCredentialAad,
  decryptCredentials,
  encryptCredentials,
  maskCredentialHint,
  type StoredCredentialPayload,
} from './crypto.ts';
import { redactSecrets, type EnvReader } from './security.ts';
import type { FetchLike, ProviderEnvironment, SupportedGspProvider } from './ssrfAndProviders.ts';

export type OrgRole = 'owner' | 'admin' | 'accountant' | 'staff';

export class BackendDatabaseError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 502, code = 'BACKEND_DB_ERROR') {
    super(message);
    this.name = 'BackendDatabaseError';
    this.status = status;
    this.code = code;
  }
}

export interface AuthenticatedUser {
  id: string;
  email: string;
}

export interface GstOperationRecord {
  id?: string;
  operation_id: string;
  idempotency_key?: string | null;
  org_id: string;
  actor_user_id: string;
  invoice_id: string;
  doc_kind: 'eway_bill' | 'e_invoice';
  action_type: 'generate' | 'cancel' | 'update_part_b' | 'reconcile';
  provider: string;
  environment: ProviderEnvironment;
  gstin: string;
  status: 'queued' | 'processing' | 'succeeded' | 'failed' | 'outcome_unknown';
  request_hash: string;
  provider_ref?: string | null;
  doc_number?: string | null;
  doc_date?: string | null;
  valid_upto?: string | null;
  irn?: string | null;
  ack_no?: string | null;
  ack_date?: string | null;
  signed_qr_code?: string | null;
  error_code?: string | null;
  error_summary?: string | null;
  attempt_count?: number;
}

export interface GstConfigStatus {
  id: string;
  orgId: string;
  gstin: string;
  integrationKind: 'eway_bill' | 'e_invoice';
  provider: SupportedGspProvider;
  environment: ProviderEnvironment;
  enabled: boolean;
  defaultDistanceKm: number;
  hasApiKey: boolean;
  hasClientId: boolean;
  hasClientSecret: boolean;
  hasNicUsername: boolean;
  hasNicPassword: boolean;
  credentialHint?: string;
  keyVersion: number;
  connectionStatus: 'disconnected' | 'configured' | 'verified' | 'error';
  lastConnectedAt?: string | null;
  lastErrorSummary?: string | null;
}

export interface BackendGateway {
  verifyUser(authHeader: string | null): Promise<AuthenticatedUser | null>;
  getMembership(orgId: string, userId: string): Promise<{ role: OrgRole; status: string } | null>;
  getDefaultOrgForUser(userId: string): Promise<{ orgId: string; role: OrgRole } | null>;
  getInvoiceForOrg(
    invoiceId: string,
    orgId: string
  ): Promise<{ id: string; invoice_number: string; status: string; customer_snapshot?: Record<string, unknown> } | null>;
  updateInvoiceComplianceFields(
    invoiceId: string,
    orgId: string,
    patch: Record<string, unknown>
  ): Promise<void>;
  consumeRateLimit(
    bucketKey: string,
    maxRequests: number,
    windowSeconds: number
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }>;
  listConfigStatuses(orgId: string, integrationKind?: 'eway_bill' | 'e_invoice'): Promise<GstConfigStatus[]>;
  getConfigAndCredentials(
    orgId: string,
    integrationKind: 'eway_bill' | 'e_invoice',
    provider: SupportedGspProvider,
    environment: ProviderEnvironment,
    gstin: string
  ): Promise<{ config: GstConfigStatus; credentials: StoredCredentialPayload } | null>;
  saveConfigAndCredentials(params: {
    orgId: string;
    actorUserId: string;
    integrationKind: 'eway_bill' | 'e_invoice';
    provider: SupportedGspProvider;
    environment: ProviderEnvironment;
    gstin: string;
    enabled: boolean;
    defaultDistanceKm: number;
    credentials?: StoredCredentialPayload;
    clearCredentials?: boolean;
  }): Promise<GstConfigStatus>;
  updateConfigConnectionHealth(
    configId: string,
    status: 'verified' | 'error',
    errorSummary?: string | null
  ): Promise<void>;
  findOperationByIdempotencyOrActive(params: {
    orgId: string;
    invoiceId: string;
    docKind: 'eway_bill' | 'e_invoice';
    actionType: 'generate' | 'cancel' | 'update_part_b' | 'reconcile';
    idempotencyKey?: string;
    operationId?: string;
  }): Promise<GstOperationRecord | null>;
  createProcessingOperation(op: GstOperationRecord): Promise<{ acquired: boolean; conflictOp?: GstOperationRecord }>;
  updateOperationOutcome(operationId: string, patch: Partial<GstOperationRecord>): Promise<void>;
  writeAuditLog(entry: {
    orgId: string | null;
    actorUserId: string | null;
    operationId?: string;
    entityType: string;
    entityId: string;
    entityLabel: string;
    action: string;
    provider?: string;
    environment?: string;
    outcome: 'success' | 'failure' | 'blocked' | 'unknown';
    details: string;
    metadata?: Record<string, unknown>;
  }): Promise<void>;
}

export class SupabaseAdminRestGateway implements BackendGateway {
  private readonly baseUrl: string;
  private readonly anonKey: string;
  private readonly serviceKey: string;
  private readonly env: EnvReader;
  private readonly fetchImpl: FetchLike;
  private readonly verifiedTokenByUserId = new Map<string, string>();

  constructor(env: EnvReader, fetchImpl: FetchLike = fetch) {
    const url = (env.get('SUPABASE_URL') || '').trim().replace(/\/+$/, '');
    const anon = (env.get('SUPABASE_ANON_KEY') || '').trim();
    const service = (env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
    if (!url || !service) {
      throw new Error('Server configuration missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
    }
    this.baseUrl = url;
    this.anonKey = anon || service;
    this.serviceKey = service;
    this.env = env;
    this.fetchImpl = fetchImpl;
  }

  private serviceHeaders(extra: Record<string, string> = {}): Record<string, string> {
    const headers: Record<string, string> = {
      apikey: this.serviceKey,
      'Content-Type': 'application/json',
    };
    // New Supabase `sb_secret_...` keys use `apikey` only; legacy JWT service keys also accept Bearer auth
    if (!this.serviceKey.startsWith('sb_')) {
      headers.Authorization = `Bearer ${this.serviceKey}`;
    }
    return {
      ...headers,
      ...extra,
    };
  }

  private async rest<T>(path: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; data: T }> {
    const resp = await this.fetchImpl(`${this.baseUrl}/rest/v1/${path}`, {
      ...init,
      headers: {
        ...this.serviceHeaders(),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    const text = await resp.text();
    let data: T = null as T;
    if (text) {
      try {
        data = JSON.parse(text) as T;
      } catch {
        data = { message: text.slice(0, 200) } as unknown as T;
      }
    }
    return { ok: resp.ok, status: resp.status, data };
  }

  private async restAsUser<T>(path: string, userJwt: string): Promise<{ ok: boolean; status: number; data: T }> {
    const resp = await this.fetchImpl(`${this.baseUrl}/rest/v1/${path}`, {
      method: 'GET',
      headers: {
        apikey: this.anonKey,
        Authorization: `Bearer ${userJwt}`,
        'Content-Type': 'application/json',
      },
    });
    const text = await resp.text();
    let data: T = null as T;
    if (text) {
      try {
        data = JSON.parse(text) as T;
      } catch {
        data = { message: text.slice(0, 200) } as unknown as T;
      }
    }
    return { ok: resp.ok, status: resp.status, data };
  }

  private extractPostgrestError(status: number, data: unknown): string {
    if (data && typeof data === 'object') {
      const obj = data as Record<string, unknown>;
      const pgCode = typeof obj.code === 'string' ? obj.code : '';
      const msg = typeof obj.message === 'string' ? obj.message : '';
      if (pgCode || msg) {
        return `Database query failed (HTTP ${status}${pgCode ? ` / ${pgCode}` : ''}): ${String(
          redactSecrets(msg || 'PostgREST error')
        ).slice(0, 180)}`;
      }
    }
    return `Database query failed (HTTP ${status}). Verify latest SQL migrations and service_role table grants.`;
  }

  async verifyUser(authHeader: string | null): Promise<AuthenticatedUser | null> {
    if (!authHeader) return null;
    const m = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!m || !m[1]) return null;
    const jwt = m[1].trim();
    if (!jwt) return null;

    const resp = await this.fetchImpl(`${this.baseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: this.anonKey,
        Authorization: `Bearer ${jwt}`,
      },
    });
    if (!resp.ok) return null;
    const userJson = (await resp.json().catch(() => null)) as { id?: string; email?: string } | null;
    if (!userJson?.id) return null;
    this.verifiedTokenByUserId.set(userJson.id, jwt);
    return { id: userJson.id, email: userJson.email || '' };
  }

  async getMembership(orgId: string, userId: string): Promise<{ role: OrgRole; status: string } | null> {
    const queryPath = `organization_members?org_id=eq.${encodeURIComponent(orgId)}&user_id=eq.${encodeURIComponent(userId)}&status=eq.active&select=role,status&limit=1`;
    let res = await this.rest<Array<{ role: OrgRole; status: string }>>(queryPath);
    if (!res.ok) {
      const userJwt = this.verifiedTokenByUserId.get(userId);
      if (userJwt) {
        const userRes = await this.restAsUser<Array<{ role: OrgRole; status: string }>>(queryPath, userJwt);
        if (userRes.ok) {
          res = userRes;
        }
      }
    }
    if (!res.ok) {
      throw new BackendDatabaseError(this.extractPostgrestError(res.status, res.data), 502, 'BACKEND_DB_ERROR');
    }
    if (!Array.isArray(res.data) || res.data.length === 0) return null;
    return res.data[0];
  }

  async getDefaultOrgForUser(userId: string): Promise<{ orgId: string; role: OrgRole } | null> {
    const queryPath = `organization_members?user_id=eq.${encodeURIComponent(userId)}&status=eq.active&select=org_id,role&order=created_at.asc&limit=1`;
    let res = await this.rest<Array<{ org_id: string; role: OrgRole }>>(queryPath);
    if (!res.ok) {
      const userJwt = this.verifiedTokenByUserId.get(userId);
      if (userJwt) {
        const userRes = await this.restAsUser<Array<{ org_id: string; role: OrgRole }>>(queryPath, userJwt);
        if (userRes.ok) {
          res = userRes;
        }
      }
    }
    if (!res.ok) {
      throw new BackendDatabaseError(this.extractPostgrestError(res.status, res.data), 502, 'BACKEND_DB_ERROR');
    }
    if (!Array.isArray(res.data) || res.data.length === 0) return null;
    return { orgId: res.data[0].org_id, role: res.data[0].role };
  }

  async getInvoiceForOrg(invoiceId: string, orgId: string) {
    const res = await this.rest<
      Array<{ id: string; invoice_number: string; status: string; customer_snapshot?: Record<string, unknown> }>
    >(
      `invoices?id=eq.${encodeURIComponent(invoiceId)}&org_id=eq.${encodeURIComponent(orgId)}&select=id,invoice_number,status,customer_snapshot&limit=1`
    );
    if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) return null;
    return res.data[0];
  }

  async updateInvoiceComplianceFields(invoiceId: string, orgId: string, patch: Record<string, unknown>) {
    await this.rest(
      `invoices?id=eq.${encodeURIComponent(invoiceId)}&org_id=eq.${encodeURIComponent(orgId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
  }

  async consumeRateLimit(bucketKey: string, maxRequests: number, windowSeconds: number) {
    const res = await this.rest<Array<{ allowed: boolean; remaining: number; retry_after_seconds: number }>>(
      'rpc/check_and_consume_rate_limit',
      {
        method: 'POST',
        body: JSON.stringify({
          p_bucket_key: bucketKey,
          p_max_requests: maxRequests,
          p_window_seconds: windowSeconds,
        }),
      }
    );
    if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) {
      // Fail closed on rate limiter outage for sensitive GST billing APIs
      return { allowed: false, remaining: 0, retryAfterSeconds: 30 };
    }
    return {
      allowed: Boolean(res.data[0].allowed),
      remaining: Number(res.data[0].remaining || 0),
      retryAfterSeconds: Number(res.data[0].retry_after_seconds || 30),
    };
  }

  private mapConfigRow(row: any): GstConfigStatus {
    return {
      id: row.id,
      orgId: row.org_id,
      gstin: row.gstin || '',
      integrationKind: row.integration_kind,
      provider: row.provider,
      environment: row.environment,
      enabled: Boolean(row.enabled),
      defaultDistanceKm: Number(row.default_distance_km || 25),
      hasApiKey: Boolean(row.has_api_key),
      hasClientId: Boolean(row.has_client_id),
      hasClientSecret: Boolean(row.has_client_secret),
      hasNicUsername: Boolean(row.has_nic_username),
      hasNicPassword: Boolean(row.has_nic_password),
      credentialHint: row.credential_hint || undefined,
      keyVersion: Number(row.key_version || 1),
      connectionStatus: row.connection_status || 'disconnected',
      lastConnectedAt: row.last_connected_at || null,
      lastErrorSummary: row.last_error_summary || null,
    };
  }

  async listConfigStatuses(orgId: string, integrationKind?: 'eway_bill' | 'e_invoice'): Promise<GstConfigStatus[]> {
    const filter = integrationKind ? `&integration_kind=eq.${encodeURIComponent(integrationKind)}` : '';
    const res = await this.rest<any[]>(
      `gst_integration_configs?org_id=eq.${encodeURIComponent(orgId)}${filter}&select=*&order=updated_at.desc`
    );
    if (!res.ok || !Array.isArray(res.data)) return [];
    return res.data.map((r) => this.mapConfigRow(r));
  }

  async getConfigAndCredentials(
    orgId: string,
    integrationKind: 'eway_bill' | 'e_invoice',
    provider: SupportedGspProvider,
    environment: ProviderEnvironment,
    gstin: string
  ): Promise<{ config: GstConfigStatus; credentials: StoredCredentialPayload } | null> {
    const res = await this.rest<any[]>(
      `gst_integration_configs?org_id=eq.${encodeURIComponent(orgId)}&integration_kind=eq.${integrationKind}&provider=eq.${provider}&environment=eq.${environment}&or=(gstin.eq.${encodeURIComponent(gstin)},gstin.eq.)&select=*&limit=2`
    );
    if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) return null;
    const exact = res.data.find((r) => r.gstin === gstin) || res.data[0];
    const config = this.mapConfigRow(exact);

    const credRes = await this.rest<any[]>(
      `gst_integration_credentials?config_id=eq.${encodeURIComponent(config.id)}&org_id=eq.${encodeURIComponent(orgId)}&select=*&limit=1`
    );
    let credentials: StoredCredentialPayload = {};
    if (credRes.ok && Array.isArray(credRes.data) && credRes.data.length > 0) {
      const c = credRes.data[0];
      credentials = await decryptCredentials(
        {
          keyVersion: Number(c.key_version),
          ivB64: c.iv_b64,
          ciphertextB64: c.ciphertext_b64,
          authTagB64: c.auth_tag_b64,
          aadText: c.aad_text || buildCredentialAad(orgId, config.id, Number(c.key_version)),
        },
        orgId,
        config.id,
        this.env
      );
    }

    return { config, credentials };
  }

  async saveConfigAndCredentials(params: {
    orgId: string;
    actorUserId: string;
    integrationKind: 'eway_bill' | 'e_invoice';
    provider: SupportedGspProvider;
    environment: ProviderEnvironment;
    gstin: string;
    enabled: boolean;
    defaultDistanceKm: number;
    credentials?: StoredCredentialPayload;
    clearCredentials?: boolean;
  }): Promise<GstConfigStatus> {
    const cleanGstin = (params.gstin || '').trim().toUpperCase();
    const existingRes = await this.rest<any[]>(
      `gst_integration_configs?org_id=eq.${encodeURIComponent(params.orgId)}&integration_kind=eq.${params.integrationKind}&provider=eq.${params.provider}&environment=eq.${params.environment}&gstin=eq.${encodeURIComponent(cleanGstin)}&select=*&limit=1`
    );
    const existing = Array.isArray(existingRes.data) ? existingRes.data[0] : null;

    let mergedCreds: StoredCredentialPayload = {};
    if (existing && !params.clearCredentials) {
      const prevVault = await this.getConfigAndCredentials(
        params.orgId,
        params.integrationKind,
        params.provider,
        params.environment,
        cleanGstin
      );
      if (prevVault) mergedCreds = { ...prevVault.credentials };
    }

    if (params.clearCredentials) {
      mergedCreds = {};
    } else if (params.credentials) {
      const c = params.credentials;
      if (c.apiKey && c.apiKey.trim()) mergedCreds.apiKey = c.apiKey.trim();
      if (c.clientId && c.clientId.trim()) mergedCreds.clientId = c.clientId.trim();
      if (c.clientSecret && c.clientSecret.trim()) mergedCreds.clientSecret = c.clientSecret.trim();
      if (c.nicUsername && c.nicUsername.trim()) mergedCreds.nicUsername = c.nicUsername.trim();
      if (c.nicPassword && c.nicPassword.trim()) mergedCreds.nicPassword = c.nicPassword.trim();
    }

    const hasAnyCred = Boolean(
      mergedCreds.apiKey ||
        mergedCreds.clientId ||
        mergedCreds.clientSecret ||
        mergedCreds.nicUsername ||
        mergedCreds.nicPassword
    );
    const activeVersion = Math.max(1, parseInt(this.env.get('GST_CREDENTIALS_KEY_VERSION') || '1', 10) || 1);

    const cfgPayload = {
      ...(existing?.id ? { id: existing.id } : {}),
      org_id: params.orgId,
      gstin: cleanGstin,
      integration_kind: params.integrationKind,
      provider: params.provider,
      environment: params.environment,
      enabled: params.enabled,
      default_distance_km: Math.max(1, Math.round(params.defaultDistanceKm || 25)),
      has_api_key: Boolean(mergedCreds.apiKey),
      has_client_id: Boolean(mergedCreds.clientId),
      has_client_secret: Boolean(mergedCreds.clientSecret),
      has_nic_username: Boolean(mergedCreds.nicUsername),
      has_nic_password: Boolean(mergedCreds.nicPassword),
      credential_hint: hasAnyCred ? maskCredentialHint(mergedCreds) : null,
      key_version: activeVersion,
      connection_status: hasAnyCred ? 'configured' : 'disconnected',
      updated_by: params.actorUserId,
      updated_at: new Date().toISOString(),
    };

    const upsertRes = await this.rest<any[]>(
      'gst_integration_configs?on_conflict=org_id,integration_kind,provider,environment,gstin',
      {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(cfgPayload),
      }
    );
    if (!upsertRes.ok || !Array.isArray(upsertRes.data) || upsertRes.data.length === 0) {
      throw new Error('Failed persisting GST integration configuration.');
    }
    const savedConfig = this.mapConfigRow(upsertRes.data[0]);

    if (params.clearCredentials || !hasAnyCred) {
      await this.rest(
        `gst_integration_credentials?config_id=eq.${encodeURIComponent(savedConfig.id)}&org_id=eq.${encodeURIComponent(params.orgId)}`,
        { method: 'DELETE' }
      );
    } else {
      const sealed = await encryptCredentials(mergedCreds, params.orgId, savedConfig.id, this.env);
      const vaultRes = await this.rest('gst_integration_credentials?on_conflict=config_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify({
          config_id: savedConfig.id,
          org_id: params.orgId,
          key_version: sealed.keyVersion,
          iv_b64: sealed.ivB64,
          ciphertext_b64: sealed.ciphertextB64,
          auth_tag_b64: sealed.authTagB64,
          aad_text: sealed.aadText,
          rotated_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }),
      });
      if (!vaultRes.ok) {
        throw new Error('Failed persisting encrypted GST credentials.');
      }
    }

    return savedConfig;
  }

  async updateConfigConnectionHealth(configId: string, status: 'verified' | 'error', errorSummary?: string | null) {
    await this.rest(`gst_integration_configs?id=eq.${encodeURIComponent(configId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        connection_status: status,
        ...(status === 'verified' ? { last_connected_at: new Date().toISOString(), last_error_summary: null } : {}),
        ...(status === 'error' ? { last_error_summary: (errorSummary || 'Upstream error').slice(0, 200) } : {}),
        updated_at: new Date().toISOString(),
      }),
    });
  }

  async findOperationByIdempotencyOrActive(params: {
    orgId: string;
    invoiceId: string;
    docKind: 'eway_bill' | 'e_invoice';
    actionType: 'generate' | 'cancel' | 'update_part_b' | 'reconcile';
    idempotencyKey?: string;
    operationId?: string;
  }): Promise<GstOperationRecord | null> {
    if (params.operationId) {
      const byOp = await this.rest<GstOperationRecord[]>(
        `gst_document_operations?org_id=eq.${encodeURIComponent(params.orgId)}&operation_id=eq.${encodeURIComponent(params.operationId)}&limit=1`
      );
      if (byOp.ok && Array.isArray(byOp.data) && byOp.data.length > 0) return byOp.data[0];
    }
    if (params.idempotencyKey) {
      const byIdem = await this.rest<GstOperationRecord[]>(
        `gst_document_operations?org_id=eq.${encodeURIComponent(params.orgId)}&idempotency_key=eq.${encodeURIComponent(params.idempotencyKey)}&limit=1`
      );
      if (byIdem.ok && Array.isArray(byIdem.data) && byIdem.data.length > 0) return byIdem.data[0];
    }
    const existing = await this.rest<GstOperationRecord[]>(
      `gst_document_operations?org_id=eq.${encodeURIComponent(params.orgId)}&invoice_id=eq.${encodeURIComponent(params.invoiceId)}&doc_kind=eq.${params.docKind}&action_type=eq.${params.actionType}&status=in.(queued,processing,succeeded,outcome_unknown)&order=created_at.desc&limit=1`
    );
    if (existing.ok && Array.isArray(existing.data) && existing.data.length > 0) return existing.data[0];
    return null;
  }

  async createProcessingOperation(op: GstOperationRecord) {
    const res = await this.rest<GstOperationRecord[]>('gst_document_operations', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        ...op,
        locked_until: new Date(Date.now() + 60000).toISOString(),
      }),
    });
    if (res.ok) return { acquired: true };
    // Unique constraint conflict (23505 -> HTTP 409)
    const conflict = await this.findOperationByIdempotencyOrActive({
      orgId: op.org_id,
      invoiceId: op.invoice_id,
      docKind: op.doc_kind,
      actionType: op.action_type,
      idempotencyKey: op.idempotency_key || undefined,
    });
    return { acquired: false, conflictOp: conflict || undefined };
  }

  async updateOperationOutcome(operationId: string, patch: Partial<GstOperationRecord>) {
    await this.rest(`gst_document_operations?operation_id=eq.${encodeURIComponent(operationId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...patch,
        updated_at: new Date().toISOString(),
      }),
    });
  }

  async writeAuditLog(entry: {
    orgId: string | null;
    actorUserId: string | null;
    operationId?: string;
    entityType: string;
    entityId: string;
    entityLabel: string;
    action: string;
    provider?: string;
    environment?: string;
    outcome: 'success' | 'failure' | 'blocked' | 'unknown';
    details: string;
    metadata?: Record<string, unknown>;
  }) {
    const safeMetadata = redactSecrets(entry.metadata || {}) as Record<string, unknown>;
    await this.rest('audit_logs', {
      method: 'POST',
      body: JSON.stringify({
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        org_id: entry.orgId,
        actor_user_id: entry.actorUserId,
        operation_id: entry.operationId || null,
        entity_type: entry.entityType,
        entity_id: entry.entityId,
        entity_label: entry.entityLabel,
        action: entry.action,
        provider: entry.provider || null,
        environment: entry.environment || null,
        outcome: entry.outcome,
        details: String(redactSecrets(entry.details)).slice(0, 500),
        metadata: safeMetadata,
      }),
    }).catch(() => {});
  }
}
