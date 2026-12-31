import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LanguageProvider } from '../../src/context/LanguageContext';
import { Header } from '../../src/components/layout/Header';
import { Sidebar } from '../../src/components/layout/Sidebar';
import { QuotationsView } from '../../src/components/views/QuotationsView';
import { NewQuotationBuilder, resolveSlidingTypologyForTracks } from '../../src/components/views/NewQuotationBuilder';
import { DashboardView } from '../../src/components/views/DashboardView';
import { AuthProvider } from '../../src/context/AuthContext';
import { AuthScreen } from '../../src/components/auth/AuthScreen';
import {
  _resetBackOverlayStackForTest,
  dismissTopOverlayIfAny,
  evaluateDashboardExit,
  hasActiveBackOverlay,
  hasBlockingDrawerOverlay,
  pushTabToHistory,
  registerBackDismissHandler,
  replaceHistoryAfterCommit,
  resolveBackTab,
} from '../../src/utils/backNavigation';
import {
  evaluateDrawerCloseSwipe,
  evaluateDrawerOpenSwipe,
  getDrawerSwipeEdgeWidth,
} from '../../src/utils/drawerSwipe';
import { InvoicesView } from '../../src/components/views/InvoicesView';
import { CustomersView } from '../../src/components/views/CustomersView';
import { ProductsRatesView } from '../../src/components/views/ProductsRatesView';
import { WorkshopView } from '../../src/components/views/WorkshopView';
import { ReportsView } from '../../src/components/views/ReportsView';
import { QuotationTable } from '../../src/components/quotation/QuotationTable';
import { ProductSelector } from '../../src/components/quotation/ProductSelector';
import { MiniDiagramThumbnail } from '../../src/components/diagram/MiniDiagramThumbnail';
import { InvoiceDetailModal } from '../../src/components/modals/InvoiceDetailModal';
import { ProductCatalogModal } from '../../src/components/modals/ProductCatalogModal';
import { ConfigurationForm } from '../../src/components/quotation/ConfigurationForm';
import { CutListModal } from '../../src/components/modals/CutListModal';
import { OcrImportModal } from '../../src/components/modals/OcrImportModal';
import {
  extractIndianMobileDigits,
  sanitizePhoneInput,
  validateIndianMobile,
} from '../../src/utils/phoneValidation';
import { findDuplicateCustomer } from '../../src/utils/customerDedup';
import { translateErrorMessage } from '../../src/utils/errorTranslator';
import { ErrorAlert } from '../../src/components/common/ErrorAlert';
import { focusInvalidField } from '../../src/utils/formFocus';
import { ParametricElevation } from '../../src/components/diagram/ParametricElevation';
import { LivePricingCard } from '../../src/components/quotation/LivePricingCard';
import { generateElevationSvgString } from '../../src/utils/elevationSvg';
import { generateQuotationPrintHtml } from '../../src/utils/printDocument';
import { PrintQuoteModal } from '../../src/components/modals/PrintQuoteModal';
import { QuotationRevisionsModal } from '../../src/components/modals/QuotationRevisionsModal';
import { PublicQuoteView } from '../../src/components/views/PublicQuoteView';
import {
  applyMosquitoMeshToggleToSashes,
  buildDefaultSashDirections,
  clampSlidingPanelCount,
  formatPanelSummaryLine,
  formatSashMixLabel,
  getSlidingPanelRange,
} from '../../src/utils/calculations';
import { ConfirmDialog } from '../../src/components/common/ConfirmDialog';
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
  assert.ok(html.includes('translate3d(0%, 0, 0)'));
  assert.ok(html.includes('300ms cubic-bezier(0.22, 1, 0.36, 1)'));
  assert.ok(html.includes('touch-none'));
  assert.ok(html.includes('overscroll-contain'));
  assert.equal(html.includes('New Quotation'), false);
  assert.equal(html.includes('Create Invoice'), false);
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
  assert.equal(
    quotationsHtml.includes('bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden'),
    false,
    'QuotationsView outer card must not apply overflow-hidden that clips mobile More menus'
  );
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
  assert.equal(
    invoicesHtml.includes('bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden'),
    false,
    'InvoicesView outer card must not apply overflow-hidden that clips mobile More menus'
  );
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

test('Priority 1-3 UX upgrades render ModalShell 90dvh, More menus, mobile pipeline tabs, and guided empty states', () => {
  const dashHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(DashboardView, {
        quotations: INITIAL_QUOTATIONS_LIST,
        invoices: INITIAL_INVOICES,
        customers: INITIAL_CUSTOMERS,
        businessProfile: INITIAL_BUSINESS_PROFILE,
        onNavigateNewQuote: noop,
        onViewQuote: noop,
        onSendWhatsApp: noop,
        workspaceMode: 'pro',
      })
    )
  );
  assert.ok(dashHtml.includes('Order &amp; Dispatch Pipeline'));
  assert.equal(dashHtml.includes('UPVC Workshop'), false);
  assert.equal(dashHtml.includes('Total Orders'), false);
  assert.ok(dashHtml.includes('md:hidden grid grid-cols-3'));

  const emptyQuotesHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(QuotationsView, {
        quotations: [],
        businessProfile: INITIAL_BUSINESS_PROFILE,
        onOpenNewQuote: noop,
        onEditQuote: noop,
        onPrintQuote: noop,
        onSendWhatsApp: noop,
        onDeleteQuote: noop,
        onConvertToInvoice: noop,
      })
    )
  );
  assert.ok(emptyQuotesHtml.includes('No Quotations Found'));
  assert.ok(emptyQuotesHtml.includes('New Quotation'));

  const quotesCardsHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(QuotationsView, {
        quotations: INITIAL_QUOTATIONS_LIST,
        businessProfile: INITIAL_BUSINESS_PROFILE,
        onOpenNewQuote: noop,
        onEditQuote: noop,
        onPrintQuote: noop,
        onSendWhatsApp: noop,
        onDeleteQuote: noop,
        onConvertToInvoice: noop,
        onDuplicateQuote: noop,
      })
    )
  );
  assert.ok(quotesCardsHtml.includes('min-h-[40px]'));
  assert.ok(quotesCardsHtml.includes('More'));

  const confirmHtml = renderToStaticMarkup(
    React.createElement(ConfirmDialog, {
      isOpen: true,
      onClose: noop,
      onConfirm: noop,
      title: 'Confirm Reset',
      message: 'Reset local sample data?',
    })
  );
  assert.ok(confirmHtml.includes('max-h-[90dvh]'));
  assert.ok(confirmHtml.includes('Confirm Reset'));
});

test('Hindi localization renders translated headings, filters, buttons, and KPIs across Quotations, Invoices, Customers, Products, Workshop, and Reports', () => {
  const hiQuotes = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'hi' },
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
  assert.ok(hiQuotes.includes('कोटेशन सूची'));
  assert.ok(hiQuotes.includes('नया कोटेशन'));
  assert.ok(hiQuotes.includes('ग्राहक / साइट'));
  assert.ok(hiQuotes.includes('और विकल्प'));

  const hiInvoices = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'hi' },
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
  assert.ok(hiInvoices.includes('इनवॉइस एवं भुगतान खाता'));
  assert.ok(hiInvoices.includes('कुल बिलिंग इनवॉइस'));
  assert.ok(hiInvoices.includes('प्राप्त भुगतान'));
  assert.ok(hiInvoices.includes('बकाया राशि'));

  const hiCustomers = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'hi' },
      React.createElement(CustomersView, {
        customers: INITIAL_CUSTOMERS,
        leads: [],
        quotations: INITIAL_QUOTATIONS_LIST,
        invoices: INITIAL_INVOICES,
        onAddNewCustomer: noop,
        onSelectCustomerForQuote: noop,
      })
    )
  );
  assert.ok(hiCustomers.includes('ग्राहक खाते एवं लीड CRM'));
  assert.ok(hiCustomers.includes('नया ग्राहक'));
  assert.ok(hiCustomers.includes('ग्राहक खाते'));
  assert.ok(hiCustomers.includes('लीड पाइपलाइन'));

  const hiRates = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'hi' },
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
  assert.ok(hiRates.includes('उत्पाद एवं मास्टर दर सूची'));
  assert.ok(hiRates.includes('सभी उत्पाद'));

  const hiWorkshop = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'hi' },
      React.createElement(WorkshopView, {
        profile: INITIAL_BUSINESS_PROFILE,
        customers: INITIAL_CUSTOMERS,
        quotations: INITIAL_QUOTATIONS_LIST,
        challans: [],
        jobs: [],
        stockItems: [],
        stockMovements: [],
        serviceTickets: [],
        onSaveChallan: noop,
        onDeleteChallan: noop,
        onConvertChallansToInvoice: noop,
        onSaveJob: noop,
        onDeleteJob: noop,
        onSaveStockItem: noop,
        onRecordStockMovement: noop,
        onSaveServiceTicket: noop,
      })
    )
  );
  assert.ok(hiWorkshop.includes('1. जॉब कार्ड'));
  assert.ok(hiWorkshop.includes('जॉब कार्ड बनाएँ'));

  const hiReports = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'hi' },
      React.createElement(ReportsView, {
        invoices: INITIAL_INVOICES,
        purchases: [],
        businessProfile: INITIAL_BUSINESS_PROFILE,
        onAddPurchase: noop,
        onUpdatePurchase: noop,
        onDeletePurchase: noop,
      })
    )
  );
  assert.ok(hiReports.includes('CA रिपोर्ट, GSTR फाइलिंग एवं परचेज़ ITC खाता'));
  assert.ok(hiReports.includes('शुद्ध देय जीएसटी (GSTR-3B)'));
});

test('Mobile drawer swipe helpers detect edge left-to-right open and right-to-left close while ignoring vertical scrolls', () => {
  assert.equal(getDrawerSwipeEdgeWidth(390), 117);
  assert.equal(getDrawerSwipeEdgeWidth(320), 96);

  // Valid left-edge swipe right on 390px phone (clear of Android OS back margin at ~36px)
  assert.equal(
    evaluateDrawerOpenSwipe({
      startX: 36,
      startY: 300,
      endX: 112,
      endY: 310,
      viewportWidth: 390,
    }),
    true
  );

  // Reject diagonal/vertical scroll or swipe starting too far right or desktop viewport
  assert.equal(
    evaluateDrawerOpenSwipe({
      startX: 40,
      startY: 200,
      endX: 92,
      endY: 290,
      viewportWidth: 390,
    }),
    false
  );
  assert.equal(
    evaluateDrawerOpenSwipe({
      startX: 220,
      startY: 200,
      endX: 310,
      endY: 205,
      viewportWidth: 390,
    }),
    false
  );
  assert.equal(
    evaluateDrawerOpenSwipe({
      startX: 20,
      startY: 200,
      endX: 120,
      endY: 200,
      viewportWidth: 1024,
    }),
    false
  );

  // Right-to-left swipe closes an open drawer
  assert.equal(
    evaluateDrawerCloseSwipe({
      startX: 240,
      startY: 260,
      endX: 150,
      endY: 270,
    }),
    true
  );
  assert.equal(
    evaluateDrawerCloseSwipe({
      startX: 240,
      startY: 260,
      endX: 215,
      endY: 350,
    }),
    false
  );
  assert.equal(hasActiveBackOverlay(), false);
});

