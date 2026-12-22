import test from 'node:test';
import assert from 'node:assert/strict';
import type { BusinessProfile, DeliveryChallan, QuotationItem } from '../../src/types/index.ts';
import {
  computeJobProfitability,
  computeWarrantyStatus,
  generateDeliveryChallanPrintHtml,
  getNextChallanNumber,
  optimizeBarCutting,
} from '../../src/utils/workshopUtils.ts';
import { parseBankStatementCsv } from '../../src/utils/caReports.ts';
import { buildIndustryRatePresets, computeQuotationTotals } from '../../src/utils/calculations.ts';
import { getStoredWorkspaceMode, setStoredWorkspaceMode, sanitizeAppSettingsForStorage } from '../../src/utils/storage.ts';
import { translate } from '../../src/utils/language.ts';
import { INITIAL_APP_SETTINGS } from '../../src/data/initialData.ts';
import { lookupGstDetails } from '../../src/utils/gstLookup.ts';
import { WOODEN_DOOR_PRESETS } from '../../src/modules/wooden-doors/index.ts';
import { INTERIORS_SERVICE_PRESETS } from '../../src/modules/interiors-services/index.ts';

const SAMPLE_WIN: QuotationItem = {
  id: 'w-1',
  itemNumber: 1,
  name: '2-Track Sliding Window',
  locationTag: 'Living Room',
  typologyId: '2track-sliding-win',
  category: 'windows',
  unit: 'in',
  rawWidth: 60,
  rawHeight: 48,
  widthInInches: 60,
  heightInInches: 48,
  quantity: 2,
  areaPerUnitSqFt: 20,
  totalAreaSqFt: 40,
  glassPackage: '5mm Clear',
  profileBrand: 'Kommerling',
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
  hardwareCostPerUnit: 600,
  fittingCostPerSqFt: 40,
  meshCostPerSqFt: 0,
  subtotal: 24000,
  gstAmount: 4320,
  itemTotal: 24000,
  trackCount: 2,
  panelCount: 2,
  openingDirection: 'slide-left',
  profileSeries: '60mm',
  reinforcementThickness: '1.2mm',
  hsnCode: '39252000',
};

test('1D 6m Bar Nesting Optimizer packs cuts within 6000mm bars accounting for blade kerf', () => {
  const results = optimizeBarCutting([SAMPLE_WIN], 6000, 6, 450);
  assert.ok(results.length >= 2);
  for (const grp of results) {
    assert.ok(grp.totalBarsRequired >= 1);
    for (const stick of grp.sticks) {
      assert.ok(stick.usedMm + stick.kerfLossMm + stick.leftoverMm === 6000);
    }
  }
});

test('Delivery Challan Rule 55 numbering and printable HTML generation work cleanly', () => {
  const nextNo = getNextChallanNumber([], 'DC');
  assert.match(nextNo, /^DC-\d{2}-\d{2}-001$/);

  const challan: DeliveryChallan = {
    id: 'dc-1',
    challanNumber: nextNo,
    challanDate: '19 Dec 2026',
    reason: 'installation_batch',
    customer: {
      id: 'c-1',
      name: 'Rohit',
      mobile: '9999999999',
      address: 'Site 1',
      city: 'Noida',
      gstin: '09AABCU9603R1ZL',
    },
    items: [SAMPLE_WIN],
    vehicleNumber: 'UP16AB1234',
    status: 'open',
    totalEstimatedValue: 24000,
  };
  const profile: BusinessProfile = {
    shopName: 'Apex uPVC',
    tagline: '',
    ownerName: 'Rajesh',
    role: 'Owner',
    mobile: '9811000000',
    email: '',
    address: 'Plot 1',
    city: 'Noida',
    state: 'Uttar Pradesh',
    pinCode: '201301',
    gstin: '09AABCU9603R1ZL',
    bankName: '',
    accountNo: '',
    ifscCode: '',
    upiId: '',
    rateTier: 'Std',
    termsAndConditions: [],
  };

  const html = generateDeliveryChallanPrintHtml(challan, profile);
  assert.match(html, /DELIVERY CHALLAN \(CGST RULE 55\)/);
  assert.match(html, /UP16AB1234/);
});

