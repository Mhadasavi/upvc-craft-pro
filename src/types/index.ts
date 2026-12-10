export type ProductCategory = 'windows' | 'doors' | 'ventilators' | 'custom';

export type ProductTypologyId =
  | '2track-sliding-win'
  | '3track-sliding-win'
  | '4track-sliding-win'
  | 'casement-openable-win'
  | 'tilt-turn-win'
  | 'fixed-glazed-win'
  | 'combination-win'
  | '2track-sliding-door'
  | '3track-sliding-door'
  | 'casement-door'
  | 'french-door'
  | 'fixed-sliding-door'
  | 'folding-bifold-door'
  | 'upvc-louver-vent'
  | 'top-hung-vent'
  | 'fixed-glass-partition'
  | 'custom-upvc-product';

export type MeasurementUnit = 'in' | 'mm' | 'ft';

export type OpeningDirection =
  | 'slide-left'
  | 'slide-right'
  | 'slide-bi'
  | 'swing-left'
  | 'swing-right'
  | 'tilt-turn'
  | 'bifold-left'
  | 'fixed';

export type ProfileFoilColor = 'white' | 'wooden' | 'grey';

export type PricingMode = 'auto' | 'custom_sqft' | 'fixed_unit';

export interface ProductTypologyMeta {
  id: ProductTypologyId;
  name: string;
  category: ProductCategory;
  badge: string;
  description: string;
  defaultTracks: number;
  defaultPanels: number;
  isDoor: boolean;
  isOpenable: boolean;
  isSliding: boolean;
  isVentilator: boolean;
  baseRatePerSqFt: number;
}

export interface ItemAccessories {
  heavyDutyRollers: boolean;
  crescentLock: boolean;
  mosquitoMesh: boolean;
  siteFitting: boolean;
  steelReinforcement: boolean;
  georgianBars: boolean;
  exhaustFanCutout: boolean;
  touchLock?: boolean;
  frictionStay?: boolean;
  multipointLock?: boolean;
  doorHandleKey?: boolean;
}

export interface QuotationItem {
  id: string;
  itemNumber: number;
  name: string;
  locationTag: string;
  typologyId: ProductTypologyId;
  category: ProductCategory;
  unit: MeasurementUnit;
  rawWidth: number;
  rawHeight: number;
  widthInInches: number;
  heightInInches: number;
  quantity: number;
  areaPerUnitSqFt: number;
  totalAreaSqFt: number;
  glassPackage: string;
  profileBrand: string;
  colorFoil: ProfileFoilColor;
  accessories: ItemAccessories;
  pricingMode?: PricingMode;
  fixedUnitPrice?: number;
  ratePerSqFt: number;
  hardwareCostPerUnit: number;
  fittingCostPerSqFt: number;
  meshCostPerSqFt: number;
  subtotal: number;
  gstAmount: number;
  itemTotal: number;
  // Advanced configuration
  trackCount: number;
  panelCount: number;
  openingDirection: OpeningDirection;
  profileSeries: string;
  reinforcementThickness: string;
  hsnCode?: string;
}

export interface Customer {
  id: string;
  name: string;
  companyName?: string;
  mobile: string;
  address: string;
  city: string;
  gstin?: string;
  email?: string;
  shippingAddress?: string;
  shippingCity?: string;
  shippingState?: string;
  shippingPinCode?: string;
  sameAsBilling?: boolean;
}

export type QuotationStatus = 'draft' | 'sent' | 'confirmed' | 'invoiced';

export interface ExtraCharge {
  id: string;
  label: string;
  amount: number;
}

export interface Quotation {
  id: string;
  quoteNumber: string;
  date: string;
  validUntil: string;
  customer: Customer;
  items: QuotationItem[];
  status: QuotationStatus;
  notes?: string;
  deliveryTimeline?: string;
  paymentTerms?: string;
  createdAt?: string;
  extraCharges?: ExtraCharge[];
  autoRoundOff?: boolean;
  roundOff?: number;
}

export interface PaymentRecord {
  id: string;
  date: string;
  amount: number;
  mode: 'UPI' | 'NEFT' | 'Cash' | 'Cheque';
  refNo: string;
  notes?: string;
}

export type EWayBillTransportMode = 'Road' | 'Rail' | 'Air' | 'Ship';
export type EWayBillVehicleType = 'Regular' | 'Over Dimensional Cargo';
export type EWayBillGspProvider = 'sandbox' | 'cleartax' | 'mastersindia' | 'custom';

export interface EWayBillGspConfig {
  enabled?: boolean;
  provider: EWayBillGspProvider;
  environment?: 'sandbox' | 'production';
  proxyUrl?: string;
  apiKey?: string;
  clientId?: string;
  clientSecret?: string;
  nicUsername?: string;
  nicPassword?: string;
  defaultDistanceKm?: number;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  quotationId: string;
  quoteNumber: string;
  date: string;
  dueDate: string;
  vehicleNumber?: string;
  placeOfSupply?: string;
  eWayBillNumber?: string;
  eWayBillDate?: string;
  eWayBillValidUpto?: string;
  eWayBillDistanceKm?: number;
  transportMode?: EWayBillTransportMode;
  vehicleType?: EWayBillVehicleType;
  transporterId?: string;
  transporterName?: string;
  transDocNo?: string;
  transDocDate?: string;
  reverseCharge?: boolean;
  customer: Customer;
  items: QuotationItem[];
  totalAmount: number;
  advanceReceived: number;
  balanceDue: number;
  status: 'pending' | 'partially_paid' | 'paid' | 'cancelled';
  payments: PaymentRecord[];
  notes?: string;
  extraCharges?: ExtraCharge[];
  roundOff?: number;
}

