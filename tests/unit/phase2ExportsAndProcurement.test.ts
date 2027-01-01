import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildPackageComparisonTiers,
  buildSupplierPurchaseOrder,
  generateProductionPackDocHtml,
  generateSupplierPoPrintHtml,
  generateSupplierPoWhatsAppText,
  getLowStockAlerts,
  PRODUCTION_PACK_DOCS,
} from '../../src/utils/phase2WorkshopDocs.ts';
import {
  buildQuotationBoqXlsx,
  buildQuotationDocx,
  buildSupplierPoXlsx,
} from '../../src/utils/exportFormats.ts';
import { generateQuotationPrintHtml } from '../../src/utils/printDocument.ts';
import { WorkshopView } from '../../src/components/views/WorkshopView.tsx';
import { DashboardView } from '../../src/components/views/DashboardView.tsx';
import { LanguageProvider } from '../../src/context/LanguageContext.tsx';
import { PROJECT_TAGS } from '../../src/types/index.ts';
import type {
  BusinessProfile,
  Customer,
  FabricationJobCard,
  OffcutInventoryItem,
  Quotation,
  QuotationItem,
  RawMaterialStockItem,
} from '../../src/types/index.ts';

const SAMPLE_CUSTOMER: Customer = {
  id: 'c-p2',
  name: 'Amit Verma',
  companyName: 'Verma Builders',
  mobile: '9820123456',
  address: 'Baner Road',
  city: 'Pune',
  state: 'Maharashtra',
  gstin: '27AABCS1429B1Z5',
};

const SAMPLE_PROFILE: BusinessProfile = {
  shopName: 'Apex uPVC Systems',
  tagline: '',
  ownerName: 'Rajesh',
  role: 'Owner',
  mobile: '9876543210',
  email: 'sales@apex.in',
  address: 'MIDC Plot 7',
  city: 'Pune',
  state: 'Maharashtra',
  pinCode: '411014',
  gstin: '27AABCS1429B1Z5',
  bankName: 'SBI',
  accountNo: '1234567890',
  ifscCode: 'SBIN0001234',
  upiId: 'apex@sbi',
  rateTier: 'Std',
  termsAndConditions: ['50% advance with PO'],
};

const SAMPLE_ITEM: QuotationItem = {
  id: 'it-p2',
  itemNumber: 1,
  name: '3-Track Sliding Window',
  locationTag: 'W-01 Master',
  typologyId: '3track-sliding-win',
  category: 'windows',
  unit: 'in',
  rawWidth: 60,
  rawHeight: 48,
  widthInInches: 60,
  heightInInches: 48,
  quantity: 2,
  areaPerUnitSqFt: 20,
  totalAreaSqFt: 40,
  glassPackage: '5mm Clear Float (Toughened)',
  profileBrand: 'REHAU',
  colorFoil: 'white',
  accessories: {
    heavyDutyRollers: true,
    crescentLock: true,
    mosquitoMesh: true,
    siteFitting: true,
    steelReinforcement: true,
    georgianBars: false,
    exhaustFanCutout: false,
  },
  ratePerSqFt: 510,
  hardwareCostPerUnit: 750,
  fittingCostPerSqFt: 40,
  meshCostPerSqFt: 35,
  subtotal: 24900,
  gstAmount: 4482,
  itemTotal: 24900,
  trackCount: 3,
  panelCount: 3,
  openingDirection: 'slide-left',
  profileSeries: '92mm',
  reinforcementThickness: '1.2mm',
  hsnCode: '39252000',
  gstRate: 18,
};

const SAMPLE_QUOTE: Quotation = {
  id: 'q-p2',
  quoteNumber: 'QUO-27-101',
  date: '01 Jan 2027',
  validUntil: '31 Jan 2027',
  customer: SAMPLE_CUSTOMER,
  items: [SAMPLE_ITEM],
  status: 'confirmed',
  gstRate: 18,
  tags: ['Urgent', 'Villa'],
};

