import React from 'react';
import { LayoutDashboard, FilePlus, Receipt, Users } from 'lucide-react';
import { NavTab } from './Sidebar';
import { WorkspaceMode } from '../../types';
import { useLanguage } from '../../context/LanguageContext';

interface MobileBottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  workspaceMode?: WorkspaceMode;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  workspaceMode = 'pro',
}) => {
  const { t, language } = useLanguage();

  const items: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    {
      id: 'dashboard',
      label: language === 'hi' ? 'होम' : 'Home',
      icon: LayoutDashboard,
    },
    {
      id: 'new-quotation',
      label: workspaceMode === 'quick' ? t('nav.quickQuote') : language === 'hi' ? 'कोटेशन' : 'Quote',
      icon: FilePlus,
    },
    {
      id: 'invoices',
      label: t('nav.invoicesSimple'),
      icon: Receipt,
    },
    {
      id: 'customers',
      label: t('nav.customers'),
      icon: Users,
    },
  ];

  return (
    <nav
      aria-label="Mobile Primary Navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 h-14 max-w-md mx-auto">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeTab === item.id ||
            (item.id === 'invoices' && (activeTab === 'create-invoice' || activeTab === 'payments'));
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] px-1 transition-colors cursor-pointer ${
                isActive
                  ? 'text-blue-600 dark:text-blue-400 font-bold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium'
              }`}
            >
              <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.5]' : 'stroke-[1.9]'}`} />
              <span className="text-[10.5px] leading-tight truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
