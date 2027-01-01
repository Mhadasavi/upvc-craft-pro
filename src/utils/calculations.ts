import {
  BusinessProfile,
  CreditDebitNote,
  CustomerReceipt,
  CustomerType,
  DimensionDisplayMode,
  DiscountType,
  EInvoiceConfig,
  EInvoiceEnforcementPolicy,
  EInvoiceStatus,
  ExtraCharge,
  IndustryType,
  InvoiceDocumentType,
  InvoiceRateBreakupRow,
  InvoiceTaxSnapshot,
  MeasurementUnit,
  OpeningDirection,
  PricingMode,
  QuotationItem,
  RateSheetItem,
  SashPanelType,
  SashSlideDirection,
  TaxCategory,
  TaxPricingMode,
  TaxpayerScheme,
  WorkshopCutItem,
  Quotation,
  Invoice,
  InvoiceSettings,
  QuotationNumberFormat,
  QuotationSettings,
} from '../types';
import { WOODEN_DOOR_PRESETS } from '../modules/wooden-doors';
import { INTERIORS_SERVICE_PRESETS } from '../modules/interiors-services';
import { ALUMINIUM_SERIES_PRESETS } from '../modules/aluminium';

export const SOOT_PER_INCH = 8;
export const MM_PER_INCH = 25.4;
export const MM_PER_SOOT = MM_PER_INCH / SOOT_PER_INCH; // 3.175 mm exact

/**
 * Convert Inches + Soot (where 1 inch = 8 soot) to decimal inches.
 */
export function inchesAndSootToInches(inches: number, soot = 0): number {
  const safeIn = !isNaN(inches) && inches > 0 ? inches : 0;
  const safeSoot = !isNaN(soot) && soot > 0 ? soot : 0;
  return safeIn + safeSoot / SOOT_PER_INCH;
}

/**
 * Convert Soot directly to millimeters (1 soot = 3.175 mm).
 */
export function sootToMm(soot: number): number {
  if (isNaN(soot) || soot <= 0) return 0;
  return Math.round(soot * MM_PER_SOOT * 1000) / 1000;
}

/**
 * Convert decimal inches to millimeters preserving sub-mm soot precision (e.g. 48.5" -> 1231.9 mm).
 */
export function inchesToMm(inches: number): number {
  if (isNaN(inches) || inches <= 0) return 0;
  return Math.round(inches * MM_PER_INCH * 1000) / 1000;
}

/**
 * Split decimal inches into normalized whole inches + integer soot (0-7).
 */
export function inchesToInchesAndSoot(totalInches: number): { inches: number; soot: number } {
  if (isNaN(totalInches) || totalInches <= 0) return { inches: 0, soot: 0 };
  const totalSoot = Math.round(totalInches * SOOT_PER_INCH);
  return {
    inches: Math.floor(totalSoot / SOOT_PER_INCH),
    soot: totalSoot % SOOT_PER_INCH,
  };
}

/**
 * Format decimal inches as human-readable "in + soot" notation (e.g. 48" 4 Soot).
 */
export function formatInchesAndSoot(totalInches: number): string {
  const { inches, soot } = inchesToInchesAndSoot(totalInches);
  return soot > 0 ? `${inches}" ${soot} Soot` : `${inches}"`;
}

/**
 * Convert any supported dimension unit to inches
 */
export function toInches(value: number, unit: MeasurementUnit, extraSoot = 0): number {
  const safeVal = !isNaN(value) && value > 0 ? value : 0;
  const safeSoot = !isNaN(extraSoot) && extraSoot > 0 ? extraSoot : 0;
  if (unit === 'in-soot') {
    if (safeVal <= 0 && safeSoot <= 0) return 0;
    return inchesAndSootToInches(safeVal, safeSoot);
  }
  if (safeVal <= 0) return 0;
  switch (unit) {
    case 'in':
      return safeVal;
    case 'mm':
      return Math.round((safeVal / 25.4) * 1000) / 1000;
    case 'cm':
      return Math.round((safeVal / 2.54) * 1000) / 1000;
    case 'ft':
      return Math.round(safeVal * 12 * 1000) / 1000;
    case 'soot':
      return safeVal / SOOT_PER_INCH;
  }
}

/**
 * Convert inches to target unit
 */
export function fromInches(inches: number, targetUnit: MeasurementUnit): number {
  if (isNaN(inches) || inches <= 0) return 0;
  switch (targetUnit) {
    case 'in':
      return Math.round(inches * 100) / 100;
    case 'in-soot':
      return inchesToInchesAndSoot(inches).inches;
    case 'soot':
      return Math.round(inches * SOOT_PER_INCH);
    case 'mm':
      return Math.round(inches * 25.4 * 10) / 10;
    case 'cm':
      return Math.round(inches * 2.54 * 100) / 100;
    case 'ft':
      return Math.round((inches / 12) * 100) / 100;
  }
}

/**
 * Format dimension display with mm equivalent
 */
export function formatDimension(
  widthInches: number,
  heightInches: number,
  unit?: MeasurementUnit
): {
  imperial: string;
  metric: string;
} {
  const wMm = inchesToMm(widthInches);
  const hMm = inchesToMm(heightInches);
  const imperial =
    unit === 'in-soot'
      ? `${formatInchesAndSoot(widthInches)} W × ${formatInchesAndSoot(heightInches)} H`
      : unit === 'soot'
      ? `${Math.round(widthInches * SOOT_PER_INCH)} Soot W × ${Math.round(heightInches * SOOT_PER_INCH)} Soot H`
      : `${widthInches}" W × ${heightInches}" H`;
  return {
    imperial,
    metric: `${wMm} × ${hMm} mm`,
  };
}

/**
 * Format item dimensions according to selected print dimension display mode
 */
export function getItemDimensionDisplays(
  item: Pick<
    QuotationItem,
    'unit' | 'rawWidth' | 'rawHeight' | 'rawWidthSoot' | 'rawHeightSoot' | 'widthInInches' | 'heightInInches'
  >,
  mode: DimensionDisplayMode = 'in-mm'
): { primary: string; secondary?: string; parts: string[] } {
  const wIn = item.unit === 'in' ? item.rawWidth : Math.round(item.widthInInches * 1000) / 1000;
  const hIn = item.unit === 'in' ? item.rawHeight : Math.round(item.heightInInches * 1000) / 1000;
  const wMm = item.unit === 'mm' ? item.rawWidth : inchesToMm(item.widthInInches);
  const hMm = item.unit === 'mm' ? item.rawHeight : inchesToMm(item.heightInInches);
  const wFt = item.unit === 'ft' ? item.rawWidth : Math.round((item.widthInInches / 12) * 100) / 100;
  const hFt = item.unit === 'ft' ? item.rawHeight : Math.round((item.heightInInches / 12) * 100) / 100;

  const inStr =
    item.unit === 'in-soot'
      ? `${formatInchesAndSoot(item.widthInInches)} × ${formatInchesAndSoot(item.heightInInches)}`
      : item.unit === 'soot'
      ? `${Math.round(item.widthInInches * SOOT_PER_INCH)} Soot × ${Math.round(item.heightInInches * SOOT_PER_INCH)} Soot`
      : item.unit === 'cm'
      ? `${item.rawWidth} cm × ${item.rawHeight} cm (${wIn}" × ${hIn}")`
      : `${wIn}" × ${hIn}"`;
  const mmStr = `${wMm} × ${hMm} mm`;
  const ftStr = `${wFt} ft × ${hFt} ft`;

  switch (mode) {
    case 'in':
      return { primary: inStr, parts: [inStr] };
    case 'mm':
      return { primary: mmStr, parts: [mmStr] };
    case 'ft':
      return { primary: ftStr, parts: [ftStr] };
    case 'all':
      return { primary: inStr, secondary: `${mmStr} • ${ftStr}`, parts: [inStr, mmStr, ftStr] };
    case 'in-mm':
    default:
      return { primary: inStr, secondary: mmStr, parts: [inStr, mmStr] };
  }
}

/**
 * Calculate area in square feet
 */
export function calculateAreaSqFt(widthInches: number, heightInches: number): number {
  if (widthInches <= 0 || heightInches <= 0) return 0;
  const area = (widthInches * heightInches) / 144;
  return Math.round(area * 100) / 100;
}

/**
 * Compute per-unit hardware cost from selected hardware accessories
 */
export function getHardwareCostPerUnit(accessories: {
  heavyDutyRollers?: boolean;
  crescentLock?: boolean;
}): number {
  let cost = 0;
  if (accessories.heavyDutyRollers) cost += 300;
  if (accessories.crescentLock) cost += 300;
  return cost;
}

/**
 * Converts rupees to integer minor units (paise) using decimal string scaling
 * to avoid IEEE-754 binary floating-point rounding drift (e.g. 1.005 -> 101 paise).
 */
export function toPaise(rupees: number): number {
  const num = Number(rupees);
  if (!Number.isFinite(num)) return 0;
  const neg = num < 0;
  const absFixed = Math.abs(num).toFixed(8);
  const [intPart, fracPart = ''] = absFixed.split('.');
  const wholePaise = BigInt(intPart) * 100n + BigInt(fracPart.slice(0, 2).padEnd(2, '0'));
  const thirdDigit = parseInt(fracPart[2] || '0', 10);
  const remainingDigits = fracPart.slice(3);
  const roundUp = thirdDigit > 5 || (thirdDigit === 5 && /[1-9]/.test(remainingDigits)) || thirdDigit === 5;
  const rounded = wholePaise + (roundUp ? 1n : 0n);
  return neg ? -Number(rounded) : Number(rounded);
}

