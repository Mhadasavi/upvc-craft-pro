import React, { useMemo, useState } from 'react';
import {
  AuditEvent,
  BankTransaction,
  BusinessProfile,
  CreditDebitNote,
  Customer,
  CustomerReceipt,
  ExpenseEntry,
  Gstr2bStatus,
  Invoice,
  PaymentMode,
  PurchaseCategory,
  PurchaseEntry,
  PurchaseLineItem,
  SubscriptionTier,
  Vendor,
  VendorPaymentRecord,
} from '../../types';
import { formatINR, roundCurrency } from '../../utils/calculations';
import { canAccessFeature } from '../../utils/subscription';
import { COMMON_HSN_CODES, parseGstinStructure, PLACE_OF_SUPPLY_OPTIONS, resolvePlaceOfSupply } from '../../utils/gstLookup';
import {
  buildGstr1SalesRows,
  buildHsnSummaryRows,
  buildPartyReceivableRows,
  buildRateWiseGstRows,
  buildReceiptRegisterRows,
  exportAuditLogCsv,
  exportCreditDebitNotesCsv,
  exportEInvoicesCsv,
  exportEwayBillRegisterCsv,
  exportExpensesDayBookCsv,
  exportGstr1Csv,
  exportHsnSummaryCsv,
  exportPurchaseItcCsv,
  exportRateWiseGstCsv,
  exportReceiptsCsv,
  exportReceivablesCsv,
  generateCaAuditReportHtml,
  getPeriodRange,
  isDateInRange,
  parseBankStatementCsv,
  ReportPeriodPreset,
} from '../../utils/caReports';
import {
  buildDocumentFilename,
  generateReceiptVoucherHtml,
  printDocument,
} from '../../utils/printDocument';
import { downloadPdfFile, generatePdfFileFromHtml } from '../../utils/pdfShare';
import { useLanguage } from '../../context/LanguageContext';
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
  Crown,
} from 'lucide-react';

interface ReportsViewProps {
  subscriptionTier?: SubscriptionTier;
  onOpenUpgradeModal?: (featureLabel: string) => void;
  invoices: Invoice[];
  purchases: PurchaseEntry[];
  vendors?: Vendor[];
  customers?: Customer[];
  receipts?: CustomerReceipt[];
  notes?: CreditDebitNote[];
  auditLogs?: AuditEvent[];
  expenses?: ExpenseEntry[];
  bankTransactions?: BankTransaction[];
  businessProfile: BusinessProfile;
  gstRate?: number;
  hsnCode?: string;
  onAddPurchase: (entry: PurchaseEntry) => void;
  onUpdatePurchase: (entry: PurchaseEntry) => void;
  onDeletePurchase: (id: string) => void;
  onSaveVendor?: (vendor: Vendor) => void;
  onDeleteVendor?: (vendorId: string) => void;
  onAddExpense?: (exp: ExpenseEntry) => void;
  onDeleteExpense?: (id: string) => void;
  onImportBankTransactions?: (txns: BankTransaction[]) => void;
  onUpdateBankTransaction?: (txn: BankTransaction) => void;
}

type ReportTab = 'gstr1' | 'hsn' | 'purchases' | 'receipts' | 'notes_ewb' | 'expenses_bank';

const PURCHASE_CATEGORIES: PurchaseCategory[] = [
  'Profiles & Extrusions',
  'Glass & Glazing',
  'Hardware & Mesh',
  'Freight & Services',
  'Consumables & Tools',
  'Other',
];

