// Hardened GST Provider Routing, SSRF Protection, and Isolated Provider Adapters.
// Never accepts client-supplied base URLs, hostnames, or arbitrary redirect targets.

import type { StoredCredentialPayload } from './crypto.ts';
import { sanitizeProviderError } from './security.ts';

export type SupportedGspProvider = 'sandbox' | 'cleartax' | 'mastersindia';
export type ProviderEnvironment = 'sandbox' | 'production';
export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

const PROVIDER_ENDPOINTS: Record<
  SupportedGspProvider,
  Record<ProviderEnvironment, { authUrl?: string; ewbGenerateUrl: string; hosts: string[] }>
> = {
  sandbox: {
    sandbox: {
      authUrl: 'https://api.sandbox.co.in/authenticate',
      ewbGenerateUrl: 'https://test-api.sandbox.co.in/gst/compliance/e-way-bill/tax-payer/bills',
      hosts: ['api.sandbox.co.in', 'test-api.sandbox.co.in'],
    },
    production: {
      authUrl: 'https://api.sandbox.co.in/authenticate',
      ewbGenerateUrl: 'https://api.sandbox.co.in/gst/compliance/e-way-bill/tax-payer/bills',
      hosts: ['api.sandbox.co.in'],
    },
  },
  cleartax: {
    sandbox: {
      ewbGenerateUrl: 'https://api-sandbox.clear.in/v3/ewb/generate',
      hosts: ['api-sandbox.clear.in'],
    },
    production: {
      ewbGenerateUrl: 'https://api.cleartax.in/v3/ewb/generate',
      hosts: ['api.cleartax.in'],
    },
  },
  mastersindia: {
    sandbox: {
      ewbGenerateUrl: 'https://sandbox-api.mastersindia.co/generateEwaybill',
      hosts: ['sandbox-api.mastersindia.co'],
    },
    production: {
      ewbGenerateUrl: 'https://proapi.mastersindia.co/generateEwaybill',
      hosts: ['proapi.mastersindia.co'],
    },
  },
};

export function resolveSupportedProvider(raw: unknown): SupportedGspProvider | null {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'sandbox' || s === 'cleartax' || s === 'mastersindia') return s;
  return null;
}

export function resolveProviderEnvironment(raw: unknown): ProviderEnvironment | null {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'sandbox' || s === 'production') return s;
  return null;
}

function isDisallowedIpOrLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  // IPv6 loopback / unique local / link-local
  if (h.includes(':')) {
    if (h === '::1' || h === '::' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80')) {
      return true;
    }
    return true; // Reject raw IPv6 literals entirely for GST API calls
  }
  // IPv4 literal check
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    return true; // Reject all raw IPv4 literals (private, loopback, metadata 169.254.169.254, etc.)
  }
  return false;
}

export function assertSafeAllowlistedUrl(urlStr: string, allowedHosts: string[]): URL {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new Error('SSRF_BLOCKED: Invalid upstream URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('SSRF_BLOCKED: Only HTTPS upstream endpoints are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('SSRF_BLOCKED: Credentials in URL are prohibited.');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new Error('SSRF_BLOCKED: Non-443 ports are prohibited.');
  }
  const host = parsed.hostname.toLowerCase();
  if (isDisallowedIpOrLocalHost(host)) {
    throw new Error('SSRF_BLOCKED: Internal or IP-literal hosts are prohibited.');
  }
  if (!allowedHosts.includes(host)) {
    throw new Error('SSRF_BLOCKED: Upstream hostname is not in the server provider allowlist.');
  }
  return parsed;
}

