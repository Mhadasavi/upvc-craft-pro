import {
  BusinessProfile,
  EWayBillGspConfig,
  EWayBillSubSupplyType,
  EWayBillTransportMode,
  Invoice,
} from '../types';
import {
  computeLineTaxDetails,
  computeMultiRateInvoiceSummary,
  dateStringToIso,
  formatINR,
  fromPaise,
  roundCurrency,
  toPaise,
  allocatePaiseProportionally,
} from './calculations';
import { INDIAN_GST_STATES, parseGstinStructure, verifyGstinChecksum } from './gstLookup';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import {
  addOperationBreadcrumb,
  createCorrelationId,
  reportOperationFailure,
} from '../lib/monitoring';

export interface NicEwayBillItem {
  productName: string;
  productDesc: string;
  hsnCode: number;
  quantity: number;
  qtyUnit: string;
  taxableAmount: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cessRate: number;
}

export interface NicEwayBillDocument {
  supplyType: 'O';
  subSupplyType: '1' | '3' | '4' | '5' | '8' | '9';
  subSupplyDesc: string;
  docType: 'INV';
  docNo: string;
  docDate: string; // DD/MM/YYYY
  fromGstin: string;
  fromTrdName: string;
  fromAddr1: string;
  fromPlace: string;
  fromPincode: number;
  fromStateCode: number;
  actFromStateCode: number;
  toGstin: string;
  toTrdName: string;
  toAddr1: string;
  toPlace: string;
  toPincode: number;
  toStateCode: number;
  actToStateCode: number;
  transactionType: 1;
  totalValue: number;
  cgstValue: number;
  sgstValue: number;
  igstValue: number;
  cessValue: number;
  otherValue: number;
  totInvValue: number;
  transMode: '1' | '2' | '3' | '4';
  transDistance: string;
  transporterId: string;
  transporterName: string;
  transDocNo: string;
  transDocDate: string;
  vehicleNo: string;
  vehicleType: 'R' | 'O';
  itemList: NicEwayBillItem[];
}

export interface NicEwayBillJsonFile {
  version: string;
  billLists: NicEwayBillDocument[];
}

