import React, { useState, useEffect } from 'react';
import {
  BusinessProfile,
  DimensionDisplayMode,
  ExtraCharge,
  Invoice,
  InvoicePrintTemplate,
  InvoiceSettings,
  PaymentRecord,
  PrintOptions,
  QuotationItem,
  WorkspaceMode,
} from '../../types';
import { GenerateEWayBillModal } from './GenerateEWayBillModal';
import {
  formatINR,
  formatRoundOff,
  generateInvoiceWhatsAppMessage,
  getItemDimensionDisplays,
  dateStringToIso,
  isoToDisplayDate,
  computeMultiRateInvoiceSummary,
  explainSupplyTaxTreatment,
  resolveEInvoiceConfig,
  evaluateInvoiceEInvoiceApplicability,
  isInvoiceEditLocked,
  roundCurrency,
  numberToIndianCurrencyWords,
} from '../../utils/calculations';
import {
  downloadNicEInvoiceJson,
  validateEInvoiceReadiness,
} from '../../utils/eInvoiceService';
import { lookupGstDetails, parseGstinStructure, resolvePlaceOfSupply, isValidEWayBillNumber, PLACE_OF_SUPPLY_OPTIONS, COMMON_HSN_CODES } from '../../utils/gstLookup';
import {
  buildDocumentFilename,
  printDocument,
  downloadPrintableHtml,
  generateInvoicePrintHtml,
  generateReceiptVoucherHtml,
} from '../../utils/printDocument';
import {
  dispatchWhatsAppCloudApi,
  downloadPdfFile,
  generatePdfFileFromHtml,
  invokeNativePdfShare,
  preloadPdfEngine,
  sharePdfDocumentViaWhatsApp,
} from '../../utils/pdfShare';
import { isSupabaseConfigured } from '../../utils/supabaseClient';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { useBodyScrollLock, useRegisterBackDismiss } from '../../utils/backNavigation';
import {
  X,
  Printer,
  Download,
  MessageSquare,
  Edit2,
  Trash2,
  Plus,
  CreditCard,
  Check,
  Building,
  Phone,
  Calendar,
  AlertCircle,
  FileCheck,
  ShieldCheck,
  RotateCcw,
  Copy,
  FileSpreadsheet,
  Crown,
  Truck,
  FileText,
  Loader2,
  Lock,
  Ban,
  FileMinus,
  MoreHorizontal,
  SlidersHorizontal,
  ChevronDown,
} from 'lucide-react';

interface InvoiceDetailModalProps {
  orgId?: string;
  invoice: Invoice;
  businessProfile: BusinessProfile;
  isOpen: boolean;
  onClose: () => void;
  onUpdateInvoice: (updated: Invoice) => void;
  onCancelInvoice?: (invoiceId: string, reason: string) => void;
  onDeleteInvoice: (invoiceId: string) => void;
  onAddPayment: (invoiceId: string, payment: PaymentRecord) => void;
  onDeletePayment: (invoiceId: string, paymentId: string) => void;
  onDuplicateInvoice: (invoice: Invoice) => void;
  onEditInvoice?: (invoice: Invoice) => void;
  onOpenCreateNote?: (invoice: Invoice) => void;
  initialEditMode?: boolean;
  gstRate?: number;
  hsnCode?: string;
  declaration?: string;
  invoiceSettings?: InvoiceSettings;
  workspaceMode?: WorkspaceMode;
}

const INVOICE_TEMPLATES: {
  id: InvoicePrintTemplate;
  label: string;
  icon: React.ReactNode;
  desc: string;
}[] = [
  {
    id: 'standard',
    label: 'Standard GST',
    icon: <FileCheck className="w-3.5 h-3.5" />,
    desc: 'Official GST statutory invoice layout',
  },
  {
    id: 'compact',
    label: 'Executive B2B',
    icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
    desc: 'High-density commercial invoice',
  },
  {
    id: 'premium',
    label: 'Luxury Tax Bill',
    icon: <Crown className="w-3.5 h-3.5 text-amber-500" />,
    desc: 'Navy & Gold branded bill with warranty seal',
  },
];