export async function safeUpstreamFetch(
  urlStr: string,
  init: RequestInit,
  allowedHosts: string[],
  fetchImpl: FetchLike = fetch,
  timeoutMs = 15000
): Promise<{
  ok: boolean;
  status: number;
  data: Record<string, unknown>;
  timedOut: boolean;
  redirectBlocked?: boolean;
}> {
  const safeUrl = assertSafeAllowlistedUrl(urlStr, allowedHosts);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('UPSTREAM_TIMEOUT'), timeoutMs);

  try {
    const resp = await fetchImpl(safeUrl.toString(), {
      ...init,
      redirect: 'manual',
      signal: controller.signal,
    });

    if (resp.status >= 300 && resp.status < 400) {
      return {
        ok: false,
        status: 502,
        data: { error: 'Upstream provider attempted an unverified redirect.' },
        timedOut: false,
        redirectBlocked: true,
      };
    }

    const text = await resp.text();
    let parsed: Record<string, unknown> = {};
    if (text) {
      try {
        const json = JSON.parse(text);
        parsed = json && typeof json === 'object' ? (json as Record<string, unknown>) : { message: text };
      } catch {
        parsed = { message: text.slice(0, 300) };
      }
    }

    return {
      ok: resp.ok,
      status: resp.status,
      data: parsed,
      timedOut: false,
    };
  } catch (err: any) {
    const msg = String(err?.name || err?.message || err || '');
    const isTimeout = msg.includes('AbortError') || msg.includes('UPSTREAM_TIMEOUT') || msg.includes('timeout');
    return {
      ok: false,
      status: isTimeout ? 504 : 502,
      data: { error: isTimeout ? 'Upstream GSP request timed out.' : 'Network error reaching upstream GSP.' },
      timedOut: isTimeout,
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface EwbAdapterOutcome {
  status: 'succeeded' | 'failed' | 'outcome_unknown';
  httpStatus: number;
  ewayBillNo?: string;
  ewayBillDate?: string;
  validUpto?: string;
  providerRef?: string;
  errorCode?: string;
  errorMessage?: string;
}

export async function executeEwayBillAdapter(params: {
  provider: SupportedGspProvider;
  environment: ProviderEnvironment;
  credentials: StoredCredentialPayload;
  bill: Record<string, unknown>;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}): Promise<EwbAdapterOutcome> {
  const { provider, environment, credentials, bill, fetchImpl = fetch, timeoutMs = 15000 } = params;
  const endpointSet = PROVIDER_ENDPOINTS[provider][environment];

  // 1. Sandbox India GSP Adapter (auth -> EWB mint)
  if (provider === 'sandbox') {
    if (!credentials.apiKey || !credentials.clientSecret) {
      return {
        status: 'failed',
        httpStatus: 400,
        errorCode: 'CREDENTIALS_INCOMPLETE',
        errorMessage: 'Sandbox GSP requires stored API Key and Client Secret.',
      };
    }

    // Auth step (safe to fail cleanly without mutating invoice state)
    const authRes = await safeUpstreamFetch(
      endpointSet.authUrl!,
      {
        method: 'POST',
        headers: {
          'x-api-key': credentials.apiKey,
          'x-api-secret': credentials.clientSecret,
          'x-api-version': '1.0',
        },
      },
      endpointSet.hosts,
      fetchImpl,
      timeoutMs
    );

    const accessToken = typeof authRes.data?.access_token === 'string' ? authRes.data.access_token : '';
    if (!authRes.ok || !accessToken) {
      return {
        status: 'failed',
        httpStatus: authRes.timedOut ? 504 : 401,
        errorCode: authRes.timedOut ? 'AUTH_TIMEOUT' : 'PROVIDER_AUTH_FAILED',
        errorMessage: sanitizeProviderError(authRes.data?.message, 'Sandbox GSP authentication failed.'),
      };
    }

    const genRes = await safeUpstreamFetch(
      endpointSet.ewbGenerateUrl,
      {
        method: 'POST',
        headers: {
          Authorization: accessToken,
          'x-api-key': credentials.apiKey,
          'x-api-version': '1.0',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bill),
      },
      endpointSet.hosts,
      fetchImpl,
      timeoutMs
    );

    if (genRes.timedOut) {
      return {
        status: 'outcome_unknown',
        httpStatus: 504,
        errorCode: 'UPSTREAM_TIMEOUT_UNCERTAIN',
        errorMessage:
          'Upstream GSP timed out after dispatch. Reconcile on the NIC/GSP portal before attempting regeneration.',
      };
    }

    const innerData = (genRes.data?.data && typeof genRes.data.data === 'object'
      ? genRes.data.data
      : genRes.data) as Record<string, unknown>;
    const ebn = String(innerData?.ewayBillNo || '').replace(/\D/g, '');

    if (!genRes.ok || !/^\d{12}$/.test(ebn)) {
      return {
        status: 'failed',
        httpStatus: genRes.status >= 400 ? genRes.status : 502,
        errorCode: 'PROVIDER_REJECTED',
        errorMessage: sanitizeProviderError(genRes.data?.message, 'Sandbox GSP rejected the E-Way Bill request.'),
      };
    }

    return {
      status: 'succeeded',
      httpStatus: 200,
      ewayBillNo: ebn,
      ewayBillDate: typeof innerData.ewayBillDate === 'string' ? innerData.ewayBillDate : undefined,
      validUpto: typeof innerData.validUpto === 'string' ? innerData.validUpto : undefined,
      providerRef: typeof genRes.data?.transaction_id === 'string' ? genRes.data.transaction_id : ebn,
    };
  }

  // 2. ClearTax E-Way Bill Adapter
  if (provider === 'cleartax') {
    const token = credentials.apiKey || credentials.clientSecret;
    if (!token) {
      return {
        status: 'failed',
        httpStatus: 400,
        errorCode: 'CREDENTIALS_INCOMPLETE',
        errorMessage: 'ClearTax GSP requires a stored Auth Token.',
      };
    }

    const res = await safeUpstreamFetch(
      endpointSet.ewbGenerateUrl,
      {
        method: 'PUT',
        headers: {
          'X-Cleartax-Auth-Token': token,
          gstin: String(bill.fromGstin || ''),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bill),
      },
      endpointSet.hosts,
      fetchImpl,
      timeoutMs
    );

    if (res.timedOut) {
      return {
        status: 'outcome_unknown',
        httpStatus: 504,
        errorCode: 'UPSTREAM_TIMEOUT_UNCERTAIN',
        errorMessage: 'ClearTax timed out after dispatch. Check portal/API status before retrying.',
      };
    }

    const ebn = String(res.data?.ewbNumber || res.data?.ewayBillNo || '').replace(/\D/g, '');
    if (!res.ok || !/^\d{12}$/.test(ebn)) {
      return {
        status: 'failed',
        httpStatus: res.status >= 400 ? res.status : 502,
        errorCode: 'PROVIDER_REJECTED',
        errorMessage: sanitizeProviderError(
          res.data?.error_message || res.data?.message,
          'ClearTax rejected the E-Way Bill request.'
        ),
      };
    }

    return {
      status: 'succeeded',
      httpStatus: 200,
      ewayBillNo: ebn,
      ewayBillDate: String(res.data?.ewbDate || res.data?.ewayBillDate || '') || undefined,
      validUpto: String(res.data?.validUpto || res.data?.ewbValidTill || '') || undefined,
      providerRef: ebn,
    };
  }

  // 3. Masters India E-Way Bill Adapter
  if (!credentials.apiKey || !credentials.clientId || !credentials.nicUsername || !credentials.nicPassword) {
    return {
      status: 'failed',
      httpStatus: 400,
      errorCode: 'CREDENTIALS_INCOMPLETE',
      errorMessage: 'Masters India GSP requires stored Access Token, Client ID, NIC Username, and NIC Password.',
    };
  }

  const res = await safeUpstreamFetch(
    endpointSet.ewbGenerateUrl,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${credentials.apiKey}`,
        client_id: credentials.clientId,
      },
      body: JSON.stringify({
        userGstin: bill.fromGstin,
        username: credentials.nicUsername,
        password: credentials.nicPassword,
        ...bill,
      }),
    },
    endpointSet.hosts,
    fetchImpl,
    timeoutMs
  );

  if (res.timedOut) {
    return {
      status: 'outcome_unknown',
      httpStatus: 504,
      errorCode: 'UPSTREAM_TIMEOUT_UNCERTAIN',
      errorMessage: 'Masters India timed out after dispatch. Reconcile before retrying.',
    };
  }

  const results = ((res.data?.results as Record<string, unknown> | undefined)?.message ||
    res.data) as Record<string, unknown>;
  const ebn = String(results?.ewayBillNo || '').replace(/\D/g, '');
  if (!res.ok || res.data?.error || !/^\d{12}$/.test(ebn)) {
    return {
      status: 'failed',
      httpStatus: res.status >= 400 ? res.status : 502,
      errorCode: 'PROVIDER_REJECTED',
      errorMessage: sanitizeProviderError(
        results?.error_desc || res.data?.message,
        'Masters India rejected the E-Way Bill request.'
      ),
    };
  }

  return {
    status: 'succeeded',
    httpStatus: 200,
    ewayBillNo: ebn,
    ewayBillDate: typeof results?.ewayBillDate === 'string' ? results.ewayBillDate : undefined,
    validUpto: typeof results?.validUpto === 'string' ? results.validUpto : undefined,
    providerRef: ebn,
  };
}

export interface EwayBillPartBAdapterInput {
  provider: SupportedGspProvider;
  environment: ProviderEnvironment;
  credentials: StoredCredentialPayload;
  ewayBillNo: string;
  vehicleNo?: string;
  transMode: '1' | '2' | '3' | '4';
  fromPlace: string;
  fromState: number;
  reasonCode: '1' | '2' | '3' | '4';
  reasonRem: string;
  transDocNo?: string;
  transDocDate?: string;
}

export interface EwayBillCancelAdapterInput {
  provider: SupportedGspProvider;
  environment: ProviderEnvironment;
  credentials: StoredCredentialPayload;
  ewayBillNo: string;
  cancelRsnCode: 1 | 2 | 3 | 4;
  cancelRmrk: string;
}

export interface EwbLifecycleAdapterOutcome {
  status: 'succeeded' | 'failed' | 'not_configured';
  httpStatus: number;
  validUpto?: string;
  cancelDate?: string;
  errorCode?: string;
  errorMessage?: string;
}

/**
 * Isolated E-Way Bill Part-B (Vehicle Update) provider adapter interface.
 * Official GSP endpoint paths & payloads vary across Sandbox/ClearTax/MastersIndia and must
 * be verified against the active provider contract before enabling `EWB_LIFECYCLE_LIVE_ENABLED`.
 */
export async function executeEwayBillPartBAdapter(
  input: EwayBillPartBAdapterInput,
  liveLifecycleEnabled = false
): Promise<EwbLifecycleAdapterOutcome> {
  if (!/^\d{12}$/.test(input.ewayBillNo)) {
    return {
      status: 'failed',
      httpStatus: 400,
      errorCode: 'INVALID_EBN',
      errorMessage: 'Valid 12-digit E-Way Bill Number is required for Part-B update.',
    };
  }
  if (!liveLifecycleEnabled) {
    return {
      status: 'not_configured',
      httpStatus: 501,
      errorCode: 'EWB_PART_B_ADAPTER_SPEC_REQUIRED',
      errorMessage: `Live Part-B update endpoint for ${input.provider} (${input.environment}) is disabled until provider contract onboarding is verified. Update Part-B directly on ewaybillgst.gov.in and reconcile here.`,
    };
  }
  return {
    status: 'not_configured',
    httpStatus: 501,
    errorCode: 'EWB_PART_B_PROVIDER_UNIMPLEMENTED',
    errorMessage: 'Provider-specific Part-B HTTP mapping is not registered for this GSP.',
  };
}

/**
 * Isolated E-Way Bill 24-Hour Cancellation provider adapter interface.
 */
export async function executeEwayBillCancelAdapter(
  input: EwayBillCancelAdapterInput,
  liveLifecycleEnabled = false
): Promise<EwbLifecycleAdapterOutcome> {
  if (!/^\d{12}$/.test(input.ewayBillNo)) {
    return {
      status: 'failed',
      httpStatus: 400,
      errorCode: 'INVALID_EBN',
      errorMessage: 'Valid 12-digit E-Way Bill Number is required for cancellation.',
    };
  }
  if (!liveLifecycleEnabled) {
    return {
      status: 'not_configured',
      httpStatus: 501,
      errorCode: 'EWB_CANCEL_ADAPTER_SPEC_REQUIRED',
      errorMessage: `Live EWB cancellation endpoint for ${input.provider} (${input.environment}) is disabled until provider contract onboarding is verified. Cancel within 24 hours on ewaybillgst.gov.in and reconcile here.`,
    };
  }
  return {
    status: 'not_configured',
    httpStatus: 501,
    errorCode: 'EWB_CANCEL_PROVIDER_UNIMPLEMENTED',
    errorMessage: 'Provider-specific EWB cancellation HTTP mapping is not registered for this GSP.',
  };
}
