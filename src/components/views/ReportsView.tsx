import React, { useMemo, useState } from 'react';
import {
  AuditEvent,
  BusinessProfile,
  CreditDebitNote,
  Invoice,
  PurchaseCategory,
  PurchaseEntry,
} from '../../types';
import { formatINR, roundCurrency } from '../../utils/calculations';
import { COMMON_HSN_CODES, parseGstinStructure, PLACE_OF_SUPPLY_OPTIONS, resolvePlaceOfSupply } from '../../utils/gstLookup';
import {
  buildGstr1SalesRows,
  buildHsnSummaryRows,
  buildPartyReceivableRows,
  buildRateWiseGstRows,
  buildReceiptRegisterRows,
  exportAuditLogCsv,
  exportCreditDebitNotesCsv,
  exportEwayBillRegisterCsv,
  exportGstr1Csv,
  exportHsnSummaryCsv,
  exportPurchaseItcCsv,
  exportRateWiseGstCsv,
  exportReceiptsCsv,
  exportReceivablesCsv,
  generateCaAuditReportHtml,
  getPeriodRange,
  isDateInRange,
  ReportPeriodPreset,
} from '../../utils/caReports';
import { printDocument } from '../../utils/printDocument';
import { downloadPdfFile, generatePdfFileFromHtml } from '../../utils/pdfShare';
import {
  FileSpreadsheet,
  Download,
  Printer,
  Plus,
  Trash2,
  Edit2,
  TrendingUp,
  ArrowDownLeft,
  ArrowUpRight,
  Receipt,
  CreditCard,
  Loader2,
  CheckCircle2,
  Calendar,
} from 'lucide-react';

interface ReportsViewProps {
  invoices: Invoice[];
  purchases: PurchaseEntry[];
  notes?: CreditDebitNote[];
  auditLogs?: AuditEvent[];
  businessProfile: BusinessProfile;
  gstRate?: number;
  hsnCode?: string;
  onAddPurchase: (entry: PurchaseEntry) => void;
  onUpdatePurchase: (entry: PurchaseEntry) => void;
  onDeletePurchase: (id: string) => void;
}

type ReportTab = 'gstr1' | 'hsn' | 'purchases' | 'receipts' | 'notes_ewb';

const PURCHASE_CATEGORIES: PurchaseCategory[] = [
  'Profiles & Extrusions',
  'Glass & Glazing',
  'Hardware & Mesh',
  'Freight & Services',
  'Consumables & Tools',
  'Other',
];

