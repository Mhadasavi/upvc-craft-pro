import { AuditEvent, BankTransaction, BusinessProfile, CreditDebitNote, Customer, CustomerReceipt, ExpenseEntry, Invoice, PurchaseEntry } from '../types';
import {
  computeMultiRateInvoiceSummary,
  dateStringToIso,
  explainSupplyTaxTreatment,
  roundCurrency,
} from './calculations';
import { parseGstinStructure } from './gstLookup';
import { buildDocumentBaseTitle } from './printDocument';

export type ReportPeriodPreset =
  | 'this-month'
  | 'last-month'
  | 'this-quarter'
  | 'fy'
  | 'all'
  | 'custom';

export interface DateRange {
  start: Date | null;
  end: Date | null;
  label: string;
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

export function parseBusinessDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }

  // Handle "08 Dec 2026"
  const dmyText = trimmed.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
  if (dmyText) {
    const day = parseInt(dmyText[1], 10);
    const mon = MONTH_MAP[dmyText[2].toLowerCase()];
    const year = parseInt(dmyText[3], 10);
    if (mon !== undefined) return new Date(year, mon, day, 12, 0, 0);
  }

  // Handle DD/MM/YYYY
  const dmySlash = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmySlash) {
    return new Date(
      parseInt(dmySlash[3], 10),
      parseInt(dmySlash[2], 10) - 1,
      parseInt(dmySlash[1], 10),
      12,
      0,
      0
    );
  }

  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function getPeriodRange(
  preset: ReportPeriodPreset,
  customStartIso?: string,
  customEndIso?: string
): DateRange {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();

  switch (preset) {
    case 'this-month': {
      const start = new Date(y, m, 1, 0, 0, 0);
      const end = new Date(y, m + 1, 0, 23, 59, 59);
      return {
        start,
        end,
        label: now.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
      };
    }
    case 'last-month': {
      const start = new Date(y, m - 1, 1, 0, 0, 0);
      const end = new Date(y, m, 0, 23, 59, 59);
      return {
        start,
        end,
        label: start.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
      };
    }
    case 'this-quarter': {
      const qStartMonth = Math.floor(m / 3) * 3;
      const start = new Date(y, qStartMonth, 1, 0, 0, 0);
      const end = new Date(y, qStartMonth + 3, 0, 23, 59, 59);
      return {
        start,
        end,
        label: `Q${Math.floor(m / 3) + 1} ${y}`,
      };
    }
    case 'fy': {
      const fyStartYear = m >= 3 ? y : y - 1;
      const start = new Date(fyStartYear, 3, 1, 0, 0, 0);
      const end = new Date(fyStartYear + 1, 2, 31, 23, 59, 59);
      return {
        start,
        end,
        label: `FY ${fyStartYear}-${String((fyStartYear + 1) % 100).padStart(2, '0')}`,
      };
    }
    case 'custom': {
      const s = customStartIso ? parseBusinessDate(customStartIso) : null;
      const e = customEndIso ? parseBusinessDate(customEndIso) : null;
      if (s) s.setHours(0, 0, 0, 0);
      if (e) e.setHours(23, 59, 59, 999);
      return {
        start: s,
        end: e,
        label: `${customStartIso || 'Start'} to ${customEndIso || 'Today'}`,
      };
    }
    case 'all':
    default:
      return { start: null, end: null, label: 'All Time' };
  }
}

export function isDateInRange(dateStr: string | undefined, range: DateRange): boolean {
  if (!range.start && !range.end) return true;
  const d = parseBusinessDate(dateStr);
  if (!d) return false;
  if (range.start && d < range.start) return false;
  if (range.end && d > range.end) return false;
  return true;
}

export interface Gstr1SalesRow {
  invoiceId: string;
  invoiceDate: string;
  invoiceNumber: string;
  buyerName: string;
  gstin: string;
  supplyCategory: 'B2B' | 'B2C Large' | 'B2C Small';
  placeOfSupply: string;
  reverseCharge: 'Y' | 'N';
  isIntraState: boolean;
  taxableValue: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  invoiceTotal: number;
  received: number;
  balanceDue: number;
  eWayBillNumber: string;
  irn: string;
  eInvoiceStatus: string;
  status: string;
}

export function isInvoiceIntraState(invoice: Invoice, profile: BusinessProfile): boolean {
  const shopCode = (profile.gstin || '').trim().slice(0, 2);
  const custCode = (invoice.customer.gstin || '').trim().slice(0, 2);
  const posCodeMatch = (invoice.placeOfSupply || '').match(/\((\d{2})\)\s*$/);
  const effectiveCustCode = custCode.length === 2 ? custCode : posCodeMatch ? posCodeMatch[1] : '';

  if (shopCode && effectiveCustCode) {
    return shopCode === effectiveCustCode;
  }

  const shopState = (
    profile.state ||
    (profile.gstin ? parseGstinStructure(profile.gstin)?.stateName : '') ||
    ''
  )
    .trim()
    .toLowerCase();
  const custState = (
    invoice.customer.shippingState ||
    (invoice.placeOfSupply ? invoice.placeOfSupply.replace(/\s*\(\d{2}\)\s*$/, '') : '') ||
    ''
  )
    .trim()
    .toLowerCase();

  return !shopState || !custState || shopState === custState;
}

