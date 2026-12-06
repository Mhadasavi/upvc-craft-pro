import {
  DimensionDisplayMode,
  MeasurementUnit,
  PricingMode,
  QuotationItem,
  WorkshopCutItem,
  Quotation,
  Invoice,
  InvoiceSettings,
  QuotationNumberFormat,
  QuotationSettings,
} from '../types';

/**
 * Convert any supported dimension unit to inches
 */
export function toInches(value: number, unit: MeasurementUnit): number {
  if (isNaN(value) || value <= 0) return 0;
  switch (unit) {
    case 'in':
      return value;
    case 'mm':
      return Math.round((value / 25.4) * 100) / 100;
    case 'ft':
      return Math.round(value * 12 * 100) / 100;
  }
}

/**
 * Convert inches to target unit
 */
export function fromInches(inches: number, targetUnit: MeasurementUnit): number {
  if (isNaN(inches) || inches <= 0) return 0;
  switch (targetUnit) {
    case 'in':
      return Math.round(inches * 10) / 10;
    case 'mm':
      return Math.round(inches * 25.4);
    case 'ft':
      return Math.round((inches / 12) * 100) / 100;
  }
}

/**
 * Format dimension display with mm equivalent
 */
export function formatDimension(widthInches: number, heightInches: number): {
  imperial: string;
  metric: string;
} {
  const wMm = Math.round(widthInches * 25.4);
  const hMm = Math.round(heightInches * 25.4);
  return {
    imperial: `${widthInches}" W × ${heightInches}" H`,
    metric: `${wMm} × ${hMm} mm`,
  };
}

/**
 * Format item dimensions according to selected print dimension display mode
 */
export function getItemDimensionDisplays(
  item: Pick<QuotationItem, 'unit' | 'rawWidth' | 'rawHeight' | 'widthInInches' | 'heightInInches'>,
  mode: DimensionDisplayMode = 'in-mm'
): { primary: string; secondary?: string; parts: string[] } {
  const wIn = item.unit === 'in' ? item.rawWidth : Math.round(item.widthInInches * 100) / 100;
  const hIn = item.unit === 'in' ? item.rawHeight : Math.round(item.heightInInches * 100) / 100;
  const wMm = item.unit === 'mm' ? Math.round(item.rawWidth) : Math.round(item.widthInInches * 25.4);
  const hMm = item.unit === 'mm' ? Math.round(item.rawHeight) : Math.round(item.heightInInches * 25.4);
  const wFt = item.unit === 'ft' ? item.rawWidth : Math.round((item.widthInInches / 12) * 100) / 100;
  const hFt = item.unit === 'ft' ? item.rawHeight : Math.round((item.heightInInches / 12) * 100) / 100;

  const inStr = `${wIn}" × ${hIn}"`;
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
 * Rounds any INR currency value cleanly to 2 decimal places (paise precision) to avoid IEEE-754 drift.
 */
export function roundCurrency(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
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
  const gstAmount = roundCurrency(taxableSubtotal * (safeRate / 100));
  const rawGrandTotal = roundCurrency(taxableSubtotal + gstAmount);
  const grandTotal = applyRoundOff ? Math.round(rawGrandTotal) : rawGrandTotal;
  const roundOff = applyRoundOff ? roundCurrency(grandTotal - rawGrandTotal) : 0;
  return { gstRate: safeRate, gstAmount, rawGrandTotal, roundOff, grandTotal };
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
  const wMm = Math.round(item.widthInInches * 25.4);
  const hMm = Math.round(item.heightInInches * 25.4);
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

  const totalArea = items.reduce((acc, i) => acc + i.totalAreaSqFt, 0).toFixed(1);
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
