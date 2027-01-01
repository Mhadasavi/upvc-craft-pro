import React, { useState, useEffect } from 'react';
import {
  BusinessProfile,
  Customer,
  DimensionDisplayMode,
  DiscountType,
  ExtraCharge,
  QuotationItem,
  QuotationPrintTemplate,
  PrintOptions,
  QuotationPackageTier,
  QuotationSitePhoto,
  SubscriptionTier,
  SupplyNature,
} from '../../types';
import {
  computeMultiRateInvoiceSummary,
  explainSupplyTaxTreatment,
  formatINR,
  formatItemPanelConfigBadge,
  formatRoundOff,
  generateWhatsAppMessage,
  getItemDimensionDisplays,
} from '../../utils/calculations';
import { ElevationDiagram } from '../../utils/elevationSvg';
import { parseGstinStructure, resolvePlaceOfSupply } from '../../utils/gstLookup';
import {
  buildDocumentFilename,
  printDocument,
  generateQuotationPrintHtml,
} from '../../utils/printDocument';
import {
  buildQuotationBoqXlsx,
  buildQuotationDocx,
  downloadBinaryFile,
} from '../../utils/exportFormats';
import { buildPackageComparisonTiers } from '../../utils/phase2WorkshopDocs';
import { buildQuotationMailtoUrl } from '../../utils/emailDispatch';
import {
  dispatchWhatsAppCloudApi,
  downloadPdfFile,
  generatePdfFileFromHtml,
  invokeNativePdfShare,
  preloadPdfEngine,
  sharePdfDocumentViaWhatsApp,
} from '../../utils/pdfShare';
import { isSupabaseConfigured } from '../../utils/supabaseClient';
import { useBodyScrollLock, useRegisterBackDismiss } from '../../utils/backNavigation';
import {
  X,
  Printer,
  Download,
  Receipt,
  Truck,
  Package,
  ArrowUpCircle,
  Tag,
  Compass,
  FileSpreadsheet,
  Crown,
  Hammer,
  MessageSquare,
  Mail,
  Loader2,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
} from 'lucide-react';

interface PrintQuoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  orgId?: string;
  quoteId?: string;
  quoteNumber: string;
  date: string;
  validUntil: string;
  customer: Customer;
  items: QuotationItem[];
  profile: BusinessProfile;
  extraCharges?: ExtraCharge[];
  discountType?: DiscountType;
  discountValue?: number;
  supplyNature?: SupplyNature;
  defaultTemplate?: QuotationPrintTemplate;
  gstRate?: number;
  hsnCode?: string;
  initialAutoRoundOff?: boolean;
  approvedAt?: string;
  approvedByName?: string;
  customerSignatureUrl?: string;
  sitePhotos?: QuotationSitePhoto[];
  packageTiers?: QuotationPackageTier[];
  selectedPackageTierId?: string;
  subscriptionTier?: SubscriptionTier;
  onConvertToInvoice?: () => void;
}

const TEMPLATES: {
  id: QuotationPrintTemplate;
  label: string;
  icon: React.ReactNode;
  desc: string;
}[] = [
  {
    id: 'architectural',
    label: 'Architectural CAD',
    icon: <Compass className="w-3.5 h-3.5" />,
    desc: 'CAD elevations & engineering specs',
  },
  {
    id: 'compact',
    label: 'Executive B2B',
    icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
    desc: 'Dense contractor schedule',
  },
  {
    id: 'builder_boq',
    label: 'Builder / Architect BOQ',
    icon: <FileSpreadsheet className="w-3.5 h-3.5 text-teal-600" />,
    desc: 'Landscape HSN/UQC/GST BOQ table',
  },
  {
    id: 'premium',
    label: 'Luxury Proposal',
    icon: <Crown className="w-3.5 h-3.5 text-amber-500" />,
    desc: 'Gold & navy client presentation',
  },
  {
    id: 'workshop',
    label: 'Workshop Slip',
    icon: <Hammer className="w-3.5 h-3.5 text-blue-500" />,
    desc: 'Production & site slip (no pricing)',
  },
];

