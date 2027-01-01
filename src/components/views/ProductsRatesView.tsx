import React, { useState, useEffect } from 'react';
import {
  IndustryType,
  OrgRole,
  PricingMode,
  ProductCategory,
  ProfileBrandOption,
  ProfileFoilColor,
  RateSheetItem,
  RateSheetItemType,
  TaxCategory,
} from '../../types';
import {
  ANCILLARY_ITEMS_CATALOG,
  DEFAULT_PROFILE_BRANDS,
  INITIAL_RATE_SHEET,
} from '../../data/initialData';
import { ALUMINIUM_FINISHES } from '../../modules/aluminium';
import { buildIndustryRatePresets, hydrateRateSheetCatalog } from '../../utils/calculations';
import { canViewCostAndMargins } from '../../core/tenancy';
import { COMMON_HSN_CODES } from '../../utils/gstLookup';
import { MiniDiagramThumbnail } from '../diagram/MiniDiagramThumbnail';
import { OcrImportModal } from '../modals/OcrImportModal';
import { OcrExtractedRow } from '../../services/geminiOcrService';
import { useRegisterBackDismiss } from '../../utils/backNavigation';
import { useLanguage } from '../../context/LanguageContext';
import { Tags, Save, Check, RotateCcw, AlertCircle, Search, Plus, Trash2, Layers, PackagePlus, Camera } from 'lucide-react';

interface ProductsRatesViewProps {
  orgId?: string;
  orgRole?: OrgRole;
  rateSheet: RateSheetItem[];
  onUpdateRateSheet: (rates: RateSheetItem[]) => void;
  profileBrands?: ProfileBrandOption[];
  onUpdateProfileBrands?: (brands: ProfileBrandOption[]) => void;
  industryType?: IndustryType;
}