/**
 * Converts integer paise back to rupees with exact 2-decimal precision.
 */
export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

/**
 * Allocates `totalPaise` across weighted lines using largest-remainder apportionment
 * so the allocated shares always sum exactly to `totalPaise`.
 */
export function allocatePaiseProportionally(totalPaise: number, weightsPaise: number[]): number[] {
  if (totalPaise <= 0 || weightsPaise.length === 0) return weightsPaise.map(() => 0);
  const sumWeights = weightsPaise.reduce((s, w) => s + Math.max(0, w), 0);
  if (sumWeights <= 0) return weightsPaise.map(() => 0);

  const exactShares = weightsPaise.map((w) => {
    const cleanW = Math.max(0, w);
    const num = totalPaise * cleanW;
    const base = Math.floor(num / sumWeights);
    const rem = num % sumWeights;
    return { base, rem };
  });

  let allocatedSum = exactShares.reduce((s, e) => s + e.base, 0);
  const order = exactShares
    .map((e, idx) => ({ idx, rem: e.rem }))
    .sort((a, b) => b.rem - a.rem || a.idx - b.idx);

  let cursor = 0;
  while (allocatedSum < totalPaise && cursor < order.length) {
    exactShares[order[cursor].idx].base += 1;
    allocatedSum += 1;
    cursor += 1;
  }

  return exactShares.map((e) => e.base);
}

/**
 * Rounds any INR currency value cleanly to 2 decimal places (paise precision) via minor-unit scaling.
 */
export function roundCurrency(value: number): number {
  return fromPaise(toPaise(value));
}

const ONES_WORDS = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS_WORDS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES_WORDS[n];
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return ones > 0 ? `${TENS_WORDS[tens]} ${ONES_WORDS[ones]}` : TENS_WORDS[tens];
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';
  const parts: string[] = [];
  let rem = Math.floor(num);

  if (rem >= 10000000) {
    const crores = Math.floor(rem / 10000000);
    parts.push(`${integerToIndianWords(crores)} Crore`);
    rem %= 10000000;
  }
  if (rem >= 100000) {
    const lakhs = Math.floor(rem / 100000);
    parts.push(`${twoDigitsToWords(lakhs)} Lakh`);
    rem %= 100000;
  }
  if (rem >= 1000) {
    const thousands = Math.floor(rem / 1000);
    parts.push(`${twoDigitsToWords(thousands)} Thousand`);
    rem %= 1000;
  }
  if (rem >= 100) {
    const hundreds = Math.floor(rem / 100);
    parts.push(`${ONES_WORDS[hundreds]} Hundred`);
    rem %= 100;
  }
  if (rem > 0) {
    parts.push(twoDigitsToWords(rem));
  }
  return parts.join(' ').trim();
}

/**
 * Converts an INR amount to Indian numbering words (e.g. "Thirty Four Thousand Only").
 */
export function numberToIndianCurrencyWords(amount: number): string {
  const clean = roundCurrency(Math.abs(amount));
  let rupees = Math.floor(clean);
  let paise = Math.round((clean - rupees) * 100);
  if (paise >= 100) {
    rupees += 1;
    paise = 0;
  }
  const rupeeWords = integerToIndianWords(rupees);
  if (paise > 0) {
    const paiseWords = twoDigitsToWords(paise);
    return `${rupeeWords} and ${paiseWords} Paise Only`;
  }
  return `${rupeeWords} Only`;
}

/**
 * Computes GST amount, optional nearest-rupee Round Off, and grand total for a taxable subtotal.
 */
export function computeGstTotals(
  taxableSubtotal: number,
  gstRate = 18,
  applyRoundOff = false
): { gstRate: number; gstAmount: number; rawGrandTotal: number; roundOff: number; grandTotal: number } {
  const safeRate = Number.isFinite(gstRate) && gstRate >= 0 ? gstRate : 18;
  const taxablePaise = toPaise(taxableSubtotal);
  const gstPaise = Math.round((taxablePaise * safeRate) / 100);
  const rawGrandPaise = taxablePaise + gstPaise;
  const grandTotal = applyRoundOff ? Math.round(fromPaise(rawGrandPaise)) : fromPaise(rawGrandPaise);
  const grandPaise = toPaise(grandTotal);
  const roundOff = applyRoundOff ? fromPaise(grandPaise - rawGrandPaise) : 0;
  return {
    gstRate: safeRate,
    gstAmount: fromPaise(gstPaise),
    rawGrandTotal: fromPaise(rawGrandPaise),
    roundOff,
    grandTotal,
  };
}

/**
 * Formats a signed round-off adjustment (e.g. "+₹0.27" or "-₹0.35").
 */
export function formatRoundOff(roundOff: number): string {
  const clean = roundCurrency(roundOff);
  if (clean === 0) return '₹0.00';
  return clean > 0 ? `+₹${clean.toFixed(2)}` : `-₹${Math.abs(clean).toFixed(2)}`;
}

/**
 * Calculate pricing for an item
 */
export function calculateItemCost(
  areaPerUnitSqFt: number,
  quantity: number,
  ratePerSqFt: number,
  hardwareCostPerUnit: number,
  accessories: {
    mosquitoMesh: boolean;
    siteFitting: boolean;
    steelReinforcement: boolean;
    georgianBars: boolean;
  },
  customFittingCostPerSqFt?: number,
  pricingMode: PricingMode = 'auto',
  fixedUnitPrice?: number,
  gstRate = 18
): {
  materialBase: number;
  hardwareTotal: number;
  fittingTotal: number;
  meshTotal: number;
  subtotal: number;
  gstAmount: number;
  totalWithGst: number;
} {
  if (pricingMode === 'fixed_unit' && fixedUnitPrice !== undefined && !isNaN(fixedUnitPrice)) {
    const unitPrice = Math.max(0, fixedUnitPrice);
    const subtotal = Math.round(unitPrice * quantity * 100) / 100;
    const { gstAmount, totalWithGst } = (() => {
      const res = computeGstTotals(subtotal, gstRate);
      return { gstAmount: res.gstAmount, totalWithGst: res.grandTotal };
    })();
    return {
      materialBase: subtotal,
      hardwareTotal: 0,
      fittingTotal: 0,
      meshTotal: 0,
      subtotal,
      gstAmount,
      totalWithGst,
    };
  }

  const totalArea = areaPerUnitSqFt * quantity;

  // Base profile + glass rate per sq.ft
  let effectiveRate = Math.max(0, ratePerSqFt);
  if (accessories.steelReinforcement) {
    effectiveRate += 15; // Extra heavy GI reinforcement
  }
  if (accessories.georgianBars) {
    effectiveRate += 35; // Internal aesthetic bars
  }

  const materialBase = totalArea * effectiveRate;
  const hardwareTotal = quantity * hardwareCostPerUnit;
  const fittingRate = customFittingCostPerSqFt !== undefined ? customFittingCostPerSqFt : 40;
  const fittingTotal = accessories.siteFitting ? totalArea * fittingRate : 0;
  const meshTotal = accessories.mosquitoMesh ? totalArea * 35 : 0;

  const subtotal = Math.round((materialBase + hardwareTotal + fittingTotal + meshTotal) * 100) / 100;
  const { gstAmount, grandTotal: totalWithGst } = computeGstTotals(subtotal, gstRate);

  return {
    materialBase,
    hardwareTotal,
    fittingTotal,
    meshTotal,
    subtotal,
    gstAmount,
    totalWithGst,
  };
}

/**
 * Indian Rupee Formatter
 */
export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  }).format(amount);
}

/**
 * Generate Workshop Fabrication Cut-List for an item
 */
