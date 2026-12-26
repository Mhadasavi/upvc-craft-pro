import { Capacitor } from '@capacitor/core';
import { buildDocumentBaseTitle } from './printDocument';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import {
  addOperationBreadcrumb,
  createCorrelationId,
  reportOperationFailure,
} from '../lib/monitoring';

export interface SharePdfWhatsAppParams {
  htmlContent: string;
  customerName?: string;
  docNumber: string;
  customerPhone?: string;
  encodedWhatsappMessage: string;
}

export interface SharePdfWhatsAppResult {
  status: 'shared' | 'downloaded_and_opened' | 'needs_gesture' | 'cancelled';
  filename: string;
  message: string;
  pdfFile?: File;
}

/**
 * Warm up lazy PDF dependencies so the user tap gesture doesn't expire
 * waiting for module downloads on mobile browsers.
 */
export function preloadPdfEngine(): void {
  void import('html2canvas');
  void import('jspdf');
}

function waitForImages(doc: Document): Promise<void> {
  const images = Array.from(doc.querySelectorAll('img'));
  if (images.length === 0) return Promise.resolve();
  return Promise.all(
    images.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 2500);
        })
    )
  ).then(() => undefined);
}

async function convertSvgsToDataImagesForCanvas(doc: Document): Promise<void> {
  const svgs = Array.from(doc.querySelectorAll('svg'));
  if (svgs.length === 0) return;

  const serializer = new XMLSerializer();
  await Promise.all(
    svgs.map(async (svg) => {
      try {
        const rect = svg.getBoundingClientRect();
        const attrW = parseFloat(svg.getAttribute('width') || '') || 155;
        const attrH = parseFloat(svg.getAttribute('height') || '') || 112;
        const targetW = Math.max(24, Math.round(rect.width > 10 ? rect.width : attrW));
        const targetH = Math.max(24, Math.round(rect.height > 10 ? rect.height : attrH));

        const cloned = svg.cloneNode(true) as SVGElement;
        cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        cloned.setAttribute('width', `${targetW}`);
        cloned.setAttribute('height', `${targetH}`);
        const svgXml = serializer.serializeToString(cloned);
        const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgXml)}`;

        const img = doc.createElement('img');
        img.width = targetW;
        img.height = targetH;
        img.style.width = `${targetW}px`;
        img.style.height = `${targetH}px`;
        img.style.display = 'block';
        img.style.maxWidth = '100%';
        img.style.objectFit = 'contain';

        // Rasterize SVG into a high-DPI PNG data URL so html2canvas never drops SVG layers on mobile
        const pngDataUrl = await new Promise<string>((resolve) => {
          const loader = new Image();
          loader.onload = () => {
            try {
              const scale = 2;
              const off = doc.createElement('canvas');
              off.width = targetW * scale;
              off.height = targetH * scale;
              const ctx = off.getContext('2d');
              if (ctx) {
                ctx.scale(scale, scale);
                ctx.drawImage(loader, 0, 0, targetW, targetH);
                resolve(off.toDataURL('image/png'));
                return;
              }
            } catch {}
            resolve(svgDataUrl);
          };
          loader.onerror = () => resolve(svgDataUrl);
          loader.src = svgDataUrl;
        });

        img.src = pngDataUrl;
        svg.parentNode?.replaceChild(img, svg);
      } catch {
        // Fallback: keep pixel attributes on SVG if serialization fails
        const rect = svg.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          svg.setAttribute('width', `${Math.round(rect.width)}`);
          svg.setAttribute('height', `${Math.round(rect.height)}`);
        }
      }
    })
  );
}

/**
 * Render self-contained printable HTML into a clean multi-page A4 PDF File.
 * Uses an isolated hidden iframe so Tailwind CSS v4 oklch() variables from the
 * parent app never interfere with html2canvas.
 */
export async function generatePdfFileFromHtml(
  htmlContent: string,
  customerName: string | undefined,
  docNumber: string
): Promise<File> {
  const correlationId = createCorrelationId();
  addOperationBreadcrumb({
    category: 'pdf.export',
    message: 'Started PDF generation from document HTML',
    data: { correlationId, htmlLength: htmlContent.length },
  });

  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
  ]);

  const baseTitle = buildDocumentBaseTitle(customerName, docNumber);
  const pdfFilename = `${baseTitle}.pdf`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = '794px';
  iframe.style.height = '1123px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  try {
    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!iframeDoc) {
      throw new Error('Could not initialize PDF render frame.');
    }

    const cleanHtml = htmlContent.replace(
      '</head>',
      '<style>.no-print{display:none!important;} body{margin:0;padding:20px 24px;background:#ffffff;width:794px;box-sizing:border-box;}</style></head>'
    );

    iframeDoc.open();
    iframeDoc.write(cleanHtml);
    iframeDoc.close();

    await waitForImages(iframeDoc);
    await new Promise((r) => setTimeout(r, 80));
    await convertSvgsToDataImagesForCanvas(iframeDoc);
    await waitForImages(iframeDoc);
    await new Promise((r) => setTimeout(r, 60));

    const targetHeight = Math.max(iframeDoc.body.scrollHeight, 100);
    const canvas = await html2canvas(iframeDoc.body, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      width: 794,
      height: targetHeight,
      windowWidth: 794,
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const imgWidthMm = pageWidthMm;
    const totalImgHeightMm = (canvas.height * imgWidthMm) / canvas.width;
    const imgData = canvas.toDataURL('image/jpeg', 0.94);

    let remainingHeightMm = totalImgHeightMm;
    let yOffsetMm = 0;

    pdf.addImage(imgData, 'JPEG', 0, yOffsetMm, imgWidthMm, totalImgHeightMm, undefined, 'FAST');
    remainingHeightMm -= pageHeightMm;

    while (remainingHeightMm > 1) {
      yOffsetMm -= pageHeightMm;
      pdf.addPage();
      pdf.addImage(imgData, 'JPEG', 0, yOffsetMm, imgWidthMm, totalImgHeightMm, undefined, 'FAST');
      remainingHeightMm -= pageHeightMm;
    }

    const blob = pdf.output('blob');
    return new File([blob], pdfFilename, { type: 'application/pdf' });
  } catch (err) {
    const reported = reportOperationFailure({
      errorCode: 'PDF_EXPORT_FAILED',
      operation: 'pdf.generate_from_html',
      error: err,
      correlationId,
      metadata: {
        htmlLength: htmlContent.length,
        isNative: Capacitor.isNativePlatform(),
      },
    });
    if (err instanceof Error) {
      (err as Error & { diagnosticEventId?: string }).diagnosticEventId = reported.eventId;
      throw err;
    }
    const wrapped = new Error(`PDF export failed (Ref: ${reported.eventId})`);
    (wrapped as Error & { diagnosticEventId?: string }).diagnosticEventId = reported.eventId;
    throw wrapped;
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}

export function downloadPdfFile(file: Blob, filename: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to encode PDF for native share.'));
    reader.readAsDataURL(blob);
  });
}

async function shareFileWithCapacitor(
  pdfFile: File,
  shareText?: string
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!Capacitor.isNativePlatform()) return 'unsupported';
  try {
    const [{ Directory, Filesystem }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    const base64Data = await blobToBase64(pdfFile);
    const cleanName = pdfFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const cachePath = `share/${Date.now()}-${cleanName}`;
    const written = await Filesystem.writeFile({
      path: cachePath,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({
      title: pdfFile.name.replace(/\.pdf$/i, ''),
      text: shareText,
      files: [written.uri],
      dialogTitle: 'Share PDF via WhatsApp or Apps',
    });
    return 'shared';
  } catch (err: any) {
    const msg = String(err?.message || '').toLowerCase();
    if (err?.name === 'AbortError' || msg.includes('cancel')) {
      return 'cancelled';
    }
    console.warn('[Capacitor Share] Native PDF share failed, falling back:', err);
    reportOperationFailure({
      errorCode: 'FILE_SHARE_FAILED',
      operation: 'pdf.capacitor_share',
      error: err,
      severity: 'warning',
      metadata: { platform: Capacitor.getPlatform() },
    });
    return 'unsupported';
  }
}

/**
 * Synchronously invokes native Capacitor share on Android/iOS or navigator.share({ files })
 * directly inside a user tap handler so mobile browsers never reject due to expired transient activation.
 */
export async function invokeNativePdfShare(pdfFile: File): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (Capacitor.isNativePlatform()) {
    const nativeRes = await shareFileWithCapacitor(pdfFile);
    if (nativeRes !== 'unsupported') return nativeRes;
  }

  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [pdfFile] });

  if (!canShareFiles) return 'unsupported';

  try {
    await navigator.share({
      files: [pdfFile],
      title: pdfFile.name.replace(/\.pdf$/i, ''),
    });
    return 'shared';
  } catch (err: any) {
    if (err?.name === 'AbortError') return 'cancelled';
    throw err;
  }
}

/**
 * Generates a real PDF File for the document and shares it via:
 * 1. Native Android/iOS Share Sheet (`@capacitor/share` + `@capacitor/filesystem` cache URI) when inside Capacitor.
 * 2. Web Share Sheet (`navigator.share({ files })`) on HTTPS mobile / supported browsers so WhatsApp receives the PDF attachment directly.
 * 3. If the browser's user-gesture timer expired during async PDF rendering (`NotAllowedError`), returns `needs_gesture` with `pdfFile` so the UI can show a 1-tap instant Share button.
 * 4. On HTTP LAN origins or desktop browsers without file-sharing support, downloads `{DocNo}_{Customer}.pdf` and opens WhatsApp chat (`wa.me`).
 */
export async function sharePdfDocumentViaWhatsApp(
  params: SharePdfWhatsAppParams
): Promise<SharePdfWhatsAppResult> {
  const { htmlContent, customerName, docNumber, customerPhone, encodedWhatsappMessage } = params;
  const pdfFile = await generatePdfFileFromHtml(htmlContent, customerName, docNumber);

  if (Capacitor.isNativePlatform()) {
    let decodedMsg: string | undefined;
    try {
      decodedMsg = encodedWhatsappMessage ? decodeURIComponent(encodedWhatsappMessage) : undefined;
    } catch {
      decodedMsg = undefined;
    }
    const nativeStatus = await shareFileWithCapacitor(pdfFile, decodedMsg);
    if (nativeStatus === 'shared') {
      return {
        status: 'shared',
        filename: pdfFile.name,
        pdfFile,
        message: `Shared ${pdfFile.name} via native share sheet.`,
      };
    }
    if (nativeStatus === 'cancelled') {
      return {
        status: 'cancelled',
        filename: pdfFile.name,
        message: 'Share cancelled.',
      };
    }
  }

  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [pdfFile] });

  if (canShareFiles) {
    try {
      await navigator.share({
        files: [pdfFile],
        title: pdfFile.name.replace(/\.pdf$/i, ''),
      });
      return {
        status: 'shared',
        filename: pdfFile.name,
        message: `Shared ${pdfFile.name} via share sheet.`,
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return {
          status: 'cancelled',
          filename: pdfFile.name,
          message: 'Share cancelled.',
        };
      }
      if (err?.name === 'NotAllowedError') {
        return {
          status: 'needs_gesture',
          filename: pdfFile.name,
          pdfFile,
          message: `PDF "${pdfFile.name}" is ready — tap "Send PDF Now" below to attach it in WhatsApp.`,
        };
      }
    }
  }

  downloadPdfFile(pdfFile, pdfFile.name);

  const rawPhoneDigits = (customerPhone || '').replace(/[^0-9]/g, '');
  const cleanPhone = rawPhoneDigits.length === 10 ? `91${rawPhoneDigits}` : rawPhoneDigits;
  const waUrl =
    cleanPhone.length >= 10
      ? `https://wa.me/${cleanPhone}?text=${encodedWhatsappMessage}`
      : `https://wa.me/?text=${encodedWhatsappMessage}`;
  window.open(waUrl, '_blank');

  const isInsecureOrigin = typeof window !== 'undefined' && !window.isSecureContext;
  return {
    status: 'downloaded_and_opened',
    filename: pdfFile.name,
    pdfFile,
    message: isInsecureOrigin
      ? `PDF "${pdfFile.name}" downloaded. Direct file sharing on mobile requires HTTPS (open via https:// or attach the downloaded PDF in WhatsApp).`
      : `PDF "${pdfFile.name}" downloaded — attach or drag it into the opened WhatsApp chat.`,
  };
}

export async function dispatchWhatsAppCloudApi(params: {
  orgId?: string;
  recipientPhone: string;
  docType: 'quotation' | 'invoice';
  docId: string;
  docNumber: string;
  message: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string; code?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, code: 'OFFLINE', error: 'Please sign in while online to send automated WhatsApp updates.' };
  }
  const correlationId = createCorrelationId();
  try {
    addOperationBreadcrumb({
      category: 'whatsapp.dispatch',
      message: `Dispatching WhatsApp Cloud message (${params.docType})`,
      data: { correlationId, docType: params.docType },
    });
    const { data, error } = await supabase.functions.invoke('whatsapp-dispatch', {
      headers: {
        'x-correlation-id': correlationId,
      },
      body: {
        orgId: params.orgId,
        recipientPhone: params.recipientPhone,
        docType: params.docType,
        docId: params.docId,
        docNumber: params.docNumber,
        message: params.message,
      },
    });
    if (error) {
      let msg = error.message || 'WhatsApp dispatch failed.';
      let code = 'DISPATCH_ERROR';
      try {
        const ctxBody = (error as any)?.context ? await (error as any).context.json() : null;
        if (ctxBody?.message) msg = ctxBody.message;
        if (ctxBody?.code) code = ctxBody.code;
      } catch {}
      const reported = reportOperationFailure({
        errorCode: 'API_REQUEST_FAILED',
        operation: 'whatsapp.dispatch',
        error: new Error(msg),
        correlationId,
        metadata: { upstreamCode: code, docType: params.docType },
      });
      const friendlyError = /failed to send a request|functionsfetcherror|failed to fetch/i.test(msg)
        ? `Could not connect to automated WhatsApp service (Ref: ${reported.eventId}). Check your internet or use Share PDF directly.`
        : `Could not send WhatsApp update right now (Ref: ${reported.eventId}). Please try Share PDF directly.`;
      return { ok: false, code, error: friendlyError };
    }
    if (data?.ok) {
      return { ok: true, messageId: data.messageId };
    }
    return { ok: false, code: data?.code || 'DISPATCH_FAILED', error: 'WhatsApp service did not confirm delivery. Please try Share PDF directly.' };
  } catch (err: any) {
    const reported = reportOperationFailure({
      errorCode: 'API_REQUEST_FAILED',
      operation: 'whatsapp.dispatch',
      error: err,
      correlationId,
      metadata: { docType: params.docType },
    });
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: `Could not connect to automated WhatsApp service (Ref: ${reported.eventId}). Check your internet connection or use Share PDF directly.`,
    };
  }
}
