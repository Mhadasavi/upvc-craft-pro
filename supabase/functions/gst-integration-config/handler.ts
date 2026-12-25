import { verifyGstinChecksum } from '../_shared/gstValidation.ts';
import {
  errorResponse,
  evaluateCors,
  jsonResponse,
  parseJsonBodyStrict,
  type EnvReader,
} from '../_shared/security.ts';
import { withEdgeObservability } from '../_shared/telemetry.ts';
import {
  resolveProviderEnvironment,
  resolveSupportedProvider,
  type FetchLike,
} from '../_shared/ssrfAndProviders.ts';
import {
  BackendDatabaseError,
  SupabaseAdminRestGateway,
  type BackendGateway,
  type OrgRole,
} from '../_shared/supabaseAdminClient.ts';

const ADMIN_ROLES: OrgRole[] = ['owner', 'admin'];

export interface ConfigHandlerDeps {
  env: EnvReader;
  gateway?: BackendGateway;
  fetchImpl?: FetchLike;
}

export function createGstIntegrationConfigHandler(deps: ConfigHandlerDeps) {
  const { env, fetchImpl = fetch } = deps;

  return withEdgeObservability('gst-integration-config', env, async function handleRequest(req: Request): Promise<Response> {
    const cors = evaluateCors(req, env);
    if (!cors.allowed) {
      return errorResponse('CORS_ORIGIN_FORBIDDEN', 'Origin is not permitted.', 403, cors.headers);
    }

    if (req.method === 'OPTIONS') {
      return new Response('ok', { status: 200, headers: cors.headers });
    }

    if (req.method !== 'POST') {
      return errorResponse('METHOD_NOT_ALLOWED', 'Only POST requests are supported.', 405, cors.headers);
    }

    let gateway: BackendGateway;
    try {
      gateway = deps.gateway || new SupabaseAdminRestGateway(env, fetchImpl);
    } catch {
      return errorResponse('SERVER_MISCONFIGURED', 'Edge Function server configuration is incomplete.', 500, cors.headers);
    }

    const user = await gateway.verifyUser(req.headers.get('authorization'));
    if (!user) {
      return errorResponse('UNAUTHORIZED', 'Authentication token is missing or invalid.', 401, cors.headers);
    }

    const bodyRes = await parseJsonBodyStrict<Record<string, unknown>>(req, 65536);
    if (!bodyRes.ok) {
      return errorResponse(bodyRes.code, bodyRes.message, bodyRes.status, cors.headers);
    }
    const body = bodyRes.data;

    // Resolve and validate organization membership
    const requestedOrgId = typeof body.orgId === 'string' ? body.orgId.trim() : '';
    let orgId = requestedOrgId;
    let role: OrgRole | null = null;

    try {
      if (orgId) {
        const mem = await gateway.getMembership(orgId, user.id);
        if (!mem) {
          return errorResponse('FORBIDDEN_ORG', 'You do not belong to the specified organization.', 403, cors.headers);
        }
        role = mem.role;
      } else {
        const def = await gateway.getDefaultOrgForUser(user.id);
        if (!def) {
          return errorResponse('FORBIDDEN_NO_ORG', 'No active organization membership found.', 403, cors.headers);
        }
        orgId = def.orgId;
        role = def.role;
      }
    } catch (err) {
      if (err instanceof BackendDatabaseError) {
        return errorResponse(err.code, err.message, err.status, cors.headers);
      }
      return errorResponse('BACKEND_DB_ERROR', 'Unable to verify organization membership.', 502, cors.headers);
    }

    const action = String(body.action || 'status').toLowerCase();
    const integrationKind = body.integrationKind === 'e_invoice' ? 'e_invoice' : 'eway_bill';

    // Non-sensitive status readout for active org members
    if (action === 'status') {
      const configs = await gateway.listConfigStatuses(orgId, integrationKind);
      return jsonResponse({ ok: true, orgId, configs }, 200, cors.headers);
    }

    // Mutating credentials or configuration requires owner or admin
    if (!role || !ADMIN_ROLES.includes(role)) {
      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        entityType: 'gst_integration_config',
        entityId: orgId,
        entityLabel: integrationKind,
        action: 'CONFIG_WRITE_DENIED',
        outcome: 'blocked',
        details: `Role "${role}" attempted to modify GST integration credentials.`,
      });
      return errorResponse(
        'INSUFFICIENT_ROLE',
        'Only organization owners or admins may configure or rotate GST credentials.',
        403,
        cors.headers
      );
    }

    const rl = await gateway.consumeRateLimit(`cfg:org:${orgId}`, 20, 60);
    if (!rl.allowed) {
      return errorResponse(
        'RATE_LIMITED',
        'Too many configuration updates. Please wait briefly.',
        429,
        cors.headers,
        { retryAfterSeconds: rl.retryAfterSeconds }
      );
    }

    const provider = resolveSupportedProvider(body.provider || 'sandbox');
    if (!provider) {
      return errorResponse(
        'UNSUPPORTED_PROVIDER',
        'Unsupported GSP provider. Allowed values: sandbox, cleartax, mastersindia.',
        400,
        cors.headers
      );
    }

    const environment = resolveProviderEnvironment(body.environment || 'sandbox');
    if (!environment) {
      return errorResponse(
        'INVALID_ENVIRONMENT',
        'Environment must be either "sandbox" or "production".',
        400,
        cors.headers
      );
    }

    const gstin = String(body.gstin || '').trim().toUpperCase();
    if (gstin && !verifyGstinChecksum(gstin)) {
      return errorResponse('INVALID_GSTIN', 'Provided GSTIN failed format/checksum validation.', 400, cors.headers);
    }

    if (action === 'disconnect') {
      const cleared = await gateway.saveConfigAndCredentials({
        orgId,
        actorUserId: user.id,
        integrationKind,
        provider,
        environment,
        gstin,
        enabled: false,
        defaultDistanceKm: Number(body.defaultDistanceKm || 25),
        clearCredentials: true,
      });

      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        entityType: 'gst_integration_config',
        entityId: cleared.id,
        entityLabel: `${provider}/${environment}`,
        action: 'GST_CREDENTIALS_REVOKED',
        provider,
        environment,
        outcome: 'success',
        details: `Cleared stored GST credentials for ${provider} (${environment}).`,
      });

      return jsonResponse({ ok: true, config: cleared }, 200, cors.headers);
    }

    if (action !== 'save') {
      return errorResponse('INVALID_ACTION', 'Supported actions are "status", "save", and "disconnect".', 400, cors.headers);
    }

    if (!env.get('GST_CREDENTIALS_ENCRYPTION_KEY')) {
      return errorResponse(
        'VAULT_KEY_MISSING',
        'Server encryption secret GST_CREDENTIALS_ENCRYPTION_KEY is not configured in Edge Secrets.',
        500,
        cors.headers
      );
    }

    const rawCreds = (body.credentials && typeof body.credentials === 'object'
      ? body.credentials
      : {}) as Record<string, unknown>;

    const saved = await gateway.saveConfigAndCredentials({
      orgId,
      actorUserId: user.id,
      integrationKind,
      provider,
      environment,
      gstin,
      enabled: Boolean(body.enabled),
      defaultDistanceKm: Math.max(1, Number(body.defaultDistanceKm || 25)),
      credentials: {
        apiKey: typeof rawCreds.apiKey === 'string' ? rawCreds.apiKey : undefined,
        clientId: typeof rawCreds.clientId === 'string' ? rawCreds.clientId : undefined,
        clientSecret: typeof rawCreds.clientSecret === 'string' ? rawCreds.clientSecret : undefined,
        nicUsername: typeof rawCreds.nicUsername === 'string' ? rawCreds.nicUsername : undefined,
        nicPassword: typeof rawCreds.nicPassword === 'string' ? rawCreds.nicPassword : undefined,
      },
    });

    await gateway.writeAuditLog({
      orgId,
      actorUserId: user.id,
      entityType: 'gst_integration_config',
      entityId: saved.id,
      entityLabel: `${provider}/${environment}`,
      action: 'GST_CONFIG_UPDATED',
      provider,
      environment,
      outcome: 'success',
      details: `Updated encrypted ${integrationKind} configuration for ${provider} (${environment}).`,
      metadata: {
        enabled: saved.enabled,
        keyVersion: saved.keyVersion,
        connectionStatus: saved.connectionStatus,
      },
    });

    // Never return raw secret values — status metadata only
    return jsonResponse({ ok: true, config: saved }, 200, cors.headers);
  }, fetchImpl);
}
