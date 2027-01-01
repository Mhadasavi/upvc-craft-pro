import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  BusinessProfile,
  CreditDebitNote,
  Customer,
  CustomerReceipt,
  DimensionDisplayMode,
  ExtraCharge,
  FabricationJobCard,
  Invoice,
  InvoicePrintTemplate,
  PrintOptions,
  Quotation,
  QuotationItem,
  QuotationPrintTemplate,
  WorkshopCutItem,
} from '../types';
import {
  computeGstTotals,
  computeMultiRateInvoiceSummary,
  explainSupplyTaxTreatment,
  formatINR,
  formatItemPanelConfigBadge,
  formatRoundOff,
  getItemDimensionDisplays,
  numberToIndianCurrencyWords,
  resolveEInvoiceConfig,
  roundCurrency,
} from './calculations';
import { generateElevationSvgString } from './elevationSvg';
import { parseGstinStructure, resolvePlaceOfSupply } from './gstLookup';
import { generateQrSvgString } from './qrSvg';
import { FREE_TIER_PDF_FOOTER_NOTE } from './subscription';

function renderFreeTierPdfFooterHtml(options?: PrintOptions): string {
  if (options?.subscriptionTier !== 'free') return '';
  return `<div style="margin-top: 12px; padding-top: 6px; border-top: 1px dashed #cbd5e1; text-align: center; font-size: 9px; color: #64748b;">${FREE_TIER_PDF_FOOTER_NOTE}</div>`;
}

function renderPackageComparisonHtml(options?: PrintOptions): string {
  const tiers = options?.packageTiers || [];
  if (tiers.length === 0) return '';
  const esc = (s: unknown) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const cols = tiers
    .map((t) => {
      const isSelected = options?.selectedPackageTierId === t.id;
      return `<td style="padding:10px;border:1.5px solid ${isSelected ? '#1d4ed8' : '#cbd5e1'};background:${isSelected ? '#eff6ff' : '#f8fafc'};vertical-align:top;width:${Math.floor(100 / tiers.length)}%;">
        <div style="font-size:11px;font-weight:800;color:${isSelected ? '#1d4ed8' : '#0f172a'};">${esc(t.label)}${isSelected ? ' ★' : ''}</div>
        <div style="font-size:9.5px;color:#475569;margin-top:3px;min-height:24px;">${esc(t.description || '')}</div>
        <div style="margin-top:6px;font-size:9.5px;color:#334155;">Subtotal: <strong style="font-family:monospace;">${formatINR(t.subtotal ?? 0)}</strong><br/>GST: <strong style="font-family:monospace;">${formatINR(t.gstAmount ?? 0)}</strong></div>
        <div style="margin-top:4px;font-size:13px;font-weight:800;font-family:monospace;color:#047857;">${formatINR(t.grandTotal ?? 0)}</div>
      </td>`;
    })
    .join('');
  return `<div style="margin-top:14px;page-break-inside:avoid;">
    <div style="font-size:10.5px;font-weight:800;text-transform:uppercase;color:#1e293b;margin-bottom:5px;">Package Comparison Summary (${tiers.length} Options)</div>
    <table style="width:100%;border-collapse:separate;border-spacing:6px 0;margin:0 -6px;"><tr>${cols}</tr></table>
  </div>`;
}

function formatShopFullAddress(profile: BusinessProfile): string {
  const cityState = [profile.city, profile.state]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(', ');
  const cityStatePin = cityState
    ? profile.pinCode?.trim()
      ? `${cityState} - ${profile.pinCode.trim()}`
      : cityState
    : (profile.pinCode || '').trim();
  return [profile.address?.trim(), cityStatePin].filter(Boolean).join(', ');
}

function formatCustomerCityState(customer: Customer): string {
  const city = (customer.shippingCity || customer.city || '').trim();
  const state = (
    customer.shippingState ||
    (customer.gstin ? parseGstinStructure(customer.gstin)?.stateName : '') ||
    ''
  ).trim();
  return [city, state].filter(Boolean).join(', ');
}

function formatCustomerSiteSingleLine(customer: Customer): string {
  const addr = (customer.shippingAddress || customer.address || '').trim();
  const cityState = formatCustomerCityState(customer);
  return [addr, cityState].filter(Boolean).join(', ');
}

/**
 * Universal print handler that works in:
 * 1. Standard browser windows
 * 2. Sandboxed iframes (with graceful fallback to direct printable file download)
 * 3. Mobile browsers
 */
export function executePrint(printableElementId?: string): boolean {
  try {
    if (printableElementId) {
      const el = document.getElementById(printableElementId);
      if (el) {
        el.classList.add('printable-active');
      }
    }
    window.print();
    return true;
  } catch (err) {
    console.warn('Direct window.print() failed or was blocked by iframe environment', err);
    return false;
  }
}

/**
 * Build a clean OS-safe document title / filename in `DocNumber_Customer Name` format.
 */
