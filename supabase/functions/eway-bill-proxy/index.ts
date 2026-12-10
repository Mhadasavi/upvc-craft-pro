// Supabase Edge Function: Configurable GSP E-Way Bill Proxy
// Supports Sandbox (api.sandbox.co.in), ClearTax, Masters India, and Custom GSP endpoints.
// Deploy with: npx supabase functions deploy eway-bill-proxy --no-verify-jwt
// Optional Supabase Secrets (override client credentials in production):
//   GSP_PROVIDER, GSP_API_KEY, GSP_API_SECRET, NIC_USERNAME, NIC_PASSWORD, CUSTOM_GSP_URL

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-api-key, x-supabase-client-platform',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const provider = String(body?.provider || Deno.env.get('GSP_PROVIDER') || 'sandbox').toLowerCase();
    const environment = String(body?.environment || 'sandbox').toLowerCase();
    const creds = body?.credentials || {};
    const bill = body?.bill;

    if (!bill || !bill.docNo || !bill.fromGstin) {
      return jsonResponse({ error: 'Invalid NIC E-Way Bill payload: missing docNo or fromGstin.' }, 400);
    }

    const apiKey = creds.apiKey || Deno.env.get('GSP_API_KEY') || '';
    const clientSecret = creds.clientSecret || Deno.env.get('GSP_API_SECRET') || '';
    const clientId = creds.clientId || Deno.env.get('GSP_CLIENT_ID') || '';
    const nicUser = creds.nicUsername || Deno.env.get('NIC_USERNAME') || '';
    const nicPass = creds.nicPassword || Deno.env.get('NIC_PASSWORD') || '';

    // 1. Sandbox India GSP (api.sandbox.co.in)
    if (provider === 'sandbox') {
      if (!apiKey || !clientSecret) {
        return jsonResponse(
          { error: 'Missing Sandbox GSP API Key / Secret. Add them in Settings or Supabase Secrets.' },
          400
        );
      }

      const authResp = await fetch('https://api.sandbox.co.in/authenticate', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'x-api-secret': clientSecret,
          'x-api-version': '1.0',
        },
      });
      const authJson = await authResp.json();
      const accessToken = authJson?.access_token;
      if (!authResp.ok || !accessToken) {
        return jsonResponse({ error: authJson?.message || 'Sandbox authentication failed.' }, 401);
      }

      const baseUrl =
        environment === 'production'
          ? 'https://api.sandbox.co.in/gst/compliance/e-way-bill/tax-payer/bills'
          : 'https://test-api.sandbox.co.in/gst/compliance/e-way-bill/tax-payer/bills';

      const ewbResp = await fetch(baseUrl, {
        method: 'POST',
        headers: {
          Authorization: accessToken,
          'x-api-key': apiKey,
          'x-api-version': '1.0',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bill),
      });
      const ewbData = await ewbResp.json();
      if (!ewbResp.ok) {
        return jsonResponse({ error: ewbData?.message || 'Sandbox E-Way Bill generation failed.', raw: ewbData }, ewbResp.status);
      }

      return jsonResponse({
        ewayBillNo: ewbData?.data?.ewayBillNo || ewbData?.ewayBillNo,
        ewayBillDate: ewbData?.data?.ewayBillDate || ewbData?.ewayBillDate,
        validUpto: ewbData?.data?.validUpto || ewbData?.validUpto,
        raw: ewbData,
      });
    }

    // 2. ClearTax E-Way Bill GSP
    if (provider === 'cleartax') {
      const authToken = apiKey || clientSecret;
      if (!authToken) {
        return jsonResponse({ error: 'Missing ClearTax Auth Token / API Key.' }, 400);
      }
      const url =
        environment === 'production'
          ? 'https://api.cleartax.in/v3/ewb/generate'
          : 'https://api-sandbox.clear.in/v3/ewb/generate';

      const resp = await fetch(url, {
        method: 'PUT',
        headers: {
          'X-Cleartax-Auth-Token': authToken,
          gstin: bill.fromGstin,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bill),
      });
      const data = await resp.json();
      if (!resp.ok) {
        return jsonResponse({ error: data?.error_message || data?.message || 'ClearTax EWB generation failed.', raw: data }, resp.status);
      }
      return jsonResponse({
        ewayBillNo: data?.ewbNumber || data?.ewayBillNo,
        ewayBillDate: data?.ewbDate || data?.ewayBillDate,
        validUpto: data?.validUpto || data?.ewbValidTill,
        raw: data,
      });
    }

    // 3. Masters India E-Way Bill GSP
    if (provider === 'mastersindia') {
      const url =
        environment === 'production'
          ? 'https://proapi.mastersindia.co/generateEwaybill'
          : 'https://sandbox-api.mastersindia.co/generateEwaybill';

      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
          ...(clientId ? { client_id: clientId } : {}),
        },
        body: JSON.stringify({
          userGstin: bill.fromGstin,
          username: nicUser,
          password: nicPass,
          ...bill,
        }),
      });
      const data = await resp.json();
      const results = data?.results?.message || data;
      if (!resp.ok || data?.error) {
        return jsonResponse({ error: results?.error_desc || data?.message || 'Masters India EWB failed.', raw: data }, resp.status || 400);
      }
      return jsonResponse({
        ewayBillNo: results?.ewayBillNo,
        ewayBillDate: results?.ewayBillDate,
        validUpto: results?.validUpto,
        raw: data,
      });
    }

    // 4. Custom REST Proxy URL configured via Secrets
    const customUrl = Deno.env.get('CUSTOM_GSP_URL');
    if (provider === 'custom' && customUrl) {
      const resp = await fetch(customUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { 'x-api-key': apiKey } : {}),
        },
        body: JSON.stringify({ bill, credentials: creds, environment }),
      });
      const data = await resp.json();
      return jsonResponse(data, resp.status);
    }

    return jsonResponse({ error: `Unsupported GSP provider "${provider}".` }, 400);
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Unexpected error in E-Way Bill proxy.' }, 500);
  }
});
