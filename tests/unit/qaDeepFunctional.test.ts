import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMultiRateInvoiceSummary,
  fromInches,
  toInches,
  buildIndustryRatePresets,
} from '../../src/utils/calculations.ts';
import { generateElevationSvgString } from '../../src/utils/elevationSvg.ts';
import {
  optimizeGlassSheets,
  optimizeBarCutting,
} from '../../src/utils/workshopUtils.ts';
import {
  isValidEWayBillNumber,
  verifyGstinChecksum,
} from '../../src/utils/gstLookup.ts';
import {
  buildGstr1SalesRows,
  buildHsnSummaryRows,
  parseBankStatementCsv,
} from '../../src/utils/caReports.ts';
import {
  generateInvoicePrintHtml,
  generateQuotationPrintHtml,
} from '../../src/utils/printDocument.ts';
import {
  clearSyncMutation,
  describeSyncStatus,
  enqueueSyncMutation,
  loadPendingSyncQueue,
} from '../../src/utils/syncQueue.ts';
import {
  exportDatabaseBackup,
  getStoredWorkspaceMode,
  restoreDatabaseBackup,
  setStoredWorkspaceMode,
  STORAGE_KEYS,
} from '../../src/utils/storage.ts';
import type { BusinessProfile, Customer, Invoice, QuotationItem } from '../../src/types/index.ts';

const PROFILE: BusinessProfile = {
  shopName: 'QA Fenestration Works',
  tagline: '',
  ownerName: 'QA Owner',
  role: 'Owner',
  mobile: '9876543210',
  email: 'qa@fenestration.in',
  address: 'MIDC Plot 1',
  city: 'Pune',
  state: 'Maharashtra',
  pinCode: '411014',
  gstin: '27AAPFU0939F1ZV',
  bankName: 'HDFC',
  accountNo: '1234567890',
  ifscCode: 'HDFC0001234',
  upiId: 'qa@hdfc',
  rateTier: 'Std',
  taxpayerScheme: 'regular',
  termsAndConditions: [],
};

const CUST_INTRA: Customer = {
  id: 'c-qa-1',
  name: 'Intra Client',
  mobile: '9820123456',
  address: 'Baner',
  city: 'Pune',
  state: 'Maharashtra',
  gstin: '27AAPFU0939F1ZV',
};

const makeItem = (overrides: Partial<QuotationItem> = {}): QuotationItem => ({
  id: 'qa-it-1',
  itemNumber: 1,
  name: '2-Track Sliding Window',
  locationTag: 'W-01',
  typologyId: '2track-sliding-win',
  category: 'windows',
  unit: 'in',
  rawWidth: 48,
  rawHeight: 60,
  widthInInches: 48,
  heightInInches: 60,
  quantity: 1,
  areaPerUnitSqFt: 20,
  totalAreaSqFt: 20,
  glassPackage: '5mm Clear Float (Toughened)',
  profileBrand: 'REHAU',
  colorFoil: 'white',
  accessories: {
    heavyDutyRollers: true,
    crescentLock: true,
    mosquitoMesh: false,
    siteFitting: true,
    steelReinforcement: true,
    georgianBars: false,
    exhaustFanCutout: false,
  },
  ratePerSqFt: 500,
  hardwareCostPerUnit: 500,
  fittingCostPerSqFt: 40,
  meshCostPerSqFt: 0,
  subtotal: 11300,
  gstAmount: 2034,
  itemTotal: 11300,
  trackCount: 2,
  panelCount: 2,
  openingDirection: 'slide-left',
  profileSeries: '60mm',
  reinforcementThickness: '1.2mm',
  hsnCode: '39252000',
  gstRate: 18,
  ...overrides,
});

test('Step 3.1 & 3.2: All 6 measurement units convert accurately incl. 0, decimals, fractional soot, and 4ft 3in 4 soot', () => {
  assert.equal(toInches(0, 'mm'), 0);
  assert.equal(toInches(25.4, 'mm'), 1);
  assert.equal(toInches(2.54, 'cm'), 1);
  assert.equal(toInches(4, 'ft'), 48);
  assert.equal(toInches(8, 'soot'), 1);
  assert.equal(toInches(2.5, 'soot'), 0.3125); // fractional soot
  // 4ft 3in 4 soot = 48 + 3 + 0.5 = 51.5 in
  assert.equal(toInches(4, 'ft') + toInches(3, 'in-soot', 4), 51.5);
  assert.equal(Math.round(fromInches(51.5, 'mm') * 10) / 10, 1308.1);
});

