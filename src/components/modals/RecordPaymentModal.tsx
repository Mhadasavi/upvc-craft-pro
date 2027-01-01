import React, { useState, useEffect, useMemo } from 'react';
import {
  BusinessProfile,
  Customer,
  CustomerReceipt,
  CustomerReceiptAllocation,
  Invoice,
  InvoiceSettings,
  PaymentMode,
  PaymentRecord,
} from '../../types';
import { formatINR, getNextReceiptNumber, roundCurrency } from '../../utils/calculations';
import { ErrorAlert } from '../common/ErrorAlert';
import { useBodyScrollLock } from '../../utils/backNavigation';
import {
  buildDocumentFilename,
  generateReceiptVoucherHtml,
  printDocument,
} from '../../utils/printDocument';
import {
  X,
  CreditCard,
  Check,
  AlertCircle,
  CheckCircle2,
  Printer,
  Layers,
} from 'lucide-react';

interface RecordPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoices: Invoice[];
  customers?: Customer[];
  receipts?: CustomerReceipt[];
  businessProfile?: BusinessProfile;
  invoiceSettings?: InvoiceSettings;
  onAddPayment: (invoiceId: string, payment: PaymentRecord) => void;
  onAddCustomerReceipt?: (receipt: CustomerReceipt) => void;
  defaultInvoiceId?: string;
  initialMode?: 'single' | 'multi';
}

