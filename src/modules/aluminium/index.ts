/**
 * Parallel Vertical Domain Module: Aluminium Architectural Fenestration
 * Supports Powder Coated, Anodised, and Wood-Grain finishes with both
 * surface-area (sq.ft) and section-weight (kg) rate multipliers, plus
 * standard Indian aluminium hardware presets. All currency math is integer paise-safe.
 */
import type { IndustryType } from '../../types';

export type AluminiumFinishId = 'powder_coated' | 'anodised' | 'wood_grain';

export interface AluminiumFinishSpec {
  id: AluminiumFinishId;
  name: string;
  micronSpec: string;
  areaRateMultiplier: number;
  weightRatePerKg: number;
  finishSurchargePerSqFt: number;
}

export interface AluminiumSeriesPreset {
  id: string;
  name: string;
  seriesDepthMm: string;
  defaultHsn: string;
  defaultGstRate: number;
  defaultUqc: string;
  baseRatePerSqFt: number;
  sectionWeightKgPerSqFt: number;
  category: 'windows' | 'doors' | 'custom';
}

export interface AluminiumHardwarePreset {
  id: string;
  name: string;
  applicableTo: string;
  unit: string;
  baseRate: number;
  defaultHsn: string;
}

export interface AluminiumEstimateResult {
  areaSqFt: number;
  estimatedWeightKg: number;
  baseAmount: number;
  finishSurchargeAmount: number;
  hardwareAmount: number;
  subtotal: number;
  gstAmount: number;
  grandTotal: number;
}

export const ALUMINIUM_INDUSTRY_ID: IndustryType = 'aluminium';

export const ALUMINIUM_FINISHES: AluminiumFinishSpec[] = [
  {
    id: 'powder_coated',
    name: 'Powder Coated (60 Micron)',
    micronSpec: 'RAL Polyester 60–80 µm',
    areaRateMultiplier: 1.0,
    weightRatePerKg: 385,
    finishSurchargePerSqFt: 0,
  },
  {
    id: 'anodised',
    name: 'Anodised (Champagne / Black / Silver)',
    micronSpec: '15–20 µm Sulphuric Anodised',
    areaRateMultiplier: 1.12,
    weightRatePerKg: 430,
    finishSurchargePerSqFt: 45,
  },
  {
    id: 'wood_grain',
    name: 'Sublimation Wood-Grain Finish',
    micronSpec: 'Heat-Transfer Teak / Walnut Foil',
    areaRateMultiplier: 1.24,
    weightRatePerKg: 485,
    finishSurchargePerSqFt: 85,
  },
];

export const ALUMINIUM_SERIES_PRESETS: AluminiumSeriesPreset[] = [
  {
    id: 'alu-jindal-20x50-sliding',
    name: 'Jindal 20×50mm 2-Track Sliding Window',
    seriesDepthMm: '50mm',
    defaultHsn: '76101000',
    defaultGstRate: 18,
    defaultUqc: 'SQF',
    baseRatePerSqFt: 360,
    sectionWeightKgPerSqFt: 0.62,
    category: 'windows',
  },
  {
    id: 'alu-domal-27x65-sliding',
    name: 'Domal 27×65mm 2-Track Sliding Window',
    seriesDepthMm: '65mm',
    defaultHsn: '76101000',
    defaultGstRate: 18,
    defaultUqc: 'SQF',
    baseRatePerSqFt: 480,
    sectionWeightKgPerSqFt: 0.92,
    category: 'windows',
  },
  {
    id: 'alu-domal-3track-mesh',
    name: 'Domal 3-Track Sliding Window with SS Mesh',
    seriesDepthMm: '92mm',
    defaultHsn: '76101000',
    defaultGstRate: 18,
    defaultUqc: 'SQF',
    baseRatePerSqFt: 590,
    sectionWeightKgPerSqFt: 1.18,
    category: 'windows',
  },
  {
    id: 'alu-euro-casement-60',
    name: 'Euro Groove Casement Window (60mm)',
    seriesDepthMm: '60mm',
    defaultHsn: '76101000',
    defaultGstRate: 18,
    defaultUqc: 'SQF',
    baseRatePerSqFt: 620,
    sectionWeightKgPerSqFt: 1.05,
    category: 'windows',
  },
  {
    id: 'alu-thermal-break-65',
    name: 'Thermal Break Architectural System (65mm)',
    seriesDepthMm: '65mm',
    defaultHsn: '76101000',
    defaultGstRate: 18,
    defaultUqc: 'SQF',
    baseRatePerSqFt: 980,
    sectionWeightKgPerSqFt: 1.48,
    category: 'windows',
  },
  {
    id: 'alu-slimline-lift-slide',
    name: 'Slimline Interlock Lift & Slide Door (140mm)',
    seriesDepthMm: '140mm',
    defaultHsn: '76101000',
    defaultGstRate: 18,
    defaultUqc: 'SQF',
    baseRatePerSqFt: 1280,
    sectionWeightKgPerSqFt: 1.95,
    category: 'doors',
  },
  {
    id: 'alu-bifold-70',
    name: 'Aluminium Slide & Fold / Bi-Fold Door (70mm)',
    seriesDepthMm: '70mm',
    defaultHsn: '76101000',
    defaultGstRate: 18,
    defaultUqc: 'SQF',
    baseRatePerSqFt: 1120,
    sectionWeightKgPerSqFt: 1.65,
    category: 'doors',
  },
  {
    id: 'alu-office-partition',
    name: 'Aluminium Glazed Office Partition (45mm)',
    seriesDepthMm: '45mm',
    defaultHsn: '76109090',
    defaultGstRate: 18,
    defaultUqc: 'SQF',
    baseRatePerSqFt: 320,
    sectionWeightKgPerSqFt: 0.58,
    category: 'custom',
  },
];