test('Warranty coverage, Job profitability, Bank CSV parser, and multi-industry modules calculate accurately', () => {
  const covActive = computeWarrantyStatus('2026-06-01', new Date('2026-12-19'));
  assert.equal(covActive.profileWarrantyActive, true);
  assert.equal(covActive.hardwareWarrantyActive, true);

  const covExpiredHw = computeWarrantyStatus('2024-01-01', new Date('2026-12-19'));
  assert.equal(covExpiredHw.profileWarrantyActive, true);
  assert.equal(covExpiredHw.hardwareWarrantyActive, false);

  const margin = computeJobProfitability({
    quotedRevenue: 100000,
    estimatedMaterialCost: 58000,
    actualMaterialCost: 60000,
    labourCost: 12000,
    wastageCost: 3000,
  });
  assert.equal(margin.directCost, 75000);
  assert.equal(margin.grossMargin, 25000);
  assert.equal(margin.marginPercent, 25);

  const txns = parseBankStatementCsv(
    'Date,Description,Ref,Debit,Credit\n2026-12-10,NEFT Skyline Builders,UTR123,,50000\n2026-12-11,"Profile Supplier, Kommerling",CHQ88,18000,'
  );
  assert.equal(txns.length, 2);
  assert.equal(txns[0].creditAmount, 50000);
  assert.equal(txns[1].debitAmount, 18000);

  assert.ok(WOODEN_DOOR_PRESETS.length >= 2);
  assert.ok(INTERIORS_SERVICE_PRESETS.length >= 2);
});

test('Quotation totals include extra charges, discounts & taxpayer scheme, and unknown GSTINs are never fabricated', () => {
  const quoteTotals = computeQuotationTotals(
    {
      items: [SAMPLE_WIN],
      extraCharges: [{ id: 'ec-1', label: 'Transportation', amount: 1500, gstRate: 18 }],
      discountType: 'amount',
      discountValue: 1000,
      autoRoundOff: true,
      customer: {
        id: 'c-1',
        name: 'Rohit',
        mobile: '9999999999',
        address: 'Noida',
        city: 'Noida',
        state: 'Uttar Pradesh',
      },
    },
    { state: 'Uttar Pradesh', taxpayerScheme: 'regular' },
    18
  );
  // (24000 - 1000) + 1500 = 24500 taxable; 18% GST = 4410; total = 28910
  assert.equal(quoteTotals.taxableSubtotal, 24500);
  assert.equal(quoteTotals.totalGst, 4410);
  assert.equal(quoteTotals.grandTotal, 28910);

  const compTotals = computeQuotationTotals(
    {
      items: [SAMPLE_WIN],
      extraCharges: [{ id: 'ec-1', label: 'Freight', amount: 1000 }],
      customer: { id: 'c-1', name: 'Rohit', mobile: '9999999999', address: 'Noida', city: 'Noida' },
    },
    { state: 'Uttar Pradesh', taxpayerScheme: 'composition' },
    18
  );
  assert.equal(compTotals.totalGst, 0);
  assert.equal(compTotals.grandTotal, 25000);

  // Unknown syntactically valid 15-char GSTIN must return null rather than fabricated company/phone details
  assert.equal(lookupGstDetails('09ZZZCP9999Q1Z5'), null);

  assert.equal(buildIndustryRatePresets('wooden_doors').length, WOODEN_DOOR_PRESETS.length);
  assert.equal(buildIndustryRatePresets('interiors_services').length, INTERIORS_SERVICE_PRESETS.length);
  assert.ok(buildIndustryRatePresets('architectural_gates').length >= 2);
});

test('Workspace UI mode persists via storage helpers, preserves settings, and provides EN/HI translations', () => {
  const mem = new Map<string, string>();
  const origLS = (globalThis as any).localStorage;
  (globalThis as any).localStorage = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => mem.set(k, String(v)),
    removeItem: (k: string) => mem.delete(k),
  };
  try {
    assert.equal(getStoredWorkspaceMode('u-1'), null);
    setStoredWorkspaceMode('quick', 'u-1');
    assert.equal(getStoredWorkspaceMode('u-1'), 'quick');
    setStoredWorkspaceMode('pro', 'u-1');
    assert.equal(getStoredWorkspaceMode('u-1'), 'pro');

    const sanitized = sanitizeAppSettingsForStorage({ ...INITIAL_APP_SETTINGS, workspaceMode: 'quick' });
    assert.equal(sanitized.workspaceMode, 'quick');
  } finally {
    if (origLS === undefined) {
      delete (globalThis as any).localStorage;
    } else {
      (globalThis as any).localStorage = origLS;
    }
  }

  assert.equal(translate('nav.quickQuote', 'en'), 'Quick Quote');
  assert.equal(translate('nav.quickQuote', 'hi'), 'त्वरित कोटेशन');
  assert.equal(translate('dashboard.quickCardPayment', 'en'), 'Record Payment');
  assert.equal(translate('dashboard.quickCardPayment', 'hi'), 'भुगतान दर्ज करें');
});
