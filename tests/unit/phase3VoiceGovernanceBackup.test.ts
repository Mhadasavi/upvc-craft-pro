import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AI_ESTIMATE_MONTHLY_LIMITS,
  canUseAiEstimate,
} from '../../src/utils/subscription.ts';
import { parseVoiceTranscriptLocally } from '../../src/services/geminiVoiceService.ts';
import { createGeminiVoiceEstimateHandler } from '../../supabase/functions/gemini-voice-estimate/handler.ts';
import { buildQuotationMailtoUrl } from '../../src/utils/emailDispatch.ts';
import {
  BACKUP_SCHEMA_VERSION,
  exportDatabaseBackup,
  restoreDatabaseBackup,
  STORAGE_KEYS,
} from '../../src/utils/storage.ts';
import { QuotationsView } from '../../src/components/views/QuotationsView.tsx';
import { LanguageProvider } from '../../src/context/LanguageContext.tsx';
import type { BusinessProfile, Quotation } from '../../src/types/index.ts';

const SAMPLE_PROFILE: BusinessProfile = {
  shopName: 'Apex Windows',
  tagline: '',
  ownerName: 'Rajesh',
  role: 'Owner',
  mobile: '9876543210',
  email: 'sales@apex.in',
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

test('AI voice/scan monthly quotas match plan tiers exactly', () => {
  assert.deepEqual(AI_ESTIMATE_MONTHLY_LIMITS, {
    free: 5,
    starter: 20,
    pro: 100,
    business: 500,
  });
  assert.equal(canUseAiEstimate('free', 4).allowed, true);
  assert.equal(canUseAiEstimate('free', 5).allowed, false);
  assert.equal(canUseAiEstimate('starter', 19).remaining, 1);
  assert.equal(canUseAiEstimate('pro', 100).allowed, false);
  assert.equal(canUseAiEstimate('business', 499).allowed, true);
});

test('Offline Hindi/English/Hinglish voice parser extracts structured line items accurately', () => {
  const rows = parseVoiceTranscriptLocally(
    'do 2 track sliding 48 by 60 inches living room, ek casement 36 x 48 bedroom, teen ventilator 2 by 2 feet bath'
  );
  assert.equal(rows.length, 3);
  assert.equal(rows[0].qty, 2);
  assert.equal(rows[0].width, 48);
  assert.equal(rows[0].height, 60);
  assert.equal(rows[0].unit, 'in');
  assert.match(rows[0].typology, /2-Track Sliding/i);
  assert.equal(rows[0].locationTag, 'Living Room');

  assert.equal(rows[1].qty, 1);
  assert.match(rows[1].typology, /Casement/i);
  assert.equal(rows[1].locationTag, 'Bedroom');

  assert.equal(rows[2].qty, 3);
  assert.equal(rows[2].unit, 'ft');
  assert.match(rows[2].typology, /Ventilator/i);
});

test('gemini-voice-estimate Edge Function enforces JWT auth and returns normalized items with mock AI', async () => {
  const unauthHandler = createGeminiVoiceEstimateHandler({
    env: { get: (k: string) => (k === 'ALLOWED_ORIGINS' ? 'http://localhost:3000' : undefined) },
    gateway: {
      verifyUser: async () => null,
      getDefaultOrgForUser: async () => null,
      getMembership: async () => null,
    } as any,
  });
  const unauthReq = new Request('https://example.supabase.co/functions/v1/gemini-voice-estimate', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
    body: JSON.stringify({ transcript: '2 windows 48x60' }),
  });
  const unauthRes = await unauthHandler(unauthReq);
  assert.equal(unauthRes.status, 401);

  const okHandler = createGeminiVoiceEstimateHandler({
    env: {
      get: (k: string) =>
        k === 'ALLOWED_ORIGINS' ? 'http://localhost:3000' : k === 'GEMINI_API_KEY' ? 'test-key' : undefined,
    },
    gateway: {
      verifyUser: async () => ({ id: 'u1', email: 'a@b.com' }),
      getDefaultOrgForUser: async () => ({ orgId: 'org-1', role: 'owner' }),
      getMembership: async () => ({ orgId: 'org-1', role: 'owner', status: 'active' }),
    } as any,
    generateJsonText: async () =>
      JSON.stringify({
        items: [{ typology: '3-Track Sliding Window', width: 60, height: 48, unit: 'in', qty: 2, rate: 0, locationTag: 'Hall' }],
      }),
  });
  const okReq = new Request('https://example.supabase.co/functions/v1/gemini-voice-estimate', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer valid-jwt',
      origin: 'http://localhost:3000',
    },
    body: JSON.stringify({ transcript: 'do 3 track 60 by 48 hall', language: 'hi-IN' }),
  });
  const okRes = await okHandler(okReq);
  assert.equal(okRes.status, 200);
  const body = await okRes.json();
  assert.equal(body.ok, true);
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].typology, '3-Track Sliding Window');
});

