import React, { useState } from 'react';
import { Customer, DiscountType, PricingMode, QuotationItem, TaxCategory, TaxPricingMode } from '../../types';
import { MiniDiagramThumbnail } from '../diagram/MiniDiagramThumbnail';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { formatDimension, formatINR, formatSashMixLabel } from '../../utils/calculations';
import { Edit2, Copy, Trash2, Download, Printer, Table, Check, X } from 'lucide-react';

interface QuotationTableProps {
  items: QuotationItem[];
  customer: Customer;
  defaultHsn?: string;
  defaultGstRate?: number;
  onEditItem: (item: QuotationItem) => void;
  onDuplicateItem: (item: QuotationItem) => void;
  onDeleteItem: (itemId: string) => void;
  onUpdateItemPrice?: (itemId: string, mode: PricingMode, value: number) => void;
  onUpdateItemTaxAndDiscount?: (itemId: string, patch: Partial<QuotationItem>) => void;
  onOpenCutList: () => void;
  onOpenPrintPreview?: () => void;
}

export const QuotationTable: React.FC<QuotationTableProps> = ({
  items,
  customer,
  defaultHsn = '39252000',
  defaultGstRate = 18,
  onEditItem,
  onDuplicateItem,
  onDeleteItem,
  onUpdateItemPrice,
  onUpdateItemTaxAndDiscount,
  onOpenCutList,
  onOpenPrintPreview,
}) => {
  const totalUnits = items.reduce((acc, item) => acc + item.quantity, 0);
  const totalArea = items.reduce((acc, item) => acc + item.totalAreaSqFt, 0);

  // Inline quick price edit state
  const [inlinePriceItemId, setInlinePriceItemId] = useState<string | null>(null);
  const [inlineMode, setInlineMode] = useState<PricingMode>('custom_sqft');
  const [inlineVal, setInlineVal] = useState<string>('0');
  const [itemToDelete, setItemToDelete] = useState<QuotationItem | null>(null);

  const startInlinePriceEdit = (item: QuotationItem) => {
    const mode: PricingMode = item.pricingMode === 'fixed_unit' ? 'fixed_unit' : 'custom_sqft';
    const currentVal =
      mode === 'fixed_unit'
        ? item.fixedUnitPrice ?? Math.round((item.itemTotal / (item.quantity || 1)) * 100) / 100
        : item.ratePerSqFt;
    setInlinePriceItemId(item.id);
    setInlineMode(mode);
    setInlineVal(String(currentVal));
  };

  const commitInlinePriceEdit = (itemId: string) => {
    if (!onUpdateItemPrice) return;
    const num = Math.max(0, parseFloat(inlineVal) || 0);
    onUpdateItemPrice(itemId, inlineMode, num);
    setInlinePriceItemId(null);
  };

  const renderItemSpecsBadges = (item: QuotationItem) => {
    const casementPanelLabel =
      item.typologyId === 'casement-openable-win'
        ? (item.panelCount || 1) >= 2
          ? `${item.panelCount} Panels (Double)`
          : '1 Panel (Single)'
        : null;
    const isSlidingItem = item.typologyId.includes('sliding') && item.typologyId !== 'combination-win';
    const sashMixLabel = isSlidingItem ? formatSashMixLabel(item.sashTypes) : null;
    const slidingBadgeLabel = isSlidingItem
      ? `${item.trackCount || 2}T • ${item.panelCount || 2}S${sashMixLabel ? ` (${sashMixLabel})` : ''}`
      : null;

    const hardwareTags = [
      item.accessories?.crescentLock ? 'Crescent Lock' : null,
      item.accessories?.heavyDutyRollers ? 'Brass Rollers' : null,
      item.accessories?.siteFitting ? 'Site Fitting' : null,
      item.accessories?.mosquitoMesh ? 'SS 304 Mesh' : null,
      item.accessories?.steelReinforcement ? 'Steel Core' : null,
      item.accessories?.georgianBars ? 'Georgian Grill' : null,
    ].filter(Boolean);

    return (
      <>
        <div className="flex flex-wrap items-center gap-1.5 mt-1">
          {casementPanelLabel && (
            <span className="font-mono text-[10.5px] bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded font-semibold border border-indigo-200/60">
              {casementPanelLabel}
            </span>
          )}
          {slidingBadgeLabel && (
            <span className="font-mono text-[10.5px] bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded font-semibold border border-indigo-200/60">
              {slidingBadgeLabel}
            </span>
          )}
          {item.profileBrand && (
            <span className="font-mono text-[10.5px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 font-medium">
              {item.profileBrand}
            </span>
          )}
          {item.glassPackage && (
            <span className="font-mono text-[10.5px] bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded font-medium border border-blue-200/50">
              {item.glassPackage}
            </span>
          )}
        </div>
        {hardwareTags.length > 0 && (
          <div className="text-[10.5px] text-slate-500 mt-1">
            {hardwareTags.join(' • ')}
          </div>
        )}
      </>
    );
  };

  const renderItemTaxDiscountControls = (item: QuotationItem, isMobile = false) => {
    if (!onUpdateItemTaxAndDiscount) return null;
    const controlHeight = isMobile ? 'h-8 text-[11px]' : 'h-6 text-[10px]';
    return (
      <div className={`flex flex-wrap items-center gap-1.5 ${isMobile ? 'mt-2' : 'mt-1.5'}`}>
        <input
          type="text"
          maxLength={8}
          aria-label={`HSN code for ${item.name}`}
          value={item.hsnCode || defaultHsn}
          onChange={(e) =>
            onUpdateItemTaxAndDiscount(item.id, {
              hsnCode: e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 8),
            })
          }
          className={`${controlHeight} w-20 px-1.5 rounded border border-slate-200 bg-slate-50 font-mono font-bold text-slate-700`}
          title="Item HSN / SAC Code"
        />
        <select
          aria-label={`GST rate for ${item.name}`}
          value={
            item.taxCategory && item.taxCategory !== 'taxable'
              ? item.taxCategory
              : String(item.gstRate !== undefined ? item.gstRate : defaultGstRate)
          }
          onChange={(e) => {
            const val = e.target.value;
            if (val === 'exempt' || val === 'nil' || val === 'non_gst') {
              onUpdateItemTaxAndDiscount(item.id, {
                taxCategory: val as TaxCategory,
                gstRate: 0,
              });
            } else {
              onUpdateItemTaxAndDiscount(item.id, {
                taxCategory: 'taxable',
                gstRate: Number(val) || 0,
              });
            }
          }}
          className={`${controlHeight} px-1.5 rounded border border-slate-200 bg-white font-mono font-bold text-slate-700`}
          title="Item GST Rate"
        >
          <option value="0">0% GST</option>
          <option value="5">5% GST</option>
          <option value="12">12% GST</option>
          <option value="18">18% GST</option>
          <option value="28">28% GST</option>
          <option value="exempt">Exempt</option>
          <option value="nil">Nil</option>
          <option value="non_gst">Non-GST</option>
        </select>
        <select
          aria-label={`Tax pricing mode for ${item.name}`}
          value={item.taxPricingMode || 'exclusive'}
          onChange={(e) =>
            onUpdateItemTaxAndDiscount(item.id, {
              taxPricingMode: e.target.value as TaxPricingMode,
            })
          }
          className={`${controlHeight} px-1.5 rounded border border-slate-200 bg-white font-semibold text-slate-700`}
          title="Tax Pricing Mode (Exclusive vs Inclusive)"
        >
          <option value="exclusive">+GST Excl</option>
          <option value="inclusive">GST Incl</option>
        </select>
        <div className="inline-flex items-center border border-slate-200 rounded bg-white overflow-hidden">
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            aria-label={`Discount for ${item.name}`}
            placeholder="Disc"
            value={item.discountValue || ''}
            onChange={(e) =>
              onUpdateItemTaxAndDiscount(item.id, {
                discountValue: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className={`${controlHeight} w-12 px-1.5 font-mono text-right text-slate-800 focus:outline-none`}
            title="Item Discount"
          />
          <select
            aria-label={`Discount unit for ${item.name}`}
            value={item.discountType || 'percent'}
            onChange={(e) =>
              onUpdateItemTaxAndDiscount(item.id, {
                discountType: e.target.value as DiscountType,
              })
            }
            className={`${controlHeight} px-1.5 bg-slate-50 border-l border-slate-200 font-mono font-bold text-slate-700`}
          >
            <option value="percent">%</option>
            <option value="amount">₹</option>
          </select>
        </div>
      </div>
    );
  };

  const renderInlinePriceControl = (item: QuotationItem, align: 'left' | 'right' = 'right') => {
    const isFixed = item.pricingMode === 'fixed_unit';
    const isCustomSqFt = item.pricingMode === 'custom_sqft';
    const isEditingInline = inlinePriceItemId === item.id;
    const alignClass = align === 'left' ? 'items-start' : 'items-end';

    if (isEditingInline) {
      return (
        <div className={`inline-flex flex-col ${alignClass} gap-1 bg-slate-50 p-1.5 rounded-lg border border-blue-300 mt-1`}>
          <div className="flex items-center gap-1">
            <select
              value={inlineMode}
              onChange={(e) => setInlineMode(e.target.value as PricingMode)}
              className="h-7 text-[10.5px] font-bold rounded border border-slate-300 bg-white px-1 text-slate-800"
            >
              <option value="custom_sqft">₹/sq.ft</option>
              <option value="fixed_unit">Fixed ₹/unit</option>
              <option value="auto">Auto Sheet</option>
            </select>
            {inlineMode !== 'auto' && (
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={inlineVal}
                onChange={(e) => setInlineVal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitInlinePriceEdit(item.id);
                  } else if (e.key === 'Escape') {
                    setInlinePriceItemId(null);
                  }
                }}
                className="w-20 h-7 px-1.5 rounded border border-blue-400 bg-white text-right font-mono text-xs font-bold text-slate-900 focus:outline-none"
                autoFocus
              />
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => commitInlinePriceEdit(item.id)}
              className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold flex items-center gap-0.5 cursor-pointer"
            >
              <Check className="w-3 h-3" /> Apply
            </button>
            <button
              type="button"
              onClick={() => setInlinePriceItemId(null)}
              className="p-0.5 rounded text-slate-500 hover:bg-slate-200 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className={`inline-flex flex-col ${alignClass} gap-0.5`}>
        <div className="flex items-center gap-1">
          <span className="font-mono font-semibold text-slate-800 text-[11px]">
            {isFixed
              ? `₹${(item.fixedUnitPrice ?? Math.round(item.itemTotal / (item.quantity || 1))).toLocaleString('en-IN')}/unit`
              : `₹${item.ratePerSqFt.toFixed(2)}/sq.ft`}
          </span>
          {onUpdateItemPrice && (
            <button
              type="button"
              onClick={() => startInlinePriceEdit(item)}
              className="p-0.5 text-slate-400 hover:text-blue-600 rounded transition-colors cursor-pointer"
              title="Edit custom rate or fixed unit price"
            >
              <Edit2 className="w-3 h-3" />
            </button>
          )}
        </div>
        {(isFixed || isCustomSqFt) && (
          <span
            className={`text-[9.5px] font-sans font-bold px-1.5 py-0.2 rounded ${
              isFixed
                ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                : 'bg-blue-50 text-blue-700 border border-blue-200'
            }`}
          >
            {isFixed ? 'Fixed Unit' : 'Custom Rate'}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="bg-white rounded-xl shadow-md border border-slate-200 overflow-hidden flex flex-col">
      {/* Table Header Bar */}
      <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold shadow-xs">
            <Table className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900 tracking-tight">Quotation Items List</h3>
              <span className="font-mono text-xs bg-blue-600 text-white font-bold px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0">
                {items.length} {items.length === 1 ? 'Item' : 'Items'} Configured ({totalUnits}{' '}
                {totalUnits === 1 ? 'Unit' : 'Units'})
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium">
              Combined Area: {totalArea.toFixed(2)} Sq.Ft • Prepared for {customer.companyName || customer.name}, {customer.city}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onOpenCutList}
            className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold text-xs flex items-center gap-1.5 hover:bg-slate-50 transition-colors shadow-2xs"
            type="button"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            <span>Cut-List (Workshop)</span>
          </button>

          {onOpenPrintPreview && (
            <button
              onClick={onOpenPrintPreview}
              className="h-9 px-3.5 rounded-lg bg-slate-900 text-white font-semibold text-xs flex items-center gap-1.5 hover:bg-slate-800 transition-colors shadow-xs"
              type="button"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Quotation</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile Card List (< md viewports) */}
      <div className="md:hidden divide-y divide-slate-100">
        {items.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-xs">
            Select a product typology and dimensions above, then tap <strong>Add Item</strong>.
          </div>
        ) : (
          items.map((item, index) => {
            const dims = formatDimension(item.widthInInches, item.heightInInches, item.unit);
            return (
              <div key={`m-${item.id}`} className="p-3.5 flex flex-col gap-2">
                <div className="flex items-start gap-3">
                  <div className="shrink-0">
                    <MiniDiagramThumbnail
                      typologyId={item.typologyId}
                      colorFoil={item.colorFoil}
                      panelCount={item.panelCount}
                      trackCount={item.trackCount}
                      sashTypes={item.sashTypes}
                      sashDirections={item.sashDirections}
                      openingDirection={item.openingDirection}
                      glassPackage={item.glassPackage}
                      hasMesh={item.accessories?.mosquitoMesh}
                      hasExhaustCutout={item.accessories?.exhaustFanCutout}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10.5px] font-bold text-slate-400">
                        #{String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="font-mono font-bold text-blue-700 text-sm">
                        {formatINR(item.itemTotal)}
                      </span>
                    </div>
                    <div className="font-bold text-slate-900 text-xs mt-0.5 leading-snug">
                      {item.name} {item.locationTag ? `(${item.locationTag})` : ''}
                    </div>
                    <div className="text-[11px] font-mono text-slate-600 mt-0.5">
                      {dims.imperial} ({dims.metric}) • {item.quantity} Qty • {item.totalAreaSqFt.toFixed(2)} Sq.Ft
                    </div>
                    <div className="mt-1">{renderInlinePriceControl(item, 'left')}</div>
                  </div>
                </div>

                {/* Full Profile, Glass, Hardware & Tax/HSN/Discount Controls (matching desktop) */}
                <div className="pt-1 border-t border-slate-100/80">
                  {renderItemSpecsBadges(item)}
                  {renderItemTaxDiscountControls(item, true)}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    onClick={() => onEditItem(item)}
                    className="h-8 px-2.5 rounded-lg bg-blue-50 text-blue-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    type="button"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    onClick={() => onDuplicateItem(item)}
                    className="h-8 px-2.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    type="button"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Duplicate</span>
                  </button>
                  <button
                    onClick={() => setItemToDelete(item)}
                    className="h-8 w-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center cursor-pointer"
                    aria-label={`Delete item ${index + 1}`}
                    type="button"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table Content */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-100/80 text-slate-600 font-semibold uppercase text-[11px] tracking-wider border-b border-slate-200">
              <th className="py-3 px-4 text-center w-12">#</th>
              <th className="py-3 px-4 text-center w-24">Preview</th>
              <th className="py-3 px-4">Window / Door Specification</th>
              <th className="py-3 px-4">Dimensions (W × H)</th>
              <th className="py-3 px-4 text-center">Qty</th>
              <th className="py-3 px-4 text-right">Area (Sq.Ft)</th>
              <th className="py-3 px-4 text-right">Rate / Unit Price</th>
              <th className="py-3 px-4 text-right">Amount (₹)</th>
              <th className="py-3 px-4 text-center w-28">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-900 text-xs">
            {items.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-slate-500 font-medium">
                  <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                      <Table className="w-5 h-5" />
                    </div>
                    <span className="font-bold text-slate-800 text-sm">Quotation Item List is Empty</span>
                    <span className="text-xs text-slate-400 leading-relaxed">
                      Select window/door typology and dimensions in the studio above, then click <strong>&quot;+ Add Item&quot;</strong> to add your first product.
                    </span>
                  </div>
                </td>
              </tr>
            ) : (
              items.map((item, index) => {
                const dims = formatDimension(item.widthInInches, item.heightInInches, item.unit);

                return (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                    {/* Index */}
                    <td className="py-3.5 px-4 text-center font-mono text-slate-500 font-bold">
                      {String(index + 1).padStart(2, '0')}
                    </td>

                    {/* Preview Thumbnail */}
                    <td className="py-3.5 px-4 text-center">
                      <MiniDiagramThumbnail
                        typologyId={item.typologyId}
                        colorFoil={item.colorFoil}
                        panelCount={item.panelCount}
                        trackCount={item.trackCount}
                        sashTypes={item.sashTypes}
                        sashDirections={item.sashDirections}
                        openingDirection={item.openingDirection}
                        glassPackage={item.glassPackage}
                        hasMesh={item.accessories?.mosquitoMesh}
                        hasExhaustCutout={item.accessories?.exhaustFanCutout}
                      />
                    </td>

                    {/* Typology & Specs */}
                    <td className="py-3.5 px-4">
                      <div className="flex flex-col">
                        <span className="font-bold text-slate-900 text-xs">
                          {item.name} {item.locationTag && `(${item.locationTag})`}
                        </span>
                        {renderItemSpecsBadges(item)}
                        {renderItemTaxDiscountControls(item, false)}
                      </div>
                    </td>

                    {/* Dimensions */}
                    <td className="py-3.5 px-4 font-mono font-medium">
                      <div className="flex flex-col">
                        <span className="font-bold text-slate-900">{dims.imperial}</span>
                        <span className="text-[11px] text-slate-500">{dims.metric}</span>
                      </div>
                    </td>

                    {/* Quantity */}
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-block px-2.5 py-0.5 rounded bg-slate-100 font-mono font-bold text-slate-800">
                        {item.quantity}
                      </span>
                    </td>

                    {/* Area */}
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-800">
                      {item.totalAreaSqFt.toFixed(2)} sq.ft
                    </td>

                    {/* Rate / Unit Price */}
                    <td className="py-3.5 px-4 text-right font-mono text-slate-600">
                      {renderInlinePriceControl(item, 'right')}
                    </td>

                    {/* Amount */}
                    <td className="py-3.5 px-4 text-right font-mono font-bold text-blue-700 text-sm">
                      {formatINR(item.itemTotal)}
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 px-4 text-center">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => onEditItem(item)}
                          className="p-1 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                          title="Edit Configuration"
                          type="button"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => onDuplicateItem(item)}
                          className="p-1 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                          title="Duplicate Item"
                          type="button"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setItemToDelete(item)}
                          className="p-1 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                          title="Delete Item"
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

      <ConfirmDialog
        isOpen={Boolean(itemToDelete)}
        onClose={() => setItemToDelete(null)}
        onConfirm={() => {
          if (itemToDelete) {
            onDeleteItem(itemToDelete.id);
            setItemToDelete(null);
          }
        }}
        title="Delete Quotation Item?"
        message={
          itemToDelete
            ? `Remove "${itemToDelete.name}" (${itemToDelete.quantity} Qty, ${formatINR(itemToDelete.itemTotal)}) from this quotation?`
            : ''
        }
        confirmLabel="Delete Item"
        tone="danger"
      />
    </div>
  );
};