export function buildDocumentBaseTitle(customerName: string | undefined, docNumber: string): string {
  const cleanCustomer = (customerName || '')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanDoc = (docNumber || 'document')
    .replace(/[\\/:*?"<>|]/g, '-')
    .trim();
  return cleanCustomer ? `${cleanDoc}_${cleanCustomer}` : cleanDoc;
}

export function buildDocumentFilename(
  customerName: string | undefined,
  docNumber: string,
  ext: string = 'html'
): string {
  const base = buildDocumentBaseTitle(customerName, docNumber);
  const cleanExt = ext.replace(/^\./, '');
  return `${base}.${cleanExt}`;
}

/**
 * Download a standalone, self-contained printable HTML document
 * that can be opened in any browser and printed or saved as PDF cleanly.
 * Robust against argument order swapping.
 */
export function downloadPrintableHtml(param1: string, param2: string): void {
  try {
    let filename = param1;
    let htmlContent = param2;

    // Detect if param1 is HTML content and param2 is filename
    if (
      param1.includes('<html') ||
      param1.includes('<!DOCTYPE') ||
      param1.includes('<div') ||
      param1.includes('<table') ||
      param1.length > 250
    ) {
      htmlContent = param1;
      filename = param2;
    }

    const safeFilename =
      filename && filename.trim().length > 0
        ? filename.endsWith('.html')
          ? filename
          : `${filename}.html`
        : 'quotation-document.html';

    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', safeFilename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    console.error('Failed to download printable HTML file', err);
  }
}

/**
 * Robust, bulletproof print dispatcher:
 * - Directly mounts into #applet-print-container and calls window.print() synchronously
 * - When printing is active, @media print hides the main app and renders only #applet-print-container
 * - If browser sandbox blocks window.print() (common in iframe environments without allow-modals),
 *   automatically downloads the clean, self-contained printable HTML file as a 100% reliable fallback!
 */
export function printDocument(
  htmlContent: string,
  filename: string = 'document.html'
): { success: boolean; fallbackDownloaded: boolean; message: string } {
  const safeFilename = filename.endsWith('.html') ? filename : `${filename}.html`;
  const docTitle = safeFilename.replace(/\.html$/i, '').trim() || document.title;
  const previousTitle = document.title;

  const enhancedHtml = htmlContent.includes('print-color-adjust')
    ? htmlContent
    : htmlContent.replace(
        '</head>',
        '<style>@media print{*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;color-adjust:exact!important;}}</style></head>'
      );

  if (typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform()) {
    try {
      const nativePrint = registerPlugin<{
        printHtml(options: { html: string; jobName: string }): Promise<{ printed: boolean }>;
      }>('NativePrint');
      void nativePrint.printHtml({ html: enhancedHtml, jobName: docTitle }).catch(() => {
        downloadPrintableHtml(safeFilename, htmlContent);
      });
      return {
        success: true,
        fallbackDownloaded: false,
        message: 'Opening Android print dialog...',
      };
    } catch {
      downloadPrintableHtml(safeFilename, htmlContent);
      return {
        success: true,
        fallbackDownloaded: true,
        message: 'Document prepared for download.',
      };
    }
  }

  try {
    let printContainer = document.getElementById('applet-print-container');
    if (!printContainer) {
      printContainer = document.createElement('div');
      printContainer.id = 'applet-print-container';
      document.body.appendChild(printContainer);
    }

    // Populate printable content into the container and set document title for "Save as PDF" filename
    printContainer.innerHTML = enhancedHtml;
    document.title = docTitle;
    document.body.classList.add('is-printing-active');

    let cleanedUp = false;
    const startedAt = Date.now();
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      document.body.classList.remove('is-printing-active');
      document.title = previousTitle;
      if (printContainer) {
        printContainer.innerHTML = '';
      }
      window.removeEventListener('afterprint', cleanup);
      document.removeEventListener('visibilitychange', onVisibilityReturn);
    };

    const onVisibilityReturn = () => {
      if (document.visibilityState === 'visible' && Date.now() - startedAt > 800) {
        setTimeout(cleanup, 400);
      }
    };

    window.addEventListener('afterprint', cleanup, { once: true });
    document.addEventListener('visibilitychange', onVisibilityReturn);

    // Synchronously open native print dialog in direct user event context
    window.print();

    // Long safety cleanup only (never wipe at 1500ms while mobile OS print/PDF preview is still rendering)
    setTimeout(cleanup, 60000);

    return {
      success: true,
      fallbackDownloaded: false,
      message: 'Print dialog opened.',
    };
  } catch (err: any) {
    console.warn('window.print() was blocked by browser sandbox/policy:', err);
    // Cleanup active print state if set
    document.body.classList.remove('is-printing-active');
    document.title = previousTitle;
    const printContainer = document.getElementById('applet-print-container');
    if (printContainer) {
      printContainer.innerHTML = '';
    }

    // Sandboxed iframes block window.print() with DOMException. Download the file as 100% reliable fallback!
    downloadPrintableHtml(safeFilename, htmlContent);
    return {
      success: true,
      fallbackDownloaded: true,
      message: 'Browser blocked popup print. Document was automatically downloaded for 1-click printing.',
    };
  }
}

/**
 * Print through a hidden iframe to bypass modal CSS (backward compatible wrapper)
 */
export function printViaHiddenIframe(htmlContent: string, filename?: string): boolean {
  const result = printDocument(htmlContent, filename || 'UPVC-Document.html');
  return result.success;
}

/**
 * Generates an official, beautiful standalone A4 printable HTML document for an Invoice
 */
export function generateInvoicePrintHtml(
  invoice: Invoice,
  profile: BusinessProfile,
  template: InvoicePrintTemplate = 'standard',
  options?: PrintOptions
): string {
  const shopStateCode = (profile.gstin || '').trim().slice(0, 2);
  const custGstinCode = (invoice.customer.gstin || '').trim().slice(0, 2);
  const shopStateName = (
    profile.state ||
    (profile.gstin ? parseGstinStructure(profile.gstin)?.stateName : '') ||
    ''
  ).trim().toLowerCase();
  const custStateName = (
    (custGstinCode ? parseGstinStructure(invoice.customer.gstin || '')?.stateName : '') ||
    invoice.customer.shippingState ||
    ''
  ).trim().toLowerCase();
  const isIntraState =
    shopStateCode && custGstinCode
      ? custGstinCode === shopStateCode
      : !shopStateName || !custStateName || shopStateName === custStateName;
  const itemsSubtotal = invoice.items.reduce((acc, i) => acc + i.itemTotal, 0);
  const extraCharges = invoice.extraCharges || [];
  const extraChargesTotal = extraCharges.reduce((acc, c) => acc + (Number(c.amount) || 0), 0);
  const gstRate = options?.gstRate ?? 18;
  const hsnCode = (options?.hsnCode || '39252000').trim();
  const uniqueHsns = Array.from(
    new Set(invoice.items.map((i) => (i.hsnCode || hsnCode).trim()).filter(Boolean))
  );
  const activeScheme =
    invoice.taxSnapshot?.taxpayerScheme || profile.taxpayerScheme || 'regular';
  const resolvedPosForTreat = (
    invoice.placeOfSupply ||
    resolvePlaceOfSupply(invoice.customer.shippingState || profile.state, invoice.customer.gstin || profile.gstin) ||
    ''
  ).trim();
  const supplyTreat = explainSupplyTaxTreatment({
    sellerGstin: profile.gstin,
    sellerState: profile.state,
    customerGstin: invoice.customer.gstin,
    shipToGstin: invoice.shipToGstin || invoice.customer.shippingGstin,
    customerState: invoice.customer.shippingState || invoice.customer.state,
    placeOfSupply: resolvedPosForTreat,
    customerType: invoice.customer.customerType,
    taxpayerScheme: activeScheme,
  });
  const taxSnap =
    invoice.taxSnapshot ||
    computeMultiRateInvoiceSummary({
      items: invoice.items,
      extraCharges,
      billDiscountType: invoice.discountType,
      billDiscountValue: invoice.discountValue,
      taxpayerScheme: activeScheme,
      defaultGstRate: gstRate,
      isIntraState: supplyTreat.isIntraState,
      supplyReason: supplyTreat.supplyReason,
      manualRoundOff: invoice.roundOff,
      profile,
      placeOfSupply: resolvedPosForTreat,
    });
  const subtotal = taxSnap.taxableSubtotal;
  const gst = taxSnap.totalGst;
  const roundOff = invoice.roundOff ?? taxSnap.roundOff;
  const grandTotal = invoice.totalAmount > 0 ? invoice.totalAmount : taxSnap.grandTotal;
  const netBalanceDue = Math.max(0, roundCurrency(grandTotal - invoice.advanceReceived));
  const totalDiscountPrint = roundCurrency(taxSnap.itemDiscountTotal + taxSnap.billDiscountAmount);
  const docBadgeTitle =
    invoice.status === 'draft'
      ? 'DRAFT PROFORMA (NOT A TAX INVOICE)'
      : invoice.status === 'cancelled'
      ? 'CANCELLED INVOICE'
      : taxSnap.documentType === 'bill_of_supply'
      ? 'BILL OF SUPPLY'
      : taxSnap.documentType === 'commercial_bill'
      ? 'COMMERCIAL INVOICE (NON-GST)'
      : 'ORIGINAL TAX INVOICE';
  const taxBreakupRowsHtml =
    invoice.isSezWithoutTax
      ? `<tr><td style="padding:4px 0;color:#6d28d9;font-weight:700;" colspan="2">SUPPLY TO SEZ / EXPORT UNDER BOND / LUT${invoice.lutNumber ? ` (${invoice.lutNumber})` : ''} WITHOUT PAYMENT OF IGST (0%)</td></tr>`
      : taxSnap.documentType !== 'tax_invoice'
      ? `<tr><td style="padding:4px 0;color:#b45309;font-weight:600;" colspan="2">${
          taxSnap.documentType === 'bill_of_supply'
            ? 'Composition / Exempt Supply — GST Not Collected'
            : 'Non-GST Commercial Supply'
        }</td></tr>`
      : taxSnap.rateBreakup
          .map((rb) =>
            supplyTreat.isIntraState
              ? `<tr><td style="padding:3px 0;">CGST (${(rb.gstRate / 2).toFixed(1)}%) + SGST (${(rb.gstRate / 2).toFixed(1)}%) on ${formatINR(rb.taxableValue)}:</td><td class="text-right font-mono">${formatINR(rb.cgstAmount + rb.sgstAmount)}</td></tr>`
              : `<tr><td style="padding:3px 0;">IGST (${rb.gstRate.toFixed(1)}%) on ${formatINR(rb.taxableValue)}:</td><td class="text-right font-mono">${formatINR(rb.igstAmount)}</td></tr>`
          )
          .join('');

  const showBank = options?.showBankDetails !== false;
  const showPayments = options?.showPaymentHistory !== false && invoice.payments.length > 0;
  const dimMode: DimensionDisplayMode = options?.dimensionUnit || 'in-mm';
  const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const safeVehicleNo = escapeHtml((invoice.vehicleNumber || '').trim());
  const safeEwayBill = escapeHtml((invoice.eWayBillNumber || '').trim());
  const resolvedPos = (
    invoice.placeOfSupply ||
    resolvePlaceOfSupply(invoice.customer.shippingState || profile.state, invoice.customer.gstin || profile.gstin) ||
    ''
  ).trim();
  const safePlaceOfSupply = escapeHtml(resolvedPos);
  const reverseChargeLabel = invoice.reverseCharge ? 'Yes' : 'No';
  const hsnSummaryLabel =
    uniqueHsns.length > 1
      ? `Mixed (${uniqueHsns.map(escapeHtml).join(', ')})`
      : escapeHtml(uniqueHsns[0] || hsnCode);
  const amountInWords = numberToIndianCurrencyWords(grandTotal);
  const safeDeclaration = escapeHtml(
    (
      options?.declaration ||
      'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.'
    ).trim()
  );

  // Statutory E-Invoice (IRN / Ack / Signed QR) block + optional B2C UPI Scan & Pay QR
  const eInvCfg = resolveEInvoiceConfig(profile);
  const hasIrnMetadata = Boolean(
    taxSnap.documentType === 'tax_invoice' &&
      (invoice.irn?.trim() || invoice.ackNo?.trim() || invoice.signedQrData?.trim())
  );
  const signedQrSvg =
    taxSnap.documentType === 'tax_invoice' && invoice.signedQrData?.trim()
      ? generateQrSvgString(invoice.signedQrData.trim(), { sizePx: 88, ecc: 'L', quietZone: 2 })
      : '';
  const eInvoiceBlockHtml = hasIrnMetadata
    ? `
      <div style="margin-bottom: 12px; padding: 8px 12px; background: #eff6ff; border: 1px solid #93c5fd; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; gap: 12px;">
        <div style="flex: 1; font-size: 10.5px; line-height: 1.45; min-width: 0;">
          <div style="font-size: 9.5px; font-weight: 800; color: #1e40af; text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 2px;">
            GST e-Invoice (IRP Statutory Verification)
          </div>
          ${invoice.irn ? `<div style="word-break: break-all;"><strong>IRN:</strong> <span class="font-mono">${escapeHtml(invoice.irn)}</span></div>` : ''}
          <div>
            ${invoice.ackNo ? `<strong>Ack No.:</strong> <span class="font-mono">${escapeHtml(invoice.ackNo)}</span>` : ''}
            ${invoice.ackNo && invoice.ackDate ? ' &nbsp;|&nbsp; ' : ''}
            ${invoice.ackDate ? `<strong>Ack Date:</strong> <span class="font-mono">${escapeHtml(invoice.ackDate)}</span>` : ''}
          </div>
          ${!signedQrSvg ? '<div style="font-size: 9.5px; color: #475569; margin-top: 2px;">IRP Signed QR not attached on this copy.</div>' : ''}
        </div>
        ${
          signedQrSvg
            ? `<div style="text-align: center; flex-shrink: 0; background: #ffffff; padding: 4px; border: 1px solid #cbd5e1; border-radius: 6px;">
                ${signedQrSvg}
                <div style="font-size: 8px; font-weight: 700; color: #1e3a8a; margin-top: 2px; text-transform: uppercase;">IRP Signed QR</div>
              </div>`
            : ''
        }
      </div>
    `
    : '';

  const showUpiQr =
    !signedQrSvg &&
    Boolean(eInvCfg.showUpiQrOnB2C) &&
    Boolean(profile.upiId?.trim()) &&
    netBalanceDue > 0 &&
    invoice.status !== 'cancelled' &&
    invoice.status !== 'draft';
  const upiUri = showUpiQr
    ? `upi://pay?pa=${encodeURIComponent(profile.upiId.trim())}&pn=${encodeURIComponent(profile.shopName || 'Merchant')}&am=${netBalanceDue.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Inv ${invoice.invoiceNumber}`)}`
    : '';
  const upiQrSvg = upiUri ? generateQrSvgString(upiUri, { sizePx: 76, ecc: 'M', quietZone: 2 }) : '';
  const upiQrHtml = upiQrSvg
    ? `<div style="text-align: center; flex-shrink: 0; background: #ffffff; padding: 4px; border: 1px solid #cbd5e1; border-radius: 6px;">
        ${upiQrSvg}
        <div style="font-size: 8px; font-weight: 700; color: #047857; margin-top: 2px;">SCAN &amp; PAY UPI</div>
      </div>`
    : '';

  // --- ITEM ROWS FOR STANDARD & COMPACT ---
  const itemRows = invoice.items
    .map((item, idx) => {
      const dims = getItemDimensionDisplays(item, dimMode);
      const itemGstTag =
        taxSnap.documentType === 'tax_invoice'
          ? item.taxCategory && item.taxCategory !== 'taxable'
            ? item.taxCategory.toUpperCase()
            : `${item.gstRate !== undefined ? item.gstRate : gstRate}% GST${item.taxPricingMode === 'inclusive' ? ' (Incl)' : ''}`
          : '';
      const itemDiscTag =
        item.discountValue && item.discountValue > 0
          ? ` • Disc: ${item.discountType === 'amount' ? `₹${item.discountValue}` : `${item.discountValue}%`}`
          : '';
      return `
      <tr>
        <td style="padding: 7px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; font-family: monospace;">${idx + 1}</td>
        <td style="padding: 7px 10px; border-bottom: 1px solid #e2e8f0;">
          <div style="font-weight: bold; color: #0f172a;">${item.name}${(() => {
            const cfgBadge = formatItemPanelConfigBadge(item);
            return cfgBadge ? ` <span style="font-weight:600;color:#4338ca;font-size:11px;">(${cfgBadge})</span>` : '';
          })()}</div>
          <div style="font-size: 11px; color: #64748b;">${item.locationTag ? `<strong style="color: #1e40af;">${item.locationTag}</strong> • ` : ''}${item.profileBrand} • ${item.glassPackage}${itemGstTag ? ` • <strong>${itemGstTag}</strong>` : ''}${itemDiscTag}</div>
        </td>
        <td style="padding: 7px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace; font-size: 11px; color: #334155;">${escapeHtml((item.hsnCode || hsnCode).trim())}</td>
        <td style="padding: 7px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace; white-space: nowrap;">
          <div>${dims.primary}</div>
          ${dims.secondary ? `<div style="font-size: 10px; color: #64748b;">${dims.secondary}</div>` : ''}
        </td>
        <td style="padding: 7px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; font-weight: bold;">${item.quantity}</td>
        <td style="padding: 7px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace;">${item.totalAreaSqFt.toFixed(2)}</td>
        <td style="padding: 7px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace;">₹${item.ratePerSqFt}</td>
        <td style="padding: 7px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: bold; font-family: monospace;">₹${item.itemTotal.toLocaleString('en-IN')}</td>
      </tr>
    `;
    })
    .join('');

  const paymentRows = invoice.payments
    .map(
      (p) => `
      <tr>
        <td style="padding: 6px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">${p.date}</td>
        <td style="padding: 6px 10px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">${p.mode}</td>
        <td style="padding: 6px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">${p.refNo}</td>
        <td style="padding: 6px 10px; border-bottom: 1px solid #e2e8f0;">${p.notes || '-'}</td>
        <td style="padding: 6px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: bold; color: #047857; font-family: monospace;">₹${p.amount.toLocaleString('en-IN')}</td>
      </tr>
    `
    )
    .join('');

  // 1. ==================== COMPACT EXECUTIVE B2B INVOICE ====================
  if (template === 'compact') {
    return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>${buildDocumentBaseTitle(invoice.customer.companyName || invoice.customer.name, invoice.invoiceNumber)}</title>
      <style>
        @page { size: A4; margin: 10mm 12mm; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 16px; font-size: 11.5px; line-height: 1.35; background: #ffffff; }
        table { width: 100%; border-collapse: collapse; }
        .font-mono { font-family: monospace; }
        .text-right { text-align: right; }
        @media print {
          body { padding: 0; }
          .no-print { display: none !important; }
        }
      </style>
    </head>
    <body>
      <div class="no-print" style="margin-bottom: 12px; padding: 8px 12px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 6px; display: flex; justify-content: space-between; align-items: center;">
        <div style="font-size: 11px; font-weight: 600; color: #1e40af;">
          📄 Executive B2B Commercial Invoice (${invoice.invoiceNumber})
        </div>
        <button onclick="window.print()" style="cursor: pointer; background: #2563eb; color: #ffffff; border: none; padding: 5px 12px; border-radius: 5px; font-size: 11px; font-weight: 700;">
          🖨️ Print / Save as PDF
        </button>
      </div>

      <div style="border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: flex-start;">
        <div>
          ${profile.companyLogoUrl ? `<img src="${profile.companyLogoUrl}" alt="${profile.shopName}" style="max-height: 38px; max-width: 140px; object-fit: contain; margin-bottom: 4px; display: block;" />` : ''}
          <div style="font-size: 18px; font-weight: 800; color: #0f172a;">${profile.shopName}</div>
          <div style="font-size: 11px; color: #475569;">${formatShopFullAddress(profile)} | GSTIN: <strong style="color: #0f172a;">${profile.gstin}</strong></div>
          <div style="font-size: 11px; color: #475569;">Phone: ${profile.mobile} | Email: ${profile.email}</div>
        </div>
        <div style="text-align: right;">
          <div style="background: ${invoice.status === 'cancelled' ? '#991b1b' : invoice.status === 'draft' ? '#b45309' : '#0f172a'}; color: white; display: inline-block; padding: 3px 8px; font-weight: bold; font-size: 10px; border-radius: 4px; letter-spacing: 0.5px;">${docBadgeTitle}</div>
          <div style="font-size: 17px; font-weight: 800; font-family: monospace; margin-top: 4px;">${invoice.invoiceNumber}</div>
          <div style="font-family: monospace; font-size: 10.5px; color: #475569; margin-top: 2px;">
            <div>Date: <strong>${invoice.date}</strong> | Due: <strong>${invoice.dueDate}</strong></div>
            ${safePlaceOfSupply ? `<div>Place of Supply: <strong>${safePlaceOfSupply}</strong></div>` : ''}
            ${safeVehicleNo ? `<div>Vehicle No.: <strong>${safeVehicleNo}</strong></div>` : ''}
            ${safeEwayBill ? `<div>E-Way Bill No.: <strong>${safeEwayBill}</strong></div>` : ''}
            <div>Reverse Charge: <strong>${reverseChargeLabel}</strong> | Status: <strong style="text-transform: uppercase; color: ${invoice.status === 'paid' ? '#047857' : '#b45309'};">${invoice.status}</strong></div>
            ${invoice.quoteNumber ? `<div>Quote Ref: <strong>${invoice.quoteNumber}</strong></div>` : ''}
          </div>
        </div>
      </div>

      <div style="display: flex; gap: 12px; margin-bottom: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px;">
        <div style="flex: 1;">
          <div style="font-size: 9.5px; font-weight: 800; color: #64748b; text-transform: uppercase;">Billed To / Buyer:</div>
          <div style="font-size: 13px; font-weight: bold;">${invoice.customer.companyName || invoice.customer.name}</div>
          <div style="font-size: 11px; color: #475569;">${invoice.customer.name} • ${invoice.customer.mobile}</div>
          <div style="font-size: 11px; color: #334155; margin-top: 2px;">Billing: ${invoice.customer.address}, ${invoice.customer.city}</div>
          <div style="font-family: monospace; font-weight: bold; color: #1e40af; font-size: 11px; margin-top: 2px;">GSTIN: ${invoice.customer.gstin || 'Unregistered'}</div>
        </div>
        <div style="flex: 1; border-left: 1px solid #e2e8f0; padding-left: 12px;">
          <div style="font-size: 9.5px; font-weight: 800; color: #64748b; text-transform: uppercase;">Shipped To / Consignee:</div>
          <div style="font-size: 11.5px; font-weight: 600; color: #0f172a;">${invoice.customer.shippingAddress || invoice.customer.address}</div>
          <div style="font-size: 11px; color: #475569;">City: ${invoice.customer.shippingCity || invoice.customer.city}</div>
          ${(invoice.customer.sameAsBilling !== false && (!invoice.customer.shippingAddress || invoice.customer.shippingAddress === invoice.customer.address)) ? '<div style="font-size: 9.5px; color: #2563eb; font-weight: 600; margin-top: 1px;">(Same as Billing Address)</div>' : ''}
          <div style="font-size: 10.5px; color: #047857; font-weight: bold; margin-top: 2px;">
            HSN: ${hsnSummaryLabel} • ${isIntraState ? `Intra-State (CGST ${gstRate / 2}% + SGST ${gstRate / 2}%)` : `Inter-State (IGST ${gstRate}%)`}
          </div>
        </div>
      </div>

      ${eInvoiceBlockHtml}

      <table style="margin-bottom: 12px;">
        <thead>
          <tr style="background: #0f172a; color: white; font-size: 10px; text-transform: uppercase;">
            <th style="padding: 6px 8px; text-align: center; width: 28px;">#</th>
            <th style="padding: 6px 8px; text-align: left;">Item Description &amp; Tag</th>
            <th style="padding: 6px 8px; text-align: left;">HSN / SAC</th>
            <th style="padding: 6px 8px; text-align: left;">Dimensions</th>
            <th style="padding: 6px 8px; text-align: center; width: 40px;">Qty</th>
            <th style="padding: 6px 8px; text-align: right;">Area (Sq.Ft)</th>
            <th style="padding: 6px 8px; text-align: right;">Rate (₹)</th>
            <th style="padding: 6px 8px; text-align: right;">Amount (₹)</th>
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
      </table>

      <div style="display: flex; gap: 12px; margin-bottom: 12px;">
        <div style="flex: 1; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px;">
          ${
            showBank
              ? `
            <div style="font-size: 9.5px; font-weight: 800; color: #64748b; text-transform: uppercase; margin-bottom: 4px;">Bank Settlement Details:</div>
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px;">
              <div style="font-size: 10.5px; line-height: 1.4;">
                <div>Bank: <strong>${profile.bankName}</strong></div>
                <div>A/C: <strong class="font-mono">${profile.accountNo}</strong> | IFSC: <strong class="font-mono">${profile.ifscCode}</strong></div>
                <div>UPI ID: <strong class="font-mono" style="color: #047857;">${profile.upiId}</strong></div>
              </div>
              ${upiQrHtml}
            </div>
            `
              : ''
          }
          ${
            (invoice.notes || '').trim()
              ? `
          <div style="font-size: 10px; color: #1e293b; margin-top: 6px; border-top: 1px solid #cbd5e1; padding-top: 5px; white-space: pre-wrap;">
            <strong>Special Terms &amp; Notes:</strong> ${(invoice.notes || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}
          </div>
          `
              : `
          <div style="font-size: 10px; color: #64748b; margin-top: 6px; border-top: 1px solid #e2e8f0; padding-top: 4px;">
            10-Year UPVC Profile Warranty against discoloration. Class A DIN EN 12608.
          </div>
          `
          }
        </div>

        <div style="flex: 1; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px;">
          <table style="font-size: 10.5px;">
            <tr>
              <td>Material Subtotal:</td>
              <td class="text-right font-mono" style="font-weight: 600;">₹${itemsSubtotal.toLocaleString('en-IN')}</td>
            </tr>
            ${extraCharges
              .map(
                (c) => `<tr><td>${c.label || 'Extra'}:</td><td class="text-right font-mono" style="font-weight: 600;">₹${(Number(c.amount) || 0).toLocaleString('en-IN')}</td></tr>`
              )
              .join('')}
            ${totalDiscountPrint > 0 ? `<tr style="color:#be123c;font-weight:600;"><td>Total Discount (Pre-GST):</td><td class="text-right font-mono">-${formatINR(totalDiscountPrint)}</td></tr>` : ''}
            <tr>
              <td style="border-top: 1px solid #e2e8f0; font-weight: 600;">Net Taxable Value:</td>
              <td class="text-right font-mono" style="border-top: 1px solid #e2e8f0; font-weight: 600;">${formatINR(subtotal)}</td>
            </tr>
            ${taxBreakupRowsHtml}
            ${
              roundOff !== 0
                ? `<tr>
              <td>Round Off:</td>
              <td class="text-right font-mono">${formatRoundOff(roundOff)}</td>
            </tr>`
                : ''
            }
            <tr style="border-top: 1px solid #0f172a; font-weight: bold; font-size: 12px;">
              <td>Invoice Total:</td>
              <td class="text-right font-mono" style="color: #1e3a8a;">₹${grandTotal.toLocaleString('en-IN')}</td>
            </tr>
            <tr style="color: #047857; font-weight: 600;">
              <td>Payments Received:</td>
              <td class="text-right font-mono">-₹${invoice.advanceReceived.toLocaleString('en-IN')}</td>
            </tr>
            <tr style="border-top: 2px solid #0f172a; font-weight: bold; font-size: 13px; color: #b45309;">
              <td>BALANCE DUE:</td>
              <td class="text-right font-mono">₹${netBalanceDue.toLocaleString('en-IN')}</td>
            </tr>
          </table>
        </div>
      </div>

      ${
        showPayments
          ? `
      <div style="margin-bottom: 12px;">
        <div style="font-weight: 800; font-size: 10px; text-transform: uppercase; color: #475569; margin-bottom: 3px;">Payment Receipts</div>
        <table>
          <thead>
            <tr style="background: #f1f5f9; font-size: 9.5px; text-transform: uppercase;">
              <th style="padding: 4px 8px; text-align: left;">Date</th>
              <th style="padding: 4px 8px; text-align: left;">Mode</th>
              <th style="padding: 4px 8px; text-align: left;">Ref / UTR</th>
              <th style="padding: 4px 8px; text-align: left;">Notes</th>
              <th style="padding: 4px 8px; text-align: right;">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>${paymentRows}</tbody>
        </table>
      </div>
      `
          : ''
      }

      <div style="margin-bottom: 10px; padding: 6px 10px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 10.5px;">
        <div><strong>Amount Chargeable (in ₹ / Words):</strong> ${amountInWords}</div>
        <div style="color: #475569; margin-top: 3px;"><strong>Declaration:</strong> ${safeDeclaration}</div>
      </div>

      <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 16px; padding-top: 8px; border-top: 1px solid #cbd5e1; font-size: 10.5px;">
        <div>Customer Signature: __________________</div>
        <div class="text-right">For <strong>${profile.shopName}</strong>: Authorized Signatory</div>
      </div>
      ${renderFreeTierPdfFooterHtml(options)}
    </body>
    </html>
    `;
  }

  // 2. ==================== PREMIUM LUXURY BRANDED BILL ====================
  if (template === 'premium') {
    return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>${buildDocumentBaseTitle(invoice.customer.companyName || invoice.customer.name, invoice.invoiceNumber)}</title>
      <style>
        @page { size: A4; margin: 10mm 14mm; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 16px; font-size: 12px; line-height: 1.4; background: #ffffff; }
        table { width: 100%; border-collapse: collapse; }
        .font-mono { font-family: monospace; }
        .text-right { text-align: right; }
        .card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.03); }
        @media print {
          body { padding: 0; }
          .no-print { display: none !important; }
        }
      </style>
    </head>
    <body>
      <div class="no-print" style="margin-bottom: 14px; padding: 8px 14px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; display: flex; justify-content: space-between; align-items: center;">
        <div style="font-size: 12px; font-weight: 600; color: #1e40af;">
          ✨ Luxury Branded Tax Bill (${invoice.invoiceNumber})
        </div>
        <button onclick="window.print()" style="cursor: pointer; background: #1e3a8a; color: #ffffff; border: none; padding: 6px 14px; border-radius: 6px; font-size: 12px; font-weight: 700;">
          🖨️ Print / Save as PDF
        </button>
      </div>

      <!-- Luxury Navy & Gold Header -->
      <div style="background: linear-gradient(135deg, #0b1329 0%, #1e3a8a 100%); color: white; border-radius: 12px; padding: 18px 20px; margin-bottom: 16px; border-bottom: 3px solid #f59e0b; display: flex; justify-content: space-between; align-items: center;">
        <div>
          <div style="display: flex; items-center; gap: 12px;">
            ${profile.companyLogoUrl ? `<img src="${profile.companyLogoUrl}" alt="${profile.shopName}" style="max-height: 46px; max-width: 140px; object-fit: contain; background: white; border-radius: 6px; padding: 3px; display: inline-block; vertical-align: middle; margin-right: 10px;" />` : ''}
            <div style="display: inline-block; vertical-align: middle;">
              <h1 style="margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.3px; color: #ffffff;">${profile.shopName}</h1>
              <div style="color: #93c5fd; font-size: 12px; font-weight: 600;">${profile.tagline}</div>
            </div>
          </div>
          <div style="color: #cbd5e1; font-size: 11px; margin-top: 6px;">
            ${formatShopFullAddress(profile)} | GSTIN: <strong style="color: #ffffff;">${profile.gstin}</strong>
          </div>
          <div style="color: #cbd5e1; font-size: 11px; font-family: monospace;">
            Phone: ${profile.mobile} • Email: ${profile.email}
          </div>
        </div>

        <div style="text-align: right;">
          <div style="display: inline-block; background: ${invoice.status === 'cancelled' ? '#dc2626' : '#f59e0b'}; color: ${invoice.status === 'cancelled' ? '#ffffff' : '#0b1329'}; font-weight: 800; font-size: 11px; padding: 3px 10px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.5px;">
            ${docBadgeTitle}
          </div>
          <div style="font-size: 20px; font-weight: 800; font-family: monospace; color: #ffffff; margin-top: 6px;">${invoice.invoiceNumber}</div>
          <div style="font-size: 11px; color: #93c5fd; font-family: monospace; margin-top: 3px;">
            <div>Invoice Date: <strong>${invoice.date}</strong></div>
            <div>Due Date: <strong>${invoice.dueDate}</strong></div>
            ${safePlaceOfSupply ? `<div>Place of Supply: <strong>${safePlaceOfSupply}</strong></div>` : ''}
            ${safeVehicleNo ? `<div>Vehicle No.: <strong>${safeVehicleNo}</strong></div>` : ''}
            ${safeEwayBill ? `<div>E-Way Bill No.: <strong>${safeEwayBill}</strong></div>` : ''}
            <div>Reverse Charge: <strong>${reverseChargeLabel}</strong></div>
            <div style="margin-top: 3px;">
              <span style="display: inline-block; padding: 2px 8px; border-radius: 4px; font-weight: bold; font-size: 10px; text-transform: uppercase; background: ${
                invoice.status === 'paid' ? '#059669' : invoice.status === 'partially_paid' ? '#d97706' : '#dc2626'
              }; color: white;">${invoice.status.replace('_', ' ')}</span>
            </div>
          </div>
        </div>
      </div>

      <div style="display: flex; gap: 14px; margin-bottom: 16px;">
        <div class="card" style="flex: 1;">
          <div style="font-size: 10px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; margin-bottom: 4px; letter-spacing: 0.5px;">Billed To / Recipient:</div>
          <div style="font-size: 14px; font-weight: bold; color: #0f172a;">${invoice.customer.companyName || invoice.customer.name}</div>
          <div style="font-size: 11px; color: #475569;">Contact: ${invoice.customer.name} • ${invoice.customer.mobile}</div>
          <div style="font-size: 11px; color: #334155; margin-top: 2px;">Billing: ${invoice.customer.address}, ${invoice.customer.city}</div>
          <div style="font-family: monospace; font-weight: bold; color: #1e40af; margin-top: 4px; font-size: 11px;">GSTIN: ${invoice.customer.gstin || 'Unregistered Consumer'}</div>
        </div>

        <div class="card" style="flex: 1;">
          <div style="font-size: 10px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; margin-bottom: 4px; letter-spacing: 0.5px;">Shipped To / Consignee:</div>
          <div style="font-size: 12px; font-weight: 600; color: #0f172a;">${invoice.customer.shippingAddress || invoice.customer.address}</div>
          <div style="font-size: 11px; color: #475569; font-weight: 600;">City: ${invoice.customer.shippingCity || invoice.customer.city}</div>
          ${(invoice.customer.sameAsBilling !== false && (!invoice.customer.shippingAddress || invoice.customer.shippingAddress === invoice.customer.address)) ? '<div style="font-size: 9.5px; color: #2563eb; font-weight: 600; margin-top: 1px;">(Same as Billing Address)</div>' : ''}
          <div style="font-size: 11px; color: #047857; font-weight: bold; margin-top: 3px;">
            ${isIntraState ? `CGST ${gstRate / 2}% + SGST ${gstRate / 2}% (Intra-State)` : `IGST ${gstRate}% (Inter-State)`} • HSN ${hsnSummaryLabel}
          </div>
        </div>
      </div>

      ${eInvoiceBlockHtml}

      <div style="margin-bottom: 16px;">
        <table>
          <thead>
            <tr style="background: #1e3a8a; color: white; font-size: 10.5px; text-transform: uppercase;">
              <th style="padding: 8px 10px; text-align: center; border-radius: 6px 0 0 0;">#</th>
              <th style="padding: 8px 10px; text-align: left;">Product &amp; Specification</th>
              <th style="padding: 8px 10px; text-align: left;">HSN / SAC</th>
              <th style="padding: 8px 10px; text-align: left;">Dimensions</th>
              <th style="padding: 8px 10px; text-align: center;">Qty</th>
              <th style="padding: 8px 10px; text-align: right;">Area (Sq.Ft)</th>
              <th style="padding: 8px 10px; text-align: right;">Rate (₹)</th>
              <th style="padding: 8px 10px; text-align: right; border-radius: 0 6px 0 0;">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>${itemRows}</tbody>
        </table>
      </div>

      <div style="display: flex; gap: 14px; margin-bottom: 16px;">
        <div class="card" style="flex: 1;">
          ${
            showBank
              ? `
            <div style="font-size: 10px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; margin-bottom: 6px;">Bank Settlement Details:</div>
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px;">
              <div style="font-size: 11px; line-height: 1.5;">
                <div>Bank: <strong>${profile.bankName}</strong></div>
                <div>A/C Number: <strong class="font-mono">${profile.accountNo}</strong></div>
                <div>IFSC Code: <strong class="font-mono">${profile.ifscCode}</strong></div>
                <div>UPI ID: <strong class="font-mono" style="color: #047857;">${profile.upiId}</strong></div>
              </div>
              ${upiQrHtml}
            </div>
            `
              : ''
          }
          ${
            (invoice.notes || '').trim()
              ? `
          <div style="font-size: 10px; color: #1e293b; margin-top: 8px; border-top: 1px solid #cbd5e1; padding-top: 6px; white-space: pre-wrap;">
            <strong>Special Terms &amp; Notes:</strong> ${(invoice.notes || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}
          </div>
          `
              : `
          <div style="font-size: 10px; color: #64748b; margin-top: 8px; border-top: 1px solid #e2e8f0; padding-top: 6px;">
            🎖️ <strong>10-Year Warranty Certificate:</strong> High-Gloss UV Stabilized DIN EN 12608 Class A UPVC Profile extrusions. 1-Year hardware warranty.
          </div>
          `
          }
        </div>

        <div class="card" style="flex: 1; border: 1.5px solid #cbd5e1;">
          <table style="font-size: 11px;">
            <tr>
              <td style="padding: 4px 0;">Material &amp; Fabrication:</td>
              <td class="text-right font-mono" style="font-weight: 600;">₹${itemsSubtotal.toLocaleString('en-IN')}</td>
            </tr>
            ${extraCharges
              .map(
                (c) => `<tr><td style="padding: 4px 0;">${c.label || 'Additional Charge'}:</td><td class="text-right font-mono" style="font-weight: 600;">₹${(Number(c.amount) || 0).toLocaleString('en-IN')}</td></tr>`
              )
              .join('')}
            ${totalDiscountPrint > 0 ? `<tr style="color:#be123c;font-weight:600;"><td style="padding: 4px 0;">Total Discount:</td><td class="text-right font-mono">-${formatINR(totalDiscountPrint)}</td></tr>` : ''}
            <tr>
              <td style="padding: 4px 0; border-top: 1px solid #e2e8f0; font-weight: 600;">Net Taxable Value:</td>
              <td class="text-right font-mono" style="font-weight: 600; border-top: 1px solid #e2e8f0;">${formatINR(subtotal)}</td>
            </tr>
            ${taxBreakupRowsHtml}
            ${
              roundOff !== 0
                ? `<tr>
              <td style="padding: 4px 0;">Round Off:</td>
              <td class="text-right font-mono">${formatRoundOff(roundOff)}</td>
            </tr>`
                : ''
            }
            <tr style="border-top: 1px solid #cbd5e1; font-weight: bold; font-size: 13px;">
              <td style="padding: 6px 0;">Grand Total Invoice:</td>
              <td class="text-right font-mono" style="color: #1e3a8a;">₹${grandTotal.toLocaleString('en-IN')}</td>
            </tr>
            <tr style="color: #047857; font-weight: 600;">
              <td style="padding: 4px 0;">Payments Received:</td>
              <td class="text-right font-mono">-₹${invoice.advanceReceived.toLocaleString('en-IN')}</td>
            </tr>
            <tr style="border-top: 2px solid #0f172a; font-weight: bold; font-size: 15px; color: #b45309;">
              <td style="padding: 6px 0;">NET AMOUNT DUE:</td>
              <td class="text-right font-mono">₹${netBalanceDue.toLocaleString('en-IN')}</td>
            </tr>
          </table>
        </div>
      </div>

      ${
        showPayments
          ? `
      <div style="margin-bottom: 16px;">
        <div style="font-weight: 800; font-size: 10.5px; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Verified Payment Ledger</div>
        <table>
          <thead>
            <tr style="background: #f1f5f9; font-size: 10px; text-transform: uppercase; color: #64748b;">
              <th style="padding: 6px 10px; border-bottom: 1px solid #cbd5e1; text-align: left;">Date</th>
              <th style="padding: 6px 10px; border-bottom: 1px solid #cbd5e1; text-align: left;">Mode</th>
              <th style="padding: 6px 10px; border-bottom: 1px solid #cbd5e1; text-align: left;">Reference / UTR</th>
              <th style="padding: 6px 10px; border-bottom: 1px solid #cbd5e1; text-align: left;">Remarks</th>
              <th style="padding: 6px 10px; border-bottom: 1px solid #cbd5e1; text-align: right;">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>${paymentRows}</tbody>
        </table>
      </div>
      `
          : ''
      }

      <div class="card" style="margin-bottom: 14px; font-size: 11px;">
        <div><strong>Amount Chargeable (in ₹ / Words):</strong> ${amountInWords}</div>
        <div style="color: #475569; margin-top: 4px;"><strong>Declaration:</strong> ${safeDeclaration}</div>
      </div>

      <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 20px; padding-top: 10px; border-top: 1px solid #cbd5e1; font-size: 11px;">
        <div>
          <div>Customer Signature</div>
          <div style="margin-top: 26px; font-weight: 600;">Authorized Signatory</div>
        </div>
        <div class="text-right">
          <div>For <strong>${profile.shopName}</strong></div>
          <div style="margin-top: 26px; font-weight: 600;">Proprietor / Authorized Partner</div>
        </div>
      </div>
      ${renderFreeTierPdfFooterHtml(options)}
    </body>
    </html>
    `;
  }

  // 3. ==================== STANDARD GST TAX INVOICE (DEFAULT) ====================
  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>${buildDocumentBaseTitle(invoice.customer.companyName || invoice.customer.name, invoice.invoiceNumber)}</title>
      <style>
        @page { size: A4; margin: 12mm 15mm; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px; font-size: 12px; line-height: 1.4; background: #ffffff; }
        table { width: 100%; border-collapse: collapse; }
        .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 16px; }
        .badge { display: inline-block; padding: 4px 10px; font-weight: bold; border-radius: 4px; font-size: 11px; text-transform: uppercase; }
        .box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-bottom: 16px; }
        .text-right { text-align: right; }
        .font-mono { font-family: monospace; }
        @media print {
          body { padding: 0; }
          .no-print { display: none !important; }
        }
      </style>
    </head>
    <body>
      <div class="header">
        <div>
          ${profile.companyLogoUrl ? `<img src="${profile.companyLogoUrl}" alt="${profile.shopName}" style="max-height: 48px; max-width: 160px; object-fit: contain; margin-bottom: 6px; display: block;" />` : ''}
          <h1 style="margin: 0; font-size: 20px; color: #0f172a;">${profile.shopName}</h1>
          <div style="font-weight: 600; color: #1d4ed8; font-size: 12px;">${profile.tagline}</div>
          <div style="color: #475569; font-size: 11px; margin-top: 4px;">${formatShopFullAddress(profile)}</div>
          <div style="color: #475569; font-size: 11px; font-family: monospace;">Phone: ${profile.mobile} | Email: ${profile.email}</div>
          <div style="margin-top: 4px;"><span class="badge" style="background: #e2e8f0; color: #0f172a;">GSTIN: ${profile.gstin}</span></div>
        </div>
        <div class="text-right">
          <div class="badge" style="background: ${invoice.status === 'cancelled' ? '#b91c1c' : invoice.status === 'draft' ? '#b45309' : '#1e3a8a'}; color: white;">${docBadgeTitle}</div>
          <div style="font-size: 18px; font-weight: bold; font-family: monospace; margin-top: 6px;">${invoice.invoiceNumber}</div>
          <div style="font-family: monospace; font-size: 11px; color: #475569; margin-top: 4px;">
            <div>Date: <strong>${invoice.date}</strong></div>
            <div>Due Date: <strong>${invoice.dueDate}</strong></div>
            ${safePlaceOfSupply ? `<div>Place of Supply: <strong>${safePlaceOfSupply}</strong></div>` : ''}
            ${safeVehicleNo ? `<div>Vehicle No.: <strong>${safeVehicleNo}</strong></div>` : ''}
            ${safeEwayBill ? `<div>E-Way Bill No.: <strong>${safeEwayBill}</strong></div>` : ''}
            <div>Reverse Charge: <strong>${reverseChargeLabel}</strong></div>
            ${invoice.quoteNumber ? `<div>Quote Ref: <strong>${invoice.quoteNumber}</strong></div>` : ''}
            <div>Status: <strong style="text-transform: uppercase;">${invoice.status}</strong></div>
          </div>
        </div>
      </div>

      <div style="display: flex; gap: 16px; margin-bottom: 16px;">
        <div class="box" style="flex: 1;">
          <div style="font-size: 10px; font-weight: bold; color: #64748b; text-transform: uppercase; margin-bottom: 4px;">Billed To / Buyer Details:</div>
          <div style="font-size: 14px; font-weight: bold;">${invoice.customer.companyName || invoice.customer.name}</div>
          ${invoice.customer.companyName ? `<div style="font-size: 11px;">Contact: ${invoice.customer.name}</div>` : ''}
          <div style="font-family: monospace; font-size: 11px;">Phone: ${invoice.customer.mobile}</div>
          <div style="font-size: 11.5px; color: #334155; margin-top: 3px;">Billing Address: ${invoice.customer.address}, ${invoice.customer.city}</div>
          <div style="font-family: monospace; font-weight: bold; color: #1e40af; margin-top: 4px;">GSTIN: ${invoice.customer.gstin || 'Unregistered Consumer'}</div>
        </div>

        <div class="box" style="flex: 1;">
          <div style="font-size: 10px; font-weight: bold; color: #64748b; text-transform: uppercase; margin-bottom: 4px;">Shipped To / Consignee:</div>
          <div style="font-size: 12px; font-weight: 600; color: #0f172a;">${invoice.customer.shippingAddress || invoice.customer.address}</div>
          <div style="font-weight: 600; font-size: 11px; margin-top: 4px;">City / State: ${invoice.customer.shippingCity || invoice.customer.city}</div>
          ${(invoice.customer.sameAsBilling !== false && (!invoice.customer.shippingAddress || invoice.customer.shippingAddress === invoice.customer.address)) ? '<div style="font-size: 9.5px; color: #2563eb; font-weight: 600; margin-top: 2px;">(Same as Billing Address)</div>' : ''}
          <div style="font-size: 11px; color: #047857; font-weight: bold; margin-top: 4px;">
            ${isIntraState ? `Tax Type: Intra-State (CGST ${gstRate / 2}% + SGST ${gstRate / 2}%)` : `Tax Type: Inter-State (IGST ${gstRate}%)`} • HSN: ${hsnSummaryLabel}
          </div>
        </div>
      </div>

      ${eInvoiceBlockHtml}

      <div style="margin-bottom: 16px;">
        <div style="font-weight: bold; font-size: 11px; text-transform: uppercase; margin-bottom: 6px; color: #334155;">Fenestration Item Schedule</div>
        <table>
          <thead>
            <tr style="background: #f1f5f9; text-align: left; font-size: 10.5px; text-transform: uppercase; color: #475569;">
              <th style="padding: 8px 10px; border-bottom: 2px solid #cbd5e1; text-align: center;">#</th>
              <th style="padding: 8px 10px; border-bottom: 2px solid #cbd5e1;">Product &amp; Specification</th>
              <th style="padding: 8px 10px; border-bottom: 2px solid #cbd5e1;">HSN / SAC</th>
              <th style="padding: 8px 10px; border-bottom: 2px solid #cbd5e1;">Dimensions</th>
              <th style="padding: 8px 10px; border-bottom: 2px solid #cbd5e1; text-align: center;">Qty</th>
              <th style="padding: 8px 10px; border-bottom: 2px solid #cbd5e1; text-align: right;">Area (Sq.Ft)</th>
              <th style="padding: 8px 10px; border-bottom: 2px solid #cbd5e1; text-align: right;">Rate (₹)</th>
              <th style="padding: 8px 10px; border-bottom: 2px solid #cbd5e1; text-align: right;">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            ${itemRows}
          </tbody>
        </table>
      </div>

      <div style="display: flex; gap: 16px; margin-bottom: 16px;">
        <div class="box" style="flex: 1;">
          ${
            showBank
              ? `
          <div style="font-size: 10px; font-weight: bold; color: #64748b; text-transform: uppercase; margin-bottom: 4px;">Bank Settlement Details:</div>
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px;">
            <div style="font-size: 11px; line-height: 1.5;">
              <div>Bank: <strong>${profile.bankName}</strong></div>
              <div>A/C Number: <strong class="font-mono">${profile.accountNo}</strong></div>
              <div>IFSC Code: <strong class="font-mono">${profile.ifscCode}</strong></div>
              <div>UPI ID: <strong class="font-mono" style="color: #047857;">${profile.upiId}</strong></div>
            </div>
            ${upiQrHtml}
          </div>
          `
              : ''
          }
          ${
            (invoice.notes || '').trim()
              ? `
          <div style="font-size: 10px; color: #1e293b; margin-top: 8px; border-top: 1px solid #cbd5e1; padding-top: 6px; white-space: pre-wrap;">
            <strong>Special Terms &amp; Notes:</strong> ${(invoice.notes || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}
          </div>
          `
              : `
          <div style="font-size: 10px; color: #64748b; margin-top: 8px; border-top: 1px solid #e2e8f0; padding-top: 6px;">
            10-Year UPVC Profile Warranty against discoloration. 1-Year hardware warranty.
          </div>
          `
          }
        </div>

        <div class="box" style="flex: 1;">
          <table style="font-size: 11px;">
            <tr>
              <td style="padding: 4px 0;">Material &amp; Fabrication:</td>
              <td class="text-right font-mono" style="font-weight: 600;">₹${itemsSubtotal.toLocaleString('en-IN')}</td>
            </tr>
            ${extraCharges
              .map(
                (c) => `
              <tr>
                <td style="padding: 4px 0; color: #334155;">${c.label || 'Additional Charge'}:</td>
                <td class="text-right font-mono" style="font-weight: 600;">₹${(Number(c.amount) || 0).toLocaleString('en-IN')}</td>
              </tr>
            `
              )
              .join('')}
            ${totalDiscountPrint > 0 ? `<tr style="color:#be123c;font-weight:600;"><td style="padding: 4px 0;">Total Discount (Pre-GST):</td><td class="text-right font-mono">-${formatINR(totalDiscountPrint)}</td></tr>` : ''}
            <tr>
              <td style="padding: 4px 0; border-top: 1px solid #e2e8f0; font-weight: 600;">Net Taxable Value:</td>
              <td class="text-right font-mono" style="font-weight: 600; border-top: 1px solid #e2e8f0;">${formatINR(subtotal)}</td>
            </tr>
            ${taxBreakupRowsHtml}
            ${
              roundOff !== 0
                ? `<tr>
              <td style="padding: 4px 0;">Round Off:</td>
              <td class="text-right font-mono">${formatRoundOff(roundOff)}</td>
            </tr>`
                : ''
            }
            <tr style="border-top: 1px solid #cbd5e1; font-weight: bold; font-size: 13px;">
              <td style="padding: 6px 0;">Total Invoice Amount:</td>
              <td class="text-right font-mono" style="color: #1e3a8a;">₹${grandTotal.toLocaleString('en-IN')}</td>
            </tr>
            <tr style="color: #047857; font-weight: 600;">
              <td style="padding: 4px 0;">Advance / Payments Received:</td>
              <td class="text-right font-mono">-₹${invoice.advanceReceived.toLocaleString('en-IN')}</td>
            </tr>
            <tr style="border-top: 2px solid #0f172a; font-weight: bold; font-size: 14px; color: #b45309;">
              <td style="padding: 6px 0;">NET BALANCE DUE:</td>
              <td class="text-right font-mono">₹${netBalanceDue.toLocaleString('en-IN')}</td>
            </tr>
          </table>
        </div>
      </div>

      ${
        showPayments
          ? `
      <div style="margin-bottom: 20px;">
        <div style="font-weight: bold; font-size: 10.5px; text-transform: uppercase; color: #475569; margin-bottom: 4px;">Payment History Ledger</div>
        <table>
          <thead>
            <tr style="background: #f1f5f9; font-size: 10px; text-transform: uppercase; color: #64748b;">
              <th style="padding: 6px 10px; border-bottom: 1px solid #cbd5e1; text-align: left;">Date</th>
              <th style="padding: 6px 10px; border-bottom: 1px solid #cbd5e1; text-align: left;">Mode</th>
              <th style="padding: 6px 10px; border-bottom: 1px solid #cbd5e1; text-align: left;">Ref / UTR</th>
              <th style="padding: 6px 10px; border-bottom: 1px solid #cbd5e1; text-align: left;">Remarks</th>
              <th style="padding: 6px 10px; border-bottom: 1px solid #cbd5e1; text-align: right;">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            ${paymentRows}
          </tbody>
        </table>
      </div>
      `
          : ''
      }

      <div class="box" style="margin-bottom: 16px; font-size: 11px;">
        <div><strong>Amount Chargeable (in ₹ / Words):</strong> ${amountInWords}</div>
        <div style="color: #475569; margin-top: 4px;"><strong>Declaration:</strong> ${safeDeclaration}</div>
      </div>

      <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 24px; padding-top: 10px; border-top: 1px solid #cbd5e1; font-size: 11px;">
        <div>
          <div>Customer Signature</div>
          <div style="margin-top: 30px; font-weight: 600;">Authorized Signatory</div>
        </div>
        <div class="text-right">
          <div>For <strong>${profile.shopName}</strong></div>
          <div style="margin-top: 30px; font-weight: 600;">Proprietor / Authorized Partner</div>
        </div>
      </div>
      ${renderFreeTierPdfFooterHtml(options)}
    </body>
    </html>
  `;
}

