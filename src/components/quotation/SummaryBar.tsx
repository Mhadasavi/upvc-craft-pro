import React from 'react';
import {
  BusinessProfile,
  Customer,
  DiscountType,
  ExtraCharge,
  QuotationItem,
  SupplyNature,
} from '../../types';
import {
  computeMultiRateInvoiceSummary,
  explainSupplyTaxTreatment,
  formatINR,
  formatRoundOff,
} from '../../utils/calculations';
import { resolvePlaceOfSupply } from '../../utils/gstLookup';
import {
  FileText,
  Printer,
  MessageSquare,
  ArrowRight,
  Save,
  Receipt,
  Truck,
  Tag,
  Package,
  ArrowUpCircle,
} from 'lucide-react';

interface SummaryBarProps {
  items: QuotationItem[];
  customerName?: string;
  customer?: Customer;
  profile?: BusinessProfile;
  validUntilDate?: string;
  extraCharges?: ExtraCharge[];
  gstRate?: number;
  billDiscountType?: DiscountType;
  billDiscountValue?: number;
  onChangeBillDiscount?: (type: DiscountType, value: number) => void;
  supplyNature?: SupplyNature;
  onChangeSupplyNature?: (nature: SupplyNature) => void;
  autoRoundOff?: boolean;
  onToggleRoundOff?: (enabled: boolean) => void;
  onToggleWaiveFitting?: (waive: boolean) => void;
  onSaveQuotation?: () => void;
  onSavePdf: () => void;
  onSendWhatsApp: () => void;
  onFinalizeInvoice: () => void;
}

