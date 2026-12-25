import { BusinessProfile, Invoice } from '../types';
import {
  allocatePaiseProportionally,
  computeLineTaxDetails,
  computeMultiRateInvoiceSummary,
  dateStringToIso,
  explainSupplyTaxTreatment,
  fromPaise,
  roundCurrency,
  toPaise,
  validateRule46InvoiceNumber,
} from './calculations';
import { INDIAN_GST_STATES, verifyGstinChecksum } from './gstLookup';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import {
  addOperationBreadcrumb,
  createCorrelationId,
  reportOperationFailure,
} from '../lib/monitoring';

export interface NicEInvoicePayload {
  Version: '1.1';
  TranDtls: {
    TaxSch: 'GST';
    SupTyp: 'B2B' | 'SEZWP' | 'SEZWOP' | 'EXPWP' | 'EXPWOP';
    RegRev: 'Y' | 'N';
    EcmGstin: null;
    IgstOnIntra: 'N';
  };
  DocDtls: {
    Typ: 'INV';
    No: string;
    Dt: string; // DD/MM/YYYY
  };
  SellerDtls: {
    Gstin: string;
    LglNm: string;
    TrdNm: string;
    Addr1: string;
    Loc: string;
    Pin: number;
    Stcd: string;
    Ph?: string;
    Em?: string;
  };
  BuyerDtls: {
    Gstin: string;
    LglNm: string;
    TrdNm: string;
    Pos: string;
    Addr1: string;
    Loc: string;
    Pin: number;
    Stcd: string;
    Ph?: string;
    Em?: string;
  };
  ShipDtls?: {
    Gstin?: string;
    LglNm: string;
    TrdNm: string;
    Addr1: string;
    Loc: string;
    Pin: number;
    Stcd: string;
  };
  ItemList: Array<{
    SlNo: string;
    PrdDesc: string;
    IsServc: 'Y' | 'N';
    HsnCd: string;
    Qty: number;
    Unit: string;
    UnitPrice: number;
    TotAmt: number;
    Discount: number;
    AssAmt: number;
    GstRt: number;
    IgstAmt: number;
    CgstAmt: number;
    SgstAmt: number;
    TotItemVal: number;
  }>;
  ValDtls: {
    AssVal: number;
    CgstVal: number;
    SgstVal: number;
    IgstVal: number;
    Discount: number;
    OthChrg: number;
    RndOffAmt: number;
    TotInvVal: number;
  };
  EwbDtls?: {
    TransId?: string;
    TransName?: string;
    Distance: number;
    TransDocNo?: string;
    TransDocDt?: string;
    VehNo?: string;
    VehType?: 'R' | 'O';
    TransMode?: '1' | '2' | '3' | '4';
  };
}