export function buildGstr1SalesRows(
  invoices: Invoice[],
  profile: BusinessProfile,
  gstRate = 18
): Gstr1SalesRow[] {
  const rows: Gstr1SalesRow[] = [];
  invoices
    .filter((inv) => inv.status !== 'cancelled' && inv.status !== 'draft')
    .forEach((inv) => {
      const intra = isInvoiceIntraState(inv, profile);
      const scheme = inv.taxSnapshot?.taxpayerScheme || profile.taxpayerScheme || 'regular';
      const treat = explainSupplyTaxTreatment({
        sellerGstin: profile.gstin,
        sellerState: profile.state,
        customerGstin: inv.customer.gstin,
        shipToGstin: inv.shipToGstin || inv.customer.shippingGstin,
        customerState: inv.customer.shippingState || inv.customer.state,
        placeOfSupply: inv.placeOfSupply,
        customerType: inv.customer.customerType,
        taxpayerScheme: scheme,
      });
      const snap =
        inv.taxSnapshot ||
        computeMultiRateInvoiceSummary({
          items: inv.items,
          extraCharges: inv.extraCharges,
          billDiscountType: inv.discountType,
          billDiscountValue: inv.discountValue,
          taxpayerScheme: scheme,
          defaultGstRate: gstRate,
          isIntraState: treat.isIntraState,
          supplyReason: treat.supplyReason,
          manualRoundOff: inv.roundOff,
          profile,
          placeOfSupply: inv.placeOfSupply,
        });

      const cleanGstin = (inv.customer.gstin || '').trim().toUpperCase();
      const supplyCategory: Gstr1SalesRow['supplyCategory'] = cleanGstin
        ? 'B2B'
        : !intra && inv.totalAmount > 250000
        ? 'B2C Large'
        : 'B2C Small';

      const breakupList =
        snap.rateBreakup && snap.rateBreakup.length > 0
          ? snap.rateBreakup
          : [
              {
                gstRate,
                taxCategory: 'taxable' as const,
                taxableValue: snap.taxableSubtotal,
                cgstAmount: snap.cgstTotal,
                sgstAmount: snap.sgstTotal,
                igstAmount: snap.igstTotal,
                totalTax: snap.totalGst,
              },
            ];

      breakupList.forEach((rb, idx) => {
        rows.push({
          invoiceId: `${inv.id}__${rb.gstRate}_${idx}`,
          invoiceDate: inv.date,
          invoiceNumber: inv.invoiceNumber,
          buyerName: inv.customer.companyName || inv.customer.name,
          gstin: cleanGstin || 'URP',
          supplyCategory,
          placeOfSupply: inv.placeOfSupply || inv.customer.shippingState || profile.state || '-',
          reverseCharge: inv.reverseCharge ? 'Y' : 'N',
          isIntraState: intra,
          taxableValue: roundCurrency(rb.taxableValue),
          gstRate: rb.gstRate,
          cgst: roundCurrency(rb.cgstAmount),
          sgst: roundCurrency(rb.sgstAmount),
          igst: roundCurrency(rb.igstAmount),
          roundOff: idx === 0 ? Number(inv.roundOff || 0) : 0,
          invoiceTotal: idx === 0 ? roundCurrency(inv.totalAmount) : 0,
          received: idx === 0 ? roundCurrency(inv.advanceReceived) : 0,
          balanceDue: idx === 0 ? roundCurrency(inv.balanceDue) : 0,
          eWayBillNumber: inv.eWayBillNumber || '',
          irn: inv.irn || '',
          eInvoiceStatus: inv.eInvoiceStatus || '',
          status: inv.status,
        });
      });
    });
  return rows;
}

export interface RateWiseGstRow {
  gstRate: number;
  taxCategory: string;
  invoiceCount: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
}

export function buildRateWiseGstRows(salesRows: Gstr1SalesRow[]): RateWiseGstRow[] {
  const map = new Map<number, RateWiseGstRow & { invSet: Set<string> }>();
  salesRows.forEach((r) => {
    const existing = map.get(r.gstRate) || {
      gstRate: r.gstRate,
      taxCategory: r.gstRate > 0 ? 'Taxable' : 'Zero / Exempt / Non-GST',
      invoiceCount: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0,
      invSet: new Set<string>(),
    };
    existing.invSet.add(r.invoiceNumber);
    existing.invoiceCount = existing.invSet.size;
    existing.taxableValue = roundCurrency(existing.taxableValue + r.taxableValue);
    existing.cgst = roundCurrency(existing.cgst + r.cgst);
    existing.sgst = roundCurrency(existing.sgst + r.sgst);
    existing.igst = roundCurrency(existing.igst + r.igst);
    existing.totalTax = roundCurrency(existing.totalTax + r.cgst + r.sgst + r.igst);
    map.set(r.gstRate, existing);
  });
  return Array.from(map.values())
    .map(({ invSet: _ignore, ...rest }) => rest)
    .sort((a, b) => a.gstRate - b.gstRate);
}

export interface HsnSummaryRow {
  hsnCode: string;
  description: string;
  uqc: string;
  totalQuantity: number;
  totalAreaSqFt: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  totalValue: number;
}

