import React, { useState } from 'react';
import {
  ItemAccessories,
  MeasurementUnit,
  OpeningDirection,
  OrgRole,
  ProductTypologyId,
  ProfileBrandOption,
  ProfileFoilColor,
  SashPanelType,
  SashSlideDirection,
} from '../../types';
import { DEFAULT_PROFILE_BRANDS } from '../../data/initialData';
import { canViewCostAndMargins } from '../../core/tenancy';
import { ErrorAlert } from '../common/ErrorAlert';
import {
  buildDefaultSashTypes,
  calculateAreaSqFt,
  formatPanelSummaryLine,
  fromInches,
  getSlidingPanelRange,
  inchesToInchesAndSoot,
  inchesToMm,
  resolveSashDirections,
  resolveSashTypes,
  SOOT_PER_INCH,
  toInches,
} from '../../utils/calculations';
import {
  ChevronDown,
  Plus,
  Minus,
  Check,
  Lock,
  SlidersHorizontal,
  MapPin,
  Sparkles,
  Settings2,
  HelpCircle,
  Ruler,
} from 'lucide-react';

interface ConfigurationFormProps {
  typologyId: ProductTypologyId | '';
  rawWidth: number;
  rawHeight: number;
  rawWidthSoot?: number;
  rawHeightSoot?: number;
  unit: MeasurementUnit;
  quantity: number;
  locationTag: string;
  glassPackage: string;
  profileBrand: string;
  colorFoil: ProfileFoilColor;
  profileBrands?: ProfileBrandOption[];
  onAddProfileBrand?: (brand: ProfileBrandOption) => void;
  accessories: ItemAccessories;
  fittingRatePerSqFt?: number;
  trackCount: number;
  panelCount: number;
  sashTypes?: SashPanelType[];
  sashDirections?: SashSlideDirection[];
  selectedPanelIndex?: number | null;
  onSelectPanel?: (index: number) => void;
  openingDirection: OpeningDirection;
  isEditing: boolean;
  initialAdvancedMode?: boolean;
  orgRole?: OrgRole;
  onUpdateWidth: (w: number) => void;
  onUpdateHeight: (h: number) => void;
  onUpdateWidthSoot?: (s: number) => void;
  onUpdateHeightSoot?: (s: number) => void;
  onUpdateUnit: (u: MeasurementUnit) => void;
  onUpdateQuantity: (q: number) => void;
  onUpdateLocationTag: (tag: string) => void;
  onUpdateGlassPackage: (pkg: string) => void;
  onUpdateProfileBrand: (brand: string) => void;
  onUpdateColorFoil: (color: ProfileFoilColor) => void;
  onToggleAccessory: (key: keyof ItemAccessories) => void;
  onUpdateFittingRate?: (rate: number) => void;
  onUpdateTrackCount: (count: number) => void;
  onUpdatePanelCount: (count: number) => void;
  onUpdateSashTypes?: (sashTypes: SashPanelType[]) => void;
  onUpdateSashDirections?: (sashDirections: SashSlideDirection[]) => void;
  onUpdateOpeningDirection: (dir: OpeningDirection) => void;
  onSubmitItem: () => void;
}

const UNIT_INPUT_PLACEHOLDER: Record<MeasurementUnit, string> = {
  in: 'inch',
  'in-soot': 'inch',
  soot: 'soot',
  mm: 'mm',
  cm: 'cm',
  ft: 'ft',
};

const MEASUREMENT_UNIT_OPTIONS: {
  id: MeasurementUnit;
  label: string;
  accessibleName: string;
}[] = [
  { id: 'in', label: 'Inches (in)', accessibleName: 'Inches (in)' },
  { id: 'in-soot', label: 'In + Soot', accessibleName: 'In + Soot' },
  { id: 'soot', label: 'Soot (1/8 in)', accessibleName: 'Soot (1/8 in)' },
  { id: 'mm', label: 'Millimeters (mm)', accessibleName: 'Millimeters (mm)' },
  { id: 'cm', label: 'Centimeters (cm)', accessibleName: 'Centimeters (cm)' },
  { id: 'ft', label: 'Feet (ft)', accessibleName: 'Feet (ft)' },
];

