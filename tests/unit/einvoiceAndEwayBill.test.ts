import test from 'node:test';
import assert from 'node:assert/strict';
import type { BusinessProfile, Invoice } from '../../src/types/index.ts';
import {
  buildNicEInvoicePayload,
  parseIrpResponse,
  validateEInvoicePayloadReconciliation,
  validateEInvoiceReadiness,
} from '../../src/utils/eInvoiceService.ts';
import {
  buildNicEwayBillPayload,
  validateEwayBillReadiness,
} from '../../src/utils/ewayBillService.ts';

const SELLER_PROFILE: BusinessProfile = {
  shopName: 'Apex uPVC Workshop',
  tagline: 'Fenestration',
  ownerName: 'Rajesh',
  role: 'Owner',
  mobile: '9811000000',
  email: 'ops@apexupvc.in',
  address: 'Plot 12, Industrial Area',
  city: 'Noida',
  state: 'Uttar Pradesh',
  pinCode: '201301',
  gstin: '09AABCU9603R1ZL',
  bankName: 'HDFC',
  accountNo: '123456',
  ifscCode: 'HDFC0001',
  upiId: 'apex@hdfcbank',
  rateTier: 'Standard',
  taxpayerScheme: 'regular',
  termsAndConditions: [],
};

function makeSampleInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-101',
    invoiceNumber: 'INV-26-27-001',
    quotationId: 'quo-1',
    quoteNumber: 'QUO-26-27-001',
    date: '17 Dec 2026',
    dueDate: '31 Dec 2026',
    placeOfSupply: 'Uttar Pradesh (09)',
    vehicleNumber: 'UP16AB1234',
    eWayBillDistanceKm: 35,
    transportMode: 'Road',
    vehicleType: 'Regular',
    totalAmount: 71160,
    advanceReceived: 0,
    balanceDue: 71160,
    status: 'pending',
    payments: [],
    customer: {
      id: 'cust-1',
      name: 'Arjun',
      companyName: 'Skyline Builders',
      mobile: '9999999999',
      address: 'Sector 62',
      city: 'Noida',
      state: 'Uttar Pradesh',
      gstin: '09AABCU9603R1ZL',
      customerType: 'registered',
      shippingAddress: 'Sector 62 Site',
      shippingCity: 'Noida',
      shippingState: 'Uttar Pradesh',
      shippingPinCode: '201309',
      sameAsBilling: false,
    },
    items: [
      {
        id: 'it-1',
        itemNumber: 1,
        name: '2-Track Sliding Window',
        locationTag: 'Living',
        typologyId: '2track-sliding-win',
        category: 'windows',
        unit: 'in',
        rawWidth: 48,
        rawHeight: 60,
        widthInInches: 48,
        heightInInches: 60,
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
        subtotal: 50000,
        gstAmount: 9000,
        itemTotal: 50000,
        trackCount: 2,
        panelCount: 2,
        openingDirection: 'slide-left',
        profileSeries: '60mm',
        reinforcementThickness: '1.2mm',
        hsnCode: '39252000',
        gstRate: 18,
        taxCategory: 'taxable',
        taxPricingMode: 'exclusive',
      },
      {
        id: 'it-2',
        itemNumber: 2,
        name: 'Installation Kit',
        locationTag: 'Site',
        typologyId: 'custom-upvc-product',
        category: 'custom',
        unit: 'in',
        rawWidth: 0,
        rawHeight: 0,
        widthInInches: 0,
        heightInInches: 0,
        quantity: 1,
        areaPerUnitSqFt: 0,
        totalAreaSqFt: 0,
        glassPackage: 'Standard',
        profileBrand: 'Generic',
        colorFoil: 'white',
        accessories: {
          heavyDutyRollers: false,
          crescentLock: false,
          mosquitoMesh: false,
          siteFitting: false,
          steelReinforcement: false,
          georgianBars: false,
          exhaustFanCutout: false,
        },
        ratePerSqFt: 0,
        hardwareCostPerUnit: 0,
        fittingCostPerSqFt: 0,
        meshCostPerSqFt: 0,
        subtotal: 11200,
        gstAmount: 0,
        itemTotal: 11200,
        trackCount: 1,
        panelCount: 1,
        openingDirection: 'fixed',
        profileSeries: 'Std',
        reinforcementThickness: 'None',
        hsnCode: '995461',
        gstRate: 12,
        taxCategory: 'taxable',
        taxPricingMode: 'inclusive',
      },
    ],
    extraCharges: [{ id: 'ec-1', label: 'Freight', amount: 1000, gstRate: 18 }],
    ...overrides,
  };
}

