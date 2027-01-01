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

export type MeasurementUnit = 'in' | 'mm' | 'cm' | 'ft' | 'soot' | 'in-soot';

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

export type SashPanelType = 'glass' | 'mesh' | 'fixed';

export type SashSlideDirection = 'left' | 'right' | 'bi';

export type PricingMode = 'auto' | 'custom_sqft' | 'fixed_unit';

export type TaxpayerScheme = 'regular' | 'composition' | 'unregistered';

export type TaxCategory = 'taxable' | 'exempt' | 'nil' | 'non_gst';

export type DiscountType = 'percent' | 'amount';

export type TaxPricingMode = 'exclusive' | 'inclusive';

export type CustomerType = 'registered' | 'unregistered' | 'composition' | 'sez' | 'export';

export type RateSheetItemType = 'finished_goods' | 'raw_material' | 'service' | 'charge';

export type SupplyNature = 'goods' | 'composite_installation' | 'service';

export type Gstr2bStatus = 'pending_verification' | 'matched_2b' | 'mismatch_missing' | 'ineligible_17_5';

export type PaymentMode = 'UPI' | 'NEFT' | 'Cash' | 'Cheque' | 'Card';

export type InvoiceEditPolicy = 'flexible' | 'strict_lock';

export type InvoiceDocumentType = 'tax_invoice' | 'bill_of_supply' | 'commercial_bill';

export type EInvoiceStatus = 'not_applicable' | 'pending' | 'generated' | 'failed' | 'cancelled';

export type EInvoiceApplicabilityMode = 'disabled' | 'voluntary' | 'mandatory';

export type EInvoiceGenerationMode = 'manual' | 'nic_json' | 'gsp_api';

export type EInvoiceEnforcementPolicy = 'flexible' | 'strict';

export interface EInvoiceConfig {
  mode: EInvoiceApplicabilityMode;
  generationMode?: EInvoiceGenerationMode;
  enforcement?: EInvoiceEnforcementPolicy;
  includeB2B?: boolean;
  includeSezExport?: boolean;
  includeCreditDebitNotes?: boolean;
  autoSkipB2C?: boolean;
  showUpiQrOnB2C?: boolean;
}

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
  rawWidthSoot?: number;
  rawHeightSoot?: number;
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
  sashTypes?: SashPanelType[];
  sashDirections?: SashSlideDirection[];
  openingDirection: OpeningDirection;
  profileSeries: string;
  reinforcementThickness: string;
  hsnCode?: string;
  gstRate?: number; // 0, 5, 12, 18, 28
  cessRate?: number; // optional GST Compensation Cess %
  taxCategory?: TaxCategory;
  taxPricingMode?: TaxPricingMode;
  discountType?: DiscountType;
  discountValue?: number;
  uqc?: string; // e.g., 'SQF' | 'NOS'
}

export interface CustomerSiteAddress {
  id: string;
  label: string;
  address: string;
  city: string;
  state?: string;
  pinCode?: string;
  gstin?: string;
  isDefault?: boolean;
}

export interface Customer {
  id: string;
  name: string;
  companyName?: string;
  mobile: string;
  address: string;
  city: string;
  state?: string;
  gstin?: string;
  customerType?: CustomerType;
  email?: string;
  shippingAddress?: string;
  shippingCity?: string;
  shippingState?: string;
  shippingPinCode?: string;
  shippingGstin?: string;
  sameAsBilling?: boolean;
  deliverySites?: CustomerSiteAddress[];
  selectedSiteId?: string;
  creditLimit?: number;
  paymentTermsDays?: number;
  openingBalance?: number;
  gstinVerifiedAt?: string;
  gstinVerificationNote?: string;
  sezLutNumber?: string;
}

export type QuotationStatus = 'draft' | 'pending_approval' | 'sent' | 'confirmed' | 'invoiced';

export interface ExtraCharge {
  id: string;
  label: string;
  amount: number;
  hsnCode?: string;
  gstRate?: number;
  cessRate?: number;
  taxCategory?: TaxCategory;
}

export interface QuotationRevision {
  revisionNumber: number;
  savedAt: string;
  quoteNumber: string;
  grandTotal: number;
  items: QuotationItem[];
  notes?: string;
}

export interface QuotationSitePhoto {
  id: string;
  url: string;
  caption?: string;
  uploadedAt: string;
}

export type ProjectTag = 'Urgent' | 'Villa' | 'Builder' | 'Commercial' | 'Repeat';

export const PROJECT_TAGS: ProjectTag[] = [
  'Urgent',
  'Villa',
  'Builder',
  'Commercial',
  'Repeat',
];