export const RecordPaymentModal: React.FC<RecordPaymentModalProps> = ({
  isOpen,
  onClose,
  invoices,
  customers = [],
  receipts = [],
  businessProfile,
  invoiceSettings,
  onAddPayment,
  onAddCustomerReceipt,
  defaultInvoiceId,
  initialMode = 'single',
}) => {
  const pendingInvoices = useMemo(
    () => invoices.filter((inv) => inv.status !== 'paid' && inv.status !== 'cancelled' && inv.status !== 'draft' && inv.balanceDue > 0),
    [invoices]
  );

  const [entryTab, setEntryTab] = useState<'single' | 'multi'>(initialMode);
  useBodyScrollLock(isOpen);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [selectedCustomerKey, setSelectedCustomerKey] = useState<string>('');
  const [amount, setAmount] = useState<number>(0);
  const [mode, setMode] = useState<PaymentMode>('UPI');
  const [date, setDate] = useState<string>(() =>
    new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  );
  const [refNo, setRefNo] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [isServiceAdvance, setIsServiceAdvance] = useState<boolean>(false);
  const [serviceGstRate, setServiceGstRate] = useState<number>(18);
  const [allocationsMap, setAllocationsMap] = useState<Record<string, number>>({});
  const [printVoucherOnSave, setPrintVoucherOnSave] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const customerGroups = useMemo(() => {
    const map = new Map<string, { key: string; id: string; name: string; gstin?: string; invoices: Invoice[] }>();
    customers.forEach((c) => {
      const k = (c.id || c.mobile || c.name).trim();
      map.set(k, {
        key: k,
        id: c.id,
        name: c.companyName || c.name,
        gstin: c.gstin,
        invoices: [],
      });
    });
    pendingInvoices.forEach((inv) => {
      const k = (inv.customer.id || inv.customer.mobile || inv.customer.name).trim();
      const existing = map.get(k) || {
        key: k,
        id: inv.customer.id || k,
        name: inv.customer.companyName || inv.customer.name,
        gstin: inv.customer.gstin,
        invoices: [],
      };
      existing.invoices.push(inv);
      map.set(k, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.invoices.length - a.invoices.length);
  }, [customers, pendingInvoices]);

  useEffect(() => {
    if (!isOpen) return;
    setEntryTab(initialMode);
    if (defaultInvoiceId && pendingInvoices.some((i) => i.id === defaultInvoiceId)) {
      setSelectedInvoiceId(defaultInvoiceId);
      const inv = pendingInvoices.find((i) => i.id === defaultInvoiceId);
      if (inv) {
        setAmount(inv.balanceDue);
        setSelectedCustomerKey((inv.customer.id || inv.customer.mobile || inv.customer.name).trim());
      }
    } else if (pendingInvoices.length > 0) {
      setSelectedInvoiceId(pendingInvoices[0].id);
      setAmount(pendingInvoices[0].balanceDue);
      setSelectedCustomerKey(
        (pendingInvoices[0].customer.id || pendingInvoices[0].customer.mobile || pendingInvoices[0].customer.name).trim()
      );
    } else {
      setSelectedInvoiceId('');
      setAmount(0);
      setSelectedCustomerKey(customerGroups[0]?.key || '');
    }
    setError(null);
    setRefNo('');
    setNotes('');
    setAllocationsMap({});
    setIsServiceAdvance(false);
  }, [isOpen, defaultInvoiceId, initialMode, pendingInvoices.length]);

  const activeCustomerGroup = customerGroups.find((g) => g.key === selectedCustomerKey) || customerGroups[0];
  const customerPendingInvoices = activeCustomerGroup?.invoices || [];

  const runFifoAllocation = (totalAmt: number, targetInvoices: Invoice[]) => {
    let remaining = roundCurrency(Math.max(0, totalAmt));
    const next: Record<string, number> = {};
    targetInvoices.forEach((inv) => {
      if (remaining <= 0) {
        next[inv.id] = 0;
        return;
      }
      const take = Math.min(roundCurrency(inv.balanceDue), remaining);
      next[inv.id] = roundCurrency(take);
      remaining = roundCurrency(remaining - take);
    });
    setAllocationsMap(next);
  };

  const handleSelectInvoice = (id: string) => {
    setSelectedInvoiceId(id);
    const inv = pendingInvoices.find((i) => i.id === id);
    if (inv) {
      setAmount(roundCurrency(inv.balanceDue));
    }
    setError(null);
  };

  if (!isOpen) return null;

  const currentInvoice = pendingInvoices.find((i) => i.id === selectedInvoiceId);
  const nextReceiptNumber = getNextReceiptNumber(
    receipts,
    invoiceSettings?.receiptPrefix || 'RCT',
    invoiceSettings?.startingReceiptSequence || 1
  );

  const totalAllocatedMulti = roundCurrency(
    customerPendingInvoices.reduce((s, inv) => s + (allocationsMap[inv.id] || 0), 0)
  );
  const unappliedAdvanceMulti = Math.max(0, roundCurrency((amount || 0) - totalAllocatedMulti));

  const triggerReceiptPrint = (receipt: CustomerReceipt) => {
    if (!businessProfile || !printVoucherOnSave) return;
    const html = generateReceiptVoucherHtml(receipt, businessProfile);
    printDocument(html, buildDocumentFilename(receipt.customerName, receipt.receiptNumber));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (entryTab === 'single') {
      if (!selectedInvoiceId || !currentInvoice) {
        setError('Please select an invoice with an outstanding balance.');
        return;
      }
      const cleanAmount = roundCurrency(amount);
      const maxDue = roundCurrency(currentInvoice.balanceDue);
      if (cleanAmount <= 0) {
        setError('Payment amount must be greater than zero.');
        return;
      }
      if (cleanAmount > maxDue) {
        setError(`Amount cannot exceed the remaining balance of ${formatINR(maxDue)}.`);
        return;
      }
      const cleanRef = refNo.trim() || `${mode}-${Date.now().toString().slice(-6)}`;
      const newPayment: PaymentRecord = {
        id: `pay-${Date.now()}`,
        date,
        amount: cleanAmount,
        mode,
        refNo: cleanRef,
        receiptNumber: nextReceiptNumber,
        notes: notes.trim() || undefined,
      };
      onAddPayment(selectedInvoiceId, newPayment);
      const voucher: CustomerReceipt = {
        id: `rct-${Date.now()}`,
        receiptNumber: nextReceiptNumber,
        date,
        customerId: currentInvoice.customer.id || '',
        customerName: currentInvoice.customer.companyName || currentInvoice.customer.name,
        customerGstin: currentInvoice.customer.gstin,
        totalAmount: cleanAmount,
        mode,
        refNo: cleanRef,
        allocations: [
          {
            invoiceId: currentInvoice.id,
            invoiceNumber: currentInvoice.invoiceNumber,
            amount: cleanAmount,
          },
        ],
        unappliedAmount: 0,
        notes: notes.trim() || undefined,
        createdAt: new Date().toISOString(),
      };
      triggerReceiptPrint(voucher);
      onClose();
      return;
    }

    // Multi-Invoice / Advance Receipt
    if (!activeCustomerGroup) {
      setError('Please select a customer.');
      return;
    }
    const cleanTotal = roundCurrency(amount);
    if (cleanTotal <= 0) {
      setError('Receipt amount must be greater than zero.');
      return;
    }
    if (totalAllocatedMulti > cleanTotal) {
      setError(`Allocated invoice sum (${formatINR(totalAllocatedMulti)}) exceeds total received (${formatINR(cleanTotal)}).`);
      return;
    }

    const allocations: CustomerReceiptAllocation[] = customerPendingInvoices
      .filter((inv) => (allocationsMap[inv.id] || 0) > 0)
      .map((inv) => ({
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        amount: roundCurrency(allocationsMap[inv.id] || 0),
      }));

    const cleanRef = refNo.trim() || `${mode}-${Date.now().toString().slice(-6)}`;
    const receipt: CustomerReceipt = {
      id: `rct-${Date.now()}`,
      receiptNumber: nextReceiptNumber,
      date,
      customerId: activeCustomerGroup.id,
      customerName: activeCustomerGroup.name,
      customerGstin: activeCustomerGroup.gstin,
      totalAmount: cleanTotal,
      mode,
      refNo: cleanRef,
      isServiceAdvance,
      serviceGstRate: isServiceAdvance ? serviceGstRate : undefined,
      allocations,
      unappliedAmount: unappliedAdvanceMulti,
      notes: notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    if (onAddCustomerReceipt) {
      onAddCustomerReceipt(receipt);
    } else {
      allocations.forEach((a) => {
        onAddPayment(a.invoiceId, {
          id: `pay-${Date.now()}-${a.invoiceId}`,
          date,
          amount: a.amount,
          mode,
          refNo: cleanRef,
          receiptNumber: nextReceiptNumber,
          receiptBatchId: receipt.id,
          isServiceAdvance,
          serviceGstRate: isServiceAdvance ? serviceGstRate : undefined,
          notes: notes.trim() || `Receipt ${nextReceiptNumber}`,
        });
      });
    }
    triggerReceiptPrint(receipt);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-hidden overscroll-contain animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden flex flex-col max-h-[92dvh]">
        {/* Modal Header */}
        <div className="bg-slate-900 text-white p-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">Record Payment / Receipt Voucher</h2>
              <p className="text-xs text-slate-400 font-medium">
                Voucher: <span className="font-mono text-emerald-300">{nextReceiptNumber}</span> • Single, Multi-Invoice or Service Advance
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            type="button"
            aria-label="Close record payment modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="p-2 bg-slate-100 border-b border-slate-200 flex gap-2">
          <button
            type="button"
            onClick={() => setEntryTab('single')}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              entryTab === 'single' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:bg-white/60'
            }`}
          >
            Single Invoice Payment ({pendingInvoices.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setEntryTab('multi');
              runFifoAllocation(amount, customerPendingInvoices);
            }}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              entryTab === 'multi' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:bg-white/60'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Multi-Invoice / Advance Receipt</span>
          </button>
        </div>

        {entryTab === 'single' && pendingInvoices.length === 0 ? (
          <div className="p-8 text-center flex flex-col items-center justify-center gap-3">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">All Invoices Are Settled</h3>
            <p className="text-xs text-slate-500 max-w-sm">
              No unpaid invoices pending. Switch to &quot;Multi-Invoice / Advance Receipt&quot; above if recording an advance receipt before invoicing.
            </p>
            <button
              onClick={onClose}
              className="mt-2 px-5 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 cursor-pointer"
              type="button"
            >
              Close
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-3.5 overflow-y-auto text-xs">
            {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

            {entryTab === 'single' ? (
              <>
                <div className="flex flex-col gap-1">
                  <label className="font-bold text-slate-700 uppercase tracking-wider">Select Target Invoice</label>
                  <select
                    value={selectedInvoiceId}
                    onChange={(e) => handleSelectInvoice(e.target.value)}
                    className="w-full h-10 px-3 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-900"
                  >
                    {pendingInvoices.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoiceNumber} — {inv.customer.companyName || inv.customer.name} (Due: {formatINR(inv.balanceDue)})
                      </option>
                    ))}
                  </select>
                </div>

                {currentInvoice && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-3 gap-2 text-center">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">Total Bill</span>
                      <span className="font-mono font-bold text-slate-800">{formatINR(currentInvoice.totalAmount)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">Received</span>
                      <span className="font-mono font-bold text-emerald-700">{formatINR(currentInvoice.advanceReceived || 0)}</span>
                    </div>
                    <div className="bg-amber-50 rounded-lg p-1 border border-amber-200">
                      <span className="text-[10px] uppercase font-bold text-amber-800 block">Balance Due</span>
                      <span className="font-mono font-bold text-amber-900">{formatINR(currentInvoice.balanceDue)}</span>
                    </div>
                  </div>
                )}

                <div>
                  <label className="font-bold text-slate-700 uppercase tracking-wider block mb-1">
                    Payment Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    max={currentInvoice ? roundCurrency(currentInvoice.balanceDue) : undefined}
                    value={amount || ''}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    className="w-full h-10 px-3 bg-slate-50 border border-slate-300 rounded-xl font-mono text-sm font-bold text-slate-900"
                  />
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 uppercase tracking-wider block mb-1">Select Customer</label>
                    <select
                      value={selectedCustomerKey}
                      onChange={(e) => {
                        setSelectedCustomerKey(e.target.value);
                        const grp = customerGroups.find((g) => g.key === e.target.value);
                        if (grp) runFifoAllocation(amount, grp.invoices);
                      }}
                      className="w-full h-10 px-3 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900"
                    >
                      {customerGroups.map((g) => (
                        <option key={g.key} value={g.key}>
                          {g.name} ({g.invoices.length} open inv)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 uppercase tracking-wider block mb-1">Total Lump-Sum Received (₹)</label>
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={amount || ''}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setAmount(v);
                          runFifoAllocation(v, customerPendingInvoices);
                        }}
                        className="flex-1 h-10 px-3 bg-slate-50 border border-slate-300 rounded-xl font-mono text-sm font-bold text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => runFifoAllocation(amount, customerPendingInvoices)}
                        className="px-2.5 h-10 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold text-[11px] shrink-0 cursor-pointer"
                        title="Auto-allocate across oldest open invoices"
                      >
                        FIFO Split
                      </button>
                    </div>
                  </div>
                </div>

                {customerPendingInvoices.length > 0 && (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="bg-slate-50 px-3 py-2 font-bold text-slate-700 border-b border-slate-200 flex justify-between">
                      <span>Allocate Across Open Invoices ({customerPendingInvoices.length})</span>
                      <span className="font-mono text-emerald-700">Allocated: {formatINR(totalAllocatedMulti)}</span>
                    </div>
                    <div className="max-h-36 overflow-y-auto divide-y divide-slate-100">
                      {customerPendingInvoices.map((inv) => (
                        <div key={inv.id} className="px-3 py-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-blue-700">{inv.invoiceNumber}</span>
                            <span className="text-slate-500 ml-2">Due: {formatINR(inv.balanceDue)}</span>
                          </div>
                          <input
                            type="number"
                            min="0"
                            max={roundCurrency(inv.balanceDue)}
                            step="0.01"
                            value={allocationsMap[inv.id] || ''}
                            onChange={(e) => {
                              const val = Math.min(roundCurrency(inv.balanceDue), Math.max(0, Number(e.target.value) || 0));
                              setAllocationsMap((prev) => ({ ...prev, [inv.id]: val }));
                            }}
                            placeholder="0.00"
                            className="w-28 h-8 px-2 rounded-lg border border-slate-300 font-mono text-right font-bold text-slate-900"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-blue-900">Unapplied Customer Advance Credit:</span>
                    <span className="font-mono font-bold text-blue-900">{formatINR(unappliedAdvanceMulti)}</span>
                  </div>
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isServiceAdvance}
                      onChange={(e) => setIsServiceAdvance(e.target.checked)}
                      className="rounded text-blue-600"
                    />
                    <span>Advance for Pure Service (Track for GSTR-1 Table 11 Receipt Voucher)</span>
                  </label>
                  {isServiceAdvance && (
                    <div className="flex items-center gap-2 pl-6">
                      <span className="text-[11px] text-slate-600">Applicable Service GST %:</span>
                      <select
                        value={serviceGstRate}
                        onChange={(e) => setServiceGstRate(Number(e.target.value))}
                        className="h-7 px-2 rounded border border-blue-300 bg-white font-mono font-bold text-slate-900"
                      >
                        <option value={5}>5%</option>
                        <option value={12}>12%</option>
                        <option value={18}>18%</option>
                        <option value={28}>28%</option>
                      </select>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Payment Mode (5 modes including Card) */}
            <div className="flex flex-col gap-1">
              <label className="font-bold text-slate-700 uppercase tracking-wider">Payment Mode</label>
              <div className="grid grid-cols-5 gap-1.5">
                {(['UPI', 'NEFT', 'Cash', 'Cheque', 'Card'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer ${
                      mode === m
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 uppercase tracking-wider block mb-1">UTR / Card / Cheque Ref</label>
                <input
                  type="text"
                  value={refNo}
                  onChange={(e) => setRefNo(e.target.value)}
                  placeholder="e.g. UPI-9847291"
                  className="w-full h-9 px-3 bg-slate-50 border border-slate-300 rounded-xl font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 uppercase tracking-wider block mb-1">Payment Date</label>
                <input
                  type="text"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full h-9 px-3 bg-slate-50 border border-slate-300 rounded-xl font-mono text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 uppercase tracking-wider block mb-1">Notes / Remarks</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Received against site milestone"
                className="w-full h-9 px-3 bg-slate-50 border border-slate-300 rounded-xl text-slate-900"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
              {businessProfile ? (
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printVoucherOnSave}
                    onChange={(e) => setPrintVoucherOnSave(e.target.checked)}
                    className="rounded text-emerald-600"
                  />
                  <Printer className="w-3.5 h-3.5 text-slate-500" />
                  <span>Print Receipt Voucher PDF</span>
                </label>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Save Receipt</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