export function buildHsnSummaryRows(
  invoices: Invoice[],
  profile: BusinessProfile,
  gstRate = 18,
  defaultHsn = '39252000'
): HsnSummaryRow[] {
  const map = new Map<string, HsnSummaryRow>();

  invoices
    .filter((inv) => inv.status !== 'cancelled' && inv.status !== 'draft')
    .forEach((inv) => {
      const intra = isInvoiceIntraState(inv, profile);
      const scheme = inv.taxSnapshot?.taxpayerScheme || profile.taxpayerScheme || 'regular';

      inv.items.forEach((item) => {
        const code = (item.hsnCode || defaultHsn).trim() || defaultHsn;
        const taxable = roundCurrency(item.itemTotal);
        const itemRate =
          scheme !== 'regular' || (item.taxCategory && item.taxCategory !== 'taxable')
            ? 0
            : item.gstRate !== undefined
            ? item.gstRate
            : gstRate;
        const tax = roundCurrency((taxable * itemRate) / 100);
        const half = roundCurrency(tax / 2);
        const cgst = intra ? half : 0;
        const sgst = intra ? roundCurrency(tax - half) : 0;
        const igst = intra ? 0 : tax;

        const existing = map.get(code) || {
          hsnCode: code,
          description: item.name,
          uqc: 'SQF',
          totalQuantity: 0,
          totalAreaSqFt: 0,
          taxableValue: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalTax: 0,
          totalValue: 0,
        };

        existing.totalQuantity += item.quantity || 0;
        existing.totalAreaSqFt = roundCurrency(existing.totalAreaSqFt + (item.totalAreaSqFt || 0));
        existing.taxableValue = roundCurrency(existing.taxableValue + taxable);
        existing.cgst = roundCurrency(existing.cgst + cgst);
        existing.sgst = roundCurrency(existing.sgst + sgst);
        existing.igst = roundCurrency(existing.igst + igst);
        existing.totalTax = roundCurrency(existing.totalTax + tax);
        existing.totalValue = roundCurrency(existing.totalValue + taxable + tax);
        map.set(code, existing);
      });

      const extraTotal = (inv.extraCharges || []).reduce(
        (s, c) => s + (Number(c.amount) || 0),
        0
      );
      if (extraTotal > 0) {
        const code = '996511';
        const taxable = roundCurrency(extraTotal);
        const tax = roundCurrency((taxable * gstRate) / 100);
        const half = roundCurrency(tax / 2);
        const cgst = intra ? half : 0;
        const sgst = intra ? roundCurrency(tax - half) : 0;
        const igst = intra ? 0 : tax;

        const existing = map.get(code) || {
          hsnCode: code,
          description: 'Freight, Loading & Hoisting Services (SAC)',
          uqc: 'OTH',
          totalQuantity: 0,
          totalAreaSqFt: 0,
          taxableValue: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalTax: 0,
          totalValue: 0,
        };
        existing.totalQuantity += inv.extraCharges?.length || 1;
        existing.taxableValue = roundCurrency(existing.taxableValue + taxable);
        existing.cgst = roundCurrency(existing.cgst + cgst);
        existing.sgst = roundCurrency(existing.sgst + sgst);
        existing.igst = roundCurrency(existing.igst + igst);
        existing.totalTax = roundCurrency(existing.totalTax + tax);
        existing.totalValue = roundCurrency(existing.totalValue + taxable + tax);
        map.set(code, existing);
      }
    });

  return Array.from(map.values()).sort((a, b) => b.taxableValue - a.taxableValue);
}

export interface ReceiptRegisterRow {
  paymentId: string;
  paymentDate: string;
  invoiceNumber: string;
  customerName: string;
  mode: string;
  refNo: string;
  notes: string;
  amount: number;
}

export function buildReceiptRegisterRows(
  invoices: Invoice[],
  range: DateRange
): ReceiptRegisterRow[] {
  const rows: ReceiptRegisterRow[] = [];
  invoices.forEach((inv) => {
    (inv.payments || []).forEach((p) => {
      if (isDateInRange(p.date, range)) {
        rows.push({
          paymentId: p.id,
          paymentDate: p.date,
          invoiceNumber: inv.invoiceNumber,
          customerName: inv.customer.companyName || inv.customer.name,
          mode: p.mode,
          refNo: p.refNo,
          notes: p.notes || '',
          amount: roundCurrency(p.amount),
        });
      }
    });
  });
  return rows;
}

export interface PartyReceivableRow {
  key: string;
  customerName: string;
  gstin: string;
  mobile: string;
  invoiceCount: number;
  openingBalance: number;
  creditLimit?: number;
  totalBilled: number;
  totalReceived: number;
  balanceDue: number;
  bucket0to30: number;
  bucket31to60: number;
  bucket61to90: number;
  bucket90Plus: number;
}