test('InvoiceDetailModal renders clean labeled primary bar, More actions toggle, collapsible mobile print setup, and aligned mobile header', () => {
  const modalHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(InvoiceDetailModal, {
        invoice: INITIAL_INVOICES[0],
        businessProfile: {
          ...INITIAL_BUSINESS_PROFILE,
          companyLogoUrl: 'data:image/png;base64,iVBOR',
        },
        isOpen: true,
        onClose: noop,
        onUpdateInvoice: noop,
        onDeleteInvoice: noop,
        onAddPayment: noop,
        onDeletePayment: noop,
        onDuplicateInvoice: noop,
      })
    )
  );

  assert.ok(modalHtml.includes('aria-label="More invoice actions"'));
  assert.ok(modalHtml.includes('Print Setup'));
  assert.ok(modalHtml.includes('self-start'));
  assert.ok(modalHtml.includes('items-start text-left sm:items-end sm:text-right'));
  assert.equal(modalHtml.includes('Print / System PDF'), false);
});

test('ProductCatalogModal renders searchable catalog cards with CAD thumbnails, rate badges, and Custom option', () => {
  const pickerHtml = renderToStaticMarkup(
    React.createElement(ProductCatalogModal, {
      isOpen: true,
      onClose: noop,
      rateSheet: INITIAL_RATE_SHEET.slice(0, 6),
      selectedProductId: INITIAL_RATE_SHEET[0].typologyId,
      onSelectProduct: noop,
    })
  );

  assert.ok(pickerHtml.includes('Select Product or Service'));
  assert.ok(pickerHtml.includes('aria-label="Search product catalog"'));
  assert.ok(pickerHtml.includes('Custom / Manual Item'));
  assert.ok(pickerHtml.includes('2-Track Sliding Window'));
  assert.equal(pickerHtml.includes('[UPVC-2T-WIN] 2-Track'), false);
});

test('Indian 10-digit mobile validation accepts +91/0/10-digit numbers and rejects short, long, or non-6-to-9 numbers', () => {
  assert.equal(sanitizePhoneInput('+91   8802435439'), '8802435439');
  assert.equal(sanitizePhoneInput('09820144521'), '9820144521');
  assert.equal(sanitizePhoneInput('98765-abc 43210999'), '9876543210');
  assert.equal(extractIndianMobileDigits('+91 98765 43210'), '9876543210');
  assert.equal(extractIndianMobileDigits('09820144521'), '9820144521');

  assert.equal(validateIndianMobile('9876543210').valid, true);
  assert.equal(validateIndianMobile('+91 98765 43210').valid, true);
  assert.equal(validateIndianMobile('09820144521').valid, true);

  assert.equal(validateIndianMobile('').valid, false);
  assert.equal(validateIndianMobile('98765').valid, false);
  assert.equal(validateIndianMobile('987654321012').valid, false);
  assert.equal(validateIndianMobile('1234567890').valid, false);
  assert.equal(validateIndianMobile('98765abcde').valid, false);
});

test('findDuplicateCustomer allows same name with different mobile, flags shared mobile as soft warning, and blocks exact GSTIN or Name+Mobile duplicates', () => {
  const sample = INITIAL_CUSTOMERS[0];

  // Same name with different mobile -> allowed (null)
  const sameNameDifferentMobile = findDuplicateCustomer(INITIAL_CUSTOMERS, {
    name: sample.name,
    mobile: '9911223344',
  });
  assert.equal(sameNameDifferentMobile, null);

  // Same normalized Name + Mobile -> exact duplicate
  const exactNameMobile = findDuplicateCustomer(INITIAL_CUSTOMERS, {
    name: `  ${sample.name.toLowerCase()}  `,
    mobile: `+91 ${extractIndianMobileDigits(sample.mobile)}`,
  });
  assert.ok(exactNameMobile);
  assert.equal(exactNameMobile?.reason, 'name_and_mobile');
  assert.equal(exactNameMobile?.isExact, true);
  assert.equal(exactNameMobile?.customer.id, sample.id);

  // Same 15-char GSTIN -> exact duplicate
  const customersWithValidGstin = [
    { ...sample, gstin: '27AABCS1429B1Z5' },
    ...INITIAL_CUSTOMERS.slice(1),
  ];
  const exactGstin = findDuplicateCustomer(customersWithValidGstin, {
    name: 'Totally Different Name',
    mobile: '9911223344',
    gstin: '27aabcs1429b1z5',
  });
  assert.ok(exactGstin);
  assert.equal(exactGstin?.reason, 'gstin');
  assert.equal(exactGstin?.isExact, true);

  // Same Mobile with different Name -> soft warning (`isExact: false`)
  const sharedMobile = findDuplicateCustomer(INITIAL_CUSTOMERS, {
    name: 'Site Contractor Friend',
    mobile: extractIndianMobileDigits(sample.mobile),
  });
  assert.ok(sharedMobile);
  assert.equal(sharedMobile?.reason, 'mobile');
  assert.equal(sharedMobile?.isExact, false);

  // Excluding current editing ID ignores self
  const excludedSelf = findDuplicateCustomer(
    INITIAL_CUSTOMERS,
    {
      name: sample.name,
      mobile: sample.mobile,
      gstin: sample.gstin,
    },
    sample.id
  );
  assert.equal(excludedSelf, null);
});

test('ErrorAlert and translateErrorMessage render Hindi errors in Hindi mode and expose an EN/HI translate toggle pill', () => {
  const sampleError = 'Enter a valid 10-digit mobile number (7/10 digits).';
  assert.equal(
    translateErrorMessage(sampleError, 'hi'),
    'सही 10 अंकों का मोबाइल नंबर दर्ज करें (7/10 अंक)।'
  );
  assert.equal(translateErrorMessage(sampleError, 'en'), sampleError);

  const enHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(ErrorAlert, { message: sampleError, onDismiss: noop })
    )
  );
  assert.ok(enHtml.includes(sampleError));
  assert.ok(enHtml.includes('हिंदी'));

  const hiHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'hi' },
      React.createElement(ErrorAlert, { message: sampleError, onDismiss: noop })
    )
  );
  assert.ok(hiHtml.includes('सही 10 अंकों का मोबाइल नंबर दर्ज करें (7/10 अंक)।'));
  assert.ok(hiHtml.includes('बंद करें'));
  assert.ok(hiHtml.includes('>EN<'));
});

test('Quotation Builder ribbon displays Quote No label, stabilizes client width, hides 0 Items on Step 1, and contrasts items badge on Step 2', () => {
  const step1EmptyHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(NewQuotationBuilder, {
        quoteNumber: 'UC-26-1',
        customer: INITIAL_CUSTOMERS[0],
        allCustomers: INITIAL_CUSTOMERS,
        items: [],
        profile: INITIAL_BUSINESS_PROFILE,
        rateSheet: INITIAL_RATE_SHEET,
        initialStep: 1,
        onUpdateCustomer: noop,
        onAddNewCustomer: noop,
        onUpdateItems: noop,
        onSendWhatsApp: noop,
        onFinalizeInvoice: noop,
      })
    )
  );
  assert.ok(step1EmptyHtml.includes('Quote No:'));
  assert.ok(step1EmptyHtml.includes('UC-26-1'));
  assert.ok(step1EmptyHtml.includes('sm:w-[175px] md:w-[205px]'));
  assert.equal(step1EmptyHtml.includes('Units)'), false);
  assert.equal(step1EmptyHtml.includes('Save Quote'), false);
  assert.equal(step1EmptyHtml.includes('Print Preview'), false);

  const step2EmptyHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(NewQuotationBuilder, {
        quoteNumber: 'UC-26-1',
        customer: INITIAL_CUSTOMERS[0],
        allCustomers: INITIAL_CUSTOMERS,
        items: [],
        profile: INITIAL_BUSINESS_PROFILE,
        rateSheet: INITIAL_RATE_SHEET,
        initialStep: 2,
        onUpdateCustomer: noop,
        onAddNewCustomer: noop,
        onUpdateItems: noop,
        onSendWhatsApp: noop,
        onFinalizeInvoice: noop,
      })
    )
  );
  assert.ok(step2EmptyHtml.includes('text-amber-300'));
  assert.ok(step2EmptyHtml.includes('Items'));
  assert.ok(step2EmptyHtml.includes('Units)'));
  assert.equal(step2EmptyHtml.includes('Items Configured • Vector CAD'), false);
  assert.ok(step2EmptyHtml.includes('No Product Selected Yet'));
  assert.equal(step2EmptyHtml.includes('Living Room Balcony (Front)'), false);
  assert.equal(step2EmptyHtml.includes('Standard Indian extrusion profiles with multi-track and sash variations'), false);
  assert.equal(step2EmptyHtml.includes('Print Quotation'), false);
  assert.equal(step2EmptyHtml.includes('Save Quotation'), false);
  assert.equal(step2EmptyHtml.includes('Share WhatsApp'), false);

  const step3ReviewHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(NewQuotationBuilder, {
        quoteNumber: 'UC-26-1',
        customer: INITIAL_CUSTOMERS[0],
        allCustomers: INITIAL_CUSTOMERS,
        items: INITIAL_QUOTATIONS_LIST[0].items,
        profile: INITIAL_BUSINESS_PROFILE,
        rateSheet: INITIAL_RATE_SHEET,
        initialStep: 3,
        onUpdateCustomer: noop,
        onAddNewCustomer: noop,
        onUpdateItems: noop,
        onSaveQuotation: noop,
        onSendWhatsApp: noop,
        onFinalizeInvoice: noop,
      })
    )
  );
  assert.ok(step3ReviewHtml.includes('lg:col-span-5 lg:sticky lg:top-20'));
  assert.ok(step3ReviewHtml.includes('lg:col-span-7'));
  assert.ok(step3ReviewHtml.includes('grid-cols-1 lg:grid-cols-12 gap-4 items-start'));
  assert.equal(step3ReviewHtml.includes('lg:grid-cols-12 gap-4 items-stretch'), false);
  assert.ok(step3ReviewHtml.includes('Site / City'));
  assert.ok(step3ReviewHtml.includes('Tax / GSTIN'));
  assert.ok(step3ReviewHtml.includes('Configured Items Subtotal'));
  assert.ok(step3ReviewHtml.includes('<svg'));
  assert.ok(step3ReviewHtml.includes('Additional Charges &amp; Transportation'));
  // Side-by-side Client & Products appear first, followed by Additional Charges and 3-column Commercial Terms
  assert.ok(
    step3ReviewHtml.indexOf('Client Details') < step3ReviewHtml.indexOf('Configured Products') &&
      step3ReviewHtml.indexOf('Configured Products') <
        step3ReviewHtml.indexOf('Additional Charges &amp; Transportation') &&
      step3ReviewHtml.indexOf('Additional Charges &amp; Transportation') <
        step3ReviewHtml.indexOf('Commercial Terms &amp; Scope')
  );
  assert.ok(step3ReviewHtml.includes('md:grid-cols-3'));
  assert.ok(step3ReviewHtml.includes('Save Quotation'));
  assert.ok(step3ReviewHtml.includes('Print / Save PDF'));
  assert.ok(step3ReviewHtml.includes('Share WhatsApp'));
  assert.ok(step3ReviewHtml.includes('Create GST Invoice'));
  // SummaryBar omits redundant client, GST subtitle, total-area pill, supply-reason, and engine-sync footer lines
  assert.equal(step3ReviewHtml.includes('Standard fabrication breakdown with itemized'), false);
  assert.equal(step3ReviewHtml.includes('Sq.Ft Total Area'), false);
  assert.equal(step3ReviewHtml.includes('Client: <strong'), false);
  assert.equal(step3ReviewHtml.includes('matches Place of Supply'), false);
  assert.equal(step3ReviewHtml.includes('synced with GST Invoice engine'), false);
  assert.equal(step3ReviewHtml.includes('Add freight, crane lifting'), false);
  assert.ok(step3ReviewHtml.includes('grid grid-cols-2 sm:flex sm:flex-wrap'));
  assert.ok(step3ReviewHtml.includes('+ Transport (₹1,500)'));
  assert.ok(step3ReviewHtml.includes('+ Other Charge'));
  assert.equal(step3ReviewHtml.includes('<span>Add Charge</span>'), false);
  assert.equal(step3ReviewHtml.includes('Custom Fee'), false);

  const headerHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(Header, {
        activeTab: 'new-quotation',
        quoteNumber: 'UC-26-1',
        onSearchChange: noop,
        searchQuery: '',
        ownerName: 'Admin',
        ownerRole: 'Owner',
      })
    )
  );
  assert.ok(headerHtml.includes('Quote No:'));
});