export interface QuotationPackageTier {
  id: string;
  label: string;
  description?: string;
  rateMultiplier?: number;
  items: QuotationItem[];
  subtotal?: number;
  gstAmount?: number;
  grandTotal?: number;
}

export interface Quotation {
  id: string;
  quoteNumber: string;
  date: string;
  validUntil: string;
  customer: Customer;
  items: QuotationItem[];
  status: QuotationStatus;
  supplyNature?: SupplyNature;
  taxPricingMode?: TaxPricingMode;
  gstRate?: number;
  notes?: string;
  deliveryTimeline?: string;
  paymentTerms?: string;
  createdAt?: string;
  extraCharges?: ExtraCharge[];
  discountType?: DiscountType;
  discountValue?: number;
  autoRoundOff?: boolean;
  roundOff?: number;
  shareToken?: string;
  revisionNumber?: number;
  revisions?: QuotationRevision[];
  approvedAt?: string;
  approvedByName?: string;
  customerSignatureUrl?: string;
  sitePhotos?: QuotationSitePhoto[];
  packageTiers?: QuotationPackageTier[];
  selectedPackageTierId?: string;
  tags?: ProjectTag[];
}

export interface PaymentRecord {
  id: string;
  date: string;
  amount: number;
  mode: PaymentMode;
  refNo: string;
  notes?: string;
  receiptNumber?: string;
  receiptBatchId?: string;
  isServiceAdvance?: boolean;
  serviceGstRate?: number;
}

export interface CustomerReceiptAllocation {
  invoiceId: string;
  invoiceNumber: string;
  amount: number;
}

export interface CustomerReceipt {
  id: string;
  receiptNumber: string;
  date: string;
  customerId: string;
  customerName: string;
  customerGstin?: string;
  totalAmount: number;
  mode: PaymentMode;
  refNo: string;
  isServiceAdvance?: boolean;
  serviceGstRate?: number;
  allocations: CustomerReceiptAllocation[];
  unappliedAmount: number;
  notes?: string;
  createdAt?: string;
}

export type EWayBillTransportMode = 'Road' | 'Rail' | 'Air' | 'Ship';
export type EWayBillVehicleType = 'Regular' | 'Over Dimensional Cargo';
export type EWayBillGspProvider = 'sandbox' | 'cleartax' | 'mastersindia' | 'custom';
export type EWayBillPartMode = 'combined' | 'part_a';
export type EWayBillSubSupplyType = 'supply' | 'job_work' | 'skd_ckd' | 'own_use' | 'export' | 'others';

export interface InvoiceRateBreakupRow {
  gstRate: number;
  cessRate?: number;
  taxCategory: TaxCategory;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount?: number;
  totalTax: number;
}

export interface InvoiceTaxSnapshot {
  taxpayerScheme: TaxpayerScheme;
  documentType: InvoiceDocumentType;
  sellerName: string;
  sellerGstin: string;
  sellerAddress?: string;
  sellerState?: string;
  sellerPinCode?: string;
  placeOfSupply: string;
  supplyType: 'intra' | 'inter' | 'non_gst';
  supplyReason: string;
  grossSubtotal: number;
  itemDiscountTotal: number;
  billDiscountAmount: number;
  taxableSubtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  cessTotal?: number;
  totalGst: number;
  roundOff: number;
  grandTotal: number;
  rateBreakup: InvoiceRateBreakupRow[];
  frozenAt: string;
}

export interface EWayBillGspConfig {
  enabled?: boolean;
  provider: EWayBillGspProvider;
  environment?: 'sandbox' | 'production';
  defaultDistanceKm?: number;
  // Legacy optional fields kept read-only/redacted during cleanup; never stored in frontend/db settings
  proxyUrl?: string;
  apiKey?: string;
  clientId?: string;
  clientSecret?: string;
  nicUsername?: string;
  nicPassword?: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  quotationId: string;
  quoteNumber: string;
  date: string;
  dueDate: string;
  deliveryDate?: string;
  vehicleNumber?: string;
  placeOfSupply?: string;
  eWayBillNumber?: string;
  eWayBillDate?: string;
  eWayBillValidUpto?: string;
  eWayBillDistanceKm?: number;
  transportMode?: EWayBillTransportMode;
  vehicleType?: EWayBillVehicleType;
  eWayBillPartMode?: EWayBillPartMode;
  eWayBillSubSupplyType?: EWayBillSubSupplyType;
  shipToGstin?: string;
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
  status: 'draft' | 'pending' | 'partially_paid' | 'paid' | 'cancelled';
  documentType?: InvoiceDocumentType;
  supplyNature?: SupplyNature;
  isSezWithoutTax?: boolean;
  lutNumber?: string;
  isDraft?: boolean;
  issuedAt?: string;
  cancelledAt?: string;
  cancelReason?: string;
  discountType?: DiscountType;
  discountValue?: number;
  taxSnapshot?: InvoiceTaxSnapshot;
  irn?: string;
  ackNo?: string;
  ackDate?: string;
  signedQrData?: string;
  eInvoiceStatus?: EInvoiceStatus;
  payments: PaymentRecord[];
  notes?: string;
  extraCharges?: ExtraCharge[];
  roundOff?: number;
}

