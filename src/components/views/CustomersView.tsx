import React, { useState, useEffect, useRef } from 'react';
import { CrmLead, Customer, CustomerType, Invoice, LEAD_STAGES, LeadStage, PROJECT_TAGS, ProjectTag, Quotation } from '../../types';
import { PROJECT_TAG_STYLES } from '../../utils/phase2WorkshopDocs';
import { CustomerDetailModal } from '../modals/CustomerDetailModal';
import { formatINR } from '../../utils/calculations';
import { sanitizePhoneInput, validateIndianMobile } from '../../utils/phoneValidation';
import { findDuplicateCustomer } from '../../utils/customerDedup';
import { focusInvalidField } from '../../utils/formFocus';
import { DuplicateCustomerAlert } from '../common/DuplicateCustomerAlert';
import { ErrorAlert } from '../common/ErrorAlert';
import { PLACE_OF_SUPPLY_OPTIONS } from '../../utils/gstLookup';
import {
  buildLeadWhatsAppUrl,
  getLeadStageCounts,
  isLeadFollowUpDue,
  todayIsoDate,
} from '../../utils/leadPipeline';
import { useLanguage } from '../../context/LanguageContext';
import { useRegisterBackDismiss } from '../../utils/backNavigation';
import {
  Search,
  UserPlus,
  Phone,
  MapPin,
  Building,
  Mail,
  Edit2,
  Trash2,
  Eye,
  ArrowRight,
  FileText,
  CreditCard,
  AlertCircle,
  MessageSquare,
  CalendarClock,
  Users,
  Target,
} from 'lucide-react';

