import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { ModalShell } from './ModalShell';

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
}

/**
 * In-app confirmation modal replacing native window.confirm() dialogs cleanly on Web and Android.
 */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
}) => {
  const toneButtonClass =
    tone === 'danger'
      ? 'bg-red-600 hover:bg-red-700 text-white'
      : tone === 'warning'
      ? 'bg-amber-600 hover:bg-amber-700 text-white'
      : 'bg-blue-600 hover:bg-blue-700 text-white';

  const toneIconClass =
    tone === 'danger'
      ? 'bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-300'
      : tone === 'warning'
      ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
      : 'bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-300';

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      maxWidthClass="max-w-md"
      zIndexClass="z-[80]"
      headerClassName="bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-700"
      icon={
        <div className={`w-9 h-9 rounded-full flex items-center justify-center ${toneIconClass}`}>
          <AlertTriangle className="w-4 h-4" />
        </div>
      }
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={`h-10 px-4 rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer ${toneButtonClass}`}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{message}</p>
    </ModalShell>
  );
};