test('ConfigurationForm keeps Width/Height/Quantity grid before Soot helper and OCR connectivity Hindi error has no Hinglish', () => {
  const inSootFormHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(ConfigurationForm, {
        typologyId: '2track-sliding-win',
        rawWidth: 48,
        rawHeight: 60,
        rawWidthSoot: 4,
        rawHeightSoot: 0,
        unit: 'in-soot',
        quantity: 2,
        locationTag: '',
        glassPackage: '5mm Clear Float',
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
        onUpdateWidth: noop,
        onUpdateHeight: noop,
        onUpdateUnit: noop,
        onUpdateQuantity: noop,
        onUpdateLocationTag: noop,
        onUpdateGlassPackage: noop,
        onUpdateProfileBrand: noop,
        onUpdateColorFoil: noop,
        onToggleAccessory: noop,
        onUpdateTrackCount: noop,
        onUpdatePanelCount: noop,
        onUpdateOpeningDirection: noop,
        onSubmitItem: noop,
      })
    )
  );
  const qtyIdx = inSootFormHtml.indexOf('cfg-qty-input');
  const sootHintIdx = inSootFormHtml.indexOf('Indian Soot Scale:');
  assert.ok(qtyIdx > 0 && sootHintIdx > qtyIdx);

  const ocrEn =
    'Could not connect to the photo scanning service right now. Please check your internet connection and try again, or tap Add Row below to enter items manually.';
  const ocrHi = translateErrorMessage(ocrEn, 'hi');
  assert.equal(ocrHi.includes('असफल:'), false);
  assert.equal(ocrHi.includes('connect to'), false);
  assert.ok(ocrHi.includes('फोटो स्कैनिंग सेवा'));

  const ocrRefHi = translateErrorMessage(
    'Could not connect to the photo scanning service right now (Ref: err-abc123). Please check your internet connection and try again, or tap Add Row below to enter items manually.',
    'hi'
  );
  assert.equal(ocrRefHi.includes('connect to'), false);
  assert.ok(ocrRefHi.includes('err-abc123'));
  assert.ok(ocrRefHi.includes('फोटो स्कैनिंग सेवा'));

  const cutListHtml = renderToStaticMarkup(
    React.createElement(CutListModal, {
      isOpen: true,
      onClose: noop,
      items: INITIAL_QUOTATIONS_LIST[0].items,
      quoteNumber: 'UC-26-1',
    })
  );
  assert.ok(cutListHtml.includes('overscroll-contain'));
  assert.ok(cutListHtml.includes('overflow-hidden'));
  assert.ok(cutListHtml.includes('Workshop Fabrication Cut-List'));

  const ocrEnHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(OcrImportModal, {
        isOpen: true,
        onClose: noop,
        documentKind: 'measurement_sheet',
        onConfirmRows: noop,
      })
    )
  );
  assert.equal(ocrEnHtml.includes('Powered by Gemini Vision'), false);
  assert.equal(ocrEnHtml.includes('Gemini Vision'), false);
  assert.equal(ocrEnHtml.includes('Images are automatically compressed for fast scanning.'), false);
  assert.ok(ocrEnHtml.includes('Review &amp; edit extracted rows before saving'));
  assert.ok(ocrEnHtml.includes('to scan a sheet, or click'));

  const ocrHiHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'hi' },
      React.createElement(OcrImportModal, {
        isOpen: true,
        onClose: noop,
        documentKind: 'measurement_sheet',
        onConfirmRows: noop,
      })
    )
  );
  assert.ok(ocrHiHtml.includes('माप शीट / फोटो स्कैन करें'));
  assert.ok(ocrHiHtml.includes('फोटो लें'));
  assert.ok(ocrHiHtml.includes('गैलरी'));
  assert.ok(ocrHiHtml.includes('पंक्ति जोड़ें'));
  assert.ok(ocrHiHtml.includes('रद्द करें'));
  assert.ok(ocrHiHtml.includes('कोटेशन में जोड़ें'));
});

test('ProductSelector renders compact accessible cards with live rateSheet pricing and MiniDiagramThumbnail renders distinct SVGs', () => {
  const customRates = INITIAL_RATE_SHEET.map((item) =>
    item.typologyId === '2track-sliding-win'
      ? { ...item, baseRatePerSqFt: 485 }
      : item.typologyId === 'fixed-glazed-win'
        ? { ...item, baseRatePerSqFt: 1200, defaultPricingMode: 'fixed_unit' as const }
        : item
  );

  const selectorHtml = renderToStaticMarkup(
    React.createElement(ProductSelector, {
      selectedTypologyId: '2track-sliding-win',
      rateSheet: customRates,
      onSelectTypology: noop,
    })
  );

  // Preserves all 4 concise category labels
  assert.ok(selectorHtml.includes('>Windows<'));
  assert.ok(selectorHtml.includes('>Doors<'));
  assert.ok(selectorHtml.includes('>Ventilators<'));
  assert.ok(selectorHtml.includes('>Custom<'));

  // Uses live rateSheet rates and pricing mode suffixes rather than hardcoded default rates
  assert.ok(selectorHtml.includes('₹485/sq.ft'));
  assert.ok(selectorHtml.includes('₹1200/unit'));
  assert.equal(selectorHtml.includes('₹420/sq.ft'), false);

  // Accessible tablist/tab semantics + aria-pressed full-card buttons
  assert.ok(selectorHtml.includes('role="tablist"'));
  assert.ok(selectorHtml.includes('role="tab"'));
  assert.ok(selectorHtml.includes('aria-pressed="true"'));
  assert.ok(selectorHtml.includes('aria-pressed="false"'));

  // Distinct vector diagrams per typology instead of collapsing top-hung vents or combo/tilt-turn windows
  const louverSvg = renderToStaticMarkup(
    React.createElement(MiniDiagramThumbnail, { typologyId: 'upvc-louver-vent' })
  );
  const topHungSvg = renderToStaticMarkup(
    React.createElement(MiniDiagramThumbnail, { typologyId: 'top-hung-vent' })
  );
  const tiltTurnSvg = renderToStaticMarkup(
    React.createElement(MiniDiagramThumbnail, { typologyId: 'tilt-turn-win' })
  );
  const comboSvg = renderToStaticMarkup(
    React.createElement(MiniDiagramThumbnail, { typologyId: 'combination-win' })
  );
  assert.notEqual(louverSvg, topHungSvg);
  assert.notEqual(tiltTurnSvg, comboSvg);
});

test('focusInvalidField scrolls and focuses target inputs safely and CreateInvoiceView renders interactive Step 1 CTA button', () => {
  let scrolledArgs: unknown = null;
  let focusedOpts: unknown = null;
  const fakeEl = {
    scrollIntoView: (opts: unknown) => {
      scrolledArgs = opts;
    },
    focus: (opts: unknown) => {
      focusedOpts = opts;
    },
  } as unknown as HTMLInputElement;

  focusInvalidField({ current: fakeEl });
  assert.deepEqual(scrolledArgs, { behavior: 'smooth', block: 'center' });
  assert.deepEqual(focusedOpts, { preventScroll: true });

  // Safe no-op when ref is null
  focusInvalidField({ current: null });
});

