import React, { useEffect } from 'react';
import {
  LayoutDashboard,
  Files,
  Users,
  Tags,
  CreditCard,
  Settings,
  Receipt,
  Command,
  ChevronLeft,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  FileSpreadsheet,
  Wrench,
  Wallet,
  X,
  Sun,
  Moon,
  Languages,
  LogOut,
} from 'lucide-react';
import { ThemeMode } from '../../utils/theme';
import { SubscriptionTier, WorkspaceMode } from '../../types';
import { canAccessFeature, SubscriptionHealth } from '../../utils/subscription';
import { useLanguage } from '../../context/LanguageContext';

export type NavTab =
  | 'dashboard'
  | 'new-quotation'
  | 'create-invoice'
  | 'quotations'
  | 'invoices'
  | 'payments'
  | 'workshop'
  | 'customers'
  | 'products-rates'
  | 'reports'
  | 'settings'
  | 'admin';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  shopName: string;
  shopCity: string;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  onSignOut?: () => void;
  isAdmin?: boolean;
  workspaceMode?: WorkspaceMode;
  subscriptionTier?: SubscriptionTier;
  subscriptionHealth?: SubscriptionHealth;
  mobileOpen?: boolean;
  mobileDragProgress?: number | null;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  shopName,
  shopCity,
  isCollapsed = false,
  onToggleCollapse,
  theme = 'light',
  onToggleTheme,
  onSignOut,
  isAdmin = false,
  workspaceMode = 'pro',
  subscriptionTier = 'business',
  subscriptionHealth,
  mobileOpen = false,
  mobileDragProgress = null,
  onCloseMobile,
}) => {
  const { language, toggleLanguage, t } = useLanguage();

  // Lock background page scroll while mobile drawer is open or actively being dragged
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isActive = mobileOpen || (mobileDragProgress !== null && mobileDragProgress > 0);
    if (!isActive) return;

    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;

    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, [mobileOpen, mobileDragProgress]);

  const navItems =
    workspaceMode === 'quick'
      ? [
          { id: 'dashboard' as NavTab, label: t('nav.dashboard'), icon: LayoutDashboard },
          { id: 'customers' as NavTab, label: t('nav.customers'), icon: Users },
          { id: 'invoices' as NavTab, label: t('nav.invoicesSimple'), icon: Receipt },
          { id: 'payments' as NavTab, label: t('nav.payments'), icon: Wallet },
          { id: 'settings' as NavTab, label: t('nav.settings'), icon: Settings },
        ]
      : [
          { id: 'dashboard' as NavTab, label: t('nav.dashboard'), icon: LayoutDashboard },
          { id: 'quotations' as NavTab, label: t('nav.quotations'), icon: Files },
          { id: 'invoices' as NavTab, label: t('nav.invoices'), icon: CreditCard },
          { id: 'workshop' as NavTab, label: t('nav.workshop'), icon: Wrench },
          { id: 'customers' as NavTab, label: t('nav.customers'), icon: Users },
          { id: 'products-rates' as NavTab, label: t('nav.productsRates'), icon: Tags },
          { id: 'reports' as NavTab, label: t('nav.reports'), icon: FileSpreadsheet },
          { id: 'settings' as NavTab, label: t('nav.settings'), icon: Settings },
          ...(isAdmin
            ? [{ id: 'admin' as NavTab, label: t('nav.admin'), icon: ShieldCheck }]
            : []),
        ];

  return (
    <>
      <aside
        className={`hidden md:flex fixed left-0 top-0 h-full bg-[#213145] text-white z-50 flex-col justify-between shadow-xl select-none transition-all duration-300 ease-in-out ${
          isCollapsed ? 'w-16' : 'w-64'
        }`}
      >
      <div className="flex flex-col flex-1 min-h-0">
        {/* Brand Lockup */}
        <div
          className={`h-16 flex items-center border-b border-white/10 ${
            isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold shadow-xs shrink-0 cursor-pointer"
              onClick={onToggleCollapse}
              title={isCollapsed ? 'Click to expand sidebar' : 'uPVC Craft Pro'}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 5a1 1 0 011-1h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 12h16M12 4v16" />
              </svg>
            </div>
            {!isCollapsed && (
              <div className="flex flex-col min-w-0">
                <span className="font-bold text-sm text-white tracking-tight leading-tight truncate">
                  uPVC Craft Pro
                </span>
                <span className="font-mono text-[10.5px] text-emerald-400 font-medium truncate">
                  {workspaceMode === 'quick' ? 'Quick Shop Mode' : 'Billing & Estimation'}
                </span>
              </div>
            )}
          </div>

          {!isCollapsed && onToggleCollapse && (
            <button
              onClick={onToggleCollapse}
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Collapse sidebar (Ctrl+B)"
              type="button"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Section Label */}
        <div className={`pt-3 pb-1 ${isCollapsed ? 'px-2 text-center' : 'px-4'}`}>
          {!isCollapsed ? (
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              Shop Operations
            </span>
          ) : (
            <div className="w-6 h-px bg-white/10 mx-auto" />
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-2 space-y-1 overflow-y-auto overflow-x-hidden">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                title={isCollapsed ? item.label : undefined}
                className={`w-full flex items-center rounded-lg text-xs font-semibold transition-all text-left group relative ${
                  isCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'
                } ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-sm font-bold'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
                type="button"
              >
                <Icon
                  className={`w-4 h-4 shrink-0 transition-transform ${
                    isActive ? 'text-white' : 'text-slate-400 group-hover:text-white'
                  }`}
                />

                {!isCollapsed && <span className="truncate">{item.label}</span>}

                {/* Badge for feature tiers & Admin */}
                {item.id === 'workshop' && !canAccessFeature(subscriptionTier, 'workshop_optimizer') && !isCollapsed && (
                  <span className="ml-auto font-mono text-[9px] bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded font-bold shrink-0">
                    PRO
                  </span>
                )}
                {item.id === 'reports' && !canAccessFeature(subscriptionTier, 'ca_reports') && !isCollapsed && (
                  <span className="ml-auto font-mono text-[9px] bg-purple-500/20 text-purple-300 px-1.5 py-0.2 rounded font-bold shrink-0">
                    BIZ
                  </span>
                )}
                {item.id === 'admin' && (
                  <>
                    {!isCollapsed ? (
                      <span className="ml-auto font-mono text-[9px] bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded font-bold shrink-0">
                        SA
                      </span>
                    ) : (
                      <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-amber-400" />
                    )}
                  </>
                )}

                {/* Floating tooltip when collapsed */}
                {isCollapsed && (
                  <div className="absolute left-full ml-2 px-2.5 py-1 bg-slate-900 text-white text-[11px] font-semibold rounded-md shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity z-50 whitespace-nowrap">
                    {item.label}
                  </div>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Profile Badge & Collapse Switcher */}
      <div className={`bg-black/20 border-t border-white/10 ${isCollapsed ? 'p-2' : 'p-3'}`}>
        {!isCollapsed ? (
          <>
            <div className="p-2.5 rounded-lg bg-white/5 mb-2 border border-white/5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white truncate">{shopName}</span>
                <span className="font-mono text-[10px] text-emerald-300 bg-emerald-900/60 px-1.5 py-0.2 rounded font-semibold shrink-0">
                  {shopCity}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                <span>
                  {workspaceMode === 'quick' ? 'Quick Shop' : 'Workshop Pro'} •{' '}
                  {subscriptionTier.charAt(0).toUpperCase() + subscriptionTier.slice(1)}
                </span>
                {subscriptionHealth?.noticeLevel === 'danger' && (
                  <span className="px-1.5 py-0.2 rounded bg-red-500/25 text-red-300 font-mono text-[9px] font-bold">
                    {subscriptionHealth.isExpired ? 'EXPIRED' : subscriptionHealth.isCancelled ? 'CANCELLED' : 'DUE'}
                  </span>
                )}
                {subscriptionHealth?.noticeLevel === 'warning' && subscriptionHealth.daysRemaining !== null && (
                  <span className="px-1.5 py-0.2 rounded bg-amber-500/25 text-amber-300 font-mono text-[9px] font-bold">
                    {subscriptionHealth.daysRemaining === 0 ? 'EXP TODAY' : `${subscriptionHealth.daysRemaining}d LEFT`}
                  </span>
                )}
              </p>
            </div>

            <div className="flex items-center justify-between text-slate-400 text-[11px] px-1">
              <span className="flex items-center gap-1">
                <Command className="w-3 h-3" /> Shortcuts
              </span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-slate-200">
                Ctrl + B
              </kbd>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <button
              onClick={onToggleCollapse}
              className="w-10 h-10 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              title="Expand sidebar (Ctrl+B)"
              type="button"
            >
              <PanelLeftOpen className="w-4 h-4 text-emerald-400" />
            </button>
          </div>
        )}
      </div>
      </aside>

      {/* Mobile Slide-Over Navigation Drawer (< md viewports, interactive finger tracking) */}
      {(() => {
        const isDragging = mobileDragProgress !== null;
        const effectiveProgress = isDragging
          ? Math.max(0, Math.min(1, mobileDragProgress))
          : mobileOpen
          ? 1
          : 0;
        const isInteractive = mobileOpen || isDragging;
        const translatePercent = (effectiveProgress - 1) * 100;

        return (
          <div
            aria-hidden={!isInteractive}
            className={`md:hidden fixed inset-0 z-50 flex ${
              isInteractive ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <div
              className={`fixed inset-0 bg-slate-950 backdrop-blur-2xs ${
                isInteractive ? 'touch-none' : 'pointer-events-none'
              }`}
              style={{
                opacity: effectiveProgress * 0.6,
                transition: isDragging ? 'none' : 'opacity 300ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              onClick={mobileOpen ? onCloseMobile : undefined}
              aria-hidden="true"
            />
            <aside
              className="relative w-72 max-w-[82vw] h-full bg-[#213145] text-white shadow-2xl flex flex-col justify-between z-10 will-change-transform overscroll-contain pt-[var(--safe-area-inset-top,env(safe-area-inset-top,0px))] pb-[var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px))]"
              style={{
                transform: `translate3d(${translatePercent}%, 0, 0)`,
                transition: isDragging ? 'none' : 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <div className="flex flex-col flex-1 min-h-0">
                <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold shrink-0">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 5a1 1 0 011-1h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 12h16M12 4v16" />
                      </svg>
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="font-bold text-sm text-white truncate">uPVC Craft Pro</span>
                      <span className="font-mono text-[10.5px] text-emerald-400 truncate">
                        {workspaceMode === 'quick' ? 'Quick Shop Mode' : 'Workshop Pro'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onCloseMobile}
                    aria-label="Close navigation menu"
                    tabIndex={mobileOpen ? 0 : -1}
                    className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <nav className="flex-1 px-2.5 py-3 space-y-1 overflow-y-auto overscroll-contain">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        tabIndex={mobileOpen ? 0 : -1}
                        onClick={() => {
                          onSelectTab(item.id);
                          onCloseMobile?.();
                        }}
                        className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-xs font-semibold transition-all text-left cursor-pointer ${
                          isActive ? 'bg-blue-600 text-white font-bold shadow-xs' : 'text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                        {item.id === 'workshop' && !canAccessFeature(subscriptionTier, 'workshop_optimizer') && (
                          <span className="ml-auto font-mono text-[9px] bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded font-bold shrink-0">
                            PRO
                          </span>
                        )}
                        {item.id === 'reports' && !canAccessFeature(subscriptionTier, 'ca_reports') && (
                          <span className="ml-auto font-mono text-[9px] bg-purple-500/20 text-purple-300 px-1.5 py-0.2 rounded font-bold shrink-0">
                            BIZ
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="p-3 bg-black/20 border-t border-white/10 space-y-2.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    tabIndex={mobileOpen ? 0 : -1}
                    onClick={toggleLanguage}
                    className="flex-1 h-9 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Languages className="w-3.5 h-3.5 text-blue-300" />
                    <span>{language === 'hi' ? 'English' : 'हिंदी'}</span>
                  </button>
                  {onToggleTheme && (
                    <button
                      type="button"
                      tabIndex={mobileOpen ? 0 : -1}
                      onClick={onToggleTheme}
                      className="flex-1 h-9 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-300" /> : <Moon className="w-3.5 h-3.5 text-blue-200" />}
                      <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
                    </button>
                  )}
                  {onSignOut && (
                    <button
                      type="button"
                      tabIndex={mobileOpen ? 0 : -1}
                      onClick={() => {
                        onCloseMobile?.();
                        onSignOut();
                      }}
                      aria-label="Sign Out"
                      title="Sign Out"
                      className="h-9 px-2.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-200 text-xs font-semibold flex items-center justify-center cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex items-center justify-between text-xs pt-1 border-t border-white/10 gap-2">
                  <span className="font-bold text-white truncate">{shopName}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`font-mono text-[9.5px] px-1.5 py-0.5 rounded uppercase font-bold ${
                        subscriptionHealth?.noticeLevel === 'danger'
                          ? 'bg-red-500/30 text-red-200'
                          : subscriptionHealth?.noticeLevel === 'warning'
                          ? 'bg-amber-500/30 text-amber-200'
                          : 'bg-blue-500/25 text-blue-200'
                      }`}
                    >
                      {subscriptionHealth?.isExpired && subscriptionHealth.assignedTier !== 'free'
                        ? 'Free (Exp)'
                        : subscriptionHealth?.isCancelled && subscriptionHealth.assignedTier !== 'free'
                        ? 'Free (Off)'
                        : subscriptionTier}
                    </span>
                    <span className="font-mono text-[10px] text-emerald-300 bg-emerald-900/60 px-1.5 py-0.5 rounded">
                      {shopCity}
                    </span>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        );
      })()}
    </>
  );
};
