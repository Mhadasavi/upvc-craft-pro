import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProductsRatesView } from '../../src/components/views/ProductsRatesView.tsx';
import { QuotationsView } from '../../src/components/views/QuotationsView.tsx';
import { LanguageProvider } from '../../src/context/LanguageContext.tsx';
import { INITIAL_RATE_SHEET } from '../../src/data/initialData.ts';
import { buildSupplierPurchaseOrder, generateSupplierPoPrintHtml, generateSupplierPoWhatsAppText } from '../../src/utils/phase2WorkshopDocs.ts';
import { buildSupplierPoXlsx } from '../../src/utils/exportFormats.ts';
import { canUseAiEstimate, AI_ESTIMATE_MONTHLY_LIMITS } from '../../src/utils/subscription.ts';
import type { BusinessProfile, Quotation, QuotationItem } from '../../src/types/index.ts';

const ROOT = process.cwd();

const PROFILE: BusinessProfile = {
  shopName: 'Security Test Shop',
  tagline: '',
  ownerName: 'Owner',
  role: 'Owner',
  mobile: '9876543210',
  email: 'sec@test.in',
  address: 'MIDC',
  city: 'Pune',
  state: 'Maharashtra',
  pinCode: '411014',
  gstin: '27AABCS1429B1Z5',
  bankName: '',
  accountNo: '',
  ifscCode: '',
  upiId: '',
  rateTier: 'Std',
  termsAndConditions: [],
};

const ITEM: QuotationItem = {
  id: 'sec-it-1',
  itemNumber: 1,
  name: '2-Track Sliding Window',
  locationTag: 'W-01',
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
  glassPackage: '5mm Clear Float (Toughened)',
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
  ratePerSqFt: 450,
  hardwareCostPerUnit: 600,
  fittingCostPerSqFt: 40,
  meshCostPerSqFt: 0,
  subtotal: 10400,
  gstAmount: 1872,
  itemTotal: 10400,
  trackCount: 2,
  panelCount: 2,
  openingDirection: 'slide-left',
  profileSeries: '60mm',
  reinforcementThickness: '1.2mm',
};

test('RBAC: staff cannot view Aluminium finish cost multipliers or Supplier PO cost rates across all formats', () => {
  const ownerProductsHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(ProductsRatesView, {
        orgRole: 'owner',
        industryType: 'aluminium',
        rateSheet: INITIAL_RATE_SHEET,
        onUpdateRateSheet: () => {},
      })
    )
  );
  assert.match(ownerProductsHtml, /₹385\/kg/);
  assert.match(ownerProductsHtml, /×1\.12/);

  const staffProductsHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(ProductsRatesView, {
        orgRole: 'staff',
        industryType: 'aluminium',
        rateSheet: INITIAL_RATE_SHEET,
        onUpdateRateSheet: () => {},
      })
    )
  );
  assert.doesNotMatch(staffProductsHtml, /₹385\/kg/);
  assert.doesNotMatch(staffProductsHtml, /₹430\/kg/);
  assert.doesNotMatch(staffProductsHtml, /×1\.12/);
  assert.match(staffProductsHtml, /Cost Rates Hidden \(Staff\)/);

  const po = buildSupplierPurchaseOrder([ITEM], { sourceLabel: 'SEC-PO' });
  assert.doesNotMatch(generateSupplierPoPrintHtml(po, PROFILE, false), /Estimated PO Total/);
  assert.doesNotMatch(generateSupplierPoWhatsAppText(po, false), /Est\. Total/);
  assert.doesNotMatch(new TextDecoder().decode(buildSupplierPoXlsx(po, false)), /EST\. TOTAL PO VALUE/);
});

