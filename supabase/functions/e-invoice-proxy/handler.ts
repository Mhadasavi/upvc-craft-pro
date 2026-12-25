import { validateEInvoiceServerPayload, sha256Hex } from '../_shared/gstValidation.ts';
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

const ALLOWED_ROLES: OrgRole[] = ['owner', 'admin', 'accountant'];

export interface EInvoiceProxyDeps {
  env: EnvReader;
  gateway?: BackendGateway;
  fetchImpl?: FetchLike;
}

export function createEInvoiceProxyHandler(deps: EInvoiceProxyDeps) {
  const { env, fetchImpl = fetch } = deps;

  return withEdgeObservability('e-invoice-proxy', env, async function handleRequest(req: Request): Promise<Response> {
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

    const bodyRes = await parseJsonBodyStrict<Record<string, unknown>>(req, 262144);
    if (!bodyRes.ok) {
      return errorResponse(bodyRes.code, bodyRes.message, bodyRes.status, cors.headers);
    }
    const body = bodyRes.data;

    if (body.credentials !== undefined || body.proxyUrl !== undefined) {
      return errorResponse(
        'UNSAFE_CREDENTIAL_TRANSPORT',
        'Client-supplied credentials or custom URLs are prohibited.',
        400,
        cors.headers
      );
    }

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
      return errorResponse(
        'INSUFFICIENT_ROLE',
        'Only organization owners, admins, or accountants may perform E-Invoice operations.',
        403,
        cors.headers
      );
    }

    const invoiceId = typeof body.invoiceId === 'string' ? body.invoiceId.trim() : '';
    if (!invoiceId) {
      return errorResponse('MISSING_INVOICE_ID', 'invoiceId is required.', 400, cors.headers);
    }

    const invoice = await gateway.getInvoiceForOrg(invoiceId, orgId);
    if (!invoice) {
      return errorResponse('INVOICE_NOT_FOUND', 'Invoice does not belong to your organization.', 404, cors.headers);
    }
    if (invoice.status === 'draft' || invoice.status === 'cancelled') {
      return errorResponse('INVALID_INVOICE_STATUS', `Cannot process E-Invoice for a ${invoice.status} invoice.`, 400, cors.headers);
    }

    const rlUser = await gateway.consumeRateLimit(`einv:user:${user.id}`, 10, 60);
    if (!rlUser.allowed) {
      return errorResponse('RATE_LIMITED_USER', 'Too many E-Invoice requests.', 429, cors.headers, {
        retryAfterSeconds: rlUser.retryAfterSeconds,
      });
    }

    const action = String(body.action || 'validate_and_submit').toLowerCase();
    const provider = resolveSupportedProvider(body.provider || 'sandbox') || 'sandbox';
    const environment = resolveProviderEnvironment(body.environment || 'sandbox') || 'sandbox';

    // Reconcile / attach official IRN obtained via NIC Offline JSON upload or external portal
    if (action === 'reconcile') {
      const irn = String(body.irn || '').trim().toUpperCase();
      const ackNo = String(body.ackNo || '').trim();
      const ackDate = String(body.ackDate || '').trim();
      const signedQrCode = String(body.signedQrCode || '').trim();
      if (!/^[A-F0-9]{64}$/.test(irn)) {
        return errorResponse('INVALID_IRN', 'Official IRN must be a 64-character SHA-256 hex string.', 400, cors.headers);
      }

      const opId = `op-einv-rec-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        operationId: opId,
        entityType: 'invoice',
        entityId: invoiceId,
        entityLabel: invoice.invoice_number,
        action: 'EINVOICE_IRN_RECONCILED',
        provider,
        environment,
        outcome: 'success',
        details: `Recorded verified IRP IRN (${irn.slice(0, 12)}...) for invoice ${invoice.invoice_number}.`,
      });

      return jsonResponse(
        {
          ok: true,
          operationId: opId,
          status: 'generated',
          irn,
          ackNo: ackNo || undefined,
          ackDate: ackDate || undefined,
          signedQrCode: signedQrCode || undefined,
        },
        200,
        cors.headers
      );
    }

    // 24-Hour IRP Cancellation or 2-in-1 EWB-from-IRN generation checks
    if (action === 'cancel' || action === 'generate_ewb_by_irn') {
      const irn = String(body.irn || '').trim().toUpperCase();
      if (!/^[A-F0-9]{64}$/.test(irn)) {
        return errorResponse('INVALID_IRN', '64-character SHA-256 IRN is required.', 400, cors.headers);
      }
      if (action === 'cancel') {
        const cnlRsn = String(body.cnlRsn || '');
        const cnlRem = String(body.cnlRem || '').trim();
        if (!['1', '2', '3', '4'].includes(cnlRsn) || !cnlRem) {
          return errorResponse('INVALID_IRN_CANCEL', 'Cancel reason (1..4) and remarks are required.', 400, cors.headers);
        }
      }
      const opId = `op-einv-${action}-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        operationId: opId,
        entityType: 'invoice',
        entityId: invoiceId,
        entityLabel: invoice.invoice_number,
        action: action === 'cancel' ? 'EINVOICE_CANCEL_ATTEMPT' : 'EINVOICE_EWB_2IN1_ATTEMPT',
        provider,
        environment,
        outcome: 'blocked',
        details: `IRP ${action} requires certified GSP IRP API endpoint onboarding.`,
      });
      return errorResponse(
        'IRP_ADAPTER_NOT_CONFIGURED',
        `Live IRP ${action} requires certified GSP IRP API credentials & endpoint configuration. Perform this action directly on einvoice1.gst.gov.in and reconcile.`,
        501,
        cors.headers,
        { operationId: opId }
      );
    }

    const payload = (body.payload && typeof body.payload === 'object' ? body.payload : null) as Record<string, unknown> | null;
    const valRes = validateEInvoiceServerPayload(payload);
    if (!valRes.valid) {
      return errorResponse(
        'EINVOICE_VALIDATION_FAILED',
        valRes.errors[0] || 'E-Invoice schema validation failed.',
        400,
        cors.headers,
        { validationErrors: valRes.errors }
      );
    }

    // Isolated IRP adapter gate: never fabricate IRNs when certified IRP onboarding/adapter is pending.
    const irpLiveEnabled = env.get('IRP_LIVE_ADAPTER_ENABLED') === 'true';
    const operationId = `op-einv-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const sellerGstin = String(((payload?.SellerDtls as Record<string, unknown>) || {}).Gstin || '');
    const idempotencyKey =
      (req.headers.get('x-idempotency-key') || '').trim() || `einv:${orgId}:${invoiceId}:${environment}`;

    const existing = await gateway.findOperationByIdempotencyOrActive({
      orgId,
      invoiceId,
      docKind: 'e_invoice',
      actionType: 'generate',
      idempotencyKey,
    });
    if (existing?.status === 'succeeded' && existing.irn) {
      return jsonResponse(
        {
          ok: true,
          idempotentReplay: true,
          operationId: existing.operation_id,
          status: 'generated',
          irn: existing.irn,
          ackNo: existing.ack_no || undefined,
          ackDate: existing.ack_date || undefined,
          signedQrCode: existing.signed_qr_code || undefined,
        },
        200,
        cors.headers
      );
    }

    const requestHash = await sha256Hex({ invoiceId, provider, environment, payload });
    await gateway.writeAuditLog({
      orgId,
      actorUserId: user.id,
      operationId,
      entityType: 'invoice',
      entityId: invoiceId,
      entityLabel: invoice.invoice_number,
      action: 'EINVOICE_SUBMISSION_ATTEMPT',
      provider,
      environment,
      outcome: irpLiveEnabled ? 'unknown' : 'blocked',
      details: irpLiveEnabled
        ? 'Validated NIC Schema v1.1 payload.'
        : 'Validated NIC Schema v1.1 payload; live IRP transmission requires GSP IRP onboarding credentials.',
      metadata: { sellerGstin, requestHash },
    });

    if (!irpLiveEnabled) {
      return errorResponse(
        'IRP_ADAPTER_NOT_CONFIGURED',
        'E-Invoice payload passed strict NIC Schema v1.1 validation, but live IRP API transmission is disabled until certified GSP IRP credentials and IP whitelisting are configured. Use NIC Offline JSON export for free upload on einvoice1.gst.gov.in.',
        501,
        cors.headers,
        { operationId }
      );
    }

    return errorResponse(
      'IRP_PROVIDER_DISPATCH_UNIMPLEMENTED',
      'Provider-specific IRP API endpoint specification must be plugged into the isolated IRP adapter for this environment.',
      501,
      cors.headers,
      { operationId }
    );
  }, fetchImpl);
}
