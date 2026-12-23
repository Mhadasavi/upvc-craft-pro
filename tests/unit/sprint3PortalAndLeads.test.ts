import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { INITIAL_BUSINESS_PROFILE, INITIAL_CUSTOMERS, INITIAL_QUOTATIONS_LIST } from '../../src/data/initialData';
import { CrmLead, LEAD_STAGES } from '../../src/types';
import { generateQuotationPrintHtml } from '../../src/utils/printDocument';
import { SignaturePadCanvas } from '../../src/components/quotation/SignaturePadCanvas';
import { MAX_QUOTE_SITE_PHOTOS } from '../../src/services/mediaStorageService';
import {
  buildLeadWhatsAppReminderMessage,
  buildLeadWhatsAppUrl,
  getLeadStageCounts,
  isLeadFollowUpDue,
} from '../../src/utils/leadPipeline';
import { STORAGE_KEYS } from '../../src/utils/storage';
import { CustomersView } from '../../src/components/views/CustomersView';
import { LanguageProvider } from '../../src/context/LanguageContext';

const SAMPLE_SIG_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const SAMPLE_PHOTO_JPEG =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

test('generateQuotationPrintHtml embeds approval timestamp, signature thumbnail, and site photos across templates', () => {
  const quote = INITIAL_QUOTATIONS_LIST[0];
  const opts = {
    approvedAt: '2026-12-23T06:00:00.000Z',
    approvedByName: 'Amit Sharma',
    customerSignatureUrl: SAMPLE_SIG_PNG,
    sitePhotos: [
      { id: 'p1', url: SAMPLE_PHOTO_JPEG, caption: 'Living Room Opening', uploadedAt: '2026-12-23T05:50:00.000Z' },
      { id: 'p2', url: SAMPLE_PHOTO_JPEG, caption: 'Balcony Door Jamb', uploadedAt: '2026-12-23T05:51:00.000Z' },
    ],
  };

  for (const template of ['architectural', 'compact', 'premium'] as const) {
    const html = generateQuotationPrintHtml(
      quote.quoteNumber,
      quote.date,
      quote.validUntil,
      quote.customer,
      quote.items,
      INITIAL_BUSINESS_PROFILE,
      quote.extraCharges || [],
      template,
      { ...opts, template }
    );
    assert.match(html, /Digitally Approved/);
    assert.match(html, /Signed by: Amit Sharma/);
    assert.match(html, /Approved:/);
    assert.match(html, /data:image\/png;base64,/);
    assert.match(html, /Site Reference Photos \(2\)/);
    assert.match(html, /Living Room Opening/);
  }
});

test('generateQuotationPrintHtml blocks unsafe signature URI schemes and caps site photos at 3', () => {
  const quote = INITIAL_QUOTATIONS_LIST[0];
  const html = generateQuotationPrintHtml(
    quote.quoteNumber,
    quote.date,
    quote.validUntil,
    quote.customer,
    quote.items,
    INITIAL_BUSINESS_PROFILE,
    [],
    'architectural',
    {
      approvedAt: '2026-12-23T06:00:00.000Z',
      approvedByName: 'Safe Check',
      customerSignatureUrl: 'javascript:alert(1)',
      sitePhotos: [
        { id: '1', url: SAMPLE_PHOTO_JPEG, caption: 'Photo 1', uploadedAt: '2026-12-23T05:00:00Z' },
        { id: '2', url: SAMPLE_PHOTO_JPEG, caption: 'Photo 2', uploadedAt: '2026-12-23T05:01:00Z' },
        { id: '3', url: SAMPLE_PHOTO_JPEG, caption: 'Photo 3', uploadedAt: '2026-12-23T05:02:00Z' },
        { id: '4', url: SAMPLE_PHOTO_JPEG, caption: 'Photo 4 Exceeds Cap', uploadedAt: '2026-12-23T05:03:00Z' },
      ],
    }
  );
  assert.doesNotMatch(html, /javascript:alert/);
  assert.equal(MAX_QUOTE_SITE_PHOTOS, 3);
  assert.match(html, /Site Reference Photos \(3\)/);
  assert.doesNotMatch(html, /Photo 4 Exceeds Cap/);
});

