import React, { useMemo, useState } from 'react';
import {
  BusinessProfile,
  Quotation,
  QuotationRevision,
} from '../../types';
import { computeQuotationTotals, formatINR } from '../../utils/calculations';
import { ModalShell } from '../common/ModalShell';
import { useLanguage } from '../../context/LanguageContext';
import {
  History,
  GitBranch,
  RotateCcw,
  Check,
  ChevronDown,
  ChevronUp,
  Layers,
  Clock,
  AlertTriangle,
} from 'lucide-react';

interface QuotationRevisionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  quote: Quotation | null;
  businessProfile?: BusinessProfile;
  gstRate?: number;
  onSaveSnapshot?: (quote: Quotation) => void;
  onRestoreRevision?: (quote: Quotation, revision: QuotationRevision) => void;
}

function formatSnapshotTimestamp(iso: string, isHi: boolean): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString(isHi ? 'hi-IN' : 'en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const QuotationRevisionsModal: React.FC<QuotationRevisionsModalProps> = ({
  isOpen,
  onClose,
  quote,
  businessProfile,
  gstRate = 18,
  onSaveSnapshot,
  onRestoreRevision,
}) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const [expandedRev, setExpandedRev] = useState<number | null>(null);
  const [confirmRestoreRev, setConfirmRestoreRev] = useState<number | null>(null);

  const sortedRevisions = useMemo(() => {
    if (!quote?.revisions?.length) return [];
    return [...quote.revisions].sort((a, b) => b.revisionNumber - a.revisionNumber);
  }, [quote?.revisions]);

  if (!isOpen || !quote) return null;

  const currentRev = quote.revisionNumber || 1;
  const currentUnits = quote.items.reduce((acc, i) => acc + i.quantity, 0);
  const currentArea = quote.items.reduce((acc, i) => acc + i.totalAreaSqFt, 0);
  const { grandTotal: currentGrand } = computeQuotationTotals(quote, businessProfile, gstRate);

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => {
        setConfirmRestoreRev(null);
        setExpandedRev(null);
        onClose();
      }}
      maxWidthClass="max-w-3xl"
      icon={
        <div className="w-9 h-9 rounded-xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center">
          <History className="w-5 h-5" />
        </div>
      }
      title={t('quotations.historyTitle')}
      subtitle={`${quote.quoteNumber} • ${quote.customer.companyName || quote.customer.name} • Rev ${currentRev}`}
      headerRight={
        onSaveSnapshot ? (
          <button
            type="button"
            onClick={() => onSaveSnapshot(quote)}
            className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>{t('quotations.saveSnapshotNow')}</span>
          </button>
        ) : null
      }
      footer={
        <button
          type="button"
          onClick={onClose}
          className="h-9 px-4 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
        >
          {t('common.close')}
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Current Active Version Banner */}
        <div className="rounded-xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10.5px] font-bold">
                {t('quotations.currentActiveRev')} • Rev {currentRev}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {quote.date}
              </span>
            </div>
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums mt-0.5">
              {quote.items.length} {quote.items.length === 1 ? 'Item' : 'Items'} ({currentUnits}{' '}
              {currentUnits === 1 ? 'Unit' : 'Units'}) • {currentArea.toFixed(2)} Sq.Ft
            </span>
          </div>

          <div className="text-right tabular-nums">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">
              {t('quotations.colGrandTotal')}
            </span>
            <span className="text-base font-bold text-slate-900 dark:text-white">
              {formatINR(currentGrand)}
            </span>
          </div>
        </div>

        {/* Saved Snapshots List */}
        {sortedRevisions.length === 0 ? (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 py-10 px-4 text-center flex flex-col items-center gap-2.5">
            <GitBranch className="w-8 h-8 text-slate-300 dark:text-slate-600" />
            <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
              {t('quotations.historyEmptyTitle')}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
              {t('quotations.historyEmptyHint')}
            </p>
            {onSaveSnapshot && (
              <button
                type="button"
                onClick={() => onSaveSnapshot(quote)}
                className="mt-1 h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>{t('quotations.saveSnapshotNow')}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {t('quotations.savedSnapshotsCount')} ({sortedRevisions.length})
              </span>
              <span className="text-[11px] text-slate-500">
                {t('quotations.restoreSafetyNote')}
              </span>
            </div>

            {sortedRevisions.map((rev, idx) => {
              const revUnits = rev.items.reduce((acc, i) => acc + i.quantity, 0);
              const revArea = rev.items.reduce((acc, i) => acc + i.totalAreaSqFt, 0);
              const diff = Math.round((rev.grandTotal - currentGrand) * 100) / 100;
              const isExpanded = expandedRev === rev.revisionNumber || (expandedRev === null && idx === 0);
              const isConfirming = confirmRestoreRev === rev.revisionNumber;

              return (
                <div
                  key={`${rev.revisionNumber}-${rev.savedAt}`}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 overflow-hidden"
                >
                  {/* Revision Card Header */}
                  <div className="p-3.5 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-800">
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 text-xs font-bold tabular-nums">
                          Rev {rev.revisionNumber}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <Clock className="w-3 h-3" />
                          <span>{formatSnapshotTimestamp(rev.savedAt, isHi)}</span>
                        </span>
                      </div>

                      <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1">
                          <Layers className="w-3.5 h-3.5 text-slate-400" />
                          <span>
                            {rev.items.length} {rev.items.length === 1 ? 'Item' : 'Items'} ({revUnits}u) •{' '}
                            {revArea.toFixed(2)} Sq.Ft
                          </span>
                        </span>
                        <span
                          className={`text-[10.5px] font-semibold px-1.5 py-0.5 rounded ${
                            Math.abs(diff) < 0.01
                              ? 'bg-slate-100 text-slate-600'
                              : diff > 0
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {Math.abs(diff) < 0.01
                            ? isHi
                              ? 'वर्तमान राशि के समान'
                              : 'Same as current'
                            : `${diff > 0 ? '+' : '-'}${formatINR(Math.abs(diff))} vs Rev ${currentRev}`}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 ml-auto shrink-0">
                      <div className="text-right tabular-nums mr-1">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          {formatINR(rev.grandTotal)}
                        </div>
                      </div>

                      {onRestoreRevision && !isConfirming && (
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreRev(rev.revisionNumber)}
                          className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>
                            {isHi ? `Rev ${rev.revisionNumber} वापस लाएँ` : `Restore Rev ${rev.revisionNumber}`}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedRev((prev) =>
                            prev === rev.revisionNumber || (prev === null && idx === 0)
                              ? -1
                              : rev.revisionNumber
                          )
                        }
                        aria-label={`Toggle items for Rev ${rev.revisionNumber}`}
                        className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-200 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Inline Restore Safety Confirmation */}
                  {isConfirming && onRestoreRevision && (
                    <div className="px-3.5 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-t border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>
                          {isHi
                            ? `वर्तमान Rev ${currentRev} का ऑटो-बैकअप सहेजकर Rev ${rev.revisionNumber} के आइटम वापस लागू करें?`
                            : `Auto-backup current Rev ${currentRev} and restore Rev ${rev.revisionNumber} items?`}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 ml-auto">
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreRev(null)}
                          className="h-7 px-2.5 rounded-lg border border-amber-300 bg-white text-slate-700 font-semibold text-[11px] cursor-pointer"
                        >
                          {t('common.cancel')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onRestoreRevision(quote, rev);
                            setConfirmRestoreRev(null);
                          }}
                          className="h-7 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>{isHi ? 'कन्फ़र्म करें' : 'Confirm Restore'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Snapshot Line Items Preview */}
                  {isExpanded && (
                    <div className="p-3 border-t border-slate-100 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700 text-xs">
                      {rev.items.map((item, itemIdx) => (
                        <div
                          key={`${item.id}-${itemIdx}`}
                          className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                              #{itemIdx + 1} {item.name}
                              {item.locationTag ? (
                                <span className="ml-1.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                                  {item.locationTag}
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {item.widthInInches}&quot; × {item.heightInInches}&quot; •{' '}
                              {item.areaPerUnitSqFt.toFixed(2)} sq.ft × {item.quantity} •{' '}
                              {item.profileBrand}
                            </div>
                          </div>
                          <div className="text-right tabular-nums shrink-0 font-semibold text-slate-900 dark:text-white">
                            {formatINR(item.itemTotal)}
                          </div>
                        </div>
                      ))}
                      {rev.notes ? (
                        <div className="pt-2 text-[11px] text-slate-500 dark:text-slate-400">
                          Notes: {rev.notes}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalShell>
  );
};