export function buildPartyReceivableRows(
  invoices: Invoice[],
  customers: Customer[] = [],
  receipts: CustomerReceipt[] = []
): PartyReceivableRow[] {
  const map = new Map<string, PartyReceivableRow>();
  const nowMs = Date.now();
  const findCustomer = (inv: Invoice) =>
    customers.find(
      (c) =>
        c.id === inv.customer.id ||
        (inv.customer.gstin && c.gstin === inv.customer.gstin) ||
        (inv.customer.mobile && c.mobile === inv.customer.mobile)
    );

  // Seed opening balances for customers with non-zero opening balance
  customers.forEach((cust) => {
    const op = roundCurrency(Number(cust.openingBalance) || 0);
    if (op === 0 && !cust.creditLimit) return;
    const name = cust.companyName || cust.name;
    const key = (cust.gstin || cust.mobile || name).trim().toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        key,
        customerName: name,
        gstin: cust.gstin || 'Unregistered',
        mobile: cust.mobile || '',
        invoiceCount: 0,
        openingBalance: op,
        creditLimit: cust.creditLimit,
        totalBilled: op,
        totalReceived: 0,
        balanceDue: op,
        bucket0to30: 0,
        bucket31to60: 0,
        bucket61to90: 0,
        bucket90Plus: op > 0 ? op : 0,
      });
    }
  });

  invoices
    .filter((inv) => inv.status !== 'cancelled' && inv.status !== 'draft')
    .forEach((inv) => {
      const custRecord = findCustomer(inv);
      const opBal = roundCurrency(Number(custRecord?.openingBalance ?? inv.customer.openingBalance) || 0);
      const name = inv.customer.companyName || inv.customer.name;
      const key = (inv.customer.gstin || inv.customer.mobile || name).trim().toLowerCase();
      const existing = map.get(key) || {
        key,
        customerName: name,
        gstin: inv.customer.gstin || 'Unregistered',
        mobile: inv.customer.mobile || '',
        invoiceCount: 0,
        openingBalance: opBal,
        creditLimit: custRecord?.creditLimit ?? inv.customer.creditLimit,
        totalBilled: opBal,
        totalReceived: 0,
        balanceDue: opBal,
        bucket0to30: 0,
        bucket31to60: 0,
        bucket61to90: 0,
        bucket90Plus: opBal > 0 ? opBal : 0,
      };
      existing.invoiceCount += 1;
      existing.totalBilled = roundCurrency(existing.totalBilled + inv.totalAmount);
      existing.totalReceived = roundCurrency(existing.totalReceived + inv.advanceReceived);
      const due = roundCurrency(inv.balanceDue);
      existing.balanceDue = roundCurrency(existing.balanceDue + due);
      if (due > 0) {
        const d = parseBusinessDate(inv.date);
        const ageDays = d ? Math.max(0, Math.floor((nowMs - d.getTime()) / 86400000)) : 0;
        if (ageDays <= 30) existing.bucket0to30 = roundCurrency(existing.bucket0to30 + due);
        else if (ageDays <= 60) existing.bucket31to60 = roundCurrency(existing.bucket31to60 + due);
        else if (ageDays <= 90) existing.bucket61to90 = roundCurrency(existing.bucket61to90 + due);
        else existing.bucket90Plus = roundCurrency(existing.bucket90Plus + due);
      }
      map.set(key, existing);
    });

  // Deduct unapplied customer advances stored on CustomerReceipts
  receipts.forEach((r) => {
    const unapplied = roundCurrency(Number(r.unappliedAmount) || 0);
    if (unapplied <= 0) return;
    const key = (r.customerGstin || r.customerName).trim().toLowerCase();
    const row = Array.from(map.values()).find(
      (entry) => entry.key === key || entry.customerName.toLowerCase() === r.customerName.toLowerCase()
    );
    if (row) {
      row.totalReceived = roundCurrency(row.totalReceived + unapplied);
      row.balanceDue = roundCurrency(row.balanceDue - unapplied);
    }
  });

  return Array.from(map.values()).sort((a, b) => b.balanceDue - a.balanceDue);
}

