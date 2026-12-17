// Server-side GSTIN checksum, E-Way Bill NIC v1.04, and E-Invoice Schema v1.1 validation.

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function verifyGstinChecksum(rawGstin: unknown): boolean {
  const gstin = String(rawGstin || '').trim().toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin)) {
    return false;
  }
  const stateNum = parseInt(gstin.slice(0, 2), 10);
  if (!((stateNum >= 1 && stateNum <= 38) || stateNum === 96 || stateNum === 97)) {
    return false;
  }

  let factor = 2;
  let sum = 0;
  for (let i = 13; i >= 0; i--) {
    const codePoint = GSTIN_CHARS.indexOf(gstin[i]);
    if (codePoint < 0) return false;
    let digit = codePoint * factor;
    factor = factor === 2 ? 1 : 2;
    digit = Math.floor(digit / 36) + (digit % 36);
    sum += digit;
  }
  const checkCodePoint = (36 - (sum % 36)) % 36;
  return gstin[14] === GSTIN_CHARS[checkCodePoint];
}

export interface ServerValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateEwayBillServerPayload(bill: Record<string, unknown> | undefined | null): ServerValidationResult {
  const errors: string[] = [];
  if (!bill || typeof bill !== 'object') {
    return { valid: false, errors: ['Missing bill payload object.'] };
  }

  const fromGstin = String(bill.fromGstin || '').trim().toUpperCase();
  const toGstin = String(bill.toGstin || '').trim().toUpperCase();
  const docNo = String(bill.docNo || '').trim();
  const docDate = String(bill.docDate || '').trim();
  const fromPin = String(bill.fromPincode || '').replace(/\D/g, '');
  const toPin = String(bill.toPincode || '').replace(/\D/g, '');
  const transMode = String(bill.transMode || '1');
  const vehicleNo = String(bill.vehicleNo || '').replace(/\s+/g, '').toUpperCase();
  const transporterId = String(bill.transporterId || '').trim().toUpperCase();
  const transDocNo = String(bill.transDocNo || '').trim();
  const distance = Number(bill.transDistance || 0);

  if (!verifyGstinChecksum(fromGstin)) {
    errors.push('Invalid supplier GSTIN (fails format or Mod-36 checksum).');
  }
  if (toGstin !== 'URP' && !verifyGstinChecksum(toGstin)) {
    errors.push('Invalid recipient GSTIN (must be URP or a valid 15-character GSTIN).');
  }
  if (!docNo || docNo.length > 16 || !/^[A-Za-z0-9/-]+$/.test(docNo)) {
    errors.push('Document number violates CGST Rule 46 (1..16 chars [A-Za-z0-9/-]).');
  }
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(docDate)) {
    errors.push('Document date must be in DD/MM/YYYY format.');
  }
  if (!/^\d{6}$/.test(fromPin)) {
    errors.push('Supplier fromPincode must be a valid 6-digit PIN.');
  }
  if (!/^\d{6}$/.test(toPin)) {
    errors.push('Delivery toPincode must be a valid 6-digit PIN.');
  }
  if (!Number.isFinite(distance) || distance < 1 || distance > 4000) {
    errors.push('Transit distance must be between 1 and 4000 km.');
  }
  if (!['1', '2', '3', '4'].includes(transMode)) {
    errors.push('Invalid transport mode code (must be 1=Road, 2=Rail, 3=Air, or 4=Ship).');
  }

  // Note: If Part-A slip only, transporterId or transDocNo is required; if Part-B Road, vehicleNo or transDocNo+transporterId is required.
  if (transMode === '1' && !vehicleNo && !transporterId && !transDocNo) {
    errors.push('Provide Vehicle No. (or Transporter ID / LR Doc No. for Part-A slip).');
  }
  if (vehicleNo && !/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{3,4}$/.test(vehicleNo)) {
    errors.push('Vehicle number format appears invalid (expected e.g. UP16AB1234).');
  }
  if (transMode !== '1' && !transDocNo) {
    errors.push('Transport document number (transDocNo) is required for Rail/Air/Ship.');
  }

  const items = Array.isArray(bill.itemList) ? (bill.itemList as Array<Record<string, unknown>>) : [];
  if (items.length === 0) {
    errors.push('E-Way Bill itemList must include at least one line item.');
  } else {
    items.forEach((it, idx) => {
      const hsn = String(it?.hsnCode || '').replace(/\D/g, '');
      if (!/^\d{4}(\d{2})?(\d{2})?$/.test(hsn)) {
        errors.push(`Item #${idx + 1} HSN code must be 4, 6, or 8 digits.`);
      }
      if (Number(it?.taxableAmount || 0) < 0) {
        errors.push(`Item #${idx + 1} taxableAmount cannot be negative.`);
      }
    });
  }

  const totalValue = Number(bill.totalValue || 0);
  const cgst = Number(bill.cgstValue || 0);
  const sgst = Number(bill.sgstValue || 0);
  const igst = Number(bill.igstValue || 0);
  const cess = Number(bill.cessValue || 0);
  const other = Number(bill.otherValue || 0);
  const totInvValue = Number(bill.totInvValue || 0);
  const expectedTotal = totalValue + cgst + sgst + igst + cess + other;
  if (Math.abs(expectedTotal - totInvValue) > 1.0) {
    errors.push(
      `Invoice total reconciliation mismatch: taxable + taxes + roundOff (${expectedTotal.toFixed(2)}) != totInvValue (${totInvValue.toFixed(2)}).`
    );
  }

  return { valid: errors.length === 0, errors };
}