function toNicDate(dateStr?: string): string {
  const iso = dateStringToIso(dateStr || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [yyyy, mm, dd] = iso.split('-');
    return `${dd}/${mm}/${yyyy}`;
  }
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${now.getFullYear()}`;
}

function resolveStateCodeNumber(stateNameOrLabel?: string, gstin?: string, fallback = 9): number {
  const cleanGst = (gstin || '').trim();
  if (/^\d{2}/.test(cleanGst)) {
    return parseInt(cleanGst.slice(0, 2), 10) || fallback;
  }
  const posMatch = (stateNameOrLabel || '').match(/\((\d{2})\)\s*$/);
  if (posMatch) {
    return parseInt(posMatch[1], 10) || fallback;
  }
  const normalized = (stateNameOrLabel || '').trim().toLowerCase();
  const matched = Object.entries(INDIAN_GST_STATES).find(
    ([, meta]) => meta.state.toLowerCase() === normalized
  );
  if (matched) {
    return parseInt(matched[0], 10) || fallback;
  }
  return fallback;
}

function mapTransModeCode(mode?: EWayBillTransportMode): '1' | '2' | '3' | '4' {
  switch (mode) {
    case 'Rail':
      return '2';
    case 'Air':
      return '3';
    case 'Ship':
      return '4';
    case 'Road':
    default:
      return '1';
  }
}

function mapSubSupplyCode(sub?: EWayBillSubSupplyType): '1' | '3' | '4' | '5' | '8' | '9' {
  switch (sub) {
    case 'export':
      return '3';
    case 'job_work':
      return '4';
    case 'own_use':
      return '5';
    case 'skd_ckd':
      return '9';
    case 'others':
      return '8';
    case 'supply':
    default:
      return '1';
  }
}

export function validateEwayBillReadiness(
  invoice: Invoice,
  profile: BusinessProfile
): { valid: boolean; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fromGstin = (profile.gstin || '').trim().toUpperCase();
  const fromPin = (profile.pinCode || '').replace(/\D/g, '');
  const toPin = (invoice.customer.shippingPinCode || '').replace(/\D/g, '');
  const distance = Number(invoice.eWayBillDistanceKm || 0);
  const mode = invoice.transportMode || 'Road';
  const partMode = invoice.eWayBillPartMode || 'combined';
  const vehicle = (invoice.vehicleNumber || '').replace(/\s+/g, '').toUpperCase();
  const transId = (invoice.transporterId || '').trim().toUpperCase();
  const transDocNo = (invoice.transDocNo || '').trim();

  const fromGstinCheck = verifyGstinChecksum(fromGstin);
  if (!fromGstinCheck.valid) {
    errors.push(`Supplier Shop GSTIN invalid: ${fromGstinCheck.reason || '15-char GSTIN required in Shop Settings.'}`);
  }
  const toGstin = (invoice.shipToGstin || invoice.customer.shippingGstin || invoice.customer.gstin || '').trim().toUpperCase();
  if (toGstin && toGstin !== 'URP') {
    const toGstinCheck = verifyGstinChecksum(toGstin);
    if (!toGstinCheck.valid) {
      errors.push(`Recipient / Ship-To GSTIN invalid: ${toGstinCheck.reason || 'invalid 15-char GSTIN.'}`);
    }
  }
  if (!/^\d{6}$/.test(fromPin)) {
    errors.push('Supplier From PIN Code (6 digits) is missing in Shop Settings.');
  }
  if (!/^\d{6}$/.test(toPin)) {
    errors.push('Delivery To PIN Code (6 digits) is required on the invoice.');
  }
  if (!Number.isFinite(distance) || distance <= 0 || distance > 4000) {
    errors.push('Approx. Transit Distance (km) must be between 1 and 4000.');
  }
  if (partMode === 'part_a') {
    if (!transId && !transDocNo) {
      errors.push('For Part-A Slip only, enter Transporter GSTIN/ID or LR/Doc No. so transporter can update Part-B.');
    }
  } else {
    if (mode === 'Road' && !vehicle && !(transId && transDocNo)) {
      errors.push('For Road transport, enter Vehicle No. OR Transporter ID + LR/Doc No.');
    }
    if (mode === 'Road' && vehicle && !/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{3,4}$/.test(vehicle)) {
      errors.push('Vehicle No. format looks invalid (expected e.g. UP16AB1234).');
    }
    if (mode !== 'Road' && !transDocNo) {
      errors.push(`Transporter / GR / Airway Doc No. is required for ${mode} transport.`);
    }
  }
  if (!invoice.items || invoice.items.length === 0) {
    errors.push('Invoice must contain at least one item.');
  }
  if (invoice.status === 'draft' || invoice.status === 'cancelled') {
    errors.push(`Cannot generate an E-Way Bill for a ${invoice.status} invoice.`);
  }
  if (Number(invoice.totalAmount || 0) < 50000 && subSupplyTypeCheck(invoice.eWayBillSubSupplyType)) {
    warnings.push(
      'Consignment value is below ₹50,000. Under CGST Rule 138, E-Way Bill is generally optional unless inter-state job-work or voluntary compliance.'
    );
  }
  if (invoice.date) {
    const iso = dateStringToIso(invoice.date);
    const invTime = new Date(iso).getTime();
    if (!isNaN(invTime)) {
      const ageDays = Math.floor((Date.now() - invTime) / 86400000);
      if (ageDays > 180) {
        warnings.push(`Invoice is ${ageDays} days old (>180 days). Under 2026 NIC rules, E-Way Bills cannot be generated for documents older than 180 days.`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

function subSupplyTypeCheck(sub?: EWayBillSubSupplyType): boolean {
  return sub !== 'job_work';
}

export function buildNicEwayBillPayload(
  invoice: Invoice,
  profile: BusinessProfile,
  opts?: { gstRate?: number; defaultHsn?: string }
): NicEwayBillJsonFile {
  const gstRate = opts?.gstRate ?? 18;
  const defaultHsn = (opts?.defaultHsn || '39252000').replace(/\D/g, '') || '39252000';
  const fromGstin = (profile.gstin || '').trim().toUpperCase();
  const toGstin = (invoice.shipToGstin || invoice.customer.shippingGstin || invoice.customer.gstin || '').trim().toUpperCase() || 'URP';

  const fromStateCode = resolveStateCodeNumber(profile.state, fromGstin, 9);
  const toStateCode = resolveStateCodeNumber(
    invoice.placeOfSupply || invoice.customer.shippingState,
    toGstin === 'URP' ? '' : toGstin,
    fromStateCode
  );
  const isIntraState = fromStateCode === toStateCode;
  const scheme = invoice.taxSnapshot?.taxpayerScheme || profile.taxpayerScheme || 'regular';
  const zeroRatedUnderLut = Boolean(invoice.isSezWithoutTax) && scheme === 'regular';

  const snap =
    invoice.taxSnapshot ||
    computeMultiRateInvoiceSummary({
      items: invoice.items,
      extraCharges: invoice.extraCharges,
      billDiscountType: invoice.discountType,
      billDiscountValue: invoice.discountValue,
      taxpayerScheme: scheme,
      defaultGstRate: gstRate,
      isIntraState,
      isSezWithoutTax: zeroRatedUnderLut,
      manualRoundOff: invoice.roundOff,
      profile,
      placeOfSupply: invoice.placeOfSupply,
    });

  // Compute minor-unit pre-GST taxable per line including item discounts, inclusive tax extraction, and prorated bill discount
  const rawLines = [
    ...(invoice.items || []).map((item) => ({
      productName: item.name.slice(0, 100),
      productDesc: `${item.name} (${item.profileBrand || 'uPVC'})`.slice(0, 100),
      hsnCode: parseInt((item.hsnCode || defaultHsn).replace(/\D/g, '') || defaultHsn, 10),
      quantity: item.totalAreaSqFt > 0 ? Number(item.totalAreaSqFt.toFixed(2)) : Math.max(1, item.quantity),
      qtyUnit: (item.uqc || (item.totalAreaSqFt > 0 ? 'SQF' : 'NOS')).toUpperCase().slice(0, 6),
      grossAmount: item.itemTotal,
      gstRate: zeroRatedUnderLut ? 0 : item.gstRate !== undefined ? item.gstRate : gstRate,
      taxCategory: zeroRatedUnderLut ? ('taxable' as const) : item.taxCategory,
      taxPricingMode: zeroRatedUnderLut ? ('exclusive' as const) : item.taxPricingMode,
      discountType: item.discountType,
      discountValue: item.discountValue,
    })),
    ...(invoice.extraCharges || [])
      .filter((c) => Number(c.amount) > 0)
      .map((c) => ({
        productName: (c.label || 'Freight, Loading & Hoisting Charges').slice(0, 100),
        productDesc: (c.label || 'Extra Service Charge').slice(0, 100),
        hsnCode: parseInt((c.hsnCode || '996511').replace(/\D/g, '') || '996511', 10),
        quantity: 1,
        qtyUnit: 'OTH',
        grossAmount: Number(c.amount) || 0,
        gstRate: zeroRatedUnderLut ? 0 : c.gstRate !== undefined ? c.gstRate : gstRate,
        taxCategory: zeroRatedUnderLut ? ('taxable' as const) : c.taxCategory,
        taxPricingMode: 'exclusive' as const,
        discountType: undefined,
        discountValue: 0,
      })),
  ];

  const lineTaxes = rawLines.map((rl) =>
    computeLineTaxDetails({
      baseGrossAmount: rl.grossAmount,
      gstRate: rl.gstRate,
      taxCategory: rl.taxCategory,
      taxPricingMode: rl.taxPricingMode,
      discountType: rl.discountType,
      discountValue: rl.discountValue,
      taxpayerScheme: scheme,
    })
  );
  const preBillWeightsPaise = lineTaxes.map((lt) => toPaise(lt.taxableBeforeBillDiscount));
  const billDiscPaise = toPaise(snap.billDiscountAmount || 0);
  const allocatedBillDiscPaise = allocatePaiseProportionally(billDiscPaise, preBillWeightsPaise);

  const itemList: NicEwayBillItem[] = rawLines.map((rl, idx) => {
    const netTaxablePaise = Math.max(0, preBillWeightsPaise[idx] - (allocatedBillDiscPaise[idx] || 0));
    const itemRate = lineTaxes[idx].effectiveGstRate;
    return {
      productName: rl.productName,
      productDesc: rl.productDesc,
      hsnCode: rl.hsnCode,
      quantity: rl.quantity,
      qtyUnit: rl.qtyUnit,
      taxableAmount: fromPaise(netTaxablePaise),
      cgstRate: isIntraState ? roundCurrency(itemRate / 2) : 0,
      sgstRate: isIntraState ? roundCurrency(itemRate / 2) : 0,
      igstRate: isIntraState ? 0 : itemRate,
      cessRate: 0,
    };
  });

  const taxableTotal = snap.taxableSubtotal;
  const cgstValue = snap.cgstTotal;
  const sgstValue = snap.sgstTotal;
  const igstValue = snap.igstTotal;
  const totInvValue = roundCurrency(invoice.totalAmount > 0 ? invoice.totalAmount : snap.grandTotal);
  const otherValue = roundCurrency(totInvValue - (taxableTotal + cgstValue + sgstValue + igstValue));

  const fromPin = parseInt((profile.pinCode || '000000').replace(/\D/g, ''), 10) || 0;
  const toPin = parseInt((invoice.customer.shippingPinCode || '000000').replace(/\D/g, ''), 10) || 0;
  const parsedToStruct = toGstin !== 'URP' ? parseGstinStructure(toGstin) : null;

  const isPartAOnly = invoice.eWayBillPartMode === 'part_a';
  const doc: NicEwayBillDocument = {
    supplyType: 'O',
    subSupplyType: mapSubSupplyCode(invoice.eWayBillSubSupplyType),
    subSupplyDesc: '',
    docType: 'INV',
    docNo: invoice.invoiceNumber,
    docDate: toNicDate(invoice.date),
    fromGstin,
    fromTrdName: (profile.shopName || 'uPVC Workshop').slice(0, 100),
    fromAddr1: (profile.address || '').slice(0, 120),
    fromPlace: (profile.city || profile.state || '').slice(0, 50),
    fromPincode: fromPin,
    fromStateCode,
    actFromStateCode: fromStateCode,
    toGstin,
    toTrdName: (invoice.customer.companyName || invoice.customer.name || 'Customer').slice(0, 100),
    toAddr1: (invoice.customer.shippingAddress || invoice.customer.address || '').slice(0, 120),
    toPlace: (
      invoice.customer.shippingCity ||
      invoice.customer.city ||
      parsedToStruct?.defaultCity ||
      ''
    ).slice(0, 50),
    toPincode: toPin,
    toStateCode,
    actToStateCode: toStateCode,
    transactionType: 1,
    totalValue: taxableTotal,
    cgstValue,
    sgstValue,
    igstValue,
    cessValue: 0,
    otherValue,
    totInvValue,
    transMode: mapTransModeCode(invoice.transportMode),
    transDistance: String(Math.max(1, Math.round(invoice.eWayBillDistanceKm || 25))),
    transporterId: (invoice.transporterId || '').trim().toUpperCase(),
    transporterName: (invoice.transporterName || '').trim(),
    transDocNo: (invoice.transDocNo || '').trim(),
    transDocDate: invoice.transDocDate ? toNicDate(invoice.transDocDate) : toNicDate(invoice.date),
    vehicleNo: isPartAOnly ? '' : (invoice.vehicleNumber || '').replace(/\s+/g, '').toUpperCase(),
    vehicleType: invoice.vehicleType === 'Over Dimensional Cargo' ? 'O' : 'R',
    itemList,
  };

  return {
    version: '1.0.0420',
    billLists: [doc],
  };
}

export function downloadNicEwayBillJson(
  invoice: Invoice,
  profile: BusinessProfile,
  opts?: { gstRate?: number; defaultHsn?: string }
): void {
  const payload = buildNicEwayBillPayload(invoice, profile, opts);
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `EWB_${invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '-')}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface LiveEwayBillApiResult {
  success: boolean;
  status?: 'succeeded' | 'failed' | 'outcome_unknown';
  operationId?: string;
  idempotentReplay?: boolean;
  ewayBillNo?: string;
  ewayBillDate?: string;
  validUpto?: string;
  message: string;
  payload: NicEwayBillJsonFile;
}

