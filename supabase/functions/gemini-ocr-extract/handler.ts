import { GoogleGenAI } from '@google/genai';
import {
  errorResponse,
  evaluateCors,
  jsonResponse,
  parseJsonBodyStrict,
  sanitizeProviderError,
  type EnvReader,
} from '../_shared/security.ts';
import { withEdgeObservability } from '../_shared/telemetry.ts';
import type { FetchLike } from '../_shared/ssrfAndProviders.ts';
import {
  BackendDatabaseError,
  SupabaseAdminRestGateway,
  type BackendGateway,
  type OrgRole,
} from '../_shared/supabaseAdminClient.ts';

export type OcrDocumentKind = 'measurement_sheet' | 'rate_card';
export type OcrUnit = 'in' | 'in-soot' | 'soot' | 'mm' | 'cm' | 'ft';

export interface OcrExtractedItem {
  typology: string;
  width: number;
  height: number;
  unit: OcrUnit;
  qty: number;
  rate: number;
  locationTag?: string;
  notes?: string;
}

export interface GeminiOcrDeps {
  env: EnvReader;
  gateway?: BackendGateway;
  fetchImpl?: FetchLike;
  generateJsonText?: (params: {
    apiKey: string;
    model?: string;
    prompt: string;
    mimeType: string;
    imageBase64: string;
  }) => Promise<string>;
}

const ALLOWED_ROLES: OrgRole[] = ['owner', 'admin', 'accountant', 'staff'];
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_JSON_BODY_BYTES = 6 * 1024 * 1024; // 6 MB
const MAX_IMAGE_BASE64_CHARS = 5 * 1024 * 1024; // ~3.75 MB raw image

function normalizeUnit(raw: unknown): OcrUnit {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'mm' || s === 'millimeter' || s === 'millimeters') return 'mm';
  if (s === 'cm' || s === 'centimeter' || s === 'centimeters') return 'cm';
  if (s === 'ft' || s === 'feet' || s === 'foot') return 'ft';
  if (s === 'soot' || s === 'sut') return 'soot';
  if (s === 'in-soot' || s === 'in+soot' || s === 'inch+soot') return 'in-soot';
  return 'in';
}

export function normalizeExtractedOcrItems(rawText: string): OcrExtractedItem[] {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const startObj = cleaned.indexOf('{');
    const endObj = cleaned.lastIndexOf('}');
    const startArr = cleaned.indexOf('[');
    const endArr = cleaned.lastIndexOf(']');
    if (startObj >= 0 && endObj > startObj) {
      parsed = JSON.parse(cleaned.slice(startObj, endObj + 1));
    } else if (startArr >= 0 && endArr > startArr) {
      parsed = JSON.parse(cleaned.slice(startArr, endArr + 1));
    } else {
      throw new Error('OCR response did not contain valid JSON.');
    }
  }

  const rawList = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).items)
    ? ((parsed as Record<string, unknown>).items as unknown[])
    : [];

  const normalized: OcrExtractedItem[] = [];
  for (const row of rawList.slice(0, 50)) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const typology = String(r.typology || r.name || r.item || '').trim().slice(0, 120);
    if (!typology) continue;

    const width = Number.isFinite(Number(r.width)) && Number(r.width) >= 0 ? Number(r.width) : 0;
    const height = Number.isFinite(Number(r.height)) && Number(r.height) >= 0 ? Number(r.height) : 0;
    const qtyRaw = Math.round(Number(r.qty ?? r.quantity ?? 1));
    const qty = Number.isFinite(qtyRaw) && qtyRaw >= 1 ? Math.min(qtyRaw, 999) : 1;
    const rateRaw = Number(r.rate ?? r.price ?? r.baseRate ?? 0);
    const rate = Number.isFinite(rateRaw) && rateRaw >= 0 ? Math.round(rateRaw * 100) / 100 : 0;
    const locationTag = typeof r.locationTag === 'string' ? r.locationTag.trim().slice(0, 60) : undefined;
    const notes = typeof r.notes === 'string' ? r.notes.trim().slice(0, 160) : undefined;

    normalized.push({
      typology,
      width,
      height,
      unit: normalizeUnit(r.unit),
      qty,
      rate,
      ...(locationTag ? { locationTag } : {}),
      ...(notes ? { notes } : {}),
    });
  }
  return normalized;
}

function buildOcrPrompt(documentKind: OcrDocumentKind): string {
  if (documentKind === 'rate_card') {
    return (
      'You are an OCR data extractor for Indian uPVC & aluminium window/door printed rate cards. ' +
      'Extract every product row and return strict JSON ONLY matching schema: ' +
      '{"items":[{"typology":string,"width":number,"height":number,"unit":"in"|"mm"|"cm"|"ft"|"soot"|"in-soot","qty":number,"rate":number,"notes":string}]}. ' +
      'For rate cards without dimensions, set width=0, height=0, qty=1, unit="ft", and put the per sq.ft or per unit INR rate in "rate".'
    );
  }
  return (
    'You are an OCR data extractor for Indian uPVC & aluminium handwritten window/door site measurement sheets. ' +
    'Extract every window or door opening row and return strict JSON ONLY matching schema: ' +
    '{"items":[{"typology":string,"width":number,"height":number,"unit":"in"|"mm"|"cm"|"ft"|"soot"|"in-soot","qty":number,"rate":number,"locationTag":string,"notes":string}]}. ' +
    'Default unit to "in" if inches are implied (e.g. 48x60), "mm" for 4-digit millimeter measurements (e.g. 1200x1500), "ft" if feet. ' +
    'Set rate=0 if not written on the sheet.'
  );
}

