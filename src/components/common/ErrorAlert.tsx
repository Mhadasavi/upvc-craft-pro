import React, { useEffect, useState } from 'react';
import { AlertCircle, Languages } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { AppLanguage } from '../../utils/language';
import { translateErrorMessage } from '../../utils/errorTranslator';

interface ErrorAlertProps {
  message: string | null | undefined;
  onDismiss?: () => void;
  variant?: 'banner' | 'inline';
  className?: string;
}

/**
 * Displays validation/operational errors in the active app language (`en` / `hi`)
 * with an inline translate pill (`हिंदी` / `EN`) right beside the error so users
 * can preview or switch languages on any error message with one tap.
 */
export const ErrorAlert: React.FC<ErrorAlertProps> = ({
  message,
  onDismiss,
  variant = 'banner',
  className = '',
}) => {
  const { language } = useLanguage();
  const [overrideLang, setOverrideLang] = useState<AppLanguage | null>(null);

  useEffect(() => {
    setOverrideLang(null);
  }, [message]);

  if (!message) return null;

  const activeLang: AppLanguage = overrideLang ?? language;
  const displayedText = translateErrorMessage(message, activeLang);
  const nextToggleLang: AppLanguage = activeLang === 'hi' ? 'en' : 'hi';

  const translateButton = (
    <button
      type="button"
      onClick={() => setOverrideLang(nextToggleLang)}
      title={
        nextToggleLang === 'hi'
          ? 'Translate error message to Hindi'
          : 'Show original English message'
      }
      aria-label={
        nextToggleLang === 'hi'
          ? 'Translate error to Hindi'
          : 'Switch error to English'
      }
      className={`inline-flex items-center gap-1 rounded-md border font-bold transition-colors cursor-pointer shrink-0 ${
        variant === 'inline'
          ? 'px-1.5 py-0.5 text-[10px] bg-red-50 hover:bg-red-100 border-red-200 text-red-700'
          : 'px-2 py-0.5 text-[10.5px] bg-white/90 hover:bg-white border-red-300 text-red-800 shadow-2xs'
      }`}
    >
      <Languages className="w-3 h-3 shrink-0" />
      <span>{nextToggleLang === 'hi' ? 'हिंदी' : 'EN'}</span>
    </button>
  );

  if (variant === 'inline') {
    return (
      <div className={`mt-1 flex items-start justify-between gap-2 ${className}`}>
        <p className="text-[10.5px] font-semibold text-red-600 leading-snug">{displayedText}</p>
        {translateButton}
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={`p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs font-semibold flex items-start justify-between gap-2.5 ${className}`}
    >
      <div className="flex items-start gap-2 min-w-0 flex-1">
        <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
        <span className="leading-relaxed break-words">{displayedText}</span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {translateButton}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="text-red-700 dark:text-red-300 hover:text-red-900 font-bold underline text-[11px] cursor-pointer px-1"
          >
            {activeLang === 'hi' ? 'बंद करें' : 'Dismiss'}
          </button>
        )}
      </div>
    </div>
  );
};
