import React, { useState } from 'react';
import {
  ItemAccessories,
  MeasurementUnit,
  OpeningDirection,
  OrgRole,
  ProductTypologyId,
  ProfileBrandOption,
  ProfileFoilColor,
} from '../../types';
import { DEFAULT_PROFILE_BRANDS } from '../../data/initialData';
import { canViewCostAndMargins } from '../../core/tenancy';
import { ErrorAlert } from '../common/ErrorAlert';
import {
  calculateAreaSqFt,
  fromInches,
  inchesToInchesAndSoot,
  inchesToMm,
  SOOT_PER_INCH,
  toInches,
} from '../../utils/calculations';
import {
  ChevronDown,
  Plus,
  Minus,
  Check,
  SlidersHorizontal,
  MapPin,
  Sparkles,
  Settings2,
  HelpCircle,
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
  onUpdateOpeningDirection: (dir: OpeningDirection) => void;
  onSubmitItem: () => void;
}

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
  onUpdateOpeningDirection,
  onSubmitItem,
}) => {
  // Simple Mode is active by default as requested
  const [isAdvancedMode, setIsAdvancedMode] = useState(initialAdvancedMode);
  const [showAddBrandForm, setShowAddBrandForm] = useState(false);
  const [quickBrandName, setQuickBrandName] = useState('');
  const [quickBrandFoil, setQuickBrandFoil] = useState<ProfileFoilColor>('white');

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
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setIsAdvancedMode(false)}
            className={`px-3 py-1 rounded transition-all flex items-center gap-1.5 ${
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
            onClick={() => setIsAdvancedMode(true)}
            className={`px-3 py-1 rounded transition-all flex items-center gap-1.5 ${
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

      {/* Mode Notification / Context Banner */}
      {!isAdvancedMode ? (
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

      {/* CORE FIELDS (Always Visible in Simple & Advanced Modes) */}
      <div className="bg-slate-50/90 p-3.5 rounded-xl border border-slate-200/70 flex flex-col gap-3">
        {/* Unit Toggle Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800 tracking-wide flex items-center gap-1.5">
            <svg className="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 6h18M3 18h18M7 6v12M17 6v12" />
            </svg>
            Measurement Unit
          </span>
          <div className="grid grid-cols-3 sm:inline-flex rounded-lg bg-white p-0.5 border border-slate-200 text-xs font-semibold shadow-2xs w-full sm:w-auto">
            {(
              [
                { id: 'in', label: 'Inches (in)' },
                { id: 'in-soot', label: 'In + Soot' },
                { id: 'soot', label: 'Soot' },
                { id: 'mm', label: 'mm' },
                { id: 'cm', label: 'cm' },
                { id: 'ft', label: 'Feet (ft)' },
              ] as { id: MeasurementUnit; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => handleUnitChange(opt.id)}
                className={`px-2 py-1 rounded transition-all whitespace-nowrap cursor-pointer ${
                  unit === opt.id ? 'bg-blue-600 text-white font-bold shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
                type="button"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Width, Height & Quantity Grid — fixed 3 equal columns regardless of unit */}
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3 items-end">
          {/* Width Input */}
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="cfg-width-input" className="font-bold text-slate-800">Width (W)</label>
              <span className="font-mono text-[11px] text-slate-500 font-medium">{wMm} mm</span>
            </div>
            {unit === 'in-soot' ? (
              <div className="grid grid-cols-2 gap-1.5 min-w-0">
                <div className="relative flex items-center min-w-0">
                  <input
                    id="cfg-width-input"
                    className="w-full min-w-0 h-11 sm:h-10 pl-2.5 pr-6 rounded-lg bg-white border border-slate-300 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs"
                    type="number"
                    inputMode="decimal"
                    step="1"
                    min="0"
                    placeholder="0"
                    aria-label="Width Inches"
                    value={rawWidth || ''}
                    onChange={(e) => onUpdateWidth(Math.max(0, parseFloat(e.target.value) || 0))}
                  />
                  <span className="absolute right-2 font-mono text-[10px] text-slate-500 font-bold select-none">
                    in
                  </span>
                </div>
                <div className="relative flex items-center min-w-0">
                  <input
                    className="w-full min-w-0 h-11 sm:h-10 pl-2.5 pr-8 rounded-lg bg-white border border-slate-300 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs"
                    type="number"
                    inputMode="decimal"
                    step="1"
                    min="0"
                    max={SOOT_PER_INCH - 1}
                    placeholder="0"
                    aria-label="Width Soot"
                    value={rawWidthSoot || ''}
                    onChange={(e) =>
                      onUpdateWidthSoot?.(Math.min(SOOT_PER_INCH - 1, Math.max(0, parseFloat(e.target.value) || 0)))
                    }
                  />
                  <span className="absolute right-1.5 font-mono text-[10px] text-slate-500 font-bold select-none">
                    soot
                  </span>
                </div>
              </div>
            ) : (
              <div className="relative flex items-center min-w-0">
                <input
                  id="cfg-width-input"
                  className="w-full min-w-0 h-11 sm:h-10 pl-3 pr-12 rounded-lg bg-white border border-slate-300 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs"
                  type="number"
                  inputMode="decimal"
                  step={unit === 'mm' || unit === 'soot' ? '1' : '0.5'}
                  min={unit === 'soot' || unit === 'ft' || unit === 'cm' ? '1' : '6'}
                  placeholder="0"
                  value={rawWidth || ''}
                  onChange={(e) => onUpdateWidth(parseFloat(e.target.value) || 0)}
                />
                <span className="absolute right-0 top-0 bottom-0 px-2.5 bg-slate-100 border-l border-slate-200 rounded-r-lg flex items-center font-mono text-xs text-slate-600 font-semibold select-none">
                  {unit}
                </span>
              </div>
            )}
          </div>

          {/* Height Input */}
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="cfg-height-input" className="font-bold text-slate-800">Height (H)</label>
              <span className="font-mono text-[11px] text-slate-500 font-medium">{hMm} mm</span>
            </div>
            {unit === 'in-soot' ? (
              <div className="grid grid-cols-2 gap-1.5 min-w-0">
                <div className="relative flex items-center min-w-0">
                  <input
                    id="cfg-height-input"
                    className="w-full min-w-0 h-11 sm:h-10 pl-2.5 pr-6 rounded-lg bg-white border border-slate-300 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs"
                    type="number"
                    inputMode="decimal"
                    step="1"
                    min="0"
                    placeholder="0"
                    aria-label="Height Inches"
                    value={rawHeight || ''}
                    onChange={(e) => onUpdateHeight(Math.max(0, parseFloat(e.target.value) || 0))}
                  />
                  <span className="absolute right-2 font-mono text-[10px] text-slate-500 font-bold select-none">
                    in
                  </span>
                </div>
                <div className="relative flex items-center min-w-0">
                  <input
                    className="w-full min-w-0 h-11 sm:h-10 pl-2.5 pr-8 rounded-lg bg-white border border-slate-300 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs"
                    type="number"
                    inputMode="decimal"
                    step="1"
                    min="0"
                    max={SOOT_PER_INCH - 1}
                    placeholder="0"
                    aria-label="Height Soot"
                    value={rawHeightSoot || ''}
                    onChange={(e) =>
                      onUpdateHeightSoot?.(Math.min(SOOT_PER_INCH - 1, Math.max(0, parseFloat(e.target.value) || 0)))
                    }
                  />
                  <span className="absolute right-1.5 font-mono text-[10px] text-slate-500 font-bold select-none">
                    soot
                  </span>
                </div>
              </div>
            ) : (
              <div className="relative flex items-center min-w-0">
                <input
                  id="cfg-height-input"
                  className="w-full min-w-0 h-11 sm:h-10 pl-3 pr-12 rounded-lg bg-white border border-slate-300 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs"
                  type="number"
                  inputMode="decimal"
                  step={unit === 'mm' || unit === 'soot' ? '1' : '0.5'}
                  min={unit === 'soot' || unit === 'ft' || unit === 'cm' ? '1' : '6'}
                  placeholder="0"
                  value={rawHeight || ''}
                  onChange={(e) => onUpdateHeight(parseFloat(e.target.value) || 0)}
                />
                <span className="absolute right-0 top-0 bottom-0 px-2.5 bg-slate-100 border-l border-slate-200 rounded-r-lg flex items-center font-mono text-xs text-slate-600 font-semibold select-none">
                  {unit}
                </span>
              </div>
            )}
          </div>

          {/* Quantity Stepper */}
          <div className="flex flex-col gap-1 min-w-0">
            <label htmlFor="cfg-qty-input" className="text-xs font-bold text-slate-800">Quantity</label>
            <div className="flex items-center h-11 sm:h-10 bg-white rounded-lg border border-slate-300 shadow-2xs overflow-hidden min-w-0">
              <button
                onClick={() => onUpdateQuantity(Math.max(0, (quantity || 0) - 1))}
                className="w-11 sm:w-10 h-full flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer shrink-0"
                type="button"
                aria-label="Decrease quantity"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                id="cfg-qty-input"
                className="w-full min-w-0 text-center font-mono text-sm font-bold text-slate-900 bg-transparent focus:outline-none"
                type="number"
                inputMode="decimal"
                min="0"
                placeholder="0"
                value={quantity || ''}
                onChange={(e) => onUpdateQuantity(Math.max(0, parseInt(e.target.value, 10) || 0))}
              />
              <button
                onClick={() => onUpdateQuantity((quantity || 0) + 1)}
                className="w-11 sm:w-10 h-full flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer shrink-0"
                type="button"
                aria-label="Increase quantity"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Auto-Calculated Area Ledger */}
        <div className="p-2 px-3 bg-blue-100/60 rounded-lg flex items-center justify-between text-xs text-blue-900 border border-blue-200/50">
          <span className="font-semibold flex items-center gap-1.5">
            <svg className="w-4 h-4 text-blue-700" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
            Area: {areaPerUnit.toFixed(1)} sq.ft / unit
          </span>
          <span className="font-mono font-bold bg-white px-2 py-0.5 rounded text-slate-900 shadow-2xs border border-blue-200/40">
            Batch Total: {totalArea.toFixed(1)} sq.ft
          </span>
        </div>

        {unit === 'in-soot' && (
          <div className="text-[11px] text-blue-800 bg-blue-50/70 border border-blue-200/70 rounded-lg px-2.5 py-1.5 font-medium">
            Indian Soot Scale: <strong>1 Inch = 8 Soot</strong> (1 Soot = 3.175 mm). Example: 48&quot; + 4 Soot = 48.5&quot; (1231.9 mm).
          </div>
        )}
      </div>

      {/* STANDARD CONFIGURATION OPTIONS (RELEVANT TO SELECTED PRODUCT ONLY) */}
      <div className="bg-slate-50/60 p-3.5 rounded-xl border border-slate-200/60 flex flex-col gap-2.5">
        <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
          Standard Configuration (Product Specific)
        </span>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {/* If Sliding: Track & Panel counts and Sliding Direction */}
          {isSliding && (
            <>
              <div className="flex flex-col gap-1">
                <label className="font-bold text-slate-700">Track &amp; Panel Configuration</label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={trackCount}
                    onChange={(e) => onUpdateTrackCount(parseInt(e.target.value) || 2)}
                    className="h-9 px-2 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value={2}>2 Tracks</option>
                    <option value={3}>3 Tracks</option>
                    <option value={4}>4 Tracks</option>
                  </select>
                  <select
                    value={panelCount}
                    onChange={(e) => onUpdatePanelCount(parseInt(e.target.value) || 2)}
                    className="h-9 px-2 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value={2}>2 Sashes</option>
                    <option value={3}>3 Sashes</option>
                    <option value={4}>4 Sashes</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-bold text-slate-700">Sliding Movement Direction</label>
                <select
                  value={openingDirection}
                  onChange={(e) => onUpdateOpeningDirection(e.target.value as OpeningDirection)}
                  className="h-9 px-2 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="slide-left">Slide Left (Active Right)</option>
                  <option value="slide-right">Slide Right (Active Left)</option>
                  <option value="slide-bi">Bi-Parting (Center Split)</option>
                </select>
              </div>
            </>
          )}

          {/* If Openable / Casement: Opening Direction / Swing */}
          {isOpenable && (
            <div className="flex flex-col gap-1 sm:col-span-2">
              <label className="font-bold text-slate-700">Opening Direction &amp; Swing Action</label>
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
            </div>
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
        </div>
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
          className={`h-11 px-5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all ${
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
    </div>
  );
};
