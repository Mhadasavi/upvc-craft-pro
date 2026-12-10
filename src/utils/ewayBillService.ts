import { BusinessProfile, EWayBillGspConfig, EWayBillTransportMode, Invoice } from '../types';
import { computeGstTotals, dateStringToIso, roundCurrency } from './calculations';
import { INDIAN_GST_STATES, parseGstinStructure } from './gstLookup';
import { isSupabaseConfigured, supabase } from './supabaseClient';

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
  subSupplyType: '1';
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

export function validateEwayBillReadiness(
  invoice: Invoice,
  profile: BusinessProfile
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const fromGstin = (profile.gstin || '').trim().toUpperCase();
  const fromPin = (profile.pinCode || '').replace(/\D/g, '');
  const toPin = (invoice.customer.shippingPinCode || '').replace(/\D/g, '');
  const distance = Number(invoice.eWayBillDistanceKm || 0);
  const mode = invoice.transportMode || 'Road';
  const vehicle = (invoice.vehicleNumber || '').replace(/\s+/g, '').toUpperCase();
  const transId = (invoice.transporterId || '').trim().toUpperCase();
  const transDocNo = (invoice.transDocNo || '').trim();

  if (fromGstin.length !== 15) {
    errors.push('Supplier Shop GSTIN (15 chars) is missing in Shop Settings.');
  }
  if (!/^\d{6}$/.test(fromPin)) {
    errors.push('Supplier From PIN Code (6 digits) is missing in Shop Settings.');
  }
  if (!/^\d{6}$/.test(toPin)) {
    errors.push('Delivery To PIN Code (6 digits) is required on the invoice.');
  }
  if (!Number.isFinite(distance) || distance <= 0) {
    errors.push('Approx. Transit Distance (km) must be greater than 0.');
  }
  if (mode === 'Road' && !vehicle && !(transId && transDocNo)) {
    errors.push('For Road transport, enter Vehicle No. OR Transporter ID + LR/Doc No.');
  }
  if (mode !== 'Road' && !transDocNo) {
    errors.push(`Transporter / GR / Airway Doc No. is required for ${mode} transport.`);
  }
  if (!invoice.items || invoice.items.length === 0) {
    errors.push('Invoice must contain at least one item.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function buildNicEwayBillPayload(
  invoice: Invoice,
  profile: BusinessProfile,
  opts?: { gstRate?: number; defaultHsn?: string }
): NicEwayBillJsonFile {
  const gstRate = opts?.gstRate ?? 18;
  const defaultHsn = (opts?.defaultHsn || '39252000').replace(/\D/g, '') || '39252000';
  const fromGstin = (profile.gstin || '').trim().toUpperCase();
  const toGstin = (invoice.customer.gstin || '').trim().toUpperCase() || 'URP';

  const fromStateCode = resolveStateCodeNumber(profile.state, fromGstin, 9);
  const toStateCode = resolveStateCodeNumber(
    invoice.placeOfSupply || invoice.customer.shippingState,
    toGstin === 'URP' ? '' : toGstin,
    fromStateCode
  );
  const isIntraState = fromStateCode === toStateCode;

  const itemsSubtotal = invoice.items.reduce((acc, i) => acc + i.itemTotal, 0);
  const extraChargesTotal = (invoice.extraCharges || []).reduce(
    (acc, c) => acc + (Number(c.amount) || 0),
    0
  );
  const taxableTotal = roundCurrency(itemsSubtotal + extraChargesTotal);
  const { gstAmount } = computeGstTotals(taxableTotal, gstRate, false);
  const halfGst = roundCurrency(gstAmount / 2);

  const cgstValue = isIntraState ? halfGst : 0;
  const sgstValue = isIntraState ? roundCurrency(gstAmount - halfGst) : 0;
  const igstValue = isIntraState ? 0 : gstAmount;

  const itemList: NicEwayBillItem[] = invoice.items.map((item) => {
    const cleanHsn = parseInt((item.hsnCode || defaultHsn).replace(/\D/g, '') || defaultHsn, 10);
    return {
      productName: item.name.slice(0, 100),
      productDesc: `${item.name} (${item.profileBrand || 'uPVC'})`.slice(0, 100),
      hsnCode: cleanHsn,
      quantity: item.totalAreaSqFt > 0 ? Number(item.totalAreaSqFt.toFixed(2)) : item.quantity,
      qtyUnit: item.totalAreaSqFt > 0 ? 'SQF' : 'NOS',
      taxableAmount: roundCurrency(item.itemTotal),
      cgstRate: isIntraState ? gstRate / 2 : 0,
      sgstRate: isIntraState ? gstRate / 2 : 0,
      igstRate: isIntraState ? 0 : gstRate,
      cessRate: 0,
    };
  });

  if (extraChargesTotal > 0) {
    itemList.push({
      productName: 'Freight, Loading & Hoisting Charges',
      productDesc: (invoice.extraCharges || []).map((c) => c.label).join(', ').slice(0, 100),
      hsnCode: 996511,
      quantity: 1,
      qtyUnit: 'OTH',
      taxableAmount: roundCurrency(extraChargesTotal),
      cgstRate: isIntraState ? gstRate / 2 : 0,
      sgstRate: isIntraState ? gstRate / 2 : 0,
      igstRate: isIntraState ? 0 : gstRate,
      cessRate: 0,
    });
  }

  const fromPin = parseInt((profile.pinCode || '000000').replace(/\D/g, ''), 10) || 0;
  const toPin = parseInt((invoice.customer.shippingPinCode || '000000').replace(/\D/g, ''), 10) || 0;
  const parsedToStruct = toGstin !== 'URP' ? parseGstinStructure(toGstin) : null;

  const doc: NicEwayBillDocument = {
    supplyType: 'O',
    subSupplyType: '1',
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
    otherValue: Number(invoice.roundOff || 0),
    totInvValue: roundCurrency(invoice.totalAmount),
    transMode: mapTransModeCode(invoice.transportMode),
    transDistance: String(Math.max(1, Math.round(invoice.eWayBillDistanceKm || 25))),
    transporterId: (invoice.transporterId || '').trim().toUpperCase(),
    transporterName: (invoice.transporterName || '').trim(),
    transDocNo: (invoice.transDocNo || '').trim(),
    transDocDate: invoice.transDocDate ? toNicDate(invoice.transDocDate) : toNicDate(invoice.date),
    vehicleNo: (invoice.vehicleNumber || '').replace(/\s+/g, '').toUpperCase(),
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
  ewayBillNo?: string;
  ewayBillDate?: string;
  validUpto?: string;
  message: string;
  payload: NicEwayBillJsonFile;
}

/**
 * Generates an official 12-digit E-Way Bill via configurable GSP Proxy
 * (Supabase Edge Function `eway-bill-proxy` OR custom GSP proxyUrl in Invoice Settings).
 */
export async function generateEwayBillViaGsp(params: {
  invoice: Invoice;
  profile: BusinessProfile;
  gspConfig?: EWayBillGspConfig;
  gstRate?: number;
  defaultHsn?: string;
}): Promise<LiveEwayBillApiResult> {
  const { invoice, profile, gspConfig, gstRate, defaultHsn } = params;
  const payload = buildNicEwayBillPayload(invoice, profile, { gstRate, defaultHsn });
  const readiness = validateEwayBillReadiness(invoice, profile);

  if (!readiness.valid) {
    return {
      success: false,
      message: readiness.errors.join(' '),
      payload,
    };
  }

  const customProxy = (gspConfig?.proxyUrl || '').trim();
  const hasClientCreds = Boolean(
    (gspConfig?.apiKey || '').trim() ||
      (gspConfig?.clientSecret || '').trim() ||
      (gspConfig?.nicUsername || '').trim()
  );
  const isEdgeEnabled = Boolean(gspConfig?.enabled) || hasClientCreds;
  const bill = payload.billLists[0];

  if (!customProxy && !isEdgeEnabled) {
    return {
      success: false,
      message:
        'Live E-Way Bill API is not enabled/configured yet. Enable Live GSP Proxy + add credentials in Settings → Tax & Invoices (and deploy "eway-bill-proxy" to Supabase), OR click "Download NIC JSON" below for ewaybillgst.gov.in.',
      payload,
    };
  }

  try {
    let data: any;

    if (customProxy) {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (gspConfig?.apiKey) headers['x-api-key'] = gspConfig.apiKey;
      const resp = await fetch(customProxy, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          provider: gspConfig?.provider || 'custom',
          environment: gspConfig?.environment || 'sandbox',
          credentials: {
            clientId: gspConfig?.clientId,
            clientSecret: gspConfig?.clientSecret,
            apiKey: gspConfig?.apiKey,
            nicUsername: gspConfig?.nicUsername,
            nicPassword: gspConfig?.nicPassword,
          },
          bill,
          payload,
        }),
      });
      data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return {
          success: false,
          message: data?.error || data?.message || `Proxy returned HTTP ${resp.status}`,
          payload,
        };
      }
    } else if (isSupabaseConfigured && supabase) {
      const { data: fnData, error: fnError } = await supabase.functions.invoke('eway-bill-proxy', {
        body: {
          provider: gspConfig?.provider || 'sandbox',
          environment: gspConfig?.environment || 'sandbox',
          credentials: {
            clientId: gspConfig?.clientId,
            clientSecret: gspConfig?.clientSecret,
            apiKey: gspConfig?.apiKey,
            nicUsername: gspConfig?.nicUsername,
            nicPassword: gspConfig?.nicPassword,
          },
          bill,
          payload,
        },
      });
      if (fnError) {
        const rawMsg = fnError.message || '';
        const isPreflightOrFetchError =
          rawMsg.includes('Failed to send a request') ||
          rawMsg.includes('FunctionsFetchError') ||
          rawMsg.includes('Failed to fetch') ||
          rawMsg.includes('CORS');
        return {
          success: false,
          message: isPreflightOrFetchError
            ? 'Supabase Edge Function "eway-bill-proxy" is not deployed or failed CORS preflight. Deploy it with: npx supabase functions deploy eway-bill-proxy --no-verify-jwt (or use "Download NIC JSON" below).'
            : rawMsg ||
              'Supabase Edge Function "eway-bill-proxy" returned an error. Deploy the function or download NIC JSON for manual upload.',
          payload,
        };
      }
      data = fnData;
    } else {
      return {
        success: false,
        message:
          'No GSP Proxy URL or Supabase Edge Function configured. Add GSP credentials in Settings → Tax & Invoices or use "Download NIC EWB JSON".',
        payload,
      };
    }

    const ebn = String(
      data?.ewayBillNo || data?.eway_bill_no || data?.EwbNo || data?.data?.ewayBillNo || ''
    ).replace(/\D/g, '');
    if (!/^\d{12}$/.test(ebn)) {
      return {
        success: false,
        message:
          data?.error ||
          data?.message ||
          'GSP API responded without a valid 12-digit E-Way Bill Number.',
        payload,
      };
    }

    return {
      success: true,
      ewayBillNo: ebn,
      ewayBillDate: data?.ewayBillDate || data?.EwbDt || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      validUpto: data?.validUpto || data?.EwbValidTill || undefined,
      message: `Live E-Way Bill ${ebn} generated successfully.`,
      payload,
    };
  } catch (err: any) {
    return {
      success: false,
      message:
        err?.message ||
        'Network error reaching GSP Proxy. You can download the NIC EWB JSON below to generate on ewaybillgst.gov.in.',
      payload,
    };
  }
}
