// Shared Edge Function security utilities: strict CORS allowlist, HTTP/size guards,
// structured error responses, and secret redaction for logs.

export interface EnvReader {
  get(key: string): string | undefined;
}

export const SENSITIVE_KEY_PATTERN =
  /(api[_-]?key|client[_-]?secret|client[_-]?id|nic[_-]?pass(word)?|password|secret|authorization|auth[_-]?token|access[_-]?token|refresh[_-]?token|ciphertext|private[_-]?key|x-api-key|x-api-secret|x-cleartax-auth-token)/i;

const DEFAULT_DEV_ORIGINS = new Set([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost',
  'https://localhost',
  'capacitor://localhost',
]);

export function parseAllowedOrigins(env: EnvReader): Set<string> {
  const allowed = new Set<string>();
  const raw = env.get('ALLOWED_ORIGINS') || '';
  raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .forEach((origin) => allowed.add(origin));

  const appUrl = (env.get('APP_URL') || '').trim().replace(/\/+$/, '');
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    try {
      allowed.add(new URL(appUrl).origin);
    } catch {
      // ignore malformed APP_URL
    }
  }

  const allowLocalhost = env.get('ALLOW_LOCALHOST_CORS');
  const nodeEnv = (env.get('ENVIRONMENT') || env.get('NODE_ENV') || '').toLowerCase();
  if (allowLocalhost === 'true' || (allowLocalhost !== 'false' && nodeEnv !== 'production')) {
    DEFAULT_DEV_ORIGINS.forEach((o) => allowed.add(o));
  }

  return allowed;
}

export function evaluateCors(req: Request, env: EnvReader): {
  allowed: boolean;
  headers: Record<string, string>;
  origin: string | null;
} {
  const origin = req.headers.get('origin');
  const baseHeaders: Record<string, string> = {
    Vary: 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  };

  if (!origin) {
    // Non-browser / server-to-server request (still requires valid JWT on POST)
    return { allowed: true, headers: baseHeaders, origin: null };
  }

  const normalizedOrigin = origin.trim().replace(/\/+$/, '');
  const allowlist = parseAllowedOrigins(env);
  if (!allowlist.has(normalizedOrigin)) {
    return { allowed: false, headers: baseHeaders, origin: normalizedOrigin };
  }

  return {
    allowed: true,
    origin: normalizedOrigin,
    headers: {
      ...baseHeaders,
      'Access-Control-Allow-Origin': normalizedOrigin,
      'Access-Control-Allow-Headers':
        'authorization, x-client-info, apikey, content-type, x-idempotency-key, x-correlation-id',
      'Access-Control-Expose-Headers': 'x-correlation-id',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Max-Age': '3600',
    },
  };
}

export function jsonResponse(
  body: unknown,
  status = 200,
  corsHeaders: Record<string, string> = {},
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      ...extraHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

export function errorResponse(
  code: string,
  message: string,
  status: number,
  corsHeaders: Record<string, string> = {},
  details?: { operationId?: string; retryAfterSeconds?: number; validationErrors?: string[] }
): Response {
  const extraHeaders: Record<string, string> = {};
  if (details?.retryAfterSeconds && details.retryAfterSeconds > 0) {
    extraHeaders['Retry-After'] = String(details.retryAfterSeconds);
  }
  return jsonResponse(
    {
      ok: false,
      code,
      error: message,
      ...(details?.operationId ? { operationId: details.operationId } : {}),
      ...(details?.validationErrors && details.validationErrors.length > 0
        ? { validationErrors: details.validationErrors }
        : {}),
    },
    status,
    corsHeaders,
    extraHeaders
  );
}

export async function parseJsonBodyStrict<T = Record<string, unknown>>(
  req: Request,
  maxBytes = 262144
): Promise<{ ok: true; data: T } | { ok: false; status: number; code: string; message: string }> {
  const contentType = (req.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return {
      ok: false,
      status: 415,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'Content-Type must be application/json.',
    };
  }

  const declaredLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return {
      ok: false,
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: `Request body exceeds maximum allowed size (${maxBytes} bytes).`,
    };
  }

  const buf = await req.arrayBuffer();
  if (buf.byteLength > maxBytes) {
    return {
      ok: false,
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: `Request body exceeds maximum allowed size (${maxBytes} bytes).`,
    };
  }
  if (buf.byteLength === 0) {
    return {
      ok: false,
      status: 400,
      code: 'EMPTY_BODY',
      message: 'Request JSON body is required.',
    };
  }

  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_JSON_OBJECT',
        message: 'JSON payload must be an object.',
      };
    }
    return { ok: true, data: parsed as T };
  } catch {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_JSON',
      message: 'Malformed UTF-8 or JSON request body.',
    };
  }
}

export function redactSecrets(value: unknown, depth = 0): unknown {
  if (depth > 8) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value
      .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]')
      .replace(/(eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,})/g, '[REDACTED_JWT]');
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = v ? '[REDACTED]' : '';
      } else {
        out[k] = redactSecrets(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function sanitizeProviderError(rawMsg: unknown, fallback = 'Upstream GST provider request failed.'): string {
  const s = typeof rawMsg === 'string' ? rawMsg.trim() : '';
  if (!s) return fallback;
  const cleaned = String(redactSecrets(s))
    .replace(/\b(postgres|pg_|supabase|select\s+from|insert\s+into|stack:|at\s+\w+\s+\()/gi, '[redacted]')
    .slice(0, 240);
  return cleaned || fallback;
}