/**
 * Generates an official 12-digit E-Way Bill via authenticated Supabase Edge Function `eway-bill-proxy`.
 * Never transmits client-side credentials or allows arbitrary unverified proxy URLs.
 */
export async function generateEwayBillViaGsp(params: {
  orgId?: string;
  invoice: Invoice;
  profile: BusinessProfile;
  gspConfig?: EWayBillGspConfig;
  gstRate?: number;
  defaultHsn?: string;
  idempotencyKey?: string;
}): Promise<LiveEwayBillApiResult> {
  const { orgId, invoice, profile, gspConfig, gstRate, defaultHsn, idempotencyKey } = params;
  const payload = buildNicEwayBillPayload(invoice, profile, { gstRate, defaultHsn });
  const readiness = validateEwayBillReadiness(invoice, profile);

  if (!readiness.valid) {
    return {
      success: false,
      status: 'failed',
      message: readiness.errors.join(' '),
      payload,
    };
  }

  const isEdgeEnabled = Boolean(gspConfig?.enabled);
  const bill = payload.billLists[0];

  if (!isEdgeEnabled) {
    return {
      success: false,
      status: 'failed',
      message:
        'Live E-Way Bill API is not enabled. Enable Live GSP Integration & store encrypted credentials in Settings → Tax & Invoices, OR click "Download NIC JSON" for ewaybillgst.gov.in.',
      payload,
    };
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      status: 'failed',
      message:
        'Please sign in while online to generate a live E-Way Bill. Use "Download NIC JSON" when working offline.',
      payload,
    };
  }

  const provider =
    gspConfig?.provider && gspConfig.provider !== 'custom' ? gspConfig.provider : 'sandbox';
  const environment = gspConfig?.environment || 'sandbox';
  const reqIdemKey = idempotencyKey || `ewb:${orgId || 'default'}:${invoice.id}:${environment}`;
  const correlationId = createCorrelationId();
  addOperationBreadcrumb({
    category: 'gst.eway_bill',
    message: `Submitting E-Way Bill via ${provider} (${environment})`,
    data: { correlationId, provider, environment },
  });

  try {
    const { data: fnData, error: fnError } = await supabase.functions.invoke('eway-bill-proxy', {
      headers: {
        'x-idempotency-key': reqIdemKey,
        'x-correlation-id': correlationId,
      },
      body: {
        action: 'generate',
        orgId,
        invoiceId: invoice.id,
        provider,
        environment,
        idempotencyKey: reqIdemKey,
        gstin: bill.fromGstin,
        bill,
      },
    });

    const data = (fnData && typeof fnData === 'object' ? fnData : {}) as Record<string, any>;
    if (fnError && !data?.code) {
      const rawMsg = fnError.message || '';
      const isPreflightOrFetchError =
        rawMsg.includes('Failed to send a request') ||
        rawMsg.includes('FunctionsFetchError') ||
        rawMsg.includes('Failed to fetch');
      const reported = reportOperationFailure({
        errorCode: 'GST_COMPLIANCE_FAILED',
        operation: 'gst.eway_bill.generate',
        error: new Error(rawMsg || 'eway-bill-proxy invocation failed'),
        correlationId,
        metadata: { provider, environment, networkOrPreflight: isPreflightOrFetchError },
      });
      return {
        success: false,
        status: 'failed',
        message: isPreflightOrFetchError
          ? `Could not connect to the live E-Way Bill service right now (Ref: ${reported.eventId}). Check your internet connection or use "Download NIC JSON" below.`
          : `Could not generate E-Way Bill automatically (Ref: ${reported.eventId}). Please verify your GST details or use "Download NIC JSON" below.`,
        payload,
      };
    }

    if (data?.code === 'OUTCOME_UNKNOWN_RECONCILE_REQUIRED' || data?.status === 'outcome_unknown') {
      reportOperationFailure({
        errorCode: 'GST_COMPLIANCE_FAILED',
        operation: 'gst.eway_bill.generate',
        error: new Error('E-Way Bill outcome unknown'),
        severity: 'warning',
        correlationId,
        metadata: { provider, environment, upstreamCode: 'OUTCOME_UNKNOWN_RECONCILE_REQUIRED' },
      });
      return {
        success: false,
        status: 'outcome_unknown',
        operationId: data?.operationId,
        message:
          data?.error ||
          'Previous E-Way Bill attempt timed out with uncertain outcome. Reconcile against NIC/GSP portal before retrying.',
        payload,
      };
    }

    const ebn = String(data?.ewayBillNo || '').replace(/\D/g, '');
    if (!data?.ok || !/^\d{12}$/.test(ebn)) {
      reportOperationFailure({
        errorCode: 'GST_COMPLIANCE_FAILED',
        operation: 'gst.eway_bill.generate',
        error: new Error(data?.error || 'Missing 12-digit E-Way Bill Number'),
        severity: 'warning',
        correlationId,
        metadata: { provider, environment, upstreamCode: data?.code || 'EWB_FAILED' },
      });
      return {
        success: false,
        status: 'failed',
        operationId: data?.operationId,
        message: data?.error || 'GSP API responded without a valid 12-digit E-Way Bill Number.',
        payload,
      };
    }

    return {
      success: true,
      status: 'succeeded',
      operationId: data?.operationId,
      idempotentReplay: Boolean(data?.idempotentReplay),
      ewayBillNo: ebn,
      ewayBillDate:
        data?.ewayBillDate ||
        new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      validUpto: data?.validUpto || undefined,
      message: data?.idempotentReplay
        ? `Returned existing authoritative E-Way Bill ${ebn} (idempotent replay).`
        : `Live E-Way Bill ${ebn} generated successfully.`,
      payload,
    };
  } catch (err: any) {
    const reported = reportOperationFailure({
      errorCode: 'GST_COMPLIANCE_FAILED',
      operation: 'gst.eway_bill.generate',
      error: err,
      correlationId,
      metadata: { provider, environment },
    });
    return {
      success: false,
      status: 'failed',
      message: `Could not connect to the E-Way Bill service right now (Ref: ${reported.eventId}). Please check your internet connection or download the NIC JSON below.`,
      payload,
    };
  }
}

