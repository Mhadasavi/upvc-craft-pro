import React, { useState, useEffect } from 'react';
import {
  BusinessProfile,
  CreditDebitNote,
  Customer,
  CustomerReceipt,
  Invoice,
  InvoiceSettings,
  PaymentMode,
  PaymentRecord,
  WorkspaceMode,
} from '../../types';
import { formatINR, isInvoiceEditLocked, roundCurrency } from '../../utils/calculations';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { useRegisterBackDismiss } from '../../utils/backNavigation';
import { useLanguage } from '../../context/LanguageContext';
import { InvoiceDetailModal } from '../modals/InvoiceDetailModal';
import { GenerateEWayBillModal } from '../modals/GenerateEWayBillModal';
import { CreateNoteModal } from '../modals/CreateNoteModal';
import { RecordPaymentModal } from '../modals/RecordPaymentModal';
import {
  buildDocumentFilename,
  printDocument,
  generateCreditDebitNoteHtml,
  generateInvoicePrintHtml,
} from '../../utils/printDocument';
import {
  CreditCard,
  AlertCircle,
  Plus,
  Printer,
  X,
  Check,
  Search,
  Eye,
  Edit2,
  Trash2,
  Copy,
  FileText,
  Truck,
  Ban,
  FileMinus,
  Layers,
  Lock,
  MoreHorizontal,
} from 'lucide-react';

interface InvoicesViewProps {
  orgId?: string;
  invoices: Invoice[];
  notes?: CreditDebitNote[];
  customers?: Customer[];
  receipts?: CustomerReceipt[];
  businessProfile: BusinessProfile;
  invoiceSettings?: InvoiceSettings;
  searchQuery?: string;
  initialSelectedInvoiceId?: string | null;
  onClearInitialSelectedInvoice?: () => void;
  onAddPayment: (invoiceId: string, payment: PaymentRecord) => void;
  onAddCustomerReceipt?: (receipt: CustomerReceipt) => void;
  onDeletePayment: (invoiceId: string, paymentId: string) => void;
  onUpdateInvoice: (invoice: Invoice) => void;
  onCancelInvoice?: (invoiceId: string, reason: string) => void;
  onDeleteInvoice: (invoiceId: string) => void;
  onDuplicateInvoice: (invoice: Invoice) => void;
  onEditInvoice?: (invoice: Invoice) => void;
  onAddNote?: (note: CreditDebitNote) => void;
  onDeleteNote?: (noteId: string) => void;
  onOpenCreateInvoice?: () => void;
  gstRate?: number;
  hsnCode?: string;
  declaration?: string;
  workspaceMode?: WorkspaceMode;
  paymentsMode?: boolean;
}