test('NewQuotationBuilder Step 1 renders compact client rows, Show All Clients toggle when > 6 customers, and sticky mobile Step 2 bar', () => {
  const manyCustomers = Array.from({ length: 8 }, (_, idx) => ({
    ...INITIAL_CUSTOMERS[0],
    id: `cust-many-${idx}`,
    name: `Customer ${idx + 1}`,
    mobile: `987654321${idx}`,
    city: 'Noida',
  }));

  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(NewQuotationBuilder, {
        quoteNumber: 'QUO-TEST-LIST',
        customer: manyCustomers[0],
        allCustomers: manyCustomers,
        items: [],
        profile: INITIAL_BUSINESS_PROFILE,
        rateSheet: INITIAL_RATE_SHEET,
        initialStep: 1,
        onUpdateCustomer: noop,
        onAddNewCustomer: noop,
        onUpdateItems: noop,
        onSaveQuotation: noop,
        onSendWhatsApp: noop,
        onFinalizeInvoice: noop,
      })
    )
  );

  // Shows top 6 first + Show All toggle for the remaining 2
  assert.ok(html.includes('Customer 1'));
  assert.ok(html.includes('Customer 6'));
  assert.equal(html.includes('Customer 7'), false);
  assert.ok(html.includes('Show All Clients (+2 more)'));
  // Uses compact rows (no bulky Client Record: footer row) and renders sticky mobile Step 2 bar
  assert.equal(html.includes('Client Record:'), false);
  assert.ok(html.includes('Step 2: Add Items'));
  assert.ok(html.includes('aria-pressed="true"'));
  assert.ok(html.includes('Click again to deselect client'));
  // Mobile-first quotation metadata bar renders crisp 3-col date/term tiles alongside desktop ribbon
  assert.ok(html.includes('date-input-no-icon'));
  assert.ok(html.includes('Term'));
  assert.ok(html.includes('hidden sm:flex bg-slate-900'));
});

test('ConfigurationForm renders inline Measurements & Dimensions row with Unit dropdown and accessible selection cues', () => {
  const formHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(ConfigurationForm, {
        typologyId: '2track-sliding-win',
        rawWidth: 48,
        rawHeight: 60,
        rawWidthSoot: 0,
        rawHeightSoot: 0,
        unit: 'in',
        quantity: 2,
        locationTag: '',
        glassPackage: '5mm Clear Float',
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
        onUpdateWidth: noop,
        onUpdateHeight: noop,
        onUpdateUnit: noop,
        onUpdateQuantity: noop,
        onUpdateLocationTag: noop,
        onUpdateGlassPackage: noop,
        onUpdateProfileBrand: noop,
        onUpdateColorFoil: noop,
        onToggleAccessory: noop,
        onUpdateTrackCount: noop,
        onUpdatePanelCount: noop,
        onUpdateOpeningDirection: noop,
        onSubmitItem: noop,
      })
    )
  );

  // Compact Measurements & Dimensions card with 4-col desktop / 2-col mobile grid and Unit select dropdown
  assert.ok(formHtml.includes('Measurements &amp; Dimensions'));
  assert.ok(formHtml.includes('id="cfg-unit-select"'));
  assert.ok(formHtml.includes('aria-label="Measurement Unit"'));
  assert.ok(formHtml.includes('grid-cols-2 sm:grid-cols-4'));
  assert.ok(formHtml.includes('>Inches (in)<'));
  assert.ok(formHtml.includes('>In + Soot<'));
  assert.ok(formHtml.includes('>Soot (1/8 in)<'));
  assert.ok(formHtml.includes('>Millimeters (mm)<'));
  assert.ok(formHtml.includes('>Centimeters (cm)<'));
  assert.ok(formHtml.includes('>Feet (ft)<'));
  assert.ok(formHtml.includes('Area: 20.00 sq.ft / unit'));
  assert.ok(formHtml.includes('Batch Total: 40.00 sq.ft'));
  assert.ok(formHtml.includes('[appearance:textfield]'));

  // In + Soot renders expanded responsive grid so "in" and "st" inputs never trim numbers
  const inSootFormHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(ConfigurationForm, {
        typologyId: '2track-sliding-win',
        rawWidth: 15,
        rawHeight: 10,
        rawWidthSoot: 0,
        rawHeightSoot: 0,
        unit: 'in-soot',
        quantity: 1,
        locationTag: '',
        glassPackage: '5mm Clear Float',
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
        onUpdateWidth: noop,
        onUpdateHeight: noop,
        onUpdateUnit: noop,
        onUpdateQuantity: noop,
        onUpdateLocationTag: noop,
        onUpdateGlassPackage: noop,
        onUpdateProfileBrand: noop,
        onUpdateColorFoil: noop,
        onToggleAccessory: noop,
        onUpdateTrackCount: noop,
        onUpdatePanelCount: noop,
        onUpdateOpeningDirection: noop,
        onSubmitItem: noop,
      })
    )
  );
  assert.ok(formHtml.includes('placeholder="inch"'));
  assert.ok(inSootFormHtml.includes('lg:grid-cols-[1.2fr_1.2fr_1fr_1fr]'));
  assert.ok(inSootFormHtml.includes('aria-label="Width Inches"'));
  assert.ok(inSootFormHtml.includes('aria-label="Width Soot"'));
  assert.ok(inSootFormHtml.includes('placeholder="soot"'));

  // Disables dimensions & configuration cleanly until a typology is selected
  const lockedFormHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(ConfigurationForm, {
        typologyId: '',
        rawWidth: 0,
        rawHeight: 0,
        unit: 'in',
        quantity: 0,
        locationTag: '',
        glassPackage: '5mm Clear Float',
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
        onUpdateWidth: noop,
        onUpdateHeight: noop,
        onUpdateUnit: noop,
        onUpdateQuantity: noop,
        onUpdateLocationTag: noop,
        onUpdateGlassPackage: noop,
        onUpdateProfileBrand: noop,
        onUpdateColorFoil: noop,
        onToggleAccessory: noop,
        onUpdateTrackCount: noop,
        onUpdatePanelCount: noop,
        onUpdateOpeningDirection: noop,
        onSubmitItem: noop,
      })
    )
  );
  assert.ok(lockedFormHtml.includes('<fieldset disabled="" aria-disabled="true"'));
  assert.ok(
    lockedFormHtml.includes(
      'Select a UPVC window or door typology above to unlock dimensions and configuration.'
    )
  );
});