function sanitizeEmbeddedImageSrc(url?: string): string | null {
  const clean = (url || '').trim();
  if (!clean) return null;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(clean)) return clean;
  if (/^https:\/\//i.test(clean)) return clean;
  return null;
}

function formatApprovalTimestampDisplay(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function renderCustomerApprovalBlockHtml(options?: PrintOptions, fallbackLabel = 'Customer Acceptance Signature'): string {
  const esc = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const sigSrc = sanitizeEmbeddedImageSrc(options?.customerSignatureUrl);
  const hasApproval = Boolean(options?.approvedAt || sigSrc || options?.approvedByName);

  if (!hasApproval) {
    return `
      <div>
        <div>${esc(fallbackLabel)}</div>
        <div style="margin-top: 26px; font-weight: 600;">Client Approval / Date</div>
      </div>
    `;
  }

  const formattedTime = formatApprovalTimestampDisplay(options?.approvedAt);
  const signer = esc(options?.approvedByName || 'Customer');

  return `
    <div style="min-width: 210px;">
      <div style="display: inline-block; font-size: 9px; font-weight: 800; color: #047857; background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 4px; padding: 2px 6px; text-transform: uppercase; letter-spacing: 0.4px;">
        Digitally Approved
      </div>
      ${
        sigSrc
          ? `<div style="margin-top: 6px; padding: 4px; border: 1px solid #cbd5e1; border-radius: 6px; background: #ffffff; display: inline-block;"><img src="${sigSrc}" alt="Customer Signature" style="max-height: 48px; max-width: 180px; object-fit: contain; display: block;" /></div>`
          : ''
      }
      <div style="margin-top: 4px; font-weight: 700; color: #0f172a; font-size: 10.5px;">Signed by: ${signer}</div>
      ${
        formattedTime
          ? `<div style="font-family: monospace; font-size: 9.5px; color: #475569; margin-top: 1px;">Approved: ${esc(formattedTime)}</div>`
          : ''
      }
    </div>
  `;
}

function renderSiteReferencePhotosHtml(options?: PrintOptions): string {
  const photos = (options?.sitePhotos || []).slice(0, 3);
  const validPhotos = photos
    .map((p) => ({ ...p, safeSrc: sanitizeEmbeddedImageSrc(p.url) }))
    .filter((p) => Boolean(p.safeSrc));
  if (validPhotos.length === 0) return '';

  const esc = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  return `
    <div style="margin-top: 12px; margin-bottom: 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px;">
      <div style="font-size: 9.5px; font-weight: 800; color: #475569; text-transform: uppercase; margin-bottom: 6px;">Site Reference Photos (${validPhotos.length})</div>
      <div style="display: flex; gap: 10px; flex-wrap: wrap;">
        ${validPhotos
          .map(
            (p, idx) => `
          <div style="width: 120px; border: 1px solid #cbd5e1; border-radius: 6px; background: #ffffff; padding: 4px;">
            <img src="${p.safeSrc}" alt="${esc(p.caption || `Site Photo ${idx + 1}`)}" style="width: 110px; height: 74px; object-fit: cover; border-radius: 4px; display: block;" />
            <div style="font-size: 9px; color: #475569; margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${esc(p.caption || `Site Photo #${idx + 1}`)}</div>
          </div>
        `
          )
          .join('')}
      </div>
    </div>
  `;
}

/**
 * Generates official printable HTML for a Quotation with multiple template choices
 */
export function generateQuotationPrintHtml(
  quoteNumber: string,
  date: string,
  validUntil: string,
  customer: Customer,
  items: QuotationItem[],
  profile: BusinessProfile,
  extraCharges: ExtraCharge[] = [],
  template: QuotationPrintTemplate = 'architectural',
  options?: PrintOptions,
  notes?: string
): string {
  const quoteNotes = (notes || options?.notes || '').trim();
  const totalUnits = items.reduce((acc, i) => acc + i.quantity, 0);
  const totalArea = items.reduce((acc, i) => acc + i.totalAreaSqFt, 0);

  const anyFitting = items.some((i) => i.accessories.siteFitting);
  const siteFittingTotal = items.reduce(
    (sum, i) =>
      sum + (i.pricingMode !== 'fixed_unit' && i.accessories.siteFitting ? i.totalAreaSqFt * (i.fittingCostPerSqFt ?? 40) : 0),
    0
  );
  const materialBaseTotal = items.reduce((sum, i) => {
    const fittingCost =
      i.pricingMode !== 'fixed_unit' && i.accessories.siteFitting ? i.totalAreaSqFt * (i.fittingCostPerSqFt ?? 40) : 0;
    return sum + (i.itemTotal - fittingCost);
  }, 0);
  const extraChargesTotal = extraCharges.reduce((acc, c) => acc + (Number(c.amount) || 0), 0);
  const gstRate = options?.gstRate ?? 18;
  const resolvedPos =
    resolvePlaceOfSupply(customer.shippingState || customer.state, customer.gstin) ||
    resolvePlaceOfSupply(profile.state, profile.gstin) ||
    '';
  const treatment = explainSupplyTaxTreatment({
    sellerGstin: profile.gstin,
    sellerState: profile.state,
    customerGstin: customer.gstin,
    shipToGstin: customer.shippingGstin,
    customerState: customer.shippingState || customer.state,
    placeOfSupply: resolvedPos,
    customerType: customer.customerType,
    taxpayerScheme: profile.taxpayerScheme || 'regular',
  });
  const quoteTaxSnap = computeMultiRateInvoiceSummary({
    items,
    extraCharges,
    billDiscountType: options?.discountType,
    billDiscountValue: options?.discountValue,
    taxpayerScheme: profile.taxpayerScheme || 'regular',
    defaultGstRate: gstRate,
    isIntraState: treatment.isIntraState,
    supplyReason: treatment.supplyReason,
    applyRoundOff: Boolean(options?.applyRoundOff),
    manualRoundOff: options?.roundOff,
    profile,
    placeOfSupply: resolvedPos,
  });
  const taxableSubtotal = quoteTaxSnap.taxableSubtotal || (materialBaseTotal + siteFittingTotal + extraChargesTotal);
  const gst = quoteTaxSnap.totalGst;
  const roundOff = quoteTaxSnap.roundOff;
  const grandTotal = quoteTaxSnap.grandTotal;

  const showCad = options?.showCadDiagrams !== false;
  const showDiagramDims = options?.showDiagramDimensions !== false;
  const showDiagramTags = options?.showDiagramTags !== false;
  const showDiagramArrows = options?.showDiagramArrows !== false;
  const showLocationTags = options?.showLocationTags !== false;
  const showMaterialSpecs = options?.showMaterialSpecs !== false;
  const showSignatures = options?.showSignatures !== false;
  const svgPrintOpts = {
    showDimensions: showDiagramDims,
    showPanelTags: showDiagramTags,
    showOpeningArrows: showDiagramArrows,
  };
  const showBank = options?.showBankDetails !== false;
  const showTerms = options?.showTerms !== false;
  const dimMode: DimensionDisplayMode = options?.dimensionUnit || 'in-mm';

  const fittingScopeText = anyFitting
    ? siteFittingTotal === 0
      ? 'Installation Charges (Included Free)'
      : `Installation Charges Included (₹${siteFittingTotal.toLocaleString('en-IN')})`
    : '';

  // =========================================================================
  // 1. WORKSHOP FABRICATION & SITE INSTALLATION SLIP (NO PRICES / FINANCES!)
  // =========================================================================
  if (template === 'workshop') {
    const workshopRows = items
      .map((item, idx) => {
        const dims = getItemDimensionDisplays(item, dimMode);
        return `
        <tr>
          <td style="padding: 8px 6px; border-bottom: 1.5px solid #cbd5e1; text-align: center; font-family: monospace; font-weight: 800; font-size: 13px; color: #1e3a8a;">
            #${idx + 1}
            ${
              showLocationTags
                ? `<div style="font-size: 10px; font-weight: bold; background: #e0f2fe; color: #0369a1; border-radius: 4px; padding: 2px 4px; margin-top: 4px;">
              ${item.locationTag || 'General'}
            </div>`
                : ''
            }
          </td>
          <td style="padding: 8px 6px; border-bottom: 1.5px solid #cbd5e1; text-align: center; width: 185px;">
            <div style="width: 176px; height: 128px; margin: 0 auto; background: #ffffff; border: 1.5px solid #94a3b8; border-radius: 6px; padding: 3px; box-sizing: border-box; display: flex; align-items: center; justify-content: center;">
              ${generateElevationSvgString(item, svgPrintOpts)}
            </div>
            <div style="font-family: monospace; font-size: 11px; font-weight: 800; color: #0f172a; margin-top: 3px;">
              ${dims.primary}
            </div>
            ${
              dims.secondary
                ? `<div style="font-family: monospace; font-size: 10px; color: #0284c7; font-weight: bold;">(${dims.secondary})</div>`
                : ''
            }
          </td>
          <td style="padding: 8px 10px; border-bottom: 1.5px solid #cbd5e1;">
            <div style="font-weight: 800; color: #0f172a; font-size: 13px;">${item.name}${(() => {
              const cfgBadge = formatItemPanelConfigBadge(item);
              return cfgBadge ? ` <span style="font-weight:600;color:#4338ca;font-size:11px;">(${cfgBadge})</span>` : '';
            })()}</div>
            <div style="font-size: 11px; color: #334155; margin-top: 2px;">
              <strong>Typology:</strong> ${item.typologyId} • <strong>Category:</strong> ${item.category}
            </div>
            <div style="font-size: 11px; color: #334155; margin-top: 2px;">
              <strong>Profile:</strong> ${item.profileBrand} (Color: ${item.colorFoil || 'White'})
            </div>
            <div style="font-size: 11px; color: #0369a1; font-weight: 600; margin-top: 2px;">
              <strong>Glass:</strong> ${item.glassPackage}
            </div>
            <div style="font-size: 10.5px; color: #475569; margin-top: 2px;">
              ${item.accessories.mosquitoMesh ? '✓ SS304 Mesh Included' : '✕ No Mesh'}${
                item.accessories.siteFitting ? ' • ✓ Installation Required' : ''
              } • Weld Allowance: 6mm
            </div>
          </td>
          <td style="padding: 8px 8px; border-bottom: 1.5px solid #cbd5e1; text-align: center; font-family: monospace; font-size: 15px; font-weight: 800; color: #0f172a;">
            ${item.quantity}
          </td>
          <td style="padding: 8px 8px; border-bottom: 1.5px solid #cbd5e1; text-align: center; font-family: monospace; font-size: 12px; font-weight: 600;">
            ${item.totalAreaSqFt.toFixed(2)} sq.ft
          </td>
          <td style="padding: 8px 8px; border-bottom: 1.5px solid #cbd5e1; vertical-align: middle;">
            <div style="font-size: 10px; line-height: 1.8; color: #334155;">
              <div>[ ] Profiles Cut &amp; Welded</div>
              <div>[ ] Hardware Assembled</div>
              <div>[ ] Glazed &amp; Gasketed</div>
              <div>[ ] QC &amp; Label Attached</div>
            </div>
          </td>
        </tr>
      `;
      })
      .join('');

    return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>${buildDocumentBaseTitle(customer.companyName || customer.name, quoteNumber)} - Workshop Slip</title>
      <style>
        @page { size: A4 landscape; margin: 10mm 12mm; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 16px; font-size: 11.5px; line-height: 1.35; background: #ffffff; }
        table { width: 100%; border-collapse: collapse; }
        .font-mono { font-family: monospace; }
        @media print {
          body { padding: 0; }
          .no-print { display: none !important; }
        }
      </style>
    </head>
    <body>
      <div class="no-print" style="margin-bottom: 12px; padding: 8px 12px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 6px; display: flex; justify-content: space-between; align-items: center;">
        <div style="font-size: 11px; font-weight: 700; color: #1e40af;">
          🔨 Workshop Fabrication &amp; Site Installation Slip (${quoteNumber}) — <span style="color: #047857;">Zero Pricing Protected</span>
        </div>
        <button onclick="window.print()" style="cursor: pointer; background: #0f172a; color: #ffffff; border: none; padding: 5px 14px; border-radius: 5px; font-size: 11px; font-weight: 700;">
          🖨️ Print Workshop Slip
        </button>
      </div>

      <!-- Workshop Header -->
      <div style="background: #0f172a; color: white; border-radius: 8px; padding: 12px 16px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center;">
        <div>
          <div style="font-size: 16px; font-weight: 800; letter-spacing: 0.5px;">WORKSHOP FABRICATION &amp; SITE INSTALLATION SLIP</div>
          <div style="font-size: 11px; color: #94a3b8; margin-top: 2px;">
            Shop: <strong>${profile.shopName}</strong> • Phone: ${profile.mobile}
          </div>
        </div>
        <div style="text-align: right;">
          <div style="font-size: 11px; color: #cbd5e1;">Order / Quote Ref:</div>
          <div style="font-size: 17px; font-weight: 800; font-family: monospace; color: #38bdf8;">${quoteNumber}</div>
          <div style="font-size: 10.5px; color: #94a3b8;">Job Date: ${date}</div>
        </div>
      </div>

      <!-- Client & Site Info Bar -->
      <div style="display: flex; gap: 12px; margin-bottom: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px;">
        <div style="flex: 1;">
          <span style="font-size: 9.5px; font-weight: 800; color: #64748b; text-transform: uppercase;">Customer / Site Contact:</span>
          <div style="font-size: 13px; font-weight: 800; color: #0f172a;">${customer.companyName || customer.name} (${customer.name})</div>
          <div style="font-size: 11px; color: #334155; font-family: monospace;">Phone: <strong>${customer.mobile}</strong></div>
        </div>
        <div style="flex: 1.5; border-left: 1px solid #e2e8f0; padding-left: 12px;">
          <span style="font-size: 9.5px; font-weight: 800; color: #64748b; text-transform: uppercase;">Installation Site Address:</span>
          <div style="font-size: 12px; font-weight: 600; color: #0f172a;">${formatCustomerSiteSingleLine(customer)}</div>
          <div style="font-size: 10.5px; color: #0369a1; font-weight: bold; margin-top: 2px;">
            ${fittingScopeText ? `${fittingScopeText} • ` : ''}Total Units: ${totalUnits} Units (${totalArea.toFixed(2)} Sq.Ft)
          </div>
        </div>
      </div>

      <!-- Fabrication Schedule -->
      <table style="margin-bottom: 12px;">
        <thead>
          <tr style="background: #1e293b; color: white; font-size: 10px; text-transform: uppercase;">
            <th style="padding: 6px 8px; text-align: center; width: 45px;">Tag / #</th>
            <th style="padding: 6px 8px; text-align: center; width: 170px;">Elevation CAD &amp; Dimensions</th>
            <th style="padding: 6px 10px; text-align: left;">Product Typology &amp; Extrusion Specifications</th>
            <th style="padding: 6px 8px; text-align: center; width: 35px;">Qty</th>
            <th style="padding: 6px 8px; text-align: center; width: 65px;">Total Area</th>
            <th style="padding: 6px 8px; text-align: left; width: 160px;">Workshop Production QC</th>
          </tr>
        </thead>
        <tbody>${workshopRows}</tbody>
      </table>

      <!-- Site Installation & QC Checklist -->
      <div style="display: flex; gap: 12px; margin-bottom: 14px;">
        <div style="flex: 2; background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 6px; padding: 10px 12px;">
          <div style="font-size: 10.5px; font-weight: 800; color: #0f172a; text-transform: uppercase; margin-bottom: 6px;">
            On-Site Installation &amp; Inspection Quality Checklist:
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px; font-size: 10.5px; color: #334155;">
            <div>[ ] Wall opening plumb &amp; diagonal verified (< 3mm)</div>
            <div>[ ] Fasteners anchored with nylon plugs at 300mm pitch</div>
            <div>[ ] EPDM weather gasket seated continuously</div>
            <div>[ ] External neutral-cure silicone weather seal applied</div>
            <div>[ ] Sash alignment &amp; multi-point locking verified</div>
            <div>[ ] Protective tape intact until client handover</div>
          </div>
        </div>

        <div style="flex: 1; background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; display: flex; flex-col; justify-content: space-between;">
          <div>
            <div style="font-size: 10.5px; font-weight: 800; color: #0f172a; text-transform: uppercase; margin-bottom: 4px;">Sign-Offs:</div>
            <div style="font-size: 10px; color: #475569; margin-top: 15px;">Workshop Fabricator: ___________________</div>
            <div style="font-size: 10px; color: #475569; margin-top: 15px;">Site Fitting Lead: ___________________</div>
          </div>
          <div style="font-size: 10px; color: #475569; margin-top: 10px; border-top: 1px solid #e2e8f0; padding-top: 4px;">
            Client Site Sign-Off: ___________________
          </div>
        </div>
      </div>
    </body>
    </html>
    `;
  }

  // =========================================================================
  // 1B. BUILDER / ARCHITECT BOQ SCHEDULE TEMPLATE
  // =========================================================================
  if (template === 'builder_boq') {
    const esc = (s: unknown) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const boqRows = items
      .map(
        (it, idx) => `
        <tr>
          <td style="padding:6px 8px;border-bottom:1px solid #cbd5e1;text-align:center;font-family:monospace;">${idx + 1}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #cbd5e1;">
            <strong>${esc(it.name)}</strong>${showLocationTags && it.locationTag ? `<br/><span style="font-size:9.5px;color:#475569;">Tag: ${esc(it.locationTag)}</span>` : ''}
            ${showMaterialSpecs ? `<br/><span style="font-size:9px;color:#64748b;">${esc(it.profileBrand)} (${esc(it.colorFoil)}) • ${esc(it.glassPackage)}</span>` : ''}
          </td>
          <td style="padding:6px 8px;border-bottom:1px solid #cbd5e1;font-family:monospace;font-size:10px;">${esc(it.hsnCode || options?.hsnCode || '39252000')}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #cbd5e1;font-family:monospace;font-size:10px;">${getItemDimensionDisplays(it, dimMode).primary}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #cbd5e1;text-align:right;font-family:monospace;">${it.totalAreaSqFt.toFixed(2)}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #cbd5e1;text-align:center;font-family:monospace;">${it.quantity} ${esc(it.uqc || 'NOS')}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #cbd5e1;text-align:right;font-family:monospace;">${formatINR(it.ratePerSqFt)}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #cbd5e1;text-align:center;font-family:monospace;">${it.gstRate ?? gstRate}%</td>
          <td style="padding:6px 8px;border-bottom:1px solid #cbd5e1;text-align:right;font-family:monospace;font-weight:700;">${formatINR(it.subtotal + it.gstAmount)}</td>
        </tr>`
      )
      .join('');

    return `<!DOCTYPE html><html><head><meta charset="UTF-8"/><title>BOQ Quotation - ${esc(quoteNumber)}</title>
    <style>@page{size:A4 landscape;margin:10mm;}*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;}body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;font-size:10.5px;margin:0;padding:12px;}table{width:100%;border-collapse:collapse;}th{background:#0f172a;color:#fff;text-align:left;padding:7px 8px;font-size:9.5px;text-transform:uppercase;}</style></head>
    <body>
      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:10px;">
        <div>
          <div style="font-size:17px;font-weight:900;">BUILDER / ARCHITECT BILL OF QUANTITIES (BOQ)</div>
          <div style="font-size:11.5px;font-weight:700;">${esc(profile.shopName)}</div>
          <div style="font-size:10px;color:#475569;">${esc(formatShopFullAddress(profile))} • GSTIN: <span style="font-family:monospace;">${esc(profile.gstin)}</span></div>
        </div>
        <div style="text-align:right;font-family:monospace;font-size:10.5px;">
          <div><strong>Quote #:</strong> ${esc(quoteNumber)}</div>
          <div><strong>Date:</strong> ${esc(date)} • <strong>Valid:</strong> ${esc(validUntil)}</div>
          <div><strong>Client:</strong> ${esc(customer.companyName || customer.name)}</div>
          <div><strong>Site:</strong> ${esc(formatCustomerSiteSingleLine(customer))}</div>
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th style="text-align:center;">#</th><th>Item &amp; Technical Specification</th><th>HSN</th><th>Opening Size</th>
            <th style="text-align:right;">Area (Sq.Ft)</th><th style="text-align:center;">Qty</th>
            <th style="text-align:right;">Rate</th><th style="text-align:center;">GST</th><th style="text-align:right;">Total (Incl. Tax)</th>
          </tr>
        </thead>
        <tbody>${boqRows}</tbody>
      </table>
      <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
        <div style="font-size:10px;color:#475569;flex:1;">
          <strong>Total Area:</strong> ${totalArea.toFixed(2)} Sq.Ft • <strong>Total Units:</strong> ${totalUnits}
          ${quoteNotes ? `<div style="margin-top:4px;"><strong>Notes:</strong> ${esc(quoteNotes)}</div>` : ''}
        </div>
        <div style="min-width:260px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:8px 12px;font-family:monospace;">
          <div style="display:flex;justify-content:space-between;"><span>Taxable Subtotal:</span><strong>${formatINR(taxableSubtotal)}</strong></div>
          <div style="display:flex;justify-content:space-between;"><span>Total GST:</span><strong>${formatINR(gst)}</strong></div>
          <div style="display:flex;justify-content:space-between;"><span>Round Off:</span><strong>${formatRoundOff(roundOff)}</strong></div>
          <div style="display:flex;justify-content:space-between;border-top:1.5px solid #0f172a;margin-top:4px;padding-top:4px;font-size:13px;color:#047857;"><span>GRAND TOTAL:</span><strong>${formatINR(grandTotal)}</strong></div>
        </div>
      </div>
      ${renderPackageComparisonHtml(options)}
      ${renderFreeTierPdfFooterHtml(options)}
    </body></html>`;
  }

  // =========================================================================
  // 2. COMPACT EXECUTIVE B2B / CONTRACTOR SCHEDULE
  // =========================================================================
  if (template === 'compact') {
    const compactRows = items
      .map(
        (item, idx) => `
        <tr>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: center; font-family: monospace; font-weight: bold;">${idx + 1}</td>
          ${
            showCad
              ? `
          <td style="padding: 4px 6px; border-bottom: 1px solid #e2e8f0; text-align: center; width: 104px;">
            <div style="width: 96px; height: 70px; margin: 0 auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 4px; display: flex; align-items: center; justify-content: center;">
              ${generateElevationSvgString(item, svgPrintOpts)}
            </div>
          </td>
          `
              : ''
          }
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0;">
            <div style="font-weight: bold; color: #0f172a;">${item.name}${(() => {
            const cfgBadge = formatItemPanelConfigBadge(item);
            return cfgBadge ? ` <span style="font-weight:600;color:#4338ca;font-size:11px;">(${cfgBadge})</span>` : '';
          })()}</div>
            ${
              showLocationTags || showMaterialSpecs
                ? `<div style="font-size: 10.5px; color: #475569;">
              ${showLocationTags && item.locationTag ? `<strong style="color: #1e40af;">${item.locationTag}</strong>${showMaterialSpecs ? ' • ' : ''}` : ''}${
                    showMaterialSpecs
                      ? `${item.profileBrand} • ${item.glassPackage}${item.accessories.mosquitoMesh ? ' • SS304 Mesh' : ''}${
                          item.accessories.siteFitting ? ' • Installation Included' : ''
                        }`
                      : ''
                  }
            </div>`
                : ''
            }
          </td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-family: monospace; white-space: nowrap;">
            ${(() => {
              const dims = getItemDimensionDisplays(item, dimMode);
              return `<div>${dims.primary}</div>${
                dims.secondary ? `<div style="font-size: 9.5px; color: #64748b;">${dims.secondary}</div>` : ''
              }`;
            })()}
          </td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: center; font-weight: bold;">${item.quantity}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace;">${item.totalAreaSqFt.toFixed(2)}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace;">${
            item.pricingMode === 'fixed_unit'
              ? `₹${(item.fixedUnitPrice ?? Math.round(item.itemTotal / (item.quantity || 1))).toLocaleString('en-IN')}/unit`
              : `₹${item.ratePerSqFt}`
          }</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: bold; font-family: monospace;">₹${item.itemTotal.toLocaleString('en-IN')}</td>
        </tr>
      `
      )
      .join('');

    return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>${buildDocumentBaseTitle(customer.companyName || customer.name, quoteNumber)}</title>
      <style>
        @page { size: A4; margin: 10mm 12mm; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 16px; font-size: 11.5px; line-height: 1.35; background: #ffffff; }
        table { width: 100%; border-collapse: collapse; }
        .font-mono { font-family: monospace; }
        .text-right { text-align: right; }
        @media print {
          body { padding: 0; }
          .no-print { display: none !important; }
        }
      </style>
    </head>
    <body>
      <div class="no-print" style="margin-bottom: 12px; padding: 8px 12px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 6px; display: flex; justify-content: space-between; align-items: center;">
        <div style="font-size: 11px; font-weight: 600; color: #1e40af;">
          📋 Executive B2B Quotation Schedule (${quoteNumber})
        </div>
        <button onclick="window.print()" style="cursor: pointer; background: #2563eb; color: #ffffff; border: none; padding: 5px 12px; border-radius: 5px; font-size: 11px; font-weight: 700;">
          🖨️ Print / Save as PDF
        </button>
      </div>

      <div style="border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: flex-start;">
        <div>
          ${profile.companyLogoUrl ? `<img src="${profile.companyLogoUrl}" alt="${profile.shopName}" style="max-height: 38px; max-width: 140px; object-fit: contain; margin-bottom: 4px; display: block;" />` : ''}
          <div style="font-size: 18px; font-weight: 800; color: #0f172a;">${profile.shopName}</div>
          <div style="font-size: 11px; color: #475569;">${formatShopFullAddress(profile)} | GSTIN: <strong style="color: #0f172a;">${profile.gstin}</strong></div>
          <div style="font-size: 11px; color: #475569;">Phone: ${profile.mobile} | Email: ${profile.email}</div>
        </div>
        <div style="text-align: right;">
          <div style="background: #0f172a; color: white; display: inline-block; padding: 3px 8px; font-weight: bold; font-size: 10px; border-radius: 4px; letter-spacing: 0.5px;">ESTIMATE / QUOTATION</div>
          <div style="font-size: 17px; font-weight: 800; font-family: monospace; margin-top: 4px;">${quoteNumber}</div>
          <div style="font-family: monospace; font-size: 10.5px; color: #475569; margin-top: 2px;">
            <div>Date: <strong>${date}</strong> | Valid: <strong>${validUntil}</strong></div>
          </div>
        </div>
      </div>

      <div style="display: flex; gap: 12px; margin-bottom: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px;">
        <div style="flex: 1;">
          <div style="font-size: 9.5px; font-weight: 800; color: #64748b; text-transform: uppercase;">Quotation Issued To:</div>
          <div style="font-size: 13px; font-weight: bold;">${customer.companyName || customer.name}</div>
          <div style="font-size: 11px; color: #475569;">${customer.name} • ${customer.mobile}</div>
          <div style="font-family: monospace; font-weight: bold; color: #1e40af; font-size: 11px;">GSTIN: ${customer.gstin || 'None'}</div>
        </div>
        <div style="flex: 1; border-left: 1px solid #e2e8f0; padding-left: 12px;">
          <div style="font-size: 9.5px; font-weight: 800; color: #64748b; text-transform: uppercase;">Site Address:</div>
          <div style="font-size: 11.5px;">${formatCustomerSiteSingleLine(customer)}</div>
          <div style="font-size: 10.5px; color: #047857; font-weight: bold; margin-top: 2px;">
            ${fittingScopeText ? `${fittingScopeText} • ` : ''}Total: ${totalUnits} Units (${totalArea.toFixed(2)} Sq.Ft)
          </div>
        </div>
      </div>

      <table style="margin-bottom: 12px;">
        <thead>
          <tr style="background: #0f172a; color: white; font-size: 10px; text-transform: uppercase;">
            <th style="padding: 6px 8px; text-align: center; width: 28px;">#</th>
            ${showCad ? '<th style="padding: 6px 8px; text-align: center; width: 85px;">CAD View</th>' : ''}
            <th style="padding: 6px 8px; text-align: left;">Product Specification &amp; Tag</th>
            <th style="padding: 6px 8px; text-align: left;">Dimensions</th>
            <th style="padding: 6px 8px; text-align: center; width: 36px;">Qty</th>
            <th style="padding: 6px 8px; text-align: right;">Area (Sq.Ft)</th>
            <th style="padding: 6px 8px; text-align: right;">Rate (₹)</th>
            <th style="padding: 6px 8px; text-align: right;">Amount (₹)</th>
          </tr>
        </thead>
        <tbody>${compactRows}</tbody>
      </table>

      <div style="display: flex; gap: 12px; margin-bottom: 12px;">
        <div style="flex: 1; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px;">
          <div style="font-size: 9.5px; font-weight: 800; color: #64748b; text-transform: uppercase; margin-bottom: 4px;">Milestones &amp; Terms:</div>
          <div style="font-size: 10.5px; line-height: 1.4;">
            <div>• <strong>50% Advance</strong> upon booking confirmation</div>
            <div>• <strong>40% Dispatch</strong> upon fabrication inspection</div>
            <div>• <strong>10% Handover</strong> on site installation completion</div>
          </div>
          ${
            showBank
              ? `
          <div style="font-size: 10px; color: #334155; margin-top: 6px; border-top: 1px solid #e2e8f0; padding-top: 4px;">
            Bank: <strong>${profile.bankName}</strong> | A/C: <span class="font-mono">${profile.accountNo}</span> | IFSC: <span class="font-mono">${profile.ifscCode}</span>${profile.upiId?.trim() ? ` | UPI: <span class="font-mono" style="color: #047857;">${profile.upiId.trim()}</span>` : ''}
          </div>
          `
              : ''
          }
          ${
            quoteNotes
              ? `
          <div style="font-size: 10px; color: #1e293b; margin-top: 6px; border-top: 1px solid #cbd5e1; padding-top: 4px; white-space: pre-wrap;">
            <strong>Special Terms &amp; Remarks:</strong> ${quoteNotes.replace(/</g, '&lt;').replace(/>/g, '&gt;')}
          </div>
          `
              : ''
          }
        </div>

        <div style="flex: 1; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px;">
          <table style="font-size: 10.5px;">
            <tr>
              <td>Material Base Total:</td>
              <td class="text-right font-mono" style="font-weight: 600;">₹${materialBaseTotal.toLocaleString('en-IN')}</td>
            </tr>
            <tr>
              <td>Installation Charges:</td>
              <td class="text-right font-mono" style="font-weight: 600; color: ${siteFittingTotal === 0 ? '#047857' : '#0f172a'};">
                ${anyFitting && siteFittingTotal === 0 ? '₹0 (Included Free)' : `₹${siteFittingTotal.toLocaleString('en-IN')}`}
              </td>
            </tr>
            ${extraCharges
              .map(
                (c) => `<tr><td>${c.label || 'Extra'}:</td><td class="text-right font-mono" style="font-weight: 600;">₹${(Number(c.amount) || 0).toLocaleString('en-IN')}</td></tr>`
              )
              .join('')}
            <tr>
              <td style="border-top: 1px solid #e2e8f0; font-weight: 600;">Taxable Subtotal:</td>
              <td class="text-right font-mono" style="border-top: 1px solid #e2e8f0; font-weight: 600;">₹${taxableSubtotal.toLocaleString('en-IN')}</td>
            </tr>
            <tr>
              <td>GST (${gstRate}% Integrated / CGST+SGST):</td>
              <td class="text-right font-mono">₹${gst.toLocaleString('en-IN')}</td>
            </tr>
            ${
              roundOff !== 0
                ? `<tr>
              <td>Round Off:</td>
              <td class="text-right font-mono">${formatRoundOff(roundOff)}</td>
            </tr>`
                : ''
            }
            <tr style="border-top: 2px solid #0f172a; font-weight: bold; font-size: 13px; color: #047857;">
              <td>GRAND TOTAL (INR ₹):</td>
              <td class="text-right font-mono">₹${grandTotal.toLocaleString('en-IN')}</td>
            </tr>
          </table>
        </div>
      </div>

      ${renderSiteReferencePhotosHtml(options)}

      ${
        showSignatures
          ? `<div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 16px; padding-top: 8px; border-top: 1px solid #cbd5e1; font-size: 10.5px;">
        ${renderCustomerApprovalBlockHtml(options, 'Customer Approval / Signature')}
        <div class="text-right">For <strong>${profile.shopName}</strong>: Authorized Signatory</div>
      </div>`
          : ''
      }
      ${renderPackageComparisonHtml(options)}
      ${renderFreeTierPdfFooterHtml(options)}
    </body>
    </html>
    `;
  }

  // =========================================================================
  // 3. LUXURY VILLA / CLIENT PRESENTATION PROPOSAL
  // =========================================================================
  if (template === 'premium') {
    const luxuryRows = items
      .map((item, idx) => {
        const dims = getItemDimensionDisplays(item, dimMode);
        return `
        <div style="background: #ffffff; border: 1.5px solid #e2e8f0; border-radius: 10px; padding: 14px; margin-bottom: 12px; display: flex; gap: 16px; align-items: center; box-shadow: 0 1px 3px rgba(0,0,0,0.03);">
          <div style="text-align: center; width: 194px; shrink: 0;">
            <div style="width: 188px; height: 136px; margin: 0 auto; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 3px; box-sizing: border-box; display: flex; align-items: center; justify-content: center;">
              ${generateElevationSvgString(item, svgPrintOpts)}
            </div>
          </div>

          <div style="flex: 1;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start;">
              <div>
                <span style="background: #f1f5f9; color: #475569; font-size: 10px; font-weight: 800; padding: 2px 6px; border-radius: 4px; text-transform: uppercase;">Item #${idx + 1}</span>
                ${showLocationTags && item.locationTag ? `<span style="background: #e0f2fe; color: #0284c7; font-size: 10px; font-weight: 800; padding: 2px 6px; border-radius: 4px; margin-left: 6px;">${item.locationTag}</span>` : ''}
                <h3 style="margin: 4px 0 0 0; font-size: 15px; font-weight: 800; color: #0f172a;">${item.name}${(() => {
                  const cfgBadge = formatItemPanelConfigBadge(item);
                  return cfgBadge ? ` <span style="font-weight:600;color:#4338ca;font-size:12px;">(${cfgBadge})</span>` : '';
                })()}</h3>
              </div>
              <div style="text-align: right;">
                <div style="font-size: 16px; font-weight: 800; font-family: monospace; color: #0f172a;">₹${item.itemTotal.toLocaleString('en-IN')}</div>
                <div style="font-size: 10.5px; color: #64748b; font-family: monospace;">${
                  item.pricingMode === 'fixed_unit'
                    ? `₹${(item.fixedUnitPrice ?? Math.round(item.itemTotal / (item.quantity || 1))).toLocaleString('en-IN')}/unit (Fixed)`
                    : `₹${item.ratePerSqFt}/sq.ft`
                } • Qty: ${item.quantity}</div>
              </div>
            </div>

            ${
              showMaterialSpecs
                ? `<div style="margin-top: 8px; display: flex; flex-wrap: wrap; gap: 6px; font-size: 11px;">
              <span style="background: #f8fafc; border: 1px solid #cbd5e1; padding: 3px 8px; border-radius: 5px; color: #334155;">
                <strong>Profile:</strong> ${item.profileBrand} (${item.colorFoil || 'White'})
              </span>
              <span style="background: #f8fafc; border: 1px solid #cbd5e1; padding: 3px 8px; border-radius: 5px; color: #334155;">
                <strong>Glass:</strong> ${item.glassPackage}
              </span>
              ${item.accessories.mosquitoMesh ? '<span style="background: #ecfdf5; border: 1px solid #a7f3d0; padding: 3px 8px; border-radius: 5px; color: #065f46; font-weight: 600;">✓ SS304 Mosquito Mesh</span>' : ''}
              ${item.accessories.siteFitting ? '<span style="background: #eff6ff; border: 1px solid #bfdbfe; padding: 3px 8px; border-radius: 5px; color: #1e40af; font-weight: 600;">✓ Weather Seal Fitting</span>' : ''}
            </div>`
                : ''
            }

            <div style="margin-top: 6px; font-size: 10.5px; color: #64748b;">
              Total Area: <strong style="color: #0f172a;">${item.totalAreaSqFt.toFixed(2)} Sq.Ft</strong> • Dimensions: <span style="font-family: monospace;">${dims.parts.join(' / ')}</span>
            </div>
          </div>
        </div>
      `;
      })
      .join('');

    return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>${buildDocumentBaseTitle(customer.companyName || customer.name, quoteNumber)}</title>
      <style>
        @page { size: A4; margin: 10mm 14mm; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 16px; font-size: 12px; line-height: 1.4; background: #ffffff; }
        table { width: 100%; border-collapse: collapse; }
        .font-mono { font-family: monospace; }
        .text-right { text-align: right; }
        @media print {
          body { padding: 0; }
          .no-print { display: none !important; }
        }
      </style>
    </head>
    <body>
      <div class="no-print" style="margin-bottom: 14px; padding: 8px 14px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; display: flex; justify-content: space-between; align-items: center;">
        <div style="font-size: 12px; font-weight: 600; color: #1e40af;">
          ✨ Luxury Villa / Client Presentation Proposal (${quoteNumber})
        </div>
        <button onclick="window.print()" style="cursor: pointer; background: #1e3a8a; color: #ffffff; border: none; padding: 6px 14px; border-radius: 6px; font-size: 12px; font-weight: 700;">
          🖨️ Print / Save as PDF
        </button>
      </div>

      <!-- Luxury Navy & Gold Header -->
      <div style="background: linear-gradient(135deg, #0b1329 0%, #1e3a8a 100%); color: white; border-radius: 12px; padding: 18px 20px; margin-bottom: 14px; border-bottom: 3px solid #f59e0b; display: flex; justify-content: space-between; align-items: center;">
        <div>
          <div style="display: flex; items-center; gap: 12px;">
            ${profile.companyLogoUrl ? `<img src="${profile.companyLogoUrl}" alt="${profile.shopName}" style="max-height: 46px; max-width: 140px; object-fit: contain; background: white; border-radius: 6px; padding: 3px; display: inline-block; vertical-align: middle; margin-right: 10px;" />` : ''}
            <div style="display: inline-block; vertical-align: middle;">
              <h1 style="margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.3px; color: #ffffff;">${profile.shopName}</h1>
              <div style="color: #93c5fd; font-size: 12px; font-weight: 600;">${profile.tagline}</div>
            </div>
          </div>
          <div style="color: #cbd5e1; font-size: 11px; margin-top: 6px;">
            ${formatShopFullAddress(profile)} | GSTIN: <strong style="color: #ffffff;">${profile.gstin}</strong>
          </div>
          <div style="color: #cbd5e1; font-size: 11px; font-family: monospace;">
            Phone: ${profile.mobile} • Email: ${profile.email}
          </div>
        </div>

        <div style="text-align: right;">
          <div style="display: inline-block; background: #f59e0b; color: #0b1329; font-weight: 800; font-size: 10.5px; padding: 3px 10px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.5px;">
            PREMIUM PROPOSAL
          </div>
          <div style="font-size: 20px; font-weight: 800; font-family: monospace; color: #ffffff; margin-top: 6px;">${quoteNumber}</div>
          <div style="font-size: 11px; color: #93c5fd; font-family: monospace; margin-top: 3px;">
            <div>Date: <strong>${date}</strong></div>
            <div>Valid Until: <strong>${validUntil}</strong></div>
          </div>
        </div>
      </div>

      <!-- High-End Value Badges -->
      <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px;">
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; text-align: center;">
          <div style="font-size: 14px;">🛡️</div>
          <div style="font-size: 10px; font-weight: 800; color: #0f172a; text-transform: uppercase;">Class A Profile</div>
          <div style="font-size: 9px; color: #64748b;">DIN EN 12608 Standard</div>
        </div>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; text-align: center;">
          <div style="font-size: 14px;">🔇</div>
          <div style="font-size: 10px; font-weight: 800; color: #0f172a; text-transform: uppercase;">Acoustic Shield</div>
          <div style="font-size: 9px; color: #64748b;">Up to 38 dB Damping</div>
        </div>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; text-align: center;">
          <div style="font-size: 14px;">☀️</div>
          <div style="font-size: 10px; font-weight: 800; color: #0f172a; text-transform: uppercase;">10-Yr Guarantee</div>
          <div style="font-size: 9px; color: #64748b;">UV Anti-Discoloration</div>
        </div>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; text-align: center;">
          <div style="font-size: 14px;">🔒</div>
          <div style="font-size: 10px; font-weight: 800; color: #0f172a; text-transform: uppercase;">Security Locking</div>
          <div style="font-size: 9px; color: #64748b;">Multi-Point Transmission</div>
        </div>
      </div>

      <!-- Client & Site Info Card -->
      <div style="display: flex; gap: 14px; margin-bottom: 14px;">
        <div style="flex: 1; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 14px;">
          <div style="font-size: 10px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; margin-bottom: 2px;">Prepared Specially For:</div>
          <div style="font-size: 14px; font-weight: bold; color: #0f172a;">${customer.companyName || customer.name}</div>
          <div style="font-size: 11px; color: #475569;">Contact: ${customer.name} • ${customer.mobile}</div>
          <div style="font-family: monospace; font-size: 11px; color: #1e40af; margin-top: 2px;">GSTIN: ${customer.gstin || 'None'}</div>
        </div>

        <div style="flex: 1; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 14px;">
          <div style="font-size: 10px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; margin-bottom: 2px;">Site Residence:</div>
          <div style="font-size: 12px; color: #0f172a;">${formatCustomerSiteSingleLine(customer)}</div>
          <div style="font-size: 11px; color: #047857; font-weight: bold; margin-top: 2px;">
            ${fittingScopeText ? `${fittingScopeText} • ` : ''}${totalUnits} Units (${totalArea.toFixed(2)} Sq.Ft)
          </div>
        </div>
      </div>

      <!-- Item Cards -->
      <div style="margin-bottom: 16px;">
        <div style="font-weight: 800; font-size: 12px; text-transform: uppercase; color: #0f172a; margin-bottom: 8px; letter-spacing: 0.5px;">
          Architectural Window &amp; Door Engineering Schedule:
        </div>
        ${luxuryRows}
      </div>

      <!-- Milestones & Financials -->
      <div style="display: flex; gap: 14px; margin-bottom: 16px;">
        <div style="flex: 1; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px;">
          <div style="font-size: 10px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; margin-bottom: 6px;">Payment Milestones:</div>
          <div style="font-size: 11px; line-height: 1.5;">
            <div>• <strong>50% Advance</strong> upon profile extrusion booking</div>
            <div>• <strong>40% Material Dispatch</strong> after factory inspection</div>
            <div>• <strong>10% Final Handover</strong> post site glazing &amp; sealant</div>
          </div>
          ${
            showBank
              ? `
          <div style="font-size: 10.5px; color: #334155; margin-top: 8px; border-top: 1px solid #e2e8f0; padding-top: 6px;">
            Bank: <strong>${profile.bankName}</strong><br/>
            A/C: <span class="font-mono font-bold">${profile.accountNo}</span> | IFSC: <span class="font-mono">${profile.ifscCode}</span>${profile.upiId?.trim() ? `<br/>UPI ID: <span class="font-mono" style="color: #047857; font-weight: bold;">${profile.upiId.trim()}</span>` : ''}
          </div>
          `
              : ''
          }
          ${
            quoteNotes
              ? `
          <div style="font-size: 10px; color: #1e293b; margin-top: 8px; border-top: 1px solid #cbd5e1; padding-top: 6px; white-space: pre-wrap;">
            <strong>Special Terms &amp; Remarks:</strong> ${quoteNotes.replace(/</g, '&lt;').replace(/>/g, '&gt;')}
          </div>
          `
              : ''
          }
        </div>

        <div style="flex: 1; background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 12px;">
          <table style="font-size: 11px;">
            <tr>
              <td style="padding: 4px 0;">Material &amp; Extrusions:</td>
              <td class="text-right font-mono" style="font-weight: 600;">₹${materialBaseTotal.toLocaleString('en-IN')}</td>
            </tr>
            <tr>
              <td style="padding: 4px 0;">Installation Charges:</td>
              <td class="text-right font-mono" style="font-weight: 600; color: ${siteFittingTotal === 0 ? '#047857' : '#0f172a'};">
                ${anyFitting && siteFittingTotal === 0 ? '₹0 (Included Free)' : `₹${siteFittingTotal.toLocaleString('en-IN')}`}
              </td>
            </tr>
            ${extraCharges
              .map(
                (c) => `<tr><td style="padding: 4px 0;">${c.label || 'Additional Charge'}:</td><td class="text-right font-mono" style="font-weight: 600;">₹${(Number(c.amount) || 0).toLocaleString('en-IN')}</td></tr>`
              )
              .join('')}
            <tr>
              <td style="padding: 4px 0; border-top: 1px solid #e2e8f0; font-weight: 600;">Taxable Subtotal:</td>
              <td class="text-right font-mono" style="font-weight: 600; border-top: 1px solid #e2e8f0;">₹${taxableSubtotal.toLocaleString('en-IN')}</td>
            </tr>
            <tr>
              <td style="padding: 4px 0;">GST (${gstRate}% Integrated / CGST+SGST):</td>
              <td class="text-right font-mono">₹${gst.toLocaleString('en-IN')}</td>
            </tr>
            ${
              roundOff !== 0
                ? `<tr>
              <td style="padding: 4px 0;">Round Off:</td>
              <td class="text-right font-mono">${formatRoundOff(roundOff)}</td>
            </tr>`
                : ''
            }
            <tr style="border-top: 2px solid #0f172a; font-weight: bold; font-size: 14px; color: #047857;">
              <td style="padding: 6px 0;">GRAND TOTAL (INR ₹):</td>
              <td class="text-right font-mono">₹${grandTotal.toLocaleString('en-IN')}</td>
            </tr>
          </table>
        </div>
      </div>

      ${renderSiteReferencePhotosHtml(options)}

      ${
        showSignatures
          ? `<div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 20px; padding-top: 10px; border-top: 1px solid #cbd5e1; font-size: 11px;">
        ${renderCustomerApprovalBlockHtml(options, 'Client Proposal Acceptance')}
        <div class="text-right">
          <div>For <strong>${profile.shopName}</strong></div>
          <div style="margin-top: 26px; font-weight: 600;">Authorized Partner</div>
        </div>
      </div>`
          : ''
      }
      ${renderPackageComparisonHtml(options)}
      ${renderFreeTierPdfFooterHtml(options)}
    </body>
    </html>
    `;
  }

  // =========================================================================
  // 4. ARCHITECTURAL CAD SPECIFICATION (DEFAULT / ENGINEERING BLUEPRINT)
  // =========================================================================
  const architecturalItemRows = items
    .map((item, idx) => {
      const dims = getItemDimensionDisplays(item, dimMode);
      return `
      <tr>
        <td style="padding: 8px 4px; border-bottom: 1px solid #e2e8f0; text-align: center; font-family: monospace; width: 26px;">${idx + 1}</td>
        ${
          showCad
            ? `
        <td style="padding: 8px 6px; border-bottom: 1px solid #e2e8f0; text-align: center; width: 182px; vertical-align: middle;">
          <div style="width: 174px; height: 126px; margin: 0 auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 3px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; box-shadow: 0 1px 2px rgba(0,0,0,0.05);">
            ${generateElevationSvgString(item, svgPrintOpts)}
          </div>
        </td>
        `
            : ''
        }
        <td style="padding: 8px 8px; border-bottom: 1px solid #e2e8f0; min-width: 195px; vertical-align: middle;">
          <div style="font-weight: 700; color: #0f172a; font-size: 12.5px; line-height: 1.3;">${item.name}</div>
          ${(() => {
            const cfgBadge = formatItemPanelConfigBadge(item);
            const hasLoc = showLocationTags && item.locationTag;
            if (!cfgBadge && !hasLoc) return '';
            return `<div style="display: flex; flex-wrap: wrap; gap: 4px; margin-top: 3px;">${
              cfgBadge
                ? `<span style="display: inline-block; background: #eef2ff; color: #4338ca; border: 1px solid #c7d2fe; border-radius: 4px; padding: 1px 5px; font-size: 10px; font-weight: 600;">${cfgBadge}</span>`
                : ''
            }${
              hasLoc
                ? `<span style="display: inline-block; background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; border-radius: 4px; padding: 1px 5px; font-size: 10px; font-weight: 700;">${item.locationTag}</span>`
                : ''
            }</div>`;
          })()}
          ${
            showMaterialSpecs
              ? `<div style="font-size: 10.5px; color: #64748b; line-height: 1.35; margin-top: 3px;">
            ${item.profileBrand} • ${item.glassPackage}${item.accessories.mosquitoMesh ? ' • SS304 Mesh' : ''}${
                  item.accessories.siteFitting
                    ? (item.fittingCostPerSqFt ?? 40) === 0
                      ? ' • <strong style="color: #047857;">Install: Free</strong>'
                      : ` • <strong>Install: ₹${item.fittingCostPerSqFt ?? 40}/sq.ft</strong>`
                    : ''
                }
          </div>`
              : ''
          }
        </td>
        <td style="padding: 8px 6px; border-bottom: 1px solid #e2e8f0; font-family: monospace; font-size: 10.5px; max-width: 112px;">
          <div style="font-weight: 600; color: #0f172a;">${dims.primary}</div>
          ${dims.secondary ? `<div style="font-size: 9.5px; color: #64748b;">${dims.secondary}</div>` : ''}
        </td>
        <td style="padding: 8px 5px; border-bottom: 1px solid #e2e8f0; text-align: center; font-weight: bold; width: 32px;">${item.quantity}</td>
        <td style="padding: 8px 5px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace; font-size: 11px; width: 52px;">${item.totalAreaSqFt.toFixed(2)}</td>
        <td style="padding: 8px 5px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace; font-size: 11px; width: 54px;">${
          item.pricingMode === 'fixed_unit'
            ? `₹${(item.fixedUnitPrice ?? Math.round(item.itemTotal / (item.quantity || 1))).toLocaleString('en-IN')}/unit`
            : `₹${item.ratePerSqFt}`
        }</td>
        <td style="padding: 8px 6px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: bold; font-family: monospace; font-size: 11.5px; width: 72px;">₹${item.itemTotal.toLocaleString('en-IN')}</td>
      </tr>
    `;
    })
    .join('');

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>${buildDocumentBaseTitle(customer.companyName || customer.name, quoteNumber)}</title>
      <style>
        @page { size: A4; margin: 12mm 15mm; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px; font-size: 12px; line-height: 1.4; background: #ffffff; }
        table { width: 100%; border-collapse: collapse; }
        .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 16px; }
        .badge { display: inline-block; padding: 4px 10px; font-weight: bold; border-radius: 4px; font-size: 11px; text-transform: uppercase; }
        .box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-bottom: 16px; }
        .text-right { text-align: right; }
        .font-mono { font-family: monospace; }
        @media print {
          body { padding: 0; }
          .no-print { display: none !important; }
        }
      </style>
    </head>
    <body>
      <div class="no-print" style="margin-bottom: 16px; padding: 10px 14px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; display: flex; justify-content: space-between; align-items: center;">
        <div style="font-size: 12px; font-weight: 600; color: #1e40af;">
          📄 <strong>uPVC Craft Pro</strong> — Architectural CAD Specification Sheet (${quoteNumber})
        </div>
        <button onclick="window.print()" style="cursor: pointer; background: #2563eb; color: #ffffff; border: none; padding: 6px 14px; border-radius: 6px; font-size: 12px; font-weight: 700;">
          🖨️ Print / Save as PDF
        </button>
      </div>

      <div class="header">
        <div>
          ${profile.companyLogoUrl ? `<img src="${profile.companyLogoUrl}" alt="${profile.shopName}" style="max-height: 48px; max-width: 160px; object-fit: contain; margin-bottom: 6px; display: block;" />` : ''}
          <h1 style="margin: 0; font-size: 20px; color: #0f172a;">${profile.shopName}</h1>
          <div style="font-weight: 600; color: #1d4ed8; font-size: 12px;">${profile.tagline}</div>
          <div style="color: #475569; font-size: 11px; margin-top: 4px;">${formatShopFullAddress(profile)}</div>
          <div style="color: #475569; font-size: 11px; font-family: monospace;">Phone: ${profile.mobile} | Email: ${profile.email}</div>
          <div style="margin-top: 4px;"><span class="badge" style="background: #e2e8f0; color: #0f172a;">GSTIN: ${profile.gstin}</span></div>
        </div>
        <div class="text-right">
          <div class="badge" style="background: #1e3a8a; color: white;">ESTIMATE / QUOTATION</div>
          <div style="font-size: 18px; font-weight: bold; font-family: monospace; margin-top: 6px;">${quoteNumber}</div>
          <div style="font-family: monospace; font-size: 11px; color: #475569; margin-top: 4px;">
            <div>Date: <strong>${date}</strong></div>
            <div>Valid Until: <strong>${validUntil}</strong></div>
          </div>
        </div>
      </div>

      <div style="display: flex; gap: 16px; margin-bottom: 16px;">
        <div class="box" style="flex: 1;">
          <div style="font-size: 10px; font-weight: bold; color: #64748b; text-transform: uppercase; margin-bottom: 4px;">Quotation Issued To:</div>
          <div style="font-size: 14px; font-weight: bold;">${customer.companyName || customer.name}</div>
          ${customer.companyName ? `<div style="font-size: 11px;">Contact: ${customer.name}</div>` : ''}
          <div style="font-family: monospace; font-size: 11px;">Phone: ${customer.mobile}</div>
          <div style="font-family: monospace; font-weight: bold; color: #1e40af; margin-top: 4px;">GSTIN: ${customer.gstin || 'None'}</div>
        </div>

        <div class="box" style="flex: 1;">
          <div style="font-size: 10px; font-weight: bold; color: #64748b; text-transform: uppercase; margin-bottom: 4px;">Site / Installation Address:</div>
          <div style="font-size: 12px;">${customer.shippingAddress || customer.address}</div>
          ${formatCustomerCityState(customer) ? `<div style="font-weight: 600; font-size: 11px; margin-top: 4px;">${formatCustomerCityState(customer)}</div>` : ''}
          ${
            fittingScopeText
              ? `<div style="font-size: 11px; color: #047857; font-weight: bold; margin-top: 2px;">${fittingScopeText}</div>`
              : ''
          }
        </div>
      </div>

      <div style="margin-bottom: 16px;">
        <div style="font-weight: bold; font-size: 11px; text-transform: uppercase; margin-bottom: 6px; color: #334155;">Configured UPVC Products (${totalUnits} Units • ${totalArea.toFixed(2)} Sq.Ft)</div>
        <table>
          <thead>
            <tr style="background: #f1f5f9; text-align: left; font-size: 10px; text-transform: uppercase; color: #475569;">
              <th style="padding: 8px 4px; border-bottom: 2px solid #cbd5e1; text-align: center; width: 26px;">#</th>
              ${showCad ? '<th style="padding: 8px 6px; border-bottom: 2px solid #cbd5e1; text-align: center; width: 182px;">Elevation (CAD)</th>' : ''}
              <th style="padding: 8px 8px; border-bottom: 2px solid #cbd5e1; min-width: 195px;">Product Specification</th>
              <th style="padding: 8px 6px; border-bottom: 2px solid #cbd5e1; max-width: 112px;">Dimensions</th>
              <th style="padding: 8px 5px; border-bottom: 2px solid #cbd5e1; text-align: center; width: 32px;">Qty</th>
              <th style="padding: 8px 5px; border-bottom: 2px solid #cbd5e1; text-align: right; width: 52px;">Area</th>
              <th style="padding: 8px 5px; border-bottom: 2px solid #cbd5e1; text-align: right; width: 54px;">Rate (₹)</th>
              <th style="padding: 8px 6px; border-bottom: 2px solid #cbd5e1; text-align: right; width: 72px;">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            ${architecturalItemRows}
          </tbody>
        </table>
      </div>

      <div style="display: flex; gap: 16px; margin-bottom: 16px;">
        <div class="box" style="flex: 1;">
          <div style="font-size: 10px; font-weight: bold; color: #64748b; text-transform: uppercase; margin-bottom: 4px;">Payment Milestones &amp; Terms:</div>
          <div style="font-size: 11px; line-height: 1.5;">
            <div>• <strong>50% Advance</strong> upon quotation confirmation and profile booking</div>
            <div>• <strong>40% Dispatch</strong> upon fabrication completion and pre-dispatch inspection</div>
            <div>• <strong>10% Handover</strong> upon on-site fitting, glazing, and silicone sealing</div>
          </div>
          ${
            showBank
              ? `
          <div style="font-size: 10.5px; color: #334155; margin-top: 8px; border-top: 1px solid #e2e8f0; padding-top: 6px;">
            Bank: <strong>${profile.bankName}</strong> | A/C: <span class="font-mono font-bold">${profile.accountNo}</span> | IFSC: <span class="font-mono">${profile.ifscCode}</span>${profile.upiId?.trim() ? ` | UPI: <span class="font-mono" style="color: #047857;">${profile.upiId.trim()}</span>` : ''}
          </div>
          `
              : ''
          }
          ${
            quoteNotes
              ? `
          <div style="font-size: 10px; color: #1e293b; margin-top: 6px; border-top: 1px solid #cbd5e1; padding-top: 4px; white-space: pre-wrap;">
            <strong>Special Terms &amp; Remarks:</strong> ${quoteNotes.replace(/</g, '&lt;').replace(/>/g, '&gt;')}
          </div>
          `
              : `
          <div style="font-size: 10px; color: #64748b; margin-top: 6px; border-top: 1px solid #e2e8f0; padding-top: 4px;">
            10-Year UPVC Profile Warranty against discoloration. 1-Year hardware warranty.
          </div>
          `
          }
        </div>

        <div class="box" style="flex: 1;">
          <table style="font-size: 11px;">
            <tr>
              <td style="padding: 4px 0;">Material &amp; Fabrication Base:</td>
              <td class="text-right font-mono" style="font-weight: 600;">₹${materialBaseTotal.toLocaleString('en-IN')}</td>
            </tr>
            <tr>
              <td style="padding: 4px 0;">Installation Charges:</td>
              <td class="text-right font-mono" style="font-weight: 600; color: ${siteFittingTotal === 0 ? '#047857' : '#0f172a'};">
                ${
                  anyFitting && siteFittingTotal === 0
                    ? '₹0 (Included Free)'
                    : `₹${siteFittingTotal.toLocaleString('en-IN')}`
                }
              </td>
            </tr>
            ${extraCharges
              .map(
                (c) => `
              <tr>
                <td style="padding: 4px 0; color: #334155;">${c.label || 'Additional Charge'}:</td>
                <td class="text-right font-mono" style="font-weight: 600;">₹${(Number(c.amount) || 0).toLocaleString('en-IN')}</td>
              </tr>
            `
              )
              .join('')}
            <tr>
              <td style="padding: 4px 0; border-top: 1px solid #e2e8f0; font-weight: 600;">Taxable Subtotal:</td>
              <td class="text-right font-mono" style="font-weight: 600; border-top: 1px solid #e2e8f0;">₹${taxableSubtotal.toLocaleString('en-IN')}</td>
            </tr>
            <tr>
              <td style="padding: 4px 0;">GST (${gstRate}% Integrated / CGST+SGST):</td>
              <td class="text-right font-mono">₹${gst.toLocaleString('en-IN')}</td>
            </tr>
            ${
              roundOff !== 0
                ? `<tr>
              <td style="padding: 4px 0;">Round Off:</td>
              <td class="text-right font-mono">${formatRoundOff(roundOff)}</td>
            </tr>`
                : ''
            }
            <tr style="border-top: 2px solid #0f172a; font-weight: bold; font-size: 14px; color: #047857;">
              <td style="padding: 6px 0;">GRAND TOTAL (INR ₹):</td>
              <td class="text-right font-mono">₹${grandTotal.toLocaleString('en-IN')}</td>
            </tr>
          </table>
        </div>
      </div>

      ${
        showTerms && profile.termsAndConditions && profile.termsAndConditions.length > 0
          ? `
      <div style="margin-bottom: 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px;">
        <div style="font-size: 10px; font-weight: bold; color: #475569; text-transform: uppercase; margin-bottom: 4px;">Terms &amp; Conditions / Quality Scope:</div>
        <ol style="margin: 0; padding-left: 18px; font-size: 10.5px; color: #475569; line-height: 1.45;">
          ${profile.termsAndConditions.map((t) => `<li>${t}</li>`).join('')}
        </ol>
      </div>
      `
          : ''
      }

      ${renderSiteReferencePhotosHtml(options)}

      ${
        showSignatures
          ? `<div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 20px; padding-top: 10px; border-top: 1px solid #cbd5e1; font-size: 11px;">
        ${renderCustomerApprovalBlockHtml(options, 'Customer Acceptance Signature')}
        <div class="text-right">
          <div>For <strong>${profile.shopName}</strong></div>
          <div style="margin-top: 26px; font-weight: 600;">Proprietor / Authorized Partner</div>
        </div>
      </div>`
          : ''
      }
      ${renderPackageComparisonHtml(options)}
      ${renderFreeTierPdfFooterHtml(options)}
    </body>
    </html>
  `;
}

/**
 * Generates printable GST Credit Note or Debit Note HTML.
 */
export function generateCreditDebitNoteHtml(
  note: CreditDebitNote,
  profile: BusinessProfile
): string {
  const esc = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const heading = note.type === 'credit' ? 'GST CREDIT NOTE' : 'GST DEBIT NOTE';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${esc(note.noteNumber)} - ${heading}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 18px; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    th, td { padding: 8px 10px; border-bottom: 1px solid #cbd5e1; text-align: left; }
    th { background: #f1f5f9; font-size: 10.5px; text-transform: uppercase; }
    .text-right { text-align: right; }
    .font-mono { font-family: monospace; }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:12px;margin-bottom:14px;">
    <div>
      <div style="font-size:18px;font-weight:800;">${esc(profile.shopName)}</div>
      <div style="font-size:11px;color:#475569;">${esc(formatShopFullAddress(profile))}</div>
      <div style="font-size:11px;font-family:monospace;">GSTIN: <strong>${esc(profile.gstin)}</strong></div>
    </div>
    <div style="text-align:right;">
      <div style="display:inline-block;background:${note.type === 'credit' ? '#d97706' : '#1d4ed8'};color:#fff;padding:4px 10px;border-radius:5px;font-weight:800;font-size:11px;">${heading}</div>
      <div style="font-size:17px;font-weight:800;font-family:monospace;margin-top:4px;">${esc(note.noteNumber)}</div>
      <div style="font-size:11px;color:#475569;font-family:monospace;">Date: ${esc(note.noteDate)}</div>
    </div>
  </div>
  <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;display:flex;justify-content:space-between;gap:14px;">
    <div>
      <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;">Party / Recipient</div>
      <div style="font-weight:700;font-size:13px;">${esc(note.customerName)}</div>
      <div style="font-family:monospace;font-size:11px;">GSTIN: ${esc(note.customerGstin || 'Unregistered')}</div>
      <div style="font-size:11px;">Place of Supply: ${esc(note.placeOfSupply || '-')}</div>
    </div>
    <div style="text-align:right;">
      <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;">Original Document Ref</div>
      <div style="font-family:monospace;font-weight:700;color:#1d4ed8;">${esc(note.originalInvoiceNumber)}</div>
      <div style="font-size:11px;color:#475569;">Invoice Date: ${esc(note.originalInvoiceDate)}</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Reason / Particulars</th>
        <th>HSN / SAC</th>
        <th class="text-right">Taxable Value</th>
        <th class="text-right">GST Rate</th>
        <th class="text-right">Total Adjustment</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>${esc(note.reason)}</strong>${note.notes ? `<div style="font-size:11px;color:#475569;">${esc(note.notes)}</div>` : ''}</td>
        <td class="font-mono">${esc(note.hsnCode)}</td>
        <td class="text-right font-mono">${formatINR(note.taxableAmount)}</td>
        <td class="text-right font-mono">${note.gstRate}%</td>
        <td class="text-right font-mono"><strong>${formatINR(note.totalAmount)}</strong></td>
      </tr>
    </tbody>
  </table>
  <div style="margin-top:14px;text-align:right;font-family:monospace;font-size:12px;">
    ${note.supplyType === 'intra'
      ? `CGST: ${formatINR(note.cgst)} | SGST: ${formatINR(note.sgst)}`
      : note.supplyType === 'inter'
      ? `IGST: ${formatINR(note.igst)}`
      : 'Tax: Nil / Exempt'}
    <div style="font-size:15px;font-weight:800;margin-top:4px;">Total ${note.type === 'credit' ? 'Credit' : 'Debit'} Amount: ${formatINR(note.totalAmount)}</div>
  </div>
  <div style="margin-top:10px;font-size:11px;color:#334155;"><strong>Amount in Words:</strong> ${numberToIndianCurrencyWords(note.totalAmount)}</div>
  <div style="margin-top:28px;display:flex;justify-content:space-between;border-top:1px solid #cbd5e1;padding-top:10px;font-size:11px;">
    <div>Receiver Signatory</div>
    <div>For <strong>${esc(profile.shopName)}</strong> — Authorized Signatory</div>
  </div>
</body>
</html>`;
}

/**
 * Generates an official printable Payment Receipt Voucher PDF/HTML (supports Multi-Invoice & GSTR-1 Table 11 Service Advances).
 */
export function generateReceiptVoucherHtml(
  receipt: CustomerReceipt,
  profile: BusinessProfile
): string {
  const esc = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const serviceRate = receipt.isServiceAdvance ? (receipt.serviceGstRate ?? 18) : 0;
  const serviceTaxable =
    receipt.isServiceAdvance && serviceRate > 0
      ? roundCurrency((receipt.totalAmount * 100) / (100 + serviceRate))
      : receipt.totalAmount;
  const serviceTax = receipt.isServiceAdvance ? roundCurrency(receipt.totalAmount - serviceTaxable) : 0;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${esc(receipt.receiptNumber)} - Payment Receipt</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 18px; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    th, td { padding: 8px 10px; border-bottom: 1px solid #cbd5e1; text-align: left; }
    th { background: #f1f5f9; font-size: 10.5px; text-transform: uppercase; }
    .text-right { text-align: right; }
    .font-mono { font-family: monospace; }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:12px;margin-bottom:14px;">
    <div>
      <div style="font-size:18px;font-weight:800;">${esc(profile.shopName)}</div>
      <div style="font-size:11px;color:#475569;">${esc(formatShopFullAddress(profile))}</div>
      <div style="font-size:11px;font-family:monospace;">Mobile: ${esc(profile.mobile)} ${profile.gstin ? `• GSTIN: <strong>${esc(profile.gstin)}</strong>` : ''}</div>
    </div>
    <div style="text-align:right;">
      <div style="display:inline-block;background:#047857;color:#fff;padding:4px 10px;border-radius:5px;font-weight:800;font-size:11px;">
        ${receipt.isServiceAdvance ? 'GST RECEIPT VOUCHER (SERVICE ADVANCE)' : 'PAYMENT RECEIPT VOUCHER'}
      </div>
      <div style="font-size:17px;font-weight:800;font-family:monospace;margin-top:4px;">${esc(receipt.receiptNumber)}</div>
      <div style="font-size:11px;color:#475569;font-family:monospace;">Date: ${esc(receipt.date)}</div>
    </div>
  </div>

  <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;display:flex;justify-content:space-between;gap:14px;">
    <div>
      <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;">Received With Thanks From</div>
      <div style="font-weight:700;font-size:13px;">${esc(receipt.customerName)}</div>
      <div style="font-family:monospace;font-size:11px;">GSTIN: ${esc(receipt.customerGstin || 'Unregistered')}</div>
    </div>
    <div style="text-align:right;">
      <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;">Payment Instrument</div>
      <div style="font-family:monospace;font-weight:700;color:#1d4ed8;">Mode: ${esc(receipt.mode)}</div>
      <div style="font-family:monospace;font-size:11px;color:#475569;">Ref / UTR: ${esc(receipt.refNo || '-')}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Invoice / Advance Allocation</th>
        <th class="text-right">Amount Adjusted (₹)</th>
      </tr>
    </thead>
    <tbody>
      ${receipt.allocations
        .map(
          (a) => `<tr><td>Settlement against Invoice <strong>${esc(a.invoiceNumber)}</strong></td><td class="text-right font-mono">${formatINR(a.amount)}</td></tr>`
        )
        .join('')}
      ${
        receipt.unappliedAmount > 0
          ? `<tr><td>Unapplied Customer Advance Credit${receipt.isServiceAdvance ? ` (GSTR-1 Table 11 Service Advance @ ${serviceRate}% GST)` : ''}</td><td class="text-right font-mono">${formatINR(receipt.unappliedAmount)}</td></tr>`
          : ''
      }
    </tbody>
  </table>

  ${
    receipt.isServiceAdvance
      ? `<div style="margin-top:10px;padding:10px;border:1px solid #bfdbfe;background:#eff6ff;border-radius:6px;font-size:11px;">
          <strong>GSTR-1 Table 11 Service Advance Breakup (${serviceRate}% GST):</strong>
          Taxable Base: <strong>${formatINR(serviceTaxable)}</strong> • Output GST: <strong>${formatINR(serviceTax)}</strong>
        </div>`
      : ''
  }

  <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;background:#0f172a;color:#fff;padding:10px 14px;border-radius:8px;">
    <span style="font-weight:700;">TOTAL AMOUNT RECEIVED:</span>
    <span style="font-family:monospace;font-size:16px;font-weight:800;color:#34d399;">${formatINR(receipt.totalAmount)}</span>
  </div>
  <div style="margin-top:8px;font-size:11px;color:#334155;"><strong>Amount in Words:</strong> ${numberToIndianCurrencyWords(receipt.totalAmount)}</div>
  ${receipt.notes ? `<div style="margin-top:6px;font-size:11px;color:#475569;"><strong>Remarks:</strong> ${esc(receipt.notes)}</div>` : ''}
  <div style="margin-top:28px;display:flex;justify-content:space-between;border-top:1px solid #cbd5e1;padding-top:10px;font-size:11px;">
    <div>Payer Acknowledgement</div>
    <div>For <strong>${esc(profile.shopName)}</strong> — Authorized Signatory</div>
  </div>
</body>
</html>`;
}

export interface CuttingLabelPrintOptions {
  layout?: 'a4-grid' | 'thermal';
  shopName?: string;
}

/**
 * Generates printable A4 Sticker Grid (3 columns) or 100×50mm Thermal Label Roll HTML
 * for profile cut pieces: Job #, Customer Name, Window Tag, Profile Section,
 * Cut Length (mm), Miter Angles (45°/45° or 90°/90°), and Finish.
 */
export function generateCuttingLabelsPrintHtml(
  labels: Array<{
    jobNumber: string;
    customerName: string;
    windowTag: string;
    profileSection: string;
    cutPiece: string;
    cutLengthMm: number;
    miterAngles: string;
    finish: string;
    reinforcementLengthMm?: number;
  }>,
  profile?: Partial<BusinessProfile>,
  options: CuttingLabelPrintOptions = {}
): string {
  const layout = options.layout === 'thermal' ? 'thermal' : 'a4-grid';
  const shopName = (options.shopName || profile?.shopName || '').trim();
  const esc = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const safeLabels = Array.isArray(labels) ? labels : [];
  const cardsHtml = safeLabels
    .map(
      (lb, idx) => `
      <div class="sticker">
        <div class="sticker-top">
          <span class="job-no">${esc(lb.jobNumber)}</span>
          <span class="tag-pill">${esc(lb.windowTag)}</span>
        </div>
        <div class="customer">${esc(lb.customerName)}${shopName ? ` • ${esc(shopName)}` : ''}</div>
        <div class="profile">${esc(lb.profileSection)}</div>
        <div class="piece">${esc(lb.cutPiece)}</div>
        <div class="sticker-bottom">
          <div class="cut-len">${Math.round(lb.cutLengthMm)} <span class="unit">mm</span></div>
          <div class="meta">
            <div><strong>Cut:</strong> ${esc(lb.miterAngles)}</div>
            <div><strong>Finish:</strong> ${esc(lb.finish)}</div>
            ${lb.reinforcementLengthMm ? `<div><strong>GI:</strong> ${Math.round(lb.reinforcementLengthMm)} mm</div>` : ''}
          </div>
        </div>
        <div class="seq">#${idx + 1} / ${safeLabels.length}</div>
      </div>`
    )
    .join('\n');

  const isThermal = layout === 'thermal';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Cutting Labels (${isThermal ? 'Thermal 100x50mm' : 'A4 Grid'})</title>
  <style>
    @page {
      size: ${isThermal ? '100mm 50mm' : 'A4 portrait'};
      margin: ${isThermal ? '1.5mm' : '7mm'};
    }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: ${isThermal ? '0' : '4mm'};
      background: #fff;
    }
    .grid {
      ${
        isThermal
          ? 'display: block;'
          : 'display: grid; grid-template-columns: repeat(3, 1fr); gap: 3.5mm;'
      }
    }
    .sticker {
      border: 1.5px solid #0f172a;
      border-radius: 4px;
      padding: ${isThermal ? '2.5mm 3mm' : '2.5mm'};
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      position: relative;
      break-inside: avoid;
      page-break-inside: avoid;
      ${isThermal ? 'width: 96mm; height: 46mm; page-break-after: always; margin: 0 auto;' : 'min-height: 36mm;'}
    }
    .sticker:last-child { page-break-after: auto; }
    .sticker-top { display: flex; justify-content: space-between; align-items: center; gap: 4px; border-bottom: 1px solid #cbd5e1; padding-bottom: 2px; }
    .job-no { font-family: monospace; font-size: ${isThermal ? '10pt' : '8.5pt'}; font-weight: 800; color: #1d4ed8; }
    .tag-pill { background: #0f172a; color: #fff; font-size: ${isThermal ? '8.5pt' : '7pt'}; font-weight: 800; padding: 1px 5px; border-radius: 3px; max-width: 55%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .customer { font-size: ${isThermal ? '8pt' : '6.8pt'}; color: #334155; font-weight: 600; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .profile { font-size: ${isThermal ? '9pt' : '7.5pt'}; font-weight: 800; color: #0f172a; margin-top: 2px; line-height: 1.15; }
    .piece { font-size: ${isThermal ? '7.5pt' : '6.5pt'}; color: #475569; margin-top: 1px; }
    .sticker-bottom { display: flex; justify-content: space-between; align-items: flex-end; gap: 6px; margin-top: 4px; border-top: 1px dashed #94a3b8; padding-top: 3px; }
    .cut-len { font-family: monospace; font-size: ${isThermal ? '18pt' : '13pt'}; font-weight: 900; line-height: 1; color: #0f172a; }
    .cut-len .unit { font-size: ${isThermal ? '9pt' : '7.5pt'}; font-weight: 700; color: #475569; }
    .meta { font-size: ${isThermal ? '7.5pt' : '6.5pt'}; text-align: right; line-height: 1.25; }
    .seq { position: absolute; bottom: 1.5mm; right: 2mm; font-size: 6pt; color: #94a3b8; font-family: monospace; display: ${isThermal ? 'block' : 'none'}; }
    @media print {
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  ${
    !isThermal
      ? `<div class="no-print" style="margin-bottom:8px;font-size:11px;color:#475569;"><strong>Cutting Labels A4 Grid</strong> — ${safeLabels.length} sticker(s) ready to print.</div>`
      : ''
  }
  <div class="grid">
    ${cardsHtml || '<div style="padding:12px;font-size:12px;color:#64748b;">No cut-piece labels generated.</div>'}
  </div>
</body>
</html>`;
}

export type { FabricationJobCard };
