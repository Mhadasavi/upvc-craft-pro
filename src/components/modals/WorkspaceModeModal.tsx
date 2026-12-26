import React from 'react';
import { WorkspaceMode } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { useBodyScrollLock } from '../../utils/backNavigation';
import { Zap, Wrench, CheckCircle2, ArrowRight } from 'lucide-react';

interface WorkspaceModeModalProps {
  isOpen: boolean;
  currentMode?: WorkspaceMode;
  onSelectMode: (mode: WorkspaceMode) => void;
}

export const WorkspaceModeModal: React.FC<WorkspaceModeModalProps> = ({
  isOpen,
  currentMode,
  onSelectMode,
}) => {
  const { t, language } = useLanguage();
  useBodyScrollLock(isOpen);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-hidden overscroll-contain animate-in fade-in">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-w-2xl w-full overflow-hidden">
        <div className="p-6 bg-slate-900 text-white border-b border-slate-800">
          <div className="text-[11px] font-mono uppercase tracking-wider text-blue-300 font-bold mb-1">
            {language === 'hi' ? 'प्रारंभिक सेटअप • Initial Setup' : 'Initial Workspace Setup'}
          </div>
          <h2 className="text-xl font-extrabold tracking-tight">{t('mode.chooseHeading')}</h2>
          <p className="text-xs text-slate-300 mt-1 leading-relaxed">{t('mode.chooseSubheading')}</p>
        </div>

        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => onSelectMode('quick')}
            className={`p-5 rounded-2xl border-2 text-left transition-all flex flex-col justify-between gap-4 cursor-pointer group ${
              currentMode === 'quick'
                ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 ring-2 ring-blue-600/20'
                : 'border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-slate-800/70'
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
                  <Zap className="w-5 h-5" />
                </div>
                {currentMode === 'quick' && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                    <CheckCircle2 className="w-3 h-3" /> {t('mode.activeBadge')}
                  </span>
                )}
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white group-hover:text-blue-700 dark:group-hover:text-blue-400">
                  {t('mode.quickTitle')}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                  {t('mode.quickDesc')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-blue-400">
              <span>{language === 'hi' ? 'क्विक मोड से शुरू करें' : 'Start with Quick Mode'}</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectMode('pro')}
            className={`p-5 rounded-2xl border-2 text-left transition-all flex flex-col justify-between gap-4 cursor-pointer group ${
              currentMode === 'pro'
                ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/30 ring-2 ring-indigo-600/20'
                : 'border-slate-200 dark:border-slate-700 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-slate-800/70'
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                  <Wrench className="w-5 h-5" />
                </div>
                {currentMode === 'pro' && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                    <CheckCircle2 className="w-3 h-3" /> {t('mode.activeBadge')}
                  </span>
                )}
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white group-hover:text-indigo-700 dark:group-hover:text-indigo-400">
                  {t('mode.proTitle')}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                  {t('mode.proDesc')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-400">
              <span>{language === 'hi' ? 'प्रो ERP मोड से शुरू करें' : 'Start with Workshop Pro'}</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
