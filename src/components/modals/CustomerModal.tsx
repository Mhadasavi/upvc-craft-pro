import React, { useState, useRef } from 'react';
import { Customer, CustomerSiteAddress, CustomerType } from '../../types';
import { CustomerSitesEditor } from '../common/CustomerSitesEditor';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { sanitizePhoneInput, validateIndianMobile } from '../../utils/phoneValidation';
import { findDuplicateCustomer } from '../../utils/customerDedup';
import { focusInvalidField } from '../../utils/formFocus';
import { DuplicateCustomerAlert } from '../common/DuplicateCustomerAlert';
import { ErrorAlert } from '../common/ErrorAlert';
import { useBodyScrollLock } from '../../utils/backNavigation';
import {
  lookupGstDetails,
  parseGstinStructure,
  saveCustomGstDetails,
  searchGstDatabase,
  verifyGstinChecksum,
  KNOWN_GST_DATABASE,
  GstCustomerDetails,
  PLACE_OF_SUPPLY_OPTIONS,
} from '../../utils/gstLookup';
import {
  X,
  UserPlus,
  Check,
  Building,
  Phone,
  MapPin,
  Sparkles,
  CheckCircle2,
  Search,
  ShieldCheck,
  Save,
  Info,
  Truck,
  Edit2,
  Trash2,
} from 'lucide-react';

interface CustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  customers: Customer[];
  selectedCustomerId: string;
  onSelectCustomer: (customer: Customer) => void;
  onAddNewCustomer: (customer: Customer) => void;
  onUpdateCustomer?: (customer: Customer) => void;
  onDeleteCustomer?: (customerId: string) => void;
}

