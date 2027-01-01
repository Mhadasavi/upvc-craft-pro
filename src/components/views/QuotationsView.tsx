import React, { useState, useEffect } from 'react';
import { BusinessProfile, PROJECT_TAGS, ProjectTag, Quotation, QuotationRevision, QuotationStatus } from '../../types';
import { computeQuotationTotals, formatINR } from '../../utils/calculations';
import { PROJECT_TAG_STYLES } from '../../utils/phase2WorkshopDocs';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { QuotationRevisionsModal } from '../modals/QuotationRevisionsModal';
import { useRegisterBackDismiss } from '../../utils/backNavigation';
import { useLanguage } from '../../context/LanguageContext';
import {
  Search,
  Plus,
  Eye,
  Printer,
  MessageSquare,
  Trash2,
  ArrowRight,
  Receipt,
  Copy,
  AlertCircle,
  GitBranch,
  History,
  Share2,
  PenLine,
  MoreHorizontal,
  ShieldCheck,
} from 'lucide-react';
import { OrgRole } from '../../types';

interface QuotationsViewProps {
  quotations: Quotation[];
  businessProfile?: BusinessProfile;
  orgRole?: OrgRole;
  searchQuery?: string;
  gstRate?: number;
  onOpenNewQuote: () => void;
  onEditQuote: (quote: Quotation) => void;
  onPrintQuote: (quote: Quotation) => void;
  onSendWhatsApp: (quote: Quotation) => void;
  onDeleteQuote: (id: string) => void;
  onConvertToInvoice: (quote: Quotation) => void;
  onUpdateQuoteStatus?: (quoteId: string, status: QuotationStatus) => void;
  onUpdateQuoteTags?: (quoteId: string, tags: ProjectTag[]) => void;
  onDuplicateQuote?: (quote: Quotation) => void;
  onCreateRevision?: (quote: Quotation) => void;
  onRestoreRevision?: (quote: Quotation, revision: QuotationRevision) => void;
  onCopyShareLink?: (quote: Quotation) => void;
  onOpenSharePortal?: (quote: Quotation) => void;
}

