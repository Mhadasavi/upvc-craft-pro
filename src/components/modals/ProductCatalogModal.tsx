import React, { useMemo, useState } from 'react';
import { Check, Package, PenLine, Search, X } from 'lucide-react';
import { ProductCategory, RateSheetItem } from '../../types';
import { MiniDiagramThumbnail } from '../diagram/MiniDiagramThumbnail';
import { ModalShell } from '../common/ModalShell';

interface ProductCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  rateSheet: RateSheetItem[];
  selectedProductId: string;
  onSelectProduct: (typologyOrCustom: string) => void;
}

const CATEGORY_TABS: { id: 'all' | ProductCategory; label: string }[] = [
  { id: 'all', label: 'All Items' },
  { id: 'windows', label: 'Windows' },
  { id: 'doors', label: 'Doors' },
  { id: 'ventilators', label: 'Ventilators' },
  { id: 'custom', label: 'Partitions & Custom' },
];

export const ProductCatalogModal: React.FC<ProductCatalogModalProps> = ({
  isOpen,
  onClose,
  rateSheet,
  selectedProductId,
  onSelectProduct,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [category, setCategory] = useState<'all' | ProductCategory>('all');

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rateSheet.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.sku && item.sku.toLowerCase().includes(q)) ||
        (item.defaultHsnSac && item.defaultHsnSac.toLowerCase().includes(q)) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [rateSheet, category, searchTerm]);

  const handleChoose = (val: string) => {
    onSelectProduct(val);
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="Select Product or Service"
      subtitle={`${rateSheet.length} catalog items • Tap to auto-fill rate, HSN & GST`}
      icon={<Package className="w-4 h-4 text-blue-300" />}
      maxWidthClass="max-w-2xl"
      bodyClassName="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-3"
    >
      {/* Search & Category Tabs */}
      <div className="space-y-2.5 sticky -top-3.5 sm:-top-5 -mx-3.5 sm:-mx-5 px-3.5 sm:px-5 pt-2 pb-2.5 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 z-10">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
          <input
            type="text"
            aria-label="Search product catalog"
            placeholder="Search window, door, SKU, or HSN..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-9 pl-9 pr-8 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Clear search"
              className="absolute right-2 top-1.5 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_TABS.map((tab) => {
            const count =
              tab.id === 'all'
                ? rateSheet.length
                : rateSheet.filter((r) => r.category === tab.id).length;
            if (tab.id !== 'all' && count === 0) return null;
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Quick Custom / Manual Option */}
      <button
        type="button"
        onClick={() => handleChoose('__custom__')}
        className={`w-full text-left p-3 rounded-xl border flex items-center justify-between gap-3 transition-all cursor-pointer ${
          selectedProductId === '__custom__'
            ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 ring-1 ring-blue-500'
            : 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:border-blue-400'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-14 h-11 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-center justify-center shrink-0 text-blue-700 dark:text-blue-300">
            <PenLine className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-slate-900 dark:text-slate-100 text-xs">
              Custom / Manual Item
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Type custom name, HSN, dimensions &amp; rate manually
            </div>
          </div>
        </div>
        {selectedProductId === '__custom__' && (
          <Check className="w-4 h-4 text-blue-600 shrink-0" />
        )}
      </button>

      {/* Catalog Cards */}
      {filteredItems.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500">
          No catalog items matched &ldquo;{searchTerm}&rdquo;. Try clearing search or choose{' '}
          <strong>Custom / Manual Item</strong> above.
        </div>
      ) : (
        <div className="space-y-2">
          {filteredItems.map((prod) => {
            const isSelected = selectedProductId === prod.typologyId;
            const unitLabel =
              prod.defaultPricingMode === 'fixed_unit' ? prod.uqc || 'unit' : 'sq.ft';
            return (
              <button
                key={prod.id}
                type="button"
                onClick={() => handleChoose(prod.typologyId)}
                className={`w-full text-left p-2.5 sm:p-3 rounded-xl border flex items-center gap-3 transition-all cursor-pointer ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 ring-1 ring-blue-500 shadow-2xs'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-300 hover:bg-slate-50/80'
                }`}
              >
                <div className="shrink-0">
                  <MiniDiagramThumbnail typologyId={prod.typologyId} />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm leading-snug">
                    {prod.name}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                    {prod.sku && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                        {prod.sku}
                      </span>
                    )}
                    {prod.defaultHsnSac && <span>HSN {prod.defaultHsnSac}</span>}
                    {typeof prod.defaultGstRate === 'number' && (
                      <span>• {prod.defaultGstRate}% GST</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                    <div className="font-mono font-extrabold text-emerald-800 dark:text-emerald-300 text-xs">
                      ₹{prod.baseRatePerSqFt.toLocaleString('en-IN')}
                    </div>
                    <div className="font-mono text-[9.5px] text-emerald-700 dark:text-emerald-400 leading-tight">
                      /{unitLabel}
                    </div>
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </ModalShell>
  );
};