test('SignaturePadCanvas renders touch-friendly HTML5 canvas and Clear control', () => {
  const html = renderToStaticMarkup(
    React.createElement(SignaturePadCanvas, {
      value: null,
      onChange: () => {},
    })
  );
  assert.match(html, /<canvas/);
  assert.match(html, /aria-label="Customer digital signature pad"/);
  assert.match(html, /touch-none/);
  assert.match(html, /Clear/);
});

test('Lead pipeline helpers compute stages, follow-up due state, and bilingual WhatsApp URLs', () => {
  assert.deepEqual(LEAD_STAGES, [
    'New Enquiry',
    'Site Measured',
    'Quote Sent',
    'Follow-Up Due',
    'Won',
    'Lost',
  ]);
  assert.equal(STORAGE_KEYS.LEADS, 'upvc_craft_leads');

  const dueLead: CrmLead = {
    id: 'l-1',
    customerName: 'Vikram Deshmukh',
    phone: '9823011245',
    siteArea: 'Baner Road, Pune',
    estimatedSqFt: 420,
    stage: 'Quote Sent',
    nextFollowUpDate: '2026-12-23',
  };
  const futureLead: CrmLead = {
    id: 'l-2',
    customerName: 'Meera',
    phone: '+91 97654 88120',
    siteArea: 'Wakad',
    estimatedSqFt: 180,
    stage: 'Site Measured',
    nextFollowUpDate: '2026-12-28',
  };
  const wonLead: CrmLead = {
    ...dueLead,
    id: 'l-3',
    stage: 'Won',
    nextFollowUpDate: '2026-12-10',
  };

  assert.equal(isLeadFollowUpDue(dueLead, '2026-12-23'), true);
  assert.equal(isLeadFollowUpDue(futureLead, '2026-12-23'), false);
  assert.equal(isLeadFollowUpDue(wonLead, '2026-12-23'), false);

  const counts = getLeadStageCounts([dueLead, futureLead, wonLead]);
  assert.equal(counts['Quote Sent'], 1);
  assert.equal(counts['Site Measured'], 1);
  assert.equal(counts.Won, 1);
  assert.equal(counts['New Enquiry'], 0);

  const enMsg = buildLeadWhatsAppReminderMessage(dueLead, 'JS uPVC Doors', 'en');
  assert.match(enMsg, /Vikram Deshmukh/);
  assert.match(enMsg, /Baner Road, Pune/);
  assert.match(enMsg, /420 Sq\.Ft/);
  assert.match(enMsg, /नमस्ते/);

  const hiMsg = buildLeadWhatsAppReminderMessage(dueLead, 'JS uPVC Doors', 'hi');
  assert.match(hiMsg, /फॉलो-अप रिमाइंडर/);
  assert.match(hiMsg, /Vikram Deshmukh/);

  const url = buildLeadWhatsAppUrl(dueLead, 'JS uPVC Doors', 'en');
  assert.match(url, /^https:\/\/wa\.me\/919823011245\?text=/);
});

test('CustomersView renders Lead Pipeline tab counter alongside Customers directory', () => {
  const sampleLead: CrmLead = {
    id: 'l-99',
    customerName: 'Suresh Nair',
    phone: '9811122233',
    siteArea: 'Noida Sec 62',
    estimatedSqFt: 300,
    stage: 'Follow-Up Due',
    nextFollowUpDate: '2026-12-23',
  };
  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(CustomersView, {
        customers: INITIAL_CUSTOMERS,
        leads: [sampleLead],
        shopName: 'JS uPVC Doors',
        onAddNewCustomer: () => {},
        onSelectCustomerForQuote: () => {},
      })
    )
  );
  assert.match(html, /Customers \(/);
  assert.match(html, /Lead Pipeline \(1\)/);
});
