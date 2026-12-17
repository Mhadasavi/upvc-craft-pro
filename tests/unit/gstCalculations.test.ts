import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toPaise,
  fromPaise,
  allocatePaiseProportionally,
  roundCurrency,
  computeGstTotals,
  computeLineTaxDetails,
  computeMultiRateInvoiceSummary,
  computeCreditDebitNoteSummary,
  computeInvoiceBalanceTotals,
  explainSupplyTaxTreatment,
  validateRule46InvoiceNumber,
} from '../../src/utils/calculations.ts';
import { verifyGstinChecksum, validateHsnSacCode } from '../../src/utils/gstLookup.ts';

test('Minor-unit paise conversion avoids IEEE-754 half-paise drift', () => {
  assert.equal(toPaise(1.005), 101);
  assert.equal(roundCurrency(1.005), 1.01);
  assert.equal(roundCurrency(19.995), 20);
  assert.equal(fromPaise(toPaise(12345.67)), 12345.67);
});

test('Largest-remainder proportional discount allocation sums exact to the paise', () => {
  const shares = allocatePaiseProportionally(10000, [33333, 33333, 33334]);
  const sum = shares.reduce((a, b) => a + b, 0);
  assert.equal(sum, 10000);
  assert.deepEqual(shares, [3333, 3333, 3334]);
});

test('Intra-state multi-rate invoice splits CGST+SGST, discounts, inclusive tax, extra charges & round-off', () => {
  // Line 1: 10,000 exclusive, 10% discount -> 9,000 taxable @ 18% GST
  // Line 2: 11,200 inclusive @ 12% GST -> 10,000 taxable @ 12% GST
  // Extra Freight: 1,000 exclusive @ 18% GST
  // Total pre-bill taxable = 9,000 + 10,000 + 1,000 = 20,000
  // Bill discount: ₹2,000 flat -> net taxable = 18,000:
  //   18% bucket taxable: (9000+1000) - (10000/20000)*2000 = 9,000 -> GST 1,620 (CGST 810 + SGST 810)
  //   12% bucket taxable: 10000 - (10000/20000)*2000 = 9,000 -> GST 1,080 (CGST 540 + SGST 540)
  // Total GST = 2,700 (CGST 1,350 + SGST 1,350), Grand = 20,700
  const snap = computeMultiRateInvoiceSummary({
    items: [
      { itemTotal: 10000, gstRate: 18, taxCategory: 'taxable', taxPricingMode: 'exclusive', discountType: 'percent', discountValue: 10 },
      { itemTotal: 11200, gstRate: 12, taxCategory: 'taxable', taxPricingMode: 'inclusive' },
    ],
    extraCharges: [{ id: 'ch-1', label: 'Freight', amount: 1000, gstRate: 18 }],
    billDiscountType: 'amount',
    billDiscountValue: 2000,
    taxpayerScheme: 'regular',
    isIntraState: true,
    applyRoundOff: true,
  });

  assert.equal(snap.documentType, 'tax_invoice');
  assert.equal(snap.itemDiscountTotal, 1000);
  assert.equal(snap.billDiscountAmount, 2000);
  assert.equal(snap.taxableSubtotal, 18000);
  assert.equal(snap.cgstTotal, 1350);
  assert.equal(snap.sgstTotal, 1350);
  assert.equal(snap.igstTotal, 0);
  assert.equal(snap.totalGst, 2700);
  assert.equal(snap.grandTotal, 20700);
});

test('Inter-state supply with mixed taxable, exempt, non-GST and cess items', () => {
  const snap = computeMultiRateInvoiceSummary({
    items: [
      { itemTotal: 5000, gstRate: 28, cessRate: 12, taxCategory: 'taxable' },
      { itemTotal: 2000, gstRate: 18, taxCategory: 'exempt' },
      { itemTotal: 1000, gstRate: 18, taxCategory: 'non_gst' },
    ],
    taxpayerScheme: 'regular',
    isIntraState: false,
    applyRoundOff: false,
  });

  // Only 5,000 attracts 28% IGST (1,400) + 12% Cess (600) = 2,000 tax
  assert.equal(snap.taxableSubtotal, 8000);
  assert.equal(snap.igstTotal, 1400);
  assert.equal(snap.cessTotal, 600);
  assert.equal(snap.totalGst, 2000);
  assert.equal(snap.grandTotal, 10000);
});