interface CustomersViewProps {
  customers: Customer[];
  leads?: CrmLead[];
  shopName?: string;
  searchQuery?: string;
  quotations?: Quotation[];
  invoices?: Invoice[];
  onAddNewCustomer: (customer: Customer) => void;
  onUpdateCustomer?: (customer: Customer) => void;
  onDeleteCustomer?: (customerId: string) => void;
  onAddLead?: (lead: CrmLead) => void;
  onUpdateLead?: (lead: CrmLead) => void;
  onDeleteLead?: (leadId: string) => void;
  onStartQuoteForLead?: (lead: CrmLead) => void;
  onSelectCustomerForQuote: (customer: Customer) => void;
  onOpenQuote?: (quote: Quotation) => void;
  onOpenInvoice?: (invoice: Invoice) => void;
  gstRate?: number;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  customers,
  leads = [],
  shopName = 'uPVC Craft Pro',
  searchQuery,
  quotations = [],
  invoices = [],
  onAddNewCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
  onAddLead,
  onUpdateLead,
  onDeleteLead,
  onStartQuoteForLead,
  onSelectCustomerForQuote,
  onOpenQuote,
  onOpenInvoice,
  gstRate = 18,
}) => {
  const { language, t } = useLanguage();
  const [activeSubTab, setActiveSubTab] = useState<'customers' | 'leads'>('customers');
  const [searchTerm, setSearchTerm] = useState(searchQuery || '');
  const [isAdding, setIsAdding] = useState(false);

  // Lead Pipeline state
  const [leadStageFilter, setLeadStageFilter] = useState<'all' | LeadStage>('all');
  const [leadTagFilter, setLeadTagFilter] = useState<'all' | ProjectTag>('all');
  const [isAddingLead, setIsAddingLead] = useState(false);
  const [editingLeadId, setEditingLeadId] = useState<string | null>(null);
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadSiteArea, setLeadSiteArea] = useState('');
  const [leadSqFt, setLeadSqFt] = useState('');
  const [leadStage, setLeadStage] = useState<LeadStage>('New Enquiry');
  const [leadFollowUpDate, setLeadFollowUpDate] = useState(() => todayIsoDate());
  const [leadNotes, setLeadNotes] = useState('');

  // Modals state
  const [modalCustomer, setModalCustomer] = useState<Customer | null>(null);
  const [modalEditMode, setModalEditMode] = useState(false);
  const [customerToDelete, setCustomerToDelete] = useState<Customer | null>(null);
  const [customerFormError, setCustomerFormError] = useState<string | null>(null);
  const [leadFormError, setLeadFormError] = useState<string | null>(null);
  const [customerFormSubmitted, setCustomerFormSubmitted] = useState(false);
  const [leadFormSubmitted, setLeadFormSubmitted] = useState(false);
  const leadNameInputRef = useRef<HTMLInputElement>(null);
  const leadPhoneInputRef = useRef<HTMLInputElement>(null);
  const customerNameInputRef = useRef<HTMLInputElement>(null);
  const customerMobileInputRef = useRef<HTMLInputElement>(null);

  useRegisterBackDismiss(isAdding, () => setIsAdding(false));
  useRegisterBackDismiss(isAddingLead, () => setIsAddingLead(false));
  useRegisterBackDismiss(Boolean(modalCustomer), () => setModalCustomer(null));
  useRegisterBackDismiss(Boolean(customerToDelete), () => setCustomerToDelete(null));

  useEffect(() => {
    if (searchQuery !== undefined) {
      setSearchTerm(searchQuery);
    }
  }, [searchQuery]);

  // Quick Add Form state
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [gstin, setGstin] = useState('');
  const [customerType, setCustomerType] = useState<CustomerType>('unregistered');
  const [openingBalance, setOpeningBalance] = useState('');
  const [creditLimit, setCreditLimit] = useState('');
  const [email, setEmail] = useState('');
  const [allowSharedMobileSave, setAllowSharedMobileSave] = useState(false);

  const duplicateCustomerMatch = React.useMemo(
    () => (isAdding ? findDuplicateCustomer(customers, { name, mobile, gstin }) : null),
    [isAdding, customers, name, mobile, gstin]
  );

  useEffect(() => {
    setAllowSharedMobileSave(false);
    setCustomerFormError(null);
  }, [name, mobile, gstin]);

  const filtered = customers.filter((c) => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return true;
    return (
      c.name.toLowerCase().includes(term) ||
      (c.companyName && c.companyName.toLowerCase().includes(term)) ||
      c.mobile.includes(term) ||
      c.city.toLowerCase().includes(term) ||
      (c.gstin && c.gstin.toLowerCase().includes(term)) ||
      (c.email && c.email.toLowerCase().includes(term))
    );
  });

  const handleSaveNew = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomerFormSubmitted(true);
    if (!name.trim()) {
      setCustomerFormError('Please enter Contact Person Name.');
      focusInvalidField(customerNameInputRef);
      return;
    }
    const mobileCheck = validateIndianMobile(mobile);
    if (!mobileCheck.valid) {
      setCustomerFormError(mobileCheck.error || 'Please enter a valid 10-digit mobile number.');
      focusInvalidField(customerMobileInputRef);
      return;
    }
    const dupMatch = findDuplicateCustomer(customers, { name, mobile: mobileCheck.digits, gstin });
    if (dupMatch?.isExact) {
      setCustomerFormError(`${dupMatch.message} Open the existing customer instead of creating a duplicate.`);
      return;
    }
    if (dupMatch && !dupMatch.isExact && !allowSharedMobileSave) {
      setCustomerFormError('This mobile number already belongs to another customer. Open the existing customer or click "Save Separate Record Anyway" below.');
      return;
    }
    setCustomerFormSubmitted(false);
    setCustomerFormError(null);

    const cleanGstin = gstin.trim().toUpperCase();
    onAddNewCustomer({
      id: `cust-${Date.now()}`,
      name: name.trim(),
      companyName: companyName.trim() || undefined,
      mobile: mobileCheck.digits,
      address: address.trim() || 'Site Address',
      city: city.trim(),
      state: stateName.trim() || undefined,
      gstin: cleanGstin || undefined,
      customerType,
      gstinVerifiedAt: cleanGstin.length === 15 ? new Date().toISOString() : undefined,
      openingBalance: parseFloat(openingBalance) || 0,
      creditLimit: creditLimit.trim() ? parseFloat(creditLimit) || 0 : undefined,
      email: email.trim() || undefined,
    });

    setAllowSharedMobileSave(false);
    setName('');
    setCompanyName('');
    setMobile('');
    setAddress('');
    setCity('');
    setStateName('');
    setGstin('');
    setCustomerType('unregistered');
    setOpeningBalance('');
    setCreditLimit('');
    setEmail('');
    setIsAdding(false);
  };

  const handleOpenDetailModal = (customer: Customer, editMode: boolean = false) => {
    setModalCustomer(customer);
    setModalEditMode(editMode);
  };

  const handleConfirmDelete = () => {
    if (customerToDelete && onDeleteCustomer) {
      onDeleteCustomer(customerToDelete.id);
      setCustomerToDelete(null);
    }
  };

  const resetLeadForm = () => {
    setEditingLeadId(null);
    setLeadName('');
    setLeadPhone('');
    setLeadSiteArea('');
    setLeadSqFt('');
    setLeadStage('New Enquiry');
    setLeadFollowUpDate(todayIsoDate());
    setLeadNotes('');
    setLeadFormError(null);
    setLeadFormSubmitted(false);
    setIsAddingLead(false);
  };

  const handleSaveLead = (e: React.FormEvent) => {
    e.preventDefault();
    setLeadFormSubmitted(true);
    if (!leadName.trim()) {
      setLeadFormError('Please enter Customer Name.');
      focusInvalidField(leadNameInputRef);
      return;
    }
    const phoneCheck = validateIndianMobile(leadPhone);
    if (!phoneCheck.valid) {
      setLeadFormError(phoneCheck.error || 'Please enter a valid 10-digit mobile number.');
      focusInvalidField(leadPhoneInputRef);
      return;
    }
    setLeadFormSubmitted(false);
    setLeadFormError(null);
    const existing = editingLeadId ? leads.find((l) => l.id === editingLeadId) : undefined;
    const payload: CrmLead = {
      id: editingLeadId || `lead-${Date.now()}`,
      customerName: leadName.trim(),
      phone: phoneCheck.digits,
      siteArea: leadSiteArea.trim() || 'Local Site',
      estimatedSqFt: parseFloat(leadSqFt) || 0,
      stage: leadStage,
      nextFollowUpDate: leadFollowUpDate || todayIsoDate(),
      notes: leadNotes.trim() || undefined,
      linkedCustomerId: existing?.linkedCustomerId,
      linkedQuoteId: existing?.linkedQuoteId,
      lastContactedAt: existing?.lastContactedAt,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };
    if (editingLeadId && onUpdateLead) {
      onUpdateLead(payload);
    } else if (onAddLead) {
      onAddLead(payload);
    }
    resetLeadForm();
  };

  const handleEditLeadClick = (lead: CrmLead) => {
    setEditingLeadId(lead.id);
    setLeadName(lead.customerName);
    setLeadPhone(lead.phone);
    setLeadSiteArea(lead.siteArea);
    setLeadSqFt(lead.estimatedSqFt ? String(lead.estimatedSqFt) : '');
    setLeadStage(lead.stage);
    setLeadFollowUpDate(lead.nextFollowUpDate || todayIsoDate());
    setLeadNotes(lead.notes || '');
    setIsAddingLead(true);
  };

  const dueLeadsCount = leads.filter((l) => isLeadFollowUpDue(l)).length;
  const stageCounts = getLeadStageCounts(leads);
  const filteredLeads = leads.filter((lead) => {
    if (leadStageFilter !== 'all' && lead.stage !== leadStageFilter) return false;
    if (leadTagFilter !== 'all' && !(lead.tags && lead.tags.includes(leadTagFilter))) return false;
    const term = searchTerm.toLowerCase().trim();
    if (!term) return true;
    return (
      lead.customerName.toLowerCase().includes(term) ||
      lead.phone.toLowerCase().includes(term) ||
      lead.siteArea.toLowerCase().includes(term) ||
      (lead.notes && lead.notes.toLowerCase().includes(term))
    );
  });

  const stageBadgeClass: Record<LeadStage, string> = {
    'New Enquiry': 'bg-slate-100 text-slate-700 border-slate-300',
    'Site Measured': 'bg-blue-50 text-blue-700 border-blue-200',
    'Quote Sent': 'bg-indigo-50 text-indigo-700 border-indigo-200',
    'Follow-Up Due': 'bg-amber-50 text-amber-800 border-amber-300',
    Won: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Lost: 'bg-rose-50 text-rose-700 border-rose-200',
  };

  return (
    <div className="max-w-[1520px] w-full mx-auto p-4 sm:p-6 flex flex-col gap-5 sm:gap-6">
      {/* Header & Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">{t('customers.crmTitle')}</h2>
          <p className="text-xs text-slate-500 font-medium">
            {t('customers.crmSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setActiveSubTab('customers');
                setIsAddingLead(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                activeSubTab === 'customers'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{t('customers.tabDirectory')} ({customers.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSubTab('leads');
                setIsAdding(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                activeSubTab === 'leads'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Target className="w-3.5 h-3.5" />
              <span>{t('customers.tabLeads')} ({leads.length})</span>
              {dueLeadsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-mono leading-none">
                  {dueLeadsCount}
                </span>
              )}
            </button>
          </div>

          {activeSubTab === 'customers' ? (
            <button
              onClick={() => setIsAdding(!isAdding)}
              className="h-10 px-4 rounded-xl bg-blue-600 text-white font-bold text-xs flex items-center gap-1.5 hover:bg-blue-700 transition-colors shadow-md cursor-pointer"
              type="button"
            >
              <UserPlus className="w-4 h-4" />
              <span>{isAdding ? t('customers.closeForm') : t('customers.newCustomer')}</span>
            </button>
          ) : (
            <button
              onClick={() => (isAddingLead ? resetLeadForm() : setIsAddingLead(true))}
              className="h-10 px-4 rounded-xl bg-emerald-600 text-white font-bold text-xs flex items-center gap-1.5 hover:bg-emerald-700 transition-colors shadow-md cursor-pointer"
              type="button"
            >
              <UserPlus className="w-4 h-4" />
              <span>{isAddingLead ? t('customers.closeLeadForm') : t('customers.newLead')}</span>
            </button>
          )}
        </div>
      </div>

      {activeSubTab === 'leads' ? (
        <div className="flex flex-col gap-4">
          {isAddingLead && (
            <form noValidate onSubmit={handleSaveLead} className="bg-white rounded-xl p-5 border border-emerald-200 shadow-md flex flex-col gap-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h3 className="text-sm font-bold text-emerald-900">
                  {editingLeadId ? t('leads.formTitleEdit') : t('leads.formTitleAdd')}
                </h3>
                <span className="text-xs text-slate-500 font-mono">{t('customers.requiredFields')}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="font-bold text-slate-800 block mb-1">{t('leads.customerName')}</label>
                  <input
                    ref={leadNameInputRef}
                    type="text"
                    placeholder="e.g. Rajesh Verma"
                    className={`w-full h-9 px-3 rounded-lg border text-slate-900 focus:outline-none focus:ring-2 ${
                      leadFormSubmitted && !leadName.trim()
                        ? 'border-red-400 bg-red-50/40 focus:ring-red-500'
                        : 'border-slate-300 focus:ring-emerald-600'
                    }`}
                    value={leadName}
                    onChange={(e) => {
                      setLeadName(e.target.value);
                      if (e.target.value.trim()) setLeadFormError(null);
                    }}
                  />
                  {leadFormSubmitted && !leadName.trim() && (
                    <ErrorAlert variant="inline" message="Please enter Customer Name." />
                  )}
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1">{t('leads.phoneWhatsapp')}</label>
                  {(() => {
                    const liveCheck = validateIndianMobile(leadPhone);
                    const showInvalid = Boolean((leadPhone.trim() || leadFormSubmitted) && !liveCheck.valid);
                    return (
                      <>
                        <div className="relative flex items-center">
                          <span className="absolute left-2.5 font-mono text-[11px] font-bold text-slate-400 select-none pointer-events-none">
                            +91
                          </span>
                          <input
                            ref={leadPhoneInputRef}
                            type="tel"
                            inputMode="numeric"
                            maxLength={16}
                            placeholder="9876543210"
                            className={`w-full h-9 pl-10 pr-3 rounded-lg border font-mono text-slate-900 focus:outline-none focus:ring-2 ${
                              showInvalid ? 'border-red-400 bg-red-50/40 focus:ring-red-500' : 'border-slate-300 focus:ring-emerald-600'
                            }`}
                            value={leadPhone}
                            onChange={(e) => {
                              setLeadPhone(sanitizePhoneInput(e.target.value));
                              setLeadFormError(null);
                            }}
                          />
                        </div>
                        {showInvalid && (
                          <ErrorAlert variant="inline" message={liveCheck.error} />
                        )}
                      </>
                    );
                  })()}
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1">{t('leads.siteArea')}</label>
                  <input
                    type="text"
                    placeholder="e.g. Indirapuram, Ghaziabad"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-900"
                    value={leadSiteArea}
                    onChange={(e) => setLeadSiteArea(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="font-bold text-slate-800 block mb-1">{t('leads.estSqft')}</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.1"
                    placeholder="e.g. 350"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-slate-900"
                    value={leadSqFt}
                    onChange={(e) => setLeadSqFt(e.target.value)}
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1">{t('leads.pipelineStage')}</label>
                  <select
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold"
                    value={leadStage}
                    onChange={(e) => setLeadStage(e.target.value as LeadStage)}
                  >
                    {LEAD_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {t(`leads.stage.${st}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-800 block mb-1">{t('leads.nextFollowUp')}</label>
                  <input
                    type="date"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-slate-900"
                    value={leadFollowUpDate}
                    onChange={(e) => setLeadFollowUpDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="text-xs">
                <label className="font-bold text-slate-800 block mb-1">{t('leads.notes')}</label>
                <input
                  type="text"
                  placeholder="e.g. 4 balcony sliding doors + bathroom ventilators, wants walnut finish"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-900"
                  value={leadNotes}
                  onChange={(e) => setLeadNotes(e.target.value)}
                />
              </div>

              {leadFormError && (
                <ErrorAlert message={leadFormError} onDismiss={() => setLeadFormError(null)} />
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={resetLeadForm}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  {editingLeadId ? t('leads.updateLead') : t('leads.saveLead')}
                </button>
              </div>
            </form>
          )}

          {/* Stage Filter Strip + Search */}
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full max-w-md">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder={t('leads.searchPlaceholder')}
                  className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-300 text-xs text-slate-900 focus:outline-none focus:bg-white focus:ring-1 focus:ring-emerald-600"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <div className="text-xs font-mono text-slate-500 font-semibold">
                {dueLeadsCount > 0 ? `${dueLeadsCount} ${t('leads.followUpDueCount')}` : t('leads.allOnTrack')}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setLeadStageFilter('all')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                  leadStageFilter === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {t('leads.allStages')} ({leads.length})
              </button>
              {LEAD_STAGES.map((stage) => (
                <button
                  key={stage}
                  type="button"
                  onClick={() => setLeadStageFilter(stage)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                    leadStageFilter === stage
                      ? 'bg-blue-600 text-white border-blue-600'
                      : `${stageBadgeClass[stage]} hover:opacity-80`
                  }`}
                >
                  {t(`leads.stage.${stage}`)} ({stageCounts[stage]})
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
              <span className="text-[10.5px] font-bold uppercase text-slate-400 mr-1">Tags:</span>
              <button
                type="button"
                onClick={() => setLeadTagFilter('all')}
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border cursor-pointer ${
                  leadTagFilter === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                All
              </button>
              {PROJECT_TAGS.map((tag) => {
                const active = leadTagFilter === tag;
                const count = leads.filter((l) => l.tags?.includes(tag)).length;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setLeadTagFilter(active ? 'all' : tag)}
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border cursor-pointer ${
                      active ? 'ring-2 ring-blue-500 ' + PROJECT_TAG_STYLES[tag] : PROJECT_TAG_STYLES[tag] + ' opacity-80 hover:opacity-100'
                    }`}
                  >
                    {tag}{count > 0 ? ` (${count})` : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredLeads.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              {t('leads.emptyFiltered')}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredLeads.map((lead) => {
                const isDue = isLeadFollowUpDue(lead);
                return (
                  <div
                    key={lead.id}
                    className={`bg-white rounded-xl p-4 border shadow-xs flex flex-col justify-between gap-3 ${
                      isDue ? 'border-amber-300 ring-1 ring-amber-200/70' : 'border-slate-200'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-slate-900 truncate">{lead.customerName}</h4>
                          <a
                            href={`tel:${lead.phone.replace(/\s+/g, '')}`}
                            className="inline-flex items-center gap-1 text-xs font-mono text-blue-700 hover:underline mt-0.5"
                          >
                            <Phone className="w-3 h-3" />
                            <span>{lead.phone}</span>
                          </a>
                          {(onUpdateLead || (lead.tags && lead.tags.length > 0)) && (
                            <div className="flex flex-wrap items-center gap-1 mt-1.5">
                              {(lead.tags || []).map((tag) => (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() =>
                                    onUpdateLead?.({
                                      ...lead,
                                      tags: (lead.tags || []).filter((x) => x !== tag),
                                    })
                                  }
                                  className={`px-1.5 py-0.2 rounded-full border text-[9.5px] font-bold cursor-pointer ${PROJECT_TAG_STYLES[tag]}`}
                                >
                                  {tag}
                                </button>
                              ))}
                              {onUpdateLead && (
                                <select
                                  aria-label={`Add tag to lead ${lead.customerName}`}
                                  value=""
                                  onChange={(e) => {
                                    const val = e.target.value as ProjectTag;
                                    if (!val) return;
                                    const cur = lead.tags || [];
                                    onUpdateLead({
                                      ...lead,
                                      tags: cur.includes(val) ? cur : [...cur, val],
                                    });
                                  }}
                                  className="h-4 px-1 rounded border border-dashed border-slate-300 bg-white text-[9.5px] text-slate-500 cursor-pointer"
                                >
                                  <option value="">+ Tag</option>
                                  {PROJECT_TAGS.filter((t) => !(lead.tags || []).includes(t)).map((t) => (
                                    <option key={t} value={t}>{t}</option>
                                  ))}
                                </select>
                              )}
                            </div>
                          )}
                        </div>
                        <select
                          aria-label={`Stage for ${lead.customerName}`}
                          value={lead.stage}
                          onChange={(e) =>
                            onUpdateLead?.({ ...lead, stage: e.target.value as LeadStage })
                          }
                          className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                            stageBadgeClass[lead.stage]
                          }`}
                        >
                          {LEAD_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {t(`leads.stage.${st}`)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-400">{t('leads.siteAreaLabel')}</div>
                          <div className="font-semibold text-slate-800 truncate">{lead.siteArea || '—'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-400">{t('leads.estSqftLabel')}</div>
                          <div className="font-mono font-bold text-slate-900">
                            {lead.estimatedSqFt > 0 ? `${lead.estimatedSqFt} ${t('common.sqft')}` : '—'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 font-mono text-slate-600">
                          <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{t('leads.followUpPrefix')} {lead.nextFollowUpDate || t('leads.notSet')}</span>
                        </span>
                        {isDue && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px] border border-amber-300">
                            {t('leads.dueBadge')}
                          </span>
                        )}
                      </div>

                      {lead.notes && <p className="text-[11px] text-slate-600 line-clamp-2">{lead.notes}</p>}
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <a
                        href={buildLeadWhatsAppUrl(lead, shopName, language)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          onUpdateLead?.({ ...lead, lastContactedAt: new Date().toISOString() })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{t('leads.whatsappBtn')}</span>
                      </a>

                      <div className="flex items-center gap-1">
                        {onStartQuoteForLead && (
                          <button
                            type="button"
                            onClick={() => onStartQuoteForLead(lead)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold cursor-pointer"
                            title="Create Quotation for this Lead"
                          >
                            {t('leads.quoteBtn')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleEditLeadClick(lead)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
                          title="Edit Lead"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {onDeleteLead && (
                          <button
                            type="button"
                            onClick={() => onDeleteLead(lead.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Delete Lead"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>

      {/* Quick Add Form Drawer */}
      {isAdding && (
        <form noValidate onSubmit={handleSaveNew} className="bg-white rounded-xl p-5 border border-blue-200 shadow-md flex flex-col gap-4 animate-in fade-in">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="text-sm font-bold text-blue-900">{t('customers.formTitle')}</h3>
            <span className="text-xs text-slate-500 font-mono">{t('customers.requiredFields')}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="font-bold text-slate-800 block mb-1">{t('customers.contactPerson')}</label>
              <input
                ref={customerNameInputRef}
                type="text"
                placeholder="e.g. Amit Sharma"
                className={`w-full h-9 px-3 rounded-lg border font-medium text-slate-900 focus:outline-none focus:ring-2 ${
                  customerFormSubmitted && !name.trim()
                    ? 'border-red-400 bg-red-50/40 focus:ring-red-500'
                    : 'border-slate-300 focus:ring-blue-600'
                }`}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (e.target.value.trim()) setCustomerFormError(null);
                }}
              />
              {customerFormSubmitted && !name.trim() && (
                <ErrorAlert variant="inline" message="Please enter Contact Person Name." />
              )}
            </div>
            <div>
              <label className="font-bold text-slate-800 block mb-1">{t('customers.companyProject')}</label>
              <input
                type="text"
                placeholder="e.g. Sharma Residency"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
              />
            </div>
            <div>
              <label className="font-bold text-slate-800 block mb-1">{t('common.mobile')} *</label>
              {(() => {
                const liveCheck = validateIndianMobile(mobile);
                const showInvalid = Boolean((mobile.trim() || customerFormSubmitted) && !liveCheck.valid);
                return (
                  <>
                    <div className="relative flex items-center">
                      <span className="absolute left-2.5 font-mono text-[11px] font-bold text-slate-400 select-none pointer-events-none">
                        +91
                      </span>
                      <input
                        ref={customerMobileInputRef}
                        type="tel"
                        inputMode="numeric"
                        maxLength={16}
                        placeholder="9820144521"
                        className={`w-full h-9 pl-10 pr-3 rounded-lg border font-mono text-slate-900 focus:outline-none focus:ring-2 ${
                          showInvalid
                            ? 'border-red-400 focus:ring-red-500 bg-red-50/40'
                            : 'border-slate-300 focus:ring-blue-600'
                        }`}
                        value={mobile}
                        onChange={(e) => setMobile(sanitizePhoneInput(e.target.value))}
                      />
                    </div>
                    {showInvalid && (
                      <ErrorAlert variant="inline" message={liveCheck.error} />
                    )}
                  </>
                );
              })()}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="font-bold text-slate-800 block mb-1">{t('customers.cityRegion')}</label>
              <input
                type="text"
                placeholder="Pune"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </div>
            <div>
              <label className="font-bold text-slate-800 block mb-1">{t('customers.billingState')}</label>
              <select
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-medium text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">{t('customers.selectState')}</option>
                {PLACE_OF_SUPPLY_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.state}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-800 block mb-1">{t('customers.taxType')}</label>
              <select
                value={customerType}
                onChange={(e) => setCustomerType(e.target.value as CustomerType)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-semibold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="unregistered">Unregistered / Consumer (B2C)</option>
                <option value="registered">Registered Regular Taxpayer (B2B)</option>
                <option value="composition">Registered Composition Dealer</option>
                <option value="sez">SEZ Unit / Developer (IGST)</option>
                <option value="export">Export Customer (IGST)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="font-bold text-slate-800 block mb-1">{t('customers.optionalGstin')}</label>
              <input
                type="text"
                maxLength={15}
                placeholder="27AABCS1429B1Z"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                value={gstin}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  setGstin(val);
                  if (val.trim().length === 15 && customerType === 'unregistered') {
                    setCustomerType('registered');
                  }
                }}
              />
            </div>
            <div>
              <label className="font-bold text-slate-800 block mb-1">{t('customers.openingBalance')}</label>
              <input
                type="number"
                step="0.01"
                placeholder="0.00"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
              />
            </div>
            <div>
              <label className="font-bold text-slate-800 block mb-1">{t('customers.creditLimit')}</label>
              <input
                type="number"
                min="0"
                placeholder="Optional limit"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
              />
            </div>
            <div>
              <label className="font-bold text-slate-800 block mb-1">{t('common.email')}</label>
              <input
                type="email"
                placeholder="client@gmail.com"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-800 block mb-1 text-xs">{t('customers.siteAddress')}</label>
            <input
              type="text"
              placeholder="Full site location with building & street details"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>

          <DuplicateCustomerAlert
            match={duplicateCustomerMatch}
            useExistingLabel="Open Existing Customer"
            onUseExisting={(existing) => {
              setIsAdding(false);
              setCustomerFormSubmitted(false);
              setCustomerFormError(null);
              handleOpenDetailModal(existing, false);
            }}
            sharedMobileConfirmed={allowSharedMobileSave}
            onConfirmSharedMobile={() => {
              setAllowSharedMobileSave(true);
              setCustomerFormError(null);
            }}
          />

          {customerFormError && (
            <ErrorAlert message={customerFormError} onDismiss={() => setCustomerFormError(null)} />
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setCustomerFormSubmitted(false);
                setCustomerFormError(null);
                setIsAdding(false);
              }}
              className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 shadow-xs"
            >
              {t('customers.saveCustomer')}
            </button>
          </div>
        </form>
      )}

      {/* Search Bar & Counter */}
      <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs flex items-center justify-between gap-4">
        <div className="relative w-full max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder={t('customers.searchPlaceholder')}
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-300 text-xs text-slate-900 focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-600"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <span className="text-xs text-slate-500 font-mono font-semibold shrink-0">
          {filtered.length} {t('customers.accountsCount')}
        </span>
      </div>

      {/* Customer Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((customer) => {
          const quotesCount = quotations.filter(
            (q) => q.customer.id === customer.id || q.customer.mobile === customer.mobile
          ).length;

          const linkedInvoices = invoices.filter(
            (inv) => inv.customer.id === customer.id || inv.customer.mobile === customer.mobile
          );
          const balanceDue = linkedInvoices.reduce((acc, inv) => acc + inv.balanceDue, 0);

          return (
            <div
              key={customer.id}
              className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-4 group"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-slate-900 truncate">
                      {customer.companyName || customer.name}
                    </h4>
                    {customer.companyName && (
                      <p className="text-xs text-slate-600 font-medium truncate">{t('customers.contactPrefix')} {customer.name}</p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    {customer.customerType === 'sez' ? (
                      <span className="font-mono text-[10px] bg-purple-50 text-purple-700 px-2 py-0.5 rounded font-bold border border-purple-200">
                        SEZ
                      </span>
                    ) : customer.customerType === 'export' ? (
                      <span className="font-mono text-[10px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded font-bold border border-indigo-200">
                        EXPORT
                      </span>
                    ) : customer.customerType === 'composition' ? (
                      <span className="font-mono text-[10px] bg-amber-50 text-amber-800 px-2 py-0.5 rounded font-bold border border-amber-200">
                        COMPOSITION
                      </span>
                    ) : customer.gstin ? (
                      <span className="font-mono text-[10px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-bold border border-blue-200">
                        GST REGISTERED
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded font-semibold">
                        UNREGISTERED
                      </span>
                    )}
                    {(customer.deliverySites?.length || 0) > 0 && (
                      <span className="font-mono text-[9.5px] text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                        {customer.deliverySites!.length} {t('customers.sitesLabel')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-mono font-medium">{customer.mobile}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span className="truncate">{customer.address}, {customer.city}</span>
                  </div>
                  {customer.gstin && (
                    <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500">
                      <Building className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>GSTIN: {customer.gstin}</span>
                    </div>
                  )}
                </div>

                {/* Activity & Financial Status Pills */}
                <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono">
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="bg-slate-100 px-2 py-0.5 rounded text-slate-700 font-bold whitespace-nowrap">
                      {quotesCount} {t('customers.quotesBadge')}
                    </span>
                    <span className="bg-slate-100 px-2 py-0.5 rounded text-slate-700 font-bold whitespace-nowrap">
                      {linkedInvoices.length} {t('customers.invoicesBadge')}
                    </span>
                  </div>
                  {balanceDue > 0 && (
                    <span className="text-red-600 font-bold bg-red-50 px-2 py-0.5 rounded border border-red-200 whitespace-nowrap">
                      {t('customers.duePrefix')} {formatINR(balanceDue)}
                    </span>
                  )}
                </div>
              </div>

              {/* Action Buttons Toolbar */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {/* View Details / Profile */}
                  <button
                    onClick={() => handleOpenDetailModal(customer, false)}
                    className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                    title="View Profile & Financial History"
                    aria-label={`View ${customer.companyName || customer.name}`}
                    type="button"
                  >
                    <Eye className="w-4 h-4" />
                  </button>

                  {/* Edit Customer */}
                  <button
                    onClick={() => handleOpenDetailModal(customer, true)}
                    className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                    title="Edit Customer Information"
                    aria-label={`Edit ${customer.companyName || customer.name}`}
                    type="button"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>

                  {/* Delete Customer */}
                  {onDeleteCustomer && (
                    <button
                      onClick={() => setCustomerToDelete(customer)}
                      className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      title="Delete Customer Account"
                      aria-label={`Delete ${customer.companyName || customer.name}`}
                      type="button"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Create Quotation CTA */}
                <button
                  onClick={() => onSelectCustomerForQuote(customer)}
                  className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer"
                  type="button"
                >
                  <span>{t('customers.newQuoteBtn')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Customer Profile / Edit Modal */}
      {modalCustomer && (
        <CustomerDetailModal
          customer={modalCustomer}
          customers={customers}
          isOpen={Boolean(modalCustomer)}
          onClose={() => setModalCustomer(null)}
          quotations={quotations}
          invoices={invoices}
          initialEditMode={modalEditMode}
          onUpdateCustomer={(updated) => {
            if (onUpdateCustomer) onUpdateCustomer(updated);
            setModalCustomer(updated);
          }}
          onDeleteCustomer={(id) => {
            if (onDeleteCustomer) onDeleteCustomer(id);
            setModalCustomer(null);
          }}
          onStartQuoteForCustomer={(cust) => {
            onSelectCustomerForQuote(cust);
            setModalCustomer(null);
          }}
          onOpenQuote={(q) => {
            if (onOpenQuote) onOpenQuote(q);
          }}
          onOpenInvoice={(inv) => {
            if (onOpenInvoice) onOpenInvoice(inv);
          }}
          gstRate={gstRate}
        />
      )}

      {/* Delete Customer Confirmation Modal */}
      {customerToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl p-6 shadow-2xl border border-slate-200 max-w-md w-full flex flex-col gap-4">
            <div className="w-12 h-12 rounded-xl bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>

            <div className="text-center">
              <h3 className="text-base font-bold text-slate-900">{t('customers.deleteTitle')}</h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Are you sure you want to delete <strong>{customerToDelete.name}</strong>
                {customerToDelete.companyName && ` (${customerToDelete.companyName})`}?
                This customer account will be permanently removed from your records.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                onClick={() => setCustomerToDelete(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
                type="button"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors shadow-xs"
                type="button"
              >
                {t('customers.deleteConfirmLabel')}
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