export type PurchaseCategory =
  | 'Profiles & Extrusions'
  | 'Glass & Glazing'
  | 'Hardware & Mesh'
  | 'Freight & Services'
  | 'Consumables & Tools'
  | 'Other';

export interface PurchaseEntry {
  id: string;
  billNumber: string;
  billDate: string; // YYYY-MM-DD or DD MMM YYYY
  vendorName: string;
  vendorGstin?: string;
  placeOfSupply?: string;
  hsnCode: string;
  category: PurchaseCategory;
  taxableAmount: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
  itcEligible: boolean;
  notes?: string;
  createdAt?: string;
}

export interface BusinessProfile {
  shopName: string;
  tagline: string;
  ownerName: string;
  role: string;
  mobile: string;
  email: string;
  address: string;
  city: string;
  state: string;
  pinCode: string;
  gstin: string;
  bankName: string;
  accountNo: string;
  ifscCode: string;
  upiId: string;
  rateTier: string;
  termsAndConditions: string[];
  logoUrl?: string;
  companyLogoUrl?: string; // Official company logo printed on quotations and invoices
  avatarUrl?: string; // User profile photo shown in app header only (never printed on documents)
}

export interface RateSheetItem {
  id: string;
  typologyId: ProductTypologyId;
  name: string;
  baseRatePerSqFt: number;
  category: ProductCategory;
}

export interface WorkshopCutItem {
  itemTag: string;
  profileName: string;
  cutPiece: string;
  quantity: number;
  cutLengthMm: number;
  cutLengthInches: number;
  cutAngle: string;
  reinforcementLengthMm: number;
  glassSize: string;
}

export type QuotationNumberFormat =
  | 'calendar-year' // QUO-2026-1049
  | 'short-fy'      // QUO-25-26-1049
  | 'full-fy'       // QUO-2025-26-1049
  | 'custom';       // User-defined template

export type QuotationPrintTemplate = 'architectural' | 'compact' | 'premium' | 'workshop';
export type InvoicePrintTemplate = 'standard' | 'compact' | 'premium';
export type DimensionDisplayMode = 'all' | 'in-mm' | 'in' | 'mm' | 'ft';

export interface PrintOptions {
  template?: QuotationPrintTemplate | InvoicePrintTemplate;
  showCadDiagrams?: boolean;
  showBankDetails?: boolean;
  showTerms?: boolean;
  showPaymentHistory?: boolean;
  dimensionUnit?: DimensionDisplayMode;
  notes?: string;
  gstRate?: number;
  hsnCode?: string;
  declaration?: string;
  applyRoundOff?: boolean;
  roundOff?: number;
}

export interface QuotationSettings {
  numberFormat: QuotationNumberFormat;
  prefix: string;
  customTemplate: string;
  startingSequence: number;
  defaultValidityDays: number;
  defaultDeliveryTimeline: string;
  defaultPaymentTerms: string;
  defaultNotes: string;
  defaultTemplate?: QuotationPrintTemplate;
}

export interface InvoiceSettings {
  numberFormat: 'calendar-year' | 'short-fy' | 'full-fy' | 'custom';
  prefix: string;
  customTemplate: string;
  startingSequence: number;
  defaultDueDays: number;
  defaultGstRate: number;
  hsnCode: string;
  declaration: string;
  defaultTemplate?: InvoicePrintTemplate;
  ewayGsp?: EWayBillGspConfig;
}

export interface ProfileBrandOption {
  id: string;
  name: string;
  series?: string;
  foilColor: ProfileFoilColor;
}

export interface ProductSettings {
  defaultUnit: MeasurementUnit;
  defaultProfileBrand: string;
  defaultGlassPackage: string;
  defaultColorFoil: ProfileFoilColor;
  profileBrands?: ProfileBrandOption[];
  reinforcementRatePerSqFt: number;
  georgianBarsRatePerSqFt: number;
  siteFittingRatePerSqFt: number;
  mosquitoMeshRatePerSqFt: number;
  weldAllowanceMm: number;
}

export interface CustomerSettings {
  defaultCity: string;
  defaultState: string;
  autoVerifyGst: boolean;
  whatsappTemplate: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  shopName: string;
  role: 'super_admin' | 'user';
  status: 'active' | 'pending' | 'suspended';
  isLocalMode?: boolean;
}

export interface AdminUserAccount {
  id: string;
  email: string;
  fullName: string;
  shopName: string;
  role: 'super_admin' | 'user';
  status: 'active' | 'pending' | 'suspended';
  createdAt: string;
  customerCount?: number;
  quotationCount?: number;
  invoiceCount?: number;
}

export interface AppSettings {
  quotation: QuotationSettings;
  invoice: InvoiceSettings;
  product: ProductSettings;
  customer: CustomerSettings;
}
