import { BusinessProfile, Invoice } from '../types';
import {
  computeMultiRateInvoiceSummary,
  dateStringToIso,
  explainSupplyTaxTreatment,
  roundCurrency,
  validateRule46InvoiceNumber,
} from './calculations';
import { INDIAN_GST_STATES } from './gstLookup';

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

  if (sellerGstin.length !== 15) {
    errors.push('Supplier Shop GSTIN (15 characters) is missing in Shop Settings.');
  }
  if (!/^\d{6}$/.test(sellerPin)) {
    errors.push('Supplier PIN Code (6 digits) is missing in Shop Settings.');
  }
  if (!isExport && buyerGstin.length !== 15) {
    errors.push('Buyer GSTIN (15 characters) is required for B2B / SEZ e-Invoicing.');
  }
  if (!/^\d{6}$/.test(buyerPin)) {
    warnings.push('Buyer/Delivery 6-digit PIN code is blank; NIC IRP requires a valid 6-digit PIN.');
  }

  const rule46 = validateRule46InvoiceNumber(invoice.invoiceNumber);
  if (!rule46.valid && rule46.warning) {
    errors.push(rule46.warning);
  }
  if (!invoice.items || invoice.items.length === 0) {
    errors.push('Invoice must have at least one item.');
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
  const sellerStateCode = resolveStateCodeStr(profile.state, sellerGstin, '27');
  const sellerPin = parseInt((profile.pinCode || '').replace(/\D/g, '') || '400001', 10);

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

  const treat = explainSupplyTaxTreatment({
    sellerGstin,
    sellerState: profile.state,
    customerGstin: buyerGstin === 'URP' ? '' : buyerGstin,
    shipToGstin: invoice.shipToGstin || invoice.customer.shippingGstin,
    customerState: invoice.customer.shippingState || invoice.customer.state,
    placeOfSupply: invoice.placeOfSupply,
    customerType: invoice.customer.customerType,
    taxpayerScheme: invoice.taxSnapshot?.taxpayerScheme || profile.taxpayerScheme || 'regular',
  });

  const snap =
    invoice.taxSnapshot ||
    computeMultiRateInvoiceSummary({
      items: invoice.items,
      extraCharges: invoice.extraCharges,
      billDiscountType: invoice.discountType,
      billDiscountValue: invoice.discountValue,
      taxpayerScheme: profile.taxpayerScheme || 'regular',
      defaultGstRate,
      isIntraState: treat.isIntraState,
      manualRoundOff: invoice.roundOff,
      profile,
      placeOfSupply: invoice.placeOfSupply,
    });

  const isIntra = treat.isIntraState;
  const supTyp: NicEInvoicePayload['TranDtls']['SupTyp'] = isExport
    ? 'EXPWP'
    : isSez
    ? 'SEZWP'
    : 'B2B';

  const rawPreBillSubtotal = invoice.items.reduce((s, it) => s + (Number(it.itemTotal) || 0), 0);
  const billDisc = snap.billDiscountAmount || 0;

  const itemList: NicEInvoicePayload['ItemList'] = invoice.items.map((item, idx) => {
    const cleanHsn = (item.hsnCode || defaultHsn).replace(/\D/g, '') || defaultHsn;
    const isServc: 'Y' | 'N' = cleanHsn.startsWith('99') ? 'Y' : 'N';
    const qty = item.totalAreaSqFt > 0 ? Number(item.totalAreaSqFt.toFixed(2)) : item.quantity;
    const gross = roundCurrency(Number(item.itemTotal) || 0);
    const ratio = rawPreBillSubtotal > 0 ? gross / rawPreBillSubtotal : 0;
    const itemBillDisc = roundCurrency(billDisc * ratio);
    const rate =
      item.taxCategory && item.taxCategory !== 'taxable'
        ? 0
        : item.gstRate !== undefined
        ? item.gstRate
        : defaultGstRate;
    const assAmt =
      item.taxPricingMode === 'inclusive' && rate > 0
        ? roundCurrency(Math.max(0, gross - itemBillDisc) / (1 + rate / 100))
        : roundCurrency(Math.max(0, gross - itemBillDisc));
    const totalTax = roundCurrency(assAmt * (rate / 100));
    const half = isIntra ? roundCurrency(totalTax / 2) : 0;
    const cgstAmt = isIntra ? half : 0;
    const sgstAmt = isIntra ? roundCurrency(totalTax - half) : 0;
    const igstAmt = isIntra ? 0 : totalTax;

    return {
      SlNo: String(idx + 1),
      PrdDesc: `${item.name}${item.locationTag ? ` (${item.locationTag})` : ''}`.slice(0, 300),
      IsServc: isServc,
      HsnCd: cleanHsn,
      Qty: qty,
      Unit: (item.uqc || (item.totalAreaSqFt > 0 ? 'SQF' : 'NOS')).toUpperCase().slice(0, 8),
      UnitPrice: qty > 0 ? roundCurrency(gross / qty) : gross,
      TotAmt: gross,
      Discount: itemBillDisc,
      AssAmt: assAmt,
      GstRt: rate,
      IgstAmt: igstAmt,
      CgstAmt: cgstAmt,
      SgstAmt: sgstAmt,
      TotItemVal: roundCurrency(assAmt + totalTax),
    };
  });

  const extraChargesTotal = roundCurrency(
    (invoice.extraCharges || []).reduce((acc, c) => acc + (Number(c.amount) || 0), 0)
  );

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
      AssVal: roundCurrency(snap.taxableSubtotal),
      CgstVal: roundCurrency(snap.cgstTotal),
      SgstVal: roundCurrency(snap.sgstTotal),
      IgstVal: roundCurrency(snap.igstTotal),
      Discount: roundCurrency(snap.itemDiscountTotal + snap.billDiscountAmount),
      OthChrg: extraChargesTotal,
      RndOffAmt: roundCurrency(invoice.roundOff ?? snap.roundOff ?? 0),
      TotInvVal: roundCurrency(invoice.totalAmount > 0 ? invoice.totalAmount : snap.grandTotal),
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