export async function reconcileEwayBillOperation(params: {
  orgId?: string;
  invoiceId: string;
  operationId: string;
  resolvedStatus: 'succeeded' | 'failed';
  ewayBillNo?: string;
  ewayBillDate?: string;
  validUpto?: string;
}): Promise<{ ok: boolean; message: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, message: 'Online account sign-in is required to update E-Way Bill status.' };
  }
  const correlationId = createCorrelationId();
  const { data, error } = await supabase.functions.invoke('eway-bill-proxy', {
    headers: { 'x-correlation-id': correlationId },
    body: {
      action: 'reconcile',
      orgId: params.orgId,
      invoiceId: params.invoiceId,
      operationId: params.operationId,
      resolvedStatus: params.resolvedStatus,
      ewayBillNo: params.ewayBillNo,
      ewayBillDate: params.ewayBillDate,
      validUpto: params.validUpto,
    },
  });
  if (error || !data?.ok) {
    const reported = reportOperationFailure({
      errorCode: 'GST_COMPLIANCE_FAILED',
      operation: 'gst.eway_bill.reconcile',
      error: new Error(data?.error || error?.message || 'E-Way Bill reconciliation failed'),
      correlationId,
    });
    return { ok: false, message: `Could not update E-Way Bill status right now (Ref: ${reported.eventId}). Please try again.` };
  }
  return {
    ok: true,
    message:
      params.resolvedStatus === 'succeeded'
        ? `Reconciled E-Way Bill ${params.ewayBillNo}.`
        : 'Marked timed-out attempt as failed. You may safely retry generation.',
  };
}