test('RBAC: Maker-Checker quotes block approval and sharing for staff and accountant roles', () => {
  const q: Quotation = {
    id: 'q-sec',
    quoteNumber: 'QUO-SEC-1',
    date: '01 Jan 2027',
    validUntil: '31 Jan 2027',
    status: 'pending_approval',
    customer: { id: 'c1', name: 'Test Co', mobile: '9876543210', address: 'Pune', city: 'Pune' },
    items: [ITEM],
  };

  for (const blockedRole of ['staff', 'accountant'] as const) {
    const html = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        { initialLanguage: 'en' },
        React.createElement(QuotationsView, {
          orgRole: blockedRole,
          quotations: [q],
          businessProfile: PROFILE,
          onOpenNewQuote: () => {},
          onEditQuote: () => {},
          onPrintQuote: () => {},
          onSendWhatsApp: () => {},
          onDeleteQuote: () => {},
          onConvertToInvoice: () => {},
          onUpdateQuoteStatus: () => {},
        })
      )
    );
    assert.doesNotMatch(html, /Approve Quote for Sharing/, `Role ${blockedRole} must not approve`);
    assert.match(html, /Awaiting Owner\/Admin Approval/);
  }
});

test('Security: All 7 Edge Functions enforce verify_jwt = true and Migrations 0008–0011 enforce RLS & revokes', () => {
  const toml = fs.readFileSync(path.join(ROOT, 'supabase/config.toml'), 'utf8');
  const fns = [
    'eway-bill-proxy',
    'gst-integration-config',
    'e-invoice-proxy',
    'whatsapp-dispatch',
    'gemini-ocr-extract',
    'gemini-voice-estimate',
    'razorpay-webhook',
  ];
  for (const fn of fns) {
    assert.match(toml, new RegExp(`\\[functions\\.${fn}\\][\\s\\S]*verify_jwt = true`), `Missing verify_jwt=true for ${fn}`);
  }
  assert.equal(toml.includes('verify_jwt = false'), false);

  const m8 = fs.readFileSync(path.join(ROOT, 'supabase/migrations/202701010008_offcut_inventory_and_site_variance.sql'), 'utf8');
  assert.match(m8, /offcut_inventory/);
  assert.match(m8, /ENABLE ROW LEVEL SECURITY/);
  assert.match(m8, /REVOKE ALL ON public\.offcut_inventory FROM PUBLIC, anon/);

  const m9 = fs.readFileSync(path.join(ROOT, 'supabase/migrations/202701010009_phase2_tiers_tags_reorder.sql'), 'utf8');
  assert.match(m9, /ADD COLUMN IF NOT EXISTS package_tiers/);
  assert.match(m9, /ADD COLUMN IF NOT EXISTS reorder_level/);

  const m10 = fs.readFileSync(path.join(ROOT, 'supabase/migrations/202701010010_phase3_voice_quota_and_approval.sql'), 'utf8');
  assert.match(m10, /ai_usage_monthly/);
  assert.match(m10, /REVOKE ALL ON public\.ai_usage_monthly FROM PUBLIC, anon/);

  const m11 = fs.readFileSync(path.join(ROOT, 'supabase/migrations/202701010011_phase4_consolidation_logs_and_presets.sql'), 'utf8');
  assert.match(m11, /quote_approval_status/);
  assert.match(m11, /site_measurement_variance/);
  assert.match(m11, /ai_usage_logs/);
  assert.match(m11, /aluminium_catalog_presets/);
  assert.match(m11, /REVOKE ALL ON public\.site_measurement_variance FROM PUBLIC, anon/);
  assert.match(m11, /REVOKE ALL ON public\.ai_usage_logs FROM PUBLIC, anon/);
  assert.match(m11, /REVOKE ALL ON public\.aluminium_catalog_presets FROM PUBLIC, anon/);
  assert.match(m11, /ON CONFLICT \(id\) DO NOTHING/);

  // Verify AI monthly quotas are bounded across every tier
  assert.equal(canUseAiEstimate('free', AI_ESTIMATE_MONTHLY_LIMITS.free).allowed, false);
  assert.equal(canUseAiEstimate('starter', AI_ESTIMATE_MONTHLY_LIMITS.starter).allowed, false);
  assert.equal(canUseAiEstimate('pro', AI_ESTIMATE_MONTHLY_LIMITS.pro).allowed, false);
  assert.equal(canUseAiEstimate('business', AI_ESTIMATE_MONTHLY_LIMITS.business).allowed, false);
});
