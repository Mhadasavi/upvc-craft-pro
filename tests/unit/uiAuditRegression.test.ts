import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LanguageProvider } from '../../src/context/LanguageContext';
import { Header } from '../../src/components/layout/Header';
import { Sidebar } from '../../src/components/layout/Sidebar';
import { QuotationsView } from '../../src/components/views/QuotationsView';
import { DashboardView } from '../../src/components/views/DashboardView';
import { AuthProvider } from '../../src/context/AuthContext';
import { AuthScreen } from '../../src/components/auth/AuthScreen';
import {
  _resetBackOverlayStackForTest,
  dismissTopOverlayIfAny,
  evaluateDashboardExit,
  pushTabToHistory,
  registerBackDismissHandler,
  replaceHistoryAfterCommit,
  resolveBackTab,
} from '../../src/utils/backNavigation';
import { InvoicesView } from '../../src/components/views/InvoicesView';
import { ProductsRatesView } from '../../src/components/views/ProductsRatesView';
import { QuotationTable } from '../../src/components/quotation/QuotationTable';
import { ParametricElevation } from '../../src/components/diagram/ParametricElevation';
import {
  INITIAL_APP_SETTINGS,
  INITIAL_BUSINESS_PROFILE,
  INITIAL_CUSTOMERS,
  INITIAL_INVOICES,
  INITIAL_QUOTATIONS_LIST,
  INITIAL_RATE_SHEET,
} from '../../src/data/initialData';

const noop = () => {};

test('Header hides mobile-crowding utility controls behind md+ breakpoints while preserving title and notification badge', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(Header, {
        activeTab: 'quotations',
        quoteNumber: 'QUO-2026-001',
        onSearchChange: noop,
        searchQuery: '',
        ownerName: 'Uday Chaudhary',
        ownerRole: 'Owner',
        onSelectTab: noop,
        isSidebarCollapsed: false,
        onToggleSidebar: noop,
        quotations: INITIAL_QUOTATIONS_LIST,
        gstRate: 18,
        invoices: INITIAL_INVOICES,
        customers: INITIAL_CUSTOMERS,
        theme: 'light',
        onToggleTheme: noop,
        userEmail: 'owner@shop.in',
        onSignOut: noop,
        workspaceMode: 'pro',
        isOnline: true,
        pendingSyncQueue: [],
        isSyncing: false,
        onRetrySync: noop,
        onOpenMobileMenu: noop,
      })
    )
  );

  // Page title renders cleanly for Quotations
  assert.ok(html.includes('Quotations'));
  // Utility toggles (Language / Theme / Sign Out) are hidden on <md mobile header so title never crushes to 1 char
  assert.ok(html.includes('hidden md:flex'));
  assert.ok(html.includes('hidden md:inline-flex'));
  // Notification bell badge anchored inside corner instead of overlapping outer header edge
  assert.ok(html.includes('top-0.5 right-0.5'));
  // Global header omits static "Standard Fab Rate Sheet" status clutter and gives search wider xl+ space
  assert.equal(html.includes('Standard Fab Rate Sheet'), false);
  assert.ok(html.includes('xl:w-[360px]'));
});

test('Sidebar localizes Workshop and Admin labels and exposes mobile drawer quick utility controls', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(Sidebar, {
        activeTab: 'dashboard',
        onSelectTab: noop,
        shopName: 'JS Upvc Doors And Windows',
        shopCity: 'Ghaziabad',
        isCollapsed: false,
        onToggleCollapse: noop,
        theme: 'light',
        onToggleTheme: noop,
        onSignOut: noop,
        isAdmin: true,
        workspaceMode: 'pro',
        subscriptionTier: 'business',
        mobileOpen: true,
        onCloseMobile: noop,
      })
    )
  );

  assert.ok(html.includes('Workshop &amp; Challans'));
  assert.ok(html.includes('Admin Console'));
  assert.ok(html.includes('Sign Out'));
  assert.ok(html.includes('Dark'));
  assert.equal(html.includes('Quick Fab Rate Tier 1'), false);
  assert.ok(html.includes('Workshop Pro • Business'));
});