export const ReportsView: React.FC<ReportsViewProps> = ({
  subscriptionTier = 'business',
  onOpenUpgradeModal,
  invoices,
  purchases,
  vendors = [],
  customers = [],
  receipts = [],
  notes = [],
  auditLogs = [],
  expenses = [],
  bankTransactions = [],
  businessProfile,
  gstRate = 18,
  hsnCode = '39252000',
  onAddPurchase,
  onUpdatePurchase,
  onDeletePurchase,
  onSaveVendor,
  onDeleteVendor,
  onAddExpense,
  onDeleteExpense,
  onImportBankTransactions,
  onUpdateBankTransaction,
}) => {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<ReportTab>('gstr1');
  const [expCategory, setExpCategory] = useState('Workshop Rent');
  const [expDesc, setExpDesc] = useState('');
  const [expPayee, setExpPayee] = useState('');
  const [expMode, setExpMode] = useState<PaymentMode>('Cash');
  const [expAmount, setExpAmount] = useState('');
  const [expRef, setExpRef] = useState('');
  const [periodPreset, setPeriodPreset] = useState<ReportPeriodPreset>('fy');
  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [customEnd, setCustomEnd] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Purchase / Vendor ITC form states
  const [showPurchaseForm, setShowPurchaseForm] = useState(false);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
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
  const [gstr2bStatus, setGstr2bStatus] = useState<Gstr2bStatus>('pending_verification');
  const [selectedVendorId, setSelectedVendorId] = useState<string>('');
  const [saveVendorToMaster, setSaveVendorToMaster] = useState<boolean>(true);
  const [isMultiLinePurchase, setIsMultiLinePurchase] = useState<boolean>(false);
  const [purchaseLineItems, setPurchaseLineItems] = useState<PurchaseLineItem[]>([]);
  const [payingPurchase, setPayingPurchase] = useState<PurchaseEntry | null>(null);
  const [vendorPayAmount, setVendorPayAmount] = useState<number>(0);
  const [vendorPayMode, setVendorPayMode] = useState<PaymentMode>('NEFT');
  const [vendorPayRef, setVendorPayRef] = useState('');
  const [showVendorsPanel, setShowVendorsPanel] = useState(false);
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
    () => buildPartyReceivableRows(filteredInvoices, customers, receipts),
    [filteredInvoices, customers, receipts]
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
  const matched2bPurchases = eligiblePurchases.filter((p) => p.gstr2bStatus === 'matched_2b');
  const inTaxable = roundCurrency(filteredPurchases.reduce((s, p) => s + p.taxableAmount, 0));
  const inCgst = roundCurrency(eligiblePurchases.reduce((s, p) => s + p.cgst, 0));
  const inSgst = roundCurrency(eligiblePurchases.reduce((s, p) => s + p.sgst, 0));
  const inIgst = roundCurrency(eligiblePurchases.reduce((s, p) => s + p.igst, 0));
  const inItcTotal = roundCurrency(inCgst + inSgst + inIgst);
  const matched2bItcTotal = roundCurrency(
    matched2bPurchases.reduce((s, p) => s + p.cgst + p.sgst + p.igst, 0)
  );
  const totalVendorPayables = roundCurrency(
    filteredPurchases.reduce((s, p) => s + Math.max(0, roundCurrency(p.totalAmount - (p.paidAmount || 0))), 0)
  );

  const netCgst = roundCurrency(outCgst - inCgst);
  const netSgst = roundCurrency(outSgst - inSgst);
  const netIgst = roundCurrency(outIgst - inIgst);
  const netGstPayable = roundCurrency(netCgst + netSgst + netIgst);
  const netGstPayableMatched2b = roundCurrency(outTaxTotal - matched2bItcTotal);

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
  const previewPurchaseTax = isMultiLinePurchase
    ? roundCurrency(purchaseLineItems.reduce((s, l) => s + l.cgst + l.sgst + l.igst, 0))
    : roundCurrency((purchaseNumericTaxable * purchaseGstRate) / 100);
  const previewHalfTax = roundCurrency(previewPurchaseTax / 2);
  const previewCgst = isMultiLinePurchase
    ? roundCurrency(purchaseLineItems.reduce((s, l) => s + l.cgst, 0))
    : isPurchaseInterState
    ? 0
    : previewHalfTax;
  const previewSgst = isMultiLinePurchase
    ? roundCurrency(purchaseLineItems.reduce((s, l) => s + l.sgst, 0))
    : isPurchaseInterState
    ? 0
    : roundCurrency(previewPurchaseTax - previewHalfTax);
  const previewIgst = isMultiLinePurchase
    ? roundCurrency(purchaseLineItems.reduce((s, l) => s + l.igst, 0))
    : isPurchaseInterState
    ? previewPurchaseTax
    : 0;
  const effectivePurchaseTaxable = isMultiLinePurchase
    ? roundCurrency(purchaseLineItems.reduce((s, l) => s + l.taxableAmount, 0))
    : roundCurrency(purchaseNumericTaxable);
  const previewPurchaseTotal = roundCurrency(effectivePurchaseTaxable + previewPurchaseTax);

  const recomputeLineTaxes = (line: PurchaseLineItem, interState: boolean): PurchaseLineItem => {
    const tax = roundCurrency((line.taxableAmount * line.gstRate) / 100);
    const half = roundCurrency(tax / 2);
    return {
      ...line,
      cgst: interState ? 0 : half,
      sgst: interState ? 0 : roundCurrency(tax - half),
      igst: interState ? tax : 0,
    };
  };

  const resetPurchaseForm = () => {
    setEditingPurchaseId(null);
    setBillNumber('');
    setBillDate(new Date().toISOString().split('T')[0]);
    setVendorName('');
    setVendorGstin('');
    setSelectedVendorId('');
    setPurchasePos(resolvePlaceOfSupply(businessProfile.state, businessProfile.gstin));
    setPurchaseHsn('39162099');
    setPurchaseCategory('Profiles & Extrusions');
    setTaxableInput('');
    setPurchaseGstRate(18);
    setItcEligible(true);
    setGstr2bStatus('pending_verification');
    setIsMultiLinePurchase(false);
    setPurchaseLineItems([]);
    setPurchaseNotes('');
    setShowPurchaseForm(false);
  };

  const handleEditPurchase = (entry: PurchaseEntry) => {
    setEditingPurchaseId(entry.id);
    setBillNumber(entry.billNumber);
    setBillDate(entry.billDate);
    setVendorName(entry.vendorName);
    setVendorGstin(entry.vendorGstin || '');
    setSelectedVendorId(entry.vendorId || '');
    setPurchasePos(entry.placeOfSupply || '');
    setPurchaseHsn(entry.hsnCode);
    setPurchaseCategory(entry.category);
    setTaxableInput(String(entry.taxableAmount));
    setPurchaseGstRate(entry.gstRate);
    setItcEligible(entry.itcEligible);
    setGstr2bStatus(entry.gstr2bStatus || 'pending_verification');
    if (entry.items && entry.items.length > 0) {
      setIsMultiLinePurchase(true);
      setPurchaseLineItems(entry.items);
    } else {
      setIsMultiLinePurchase(false);
      setPurchaseLineItems([]);
    }
    setPurchaseNotes(entry.notes || '');
    setShowPurchaseForm(true);
  };

  const handleSavePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    setPurchaseError(null);
    if (!vendorName.trim() || !billNumber.trim() || effectivePurchaseTaxable <= 0) {
      setPurchaseError('Please enter Vendor Name, Bill Number, and Taxable Amount greater than 0.');
      return;
    }

    const existingPurchase = editingPurchaseId ? purchases.find((p) => p.id === editingPurchaseId) : undefined;
    let resolvedVendorId = selectedVendorId || existingPurchase?.vendorId;
    if (!resolvedVendorId && saveVendorToMaster && onSaveVendor) {
      const existingVendor = vendors.find(
        (v) =>
          (vendorGstin.trim() && v.gstin === vendorGstin.trim().toUpperCase()) ||
          v.name.toLowerCase() === vendorName.trim().toLowerCase()
      );
      if (existingVendor) {
        resolvedVendorId = existingVendor.id;
      } else {
        resolvedVendorId = `vnd-${Date.now()}`;
        onSaveVendor({
          id: resolvedVendorId,
          name: vendorName.trim(),
          gstin: vendorGstin.trim().toUpperCase() || undefined,
          state: purchasePos.replace(/\s*\(\d{2}\)\s*$/, '').trim() || undefined,
        });
      }
    }

    const effectiveEligible = gstr2bStatus === 'ineligible_17_5' ? false : itcEligible;
    const paidAmt = roundCurrency(existingPurchase?.paidAmount || 0);
    const payStatus: PurchaseEntry['paymentStatus'] =
      paidAmt >= previewPurchaseTotal ? 'paid' : paidAmt > 0 ? 'partially_paid' : 'unpaid';

    const entry: PurchaseEntry = {
      id: editingPurchaseId || `pur-${Date.now()}`,
      billNumber: billNumber.trim().toUpperCase(),
      billDate,
      vendorId: resolvedVendorId,
      vendorName: vendorName.trim(),
      vendorGstin: vendorGstin.trim().toUpperCase() || undefined,
      placeOfSupply:
        purchasePos.trim() ||
        resolvePlaceOfSupply(businessProfile.state, vendorGstin || businessProfile.gstin) ||
        undefined,
      hsnCode: isMultiLinePurchase
        ? purchaseLineItems[0]?.hsnCode || purchaseHsn.trim() || '39162099'
        : purchaseHsn.trim() || '39162099',
      category: purchaseCategory,
      items: isMultiLinePurchase && purchaseLineItems.length > 0 ? purchaseLineItems : undefined,
      taxableAmount: effectivePurchaseTaxable,
      gstRate: purchaseGstRate,
      cgst: previewCgst,
      sgst: previewSgst,
      igst: previewIgst,
      totalAmount: previewPurchaseTotal,
      itcEligible: effectiveEligible,
      gstr2bStatus,
      paidAmount: paidAmt,
      paymentStatus: payStatus,
      payments: existingPurchase?.payments,
      notes: purchaseNotes.trim() || undefined,
      createdAt: existingPurchase?.createdAt || new Date().toISOString(),
    };

    if (editingPurchaseId) {
      onUpdatePurchase(entry);
    } else {
      onAddPurchase(entry);
    }
    resetPurchaseForm();
  };

  const handleRecordVendorPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingPurchase) return;
    const amt = roundCurrency(vendorPayAmount);
    const due = Math.max(0, roundCurrency(payingPurchase.totalAmount - (payingPurchase.paidAmount || 0)));
    if (amt <= 0 || amt > due) return;
    const payment: VendorPaymentRecord = {
      id: `vpay-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      amount: amt,
      mode: vendorPayMode,
      refNo: vendorPayRef.trim() || `${vendorPayMode}-${Date.now().toString().slice(-6)}`,
    };
    const nextPaid = roundCurrency((payingPurchase.paidAmount || 0) + amt);
    onUpdatePurchase({
      ...payingPurchase,
      paidAmount: nextPaid,
      paymentStatus: nextPaid >= payingPurchase.totalAmount ? 'paid' : 'partially_paid',
      payments: [...(payingPurchase.payments || []), payment],
    });
    setPayingPurchase(null);
    setVendorPayRef('');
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

  if (!canAccessFeature(subscriptionTier, 'ca_reports')) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-white rounded-2xl border border-purple-200 shadow-sm p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center mx-auto">
            <Crown className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">CA Reports &amp; GSTR Exports require Business Plan</h2>
          <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
            Upgrade to <strong>Business GST &amp; CA (₹2,499/mo)</strong> to unlock GSTR-1, GSTR-3B Purchase ITC Ledger, HSN Table 12 exports, Non-GST Expenses Day Book, and Bank Reconciliation.
          </p>
          {onOpenUpgradeModal && (
            <button
              type="button"
              onClick={() => onOpenUpgradeModal('CA Reports & GSTR Exports')}
              className="h-10 px-6 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <Crown className="w-4 h-4" />
              <span>Upgrade to Business Plan</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1520px] w-full mx-auto p-4 sm:p-6 flex flex-col gap-5 sm:gap-6">
      {/* Header & Period Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-blue-700" />
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              {t('reports.title')}
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {t('reports.subtitle')}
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
              <span>{t('reports.auditLogBtn')} ({auditLogs.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSaveAuditPdf}
            disabled={isExportingPdf}
            className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            {isExportingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>{isExportingPdf ? t('reports.generatingPdfBtn') : t('reports.savePdfBtn')}</span>
          </button>

          <button
            type="button"
            onClick={handlePrintAuditSummary}
            className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t('reports.printBtn')}</span>
          </button>
        </div>
      </div>

      {/* Period Selector Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-slate-500 uppercase mr-1 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-blue-600" />
            {t('reports.periodLabel')}
          </span>
          {(
            [
              ['this-month', t('reports.periodThisMonth')],
              ['last-month', t('reports.periodLastMonth')],
              ['this-quarter', t('reports.periodQuarter')],
              ['fy', t('reports.periodFy')],
              ['all', t('reports.periodAll')],
              ['custom', t('reports.periodCustom')],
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
          <div className="flex flex-wrap items-center gap-2 font-mono">
            <input
              type="date"
              aria-label="Custom report start date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="h-8 px-2 rounded-lg border border-slate-300 bg-white text-slate-900"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              aria-label="Custom report end date"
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
            {t('reports.kpiOutwardSales')} ({salesRows.length})
          </span>
          <span className="font-mono text-xl font-extrabold text-slate-900">{formatINR(outGross)}</span>
          <span className="text-[11px] text-slate-500 font-mono">
            Taxable: {formatINR(outTaxable)} • Output GST: {formatINR(outTaxTotal)}
          </span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col gap-1">
          <span className="text-[11px] font-bold text-slate-500 uppercase flex items-center gap-1.5">
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
            {t('reports.kpiInputPurchases')} ({filteredPurchases.length})
          </span>
          <span className="font-mono text-xl font-extrabold text-emerald-700">{formatINR(inItcTotal)}</span>
          <span className="text-[11px] text-slate-500 font-mono">
            Taxable: {formatINR(inTaxable)} • Eligible ITC Credit
          </span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col gap-1">
          <span className="text-[11px] font-bold text-slate-500 uppercase flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-amber-600" />
            {t('reports.kpiNetGst')}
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
            {t('reports.kpiCollections')}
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
            ['gstr1', `${t('reports.tabGstr1')} (${salesRows.length})`],
            ['hsn', `${t('reports.tabHsn')} (${hsnRows.length})`],
            ['purchases', `${t('reports.tabPurchases')} (${filteredPurchases.length})`],
            ['receipts', `${t('reports.tabReceipts')} (${receiptRows.length})`],
            ['notes_ewb', `${t('reports.tabNotesEwb')} (${filteredNotes.length + ewbInvoices.length})`],
            ['expenses_bank', `${t('reports.tabExpensesBank')} (${expenses.length})`],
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
          {/* GSTR-3B Reconciliation Banner: Books ITC vs Claimable GSTR-2B ITC */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-5 gap-3.5 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10.5px] font-bold uppercase text-slate-500 block">Output GST (Sales)</span>
              <span className="font-mono text-base font-extrabold text-slate-900">{formatINR(outTaxTotal)}</span>
              <span className="text-[10.5px] text-slate-500 block mt-0.5">
                C: {formatINR(outCgst)} | S: {formatINR(outSgst)} | I: {formatINR(outIgst)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <span className="text-[10.5px] font-bold uppercase text-emerald-700 block">Books ITC (All Recorded)</span>
              <span className="font-mono text-base font-extrabold text-emerald-800">{formatINR(inItcTotal)}</span>
              <span className="text-[10.5px] text-emerald-700 block mt-0.5">
                Claimable 2B: <strong>{formatINR(matched2bItcTotal)}</strong>
              </span>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
              <span className="text-[10.5px] font-bold uppercase text-amber-800 block">Net Payable (Books vs 2B)</span>
              <span className="font-mono text-base font-extrabold text-amber-900">{formatINR(netGstPayable)}</span>
              <span className="text-[10.5px] text-amber-800 block mt-0.5">
                Per GSTR-2B: <strong>{formatINR(netGstPayableMatched2b)}</strong>
              </span>
            </div>
            <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200">
              <span className="text-[10.5px] font-bold uppercase text-rose-800 block">Vendor Payables Due</span>
              <span className="font-mono text-base font-extrabold text-rose-900">{formatINR(totalVendorPayables)}</span>
              <button
                type="button"
                onClick={() => setShowVendorsPanel((v) => !v)}
                className="text-[10.5px] font-bold text-rose-700 hover:underline mt-0.5 cursor-pointer"
              >
                {showVendorsPanel ? 'Hide Vendors' : `Manage Suppliers (${vendors.length})`}
              </button>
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
                <span>Add Purchase Bill</span>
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

          {showVendorsPanel && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 text-xs flex flex-col gap-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h4 className="font-bold text-slate-900">Supplier / Vendor Directory ({vendors.length})</h4>
                <button
                  type="button"
                  onClick={() => setShowVendorsPanel(false)}
                  className="text-slate-500 hover:text-slate-800 font-bold"
                >
                  Close
                </button>
              </div>
              {vendors.length === 0 ? (
                <p className="text-slate-400">Vendors added in Purchase Bills are saved here automatically.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {vendors.map((v) => (
                    <div key={v.id} className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{v.companyName || v.name}</div>
                        <div className="font-mono text-[10.5px] text-slate-500">{v.gstin || 'Unregistered'} {v.state ? `• ${v.state}` : ''}</div>
                      </div>
                      {onDeleteVendor && (
                        <button
                          type="button"
                          onClick={() => onDeleteVendor(v.id)}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          title="Delete supplier"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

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

              {purchaseError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 font-semibold">
                  {purchaseError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">Vendor / Supplier Name *</label>
                    {vendors.length > 0 && (
                      <select
                        value={selectedVendorId}
                        onChange={(e) => {
                          const v = vendors.find((x) => x.id === e.target.value);
                          setSelectedVendorId(e.target.value);
                          if (v) {
                            setVendorName(v.companyName || v.name);
                            if (v.gstin) {
                              setVendorGstin(v.gstin);
                              const pos = resolvePlaceOfSupply(v.state, v.gstin);
                              if (pos) setPurchasePos(pos);
                            } else if (v.state) {
                              setPurchasePos(v.state);
                            }
                          }
                        }}
                        className="h-5 px-1 rounded border border-slate-300 bg-slate-50 text-[10px] font-semibold text-slate-700"
                      >
                        <option value="">Pick Saved...</option>
                        {vendors.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.companyName || v.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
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
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isMultiLinePurchase}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsMultiLinePurchase(checked);
                        if (checked && purchaseLineItems.length === 0) {
                          setPurchaseLineItems([
                            recomputeLineTaxes(
                              {
                                id: `pli-${Date.now()}`,
                                description: purchaseCategory,
                                hsnCode: purchaseHsn || '39162099',
                                category: purchaseCategory,
                                taxableAmount: purchaseNumericTaxable || 0,
                                gstRate: purchaseGstRate,
                                cgst: previewCgst,
                                sgst: previewSgst,
                                igst: previewIgst,
                                itcEligible,
                              },
                              isPurchaseInterState
                            ),
                          ]);
                        }
                      }}
                      className="rounded text-blue-600"
                    />
                    <span>Multi-Line Bill (Mixed HSN / GST Rates)</span>
                  </label>

                  <select
                    value={gstr2bStatus}
                    onChange={(e) => {
                      const val = e.target.value as Gstr2bStatus;
                      setGstr2bStatus(val);
                      if (val === 'ineligible_17_5') setItcEligible(false);
                      else if (val === 'matched_2b') setItcEligible(true);
                    }}
                    className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800"
                    title="GSTR-2B Reconciliation Status"
                  >
                    <option value="pending_verification">GSTR-2B: Pending Verification</option>
                    <option value="matched_2b">GSTR-2B: Matched (Eligible ITC)</option>
                    <option value="mismatch_missing">GSTR-2B: Mismatch / Missing (Hold)</option>
                    <option value="ineligible_17_5">GSTR-2B: Ineligible u/s 17(5)</option>
                  </select>

                  <label className="flex items-center gap-1.5 font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={itcEligible}
                      onChange={(e) => setItcEligible(e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>ITC Eligible</span>
                  </label>
                </div>
              </div>

              {isMultiLinePurchase && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700 text-[11px] uppercase">
                      Mixed HSN / Rate Bill Line Items ({purchaseLineItems.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPurchaseLineItems((prev) => [
                          ...prev,
                          recomputeLineTaxes(
                            {
                              id: `pli-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                              description: 'Extrusion / Hardware / Glass',
                              hsnCode: '39162099',
                              category: 'Profiles & Extrusions',
                              taxableAmount: 0,
                              gstRate: 18,
                              cgst: 0,
                              sgst: 0,
                              igst: 0,
                              itcEligible: true,
                            },
                            isPurchaseInterState
                          ),
                        ])
                      }
                      className="px-2.5 py-1 rounded bg-blue-600 text-white font-bold text-[11px] cursor-pointer"
                    >
                      + Add Line Row
                    </button>
                  </div>
                  {purchaseLineItems.map((line) => (
                    <div key={line.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        placeholder="Item / Material Description"
                        value={line.description}
                        onChange={(e) =>
                          setPurchaseLineItems((prev) =>
                            prev.map((x) => (x.id === line.id ? { ...x, description: e.target.value } : x))
                          )
                        }
                        className="sm:col-span-4 h-8 px-2 rounded border border-slate-300 bg-white text-slate-900"
                      />
                      <input
                        type="text"
                        placeholder="HSN"
                        maxLength={8}
                        value={line.hsnCode}
                        onChange={(e) =>
                          setPurchaseLineItems((prev) =>
                            prev.map((x) => (x.id === line.id ? { ...x, hsnCode: e.target.value } : x))
                          )
                        }
                        className="sm:col-span-2 h-8 px-2 rounded border border-slate-300 bg-white font-mono text-slate-900"
                      />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Taxable ₹"
                        value={line.taxableAmount || ''}
                        onChange={(e) => {
                          const amt = Math.max(0, Number(e.target.value) || 0);
                          setPurchaseLineItems((prev) =>
                            prev.map((x) =>
                              x.id === line.id ? recomputeLineTaxes({ ...x, taxableAmount: amt }, isPurchaseInterState) : x
                            )
                          );
                        }}
                        className="sm:col-span-3 h-8 px-2 rounded border border-slate-300 bg-white font-mono text-slate-900 text-right"
                      />
                      <select
                        value={line.gstRate}
                        onChange={(e) => {
                          const rate = Number(e.target.value) || 0;
                          setPurchaseLineItems((prev) =>
                            prev.map((x) =>
                              x.id === line.id ? recomputeLineTaxes({ ...x, gstRate: rate }, isPurchaseInterState) : x
                            )
                          );
                        }}
                        className="sm:col-span-2 h-8 px-1.5 rounded border border-slate-300 bg-white font-mono text-slate-900"
                      >
                        <option value={0}>0%</option>
                        <option value={5}>5%</option>
                        <option value={12}>12%</option>
                        <option value={18}>18%</option>
                        <option value={28}>28%</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setPurchaseLineItems((prev) => prev.filter((x) => x.id !== line.id))}
                        className="sm:col-span-1 h-8 flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <span className="font-mono text-slate-600 bg-slate-100 px-2.5 py-1 rounded">
                  Taxable: <strong>{formatINR(effectivePurchaseTaxable)}</strong> •{' '}
                  {isPurchaseInterState
                    ? `IGST: ${formatINR(previewIgst)}`
                    : `CGST: ${formatINR(previewCgst)} + SGST: ${formatINR(previewSgst)}`}{' '}
                  • Bill Total: <strong>{formatINR(previewPurchaseTotal)}</strong>
                </span>

                <div className="flex items-center gap-3">
                  {!selectedVendorId && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveVendorToMaster}
                        onChange={(e) => setSaveVendorToMaster(e.target.checked)}
                        className="rounded"
                      />
                      <span>Save vendor</span>
                    </label>
                  )}
                  <button
                    type="submit"
                    className="h-9 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{editingPurchaseId ? 'Update Purchase Bill' : 'Save Purchase Bill'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {payingPurchase && (
            <form onSubmit={handleRecordVendorPayment} className="bg-amber-50/70 rounded-2xl border border-amber-300 p-4 text-xs flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[200px]">
                <div className="font-bold text-amber-950">
                  Pay Supplier: {payingPurchase.vendorName} ({payingPurchase.billNumber})
                </div>
                <div className="text-[11px] text-amber-800">
                  Due: {formatINR(Math.max(0, roundCurrency(payingPurchase.totalAmount - (payingPurchase.paidAmount || 0))))}
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">Amount (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={Math.max(0, roundCurrency(payingPurchase.totalAmount - (payingPurchase.paidAmount || 0)))}
                  value={vendorPayAmount || ''}
                  onChange={(e) => setVendorPayAmount(Number(e.target.value))}
                  className="w-32 h-8 px-2 rounded border border-slate-300 bg-white font-mono font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Mode</label>
                <select
                  value={vendorPayMode}
                  onChange={(e) => setVendorPayMode(e.target.value as PaymentMode)}
                  className="h-8 px-2 rounded border border-slate-300 bg-white font-bold text-slate-900"
                >
                  <option value="NEFT">NEFT / RTGS</option>
                  <option value="UPI">UPI</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Cash">Cash</option>
                  <option value="Card">Card</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">UTR / Ref</label>
                <input
                  type="text"
                  placeholder="Optional UTR"
                  value={vendorPayRef}
                  onChange={(e) => setVendorPayRef(e.target.value)}
                  className="w-32 h-8 px-2 rounded border border-slate-300 bg-white font-mono text-slate-900"
                />
              </div>
              <button
                type="submit"
                className="h-8 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
              >
                Save Payment
              </button>
              <button
                type="button"
                onClick={() => setPayingPurchase(null)}
                className="h-8 px-3 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold cursor-pointer"
              >
                Cancel
              </button>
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
                    <th className="py-3 px-3 text-center">GSTR-2B / ITC</th>
                    <th className="py-3 px-3 text-center">Payable Status</th>
                    <th className="py-3 px-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPurchases.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="py-10 text-center text-slate-400">
                        No vendor purchase / ITC bills recorded for {range.label}. Click &quot;Add Purchase Bill&quot; above.
                      </td>
                    </tr>
                  ) : (
                    filteredPurchases.map((p) => {
                      const paidAmt = roundCurrency(p.paidAmount || 0);
                      const dueAmt = Math.max(0, roundCurrency(p.totalAmount - paidAmt));
                      const reco = p.gstr2bStatus || 'pending_verification';
                      return (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap">{p.billDate}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-blue-700">
                          {p.billNumber}
                          {p.items && p.items.length > 1 && (
                            <span className="ml-1 text-[9.5px] bg-blue-50 text-blue-700 px-1 rounded">
                              {p.items.length} lines
                            </span>
                          )}
                        </td>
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
                          <select
                            value={reco}
                            onChange={(e) => {
                              const next2b = e.target.value as Gstr2bStatus;
                              onUpdatePurchase({
                                ...p,
                                gstr2bStatus: next2b,
                                itcEligible: next2b === 'ineligible_17_5' ? false : next2b === 'matched_2b' ? true : p.itcEligible,
                              });
                            }}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                              reco === 'matched_2b'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : reco === 'mismatch_missing' || reco === 'ineligible_17_5'
                                ? 'bg-red-100 text-red-700 border-red-300'
                                : 'bg-amber-50 text-amber-800 border-amber-300'
                            }`}
                          >
                            <option value="pending_verification">Pending 2B</option>
                            <option value="matched_2b">Matched 2B ✓</option>
                            <option value="mismatch_missing">Missing in 2B</option>
                            <option value="ineligible_17_5">Blocked 17(5)</option>
                          </select>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {dueAmt <= 0 ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                              PAID
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setPayingPurchase(p);
                                setVendorPayAmount(dueAmt);
                              }}
                              className="px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-[10px] cursor-pointer"
                              title="Record supplier payment"
                            >
                              Due {formatINR(dueAmt)} • Pay
                            </button>
                          )}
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
                    );})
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
                    <th className="py-2.5 px-2 text-center">Voucher</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receiptRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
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
                        <td className="py-2.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              const html = generateReceiptVoucherHtml(
                                {
                                  id: r.paymentId,
                                  receiptNumber: `RCT-${r.invoiceNumber}`,
                                  date: r.paymentDate,
                                  customerId: '',
                                  customerName: r.customerName,
                                  totalAmount: r.amount,
                                  mode: (r.mode as PaymentMode) || 'UPI',
                                  refNo: r.refNo,
                                  allocations: [
                                    { invoiceId: r.paymentId, invoiceNumber: r.invoiceNumber, amount: r.amount },
                                  ],
                                  unappliedAmount: 0,
                                  notes: r.notes,
                                },
                                businessProfile
                              );
                              printDocument(html, buildDocumentFilename(r.customerName, `Receipt_${r.invoiceNumber}`));
                            }}
                            className="p-1 text-slate-400 hover:text-blue-700 cursor-pointer"
                            title="Print Receipt Voucher PDF"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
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
                          <div className="font-mono text-[10px] text-slate-500">
                            {r.gstin}
                            {r.openingBalance !== 0 ? ` • Op: ${formatINR(r.openingBalance)}` : ''}
                            {r.creditLimit && r.balanceDue > r.creditLimit ? (
                              <span className="ml-1 text-red-600 font-bold"> • Over Limit ({formatINR(r.creditLimit)})</span>
                            ) : ''}
                          </div>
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

          {/* E-Invoice (IRN) Register */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
              <div>
                <h3 className="text-sm font-bold text-slate-900">E-Invoice (IRN) Register</h3>
                <p className="text-[11px] text-slate-500">B2B / SEZ / Export IRN &amp; Acknowledgement tracking in {range.label}</p>
              </div>
              <button
                type="button"
                onClick={() => exportEInvoicesCsv(filteredInvoices, range.label)}
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>E-Invoice CSV</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 uppercase text-[10.5px] font-bold border-b border-slate-200">
                    <th className="py-2.5 px-4">Invoice #</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Buyer</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">IRN</th>
                    <th className="py-2.5 px-4 text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredInvoices.filter((i) => i.irn || i.eInvoiceStatus === 'generated' || i.eInvoiceStatus === 'pending').length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">No e-Invoice eligible or IRN-tagged bills in {range.label}.</td>
                    </tr>
                  ) : (
                    filteredInvoices
                      .filter((i) => i.irn || i.eInvoiceStatus === 'generated' || i.eInvoiceStatus === 'pending')
                      .map((i) => (
                        <tr key={i.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 font-mono font-bold text-blue-700">{i.invoiceNumber}</td>
                          <td className="py-2.5 px-3 font-mono">{i.date}</td>
                          <td className="py-2.5 px-3 font-semibold">{i.customer.companyName || i.customer.name}</td>
                          <td className="py-2.5 px-3 font-mono uppercase text-[10.5px]">{i.eInvoiceStatus || (i.irn ? 'generated' : 'pending')}</td>
                          <td className="py-2.5 px-3 font-mono text-[10.5px] text-emerald-700">{i.irn ? `${i.irn.slice(0, 18)}...` : 'Pending IRP'}</td>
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

      {/* ==================== TAB 6: NON-GST EXPENSES, CASH/BANK BOOK & BANK RECONCILIATION ==================== */}
      {activeTab === 'expenses_bank' && (
        <div className="space-y-6 text-xs">
          {/* Cash & Bank Book Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10.5px] font-bold uppercase text-slate-500">Receipts Inflow ({range.label})</div>
              <div className="font-mono text-lg font-extrabold text-emerald-700 mt-1">
                {formatINR(roundCurrency(receiptRows.reduce((s, r) => s + r.amount, 0)))}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10.5px] font-bold uppercase text-slate-500">Vendor Payments Paid</div>
              <div className="font-mono text-lg font-extrabold text-blue-700 mt-1">
                {formatINR(roundCurrency(filteredPurchases.reduce((s, p) => s + (p.paidAmount || 0), 0)))}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10.5px] font-bold uppercase text-slate-500">Non-GST Workshop Expenses</div>
              <div className="font-mono text-lg font-extrabold text-rose-700 mt-1">
                {formatINR(roundCurrency(expenses.reduce((s, e) => s + e.amount, 0)))}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10.5px] font-bold uppercase text-slate-500">Unmatched Bank Entries</div>
              <div className="font-mono text-lg font-extrabold text-amber-700 mt-1">
                {bankTransactions.filter((b) => b.reconciliationStatus === 'unmatched').length} / {bankTransactions.length}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Day Book / Non-GST Expenses */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Day Book &amp; Non-GST Expenses</h3>
                <button
                  type="button"
                  onClick={() => exportExpensesDayBookCsv(expenses, range.label)}
                  className="h-8 px-3 rounded-lg bg-emerald-600 text-white font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
              </div>

              {onAddExpense && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const amt = roundCurrency(parseFloat(expAmount) || 0);
                    if (!expDesc.trim() || amt <= 0) return;
                    onAddExpense({
                      id: `exp-${Date.now()}`,
                      expenseDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                      category: expCategory,
                      description: expDesc.trim(),
                      payeeName: expPayee.trim() || undefined,
                      paymentMode: expMode,
                      amount: amt,
                      refNo: expRef.trim() || undefined,
                    });
                    setExpDesc('');
                    setExpPayee('');
                    setExpAmount('');
                    setExpRef('');
                  }}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-2 sm:grid-cols-3 gap-2"
                >
                  <select aria-label="Expense Category" value={expCategory} onChange={(e) => setExpCategory(e.target.value)} className="h-8 px-2 rounded border border-slate-300 bg-white">
                    <option value="Workshop Rent">Workshop Rent</option>
                    <option value="Electricity & Power">Electricity &amp; Power</option>
                    <option value="Staff Wages">Staff Wages</option>
                    <option value="Site Conveyance">Site Conveyance</option>
                    <option value="Tea & Welfare">Tea &amp; Welfare</option>
                    <option value="Other">Other</option>
                  </select>
                  <input type="text" aria-label="Expense Description" placeholder="Description *" required value={expDesc} onChange={(e) => setExpDesc(e.target.value)} className="h-8 px-2 rounded border border-slate-300 bg-white" />
                  <input type="number" step="0.01" aria-label="Expense Amount in INR" placeholder="Amount ₹ *" required value={expAmount} onChange={(e) => setExpAmount(e.target.value)} className="h-8 px-2 rounded border border-slate-300 bg-white font-mono" />
                  <input type="text" aria-label="Expense Payee" placeholder="Payee" value={expPayee} onChange={(e) => setExpPayee(e.target.value)} className="h-8 px-2 rounded border border-slate-300 bg-white" />
                  <select aria-label="Expense Payment Mode" value={expMode} onChange={(e) => setExpMode(e.target.value as PaymentMode)} className="h-8 px-2 rounded border border-slate-300 bg-white">
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="NEFT">NEFT</option>
                    <option value="Card">Card</option>
                  </select>
                  <button type="submit" className="h-8 rounded bg-blue-600 text-white font-bold cursor-pointer">+ Record Expense</button>
                </form>
              )}

              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                {expenses.length === 0 ? (
                  <p className="py-6 text-center text-slate-400">No non-GST expenses recorded yet.</p>
                ) : (
                  expenses.map((ex) => (
                    <div key={ex.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900">{ex.category} — {ex.description}</div>
                        <div className="text-[11px] text-slate-500">{ex.expenseDate} • {ex.paymentMode} {ex.payeeName ? `• ${ex.payeeName}` : ''}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-rose-700">{formatINR(ex.amount)}</span>
                        {onDeleteExpense && (
                          <button type="button" onClick={() => onDeleteExpense(ex.id)} className="text-slate-400 hover:text-red-600 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Bank Statement CSV Reconciliation */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Bank Reconciliation (CSV Import)</h3>
                  <p className="text-[11px] text-slate-500">Import bank statement CSV &amp; match against Receipts / Vendors / Expenses</p>
                </div>
                {onImportBankTransactions && (
                  <label className="h-8 px-3 rounded-lg bg-slate-900 text-white font-bold flex items-center gap-1.5 cursor-pointer">
                    <Plus className="w-3.5 h-3.5" />
                    <span>Import Bank CSV</span>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = (ev) => {
                          const parsed = parseBankStatementCsv(String(ev.target?.result || ''));
                          if (parsed.length > 0) onImportBankTransactions(parsed);
                        };
                        reader.readAsText(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                {bankTransactions.length === 0 ? (
                  <p className="py-6 text-center text-slate-400">
                    Upload a CSV with columns like <code>Date, Description, Ref, Debit, Credit</code> to reconcile entries.
                  </p>
                ) : (
                  bankTransactions.map((bt) => (
                    <div key={bt.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900 truncate">{bt.description}</div>
                        <div className="text-[10.5px] font-mono text-slate-500">
                          {bt.txnDate} {bt.refNo ? `• Ref: ${bt.refNo}` : ''}
                        </div>
                      </div>
                      <div className="font-mono font-bold text-right">
                        {bt.creditAmount > 0 && <span className="text-emerald-700">+{formatINR(bt.creditAmount)}</span>}
                        {bt.debitAmount > 0 && <span className="text-rose-700">-{formatINR(bt.debitAmount)}</span>}
                      </div>
                      {onUpdateBankTransaction && (
                        <select
                          value={bt.reconciliationStatus}
                          onChange={(e) =>
                            onUpdateBankTransaction({
                              ...bt,
                              reconciliationStatus: e.target.value as BankTransaction['reconciliationStatus'],
                            })
                          }
                          className="h-7 px-2 rounded border border-slate-300 bg-white text-[11px] font-semibold"
                        >
                          <option value="unmatched">Unmatched</option>
                          <option value="matched_receipt">Matched: Customer Receipt</option>
                          <option value="matched_vendor">Matched: Vendor Payment</option>
                          <option value="matched_expense">Matched: Expense</option>
                          <option value="ignored">Ignored</option>
                        </select>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
