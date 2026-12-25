import {
  errorResponse,
  evaluateCors,
  jsonResponse,
  parseJsonBodyStrict,
  sanitizeProviderError,
  type EnvReader,
} from '../_shared/security.ts';
import { withEdgeObservability } from '../_shared/telemetry.ts';
import { safeUpstreamFetch, type FetchLike } from '../_shared/ssrfAndProviders.ts';
import {
  BackendDatabaseError,
  SupabaseAdminRestGateway,
  type BackendGateway,
  type OrgRole,
} from '../_shared/supabaseAdminClient.ts';

const ALLOWED_ROLES: OrgRole[] = ['owner', 'admin', 'accountant', 'staff'];

export interface WhatsappDispatchDeps {
  env: EnvReader;
  gateway?: BackendGateway;
  fetchImpl?: FetchLike;
}

export function createWhatsappDispatchHandler(deps: WhatsappDispatchDeps) {
  const { env, fetchImpl = fetch } = deps;

  return withEdgeObservability('whatsapp-dispatch', env, async function handleRequest(req: Request): Promise<Response> {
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
      return errorResponse('SERVER_MISCONFIGURED', 'Server configuration incomplete.', 500, cors.headers);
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

    if (!role || !ALLOWED_ROLES.includes(role)) {
      return errorResponse('INSUFFICIENT_ROLE', 'Not permitted.', 403, cors.headers);
    }

    const rl = await gateway.consumeRateLimit(`wa:org:${orgId}`, 20, 60);
    if (!rl.allowed) {
      return errorResponse('RATE_LIMITED', 'WhatsApp dispatch quota exceeded.', 429, cors.headers, {
        retryAfterSeconds: rl.retryAfterSeconds,
      });
    }

    const rawPhone = String(body.recipientPhone || '').replace(/[^0-9]/g, '');
    const normalizedPhone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
    if (normalizedPhone.length < 10 || normalizedPhone.length > 15) {
      return errorResponse('INVALID_PHONE', 'Valid recipient phone number is required.', 400, cors.headers);
    }

    const docType = body.docType === 'invoice' ? 'invoice' : 'quotation';
    const docId = String(body.docId || '').trim();
    const docNumber = String(body.docNumber || '').trim();
    const messageBody = String(body.message || '').trim().slice(0, 1024);
    if (!docId || !docNumber || !messageBody) {
      return errorResponse('MISSING_FIELDS', 'docId, docNumber, and message are required.', 400, cors.headers);
    }

    const waToken = (env.get('WHATSAPP_CLOUD_TOKEN') || '').trim();
    const waPhoneId = (env.get('WHATSAPP_PHONE_NUMBER_ID') || '').replace(/[^0-9]/g, '');
    if (!waToken || !waPhoneId) {
      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        entityType: docType,
        entityId: docId,
        entityLabel: docNumber,
        action: 'WHATSAPP_CLOUD_DISPATCH',
        outcome: 'blocked',
        details: 'WhatsApp Cloud API secrets not configured; client-side share fallback recommended.',
      });
      return errorResponse(
        'WHATSAPP_NOT_CONFIGURED',
        'Meta WhatsApp Business Cloud API secrets (WHATSAPP_CLOUD_TOKEN, WHATSAPP_PHONE_NUMBER_ID) are not configured on the server.',
        501,
        cors.headers
      );
    }

    const res = await safeUpstreamFetch(
      `https://graph.facebook.com/v21.0/${waPhoneId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${waToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: normalizedPhone,
          type: 'text',
          text: { body: messageBody },
        }),
      },
      ['graph.facebook.com'],
      fetchImpl,
      12000
    );

    if (!res.ok) {
      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        entityType: docType,
        entityId: docId,
        entityLabel: docNumber,
        action: 'WHATSAPP_CLOUD_DISPATCH',
        outcome: 'failure',
        details: sanitizeProviderError(res.data?.message, 'Meta WhatsApp Cloud API rejected message.'),
      });
      return errorResponse(
        'WHATSAPP_PROVIDER_ERROR',
        sanitizeProviderError(res.data?.message, 'WhatsApp Cloud API dispatch failed.'),
        res.status >= 400 ? res.status : 502,
        cors.headers
      );
    }

    await gateway.writeAuditLog({
      orgId,
      actorUserId: user.id,
      entityType: docType,
      entityId: docId,
      entityLabel: docNumber,
      action: 'WHATSAPP_CLOUD_DISPATCH',
      outcome: 'success',
      details: `Dispatched ${docType} ${docNumber} via WhatsApp Cloud API.`,
    });

    return jsonResponse({ ok: true, dispatched: true }, 200, cors.headers);
  }, fetchImpl);
}
