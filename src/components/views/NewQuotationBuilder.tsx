import React, { useState, useEffect, useRef } from 'react';
import {
  BusinessProfile,
  Customer,
  DiscountType,
  ExtraCharge,
  ItemAccessories,
  MeasurementUnit,
  OpeningDirection,
  OrgRole,
  PricingMode,
  ProductTypologyId,
  ProductTypologyMeta,
  ProfileBrandOption,
  ProfileFoilColor,
  Quotation,
  QuotationItem,
  QuotationStatus,
  RateSheetItem,
  SashPanelType,
  SashSlideDirection,
  SupplyNature,
  TaxCategory,
} from '../../types';
import { PRODUCT_TYPOLOGIES } from '../../data/initialData';
import {
  applyMosquitoMeshToggleToSashes,
  buildDefaultSashDirections,
  buildDefaultSashTypes,
  calculateAreaSqFt,
  calculateItemCost,
  clampSlidingPanelCount,
  fromInches,
  getHardwareCostPerUnit,
  resolveSashDirections,
  resolveSashTypes,
  toInches,
  dateStringToIso,
  isoToDisplayDate,
  calculateValidUntilDate,
} from '../../utils/calculations';
import { ProductSelector } from '../quotation/ProductSelector';
import { ConfigurationForm } from '../quotation/ConfigurationForm';
import { useRegisterBackDismiss } from '../../utils/backNavigation';
import { ParametricElevation } from '../diagram/ParametricElevation';
import { MiniDiagramThumbnail } from '../diagram/MiniDiagramThumbnail';
import { SectionErrorBoundary } from '../common/AppErrorBoundary';
import { LivePricingCard } from '../quotation/LivePricingCard';
import { QuotationTable } from '../quotation/QuotationTable';
import { SummaryBar } from '../quotation/SummaryBar';
import { CustomerModal } from '../modals/CustomerModal';
import { CustomerDetailModal } from '../modals/CustomerDetailModal';
import { CutListModal } from '../modals/CutListModal';
import { PrintQuoteModal } from '../modals/PrintQuoteModal';
import { OcrImportModal } from '../modals/OcrImportModal';
import { VoiceEstimateModal } from '../modals/VoiceEstimateModal';
import { OcrExtractedRow } from '../../services/geminiOcrService';
import { canViewCostAndMargins } from '../../core/tenancy';
import {
  CheckCircle2,
  Send,
  RefreshCw,
  Calendar,
  Clock,
  FileText,
  Users,
  UserPlus,
  UserCheck,
  Search,
  Building,
  Phone,
  MapPin,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  ShieldCheck,
  Check,
  Truck,
  Trash2,
  Tag,
  PlusCircle,
  Package,
  ArrowUpCircle,
  Lock,
  Eye,
  Edit2,
  Camera,
  Mic,
} from 'lucide-react';
import { lookupGstDetails, parseGstinStructure } from '../../utils/gstLookup';
import { formatINR, formatSashMixLabel } from '../../utils/calculations';
import { sanitizePhoneInput, validateIndianMobile } from '../../utils/phoneValidation';
import { findDuplicateCustomer } from '../../utils/customerDedup';
import { focusInvalidField } from '../../utils/formFocus';
import { DuplicateCustomerAlert } from '../common/DuplicateCustomerAlert';
import { ErrorAlert } from '../common/ErrorAlert';
import { useLanguage } from '../../context/LanguageContext';

interface NewQuotationBuilderProps {
  quoteNumber: string;
  quoteDate?: string;
  validUntil?: string;
  customer: Customer;
  allCustomers: Customer[];
  items: QuotationItem[];
  profile: BusinessProfile;
  rateSheet: RateSheetItem[];
  profileBrands?: ProfileBrandOption[];
  defaultProfileBrand?: string;
  defaultColorFoil?: ProfileFoilColor;
  defaultPrintTemplate?: import('../../types').QuotationPrintTemplate;
  gstRate?: number;
  hsnCode?: string;
  orgId?: string;
  orgRole?: OrgRole;
  subscriptionTier?: import('../../types').SubscriptionTier;
  onAddProfileBrand?: (brand: ProfileBrandOption) => void;
  initialStep?: 1 | 2 | 3;
  initialExtraCharges?: ExtraCharge[];
  initialAutoRoundOff?: boolean;
  initialDiscountType?: DiscountType;
  initialDiscountValue?: number;
  initialSupplyNature?: SupplyNature;
  onUpdateCustomer: (customer: Customer) => void;
  onAddNewCustomer: (customer: Customer) => void;
  onUpdateCustomerRecord?: (customer: Customer) => void;
  onDeleteCustomer?: (customerId: string) => void;
  onUpdateItems: (items: QuotationItem[]) => void;
  onUpdateExtraCharges?: (charges: ExtraCharge[]) => void;
  onUpdateQuoteDate?: (date: string) => void;
  onUpdateValidUntil?: (validUntil: string) => void;
  onSaveQuotation?: (
    status?: QuotationStatus,
    customDate?: string,
    customValidUntil?: string,
    extraCharges?: ExtraCharge[],
    autoRoundOff?: boolean,
    taxMeta?: {
      discountType?: DiscountType;
      discountValue?: number;
      supplyNature?: SupplyNature;
    }
  ) => void;
  onSendWhatsApp: () => void;
  onFinalizeInvoice: (targetQuote?: Quotation) => void;
}

/**
 * Maps a sliding track count change to the matching sliding window/door typology
 * so product name, rate-sheet price, and Print/Design CAD stay consistent.
 */
export function resolveSlidingTypologyForTracks(
  currentId: ProductTypologyId | '',
  nextTracks: number
): ProductTypologyId | '' {
  if (
    currentId === '2track-sliding-win' ||
    currentId === '3track-sliding-win' ||
    currentId === '4track-sliding-win'
  ) {
    if (nextTracks === 3) return '3track-sliding-win';
    if (nextTracks === 4) return '4track-sliding-win';
    return '2track-sliding-win';
  }
  if (currentId === '2track-sliding-door' || currentId === '3track-sliding-door') {
    return nextTracks === 3 ? '3track-sliding-door' : '2track-sliding-door';
  }
  return currentId;
}