export const PrintQuoteModal: React.FC<PrintQuoteModalProps> = ({
  isOpen,
  onClose,
  orgId,
  quoteId,
  quoteNumber,
  date,
  validUntil,
  customer,
  items,
  profile,
  extraCharges = [],
  discountType = 'percent',
  discountValue = 0,
  supplyNature = 'composite_installation',
  defaultTemplate = 'architectural',
  gstRate = 18,
  hsnCode = '39252000',
  initialAutoRoundOff = true,
  approvedAt,
  approvedByName,
  customerSignatureUrl,
  sitePhotos,
  packageTiers: propPackageTiers,
  selectedPackageTierId,
  subscriptionTier,
  onConvertToInvoice,
}) => {
  const [includePackageComparison, setIncludePackageComparison] = useState(
    Boolean(propPackageTiers && propPackageTiers.length > 0)
  );
  const [selectedTemplate, setSelectedTemplate] = useState<QuotationPrintTemplate>(defaultTemplate);
  const [showCadDiagrams, setShowCadDiagrams] = useState<boolean>(true);
  const [showDiagramDimensions, setShowDiagramDimensions] = useState<boolean>(true);
  const [showDiagramTags, setShowDiagramTags] = useState<boolean>(true);
  const [showDiagramArrows, setShowDiagramArrows] = useState<boolean>(true);
  const [showLocationTags, setShowLocationTags] = useState<boolean>(true);
  const [showMaterialSpecs, setShowMaterialSpecs] = useState<boolean>(true);
  const [showSignatures, setShowSignatures] = useState<boolean>(true);
  const [showBankDetails, setShowBankDetails] = useState<boolean>(true);
  const [showTerms, setShowTerms] = useState<boolean>(true);
  const [applyRoundOff, setApplyRoundOff] = useState<boolean>(initialAutoRoundOff);
  const [dimensionUnit, setDimensionUnit] = useState<DimensionDisplayMode>('in-mm');
  const [showPrintSetup, setShowPrintSetup] = useState<boolean>(false);
  const [showMoreActions, setShowMoreActions] = useState<boolean>(false);

  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isSharingPdf, setIsSharingPdf] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [readyPdfFile, setReadyPdfFile] = useState<File | null>(null);

  useEffect(() => {
    if (isOpen) {
      preloadPdfEngine();
      setApplyRoundOff(initialAutoRoundOff);
    }
  }, [isOpen, initialAutoRoundOff]);

  useRegisterBackDismiss(isOpen, onClose);
  useBodyScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const totalArea = items.reduce((acc, i) => acc + i.totalAreaSqFt, 0);
  const totalUnits = items.reduce((acc, i) => acc + i.quantity, 0);
  const anyFitting = items.some((i) => i.accessories.siteFitting);
  const siteFittingTotal = items.reduce(
    (sum, i) =>
      sum + (i.pricingMode !== 'fixed_unit' && i.accessories.siteFitting ? i.totalAreaSqFt * (i.fittingCostPerSqFt ?? 40) : 0),
    0
  );
  const materialBaseTotal = items.reduce((sum, i) => {
    const fittingCost =
      i.pricingMode !== 'fixed_unit' && i.accessories.siteFitting ? i.totalAreaSqFt * (i.fittingCostPerSqFt ?? 40) : 0;
    return sum + (i.itemTotal - fittingCost);
  }, 0);
  const resolvedPos =
    resolvePlaceOfSupply(customer.shippingState || customer.state, customer.gstin) ||
    resolvePlaceOfSupply(profile.state, profile.gstin) ||
    '';
  const treatment = explainSupplyTaxTreatment({
    sellerGstin: profile.gstin,
    sellerState: profile.state,
    customerGstin: customer.gstin,
    shipToGstin: customer.shippingGstin,
    customerState: customer.shippingState || customer.state,
    placeOfSupply: resolvedPos,
    customerType: customer.customerType,
    taxpayerScheme: profile.taxpayerScheme || 'regular',
  });
  const quoteTaxSnap = computeMultiRateInvoiceSummary({
    items,
    extraCharges,
    billDiscountType: discountType,
    billDiscountValue: discountValue,
    taxpayerScheme: profile.taxpayerScheme || 'regular',
    defaultGstRate: gstRate,
    isIntraState: treatment.isIntraState,
    supplyReason: treatment.supplyReason,
    applyRoundOff,
    profile,
    placeOfSupply: resolvedPos,
  });
  const { taxableSubtotal, totalGst: gst, roundOff, grandTotal } = quoteTaxSnap;

  // Clean shop & customer address formatting (no stale defaults or dangling separators)
  const shopCityState = [profile.city, profile.state]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(', ');
  const shopCityStatePin = shopCityState
    ? profile.pinCode?.trim()
      ? `${shopCityState} - ${profile.pinCode.trim()}`
      : shopCityState
    : (profile.pinCode || '').trim();
  const shopFullAddress = [profile.address?.trim(), shopCityStatePin].filter(Boolean).join(', ');

  const siteAddressText = (customer.shippingAddress || customer.address || '').trim();
  const siteCityText = (customer.shippingCity || customer.city || '').trim();
  const resolvedCustomerState = (
    customer.shippingState ||
    (customer.gstin ? parseGstinStructure(customer.gstin)?.stateName : '') ||
    ''
  ).trim();
  const customerCityStateLine = [siteCityText, resolvedCustomerState].filter(Boolean).join(', ');
  const customerSingleLineSite = [siteAddressText, customerCityStateLine].filter(Boolean).join(', ');

  const activePackageTiers = includePackageComparison
    ? propPackageTiers && propPackageTiers.length > 0
      ? propPackageTiers
      : buildPackageComparisonTiers(items, gstRate)
    : undefined;

  const getPrintOpts = (): PrintOptions => ({
    template: selectedTemplate,
    showCadDiagrams,
    showDiagramDimensions,
    showDiagramTags,
    showDiagramArrows,
    showLocationTags,
    showMaterialSpecs,
    showSignatures,
    showBankDetails,
    showTerms,
    dimensionUnit,
    gstRate,
    hsnCode,
    applyRoundOff,
    roundOff,
    discountType,
    discountValue,
    supplyNature,
    approvedAt,
    approvedByName,
    customerSignatureUrl,
    sitePhotos,
    packageTiers: activePackageTiers,
    selectedPackageTierId,
    subscriptionTier,
  });

  const handleExportExcel = () => {
    const bytes = buildQuotationBoqXlsx(
      {
        quoteNumber,
        date,
        validUntil,
        customer,
        items,
        extraCharges,
        discountType,
        discountValue,
        gstRate,
        autoRoundOff: applyRoundOff,
        supplyNature,
        packageTiers: activePackageTiers,
      },
      profile
    );
    const filename = buildDocumentFilename(customer.companyName || customer.name, quoteNumber, 'xlsx');
    downloadBinaryFile(
      bytes,
      filename,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  };

  const handleExportWord = () => {
    const bytes = buildQuotationDocx(
      {
        quoteNumber,
        date,
        validUntil,
        customer,
        items,
        extraCharges,
        discountType,
        discountValue,
        gstRate,
        autoRoundOff: applyRoundOff,
        supplyNature,
        packageTiers: activePackageTiers,
      },
      profile
    );
    const filename = buildDocumentFilename(customer.companyName || customer.name, quoteNumber, 'docx');
    downloadBinaryFile(
      bytes,
      filename,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
  };

  const handlePrint = () => {
    const html = generateQuotationPrintHtml(
      quoteNumber,
      date,
      validUntil,
      customer,
      items,
      profile,
      extraCharges,
      selectedTemplate,
      getPrintOpts()
    );
    const docFilename = buildDocumentFilename(customer.companyName || customer.name, quoteNumber);
    const res = printDocument(html, docFilename);
    if (res.fallbackDownloaded) {
      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 2500);
    }
  };

  const handleDownloadPdf = async () => {
    if (isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      const html = generateQuotationPrintHtml(
        quoteNumber,
        date,
        validUntil,
        customer,
        items,
        profile,
        extraCharges,
        selectedTemplate,
        getPrintOpts()
      );
      const pdfFile = await generatePdfFileFromHtml(
        html,
        customer.companyName || customer.name,
        quoteNumber
      );
      downloadPdfFile(pdfFile, pdfFile.name);
      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 2500);
    } catch (err: any) {
      const refId = err?.diagnosticEventId ? ` (Ref: ${err.diagnosticEventId})` : '';
      setShareFeedback(`Could not export quotation PDF${refId}. Please retry.`);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleSharePdfWhatsApp = async () => {
    if (isSharingPdf) return;
    setIsSharingPdf(true);
    setShareFeedback(null);
    setReadyPdfFile(null);
    try {
      const html = generateQuotationPrintHtml(
        quoteNumber,
        date,
        validUntil,
        customer,
        items,
        profile,
        extraCharges,
        selectedTemplate,
        getPrintOpts()
      );
      const customerLabel = customer.companyName ? `${customer.companyName} (${customer.name})` : customer.name;
      const encodedMsg = generateWhatsAppMessage(profile.shopName, quoteNumber, customerLabel, items, grandTotal);
      const res = await sharePdfDocumentViaWhatsApp({
        htmlContent: html,
        customerName: customer.companyName || customer.name,
        docNumber: quoteNumber,
        customerPhone: customer.mobile,
        encodedWhatsappMessage: encodedMsg,
      });
      if (res.status === 'needs_gesture' && res.pdfFile) {
        setReadyPdfFile(res.pdfFile);
        setShareFeedback(res.message);
      } else if (res.status !== 'cancelled') {
        setShareFeedback(res.message);
        setTimeout(() => setShareFeedback(null), 7000);
      }
    } catch (err: any) {
      const refId = err?.diagnosticEventId ? ` (Ref: ${err.diagnosticEventId})` : '';
      setShareFeedback(`Could not share quotation PDF${refId}. Please retry or download manually.`);
    } finally {
      setIsSharingPdf(false);
    }
  };

  const handleCloudWhatsApp = async () => {
    if (!customer.mobile) {
      setShareFeedback('Add a customer mobile number before sending via WhatsApp Cloud API.');
      return;
    }
    setIsSharingPdf(true);
    setShareFeedback(null);
    const plainMsg = `Quotation ${quoteNumber} from ${profile.shopName} for ${customer.companyName || customer.name}. Total: ${formatINR(grandTotal)}. Valid until ${validUntil}.`;
    const res = await dispatchWhatsAppCloudApi({
      orgId,
      recipientPhone: customer.mobile,
      docType: 'quotation',
      docId: quoteId || quoteNumber,
      docNumber: quoteNumber,
      message: plainMsg,
    });
    setIsSharingPdf(false);
    setShareFeedback(
      res.ok
        ? `Sent via WhatsApp Cloud API (Msg ID: ${res.messageId || 'accepted'})!`
        : `WhatsApp Cloud API: ${res.error}`
    );
  };

  const handleInstantTapShare = async () => {
    if (!readyPdfFile) return;
    try {
      const status = await invokeNativePdfShare(readyPdfFile);
      if (status === 'shared') {
        setShareFeedback(`Shared ${readyPdfFile.name} via share sheet.`);
        setReadyPdfFile(null);
      } else if (status === 'unsupported') {
        downloadPdfFile(readyPdfFile, readyPdfFile.name);
        setShareFeedback(`Downloaded ${readyPdfFile.name} — attach it in WhatsApp.`);
        setReadyPdfFile(null);
      }
    } catch {
      downloadPdfFile(readyPdfFile, readyPdfFile.name);
      setShareFeedback(`Downloaded ${readyPdfFile.name} — attach it in WhatsApp.`);
      setReadyPdfFile(null);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-hidden overscroll-contain printable-modal-overlay"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[96dvh] overflow-hidden flex flex-col mx-auto printable-modal-container"
      >
        {/* Top Controls Bar (Hidden on print) */}
        <div className="p-3 sm:px-5 sm:py-3.5 border-b border-slate-200 bg-slate-100 flex flex-col gap-2 shrink-0 no-print">
          {/* Main Action Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-bold text-slate-800 whitespace-nowrap">Print / PDF Preview</span>
                <span className="text-xs text-blue-700 font-mono font-bold whitespace-nowrap">({quoteNumber})</span>
              </div>
              <button
                onClick={onClose}
                className="sm:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200 transition-colors shrink-0"
                type="button"
                aria-label="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {onConvertToInvoice && (
                <button
                  onClick={() => {
                    onClose();
                    onConvertToInvoice();
                  }}
                  className="hidden sm:inline-flex h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold items-center gap-1.5 transition-colors shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
                  type="button"
                  title="Generate official GST Tax Invoice from this quotation"
                >
                  <Receipt className="w-3.5 h-3.5 shrink-0" />
                  <span>Create GST Invoice</span>
                </button>
              )}

              <button
                onClick={handleSharePdfWhatsApp}
                disabled={isSharingPdf}
                className="h-8 px-2.5 sm:px-3 rounded-lg bg-[#16a34a] hover:bg-[#15803d] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
                type="button"
                title="Generate PDF document and share via WhatsApp"
              >
                {isSharingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="sm:hidden">{isSharingPdf ? 'PDF...' : 'WhatsApp'}</span>
                <span className="hidden sm:inline">{isSharingPdf ? 'Preparing PDF...' : 'WhatsApp PDF'}</span>
              </button>

              {isSupabaseConfigured && (
                <button
                  onClick={handleCloudWhatsApp}
                  disabled={isSharingPdf}
                  className="hidden sm:inline-flex h-8 px-2.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 text-xs font-bold items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  type="button"
                  title="Send automated text update via WhatsApp"
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden md:inline">Cloud WA</span>
                </button>
              )}

              <button
                onClick={() => setIncludePackageComparison((v) => !v)}
                className={`hidden md:inline-flex h-8 px-2.5 rounded-lg border text-xs font-bold items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  includePackageComparison
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
                type="button"
                title="Toggle 3-Tier Package Comparison (Economy / Standard / Premium)"
              >
                <Package className="w-3.5 h-3.5 shrink-0" />
                <span>3 Tiers</span>
              </button>

              <button
                onClick={() => {
                  const mailUrl = buildQuotationMailtoUrl({
                    quoteNumber,
                    date,
                    validUntil,
                    customer,
                    items,
                    profile,
                    grandTotal,
                  });
                  window.location.href = mailUrl;
                }}
                className="hidden sm:inline-flex h-8 px-2.5 rounded-lg bg-slate-100 border border-slate-300 text-slate-800 hover:bg-slate-200 text-xs font-bold items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                type="button"
                title="Dispatch Quotation Summary via Email"
              >
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span>Email</span>
              </button>

              <button
                onClick={handleExportExcel}
                className="hidden sm:inline-flex h-8 px-2.5 rounded-lg bg-teal-50 border border-teal-300 text-teal-800 hover:bg-teal-100 text-xs font-bold items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                type="button"
                title="Export Quotation BOQ as Excel (.xlsx)"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span>Excel</span>
              </button>

              <button
                onClick={handleExportWord}
                className="hidden sm:inline-flex h-8 px-2.5 rounded-lg bg-sky-50 border border-sky-300 text-sky-800 hover:bg-sky-100 text-xs font-bold items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                type="button"
                title="Export Quotation Proposal as Word (.docx)"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>Word</span>
              </button>

              <button
                onClick={handleDownloadPdf}
                disabled={isDownloadingPdf}
                className="h-8 px-2.5 sm:px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
                type="button"
                title="Download A4 PDF directly with all CAD diagrams & graphics"
              >
                {isDownloadingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Download className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{isDownloadingPdf ? 'Saving...' : 'Save PDF'}</span>
              </button>

              <button
                onClick={handlePrint}
                className="h-8 px-3 sm:px-4 rounded-lg bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-blue-700 transition-colors shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
                type="button"
                title="Open print dialog"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>Print</span>
              </button>

              <div className="relative sm:hidden">
                <button
                  type="button"
                  onClick={() => setShowMoreActions((prev) => !prev)}
                  className="h-8 px-2.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold inline-flex items-center gap-1 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  aria-expanded={showMoreActions}
                  aria-label="More export and sharing options"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                  <span>More</span>
                </button>
                {showMoreActions && (
                  <div className="absolute right-0 mt-1.5 w-52 rounded-xl bg-white border border-slate-200 shadow-lg py-1 z-30">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreActions(false);
                        setIncludePackageComparison((v) => !v);
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-bold text-blue-700 hover:bg-blue-50 flex items-center gap-2 cursor-pointer"
                    >
                      <Package className="w-3.5 h-3.5 shrink-0" />
                      <span>{includePackageComparison ? 'Hide 3-Tier Compare' : 'Compare 3 Tiers'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreActions(false);
                        handleExportExcel();
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-bold text-teal-800 hover:bg-teal-50 flex items-center gap-2 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                      <span>Export Excel (.xlsx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreActions(false);
                        handleExportWord();
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-bold text-sky-800 hover:bg-sky-50 flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Export Word (.docx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreActions(false);
                        window.location.href = buildQuotationMailtoUrl({
                          quoteNumber,
                          date,
                          validUntil,
                          customer,
                          items,
                          profile,
                          grandTotal,
                        });
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-bold text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      <span>Email Quote Summary</span>
                    </button>
                    {onConvertToInvoice && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreActions(false);
                          onClose();
                          onConvertToInvoice();
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-bold text-emerald-700 hover:bg-emerald-50 flex items-center gap-2 cursor-pointer"
                      >
                        <Receipt className="w-3.5 h-3.5 shrink-0" />
                        <span>Create GST Invoice</span>
                      </button>
                    )}
                    {isSupabaseConfigured && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreActions(false);
                          handleCloudWhatsApp();
                        }}
                        disabled={isSharingPdf}
                        className="w-full px-3 py-2 text-left text-xs font-bold text-emerald-800 hover:bg-emerald-50 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                        <span>Send Cloud WhatsApp</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <button
                onClick={onClose}
                className="hidden sm:inline-flex p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200 transition-colors shrink-0"
                type="button"
                aria-label="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Mobile Print & CAD Setup Summary Toggle (keeps document preview spacious on phones) */}
          <div className="sm:hidden flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/80">
            <span className="text-[11px] text-slate-600 font-medium truncate">
              {TEMPLATES.find((t) => t.id === selectedTemplate)?.label} •{' '}
              {showCadDiagrams || selectedTemplate === 'workshop'
                ? showDiagramDimensions && showDiagramTags && showDiagramArrows
                  ? 'Full CAD'
                  : showDiagramDimensions && showDiagramTags
                  ? 'W×H + Tags'
                  : showDiagramDimensions
                  ? 'Just W×H'
                  : 'Plain Frame'
                : 'No CAD'}
            </span>
            <button
              type="button"
              onClick={() => setShowPrintSetup((prev) => !prev)}
              className="h-7 px-2.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              aria-expanded={showPrintSetup}
            >
              <SlidersHorizontal className="w-3 h-3 text-blue-600" />
              <span>Print &amp; CAD Setup</span>
              {showPrintSetup ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          </div>

          {/* Template Selector & Options Toolbar (Collapsible on mobile, always shown on sm+) */}
          <div className={`${showPrintSetup ? 'flex' : 'hidden sm:flex'} flex-col gap-2.5 pt-2 border-t border-slate-200/80`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Template Selector Pills */}
            <div className="flex items-center gap-1.5 bg-slate-200/80 p-1 rounded-xl overflow-x-auto max-w-full">
              {TEMPLATES.map((tmpl) => {
                const isActive = selectedTemplate === tmpl.id;
                return (
                  <button
                    key={tmpl.id}
                    onClick={() => setSelectedTemplate(tmpl.id)}
                    className={`h-7 px-2.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-white text-blue-900 shadow-xs ring-1 ring-slate-300'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                    }`}
                    type="button"
                    title={tmpl.desc}
                  >
                    {tmpl.icon}
                    <span>{tmpl.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Print Options Toggles */}
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <label className="flex items-center gap-1.5 font-medium text-slate-700">
                <span>Dimensions:</span>
                <select
                  value={dimensionUnit}
                  onChange={(e) => setDimensionUnit(e.target.value as DimensionDisplayMode)}
                  className="h-7 px-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  <option value="in-mm">Inches + mm</option>
                  <option value="all">All (in + mm + ft)</option>
                  <option value="in">Inches Only (in)</option>
                  <option value="mm">Millimeters Only (mm)</option>
                  <option value="ft">Feet Only (ft)</option>
                </select>
              </label>
              {selectedTemplate !== 'workshop' && (
                <label className="flex items-center gap-1.5 cursor-pointer font-medium select-none hover:text-slate-900">
                  <input
                    type="checkbox"
                    checked={showCadDiagrams}
                    onChange={(e) => setShowCadDiagrams(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span>CAD Elevations</span>
                </label>
              )}
              <label className="flex items-center gap-1.5 cursor-pointer font-medium select-none hover:text-slate-900">
                <input
                  type="checkbox"
                  checked={showLocationTags}
                  onChange={(e) => setShowLocationTags(e.target.checked)}
                  className="rounded text-blue-600 focus:ring-blue-500"
                />
                <span>Location Tags</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer font-medium select-none hover:text-slate-900">
                <input
                  type="checkbox"
                  checked={showMaterialSpecs}
                  onChange={(e) => setShowMaterialSpecs(e.target.checked)}
                  className="rounded text-blue-600 focus:ring-blue-500"
                />
                <span>Profile &amp; Glass Specs</span>
              </label>
              {selectedTemplate !== 'workshop' && (
                <label className="flex items-center gap-1.5 cursor-pointer font-medium select-none hover:text-slate-900">
                  <input
                    type="checkbox"
                    checked={showBankDetails}
                    onChange={(e) => setShowBankDetails(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span>Bank Details</span>
                </label>
              )}
              {selectedTemplate !== 'workshop' && (
                <label className="flex items-center gap-1.5 cursor-pointer font-medium select-none hover:text-slate-900">
                  <input
                    type="checkbox"
                    checked={showTerms}
                    onChange={(e) => setShowTerms(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span>Terms &amp; Scope</span>
                </label>
              )}
              {selectedTemplate !== 'workshop' && (
                <label className="flex items-center gap-1.5 cursor-pointer font-medium select-none hover:text-slate-900">
                  <input
                    type="checkbox"
                    checked={showSignatures}
                    onChange={(e) => setShowSignatures(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span>Signatures</span>
                </label>
              )}
              {selectedTemplate !== 'workshop' && (
                <label className="flex items-center gap-1.5 cursor-pointer font-medium select-none hover:text-slate-900">
                  <input
                    type="checkbox"
                    checked={applyRoundOff}
                    onChange={(e) => setApplyRoundOff(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span>Round Off (₹1)</span>
                </label>
              )}
            </div>
          </div>

          {(showCadDiagrams || selectedTemplate === 'workshop') && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-1.5 rounded-xl bg-white/90 border border-slate-200/90 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-slate-700 mr-1">CAD View:</span>
                {[
                  {
                    id: 'full',
                    label: 'Full CAD',
                    active: showDiagramDimensions && showDiagramTags && showDiagramArrows,
                    onClick: () => {
                      setShowDiagramDimensions(true);
                      setShowDiagramTags(true);
                      setShowDiagramArrows(true);
                    },
                  },
                  {
                    id: 'dims-tags',
                    label: 'W×H + Tags',
                    active: showDiagramDimensions && showDiagramTags && !showDiagramArrows,
                    onClick: () => {
                      setShowDiagramDimensions(true);
                      setShowDiagramTags(true);
                      setShowDiagramArrows(false);
                    },
                  },
                  {
                    id: 'just-wh',
                    label: 'Just W×H',
                    active: showDiagramDimensions && !showDiagramTags && !showDiagramArrows,
                    onClick: () => {
                      setShowDiagramDimensions(true);
                      setShowDiagramTags(false);
                      setShowDiagramArrows(false);
                    },
                  },
                  {
                    id: 'plain',
                    label: 'Plain Frame',
                    active: !showDiagramDimensions && !showDiagramTags && !showDiagramArrows,
                    onClick: () => {
                      setShowDiagramDimensions(false);
                      setShowDiagramTags(false);
                      setShowDiagramArrows(false);
                    },
                  },
                ].map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={preset.onClick}
                    className={`h-6 px-2.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      preset.active
                        ? 'bg-blue-600 text-white shadow-2xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-slate-700">
                <label className="flex items-center gap-1.5 cursor-pointer font-medium select-none hover:text-slate-900">
                  <input
                    type="checkbox"
                    checked={showDiagramDimensions}
                    onChange={(e) => setShowDiagramDimensions(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span>W×H on Diagram</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer font-medium select-none hover:text-slate-900">
                  <input
                    type="checkbox"
                    checked={showDiagramTags}
                    onChange={(e) => setShowDiagramTags(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span>Glass / Mesh / Fixed Tags</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer font-medium select-none hover:text-slate-900">
                  <input
                    type="checkbox"
                    checked={showDiagramArrows}
                    onChange={(e) => setShowDiagramArrows(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span>Opening Arrows</span>
                </label>
              </div>
            </div>
          )}
          </div>

          {shareFeedback && (
            <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
              <span>{shareFeedback}</span>
              <div className="flex items-center gap-2">
                {readyPdfFile && (
                  <button
                    type="button"
                    onClick={handleInstantTapShare}
                    className="px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Send PDF Now
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShareFeedback(null);
                    setReadyPdfFile(null);
                  }}
                  className="text-emerald-700 hover:text-emerald-950 font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Printable Paper Viewport */}
        <div className="overflow-y-auto overscroll-contain flex-1 p-6 sm:p-10 bg-white text-slate-900 printable-sheet">
          {/* ==================== 1. WORKSHOP FABRICATION SLIP VIEW ==================== */}
          {selectedTemplate === 'workshop' && (
            <div className="space-y-6">
              {/* Slip Header */}
              <div className="p-4 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500 text-slate-950">
                      Workshop Production Slip
                    </span>
                    <span className="text-xs text-emerald-400 font-semibold">Zero Financials Visible</span>
                  </div>
                  <h2 className="text-lg font-bold mt-1 tracking-tight">WORKSHOP FABRICATION &amp; SITE INSTALLATION SLIP</h2>
                  <p className="text-xs text-slate-400">Shop: {profile.shopName} • Phone: {profile.mobile}</p>
                </div>
                <div className="text-left sm:text-right">
                  <div className="text-xs text-slate-400">Order Ref:</div>
                  <div className="font-mono text-base font-bold text-sky-400">{quoteNumber}</div>
                  <div className="text-xs text-slate-300 font-mono">Date: {date}</div>
                </div>
              </div>

              {/* Customer & Site Location Box */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="font-bold text-slate-500 uppercase text-[10px] block mb-1">Customer &amp; Site Contact:</span>
                  <p className="font-bold text-sm text-slate-900">{customer.companyName || customer.name}</p>
                  <p className="text-slate-700 font-medium">{customer.name}</p>
                  <p className="font-mono text-slate-600">Phone: {customer.mobile}</p>
                </div>
                <div>
                  <span className="font-bold text-slate-500 uppercase text-[10px] block mb-1">Installation Site Address:</span>
                  <p className="font-medium text-slate-900">{customerSingleLineSite}</p>
                  <p className="text-sky-700 font-semibold mt-1">
                    Total Units: {totalUnits} Units • Total Area: {totalArea.toFixed(2)} Sq.Ft
                  </p>
                </div>
              </div>

              {/* Items Table with mm and inches */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-2">
                  Window &amp; Door Cutting and Fabrication Schedule
                </h3>
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px] border-y border-slate-300">
                      <th className="py-2 px-3 text-center w-12">Tag</th>
                      <th className="py-2 px-3 text-center w-48">Elevation Diagram</th>
                      <th className="py-2 px-3">System &amp; Specifications</th>
                      <th className="py-2 px-3 text-right">Dimensions</th>
                      <th className="py-2 px-3 text-center">Qty</th>
                      <th className="py-2 px-3 text-center">Area</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {items.map((item, idx) => {
                      const dims = getItemDimensionDisplays(item, dimensionUnit);
                      return (
                      <tr key={item.id} className="text-xs">
                        <td className="py-3 px-3 text-center font-mono font-bold text-blue-900 align-top">
                          #{idx + 1}
                          {showLocationTags && (
                            <div className="text-[10px] bg-blue-50 text-blue-700 px-1 py-0.5 rounded mt-1 font-sans">
                              {item.locationTag || 'General'}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-2 text-center w-48 align-middle">
                          <ElevationDiagram
                            item={item}
                            className="w-[180px] h-[130px] mx-auto"
                            showDimensions={showDiagramDimensions}
                            showPanelTags={showDiagramTags}
                            showOpeningArrows={showDiagramArrows}
                          />
                        </td>
                        <td className="py-3 px-3 align-top space-y-1">
                          <p className="font-bold text-slate-900">
                            {item.name}
                            {(() => {
                              const cfgBadge = formatItemPanelConfigBadge(item);
                              return cfgBadge ? (
                                <span className="ml-1.5 text-[10.5px] font-semibold text-indigo-700">
                                  ({cfgBadge})
                                </span>
                              ) : null;
                            })()}
                          </p>
                          {showMaterialSpecs && (
                            <>
                              <p className="text-[11px] text-slate-600"><strong>Profile:</strong> {item.profileBrand} ({item.colorFoil || 'White'})</p>
                              <p className="text-[11px] text-blue-700 font-medium"><strong>Glass:</strong> {item.glassPackage}</p>
                              <p className="text-[10.5px] text-slate-500">
                                {item.accessories.mosquitoMesh ? '✓ SS304 Mesh' : '✕ No Mesh'}
                                {item.accessories.siteFitting ? ' • ✓ Installation Required' : ''}
                              </p>
                            </>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono align-top whitespace-nowrap">
                          <div className="font-bold">{dims.primary}</div>
                          {dims.secondary && (
                            <div className="text-[10.5px] text-slate-500">{dims.secondary}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold text-base align-top">{item.quantity}</td>
                        <td className="py-3 px-3 text-center font-mono align-top">{item.totalAreaSqFt.toFixed(2)} sq.ft</td>
                        <td className="py-3 px-3 align-top text-[10.5px] text-slate-600 space-y-0.5">
                          <div>☐ Cut &amp; Welded</div>
                          <div>☐ Hardware Fitted</div>
                          <div>☐ Glazed</div>
                          <div>☐ QC Passed</div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Quality & Installation Checklist */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <h4 className="font-bold uppercase text-[11px] text-slate-800 mb-2">On-Site Installation &amp; Inspection Checklist:</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
                  <div>☐ Wall opening plumb, level &amp; diagonal checked (&lt; 3mm)</div>
                  <div>☐ Fasteners anchored with nylon plugs at 300mm pitch</div>
                  <div>☐ Double EPDM weather gasket seated continuously</div>
                  <div>☐ Neutral-cure silicone weather sealant bead applied externally</div>
                  <div>☐ Sash alignment &amp; smooth multi-point lock operation tested</div>
                  <div>☐ Protective foil intact until client handover</div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== 2. EXECUTIVE B2B SCHEDULE VIEW ==================== */}
          {selectedTemplate === 'compact' && (
            <div className="space-y-5">
              {/* Compact Header */}
              <div className="flex justify-between items-start pb-4 border-b-2 border-slate-900">
                <div>
                  <h1 className="text-xl font-extrabold text-slate-900">{profile.shopName}</h1>
                  {shopFullAddress && <p className="text-xs text-slate-600">{shopFullAddress}</p>}
                  <p className="text-xs text-slate-600 font-mono">GSTIN: {profile.gstin} • Mobile: {profile.mobile}</p>
                </div>
                <div className="text-right">
                  <span className="text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-white uppercase tracking-wider">
                    B2B Quotation Schedule
                  </span>
                  <div className="font-mono text-base font-bold text-blue-900 mt-1">{quoteNumber}</div>
                  <div className="text-xs text-slate-600 font-mono">Date: {date} | Valid: {validUntil}</div>
                </div>
              </div>

              {/* Customer Box */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex justify-between gap-4 text-xs">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Quotation Issued To:</span>
                  <p className="font-bold text-sm text-slate-900">{customer.companyName || customer.name}</p>
                  <p className="text-slate-600 font-mono">Contact: {customer.name} • {customer.mobile}</p>
                  {customer.gstin && <p className="font-mono text-blue-700 font-semibold">GSTIN: {customer.gstin}</p>}
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Site Location:</span>
                  <p className="font-medium text-slate-900">{customerSingleLineSite}</p>
                  <p className="text-emerald-700 font-semibold">{totalUnits} Units • {totalArea.toFixed(2)} Sq.Ft</p>
                </div>
              </div>

              {/* Compact Schedule Table */}
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white font-bold uppercase text-[10px]">
                    <th className="py-2 px-2 text-center w-8">#</th>
                    {showCadDiagrams && <th className="py-2 px-2 text-center w-28">CAD View</th>}
                    <th className="py-2 px-3">Description &amp; Specification</th>
                    <th className="py-2 px-3 text-right">Dimensions</th>
                    <th className="py-2 px-3 text-center">Qty</th>
                    <th className="py-2 px-3 text-right">Area (Sq.Ft)</th>
                    <th className="py-2 px-3 text-right">Rate (₹)</th>
                    <th className="py-2 px-3 text-right">Total (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {items.map((item, idx) => (
                    <tr key={item.id} className="text-xs">
                      <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-400">{idx + 1}</td>
                      {showCadDiagrams && (
                        <td className="py-2 px-2 text-center w-28 align-middle">
                          <ElevationDiagram
                            item={item}
                            className="w-[100px] h-[72px] mx-auto"
                            showDimensions={showDiagramDimensions}
                            showPanelTags={showDiagramTags}
                            showOpeningArrows={showDiagramArrows}
                          />
                        </td>
                      )}
                      <td className="py-2.5 px-3">
                        <p className="font-bold text-slate-900">{item.name}</p>
                        {(showLocationTags || showMaterialSpecs) && (
                          <p className="text-[11px] text-slate-500">
                            {showLocationTags && item.locationTag ? (
                              <>
                                <strong className="text-blue-700">{item.locationTag}</strong>
                                {showMaterialSpecs ? ' • ' : ''}
                              </>
                            ) : null}
                            {showMaterialSpecs && (
                              <>
                                {item.profileBrand} • {item.glassPackage}
                                {item.accessories.mosquitoMesh ? ' • Mesh' : ''}
                                {item.accessories.siteFitting ? ' • Installation Inc.' : ''}
                              </>
                            )}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                        {(() => {
                          const dims = getItemDimensionDisplays(item, dimensionUnit);
                          return (
                            <>
                              <div>{dims.primary}</div>
                              {dims.secondary && (
                                <div className="text-[10px] text-slate-400">{dims.secondary}</div>
                              )}
                            </>
                          );
                        })()}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold">{item.quantity}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{item.totalAreaSqFt.toFixed(2)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {item.pricingMode === 'fixed_unit'
                          ? `₹${(item.fixedUnitPrice ?? Math.round(item.itemTotal / (item.quantity || 1))).toLocaleString('en-IN')}/unit`
                          : `₹${item.ratePerSqFt}`}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">{formatINR(item.itemTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Summary Block */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t-2 border-slate-300">
                <div className="text-xs text-slate-600 space-y-1">
                  <p className="font-bold text-slate-800 uppercase text-[10px]">Payment Terms &amp; Bank:</p>
                  <p>• 50% Advance with PO • 40% on material dispatch • 10% on handover</p>
                  {showBankDetails && (
                    <div className="text-[11px] font-mono text-slate-700 pt-1">
                      Bank: {profile.bankName} | A/C: {profile.accountNo} | IFSC: {profile.ifscCode}
                      {profile.upiId?.trim() ? ` | UPI: ${profile.upiId.trim()}` : ''}
                    </div>
                  )}
                </div>

                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span>Taxable Subtotal:</span>
                    <span className="font-mono font-bold">{formatINR(taxableSubtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>GST ({gstRate}% Integrated / CGST+SGST):</span>
                    <span className="font-mono">{formatINR(gst)}</span>
                  </div>
                  {roundOff !== 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>Round Off:</span>
                      <span className="font-mono">{formatRoundOff(roundOff)}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-1 border-t border-slate-300 font-bold text-sm text-blue-900">
                    <span>Grand Total:</span>
                    <span className="font-mono text-base">{formatINR(grandTotal)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== 3. LUXURY PROPOSAL VIEW ==================== */}
          {selectedTemplate === 'premium' && (
            <div className="space-y-6">
              {/* Luxury Navy & Gold Header */}
              <div className="bg-linear-to-r from-slate-950 via-slate-900 to-blue-950 text-white rounded-2xl p-6 border-b-4 border-amber-500 shadow-md flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-white text-slate-900 flex items-center justify-center font-bold text-xl overflow-hidden shadow-xs shrink-0">
                      {profile.companyLogoUrl ? (
                        <img src={profile.companyLogoUrl} alt={profile.shopName} className="w-full h-full object-cover" />
                      ) : (
                        <span>{profile.shopName[0] || 'B'}</span>
                      )}
                    </div>
                    <div>
                      <h1 className="text-2xl font-black tracking-tight">{profile.shopName}</h1>
                      <p className="text-xs text-amber-400 font-semibold">{profile.tagline}</p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-300 mt-2 font-mono">
                    {shopFullAddress ? `${shopFullAddress} • ` : ''}GSTIN: {profile.gstin}
                  </p>
                </div>

                <div className="text-left sm:text-right">
                  <span className="inline-block px-3 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-amber-500 text-slate-950">
                    Luxury Fenestration Proposal
                  </span>
                  <div className="font-mono text-xl font-bold text-white mt-1.5">{quoteNumber}</div>
                  <div className="text-xs text-slate-300 font-mono mt-0.5">Valid Until: {validUntil}</div>
                </div>
              </div>

              {/* Value Badges */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
                  <div className="text-base">🛡️</div>
                  <div className="text-xs font-bold text-slate-900 uppercase">DIN EN 12608</div>
                  <div className="text-[10px] text-slate-500">German Class A Profile</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
                  <div className="text-base">🔇</div>
                  <div className="text-xs font-bold text-slate-900 uppercase">Acoustic Shield</div>
                  <div className="text-[10px] text-slate-500">Up to 38 dB Damping</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
                  <div className="text-base">☀️</div>
                  <div className="text-xs font-bold text-slate-900 uppercase">10-Year Guarantee</div>
                  <div className="text-[10px] text-slate-500">Anti-UV &amp; Warping</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
                  <div className="text-base">🔒</div>
                  <div className="text-xs font-bold text-slate-900 uppercase">Multi-Point Lock</div>
                  <div className="text-[10px] text-slate-500">High Security Transmission</div>
                </div>
              </div>

              {/* Customer Box */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="font-bold text-blue-900 uppercase text-[10px] block mb-1">Prepared Exclusively For:</span>
                  <h4 className="text-base font-bold text-slate-900">{customer.companyName || customer.name}</h4>
                  <p className="text-slate-600 font-medium">Contact: {customer.name} • {customer.mobile}</p>
                </div>
                <div>
                  <span className="font-bold text-blue-900 uppercase text-[10px] block mb-1">Residence &amp; Installation Site:</span>
                  <p className="font-medium text-slate-900">{customerSingleLineSite}</p>
                  {anyFitting && (
                    <p className="text-emerald-700 font-semibold mt-1">✓ Installation Charges Included</p>
                  )}
                </div>
              </div>

              {/* Items Card List */}
              <div className="space-y-4">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Bespoke Window &amp; Door Engineering Schedule ({totalUnits} Units, {totalArea.toFixed(2)} Sq.Ft)
                </h3>
                {items.map((item, idx) => {
                  const dims = getItemDimensionDisplays(item, dimensionUnit);
                  return (
                  <div key={item.id} className="p-4 rounded-xl border border-slate-200 bg-white shadow-xs flex flex-col sm:flex-row items-center gap-4">
                    <div className="text-center w-48 shrink-0">
                      <ElevationDiagram
                        item={item}
                        className="w-[186px] h-[134px] mx-auto"
                        showDimensions={showDiagramDimensions}
                        showPanelTags={showDiagramTags}
                        showOpeningArrows={showDiagramArrows}
                      />
                    </div>
                    <div className="flex-1 space-y-1.5 w-full">
                      <div className="flex justify-between items-start">
                        <div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 uppercase">Item #{idx + 1}</span>
                          {showLocationTags && item.locationTag && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 ml-2">{item.locationTag}</span>
                          )}
                          <h4 className="text-sm font-bold text-slate-900 mt-1">{item.name}</h4>
                        </div>
                        <div className="text-right">
                          <div className="font-mono text-base font-extrabold text-slate-900">{formatINR(item.itemTotal)}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {item.pricingMode === 'fixed_unit'
                              ? `₹${(item.fixedUnitPrice ?? Math.round(item.itemTotal / (item.quantity || 1))).toLocaleString('en-IN')}/unit (Fixed)`
                              : `₹${item.ratePerSqFt}/sq.ft`}
                          </div>
                        </div>
                      </div>
                      {showMaterialSpecs && (
                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">Profile: {item.profileBrand}</span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">Glass: {item.glassPackage}</span>
                          {item.accessories.mosquitoMesh && <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-medium">✓ SS304 Mesh</span>}
                          {item.accessories.siteFitting && <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 font-medium">✓ Site Weather Seal</span>}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-500 font-mono">
                        Area: {item.totalAreaSqFt.toFixed(2)} Sq.Ft • Qty: {item.quantity} Unit(s) • Size: {dims.parts.join(' / ')}
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>

              {/* Luxury Summary Box */}
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="space-y-2 text-xs text-slate-600">
                  <h5 className="font-bold text-slate-900 uppercase text-[11px]">Payment Milestones &amp; Warranty:</h5>
                  <p>• <strong>50% Advance</strong> upon profile booking</p>
                  <p>• <strong>40% Dispatch</strong> upon pre-dispatch inspection</p>
                  <p>• <strong>10% Handover</strong> post site glazing &amp; sealant</p>
                  {showBankDetails && (
                    <div className="pt-2 border-t border-slate-200 text-[11px] font-mono text-slate-700">
                      Bank: {profile.bankName} | A/C: {profile.accountNo} | IFSC: {profile.ifscCode}
                      {profile.upiId?.trim() ? ` | UPI: ${profile.upiId.trim()}` : ''}
                    </div>
                  )}
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Material &amp; Extrusions:</span>
                    <span className="font-mono font-bold text-slate-900">{formatINR(materialBaseTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Installation Charges:</span>
                    <span className="font-mono font-bold text-emerald-700">
                      {anyFitting && siteFittingTotal === 0 ? '₹0 (Included Free)' : formatINR(siteFittingTotal)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">GST ({gstRate}% Integrated / CGST+SGST):</span>
                    <span className="font-mono text-slate-800">{formatINR(gst)}</span>
                  </div>
                  {roundOff !== 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-600">Round Off:</span>
                      <span className="font-mono text-slate-700">{formatRoundOff(roundOff)}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t-2 border-slate-900 font-bold text-base text-blue-900">
                    <span>Grand Total:</span>
                    <span className="font-mono text-lg">{formatINR(grandTotal)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== 4. ARCHITECTURAL CAD VIEW (DEFAULT) ==================== */}
          {selectedTemplate === 'architectural' && (
            <div>
              {/* Document Header */}
              <div className="flex flex-col sm:flex-row justify-between items-start gap-4 pb-6 border-b-2 border-slate-900">
                <div>
                  <div className="flex items-center gap-2">
                    <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-lg overflow-hidden shrink-0 border border-slate-200">
                      {profile.companyLogoUrl ? (
                        <img src={profile.companyLogoUrl} alt={profile.shopName} className="w-full h-full object-cover" />
                      ) : (
                        <span>{profile.shopName[0] || 'B'}</span>
                      )}
                    </div>
                    <div>
                      <h1 className="text-xl font-bold text-slate-900 tracking-tight">{profile.shopName}</h1>
                      <p className="text-xs text-blue-700 font-semibold">{profile.tagline}</p>
                    </div>
                  </div>
                  <div className="text-xs text-slate-600 mt-2 space-y-0.5">
                    {profile.address && <p>{profile.address}</p>}
                    {shopCityStatePin && <p>{shopCityStatePin}</p>}
                    <p className="font-mono">GSTIN: <span className="font-bold text-slate-900">{profile.gstin}</span></p>
                    <p className="font-mono">Phone: {profile.mobile}{profile.email ? ` • Email: ${profile.email}` : ''}</p>
                  </div>
                </div>

                <div className="text-right sm:text-right flex flex-col items-start sm:items-end">
                  <span className="text-xl font-bold text-blue-900 uppercase tracking-wider">
                    ESTIMATE / QUOTATION
                  </span>
                  <span className="text-sm font-mono font-bold text-blue-700 mt-1">{quoteNumber}</span>
                  <div className="text-xs text-slate-600 mt-2 font-mono space-y-0.5">
                    <p>Date: <span className="font-semibold text-slate-900">{date}</span></p>
                    <p>Valid Until: <span className="font-semibold text-slate-900">{validUntil}</span></p>
                  </div>
                </div>
              </div>

              {/* Customer / Site Address Box */}
              <div className="my-6 p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row justify-between gap-4 text-xs">
                <div>
                  <span className="font-bold text-slate-500 uppercase text-[11px] block mb-1">
                    Quotation Issued To:
                  </span>
                  <h4 className="text-sm font-bold text-slate-900">{customer.companyName || customer.name}</h4>
                  <p className="text-slate-700 font-medium mt-0.5">{customer.name}</p>
                  <p className="text-slate-600 font-mono mt-0.5">{customer.mobile}</p>
                  {customer.gstin && (
                    <p className="font-mono text-slate-700 mt-0.5">GSTIN: {customer.gstin}</p>
                  )}
                </div>

                <div className="sm:text-right max-w-xs">
                  <span className="font-bold text-slate-500 uppercase text-[11px] block mb-1">
                    Site / Installation Address:
                  </span>
                  {siteAddressText && <p className="text-slate-800 font-medium">{siteAddressText}</p>}
                  {customerCityStateLine && <p className="text-slate-800 font-semibold">{customerCityStateLine}</p>}
                  {anyFitting && (
                    <p className="text-emerald-800 font-semibold text-[11px] mt-1">✓ Installation Charges Included</p>
                  )}
                </div>
              </div>

              {/* Items Table */}
              <div className="my-6">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-2">
                  Configured UPVC Window &amp; Door Schedule ({totalUnits} Units, {totalArea.toFixed(2)} Sq.Ft)
                </h3>
                <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px] border-y border-slate-300">
                      <th className="py-2.5 px-1.5 w-8 text-center">#</th>
                      {showCadDiagrams && <th className="py-2.5 px-2 w-48 text-center">Elevation (CAD)</th>}
                      <th className="py-2.5 px-2.5 min-w-[205px]">Product Specification</th>
                      <th className="py-2.5 px-2 text-right w-28">Dimensions</th>
                      <th className="py-2.5 px-2 text-center w-10">Qty</th>
                      <th className="py-2.5 px-2 text-right w-16">Area</th>
                      <th className="py-2.5 px-2 text-right w-16">Rate (₹)</th>
                      <th className="py-2.5 px-2 text-right w-20">Total (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {items.map((item, index) => {
                      const dims = getItemDimensionDisplays(item, dimensionUnit);
                      const cfgBadge = formatItemPanelConfigBadge(item);
                      const hasLocBadge = showLocationTags && Boolean(item.locationTag);
                      return (
                      <tr key={item.id} className="text-xs">
                        <td className="py-3 px-1.5 text-center font-mono font-bold text-slate-400">
                          {String(index + 1).padStart(2, '0')}
                        </td>
                        {showCadDiagrams && (
                          <td className="py-3 px-2 text-center w-48 align-middle">
                            <div className="flex flex-col items-center justify-center">
                              <ElevationDiagram
                                item={item}
                                className="w-[174px] h-[126px] mx-auto"
                                showDimensions={showDiagramDimensions}
                                showPanelTags={showDiagramTags}
                                showOpeningArrows={showDiagramArrows}
                              />
                            </div>
                          </td>
                        )}
                        <td className="py-3 px-2.5 min-w-[205px] align-middle">
                          <p className="font-bold text-slate-900 leading-snug">{item.name}</p>
                          {(cfgBadge || hasLocBadge) && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {cfgBadge && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[10.5px] font-semibold text-indigo-700">
                                  {cfgBadge}
                                </span>
                              )}
                              {hasLocBadge && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[10.5px] font-bold text-blue-700">
                                  {item.locationTag}
                                </span>
                              )}
                            </div>
                          )}
                          {showMaterialSpecs && (
                            <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                              {item.profileBrand} • {item.glassPackage}
                              {item.accessories.mosquitoMesh ? ' • SS304 Mesh' : ''}
                              {item.accessories.siteFitting
                                ? (item.fittingCostPerSqFt ?? 40) === 0
                                  ? ' • Install: Free'
                                  : ` • Install: ₹${item.fittingCostPerSqFt ?? 40}/sq.ft`
                                : ''}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-2 text-right font-mono text-[11px] font-medium w-28">
                          <div>{dims.primary}</div>
                          {dims.secondary && (
                            <div className="text-[10px] text-slate-500">{dims.secondary}</div>
                          )}
                        </td>
                        <td className="py-3 px-2 text-center font-mono font-bold">{item.quantity}</td>
                        <td className="py-3 px-2 text-right font-mono">{item.totalAreaSqFt.toFixed(2)}</td>
                        <td className="py-3 px-2 text-right font-mono">
                          {item.pricingMode === 'fixed_unit'
                            ? `₹${(item.fixedUnitPrice ?? Math.round(item.itemTotal / (item.quantity || 1))).toLocaleString('en-IN')}/unit`
                            : `₹${item.ratePerSqFt}`}
                        </td>
                        <td className="py-3 px-2 text-right font-mono font-bold text-slate-900">
                          {formatINR(item.itemTotal)}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
              </div>

              {/* Pricing Totals & Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t-2 border-slate-300">
                {/* Payment Milestones & Warranty */}
                <div className="text-xs text-slate-600 space-y-2">
                  {showTerms && (
                    <>
                      <h5 className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">
                        Standard Terms &amp; Payment Milestones:
                      </h5>
                      <ul className="list-disc pl-4 space-y-1 text-[11px]">
                        <li>50% Advance with Purchase Order confirmation &amp; profile booking</li>
                        <li>40% Advance against inspection / dispatch from workshop</li>
                        <li>10% Handover on final installation &amp; silicon sealing</li>
                        <li>10-Year warranty on UPVC profile color stability against yellowing</li>
                        <li>1-Year warranty on locks, rollers, and moving hardware</li>
                      </ul>
                    </>
                  )}
                  {showBankDetails && (
                    <div className={showTerms ? 'pt-2 border-t border-slate-200 text-[11px] font-mono text-slate-700' : 'text-[11px] font-mono text-slate-700'}>
                      Bank: {profile.bankName} | A/C: {profile.accountNo} | IFSC: {profile.ifscCode}
                      {profile.upiId?.trim() ? ` | UPI: ${profile.upiId.trim()}` : ''}
                    </div>
                  )}
                </div>

                {/* Calculations Box */}
                <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 flex flex-col justify-between">
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Material &amp; Fabrication Base:</span>
                      <span className="font-mono font-bold text-slate-900">{formatINR(materialBaseTotal)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Installation Charges:</span>
                      <span className={`font-mono font-bold ${siteFittingTotal === 0 ? 'text-emerald-700' : 'text-slate-900'}`}>
                        {anyFitting && siteFittingTotal === 0
                          ? '₹0 (Included Free)'
                          : formatINR(siteFittingTotal)}
                      </span>
                    </div>
                    {extraCharges.map((c) => {
                      const labelLower = (c.label || '').toLowerCase();
                      const isTransport =
                        labelLower.includes('transport') ||
                        labelLower.includes('freight') ||
                        labelLower.includes('tempo') ||
                        labelLower.includes('delivery') ||
                        labelLower.includes('vehicle');
                      const isLoading =
                        labelLower.includes('loading') ||
                        labelLower.includes('unloading') ||
                        labelLower.includes('handling') ||
                        labelLower.includes('labor') ||
                        labelLower.includes('labour');
                      const isCrane =
                        labelLower.includes('crane') ||
                        labelLower.includes('hoist') ||
                        labelLower.includes('lifting');

                      return (
                        <div key={c.id} className="flex justify-between text-amber-900">
                          <span className="flex items-center gap-1">
                            {isTransport ? (
                              <Truck className="w-3 h-3 text-amber-600" />
                            ) : isLoading ? (
                              <Package className="w-3 h-3 text-blue-600" />
                            ) : isCrane ? (
                              <ArrowUpCircle className="w-3 h-3 text-purple-600" />
                            ) : (
                              <Tag className="w-3 h-3 text-slate-500" />
                            )}
                            {c.label || 'Additional Charge'}:
                          </span>
                          <span className="font-mono font-bold">{formatINR(c.amount)}</span>
                        </div>
                      );
                    })}
                    <div className="flex justify-between pt-1 border-t border-slate-200">
                      <span className="text-slate-700 font-semibold">Taxable Subtotal:</span>
                      <span className="font-mono font-bold text-slate-900">{formatINR(taxableSubtotal)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">GST ({gstRate}% - CGST {gstRate / 2}% + SGST {gstRate / 2}%):</span>
                      <span className="font-mono text-slate-800">{formatINR(gst)}</span>
                    </div>
                    {roundOff !== 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-600">Round Off:</span>
                        <span className="font-mono text-slate-700">{formatRoundOff(roundOff)}</span>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 mt-3 border-t-2 border-slate-900 flex justify-between items-baseline">
                    <span className="font-bold text-sm text-slate-900">Estimated Total:</span>
                    <span className="font-mono text-xl font-bold text-blue-900">{formatINR(grandTotal)}</span>
                  </div>
                </div>
              </div>

              {/* Signatures */}
              {showSignatures && (
                <div className="mt-12 pt-6 border-t border-slate-200 flex justify-between items-end text-xs text-slate-500">
                  <div>
                    <p>Prepared By:</p>
                    <p className="font-bold text-slate-900 mt-8">{profile.ownerName} ({profile.role})</p>
                    <p>{profile.shopName}</p>
                  </div>
                  <div className="text-right">
                    <p>Customer Approval / Signature:</p>
                    <p className="mt-8 border-b border-slate-400 w-44 inline-block"></p>
                    <p className="mt-1">Date: ________________</p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
