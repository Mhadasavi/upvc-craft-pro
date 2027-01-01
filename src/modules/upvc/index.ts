/**
 * Vertical Domain Module: uPVC & Aluminium Fenestration Engineering, Parametric Elevations,
 * Hardware Packaging, and 45° Miter / Reinforcement Workshop Cutting Optimization.
 * Other verticals (Wooden Doors, Gates, Interior Design, Services) can implement parallel modules
 * without coupling core billing, tax, or multi-tenant security to fenestration assumptions.
 */
export {
  toInches,
  fromInches,
  formatDimension,
  getItemDimensionDisplays,
  calculateAreaSqFt,
  getHardwareCostPerUnit,
  calculateItemCost,
  generateWorkshopCutList,
} from '../../utils/calculations';

export { generateElevationSvgString, ElevationDiagram } from '../../utils/elevationSvg';

export {
  PRODUCT_TYPOLOGIES,
  INITIAL_RATE_SHEET,
  DEFAULT_PROFILE_BRANDS,
  PROFILE_SERIES_CATALOG,
  GLASS_MATRIX_CATALOG,
  ANCILLARY_ITEMS_CATALOG,
} from '../../data/initialData';
