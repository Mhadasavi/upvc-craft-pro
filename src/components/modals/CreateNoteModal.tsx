import React, { useState, useEffect } from 'react';
import { BusinessProfile, CreditDebitNote, Invoice, InvoiceSettings } from '../../types';
import {
  dateStringToIso,
  explainSupplyTaxTreatment,
  formatINR,
  getNextNoteNumber,
  isoToDisplayDate,
  roundCurrency,
} from '../../utils/calculations';
import { X, FileMinus, FilePlus2, CheckCircle2 } from 'lucide-react';

interface CreateNoteModalProps {
  isOpen: boolean;
  initialType?: 'credit' | 'debit';
  invoice: Invoice;
  existingNotes: CreditDebitNote[];
  businessProfile: BusinessProfile;
  invoiceSettings?: InvoiceSettings;
  onClose: () => void;
  onSaveNote: (note: CreditDebitNote) => void;
}

export const CreateNoteModal: React.FC<CreateNoteModalProps> = ({
  isOpen,
  initialType = 'credit',
  invoice,
  existingNotes,
  businessProfile,
  invoiceSettings,
  onClose,
  onSaveNote,
}) => {
  const [noteType, setNoteType] = useState<'credit' | 'debit'>(initialType);
  const [noteDateIso, setNoteDateIso] = useState<string>(() => dateStringToIso(''));
  const [reason, setReason] = useState<string>(
    initialType === 'credit' ? '01 - Sales Return / Defective Glass' : '01 - Post-Supply Price Revision / Extra Charge'
  );
  const [hsnCode, setHsnCode] = useState<string>(
    invoice.items[0]?.hsnCode || invoiceSettings?.hsnCode || '39252000'
  );
  const [taxableAmount, setTaxableAmount] = useState<number>(0);
  const [gstRate, setGstRate] = useState<number>(invoiceSettings?.defaultGstRate ?? 18);
  const [notes, setNotes] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    setNoteType(initialType);
    setNoteDateIso(dateStringToIso(''));
    setReason(
      initialType === 'credit'
        ? 'Sales Return / Rate Reduction / Post-Sale Discount'
        : 'Short Billing / Extra Site Fabrication Charge'
    );
    setHsnCode(invoice.items[0]?.hsnCode || invoiceSettings?.hsnCode || '39252000');
    setTaxableAmount(0);
    setGstRate(invoiceSettings?.defaultGstRate ?? 18);
    setNotes('');
  }, [isOpen, initialType, invoice, invoiceSettings]);

  if (!isOpen) return null;

  const prefix =
    noteType === 'credit'
      ? invoiceSettings?.creditNotePrefix || 'CN'
      : invoiceSettings?.debitNotePrefix || 'DN';
  const noteNumber = getNextNoteNumber(
    existingNotes,
    noteType,
    prefix,
    invoiceSettings?.startingNoteSequence ?? 1
  );

  const scheme =
    invoice.taxSnapshot?.taxpayerScheme ||
    businessProfile.taxpayerScheme ||
    invoiceSettings?.taxpayerScheme ||
    'regular';
  const treat = explainSupplyTaxTreatment({
    sellerGstin: businessProfile.gstin,
    sellerState: businessProfile.state,
    customerGstin: invoice.customer.gstin,
    shipToGstin: invoice.shipToGstin || invoice.customer.shippingGstin,
    customerState: invoice.customer.shippingState || invoice.customer.state,
    placeOfSupply: invoice.placeOfSupply,
    customerType: invoice.customer.customerType,
    taxpayerScheme: scheme,
  });

  const cleanTaxable = roundCurrency(Math.max(0, Number(taxableAmount) || 0));
  const effectiveRate = scheme === 'regular' ? Math.max(0, Number(gstRate) || 0) : 0;
  const totalGst = roundCurrency(cleanTaxable * (effectiveRate / 100));
  const cgst = treat.supplyType === 'intra' ? roundCurrency(totalGst / 2) : 0;
  const sgst = treat.supplyType === 'intra' ? roundCurrency(totalGst - cgst) : 0;
  const igst = treat.supplyType === 'inter' ? totalGst : 0;
  const grandTotal = roundCurrency(cleanTaxable + cgst + sgst + igst);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (cleanTaxable <= 0 || !reason.trim()) return;

    const note: CreditDebitNote = {
      id: `note-${Date.now()}`,
      noteNumber,
      type: noteType,
      noteDate: isoToDisplayDate(noteDateIso),
      originalInvoiceId: invoice.id,
      originalInvoiceNumber: invoice.invoiceNumber,
      originalInvoiceDate: invoice.date,
      customerName: invoice.customer.companyName || invoice.customer.name,
      customerGstin: invoice.customer.gstin,
      placeOfSupply: invoice.placeOfSupply,
      supplyType: treat.supplyType,
      hsnCode: hsnCode.trim() || '39252000',
      reason: reason.trim(),
      taxableAmount: cleanTaxable,
      gstRate: effectiveRate,
      cgst,
      sgst,
      igst,
      totalAmount: grandTotal,
      status: 'issued',
      notes: notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    onSaveNote(note);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
        <div className="p-4 sm:px-5 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {noteType === 'credit' ? (
              <FileMinus className="w-5 h-5 text-amber-400" />
            ) : (
              <FilePlus2 className="w-5 h-5 text-emerald-400" />
            )}
            <div>
              <h3 className="text-sm font-bold">
                Issue GST {noteType === 'credit' ? 'Credit Note' : 'Debit Note'}
              </h3>
              <p className="text-[11px] text-slate-300 font-mono">
                Ref: {invoice.invoiceNumber} • {invoice.customer.companyName || invoice.customer.name}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setNoteType('credit')}
              className={`h-9 rounded-lg font-bold border transition-colors cursor-pointer ${
                noteType === 'credit'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              Credit Note (Reduce Bill)
            </button>
            <button
              type="button"
              onClick={() => setNoteType('debit')}
              className={`h-9 rounded-lg font-bold border transition-colors cursor-pointer ${
                noteType === 'debit'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              Debit Note (Add Charge)
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Note Number</label>
              <div className="h-9 px-3 rounded-lg bg-slate-100 border border-slate-200 flex items-center font-mono font-bold text-slate-800">
                {noteNumber}
              </div>
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Note Date</label>
              <input
                type="date"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white"
                value={noteDateIso}
                onChange={(e) => setNoteDateIso(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">GST Reason (Required for Audit / GSTR-1)</label>
            <input
              type="text"
              required
              className="w-full h-9 px-3 rounded-lg border border-slate-300 text-slate-900 bg-white"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Taxable Value (₹)</label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 bg-white"
                value={taxableAmount || ''}
                onChange={(e) => setTaxableAmount(parseFloat(e.target.value) || 0)}
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">GST Rate (%)</label>
              <select
                disabled={scheme !== 'regular'}
                className="w-full h-9 px-2 rounded-lg border border-slate-300 font-mono font-bold text-slate-900 bg-white"
                value={effectiveRate}
                onChange={(e) => setGstRate(Number(e.target.value))}
              >
                <option value={0}>0% / Exempt</option>
                <option value={5}>5%</option>
                <option value={12}>12%</option>
                <option value={18}>18%</option>
                <option value={28}>28%</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">HSN / SAC</label>
              <input
                type="text"
                maxLength={8}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono text-slate-900 bg-white"
                value={hsnCode}
                onChange={(e) => setHsnCode(e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 8))}
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1 font-mono text-[11px]">
            <div className="text-slate-500 font-sans mb-1">{treat.supplyReason}</div>
            <div className="flex justify-between">
              <span className="font-sans text-slate-600">Taxable Adjustment:</span>
              <span>{formatINR(cleanTaxable)}</span>
            </div>
            {treat.supplyType === 'intra' ? (
              <div className="flex justify-between">
                <span className="font-sans text-slate-600">CGST + SGST ({effectiveRate}%):</span>
                <span>{formatINR(cgst + sgst)}</span>
              </div>
            ) : treat.supplyType === 'inter' ? (
              <div className="flex justify-between">
                <span className="font-sans text-slate-600">IGST ({effectiveRate}%):</span>
                <span>{formatINR(igst)}</span>
              </div>
            ) : null}
            <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200 text-xs">
              <span className="font-sans">Total Note Value:</span>
              <span>{formatINR(grandTotal)}</span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={cleanTaxable <= 0}
              className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Issue {noteType === 'credit' ? 'Credit' : 'Debit'} Note</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
