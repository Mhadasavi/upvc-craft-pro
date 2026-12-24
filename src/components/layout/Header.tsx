import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Search,
  Bell,
  Sun,
  Moon,
  ChevronRight,
  Info,
  X,
  ExternalLink,
  SlidersHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  FileText,
  CreditCard,
  User,
  ArrowUpRight,
  Check,
  CheckCheck,
  Wrench,
  Sparkles,
  ArrowRight,
  Camera,
  Languages,
  LogOut,
  ShieldCheck,
  Menu,
  Wifi,
  WifiOff,
  RefreshCw,
  Image as ImageIcon,
  Trash2,
  Settings,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { useRegisterBackDismiss } from '../../utils/backNavigation';
import { NavTab } from './Sidebar';
import { Customer, Invoice, Quotation, WorkspaceMode } from '../../types';
import { computeGstTotals, formatINR } from '../../utils/calculations';
import { ThemeMode } from '../../utils/theme';
import { useLanguage } from '../../context/LanguageContext';
import { getScopedKey } from '../../utils/storage';
import { pickGalleryPhotoDataUrl, takePhotoDataUrl } from '../../utils/nativeMedia';
import { describeSyncStatus, PendingSyncMutation } from '../../utils/syncQueue';

interface HeaderProps {
  activeTab: NavTab;
  quoteNumber: string;
  onSearchChange: (query: string) => void;
  searchQuery: string;
  ownerName: string;
  ownerRole: string;
  avatarUrl?: string;
  onUpdateAvatar?: (url: string) => void;
  logoUrl?: string;
  onUpdateLogo?: (url: string) => void;
  onSelectTab?: (tab: NavTab) => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  quotations?: Quotation[];
  invoices?: Invoice[];
  customers?: Customer[];
  onOpenQuote?: (quote: Quotation) => void;
  onOpenInvoice?: (invoice: Invoice) => void;
  onOpenCustomer?: (customer: Customer) => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  userEmail?: string;
  userRole?: 'super_admin' | 'user';
  onSignOut?: () => void;
  gstRate?: number;
  workspaceMode?: WorkspaceMode;
  isOnline?: boolean;
  pendingSyncQueue?: PendingSyncMutation[];
  isSyncing?: boolean;
  onRetrySync?: () => void;
  onOpenMobileMenu?: () => void;
}