export function generateWorkshopCutList(item: QuotationItem): WorkshopCutItem[] {
  const wMm = Math.round(item.widthInInches * 25.4 * 10) / 10;
  const hMm = Math.round(item.heightInInches * 25.4 * 10) / 10;
  const weldAllowance = 6; // 3mm per side
  const outerFrameWidthCut = wMm + weldAllowance;
  const outerFrameHeightCut = hMm + weldAllowance;

  const cuts: WorkshopCutItem[] = [];

  // Outer frame cuts
  cuts.push({
    itemTag: item.locationTag || item.name,
    profileName: `${item.profileBrand} Outer Frame`,
    cutPiece: 'Outer Frame Top / Bottom',
    quantity: 2 * item.quantity,
    cutLengthMm: outerFrameWidthCut,
    cutLengthInches: Math.round((outerFrameWidthCut / 25.4) * 10) / 10,
    cutAngle: '45° / 45° Miter',
    reinforcementLengthMm: outerFrameWidthCut - 80,
    glassSize: 'N/A (Outer Frame)',
  });

  cuts.push({
    itemTag: item.locationTag || item.name,
    profileName: `${item.profileBrand} Outer Frame`,
    cutPiece: 'Outer Frame Left / Right Jamb',
    quantity: 2 * item.quantity,
    cutLengthMm: outerFrameHeightCut,
    cutLengthInches: Math.round((outerFrameHeightCut / 25.4) * 10) / 10,
    cutAngle: '45° / 45° Miter',
    reinforcementLengthMm: outerFrameHeightCut - 80,
    glassSize: 'N/A (Outer Frame)',
  });

  // Sash cuts based on typology
  const sashes = item.panelCount || 2;
  const sashWidthMm = Math.round(wMm / sashes + 20); // 20mm overlap for sliding
  const sashHeightMm = hMm - 65; // Frame rebate deduction

  cuts.push({
    itemTag: item.locationTag || item.name,
    profileName: `${item.profileBrand} Sash Profile`,
    cutPiece: `Sash Top & Bottom (${sashes} panels)`,
    quantity: sashes * 2 * item.quantity,
    cutLengthMm: sashWidthMm + weldAllowance,
    cutLengthInches: Math.round(((sashWidthMm + weldAllowance) / 25.4) * 10) / 10,
    cutAngle: '45° / 45° Miter',
    reinforcementLengthMm: sashWidthMm - 70,
    glassSize: `${sashWidthMm - 100} × ${sashHeightMm - 100} mm (${item.glassPackage})`,
  });

  cuts.push({
    itemTag: item.locationTag || item.name,
    profileName: `${item.profileBrand} Sash Profile`,
    cutPiece: `Sash Stile Verticals (${sashes} panels)`,
    quantity: sashes * 2 * item.quantity,
    cutLengthMm: sashHeightMm + weldAllowance,
    cutLengthInches: Math.round(((sashHeightMm + weldAllowance) / 25.4) * 10) / 10,
    cutAngle: '45° / 45° Miter',
    reinforcementLengthMm: sashHeightMm - 70,
    glassSize: `${sashWidthMm - 100} × ${sashHeightMm - 100} mm (${item.glassPackage})`,
  });

  return cuts;
}

/**
 * Format WhatsApp Message string
 */
export function generateWhatsAppMessage(
  shopName: string,
  quoteNumber: string,
  customerName: string,
  items: QuotationItem[],
  grandTotal: number
): string {
  const itemSummary = items
    .map(
      (item, idx) =>
        `${idx + 1}. *${item.name}* (${item.locationTag || 'General'})\n` +
        `   Size: ${item.widthInInches}" × ${item.heightInInches}" | Qty: ${item.quantity}\n` +
        `   Glass: ${item.glassPackage}\n` +
        `   Rate: ${
          item.pricingMode === 'fixed_unit'
            ? `₹${(item.fixedUnitPrice ?? Math.round(item.itemTotal / (item.quantity || 1))).toLocaleString('en-IN')}/unit (Fixed)`
            : `₹${item.ratePerSqFt}/sq.ft`
        } | Amt: ₹${item.itemTotal.toLocaleString('en-IN')}`
    )
    .join('\n\n');

  const totalArea = items.reduce((acc, i) => acc + i.totalAreaSqFt, 0).toFixed(2);
  const totalUnits = items.reduce((acc, i) => acc + i.quantity, 0);

  const text =
    `*ESTIMATE / QUOTATION - ${shopName}*\n` +
    `Quote Ref: *${quoteNumber}*\n` +
    `Customer: ${customerName}\n` +
    `--------------------------------------\n` +
    `*CONFIGURED UPVC ITEMS:*\n\n` +
    `${itemSummary}\n\n` +
    `--------------------------------------\n` +
    `*Total Units:* ${totalUnits} Units (${totalArea} Sq.Ft)\n` +
    `*Grand Total (incl. 18% GST): ₹${grandTotal.toLocaleString('en-IN')}*\n` +
    `--------------------------------------\n` +
    `✓ High Gloss Class-A UPVC Profiles\n` +
    `✓ 1.2mm GI Anti-Sag Reinforcement\n` +
    `✓ EPDM Weather Sealing & Installation\n` +
    `✓ 10-Year Extrusion Warranty\n\n` +
    `Please review and reply to confirm fabrication schedule. Thank you!`;

  return encodeURIComponent(text);
}

/**
 * Format WhatsApp Message for Invoices & Payments
 */
export function generateInvoiceWhatsAppMessage(
  shopName: string,
  invoiceNumber: string,
  customerName: string,
  totalAmount: number,
  advanceReceived: number,
  balanceDue: number,
  dueDate: string,
  upiId?: string,
  gstRate = 18
): string {
  const text =
    `*TAX INVOICE - ${shopName}*\n` +
    `Invoice No: *${invoiceNumber}*\n` +
    `Billed To: ${customerName}\n` +
    `--------------------------------------\n` +
    `*Invoice Amount (incl. ${gstRate}% GST):* ₹${totalAmount.toLocaleString('en-IN')}\n` +
    `*Amount Received / Advance:* ₹${advanceReceived.toLocaleString('en-IN')}\n` +
    `*Outstanding Balance Due:* *₹${balanceDue.toLocaleString('en-IN')}*\n` +
    `*Due Date:* ${dueDate}\n` +
    `--------------------------------------\n` +
    (upiId ? `Pay online via UPI: *${upiId}*\n` : '') +
    `Thank you for your business!\n` +
    `${shopName}`;

  return encodeURIComponent(text);
}

/**
 * Returns Indian Financial Year strings (e.g. { fullFY: "2025-26", shortFY: "25-26" })
 * In India, FY runs from April 1 to March 31.
 */
export function getFinancialYearString(refDate: Date | string = new Date()): { fullFY: string; shortFY: string } {
  const d = typeof refDate === 'string' ? new Date(refDate) : refDate;
  const validDate = isNaN(d.getTime()) ? new Date() : d;
  const month = validDate.getMonth(); // 0 = Jan, 3 = Apr
  const year = validDate.getFullYear();
  const startYear = month >= 3 ? year : year - 1;
  const endYear = startYear + 1;
  const shortStart = String(startYear).slice(-2);
  const shortEnd = String(endYear).slice(-2);
  return {
    fullFY: `${startYear}-${shortEnd}`,
    shortFY: `${shortStart}-${shortEnd}`,
  };
}

/**
 * Normalizes a custom template. If user typed a literal like "JS-26-27-100" without {SEQ},
 * it automatically detects the trailing numbers and turns it into "JS-26-27-{SEQ:3}".
 */