const DEFAULT_GEMINI_OCR_MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-flash-lite-latest'];

async function defaultGenerateWithGemini(params: {
  apiKey: string;
  model?: string;
  prompt: string;
  mimeType: string;
  imageBase64: string;
}): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey });
  const candidates = params.model
    ? [params.model, ...DEFAULT_GEMINI_OCR_MODELS.filter((m) => m !== params.model)]
    : DEFAULT_GEMINI_OCR_MODELS;

  let lastErr: unknown;
  for (const modelName of candidates) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: [
          {
            role: 'user',
            parts: [
              { text: params.prompt },
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: params.imageBase64,
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      });
      return response.text || '{"items":[]}';
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/404|NOT_FOUND|is not found|not supported for generateContent/i.test(msg)) {
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('No supported Gemini OCR model responded.');
}

export function createGeminiOcrExtractHandler(deps: GeminiOcrDeps) {
  const { env, fetchImpl = fetch, generateJsonText = defaultGenerateWithGemini } = deps;

  return withEdgeObservability('gemini-ocr-extract', env, async function handleRequest(req: Request): Promise<Response> {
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

    const bodyRes = await parseJsonBodyStrict<Record<string, unknown>>(req, MAX_JSON_BODY_BYTES);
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

    const rl = await gateway.consumeRateLimit(`ocr:org:${orgId}`, 15, 60);
    if (!rl.allowed) {
      return errorResponse('RATE_LIMITED', 'AI OCR scan rate limit exceeded. Wait a minute before scanning again.', 429, cors.headers, {
        retryAfterSeconds: rl.retryAfterSeconds,
      });
    }

    const documentKind: OcrDocumentKind = body.documentKind === 'rate_card' ? 'rate_card' : 'measurement_sheet';
    let rawImage = String(body.imageBase64 || '').trim();
    let mimeType = String(body.mimeType || 'image/jpeg').trim().toLowerCase();

    const dataUriMatch = rawImage.match(/^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i);
    if (dataUriMatch) {
      mimeType = dataUriMatch[1].toLowerCase();
      rawImage = dataUriMatch[2].replace(/\s+/g, '');
    } else {
      rawImage = rawImage.replace(/\s+/g, '');
    }

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return errorResponse('INVALID_IMAGE_TYPE', 'Supported image formats are JPEG, PNG, or WEBP.', 400, cors.headers);
    }
    if (!rawImage || rawImage.length < 32 || rawImage.length > MAX_IMAGE_BASE64_CHARS || !/^[A-Za-z0-9+/=]+$/.test(rawImage)) {
      return errorResponse('INVALID_IMAGE_PAYLOAD', 'Valid base64 image payload (under 3.7MB) is required.', 400, cors.headers);
    }

    const geminiKey = (env.get('GEMINI_API_KEY') || '').trim();
    if (!geminiKey) {
      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        entityType: 'ocr_import',
        entityId: documentKind,
        entityLabel: documentKind,
        action: 'GEMINI_OCR_EXTRACT',
        outcome: 'blocked',
        details: 'GEMINI_API_KEY secret is not configured on the Edge Function.',
      });
      return errorResponse(
        'GEMINI_NOT_CONFIGURED',
        'GEMINI_API_KEY is not configured in Supabase Edge Function secrets.',
        501,
        cors.headers
      );
    }

    try {
      const preferredModel = (env.get('GEMINI_MODEL') || '').trim() || undefined;
      const jsonText = await generateJsonText({
        apiKey: geminiKey,
        model: preferredModel,
        prompt: buildOcrPrompt(documentKind),
        mimeType,
        imageBase64: rawImage,
      });

      const items = normalizeExtractedOcrItems(jsonText);

      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        entityType: 'ocr_import',
        entityId: documentKind,
        entityLabel: documentKind,
        action: 'GEMINI_OCR_EXTRACT',
        outcome: 'success',
        details: `Extracted ${items.length} structured ${documentKind} rows.`,
      });

      return jsonResponse({ ok: true, documentKind, items }, 200, cors.headers);
    } catch (err) {
      const msg = sanitizeProviderError(err instanceof Error ? err.message : String(err), 'Gemini OCR extraction failed.');
      await gateway.writeAuditLog({
        orgId,
        actorUserId: user.id,
        entityType: 'ocr_import',
        entityId: documentKind,
        entityLabel: documentKind,
        action: 'GEMINI_OCR_EXTRACT',
        outcome: 'failure',
        details: msg,
      });
      return errorResponse('OCR_EXTRACTION_FAILED', msg, 502, cors.headers);
    }
  }, fetchImpl);
}