export const NewQuotationBuilder: React.FC<NewQuotationBuilderProps> = ({
  quoteNumber,
  quoteDate,
  validUntil,
  customer,
  allCustomers,
  items,
  profile,
  rateSheet,
  profileBrands,
  defaultProfileBrand,
  defaultColorFoil,
  defaultPrintTemplate,
  gstRate = 18,
  hsnCode = '39252000',
  orgId,
  orgRole,
  subscriptionTier,
  onAddProfileBrand,
  initialStep = 1,
  initialExtraCharges = [],
  initialAutoRoundOff = true,
  initialDiscountType = 'percent',
  initialDiscountValue = 0,
  initialSupplyNature = 'composite_installation',
  onUpdateCustomer,
  onAddNewCustomer,
  onUpdateCustomerRecord,
  onDeleteCustomer,
  onUpdateItems,
  onUpdateExtraCharges,
  onUpdateQuoteDate,
  onUpdateValidUntil,
  onSaveQuotation,
  onSendWhatsApp,
  onFinalizeInvoice,
}) => {
  // Workflow Step Management (Step 1: Customer Details, Step 2: Product & CAD Studio, Step 3: Review & Finalize)
  const { language, t } = useLanguage();
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(initialStep);
  const [builderError, setBuilderError] = useState<string | null>(null);
  const [builderErrorLocation, setBuilderErrorLocation] = useState<
    'stepper' | 'step1-form' | 'step2-footer' | 'step3-summary'
  >('stepper');
  const [newCustomerSubmitted, setNewCustomerSubmitted] = useState(false);
  const newNameInputRef = useRef<HTMLInputElement>(null);
  const newMobileInputRef = useRef<HTMLInputElement>(null);

  const reportBuilderError = (
    message: string,
    location: 'stepper' | 'step1-form' | 'step2-footer' | 'step3-summary' = 'stepper'
  ) => {
    setBuilderError(message);
    setBuilderErrorLocation(location);
  };

  const clearBuilderError = () => {
    setBuilderError(null);
  };

  // Customer Management Modals (View, Edit, Delete CRUD)
  const [modalCustomer, setModalCustomer] = useState<Customer | null>(null);
  const [modalEditMode, setModalEditMode] = useState<boolean>(false);
  const [customerToDelete, setCustomerToDelete] = useState<Customer | null>(null);

  const handleCustomerUpdated = (updated: Customer) => {
    if (onUpdateCustomerRecord) {
      onUpdateCustomerRecord(updated);
    }
    if (customer && customer.id === updated.id) {
      onUpdateCustomer(updated);
    }
    setModalCustomer(null);
  };

  const handleCustomerDeleted = (id: string) => {
    if (onDeleteCustomer) {
      onDeleteCustomer(id);
    }
    if (customer && customer.id === id) {
      onUpdateCustomer({ id: '', name: '', mobile: '', address: '', city: '' });
    }
    setModalCustomer(null);
    setCustomerToDelete(null);
  };

  // Step access validation flags
  const isCustomerSelected = Boolean(
    customer &&
    customer.id &&
    customer.id.trim() !== '' &&
    customer.name &&
    customer.name.trim() !== '' &&
    customer.mobile &&
    customer.mobile.trim() !== ''
  );
  const hasItems = Boolean(items && items.length > 0);
  const canAccessStep2 = isCustomerSelected;
  const canAccessStep3 = isCustomerSelected && hasItems;

  const prevStepRef = useRef<1 | 2 | 3>(initialStep);
  const isPoppingStepRef = useRef(false);
  const [stepHistory, setStepHistory] = useState<Array<1 | 2 | 3>>([]);

  useEffect(() => {
    if (initialStep) {
      isPoppingStepRef.current = true;
      prevStepRef.current = initialStep;
      setStepHistory([]);
      setCurrentStep(initialStep);
    }
  }, [initialStep]);

  // Scroll to top when entering builder or switching workflow steps, and record forward step history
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

  // Extra charges, discount & supply nature state
  const [extraCharges, setExtraCharges] = useState<ExtraCharge[]>(() => initialExtraCharges || []);
  const [autoRoundOff, setAutoRoundOff] = useState<boolean>(() => initialAutoRoundOff);
  const [billDiscountType, setBillDiscountType] = useState<DiscountType>(() => initialDiscountType);
  const [billDiscountValue, setBillDiscountValue] = useState<number>(() => initialDiscountValue);
  const [supplyNature, setSupplyNature] = useState<SupplyNature>(() => initialSupplyNature);
  const [selectedCatalogMeta, setSelectedCatalogMeta] = useState<RateSheetItem | undefined>(undefined);
  const [fittingRatePerSqFt, setFittingRatePerSqFt] = useState<number>(40);

  useEffect(() => {
    setAutoRoundOff(initialAutoRoundOff);
  }, [initialAutoRoundOff]);
  useEffect(() => {
    setBillDiscountType(initialDiscountType);
  }, [initialDiscountType]);
  useEffect(() => {
    setBillDiscountValue(initialDiscountValue);
  }, [initialDiscountValue]);
  useEffect(() => {
    setSupplyNature(initialSupplyNature);
  }, [initialSupplyNature]);

  // Directly construct full quotation and trigger GST invoice conversion
  const handleFinalizeFromSummary = () => {
    if (!items || items.length === 0) {
      reportBuilderError(
        'Please add at least one window or door to the quotation before creating a GST invoice.',
        'step3-summary'
      );
      return;
    }
    clearBuilderError();
    const currentQuoteObj: Quotation = {
      id: `quo-${quoteNumber}`,
      quoteNumber,
      date: quoteDate || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      validUntil: validUntil || '',
      customer,
      items,
      extraCharges,
      discountType: billDiscountType,
      discountValue: billDiscountValue || undefined,
      supplyNature,
      autoRoundOff,
      status: 'invoiced',
    };
    onFinalizeInvoice(currentQuoteObj);
  };

  useEffect(() => {
    if (initialExtraCharges) {
      setExtraCharges(initialExtraCharges);
    }
  }, [initialExtraCharges]);

  // Step 1: Customer Search & Quick Registration
  const [customerSearch, setCustomerSearch] = useState('');
  const [step1Mode, setStep1Mode] = useState<'existing' | 'new'>('existing');
  const [showAllCustomers, setShowAllCustomers] = useState(false);
  const STEP1_INITIAL_CUSTOMER_LIMIT = 6;

  // New Customer Form States
  const [newName, setNewName] = useState('');
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newCity, setNewCity] = useState(customer.city || profile.city || '');
  const [newStateName, setNewStateName] = useState(profile.state || '');
  const [newGstin, setNewGstin] = useState('');
  const [gstAutoFilled, setGstAutoFilled] = useState(false);
  const [allowSharedMobileSave, setAllowSharedMobileSave] = useState(false);

  const duplicateCustomerMatch = React.useMemo(
    () =>
      step1Mode === 'new'
        ? findDuplicateCustomer(allCustomers, { name: newName, mobile: newMobile, gstin: newGstin })
        : null,
    [step1Mode, allCustomers, newName, newMobile, newGstin]
  );

  useEffect(() => {
    setAllowSharedMobileSave(false);
    setBuilderError(null);
  }, [newName, newMobile, newGstin]);

  const handleNewCustomerGstinChange = (val: string) => {
    const clean = val.toUpperCase().replace(/[^A-Z0-9]/g, '');
    setNewGstin(clean);
    if (clean.length >= 2) {
      const struct = parseGstinStructure(clean);
      if (struct) {
        setNewStateName(struct.stateName);
        if (!newCity) {
          setNewCity(struct.defaultCity);
        }
      }
    }
    const match = lookupGstDetails(clean);
    if (match) {
      setNewCompanyName(match.companyName);
      setNewName(match.name);
      setNewAddress(match.address);
      setNewCity(match.city);
      setNewStateName(match.state);
      setNewMobile(sanitizePhoneInput(match.mobile));
      setGstAutoFilled(true);
    } else {
      setGstAutoFilled(false);
    }
  };

  const handleCreateAndSelectCustomer = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setNewCustomerSubmitted(true);
    if (!newName.trim()) {
      reportBuilderError('Please enter Customer / Contact Person Name.', 'step1-form');
      focusInvalidField(newNameInputRef);
      return;
    }
    const mobileCheck = validateIndianMobile(newMobile);
    if (!mobileCheck.valid) {
      reportBuilderError(
        mobileCheck.error || 'Please enter a valid 10-digit mobile number.',
        'step1-form'
      );
      focusInvalidField(newMobileInputRef);
      return;
    }
    const dupMatch = findDuplicateCustomer(allCustomers, {
      name: newName,
      mobile: mobileCheck.digits,
      gstin: newGstin,
    });
    if (dupMatch?.isExact) {
      reportBuilderError(
        `${dupMatch.message} Click "Use Existing Customer" instead.`,
        'step1-form'
      );
      return;
    }
    if (dupMatch && !dupMatch.isExact && !allowSharedMobileSave) {
      reportBuilderError(
        'This mobile number already belongs to another customer. Use the existing customer or click "Save Separate Record Anyway".',
        'step1-form'
      );
      return;
    }
    setNewCustomerSubmitted(false);
    clearBuilderError();
    const cleanGst = newGstin.trim().toUpperCase();
    const resolvedState = newStateName.trim() || profile.state || '';
    const created: Customer = {
      id: `cust-${Date.now()}`,
      name: newName.trim(),
      companyName: newCompanyName.trim() || undefined,
      mobile: mobileCheck.digits,
      address: newAddress.trim() || [newCity.trim(), resolvedState].filter(Boolean).join(', '),
      city: newCity.trim(),
      state: resolvedState || undefined,
      shippingState: resolvedState || undefined,
      customerType: cleanGst.length === 15 ? 'registered' : 'unregistered',
      gstin: cleanGst || undefined,
    };
    onAddNewCustomer(created);
    onUpdateCustomer(created);
    setAllowSharedMobileSave(false);
    setStep1Mode('existing');
    setNewName('');
    setNewCompanyName('');
    setNewMobile('');
    setNewAddress('');
    setNewGstin('');
    setGstAutoFilled(false);
  };

  // Financial aggregates across entire quotation
  const totalUnits = items.reduce((acc, i) => acc + i.quantity, 0);
  const totalArea = items.reduce((acc, i) => acc + i.totalAreaSqFt, 0);

  let materialBaseTotal = 0;
  let siteFittingTotal = 0;
  let baseItemsSubtotal = 0;

  items.forEach((item) => {
    baseItemsSubtotal += item.itemTotal;
    const fittingRate =
      item.fittingCostPerSqFt !== undefined
        ? item.fittingCostPerSqFt
        : item.accessories.siteFitting
        ? 40
        : 0;
    const itemFitting = item.accessories.siteFitting ? item.totalAreaSqFt * fittingRate : 0;
    siteFittingTotal += itemFitting;
    materialBaseTotal += item.itemTotal - itemFitting;
  });

  const extraChargesTotal = extraCharges.reduce(
    (sum, c) => sum + (Number(c.amount) || 0),
    0
  );

  // Extra charges helpers
  const handleAddExtraCharge = (label = '', amount = 0) => {
    const cleanLabel = label.trim();
    if (
      cleanLabel &&
      extraCharges.some((c) => c.label.trim().toLowerCase() === cleanLabel.toLowerCase())
    ) {
      return;
    }
    const newCharge: ExtraCharge = {
      id: `charge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      amount,
    };
    const updated = [...extraCharges, newCharge];
    setExtraCharges(updated);
    if (onUpdateExtraCharges) onUpdateExtraCharges(updated);
  };

  const handleUpdateExtraCharge = (id: string, field: 'label' | 'amount', value: any) => {
    const updated = extraCharges.map((c) =>
      c.id === id ? { ...c, [field]: field === 'amount' ? Number(value) : value } : c
    );
    setExtraCharges(updated);
    if (onUpdateExtraCharges) onUpdateExtraCharges(updated);
  };

  const handleRemoveExtraCharge = (id: string) => {
    const updated = extraCharges.filter((c) => c.id !== id);
    setExtraCharges(updated);
    if (onUpdateExtraCharges) onUpdateExtraCharges(updated);
  };

  // Global 1-click Waive or Restore Fitting Fee
  const handleToggleWaiveAllFitting = (waive: boolean) => {
    const newRate = waive ? 0 : 40;
    const updatedItems = items.map((item) => {
      if (!item.accessories.siteFitting || item.pricingMode === 'fixed_unit') return item;
      const cost = calculateItemCost(
        item.areaPerUnitSqFt,
        item.quantity,
        item.ratePerSqFt,
        item.hardwareCostPerUnit,
        item.accessories,
        newRate,
        item.pricingMode || 'auto',
        item.fixedUnitPrice
      );
      return {
        ...item,
        fittingCostPerSqFt: newRate,
        subtotal: cost.subtotal,
        gstAmount: cost.gstAmount,
        itemTotal: cost.subtotal,
      };
    });
    onUpdateItems(updatedItems);
  };

  // Filter existing customers by search query, keeping currently selected customer first
  const filteredCustomers = React.useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const matches = allCustomers.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.companyName && c.companyName.toLowerCase().includes(q)) ||
        c.mobile.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        (c.gstin && c.gstin.toLowerCase().includes(q))
      );
    });
    if (q || !customer?.id) return matches;
    return [...matches].sort((a, b) => {
      if (a.id === customer.id && b.id !== customer.id) return -1;
      if (b.id === customer.id && a.id !== customer.id) return 1;
      return 0;
    });
  }, [allCustomers, customerSearch, customer?.id]);

  const visibleCustomers = React.useMemo(() => {
    if (customerSearch.trim() || showAllCustomers) {
      return filteredCustomers;
    }
    return filteredCustomers.slice(0, STEP1_INITIAL_CUSTOMER_LIMIT);
  }, [filteredCustomers, customerSearch, showAllCustomers]);

  const hiddenCustomerCount = Math.max(0, filteredCustomers.length - visibleCustomers.length);

  // Quotation Dates
  const [currentQuoteDate, setCurrentQuoteDate] = useState<string>(() => {
    return quoteDate || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  });

  const [currentValidUntil, setCurrentValidUntil] = useState<string>(() => {
    return validUntil || calculateValidUntilDate(currentQuoteDate, 30);
  });

  const [validityDays, setValidityDays] = useState<number>(30);

  // Date input refs for opening calendar picker
  const topQuoteDateRef = useRef<HTMLInputElement>(null);
  const topValidUptoRef = useRef<HTMLInputElement>(null);
  const mobileQuoteDateRef = useRef<HTMLInputElement>(null);
  const mobileValidUptoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (quoteDate) setCurrentQuoteDate(quoteDate);
  }, [quoteDate]);

  useEffect(() => {
    if (validUntil) setCurrentValidUntil(validUntil);
  }, [validUntil]);

  // Modal states
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [isCutListOpen, setIsCutListOpen] = useState(false);
  const [isPrintQuoteOpen, setIsPrintQuoteOpen] = useState(false);
  const [isOcrOpen, setIsOcrOpen] = useState(false);
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);

  useRegisterBackDismiss(isOcrOpen, () => setIsOcrOpen(false));
  useRegisterBackDismiss(isVoiceOpen, () => setIsVoiceOpen(false));
  useRegisterBackDismiss(isPrintQuoteOpen, () => setIsPrintQuoteOpen(false));
  useRegisterBackDismiss(isCutListOpen, () => setIsCutListOpen(false));
  useRegisterBackDismiss(isCustomerModalOpen, () => setIsCustomerModalOpen(false));
  useRegisterBackDismiss(Boolean(modalCustomer), () => setModalCustomer(null));
  useRegisterBackDismiss(Boolean(customerToDelete), () => setCustomerToDelete(null));

  // Active Item Configuration States (start blank so user explicitly selects product & enters dimensions)
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [typologyId, setTypologyId] = useState<ProductTypologyId | ''>('');
  const [productName, setProductName] = useState('');
  const [locationTag, setLocationTag] = useState('');
  const [unit, setUnit] = useState<MeasurementUnit>('in');
  const [rawWidth, setRawWidth] = useState<number>(0);
  const [rawHeight, setRawHeight] = useState<number>(0);
  const [rawWidthSoot, setRawWidthSoot] = useState<number>(0);
  const [rawHeightSoot, setRawHeightSoot] = useState<number>(0);
  const [quantity, setQuantity] = useState<number>(0);

  const [glassPackage, setGlassPackage] = useState<string>('5mm Clear Float (Toughened)');
  const [profileBrand, setProfileBrand] = useState<string>(defaultProfileBrand || 'Kommerling White (High Gloss)');
  const [colorFoil, setColorFoil] = useState<ProfileFoilColor>(defaultColorFoil || 'white');

  const [accessories, setAccessories] = useState<ItemAccessories>({
    heavyDutyRollers: true,
    crescentLock: true,
    mosquitoMesh: false,
    siteFitting: true,
    steelReinforcement: true,
    georgianBars: false,
    exhaustFanCutout: false,
  });

  const [trackCount, setTrackCount] = useState<number>(2);
  const [panelCount, setPanelCount] = useState<number>(2);
  const [sashTypes, setSashTypes] = useState<SashPanelType[]>([]);
  const lastMeshIndicesRef = React.useRef<number[]>([]);
  const [sashDirections, setSashDirections] = useState<SashSlideDirection[]>([]);
  const [selectedPanelIndex, setSelectedPanelIndex] = useState<number>(0);
  const [openingDirection, setOpeningDirection] = useState<OpeningDirection>('slide-left');
  const [pricingMode, setPricingMode] = useState<PricingMode>('auto');
  const [customRatePerSqFt, setCustomRatePerSqFt] = useState<number>(420);
  const [fixedUnitPrice, setFixedUnitPrice] = useState<number>(10000);

  // Find base rate from active rate sheet
  const activeRateItem = rateSheet.find((r) => r.typologyId === typologyId);
  const sheetRatePerSqFt = activeRateItem ? activeRateItem.baseRatePerSqFt : 420;
  const baseRatePerSqFt = pricingMode === 'custom_sqft' ? customRatePerSqFt : sheetRatePerSqFt;

  // Real-time dimensional calculations
  const widthInInches = toInches(rawWidth, unit, rawWidthSoot);
  const heightInInches = toInches(rawHeight, unit, rawHeightSoot);
  const areaPerUnitSqFt = calculateAreaSqFt(widthInInches, heightInInches);
  const totalAreaSqFt = Math.round(areaPerUnitSqFt * quantity * 100) / 100;

  // Real-time pricing calculations
  const hardwareCostPerUnit = getHardwareCostPerUnit(accessories);
  const costBreakdown = calculateItemCost(
    areaPerUnitSqFt,
    quantity,
    baseRatePerSqFt,
    hardwareCostPerUnit,
    accessories,
    accessories.siteFitting ? fittingRatePerSqFt : 0,
    pricingMode,
    fixedUnitPrice
  );

  const handleChangePricingMode = (nextMode: PricingMode) => {
    if (nextMode === 'custom_sqft' && pricingMode === 'auto') {
      setCustomRatePerSqFt(sheetRatePerSqFt);
    } else if (nextMode === 'fixed_unit' && pricingMode !== 'fixed_unit') {
      const currentPerUnit = Math.round((costBreakdown.subtotal / (quantity || 1)) * 100) / 100;
      setFixedUnitPrice(currentPerUnit > 0 ? currentPerUnit : Math.round(areaPerUnitSqFt * baseRatePerSqFt));
    }
    setPricingMode(nextMode);
  };

  // Keyboard shortcut Ctrl+Enter to quickly add item
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleAddOrUpdateItem();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    editingItemId,
    typologyId,
    productName,
    locationTag,
    rawWidth,
    rawHeight,
    rawWidthSoot,
    rawHeightSoot,
    unit,
    quantity,
    glassPackage,
    profileBrand,
    colorFoil,
    accessories,
    trackCount,
    panelCount,
    openingDirection,
    costBreakdown,
  ]);

  const handleSelectTypology = (typ: ProductTypologyMeta, catalogItem?: RateSheetItem) => {
    const nextDir: OpeningDirection = typ.isOpenable ? 'swing-right' : typ.isSliding ? 'slide-left' : 'fixed';
    setTypologyId(typ.id);
    setProductName(typ.name);
    setTrackCount(typ.defaultTracks);
    const nextPanels = typ.isSliding
      ? clampSlidingPanelCount(typ.defaultTracks, typ.defaultPanels)
      : typ.defaultPanels;
    setPanelCount(nextPanels);
    setSashTypes(
      typ.isSliding
        ? buildDefaultSashTypes(nextPanels, typ.id, accessories.mosquitoMesh, nextDir)
        : []
    );
    setSashDirections(typ.isSliding ? buildDefaultSashDirections(nextPanels, nextDir) : []);
    lastMeshIndicesRef.current = [];
    setSelectedPanelIndex(0);
    setSelectedCatalogMeta(catalogItem);
    const typRate = catalogItem?.baseRatePerSqFt ?? rateSheet.find((r) => r.typologyId === typ.id)?.baseRatePerSqFt ?? typ.baseRatePerSqFt;
    setCustomRatePerSqFt(typRate);
    if (!editingItemId) {
      if (catalogItem?.defaultPricingMode === 'fixed_unit') {
        setPricingMode('fixed_unit');
        setFixedUnitPrice(typRate);
      } else {
        setPricingMode(catalogItem?.defaultPricingMode || 'auto');
      }
    }

    // Default opening direction based on typology (leave dimensions & qty untouched for explicit entry)
    setOpeningDirection(nextDir);
  };

  const handleDeselectTypology = () => {
    setTypologyId('');
    setProductName('');
    setSashTypes([]);
    setSashDirections([]);
    lastMeshIndicesRef.current = [];
    setSelectedCatalogMeta(undefined);
  };

  const handleUpdateTrackCount = (nextTracks: number) => {
    if (typologyId === 'fixed-sliding-door') {
      const clampedPanels = clampSlidingPanelCount(2, panelCount);
      setTrackCount(2);
      setPanelCount(clampedPanels);
      setSashTypes((prev) =>
        resolveSashTypes(clampedPanels, typologyId, accessories.mosquitoMesh, openingDirection, prev)
      );
      setSashDirections((prev) => resolveSashDirections(clampedPanels, openingDirection, prev));
      setSelectedPanelIndex((prev) => Math.min(clampedPanels - 1, Math.max(0, prev)));
      return;
    }

    const targetTypologyId = resolveSlidingTypologyForTracks(typologyId, nextTracks);
    if (targetTypologyId && targetTypologyId !== typologyId) {
      const targetMeta = PRODUCT_TYPOLOGIES.find((t) => t.id === targetTypologyId);
      const targetCatalog = rateSheet.find((r) => r.typologyId === targetTypologyId);
      if (targetMeta) {
        const nextPanels = clampSlidingPanelCount(targetMeta.defaultTracks, targetMeta.defaultPanels);
        setTypologyId(targetMeta.id);
        setProductName(targetCatalog?.name || targetMeta.name);
        setSelectedCatalogMeta(targetCatalog);
        setTrackCount(targetMeta.defaultTracks);
        setPanelCount(nextPanels);
        setSashTypes(
          buildDefaultSashTypes(nextPanels, targetMeta.id, accessories.mosquitoMesh, openingDirection)
        );
        setSashDirections(buildDefaultSashDirections(nextPanels, openingDirection));
        setSelectedPanelIndex(0);
        const typRate = targetCatalog?.baseRatePerSqFt ?? targetMeta.baseRatePerSqFt;
        setCustomRatePerSqFt(typRate);
        if (!editingItemId && pricingMode === 'fixed_unit') {
          setFixedUnitPrice(typRate);
        }
        return;
      }
    }

    const clampedPanels = clampSlidingPanelCount(nextTracks, panelCount);
    setTrackCount(nextTracks);
    setPanelCount(clampedPanels);
    setSashTypes((prev) =>
      resolveSashTypes(clampedPanels, typologyId, accessories.mosquitoMesh, openingDirection, prev)
    );
    setSashDirections((prev) => resolveSashDirections(clampedPanels, openingDirection, prev));
    setSelectedPanelIndex((prev) => Math.min(clampedPanels - 1, Math.max(0, prev)));
  };

  const handleUpdatePanelCount = (nextPanels: number) => {
    const isSlidingItem = typologyId.includes('sliding') && typologyId !== 'combination-win';
    if (isSlidingItem) {
      const effectiveTracks = typologyId === 'fixed-sliding-door' ? 2 : trackCount;
      const clamped = clampSlidingPanelCount(effectiveTracks, nextPanels);
      setPanelCount(clamped);
      setSashTypes((prev) =>
        resolveSashTypes(clamped, typologyId, accessories.mosquitoMesh, openingDirection, prev)
      );
      setSashDirections((prev) => resolveSashDirections(clamped, openingDirection, prev));
      setSelectedPanelIndex((prev) => Math.min(clamped - 1, Math.max(0, prev)));
      return;
    }
    setPanelCount(nextPanels);
  };

  const handleUpdateOpeningDirection = (nextDir: OpeningDirection) => {
    setOpeningDirection(nextDir);
    if (typologyId.includes('sliding') && typologyId !== 'combination-win') {
      setSashDirections(buildDefaultSashDirections(panelCount, nextDir));
    }
  };

  const handleUpdateSashTypes = (nextSashTypes: SashPanelType[]) => {
    setSashTypes(nextSashTypes);
    if (typologyId.includes('sliding') && typologyId !== 'combination-win') {
      const meshIndices = nextSashTypes
        .map((t, idx) => (t === 'mesh' ? idx : -1))
        .filter((idx) => idx >= 0);
      if (meshIndices.length > 0) {
        lastMeshIndicesRef.current = meshIndices;
      }
      const anyMesh = meshIndices.length > 0;
      setAccessories((prev) => (prev.mosquitoMesh === anyMesh ? prev : { ...prev, mosquitoMesh: anyMesh }));
    }
  };

  const handleToggleAccessory = (key: keyof ItemAccessories) => {
    const nextValue = !accessories[key];
    setAccessories((prev) => ({ ...prev, [key]: nextValue }));
    if (key === 'mosquitoMesh' && typologyId.includes('sliding') && typologyId !== 'combination-win') {
      setSashTypes((prev) => {
        const current = resolveSashTypes(panelCount, typologyId, !nextValue, openingDirection, prev);
        const res = applyMosquitoMeshToggleToSashes(current, nextValue, lastMeshIndicesRef.current);
        lastMeshIndicesRef.current = res.savedMeshIndices;
        return res.nextSashes;
      });
    }
  };

  const handleAddOrUpdateItem = () => {
    if (!typologyId || widthInInches <= 0 || heightInInches <= 0 || quantity <= 0) return;

    const currentTypology = PRODUCT_TYPOLOGIES.find((t) => t.id === typologyId);
    const catalogDefault = selectedCatalogMeta || rateSheet.find((r) => r.typologyId === typologyId);
    const category = catalogDefault?.category || currentTypology?.category || 'windows';
    const existingItemBeingEdited = editingItemId ? items.find((i) => i.id === editingItemId) : undefined;
    const itemHsn = existingItemBeingEdited?.hsnCode || catalogDefault?.defaultHsnSac || hsnCode;
    const itemTaxCategory: TaxCategory =
      existingItemBeingEdited?.taxCategory ||
      (profile.taxpayerScheme === 'composition'
        ? 'exempt'
        : profile.taxpayerScheme === 'unregistered'
        ? 'non_gst'
        : catalogDefault?.defaultTaxCategory || 'taxable');
    const itemGstRate =
      existingItemBeingEdited?.gstRate !== undefined
        ? existingItemBeingEdited.gstRate
        : itemTaxCategory === 'taxable'
        ? (catalogDefault?.defaultGstRate ?? gstRate)
        : 0;

    const newItem: QuotationItem = {
      id: editingItemId || `item-${Date.now()}`,
      itemNumber: editingItemId
        ? items.find((i) => i.id === editingItemId)?.itemNumber || items.length + 1
        : items.length + 1,
      name: productName,
      locationTag: locationTag || `${productName} #${items.length + 1}`,
      typologyId,
      category,
      unit,
      rawWidth,
      rawHeight,
      rawWidthSoot: unit === 'in-soot' ? rawWidthSoot : undefined,
      rawHeightSoot: unit === 'in-soot' ? rawHeightSoot : undefined,
      widthInInches,
      heightInInches,
      quantity,
      areaPerUnitSqFt,
      totalAreaSqFt,
      glassPackage,
      profileBrand,
      colorFoil,
      accessories: { ...accessories },
      pricingMode,
      fixedUnitPrice: pricingMode === 'fixed_unit' ? fixedUnitPrice : undefined,
      ratePerSqFt: baseRatePerSqFt,
      hardwareCostPerUnit,
      fittingCostPerSqFt: accessories.siteFitting ? fittingRatePerSqFt : 0,
      meshCostPerSqFt: accessories.mosquitoMesh ? 35 : 0,
      subtotal: costBreakdown.subtotal,
      gstAmount: Math.round(costBreakdown.subtotal * (itemGstRate / 100) * 100) / 100,
      itemTotal: costBreakdown.subtotal,
      trackCount,
      panelCount,
      sashTypes:
        typologyId.includes('sliding') && typologyId !== 'combination-win'
          ? resolveSashTypes(panelCount, typologyId, accessories.mosquitoMesh, openingDirection, sashTypes)
          : undefined,
      sashDirections:
        typologyId.includes('sliding') && typologyId !== 'combination-win'
          ? resolveSashDirections(panelCount, openingDirection, sashDirections)
          : undefined,
      openingDirection,
      profileSeries: '60mm Multi-Chamber Class A',
      reinforcementThickness: '1.2mm GI Galvanized',
      hsnCode: itemHsn,
      gstRate: itemGstRate,
      taxCategory: itemTaxCategory,
      taxPricingMode: existingItemBeingEdited?.taxPricingMode || 'exclusive',
      discountType: existingItemBeingEdited?.discountType || 'percent',
      discountValue: existingItemBeingEdited?.discountValue ?? 0,
      uqc: existingItemBeingEdited?.uqc || catalogDefault?.uqc || (pricingMode === 'fixed_unit' ? 'NOS' : 'SQF'),
    };

    if (editingItemId) {
      onUpdateItems(items.map((i) => (i.id === editingItemId ? newItem : i)));
      setEditingItemId(null);
    } else {
      // Check if an item with exact matching specifications already exists in the quote list
      const existingMatchIndex = items.findIndex((existing) => {
        if (existing.typologyId !== typologyId) return false;
        if (Math.abs(existing.widthInInches - widthInInches) > 0.05) return false;
        if (Math.abs(existing.heightInInches - heightInInches) > 0.05) return false;
        if (existing.profileBrand !== profileBrand) return false;
        if (existing.colorFoil !== colorFoil) return false;
        if (existing.glassPackage !== glassPackage) return false;
        if (existing.trackCount !== trackCount) return false;
        if (existing.panelCount !== panelCount) return false;
        if (JSON.stringify(existing.sashTypes || []) !== JSON.stringify(newItem.sashTypes || [])) return false;
        if (JSON.stringify(existing.sashDirections || []) !== JSON.stringify(newItem.sashDirections || [])) return false;
        if (existing.openingDirection !== openingDirection) return false;
        if ((existing.pricingMode || 'auto') !== pricingMode) return false;
        if (pricingMode === 'custom_sqft' && existing.ratePerSqFt !== baseRatePerSqFt) return false;
        if (pricingMode === 'fixed_unit' && existing.fixedUnitPrice !== fixedUnitPrice) return false;

        // Compare location tags: equal or both are default generic tags
        const tagA = (existing.locationTag || '').trim().toLowerCase();
        const tagB = (locationTag || '').trim().toLowerCase();
        const isGenericA = tagA.startsWith('room window') || tagA.startsWith(existing.name.toLowerCase());
        const isGenericB = tagB.startsWith('room window') || tagB.startsWith(productName.toLowerCase());
        if (tagA !== tagB && !(isGenericA && isGenericB)) {
          return false;
        }

        // Compare accessories
        const a = existing.accessories;
        const b = accessories;
        return (
          a.mosquitoMesh === b.mosquitoMesh &&
          a.heavyDutyRollers === b.heavyDutyRollers &&
          a.crescentLock === b.crescentLock &&
          a.touchLock === b.touchLock &&
          a.frictionStay === b.frictionStay &&
          a.multipointLock === b.multipointLock &&
          a.doorHandleKey === b.doorHandleKey &&
          a.siteFitting === b.siteFitting &&
          a.steelReinforcement === b.steelReinforcement &&
          a.georgianBars === b.georgianBars &&
          a.exhaustFanCutout === b.exhaustFanCutout
        );
      });

      if (existingMatchIndex >= 0) {
        // Exact matching item found! Increase quantity instead of adding duplicate item
        const existing = items[existingMatchIndex];
        const combinedQty = existing.quantity + quantity;
        const combinedArea = Math.round(existing.areaPerUnitSqFt * combinedQty * 100) / 100;
        const combinedCost = calculateItemCost(
          existing.areaPerUnitSqFt,
          combinedQty,
          existing.ratePerSqFt,
          existing.hardwareCostPerUnit,
          existing.accessories,
          existing.fittingCostPerSqFt,
          existing.pricingMode || 'auto',
          existing.fixedUnitPrice
        );

        const updatedExisting: QuotationItem = {
          ...existing,
          quantity: combinedQty,
          totalAreaSqFt: combinedArea,
          subtotal: combinedCost.subtotal,
          gstAmount: combinedCost.gstAmount,
          itemTotal: combinedCost.subtotal,
        };

        const updatedList = items.map((it, idx) => (idx === existingMatchIndex ? updatedExisting : it));
        onUpdateItems(updatedList);
      } else {
        // No match found, add as a new item in the list
        onUpdateItems([...items, newItem]);
      }
    }

    // Reset item inputs for next explicit entry
    setRawWidth(0);
    setRawHeight(0);
    setRawWidthSoot(0);
    setRawHeightSoot(0);
    setQuantity(0);
    setLocationTag('');
    setPricingMode('auto');
  };

  const handleEditItem = (item: QuotationItem) => {
    setEditingItemId(item.id);
    setTypologyId(item.typologyId);
    setProductName(item.name);
    setLocationTag(item.locationTag);
    setUnit(item.unit);
    setRawWidth(item.rawWidth);
    setRawHeight(item.rawHeight);
    setRawWidthSoot(item.rawWidthSoot ?? 0);
    setRawHeightSoot(item.rawHeightSoot ?? 0);
    setQuantity(item.quantity);
    setGlassPackage(item.glassPackage);
    setProfileBrand(item.profileBrand);
    setColorFoil(item.colorFoil);
    setAccessories({ ...item.accessories });
    setFittingRatePerSqFt(item.fittingCostPerSqFt !== undefined ? item.fittingCostPerSqFt : 40);
    setTrackCount(item.trackCount || 2);
    setPanelCount(item.panelCount || 2);
    setSashTypes(item.sashTypes ? [...item.sashTypes] : []);
    setSashDirections(item.sashDirections ? [...item.sashDirections] : []);
    setOpeningDirection(item.openingDirection || 'slide-left');
    setPricingMode(item.pricingMode || 'auto');
    setCustomRatePerSqFt(item.ratePerSqFt);
    setFixedUnitPrice(
      item.fixedUnitPrice !== undefined
        ? item.fixedUnitPrice
        : Math.round((item.itemTotal / (item.quantity || 1)) * 100) / 100
    );

    // Smooth scroll to builder top
    window.scrollTo({ top: 180, behavior: 'smooth' });
  };

  const handleUpdateItemPrice = (itemId: string, nextMode: PricingMode, nextValue: number) => {
    const cleanVal = Math.max(0, nextValue);
    onUpdateItems(
      items.map((item) => {
        if (item.id !== itemId) return item;
        const sheetRate = rateSheet.find((r) => r.typologyId === item.typologyId)?.baseRatePerSqFt ?? item.ratePerSqFt;
        const effectiveRate =
          nextMode === 'auto'
            ? sheetRate
            : nextMode === 'custom_sqft'
            ? cleanVal
            : item.ratePerSqFt;
        const fixedVal = nextMode === 'fixed_unit' ? cleanVal : undefined;
        const cost = calculateItemCost(
          item.areaPerUnitSqFt,
          item.quantity,
          effectiveRate,
          item.hardwareCostPerUnit,
          item.accessories,
          item.accessories.siteFitting ? item.fittingCostPerSqFt : 0,
          nextMode,
          fixedVal
        );
        return {
          ...item,
          pricingMode: nextMode,
          ratePerSqFt: effectiveRate,
          fixedUnitPrice: fixedVal,
          subtotal: cost.subtotal,
          gstAmount: cost.gstAmount,
          itemTotal: cost.subtotal,
        };
      })
    );
  };

  const handleDuplicateItem = (item: QuotationItem) => {
    const duplicated: QuotationItem = {
      ...item,
      id: `item-${Date.now()}`,
      itemNumber: items.length + 1,
      locationTag: `${item.locationTag} (Copy)`,
    };
    onUpdateItems([...items, duplicated]);
  };

  const handleDeleteItem = (itemId: string) => {
    onUpdateItems(items.filter((i) => i.id !== itemId));
    if (editingItemId === itemId) {
      setEditingItemId(null);
    }
  };

  const handleUpdateItemTaxAndDiscount = (itemId: string, patch: Partial<QuotationItem>) => {
    onUpdateItems(
      items.map((item) => {
        if (item.id !== itemId) return item;
        const merged = { ...item, ...patch };
        const effRate = merged.taxCategory === 'taxable' || !merged.taxCategory ? (merged.gstRate ?? gstRate) : 0;
        return {
          ...merged,
          gstAmount: Math.round(merged.itemTotal * (effRate / 100) * 100) / 100,
        };
      })
    );
  };

  return (
    <div className="flex flex-col w-full pb-10">
      {/* Mobile-First Clean Quotation Metadata Header (< sm) */}
      <div className="sm:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 py-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded-md border border-blue-200/90 dark:border-blue-800 shrink-0">
              <span className="font-sans text-[9.5px] uppercase tracking-wider font-semibold text-blue-600/80 dark:text-blue-400">
                {language === 'hi' ? 'कोटे. नं.:' : 'Quote No:'}
              </span>
              <span>{quoteNumber}</span>
            </span>
            {isCustomerSelected && (
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                • {customer.name}
              </span>
            )}
          </div>

          {(currentStep > 1 || items.length > 0) && (
            <span className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-md font-mono text-[10.5px] font-bold text-slate-800 dark:text-slate-100 shrink-0">
              <span className={items.length === 0 ? 'text-amber-600 dark:text-amber-400' : 'text-blue-700 dark:text-blue-400'}>
                {items.length}
              </span>
              <span>{items.length === 1 ? 'Item' : 'Items'}</span>
              <span className="text-slate-500 dark:text-slate-400 font-semibold">
                ({totalUnits} {totalUnits === 1 ? 'Unit' : 'Units'})
              </span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-stretch">
          <div
            onClick={() => {
              try {
                mobileQuoteDateRef.current?.showPicker();
              } catch {
                mobileQuoteDateRef.current?.focus();
              }
            }}
            className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 flex flex-col justify-center cursor-pointer active:bg-slate-100 min-w-0"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9px] uppercase tracking-wider font-bold text-slate-400">
                Date
              </span>
              <Calendar className="w-3 h-3 text-blue-600 shrink-0" />
            </div>
            <input
              ref={mobileQuoteDateRef}
              aria-label="Quotation Date"
              type="date"
              value={dateStringToIso(currentQuoteDate)}
              onChange={(e) => {
                const newDisplay = isoToDisplayDate(e.target.value);
                setCurrentQuoteDate(newDisplay);
                if (onUpdateQuoteDate) onUpdateQuoteDate(newDisplay);
                const updatedValid = calculateValidUntilDate(newDisplay, validityDays);
                setCurrentValidUntil(updatedValid);
                if (onUpdateValidUntil) onUpdateValidUntil(updatedValid);
              }}
              onClick={(e) => {
                e.stopPropagation();
                try {
                  e.currentTarget.showPicker();
                } catch {}
              }}
              className="date-input-no-icon bg-transparent text-slate-900 dark:text-slate-100 font-mono font-bold text-[11.5px] leading-tight w-full cursor-pointer focus:outline-none p-0 mt-0.5"
            />
          </div>

          <div
            onClick={() => {
              try {
                mobileValidUptoRef.current?.showPicker();
              } catch {
                mobileValidUptoRef.current?.focus();
              }
            }}
            className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 flex flex-col justify-center cursor-pointer active:bg-slate-100 min-w-0"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9px] uppercase tracking-wider font-bold text-slate-400">
                Valid Upto
              </span>
              <Clock className="w-3 h-3 text-emerald-600 shrink-0" />
            </div>
            <input
              ref={mobileValidUptoRef}
              aria-label="Mobile Valid Upto Date"
              type="date"
              value={dateStringToIso(currentValidUntil)}
              onChange={(e) => {
                const newDisplay = isoToDisplayDate(e.target.value);
                setCurrentValidUntil(newDisplay);
                if (onUpdateValidUntil) onUpdateValidUntil(newDisplay);
              }}
              onClick={(e) => {
                e.stopPropagation();
                try {
                  e.currentTarget.showPicker();
                } catch {}
              }}
              className="date-input-no-icon bg-transparent text-emerald-700 dark:text-emerald-400 font-mono font-bold text-[11.5px] leading-tight w-full cursor-pointer focus:outline-none p-0 mt-0.5"
            />
          </div>

          <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 flex flex-col justify-center shrink-0">
            <span className="text-[9px] uppercase tracking-wider font-bold text-slate-400 leading-none mb-0.5">
              Term
            </span>
            <select
              aria-label="Mobile Quote Validity Duration"
              value={validityDays}
              onChange={(e) => {
                const days = parseInt(e.target.value, 10);
                setValidityDays(days);
                const newValid = calculateValidUntilDate(currentQuoteDate, days);
                setCurrentValidUntil(newValid);
                if (onUpdateValidUntil) onUpdateValidUntil(newValid);
              }}
              className="bg-transparent text-slate-800 dark:text-slate-100 font-mono text-[11.5px] font-bold cursor-pointer focus:outline-none leading-tight p-0"
            >
              <option value={15}>15d</option>
              <option value={30}>30d</option>
              <option value={45}>45d</option>
              <option value={60}>60d</option>
              <option value={90}>90d</option>
            </select>
          </div>
        </div>
      </div>

      {/* Desktop Top Action & Status Ribbon (sm+) */}
      <div className="hidden sm:flex bg-slate-900 text-white px-6 py-2.5 flex-wrap items-center justify-between gap-3 text-xs border-b border-slate-800">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <span
              title="Quotation Number"
              className="inline-flex items-center gap-1 font-mono text-blue-300 font-bold bg-blue-950/90 px-2.5 py-1 rounded-lg border border-blue-700/80 shrink-0"
            >
              <span className="font-sans text-[10px] uppercase tracking-wider font-semibold text-blue-300/85">
                {language === 'hi' ? 'कोटे. नं.:' : 'Quote No:'}
              </span>
              <span className="text-white">{quoteNumber}</span>
            </span>
            <span
              title={isCustomerSelected ? customer.name : 'Client not selected yet'}
              className="hidden sm:inline-flex items-center gap-1 text-slate-300 font-medium sm:w-[175px] md:w-[205px] shrink-0"
            >
              <span className="text-slate-400 shrink-0">
                {language === 'hi' ? 'ग्राहक:' : 'Client:'}
              </span>
              <strong className={`truncate ${isCustomerSelected ? 'text-white' : 'text-amber-400 italic'}`}>
                {isCustomerSelected ? customer.name : 'Not Selected (Step 1)'}
              </strong>
            </span>
          </div>

          <span className="text-slate-700 hidden sm:inline">•</span>

          {/* Interactive Calendar Date Picker in Ribbon */}
          <div
            onClick={() => {
              try {
                topQuoteDateRef.current?.showPicker();
              } catch {}
            }}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700/80 px-2.5 py-1 rounded-lg border border-slate-700 transition-colors cursor-pointer"
            title="Click calendar icon to select quotation date"
          >
            <Calendar className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span className="text-slate-400 text-[10px] uppercase font-bold">Date:</span>
            <input
              ref={topQuoteDateRef}
              type="date"
              value={dateStringToIso(currentQuoteDate)}
              onChange={(e) => {
                const newDisplay = isoToDisplayDate(e.target.value);
                setCurrentQuoteDate(newDisplay);
                if (onUpdateQuoteDate) onUpdateQuoteDate(newDisplay);
                const updatedValid = calculateValidUntilDate(newDisplay, validityDays);
                setCurrentValidUntil(updatedValid);
                if (onUpdateValidUntil) onUpdateValidUntil(updatedValid);
              }}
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

          {/* Valid Upto Calendar Date Picker in Ribbon */}
          <div className="flex items-center gap-1.5">
            <div
              onClick={() => {
                try {
                  topValidUptoRef.current?.showPicker();
                } catch {}
              }}
              className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700/80 px-2.5 py-1 rounded-lg border border-slate-700 transition-colors cursor-pointer"
              title="Click calendar icon to select valid upto date"
            >
              <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-slate-400 text-[10px] uppercase font-bold">Valid Upto:</span>
              <input
                ref={topValidUptoRef}
                aria-label="Valid Upto Date"
                type="date"
                value={dateStringToIso(currentValidUntil)}
                onChange={(e) => {
                  const newDisplay = isoToDisplayDate(e.target.value);
                  setCurrentValidUntil(newDisplay);
                  if (onUpdateValidUntil) onUpdateValidUntil(newDisplay);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  try {
                    e.currentTarget.showPicker();
                  } catch {}
                }}
                style={{ colorScheme: 'dark' }}
                className="bg-transparent text-emerald-300 font-mono font-bold text-xs cursor-pointer focus:outline-none"
              />
            </div>

            {/* Quick Validity Duration Selector */}
            <select
              aria-label="Quote Validity Duration"
              value={validityDays}
              onChange={(e) => {
                const days = parseInt(e.target.value, 10);
                setValidityDays(days);
                const newValid = calculateValidUntilDate(currentQuoteDate, days);
                setCurrentValidUntil(newValid);
                if (onUpdateValidUntil) onUpdateValidUntil(newValid);
              }}
              className="h-7 px-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-mono text-[11px] font-bold cursor-pointer focus:outline-none"
              title="Change validity duration"
            >
              <option value={15}>15d</option>
              <option value={30}>30d</option>
              <option value={45}>45d</option>
              <option value={60}>60d</option>
              <option value={90}>90d</option>
            </select>
          </div>

          {(currentStep > 1 || items.length > 0) && (
            <>
              <span className="text-slate-700 hidden lg:inline">•</span>
              <span className="inline-flex items-center gap-1.5 bg-slate-800 border border-slate-600/90 px-2.5 py-1 rounded-lg font-mono text-xs font-bold text-slate-100 shadow-2xs shrink-0">
                <span className={items.length === 0 ? 'text-amber-300' : 'text-sky-300'}>
                  {items.length}
                </span>
                <span>{items.length === 1 ? 'Item' : 'Items'}</span>
                <span className="text-slate-300 font-semibold">
                  ({totalUnits} {totalUnits === 1 ? 'Unit' : 'Units'})
                </span>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Workflow Stepper Strip */}
      <div className="px-3 sm:px-6 pt-3 sm:pt-5 pb-3 sm:pb-4 bg-white border-b border-slate-200/80 shadow-2xs">
        <div className="max-w-[1520px] w-full mx-auto flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Step 1: Customer Details */}
            <button
              type="button"
              onClick={() => setCurrentStep(1)}
              className={`text-left relative p-3.5 rounded-xl flex items-center justify-between transition-all cursor-pointer ${
                currentStep === 1
                  ? 'bg-blue-50/70 border-2 border-blue-600 shadow-md ring-2 ring-blue-100'
                  : isCustomerSelected
                  ? 'bg-emerald-50/50 border border-emerald-300 hover:bg-emerald-50'
                  : 'bg-amber-50/60 border border-amber-300 hover:bg-amber-100/60'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-xs font-mono text-sm font-bold ${
                    isCustomerSelected
                      ? 'bg-emerald-600 text-white'
                      : currentStep === 1
                      ? 'bg-blue-600 text-white'
                      : 'bg-amber-600 text-white'
                  }`}
                >
                  {isCustomerSelected ? <CheckCircle2 className="w-5 h-5 stroke-[2.5]" /> : '1'}
                </div>
                <div className="flex flex-col min-w-0">
                  <span
                    className={`text-[11px] font-bold uppercase tracking-wide ${
                      isCustomerSelected
                        ? 'text-emerald-800'
                        : currentStep === 1
                        ? 'text-blue-700'
                        : 'text-amber-800'
                    }`}
                  >
                    Step 1 {currentStep === 1 ? '(Active: Customer)' : isCustomerSelected ? '(Completed)' : '(Action Required)'}
                  </span>
                  <span className="text-sm font-bold text-slate-900 truncate">
                    {isCustomerSelected
                      ? (customer.companyName ? `${customer.companyName}, ${customer.name}` : customer.name)
                      : t('builder.selectClientReq')}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 truncate">
                    {isCustomerSelected
                      ? `${customer.mobile} • ${customer.city || 'Site Delivery'}`
                      : 'Choose existing client or register new'}
                  </span>
                </div>
              </div>

              {isCustomerSelected ? (
                currentStep === 1 ? (
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 shrink-0">
                    {t('builder.selected')}
                  </span>
                ) : (
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 shrink-0">
                    {t('builder.change')}
                  </span>
                )
              ) : (
                <span className="text-xs font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-300 shrink-0 flex items-center gap-1">
                  {t('common.required')}
                </span>
              )}
            </button>

            {/* Step 2: Product & Parametric Configuration */}
            <button
              type="button"
              disabled={!canAccessStep2}
              onClick={() => {
                if (!canAccessStep2) {
                  setBuilderError('Please select or register a customer in Step 1 first before proceeding to Step 2.');
                  return;
                }
                setBuilderError(null);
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
                    Step 2 {currentStep === 2 ? '(Active Studio)' : ''}
                  </span>
                  <span className="text-sm font-bold text-slate-900 truncate">
                    {t('builder.step2Name')}
                  </span>
                  <span className="text-xs text-slate-500 truncate">
                    {!canAccessStep2
                      ? 'Requires Step 1: Client selection'
                      : `${items.length} ${items.length === 1 ? 'Item' : 'Items'} Configured`}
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
                  {items.length} {items.length === 1 ? 'Item' : 'Items'} ✓
                </span>
              ) : null}
            </button>

            {/* Step 3: Review, GST & Milestones */}
            <button
              type="button"
              disabled={!canAccessStep3}
              onClick={() => {
                if (!isCustomerSelected) {
                  setBuilderError('Please select or register a customer in Step 1 first.');
                  return;
                }
                if (!hasItems) {
                  setBuilderError('Please add at least one window or door configuration in Step 2 before proceeding to Step 3.');
                  return;
                }
                setBuilderError(null);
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
                    Step 3 {currentStep === 3 ? '(Active Review)' : ''}
                  </span>
                  <span className="text-sm font-bold text-slate-900 truncate">
                    {t('builder.step3Name')}
                  </span>
                  <span className="text-xs text-slate-500 truncate">
                    {!isCustomerSelected
                      ? 'Requires Step 1: Client selection'
                      : !hasItems
                      ? 'Requires at least 1 item added in Step 2'
                      : '18% GST • Delivery • PDF & Invoice'}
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
        </div>
      </div>

      {builderError && builderErrorLocation === 'stepper' && (
        <div className="max-w-[1520px] w-full mx-auto px-3 sm:px-6 pt-3">
          <ErrorAlert message={builderError} onDismiss={clearBuilderError} />
        </div>
      )}

      {/* ========================================================================= */}
      {/* STEP 1: CUSTOMER DETAILS (Opens automatically when creating new quote)     */}
      {/* ========================================================================= */}
      {currentStep === 1 && (
        <div className="max-w-[1520px] w-full mx-auto p-3 sm:p-6 pb-24 md:pb-6 flex flex-col gap-4 sm:gap-6">
          {/* Step 1 Header Card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">{t('builder.step1Title')}</h2>
              <p className="text-xs text-slate-500 mt-1">
                {t('builder.step1Subtitle')}
              </p>
            </div>
            {isCustomerSelected && (
              <button
                type="button"
                onClick={() => setCurrentStep(2)}
                className="lg:hidden w-full sm:w-auto h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                <span>Proceed with {customer.companyName || customer.name} →</span>
              </button>
            )}
          </div>

          {/* Mode Selector & Selection Stage */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
            {/* Left 8 Cols: Customer Picker & Registration Form */}
            <div className="lg:col-span-8 flex flex-col gap-4">
              {/* Sub-tab Switch */}
              <div className="flex flex-wrap items-center gap-2 bg-slate-100 p-1.5 rounded-xl w-full sm:w-fit border border-slate-200">
                <button
                  type="button"
                  onClick={() => setStep1Mode('existing')}
                  className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                    step1Mode === 'existing'
                      ? 'bg-white text-blue-700 shadow-xs ring-1 ring-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span>{t('builder.existingClients')} ({allCustomers.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep1Mode('new')}
                  className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                    step1Mode === 'new'
                      ? 'bg-white text-blue-700 shadow-xs ring-1 ring-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>{t('builder.newCustomer')}</span>
                </button>
              </div>

              {/* MODE A: Select Existing Customer */}
              {step1Mode === 'existing' && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 flex flex-col gap-4">
                  {/* Search Input */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="text"
                      aria-label="Search existing clients"
                      placeholder="Search name, phone, company, or GSTIN..."
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  {/* Compact 2-Line Client Picker Rows */}
                  {filteredCustomers.length === 0 ? (
                    <div className="p-6 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-center flex flex-col items-center gap-2.5">
                      <p className="text-xs font-medium text-slate-600">
                        No clients match "{customerSearch.trim()}".
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setCustomerSearch('')}
                          className="h-8 px-3 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                        >
                          Clear Search
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setNewName(customerSearch.trim());
                            setStep1Mode('new');
                          }}
                          className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                        >
                          + Register New Customer
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 lg:max-h-[460px] lg:overflow-y-auto pr-0.5">
                        {visibleCustomers.map((c) => {
                          const isSelected = c.id === customer.id;
                          const secondaryLine = [c.mobile, c.companyName, c.city]
                            .filter(Boolean)
                            .join(' • ');
                          return (
                            <div
                              key={c.id}
                              className={`p-2.5 sm:p-3 rounded-xl border transition-colors flex items-center justify-between gap-2 min-w-0 ${
                                isSelected
                                  ? 'border-blue-600 bg-blue-50/75 ring-1 ring-blue-600'
                                  : 'border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300'
                              }`}
                            >
                              <button
                                type="button"
                                aria-pressed={isSelected}
                                title={isSelected ? 'Click again to deselect client' : undefined}
                                onClick={() => {
                                  if (isSelected) {
                                    onUpdateCustomer({
                                      id: '',
                                      name: '',
                                      mobile: '',
                                      address: '',
                                      city: '',
                                    });
                                    return;
                                  }
                                  onUpdateCustomer(c);
                                }}
                                className="flex-1 min-w-0 text-left flex flex-col gap-0.5 cursor-pointer focus:outline-none py-0.5"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="font-bold text-slate-900 text-[13px] sm:text-sm truncate">
                                    {c.name}
                                  </span>
                                  {isSelected && (
                                    <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold shrink-0 whitespace-nowrap">
                                      Selected ✓
                                    </span>
                                  )}
                                  {c.gstin && (
                                    <span
                                      title={`GSTIN: ${c.gstin}`}
                                      className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 font-mono text-[9.5px] font-bold shrink-0"
                                    >
                                      GST
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono truncate">
                                  {secondaryLine}
                                </div>
                              </button>

                              {/* Sibling Action Icons (compact right-aligned, no extra vertical footer bar) */}
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  title="View Customer Profile & History"
                                  aria-label={`View ${c.name}`}
                                  onClick={() => {
                                    setModalCustomer(c);
                                    setModalEditMode(false);
                                  }}
                                  className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-blue-700 hover:bg-blue-100/70 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  type="button"
                                  title="Edit Customer Details"
                                  aria-label={`Edit ${c.name}`}
                                  onClick={() => {
                                    setModalCustomer(c);
                                    setModalEditMode(true);
                                  }}
                                  className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-blue-700 hover:bg-blue-100/70 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>

                                {onDeleteCustomer && (
                                  <button
                                    type="button"
                                    title="Delete Customer from Database"
                                    aria-label={`Delete ${c.name}`}
                                    onClick={() => setCustomerToDelete(c)}
                                    className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {!customerSearch.trim() && filteredCustomers.length > STEP1_INITIAL_CUSTOMER_LIMIT && (
                        <button
                          type="button"
                          onClick={() => setShowAllCustomers((prev) => !prev)}
                          className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <span>
                            {showAllCustomers
                              ? `Show Fewer Clients (Top ${STEP1_INITIAL_CUSTOMER_LIMIT})`
                              : `Show All Clients (+${hiddenCustomerCount} more)`}
                          </span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* MODE B: Register New Customer Form */}
              {step1Mode === 'new' && (
                <form
                  noValidate
                  onSubmit={handleCreateAndSelectCustomer}
                  className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col gap-4"
                >
                  {/* GSTIN auto-lookup prompt */}
                  <div className="p-3 bg-indigo-50/70 rounded-xl border border-indigo-200 flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-indigo-600" />
                      <span>Instant GSTIN Auto-Fill (Optional)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Enter 15-digit GSTIN (e.g. 09AABCL1234F1Z5)"
                      value={newGstin}
                      onChange={(e) => handleNewCustomerGstinChange(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-indigo-300 font-mono text-xs uppercase font-bold text-indigo-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                    {gstAutoFilled && (
                      <span className="text-[11px] font-bold text-emerald-700">
                        ✓ Business verified! Company, address &amp; city auto-filled below.
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-800 block mb-1">
                        Customer / Contact Person Name *
                      </label>
                      <input
                        ref={newNameInputRef}
                        type="text"
                        placeholder="e.g. Rajesh Kumar"
                        value={newName}
                        onChange={(e) => {
                          setNewName(e.target.value);
                          if (e.target.value.trim()) clearBuilderError();
                        }}
                        className={`w-full h-9 px-3 rounded-lg border text-xs font-medium focus:outline-none focus:ring-2 ${
                          newCustomerSubmitted && !newName.trim()
                            ? 'border-red-400 focus:ring-red-500 bg-red-50/40'
                            : 'border-slate-300 focus:ring-blue-600'
                        }`}
                      />
                      {newCustomerSubmitted && !newName.trim() && (
                        <ErrorAlert
                          variant="inline"
                          message="Please enter Customer / Contact Person Name."
                        />
                      )}
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-800 block mb-1">
                        Company / Firm Name (Optional)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Apex Builders Pvt Ltd"
                        value={newCompanyName}
                        onChange={(e) => setNewCompanyName(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-800 block mb-1">
                        Mobile / WhatsApp Number *
                      </label>
                      {(() => {
                        const liveCheck = validateIndianMobile(newMobile);
                        const showInvalid = Boolean(
                          (newMobile.trim() || newCustomerSubmitted) && !liveCheck.valid
                        );
                        return (
                          <>
                            <div className="relative flex items-center">
                              <span className="absolute left-2.5 font-mono text-[11px] font-bold text-slate-400 select-none pointer-events-none">
                                +91
                              </span>
                              <input
                                ref={newMobileInputRef}
                                type="tel"
                                inputMode="numeric"
                                maxLength={16}
                                placeholder="9876543210"
                                value={newMobile}
                                onChange={(e) => {
                                  setNewMobile(sanitizePhoneInput(e.target.value));
                                  clearBuilderError();
                                }}
                                className={`w-full h-9 pl-10 pr-3 rounded-lg border font-mono text-xs font-medium focus:outline-none focus:ring-2 ${
                                  showInvalid
                                    ? 'border-red-400 focus:ring-red-500 bg-red-50/40'
                                    : 'border-slate-300 focus:ring-blue-600'
                                }`}
                              />
                            </div>
                            {showInvalid && (
                              <ErrorAlert variant="inline" message={liveCheck.error} />
                            )}
                          </>
                        );
                      })()}
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-800 block mb-1">
                        City / Location
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Noida / Greater Noida"
                        value={newCity}
                        onChange={(e) => setNewCity(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="text-[11px] font-bold text-slate-800 block mb-1">
                        Site / Delivery Address
                      </label>
                      <input
                        type="text"
                        placeholder="Plot / Flat No, Sector, Landmark..."
                        value={newAddress}
                        onChange={(e) => setNewAddress(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <DuplicateCustomerAlert
                    match={duplicateCustomerMatch}
                    useExistingLabel="Use Existing Customer"
                    onUseExisting={(existing) => {
                      onUpdateCustomer(existing);
                      setAllowSharedMobileSave(false);
                      setNewCustomerSubmitted(false);
                      clearBuilderError();
                      setStep1Mode('existing');
                      setNewName('');
                      setNewCompanyName('');
                      setNewMobile('');
                      setNewAddress('');
                      setNewGstin('');
                      setGstAutoFilled(false);
                    }}
                    sharedMobileConfirmed={allowSharedMobileSave}
                    onConfirmSharedMobile={() => {
                      setAllowSharedMobileSave(true);
                      clearBuilderError();
                    }}
                  />

                  {builderError && builderErrorLocation === 'step1-form' && (
                    <ErrorAlert message={builderError} onDismiss={clearBuilderError} />
                  )}

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setNewCustomerSubmitted(false);
                        clearBuilderError();
                        setStep1Mode('existing');
                      }}
                      className="h-9 px-4 rounded-lg border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="h-9 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer"
                    >
                      Save &amp; Select Customer
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Right 4 Cols: Selected Customer Spotlight Card & Proceed Button */}
            <div className="lg:col-span-4 flex flex-col gap-4">
              {isCustomerSelected ? (
                <div className="bg-white rounded-2xl border-2 border-blue-600 shadow-md p-5 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <span className="text-[11px] uppercase font-bold text-blue-700 tracking-wider flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4" />
                      Selected Client for Quote
                    </span>
                    <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setModalCustomer(customer);
                            setModalEditMode(true);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold flex items-center gap-1 border border-blue-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          title="Edit selected client contact, address, or GSTIN"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>Edit Details</span>
                        </button>
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] whitespace-nowrap shrink-0">
                          Confirmed ✓
                        </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <h3 className="text-xl font-extrabold text-slate-900 leading-tight">{customer.name}</h3>
                    {customer.companyName && (
                      <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <Building className="w-3.5 h-3.5 text-slate-400" />
                        <span>{customer.companyName}</span>
                      </div>
                    )}
                    <div className="text-xs font-mono font-medium text-slate-800 flex items-center gap-1.5 mt-1">
                      <Phone className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{customer.mobile}</span>
                    </div>
                    <div className="text-xs text-slate-600 flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span>{customer.address || customer.city || 'Site Address'}</span>
                    </div>
                    {customer.gstin && (
                      <div className="mt-1 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900 font-mono text-xs font-bold w-fit">
                        GSTIN: {customer.gstin}
                      </div>
                    )}
                    {customer.deliverySites && customer.deliverySites.length > 0 && (
                      <div className="mt-2 p-2 rounded-lg bg-emerald-50/70 border border-emerald-200 flex flex-col gap-1">
                        <span className="text-[10.5px] font-bold text-emerald-900 uppercase">
                          Project / Delivery Site ({customer.deliverySites.length} saved)
                        </span>
                        <select
                          value={customer.selectedSiteId || ''}
                          onChange={(e) => {
                            const site = customer.deliverySites?.find((s) => s.id === e.target.value);
                            if (site) {
                              onUpdateCustomer({
                                ...customer,
                                selectedSiteId: site.id,
                                sameAsBilling: false,
                                shippingAddress: site.address,
                                shippingCity: site.city,
                                shippingState: site.state || customer.shippingState || customer.state,
                                shippingPinCode: site.pinCode || customer.shippingPinCode,
                                shippingGstin: site.gstin || customer.shippingGstin,
                              });
                            }
                          }}
                          className="h-8 px-2 rounded-lg border border-emerald-300 bg-white text-xs font-semibold text-slate-800"
                        >
                          <option value="">Select delivery site...</option>
                          {customer.deliverySites.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label} — {s.city}
                              {s.state ? `, ${s.state}` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Primary Step 1 Action Button */}
                  <div className="pt-3 border-t border-slate-100 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25 active:scale-[0.99] transition-all cursor-pointer"
                    >
                      <span>Proceed to Step 2: Configure Products</span>
                      <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateCustomer({ id: '', name: '', mobile: '', address: '', city: '' })}
                      className="w-full h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Switch or Change Client</span>
                    </button>
                    <p className="text-[11px] text-slate-400 text-center">
                      Select typology, enter dimensions, and view real-time vector elevations in Step 2.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/20 p-6 flex flex-col items-center text-center justify-center gap-3 shadow-xs">
                  <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center">
                    <Users className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">No Client Selected Yet</h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Please select an existing client from the list or register a new customer to unlock Step 2 (Product Studio).
                    </p>
                  </div>
                  <div className="w-full pt-3 border-t border-amber-200/60 flex flex-col gap-2">
                    <button
                      type="button"
                      disabled
                      className="w-full h-11 rounded-xl bg-slate-200 text-slate-400 font-bold text-xs flex items-center justify-center gap-2 cursor-not-allowed"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Proceed to Step 2 (Select Client First)</span>
                    </button>
                    <span className="text-[11px] text-amber-700 font-medium">
                      ⚠️ Step 2 &amp; Step 3 are locked until a client is chosen.
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* STEP 2: PRODUCT & PARAMETRIC CONFIGURATION STUDIO                          */}
      {/* ========================================================================= */}
      {currentStep === 2 && (
        <div className="max-w-[1520px] w-full mx-auto p-3 sm:p-6 pb-20 md:pb-6 flex flex-col gap-4 sm:gap-6">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="text-xs text-slate-500 font-medium">
              Select a product typology or scan a handwritten site measurement sheet with AI OCR.
              <span className="hidden xl:inline text-slate-400 ml-1.5">(Tip: Ctrl+Enter adds current item)</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsVoiceOpen(true)}
                className="h-9 px-3.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>{language === 'hi' ? 'बोलकर जोड़ें (AI)' : 'Voice Estimate'}</span>
              </button>
              <button
                type="button"
                onClick={() => setIsOcrOpen(true)}
                className="h-9 px-3.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{language === 'hi' ? 'फोटो / शीट स्कैन करें' : 'Scan Paper / Photo'}</span>
              </button>
            </div>
          </div>

          {/* Typology Visual Grid Selector */}
          <ProductSelector
            selectedTypologyId={typologyId}
            rateSheet={rateSheet}
            onSelectTypology={handleSelectTypology}
            onDeselectTypology={handleDeselectTypology}
          />

          {/* Two-Column Primary Stage: Configuration & Live Parametric CAD Elevation */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left Column: Dimensions, Specs & Hardware (5 cols) */}
            <div className="xl:col-span-5 flex flex-col gap-4">
              <ConfigurationForm
                typologyId={typologyId}
                rawWidth={rawWidth}
                rawHeight={rawHeight}
                rawWidthSoot={rawWidthSoot}
                rawHeightSoot={rawHeightSoot}
                unit={unit}
                quantity={quantity}
                locationTag={locationTag}
                glassPackage={glassPackage}
                profileBrand={profileBrand}
                colorFoil={colorFoil}
                profileBrands={profileBrands}
                onAddProfileBrand={onAddProfileBrand}
                accessories={accessories}
                trackCount={trackCount}
                panelCount={panelCount}
                sashTypes={sashTypes}
                sashDirections={sashDirections}
                selectedPanelIndex={selectedPanelIndex}
                onSelectPanel={setSelectedPanelIndex}
                openingDirection={openingDirection}
                isEditing={Boolean(editingItemId)}
                orgRole={orgRole}
                onUpdateWidth={setRawWidth}
                onUpdateHeight={setRawHeight}
                onUpdateWidthSoot={setRawWidthSoot}
                onUpdateHeightSoot={setRawHeightSoot}
                onUpdateUnit={setUnit}
                onUpdateQuantity={setQuantity}
                onUpdateLocationTag={setLocationTag}
                onUpdateGlassPackage={setGlassPackage}
                onUpdateProfileBrand={setProfileBrand}
                onUpdateColorFoil={setColorFoil}
                onToggleAccessory={handleToggleAccessory}
                fittingRatePerSqFt={fittingRatePerSqFt}
                onUpdateFittingRate={setFittingRatePerSqFt}
                onUpdateTrackCount={handleUpdateTrackCount}
                onUpdatePanelCount={handleUpdatePanelCount}
                onUpdateSashTypes={handleUpdateSashTypes}
                onUpdateSashDirections={setSashDirections}
                onUpdateOpeningDirection={handleUpdateOpeningDirection}
                onSubmitItem={handleAddOrUpdateItem}
              />
            </div>

            {/* Right Column: Sticky Dynamic Vector CAD Elevation & Live Calculation (7 cols) */}
            <div className="xl:col-span-7 flex flex-col gap-4 xl:sticky xl:top-20 xl:max-h-[calc(100vh-5.75rem)] xl:overflow-y-auto xl:pr-1">
              {!typologyId ? (
                <div className="bg-white rounded-xl border-2 border-dashed border-slate-200 p-8 text-center flex flex-col items-center justify-center gap-2 min-h-[260px]">
                  <span className="text-sm font-bold text-slate-800">No Product Selected Yet</span>
                  <p className="text-xs text-slate-500 max-w-md">
                    Choose a Window, Door, or Ventilator above and enter Width, Height &amp; Quantity to view its live CAD drawing and pricing.
                  </p>
                </div>
              ) : (
                <>
                  <SectionErrorBoundary
                    errorCode="CAD_RENDER_FAILED"
                    operation="cad.parametric_elevation"
                    title="CAD elevation preview unavailable for this item"
                  >
                    <ParametricElevation
                      typologyId={typologyId}
                      widthInInches={widthInInches}
                      heightInInches={heightInInches}
                      unit={unit}
                      trackCount={trackCount}
                      panelCount={panelCount}
                      sashTypes={sashTypes}
                      sashDirections={sashDirections}
                      selectedPanelIndex={selectedPanelIndex}
                      onSelectPanel={setSelectedPanelIndex}
                      openingDirection={openingDirection}
                      profileBrand={profileBrand}
                      colorFoil={colorFoil}
                      glassPackage={glassPackage}
                      hasMesh={accessories.mosquitoMesh}
                      hasRollers={accessories.heavyDutyRollers}
                      hasLock={accessories.crescentLock}
                      hasExhaustCutout={accessories.exhaustFanCutout}
                    />
                  </SectionErrorBoundary>

                  {/* Live Pricing Breakdown Card */}
                  <LivePricingCard
                    totalAreaSqFt={totalAreaSqFt}
                    quantity={quantity}
                    ratePerSqFt={baseRatePerSqFt}
                    defaultRatePerSqFt={sheetRatePerSqFt}
                    pricingMode={pricingMode}
                    customRatePerSqFt={customRatePerSqFt}
                    fixedUnitPrice={fixedUnitPrice}
                    hasSteelReinforcement={accessories.steelReinforcement}
                    hasGeorgianBars={accessories.georgianBars}
                    onChangePricingMode={handleChangePricingMode}
                    onChangeCustomRate={setCustomRatePerSqFt}
                    onChangeFixedUnitPrice={setFixedUnitPrice}
                    materialBase={costBreakdown.materialBase}
                    hardwareTotal={costBreakdown.hardwareTotal}
                    fittingTotal={costBreakdown.fittingTotal}
                    meshTotal={costBreakdown.meshTotal}
                    subtotal={costBreakdown.subtotal}
                    gstAmount={costBreakdown.gstAmount}
                    totalWithGst={costBreakdown.totalWithGst}
                    orgRole={orgRole}
                  />
                </>
              )}
            </div>
          </div>

          {/* Configured Quotation Items Table */}
          <QuotationTable
            items={items}
            customer={customer}
            defaultHsn={hsnCode}
            defaultGstRate={gstRate}
            onEditItem={handleEditItem}
            onDuplicateItem={handleDuplicateItem}
            onDeleteItem={handleDeleteItem}
            onUpdateItemPrice={handleUpdateItemPrice}
            onUpdateItemTaxAndDiscount={handleUpdateItemTaxAndDiscount}
            onOpenCutList={() => setIsCutListOpen(true)}
          />

          {builderError && builderErrorLocation === 'step2-footer' && (
            <ErrorAlert message={builderError} onDismiss={clearBuilderError} />
          )}

          {/* Step Navigation Bar between Step 2 and Step 3 */}
          <div className="flex items-center justify-between gap-4 py-2">
            <button
              type="button"
              onClick={() => setCurrentStep(1)}
              className="h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Step 1: Customer Details</span>
            </button>

            <button
              type="button"
              disabled={!hasItems}
              onClick={() => {
                if (!hasItems) {
                  reportBuilderError(
                    'Please add at least one window or door configuration in the studio above to proceed to Step 3.',
                    'step2-footer'
                  );
                  return;
                }
                clearBuilderError();
                setCurrentStep(3);
              }}
              className={`h-10 px-5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm ${
                hasItems
                  ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed opacity-60'
              }`}
            >
              {!hasItems && <Lock className="w-3.5 h-3.5" />}
              <span>{hasItems ? 'Proceed to Step 3: Review & Finalize' : 'Add Items to Unlock Step 3'}</span>
              <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* STEP 3: REVIEW, GST, DELIVERY MILESTONES & FINALIZATION                    */}
      {/* ========================================================================= */}
      {currentStep === 3 && (
        <div className="max-w-[1520px] w-full mx-auto p-6 flex flex-col gap-6">
          {/* Step 3 Header */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-mono font-bold text-xs border border-emerald-300 whitespace-nowrap shrink-0">
                  {quoteNumber}
                </span>
                <h2 className="text-xl font-bold text-slate-900">Step 3: Review, GST &amp; Quotation Finalization</h2>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Verify customer scope, itemized configurations, 18% GST tax summary, and proceed to save, print or share.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setCurrentStep(2)}
              className="h-9 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Studio</span>
            </button>
          </div>

          {/* Validation Notice if items empty */}
          {!hasItems && (
            <div className="bg-amber-50 rounded-2xl border border-amber-300 p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-amber-950">No Window or Door Items in this Quotation</h4>
                  <p className="text-xs text-amber-800 mt-0.5">
                    Quotation review, tax estimation, and document creation require at least 1 item configured in Step 2.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCurrentStep(2)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shrink-0 cursor-pointer shadow-sm"
              >
                ← Return to Step 2: Product Studio
              </button>
            </div>
          )}

          {/* Top Side-by-Side Row: Client Details (Left 5) + Configured Products (Right 7) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Customer Verification Card (natural compact height; never stretches with item list) */}
            <div className="lg:col-span-5 lg:sticky lg:top-20 bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 font-bold text-sm flex items-center justify-center shrink-0">
                    {(customer.name || 'C').trim().charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                        Client Details
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 capitalize">
                        {customer.gstin ? 'Registered B2B' : customer.customerType || 'Retail'}
                      </span>
                    </div>
                    <div className="text-sm sm:text-base font-bold text-slate-900 truncate">
                      {customer.name}
                      {customer.companyName ? (
                        <span className="font-medium text-xs text-slate-500 ml-1.5">
                          • {customer.companyName}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setCurrentStep(1)}
                  className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Change Client</span>
                </button>
              </div>

              {/* Compact 2+1 Customer Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2.5 border-t border-slate-100 text-xs">
                <div className="flex items-start gap-2 bg-slate-50/80 rounded-lg px-2.5 py-2 min-w-0">
                  <Phone className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium text-slate-400 uppercase">Contact</div>
                    <div className="font-semibold text-slate-800 tabular-nums truncate">
                      {customer.mobile || '—'}
                    </div>
                    {customer.email ? (
                      <div className="text-[11px] text-slate-500 truncate">{customer.email}</div>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-start gap-2 bg-slate-50/80 rounded-lg px-2.5 py-2 min-w-0">
                  <Building className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium text-slate-400 uppercase">Tax / GSTIN</div>
                    <div className="font-semibold text-slate-800 tabular-nums truncate">
                      {customer.gstin || 'Unregistered (B2C)'}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {supplyNature === 'goods'
                        ? 'Goods Supply'
                        : supplyNature === 'service'
                        ? 'Service'
                        : 'Supply + Installation'}
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-2 flex items-start gap-2 bg-slate-50/80 rounded-lg px-2.5 py-2 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium text-slate-400 uppercase">Site / City</div>
                    <div className="font-semibold text-slate-800 truncate">
                      {[customer.city, customer.state].filter(Boolean).join(', ') || '—'}
                      {customer.address ? (
                        <span className="font-normal text-slate-500"> • {customer.address}</span>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Configured Products Card */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h3 className="font-bold text-slate-900 text-sm">
                    Configured Products ({items.length} {items.length === 1 ? 'Item' : 'Items'})
                  </h3>
                  <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full tabular-nums">
                    {totalUnits} {totalUnits === 1 ? 'Unit' : 'Units'} • {totalArea.toFixed(2)} Sq.Ft
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCurrentStep(2)}
                  className="text-blue-600 hover:text-blue-800 text-xs font-semibold cursor-pointer shrink-0"
                >
                  + Add / Edit Items
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {items.map((item, idx) => {
                  const isSlidingItem =
                    item.typologyId.includes('sliding') && item.typologyId !== 'combination-win';
                  const sashMix = isSlidingItem ? formatSashMixLabel(item.sashTypes) : '';
                  const finishLabel =
                    item.colorFoil === 'wooden'
                      ? 'Wooden'
                      : item.colorFoil === 'grey'
                      ? 'Grey'
                      : 'White';
                  const quickSpecLine = [
                    `${item.widthInInches}" × ${item.heightInInches}" (${item.areaPerUnitSqFt.toFixed(2)} sq.ft × ${item.quantity})`,
                    `${item.profileBrand} ${finishLabel}`,
                    isSlidingItem
                      ? `${item.trackCount}T • ${item.panelCount}S${sashMix ? ` (${sashMix})` : ''}`
                      : null,
                    item.accessories?.mosquitoMesh ? 'Mesh' : null,
                  ]
                    .filter(Boolean)
                    .join(' • ');
                  const effectiveSqFtRate =
                    item.ratePerSqFt +
                    (item.accessories?.steelReinforcement ? 15 : 0) +
                    (item.accessories?.georgianBars ? 35 : 0);

                  return (
                    <div
                      key={item.id}
                      className="py-2 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-3 text-xs"
                    >
                      {/* Left: Index + Mini CAD Thumbnail + Title & Concise Spec */}
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="tabular-nums font-semibold text-slate-400 text-[11px] w-4 shrink-0">
                          #{idx + 1}
                        </span>
                        <div className="p-0.5 rounded-lg bg-slate-50 border border-slate-200/80 shrink-0">
                          <MiniDiagramThumbnail
                            typologyId={item.typologyId}
                            colorFoil={item.colorFoil}
                            panelCount={item.panelCount}
                            trackCount={item.trackCount}
                            sashTypes={item.sashTypes}
                            sashDirections={item.sashDirections}
                            openingDirection={item.openingDirection}
                            glassPackage={item.glassPackage}
                            hasMesh={item.accessories?.mosquitoMesh}
                            hasExhaustCutout={item.accessories?.exhaustFanCutout}
                            className="w-12 h-9"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-900 text-xs sm:text-[13px] truncate">
                              {item.name}
                            </span>
                            {item.locationTag ? (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                                {item.locationTag}
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-slate-500 leading-snug line-clamp-2 sm:line-clamp-1 tabular-nums mt-0.5" title={quickSpecLine}>
                            {quickSpecLine}
                          </div>
                        </div>
                      </div>

                      {/* Right: Item Total & Effective Rate */}
                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-sm font-bold text-slate-900">
                          {formatINR(item.itemTotal)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.pricingMode === 'fixed_unit'
                            ? `₹${(
                                item.fixedUnitPrice ??
                                Math.round(item.itemTotal / (item.quantity || 1))
                              ).toLocaleString('en-IN')}/unit`
                            : effectiveSqFtRate !== item.ratePerSqFt
                            ? `₹${effectiveSqFtRate}/sq.ft (incl. add-ons)`
                            : `₹${item.ratePerSqFt}/sq.ft${
                                item.pricingMode === 'custom_sqft' ? ' (Custom)' : ''
                              }`}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Compact Products Subtotal Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 text-xs tabular-nums">
                <span className="text-slate-500 font-medium">
                  Configured Items Subtotal ({totalArea.toFixed(2)} Sq.Ft)
                </span>
                <span className="font-bold text-slate-900 text-sm">
                  {formatINR(baseItemsSubtotal)}
                </span>
              </div>
            </div>
          </div>

          {/* Row 2: Additional / Custom Charges Panel */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600 shrink-0">
                  <Truck className="w-4 h-4" />
                </div>
                <h3 className="text-xs font-bold text-slate-900">
                  Additional Charges &amp; Transportation
                </h3>
              </div>

              {extraCharges.length > 0 && (
                <span className="tabular-nums text-[11px] font-semibold text-amber-800 bg-amber-50 px-2 py-1 rounded-lg shrink-0">
                  Extra: {formatINR(extraChargesTotal)}
                </span>
              )}
            </div>

            {/* Quick Presets */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <span className="text-[11px] text-slate-400 font-medium shrink-0">Quick presets:</span>
              {(() => {
                const hasTransport = extraCharges.some(
                  (c) => c.label.trim().toLowerCase() === 'transportation & freight'
                );
                const hasLoading = extraCharges.some(
                  (c) => c.label.trim().toLowerCase() === 'loading & unloading charges'
                );
                const hasCrane = extraCharges.some(
                  (c) => c.label.trim().toLowerCase() === 'crane / high-rise hoisting charges'
                );
                return (
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full">
                    <button
                      type="button"
                      disabled={hasTransport}
                      onClick={() => handleAddExtraCharge('Transportation & Freight', 1500)}
                      className={`px-2.5 py-2 sm:py-1.5 rounded-lg border text-[11px] font-semibold transition-all flex items-center justify-center sm:justify-start gap-1.5 whitespace-nowrap ${
                        hasTransport
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700 cursor-default'
                          : 'bg-slate-50 hover:bg-amber-50 hover:border-amber-300 border-slate-200 text-slate-700 hover:text-amber-900 cursor-pointer'
                      }`}
                    >
                      <Truck className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>{hasTransport ? '✓ Transport Added' : '+ Transport (₹1,500)'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={hasLoading}
                      onClick={() => handleAddExtraCharge('Loading & Unloading Charges', 800)}
                      className={`px-2.5 py-2 sm:py-1.5 rounded-lg border text-[11px] font-semibold transition-all flex items-center justify-center sm:justify-start gap-1.5 whitespace-nowrap ${
                        hasLoading
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700 cursor-default'
                          : 'bg-slate-50 hover:bg-blue-50 hover:border-blue-300 border-slate-200 text-slate-700 hover:text-blue-900 cursor-pointer'
                      }`}
                    >
                      <Package className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span>{hasLoading ? '✓ Loading Added' : '+ Loading (₹800)'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={hasCrane}
                      onClick={() => handleAddExtraCharge('Crane / High-Rise Hoisting Charges', 2500)}
                      className={`px-2.5 py-2 sm:py-1.5 rounded-lg border text-[11px] font-semibold transition-all flex items-center justify-center sm:justify-start gap-1.5 whitespace-nowrap ${
                        hasCrane
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700 cursor-default'
                          : 'bg-slate-50 hover:bg-purple-50 hover:border-purple-300 border-slate-200 text-slate-700 hover:text-purple-900 cursor-pointer'
                      }`}
                    >
                      <ArrowUpCircle className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                      <span>{hasCrane ? '✓ Crane Added' : '+ Crane (₹2,500)'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddExtraCharge('', 0)}
                      className="px-2.5 py-2 sm:py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold transition-all flex items-center justify-center sm:justify-start gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Tag className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>+ Other Charge</span>
                    </button>
                  </div>
                );
              })()}
            </div>

            {/* Added Extra Charges List */}
            {extraCharges.length > 0 ? (
              <div className="flex flex-col gap-2 pt-2 border-t border-slate-100">
                {extraCharges.map((charge, idx) => {
                  const labelLower = (charge.label || '').toLowerCase();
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
                    <div
                      key={charge.id}
                      className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-slate-50/80 p-2 rounded-xl"
                    >
                      <span className="tabular-nums text-[11px] font-semibold text-slate-400 w-5 text-center shrink-0">
                        #{idx + 1}
                      </span>
                      <div className="p-1 rounded-md bg-white text-slate-500 shrink-0 shadow-2xs">
                        {isTransport ? (
                          <Truck className="w-3.5 h-3.5 text-amber-600" />
                        ) : isLoading ? (
                          <Package className="w-3.5 h-3.5 text-blue-600" />
                        ) : isCrane ? (
                          <ArrowUpCircle className="w-3.5 h-3.5 text-purple-600" />
                        ) : (
                          <Tag className="w-3.5 h-3.5 text-slate-500" />
                        )}
                      </div>
                      <input
                        type="text"
                        value={charge.label}
                        onChange={(e) => handleUpdateExtraCharge(charge.id, 'label', e.target.value)}
                        placeholder="e.g. Scaffolding, Wall Chipping, Freight..."
                        className="flex-1 min-w-[160px] h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                      <div className="flex items-center gap-1.5 ml-auto shrink-0">
                        <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 h-8">
                          <span className="text-xs text-slate-400">₹</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="1"
                            value={charge.amount || ''}
                            onChange={(e) => handleUpdateExtraCharge(charge.id, 'amount', e.target.value)}
                            placeholder="0"
                            className="w-20 tabular-nums text-xs font-bold text-slate-900 bg-transparent focus:outline-none text-right"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveExtraCharge(charge.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          title="Remove charge"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => handleAddExtraCharge('', 0)}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1 cursor-pointer"
                  >
                    <span>+ Add Another Charge</span>
                  </button>
                  <span className="text-[11px] text-slate-400">
                    Standard 18% GST applies to additional charges.
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          {/* Row 3: Commercial Terms & Scope (compact 3-column horizontal strip below Client & Products) */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex flex-col gap-3">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <h3 className="font-bold text-slate-900 text-sm">
                Commercial Terms &amp; Scope
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="flex flex-col gap-1.5">
                <span className="text-[10.5px] font-semibold text-slate-500 uppercase">
                  Payment Milestones
                </span>
                <div className="bg-slate-50/90 rounded-xl p-3 space-y-1.5 font-medium text-slate-700 text-[11px] flex-1">
                  <div className="flex justify-between">
                    <span>• Advance on Order Confirmation</span>
                    <strong className="text-slate-900 tabular-nums">50%</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>• Pre-Dispatch from Workshop</span>
                    <strong className="text-slate-900 tabular-nums">40%</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>• Site Handover &amp; Sealing</span>
                    <strong className="text-slate-900 tabular-nums">10%</strong>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[10.5px] font-semibold text-slate-500 uppercase">
                  Warranty &amp; Quality Assurances
                </span>
                <div className="bg-slate-50/90 rounded-xl p-3 space-y-1.5 text-slate-700 text-[11px] flex-1">
                  <div className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span><strong>10-Year Warranty</strong> on UPVC UV yellowing</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span><strong>1-Year Warranty</strong> on rollers &amp; hardware</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Hot-Dip Galvanized Steel (GI 1.2mm)</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[10.5px] font-semibold text-slate-500 uppercase">
                  Fabrication &amp; Delivery Timeline
                </span>
                <div className="bg-slate-50/90 rounded-xl p-3 text-slate-700 text-[11px] flex flex-col justify-between gap-2 flex-1">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">Estimated Dispatch:</span>
                    <strong className="text-slate-900 font-semibold">10 to 14 Working Days</strong>
                  </div>
                  <span className="text-[10.5px] text-slate-500">
                    Measured from order confirmation &amp; advance receipt.
                  </span>
                </div>
              </div>
            </div>
          </div>

          {builderError && builderErrorLocation === 'step3-summary' && (
            <ErrorAlert message={builderError} onDismiss={clearBuilderError} />
          )}

          {/* Fixed Quotation Summary & Action Card at the end of Quotation */}
          <SummaryBar
            items={items}
            customerName={customer.name}
            customer={customer}
            profile={profile}
            validUntilDate={currentValidUntil}
            extraCharges={extraCharges}
            gstRate={gstRate}
            billDiscountType={billDiscountType}
            billDiscountValue={billDiscountValue}
            onChangeBillDiscount={(t, v) => {
              setBillDiscountType(t);
              setBillDiscountValue(v);
            }}
            supplyNature={supplyNature}
            onChangeSupplyNature={setSupplyNature}
            autoRoundOff={autoRoundOff}
            onToggleRoundOff={setAutoRoundOff}
            onToggleWaiveFitting={handleToggleWaiveAllFitting}
            onSaveQuotation={() =>
              onSaveQuotation &&
              onSaveQuotation('draft', currentQuoteDate, currentValidUntil, extraCharges, autoRoundOff, {
                discountType: billDiscountType,
                discountValue: billDiscountValue || undefined,
                supplyNature,
              })
            }
            onSavePdf={() => setIsPrintQuoteOpen(true)}
            onSendWhatsApp={onSendWhatsApp}
            onFinalizeInvoice={handleFinalizeFromSummary}
          />
        </div>
      )}

      {/* Modals */}
      <CustomerModal
        isOpen={isCustomerModalOpen}
        onClose={() => setIsCustomerModalOpen(false)}
        customers={allCustomers}
        selectedCustomerId={customer.id}
        onSelectCustomer={onUpdateCustomer}
        onAddNewCustomer={onAddNewCustomer}
        onUpdateCustomer={handleCustomerUpdated}
        onDeleteCustomer={handleCustomerDeleted}
      />

      {/* Customer Profile / Edit Modal (CRUD) */}
      {modalCustomer && (
        <CustomerDetailModal
          customer={modalCustomer}
          customers={allCustomers}
          isOpen={Boolean(modalCustomer)}
          onClose={() => setModalCustomer(null)}
          initialEditMode={modalEditMode}
          onUpdateCustomer={handleCustomerUpdated}
          onDeleteCustomer={handleCustomerDeleted}
        />
      )}

      {/* Customer Deletion Confirmation Modal */}
      {customerToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 flex flex-col gap-4">
            <div className="flex items-center gap-2 text-red-600 font-bold text-sm">
              <Trash2 className="w-5 h-5 text-red-600 shrink-0" />
              <span>Delete Customer Record</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Are you sure you want to permanently delete customer <strong>{customerToDelete.name}</strong> ({customerToDelete.companyName || customerToDelete.city})?
              This customer will be removed from your master database.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setCustomerToDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleCustomerDeleted(customerToDelete.id)}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-sm cursor-pointer"
              >
                Delete Customer
              </button>
            </div>
          </div>
        </div>
      )}

      <CutListModal
        isOpen={isCutListOpen}
        onClose={() => setIsCutListOpen(false)}
        items={items}
        quoteNumber={quoteNumber}
      />

      <PrintQuoteModal
        isOpen={isPrintQuoteOpen}
        onClose={() => setIsPrintQuoteOpen(false)}
        quoteNumber={quoteNumber}
        date={currentQuoteDate}
        validUntil={currentValidUntil}
        customer={customer}
        items={items}
        profile={profile}
        extraCharges={extraCharges}
        discountType={billDiscountType}
        discountValue={billDiscountValue}
        supplyNature={supplyNature}
        defaultTemplate={defaultPrintTemplate}
        gstRate={gstRate}
        hsnCode={hsnCode}
        initialAutoRoundOff={autoRoundOff}
        onConvertToInvoice={handleFinalizeFromSummary}
      />

      <OcrImportModal
        isOpen={isOcrOpen}
        onClose={() => setIsOcrOpen(false)}
        documentKind="measurement_sheet"
        orgId={orgId}
        hideRates={!canViewCostAndMargins(orgRole)}
        onConfirmRows={(rows: OcrExtractedRow[]) => {
          const baseItems = [...items];
          const newItems: QuotationItem[] = rows.map((row, idx) => {
            const qLower = row.typology.toLowerCase();
            const matchedMeta =
              PRODUCT_TYPOLOGIES.find(
                (t) =>
                  t.name.toLowerCase() === qLower ||
                  t.name.toLowerCase().includes(qLower) ||
                  qLower.includes(t.name.toLowerCase())
              ) || PRODUCT_TYPOLOGIES[0];
            const matchedRateRow = rateSheet.find((r) => r.id === matchedMeta.id);
            const rawWidth = row.width > 0 ? row.width : 48;
            const rawHeight = row.height > 0 ? row.height : 60;
            const unit = row.unit;
            const widthInInches = toInches(rawWidth, unit === 'in-soot' ? 'in' : unit);
            const heightInInches = toInches(rawHeight, unit === 'in-soot' ? 'in' : unit);
            const areaPerUnitSqFt = calculateAreaSqFt(widthInInches, heightInInches);
            const qty = Math.max(1, row.qty || 1);
            const totalAreaSqFt = Number((areaPerUnitSqFt * qty).toFixed(2));
            const baseRate =
              row.rate > 0 && canViewCostAndMargins(orgRole)
                ? row.rate
                : matchedRateRow?.baseRatePerSqFt ?? matchedMeta.baseRatePerSqFt;
            const importedAccessories = {
              heavyDutyRollers: true,
              crescentLock: true,
              mosquitoMesh: false,
              siteFitting: true,
              steelReinforcement: true,
              georgianBars: false,
              exhaustFanCutout: false,
            };
            const hardwarePerUnit = getHardwareCostPerUnit(importedAccessories);
            const itemGstRate = matchedRateRow?.defaultGstRate ?? gstRate;
            const calc = calculateItemCost(
              areaPerUnitSqFt,
              qty,
              baseRate,
              hardwarePerUnit,
              importedAccessories,
              fittingRatePerSqFt,
              'auto',
              undefined,
              itemGstRate
            );
            return {
              id: `ocr-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
              itemNumber: baseItems.length + idx + 1,
              name: row.typology || matchedMeta.name,
              locationTag: row.locationTag || `Zone ${baseItems.length + idx + 1}`,
              typologyId: matchedMeta.id,
              category: matchedMeta.category,
              unit,
              rawWidth,
              rawHeight,
              widthInInches,
              heightInInches,
              quantity: qty,
              areaPerUnitSqFt,
              totalAreaSqFt,
              glassPackage,
              profileBrand,
              colorFoil,
              accessories: importedAccessories,
              ratePerSqFt: baseRate,
              hardwareCostPerUnit: hardwarePerUnit,
              meshCostPerSqFt: 0,
              fittingCostPerSqFt: fittingRatePerSqFt,
              subtotal: calc.subtotal,
              gstAmount: calc.gstAmount,
              itemTotal: calc.subtotal,
              trackCount: matchedMeta.defaultTracks,
              panelCount: matchedMeta.defaultPanels,
              openingDirection: matchedMeta.isOpenable ? 'swing-left' : 'slide-left',
              profileSeries: '60mm',
              reinforcementThickness: '1.5mm GI',
              hsnCode: matchedRateRow?.defaultHsnSac || hsnCode,
              gstRate: itemGstRate,
              taxCategory: matchedRateRow?.defaultTaxCategory || 'taxable',
              uqc: matchedRateRow?.uqc || 'SQF',
            };
          });
          onUpdateItems([...baseItems, ...newItems]);
        }}
      />

      <VoiceEstimateModal
        isOpen={isVoiceOpen}
        onClose={() => setIsVoiceOpen(false)}
        orgId={orgId}
        subscriptionTier={subscriptionTier}
        onConfirmRows={(rows: OcrExtractedRow[]) => {
          const baseItems = [...items];
          const newItems: QuotationItem[] = rows.map((row, idx) => {
            const qLower = row.typology.toLowerCase();
            const matchedMeta =
              PRODUCT_TYPOLOGIES.find(
                (t) =>
                  t.name.toLowerCase() === qLower ||
                  t.name.toLowerCase().includes(qLower) ||
                  qLower.includes(t.name.toLowerCase())
              ) || PRODUCT_TYPOLOGIES[0];
            const matchedRateRow = rateSheet.find((r) => r.id === matchedMeta.id);
            const rawWidth = row.width > 0 ? row.width : 48;
            const rawHeight = row.height > 0 ? row.height : 60;
            const unit = row.unit;
            const widthInInches = toInches(rawWidth, unit === 'in-soot' ? 'in' : unit);
            const heightInInches = toInches(rawHeight, unit === 'in-soot' ? 'in' : unit);
            const areaPerUnitSqFt = calculateAreaSqFt(widthInInches, heightInInches);
            const qty = Math.max(1, row.qty || 1);
            const totalAreaSqFt = Number((areaPerUnitSqFt * qty).toFixed(2));
            const baseRate = matchedRateRow?.baseRatePerSqFt || matchedMeta.baseRatePerSqFt;
            const importedAccessories: ItemAccessories = {
              heavyDutyRollers: matchedMeta.isSliding,
              crescentLock: matchedMeta.isSliding,
              mosquitoMesh: false,
              siteFitting: true,
              steelReinforcement: true,
              georgianBars: false,
              exhaustFanCutout: matchedMeta.isVentilator,
            };
            const hardwarePerUnit = getHardwareCostPerUnit(importedAccessories);
            const itemGstRate = matchedRateRow?.defaultGstRate ?? gstRate;
            const calc = calculateItemCost(
              areaPerUnitSqFt,
              qty,
              baseRate,
              hardwarePerUnit,
              importedAccessories,
              fittingRatePerSqFt,
              'auto',
              undefined,
              itemGstRate
            );
            return {
              id: `voice-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
              itemNumber: baseItems.length + idx + 1,
              name: row.typology || matchedMeta.name,
              locationTag: row.locationTag || `Opening ${baseItems.length + idx + 1}`,
              typologyId: matchedMeta.id,
              category: matchedMeta.category,
              unit,
              rawWidth,
              rawHeight,
              widthInInches,
              heightInInches,
              quantity: qty,
              areaPerUnitSqFt,
              totalAreaSqFt,
              glassPackage,
              profileBrand,
              colorFoil,
              accessories: importedAccessories,
              ratePerSqFt: baseRate,
              hardwareCostPerUnit: hardwarePerUnit,
              meshCostPerSqFt: 0,
              fittingCostPerSqFt: fittingRatePerSqFt,
              subtotal: calc.subtotal,
              gstAmount: calc.gstAmount,
              itemTotal: calc.subtotal,
              trackCount: matchedMeta.defaultTracks,
              panelCount: matchedMeta.defaultPanels,
              openingDirection: matchedMeta.isOpenable ? 'swing-left' : 'slide-left',
              profileSeries: '60mm',
              reinforcementThickness: '1.2mm GI Galvanized',
              hsnCode: '39252000',
              gstRate: itemGstRate,
            };
          });
          onUpdateItems([...baseItems, ...newItems]);
        }}
      />

      {currentStep === 1 && isCustomerSelected && step1Mode === 'existing' && (
        <div className="md:hidden fixed bottom-[calc(3.5rem+env(safe-area-inset-bottom))] inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-700 px-3 py-2 flex items-center justify-between gap-3 shadow-lg">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
              Selected Client
            </div>
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
              {customer.name}
              {customer.city ? ` • ${customer.city}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCurrentStep(2)}
            className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sm shrink-0 cursor-pointer"
          >
            <span>Step 2: Add Items</span>
            <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
          </button>
        </div>
      )}

      {currentStep === 2 && Boolean(typologyId) && (widthInInches > 0 || heightInInches > 0 || Boolean(editingItemId)) && (
        <div className="md:hidden fixed bottom-[calc(3.5rem+env(safe-area-inset-bottom))] inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-700 px-3 py-2 flex items-center justify-between gap-3 shadow-lg">
          <div className="min-w-0">
            <div className="text-[10.5px] font-mono text-slate-500 truncate">
              {totalAreaSqFt.toFixed(2)} sq.ft • {quantity} {quantity === 1 ? 'unit' : 'units'}
            </div>
            <div className="text-sm font-extrabold font-mono text-slate-900 dark:text-slate-100">
              {formatINR(costBreakdown.subtotal)}
            </div>
          </div>
          <button
            type="button"
            disabled={!typologyId || widthInInches <= 0 || heightInInches <= 0 || quantity <= 0}
            onClick={handleAddOrUpdateItem}
            className={`h-10 px-4 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 shadow-sm shrink-0 ${
              typologyId && widthInInches > 0 && heightInInches > 0 && quantity > 0
                ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
          >
            <PlusCircle className="w-4 h-4" />
            <span>{editingItemId ? 'Update Item' : 'Add to Quote'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
