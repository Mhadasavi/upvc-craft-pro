import React, { useState, useEffect, useRef } from 'react';
import {
  BusinessProfile,
  Customer,
  CustomerType,
  DiscountType,
  EInvoiceStatus,
  EWayBillSubSupplyType,
  EWayBillTransportMode,
  EWayBillVehicleType,
  ExtraCharge,
  Invoice,
  InvoiceSettings,
  MeasurementUnit,
  PaymentMode,
  PaymentRecord,
  ProductCategory,
  ProductTypologyId,
  Quotation,
  QuotationItem,
  RateSheetItem,
  SupplyNature,
  TaxCategory,
  TaxPricingMode,
  WorkspaceMode,
} from '../../types';
import { INITIAL_RATE_SHEET } from '../../data/initialData';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { ProductCatalogModal } from '../modals/ProductCatalogModal';
import { sanitizePhoneInput, validateIndianMobile } from '../../utils/phoneValidation';
import { findDuplicateCustomer } from '../../utils/customerDedup';
import { focusInvalidField } from '../../utils/formFocus';
import { DuplicateCustomerAlert } from '../common/DuplicateCustomerAlert';
import { ErrorAlert } from '../common/ErrorAlert';
import { useLanguage } from '../../context/LanguageContext';
import { useRegisterBackDismiss } from '../../utils/backNavigation';
import {
  downloadNicEwayBillJson,
  generateEwayBillViaGsp,
} from '../../utils/ewayBillService';
import {
  downloadNicEInvoiceJson,
  validateEInvoiceReadiness,
} from '../../utils/eInvoiceService';
import {
  buildDocumentFilename,
  generateInvoicePrintHtml,
  printDocument,
} from '../../utils/printDocument';
import {
  formatINR,
  formatRoundOff,
  getNextInvoiceNumber,
  dateStringToIso,
  isoToDisplayDate,
  computeMultiRateInvoiceSummary,
  explainSupplyTaxTreatment,
  isInvoiceEditLocked,
  resolveEInvoiceConfig,
  evaluateInvoiceEInvoiceApplicability,
  roundCurrency,
  calculateAreaSqFt,
  formatInchesAndSoot,
  SOOT_PER_INCH,
  toInches,
  numberToIndianCurrencyWords,
  validateRule46InvoiceNumber,
} from '../../utils/calculations';
import {
  lookupGstDetails,
  parseGstinStructure,
  resolvePlaceOfSupply,
  isValidEWayBillNumber,
  PLACE_OF_SUPPLY_OPTIONS,
  COMMON_HSN_CODES,
  saveCustomGstDetails,
  KNOWN_GST_DATABASE,
} from '../../utils/gstLookup';
import {
  Receipt,
  Building,
  CheckCircle2,
  Search,
  Plus,
  Trash2,
  Printer,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  CreditCard,
  FileCheck,
  Truck,
  FileText,
  Calendar,
  Clock,
  Lock,
  Send,
  MapPin,
  Phone,
  Package,
  Download,
  Loader2,
  AlertCircle,
  ChevronDown,
} from 'lucide-react';

function formatInvoiceDimensionText(
  width: number,
  height: number,
  unit: MeasurementUnit,
  widthSoot = 0,
  heightSoot = 0
): string {
  switch (unit) {
    case 'in':
      return `${width}" × ${height}"`;
    case 'in-soot':
      return `${formatInchesAndSoot(toInches(width, 'in-soot', widthSoot))} × ${formatInchesAndSoot(toInches(height, 'in-soot', heightSoot))}`;
    case 'soot':
      return `${width} Soot × ${height} Soot`;
    case 'mm':
      return `${width} × ${height} mm`;
    case 'cm':
      return `${width} × ${height} cm`;
    case 'ft':
      return `${width} × ${height} ft`;
  }
}

interface CreateInvoiceViewProps {
  initialInvoice?: Invoice | null;
  customers: Customer[];
  quotations: Quotation[];
  invoices?: Invoice[];
  rateSheet?: RateSheetItem[];
  defaultUnit?: MeasurementUnit;
  businessProfile: BusinessProfile;
  invoiceSettings?: InvoiceSettings;
  onCreateInvoice: (invoice: Invoice) => void;
  onUpdateInvoice?: (invoice: Invoice) => void;
  onNavigateToInvoices: () => void;
  workspaceMode?: WorkspaceMode;
}