interface NotificationItem {
  id: string;
  category: 'quote' | 'order' | 'payment' | 'system';
  title: string;
  description: string;
  time: string;
  isActionable?: boolean;
  quote?: Quotation;
  invoice?: Invoice;
  targetTab?: NavTab;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  quoteNumber,
  onSearchChange,
  searchQuery,
  ownerName,
  ownerRole,
  avatarUrl,
  onUpdateAvatar,
  logoUrl,
  onUpdateLogo,
  onSelectTab,
  isSidebarCollapsed = false,
  onToggleSidebar,
  quotations = [],
  invoices = [],
  customers = [],
  onOpenQuote,
  onOpenInvoice,
  onOpenCustomer,
  theme = 'light',
  onToggleTheme,
  userEmail,
  userRole,
  onSignOut,
  gstRate = 18,
  workspaceMode = 'pro',
  isOnline = true,
  pendingSyncQueue = [],
  isSyncing = false,
  onRetrySync,
  onOpenMobileMenu,
}) => {
  const [showRateInfoModal, setShowRateInfoModal] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [isPhotoSheetOpen, setIsPhotoSheetOpen] = useState(false);
  const [notificationFilter, setNotificationFilter] = useState<'all' | 'unread' | 'orders' | 'payments'>('all');
  const { language, toggleLanguage, t } = useLanguage();
  const syncBadge = describeSyncStatus(isOnline, pendingSyncQueue, isSyncing, language);
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(getScopedKey('upvc_read_notifications'));
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const notificationContainerRef = useRef<HTMLDivElement>(null);
  const avatarFileInputRef = useRef<HTMLInputElement>(null);
  const avatarCameraInputRef = useRef<HTMLInputElement>(null);
  const photoSheetHistoryPushedRef = useRef(false);

  const tabTitles: Record<NavTab, string> = {
    dashboard: t('nav.dashboard'),
    'new-quotation': workspaceMode === 'quick' ? t('nav.quickQuote') : t('nav.newQuotation'),
    'create-invoice': t('nav.createInvoice'),
    quotations: t('nav.quotations'),
    customers: t('nav.customers'),
    'products-rates': t('nav.productsRates'),
    invoices: workspaceMode === 'quick' ? t('nav.invoicesSimple') : t('nav.invoices'),
    payments: t('nav.payments'),
    workshop: t('nav.workshop'),
    reports: t('nav.reports'),
    settings: t('nav.settings'),
    admin: t('nav.admin'),
  };

  // Close search and notification popovers on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchFocused(false);
      }
      if (notificationContainerRef.current && !notificationContainerRef.current.contains(e.target as Node)) {
        setIsNotificationOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const closePhotoSheet = () => {
    setIsPhotoSheetOpen(false);
    if (typeof window !== 'undefined' && photoSheetHistoryPushedRef.current) {
      photoSheetHistoryPushedRef.current = false;
      if (window.history.state?.upvcPhotoSheet) {
        window.history.back();
      }
    }
  };

  // Register Header overlays on LIFO Android hardware Back dismissal stack
  useRegisterBackDismiss(isPhotoSheetOpen, closePhotoSheet);
  useRegisterBackDismiss(isNotificationOpen, () => setIsNotificationOpen(false));
  useRegisterBackDismiss(isMobileSearchOpen, () => setIsMobileSearchOpen(false));

  // Support browser Back (popstate) and Escape key while photo sheet is open
  useEffect(() => {
    if (!isPhotoSheetOpen || typeof window === 'undefined') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closePhotoSheet();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    if (Capacitor.isNativePlatform()) {
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
      };
    }

    try {
      window.history.pushState({ ...(window.history.state || {}), upvcPhotoSheet: true }, '');
      photoSheetHistoryPushedRef.current = true;
    } catch {
      photoSheetHistoryPushedRef.current = false;
    }

    const handlePopState = () => {
      photoSheetHistoryPushedRef.current = false;
      setIsPhotoSheetOpen(false);
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPhotoSheetOpen]);

  // Notifications calculation based on live store data
  const notifications = useMemo<NotificationItem[]>(() => {
    const list: NotificationItem[] = [];

    // 1. Quotations pending customer confirmation (draft or sent)
    quotations
      .filter((q) => q.status === 'draft' || q.status === 'sent')
      .slice(0, 4)
      .forEach((q) => {
        const sub = q.items.reduce((s, i) => s + i.itemTotal, 0);
        const { grandTotal: grand } = computeGstTotals(sub, gstRate, Boolean(q.autoRoundOff));
        list.push({
          id: `quote-${q.id}`,
          category: 'quote',
          title: `Pending Quote: ${q.quoteNumber}`,
          description: `${q.customer.companyName || q.customer.name} (${q.customer.city}) • ${formatINR(grand)} awaiting customer response`,
          time: q.date,
          isActionable: true,
          quote: q,
          targetTab: 'quotations',
        });
      });

    // 2. Orders confirmed & ready for workshop fabrication
    quotations
      .filter((q) => q.status === 'confirmed')
      .slice(0, 4)
      .forEach((q) => {
        const units = q.items.reduce((s, i) => s + i.quantity, 0);
        list.push({
          id: `order-${q.id}`,
          category: 'order',
          title: `Fabrication Ready: ${q.quoteNumber}`,
          description: `${q.customer.companyName || q.customer.name} • ${units} UPVC units ready for 45° profile cutting & welding`,
          time: q.date,
          isActionable: true,
          quote: q,
          targetTab: 'dashboard',
        });
      });

    // 3. Invoices with balance payment due
    invoices
      .filter((inv) => inv.status !== 'paid' && inv.balanceDue > 0)
      .slice(0, 4)
      .forEach((inv) => {
        list.push({
          id: `inv-${inv.id}`,
          category: 'payment',
          title: `Payment Due: ${formatINR(inv.balanceDue)}`,
          description: `Invoice ${inv.invoiceNumber} for ${inv.customer.companyName || inv.customer.name} (Total ${formatINR(inv.totalAmount)})`,
          time: inv.date,
          isActionable: true,
          invoice: inv,
          targetTab: 'invoices',
        });
      });

    // 4. System readiness alert
    list.push({
      id: 'system-ready',
      category: 'system',
      title: 'Workshop Offline Engine Ready',
      description: 'Master rate sheet (17 typologies) & local auto-save database synced.',
      time: 'Today',
      isActionable: false,
    });

    return list;
  }, [quotations, invoices]);

  const unreadCount = useMemo(() => {
    return notifications.filter((n) => !readNotificationIds.includes(n.id)).length;
  }, [notifications, readNotificationIds]);

  const filteredNotifications = useMemo(() => {
    if (notificationFilter === 'unread') {
      return notifications.filter((n) => !readNotificationIds.includes(n.id));
    }
    if (notificationFilter === 'orders') {
      return notifications.filter((n) => n.category === 'order' || n.category === 'quote');
    }
    if (notificationFilter === 'payments') {
      return notifications.filter((n) => n.category === 'payment');
    }
    return notifications;
  }, [notifications, notificationFilter, readNotificationIds]);

  const markAsRead = (id: string) => {
    setReadNotificationIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      try {
        localStorage.setItem(getScopedKey('upvc_read_notifications'), JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const markAllAsRead = () => {
    const allIds = notifications.map((n) => n.id);
    setReadNotificationIds(allIds);
    try {
      localStorage.setItem(getScopedKey('upvc_read_notifications'), JSON.stringify(allIds));
    } catch {}
  };

  const handleNotificationClick = (item: NotificationItem) => {
    markAsRead(item.id);
    setIsNotificationOpen(false);
    if (item.quote) {
      if (onOpenQuote) {
        onOpenQuote(item.quote);
      } else if (onSelectTab) {
        onSelectTab(workspaceMode === 'quick' ? 'new-quotation' : 'quotations');
      }
    } else if (item.invoice) {
      if (onOpenInvoice) {
        onOpenInvoice(item.invoice);
      } else if (onSelectTab) {
        onSelectTab('invoices');
      }
    } else if (item.targetTab && onSelectTab) {
      onSelectTab(item.targetTab);
    }
  };

  const activeAvatar = avatarUrl || logoUrl;
  const updateAvatar = onUpdateAvatar || onUpdateLogo;

  const handleAvatarFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        alert('Image must be under 5MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = (uploadEvent) => {
        const dataUrl = uploadEvent.target?.result as string;
        if (dataUrl && updateAvatar) {
          updateAvatar(dataUrl);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleTakePhotoOption = async () => {
    closePhotoSheet();
    if (Capacitor.isNativePlatform()) {
      const nativeDataUrl = await takePhotoDataUrl();
      if (nativeDataUrl && updateAvatar) {
        updateAvatar(nativeDataUrl);
      }
      return;
    }
    avatarCameraInputRef.current?.click();
  };

  const handlePickGalleryOption = async () => {
    closePhotoSheet();
    if (Capacitor.isNativePlatform()) {
      const nativeDataUrl = await pickGalleryPhotoDataUrl();
      if (nativeDataUrl && updateAvatar) {
        updateAvatar(nativeDataUrl);
      }
      return;
    }
    avatarFileInputRef.current?.click();
  };

  const handleRemoveAvatarOption = () => {
    closePhotoSheet();
    if (onUpdateAvatar) {
      onUpdateAvatar('');
    } else if (onUpdateLogo) {
      onUpdateLogo('');
    }
  };

  // Filter matching entities for the global quick search dropdown
  const query = searchQuery.toLowerCase().trim();
  const showDropdown = isSearchFocused && query.length > 0;

  const matchedQuotes = query
    ? quotations.filter(
        (q) =>
          q.quoteNumber.toLowerCase().includes(query) ||
          q.customer.name.toLowerCase().includes(query) ||
          (q.customer.companyName && q.customer.companyName.toLowerCase().includes(query)) ||
          (q.customer.city && q.customer.city.toLowerCase().includes(query))
      ).slice(0, 4)
    : [];

  const matchedInvoices = query
    ? invoices.filter(
        (inv) =>
          inv.invoiceNumber.toLowerCase().includes(query) ||
          (inv.quoteNumber && inv.quoteNumber.toLowerCase().includes(query)) ||
          inv.customer.name.toLowerCase().includes(query) ||
          (inv.customer.companyName && inv.customer.companyName.toLowerCase().includes(query)) ||
          (inv.customer.gstin && inv.customer.gstin.toLowerCase().includes(query))
      ).slice(0, 4)
    : [];

  const matchedCustomers = query
    ? customers.filter(
        (c) =>
          c.name.toLowerCase().includes(query) ||
          (c.companyName && c.companyName.toLowerCase().includes(query)) ||
          c.mobile.includes(query) ||
          c.city.toLowerCase().includes(query) ||
          (c.gstin && c.gstin.toLowerCase().includes(query))
      ).slice(0, 4)
    : [];

  const totalResultsCount = matchedQuotes.length + matchedInvoices.length + matchedCustomers.length;

  return (
    <>
      <header
        className={`fixed top-0 right-0 left-0 ${
          isSidebarCollapsed ? 'md:left-16' : 'md:left-64'
        } min-h-[calc(4rem+var(--safe-area-inset-top,env(safe-area-inset-top,0px)))] pt-[var(--safe-area-inset-top,env(safe-area-inset-top,0px))] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md z-40 flex items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-5 border-b border-slate-200 dark:border-slate-800 shadow-2xs transition-all duration-300 ease-in-out`}
      >
        {/* Left: Mobile Drawer Button / Sidebar Toggle & Breadcrumb */}
        <div className="flex items-center gap-1.5 sm:gap-3 flex-1 min-w-0">
          {onOpenMobileMenu && (
            <button
              onClick={onOpenMobileMenu}
              className="md:hidden p-2 -ml-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              title="Open menu"
              aria-label="Open menu"
              type="button"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}
          {onToggleSidebar && (
            <button
              onClick={onToggleSidebar}
              className="hidden md:inline-flex p-1.5 -ml-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              title={isSidebarCollapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
              type="button"
            >
              {isSidebarCollapsed ? (
                <PanelLeftOpen className="w-5 h-5 text-blue-600" />
              ) : (
                <PanelLeftClose className="w-5 h-5 text-slate-600" />
              )}
            </button>
          )}

          <div className="flex items-center gap-1.5 text-sm sm:text-xs text-slate-500 font-medium min-w-0 flex-1">
            <span
              onClick={() => onSelectTab && onSelectTab('dashboard')}
              className="hover:text-blue-700 transition-colors cursor-pointer hidden xl:inline shrink-0"
            >
              Shop
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 hidden xl:inline shrink-0" />
            <span className="text-slate-900 dark:text-white font-bold text-[13px] sm:text-xs truncate">
              {tabTitles[activeTab]}
            </span>
            {activeTab === 'new-quotation' && (
              <span className="hidden lg:inline-block font-mono text-blue-700 font-bold bg-blue-50 px-2 py-0.5 rounded border border-blue-200/50 text-[11px] shrink-0">
                {quoteNumber}
              </span>
            )}
          </div>
        </div>

        {/* Right: Sync Badge, Global Search, Language, Theme, Notifications & User */}
        <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
          {/* Offline / Cloud Sync Status Badge */}
          <button
            type="button"
            onClick={() => {
              if (!syncBadge.isOffline && syncBadge.pendingCount > 0 && onRetrySync) {
                onRetrySync();
              }
            }}
            title={
              syncBadge.isOffline
                ? syncBadge.label
                : syncBadge.pendingCount > 0
                ? 'Click to retry cloud sync now'
                : 'All changes synced'
            }
            className={`inline-flex items-center gap-1 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold border transition-all whitespace-nowrap ${
              syncBadge.isOffline
                ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                : syncBadge.pendingCount > 0
                ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700 cursor-pointer'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
            }`}
          >
            {syncBadge.isSyncing ? (
              <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
            ) : syncBadge.isOffline ? (
              <WifiOff className="w-3 h-3 shrink-0" />
            ) : (
              <Wifi className="w-3 h-3 shrink-0" />
            )}
            <span>{syncBadge.label}</span>
          </button>

          {/* Mobile Search Toggle (< sm) */}
          <button
            type="button"
            onClick={() => {
              setIsMobileSearchOpen((v) => !v);
              setIsSearchFocused(true);
            }}
            className="sm:hidden w-9 h-9 flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Search quotes, invoices, or customers"
            title="Search"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Interactive Global Search Input (Inline on sm+, Drop-down drawer on < sm) */}
          <div
            ref={searchContainerRef}
            className={`${
              isMobileSearchOpen
                ? 'flex fixed left-3 right-3 top-[calc(4rem+var(--safe-area-inset-top,env(safe-area-inset-top,0px)))] mt-1.5 z-50 bg-white dark:bg-slate-900 p-2 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 sm:static sm:p-0 sm:bg-transparent sm:shadow-none sm:border-0 sm:mt-0'
                : 'hidden sm:flex relative'
            } items-center`}
          >
            <Search className="w-4 h-4 absolute left-3 text-slate-400 pointer-events-none" />
            <input
              className="w-full sm:w-44 md:w-48 xl:w-64 pl-9 pr-8 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-600/30 border border-transparent focus:border-blue-600 transition-all"
              placeholder={t('header.searchPlaceholder')}
              aria-label="Global search for quotes, invoices, and customers"
              type="text"
              value={searchQuery}
              onFocus={() => setIsSearchFocused(true)}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setIsSearchFocused(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setIsSearchFocused(false);
                  setIsMobileSearchOpen(false);
                }
              }}
            />

            {/* Clear Button */}
            {(searchQuery || isMobileSearchOpen) && (
              <button
                onClick={() => {
                  onSearchChange('');
                  setIsSearchFocused(false);
                  setIsMobileSearchOpen(false);
                }}
                className="absolute right-3 sm:right-2 p-1 text-slate-400 hover:text-slate-700 rounded-full transition-colors"
                title="Clear search"
                type="button"
              >
                <X className="w-3 h-3" />
              </button>
            )}

            {/* Floating Global Search Results Dropdown */}
            {showDropdown && (
              <div className="absolute top-full left-0 right-0 sm:w-96 sm:right-0 sm:left-auto mt-2 bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden z-50 text-xs animate-in fade-in slide-in-from-top-1 duration-150">
                <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-slate-500 font-medium">
                  <span className="font-semibold text-slate-800">
                    Search Results ({totalResultsCount})
                  </span>
                  <span className="text-[10.5px] text-slate-400 font-mono">Press Esc to close</span>
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 p-1">
                  {totalResultsCount === 0 ? (
                    <div className="py-6 text-center text-slate-500">
                      <p className="font-semibold">No records found</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        No quotes, invoices, or clients matched &quot;{searchQuery}&quot;
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Quotations Matches */}
                      {matchedQuotes.length > 0 && (
                        <div className="py-1">
                          <span className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 block font-mono">
                            Quotations ({matchedQuotes.length})
                          </span>
                          {matchedQuotes.map((q) => {
                            const subtotal = q.items.reduce((acc, i) => acc + i.itemTotal, 0);
                            const { grandTotal: grand } = computeGstTotals(subtotal, gstRate, Boolean(q.autoRoundOff));
                            return (
                              <button
                                key={q.id}
                                onClick={() => {
                                  setIsSearchFocused(false);
                                  if (onOpenQuote) {
                                    onOpenQuote(q);
                                  } else if (onSelectTab) {
                                    onSelectTab('quotations');
                                  }
                                }}
                                className="w-full px-3 py-2 text-left hover:bg-blue-50/80 rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer group"
                                type="button"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                  <div className="truncate">
                                    <span className="font-mono font-bold text-blue-700">
                                      {q.quoteNumber}
                                    </span>
                                    <span className="text-slate-600 ml-1.5 font-medium truncate">
                                      {q.customer.companyName || q.customer.name}
                                    </span>
                                  </div>
                                </div>
                                <span className="font-mono font-bold text-slate-800 shrink-0">
                                  {formatINR(grand)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Invoices Matches */}
                      {matchedInvoices.length > 0 && (
                        <div className="py-1">
                          <span className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 block font-mono">
                            Tax Invoices ({matchedInvoices.length})
                          </span>
                          {matchedInvoices.map((inv) => (
                            <button
                              key={inv.id}
                              onClick={() => {
                                setIsSearchFocused(false);
                                if (onOpenInvoice) {
                                  onOpenInvoice(inv);
                                } else if (onSelectTab) {
                                  onSelectTab('invoices');
                                }
                              }}
                              className="w-full px-3 py-2 text-left hover:bg-emerald-50/80 rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer group"
                              type="button"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <CreditCard className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <div className="truncate">
                                  <span className="font-mono font-bold text-emerald-800">
                                    {inv.invoiceNumber}
                                  </span>
                                  <span className="text-slate-600 ml-1.5 font-medium truncate">
                                    {inv.customer.companyName || inv.customer.name}
                                  </span>
                                </div>
                              </div>
                              <span className="font-mono font-bold text-slate-800 shrink-0">
                                {formatINR(inv.totalAmount)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Customers Matches */}
                      {matchedCustomers.length > 0 && (
                        <div className="py-1">
                          <span className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 block font-mono">
                            Customers &amp; Builders ({matchedCustomers.length})
                          </span>
                          {matchedCustomers.map((c) => (
                            <button
                              key={c.id}
                              onClick={() => {
                                setIsSearchFocused(false);
                                if (onOpenCustomer) {
                                  onOpenCustomer(c);
                                } else if (onSelectTab) {
                                  onSelectTab('customers');
                                }
                              }}
                              className="w-full px-3 py-2 text-left hover:bg-purple-50/80 rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer group"
                              type="button"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <User className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                <div className="truncate">
                                  <span className="font-bold text-slate-800">
                                    {c.companyName || c.name}
                                  </span>
                                  {c.companyName && (
                                    <span className="text-slate-500 ml-1">({c.name})</span>
                                  )}
                                </div>
                              </div>
                              <span className="font-mono text-slate-500 text-[11px] shrink-0">
                                {c.city}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Interactive Rate Sheet Pill (full text on 2xl+) */}
          <button
            onClick={() => setShowRateInfoModal(true)}
            className="hidden 2xl:flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-100 hover:bg-emerald-50 text-xs border border-slate-200 hover:border-emerald-300 transition-all cursor-pointer shadow-2xs group"
            type="button"
            title="Click to view details about the Active Standard Fab Rate Sheet"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse"></span>
            <span className="font-mono text-slate-600 text-[11px] group-hover:text-emerald-900">
              Standard Fab Rate Sheet:
            </span>
            <span className="text-[11px] font-bold text-emerald-800 uppercase font-mono group-hover:text-emerald-700">
              Active (INR ₹)
            </span>
            <Info className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-700 ml-0.5" />
          </button>

          {/* Hindi / English Language Switch Toggle Button (md+ header; also in Mobile Drawer & Profile Sheet) */}
          <button
            onClick={toggleLanguage}
            className="hidden md:flex h-8 px-2 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/90 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-all items-center gap-1.5 cursor-pointer shadow-2xs group select-none"
            type="button"
            title={language === 'hi' ? 'Switch to English' : 'हिंदी भाषा में बदलें (Switch to Hindi)'}
            aria-label="Toggle language between English and Hindi"
          >
            <Languages className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 group-hover:scale-110 transition-transform" />
            <span className="hidden 2xl:inline font-semibold">{language === 'hi' ? 'हिंदी' : 'English'}</span>
            <span className="text-[10px] bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-mono font-bold px-1.5 py-0.2 rounded border border-slate-200 dark:border-slate-600">
              {language === 'hi' ? 'हि' : 'EN'}
            </span>
          </button>

          {/* Light Mode / Dark Mode Toggle Button (md+ header; also in Mobile Drawer & Profile Sheet) */}
          {onToggleTheme && (
            <button
              onClick={onToggleTheme}
              className="hidden md:flex p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-amber-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-all cursor-pointer shadow-2xs group items-center justify-center"
              type="button"
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle light or dark mode"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400 transition-transform duration-300 group-hover:rotate-45" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600 transition-transform duration-300 group-hover:-rotate-12" />
              )}
            </button>
          )}

          {/* Notification Bell with Dropdown */}
          <div ref={notificationContainerRef} className="relative">
            <button
              onClick={() => setIsNotificationOpen(!isNotificationOpen)}
              className="relative w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors cursor-pointer"
              type="button"
              title="Notifications & Shop Alerts"
              aria-label="View notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-red-600 text-white font-mono font-bold text-[9px] flex items-center justify-center leading-none ring-2 ring-white dark:ring-slate-900 shadow-xs">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {/* Notification Popover Dropdown */}
            {isNotificationOpen && (
              <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden z-50 text-xs animate-in fade-in slide-in-from-top-1 duration-150 flex flex-col">
                {/* Header */}
                <div className="p-3 bg-slate-50/90 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400">
                      <Bell className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <span className="font-bold text-slate-900 dark:text-slate-100 block text-xs">
                        Notifications &amp; Activity
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {unreadCount > 0 ? `${unreadCount} unread alert${unreadCount > 1 ? 's' : ''}` : 'All caught up'}
                      </span>
                    </div>
                  </div>

                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllAsRead}
                      className="px-2 py-1 rounded text-[10.5px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/20 transition-colors flex items-center gap-1 cursor-pointer"
                      title="Mark all notifications as read"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Mark read</span>
                    </button>
                  )}
                </div>

                {/* Filter Tabs */}
                <div className="px-3 pt-2 pb-1.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-1.5 bg-white dark:bg-slate-900 overflow-x-auto">
                  {(['all', 'unread', 'orders', 'payments'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setNotificationFilter(tab)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize whitespace-nowrap transition-colors cursor-pointer ${
                        notificationFilter === tab
                          ? 'bg-blue-600 text-white shadow-2xs font-bold'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {tab === 'all' && `All (${notifications.length})`}
                      {tab === 'unread' && `Unread (${unreadCount})`}
                      {tab === 'orders' && 'Orders'}
                      {tab === 'payments' && 'Payments'}
                    </button>
                  ))}
                </div>

                {/* Notification Items List */}
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 p-1">
                  {filteredNotifications.length === 0 ? (
                    <div className="py-8 text-center text-slate-500 dark:text-slate-400">
                      <Check className="w-6 h-6 text-emerald-500 mx-auto mb-1.5 opacity-80" />
                      <p className="font-semibold text-xs">No notifications here</p>
                      <p className="text-[10.5px] text-slate-400 mt-0.5">
                        {notificationFilter === 'unread' ? 'All shop alerts have been reviewed!' : 'No matching activity'}
                      </p>
                    </div>
                  ) : (
                    filteredNotifications.map((item) => {
                      const isUnread = !readNotificationIds.includes(item.id);
                      return (
                        <div
                          key={item.id}
                          onClick={() => handleNotificationClick(item)}
                          className={`p-2.5 rounded-xl transition-all cursor-pointer flex items-start gap-2.5 relative group ${
                            isUnread
                              ? 'bg-blue-50/50 dark:bg-blue-950/20 hover:bg-blue-50 dark:hover:bg-blue-950/40'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          {/* Category Icon */}
                          <div
                            className={`p-2 rounded-lg shrink-0 mt-0.5 ${
                              item.category === 'order'
                                ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                                : item.category === 'payment'
                                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : item.category === 'system'
                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400'
                            }`}
                          >
                            {item.category === 'order' && <Wrench className="w-3.5 h-3.5" />}
                            {item.category === 'payment' && <CreditCard className="w-3.5 h-3.5" />}
                            {item.category === 'system' && <Sparkles className="w-3.5 h-3.5" />}
                            {item.category === 'quote' && <FileText className="w-3.5 h-3.5" />}
                          </div>

                          {/* Content */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <span
                                className={`text-xs truncate block ${
                                  isUnread
                                    ? 'font-bold text-slate-900 dark:text-white'
                                    : 'font-semibold text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {item.title}
                              </span>
                              <span className="font-mono text-[10px] text-slate-400 shrink-0">
                                {item.time}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                              {item.description}
                            </p>
                          </div>

                          {/* Unread indicator dot */}
                          {isUnread && (
                            <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0 mt-1.5" />
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Dropdown Footer */}
                <div className="p-2.5 bg-slate-50 dark:bg-slate-950/70 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setIsNotificationOpen(false);
                      if (onSelectTab) onSelectTab('quotations');
                    }}
                    className="font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>All Quotes</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsNotificationOpen(false);
                      if (onSelectTab) onSelectTab('invoices');
                    }}
                    className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>All Invoices</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* User Profile & Shop Avatar */}
          <div className="flex items-center gap-2 pl-1.5 sm:pl-2.5 border-l border-slate-200 dark:border-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => setIsPhotoSheetOpen(true)}
              aria-label="Open profile photo options"
              aria-expanded={isPhotoSheetOpen}
              className="relative w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs shadow-2xs overflow-hidden cursor-pointer group shrink-0 border border-slate-200 dark:border-slate-700 hover:ring-2 hover:ring-blue-500 transition-all"
              title="Click to update profile photo or view profile options"
            >
              {activeAvatar ? (
                <img
                  src={activeAvatar}
                  alt={ownerName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>
                  {ownerName
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .toUpperCase() || 'SB'}
                </span>
              )}
              {/* Camera icon on hover */}
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity rounded-full">
                <Camera className="w-3.5 h-3.5 text-white" />
              </div>
            </button>
            <input
              ref={avatarFileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleAvatarFileSelect}
            />
            <input
              ref={avatarCameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={handleAvatarFileSelect}
            />
            <div
              className="hidden xl:flex flex-col cursor-pointer min-w-0 max-w-[140px]"
              onClick={() => onSelectTab && onSelectTab('settings')}
              title={userEmail ? `${userEmail} • Click to view shop settings` : 'Click to view shop settings'}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 leading-tight truncate hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                  {ownerName}
                </span>
                {userRole === 'super_admin' && (
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-mono text-[9px] font-bold border border-amber-300/60 dark:border-amber-500/30 shrink-0"
                    title="Main Admin Account"
                  >
                    <ShieldCheck className="w-2.5 h-2.5" />
                    ADMIN
                  </span>
                )}
              </div>
              <span className="text-[10.5px] text-slate-500 dark:text-slate-400 font-medium leading-tight truncate">
                {userEmail || ownerRole}
              </span>
            </div>

            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign Out & Switch Account"
                title="Sign Out & Switch Account"
                className="hidden md:inline-flex p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Dismissible Profile & Photo Action Sheet (replaces un-cancellable Android Camera Prompt) */}
      {isPhotoSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Profile Photo Options"
          onClick={closePhotoSheet}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
          >
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-sm overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700">
                  {activeAvatar ? (
                    <img src={activeAvatar} alt={ownerName} className="w-full h-full object-cover" />
                  ) : (
                    <span>
                      {ownerName
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .toUpperCase() || 'SB'}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{ownerName}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{userEmail || ownerRole}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closePhotoSheet}
                aria-label="Close photo menu"
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 space-y-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => void handleTakePhotoOption()}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-slate-800 dark:text-slate-100 font-semibold text-sm transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>Take Photo</span>
              </button>

              <button
                type="button"
                onClick={() => void handlePickGalleryOption()}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-slate-800 dark:text-slate-100 font-semibold text-sm transition-colors cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Choose from Gallery</span>
              </button>

              {onUpdateAvatar && avatarUrl && avatarUrl !== logoUrl && (
                <button
                  type="button"
                  onClick={handleRemoveAvatarOption}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl bg-red-50/70 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/35 text-red-700 dark:text-red-300 font-semibold text-sm transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Remove Profile Photo</span>
                </button>
              )}

              {onSelectTab && (
                <button
                  type="button"
                  onClick={() => {
                    closePhotoSheet();
                    onSelectTab('settings');
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-sm transition-colors cursor-pointer"
                >
                  <Settings className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>Shop &amp; Profile Settings</span>
                </button>
              )}

              {/* Quick Preferences on Mobile (< md) where top bar is compacted */}
              <div className="md:hidden grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={toggleLanguage}
                  className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 font-semibold text-xs border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <Languages className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>{language === 'hi' ? 'English' : 'हिंदी (HI)'}</span>
                </button>
                {onToggleTheme && (
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 font-semibold text-xs border border-slate-200 dark:border-slate-700 cursor-pointer"
                  >
                    {theme === 'dark' ? (
                      <>
                        <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>Light Mode</span>
                      </>
                    ) : (
                      <>
                        <Moon className="w-4 h-4 text-slate-600 shrink-0" />
                        <span>Dark Mode</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {onSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    closePhotoSheet();
                    onSignOut();
                  }}
                  className="md:hidden w-full flex items-center gap-3 px-4 py-3 rounded-xl bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100 text-red-700 dark:text-red-300 font-semibold text-sm transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Sign Out &amp; Switch Account</span>
                </button>
              )}

              <button
                type="button"
                onClick={closePhotoSheet}
                className="w-full py-3 mt-1 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Educational Explanation Popover Modal for Rate Sheet */}
      {showRateInfoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col">
            <div className="p-4 sm:p-5 bg-gradient-to-r from-blue-900 to-indigo-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500 text-white flex items-center justify-center font-bold">
                  ₹
                </div>
                <div>
                  <h3 className="font-bold text-sm tracking-tight text-white">Standard Fab Rate Sheet</h3>
                  <p className="text-[11px] text-blue-200 font-mono">Master Price Engine • Active Status (INR ₹)</p>
                </div>
              </div>
              <button
                onClick={() => setShowRateInfoModal(false)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors"
                type="button"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4 text-xs text-slate-600 leading-relaxed overflow-y-auto max-h-[75vh]">
              <div>
                <h4 className="font-bold text-slate-900 text-sm mb-1">What is this rate sheet?</h4>
                <p>
                  The <strong>Standard Fab Rate Sheet</strong> is your active pricing book. It defines the base fabrication cost per square foot for every UPVC window, door, and ventilator typology (e.g., 2-Track Sliding Window at ₹380/sq.ft, Casement Door at ₹480/sq.ft).
                </p>
              </div>

              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-emerald-900">
                  <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                  <span>Why does it show &quot;Active (INR ₹)&quot;?</span>
                </div>
                <p className="text-emerald-800 text-[11.5px]">
                  It confirms that all live price calculations in the <strong>New Quotation Builder</strong>, <strong>Invoice Generator</strong>, and <strong>Workshop Schedules</strong> are automatically calculated using Indian Rupees (₹) from this verified catalog.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 mb-1">What factors does it calculate?</h4>
                <ul className="list-disc pl-5 space-y-1 text-slate-700">
                  <li><strong>Base Profile &amp; Sash Extrusions</strong>: Multi-chamber Kommerling / Deceuninck profiles.</li>
                  <li><strong>Glazing Options</strong>: 5mm Toughened Clear, 24mm DGU Soundproof, Frosted.</li>
                  <li><strong>Hardware &amp; Rollers</strong>: Heavy-duty brass tandem rollers, multi-point transmission gear locks.</li>
                  <li><strong>18% GST Compliance</strong>: Automatic CGST (9%) + SGST (9%) or IGST (18%) tax schedules.</li>
                </ul>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
              <button
                onClick={() => setShowRateInfoModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100 transition-colors text-xs"
                type="button"
              >
                Close
              </button>

              {onSelectTab && (
                <button
                  onClick={() => {
                    setShowRateInfoModal(false);
                    onSelectTab('products-rates');
                  }}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white font-bold hover:bg-blue-700 transition-colors text-xs flex items-center gap-1.5 shadow-xs"
                  type="button"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Customize Rate Sheet</span>
                  <ExternalLink className="w-3 h-3 ml-0.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