export const QuotationsView: React.FC<QuotationsViewProps> = ({
  quotations,
  businessProfile,
  orgRole,
  searchQuery,
  gstRate = 18,
  onOpenNewQuote,
  onEditQuote,
  onPrintQuote,
  onSendWhatsApp,
  onDeleteQuote,
  onConvertToInvoice,
  onUpdateQuoteStatus,
  onUpdateQuoteTags,
  onDuplicateQuote,
  onCreateRevision,
  onRestoreRevision,
  onCopyShareLink,
  onOpenSharePortal,
}) => {
  const { t } = useLanguage();
  const [statusFilter, setStatusFilter] = useState<'all' | QuotationStatus>('all');
  const [tagFilter, setTagFilter] = useState<'all' | ProjectTag>('all');
  const [searchTerm, setSearchTerm] = useState(searchQuery || '');
  const [quoteToDelete, setQuoteToDelete] = useState<Quotation | null>(null);
  const [openMenuQuoteId, setOpenMenuQuoteId] = useState<string | null>(null);
  const [historyQuoteId, setHistoryQuoteId] = useState<string | null>(null);
  const activeHistoryQuote = historyQuoteId
    ? quotations.find((q) => q.id === historyQuoteId) || null
    : null;

  useRegisterBackDismiss(Boolean(quoteToDelete), () => setQuoteToDelete(null));
  useRegisterBackDismiss(Boolean(openMenuQuoteId), () => setOpenMenuQuoteId(null));

  useEffect(() => {
    if (searchQuery !== undefined) {
      setSearchTerm(searchQuery);
    }
  }, [searchQuery]);

  const filtered = quotations.filter((q) => {
    const matchesStatus = statusFilter === 'all' || q.status === statusFilter;
    const matchesTag = tagFilter === 'all' || Boolean(q.tags && q.tags.includes(tagFilter));
    const term = searchTerm.toLowerCase().trim();
    const matchesSearch =
      !term ||
      q.quoteNumber.toLowerCase().includes(term) ||
      q.customer.name.toLowerCase().includes(term) ||
      (q.customer.companyName && q.customer.companyName.toLowerCase().includes(term)) ||
      (q.customer.city && q.customer.city.toLowerCase().includes(term)) ||
      (q.customer.mobile && q.customer.mobile.includes(term));
    return matchesStatus && matchesTag && matchesSearch;
  });

  const toggleTagForQuote = (quote: Quotation, tag: ProjectTag) => {
    if (!onUpdateQuoteTags) return;
    const current = quote.tags || [];
    const next = current.includes(tag) ? current.filter((x) => x !== tag) : [...current, tag];
    onUpdateQuoteTags(quote.id, next);
  };

  const statusStyles: Record<string, string> = {
    draft: 'bg-slate-100 text-slate-700 border-slate-300',
    pending_approval: 'bg-amber-100 text-amber-900 border-amber-300 font-bold',
    sent: 'bg-blue-100 text-blue-800 border-blue-300',
    confirmed: 'bg-emerald-100 text-emerald-800 border-emerald-300 font-bold',
    invoiced: 'bg-purple-100 text-purple-800 border-purple-300 font-bold',
  };
  const canApproveQuotes = !orgRole || orgRole === 'owner' || orgRole === 'admin';

  return (
    <div className="max-w-[1520px] w-full mx-auto p-4 sm:p-6 flex flex-col gap-5 sm:gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">{t('quotations.title')}</h2>
          <p className="text-xs text-slate-500 font-medium">
            {t('quotations.subtitle')}
          </p>
        </div>

        <button
          onClick={onOpenNewQuote}
          className="h-10 px-4 rounded-xl bg-blue-600 text-white font-bold text-xs flex items-center gap-1.5 hover:bg-blue-700 transition-colors shadow-md cursor-pointer"
          type="button"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>{t('quotations.newBtn')}</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-xl p-3.5 sm:p-4 border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-lg border border-slate-200 max-w-full">
          {(
            [
              ['all', t('quotations.statusAll')],
              ['draft', t('quotations.statusDraft')],
              ['pending_approval', 'Pending Approval'],
              ['sent', t('quotations.statusSent')],
              ['confirmed', t('quotations.statusConfirmed')],
              ['invoiced', t('quotations.statusInvoiced')],
            ] as const
          ).map(([st, label]) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 rounded text-xs font-semibold uppercase tracking-wider transition-all cursor-pointer ${
                statusFilter === st
                  ? 'bg-white text-blue-700 font-bold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400 pointer-events-none" />
          <input
            type="text"
            aria-label="Search quotations by quote ref, client name, or city"
            placeholder={t('quotations.searchPlaceholder')}
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-300 text-xs text-slate-900 focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-600"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="w-full flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
          <span className="text-[10.5px] font-bold uppercase text-slate-400 mr-1">Project Tags:</span>
          <button
            type="button"
            onClick={() => setTagFilter('all')}
            className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border cursor-pointer ${
              tagFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            All
          </button>
          {PROJECT_TAGS.map((tag) => {
            const count = quotations.filter((q) => q.tags?.includes(tag)).length;
            const active = tagFilter === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(active ? 'all' : tag)}
                className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border cursor-pointer ${
                  active ? 'ring-2 ring-blue-500 ' + PROJECT_TAG_STYLES[tag] : PROJECT_TAG_STYLES[tag] + ' opacity-80 hover:opacity-100'
                }`}
              >
                {tag}{count > 0 ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>
      </div>

      {/* Quotations List (Mobile Cards + Desktop Table) */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200">
        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="py-10 px-4 text-center flex flex-col items-center gap-2.5">
              <AlertCircle className="w-8 h-8 text-slate-300" />
              <span className="text-sm font-bold text-slate-700">{t('quotations.emptyTitle')}</span>
              <p className="text-xs text-slate-500 max-w-xs">
                {searchTerm || statusFilter !== 'all'
                  ? t('quotations.emptyFilteredHint')
                  : t('quotations.emptyFreshHint')}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {(searchTerm || statusFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setStatusFilter('all');
                    }}
                    className="h-9 px-3.5 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold text-xs cursor-pointer"
                  >
                    {t('quotations.clearFilters')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenNewQuote}
                  className="h-9 px-3.5 rounded-xl bg-blue-600 text-white font-bold text-xs cursor-pointer"
                >
                  + {t('quotations.newBtn')}
                </button>
              </div>
            </div>
          ) : (
            filtered.map((quote, idx) => {
              const totalUnits = quote.items.reduce((acc, i) => acc + i.quantity, 0);
              const totalArea = quote.items.reduce((acc, i) => acc + i.totalAreaSqFt, 0);
              const { grandTotal: grand } = computeQuotationTotals(quote, businessProfile, gstRate);

              return (
                <div key={quote.id} className="p-4 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-blue-700 text-sm">{quote.quoteNumber}</span>
                        {((quote.revisions?.length || 0) > 0 || (quote.revisionNumber || 1) > 1) && (
                          <button
                            type="button"
                            onClick={() => setHistoryQuoteId(quote.id)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10px] font-bold cursor-pointer"
                            title={`${t('quotations.menuRevisionHistory')} (${quote.revisions?.length || 0})`}
                          >
                            <History className="w-2.5 h-2.5" />
                            <span>
                              R{quote.revisionNumber || 1}
                              {(quote.revisions?.length || 0) > 0 ? ` (${quote.revisions!.length})` : ''}
                            </span>
                          </button>
                        )}
                      </div>
                      <div className="font-bold text-slate-900 text-sm truncate mt-0.5">
                        {quote.customer.companyName || quote.customer.name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono truncate">
                        {quote.customer.mobile} {quote.customer.city ? `• ${quote.customer.city}` : ''}
                      </div>
                      {(onUpdateQuoteTags || (quote.tags && quote.tags.length > 0)) && (
                        <div className="flex flex-wrap items-center gap-1 mt-1.5">
                          {(quote.tags || []).map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => toggleTagForQuote(quote, tag)}
                              className={`px-1.5 py-0.2 rounded-full border text-[9.5px] font-bold cursor-pointer ${PROJECT_TAG_STYLES[tag]}`}
                              title={onUpdateQuoteTags ? `Remove ${tag}` : tag}
                            >
                              {tag}
                            </button>
                          ))}
                          {onUpdateQuoteTags && (
                            <select
                              aria-label={`Add tag to ${quote.quoteNumber}`}
                              value=""
                              onChange={(e) => {
                                const val = e.target.value as ProjectTag;
                                if (val) toggleTagForQuote(quote, val);
                              }}
                              className="h-5 px-1 rounded border border-dashed border-slate-300 bg-white text-[9.5px] text-slate-500 cursor-pointer"
                            >
                              <option value="">+ Tag</option>
                              {PROJECT_TAGS.filter((t) => !(quote.tags || []).includes(t)).map((t) => (
                                <option key={t} value={t}>{t}</option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}
                    </div>
                    {onUpdateQuoteStatus ? (
                      <select
                        aria-label={`Status for ${quote.quoteNumber}`}
                        value={quote.status}
                        onChange={(e) => onUpdateQuoteStatus(quote.id, e.target.value as QuotationStatus)}
                        className={`px-2 py-1 rounded-full text-[10.5px] uppercase font-mono border font-semibold cursor-pointer focus:outline-none shrink-0 ${
                          statusStyles[quote.status] || ''
                        }`}
                      >
                        <option value="draft">{t('quotations.statusDraft')}</option>
                        <option value="pending_approval">Pending Approval</option>
                        <option value="sent">{t('quotations.statusSent')}</option>
                        <option value="confirmed">{t('quotations.statusConfirmed')}</option>
                        <option value="invoiced">{t('quotations.statusInvoiced')}</option>
                      </select>
                    ) : (
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] uppercase font-mono shrink-0 ${statusStyles[quote.status] || ''}`}>
                        {quote.status === 'draft'
                          ? t('quotations.statusDraft')
                          : quote.status === 'sent'
                          ? t('quotations.statusSent')
                          : quote.status === 'confirmed'
                          ? t('quotations.statusConfirmed')
                          : quote.status === 'invoiced'
                          ? t('quotations.statusInvoiced')
                          : quote.status}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-lg p-2.5 border border-slate-100 text-[11px]">
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-semibold">{t('quotations.colDate')}</span>
                      <span className="font-mono text-slate-800 font-medium">{quote.date}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-semibold">{t('quotations.colItemsArea')}</span>
                      <span className="font-mono text-slate-800 font-medium">
                        {quote.items.length} ({totalUnits}u) • {totalArea.toFixed(2)} ft²
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-400 block text-[10px] uppercase font-semibold">{t('quotations.colGrandTotal')}</span>
                      <span className="font-mono font-bold text-slate-900 text-xs">{formatINR(grand)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1.5 relative">
                    <button
                      onClick={() => onEditQuote(quote)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      type="button"
                    >
                      <Eye className="w-4 h-4" />
                      <span>{t('quotations.btnOpen')}</span>
                    </button>
                    <button
                      onClick={() => onPrintQuote(quote)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      type="button"
                    >
                      <Printer className="w-4 h-4" />
                      <span>{t('quotations.btnPdf')}</span>
                    </button>
                    {quote.status !== 'invoiced' ? (
                      <button
                        onClick={() => onConvertToInvoice(quote)}
                        className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                        title="Create GST Invoice"
                        type="button"
                      >
                        <Receipt className="w-4 h-4" />
                        <span>{t('quotations.btnInvoice')}</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => onSendWhatsApp(quote)}
                        className="min-h-[40px] px-3.5 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                        type="button"
                      >
                        <MessageSquare className="w-4 h-4" />
                        <span>{t('quotations.btnWhatsapp')}</span>
                      </button>
                    )}

                    <div className="ml-auto relative">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenMenuQuoteId((prev) => (prev === quote.id ? null : quote.id))
                        }
                        aria-label={`More actions for ${quote.quoteNumber}`}
                        aria-expanded={openMenuQuoteId === quote.id}
                        className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                        <span>{t('common.more')}</span>
                      </button>

                      {openMenuQuoteId === quote.id && (
                        <>
                          <div
                            className="fixed inset-0 z-20"
                            onClick={() => setOpenMenuQuoteId(null)}
                            aria-hidden="true"
                          />
                          <div
                            className={`absolute right-0 ${
                              idx === 0 ? 'top-full mt-1.5' : 'bottom-full mb-1.5'
                            } w-52 max-h-[65vh] overflow-y-auto rounded-xl bg-white border border-slate-200 shadow-xl py-1.5 z-30 flex flex-col`}
                          >
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuQuoteId(null);
                              onSendWhatsApp(quote);
                            }}
                            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50 flex items-center gap-2.5 cursor-pointer"
                          >
                            <MessageSquare className="w-4 h-4 shrink-0" />
                            <span>{t('quotations.menuShareWhatsapp')}</span>
                          </button>
                          {onDuplicateQuote && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuQuoteId(null);
                                onDuplicateQuote(quote);
                              }}
                              className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                            >
                              <Copy className="w-4 h-4 shrink-0" />
                              <span>{t('quotations.menuDuplicate')}</span>
                            </button>
                          )}
                          {onCreateRevision && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuQuoteId(null);
                                onCreateRevision(quote);
                              }}
                              className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-indigo-700 hover:bg-indigo-50 flex items-center gap-2.5 cursor-pointer"
                            >
                              <GitBranch className="w-4 h-4 shrink-0" />
                              <span>{t('quotations.menuSaveRevision')} (R{quote.revisionNumber || 1})</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuQuoteId(null);
                              setHistoryQuoteId(quote.id);
                            }}
                            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-indigo-700 hover:bg-indigo-50 flex items-center gap-2.5 cursor-pointer"
                          >
                            <History className="w-4 h-4 shrink-0" />
                            <span>
                              {t('quotations.menuRevisionHistory')}
                              {(quote.revisions?.length || 0) > 0 ? ` (${quote.revisions!.length})` : ''}
                            </span>
                          </button>
                          {onCopyShareLink && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuQuoteId(null);
                                onCopyShareLink(quote);
                              }}
                              className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-teal-700 hover:bg-teal-50 flex items-center gap-2.5 cursor-pointer"
                            >
                              <Share2 className="w-4 h-4 shrink-0" />
                              <span>{t('quotations.menuCopyLink')}</span>
                            </button>
                          )}
                          {onOpenSharePortal && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuQuoteId(null);
                                onOpenSharePortal(quote);
                              }}
                              className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-purple-700 hover:bg-purple-50 flex items-center gap-2.5 cursor-pointer"
                            >
                              <PenLine className="w-4 h-4 shrink-0" />
                              <span>{t('quotations.menuSignaturePhotos')}</span>
                            </button>
                          )}
                          <div className="my-1 border-t border-slate-100" />
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuQuoteId(null);
                              setQuoteToDelete(quote);
                            }}
                            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-red-600 hover:bg-red-50 flex items-center gap-2.5 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4 shrink-0" />
                            <span>{t('quotations.menuDelete')}</span>
                          </button>
                        </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto rounded-xl">
          <table className="w-full min-w-[820px] text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-semibold uppercase text-[10.5px] border-b border-slate-200">
                <th className="py-3 px-2.5 whitespace-nowrap">{t('quotations.colQuoteNo')}</th>
                <th className="py-3 px-2.5">{t('quotations.colCustomerSite')}</th>
                <th className="py-3 px-2.5 whitespace-nowrap">{t('quotations.colDate')}</th>
                <th className="py-3 px-2 text-center whitespace-nowrap">{t('quotations.colItems')}</th>
                <th className="py-3 px-2 text-right whitespace-nowrap">{t('quotations.colArea')}</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">{t('quotations.colGrandTotal')}</th>
                <th className="py-3 px-2 text-center">{t('quotations.colStatus')}</th>
                <th className="py-3 px-2.5 text-center">{t('quotations.colActions')}</th>
              </tr>
            </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 px-4 text-center">
                  <div className="flex flex-col items-center gap-2">
                    <span className="text-sm font-bold text-slate-700">{t('quotations.emptyTitle')}</span>
                    <span className="text-xs text-slate-500">
                      {searchTerm || statusFilter !== 'all'
                        ? t('quotations.emptyFilteredHint')
                        : t('quotations.emptyFreshHint')}
                    </span>
                    <div className="flex items-center gap-2 pt-1">
                      {(searchTerm || statusFilter !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchTerm('');
                            setStatusFilter('all');
                          }}
                          className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
                        >
                          {t('quotations.clearFilters')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onOpenNewQuote}
                        className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
                      >
                        + {t('quotations.newBtn')}
                      </button>
                    </div>
                  </div>
                </td>
              </tr>
            ) : (
              filtered.map((quote, idx) => {
                const totalUnits = quote.items.reduce((acc, i) => acc + i.quantity, 0);
                const totalArea = quote.items.reduce((acc, i) => acc + i.totalAreaSqFt, 0);
                const { grandTotal: grand } = computeQuotationTotals(quote, businessProfile, gstRate);

                return (
                  <tr key={quote.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-blue-700">{quote.quoteNumber}</span>
                        {((quote.revisions?.length || 0) > 0 || (quote.revisionNumber || 1) > 1) && (
                          <button
                            type="button"
                            onClick={() => setHistoryQuoteId(quote.id)}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10px] font-bold cursor-pointer"
                            title={`${t('quotations.menuRevisionHistory')} (${quote.revisions?.length || 0})`}
                          >
                            <span>R{quote.revisionNumber || 1}</span>
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-2.5 max-w-[175px] xl:max-w-[230px]">
                      <div className="flex flex-col min-w-0">
                        <span className="font-bold text-slate-900 truncate">{quote.customer.companyName || quote.customer.name}</span>
                        <span className="text-[11px] text-slate-500 font-mono truncate">{quote.customer.mobile} • {quote.customer.city}</span>
                        {(onUpdateQuoteTags || (quote.tags && quote.tags.length > 0)) && (
                          <div className="flex flex-wrap items-center gap-1 mt-1">
                            {(quote.tags || []).map((tag) => (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => toggleTagForQuote(quote, tag)}
                                className={`px-1.5 py-0.2 rounded-full border text-[9px] font-bold cursor-pointer ${PROJECT_TAG_STYLES[tag]}`}
                                title={onUpdateQuoteTags ? `Remove ${tag}` : tag}
                              >
                                {tag}
                              </button>
                            ))}
                            {onUpdateQuoteTags && (
                              <select
                                aria-label={`Add tag for ${quote.quoteNumber}`}
                                value=""
                                onChange={(e) => {
                                  const val = e.target.value as ProjectTag;
                                  if (val) toggleTagForQuote(quote, val);
                                }}
                                className="h-4 px-1 rounded border border-dashed border-slate-300 bg-white text-[9px] text-slate-500 cursor-pointer"
                              >
                                <option value="">+ Tag</option>
                                {PROJECT_TAGS.filter((t) => !(quote.tags || []).includes(t)).map((t) => (
                                  <option key={t} value={t}>{t}</option>
                                ))}
                              </select>
                            )}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-2.5 whitespace-nowrap">
                      <div className="flex flex-col">
                        <span className="font-mono text-slate-800 font-medium">{quote.date}</span>
                        {quote.validUntil && (
                          <span className="text-[10px] text-slate-400 font-mono">Till {quote.validUntil}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-2 text-center font-mono text-slate-800 whitespace-nowrap">
                      {quote.items.length} ({totalUnits}u)
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-slate-700 whitespace-nowrap">{totalArea.toFixed(2)} ft²</td>
                    <td className="py-3 px-2.5 text-right font-mono font-bold text-slate-900 text-xs xl:text-sm whitespace-nowrap">
                      {formatINR(grand)}
                    </td>
                    <td className="py-3 px-2 text-center">
                      {onUpdateQuoteStatus ? (
                        <select
                          aria-label={`Quotation status for ${quote.quoteNumber}`}
                          value={quote.status}
                          onChange={(e) => onUpdateQuoteStatus(quote.id, e.target.value as QuotationStatus)}
                          className={`px-2 py-0.5 rounded-full text-[10.5px] uppercase font-mono border font-semibold cursor-pointer focus:outline-none transition-colors ${
                            statusStyles[quote.status] || ''
                          }`}
                        >
                          <option value="draft">{t('quotations.statusDraft')}</option>
                          <option value="sent">{t('quotations.statusSent')}</option>
                          <option value="confirmed">{t('quotations.statusConfirmed')}</option>
                          <option value="invoiced">{t('quotations.statusInvoiced')}</option>
                        </select>
                      ) : (
                        <span className={`px-2.5 py-0.5 rounded-full text-[11px] uppercase font-mono ${statusStyles[quote.status] || ''}`}>
                          {quote.status}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-2.5 text-center">
                      <div className="inline-flex items-center gap-0.5">
                        {/* Open in Builder */}
                        <button
                          onClick={() => onEditQuote(quote)}
                          className="w-7 h-7 flex items-center justify-center text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                          title="Open in Builder"
                          type="button"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        {/* Duplicate Quote */}
                        {onDuplicateQuote && (
                          <button
                            onClick={() => onDuplicateQuote(quote)}
                            className="w-7 h-7 flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                            title="Duplicate Quotation"
                            type="button"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                        )}

                        {/* Save Revision (R1, R2...) */}
                        {onCreateRevision && (
                          <button
                            onClick={() => onCreateRevision(quote)}
                            className="w-7 h-7 flex items-center justify-center text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded transition-colors cursor-pointer"
                            title={`Save Revision Snapshot (Current: Rev ${quote.revisionNumber || 1})`}
                            type="button"
                          >
                            <GitBranch className="w-4 h-4" />
                          </button>
                        )}

                        {/* Revision History Viewer / Restore */}
                        <button
                          onClick={() => setHistoryQuoteId(quote.id)}
                          className="w-7 h-7 flex items-center justify-center text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded transition-colors cursor-pointer"
                          title={`${t('quotations.menuRevisionHistory')} (${quote.revisions?.length || 0})`}
                          type="button"
                        >
                          <History className="w-4 h-4" />
                        </button>

                        {/* Copy Client Approval Share Link */}
                        {onCopyShareLink && (
                          <button
                            onClick={() => onCopyShareLink(quote)}
                            className="w-7 h-7 flex items-center justify-center text-teal-600 hover:text-teal-800 hover:bg-teal-50 rounded transition-colors cursor-pointer"
                            title="Copy Customer 1-Click Approval Portal Link"
                            type="button"
                          >
                            <Share2 className="w-4 h-4" />
                          </button>
                        )}

                        {/* Open In-App E-Signature & Site Photo Portal */}
                        {onOpenSharePortal && (
                          <button
                            onClick={() => onOpenSharePortal(quote)}
                            className="w-7 h-7 flex items-center justify-center text-purple-600 hover:text-purple-800 hover:bg-purple-50 rounded transition-colors cursor-pointer"
                            title={
                              quote.customerSignatureUrl
                                ? 'View Digital Signature & Site Photos'
                                : 'Open Approval Portal to Sign & Attach Site Photos'
                            }
                            type="button"
                          >
                            <PenLine className="w-4 h-4" />
                          </button>
                        )}

                        {/* Print / Save PDF */}
                        <button
                          onClick={() => onPrintQuote(quote)}
                          className="w-7 h-7 flex items-center justify-center text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                          title="Print / Save PDF"
                          type="button"
                        >
                          <Printer className="w-4 h-4" />
                        </button>

                        {/* Approve Quote (Maker-Checker for Owner/Admin) */}
                        {quote.status === 'pending_approval' && canApproveQuotes && onUpdateQuoteStatus && (
                          <button
                            onClick={() => onUpdateQuoteStatus(quote.id, 'sent')}
                            className="h-7 px-2 inline-flex items-center gap-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                            title="Approve Quote for Sharing"
                            type="button"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </button>
                        )}

                        {/* Share WhatsApp */}
                        <button
                          onClick={() => onSendWhatsApp(quote)}
                          disabled={quote.status === 'pending_approval' && !canApproveQuotes}
                          className="w-7 h-7 flex items-center justify-center text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 rounded transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          title={
                            quote.status === 'pending_approval' && !canApproveQuotes
                              ? 'Awaiting Owner/Admin Approval'
                              : 'Share via WhatsApp'
                          }
                          type="button"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </button>

                        {/* Convert to Invoice */}
                        {quote.status !== 'invoiced' ? (
                          <button
                            onClick={() => onConvertToInvoice(quote)}
                            className="w-7 h-7 flex items-center justify-center text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                            title="Create GST Invoice"
                            type="button"
                          >
                            <Receipt className="w-4 h-4" />
                          </button>
                        ) : (
                          <span className="w-7 h-7 inline-block" aria-hidden="true" />
                        )}

                        {/* Delete Quote */}
                        <button
                          onClick={() => setQuoteToDelete(quote)}
                          className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                          title="Delete"
                          type="button"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        </div>
      </div>

      {/* Delete Quotation Confirmation Modal */}
      <ConfirmDialog
        isOpen={Boolean(quoteToDelete)}
        onClose={() => setQuoteToDelete(null)}
        onConfirm={() => {
          if (quoteToDelete) {
            onDeleteQuote(quoteToDelete.id);
            setQuoteToDelete(null);
          }
        }}
        title={t('quotations.deleteTitle')}
        message={
          quoteToDelete
            ? `Are you sure you want to delete quotation ${quoteToDelete.quoteNumber} for client ${quoteToDelete.customer.name}? This estimate and all its configured items will be permanently removed.`
            : ''
        }
        confirmLabel={t('quotations.deleteConfirmLabel')}
        cancelLabel={t('common.cancel')}
        tone="danger"
      />

      {/* Quotation Revision History & Restore Modal */}
      <QuotationRevisionsModal
        isOpen={Boolean(activeHistoryQuote)}
        onClose={() => setHistoryQuoteId(null)}
        quote={activeHistoryQuote}
        businessProfile={businessProfile}
        gstRate={gstRate}
        onSaveSnapshot={onCreateRevision}
        onRestoreRevision={onRestoreRevision}
      />
    </div>
  );
};