test('Maker-Checker QuotationsView shows Approve button for owner/admin and locks WhatsApp for staff', () => {
  const pendingQuote: Quotation = {
    id: 'q-pend',
    quoteNumber: 'QUO-PEND-1',
    date: '01 Jan 2027',
    validUntil: '31 Jan 2027',
    status: 'pending_approval',
    customer: { id: 'c1', name: 'Builder Co', mobile: '9876543210', address: 'Baner', city: 'Pune', email: 'buy@builder.in' },
    items: [],
  };

  const ownerHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(QuotationsView, {
        quotations: [pendingQuote],
        businessProfile: SAMPLE_PROFILE,
        orgRole: 'owner',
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
  assert.match(ownerHtml, /Pending Approval/);
  assert.match(ownerHtml, /Approve Quote for Sharing/);

  const staffHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(QuotationsView, {
        quotations: [pendingQuote],
        businessProfile: SAMPLE_PROFILE,
        orgRole: 'staff',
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
  assert.doesNotMatch(staffHtml, /Approve Quote for Sharing/);
  assert.match(staffHtml, /Awaiting Owner\/Admin Approval/);
});

test('Email mailto dispatch builds encoded corporate quote URL cleanly', () => {
  const url = buildQuotationMailtoUrl({
    quoteNumber: 'QUO-99',
    date: '01 Jan 2027',
    validUntil: '31 Jan 2027',
    customer: { id: 'c1', name: 'Priya', mobile: '9876543210', address: 'Pune', city: 'Pune', email: 'priya@corp.in' },
    items: [],
    profile: SAMPLE_PROFILE,
    grandTotal: 45000,
  });
  assert.match(url, /^mailto:priya%40corp\.in\?/);
  assert.match(url, /QUO-99/);
  assert.match(url, /Apex%20Windows/);
});

test('Versioned Backup v2 exports envelope and restores safely in both merge & replace modes', () => {
  const store = new Map<string, string>();
  const prevLS = (globalThis as any).localStorage;
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
  };
  try {
    store.set(STORAGE_KEYS.CUSTOMERS, JSON.stringify([{ id: 'c1', name: 'Existing' }]));
    const exported = exportDatabaseBackup();
    const parsed = JSON.parse(exported);
    assert.equal(parsed.schemaVersion, BACKUP_SCHEMA_VERSION);
    assert.equal(parsed.app, 'upvc-craft-pro');
    assert.ok(parsed.collections[STORAGE_KEYS.CUSTOMERS]);

    // Merge mode keeps c1 and adds c2
    const mergePayload = JSON.stringify({
      schemaVersion: 2,
      app: 'upvc-craft-pro',
      collections: { [STORAGE_KEYS.CUSTOMERS]: [{ id: 'c2', name: 'Imported' }] },
    });
    const mergeRes = restoreDatabaseBackup(mergePayload, undefined, { mode: 'merge' });
    assert.equal(mergeRes.success, true);
    const afterMerge = JSON.parse(store.get(STORAGE_KEYS.CUSTOMERS) || '[]');
    assert.equal(afterMerge.length, 2);

    // Replace mode replaces completely
    const replaceRes = restoreDatabaseBackup(mergePayload, undefined, { mode: 'replace' });
    assert.equal(replaceRes.success, true);
    const afterReplace = JSON.parse(store.get(STORAGE_KEYS.CUSTOMERS) || '[]');
    assert.equal(afterReplace.length, 1);
    assert.equal(afterReplace[0].id, 'c2');
  } finally {
    (globalThis as any).localStorage = prevLS;
  }
});

test('Migration 0010 and config.toml secure gemini-voice-estimate & ai_usage_monthly', () => {
  const cfg = fs.readFileSync(path.join(process.cwd(), 'supabase/config.toml'), 'utf8');
  assert.match(cfg, /\[functions\.gemini-voice-estimate\][\s\S]*verify_jwt = true/);

  const m10 = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/202701010010_phase3_voice_quota_and_approval.sql'),
    'utf8'
  );
  assert.match(m10, /ai_usage_monthly/);
  assert.match(m10, /ENABLE ROW LEVEL SECURITY/);
  assert.match(m10, /pending_approval/);
});