test('QuotationsView, InvoicesView, ProductsRatesView, and QuotationTable render dual mobile cards (md:hidden) and scrollable desktop tables', () => {
  const quotationsHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(QuotationsView, {
        quotations: INITIAL_QUOTATIONS_LIST,
        businessProfile: INITIAL_BUSINESS_PROFILE,
        gstRate: 18,
        searchQuery: '',
        onOpenNewQuote: noop,
        onEditQuote: noop,
        onPrintQuote: noop,
        onSendWhatsApp: noop,
        onConvertToInvoice: noop,
        onDeleteQuote: noop,
      })
    )
  );

  assert.ok(quotationsHtml.includes('md:hidden'));
  assert.ok(quotationsHtml.includes('hidden md:block overflow-x-auto'));
  assert.ok(quotationsHtml.includes('aria-label="Search quotations by quote ref, client name, or city"'));

  const invoicesHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(InvoicesView, {
        orgId: 'org-1',
        invoices: INITIAL_INVOICES,
        notes: [],
        businessProfile: INITIAL_BUSINESS_PROFILE,
        searchQuery: '',
        onAddPayment: noop,
        onDeletePayment: noop,
        onUpdateInvoice: noop,
        onDeleteInvoice: noop,
        onDuplicateInvoice: noop,
        gstRate: 18,
        hsnCode: '39252000',
        declaration: INITIAL_APP_SETTINGS.invoice.declaration,
        invoiceSettings: INITIAL_APP_SETTINGS.invoice,
      })
    )
  );

  assert.ok(invoicesHtml.includes('md:hidden'));
  assert.ok(invoicesHtml.includes('hidden md:block overflow-x-auto'));
  assert.ok(invoicesHtml.includes('aria-label="Search invoices by number, customer, GSTIN, or phone"'));

  const ratesHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(ProductsRatesView, {
        orgId: 'org-1',
        orgRole: 'owner',
        rateSheet: INITIAL_RATE_SHEET.slice(0, 3),
        industryType: 'upvc_fenestration',
        onUpdateRateSheet: noop,
        profileBrands: INITIAL_APP_SETTINGS.product.profileBrands,
        onUpdateProfileBrands: noop,
      })
    )
  );

  assert.ok(ratesHtml.includes('md:hidden'));
  assert.ok(ratesHtml.includes('hidden md:block overflow-x-auto'));
  assert.ok(ratesHtml.includes('aria-label="Search catalog typologies, SKU, or HSN"'));

  const quote = INITIAL_QUOTATIONS_LIST[0];
  const quoteTableHtml = renderToStaticMarkup(
    React.createElement(QuotationTable, {
      items: quote.items,
      customer: quote.customer,
      onEditItem: noop,
      onDuplicateItem: noop,
      onDeleteItem: noop,
      onOpenCutList: noop,
      onOpenPrintPreview: noop,
    })
  );

  assert.ok(quoteTableHtml.includes('md:hidden'));
  assert.ok(quoteTableHtml.includes('hidden md:block overflow-x-auto'));
});

test('ParametricElevation renders non-overlapping height pill, separate overlay sash badges, and dark-mode contrast classes', () => {
  const svgHtml = renderToStaticMarkup(
    React.createElement(ParametricElevation, {
      typologyId: '2track-sliding-win',
      widthInInches: 72,
      heightInInches: 60,
      unit: 'in',
      trackCount: 2,
      panelCount: 3,
      openingDirection: 'slide-right',
      profileBrand: 'Deceuninck',
      colorFoil: 'white',
      glassPackage: '24mm DGU',
      hasMesh: true,
    })
  );

  // Width and Height callouts present without truncation
  assert.ok(svgHtml.includes('W:'));
  assert.ok(svgHtml.includes('H:'));
  // Dynamic sliding sash badges (P1..P3) rendered cleanly
  assert.ok(svgHtml.includes('P1'));
  assert.ok(svgHtml.includes('P2'));
  assert.ok(svgHtml.includes('P3'));
  // Dark-mode readable sill contrast classes present
  assert.ok(svgHtml.includes('dark:fill-slate-300'));
});