function toNicDate(dateStr?: string): string {
  const iso = dateStringToIso(dateStr || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [yyyy, mm, dd] = iso.split('-');
    return `${dd}/${mm}/${yyyy}`;
  }
  const now = new Date();
  return `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
}

function resolveStateCodeStr(stateOrPos?: string, gstin?: string, fallback = '27'): string {
  const cleanGst = (gstin || '').trim();
  if (/^\d{2}/.test(cleanGst)) return cleanGst.slice(0, 2);
  const posMatch = (stateOrPos || '').match(/\((\d{2})\)\s*$/) || (stateOrPos || '').match(/^(\d{2})\b/);
  if (posMatch) return posMatch[1];
  const norm = (stateOrPos || '').trim().toLowerCase();
  const matched = Object.entries(INDIAN_GST_STATES).find(([, meta]) => meta.state.toLowerCase() === norm);
  return matched ? matched[0] : fallback;
}

export function validateEInvoiceReadiness(
  invoice: Invoice,
  profile: BusinessProfile
): { valid: boolean; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  const sellerGstin = (profile.gstin || '').trim().toUpperCase();
  const sellerPin = (profile.pinCode || '').replace(/\D/g, '');
  const buyerGstin = (invoice.customer.gstin || '').trim().toUpperCase();
  const buyerPin = (invoice.customer.shippingPinCode || '').replace(/\D/g, '');
  const isExport = invoice.customer.customerType === 'export';

  const sellerCheck = verifyGstinChecksum(sellerGstin);
  if (!sellerCheck.valid) {
    errors.push(`Supplier Shop GSTIN invalid: ${sellerCheck.reason || '15-char GSTIN required in Shop Settings.'}`);
  }
  if (!/^\d{6}$/.test(sellerPin)) {
    errors.push('Supplier PIN Code (6 digits) is missing in Shop Settings.');
  }
  if (!isExport) {
    const buyerCheck = verifyGstinChecksum(buyerGstin);
    if (!buyerCheck.valid) {
      errors.push(`Buyer GSTIN invalid for B2B / SEZ e-Invoicing: ${buyerCheck.reason || 'invalid 15-char GSTIN.'}`);
    }
  }
  if (!isExport && !/^\d{6}$/.test(buyerPin)) {
    warnings.push('Buyer/Delivery 6-digit PIN code is blank; NIC IRP requires a valid 6-digit PIN.');
  }

  const rule46 = validateRule46InvoiceNumber(invoice.invoiceNumber);
  if (!rule46.valid && rule46.warning) {
    errors.push(rule46.warning);
  }
  if (!invoice.items || invoice.items.length === 0) {
    errors.push('Invoice must have at least one item.');
  }
  if (invoice.status === 'draft' || invoice.status === 'cancelled') {
    errors.push(`Cannot register an e-Invoice for a ${invoice.status} invoice.`);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function buildNicEInvoicePayload(
  invoice: Invoice,
  profile: BusinessProfile,
  opts?: { gstRate?: number; defaultHsn?: string }
): NicEInvoicePayload {
  const defaultGstRate = opts?.gstRate ?? 18;
  const defaultHsn = (opts?.defaultHsn || '39252000').replace(/\D/g, '') || '39252000';
  const sellerGstin = (profile.gstin || '').trim().toUpperCase();
  const sellerStateCode = resolveStateCodeStr(profile.state, sellerGstin, '');
  const sellerPin = parseInt((profile.pinCode || '').replace(/\D/g, '') || '0', 10);

  const buyerGstinRaw = (invoice.customer.gstin || '').trim().toUpperCase();
  const isExport = invoice.customer.customerType === 'export';
  const isSez = invoice.customer.customerType === 'sez';
  const buyerGstin = isExport ? 'URP' : buyerGstinRaw || 'URP';
  const buyerStateCode = isExport
    ? '96'
    : resolveStateCodeStr(
        invoice.placeOfSupply || invoice.customer.shippingState || invoice.customer.state,
        buyerGstin === 'URP' ? '' : buyerGstin,
        sellerStateCode
      );
  const buyerPin = isExport
    ? 999999
    : parseInt((invoice.customer.shippingPinCode || '').replace(/\D/g, '') || String(sellerPin), 10);

  const scheme = invoice.taxSnapshot?.taxpayerScheme || profile.taxpayerScheme || 'regular';
  const zeroRatedUnderLut = Boolean(invoice.isSezWithoutTax) && scheme === 'regular';

  const treat = explainSupplyTaxTreatment({
    sellerGstin,
    sellerState: profile.state,
    customerGstin: buyerGstin === 'URP' ? '' : buyerGstin,
    shipToGstin: invoice.shipToGstin || invoice.customer.shippingGstin,
    customerState: invoice.customer.shippingState || invoice.customer.state,
    placeOfSupply: invoice.placeOfSupply,
    customerType: invoice.customer.customerType,
    taxpayerScheme: scheme,
    isSezWithoutTax: zeroRatedUnderLut,
  });

  const snap =
    invoice.taxSnapshot ||
    computeMultiRateInvoiceSummary({
      items: invoice.items,
      extraCharges: invoice.extraCharges,
      billDiscountType: invoice.discountType,
      billDiscountValue: invoice.discountValue,
      taxpayerScheme: scheme,
      defaultGstRate,
      isIntraState: treat.isIntraState,
      isSezWithoutTax: zeroRatedUnderLut,
      manualRoundOff: invoice.roundOff,
      profile,
      placeOfSupply: invoice.placeOfSupply,
    });

  const isIntra = treat.isIntraState;
  const supTyp: NicEInvoicePayload['TranDtls']['SupTyp'] = isExport
    ? zeroRatedUnderLut
      ? 'EXPWOP'
      : 'EXPWP'
    : isSez
    ? zeroRatedUnderLut
      ? 'SEZWOP'
      : 'SEZWP'
    : 'B2B';

  // Combine goods/fabrication lines + GST-taxed extra charges cleanly so ItemList reconciles 1:1 with ValDtls
  const combinedSourceLines = [
    ...(invoice.items || []).map((item) => ({
      name: `${item.name}${item.locationTag ? ` (${item.locationTag})` : ''}`.slice(0, 300),
      hsn: (item.hsnCode || defaultHsn).replace(/\D/g, '') || defaultHsn,
      qty: item.totalAreaSqFt > 0 ? Number(item.totalAreaSqFt.toFixed(2)) : Math.max(1, item.quantity),
      unit: (item.uqc || (item.totalAreaSqFt > 0 ? 'SQF' : 'NOS')).toUpperCase().slice(0, 8),
      grossAmount: Number(item.itemTotal) || 0,
      gstRate: zeroRatedUnderLut ? 0 : item.gstRate !== undefined ? item.gstRate : defaultGstRate,
      taxCategory: zeroRatedUnderLut ? ('taxable' as const) : item.taxCategory,
      taxPricingMode: zeroRatedUnderLut ? ('exclusive' as const) : item.taxPricingMode,
      discountType: item.discountType,
      discountValue: item.discountValue,
    })),
    ...(invoice.extraCharges || []).map((ch) => ({
      name: (ch.label || 'Freight / Hoisting Charge').slice(0, 300),
      hsn: (ch.hsnCode || '996511').replace(/\D/g, '') || '996511',
      qty: 1,
      unit: 'OTH',
      grossAmount: Number(ch.amount) || 0,
      gstRate: zeroRatedUnderLut ? 0 : ch.gstRate !== undefined ? ch.gstRate : defaultGstRate,
      taxCategory: zeroRatedUnderLut ? ('taxable' as const) : ch.taxCategory,
      taxPricingMode: 'exclusive' as const,
      discountType: undefined,
      discountValue: 0,
    })),
  ];

  const lineTaxDetails = combinedSourceLines.map((src) =>
    computeLineTaxDetails({
      baseGrossAmount: src.grossAmount,
      gstRate: src.gstRate,
      taxCategory: src.taxCategory,
      taxPricingMode: src.taxPricingMode,
      discountType: src.discountType,
      discountValue: src.discountValue,
      taxpayerScheme: scheme,
    })
  );

  const weightsPaise = lineTaxDetails.map((l) => toPaise(l.taxableBeforeBillDiscount));
  const billDiscPaise = toPaise(snap.billDiscountAmount || 0);
  const allocatedBillDiscPaise = allocatePaiseProportionally(billDiscPaise, weightsPaise);

  let sumAssPaise = 0;
  let sumCgstPaise = 0;
  let sumSgstPaise = 0;
  let sumIgstPaise = 0;
  let sumLineDiscPaise = 0;

  const itemList: NicEInvoicePayload['ItemList'] = combinedSourceLines.map((src, idx) => {
    const det = lineTaxDetails[idx];
    const lineItemDiscPaise = toPaise(det.discountAmount);
    const lineBillDiscPaise = allocatedBillDiscPaise[idx] || 0;
    const assPaise = Math.max(0, weightsPaise[idx] - lineBillDiscPaise);
    const gstPaise = det.effectiveGstRate > 0 ? Math.round((assPaise * det.effectiveGstRate) / 100) : 0;
    const cgstPaise = isIntra ? Math.round(gstPaise / 2) : 0;
    const sgstPaise = isIntra ? gstPaise - cgstPaise : 0;
    const igstPaise = isIntra ? 0 : gstPaise;

    sumAssPaise += assPaise;
    sumCgstPaise += cgstPaise;
    sumSgstPaise += sgstPaise;
    sumIgstPaise += igstPaise;
    sumLineDiscPaise += lineItemDiscPaise + lineBillDiscPaise;

    const grossPaise = toPaise(det.grossAmount);
    const isServc: 'Y' | 'N' = src.hsn.startsWith('99') ? 'Y' : 'N';
    const qty = src.qty > 0 ? src.qty : 1;

    return {
      SlNo: String(idx + 1),
      PrdDesc: src.name,
      IsServc: isServc,
      HsnCd: src.hsn,
      Qty: qty,
      Unit: src.unit,
      UnitPrice: fromPaise(Math.round(grossPaise / qty)),
      TotAmt: fromPaise(grossPaise),
      Discount: fromPaise(lineItemDiscPaise + lineBillDiscPaise),
      AssAmt: fromPaise(assPaise),
      GstRt: det.effectiveGstRate,
      IgstAmt: fromPaise(igstPaise),
      CgstAmt: fromPaise(cgstPaise),
      SgstAmt: fromPaise(sgstPaise),
      TotItemVal: fromPaise(assPaise + gstPaise),
    };
  });

  const roundOffPaise = toPaise(invoice.roundOff ?? snap.roundOff ?? 0);
  const rawInvPaise = sumAssPaise + sumCgstPaise + sumSgstPaise + sumIgstPaise + roundOffPaise;

  const payload: NicEInvoicePayload = {
    Version: '1.1',
    TranDtls: {
      TaxSch: 'GST',
      SupTyp: supTyp,
      RegRev: invoice.reverseCharge ? 'Y' : 'N',
      EcmGstin: null,
      IgstOnIntra: 'N',
    },
    DocDtls: {
      Typ: 'INV',
      No: invoice.invoiceNumber.slice(0, 16),
      Dt: toNicDate(invoice.date),
    },
    SellerDtls: {
      Gstin: sellerGstin,
      LglNm: (profile.shopName || 'Seller').slice(0, 100),
      TrdNm: (profile.shopName || 'Seller').slice(0, 100),
      Addr1: (profile.address || 'Workshop Address').slice(0, 100),
      Loc: (profile.city || profile.state || 'City').slice(0, 50),
      Pin: sellerPin,
      Stcd: sellerStateCode,
      ...(profile.mobile ? { Ph: profile.mobile.replace(/\D/g, '').slice(-10) } : {}),
      ...(profile.email ? { Em: profile.email.slice(0, 100) } : {}),
    },
    BuyerDtls: {
      Gstin: buyerGstin,
      LglNm: (invoice.customer.companyName || invoice.customer.name || 'Buyer').slice(0, 100),
      TrdNm: (invoice.customer.companyName || invoice.customer.name || 'Buyer').slice(0, 100),
      Pos: buyerStateCode,
      Addr1: (invoice.customer.address || 'Buyer Address').slice(0, 100),
      Loc: (invoice.customer.city || invoice.customer.state || 'City').slice(0, 50),
      Pin: buyerPin,
      Stcd: buyerStateCode,
      ...(invoice.customer.mobile ? { Ph: invoice.customer.mobile.replace(/\D/g, '').slice(-10) } : {}),
      ...(invoice.customer.email ? { Em: invoice.customer.email.slice(0, 100) } : {}),
    },
    ItemList: itemList,
    ValDtls: {
      AssVal: fromPaise(sumAssPaise),
      CgstVal: fromPaise(sumCgstPaise),
      SgstVal: fromPaise(sumSgstPaise),
      IgstVal: fromPaise(sumIgstPaise),
      Discount: fromPaise(sumLineDiscPaise),
      OthChrg: 0,
      RndOffAmt: fromPaise(roundOffPaise),
      TotInvVal: fromPaise(rawInvPaise),
    },
  };

  if (invoice.customer.sameAsBilling === false || invoice.shipToGstin) {
    payload.ShipDtls = {
      ...(invoice.shipToGstin || invoice.customer.shippingGstin
        ? { Gstin: (invoice.shipToGstin || invoice.customer.shippingGstin || '').trim().toUpperCase() }
        : {}),
      LglNm: (invoice.customer.companyName || invoice.customer.name || 'Consignee').slice(0, 100),
      TrdNm: (invoice.customer.companyName || invoice.customer.name || 'Consignee').slice(0, 100),
      Addr1: (invoice.customer.shippingAddress || invoice.customer.address || 'Site Address').slice(0, 100),
      Loc: (invoice.customer.shippingCity || invoice.customer.city || 'City').slice(0, 50),
      Pin: buyerPin,
      Stcd: buyerStateCode,
    };
  }

  if (invoice.vehicleNumber || invoice.transporterId || invoice.eWayBillDistanceKm) {
    payload.EwbDtls = {
      ...(invoice.transporterId ? { TransId: invoice.transporterId } : {}),
      ...(invoice.transporterName ? { TransName: invoice.transporterName.slice(0, 100) } : {}),
      Distance: Math.max(1, Number(invoice.eWayBillDistanceKm) || 25),
      ...(invoice.transDocNo ? { TransDocNo: invoice.transDocNo } : {}),
      ...(invoice.transDocDate ? { TransDocDt: toNicDate(invoice.transDocDate) } : {}),
      ...(invoice.vehicleNumber ? { VehNo: invoice.vehicleNumber.replace(/\s+/g, '').toUpperCase() } : {}),
      VehType: invoice.vehicleType === 'Over Dimensional Cargo' ? 'O' : 'R',
      TransMode:
        invoice.transportMode === 'Rail'
          ? '2'
          : invoice.transportMode === 'Air'
          ? '3'
          : invoice.transportMode === 'Ship'
          ? '4'
          : '1',
    };
  }

  return payload;
}

export function validateEInvoicePayloadReconciliation(payload: NicEInvoicePayload): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const itemAss = payload.ItemList.reduce((s, it) => s + toPaise(it.AssAmt), 0);
  const itemCgst = payload.ItemList.reduce((s, it) => s + toPaise(it.CgstAmt), 0);
  const itemSgst = payload.ItemList.reduce((s, it) => s + toPaise(it.SgstAmt), 0);
  const itemIgst = payload.ItemList.reduce((s, it) => s + toPaise(it.IgstAmt), 0);

  if (Math.abs(itemAss - toPaise(payload.ValDtls.AssVal)) > 1) {
    errors.push('ValDtls.AssVal does not equal sum of ItemList.AssAmt.');
  }
  if (Math.abs(itemCgst - toPaise(payload.ValDtls.CgstVal)) > 1) {
    errors.push('ValDtls.CgstVal does not equal sum of ItemList.CgstAmt.');
  }
  if (Math.abs(itemSgst - toPaise(payload.ValDtls.SgstVal)) > 1) {
    errors.push('ValDtls.SgstVal does not equal sum of ItemList.SgstAmt.');
  }
  if (Math.abs(itemIgst - toPaise(payload.ValDtls.IgstVal)) > 1) {
    errors.push('ValDtls.IgstVal does not equal sum of ItemList.IgstAmt.');
  }
  const computedTotPaise =
    toPaise(payload.ValDtls.AssVal) +
    toPaise(payload.ValDtls.CgstVal) +
    toPaise(payload.ValDtls.SgstVal) +
    toPaise(payload.ValDtls.IgstVal) +
    toPaise(payload.ValDtls.OthChrg) +
    toPaise(payload.ValDtls.RndOffAmt);
  if (Math.abs(computedTotPaise - toPaise(payload.ValDtls.TotInvVal)) > 1) {
    errors.push('ValDtls.TotInvVal does not reconcile with taxable + taxes + OthChrg + RndOffAmt.');
  }
  return { valid: errors.length === 0, errors };
}

export interface ParsedIrpResponse {
  registered: boolean;
  status: 'generated' | 'failed' | 'pending';
  irn?: string;
  ackNo?: string;
  ackDate?: string;
  signedInvoice?: string;
  signedQrCode?: string;
  errorMessage?: string;
}

export function parseIrpResponse(raw: unknown): ParsedIrpResponse {
  if (!raw || typeof raw !== 'object') {
    return { registered: false, status: 'failed', errorMessage: 'Empty or invalid IRP response.' };
  }
  const obj = raw as Record<string, unknown>;
  const irn = String(obj.Irn || obj.irn || '').trim().toUpperCase();
  const ackNo = String(obj.AckNo || obj.ackNo || '').trim();
  const ackDate = String(obj.AckDt || obj.ackDate || '').trim();
  const signedInvoice = typeof obj.SignedInvoice === 'string' ? obj.SignedInvoice : undefined;
  const signedQrCode =
    typeof obj.SignedQRCode === 'string'
      ? obj.SignedQRCode
      : typeof obj.signedQrCode === 'string'
      ? obj.signedQrCode
      : undefined;

  if (/^[A-F0-9]{64}$/.test(irn) && ackNo && signedQrCode) {
    return {
      registered: true,
      status: 'generated',
      irn,
      ackNo,
      ackDate: ackDate || undefined,
      signedInvoice,
      signedQrCode,
    };
  }

  return {
    registered: false,
    status: 'failed',
    errorMessage:
      (typeof obj.error === 'string' && obj.error) ||
      (typeof obj.message === 'string' && obj.message) ||
      'IRP response did not include an authoritative 64-character IRN, AckNo, and SignedQRCode.',
  };
}

export async function submitEInvoiceViaProxy(params: {
  orgId?: string;
  invoice: Invoice;
  profile: BusinessProfile;
  provider?: string;
  environment?: 'sandbox' | 'production';
  gstRate?: number;
  defaultHsn?: string;
}): Promise<{
  success: boolean;
  status: 'generated' | 'failed';
  irn?: string;
  ackNo?: string;
  ackDate?: string;
  signedQrCode?: string;
  operationId?: string;
  message: string;
  payload: NicEInvoicePayload;
}> {
  const payload = buildNicEInvoicePayload(params.invoice, params.profile, {
    gstRate: params.gstRate,
    defaultHsn: params.defaultHsn,
  });
  const readiness = validateEInvoiceReadiness(params.invoice, params.profile);
  if (!readiness.valid) {
    reportOperationFailure({
      errorCode: 'GST_COMPLIANCE_FAILED',
      operation: 'gst.e_invoice.readiness',
      error: readiness.errors.join(' '),
      isExpectedValidation: true,
    });
    return {
      success: false,
      status: 'failed',
      message: readiness.errors.join(' '),
      payload,
    };
  }

  const recon = validateEInvoicePayloadReconciliation(payload);
  if (!recon.valid) {
    reportOperationFailure({
      errorCode: 'GST_COMPLIANCE_FAILED',
      operation: 'gst.e_invoice.reconciliation',
      error: recon.errors.join(' '),
    });
    return {
      success: false,
      status: 'failed',
      message: recon.errors.join(' '),
      payload,
    };
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      status: 'failed',
      message:
        'Live IRP submission requires authenticated Supabase Edge Function connectivity. Download NIC JSON v1.1 for manual upload on einvoice1.gst.gov.in.',
      payload,
    };
  }

  const correlationId = createCorrelationId();
  addOperationBreadcrumb({
    category: 'gst.e_invoice',
    message: `Submitting E-Invoice (${params.provider || 'sandbox'}/${params.environment || 'sandbox'})`,
    data: { correlationId },
  });

  const { data, error } = await supabase.functions.invoke('e-invoice-proxy', {
    headers: {
      'x-correlation-id': correlationId,
    },
    body: {
      orgId: params.orgId,
      invoiceId: params.invoice.id,
      action: 'validate_and_submit',
      provider: params.provider || 'sandbox',
      environment: params.environment || 'sandbox',
      payload,
    },
  });

  if (error || !data?.ok) {
    reportOperationFailure({
      errorCode: 'GST_COMPLIANCE_FAILED',
      operation: 'gst.e_invoice.submit',
      error: new Error(data?.error || error?.message || 'E-Invoice IRP submission failed'),
      severity: 'warning',
      correlationId,
      metadata: {
        provider: params.provider || 'sandbox',
        environment: params.environment || 'sandbox',
        upstreamCode: data?.code || 'EINV_FAILED',
      },
    });
    return {
      success: false,
      status: 'failed',
      operationId: data?.operationId,
      message:
        data?.error ||
        error?.message ||
        'Live IRP submission is unavailable without certified GSP onboarding. Use NIC Offline JSON export.',
      payload,
    };
  }

  const parsed = parseIrpResponse(data);
  if (!parsed.registered || !parsed.irn) {
    return {
      success: false,
      status: 'failed',
      operationId: data?.operationId,
      message: parsed.errorMessage || 'IRP response incomplete.',
      payload,
    };
  }

  return {
    success: true,
    status: 'generated',
    irn: parsed.irn,
    ackNo: parsed.ackNo,
    ackDate: parsed.ackDate,
    signedQrCode: parsed.signedQrCode,
    operationId: data?.operationId,
    message: `Official IRN ${parsed.irn.slice(0, 14)}... registered successfully.`,
    payload,
  };
}

export function downloadNicEInvoiceJson(
  invoice: Invoice,
  profile: BusinessProfile,
  opts?: { gstRate?: number; defaultHsn?: string }
): void {
  const payload = buildNicEInvoicePayload(invoice, profile, opts);
  const jsonText = JSON.stringify([payload], null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeDoc = invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '_');
  link.href = url;
  link.setAttribute('download', `EINV_${safeDoc}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