export interface CreditDebitNote {
  id: string;
  noteNumber: string;
  type: 'credit' | 'debit';
  noteDate: string;
  originalInvoiceId: string;
  originalInvoiceNumber: string;
  originalInvoiceDate: string;
  customerName: string;
  customerGstin?: string;
  placeOfSupply?: string;
  supplyType: 'intra' | 'inter' | 'non_gst';
  hsnCode: string;
  reason: string;
  taxableAmount: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
  status: 'issued' | 'cancelled';
  notes?: string;
  createdAt?: string;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  orgId?: string;
  operationId?: string;
  entityType:
    | 'invoice'
    | 'note'
    | 'purchase'
    | 'settings'
    | 'backup'
    | 'receipt'
    | 'vendor'
    | 'customer'
    | 'product'
    | 'quotation'
    | 'challan'
    | 'job'
    | 'stock'
    | 'offcut'
    | 'ticket'
    | 'expense'
    | 'team';
  entityId: string;
  entityLabel: string;
  action: string;
  provider?: string;
  environment?: string;
  outcome?: 'success' | 'failure' | 'blocked' | 'unknown';
  details: string;
}

export type PurchaseCategory =
  | 'Profiles & Extrusions'
  | 'Glass & Glazing'
  | 'Hardware & Mesh'
  | 'Freight & Services'
  | 'Consumables & Tools'
  | 'Other';

export interface PurchaseLineItem {
  id: string;
  description: string;
  hsnCode: string;
  category: PurchaseCategory;
  taxableAmount: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  itcEligible: boolean;
}

export interface Vendor {
  id: string;
  name: string;
  companyName?: string;
  gstin?: string;
  mobile?: string;
  email?: string;
  address?: string;
  state?: string;
  paymentTermsDays?: number;
  notes?: string;
}

export interface VendorPaymentRecord {
  id: string;
  date: string;
  amount: number;
  mode: PaymentMode;
  refNo: string;
  notes?: string;
}

export interface PurchaseEntry {
  id: string;
  billNumber: string;
  billDate: string; // YYYY-MM-DD or DD MMM YYYY
  vendorId?: string;
  vendorName: string;
  vendorGstin?: string;
  placeOfSupply?: string;
  hsnCode: string;
  category: PurchaseCategory;
  items?: PurchaseLineItem[];
  taxableAmount: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
  itcEligible: boolean;
  gstr2bStatus?: Gstr2bStatus;
  paidAmount?: number;
  paymentStatus?: 'unpaid' | 'partially_paid' | 'paid';
  payments?: VendorPaymentRecord[];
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
  taxpayerScheme?: TaxpayerScheme;
  eInvoiceEnabled?: boolean;
  eInvoiceConfig?: EInvoiceConfig;
  invoiceEditPolicy?: InvoiceEditPolicy;
  periodLockDate?: string;
  termsAndConditions: string[];
  logoUrl?: string;
  companyLogoUrl?: string; // Official company logo printed on quotations and invoices
  avatarUrl?: string; // User profile photo shown in app header only (never printed on documents)
}

