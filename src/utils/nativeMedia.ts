import { Capacitor } from '@capacitor/core';

export type NativePhotoSource = 'camera' | 'photos';

async function getNativePhotoDataUrl(source: NativePhotoSource): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera');
    const photo = await Camera.getPhoto({
      quality: 85,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      // Explicitly pick Camera or Photos rather than the native Prompt sheet, whose
      // Android BottomSheetDialogFragment can trap Back/outside taps under EdgeToEdge.
      source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
    });
    return photo.dataUrl || null;
  } catch {
    return null;
  }
}

/**
 * Opens the native device camera via @capacitor/camera and returns a Data URL or null if cancelled.
 */
export async function takePhotoDataUrl(): Promise<string | null> {
  return getNativePhotoDataUrl('camera');
}

/**
 * Opens the native system photo gallery via @capacitor/camera and returns a Data URL or null if cancelled.
 */
export async function pickGalleryPhotoDataUrl(): Promise<string | null> {
  return getNativePhotoDataUrl('photos');
}

/**
 * Captures or selects a photo on native platforms without invoking Capacitor's un-cancellable Prompt sheet.
 */
export async function capturePhotoDataUrl(source: NativePhotoSource = 'photos'): Promise<string | null> {
  return getNativePhotoDataUrl(source);
}
