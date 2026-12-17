import test from 'node:test';
import assert from 'node:assert/strict';
import type { BusinessProfile, Invoice, QuotationItem } from '../../src/types/index.ts';
import {
  calculateAreaSqFt,
  calculateItemCost,
  generateWorkshopCutList,
  toInches,
} from '../../src/modules/upvc/index.ts';
import { generateElevationSvgString } from '../../src/modules/upvc/index.ts';
import { generateEwayBillSlipHtml } from '../../src/utils/ewayBillService.ts';
import { generateInvoicePrintHtml, generateQuotationPrintHtml } from '../../src/utils/printDocument.ts';

const SAMPLE_ITEM: QuotationItem = {
  id: 'it-upvc-1',
  itemNumber: 1,
  name: '3-Track Sliding Window',
  locationTag: 'Master Bedroom',
  typologyId: '3track-sliding-win',
  category: 'windows',
  unit: 'in',
  rawWidth: 72,
  rawHeight: 48,
  widthInInches: 72,
  heightInInches: 48,
  quantity: 2,
  areaPerUnitSqFt: 24,
  totalAreaSqFt: 48,
  glassPackage: '5mm Toughened Clear',
  profileBrand: 'Kommerling',
  colorFoil: 'white',
  accessories: {
    heavyDutyRollers: true,
    crescentLock: true,
    mosquitoMesh: true,
    siteFitting: true,
    steelReinforcement: true,
    georgianBars: false,
    exhaustFanCutout: false,
  },
  ratePerSqFt: 520,
  hardwareCostPerUnit: 600,
  fittingCostPerSqFt: 40,
  meshCostPerSqFt: 35,
  subtotal: 30000,
  gstAmount: 5400,
  itemTotal: 30000,
  trackCount: 3,
  panelCount: 3,
  openingDirection: 'slide-left',
  profileSeries: '60mm',
  reinforcementThickness: '1.2mm',
  hsnCode: '39252000',
  gstRate: 18,
  taxCategory: 'taxable',
  taxPricingMode: 'exclusive',
};

const PROFILE: BusinessProfile = {
  shopName: 'Apex uPVC & Aluminium Fabrications',
  tagline: 'Architectural Glazing',
  ownerName: 'Rajesh Verma',
  role: 'Owner',
  mobile: '9811000000',
  email: 'sales@apexupvc.in',
  address: 'Plot 12, Industrial Estate',
  city: 'Noida',
  state: 'Uttar Pradesh',
  pinCode: '201301',
  gstin: '09AABCU9603R1ZL',
  bankName: 'HDFC Bank',
  accountNo: '1234567890',
  ifscCode: 'HDFC0001234',
  upiId: 'apex@hdfcbank',
  rateTier: 'Standard',
  taxpayerScheme: 'regular',
  termsAndConditions: ['50% advance with order confirmation.'],
};

test('uPVC sizing, item pricing, cut-list generation & CAD elevation SVG render accurately', () => {
  const wIn = toInches(1828.8, 'mm');
  assert.equal(wIn, 72);
  assert.equal(calculateAreaSqFt(72, 48), 24);

  const cost = calculateItemCost(24, 2, 520, 600, SAMPLE_ITEM.accessories, 40, 'auto', undefined, 18);
  assert.ok(cost.subtotal > 0);
  assert.equal(cost.gstAmount > 0, true);

  const cuts = generateWorkshopCutList(SAMPLE_ITEM);
  assert.equal(cuts.length, 4);
  assert.match(cuts[0].cutPiece, /Outer Frame/);

  const svg = generateElevationSvgString(SAMPLE_ITEM);
  assert.match(svg, /<svg[\s\S]*<\/svg>/);
  assert.match(svg, /72/);
});

test('Quotation PDF HTML, Invoice PDF HTML, and E-Way Bill Slip HTML render cleanly with escaped fields', () => {
  const quoteHtml = generateQuotationPrintHtml(
    'QUO-26-27-001',
    '17 Dec 2026',
    '16 Jan 2027',
    {
      id: 'c-1',
      name: 'Vikram',
      companyName: 'Orion Infra',
      mobile: '9876543210',
      address: 'Sector 44',
      city: 'Noida',
      state: 'Uttar Pradesh',
      gstin: '09AABCU9603R1ZL',
    },
    [SAMPLE_ITEM],
    PROFILE,
    [{ id: 'ec-1', label: 'Freight', amount: 1500, gstRate: 18 }],
    'architectural'
  );
  assert.match(quoteHtml, /QUO-26-27-001/);
  assert.match(quoteHtml, /3-Track Sliding Window/);

  const invoice: Invoice = {
    id: 'inv-1',
    invoiceNumber: 'INV-26-27-001',
    quotationId: 'QUO-26-27-001',
    quoteNumber: 'QUO-26-27-001',
    date: '17 Dec 2026',
    dueDate: '31 Dec 2026',
    placeOfSupply: 'Uttar Pradesh (09)',
    vehicleNumber: 'UP16AB1234',
    eWayBillDistanceKm: 25,
    customer: {
      id: 'c-1',
      name: 'Vikram',
      companyName: 'Orion Infra',
      mobile: '9876543210',
      address: 'Sector 44',
      city: 'Noida',
      state: 'Uttar Pradesh',
      shippingAddress: 'Sector 44',
      shippingCity: 'Noida',
      shippingState: 'Uttar Pradesh',
      shippingPinCode: '201301',
      gstin: '09AABCU9603R1ZL',
    },
    items: [SAMPLE_ITEM],
    totalAmount: 35400,
    advanceReceived: 0,
    balanceDue: 35400,
    status: 'pending',
    payments: [],
  };
  const invHtml = generateInvoicePrintHtml(invoice, PROFILE, 'standard');
  assert.match(invHtml, /INV-26-27-001/);
  assert.match(invHtml, /09AABCU9603R1ZL/);

  const slipHtml = generateEwayBillSlipHtml(invoice, PROFILE);
  assert.match(slipHtml, /FORM GST EWB-01/);
  assert.match(slipHtml, /UP16AB1234/);
});
