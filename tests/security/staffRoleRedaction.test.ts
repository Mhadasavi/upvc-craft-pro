import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { canViewCostAndMargins } from '../../src/core/tenancy';
import { LivePricingCard } from '../../src/components/quotation/LivePricingCard';
import { ConfigurationForm } from '../../src/components/quotation/ConfigurationForm';
import { WorkshopView } from '../../src/components/views/WorkshopView';
import { ProductsRatesView } from '../../src/components/views/ProductsRatesView';
import { INITIAL_RATE_SHEET } from '../../src/data/initialData';
import { BusinessProfile, FabricationJobCard, RawMaterialStockItem } from '../../src/types';

const SAMPLE_PROFILE: BusinessProfile = {
  shopName: 'Apex uPVC Systems',
  tagline: 'Precision Fenestration',
  ownerName: 'Rakesh Sharma',
  role: 'Owner',
  mobile: '9876543210',
  email: 'sales@apexupvc.in',
  address: 'Plot 12, Industrial Area',
  city: 'Noida',
  state: 'Uttar Pradesh',
  pinCode: '201301',
  gstin: '09AABCU9603R1ZL',
  bankName: 'HDFC Bank',
  accountNo: '1234567890',
  ifscCode: 'HDFC0001234',
  upiId: 'apex@hdfcbank',
  rateTier: 'Standard',
  termsAndConditions: [],
};

const SAMPLE_JOB: FabricationJobCard = {
  id: 'job-1',
  jobNumber: 'JOB-26-001',
  quoteNumber: 'QUO-26-001',
  customerId: 'cust-1',
  customerName: 'Vikram Mehta',
  siteLabel: 'Sector 44',
  stage: 'cutting',
  scheduledStartDate: '17 Dec 2026',
  assignedTeam: 'Team Alpha',
  measurements: [
    {
      id: 'm-1',
      roomTag: 'Living Room',
      openingLabel: '2-Track Window',
      widthMm: 1219,
      heightMm: 1524,
      measuredDate: '17 Dec 2026',
    },
  ],
  items: [],
  barLengthMm: 6000,
  estimatedMaterialCost: 17400,
  actualMaterialCost: 16250,
  labourCost: 3500,
  wastageCost: 750,
  quotedRevenue: 30000,
};

const SAMPLE_STOCK: RawMaterialStockItem[] = [
  {
    id: 'stk-1',
    sku: 'PRF-60-WHT',
    name: '60mm Outer Frame Bar',
    materialType: 'profile_bar',
    unit: 'BAR_6M',
    currentQty: 25,
    minAlertQty: 5,
    avgUnitCost: 1450,
  },
];

test('canViewCostAndMargins enforces role-based access control for staff vs privileged roles', () => {
  assert.equal(canViewCostAndMargins('staff'), false);
  assert.equal(canViewCostAndMargins('owner'), true);
  assert.equal(canViewCostAndMargins('admin'), true);
  assert.equal(canViewCostAndMargins('accountant'), true);
  assert.equal(canViewCostAndMargins(undefined), true);
});

test('LivePricingCard hides internal profile cost breakdown for staff while preserving customer selling total', () => {
  const baseProps = {
    totalAreaSqFt: 40,
    quantity: 2,
    ratePerSqFt: 420,
    defaultRatePerSqFt: 420,
    pricingMode: 'auto' as const,
    customRatePerSqFt: 420,
    fixedUnitPrice: 10000,
    onChangePricingMode: () => {},
    onChangeCustomRate: () => {},
    onChangeFixedUnitPrice: () => {},
    materialBase: 17400,
    hardwareTotal: 1200,
    fittingTotal: 1600,
    meshTotal: 1400,
    subtotal: 21600,
    gstAmount: 3888,
    totalWithGst: 25488,
  };

  const ownerHtml = renderToStaticMarkup(React.createElement(LivePricingCard, { ...baseProps, orgRole: 'owner' }));
  assert.match(ownerHtml, /Profile \+ Glass Base/);
  assert.match(ownerHtml, /Hardware &amp; Rollers/);
  assert.match(ownerHtml, /Installation &amp; Mesh/);
  assert.match(ownerHtml, /Auto \(₹420\)/);

  const staffHtml = renderToStaticMarkup(React.createElement(LivePricingCard, { ...baseProps, orgRole: 'staff' }));
  assert.doesNotMatch(staffHtml, /Profile \+ Glass Base/);
  assert.doesNotMatch(staffHtml, /Hardware &amp; Rollers/);
  assert.doesNotMatch(staffHtml, /Installation &amp; Mesh/);
  assert.doesNotMatch(staffHtml, /Auto \(₹420\)/);
  assert.doesNotMatch(staffHtml, /Sheet rate:/);
  assert.match(staffHtml, /Customer Selling Price/);
  assert.match(staffHtml, /21,600/);
  assert.match(staffHtml, /25,488/);
});

