import {
  BusinessProfile,
  EWayBillGspConfig,
  EWayBillSubSupplyType,
  EWayBillTransportMode,
  Invoice,
} from '../types';
import {
  computeMultiRateInvoiceSummary,
  dateStringToIso,
  formatINR,
  roundCurrency,
} from './calculations';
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
  if (partMode === 'part_a') {
    if (!transId && !transDocNo) {
      errors.push('For Part-A Slip only, enter Transporter GSTIN/ID or LR/Doc No. so transporter can update Part-B.');
    }
  } else {
    if (mode === 'Road' && !vehicle && !(transId && transDocNo)) {
      errors.push('For Road transport, enter Vehicle No. OR Transporter ID + LR/Doc No.');
    }
    if (mode !== 'Road' && !transDocNo) {
      errors.push(`Transporter / GR / Airway Doc No. is required for ${mode} transport.`);
    }
  }
  if (!invoice.items || invoice.items.length === 0) {
    errors.push('Invoice must contain at least one item.');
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

  const snap =
    invoice.taxSnapshot ||
    computeMultiRateInvoiceSummary({
      items: invoice.items,
      extraCharges: invoice.extraCharges,
      billDiscountType: invoice.discountType,
      billDiscountValue: invoice.discountValue,
      taxpayerScheme: profile.taxpayerScheme || 'regular',
      defaultGstRate: gstRate,
      isIntraState,
      manualRoundOff: invoice.roundOff,
      profile,
      placeOfSupply: invoice.placeOfSupply,
    });

  const taxableTotal = snap.taxableSubtotal;
  const cgstValue = snap.cgstTotal;
  const sgstValue = snap.sgstTotal;
  const igstValue = snap.igstTotal;

  const itemList: NicEwayBillItem[] = invoice.items.map((item) => {
    const cleanHsn = parseInt((item.hsnCode || defaultHsn).replace(/\D/g, '') || defaultHsn, 10);
    const itemRate =
      item.taxCategory && item.taxCategory !== 'taxable'
        ? 0
        : item.gstRate !== undefined
        ? item.gstRate
        : gstRate;
    return {
      productName: item.name.slice(0, 100),
      productDesc: `${item.name} (${item.profileBrand || 'uPVC'})`.slice(0, 100),
      hsnCode: cleanHsn,
      quantity: item.totalAreaSqFt > 0 ? Number(item.totalAreaSqFt.toFixed(2)) : item.quantity,
      qtyUnit: item.totalAreaSqFt > 0 ? 'SQF' : 'NOS',
      taxableAmount: roundCurrency(item.itemTotal),
      cgstRate: isIntraState ? itemRate / 2 : 0,
      sgstRate: isIntraState ? itemRate / 2 : 0,
      igstRate: isIntraState ? 0 : itemRate,
      cessRate: 0,
    };
  });

  const extraChargesTotal = (invoice.extraCharges || []).reduce(
    (acc, c) => acc + (Number(c.amount) || 0),
    0
  );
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

  const isPartAOnly = invoice.eWayBillPartMode === 'part_a';
  const doc: NicEwayBillDocument = {
    supplyType: 'O',
    subSupplyType: mapSubSupplyCode(invoice.eWayBillSubSupplyType) as any,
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