export const InvoiceDetailModal: React.FC<InvoiceDetailModalProps> = ({
  orgId,
  invoice,
  businessProfile,
  isOpen,
  onClose,
  onUpdateInvoice,
  onCancelInvoice,
  onDeleteInvoice,
  onAddPayment,
  onDeletePayment,
  onDuplicateInvoice,
  onEditInvoice,
  onOpenCreateNote,
  initialEditMode = false,
  gstRate = 18,
  hsnCode = '39252000',
  declaration = 'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.',
  invoiceSettings,
  workspaceMode = 'pro',
}) => {
  const [isEditing, setIsEditing] = useState(initialEditMode);
  const editLockState = isInvoiceEditLocked(invoice, invoiceSettings, businessProfile);
  const isEditLocked = editLockState.locked;
  const [isRecordingPayment, setIsRecordingPayment] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [showEwayModal, setShowEwayModal] = useState(false);
  const [itemIndexToDelete, setItemIndexToDelete] = useState<number | null>(null);
  const [showMoreActions, setShowMoreActions] = useState(false);
  const [showMobilePrintOpts, setShowMobilePrintOpts] = useState(false);

  useRegisterBackDismiss(showMoreActions, () => setShowMoreActions(false));
  useBodyScrollLock(isOpen);

  // Payment recording states
  const [payAmount, setPayAmount] = useState<number>(invoice.balanceDue);
  const [payMode, setPayMode] = useState<PaymentRecord['mode']>('UPI');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  // Edit form states
  const [editDate, setEditDate] = useState(invoice.date);
  const [editDueDate, setEditDueDate] = useState(invoice.dueDate);
  const [editVehicleNumber, setEditVehicleNumber] = useState(invoice.vehicleNumber || '');
  const [editEWayBillNumber, setEditEWayBillNumber] = useState(invoice.eWayBillNumber || '');
  const [editPlaceOfSupply, setEditPlaceOfSupply] = useState(invoice.placeOfSupply || '');
  const [editReverseCharge, setEditReverseCharge] = useState<boolean>(Boolean(invoice.reverseCharge));
  const [editIrn, setEditIrn] = useState(invoice.irn || '');
  const [editAckNo, setEditAckNo] = useState(invoice.ackNo || '');
  const [editAckDate, setEditAckDate] = useState(invoice.ackDate || '');
  const [editSignedQr, setEditSignedQr] = useState(invoice.signedQrData || '');
  const [showIrnPanel, setShowIrnPanel] = useState(false);
  const [irnFeedback, setIrnFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [editAutoRoundOff, setEditAutoRoundOff] = useState<boolean>(Boolean(invoice.roundOff && invoice.roundOff !== 0));
  const [editStatus, setEditStatus] = useState(invoice.status);
  const [editNotes, setEditNotes] = useState(invoice.notes || '');

  // Customer edit states
  const [custName, setCustName] = useState(invoice.customer.name);
  const [custCompany, setCustCompany] = useState(invoice.customer.companyName || '');
  const [custMobile, setCustMobile] = useState(invoice.customer.mobile);
  const [custAddress, setCustAddress] = useState(invoice.customer.address);
  const [custCity, setCustCity] = useState(invoice.customer.city);
  const [custGstin, setCustGstin] = useState(invoice.customer.gstin || '');

  // Shipping edit states
  const [custShippingAddress, setCustShippingAddress] = useState(
    invoice.customer.shippingAddress || invoice.customer.address
  );
  const [custShippingCity, setCustShippingCity] = useState(
    invoice.customer.shippingCity || invoice.customer.city
  );
  const [sameAsBilling, setSameAsBilling] = useState<boolean>(
    invoice.customer.sameAsBilling !== undefined
      ? invoice.customer.sameAsBilling
      : (!invoice.customer.shippingAddress || invoice.customer.shippingAddress === invoice.customer.address)
  );

  // Line items edit state
  const [editItems, setEditItems] = useState<QuotationItem[]>([...invoice.items]);

  // Transportation and Additional Charges edit state
  const [editExtraCharges, setEditExtraCharges] = useState<ExtraCharge[]>(
    () => (invoice.extraCharges ? [...invoice.extraCharges] : [])
  );
  const [customChargeLabel, setCustomChargeLabel] = useState('');
  const [customChargeAmount, setCustomChargeAmount] = useState<number>(0);
  const [showAddChargeForm, setShowAddChargeForm] = useState(false);

  // Reset form states when target invoice changes
  useEffect(() => {
    setEditDate(invoice.date);
    setEditDueDate(invoice.dueDate);
    setEditVehicleNumber(invoice.vehicleNumber || '');
    setEditEWayBillNumber(invoice.eWayBillNumber || '');
    setEditPlaceOfSupply(invoice.placeOfSupply || '');
    setEditReverseCharge(Boolean(invoice.reverseCharge));
    setEditIrn(invoice.irn || '');
    setEditAckNo(invoice.ackNo || '');
    setEditAckDate(invoice.ackDate || '');
    setEditSignedQr(invoice.signedQrData || '');
    setIrnFeedback(null);
    setEditAutoRoundOff(Boolean(invoice.roundOff && invoice.roundOff !== 0));
    setEditStatus(invoice.status);
    setEditNotes(invoice.notes || '');
    setCustName(invoice.customer.name);
    setCustCompany(invoice.customer.companyName || '');
    setCustMobile(invoice.customer.mobile);
    setCustAddress(invoice.customer.address);
    setCustCity(invoice.customer.city);
    setCustGstin(invoice.customer.gstin || '');
    setCustShippingAddress(invoice.customer.shippingAddress || invoice.customer.address);
    setCustShippingCity(invoice.customer.shippingCity || invoice.customer.city);
    setSameAsBilling(
      invoice.customer.sameAsBilling !== undefined
        ? invoice.customer.sameAsBilling
        : (!invoice.customer.shippingAddress || invoice.customer.shippingAddress === invoice.customer.address)
    );
    setEditItems([...invoice.items]);
    setEditExtraCharges(invoice.extraCharges ? [...invoice.extraCharges] : []);
    setPayAmount(invoice.balanceDue);
    setPayRef('');
    setPayNotes('');
    setIsEditing(initialEditMode);
  }, [invoice, initialEditMode]);

  // Transportation handlers
  const handleAddExtraCharge = (label: string, amount: number) => {
    const cleanLabel = label.trim();
    if (!cleanLabel || amount <= 0) return;
    if (editExtraCharges.some((c) => c.label.trim().toLowerCase() === cleanLabel.toLowerCase())) {
      setCustomChargeLabel('');
      setCustomChargeAmount(0);
      setShowAddChargeForm(false);
      return;
    }
    const newCharge: ExtraCharge = {
      id: `charge-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      label: cleanLabel,
      amount: Math.round(amount),
    };
    setEditExtraCharges((prev) => [...prev, newCharge]);
    setCustomChargeLabel('');
    setCustomChargeAmount(0);
    setShowAddChargeForm(false);
  };

  const handleUpdateExtraChargeAmount = (id: string, amount: number) => {
    setEditExtraCharges((prev) =>
      prev.map((c) => (c.id === id ? { ...c, amount: Math.max(0, Math.round(amount || 0)) } : c))
    );
  };

  const handleRemoveExtraCharge = (id: string) => {
    setEditExtraCharges((prev) => prev.filter((c) => c.id !== id));
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Real-time calculations for edited state
  const currentItems = isEditing ? editItems : invoice.items;
  const currentItemsSubtotal = currentItems.reduce((acc, i) => acc + i.itemTotal, 0);
  const currentExtraCharges = isEditing ? editExtraCharges : (invoice.extraCharges || []);
  const currentExtraChargesTotal = currentExtraCharges.reduce((acc, c) => acc + (Number(c.amount) || 0), 0);
  const currentSubtotal = currentItemsSubtotal + currentExtraChargesTotal;
  const shopStateCode = (businessProfile.gstin || '').trim().slice(0, 2);
  const custGstinStruct = custGstin ? parseGstinStructure(custGstin) : null;
  const custGstinCode = (custGstin || '').trim().slice(0, 2);
  const shopStateNameRaw = (
    businessProfile.state ||
    (businessProfile.gstin ? parseGstinStructure(businessProfile.gstin)?.stateName : '') ||
    ''
  ).trim();
  const buyerState = custGstinStruct
    ? `${custGstinStruct.stateName} (${custGstinStruct.stateCode})`
    : invoice.customer.shippingState
    ? invoice.customer.shippingState
    : custGstinCode
    ? `State Code (${custGstinCode})`
    : custCity || businessProfile.state || 'Local State';

  const modalScheme =
    !isEditing && invoice.taxSnapshot?.taxpayerScheme
      ? invoice.taxSnapshot.taxpayerScheme
      : businessProfile.taxpayerScheme || invoiceSettings?.taxpayerScheme || 'regular';
  const treat = explainSupplyTaxTreatment({
    sellerGstin: businessProfile.gstin,
    sellerState: shopStateNameRaw,
    customerGstin: custGstin,
    shipToGstin: invoice.shipToGstin || invoice.customer.shippingGstin,
    customerState: invoice.customer.shippingState || invoice.customer.state,
    placeOfSupply: isEditing ? editPlaceOfSupply : invoice.placeOfSupply,
    customerType: invoice.customer.customerType,
    taxpayerScheme: modalScheme,
  });
  const isIntraState = treat.isIntraState;

  const modalTaxSnap =
    !isEditing && invoice.taxSnapshot
      ? invoice.taxSnapshot
      : computeMultiRateInvoiceSummary({
          items: currentItems,
          extraCharges: currentExtraCharges,
          billDiscountType: invoice.discountType,
          billDiscountValue: invoice.discountValue,
          taxpayerScheme: modalScheme,
          defaultGstRate: gstRate,
          isIntraState,
          supplyReason: treat.supplyReason,
          applyRoundOff: isEditing ? editAutoRoundOff : false,
          manualRoundOff: isEditing ? undefined : invoice.roundOff,
          profile: businessProfile,
          placeOfSupply: isEditing ? editPlaceOfSupply : invoice.placeOfSupply,
        });

  const currentGst = modalTaxSnap.totalGst;
  const currentRoundOff = isEditing ? (editAutoRoundOff ? modalTaxSnap.roundOff : 0) : (invoice.roundOff ?? modalTaxSnap.roundOff);
  const activeEInvoiceCfg = resolveEInvoiceConfig(businessProfile, invoiceSettings);
  const modalEInvoiceCheck = evaluateInvoiceEInvoiceApplicability({
    taxpayerScheme: modalScheme,
    documentType: modalTaxSnap.documentType,
    customerType: invoice.customer.customerType,
    customerGstin: isEditing ? custGstin : invoice.customer.gstin,
    eInvoiceConfig: activeEInvoiceCfg,
    irn: isEditing ? editIrn : invoice.irn,
  });
  const isB2BOrExportTaxInvoice =
    modalTaxSnap.documentType === 'tax_invoice' &&
    (((isEditing ? custGstin : invoice.customer.gstin) || '').trim().length === 15 ||
      invoice.customer.customerType === 'registered' ||
      invoice.customer.customerType === 'composition' ||
      invoice.customer.customerType === 'sez' ||
      invoice.customer.customerType === 'export');
  const showEInvoiceSection =
    workspaceMode !== 'quick' &&
    (modalEInvoiceCheck.applicable ||
      Boolean(invoice.irn) ||
      Boolean(invoice.signedQrData) ||
      isB2BOrExportTaxInvoice);
  const currentGrandTotal = isEditing
    ? roundCurrency(modalTaxSnap.taxableSubtotal + currentGst + currentRoundOff)
    : invoice.totalAmount;
  const currentReceived = roundCurrency(invoice.advanceReceived);
  const currentBalanceDue = Math.max(0, roundCurrency(currentGrandTotal - currentReceived));

  // Handle line item modifications in edit mode
  const handleUpdateItemField = (idx: number, field: keyof QuotationItem, val: any) => {
    setEditItems((prev) => {
      const copy = [...prev];
      const existing = copy[idx];
      const item = { ...existing, [field]: val };

      if (field === 'quantity') {
        const prevQty = Math.max(1, existing.quantity || 1);
        const nextQty = Math.max(1, Math.round(Number(val) || 1));
        const unitArea =
          existing.areaPerUnitSqFt > 0
            ? existing.areaPerUnitSqFt
            : existing.totalAreaSqFt / prevQty;
        item.quantity = nextQty;
        item.areaPerUnitSqFt = unitArea;
        item.totalAreaSqFt = Math.round(unitArea * nextQty * 100) / 100;
        const perUnitPrice =
          existing.pricingMode === 'fixed_unit' && (existing.fixedUnitPrice ?? 0) > 0
            ? existing.fixedUnitPrice || 0
            : Math.abs(existing.itemTotal - Math.round(existing.totalAreaSqFt * existing.ratePerSqFt)) > 1
            ? existing.itemTotal / prevQty
            : -1;
        item.itemTotal =
          perUnitPrice >= 0
            ? Math.round(perUnitPrice * nextQty * 100) / 100
            : Math.round(item.totalAreaSqFt * item.ratePerSqFt * 100) / 100;
        item.subtotal = item.itemTotal;
        item.gstAmount = Math.round(item.itemTotal * (gstRate / 100) * 100) / 100;
      } else if (field === 'totalAreaSqFt') {
        const nextArea = Math.max(0, Number(val) || 0);
        item.totalAreaSqFt = nextArea;
        item.areaPerUnitSqFt = item.quantity > 0 ? nextArea / item.quantity : nextArea;
        item.itemTotal = Math.round(item.totalAreaSqFt * item.ratePerSqFt * 100) / 100;
        item.subtotal = item.itemTotal;
        item.gstAmount = Math.round(item.itemTotal * (gstRate / 100) * 100) / 100;
      } else if (field === 'ratePerSqFt') {
        const nextRate = Math.max(0, Number(val) || 0);
        item.ratePerSqFt = nextRate;
        item.itemTotal = Math.round(item.totalAreaSqFt * nextRate * 100) / 100;
        item.subtotal = item.itemTotal;
        item.gstAmount = Math.round(item.itemTotal * (gstRate / 100) * 100) / 100;
      }
      copy[idx] = item;
      return copy;
    });
  };

  const handleRemoveItem = (idx: number) => {
    setEditItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddNewCustomItem = () => {
    const newItem: QuotationItem = {
      id: `item-${Date.now()}`,
      itemNumber: editItems.length + 1,
      name: 'Custom UPVC Window / Door',
      locationTag: 'Additional Area',
      typologyId: '2track-sliding-win',
      category: 'windows',
      unit: 'in',
      rawWidth: 48,
      rawHeight: 60,
      widthInInches: 48,
      heightInInches: 60,
      quantity: 1,
      areaPerUnitSqFt: 20,
      totalAreaSqFt: 20,
      glassPackage: '5mm Toughened Clear',
      profileBrand: 'Kommerling White 60mm',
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
      ratePerSqFt: 420,
      hardwareCostPerUnit: 300,
      fittingCostPerSqFt: 40,
      meshCostPerSqFt: 0,
      subtotal: 8400,
      gstAmount: 1512,
      itemTotal: 8400,
      trackCount: 2,
      panelCount: 2,
      openingDirection: 'slide-left',
      profileSeries: '60mm Multi-Chamber',
      reinforcementThickness: '1.2mm GI',
      hsnCode,
    };
    setEditItems((prev) => [...prev, newItem]);
  };

  // Save changes
  const handleSaveInvoiceEdits = () => {
    if (!custName.trim()) {
      setShareFeedback('Please enter a valid customer name.');
      return;
    }
    if (!custMobile.trim()) {
      setShareFeedback('Please enter a valid mobile number.');
      return;
    }
    if (editItems.length === 0) {
      setShareFeedback('An invoice must contain at least one line item.');
      return;
    }
    const cleanEway = editEWayBillNumber.trim();
    if (cleanEway && !isValidEWayBillNumber(cleanEway)) {
      setShareFeedback('E-Way Bill No. must be an exact 12-digit numeric code (e.g. 181000012345).');
      return;
    }

    const updated: Invoice = {
      ...invoice,
      date: editDate,
      dueDate: editDueDate,
      vehicleNumber: editVehicleNumber.trim().toUpperCase() || undefined,
      eWayBillNumber: cleanEway || undefined,
      placeOfSupply: editPlaceOfSupply.trim() || undefined,
      reverseCharge: editReverseCharge,
      irn: editIrn.trim().toUpperCase() || undefined,
      ackNo: editAckNo.trim() || undefined,
      ackDate: editAckDate.trim() || undefined,
      signedQrData: editSignedQr.trim() || undefined,
      eInvoiceStatus: modalEInvoiceCheck.applicable
        ? editIrn.trim()
          ? 'generated'
          : 'pending'
        : invoice.eInvoiceStatus,
      status: currentBalanceDue <= 0 ? 'paid' : currentReceived > 0 ? 'partially_paid' : editStatus,
      notes: editNotes.trim() || undefined,
      customer: {
        ...invoice.customer,
        name: custName.trim(),
        companyName: custCompany.trim() || undefined,
        mobile: custMobile.trim(),
        address: custAddress.trim(),
        city: custCity.trim(),
        gstin: custGstin.trim().toUpperCase() || undefined,
        shippingAddress: sameAsBilling ? custAddress.trim() : (custShippingAddress.trim() || custAddress.trim()),
        shippingCity: sameAsBilling ? custCity.trim() : (custShippingCity.trim() || custCity.trim()),
        sameAsBilling,
      },
      items: editItems,
      extraCharges: editExtraCharges.length > 0 ? editExtraCharges : undefined,
      roundOff: currentRoundOff,
      totalAmount: currentGrandTotal,
      advanceReceived: currentReceived,
      balanceDue: currentBalanceDue,
    };

    onUpdateInvoice(updated);
    setIsEditing(false);
  };

  // Submit new payment
  const handleRecordPaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAmount = roundCurrency(payAmount);
    const maxPayable = roundCurrency(currentBalanceDue);
    if (cleanAmount <= 0) {
      setShareFeedback('Please enter a payment amount greater than zero.');
      return;
    }
    if (cleanAmount > maxPayable) {
      setShareFeedback(`Payment amount (₹${cleanAmount.toLocaleString('en-IN')}) cannot exceed the remaining balance due (₹${maxPayable.toLocaleString('en-IN')}).`);
      return;
    }

    const newPayment: PaymentRecord = {
      id: `pay-${Date.now()}`,
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      amount: cleanAmount,
      mode: payMode,
      refNo: payRef.trim() || `REF-${Math.floor(Math.random() * 90000 + 10000)}`,
      notes: payNotes.trim() || 'Milestone payment received',
    };

    onAddPayment(invoice.id, newPayment);
    setIsRecordingPayment(false);
  };

  // WhatsApp PDF share
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isSharingPdf, setIsSharingPdf] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [readyPdfFile, setReadyPdfFile] = useState<File | null>(null);

  useEffect(() => {
    if (isOpen) preloadPdfEngine();
  }, [isOpen]);

  const handleSendWhatsApp = async () => {
    if (isSharingPdf) return;
    setIsSharingPdf(true);
    setShareFeedback(null);
    setReadyPdfFile(null);
    try {
      const targetInvoice = getEffectiveInvoice();
      const html = generateInvoicePrintHtml(targetInvoice, businessProfile, selectedTemplate, getPrintOpts());
      const msg = generateInvoiceWhatsAppMessage(
        businessProfile.shopName,
        targetInvoice.invoiceNumber,
        targetInvoice.customer.companyName
          ? `${targetInvoice.customer.companyName} (${targetInvoice.customer.name})`
          : targetInvoice.customer.name,
        targetInvoice.totalAmount,
        targetInvoice.advanceReceived,
        targetInvoice.balanceDue,
        targetInvoice.dueDate,
        businessProfile.upiId,
        gstRate
      );
      const res = await sharePdfDocumentViaWhatsApp({
        htmlContent: html,
        customerName: targetInvoice.customer.companyName || targetInvoice.customer.name,
        docNumber: targetInvoice.invoiceNumber,
        customerPhone: targetInvoice.customer.mobile,
        encodedWhatsappMessage: msg,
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
      setShareFeedback(`Could not share invoice PDF${refId}. Please retry.`);
    } finally {
      setIsSharingPdf(false);
    }
  };

  const handleSendWhatsAppCloud = async () => {
    const targetInvoice = getEffectiveInvoice();
    if (!targetInvoice.customer.mobile) {
      setShareFeedback('Add a customer mobile number before dispatching via WhatsApp Cloud API.');
      return;
    }
    setIsSharingPdf(true);
    setShareFeedback(null);
    const plainMsg = `Invoice ${targetInvoice.invoiceNumber} from ${businessProfile.shopName}. Total: ${formatINR(targetInvoice.totalAmount)}, Balance Due: ${formatINR(targetInvoice.balanceDue)}.`;
    const res = await dispatchWhatsAppCloudApi({
      orgId,
      recipientPhone: targetInvoice.customer.mobile,
      docType: 'invoice',
      docId: targetInvoice.id,
      docNumber: targetInvoice.invoiceNumber,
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

  const [selectedTemplate, setSelectedTemplate] = useState<InvoicePrintTemplate>('standard');
  const [showBankDetails, setShowBankDetails] = useState<boolean>(true);
  const [showPaymentHistory, setShowPaymentHistory] = useState<boolean>(true);
  const [dimensionUnit, setDimensionUnit] = useState<DimensionDisplayMode>('in-mm');

  const [downloadSuccess, setDownloadSuccess] = useState(false);

  const getPrintOpts = (): PrintOptions => ({
    template: selectedTemplate,
    showBankDetails,
    showPaymentHistory,
    dimensionUnit,
    gstRate,
    hsnCode,
    declaration,
  });

  // Effective invoice incorporating live unsaved edits if in edit mode
  const getEffectiveInvoice = (): Invoice => {
    if (!isEditing) return invoice;
    return {
      ...invoice,
      date: editDate,
      dueDate: editDueDate,
      vehicleNumber: editVehicleNumber.trim().toUpperCase() || undefined,
      eWayBillNumber: editEWayBillNumber.trim().toUpperCase() || undefined,
      placeOfSupply: editPlaceOfSupply.trim() || undefined,
      reverseCharge: editReverseCharge,
      irn: editIrn.trim().toUpperCase() || undefined,
      ackNo: editAckNo.trim() || undefined,
      ackDate: editAckDate.trim() || undefined,
      signedQrData: editSignedQr.trim() || undefined,
      status: currentBalanceDue <= 0 ? 'paid' : currentReceived > 0 ? 'partially_paid' : editStatus,
      notes: editNotes.trim() || undefined,
      customer: {
        ...invoice.customer,
        name: custName.trim() || invoice.customer.name,
        companyName: custCompany.trim() || undefined,
        mobile: custMobile.trim() || invoice.customer.mobile,
        address: custAddress.trim() || invoice.customer.address,
        city: custCity.trim() || invoice.customer.city,
        gstin: custGstin.trim().toUpperCase() || undefined,
        shippingAddress: sameAsBilling ? custAddress.trim() : (custShippingAddress.trim() || custAddress.trim()),
        shippingCity: sameAsBilling ? custCity.trim() : (custShippingCity.trim() || custCity.trim()),
        sameAsBilling,
      },
      items: editItems,
      extraCharges: editExtraCharges.length > 0 ? editExtraCharges : undefined,
      roundOff: currentRoundOff,
      totalAmount: currentGrandTotal,
      advanceReceived: currentReceived,
      balanceDue: currentBalanceDue,
    };
  };

  const handlePrint = () => {
    const targetInvoice = getEffectiveInvoice();
    const html = generateInvoicePrintHtml(targetInvoice, businessProfile, selectedTemplate, getPrintOpts());
    const docFilename = buildDocumentFilename(
      targetInvoice.customer.companyName || targetInvoice.customer.name,
      targetInvoice.invoiceNumber
    );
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
      const targetInvoice = getEffectiveInvoice();
      const html = generateInvoicePrintHtml(targetInvoice, businessProfile, selectedTemplate, getPrintOpts());
      const pdfFile = await generatePdfFileFromHtml(
        html,
        targetInvoice.customer.companyName || targetInvoice.customer.name,
        targetInvoice.invoiceNumber
      );
      downloadPdfFile(pdfFile, pdfFile.name);
      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 2500);
    } catch (err: any) {
      const refId = err?.diagnosticEventId ? ` (Ref: ${err.diagnosticEventId})` : '';
      setShareFeedback(`Could not generate invoice PDF${refId}. Please retry.`);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleDownloadHtml = () => {
    const targetInvoice = getEffectiveInvoice();
    const html = generateInvoicePrintHtml(targetInvoice, businessProfile, selectedTemplate, getPrintOpts());
    const docFilename = buildDocumentFilename(
      targetInvoice.customer.companyName || targetInvoice.customer.name,
      targetInvoice.invoiceNumber
    );
    downloadPrintableHtml(docFilename, html);
    setDownloadSuccess(true);
    setTimeout(() => setDownloadSuccess(false), 2500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/70 backdrop-blur-xs overflow-hidden overscroll-contain animate-in fade-in printable-modal-overlay"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl overflow-hidden flex flex-col my-auto max-h-[92dvh] printable-modal-container"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Header Bar */}
        <div className="p-3.5 sm:px-5 bg-slate-900 text-white flex flex-col gap-2.5 shrink-0 no-print">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold shrink-0">
                <FileCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-base font-bold text-white">{invoice.invoiceNumber}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10.5px] font-mono font-bold uppercase ${
                      invoice.status === 'paid'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : invoice.status === 'partially_paid'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'bg-red-500/20 text-red-300 border border-red-500/40'
                    }`}
                  >
                    {invoice.status.replace('_', ' ')}
                  </span>
                  {invoice.quoteNumber && (
                    <span className="text-xs text-slate-400 font-mono hidden sm:inline">
                      Quote: {invoice.quoteNumber}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300 truncate">
                  {invoice.customer.companyName || invoice.customer.name} •{' '}
                  <span className="font-mono font-bold text-white">{formatINR(invoice.totalAmount)}</span>
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white transition-colors shrink-0 cursor-pointer"
              title="Close (Esc)"
              aria-label="Close"
              type="button"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Clean Labeled Action Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5 [&>button]:whitespace-nowrap [&>button]:shrink-0">
            {!isEditing ? (
              <>
                {roundCurrency(invoice.balanceDue) > 0 ? (
                  <button
                    onClick={() => {
                      setPayAmount(roundCurrency(invoice.balanceDue));
                      setIsRecordingPayment((prev) => !prev);
                    }}
                    className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                    type="button"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>+ Pay</span>
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      if (isEditLocked) {
                        setShareFeedback(editLockState.reason || 'Invoice is locked by CA Audit Policy.');
                        return;
                      }
                      if (onEditInvoice) {
                        onClose();
                        onEditInvoice(invoice);
                      } else {
                        setIsEditing(true);
                      }
                    }}
                    className={`h-9 px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                      isEditLocked
                        ? 'bg-white/5 text-slate-400 cursor-not-allowed'
                        : 'bg-white/10 hover:bg-white/20 text-white cursor-pointer'
                    }`}
                    type="button"
                    title={isEditLocked ? editLockState.reason : 'Edit Invoice'}
                  >
                    {isEditLocked ? <Lock className="w-3.5 h-3.5 text-amber-400" /> : <Edit2 className="w-3.5 h-3.5" />}
                    <span>{isEditLocked ? 'Locked' : 'Edit'}</span>
                  </button>
                )}

                <button
                  onClick={handleSendWhatsApp}
                  disabled={isSharingPdf}
                  className="h-9 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  type="button"
                  title="Generate Invoice PDF and share via WhatsApp"
                >
                  {isSharingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <MessageSquare className="w-3.5 h-3.5" />
                  )}
                  <span>{isSharingPdf ? 'PDF...' : 'WhatsApp'}</span>
                </button>

                <button
                  onClick={handleDownloadPdf}
                  disabled={isDownloadingPdf}
                  className="h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                  type="button"
                  title="Download A4 PDF directly with all graphics & tables"
                >
                  {isDownloadingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{isDownloadingPdf ? 'Saving...' : 'Save PDF'}</span>
                </button>

                <button
                  onClick={handlePrint}
                  className="hidden sm:flex h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                  type="button"
                  title="Print Tax Invoice or Save as PDF"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>

                {/* Labeled More Actions Overflow Menu */}
                <div className="relative ml-auto">
                  <button
                    type="button"
                    onClick={() => setShowMoreActions((prev) => !prev)}
                    aria-expanded={showMoreActions}
                    aria-label="More invoice actions"
                    className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                    <span>More</span>
                  </button>

                  {showMoreActions && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setShowMoreActions(false)}
                        aria-hidden="true"
                      />
                      <div className="absolute right-0 top-full mt-1.5 w-60 max-h-[65vh] overflow-y-auto rounded-xl bg-white text-slate-800 border border-slate-200 shadow-2xl py-1.5 z-30 flex flex-col">
                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreActions(false);
                            handlePrint();
                          }}
                          className="w-full sm:hidden px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Printer className="w-4 h-4 text-blue-600 shrink-0" />
                          <span>Print</span>
                        </button>

                        {roundCurrency(invoice.balanceDue) > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreActions(false);
                              if (isEditLocked) {
                                setShareFeedback(editLockState.reason || 'Invoice is locked by CA Audit Policy.');
                                return;
                              }
                              if (onEditInvoice) {
                                onClose();
                                onEditInvoice(invoice);
                              } else {
                                setIsEditing(true);
                              }
                            }}
                            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                          >
                            {isEditLocked ? (
                              <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                            ) : (
                              <Edit2 className="w-4 h-4 text-blue-600 shrink-0" />
                            )}
                            <span>{isEditLocked ? 'Edit Locked (CA Policy)' : 'Edit Invoice'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreActions(false);
                            setShowEwayModal(true);
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Truck className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>{invoice.eWayBillNumber ? 'View / Update E-Way Bill' : 'Generate E-Way Bill'}</span>
                        </button>

                        {showEInvoiceSection && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreActions(false);
                              setShowIrnPanel((p) => !p);
                            }}
                            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                          >
                            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                            <span>{invoice.irn ? 'View / Edit e-Invoice (IRN)' : 'Attach e-Invoice (IRN / QR)'}</span>
                          </button>
                        )}

                        {isSupabaseConfigured && (
                          <button
                            type="button"
                            disabled={isSharingPdf}
                            onClick={() => {
                              setShowMoreActions(false);
                              handleSendWhatsAppCloud();
                            }}
                            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50 flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
                          >
                            <MessageSquare className="w-4 h-4 shrink-0" />
                            <span>Send Auto WhatsApp Alert</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreActions(false);
                            handleDownloadHtml();
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Download className="w-4 h-4 text-slate-500 shrink-0" />
                          <span>{downloadSuccess ? 'HTML Saved!' : 'Download Printable HTML'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreActions(false);
                            onDuplicateInvoice(invoice);
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Copy className="w-4 h-4 text-slate-500 shrink-0" />
                          <span>Duplicate Invoice</span>
                        </button>

                        {onOpenCreateNote && invoice.status !== 'draft' && invoice.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreActions(false);
                              onOpenCreateNote(invoice);
                            }}
                            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-amber-800 hover:bg-amber-50 flex items-center gap-2.5 cursor-pointer"
                          >
                            <FileMinus className="w-4 h-4 shrink-0" />
                            <span>Credit / Debit Note</span>
                          </button>
                        )}

                        {onCancelInvoice && invoice.status !== 'draft' && invoice.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreActions(false);
                              setShowCancelConfirm(true);
                            }}
                            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-orange-700 hover:bg-orange-50 flex items-center gap-2.5 cursor-pointer"
                          >
                            <Ban className="w-4 h-4 shrink-0" />
                            <span>Cancel Invoice</span>
                          </button>
                        )}

                        {(!isEditLocked || invoice.status === 'draft' || invoice.isDraft) && (
                          <>
                            <div className="my-1 border-t border-slate-100" />
                            <button
                              type="button"
                              onClick={() => {
                                setShowMoreActions(false);
                                setShowDeleteConfirm(true);
                              }}
                              className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-red-600 hover:bg-red-50 flex items-center gap-2.5 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4 shrink-0" />
                              <span>Delete Invoice</span>
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <>
                <button
                  onClick={() => setIsEditing(false)}
                  className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 text-xs font-bold transition-colors cursor-pointer"
                  type="button"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveInvoiceEdits}
                  className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                  type="button"
                >
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                  <span>Save Changes</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Template Selector & Print Options Toolbar (Collapsible on Mobile) */}
        {!isEditing && (
          <div className="px-3.5 py-2 sm:px-6 bg-slate-100 border-b border-slate-200 shrink-0 no-print">
            {/* Mobile Compact Summary Toggle */}
            <div className="sm:hidden flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                <span className="text-xs font-bold text-slate-800 truncate">
                  {INVOICE_TEMPLATES.find((t) => t.id === selectedTemplate)?.label}
                </span>
                <span className="text-[11px] font-mono text-slate-500">({dimensionUnit})</span>
              </div>
              <button
                type="button"
                onClick={() => setShowMobilePrintOpts((prev) => !prev)}
                className="h-7 px-2.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <span>{showMobilePrintOpts ? 'Hide Options' : 'Print Setup'}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showMobilePrintOpts ? 'rotate-180' : ''}`} />
              </button>
            </div>

            <div
              className={`${
                showMobilePrintOpts ? 'flex mt-2.5 pt-2.5 border-t border-slate-200' : 'hidden sm:flex'
              } flex-wrap items-center justify-between gap-2.5`}
            >
              {/* Template Selector Pills */}
              <div className="flex flex-wrap items-center gap-1 bg-slate-200/80 p-1 rounded-xl w-full sm:w-auto">
                {INVOICE_TEMPLATES.map((tmpl) => {
                  const isActive = selectedTemplate === tmpl.id;
                  return (
                    <button
                      key={tmpl.id}
                      onClick={() => setSelectedTemplate(tmpl.id)}
                      className={`flex-1 sm:flex-initial justify-center h-7 px-2.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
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
                <label className="flex items-center gap-1.5 cursor-pointer font-medium select-none hover:text-slate-900">
                  <input
                    type="checkbox"
                    checked={showBankDetails}
                    onChange={(e) => setShowBankDetails(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span>Bank Details</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer font-medium select-none hover:text-slate-900">
                  <input
                    type="checkbox"
                    checked={showPaymentHistory}
                    onChange={(e) => setShowPaymentHistory(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span>Payment History</span>
                </label>
              </div>
            </div>
          </div>
        )}

        {shareFeedback && (
          <div className="mx-4 sm:mx-6 mt-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 no-print">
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

        {/* Cancel Invoice Drawer */}
        {isEditLocked && !isEditing && (
          <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-amber-900 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 no-print">
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>
                <strong>CA Audit Lock Active:</strong> {editLockState.reason}
              </span>
            </div>
          </div>
        )}
        {showCancelConfirm && onCancelInvoice && (
          <div className="p-3 bg-orange-50 border-b border-orange-200 flex flex-wrap items-center justify-between gap-2 text-xs text-orange-950">
            <div className="flex items-center gap-2 flex-1 min-w-[240px]">
              <Ban className="w-4 h-4 text-orange-700 shrink-0" />
              <input
                type="text"
                placeholder="Enter cancellation reason (retained for GSTR-1 audit)..."
                className="flex-1 h-8 px-2.5 rounded border border-orange-300 bg-white text-slate-900 text-xs"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setShowCancelConfirm(false)}
                className="px-2.5 py-1 rounded bg-white border border-slate-300 text-slate-700 font-bold"
                type="button"
              >
                Keep
              </button>
              <button
                disabled={!cancelReason.trim()}
                onClick={() => {
                  onCancelInvoice(invoice.id, cancelReason);
                  setShowCancelConfirm(false);
                }}
                className="px-2.5 py-1 rounded bg-orange-600 disabled:opacity-50 text-white font-bold"
                type="button"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        )}

        {/* Delete Confirmation Alert Banner */}
        {showDeleteConfirm && (
          <div className="p-3 bg-red-50 border-b border-red-200 flex items-center justify-between text-xs text-red-900 animate-in fade-in">
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>Are you sure you want to permanently delete <strong>{invoice.invoiceNumber}</strong>? This cannot be undone.</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="px-2.5 py-1 rounded bg-white border border-slate-300 text-slate-700 font-bold hover:bg-slate-50"
                type="button"
              >
                No, Keep
              </button>
              <button
                onClick={() => {
                  onDeleteInvoice(invoice.id);
                  onClose();
                }}
                className="px-2.5 py-1 rounded bg-red-600 text-white font-bold hover:bg-red-700 shadow-xs"
                type="button"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        )}

        {/* Quick Record Payment Drawer (always visible at top when opened) */}
        {isRecordingPayment && (
          <form
            onSubmit={handleRecordPaymentSubmit}
            className="p-4 sm:px-6 bg-emerald-50/95 border-b border-emerald-200 space-y-3 shrink-0 no-print animate-in fade-in"
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-emerald-950 flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-emerald-700" />
                <span>Record New Client Payment Entry • Balance Due: {formatINR(roundCurrency(invoice.balanceDue))}</span>
              </span>
              <button
                onClick={() => setIsRecordingPayment(false)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                type="button"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-0.5">Amount (₹) *</label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  max={roundCurrency(invoice.balanceDue)}
                  className="w-full h-8 px-2.5 rounded border border-slate-300 font-mono font-bold bg-white"
                  value={payAmount || ''}
                  onChange={(e) => setPayAmount(parseFloat(e.target.value) || 0)}
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-0.5">Payment Mode</label>
                <select
                  className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-bold"
                  value={payMode}
                  onChange={(e: any) => setPayMode(e.target.value)}
                >
                  <option value="UPI">UPI</option>
                  <option value="NEFT">NEFT / NetBanking</option>
                  <option value="Cash">Cash</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Card">Card (POS)</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-0.5">UTR / Cheque Ref</label>
                <input
                  type="text"
                  placeholder="e.g. UPI8291039"
                  className="w-full h-8 px-2.5 rounded border border-slate-300 font-mono bg-white"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-0.5">Milestone / Remarks</label>
                <input
                  type="text"
                  placeholder="e.g. 40% On Dispatch"
                  className="w-full h-8 px-2.5 rounded border border-slate-300 bg-white"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsRecordingPayment(false)}
                className="h-7 px-3 rounded bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-7 px-4 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
                <span>Save Payment</span>
              </button>
            </div>
          </form>
        )}

        {/* Scrollable Invoice Sheet Body */}
        <div className="p-3 sm:p-6 overflow-y-auto space-y-4 sm:space-y-6 text-slate-800 text-xs">
          {/* GST e-Invoice (IRN / Signed QR / NIC JSON) Panel — Compact strip */}
          {showEInvoiceSection && (
            <div className="bg-blue-50/70 rounded-xl border border-blue-200 p-2.5 sm:p-3.5 text-xs flex flex-col gap-2 no-print">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-700" />
                  <span className="font-bold text-slate-900 uppercase tracking-wide text-[11px]">
                    GST e-Invoice (IRN &amp; Signed QR)
                  </span>
                  <span
                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                      invoice.irn
                        ? 'bg-emerald-100 text-emerald-800'
                        : modalEInvoiceCheck.applicable
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {invoice.irn
                      ? 'IRN Recorded'
                      : modalEInvoiceCheck.applicable
                      ? `Pending IRP (${activeEInvoiceCfg.mode === 'mandatory' ? 'Mandatory' : 'Voluntary'})`
                      : 'Optional (Disabled in Settings)'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const target = getEffectiveInvoice();
                      const check = validateEInvoiceReadiness(target, businessProfile);
                      if (!check.valid) {
                        setIrnFeedback({ type: 'error', text: check.errors[0] });
                        return;
                      }
                      downloadNicEInvoiceJson(target, businessProfile, { gstRate, defaultHsn: hsnCode });
                      setIrnFeedback({
                        type: check.warnings.length > 0 ? 'info' : 'success',
                        text:
                          check.warnings[0] ||
                          'Downloaded NIC e-Invoice JSON (v1.1) for bulk upload on einvoice1.gst.gov.in.',
                      });
                    }}
                    className="h-7 px-2.5 rounded-lg bg-white hover:bg-blue-100 border border-blue-300 text-blue-800 font-bold text-[11px] cursor-pointer"
                  >
                    NIC e-Invoice JSON
                  </button>
                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => setShowIrnPanel((p) => !p)}
                      className="h-7 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] cursor-pointer"
                    >
                      {showIrnPanel ? 'Close IRN Edit' : invoice.irn ? 'Update IRN / QR' : '+ Attach IRN / QR'}
                    </button>
                  )}
                </div>
              </div>

              {invoice.irn && !showIrnPanel && !isEditing && (
                <div className="text-[11px] text-slate-700 font-mono break-all bg-white p-2 rounded-lg border border-blue-100">
                  <div><strong>IRN:</strong> {invoice.irn}</div>
                  {(invoice.ackNo || invoice.ackDate) && (
                    <div className="mt-0.5">
                      {invoice.ackNo ? `Ack No: ${invoice.ackNo}` : ''}
                      {invoice.ackNo && invoice.ackDate ? ' • ' : ''}
                      {invoice.ackDate ? `Ack Date: ${invoice.ackDate}` : ''}
                    </div>
                  )}
                  <div className="text-[10px] font-sans text-slate-500 mt-0.5">
                    {invoice.signedQrData
                      ? '✓ IRP SignedQRCode attached (renders as statutory QR on PDF & Print)'
                      : 'IRP SignedQRCode not attached yet — attach it to print the statutory QR.'}
                  </div>
                </div>
              )}

              {(showIrnPanel || isEditing) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="64-char IRP IRN"
                    className="sm:col-span-2 h-8 px-2.5 rounded-lg border border-slate-300 font-mono text-[11px] uppercase bg-white text-slate-900"
                    value={editIrn}
                    onChange={(e) => setEditIrn(e.target.value.toUpperCase().replace(/[^A-F0-9]/g, '').slice(0, 64))}
                  />
                  <input
                    type="text"
                    placeholder="Ack No."
                    className="h-8 px-2.5 rounded-lg border border-slate-300 font-mono text-[11px] bg-white text-slate-900"
                    value={editAckNo}
                    onChange={(e) => setEditAckNo(e.target.value)}
                  />
                  <input
                    type="text"
                    placeholder="Ack Date (DD-MM-YYYY)"
                    className="h-8 px-2.5 rounded-lg border border-slate-300 font-mono text-[11px] bg-white text-slate-900"
                    value={editAckDate}
                    onChange={(e) => setEditAckDate(e.target.value)}
                  />
                  <input
                    type="text"
                    placeholder="IRP SignedQRCode string (renders statutory QR on print/PDF)"
                    className="sm:col-span-2 h-8 px-2.5 rounded-lg border border-slate-300 font-mono text-[10.5px] bg-white text-slate-900"
                    value={editSignedQr}
                    onChange={(e) => setEditSignedQr(e.target.value)}
                  />
                  {!isEditing && (
                    <div className="sm:col-span-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateInvoice({
                            ...invoice,
                            irn: editIrn.trim().toUpperCase() || undefined,
                            ackNo: editAckNo.trim() || undefined,
                            ackDate: editAckDate.trim() || undefined,
                            signedQrData: editSignedQr.trim() || undefined,
                            eInvoiceStatus: modalEInvoiceCheck.applicable
                              ? editIrn.trim()
                                ? 'generated'
                                : 'pending'
                              : invoice.eInvoiceStatus,
                          });
                          setShowIrnPanel(false);
                          setIrnFeedback({ type: 'success', text: 'Saved e-Invoice IRN & QR details to invoice.' });
                        }}
                        className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
                      >
                        Save IRN Details
                      </button>
                    </div>
                  )}
                </div>
              )}

              {irnFeedback && (
                <div
                  className={`text-[11px] px-2.5 py-1.5 rounded-lg border ${
                    irnFeedback.type === 'error'
                      ? 'bg-red-50 border-red-200 text-red-800'
                      : irnFeedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  {irnFeedback.text}
                </div>
              )}
            </div>
          )}

          {/* Official Tax Invoice Sheet Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-6 shadow-xs flex flex-col gap-4 sm:gap-6 printable-sheet">
            {/* Header: Seller Business Info & Invoice Meta */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 sm:gap-6 pb-4 sm:pb-5 border-b border-slate-200">
              <div className="flex flex-col items-start text-left">
                {businessProfile.companyLogoUrl ? (
                  <img
                    src={businessProfile.companyLogoUrl}
                    alt={businessProfile.shopName}
                    className="max-h-12 max-w-40 object-contain mb-2 self-start"
                  />
                ) : null}
                <span className="font-bold text-base sm:text-lg text-slate-900 tracking-tight">{businessProfile.shopName}</span>
                <span className="text-xs text-blue-700 font-semibold">{businessProfile.tagline}</span>
                <span className="text-[11px] text-slate-600 mt-1">{businessProfile.address}, {businessProfile.city}, {businessProfile.state} - {businessProfile.pinCode}</span>
                <span className="text-[11px] font-mono text-slate-600 break-words">Mobile: {businessProfile.mobile} • Email: {businessProfile.email}</span>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className="font-mono text-[11px] font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    GSTIN: {businessProfile.gstin}
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-start text-left sm:items-end sm:text-right w-full sm:w-auto pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                <span className="font-mono text-[11px] sm:text-xs uppercase tracking-wider text-blue-800 font-bold bg-blue-50 px-2.5 py-1 rounded border border-blue-200">
                  ORIGINAL TAX INVOICE
                </span>
                <span className="font-mono text-base sm:text-lg font-bold text-slate-900 mt-2">{invoice.invoiceNumber}</span>

                {!isEditing ? (
                  <div className="flex flex-col text-left sm:text-right text-[11px] text-slate-600 font-mono mt-1 space-y-0.5">
                    <span>Invoice Date: <strong>{invoice.date}</strong></span>
                    <span>Due Date: <strong>{invoice.dueDate}</strong></span>
                    <span>
                      Place of Supply:{' '}
                      <strong>
                        {invoice.placeOfSupply ||
                          resolvePlaceOfSupply(invoice.customer.shippingState || businessProfile.state, invoice.customer.gstin || businessProfile.gstin) ||
                          'N/A'}
                      </strong>
                    </span>
                    {invoice.vehicleNumber && <span>Vehicle No.: <strong>{invoice.vehicleNumber}</strong></span>}
                    {invoice.eWayBillNumber && <span>E-Way Bill No.: <strong>{invoice.eWayBillNumber}</strong></span>}
                    <span>Reverse Charge: <strong>{invoice.reverseCharge ? 'Yes' : 'No'}</strong></span>
                    {invoice.quoteNumber && <span>Quote Ref: <strong>{invoice.quoteNumber}</strong></span>}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2 text-left">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block">Invoice Date</label>
                      <input
                        type="date"
                        className="h-7 px-2 border border-slate-300 rounded font-mono text-[11px] w-32 bg-white"
                        value={dateStringToIso(editDate)}
                        onChange={(e) => setEditDate(isoToDisplayDate(e.target.value))}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block">Due Date</label>
                      <input
                        type="date"
                        className="h-7 px-2 border border-slate-300 rounded font-mono text-[11px] w-32 bg-white"
                        value={dateStringToIso(editDueDate)}
                        onChange={(e) => setEditDueDate(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block">Vehicle No.</label>
                      <input
                        type="text"
                        placeholder="e.g. UP16 AB 1234"
                        className="h-7 px-2 border border-slate-300 rounded font-mono text-[11px] font-bold uppercase w-32 bg-white"
                        value={editVehicleNumber}
                        onChange={(e) => setEditVehicleNumber(e.target.value.toUpperCase())}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block">E-Way Bill No.</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={12}
                        placeholder="12-digit EWB No."
                        className={`h-7 px-2 border rounded font-mono text-[11px] font-bold w-32 bg-white ${
                          editEWayBillNumber.trim() && !isValidEWayBillNumber(editEWayBillNumber)
                            ? 'border-red-500 text-red-700'
                            : 'border-slate-300'
                        }`}
                        value={editEWayBillNumber}
                        onChange={(e) => setEditEWayBillNumber(e.target.value.replace(/\D/g, '').slice(0, 12))}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block">Place of Supply</label>
                      <select
                        className="h-7 px-2 border border-slate-300 rounded text-[11px] font-semibold w-40 bg-white"
                        value={
                          resolvePlaceOfSupply(editPlaceOfSupply) ||
                          editPlaceOfSupply ||
                          resolvePlaceOfSupply(
                            invoice.customer.shippingState || businessProfile.state,
                            invoice.customer.gstin || businessProfile.gstin
                          ) ||
                          ''
                        }
                        onChange={(e) => setEditPlaceOfSupply(e.target.value)}
                      >
                        <option value="">Select State of Supply...</option>
                        {Boolean(
                          (resolvePlaceOfSupply(editPlaceOfSupply) || editPlaceOfSupply) &&
                            !PLACE_OF_SUPPLY_OPTIONS.some(
                              (o) => o.label === (resolvePlaceOfSupply(editPlaceOfSupply) || editPlaceOfSupply)
                            )
                        ) && (
                          <option value={resolvePlaceOfSupply(editPlaceOfSupply) || editPlaceOfSupply}>
                            {resolvePlaceOfSupply(editPlaceOfSupply) || editPlaceOfSupply}
                          </option>
                        )}
                        {PLACE_OF_SUPPLY_OPTIONS.map((opt) => (
                          <option key={opt.code} value={opt.label}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block">Reverse Charge</label>
                      <select
                        className="h-7 px-2 border border-slate-300 rounded text-[11px] font-bold w-32 bg-white"
                        value={editReverseCharge ? 'yes' : 'no'}
                        onChange={(e) => setEditReverseCharge(e.target.value === 'yes')}
                      >
                        <option value="no">No</option>
                        <option value="yes">Yes (RCM)</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bill To & Buyer Information */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-50 rounded-xl border border-slate-200">
              <div className="flex flex-col gap-1">
                <span className="font-bold text-[11px] text-slate-400 uppercase tracking-wider">
                  Billed To / Buyer Details
                </span>
                {!isEditing ? (
                  <>
                    <span className="font-bold text-sm text-slate-900">
                      {invoice.customer.companyName || invoice.customer.name}
                    </span>
                    {invoice.customer.companyName && (
                      <span className="text-xs text-slate-700 font-medium">Contact: {invoice.customer.name}</span>
                    )}
                    <span className="text-[11px] font-mono text-slate-600">Phone: {invoice.customer.mobile}</span>
                    {invoice.customer.gstin ? (
                      <span className="font-mono text-[11px] font-bold text-blue-800 bg-white inline-block w-fit px-2 py-0.5 rounded border border-blue-200 mt-0.5">
                        GSTIN: {invoice.customer.gstin}
                      </span>
                    ) : (
                      <span className="text-[10.5px] text-slate-400 italic">Unregistered Consumer</span>
                    )}
                    <div className="mt-1 pt-1 border-t border-slate-200 text-xs text-slate-800">
                      <span className="font-semibold text-slate-500 text-[10.5px] block uppercase">Billing Address:</span>
                      <span>{invoice.customer.address}, {invoice.customer.city}</span>
                    </div>
                  </>
                ) : (
                  <div className="space-y-1.5 pt-1">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Company Name</label>
                      <input
                        type="text"
                        placeholder="Company Name"
                        className="w-full h-7 px-2 border border-slate-300 rounded text-xs font-bold bg-white"
                        value={custCompany}
                        onChange={(e) => setCustCompany(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Contact Person</label>
                      <input
                        type="text"
                        placeholder="Contact Person"
                        className="w-full h-7 px-2 border border-slate-300 rounded text-xs bg-white"
                        value={custName}
                        onChange={(e) => setCustName(e.target.value)}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">GSTIN</label>
                        <input
                          type="text"
                          placeholder="GSTIN"
                          className="w-full h-7 px-2 border border-slate-300 rounded text-xs font-mono font-bold uppercase bg-white"
                          value={custGstin}
                          onChange={(e) => setCustGstin(e.target.value.toUpperCase())}
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Mobile Number</label>
                        <input
                          type="text"
                          placeholder="Mobile Number"
                          className="w-full h-7 px-2 border border-slate-300 rounded text-xs font-mono bg-white"
                          value={custMobile}
                          onChange={(e) => setCustMobile(e.target.value)}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Billing Address</label>
                      <textarea
                        rows={2}
                        placeholder="Registered Billing Address"
                        className="w-full p-1.5 border border-slate-300 rounded text-xs bg-white"
                        value={custAddress}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustAddress(val);
                          if (sameAsBilling) {
                            setCustShippingAddress(val);
                          }
                        }}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Billing City</label>
                      <input
                        type="text"
                        placeholder="City"
                        className="w-full h-7 px-2 border border-slate-300 rounded text-xs bg-white"
                        value={custCity}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustCity(val);
                          if (sameAsBilling) {
                            setCustShippingCity(val);
                          }
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-1 border-t md:border-t-0 md:border-l md:pl-4 border-slate-200 pt-3 md:pt-0">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[11px] text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-blue-700" />
                    <span>Shipped To / Consignee Address</span>
                  </span>
                  {isEditing && (
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-800 cursor-pointer bg-blue-50 hover:bg-blue-100 px-2 py-0.5 rounded border border-blue-200 select-none transition-colors">
                      <input
                        type="checkbox"
                        checked={sameAsBilling}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSameAsBilling(checked);
                          if (checked) {
                            setCustShippingAddress(custAddress);
                            setCustShippingCity(custCity);
                          }
                        }}
                        className="rounded text-blue-600 focus:ring-blue-500 w-3 h-3"
                      />
                      <span>Same as billing address</span>
                    </label>
                  )}
                </div>

                {!isEditing ? (
                  <>
                    <div className="text-xs text-slate-800 leading-relaxed font-medium">
                      {invoice.customer.shippingAddress || invoice.customer.address}
                    </div>
                    <div className="text-[11px] text-slate-600 font-semibold">
                      City / State: {invoice.customer.shippingCity || invoice.customer.city} • State: {buyerState}
                    </div>
                    {(invoice.customer.sameAsBilling !== false &&
                      (!invoice.customer.shippingAddress || invoice.customer.shippingAddress === invoice.customer.address)) && (
                      <span className="text-[10px] bg-blue-50 text-blue-700 border border-blue-200 font-bold px-1.5 py-0.5 rounded w-fit">
                        ✓ Same as Billing Address
                      </span>
                    )}
                    <div className="mt-2 flex items-center gap-1.5 text-[10.5px] text-emerald-800 font-semibold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 w-fit">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                      <span>
                        {(() => {
                          if (modalScheme !== 'regular') {
                            return `${modalTaxSnap.documentType} (${modalScheme === 'composition' ? 'Composition' : 'Non-GST'})`;
                          }
                          if (treat.supplyReason === 'sez_lut' || treat.supplyReason === 'export_lut') {
                            return 'Zero-Rated Supply (Under LUT)';
                          }
                          const activeRates = Array.from(
                            new Set((modalTaxSnap.rateBreakup || []).map((r) => r.gstRate).filter((r) => r > 0))
                          );
                          if (isIntraState) {
                            if (activeRates.length === 1) {
                              const half = (activeRates[0] / 2).toFixed(1).replace(/\.0$/, '');
                              return `Intra-State (CGST ${half}% + SGST ${half}%)`;
                            }
                            return activeRates.length > 1 ? 'Intra-State (Mixed CGST + SGST)' : 'Intra-State (0% Exempt)';
                          }
                          if (activeRates.length === 1) return `Inter-State (IGST ${activeRates[0]}%)`;
                          return activeRates.length > 1 ? 'Inter-State (Mixed IGST)' : 'Inter-State (0% Exempt)';
                        })()}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="space-y-1.5 pt-1">
                    {sameAsBilling ? (
                      <div className="p-3 bg-blue-50/50 rounded-lg border border-dashed border-blue-200 text-xs text-slate-600">
                        <span className="font-semibold text-blue-900 block mb-1">
                          ✓ Shipping destination matches registered billing address:
                        </span>
                        <div className="text-slate-800 font-medium">
                          {custAddress || 'Billing address pending'}, {custCity}
                        </div>
                        <span className="text-[10.5px] text-slate-400 block mt-1">
                          Uncheck "Same as billing address" above if delivery site is different.
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-1.5 animate-in fade-in">
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Site / Delivery Address</label>
                          <textarea
                            rows={3}
                            placeholder="Site Delivery Address"
                            className="w-full p-2 border border-blue-300 rounded text-xs bg-white focus:ring-1 focus:ring-blue-600"
                            value={custShippingAddress}
                            onChange={(e) => setCustShippingAddress(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Shipping City</label>
                          <input
                            type="text"
                            placeholder="Delivery City"
                            className="w-full h-7 px-2 border border-slate-300 rounded text-xs bg-white"
                            value={custShippingCity}
                            onChange={(e) => setCustShippingCity(e.target.value)}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Line Items Fenestration Schedule */}
            <div>
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200">
                <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wide">
                  Itemized Fenestration Schedule ({currentItems.length} Products)
                </h4>
                {isEditing && (
                  <button
                    onClick={handleAddNewCustomItem}
                    className="h-7 px-2.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs flex items-center gap-1"
                    type="button"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Item</span>
                  </button>
                )}
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <datalist id="invoice-detail-hsn-list">
                  {COMMON_HSN_CODES.map((entry) => (
                    <option key={entry.code} value={entry.code}>
                      {entry.code} — {entry.label}
                    </option>
                  ))}
                </datalist>
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-600 font-semibold uppercase text-[10.5px] border-b border-slate-200">
                      <th className="py-2.5 px-3 w-10 text-center">#</th>
                      <th className="py-2.5 px-3">Description &amp; UPVC Typology</th>
                      <th className="py-2.5 px-3">HSN / SAC</th>
                      <th className="py-2.5 px-3">Dimensions</th>
                      <th className="py-2.5 px-3 text-center">Qty</th>
                      <th className="py-2.5 px-3 text-right">Area (Sq.Ft)</th>
                      <th className="py-2.5 px-3 text-right">Rate / Sq.Ft (₹)</th>
                      <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                      {isEditing && <th className="py-2.5 px-3 w-10 text-center">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {currentItems.map((item, idx) => (
                      <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-3 text-center font-mono font-bold text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3">
                          {!isEditing ? (
                            <div className="flex flex-col">
                              <span className="font-bold text-slate-900">{item.name}</span>
                              <span className="text-[11px] text-slate-500 font-medium">
                                {item.locationTag || 'General'} • {item.profileBrand} • {item.glassPackage}
                              </span>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-1">
                              <input
                                type="text"
                                className="h-6 px-1.5 border border-slate-300 rounded font-bold text-xs w-full"
                                value={item.name}
                                onChange={(e) => handleUpdateItemField(idx, 'name', e.target.value)}
                              />
                              <input
                                type="text"
                                className="h-5 px-1.5 border border-slate-200 rounded text-[10.5px] text-slate-600 w-full"
                                value={item.locationTag}
                                onChange={(e) => handleUpdateItemField(idx, 'locationTag', e.target.value)}
                              />
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                          {!isEditing ? (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[11px]">
                              {item.hsnCode || hsnCode}
                            </span>
                          ) : (
                            <input
                              type="text"
                              list="invoice-detail-hsn-list"
                              maxLength={8}
                              placeholder={hsnCode}
                              className="h-6 w-24 px-1.5 border border-slate-300 rounded font-mono text-[11px] font-bold"
                              value={item.hsnCode ?? hsnCode}
                              onChange={(e) =>
                                handleUpdateItemField(
                                  idx,
                                  'hsnCode',
                                  e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 8)
                                )
                              }
                            />
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono font-medium text-slate-700 whitespace-nowrap">
                          {(() => {
                            const dims = getItemDimensionDisplays(item, dimensionUnit);
                            return (
                              <>
                                <div>{dims.primary}</div>
                                {dims.secondary && (
                                  <div className="text-[10px] text-slate-500">{dims.secondary}</div>
                                )}
                              </>
                            );
                          })()}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold">
                          {!isEditing ? (
                            item.quantity
                          ) : (
                            <input
                              type="number"
                              min="1"
                              className="h-6 w-12 border border-slate-300 rounded text-center font-bold"
                              value={item.quantity}
                              onChange={(e) =>
                                handleUpdateItemField(idx, 'quantity', parseInt(e.target.value) || 1)
                              }
                            />
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-700">
                          {!isEditing ? (
                            item.totalAreaSqFt.toFixed(1)
                          ) : (
                            <input
                              type="number"
                              step="0.1"
                              className="h-6 w-16 border border-slate-300 rounded text-right font-mono"
                              value={item.totalAreaSqFt}
                              onChange={(e) =>
                                handleUpdateItemField(idx, 'totalAreaSqFt', parseFloat(e.target.value) || 0)
                              }
                            />
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-medium text-slate-700">
                          {!isEditing ? (
                            `₹${item.ratePerSqFt}`
                          ) : (
                            <input
                              type="number"
                              className="h-6 w-16 border border-slate-300 rounded text-right font-mono"
                              value={item.ratePerSqFt}
                              onChange={(e) =>
                                handleUpdateItemField(idx, 'ratePerSqFt', parseFloat(e.target.value) || 0)
                              }
                            />
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                          {formatINR(item.itemTotal)}
                        </td>
                        {isEditing && (
                          <td className="py-3 px-3 text-center">
                            <button
                              onClick={() => setItemIndexToDelete(idx)}
                              className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                              type="button"
                              title="Delete Item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Additional Charges & Transportation Section in Edit Mode */}
            {isEditing && (
              <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <div className="flex items-center gap-1.5 font-bold text-xs text-slate-800 uppercase tracking-wide">
                    <Truck className="w-4 h-4 text-amber-600" />
                    <span>Additional Charges &amp; Transportation ({editExtraCharges.length})</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(() => {
                      const hasFreight = editExtraCharges.some(
                        (c) => c.label.trim().toLowerCase() === 'transportation / freight'
                      );
                      const hasLoading = editExtraCharges.some(
                        (c) => c.label.trim().toLowerCase() === 'loading & unloading'
                      );
                      const hasCrane = editExtraCharges.some(
                        (c) => c.label.trim().toLowerCase() === 'crane / hoisting lifting'
                      );
                      return (
                        <>
                          <button
                            type="button"
                            disabled={hasFreight}
                            onClick={() => handleAddExtraCharge('Transportation / Freight', 1500)}
                            className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors ${
                              hasFreight
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default'
                                : 'bg-white hover:bg-amber-50 text-amber-800 border-amber-300'
                            }`}
                          >
                            {hasFreight ? '✓ Freight Added' : '+ Freight (₹1,500)'}
                          </button>
                          <button
                            type="button"
                            disabled={hasLoading}
                            onClick={() => handleAddExtraCharge('Loading & Unloading', 800)}
                            className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors ${
                              hasLoading
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default'
                                : 'bg-white hover:bg-amber-50 text-amber-800 border-amber-300'
                            }`}
                          >
                            {hasLoading ? '✓ Loading Added' : '+ Loading (₹800)'}
                          </button>
                          <button
                            type="button"
                            disabled={hasCrane}
                            onClick={() => handleAddExtraCharge('Crane / Hoisting Lifting', 2500)}
                            className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors ${
                              hasCrane
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default'
                                : 'bg-white hover:bg-amber-50 text-amber-800 border-amber-300'
                            }`}
                          >
                            {hasCrane ? '✓ Crane Added' : '+ Crane (₹2,500)'}
                          </button>
                        </>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => setShowAddChargeForm(!showAddChargeForm)}
                      className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shadow-xs transition-colors"
                    >
                      {showAddChargeForm ? 'Cancel' : '+ Custom Fee'}
                    </button>
                  </div>
                </div>

                {showAddChargeForm && (
                  <div className="p-3 bg-white rounded-lg border border-blue-200 flex flex-wrap items-center gap-2 animate-in fade-in">
                    <input
                      type="text"
                      placeholder="Charge description (e.g. Scaffolding, Wall Chipping)..."
                      className="flex-1 min-w-[200px] h-8 px-2.5 rounded border border-slate-300 text-xs"
                      value={customChargeLabel}
                      onChange={(e) => setCustomChargeLabel(e.target.value)}
                    />
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-slate-500 font-bold">₹</span>
                      <input
                        type="number"
                        placeholder="Amount"
                        className="w-24 h-8 px-2 rounded border border-slate-300 text-xs font-mono font-bold"
                        value={customChargeAmount || ''}
                        onChange={(e) => setCustomChargeAmount(parseFloat(e.target.value) || 0)}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddExtraCharge(customChargeLabel, customChargeAmount)}
                      className="h-8 px-3 rounded bg-blue-600 text-white font-bold text-xs hover:bg-blue-700"
                    >
                      Add Charge
                    </button>
                  </div>
                )}

                {editExtraCharges.length > 0 ? (
                  <div className="space-y-1.5 divide-y divide-slate-200/60">
                    {editExtraCharges.map((charge) => (
                      <div key={charge.id} className="pt-1.5 flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 flex items-center gap-1.5">
                          <Truck className="w-3.5 h-3.5 text-slate-400" />
                          <span>{charge.label}</span>
                        </span>
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1 bg-white border border-slate-300 rounded px-1.5 h-6">
                            <span className="font-mono text-[10px] text-slate-400">₹</span>
                            <input
                              type="number"
                              min="0"
                              className="w-20 font-mono text-xs font-bold text-slate-900 bg-transparent focus:outline-none text-right"
                              value={charge.amount || ''}
                              onChange={(e) => handleUpdateExtraChargeAmount(charge.id, parseFloat(e.target.value) || 0)}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveExtraCharge(charge.id)}
                            className="text-slate-400 hover:text-red-600 p-1 transition-colors"
                            title="Remove charge"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 italic">
                    No transportation, freight, or extra charges added. Click preset buttons above if needed.
                  </p>
                )}
              </div>
            )}

            {/* Notes / Special Terms in Edit Mode */}
            {isEditing && (
              <div className="bg-slate-50 rounded-xl border border-slate-200 p-3.5 space-y-1.5">
                <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wide flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-blue-600" />
                  <span>Invoice Notes &amp; Special Terms</span>
                </label>
                <textarea
                  rows={2}
                  placeholder="Notes, instructions or warranty terms printed on this invoice..."
                  className="w-full p-2.5 rounded-lg border border-slate-300 text-xs bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-600 font-medium"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                />
                <span className="text-[10px] text-slate-400 block">
                  These terms will appear under the Terms section and print directly on the GST invoice.
                </span>
              </div>
            )}

            {/* Notes / Special Terms in View Mode */}
            {!isEditing && (invoice.notes || '').trim() && (
              <div className="bg-blue-50/40 rounded-xl border border-blue-200/70 p-3.5 space-y-1">
                <span className="text-[11px] font-bold text-blue-900 uppercase tracking-wide flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-blue-600" />
                  <span>Invoice Notes &amp; Special Terms</span>
                </span>
                <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed font-medium">
                  {invoice.notes}
                </p>
              </div>
            )}

            {/* Financial & GST Summary Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
              {showBankDetails ? (
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between gap-3">
                  <div>
                    <span className="font-bold text-[11px] text-slate-400 uppercase tracking-wide block mb-1">
                      Bank Details for Electronic Settlement
                    </span>
                    <div className="space-y-0.5 text-xs text-slate-700">
                      <div>Bank Name: <strong>{businessProfile.bankName}</strong></div>
                      <div>Account No: <strong className="font-mono">{businessProfile.accountNo}</strong></div>
                      <div>IFSC Code: <strong className="font-mono">{businessProfile.ifscCode}</strong></div>
                      <div>UPI ID: <strong className="font-mono text-emerald-800">{businessProfile.upiId}</strong></div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200">
                    <span className="text-[11px] text-slate-500 font-semibold">
                      {(isEditing ? editNotes : invoice.notes) ? 'Special Terms & Notes:' : 'Terms:'}
                    </span>
                    <p className="text-[10.5px] text-slate-700 mt-0.5 whitespace-pre-wrap">
                      {(isEditing ? editNotes : invoice.notes) || '10-Year UPVC Profile Warranty against discoloration. 1-Year hardware warranty.'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-slate-50/50 rounded-xl border border-dashed border-slate-200 flex items-center justify-center text-xs text-slate-400">
                  Bank Settlement Details Omitted in Print Preview
                </div>
              )}

              {/* Totals Table */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between gap-2">
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between items-center text-slate-600">
                    <span>Material &amp; Fabrication:</span>
                    <span className="font-mono font-semibold text-slate-900">{formatINR(currentItemsSubtotal)}</span>
                  </div>

                  {currentExtraCharges.length > 0 && (
                    <div className="space-y-1 py-1 border-t border-dashed border-slate-200">
                      {currentExtraCharges.map((c) => (
                        <div key={c.id} className="flex justify-between items-center text-slate-600">
                          <span className="text-[11px] text-amber-800">+ {c.label}:</span>
                          <span className="font-mono font-bold text-amber-900">₹{(Number(c.amount) || 0).toLocaleString('en-IN')}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {(modalTaxSnap.itemDiscountTotal > 0 || modalTaxSnap.billDiscountAmount > 0) && (
                    <div className="flex justify-between items-center text-rose-700">
                      <span>Discounts Applied (Pre-GST):</span>
                      <span className="font-mono font-semibold">
                        -{formatINR(roundCurrency(modalTaxSnap.itemDiscountTotal + modalTaxSnap.billDiscountAmount))}
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between items-center text-slate-600 pt-0.5 border-t border-slate-200 font-medium">
                    <span>Net Taxable Value:</span>
                    <span className="font-mono font-semibold text-slate-900">{formatINR(modalTaxSnap.taxableSubtotal)}</span>
                  </div>

                  {modalTaxSnap.documentType === 'tax_invoice' ? (
                    isIntraState ? (
                      <>
                        <div className="flex justify-between items-center text-slate-600">
                          <span>CGST (Total):</span>
                          <span className="font-mono font-semibold text-slate-900">{formatINR(modalTaxSnap.cgstTotal)}</span>
                        </div>
                        <div className="flex justify-between items-center text-slate-600">
                          <span>SGST (Total):</span>
                          <span className="font-mono font-semibold text-slate-900">{formatINR(modalTaxSnap.sgstTotal)}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between items-center text-slate-600">
                        <span>IGST (Integrated):</span>
                        <span className="font-mono font-semibold text-slate-900">{formatINR(modalTaxSnap.igstTotal)}</span>
                      </div>
                    )
                  ) : (
                    <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 px-2 py-1 rounded border border-amber-200">
                      {modalTaxSnap.documentType === 'bill_of_supply'
                        ? 'Bill of Supply — No GST charged separately'
                        : 'Commercial Bill (Non-GST)'}
                    </div>
                  )}

                  {(isEditing || currentRoundOff !== 0) && (
                    <div className="flex justify-between items-center text-slate-600 pt-1 border-t border-dashed border-slate-200">
                      {isEditing ? (
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={editAutoRoundOff}
                            onChange={(e) => setEditAutoRoundOff(e.target.checked)}
                            className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                          />
                          <span>Round Off (Nearest ₹1):</span>
                        </label>
                      ) : (
                        <span>Round Off:</span>
                      )}
                      <span className="font-mono font-semibold text-slate-800">
                        {isEditing && !editAutoRoundOff ? 'Off' : formatRoundOff(currentRoundOff)}
                      </span>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-sm font-bold text-slate-900">
                    <span>Total Invoice Amount:</span>
                    <span className="font-mono text-base text-blue-800">{formatINR(currentGrandTotal)}</span>
                  </div>

                  <div className="flex justify-between items-center text-emerald-800 font-semibold pt-1">
                    <span>Advance / Payments Received:</span>
                    <span className="font-mono font-bold text-emerald-700">-{formatINR(currentReceived)}</span>
                  </div>
                </div>

                <div className="pt-3 border-t-2 border-slate-200 flex justify-between items-center">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                    Net Balance Due:
                  </span>
                  <span className="font-mono text-xl font-bold text-amber-800">
                    {formatINR(currentBalanceDue)}
                  </span>
                </div>
              </div>
            </div>

            {/* Amount in Words & Statutory GST Declaration */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                <span className="font-bold text-[10.5px] text-slate-500 uppercase tracking-wide block mb-1">
                  Amount Chargeable (in ₹ / Words)
                </span>
                <span className="font-semibold text-slate-900">
                  {numberToIndianCurrencyWords(currentGrandTotal)}
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                <span className="font-bold text-[10.5px] text-slate-500 uppercase tracking-wide block mb-1">
                  Declaration
                </span>
                <span className="text-slate-700 leading-relaxed">{declaration}</span>
              </div>
            </div>

            {/* Payments & Milestones Log */}
            <div className="pt-4 border-t border-slate-200">
              <div className="flex items-center justify-between pb-2 mb-2">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-blue-700" />
                  <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wide">
                    Recorded Payment History ({invoice.payments.length})
                  </h4>
                </div>

                {roundCurrency(invoice.balanceDue) > 0 && !isRecordingPayment && (
                  <button
                    onClick={() => {
                      setPayAmount(roundCurrency(invoice.balanceDue));
                      setIsRecordingPayment(true);
                    }}
                    className="h-7 px-2.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center gap-1 transition-colors cursor-pointer"
                    type="button"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Record Payment</span>
                  </button>
                )}
              </div>

              {showPaymentHistory ? (
                invoice.payments.length > 0 ? (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-slate-600 font-semibold uppercase text-[10.5px]">
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">Mode</th>
                          <th className="py-2 px-3">Reference / UTR #</th>
                          <th className="py-2 px-3">Remarks / Milestone</th>
                          <th className="py-2 px-3 text-right">Amount Paid (₹)</th>
                          <th className="py-2 px-3 w-10 text-center">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {invoice.payments.map((p) => (
                          <tr key={p.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 font-mono text-slate-700">{p.date}</td>
                            <td className="py-2.5 px-3">
                              <span className="font-mono text-[10.5px] bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded font-bold">
                                {p.mode}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-700">{p.refNo}</td>
                            <td className="py-2.5 px-3 text-slate-600">{p.notes || 'Payment against invoice'}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                              {formatINR(p.amount)}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const voucherHtml = generateReceiptVoucherHtml(
                                      {
                                        id: p.receiptBatchId || p.id,
                                        receiptNumber: p.receiptNumber || `RCT-${invoice.invoiceNumber}-${p.id.slice(-4)}`,
                                        date: p.date,
                                        customerId: invoice.customer.id,
                                        customerName: invoice.customer.companyName || invoice.customer.name,
                                        customerGstin: invoice.customer.gstin,
                                        totalAmount: p.amount,
                                        mode: p.mode,
                                        refNo: p.refNo,
                                        isServiceAdvance: p.isServiceAdvance,
                                        serviceGstRate: p.serviceGstRate,
                                        allocations: [
                                          {
                                            invoiceId: invoice.id,
                                            invoiceNumber: invoice.invoiceNumber,
                                            amount: p.amount,
                                          },
                                        ],
                                        unappliedAmount: 0,
                                        notes: p.notes,
                                      },
                                      businessProfile
                                    );
                                    printDocument(
                                      voucherHtml,
                                      buildDocumentFilename(
                                        invoice.customer.companyName || invoice.customer.name,
                                        p.receiptNumber || `Receipt_${invoice.invoiceNumber}`
                                      )
                                    );
                                  }}
                                  className="text-slate-400 hover:text-blue-700 p-1 transition-colors cursor-pointer"
                                  title="Print Payment Receipt Voucher PDF"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => onDeletePayment(invoice.id, p.id)}
                                  className="text-slate-400 hover:text-red-600 p-1 transition-colors cursor-pointer"
                                  title="Delete payment entry"
                                  type="button"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-3 text-center text-slate-400 bg-slate-50 rounded-lg border border-dashed border-slate-200 text-xs">
                    No payment transactions recorded yet. Click "+ Record Payment" to log client advances.
                  </div>
                )
              ) : (
                <div className="p-2.5 text-center text-slate-400 bg-slate-50/50 rounded-lg border border-dashed border-slate-200 text-xs">
                  Payment History Ledger Omitted in Print Preview
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {showEwayModal && (
        <GenerateEWayBillModal
          isOpen={showEwayModal}
          orgId={orgId}
          invoice={invoice}
          businessProfile={businessProfile}
          invoiceSettings={invoiceSettings}
          onClose={() => setShowEwayModal(false)}
          onSaveInvoice={(updated) => {
            onUpdateInvoice(updated);
          }}
        />
      )}

      <ConfirmDialog
        isOpen={itemIndexToDelete !== null}
        onClose={() => setItemIndexToDelete(null)}
        onConfirm={() => {
          if (itemIndexToDelete !== null) {
            handleRemoveItem(itemIndexToDelete);
            setItemIndexToDelete(null);
          }
        }}
        title="Delete Invoice Item?"
        message={
          itemIndexToDelete !== null && editItems[itemIndexToDelete]
            ? `Remove "${editItems[itemIndexToDelete].name}" (${editItems[itemIndexToDelete].quantity} Qty, ${formatINR(editItems[itemIndexToDelete].itemTotal)}) from this invoice?`
            : ''
        }
        confirmLabel="Delete Item"
        tone="danger"
      />
    </div>
  );
};
