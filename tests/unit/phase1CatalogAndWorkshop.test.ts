import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ANCILLARY_ITEMS_CATALOG,
  DEFAULT_PROFILE_BRANDS,
  GLASS_MATRIX_CATALOG,
  PROFILE_SERIES_CATALOG,
} from '../../src/data/initialData.ts';
import {
  ALUMINIUM_FINISHES,
  ALUMINIUM_HARDWARE_PRESETS,
  ALUMINIUM_SERIES_PRESETS,
  calculateAluminiumEstimate,
} from '../../src/modules/aluminium/index.ts';
import { buildIndustryRatePresets } from '../../src/utils/calculations.ts';
import {
  buildJobCuttingLabels,
  computeMeasurementVariance,
  optimizeBarCutting,
  optimizeGlassSheets,
} from '../../src/utils/workshopUtils.ts';
import { generateCuttingLabelsPrintHtml } from '../../src/utils/printDocument.ts';
import { STORAGE_KEYS } from '../../src/utils/storage.ts';
import { WorkshopView } from '../../src/components/views/WorkshopView.tsx';
import { LanguageProvider } from '../../src/context/LanguageContext.tsx';
import type {
  BusinessProfile,
  FabricationJobCard,
  OffcutInventoryItem,
  QuotationItem,
} from '../../src/types/index.ts';

const SAMPLE_ITEM: QuotationItem = {
  id: 'it-1',
  itemNumber: 1,
  name: '2-Track Sliding Window',
  locationTag: 'W-01 Living',
  typologyId: '2track-sliding-win',
  category: 'windows',
  unit: 'in',
  rawWidth: 48,
  rawHeight: 60,
  widthInInches: 48,
  heightInInches: 60,
  quantity: 2,
  areaPerUnitSqFt: 20,
  totalAreaSqFt: 40,
  glassPackage: 'Double Glazed (5+12A+5) DGU 22mm',
  profileBrand: 'REHAU',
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
  ratePerSqFt: 520,
  hardwareCostPerUnit: 600,
  fittingCostPerSqFt: 40,
  meshCostPerSqFt: 0,
  subtotal: 24400,
  gstAmount: 4392,
  itemTotal: 24400,
  trackCount: 2,
  panelCount: 2,
  openingDirection: 'slide-left',
  profileSeries: '60mm',
  reinforcementThickness: '1.2mm',
};

const SAMPLE_PROFILE: BusinessProfile = {
  shopName: 'Apex Fenestration',
  tagline: '',
  ownerName: 'Owner',
  role: 'Owner',
  mobile: '9876543210',
  email: '',
  address: 'Plot 1',
  city: 'Pune',
  state: 'Maharashtra',
  pinCode: '411001',
  gstin: '27AABCS1429B1Z',
  bankName: '',
  accountNo: '',
  ifscCode: '',
  upiId: '',
  rateTier: 'Std',
  termsAndConditions: [],
};

test('Master Indian Fenestration Catalog seeds all 17 brands, series depths, glass matrix & ancillaries', () => {
  const brandNames = DEFAULT_PROFILE_BRANDS.map((b) => b.name.toLowerCase()).join(' | ');
  const requiredBrands = [
    'rehau', 'veka', 'aluplast', 'deceuninck', 'kommerling',
    'fenesta', 'prominance', 'aparna venster', 'encraft', 'simta astrix',
    'durakraft', 'weatherseal', 'ncl wintech', 'sudhakar', 'geplast', 'lesso', 'baydee',
  ];
  for (const b of requiredBrands) {
    assert.ok(brandNames.includes(b), `Missing profile brand: ${b}`);
  }

  assert.equal(PROFILE_SERIES_CATALOG.length, 7);
  const categories = new Set(GLASS_MATRIX_CATALOG.map((g) => g.category));
  assert.ok(categories.has('SGU'));
  assert.ok(categories.has('DGU'));
  assert.ok(categories.has('Acoustic Laminated'));
  assert.ok(categories.has('TGU'));

  assert.ok(ANCILLARY_ITEMS_CATALOG.length >= 10);
  const ancText = ANCILLARY_ITEMS_CATALOG.map((a) => a.name.toLowerCase()).join(' | ');
  assert.ok(ancText.includes('h-coupler'));
  assert.ok(ancText.includes('90°'));
  assert.ok(ancText.includes('135°'));
  assert.ok(ancText.includes('20mm'));
  assert.ok(ancText.includes('40mm'));
  assert.ok(ancText.includes('drip-nose'));
  assert.ok(ancText.includes('architrave'));
  assert.ok(ancText.includes('t&g'));
  assert.ok(ancText.includes('pleated'));
  assert.ok(ancText.includes('roller'));
  assert.ok(ancText.includes('velcro'));
  assert.ok(ancText.includes('fluted'));
});

