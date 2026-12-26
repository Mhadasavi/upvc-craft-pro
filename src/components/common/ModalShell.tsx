import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { useRegisterBackDismiss } from '../../utils/backNavigation';

interface ModalShellProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  ariaLabel?: string;
  maxWidthClass?: string;
  zIndexClass?: string;
  headerClassName?: string;
  bodyClassName?: string;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  headerRight?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Shared accessible modal wrapper supporting keyboard Escape, Android hardware Back dismissal,
 * viewport-safe `max-h-[90dvh]` height sizing under soft keyboards, and Light/Dark surfaces.
 */
export const ModalShell: React.FC<ModalShellProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  ariaLabel,
  maxWidthClass = 'max-w-2xl',
  zIndexClass = 'z-50',
  headerClassName = 'bg-slate-900 text-white border-b border-slate-800',
  bodyClassName = 'flex-1 overflow-y-auto p-4 sm:p-5',
  closeOnBackdrop = true,
  closeOnEscape = true,
  headerRight,
  footer,
  children,
}) => {
  useRegisterBackDismiss(isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = typeof document !== 'undefined' ? document.body.style.overflow : '';
    if (typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden';
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (closeOnEscape && e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      if (typeof document !== 'undefined') {
        document.body.style.overflow = prevOverflow;
      }
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, closeOnEscape, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel || (typeof title === 'string' ? title : 'Dialog')}
      onClick={closeOnBackdrop ? onClose : undefined}
      className={`fixed inset-0 ${zIndexClass} bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-hidden overscroll-contain`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidthClass} bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden flex flex-col max-h-[90dvh] my-auto`}
      >
        <div className={`px-4 py-3.5 sm:px-5 flex items-center justify-between gap-3 shrink-0 ${headerClassName}`}>
          <div className="flex items-center gap-3 min-w-0">
            {icon && <div className="shrink-0">{icon}</div>}
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base leading-tight truncate">{title}</div>
              {subtitle && <div className="text-[11px] opacity-80 truncate mt-0.5">{subtitle}</div>}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {headerRight}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/15 text-current opacity-80 hover:opacity-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className={bodyClassName}>{children}</div>

        {footer && (
          <div className="px-4 py-3 sm:px-5 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/90 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