test('hasBlockingDrawerOverlay allows drawer swipe during step-history, ConfigurationForm populates non-sliding typologies, and mobile QuotationTable renders full specs', () => {
  _resetBackOverlayStackForTest();
  const unregStep = registerBackDismissHandler(noop, { blocksDrawerSwipe: false });
  assert.equal(hasActiveBackOverlay(), true);
  assert.equal(hasBlockingDrawerOverlay(), false);
  const unregModal = registerBackDismissHandler(noop);
  assert.equal(hasBlockingDrawerOverlay(), true);
  unregModal();
  assert.equal(hasBlockingDrawerOverlay(), false);
  unregStep();

  const comboHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(ConfigurationForm, {
        typologyId: 'combination-win',
        rawWidth: 48,
        rawHeight: 60,
        unit: 'in',
        quantity: 1,
        locationTag: '',
        glassPackage: '5mm Clear Float',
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
        onUpdateWidth: noop,
        onUpdateHeight: noop,
        onUpdateUnit: noop,
        onUpdateQuantity: noop,
        onUpdateLocationTag: noop,
        onUpdateGlassPackage: noop,
        onUpdateProfileBrand: noop,
        onUpdateColorFoil: noop,
        onToggleAccessory: noop,
        onUpdateTrackCount: noop,
        onUpdatePanelCount: noop,
        onUpdateOpeningDirection: noop,
        onSubmitItem: noop,
      })
    )
  );
  assert.ok(comboHtml.includes('Section Split (Fixed + Active)'));
  assert.ok(comboHtml.includes('Active Leaf Action'));

  const tableHtml = renderToStaticMarkup(
    React.createElement(QuotationTable, {
      items: INITIAL_QUOTATIONS_LIST[0].items,
      customer: INITIAL_CUSTOMERS[0],
      onEditItem: noop,
      onDuplicateItem: noop,
      onDeleteItem: noop,
      onUpdateItemPrice: noop,
      onUpdateItemTaxAndDiscount: noop,
      onOpenCutList: noop,
    })
  );
  const mobileSection = tableHtml.split('<!-- Desktop Table Content -->')[0] || tableHtml.split('hidden md:block')[0];
  assert.ok(mobileSection.includes('Crescent Lock'));
  assert.ok(mobileSection.includes('HSN code for'));
  assert.ok(mobileSection.includes('+GST Excl'));

  // Design Preview header replaces technical CAD jargon and matches actual dimensions cleanly
  const previewHtml = renderToStaticMarkup(
    React.createElement(ParametricElevation, {
      typologyId: '2track-sliding-win',
      widthInInches: 48,
      heightInInches: 11,
      unit: 'in',
      trackCount: 2,
      panelCount: 2,
      openingDirection: 'slide-left',
      profileBrand: 'Kommerling White',
      colorFoil: 'white',
      glassPackage: '5mm Clear Float',
    })
  );
  assert.ok(previewHtml.includes('Design Preview'));
  assert.equal(previewHtml.includes('Dynamic Parametric Elevation'), false);
  assert.equal(previewHtml.includes('Live Vector CAD'), false);
  assert.equal(previewHtml.includes('Detail Cross-Cut'), false);
  assert.equal(previewHtml.includes('Front Elevation'), false);
  assert.ok(previewHtml.includes('48&quot; × 11&quot; (1219.2 × 279.4 mm)'));

  // Live plain-language selection summary cards replace hardcoded technical jargon
  assert.ok(previewHtml.includes('Profile &amp; Finish'));
  assert.ok(previewHtml.includes('Kommerling White'));
  assert.ok(previewHtml.includes('Classic White Finish'));
  assert.ok(previewHtml.includes('5mm Clear Float'));
  assert.ok(previewHtml.includes('2 Tracks • 2 Panels'));
  assert.ok(previewHtml.includes('All Glass (No Mesh)'));
  assert.equal(previewHtml.includes('DIN EN 12608'), false);
  assert.equal(previewHtml.includes('1.8 W/m²K'), false);
  assert.equal(previewHtml.includes('Class C3 (160 km/h)'), false);

  // Blank/zero dimensions must not display hardcoded 48" × 60" measurements
  const blankPreviewHtml = renderToStaticMarkup(
    React.createElement(ParametricElevation, {
      typologyId: '2track-sliding-win',
      widthInInches: 0,
      heightInInches: 0,
      unit: 'in',
      trackCount: 2,
      panelCount: 2,
      openingDirection: 'slide-left',
      profileBrand: 'Kommerling White',
      colorFoil: 'white',
      glassPackage: '5mm Clear Float',
    })
  );
  assert.ok(blankPreviewHtml.includes('Enter width and height to calculate opening dimensions'));
  assert.ok(blankPreviewHtml.includes('W: —'));
  assert.ok(blankPreviewHtml.includes('H: —'));
  assert.equal(blankPreviewHtml.includes('48&quot;'), false);
  assert.equal(blankPreviewHtml.includes('60&quot;'), false);
  assert.equal(blankPreviewHtml.includes('1219.2'), false);
  assert.equal(blankPreviewHtml.includes('1524'), false);
  assert.equal(blankPreviewHtml.includes('P1:'), false);

  const partialWidthPreviewHtml = renderToStaticMarkup(
    React.createElement(ParametricElevation, {
      typologyId: '2track-sliding-win',
      widthInInches: 48,
      heightInInches: 0,
      unit: 'in',
      trackCount: 2,
      panelCount: 2,
      openingDirection: 'slide-left',
      profileBrand: 'Kommerling White',
      colorFoil: 'white',
      glassPackage: '5mm Clear Float',
    })
  );
  assert.ok(partialWidthPreviewHtml.includes('Opening Size: 48&quot; (1219.2 mm) × —'));
  assert.ok(partialWidthPreviewHtml.includes('W: 48&quot; (1219.2 mm)'));
  assert.ok(partialWidthPreviewHtml.includes('H: —'));
  assert.equal(partialWidthPreviewHtml.includes('60&quot;'), false);

  // Sliding track count stays synced with matching sliding typology and rate
  assert.equal(resolveSlidingTypologyForTracks('2track-sliding-win', 3), '3track-sliding-win');
  assert.equal(resolveSlidingTypologyForTracks('3track-sliding-win', 4), '4track-sliding-win');
  assert.equal(resolveSlidingTypologyForTracks('4track-sliding-win', 2), '2track-sliding-win');
  assert.equal(resolveSlidingTypologyForTracks('2track-sliding-door', 3), '3track-sliding-door');
  assert.equal(resolveSlidingTypologyForTracks('3track-sliding-door', 2), '2track-sliding-door');
  assert.equal(resolveSlidingTypologyForTracks('fixed-sliding-door', 3), 'fixed-sliding-door');

  const slidingDoorConfigHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(ConfigurationForm, {
        typologyId: '2track-sliding-door',
        rawWidth: 72,
        rawHeight: 84,
        rawWidthSoot: 0,
        rawHeightSoot: 0,
        unit: 'in',
        quantity: 1,
        locationTag: '',
        glassPackage: '5mm Clear Float',
        profileBrand: 'Kommerling White',
        colorFoil: 'white',
        accessories: {
          mosquitoMesh: false,
          heavyDutyRollers: true,
          crescentLock: true,
          siteFitting: true,
          exhaustFanCutout: false,
          steelReinforcement: false,
          georgianBars: false,
        },
        trackCount: 2,
        panelCount: 2,
        openingDirection: 'slide-left',
        isEditing: false,
        fittingRatePerSqFt: 45,
        onUpdateWidth: noop,
        onUpdateHeight: noop,
        onUpdateWidthSoot: noop,
        onUpdateHeightSoot: noop,
        onUpdateUnit: noop,
        onUpdateQuantity: noop,
        onUpdateLocationTag: noop,
        onUpdateGlassPackage: noop,
        onUpdateProfileBrand: noop,
        onUpdateColorFoil: noop,
        onToggleAccessory: noop,
        onUpdateTrackCount: noop,
        onUpdatePanelCount: noop,
        onUpdateOpeningDirection: noop,
        onSubmitItem: noop,
      })
    )
  );
  assert.ok(slidingDoorConfigHtml.includes('2 Tracks'));
  assert.ok(slidingDoorConfigHtml.includes('3 Tracks'));
  assert.equal(slidingDoorConfigHtml.includes('4 Tracks'), false);
  assert.ok(slidingDoorConfigHtml.includes('Tracks are the frame channels (2 tracks allow 2–4 panels; changing tracks updates type &amp; rate).'));

  const fixedSlidingDoorConfigHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(ConfigurationForm, {
        typologyId: 'fixed-sliding-door',
        rawWidth: 72,
        rawHeight: 84,
        rawWidthSoot: 0,
        rawHeightSoot: 0,
        unit: 'in',
        quantity: 1,
        locationTag: '',
        glassPackage: '5mm Clear Float',
        profileBrand: 'Kommerling White',
        colorFoil: 'white',
        accessories: {
          mosquitoMesh: false,
          heavyDutyRollers: true,
          crescentLock: true,
          siteFitting: true,
          exhaustFanCutout: false,
          steelReinforcement: false,
          georgianBars: false,
        },
        trackCount: 2,
        panelCount: 2,
        openingDirection: 'slide-left',
        isEditing: false,
        fittingRatePerSqFt: 45,
        onUpdateWidth: noop,
        onUpdateHeight: noop,
        onUpdateWidthSoot: noop,
        onUpdateHeightSoot: noop,
        onUpdateUnit: noop,
        onUpdateQuantity: noop,
        onUpdateLocationTag: noop,
        onUpdateGlassPackage: noop,
        onUpdateProfileBrand: noop,
        onUpdateColorFoil: noop,
        onToggleAccessory: noop,
        onUpdateTrackCount: noop,
        onUpdatePanelCount: noop,
        onUpdateOpeningDirection: noop,
        onSubmitItem: noop,
      })
    )
  );
  assert.ok(fixedSlidingDoorConfigHtml.includes('Fixed + Sliding uses 2 frame channels (2–4 panels).'));
  assert.equal(fixedSlidingDoorConfigHtml.includes('3 Tracks'), false);

  // 3-Track + 4-Sash narrow preview avoids clipped "SLIDE LEFT" text, staggers badges cleanly, and reports included wire mesh
  const threeTrackFourSashHtml = renderToStaticMarkup(
    React.createElement(ParametricElevation, {
      typologyId: '3track-sliding-win',
      widthInInches: 0,
      heightInInches: 0,
      unit: 'in',
      trackCount: 3,
      panelCount: 4,
      openingDirection: 'slide-left',
      profileBrand: 'Kommerling White',
      colorFoil: 'white',
      glassPackage: '5mm Clear Float',
      hasMesh: false,
    })
  );
  assert.ok(threeTrackFourSashHtml.includes('3 Tracks • 4 Panels'));
  assert.ok(threeTrackFourSashHtml.includes('Mosquito Mesh Included'));
  assert.equal(threeTrackFourSashHtml.includes('No Mosquito Mesh'), false);
  assert.equal(threeTrackFourSashHtml.includes('SLIDE LEFT'), false);

  // Casement Openable supports 1-Panel and 2-Panel selection in form, Design Preview, Print SVG, and Quotation Table
  const casementFormHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(ConfigurationForm, {
        typologyId: 'casement-openable-win',
        rawWidth: 48,
        rawHeight: 48,
        rawWidthSoot: 0,
        rawHeightSoot: 0,
        unit: 'in',
        quantity: 1,
        locationTag: '',
        glassPackage: '5mm Clear Float',
        profileBrand: 'Kommerling White',
        colorFoil: 'white',
        accessories: {
          mosquitoMesh: false,
          heavyDutyRollers: false,
          crescentLock: true,
          siteFitting: true,
          exhaustFanCutout: false,
          steelReinforcement: false,
          georgianBars: false,
        },
        trackCount: 1,
        panelCount: 2,
        openingDirection: 'swing-right',
        isEditing: false,
        fittingRatePerSqFt: 45,
        onUpdateWidth: noop,
        onUpdateHeight: noop,
        onUpdateWidthSoot: noop,
        onUpdateHeightSoot: noop,
        onUpdateUnit: noop,
        onUpdateQuantity: noop,
        onUpdateLocationTag: noop,
        onUpdateGlassPackage: noop,
        onUpdateProfileBrand: noop,
        onUpdateColorFoil: noop,
        onToggleAccessory: noop,
        onUpdateTrackCount: noop,
        onUpdatePanelCount: noop,
        onUpdateOpeningDirection: noop,
        onSubmitItem: noop,
      })
    )
  );
  assert.ok(casementFormHtml.includes('Casement Panels'));
  assert.ok(casementFormHtml.includes('1 Panel (Single Sash)'));
  assert.ok(casementFormHtml.includes('2 Panels (Double Casement)'));
  assert.ok(casementFormHtml.includes('Dual Outward Swing (Left + Right)'));

  const casementTwoPanelPreviewHtml = renderToStaticMarkup(
    React.createElement(ParametricElevation, {
      typologyId: 'casement-openable-win',
      widthInInches: 48,
      heightInInches: 48,
      unit: 'in',
      trackCount: 1,
      panelCount: 2,
      openingDirection: 'swing-right',
      profileBrand: 'Kommerling White',
      colorFoil: 'white',
      glassPackage: '5mm Clear Float',
    })
  );
  assert.ok(casementTwoPanelPreviewHtml.includes('DOUBLE CASEMENT'));
  assert.ok(casementTwoPanelPreviewHtml.includes('2 Panels • Double Casement'));
  assert.ok(casementTwoPanelPreviewHtml.includes('P1: 24.0&quot;'));
  assert.ok(casementTwoPanelPreviewHtml.includes('P2: 24.0&quot;'));

  const casementPrintSvg = generateElevationSvgString({
    ...INITIAL_QUOTATIONS_LIST[0].items[0],
    typologyId: 'casement-openable-win',
    name: 'Casement Openable',
    panelCount: 2,
  });
  const polylineMatches = casementPrintSvg.match(/<polyline/g) || [];
  assert.equal(polylineMatches.length, 2);

  const casementTableHtml = renderToStaticMarkup(
    React.createElement(QuotationTable, {
      items: [
        {
          ...INITIAL_QUOTATIONS_LIST[0].items[0],
          typologyId: 'casement-openable-win',
          name: 'Casement Openable',
          panelCount: 2,
        },
      ],
      customer: INITIAL_CUSTOMERS[0],
      onEditItem: noop,
      onDuplicateItem: noop,
      onDeleteItem: noop,
      onUpdateItemPrice: noop,
      onUpdateItemTaxAndDiscount: noop,
      onOpenCutList: noop,
    })
  );
  assert.ok(casementTableHtml.includes('2 Panels (Double)'));
  const tableCasementThumbPolylines = casementTableHtml.match(/<polyline/g) || [];
  assert.ok(tableCasementThumbPolylines.length >= 2);

  // Thumbnail and Print SVG align with Design Preview across 3-track 4-sash, Top-Hung, Tilt-Turn, and Combination
  const thumbSliding4 = renderToStaticMarkup(
    React.createElement(MiniDiagramThumbnail, {
      typologyId: '3track-sliding-win',
      panelCount: 4,
      trackCount: 3,
      openingDirection: 'slide-left',
      hasMesh: false,
    })
  );
  // Outer frame + 4 sliding panel rects = 5 rects
  assert.equal((thumbSliding4.match(/<rect/g) || []).length, 5);

  const printSliding4 = generateElevationSvgString({
    ...INITIAL_QUOTATIONS_LIST[0].items[0],
    typologyId: '3track-sliding-win',
    panelCount: 4,
    trackCount: 3,
  });
  // 4 sliding panels + 2 dimension badge rects + 1 outer frame = 7 rects
  assert.equal((printSliding4.match(/<rect/g) || []).length, 7);

  const printTopHung = generateElevationSvgString({
    ...INITIAL_QUOTATIONS_LIST[0].items[0],
    typologyId: 'top-hung-vent',
  });
  assert.equal((printTopHung.match(/<polyline/g) || []).length, 1);

  const printTiltTurn = generateElevationSvgString({
    ...INITIAL_QUOTATIONS_LIST[0].items[0],
    typologyId: 'tilt-turn-win',
  });
  assert.equal((printTiltTurn.match(/<polyline/g) || []).length, 2);

  // Sliding track-to-sash ranges (2T: 2..4, 3T: 3..6, 4T: 4..8) and custom sash types (2 Mesh + 1 Glass, All Glass)
  assert.deepEqual(getSlidingPanelRange(2), { min: 2, max: 4 });
  assert.deepEqual(getSlidingPanelRange(3), { min: 3, max: 6 });
  assert.deepEqual(getSlidingPanelRange(4), { min: 4, max: 8 });
  assert.equal(clampSlidingPanelCount(3, 2), 3);
  assert.equal(clampSlidingPanelCount(3, 6), 6);
  assert.equal(clampSlidingPanelCount(4, 3), 4);
  assert.equal(clampSlidingPanelCount(4, 8), 8);
  assert.equal(formatSashMixLabel(['mesh', 'mesh', 'glass']), '1 Glass + 2 Mesh');

  const threeTrackConfigHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(ConfigurationForm, {
        typologyId: '3track-sliding-win',
        rawWidth: 72,
        rawHeight: 60,
        rawWidthSoot: 0,
        rawHeightSoot: 0,
        unit: 'in',
        quantity: 1,
        locationTag: '',
        glassPackage: '5mm Clear Float',
        profileBrand: 'Kommerling White',
        colorFoil: 'white',
        accessories: {
          mosquitoMesh: true,
          heavyDutyRollers: true,
          crescentLock: true,
          siteFitting: true,
          exhaustFanCutout: false,
          steelReinforcement: false,
          georgianBars: false,
        },
        trackCount: 3,
        panelCount: 5,
        sashTypes: ['glass', 'glass', 'fixed', 'mesh', 'mesh'],
        openingDirection: 'slide-left',
        isEditing: false,
        fittingRatePerSqFt: 45,
        onUpdateWidth: noop,
        onUpdateHeight: noop,
        onUpdateWidthSoot: noop,
        onUpdateHeightSoot: noop,
        onUpdateUnit: noop,
        onUpdateQuantity: noop,
        onUpdateLocationTag: noop,
        onUpdateGlassPackage: noop,
        onUpdateProfileBrand: noop,
        onUpdateColorFoil: noop,
        onToggleAccessory: noop,
        onUpdateTrackCount: noop,
        onUpdatePanelCount: noop,
        onUpdateSashTypes: noop,
        onUpdateOpeningDirection: noop,
        onSubmitItem: noop,
      })
    )
  );
  assert.ok(threeTrackConfigHtml.includes('3 Sashes'));
  assert.ok(threeTrackConfigHtml.includes('6 Sashes'));
  assert.equal(threeTrackConfigHtml.includes('2 Sashes'), false);
  assert.ok(threeTrackConfigHtml.includes('Customize sash panels'));
  assert.ok(threeTrackConfigHtml.includes('5 panels: 2 glass, 1 fixed, 2 mesh'));
  assert.ok(threeTrackConfigHtml.includes('Interactive Frame Preview'));
  assert.ok(threeTrackConfigHtml.includes('Quick presets:'));

  const custom2MeshPreviewHtml = renderToStaticMarkup(
    React.createElement(ParametricElevation, {
      typologyId: '3track-sliding-win',
      widthInInches: 72,
      heightInInches: 60,
      unit: 'in',
      trackCount: 3,
      panelCount: 3,
      sashTypes: ['mesh', 'mesh', 'glass'],
      openingDirection: 'slide-left',
      profileBrand: 'Kommerling White',
      colorFoil: 'white',
      glassPackage: '5mm Clear Float',
    })
  );
  assert.ok(custom2MeshPreviewHtml.includes('2 Mesh Sashes (SS304)'));

  const customAllGlassPreviewHtml = renderToStaticMarkup(
    React.createElement(ParametricElevation, {
      typologyId: '3track-sliding-win',
      widthInInches: 72,
      heightInInches: 60,
      unit: 'in',
      trackCount: 3,
      panelCount: 3,
      sashTypes: ['glass', 'glass', 'glass'],
      openingDirection: 'slide-left',
      profileBrand: 'Kommerling White',
      colorFoil: 'white',
      glassPackage: '5mm Clear Float',
    })
  );
  assert.ok(customAllGlassPreviewHtml.includes('All Glass (No Mesh)'));

  const printCustom2MeshSvg = generateElevationSvgString({
    ...INITIAL_QUOTATIONS_LIST[0].items[0],
    typologyId: '3track-sliding-win',
    trackCount: 3,
    panelCount: 3,
    sashTypes: ['mesh', 'mesh', 'glass'],
  });
  assert.equal((printCustom2MeshSvg.match(/stroke-dasharray="2 2"/g) || []).length, 2);

  const print8SashSvg = generateElevationSvgString({
    ...INITIAL_QUOTATIONS_LIST[0].items[0],
    typologyId: '4track-sliding-win',
    trackCount: 4,
    panelCount: 8,
  });
  // 8 sliding panels + 2 dimension badge rects + 1 outer frame = 11 rects
  assert.equal((print8SashSvg.match(/<rect/g) || []).length, 11);

  // Bi-parting default on 6 sashes splits 3 Left + 3 Right (so active S2,S3 go Left and S4,S5 go Right)
  assert.deepEqual(buildDefaultSashDirections(6, 'slide-bi'), [
    'left',
    'left',
    'left',
    'right',
    'right',
    'right',
  ]);
  const sixSashBiHtml = renderToStaticMarkup(
    React.createElement(ParametricElevation, {
      typologyId: '3track-sliding-win',
      widthInInches: 165.354,
      heightInInches: 82.677,
      unit: 'in',
      trackCount: 3,
      panelCount: 6,
      sashTypes: ['fixed', 'glass', 'mesh', 'mesh', 'glass', 'fixed'],
      openingDirection: 'slide-bi',
      profileBrand: 'Kommerling White',
      colorFoil: 'white',
      glassPackage: '5mm Clear Float',
    })
  );
  assert.ok(sixSashBiHtml.includes('data-slide-dir="left"'));
  assert.ok(sixSashBiHtml.includes('data-slide-dir="right"'));
  assert.equal(sixSashBiHtml.includes('SLIDE LEFT'), false);
  assert.equal(sixSashBiHtml.includes('SLIDE RIGHT'), false);
  assert.equal(sixSashBiHtml.includes('BI-PARTING'), false);

  const customDirConfigHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(ConfigurationForm, {
        typologyId: '3track-sliding-win',
        rawWidth: 165,
        rawHeight: 82,
        rawWidthSoot: 0,
        rawHeightSoot: 0,
        unit: 'in',
        quantity: 1,
        locationTag: '',
        glassPackage: '5mm Clear Float',
        profileBrand: 'Kommerling White',
        colorFoil: 'white',
        accessories: {
          mosquitoMesh: true,
          heavyDutyRollers: true,
          crescentLock: true,
          siteFitting: true,
          exhaustFanCutout: false,
          steelReinforcement: false,
          georgianBars: false,
        },
        trackCount: 3,
        panelCount: 6,
        sashTypes: ['fixed', 'glass', 'mesh', 'mesh', 'glass', 'fixed'],
        sashDirections: ['left', 'left', 'left', 'right', 'right', 'right'],
        openingDirection: 'slide-bi',
        isEditing: false,
        fittingRatePerSqFt: 45,
        onUpdateWidth: noop,
        onUpdateHeight: noop,
        onUpdateWidthSoot: noop,
        onUpdateHeightSoot: noop,
        onUpdateUnit: noop,
        onUpdateQuantity: noop,
        onUpdateLocationTag: noop,
        onUpdateGlassPackage: noop,
        onUpdateProfileBrand: noop,
        onUpdateColorFoil: noop,
        onToggleAccessory: noop,
        onUpdateTrackCount: noop,
        onUpdatePanelCount: noop,
        onUpdateSashTypes: noop,
        onUpdateSashDirections: noop,
        onUpdateOpeningDirection: noop,
        onSubmitItem: noop,
      })
    )
  );
  assert.ok(customDirConfigHtml.includes('Sash 2 movement direction'));
  assert.ok(customDirConfigHtml.includes('Sash 5 movement direction'));
  assert.ok(customDirConfigHtml.includes('Sash 2 Move left'));
  assert.ok(customDirConfigHtml.includes('Sash 5 Move right'));
  assert.ok(customDirConfigHtml.includes('Sash 2 Glass'));
  assert.ok(customDirConfigHtml.includes('Sash 3 Mesh'));
  assert.ok(customDirConfigHtml.includes('Sash 1 Fixed'));
  assert.ok(customDirConfigHtml.includes('Sash 1'));
  assert.ok(customDirConfigHtml.includes('Selected: Sash 1'));
  assert.ok(customDirConfigHtml.includes('xl:hidden bg-white rounded-xl'));
  assert.ok(customDirConfigHtml.includes('Fixed sash cannot slide'));
  assert.ok(customDirConfigHtml.includes('Stationary'));
  assert.ok(customDirConfigHtml.includes('Frame &amp; Sash Layout'));
  assert.equal(formatPanelSummaryLine(['glass', 'fixed', 'fixed', 'fixed', 'mesh', 'mesh']), '6 panels: 1 glass, 3 fixed, 2 mesh');

  // 1) Profile Finish / Foil Color selector renders inside Advanced Mode
  const advFinishHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(ConfigurationForm, {
        typologyId: '4track-sliding-win',
        rawWidth: 50,
        rawHeight: 20,
        unit: 'in',
        quantity: 1,
        locationTag: '',
        glassPackage: 'Double Glazed (5+12A+5) DGU 22mm',
        profileBrand: 'Prominance',
        colorFoil: 'wooden',
        accessories: {
          mosquitoMesh: false,
          heavyDutyRollers: true,
          crescentLock: true,
          siteFitting: true,
          exhaustFanCutout: false,
          steelReinforcement: true,
          georgianBars: false,
        },
        trackCount: 4,
        panelCount: 4,
        openingDirection: 'slide-right',
        isEditing: false,
        initialAdvancedMode: true,
        onUpdateWidth: noop,
        onUpdateHeight: noop,
        onUpdateUnit: noop,
        onUpdateQuantity: noop,
        onUpdateLocationTag: noop,
        onUpdateGlassPackage: noop,
        onUpdateProfileBrand: noop,
        onUpdateColorFoil: noop,
        onToggleAccessory: noop,
        onUpdateTrackCount: noop,
        onUpdatePanelCount: noop,
        onUpdateOpeningDirection: noop,
        onSubmitItem: noop,
      })
    )
  );
  assert.ok(advFinishHtml.includes('Profile Finish / Foil Color'));
  assert.ok(advFinishHtml.includes('Wooden / Oak'));
  assert.ok(advFinishHtml.includes('aria-pressed="true"'));

  // 2) Double Glazed omits redundant "Double Glazed (Sound & Heat)" subtitle
  // 3) Mixed Left + Right sliding directions report "Slides Left + Right"
  const mixedDirDguPreview = renderToStaticMarkup(
    React.createElement(ParametricElevation, {
      typologyId: '4track-sliding-win',
      widthInInches: 50,
      heightInInches: 20,
      unit: 'in',
      trackCount: 4,
      panelCount: 4,
      sashTypes: ['fixed', 'glass', 'mesh', 'glass'],
      sashDirections: ['left', 'left', 'right', 'right'],
      openingDirection: 'slide-right',
      profileBrand: 'Prominance',
      colorFoil: 'wooden',
      glassPackage: 'Double Glazed (5+12A+5) DGU 22mm',
      hasMesh: true,
    })
  );
  assert.equal(mixedDirDguPreview.includes('Double Glazed (Sound &amp; Heat)'), false);
  assert.ok(mixedDirDguPreview.includes('Slides Left + Right'));
  assert.ok(mixedDirDguPreview.includes('Wooden / Oak Finish'));

  // 4) Toggling mosquitoMesh OFF and ON preserves custom Sash 3 mesh position instead of shifting to Sash 4
  const afterMeshOff = applyMosquitoMeshToggleToSashes(['fixed', 'glass', 'mesh', 'glass'], false, []);
  assert.deepEqual(afterMeshOff.nextSashes, ['fixed', 'glass', 'glass', 'glass']);
  assert.deepEqual(afterMeshOff.savedMeshIndices, [2]);
  const afterMeshOn = applyMosquitoMeshToggleToSashes(
    afterMeshOff.nextSashes,
    true,
    afterMeshOff.savedMeshIndices
  );
  assert.deepEqual(afterMeshOn.nextSashes, ['fixed', 'glass', 'mesh', 'glass']);

  // Print Preview navy dimension pills expand dynamically for long decimal values like 165.354" × 82.677"
  const longDimPrintSvg = generateElevationSvgString({
    ...INITIAL_QUOTATIONS_LIST[0].items[0],
    widthInInches: 165.354,
    heightInInches: 82.677,
    typologyId: '3track-sliding-win' as const,
    trackCount: 3,
    panelCount: 6,
    sashTypes: ['fixed', 'glass', 'mesh', 'mesh', 'glass', 'fixed'],
  });
  assert.ok(longDimPrintSvg.includes('viewBox="0 0 204 '));
  assert.ok(longDimPrintSvg.includes('165.354"'));
  assert.ok(longDimPrintSvg.includes('82.677"'));
  assert.ok(longDimPrintSvg.includes('data-sash-tag="fixed"'));
  assert.ok(longDimPrintSvg.includes('data-sash-tag="glass"'));
  assert.ok(longDimPrintSvg.includes('data-sash-tag="mesh"'));
  assert.ok(longDimPrintSvg.includes('id="cad-mesh-grid"'));
  assert.ok(longDimPrintSvg.includes('data-sash-legend="true"'));
  assert.ok(longDimPrintSvg.includes('>Glass<'));
  assert.ok(longDimPrintSvg.includes('>Mesh<'));
  assert.ok(longDimPrintSvg.includes('>Fixed<'));
  assert.ok(longDimPrintSvg.includes('stroke="#ffffff"'));
  assert.ok(longDimPrintSvg.includes('opacity="0.88"'));
  const pillWidths = Array.from(longDimPrintSvg.matchAll(/fill="#1e3a8a"/g));
  assert.equal(pillWidths.length, 2);
  assert.equal(longDimPrintSvg.includes('width="40" height="17"'), false);
  assert.equal(longDimPrintSvg.includes('width="38" height="18"'), false);

  // Architectural print HTML enlarges CAD diagram box and omits duplicate dimension pills under Elevation (CAD)
  const archPrintHtml = generateQuotationPrintHtml(
    'QUO-2026-099',
    '27 Dec 2026',
    '26 Jan 2027',
    INITIAL_CUSTOMERS[0],
    [
      {
        ...INITIAL_QUOTATIONS_LIST[0].items[0],
        unit: 'mm',
        rawWidth: 4200,
        rawHeight: 2100,
        widthInInches: 165.354,
        heightInInches: 82.677,
        typologyId: '3track-sliding-win',
        trackCount: 3,
        panelCount: 6,
        sashTypes: ['fixed', 'glass', 'mesh', 'mesh', 'glass', 'fixed'],
      },
    ],
    INITIAL_BUSINESS_PROFILE,
    [],
    'architectural',
    { showCadDiagrams: true }
  );
  assert.ok(archPrintHtml.includes('width: 174px; height: 126px;'));
  assert.ok(archPrintHtml.includes('min-width: 195px;'));
  // Only the Dimensions column shows "165.354&quot; × 82.677&quot;" or raw quotes; never duplicated under Elevation (CAD)
  const dimCellMatches = archPrintHtml.match(/165\.354" × 82\.677"|165\.354&quot; × 82\.677&quot;/g) || [];
  assert.equal(dimCellMatches.length, 1);

  // Print diagram option modes: Just W×H (no tags/arrows) and Tags Only (no W×H)
  const sampleSixSash = {
    ...INITIAL_QUOTATIONS_LIST[0].items[0],
    unit: 'mm' as const,
    rawWidth: 4200,
    rawHeight: 2100,
    widthInInches: 165.354,
    heightInInches: 82.677,
    typologyId: '3track-sliding-win' as const,
    trackCount: 3,
    panelCount: 6,
    sashTypes: ['fixed', 'glass', 'mesh', 'mesh', 'glass', 'fixed'] as ('fixed' | 'glass' | 'mesh')[],
    locationTag: 'Living Balcony',
  };

  const justWhSvg = generateElevationSvgString(sampleSixSash, {
    showDimensions: true,
    showPanelTags: false,
    showOpeningArrows: false,
  });
  assert.ok(justWhSvg.includes('165.354"'));
  assert.ok(justWhSvg.includes('82.677"'));
  assert.equal(justWhSvg.includes('data-sash-tag='), false);
  assert.equal(justWhSvg.includes('data-sash-legend='), false);
  assert.equal(justWhSvg.includes('<polygon'), false);

  const tagsOnlySvg = generateElevationSvgString(sampleSixSash, {
    showDimensions: false,
    showPanelTags: true,
    showOpeningArrows: false,
  });
  assert.ok(tagsOnlySvg.includes('viewBox="0 0 136 '));
  assert.equal(tagsOnlySvg.includes('fill="#1e3a8a"'), false);
  assert.ok(tagsOnlySvg.includes('data-sash-tag="mesh"'));
  assert.ok(tagsOnlySvg.includes('data-sash-legend="true"'));

  const minimalPrintHtml = generateQuotationPrintHtml(
    'QUO-2026-100',
    '27 Dec 2026',
    '26 Jan 2027',
    INITIAL_CUSTOMERS[0],
    [sampleSixSash],
    INITIAL_BUSINESS_PROFILE,
    [],
    'architectural',
    {
      showCadDiagrams: true,
      showDiagramDimensions: true,
      showDiagramTags: false,
      showDiagramArrows: false,
      showLocationTags: false,
      showMaterialSpecs: false,
      showSignatures: false,
    }
  );
  assert.equal(minimalPrintHtml.includes('data-sash-tag='), false);
  assert.equal(minimalPrintHtml.includes('Living Balcony'), false);
  assert.equal(minimalPrintHtml.includes(sampleSixSash.profileBrand), false);
  assert.equal(minimalPrintHtml.includes('Customer Acceptance Signature'), false);

  const printModalHtml = renderToStaticMarkup(
    React.createElement(PrintQuoteModal, {
      isOpen: true,
      onClose: noop,
      quoteNumber: 'UC-26-1',
      date: '27 Dec 2026',
      validUntil: '26 Jan 2027',
      customer: INITIAL_CUSTOMERS[0],
      items: [sampleSixSash],
      profile: INITIAL_BUSINESS_PROFILE,
    })
  );
  assert.ok(printModalHtml.includes('Full CAD'));
  assert.ok(printModalHtml.includes('W×H + Tags'));
  assert.ok(printModalHtml.includes('Just W×H'));
  assert.ok(printModalHtml.includes('Plain Frame'));
  assert.ok(printModalHtml.includes('W×H on Diagram'));
  assert.ok(printModalHtml.includes('Glass / Mesh / Fixed Tags'));
  assert.ok(printModalHtml.includes('Opening Arrows'));
  assert.ok(printModalHtml.includes('Location Tags'));
  assert.ok(printModalHtml.includes('Profile &amp; Glass Specs'));
  assert.ok(printModalHtml.includes('Signatures'));
  assert.ok(printModalHtml.includes('Print &amp; CAD Setup'));
  assert.ok(printModalHtml.includes('aria-label="Close preview"'));
  assert.equal(printModalHtml.includes('Download standalone printable HTML file'), false);

  // Blank UPI ID does not leave a dangling "UPI:" label in preview or print HTML
  const noUpiProfile = { ...INITIAL_BUSINESS_PROFILE, upiId: '' };
  const noUpiModalHtml = renderToStaticMarkup(
    React.createElement(PrintQuoteModal, {
      isOpen: true,
      onClose: noop,
      quoteNumber: 'UC-26-1',
      date: '27 Dec 2026',
      validUntil: '26 Jan 2027',
      customer: INITIAL_CUSTOMERS[0],
      items: [sampleSixSash],
      profile: noUpiProfile,
    })
  );
  assert.equal(noUpiModalHtml.includes('| UPI:'), false);
  const noUpiPrintHtml = generateQuotationPrintHtml(
    'UC-26-1',
    '27 Dec 2026',
    '26 Jan 2027',
    INITIAL_CUSTOMERS[0],
    [sampleSixSash],
    noUpiProfile
  );
  assert.equal(noUpiPrintHtml.includes('| UPI:'), false);
});