test('Aluminium fabrication module provides finishes, hardware presets, paise-safe estimates & rate presets', () => {
  assert.deepEqual(
    ALUMINIUM_FINISHES.map((f) => f.id),
    ['powder_coated', 'anodised', 'wood_grain']
  );
  assert.ok(ALUMINIUM_SERIES_PRESETS.length >= 6);
  assert.ok(ALUMINIUM_HARDWARE_PRESETS.length >= 5);

  const areaEst = calculateAluminiumEstimate({
    areaSqFt: 20,
    seriesId: 'alu-domal-27x65-sliding',
    finishId: 'anodised',
    pricingBasis: 'area',
    hardwareCostPerUnit: 500,
    quantity: 2,
    gstRate: 18,
  });
  assert.equal(areaEst.areaSqFt, 40);
  assert.equal(areaEst.subtotal, areaEst.baseAmount + areaEst.finishSurchargeAmount + areaEst.hardwareAmount);
  assert.equal(areaEst.grandTotal, Math.round((areaEst.subtotal + areaEst.gstAmount) * 100) / 100);

  const wtEst = calculateAluminiumEstimate({
    areaSqFt: 20,
    seriesId: 'alu-domal-27x65-sliding',
    finishId: 'wood_grain',
    pricingBasis: 'weight',
    quantity: 1,
  });
  assert.ok(wtEst.estimatedWeightKg > 0);
  assert.ok(wtEst.baseAmount > 0);

  const presets = buildIndustryRatePresets('aluminium');
  assert.ok(presets.length >= 6);
  assert.ok(presets.every((p) => p.defaultHsnSac?.startsWith('7610')));
});

test('1D optimizer consumes matching usable off-cuts before fresh 6000mm bars and preserves exact invariants', () => {
  assert.equal(STORAGE_KEYS.OFFCUTS, 'upvc_craft_offcuts');

  const offcuts: OffcutInventoryItem[] = [
    {
      id: 'oc-1',
      profileBrand: 'REHAU',
      profileSeries: '60mm',
      finish: 'white',
      lengthMm: 1600,
      quantity: 2,
    },
    {
      id: 'oc-short',
      profileBrand: 'REHAU',
      profileSeries: '60mm',
      finish: 'white',
      lengthMm: 500, // below 800mm threshold -> must be ignored
      quantity: 3,
    },
  ];

  const res = optimizeBarCutting([SAMPLE_ITEM], 6000, 6, 800, offcuts);
  assert.ok(res.length >= 2);
  const totalOffcutsUsed = res.reduce((s, g) => s + g.offcutsUsedCount, 0);
  assert.ok(totalOffcutsUsed >= 1, 'Expected at least 1 off-cut to be reused before fresh bars');
  for (const grp of res) {
    assert.equal(grp.freshBarsRequired + grp.offcutsUsedCount, grp.totalBarsRequired);
    for (const st of grp.sticks) {
      assert.equal(st.usedMm + st.kerfLossMm + st.leftoverMm, st.barLengthMm);
      if (st.sourceType === 'offcut') {
        assert.notEqual(st.offcutId, 'oc-short');
      }
    }
  }
});

test('2D glass nesting optimizer packs panes within usable stock sheet bounds with zero overlaps', () => {
  const res = optimizeGlassSheets([SAMPLE_ITEM], {
    stockWidthMm: 2440,
    stockHeightMm: 1830,
    edgeTrimMm: 15,
    kerfMm: 4,
    allowRotation: true,
  });
  assert.equal(res.length, 1);
  const grp = res[0];
  assert.equal(grp.totalPanes, 4);
  assert.ok(grp.totalSheetsRequired >= 1);
  assert.ok(grp.wastagePercent >= 0 && grp.wastagePercent < 100);

  for (const sh of grp.sheets) {
    for (let i = 0; i < sh.panes.length; i++) {
      const a = sh.panes[i];
      assert.ok(a.x >= 15);
      assert.ok(a.y >= 15);
      assert.ok(a.x + a.widthMm <= 2440 - 15);
      assert.ok(a.y + a.heightMm <= 1830 - 15);
      for (let j = i + 1; j < sh.panes.length; j++) {
        const b = sh.panes[j];
        const overlaps =
          a.x < b.x + b.widthMm &&
          a.x + a.widthMm > b.x &&
          a.y < b.y + b.heightMm &&
          a.y + a.heightMm > b.y;
        assert.equal(overlaps, false, `Panes ${a.id} and ${b.id} overlap on sheet ${sh.sheetIndex}`);
      }
    }
  }

  const alt = optimizeGlassSheets([SAMPLE_ITEM], { stockWidthMm: 2140, stockHeightMm: 1525 });
  assert.equal(alt[0].stockWidthMm, 2140);
  assert.equal(alt[0].stockHeightMm, 1525);
});