export interface RateSheetItem {
  id: string;
  typologyId: ProductTypologyId | string;
  name: string;
  baseRatePerSqFt: number;
  category: ProductCategory;
  sku?: string;
  itemType?: RateSheetItemType;
  uqc?: string;
  defaultHsnSac?: string;
  defaultGstRate?: number;
  defaultTaxCategory?: TaxCategory;
  defaultPricingMode?: PricingMode;
  effectiveFrom?: string;
  isCustom?: boolean;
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

export type QuotationPrintTemplate = 'architectural' | 'compact' | 'builder_boq' | 'premium' | 'workshop';
export type InvoicePrintTemplate = 'standard' | 'compact' | 'premium';
export type DimensionDisplayMode = 'all' | 'in-mm' | 'in' | 'mm' | 'ft';

export type SubscriptionTier = 'free' | 'starter' | 'pro' | 'business';
export type SubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'cancelled';

export interface PrintOptions {
  template?: QuotationPrintTemplate | InvoicePrintTemplate;
  showCadDiagrams?: boolean;
  showDiagramDimensions?: boolean;
  showDiagramTags?: boolean;
  showDiagramArrows?: boolean;
  showLocationTags?: boolean;
  showMaterialSpecs?: boolean;
  showSignatures?: boolean;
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
  discountType?: DiscountType;
  discountValue?: number;
  supplyNature?: SupplyNature;
  approvedAt?: string;
  approvedByName?: string;
  customerSignatureUrl?: string;
  sitePhotos?: QuotationSitePhoto[];
  packageTiers?: QuotationPackageTier[];
  selectedPackageTierId?: string;
  subscriptionTier?: SubscriptionTier;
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
  requireApprovalForStaffQuotes?: boolean;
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
  taxpayerScheme?: TaxpayerScheme;
  eInvoiceEnabled?: boolean;
  eInvoiceConfig?: EInvoiceConfig;
  invoiceEditPolicy?: InvoiceEditPolicy;
  periodLockDate?: string;
  creditNotePrefix?: string;
  debitNotePrefix?: string;
  startingNoteSequence?: number;
  receiptPrefix?: string;
  startingReceiptSequence?: number;
}

export interface ProfileBrandOption {
  id: string;
  name: string;
  series?: string;
  foilColor: ProfileFoilColor;
  origin?: 'European' | 'Indian' | 'Global';
}

export type ProfileSeriesCategory =
  | 'casement'
  | 'sliding_2track'
  | 'sliding_2_5track'
  | 'sliding_3track'
  | 'villa'
  | 'lift_slide'
  | 'bifold';

export interface ProfileSeriesSpec {
  id: string;
  category: ProfileSeriesCategory;
  name: string;
  depthsMm: number[];
  depthRangeLabel: string;
  notes: string;
}

export type GlassMatrixCategory = 'SGU' | 'DGU' | 'Acoustic Laminated' | 'TGU';

export interface GlassMatrixOption {
  id: string;
  label: string;
  value: string;
  category: GlassMatrixCategory;
  thicknessMm: string;
  rateDeltaPerSqFt: number;
}

export interface AncillaryCatalogItem {
  id: string;
  sku: string;
  name: string;
  category:
    | 'couplers'
    | 'packers'
    | 'trims'
    | 'infill'
    | 'mesh'
    | 'wall_panels';
  unit: string;
  defaultHsnSac: string;
  defaultGstRate: number;
  baseRate: number;
  description: string;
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

export type OrgRole = 'owner' | 'admin' | 'accountant' | 'staff';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  shopName: string;
  role: 'super_admin' | 'user';
  status: 'active' | 'pending' | 'suspended';
  orgId?: string;
  orgRole?: OrgRole;
  subscriptionTier?: SubscriptionTier;
  subscriptionStatus?: SubscriptionStatus;
  subscriptionExpiresAt?: string;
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
  orgId?: string;
  orgName?: string;
  subscriptionTier?: SubscriptionTier;
  subscriptionStatus?: SubscriptionStatus;
  subscriptionExpiresAt?: string;
  subscriptionNotes?: string;
  aiUsageThisMonth?: number;
}

export type IndustryType = 'upvc_fenestration' | 'aluminium' | 'wooden_doors' | 'architectural_gates' | 'interiors_services';

export interface OrgMemberRecord {
  id: string;
  orgId: string;
  userId: string;
  email?: string;
  fullName?: string;
  role: OrgRole;
  status: 'active' | 'invited' | 'suspended';
  createdAt?: string;
}

export interface OrgGstinRecord {
  id: string;
  orgId: string;
  gstin: string;
  legalName?: string;
  tradeName?: string;
  stateCode?: string;
  isDefault: boolean;
  environment: 'sandbox' | 'production';
}

export type ChallanReason = 'installation_batch' | 'job_work' | 'warranty_replacement' | 'own_use' | 'return';

export interface DeliveryChallan {
  id: string;
  challanNumber: string;
  challanDate: string;
  reason: ChallanReason;
  customer: Customer;
  items: QuotationItem[];
  placeOfSupply?: string;
  vehicleNumber?: string;
  transporterName?: string;
  transporterId?: string;
  eWayBillNumber?: string;
  status: 'open' | 'delivered' | 'invoiced' | 'cancelled';
  linkedInvoiceId?: string;
  linkedInvoiceNumber?: string;
  notes?: string;
  totalEstimatedValue: number;
  createdAt?: string;
}

export type JobStage =
  | 'measured'
  | 'confirmed'
  | 'cutting'
  | 'welding'
  | 'glazing'
  | 'qc_passed'
  | 'dispatched'
  | 'installed';

export interface SiteMeasurementRecord {
  id: string;
  roomTag: string;
  openingLabel: string;
  widthMm: number;
  heightMm: number;
  quotedWidthMm?: number;
  quotedHeightMm?: number;
  siteWidthMm?: number;
  siteHeightMm?: number;
  isLocked?: boolean;
  varianceOverrideNote?: string;
  sillCheck?: string;
  plumbNotes?: string;
  measuredDate: string;
}

export interface OffcutInventoryItem {
  id: string;
  profileBrand: string;
  profileSeries: string;
  finish: string;
  lengthMm: number;
  quantity: number;
  sourceJobId?: string;
  sourceJobNumber?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface FabricationJobCard {
  id: string;
  jobNumber: string;
  quotationId?: string;
  quoteNumber?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  customerId?: string;
  customerName: string;
  siteLabel?: string;
  stage: JobStage;
  scheduledStartDate?: string;
  targetHandoverDate?: string;
  installedDate?: string;
  assignedTeam?: string;
  measurements: SiteMeasurementRecord[];
  items: QuotationItem[];
  barLengthMm: number;
  estimatedMaterialCost: number;
  actualMaterialCost: number;
  labourCost: number;
  wastageCost: number;
  quotedRevenue: number;
  notes?: string;
  createdAt?: string;
}

export type RawMaterialType = 'profile_bar' | 'glass_sheet' | 'reinforcement' | 'hardware' | 'mesh_gasket' | 'consumable';

export interface RawMaterialStockItem {
  id: string;
  sku: string;
  name: string;
  materialType: RawMaterialType;
  unit: string;
  standardLengthMm?: number;
  currentQty: number;
  minAlertQty: number;
  reorderLevel?: number;
  avgUnitCost: number;
  brand?: string;
  colorFoil?: string;
}

export interface StockMovement {
  id: string;
  stockItemId: string;
  movementType: 'inward_purchase' | 'issue_to_job' | 'offcut_return' | 'scrap_wastage' | 'adjustment';
  quantity: number;
  unitCost: number;
  referenceId?: string;
  referenceLabel?: string;
  notes?: string;
  movementDate: string;
  createdAt?: string;
}

export interface ServiceTicket {
  id: string;
  ticketNumber: string;
  customerId?: string;
  customerName: string;
  invoiceId?: string;
  invoiceNumber?: string;
  jobId?: string;
  handoverDate: string;
  issueSummary: string;
  serviceType: 'free_warranty' | 'chargeable_repair';
  status: 'open' | 'scheduled' | 'resolved' | 'closed';
  visitDate?: string;
  chargeAmount: number;
  linkedChallanId?: string;
  linkedInvoiceId?: string;
  notes?: string;
  createdAt?: string;
}

export interface ExpenseEntry {
  id: string;
  expenseDate: string;
  category: string;
  description: string;
  payeeName?: string;
  paymentMode: PaymentMode;
  amount: number;
  refNo?: string;
  notes?: string;
  createdAt?: string;
}

export interface BankTransaction {
  id: string;
  txnDate: string;
  description: string;
  refNo?: string;
  creditAmount: number;
  debitAmount: number;
  reconciliationStatus: 'unmatched' | 'matched_receipt' | 'matched_vendor' | 'matched_expense' | 'ignored';
  matchedEntityId?: string;
  matchedEntityLabel?: string;
}

export type LeadStage =
  | 'New Enquiry'
  | 'Site Measured'
  | 'Quote Sent'
  | 'Follow-Up Due'
  | 'Won'
  | 'Lost';

export const LEAD_STAGES: LeadStage[] = [
  'New Enquiry',
  'Site Measured',
  'Quote Sent',
  'Follow-Up Due',
  'Won',
  'Lost',
];

export interface CrmLead {
  id: string;
  customerName: string;
  phone: string;
  siteArea: string;
  estimatedSqFt: number;
  stage: LeadStage;
  nextFollowUpDate: string;
  notes?: string;
  linkedCustomerId?: string;
  linkedQuoteId?: string;
  tags?: ProjectTag[];
  lastContactedAt?: string;
  createdAt?: string;
}

export type WorkspaceMode = 'quick' | 'pro';

export interface AppSettings {
  quotation: QuotationSettings;
  invoice: InvoiceSettings;
  product: ProductSettings;
  customer: CustomerSettings;
  industryType?: IndustryType;
  workspaceMode?: WorkspaceMode;
  subscriptionTier?: SubscriptionTier;
  subscriptionStatus?: SubscriptionStatus;
}
