import { QuotationSitePhoto } from '../types';
import { isSupabaseConfigured, supabase } from '../utils/supabaseClient';

export const MAX_QUOTE_SITE_PHOTOS = 3;

export async function compressDataUrl(
  rawResult: string,
  options?: {
    maxDimension?: number;
    mimeType?: 'image/png' | 'image/jpeg';
    quality?: number;
  }
): Promise<string> {
  const maxDim = options?.maxDimension ?? 480;
  const mimeType = options?.mimeType ?? 'image/png';
  const quality = options?.quality ?? 0.9;

  if (typeof Image === 'undefined' || typeof document === 'undefined' || !rawResult) {
    return rawResult;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(rawResult);
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(rawResult);
      if (mimeType === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL(mimeType, quality));
    };
    img.src = rawResult;
  });
}

export async function compressImageToDataUrl(
  file: File,
  options?: {
    maxDimension?: number;
    mimeType?: 'image/png' | 'image/jpeg';
    quality?: number;
  }
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed reading image file.'));
    reader.onload = () => {
      const rawResult = String(reader.result || '');
      void compressDataUrl(rawResult, options).then(resolve);
    };
    reader.readAsDataURL(file);
  });
}

async function uploadDataUrlToBucket(params: {
  dataUrl: string;
  bucket: 'company-logos' | 'user-avatars' | 'quote-site-photos' | 'quote-signatures';
  objectPath: string;
  contentType: 'image/png' | 'image/jpeg';
}): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const resp = await fetch(params.dataUrl);
    const blob = await resp.blob();
    const { error } = await supabase.storage.from(params.bucket).upload(params.objectPath, blob, {
      contentType: params.contentType,
      upsert: true,
    });
    if (error) throw error;
    const { data } = supabase.storage.from(params.bucket).getPublicUrl(params.objectPath);
    return data?.publicUrl || null;
  } catch (err) {
    console.warn(`[Storage] Upload to ${params.bucket} fell back to inline data URL:`, err);
    return null;
  }
}

/**
 * Compresses and uploads a logo or avatar File to Supabase Storage (`company-logos` / `user-avatars`)
 * when Cloud Storage is configured, or falls back to a local resized Data URL offline.
 */
export async function uploadOrEncodeProfileMedia(params: {
  file: File;
  bucket: 'company-logos' | 'user-avatars';
  userId: string;
  maxDimension?: number;
}): Promise<{ url: string; storedInCloud: boolean }> {
  const dataUrl = await compressImageToDataUrl(params.file, {
    maxDimension: params.maxDimension ?? 480,
    mimeType: 'image/png',
    quality: 0.9,
  });

  if (!isSupabaseConfigured || !supabase || !params.userId || params.userId === 'demo-local') {
    return { url: dataUrl, storedInCloud: false };
  }

  const publicUrl = await uploadDataUrlToBucket({
    dataUrl,
    bucket: params.bucket,
    objectPath: `${params.userId}/${Date.now()}.png`,
    contentType: 'image/png',
  });
  if (publicUrl) {
    return { url: publicUrl, storedInCloud: true };
  }
  return { url: dataUrl, storedInCloud: false };
}

/**
 * Compresses a site-reference photo client-side (max 960px JPEG, 0.72 quality)
 * and uploads it to Supabase Storage (`quote-site-photos`) when authenticated,
 * returning an inline compressed Data URL fallback when offline or unauthenticated.
 */
export async function uploadOrEncodeQuotationSitePhoto(params: {
  file: File;
  quoteId: string;
  userId?: string | null;
  caption?: string;
}): Promise<{ photo: QuotationSitePhoto; storedInCloud: boolean }> {
  const dataUrl = await compressImageToDataUrl(params.file, {
    maxDimension: 960,
    mimeType: 'image/jpeg',
    quality: 0.72,
  });
  const id = `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const uploadedAt = new Date().toISOString();
  const cleanCaption = params.caption?.trim() || params.file.name.replace(/\.[^.]+$/, '') || 'Site Photo';

  let url = dataUrl;
  let storedInCloud = false;

  if (isSupabaseConfigured && supabase && params.userId && params.userId !== 'demo-local') {
    const folder = params.userId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const quoteSegment = (params.quoteId || 'quote').replace(/[^a-zA-Z0-9_-]/g, '_');
    const publicUrl = await uploadDataUrlToBucket({
      dataUrl,
      bucket: 'quote-site-photos',
      objectPath: `${folder}/${quoteSegment}/${id}.jpg`,
      contentType: 'image/jpeg',
    });
    if (publicUrl) {
      url = publicUrl;
      storedInCloud = true;
    }
  }

  return {
    photo: {
      id,
      url,
      caption: cleanCaption,
      uploadedAt,
    },
    storedInCloud,
  };
}

/**
 * Persists a customer PNG signature Data URL to Supabase Storage (`quote-signatures`)
 * when authenticated, falling back cleanly to the inline Data URL on public portal / offline mode.
 */
export async function uploadOrEncodeSignatureDataUrl(params: {
  dataUrl: string;
  quoteId: string;
  userId?: string | null;
}): Promise<{ url: string; storedInCloud: boolean }> {
  const clean = (params.dataUrl || '').trim();
  if (!clean.startsWith('data:image/')) {
    return { url: clean, storedInCloud: false };
  }

  if (isSupabaseConfigured && supabase && params.userId && params.userId !== 'demo-local') {
    const folder = params.userId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const quoteSegment = (params.quoteId || 'quote').replace(/[^a-zA-Z0-9_-]/g, '_');
    const publicUrl = await uploadDataUrlToBucket({
      dataUrl: clean,
      bucket: 'quote-signatures',
      objectPath: `${folder}/${quoteSegment}-${Date.now()}.png`,
      contentType: 'image/png',
    });
    if (publicUrl) {
      return { url: publicUrl, storedInCloud: true };
    }
  }

  return { url: clean, storedInCloud: false };
}