export const SummaryBar: React.FC<SummaryBarProps> = ({
  items,
  customerName,
  customer,
  profile,
  validUntilDate,
  extraCharges = [],
  gstRate = 18,
  billDiscountType = 'percent',
  billDiscountValue = 0,
  onChangeBillDiscount,
  supplyNature = 'composite_installation',
  onChangeSupplyNature,
  autoRoundOff = true,
  onToggleRoundOff,
  onToggleWaiveFitting,
  onSaveQuotation,
  onSavePdf,
  onSendWhatsApp,
  onFinalizeInvoice,
}) => {
  const totalUnits = items.reduce((acc, i) => acc + i.quantity, 0);
  const totalArea = items.reduce((acc, i) => acc + i.totalAreaSqFt, 0);
  const hasItems = items.length > 0;

  let materialBaseTotal = 0;
  let siteFittingTotal = 0;

  const anyItemHasFitting = items.some((i) => i.accessories.siteFitting && i.pricingMode !== 'fixed_unit');

  items.forEach((item) => {
    const isFixedUnit = item.pricingMode === 'fixed_unit';
    const fittingRate =
      item.fittingCostPerSqFt !== undefined
        ? item.fittingCostPerSqFt
        : item.accessories.siteFitting
        ? 40
        : 0;
    const itemFitting = !isFixedUnit && item.accessories.siteFitting ? item.totalAreaSqFt * fittingRate : 0;
    siteFittingTotal += itemFitting;
    materialBaseTotal += item.itemTotal - itemFitting;
  });

  const extraChargesTotal = extraCharges.reduce(
    (acc, c) => acc + (Number(c.amount) || 0),
    0
  );

  const resolvedPos =
    resolvePlaceOfSupply(customer?.shippingState || customer?.state, customer?.gstin) ||
    resolvePlaceOfSupply(profile?.state, profile?.gstin) ||
    '';
  const treatment = explainSupplyTaxTreatment({
    sellerGstin: profile?.gstin,
    sellerState: profile?.state,
    customerGstin: customer?.gstin,
    shipToGstin: customer?.shippingGstin,
    customerState: customer?.shippingState || customer?.state,
    placeOfSupply: resolvedPos,
    customerType: customer?.customerType,
    taxpayerScheme: profile?.taxpayerScheme || 'regular',
  });
  const taxSnap = computeMultiRateInvoiceSummary({
    items,
    extraCharges,
    billDiscountType,
    billDiscountValue,
    taxpayerScheme: profile?.taxpayerScheme || 'regular',
    defaultGstRate: gstRate,
    isIntraState: treatment.isIntraState,
    supplyReason: treatment.supplyReason,
    applyRoundOff: autoRoundOff,
    profile,
    placeOfSupply: resolvedPos,
  });
  const { taxableSubtotal, totalGst: gstAmount, cgstTotal, sgstTotal, igstTotal, roundOff, grandTotal } = taxSnap;

  return (
    <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-4 sm:p-6 flex flex-col gap-5 mt-3">
      {/* Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
            <Receipt className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900">Quotation Summary &amp; Tax Calculations</h4>
            <p className="text-[11px] text-slate-500 font-medium">
              Standard fabrication breakdown with itemized {gstRate}% GST (CGST + SGST)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-md bg-slate-100 text-slate-700">
            {totalUnits} Units • {totalArea.toFixed(1)} Sq.Ft Total Area
          </span>
          {customerName && (
            <span className="text-xs font-semibold text-slate-500 hidden sm:inline">
              Client: <strong className="text-slate-800">{customerName}</strong>
            </span>
          )}
        </div>
      </div>

      {/* 2-Column Ledger: Left has Scope Summary & Terms, Right has Exact Invoice-Style Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        {/* Left Column: Scope & Site Info */}
        <div className="flex flex-col gap-3 text-xs bg-slate-50/80 p-4 rounded-xl border border-slate-200/80">
          <div className="flex justify-between items-center text-slate-600">
            <span className="font-medium">Total Configured Items:</span>
            <span className="font-mono font-bold text-slate-900">
              {items.length} {items.length === 1 ? 'Typology' : 'Typologies'}
            </span>
          </div>
          <div className="flex justify-between items-center text-slate-600">
            <span className="font-medium">Total Fabrication Area:</span>
            <span className="font-mono font-bold text-slate-900">
              {totalArea.toFixed(1)} Sq.Ft ({totalUnits} Windows &amp; Doors)
            </span>
          </div>
          <div className="flex justify-between items-center text-slate-600">
            <span className="font-medium">Installation &amp; Weather Seal:</span>
            <span className="font-bold text-slate-800">
              {anyItemHasFitting
                ? siteFittingTotal === 0
                  ? 'Included Free in Scope (Waived ₹0)'
                  : 'Site Fitting Included'
                : 'Supply Only (No fitting)'}
            </span>
          </div>
          {extraCharges.length > 0 && (
            <div className="flex justify-between items-center text-slate-600">
              <span className="font-medium">Additional Charges:</span>
              <span className="font-bold text-slate-800">
                {extraCharges.length} {extraCharges.length === 1 ? 'charge' : 'charges'} ({formatINR(extraChargesTotal)})
              </span>
            </div>
          )}
          <div className="flex justify-between items-center text-slate-600">
            <span className="font-medium">Standard Delivery Timeline:</span>
            <span className="font-bold text-slate-800">10 to 14 Working Days</span>
          </div>
          {validUntilDate && (
            <div className="flex justify-between items-center text-slate-600">
              <span className="font-medium">Quotation Validity:</span>
              <span className="font-mono font-bold text-emerald-700">Valid until {validUntilDate}</span>
            </div>
          )}
          {onChangeSupplyNature && (
            <div className="pt-2 border-t border-slate-200 flex flex-col gap-1">
              <label className="text-[10.5px] font-bold uppercase text-slate-500">
                GST Supply Nature Classification
              </label>
              <select
                value={supplyNature}
                onChange={(e) => onChangeSupplyNature(e.target.value as SupplyNature)}
                className="h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
              >
                <option value="composite_installation">Composite Supply: Goods + Installation (HSN 39252000)</option>
                <option value="goods">Supply of Fabricated Windows/Doors Only (Goods)</option>
                <option value="service">Pure Installation / Repair Service (SAC 9954xx)</option>
              </select>
            </div>
          )}
          <div className="text-[10.5px] text-slate-500 pt-1">
            {treatment.supplyReason}
          </div>
        </div>

        {/* Right Column: GST Calculation & Grand Total Ledger (IDENTICAL TO INVOICE) */}
        <div className="flex flex-col gap-2 text-xs font-mono">
          <div className="flex justify-between items-center text-slate-700">
            <span className="font-sans font-medium text-slate-600">Material &amp; Fabrication Base:</span>
            <span className="font-semibold text-slate-900">{formatINR(materialBaseTotal)}</span>
          </div>

          {/* Site Fitting & Weather Seal with Waive/Restore Toggle (Placed with label) */}
          <div className="flex justify-between items-center text-slate-700">
            <div className="flex items-center gap-2 font-sans flex-wrap">
              <span className="font-medium text-slate-600">Installation Charges:</span>
              {onToggleWaiveFitting && anyItemHasFitting && (
                siteFittingTotal > 0 ? (
                  <button
                    type="button"
                    onClick={() => onToggleWaiveFitting(true)}
                    className="px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold border border-blue-200 transition-colors cursor-pointer"
                    title="Waive installation fee for this entire quote"
                  >
                    Waive Off
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold border border-emerald-200">
                      Waived Off (₹0)
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleWaiveFitting(false)}
                      className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-semibold transition-colors cursor-pointer"
                      title="Charge standard ₹40/sq.ft fitting fee"
                    >
                      Restore ₹40
                    </button>
                  </div>
                )
              )}
            </div>
            <span className="font-semibold text-slate-900">
              {formatINR(siteFittingTotal)}
            </span>
          </div>

          {/* Itemized Extra Charges (Transportation, Crane, Custom, etc.) */}
          {extraCharges.map((charge) => {
            const labelLower = (charge.label || '').toLowerCase();
            const isTransport =
              labelLower.includes('transport') ||
              labelLower.includes('freight') ||
              labelLower.includes('tempo') ||
              labelLower.includes('delivery') ||
              labelLower.includes('vehicle');
            const isLoading =
              labelLower.includes('loading') ||
              labelLower.includes('unloading') ||
              labelLower.includes('handling') ||
              labelLower.includes('labor') ||
              labelLower.includes('labour');
            const isCrane =
              labelLower.includes('crane') ||
              labelLower.includes('hoist') ||
              labelLower.includes('lifting');

            return (
              <div key={charge.id} className="flex justify-between items-center text-slate-700 bg-amber-50/60 -mx-1 px-1 py-0.5 rounded">
                <span className="font-sans text-slate-700 flex items-center gap-1">
                  {isTransport ? (
                    <Truck className="w-3 h-3 text-amber-600 shrink-0" />
                  ) : isLoading ? (
                    <Package className="w-3 h-3 text-blue-600 shrink-0" />
                  ) : isCrane ? (
                    <ArrowUpCircle className="w-3 h-3 text-purple-600 shrink-0" />
                  ) : (
                    <Tag className="w-3 h-3 text-slate-500 shrink-0" />
                  )}
                  <span className="truncate max-w-[200px]">{charge.label || 'Additional Charge'}:</span>
                </span>
                <span className="font-semibold text-slate-900">{formatINR(charge.amount || 0)}</span>
              </div>
            );
          })}

          {/* Item & Bill-Level Discounts */}
          {taxSnap.itemDiscountTotal > 0 && (
            <div className="flex justify-between items-center text-rose-700">
              <span className="font-sans font-semibold">Item-Level Discounts:</span>
              <span className="font-semibold">-{formatINR(taxSnap.itemDiscountTotal)}</span>
            </div>
          )}

          {onChangeBillDiscount && (
            <div className="flex justify-between items-center gap-2 text-slate-700">
              <span className="font-sans font-medium text-slate-600">Bill-Level Discount:</span>
              <div className="flex items-center gap-1">
                <select
                  value={billDiscountType}
                  onChange={(e) => onChangeBillDiscount(e.target.value as DiscountType, billDiscountValue)}
                  className="h-7 px-1.5 rounded border border-slate-300 bg-white text-[11px] font-bold text-slate-800"
                >
                  <option value="percent">%</option>
                  <option value="amount">₹</option>
                </select>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  placeholder="0"
                  value={billDiscountValue || ''}
                  onChange={(e) => onChangeBillDiscount(billDiscountType, Math.max(0, Number(e.target.value) || 0))}
                  className="w-20 h-7 px-2 rounded border border-slate-300 bg-white text-right font-mono text-xs font-bold text-slate-900"
                />
              </div>
            </div>
          )}

          {taxSnap.billDiscountAmount > 0 && (
            <div className="flex justify-between items-center text-rose-700">
              <span className="font-sans font-semibold">Bill Discount Applied:</span>
              <span className="font-semibold">-{formatINR(taxSnap.billDiscountAmount)}</span>
            </div>
          )}

          {/* Subtotal */}
          <div className="flex justify-between items-center text-slate-800 pt-1.5 border-t border-slate-200">
            <span className="font-sans font-semibold text-slate-900">Taxable Subtotal:</span>
            <span className="font-bold text-slate-900">{formatINR(taxableSubtotal)}</span>
          </div>

          {taxSnap.supplyType === 'non_gst' ? (
            <div className="flex justify-between items-center text-slate-500">
              <span className="font-sans">GST ({taxSnap.documentType === 'bill_of_supply' ? 'Composition' : 'Non-GST'}):</span>
              <span className="font-semibold text-slate-700">₹0.00</span>
            </div>
          ) : taxSnap.supplyType === 'inter' ? (
            <div className="flex justify-between items-center text-slate-600">
              <span className="font-sans">IGST (Inter-State):</span>
              <span className="font-semibold text-slate-800">{formatINR(igstTotal)}</span>
            </div>
          ) : (
            <>
              <div className="flex justify-between items-center text-slate-600">
                <span className="font-sans">CGST (Central Tax):</span>
                <span className="font-semibold text-slate-800">{formatINR(cgstTotal)}</span>
              </div>
              <div className="flex justify-between items-center text-slate-600">
                <span className="font-sans">SGST (State Tax):</span>
                <span className="font-semibold text-slate-800">{formatINR(sgstTotal)}</span>
              </div>
            </>
          )}

          <div className="flex justify-between items-center text-slate-600">
            <span className="font-sans font-semibold text-slate-700">Total GST:</span>
            <span className="font-bold text-slate-900">{formatINR(gstAmount)}</span>
          </div>

          <div className="flex justify-between items-center text-slate-600">
            <label className="font-sans flex items-center gap-1.5 cursor-pointer select-none">
              {onToggleRoundOff && (
                <input
                  type="checkbox"
                  checked={autoRoundOff}
                  onChange={(e) => onToggleRoundOff(e.target.checked)}
                  className="rounded text-blue-600 focus:ring-blue-500 w-3.5 h-3.5 cursor-pointer"
                />
              )}
              <span>Round Off (Nearest ₹1):</span>
            </label>
            <span className="font-semibold text-slate-800">{formatRoundOff(roundOff)}</span>
          </div>

          {/* Grand Total Banner */}
          <div className="flex justify-between items-center py-2.5 px-3.5 bg-slate-900 text-white rounded-xl text-sm font-bold shadow-xs mt-1">
            <span className="font-sans text-xs tracking-wide uppercase text-slate-300">
              GRAND TOTAL (INCL. {gstRate}% GST):
            </span>
            <span className="text-emerald-400 font-mono text-base font-extrabold">{formatINR(grandTotal)}</span>
          </div>
        </div>
      </div>

      {/* Action Buttons Row at the End of Quotation */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
        {!hasItems ? (
          <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
            ⚠️ Add at least 1 window/door item to save, print, or generate invoice.
          </span>
        ) : (
          <span className="text-[11px] text-slate-400">
            Multi-rate GST, item/bill discounts &amp; inclusive/exclusive pricing synced with GST Invoice engine.
          </span>
        )}

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
          {onSaveQuotation && (
            <button
              onClick={onSaveQuotation}
              disabled={!hasItems}
              className={`h-11 sm:h-10 px-3 sm:px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-xs ${
                hasItems
                  ? 'bg-slate-900 hover:bg-slate-800 text-white active:scale-95 cursor-pointer'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed opacity-60'
              }`}
              type="button"
            >
              <Save className="w-4 h-4 text-emerald-400" />
              <span>Save Quotation</span>
            </button>
          )}

          <button
            onClick={onSavePdf}
            disabled={!hasItems}
            className={`h-11 sm:h-10 px-3 sm:px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-2xs ${
              hasItems
                ? 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800 cursor-pointer'
                : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-60'
            }`}
            type="button"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            <span>Print / Save PDF</span>
          </button>

          <button
            onClick={onSendWhatsApp}
            disabled={!hasItems}
            className={`h-11 sm:h-10 px-3 sm:px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-xs ${
              hasItems
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white active:scale-95 cursor-pointer'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed opacity-60'
            }`}
            type="button"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Share WhatsApp</span>
          </button>

          <button
            onClick={() => onFinalizeInvoice()}
            disabled={!hasItems}
            className={`h-11 sm:h-10 px-4 sm:px-5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-md ${
              hasItems
                ? 'bg-blue-600 hover:bg-blue-700 text-white active:scale-95 cursor-pointer'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed opacity-60'
            }`}
            type="button"
          >
            <span>Create GST Invoice</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
