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
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    addOperationBreadcrumb({
      category: 'ocr.extract',
      message: 'Skipped AI scan because device is offline',
      level: 'info',
      data: { documentKind: params.documentKind },
    });
    return {
      ok: false,
      items: [],
      code: 'OFFLINE',
      error:
        'You appear to be offline. Connect to the internet to scan photos with AI, or tap Add Row below to enter items manually.',
    };
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      items: [],
      code: 'CLOUD_NOT_CONFIGURED',
      error:
        'AI photo scanning is currently unavailable on this setup. Please tap Add Row below to enter items manually.',
    };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData?.session?.access_token) {
    return {
      ok: false,
      items: [],
      code: 'AUTH_REQUIRED',
      error: 'Please sign in to your account to scan photos, or tap Add Row below to enter items manually.',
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
      const isConnectivityError = /failed to send a request|failed to fetch|network/i.test(detailedMessage);
      if (isConnectivityError) {
        detailedCode = 'EDGE_UNREACHABLE';
      }
      const reported = reportOperationFailure({
        errorCode: 'OCR_EXTRACTION_FAILED',
        operation: 'ocr.gemini_extract',
        error: new Error(detailedMessage),
        correlationId,
        isExpectedValidation: isConnectivityError && typeof navigator !== 'undefined' && navigator.onLine === false,
        metadata: { upstreamCode: detailedCode, documentKind: params.documentKind },
      });
      return {
        ok: false,
        items: [],
        code: detailedCode,
        error: isConnectivityError
          ? 'Could not connect to the photo scanning service right now. Please check your internet connection and try again, or tap Add Row below to enter items manually.'
          : detailedCode === 'RATE_LIMITED'
          ? 'Too many scans in a short time. Please wait a minute and try again, or tap Add Row below.'
          : `Could not read items from this photo right now (Ref: ${reported.eventId}). Please try a clearer photo or tap Add Row below to enter items manually.`,
      };
    }

    const payload = data as { ok?: boolean; items?: OcrExtractedRow[]; error?: string; code?: string } | null;
    if (!payload?.ok) {
      const reported = reportOperationFailure({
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
        error: `Could not recognize items from this photo (Ref: ${reported.eventId}). Please try a clearer photo or tap Add Row below to enter items manually.`,
      };
    }

    return {
      ok: true,
      items: Array.isArray(payload.items) ? payload.items : [],
    };
  } catch (err: any) {
    const reported = reportOperationFailure({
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
      error: `Could not connect to the photo scanning service right now (Ref: ${reported.eventId}). Please check your internet connection and try again, or tap Add Row below to enter items manually.`,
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
