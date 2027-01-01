import React, { useMemo, useState } from 'react';
import {
  BusinessProfile,
  ChallanReason,
  Customer,
  DeliveryChallan,
  FabricationJobCard,
  JobStage,
  OffcutInventoryItem,
  OrgRole,
  Quotation,
  RawMaterialStockItem,
  RawMaterialType,
  ServiceTicket,
  StockMovement,
  SubscriptionTier,
} from '../../types';
import { formatINR, isoToDisplayDate, dateStringToIso, roundCurrency } from '../../utils/calculations';
import { canViewCostAndMargins } from '../../core/tenancy';
import { canAccessFeature } from '../../utils/subscription';
import {
  buildJobCuttingLabels,
  computeJobProfitability,
  computeMeasurementVariance,
  computeWarrantyStatus,
  generateDeliveryChallanPrintHtml,
  getNextChallanNumber,
  getNextJobNumber,
  getNextServiceTicketNumber,
  optimizeBarCutting,
  optimizeGlassSheets,
} from '../../utils/workshopUtils';
import {
  buildDocumentFilename,
  generateCuttingLabelsPrintHtml,
  printDocument,
} from '../../utils/printDocument';
import {
  buildSupplierPoXlsx,
  downloadBinaryFile,
} from '../../utils/exportFormats';
import {
  buildSupplierPurchaseOrder,
  generateProductionPackDocHtml,
  generateSupplierPoPrintHtml,
  generateSupplierPoWhatsAppText,
  getLowStockAlerts,
  PRODUCTION_PACK_DOCS,
  type ProductionPackDocId,
} from '../../utils/phase2WorkshopDocs';
import { useLanguage } from '../../context/LanguageContext';
import {
  Wrench,
  Truck,
  Boxes,
  ShieldCheck,
  Plus,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Scissors,
  ArrowRight,
  Trash2,
  Crown,
  Lock,
  Tag,
  Recycle,
  LayoutGrid,
  FileSpreadsheet,
  FileText,
  MessageSquare,
} from 'lucide-react';

type WorkshopTab = 'jobs' | 'challans' | 'stock_nesting' | 'warranty';

const JOB_STAGES: { id: JobStage; label: string }[] = [
  { id: 'measured', label: '1. Measured' },
  { id: 'confirmed', label: '2. Confirmed' },
  { id: 'cutting', label: '3. Cutting' },
  { id: 'welding', label: '4. Welding & GI' },
  { id: 'glazing', label: '5. Glazing & HW' },
  { id: 'qc_passed', label: '6. QC Passed' },
  { id: 'dispatched', label: '7. Dispatched' },
  { id: 'installed', label: '8. Installed' },
];

interface WorkshopViewProps {
  orgRole?: OrgRole;
  subscriptionTier?: SubscriptionTier;
  onOpenUpgradeModal?: (featureLabel: string) => void;
  profile: BusinessProfile;
  customers: Customer[];
  quotations: Quotation[];
  challans: DeliveryChallan[];
  jobs: FabricationJobCard[];
  stockItems: RawMaterialStockItem[];
  stockMovements: StockMovement[];
  offcutItems?: OffcutInventoryItem[];
  serviceTickets: ServiceTicket[];
  onSaveChallan: (challan: DeliveryChallan) => void;
  onDeleteChallan: (id: string) => void;
  onConvertChallansToInvoice: (selected: DeliveryChallan[]) => void;
  onSaveJob: (job: FabricationJobCard) => void;
  onDeleteJob: (id: string) => void;
  onSaveStockItem: (item: RawMaterialStockItem) => void;
  onRecordStockMovement: (mv: StockMovement) => void;
  onSaveOffcut?: (oc: OffcutInventoryItem) => void;
  onDeleteOffcut?: (id: string) => void;
  onSaveServiceTicket: (ticket: ServiceTicket) => void;
}