test('Site-vs-Quote measurement variance flags >5mm amber and >15mm red accurately', () => {
  assert.equal(computeMeasurementVariance({ widthMm: 1200, heightMm: 1500 }).hasSiteMeasurement, false);
  assert.equal(
    computeMeasurementVariance({ widthMm: 1200, heightMm: 1500, quotedWidthMm: 1200, quotedHeightMm: 1500, siteWidthMm: 1204, siteHeightMm: 1497 }).severity,
    'ok'
  );
  const amber = computeMeasurementVariance({
    widthMm: 1200, heightMm: 1500, quotedWidthMm: 1200, quotedHeightMm: 1500, siteWidthMm: 1208, siteHeightMm: 1500,
  });
  assert.equal(amber.severity, 'amber');
  assert.equal(amber.deltaWidthMm, 8);

  const red = computeMeasurementVariance({
    widthMm: 1200, heightMm: 1500, quotedWidthMm: 1200, quotedHeightMm: 1500, siteWidthMm: 1200, siteHeightMm: 1480,
  });
  assert.equal(red.severity, 'red');
  assert.equal(red.deltaHeightMm, -20);
});

test('Printable profile cutting labels generate escaped A4 Grid and Thermal HTML and WorkshopView hides costs for staff', () => {
  const job: FabricationJobCard = {
    id: 'job-lbl-1',
    jobNumber: 'JOB-26-27-001',
    customerName: 'Ramesh <Site>',
    stage: 'confirmed',
    measurements: [
      {
        id: 'm1',
        roomTag: 'W-01 Living',
        openingLabel: '2T Sliding',
        widthMm: 1219,
        heightMm: 1524,
        quotedWidthMm: 1219,
        quotedHeightMm: 1524,
        siteWidthMm: 1230,
        siteHeightMm: 1524,
        isLocked: true,
        measuredDate: '01 Jan 2027',
      },
    ],
    items: [SAMPLE_ITEM],
    barLengthMm: 6000,
    estimatedMaterialCost: 15000,
    actualMaterialCost: 14500,
    labourCost: 3000,
    wastageCost: 500,
    quotedRevenue: 24400,
  };

  const labels = buildJobCuttingLabels(job);
  assert.ok(labels.length >= 4);

  const a4Html = generateCuttingLabelsPrintHtml(labels, SAMPLE_PROFILE, { layout: 'a4-grid' });
  assert.match(a4Html, /JOB-26-27-001/);
  assert.match(a4Html, /W-01 Living/);
  assert.match(a4Html, /45°\/45°/);
  assert.match(a4Html, /Ramesh &lt;Site&gt;/);
  assert.equal(a4Html.includes('<Site>'), false);

  const thermalHtml = generateCuttingLabelsPrintHtml(labels, SAMPLE_PROFILE, { layout: 'thermal' });
  assert.match(thermalHtml, /size:\s*100mm 50mm/);

  const staffHtml = renderToStaticMarkup(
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
  assert.match(staffHtml, /Site vs\. Quote variance &gt; 5mm/);
  assert.match(staffHtml, /A4 Labels/);
  assert.doesNotMatch(staffHtml, /Actual Material Cost/);
  assert.doesNotMatch(staffHtml, /Quoted Revenue/);
});

test('Migration 0008 enforces RLS, org ownership trigger & grants on offcut_inventory', () => {
  const sql = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/202701010008_offcut_inventory_and_site_variance.sql'),
    'utf8'
  );
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.offcut_inventory/);
  assert.match(sql, /ALTER TABLE public\.offcut_inventory ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /trg_enforce_org_ownership/);
  assert.match(sql, /REVOKE ALL ON public\.offcut_inventory FROM PUBLIC, anon/);
  assert.match(sql, /GRANT ALL ON public\.offcut_inventory TO service_role/);
});