export const CustomerModal: React.FC<CustomerModalProps> = ({
  isOpen,
  onClose,
  customers,
  selectedCustomerId,
  onSelectCustomer,
  onAddNewCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
}) => {
  const [tab, setTab] = useState<'select' | 'new' | 'directory'>('select');
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [shippingCity, setShippingCity] = useState('');
  const [sameAsBilling, setSameAsBilling] = useState(true);
  const [gstin, setGstin] = useState('');
  const [customerType, setCustomerType] = useState<CustomerType>('unregistered');
  const [deliverySites, setDeliverySites] = useState<CustomerSiteAddress[]>([]);
  const [openingBalance, setOpeningBalance] = useState<string>('0');
  const [creditLimit, setCreditLimit] = useState<string>('');
  const [paymentTermsDays, setPaymentTermsDays] = useState<string>('14');
  const [saveToGstRegistry, setSaveToGstRegistry] = useState(true);
  const [directorySearch, setDirectorySearch] = useState('');

  // Structured GSTIN decoding info
  const [gstStructure, setGstStructure] = useState<{
    stateCode: string;
    stateName: string;
    pan: string;
    entityTypeDesc: string;
  } | null>(null);

  const [gstFeedback, setGstFeedback] = useState<{
    type: 'success' | 'info';
    message: string;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [allowSharedMobileSave, setAllowSharedMobileSave] = useState(false);

  const duplicateMatch = React.useMemo(
    () =>
      tab === 'new'
        ? findDuplicateCustomer(customers, { name, mobile, gstin }, editingCustomerId || undefined)
        : null,
    [tab, customers, name, mobile, gstin, editingCustomerId]
  );

  React.useEffect(() => {
    setAllowSharedMobileSave(false);
    setFormError(null);
  }, [name, mobile, gstin, editingCustomerId]);

  useBodyScrollLock(isOpen);

  if (!isOpen) return null;

  const handleGstinChange = (enteredGst: string) => {
    const clean = enteredGst.toUpperCase().replace(/[^A-Z0-9]/g, '');
    setGstin(clean);
    if (clean.length === 15 && customerType === 'unregistered') {
      setCustomerType('registered');
    }

    if (clean.length >= 2) {
      const struct = parseGstinStructure(clean);
      if (struct) {
        setGstStructure({
          stateCode: struct.stateCode,
          stateName: struct.stateName,
          pan: struct.pan,
          entityTypeDesc: struct.entityTypeDesc,
        });
        setStateName(struct.stateName);
        if (!city) {
          setCity(struct.defaultCity);
        }
      }
    } else {
      setGstStructure(null);
    }

    const lookup = lookupGstDetails(clean);
    if (lookup) {
      setCompanyName(lookup.companyName);
      setName(lookup.name);
      setAddress(lookup.address);
      setCity(lookup.city);
      setStateName(lookup.state);
      setMobile(sanitizePhoneInput(lookup.mobile));
      setGstFeedback({
        type: 'success',
        message: `Loaded saved GST record: ${lookup.companyName} (${lookup.city}, ${lookup.state})`,
      });
    } else if (clean.length === 15) {
      const checksumOk = verifyGstinChecksum(clean);
      setGstFeedback({
        type: 'info',
        message: checksumOk
          ? 'Valid 15-digit GSTIN format & checksum detected. Enter registered company name & address below.'
          : 'GSTIN format detected, but checksum digit may be incorrect. Please verify before billing.',
      });
    } else {
      setGstFeedback(null);
    }
  };

  const applyGstRecord = (rec: GstCustomerDetails) => {
    setGstin(rec.gstin);
    setCompanyName(rec.companyName);
    setName(rec.name);
    setAddress(rec.address);
    setCity(rec.city);
    setStateName(rec.state);
    setMobile(sanitizePhoneInput(rec.mobile));
    setGstStructure({
      stateCode: rec.stateCode,
      stateName: rec.state,
      pan: rec.pan,
      entityTypeDesc: rec.entityType,
    });
    setGstFeedback({
      type: 'success',
      message: `Selected: ${rec.companyName} (${rec.city}, ${rec.state})`,
    });
    setTab('new');
  };

  const nameInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const [formSubmitted, setFormSubmitted] = useState(false);

  const handleSubmitNew = (e: React.FormEvent) => {
    e.preventDefault();
    setFormSubmitted(true);
    setFormError(null);
    if (!name.trim()) {
      setFormError('Please enter customer name.');
      focusInvalidField(nameInputRef);
      return;
    }
    const mobileCheck = validateIndianMobile(mobile);
    if (!mobileCheck.valid) {
      setFormError(mobileCheck.error || 'Please enter a valid 10-digit mobile number.');
      focusInvalidField(mobileInputRef);
      return;
    }

    const dupMatch = findDuplicateCustomer(
      customers,
      { name, mobile: mobileCheck.digits, gstin },
      editingCustomerId || undefined
    );
    if (dupMatch?.isExact) {
      setFormError(`${dupMatch.message} Select the existing customer instead of saving a duplicate.`);
      return;
    }
    if (dupMatch && !dupMatch.isExact && !allowSharedMobileSave) {
      setFormError('Another customer already uses this mobile number. Select them or click "Save Separate Record Anyway" below.');
      return;
    }
    setFormSubmitted(false);

    const trimmedCompany = companyName.trim() || undefined;
    const trimmedGst = gstin.trim().toUpperCase() || undefined;

    if (editingCustomerId) {
      const existing = customers.find((c) => c.id === editingCustomerId);
      const updatedCust: Customer = {
        ...(existing || {}),
        id: editingCustomerId,
        name: name.trim(),
        companyName: trimmedCompany,
        mobile: mobileCheck.digits,
        address: address.trim() || 'Site Address Pending',
        city: city.trim(),
        state: stateName.trim() || undefined,
        gstin: trimmedGst,
        customerType,
        gstinVerifiedAt:
          trimmedGst && trimmedGst.length === 15
            ? existing?.gstinVerifiedAt || new Date().toISOString()
            : undefined,
        shippingAddress: sameAsBilling ? address.trim() : (shippingAddress.trim() || address.trim()),
        shippingCity: sameAsBilling ? city.trim() : (shippingCity.trim() || city.trim()),
        shippingState: sameAsBilling ? stateName.trim() || undefined : existing?.shippingState || stateName.trim() || undefined,
        deliverySites: deliverySites.length > 0 ? deliverySites : undefined,
        openingBalance: parseFloat(openingBalance) || 0,
        creditLimit: creditLimit.trim() ? parseFloat(creditLimit) || 0 : undefined,
        paymentTermsDays: paymentTermsDays.trim() ? parseInt(paymentTermsDays, 10) || 14 : undefined,
        sameAsBilling,
      };

      if (onUpdateCustomer) {
        onUpdateCustomer(updatedCust);
      }
      if (selectedCustomerId === editingCustomerId) {
        onSelectCustomer(updatedCust);
      }
      setEditingCustomerId(null);
      setTab('select');
      return;
    }

    const newCust: Customer = {
      id: `cust-${Date.now()}`,
      name: name.trim(),
      companyName: trimmedCompany,
      mobile: mobileCheck.digits,
      address: address.trim() || 'Site Address Pending',
      city: city.trim(),
      state: stateName.trim() || undefined,
      gstin: trimmedGst,
      customerType,
      gstinVerifiedAt: trimmedGst && trimmedGst.length === 15 ? new Date().toISOString() : undefined,
      shippingAddress: sameAsBilling ? address.trim() : (shippingAddress.trim() || address.trim()),
      shippingCity: sameAsBilling ? city.trim() : (shippingCity.trim() || city.trim()),
      shippingState: stateName.trim() || undefined,
      deliverySites: deliverySites.length > 0 ? deliverySites : undefined,
      openingBalance: parseFloat(openingBalance) || 0,
      creditLimit: creditLimit.trim() ? parseFloat(creditLimit) || 0 : undefined,
      paymentTermsDays: paymentTermsDays.trim() ? parseInt(paymentTermsDays, 10) || 14 : undefined,
      sameAsBilling,
    };

    // If GSTIN provided and user wants to save to local registry, store it persistently
    if (trimmedGst && trimmedGst.length >= 10 && saveToGstRegistry) {
      const struct = parseGstinStructure(trimmedGst);
      saveCustomGstDetails({
        gstin: trimmedGst,
        companyName: trimmedCompany || `${name.trim()} Enterprises`,
        tradeName: trimmedCompany,
        name: name.trim(),
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim(),
        stateCode: struct ? struct.stateCode : '',
        mobile: mobileCheck.digits,
        email: '',
        taxPayerType: 'Regular Taxpayer',
        status: 'Active',
        pan: struct ? struct.pan : trimmedGst.substring(2, 12),
        entityType: struct ? struct.entityTypeDesc : 'Business Entity',
      });
    }

    onAddNewCustomer(newCust);
    onSelectCustomer(newCust);
    onClose();
  };

  const handleStartEdit = (c: Customer, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingCustomerId(c.id);
    setName(c.name);
    setCompanyName(c.companyName || '');
    setMobile(sanitizePhoneInput(c.mobile));
    setAddress(c.address);
    setCity(c.city || '');
    setStateName(c.state || c.shippingState || '');
    setShippingAddress(c.shippingAddress || c.address);
    setShippingCity(c.shippingCity || c.city || '');
    setSameAsBilling(c.sameAsBilling !== undefined ? c.sameAsBilling : true);
    setGstin(c.gstin || '');
    setCustomerType(c.customerType || (c.gstin?.trim().length === 15 ? 'registered' : 'unregistered'));
    setDeliverySites(c.deliverySites || []);
    setOpeningBalance(c.openingBalance !== undefined ? String(c.openingBalance) : '0');
    setCreditLimit(c.creditLimit !== undefined ? String(c.creditLimit) : '');
    setPaymentTermsDays(c.paymentTermsDays !== undefined ? String(c.paymentTermsDays) : '14');
    setTab('new');
  };

  const handleDelete = (c: Customer, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteTarget(c);
  };

  const directoryResults = searchGstDatabase(directorySearch);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-hidden overscroll-contain animate-in fade-in">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="p-4 sm:p-5 flex items-center justify-between border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
              <Building className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {editingCustomerId ? 'Edit Customer Information' : 'Select or Add Customer'}
              </h3>
              <p className="text-xs text-slate-500 font-medium">Link quotation to client account &amp; auto-fill via GSTIN</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
            type="button"
            aria-label="Close customer form"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="p-2.5 border-b border-slate-100 flex gap-2 bg-slate-100/70">
          <button
            onClick={() => {
              setTab('select');
              setEditingCustomerId(null);
            }}
            className={`flex-1 py-1.5 px-2 text-xs font-bold rounded-lg transition-all ${
              tab === 'select'
                ? 'bg-white text-blue-700 shadow-xs border border-slate-200'
                : 'text-slate-600 hover:bg-white/60'
            }`}
            type="button"
          >
            Quotation Clients ({customers.length})
          </button>
          <button
            onClick={() => setTab('new')}
            className={`flex-1 py-1.5 px-2 text-xs font-bold rounded-lg transition-all ${
              tab === 'new'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-white/60'
            }`}
            type="button"
          >
            {editingCustomerId ? 'Edit Customer' : '+ New Customer (Enter GST)'}
          </button>
          <button
            onClick={() => {
              setTab('directory');
              setEditingCustomerId(null);
            }}
            className={`flex-1 py-1.5 px-2 text-xs font-bold rounded-lg transition-all ${
              tab === 'directory'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-600 hover:bg-white/60'
            }`}
            type="button"
          >
            Verified GST Directory
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1">
          {tab === 'select' && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-500 mb-2">
                Click any client to assign them to the current quotation:
              </div>
              {customers.map((c) => {
                const isSelected = c.id === selectedCustomerId;
                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      onSelectCustomer(c);
                      onClose();
                    }}
                    className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-blue-50/80 border-blue-600 shadow-2xs'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                    }`}
                  >
                    <div className="flex flex-col min-w-0 pr-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {c.companyName ? `${c.companyName} (${c.name})` : c.name}
                        </span>
                        {c.gstin && (
                          <span className="text-[10px] font-mono bg-blue-100 text-blue-800 px-1.5 py-0.2 rounded font-semibold">
                            GST: {c.gstin}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500 font-mono mt-0.5">{c.mobile}</span>
                      <span className="text-[11px] text-slate-600 truncate mt-0.5">
                        {c.address}, {c.city}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      {isSelected && (
                        <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                      )}
                      <button
                        type="button"
                        title="Edit Customer"
                        onClick={(e) => handleStartEdit(c, e)}
                        className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      {onDeleteCustomer && (
                        <button
                          type="button"
                          title="Delete Customer"
                          onClick={(e) => handleDelete(c, e)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'directory' && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search by company name, city (Noida, Pune, Delhi), or GSTIN..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  value={directorySearch}
                  onChange={(e) => setDirectorySearch(e.target.value)}
                />
              </div>

              <div className="text-[11px] text-slate-500 font-semibold">
                Showing authentic Indian builders, developers &amp; fabricators ({directoryResults.length}):
              </div>

              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {directoryResults.map((rec) => (
                  <div
                    key={rec.gstin}
                    className="p-3 bg-slate-50 hover:bg-emerald-50/50 rounded-xl border border-slate-200 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">{rec.companyName}</span>
                        <span className="text-[9.5px] font-mono bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-bold">
                          {rec.city}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-600 font-medium truncate mt-0.5">
                        {rec.name} • {rec.address}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 mt-0.5">
                        GSTIN: <span className="font-bold text-blue-700">{rec.gstin}</span> • {rec.entityType}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => applyGstRecord(rec)}
                      className="h-8 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shrink-0"
                    >
                      Use Client
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'new' && (
            <form noValidate onSubmit={handleSubmitNew} className="space-y-3.5 text-xs">
              {/* GSTIN Input Card */}
              <div className="p-3.5 bg-blue-50/80 rounded-xl border-2 border-blue-300 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-blue-950 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Auto-Fill Customer via GSTIN (GST Number)</span>
                  </label>
                  <span className="text-[10px] text-blue-700 font-mono">15 digits</span>
                </div>

                <div className="relative">
                  <input
                    type="text"
                    maxLength={15}
                    placeholder="Enter GSTIN e.g. 09AAACL2718E1ZE or 27AABCS1429B1Z"
                    className="w-full h-10 px-3 pr-20 rounded-lg border-2 border-blue-400 font-mono font-bold uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
                    value={gstin}
                    onChange={(e) => handleGstinChange(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => handleGstinChange(gstin)}
                    className="absolute right-1 top-1 h-8 px-2.5 rounded bg-blue-600 text-white font-bold text-[10.5px] hover:bg-blue-700"
                  >
                    Verify GST
                  </button>
                </div>

                {/* Structured GST Breakdown Badge */}
                {gstStructure && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1">
                    <div className="bg-white p-1.5 rounded border border-blue-200">
                      <span className="text-[9.5px] text-slate-400 uppercase font-semibold block">State Jurisdiction</span>
                      <span className="font-bold text-slate-800 text-[11px] truncate block">
                        {gstStructure.stateName} ({gstStructure.stateCode})
                      </span>
                    </div>
                    <div className="bg-white p-1.5 rounded border border-blue-200">
                      <span className="text-[9.5px] text-slate-400 uppercase font-semibold block">Entity Category</span>
                      <span className="font-bold text-slate-800 text-[11px] truncate block">
                        {gstStructure.entityTypeDesc.split(' ')[0]}
                      </span>
                    </div>
                    <div className="bg-white p-1.5 rounded border border-blue-200 col-span-2 sm:col-span-1">
                      <span className="text-[9.5px] text-slate-400 uppercase font-semibold block">Decoded PAN</span>
                      <span className="font-mono font-bold text-blue-700 text-[11px] block">{gstStructure.pan}</span>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-[10px] text-slate-600 font-semibold">
                    Or pick an existing business from your saved/known GST directory:
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab('directory')}
                    className="text-[10px] text-blue-700 font-bold hover:underline cursor-pointer"
                  >
                    Browse Directory &rarr;
                  </button>
                </div>

                {gstFeedback && (
                  <div
                    className={`p-2 rounded-lg border flex items-center gap-1.5 font-semibold text-[11px] animate-in fade-in ${
                      gstFeedback.type === 'success'
                        ? 'bg-emerald-100/70 border-emerald-300 text-emerald-950'
                        : 'bg-blue-100/70 border-blue-300 text-blue-950'
                    }`}
                  >
                    {gstFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    ) : (
                      <Info className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    )}
                    <span>{gstFeedback.message}</span>
                  </div>
                )}
              </div>

              {/* Editable Fields */}
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-800 block">Actual Company / Trade Name *</label>
                    <span className="text-[10px] text-slate-400">Editable - will appear on Quotation &amp; Invoices</span>
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Enter your exact registered company name"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-800 block mb-1">Contact Person / Proprietor Name *</label>
                  <input
                    ref={nameInputRef}
                    type="text"
                    placeholder="e.g. Sunil Sharma / Amit Jain"
                    className={`w-full h-9 px-3 rounded-lg border font-medium text-slate-900 focus:outline-none focus:ring-2 ${
                      formSubmitted && !name.trim()
                        ? 'border-red-400 bg-red-50/40 focus:ring-red-500'
                        : 'border-slate-300 focus:ring-blue-600'
                    }`}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (e.target.value.trim()) setFormError(null);
                    }}
                  />
                  {formSubmitted && !name.trim() && (
                    <ErrorAlert variant="inline" message="Please enter customer name." />
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">Mobile Number *</label>
                    {(() => {
                      const liveCheck = validateIndianMobile(mobile);
                      const showInvalid = Boolean((mobile.trim() || formSubmitted) && !liveCheck.valid);
                      return (
                        <>
                          <div className="relative flex items-center">
                            <span className="absolute left-2.5 font-mono text-[11px] font-bold text-slate-400 select-none pointer-events-none">
                              +91
                            </span>
                            <input
                              ref={mobileInputRef}
                              type="tel"
                              inputMode="numeric"
                              maxLength={16}
                              placeholder="9811000000"
                              className={`w-full h-9 pl-10 pr-3 rounded-lg border font-mono text-slate-900 focus:outline-none focus:ring-2 ${
                                showInvalid
                                  ? 'border-red-400 focus:ring-red-500 bg-red-50/40'
                                  : 'border-slate-300 focus:ring-blue-600'
                              }`}
                              value={mobile}
                              onChange={(e) => {
                                setMobile(sanitizePhoneInput(e.target.value));
                                setFormError(null);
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
                    <label className="font-bold text-slate-800 block mb-1">City</label>
                    <input
                      type="text"
                      placeholder="Noida / Pune"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">Billing State</label>
                    <select
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      className="w-full h-9 px-2 rounded-lg border border-slate-300 text-slate-900 font-medium bg-white"
                    >
                      <option value="">-- Select State --</option>
                      {PLACE_OF_SUPPLY_OPTIONS.map((opt) => (
                        <option key={opt.code} value={opt.state}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-800 block mb-1">Customer Tax Classification</label>
                    <select
                      value={customerType}
                      onChange={(e) => setCustomerType(e.target.value as CustomerType)}
                      className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900"
                    >
                      <option value="unregistered">Unregistered / Retail Consumer (B2C)</option>
                      <option value="registered">Registered Regular Taxpayer (B2B)</option>
                      <option value="composition">Registered Composition Dealer</option>
                      <option value="sez">SEZ Unit / Developer (IGST)</option>
                      <option value="export">Export Customer (IGST)</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">Opening Bal (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={openingBalance}
                      onChange={(e) => setOpeningBalance(e.target.value)}
                      className="w-full h-8 px-2 rounded-lg border border-slate-300 font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-800 block mb-1">Credit Limit (₹)</label>
                    <input
                      type="number"
                      min="0"
                      placeholder="Optional"
                      value={creditLimit}
                      onChange={(e) => setCreditLimit(e.target.value)}
                      className="w-full h-8 px-2 rounded-lg border border-slate-300 font-mono text-slate-900"
                    />
                  </div>
                </div>

                <CustomerSitesEditor sites={deliverySites} onChange={setDeliverySites} />

                <div>
                  <label className="font-bold text-slate-800 block mb-1">Billing / Registered Address</label>
                  <textarea
                    rows={2}
                    placeholder="Sector / Road / Building, City, State"
                    className="w-full p-2.5 rounded-lg border border-slate-300 font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 text-xs"
                    value={address}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAddress(val);
                      if (sameAsBilling) setShippingAddress(val);
                    }}
                  />
                </div>

                {/* Shipping Option */}
                <div className="pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                      <Truck className="w-3.5 h-3.5 text-blue-700" />
                      <span>Shipping / Delivery Address</span>
                    </span>
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-blue-800 cursor-pointer bg-blue-50 hover:bg-blue-100 px-2 py-0.5 rounded border border-blue-200 select-none transition-colors">
                      <input
                        type="checkbox"
                        checked={sameAsBilling}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSameAsBilling(checked);
                          if (checked) {
                            setShippingAddress(address);
                            setShippingCity(city);
                          }
                        }}
                        className="w-3.5 h-3.5 rounded text-blue-600"
                      />
                      <span>Same as billing address</span>
                    </label>
                  </div>

                  {!sameAsBilling ? (
                    <div className="space-y-2 pt-1 animate-in fade-in">
                      <textarea
                        rows={2}
                        placeholder="Site Delivery Address"
                        className="w-full p-2 rounded-lg border border-blue-300 bg-blue-50/20 text-slate-900 text-xs focus:ring-2 focus:ring-blue-600"
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                      />
                      <input
                        type="text"
                        placeholder="Shipping City"
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs text-slate-900 bg-white"
                        value={shippingCity}
                        onChange={(e) => setShippingCity(e.target.value)}
                      />
                    </div>
                  ) : (
                    <div className="p-2 bg-slate-50 rounded-lg border border-dashed border-slate-200 text-slate-600 text-[11px]">
                      Destination: <strong className="text-slate-800">{address || 'Billing address'}, {city}</strong> (Same as billing)
                    </div>
                  )}
                </div>

                {/* Save to Local Persistent Registry Checkbox */}
                {gstin && gstin.length >= 10 && (
                  <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="saveRegistry"
                      checked={saveToGstRegistry}
                      onChange={(e) => setSaveToGstRegistry(e.target.checked)}
                      className="w-4 h-4 text-blue-600 rounded"
                    />
                    <label htmlFor="saveRegistry" className="text-[11px] text-slate-700 cursor-pointer select-none">
                      <span className="font-bold">Remember this GSTIN:</span> Save this company name &amp; address permanently so it auto-populates next time.
                    </label>
                  </div>
                )}
              </div>

              <DuplicateCustomerAlert
                match={duplicateMatch}
                useExistingLabel="Select Existing Customer"
                onUseExisting={(existing) => {
                  setEditingCustomerId(null);
                  setFormSubmitted(false);
                  setFormError(null);
                  onSelectCustomer(existing);
                  onClose();
                }}
                sharedMobileConfirmed={allowSharedMobileSave}
                onConfirmSharedMobile={() => {
                  setAllowSharedMobileSave(true);
                  setFormError(null);
                }}
              />

              {formError && (
                <ErrorAlert message={formError} onDismiss={() => setFormError(null)} />
              )}

              <div className="pt-2 flex items-center gap-2">
                {editingCustomerId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCustomerId(null);
                      setTab('select');
                    }}
                    className="h-10 px-4 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 transition-colors"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  className="flex-1 h-10 rounded-xl bg-blue-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-blue-700 transition-colors shadow-md cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{editingCustomerId ? 'Update Customer Record' : 'Save & Select Customer for Quote'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget && onDeleteCustomer) {
            onDeleteCustomer(deleteTarget.id);
          }
        }}
        title="Delete Customer Record?"
        message={`Are you sure you want to permanently delete customer "${deleteTarget?.name || ''}"?`}
        confirmLabel="Delete"
        tone="danger"
      />
    </div>
  );
};