export function validateEInvoiceServerPayload(payload: Record<string, unknown> | undefined | null): ServerValidationResult {
  const errors: string[] = [];
  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['Missing NIC E-Invoice payload object.'] };
  }

  const tranDtls = (payload.TranDtls || {}) as Record<string, unknown>;
  const docDtls = (payload.DocDtls || {}) as Record<string, unknown>;
  const sellerDtls = (payload.SellerDtls || {}) as Record<string, unknown>;
  const buyerDtls = (payload.BuyerDtls || {}) as Record<string, unknown>;
  const valDtls = (payload.ValDtls || {}) as Record<string, unknown>;
  const items = Array.isArray(payload.ItemList) ? (payload.ItemList as Array<Record<string, unknown>>) : [];

  const supTyp = String(tranDtls.SupTyp || '');
  if (!['B2B', 'SEZWP', 'SEZWOP', 'EXPWP', 'EXPWOP'].includes(supTyp)) {
    errors.push('Invalid TranDtls.SupTyp value.');
  }

  const sellerGstin = String(sellerDtls.Gstin || '').toUpperCase();
  const buyerGstin = String(buyerDtls.Gstin || '').toUpperCase();
  if (!verifyGstinChecksum(sellerGstin)) {
    errors.push('SellerDtls.Gstin is invalid.');
  }
  if (!supTyp.startsWith('EXP') && !verifyGstinChecksum(buyerGstin)) {
    errors.push('BuyerDtls.Gstin must be a valid 15-character GSTIN for B2B / SEZ e-Invoicing.');
  }

  const docNo = String(docDtls.No || '').trim();
  if (!docNo || docNo.length > 16 || !/^[A-Za-z0-9/-]+$/.test(docNo)) {
    errors.push('DocDtls.No violates Rule 46 (1..16 chars [A-Za-z0-9/-]).');
  }
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(String(docDtls.Dt || ''))) {
    errors.push('DocDtls.Dt must be DD/MM/YYYY.');
  }
  if (items.length === 0) {
    errors.push('ItemList must contain at least one item.');
  }

  let itemAssSum = 0;
  let itemTaxSum = 0;
  items.forEach((it, idx) => {
    const hsn = String(it?.HsnCd || '').replace(/\D/g, '');
    if (!/^\d{4}(\d{2})?(\d{2})?$/.test(hsn)) {
      errors.push(`Item #${idx + 1} HsnCd must be 4, 6, or 8 digits.`);
    }
    const assAmt = Number(it?.AssAmt || 0);
    const lineTax = Number(it?.CgstAmt || 0) + Number(it?.SgstAmt || 0) + Number(it?.IgstAmt || 0);
    itemAssSum += assAmt;
    itemTaxSum += lineTax;
  });

  const assVal = Number(valDtls.AssVal || 0);
  const totalValTax =
    Number(valDtls.CgstVal || 0) + Number(valDtls.SgstVal || 0) + Number(valDtls.IgstVal || 0);
  const othChrg = Number(valDtls.OthChrg || 0);
  const rndOff = Number(valDtls.RndOffAmt || 0);
  const totInvVal = Number(valDtls.TotInvVal || 0);

  if (Math.abs(itemAssSum - assVal) > 1.0) {
    errors.push(`ValDtls.AssVal (${assVal.toFixed(2)}) does not match sum of ItemList.AssAmt (${itemAssSum.toFixed(2)}).`);
  }
  if (Math.abs(itemTaxSum - totalValTax) > 1.0) {
    errors.push('ValDtls tax totals do not match sum of ItemList tax amounts.');
  }
  if (Math.abs(assVal + totalValTax + othChrg + rndOff - totInvVal) > 1.0) {
    errors.push('ValDtls.TotInvVal does not reconcile with AssVal + Taxes + OthChrg + RndOffAmt.');
  }

  return { valid: errors.length === 0, errors };
}

export async function sha256Hex(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