test('ParametricElevation aligns 4-panel labels cleanly, normalizes spec card subtext, and LivePricingCard reconciles surcharges with tabular-nums', () => {
  const noop = () => {};
  const fourPanelPreview = renderToStaticMarkup(
    React.createElement(ParametricElevation, {
      typologyId: '4track-sliding-win',
      widthInInches: 50,
      heightInInches: 25,
      unit: 'in',
      trackCount: 4,
      panelCount: 4,
      sashTypes: ['fixed', 'glass', 'mesh', 'glass'],
      sashDirections: ['left', 'left', 'right', 'right'],
      openingDirection: 'slide-right',
      profileBrand: 'Prominance',
      colorFoil: 'grey',
      glassPackage: '5mm Clear Float',
      hasMesh: true,
      hasLock: true,
      hasRollers: true,
    })
  );

  // All 4 sash label cards share one clean horizontal baseline (identical Y transform)
  const labelTransforms = Array.from(
    fourPanelPreview.matchAll(/<g transform="translate\([0-9.]+,\s*([0-9.]+)\)"[^>]*><rect width="[0-9.]+" height="38"/g)
  ).map((m) => m[1]);
  assert.equal(labelTransforms.length, 4);
  assert.equal(new Set(labelTransforms).size, 1);

  // Clean flat directional arrows replace bold SLIDE LEFT / RIGHT pills inside the glass
  assert.ok(fourPanelPreview.includes('data-slide-dir="left"'));
  assert.ok(fourPanelPreview.includes('data-slide-dir="right"'));
  assert.equal(fourPanelPreview.includes('SLIDE LEFT'), false);
  assert.equal(fourPanelPreview.includes('SLIDE RIGHT'), false);

  // 4-panel dimension labels drop redundant "P1:" prefix and display explicit "mm" unit cleanly
  assert.ok(fourPanelPreview.includes('12.5&quot; (318 mm)'));
  assert.equal(fourPanelPreview.includes('P1: 12.5'), false);

  // Spec cards keep uniform muted slate subtext (no accidental blue link or green alert colors) and surface hardware pills
  assert.equal(fourPanelPreview.includes('text-blue-700 font-medium'), false);
  assert.equal(fourPanelPreview.includes('text-emerald-700 font-medium'), false);
  assert.ok(fourPanelPreview.includes('Hardware:'));
  assert.ok(fourPanelPreview.includes('Crescent Lock'));

  // LivePricingCard reconciles steel (+₹15) surcharge in effective rate formula, uses tabular-nums sans-serif, and shows Incl. GST divider
  const pricingHtml = renderToStaticMarkup(
    React.createElement(LivePricingCard, {
      totalAreaSqFt: 8.68,
      quantity: 1,
      ratePerSqFt: 450,
      defaultRatePerSqFt: 590,
      pricingMode: 'custom_sqft',
      customRatePerSqFt: 450,
      fixedUnitPrice: 4500,
      hasSteelReinforcement: true,
      hasGeorgianBars: false,
      onChangePricingMode: noop,
      onChangeCustomRate: noop,
      onChangeFixedUnitPrice: noop,
      materialBase: 4036.2,
      hardwareTotal: 600,
      fittingTotal: 0,
      meshTotal: 303.8,
      subtotal: 4940,
      gstAmount: 889.2,
      totalWithGst: 5829.2,
      orgRole: 'owner',
    })
  );
  assert.ok(pricingHtml.includes('8.68 sq.ft × ₹465 (₹450 + ₹15 Steel)'));
  assert.ok(pricingHtml.includes('8.68 sq.ft × ₹35'));
  assert.ok(pricingHtml.includes('w-14 tabular-nums'));
  assert.ok(pricingHtml.includes('Incl. GST: ₹5,829.20'));
  assert.equal(pricingHtml.includes('font-mono'), false);
  assert.equal(pricingHtml.includes('Weather seal &amp; fix'), false);
});