/**
 * Generates a Vyapar / NIC Form GST EWB-01 printable summary slip HTML.
 */
export function generateEwayBillSlipHtml(
  invoice: Invoice,
  profile: BusinessProfile,
  opts?: { gstRate?: number; defaultHsn?: string }
): string {
  const nic = buildNicEwayBillPayload(invoice, profile, opts).billLists[0];
  const esc = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const hsnRows = nic.itemList
    .map(
      (it, idx) => `
      <tr>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:center;">${idx + 1}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;">${it.hsnCode}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${esc(it.productName)}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${it.quantity} ${it.qtyUnit}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${formatINR(it.taxableAmount)}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${(it.cgstRate + it.sgstRate + it.igstRate).toFixed(0)}%</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>E-Way Bill Slip - ${esc(invoice.invoiceNumber)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; font-size: 11px; margin: 0; padding: 14px; }
    .box { border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-bottom: 10px; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #f1f5f9; text-align: left; padding: 6px 8px; font-size: 10px; text-transform: uppercase; border-bottom: 1.5px solid #cbd5e1; }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:12px;">
    <div>
      <div style="font-size:16px;font-weight:800;">FORM GST EWB-01 — E-WAY BILL SUMMARY</div>
      <div style="font-size:11px;color:#475569;">${esc(profile.shopName)} • GSTIN: <strong style="font-family:monospace;">${esc(nic.fromGstin)}</strong></div>
    </div>
    <div style="text-align:right;background:#f8fafc;padding:6px 10px;border:1px solid #cbd5e1;border-radius:6px;">
      <div style="font-size:10px;color:#64748b;">E-Way Bill No.</div>
      <div style="font-size:15px;font-weight:800;font-family:monospace;color:#1d4ed8;">${esc(invoice.eWayBillNumber || 'NOT GENERATED YET')}</div>
    </div>
  </div>

  <div class="box">
    <div style="font-weight:800;text-transform:uppercase;font-size:10px;color:#1e40af;margin-bottom:6px;">1. E-Way Bill &amp; Document Details</div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
      <div><strong>Generated Date:</strong><br/>${esc(invoice.eWayBillDate || 'Pending')}</div>
      <div><strong>Valid Upto:</strong><br/>${esc(invoice.eWayBillValidUpto || 'As per NIC Portal')}</div>
      <div><strong>Invoice / Doc No:</strong><br/>${esc(nic.docNo)} (${esc(nic.docDate)})</div>
      <div><strong>Approx. Distance:</strong><br/>${esc(nic.transDistance)} KM</div>
      <div><strong>Delivery Date:</strong><br/>${esc(invoice.deliveryDate || '—')}</div>
      <div><strong>Total Consignment Value:</strong><br/><strong>${formatINR(nic.totInvValue)}</strong></div>
    </div>
  </div>

  <div class="box">
    <div style="font-weight:800;text-transform:uppercase;font-size:10px;color:#1e40af;margin-bottom:6px;">2. Part-A (Consignor &amp; Consignee Details)</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
      <div>
        <strong>From (Consignor):</strong><br/>
        ${esc(nic.fromTrdName)}<br/>
        GSTIN: <span style="font-family:monospace;">${esc(nic.fromGstin)}</span><br/>
        ${esc(nic.fromAddr1)}<br/>
        ${esc(nic.fromPlace)} - <strong>PIN ${nic.fromPincode}</strong>
      </div>
      <div>
        <strong>To (Ship-To / Consignee):</strong><br/>
        ${esc(nic.toTrdName)}<br/>
        GSTIN: <span style="font-family:monospace;">${esc(nic.toGstin)}</span><br/>
        ${esc(nic.toAddr1)}<br/>
        ${esc(nic.toPlace)} - <strong>PIN ${nic.toPincode}</strong>
      </div>
    </div>
  </div>

  <div class="box">
    <div style="font-weight:800;text-transform:uppercase;font-size:10px;color:#1e40af;margin-bottom:6px;">3. Goods Details by HSN</div>
    <table>
      <thead>
        <tr>
          <th style="text-align:center;">#</th>
          <th>HSN</th>
          <th>Product Description</th>
          <th style="text-align:right;">Qty</th>
          <th style="text-align:right;">Taxable Value</th>
          <th style="text-align:right;">Tax %</th>
        </tr>
      </thead>
      <tbody>${hsnRows}</tbody>
    </table>
    <div style="margin-top:8px;text-align:right;font-family:monospace;">
      Taxable: <strong>${formatINR(nic.totalValue)}</strong> | CGST: ${formatINR(nic.cgstValue)} | SGST: ${formatINR(nic.sgstValue)} | IGST: ${formatINR(nic.igstValue)} | Total: <strong>${formatINR(nic.totInvValue)}</strong>
    </div>
  </div>

  <div class="box">
    <div style="font-weight:800;text-transform:uppercase;font-size:10px;color:#1e40af;margin-bottom:6px;">4. Part-B (Transporter &amp; Vehicle Details)</div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
      <div><strong>Part Mode:</strong><br/>${invoice.eWayBillPartMode === 'part_a' ? 'Part-A Slip Only' : 'Combined (Part-A + Part-B)'}</div>
      <div><strong>Mode / Vehicle Type:</strong><br/>${esc(invoice.transportMode || 'Road')} (${esc(invoice.vehicleType || 'Regular')})</div>
      <div><strong>Vehicle No.:</strong><br/><strong style="font-family:monospace;">${esc(nic.vehicleNo || 'Pending / Transporter Update')}</strong></div>
      <div><strong>Transporter Name:</strong><br/>${esc(nic.transporterName || '—')}</div>
      <div><strong>Transporter ID:</strong><br/><span style="font-family:monospace;">${esc(nic.transporterId || '—')}</span></div>
      <div><strong>LR / GR Doc:</strong><br/>${esc(nic.transDocNo || '—')} ${nic.transDocDate ? `(${esc(nic.transDocDate)})` : ''}</div>
    </div>
  </div>
</body>
</html>`;
}
