/**
 * Parallel Vertical Domain Module (P2): Wooden Doors, Veneer Shutters & Chowkhat Frames.
 * Plugs into core billing/GST/tenancy without coupling to uPVC extrusion assumptions.
 */
import type { IndustryType } from '../../types';

export interface WoodenDoorPreset {
  id: string;
  name: string;
  defaultHsn: string;
  defaultGstRate: number;
  defaultUqc: string;
  woodSpecies: 'Teak' | 'Sal' | 'Flush' | 'WPC';
  baseRatePerSqFt: number;
}

export const WOODEN_INDUSTRY_ID: IndustryType = 'wooden_doors';

export const WOODEN_DOOR_PRESETS: WoodenDoorPreset[] = [
  {
    id: 'flush-door-35mm',
    name: '35mm BWP Flush Door (Commercial Veneer)',
    defaultHsn: '44182010',
    defaultGstRate: 18,
    defaultUqc: 'SQF',
    woodSpecies: 'Flush',
    baseRatePerSqFt: 320,
  },
  {
    id: 'teak-main-door',
    name: 'Burma Teak Panelled Main Door + Frame',
    defaultHsn: '44182010',
    defaultGstRate: 18,
    defaultUqc: 'SQF',
    woodSpecies: 'Teak',
    baseRatePerSqFt: 980,
  },
];
