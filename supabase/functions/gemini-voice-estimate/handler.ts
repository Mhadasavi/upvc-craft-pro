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
import { normalizeExtractedOcrItems, type OcrExtractedItem } from '../gemini-ocr-extract/handler.ts';

export interface GeminiVoiceDeps {
  env: EnvReader;
  gateway?: BackendGateway;
  fetchImpl?: FetchLike;
  generateJsonText?: (params: {
    apiKey: string;
    prompt: string;
    audioBase64?: string;
    audioMimeType?: string;
  }) => Promise<string>;
}

const ALLOWED_ROLES: OrgRole[] = ['owner', 'admin', 'accountant', 'staff'];
const MAX_JSON_BODY_BYTES = 5 * 1024 * 1024;
const ALLOWED_AUDIO_MIMES = new Set(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav']);
const DEFAULT_MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-flash-lite-latest'];

function buildVoicePrompt(transcript: string, languageHint: string): string {
  return [
    'You are an expert Indian uPVC & Aluminium fenestration estimator.',
    `Language hint: ${languageHint || 'Hindi / English / Hinglish'}.`,
    'Parse the spoken estimate request into a JSON object with shape:',
    '{"items":[{"typology":"2-Track Sliding Window","width":48,"height":60,"unit":"in","qty":2,"rate":0,"locationTag":"Living Room","notes":""}]}',
    'Rules:',
    '- Supported units: "in", "in-soot", "soot", "mm", "cm", "ft". Default to "in" if not stated.',
    '- Translate Hindi numbers (ek=1, do=2, teen=3, chaar=4, paanch=5, chheh=6) and words (khidki=window, darwaza=door, jali=mesh, bath/bathroom=ventilator).',
    '- If width/height are given as "4 by 5 feet", output width=4, height=5, unit="ft".',
    '- Output valid JSON only, no markdown fences.',
    transcript ? `Spoken transcript: ${transcript}` : 'Transcribe and extract items from the attached audio recording.',
  ].join('\n');
}

export function createGeminiVoiceEstimateHandler(deps: GeminiVoiceDeps) {
  const { env, fetchImpl = fetch, generateJsonText } = deps;

  return withEdgeObservability('gemini-voice-estimate', env, async function handleRequest(req: Request): Promise<Response> {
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
    const transcript = typeof body.transcript === 'string' ? body.transcript.trim().slice(0, 2000) : '';
    const languageHint = typeof body.language === 'string' ? body.language.trim().slice(0, 40) : 'auto';
    const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const audioMimeType = typeof body.audioMimeType === 'string' ? body.audioMimeType.trim().toLowerCase() : 'audio/webm';

    if (!transcript && !audioBase64) {
      return errorResponse('EMPTY_INPUT', 'Provide a spoken transcript or audio recording.', 400, cors.headers);
    }
    if (audioBase64 && !ALLOWED_AUDIO_MIMES.has(audioMimeType)) {
      return errorResponse('UNSUPPORTED_AUDIO', 'Unsupported audio format.', 400, cors.headers);
    }

    let orgId = requestedOrgId;
    try {
      if (orgId) {
        const mem = await gateway.getMembership(orgId, user.id);
        if (!mem || !ALLOWED_ROLES.includes(mem.role)) {
          return errorResponse('FORBIDDEN_ORG', 'You do not belong to the specified organization.', 403, cors.headers);
        }
      } else {
        const defOrg = await gateway.getDefaultOrgForUser(user.id);
        if (!defOrg || !ALLOWED_ROLES.includes(defOrg.role)) {
          return errorResponse('FORBIDDEN_ORG', 'No active organization found for user.', 403, cors.headers);
        }
        orgId = defOrg.orgId;
      }
    } catch (err) {
      if (err instanceof BackendDatabaseError) {
        return errorResponse('BACKEND_DB_ERROR', sanitizeProviderError(err.message), 502, cors.headers);
      }
      return errorResponse('FORBIDDEN_ORG', 'Organization verification failed.', 403, cors.headers);
    }

    const apiKey = (env.get('GEMINI_API_KEY') || '').trim();
    if (!apiKey && !generateJsonText) {
      return errorResponse(
        'AI_NOT_CONFIGURED',
        'Voice AI service is not configured yet. Please use manual entry or offline transcript parsing.',
        501,
        cors.headers
      );
    }

    const prompt = buildVoicePrompt(transcript, languageHint);
    let rawJsonText = '';
    try {
      if (generateJsonText) {
        rawJsonText = await generateJsonText({
          apiKey,
          prompt,
          ...(audioBase64 ? { audioBase64, audioMimeType } : {}),
        });
      } else {
        const ai = new GoogleGenAI({ apiKey });
        const customModel = (env.get('GEMINI_MODEL') || '').trim();
        const models = customModel ? [customModel, ...DEFAULT_MODELS] : DEFAULT_MODELS;
        let lastErr: unknown;
        for (const model of models) {
          try {
            const parts: Array<Record<string, unknown>> = [{ text: prompt }];
            if (audioBase64) {
              parts.push({ inlineData: { mimeType: audioMimeType, data: audioBase64 } });
            }
            const resp = await ai.models.generateContent({
              model,
              contents: [{ role: 'user', parts }],
            });
            rawJsonText = resp.text || '';
            if (rawJsonText) break;
          } catch (mErr) {
            lastErr = mErr;
          }
        }
        if (!rawJsonText && lastErr) throw lastErr;
      }
    } catch (err) {
      return errorResponse(
        'AI_PROVIDER_ERROR',
        sanitizeProviderError(err instanceof Error ? err.message : String(err)),
        502,
        cors.headers
      );
    }

    let items: OcrExtractedItem[];
    try {
      items = normalizeExtractedOcrItems(rawJsonText);
    } catch {
      return errorResponse('AI_PARSE_ERROR', 'Could not parse structured items from voice input.', 502, cors.headers);
    }

    return jsonResponse({ ok: true, items, transcript, orgId }, 200, cors.headers);
  });
}