test('DashboardView renders Recent Quotations & Orders with mobile cards and clearly spaced action buttons', () => {
  const dashHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(DashboardView, {
        quotations: INITIAL_QUOTATIONS_LIST,
        customers: INITIAL_CUSTOMERS,
        invoices: INITIAL_INVOICES,
        businessProfile: INITIAL_BUSINESS_PROFILE,
        onNavigateNewQuote: noop,
        onViewQuote: noop,
        onSendWhatsApp: noop,
      })
    )
  );

  assert.ok(dashHtml.includes('md:hidden divide-y'));
  assert.ok(dashHtml.includes('hidden md:block overflow-x-auto'));
  assert.ok(dashHtml.includes('inline-flex items-center justify-center gap-2.5'));
  assert.ok(dashHtml.includes('border border-emerald-200'));
});

test('Android hardware back navigation dismisses overlays in LIFO order, pops forms on save commit, and double-backs to exit', () => {
  _resetBackOverlayStackForTest();
  const closedOrder: string[] = [];
  const unregDrawer = registerBackDismissHandler(() => closedOrder.push('drawer'));
  const unregSheet = registerBackDismissHandler(() => closedOrder.push('sheet'));

  assert.equal(dismissTopOverlayIfAny(), true);
  unregSheet();
  assert.equal(dismissTopOverlayIfAny(), true);
  unregDrawer();
  assert.equal(dismissTopOverlayIfAny(), false);
  assert.deepEqual(closedOrder, ['sheet', 'drawer']);

  // Drill-down path preserves caller history: Dashboard -> Customers -> New Quotation
  let hist = pushTabToHistory([], 'dashboard', 'customers');
  hist = pushTabToHistory(hist, 'customers', 'new-quotation');
  const backFromQuote = resolveBackTab(hist, 'new-quotation');
  assert.equal(backFromQuote.nextTab, 'customers');
  const backFromCustomers = resolveBackTab(backFromQuote.nextHistory, backFromQuote.nextTab);
  assert.equal(backFromCustomers.nextTab, 'dashboard');
  assert.equal(backFromCustomers.atRootDashboard, false);

  // Terminal save commit (Quotations / Invoices) strips form wizard so Back returns to Dashboard, never reopened form
  const postCommitHist = replaceHistoryAfterCommit(hist, 'quotations');
  const backAfterSave = resolveBackTab(postCommitHist, 'quotations');
  assert.equal(backAfterSave.nextTab, 'dashboard');

  // Double-back within 2s exits on Dashboard
  const rootBack = resolveBackTab([], 'dashboard');
  assert.equal(rootBack.atRootDashboard, true);
  const firstTap = evaluateDashboardExit(0, 10000);
  assert.equal(firstTap.shouldExit, false);
  const secondFastTap = evaluateDashboardExit(firstTap.nextLastBackTimestamp, 11200);
  assert.equal(secondFastTap.shouldExit, true);
  const secondSlowTap = evaluateDashboardExit(10000, 13000);
  assert.equal(secondSlowTap.shouldExit, false);
});

test('AuthScreen omits internal setup/developer details and places sign-in form cleanly on mobile', () => {
  const authHtml = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(AuthScreen)
    )
  );

  assert.equal(authHtml.includes('VITE_SUPABASE_URL'), false);
  assert.equal(authHtml.includes('No Cloud Keys Configured'), false);
  assert.equal(authHtml.includes('Multi-User Workspace v1.0'), false);
  assert.equal(authHtml.includes('HSN 7610'), false);
  assert.ok(authHtml.includes('Sign in to your workshop'));
  assert.ok(authHtml.includes('Explore Demo Shop'));
});