test('Step 3.2: Multi-rate GST math distinguishes intra-state CGST+SGST vs inter-state IGST, inclusive/exclusive, discounts & round-off', () => {
  const itemExcl = makeItem({ subtotal: 10000.33, itemTotal: 10000.33, gstRate: 18, taxPricingMode: 'exclusive' });
  const intra = computeMultiRateInvoiceSummary({
    items: [itemExcl],
    billDiscountType: 'percent',
    billDiscountValue: 10,
    taxpayerScheme: 'regular',
    defaultGstRate: 18,
    isIntraState: true,
    supplyReason: 'Intra-state supply',
    applyRoundOff: true,
    profile: PROFILE,
    placeOfSupply: 'Maharashtra',
  });
  assert.equal(intra.igstTotal, 0);
  assert.ok(intra.cgstTotal > 0 && intra.sgstTotal > 0);
  assert.equal(Math.abs(intra.cgstTotal - intra.sgstTotal) <= 0.01, true);
  assert.equal(intra.grandTotal, Math.round(intra.grandTotal)); // Nearest ₹1 round-off

  const inter = computeMultiRateInvoiceSummary({
    items: [itemExcl],
    taxpayerScheme: 'regular',
    defaultGstRate: 18,
    isIntraState: false,
    supplyReason: 'Inter-state supply',
    applyRoundOff: true,
    profile: PROFILE,
    placeOfSupply: 'Gujarat',
  });
  assert.equal(inter.cgstTotal, 0);
  assert.equal(inter.sgstTotal, 0);
  assert.ok(inter.igstTotal > 0);

  const itemIncl = makeItem({ subtotal: 11800, itemTotal: 11800, gstRate: 18, taxPricingMode: 'inclusive' });
  const incl = computeMultiRateInvoiceSummary({
    items: [itemIncl],
    taxpayerScheme: 'regular',
    defaultGstRate: 18,
    isIntraState: true,
    supplyReason: 'Tax-inclusive B2C',
    applyRoundOff: false,
    profile: PROFILE,
    placeOfSupply: 'Maharashtra',
  });
  assert.equal(Math.round(incl.taxableSubtotal), 10000);
  assert.equal(Math.round(incl.totalGst), 1800);
});

test('Step 3.3: Parametric SVG CAD renders cleanly at extreme aspect ratios without NaN or Infinity', () => {
  const narrowVent = makeItem({
    typologyId: 'top-hung-vent',
    category: 'ventilators',
    widthInInches: 400 / 25.4, // ~15.75"
    heightInInches: 300 / 25.4, // ~11.81"
    trackCount: 1,
    panelCount: 1,
    openingDirection: 'swing-right',
  });
  const wideSlider = makeItem({
    typologyId: '3track-sliding-win',
    widthInInches: 4500 / 25.4, // ~177.17"
    heightInInches: 2400 / 25.4, // ~94.49"
    trackCount: 3,
    panelCount: 3,
    openingDirection: 'slide-bi',
  });

  for (const item of [narrowVent, wideSlider]) {
    const svg = generateElevationSvgString(item, { showDimensions: true, showPanelTags: true, showOpeningArrows: true });
    assert.match(svg, /<svg\b/);
    assert.equal(svg.includes('NaN'), false, `SVG contained NaN for ${item.typologyId}`);
    assert.equal(svg.includes('Infinity'), false, `SVG contained Infinity for ${item.typologyId}`);
    assert.equal(svg.includes('undefined'), false, `SVG contained undefined for ${item.typologyId}`);
  }

  // Switching industry preset builders returns distinct catalogs
  assert.ok(buildIndustryRatePresets('aluminium').length >= 6);
  assert.ok(buildIndustryRatePresets('wooden_doors').length >= 2);
  assert.ok(buildIndustryRatePresets('interiors_services').length >= 2);
  assert.equal(buildIndustryRatePresets('upvc_fenestration').length, 0);
});

test('Step 3.4: 2D Glass Optimizer handles oversized panes cleanly without crashing and 1D optimizer reports off-cut savings', () => {
  const oversized = makeItem({
    id: 'huge-pane',
    widthInInches: 130, // ~3300mm -> exceeds 2440mm sheet!
    heightInInches: 95, // ~2413mm -> exceeds 1830mm sheet!
    panelCount: 1,
  });
  const gRes = optimizeGlassSheets([oversized], { stockWidthMm: 2440, stockHeightMm: 1830, edgeTrimMm: 15, kerfMm: 4 });
  assert.equal(gRes.length, 1);
  assert.equal(gRes[0].oversizedPanes.length, 1);
  assert.equal(gRes[0].totalSheetsRequired, 0);

  const bRes = optimizeBarCutting([makeItem()], 6000, 6, 800, [
    { id: 'oc-1', profileBrand: 'REHAU', profileSeries: '60mm', finish: 'white', lengthMm: 1600, quantity: 2 },
  ]);
  assert.ok(bRes.some((g) => g.offcutsUsedCount > 0 && g.freshStockSavedMm > 0));
});