export const ALUMINIUM_HARDWARE_PRESETS: AluminiumHardwarePreset[] = [
  {
    id: 'alu-hw-tandem-roller',
    name: 'Heavy-Duty Brass/SS Tandem Roller (120kg)',
    applicableTo: 'Domal / Lift & Slide',
    unit: 'PAIR',
    baseRate: 480,
    defaultHsn: '83024190',
  },
  {
    id: 'alu-hw-multipoint-espag',
    name: 'Euro-Groove Multipoint Espagnolette Lock',
    applicableTo: 'Casement / Tilt & Turn',
    unit: 'SET',
    baseRate: 850,
    defaultHsn: '83014090',
  },
  {
    id: 'alu-hw-friction-stay',
    name: 'Concealed SS304 Friction Stay (16")',
    applicableTo: 'Side Hung / Top Hung',
    unit: 'PAIR',
    baseRate: 520,
    defaultHsn: '83021090',
  },
  {
    id: 'alu-hw-touch-lock',
    name: 'Star / Concealed Touch Lock',
    applicableTo: '2T / 3T Sliding Windows',
    unit: 'NOS',
    baseRate: 210,
    defaultHsn: '83014090',
  },
  {
    id: 'alu-hw-epdm-gasket',
    name: 'UV-Stabilized EPDM Glazing Gasket',
    applicableTo: 'All Aluminium Series',
    unit: 'MTR',
    baseRate: 38,
    defaultHsn: '40169390',
  },
  {
    id: 'alu-hw-patch-fitting',
    name: 'Hydraulic Patch Fitting & Floor Spring',
    applicableTo: 'Frameless / Glass Doors',
    unit: 'SET',
    baseRate: 3450,
    defaultHsn: '83024190',
  },
];

const toPaise = (rupees: number): number => Math.round((Number(rupees) || 0) * 100);
const fromPaise = (paise: number): number => Math.round(paise) / 100;

/**
 * Calculates an integer-paise-safe aluminium fabrication estimate using either
 * surface-area (sq.ft) or extrusion weight (kg) pricing.
 */
export function calculateAluminiumEstimate(params: {
  areaSqFt: number;
  seriesId: string;
  finishId: AluminiumFinishId;
  pricingBasis?: 'area' | 'weight';
  hardwareCostPerUnit?: number;
  quantity?: number;
  gstRate?: number;
}): AluminiumEstimateResult {
  const safeArea = Math.max(0, Number(params.areaSqFt) || 0);
  const safeQty = Math.max(1, Math.round(Number(params.quantity) || 1));
  const series =
    ALUMINIUM_SERIES_PRESETS.find((s) => s.id === params.seriesId) || ALUMINIUM_SERIES_PRESETS[0];
  const finish =
    ALUMINIUM_FINISHES.find((f) => f.id === params.finishId) || ALUMINIUM_FINISHES[0];
  const pricingBasis = params.pricingBasis || 'area';
  const gstRate = params.gstRate ?? series.defaultGstRate;

  const estimatedWeightKg = Math.round(safeArea * series.sectionWeightKgPerSqFt * safeQty * 100) / 100;

  let basePaise: number;
  let finishPaise: number;

  if (pricingBasis === 'weight') {
    basePaise = Math.round(estimatedWeightKg * toPaise(finish.weightRatePerKg));
    finishPaise = 0;
  } else {
    const unitAreaRatePaise = Math.round(toPaise(series.baseRatePerSqFt) * finish.areaRateMultiplier);
    basePaise = Math.round(safeArea * safeQty * unitAreaRatePaise);
    finishPaise = Math.round(safeArea * safeQty * toPaise(finish.finishSurchargePerSqFt));
  }

  const hwPaise = Math.round(safeQty * toPaise(params.hardwareCostPerUnit || 0));
  const subtotalPaise = basePaise + finishPaise + hwPaise;
  const gstPaise = Math.round((subtotalPaise * gstRate) / 100);

  return {
    areaSqFt: Math.round(safeArea * safeQty * 100) / 100,
    estimatedWeightKg,
    baseAmount: fromPaise(basePaise),
    finishSurchargeAmount: fromPaise(finishPaise),
    hardwareAmount: fromPaise(hwPaise),
    subtotal: fromPaise(subtotalPaise),
    gstAmount: fromPaise(gstPaise),
    grandTotal: fromPaise(subtotalPaise + gstPaise),
  };
}
