import React, { useEffect, useState } from 'react';
import { ProductCategory, ProductTypologyId, ProductTypologyMeta, RateSheetItem } from '../../types';
import { PRODUCT_TYPOLOGIES } from '../../data/initialData';
import { MiniDiagramThumbnail } from '../diagram/MiniDiagramThumbnail';
import { Check, LayoutGrid } from 'lucide-react';

interface ProductSelectorProps {
  selectedTypologyId: ProductTypologyId | '';
  rateSheet?: RateSheetItem[];
  onSelectTypology: (typology: ProductTypologyMeta, catalogItem?: RateSheetItem) => void;
  onDeselectTypology?: () => void;
}

const CATEGORIES: { id: ProductCategory; label: string }[] = [
  { id: 'windows', label: 'Windows' },
  { id: 'doors', label: 'Doors' },
  { id: 'ventilators', label: 'Ventilators' },
  { id: 'custom', label: 'Custom' },
];

export const ProductSelector: React.FC<ProductSelectorProps> = ({
  selectedTypologyId,
  rateSheet = [],
  onSelectTypology,
  onDeselectTypology,
}) => {
  const [activeCategory, setActiveCategory] = useState<ProductCategory>('windows');
  const [selectedCatalogId, setSelectedCatalogId] = useState<string>('');

  // Keep category synced only when an external selection (e.g. editing an existing item) changes
  useEffect(() => {
    if (!selectedTypologyId) {
      if (selectedCatalogId) setSelectedCatalogId('');
      return;
    }
    if (selectedTypologyId !== 'custom-upvc-product' && selectedCatalogId) {
      setSelectedCatalogId('');
    }
    if (selectedCatalogId && selectedTypologyId === 'custom-upvc-product') return;
    const matched = PRODUCT_TYPOLOGIES.find((t) => t.id === selectedTypologyId);
    if (matched) {
      setActiveCategory(matched.category);
    }
  }, [selectedTypologyId, selectedCatalogId]);

  const filteredTypologies = PRODUCT_TYPOLOGIES.filter(
    (item) => item.category === activeCategory
  );
  const customCatalogItems = rateSheet.filter(
    (r) => r.isCustom && r.category === activeCategory
  );

  return (
    <section
      aria-labelledby="typology-selector-heading"
      className="bg-white dark:bg-slate-900 rounded-[12px] border border-slate-200 dark:border-slate-800 p-3 sm:p-4 flex flex-col gap-3 min-w-0 w-full"
    >
      {/* Compact Header & Category Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 min-w-0">
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0"
          >
            <LayoutGrid className="w-4 h-4" />
          </span>
          <h2
            id="typology-selector-heading"
            className="text-[15px] sm:text-base font-semibold text-slate-900 dark:text-slate-100 tracking-tight truncate"
          >
            Select UPVC Window / Door Typology
          </h2>
        </div>

        {/* Horizontally scrollable touch-friendly segmented tabs on mobile; clean inline wrap on tablet/desktop */}
        <div
          role="tablist"
          aria-label="Typology categories"
          className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full min-w-0 bg-slate-100/90 dark:bg-slate-800/90 p-1 rounded-[10px] border border-slate-200/80 dark:border-slate-700/80"
        >
          {CATEGORIES.map((cat) => {
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveCategory(cat.id)}
                className={`shrink-0 whitespace-nowrap min-h-[36px] sm:min-h-[32px] px-2.5 sm:px-3 py-1.5 rounded-[7px] text-[12px] sm:text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 ${
                  isActive
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/70 dark:hover:bg-slate-700/60'
                }`}
                type="button"
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Responsive Typology Cards Grid */}
      <div className="grid grid-cols-1 min-[340px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 min-[1400px]:grid-cols-5 gap-3 min-w-0">
        {filteredTypologies.map((typology) => {
          const isSelected = selectedTypologyId === typology.id && !selectedCatalogId;
          const catMatch =
            rateSheet.find((r) => r.typologyId === typology.id && !r.isCustom) ||
            rateSheet.find((r) => r.typologyId === typology.id);
          const resolvedRate = catMatch?.baseRatePerSqFt ?? typology.baseRatePerSqFt;
          const isFixedUnit = catMatch?.defaultPricingMode === 'fixed_unit';
          const rateUnit = isFixedUnit ? '/unit' : '/sq.ft';
          const formattedRate =
            typeof resolvedRate === 'number' && Number.isFinite(resolvedRate) && resolvedRate > 0
              ? `₹${resolvedRate}${rateUnit}`
              : 'Custom rate';

          return (
            <button
              key={typology.id}
              type="button"
              aria-pressed={isSelected}
              title={isSelected ? 'Click again to deselect typology' : undefined}
              onClick={() => {
                if (isSelected) {
                  setSelectedCatalogId('');
                  onDeselectTypology?.();
                  return;
                }
                setSelectedCatalogId('');
                onSelectTypology(typology, catMatch);
              }}
              className={`group relative w-full min-h-[148px] rounded-[11px] p-3 sm:p-3.5 border text-left flex flex-col justify-between transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 ${
                isSelected
                  ? 'bg-blue-50/75 dark:bg-blue-950/50 border-blue-600 ring-1 ring-blue-600'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/90 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50/70 dark:hover:bg-slate-800/70'
              }`}
            >
              {isSelected && (
                <span
                  aria-hidden="true"
                  className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center"
                >
                  <Check className="w-3 h-3 stroke-[3]" />
                </span>
              )}

              <div className="w-full flex flex-col items-center text-center pt-0.5">
                <MiniDiagramThumbnail
                  typologyId={typology.id}
                  className="w-[78px] h-[54px] mb-2.5"
                />
                <span
                  className={`text-[13.5px] sm:text-[14px] font-semibold leading-snug line-clamp-2 ${
                    isSelected
                      ? 'text-blue-900 dark:text-blue-100'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {typology.name}
                </span>
                <span
                  className={`text-[12px] leading-snug mt-0.5 line-clamp-2 ${
                    isSelected
                      ? 'text-blue-700 dark:text-blue-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {typology.badge}
                </span>
              </div>

              <div className="w-full pt-2 mt-2 border-t border-slate-100 dark:border-slate-800/90 flex items-center justify-center">
                <span
                  className={`text-[12px] font-medium font-mono tabular-nums ${
                    isSelected
                      ? 'text-blue-700 dark:text-blue-300'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {formattedRate}
                </span>
              </div>
            </button>
          );
        })}

        {customCatalogItems.map((catItem) => {
          const isSelected = selectedCatalogId === catItem.id;
          const isFixedUnit = catItem.defaultPricingMode === 'fixed_unit';
          const rateUnit = isFixedUnit ? '/unit' : '/sq.ft';
          const hasValidRate =
            typeof catItem.baseRatePerSqFt === 'number' &&
            Number.isFinite(catItem.baseRatePerSqFt) &&
            catItem.baseRatePerSqFt > 0;
          const formattedRate = hasValidRate
            ? `₹${catItem.baseRatePerSqFt}${rateUnit}`
            : 'Custom rate';
          const descriptor =
            catItem.sku ||
            catItem.defaultHsnSac ||
            `Catalog (${catItem.itemType || 'goods'})`;

          const customMeta: ProductTypologyMeta = {
            id: 'custom-upvc-product',
            name: catItem.name,
            category: catItem.category,
            badge: `${descriptor}${hasValidRate ? ` • ₹${catItem.baseRatePerSqFt}` : ''}`,
            description: `Custom catalog item (${catItem.itemType || 'goods'})`,
            defaultTracks: 1,
            defaultPanels: 1,
            isDoor: false,
            isOpenable: false,
            isSliding: false,
            isVentilator: false,
            baseRatePerSqFt: catItem.baseRatePerSqFt,
          };

          return (
            <button
              key={catItem.id}
              type="button"
              aria-pressed={isSelected}
              title={isSelected ? 'Click again to deselect item' : undefined}
              onClick={() => {
                if (isSelected) {
                  setSelectedCatalogId('');
                  onDeselectTypology?.();
                  return;
                }
                setSelectedCatalogId(catItem.id);
                onSelectTypology(customMeta, catItem);
              }}
              className={`group relative w-full min-h-[148px] rounded-[11px] p-3 sm:p-3.5 border text-left flex flex-col justify-between transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 ${
                isSelected
                  ? 'bg-blue-50/75 dark:bg-blue-950/50 border-blue-600 ring-1 ring-blue-600'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/90 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50/70 dark:hover:bg-slate-800/70'
              }`}
            >
              {isSelected && (
                <span
                  aria-hidden="true"
                  className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center"
                >
                  <Check className="w-3 h-3 stroke-[3]" />
                </span>
              )}

              <div className="w-full flex flex-col items-center text-center pt-0.5">
                <MiniDiagramThumbnail
                  typologyId={catItem.typologyId || 'custom-upvc-product'}
                  className="w-[78px] h-[54px] mb-2.5"
                />
                <span
                  className={`text-[13.5px] sm:text-[14px] font-semibold leading-snug line-clamp-2 ${
                    isSelected
                      ? 'text-blue-900 dark:text-blue-100'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {catItem.name}
                </span>
                <span
                  className={`text-[12px] leading-snug mt-0.5 line-clamp-2 ${
                    isSelected
                      ? 'text-blue-700 dark:text-blue-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {descriptor}
                </span>
              </div>

              <div className="w-full pt-2 mt-2 border-t border-slate-100 dark:border-slate-800/90 flex items-center justify-center">
                <span
                  className={`text-[12px] font-medium font-mono tabular-nums ${
                    isSelected
                      ? 'text-blue-700 dark:text-blue-300'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {formattedRate}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
