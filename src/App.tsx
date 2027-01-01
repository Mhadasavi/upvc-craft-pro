import React, { useState, useEffect, useRef } from 'react';
import {
  AppSettings,
  AuditEvent,
  AuthUser,
  BankTransaction,
  BusinessProfile,
  CreditDebitNote,
  CrmLead,
  Customer,
  CustomerReceipt,
  DeliveryChallan,
  DiscountType,
  ExpenseEntry,
  ExtraCharge,
  FabricationJobCard,
  Invoice,
  OffcutInventoryItem,
  PaymentRecord,
  ProfileBrandOption,
  PurchaseEntry,
  Quotation,
  QuotationItem,
  QuotationStatus,
  RateSheetItem,
  RawMaterialStockItem,
  ServiceTicket,
  StockMovement,
  SubscriptionTier,
  SupplyNature,
  Vendor,
  WorkspaceMode,
} from './types';
import {
  canCreateQuotation,
  getSubscriptionHealth,
  getLocalAiUsageThisMonth,
} from './utils/subscription';
import {
  addOperationBreadcrumb,
  reportOperationFailure,
  setMonitoringScreenContext,
} from './lib/monitoring';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import {
  dismissTopOverlayIfAny,
  evaluateDashboardExit,
  pushTabToHistory,
  replaceHistoryAfterCommit,
  resolveBackTab,
  useRegisterBackDismiss,
} from './utils/backNavigation';
import { useDrawerEdgeSwipe } from './utils/drawerSwipe';
import {
  DEFAULT_PROFILE_BRANDS,
  INITIAL_APP_SETTINGS,
  INITIAL_BUSINESS_PROFILE,
  INITIAL_CRM_LEADS,
  INITIAL_CUSTOMERS,
  INITIAL_INVOICES,
  INITIAL_QUOTATIONS_LIST,
  INITIAL_RATE_SHEET,
} from './data/initialData';
import {
  buildIndustryRatePresets,
  computeQuotationTotals,
  computeMultiRateInvoiceSummary,
  explainSupplyTaxTreatment,
  hydrateRateSheetCatalog,
  roundCurrency,
  generateWhatsAppMessage,
  getNextQuotationNumber,
  getNextInvoiceNumber,
  calculateValidUntilDate,
} from './utils/calculations';
import {
  clearSyncMutation,
  createNetworkFlushMonitor,
  enqueueSyncMutation,
  loadPendingSyncQueue,
  PendingSyncMutation,
  SYNC_QUEUE_UPDATED_EVENT,
} from './utils/syncQueue';
import { generateQuotationPrintHtml } from './utils/printDocument';
import { resolvePlaceOfSupply } from './utils/gstLookup';
import { sharePdfDocumentViaWhatsApp } from './utils/pdfShare';
import {
  getScopedKey,
  getStoredWorkspaceMode,
  loadFromStorage,
  restoreDatabaseBackup,
  sanitizeAppSettingsForStorage,
  saveToStorage,
  setActiveStorageUser,
  setStoredWorkspaceMode,
  STORAGE_KEYS,
} from './utils/storage';
import { isSupabaseConfigured } from './utils/supabaseClient';
import {
  dbDeleteChallan,
  dbDeleteCustomer,
  dbDeleteExpense,
  dbDeleteInvoice,
  dbDeleteJob,
  dbDeleteLead,
  dbDeleteNote,
  dbDeleteOffcut,
  dbDeletePurchase,
  dbDeleteQuotation,
  dbDeleteReceipt,
  dbDeleteVendor,
  dbFetchAppSettings,
  dbFetchAuditLogs,
  dbFetchBankTxns,
  dbFetchBusinessProfile,
  dbFetchChallans,
  dbFetchCustomers,
  dbFetchExpenses,
  dbFetchInvoices,
  dbFetchJobs,
  dbFetchLeads,
  dbFetchNotes,
  dbFetchOffcuts,
  dbFetchPurchases,
  dbFetchQuotations,
  dbFetchRateSheet,
  dbFetchReceipts,
  dbFetchServiceTickets,
  dbFetchStockItems,
  dbFetchStockMovements,
  dbFetchVendors,
  dbSaveAppSettings,
  dbSaveAuditLog,
  dbSaveBankTxn,
  dbSaveBusinessProfile,
  dbSaveChallan,
  dbSaveCustomer,
  dbSaveExpense,
  dbSaveInvoice,
  dbSaveJob,
  dbSaveLead,
  dbSaveNote,
  dbSaveOffcut,
  dbSavePurchase,
  dbSaveQuotation,
  dbSaveRateSheet,
  dbSaveReceipt,
  dbSaveServiceTicket,
  dbSaveStockItem,
  dbSaveStockMovement,
  dbSaveVendor,
  dbUpdateQuotationStatus,
} from './services/supabaseService';
import { WorkshopView } from './components/views/WorkshopView';
import { PublicQuoteView } from './components/views/PublicQuoteView';
import { WorkspaceModeModal } from './components/modals/WorkspaceModeModal';
import { BillingUpgradeModal } from './components/modals/BillingUpgradeModal';
import { NavTab, Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { NewQuotationBuilder } from './components/views/NewQuotationBuilder';
import { DashboardView } from './components/views/DashboardView';
import { QuotationsView } from './components/views/QuotationsView';
import { CustomersView } from './components/views/CustomersView';
import { ProductsRatesView } from './components/views/ProductsRatesView';
import { InvoicesView } from './components/views/InvoicesView';
import { SettingsView } from './components/views/SettingsView';
import { CreateInvoiceView } from './components/views/CreateInvoiceView';
import { PrintQuoteModal } from './components/modals/PrintQuoteModal';
import { AuthScreen } from './components/auth/AuthScreen';
import { AccountStatusScreen } from './components/auth/AccountStatusScreen';
import { AdminPanelView } from './components/views/AdminPanelView';
import { ReportsView } from './components/views/ReportsView';
import { ThemeMode, getInitialTheme, applyTheme } from './utils/theme';
import { LanguageProvider } from './context/LanguageContext';
import { AuthProvider, useAuth } from './context/AuthContext';

function createInitialProfileForUser(user: AuthUser): BusinessProfile {
  if (user.id === 'demo-local') {
    return INITIAL_BUSINESS_PROFILE;
  }
  return {
    shopName: user.shopName || 'My uPVC Workshop',
    tagline: 'UPVC Windows, Doors & Architectural Glazing',
    ownerName: user.name || 'Shop Owner',
    role: user.role === 'super_admin' ? 'Administrator & Owner' : 'Proprietor',
    mobile: '',
    email: user.email || '',
    address: '',
    city: '',
    state: '',
    pinCode: '',
    gstin: '',
    bankName: '',
    accountNo: '',
    ifscCode: '',
    upiId: '',
    rateTier: 'Standard Commercial',
    termsAndConditions: INITIAL_BUSINESS_PROFILE.termsAndConditions,
  };
}

interface AuthenticatedWorkspaceProps {
  user: AuthUser;
  onSignOut: () => Promise<void>;
  profileSyncWarning?: string | null;
  onRefreshProfile?: () => Promise<void>;
  onOpenQuotePortal?: (token: string) => void;
}

const AuthenticatedWorkspace: React.FC<AuthenticatedWorkspaceProps> = ({
  user,
  onSignOut,
  profileSyncWarning,
  onRefreshProfile,
  onOpenQuotePortal,
}) => {
  // Synchronously bind active user scope before loading any initial state from storage
  setActiveStorageUser(user.id);
  const isDemoUser = user.id === 'demo-local';
  const useCloud = isSupabaseConfigured && !user.isLocalMode;

  // Theme State (persisted to localStorage)
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'light' ? 'dark' : 'light';
      applyTheme(next);
      return next;
    });
  };

  // Navigation State (defaults to 'dashboard' as main landing view)
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [tabHistory, setTabHistory] = useState<NavTab[]>([]);
  const activeTabRef = useRef<NavTab>('dashboard');
  const tabHistoryRef = useRef<NavTab[]>([]);
  const lastBackPressRef = useRef<number>(0);
  activeTabRef.current = activeTab;
  tabHistoryRef.current = tabHistory;

  const navigateToTab = (nextTab: NavTab) => {
    const current = activeTabRef.current;
    if (nextTab === current) return;
    const nextHist = pushTabToHistory(tabHistoryRef.current, current, nextTab);
    tabHistoryRef.current = nextHist;
    activeTabRef.current = nextTab;
    setTabHistory(nextHist);
    setActiveTab(nextTab);
  };

  const commitAndNavigate = (targetTab: 'quotations' | 'invoices') => {
    const nextHist = replaceHistoryAfterCommit(tabHistoryRef.current, targetTab);
    tabHistoryRef.current = nextHist;
    activeTabRef.current = targetTab;
    setTabHistory(nextHist);
    setActiveTab(targetTab);
  };

  const [settingsInitialTab, setSettingsInitialTab] = useState<'quotation' | 'invoice' | 'product' | 'customer' | 'shop'>('quotation');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingSyncQueue, setPendingSyncQueue] = useState<PendingSyncMutation[]>(() =>
    loadPendingSyncQueue(user.id)
  );
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);

  // Sidebar Collapse state (persisted to localStorage)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.SIDEBAR) === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEYS.SIDEBAR, String(next));
      } catch {}
      return next;
    });
  };

  // Keyboard shortcut Ctrl+B or Cmd+B to toggle sidebar collapse
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        handleToggleSidebar();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Primary Tenant-Scoped Database State
  const [businessProfile, setBusinessProfile] = useState<BusinessProfile>(() =>
    loadFromStorage(getScopedKey(STORAGE_KEYS.PROFILE, user.id), createInitialProfileForUser(user))
  );
  const [appSettings, setAppSettings] = useState<AppSettings>(() => {
    const loaded = loadFromStorage(getScopedKey(STORAGE_KEYS.SETTINGS, user.id), INITIAL_APP_SETTINGS);
    const storedMode = getStoredWorkspaceMode(user.id);
    return storedMode ? { ...loaded, workspaceMode: storedMode } : loaded;
  });
  const [showModeChooser, setShowModeChooser] = useState<boolean>(
    () => getStoredWorkspaceMode(user.id) === null
  );
  const workspaceMode: WorkspaceMode =
    getStoredWorkspaceMode(user.id) || appSettings.workspaceMode || 'pro';
  const subscriptionHealth = getSubscriptionHealth({
    userRole: user.role,
    isLocalMode: Boolean(user.isLocalMode),
    isDemoUser,
    orgTier: user.subscriptionTier,
    orgStatus: user.subscriptionStatus,
    orgExpiresAt: user.subscriptionExpiresAt,
    settingsTierOverride: appSettings.subscriptionTier,
  });
  const effectiveSubscriptionTier: SubscriptionTier = subscriptionHealth.effectiveTier;
  const [billingModalOpen, setBillingModalOpen] = useState(false);
  const [billingLockedFeature, setBillingLockedFeature] = useState<string | null>(null);
  const [customers, setCustomers] = useState<Customer[]>(() =>
    loadFromStorage(
      getScopedKey(STORAGE_KEYS.CUSTOMERS, user.id),
      isDemoUser ? INITIAL_CUSTOMERS : []
    )
  );
  const [leads, setLeads] = useState<CrmLead[]>(() =>
    loadFromStorage(
      getScopedKey(STORAGE_KEYS.LEADS, user.id),
      isDemoUser ? INITIAL_CRM_LEADS : []
    )
  );
  const [currentCustomer, setCurrentCustomer] = useState<Customer>(() => ({
    id: '',
    name: '',
    mobile: '',
    address: '',
    city: '',
  }));
  const [quotationItems, setQuotationItems] = useState<QuotationItem[]>([]);
  const [activeExtraCharges, setActiveExtraCharges] = useState<ExtraCharge[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>(() =>
    loadFromStorage(
      getScopedKey(STORAGE_KEYS.QUOTATIONS, user.id),
      isDemoUser ? INITIAL_QUOTATIONS_LIST : []
    )
  );
  const [invoices, setInvoices] = useState<Invoice[]>(() =>
    loadFromStorage(
      getScopedKey(STORAGE_KEYS.INVOICES, user.id),
      isDemoUser ? INITIAL_INVOICES : []
    )
  );
  const [purchases, setPurchases] = useState<PurchaseEntry[]>(() =>
    loadFromStorage(getScopedKey(STORAGE_KEYS.PURCHASES, user.id), [])
  );
  const [vendors, setVendors] = useState<Vendor[]>(() =>
    loadFromStorage(getScopedKey(STORAGE_KEYS.VENDORS, user.id), [])
  );
  const [customerReceipts, setCustomerReceipts] = useState<CustomerReceipt[]>(() =>
    loadFromStorage(getScopedKey(STORAGE_KEYS.RECEIPTS, user.id), [])
  );
  const [creditDebitNotes, setCreditDebitNotes] = useState<CreditDebitNote[]>(() =>
    loadFromStorage(getScopedKey(STORAGE_KEYS.NOTES, user.id), [])
  );
  const [auditLogs, setAuditLogs] = useState<AuditEvent[]>(() =>
    loadFromStorage(getScopedKey(STORAGE_KEYS.AUDIT_LOGS, user.id), [])
  );
  const [challans, setChallans] = useState<DeliveryChallan[]>(() =>
    loadFromStorage(getScopedKey(STORAGE_KEYS.CHALLANS, user.id), [])
  );
  const [jobs, setJobs] = useState<FabricationJobCard[]>(() =>
    loadFromStorage(getScopedKey(STORAGE_KEYS.JOBS, user.id), [])
  );
  const [stockItems, setStockItems] = useState<RawMaterialStockItem[]>(() =>
    loadFromStorage(getScopedKey(STORAGE_KEYS.STOCK, user.id), [])
  );
  const [offcutItems, setOffcutItems] = useState<OffcutInventoryItem[]>(() =>
    loadFromStorage(getScopedKey(STORAGE_KEYS.OFFCUTS, user.id), [])
  );
  const [stockMovements, setStockMovements] = useState<StockMovement[]>(() =>
    loadFromStorage(getScopedKey(STORAGE_KEYS.STOCK_MOVEMENTS, user.id), [])
  );
  const [serviceTickets, setServiceTickets] = useState<ServiceTicket[]>(() =>
    loadFromStorage(getScopedKey(STORAGE_KEYS.TICKETS, user.id), [])
  );
  const [expenses, setExpenses] = useState<ExpenseEntry[]>(() =>
    loadFromStorage(getScopedKey(STORAGE_KEYS.EXPENSES, user.id), [])
  );
  const [bankTransactions, setBankTransactions] = useState<BankTransaction[]>(() =>
    loadFromStorage(getScopedKey(STORAGE_KEYS.BANK_TXNS, user.id), [])
  );
  const [focusedInvoiceId, setFocusedInvoiceId] = useState<string | null>(null);
  const [rateSheet, setRateSheet] = useState<RateSheetItem[]>(() => {
    const saved = loadFromStorage<RateSheetItem[]>(
      getScopedKey(STORAGE_KEYS.RATE_SHEET, user.id),
      INITIAL_RATE_SHEET
    );
    return hydrateRateSheetCatalog(saved, INITIAL_RATE_SHEET);
  });

  // Hydrate tenant data from Supabase Cloud when configured
  const hasHydratedCloudRef = useRef(false);
  const hasUserEditedProfileRef = useRef(false);
  const hasUserEditedQuotesRef = useRef(false);
  const [isCloudProfileHydrating, setIsCloudProfileHydrating] = useState<boolean>(useCloud);
  const [cloudDataWarning, setCloudDataWarning] = useState<string | null>(null);
  const [cloudHydrateTrigger, setCloudHydrateTrigger] = useState(0);

  const retryCloudSync = () => {
    hasHydratedCloudRef.current = false;
    setCloudDataWarning(null);
    setCloudHydrateTrigger((n) => n + 1);
  };

  useEffect(() => {
    if (!useCloud || hasHydratedCloudRef.current) {
      if (!useCloud) setIsCloudProfileHydrating(false);
      return;
    }
    let active = true;
    let completed = false;
    setIsCloudProfileHydrating(true);

    // Fetch business profile immediately without waiting for heavy quote/invoice joins
    dbFetchBusinessProfile(user.id, user.orgId)
      .then((cloudProfile) => {
        if (!active) return;
        if (!hasUserEditedProfileRef.current) {
          if (cloudProfile) {
            setBusinessProfile(cloudProfile);
          } else {
            dbSaveBusinessProfile(user.id, createInitialProfileForUser(user), user.orgId);
          }
        }
      })
      .finally(() => {
        if (active) setIsCloudProfileHydrating(false);
      });

    (async () => {
      const [
        cloudSettings,
        cloudRates,
        cloudCustomers,
        cloudQuotes,
        cloudInvoices,
        cloudPurchases,
        cloudNotes,
        cloudVendors,
        cloudReceipts,
        cloudAuditLogs,
        cloudChallans,
        cloudJobs,
        cloudStockItems,
        cloudStockMovements,
        cloudOffcuts,
        cloudServiceTickets,
        cloudExpenses,
        cloudBankTxns,
        cloudLeads,
      ] = await Promise.all([
        dbFetchAppSettings(user.id, user.orgId),
        dbFetchRateSheet(user.id, user.orgId),
        dbFetchCustomers(user.id, user.orgId),
        dbFetchQuotations(user.id, user.orgId),
        dbFetchInvoices(user.id, user.orgId),
        dbFetchPurchases(user.id, user.orgId),
        dbFetchNotes(user.id, user.orgId),
        dbFetchVendors(user.id, user.orgId),
        dbFetchReceipts(user.id, user.orgId),
        dbFetchAuditLogs(user.orgId),
        dbFetchChallans(user.id, user.orgId),
        dbFetchJobs(user.id, user.orgId),
        dbFetchStockItems(user.id, user.orgId),
        dbFetchStockMovements(user.id, user.orgId),
        dbFetchOffcuts(user.id, user.orgId),
        dbFetchServiceTickets(user.id, user.orgId),
        dbFetchExpenses(user.id, user.orgId),
        dbFetchBankTxns(user.id, user.orgId),
        dbFetchLeads(user.id, user.orgId),
      ]);

      if (!active) return;
      completed = true;
      hasHydratedCloudRef.current = true;

      if (cloudQuotes === null) {
        setCloudDataWarning(
          'Could not load quotations from Supabase (check public.quotations / public.quotation_items RLS policies or GRANTs).'
        );
      } else {
        setCloudDataWarning(null);
      }

      if (cloudSettings) {
        const storedMode = getStoredWorkspaceMode(user.id);
        const resolvedMode: WorkspaceMode | undefined =
          storedMode || cloudSettings.workspaceMode;
        if (resolvedMode) {
          setStoredWorkspaceMode(resolvedMode, user.id);
          setShowModeChooser(false);
        }
        setAppSettings(resolvedMode ? { ...cloudSettings, workspaceMode: resolvedMode } : cloudSettings);
        if (
          cloudSettings.invoice?.taxpayerScheme ||
          cloudSettings.invoice?.eInvoiceEnabled !== undefined ||
          cloudSettings.invoice?.eInvoiceConfig
        ) {
          setBusinessProfile((prev) => ({
            ...prev,
            taxpayerScheme: cloudSettings.invoice.taxpayerScheme || prev.taxpayerScheme || 'regular',
            eInvoiceEnabled:
              cloudSettings.invoice.eInvoiceConfig
                ? cloudSettings.invoice.eInvoiceConfig.mode !== 'disabled'
                : cloudSettings.invoice.eInvoiceEnabled ?? prev.eInvoiceEnabled ?? false,
            eInvoiceConfig: cloudSettings.invoice.eInvoiceConfig || prev.eInvoiceConfig,
          }));
        }
      } else {
        dbSaveAppSettings(user.id, INITIAL_APP_SETTINGS, user.orgId);
      }

      if (cloudRates && cloudRates.length > 0) {
        setRateSheet(hydrateRateSheetCatalog(cloudRates, INITIAL_RATE_SHEET));
      } else {
        dbSaveRateSheet(user.id, INITIAL_RATE_SHEET);
      }

      if (cloudCustomers !== null) setCustomers(cloudCustomers);
      if (cloudQuotes !== null && !hasUserEditedQuotesRef.current) {
        setQuotations(cloudQuotes);
        setActiveQuoteNumber(
          getNextQuotationNumber(cloudQuotes, (cloudSettings || INITIAL_APP_SETTINGS).quotation)
        );
      }
      if (cloudInvoices !== null) setInvoices(cloudInvoices);
      if (cloudPurchases !== null) setPurchases(cloudPurchases);
      if (cloudNotes !== null) setCreditDebitNotes(cloudNotes);
      if (cloudVendors !== null) setVendors(cloudVendors);
      if (cloudReceipts !== null) setCustomerReceipts(cloudReceipts);
      if (cloudAuditLogs && cloudAuditLogs.length > 0) setAuditLogs(cloudAuditLogs);
      if (cloudChallans !== null) setChallans(cloudChallans);
      if (cloudJobs !== null) setJobs(cloudJobs);
      if (cloudStockItems !== null) setStockItems(cloudStockItems);
      if (cloudStockMovements !== null) setStockMovements(cloudStockMovements);
      if (cloudOffcuts !== null) setOffcutItems(cloudOffcuts);
      if (cloudServiceTickets !== null) setServiceTickets(cloudServiceTickets);
      if (cloudExpenses !== null) setExpenses(cloudExpenses);
      if (cloudBankTxns !== null) setBankTransactions(cloudBankTxns);
      if (cloudLeads !== null) setLeads(cloudLeads);
    })();

    return () => {
      active = false;
      if (!completed) {
        hasHydratedCloudRef.current = false;
      }
    };
  }, [useCloud, user.id, user.orgId, cloudHydrateTrigger]);

  // Keep pending sync queue reactive when mutations are enqueued/cleared
  useEffect(() => {
    setPendingSyncQueue(loadPendingSyncQueue(user.id));
    const onQueueUpdate = () => {
      setPendingSyncQueue(loadPendingSyncQueue(user.id));
    };
    window.addEventListener(SYNC_QUEUE_UPDATED_EVENT, onQueueUpdate);
    return () => window.removeEventListener(SYNC_QUEUE_UPDATED_EVENT, onQueueUpdate);
  }, [user.id]);

  // Flush queued offline mutations via Capacitor Network (Android/iOS) & Web online events
  const flushQueueRef = useRef<() => Promise<void>>(async () => {});
  flushQueueRef.current = async () => {
    if (!useCloud) return;
    const pending = loadPendingSyncQueue(user.id);
    if (pending.length === 0) return;
    addOperationBreadcrumb({
      category: 'sync.queue',
      message: `Flushing ${pending.length} queued offline mutations`,
      data: { queuedCount: pending.length },
    });
    setIsSyncingQueue(true);
    try {
      for (const m of pending) {
        let ok = false;
        if (m.entity === 'quotation') {
          const q = quotations.find((x) => x.id === m.payloadId);
          ok = q ? await dbSaveQuotation(user.id, q, appSettings.invoice.defaultGstRate) : true;
        } else if (m.entity === 'invoice') {
          const inv = invoices.find((x) => x.id === m.payloadId);
          ok = inv ? await dbSaveInvoice(user.id, inv) : true;
        } else if (m.entity === 'customer') {
          const cust = customers.find((x) => x.id === m.payloadId);
          ok = cust ? await dbSaveCustomer(user.id, cust) : true;
        } else if (m.entity === 'challan') {
          const dc = challans.find((x) => x.id === m.payloadId);
          ok = dc ? await dbSaveChallan(user.id, dc) : true;
        } else if (m.entity === 'job') {
          const job = jobs.find((x) => x.id === m.payloadId);
          ok = job ? await dbSaveJob(user.id, job) : true;
        } else if (m.entity === 'expense') {
          const exp = expenses.find((x) => x.id === m.payloadId);
          ok = exp ? await dbSaveExpense(user.id, exp) : true;
        } else if (m.entity === 'lead') {
          const ld = leads.find((x) => x.id === m.payloadId);
          ok = ld ? await dbSaveLead(user.id, ld) : true;
        } else if (m.entity === 'offcut') {
          const oc = offcutItems.find((x) => x.id === m.payloadId);
          ok = oc ? await dbSaveOffcut(user.id, oc) : true;
        }
        if (ok) {
          clearSyncMutation(m.entity, m.payloadId, user.id);
        } else {
          reportOperationFailure({
            errorCode: 'SYNC_OPERATION_FAILED',
            operation: `sync.flush.${m.entity}`,
            error: new Error(`Cloud sync flush failed for ${m.entity}`),
            severity: 'warning',
            metadata: { entityType: m.entity, queuedCount: pending.length },
          });
        }
      }
    } catch (err) {
      reportOperationFailure({
        errorCode: 'SYNC_OPERATION_FAILED',
        operation: 'sync.flush_queue',
        error: err,
        metadata: { queuedCount: pending.length },
      });
    } finally {
      setPendingSyncQueue(loadPendingSyncQueue(user.id));
      setIsSyncingQueue(false);
    }
  };

  useEffect(() => {
    const stopNetworkMonitor = createNetworkFlushMonitor(
      (connected) => setIsOnline(connected),
      () => flushQueueRef.current()
    );
    return () => stopNetworkMonitor();
  }, [useCloud, user.id]);

  useEffect(() => {
    if (useCloud && isOnline && pendingSyncQueue.length > 0 && !isSyncingQueue) {
      void flushQueueRef.current();
    }
  }, [useCloud, isOnline, quotations, invoices, customers, leads, challans, jobs, expenses]);

  const persistEntityToCloud = async (
    entity: 'quotation' | 'invoice' | 'customer' | 'lead' | 'challan' | 'job' | 'expense',
    payloadId: string,
    saveFn: () => Promise<boolean>
  ): Promise<boolean> => {
    if (!useCloud) return true;
    if (!isOnline) {
      enqueueSyncMutation(entity, payloadId, user.id);
      return false;
    }
    try {
      const ok = await saveFn();
      if (!ok) {
        enqueueSyncMutation(entity, payloadId, user.id);
        reportOperationFailure({
          errorCode:
            entity === 'invoice'
              ? 'INVOICE_CREATE_FAILED'
              : entity === 'challan' || entity === 'job'
              ? 'WORKSHOP_OPERATION_FAILED'
              : 'SYNC_OPERATION_FAILED',
          operation: `cloud.persist.${entity}`,
          error: new Error(`Cloud save returned false for ${entity}`),
          severity: 'warning',
          metadata: { entityType: entity },
        });
      }
      return ok;
    } catch (err) {
      enqueueSyncMutation(entity, payloadId, user.id);
      reportOperationFailure({
        errorCode: 'SYNC_OPERATION_FAILED',
        operation: `cloud.persist.${entity}`,
        error: err,
        metadata: { entityType: entity },
      });
      return false;
    }
  };

  // Auto-sync collections to user-scoped localStorage cache
  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.QUOTATIONS, user.id), quotations);
  }, [quotations, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.INVOICES, user.id), invoices);
  }, [invoices, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.PURCHASES, user.id), purchases);
  }, [purchases, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.VENDORS, user.id), vendors);
  }, [vendors, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.RECEIPTS, user.id), customerReceipts);
  }, [customerReceipts, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.NOTES, user.id), creditDebitNotes);
  }, [creditDebitNotes, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.AUDIT_LOGS, user.id), auditLogs);
  }, [auditLogs, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.CHALLANS, user.id), challans);
  }, [challans, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.JOBS, user.id), jobs);
  }, [jobs, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.STOCK, user.id), stockItems);
  }, [stockItems, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.STOCK_MOVEMENTS, user.id), stockMovements);
  }, [stockMovements, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.OFFCUTS, user.id), offcutItems);
  }, [offcutItems, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.TICKETS, user.id), serviceTickets);
  }, [serviceTickets, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.EXPENSES, user.id), expenses);
  }, [expenses, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.BANK_TXNS, user.id), bankTransactions);
  }, [bankTransactions, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.CUSTOMERS, user.id), customers);
  }, [customers, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.LEADS, user.id), leads);
  }, [leads, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.PROFILE, user.id), businessProfile);
  }, [businessProfile, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.RATE_SHEET, user.id), rateSheet);
  }, [rateSheet, user.id]);

  useEffect(() => {
    saveToStorage(getScopedKey(STORAGE_KEYS.SETTINGS, user.id), appSettings);
  }, [appSettings, user.id]);

  // Active Quote Reference Number and Dates
  const [activeQuoteNumber, setActiveQuoteNumber] = useState<string>(() => {
    const storedQuotes = loadFromStorage(
      getScopedKey(STORAGE_KEYS.QUOTATIONS, user.id),
      isDemoUser ? INITIAL_QUOTATIONS_LIST : []
    );
    const storedSettings = loadFromStorage(
      getScopedKey(STORAGE_KEYS.SETTINGS, user.id),
      INITIAL_APP_SETTINGS
    );
    return getNextQuotationNumber(storedQuotes, storedSettings.quotation);
  });

  const [activeQuoteDate, setActiveQuoteDate] = useState<string>(() =>
    new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  );

  const [activeQuoteValidUntil, setActiveQuoteValidUntil] = useState<string>(() =>
    calculateValidUntilDate(
      new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      appSettings.quotation.defaultValidityDays || 30
    )
  );

  // Active step for quotation builder (Step 1: Customer Details, Step 2: Product CAD Studio, Step 3: Review)
  const [builderStep, setBuilderStep] = useState<1 | 2 | 3>(1);
  const [activeAutoRoundOff, setActiveAutoRoundOff] = useState<boolean>(true);
  const [activeDiscountType, setActiveDiscountType] = useState<DiscountType>('percent');
  const [activeDiscountValue, setActiveDiscountValue] = useState<number>(0);
  const [activeSupplyNature, setActiveSupplyNature] = useState<SupplyNature>('composite_installation');
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);

  const handleUpdateAppSettings = (newSettings: AppSettings) => {
    const clean = sanitizeAppSettingsForStorage(newSettings);
    const prevIndustry = appSettings.industryType || 'upvc_fenestration';
    const nextIndustry = clean.industryType || 'upvc_fenestration';
    setAppSettings(clean);
    saveToStorage(getScopedKey(STORAGE_KEYS.SETTINGS, user.id), clean);
    if (useCloud) dbSaveAppSettings(user.id, clean, user.orgId);

    if (nextIndustry !== prevIndustry && nextIndustry !== 'upvc_fenestration') {
      const merged = hydrateRateSheetCatalog(rateSheet, buildIndustryRatePresets(nextIndustry));
      setRateSheet(merged);
      if (useCloud) void dbSaveRateSheet(user.id, merged);
    }

    // If active quote is not yet saved in database, update it to the new format immediately
    const alreadySaved = quotations.some((q) => q.quoteNumber === activeQuoteNumber);
    if (!alreadySaved) {
      const nextNumber = getNextQuotationNumber(quotations, clean.quotation);
      setActiveQuoteNumber(nextNumber);
    }
    showToast('Application Settings saved & database updated!');
  };

  const handleSelectWorkspaceMode = (mode: WorkspaceMode) => {
    setStoredWorkspaceMode(mode, user.id);
    setShowModeChooser(false);
    const nextSettings: AppSettings = { ...appSettings, workspaceMode: mode };
    setAppSettings(nextSettings);
    saveToStorage(getScopedKey(STORAGE_KEYS.SETTINGS, user.id), nextSettings);
    if (useCloud) dbSaveAppSettings(user.id, nextSettings, user.orgId);

    const quickAllowedTabs: NavTab[] = [
      'dashboard',
      'new-quotation',
      'customers',
      'invoices',
      'payments',
      'settings',
    ];
    if (mode === 'quick' && !quickAllowedTabs.includes(activeTab)) {
      setActiveTab('dashboard');
    }
    showToast(
      mode === 'quick'
        ? 'Switched to Quick Shop Mode (Simple)'
        : 'Switched to Workshop Pro Mode (Full ERP)'
    );
  };

  const handleUpdateProfileBrands = (brands: ProfileBrandOption[]) => {
    const updated: AppSettings = {
      ...appSettings,
      product: {
        ...appSettings.product,
        profileBrands: brands,
        defaultProfileBrand: brands.some((b) => b.name === appSettings.product.defaultProfileBrand)
          ? appSettings.product.defaultProfileBrand
          : brands[0]?.name || appSettings.product.defaultProfileBrand,
      },
    };
    setAppSettings(updated);
    saveToStorage(getScopedKey(STORAGE_KEYS.SETTINGS, user.id), updated);
    if (useCloud) dbSaveAppSettings(user.id, updated, user.orgId);
    showToast('uPVC Profile Brands updated!');
  };

  // Print modal for any quotation in directory
  const [quoteToPrint, setQuoteToPrint] = useState<Quotation | null>(null);

  // Success notification banner state
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Shared WhatsApp PDF dispatcher with clean text fallback
  const dispatchQuotationPdfViaWhatsApp = async (
    targetQuoteNumber: string,
    targetDate: string,
    targetValidUntil: string,
    targetCustomer: Customer,
    targetItems: QuotationItem[],
    targetExtraCharges: ExtraCharge[],
    targetNotes?: string,
    applyRoundOff = false,
    targetRoundOff?: number,
    discountType?: import('./types').DiscountType,
    discountValue?: number,
    approvalMeta?: {
      approvedAt?: string;
      approvedByName?: string;
      customerSignatureUrl?: string;
      sitePhotos?: import('./types').QuotationSitePhoto[];
    }
  ) => {
    const { grandTotal } = computeQuotationTotals(
      {
        items: targetItems,
        extraCharges: targetExtraCharges,
        discountType,
        discountValue,
        autoRoundOff: applyRoundOff,
        roundOff: targetRoundOff,
        customer: targetCustomer,
      },
      businessProfile,
      appSettings.invoice.defaultGstRate
    );
    const customerLabel = targetCustomer.companyName
      ? `${targetCustomer.companyName} (${targetCustomer.name})`
      : targetCustomer.name;
    const msg = generateWhatsAppMessage(
      businessProfile.shopName,
      targetQuoteNumber,
      customerLabel,
      targetItems,
      grandTotal
    );

    showToast(`Preparing PDF for ${targetQuoteNumber}...`);
    try {
      const tmpl = appSettings.quotation.defaultTemplate || 'architectural';
      const html = generateQuotationPrintHtml(
        targetQuoteNumber,
        targetDate,
        targetValidUntil,
        targetCustomer,
        targetItems,
        businessProfile,
        targetExtraCharges,
        tmpl,
        {
          template: tmpl,
          showCadDiagrams: true,
          showBankDetails: true,
          showTerms: true,
          dimensionUnit: 'in-mm',
          gstRate: appSettings.invoice.defaultGstRate,
          hsnCode: appSettings.invoice.hsnCode,
          applyRoundOff,
          roundOff: targetRoundOff,
          subscriptionTier: effectiveSubscriptionTier,
          ...(approvalMeta || {}),
        },
        targetNotes
      );
      const res = await sharePdfDocumentViaWhatsApp({
        htmlContent: html,
        customerName: targetCustomer.companyName || targetCustomer.name,
        docNumber: targetQuoteNumber,
        customerPhone: targetCustomer.mobile,
        encodedWhatsappMessage: msg,
      });
      if (res.status !== 'cancelled') {
        showToast(res.message);
      }
    } catch (err) {
      console.warn('[WhatsApp PDF Share] Falling back to text message:', err);
      const cleanPhone = targetCustomer.mobile.replace(/[^0-9]/g, '');
      const waUrl = cleanPhone.length >= 10 ? `https://wa.me/${cleanPhone}?text=${msg}` : `https://wa.me/?text=${msg}`;
      window.open(waUrl, '_blank');
      showToast(`Shared ${targetQuoteNumber} summary via WhatsApp!`);
    }
  };

  // WhatsApp Share handler
  const handleSendWhatsAppForCurrent = () => {
    if (!currentCustomer || !currentCustomer.name || !currentCustomer.name.trim()) {
      showToast('Please select a customer in Step 1 before sharing via WhatsApp.');
      return;
    }
    if (!quotationItems || quotationItems.length === 0) {
      showToast('Cannot share an empty quotation. Please add items in Step 2 first.');
      return;
    }
    const qDate =
      activeQuoteDate || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const qValid =
      activeQuoteValidUntil || calculateValidUntilDate(qDate, appSettings.quotation.defaultValidityDays || 30);
    dispatchQuotationPdfViaWhatsApp(
      activeQuoteNumber,
      qDate,
      qValid,
      currentCustomer,
      quotationItems,
      activeExtraCharges,
      appSettings.quotation.defaultNotes,
      activeAutoRoundOff,
      undefined,
      activeDiscountType,
      activeDiscountValue
    );
  };

  const handleSendWhatsAppForQuote = (quote: Quotation) => {
    dispatchQuotationPdfViaWhatsApp(
      quote.quoteNumber,
      quote.date,
      quote.validUntil,
      quote.customer,
      quote.items,
      quote.extraCharges || [],
      quote.notes,
      Boolean(quote.autoRoundOff),
      quote.roundOff,
      quote.discountType,
      quote.discountValue,
      {
        approvedAt: quote.approvedAt,
        approvedByName: quote.approvedByName,
        customerSignatureUrl: quote.customerSignatureUrl,
        sitePhotos: quote.sitePhotos,
      }
    );
  };

  // Finalize Quotation to Invoice
  const handleFinalizeInvoice = (targetQuote?: Quotation) => {
    // Validate if targetQuote is a real Quotation object and not a SyntheticEvent
    const isRealQuote = Boolean(
      targetQuote &&
      typeof targetQuote === 'object' &&
      'items' in targetQuote &&
      Array.isArray((targetQuote as Quotation).items)
    );
    const validQuote = isRealQuote ? (targetQuote as Quotation) : undefined;

    const itemsToUse = validQuote ? validQuote.items : quotationItems;
    const quoteNumToUse = validQuote ? validQuote.quoteNumber : activeQuoteNumber;
    const customerToUse = validQuote ? validQuote.customer : currentCustomer;
    const extraChargesToUse = validQuote ? (validQuote.extraCharges || []) : activeExtraCharges;

    if (!customerToUse || !customerToUse.name || !customerToUse.name.trim()) {
      showToast('Cannot create GST invoice without a valid customer. Please select a customer in Step 1.');
      return;
    }

    if (!itemsToUse || itemsToUse.length === 0) {
      showToast('Please add at least one window or door to the quotation before creating a GST invoice!');
      return;
    }

    const gstRate = appSettings.invoice.defaultGstRate ?? 18;
    const applyRoundOffToUse = validQuote ? (validQuote.autoRoundOff ?? true) : activeAutoRoundOff;
    const scheme = businessProfile.taxpayerScheme || appSettings.invoice.taxpayerScheme || 'regular';
    const resolvedPos =
      resolvePlaceOfSupply(customerToUse.shippingState, customerToUse.gstin) ||
      resolvePlaceOfSupply(businessProfile.state, businessProfile.gstin) ||
      '';
    const taxTreat = explainSupplyTaxTreatment({
      sellerGstin: businessProfile.gstin,
      sellerState: businessProfile.state,
      customerGstin: customerToUse.gstin,
      shipToGstin: customerToUse.shippingGstin,
      customerState: customerToUse.shippingState || customerToUse.state,
      placeOfSupply: resolvedPos,
      customerType: customerToUse.customerType,
      taxpayerScheme: scheme,
    });
    const summarySnap = computeMultiRateInvoiceSummary({
      items: itemsToUse,
      extraCharges: extraChargesToUse,
      billDiscountType: validQuote?.discountType,
      billDiscountValue: validQuote?.discountValue,
      taxpayerScheme: scheme,
      defaultGstRate: gstRate,
      isIntraState: taxTreat.isIntraState,
      supplyReason: taxTreat.supplyReason,
      applyRoundOff: applyRoundOffToUse,
      manualRoundOff: validQuote?.roundOff,
      profile: businessProfile,
      placeOfSupply: resolvedPos,
    });
    const roundOffToUse = summarySnap.roundOff;
    const grandTotal = summarySnap.grandTotal;
    const invNumber = getNextInvoiceNumber(invoices, appSettings.invoice);
    const dueDays = appSettings.invoice.defaultDueDays ?? 14;

    const newInvoice: Invoice = {
      id: `inv-${Date.now()}`,
      invoiceNumber: invNumber,
      quotationId: quoteNumToUse,
      quoteNumber: quoteNumToUse,
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      dueDate: new Date(Date.now() + dueDays * 86400000).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      placeOfSupply: resolvedPos || undefined,
      reverseCharge: false,
      roundOff: roundOffToUse,
      discountType: validQuote?.discountType ?? activeDiscountType,
      discountValue: (validQuote?.discountValue ?? activeDiscountValue) || undefined,
      documentType: summarySnap.documentType,
      supplyNature: validQuote?.supplyNature ?? activeSupplyNature,
      isSezWithoutTax: Boolean(customerToUse.sezLutNumber),
      lutNumber: customerToUse.sezLutNumber || undefined,
      isDraft: false,
      issuedAt: new Date().toISOString(),
      taxSnapshot: summarySnap,
      customer: customerToUse,
      items: itemsToUse.map((i) => ({
        ...i,
        gstRate: i.gstRate !== undefined ? i.gstRate : gstRate,
        taxCategory: i.taxCategory || (scheme === 'composition' ? 'exempt' : scheme === 'unregistered' ? 'non_gst' : 'taxable'),
      })),
      extraCharges: extraChargesToUse.length > 0 ? [...extraChargesToUse] : undefined,
      notes: validQuote?.notes || appSettings.quotation.defaultNotes || undefined,
      totalAmount: grandTotal,
      advanceReceived: 0,
      balanceDue: grandTotal,
      status: 'pending',
      payments: [],
    };

    setInvoices([newInvoice, ...invoices]);
    appendAuditLog('invoice', newInvoice.id, newInvoice.invoiceNumber, 'Issued from Quotation', `Issued ${summarySnap.documentType} for ₹${grandTotal.toLocaleString('en-IN')}`);
    if (useCloud) dbSaveInvoice(user.id, newInvoice);

    // Ensure quote is recorded in quotations list and marked as invoiced
    setQuotations((prev) => {
      const exists = prev.find((q) => q.quoteNumber === quoteNumToUse);
      if (exists) {
        if (useCloud) dbUpdateQuotationStatus(user.id, exists.id, 'invoiced');
        return prev.map((q) => (q.quoteNumber === quoteNumToUse ? { ...q, status: 'invoiced' } : q));
      } else {
        const savedQuote: Quotation = {
          id: `quo-${Date.now()}`,
          quoteNumber: quoteNumToUse,
          date: activeQuoteDate || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
          validUntil: activeQuoteValidUntil || calculateValidUntilDate(activeQuoteDate || '', 30),
          customer: customerToUse,
          items: [...itemsToUse],
          extraCharges: extraChargesToUse.length > 0 ? [...extraChargesToUse] : undefined,
          autoRoundOff: applyRoundOffToUse,
          roundOff: roundOffToUse,
          discountType: activeDiscountType,
          discountValue: activeDiscountValue || undefined,
          supplyNature: activeSupplyNature,
          status: 'invoiced',
        };
        if (useCloud) dbSaveQuotation(user.id, savedQuote, gstRate);
        return [savedQuote, ...prev];
      }
    });

    setFocusedInvoiceId(newInvoice.id);
    commitAndNavigate('invoices');
    showToast(`Invoice ${invNumber} generated successfully with ${gstRate}% GST!`);
  };

  const appendAuditLog = (
    entityType: AuditEvent['entityType'],
    entityId: string,
    entityLabel: string,
    action: string,
    details: string
  ) => {
    const evt: AuditEvent = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      orgId: user.orgId,
      entityType,
      entityId,
      entityLabel,
      action,
      outcome: 'success',
      details,
    };
    setAuditLogs((prev) => [evt, ...prev].slice(0, 500));
    if (useCloud) {
      void dbSaveAuditLog(user.id, user.orgId, evt);
    }
  };

  // Direct create invoice handler from CreateInvoiceView
  const handleCreateInvoice = (newInv: Invoice) => {
    setInvoices([newInv, ...invoices]);
    appendAuditLog(
      'invoice',
      newInv.id,
      newInv.invoiceNumber,
      newInv.status === 'draft' ? 'Saved Draft' : 'Issued Document',
      `${newInv.documentType || 'tax_invoice'} • ₹${newInv.totalAmount.toLocaleString('en-IN')}`
    );
    void persistEntityToCloud('invoice', newInv.id, () => dbSaveInvoice(user.id, newInv));
    commitAndNavigate('invoices');
    showToast(
      newInv.status === 'draft'
        ? `Draft ${newInv.invoiceNumber} saved!`
        : `${newInv.documentType === 'bill_of_supply' ? 'Bill of Supply' : 'Invoice'} ${newInv.invoiceNumber} issued!`
    );
  };

  // Add payment to invoice
  const handleAddPayment = (invoiceId: string, payment: PaymentRecord) => {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id === invoiceId) {
          const newReceived = roundCurrency(inv.advanceReceived + payment.amount);
          const newBalance = Math.max(0, roundCurrency(inv.totalAmount - newReceived));
          const newStatus = newBalance <= 0 ? 'paid' : 'partially_paid';
          const updated: Invoice = {
            ...inv,
            advanceReceived: newReceived,
            balanceDue: newBalance,
            status: newStatus,
            payments: [...inv.payments, payment],
          };
          void persistEntityToCloud('invoice', updated.id, () => dbSaveInvoice(user.id, updated));
          return updated;
        }
        return inv;
      })
    );
    showToast(`Payment of ₹${payment.amount.toLocaleString('en-IN')} recorded successfully!`);
  };

  // Multi-invoice Customer Receipt Allocation (A6)
  const handleAddCustomerReceipt = (receipt: CustomerReceipt) => {
    setCustomerReceipts((prev) => [receipt, ...prev]);
    if (useCloud) dbSaveReceipt(user.id, receipt);

    if (receipt.allocations.length > 0) {
      const allocMap = new Map(receipt.allocations.map((a) => [a.invoiceId, a.amount]));
      setInvoices((prev) =>
        prev.map((inv) => {
          const allocAmt = allocMap.get(inv.id);
          if (!allocAmt || allocAmt <= 0) return inv;
          const payment: PaymentRecord = {
            id: `pay-${receipt.id}-${inv.id}`,
            date: receipt.date,
            amount: roundCurrency(allocAmt),
            mode: receipt.mode,
            refNo: receipt.refNo,
            receiptNumber: receipt.receiptNumber,
            receiptBatchId: receipt.id,
            isServiceAdvance: receipt.isServiceAdvance,
            serviceGstRate: receipt.serviceGstRate,
            notes: receipt.notes || `Receipt ${receipt.receiptNumber}`,
          };
          const newReceived = roundCurrency(inv.advanceReceived + payment.amount);
          const newBalance = Math.max(0, roundCurrency(inv.totalAmount - newReceived));
          const newStatus = newBalance <= 0 ? 'paid' : 'partially_paid';
          const updated: Invoice = {
            ...inv,
            advanceReceived: newReceived,
            balanceDue: newBalance,
            status: newStatus,
            payments: [...inv.payments, payment],
          };
          void persistEntityToCloud('invoice', updated.id, () => dbSaveInvoice(user.id, updated));
          return updated;
        })
      );
    }
    appendAuditLog(
      'receipt',
      receipt.id,
      receipt.receiptNumber,
      'Recorded Customer Receipt',
      `${receipt.customerName} • ₹${receipt.totalAmount.toLocaleString('en-IN')} (${receipt.allocations.length} invoices${receipt.unappliedAmount > 0 ? `, ₹${receipt.unappliedAmount} unapplied` : ''})`
    );
    showToast(`Receipt ${receipt.receiptNumber} (₹${receipt.totalAmount.toLocaleString('en-IN')}) recorded!`);
  };

  // Delete payment from invoice
  const handleDeletePayment = (invoiceId: string, paymentId: string) => {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id === invoiceId) {
          const updatedPayments = inv.payments.filter((p) => p.id !== paymentId);
          const newReceived = roundCurrency(updatedPayments.reduce((acc, p) => acc + p.amount, 0));
          const newBalance = Math.max(0, roundCurrency(inv.totalAmount - newReceived));
          const newStatus = newBalance <= 0 ? 'paid' : newReceived > 0 ? 'partially_paid' : 'pending';
          const updated: Invoice = {
            ...inv,
            advanceReceived: newReceived,
            balanceDue: newBalance,
            status: newStatus,
            payments: updatedPayments,
          };
          void persistEntityToCloud('invoice', updated.id, () => dbSaveInvoice(user.id, updated));
          return updated;
        }
        return inv;
      })
    );
    showToast('Payment record removed and balance adjusted.');
  };

  // Open an existing invoice in full-screen Create/Edit Invoice wizard (Step 2)
  const handleStartEditInvoice = (invoice: Invoice) => {
    setEditingInvoice(invoice);
    navigateToTab('create-invoice');
    showToast(`Editing Invoice ${invoice.invoiceNumber} (Step 2: Items & Charges)`);
  };

  // Update existing invoice
  const handleUpdateInvoice = (updated: Invoice) => {
    setInvoices((prev) => prev.map((inv) => (inv.id === updated.id ? updated : inv)));
    appendAuditLog('invoice', updated.id, updated.invoiceNumber, 'Updated Invoice', `Status: ${updated.status} • Total: ₹${updated.totalAmount.toLocaleString('en-IN')}`);
    void persistEntityToCloud('invoice', updated.id, () => dbSaveInvoice(user.id, updated));
    setEditingInvoice(null);
    commitAndNavigate('invoices');
    showToast(`Invoice ${updated.invoiceNumber} updated successfully!`);
  };

  // Cancel invoice (retains serial number in sequence & marks cancelled for GSTR-1 audit)
  const handleCancelInvoice = (invoiceId: string, reason: string) => {
    const cleanReason = reason.trim() || 'Cancelled by owner';
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        const updated: Invoice = {
          ...inv,
          status: 'cancelled',
          isDraft: false,
          cancelledAt: new Date().toISOString(),
          cancelReason: cleanReason,
          balanceDue: 0,
        };
        void persistEntityToCloud('invoice', updated.id, () => dbSaveInvoice(user.id, updated));
        appendAuditLog('invoice', inv.id, inv.invoiceNumber, 'Cancelled Invoice', cleanReason);
        return updated;
      })
    );
    showToast('Invoice marked as Cancelled (serial preserved for audit).');
  };

  // Credit / Debit Note handlers
  const handleAddNote = (note: CreditDebitNote) => {
    setCreditDebitNotes((prev) => [note, ...prev]);
    // Adjust original invoice balance due when issuing a note (credit reduces balance, debit increases)
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== note.originalInvoiceId || inv.status === 'cancelled') return inv;
        const delta = note.type === 'credit' ? -note.totalAmount : note.totalAmount;
        const nextTotal = Math.max(0, roundCurrency(inv.totalAmount + delta));
        const nextBal = Math.max(0, roundCurrency(nextTotal - inv.advanceReceived));
        const nextStatus =
          inv.status === 'draft'
            ? 'draft'
            : nextBal <= 0
            ? 'paid'
            : inv.advanceReceived > 0
            ? 'partially_paid'
            : 'pending';
        const updated: Invoice = {
          ...inv,
          balanceDue: nextBal,
          status: nextStatus,
        };
        void persistEntityToCloud('invoice', updated.id, () => dbSaveInvoice(user.id, updated));
        return updated;
      })
    );
    appendAuditLog(
      'note',
      note.id,
      note.noteNumber,
      `Issued ${note.type === 'credit' ? 'Credit Note' : 'Debit Note'}`,
      `Ref ${note.originalInvoiceNumber} • ₹${note.totalAmount.toLocaleString('en-IN')} (${note.reason})`
    );
    if (useCloud) dbSaveNote(user.id, note);
    showToast(`${note.type === 'credit' ? 'Credit' : 'Debit'} Note ${note.noteNumber} issued!`);
  };

  const handleDeleteNote = (noteId: string) => {
    const target = creditDebitNotes.find((n) => n.id === noteId);
    setCreditDebitNotes((prev) => prev.filter((n) => n.id !== noteId));
    if (target) {
      appendAuditLog('note', target.id, target.noteNumber, 'Deleted Note', `Removed ${target.type} note`);
    }
    if (useCloud) dbDeleteNote(user.id, noteId);
    showToast('Note deleted.');
  };

  // Restore database from JSON backup
  const handleRestoreBackup = (
    jsonText: string,
    mode: 'replace' | 'merge' = 'replace'
  ): { success: boolean; error?: string } => {
    const res = restoreDatabaseBackup(jsonText, user.id, { mode });
    if (!res.success) {
      showToast(res.error || 'Backup restore failed.');
      return res;
    }
    setQuotations(loadFromStorage(getScopedKey(STORAGE_KEYS.QUOTATIONS, user.id), []));
    setInvoices(loadFromStorage(getScopedKey(STORAGE_KEYS.INVOICES, user.id), []));
    setPurchases(loadFromStorage(getScopedKey(STORAGE_KEYS.PURCHASES, user.id), []));
    setVendors(loadFromStorage(getScopedKey(STORAGE_KEYS.VENDORS, user.id), []));
    setCustomerReceipts(loadFromStorage(getScopedKey(STORAGE_KEYS.RECEIPTS, user.id), []));
    setCreditDebitNotes(loadFromStorage(getScopedKey(STORAGE_KEYS.NOTES, user.id), []));
    setCustomers(loadFromStorage(getScopedKey(STORAGE_KEYS.CUSTOMERS, user.id), []));
    setLeads(loadFromStorage(getScopedKey(STORAGE_KEYS.LEADS, user.id), []));
    setChallans(loadFromStorage(getScopedKey(STORAGE_KEYS.CHALLANS, user.id), []));
    setJobs(loadFromStorage(getScopedKey(STORAGE_KEYS.JOBS, user.id), []));
    setStockItems(loadFromStorage(getScopedKey(STORAGE_KEYS.STOCK, user.id), []));
    setStockMovements(loadFromStorage(getScopedKey(STORAGE_KEYS.STOCK_MOVEMENTS, user.id), []));
    setOffcutItems(loadFromStorage(getScopedKey(STORAGE_KEYS.OFFCUTS, user.id), []));
    setServiceTickets(loadFromStorage(getScopedKey(STORAGE_KEYS.TICKETS, user.id), []));
    setExpenses(loadFromStorage(getScopedKey(STORAGE_KEYS.EXPENSES, user.id), []));
    setBankTransactions(loadFromStorage(getScopedKey(STORAGE_KEYS.BANK_TXNS, user.id), []));
    setBusinessProfile(loadFromStorage(getScopedKey(STORAGE_KEYS.PROFILE, user.id), createInitialProfileForUser(user)));
    setAppSettings(loadFromStorage(getScopedKey(STORAGE_KEYS.SETTINGS, user.id), INITIAL_APP_SETTINGS));
    setRateSheet(loadFromStorage(getScopedKey(STORAGE_KEYS.RATE_SHEET, user.id), INITIAL_RATE_SHEET));
    appendAuditLog('backup', 'restore', 'Database Restore', `Restored Backup (${mode})`, `Keys: ${res.restoredKeys.join(', ')}`);
    showToast(`Database backup restored (${mode}) successfully!`);
    return { success: true };
  };

  // Purchase / Input Tax Credit (ITC) handlers for CA Reports
  const handleAddPurchase = (entry: PurchaseEntry) => {
    setPurchases((prev) => [entry, ...prev]);
    appendAuditLog('purchase', entry.id, entry.billNumber, 'Added Purchase Bill', `${entry.vendorName} • ₹${entry.totalAmount}`);
    if (useCloud) dbSavePurchase(user.id, entry);
    showToast(`Vendor purchase bill ${entry.billNumber} saved!`);
  };

  const handleUpdatePurchase = (entry: PurchaseEntry) => {
    setPurchases((prev) => prev.map((p) => (p.id === entry.id ? entry : p)));
    if (useCloud) dbSavePurchase(user.id, entry);
    showToast(`Vendor purchase bill ${entry.billNumber} updated!`);
  };

  const handleDeletePurchase = (id: string) => {
    setPurchases((prev) => prev.filter((p) => p.id !== id));
    if (useCloud) dbDeletePurchase(user.id, id);
    showToast('Purchase bill removed.');
  };

  const handleSaveVendor = (vendor: Vendor) => {
    setVendors((prev) => {
      const exists = prev.some((v) => v.id === vendor.id);
      return exists ? prev.map((v) => (v.id === vendor.id ? vendor : v)) : [vendor, ...prev];
    });
    if (useCloud) dbSaveVendor(user.id, vendor);
    showToast(`Supplier "${vendor.companyName || vendor.name}" saved!`);
  };

  const handleDeleteVendor = (vendorId: string) => {
    setVendors((prev) => prev.filter((v) => v.id !== vendorId));
    if (useCloud) dbDeleteVendor(user.id, vendorId);
    showToast('Supplier removed from directory.');
  };

  // Delete invoice
  const handleDeleteInvoice = (invoiceId: string) => {
    const target = invoices.find((inv) => inv.id === invoiceId);
    setInvoices((prev) => prev.filter((inv) => inv.id !== invoiceId));
    if (target) {
      appendAuditLog('invoice', target.id, target.invoiceNumber, 'Deleted Invoice', `Deleted invoice ₹${target.totalAmount}`);
    }
    if (useCloud) dbDeleteInvoice(user.id, invoiceId);
    showToast('Invoice deleted from ledger.');
  };

  // Duplicate invoice
  const handleDuplicateInvoice = (source: Invoice) => {
    const newNumber = getNextInvoiceNumber(invoices, appSettings.invoice);
    const cloned: Invoice = {
      ...source,
      id: `inv-${Date.now()}`,
      invoiceNumber: newNumber,
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      status: 'pending',
      advanceReceived: 0,
      balanceDue: source.totalAmount,
      payments: [],
      notes: source.notes ? `${source.notes} (Cloned)` : 'Cloned Invoice',
    };
    setInvoices([cloned, ...invoices]);
    if (useCloud) dbSaveInvoice(user.id, cloned);
    showToast(`Duplicated as new invoice ${newNumber}!`);
  };

  // Switch to an existing quotation in the builder
  const handleEditQuoteInBuilder = (quote: Quotation) => {
    setActiveQuoteNumber(quote.quoteNumber);
    setActiveQuoteDate(quote.date || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }));
    setActiveQuoteValidUntil(quote.validUntil || calculateValidUntilDate(quote.date || '', 30));
    setCurrentCustomer(quote.customer);
    setQuotationItems([...quote.items]);
    setActiveExtraCharges(quote.extraCharges ? [...quote.extraCharges] : []);
    setActiveAutoRoundOff(Boolean(quote.autoRoundOff));
    setActiveDiscountType(quote.discountType || 'percent');
    setActiveDiscountValue(quote.discountValue || 0);
    setActiveSupplyNature(quote.supplyNature || 'composite_installation');
    setBuilderStep(2); // Since customer is already attached to this quotation, open studio directly
    navigateToTab('new-quotation');
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }
    showToast(`Loaded ${quote.quoteNumber} in Live CAD Estimator`);
  };

  // Start fresh quotation - always opens Step 1: Customer Details
  const handleStartFreshQuote = () => {
    const todayStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const nextNumber = getNextQuotationNumber(quotations, appSettings.quotation);
    setActiveQuoteNumber(nextNumber);
    setActiveQuoteDate(todayStr);
    setActiveQuoteValidUntil(calculateValidUntilDate(todayStr, appSettings.quotation.defaultValidityDays || 30));
    setCurrentCustomer({ id: '', name: '', mobile: '', address: '', city: '' }); // Reset customer for fresh quote
    setQuotationItems([]); // Empty items list by default
    setActiveExtraCharges([]);
    setActiveAutoRoundOff(true);
    setActiveDiscountType('percent');
    setActiveDiscountValue(0);
    setActiveSupplyNature('composite_installation');
    setBuilderStep(1); // Explicitly open Step 1: Ask for customer details!
    navigateToTab('new-quotation');
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }
    showToast(`Started New Quotation #${nextNumber} (Step 1: Customer Details)`);
  };

  const handleDeleteQuote = (id: string) => {
    setQuotations((prev) => prev.filter((q) => q.id !== id));
    if (useCloud) dbDeleteQuotation(user.id, id);
    showToast('Quotation deleted from registry');
  };

  const handleAddNewCustomer = (cust: Customer) => {
    setCustomers((prev) => [cust, ...prev]);
    void persistEntityToCloud('customer', cust.id, () => dbSaveCustomer(user.id, cust));
    showToast(`Customer ${cust.name} added to records!`);
  };

  const handleUpdateCustomer = (updatedCustomer: Customer) => {
    setCustomers((prev) => prev.map((c) => (c.id === updatedCustomer.id ? updatedCustomer : c)));
    if (currentCustomer.id === updatedCustomer.id) {
      setCurrentCustomer(updatedCustomer);
    }
    void persistEntityToCloud('customer', updatedCustomer.id, () => dbSaveCustomer(user.id, updatedCustomer));
    // Sync customer updates across quotations and invoices
    setQuotations((prev) =>
      prev.map((q) => (q.customer.id === updatedCustomer.id ? { ...q, customer: updatedCustomer } : q))
    );
    setInvoices((prev) =>
      prev.map((inv) => (inv.customer.id === updatedCustomer.id ? { ...inv, customer: updatedCustomer } : inv))
    );
    showToast(`Customer ${updatedCustomer.name} updated successfully!`);
  };

  const handleDeleteCustomer = (customerId: string) => {
    setCustomers((prev) => prev.filter((c) => c.id !== customerId));
    if (currentCustomer.id === customerId) {
      setCurrentCustomer({ id: '', name: '', mobile: '', address: '', city: '' });
    }
    if (useCloud) dbDeleteCustomer(user.id, customerId);
    showToast('Customer record deleted.');
  };

  const handleAddLead = (lead: CrmLead) => {
    setLeads((prev) => [lead, ...prev]);
    void persistEntityToCloud('lead', lead.id, () => dbSaveLead(user.id, lead));
    showToast(`Lead ${lead.customerName} added to pipeline!`);
  };

  const handleUpdateLead = (updatedLead: CrmLead) => {
    setLeads((prev) => prev.map((l) => (l.id === updatedLead.id ? updatedLead : l)));
    void persistEntityToCloud('lead', updatedLead.id, () => dbSaveLead(user.id, updatedLead));
  };

  const handleDeleteLead = (leadId: string) => {
    setLeads((prev) => prev.filter((l) => l.id !== leadId));
    if (useCloud) void dbDeleteLead(leadId);
    showToast('Lead removed from pipeline.');
  };

  const handleStartQuoteForLead = (lead: CrmLead) => {
    const cleanPhone = lead.phone.replace(/[^0-9]/g, '').slice(-10);
    let cust = customers.find(
      (c) =>
        (lead.linkedCustomerId && c.id === lead.linkedCustomerId) ||
        (cleanPhone.length >= 10 && c.mobile.replace(/[^0-9]/g, '').endsWith(cleanPhone))
    );
    if (!cust) {
      cust = {
        id: `cust-${Date.now()}`,
        name: lead.customerName,
        mobile: lead.phone,
        address: lead.siteArea || 'Site Address',
        city: appSettings.customer.defaultCity || '',
        state: appSettings.customer.defaultState || undefined,
      };
      setCustomers((prev) => [cust!, ...prev]);
      void persistEntityToCloud('customer', cust.id, () => dbSaveCustomer(user.id, cust!));
    }
    const nextLead: CrmLead = {
      ...lead,
      linkedCustomerId: cust.id,
      stage: lead.stage === 'New Enquiry' ? 'Site Measured' : lead.stage,
    };
    handleUpdateLead(nextLead);
    setCurrentCustomer(cust);
    navigateToTab('new-quotation');
    showToast(`Started quotation for lead ${lead.customerName}!`);
  };

  // Save active quotation to registry
  const handleSaveQuotation = async (
    status: QuotationStatus = 'draft',
    customDate?: string,
    customValidUntil?: string,
    extraCharges?: ExtraCharge[],
    autoRoundOffArg?: boolean,
    taxMeta?: {
      discountType?: DiscountType;
      discountValue?: number;
      supplyNature?: SupplyNature;
    }
  ) => {
    hasUserEditedQuotesRef.current = true;
    if (!currentCustomer || !currentCustomer.name || !currentCustomer.name.trim()) {
      showToast('Please select a customer in Step 1 before saving the quotation.');
      return;
    }
    if (!quotationItems || quotationItems.length === 0) {
      showToast('Please add at least one window or door configuration before saving.');
      return;
    }

    const quoteDateToSave = customDate || activeQuoteDate || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const validUntilToSave =
      customValidUntil ||
      activeQuoteValidUntil ||
      calculateValidUntilDate(quoteDateToSave, appSettings.quotation.defaultValidityDays || 30);
    const chargesToSave = extraCharges !== undefined ? extraCharges : activeExtraCharges;
    const applyRoundOffToSave = autoRoundOffArg !== undefined ? autoRoundOffArg : activeAutoRoundOff;
    const { roundOff: roundOffToSave } = computeQuotationTotals(
      {
        items: quotationItems,
        extraCharges: chargesToSave,
        discountType: taxMeta?.discountType ?? activeDiscountType,
        discountValue: (taxMeta?.discountValue ?? activeDiscountValue) || undefined,
        autoRoundOff: applyRoundOffToSave,
        customer: currentCustomer,
      },
      businessProfile,
      appSettings.invoice.defaultGstRate
    );

    const existingIndex = quotations.findIndex((q) => q.quoteNumber === activeQuoteNumber);
    if (existingIndex < 0) {
      const quota = canCreateQuotation(effectiveSubscriptionTier, quotations);
      if (!quota.allowed) {
        setBillingLockedFeature(
          `Unlimited Quotations (Free plan limit: ${quota.usedThisMonth}/${quota.limit} this month)`
        );
        setBillingModalOpen(true);
        showToast(`Free plan monthly limit reached (${quota.limit} quotes/mo). Upgrade to Starter (₹799/mo).`);
        return;
      }
    }
    const effectiveStatus: QuotationStatus =
      appSettings.quotation.requireApprovalForStaffQuotes && user.orgRole === 'staff'
        ? 'pending_approval'
        : status;

    let updatedQuotes: Quotation[];
    if (existingIndex >= 0) {
      // Update existing quotation
      const updated: Quotation = {
        ...quotations[existingIndex],
        date: quoteDateToSave,
        validUntil: validUntilToSave,
        customer: currentCustomer,
        items: [...quotationItems],
        extraCharges: chargesToSave,
        autoRoundOff: applyRoundOffToSave,
        roundOff: roundOffToSave,
        status: effectiveStatus,
        discountType: taxMeta?.discountType ?? activeDiscountType,
        discountValue: (taxMeta?.discountValue ?? activeDiscountValue) || undefined,
        supplyNature: taxMeta?.supplyNature ?? activeSupplyNature,
      };
      updatedQuotes = quotations.map((q, idx) => (idx === existingIndex ? updated : q));
      setQuotations(updatedQuotes);
      addOperationBreadcrumb({
        category: 'quotation.update',
        message: 'Saving updated quotation',
        data: { itemCount: updated.items.length, status: updated.status },
      });
      if (useCloud) {
        const ok = await dbSaveQuotation(user.id, updated, appSettings.invoice.defaultGstRate);
        if (!ok) {
          enqueueSyncMutation('quotation', updated.id, user.id);
          reportOperationFailure({
            errorCode: 'QUOTE_UPDATE_FAILED',
            operation: 'quotation.update',
            error: new Error('Cloud quotation update failed while saving'),
            severity: 'warning',
            metadata: { itemCount: updated.items.length, isOnline },
          });
          showToast('Saved locally & queued for cloud sync when online.');
        } else {
          showToast(`Quotation ${activeQuoteNumber} updated successfully!`);
        }
      } else {
        showToast(`Quotation ${activeQuoteNumber} updated successfully!`);
      }
    } else {
      // Create new quotation in registry
      const newQuote: Quotation = {
        id: `quo-${Date.now()}`,
        quoteNumber: activeQuoteNumber,
        date: quoteDateToSave,
        validUntil: validUntilToSave,
        customer: currentCustomer,
        items: [...quotationItems],
        extraCharges: chargesToSave,
        autoRoundOff: applyRoundOffToSave,
        roundOff: roundOffToSave,
        discountType: taxMeta?.discountType ?? activeDiscountType,
        discountValue: (taxMeta?.discountValue ?? activeDiscountValue) || undefined,
        supplyNature: taxMeta?.supplyNature ?? activeSupplyNature,
        status: effectiveStatus,
        notes: appSettings.quotation.defaultNotes || `Standard fabrication quote with ${appSettings.invoice.defaultGstRate ?? 18}% GST.`,
        deliveryTimeline: appSettings.quotation.defaultDeliveryTimeline || '10 to 14 Working Days',
        paymentTerms: appSettings.quotation.defaultPaymentTerms || '50% Advance, 40% Dispatch, 10% Handover',
        createdAt: new Date().toISOString(),
      };
      updatedQuotes = [newQuote, ...quotations];
      setQuotations(updatedQuotes);
      addOperationBreadcrumb({
        category: 'quotation.create',
        message: 'Creating new quotation',
        data: { itemCount: newQuote.items.length, status: newQuote.status },
      });
      if (useCloud) {
        const ok = await dbSaveQuotation(user.id, newQuote, appSettings.invoice.defaultGstRate);
        if (!ok) {
          enqueueSyncMutation('quotation', newQuote.id, user.id);
          reportOperationFailure({
            errorCode: 'QUOTE_SAVE_FAILED',
            operation: 'quotation.create',
            error: new Error('Cloud quotation save failed'),
            severity: 'warning',
            metadata: { itemCount: newQuote.items.length, isOnline },
          });
          showToast('Saved locally & queued for cloud sync when online.');
        } else {
          showToast(`Quotation ${activeQuoteNumber} saved to database!`);
        }
      } else {
        showToast(`Quotation ${activeQuoteNumber} saved to database!`);
      }
    }

    // Advance to the NEXT sequential quotation number for subsequent quotes
    const nextSeqNumber = getNextQuotationNumber(updatedQuotes, appSettings.quotation);
    setActiveQuoteNumber(nextSeqNumber);
    setQuotationItems([]); // Reset to empty items list for subsequent quote
    setActiveExtraCharges([]);
    setActiveAutoRoundOff(true);

    // Automatically navigate to Quotations Directory so user sees their saved quote (popping builder from back stack)
    commitAndNavigate('quotations');
  };

  const handleUpdateQuoteStatus = (quoteId: string, status: QuotationStatus) => {
    setQuotations((prev) => prev.map((q) => (q.id === quoteId ? { ...q, status } : q)));
    if (useCloud) dbUpdateQuotationStatus(user.id, quoteId, status);
    showToast(`Quotation status updated to ${status.toUpperCase()}`);
  };

  const handleDuplicateQuote = (quote: Quotation) => {
    const todayStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const nextNumber = getNextQuotationNumber(quotations, appSettings.quotation);
    const duplicated: Quotation = {
      ...quote,
      id: `quo-${Date.now()}`,
      quoteNumber: nextNumber,
      status: 'draft',
      date: todayStr,
      validUntil: calculateValidUntilDate(todayStr, appSettings.quotation.defaultValidityDays || 30),
      extraCharges: quote.extraCharges ? [...quote.extraCharges] : [],
      createdAt: new Date().toISOString(),
    };
    setQuotations([duplicated, ...quotations]);
    if (useCloud) dbSaveQuotation(user.id, duplicated, appSettings.invoice.defaultGstRate);
    showToast(`Duplicated as new quotation ${nextNumber}!`);
  };

  // Always reset viewport scroll to the top when switching routes/tabs and track screen context
  useEffect(() => {
    setMonitoringScreenContext(activeTab);
    addOperationBreadcrumb({
      category: 'navigation',
      message: `Navigated to ${activeTab}`,
      data: { screen: activeTab, workspaceMode },
    });
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }
  }, [activeTab, workspaceMode]);

  // Register top-level app overlays with the LIFO Android hardware Back dismissal stack
  useRegisterBackDismiss(mobileMenuOpen, () => setMobileMenuOpen(false));
  const mobileDrawerDragProgress = useDrawerEdgeSwipe({
    isOpen: mobileMenuOpen,
    onOpen: () => setMobileMenuOpen(true),
    onClose: () => setMobileMenuOpen(false),
  });
  useRegisterBackDismiss(Boolean(quoteToPrint), () => setQuoteToPrint(null));
  useRegisterBackDismiss(billingModalOpen, () => {
    setBillingModalOpen(false);
    setBillingLockedFeature(null);
  });

  // Intercept Capacitor Android hardware Back button / predictive back gesture
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listenerPromise = CapacitorApp.addListener('backButton', () => {
      if (dismissTopOverlayIfAny()) {
        return;
      }

      const resolved = resolveBackTab(tabHistoryRef.current, activeTabRef.current);
      if (resolved.atRootDashboard) {
        const exitEval = evaluateDashboardExit(lastBackPressRef.current, Date.now());
        lastBackPressRef.current = exitEval.nextLastBackTimestamp;
        if (exitEval.shouldExit) {
          void CapacitorApp.exitApp();
        } else {
          showToast('Press back again to exit');
        }
        return;
      }

      setEditingInvoice(null);
      tabHistoryRef.current = resolved.nextHistory;
      activeTabRef.current = resolved.nextTab;
      setTabHistory(resolved.nextHistory);
      setActiveTab(resolved.nextTab);
    });

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, []);

  // Safe Navigation Handler that detects if active quote was already saved
  const handleSelectTab = (tab: NavTab) => {
    setEditingInvoice(null);
    if (tab === 'new-quotation') {
      const alreadySaved = quotations.some((q) => q.quoteNumber === activeQuoteNumber);
      if (alreadySaved) {
        handleStartFreshQuote();
        return;
      }
      // If clicking New Quotation tab, start at Step 1: Customer Details
      setBuilderStep(1);
    }
    navigateToTab(tab);
  };

  // Global Search Navigation Handlers
  const handleOpenQuoteFromSearch = (quote: Quotation) => {
    handleEditQuoteInBuilder(quote);
    setSearchQuery('');
  };

  const handleOpenInvoiceFromSearch = (invoice: Invoice) => {
    navigateToTab('invoices');
    setSearchQuery('');
    showToast(`Navigated to Invoice ${invoice.invoiceNumber}`);
  };

  const handleOpenCustomerFromSearch = (customer: Customer) => {
    setCurrentCustomer(customer);
    navigateToTab('customers');
    setSearchQuery('');
    showToast(`Selected Customer ${customer.name}`);
  };

  const handleProfileUpdate = async (updatedProfile: BusinessProfile, toastOnSuccess?: string) => {
    hasUserEditedProfileRef.current = true;
    const sanitized: BusinessProfile = {
      ...updatedProfile,
      gstin: (updatedProfile.gstin || '').trim().toUpperCase().slice(0, 15),
      mobile: (updatedProfile.mobile || '').trim(),
      address: (updatedProfile.address || '').trim(),
    };
    setBusinessProfile(sanitized);
    if (useCloud) {
      const res = await dbSaveBusinessProfile(user.id, sanitized, user.orgId);
      if (!res.success) {
        reportOperationFailure({
          errorCode: 'SYNC_OPERATION_FAILED',
          operation: 'profile.save',
          error: new Error(res.error || 'Could not sync shop profile'),
          severity: 'warning',
        });
        showToast('Could not sync shop profile right now. Saved locally — please check your internet connection.');
        return;
      }
    }
    if (toastOnSuccess) {
      showToast(toastOnSuccess);
    }
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f8f9ff] text-[#0b1c30] antialiased">
      {/* Toast Notification (docked cleanly at bottom so header/top CTAs are never covered) */}
      {toastMessage && (
        <div className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 max-w-[calc(100vw-2rem)] bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-xl border border-slate-700 animate-in fade-in slide-in-from-bottom-2 duration-200 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Persistent Sidebar */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        shopName={businessProfile.shopName}
        shopCity={businessProfile.city}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onSignOut={onSignOut}
        isAdmin={user.role === 'super_admin'}
        workspaceMode={workspaceMode}
        subscriptionTier={effectiveSubscriptionTier}
        subscriptionHealth={subscriptionHealth}
        mobileOpen={mobileMenuOpen}
        mobileDragProgress={mobileDrawerDragProgress}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Main Workspace Frame (offset dynamic for collapsed vs expanded sidebar on md+) */}
      <div
        className={`${
          isSidebarCollapsed ? 'md:pl-16' : 'md:pl-64'
        } min-w-0 w-full transition-all duration-300 ease-in-out flex flex-col min-h-screen bg-[#f8f9ff] dark:bg-[#0b1120] text-slate-900 dark:text-slate-100`}
      >
        {/* Persistent Top Header */}
        <Header
          activeTab={activeTab}
          quoteNumber={activeQuoteNumber}
          onSearchChange={setSearchQuery}
          searchQuery={searchQuery}
          ownerName={businessProfile.ownerName}
          ownerRole={businessProfile.role}
          avatarUrl={businessProfile.avatarUrl || businessProfile.logoUrl}
          onUpdateAvatar={(url) => handleProfileUpdate({ ...businessProfile, avatarUrl: url })}
          onSelectTab={handleSelectTab}
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebar={handleToggleSidebar}
          quotations={quotations}
          gstRate={appSettings.invoice.defaultGstRate}
          invoices={invoices}
          customers={customers}
          onOpenQuote={handleOpenQuoteFromSearch}
          onOpenInvoice={handleOpenInvoiceFromSearch}
          onOpenCustomer={handleOpenCustomerFromSearch}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          userEmail={user.email}
          userRole={user.role}
          onSignOut={onSignOut}
          workspaceMode={workspaceMode}
          isOnline={isOnline}
          pendingSyncQueue={pendingSyncQueue}
          isSyncing={isSyncingQueue}
          onRetrySync={() => void flushQueueRef.current()}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        {/* View Routing */}
        <main className="min-w-0 w-full pt-[calc(4rem+var(--safe-area-inset-top,env(safe-area-inset-top,0px)))] pb-20 md:pb-6 flex-1 flex flex-col">
          {subscriptionHealth.noticeLevel !== 'none' && subscriptionHealth.noticeTitle && (
            <div
              role="alert"
              className={`mx-4 sm:mx-6 mt-4 p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${
                subscriptionHealth.noticeLevel === 'danger'
                  ? 'bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-700 text-red-900 dark:text-red-200'
                  : subscriptionHealth.noticeLevel === 'warning'
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                  : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-700 text-blue-900 dark:text-blue-200'
              }`}
            >
              <div className="min-w-0">
                <strong className="font-bold">{subscriptionHealth.noticeTitle}:</strong>{' '}
                <span>{subscriptionHealth.noticeMessage}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onRefreshProfile && (
                  <button
                    type="button"
                    onClick={() => void onRefreshProfile()}
                    className="px-2.5 py-1.5 rounded-lg border border-current/25 hover:bg-black/5 font-bold text-[11px] cursor-pointer"
                  >
                    Refresh
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setBillingLockedFeature(
                      subscriptionHealth.noticeLevel === 'danger' ? subscriptionHealth.noticeTitle : null
                    );
                    setBillingModalOpen(true);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-white font-bold text-[11px] cursor-pointer ${
                    subscriptionHealth.noticeLevel === 'danger'
                      ? 'bg-red-600 hover:bg-red-700'
                      : subscriptionHealth.noticeLevel === 'warning'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  {subscriptionHealth.noticeLevel === 'danger' ? 'Renew / View Plans' : 'View Plans'}
                </button>
              </div>
            </div>
          )}
          {profileSyncWarning && (
            <div className="mx-6 mt-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Supabase Profile Sync Warning:</strong> {profileSyncWarning}
              </span>
              {onRefreshProfile && (
                <button
                  type="button"
                  onClick={onRefreshProfile}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] cursor-pointer"
                >
                  Retry Sync
                </button>
              )}
            </div>
          )}
          {cloudDataWarning && (
            <div className="mx-6 mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-700 text-red-900 dark:text-red-200 text-xs flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Supabase Data Fetch Warning:</strong> {cloudDataWarning}
              </span>
              <button
                type="button"
                onClick={retryCloudSync}
                className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] cursor-pointer"
              >
                Retry Cloud Fetch
              </button>
            </div>
          )}
          {activeTab === 'new-quotation' && (
            <NewQuotationBuilder
              quoteNumber={activeQuoteNumber}
              quoteDate={activeQuoteDate}
              validUntil={activeQuoteValidUntil}
              customer={currentCustomer}
              allCustomers={customers}
              items={quotationItems}
              profile={businessProfile}
              rateSheet={rateSheet}
              profileBrands={appSettings.product.profileBrands}
              defaultProfileBrand={appSettings.product.defaultProfileBrand}
              defaultColorFoil={appSettings.product.defaultColorFoil}
              defaultPrintTemplate={appSettings.quotation.defaultTemplate}
              gstRate={appSettings.invoice.defaultGstRate}
              hsnCode={appSettings.invoice.hsnCode}
              orgId={user.orgId}
              orgRole={user.orgRole}
              subscriptionTier={effectiveSubscriptionTier}
              onAddProfileBrand={(brand) => {
                const currentBrands =
                  appSettings.product.profileBrands && appSettings.product.profileBrands.length > 0
                    ? appSettings.product.profileBrands
                    : DEFAULT_PROFILE_BRANDS;
                if (!currentBrands.some((b) => b.name.toLowerCase() === brand.name.toLowerCase())) {
                  handleUpdateProfileBrands([...currentBrands, brand]);
                }
              }}
              initialStep={builderStep}
              initialExtraCharges={activeExtraCharges}
              initialAutoRoundOff={activeAutoRoundOff}
              initialDiscountType={activeDiscountType}
              initialDiscountValue={activeDiscountValue}
              initialSupplyNature={activeSupplyNature}
              onUpdateCustomer={setCurrentCustomer}
              onAddNewCustomer={handleAddNewCustomer}
              onUpdateCustomerRecord={handleUpdateCustomer}
              onDeleteCustomer={handleDeleteCustomer}
              onUpdateItems={setQuotationItems}
              onUpdateExtraCharges={setActiveExtraCharges}
              onUpdateQuoteDate={setActiveQuoteDate}
              onUpdateValidUntil={setActiveQuoteValidUntil}
              onSaveQuotation={handleSaveQuotation}
              onSendWhatsApp={handleSendWhatsAppForCurrent}
              onFinalizeInvoice={(q) => handleFinalizeInvoice(q)}
            />
          )}

          {activeTab === 'create-invoice' && (
            <CreateInvoiceView
              key={editingInvoice?.id || 'new-invoice'}
              initialInvoice={editingInvoice}
              customers={customers}
              quotations={quotations}
              invoices={invoices}
              rateSheet={rateSheet}
              defaultUnit={appSettings.product.defaultUnit}
              businessProfile={businessProfile}
              invoiceSettings={appSettings.invoice}
              workspaceMode={workspaceMode}
              onCreateInvoice={handleCreateInvoice}
              onUpdateInvoice={handleUpdateInvoice}
              onNavigateToInvoices={() => {
                setEditingInvoice(null);
                commitAndNavigate('invoices');
              }}
            />
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              quotations={quotations}
              gstRate={appSettings.invoice.defaultGstRate}
              workspaceMode={workspaceMode}
              customers={customers}
              invoices={invoices}
              stockItems={stockItems}
              searchQuery={searchQuery}
              businessProfile={businessProfile}
              isProfileHydrating={isCloudProfileHydrating}
              onOpenShopSettings={() => {
                setSettingsInitialTab('shop');
                navigateToTab('settings');
              }}
              onNavigateNewQuote={handleStartFreshQuote}
              onViewQuote={handleEditQuoteInBuilder}
              onSendWhatsApp={handleSendWhatsAppForQuote}
              onNavigateTab={handleSelectTab}
              onAddNewCustomer={handleAddNewCustomer}
              onUpdateCustomer={handleUpdateCustomer}
              onDeleteCustomer={handleDeleteCustomer}
              onAddPayment={handleAddPayment}
              onUpdateQuoteStatus={handleUpdateQuoteStatus}
              onConvertToInvoice={(q) => {
                handleFinalizeInvoice(q);
              }}
            />
          )}

          {activeTab === 'quotations' && (
            <QuotationsView
              quotations={quotations}
              businessProfile={businessProfile}
              orgRole={user.orgRole}
              gstRate={appSettings.invoice.defaultGstRate}
              searchQuery={searchQuery}
              onOpenNewQuote={handleStartFreshQuote}
              onEditQuote={handleEditQuoteInBuilder}
              onPrintQuote={(q) => setQuoteToPrint(q)}
              onSendWhatsApp={handleSendWhatsAppForQuote}
              onDeleteQuote={handleDeleteQuote}
              onUpdateQuoteStatus={handleUpdateQuoteStatus}
              onUpdateQuoteTags={(quoteId, tags) => {
                const target = quotations.find((q) => q.id === quoteId);
                if (!target) return;
                const updated: Quotation = { ...target, tags };
                setQuotations((prev) => prev.map((q) => (q.id === quoteId ? updated : q)));
                if (useCloud) {
                  if (isOnline) {
                    void dbSaveQuotation(user.id, updated, appSettings.invoice.defaultGstRate).then((ok) => {
                      if (!ok) enqueueSyncMutation('quotation', updated.id, user.id);
                    });
                  } else {
                    enqueueSyncMutation('quotation', updated.id, user.id);
                  }
                }
              }}
              onDuplicateQuote={handleDuplicateQuote}
              onCreateRevision={(q) => {
                const currentRev = q.revisionNumber || 1;
                const nextRev =
                  Math.max(currentRev, ...(q.revisions || []).map((r) => r.revisionNumber)) + 1;
                const { grandTotal: snapGrand } = computeQuotationTotals(
                  q,
                  businessProfile,
                  appSettings.invoice.defaultGstRate
                );
                const prevSnapshot = {
                  revisionNumber: currentRev,
                  savedAt: new Date().toISOString(),
                  quoteNumber: q.quoteNumber,
                  grandTotal: snapGrand,
                  items: JSON.parse(JSON.stringify(q.items)),
                  notes: q.notes,
                };
                const updated: Quotation = {
                  ...q,
                  revisionNumber: nextRev,
                  revisions: [...(q.revisions || []), prevSnapshot],
                };
                setQuotations((prev) => prev.map((x) => (x.id === q.id ? updated : x)));
                if (useCloud) void dbSaveQuotation(user.id, updated, appSettings.invoice.defaultGstRate);
                appendAuditLog('quotation', q.id, q.quoteNumber, 'Saved Revision', `Created Revision R${nextRev}`);
                showToast(`Saved ${q.quoteNumber} Revision R${nextRev}!`);
              }}
              onRestoreRevision={(q, rev) => {
                const currentRev = q.revisionNumber || 1;
                const nextRev =
                  Math.max(currentRev, ...(q.revisions || []).map((r) => r.revisionNumber)) + 1;
                const { grandTotal: prevGrand } = computeQuotationTotals(
                  q,
                  businessProfile,
                  appSettings.invoice.defaultGstRate
                );
                const backupSnapshot = {
                  revisionNumber: currentRev,
                  savedAt: new Date().toISOString(),
                  quoteNumber: q.quoteNumber,
                  grandTotal: prevGrand,
                  items: JSON.parse(JSON.stringify(q.items)),
                  notes: q.notes,
                };
                const restoredItems = JSON.parse(JSON.stringify(rev.items));
                const updated: Quotation = {
                  ...q,
                  revisionNumber: nextRev,
                  items: restoredItems,
                  notes: rev.notes,
                  revisions: [...(q.revisions || []), backupSnapshot],
                };
                setQuotations((prev) => prev.map((x) => (x.id === q.id ? updated : x)));
                if (activeQuoteNumber === q.quoteNumber) {
                  setQuotationItems(restoredItems);
                }
                if (useCloud) void dbSaveQuotation(user.id, updated, appSettings.invoice.defaultGstRate);
                appendAuditLog(
                  'quotation',
                  q.id,
                  q.quoteNumber,
                  'Restored Revision',
                  `Backed up R${currentRev} & restored R${rev.revisionNumber} as R${nextRev}`
                );
                showToast(`Restored Rev ${rev.revisionNumber} items as Rev ${nextRev} (Rev ${currentRev} saved in history)!`);
              }}
              onCopyShareLink={(q) => {
                const token = q.shareToken || `${q.id}-${crypto.randomUUID().replace(/-/g, '')}`;
                if (!q.shareToken) {
                  const updated: Quotation = { ...q, shareToken: token, status: q.status === 'draft' ? 'sent' : q.status };
                  setQuotations((prev) => prev.map((x) => (x.id === q.id ? updated : x)));
                  if (useCloud) void dbSaveQuotation(user.id, updated, appSettings.invoice.defaultGstRate);
                }
                const link = `${window.location.origin}/?quoteToken=${encodeURIComponent(token)}`;
                navigator.clipboard?.writeText(link);
                appendAuditLog('quotation', q.id, q.quoteNumber, 'Generated Portal Link', 'Copied 1-click customer approval link');
                showToast(
                  useCloud
                    ? 'Copied customer quote approval portal link!'
                    : 'Local preview link copied (works in this browser; sign in online to share with customers).'
                );
              }}
              onOpenSharePortal={async (q) => {
                const token = q.shareToken || `${q.id}-${crypto.randomUUID().replace(/-/g, '')}`;
                if (!q.shareToken) {
                  const updated: Quotation = { ...q, shareToken: token, status: q.status === 'draft' ? 'sent' : q.status };
                  const nextList = quotations.map((x) => (x.id === q.id ? updated : x));
                  setQuotations(nextList);
                  saveToStorage(getScopedKey(STORAGE_KEYS.QUOTATIONS, user.id), nextList);
                  if (useCloud) {
                    await dbSaveQuotation(user.id, updated, appSettings.invoice.defaultGstRate);
                  }
                }
                if (onOpenQuotePortal) {
                  onOpenQuotePortal(token);
                } else {
                  window.location.href = `${window.location.origin}/?quoteToken=${encodeURIComponent(token)}`;
                }
              }}
              onConvertToInvoice={(q) => {
                handleFinalizeInvoice(q);
              }}
            />
          )}

          {activeTab === 'customers' && (
            <CustomersView
              customers={customers}
              leads={leads}
              shopName={businessProfile.shopName}
              searchQuery={searchQuery}
              quotations={quotations}
              gstRate={appSettings.invoice.defaultGstRate}
              invoices={invoices}
              onAddNewCustomer={handleAddNewCustomer}
              onUpdateCustomer={handleUpdateCustomer}
              onDeleteCustomer={handleDeleteCustomer}
              onAddLead={handleAddLead}
              onUpdateLead={handleUpdateLead}
              onDeleteLead={handleDeleteLead}
              onStartQuoteForLead={handleStartQuoteForLead}
              onOpenQuote={handleOpenQuoteFromSearch}
              onOpenInvoice={handleOpenInvoiceFromSearch}
              onSelectCustomerForQuote={(c) => {
                setCurrentCustomer(c);
                navigateToTab('new-quotation');
                showToast(`Assigned ${c.name} to active quotation builder`);
              }}
            />
          )}

          {activeTab === 'products-rates' && (
            <ProductsRatesView
              orgId={user.orgId}
              orgRole={user.orgRole}
              rateSheet={rateSheet}
              industryType={appSettings.industryType}
              onUpdateRateSheet={(newRates) => {
                setRateSheet(newRates);
                if (useCloud) dbSaveRateSheet(user.id, newRates);
                showToast('Master Fabrication Rates updated!');
              }}
              profileBrands={appSettings.product.profileBrands}
              onUpdateProfileBrands={handleUpdateProfileBrands}
            />
          )}

          {(activeTab === 'invoices' || activeTab === 'payments') && (
            <InvoicesView
              orgId={user.orgId}
              invoices={invoices}
              notes={creditDebitNotes}
              businessProfile={businessProfile}
              searchQuery={searchQuery}
              initialSelectedInvoiceId={focusedInvoiceId}
              onClearInitialSelectedInvoice={() => setFocusedInvoiceId(null)}
              onAddPayment={handleAddPayment}
              onAddCustomerReceipt={handleAddCustomerReceipt}
              receipts={customerReceipts}
              customers={customers}
              onDeletePayment={handleDeletePayment}
              onUpdateInvoice={handleUpdateInvoice}
              onCancelInvoice={handleCancelInvoice}
              onDeleteInvoice={handleDeleteInvoice}
              onDuplicateInvoice={handleDuplicateInvoice}
              onEditInvoice={handleStartEditInvoice}
              onAddNote={handleAddNote}
              onDeleteNote={handleDeleteNote}
              onOpenCreateInvoice={() => {
                setEditingInvoice(null);
                navigateToTab('create-invoice');
              }}
              gstRate={appSettings.invoice.defaultGstRate}
              hsnCode={appSettings.invoice.hsnCode}
              declaration={appSettings.invoice.declaration}
              invoiceSettings={appSettings.invoice}
              workspaceMode={workspaceMode}
              paymentsMode={activeTab === 'payments'}
            />
          )}

          {activeTab === 'workshop' && (
            <WorkshopView
              orgRole={user.orgRole}
              subscriptionTier={effectiveSubscriptionTier}
              onOpenUpgradeModal={(feat) => {
                setBillingLockedFeature(feat);
                setBillingModalOpen(true);
              }}
              profile={businessProfile}
              customers={customers}
              quotations={quotations}
              challans={challans}
              jobs={jobs}
              stockItems={stockItems}
              stockMovements={stockMovements}
              offcutItems={offcutItems}
              serviceTickets={serviceTickets}
              onSaveChallan={(dc) => {
                setChallans((prev) => {
                  const exists = prev.some((x) => x.id === dc.id);
                  return exists ? prev.map((x) => (x.id === dc.id ? dc : x)) : [dc, ...prev];
                });
                if (useCloud) void dbSaveChallan(user.id, dc);
                appendAuditLog('challan', dc.id, dc.challanNumber, 'Saved Delivery Challan', `${dc.reason} (${dc.status})`);
                showToast(`Delivery Challan ${dc.challanNumber} saved!`);
              }}
              onDeleteChallan={(id) => {
                setChallans((prev) => prev.filter((x) => x.id !== id));
                if (useCloud) void dbDeleteChallan(id);
                showToast('Delivery Challan deleted.');
              }}
              onConvertChallansToInvoice={(selected) => {
                if (selected.length === 0) return;
                const customerKey = (c: DeliveryChallan) =>
                  (c.customer.id && c.customer.id !== 'walkin'
                    ? c.customer.id
                    : (c.customer.gstin || c.customer.mobile || c.customer.name || '').trim().toLowerCase());
                const distinctCustomers = new Set(selected.map(customerKey));
                if (distinctCustomers.size > 1) {
                  showToast('Select Delivery Challans belonging to the same customer before consolidating.');
                  return;
                }
                const first = selected[0];
                const mergedItems = selected.flatMap((c) => c.items);
                const gstRate = appSettings.invoice.defaultGstRate ?? 18;
                const scheme = businessProfile.taxpayerScheme || 'regular';
                const pos = resolvePlaceOfSupply(first.customer.shippingState || first.customer.state, first.customer.gstin) || '';
                const treat = explainSupplyTaxTreatment({
                  sellerGstin: businessProfile.gstin,
                  sellerState: businessProfile.state,
                  customerGstin: first.customer.gstin,
                  customerState: first.customer.shippingState || first.customer.state,
                  placeOfSupply: pos,
                  customerType: first.customer.customerType,
                  taxpayerScheme: scheme,
                });
                const snap = computeMultiRateInvoiceSummary({
                  items: mergedItems,
                  taxpayerScheme: scheme,
                  defaultGstRate: gstRate,
                  isIntraState: treat.isIntraState,
                  applyRoundOff: true,
                  profile: businessProfile,
                  placeOfSupply: pos,
                });
                const invNo = getNextInvoiceNumber(invoices, appSettings.invoice);
                const newInv: Invoice = {
                  id: `inv-${Date.now()}`,
                  invoiceNumber: invNo,
                  quotationId: selected.map((c) => c.challanNumber).join(', '),
                  quoteNumber: selected.map((c) => c.challanNumber).join(', '),
                  date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                  dueDate: new Date(Date.now() + (appSettings.invoice.defaultDueDays ?? 14) * 86400000).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                  placeOfSupply: pos || undefined,
                  vehicleNumber: first.vehicleNumber,
                  documentType: snap.documentType,
                  taxSnapshot: snap,
                  roundOff: snap.roundOff,
                  customer: first.customer,
                  items: mergedItems,
                  totalAmount: snap.grandTotal,
                  advanceReceived: 0,
                  balanceDue: snap.grandTotal,
                  status: 'pending',
                  payments: [],
                  notes: `Consolidated from Challans: ${selected.map((c) => c.challanNumber).join(', ')}`,
                };
                setInvoices((prev) => [newInv, ...prev]);
                setChallans((prev) =>
                  prev.map((c) =>
                    selected.some((s) => s.id === c.id)
                      ? { ...c, status: 'invoiced', linkedInvoiceId: newInv.id, linkedInvoiceNumber: invNo }
                      : c
                  )
                );
                if (useCloud) {
                  void dbSaveInvoice(user.id, newInv);
                  selected.forEach((c) =>
                    void dbSaveChallan(user.id, { ...c, status: 'invoiced', linkedInvoiceId: newInv.id, linkedInvoiceNumber: invNo })
                  );
                }
                appendAuditLog('invoice', newInv.id, invNo, 'Converted Challans', `Billed ${selected.length} Rule 55 challans`);
                setFocusedInvoiceId(newInv.id);
                commitAndNavigate('invoices');
                showToast(`Converted ${selected.length} Challan(s) into Invoice ${invNo}!`);
              }}
              onSaveJob={(job) => {
                setJobs((prev) => {
                  const exists = prev.some((x) => x.id === job.id);
                  return exists ? prev.map((x) => (x.id === job.id ? job : x)) : [job, ...prev];
                });
                if (useCloud) void dbSaveJob(user.id, job);
                appendAuditLog('job', job.id, job.jobNumber, 'Updated Fabrication Job', `Stage: ${job.stage}`);
                showToast(`Job Card ${job.jobNumber} (${job.stage}) saved!`);
              }}
              onDeleteJob={(id) => {
                setJobs((prev) => prev.filter((x) => x.id !== id));
                if (useCloud) void dbDeleteJob(id);
                showToast('Job card removed.');
              }}
              onSaveStockItem={(item) => {
                setStockItems((prev) => {
                  const exists = prev.some((x) => x.id === item.id);
                  return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
                });
                if (useCloud) void dbSaveStockItem(user.id, item);
                showToast(`Stock item ${item.sku} saved!`);
              }}
              onRecordStockMovement={(mv) => {
                setStockMovements((prev) => [mv, ...prev]);
                const delta =
                  mv.movementType === 'inward_purchase' || mv.movementType === 'offcut_return'
                    ? mv.quantity
                    : -mv.quantity;
                setStockItems((prev) =>
                  prev.map((it) => {
                    if (it.id !== mv.stockItemId) return it;
                    const updated = { ...it, currentQty: Math.max(0, roundCurrency(it.currentQty + delta)) };
                    if (useCloud) void dbSaveStockItem(user.id, updated);
                    return updated;
                  })
                );
                if (useCloud) void dbSaveStockMovement(user.id, mv);
                showToast('Stock ledger updated!');
              }}
              onSaveOffcut={(oc) => {
                setOffcutItems((prev) => {
                  const exists = prev.some((x) => x.id === oc.id);
                  return exists ? prev.map((x) => (x.id === oc.id ? oc : x)) : [oc, ...prev];
                });
                if (useCloud) {
                  if (isOnline) {
                    void dbSaveOffcut(user.id, oc).then((ok) => {
                      if (!ok) enqueueSyncMutation('offcut', oc.id, user.id);
                    });
                  } else {
                    enqueueSyncMutation('offcut', oc.id, user.id);
                  }
                }
                appendAuditLog('offcut', oc.id, `${oc.profileBrand} ${oc.lengthMm}mm`, 'Saved Off-Cut', `Qty: ${oc.quantity} (${oc.finish})`);
                showToast(`Off-cut ${oc.lengthMm}mm saved (${oc.quantity} pcs)!`);
              }}
              onDeleteOffcut={(id) => {
                setOffcutItems((prev) => prev.filter((x) => x.id !== id));
                clearSyncMutation('offcut', id, user.id);
                if (useCloud) void dbDeleteOffcut(id);
                showToast('Off-cut removed.');
              }}
              onSaveServiceTicket={(tk) => {
                setServiceTickets((prev) => {
                  const exists = prev.some((x) => x.id === tk.id);
                  return exists ? prev.map((x) => (x.id === tk.id ? tk : x)) : [tk, ...prev];
                });
                if (useCloud) void dbSaveServiceTicket(user.id, tk);
                showToast(`Service ticket ${tk.ticketNumber} saved!`);
              }}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              subscriptionTier={effectiveSubscriptionTier}
              onOpenUpgradeModal={(feat) => {
                setBillingLockedFeature(feat);
                setBillingModalOpen(true);
              }}
              invoices={invoices}
              purchases={purchases}
              vendors={vendors}
              customers={customers}
              receipts={customerReceipts}
              notes={creditDebitNotes}
              auditLogs={auditLogs}
              expenses={expenses}
              bankTransactions={bankTransactions}
              businessProfile={businessProfile}
              gstRate={appSettings.invoice.defaultGstRate}
              hsnCode={appSettings.invoice.hsnCode}
              onAddPurchase={handleAddPurchase}
              onUpdatePurchase={handleUpdatePurchase}
              onDeletePurchase={handleDeletePurchase}
              onSaveVendor={handleSaveVendor}
              onDeleteVendor={handleDeleteVendor}
              onAddExpense={(exp) => {
                setExpenses((prev) => [exp, ...prev]);
                if (useCloud) void dbSaveExpense(user.id, exp);
                appendAuditLog('expense', exp.id, exp.category, 'Recorded Expense', `${exp.description} • ₹${exp.amount}`);
                showToast('Expense recorded in Day Book!');
              }}
              onDeleteExpense={(id) => {
                setExpenses((prev) => prev.filter((e) => e.id !== id));
                if (useCloud) void dbDeleteExpense(id);
                showToast('Expense removed.');
              }}
              onImportBankTransactions={(txns) => {
                setBankTransactions((prev) => [...txns, ...prev]);
                if (useCloud) txns.forEach((t) => void dbSaveBankTxn(user.id, t));
                showToast(`Imported ${txns.length} bank statement rows!`);
              }}
              onUpdateBankTransaction={(txn) => {
                setBankTransactions((prev) => prev.map((b) => (b.id === txn.id ? txn : b)));
                if (useCloud) void dbSaveBankTxn(user.id, txn);
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              orgId={user.orgId}
              userId={user.id}
              orgRole={user.orgRole}
              profile={businessProfile}
              appSettings={appSettings}
              workspaceMode={workspaceMode}
              onChangeWorkspaceMode={handleSelectWorkspaceMode}
              subscriptionTier={effectiveSubscriptionTier}
              subscriptionHealth={subscriptionHealth}
              quotesUsedThisMonth={canCreateQuotation(effectiveSubscriptionTier, quotations).usedThisMonth}
              aiUsedThisMonth={getLocalAiUsageThisMonth(user.orgId)}
              onRefreshPlan={onRefreshProfile}
              onOpenBillingModal={() => {
                setBillingLockedFeature(null);
                setBillingModalOpen(true);
              }}
              quotations={quotations}
              invoices={invoices}
              customers={customers}
              auditLogs={auditLogs}
              initialTab={settingsInitialTab}
              theme={theme}
              onSelectTheme={(t) => {
                setTheme(t);
                applyTheme(t);
              }}
              onUpdateProfile={(p) => {
                handleProfileUpdate(p, 'Shop Profile and Settings updated!');
              }}
              onUpdateAppSettings={(nextSettings) => {
                handleUpdateAppSettings(nextSettings);
                setBusinessProfile((prev) => {
                  const nextEnabled =
                    nextSettings.invoice.eInvoiceConfig !== undefined
                      ? nextSettings.invoice.eInvoiceConfig.mode !== 'disabled'
                      : nextSettings.invoice.eInvoiceEnabled ?? prev.eInvoiceEnabled;
                  const nextScheme = nextSettings.invoice.taxpayerScheme ?? prev.taxpayerScheme;
                  const nextCfg = nextSettings.invoice.eInvoiceConfig ?? prev.eInvoiceConfig;
                  const nextEditPolicy = nextSettings.invoice.invoiceEditPolicy ?? prev.invoiceEditPolicy;
                  const nextLockDate = nextSettings.invoice.periodLockDate ?? prev.periodLockDate;
                  if (
                    nextScheme === prev.taxpayerScheme &&
                    nextEnabled === prev.eInvoiceEnabled &&
                    nextEditPolicy === prev.invoiceEditPolicy &&
                    nextLockDate === prev.periodLockDate &&
                    JSON.stringify(nextCfg) === JSON.stringify(prev.eInvoiceConfig)
                  ) {
                    return prev;
                  }
                  const synced: BusinessProfile = {
                    ...prev,
                    taxpayerScheme: nextScheme,
                    eInvoiceEnabled: nextEnabled,
                    eInvoiceConfig: nextCfg,
                    invoiceEditPolicy: nextEditPolicy,
                    periodLockDate: nextLockDate,
                  };
                  if (useCloud) {
                    void dbSaveBusinessProfile(user.id, synced, user.orgId);
                  }
                  return synced;
                });
              }}
              onRestoreBackup={handleRestoreBackup}
            />
          )}

          {activeTab === 'admin' && user.role === 'super_admin' && (
            <AdminPanelView
              currentUser={user}
              onNotify={showToast}
              onSelfPlanUpdated={onRefreshProfile}
            />
          )}
        </main>
        <MobileBottomNav
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          workspaceMode={workspaceMode}
        />
      </div>

      {/* Directory Print Modal */}
      {quoteToPrint && (
        <PrintQuoteModal
          isOpen={Boolean(quoteToPrint)}
          onClose={() => setQuoteToPrint(null)}
          orgId={user.orgId}
          quoteId={quoteToPrint.id}
          quoteNumber={quoteToPrint.quoteNumber}
          date={quoteToPrint.date}
          validUntil={quoteToPrint.validUntil}
          customer={quoteToPrint.customer}
          items={quoteToPrint.items}
          extraCharges={quoteToPrint.extraCharges}
          discountType={quoteToPrint.discountType}
          discountValue={quoteToPrint.discountValue}
          supplyNature={quoteToPrint.supplyNature}
          profile={businessProfile}
          defaultTemplate={appSettings.quotation.defaultTemplate}
          gstRate={appSettings.invoice.defaultGstRate}
          hsnCode={appSettings.invoice.hsnCode}
          initialAutoRoundOff={Boolean(quoteToPrint.autoRoundOff)}
          approvedAt={quoteToPrint.approvedAt}
          approvedByName={quoteToPrint.approvedByName}
          customerSignatureUrl={quoteToPrint.customerSignatureUrl}
          sitePhotos={quoteToPrint.sitePhotos}
          subscriptionTier={effectiveSubscriptionTier}
        />
      )}

      {/* First-Launch Workspace Mode Chooser */}
      <WorkspaceModeModal
        isOpen={showModeChooser}
        currentMode={appSettings.workspaceMode}
        onSelectMode={handleSelectWorkspaceMode}
      />

      {/* Subscription Plan & Razorpay Billing Modal */}
      <BillingUpgradeModal
        isOpen={billingModalOpen}
        onClose={() => {
          setBillingModalOpen(false);
          setBillingLockedFeature(null);
        }}
        currentTier={effectiveSubscriptionTier}
        subscriptionHealth={subscriptionHealth}
        quotesUsedThisMonth={canCreateQuotation(effectiveSubscriptionTier, quotations).usedThisMonth}
        aiUsedThisMonth={getLocalAiUsageThisMonth(user.orgId)}
        isLocalOrDemo={Boolean(user.isLocalMode)}
        lockedFeatureLabel={billingLockedFeature}
        onSelectPlanPreview={(tier) => {
          const nextSettings: AppSettings = { ...appSettings, subscriptionTier: tier };
          handleUpdateAppSettings(nextSettings);
        }}
      />
    </div>
  );
};

function AuthGate({ onOpenQuotePortal }: { onOpenQuotePortal: (token: string) => void }) {
  const { user, loading, isPasswordRecovery, signOut, profileSyncWarning, refreshUserProfile } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b1120] text-slate-200 flex flex-col items-center justify-center gap-3">
        <div className="w-9 h-9 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
        <p className="text-xs font-mono text-slate-400">Loading workspace...</p>
      </div>
    );
  }

  if (!user || isPasswordRecovery) {
    return <AuthScreen />;
  }

  if (user.status === 'pending' || user.status === 'suspended') {
    return (
      <AccountStatusScreen
        user={user}
        onRefreshStatus={refreshUserProfile}
        onSignOut={signOut}
      />
    );
  }

  return (
    <AuthenticatedWorkspace
      key={user.id}
      user={user}
      onSignOut={signOut}
      profileSyncWarning={profileSyncWarning}
      onRefreshProfile={refreshUserProfile}
      onOpenQuotePortal={onOpenQuotePortal}
    />
  );
}

export default function App() {
  const [portalToken, setPortalToken] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('quoteToken');
    } catch {
      return null;
    }
  });

  if (portalToken) {
    return (
      <PublicQuoteView
        token={portalToken}
        onExitPortal={() => {
          window.history.replaceState({}, '', window.location.pathname);
          setPortalToken(null);
        }}
      />
    );
  }

  return (
    <AuthProvider>
      <LanguageProvider>
        <AuthGate
          onOpenQuotePortal={(token) => {
            try {
              const url = `${window.location.pathname}?quoteToken=${encodeURIComponent(token)}`;
              window.history.replaceState({}, '', url);
            } catch {}
            setPortalToken(token);
          }}
        />
      </LanguageProvider>
    </AuthProvider>
  );
}
