/**
 * Generic Business Core: Indian GST Calculation, Validation, and Statutory Integration Contracts.
 * Industry-agnostic across uPVC, wooden doors, architectural gates, interiors, and service trades.
 */
export {
  toPaise,
  fromPaise,
  roundCurrency,
  allocatePaiseProportionally,
  computeGstTotals,
  computeLineTaxDetails,
  computeMultiRateInvoiceSummary,
  computeCreditDebitNoteSummary,
  computeInvoiceBalanceTotals,
  explainSupplyTaxTreatment,
  formatINR,
  formatRoundOff,
  numberToIndianCurrencyWords,
  validateRule46InvoiceNumber,
  isInvoiceEditLocked,
  resolveEInvoiceConfig,
  evaluateInvoiceEInvoiceApplicability,
} from '../../utils/calculations';

export {
  verifyGstinChecksum,
  validateHsnSacCode,
  isValidEWayBillNumber,
  resolvePlaceOfSupply,
  INDIAN_GST_STATES,
  PLACE_OF_SUPPLY_OPTIONS,
} from '../../utils/gstLookup';

export {
  validateEInvoiceReadiness,
  buildNicEInvoicePayload,
  validateEInvoicePayloadReconciliation,
  parseIrpResponse,
  submitEInvoiceViaProxy,
  downloadNicEInvoiceJson,
} from '../../utils/eInvoiceService';

export {
  validateEwayBillReadiness,
  buildNicEwayBillPayload,
  generateEwayBillViaGsp,
  reconcileEwayBillOperation,
  downloadNicEwayBillJson,
} from '../../utils/ewayBillService';