export const ConfigurationForm: React.FC<ConfigurationFormProps> = ({
  typologyId,
  rawWidth,
  rawHeight,
  rawWidthSoot = 0,
  rawHeightSoot = 0,
  unit,
  quantity,
  locationTag,
  glassPackage,
  profileBrand,
  colorFoil,
  profileBrands,
  onAddProfileBrand,
  accessories,
  fittingRatePerSqFt = 40,
  trackCount,
  panelCount,
  sashTypes,
  sashDirections,
  selectedPanelIndex,
  onSelectPanel,
  openingDirection,
  isEditing,
  initialAdvancedMode = false,
  orgRole,
  onUpdateWidth,
  onUpdateHeight,
  onUpdateWidthSoot,
  onUpdateHeightSoot,
  onUpdateUnit,
  onUpdateQuantity,
  onUpdateLocationTag,
  onUpdateGlassPackage,
  onUpdateProfileBrand,
  onUpdateColorFoil,
  onToggleAccessory,
  onUpdateFittingRate,
  onUpdateTrackCount,
  onUpdatePanelCount,
  onUpdateSashTypes,
  onUpdateSashDirections,
  onUpdateOpeningDirection,
  onSubmitItem,
}) => {
  // Simple Mode is active by default as requested
  const [isAdvancedMode, setIsAdvancedMode] = useState(initialAdvancedMode);
  const [showAddBrandForm, setShowAddBrandForm] = useState(false);
  const [quickBrandName, setQuickBrandName] = useState('');
  const [quickBrandFoil, setQuickBrandFoil] = useState<ProfileFoilColor>('white');
  const [internalSelectedPanelIndex, setInternalSelectedPanelIndex] = useState<number>(0);

  const activePanelIndex =
    selectedPanelIndex !== undefined && selectedPanelIndex !== null
      ? selectedPanelIndex
      : internalSelectedPanelIndex;
  const handleSelectPanelIndex = (idx: number) => {
    setInternalSelectedPanelIndex(idx);
    onSelectPanel?.(idx);
  };

  const showCostRates = canViewCostAndMargins(orgRole);

  const availableBrands: ProfileBrandOption[] =
    profileBrands && profileBrands.length > 0 ? profileBrands : DEFAULT_PROFILE_BRANDS;

  // Width & height in inches for calculation
  const widthInInches = toInches(rawWidth, unit, rawWidthSoot);
  const heightInInches = toInches(rawHeight, unit, rawHeightSoot);
  const areaPerUnit = calculateAreaSqFt(widthInInches, heightInInches);
  const totalArea = Math.round(areaPerUnit * quantity * 100) / 100;

  // Metric representations for display (preserves 3.175mm per soot precision)
  const wMm = inchesToMm(widthInInches);
  const hMm = inchesToMm(heightInInches);

  // Typology properties to conditionally render standard options
  const hasSelectedProduct = Boolean(typologyId);
  const isSliding = typologyId.includes('sliding');
  const isOpenable =
    typologyId.includes('casement') ||
    typologyId.includes('tilt') ||
    typologyId.includes('french') ||
    typologyId === 'top-hung-vent';
  const isVent = typologyId.includes('louver') || typologyId.includes('vent');
  const isCombination = typologyId === 'combination-win';
  const isBifold = typologyId === 'folding-bifold-door' || typologyId.includes('bifold');
  const isFixed = typologyId === 'fixed-glazed-win' || typologyId === 'fixed-glass-partition';
  const isCustomProduct = typologyId === 'custom-upvc-product';
  const isDoor = typologyId.includes('door');
  const hasAnyDimensionInput = rawWidth > 0 || rawHeight > 0 || rawWidthSoot > 0 || rawHeightSoot > 0 || quantity > 0;
  const isReadyToSubmit = hasSelectedProduct && widthInInches > 0 && heightInInches > 0 && quantity > 0;

  const handleUnitChange = (newUnit: MeasurementUnit) => {
    if (newUnit === unit) return;
    const currentWInches = toInches(rawWidth, unit, rawWidthSoot);
    const currentHInches = toInches(rawHeight, unit, rawHeightSoot);
    if (newUnit === 'in-soot') {
      const wParts = inchesToInchesAndSoot(currentWInches);
      const hParts = inchesToInchesAndSoot(currentHInches);
      onUpdateWidth(wParts.inches);
      onUpdateHeight(hParts.inches);
      onUpdateWidthSoot?.(wParts.soot);
      onUpdateHeightSoot?.(hParts.soot);
    } else {
      onUpdateWidth(fromInches(currentWInches, newUnit));
      onUpdateHeight(fromInches(currentHInches, newUnit));
      onUpdateWidthSoot?.(0);
      onUpdateHeightSoot?.(0);
    }
    onUpdateUnit(newUnit);
  };

  const handleProfileSelect = (val: string) => {
    onUpdateProfileBrand(val);
    const matched = availableBrands.find((b) => b.name === val);
    if (matched) {
      onUpdateColorFoil(matched.foilColor);
    } else if (val.includes('Wooden') || val.includes('Oak')) {
      onUpdateColorFoil('wooden');
    } else if (val.includes('Grey') || val.includes('Anthracite')) {
      onUpdateColorFoil('grey');
    } else {
      onUpdateColorFoil('white');
    }
  };

  const handleSaveQuickBrand = () => {
    const trimmed = quickBrandName.trim();
    if (!trimmed) return;
    const newBrand: ProfileBrandOption = {
      id: `brand-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      series: 'Custom Series',
      foilColor: quickBrandFoil,
    };
    onAddProfileBrand?.(newBrand);
    onUpdateProfileBrand(newBrand.name);
    onUpdateColorFoil(newBrand.foilColor);
    setQuickBrandName('');
    setShowAddBrandForm(false);
  };

  return (
    <div className="bg-white rounded-xl shadow-md border border-slate-200 p-3.5 sm:p-5 flex flex-col gap-4">
      {/* Form Header with Simple vs Advanced Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-blue-50 text-blue-700">
            <SlidersHorizontal className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 tracking-tight">Dimensions &amp; Configuration</h3>
            <span className="text-xs text-slate-500 font-medium">
              {locationTag || 'Item Specifications'}
            </span>
          </div>
        </div>

        {/* Mode Toggle Switch (Simple Mode vs Advanced Mode) */}
        <div
          className={`inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200 text-xs font-semibold ${
            !hasSelectedProduct ? 'opacity-50' : ''
          }`}
        >
          <button
            type="button"
            disabled={!hasSelectedProduct}
            onClick={() => setIsAdvancedMode(false)}
            className={`px-3 py-1 rounded transition-all flex items-center gap-1.5 ${
              !hasSelectedProduct ? 'cursor-not-allowed' : 'cursor-pointer'
            } ${
              !isAdvancedMode
                ? 'bg-white text-blue-700 font-bold shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
            <span>Simple Mode</span>
          </button>
          <button
            type="button"
            disabled={!hasSelectedProduct}
            onClick={() => setIsAdvancedMode(true)}
            className={`px-3 py-1 rounded transition-all flex items-center gap-1.5 ${
              !hasSelectedProduct ? 'cursor-not-allowed' : 'cursor-pointer'
            } ${
              isAdvancedMode
                ? 'bg-blue-600 text-white font-bold shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Advanced Mode</span>
          </button>
        </div>
      </div>

      {/* Mode Notification / Locked Product Prompt */}
      {!hasSelectedProduct ? (
        <div className="p-2.5 px-3 bg-amber-50/80 dark:bg-amber-950/30 rounded-lg border border-amber-200/80 dark:border-amber-800/60 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200 font-medium">
          <Lock className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
          <span>Select a UPVC window or door typology above to unlock dimensions and configuration.</span>
        </div>
      ) : !isAdvancedMode ? (
        <div className="p-2.5 px-3 bg-emerald-50/70 rounded-lg border border-emerald-200/60 flex items-center justify-between text-xs text-emerald-900">
          <span className="flex items-center gap-1.5">
            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              <strong>Simple Mode:</strong> Core dimensions &amp; layout enabled. Standard 60mm series, 5mm toughened glass, and hardware pre-applied.
            </span>
          </span>
          <button
            type="button"
            onClick={() => setIsAdvancedMode(true)}
            className="text-[11px] font-bold text-blue-700 hover:underline shrink-0 ml-2"
          >
            Customize More →
          </button>
        </div>
      ) : (
        <div className="p-2.5 px-3 bg-blue-50/70 rounded-lg border border-blue-200/60 flex items-center justify-between text-xs text-blue-900">
          <span className="flex items-center gap-1.5">
            <Settings2 className="w-4 h-4 text-blue-700 shrink-0" />
            <span>
              <strong>Advanced Mode Active:</strong> Configure custom profile series, glass packages, mosquito mesh, hardware locks, and installation rates.
            </span>
          </span>
          <button
            type="button"
            onClick={() => setIsAdvancedMode(false)}
            className="text-[11px] font-bold text-slate-600 hover:text-slate-900 shrink-0 ml-2"
          >
            Back to Simple
          </button>
        </div>
      )}

      <fieldset
        disabled={!hasSelectedProduct}
        aria-disabled={!hasSelectedProduct}
        className={`min-w-0 border-0 p-0 m-0 flex flex-col gap-4 ${
          !hasSelectedProduct ? 'opacity-50 pointer-events-none select-none' : ''
        }`}
      >

      {/* CORE FIELDS: Measurements & Dimensions */}
      <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-2">
            <Ruler className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            <span>Measurements &amp; Dimensions</span>
          </h4>
        </div>

        {/* Width, Height, Unit & Quantity — 2 cols on phones, 4 cols on tablet/desktop */}
        <div
          className={`grid gap-2.5 sm:gap-3 items-end ${
            unit === 'in-soot'
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.2fr_1.2fr_1fr_1fr]'
              : 'grid-cols-2 sm:grid-cols-4'
          }`}
        >
          {/* Width Input */}
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs">
              <label htmlFor="cfg-width-input" className="font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                Width (W)
              </label>
              <span className="font-mono text-[11px] text-slate-500 font-medium truncate">{wMm} mm</span>
            </div>
            {unit === 'in-soot' ? (
              <div className="grid grid-cols-2 gap-1.5 min-w-0">
                <input
                  id="cfg-width-input"
                  className="w-full min-w-0 h-11 sm:h-10 px-2.5 rounded-lg bg-white border border-slate-300 font-mono text-sm font-bold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  type="number"
                  inputMode="decimal"
                  step="1"
                  min="0"
                  placeholder="inch"
                  aria-label="Width Inches"
                  value={rawWidth || ''}
                  onChange={(e) => onUpdateWidth(Math.max(0, parseFloat(e.target.value) || 0))}
                />
                <input
                  className="w-full min-w-0 h-11 sm:h-10 px-2.5 rounded-lg bg-white border border-slate-300 font-mono text-sm font-bold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  type="number"
                  inputMode="decimal"
                  step="1"
                  min="0"
                  max={SOOT_PER_INCH - 1}
                  placeholder="soot"
                  aria-label="Width Soot"
                  value={rawWidthSoot || ''}
                  onChange={(e) =>
                    onUpdateWidthSoot?.(Math.min(SOOT_PER_INCH - 1, Math.max(0, parseFloat(e.target.value) || 0)))
                  }
                />
              </div>
            ) : (
              <input
                id="cfg-width-input"
                className="w-full min-w-0 h-11 sm:h-10 px-3 rounded-lg bg-white border border-slate-300 font-mono text-sm font-bold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                type="number"
                inputMode="decimal"
                step={unit === 'mm' || unit === 'soot' ? '1' : '0.5'}
                min={unit === 'soot' || unit === 'ft' || unit === 'cm' ? '1' : '6'}
                placeholder={UNIT_INPUT_PLACEHOLDER[unit]}
                value={rawWidth || ''}
                onChange={(e) => onUpdateWidth(parseFloat(e.target.value) || 0)}
              />
            )}
          </div>

          {/* Height Input */}
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs">
              <label htmlFor="cfg-height-input" className="font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                Height (H)
              </label>
              <span className="font-mono text-[11px] text-slate-500 font-medium truncate">{hMm} mm</span>
            </div>
            {unit === 'in-soot' ? (
              <div className="grid grid-cols-2 gap-1.5 min-w-0">
                <input
                  id="cfg-height-input"
                  className="w-full min-w-0 h-11 sm:h-10 px-2.5 rounded-lg bg-white border border-slate-300 font-mono text-sm font-bold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  type="number"
                  inputMode="decimal"
                  step="1"
                  min="0"
                  placeholder="inch"
                  aria-label="Height Inches"
                  value={rawHeight || ''}
                  onChange={(e) => onUpdateHeight(Math.max(0, parseFloat(e.target.value) || 0))}
                />
                <input
                  className="w-full min-w-0 h-11 sm:h-10 px-2.5 rounded-lg bg-white border border-slate-300 font-mono text-sm font-bold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  type="number"
                  inputMode="decimal"
                  step="1"
                  min="0"
                  max={SOOT_PER_INCH - 1}
                  placeholder="soot"
                  aria-label="Height Soot"
                  value={rawHeightSoot || ''}
                  onChange={(e) =>
                    onUpdateHeightSoot?.(Math.min(SOOT_PER_INCH - 1, Math.max(0, parseFloat(e.target.value) || 0)))
                  }
                />
              </div>
            ) : (
              <input
                id="cfg-height-input"
                className="w-full min-w-0 h-11 sm:h-10 px-3 rounded-lg bg-white border border-slate-300 font-mono text-sm font-bold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                type="number"
                inputMode="decimal"
                step={unit === 'mm' || unit === 'soot' ? '1' : '0.5'}
                min={unit === 'soot' || unit === 'ft' || unit === 'cm' ? '1' : '6'}
                placeholder={UNIT_INPUT_PLACEHOLDER[unit]}
                value={rawHeight || ''}
                onChange={(e) => onUpdateHeight(parseFloat(e.target.value) || 0)}
              />
            )}
          </div>

          {/* Measurement Unit Dropdown */}
          <div className="flex flex-col gap-1 min-w-0">
            <label htmlFor="cfg-unit-select" className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Unit
            </label>
            <div className="relative flex items-center min-w-0">
              <span
                className="pointer-events-none absolute left-2.5 text-slate-500 flex items-center"
                aria-hidden="true"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 6h18M3 18h18M7 6v12M17 6v12" />
                </svg>
              </span>
              <select
                id="cfg-unit-select"
                aria-label="Measurement Unit"
                value={unit}
                onChange={(e) => handleUnitChange(e.target.value as MeasurementUnit)}
                className="w-full min-w-0 h-11 sm:h-10 pl-8 pr-7 rounded-lg bg-white border border-slate-300 text-xs sm:text-[13px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs appearance-none cursor-pointer truncate"
              >
                {MEASUREMENT_UNIT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none w-4 h-4 text-slate-500 absolute right-2 shrink-0"
                aria-hidden="true"
              />
            </div>
          </div>

          {/* Quantity Stepper */}
          <div className="flex flex-col gap-1 min-w-0">
            <label htmlFor="cfg-qty-input" className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Quantity
            </label>
            <div className="flex items-center h-11 sm:h-10 bg-white rounded-lg border border-slate-300 shadow-2xs overflow-hidden divide-x divide-slate-200 min-w-0">
              <button
                onClick={() => onUpdateQuantity(Math.max(0, (quantity || 0) - 1))}
                className="w-10 h-full flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer shrink-0"
                type="button"
                aria-label="Decrease quantity"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                id="cfg-qty-input"
                className="w-full min-w-0 text-center font-mono text-sm font-bold text-slate-900 bg-transparent focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                type="number"
                inputMode="decimal"
                min="0"
                placeholder="0"
                value={quantity || ''}
                onChange={(e) => onUpdateQuantity(Math.max(0, parseInt(e.target.value, 10) || 0))}
              />
              <button
                onClick={() => onUpdateQuantity((quantity || 0) + 1)}
                className="w-10 h-full flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer shrink-0"
                type="button"
                aria-label="Increase quantity"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Auto-Calculated Area Ledger */}
        <div className="p-2 px-3 bg-slate-50 rounded-xl flex items-center justify-between text-xs text-slate-700 border border-slate-200/80">
          <span className="font-semibold flex items-center gap-1.5">
            <svg className="w-4 h-4 text-blue-600 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
            Area: {areaPerUnit.toFixed(2)} sq.ft / unit
          </span>
          <span className="font-mono font-bold bg-blue-50 px-2.5 py-0.5 rounded-md text-slate-900 border border-blue-200/60">
            Batch Total: {totalArea.toFixed(2)} sq.ft
          </span>
        </div>

        {unit === 'in-soot' && (
          <div className="text-[11px] text-blue-800 bg-blue-50/70 border border-blue-200/70 rounded-lg px-2.5 py-1.5 font-medium">
            Indian Soot Scale: <strong>1 Inch = 8 Soot</strong> (1 Soot = 3.175 mm). Example: 48&quot; + 4 Soot = 48.5&quot; (1231.9 mm).
          </div>
        )}
      </div>

      {/* FRAME & SASH LAYOUT OPTIONS (RELEVANT TO SELECTED PRODUCT ONLY) */}
      <div className="bg-slate-50/70 p-3.5 rounded-xl border border-slate-200/80 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800 tracking-tight">
            Frame &amp; Sash Layout
          </span>
        </div>

        {!hasSelectedProduct ? (
          <div className="text-xs text-slate-500 bg-white/80 rounded-lg border border-dashed border-slate-200 px-3 py-2">
            Track count, sash panels, and opening swing options will appear here once you select a typology above.
          </div>
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {/* If Sliding: Track & Panel counts, Sliding Direction, and Custom Sash Panel Types */}
          {isSliding && (() => {
            const isFixedSlidingDoor = typologyId === 'fixed-sliding-door';
            const isSlidingDoorFamily =
              typologyId === '2track-sliding-door' || typologyId === '3track-sliding-door';
            const validTrackOptions = isFixedSlidingDoor
              ? [2]
              : isSlidingDoorFamily
              ? [2, 3]
              : [2, 3, 4];
            const effectiveTracks = isFixedSlidingDoor ? 2 : trackCount;
            const { min: minSashes, max: maxSashes } = getSlidingPanelRange(effectiveTracks);
            const validSashOptions = Array.from(
              { length: maxSashes - minSashes + 1 },
              (_, i) => minSashes + i
            );
            const safePanelCount = Math.min(maxSashes, Math.max(minSashes, panelCount || minSashes));
            const resolvedSashes = resolveSashTypes(
              safePanelCount,
              typologyId,
              accessories.mosquitoMesh,
              openingDirection,
              sashTypes
            );
            const resolvedDirs = resolveSashDirections(
              safePanelCount,
              openingDirection,
              sashDirections
            );
            const panelSummaryLine = formatPanelSummaryLine(resolvedSashes);
            const highlightedPanelIdx = Math.min(safePanelCount - 1, Math.max(0, activePanelIndex));

            const getMovementStatusLabel = (sType: SashPanelType, sDir: SashSlideDirection) => {
              if (sType === 'fixed') return 'Stationary';
              if (sDir === 'right') return 'Sliding right';
              if (sDir === 'bi') return 'Sliding both ways';
              return 'Sliding left';
            };

            return (
              <div className="sm:col-span-2 flex flex-col gap-3.5 @container">
                {/* SECTION A: Frame Configuration */}
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-1 @[280px]:grid-cols-2 @[460px]:grid-cols-3 gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1">
                        <span>Tracks</span>
                        <span
                          title="Tracks are the frame channels that sliding panels run inside."
                          aria-label="Tracks are frame channels"
                          className="text-slate-400 inline-flex items-center cursor-help"
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                        </span>
                      </label>
                      <select
                        aria-label="Track Count"
                        value={effectiveTracks}
                        disabled={isFixedSlidingDoor}
                        onChange={(e) => onUpdateTrackCount(parseInt(e.target.value) || 2)}
                        className={`h-10 px-2.5 leading-normal rounded-lg border text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          isFixedSlidingDoor
                            ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                            : 'bg-white border-slate-200 text-slate-800'
                        }`}
                      >
                        {validTrackOptions.map((t) => (
                          <option key={t} value={t}>
                            {t} Tracks
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-semibold text-slate-700">
                        Sashes (Panels)
                      </label>
                      <select
                        aria-label="Sashes (Panels)"
                        value={safePanelCount}
                        onChange={(e) => onUpdatePanelCount(parseInt(e.target.value) || minSashes)}
                        className="h-10 px-2.5 leading-normal rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        {validSashOptions.map((p) => (
                          <option key={p} value={p}>
                            {p} {p === 1 ? 'Sash' : 'Sashes'}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="@[280px]:col-span-2 @[460px]:col-span-1 flex flex-col gap-1">
                      <label className="text-xs font-semibold text-slate-700">
                        Sliding direction
                      </label>
                      <select
                        aria-label="Sliding direction"
                        value={openingDirection}
                        onChange={(e) => onUpdateOpeningDirection(e.target.value as OpeningDirection)}
                        className="h-10 px-2.5 leading-normal rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <option value="slide-left">← Slide Left</option>
                        <option value="slide-right">→ Slide Right</option>
                        <option value="slide-bi">↔ Bi-Parting (Center Split)</option>
                      </select>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500">
                    {isFixedSlidingDoor
                      ? `Fixed + Sliding uses 2 frame channels (${minSashes}–${maxSashes} panels).`
                      : `Tracks are the frame channels (${effectiveTracks} tracks allow ${minSashes}–${maxSashes} panels; changing tracks updates type & rate).`}
                  </p>
                </div>

                {/* SECTION B: Visual Frame & Sash Diagram (Mobile/Tablet only; Desktop uses sticky Design Preview) */}
                <div
                  className="xl:hidden bg-white rounded-xl border border-slate-200 p-3 flex flex-col gap-2"
                  aria-label="Visual frame and sash diagram"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      Interactive Frame Preview
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {effectiveTracks} frame {effectiveTracks === 1 ? 'channel' : 'channels'} • Tap a panel to select
                    </span>
                  </div>

                  {(() => {
                    const svgW = Math.max(320, safePanelCount * 56 + 24);
                    const svgH = 114;
                    const outerX = 8;
                    const outerY = 8;
                    const outerW = svgW - 16;
                    const outerH = 84;
                    const innerPad = 6;
                    const innerX = outerX + innerPad;
                    const innerY = outerY + innerPad;
                    const innerW = outerW - innerPad * 2;
                    const innerH = outerH - innerPad * 2;
                    const overlap = safePanelCount >= 6 ? 4 : 6;
                    const panelW = (innerW + overlap * (safePanelCount - 1)) / safePanelCount;

                    return (
                      <svg
                        viewBox={`0 0 ${svgW} ${svgH}`}
                        className="w-full h-28 select-none"
                        role="img"
                        aria-label={`${effectiveTracks}-track frame with ${safePanelCount} panels`}
                      >
                        <defs>
                          <pattern id="cfgMeshHatch" width="6" height="6" patternUnits="userSpaceOnUse">
                            <line x1="0" y1="3" x2="6" y2="3" stroke="#10b981" strokeWidth="0.6" opacity="0.45" />
                            <line x1="3" y1="0" x2="3" y2="6" stroke="#10b981" strokeWidth="0.6" opacity="0.45" />
                          </pattern>
                        </defs>

                        {/* Outer Frame */}
                        <rect
                          x={outerX}
                          y={outerY}
                          width={outerW}
                          height={outerH}
                          rx="4"
                          fill="#f8fafc"
                          stroke="#64748b"
                          strokeWidth="1.8"
                        />

                        {/* Track Channels Representation along top & sill */}
                        {Array.from({ length: effectiveTracks }).map((_, tIdx) => {
                          const grooveYTop = outerY + 2 + tIdx * 1.4;
                          const grooveYBot = outerY + outerH - 2 - tIdx * 1.4;
                          return (
                            <g key={`tr-${tIdx}`}>
                              <line x1={innerX} y1={grooveYTop} x2={innerX + innerW} y2={grooveYTop} stroke="#cbd5e1" strokeWidth="0.8" />
                              <line x1={innerX} y1={grooveYBot} x2={innerX + innerW} y2={grooveYBot} stroke="#94a3b8" strokeWidth="0.9" />
                            </g>
                          );
                        })}

                        {/* Individual Numbered Panels S1..SN */}
                        {resolvedSashes.map((sType, idx) => {
                          const sDir = resolvedDirs[idx] || 'left';
                          const trackNo = Math.min(
                            effectiveTracks,
                            Math.floor((idx * effectiveTracks) / safePanelCount) + 1
                          );
                          const px = innerX + idx * (panelW - overlap);
                          const py = innerY + (trackNo - 1) * 1.5;
                          const ph = innerH - (effectiveTracks - 1) * 1.5;
                          const isSelected = highlightedPanelIdx === idx;
                          const isMovable = sType === 'glass' || sType === 'mesh';

                          const paneFill =
                            sType === 'mesh'
                              ? 'url(#cfgMeshHatch)'
                              : sType === 'fixed'
                              ? '#f1f5f9'
                              : isSelected
                              ? '#dbeafe'
                              : '#eff6ff';
                          const paneStroke = isSelected
                            ? '#2563eb'
                            : sType === 'mesh'
                            ? '#059669'
                            : sType === 'fixed'
                            ? '#94a3b8'
                            : '#3b82f6';
                          const midX = px + panelW / 2;
                          const midY = py + ph / 2;
                          const arrowGlyph = sDir === 'right' ? '→' : sDir === 'bi' ? '↔' : '←';

                          return (
                            <g
                              key={`diag-${idx}`}
                              role="button"
                              tabIndex={0}
                              aria-pressed={isSelected}
                              aria-label={`Select panel S${idx + 1}: ${sType}, ${getMovementStatusLabel(sType, sDir)}`}
                              onClick={() => handleSelectPanelIndex(idx)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  handleSelectPanelIndex(idx);
                                }
                              }}
                              className="cursor-pointer focus:outline-none"
                            >
                              {isSelected && (
                                <rect
                                  x={px - 1.5}
                                  y={py - 1.5}
                                  width={panelW + 3}
                                  height={ph + 3}
                                  rx="4"
                                  fill="none"
                                  stroke="#93c5fd"
                                  strokeWidth="2.5"
                                />
                              )}
                              <rect
                                x={px}
                                y={py}
                                width={panelW}
                                height={ph}
                                rx="2.5"
                                fill="#ffffff"
                                stroke={paneStroke}
                                strokeWidth={isSelected ? '2.2' : '1.3'}
                              />
                              <rect
                                x={px + 3}
                                y={py + 3}
                                width={Math.max(8, panelW - 6)}
                                height={Math.max(12, ph - 6)}
                                rx="1.5"
                                fill={paneFill}
                              />
                              {/* Panel ID pill (S1, S2...) */}
                              <rect
                                x={midX - 12}
                                y={py + 6}
                                width="24"
                                height="14"
                                rx="3"
                                fill={isSelected ? '#2563eb' : '#ffffff'}
                                stroke={isSelected ? '#2563eb' : '#cbd5e1'}
                                strokeWidth="1"
                              />
                              <text
                                x={midX}
                                y={py + 16}
                                textAnchor="middle"
                                fontSize="9"
                                fontFamily="JetBrains Mono, monospace"
                                fontWeight="bold"
                                fill={isSelected ? '#ffffff' : '#0f172a'}
                              >
                                S{idx + 1}
                              </text>

                              {/* Movement arrow or stationary dot */}
                              {isMovable ? (
                                <>
                                  <rect
                                    x={midX - 11}
                                    y={midY + 1}
                                    width="22"
                                    height="15"
                                    rx="4"
                                    fill="#2563eb"
                                  />
                                  <text
                                    x={midX}
                                    y={midY + 12}
                                    textAnchor="middle"
                                    fontSize="10"
                                    fontWeight="bold"
                                    fill="#ffffff"
                                  >
                                    {arrowGlyph}
                                  </text>
                                </>
                              ) : (
                                <circle cx={midX} cy={midY + 8} r="3" fill="#94a3b8" />
                              )}

                              {/* Short type + track footer below outer sill */}
                              <text
                                x={midX}
                                y={outerY + outerH + 14}
                                textAnchor="middle"
                                fontSize="8.5"
                                fontFamily="Inter, sans-serif"
                                fontWeight={isSelected ? 'bold' : '600'}
                                fill={isSelected ? '#1d4ed8' : '#64748b'}
                              >
                                {sType === 'mesh' ? 'Mesh' : sType === 'fixed' ? 'Fixed' : 'Glass'} • T{trackNo}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    );
                  })()}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs bg-blue-100 border border-blue-500 inline-block" />
                        Glass
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs bg-emerald-100 border border-emerald-600 inline-block" />
                        Mesh
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs bg-slate-200 border border-slate-400 inline-block" />
                        Fixed (Stationary)
                      </span>
                    </div>
                    <span className="font-semibold text-blue-700">
                      Selected: Sash {highlightedPanelIdx + 1}
                    </span>
                  </div>
                </div>

                {/* SECTION C: Customize Sash Panels */}
                {onUpdateSashTypes && (
                  <div className="flex flex-col gap-2.5 pt-2.5 border-t border-slate-200/80">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <label className="text-sm font-semibold text-slate-800">
                          Customize sash panels
                        </label>
                        <span className="text-xs font-medium text-blue-700">
                          {panelSummaryLine}
                        </span>
                      </div>

                      <div className="flex flex-col items-end gap-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-slate-500">
                            Quick presets:
                          </span>
                          <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 gap-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateSashTypes(Array.from({ length: safePanelCount }, () => 'glass'))
                              }
                              className="h-8 px-2.5 rounded-md bg-white text-xs font-semibold text-slate-700 hover:text-blue-700 shadow-2xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                            >
                              All Glass
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateSashTypes(
                                  buildDefaultSashTypes(safePanelCount, typologyId, true, openingDirection)
                                )
                              }
                              className="h-8 px-2.5 rounded-md bg-white text-xs font-semibold text-slate-700 hover:text-emerald-700 shadow-2xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                            >
                              With Mesh
                            </button>
                          </div>
                        </div>
                        <span className="text-[11px] text-slate-500">
                          Applies to all panels; edit individual panels below.
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 @[430px]:grid-cols-2 gap-2.5">
                      {resolvedSashes.map((sType, sIdx) => {
                        const isMovableSash = sType === 'glass' || sType === 'mesh';
                        const sDir = resolvedDirs[sIdx] || 'left';
                        const isSelected = highlightedPanelIdx === sIdx;
                        const statusLabel = getMovementStatusLabel(sType, sDir);

                        return (
                          <div
                            key={sIdx}
                            onClick={() => handleSelectPanelIndex(sIdx)}
                            className={`rounded-xl border p-3 flex flex-col gap-2 transition-all cursor-pointer ${
                              isSelected
                                ? 'border-blue-500 bg-blue-50/40 ring-2 ring-blue-500/20'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            {/* Consistent Panel Card Header */}
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center justify-between gap-2 min-h-[36px]">
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`inline-flex items-center justify-center px-2.5 h-6 rounded-md text-xs font-bold ${
                                      isSelected
                                        ? 'bg-blue-600 text-white'
                                        : sType === 'mesh'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-slate-200 text-slate-800'
                                    }`}
                                  >
                                    Sash {sIdx + 1}
                                  </span>
                                  {isSelected && (
                                    <span className="text-[11px] font-semibold text-blue-700">
                                      Selected
                                    </span>
                                  )}
                                </div>

                                <div
                                  className={`inline-flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200/80 shrink-0 ${
                                    !isMovableSash ? 'opacity-45' : ''
                                  }`}
                                  role="group"
                                  aria-label={`Sash ${sIdx + 1} movement direction`}
                                >
                                  {(
                                    [
                                      { id: 'left', glyph: '←', label: 'Move left' },
                                      { id: 'bi', glyph: '↔', label: 'Move both ways' },
                                      { id: 'right', glyph: '→', label: 'Move right' },
                                    ] as const
                                  ).map((dirOpt) => {
                                    const active = isMovableSash && sDir === dirOpt.id;
                                    const disabled = !isMovableSash || !onUpdateSashDirections;
                                    return (
                                      <button
                                        key={dirOpt.id}
                                        type="button"
                                        disabled={disabled}
                                        title={isMovableSash ? dirOpt.label : 'Fixed sash cannot slide'}
                                        aria-label={`Sash ${sIdx + 1} ${dirOpt.label}`}
                                        aria-pressed={active}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleSelectPanelIndex(sIdx);
                                          if (disabled || !onUpdateSashDirections) return;
                                          const nextDirs = [...resolvedDirs];
                                          nextDirs[sIdx] = dirOpt.id;
                                          onUpdateSashDirections(nextDirs);
                                        }}
                                        className={`h-9 min-w-[32px] px-2 rounded-md text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                                          disabled
                                            ? 'text-slate-400 cursor-not-allowed'
                                            : active
                                            ? 'bg-blue-600 text-white shadow-2xs cursor-pointer'
                                            : 'text-slate-600 hover:text-slate-900 cursor-pointer'
                                        }`}
                                      >
                                        {dirOpt.glyph}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                              <span className="text-xs text-slate-600 font-medium leading-tight">
                                {statusLabel}
                              </span>
                            </div>

                            {/* Segmented Panel Type Control */}
                            <div
                              className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5 border border-slate-200/60"
                              role="group"
                              aria-label={`Sash ${sIdx + 1} panel type`}
                            >
                              {(
                                [
                                  { id: 'glass', label: 'Glass' },
                                  { id: 'mesh', label: 'Mesh' },
                                  { id: 'fixed', label: 'Fixed' },
                                ] as const
                              ).map((typeOpt) => {
                                const active = sType === typeOpt.id;
                                return (
                                  <button
                                    key={typeOpt.id}
                                    type="button"
                                    aria-label={`Sash ${sIdx + 1} ${typeOpt.label}`}
                                    aria-pressed={active}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleSelectPanelIndex(sIdx);
                                      const nextList = [...resolvedSashes];
                                      nextList[sIdx] = typeOpt.id;
                                      onUpdateSashTypes(nextList);
                                    }}
                                    className={`h-9 rounded-md text-xs transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                                      active
                                        ? 'bg-blue-50 border border-blue-300 text-blue-800 font-semibold shadow-2xs'
                                        : 'text-slate-600 font-medium hover:text-slate-900 border border-transparent'
                                    }`}
                                  >
                                    {typeOpt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* If Openable / Casement: Panel Count (for Casement Window) + Opening Direction / Swing */}
          {isOpenable && (
            <>
              {typologyId === 'casement-openable-win' && (
                <div className="flex flex-col gap-1">
                  <label className="font-bold text-slate-700">Casement Panels</label>
                  <select
                    aria-label="Casement Panel Count"
                    value={panelCount >= 2 ? 2 : 1}
                    onChange={(e) => onUpdatePanelCount(parseInt(e.target.value, 10) || 1)}
                    className="h-9 px-2 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value={1}>1 Panel (Single Sash)</option>
                    <option value={2}>2 Panels (Double Casement)</option>
                  </select>
                </div>
              )}
              <div className={`flex flex-col gap-1 ${typologyId === 'casement-openable-win' ? '' : 'sm:col-span-2'}`}>
                <label className="font-bold text-slate-700">Opening Direction &amp; Swing Action</label>
                {typologyId === 'casement-openable-win' && panelCount >= 2 ? (
                  <div className="h-9 px-2.5 rounded-lg bg-slate-100 border border-slate-200 font-bold text-slate-600 flex items-center">
                    Dual Outward Swing (Left + Right)
                  </div>
                ) : (
                  <select
                    value={openingDirection}
                    onChange={(e) => onUpdateOpeningDirection(e.target.value as OpeningDirection)}
                    className="h-9 px-2 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="swing-right">Side Hung (Hinges Left, Opens Right Outward)</option>
                    <option value="swing-left">Side Hung (Hinges Right, Opens Left Outward)</option>
                    {typologyId === 'tilt-turn-win' && <option value="tilt-turn">Dual Axis Tilt &amp; Turn (Inward)</option>}
                    {typologyId === 'french-door' && <option value="french-door">French Double Swing (Dual Leaves)</option>}
                  </select>
                )}
              </div>
            </>
          )}

          {/* If Ventilator: Louver Blades & Exhaust Cutout */}
          {isVent && (
            <div className="flex items-center justify-between sm:col-span-2 p-2 bg-white rounded-lg border border-slate-200">
              <div className="flex flex-col">
                <span className="font-bold text-slate-800">Circular Exhaust Fan Cutout</span>
                <span className="text-[11px] text-slate-500">Provide integrated circular ring for exhaust fan</span>
              </div>
              <input
                type="checkbox"
                checked={accessories.exhaustFanCutout}
                onChange={() => onToggleAccessory('exhaustFanCutout')}
                className="w-5 h-5 rounded text-blue-600 accent-blue-600"
              />
            </div>
          )}

          {/* If Combination Window: Fixed + Active Sash Split */}
          {isCombination && (
            <>
              <div className="flex flex-col gap-1">
                <label className="font-bold text-slate-700">Section Split (Fixed + Active)</label>
                <select
                  value={panelCount}
                  onChange={(e) => onUpdatePanelCount(parseInt(e.target.value, 10) || 2)}
                  className="h-9 px-2 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value={2}>2 Sections (Fixed + Openable)</option>
                  <option value={3}>3 Sections (2 Fixed + 1 Openable)</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-bold text-slate-700">Active Leaf Action</label>
                <select
                  value={openingDirection}
                  onChange={(e) => onUpdateOpeningDirection(e.target.value as OpeningDirection)}
                  className="h-9 px-2 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="slide-left">Slide Left (Fixed Left + Slider Right)</option>
                  <option value="slide-right">Slide Right (Slider Left + Fixed Right)</option>
                  <option value="swing-right">Casement Outward Right</option>
                  <option value="swing-left">Casement Outward Left</option>
                </select>
              </div>
            </>
          )}

          {/* If Bi-Fold / Folding Door: Leaves & Folding Stack Direction */}
          {isBifold && (
            <>
              <div className="flex flex-col gap-1">
                <label className="font-bold text-slate-700">Folding Leaves Count</label>
                <select
                  value={panelCount}
                  onChange={(e) => onUpdatePanelCount(parseInt(e.target.value, 10) || 3)}
                  className="h-9 px-2 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value={3}>3 Folding Leaves</option>
                  <option value={4}>4 Folding Leaves</option>
                  <option value={5}>5 Folding Leaves</option>
                  <option value={6}>6 Folding Leaves</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-bold text-slate-700">Accordion Stack Direction</label>
                <select
                  value={openingDirection}
                  onChange={(e) => onUpdateOpeningDirection(e.target.value as OpeningDirection)}
                  className="h-9 px-2 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="slide-left">Fold &amp; Stack Left</option>
                  <option value="slide-right">Fold &amp; Stack Right</option>
                  <option value="slide-bi">Bi-Parting Stack (Both Sides)</option>
                </select>
              </div>
            </>
          )}

          {/* If Fixed Frame / Glass Partition: Mullion Bay Layout */}
          {isFixed && (
            <>
              <div className="flex flex-col gap-1">
                <label className="font-bold text-slate-700">Mullion / Bay Division</label>
                <select
                  value={panelCount}
                  onChange={(e) => onUpdatePanelCount(parseInt(e.target.value, 10) || 1)}
                  className="h-9 px-2 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value={1}>1 Full Picture Glass Bay</option>
                  <option value={2}>2 Bays (Center Vertical Mullion)</option>
                  <option value={3}>3 Bays (Dual Vertical Mullions)</option>
                </select>
              </div>
              <div className="flex flex-col justify-center p-2 bg-white rounded-lg border border-slate-200 text-[11px] text-slate-600">
                <span className="font-bold text-slate-800">Sealed Fixed Glazing</span>
                <span>Perimeter glazing bead • Non-opening frame</span>
              </div>
            </>
          )}

          {/* If Custom Product: Panel Count & Operation */}
          {isCustomProduct && (
            <>
              <div className="flex flex-col gap-1">
                <label className="font-bold text-slate-700">Sections / Panels</label>
                <select
                  value={panelCount}
                  onChange={(e) => onUpdatePanelCount(parseInt(e.target.value, 10) || 1)}
                  className="h-9 px-2 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value={1}>1 Unit / Section</option>
                  <option value={2}>2 Sections</option>
                  <option value={3}>3 Sections</option>
                  <option value={4}>4 Sections</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-bold text-slate-700">Sash Operation</label>
                <select
                  value={openingDirection}
                  onChange={(e) => onUpdateOpeningDirection(e.target.value as OpeningDirection)}
                  className="h-9 px-2 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="fixed">Fixed / Standard Unit</option>
                  <option value="slide-left">Sliding Left</option>
                  <option value="swing-right">Openable Swing</option>
                </select>
              </div>
            </>
          )}
        </div>
        )}
      </div>

      {/* ADVANCED MODE SECTION (Hidden by default, revealed only when isAdvancedMode is true) */}
      {isAdvancedMode && (
        <div className="p-4 bg-slate-50 rounded-xl border border-blue-200 flex flex-col gap-4 animate-in fade-in duration-200">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200">
            <span className="text-xs font-bold text-blue-900 uppercase tracking-wide flex items-center gap-1.5">
              <Settings2 className="w-4 h-4 text-blue-700" />
              Advanced Engineering &amp; Material Options
            </span>
            <span className="font-mono text-[11px] text-slate-500">Shop Customization</span>
          </div>

          {/* 1. Frame Profile Series & Brand */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-slate-800 flex items-center justify-between">
                <span>Profile Brand &amp; Foil Series</span>
                {onAddProfileBrand ? (
                  <button
                    type="button"
                    onClick={() => setShowAddBrandForm((prev) => !prev)}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    {showAddBrandForm ? 'Cancel' : '+ Add Brand'}
                  </button>
                ) : (
                  <span className="font-mono text-[11px] text-slate-500 font-medium">60mm Series</span>
                )}
              </label>
              <div className="relative">
                <select
                  value={profileBrand}
                  onChange={(e) => handleProfileSelect(e.target.value)}
                  className="w-full h-10 pl-3 pr-8 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 appearance-none cursor-pointer"
                >
                  {availableBrands.map((brand) => (
                    <option key={brand.id} value={brand.name}>
                      {brand.name}
                    </option>
                  ))}
                  {!availableBrands.some((b) => b.name === profileBrand) && profileBrand && (
                    <option value={profileBrand}>{profileBrand}</option>
                  )}
                </select>
                <ChevronDown className="w-4 h-4 absolute right-2.5 top-3 text-slate-500 pointer-events-none" />
              </div>

              {showAddBrandForm && (
                <div className="mt-1.5 p-2 rounded-lg bg-white border border-blue-200 flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="e.g. Rehau Euro 60"
                    value={quickBrandName}
                    onChange={(e) => setQuickBrandName(e.target.value)}
                    className="flex-1 min-w-0 h-8 px-2 rounded border border-slate-300 text-xs font-medium text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600"
                  />
                  <select
                    value={quickBrandFoil}
                    onChange={(e) => setQuickBrandFoil(e.target.value as ProfileFoilColor)}
                    className="h-8 px-1.5 rounded border border-slate-300 text-[11px] font-semibold bg-white text-slate-800 cursor-pointer"
                  >
                    <option value="white">White</option>
                    <option value="wooden">Wood</option>
                    <option value="grey">Grey</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleSaveQuickBrand}
                    className="h-8 px-2.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              )}

              {/* Profile Color / Laminate Finish Selector */}
              <div className="mt-1.5 flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-slate-700">Profile Finish / Foil Color</span>
                <div
                  role="group"
                  aria-label="Profile Finish"
                  className="grid grid-cols-3 gap-1.5"
                >
                  {(
                    [
                      { id: 'white', label: 'White', swatch: 'bg-white border-slate-300' },
                      { id: 'wooden', label: 'Wooden / Oak', swatch: 'bg-amber-700 border-amber-900' },
                      { id: 'grey', label: 'Grey', swatch: 'bg-slate-600 border-slate-800' },
                    ] as const
                  ).map((opt) => {
                    const active = colorFoil === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onUpdateColorFoil(opt.id)}
                        className={`h-8 px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-50 border-blue-500 text-blue-800 shadow-2xs'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className={`w-3 h-3 rounded-full border shrink-0 ${opt.swatch}`} aria-hidden="true" />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 2. Glass Package */}
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-slate-800 flex items-center justify-between">
                <span>Glass Package / Glazing Type</span>
                <span className="font-mono text-[11px] text-emerald-700 font-bold">Toughened</span>
              </label>
              <div className="relative">
                <select
                  value={glassPackage}
                  onChange={(e) => onUpdateGlassPackage(e.target.value)}
                  className="w-full h-10 pl-3 pr-8 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 appearance-none cursor-pointer"
                >
                  <option value="5mm Clear Float (Toughened)">5mm Clear Float (Toughened Safety)</option>
                  <option value="Double Glazed (5+12A+5) DGU 22mm">Double Glazed (5+12A+5) DGU 22mm</option>
                  <option value="5mm Frosted / Pinhead Glass">5mm Frosted / Pinhead Obscure Glass</option>
                  <option value="6mm Tinted Glass (Reflective Grey)">6mm Tinted Glass (Reflective Grey)</option>
                  <option value="8mm Toughened Clear Glass">8mm Heavy Toughened Clear Glass</option>
                </select>
                <ChevronDown className="w-4 h-4 absolute right-2.5 top-3 text-slate-500 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* 3. Hardware, Mesh & Installation Charges */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-slate-900 uppercase tracking-wide">
              Hardware, Mesh &amp; Installation Charges
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {/* Rollers */}
              <label className="flex items-center gap-2 p-2 rounded-lg bg-white hover:bg-slate-50 cursor-pointer transition-all border border-slate-200">
                <input
                  type="checkbox"
                  checked={accessories.heavyDutyRollers}
                  onChange={() => onToggleAccessory('heavyDutyRollers')}
                  className="w-4 h-4 rounded text-blue-600 accent-blue-600"
                />
                <div className="flex flex-col">
                  <span className="font-bold text-slate-800">Heavy Duty Rollers</span>
                  <span className="text-[11px] text-slate-500">Brass Bearing tandem wheels</span>
                </div>
              </label>

              {/* Crescent Lock */}
              <label className="flex items-center gap-2 p-2 rounded-lg bg-white hover:bg-slate-50 cursor-pointer transition-all border border-slate-200">
                <input
                  type="checkbox"
                  checked={accessories.crescentLock}
                  onChange={() => onToggleAccessory('crescentLock')}
                  className="w-4 h-4 rounded text-blue-600 accent-blue-600"
                />
                <div className="flex flex-col">
                  <span className="font-bold text-slate-800">Crescent Sash Lock</span>
                  <span className="text-[11px] text-slate-500">Zinc die-cast with key</span>
                </div>
              </label>

              {/* SS304 Mosquito Mesh */}
              <label className="flex items-center gap-2 p-2 rounded-lg bg-white hover:bg-slate-50 cursor-pointer transition-all border border-slate-200">
                <input
                  type="checkbox"
                  checked={accessories.mosquitoMesh}
                  onChange={() => onToggleAccessory('mosquitoMesh')}
                  className="w-4 h-4 rounded text-blue-600 accent-blue-600"
                />
                <div className="flex flex-col">
                  <span className="font-bold text-slate-800">SS 304 Mosquito Mesh</span>
                  <span className="text-[11px] text-emerald-700 font-semibold">
                    {showCostRates ? '+₹35/sq.ft (Insect screen)' : 'Insect screen add-on'}
                  </span>
                </div>
              </label>

              {/* Site Fitting & Silicone Weather Seal */}
              <div
                className={`p-2.5 rounded-lg border transition-all col-span-1 sm:col-span-2 ${
                  accessories.siteFitting ? 'bg-blue-50/40 border-blue-200' : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={accessories.siteFitting}
                      onChange={() => onToggleAccessory('siteFitting')}
                      className="w-4 h-4 rounded text-blue-600 accent-blue-600"
                    />
                    <div className="flex flex-col">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-800 text-xs">Installation Charges</span>
                        {showCostRates && accessories.siteFitting && fittingRatePerSqFt === 0 && (
                          <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                            Free / Waived
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {accessories.siteFitting
                          ? !showCostRates
                            ? 'Weather sealing & installation included'
                            : fittingRatePerSqFt === 0
                            ? 'Included in scope (₹0 installation fee)'
                            : `+₹${fittingRatePerSqFt}/sq.ft weather sealing & installation`
                          : 'Supply Only (No installation)'}
                      </span>
                    </div>
                  </label>

                  {/* Free / Standard / Custom Rate Controls (hidden for staff role) */}
                  {showCostRates && accessories.siteFitting && onUpdateFittingRate && (
                    <div className="flex items-center gap-1.5 pl-6 sm:pl-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          onUpdateFittingRate(0);
                        }}
                        className={`px-2 py-1 rounded-md text-[10.5px] font-bold transition-all ${
                          fittingRatePerSqFt === 0
                            ? 'bg-emerald-600 text-white shadow-2xs'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                        title="Waive installation fee (Include free in order scope)"
                      >
                        Free (₹0)
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          onUpdateFittingRate(40);
                        }}
                        className={`px-2 py-1 rounded-md text-[10.5px] font-bold transition-all ${
                          fittingRatePerSqFt === 40
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                        title="Standard rate (₹40/sq.ft)"
                      >
                        ₹40/sq.ft
                      </button>
                      <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-md px-1.5 h-6 text-xs">
                        <span className="text-[10px] font-mono text-slate-400">₹</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="1"
                          value={fittingRatePerSqFt}
                          onChange={(e) => onUpdateFittingRate(Math.max(0, Number(e.target.value)))}
                          className="w-10 text-center font-mono text-[11px] font-bold text-slate-800 bg-transparent focus:outline-none"
                          title="Custom Rate per Sq.Ft"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 4. Structural Steel Core & Grill Options */}
          <div className="flex flex-wrap gap-4 pt-2 border-t border-slate-200 text-xs">
            <label className="flex items-center gap-1.5 text-slate-700 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={accessories.steelReinforcement}
                onChange={() => onToggleAccessory('steelReinforcement')}
                className="rounded text-blue-600 accent-blue-600"
              />
              <span>
                {showCostRates
                  ? '1.2mm Galvanized Steel Core (+₹15/sq.ft)'
                  : '1.2mm Galvanized Steel Core'}
              </span>
            </label>

            <label className="flex items-center gap-1.5 text-slate-700 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={accessories.georgianBars}
                onChange={() => onToggleAccessory('georgianBars')}
                className="rounded text-blue-600 accent-blue-600"
              />
              <span>
                {showCostRates
                  ? 'Internal Georgian Grill Bars (+₹35/sq.ft)'
                  : 'Internal Georgian Grill Bars'}
              </span>
            </label>
          </div>
        </div>
      )}

      {/* Item Location Tag & Add Button */}
      <div className="pt-1 flex flex-col gap-3">
        <div className="relative">
          <MapPin className="w-4 h-4 absolute left-3 top-3 text-slate-400 pointer-events-none" />
          <input
            aria-label="Location Tag"
            className="w-full h-10 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600 placeholder:text-slate-400"
            placeholder="Location Tag (e.g. Living Room Balcony, Master Bed, Kitchen)"
            type="text"
            value={locationTag}
            onChange={(e) => onUpdateLocationTag(e.target.value)}
          />
        </div>

        {/* Guidance or Validation Error */}
        {!hasSelectedProduct ? (
          <div className="text-[11px] text-slate-600 font-medium bg-slate-50 p-2 rounded-lg border border-slate-200">
            Select a product above, then enter Width, Height, and Quantity to add it.
          </div>
        ) : hasAnyDimensionInput && (widthInInches <= 0 || heightInInches <= 0 || !quantity || quantity <= 0) ? (
          <ErrorAlert
            variant="inline"
            message="Width, Height, and Quantity must be positive numbers greater than 0."
          />
        ) : null}

        <button
          onClick={onSubmitItem}
          disabled={!isReadyToSubmit}
          className={`hidden md:flex h-11 px-5 rounded-xl font-bold text-sm items-center justify-center gap-2 transition-all ${
            isReadyToSubmit
              ? 'bg-blue-600 text-white hover:bg-blue-700 active:scale-[0.99] shadow-md shadow-blue-500/20 cursor-pointer'
              : 'bg-slate-200 text-slate-400 cursor-not-allowed opacity-60'
          }`}
          type="button"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>{isEditing ? 'Update Quotation Item' : 'Add Item to Current Quotation'}</span>
          <kbd className="hidden sm:inline-block ml-1 px-1.5 py-0.5 text-[11px] font-mono bg-white/20 text-white rounded">
            Ctrl + Enter
          </kbd>
        </button>
      </div>
      </fieldset>
    </div>
  );
};