test('Composition & SEZ/LUT supplies apply correct tax rules', () => {
  const comp = computeMultiRateInvoiceSummary({
    items: [{ itemTotal: 15000, gstRate: 18 }],
    taxpayerScheme: 'composition',
    isIntraState: true,
  });
  assert.equal(comp.documentType, 'bill_of_supply');
  assert.equal(comp.totalGst, 0);
  assert.equal(comp.grandTotal, 15000);

  const sezLutTreat = explainSupplyTaxTreatment({
    sellerGstin: '09AABCU9603R1ZL',
    customerType: 'sez',
    isSezWithoutTax: true,
    taxpayerScheme: 'regular',
  });
  assert.equal(sezLutTreat.supplyType, 'inter');

  const sezLutSnap = computeMultiRateInvoiceSummary({
    items: [{ itemTotal: 100000, gstRate: 18 }],
    taxpayerScheme: 'regular',
    isIntraState: false,
    isSezWithoutTax: true,
  });
  assert.equal(sezLutSnap.documentType, 'tax_invoice');
  assert.equal(sezLutSnap.igstTotal, 0);
  assert.equal(sezLutSnap.grandTotal, 100000);
});

test('Credit/Debit note, round-off, and partial payment balances compute accurately', () => {
  const note = computeCreditDebitNoteSummary({ taxableAmount: 5000, gstRate: 18, supplyType: 'intra' });
  assert.equal(note.cgst, 450);
  assert.equal(note.sgst, 450);
  assert.equal(note.igst, 0);
  assert.equal(note.totalAmount, 5900);

  const rounded = computeGstTotals(1001, 18, true);
  // 1001 + 180.18 = 1181.18 -> grandTotal 1181, roundOff -0.18
  assert.equal(rounded.rawGrandTotal, 1181.18);
  assert.equal(rounded.grandTotal, 1181);
  assert.equal(rounded.roundOff, -0.18);

  const partial = computeInvoiceBalanceTotals({
    totalAmount: 1181,
    payments: [{ amount: 500 }, { amount: 181 }],
  });
  assert.equal(partial.advanceReceived, 681);
  assert.equal(partial.balanceDue, 500);
  assert.equal(partial.status, 'partially_paid');

  const cancelled = computeInvoiceBalanceTotals({
    totalAmount: 1181,
    payments: [{ amount: 500 }],
    currentStatus: 'cancelled',
  });
  assert.equal(cancelled.balanceDue, 0);
  assert.equal(cancelled.status, 'cancelled');
});

test('GSTIN Mod-36 checksum, HSN/SAC, and Rule 46 invoice number validation catch malformed data', () => {
  // Valid test GSTIN with valid Mod-36 check digit
  assert.equal(verifyGstinChecksum('09AABCU9603R1ZL').valid, true);
  assert.equal(verifyGstinChecksum('09AABCU9603R1ZM').valid, false); // wrong check digit
  assert.equal(verifyGstinChecksum('99AABCU9603R1Z1').valid, false); // invalid state code 99
  assert.equal(validateHsnSacCode('39252000').valid, true);
  assert.equal(validateHsnSacCode('995461').valid, true);
  assert.equal(validateHsnSacCode('99546100').valid, false); // SAC must be 6 digits
  assert.equal(validateRule46InvoiceNumber('INV/26-27/001').valid, true);
  assert.equal(validateRule46InvoiceNumber('TOO-LONG-INVOICE-NUMBER-1234').valid, false);
});