test('Package Comparison Tiers generate 3 paise-safe options and render in Builder BOQ & PDF comparison table', () => {
  const tiers = buildPackageComparisonTiers([SAMPLE_ITEM], 18);
  assert.equal(tiers.length, 3);
  assert.equal(tiers[0].label, 'Option A: Economy');
  assert.equal(tiers[1].label, 'Option B: Standard');
  assert.equal(tiers[2].label, 'Option C: Premium');
  assert.ok((tiers[0].grandTotal ?? 0) < (tiers[1].grandTotal ?? 0));
  assert.ok((tiers[1].grandTotal ?? 0) < (tiers[2].grandTotal ?? 0));

  const boqHtml = generateQuotationPrintHtml(
    SAMPLE_QUOTE.quoteNumber,
    SAMPLE_QUOTE.date,
    SAMPLE_QUOTE.validUntil,
    SAMPLE_CUSTOMER,
    [SAMPLE_ITEM],
    SAMPLE_PROFILE,
    [],
    'builder_boq',
    { packageTiers: tiers, selectedPackageTierId: 'tier-standard', gstRate: 18 }
  );
  assert.match(boqHtml, /BUILDER \/ ARCHITECT BILL OF QUANTITIES \(BOQ\)/);
  assert.match(boqHtml, /Package Comparison Summary \(3 Options\)/);
  assert.match(boqHtml, /Option A: Economy/);
  assert.match(boqHtml, /Option C: Premium/);
});

test('Zero-dependency Excel (.xlsx) and Word (.docx) generators produce valid OOXML ZIP archives', () => {
  const tiers = buildPackageComparisonTiers([SAMPLE_ITEM], 18);
  const xlsx = buildQuotationBoqXlsx({ ...SAMPLE_QUOTE, packageTiers: tiers }, SAMPLE_PROFILE);
  assert.ok(xlsx.length > 500);
  // ZIP magic bytes: PK\x03\x04
  assert.equal(xlsx[0], 0x50);
  assert.equal(xlsx[1], 0x4b);
  assert.equal(xlsx[2], 0x03);
  assert.equal(xlsx[3], 0x04);
  const xlsxStr = new TextDecoder().decode(xlsx);
  assert.match(xlsxStr, /xl\/worksheets\/sheet1\.xml/);
  assert.match(xlsxStr, /Package Comparison/);
  assert.match(xlsxStr, /REHAU/);

  const docx = buildQuotationDocx({ ...SAMPLE_QUOTE, packageTiers: tiers }, SAMPLE_PROFILE);
  assert.ok(docx.length > 500);
  assert.equal(docx[0], 0x50);
  assert.equal(docx[1], 0x4b);
  const docxStr = new TextDecoder().decode(docx);
  assert.match(docxStr, /word\/document\.xml/);
  assert.match(docxStr, /QUO-27-101/);
  assert.match(docxStr, /Option B: Standard/);
});

test('Supplier PO consolidates net bars after off-cuts and strictly masks costs for staff role', () => {
  const offcuts: OffcutInventoryItem[] = [
    { id: 'oc-po-1', profileBrand: 'REHAU', profileSeries: '92mm', finish: 'white', lengthMm: 2000, quantity: 2 },
  ];
  const po = buildSupplierPurchaseOrder([SAMPLE_ITEM], {
    sourceLabel: 'JOB-27-001',
    offcutItems: offcuts,
  });
  assert.ok(po.lines.some((l) => l.category === 'Profile Bars'));
  assert.ok(po.lines.some((l) => l.category === 'Glass Sheets'));
  assert.ok(po.lines.some((l) => l.category === 'GI Reinforcement'));
  assert.ok(po.lines.some((l) => l.category === 'Hardware Sets'));
  assert.ok(po.lines.some((l) => l.category === 'Gaskets & Seals'));
  assert.ok(po.lines.some((l) => l.category === 'Fasteners'));

  const staffHtml = generateSupplierPoPrintHtml(po, SAMPLE_PROFILE, false);
  assert.doesNotMatch(staffHtml, /Est\. Rate/);
  assert.doesNotMatch(staffHtml, /Estimated PO Total/);
  assert.match(staffHtml, /pricing masked for staff role/);

  const staffWa = generateSupplierPoWhatsAppText(po, false);
  assert.doesNotMatch(staffWa, /Est\. Total/);

  const staffXlsxStr = new TextDecoder().decode(buildSupplierPoXlsx(po, false));
  assert.doesNotMatch(staffXlsxStr, /EST\. TOTAL PO VALUE/);
});

