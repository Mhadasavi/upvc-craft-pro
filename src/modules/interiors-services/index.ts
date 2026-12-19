/**
 * Parallel Vertical Domain Module (P2): Interior Contracting, Modular Fit-Out & Site Services.
 */
import type { IndustryType } from '../../types';

export interface ServiceCatalogPreset {
  id: string;
  name: string;
  defaultSac: string;
  defaultGstRate: number;
  defaultUqc: string;
  baseUnitRate: number;
}

export const INTERIORS_INDUSTRY_ID: IndustryType = 'interiors_services';

export const INTERIORS_SERVICE_PRESETS: ServiceCatalogPreset[] = [
  {
    id: 'site-glazing-service',
    name: 'Turnkey Architectural Glazing & Site Fixing',
    defaultSac: '995461',
    defaultGstRate: 18,
    defaultUqc: 'SQF',
    baseUnitRate: 65,
  },
  {
    id: 'annual-maintenance-contract',
    name: 'Annual Hardware & Alignment Maintenance (AMC)',
    defaultSac: '998719',
    defaultGstRate: 18,
    defaultUqc: 'NOS',
    baseUnitRate: 4500,
  },
];
