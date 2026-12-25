import { redactSecrets, type EnvReader } from './security.ts';
import type { FetchLike } from './ssrfAndProviders.ts';

export interface EdgeLogRecord {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  operation: string;
  correlationId: string;
  method: string;
  status: number;
  durationMs: number;
  code?: string;
  errorMessage?: string;
}

const VALID_CORRELATION_RE = /^[A-Za-z0-9._-]{6,64}$/;

export function extractCorrelationId(req: Request): string {
  const incoming = (req.headers.get('x-correlation-id') || '').trim();
  if (incoming && VALID_CORRELATION_RE.test(incoming)) {
    return incoming;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `edge-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `edge-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function withCorrelationHeader(res: Response, correlationId: string): Response {
  const headers = new Headers(res.headers);
  headers.set('X-Correlation-ID', correlationId);
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export function parseSentryDsn(
  rawDsn: string | undefined
): { publicKey: string; envelopeUrl: string } | null {
  const trimmed = (rawDsn || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const publicKey = parsed.username;
    const projectId = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    if (!publicKey || !projectId || !parsed.host) return null;
    if (publicKey === 'your-public-key' || projectId === '0') return null;
    return {
      publicKey,
      envelopeUrl: `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/`,
    };
  } catch {
    return null;
  }
}

export function sanitizeEdgeErrorText(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : String(raw || 'Unexpected server error');
  return String(redactSecrets(msg))
    .replace(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/gi, '[REDACTED_GSTIN]')
    .replace(/(?<![0-9.])(?:\+91[\s-]?)?[6-9]\d{9}(?![0-9])/g, '[REDACTED_PHONE]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]')
    .slice(0, 300);
}

export function logEdgeOperation(record: EdgeLogRecord): void {
  const sanitized = redactSecrets(record) as EdgeLogRecord;
  if (sanitized.level === 'error') {
    console.error(JSON.stringify(sanitized));
  } else if (sanitized.level === 'warn') {
    console.warn(JSON.stringify(sanitized));
  } else {
    console.info(JSON.stringify(sanitized));
  }
}

export async function captureEdgeException(params: {
  operation: string;
  correlationId: string;
  error: unknown;
  status: number;
  env: EnvReader;
  fetchImpl?: FetchLike;
}): Promise<void> {
  const cleanMessage = sanitizeEdgeErrorText(params.error);
  const errorName = params.error instanceof Error ? params.error.name || 'Error' : 'EdgeError';

  logEdgeOperation({
    timestamp: new Date().toISOString(),
    level: 'error',
    operation: params.operation,
    correlationId: params.correlationId,
    method: 'POST',
    status: params.status,
    durationMs: 0,
    code: 'UNHANDLED_EDGE_EXCEPTION',
    errorMessage: cleanMessage,
  });

  const dsnInfo = parseSentryDsn(params.env.get('SENTRY_DSN'));
  if (!dsnInfo) return;

  const eventId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}000000000000`.slice(0, 32);
  const environment = (params.env.get('ENVIRONMENT') || 'production').trim() || 'production';
  const release = (params.env.get('APP_RELEASE') || 'upvc-craft-pro-edge@1.0.0').trim();

  const headerLine = JSON.stringify({
    event_id: eventId,
    sent_at: new Date().toISOString(),
  });
  const itemHeader = JSON.stringify({ type: 'event' });
  const eventPayload = JSON.stringify({
    event_id: eventId,
    level: 'error',
    platform: 'javascript',
    environment,
    release,
    server_name: 'supabase-edge',
    tags: {
      operation: params.operation,
      correlation_id: params.correlationId,
      http_status: String(params.status),
    },
    exception: {
      values: [
        {
          type: errorName,
          value: `[${params.operation}] ${cleanMessage}`,
        },
      ],
    },
    extra: {
      correlationId: params.correlationId,
      operation: params.operation,
    },
  });

  const envelopeBody = `${headerLine}\n${itemHeader}\n${eventPayload}`;
  const fetcher = params.fetchImpl || fetch;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    await fetcher(dsnInfo.envelopeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=upvc-edge/1.0, sentry_key=${dsnInfo.publicKey}`,
      },
      body: envelopeBody,
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
  } catch {
    // Non-blocking: telemetry transport errors must never break Edge API responses
  }
}

export function withEdgeObservability(
  operationName: string,
  env: EnvReader,
  innerHandler: (req: Request, correlationId: string) => Promise<Response>,
  fetchImpl?: FetchLike
): (req: Request) => Promise<Response> {
  return async function observedHandler(req: Request): Promise<Response> {
    const correlationId = extractCorrelationId(req);
    const startMs = Date.now();
    try {
      const response = await innerHandler(req, correlationId);
      const durationMs = Math.max(0, Date.now() - startMs);
      if (req.method !== 'OPTIONS') {
        const isUnexpectedServerError = response.status >= 500 && response.status !== 501;
        logEdgeOperation({
          timestamp: new Date().toISOString(),
          level: isUnexpectedServerError ? 'error' : response.status >= 400 ? 'warn' : 'info',
          operation: operationName,
          correlationId,
          method: req.method,
          status: response.status,
          durationMs,
        });
        if (isUnexpectedServerError) {
          void captureEdgeException({
            operation: operationName,
            correlationId,
            error: new Error(`Edge handler returned HTTP ${response.status}`),
            status: response.status,
            env,
            fetchImpl,
          });
        }
      }
      return withCorrelationHeader(response, correlationId);
    } catch (err) {
      const durationMs = Math.max(0, Date.now() - startMs);
      await captureEdgeException({
        operation: operationName,
        correlationId,
        error: err,
        status: 500,
        env,
        fetchImpl,
      });
      logEdgeOperation({
        timestamp: new Date().toISOString(),
        level: 'error',
        operation: operationName,
        correlationId,
        method: req.method,
        status: 500,
        durationMs,
        code: 'INTERNAL_SERVER_ERROR',
      });
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'INTERNAL_SERVER_ERROR',
          error: 'Unexpected server error.',
          correlationId,
        }),
        {
          status: 500,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
            'X-Correlation-ID': correlationId,
          },
        }
      );
    }
  };
}