test('7-Document Production Pack renders every document cleanly without pricing leaks', () => {
  assert.equal(PRODUCTION_PACK_DOCS.length, 7);
  const job: FabricationJobCard = {
    id: 'j-p2',
    jobNumber: 'JOB-27-001',
    quoteNumber: 'QUO-27-101',
    customerName: 'Verma <Builders>',
    stage: 'confirmed',
    measurements: [
      { id: 'm1', roomTag: 'W-01', openingLabel: '3T Sliding', widthMm: 1524, heightMm: 1219, quotedWidthMm: 1524, quotedHeightMm: 1219, isLocked: true, measuredDate: '01 Jan 2027' },
    ],
    items: [SAMPLE_ITEM],
    barLengthMm: 6000,
    estimatedMaterialCost: 14000,
    actualMaterialCost: 0,
    labourCost: 2500,
    wastageCost: 0,
    quotedRevenue: 24900,
  };

  for (const doc of PRODUCTION_PACK_DOCS) {
    const html = generateProductionPackDocHtml(doc.id, job, SAMPLE_PROFILE);
    assert.match(html, new RegExp(`Production Pack #${doc.num} of 7`));
    assert.match(html, /Verma &lt;Builders&gt;/);
    assert.equal(html.includes('24,900'), false, `Doc ${doc.id} leaked quoted revenue`);
  }

  const workshopStaffHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(WorkshopView, {
        orgRole: 'staff',
        profile: SAMPLE_PROFILE,
        customers: [],
        quotations: [],
        challans: [],
        jobs: [job],
        stockItems: [],
        stockMovements: [],
        offcutItems: [],
        serviceTickets: [],
        onSaveChallan: () => {},
        onDeleteChallan: () => {},
        onConvertChallansToInvoice: () => {},
        onSaveJob: () => {},
        onDeleteJob: () => {},
        onSaveStockItem: () => {},
        onRecordStockMovement: () => {},
        onSaveServiceTicket: () => {},
      })
    )
  );
  assert.match(workshopStaffHtml, /Production Pack \(7 Docs\)/);
  assert.match(workshopStaffHtml, /7\. Handover Sheet/);
  assert.doesNotMatch(workshopStaffHtml, /Actual Material Cost/);
});

test('Project tags list matches spec, Low-Stock Reorder Alerts appear on Dashboard, and Migration 0009 exists', () => {
  assert.deepEqual(PROJECT_TAGS, ['Urgent', 'Villa', 'Builder', 'Commercial', 'Repeat']);

  const stock: RawMaterialStockItem[] = [
    { id: 's1', sku: 'PRF-1', name: '60mm Outer Bar', materialType: 'profile_bar', unit: 'BAR_6M', currentQty: 3, minAlertQty: 5, reorderLevel: 8, avgUnitCost: 1450 },
    { id: 's2', sku: 'HW-1', name: 'Roller Set', materialType: 'hardware', unit: 'NOS', currentQty: 50, minAlertQty: 10, reorderLevel: 15, avgUnitCost: 110 },
  ];
  const alerts = getLowStockAlerts(stock);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].item.sku, 'PRF-1');
  assert.equal(alerts[0].shortfall, 5);

  const dashHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(DashboardView, {
        quotations: [SAMPLE_QUOTE],
        customers: [SAMPLE_CUSTOMER],
        stockItems: stock,
        onNavigateNewQuote: () => {},
        onViewQuote: () => {},
        onSendWhatsApp: () => {},
      })
    )
  );
  assert.match(dashHtml, /Low-Stock Reorder Alert \(1 SKU\)/);
  assert.match(dashHtml, /60mm Outer Bar/);

  const m9 = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/202701010009_phase2_tiers_tags_reorder.sql'),
    'utf8'
  );
  assert.match(m9, /package_tiers/);
  assert.match(m9, /reorder_level/);
  assert.match(m9, /tags/);
});