export const CreateInvoiceView: React.FC<CreateInvoiceViewProps> = ({
  initialInvoice,
  customers,
  quotations,
  invoices = [],
  rateSheet = INITIAL_RATE_SHEET,
  defaultUnit = 'in',
  businessProfile,
  invoiceSettings,
  onCreateInvoice,
  onUpdateInvoice,
  onNavigateToInvoices,
  workspaceMode = 'pro',
}) => {
  const { t } = useLanguage();
  const isEditMode = Boolean(initialInvoice);
  const gstRate = invoiceSettings?.defaultGstRate ?? 18;
  const hsnCode = (invoiceSettings?.hsnCode || '39252000').trim();
  const defaultDueDays = invoiceSettings?.defaultDueDays ?? 14;
  const taxpayerScheme = businessProfile.taxpayerScheme || invoiceSettings?.taxpayerScheme || 'regular';
  const eInvoiceConfig = resolveEInvoiceConfig(businessProfile, invoiceSettings);
  const eInvoiceEnabled = eInvoiceConfig.mode !== 'disabled';
  const profileDefaultState = (
    businessProfile.state ||
    (businessProfile.gstin ? parseGstinStructure(businessProfile.gstin)?.stateName : '') ||
    ''
  ).trim();

  // Step Wizard Navigation (Step 1: Buyer & Dispatch, Step 2: Items & Freight, Step 3: Tax & Finalize)
  const initialWizardStep: 1 | 2 | 3 = initialInvoice ? 2 : 1;
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(() => initialWizardStep);
  const prevStepRef = useRef<1 | 2 | 3>(initialWizardStep);
  const isPoppingStepRef = useRef(false);
  const [stepHistory, setStepHistory] = useState<Array<1 | 2 | 3>>([]);
  const topInvoiceDateRef = useRef<HTMLInputElement>(null);
  const topDueDateRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }
    if (isPoppingStepRef.current) {
      isPoppingStepRef.current = false;
      prevStepRef.current = currentStep;
      return;
    }
    if (prevStepRef.current !== currentStep) {
      const prev = prevStepRef.current;
      setStepHistory((h) => [...h.filter((s) => s !== currentStep), prev]);
      prevStepRef.current = currentStep;
    }
  }, [currentStep]);

  useRegisterBackDismiss(
    stepHistory.length > 0,
    () => {
      const prev = stepHistory[stepHistory.length - 1];
      if (!prev) return;
      isPoppingStepRef.current = true;
      setStepHistory((h) => h.slice(0, -1));
      setCurrentStep(prev);
    },
    { blocksDrawerSwipe: false }
  );

  // Invoice Header
  const [invoiceNumber, setInvoiceNumber] = useState<string>(
    () => initialInvoice?.invoiceNumber || getNextInvoiceNumber(invoices, invoiceSettings)
  );
  useEffect(() => {
    if (isEditMode) return;
    setInvoiceNumber(getNextInvoiceNumber(invoices, invoiceSettings));
  }, [invoices, invoiceSettings, isEditMode]);
  const [invoiceDate, setInvoiceDate] = useState<string>(
    () =>
      initialInvoice?.date ||
      new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  );
  const [dueDate, setDueDate] = useState<string>(() => {
    if (initialInvoice?.dueDate) return initialInvoice.dueDate;
    const d = new Date(Date.now() + defaultDueDays * 86400000);
    return d.toISOString().split('T')[0];
  });
  const [vehicleNumber, setVehicleNumber] = useState<string>(initialInvoice?.vehicleNumber || '');
  const [eWayBillNumber, setEWayBillNumber] = useState<string>(initialInvoice?.eWayBillNumber || '');
  const [eWayBillDate, setEWayBillDate] = useState<string>(initialInvoice?.eWayBillDate || '');
  const [eWayBillValidUpto, setEWayBillValidUpto] = useState<string>(initialInvoice?.eWayBillValidUpto || '');
  const [eWayBillDistanceKm, setEWayBillDistanceKm] = useState<number>(
    initialInvoice?.eWayBillDistanceKm || invoiceSettings?.ewayGsp?.defaultDistanceKm || 25
  );
  const [transportMode, setTransportMode] = useState<EWayBillTransportMode>(
    initialInvoice?.transportMode || 'Road'
  );
  const [vehicleType, setVehicleType] = useState<EWayBillVehicleType>(
    initialInvoice?.vehicleType || 'Regular'
  );
  const [transporterId, setTransporterId] = useState<string>(initialInvoice?.transporterId || '');
  const [transporterName, setTransporterName] = useState<string>(initialInvoice?.transporterName || '');
  const [transDocNo, setTransDocNo] = useState<string>(initialInvoice?.transDocNo || '');
  const [transDocDate, setTransDocDate] = useState<string>(initialInvoice?.transDocDate || '');
  const [deliveryDate, setDeliveryDate] = useState<string>(initialInvoice?.deliveryDate || '');
  const [shipToGstin, setShipToGstin] = useState<string>(
    initialInvoice?.shipToGstin || initialInvoice?.customer.shippingGstin || ''
  );
  const [eWayBillSubSupplyType, setEWayBillSubSupplyType] = useState<EWayBillSubSupplyType>(
    initialInvoice?.eWayBillSubSupplyType || 'supply'
  );
  const [irnInput, setIrnInput] = useState<string>(initialInvoice?.irn || '');
  const [ackNoInput, setAckNoInput] = useState<string>(initialInvoice?.ackNo || '');
  const [ackDateInput, setAckDateInput] = useState<string>(initialInvoice?.ackDate || '');
  const [signedQrInput, setSignedQrInput] = useState<string>(initialInvoice?.signedQrData || '');
  const [eInvFeedback, setEInvFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [billDiscountType, setBillDiscountType] = useState<DiscountType>(
    initialInvoice?.discountType || 'percent'
  );
  const [billDiscountValue, setBillDiscountValue] = useState<number>(
    initialInvoice?.discountValue ?? 0
  );
  const [showTransporterDetails, setShowTransporterDetails] = useState<boolean>(
    Boolean(initialInvoice?.transporterId || initialInvoice?.transporterName || initialInvoice?.transDocNo)
  );
  const [isGeneratingEwb, setIsGeneratingEwb] = useState<boolean>(false);
  const [ewbApiFeedback, setEwbApiFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [placeOfSupply, setPlaceOfSupply] = useState<string>(initialInvoice?.placeOfSupply || '');
  const [reverseCharge, setReverseCharge] = useState<boolean>(Boolean(initialInvoice?.reverseCharge));
  const [autoRoundOff, setAutoRoundOff] = useState<boolean>(() =>
    initialInvoice ? Boolean(initialInvoice.roundOff && initialInvoice.roundOff !== 0) : true
  );
  const [itemToDelete, setItemToDelete] = useState<(typeof invoiceItems)[number] | null>(null);

  // Customer & GST Auto-fill states
  const [gstinInput, setGstinInput] = useState(initialInvoice?.customer.gstin || '');
  const [customerTypeInput, setCustomerTypeInput] = useState<CustomerType>(
    initialInvoice?.customer.customerType ||
      (initialInvoice?.customer.gstin?.trim().length === 15 ? 'registered' : 'unregistered')
  );
  const [gstVerifiedMessage, setGstVerifiedMessage] = useState<string | null>(null);
  const [gstStructure, setGstStructure] = useState<{
    stateCode: string;
    stateName: string;
    pan: string;
    entityTypeDesc: string;
  } | null>(() => {
    const clean = (initialInvoice?.customer.gstin || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const parsed = clean.length >= 2 ? parseGstinStructure(clean) : null;
    return parsed
      ? {
          stateCode: parsed.stateCode,
          stateName: parsed.stateName,
          pan: parsed.pan,
          entityTypeDesc: parsed.entityTypeDesc,
        }
      : null;
  });

  const [customerName, setCustomerName] = useState(initialInvoice?.customer.name || '');
  const [companyName, setCompanyName] = useState(initialInvoice?.customer.companyName || '');
  const [customerMobile, setCustomerMobile] = useState(
    sanitizePhoneInput(initialInvoice?.customer.mobile || '')
  );
  const [customerAddress, setCustomerAddress] = useState(initialInvoice?.customer.address || '');
  const [customerCity, setCustomerCity] = useState(initialInvoice?.customer.city || '');
  const [customerState, setCustomerState] = useState(() => {
    if (!initialInvoice) return '';
    return (
      initialInvoice.customer.shippingState ||
      (initialInvoice.customer.gstin ? parseGstinStructure(initialInvoice.customer.gstin)?.stateName : '') ||
      profileDefaultState
    );
  });

  // Shipping details state
  const [sameAsBilling, setSameAsBilling] = useState<boolean>(() => {
    if (!initialInvoice) return true;
    return initialInvoice.customer.sameAsBilling !== undefined
      ? initialInvoice.customer.sameAsBilling
      : !initialInvoice.customer.shippingAddress ||
          initialInvoice.customer.shippingAddress === initialInvoice.customer.address;
  });
  const [shippingAddress, setShippingAddress] = useState<string>(
    initialInvoice?.customer.shippingAddress || initialInvoice?.customer.address || ''
  );
  const [shippingCity, setShippingCity] = useState<string>(
    initialInvoice?.customer.shippingCity || initialInvoice?.customer.city || ''
  );
  const [shippingState, setShippingState] = useState<string>(initialInvoice?.customer.shippingState || '');
  const [shippingPinCode, setShippingPinCode] = useState<string>(initialInvoice?.customer.shippingPinCode || '');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(initialInvoice?.customer.id || '');
  const [allowSharedMobileSave, setAllowSharedMobileSave] = useState(false);

  const duplicateCustomerMatch = React.useMemo(
    () =>
      !isEditMode && !selectedCustomerId
        ? findDuplicateCustomer(customers, {
            name: customerName,
            mobile: customerMobile,
            gstin: gstinInput,
          })
        : null,
    [isEditMode, selectedCustomerId, customers, customerName, customerMobile, gstinInput]
  );

  React.useEffect(() => {
    setAllowSharedMobileSave(false);
  }, [customerName, customerMobile, gstinInput, selectedCustomerId]);
  const [isSezWithoutTax, setIsSezWithoutTax] = useState<boolean>(Boolean(initialInvoice?.isSezWithoutTax));
  const [lutNumber, setLutNumber] = useState<string>(
    initialInvoice?.lutNumber || initialInvoice?.customer.sezLutNumber || ''
  );
  const [supplyNature, setSupplyNature] = useState<SupplyNature>(
    initialInvoice?.supplyNature || 'composite_installation'
  );
  const matchedCustomerForSites = customers.find((c) => c.id === selectedCustomerId) || initialInvoice?.customer;
  const savedDeliverySites = matchedCustomerForSites?.deliverySites || [];
  const editLockStatus = isEditMode
    ? isInvoiceEditLocked(initialInvoice, invoiceSettings, businessProfile)
    : { locked: false };

  // Source selection: From Quotation or Custom
  const [selectedQuoteId, setSelectedQuoteId] = useState<string>(() =>
    initialInvoice?.quoteNumber && initialInvoice.quoteNumber !== 'DIRECT-ORDER'
      ? initialInvoice.quoteNumber
      : ''
  );

  // Invoice Items
  const [invoiceItems, setInvoiceItems] = useState<
    {
      id: string;
      description: string;
      hsnCode: string;
      dimensions: string;
      quantity: number;
      areaSqFt: number;
      ratePerSqFt: number;
      amount: number;
      gstRate: number;
      taxCategory: TaxCategory;
      taxPricingMode: TaxPricingMode;
      discountType: DiscountType;
      discountValue: number;
      sourceItem?: QuotationItem;
    }[]
  >(() =>
    initialInvoice
      ? initialInvoice.items.map((i) => ({
          id: i.id,
          description: i.name,
          hsnCode: i.hsnCode || hsnCode,
          dimensions:
            i.unit === 'mm'
              ? `${i.rawWidth}×${i.rawHeight} mm`
              : i.unit === 'ft'
              ? `${i.rawWidth}×${i.rawHeight} ft`
              : `${i.widthInInches}" × ${i.heightInInches}"`,
          quantity: i.quantity,
          areaSqFt: i.totalAreaSqFt,
          ratePerSqFt: i.ratePerSqFt,
          amount: i.itemTotal,
          gstRate: i.gstRate !== undefined ? i.gstRate : gstRate,
          taxCategory: i.taxCategory || (taxpayerScheme === 'composition' ? 'exempt' : taxpayerScheme === 'unregistered' ? 'non_gst' : 'taxable'),
          taxPricingMode: i.taxPricingMode || 'exclusive',
          discountType: i.discountType || 'percent',
          discountValue: i.discountValue ?? 0,
          sourceItem: i,
        }))
      : []
  );

  // Extra charges state (Transportation, Crane, Loading/Unloading, Custom)
  const [extraCharges, setExtraCharges] = useState<ExtraCharge[]>(() =>
    initialInvoice?.extraCharges ? [...initialInvoice.extraCharges] : []
  );
  const [customChargeLabel, setCustomChargeLabel] = useState('');
  const [customChargeAmount, setCustomChargeAmount] = useState<number>(0);
  const [showAddChargeForm, setShowAddChargeForm] = useState(false);

  // Notes / Special Terms state
  const [invoiceNotes, setInvoiceNotes] = useState<string>(initialInvoice?.notes || '');

  // Validation Error State
  const [formError, setFormError] = useState<string | null>(null);
  const [formErrorLocation, setFormErrorLocation] = useState<
    'stepper' | 'step1-cta' | 'step2-footer' | 'step3-actions'
  >('stepper');
  const [step1Attempted, setStep1Attempted] = useState(false);

  const buyerNameInputRef = useRef<HTMLInputElement>(null);
  const buyerMobileInputRef = useRef<HTMLInputElement>(null);
  const advanceInputRef = useRef<HTMLInputElement>(null);
  const vehicleNoInputRef = useRef<HTMLInputElement>(null);
  const ewayNoInputRef = useRef<HTMLInputElement>(null);
  const irnInputRef = useRef<HTMLInputElement>(null);

  const reportFormError = (
    message: string,
    location: 'stepper' | 'step1-cta' | 'step2-footer' | 'step3-actions' = 'stepper'
  ) => {
    setFormError(message);
    setFormErrorLocation(location);
  };

  const clearFormError = () => {
    setFormError(null);
  };

  const handleAttemptStep2 = (location: 'stepper' | 'step1-cta') => {
    setStep1Attempted(true);
    if (!customerName.trim()) {
      reportFormError('Please enter the customer / buyer name.', location);
      focusInvalidField(buyerNameInputRef);
      return;
    }
    const mobileCheck = validateIndianMobile(customerMobile);
    if (!mobileCheck.valid) {
      reportFormError(
        mobileCheck.error || 'Please enter a valid 10-digit mobile number for the customer.',
        location
      );
      focusInvalidField(buyerMobileInputRef);
      return;
    }
    if (!isEditMode && !selectedCustomerId) {
      const dupMatch = findDuplicateCustomer(customers, {
        name: customerName,
        mobile: mobileCheck.digits,
        gstin: gstinInput,
      });
      if (dupMatch?.isExact) {
        reportFormError(
          `${dupMatch.message} Click "Use Existing Customer" in Step 1 instead of creating a duplicate.`,
          location
        );
        return;
      }
      if (dupMatch && !dupMatch.isExact && !allowSharedMobileSave) {
        reportFormError(
          'This mobile number already belongs to another customer. Use the existing customer or click "Save Separate Record Anyway" in Step 1.',
          location
        );
        return;
      }
    }
    clearFormError();
    setStep1Attempted(false);
    setCurrentStep(2);
  };

  const handleAddExtraCharge = (label: string, amount: number) => {
    const cleanLabel = label.trim();
    if (!cleanLabel || amount <= 0) return;
    if (extraCharges.some((c) => c.label.trim().toLowerCase() === cleanLabel.toLowerCase())) {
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
    setExtraCharges((prev) => [...prev, newCharge]);
    setCustomChargeLabel('');
    setCustomChargeAmount(0);
    setShowAddChargeForm(false);
  };

  const handleUpdateExtraChargeAmount = (id: string, amount: number) => {
    setExtraCharges((prev) =>
      prev.map((c) => (c.id === id ? { ...c, amount: Math.max(0, Math.round(amount || 0)) } : c))
    );
  };

  const handleUpdateExtraChargeGst = (id: string, value: string) => {
    setExtraCharges((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        if (value === 'exempt' || value === 'nil' || value === 'non_gst') {
          return { ...c, taxCategory: value, gstRate: 0 };
        }
        return { ...c, taxCategory: 'taxable', gstRate: Number(value) || 0 };
      })
    );
  };

  const handleRemoveExtraCharge = (id: string) => {
    setExtraCharges((prev) => prev.filter((c) => c.id !== id));
  };

  // Payment states
  const [advanceAmount, setAdvanceAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [transactionRef, setTransactionRef] = useState('');

  // New Custom item temporary inputs
  const [selectedProductId, setSelectedProductId] = useState('');
  const [isProductPickerOpen, setIsProductPickerOpen] = useState(false);
  const [newItemDesc, setNewItemDesc] = useState('');
  const [newItemHsn, setNewItemHsn] = useState(hsnCode);
  const [newItemUnit, setNewItemUnit] = useState<MeasurementUnit>(defaultUnit || 'in');
  const [newItemPricingMode, setNewItemPricingMode] = useState<import('../../types').PricingMode>('custom_sqft');
  const [newItemGstRate, setNewItemGstRate] = useState<number>(gstRate);
  const [newItemTaxCategory, setNewItemTaxCategory] = useState<TaxCategory>(
    taxpayerScheme === 'composition' ? 'exempt' : taxpayerScheme === 'unregistered' ? 'non_gst' : 'taxable'
  );
  const [newItemUqc, setNewItemUqc] = useState<string>('SQF');
  const [newItemWidth, setNewItemWidth] = useState('');
  const [newItemHeight, setNewItemHeight] = useState('');
  const [newItemWidthSoot, setNewItemWidthSoot] = useState('0');
  const [newItemHeightSoot, setNewItemHeightSoot] = useState('0');
  const [newItemQty, setNewItemQty] = useState('');
  const [newItemArea, setNewItemArea] = useState('');
  const [newItemRate, setNewItemRate] = useState('');
  const [isManualAreaOverride, setIsManualAreaOverride] = useState(false);

  const recalcNewItemArea = (
    wStr: string,
    hStr: string,
    u: MeasurementUnit,
    qStr: string,
    wSootStr = newItemWidthSoot,
    hSootStr = newItemHeightSoot
  ) => {
    const w = parseFloat(wStr) || 0;
    const h = parseFloat(hStr) || 0;
    const ws = parseFloat(wSootStr) || 0;
    const hs = parseFloat(hSootStr) || 0;
    const wIn = toInches(w, u, ws);
    const hIn = toInches(h, u, hs);
    if (wIn > 0 && hIn > 0) {
      const qty = Math.max(1, parseInt(qStr, 10) || 1);
      const area = roundCurrency(calculateAreaSqFt(wIn, hIn) * qty);
      setNewItemArea(String(area));
      setIsManualAreaOverride(false);
    }
  };

  const handleSelectCatalogProduct = (typologyOrCustom: string) => {
    setSelectedProductId(typologyOrCustom);
    if (!typologyOrCustom) {
      setNewItemDesc('');
      setNewItemRate('');
      setNewItemHsn(hsnCode);
      setNewItemPricingMode('custom_sqft');
      setNewItemGstRate(gstRate);
      setNewItemTaxCategory(taxpayerScheme === 'composition' ? 'exempt' : taxpayerScheme === 'unregistered' ? 'non_gst' : 'taxable');
      setNewItemUqc('SQF');
      return;
    }
    if (typologyOrCustom === '__custom__') {
      setNewItemDesc('');
      return;
    }
    const found = rateSheet.find((r) => r.typologyId === typologyOrCustom);
    if (found) {
      setNewItemDesc(found.name);
      setNewItemRate(String(found.baseRatePerSqFt));
      if (found.defaultHsnSac) setNewItemHsn(found.defaultHsnSac);
      const effTaxCat =
        taxpayerScheme === 'composition'
          ? 'exempt'
          : taxpayerScheme === 'unregistered'
          ? 'non_gst'
          : found.defaultTaxCategory || 'taxable';
      setNewItemTaxCategory(effTaxCat);
      setNewItemGstRate(effTaxCat === 'taxable' ? (found.defaultGstRate ?? gstRate) : 0);
      setNewItemPricingMode(found.defaultPricingMode || 'custom_sqft');
      setNewItemUqc(found.uqc || 'SQF');
    }
  };

  // Auto-Fill when GSTIN changes (set preserveExistingDetails=true when loading an existing customer/quote)
  const handleGstChange = (enteredGstin: string, preserveExistingDetails = false) => {
    const clean = enteredGstin.toUpperCase().replace(/[^A-Z0-9]/g, '');
    setGstinInput(clean);
    setPlaceOfSupply('');

    const struct = clean.length >= 2 ? parseGstinStructure(clean) : null;
    if (struct) {
      setGstStructure({
        stateCode: struct.stateCode,
        stateName: struct.stateName,
        pan: struct.pan,
        entityTypeDesc: struct.entityTypeDesc,
      });
      if (!preserveExistingDetails) {
        setCustomerState(struct.stateName);
        if (sameAsBilling) setShippingState(struct.stateName);
      }
    } else {
      setGstStructure(null);
    }

    if (preserveExistingDetails) {
      if (struct && clean.length === 15) {
        setGstVerifiedMessage(`✓ GSTIN Verified (${struct.stateName} - ${struct.stateCode}) • Saved client details preserved`);
      } else {
        setGstVerifiedMessage(null);
      }
      return;
    }

    const details = lookupGstDetails(clean);
    const isRealDatabaseMatch = Boolean(details && (details.isCustomSaved || KNOWN_GST_DATABASE[clean]));
    if (details && isRealDatabaseMatch) {
      setCompanyName(details.companyName);
      setCustomerName(details.name);
      setCustomerAddress(details.address);
      setCustomerCity(details.city);
      setCustomerState(details.state);
      setCustomerMobile(sanitizePhoneInput(details.mobile));
      if (sameAsBilling) {
        setShippingAddress(details.address);
        setShippingCity(details.city);
        setShippingState(details.state);
      }
      setGstVerifiedMessage(`✓ Loaded Saved/Known GST Record: ${details.companyName} (${details.city}, ${details.state})`);
    } else if (clean.length === 15) {
      const struct = parseGstinStructure(clean);
      setGstVerifiedMessage(
        struct
          ? `✓ Valid 15-digit GST format (${struct.stateName} - ${struct.stateCode}, PAN ${struct.pan}). Enter registered buyer details below.`
          : '✓ Valid 15-digit GST format. Enter actual buyer company & site details below.'
      );
    } else {
      setGstVerifiedMessage(null);
    }
  };

  const applyExistingCustomer = (c: Customer) => {
    setSelectedCustomerId(c.id);
    setCustomerName(c.name);
    setCompanyName(c.companyName || '');
    setCustomerMobile(sanitizePhoneInput(c.mobile));
    setCustomerAddress(c.address);
    setCustomerCity(c.city || '');
    const defaultSite = c.deliverySites?.find((s) => s.isDefault) || c.deliverySites?.[0];
    if (defaultSite) {
      setSameAsBilling(false);
      setShippingAddress(defaultSite.address);
      setShippingCity(defaultSite.city);
      setShippingState(defaultSite.state || c.shippingState || c.state || '');
      setShippingPinCode(defaultSite.pinCode || c.shippingPinCode || '');
      if (defaultSite.gstin) setShipToGstin(defaultSite.gstin);
    } else {
      if (c.shippingAddress) setShippingAddress(c.shippingAddress);
      if (c.shippingCity) setShippingCity(c.shippingCity);
      setShippingState(c.shippingState || c.state || '');
      setShippingPinCode(c.shippingPinCode || '');
      setSameAsBilling(c.sameAsBilling !== false);
    }
    if (c.sezLutNumber) setLutNumber(c.sezLutNumber);
    setPlaceOfSupply('');
    if (c.customerType) {
      setCustomerTypeInput(c.customerType);
    } else if (c.gstin && c.gstin.trim().length === 15) {
      setCustomerTypeInput('registered');
    } else {
      setCustomerTypeInput('unregistered');
    }
    if (c.gstin) {
      handleGstChange(c.gstin, true);
      setCustomerState(c.shippingState || parseGstinStructure(c.gstin)?.stateName || '');
    } else {
      setGstinInput('');
      setGstStructure(null);
      setGstVerifiedMessage(null);
      setCustomerState(c.shippingState || '');
    }
    setAllowSharedMobileSave(false);
    setFormError(null);
  };

  // Import from existing Quotation
  const handleSelectQuotation = (qId: string) => {
    setSelectedQuoteId(qId);
    if (!qId) return;

    const quote = quotations.find((q) => q.id === qId || q.quoteNumber === qId);
    if (quote) {
      setSelectedCustomerId(quote.customer.id);
      setCustomerName(quote.customer.name);
      setCompanyName(quote.customer.companyName || '');
      setCustomerMobile(sanitizePhoneInput(quote.customer.mobile));
      setCustomerAddress(quote.customer.address);
      setCustomerCity(quote.customer.city);
      const isSame =
        quote.customer.sameAsBilling !== false &&
        (!quote.customer.shippingAddress || quote.customer.shippingAddress === quote.customer.address);
      const quoteState =
        quote.customer.shippingState ||
        (quote.customer.gstin ? parseGstinStructure(quote.customer.gstin)?.stateName : '') ||
        shopStateName ||
        '';
      setSameAsBilling(isSame);
      setShippingAddress(quote.customer.shippingAddress || quote.customer.address);
      setShippingCity(quote.customer.shippingCity || quote.customer.city);
      setShippingState(quoteState);
      setPlaceOfSupply('');
      if (quote.customer.gstin) {
        handleGstChange(quote.customer.gstin, true);
        setCustomerState(quoteState);
      } else {
        setGstinInput('');
        setGstStructure(null);
        setGstVerifiedMessage(null);
        setCustomerState(quoteState);
      }

      // Populate extra charges if any
      setExtraCharges(quote.extraCharges ? [...quote.extraCharges] : []);

      // Populate notes if available
      if (quote.notes) {
        setInvoiceNotes(quote.notes);
      }

      // Populate items
      setInvoiceItems(
        quote.items.map((i) => ({
          id: i.id,
          description: `${i.name} (${i.locationTag || 'General'}) • ${i.profileBrand} • ${i.glassPackage}`,
          hsnCode: i.hsnCode || hsnCode,
          dimensions: `${i.widthInInches}" × ${i.heightInInches}"`,
          quantity: i.quantity,
          areaSqFt: i.totalAreaSqFt,
          ratePerSqFt: i.ratePerSqFt,
          amount: i.itemTotal,
          gstRate: i.gstRate !== undefined ? i.gstRate : gstRate,
          taxCategory: i.taxCategory || (taxpayerScheme === 'composition' ? 'exempt' : taxpayerScheme === 'unregistered' ? 'non_gst' : 'taxable'),
          taxPricingMode: i.taxPricingMode || 'exclusive',
          discountType: i.discountType || 'percent',
          discountValue: i.discountValue ?? 0,
          sourceItem: i,
        }))
      );
    }
  };

  // Add custom line item
  const handleAddCustomItem = () => {
    if (!newItemDesc.trim()) return;
    const qty = Math.max(1, parseInt(newItemQty, 10) || 1);
    const wVal = parseFloat(newItemWidth) || 0;
    const hVal = parseFloat(newItemHeight) || 0;
    const wSootVal = newItemUnit === 'in-soot' ? Math.max(0, Math.min(SOOT_PER_INCH - 1, parseFloat(newItemWidthSoot) || 0)) : 0;
    const hSootVal = newItemUnit === 'in-soot' ? Math.max(0, Math.min(SOOT_PER_INCH - 1, parseFloat(newItemHeightSoot) || 0)) : 0;
    const wInParsed = toInches(wVal, newItemUnit, wSootVal);
    const hInParsed = toInches(hVal, newItemUnit, hSootVal);
    const wIn = wInParsed > 0 ? wInParsed : 48;
    const hIn = hInParsed > 0 ? hInParsed : 60;
    const computedArea =
      wInParsed > 0 && hInParsed > 0 ? roundCurrency(calculateAreaSqFt(wIn, hIn) * qty) : 0;
    const isFixedUnit = newItemPricingMode === 'fixed_unit';
    const area = isFixedUnit
      ? qty
      : isManualAreaOverride || computedArea <= 0
      ? Math.max(0, parseFloat(newItemArea) || computedArea || qty)
      : computedArea;
    const rate = Math.max(0, parseFloat(newItemRate) || 0);
    const itemAmount = isFixedUnit ? roundCurrency(qty * rate) : roundCurrency(area * rate);
    const dimsLabel = isFixedUnit
      ? `${qty} ${newItemUqc || 'NOS'}`
      : wInParsed > 0 && hInParsed > 0
      ? formatInvoiceDimensionText(wVal, hVal, newItemUnit, wSootVal, hSootVal)
      : 'Custom';
    const matchedCatalog =
      selectedProductId && selectedProductId !== '__custom__'
        ? rateSheet.find((r) => r.typologyId === selectedProductId)
        : undefined;
    const itemUnit: MeasurementUnit = newItemUnit;
    const rawW = wInParsed > 0 ? wVal : 48;
    const rawH = hInParsed > 0 ? hVal : 60;
    const effRate = newItemTaxCategory === 'taxable' ? newItemGstRate : 0;

    const builtSource: QuotationItem = {
      id: `custom-item-${Date.now()}`,
      itemNumber: invoiceItems.length + 1,
      name: newItemDesc.trim(),
      locationTag: 'Site Billing',
      typologyId: (matchedCatalog?.typologyId || 'custom-upvc-product') as ProductTypologyId,
      category: (matchedCatalog?.category || 'windows') as ProductCategory,
      unit: itemUnit,
      rawWidth: rawW,
      rawHeight: rawH,
      rawWidthSoot: newItemUnit === 'in-soot' ? wSootVal : undefined,
      rawHeightSoot: newItemUnit === 'in-soot' ? hSootVal : undefined,
      widthInInches: wIn,
      heightInInches: hIn,
      quantity: qty,
      areaPerUnitSqFt: qty > 0 ? area / qty : area,
      totalAreaSqFt: isFixedUnit ? 0 : area,
      glassPackage: isFixedUnit ? 'Standard Catalog / Service' : 'Standard Spec',
      profileBrand: 'Class A UPVC',
      colorFoil: 'white',
      accessories: {
        heavyDutyRollers: !isFixedUnit,
        crescentLock: !isFixedUnit,
        mosquitoMesh: false,
        siteFitting: !isFixedUnit,
        steelReinforcement: !isFixedUnit,
        georgianBars: false,
        exhaustFanCutout: false,
      },
      pricingMode: newItemPricingMode,
      fixedUnitPrice: isFixedUnit ? rate : undefined,
      ratePerSqFt: isFixedUnit ? 0 : rate,
      hardwareCostPerUnit: 0,
      fittingCostPerSqFt: 0,
      meshCostPerSqFt: 0,
      subtotal: itemAmount,
      gstAmount: Math.round(itemAmount * (effRate / 100) * 100) / 100,
      itemTotal: itemAmount,
      trackCount: 2,
      panelCount: 2,
      openingDirection: 'slide-left',
      profileSeries: '60mm Series',
      reinforcementThickness: '1.2mm GI',
      hsnCode: newItemHsn.trim() || hsnCode,
      gstRate: effRate,
      taxCategory: newItemTaxCategory,
      taxPricingMode: 'exclusive',
      discountType: 'percent',
      discountValue: 0,
      uqc: newItemUqc || matchedCatalog?.uqc || (isFixedUnit ? 'NOS' : 'SQF'),
    };

    setInvoiceItems((prev) => [
      ...prev,
      {
        id: builtSource.id,
        description: builtSource.name,
        hsnCode: builtSource.hsnCode || hsnCode,
        dimensions: dimsLabel,
        quantity: qty,
        areaSqFt: isFixedUnit ? qty : area,
        ratePerSqFt: rate,
        amount: itemAmount,
        gstRate: effRate,
        taxCategory: builtSource.taxCategory || 'taxable',
        taxPricingMode: 'exclusive',
        discountType: 'percent',
        discountValue: 0,
        sourceItem: builtSource,
      },
    ]);
    setSelectedProductId('');
    setNewItemDesc('');
    setNewItemHsn(hsnCode);
    setNewItemPricingMode('custom_sqft');
    setNewItemGstRate(gstRate);
    setNewItemTaxCategory(taxpayerScheme === 'composition' ? 'exempt' : taxpayerScheme === 'unregistered' ? 'non_gst' : 'taxable');
    setNewItemUqc('SQF');
    setNewItemWidth('');
    setNewItemHeight('');
    setNewItemWidthSoot('0');
    setNewItemHeightSoot('0');
    setNewItemQty('');
    setNewItemArea('');
    setNewItemRate('');
    setIsManualAreaOverride(false);
  };

  const handleUpdateItemField = (
    id: string,
    field:
      | 'description'
      | 'hsnCode'
      | 'dimensions'
      | 'quantity'
      | 'areaSqFt'
      | 'ratePerSqFt'
      | 'gstRate'
      | 'taxCategory'
      | 'taxPricingMode'
      | 'discountType'
      | 'discountValue',
    value: string | number
  ) => {
    setInvoiceItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next = { ...item };
        if (field === 'description') {
          next.description = String(value);
          if (next.sourceItem) {
            next.sourceItem = { ...next.sourceItem, name: next.description };
          }
        } else if (field === 'hsnCode') {
          next.hsnCode = String(value).replace(/[^0-9A-Za-z]/g, '').slice(0, 8);
          if (next.sourceItem) {
            next.sourceItem = { ...next.sourceItem, hsnCode: next.hsnCode };
          }
        } else if (field === 'dimensions') {
          next.dimensions = String(value);
        } else if (field === 'gstRate') {
          next.gstRate = Math.max(0, Number(value) || 0);
          if (next.sourceItem) {
            next.sourceItem = { ...next.sourceItem, gstRate: next.gstRate };
          }
        } else if (field === 'taxCategory') {
          next.taxCategory = value as TaxCategory;
          if (next.taxCategory !== 'taxable') next.gstRate = 0;
          if (next.sourceItem) {
            next.sourceItem = { ...next.sourceItem, taxCategory: next.taxCategory, gstRate: next.gstRate };
          }
        } else if (field === 'taxPricingMode') {
          next.taxPricingMode = value as TaxPricingMode;
          if (next.sourceItem) {
            next.sourceItem = { ...next.sourceItem, taxPricingMode: next.taxPricingMode };
          }
        } else if (field === 'discountType') {
          next.discountType = value as DiscountType;
          if (next.sourceItem) {
            next.sourceItem = { ...next.sourceItem, discountType: next.discountType };
          }
        } else if (field === 'discountValue') {
          next.discountValue = Math.max(0, Number(value) || 0);
          if (next.sourceItem) {
            next.sourceItem = { ...next.sourceItem, discountValue: next.discountValue };
          }
        } else if (field === 'quantity') {
          const prevQty = Math.max(1, item.quantity || 1);
          const nextQty = Math.max(1, Math.round(Number(value) || 1));
          const unitArea =
            item.sourceItem && item.sourceItem.areaPerUnitSqFt > 0
              ? item.sourceItem.areaPerUnitSqFt
              : item.areaSqFt / prevQty;
          next.quantity = nextQty;
          next.areaSqFt = roundCurrency(unitArea * nextQty);

          if (next.sourceItem?.pricingMode === 'fixed_unit' && (next.sourceItem.fixedUnitPrice ?? 0) > 0) {
            next.amount = roundCurrency((next.sourceItem.fixedUnitPrice || 0) * nextQty);
          } else if (
            next.sourceItem &&
            Math.abs(item.amount - roundCurrency(item.areaSqFt * item.ratePerSqFt)) > 1
          ) {
            const perUnitAmount = item.amount / prevQty;
            next.amount = roundCurrency(perUnitAmount * nextQty);
          } else {
            next.amount = roundCurrency(next.areaSqFt * next.ratePerSqFt);
          }

          if (next.sourceItem) {
            next.sourceItem = {
              ...next.sourceItem,
              quantity: nextQty,
              areaPerUnitSqFt: unitArea,
              totalAreaSqFt: next.areaSqFt,
              subtotal: next.amount,
              itemTotal: next.amount,
            };
          }
        } else if (field === 'areaSqFt') {
          next.areaSqFt = Math.max(0, Number(value) || 0);
          next.amount = roundCurrency(next.areaSqFt * next.ratePerSqFt);
          if (next.sourceItem) {
            next.sourceItem = {
              ...next.sourceItem,
              areaPerUnitSqFt: next.quantity > 0 ? next.areaSqFt / next.quantity : next.areaSqFt,
              totalAreaSqFt: next.areaSqFt,
              subtotal: next.amount,
              itemTotal: next.amount,
            };
          }
        } else if (field === 'ratePerSqFt') {
          next.ratePerSqFt = Math.max(0, Number(value) || 0);
          next.amount = roundCurrency(next.areaSqFt * next.ratePerSqFt);
          if (next.sourceItem) {
            next.sourceItem = {
              ...next.sourceItem,
              ratePerSqFt: next.ratePerSqFt,
              subtotal: next.amount,
              itemTotal: next.amount,
            };
          }
        }
        return next;
      })
    );
  };

  const handleDeleteItem = (id: string) => {
    setInvoiceItems((prev) => prev.filter((i) => i.id !== id));
  };

  // Tax calculations (Multi-rate + Discounts + Inclusive/Exclusive + Taxpayer Scheme)
  const shopStateName = (
    businessProfile.state ||
    (businessProfile.gstin ? parseGstinStructure(businessProfile.gstin)?.stateName : '') ||
    ''
  ).trim();
  const resolvedPlaceOfSupply =
    placeOfSupply.trim() ||
    resolvePlaceOfSupply(sameAsBilling ? customerState : shippingState || customerState, gstinInput) ||
    resolvePlaceOfSupply(shopStateName, businessProfile.gstin) ||
    '';
  const resolvedCustomerType: CustomerType =
    customerTypeInput === 'sez' || customerTypeInput === 'export' || customerTypeInput === 'composition'
      ? customerTypeInput
      : gstinInput.trim().length === 15
      ? 'registered'
      : customerTypeInput;

  const supplyTreatment = explainSupplyTaxTreatment({
    sellerGstin: businessProfile.gstin,
    sellerState: shopStateName,
    customerGstin: gstinInput,
    shipToGstin: sameAsBilling ? gstinInput : shipToGstin || gstinInput,
    customerState: sameAsBilling ? customerState : shippingState || customerState,
    placeOfSupply: resolvedPlaceOfSupply,
    customerType: resolvedCustomerType,
    taxpayerScheme,
    isSezWithoutTax: (resolvedCustomerType === 'sez' || resolvedCustomerType === 'export') && isSezWithoutTax,
  });
  const isInterState = supplyTreatment.supplyType === 'inter';
  const taxSnapshot = computeMultiRateInvoiceSummary({
    items: invoiceItems.map((i) => ({
      itemTotal: i.amount,
      gstRate: i.gstRate,
      taxCategory: i.taxCategory,
      taxPricingMode: i.taxPricingMode,
      discountType: i.discountType,
      discountValue: i.discountValue,
    })),
    extraCharges,
    billDiscountType,
    billDiscountValue,
    taxpayerScheme,
    defaultGstRate: gstRate,
    isIntraState: supplyTreatment.isIntraState,
    isSezWithoutTax: (resolvedCustomerType === 'sez' || resolvedCustomerType === 'export') && isSezWithoutTax,
    supplyReason: supplyTreatment.supplyReason,
    applyRoundOff: autoRoundOff,
    profile: businessProfile,
    placeOfSupply: resolvedPlaceOfSupply,
  });
  const itemsSubtotal = invoiceItems.reduce((acc, i) => acc + i.amount, 0);
  const extraChargesTotal = extraCharges.reduce((acc, c) => acc + (Number(c.amount) || 0), 0);
  const subtotal = taxSnapshot.taxableSubtotal;
  const gstAmount = taxSnapshot.totalGst;
  const roundOff = taxSnapshot.roundOff;
  const grandTotal = taxSnapshot.grandTotal;
  const eInvoiceCheck = evaluateInvoiceEInvoiceApplicability({
    taxpayerScheme,
    documentType: taxSnapshot.documentType,
    customerType: resolvedCustomerType,
    customerGstin: gstinInput,
    eInvoiceConfig,
    irn: irnInput,
  });
  const rule46Check = validateRule46InvoiceNumber(invoiceNumber);
  const existingPaidAmount = initialInvoice ? roundCurrency(initialInvoice.advanceReceived) : 0;
  const effectivePaidAmount = isEditMode ? existingPaidAmount : advanceAmount;
  const balanceDue = Math.max(0, roundCurrency(grandTotal - effectivePaidAmount));
  const isMobileValid = validateIndianMobile(customerMobile).valid;
  const isCustomerReady = customerName.trim().length > 0 && isMobileValid;
  const hasItems = invoiceItems.length > 0;
  const cleanEway = eWayBillNumber.trim();
  const isEwayFormatInvalid = Boolean(cleanEway && !isValidEWayBillNumber(cleanEway));
  const requiresEwayAndVehicle = grandTotal > 50000;
  const isMissingDispatchDocs =
    requiresEwayAndVehicle && (!vehicleNumber.trim() || !cleanEway);
  const canAccessStep2 = isCustomerReady;
  const canAccessStep3 = isCustomerReady && hasItems;
  const isInvoiceValid = isCustomerReady && hasItems && !isMissingDispatchDocs && !isEwayFormatInvalid;
  const totalUnits = invoiceItems.reduce((acc, i) => acc + i.quantity, 0);
  const totalAreaSqFt = invoiceItems.reduce((acc, i) => acc + i.areaSqFt, 0);
  const uniqueItemHsns = Array.from(
    new Set(invoiceItems.map((i) => (i.hsnCode || hsnCode).trim()).filter(Boolean))
  );
  const hsnSummaryLabel =
    uniqueItemHsns.length > 1
      ? `Mixed (${uniqueItemHsns.join(', ')})`
      : uniqueItemHsns[0] || hsnCode;

  const buildDraftInvoiceForEwb = (): Invoice => ({
    id: initialInvoice?.id || `inv-${Date.now()}`,
    invoiceNumber,
    quotationId: selectedQuoteId || 'DIRECT-ORDER',
    quoteNumber: selectedQuoteId || 'DIRECT-ORDER',
    date: invoiceDate,
    dueDate: dueDate || invoiceDate,
    deliveryDate: deliveryDate || undefined,
    vehicleNumber: vehicleNumber.trim().toUpperCase() || undefined,
    placeOfSupply: resolvedPlaceOfSupply || undefined,
    eWayBillNumber: cleanEway || undefined,
    eWayBillDistanceKm: Number(eWayBillDistanceKm) || 25,
    transportMode,
    vehicleType,
    eWayBillSubSupplyType,
    shipToGstin: (!sameAsBilling ? shipToGstin : gstinInput).trim().toUpperCase() || undefined,
    transporterId: transporterId.trim().toUpperCase() || undefined,
    transporterName: transporterName.trim() || undefined,
    transDocNo: transDocNo.trim() || undefined,
    transDocDate: transDocDate.trim() || undefined,
    reverseCharge,
    roundOff,
    discountType: billDiscountType,
    discountValue: billDiscountValue || undefined,
    documentType: taxSnapshot.documentType,
    supplyNature,
    isSezWithoutTax: (resolvedCustomerType === 'sez' || resolvedCustomerType === 'export') && isSezWithoutTax,
    lutNumber: lutNumber.trim().toUpperCase() || undefined,
    taxSnapshot,
    customer: {
      id: initialInvoice?.customer.id || `cust-${Date.now()}`,
      name: customerName,
      companyName: companyName || undefined,
      mobile: customerMobile,
      address: customerAddress,
      city: customerCity,
      state: customerState || undefined,
      gstin: gstinInput || undefined,
      customerType: resolvedCustomerType,
      shippingAddress: sameAsBilling ? customerAddress : (shippingAddress.trim() || customerAddress),
      shippingCity: sameAsBilling ? customerCity : (shippingCity.trim() || customerCity),
      shippingState: sameAsBilling ? customerState : (shippingState.trim() || customerState),
      shippingPinCode: shippingPinCode.replace(/\D/g, '').slice(0, 6) || undefined,
      shippingGstin: (!sameAsBilling ? shipToGstin : gstinInput).trim().toUpperCase() || undefined,
      sameAsBilling,
    },
    items: invoiceItems.map((item, idx) => ({
      ...(item.sourceItem || ({} as QuotationItem)),
      id: item.id,
      itemNumber: idx + 1,
      name: item.description,
      quantity: item.quantity,
      areaPerUnitSqFt: item.quantity > 0 ? item.areaSqFt / item.quantity : item.areaSqFt,
      totalAreaSqFt: item.areaSqFt,
      ratePerSqFt: item.ratePerSqFt,
      subtotal: item.amount,
      gstAmount: Math.round(item.amount * ((item.taxCategory === 'taxable' ? item.gstRate : 0) / 100) * 100) / 100,
      itemTotal: item.amount,
      hsnCode: item.hsnCode.trim() || hsnCode,
      gstRate: item.gstRate,
      taxCategory: item.taxCategory,
      taxPricingMode: item.taxPricingMode,
      discountType: item.discountType,
      discountValue: item.discountValue,
    })),
    extraCharges: extraCharges.length > 0 ? extraCharges : undefined,
    notes: invoiceNotes.trim() || undefined,
    irn: irnInput.trim().toUpperCase() || undefined,
    ackNo: ackNoInput.trim() || undefined,
    ackDate: ackDateInput.trim() || undefined,
    signedQrData: signedQrInput.trim() || undefined,
    eInvoiceStatus: eInvoiceCheck.status,
    totalAmount: grandTotal,
    advanceReceived: effectivePaidAmount,
    balanceDue,
    status: initialInvoice?.status === 'draft' ? 'draft' : 'pending',
    payments: [],
  });

  const handleStep3GenerateEwb = async () => {
    setIsGeneratingEwb(true);
    setEwbApiFeedback(null);
    try {
      const res = await generateEwayBillViaGsp({
        invoice: buildDraftInvoiceForEwb(),
        profile: businessProfile,
        gspConfig: invoiceSettings?.ewayGsp,
        gstRate,
        defaultHsn: hsnCode,
      });
      if (res.success && res.ewayBillNo) {
        setEWayBillNumber(res.ewayBillNo);
        if (res.ewayBillDate) setEWayBillDate(res.ewayBillDate);
        if (res.validUpto) setEWayBillValidUpto(res.validUpto);
        setEwbApiFeedback({ type: 'success', text: res.message });
      } else {
        setEwbApiFeedback({ type: 'error', text: res.message });
      }
    } finally {
      setIsGeneratingEwb(false);
    }
  };

  const handleStep3DownloadEwbJson = () => {
    downloadNicEwayBillJson(buildDraftInvoiceForEwb(), businessProfile, {
      gstRate,
      defaultHsn: hsnCode,
    });
    setEwbApiFeedback({
      type: 'info',
      text: 'Downloaded NIC EWB JSON — upload on ewaybillgst.gov.in and paste the 12-digit EBN above.',
    });
  };

  // Submit and create/update invoice (as Draft or Official Issued Document)
  const handleGenerateInvoice = (saveAsDraft = false) => {
    if (editLockStatus.locked) {
      reportFormError(
        editLockStatus.reason || 'This issued invoice is locked by CA Audit Policy.',
        'step3-actions'
      );
      return;
    }
    if (!customerName.trim()) {
      setStep1Attempted(true);
      reportFormError('Please enter the customer / buyer name.', 'step3-actions');
      return;
    }
    const mobileCheck = validateIndianMobile(customerMobile);
    if (!mobileCheck.valid) {
      setStep1Attempted(true);
      reportFormError(
        mobileCheck.error || 'Please enter a valid 10-digit mobile number for the customer.',
        'step3-actions'
      );
      return;
    }
    if (!isEditMode && !selectedCustomerId) {
      const dupMatch = findDuplicateCustomer(customers, {
        name: customerName,
        mobile: mobileCheck.digits,
        gstin: gstinInput,
      });
      if (dupMatch?.isExact) {
        reportFormError(
          `${dupMatch.message} Click "Use Existing Customer" in Step 1 instead of creating a duplicate.`,
          'step3-actions'
        );
        return;
      }
      if (dupMatch && !dupMatch.isExact && !allowSharedMobileSave) {
        reportFormError(
          'This mobile number already belongs to another customer. Use the existing customer or click "Save Separate Record Anyway" in Step 1.',
          'step3-actions'
        );
        return;
      }
    }
    if (invoiceItems.length === 0) {
      reportFormError('Please add at least one line item before creating the invoice.', 'step3-actions');
      return;
    }
    if (!saveAsDraft && requiresEwayAndVehicle && !vehicleNumber.trim()) {
      const msg = 'Vehicle No. is required for invoices above ₹50,000 (GST E-Way Bill rules).';
      reportFormError(msg, 'step3-actions');
      focusInvalidField(vehicleNoInputRef);
      return;
    }
    if (!saveAsDraft && requiresEwayAndVehicle && !cleanEway) {
      const msg = 'E-Way Bill No. is required for invoices above ₹50,000 (CGST Rule 138).';
      reportFormError(msg, 'step3-actions');
      focusInvalidField(ewayNoInputRef);
      return;
    }
    if (cleanEway && !isValidEWayBillNumber(cleanEway)) {
      const msg = 'E-Way Bill No. must be an exact 12-digit number (e.g. 181000012345).';
      reportFormError(msg, 'step3-actions');
      focusInvalidField(ewayNoInputRef);
      return;
    }
    if (
      !saveAsDraft &&
      eInvoiceCheck.applicable &&
      eInvoiceCheck.enforcement === 'strict' &&
      !irnInput.trim()
    ) {
      const msg =
        'Strict E-Invoicing Policy is active: Enter the 64-character IRP IRN before finalizing this B2B/SEZ/Export Tax Invoice (or save as Draft).';
      reportFormError(msg, 'step3-actions');
      focusInvalidField(irnInputRef);
      return;
    }
    if (!isEditMode && advanceAmount > grandTotal) {
      reportFormError(
        `Advance payment received (₹${advanceAmount.toLocaleString('en-IN')}) cannot exceed the total invoice amount (₹${grandTotal.toLocaleString('en-IN')}).`,
        'step3-actions'
      );
      focusInvalidField(advanceInputRef);
      return;
    }
    clearFormError();

    // Save to persistent custom registry if GST number provided
    if (gstinInput && gstinInput.trim().length >= 10) {
      const cleanGst = gstinInput.trim().toUpperCase();
      const struct = parseGstinStructure(cleanGst);
      saveCustomGstDetails({
        gstin: cleanGst,
        companyName: companyName || customerName,
        tradeName: companyName,
        name: customerName,
        address: customerAddress,
        city: customerCity,
        state: customerState,
        stateCode: struct ? struct.stateCode : '',
        mobile: customerMobile,
        email: '',
        taxPayerType: 'Regular Taxpayer',
        status: 'Active',
        pan: struct ? struct.pan : cleanGst.substring(2, 12),
        entityType: struct ? struct.entityTypeDesc : 'Business Entity',
      });
    }

    const effectiveShipGst = (!sameAsBilling ? shipToGstin : gstinInput).trim().toUpperCase() || undefined;
    const cust: Customer = {
      id: selectedCustomerId || initialInvoice?.customer.id || `cust-${Date.now()}`,
      name: customerName,
      companyName: companyName || undefined,
      mobile: mobileCheck.digits,
      address: customerAddress,
      city: customerCity,
      state: customerState || undefined,
      gstin: gstinInput || undefined,
      customerType: resolvedCustomerType,
      shippingAddress: sameAsBilling ? customerAddress : (shippingAddress.trim() || customerAddress),
      shippingCity: sameAsBilling ? customerCity : (shippingCity.trim() || customerCity),
      shippingState: sameAsBilling ? customerState : (shippingState.trim() || customerState),
      shippingPinCode: shippingPinCode.replace(/\D/g, '').slice(0, 6) || undefined,
      shippingGstin: effectiveShipGst,
      sameAsBilling,
      deliverySites: matchedCustomerForSites?.deliverySites,
      openingBalance: matchedCustomerForSites?.openingBalance,
      creditLimit: matchedCustomerForSites?.creditLimit,
      paymentTermsDays: matchedCustomerForSites?.paymentTermsDays,
      sezLutNumber: lutNumber.trim().toUpperCase() || matchedCustomerForSites?.sezLutNumber,
    };

    const builtItems: QuotationItem[] = invoiceItems.map((item, idx) => {
      const effectiveItemRate =
        taxpayerScheme === 'regular' && item.taxCategory === 'taxable' ? item.gstRate : 0;
      const base: QuotationItem = item.sourceItem
        ? { ...item.sourceItem }
        : {
            id: item.id,
            itemNumber: idx + 1,
            name: item.description,
            locationTag: 'Site Billing',
            typologyId: '2track-sliding-win',
            category: 'windows',
            unit: 'in',
            rawWidth: 48,
            rawHeight: 60,
            widthInInches: 48,
            heightInInches: 60,
            quantity: item.quantity,
            areaPerUnitSqFt: item.quantity > 0 ? item.areaSqFt / item.quantity : item.areaSqFt,
            totalAreaSqFt: item.areaSqFt,
            glassPackage: 'Standard Spec',
            profileBrand: 'Class A UPVC',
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
            ratePerSqFt: item.ratePerSqFt,
            hardwareCostPerUnit: 0,
            fittingCostPerSqFt: 0,
            meshCostPerSqFt: 0,
            subtotal: item.amount,
            gstAmount: Math.round(item.amount * (effectiveItemRate / 100) * 100) / 100,
            itemTotal: item.amount,
            trackCount: 2,
            panelCount: 2,
            openingDirection: 'slide-left',
            profileSeries: '60mm Series',
            reinforcementThickness: '1.2mm GI',
          };
      return {
        ...base,
        id: item.id,
        itemNumber: idx + 1,
        name: item.description,
        quantity: item.quantity,
        areaPerUnitSqFt: item.quantity > 0 ? item.areaSqFt / item.quantity : item.areaSqFt,
        totalAreaSqFt: item.areaSqFt,
        ratePerSqFt: item.ratePerSqFt,
        subtotal: item.amount,
        gstAmount: Math.round(item.amount * (effectiveItemRate / 100) * 100) / 100,
        itemTotal: item.amount,
        hsnCode: item.hsnCode.trim() || hsnCode,
        gstRate: item.gstRate,
        taxCategory: item.taxCategory,
        taxPricingMode: item.taxPricingMode,
        discountType: item.discountType,
        discountValue: item.discountValue,
      };
    });

    const resolvedIrnStatus: EInvoiceStatus | undefined = eInvoiceCheck.status;

    if (isEditMode && initialInvoice && onUpdateInvoice) {
      const nextStatus: Invoice['status'] = saveAsDraft
        ? 'draft'
        : initialInvoice.status === 'cancelled'
        ? 'cancelled'
        : balanceDue <= 0
        ? 'paid'
        : existingPaidAmount > 0
        ? 'partially_paid'
        : 'pending';

      const updatedInvoice: Invoice = {
        ...initialInvoice,
        date: invoiceDate,
        dueDate: dueDate || invoiceDate,
        deliveryDate: deliveryDate || undefined,
        customer: cust,
        items: builtItems,
        extraCharges: extraCharges.length > 0 ? extraCharges : undefined,
        notes: invoiceNotes.trim() || undefined,
        vehicleNumber: vehicleNumber.trim().toUpperCase() || undefined,
        placeOfSupply: resolvedPlaceOfSupply || undefined,
        eWayBillNumber: eWayBillNumber.trim().toUpperCase() || undefined,
        eWayBillDate: eWayBillDate || undefined,
        eWayBillValidUpto: eWayBillValidUpto || undefined,
        eWayBillDistanceKm: Number(eWayBillDistanceKm) || 25,
        transportMode,
        vehicleType,
        eWayBillSubSupplyType,
        shipToGstin: effectiveShipGst,
        transporterId: transporterId.trim().toUpperCase() || undefined,
        transporterName: transporterName.trim() || undefined,
        transDocNo: transDocNo.trim() || undefined,
        transDocDate: transDocDate.trim() || undefined,
        reverseCharge,
        roundOff,
        discountType: billDiscountType,
        discountValue: billDiscountValue || undefined,
        documentType: taxSnapshot.documentType,
        supplyNature,
        isSezWithoutTax: (resolvedCustomerType === 'sez' || resolvedCustomerType === 'export') && isSezWithoutTax,
        lutNumber: lutNumber.trim().toUpperCase() || undefined,
        isDraft: saveAsDraft,
        issuedAt: saveAsDraft ? undefined : initialInvoice.issuedAt || new Date().toISOString(),
        taxSnapshot,
        irn: irnInput.trim().toUpperCase() || undefined,
        ackNo: ackNoInput.trim() || undefined,
        ackDate: ackDateInput.trim() || undefined,
        signedQrData: signedQrInput.trim() || undefined,
        eInvoiceStatus: resolvedIrnStatus,
        totalAmount: grandTotal,
        advanceReceived: existingPaidAmount,
        balanceDue: nextStatus === 'cancelled' ? 0 : balanceDue,
        status: nextStatus,
      };
      onUpdateInvoice(updatedInvoice);
      return;
    }

    const initialPayments: PaymentRecord[] = [];
    if (advanceAmount > 0) {
      initialPayments.push({
        id: `pay-${Date.now()}`,
        date: invoiceDate,
        amount: advanceAmount,
        mode: paymentMode,
        refNo: transactionRef || `REF-${Math.floor(Math.random() * 90000 + 10000)}`,
        notes: 'Advance payment received on invoice creation',
      });
    }

    const finalStatus: Invoice['status'] = saveAsDraft
      ? 'draft'
      : balanceDue <= 0
      ? 'paid'
      : advanceAmount > 0
      ? 'partially_paid'
      : 'pending';

    const createdInvoice: Invoice = {
      id: `inv-${Date.now()}`,
      invoiceNumber,
      quotationId: selectedQuoteId || 'DIRECT-ORDER',
      quoteNumber: selectedQuoteId || 'DIRECT-ORDER',
      date: invoiceDate,
      dueDate: dueDate || invoiceDate,
      deliveryDate: deliveryDate || undefined,
      customer: cust,
      items: builtItems,
      extraCharges: extraCharges.length > 0 ? extraCharges : undefined,
      notes: invoiceNotes.trim() || undefined,
      vehicleNumber: vehicleNumber.trim().toUpperCase() || undefined,
      placeOfSupply: resolvedPlaceOfSupply || undefined,
      eWayBillNumber: eWayBillNumber.trim().toUpperCase() || undefined,
      eWayBillDate: eWayBillDate || undefined,
      eWayBillValidUpto: eWayBillValidUpto || undefined,
      eWayBillDistanceKm: Number(eWayBillDistanceKm) || 25,
      transportMode,
      vehicleType,
      eWayBillSubSupplyType,
      shipToGstin: effectiveShipGst,
      transporterId: transporterId.trim().toUpperCase() || undefined,
      transporterName: transporterName.trim() || undefined,
      transDocNo: transDocNo.trim() || undefined,
      transDocDate: transDocDate.trim() || undefined,
      reverseCharge,
      roundOff,
      discountType: billDiscountType,
      discountValue: billDiscountValue || undefined,
      documentType: taxSnapshot.documentType,
      supplyNature,
      isSezWithoutTax: (resolvedCustomerType === 'sez' || resolvedCustomerType === 'export') && isSezWithoutTax,
      lutNumber: lutNumber.trim().toUpperCase() || undefined,
      isDraft: saveAsDraft,
      issuedAt: saveAsDraft ? undefined : new Date().toISOString(),
      taxSnapshot,
      irn: irnInput.trim().toUpperCase() || undefined,
      ackNo: ackNoInput.trim() || undefined,
      ackDate: ackDateInput.trim() || undefined,
      signedQrData: signedQrInput.trim() || undefined,
      eInvoiceStatus: resolvedIrnStatus,
      totalAmount: grandTotal,
      advanceReceived: advanceAmount,
      balanceDue,
      status: finalStatus,
      payments: initialPayments,
    };

    onCreateInvoice(createdInvoice);
  };

  const activePosValue = placeOfSupply || resolvedPlaceOfSupply;
  const hasCustomPosOption = Boolean(
    activePosValue && !PLACE_OF_SUPPLY_OPTIONS.some((o) => o.label === activePosValue)
  );

  return (
    <div className="flex flex-col w-full pb-10">
      {/* Top Action & Status Ribbon (matches Quotation Builder) */}
      {editLockStatus.locked && (
        <div className="mx-6 mt-4 p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong>Issued Invoice Locked (A7 Audit Policy):</strong> {editLockStatus.reason}
            </span>
          </div>
          <button
            type="button"
            onClick={onNavigateToInvoices}
            className="px-3 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-bold text-[11px] cursor-pointer"
          >
            Back to Invoices
          </button>
        </div>
      )}
      <div className="bg-slate-900 text-white px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs border-b border-slate-800">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            {isEditMode && (
              <span className="font-mono text-[10px] text-amber-300 font-bold bg-amber-950/90 px-2 py-0.5 rounded border border-amber-700 uppercase tracking-wider whitespace-nowrap shrink-0">
                Editing
              </span>
            )}
            <span className="font-mono text-emerald-400 font-bold bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-800 whitespace-nowrap shrink-0">
              {invoiceNumber}
            </span>
            <span className="text-slate-300 font-medium hidden sm:inline">
              Buyer:{' '}
              <strong className={isCustomerReady ? 'text-white' : 'text-amber-400 italic'}>
                {isCustomerReady ? companyName || customerName : 'Not Entered (Step 1 Required)'}
              </strong>
            </span>
          </div>

          <span className="text-slate-600 hidden sm:inline">•</span>

          {/* Interactive Invoice Date Picker */}
          <div
            onClick={() => {
              try {
                topInvoiceDateRef.current?.showPicker();
              } catch {}
            }}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700/80 px-2.5 py-1 rounded-lg border border-slate-700 transition-colors cursor-pointer"
            title="Select invoice date"
          >
            <Calendar className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span className="text-slate-400 text-[10px] uppercase font-bold">Date:</span>
            <input
              ref={topInvoiceDateRef}
              type="date"
              aria-label="Invoice Date"
              value={dateStringToIso(invoiceDate)}
              onChange={(e) => setInvoiceDate(isoToDisplayDate(e.target.value))}
              onClick={(e) => {
                e.stopPropagation();
                try {
                  e.currentTarget.showPicker();
                } catch {}
              }}
              style={{ colorScheme: 'dark' }}
              className="bg-transparent text-white font-mono font-bold text-xs cursor-pointer focus:outline-none"
            />
          </div>

          {/* Interactive Due Date Picker */}
          <div
            onClick={() => {
              try {
                topDueDateRef.current?.showPicker();
              } catch {}
            }}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700/80 px-2.5 py-1 rounded-lg border border-slate-700 transition-colors cursor-pointer"
            title="Select payment due date"
          >
            <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="text-slate-400 text-[10px] uppercase font-bold">Due:</span>
            <input
              ref={topDueDateRef}
              type="date"
              aria-label="Payment Due Date"
              value={dateStringToIso(dueDate)}
              onChange={(e) => setDueDate(e.target.value)}
              onClick={(e) => {
                e.stopPropagation();
                try {
                  e.currentTarget.showPicker();
                } catch {}
              }}
              style={{ colorScheme: 'dark' }}
              className="bg-transparent text-amber-300 font-mono font-bold text-xs cursor-pointer focus:outline-none"
            />
          </div>

          <span className="text-slate-600 hidden lg:inline">•</span>
          <span className="text-slate-400 font-mono hidden lg:inline">
            {invoiceItems.length} Items ({totalUnits} Units • {totalAreaSqFt.toFixed(1)} Sq.Ft)
          </span>
          <span className="font-mono font-bold text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800/70 hidden md:inline">
            {formatINR(grandTotal)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onNavigateToInvoices}
            className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            type="button"
          >
            <span>{isEditMode ? 'Cancel Edit' : 'All Invoices'}</span>
          </button>
          <button
            onClick={() => handleGenerateInvoice(true)}
            disabled={!isCustomerReady || !hasItems || isEwayFormatInvalid}
            className={`h-8 px-3 rounded-lg font-bold flex items-center gap-1.5 border transition-colors ${
              isCustomerReady && hasItems && !isEwayFormatInvalid
                ? 'bg-amber-950/70 hover:bg-amber-900 text-amber-200 border-amber-700 cursor-pointer'
                : 'bg-slate-800 text-slate-500 border-slate-700 cursor-not-allowed opacity-60'
            }`}
            type="button"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Save Draft</span>
          </button>
          <button
            onClick={() => handleGenerateInvoice(false)}
            disabled={!isInvoiceValid}
            className={`h-8 px-3.5 rounded-lg font-bold flex items-center gap-1.5 transition-colors shadow-xs ${
              isInvoiceValid
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                : 'bg-slate-800 text-slate-400 border border-slate-700 cursor-not-allowed opacity-60'
            }`}
            type="button"
          >
            <FileCheck className="w-3.5 h-3.5" />
            <span>{isEditMode ? 'Save & Issue' : 'Issue Invoice'}</span>
          </button>
        </div>
      </div>

      {/* 3-Step Workflow Stepper Strip */}
      <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-4 bg-white border-b border-slate-200/80 shadow-2xs">
        <div className="max-w-[1520px] w-full mx-auto flex flex-col gap-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Step 1: Buyer & Dispatch Details */}
            <button
              type="button"
              onClick={() => setCurrentStep(1)}
              className={`text-left relative p-3.5 rounded-xl flex items-center justify-between transition-all cursor-pointer ${
                currentStep === 1
                  ? 'bg-blue-50/70 border-2 border-blue-600 shadow-md ring-2 ring-blue-100'
                  : isCustomerReady
                  ? 'bg-emerald-50/50 border border-emerald-300 hover:bg-emerald-50'
                  : 'bg-amber-50/60 border border-amber-300 hover:bg-amber-100/60'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-xs font-mono text-sm font-bold ${
                    isCustomerReady
                      ? 'bg-emerald-600 text-white'
                      : currentStep === 1
                      ? 'bg-blue-600 text-white'
                      : 'bg-amber-600 text-white'
                  }`}
                >
                  {isCustomerReady ? <CheckCircle2 className="w-5 h-5 stroke-[2.5]" /> : '1'}
                </div>
                <div className="flex flex-col min-w-0">
                  <span
                    className={`text-[11px] font-bold uppercase tracking-wide ${
                      isCustomerReady
                        ? 'text-emerald-800'
                        : currentStep === 1
                        ? 'text-blue-700'
                        : 'text-amber-800'
                    }`}
                  >
                    Step 1 {currentStep === 1 ? '(Active: Buyer & Dispatch)' : isCustomerReady ? '(Completed)' : '(Required)'}
                  </span>
                  <span className="text-sm font-bold text-slate-900 truncate">
                    {isCustomerReady ? companyName || customerName : t('invoiceBuilder.step1Name')}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 truncate">
                    {isCustomerReady
                      ? `${customerMobile} • ${activePosValue || customerCity || 'Billing Ready'}`
                      : 'Select quote/client or enter GSTIN'}
                  </span>
                </div>
              </div>

              {isCustomerReady ? (
                <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 shrink-0">
                  {currentStep === 1 ? 'Ready ✓' : 'Edit'}
                </span>
              ) : (
                <span className="text-xs font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-300 shrink-0">
                  {t('common.required')}
                </span>
              )}
            </button>

            {/* Step 2: Invoice Items & Freight */}
            <button
              type="button"
              disabled={!canAccessStep2}
              onClick={() => {
                if (!canAccessStep2) {
                  setStep1Attempted(true);
                  reportFormError(
                    'Please enter customer name & mobile (or select a client/quote) in Step 1 first.',
                    'stepper'
                  );
                  return;
                }
                clearFormError();
                setCurrentStep(2);
              }}
              className={`text-left relative p-3.5 rounded-xl flex items-center justify-between transition-all ${
                !canAccessStep2
                  ? 'bg-slate-50 border border-slate-200 text-slate-400 opacity-60 cursor-not-allowed select-none'
                  : currentStep === 2
                  ? 'bg-white border-2 border-blue-600 shadow-md ring-2 ring-blue-100 cursor-pointer'
                  : currentStep > 2
                  ? 'bg-emerald-50/50 border border-emerald-300 hover:bg-emerald-50 cursor-pointer'
                  : 'bg-slate-50/80 border border-slate-200 hover:bg-slate-100 cursor-pointer'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-xs font-mono text-sm font-bold ${
                    !canAccessStep2
                      ? 'bg-slate-200 text-slate-400'
                      : currentStep === 2
                      ? 'bg-blue-600 text-white'
                      : hasItems
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {!canAccessStep2 ? (
                    <Lock className="w-4 h-4 text-slate-400" />
                  ) : hasItems && currentStep > 2 ? (
                    <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
                  ) : (
                    '2'
                  )}
                </div>
                <div className="flex flex-col min-w-0">
                  <span
                    className={`text-[11px] uppercase font-bold tracking-wide ${
                      !canAccessStep2
                        ? 'text-slate-400'
                        : currentStep === 2
                        ? 'text-blue-700'
                        : hasItems
                        ? 'text-emerald-800'
                        : 'text-slate-500'
                    }`}
                  >
                    Step 2 {currentStep === 2 ? '(Active: Items)' : ''}
                  </span>
                  <span className="text-sm font-bold text-slate-900 truncate">
                    {t('invoiceBuilder.step2Name')}
                  </span>
                  <span className="text-xs text-slate-500 truncate">
                    {!canAccessStep2
                      ? 'Requires Step 1: Buyer details'
                      : `${invoiceItems.length} Items • ${formatINR(subtotal)} Taxable`}
                  </span>
                </div>
              </div>

              {!canAccessStep2 ? (
                <span className="text-[10px] font-bold text-slate-500 bg-slate-200/80 px-2 py-0.5 rounded flex items-center gap-1 shrink-0">
                  <Lock className="w-3 h-3" /> {t('builder.locked')}
                </span>
              ) : currentStep === 2 ? (
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse shrink-0 mr-1" />
              ) : hasItems ? (
                <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 shrink-0">
                  {invoiceItems.length} Items ✓
                </span>
              ) : null}
            </button>

            {/* Step 3: Tax Review, Advance & Finalize */}
            <button
              type="button"
              disabled={!canAccessStep3}
              onClick={() => {
                if (!isCustomerReady) {
                  setStep1Attempted(true);
                  reportFormError('Please complete buyer details in Step 1 first.', 'stepper');
                  return;
                }
                if (!hasItems) {
                  reportFormError('Please add at least one line item in Step 2 first.', 'stepper');
                  return;
                }
                clearFormError();
                setCurrentStep(3);
              }}
              className={`text-left relative p-3.5 rounded-xl flex items-center justify-between transition-all ${
                !canAccessStep3
                  ? 'bg-slate-50 border border-slate-200 text-slate-400 opacity-60 cursor-not-allowed select-none'
                  : currentStep === 3
                  ? 'bg-white border-2 border-blue-600 shadow-md ring-2 ring-blue-100 cursor-pointer'
                  : 'bg-slate-50/70 border border-slate-200 hover:bg-slate-100 cursor-pointer'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-xs font-mono text-sm font-bold ${
                    !canAccessStep3
                      ? 'bg-slate-200 text-slate-400'
                      : currentStep === 3
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {!canAccessStep3 ? <Lock className="w-4 h-4 text-slate-400" /> : '3'}
                </div>
                <div className="flex flex-col min-w-0">
                  <span
                    className={`text-[11px] uppercase font-bold tracking-wide ${
                      !canAccessStep3
                        ? 'text-slate-400'
                        : currentStep === 3
                        ? 'text-blue-700'
                        : 'text-slate-500'
                    }`}
                  >
                    Step 3 {currentStep === 3 ? '(Active: Finalize)' : ''}
                  </span>
                  <span className="text-sm font-bold text-slate-900 truncate">
                    {t('invoiceBuilder.step3Name')}
                  </span>
                  <span className="text-xs text-slate-500 truncate">
                    {!isCustomerReady
                      ? 'Requires Step 1: Buyer details'
                      : !hasItems
                      ? 'Requires at least 1 item in Step 2'
                      : `${gstRate}% GST • ${isInterState ? 'IGST' : 'CGST+SGST'} • ${formatINR(grandTotal)}`}
                  </span>
                </div>
              </div>

              {!canAccessStep3 ? (
                <span className="text-[10px] font-bold text-slate-500 bg-slate-200/80 px-2 py-0.5 rounded flex items-center gap-1 shrink-0">
                  <Lock className="w-3 h-3" /> {t('builder.locked')}
                </span>
              ) : currentStep === 3 ? (
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse shrink-0 mr-1" />
              ) : (
                <Send className="w-5 h-5 text-slate-400 shrink-0" />
              )}
            </button>
          </div>

          {formError && formErrorLocation === 'stepper' && (
            <ErrorAlert message={formError} onDismiss={clearFormError} />
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* STEP 1: BUYER DETAILS, QUOTATION IMPORT & DISPATCH METADATA              */}
      {/* ========================================================================= */}
      {currentStep === 1 && (
        <div className="max-w-[1520px] w-full mx-auto p-6 flex flex-col gap-6 animate-in fade-in">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-slate-900">Step 1: Buyer Details, GSTIN &amp; Dispatch Setup</h2>
                <span className="font-mono text-[11px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-300">
                  {invoiceNumber}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Import an approved quotation, pick an existing client, or enter a 15-digit GSTIN and statutory dispatch details.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleAttemptStep2('stepper')}
              className={`h-10 px-5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all shadow-sm ${
                canAccessStep2
                  ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                  : 'bg-slate-200 text-slate-600 hover:bg-slate-300 cursor-pointer'
              }`}
            >
              <span>Proceed to Step 2: Items &amp; Freight</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 8 Cols: Import + Buyer & Shipping Form */}
            <div className="lg:col-span-8 flex flex-col gap-5">
              {/* Quick Import Bar: From Quotation or Existing Client */}
              <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-800 flex items-center justify-between">
                    <span>Import From Existing Quotation</span>
                    <span className="text-[10px] text-emerald-700 font-semibold">{quotations.length} quotes</span>
                  </label>
                  <select
                    value={selectedQuoteId}
                    onChange={(e) => handleSelectQuotation(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="">-- Direct Invoice / Select Quotation --</option>
                    {quotations.map((q) => (
                      <option key={q.id} value={q.quoteNumber}>
                        {q.quoteNumber} • {q.customer.companyName || q.customer.name} (₹
                        {q.items.reduce((s, i) => s + i.itemTotal, 0).toLocaleString('en-IN')})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-800 flex items-center justify-between">
                    <span>Pick Existing Customer Record</span>
                    <span className="text-[10px] text-blue-600 font-semibold">{customers.length} clients</span>
                  </label>
                  <select
                    className="w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                    value={selectedCustomerId}
                    onChange={(e) => {
                      const custId = e.target.value;
                      if (!custId) {
                        setSelectedCustomerId('');
                        return;
                      }
                      const c = customers.find((x) => x.id === custId);
                      if (c) applyExistingCustomer(c);
                    }}
                  >
                    <option value="">-- Select Existing Customer to Auto-Fill --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.companyName ? `(${c.companyName})` : ''} • {c.mobile}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Customer & GSTIN Auto-Fill Card */}
              <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Buyer &amp; GSTIN Auto-Fill</h3>
                      <span className="text-[11px] text-blue-700 font-semibold">
                        Enter GSTIN to auto-populate state, PAN &amp; billing address (optional for B2C retail)
                      </span>
                    </div>
                  </div>
                  <Sparkles className="w-4 h-4 text-emerald-600" />
                </div>

                {/* GSTIN Input Field */}
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-800 flex items-center justify-between">
                    <span>GSTIN (15-digit alphanumeric)</span>
                    <span className="font-mono text-[10px] text-slate-400">Optional for B2C retail</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      maxLength={15}
                      placeholder="e.g. 09AAACL2718E1ZE"
                      className="w-full h-10 pl-3 pr-20 rounded-lg bg-slate-50 border-2 border-blue-400 font-mono text-sm font-bold uppercase text-blue-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                      value={gstinInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        handleGstChange(val);
                        const cleaned = val.trim().toUpperCase();
                        if (cleaned.length === 15 && customerTypeInput === 'unregistered') {
                          setCustomerTypeInput('registered');
                        } else if (cleaned.length === 0 && customerTypeInput === 'registered') {
                          setCustomerTypeInput('unregistered');
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => handleGstChange(gstinInput)}
                      className="absolute right-1.5 top-1 h-8 px-2.5 rounded bg-blue-600 text-white font-bold text-[11px] hover:bg-blue-700 cursor-pointer"
                    >
                      Verify
                    </button>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-slate-600 shrink-0">Buyer Tax Category:</label>
                    <select
                      value={resolvedCustomerType}
                      onChange={(e) => setCustomerTypeInput(e.target.value as CustomerType)}
                      className="flex-1 h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                    >
                      <option value="unregistered">Unregistered / Retail Consumer (B2C)</option>
                      <option value="registered">Registered Regular Taxpayer (B2B)</option>
                      <option value="composition">Registered Composition Dealer (B2B)</option>
                      <option value="sez">SEZ Unit / Developer (IGST)</option>
                      <option value="export">Export Customer (IGST)</option>
                    </select>
                  </div>
                  {(resolvedCustomerType === 'sez' || resolvedCustomerType === 'export') && (
                    <div className="mt-2 p-2.5 rounded-lg bg-purple-50 border border-purple-200 flex flex-col gap-2 text-[11px]">
                      <label className="inline-flex items-center gap-2 font-bold text-purple-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isSezWithoutTax}
                          onChange={(e) => setIsSezWithoutTax(e.target.checked)}
                          className="rounded border-purple-300 text-purple-700"
                        />
                        <span>Supply Under LUT / Bond (0% IGST Without Payment of Tax)</span>
                      </label>
                      {isSezWithoutTax && (
                        <input
                          type="text"
                          placeholder="Optional LUT ARN / Bond Reference (e.g. AD090426001234Z)"
                          value={lutNumber}
                          onChange={(e) => setLutNumber(e.target.value.toUpperCase())}
                          className="h-7 px-2 rounded border border-purple-300 bg-white font-mono uppercase text-slate-900"
                        />
                      )}
                    </div>
                  )}
                </div>

                {gstStructure && (
                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-slate-50 p-2 rounded-lg border border-blue-200">
                      <span className="text-[10px] text-slate-400 uppercase font-semibold block">State Jurisdiction</span>
                      <span className="font-bold text-slate-800 text-xs truncate block">
                        {gstStructure.stateName} ({gstStructure.stateCode})
                      </span>
                    </div>
                    <div className="bg-slate-50 p-2 rounded-lg border border-blue-200">
                      <span className="text-[10px] text-slate-400 uppercase font-semibold block">Entity Category</span>
                      <span className="font-bold text-slate-800 text-xs truncate block">
                        {gstStructure.entityTypeDesc.split(' ')[0]}
                      </span>
                    </div>
                    <div className="bg-slate-50 p-2 rounded-lg border border-blue-200">
                      <span className="text-[10px] text-slate-400 uppercase font-semibold block">Decoded PAN</span>
                      <span className="font-mono font-bold text-blue-700 text-xs block">{gstStructure.pan}</span>
                    </div>
                  </div>
                )}

                {gstVerifiedMessage && (
                  <div className="p-2.5 bg-emerald-50 rounded-lg border border-emerald-200 flex items-center gap-2 text-xs text-emerald-800 font-medium">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{gstVerifiedMessage}</span>
                  </div>
                )}

                <DuplicateCustomerAlert
                  match={duplicateCustomerMatch}
                  useExistingLabel="Use Existing Customer"
                  onUseExisting={(existing) => applyExistingCustomer(existing)}
                  sharedMobileConfirmed={allowSharedMobileSave}
                  onConfirmSharedMobile={() => {
                    setAllowSharedMobileSave(true);
                    setFormError(null);
                  }}
                />

                {/* Buyer Fields Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-slate-100">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Registered Company / Project Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Apex Infra Pvt Ltd"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Contact Person Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      ref={buyerNameInputRef}
                      type="text"
                      placeholder="Full customer name"
                      className={`w-full h-9 px-3 rounded-lg border font-medium text-slate-900 focus:outline-none focus:ring-2 bg-white ${
                        step1Attempted && !customerName.trim()
                          ? 'border-red-400 focus:ring-red-500 bg-red-50/40'
                          : 'border-slate-300 focus:ring-blue-600'
                      }`}
                      value={customerName}
                      onChange={(e) => {
                        setCustomerName(e.target.value);
                        if (e.target.value.trim()) clearFormError();
                      }}
                    />
                    {step1Attempted && !customerName.trim() && (
                      <ErrorAlert variant="inline" message="Please enter the customer / buyer name." />
                    )}
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Mobile Number <span className="text-red-500">*</span>
                    </label>
                    {(() => {
                      const liveCheck = validateIndianMobile(customerMobile);
                      const showInvalid = Boolean(
                        (customerMobile.trim() || step1Attempted) && !liveCheck.valid
                      );
                      return (
                        <>
                          <div className="relative flex items-center">
                            <span className="absolute left-2.5 font-mono text-[11px] font-bold text-slate-400 select-none pointer-events-none">
                              +91
                            </span>
                            <input
                              ref={buyerMobileInputRef}
                              type="tel"
                              inputMode="numeric"
                              maxLength={16}
                              placeholder="98XXXXXXXX"
                              className={`w-full h-9 pl-10 pr-3 rounded-lg border font-mono text-slate-900 focus:outline-none focus:ring-2 bg-white ${
                                showInvalid
                                  ? 'border-red-400 focus:ring-red-500 bg-red-50/40'
                                  : 'border-slate-300 focus:ring-blue-600'
                              }`}
                              value={customerMobile}
                              onChange={(e) => {
                                setCustomerMobile(sanitizePhoneInput(e.target.value));
                                clearFormError();
                              }}
                            />
                          </div>
                          {showInvalid && (
                            <ErrorAlert variant="inline" message={liveCheck.error} />
                          )}
                        </>
                      );
                    })()}
                  </div>

                  <div className="sm:col-span-3">
                    <label className="font-bold text-slate-700 block mb-1">Billing Address (Registered Site)</label>
                    <input
                      type="text"
                      placeholder="Street, Tower / Sector, Landmark..."
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white text-xs"
                      value={customerAddress}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomerAddress(val);
                        if (sameAsBilling) setShippingAddress(val);
                      }}
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Billing City</label>
                    <input
                      type="text"
                      placeholder="e.g. Noida"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
                      value={customerCity}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomerCity(val);
                        if (sameAsBilling) setShippingCity(val);
                      }}
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Billing State</label>
                    <input
                      type="text"
                      placeholder="e.g. Uttar Pradesh"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
                      value={customerState}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomerState(val);
                        if (sameAsBilling) setShippingState(val);
                      }}
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Delivery PIN Code <span className="font-normal text-slate-400">(for EWB)</span>
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="e.g. 201001"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
                      value={shippingPinCode}
                      onChange={(e) => setShippingPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    />
                  </div>

                  {/* Shipping Address Section */}
                  <div className="sm:col-span-3 pt-3 mt-1 border-t border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                        <Truck className="w-4 h-4 text-blue-700" />
                        <span>Shipping Address (Consignee / Delivery Site)</span>
                      </span>
                      {savedDeliverySites.length > 0 && (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            const site = savedDeliverySites.find((s) => s.id === e.target.value);
                            if (site) {
                              setSameAsBilling(false);
                              setShippingAddress(site.address);
                              setShippingCity(site.city);
                              setShippingState(site.state || '');
                              setShippingPinCode(site.pinCode || '');
                              if (site.gstin) setShipToGstin(site.gstin);
                              setPlaceOfSupply('');
                            }
                          }}
                          className="h-7 px-2 rounded-md border border-emerald-300 bg-emerald-50 text-emerald-900 font-semibold text-[11px]"
                        >
                          <option value="">Load Saved Site ({savedDeliverySites.length})...</option>
                          {savedDeliverySites.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label} — {s.city}
                              {s.state ? `, ${s.state}` : ''}
                            </option>
                          ))}
                        </select>
                      )}
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-blue-800 cursor-pointer bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-md border border-blue-200 select-none transition-colors">
                        <input
                          type="checkbox"
                          checked={sameAsBilling}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setSameAsBilling(checked);
                            if (checked) {
                              setShippingAddress(customerAddress);
                              setShippingCity(customerCity);
                              setShippingState(customerState);
                            }
                          }}
                          className="rounded text-blue-600 focus:ring-blue-500 w-3.5 h-3.5"
                        />
                        <span>Same as billing address</span>
                      </label>
                    </div>

                    {!sameAsBilling ? (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 animate-in fade-in">
                        <div className="sm:col-span-3">
                          <label className="font-semibold text-slate-600 text-[11px] block mb-0.5">
                            Site / Delivery Address
                          </label>
                          <input
                            type="text"
                            placeholder="Enter physical site delivery / installation address"
                            className="w-full h-9 px-3 rounded-lg border border-blue-300 bg-blue-50/20 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 text-xs"
                            value={shippingAddress}
                            onChange={(e) => setShippingAddress(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="font-semibold text-slate-600 text-[11px] block mb-0.5">Shipping City</label>
                          <input
                            type="text"
                            placeholder="Delivery City"
                            className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-900 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                            value={shippingCity}
                            onChange={(e) => setShippingCity(e.target.value)}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="font-semibold text-slate-600 text-[11px] block mb-0.5">Shipping State</label>
                          <input
                            type="text"
                            placeholder="Delivery State"
                            className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-900 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                            value={shippingState}
                            onChange={(e) => setShippingState(e.target.value)}
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="font-semibold text-slate-600 text-[11px] block mb-0.5">
                            Ship-To Consignee GSTIN <span className="font-normal text-slate-400">(2026 E-Way Bill Bill-To/Ship-To rule, optional)</span>
                          </label>
                          <input
                            type="text"
                            maxLength={15}
                            placeholder="Optional 15-char Ship-To GSTIN if delivery party differs from buyer"
                            className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono uppercase text-slate-900 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                            value={shipToGstin}
                            onChange={(e) => setShipToGstin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15))}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="p-2.5 bg-slate-50 rounded-lg border border-dashed border-slate-200 text-slate-600 text-xs flex items-center justify-between">
                        <span className="truncate">
                          Delivery Site:{' '}
                          <strong className="text-slate-800">
                            {[customerAddress || 'Billing Address', customerCity, customerState].filter(Boolean).join(', ')}
                          </strong>
                        </span>
                        <span className="text-[10px] bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded shrink-0 ml-2">
                          Same as Billing
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Right 4 Cols: Dispatch & Statutory Compliance Card + Proceed CTA */}
            <div className="lg:col-span-4 flex flex-col gap-5">
              <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-5 flex flex-col gap-3.5 text-xs">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-blue-700" />
                    <h3 className="text-sm font-bold text-slate-900">Invoice &amp; GST Dispatch Info</h3>
                  </div>
                  <span className="font-mono text-[11px] font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                    HSN {hsnCode}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-[11px] text-slate-500 uppercase font-bold block mb-0.5">Tax Invoice No.</span>
                    <div className="h-9 px-3 rounded-lg bg-blue-50 border border-blue-200 flex items-center font-mono text-xs font-bold text-blue-800">
                      {invoiceNumber}
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 uppercase font-bold block mb-0.5">Reverse Charge</label>
                    <select
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      value={reverseCharge ? 'yes' : 'no'}
                      onChange={(e) => setReverseCharge(e.target.value === 'yes')}
                    >
                      <option value="no">No</option>
                      <option value="yes">Yes (RCM)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-slate-500 uppercase font-bold block mb-0.5">Invoice Date</label>
                    <input
                      type="date"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono text-xs text-slate-800 bg-white"
                      value={dateStringToIso(invoiceDate)}
                      onChange={(e) => setInvoiceDate(isoToDisplayDate(e.target.value))}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 uppercase font-bold block mb-0.5">Due Date</label>
                    <input
                      type="date"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono text-xs text-slate-800 bg-white"
                      value={dateStringToIso(dueDate)}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] text-slate-500 uppercase font-bold block mb-0.5">
                    Place of Supply (State &amp; Code)
                  </label>
                  <select
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={activePosValue}
                    onChange={(e) => setPlaceOfSupply(e.target.value)}
                  >
                    <option value="">Select State of Supply...</option>
                    {hasCustomPosOption && <option value={activePosValue}>{activePosValue}</option>}
                    {PLACE_OF_SUPPLY_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.label}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-slate-500 uppercase font-bold block mb-0.5">
                      Vehicle No. {requiresEwayAndVehicle && <span className="text-red-500">*</span>}
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. UP16 AB 1234"
                      className={`w-full h-9 px-2.5 rounded-lg border font-mono text-xs font-bold uppercase text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                        requiresEwayAndVehicle && !vehicleNumber.trim() ? 'border-amber-400 bg-amber-50/40' : 'border-slate-300'
                      }`}
                      value={vehicleNumber}
                      onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 uppercase font-bold block mb-0.5">
                      E-Way Bill {requiresEwayAndVehicle && <span className="text-red-500">* (50k+)</span>}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={12}
                      placeholder="12-digit EWB"
                      className={`w-full h-9 px-2.5 rounded-lg border font-mono text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 ${
                        isEwayFormatInvalid
                          ? 'border-red-500 bg-red-50/40 focus:ring-red-500'
                          : requiresEwayAndVehicle && !cleanEway
                          ? 'border-amber-400 bg-amber-50/40 focus:ring-blue-500'
                          : 'border-slate-300 focus:ring-blue-500'
                      }`}
                      value={eWayBillNumber}
                      onChange={(e) => setEWayBillNumber(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    />
                    {isEwayFormatInvalid && (
                      <span className="text-[10px] font-bold text-red-600 block mt-0.5">
                        Must be 12 digits ({cleanEway.length}/12)
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] text-slate-500 uppercase font-bold block mb-0.5">Distance (km)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="1"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono text-xs font-bold text-slate-800 bg-white"
                      value={eWayBillDistanceKm || ''}
                      onChange={(e) => setEWayBillDistanceKm(parseInt(e.target.value, 10) || 0)}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 uppercase font-bold block mb-0.5">Mode</label>
                    <select
                      className="w-full h-9 px-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 bg-white"
                      value={transportMode}
                      onChange={(e) => setTransportMode(e.target.value as EWayBillTransportMode)}
                    >
                      <option value="Road">Road</option>
                      <option value="Rail">Rail</option>
                      <option value="Air">Air</option>
                      <option value="Ship">Ship</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 uppercase font-bold block mb-0.5">Vehicle Type</label>
                    <select
                      className="w-full h-9 px-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 bg-white"
                      value={vehicleType}
                      onChange={(e) => setVehicleType(e.target.value as EWayBillVehicleType)}
                    >
                      <option value="Regular">Regular</option>
                      <option value="Over Dimensional Cargo">ODC</option>
                    </select>
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setShowTransporterDetails((p) => !p)}
                    className="text-[11px] font-bold text-blue-700 hover:text-blue-900 cursor-pointer"
                  >
                    {showTransporterDetails ? '▾ Hide Transporter / EWB Dispatch Details' : '▸ Add Transporter ID, Delivery Date & Sub-Supply (Optional)'}
                  </button>
                  {showTransporterDetails && (
                    <div className="grid grid-cols-2 gap-2 mt-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <input
                        type="text"
                        maxLength={15}
                        placeholder="Transporter GSTIN / ID"
                        className="h-8 px-2 rounded border border-slate-300 font-mono text-[11px] uppercase bg-white"
                        value={transporterId}
                        onChange={(e) => setTransporterId(e.target.value.toUpperCase())}
                      />
                      <input
                        type="text"
                        placeholder="Transporter Name"
                        className="h-8 px-2 rounded border border-slate-300 text-[11px] bg-white"
                        value={transporterName}
                        onChange={(e) => setTransporterName(e.target.value)}
                      />
                      <input
                        type="text"
                        placeholder="LR / GR Doc No."
                        className="h-8 px-2 rounded border border-slate-300 font-mono text-[11px] bg-white"
                        value={transDocNo}
                        onChange={(e) => setTransDocNo(e.target.value)}
                      />
                      <input
                        type="text"
                        placeholder="LR Date (DD MMM YYYY)"
                        className="h-8 px-2 rounded border border-slate-300 font-mono text-[11px] bg-white"
                        value={transDocDate}
                        onChange={(e) => setTransDocDate(e.target.value)}
                      />
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Delivery Date</label>
                        <input
                          type="date"
                          className="w-full h-8 px-2 rounded border border-slate-300 font-mono text-[11px] bg-white"
                          value={deliveryDate ? dateStringToIso(deliveryDate) : ''}
                          onChange={(e) => setDeliveryDate(isoToDisplayDate(e.target.value))}
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">EWB Sub-Supply</label>
                        <select
                          className="w-full h-8 px-2 rounded border border-slate-300 text-[11px] font-semibold bg-white"
                          value={eWayBillSubSupplyType}
                          onChange={(e) => setEWayBillSubSupplyType(e.target.value as EWayBillSubSupplyType)}
                        >
                          <option value="supply">1 - Regular Supply (Sale)</option>
                          <option value="job_work">4 - Job Work</option>
                          <option value="skd_ckd">9 - SKD / CKD / Lots</option>
                          <option value="own_use">5 - For Own Use</option>
                          <option value="export">3 - Export</option>
                          <option value="others">8 - Others</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                {!rule46Check.valid && (
                  <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[10.5px]">
                    <strong>Rule 46 Check:</strong> {rule46Check.warning}
                  </div>
                )}

                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col gap-1 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 font-semibold">Document / Tax Regime:</span>
                    <span className={`font-bold ${taxSnapshot.documentType !== 'tax_invoice' ? 'text-amber-700' : isInterState ? 'text-purple-700' : 'text-emerald-700'}`}>
                      {taxSnapshot.documentType === 'bill_of_supply'
                        ? 'Bill of Supply (Composition / Exempt)'
                        : taxSnapshot.documentType === 'commercial_bill'
                        ? 'Commercial Bill (Non-GST)'
                        : isInterState
                        ? 'Inter-State (IGST)'
                        : 'Intra-State (CGST + SGST)'}
                    </span>
                  </div>
                  <span className="text-[10.5px] text-slate-500">{supplyTreatment.supplyReason}</span>
                </div>
              </div>

              {/* Step 1 Continue CTA Card */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col gap-3">
                {formError && formErrorLocation === 'step1-cta' && (
                  <ErrorAlert message={formError} onDismiss={clearFormError} />
                )}
                {canAccessStep2 ? (
                  <>
                    <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Buyer details verified. Ready for Step 2!</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAttemptStep2('step1-cta')}
                      className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
                    >
                      <span>Proceed to Step 2: Items &amp; Freight</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <>
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 font-medium">
                      Enter <strong>Contact Person Name</strong> and <strong>Mobile Number</strong> (or pick a quote/client) to unlock Step 2 &amp; Step 3.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleAttemptStep2('step1-cta')}
                      className="w-full h-11 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-600 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <Lock className="w-4 h-4" />
                      <span>Enter Buyer Name &amp; Mobile First</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* STEP 2: LINE ITEMS, CUSTOM ADDITIONS & FREIGHT / EXTRA CHARGES           */}
      {/* ========================================================================= */}
      {currentStep === 2 && (
        <div className="max-w-[1520px] w-full mx-auto p-6 flex flex-col gap-6 animate-in fade-in">
          {/* Step 2 Header Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Step 2: Invoice Fabrication Items &amp; Extra Charges</h2>
              <p className="text-xs text-slate-500 mt-1">
                Review imported quotation items, add custom windows/doors or accessories, and include freight or hoisting charges.
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className="h-10 px-4 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Step 1</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!hasItems) {
                    setFormError('Please add at least one line item before proceeding to Step 3.');
                    return;
                  }
                  setFormError(null);
                  setCurrentStep(3);
                }}
                className={`h-10 px-5 rounded-xl font-bold text-xs flex items-center gap-2 shadow-sm transition-all ${
                  hasItems
                    ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <span>Proceed to Step 3: Tax &amp; Finalize</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Full-Width Line Items Table */}
          <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden flex flex-col">
            <div className="p-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-blue-700" />
                <span className="text-sm font-bold text-slate-900">
                  Invoice Fabrication Items ({invoiceItems.length})
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono">
                <span className="px-2.5 py-1 rounded bg-white border border-slate-200 text-slate-700 font-bold">
                  {totalUnits} Units
                </span>
                <span className="px-2.5 py-1 rounded bg-white border border-slate-200 text-slate-700 font-bold">
                  {totalAreaSqFt.toFixed(1)} Sq.Ft
                </span>
                <span className="px-2.5 py-1 rounded bg-blue-50 border border-blue-200 text-blue-800 font-bold">
                  Items Total: {formatINR(itemsSubtotal)}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 font-semibold uppercase text-[11px] border-b border-slate-200">
                    <th className="py-3 px-3 w-8 text-center">#</th>
                    <th className="py-3 px-3">Description &amp; Typology</th>
                    <th className="py-3 px-2 w-24">HSN / SAC</th>
                    <th className="py-3 px-2">Dimensions</th>
                    <th className="py-3 px-2 text-center">Qty</th>
                    <th className="py-3 px-2 text-right">Area (Sq.Ft)</th>
                    <th className="py-3 px-2 text-right">Rate (₹)</th>
                    <th className="py-3 px-2 text-center">Discount</th>
                    <th className="py-3 px-2 text-center">GST Slab &amp; Mode</th>
                    <th className="py-3 px-3 text-right">Line Gross (₹)</th>
                    <th className="py-3 px-2 w-10 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoiceItems.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-10 text-center text-slate-400 text-xs">
                        No invoice items added yet. Use the form below to add a custom window/door item or import a quotation in Step 1.
                      </td>
                    </tr>
                  ) : (
                    invoiceItems.map((item, idx) => (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 px-3 text-center font-mono text-slate-400 font-bold">{idx + 1}</td>
                        <td className="py-2.5 px-2">
                          <input
                            type="text"
                            className="w-full min-w-[170px] h-7 px-2 rounded border border-slate-200 hover:border-slate-300 focus:border-blue-500 bg-white font-semibold text-xs text-slate-900 focus:outline-none"
                            value={item.description}
                            onChange={(e) => handleUpdateItemField(item.id, 'description', e.target.value)}
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            type="text"
                            list="invoice-hsn-suggestions"
                            maxLength={8}
                            placeholder={hsnCode}
                            className="w-22 h-7 px-2 rounded border border-slate-300 bg-white font-mono text-[11px] font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            value={item.hsnCode}
                            onChange={(e) => handleUpdateItemField(item.id, 'hsnCode', e.target.value)}
                            title="Edit HSN/SAC code for this item"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            type="text"
                            className="w-28 h-7 px-2 rounded border border-slate-200 hover:border-slate-300 focus:border-blue-500 bg-white font-mono text-xs text-slate-700 focus:outline-none"
                            value={item.dimensions}
                            onChange={(e) => handleUpdateItemField(item.id, 'dimensions', e.target.value)}
                          />
                        </td>
                        <td className="py-2.5 px-1.5 text-center">
                          <input
                            type="number"
                            inputMode="decimal"
                            min="1"
                            className="w-14 h-7 px-1.5 rounded border border-slate-200 hover:border-slate-300 focus:border-blue-500 bg-white font-mono text-xs font-bold text-slate-800 text-center focus:outline-none"
                            value={item.quantity}
                            onChange={(e) => handleUpdateItemField(item.id, 'quantity', e.target.value)}
                          />
                        </td>
                        <td className="py-2.5 px-1.5 text-right">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.1"
                            min="0"
                            className="w-18 h-7 px-1.5 rounded border border-slate-200 hover:border-slate-300 focus:border-blue-500 bg-white font-mono text-xs text-slate-800 text-right focus:outline-none"
                            value={item.areaSqFt}
                            onChange={(e) => handleUpdateItemField(item.id, 'areaSqFt', e.target.value)}
                          />
                        </td>
                        <td className="py-2.5 px-1.5 text-right">
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            className="w-18 h-7 px-1.5 rounded border border-slate-200 hover:border-slate-300 focus:border-blue-500 bg-white font-mono text-xs text-slate-800 text-right focus:outline-none"
                            value={item.ratePerSqFt}
                            onChange={(e) => handleUpdateItemField(item.id, 'ratePerSqFt', e.target.value)}
                          />
                        </td>
                        <td className="py-2.5 px-1.5">
                          <div className="flex items-center gap-1 justify-center">
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="0.1"
                              placeholder="0"
                              className="w-12 h-7 px-1 rounded border border-slate-200 bg-white font-mono text-[11px] text-right text-slate-800"
                              value={item.discountValue || ''}
                              onChange={(e) => handleUpdateItemField(item.id, 'discountValue', e.target.value)}
                              title="Item-level pre-GST discount"
                            />
                            <select
                              className="h-7 px-1 rounded border border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-700"
                              value={item.discountType}
                              onChange={(e) => handleUpdateItemField(item.id, 'discountType', e.target.value)}
                            >
                              <option value="percent">%</option>
                              <option value="amount">₹</option>
                            </select>
                          </div>
                        </td>
                        <td className="py-2.5 px-1.5">
                          {taxpayerScheme !== 'regular' ? (
                            <span className="inline-block px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-mono text-[10px] font-bold">
                              {taxpayerScheme === 'composition' ? 'Comp (0%)' : 'Non-GST'}
                            </span>
                          ) : (
                            <div className="flex items-center gap-1 justify-center">
                              <select
                                className="h-7 px-1 rounded border border-slate-300 bg-white font-mono text-[11px] font-bold text-slate-800"
                                value={item.taxCategory === 'taxable' ? String(item.gstRate) : item.taxCategory}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  if (v === 'exempt' || v === 'nil' || v === 'non_gst') {
                                    handleUpdateItemField(item.id, 'taxCategory', v);
                                  } else {
                                    handleUpdateItemField(item.id, 'taxCategory', 'taxable');
                                    handleUpdateItemField(item.id, 'gstRate', Number(v));
                                  }
                                }}
                                title="Per-item GST rate / category"
                              >
                                <option value="18">18%</option>
                                <option value="12">12%</option>
                                <option value="5">5%</option>
                                <option value="28">28%</option>
                                <option value="0">0%</option>
                                <option value="exempt">Exempt</option>
                                <option value="nil">Nil</option>
                                <option value="non_gst">Non-GST</option>
                              </select>
                              <select
                                className="h-7 px-1 rounded border border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-700"
                                value={item.taxPricingMode}
                                onChange={(e) => handleUpdateItemField(item.id, 'taxPricingMode', e.target.value)}
                                title="Tax Exclusive (+GST) vs Tax Inclusive (Rate includes GST)"
                              >
                                <option value="exclusive">Excl</option>
                                <option value="inclusive">Incl</option>
                              </select>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-blue-700">
                          {formatINR(item.amount)}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <button
                            onClick={() => setItemToDelete(item)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer transition-colors"
                            type="button"
                            title="Remove Item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <datalist id="invoice-hsn-suggestions">
              {COMMON_HSN_CODES.map((entry) => (
                <option key={entry.code} value={entry.code}>
                  {entry.code} — {entry.label}
                </option>
              ))}
            </datalist>

            {/* Structured Add Line Item Panel (Product Dropdown + 4-Unit Dimensions) */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col gap-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-4">
                  <label className="text-[10.5px] font-bold text-slate-600 uppercase block mb-1">
                    Select Product (From Product Catalog)
                  </label>
                  {(() => {
                    const activeProd = selectedProductId && selectedProductId !== '__custom__'
                      ? rateSheet.find((r) => r.typologyId === selectedProductId)
                      : undefined;
                    return (
                      <button
                        type="button"
                        onClick={() => setIsProductPickerOpen(true)}
                        aria-label="Open product catalog picker"
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:border-blue-400 text-left flex items-center justify-between gap-2 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-xs text-slate-900 truncate">
                            {activeProd
                              ? activeProd.name
                              : selectedProductId === '__custom__'
                              ? '✎ Custom / Manual Item'
                              : '-- Select Product or Custom --'}
                          </div>
                          {activeProd && (
                            <div className="text-[10px] font-mono text-slate-500 truncate">
                              {activeProd.sku ? `${activeProd.sku} • ` : ''}₹{activeProd.baseRatePerSqFt}/
                              {activeProd.defaultPricingMode === 'fixed_unit' ? activeProd.uqc || 'unit' : 'sq.ft'}
                            </div>
                          )}
                        </div>
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>
                    );
                  })()}
                </div>

                <div className="sm:col-span-6">
                  <label className="text-[10.5px] font-bold text-slate-600 uppercase block mb-1">
                    Item Name / Specification
                  </label>
                  <input
                    type="text"
                    placeholder="Select product above or type custom specification..."
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={newItemDesc}
                    onChange={(e) => setNewItemDesc(e.target.value)}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[10.5px] font-bold text-slate-600 uppercase block mb-1">HSN / SAC</label>
                  <input
                    type="text"
                    list="invoice-hsn-suggestions"
                    maxLength={8}
                    placeholder={hsnCode}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={newItemHsn}
                    onChange={(e) => setNewItemHsn(e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 8))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label className="text-[10.5px] font-bold text-slate-600 uppercase block mb-1">Unit</label>
                  <select
                    className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={newItemUnit}
                    onChange={(e) => {
                      const nextUnit = e.target.value as MeasurementUnit;
                      setNewItemUnit(nextUnit);
                      if (!isManualAreaOverride) {
                        recalcNewItemArea(newItemWidth, newItemHeight, nextUnit, newItemQty, newItemWidthSoot, newItemHeightSoot);
                      }
                    }}
                  >
                    <option value="in">Inches (in)</option>
                    <option value="in-soot">Inches + Soot</option>
                    <option value="soot">Soot (1/8 in)</option>
                    <option value="mm">Millimeters (mm)</option>
                    <option value="cm">Centimeters (cm)</option>
                    <option value="ft">Feet (ft)</option>
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="text-[10.5px] font-bold text-slate-600 uppercase block mb-1">
                    Width × Height ({newItemUnit})
                  </label>
                  <div className="flex items-center gap-1 flex-wrap sm:flex-nowrap">
                    <input
                      type="number"
                      inputMode="decimal"
                      step={newItemUnit === 'mm' || newItemUnit === 'soot' || newItemUnit === 'in-soot' ? '1' : '0.1'}
                      min="0"
                      placeholder={newItemUnit === 'in-soot' ? 'W (in)' : 'Width'}
                      className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-mono text-slate-900"
                      value={newItemWidth}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewItemWidth(val);
                        recalcNewItemArea(val, newItemHeight, newItemUnit, newItemQty, newItemWidthSoot, newItemHeightSoot);
                      }}
                    />
                    {newItemUnit === 'in-soot' && (
                      <input
                        type="number"
                        inputMode="decimal"
                        step="1"
                        min="0"
                        max={SOOT_PER_INCH - 1}
                        placeholder="Soot"
                        title="Width Soot (0-7)"
                        className="w-16 shrink-0 h-9 px-1.5 rounded-lg border border-slate-300 bg-white font-mono text-slate-900"
                        value={newItemWidthSoot}
                        onChange={(e) => {
                          const sVal = e.target.value;
                          setNewItemWidthSoot(sVal);
                          recalcNewItemArea(newItemWidth, newItemHeight, newItemUnit, newItemQty, sVal, newItemHeightSoot);
                        }}
                      />
                    )}
                    <span className="text-slate-400 font-bold">×</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step={newItemUnit === 'mm' || newItemUnit === 'soot' || newItemUnit === 'in-soot' ? '1' : '0.1'}
                      min="0"
                      placeholder={newItemUnit === 'in-soot' ? 'H (in)' : 'Height'}
                      className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-mono text-slate-900"
                      value={newItemHeight}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewItemHeight(val);
                        recalcNewItemArea(newItemWidth, val, newItemUnit, newItemQty, newItemWidthSoot, newItemHeightSoot);
                      }}
                    />
                    {newItemUnit === 'in-soot' && (
                      <input
                        type="number"
                        inputMode="decimal"
                        step="1"
                        min="0"
                        max={SOOT_PER_INCH - 1}
                        placeholder="Soot"
                        title="Height Soot (0-7)"
                        className="w-16 shrink-0 h-9 px-1.5 rounded-lg border border-slate-300 bg-white font-mono text-slate-900"
                        value={newItemHeightSoot}
                        onChange={(e) => {
                          const sVal = e.target.value;
                          setNewItemHeightSoot(sVal);
                          recalcNewItemArea(newItemWidth, newItemHeight, newItemUnit, newItemQty, newItemWidthSoot, sVal);
                        }}
                      />
                    )}
                  </div>
                </div>

                <div className="sm:col-span-1">
                  <label className="text-[10.5px] font-bold text-slate-600 uppercase block mb-1">Qty</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="1"
                    placeholder="Qty"
                    className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-mono text-slate-900"
                    value={newItemQty}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewItemQty(val);
                      if (!isManualAreaOverride) {
                        recalcNewItemArea(newItemWidth, newItemHeight, newItemUnit, val);
                      }
                    }}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[10.5px] font-bold text-slate-600 uppercase block mb-1">
                    {newItemPricingMode === 'fixed_unit' ? `Pricing (Fixed / ${newItemUqc})` : 'Total Sq.Ft'}
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setNewItemPricingMode((m) => (m === 'fixed_unit' ? 'custom_sqft' : 'fixed_unit'))
                      }
                      className="h-9 px-2 rounded-lg border border-slate-300 bg-white text-[10.5px] font-bold text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
                      title="Toggle Per Sq.Ft vs Fixed Unit pricing"
                    >
                      {newItemPricingMode === 'fixed_unit' ? 'Fixed' : 'Sq.Ft'}
                    </button>
                    {newItemPricingMode !== 'fixed_unit' && (
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        placeholder="Auto Sq.Ft"
                        className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-mono text-slate-900"
                        value={newItemArea}
                        onChange={(e) => {
                          setIsManualAreaOverride(true);
                          setNewItemArea(e.target.value);
                        }}
                      />
                    )}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[10.5px] font-bold text-slate-600 uppercase block mb-1">
                    Rate (₹/{newItemPricingMode === 'fixed_unit' ? newItemUqc : 'sq.ft'})
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    placeholder="Rate (₹)"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono text-slate-900"
                    value={newItemRate}
                    onChange={(e) => setNewItemRate(e.target.value)}
                  />
                </div>

                <div className="col-span-2 sm:col-span-2">
                  <button
                    type="button"
                    onClick={handleAddCustomItem}
                    disabled={!newItemDesc.trim()}
                    className={`w-full h-9 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs whitespace-nowrap transition-colors ${
                      newItemDesc.trim()
                        ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Add Item</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Full-Width Additional Charges & Freight Card */}
          <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-amber-600" />
                Additional Charges &amp; Transportation ({extraCharges.length})
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {(() => {
                  const hasTransport = extraCharges.some(
                    (c) => c.label.trim().toLowerCase() === 'transportation / freight'
                  );
                  const hasLoading = extraCharges.some(
                    (c) => c.label.trim().toLowerCase() === 'loading & unloading'
                  );
                  const hasCrane = extraCharges.some(
                    (c) => c.label.trim().toLowerCase() === 'crane / hoisting lifting'
                  );
                  return (
                    <>
                      <button
                        type="button"
                        disabled={hasTransport}
                        onClick={() => handleAddExtraCharge('Transportation / Freight', 1500)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors ${
                          hasTransport
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default'
                            : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200 cursor-pointer'
                        }`}
                      >
                        {hasTransport ? '✓ Transport Added' : '+ Transport (₹1,500)'}
                      </button>
                      <button
                        type="button"
                        disabled={hasLoading}
                        onClick={() => handleAddExtraCharge('Loading & Unloading', 800)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors ${
                          hasLoading
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default'
                            : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200 cursor-pointer'
                        }`}
                      >
                        {hasLoading ? '✓ Loading Added' : '+ Loading (₹800)'}
                      </button>
                      <button
                        type="button"
                        disabled={hasCrane}
                        onClick={() => handleAddExtraCharge('Crane / Hoisting Lifting', 2500)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors ${
                          hasCrane
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default'
                            : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200 cursor-pointer'
                        }`}
                      >
                        {hasCrane ? '✓ Hoisting Added' : '+ Hoisting (₹2,500)'}
                      </button>
                    </>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => setShowAddChargeForm(!showAddChargeForm)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors cursor-pointer"
                >
                  {showAddChargeForm ? 'Cancel' : '+ Custom Fee'}
                </button>
              </div>
            </div>

            {showAddChargeForm && (
              <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-200 flex flex-wrap items-center gap-2.5 text-xs">
                <input
                  type="text"
                  placeholder="Charge description (e.g. Scaffolding, Wall Chipping)..."
                  className="flex-1 min-w-44 h-9 px-3 rounded-lg border border-amber-300 bg-white text-slate-900"
                  value={customChargeLabel}
                  onChange={(e) => setCustomChargeLabel(e.target.value)}
                />
                <div className="relative">
                  <span className="absolute left-2.5 top-2 text-slate-400 font-bold">₹</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    placeholder="Amount"
                    className="w-32 h-9 pl-6 pr-2.5 rounded-lg border border-amber-300 bg-white font-mono font-bold text-slate-900"
                    value={customChargeAmount || ''}
                    onChange={(e) => setCustomChargeAmount(parseFloat(e.target.value) || 0)}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleAddExtraCharge(customChargeLabel, customChargeAmount)}
                  className="h-9 px-4 rounded-lg bg-amber-600 text-white font-bold text-xs hover:bg-amber-700 transition-colors cursor-pointer"
                >
                  Add Charge
                </button>
              </div>
            )}

            {extraCharges.length > 0 ? (
              <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                {extraCharges.map((charge) => (
                  <div key={charge.id} className="py-2.5 px-3.5 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800 flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                      {charge.label}
                    </span>
                    <div className="flex items-center gap-2">
                      {taxpayerScheme === 'regular' && (
                        <select
                          className="h-7 px-1.5 rounded border border-slate-300 bg-white font-mono text-[11px] font-bold text-slate-700"
                          value={
                            charge.taxCategory && charge.taxCategory !== 'taxable'
                              ? charge.taxCategory
                              : String(charge.gstRate !== undefined ? charge.gstRate : gstRate)
                          }
                          onChange={(e) => handleUpdateExtraChargeGst(charge.id, e.target.value)}
                          title="GST slab for this extra charge"
                        >
                          <option value="18">18%</option>
                          <option value="12">12%</option>
                          <option value="5">5%</option>
                          <option value="28">28%</option>
                          <option value="0">0%</option>
                          <option value="exempt">Exempt</option>
                          <option value="nil">Nil</option>
                          <option value="non_gst">Non-GST</option>
                        </select>
                      )}
                      <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-2 h-7">
                        <span className="font-mono text-[11px] text-slate-400">₹</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          className="w-20 font-mono text-xs font-bold text-slate-900 bg-transparent focus:outline-none text-right"
                          value={charge.amount || ''}
                          onChange={(e) => handleUpdateExtraChargeAmount(charge.id, parseFloat(e.target.value) || 0)}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveExtraCharge(charge.id)}
                        className="text-slate-400 hover:text-red-600 p-0.5 cursor-pointer"
                        title="Remove charge"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[11px] text-slate-400 italic">
                No additional freight, lifting, or miscellaneous charges added. Click presets above if needed.
              </div>
            )}
          </div>

          {/* Step 2 Bottom Navigation Footer */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setCurrentStep(1)}
              className="h-10 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Step 1: Buyer &amp; Dispatch</span>
            </button>

            <div className="flex items-center gap-4">
              <div className="text-right hidden sm:block">
                <span className="text-[10.5px] text-slate-500 uppercase font-bold block">Taxable Subtotal</span>
                <span className="font-mono text-sm font-bold text-slate-900">{formatINR(subtotal)}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!hasItems) {
                    reportFormError('Please add at least one line item before proceeding to Step 3.', 'step2-footer');
                    return;
                  }
                  clearFormError();
                  setCurrentStep(3);
                }}
                className={`h-11 px-6 rounded-xl font-bold text-sm flex items-center gap-2 shadow-md transition-all ${
                  hasItems
                    ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                    : 'bg-slate-200 text-slate-500 cursor-pointer'
                }`}
              >
                <span>Proceed to Step 3: GST Review &amp; Issue Bill</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
          {formError && formErrorLocation === 'step2-footer' && (
            <ErrorAlert message={formError} onDismiss={clearFormError} />
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* STEP 3: REVIEW, GST SUMMARY, ADVANCE RECEIPT & FINALIZATION              */}
      {/* ========================================================================= */}
      {currentStep === 3 && (
        <div className="max-w-[1520px] w-full mx-auto p-6 flex flex-col gap-6 animate-in fade-in">
          {/* Step 3 Header */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Step 3: Review GST Tax, Advance Payment &amp; Finalize</h2>
              <p className="text-xs text-slate-500 mt-1">
                Verify Place of Supply, statutory declaration, amount in words, and advance receipt before issuing the official Tax Invoice.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCurrentStep(2)}
              className="h-10 px-4 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Step 2: Items</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 Cols: Compliance Review, Dispatch Snapshot & Notes */}
            <div className="lg:col-span-7 flex flex-col gap-5">
              {/* Buyer & Statutory Dispatch Snapshot */}
              <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-5 flex flex-col gap-4 text-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <Building className="w-4 h-4 text-blue-700" />
                    <h3 className="text-sm font-bold text-slate-900">Buyer &amp; Statutory Dispatch Summary</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCurrentStep(1)}
                    className="text-xs font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    Edit Details →
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">Billed To / Buyer</span>
                    <div className="font-bold text-sm text-slate-900">{companyName || customerName}</div>
                    {companyName && <div className="text-slate-600 font-medium">Attn: {customerName}</div>}
                    <div className="font-mono text-slate-600 flex items-center gap-1">
                      <Phone className="w-3 h-3 text-emerald-600" />
                      <span>{customerMobile}</span>
                    </div>
                    <div className="text-slate-600 flex items-start gap-1">
                      <MapPin className="w-3 h-3 text-slate-400 mt-0.5 shrink-0" />
                      <span>{[customerAddress, customerCity, customerState].filter(Boolean).join(', ')}</span>
                    </div>
                    <div className="font-mono font-bold text-blue-800 pt-1">
                      GSTIN: {gstinInput || 'Unregistered Consumer'}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 font-mono">
                    <span className="text-[10px] font-sans font-bold uppercase text-slate-400 block">
                      GST Compliance &amp; Dispatch
                    </span>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">Tax Invoice No.:</span>
                      <strong className="text-blue-700">{invoiceNumber}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">Invoice / Due:</span>
                      <strong className="text-slate-900">{invoiceDate} • {dueDate}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">Place of Supply:</span>
                      <strong className="text-slate-900">{resolvedPlaceOfSupply || 'N/A'}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">Vehicle No.:</span>
                      <strong className="text-slate-900">{vehicleNumber || '—'}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">E-Way Bill No.:</span>
                      <strong className="text-slate-900">{eWayBillNumber || '—'}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">Reverse Charge:</span>
                      <strong className="text-slate-900">{reverseCharge ? 'Yes (RCM)' : 'No'}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">HSN / SAC:</span>
                      <strong className="text-slate-900 text-right">{hsnSummaryLabel}</strong>
                    </div>
                  </div>
                </div>

                {/* Compact Items Summary Strip */}
                <div className="p-3 rounded-xl bg-blue-50/50 border border-blue-200/70 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">
                    Fabrication Schedule: <strong>{invoiceItems.length} Line Items</strong> ({totalUnits} Units •{' '}
                    {totalAreaSqFt.toFixed(1)} Sq.Ft)
                    {extraCharges.length > 0 && ` + ${extraCharges.length} Extra Charge(s)`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCurrentStep(2)}
                    className="text-xs font-bold text-blue-700 hover:text-blue-900 cursor-pointer"
                  >
                    Edit Items →
                  </button>
                </div>
              </div>

              {/* SaaS E-Invoicing (IRN / Signed QR / NIC JSON) Card — Hidden in Quick Mode */}
              {workspaceMode !== 'quick' &&
                !eInvoiceEnabled &&
                taxSnapshot.documentType === 'tax_invoice' &&
                (gstinInput.trim().length === 15 ||
                  resolvedCustomerType === 'sez' ||
                  resolvedCustomerType === 'export') && (
                  <div className="bg-slate-50 rounded-xl border border-slate-200 px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-slate-600">
                      <strong className="text-slate-800">E-Invoicing (IRN):</strong> Currently <strong>Disabled</strong> in{' '}
                      <span className="font-semibold">Settings → Invoice &amp; GST</span>. Enable Voluntary or Mandatory mode if your GSTIN uses IRP.
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const draftInv = buildDraftInvoiceForEwb();
                        const check = validateEInvoiceReadiness(draftInv, businessProfile);
                        if (!check.valid) {
                          setEInvFeedback({ type: 'error', text: check.errors[0] });
                          return;
                        }
                        downloadNicEInvoiceJson(draftInv, businessProfile, { gstRate, defaultHsn: hsnCode });
                        setEInvFeedback({
                          type: check.warnings.length > 0 ? 'info' : 'success',
                          text:
                            check.warnings[0] ||
                            'Downloaded NIC e-Invoice JSON (v1.1) for upload on einvoice1.gst.gov.in.',
                        });
                      }}
                      className="h-7 px-2.5 rounded-lg bg-white hover:bg-blue-50 border border-slate-300 text-slate-700 font-bold text-[11px] cursor-pointer shrink-0"
                    >
                      Download NIC e-Invoice JSON
                    </button>
                    {eInvFeedback && (
                      <div className="w-full text-[11px] text-amber-800 pt-1">{eInvFeedback.text}</div>
                    )}
                  </div>
                )}

              {workspaceMode !== 'quick' && eInvoiceEnabled && !eInvoiceCheck.applicable && (
                <div className="bg-slate-50 rounded-xl border border-slate-200 px-3.5 py-2.5 text-[11px] text-slate-600 flex items-center justify-between gap-2">
                  <span>
                    <strong className="text-slate-800">E-Invoicing Auto-Skipped:</strong> {eInvoiceCheck.reason}
                  </span>
                  <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-200 text-slate-700 shrink-0">
                    Not Applicable
                  </span>
                </div>
              )}

              {workspaceMode !== 'quick' && eInvoiceCheck.applicable && (
                <div className="bg-white rounded-2xl shadow-xs border border-blue-200 p-4 text-xs flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800 uppercase tracking-wide">
                        E-Invoicing (IRN / IRP Reference)
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {eInvoiceConfig.mode === 'mandatory' ? 'Mandatory (₹5 Cr+)' : 'Voluntary Mode'}
                        {eInvoiceCheck.enforcement === 'strict' ? ' • Strict' : ' • Flexible'}
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                        irnInput.trim()
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                      }`}
                    >
                      {irnInput.trim() ? 'IRN Recorded' : 'Pending IRP Registration'}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-600">{eInvoiceCheck.reason}</p>

                  <input
                    ref={irnInputRef}
                    type="text"
                    placeholder="64-character IRP Invoice Reference Number (IRN) — leave blank until generated on IRP"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 font-mono text-[11px] uppercase bg-white text-slate-900"
                    value={irnInput}
                    onChange={(e) => setIrnInput(e.target.value.toUpperCase().replace(/[^A-F0-9]/g, '').slice(0, 64))}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Ack No."
                      className="h-8 px-2.5 rounded-lg border border-slate-300 font-mono text-[11px] bg-white text-slate-900"
                      value={ackNoInput}
                      onChange={(e) => setAckNoInput(e.target.value)}
                    />
                    <input
                      type="text"
                      placeholder="Ack Date (DD-MM-YYYY)"
                      className="h-8 px-2.5 rounded-lg border border-slate-300 font-mono text-[11px] bg-white text-slate-900"
                      value={ackDateInput}
                      onChange={(e) => setAckDateInput(e.target.value)}
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Optional IRP SignedQRCode string (renders official statutory QR on printed Tax Invoice)"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 font-mono text-[10.5px] bg-white text-slate-900"
                    value={signedQrInput}
                    onChange={(e) => setSignedQrInput(e.target.value)}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        const draftInv = buildDraftInvoiceForEwb();
                        const check = validateEInvoiceReadiness(draftInv, businessProfile);
                        if (!check.valid) {
                          setEInvFeedback({ type: 'error', text: check.errors[0] });
                          return;
                        }
                        downloadNicEInvoiceJson(draftInv, businessProfile, { gstRate, defaultHsn: hsnCode });
                        setEInvFeedback({
                          type: check.warnings.length > 0 ? 'info' : 'success',
                          text:
                            check.warnings[0] ||
                            'Downloaded NIC e-Invoice JSON (v1.1) for upload on einvoice1.gst.gov.in.',
                        });
                      }}
                      className="h-8 px-3 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 font-bold text-[11px] cursor-pointer"
                    >
                      Download NIC e-Invoice JSON (v1.1)
                    </button>
                    <a
                      href="https://einvoice1.gst.gov.in/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-blue-700 hover:underline"
                    >
                      Open IRP Portal ↗
                    </a>
                  </div>
                  {eInvFeedback && (
                    <div
                      className={`text-[11px] px-2.5 py-1.5 rounded-lg border ${
                        eInvFeedback.type === 'error'
                          ? 'bg-red-50 border-red-200 text-red-800'
                          : eInvFeedback.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      {eInvFeedback.text}
                    </div>
                  )}
                </div>
              )}

              {/* Invoice Notes & Special Terms Card */}
              <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-5 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-blue-600" />
                    Invoice Notes &amp; Special Terms
                  </span>
                  <span className="text-[11px] text-slate-400">Printed on official Tax Invoice &amp; Customer records</span>
                </div>
                <textarea
                  rows={3}
                  placeholder="Enter special warranty, site installation terms, glass delivery notes, or payment instructions..."
                  className="w-full text-xs font-mono rounded-xl border border-slate-200 p-3 bg-slate-50/50 text-slate-900 focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors placeholder:text-slate-400 font-normal resize-y"
                  value={invoiceNotes}
                  onChange={(e) => setInvoiceNotes(e.target.value)}
                />
              </div>

              {/* Statutory Declaration Card */}
              {invoiceSettings?.declaration && (
                <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-4 text-xs text-slate-600">
                  <span className="font-bold text-[11px] uppercase text-slate-500 block mb-1">
                    Statutory Invoice Declaration
                  </span>
                  <p className="text-slate-700 leading-relaxed">{invoiceSettings.declaration}</p>
                </div>
              )}
            </div>

            {/* Right 5 Cols: GST Tax Card + Advance Payment + Finalize Buttons */}
            <div className="lg:col-span-5 flex flex-col gap-5">
              <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-5 flex flex-col gap-4 text-xs font-mono">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 font-sans">
                  <div className="flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-emerald-700" />
                    <h3 className="text-sm font-bold text-slate-900">
                      {taxSnapshot.documentType === 'bill_of_supply'
                        ? 'Bill of Supply Summary'
                        : taxSnapshot.documentType === 'commercial_bill'
                        ? 'Commercial Bill Summary'
                        : 'Multi-Rate GST & Settlement Ledger'}
                    </h3>
                  </div>
                </div>

                {/* Plain-language Place of Supply explanation */}
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 font-sans text-[11px] text-slate-700">
                  {supplyTreatment.supplyReason}
                </div>

                <div className="flex justify-between items-center text-slate-700">
                  <span className="font-sans font-semibold">Items Gross Subtotal:</span>
                  <span className="font-bold text-slate-900">{formatINR(itemsSubtotal)}</span>
                </div>

                {taxSnapshot.itemDiscountTotal > 0 && (
                  <div className="flex justify-between items-center text-rose-700">
                    <span className="font-sans font-semibold">Item-Level Discounts:</span>
                    <span className="font-bold">-{formatINR(taxSnapshot.itemDiscountTotal)}</span>
                  </div>
                )}

                {extraCharges.length > 0 && (
                  <div className="space-y-1 py-1.5 border-t border-dashed border-slate-200">
                    {extraCharges.map((c) => (
                      <div key={c.id} className="flex justify-between items-center text-slate-600">
                        <span className="font-sans text-[11px] text-amber-800">+ {c.label}:</span>
                        <span className="font-bold text-amber-900">₹{(Number(c.amount) || 0).toLocaleString('en-IN')}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Bill-Level Discount */}
                <div className="flex flex-wrap items-center justify-between gap-2 py-2 border-y border-dashed border-slate-200 font-sans">
                  <span className="text-slate-700 font-semibold">Bill-Level Discount:</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.1"
                      placeholder="0"
                      className="w-20 h-7 px-2 rounded border border-slate-300 font-mono text-xs text-right font-bold text-slate-900 bg-white"
                      value={billDiscountValue || ''}
                      onChange={(e) => setBillDiscountValue(Math.max(0, parseFloat(e.target.value) || 0))}
                    />
                    <select
                      className="h-7 px-1.5 rounded border border-slate-300 text-[11px] font-bold bg-white"
                      value={billDiscountType}
                      onChange={(e) => setBillDiscountType(e.target.value as DiscountType)}
                    >
                      <option value="percent">% Off</option>
                      <option value="amount">₹ Flat</option>
                    </select>
                  </div>
                </div>

                {taxSnapshot.billDiscountAmount > 0 && (
                  <div className="flex justify-between items-center text-rose-700">
                    <span className="font-sans font-semibold">Allocated Bill Discount (Pre-GST):</span>
                    <span className="font-bold">-{formatINR(taxSnapshot.billDiscountAmount)}</span>
                  </div>
                )}

                <div className="flex justify-between items-center text-slate-800 font-semibold">
                  <span className="font-sans">Net Taxable Value:</span>
                  <span className="font-bold text-slate-900">{formatINR(subtotal)}</span>
                </div>

                {/* Multi-rate GST Slab Breakdown */}
                {taxSnapshot.documentType === 'tax_invoice' && (
                  <div className="space-y-1.5 pt-1 border-t border-slate-100">
                    {taxSnapshot.rateBreakup.map((rb) => (
                      <div key={`${rb.taxCategory}-${rb.gstRate}`} className="flex justify-between items-center text-slate-600 text-[11px]">
                        <span className="font-sans">
                          {rb.taxCategory === 'taxable' ? `${rb.gstRate}% Slab` : `${rb.taxCategory.toUpperCase()} (0%)`} on {formatINR(rb.taxableValue)}:
                        </span>
                        <span>
                          {rb.totalTax > 0
                            ? isInterState
                              ? `IGST ${formatINR(rb.igstAmount)}`
                              : `CGST ${formatINR(rb.cgstAmount)} + SGST ${formatINR(rb.sgstAmount)}`
                            : '₹0.00'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-dashed border-slate-200 text-xs">
                  <label className="flex items-center gap-2 font-sans text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoRoundOff}
                      onChange={(e) => setAutoRoundOff(e.target.checked)}
                      className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span>Round Off (Nearest ₹1)</span>
                  </label>
                  <span className="font-mono font-semibold text-slate-700">
                    {autoRoundOff ? formatRoundOff(roundOff) : 'Off'}
                  </span>
                </div>

                <div className="flex justify-between items-center py-2.5 px-3.5 bg-slate-900 text-white rounded-xl text-sm font-bold">
                  <span className="font-sans">
                    {taxSnapshot.documentType === 'bill_of_supply'
                      ? 'GRAND TOTAL (BILL OF SUPPLY):'
                      : taxSnapshot.documentType === 'commercial_bill'
                      ? 'GRAND TOTAL (NON-GST):'
                      : 'GRAND TOTAL (INCL. GST):'}
                  </span>
                  <span className="text-emerald-400 text-base">{formatINR(grandTotal)}</span>
                </div>

                <div className="px-3 py-2.5 bg-slate-50 rounded-xl border border-slate-200 font-sans text-[11px] text-slate-700">
                  <span className="font-bold uppercase text-slate-500 block mb-0.5">Amount Chargeable (in ₹ / Words):</span>
                  <span className="font-semibold text-slate-900">{numberToIndianCurrencyWords(grandTotal)}</span>
                </div>

                {/* Payment Summary / Advance Recording Strip */}
                {isEditMode ? (
                  <div className="p-3.5 bg-emerald-50/70 rounded-xl border border-emerald-200 flex flex-col gap-2 font-sans text-xs">
                    <span className="font-bold text-emerald-900 uppercase tracking-wide flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-emerald-700" />
                      Recorded Payments Preserved ({initialInvoice?.payments.length || 0})
                    </span>
                    <div className="flex justify-between items-center text-slate-700">
                      <span>Advance / Payments Received:</span>
                      <span className="font-mono font-bold text-emerald-800">-{formatINR(existingPaidAmount)}</span>
                    </div>
                    <div className="flex justify-between items-center pt-1.5 border-t border-emerald-200/80 font-mono">
                      <span className="font-sans font-semibold text-slate-800">Updated Balance Due:</span>
                      <span className="text-base font-bold text-amber-800">{formatINR(balanceDue)}</span>
                    </div>
                    <span className="text-[11px] text-emerald-800/80">
                      Existing milestone payments stay intact. Use + Record Pay from Invoices to add/remove payments.
                    </span>
                  </div>
                ) : (
                  <div className="p-3.5 bg-blue-50/70 rounded-xl border border-blue-200 flex flex-col gap-3 font-sans">
                    <span className="text-xs font-bold text-blue-900 uppercase tracking-wide flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-blue-700" />
                      Record Advance Payment with Invoice
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-0.5">Advance Amount (₹)</label>
                        <input
                          ref={advanceInputRef}
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          max={grandTotal}
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono text-sm font-bold text-slate-900 bg-white"
                          value={advanceAmount || ''}
                          placeholder="0.00"
                          onChange={(e) => setAdvanceAmount(parseFloat(e.target.value) || 0)}
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-0.5">Payment Mode</label>
                        <select
                          className="w-full h-9 px-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-800 bg-white"
                          value={paymentMode}
                          onChange={(e) => setPaymentMode(e.target.value as any)}
                        >
                          <option value="UPI">UPI Transfer</option>
                          <option value="NEFT">NEFT / RTGS</option>
                          <option value="Cash">Cash at Workshop</option>
                          <option value="Cheque">Bank Cheque</option>
                          <option value="Card">Debit / Credit Card (POS)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-0.5">UTR / Cheque Ref</label>
                        <input
                          type="text"
                          placeholder="Optional Ref #"
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono text-xs text-slate-800 bg-white"
                          value={transactionRef}
                          onChange={(e) => setTransactionRef(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="flex justify-between items-center pt-2 border-t border-blue-200/60 font-mono text-xs">
                      <span className="text-slate-700 font-medium font-sans">Remaining Balance Due:</span>
                      <span className="text-base font-bold text-amber-800">{formatINR(balanceDue)}</span>
                    </div>
                  </div>
                )}

                {/* Statutory > ₹50,000 Dispatch & 12-Digit EWB Validation Prompt */}
                {(isMissingDispatchDocs || isEwayFormatInvalid) && (
                  <div
                    className={`p-3.5 rounded-xl border flex flex-col gap-2.5 font-sans ${
                      isEwayFormatInvalid
                        ? 'bg-red-50 border-red-300'
                        : 'bg-amber-50 border-amber-300'
                    }`}
                  >
                    <div className={`text-xs font-bold ${isEwayFormatInvalid ? 'text-red-900' : 'text-amber-900'}`}>
                      {isMissingDispatchDocs
                        ? '⚠️ Invoice exceeds ₹50,000 — Vehicle No. & valid 12-digit E-Way Bill No. are required (CGST Rule 138):'
                        : '⚠️ Invalid E-Way Bill No. — must be an exact 12-digit numeric code:'}
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] font-bold text-slate-800 block mb-0.5">
                          Vehicle No. {requiresEwayAndVehicle && <span className="text-red-600">*</span>}
                        </label>
                        <input
                          ref={vehicleNoInputRef}
                          type="text"
                          placeholder="e.g. UP16 AB 1234"
                          className="w-full h-9 px-2.5 rounded-lg border border-amber-400 font-mono text-xs font-bold uppercase text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                          value={vehicleNumber}
                          onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-800 block mb-0.5">
                          E-Way Bill No. {requiresEwayAndVehicle && <span className="text-red-600">*</span>}
                        </label>
                        <input
                          ref={ewayNoInputRef}
                          type="text"
                          inputMode="numeric"
                          maxLength={12}
                          placeholder="12-digit EWB No."
                          className={`w-full h-9 px-2.5 rounded-lg border font-mono text-xs font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 ${
                            isEwayFormatInvalid
                              ? 'border-red-500 focus:ring-red-500'
                              : 'border-amber-400 focus:ring-amber-500'
                          }`}
                          value={eWayBillNumber}
                          onChange={(e) => setEWayBillNumber(e.target.value.replace(/\D/g, '').slice(0, 12))}
                        />
                        {isEwayFormatInvalid && (
                          <span className="text-[10px] font-bold text-red-600 block mt-0.5">
                            Must be 12 digits ({cleanEway.length}/12)
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isGeneratingEwb}
                        onClick={handleStep3GenerateEwb}
                        className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        {isGeneratingEwb ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Truck className="w-3.5 h-3.5" />
                        )}
                        <span>{isGeneratingEwb ? 'Generating...' : '1-Click Generate EWB (API)'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleStep3DownloadEwbJson}
                        className="h-8 px-3 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download NIC JSON</span>
                      </button>
                    </div>

                    {ewbApiFeedback && (
                      <div
                        className={`p-2 rounded-lg text-[11px] font-medium border ${
                          ewbApiFeedback.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : ewbApiFeedback.type === 'error'
                            ? 'bg-red-50 border-red-200 text-red-900'
                            : 'bg-blue-50 border-blue-200 text-blue-900'
                        }`}
                      >
                        {ewbApiFeedback.text}
                      </div>
                    )}
                  </div>
                )}

                {formError && formErrorLocation === 'step3-actions' && (
                  <ErrorAlert message={formError} onDismiss={clearFormError} />
                )}

                {/* Final Action CTA: Save Draft + Issue Official Invoice */}
                <div className="pt-1 flex flex-wrap justify-between items-center gap-2 font-sans">
                  <button
                    type="button"
                    onClick={() => {
                      const previewInv = buildDraftInvoiceForEwb();
                      const html = generateInvoicePrintHtml(
                        previewInv,
                        businessProfile,
                        invoiceSettings?.defaultTemplate || 'standard',
                        {
                          gstRate,
                          hsnCode,
                          declaration: invoiceSettings?.declaration,
                        }
                      );
                      printDocument(
                        html,
                        buildDocumentFilename(
                          previewInv.customer.companyName || previewInv.customer.name,
                          previewInv.invoiceNumber
                        )
                      );
                    }}
                    className="h-10 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-slate-600" />
                    <span>Print</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleGenerateInvoice(true)}
                    disabled={!isCustomerReady || !hasItems || isEwayFormatInvalid}
                    className={`h-10 px-3.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-all ${
                      isCustomerReady && hasItems && !isEwayFormatInvalid
                        ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 cursor-pointer'
                        : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60'
                    }`}
                  >
                    <FileText className="w-4 h-4" />
                    <span>Save Draft</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleGenerateInvoice(false)}
                    disabled={!isInvoiceValid}
                    className={`flex-1 h-10 px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-md ${
                      isInvoiceValid
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-emerald-600/20 active:scale-95 cursor-pointer'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed opacity-60'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
                    <span>
                      {isEditMode
                        ? t('invoiceBuilder.saveIssue')
                        : taxSnapshot.documentType === 'bill_of_supply'
                        ? t('invoiceBuilder.issueBos')
                        : t('invoiceBuilder.issueTax')}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      <ProductCatalogModal
        isOpen={isProductPickerOpen}
        onClose={() => setIsProductPickerOpen(false)}
        rateSheet={rateSheet}
        selectedProductId={selectedProductId}
        onSelectProduct={handleSelectCatalogProduct}
      />
      <ConfirmDialog
        isOpen={Boolean(itemToDelete)}
        onClose={() => setItemToDelete(null)}
        onConfirm={() => {
          if (itemToDelete) {
            handleDeleteItem(itemToDelete.id);
            setItemToDelete(null);
          }
        }}
        title="Delete Invoice Item?"
        message={
          itemToDelete
            ? `Remove "${itemToDelete.description}" (${itemToDelete.quantity} Qty, ${formatINR(itemToDelete.amount)}) from this invoice?`
            : ''
        }
        confirmLabel="Delete Item"
        tone="danger"
      />
    </div>
  );
};
