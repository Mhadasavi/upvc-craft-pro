import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import capacitorConfig from '../../capacitor.config';
import { describeSyncStatus, PendingSyncMutation } from '../../src/utils/syncQueue';
import { LanguageProvider } from '../../src/context/LanguageContext';
import { MobileBottomNav } from '../../src/components/layout/MobileBottomNav';
import { Header } from '../../src/components/layout/Header';
import { ConfigurationForm } from '../../src/components/quotation/ConfigurationForm';

const TWO_QUOTES: PendingSyncMutation[] = [
  { id: 's-1', entity: 'quotation', payloadId: 'quo-1', createdAt: '2026-12-23T04:00:00.000Z' },
  { id: 's-2', entity: 'quotation', payloadId: 'quo-2', createdAt: '2026-12-23T04:01:00.000Z' },
];

test('capacitor.config.ts points webDir to dist and enables native SystemBars insets handling', () => {
  assert.equal(capacitorConfig.webDir, 'dist');
  assert.equal(capacitorConfig.appId, 'com.upvccraftpro.app');
  assert.equal(capacitorConfig.appName, 'uPVC Craft Pro');
  assert.equal(capacitorConfig.plugins?.SystemBars?.insetsHandling, 'native');
});

test('describeSyncStatus formats offline queued counts and synced status accurately', () => {
  assert.equal(describeSyncStatus(false, TWO_QUOTES, false, 'en').label, 'Offline — 2 quotes queued');
  assert.equal(describeSyncStatus(false, [TWO_QUOTES[0]], false, 'en').label, 'Offline — 1 quote queued');
  assert.equal(
    describeSyncStatus(
      false,
      [
        { id: 's-1', entity: 'quotation', payloadId: 'q1', createdAt: '2026-12-23T04:00:00.000Z' },
        { id: 's-2', entity: 'invoice', payloadId: 'i1', createdAt: '2026-12-23T04:01:00.000Z' },
      ],
      false,
      'en'
    ).label,
    'Offline — 2 items queued'
  );
  assert.equal(describeSyncStatus(false, [], false, 'en').label, 'Offline');
  assert.equal(describeSyncStatus(true, TWO_QUOTES, true, 'en').label, 'Syncing (2)...');
  assert.equal(describeSyncStatus(true, [], false, 'en').label, 'Synced');
  assert.equal(describeSyncStatus(true, [], false, 'hi').label, 'सिंक्ड');
});

test('MobileBottomNav renders 4 primary action buttons for mobile viewports', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(MobileBottomNav, {
        activeTab: 'dashboard',
        onSelectTab: () => {},
        workspaceMode: 'pro',
      })
    )
  );
  assert.match(html, /md:hidden/);
  assert.match(html, /Home/);
  assert.match(html, /Quote/);
  assert.match(html, /Invoices/);
  assert.match(html, /Customers/);
  const buttonCount = (html.match(/<button/g) || []).length;
  assert.equal(buttonCount, 4);
});

test('Header displays offline queued badge and Synced indicator accurately', () => {
  const offlineHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(Header, {
        activeTab: 'dashboard',
        quoteNumber: 'QUO-2026-101',
        onSearchChange: () => {},
        searchQuery: '',
        ownerName: 'Rakesh Sharma',
        ownerRole: 'Owner',
        isOnline: false,
        pendingSyncQueue: TWO_QUOTES,
      })
    )
  );
  assert.match(offlineHtml, /Offline — 2 quotes queued/);

  const nativeSyncedHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(Header, {
        activeTab: 'dashboard',
        quoteNumber: 'QUO-2026-101',
        onSearchChange: () => {},
        searchQuery: '',
        ownerName: 'Rakesh Sharma',
        ownerRole: 'Owner',
        isOnline: true,
        pendingSyncQueue: [],
        showSyncStatus: true,
      })
    )
  );
  assert.match(nativeSyncedHtml, /Synced/);

  const webOnlineHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(Header, {
        activeTab: 'dashboard',
        quoteNumber: 'QUO-2026-101',
        onSearchChange: () => {},
        searchQuery: '',
        ownerName: 'Rakesh Sharma',
        ownerRole: 'Owner',
        isOnline: true,
        pendingSyncQueue: [],
      })
    )
  );
  assert.equal(webOnlineHtml.includes('Synced'), false);
});

test('ConfigurationForm dimension inputs set inputMode="decimal" for mobile keypads', () => {
  const html = renderToStaticMarkup(
    React.createElement(ConfigurationForm, {
      typologyId: '2track-sliding-win',
      rawWidth: 48,
      rawHeight: 60,
      unit: 'in',
      quantity: 1,
      locationTag: 'Hall',
      glassPackage: '5mm Clear Float (Toughened)',
      profileBrand: 'Kommerling White',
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
      trackCount: 2,
      panelCount: 2,
      openingDirection: 'slide-left',
      isEditing: false,
      onUpdateWidth: () => {},
      onUpdateHeight: () => {},
      onUpdateUnit: () => {},
      onUpdateQuantity: () => {},
      onUpdateLocationTag: () => {},
      onUpdateGlassPackage: () => {},
      onUpdateProfileBrand: () => {},
      onUpdateColorFoil: () => {},
      onToggleAccessory: () => {},
      onUpdateTrackCount: () => {},
      onUpdatePanelCount: () => {},
      onUpdateOpeningDirection: () => {},
      onSubmitItem: () => {},
    })
  );
  assert.match(html, /inputMode="decimal"/i);
});

test('Header avatar button uses accessible profile photo sheet trigger and nativeMedia avoids CameraSource.Prompt', async () => {
  const { capturePhotoDataUrl, takePhotoDataUrl, pickGalleryPhotoDataUrl } = await import('../../src/utils/nativeMedia');
  const fs = await import('node:fs');
  const path = await import('node:path');

  const nativeSource = fs.readFileSync(path.resolve('src/utils/nativeMedia.ts'), 'utf8');
  assert.doesNotMatch(nativeSource, /CameraSource\.Prompt/);
  assert.equal(await takePhotoDataUrl(), null);
  assert.equal(await pickGalleryPhotoDataUrl(), null);
  assert.equal(await capturePhotoDataUrl('camera'), null);

  const headerHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(Header, {
        activeTab: 'dashboard',
        quoteNumber: 'QUO-2026-101',
        onSearchChange: () => {},
        searchQuery: '',
        ownerName: 'JS Upvc',
        ownerRole: 'Owner',
      })
    )
  );
  assert.match(headerHtml, /aria-label="Open profile photo options"/);
  assert.match(headerHtml, /aria-expanded="false"/);
  assert.match(headerHtml, />JU</);
});
