import {
  errorResponse,
  evaluateCors,
  jsonResponse,
  parseJsonBodyStrict,
  type EnvReader,
} from '../_shared/security.ts';
import { withEdgeObservability } from '../_shared/telemetry.ts';
import type { FetchLike } from '../_shared/ssrfAndProviders.ts';
import { SupabaseAdminRestGateway, type BackendGateway } from '../_shared/supabaseAdminClient.ts';

export type RazorpayTier = 'free' | 'starter' | 'pro' | 'business';
export type RazorpayStatus = 'active' | 'trialing' | 'past_due' | 'cancelled';

export interface RazorpayWebhookDeps {
  env: EnvReader;
  gateway?: BackendGateway;
  fetchImpl?: FetchLike;
}

function constantTimeHexEqual(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (!normA || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i++) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Verifies Razorpay HMAC-SHA256 webhook signature (`X-Razorpay-Signature`) using Web Crypto.
 */
export async function verifyRazorpayWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string
): Promise<boolean> {
  if (!rawBody || !signatureHeader || !webhookSecret) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(webhookSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuffer = await crypto.subtle.sign('HMAC', key, enc.encode(rawBody));
  const expectedHex = Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return constantTimeHexEqual(signatureHeader, expectedHex);
}

export function resolveTierFromRazorpayPlan(planId: string, env: EnvReader): RazorpayTier | null {
  const cleanPlan = planId.trim();
  if (!cleanPlan) return null;
  const starterIds = [env.get('RAZORPAY_PLAN_STARTER_MONTHLY'), env.get('RAZORPAY_PLAN_STARTER_ANNUAL')].filter(Boolean);
  const proIds = [env.get('RAZORPAY_PLAN_PRO_MONTHLY'), env.get('RAZORPAY_PLAN_PRO_ANNUAL')].filter(Boolean);
  const bizIds = [env.get('RAZORPAY_PLAN_BUSINESS_MONTHLY'), env.get('RAZORPAY_PLAN_BUSINESS_ANNUAL')].filter(Boolean);
  if (bizIds.includes(cleanPlan) || cleanPlan.includes('business')) return 'business';
  if (proIds.includes(cleanPlan) || cleanPlan.includes('pro')) return 'pro';
  if (starterIds.includes(cleanPlan) || cleanPlan.includes('starter')) return 'starter';
  return null;
}

export function resolveStatusFromRazorpayEvent(eventName: string): RazorpayStatus {
  const ev = eventName.trim().toLowerCase();
  if (ev === 'subscription.cancelled' || ev === 'subscription.completed' || ev === 'subscription.expired') {
    return 'cancelled';
  }
  if (ev === 'subscription.pending' || ev === 'subscription.halted') {
    return 'past_due';
  }
  if (ev === 'subscription.authenticated') {
    return 'trialing';
  }
  return 'active';
}

export function createRazorpayWebhookHandler(deps: RazorpayWebhookDeps) {
  const { env, fetchImpl = fetch } = deps;

  return withEdgeObservability('razorpay-webhook', env, async function handleRequest(req: Request): Promise<Response> {
    const cors = evaluateCors(req, env);
    if (req.method === 'OPTIONS') {
      return new Response('ok', { status: 200, headers: cors.headers });
    }
    if (req.method !== 'POST') {
      return errorResponse('METHOD_NOT_ALLOWED', 'Only POST webhook deliveries are accepted.', 405, cors.headers);
    }

    const webhookSecret = (env.get('RAZORPAY_WEBHOOK_SECRET') || '').trim();
    if (!webhookSecret) {
      return errorResponse(
        'RAZORPAY_WEBHOOK_NOT_CONFIGURED',
        'RAZORPAY_WEBHOOK_SECRET is not configured in Supabase Edge Function secrets.',
        501,
        cors.headers
      );
    }

    const rawBody = await req.text();
    if (!rawBody || rawBody.length > 262144) {
      return errorResponse('INVALID_WEBHOOK_BODY', 'Empty or oversized webhook payload.', 400, cors.headers);
    }

    const signatureHeader = req.headers.get('x-razorpay-signature');
    const isValidSig = await verifyRazorpayWebhookSignature(rawBody, signatureHeader, webhookSecret);
    if (!isValidSig) {
      return errorResponse('INVALID_RAZORPAY_SIGNATURE', 'Webhook signature verification failed.', 401, cors.headers);
    }

    let payload: Record<string, any>;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return errorResponse('INVALID_JSON', 'Malformed JSON payload.', 400, cors.headers);
    }

    const eventName = String(payload.event || '').trim();
    const subEntity = payload?.payload?.subscription?.entity || {};
    const orgId = String(subEntity?.notes?.org_id || subEntity?.notes?.orgId || '').trim();
    const planId = String(subEntity?.plan_id || '').trim();
    const razorpaySubId = String(subEntity?.id || '').trim();
    const razorpayCustId = String(subEntity?.customer_id || '').trim();
    const resolvedStatus = resolveStatusFromRazorpayEvent(eventName);
    const resolvedTier =
      resolvedStatus === 'cancelled'
        ? 'free'
        : resolveTierFromRazorpayPlan(planId, env) ||
          (subEntity?.notes?.tier === 'starter' || subEntity?.notes?.tier === 'pro' || subEntity?.notes?.tier === 'business'
            ? (subEntity.notes.tier as RazorpayTier)
            : null);

    if (!orgId || !resolvedTier) {
      return errorResponse(
        'MISSING_BILLING_CONTEXT',
        'Webhook payload missing notes.org_id or recognized Razorpay plan_id.',
        400,
        cors.headers
      );
    }

    const supabaseUrl = (env.get('SUPABASE_URL') || '').trim().replace(/\/+$/, '');
    const serviceKey = (env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
    if (supabaseUrl && serviceKey) {
      await fetchImpl(`${supabaseUrl}/rest/v1/organizations?id=eq.${encodeURIComponent(orgId)}`, {
        method: 'PATCH',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          subscription_tier: resolvedTier,
          subscription_status: resolvedStatus,
          ...(razorpaySubId ? { razorpay_subscription_id: razorpaySubId } : {}),
          ...(razorpayCustId ? { razorpay_customer_id: razorpayCustId } : {}),
          subscription_updated_at: new Date().toISOString(),
        }),
      });
    }

    let gateway: BackendGateway | null = deps.gateway || null;
    if (!gateway && supabaseUrl && serviceKey) {
      gateway = new SupabaseAdminRestGateway(env, fetchImpl);
    }
    if (gateway) {
      await gateway.writeAuditLog({
        orgId,
        actorUserId: null,
        entityType: 'subscription',
        entityId: razorpaySubId || orgId,
        entityLabel: resolvedTier,
        action: `RAZORPAY_${eventName.toUpperCase() || 'WEBHOOK'}`,
        outcome: 'success',
        details: `Updated org subscription tier to ${resolvedTier} (${resolvedStatus}).`,
      });
    }

    return jsonResponse(
      {
        ok: true,
        verified: true,
        orgId,
        subscriptionTier: resolvedTier,
        subscriptionStatus: resolvedStatus,
      },
      200,
      cors.headers
    );
  }, fetchImpl);
}