test('Step 3.5: All 5 Quote templates and 3 Invoice templates render valid HTML cleanly', () => {
  const quoteTemplates = ['architectural', 'compact', 'builder_boq', 'premium', 'workshop'] as const;
  for (const tmpl of quoteTemplates) {
    const html = generateQuotationPrintHtml('QUO-T1', '01 Jan 2027', '31 Jan 2027', CUST_INTRA, [makeItem()], PROFILE, [], tmpl);
    assert.match(html, /<!DOCTYPE html>|<html>/i);
    assert.equal(html.includes('NaN'), false);
  }

  const inv: Invoice = {
    id: 'inv-qa',
    invoiceNumber: 'INV-QA-001',
    quotationId: 'q-1',
    quoteNumber: 'QUO-T1',
    date: '01 Jan 2027',
    dueDate: '15 Jan 2027',
    customer: CUST_INTRA,
    items: [makeItem()],
    totalAmount: 13334,
    advanceReceived: 5000,
    balanceDue: 8334,
    status: 'partially_paid',
    payments: [],
  };
  for (const tmpl of ['standard', 'compact', 'premium'] as const) {
    const html = generateInvoicePrintHtml(inv, PROFILE, tmpl);
    assert.match(html, /INV-QA-001/);
  }
});

test('Step 3.6: GSTIN Mod-36 checksum, 12-digit EWB validation, GSTR-1/HSN builders & Bank CSV parser work accurately', () => {
  assert.equal(verifyGstinChecksum('27AAPFU0939F1ZV').valid, true);
  assert.equal(verifyGstinChecksum('27AAPFU0939F1ZA').valid, false); // wrong check digit
  assert.equal(isValidEWayBillNumber('123456789012'), true);
  assert.equal(isValidEWayBillNumber('12345'), false);

  const inv: Invoice = {
    id: 'inv-gstr',
    invoiceNumber: 'INV-G-1',
    quotationId: 'q-g',
    quoteNumber: 'QUO-G-1',
    date: '01 Jan 2027',
    dueDate: '15 Jan 2027',
    customer: CUST_INTRA,
    items: [makeItem()],
    totalAmount: 13334,
    advanceReceived: 0,
    balanceDue: 13334,
    status: 'pending',
    payments: [],
  };
  const gstr1 = buildGstr1SalesRows([inv], PROFILE);
  const hsn = buildHsnSummaryRows([inv], PROFILE);
  assert.equal(gstr1.length, 1);
  assert.ok(hsn.length >= 1);
  assert.equal(hsn[0].hsnCode, '39252000');

  const bank = parseBankStatementCsv('Date,Description,Ref,Debit,Credit\n2027-01-01,UPI Customer,REF1,,12000');
  assert.equal(bank.length, 1);
  assert.equal(bank[0].creditAmount, 12000);
});

test('Step 3.7 & 4.3: Offline sync queue deduplicates, workspace mode persists, and invalid backup JSON is rejected', () => {
  const store = new Map<string, string>();
  const prevLS = (globalThis as any).localStorage;
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
  };
  try {
    setStoredWorkspaceMode('quick', 'u-qa');
    assert.equal(getStoredWorkspaceMode('u-qa'), 'quick');
    setStoredWorkspaceMode('pro', 'u-qa');
    assert.equal(getStoredWorkspaceMode('u-qa'), 'pro');

    enqueueSyncMutation('quotation', 'q-1', 'u-qa');
    enqueueSyncMutation('quotation', 'q-1', 'u-qa'); // duplicate edit should dedupe
    enqueueSyncMutation('customer', 'c-1', 'u-qa');
    const pending = loadPendingSyncQueue('u-qa');
    assert.equal(pending.length, 2);
    assert.match(describeSyncStatus(false, pending, false, 'en').label, /Offline — 2 items queued/);
    clearSyncMutation('quotation', 'q-1', 'u-qa');
    clearSyncMutation('customer', 'c-1', 'u-qa');
    assert.equal(loadPendingSyncQueue('u-qa').length, 0);
    assert.equal(describeSyncStatus(true, [], false, 'en').label, 'Synced');

    assert.equal(restoreDatabaseBackup('{broken json', 'u-qa').success, false);
    assert.equal(restoreDatabaseBackup('[]', 'u-qa').success, false);
    store.set(`${STORAGE_KEYS.CUSTOMERS}__u-qa`, JSON.stringify([{ id: 'c-1', name: 'Saved' }]));
    const snap = exportDatabaseBackup('u-qa');
    store.delete(`${STORAGE_KEYS.CUSTOMERS}__u-qa`);
    const ok = restoreDatabaseBackup(snap, 'u-qa', { mode: 'replace' });
    assert.equal(ok.success, true);
    assert.equal(JSON.parse(store.get(`${STORAGE_KEYS.CUSTOMERS}__u-qa`) || '[]')[0].name, 'Saved');
  } finally {
    (globalThis as any).localStorage = prevLS;
  }
});