export const InvoicesView: React.FC<InvoicesViewProps> = ({
  orgId,
  invoices,
  notes = [],
  customers = [],
  receipts = [],
  businessProfile,
  invoiceSettings,
  searchQuery: externalSearchQuery,
  initialSelectedInvoiceId,
  onClearInitialSelectedInvoice,
  onAddPayment,
  onAddCustomerReceipt,
  onDeletePayment,
  onUpdateInvoice,
  onCancelInvoice,
  onDeleteInvoice,
  onDuplicateInvoice,
  onEditInvoice,
  onAddNote,
  onDeleteNote,
  onOpenCreateInvoice,
  gstRate = 18,
  hsnCode = '39252000',
  declaration,
  workspaceMode = 'pro',
  paymentsMode = false,
}) => {
  const { t } = useLanguage();
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [openInEditMode, setOpenInEditMode] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState(externalSearchQuery || '');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'draft' | 'pending' | 'partially_paid' | 'paid' | 'cancelled'
  >(paymentsMode ? 'pending' : 'all');

  useEffect(() => {
    setStatusFilter(paymentsMode ? 'pending' : 'all');
  }, [paymentsMode]);
  const [invoiceToDelete, setInvoiceToDelete] = useState<Invoice | null>(null);
  const [invoiceToCancel, setInvoiceToCancel] = useState<Invoice | null>(null);
  const [cancelReasonText, setCancelReasonText] = useState('');
  const [ewayTargetInvoice, setEwayTargetInvoice] = useState<Invoice | null>(null);
  const [noteTargetInvoice, setNoteTargetInvoice] = useState<Invoice | null>(null);
  const [showMultiReceiptModal, setShowMultiReceiptModal] = useState(false);
  const [openMenuInvoiceId, setOpenMenuInvoiceId] = useState<string | null>(null);

  useRegisterBackDismiss(Boolean(selectedInvoice), () => setSelectedInvoice(null));
  useRegisterBackDismiss(Boolean(openMenuInvoiceId), () => setOpenMenuInvoiceId(null));
  useRegisterBackDismiss(Boolean(ewayTargetInvoice), () => setEwayTargetInvoice(null));
  useRegisterBackDismiss(Boolean(noteTargetInvoice), () => setNoteTargetInvoice(null));
  useRegisterBackDismiss(showMultiReceiptModal, () => setShowMultiReceiptModal(false));
  useRegisterBackDismiss(Boolean(invoiceToCancel), () => setInvoiceToCancel(null));
  useRegisterBackDismiss(Boolean(invoiceToDelete), () => setInvoiceToDelete(null));

  // Auto-open requested invoice (e.g. freshly generated from quotation)
  useEffect(() => {
    if (initialSelectedInvoiceId) {
      const target = invoices.find((inv) => inv.id === initialSelectedInvoiceId);
      if (target) {
        setSelectedInvoice(target);
        setOpenInEditMode(false);
        if (onClearInitialSelectedInvoice) {
          onClearInitialSelectedInvoice();
        }
      }
    }
  }, [initialSelectedInvoiceId, invoices, onClearInitialSelectedInvoice]);

  useEffect(() => {
    if (externalSearchQuery !== undefined) {
      setSearchQuery(externalSearchQuery);
    }
  }, [externalSearchQuery]);

  // Quick payment recording state from table
  const [quickPayInvoice, setQuickPayInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMode, setPayMode] = useState<PaymentMode>('UPI');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  // Keep selected invoice synced if it gets updated in parent state
  const activeModalInvoice = selectedInvoice
    ? invoices.find((inv) => inv.id === selectedInvoice.id) || selectedInvoice
    : null;

  // Filter & Search logic
  const filteredInvoices = invoices.filter((inv) => {
    const matchesStatus = statusFilter === 'all' || inv.status === statusFilter;
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      inv.invoiceNumber.toLowerCase().includes(q) ||
      (inv.quoteNumber && inv.quoteNumber.toLowerCase().includes(q)) ||
      inv.customer.name.toLowerCase().includes(q) ||
      (inv.customer.companyName && inv.customer.companyName.toLowerCase().includes(q)) ||
      (inv.customer.gstin && inv.customer.gstin.toLowerCase().includes(q)) ||
      inv.customer.mobile.includes(q);

    return matchesStatus && matchesSearch;
  });

  const activeInvoices = invoices.filter((i) => i.status !== 'cancelled' && i.status !== 'draft');
  const totalInvoiced = activeInvoices.reduce((acc, inv) => acc + inv.totalAmount, 0);
  const totalReceived = activeInvoices.reduce((acc, inv) => acc + inv.advanceReceived, 0);
  const totalBalanceDue = activeInvoices.reduce((acc, inv) => acc + inv.balanceDue, 0);

  const handleOpenRecordPayment = (inv: Invoice, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setQuickPayInvoice(inv);
    setPayAmount(roundCurrency(inv.balanceDue));
    setPayRef('');
    setPayNotes('');
  };

  const handleSubmitQuickPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPayInvoice) return;
    const cleanAmount = roundCurrency(payAmount);
    const maxPayable = roundCurrency(quickPayInvoice.balanceDue);
    if (cleanAmount <= 0 || cleanAmount > maxPayable) return;

    const newPay: PaymentRecord = {
      id: `pay-${Date.now()}`,
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      amount: cleanAmount,
      mode: payMode,
      refNo: payRef || `REF-${Math.floor(Math.random() * 90000 + 10000)}`,
      notes: payNotes || 'Payment received against invoice',
    };

    onAddPayment(quickPayInvoice.id, newPay);
    setQuickPayInvoice(null);
  };

  const handleQuickPrint = (inv: Invoice, e: React.MouseEvent) => {
    e.stopPropagation();
    const html = generateInvoicePrintHtml(inv, businessProfile, undefined, { gstRate, hsnCode, declaration });
    printDocument(
      html,
      buildDocumentFilename(inv.customer.companyName || inv.customer.name, inv.invoiceNumber)
    );
  };

  const handleRowClick = (inv: Invoice) => {
    setSelectedInvoice(inv);
    setOpenInEditMode(false);
  };

  return (
    <div className="max-w-[1520px] w-full mx-auto p-4 sm:p-6 flex flex-col gap-5 sm:gap-6">
      {/* Header with Title and Create Button */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              {paymentsMode ? t('invoices.paymentsTitle') : t('invoices.title')}
            </h2>
            <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
              {invoices.length} {t('invoices.totalBadge')}
            </span>
          </div>
          <p className="text-xs text-slate-500 font-medium">
            {paymentsMode ? t('invoices.paymentsSubtitle') : t('invoices.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowMultiReceiptModal(true)}
            className="h-10 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
            type="button"
            title="Allocate one lump-sum receipt across multiple open invoices or log a GSTR-1 Table 11 Service Advance"
          >
            <Layers className="w-4 h-4" />
            <span>{t('invoices.multiReceipt')}</span>
          </button>
          {onOpenCreateInvoice && (
            <button
              onClick={onOpenCreateInvoice}
              className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 transition-colors shadow-md shadow-blue-600/20 cursor-pointer"
              type="button"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>{t('invoices.newBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{t('invoices.kpiTotalBilled')}</span>
          <span className="font-mono text-2xl font-bold text-slate-900 mt-1">{formatINR(totalInvoiced)}</span>
          <span className="text-[11px] text-slate-500 mt-1">{invoices.length} {t('invoices.kpiTotalBilledSub')}</span>
        </div>

        <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col">
          <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider">{t('invoices.kpiCollected')}</span>
          <span className="font-mono text-2xl font-bold text-emerald-700 mt-1">{formatINR(totalReceived)}</span>
          <span className="text-[11px] text-emerald-800 font-semibold mt-1">
            {((totalReceived / (totalInvoiced || 1)) * 100).toFixed(0)}% {t('invoices.kpiCollectionRate')}
          </span>
        </div>

        <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col">
          <span className="text-xs font-bold text-amber-800 uppercase tracking-wider">{t('invoices.kpiBalanceDue')}</span>
          <span className="font-mono text-2xl font-bold text-amber-700 mt-1">{formatINR(totalBalanceDue)}</span>
          <span className="text-[11px] text-slate-500 mt-1">{t('invoices.kpiBalanceDueSub')}</span>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-0 w-full sm:min-w-[240px]">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            aria-label="Search invoices by number, customer, GSTIN, or phone"
            placeholder={t('invoices.searchPlaceholder')}
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600 bg-slate-50 focus:bg-white transition-all"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {/* Status Filters */}
        <div className="flex flex-wrap items-center gap-1 max-w-full">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wide mr-1.5 hidden sm:inline">
            {t('invoices.statusLabel')}
          </span>
          {[
            { id: 'all', label: t('invoices.statusAll') },
            { id: 'draft', label: t('invoices.statusDrafts') },
            { id: 'pending', label: t('invoices.statusPending') },
            { id: 'partially_paid', label: t('invoices.statusPartial') },
            { id: 'paid', label: t('invoices.statusPaid') },
            { id: 'cancelled', label: t('invoices.statusCancelled') },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id as any)}
              className={`h-8 px-3 rounded-lg text-xs font-bold transition-all ${
                statusFilter === tab.id
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
              }`}
              type="button"
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Invoices Master List (Mobile Cards + Desktop Table) */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200">
        {filteredInvoices.length > 0 ? (
          <>
            {/* Mobile Card View */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredInvoices.map((inv, idx) => {
                const statusColors: Record<string, string> = {
                  draft: 'bg-slate-200 text-slate-800 font-bold border border-slate-300',
                  paid: 'bg-emerald-100 text-emerald-800 font-bold border border-emerald-200',
                  partially_paid: 'bg-amber-100 text-amber-800 font-bold border border-amber-200',
                  pending: 'bg-red-100 text-red-800 font-bold border border-red-200',
                  cancelled: 'bg-rose-100 text-rose-700 font-bold border border-rose-300 line-through',
                };
                const rowLock = isInvoiceEditLocked(inv, invoiceSettings, businessProfile);

                return (
                  <div
                    key={inv.id}
                    onClick={() => handleRowClick(inv)}
                    className="p-4 flex flex-col gap-3 hover:bg-blue-50/30 cursor-pointer transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-blue-700 text-sm">{inv.invoiceNumber}</span>
                          {inv.quoteNumber && (
                            <span className="text-[10px] font-mono text-slate-400">Ref: {inv.quoteNumber}</span>
                          )}
                        </div>
                        <div className="font-bold text-slate-900 text-sm truncate mt-0.5">
                          {inv.customer.companyName || inv.customer.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          {inv.customer.mobile} {inv.customer.gstin ? `• ${inv.customer.gstin}` : ''}
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10.5px] uppercase font-mono shrink-0 ${
                          statusColors[inv.status] || 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {inv.status.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-lg p-2.5 border border-slate-100 text-[11px]">
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-semibold">{t('invoices.cardTotal')}</span>
                        <span className="font-mono font-bold text-slate-900">{formatINR(inv.totalAmount)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-semibold">{t('invoices.cardReceived')}</span>
                        <span className="font-mono font-semibold text-emerald-700">{formatINR(inv.advanceReceived)}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-400 block text-[10px] uppercase font-semibold">{t('invoices.cardBalance')}</span>
                        <span className="font-mono font-bold text-amber-700">{formatINR(inv.balanceDue)}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                      <span>{t('invoices.issuedPrefix')} {inv.date}</span>
                      <span>{t('invoices.duePrefix')} {inv.dueDate}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1.5 relative" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => {
                          setSelectedInvoice(inv);
                          setOpenInEditMode(false);
                        }}
                        className="min-h-[40px] px-3.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                        type="button"
                      >
                        <Eye className="w-4 h-4" />
                        <span>{t('invoices.btnOpen')}</span>
                      </button>
                      {inv.balanceDue > 0 ? (
                        <button
                          onClick={(e) => handleOpenRecordPayment(inv, e)}
                          className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors cursor-pointer"
                          type="button"
                        >
                          {t('invoices.btnPay')}
                        </button>
                      ) : !rowLock.locked ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (onEditInvoice) {
                              onEditInvoice(inv);
                            } else {
                              setSelectedInvoice(inv);
                              setOpenInEditMode(true);
                            }
                          }}
                          className="min-h-[40px] px-3.5 rounded-xl text-slate-700 bg-slate-100 hover:text-blue-700 hover:bg-blue-50 font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          type="button"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>{t('invoices.btnEdit')}</span>
                        </button>
                      ) : (
                        <span
                          className="min-h-[40px] px-2.5 inline-flex items-center gap-1 text-amber-700 bg-amber-50 rounded-xl text-[11px] font-bold"
                          title={rowLock.reason || 'Locked by CA Audit Policy'}
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>{t('invoices.btnLocked')}</span>
                        </span>
                      )}
                      <button
                        onClick={(e) => handleQuickPrint(inv, e)}
                        className="min-h-[40px] px-3.5 rounded-xl text-slate-700 bg-slate-100 hover:text-blue-700 hover:bg-blue-50 font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        title="Print / Save Tax Invoice"
                        aria-label={`Print ${inv.invoiceNumber}`}
                        type="button"
                      >
                        <Printer className="w-4 h-4" />
                        <span>{t('invoices.btnPdf')}</span>
                      </button>

                      <div className="ml-auto relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuInvoiceId((prev) => (prev === inv.id ? null : inv.id));
                          }}
                          aria-label={`More actions for ${inv.invoiceNumber}`}
                          aria-expanded={openMenuInvoiceId === inv.id}
                          className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                          <span>{t('common.more')}</span>
                        </button>

                        {openMenuInvoiceId === inv.id && (
                          <>
                            <div
                              className="fixed inset-0 z-20"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuInvoiceId(null);
                              }}
                              aria-hidden="true"
                            />
                            <div
                              className={`absolute right-0 ${
                                idx === 0 ? 'top-full mt-1.5' : 'bottom-full mb-1.5'
                              } w-52 max-h-[65vh] overflow-y-auto rounded-xl bg-white border border-slate-200 shadow-xl py-1.5 z-30 flex flex-col`}
                            >
                            {!rowLock.locked && inv.balanceDue > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuInvoiceId(null);
                                  if (onEditInvoice) {
                                    onEditInvoice(inv);
                                  } else {
                                    setSelectedInvoice(inv);
                                    setOpenInEditMode(true);
                                  }
                                }}
                                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-blue-700 hover:bg-blue-50 flex items-center gap-2.5 cursor-pointer"
                              >
                                <Edit2 className="w-4 h-4 shrink-0" />
                                <span>{t('invoices.menuEdit')}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuInvoiceId(null);
                                setEwayTargetInvoice(inv);
                              }}
                              className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                            >
                              <Truck className="w-4 h-4 shrink-0" />
                              <span>{inv.eWayBillNumber ? t('invoices.menuViewEwb') : t('invoices.menuGenEwb')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuInvoiceId(null);
                                onDuplicateInvoice(inv);
                              }}
                              className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                            >
                              <Copy className="w-4 h-4 shrink-0" />
                              <span>{t('invoices.menuDuplicate')}</span>
                            </button>
                            {onAddNote && inv.status !== 'draft' && inv.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuInvoiceId(null);
                                  setNoteTargetInvoice(inv);
                                }}
                                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-amber-700 hover:bg-amber-50 flex items-center gap-2.5 cursor-pointer"
                              >
                                <FileMinus className="w-4 h-4 shrink-0" />
                                <span>{t('invoices.menuNote')}</span>
                              </button>
                            )}
                            {onCancelInvoice && inv.status !== 'draft' && inv.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuInvoiceId(null);
                                  setInvoiceToCancel(inv);
                                  setCancelReasonText('');
                                }}
                                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-orange-700 hover:bg-orange-50 flex items-center gap-2.5 cursor-pointer"
                              >
                                <Ban className="w-4 h-4 shrink-0" />
                                <span>{t('invoices.menuCancel')}</span>
                              </button>
                            )}
                            {(!rowLock.locked || inv.status === 'draft' || inv.isDraft) && (
                              <>
                                <div className="my-1 border-t border-slate-100" />
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenMenuInvoiceId(null);
                                    setInvoiceToDelete(inv);
                                  }}
                                  className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-red-600 hover:bg-red-50 flex items-center gap-2.5 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4 shrink-0" />
                                  <span>{t('invoices.menuDelete')}</span>
                                </button>
                              </>
                            )}
                          </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto rounded-xl">
              <table className="w-full min-w-[940px] text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-semibold uppercase text-[11px] border-b border-slate-200">
                <th className="py-3 px-4">{t('invoices.colInvoiceNo')}</th>
                <th className="py-3 px-4">{t('invoices.colCustomerProject')}</th>
                <th className="py-3 px-4">{t('invoices.colIssueDate')}</th>
                <th className="py-3 px-4 text-right">{t('invoices.colTotal')}</th>
                <th className="py-3 px-4 text-right">{t('invoices.colAdvance')}</th>
                <th className="py-3 px-4 text-right">{t('invoices.colBalance')}</th>
                <th className="py-3 px-4 text-center">{t('invoices.colStatus')}</th>
                <th className="py-3 px-4 text-center">{t('invoices.colActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredInvoices.map((inv) => {
                const statusColors: Record<string, string> = {
                  draft: 'bg-slate-200 text-slate-800 font-bold border border-slate-300',
                  paid: 'bg-emerald-100 text-emerald-800 font-bold border border-emerald-200',
                  partially_paid: 'bg-amber-100 text-amber-800 font-bold border border-amber-200',
                  pending: 'bg-red-100 text-red-800 font-bold border border-red-200',
                  cancelled: 'bg-rose-100 text-rose-700 font-bold border border-rose-300 line-through',
                };

                return (
                  <tr
                    key={inv.id}
                    onClick={() => handleRowClick(inv)}
                    className="hover:bg-blue-50/50 cursor-pointer transition-colors group"
                  >
                    <td className="py-3.5 px-4 font-mono font-bold text-blue-700">
                      <div className="flex items-center gap-1.5">
                        <span>{inv.invoiceNumber}</span>
                        <Eye className="w-3.5 h-3.5 text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>
                      {inv.quoteNumber && (
                        <span className="text-[10px] text-slate-400 font-normal block">
                          Ref: {inv.quoteNumber}
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex flex-col">
                        <span className="font-bold text-slate-900">
                          {inv.customer.companyName || inv.customer.name}
                        </span>
                        {inv.customer.companyName && (
                          <span className="text-[11px] text-slate-500 font-medium">
                            {inv.customer.name}
                          </span>
                        )}
                        <span className="text-[10.5px] text-slate-400 font-mono">
                          {inv.customer.mobile} {inv.customer.gstin ? `• GST: ${inv.customer.gstin}` : ''}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                      <div>{inv.date}</div>
                      <span className="text-[10.5px] text-slate-400 font-normal">
                        Due: {inv.dueDate}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
                      {formatINR(inv.totalAmount)}
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-emerald-700">
                      {formatINR(inv.advanceReceived)}
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono font-bold text-amber-700">
                      {formatINR(inv.balanceDue)}
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10.5px] uppercase font-mono ${
                          statusColors[inv.status] || 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {inv.status.replace('_', ' ')}
                      </span>
                    </td>

                    {/* Actions Column */}
                    <td className="py-3.5 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        {/* Open Button */}
                        <button
                          onClick={() => {
                            setSelectedInvoice(inv);
                            setOpenInEditMode(false);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-[11px] transition-colors flex items-center gap-1"
                          type="button"
                          title="Open Invoice in detail"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Open</span>
                        </button>

                        {/* Edit Invoice Button */}
                        {(() => {
                          const rowLock = isInvoiceEditLocked(inv, invoiceSettings, businessProfile);
                          if (rowLock.locked) {
                            return (
                              <span
                                className="w-7 h-7 flex items-center justify-center text-amber-500 rounded-lg"
                                title={rowLock.reason || 'Locked by CA Audit Policy'}
                              >
                                <Lock className="w-3.5 h-3.5" />
                              </span>
                            );
                          }
                          return (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                if (onEditInvoice) {
                                  onEditInvoice(inv);
                                } else {
                                  setSelectedInvoice(inv);
                                  setOpenInEditMode(true);
                                }
                              }}
                              className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                              type="button"
                              title="Edit Invoice"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          );
                        })()}

                        {/* Record Payment quick action */}
                        {inv.balanceDue > 0 ? (
                          <button
                            onClick={(e) => handleOpenRecordPayment(inv, e)}
                            className="w-12 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[11px] transition-colors text-center"
                            type="button"
                            title="Record Payment"
                          >
                            + Pay
                          </button>
                        ) : (
                          <span className="w-12 inline-block" aria-hidden="true" />
                        )}

                        {/* Duplicate */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onDuplicateInvoice(inv);
                          }}
                          className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                          title="Duplicate Invoice"
                          type="button"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>

                        {/* Generate / Manage E-Way Bill */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setEwayTargetInvoice(inv);
                          }}
                          className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors ${
                            inv.eWayBillNumber
                              ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                              : inv.totalAmount > 50000
                              ? 'text-amber-700 bg-amber-50 hover:bg-amber-100'
                              : 'text-slate-400 hover:text-blue-700 hover:bg-blue-50'
                          }`}
                          title={
                            inv.eWayBillNumber
                              ? `E-Way Bill: ${inv.eWayBillNumber}`
                              : 'Generate / Attach E-Way Bill'
                          }
                          type="button"
                        >
                          <Truck className="w-3.5 h-3.5" />
                        </button>

                        {/* Quick Print */}
                        <button
                          onClick={(e) => handleQuickPrint(inv, e)}
                          className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
                          title="Print / Save Tax Invoice"
                          type="button"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>

                        {/* Issue Credit / Debit Note */}
                        {onAddNote && inv.status !== 'draft' && inv.status !== 'cancelled' && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setNoteTargetInvoice(inv);
                            }}
                            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
                            title="Issue Credit / Debit Note"
                            type="button"
                          >
                            <FileMinus className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* Cancel Invoice (Preserves serial for GST audit) */}
                        {onCancelInvoice && inv.status !== 'draft' && inv.status !== 'cancelled' && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setInvoiceToCancel(inv);
                              setCancelReasonText('');
                            }}
                            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-orange-700 hover:bg-orange-50 rounded-lg transition-colors"
                            title="Cancel Invoice (Audit-safe with reason)"
                            type="button"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* Delete (disabled on Strict CA Lock for non-draft bills) */}
                        {(!isInvoiceEditLocked(inv, invoiceSettings, businessProfile).locked || inv.status === 'draft' || inv.isDraft) && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setInvoiceToDelete(inv);
                            }}
                            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Delete Invoice"
                            type="button"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="p-12 text-center flex flex-col items-center justify-center gap-3">
            <FileText className="w-10 h-10 text-slate-300" />
            <span className="text-sm font-bold text-slate-700">{t('invoices.emptyTitle')}</span>
            <p className="text-xs text-slate-500 max-w-sm">
              {searchQuery
                ? `No invoices match "${searchQuery}". Try searching with a different term.`
                : t('invoices.emptyFreshHint')}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
              {(searchQuery || statusFilter !== 'all') && (
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                  }}
                  className="h-9 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
                  type="button"
                >
                  {t('invoices.clearFilters')}
                </button>
              )}
              {onOpenCreateInvoice && (
                <button
                  onClick={onOpenCreateInvoice}
                  className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
                  type="button"
                >
                  + {t('invoices.newBtn')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Issued Credit & Debit Notes Registry */}
      {notes.length > 0 && (
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileMinus className="w-4 h-4 text-amber-600" />
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                Credit &amp; Debit Notes ({notes.length})
              </h3>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/70 text-slate-600 font-semibold uppercase text-[10.5px] border-b border-slate-200">
                  <th className="py-2.5 px-4">Note #</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Ref Invoice #</th>
                  <th className="py-2.5 px-3">Customer &amp; Reason</th>
                  <th className="py-2.5 px-3 text-right">Taxable</th>
                  <th className="py-2.5 px-3 text-right">GST</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {notes.map((n) => (
                  <tr key={n.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-bold text-slate-900">{n.noteNumber}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          n.type === 'credit'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {n.type} Note
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">{n.noteDate}</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-blue-700">{n.originalInvoiceNumber}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-800">{n.customerName}</div>
                      <div className="text-[11px] text-slate-500">{n.reason}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">{formatINR(n.taxableAmount)}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{formatINR(n.cgst + n.sgst + n.igst)}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                      {formatINR(n.totalAmount)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            printDocument(
                              generateCreditDebitNoteHtml(n, businessProfile),
                              `${n.noteNumber}.html`
                            )
                          }
                          className="p-1 text-slate-400 hover:text-blue-700"
                          title="Print Note"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {onDeleteNote && (
                          <button
                            type="button"
                            onClick={() => onDeleteNote(n.id)}
                            className="p-1 text-slate-400 hover:text-red-600"
                            title="Delete Note"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Multi-Invoice Receipt & Advance Voucher Modal (A6) */}
      <RecordPaymentModal
        isOpen={showMultiReceiptModal}
        onClose={() => setShowMultiReceiptModal(false)}
        invoices={invoices}
        customers={customers}
        receipts={receipts}
        businessProfile={businessProfile}
        invoiceSettings={invoiceSettings}
        onAddPayment={onAddPayment}
        onAddCustomerReceipt={onAddCustomerReceipt}
        initialMode="multi"
      />

      {/* Full Detail & Management Modal when an invoice is opened */}
      {activeModalInvoice && (
        <InvoiceDetailModal
          isOpen={true}
          orgId={orgId}
          invoice={activeModalInvoice}
          businessProfile={businessProfile}
          workspaceMode={workspaceMode}
          onClose={() => {
            setSelectedInvoice(null);
            setOpenInEditMode(false);
          }}
          onUpdateInvoice={(updated) => {
            setSelectedInvoice(updated);
            onUpdateInvoice(updated);
          }}
          onCancelInvoice={onCancelInvoice}
          onDeleteInvoice={onDeleteInvoice}
          onAddPayment={onAddPayment}
          onDeletePayment={onDeletePayment}
          onDuplicateInvoice={onDuplicateInvoice}
          onOpenCreateNote={
            onAddNote
              ? (inv) => {
                  setSelectedInvoice(null);
                  setNoteTargetInvoice(inv);
                }
              : undefined
          }
          invoiceSettings={invoiceSettings}
          onEditInvoice={
            onEditInvoice
              ? (inv) => {
                  setSelectedInvoice(null);
                  setOpenInEditMode(false);
                  onEditInvoice(inv);
                }
              : undefined
          }
          initialEditMode={openInEditMode}
          gstRate={gstRate}
          hsnCode={hsnCode}
          declaration={declaration}
        />
      )}

      {/* Credit / Debit Note Creation Modal */}
      {noteTargetInvoice && onAddNote && (
        <CreateNoteModal
          isOpen={true}
          invoice={noteTargetInvoice}
          existingNotes={notes}
          businessProfile={businessProfile}
          invoiceSettings={invoiceSettings}
          onClose={() => setNoteTargetInvoice(null)}
          onSaveNote={onAddNote}
        />
      )}

      {/* Cancel Invoice with Reason Modal */}
      {invoiceToCancel && onCancelInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-orange-100 text-orange-700 flex items-center justify-center shrink-0">
                <Ban className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Cancel Invoice (Audit-Preserving)</h3>
                <span className="text-xs text-slate-500 font-mono">{invoiceToCancel.invoiceNumber}</span>
              </div>
            </div>
            <p className="text-xs text-slate-600">
              Cancelling retains the serial number in your GSTR-1 register with zero liability instead of deleting it.
            </p>
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Cancellation Reason *</label>
              <input
                type="text"
                placeholder="e.g. Order cancelled by customer / Typo before dispatch"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs text-slate-900"
                value={cancelReasonText}
                onChange={(e) => setCancelReasonText(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setInvoiceToCancel(null)}
                className="h-9 px-4 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Keep Invoice
              </button>
              <button
                type="button"
                disabled={!cancelReasonText.trim()}
                onClick={() => {
                  onCancelInvoice(invoiceToCancel.id, cancelReasonText);
                  setInvoiceToCancel(null);
                }}
                className="h-9 px-4 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white font-bold text-xs cursor-pointer"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal from Table */}
      {ewayTargetInvoice && (
        <GenerateEWayBillModal
          isOpen={true}
          orgId={orgId}
          invoice={invoices.find((i) => i.id === ewayTargetInvoice.id) || ewayTargetInvoice}
          businessProfile={businessProfile}
          invoiceSettings={invoiceSettings}
          onClose={() => setEwayTargetInvoice(null)}
          onSaveInvoice={(updated) => {
            onUpdateInvoice(updated);
            setEwayTargetInvoice(updated);
          }}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(invoiceToDelete)}
        onClose={() => setInvoiceToDelete(null)}
        onConfirm={() => {
          if (invoiceToDelete) {
            onDeleteInvoice(invoiceToDelete.id);
            setInvoiceToDelete(null);
          }
        }}
        title={t('invoices.deleteTitle')}
        message={
          invoiceToDelete
            ? `Are you sure you want to delete tax invoice ${invoiceToDelete.invoiceNumber} for ${invoiceToDelete.customer.companyName || invoiceToDelete.customer.name}? All recorded payments (${invoiceToDelete.payments.length}) will also be removed.`
            : ''
        }
        confirmLabel={t('invoices.deleteConfirmLabel')}
        cancelLabel={t('common.cancel')}
        tone="danger"
      />

      {/* Quick Record Payment Modal from Table */}
      {quickPayInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden flex flex-col">
            <div className="p-4 sm:p-5 flex items-center justify-between border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-blue-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Record Client Payment</h3>
                  <span className="font-mono text-xs text-blue-700 font-semibold">{quickPayInvoice.invoiceNumber}</span>
                </div>
              </div>
              <button
                onClick={() => setQuickPayInvoice(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
                type="button"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitQuickPayment} className="p-5 flex flex-col gap-4 text-xs">
              <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-200/60 flex justify-between items-center">
                <span className="text-slate-700 font-medium">Outstanding Balance Due:</span>
                <span className="font-mono text-base font-bold text-amber-800">
                  {formatINR(roundCurrency(quickPayInvoice.balanceDue))}
                </span>
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">Payment Amount Received (₹) *</label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  max={roundCurrency(quickPayInvoice.balanceDue)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  value={payAmount || ''}
                  onChange={(e) => setPayAmount(parseFloat(e.target.value) || 0)}
                />
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">Payment Mode *</label>
                <div className="grid grid-cols-5 gap-1.5">
                  {(['UPI', 'NEFT', 'Cash', 'Cheque', 'Card'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPayMode(mode)}
                      className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        payMode === mode
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">Transaction Ref / UTR / Cheque No.</label>
                <input
                  type="text"
                  placeholder="e.g. UPI893710283 or HDFC2910"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                />
              </div>

              <div>
                <label className="font-bold text-slate-800 block mb-1">Notes / Receipt Remarks</label>
                <input
                  type="text"
                  placeholder="e.g. 50% Advance received for living room windows"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full h-10 rounded-xl bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-emerald-700 transition-colors shadow-md"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Confirm &amp; Issue Receipt</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
