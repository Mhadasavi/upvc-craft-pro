import { validateEwayBillServerPayload, sha256Hex } from '../_shared/gstValidation.ts';
import {
  errorResponse,
  evaluateCors,
  jsonResponse,
  parseJsonBodyStrict,
  sanitizeProviderError,
  type EnvReader,
} from '../_shared/security.ts';
import { withEdgeObservability } from '../_shared/telemetry.ts';
import {
  executeEwayBillAdapter,
  executeEwayBillCancelAdapter,
  executeEwayBillPartBAdapter,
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

export interface EwayProxyDeps {
  env: EnvReader;
  gateway?: BackendGateway;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}

export function createEwayBillProxyHandler(deps: EwayProxyDeps) {
  const { env, fetchImpl = fetch, timeoutMs = 15000 } = deps;

  return withEdgeObservability('eway-bill-proxy', env, async function handleRequest(req: Request): Promise<Response> {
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
      return errorResponse(
        'SERVER_MISCONFIGURED',
        'Edge Function server configuration is incomplete.',
        500,
        cors.headers
      );
    }

    const user = await gateway.verifyUser(req.headers.get('authorization'));
    if (!user) {
      await gateway.writeAuditLog({
        orgId: null,
        actorUserId: null,
        entityType: 'gst_eway_bill',
        entityId: 'unauthenticated',
        entityLabel: 'E-Way Bill Proxy',
        action: 'AUTH_FAILED',
        outcome: 'blocked',
        details: 'Rejected unauthenticated request to eway-bill-proxy.',
      });
      return errorResponse('UNAUTHORIZED', 'Authentication token is missing or invalid.', 401, cors.headers);
    }

    const bodyRes = await parseJsonBodyStrict<Record<string, unknown>>(req, 262144);
    if (!bodyRes.ok) {
      return errorResponse(bodyRes.code, bodyRes.message, bodyRes.status, cors.headers);
    }
    const body = bodyRes.data;

    // Never accept client-supplied credentials or custom proxy URLs
    if (body.credentials !== undefined || body.proxyUrl !== undefined || body.customUrl !== undefined) {
      return errorResponse(
        'UNSAFE_CREDENTIAL_TRANSPORT',
        'Client-supplied credentials or custom proxy URLs are rejected. Configure credentials in the encrypted server vault.',
        400,
        cors.headers
      );
    }

    // Resolve and enforce organization membership
    const requestedOrgId = typeof body.orgId === 'string' ? body.orgId.trim() : '';
    let orgId = requestedOrgId;
    let role: OrgRole | null = null;

    try {
      if (orgId) {
        const mem = await gateway.getMembership(orgId, user.id);
        if (!mem) {
          await gateway.writeAuditLog({
            orgId: null,
            actorUserId: user.id,
            entityType: 'gst_eway_bill',
            entityId: requestedOrgId,
            entityLabel: 'Cross-Org Access Attempt',
            action: 'ORG_ACCESS_DENIED',
            outcome: 'blocked',
            details: 'User attempted to invoke eway-bill-proxy for an organization they do not belong to.',
          });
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
      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        entityType: 'gst_eway_bill',
        entityId: String(body.invoiceId || 'unknown'),
        entityLabel: 'E-Way Bill Proxy',
        action: 'ROLE_FORBIDDEN',
        outcome: 'blocked',
        details: `Role "${role}" is not permitted to perform GST E-Way Bill API operations.`,
      });
      return errorResponse(
        'INSUFFICIENT_ROLE',
        'Only organization owners, admins, or accountants may generate E-Way Bills.',
        403,
        cors.headers
      );
    }

    const action = String(body.action || 'generate').toLowerCase();
    if (action !== 'generate' && action !== 'reconcile' && action !== 'update_part_b' && action !== 'cancel') {
      return errorResponse(
        'INVALID_ACTION',
        'Supported actions are "generate", "reconcile", "update_part_b", and "cancel".',
        400,
        cors.headers
      );
    }

    const invoiceId = typeof body.invoiceId === 'string' ? body.invoiceId.trim() : '';
    if (!invoiceId) {
      return errorResponse('MISSING_INVOICE_ID', 'invoiceId is required for ownership validation.', 400, cors.headers);
    }

    const invoice = await gateway.getInvoiceForOrg(invoiceId, orgId);
    if (!invoice) {
      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        entityType: 'invoice',
        entityId: invoiceId,
        entityLabel: invoiceId,
        action: 'INVOICE_OWNERSHIP_DENIED',
        outcome: 'blocked',
        details: 'Requested invoice does not exist within the caller organization.',
      });
      return errorResponse('INVOICE_NOT_FOUND', 'Invoice does not belong to your organization.', 404, cors.headers);
    }

    if (invoice.status === 'draft' || invoice.status === 'cancelled') {
      return errorResponse(
        'INVALID_INVOICE_STATUS',
        `Cannot generate an E-Way Bill for a ${invoice.status} invoice.`,
        400,
        cors.headers
      );
    }

    const provider = resolveSupportedProvider(body.provider || env.get('GSP_PROVIDER') || 'sandbox');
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

    const bill = (body.bill && typeof body.bill === 'object' ? body.bill : null) as Record<string, unknown> | null;
    const gstin = String(bill?.fromGstin || body.gstin || '').trim().toUpperCase();

    // Server-side Rate Limits: User (10/min), Org (30/min), GSTIN (25/min)
    const userLimit = await gateway.consumeRateLimit(`ewb:user:${user.id}`, 10, 60);
    if (!userLimit.allowed) {
      return errorResponse(
        'RATE_LIMITED_USER',
        'Too many E-Way Bill requests for this user. Please wait briefly.',
        429,
        cors.headers,
        { retryAfterSeconds: userLimit.retryAfterSeconds }
      );
    }
    const orgLimit = await gateway.consumeRateLimit(`ewb:org:${orgId}`, 30, 60);
    if (!orgLimit.allowed) {
      return errorResponse(
        'RATE_LIMITED_ORG',
        'Organization E-Way Bill rate quota exceeded. Please try again shortly.',
        429,
        cors.headers,
        { retryAfterSeconds: orgLimit.retryAfterSeconds }
      );
    }
    if (gstin) {
      const gstinLimit = await gateway.consumeRateLimit(`ewb:gstin:${gstin}`, 25, 60);
      if (!gstinLimit.allowed) {
        return errorResponse(
          'RATE_LIMITED_GSTIN',
          'GSTIN rate quota exceeded. Please wait before retrying.',
          429,
          cors.headers,
          { retryAfterSeconds: gstinLimit.retryAfterSeconds }
        );
      }
    }

    // Handle admin/accountant reconciliation of an uncertain or portal-generated EWB
    if (action === 'reconcile') {
      const opId = typeof body.operationId === 'string' ? body.operationId.trim() : '';
      const resolvedStatus = String(body.resolvedStatus || '').toLowerCase();
      const verifiedEbn = String(body.ewayBillNo || '').replace(/\D/g, '');
      const verifiedDate = typeof body.ewayBillDate === 'string' ? body.ewayBillDate.trim() : undefined;
      const verifiedValidUpto = typeof body.validUpto === 'string' ? body.validUpto.trim() : undefined;

      if (!opId || (resolvedStatus !== 'succeeded' && resolvedStatus !== 'failed')) {
        return errorResponse(
          'INVALID_RECONCILE_INPUT',
          'Reconciliation requires operationId and resolvedStatus ("succeeded" or "failed").',
          400,
          cors.headers
        );
      }
      if (resolvedStatus === 'succeeded' && !/^\d{12}$/.test(verifiedEbn)) {
        return errorResponse(
          'INVALID_EBN',
          'Reconciliation as succeeded requires an exact 12-digit E-Way Bill Number.',
          400,
          cors.headers
        );
      }

      const existingOp = await gateway.findOperationByIdempotencyOrActive({
        orgId,
        invoiceId,
        docKind: 'eway_bill',
        actionType: 'generate',
        operationId: opId,
      });
      if (!existingOp) {
        return errorResponse('OPERATION_NOT_FOUND', 'Operation record not found for reconciliation.', 404, cors.headers);
      }

      await gateway.updateOperationOutcome(existingOp.operation_id, {
        status: resolvedStatus,
        doc_number: resolvedStatus === 'succeeded' ? verifiedEbn : null,
        doc_date: resolvedStatus === 'succeeded' ? verifiedDate || null : null,
        valid_upto: resolvedStatus === 'succeeded' ? verifiedValidUpto || null : null,
        error_code: resolvedStatus === 'failed' ? 'RECONCILED_NOT_GENERATED' : null,
        error_summary: resolvedStatus === 'failed' ? 'Confirmed not generated on portal by operator.' : null,
      });

      if (resolvedStatus === 'succeeded') {
        await gateway.updateInvoiceComplianceFields(invoiceId, orgId, {
          eway_bill_number: verifiedEbn,
          ...(verifiedDate ? { eway_bill_date: verifiedDate } : {}),
          ...(verifiedValidUpto ? { eway_bill_valid_upto: verifiedValidUpto } : {}),
        });
      }

      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        operationId: existingOp.operation_id,
        entityType: 'invoice',
        entityId: invoiceId,
        entityLabel: invoice.invoice_number,
        action: 'EWB_RECONCILED',
        provider,
        environment,
        outcome: resolvedStatus === 'succeeded' ? 'success' : 'failure',
        details:
          resolvedStatus === 'succeeded'
            ? `Reconciled uncertain E-Way Bill operation as succeeded (EBN ${verifiedEbn}).`
            : 'Reconciled uncertain E-Way Bill operation as failed (safe to re-attempt generation).',
      });

      return jsonResponse(
        {
          ok: true,
          operationId: existingOp.operation_id,
          status: resolvedStatus,
          ewayBillNo: resolvedStatus === 'succeeded' ? verifiedEbn : undefined,
          ewayBillDate: verifiedDate,
          validUpto: verifiedValidUpto,
        },
        200,
        cors.headers
      );
    }

    // Handle E-Way Bill Part-B (Vehicle / Transporter) Update via isolated provider adapter
    if (action === 'update_part_b') {
      const ebn = String(body.ewayBillNo || '').replace(/\D/g, '');
      const vehicleNo = String(body.vehicleNo || '').replace(/\s+/g, '').toUpperCase();
      const fromPlace = String(body.fromPlace || '').trim();
      const fromState = Number(body.fromState || 0);
      const transMode = (['1', '2', '3', '4'].includes(String(body.transMode || '1'))
        ? String(body.transMode || '1')
        : '1') as '1' | '2' | '3' | '4';
      const reasonCode = (['1', '2', '3', '4'].includes(String(body.reasonCode || '1'))
        ? String(body.reasonCode || '1')
        : '1') as '1' | '2' | '3' | '4';
      const reasonRem = String(body.reasonRem || 'Vehicle update').trim();

      if (!/^\d{12}$/.test(ebn) || !fromPlace || !fromState || (transMode === '1' && !vehicleNo)) {
        return errorResponse(
          'INVALID_PART_B_INPUT',
          'Part-B update requires 12-digit ewayBillNo, vehicleNo (for Road), fromPlace, and fromState.',
          400,
          cors.headers
        );
      }

      const storedCreds = await gateway.getConfigAndCredentials(orgId, 'eway_bill', provider, environment, gstin);
      const opId = `op-ewb-partb-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
      const outcome = await executeEwayBillPartBAdapter(
        {
          provider,
          environment,
          credentials: storedCreds?.credentials || {},
          ewayBillNo: ebn,
          vehicleNo,
          transMode,
          fromPlace,
          fromState,
          reasonCode,
          reasonRem,
        },
        env.get('EWB_LIFECYCLE_LIVE_ENABLED') === 'true'
      );

      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        operationId: opId,
        entityType: 'invoice',
        entityId: invoiceId,
        entityLabel: invoice.invoice_number,
        action: 'EWB_PART_B_UPDATE_ATTEMPT',
        provider,
        environment,
        outcome: outcome.status === 'succeeded' ? 'success' : 'blocked',
        details: outcome.errorMessage || `Updated Part-B vehicle ${vehicleNo} for EBN ${ebn}.`,
      });

      if (outcome.status !== 'succeeded') {
        return errorResponse(
          outcome.errorCode || 'EWB_PART_B_FAILED',
          outcome.errorMessage || 'Part-B update could not be dispatched.',
          outcome.httpStatus,
          cors.headers,
          { operationId: opId }
        );
      }

      await gateway.updateInvoiceComplianceFields(invoiceId, orgId, {
        vehicle_number: vehicleNo || null,
      });

      return jsonResponse({ ok: true, operationId: opId, ewayBillNo: ebn, validUpto: outcome.validUpto }, 200, cors.headers);
    }

    // Handle E-Way Bill 24-Hour Cancellation via isolated provider adapter
    if (action === 'cancel') {
      const ebn = String(body.ewayBillNo || '').replace(/\D/g, '');
      const rsnCode = Number(body.cancelRsnCode || 0);
      const cancelRmrk = String(body.cancelRmrk || '').trim();
      if (!/^\d{12}$/.test(ebn) || ![1, 2, 3, 4].includes(rsnCode) || !cancelRmrk) {
        return errorResponse(
          'INVALID_CANCEL_INPUT',
          'Cancellation requires 12-digit ewayBillNo, cancelRsnCode (1..4), and cancelRmrk.',
          400,
          cors.headers
        );
      }

      const storedCreds = await gateway.getConfigAndCredentials(orgId, 'eway_bill', provider, environment, gstin);
      const opId = `op-ewb-cancel-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
      const outcome = await executeEwayBillCancelAdapter(
        {
          provider,
          environment,
          credentials: storedCreds?.credentials || {},
          ewayBillNo: ebn,
          cancelRsnCode: rsnCode as 1 | 2 | 3 | 4,
          cancelRmrk,
        },
        env.get('EWB_LIFECYCLE_LIVE_ENABLED') === 'true'
      );

      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        operationId: opId,
        entityType: 'invoice',
        entityId: invoiceId,
        entityLabel: invoice.invoice_number,
        action: 'EWB_CANCEL_ATTEMPT',
        provider,
        environment,
        outcome: outcome.status === 'succeeded' ? 'success' : 'blocked',
        details: outcome.errorMessage || `Cancelled E-Way Bill ${ebn}.`,
      });

      if (outcome.status !== 'succeeded') {
        return errorResponse(
          outcome.errorCode || 'EWB_CANCEL_FAILED',
          outcome.errorMessage || 'E-Way Bill cancellation could not be dispatched.',
          outcome.httpStatus,
          cors.headers,
          { operationId: opId }
        );
      }

      await gateway.updateInvoiceComplianceFields(invoiceId, orgId, {
        eway_bill_number: null,
        eway_bill_valid_upto: null,
      });

      return jsonResponse({ ok: true, operationId: opId, ewayBillNo: ebn, cancelled: true }, 200, cors.headers);
    }

    // Validate bill payload before consuming provider quota or locking
    const validation = validateEwayBillServerPayload(bill);
    if (!validation.valid) {
      return errorResponse(
        'EWB_VALIDATION_FAILED',
        validation.errors[0] || 'E-Way Bill validation failed.',
        400,
        cors.headers,
        { validationErrors: validation.errors }
      );
    }

    const idempotencyKey =
      (req.headers.get('x-idempotency-key') || (typeof body.idempotencyKey === 'string' ? body.idempotencyKey : '')).trim() ||
      `ewb:${orgId}:${invoiceId}:${environment}`;

    // Idempotency & outcome_unknown safety check
    const existing = await gateway.findOperationByIdempotencyOrActive({
      orgId,
      invoiceId,
      docKind: 'eway_bill',
      actionType: 'generate',
      idempotencyKey,
    });

    if (existing) {
      if (existing.status === 'succeeded' && existing.doc_number) {
        return jsonResponse(
          {
            ok: true,
            idempotentReplay: true,
            operationId: existing.operation_id,
            status: 'succeeded',
            ewayBillNo: existing.doc_number,
            ewayBillDate: existing.doc_date || undefined,
            validUpto: existing.valid_upto || undefined,
          },
          200,
          cors.headers
        );
      }
      if (existing.status === 'outcome_unknown') {
        return errorResponse(
          'OUTCOME_UNKNOWN_RECONCILE_REQUIRED',
          'A previous E-Way Bill request timed out with uncertain outcome. Reconcile on NIC/GSP portal before regenerating to prevent duplicate E-Way Bills.',
          409,
          cors.headers,
          { operationId: existing.operation_id }
        );
      }
      return errorResponse(
        'OPERATION_IN_PROGRESS',
        'An E-Way Bill generation request is already running for this invoice.',
        409,
        cors.headers,
        { operationId: existing.operation_id }
      );
    }

    // Load encrypted server-side credentials
    const stored = await gateway.getConfigAndCredentials(orgId, 'eway_bill', provider, environment, gstin);
    let activeCreds = stored?.credentials || null;
    if (!activeCreds || Object.keys(activeCreds).length === 0) {
      // Optional platform-level sandbox fallback via Edge Secrets (never used for other tenants' credentials)
      const envApiKey = env.get('GSP_API_KEY') || '';
      const envSecret = env.get('GSP_API_SECRET') || '';
      const envClientId = env.get('GSP_CLIENT_ID') || '';
      const envNicUser = env.get('NIC_USERNAME') || '';
      const envNicPass = env.get('NIC_PASSWORD') || '';
      const allowPlatformEnv =
        environment === 'sandbox' && env.get('ALLOW_PLATFORM_SANDBOX_FALLBACK') === 'true' && Boolean(envApiKey);
      if (allowPlatformEnv) {
        activeCreds = {
          apiKey: envApiKey,
          clientSecret: envSecret,
          clientId: envClientId,
          nicUsername: envNicUser,
          nicPassword: envNicPass,
        };
      }
    }

    if (!activeCreds || Object.keys(activeCreds).length === 0) {
      return errorResponse(
        'GSP_CREDENTIALS_NOT_CONFIGURED',
        `No encrypted ${provider} (${environment}) credentials stored for your organization. Configure them in Settings → Tax & Invoices.`,
        400,
        cors.headers
      );
    }

    const operationId = `op-ewb-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const requestHash = await sha256Hex({ invoiceId, provider, environment, bill });

    const lockRes = await gateway.createProcessingOperation({
      operation_id: operationId,
      idempotency_key: idempotencyKey,
      org_id: orgId,
      actor_user_id: user.id,
      invoice_id: invoiceId,
      doc_kind: 'eway_bill',
      action_type: 'generate',
      provider,
      environment,
      gstin,
      status: 'processing',
      request_hash: requestHash,
      attempt_count: 1,
    });

    if (!lockRes.acquired) {
      return errorResponse(
        'OPERATION_CONFLICT',
        'Concurrent E-Way Bill operation detected for this invoice.',
        409,
        cors.headers,
        { operationId: lockRes.conflictOp?.operation_id }
      );
    }

    const adapterResult = await executeEwayBillAdapter({
      provider,
      environment,
      credentials: activeCreds,
      bill: bill!,
      fetchImpl,
      timeoutMs,
    });

    await gateway.updateOperationOutcome(operationId, {
      status: adapterResult.status,
      provider_ref: adapterResult.providerRef || null,
      doc_number: adapterResult.ewayBillNo || null,
      doc_date: adapterResult.ewayBillDate || null,
      valid_upto: adapterResult.validUpto || null,
      error_code: adapterResult.errorCode || null,
      error_summary: adapterResult.errorMessage ? sanitizeProviderError(adapterResult.errorMessage) : null,
    });

    if (stored?.config?.id) {
      await gateway.updateConfigConnectionHealth(
        stored.config.id,
        adapterResult.status === 'succeeded' ? 'verified' : 'error',
        adapterResult.errorMessage
      );
    }

    if (adapterResult.status === 'succeeded' && adapterResult.ewayBillNo) {
      await gateway.updateInvoiceComplianceFields(invoiceId, orgId, {
        eway_bill_number: adapterResult.ewayBillNo,
        ...(adapterResult.ewayBillDate ? { eway_bill_date: adapterResult.ewayBillDate } : {}),
        ...(adapterResult.validUpto ? { eway_bill_valid_upto: adapterResult.validUpto } : {}),
      });

      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        operationId,
        entityType: 'invoice',
        entityId: invoiceId,
        entityLabel: invoice.invoice_number,
        action: 'EWB_GENERATED',
        provider,
        environment,
        outcome: 'success',
        details: `Generated E-Way Bill ${adapterResult.ewayBillNo} via ${provider} (${environment}).`,
        metadata: { gstin, validUpto: adapterResult.validUpto },
      });

      return jsonResponse(
        {
          ok: true,
          operationId,
          status: 'succeeded',
          ewayBillNo: adapterResult.ewayBillNo,
          ewayBillDate: adapterResult.ewayBillDate,
          validUpto: adapterResult.validUpto,
        },
        200,
        cors.headers
      );
    }

    await gateway.writeAuditLog({
      orgId,
      actorUserId: user.id,
      operationId,
      entityType: 'invoice',
      entityId: invoiceId,
      entityLabel: invoice.invoice_number,
      action: adapterResult.status === 'outcome_unknown' ? 'EWB_OUTCOME_UNKNOWN' : 'EWB_FAILED',
      provider,
      environment,
      outcome: adapterResult.status === 'outcome_unknown' ? 'unknown' : 'failure',
      details: adapterResult.errorMessage || 'E-Way Bill generation did not succeed.',
      metadata: { errorCode: adapterResult.errorCode, gstin },
    });

    return errorResponse(
      adapterResult.errorCode || 'EWB_GENERATION_FAILED',
      adapterResult.errorMessage || 'E-Way Bill generation failed.',
      adapterResult.httpStatus,
      cors.headers,
      { operationId }
    );
  }, fetchImpl);
}