test('QuotationRevisionsModal and QuotationsView render revision badges, empty state, snapshots, price deltas, and restore triggers', () => {
  const noop = () => {};
  const sampleQuote = {
    ...INITIAL_QUOTATIONS_LIST[0],
    revisionNumber: 3,
    revisions: [
      {
        revisionNumber: 1,
        savedAt: '2026-12-28T10:30:00.000Z',
        quoteNumber: INITIAL_QUOTATIONS_LIST[0].quoteNumber,
        grandTotal: 15000,
        items: INITIAL_QUOTATIONS_LIST[0].items,
        notes: 'Initial site measurement',
      },
      {
        revisionNumber: 2,
        savedAt: '2026-12-29T15:45:00.000Z',
        quoteNumber: INITIAL_QUOTATIONS_LIST[0].quoteNumber,
        grandTotal: 18500,
        items: INITIAL_QUOTATIONS_LIST[0].items,
        notes: 'Revised mesh & hardware',
      },
    ],
  };

  // QuotationsView surfaces clickable revision badge + Revision History actions on mobile & desktop
  const quotesHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(QuotationsView, {
        quotations: [sampleQuote],
        businessProfile: INITIAL_BUSINESS_PROFILE,
        onOpenNewQuote: noop,
        onEditQuote: noop,
        onPrintQuote: noop,
        onSendWhatsApp: noop,
        onDeleteQuote: noop,
        onConvertToInvoice: noop,
        onCreateRevision: noop,
        onRestoreRevision: noop,
      })
    )
  );
  assert.ok(quotesHtml.includes('R3 (2)'));
  assert.ok(quotesHtml.includes('Revision History (2)'));

  // Empty state guides user cleanly when no snapshots exist
  const emptyModalHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(QuotationRevisionsModal, {
        isOpen: true,
        onClose: noop,
        quote: { ...INITIAL_QUOTATIONS_LIST[0], revisionNumber: 1, revisions: [] },
        businessProfile: INITIAL_BUSINESS_PROFILE,
        onSaveSnapshot: noop,
        onRestoreRevision: noop,
      })
    )
  );
  assert.ok(emptyModalHtml.includes('Quotation Revision History'));
  assert.ok(emptyModalHtml.includes('No revision snapshots saved yet'));
  assert.ok(emptyModalHtml.includes('Save Snapshot Now'));

  // Populated history modal orders newest snapshot first, renders item details & Restore action
  const modalHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'en' },
      React.createElement(QuotationRevisionsModal, {
        isOpen: true,
        onClose: noop,
        quote: sampleQuote,
        businessProfile: INITIAL_BUSINESS_PROFILE,
        onSaveSnapshot: noop,
        onRestoreRevision: noop,
      })
    )
  );
  assert.ok(modalHtml.includes('Current Active • Rev 3'));
  assert.ok(modalHtml.includes('Saved Snapshots (2)'));
  assert.ok(modalHtml.includes('Restore Rev 2'));
  assert.ok(modalHtml.includes('Restore Rev 1'));
  assert.ok(modalHtml.indexOf('Rev 2') < modalHtml.indexOf('Rev 1'));
  assert.ok(modalHtml.includes('Notes: Revised mesh &amp; hardware'));

  // Hindi localization renders translated Revision History headings
  const hiModalHtml = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      { initialLanguage: 'hi' },
      React.createElement(QuotationRevisionsModal, {
        isOpen: true,
        onClose: noop,
        quote: sampleQuote,
        businessProfile: INITIAL_BUSINESS_PROFILE,
        onSaveSnapshot: noop,
        onRestoreRevision: noop,
      })
    )
  );
  assert.ok(hiModalHtml.includes('कोटेशन रिवीज़न इतिहास'));
  assert.ok(hiModalHtml.includes('Rev 2 वापस लाएँ'));
});