test('ConfigurationForm hides internal fabrication surcharge rates for staff while keeping measurement & add-item controls', () => {
  const baseProps = {
    typologyId: '2track-sliding-win' as const,
    rawWidth: 48,
    rawHeight: 60,
    rawWidthSoot: 4,
    rawHeightSoot: 0,
    unit: 'in-soot' as const,
    quantity: 1,
    locationTag: 'Living Room',
    glassPackage: '5mm Clear Float (Toughened)',
    profileBrand: 'Kommerling White',
    colorFoil: 'white' as const,
    accessories: {
      heavyDutyRollers: true,
      crescentLock: true,
      mosquitoMesh: true,
      siteFitting: true,
      steelReinforcement: true,
      georgianBars: true,
      exhaustFanCutout: false,
    },
    fittingRatePerSqFt: 40,
    trackCount: 2,
    panelCount: 2,
    openingDirection: 'slide-left' as const,
    isEditing: false,
    initialAdvancedMode: true,
    onUpdateWidth: () => {},
    onUpdateHeight: () => {},
    onUpdateWidthSoot: () => {},
    onUpdateHeightSoot: () => {},
    onUpdateUnit: () => {},
    onUpdateQuantity: () => {},
    onUpdateLocationTag: () => {},
    onUpdateGlassPackage: () => {},
    onUpdateProfileBrand: () => {},
    onUpdateColorFoil: () => {},
    onToggleAccessory: () => {},
    onUpdateFittingRate: () => {},
    onUpdateTrackCount: () => {},
    onUpdatePanelCount: () => {},
    onUpdateOpeningDirection: () => {},
    onSubmitItem: () => {},
  };

  const ownerHtml = renderToStaticMarkup(React.createElement(ConfigurationForm, { ...baseProps, orgRole: 'owner' }));
  assert.match(ownerHtml, /\+₹15\/sq\.ft/);
  assert.match(ownerHtml, /\+₹35\/sq\.ft/);
  assert.match(ownerHtml, /₹40\/sq\.ft/);

  const staffHtml = renderToStaticMarkup(React.createElement(ConfigurationForm, { ...baseProps, orgRole: 'staff' }));
  assert.doesNotMatch(staffHtml, /\+₹15\/sq\.ft/);
  assert.doesNotMatch(staffHtml, /\+₹35\/sq\.ft/);
  assert.doesNotMatch(staffHtml, /₹40\/sq\.ft/);
  assert.match(staffHtml, /In \+ Soot/);
  assert.match(staffHtml, /1231\.9 mm/);
  assert.match(staffHtml, /Add Item to Current Quotation/);
});

test('WorkshopView redacts job costs, profit margins, and raw material avg costs when active role is staff', () => {
  const baseProps = {
    profile: SAMPLE_PROFILE,
    customers: [],
    quotations: [],
    challans: [],
    jobs: [SAMPLE_JOB],
    stockItems: SAMPLE_STOCK,
    stockMovements: [],
    serviceTickets: [],
    onSaveChallan: () => {},
    onDeleteChallan: () => {},
    onConvertChallansToInvoice: () => {},
    onSaveJob: () => {},
    onDeleteJob: () => {},
    onSaveStockItem: () => {},
    onRecordStockMovement: () => {},
    onSaveServiceTicket: () => {},
  };

  const ownerHtml = renderToStaticMarkup(React.createElement(WorkshopView, { ...baseProps, orgRole: 'owner' }));
  assert.match(ownerHtml, /Est\. Margin:/);
  assert.match(ownerHtml, /Actual Material Cost/);
  assert.match(ownerHtml, /Net Direct Cost/);
  assert.match(ownerHtml, /16250|16,250/);

  const staffHtml = renderToStaticMarkup(React.createElement(WorkshopView, { ...baseProps, orgRole: 'staff' }));
  assert.doesNotMatch(staffHtml, /Est\. Margin:/);
  assert.doesNotMatch(staffHtml, /Quoted Revenue:/);
  assert.doesNotMatch(staffHtml, /Actual Material Cost/);
  assert.doesNotMatch(staffHtml, /Labour &amp; Fitting Cost/);
  assert.doesNotMatch(staffHtml, /Scrap \/ Wastage Cost/);
  assert.doesNotMatch(staffHtml, /Net Direct Cost/);
  assert.doesNotMatch(staffHtml, /16,250|17400|1,450/);
  assert.match(staffHtml, /JOB-26-001/);
  assert.match(staffHtml, /6m Bar Plan/);
});

test('ProductsRatesView hides base rates and cost pricing inputs when active role is staff', () => {
  const baseProps = {
    rateSheet: INITIAL_RATE_SHEET,
    onUpdateRateSheet: () => {},
  };

  const ownerHtml = renderToStaticMarkup(React.createElement(ProductsRatesView, { ...baseProps, orgRole: 'owner' }));
  assert.match(ownerHtml, /Avg Base Rate/);
  assert.match(ownerHtml, /Base Rate \(₹\)/);

  const staffHtml = renderToStaticMarkup(React.createElement(ProductsRatesView, { ...baseProps, orgRole: 'staff' }));
  assert.doesNotMatch(staffHtml, /Avg Base Rate/);
  assert.doesNotMatch(staffHtml, /Base Rate \(₹\)/);
  assert.match(staffHtml, /Cost Rates Hidden \(Staff\)/);
  assert.match(staffHtml, /2-Track Sliding Window/);
});