export const ReportsView: React.FC<ReportsViewProps> = ({
  invoices,
  purchases,
  notes = [],
  auditLogs = [],
  businessProfile,
  gstRate = 18,
  hsnCode = '39252000',
  onAddPurchase,
  onUpdatePurchase,
  onDeletePurchase,
}) => {
  const [activeTab, setActiveTab] = useState<ReportTab>('gstr1');
  const [periodPreset, setPeriodPreset] = useState<ReportPeriodPreset>('fy');
  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [customEnd, setCustomEnd] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Purchase / Vendor ITC form states
  const [showPurchaseForm, setShowPurchaseForm] = useState(false);
  const [editingPurchaseId, setEditingPurchaseId] = useState<string | null>(null);
  const [billNumber, setBillNumber] = useState('');
  const [billDate, setBillDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [vendorName, setVendorName] = useState('');
  const [vendorGstin, setVendorGstin] = useState('');
  const [purchasePos, setPurchasePos] = useState('');
  const [purchaseHsn, setPurchaseHsn] = useState('39162099');
  const [purchaseCategory, setPurchaseCategory] = useState<PurchaseCategory>('Profiles & Extrusions');
  const [taxableInput, setTaxableInput] = useState('');
  const [purchaseGstRate, setPurchaseGstRate] = useState<number>(18);
  const [itcEligible, setItcEligible] = useState<boolean>(true);
  const [purchaseNotes, setPurchaseNotes] = useState('');

  const range = useMemo(
    () => getPeriodRange(periodPreset, customStart, customEnd),
    [periodPreset, customStart, customEnd]
  );

  const filteredInvoices = useMemo(
    () => invoices.filter((inv) => isDateInRange(inv.date, range)),
    [invoices, range]
  );

  const filteredPurchases = useMemo(
    () => purchases.filter((p) => isDateInRange(p.billDate, range)),
    [purchases, range]
  );

  const salesRows = useMemo(
    () => buildGstr1SalesRows(filteredInvoices, businessProfile, gstRate),
    [filteredInvoices, businessProfile, gstRate]
  );

  const hsnRows = useMemo(
    () => buildHsnSummaryRows(filteredInvoices, businessProfile, gstRate, hsnCode),
    [filteredInvoices, businessProfile, gstRate, hsnCode]
  );

  const receiptRows = useMemo(
    () => buildReceiptRegisterRows(invoices, range),
    [invoices, range]
  );

  const receivableRows = useMemo(
    () => buildPartyReceivableRows(filteredInvoices),
    [filteredInvoices]
  );

  const rateWiseRows = useMemo(() => buildRateWiseGstRows(salesRows), [salesRows]);

  const filteredNotes = useMemo(
    () => notes.filter((n) => n.status !== 'cancelled' && isDateInRange(n.noteDate, range)),
    [notes, range]
  );

  const ewbInvoices = useMemo(
    () => filteredInvoices.filter((i) => i.status !== 'draft' && (i.eWayBillNumber || i.vehicleNumber)),
    [filteredInvoices]
  );

  const noteDeltaTaxable = filteredNotes.reduce(
    (s, n) => s + (n.type === 'credit' ? -n.taxableAmount : n.taxableAmount),
    0
  );
  const noteDeltaCgst = filteredNotes.reduce(
    (s, n) => s + (n.type === 'credit' ? -n.cgst : n.cgst),
    0
  );
  const noteDeltaSgst = filteredNotes.reduce(
    (s, n) => s + (n.type === 'credit' ? -n.sgst : n.sgst),
    0
  );
  const noteDeltaIgst = filteredNotes.reduce(
    (s, n) => s + (n.type === 'credit' ? -n.igst : n.igst),
    0
  );

  // Aggregate KPI Totals (Sales adjusted for Credit/Debit Notes)
  const outTaxable = roundCurrency(salesRows.reduce((s, r) => s + r.taxableValue, 0) + noteDeltaTaxable);
  const outCgst = roundCurrency(salesRows.reduce((s, r) => s + r.cgst, 0) + noteDeltaCgst);
  const outSgst = roundCurrency(salesRows.reduce((s, r) => s + r.sgst, 0) + noteDeltaSgst);
  const outIgst = roundCurrency(salesRows.reduce((s, r) => s + r.igst, 0) + noteDeltaIgst);
  const outTaxTotal = roundCurrency(outCgst + outSgst + outIgst);
  const outGross = roundCurrency(
    salesRows.reduce((s, r) => s + r.invoiceTotal, 0) +
      filteredNotes.reduce((s, n) => s + (n.type === 'credit' ? -n.totalAmount : n.totalAmount), 0)
  );

  const eligiblePurchases = filteredPurchases.filter((p) => p.itcEligible);
  const inTaxable = roundCurrency(filteredPurchases.reduce((s, p) => s + p.taxableAmount, 0));
  const inCgst = roundCurrency(eligiblePurchases.reduce((s, p) => s + p.cgst, 0));
  const inSgst = roundCurrency(eligiblePurchases.reduce((s, p) => s + p.sgst, 0));
  const inIgst = roundCurrency(eligiblePurchases.reduce((s, p) => s + p.igst, 0));
  const inItcTotal = roundCurrency(inCgst + inSgst + inIgst);

  const netCgst = roundCurrency(outCgst - inCgst);
  const netSgst = roundCurrency(outSgst - inSgst);
  const netIgst = roundCurrency(outIgst - inIgst);
  const netGstPayable = roundCurrency(netCgst + netSgst + netIgst);

  const totalCollected = roundCurrency(receiptRows.reduce((s, r) => s + r.amount, 0));
  const totalBalanceDue = roundCurrency(receivableRows.reduce((s, r) => s + r.balanceDue, 0));

  const shopStateCode = (businessProfile.gstin || '').trim().slice(0, 2);
  const shopStateName = (
    businessProfile.state ||
    (businessProfile.gstin ? parseGstinStructure(businessProfile.gstin)?.stateName : '') ||
    ''
  )
    .trim()
    .toLowerCase();

  // Compute Purchase IGST vs CGST+SGST preview dynamically
  const purchaseNumericTaxable = Math.max(0, parseFloat(taxableInput) || 0);
  const purchaseVendorCode = vendorGstin.trim().slice(0, 2);
  const purchasePosCodeMatch = purchasePos.match(/\((\d{2})\)\s*$/);
  const effectiveVendorCode =
    /^\d{2}$/.test(purchaseVendorCode)
      ? purchaseVendorCode
      : purchasePosCodeMatch
      ? purchasePosCodeMatch[1]
      : '';
  const effectiveVendorState = purchasePos.replace(/\s*\(\d{2}\)\s*$/, '').trim().toLowerCase();
  const isPurchaseInterState = Boolean(
    (shopStateCode && effectiveVendorCode && shopStateCode !== effectiveVendorCode) ||
      (!effectiveVendorCode && shopStateName && effectiveVendorState && shopStateName !== effectiveVendorState)
  );
  const previewPurchaseTax = roundCurrency((purchaseNumericTaxable * purchaseGstRate) / 100);
  const previewHalfTax = roundCurrency(previewPurchaseTax / 2);
  const previewCgst = isPurchaseInterState ? 0 : previewHalfTax;
  const previewSgst = isPurchaseInterState ? 0 : roundCurrency(previewPurchaseTax - previewHalfTax);
  const previewIgst = isPurchaseInterState ? previewPurchaseTax : 0;
  const previewPurchaseTotal = roundCurrency(purchaseNumericTaxable + previewPurchaseTax);

  const resetPurchaseForm = () => {
    setEditingPurchaseId(null);
    setBillNumber('');
    setBillDate(new Date().toISOString().split('T')[0]);
    setVendorName('');
    setVendorGstin('');
    setPurchasePos(resolvePlaceOfSupply(businessProfile.state, businessProfile.gstin));
    setPurchaseHsn('39162099');
    setPurchaseCategory('Profiles & Extrusions');
    setTaxableInput('');
    setPurchaseGstRate(18);
    setItcEligible(true);
    setPurchaseNotes('');
    setShowPurchaseForm(false);
  };

  const handleEditPurchase = (entry: PurchaseEntry) => {
    setEditingPurchaseId(entry.id);
    setBillNumber(entry.billNumber);
    setBillDate(entry.billDate);
    setVendorName(entry.vendorName);
    setVendorGstin(entry.vendorGstin || '');
    setPurchasePos(entry.placeOfSupply || '');
    setPurchaseHsn(entry.hsnCode);
    setPurchaseCategory(entry.category);
    setTaxableInput(String(entry.taxableAmount));
    setPurchaseGstRate(entry.gstRate);
    setItcEligible(entry.itcEligible);
    setPurchaseNotes(entry.notes || '');
    setShowPurchaseForm(true);
  };

  const handleSavePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorName.trim() || !billNumber.trim() || purchaseNumericTaxable <= 0) {
      alert('Please enter Vendor Name, Bill Number, and Taxable Amount greater than 0.');
      return;
    }

    const entry: PurchaseEntry = {
      id: editingPurchaseId || `pur-${Date.now()}`,
      billNumber: billNumber.trim().toUpperCase(),
      billDate,
      vendorName: vendorName.trim(),
      vendorGstin: vendorGstin.trim().toUpperCase() || undefined,
      placeOfSupply:
        purchasePos.trim() ||
        resolvePlaceOfSupply(businessProfile.state, vendorGstin || businessProfile.gstin) ||
        undefined,
      hsnCode: purchaseHsn.trim() || '39162099',
      category: purchaseCategory,
      taxableAmount: roundCurrency(purchaseNumericTaxable),
      gstRate: purchaseGstRate,
      cgst: previewCgst,
      sgst: previewSgst,
      igst: previewIgst,
      totalAmount: previewPurchaseTotal,
      itcEligible,
      notes: purchaseNotes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    if (editingPurchaseId) {
      onUpdatePurchase(entry);
    } else {
      onAddPurchase(entry);
    }
    resetPurchaseForm();
  };

  const handlePrintAuditSummary = () => {
    const html = generateCaAuditReportHtml({
      profile: businessProfile,
      periodLabel: range.label,
      salesRows,
      hsnRows,
      purchases: filteredPurchases,
      receiptRows,
      receivableRows,
    });
    printDocument(html, `CA_GST_Audit_${range.label.replace(/[^A-Za-z0-9_-]/g, '_')}.html`);
  };

  const handleSaveAuditPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const html = generateCaAuditReportHtml({
        profile: businessProfile,
        periodLabel: range.label,
        salesRows,
        hsnRows,
        purchases: filteredPurchases,
        receiptRows,
        receivableRows,
      });
      const file = await generatePdfFileFromHtml(
        html,
        businessProfile.shopName,
        `CA_Audit_${range.label.replace(/[^A-Za-z0-9_-]/g, '_')}`
      );
      downloadPdfFile(file, file.name);
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="max-w-[1520px] w-full mx-auto p-6 flex flex-col gap-6">
      {/* Header & Period Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-blue-700" />
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              CA Reports, GSTR Filing &amp; Purchase ITC Ledger
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Export GSTR-1 sales, HSN Table-12 summary, Vendor Purchase Input Tax Credit (GSTR-3B net liability), and client receipts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {auditLogs.length > 0 && (
            <button
              type="button"
              onClick={() => exportAuditLogCsv(auditLogs, range.label)}
              className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              title="Download document audit trail CSV"
            >
              <Download className="w-3.5 h-3.5 text-slate-600" />
              <span>Audit Log CSV ({auditLogs.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSaveAuditPdf}
            disabled={isExportingPdf}
            className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            {isExportingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>{isExportingPdf ? 'Generating PDF...' : 'Save CA Summary PDF'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrintAuditSummary}
            className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print CA Summary</span>
          </button>
        </div>
      </div>

      {/* Period Selector Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-slate-500 uppercase mr-1 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-blue-600" />
            Period:
          </span>
          {(
            [
              ['this-month', 'This Month'],
              ['last-month', 'Last Month'],
              ['this-quarter', 'This Quarter'],
              ['fy', 'Financial Year (Apr-Mar)'],
              ['all', 'All Time'],
              ['custom', 'Custom Range'],
            ] as [ReportPeriodPreset, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPeriodPreset(id)}
              className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                periodPreset === id
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {periodPreset === 'custom' && (
          <div className="flex items-center gap-2 font-mono">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="h-8 px-2 rounded-lg border border-slate-300 bg-white text-slate-900"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="h-8 px-2 rounded-lg border border-slate-300 bg-white text-slate-900"
            />
          </div>
        )}
      </div>

      {/* KPI Strip (GSTR-3B Ready) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col gap-1">
          <span className="text-[11px] font-bold text-slate-500 uppercase flex items-center gap-1.5">
            <ArrowUpRight className="w-3.5 h-3.5 text-blue-600" />
            Outward Sales ({salesRows.length} Inv)
          </span>
          <span className="font-mono text-xl font-extrabold text-slate-900">{formatINR(outGross)}</span>
          <span className="text-[11px] text-slate-500 font-mono">
            Taxable: {formatINR(outTaxable)} • Output GST: {formatINR(outTaxTotal)}
          </span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col gap-1">
          <span className="text-[11px] font-bold text-slate-500 uppercase flex items-center gap-1.5">
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
            Input Purchases &amp; ITC ({filteredPurchases.length} Bills)
          </span>
          <span className="font-mono text-xl font-extrabold text-emerald-700">{formatINR(inItcTotal)}</span>
          <span className="text-[11px] text-slate-500 font-mono">
            Taxable: {formatINR(inTaxable)} • Eligible ITC Credit
          </span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col gap-1">
          <span className="text-[11px] font-bold text-slate-500 uppercase flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-amber-600" />
            Net GST Payable (GSTR-3B)
          </span>
          <span
            className={`font-mono text-xl font-extrabold ${
              netGstPayable >= 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {formatINR(netGstPayable)}
          </span>
          <span className="text-[11px] text-slate-500 font-mono">
            CGST {formatINR(netCgst)} • SGST {formatINR(netSgst)} • IGST {formatINR(netIgst)}
          </span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col gap-1">
          <span className="text-[11px] font-bold text-slate-500 uppercase flex items-center gap-1.5">
            <CreditCard className="w-3.5 h-3.5 text-purple-600" />
            Collections &amp; Receivables
          </span>
          <span className="font-mono text-xl font-extrabold text-blue-700">{formatINR(totalCollected)}</span>
          <span className="text-[11px] text-slate-500 font-mono">
            {receiptRows.length} Receipts • Pending Due: {formatINR(totalBalanceDue)}
          </span>
        </div>
      </div>

      {/* Return Preparation Disclaimer */}
      <div className="px-4 py-2.5 rounded-xl bg-blue-50/80 border border-blue-200 text-[11px] text-blue-900">
        <strong>GST Return Preparation Exports Only (Not a Filed Return):</strong> Verify outward tax slabs, Credit/Debit Notes, and Input Tax Credit eligibility against your portal GSTR-2B &amp; Section 16/17(5) rules with your Chartered Accountant before filing.
      </div>

      {/* Report Selector Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {(
          [
            ['gstr1', `1. GSTR-1 & Rate Breakup (${salesRows.length})`],
            ['hsn', `2. HSN / SAC Summary (${hsnRows.length})`],
            ['purchases', `3. Purchase / ITC Ledger (${filteredPurchases.length})`],
            ['receipts', `4. Receipts & Ageing (${receiptRows.length})`],
            ['notes_ewb', `5. Notes (${filteredNotes.length}) & E-Way Bills (${ewbInvoices.length})`],
          ] as [ReportTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === id
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ==================== TAB 1: GSTR-1 SALES REGISTER ==================== */}
      {activeTab === 'gstr1' && (
        <div className="space-y-6">
          {/* Rate-Wise GST Breakup Summary */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
              <div>
                <h3 className="text-sm font-bold text-slate-900">GST Rate-Wise Outward Summary (Slab Breakup)</h3>
                <p className="text-[11px] text-slate-500">Taxable value, CGST, SGST, IGST grouped by GST rate for {range.label}</p>
              </div>
              <button
                type="button"
                onClick={() => exportRateWiseGstCsv(rateWiseRows, range.label)}
                className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Rate-Wise CSV</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 uppercase text-[10.5px] font-bold border-b border-slate-200">
                    <th className="py-2 px-4">GST Slab</th>
                    <th className="py-2 px-3">Tax Category</th>
                    <th className="py-2 px-3 text-center">Invoices</th>
                    <th className="py-2 px-3 text-right">Taxable Value</th>
                    <th className="py-2 px-3 text-right">CGST</th>
                    <th className="py-2 px-3 text-right">SGST</th>
                    <th className="py-2 px-3 text-right">IGST</th>
                    <th className="py-2 px-4 text-right">Total Tax</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rateWiseRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-400">No outward GST slabs in {range.label}.</td>
                    </tr>
                  ) : (
                    rateWiseRows.map((rb) => (
                      <tr key={rb.gstRate} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono font-bold text-blue-700">{rb.gstRate}%</td>
                        <td className="py-2.5 px-3 text-slate-700">{rb.taxCategory}</td>
                        <td className="py-2.5 px-3 text-center font-mono">{rb.invoiceCount}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold">{formatINR(rb.taxableValue)}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatINR(rb.cgst)}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatINR(rb.sgst)}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatINR(rb.igst)}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900">{formatINR(rb.totalTax)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
            <div>
              <h3 className="text-sm font-bold text-slate-900">GSTR-1 Outward Supplies Sales Register (Rate-Split Rows)</h3>
              <p className="text-[11px] text-slate-500">
                Includes B2B / B2C classification, Place of Supply, Reverse Charge, CGST / SGST / IGST, Round Off, and E-Way Bill No.
              </p>
            </div>
            <button
              type="button"
              onClick={() => exportGstr1Csv(salesRows, range.label)}
              className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export GSTR-1 CSV</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-600 uppercase text-[10.5px] font-bold border-b border-slate-200">
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Invoice #</th>
                  <th className="py-3 px-3">Buyer / Party</th>
                  <th className="py-3 px-3">GSTIN</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Place of Supply</th>
                  <th className="py-3 px-3 text-right">Taxable</th>
                  <th className="py-3 px-3 text-right">CGST</th>
                  <th className="py-3 px-3 text-right">SGST</th>
                  <th className="py-3 px-3 text-right">IGST</th>
                  <th className="py-3 px-3 text-right">Round Off</th>
                  <th className="py-3 px-3 text-right">Total</th>
                  <th className="py-3 px-3">E-Way Bill</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salesRows.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="py-10 text-center text-slate-400">
                      No invoices found for {range.label}.
                    </td>
                  </tr>
                ) : (
                  salesRows.map((r) => (
                    <tr key={r.invoiceId} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">{r.invoiceDate}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-blue-700">{r.invoiceNumber}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{r.buyerName}</td>
                      <td className="py-2.5 px-3 font-mono">{r.gstin}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            r.supplyCategory === 'B2B'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {r.supplyCategory}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{r.placeOfSupply}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatINR(r.taxableValue)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatINR(r.cgst)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatINR(r.sgst)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatINR(r.igst)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{r.roundOff.toFixed(2)}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                        {formatINR(r.invoiceTotal)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">{r.eWayBillNumber || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      )}

      {/* ==================== TAB 2: HSN / SAC SUMMARY ==================== */}
      {activeTab === 'hsn' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
            <div>
              <h3 className="text-sm font-bold text-slate-900">HSN / SAC Wise Summary (GSTR-1 Table 12)</h3>
              <p className="text-[11px] text-slate-500">
                Aggregated by item HSN/SAC code across mixed items and freight/hoisting services (SAC 996511).
              </p>
            </div>
            <button
              type="button"
              onClick={() => exportHsnSummaryCsv(hsnRows, range.label)}
              className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export HSN Summary CSV</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-600 uppercase text-[10.5px] font-bold border-b border-slate-200">
                  <th className="py-3 px-4">HSN / SAC</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-3 text-center">UQC</th>
                  <th className="py-3 px-3 text-right">Qty</th>
                  <th className="py-3 px-3 text-right">Area (Sq.Ft)</th>
                  <th className="py-3 px-3 text-right">Taxable Value</th>
                  <th className="py-3 px-3 text-right">CGST</th>
                  <th className="py-3 px-3 text-right">SGST</th>
                  <th className="py-3 px-3 text-right">IGST</th>
                  <th className="py-3 px-4 text-right">Total Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {hsnRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-400">
                      No HSN records in {range.label}.
                    </td>
                  </tr>
                ) : (
                  hsnRows.map((r) => (
                    <tr key={r.hsnCode} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-blue-700">{r.hsnCode}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{r.description}</td>
                      <td className="py-3 px-3 text-center font-mono">{r.uqc}</td>
                      <td className="py-3 px-3 text-right font-mono font-bold">{r.totalQuantity}</td>
                      <td className="py-3 px-3 text-right font-mono">{r.totalAreaSqFt.toFixed(1)}</td>
                      <td className="py-3 px-3 text-right font-mono">{formatINR(r.taxableValue)}</td>
                      <td className="py-3 px-3 text-right font-mono">{formatINR(r.cgst)}</td>
                      <td className="py-3 px-3 text-right font-mono">{formatINR(r.sgst)}</td>
                      <td className="py-3 px-3 text-right font-mono">{formatINR(r.igst)}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {formatINR(r.totalValue)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: PURCHASE / INPUT ITC LEDGER ==================== */}
      {activeTab === 'purchases' && (
        <div className="flex flex-col gap-5">
          {/* GSTR-3B Reconciliation Banner */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10.5px] font-bold uppercase text-slate-500 block">Output GST (Sales)</span>
              <span className="font-mono text-base font-extrabold text-slate-900">{formatINR(outTaxTotal)}</span>
              <span className="text-[10.5px] text-slate-500 block mt-0.5">
                C: {formatINR(outCgst)} | S: {formatINR(outSgst)} | I: {formatINR(outIgst)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <span className="text-[10.5px] font-bold uppercase text-emerald-700 block">Eligible Input ITC</span>
              <span className="font-mono text-base font-extrabold text-emerald-800">{formatINR(inItcTotal)}</span>
              <span className="text-[10.5px] text-emerald-700 block mt-0.5">
                C: {formatINR(inCgst)} | S: {formatINR(inSgst)} | I: {formatINR(inIgst)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
              <span className="text-[10.5px] font-bold uppercase text-amber-800 block">Net GST Payable</span>
              <span className="font-mono text-base font-extrabold text-amber-900">{formatINR(netGstPayable)}</span>
              <span className="text-[10.5px] text-amber-800 block mt-0.5">
                C: {formatINR(netCgst)} | S: {formatINR(netSgst)} | I: {formatINR(netIgst)}
              </span>
            </div>
            <div className="flex flex-col justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  resetPurchaseForm();
                  setShowPurchaseForm(true);
                }}
                className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Vendor Purchase Bill</span>
              </button>
              <button
                type="button"
                onClick={() => exportPurchaseItcCsv(filteredPurchases, range.label)}
                className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Purchase ITC CSV</span>
              </button>
            </div>
          </div>

          {/* Add / Edit Vendor Purchase Bill Form */}
          {showPurchaseForm && (
            <form
              onSubmit={handleSavePurchase}
              className="bg-white rounded-2xl border-2 border-blue-200 shadow-xs p-5 flex flex-col gap-4 text-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-blue-600" />
                  <span>{editingPurchaseId ? 'Edit Vendor Purchase Bill' : 'Record Vendor Purchase Bill (Input ITC)'}</span>
                </h3>
                <button
                  type="button"
                  onClick={resetPurchaseForm}
                  className="text-slate-500 hover:text-slate-800 font-bold"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Vendor / Supplier Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Kommerling Profiles India"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold"
                    value={vendorName}
                    onChange={(e) => setVendorName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Vendor GSTIN (15-char)</label>
                  <input
                    type="text"
                    maxLength={15}
                    placeholder="e.g. 27AAACK1234F1Z5"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono font-bold uppercase text-slate-900"
                    value={vendorGstin}
                    onChange={(e) => {
                      const clean = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
                      setVendorGstin(clean);
                      if (clean.length >= 2) {
                        const pos = resolvePlaceOfSupply('', clean);
                        if (pos) setPurchasePos(pos);
                      }
                    }}
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Vendor Bill / Invoice No. *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. SUP-2026-418"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono font-bold text-slate-900"
                    value={billNumber}
                    onChange={(e) => setBillNumber(e.target.value.toUpperCase())}
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Bill Date *</label>
                  <input
                    type="date"
                    required
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-slate-900"
                    value={billDate}
                    onChange={(e) => setBillDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Category</label>
                  <select
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900"
                    value={purchaseCategory}
                    onChange={(e) => setPurchaseCategory(e.target.value as PurchaseCategory)}
                  >
                    {PURCHASE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">HSN / SAC Code</label>
                  <input
                    type="text"
                    list="purchase-hsn-list"
                    maxLength={8}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono font-bold text-slate-900"
                    value={purchaseHsn}
                    onChange={(e) => setPurchaseHsn(e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 8))}
                  />
                  <datalist id="purchase-hsn-list">
                    <option value="39162099">39162099 — uPVC Profiles / Sections</option>
                    <option value="76042990">76042990 — Aluminium Extrusions</option>
                    {COMMON_HSN_CODES.map((h) => (
                      <option key={h.code} value={h.code}>
                        {h.code} — {h.label}
                      </option>
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Place of Supply</label>
                  <select
                    className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900"
                    value={purchasePos}
                    onChange={(e) => setPurchasePos(e.target.value)}
                  >
                    <option value="">Select State...</option>
                    {PLACE_OF_SUPPLY_OPTIONS.map((o) => (
                      <option key={o.code} value={o.label}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Taxable Amount (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    placeholder="0.00"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono font-bold text-slate-900"
                    value={taxableInput}
                    onChange={(e) => setTaxableInput(e.target.value)}
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">GST Slab (%)</label>
                  <select
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono font-bold text-slate-900"
                    value={purchaseGstRate}
                    onChange={(e) => setPurchaseGstRate(parseFloat(e.target.value) || 0)}
                  >
                    <option value={0}>0% (Exempt / Unreg)</option>
                    <option value={5}>5% GST</option>
                    <option value={12}>12% GST</option>
                    <option value={18}>18% GST</option>
                    <option value={28}>28% GST</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={itcEligible}
                      onChange={(e) => setItcEligible(e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Eligible for Input Tax Credit (ITC)</span>
                  </label>
                  <span className="font-mono text-slate-600 bg-slate-100 px-2.5 py-1 rounded">
                    {isPurchaseInterState
                      ? `IGST: ${formatINR(previewIgst)}`
                      : `CGST: ${formatINR(previewCgst)} + SGST: ${formatINR(previewSgst)}`}{' '}
                    • Bill Total: <strong>{formatINR(previewPurchaseTotal)}</strong>
                  </span>
                </div>

                <button
                  type="submit"
                  className="h-9 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editingPurchaseId ? 'Update Purchase Bill' : 'Save Purchase Bill'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Purchase Register Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 uppercase text-[10.5px] font-bold border-b border-slate-200">
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Bill No.</th>
                    <th className="py-3 px-3">Vendor</th>
                    <th className="py-3 px-3">GSTIN</th>
                    <th className="py-3 px-3">HSN</th>
                    <th className="py-3 px-3 text-right">Taxable</th>
                    <th className="py-3 px-3 text-right">CGST</th>
                    <th className="py-3 px-3 text-right">SGST</th>
                    <th className="py-3 px-3 text-right">IGST</th>
                    <th className="py-3 px-3 text-right">Total</th>
                    <th className="py-3 px-3 text-center">ITC</th>
                    <th className="py-3 px-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPurchases.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="py-10 text-center text-slate-400">
                        No vendor purchase / ITC bills recorded for {range.label}. Click &quot;Add Vendor Purchase Bill&quot; above.
                      </td>
                    </tr>
                  ) : (
                    filteredPurchases.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap">{p.billDate}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-blue-700">{p.billNumber}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          <div>{p.vendorName}</div>
                          <div className="text-[10px] text-slate-500">{p.category}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono">{p.vendorGstin || 'URP'}</td>
                        <td className="py-2.5 px-3 font-mono">{p.hsnCode}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatINR(p.taxableAmount)}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatINR(p.cgst)}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatINR(p.sgst)}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatINR(p.igst)}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                          {formatINR(p.totalAmount)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              p.itcEligible
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {p.itcEligible ? 'Eligible' : 'Blocked'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditPurchase(p)}
                              className="p-1 text-slate-400 hover:text-blue-700 cursor-pointer"
                              title="Edit purchase bill"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeletePurchase(p.id)}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              title="Delete purchase bill"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: PAYMENT RECEIPTS & RECEIVABLES ==================== */}
      {activeTab === 'receipts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Payment Receipts Ledger */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Payment Receipts Register</h3>
                <p className="text-[11px] text-slate-500">All UPI / NEFT / Cash / Cheque receipts in {range.label}</p>
              </div>
              <button
                type="button"
                onClick={() => exportReceiptsCsv(receiptRows, range.label)}
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 uppercase text-[10.5px] font-bold border-b border-slate-200">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Invoice</th>
                    <th className="py-2.5 px-3">Party</th>
                    <th className="py-2.5 px-3">Mode</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receiptRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        No receipts recorded in {range.label}.
                      </td>
                    </tr>
                  ) : (
                    receiptRows.map((r) => (
                      <tr key={r.paymentId} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap">{r.paymentDate}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-blue-700">{r.invoiceNumber}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{r.customerName}</td>
                        <td className="py-2.5 px-3 font-mono">{r.mode}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                          {formatINR(r.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Party-Wise Outstanding Receivables */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Party-Wise Billing &amp; Receivables</h3>
                <p className="text-[11px] text-slate-500">Customer balances across invoices in {range.label}</p>
              </div>
              <button
                type="button"
                onClick={() => exportReceivablesCsv(receivableRows, range.label)}
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 uppercase text-[10.5px] font-bold border-b border-slate-200">
                    <th className="py-2.5 px-3">Customer / Party</th>
                    <th className="py-2.5 px-2 text-center">Inv</th>
                    <th className="py-2.5 px-2 text-right">Billed</th>
                    <th className="py-2.5 px-2 text-right">Due</th>
                    <th className="py-2.5 px-2 text-right">0-30d</th>
                    <th className="py-2.5 px-2 text-right">31-60d</th>
                    <th className="py-2.5 px-2 text-right">61+d</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receivableRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        No party balances in {range.label}.
                      </td>
                    </tr>
                  ) : (
                    receivableRows.map((r) => (
                      <tr key={r.key} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{r.customerName}</div>
                          <div className="font-mono text-[10px] text-slate-500">{r.gstin}</div>
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono">{r.invoiceCount}</td>
                        <td className="py-2.5 px-2 text-right font-mono">{formatINR(r.totalBilled)}</td>
                        <td className="py-2.5 px-2 text-right font-mono font-bold text-amber-800">
                          {formatINR(r.balanceDue)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-[11px]">{formatINR(r.bucket0to30)}</td>
                        <td className="py-2.5 px-2 text-right font-mono text-[11px]">{formatINR(r.bucket31to60)}</td>
                        <td className="py-2.5 px-2 text-right font-mono text-[11px] text-rose-700 font-semibold">
                          {formatINR(roundCurrency(r.bucket61to90 + r.bucket90Plus))}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 5: CREDIT/DEBIT NOTES & E-WAY BILL REGISTER ==================== */}
      {activeTab === 'notes_ewb' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Credit &amp; Debit Notes Register (GSTR-1 CDNR/CDNUR)</h3>
                <p className="text-[11px] text-slate-500">Tax adjustments linked to original invoices in {range.label}</p>
              </div>
              <button
                type="button"
                onClick={() => exportCreditDebitNotesCsv(filteredNotes, range.label)}
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Notes CSV</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 uppercase text-[10.5px] font-bold border-b border-slate-200">
                    <th className="py-2.5 px-4">Note #</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Orig Inv #</th>
                    <th className="py-2.5 px-3">Customer &amp; Reason</th>
                    <th className="py-2.5 px-3 text-right">Taxable</th>
                    <th className="py-2.5 px-3 text-right">GST</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredNotes.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">No Credit or Debit Notes in {range.label}.</td>
                    </tr>
                  ) : (
                    filteredNotes.map((n) => (
                      <tr key={n.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono font-bold text-slate-900">{n.noteNumber}</td>
                        <td className="py-2.5 px-3 uppercase font-bold text-[10.5px]">{n.type}</td>
                        <td className="py-2.5 px-3 font-mono">{n.noteDate}</td>
                        <td className="py-2.5 px-3 font-mono text-blue-700 font-bold">{n.originalInvoiceNumber}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{n.customerName}</div>
                          <div className="text-[11px] text-slate-500">{n.reason}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatINR(n.taxableAmount)}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatINR(n.cgst + n.sgst + n.igst)}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold">{formatINR(n.totalAmount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
              <div>
                <h3 className="text-sm font-bold text-slate-900">E-Way Bill &amp; Dispatch Register</h3>
                <p className="text-[11px] text-slate-500">All consignments with EWB / vehicle details in {range.label}</p>
              </div>
              <button
                type="button"
                onClick={() => exportEwayBillRegisterCsv(filteredInvoices, range.label)}
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>EWB Register CSV</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 uppercase text-[10.5px] font-bold border-b border-slate-200">
                    <th className="py-2.5 px-4">Invoice #</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Party</th>
                    <th className="py-2.5 px-3">E-Way Bill No.</th>
                    <th className="py-2.5 px-3">Part / Reason</th>
                    <th className="py-2.5 px-3">Vehicle &amp; Mode</th>
                    <th className="py-2.5 px-4 text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ewbInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">No E-Way Bill dispatch records in {range.label}.</td>
                    </tr>
                  ) : (
                    ewbInvoices.map((i) => (
                      <tr key={i.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono font-bold text-blue-700">{i.invoiceNumber}</td>
                        <td className="py-2.5 px-3 font-mono">{i.date}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{i.customer.companyName || i.customer.name}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-emerald-700">{i.eWayBillNumber || 'Pending EBN'}</td>
                        <td className="py-2.5 px-3 text-[11px]">{i.eWayBillPartMode || 'combined'} • {i.eWayBillSubSupplyType || 'supply'}</td>
                        <td className="py-2.5 px-3 font-mono">{i.vehicleNumber || '-'} ({i.transportMode || 'Road'})</td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold">{formatINR(i.totalAmount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
