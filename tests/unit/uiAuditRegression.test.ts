import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LanguageProvider } from '../../src/context/LanguageContext';
import { Header } from '../../src/components/layout/Header';
import { Sidebar } from '../../src/components/layout/Sidebar';
import { QuotationsView } from '../../src/components/views/QuotationsView';
import { NewQuotationBuilder } from '../../src/components/views/NewQuotationBuilder';
import { DashboardView } from '../../src/components/views/DashboardView';
import { AuthProvider } from '../../src/context/AuthContext';
import { AuthScreen } from '../../src/components/auth/AuthScreen';
import {
  _resetBackOverlayStackForTest,
  dismissTopOverlayIfAny,
  evaluateDashboardExit,
  hasActiveBackOverlay,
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
import { ParametricElevation } from '../../src/components/diagram/ParametricElevation';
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
  assert.ok(step3ReviewHtml.includes('Additional Charges &amp; Transportation'));
  assert.ok(step3ReviewHtml.includes('Save Quotation'));
  assert.ok(step3ReviewHtml.includes('Print / Save PDF'));
  assert.ok(step3ReviewHtml.includes('Share WhatsApp'));
  assert.ok(step3ReviewHtml.includes('Create GST Invoice'));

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
