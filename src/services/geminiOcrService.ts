import { compressDataUrl, compressImageToDataUrl } from './mediaStorageService';
import { isSupabaseConfigured, supabase } from '../utils/supabaseClient';
import {
  addOperationBreadcrumb,
  createCorrelationId,
  reportOperationFailure,
} from '../lib/monitoring';

export type OcrDocumentKind = 'measurement_sheet' | 'rate_card';
export type OcrMeasurementUnit = 'in' | 'in-soot' | 'soot' | 'mm' | 'cm' | 'ft';

export interface OcrExtractedRow {
  typology: string;
  width: number;
  height: number;
  unit: OcrMeasurementUnit;
  qty: number;
  rate: number;
  locationTag?: string;
  notes?: string;
}

export interface OcrExtractResponse {
  ok: boolean;
  items: OcrExtractedRow[];
  error?: string;
  code?: string;
}

async function invokeGeminiOcrEdge(params: {
  compressedDataUrl: string;
  documentKind: OcrDocumentKind;
  orgId?: string;
}): Promise<OcrExtractResponse> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      items: [],
      code: 'CLOUD_NOT_CONFIGURED',
      error: 'Connect Supabase Cloud & configure GEMINI_API_KEY in Edge Function secrets to scan sheets with Gemini AI.',
    };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData?.session?.access_token) {
    return {
      ok: false,
      items: [],
      code: 'AUTH_REQUIRED',
      error: 'Please sign in with your Supabase Cloud account before scanning a sheet.',
    };
  }

  const correlationId = createCorrelationId();
  addOperationBreadcrumb({
    category: 'ocr.extract',
    message: `Invoking Gemini OCR (${params.documentKind})`,
    data: { correlationId, documentKind: params.documentKind },
  });

  try {
    const { data, error } = await supabase.functions.invoke('gemini-ocr-extract', {
      headers: {
        'x-correlation-id': correlationId,
      },
      body: {
        orgId: params.orgId || undefined,
        documentKind: params.documentKind,
        mimeType: 'image/jpeg',
        imageBase64: params.compressedDataUrl,
      },
    });

    if (error) {
      let detailedMessage = error.message || 'Could not reach Gemini OCR Edge Function.';
      let detailedCode = 'EDGE_INVOKE_ERROR';
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === 'function') {
        try {
          const errJson = (await ctx.json()) as { error?: string; code?: string };
          if (errJson?.error) detailedMessage = errJson.error;
          if (errJson?.code) detailedCode = errJson.code;
        } catch {
          // Ignore unparseable body
        }
      }
      if (/failed to send a request|failed to fetch/i.test(detailedMessage)) {
        detailedCode = 'EDGE_UNREACHABLE';
        detailedMessage =
          'Could not reach Supabase Edge Function `gemini-ocr-extract`. Deploy it (`npx supabase functions deploy gemini-ocr-extract`), set `GEMINI_API_KEY`, and check `ALLOWED_ORIGINS` (or click Add Row below to enter items manually).';
      }
      reportOperationFailure({
        errorCode: 'OCR_EXTRACTION_FAILED',
        operation: 'ocr.gemini_extract',
        error: new Error(detailedMessage),
        correlationId,
        metadata: { upstreamCode: detailedCode, documentKind: params.documentKind },
      });
      return {
        ok: false,
        items: [],
        code: detailedCode,
        error: detailedMessage,
      };
    }

    const payload = data as { ok?: boolean; items?: OcrExtractedRow[]; error?: string; code?: string } | null;
    if (!payload?.ok) {
      reportOperationFailure({
        errorCode: 'OCR_EXTRACTION_FAILED',
        operation: 'ocr.gemini_extract',
        error: new Error(payload?.error || 'OCR payload error'),
        correlationId,
        metadata: { upstreamCode: payload?.code || 'OCR_FAILED', documentKind: params.documentKind },
      });
      return {
        ok: false,
        items: [],
        code: payload?.code || 'OCR_FAILED',
        error: payload?.error || 'Gemini OCR did not return extracted items.',
      };
    }

    return {
      ok: true,
      items: Array.isArray(payload.items) ? payload.items : [],
    };
  } catch (err: any) {
    reportOperationFailure({
      errorCode: 'OCR_EXTRACTION_FAILED',
      operation: 'ocr.gemini_extract',
      error: err,
      correlationId,
      metadata: { documentKind: params.documentKind },
    });
    return {
      ok: false,
      items: [],
      code: 'NETWORK_ERROR',
      error:
        'Could not reach Supabase Edge Function `gemini-ocr-extract` (' +
        (err?.message || 'network error') +
        '). Ensure the Edge Function is deployed and `GEMINI_API_KEY` is set.',
    };
  }
}

export async function extractItemsFromPhotoViaEdge(params: {
  file: File;
  documentKind: OcrDocumentKind;
  orgId?: string;
}): Promise<OcrExtractResponse> {
  const compressedDataUrl = await compressImageToDataUrl(params.file, {
    maxDimension: 1400,
    mimeType: 'image/jpeg',
    quality: 0.8,
  });
  return invokeGeminiOcrEdge({
    compressedDataUrl,
    documentKind: params.documentKind,
    orgId: params.orgId,
  });
}

export async function extractItemsFromDataUrlViaEdge(params: {
  dataUrl: string;
  documentKind: OcrDocumentKind;
  orgId?: string;
}): Promise<OcrExtractResponse> {
  const compressedDataUrl = await compressDataUrl(params.dataUrl, {
    maxDimension: 1400,
    mimeType: 'image/jpeg',
    quality: 0.8,
  });
  return invokeGeminiOcrEdge({
    compressedDataUrl,
    documentKind: params.documentKind,
    orgId: params.orgId,
  });
}
