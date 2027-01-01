import type { MeasurementUnit } from '../types';
import { isSupabaseConfigured, supabase } from '../utils/supabaseClient';
import {
  canUseAiEstimate,
  getLocalAiUsageThisMonth,
  incrementLocalAiUsage,
} from '../utils/subscription';
import type { SubscriptionTier } from '../types';
import type { OcrExtractedRow } from './geminiOcrService';

const HINDI_NUMBER_WORDS: Record<string, number> = {
  ek: 1,
  one: 1,
  do: 2,
  two: 2,
  teen: 3,
  three: 3,
  char: 4,
  chaar: 4,
  four: 4,
  paanch: 5,
  panch: 5,
  five: 5,
  chhe: 6,
  chheh: 6,
  six: 6,
  saat: 7,
  seven: 7,
  aath: 8,
  eight: 8,
  nau: 9,
  nine: 9,
  das: 10,
  ten: 10,
};

/**
 * Deterministic offline fallback parser for Hindi / English / Hinglish voice transcripts.
 * Handles phrases like "do 2 track sliding 48 by 60 living room", "1 casement 36 x 48 inch",
 * "teen ventilator 2 x 2 feet", or comma-separated lines.
 */
export function parseVoiceTranscriptLocally(transcript: string): OcrExtractedRow[] {
  const cleaned = String(transcript || '').trim();
  if (!cleaned) return [];

  const clauses = cleaned
    .split(/[,;\n]|(?:\band\b|\baur\b)/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const rows: OcrExtractedRow[] = [];
  clauses.forEach((clause, idx) => {
    const low = clause.toLowerCase();

    // Parse dimensions like "48 by 60", "48x60", "48 × 60", "4 x 5 ft"
    const dimMatch = clause.match(/(\d+(?:\.\d+)?)\s*(?:x|×|\*|by|x\s|by\s)\s*(\d+(?:\.\d+)?)\s*(mm|cm|ft|feet|foot|in|inch|inches|soot|sut)?/i);
    if (!dimMatch) return;

    const width = Number(dimMatch[1]) || 0;
    const height = Number(dimMatch[2]) || 0;
    const unitRaw = (dimMatch[3] || '').toLowerCase();
    let unit: MeasurementUnit = 'in';
    if (unitRaw === 'mm') unit = 'mm';
    else if (unitRaw === 'cm') unit = 'cm';
    else if (unitRaw === 'ft' || unitRaw === 'feet' || unitRaw === 'foot') unit = 'ft';
    else if (unitRaw === 'soot' || unitRaw === 'sut') unit = 'soot';

    // Quantity detection (leading digit or Hindi number word)
    let qty = 1;
    const leadNum = clause.match(/^\s*(\d{1,3})\b(?!\s*(?:track|mm|cm|ft|inch|x|×|by))/i);
    if (leadNum) {
      qty = Math.max(1, Math.min(999, parseInt(leadNum[1], 10)));
    } else {
      const leadWord = low.match(/^\s*([a-z]+)\b/);
      if (leadWord && HINDI_NUMBER_WORDS[leadWord[1]]) {
        qty = HINDI_NUMBER_WORDS[leadWord[1]];
      }
    }

    // Typology detection
    let typology = '2-Track Sliding Window';
    if (/3\s*track|triple/.test(low)) typology = low.includes('door') || low.includes('darwaza') ? '3-Track Sliding Door' : '3-Track Sliding Window';
    else if (/4\s*track/.test(low)) typology = '4-Track Sliding Window';
    else if (/casement|openable|swing/.test(low)) typology = low.includes('door') || low.includes('darwaza') ? 'Casement / Openable Door' : 'Casement Openable';
    else if (/tilt/.test(low)) typology = 'Tilt-and-Turn Window';
    else if (/french/.test(low)) typology = 'French Double Door';
    else if (/bifold|bi-fold|folding/.test(low)) typology = 'Folding / Bi-fold Door';
    else if (/vent|louver|bath|exhaust/.test(low)) typology = 'UPVC Louvered Ventilator';
    else if (/fixed|partition/.test(low)) typology = 'Fixed Glazed Frame';
    else if (/door|darwaza|balcony\s*door/.test(low)) typology = '2-Track Sliding Door';

    // Location tag hint
    const locMatch = low.match(/(living room|master bedroom|bedroom|kitchen|bathroom|bath|balcony|hall|office|toilet)/i);
    const locationTag = locMatch
      ? locMatch[1].replace(/\b\w/g, (c) => c.toUpperCase())
      : `Opening ${idx + 1}`;

    rows.push({
      typology,
      width,
      height,
      unit,
      qty,
      rate: 0,
      locationTag,
    });
  });

  return rows;
}

export async function extractEstimateFromVoice(params: {
  transcript?: string;
  audioBase64?: string;
  audioMimeType?: string;
  language?: string;
  orgId?: string;
  subscriptionTier?: SubscriptionTier;
}): Promise<{
  items: OcrExtractedRow[];
  source: 'cloud_ai' | 'offline_parser';
  quotaRemaining: number;
  error?: string;
}> {
  const used = getLocalAiUsageThisMonth(params.orgId);
  const quota = canUseAiEstimate(params.subscriptionTier, used);
  if (!quota.allowed) {
    return {
      items: [],
      source: 'offline_parser',
      quotaRemaining: 0,
      error: `Monthly AI voice/scan quota reached (${quota.usedThisMonth}/${quota.limit}). Upgrade your plan for more.`,
    };
  }

  // Try cloud Edge Function first when configured & online
  if (isSupabaseConfigured && supabase && (typeof navigator === 'undefined' || navigator.onLine)) {
    try {
      const { data, error } = await supabase.functions.invoke('gemini-voice-estimate', {
        body: {
          transcript: params.transcript,
          audioBase64: params.audioBase64,
          audioMimeType: params.audioMimeType,
          language: params.language || 'auto',
          orgId: params.orgId,
        },
      });
      if (!error && data && data.ok && Array.isArray(data.items) && data.items.length > 0) {
        const nextUsed = incrementLocalAiUsage(params.orgId);
        return {
          items: data.items.map((it: any) => ({
            typology: String(it.typology || '2-Track Sliding Window'),
            width: Number(it.width) || 0,
            height: Number(it.height) || 0,
            unit: (it.unit || 'in') as MeasurementUnit,
            qty: Math.max(1, Number(it.qty) || 1),
            rate: Math.max(0, Number(it.rate) || 0),
            locationTag: it.locationTag || '',
            notes: it.notes || '',
          })),
          source: 'cloud_ai',
          quotaRemaining: Math.max(0, quota.limit - nextUsed),
        };
      }
    } catch {
      // Gracefully fall back to offline deterministic parser
    }
  }

  const localItems = parseVoiceTranscriptLocally(params.transcript || '');
  if (localItems.length > 0) {
    const nextUsed = incrementLocalAiUsage(params.orgId);
    return {
      items: localItems,
      source: 'offline_parser',
      quotaRemaining: Math.max(0, quota.limit - nextUsed),
    };
  }

  return {
    items: [],
    source: 'offline_parser',
    quotaRemaining: quota.remaining,
    error: 'Could not detect items from speech. Try saying e.g. "2 three-track windows 48 by 60 inches living room".',
  };
}