export function normalizeCustomTemplate(template: string): { normalizedTemplate: string; detectedStartSeq?: number } {
  if (!template || !template.trim()) {
    return { normalizedTemplate: '{PREFIX}-{FY}-{SEQ}' };
  }
  const trimmed = template.trim();
  // Already has {SEQ} or {SEQ:4}
  if (/{SEQ/i.test(trimmed)) {
    return { normalizedTemplate: trimmed };
  }
  // Check if it ends with digits, e.g. "JS-26-27-100"
  const trailingNum = trimmed.match(/^(.*?)(\d+)$/);
  if (trailingNum) {
    const base = trailingNum[1];
    const digits = trailingNum[2];
    const detected = parseInt(digits, 10);
    return {
      normalizedTemplate: `${base}{SEQ:${digits.length}}`,
      detectedStartSeq: detected,
    };
  }
  // If ends with a separator like "-" or "/"
  return {
    normalizedTemplate: `${trimmed.replace(/[-_/]+$/, '')}-{SEQ}`,
  };
}

/**
 * Formats a quotation or invoice sequence number according to the selected format template.
 */
export function formatQuotationNumber(
  seq: number,
  format: QuotationNumberFormat = 'calendar-year',
  prefix = 'QUO',
  customTemplate?: string,
  refDate: Date | string = new Date(),
  minSeqPad = 0
): string {
  const d = typeof refDate === 'string' ? new Date(refDate) : refDate;
  const validDate = isNaN(d.getTime()) ? new Date() : d;
  const currentYear = validDate.getFullYear();
  const { fullFY, shortFY } = getFinancialYearString(validDate);
  const seqStr = String(seq);
  const paddedSeq = minSeqPad > 0 ? seqStr.padStart(minSeqPad, '0') : seqStr;

  switch (format) {
    case 'short-fy':
      return `${prefix}-${shortFY}-${paddedSeq}`; // e.g. QUO-25-26-1049
    case 'full-fy':
      return `${prefix}-${fullFY}-${paddedSeq}`; // e.g. QUO-2025-26-1049
    case 'custom': {
      const { normalizedTemplate } = normalizeCustomTemplate(customTemplate || '');
      return normalizedTemplate
        .replace(/{PREFIX}/gi, prefix)
        .replace(/{YYYY}/gi, String(currentYear))
        .replace(/{YY}/gi, String(currentYear).slice(-2))
        .replace(/{FY}/gi, fullFY)
        .replace(/{FY_FULL}/gi, fullFY)
        .replace(/{FY_SHORT}/gi, shortFY)
        .replace(/{SEQ:(\d+)}/gi, (_, pad) => seqStr.padStart(parseInt(pad, 10), '0'))
        .replace(/{SEQ}/gi, paddedSeq);
    }
    case 'calendar-year':
    default:
      return `${prefix}-${currentYear}-${paddedSeq}`; // e.g. QUO-2026-1049
  }
}

/**
 * Generates the next sequential quotation reference number.
 * Finds the highest sequence number in the list for the current series/prefix and increments by 1.
 * Supports calendar year, short FY, full FY, or custom user patterns.
 */
export function getNextQuotationNumber(
  quotations: Quotation[],
  settings?: QuotationSettings,
  refDate: Date | string = new Date()
): string {
  const format = settings?.numberFormat || 'calendar-year';
  const customTemplate = settings?.customTemplate || '';
  const { normalizedTemplate, detectedStartSeq } = normalizeCustomTemplate(customTemplate);

  // Determine series prefix to isolate number series
  let prefix = (settings?.prefix || 'QUO').trim();
  if (format === 'custom' && customTemplate) {
    const match = customTemplate.match(/^[A-Za-z0-9]+/);
    if (match) {
      prefix = match[0];
    }
  }

  // Determine starting base number
  let baseSeq = 1048;
  if (settings?.startingSequence !== undefined && settings.startingSequence !== null) {
    baseSeq = settings.startingSequence - 1;
  } else if (detectedStartSeq !== undefined) {
    baseSeq = detectedStartSeq - 1;
  }

  // Filter quotations belonging to this series/prefix
  const seriesQuotes = quotations.filter((q) => {
    if (!q || !q.quoteNumber) return false;
    const qNum = q.quoteNumber.trim().toUpperCase();
    if (prefix && qNum.startsWith(prefix.toUpperCase())) {
      return true;
    }
    // If format is custom and user didn't specify distinct prefix
    if (format === 'custom' && customTemplate) {
      const samplePrefix = customTemplate.split(/[-_/]/)[0]?.toUpperCase();
      if (samplePrefix && qNum.startsWith(samplePrefix)) return true;
    }
    return false;
  });

  // Extract trailing digits from matching series quotes
  const seqs = seriesQuotes
    .map((q) => {
      const match = q.quoteNumber.match(/(\d+)$/);
      return match ? parseInt(match[1], 10) : 0;
    })
    .filter((n) => n > 0);

  if (seqs.length > 0) {
    // If quotes are default mock QUO quotes, ignore outliers > 1500 from old bug
    const normalSeqs = prefix.toUpperCase() === 'QUO' && seqs.length < 100
      ? seqs.filter((n) => n < 1500)
      : seqs;
    const maxSeq = Math.max(...normalSeqs);
    return formatQuotationNumber(maxSeq + 1, format, prefix, customTemplate, refDate);
  }

  // If no quotes exist yet in this series, start at baseSeq + 1 (the user's starting number)
  const firstSeq = baseSeq + 1;
  return formatQuotationNumber(firstSeq, format, prefix, customTemplate, refDate);
}

/**
 * Generates the next sequential invoice reference number.
 * Honors InvoiceSettings (prefix, startingSequence, numberFormat, customTemplate)
 * and scopes sequence matching to the active year/FY series so previous-year invoices
 * (e.g. demo 2025 bills) do not override the current period's Next Sequence #.
 */
export function getNextInvoiceNumber(
  invoices: Invoice[],
  settingsOrBase?: InvoiceSettings | number,
  refDate: Date | string = new Date()
): string {
  const settings = typeof settingsOrBase === 'object' ? settingsOrBase : undefined;
  const format: QuotationNumberFormat = settings?.numberFormat || 'calendar-year';
  const customTemplate = settings?.customTemplate || '';
  const { detectedStartSeq } = normalizeCustomTemplate(customTemplate);

  let prefix = (settings?.prefix || 'INV').trim() || 'INV';
  if (format === 'custom' && customTemplate) {
    const match = customTemplate.match(/^[A-Za-z0-9]+/);
    if (match) {
      prefix = match[0];
    }
  }

  let startSeq = 1;
  if (typeof settingsOrBase === 'number') {
    startSeq = settingsOrBase + 1;
  } else if (settings?.startingSequence !== undefined && settings?.startingSequence !== null) {
    startSeq = Math.max(1, settings.startingSequence);
  } else if (detectedStartSeq !== undefined) {
    startSeq = Math.max(1, detectedStartSeq);
  }

  // Derive active period prefix (everything before the sequence digits) so 2025 invoices
  // do not override a fresh 2026/FY sequence starting at 1.
  const sentinelSample = formatQuotationNumber(0, format, prefix, customTemplate, refDate, 3);
  const seriesPrefix = sentinelSample.replace(/0+$/, '').toUpperCase();

  const seqs = invoices
    .map((inv) => {
      const num = inv?.invoiceNumber?.trim();
      if (!num || !num.toUpperCase().startsWith(seriesPrefix)) return 0;
      const suffix = num.slice(seriesPrefix.length);
      const match = suffix.match(/^(\d+)/);
      return match ? parseInt(match[1], 10) : 0;
    })
    .filter((n) => n > 0);

  const normalSeqs = seqs.length < 100 ? seqs.filter((n) => n < 500) : seqs;
  const maxSeq = normalSeqs.length > 0 ? Math.max(...normalSeqs) : 0;
  const nextSeq = Math.max(startSeq, maxSeq + 1);

  return formatQuotationNumber(nextSeq, format, prefix, customTemplate, refDate, 3);
}

/**
 * Converts any date representation (display format or ISO) into YYYY-MM-DD
 * for use with standard HTML5 <input type="date">.
 */
export function dateStringToIso(dateStr: string): string {
  if (!dateStr) {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
    return dateStr.trim();
  }
  const d = new Date(dateStr);
  if (!isNaN(d.getTime())) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * Converts a YYYY-MM-DD ISO date string to Indian business display format "17 Oct 2025".
 */
export function isoToDisplayDate(isoStr: string): string {
  if (!isoStr) return '';
  const parts = isoStr.split('-');
  if (parts.length === 3) {
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const d = parseInt(parts[2], 10);
    const date = new Date(y, m, d);
    if (!isNaN(date.getTime())) {
      return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    }
  }
  const date = new Date(isoStr);
  if (!isNaN(date.getTime())) {
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  return isoStr;
}

/**
 * Calculates a valid-until date given a start date and validity duration in days.
 */
export function calculateValidUntilDate(startDateStr: string, days = 30): string {
  const iso = dateStringToIso(startDateStr);
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * Validates an invoice / note serial number against CBIC CGST Rule 46 (<= 16 chars, [A-Za-z0-9-/]).
 */
export function validateRule46InvoiceNumber(invoiceNo: string): { valid: boolean; warning?: string } {
  const trimmed = (invoiceNo || '').trim();
  if (!trimmed) {
    return { valid: false, warning: 'Invoice number cannot be blank.' };
  }
  if (trimmed.length > 16) {
    return {
      valid: false,
      warning: `Invoice number "${trimmed}" is ${trimmed.length} characters. CGST Rule 46 limits serial numbers to 16 characters.`,
    };
  }
  if (!/^[A-Za-z0-9/-]+$/.test(trimmed)) {
    return {
      valid: false,
      warning: 'CGST Rule 46 allows only letters, numbers, hyphen (-), and slash (/) in invoice serial numbers.',
    };
  }
  return { valid: true };
}

/**
 * Computes discounted taxable value and GST for a single line item or charge.
 */
export function computeLineTaxDetails(params: {
  baseGrossAmount: number;
  gstRate?: number;
  cessRate?: number;
  taxCategory?: TaxCategory;
  taxPricingMode?: TaxPricingMode;
  discountType?: DiscountType;
  discountValue?: number;
  taxpayerScheme?: TaxpayerScheme;
}): {
  grossAmount: number;
  discountAmount: number;
  taxableBeforeBillDiscount: number;
  effectiveGstRate: number;
  effectiveCessRate: number;
  taxCategory: TaxCategory;
} {
  const grossPaise = toPaise(Math.max(0, Number(params.baseGrossAmount) || 0));
  const scheme: TaxpayerScheme = params.taxpayerScheme || 'regular';
  const cat: TaxCategory =
    scheme === 'unregistered'
      ? 'non_gst'
      : scheme === 'composition'
      ? 'exempt'
      : params.taxCategory || 'taxable';

  const rawRate = Number.isFinite(Number(params.gstRate)) ? Math.max(0, Number(params.gstRate)) : 18;
  const rawCess = Number.isFinite(Number(params.cessRate)) ? Math.max(0, Number(params.cessRate)) : 0;
  const effectiveGstRate = cat === 'taxable' && scheme === 'regular' ? rawRate : 0;
  const effectiveCessRate = cat === 'taxable' && scheme === 'regular' ? rawCess : 0;

  const dVal = Math.max(0, Number(params.discountValue) || 0);
  const dType: DiscountType = params.discountType || 'percent';
  const discountPaise =
    dVal > 0
      ? dType === 'percent'
        ? Math.min(grossPaise, Math.round((grossPaise * Math.min(100, dVal)) / 100))
        : Math.min(grossPaise, toPaise(dVal))
      : 0;
  const netAfterDiscountPaise = Math.max(0, grossPaise - discountPaise);

  const pricingMode: TaxPricingMode = params.taxPricingMode || 'exclusive';
  const totalCombinedTaxRate = effectiveGstRate + effectiveCessRate;
  const taxablePaise =
    pricingMode === 'inclusive' && totalCombinedTaxRate > 0
      ? Math.round((netAfterDiscountPaise * 100) / (100 + totalCombinedTaxRate))
      : netAfterDiscountPaise;

  return {
    grossAmount: fromPaise(grossPaise),
    discountAmount: fromPaise(discountPaise),
    taxableBeforeBillDiscount: fromPaise(taxablePaise),
    effectiveGstRate,
    effectiveCessRate,
    taxCategory: cat,
  };
}

/**
 * Resolves intra-state vs inter-state GST treatment and returns a plain-English explanation.
 */
export function explainSupplyTaxTreatment(params: {
  sellerGstin?: string;
  sellerState?: string;
  customerGstin?: string;
  shipToGstin?: string;
  customerState?: string;
  placeOfSupply?: string;
  customerType?: CustomerType;
  taxpayerScheme?: TaxpayerScheme;
  isSezWithoutTax?: boolean;
}): {
  isIntraState: boolean;
  supplyType: 'intra' | 'inter' | 'non_gst';
  supplyReason: string;
} {
  const scheme = params.taxpayerScheme || 'regular';
  if (scheme === 'composition') {
    return {
      isIntraState: true,
      supplyType: 'non_gst',
      supplyReason: 'Bill of Supply (Composition Scheme) — GST is not charged separately.',
    };
  }
  if (scheme === 'unregistered') {
    return {
      isIntraState: true,
      supplyType: 'non_gst',
      supplyReason: 'Unregistered Supplier — Non-GST commercial bill.',
    };
  }
  if (params.customerType === 'sez' || params.customerType === 'export') {
    return {
      isIntraState: false,
      supplyType: 'inter',
      supplyReason: params.isSezWithoutTax
        ? params.customerType === 'sez'
          ? 'SEZ supply under LUT / Bond — 0% IGST without payment of tax.'
          : 'Export supply under LUT / Bond — 0% IGST without payment of tax.'
        : params.customerType === 'sez'
        ? 'IGST applies because supply to an SEZ unit/developer is treated as inter-state.'
        : 'IGST applies for export supply.',
    };
  }

  const sellerCodeMatch = (params.sellerGstin || '').trim().match(/^(\d{2})/);
  const sellerCode = sellerCodeMatch ? sellerCodeMatch[1] : '';
  const effectiveBuyerGst = (params.shipToGstin || params.customerGstin || '').trim();
  const buyerCodeMatch = effectiveBuyerGst.match(/^(\d{2})/);
  const buyerCode = buyerCodeMatch ? buyerCodeMatch[1] : '';

  const posText = (params.placeOfSupply || '').trim();
  const posCodeMatch = posText.match(/\((\d{2})\)\s*$/) || posText.match(/^(\d{2})\b/);
  const posCode = posCodeMatch ? posCodeMatch[1] : '';

  const targetCode = posCode || buyerCode;
  if (sellerCode && targetCode) {
    const intra = sellerCode === targetCode;
    return {
      isIntraState: intra,
      supplyType: intra ? 'intra' : 'inter',
      supplyReason: intra
        ? `CGST + SGST selected: Supplier state (${sellerCode}) matches Place of Supply (${posText || targetCode}).`
        : `IGST selected: Supplier state (${sellerCode}) differs from Place of Supply (${posText || targetCode}).`,
    };
  }

  const norm = (v?: string) =>
    (v || '')
      .replace(/\(\d{2}\)/g, '')
      .trim()
      .toLowerCase();
  const sState = norm(params.sellerState);
  const bState = norm(params.placeOfSupply) || norm(params.customerState);

  if (sState && bState) {
    const intra = sState === bState;
    return {
      isIntraState: intra,
      supplyType: intra ? 'intra' : 'inter',
      supplyReason: intra
        ? `CGST + SGST selected: Supplier and Place of Supply are both in ${params.placeOfSupply || params.customerState}.`
        : `IGST selected: Inter-state supply from ${params.sellerState} to ${params.placeOfSupply || params.customerState}.`,
    };
  }

  return {
    isIntraState: true,
    supplyType: 'intra',
    supplyReason: 'CGST + SGST selected (default intra-state until differing state is selected).',
  };
}

/**
 * Computes full multi-rate GST summary with item discounts + proportionate bill-level discount allocation.
 */
export function computeMultiRateInvoiceSummary(params: {
  items: Array<{
    itemTotal: number;
    gstRate?: number;
    cessRate?: number;
    taxCategory?: TaxCategory;
    taxPricingMode?: TaxPricingMode;
    discountType?: DiscountType;
    discountValue?: number;
  }>;
  extraCharges?: ExtraCharge[];
  billDiscountType?: DiscountType;
  billDiscountValue?: number;
  taxpayerScheme?: TaxpayerScheme;
  defaultGstRate?: number;
  isIntraState: boolean;
  isSezWithoutTax?: boolean;
  supplyReason?: string;
  applyRoundOff?: boolean;
  manualRoundOff?: number;
  profile?: Partial<BusinessProfile>;
  placeOfSupply?: string;
}): InvoiceTaxSnapshot {
  const scheme: TaxpayerScheme = params.taxpayerScheme || params.profile?.taxpayerScheme || 'regular';
  const defaultRate = params.defaultGstRate ?? 18;
  const zeroRatedUnderLut = Boolean(params.isSezWithoutTax) && scheme === 'regular';

  const lineEntries = [
    ...(params.items || []).map((it) =>
      computeLineTaxDetails({
        baseGrossAmount: it.itemTotal,
        gstRate: zeroRatedUnderLut ? 0 : it.gstRate !== undefined ? it.gstRate : defaultRate,
        cessRate: zeroRatedUnderLut ? 0 : it.cessRate ?? 0,
        taxCategory: zeroRatedUnderLut ? 'taxable' : it.taxCategory,
        taxPricingMode: zeroRatedUnderLut ? 'exclusive' : it.taxPricingMode,
        discountType: it.discountType,
        discountValue: it.discountValue,
        taxpayerScheme: scheme,
      })
    ),
    ...(params.extraCharges || []).map((ch) =>
      computeLineTaxDetails({
        baseGrossAmount: ch.amount,
        gstRate: zeroRatedUnderLut ? 0 : ch.gstRate !== undefined ? ch.gstRate : defaultRate,
        cessRate: zeroRatedUnderLut ? 0 : ch.cessRate ?? 0,
        taxCategory: zeroRatedUnderLut ? 'taxable' : ch.taxCategory,
        taxPricingMode: 'exclusive',
        taxpayerScheme: scheme,
      })
    ),
  ];

  const grossSubtotalPaise = lineEntries.reduce((s, l) => s + toPaise(l.grossAmount), 0);
  const itemDiscountPaise = lineEntries.reduce((s, l) => s + toPaise(l.discountAmount), 0);
  const preBillWeightsPaise = lineEntries.map((l) => toPaise(l.taxableBeforeBillDiscount));
  const preBillTaxablePaise = preBillWeightsPaise.reduce((s, w) => s + w, 0);

  const bVal = Math.max(0, Number(params.billDiscountValue) || 0);
  const bType: DiscountType = params.billDiscountType || 'percent';
  const billDiscountPaise =
    bVal > 0 && preBillTaxablePaise > 0
      ? bType === 'percent'
        ? Math.min(preBillTaxablePaise, Math.round((preBillTaxablePaise * Math.min(100, bVal)) / 100))
        : Math.min(preBillTaxablePaise, toPaise(bVal))
      : 0;

  const allocatedLineDiscounts = allocatePaiseProportionally(billDiscountPaise, preBillWeightsPaise);

  // Group into rate + cess + taxCategory buckets after exact paise apportionment
  const bucketMap = new Map<
    string,
    { gstRate: number; cessRate: number; taxCategory: TaxCategory; taxablePaise: number }
  >();
  lineEntries.forEach((l, idx) => {
    const key = `${l.taxCategory}__${l.effectiveGstRate}__${l.effectiveCessRate}`;
    const existing = bucketMap.get(key) || {
      gstRate: l.effectiveGstRate,
      cessRate: l.effectiveCessRate,
      taxCategory: l.taxCategory,
      taxablePaise: 0,
    };
    const netTaxableLinePaise = Math.max(0, preBillWeightsPaise[idx] - (allocatedLineDiscounts[idx] || 0));
    existing.taxablePaise += netTaxableLinePaise;
    bucketMap.set(key, existing);
  });

  const rateBreakup: InvoiceRateBreakupRow[] = Array.from(bucketMap.values())
    .sort((a, b) => a.gstRate - b.gstRate || a.cessRate - b.cessRate)
    .map((b) => {
      const taxablePaise = b.taxablePaise;
      const totalGstPaise =
        scheme === 'regular' && b.taxCategory === 'taxable' && b.gstRate > 0
          ? Math.round((taxablePaise * b.gstRate) / 100)
          : 0;
      const cessPaise =
        scheme === 'regular' && b.taxCategory === 'taxable' && b.cessRate > 0
          ? Math.round((taxablePaise * b.cessRate) / 100)
          : 0;
      const halfPaise = params.isIntraState ? Math.round(totalGstPaise / 2) : 0;
      const sgstPaise = params.isIntraState ? totalGstPaise - halfPaise : 0;
      const igstPaise = params.isIntraState ? 0 : totalGstPaise;
      return {
        gstRate: b.gstRate,
        ...(b.cessRate > 0 ? { cessRate: b.cessRate } : {}),
        taxCategory: b.taxCategory,
        taxableValue: fromPaise(taxablePaise),
        cgstAmount: fromPaise(halfPaise),
        sgstAmount: fromPaise(sgstPaise),
        igstAmount: fromPaise(igstPaise),
        ...(cessPaise > 0 ? { cessAmount: fromPaise(cessPaise) } : {}),
        totalTax: fromPaise(totalGstPaise + cessPaise),
      };
    });

  const taxableSubtotalPaise = rateBreakup.reduce((s, r) => s + toPaise(r.taxableValue), 0);
  const cgstTotalPaise = rateBreakup.reduce((s, r) => s + toPaise(r.cgstAmount), 0);
  const sgstTotalPaise = rateBreakup.reduce((s, r) => s + toPaise(r.sgstAmount), 0);
  const igstTotalPaise = rateBreakup.reduce((s, r) => s + toPaise(r.igstAmount), 0);
  const cessTotalPaise = rateBreakup.reduce((s, r) => s + toPaise(r.cessAmount || 0), 0);
  const totalGstPaise = cgstTotalPaise + sgstTotalPaise + igstTotalPaise + cessTotalPaise;
  const rawGrandPaise = taxableSubtotalPaise + totalGstPaise;

  const roundOffPaise =
    params.manualRoundOff !== undefined
      ? toPaise(params.manualRoundOff)
      : params.applyRoundOff
      ? toPaise(Math.round(fromPaise(rawGrandPaise))) - rawGrandPaise
      : 0;
  const grandTotalPaise = rawGrandPaise + roundOffPaise;

  const hasTaxableLines = rateBreakup.some((r) => r.taxCategory === 'taxable' && r.gstRate > 0);
  const documentType: InvoiceDocumentType =
    scheme === 'unregistered'
      ? 'commercial_bill'
      : scheme === 'composition' || (!hasTaxableLines && !zeroRatedUnderLut)
      ? 'bill_of_supply'
      : 'tax_invoice';

  return {
    taxpayerScheme: scheme,
    documentType,
    sellerName: params.profile?.shopName || '',
    sellerGstin: (params.profile?.gstin || '').trim().toUpperCase(),
    sellerAddress: params.profile?.address,
    sellerState: params.profile?.state,
    sellerPinCode: params.profile?.pinCode,
    placeOfSupply: params.placeOfSupply || params.profile?.state || '',
    supplyType: scheme === 'regular' ? (params.isIntraState ? 'intra' : 'inter') : 'non_gst',
    supplyReason: params.supplyReason || '',
    grossSubtotal: fromPaise(grossSubtotalPaise),
    itemDiscountTotal: fromPaise(itemDiscountPaise),
    billDiscountAmount: fromPaise(billDiscountPaise),
    taxableSubtotal: fromPaise(taxableSubtotalPaise),
    cgstTotal: fromPaise(cgstTotalPaise),
    sgstTotal: fromPaise(sgstTotalPaise),
    igstTotal: fromPaise(igstTotalPaise),
    ...(cessTotalPaise > 0 ? { cessTotal: fromPaise(cessTotalPaise) } : {}),
    totalGst: fromPaise(totalGstPaise),
    roundOff: fromPaise(roundOffPaise),
    grandTotal: fromPaise(grandTotalPaise),
    rateBreakup,
    frozenAt: new Date().toISOString(),
  };
}

/**
 * Computes consistent quotation subtotal, GST, round-off, and grand total
 * using the same multi-rate, discount, extraCharges, and taxpayerScheme logic
 * across Builder, SummaryBar, Dashboard, Quotations Directory, Revisions, and Cloud Save.
 */
export function computeQuotationTotals(
  quote: Pick<
    Quotation,
    | 'items'
    | 'extraCharges'
    | 'discountType'
    | 'discountValue'
    | 'autoRoundOff'
    | 'roundOff'
    | 'gstRate'
    | 'customer'
  >,
  profile?: Partial<BusinessProfile>,
  defaultGstRate = 18
): InvoiceTaxSnapshot {
  const effectiveDefaultRate = quote.gstRate !== undefined ? quote.gstRate : defaultGstRate;
  const scheme = profile?.taxpayerScheme || 'regular';
  const treatment = explainSupplyTaxTreatment({
    sellerGstin: profile?.gstin,
    sellerState: profile?.state,
    customerGstin: quote.customer?.gstin,
    shipToGstin: quote.customer?.shippingGstin,
    customerState: quote.customer?.shippingState || quote.customer?.state,
    customerType: quote.customer?.customerType,
    taxpayerScheme: scheme,
  });

  return computeMultiRateInvoiceSummary({
    items: quote.items || [],
    extraCharges: quote.extraCharges || [],
    billDiscountType: quote.discountType,
    billDiscountValue: quote.discountValue,
    taxpayerScheme: scheme,
    defaultGstRate: effectiveDefaultRate,
    isIntraState: treatment.isIntraState,
    supplyReason: treatment.supplyReason,
    applyRoundOff: quote.autoRoundOff !== undefined ? Boolean(quote.autoRoundOff) : true,
    manualRoundOff: quote.roundOff,
    profile,
  });
}

/**
 * Shared minor-unit tax calculation for Credit & Debit Notes.
 */
export function computeCreditDebitNoteSummary(params: {
  taxableAmount: number;
  gstRate: number;
  supplyType: 'intra' | 'inter' | 'non_gst';
}): {
  taxableAmount: number;
  effectiveRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalGst: number;
  totalAmount: number;
} {
  const taxablePaise = Math.max(0, toPaise(params.taxableAmount));
  const effectiveRate =
    params.supplyType === 'non_gst' ? 0 : Math.max(0, Number(params.gstRate) || 0);
  const totalGstPaise = Math.round((taxablePaise * effectiveRate) / 100);
  const cgstPaise = params.supplyType === 'intra' ? Math.round(totalGstPaise / 2) : 0;
  const sgstPaise = params.supplyType === 'intra' ? totalGstPaise - cgstPaise : 0;
  const igstPaise = params.supplyType === 'inter' ? totalGstPaise : 0;
  return {
    taxableAmount: fromPaise(taxablePaise),
    effectiveRate,
    cgst: fromPaise(cgstPaise),
    sgst: fromPaise(sgstPaise),
    igst: fromPaise(igstPaise),
    totalGst: fromPaise(totalGstPaise),
    totalAmount: fromPaise(taxablePaise + totalGstPaise),
  };
}

/**
 * Computes exact paid/balance totals and status for an invoice in paise.
 */
export function computeInvoiceBalanceTotals(params: {
  totalAmount: number;
  payments: Array<{ amount: number }>;
  currentStatus?: Invoice['status'];
}): {
  advanceReceived: number;
  balanceDue: number;
  status: Invoice['status'];
} {
  const totalPaise = Math.max(0, toPaise(params.totalAmount));
  const paidPaise = (params.payments || []).reduce((s, p) => s + Math.max(0, toPaise(p.amount)), 0);
  const balancePaise = Math.max(0, totalPaise - paidPaise);
  if (params.currentStatus === 'cancelled' || params.currentStatus === 'draft') {
    return {
      advanceReceived: fromPaise(paidPaise),
      balanceDue: params.currentStatus === 'cancelled' ? 0 : fromPaise(balancePaise),
      status: params.currentStatus,
    };
  }
  const status: Invoice['status'] =
    balancePaise <= 0 && totalPaise > 0 ? 'paid' : paidPaise > 0 ? 'partially_paid' : 'pending';
  return {
    advanceReceived: fromPaise(paidPaise),
    balanceDue: fromPaise(balancePaise),
    status,
  };
}

/**
 * Generates the next unique sequential Credit or Debit Note number.
 */
export function getNextNoteNumber(
  existingNotes: CreditDebitNote[],
  type: 'credit' | 'debit',
  prefix?: string,
  startingSeq = 1
): string {
  const effectivePrefix = (prefix || (type === 'credit' ? 'CN' : 'DN')).trim().toUpperCase() || (type === 'credit' ? 'CN' : 'DN');
  const { shortFY } = getFinancialYearString(new Date());
  const escaped = effectivePrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^${escaped}-(?:\\d{2}-\\d{2}-)?(\\d+)$`, 'i');
  let maxSeq = startingSeq - 1;
  existingNotes
    .filter((n) => n.type === type)
    .forEach((n) => {
      const m = n.noteNumber.match(regex);
      if (m && m[1]) {
        const val = parseInt(m[1], 10);
        if (!isNaN(val) && val > maxSeq) maxSeq = val;
      }
    });
  return `${effectivePrefix}-${shortFY}-${String(Math.max(1, maxSeq + 1)).padStart(3, '0')}`;
}

export const DEFAULT_EINVOICE_CONFIG: EInvoiceConfig = {
  mode: 'disabled',
  generationMode: 'manual',
  enforcement: 'flexible',
  includeB2B: true,
  includeSezExport: true,
  includeCreditDebitNotes: true,
  autoSkipB2C: true,
  showUpiQrOnB2C: false,
};

/**
 * Resolves effective SaaS E-Invoicing configuration across BusinessProfile & InvoiceSettings,
 * maintaining backward compatibility with the legacy `eInvoiceEnabled` boolean toggle.
 */
export function resolveEInvoiceConfig(
  profile?: Partial<BusinessProfile>,
  invoiceSettings?: Partial<InvoiceSettings>
): EInvoiceConfig {
  const rawCfg = invoiceSettings?.eInvoiceConfig ?? profile?.eInvoiceConfig;
  const legacyEnabled = Boolean(invoiceSettings?.eInvoiceEnabled ?? profile?.eInvoiceEnabled);
  const mode = rawCfg?.mode ?? (legacyEnabled ? 'voluntary' : 'disabled');
  return {
    ...DEFAULT_EINVOICE_CONFIG,
    ...rawCfg,
    mode,
  };
}

/**
 * Evaluates whether a specific invoice is eligible/required for IRP E-Invoicing (IRN/QR)
 * based on the tenant's GST scheme, E-Invoicing applicability mode, and buyer transaction type.
 */
export function evaluateInvoiceEInvoiceApplicability(params: {
  taxpayerScheme?: TaxpayerScheme;
  documentType?: InvoiceDocumentType;
  customerType?: CustomerType;
  customerGstin?: string;
  eInvoiceConfig: EInvoiceConfig;
  irn?: string;
}): {
  applicable: boolean;
  supplyCategory: 'b2b' | 'sez_export' | 'b2c' | 'exempt_doc';
  reason: string;
  status: EInvoiceStatus;
  enforcement: EInvoiceEnforcementPolicy;
} {
  const scheme = params.taxpayerScheme || 'regular';
  const docType = params.documentType || 'tax_invoice';
  const cfg = params.eInvoiceConfig;
  const enforcement: EInvoiceEnforcementPolicy = cfg.enforcement || 'flexible';
  const hasIrn = Boolean((params.irn || '').trim());

  if (scheme !== 'regular' || docType !== 'tax_invoice') {
    return {
      applicable: false,
      supplyCategory: 'exempt_doc',
      reason:
        docType === 'bill_of_supply'
          ? 'Bill of Supply (Composition / Exempt) — IRP E-Invoicing is not applicable.'
          : 'Commercial Non-GST Bill — IRP E-Invoicing is not applicable.',
      status: 'not_applicable',
      enforcement,
    };
  }

  if (cfg.mode === 'disabled') {
    return {
      applicable: false,
      supplyCategory: 'exempt_doc',
      reason: 'E-Invoicing (IRN) is turned off in Shop GST Settings.',
      status: 'not_applicable',
      enforcement,
    };
  }

  const cleanGst = (params.customerGstin || '').trim().toUpperCase();
  const cType = params.customerType;
  const isSezOrExport = cType === 'sez' || cType === 'export';
  const isB2B = !isSezOrExport && (cleanGst.length === 15 || cType === 'registered' || cType === 'composition');

  if (isSezOrExport) {
    if (cfg.includeSezExport === false) {
      return {
        applicable: false,
        supplyCategory: 'sez_export',
        reason: 'SEZ / Export E-Invoicing is unchecked in Shop Settings.',
        status: 'not_applicable',
        enforcement,
      };
    }
    return {
      applicable: true,
      supplyCategory: 'sez_export',
      reason:
        cfg.mode === 'mandatory'
          ? 'Mandatory E-Invoice (AATO ≥ ₹5 Cr) applies to SEZ / Export Tax Invoices.'
          : 'Voluntary E-Invoice active on GSTIN — IRN applies to SEZ / Export Tax Invoices.',
      status: hasIrn ? 'generated' : 'pending',
      enforcement,
    };
  }

  if (isB2B) {
    if (cfg.includeB2B === false) {
      return {
        applicable: false,
        supplyCategory: 'b2b',
        reason: 'B2B E-Invoicing is unchecked in Shop Settings.',
        status: 'not_applicable',
        enforcement,
      };
    }
    return {
      applicable: true,
      supplyCategory: 'b2b',
      reason:
        cfg.mode === 'mandatory'
          ? 'Mandatory E-Invoice (AATO ≥ ₹5 Cr) applies to this B2B Tax Invoice.'
          : 'Voluntary E-Invoice active on GSTIN — IRN applies to B2B Tax Invoices until disabled on IRP.',
      status: hasIrn ? 'generated' : 'pending',
      enforcement,
    };
  }

  // B2C Unregistered buyer
  if (cfg.autoSkipB2C !== false) {
    return {
      applicable: false,
      supplyCategory: 'b2c',
      reason: 'B2C retail supply (Unregistered buyer) — exempt from IRP E-Invoicing under GST rules.',
      status: 'not_applicable',
      enforcement,
    };
  }

  return {
    applicable: true,
    supplyCategory: 'b2c',
    reason: 'B2C auto-skip is disabled in Settings — IRN tracking enabled for this invoice.',
    status: hasIrn ? 'generated' : 'pending',
    enforcement,
  };
}

/**
 * Generates the next sequential Customer Receipt Voucher number (e.g. RCT-26-27-001).
 */
export function getNextReceiptNumber(
  existingReceipts: CustomerReceipt[],
  prefix = 'RCT',
  startingSeq = 1
): string {
  const effectivePrefix = (prefix || 'RCT').trim().toUpperCase() || 'RCT';
  const { shortFY } = getFinancialYearString(new Date());
  const escaped = effectivePrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^${escaped}-(?:\\d{2}-\\d{2}-)?(\\d+)$`, 'i');
  let maxSeq = startingSeq - 1;
  existingReceipts.forEach((r) => {
    const m = (r.receiptNumber || '').match(regex);
    if (m && m[1]) {
      const val = parseInt(m[1], 10);
      if (!isNaN(val) && val > maxSeq) maxSeq = val;
    }
  });
  return `${effectivePrefix}-${shortFY}-${String(Math.max(1, maxSeq + 1)).padStart(3, '0')}`;
}

/**
 * Hydrates saved RateSheetItem records with A2 Product Catalog metadata defaults.
 */
export function hydrateRateSheetCatalog(
  saved: RateSheetItem[],
  baseline: RateSheetItem[]
): RateSheetItem[] {
  const baselineByTypology = new Map(baseline.map((b) => [b.typologyId, b]));
  const merged = (saved || []).map((item) => {
    const base = baselineByTypology.get(item.typologyId);
    return {
      ...base,
      ...item,
      itemType: item.itemType || base?.itemType || 'finished_goods',
      uqc: item.uqc || base?.uqc || 'SQF',
      defaultHsnSac: item.defaultHsnSac || base?.defaultHsnSac || '39252000',
      defaultGstRate: item.defaultGstRate !== undefined ? item.defaultGstRate : base?.defaultGstRate ?? 18,
      defaultTaxCategory: item.defaultTaxCategory || base?.defaultTaxCategory || 'taxable',
      defaultPricingMode: item.defaultPricingMode || base?.defaultPricingMode || 'auto',
      sku: item.sku || base?.sku,
    };
  });
  const existingIds = new Set(merged.map((r) => r.typologyId));
  const missing = baseline.filter((b) => !existingIds.has(b.typologyId));
  return missing.length > 0 ? [...merged, ...missing] : merged;
}

/**
 * Evaluates A7 Configurable Issued-Invoice Edit Lock Policy + Period Lock Date.
 */
export function isInvoiceEditLocked(
  invoice?: Partial<Invoice> | null,
  invoiceSettings?: Partial<InvoiceSettings>,
  profile?: Partial<BusinessProfile>
): {
  locked: boolean;
  reason?: string;
  isPeriodLocked?: boolean;
} {
  if (!invoice) return { locked: false };
  const isDraft = invoice.status === 'draft' || Boolean(invoice.isDraft);
  if (invoice.status === 'cancelled') {
    return {
      locked: true,
      reason: 'Cancelled invoices are permanently read-only for GST audit compliance.',
    };
  }
  if (isDraft) return { locked: false };

  const periodLockDate = (invoiceSettings?.periodLockDate || profile?.periodLockDate || '').trim();
  if (periodLockDate && /^\d{4}-\d{2}-\d{2}$/.test(periodLockDate) && invoice.date) {
    const isoInv = dateStringToIso(invoice.date);
    if (isoInv && isoInv <= periodLockDate) {
      return {
        locked: true,
        isPeriodLocked: true,
        reason: `GST Period Lock is active through ${periodLockDate}. Issue a Credit/Debit Note instead of editing this invoice.`,
      };
    }
  }

  const policy = invoiceSettings?.invoiceEditPolicy ?? profile?.invoiceEditPolicy ?? 'flexible';
  if (policy === 'strict_lock') {
    return {
      locked: true,
      reason:
        'Strict CA Audit Lock Mode is active — issued invoice amounts, items, and buyer GSTIN cannot be modified. Record payments, update EWB Part-B, attach IRN, Cancel, or issue a Credit/Debit Note.',
    };
  }

  return { locked: false };
}

/**
 * Generates industry-specific catalog presets without modifying uPVC extrusion defaults.
 */
export function buildIndustryRatePresets(industryType?: IndustryType): RateSheetItem[] {
  if (industryType === 'aluminium') {
    return ALUMINIUM_SERIES_PRESETS.map((p) => ({
      id: `ind-${p.id}`,
      typologyId: p.id,
      name: `${p.name} [${p.seriesDepthMm}]`,
      baseRatePerSqFt: p.baseRatePerSqFt,
      category: p.category,
      itemType: 'finished_goods' as const,
      uqc: p.defaultUqc,
      defaultHsnSac: p.defaultHsn,
      defaultGstRate: p.defaultGstRate,
      defaultTaxCategory: 'taxable' as const,
      defaultPricingMode: 'auto' as const,
      isCustom: true,
    }));
  }
  if (industryType === 'wooden_doors') {
    return WOODEN_DOOR_PRESETS.map((p) => ({
      id: `ind-${p.id}`,
      typologyId: p.id,
      name: `${p.name} (${p.woodSpecies})`,
      baseRatePerSqFt: p.baseRatePerSqFt,
      category: 'doors' as const,
      itemType: 'finished_goods' as const,
      uqc: p.defaultUqc,
      defaultHsnSac: p.defaultHsn,
      defaultGstRate: p.defaultGstRate,
      defaultTaxCategory: 'taxable' as const,
      defaultPricingMode: 'auto' as const,
      isCustom: true,
    }));
  }
  if (industryType === 'interiors_services') {
    return INTERIORS_SERVICE_PRESETS.map((p) => ({
      id: `ind-${p.id}`,
      typologyId: p.id,
      name: p.name,
      baseRatePerSqFt: p.baseUnitRate,
      category: 'custom' as const,
      itemType: 'service' as const,
      uqc: p.defaultUqc,
      defaultHsnSac: p.defaultSac,
      defaultGstRate: p.defaultGstRate,
      defaultTaxCategory: 'taxable' as const,
      defaultPricingMode: p.defaultUqc === 'NOS' ? ('fixed_unit' as const) : ('auto' as const),
      isCustom: true,
    }));
  }
  if (industryType === 'architectural_gates') {
    return [
      {
        id: 'ind-ms-cnc-gate',
        typologyId: 'ms-cnc-laser-gate',
        name: 'MS Laser-Cut CNC Main Gate',
        baseRatePerSqFt: 520,
        category: 'doors',
        itemType: 'finished_goods',
        uqc: 'SQF',
        defaultHsnSac: '73089090',
        defaultGstRate: 18,
        defaultTaxCategory: 'taxable',
        defaultPricingMode: 'auto',
        isCustom: true,
      },
      {
        id: 'ind-ss304-railing',
        typologyId: 'ss304-glass-railing',
        name: 'SS-304 Toughened Glass Balcony Railing',
        baseRatePerSqFt: 780,
        category: 'custom',
        itemType: 'finished_goods',
        uqc: 'SQF',
        defaultHsnSac: '73089090',
        defaultGstRate: 18,
        defaultTaxCategory: 'taxable',
        defaultPricingMode: 'auto',
        isCustom: true,
      },
    ];
  }
  return [];
}

/**
 * Valid sash/panel counts supported for a given sliding track count:
 * - 2 Tracks: 2 to 4 sashes
 * - 3 Tracks: 3 to 6 sashes
 * - 4 Tracks: 4 to 8 sashes
 */
export function getSlidingPanelRange(trackCount: number): { min: number; max: number } {
  if (trackCount >= 4) return { min: 4, max: 8 };
  if (trackCount === 3) return { min: 3, max: 6 };
  return { min: 2, max: 4 };
}

export function clampSlidingPanelCount(trackCount: number, panelCount: number): number {
  const { min, max } = getSlidingPanelRange(trackCount);
  const numeric = Number.isFinite(panelCount) ? Math.round(panelCount) : min;
  return Math.min(max, Math.max(min, numeric));
}

export function buildDefaultSashTypes(
  panelCount: number,
  typologyId: string,
  hasMesh: boolean,
  openingDirection?: OpeningDirection
): SashPanelType[] {
  const count = Math.max(1, Math.round(panelCount || 2));
  const includesMesh = hasMesh || typologyId.includes('3track');
  return Array.from({ length: count }).map((_, idx) => {
    if (includesMesh && idx === count - 1) return 'mesh';
    const isActive =
      openingDirection === 'slide-right'
        ? idx === 0
        : idx === 1 || idx === count - 1;
    return isActive ? 'glass' : 'fixed';
  });
}

export function resolveSashTypes(
  panelCount: number,
  typologyId: string,
  hasMesh: boolean,
  openingDirection?: OpeningDirection,
  explicitSashTypes?: SashPanelType[]
): SashPanelType[] {
  const count = Math.max(1, Math.round(panelCount || 2));
  const defaults = buildDefaultSashTypes(count, typologyId, hasMesh, openingDirection);
  if (!explicitSashTypes || explicitSashTypes.length === 0) return defaults;
  return Array.from({ length: count }).map((_, idx) => {
    const chosen = explicitSashTypes[idx];
    return chosen === 'glass' || chosen === 'mesh' || chosen === 'fixed' ? chosen : defaults[idx];
  });
}

/**
 * Apply a Mosquito Mesh accessory toggle while remembering which specific sash indices previously held mesh.
 */
export function applyMosquitoMeshToggleToSashes(
  currentSashes: SashPanelType[],
  nextEnabled: boolean,
  savedMeshIndices: number[]
): { nextSashes: SashPanelType[]; savedMeshIndices: number[] } {
  const next = [...currentSashes];
  if (nextEnabled) {
    if (next.includes('mesh')) {
      const activeIndices = next.map((t, i) => (t === 'mesh' ? i : -1)).filter((i) => i >= 0);
      return { nextSashes: next, savedMeshIndices: activeIndices };
    }
    const validSaved = savedMeshIndices.filter((idx) => idx >= 0 && idx < next.length);
    if (validSaved.length > 0) {
      validSaved.forEach((idx) => {
        next[idx] = 'mesh';
      });
    } else if (next.length > 0) {
      next[next.length - 1] = 'mesh';
    }
    return { nextSashes: next, savedMeshIndices: validSaved };
  }
  const existingMesh = next.map((t, i) => (t === 'mesh' ? i : -1)).filter((i) => i >= 0);
  const nextSaved = existingMesh.length > 0 ? existingMesh : savedMeshIndices;
  return {
    nextSashes: next.map((t) => (t === 'mesh' ? 'glass' : t)),
    savedMeshIndices: nextSaved,
  };
}

export function formatSashMixLabel(sashTypes?: SashPanelType[]): string | null {
  if (!sashTypes || sashTypes.length === 0) return null;
  let glass = 0;
  let mesh = 0;
  let fixed = 0;
  for (const t of sashTypes) {
    if (t === 'mesh') mesh++;
    else if (t === 'fixed') fixed++;
    else glass++;
  }
  const parts: string[] = [];
  if (glass > 0) parts.push(`${glass} Glass`);
  if (fixed > 0) parts.push(`${fixed} Fixed`);
  if (mesh > 0) parts.push(`${mesh} Mesh`);
  return parts.join(' + ');
}

export function formatPanelSummaryLine(sashTypes?: SashPanelType[]): string {
  if (!sashTypes || sashTypes.length === 0) return '0 panels';
  let glass = 0;
  let fixed = 0;
  let mesh = 0;
  for (const t of sashTypes) {
    if (t === 'mesh') mesh++;
    else if (t === 'fixed') fixed++;
    else glass++;
  }
  const parts: string[] = [];
  if (glass > 0) parts.push(`${glass} glass`);
  if (fixed > 0) parts.push(`${fixed} fixed`);
  if (mesh > 0) parts.push(`${mesh} mesh`);
  const total = sashTypes.length;
  return `${total} ${total === 1 ? 'panel' : 'panels'}: ${parts.join(', ')}`;
}

export function buildDefaultSashDirections(
  panelCount: number,
  openingDirection?: OpeningDirection
): SashSlideDirection[] {
  const count = Math.max(1, Math.round(panelCount || 2));
  if (openingDirection === 'slide-right') {
    return Array.from({ length: count }, () => 'right');
  }
  if (openingDirection === 'slide-bi') {
    const leftCount = Math.floor(count / 2);
    const hasCenterOdd = count % 2 === 1;
    return Array.from({ length: count }, (_, idx) => {
      if (idx < leftCount) return 'left';
      if (hasCenterOdd && idx === leftCount) return 'bi';
      return 'right';
    });
  }
  return Array.from({ length: count }, () => 'left');
}

export function resolveSashDirections(
  panelCount: number,
  openingDirection?: OpeningDirection,
  explicitDirections?: SashSlideDirection[]
): SashSlideDirection[] {
  const count = Math.max(1, Math.round(panelCount || 2));
  const defaults = buildDefaultSashDirections(count, openingDirection);
  if (!explicitDirections || explicitDirections.length === 0) return defaults;
  return Array.from({ length: count }, (_, idx) => {
    const dir = explicitDirections[idx];
    return dir === 'left' || dir === 'right' || dir === 'bi' ? dir : defaults[idx];
  });
}

export function formatItemPanelConfigBadge(
  item: Pick<QuotationItem, 'typologyId' | 'trackCount' | 'panelCount' | 'sashTypes'>
): string | null {
  if (item.typologyId === 'casement-openable-win') {
    const panels = item.panelCount || 1;
    return panels >= 2 ? `${panels} Panels (Double)` : '1 Panel (Single)';
  }
  if (item.typologyId.includes('sliding') && item.typologyId !== 'combination-win') {
    const mix = formatSashMixLabel(item.sashTypes);
    const tracks = item.trackCount || 2;
    const panels = item.panelCount || tracks;
    if (mix || panels !== tracks) {
      return `${tracks}T • ${panels}S${mix ? ` (${mix})` : ''}`;
    }
  }
  return null;
}
