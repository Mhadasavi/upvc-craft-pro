import { isSupabaseConfigured, supabase } from '../utils/supabaseClient';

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
  const maxDim = params.maxDimension ?? 480;
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed reading image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result || ''));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(String(reader.result || ''));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png', 0.9));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(params.file);
  });

  if (!isSupabaseConfigured || !supabase || !params.userId || params.userId === 'demo-local') {
    return { url: dataUrl, storedInCloud: false };
  }

  try {
    const resp = await fetch(dataUrl);
    const blob = await resp.blob();
    const path = `${params.userId}/${Date.now()}.png`;
    const { error } = await supabase.storage.from(params.bucket).upload(path, blob, {
      contentType: 'image/png',
      upsert: true,
    });
    if (error) throw error;
    const { data } = supabase.storage.from(params.bucket).getPublicUrl(path);
    if (data?.publicUrl) {
      return { url: data.publicUrl, storedInCloud: true };
    }
  } catch (err) {
    console.warn('[Storage] Falling back to inline image data URL:', err);
  }

  return { url: dataUrl, storedInCloud: false };
}