export const ProductsRatesView: React.FC<ProductsRatesViewProps> = ({
  orgId,
  orgRole,
  rateSheet,
  onUpdateRateSheet,
  profileBrands,
  onUpdateProfileBrands,
  industryType = 'upvc_fenestration',
}) => {
  const { t } = useLanguage();
  const [rates, setRates] = useState<RateSheetItem[]>(rateSheet);
  const showCostRates = canViewCostAndMargins(orgRole);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isOcrOpen, setIsOcrOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'ancillaries' | ProductCategory>('all');
  const [showAddCatalogItem, setShowAddCatalogItem] = useState(false);

  useRegisterBackDismiss(isOcrOpen, () => setIsOcrOpen(false));
  useRegisterBackDismiss(showAddCatalogItem, () => setShowAddCatalogItem(false));
  const [newItemName, setNewItemName] = useState('');
  const [newItemSku, setNewItemSku] = useState('');
  const [newItemType, setNewItemType] = useState<RateSheetItemType>('finished_goods');
  const [newItemCategory, setNewItemCategory] = useState<ProductCategory>('custom');
  const [newItemUqc, setNewItemUqc] = useState('SQF');
  const [newItemHsn, setNewItemHsn] = useState('39252000');
  const [newItemGstRate, setNewItemGstRate] = useState<number>(18);
  const [newItemTaxCat, setNewItemTaxCat] = useState<TaxCategory>('taxable');
  const [newItemPricingMode, setNewItemPricingMode] = useState<PricingMode>('custom_sqft');
  const [newItemRate, setNewItemRate] = useState<string>('450');
  const [newItemEffectiveFrom, setNewItemEffectiveFrom] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [catalogItemError, setCatalogItemError] = useState<string | null>(null);

  const activeBrands = profileBrands && profileBrands.length > 0 ? profileBrands : DEFAULT_PROFILE_BRANDS;
  const [newBrandName, setNewBrandName] = useState('');
  const [newBrandSeries, setNewBrandSeries] = useState('60mm Series');
  const [newBrandFoil, setNewBrandFoil] = useState<ProfileFoilColor>('white');
  const [brandError, setBrandError] = useState<string | null>(null);

  const handleAddProfileBrand = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newBrandName.trim();
    if (!trimmed) {
      setBrandError('Please enter a uPVC profile brand name.');
      return;
    }
    if (activeBrands.some((b) => b.name.toLowerCase() === trimmed.toLowerCase())) {
      setBrandError('This profile brand already exists in your catalog.');
      return;
    }
    const created: ProfileBrandOption = {
      id: `brand-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      series: newBrandSeries.trim() || undefined,
      foilColor: newBrandFoil,
    };
    onUpdateProfileBrands?.([...activeBrands, created]);
    setNewBrandName('');
    setNewBrandSeries('60mm Series');
    setNewBrandFoil('white');
    setBrandError(null);
  };

  const handleDeleteProfileBrand = (id: string) => {
    if (activeBrands.length <= 1) {
      setBrandError('Keep at least one uPVC profile brand active.');
      return;
    }
    setBrandError(null);
    onUpdateProfileBrands?.(activeBrands.filter((b) => b.id !== id));
  };

  useEffect(() => {
    setRates(rateSheet);
  }, [rateSheet]);

  const handleRateChange = (id: string, newRate: number) => {
    setRates((prev) =>
      prev.map((item) => (item.id === id ? { ...item, baseRatePerSqFt: newRate } : item))
    );
  };

  const handleFieldChange = <K extends keyof RateSheetItem>(id: string, field: K, value: RateSheetItem[K]) => {
    setRates((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const handleAddCatalogItem = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newItemName.trim();
    if (!trimmed) {
      setCatalogItemError('Please enter an item or service name.');
      return;
    }
    const numericRate = Math.max(0, parseFloat(newItemRate) || 0);
    const slug = trimmed
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    const uniqueTypologyId = `custom-${slug || 'item'}-${Date.now().toString(36)}`;
    const newItem: RateSheetItem = {
      id: `cat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      typologyId: uniqueTypologyId,
      name: trimmed,
      sku: newItemSku.trim().toUpperCase() || undefined,
      itemType: newItemType,
      category: newItemCategory,
      uqc: newItemUqc.trim().toUpperCase() || 'NOS',
      defaultHsnSac: newItemHsn.trim() || '39252000',
      defaultGstRate: newItemTaxCat === 'taxable' ? newItemGstRate : 0,
      defaultTaxCategory: newItemTaxCat,
      defaultPricingMode: newItemPricingMode,
      baseRatePerSqFt: numericRate,
      effectiveFrom: newItemEffectiveFrom || undefined,
      isCustom: true,
    };
    const nextRates = [...rates, newItem];
    setRates(nextRates);
    onUpdateRateSheet(nextRates);
    setNewItemName('');
    setNewItemSku('');
    setNewItemRate('450');
    setCatalogItemError(null);
    setShowAddCatalogItem(false);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const handleDeleteCustomCatalogItem = (id: string) => {
    const nextRates = rates.filter((r) => r.id !== id);
    setRates(nextRates);
    onUpdateRateSheet(nextRates);
  };

  const handleSave = () => {
    onUpdateRateSheet(rates);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const handleResetDefaults = () => {
    setRates(INITIAL_RATE_SHEET);
    onUpdateRateSheet(INITIAL_RATE_SHEET);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const isAncillaryRateItem = (item: RateSheetItem): boolean =>
    Boolean(item.sku?.startsWith('ANC-')) ||
    ANCILLARY_ITEMS_CATALOG.some((anc) => anc.id === item.typologyId);

  const ancillaryCount = rates.filter(isAncillaryRateItem).length;

  const categories: { id: 'all' | 'ancillaries' | ProductCategory; label: string }[] = [
    { id: 'all', label: t('rates.catAll') },
    { id: 'windows', label: t('rates.catWindows') },
    { id: 'doors', label: t('rates.catDoors') },
    { id: 'ventilators', label: t('rates.catVentilators') },
    { id: 'custom', label: t('rates.catCustom') },
    { id: 'ancillaries', label: 'Ancillaries' },
  ];

  const filteredRates = rates.filter((item) => {
    const matchesCategory =
      selectedCategory === 'all'
        ? true
        : selectedCategory === 'ancillaries'
        ? isAncillaryRateItem(item)
        : item.category === selectedCategory;
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      item.name.toLowerCase().includes(q) ||
      (item.sku && item.sku.toLowerCase().includes(q)) ||
      (item.defaultHsnSac && item.defaultHsnSac.toLowerCase().includes(q)) ||
      item.category.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  const avgRate = Math.round(
    rates.reduce((sum, r) => sum + r.baseRatePerSqFt, 0) / (rates.length || 1)
  );

  return (
    <div className="max-w-[1520px] w-full mx-auto p-4 sm:p-6 flex flex-col gap-5 sm:gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Tags className="w-5 h-5 text-blue-600" />
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">{t('rates.title')}</h2>
            <span className="text-[10.5px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 uppercase">
              {industryType.replace('_', ' ')}
            </span>
          </div>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            {t('rates.subtitlePrefix')} {rates.length} {t('rates.subtitleSuffix')}
          </p>
          {industryType === 'aluminium' && showCostRates && (
            <div className="mt-2 flex flex-wrap gap-1.5 text-[10.5px]">
              {ALUMINIUM_FINISHES.map((fin) => (
                <span
                  key={fin.id}
                  className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-mono font-semibold"
                >
                  {fin.name}: ×{fin.areaRateMultiplier} • ₹{fin.weightRatePerKg}/kg
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {industryType === 'upvc_fenestration' && (
            <button
              onClick={() => {
                const ancillaryRates: RateSheetItem[] = ANCILLARY_ITEMS_CATALOG.map((anc) => ({
                  id: `anc-rate-${anc.id}`,
                  typologyId: anc.id,
                  sku: anc.sku,
                  name: anc.name,
                  baseRatePerSqFt: anc.baseRate,
                  category: 'custom',
                  itemType: 'raw_material',
                  uqc: anc.unit,
                  defaultHsnSac: anc.defaultHsnSac,
                  defaultGstRate: anc.defaultGstRate,
                  defaultTaxCategory: 'taxable',
                  defaultPricingMode: 'fixed_unit',
                  isCustom: true,
                }));
                const merged = hydrateRateSheetCatalog(rates, ancillaryRates);
                setRates(merged);
                onUpdateRateSheet(merged);
                setSelectedCategory('ancillaries');
                setSearchQuery('');
                setSavedSuccess(true);
                setTimeout(() => setSavedSuccess(false), 2500);
                setTimeout(() => {
                  document.getElementById('rates-catalog-filter')?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start',
                  });
                }, 50);
              }}
              className="h-10 px-3.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 font-bold text-xs flex items-center gap-1.5 hover:bg-teal-100 transition-colors cursor-pointer"
              type="button"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>
                {ancillaryCount >= ANCILLARY_ITEMS_CATALOG.length
                  ? `View Ancillaries (${ancillaryCount})`
                  : 'Load Ancillaries'}
              </span>
            </button>
          )}
          {industryType !== 'upvc_fenestration' && (
            <button
              onClick={() => {
                const presets = buildIndustryRatePresets(industryType);
                const merged = hydrateRateSheetCatalog(rates, presets);
                setRates(merged);
                onUpdateRateSheet(merged);
                setSavedSuccess(true);
                setTimeout(() => setSavedSuccess(false), 2500);
              }}
              className="h-10 px-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 font-bold text-xs flex items-center gap-1.5 hover:bg-indigo-100 transition-colors cursor-pointer"
              type="button"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Load {industryType.replace('_', ' ')} Presets</span>
            </button>
          )}
          <button
            onClick={() => setShowAddCatalogItem((v) => !v)}
            className="h-10 px-4 rounded-xl bg-blue-600 text-white font-bold text-xs flex items-center gap-1.5 hover:bg-blue-700 transition-colors shadow-xs cursor-pointer"
            type="button"
          >
            <PackagePlus className="w-4 h-4" />
            <span>{showAddCatalogItem ? t('rates.closeProductBtn') : t('rates.addProductBtn')}</span>
          </button>

          {showCostRates && (
            <button
              onClick={() => setIsOcrOpen(true)}
              className="h-10 px-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 font-bold text-xs flex items-center gap-1.5 hover:bg-indigo-100 transition-colors cursor-pointer"
              type="button"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{t('rates.scanPhotoBtn')}</span>
            </button>
          )}

          {showCostRates && (
            <button
              onClick={handleResetDefaults}
              className="h-10 px-3.5 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold text-xs flex items-center gap-1.5 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
              type="button"
              title="Reset all rates to factory recommended baseline"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('rates.resetBtn')}</span>
            </button>
          )}

          <button
            onClick={handleSave}
            className="h-10 px-5 rounded-xl bg-emerald-600 text-white font-bold text-xs flex items-center gap-1.5 hover:bg-emerald-700 transition-colors shadow-md shadow-emerald-600/20 cursor-pointer"
            type="button"
          >
            {savedSuccess ? <Check className="w-4 h-4 stroke-[3]" /> : <Save className="w-4 h-4" />}
            <span>{savedSuccess ? t('rates.savedBtn') : t('rates.saveBtn')}</span>
          </button>
        </div>
      </div>

      {/* Add Custom Catalog Item / Hardware / Installation Service Drawer */}
      {showAddCatalogItem && (
        <form onSubmit={handleAddCatalogItem} className="bg-white rounded-xl p-5 border border-blue-200 shadow-md flex flex-col gap-4 animate-in fade-in text-xs">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-blue-900">Add Custom Catalog Item, Hardware Spare, Glass or Installation Service</h3>
              <p className="text-[11px] text-slate-500">
                Auto-populates SKU, UQC, HSN/SAC, default GST %, and Pricing Mode inside Invoice &amp; Quotation builders.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-4">
              <label className="font-bold text-slate-700 block mb-1">Item / Service Name *</label>
              <input
                type="text"
                placeholder="e.g. Toughened Glass 5mm / Site Installation"
                value={newItemName}
                onChange={(e) => {
                  setNewItemName(e.target.value);
                  if (catalogItemError) setCatalogItemError(null);
                }}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700 block mb-1">SKU Code</label>
              <input
                type="text"
                placeholder="e.g. GLS-5MM"
                value={newItemSku}
                onChange={(e) => setNewItemSku(e.target.value.toUpperCase())}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono uppercase text-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700 block mb-1">Item Type</label>
              <select
                value={newItemType}
                onChange={(e) => {
                  const val = e.target.value as RateSheetItemType;
                  setNewItemType(val);
                  if (val === 'service') {
                    setNewItemHsn('9954');
                    setNewItemUqc('OTH');
                    setNewItemPricingMode('fixed_unit');
                  } else if (val === 'charge') {
                    setNewItemHsn('9965');
                    setNewItemUqc('OTH');
                    setNewItemPricingMode('fixed_unit');
                  }
                }}
                className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold"
              >
                <option value="finished_goods">Finished Goods</option>
                <option value="raw_material">Glass / Material / Hardware</option>
                <option value="service">Installation / Service</option>
                <option value="charge">Freight / Charge</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700 block mb-1">Category</label>
              <select
                value={newItemCategory}
                onChange={(e) => setNewItemCategory(e.target.value as ProductCategory)}
                className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold"
              >
                <option value="windows">Windows</option>
                <option value="doors">Doors</option>
                <option value="ventilators">Ventilators</option>
                <option value="custom">Custom / Material / Service</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700 block mb-1">UQC (GST Unit)</label>
              <select
                value={newItemUqc}
                onChange={(e) => setNewItemUqc(e.target.value)}
                className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-mono font-bold text-slate-900"
              >
                <option value="SQF">SQF (Sq.Ft)</option>
                <option value="SQM">SQM (Sq.Mtr)</option>
                <option value="NOS">NOS (Numbers/Pcs)</option>
                <option value="MTR">MTR (Meters)</option>
                <option value="KGS">KGS (Kilograms)</option>
                <option value="SET">SET (Sets)</option>
                <option value="OTH">OTH (Service/Other)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700 block mb-1">Default HSN / SAC</label>
              <input
                type="text"
                list="catalog-hsn-list"
                maxLength={8}
                value={newItemHsn}
                onChange={(e) => setNewItemHsn(e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 8))}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono font-bold text-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700 block mb-1">Tax Category</label>
              <select
                value={newItemTaxCat}
                onChange={(e) => setNewItemTaxCat(e.target.value as TaxCategory)}
                className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold"
              >
                <option value="taxable">Taxable</option>
                <option value="exempt">Exempt (0%)</option>
                <option value="nil">Nil Rated</option>
                <option value="non_gst">Non-GST</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700 block mb-1">Default GST %</label>
              <select
                value={newItemTaxCat === 'taxable' ? newItemGstRate : 0}
                disabled={newItemTaxCat !== 'taxable'}
                onChange={(e) => setNewItemGstRate(Number(e.target.value))}
                className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-mono font-bold text-slate-900 disabled:opacity-50"
              >
                <option value={0}>0%</option>
                <option value={5}>5%</option>
                <option value={12}>12%</option>
                <option value={18}>18%</option>
                <option value={28}>28%</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700 block mb-1">Pricing Mode</label>
              <select
                value={newItemPricingMode}
                onChange={(e) => setNewItemPricingMode(e.target.value as PricingMode)}
                className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold"
              >
                <option value="custom_sqft">Per Sq.Ft Rate</option>
                <option value="fixed_unit">Fixed Price / Unit</option>
                <option value="auto">Auto Engineering</option>
              </select>
            </div>
            {showCostRates && (
              <div className="sm:col-span-2">
                <label className="font-bold text-slate-700 block mb-1">
                  Base Rate (₹/{newItemPricingMode === 'fixed_unit' ? 'unit' : 'sq.ft'})
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={newItemRate}
                  onChange={(e) => setNewItemRate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono font-bold text-slate-900"
                />
              </div>
            )}
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="w-full h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add to Catalog</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <div className="flex items-center gap-2">
              <span>Rate Effective From:</span>
              <input
                type="date"
                value={newItemEffectiveFrom}
                onChange={(e) => setNewItemEffectiveFrom(e.target.value)}
                className="h-7 px-2 rounded border border-slate-300 bg-white font-mono text-slate-800"
              />
            </div>
            {catalogItemError && <span className="text-red-600 font-bold">{catalogItemError}</span>}
          </div>
        </form>
      )}

      <datalist id="catalog-hsn-list">
        {COMMON_HSN_CODES.map((entry) => (
          <option key={entry.code} value={entry.code}>
            {entry.code} — {entry.label}
          </option>
        ))}
      </datalist>

      {/* Info & Metrics Bar */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="md:col-span-3 p-4 bg-blue-50/80 rounded-xl border border-blue-200/80 flex items-center gap-3 text-xs text-blue-900">
          <AlertCircle className="w-5 h-5 text-blue-700 shrink-0" />
          <div>
            <span className="font-bold">Active Master Rate Book: </span>
            Rates set here automatically feed into the quotation engine as default rates when configuring window and door schedules.
            Includes standard welded UPVC frame, 5mm Clear Toughened glass, and standard friction hardware.
          </div>
        </div>

        <div className="p-3.5 bg-white rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400 block font-mono">Catalog Overview</span>
            <span className="font-bold text-base text-slate-900">{rates.length} Typologies</span>
          </div>
          <div className="text-right">
            {showCostRates ? (
              <>
                <span className="text-[10px] uppercase font-bold text-slate-400 block font-mono">Avg Base Rate</span>
                <span className="font-mono font-bold text-base text-emerald-700">₹{avgRate}/sq.ft</span>
              </>
            ) : (
              <>
                <span className="text-[10px] uppercase font-bold text-slate-400 block font-mono">Role Access</span>
                <span className="font-mono font-bold text-xs text-amber-700">Cost Rates Hidden (Staff)</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* uPVC Profile Brands & Foil Series Manager */}
      <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">uPVC Profile Brands &amp; Foil Series</h3>
              <p className="text-[11px] text-slate-500">
                Add supplier uPVC extrusion brands (e.g. Rehau, Veka, Encraft, Aparna). These appear inside Quotation Builder &amp; Settings.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onUpdateProfileBrands &&
              DEFAULT_PROFILE_BRANDS.some(
                (seed) => !activeBrands.some((b) => b.name.toLowerCase() === seed.name.toLowerCase())
              ) && (
                <button
                  type="button"
                  onClick={() => {
                    const missing = DEFAULT_PROFILE_BRANDS.filter(
                      (seed) => !activeBrands.some((b) => b.name.toLowerCase() === seed.name.toLowerCase())
                    );
                    if (missing.length > 0) {
                      onUpdateProfileBrands([...activeBrands, ...missing]);
                      setSavedSuccess(true);
                      setTimeout(() => setSavedSuccess(false), 2500);
                    }
                  }}
                  className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors cursor-pointer"
                >
                  + Load Master Brands ({DEFAULT_PROFILE_BRANDS.length})
                </button>
              )}
            <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
              {activeBrands.length} Active Brands
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {activeBrands.map((brand) => {
            const swatchClass =
              brand.foilColor === 'wooden'
                ? 'bg-amber-700 border-amber-900'
                : brand.foilColor === 'grey'
                ? 'bg-slate-700 border-slate-900'
                : 'bg-white border-slate-400';
            const foilLabel =
              brand.foilColor === 'wooden' ? 'Wooden Foil' : brand.foilColor === 'grey' ? 'Anthracite Grey' : 'White';
            return (
              <div
                key={brand.id}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-xs"
              >
                <span className={`w-3 h-3 rounded-full border shrink-0 ${swatchClass}`} title={foilLabel} />
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 leading-tight">{brand.name}</div>
                  <div className="text-[10px] font-mono text-slate-500">
                    {brand.series ? `${brand.series} • ` : ''}
                    {foilLabel}
                  </div>
                </div>
                {onUpdateProfileBrands && (
                  <button
                    type="button"
                    onClick={() => handleDeleteProfileBrand(brand.id)}
                    className="ml-1 p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    title="Remove profile brand"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {onUpdateProfileBrands && (
          <form onSubmit={handleAddProfileBrand} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1">
            <div className="sm:col-span-5">
              <input
                type="text"
                placeholder="New Profile Brand Name (e.g. Rehau Euro-Design 60)"
                value={newBrandName}
                onChange={(e) => {
                  setNewBrandName(e.target.value);
                  if (brandError) setBrandError(null);
                }}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-3">
              <input
                type="text"
                placeholder="Series (e.g. 60mm Class A)"
                value={newBrandSeries}
                onChange={(e) => setNewBrandSeries(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-2">
              <select
                value={newBrandFoil}
                onChange={(e) => setNewBrandFoil(e.target.value as ProfileFoilColor)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
              >
                <option value="white">White Finish</option>
                <option value="wooden">Wooden Foil</option>
                <option value="grey">Anthracite Grey</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="w-full h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('rates.addBrand')}</span>
              </button>
            </div>
            {brandError && (
              <div className="sm:col-span-12 text-xs font-semibold text-red-600">{brandError}</div>
            )}
          </form>
        )}
      </div>

      {/* Search and Category Filter Tabs */}
      <div id="rates-catalog-filter" className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
          {categories.map((cat) => {
            const count =
              cat.id === 'all'
                ? rates.length
                : cat.id === 'ancillaries'
                ? ancillaryCount
                : rates.filter((r) => r.category === cat.id).length;
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <span>{cat.label}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Live Search Input */}
        <div className="relative w-full sm:w-auto sm:min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
          <input
            type="text"
            aria-label="Search catalog typologies, SKU, or HSN"
            placeholder={t('rates.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs"
          />
        </div>
      </div>

      {/* Rates List (Mobile Cards + Desktop Table) */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-slate-100">
          {filteredRates.length === 0 ? (
            <div className="py-12 px-4 text-center text-slate-400">
              <p className="font-semibold text-sm">{t('rates.emptyTitle')}</p>
              <p className="text-xs mt-1">Try clearing your search query or selecting a different category filter.</p>
            </div>
          ) : (
            filteredRates.map((item, index) => {
              const benchmark = INITIAL_RATE_SHEET.find((i) => i.typologyId === item.typologyId)?.baseRatePerSqFt || item.baseRatePerSqFt;
              const isModified = item.baseRatePerSqFt !== benchmark;
              const itemPricing = item.defaultPricingMode || 'auto';

              return (
                <div key={item.id} className="p-4 flex flex-col gap-3">
                  <div className="flex items-start gap-3">
                    <div className="shrink-0">
                      <MiniDiagramThumbnail typologyId={item.typologyId} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold text-slate-400">
                          #{String(index + 1).padStart(2, '0')}
                        </span>
                        {item.isCustom ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomCatalogItem(item.id)}
                            className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            title="Delete custom catalog item"
                            aria-label={`Delete ${item.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-[10px] font-mono text-slate-400">Std</span>
                        )}
                      </div>
                      <h4 className="font-bold text-slate-900 text-xs leading-snug">{item.name}</h4>
                      <div className="flex items-center gap-1.5 flex-wrap mt-1">
                        <span className="font-mono text-[9.5px] uppercase bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded font-semibold border border-slate-200/60">
                          {item.category}
                        </span>
                        {item.itemType && item.itemType !== 'finished_goods' && (
                          <span className="font-mono text-[9.5px] uppercase bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded font-semibold border border-blue-200">
                            {item.itemType.replace('_', ' ')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase block mb-0.5">SKU</span>
                      <input
                        type="text"
                        aria-label={`SKU for ${item.name}`}
                        placeholder="SKU"
                        value={item.sku || ''}
                        onChange={(e) => handleFieldChange(item.id, 'sku', e.target.value.toUpperCase())}
                        className="w-full h-8 px-2 rounded border border-slate-200 bg-slate-50 font-mono text-[11px] uppercase text-slate-700"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase block mb-0.5">HSN / SAC</span>
                      <input
                        type="text"
                        aria-label={`HSN/SAC for ${item.name}`}
                        list="catalog-hsn-list"
                        maxLength={8}
                        value={item.defaultHsnSac || '39252000'}
                        onChange={(e) =>
                          handleFieldChange(item.id, 'defaultHsnSac', e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 8))
                        }
                        className="w-full h-8 px-2 rounded border border-slate-200 bg-white font-mono text-[11px] font-bold text-slate-800"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase block mb-0.5">UQC &amp; GST %</span>
                      <div className="flex items-center gap-1">
                        <select
                          aria-label={`UQC for ${item.name}`}
                          value={item.uqc || 'SQF'}
                          onChange={(e) => handleFieldChange(item.id, 'uqc', e.target.value)}
                          className="h-8 px-1.5 rounded border border-slate-200 bg-white font-mono text-[11px] font-bold text-slate-800"
                        >
                          <option value="SQF">SQF</option>
                          <option value="SQM">SQM</option>
                          <option value="NOS">NOS</option>
                          <option value="MTR">MTR</option>
                          <option value="KGS">KGS</option>
                          <option value="SET">SET</option>
                          <option value="OTH">OTH</option>
                        </select>
                        <select
                          aria-label={`GST rate for ${item.name}`}
                          value={item.defaultTaxCategory === 'taxable' || !item.defaultTaxCategory ? (item.defaultGstRate ?? 18) : 0}
                          disabled={Boolean(item.defaultTaxCategory && item.defaultTaxCategory !== 'taxable')}
                          onChange={(e) => handleFieldChange(item.id, 'defaultGstRate', Number(e.target.value))}
                          className="flex-1 h-8 px-1.5 rounded border border-slate-200 bg-white font-mono text-[11px] font-bold text-slate-800 disabled:opacity-50"
                        >
                          <option value={0}>0%</option>
                          <option value={5}>5%</option>
                          <option value={12}>12%</option>
                          <option value={18}>18%</option>
                          <option value={28}>28%</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase block mb-0.5">Pricing Mode</span>
                      <select
                        aria-label={`Pricing mode for ${item.name}`}
                        value={itemPricing}
                        onChange={(e) => handleFieldChange(item.id, 'defaultPricingMode', e.target.value as PricingMode)}
                        className="w-full h-8 px-1.5 rounded border border-slate-200 bg-white text-[11px] font-semibold text-slate-800"
                      >
                        <option value="auto">Auto</option>
                        <option value="custom_sqft">Per Sq.Ft</option>
                        <option value="fixed_unit">Fixed / Unit</option>
                      </select>
                    </div>
                  </div>

                  {showCostRates && (
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                      <span className="text-[11px] font-bold text-slate-600">
                        Base Rate (₹/{itemPricing === 'fixed_unit' ? (item.uqc || 'unit') : 'sq.ft'})
                      </span>
                      <div className="inline-flex items-center gap-1">
                        <span className="text-slate-500 font-mono font-bold">₹</span>
                        <input
                          type="number"
                          aria-label={`Base rate for ${item.name}`}
                          min="0"
                          step="10"
                          className={`w-24 h-8 px-2 rounded-lg border font-mono text-xs font-bold text-right focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                            isModified
                              ? 'border-blue-400 bg-blue-50/30 text-blue-700'
                              : 'border-slate-300 bg-slate-50 focus:bg-white text-slate-800'
                          }`}
                          value={item.baseRatePerSqFt}
                          onChange={(e) => handleRateChange(item.id, parseFloat(e.target.value) || 0)}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[860px]">
          <thead>
            <tr className="bg-slate-50 text-slate-700 font-semibold uppercase text-[11px] border-b border-slate-200">
              <th className="py-3 px-3 w-10 text-center">#</th>
              <th className="py-3 px-2 w-16 text-center">Preview</th>
              <th className="py-3 px-3">Catalog Item / SKU / Type</th>
              <th className="py-3 px-2">UQC</th>
              <th className="py-3 px-2">Default HSN / SAC</th>
              <th className="py-3 px-2">GST % / Tax</th>
              <th className="py-3 px-2">Pricing Mode</th>
              {showCostRates && <th className="py-3 px-3 text-right">Base Rate (₹)</th>}
              <th className="py-3 px-2 text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredRates.length === 0 ? (
              <tr>
                <td colSpan={showCostRates ? 9 : 8} className="py-12 text-center text-slate-400">
                  <p className="font-semibold text-sm">No catalog items found</p>
                  <p className="text-xs mt-1">Try clearing your search query or selecting a different category filter.</p>
                </td>
              </tr>
            ) : (
              filteredRates.map((item, index) => {
                const benchmark = INITIAL_RATE_SHEET.find((i) => i.typologyId === item.typologyId)?.baseRatePerSqFt || item.baseRatePerSqFt;
                const isModified = item.baseRatePerSqFt !== benchmark;
                const itemPricing = item.defaultPricingMode || 'auto';

                return (
                  <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-2.5 px-3 text-center font-mono text-slate-400 font-bold">
                      {String(index + 1).padStart(2, '0')}
                    </td>
                    <td className="py-2 px-2 text-center">
                      <MiniDiagramThumbnail typologyId={item.typologyId} />
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-slate-900 text-xs">{item.name}</span>
                        <span className="font-mono text-[9.5px] uppercase bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded font-semibold border border-slate-200/60">
                          {item.category}
                        </span>
                        {item.itemType && item.itemType !== 'finished_goods' && (
                          <span className="font-mono text-[9.5px] uppercase bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded font-semibold border border-blue-200">
                            {item.itemType.replace('_', ' ')}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <input
                          type="text"
                          aria-label={`SKU for ${item.name}`}
                          placeholder="SKU"
                          value={item.sku || ''}
                          onChange={(e) => handleFieldChange(item.id, 'sku', e.target.value.toUpperCase())}
                          className="w-28 h-6 px-1.5 rounded border border-slate-200 bg-slate-50 font-mono text-[10.5px] uppercase text-slate-700"
                          title="Item SKU Code"
                        />
                        {item.effectiveFrom && (
                          <span className="text-[10px] font-mono text-slate-400">From {item.effectiveFrom}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2">
                      <select
                        aria-label={`UQC for ${item.name}`}
                        value={item.uqc || 'SQF'}
                        onChange={(e) => handleFieldChange(item.id, 'uqc', e.target.value)}
                        className="h-7 px-1.5 rounded border border-slate-200 bg-white font-mono text-[11px] font-bold text-slate-800"
                      >
                        <option value="SQF">SQF</option>
                        <option value="SQM">SQM</option>
                        <option value="NOS">NOS</option>
                        <option value="MTR">MTR</option>
                        <option value="KGS">KGS</option>
                        <option value="SET">SET</option>
                        <option value="OTH">OTH</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-2">
                      <input
                        type="text"
                        aria-label={`HSN/SAC for ${item.name}`}
                        list="catalog-hsn-list"
                        maxLength={8}
                        value={item.defaultHsnSac || '39252000'}
                        onChange={(e) =>
                          handleFieldChange(item.id, 'defaultHsnSac', e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 8))
                        }
                        className="w-24 h-7 px-2 rounded border border-slate-200 bg-white font-mono text-[11px] font-bold text-slate-800"
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="flex items-center gap-1">
                        <select
                          aria-label={`GST rate for ${item.name}`}
                          value={item.defaultTaxCategory === 'taxable' || !item.defaultTaxCategory ? (item.defaultGstRate ?? 18) : 0}
                          disabled={Boolean(item.defaultTaxCategory && item.defaultTaxCategory !== 'taxable')}
                          onChange={(e) => handleFieldChange(item.id, 'defaultGstRate', Number(e.target.value))}
                          className="h-7 px-1.5 rounded border border-slate-200 bg-white font-mono text-[11px] font-bold text-slate-800 disabled:opacity-50"
                        >
                          <option value={0}>0%</option>
                          <option value={5}>5%</option>
                          <option value={12}>12%</option>
                          <option value={18}>18%</option>
                          <option value={28}>28%</option>
                        </select>
                        <select
                          aria-label={`Tax category for ${item.name}`}
                          value={item.defaultTaxCategory || 'taxable'}
                          onChange={(e) => handleFieldChange(item.id, 'defaultTaxCategory', e.target.value as TaxCategory)}
                          className="h-7 px-1 rounded border border-slate-200 bg-white text-[10.5px] font-semibold text-slate-700"
                        >
                          <option value="taxable">Taxable</option>
                          <option value="exempt">Exempt</option>
                          <option value="nil">Nil</option>
                          <option value="non_gst">Non-GST</option>
                        </select>
                      </div>
                    </td>
                    <td className="py-2.5 px-2">
                      <select
                        aria-label={`Pricing mode for ${item.name}`}
                        value={itemPricing}
                        onChange={(e) => handleFieldChange(item.id, 'defaultPricingMode', e.target.value as PricingMode)}
                        className="h-7 px-1.5 rounded border border-slate-200 bg-white text-[11px] font-semibold text-slate-800"
                      >
                        <option value="auto">Auto (Sq.Ft + Add-ons)</option>
                        <option value="custom_sqft">Per Sq.Ft Rate</option>
                        <option value="fixed_unit">Fixed / Unit</option>
                      </select>
                    </td>
                    {showCostRates && (
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1 justify-end">
                          <span className="text-slate-500 font-mono font-bold">₹</span>
                          <input
                            type="number"
                            aria-label={`Base rate for ${item.name}`}
                            min="0"
                            step="10"
                            className={`w-24 h-8 px-2 rounded-lg border font-mono text-xs font-bold text-right focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                              isModified
                                ? 'border-blue-400 bg-blue-50/30 text-blue-700'
                                : 'border-slate-300 bg-slate-50 focus:bg-white text-slate-800'
                            }`}
                            value={item.baseRatePerSqFt}
                            onChange={(e) => handleRateChange(item.id, parseFloat(e.target.value) || 0)}
                          />
                          <span className="text-slate-500 text-[10.5px] font-mono">
                            /{itemPricing === 'fixed_unit' ? (item.uqc || 'unit') : 'sq.ft'}
                          </span>
                        </div>
                      </td>
                    )}
                    <td className="py-2.5 px-2 text-center">
                      {item.isCustom ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomCatalogItem(item.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          title="Delete custom catalog item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span className="text-[10px] font-mono text-slate-400">Std</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        </div>
      </div>

      <OcrImportModal
        isOpen={isOcrOpen}
        onClose={() => setIsOcrOpen(false)}
        documentKind="rate_card"
        orgId={orgId}
        hideRates={!showCostRates}
        onConfirmRows={(rows: OcrExtractedRow[]) => {
          const nextRates = [...rates];
          for (const row of rows) {
            if (row.rate <= 0) continue;
            const norm = row.typology.trim().toLowerCase();
            const matchIdx = nextRates.findIndex(
              (r) =>
                r.name.toLowerCase() === norm ||
                r.name.toLowerCase().includes(norm) ||
                norm.includes(r.name.toLowerCase())
            );
            if (matchIdx >= 0) {
              nextRates[matchIdx] = {
                ...nextRates[matchIdx],
                baseRatePerSqFt: row.rate,
              };
            } else {
              const slug = row.typology
                .trim()
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '')
                .slice(0, 24);
              nextRates.push({
                id: `ocr-rate-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                typologyId: `custom-${slug || 'item'}-${Date.now().toString(36)}`,
                name: row.typology.trim(),
                itemType: 'finished_goods',
                category: 'custom',
                uqc: row.unit === 'in' || row.unit === 'ft' ? 'SQF' : 'NOS',
                defaultHsnSac: '39252000',
                defaultGstRate: 18,
                defaultTaxCategory: 'taxable',
                defaultPricingMode: 'custom_sqft',
                baseRatePerSqFt: row.rate,
                isCustom: true,
              });
            }
          }
          setRates(nextRates);
          onUpdateRateSheet(nextRates);
          setSavedSuccess(true);
          setTimeout(() => setSavedSuccess(false), 2500);
        }}
      />
    </div>
  );
};