export const WorkshopView: React.FC<WorkshopViewProps> = ({
  orgRole,
  subscriptionTier = 'business',
  onOpenUpgradeModal,
  profile,
  customers,
  quotations,
  challans,
  jobs,
  stockItems,
  stockMovements,
  offcutItems = [],
  serviceTickets,
  onSaveChallan,
  onDeleteChallan,
  onConvertChallansToInvoice,
  onSaveJob,
  onDeleteJob,
  onSaveStockItem,
  onRecordStockMovement,
  onSaveOffcut,
  onDeleteOffcut,
  onSaveServiceTicket,
}) => {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<WorkshopTab>('jobs');
  const showCostAndMargin = canViewCostAndMargins(orgRole);

  // --- B2 Job Card Creation ---
  const [selectedQuoteIdForJob, setSelectedQuoteIdForJob] = useState('');
  const [jobTeam, setJobTeam] = useState('Team A — Outer & Welding');
  const [selectedJobIdForNesting, setSelectedJobIdForNesting] = useState('');
  const [barLenMm, setBarLenMm] = useState(6000);
  const [kerfMm, setKerfMm] = useState(6);
  const [minOffcutMm, setMinOffcutMm] = useState(800);

  // Off-cut inventory quick form
  const [showOffcutForm, setShowOffcutForm] = useState(false);
  const [ocBrand, setOcBrand] = useState('Kommerling White');
  const [ocSeries, setOcSeries] = useState('60mm');
  const [ocFinish, setOcFinish] = useState('white');
  const [ocLengthMm, setOcLengthMm] = useState(1400);
  const [ocQty, setOcQty] = useState(1);

  // 2D Glass Sheet Optimizer settings
  const [glassStockPreset, setGlassStockPreset] = useState<'2440x1830' | '2140x1525' | 'custom'>('2440x1830');
  const [glassStockW, setGlassStockW] = useState(2440);
  const [glassStockH, setGlassStockH] = useState(1830);
  const [glassTrimMm, setGlassTrimMm] = useState(15);
  const [glassKerfMm, setGlassKerfMm] = useState(4);

  // Site measurement quick form per job
  const [measureJobId, setMeasureJobId] = useState<string | null>(null);
  const [mRoom, setMRoom] = useState('');
  const [mLabel, setMLabel] = useState('');
  const [mW, setMW] = useState(1200);
  const [mH, setMH] = useState(1500);

  // --- B1 Delivery Challan Form ---
  const [showChallanForm, setShowChallanForm] = useState(false);
  const [chQuoteId, setChQuoteId] = useState('');
  const [chReason, setChReason] = useState<ChallanReason>('installation_batch');
  const [chVehicle, setChVehicle] = useState('');
  const [chTransporter, setChTransporter] = useState('');
  const [selectedChallanIds, setSelectedChallanIds] = useState<string[]>([]);

  // --- B3 Raw Material Stock Form ---
  const [showStockForm, setShowStockForm] = useState(false);
  const [stSku, setStSku] = useState('');
  const [stName, setStName] = useState('');
  const [stType, setStType] = useState<RawMaterialType>('profile_bar');
  const [stUnit, setStUnit] = useState('BAR_6M');
  const [stQty, setStQty] = useState(20);
  const [stMinAlert, setStMinAlert] = useState(5);
  const [stCost, setStCost] = useState(1450);

  const [mvStockId, setMvStockId] = useState('');
  const [mvType, setMvType] = useState<StockMovement['movementType']>('issue_to_job');
  const [mvQty, setMvQty] = useState(1);
  const [mvNotes, setMvNotes] = useState('');

  // --- B4 Service Ticket Form ---
  const [showTicketForm, setShowTicketForm] = useState(false);
  const [tkCustName, setTkCustName] = useState('');
  const [tkHandoverDate, setTkHandoverDate] = useState(() => dateStringToIso(''));
  const [tkType, setTkType] = useState<ServiceTicket['serviceType']>('free_warranty');
  const [tkIssue, setTkIssue] = useState('');
  const [tkCharge, setTkCharge] = useState(0);

  const handleCreateJobFromQuote = () => {
    const q = quotations.find((x) => x.id === selectedQuoteIdForJob);
    if (!q) return;
    const revenue = roundCurrency(q.items.reduce((s, i) => s + i.itemTotal, 0));
    const job: FabricationJobCard = {
      id: `job-${Date.now()}`,
      jobNumber: getNextJobNumber(jobs),
      quotationId: q.id,
      quoteNumber: q.quoteNumber,
      customerId: q.customer.id,
      customerName: q.customer.companyName || q.customer.name,
      siteLabel: q.customer.shippingCity || q.customer.city,
      stage: q.status === 'confirmed' || q.status === 'invoiced' ? 'confirmed' : 'measured',
      scheduledStartDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      assignedTeam: jobTeam,
      measurements: q.items.map((it, i) => {
        const quotedW = Math.round(it.widthInInches * 25.4);
        const quotedH = Math.round(it.heightInInches * 25.4);
        return {
          id: `m-${i}-${Date.now()}`,
          roomTag: it.locationTag || `Opening ${i + 1}`,
          openingLabel: it.name,
          widthMm: quotedW,
          heightMm: quotedH,
          quotedWidthMm: quotedW,
          quotedHeightMm: quotedH,
          isLocked: true,
          measuredDate: q.date,
        };
      }),
      items: q.items,
      barLengthMm: 6000,
      estimatedMaterialCost: roundCurrency(revenue * 0.58),
      actualMaterialCost: 0,
      labourCost: roundCurrency(revenue * 0.12),
      wastageCost: 0,
      quotedRevenue: revenue,
    };
    onSaveJob(job);
    setSelectedQuoteIdForJob('');
    setSelectedJobIdForNesting(job.id);
  };

  const handleCreateChallan = (e: React.FormEvent) => {
    e.preventDefault();
    const q = quotations.find((x) => x.id === chQuoteId);
    const cust: Customer = q?.customer ||
      customers[0] || {
        id: 'walkin',
        name: 'Site Customer',
        mobile: '',
        address: 'Site Address',
        city: profile.city || 'City',
      };
    const items = q?.items || [];
    const totalEst = roundCurrency(items.reduce((s, i) => s + i.itemTotal, 0));
    const challan: DeliveryChallan = {
      id: `dc-${Date.now()}`,
      challanNumber: getNextChallanNumber(challans),
      challanDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      reason: chReason,
      customer: cust,
      items,
      placeOfSupply: cust.shippingState || cust.state || profile.state,
      vehicleNumber: chVehicle.trim().toUpperCase() || undefined,
      transporterName: chTransporter.trim() || undefined,
      status: 'open',
      totalEstimatedValue: totalEst,
    };
    onSaveChallan(challan);
    setShowChallanForm(false);
    setChVehicle('');
    setChTransporter('');
  };

  const nestingJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobIdForNesting) || jobs[0] || null,
    [jobs, selectedJobIdForNesting]
  );

  const nestingSourceItems = useMemo(() => {
    if (nestingJob && nestingJob.items.length > 0) return nestingJob.items;
    return quotations[0]?.items || [];
  }, [nestingJob, quotations]);

  const barOptimization = useMemo(
    () => optimizeBarCutting(nestingSourceItems, barLenMm, kerfMm, minOffcutMm, offcutItems),
    [nestingSourceItems, barLenMm, kerfMm, minOffcutMm, offcutItems]
  );

  const effectiveGlassW =
    glassStockPreset === '2440x1830' ? 2440 : glassStockPreset === '2140x1525' ? 2140 : glassStockW;
  const effectiveGlassH =
    glassStockPreset === '2440x1830' ? 1830 : glassStockPreset === '2140x1525' ? 1525 : glassStockH;

  const glassOptimization = useMemo(
    () =>
      optimizeGlassSheets(nestingSourceItems, {
        stockWidthMm: effectiveGlassW,
        stockHeightMm: effectiveGlassH,
        edgeTrimMm: glassTrimMm,
        kerfMm: glassKerfMm,
        allowRotation: true,
      }),
    [nestingSourceItems, effectiveGlassW, effectiveGlassH, glassTrimMm, glassKerfMm]
  );

  const handleSaveOffcutForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveOffcut || !ocBrand.trim() || ocLengthMm <= 0 || ocQty <= 0) return;
    onSaveOffcut({
      id: `oc-${Date.now()}`,
      profileBrand: ocBrand.trim(),
      profileSeries: ocSeries.trim() || '60mm',
      finish: ocFinish.trim() || 'white',
      lengthMm: Math.round(ocLengthMm),
      quantity: Math.max(1, Math.round(ocQty)),
      createdAt: new Date().toISOString(),
    });
    setShowOffcutForm(false);
  };

  const handleSaveLeftoversToOffcutStock = (grp: (typeof barOptimization)[number]) => {
    if (!onSaveOffcut || grp.suggestedNewOffcuts.length === 0) return;
    grp.suggestedNewOffcuts.forEach((sug, idx) => {
      onSaveOffcut({
        id: `oc-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        profileBrand: sug.profileBrand,
        profileSeries: sug.profileSeries,
        finish: sug.finish,
        lengthMm: sug.lengthMm,
        quantity: sug.quantity,
        sourceJobId: nestingJob?.id,
        sourceJobNumber: nestingJob?.jobNumber,
        notes: `Saved from ${grp.profileGroup}`,
        createdAt: new Date().toISOString(),
      });
    });
  };

  const handlePrintCuttingLabels = (job: FabricationJobCard, layout: 'a4-grid' | 'thermal') => {
    const labels = buildJobCuttingLabels(job);
    const html = generateCuttingLabelsPrintHtml(labels, profile, { layout });
    printDocument(
      html,
      buildDocumentFilename(job.customerName, `${job.jobNumber}-LABELS-${layout.toUpperCase()}`)
    );
  };

  const handlePrintProductionDoc = (job: FabricationJobCard, docId: ProductionPackDocId) => {
    const html = generateProductionPackDocHtml(docId, job, profile, offcutItems);
    printDocument(
      html,
      buildDocumentFilename(job.customerName, `${job.jobNumber}-${docId.toUpperCase()}`)
    );
  };

  const supplierPo = useMemo(
    () =>
      buildSupplierPurchaseOrder(nestingSourceItems, {
        sourceLabel: nestingJob?.jobNumber || quotations[0]?.quoteNumber || 'Workshop Batch',
        offcutItems,
        barLengthMm: barLenMm,
        stockSheetWidthMm: effectiveGlassW,
        stockSheetHeightMm: effectiveGlassH,
      }),
    [nestingSourceItems, nestingJob, quotations, offcutItems, barLenMm, effectiveGlassW, effectiveGlassH]
  );

  const lowStockAlerts = useMemo(() => getLowStockAlerts(stockItems), [stockItems]);

  const handleAddStockItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stName.trim()) return;
    onSaveStockItem({
      id: `stk-${Date.now()}`,
      sku: (stSku || `RAW-${Date.now().toString().slice(-4)}`).toUpperCase(),
      name: stName.trim(),
      materialType: stType,
      unit: stUnit.trim().toUpperCase() || 'NOS',
      standardLengthMm: stType === 'profile_bar' ? 6000 : undefined,
      currentQty: Math.max(0, Number(stQty) || 0),
      minAlertQty: Math.max(0, Number(stMinAlert) || 0),
      reorderLevel: Math.max(0, Number(stMinAlert) || 0),
      avgUnitCost: Math.max(0, Number(stCost) || 0),
    });
    setStSku('');
    setStName('');
    setShowStockForm(false);
  };

  const handleSaveTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tkCustName.trim() || !tkIssue.trim()) return;
    onSaveServiceTicket({
      id: `srv-${Date.now()}`,
      ticketNumber: getNextServiceTicketNumber(serviceTickets),
      customerName: tkCustName.trim(),
      handoverDate: isoToDisplayDate(tkHandoverDate),
      issueSummary: tkIssue.trim(),
      serviceType: tkType,
      status: 'open',
      chargeAmount: tkType === 'chargeable_repair' ? Math.max(0, Number(tkCharge) || 0) : 0,
    });
    setTkCustName('');
    setTkIssue('');
    setShowTicketForm(false);
  };

  const lowStockCount = lowStockAlerts.length;

  if (!canAccessFeature(subscriptionTier, 'workshop_optimizer')) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <Crown className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">Workshop &amp; 1D 6m Optimizer requires Pro Plan</h2>
          <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
            Upgrade to <strong>Workshop Pro (₹1,499/mo)</strong> to unlock fabrication job cards, raw material stock tracking, and 6m bar cut optimization.
          </p>
          {onOpenUpgradeModal && (
            <button
              type="button"
              onClick={() => onOpenUpgradeModal('Workshop & 6m Bar Optimizer')}
              className="h-10 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <Crown className="w-4 h-4" />
              <span>View Plans &amp; Upgrade</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1520px] w-full mx-auto p-6 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-2">
            <Wrench className="w-5 h-5 text-blue-600" />
            <span>{t('workshop.title')}</span>
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            {t('workshop.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(
            [
              ['jobs', `${t('workshop.tabJobs')} (${jobs.length})`, Wrench],
              ['challans', `${t('workshop.tabChallans')} (${challans.length})`, Truck],
              ['stock_nesting', `${t('workshop.tabStock')}${lowStockCount > 0 ? ` (${lowStockCount} Low)` : ''}`, Boxes],
              ['warranty', `${t('workshop.tabWarranty')} (${serviceTickets.length})`, ShieldCheck],
            ] as [WorkshopTab, string, any][]
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                activeTab === id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: FABRICATION JOB CARDS & SITE MEASUREMENTS */}
      {activeTab === 'jobs' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-end gap-3 text-xs">
            <div className="flex-1 min-w-[240px]">
              <label className="font-bold text-slate-700 block mb-1">{t('workshop.convertQuoteLabel')}</label>
              <select
                value={selectedQuoteIdForJob}
                onChange={(e) => setSelectedQuoteIdForJob(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900"
              >
                <option value="">{t('workshop.selectQuoteOpt')}</option>
                {quotations.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.quoteNumber} — {q.customer.companyName || q.customer.name} ({q.items.length} items)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">{t('workshop.assignedTeamLabel')}</label>
              <input
                type="text"
                value={jobTeam}
                onChange={(e) => setJobTeam(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-300 text-slate-900 w-56"
              />
            </div>
            <button
              type="button"
              disabled={!selectedQuoteIdForJob}
              onClick={handleCreateJobFromQuote}
              className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('workshop.createJobBtn')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {jobs.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-500">
                {t('workshop.emptyJobs')}
              </div>
            ) : (
              jobs.map((job) => {
                const margin = computeJobProfitability(job);
                const varianceCount = job.measurements.filter(
                  (m) => computeMeasurementVariance(m, 5).severity !== 'ok'
                ).length;
                const severeVarianceCount = job.measurements.filter(
                  (m) => computeMeasurementVariance(m, 5).severity === 'red'
                ).length;
                const isFloorStage =
                  job.stage === 'cutting' ||
                  job.stage === 'welding' ||
                  job.stage === 'glazing' ||
                  job.stage === 'qc_passed';
                return (
                  <div key={job.id} className="bg-white rounded-2xl border border-slate-200 p-5 text-xs space-y-3 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-extrabold text-sm text-blue-700">{job.jobNumber}</span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold text-slate-700">
                            {job.quoteNumber || 'Direct Job'}
                          </span>
                          <span className="font-bold text-slate-900">{job.customerName}</span>
                          {job.siteLabel && <span className="text-slate-500">• Site: {job.siteLabel}</span>}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Team: {job.assignedTeam || 'Workshop'} • Openings: {job.measurements.length}
                          {showCostAndMargin && (
                            <>
                              {' '}• Quoted Revenue: <strong>{formatINR(job.quotedRevenue)}</strong> • Est. Margin:{' '}
                              <strong className={margin.grossMargin >= 0 ? 'text-emerald-700' : 'text-red-700'}>
                                {formatINR(margin.grossMargin)} ({margin.marginPercent}%)
                              </strong>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={job.stage}
                          onChange={(e) =>
                            onSaveJob({
                              ...job,
                              stage: e.target.value as JobStage,
                              installedDate:
                                e.target.value === 'installed'
                                  ? new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                                  : job.installedDate,
                            })
                          }
                          className="h-8 px-2.5 rounded-lg border border-blue-300 bg-blue-50 font-bold text-blue-900"
                        >
                          {JOB_STAGES.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setMeasureJobId(measureJobId === job.id ? null : job.id)}
                          className="h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
                        >
                          {t('workshop.siteMeasurementBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedJobIdForNesting(job.id);
                            setActiveTab('stock_nesting');
                          }}
                          className="h-8 px-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Scissors className="w-3.5 h-3.5" />
                          <span>{t('workshop.barPlanBtn')}</span>
                        </button>
                        {job.items.length > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => handlePrintCuttingLabels(job, 'a4-grid')}
                              className="h-8 px-2.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 font-bold flex items-center gap-1 cursor-pointer"
                              title="Print A4 Cutting Label Stickers"
                            >
                              <Tag className="w-3.5 h-3.5" />
                              <span>A4 Labels</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePrintCuttingLabels(job, 'thermal')}
                              className="h-8 px-2.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-bold flex items-center gap-1 cursor-pointer"
                              title="Print 100×50mm Thermal Sticker Roll"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Thermal</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteJob(job.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Site-vs-Quote Measurement Lock & Variance Check */}
                    {varianceCount > 0 && (
                      <div
                        className={`p-2.5 rounded-xl border flex flex-wrap items-center gap-2 text-[11px] font-semibold ${
                          severeVarianceCount > 0
                            ? 'bg-red-50 border-red-300 text-red-900'
                            : 'bg-amber-50 border-amber-300 text-amber-900'
                        }`}
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          Site vs. Quote variance &gt; 5mm detected on <strong>{varianceCount}</strong> opening(s)
                          {severeVarianceCount > 0 ? ` (${severeVarianceCount} critical > 15mm)` : ''}.
                          {isFloorStage
                            ? ' Verify cut lengths before continuing fabrication.'
                            : ' Review and confirm revised dimensions before releasing to the factory floor.'}
                        </span>
                      </div>
                    )}

                    {job.measurements.length > 0 && (
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead>
                            <tr className="bg-slate-50 text-slate-600 uppercase text-[10px] font-bold border-b border-slate-200">
                              <th className="py-1.5 px-2.5">Opening</th>
                              <th className="py-1.5 px-2.5">Quoted W×H (Locked)</th>
                              <th className="py-1.5 px-2.5">Site W (mm)</th>
                              <th className="py-1.5 px-2.5">Site H (mm)</th>
                              <th className="py-1.5 px-2.5 text-right">Variance</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {job.measurements.map((m) => {
                              const qW = m.quotedWidthMm ?? m.widthMm;
                              const qH = m.quotedHeightMm ?? m.heightMm;
                              const v = computeMeasurementVariance(m, 5);
                              return (
                                <tr
                                  key={m.id}
                                  className={
                                    v.severity === 'red'
                                      ? 'bg-red-50/70'
                                      : v.severity === 'amber'
                                      ? 'bg-amber-50/70'
                                      : ''
                                  }
                                >
                                  <td className="py-1.5 px-2.5 font-semibold text-slate-800">
                                    {m.roomTag} <span className="text-slate-400 font-normal">• {m.openingLabel}</span>
                                  </td>
                                  <td className="py-1.5 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                                    <span className="inline-flex items-center gap-1">
                                      <Lock className="w-3 h-3 text-slate-400" />
                                      {qW} × {qH} mm
                                    </span>
                                  </td>
                                  <td className="py-1.5 px-2.5">
                                    <input
                                      type="number"
                                      aria-label={`Site width mm for ${m.roomTag}`}
                                      value={m.siteWidthMm ?? ''}
                                      placeholder={String(qW)}
                                      onChange={(e) => {
                                        const val = e.target.value === '' ? undefined : Number(e.target.value) || 0;
                                        onSaveJob({
                                          ...job,
                                          measurements: job.measurements.map((x) =>
                                            x.id === m.id
                                              ? {
                                                  ...x,
                                                  quotedWidthMm: qW,
                                                  quotedHeightMm: qH,
                                                  isLocked: true,
                                                  siteWidthMm: val,
                                                }
                                              : x
                                          ),
                                        });
                                      }}
                                      className="w-20 h-7 px-2 rounded border border-slate-300 bg-white font-mono text-slate-900"
                                    />
                                  </td>
                                  <td className="py-1.5 px-2.5">
                                    <input
                                      type="number"
                                      aria-label={`Site height mm for ${m.roomTag}`}
                                      value={m.siteHeightMm ?? ''}
                                      placeholder={String(qH)}
                                      onChange={(e) => {
                                        const val = e.target.value === '' ? undefined : Number(e.target.value) || 0;
                                        onSaveJob({
                                          ...job,
                                          measurements: job.measurements.map((x) =>
                                            x.id === m.id
                                              ? {
                                                  ...x,
                                                  quotedWidthMm: qW,
                                                  quotedHeightMm: qH,
                                                  isLocked: true,
                                                  siteHeightMm: val,
                                                }
                                              : x
                                          ),
                                        });
                                      }}
                                      className="w-20 h-7 px-2 rounded border border-slate-300 bg-white font-mono text-slate-900"
                                    />
                                  </td>
                                  <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                                    {!v.hasSiteMeasurement ? (
                                      <span className="text-slate-400 font-medium">Pending site</span>
                                    ) : v.severity === 'ok' ? (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono font-bold">
                                        OK ({v.maxAbsVarianceMm}mm)
                                      </span>
                                    ) : (
                                      <span
                                        className={`px-1.5 py-0.5 rounded font-mono font-bold ${
                                          v.severity === 'red'
                                            ? 'bg-red-100 text-red-800'
                                            : 'bg-amber-100 text-amber-800'
                                        }`}
                                      >
                                        W{v.deltaWidthMm >= 0 ? '+' : ''}{v.deltaWidthMm} / H{v.deltaHeightMm >= 0 ? '+' : ''}{v.deltaHeightMm} mm
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {measureJobId === job.id && (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-end gap-2">
                        <input
                          type="text"
                          placeholder="Room (e.g. Master Bed)"
                          value={mRoom}
                          onChange={(e) => setMRoom(e.target.value)}
                          className="h-8 px-2 rounded border border-slate-300 bg-white w-36"
                        />
                        <input
                          type="text"
                          placeholder="Opening Label"
                          value={mLabel}
                          onChange={(e) => setMLabel(e.target.value)}
                          className="h-8 px-2 rounded border border-slate-300 bg-white w-44"
                        />
                        <input
                          type="number"
                          placeholder="W (mm)"
                          value={mW}
                          onChange={(e) => setMW(Number(e.target.value) || 0)}
                          className="h-8 px-2 rounded border border-slate-300 bg-white w-24 font-mono"
                        />
                        <input
                          type="number"
                          placeholder="H (mm)"
                          value={mH}
                          onChange={(e) => setMH(Number(e.target.value) || 0)}
                          className="h-8 px-2 rounded border border-slate-300 bg-white w-24 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!mRoom.trim()) return;
                            onSaveJob({
                              ...job,
                              measurements: [
                                ...job.measurements,
                                {
                                  id: `m-${Date.now()}`,
                                  roomTag: mRoom.trim(),
                                  openingLabel: mLabel.trim() || 'Window Opening',
                                  widthMm: mW,
                                  heightMm: mH,
                                  measuredDate: new Date().toLocaleDateString('en-GB'),
                                },
                              ],
                            });
                            setMRoom('');
                            setMLabel('');
                          }}
                          className="h-8 px-3 rounded bg-emerald-600 text-white font-bold cursor-pointer"
                        >
                          Save Log
                        </button>
                      </div>
                    )}

                    {/* 7-Document Work-Order Production Pack */}
                    {job.items.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                        <span className="text-[10.5px] font-bold text-slate-500 inline-flex items-center gap-1 mr-1">
                          <FileText className="w-3.5 h-3.5 text-blue-600" />
                          <span>Production Pack (7 Docs):</span>
                        </span>
                        {PRODUCTION_PACK_DOCS.map((doc) => (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() => handlePrintProductionDoc(job, doc.id)}
                            className="h-7 px-2 rounded-lg bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-[10.5px] font-semibold text-slate-700 hover:text-blue-800 cursor-pointer"
                            title={`Print ${doc.label}`}
                          >
                            {doc.shortLabel}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Cost & Margin Inputs (hidden for staff role) */}
                    {showCostAndMargin && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
                        <div>
                          <label className="text-[10.5px] font-bold text-slate-500 block">Actual Material Cost (₹)</label>
                          <input
                            type="number"
                            min="0"
                            value={job.actualMaterialCost || ''}
                            placeholder={String(job.estimatedMaterialCost)}
                            onChange={(e) => onSaveJob({ ...job, actualMaterialCost: Number(e.target.value) || 0 })}
                            className="w-full h-8 px-2 rounded border border-slate-200 font-mono text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="text-[10.5px] font-bold text-slate-500 block">Labour &amp; Fitting Cost (₹)</label>
                          <input
                            type="number"
                            min="0"
                            value={job.labourCost || ''}
                            onChange={(e) => onSaveJob({ ...job, labourCost: Number(e.target.value) || 0 })}
                            className="w-full h-8 px-2 rounded border border-slate-200 font-mono text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="text-[10.5px] font-bold text-slate-500 block">Scrap / Wastage Cost (₹)</label>
                          <input
                            type="number"
                            min="0"
                            value={job.wastageCost || ''}
                            onChange={(e) => onSaveJob({ ...job, wastageCost: Number(e.target.value) || 0 })}
                            className="w-full h-8 px-2 rounded border border-slate-200 font-mono text-slate-900"
                          />
                        </div>
                        <div className="flex flex-col justify-end">
                          <span className="text-[10.5px] font-bold text-slate-500">Net Direct Cost</span>
                          <span className="font-mono font-bold text-slate-900 text-sm">{formatINR(margin.directCost)}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DELIVERY CHALLANS (CGST RULE 55) */}
      {activeTab === 'challans' && (
        !canAccessFeature(subscriptionTier, 'rule55_challans') ? (
          <div className="bg-white rounded-2xl border border-purple-200 p-8 text-center space-y-3">
            <Crown className="w-10 h-10 text-purple-600 mx-auto" />
            <h3 className="text-base font-bold text-slate-900">CGST Rule 55 Delivery Challans require Business Plan</h3>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              Upgrade to <strong>Business GST &amp; CA (₹2,499/mo)</strong> to issue Rule 55 Delivery Challans and convert batches into consolidated GST tax invoices.
            </p>
            {onOpenUpgradeModal && (
              <button
                type="button"
                onClick={() => onOpenUpgradeModal('CGST Rule 55 Delivery Challans')}
                className="h-9 px-5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>Upgrade to Business Plan</span>
              </button>
            )}
          </div>
        ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowChallanForm((v) => !v)}
              className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Rule 55 Delivery Challan</span>
            </button>

            {selectedChallanIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const chosen = challans.filter((c) => selectedChallanIds.includes(c.id) && c.status !== 'invoiced');
                  if (chosen.length > 0) {
                    onConvertChallansToInvoice(chosen);
                    setSelectedChallanIds([]);
                  }
                }}
                className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>Convert {selectedChallanIds.length} Challan(s) → Consolidated Tax Invoice</span>
              </button>
            )}
          </div>

          {showChallanForm && (
            <form onSubmit={handleCreateChallan} className="bg-white rounded-2xl border border-blue-200 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Source Quotation *</label>
                <select
                  required
                  value={chQuoteId}
                  onChange={(e) => setChQuoteId(e.target.value)}
                  className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="">-- Pick Quotation --</option>
                  {quotations.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.quoteNumber} — {q.customer.companyName || q.customer.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Rule 55 Reason</label>
                <select
                  value={chReason}
                  onChange={(e) => setChReason(e.target.value as ChallanReason)}
                  className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="installation_batch">Installation Batch</option>
                  <option value="job_work">Job Work (Toughening/Coating)</option>
                  <option value="warranty_replacement">Warranty Replacement</option>
                  <option value="own_use">Own Use / Exhibition</option>
                  <option value="return">Goods Return</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Vehicle No.</label>
                <input
                  type="text"
                  placeholder="e.g. UP16AB1234"
                  value={chVehicle}
                  onChange={(e) => setChVehicle(e.target.value.toUpperCase())}
                  className="w-full h-9 px-2 rounded-lg border border-slate-300 font-mono uppercase"
                />
              </div>
              <div className="flex items-end gap-2">
                <input
                  type="text"
                  placeholder="Transporter Name"
                  value={chTransporter}
                  onChange={(e) => setChTransporter(e.target.value)}
                  className="flex-1 h-9 px-2 rounded-lg border border-slate-300"
                />
                <button type="submit" className="h-9 px-4 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">
                  Save
                </button>
              </div>
            </form>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-600 uppercase text-[10.5px] font-bold border-b border-slate-200">
                  <th className="py-2.5 px-3">Sel</th>
                  <th className="py-2.5 px-3">Challan No.</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Consignee</th>
                  <th className="py-2.5 px-3">Reason</th>
                  <th className="py-2.5 px-3">Vehicle</th>
                  <th className="py-2.5 px-3 text-right">Est. Value</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {challans.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 px-4 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <span className="text-xs font-bold text-slate-600">No Delivery Challans recorded yet.</span>
                        <button
                          type="button"
                          onClick={() => setShowChallanForm(true)}
                          className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
                        >
                          + Create Delivery Challan
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  challans.map((dc) => (
                    <tr key={dc.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3">
                        <input
                          type="checkbox"
                          disabled={dc.status === 'invoiced'}
                          checked={selectedChallanIds.includes(dc.id)}
                          onChange={(e) =>
                            setSelectedChallanIds((prev) =>
                              e.target.checked ? [...prev, dc.id] : prev.filter((id) => id !== dc.id)
                            )
                          }
                        />
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-blue-700">{dc.challanNumber}</td>
                      <td className="py-2.5 px-3 font-mono">{dc.challanDate}</td>
                      <td className="py-2.5 px-3 font-semibold">{dc.customer.companyName || dc.customer.name}</td>
                      <td className="py-2.5 px-3">{dc.reason}</td>
                      <td className="py-2.5 px-3 font-mono">{dc.vehicleNumber || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">{formatINR(dc.totalEstimatedValue)}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${
                            dc.status === 'invoiced'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {dc.status} {dc.linkedInvoiceNumber ? `(${dc.linkedInvoiceNumber})` : ''}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right space-x-1">
                        <button
                          type="button"
                          onClick={() =>
                            printDocument(
                              generateDeliveryChallanPrintHtml(dc, profile),
                              buildDocumentFilename(dc.customer.companyName || dc.customer.name, dc.challanNumber)
                            )
                          }
                          className="p-1 text-slate-500 hover:text-blue-700 cursor-pointer"
                          title="Print Rule 55 Challan PDF"
                        >
                          <Printer className="w-4 h-4 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteChallan(dc.id)}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4 inline" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        )
      )}

      {/* TAB 3: RAW MATERIAL STOCK, OFF-CUTS, 1D BAR & 2D GLASS NESTING OPTIMIZERS */}
      {activeTab === 'stock_nesting' && (
        <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: Raw Material Stock + Movements */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Raw Material Inventory ({stockItems.length})</h3>
              <button
                type="button"
                onClick={() => setShowStockForm((v) => !v)}
                className="h-8 px-3 rounded-lg bg-blue-600 text-white font-bold cursor-pointer"
              >
                + Add Stock SKU
              </button>
            </div>

            {showStockForm && (
              <form onSubmit={handleAddStockItem} className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Material Name (e.g. 60mm Outer Frame 6m)"
                  required
                  value={stName}
                  onChange={(e) => setStName(e.target.value)}
                  className="col-span-2 h-8 px-2 rounded border border-slate-300 bg-white"
                />
                <input
                  type="text"
                  placeholder="SKU"
                  value={stSku}
                  onChange={(e) => setStSku(e.target.value.toUpperCase())}
                  className="h-8 px-2 rounded border border-slate-300 bg-white font-mono"
                />
                <select
                  value={stType}
                  onChange={(e) => setStType(e.target.value as RawMaterialType)}
                  className="h-8 px-2 rounded border border-slate-300 bg-white"
                >
                  <option value="profile_bar">uPVC Profile Bar (6m)</option>
                  <option value="glass_sheet">Glass Sheet (Sq.Ft)</option>
                  <option value="reinforcement">GI Steel Section</option>
                  <option value="hardware">Hardware Set</option>
                  <option value="mesh_gasket">Mesh / Gasket</option>
                  <option value="consumable">Consumable</option>
                </select>
                <input
                  type="number"
                  placeholder="Qty"
                  value={stQty}
                  onChange={(e) => setStQty(Number(e.target.value) || 0)}
                  className="h-8 px-2 rounded border border-slate-300 bg-white font-mono"
                />
                <input
                  type="number"
                  placeholder="Min Alert Qty"
                  value={stMinAlert}
                  onChange={(e) => setStMinAlert(Number(e.target.value) || 0)}
                  className="h-8 px-2 rounded border border-slate-300 bg-white font-mono"
                />
                <input
                  type="text"
                  placeholder="Unit (BAR_6M / SQF / NOS)"
                  value={stUnit}
                  onChange={(e) => setStUnit(e.target.value.toUpperCase())}
                  className="h-8 px-2 rounded border border-slate-300 bg-white font-mono"
                />
                {showCostAndMargin && (
                  <input
                    type="number"
                    placeholder="Avg Cost ₹"
                    value={stCost}
                    onChange={(e) => setStCost(Number(e.target.value) || 0)}
                    className="h-8 px-2 rounded border border-slate-300 bg-white font-mono"
                  />
                )}
                <button type="submit" className="col-span-2 h-8 rounded bg-emerald-600 text-white font-bold cursor-pointer">
                  Save Raw Material
                </button>
              </form>
            )}

            {stockItems.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 flex flex-wrap items-center gap-2">
                <select
                  value={mvStockId}
                  onChange={(e) => setMvStockId(e.target.value)}
                  className="h-8 px-2 rounded border border-slate-300 bg-white flex-1 min-w-[140px]"
                >
                  <option value="">Log Stock Movement...</option>
                  {stockItems.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.currentQty} {s.unit})
                    </option>
                  ))}
                </select>
                <select
                  value={mvType}
                  onChange={(e) => setMvType(e.target.value as StockMovement['movementType'])}
                  className="h-8 px-2 rounded border border-slate-300 bg-white"
                >
                  <option value="inward_purchase">+ Inward (Purchase)</option>
                  <option value="issue_to_job">- Issue to Job</option>
                  <option value="offcut_return">+ Usable Offcut Return</option>
                  <option value="scrap_wastage">- Scrap / Wastage</option>
                </select>
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={mvQty}
                  onChange={(e) => setMvQty(Number(e.target.value) || 1)}
                  className="w-20 h-8 px-2 rounded border border-slate-300 bg-white font-mono"
                />
                <input
                  type="text"
                  placeholder="Job / Bill Ref"
                  value={mvNotes}
                  onChange={(e) => setMvNotes(e.target.value)}
                  className="w-28 h-8 px-2 rounded border border-slate-300 bg-white"
                />
                <button
                  type="button"
                  disabled={!mvStockId}
                  onClick={() => {
                    const target = stockItems.find((s) => s.id === mvStockId);
                    if (!target) return;
                    onRecordStockMovement({
                      id: `mv-${Date.now()}`,
                      stockItemId: target.id,
                      movementType: mvType,
                      quantity: Math.abs(mvQty),
                      unitCost: target.avgUnitCost,
                      referenceLabel: mvNotes || undefined,
                      movementDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                    });
                    setMvNotes('');
                  }}
                  className="h-8 px-3 rounded bg-slate-900 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  Post
                </button>
              </div>
            )}

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {lowStockAlerts.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-[11px] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <strong>{lowStockAlerts.length} SKU(s) at or below reorder level.</strong>{' '}
                    Restock soon: {lowStockAlerts.map((a) => `${a.item.name} (+${a.suggestedReorderQty} ${a.item.unit})`).join(', ')}
                  </div>
                </div>
              )}
              {stockItems.map((item) => {
                const threshold = item.reorderLevel !== undefined ? item.reorderLevel : item.minAlertQty;
                const isLow = item.currentQty <= threshold;
                return (
                  <div
                    key={item.id}
                    className={`p-2.5 rounded-xl border flex items-center justify-between ${
                      isLow ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-slate-900">
                        {item.name} <span className="font-mono text-[10px] text-slate-500">[{item.sku}]</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {showCostAndMargin ? `Avg Cost: ${formatINR(item.avgUnitCost)}/${item.unit} • ` : ''}Reorder ≤ {threshold}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className={`font-mono font-extrabold text-sm ${isLow ? 'text-red-700' : 'text-emerald-700'}`}>
                        {item.currentQty} {item.unit}
                      </div>
                      {isLow && (
                        <span className="text-[10px] font-bold text-red-700 inline-flex items-center gap-0.5">
                          <AlertTriangle className="w-3 h-3" /> Low Stock
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {stockMovements.length > 0 && (
              <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                Recent stock movements logged: <strong>{stockMovements.length}</strong>
              </div>
            )}

            {/* Usable Off-Cut Inventory */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Recycle className="w-4 h-4 text-emerald-600" />
                    <span>Usable Off-Cut Inventory ({offcutItems.reduce((s, o) => s + o.quantity, 0)} pcs)</span>
                  </h4>
                  <p className="text-[10.5px] text-slate-500">Checked first before allocating fresh 6m stock bars</p>
                </div>
                {onSaveOffcut && (
                  <button
                    type="button"
                    onClick={() => setShowOffcutForm((v) => !v)}
                    className="h-7 px-2.5 rounded-lg bg-emerald-600 text-white font-bold text-[11px] cursor-pointer"
                  >
                    + Add Off-Cut
                  </button>
                )}
              </div>

              {showOffcutForm && onSaveOffcut && (
                <form onSubmit={handleSaveOffcutForm} className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200 grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Profile Brand"
                    required
                    value={ocBrand}
                    onChange={(e) => setOcBrand(e.target.value)}
                    className="h-8 px-2 rounded border border-slate-300 bg-white col-span-2 sm:col-span-1"
                  />
                  <input
                    type="text"
                    placeholder="Series (60mm)"
                    value={ocSeries}
                    onChange={(e) => setOcSeries(e.target.value)}
                    className="h-8 px-2 rounded border border-slate-300 bg-white"
                  />
                  <select
                    value={ocFinish}
                    onChange={(e) => setOcFinish(e.target.value)}
                    className="h-8 px-2 rounded border border-slate-300 bg-white"
                  >
                    <option value="white">White</option>
                    <option value="wooden">Wooden Foil</option>
                    <option value="grey">Grey Foil</option>
                    <option value="powder_coated">Powder Coated</option>
                    <option value="anodised">Anodised</option>
                  </select>
                  <input
                    type="number"
                    min="200"
                    placeholder="Length mm"
                    value={ocLengthMm}
                    onChange={(e) => setOcLengthMm(Number(e.target.value) || 0)}
                    className="h-8 px-2 rounded border border-slate-300 bg-white font-mono"
                  />
                  <input
                    type="number"
                    min="1"
                    placeholder="Qty"
                    value={ocQty}
                    onChange={(e) => setOcQty(Number(e.target.value) || 1)}
                    className="h-8 px-2 rounded border border-slate-300 bg-white font-mono"
                  />
                  <button type="submit" className="h-8 rounded bg-emerald-600 text-white font-bold cursor-pointer">
                    Save Piece
                  </button>
                </form>
              )}

              {offcutItems.length === 0 ? (
                <div className="p-3 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-[11px] text-slate-500">
                  No off-cuts stocked yet. Save leftovers from the 1D optimizer or add usable pieces manually.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {offcutItems.map((oc) => (
                    <div
                      key={oc.id}
                      className="p-2 rounded-lg bg-emerald-50/40 border border-emerald-200 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-slate-900">{oc.profileBrand}</span>{' '}
                        <span className="text-slate-500">({oc.profileSeries} • {oc.finish})</span>
                        {oc.sourceJobNumber && (
                          <span className="ml-1 font-mono text-[10px] text-blue-700">[{oc.sourceJobNumber}]</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-bold text-emerald-800">
                          {oc.lengthMm}mm × {oc.quantity}
                        </span>
                        {onDeleteOffcut && (
                          <button
                            type="button"
                            onClick={() => onDeleteOffcut(oc.id)}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            aria-label="Delete off-cut"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: 1D 6m Bar Nesting Optimizer */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Scissors className="w-4 h-4 text-amber-600" />
                  <span>1D 6m Profile Bar Nesting Optimizer</span>
                </h3>
                <p className="text-[11px] text-slate-500">Reuses stocked off-cuts (≥ {minOffcutMm}mm) before allocating fresh bars</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={barLenMm}
                  onChange={(e) => setBarLenMm(Number(e.target.value))}
                  className="h-8 px-2 rounded border border-slate-300 font-mono"
                >
                  <option value={6000}>6000 mm (6.0m)</option>
                  <option value={5800}>5800 mm (5.8m)</option>
                </select>
                <input
                  type="number"
                  min="0"
                  max="15"
                  value={kerfMm}
                  onChange={(e) => setKerfMm(Number(e.target.value) || 0)}
                  className="w-14 h-8 px-1.5 rounded border border-slate-300 font-mono"
                  title="Blade Kerf (mm)"
                />
                <input
                  type="number"
                  min="300"
                  max="2000"
                  step="50"
                  value={minOffcutMm}
                  onChange={(e) => setMinOffcutMm(Number(e.target.value) || 800)}
                  className="w-16 h-8 px-1.5 rounded border border-slate-300 font-mono"
                  title="Min Reusable Off-Cut (mm)"
                />
              </div>
            </div>

            {barOptimization.length === 0 ? (
              <div className="p-8 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">
                Create a Job Card or Quotation with uPVC window/door items to run 1D bar cutting optimization.
              </div>
            ) : (
              <div className="space-y-3 max-h-[420px] overflow-y-auto">
                {barOptimization.map((grp) => (
                  <div key={grp.profileGroup} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{grp.profileGroup}</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {grp.offcutsUsedCount > 0 && (
                          <span className="font-mono text-[10.5px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200">
                            {grp.offcutsUsedCount} Off-Cut(s) Reused ({grp.freshStockSavedMm}mm saved)
                          </span>
                        )}
                        <span className="font-mono text-[11px] font-bold text-blue-800 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                          {grp.freshBarsRequired} Fresh × {grp.barLengthMm}mm • Scrap {grp.scrapPercent}%
                        </span>
                      </div>
                    </div>
                    <div className="space-y-1">
                      {grp.sticks.slice(0, 6).map((st) => (
                        <div key={st.stickIndex} className="text-[11px] bg-white p-2 rounded border border-slate-200 flex flex-wrap justify-between gap-1">
                          <span className="font-mono font-bold text-slate-700">
                            {st.sourceType === 'offcut' ? 'Off-Cut' : `Stick #${st.stickIndex}`} ({st.barLengthMm}mm):
                          </span>
                          <span className="font-mono text-slate-600 flex-1">
                            {st.cuts.map((c) => `${c.lengthMm}mm`).join(' + ')}
                          </span>
                          <span className={`font-mono font-bold ${st.isReusableOffcut ? 'text-emerald-700' : 'text-amber-700'}`}>
                            Rem {st.leftoverMm}mm {st.isReusableOffcut ? '(Usable)' : '(Scrap)'}
                          </span>
                        </div>
                      ))}
                      {grp.sticks.length > 6 && (
                        <div className="text-[10.5px] text-slate-500">+{grp.sticks.length - 6} more sticks</div>
                      )}
                    </div>
                    {onSaveOffcut && grp.suggestedNewOffcuts.length > 0 && (
                      <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70">
                        <span className="text-[10.5px] text-emerald-800 font-medium">
                          {grp.suggestedNewOffcuts.reduce((s, o) => s + o.quantity, 0)} reusable leftover(s) ≥ {minOffcutMm}mm
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSaveLeftoversToOffcutStock(grp)}
                          className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10.5px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Recycle className="w-3 h-3" />
                          <span>Save Leftovers to Off-Cut Stock</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 2D GLASS SHEET NESTING OPTIMIZER + SVG VISUAL LAYOUT */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <LayoutGrid className="w-4 h-4 text-blue-600" />
                <span>2D Glass Sheet Nesting Optimizer</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Shelf-Next-Fit / Guillotine layout with automatic 90° rotation, edge-trim &amp; cutting kerf
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Glass Stock Sheet Size"
                value={glassStockPreset}
                onChange={(e) => setGlassStockPreset(e.target.value as '2440x1830' | '2140x1525' | 'custom')}
                className="h-8 px-2 rounded border border-slate-300 font-mono bg-white"
              >
                <option value="2440x1830">2440 × 1830 mm (8×6 ft)</option>
                <option value="2140x1525">2140 × 1525 mm (7×5 ft)</option>
                <option value="custom">Custom Sheet Size</option>
              </select>
              {glassStockPreset === 'custom' && (
                <>
                  <input
                    type="number"
                    min="500"
                    value={glassStockW}
                    onChange={(e) => setGlassStockW(Number(e.target.value) || 2440)}
                    className="w-20 h-8 px-2 rounded border border-slate-300 font-mono"
                    title="Sheet Width (mm)"
                  />
                  <span>×</span>
                  <input
                    type="number"
                    min="500"
                    value={glassStockH}
                    onChange={(e) => setGlassStockH(Number(e.target.value) || 1830)}
                    className="w-20 h-8 px-2 rounded border border-slate-300 font-mono"
                    title="Sheet Height (mm)"
                  />
                </>
              )}
              <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                Trim
                <input
                  type="number"
                  min="0"
                  max="50"
                  value={glassTrimMm}
                  onChange={(e) => setGlassTrimMm(Number(e.target.value) || 0)}
                  className="w-12 h-8 px-1.5 rounded border border-slate-300 font-mono"
                />
              </label>
              <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                Kerf
                <input
                  type="number"
                  min="0"
                  max="15"
                  value={glassKerfMm}
                  onChange={(e) => setGlassKerfMm(Number(e.target.value) || 0)}
                  className="w-12 h-8 px-1.5 rounded border border-slate-300 font-mono"
                />
              </label>
            </div>
          </div>

          {glassOptimization.length === 0 ? (
            <div className="p-8 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">
              Add a Job Card or Quotation with glazed items to preview 2D glass sheet nesting.
            </div>
          ) : (
            <div className="space-y-5">
              {glassOptimization.map((grp) => (
                <div key={grp.glassPackage} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="font-bold text-slate-900">{grp.glassPackage}</span>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-bold">
                        {grp.totalSheetsRequired} Sheet(s) ({grp.totalPanes} panes)
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                        Used {grp.usedAreaSqM} / {grp.totalSheetAreaSqM} m²
                      </span>
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                        Wastage {grp.wastagePercent}%
                      </span>
                    </div>
                  </div>

                  {grp.oversizedPanes.length > 0 && (
                    <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-800 text-[11px] font-semibold">
                      {grp.oversizedPanes.length} pane(s) exceed stock sheet usable size ({grp.stockWidthMm - grp.edgeTrimMm * 2} × {grp.stockHeightMm - grp.edgeTrimMm * 2} mm).
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {grp.sheets.map((sh) => {
                      const pad = 16;
                      const vbW = sh.stockWidthMm + pad * 2;
                      const vbH = sh.stockHeightMm + pad * 2;
                      return (
                        <div key={sh.sheetIndex} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-slate-800">Sheet #{sh.sheetIndex}</span>
                            <span className="font-mono text-slate-600">
                              {sh.stockWidthMm}×{sh.stockHeightMm} • Wastage <strong className="text-amber-700">{sh.wastagePercent}%</strong>
                            </span>
                          </div>
                          <svg
                            viewBox={`0 0 ${vbW} ${vbH}`}
                            className="w-full h-auto bg-white rounded-lg border border-slate-200"
                            role="img"
                            aria-label={`Glass sheet ${sh.sheetIndex} nesting layout`}
                          >
                            {/* Outer stock sheet */}
                            <rect
                              x={pad}
                              y={pad}
                              width={sh.stockWidthMm}
                              height={sh.stockHeightMm}
                              fill="#f8fafc"
                              stroke="#334155"
                              strokeWidth={14}
                            />
                            {/* Usable area inside edge trim */}
                            <rect
                              x={pad + sh.edgeTrimMm}
                              y={pad + sh.edgeTrimMm}
                              width={Math.max(0, sh.stockWidthMm - sh.edgeTrimMm * 2)}
                              height={Math.max(0, sh.stockHeightMm - sh.edgeTrimMm * 2)}
                              fill="none"
                              stroke="#94a3b8"
                              strokeDasharray="30 20"
                              strokeWidth={6}
                            />
                            {/* Nested glass panes */}
                            {sh.panes.map((pane, pIdx) => {
                              const fills = ['#dbeafe', '#e0f2fe', '#d1fae5', '#fef3c7', '#ede9fe'];
                              const strokes = ['#1d4ed8', '#0284c7', '#059669', '#d97706', '#6d28d9'];
                              const fill = fills[pIdx % fills.length];
                              const stroke = strokes[pIdx % strokes.length];
                              const cx = pad + pane.x + pane.widthMm / 2;
                              const cy = pad + pane.y + pane.heightMm / 2;
                              const fontSize = Math.max(46, Math.min(92, Math.min(pane.widthMm, pane.heightMm) * 0.14));
                              return (
                                <g key={pane.id}>
                                  <rect
                                    x={pad + pane.x}
                                    y={pad + pane.y}
                                    width={pane.widthMm}
                                    height={pane.heightMm}
                                    fill={fill}
                                    stroke={stroke}
                                    strokeWidth={10}
                                  />
                                  <text
                                    x={cx}
                                    y={cy}
                                    textAnchor="middle"
                                    dominantBaseline="central"
                                    fill="#0f172a"
                                    fontSize={fontSize}
                                    fontWeight={700}
                                    fontFamily="monospace"
                                  >
                                    {pane.widthMm}×{pane.heightMm}{pane.rotated ? ' ↻' : ''}
                                  </text>
                                </g>
                              );
                            })}
                          </svg>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        {/* RAW MATERIAL SUPPLIER PURCHASE ORDER (NET OF OFF-CUTS) */}
        {nestingSourceItems.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span>Raw Material Supplier Purchase Order ({supplierPo.poNumber})</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Consolidated indent net of stocked off-cuts for <strong>{supplierPo.sourceLabel}</strong>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const html = generateSupplierPoPrintHtml(supplierPo, profile, showCostAndMargin);
                    printDocument(html, buildDocumentFilename('Supplier', supplierPo.poNumber));
                  }}
                  className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>PO PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const bytes = buildSupplierPoXlsx(supplierPo, showCostAndMargin);
                    downloadBinaryFile(
                      bytes,
                      buildDocumentFilename('Supplier', supplierPo.poNumber, 'xlsx'),
                      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
                    );
                  }}
                  className="h-8 px-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>PO Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const text = generateSupplierPoWhatsAppText(supplierPo, showCostAndMargin);
                    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
                    window.open(url, '_blank', 'noopener,noreferrer');
                  }}
                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>WhatsApp PO</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 uppercase text-[10px] font-bold border-b border-slate-200">
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3">Material &amp; Spec</th>
                    <th className="py-2 px-3">Unit</th>
                    <th className="py-2 px-3 text-right">Order Qty</th>
                    <th className="py-2 px-3 text-right">Off-Cut Net</th>
                    {showCostAndMargin && (
                      <>
                        <th className="py-2 px-3 text-right">Est. Rate</th>
                        <th className="py-2 px-3 text-right">Est. Total</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {supplierPo.lines.map((ln, idx) => (
                    <tr key={`${ln.category}-${idx}`}>
                      <td className="py-2 px-3 font-bold text-slate-800">{ln.category}</td>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-slate-900">{ln.itemName}</div>
                        <div className="text-[10px] text-slate-500">{ln.spec}</div>
                      </td>
                      <td className="py-2 px-3 font-mono">{ln.unit}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">{ln.quantityRequired}</td>
                      <td className="py-2 px-3 text-right font-mono text-emerald-700">
                        {ln.offcutSavedQty > 0 ? `-${ln.offcutSavedQty}` : '—'}
                      </td>
                      {showCostAndMargin && (
                        <>
                          <td className="py-2 px-3 text-right font-mono">{formatINR(ln.estimatedUnitCost)}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold">{formatINR(ln.estimatedLineTotal)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {showCostAndMargin && (
              <div className="text-right font-mono font-extrabold text-sm text-slate-900">
                Estimated PO Total: {formatINR(supplierPo.estimatedTotalCost)}
              </div>
            )}
          </div>
        )}
        </div>
      )}

      {/* TAB 4: WARRANTY & SERVICE TICKETS */}
      {activeTab === 'warranty' && (
        <div className="space-y-4 text-xs">
          <button
            type="button"
            onClick={() => setShowTicketForm((v) => !v)}
            className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Log Service / Warranty Ticket</span>
          </button>

          {showTicketForm && (
            <form onSubmit={handleSaveTicket} className="bg-white rounded-2xl border border-blue-200 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3">
              <input
                type="text"
                placeholder="Customer Name *"
                required
                value={tkCustName}
                onChange={(e) => setTkCustName(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-300"
              />
              <input
                type="date"
                value={tkHandoverDate}
                onChange={(e) => setTkHandoverDate(e.target.value)}
                className="h-9 px-2 rounded-lg border border-slate-300 font-mono"
                title="Installation Handover Date"
              />
              <select
                value={tkType}
                onChange={(e) => setTkType(e.target.value as ServiceTicket['serviceType'])}
                className="h-9 px-2 rounded-lg border border-slate-300 bg-white"
              >
                <option value="free_warranty">Free Warranty Visit</option>
                <option value="chargeable_repair">Chargeable Repair</option>
              </select>
              <input
                type="text"
                placeholder="Issue (e.g. Lock alignment / Roller replacement) *"
                required
                value={tkIssue}
                onChange={(e) => setTkIssue(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-300"
              />
              <div className="flex gap-2">
                {tkType === 'chargeable_repair' && (
                  <input
                    type="number"
                    min="0"
                    placeholder="₹ Charge"
                    value={tkCharge || ''}
                    onChange={(e) => setTkCharge(Number(e.target.value) || 0)}
                    className="w-24 h-9 px-2 rounded-lg border border-slate-300 font-mono"
                  />
                )}
                <button type="submit" className="flex-1 h-9 px-4 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">
                  Save Ticket
                </button>
              </div>
            </form>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-600 uppercase text-[10.5px] font-bold border-b border-slate-200">
                  <th className="py-2.5 px-3">Ticket #</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Handover &amp; Coverage</th>
                  <th className="py-2.5 px-3">Issue</th>
                  <th className="py-2.5 px-3">Type / Fee</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {serviceTickets.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <span className="text-xs font-bold text-slate-600">No service tickets logged yet.</span>
                        <button
                          type="button"
                          onClick={() => setShowTicketForm(true)}
                          className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs cursor-pointer"
                        >
                          + Log Service Ticket
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  serviceTickets.map((tk) => {
                    const cov = computeWarrantyStatus(tk.handoverDate);
                    return (
                      <tr key={tk.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono font-bold text-blue-700">{tk.ticketNumber}</td>
                        <td className="py-2.5 px-3 font-semibold">{tk.customerName}</td>
                        <td className="py-2.5 px-3 text-[11px]">
                          Handover: {tk.handoverDate}
                          <br />
                          <span className={cov.profileWarrantyActive ? 'text-emerald-700 font-semibold' : 'text-red-600'}>
                            Profile 10Y: {cov.profileWarrantyActive ? 'Active' : 'Expired'}
                          </span>{' '}
                          •{' '}
                          <span className={cov.hardwareWarrantyActive ? 'text-emerald-700 font-semibold' : 'text-amber-700'}>
                            HW 1Y: {cov.hardwareWarrantyActive ? 'Active' : 'Expired'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">{tk.issueSummary}</td>
                        <td className="py-2.5 px-3 font-mono">
                          {tk.serviceType === 'free_warranty' ? 'Warranty (₹0)' : formatINR(tk.chargeAmount)}
                        </td>
                        <td className="py-2.5 px-3">
                          <select
                            value={tk.status}
                            onChange={(e) => onSaveServiceTicket({ ...tk, status: e.target.value as ServiceTicket['status'] })}
                            className="h-7 px-2 rounded border border-slate-300 bg-white font-bold"
                          >
                            <option value="open">Open</option>
                            <option value="scheduled">Scheduled</option>
                            <option value="resolved">Resolved</option>
                            <option value="closed">Closed</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