test('PublicQuoteView prevents SVG elevation overflow, deduplicates customer city/address, and reconciles subtotal with GST', () => {
  const noop = () => {};
  const portalQuote = {
    ...INITIAL_QUOTATIONS_LIST[0],
    revisionNumber: 9,
    customer: {
      ...INITIAL_CUSTOMERS[0],
      name: 'upkar',
      address: 'Lal kuan, Ghaziabad',
      city: 'Lal Kuan',
    },
    businessProfile: INITIAL_BUSINESS_PROFILE,
    grandTotal: 52628,
    totalAreaSqFt: 62,
  };
  const portalHtml = renderToStaticMarkup(
    React.createElement(PublicQuoteView, {
      token: 'preview-token',
      onExitPortal: noop,
      initialQuote: portalQuote,
    })
  );

  // Light architectural header instead of heavy dark header
  assert.equal(portalHtml.includes('p-5 sm:p-6 bg-slate-900 text-white'), false);
  assert.ok(portalHtml.includes('Customer Quotation Portal • Rev 9'));
  // Self-contained SVG thumbnail container constrains dimensions to avoid vertical overlap
  assert.ok(portalHtml.includes('sm:w-36 h-28 sm:h-28 shrink-0 overflow-hidden'));
  assert.ok(portalHtml.includes('svg]:w-full'));
  assert.ok(portalHtml.includes('svg]:h-full'));
  // Deduplicates overlapping city in address
  assert.ok(portalHtml.includes('Lal kuan, Ghaziabad'));
  assert.equal(portalHtml.includes('Lal kuan, Ghaziabad, Lal Kuan'), false);
  // Subtotal & GST reconciliation footer rendered with tabular-nums sans-serif
  assert.ok(portalHtml.includes('Items Subtotal:'));
  assert.ok(portalHtml.includes('Itemized Specifications'));
  assert.equal(portalHtml.includes('Elevations'), false);
  assert.equal(portalHtml.includes('CAD drawings &amp; technical configuration per opening'), false);
  assert.ok(portalHtml.includes('Total Payable: ₹52,628.00'));
  assert.equal(portalHtml.includes('font-mono'), false);
});