function escapeCsvCell(val: string | number | boolean | undefined): string {
  const str = val === undefined || val === null ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsvFile(headers: string[], rows: (string | number)[][], filename: string): void {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  // UTF-8 BOM ensures Excel opens ₹ and Indian characters cleanly
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportGstr1Csv(rows: Gstr1SalesRow[], periodLabel: string): void {
  downloadCsvFile(
    [
      'Invoice Date',
      'Invoice Number',
      'Buyer / Company',
      'Buyer GSTIN',
      'Supply Type',
      'Place of Supply',
      'Reverse Charge',
      'Taxable Value (INR)',
      'GST Rate (%)',
      'CGST (INR)',
      'SGST (INR)',
      'IGST (INR)',
      'Round Off (INR)',
      'Invoice Total (INR)',
      'Payments Received (INR)',
      'Balance Due (INR)',
      'E-Way Bill No.',
      'IRN',
      'E-Invoice Status',
      'Status',
    ],
    rows.map((r) => [
      dateStringToIso(r.invoiceDate) || r.invoiceDate,
      r.invoiceNumber,
      r.buyerName,
      r.gstin,
      r.supplyCategory,
      r.placeOfSupply,
      r.reverseCharge,
      r.taxableValue.toFixed(2),
      r.gstRate,
      r.cgst.toFixed(2),
      r.sgst.toFixed(2),
      r.igst.toFixed(2),
      r.roundOff.toFixed(2),
      r.invoiceTotal.toFixed(2),
      r.received.toFixed(2),
      r.balanceDue.toFixed(2),
      r.eWayBillNumber,
      r.irn,
      r.eInvoiceStatus,
      r.status.toUpperCase(),
    ]),
    `GSTR1_Sales_Register_${periodLabel.replace(/[^A-Za-z0-9_-]/g, '_')}.csv`
  );
}

export function exportHsnSummaryCsv(rows: HsnSummaryRow[], periodLabel: string): void {
  downloadCsvFile(
    [
      'HSN / SAC',
      'Description',
      'UQC',
      'Total Qty',
      'Total Area (Sq.Ft)',
      'Taxable Value (INR)',
      'CGST (INR)',
      'SGST (INR)',
      'IGST (INR)',
      'Total Tax (INR)',
      'Total Value (INR)',
    ],
    rows.map((r) => [
      r.hsnCode,
      r.description,
      r.uqc,
      r.totalQuantity,
      r.totalAreaSqFt.toFixed(2),
      r.taxableValue.toFixed(2),
      r.cgst.toFixed(2),
      r.sgst.toFixed(2),
      r.igst.toFixed(2),
      r.totalTax.toFixed(2),
      r.totalValue.toFixed(2),
    ]),
    `GSTR1_HSN_Table12_Summary_${periodLabel.replace(/[^A-Za-z0-9_-]/g, '_')}.csv`
  );
}

export function isPurchaseBillItcMatched(p: PurchaseEntry): boolean {
  if (!p.itcEligible) return false;
  if (!p.gstr2bStatus || p.gstr2bStatus === 'matched_2b') return p.gstr2bStatus === 'matched_2b';
  return false;
}

export function exportPurchaseItcCsv(purchases: PurchaseEntry[], periodLabel: string): void {
  const statusLabels: Record<string, string> = {
    pending_verification: 'Pending Verification',
    matched_2b: 'Matched in GSTR-2B',
    mismatch_missing: 'Mismatch / Missing in 2B',
    ineligible_17_5: 'Ineligible / Blocked u/s 17(5)',
  };
  downloadCsvFile(
    [
      'Bill Date',
      'Bill / Invoice No.',
      'Vendor Name',
      'Vendor GSTIN',
      'Place of Supply',
      'HSN / SAC',
      'Category',
      'Taxable Value (INR)',
      'GST Rate (%)',
      'CGST ITC (INR)',
      'SGST ITC (INR)',
      'IGST ITC (INR)',
      'Total Bill (INR)',
      'ITC Eligible',
      'GSTR-2B Status',
      'Paid Amount (INR)',
      'Vendor Balance Due (INR)',
      'Payment Status',
      'Notes',
    ],
    purchases.map((p) => {
      const paid = roundCurrency(p.paidAmount || 0);
      const due = Math.max(0, roundCurrency(p.totalAmount - paid));
      return [
        p.billDate,
        p.billNumber,
        p.vendorName,
        p.vendorGstin || 'URP',
        p.placeOfSupply || '',
        p.items && p.items.length > 1
          ? Array.from(new Set(p.items.map((it) => it.hsnCode))).join('; ')
          : p.hsnCode,
        p.category,
        p.taxableAmount.toFixed(2),
        p.items && p.items.length > 1 ? 'Mixed' : p.gstRate,
        p.cgst.toFixed(2),
        p.sgst.toFixed(2),
        p.igst.toFixed(2),
        p.totalAmount.toFixed(2),
        p.itcEligible ? 'Yes' : 'No (Blocked)',
        statusLabels[p.gstr2bStatus || 'pending_verification'] || 'Pending Verification',
        paid.toFixed(2),
        due.toFixed(2),
        (p.paymentStatus || (due <= 0 ? 'paid' : paid > 0 ? 'partially_paid' : 'unpaid')).toUpperCase(),
        p.notes || '',
      ];
    }),
    `Purchase_ITC_Register_${periodLabel.replace(/[^A-Za-z0-9_-]/g, '_')}.csv`
  );
}

export function exportReceiptsCsv(rows: ReceiptRegisterRow[], periodLabel: string): void {
  downloadCsvFile(
    ['Receipt Date', 'Invoice No.', 'Party Name', 'Payment Mode', 'Reference / UTR', 'Notes', 'Amount (INR)'],
    rows.map((r) => [
      r.paymentDate,
      r.invoiceNumber,
      r.customerName,
      r.mode,
      r.refNo,
      r.notes,
      r.amount.toFixed(2),
    ]),
    `Payment_Receipts_${periodLabel.replace(/[^A-Za-z0-9_-]/g, '_')}.csv`
  );
}

export function exportReceivablesCsv(rows: PartyReceivableRow[], periodLabel: string): void {
  downloadCsvFile(
    [
      'Party / Company Name',
      'GSTIN',
      'Mobile',
      'Invoices Count',
      'Opening Balance (INR)',
      'Total Billed Incl. Opening (INR)',
      'Total Received (INR)',
      'Balance Due (INR)',
      'Credit Limit (INR)',
      '0-30 Days (INR)',
      '31-60 Days (INR)',
      '61-90 Days (INR)',
      '90+ Days (INR)',
    ],
    rows.map((r) => [
      r.customerName,
      r.gstin,
      r.mobile,
      r.invoiceCount,
      r.openingBalance.toFixed(2),
      r.totalBilled.toFixed(2),
      r.totalReceived.toFixed(2),
      r.balanceDue.toFixed(2),
      r.creditLimit !== undefined ? r.creditLimit.toFixed(2) : '',
      r.bucket0to30.toFixed(2),
      r.bucket31to60.toFixed(2),
      r.bucket61to90.toFixed(2),
      r.bucket90Plus.toFixed(2),
    ]),
    `Party_Receivables_Ageing_${periodLabel.replace(/[^A-Za-z0-9_-]/g, '_')}.csv`
  );
}

export function exportRateWiseGstCsv(rows: RateWiseGstRow[], periodLabel: string): void {
  downloadCsvFile(
    ['GST Rate (%)', 'Category', 'Invoice Count', 'Taxable Value (INR)', 'CGST (INR)', 'SGST (INR)', 'IGST (INR)', 'Total Tax (INR)'],
    rows.map((r) => [
      r.gstRate,
      r.taxCategory,
      r.invoiceCount,
      r.taxableValue.toFixed(2),
      r.cgst.toFixed(2),
      r.sgst.toFixed(2),
      r.igst.toFixed(2),
      r.totalTax.toFixed(2),
    ]),
    `Rate_Wise_GST_${periodLabel.replace(/[^A-Za-z0-9_-]/g, '_')}.csv`
  );
}

export function exportCreditDebitNotesCsv(notes: CreditDebitNote[], periodLabel: string): void {
  downloadCsvFile(
    ['Note No.', 'Type', 'Note Date', 'Orig Invoice #', 'Orig Date', 'Customer', 'GSTIN', 'POS', 'HSN', 'Reason', 'Taxable', 'GST %', 'CGST', 'SGST', 'IGST', 'Total', 'Status'],
    notes.map((n) => [
      n.noteNumber,
      n.type.toUpperCase(),
      n.noteDate,
      n.originalInvoiceNumber,
      n.originalInvoiceDate,
      n.customerName,
      n.customerGstin || 'URP',
      n.placeOfSupply || '',
      n.hsnCode,
      n.reason,
      n.taxableAmount.toFixed(2),
      n.gstRate,
      n.cgst.toFixed(2),
      n.sgst.toFixed(2),
      n.igst.toFixed(2),
      n.totalAmount.toFixed(2),
      n.status,
    ]),
    `Credit_Debit_Notes_${periodLabel.replace(/[^A-Za-z0-9_-]/g, '_')}.csv`
  );
}

export function exportEwayBillRegisterCsv(invoices: Invoice[], periodLabel: string): void {
  const withEwb = invoices.filter((i) => Boolean(i.eWayBillNumber || i.vehicleNumber) && i.status !== 'draft');
  downloadCsvFile(
    ['Invoice #', 'Invoice Date', 'Party', 'E-Way Bill No.', 'EWB Date', 'Valid Upto', 'Part Mode', 'Sub-Supply', 'Transport Mode', 'Vehicle No.', 'Distance (km)', 'Transporter ID', 'Total Value (INR)', 'Status'],
    withEwb.map((i) => [
      i.invoiceNumber,
      i.date,
      i.customer.companyName || i.customer.name,
      i.eWayBillNumber || 'Pending EBN',
      i.eWayBillDate || '',
      i.eWayBillValidUpto || '',
      i.eWayBillPartMode || 'combined',
      i.eWayBillSubSupplyType || 'supply',
      i.transportMode || 'Road',
      i.vehicleNumber || '',
      i.eWayBillDistanceKm || '',
      i.transporterId || '',
      i.totalAmount.toFixed(2),
      i.status,
    ]),
    `EWay_Bill_Register_${periodLabel.replace(/[^A-Za-z0-9_-]/g, '_')}.csv`
  );
}

export function exportAuditLogCsv(logs: AuditEvent[], periodLabel: string): void {
  downloadCsvFile(
    ['Timestamp', 'Entity Type', 'Entity Label', 'Action', 'Details'],
    logs.map((l) => [l.timestamp, l.entityType, l.entityLabel, l.action, l.details]),
    `Audit_Trail_${periodLabel.replace(/[^A-Za-z0-9_-]/g, '_')}.csv`
  );
}

export function generateCaAuditReportHtml(params: {
  profile: BusinessProfile;
  periodLabel: string;
  salesRows: Gstr1SalesRow[];
  hsnRows: HsnSummaryRow[];
  purchases: PurchaseEntry[];
  receiptRows: ReceiptRegisterRow[];
  receivableRows: PartyReceivableRow[];
}): string {
  const { profile, periodLabel, salesRows, hsnRows, purchases, receiptRows, receivableRows } = params;

  const outTaxable = roundCurrency(salesRows.reduce((s, r) => s + r.taxableValue, 0));
  const outCgst = roundCurrency(salesRows.reduce((s, r) => s + r.cgst, 0));
  const outSgst = roundCurrency(salesRows.reduce((s, r) => s + r.sgst, 0));
  const outIgst = roundCurrency(salesRows.reduce((s, r) => s + r.igst, 0));
  const outTotal = roundCurrency(salesRows.reduce((s, r) => s + r.invoiceTotal, 0));

  const eligiblePurchases = purchases.filter((p) => p.itcEligible);
  const inTaxable = roundCurrency(purchases.reduce((s, p) => s + p.taxableAmount, 0));
  const inCgst = roundCurrency(eligiblePurchases.reduce((s, p) => s + p.cgst, 0));
  const inSgst = roundCurrency(eligiblePurchases.reduce((s, p) => s + p.sgst, 0));
  const inIgst = roundCurrency(eligiblePurchases.reduce((s, p) => s + p.igst, 0));
  const inTotal = roundCurrency(purchases.reduce((s, p) => s + p.totalAmount, 0));

  const netCgst = roundCurrency(outCgst - inCgst);
  const netSgst = roundCurrency(outSgst - inSgst);
  const netIgst = roundCurrency(outIgst - inIgst);
  const netTotalGst = roundCurrency(netCgst + netSgst + netIgst);

  const totalCollected = roundCurrency(receiptRows.reduce((s, r) => s + r.amount, 0));
  const totalOutstanding = roundCurrency(receivableRows.reduce((s, r) => s + r.balanceDue, 0));
  const docTitle = buildDocumentBaseTitle(profile.shopName, `CA_GST_Audit_${periodLabel}`);

  return `<!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${docTitle}</title>
    <style>
      @page { size: A4; margin: 12mm; }
      @media print { * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } body { padding: 0; } }
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 18px; font-size: 11px; line-height: 1.4; background: #fff; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
      th, td { border: 1px solid #cbd5e1; padding: 5px 8px; }
      th { background: #0f172a; color: #fff; font-size: 10px; text-transform: uppercase; text-align: left; }
      .right { text-align: right; font-family: monospace; }
      .card-grid { display: flex; gap: 10px; margin-bottom: 14px; }
      .card { flex: 1; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; }
      .h { font-size: 12px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; margin: 12px 0 6px; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 3px; }
    </style>
  </head>
  <body>
    <div style="display:flex; justify-content:space-between; border-bottom:2px solid #0f172a; padding-bottom:10px; margin-bottom:14px;">
      <div>
        <div style="font-size:17px; font-weight:800;">${profile.shopName} — CA GST Audit Summary</div>
        <div style="color:#475569;">GSTIN: <strong>${profile.gstin || 'Not Set'}</strong> • ${profile.city || ''}, ${profile.state || ''}</div>
      </div>
      <div style="text-align:right; font-family:monospace;">
        <div style="background:#1e3a8a; color:#fff; padding:3px 8px; border-radius:4px; font-weight:700; display:inline-block;">PERIOD: ${periodLabel}</div>
        <div style="margin-top:4px; color:#475569;">Generated: ${new Date().toLocaleDateString('en-GB')}</div>
      </div>
    </div>

    <div class="card-grid">
      <div class="card"><div style="font-size:9.5px;color:#64748b;">OUTWARD SALES (TAXABLE)</div><div style="font-size:14px;font-weight:800;">₹${outTaxable.toLocaleString('en-IN')}</div><div>Gross: ₹${outTotal.toLocaleString('en-IN')} (${salesRows.length} inv)</div></div>
      <div class="card"><div style="font-size:9.5px;color:#64748b;">PURCHASES (TAXABLE)</div><div style="font-size:14px;font-weight:800;">₹${inTaxable.toLocaleString('en-IN')}</div><div>Gross: ₹${inTotal.toLocaleString('en-IN')} (${purchases.length} bills)</div></div>
      <div class="card"><div style="font-size:9.5px;color:#64748b;">NET GST LIABILITY (GSTR-3B)</div><div style="font-size:14px;font-weight:800;color:${netTotalGst >= 0 ? '#b45309' : '#047857'};">₹${netTotalGst.toLocaleString('en-IN')}</div><div>Out ₹${(outCgst + outSgst + outIgst).toLocaleString('en-IN')} - ITC ₹${(inCgst + inSgst + inIgst).toLocaleString('en-IN')}</div></div>
      <div class="card"><div style="font-size:9.5px;color:#64748b;">RECEIPTS / RECEIVABLES</div><div style="font-size:14px;font-weight:800;color:#047857;">₹${totalCollected.toLocaleString('en-IN')}</div><div>Due: ₹${totalOutstanding.toLocaleString('en-IN')}</div></div>
    </div>

    <div class="h">1. GSTR-3B Output Tax vs Eligible Input Tax Credit (ITC)</div>
    <table>
      <thead><tr><th>Tax Head</th><th class="right">Output Tax (Sales)</th><th class="right">Eligible Input ITC (Purchases)</th><th class="right">Net Payable / (Credit)</th></tr></thead>
      <tbody>
        <tr><td>CGST</td><td class="right">₹${outCgst.toLocaleString('en-IN')}</td><td class="right">₹${inCgst.toLocaleString('en-IN')}</td><td class="right" style="font-weight:700;">₹${netCgst.toLocaleString('en-IN')}</td></tr>
        <tr><td>SGST</td><td class="right">₹${outSgst.toLocaleString('en-IN')}</td><td class="right">₹${inSgst.toLocaleString('en-IN')}</td><td class="right" style="font-weight:700;">₹${netSgst.toLocaleString('en-IN')}</td></tr>
        <tr><td>IGST</td><td class="right">₹${outIgst.toLocaleString('en-IN')}</td><td class="right">₹${inIgst.toLocaleString('en-IN')}</td><td class="right" style="font-weight:700;">₹${netIgst.toLocaleString('en-IN')}</td></tr>
        <tr style="background:#f1f5f9;font-weight:800;"><td>Total GST</td><td class="right">₹${(outCgst + outSgst + outIgst).toLocaleString('en-IN')}</td><td class="right">₹${(inCgst + inSgst + inIgst).toLocaleString('en-IN')}</td><td class="right">₹${netTotalGst.toLocaleString('en-IN')}</td></tr>
      </tbody>
    </table>

    <div class="h">2. HSN / SAC Outward Summary (GSTR-1 Table 12)</div>
    <table>
      <thead><tr><th>HSN / SAC</th><th>Description</th><th class="right">Qty</th><th class="right">Taxable</th><th class="right">CGST</th><th class="right">SGST</th><th class="right">IGST</th><th class="right">Total Tax</th></tr></thead>
      <tbody>
        ${
          hsnRows.length === 0
            ? '<tr><td colspan="8" style="text-align:center;color:#64748b;">No outward invoices in selected period.</td></tr>'
            : hsnRows
                .map(
                  (r) => `<tr><td><strong>${r.hsnCode}</strong></td><td>${r.description}</td><td class="right">${r.totalQuantity}</td><td class="right">₹${r.taxableValue.toLocaleString('en-IN')}</td><td class="right">₹${r.cgst.toLocaleString('en-IN')}</td><td class="right">₹${r.sgst.toLocaleString('en-IN')}</td><td class="right">₹${r.igst.toLocaleString('en-IN')}</td><td class="right">₹${r.totalTax.toLocaleString('en-IN')}</td></tr>`
                )
                .join('')
        }
      </tbody>
    </table>

    <div class="h">3. Sales Register (${salesRows.length} Invoices)</div>
    <table>
      <thead><tr><th>Date</th><th>Invoice #</th><th>Buyer</th><th>GSTIN</th><th>POS</th><th class="right">Taxable</th><th class="right">Tax</th><th class="right">Total</th></tr></thead>
      <tbody>
        ${
          salesRows.length === 0
            ? '<tr><td colspan="8" style="text-align:center;color:#64748b;">No invoices in selected period.</td></tr>'
            : salesRows
                .map(
                  (r) => `<tr><td>${r.invoiceDate}</td><td><strong>${r.invoiceNumber}</strong></td><td>${r.buyerName}</td><td>${r.gstin}</td><td>${r.placeOfSupply}</td><td class="right">₹${r.taxableValue.toLocaleString('en-IN')}</td><td class="right">₹${(r.cgst + r.sgst + r.igst).toLocaleString('en-IN')}</td><td class="right">₹${r.invoiceTotal.toLocaleString('en-IN')}</td></tr>`
                )
                .join('')
        }
      </tbody>
    </table>
  </body>
  </html>`;
}

export function exportEInvoicesCsv(invoices: Invoice[], periodLabel: string): void {
  const rows = invoices
    .filter((i) => i.irn || i.eInvoiceStatus === 'generated' || i.eInvoiceStatus === 'pending' || i.eInvoiceStatus === 'failed')
    .map((i) => [
      dateStringToIso(i.date) || i.date,
      i.invoiceNumber,
      i.customer.companyName || i.customer.name,
      i.customer.gstin || 'URP',
      i.totalAmount.toFixed(2),
      i.eInvoiceStatus || (i.irn ? 'generated' : 'pending'),
      i.irn || '',
      i.ackNo || '',
      i.ackDate || '',
    ]);
  downloadCsvFile(
    ['Invoice Date', 'Invoice No.', 'Buyer', 'Buyer GSTIN', 'Invoice Total (INR)', 'E-Invoice Status', 'IRN', 'Ack No.', 'Ack Date'],
    rows,
    `EInvoice_Register_${periodLabel.replace(/[^A-Za-z0-9_-]/g, '_')}`
  );
}

export function exportExpensesDayBookCsv(expenses: ExpenseEntry[], periodLabel: string): void {
  downloadCsvFile(
    ['Date', 'Category', 'Description', 'Payee', 'Mode', 'Ref No.', 'Amount (INR)', 'Notes'],
    expenses.map((e) => [
      dateStringToIso(e.expenseDate) || e.expenseDate,
      e.category,
      e.description,
      e.payeeName || '',
      e.paymentMode,
      e.refNo || '',
      e.amount.toFixed(2),
      e.notes || '',
    ]),
    `Expenses_DayBook_${periodLabel.replace(/[^A-Za-z0-9_-]/g, '_')}`
  );
}

/**
 * Parses common Indian bank statement CSV rows (`Date, Description/Narration, Ref, Debit, Credit`)
 * into normalized BankTransaction records for Bank Reconciliation.
 */
export function parseBankStatementCsv(csvText: string): BankTransaction[] {
  const lines = (csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]).map((h) => h.toLowerCase());
  const dateIdx = Math.max(0, headers.findIndex((h) => h.includes('date')));
  const descIdx = Math.max(1, headers.findIndex((h) => h.includes('desc') || h.includes('narr') || h.includes('partic')));
  const refIdx = headers.findIndex((h) => h.includes('ref') || h.includes('utr') || h.includes('chq'));
  const debitIdx = headers.findIndex((h) => h.includes('debit') || h.includes('withdraw') || /\bdr\b/.test(h));
  const creditIdx = headers.findIndex((h) => h.includes('credit') || h.includes('deposit') || /\bcr\b/.test(h));
  const amtIdx = headers.findIndex((h) => h === 'amount' || h.includes('amt'));

  const cleanNum = (s?: string) => Math.max(0, parseFloat((s || '0').replace(/[^0-9.-]/g, '')) || 0);

  return lines.slice(1).map((line, idx) => {
    const cols = splitLine(line);
    const debit = debitIdx >= 0 ? cleanNum(cols[debitIdx]) : 0;
    const credit = creditIdx >= 0 ? cleanNum(cols[creditIdx]) : amtIdx >= 0 ? cleanNum(cols[amtIdx]) : 0;
    return {
      id: `bnk-${Date.now()}-${idx}`,
      txnDate: cols[dateIdx] || '',
      description: cols[descIdx] || 'Bank Entry',
      refNo: refIdx >= 0 ? cols[refIdx] || undefined : undefined,
      creditAmount: roundCurrency(credit),
      debitAmount: roundCurrency(debit),
      reconciliationStatus: 'unmatched',
    };
  });
}
