import React from 'react';
import { OrgRole, PricingMode } from '../../types';
import { canViewCostAndMargins } from '../../core/tenancy';
import { formatINR } from '../../utils/calculations';
import { Receipt, RotateCcw } from 'lucide-react';

interface LivePricingCardProps {
  totalAreaSqFt: number;
  quantity: number;
  ratePerSqFt: number;
  defaultRatePerSqFt: number;
  pricingMode: PricingMode;
  customRatePerSqFt: number;
  fixedUnitPrice: number;
  hasSteelReinforcement?: boolean;
  hasGeorgianBars?: boolean;
  onChangePricingMode: (mode: PricingMode) => void;
  onChangeCustomRate: (rate: number) => void;
  onChangeFixedUnitPrice: (price: number) => void;
  materialBase: number;
  hardwareTotal: number;
  fittingTotal: number;
  meshTotal: number;
  subtotal: number;
  gstAmount: number;
  totalWithGst: number;
  orgRole?: OrgRole;
}

export const LivePricingCard: React.FC<LivePricingCardProps> = ({
  totalAreaSqFt,
  quantity,
  ratePerSqFt,
  defaultRatePerSqFt,
  pricingMode,
  customRatePerSqFt,
  fixedUnitPrice,
  hasSteelReinforcement = false,
  hasGeorgianBars = false,
  onChangePricingMode,
  onChangeCustomRate,
  onChangeFixedUnitPrice,
  materialBase,
  hardwareTotal,
  fittingTotal,
  meshTotal,
  subtotal,
  gstAmount,
  totalWithGst,
  orgRole,
}) => {
  const isFixedUnit = pricingMode === 'fixed_unit';
  const isCustomSqFt = pricingMode === 'custom_sqft';
  const showCostBreakdown = canViewCostAndMargins(orgRole);

  // Compute actual effective rate applied to materialBase so displayed math always reconciles 1:1
  const steelSurcharge = !isFixedUnit && hasSteelReinforcement ? 15 : 0;
  const georgianSurcharge = !isFixedUnit && hasGeorgianBars ? 35 : 0;
  const effectiveMaterialRate = Math.max(0, ratePerSqFt) + steelSurcharge + georgianSurcharge;
  const surchargeParts = [
    steelSurcharge > 0 ? `+ ₹${steelSurcharge} Steel` : null,
    georgianSurcharge > 0 ? `+ ₹${georgianSurcharge} Grill` : null,
  ].filter(Boolean);
  const effectiveInstallMeshRate =
    !isFixedUnit && totalAreaSqFt > 0 && fittingTotal + meshTotal > 0
      ? Math.round(((fittingTotal + meshTotal) / totalAreaSqFt) * 100) / 100
      : 0;

  return (
    <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-4 flex flex-col gap-3">
      {/* Header & 3-Mode Pricing Switcher */}
      <div className="flex flex-wrap items-center justify-between pb-2.5 border-b border-slate-100 gap-2">
        <span className="text-xs font-bold text-slate-900 uppercase tracking-wide flex items-center gap-1.5 tabular-nums">
          <Receipt className="w-4 h-4 text-emerald-700" />
          {showCostBreakdown ? 'Item Cost Calculation' : 'Customer Selling Price'} ({totalAreaSqFt.toFixed(2)} Sq.Ft •{' '}
          {quantity} {quantity === 1 ? 'Unit' : 'Units'})
        </span>

        {showCostBreakdown ? (
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => onChangePricingMode('auto')}
              className={`px-2.5 py-1 rounded-md transition-all cursor-pointer tabular-nums ${
                pricingMode === 'auto'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title={`Use Master Rate Sheet (₹${defaultRatePerSqFt}/sq.ft)`}
            >
              Auto (₹{defaultRatePerSqFt})
            </button>
            <button
              type="button"
              onClick={() => onChangePricingMode('custom_sqft')}
              className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                isCustomSqFt
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Set custom ₹/sq.ft rate for this item"
            >
              Custom ₹/sq.ft
            </button>
            <button
              type="button"
              onClick={() => onChangePricingMode('fixed_unit')}
              className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                isFixedUnit
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Set fixed lump-sum price per window/door unit"
            >
              Fixed ₹/Unit
            </button>
          </div>
        ) : (
          <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
            Staff View • Cost Breakdown Hidden
          </span>
        )}
      </div>

      {/* Custom Price Override Bar (hidden for staff) */}
      {showCostBreakdown && isCustomSqFt && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-blue-50/75 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-blue-900">Custom Rate per Sq.Ft:</span>
            <div className="inline-flex items-center bg-white border border-blue-200 rounded-lg px-2 h-8 shadow-2xs">
              <span className="text-slate-400 font-semibold mr-1">₹</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={customRatePerSqFt}
                onChange={(e) => onChangeCustomRate(Math.max(0, Number(e.target.value) || 0))}
                className="w-14 tabular-nums font-bold text-blue-900 bg-transparent focus:outline-none text-xs"
                aria-label="Custom rate per sq.ft"
              />
              <span className="text-[10px] text-slate-400 ml-1">/sq.ft</span>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-blue-800 tabular-nums">
            <span>Sheet rate: ₹{defaultRatePerSqFt}/sq.ft</span>
            <button
              type="button"
              onClick={() => onChangePricingMode('auto')}
              className="px-2 py-1 rounded bg-white hover:bg-blue-100 text-blue-700 font-semibold flex items-center gap-1 cursor-pointer shadow-2xs"
              title="Reset to Master Rate Sheet"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      )}

      {showCostBreakdown && isFixedUnit && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-indigo-50/75 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-indigo-950">Fixed Price per Unit:</span>
            <div className="inline-flex items-center bg-white border border-indigo-200 rounded-lg px-2 h-8 shadow-2xs">
              <span className="text-slate-400 font-semibold mr-1">₹</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={fixedUnitPrice}
                onChange={(e) => onChangeFixedUnitPrice(Math.max(0, Number(e.target.value) || 0))}
                className="w-20 tabular-nums font-bold text-indigo-900 bg-transparent focus:outline-none text-xs"
                aria-label="Fixed price per unit"
              />
              <span className="text-[10px] text-slate-400 ml-1">/unit</span>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-indigo-800 tabular-nums">
            <span>All-inclusive × {quantity} {quantity === 1 ? 'unit' : 'units'}</span>
            <button
              type="button"
              onClick={() => onChangePricingMode('auto')}
              className="px-2 py-1 rounded bg-white hover:bg-indigo-100 text-indigo-700 font-semibold flex items-center gap-1 cursor-pointer shadow-2xs"
              title="Reset to Master Rate Sheet"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      )}

      {/* Breakdown Metrics */}
      {showCostBreakdown ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs items-center">
          {/* Profile + Glass OR Fixed Lump-Sum */}
          <div className="flex flex-col">
            <span className="text-slate-500 text-[11px] font-medium">
              {isFixedUnit ? 'Fixed Unit Total' : 'Profile + Glass Base'}
            </span>
            <span className="tabular-nums font-bold text-slate-900 text-sm">{formatINR(materialBase)}</span>
            <span className="text-[10.5px] text-slate-500 tabular-nums leading-snug">
              {isFixedUnit
                ? `${quantity} ${quantity === 1 ? 'unit' : 'units'} × ₹${fixedUnitPrice.toLocaleString('en-IN')}`
                : surchargeParts.length > 0
                ? `${totalAreaSqFt.toFixed(2)} sq.ft × ₹${effectiveMaterialRate} (₹${ratePerSqFt} ${surchargeParts.join(' ')})`
                : `${totalAreaSqFt.toFixed(2)} sq.ft × ₹${effectiveMaterialRate}`}
            </span>
          </div>

          {/* Hardware & Locks */}
          <div className="flex flex-col">
            <span className="text-slate-500 text-[11px] font-medium">Hardware &amp; Rollers</span>
            <span className="tabular-nums font-bold text-slate-900 text-sm">
              {isFixedUnit ? 'Included' : formatINR(hardwareTotal)}
            </span>
            <span className="text-[10.5px] text-slate-500 tabular-nums leading-snug">
              {isFixedUnit
                ? 'In fixed unit price'
                : hardwareTotal === 0
                ? 'None selected'
                : `${quantity} ${quantity === 1 ? 'set' : 'sets'} included`}
            </span>
          </div>

          {/* Fitting & Mesh */}
          <div className="flex flex-col">
            <span className="text-slate-500 text-[11px] font-medium">Installation &amp; Mesh</span>
            <span className="tabular-nums font-bold text-slate-900 text-sm">
              {isFixedUnit ? 'Included' : formatINR(fittingTotal + meshTotal)}
            </span>
            {isFixedUnit ? (
              <span className="text-[10.5px] text-slate-500 tabular-nums leading-snug">In fixed unit price</span>
            ) : effectiveInstallMeshRate > 0 ? (
              <span className="text-[10.5px] text-slate-500 tabular-nums leading-snug">
                {totalAreaSqFt.toFixed(2)} sq.ft × ₹{effectiveInstallMeshRate}
              </span>
            ) : null}
          </div>

          {/* Item Total Box */}
          <div className="flex flex-col items-end justify-center bg-emerald-50/80 px-3 py-2 rounded-lg">
            <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wide">Item Subtotal</span>
            <span className="tabular-nums text-base font-bold text-emerald-900">{formatINR(subtotal)}</span>
            <div className="w-full border-t border-emerald-200/70 my-1" />
            <div className="flex flex-col items-end text-[10px] leading-tight tabular-nums">
              <span className="text-emerald-700 font-medium">+18% GST: {formatINR(gstAmount)}</span>
              <span className="text-emerald-900 font-semibold">Incl. GST: {formatINR(totalWithGst)}</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="flex flex-col justify-center bg-slate-50 px-3 py-2 rounded-lg">
            <span className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-wide">
              Configured Area &amp; Units
            </span>
            <span className="tabular-nums font-bold text-slate-900 text-sm">
              {totalAreaSqFt.toFixed(2)} Sq.Ft ({quantity} {quantity === 1 ? 'Unit' : 'Units'})
            </span>
            <span className="text-[10px] text-slate-500">Customer-facing quote total</span>
          </div>

          <div className="flex flex-col items-end justify-center bg-emerald-50/80 px-3 py-2 rounded-lg">
            <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wide">
              Customer Selling Price
            </span>
            <span className="tabular-nums text-base font-bold text-emerald-900">{formatINR(subtotal)}</span>
            <div className="w-full border-t border-emerald-200/70 my-1" />
            <span className="text-[10px] text-emerald-700 tabular-nums font-medium">
              +GST: {formatINR(gstAmount)} • Incl. GST: {formatINR(totalWithGst)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