test('E-Invoice payload builder reconciles ItemList with ValDtls (no OthChrg double-count) and honors SEZWOP LUT', () => {
  const inv = makeSampleInvoice({
    discountType: 'amount',
    discountValue: 1000,
    roundOff: 0,
  });
  const readiness = validateEInvoiceReadiness(inv, SELLER_PROFILE);
  assert.equal(readiness.valid, true);

  const payload = buildNicEInvoicePayload(inv, SELLER_PROFILE);
  assert.equal(payload.ValDtls.OthChrg, 0);
  assert.equal(payload.ItemList.length, 3); // 2 items + 1 freight service line
  const recon = validateEInvoicePayloadReconciliation(payload);
  assert.equal(recon.valid, true, recon.errors.join('; '));

  const sezLutInv = makeSampleInvoice({
    isSezWithoutTax: true,
    customer: {
      ...makeSampleInvoice().customer,
      customerType: 'sez',
    },
  });
  const sezPayload = buildNicEInvoicePayload(sezLutInv, SELLER_PROFILE);
  assert.equal(sezPayload.TranDtls.SupTyp, 'SEZWOP');
  assert.equal(sezPayload.ValDtls.IgstVal, 0);
});

test('IRP response parser rejects incomplete or unverified payloads without fabricating IRNs', () => {
  const bad = parseIrpResponse({ irn: '1234', ackNo: '1' });
  assert.equal(bad.registered, false);
  assert.equal(bad.status, 'failed');

  const validIrn = 'A'.repeat(64);
  const ok = parseIrpResponse({
    Irn: validIrn,
    AckNo: '112026000012345',
    AckDt: '2026-12-17 14:00:00',
    SignedQRCode: 'eyJhbGciOiJSUzI1NiJ9.payload.sig',
  });
  assert.equal(ok.registered, true);
  assert.equal(ok.status, 'generated');
  assert.equal(ok.irn, validIrn);
});

test('E-Way Bill payload extracts pre-GST value for inclusive items and checks Part-A/B rules', () => {
  const inv = makeSampleInvoice();
  const payload = buildNicEwayBillPayload(inv, SELLER_PROFILE);
  const doc = payload.billLists[0];

  // Inclusive item #2 (11200 @ 12% GST) -> pre-GST taxable = 10000
  assert.equal(doc.itemList[1].taxableAmount, 10000);
  // Sum of taxable items (50000 + 10000 + 1000 freight) === doc.totalValue (61000)
  const itemSum = doc.itemList.reduce((s, x) => s + x.taxableAmount, 0);
  assert.equal(itemSum, doc.totalValue);

  const badVehicle = makeSampleInvoice({ vehicleNumber: 'INVALID', eWayBillPartMode: 'combined' });
  const rBad = validateEwayBillReadiness(badVehicle, SELLER_PROFILE);
  assert.equal(rBad.valid, false);

  const partAOnly = makeSampleInvoice({
    eWayBillPartMode: 'part_a',
    vehicleNumber: '',
    transporterId: '09AABCU9603R1ZL',
    eWayBillSubSupplyType: 'job_work',
  });
  const rPartA = validateEwayBillReadiness(partAOnly, SELLER_PROFILE);
  assert.equal(rPartA.valid, true);
  const partADoc = buildNicEwayBillPayload(partAOnly, SELLER_PROFILE).billLists[0];
  assert.equal(partADoc.subSupplyType, '4');
  assert.equal(partADoc.vehicleNo, '');
});
