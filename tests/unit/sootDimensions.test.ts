import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOOT_PER_INCH,
  MM_PER_SOOT,
  toInches,
  fromInches,
  inchesAndSootToInches,
  inchesToMm,
  sootToMm,
  inchesToInchesAndSoot,
  formatInchesAndSoot,
  formatDimension,
  getItemDimensionDisplays,
  calculateAreaSqFt,
  generateWorkshopCutList,
} from '../../src/utils/calculations';
import { QuotationItem } from '../../src/types';

test('Soot conversion constants and exact soot-to-mm arithmetic (1 inch = 8 soot = 25.4 mm)', () => {
  assert.equal(SOOT_PER_INCH, 8);
  assert.equal(MM_PER_SOOT, 3.175);

  assert.equal(sootToMm(1), 3.175);
  assert.equal(sootToMm(4), 12.7);
  assert.equal(sootToMm(8), 25.4);

  assert.equal(toInches(1, 'soot'), 0.125);
  assert.equal(toInches(8, 'soot'), 1);
  assert.equal(toInches(388, 'soot'), 48.5);
  assert.equal(fromInches(48.5, 'soot'), 388);
});

test('Inches + Soot ("in-soot") converts cleanly to decimal inches, mm, and sq.ft billing', () => {
  // 48 inches + 4 soot = 48.5 inches = 1231.9 mm
  const widthIn = toInches(48, 'in-soot', 4);
  assert.equal(widthIn, 48.5);
  assert.equal(inchesAndSootToInches(48, 4), 48.5);
  assert.equal(inchesToMm(widthIn), 1231.9);

  // Height 60 inches + 0 soot = 60 inches = 1524 mm
  const heightIn = toInches(60, 'in-soot', 0);
  assert.equal(heightIn, 60);
  assert.equal(inchesToMm(heightIn), 1524);

  // Sub-inch entry (0 inches + 4 soot = 0.5 inches = 12.7 mm)
  assert.equal(toInches(0, 'in-soot', 4), 0.5);
  assert.equal(inchesToMm(toInches(0, 'in-soot', 4)), 12.7);

  // Round-trip split and formatting
  assert.deepEqual(inchesToInchesAndSoot(48.5), { inches: 48, soot: 4 });
  assert.equal(formatInchesAndSoot(48.5), '48" 4 Soot');
  assert.equal(fromInches(48.5, 'in-soot'), 48);
  assert.equal(fromInches(48.5, 'mm'), 1231.9);

  // Area billing in sq.ft: (48.5 * 60) / 144 = 20.20833... -> 20.21 sq.ft
  assert.equal(calculateAreaSqFt(widthIn, heightIn), 20.21);

  // Centimeters still supported accurately
  assert.equal(Math.round(toInches(100, 'cm') * 100) / 100, 39.37);
});

test('Workshop cut-list and dimension display helpers preserve soot-to-mm precision', () => {
  const item: QuotationItem = {
    id: 'soot-item-1',
    itemNumber: 1,
    name: '2-Track Sliding Window',
    locationTag: 'Living Room',
    typologyId: '2track-sliding-win',
    category: 'windows',
    unit: 'in-soot',
    rawWidth: 48,
    rawHeight: 60,
    rawWidthSoot: 4,
    rawHeightSoot: 0,
    widthInInches: 48.5,
    heightInInches: 60,
    quantity: 1,
    areaPerUnitSqFt: 20.21,
    totalAreaSqFt: 20.21,
    glassPackage: '5mm Clear Float (Toughened)',
    profileBrand: 'Kommerling White',
    colorFoil: 'white',
    accessories: {
      heavyDutyRollers: true,
      crescentLock: true,
      mosquitoMesh: false,
      siteFitting: true,
      steelReinforcement: true,
      georgianBars: false,
      exhaustFanCutout: false,
    },
    ratePerSqFt: 420,
    hardwareCostPerUnit: 600,
    fittingCostPerSqFt: 40,
    meshCostPerSqFt: 0,
    subtotal: 9896.6,
    gstAmount: 1781.39,
    itemTotal: 9896.6,
    trackCount: 2,
    panelCount: 2,
    openingDirection: 'slide-left',
    profileSeries: '60mm',
    reinforcementThickness: '1.2mm GI',
  };

  const formatted = formatDimension(item.widthInInches, item.heightInInches, item.unit);
  assert.equal(formatted.imperial, '48" 4 Soot W × 60" H');
  assert.equal(formatted.metric, '1231.9 × 1524 mm');

  const displays = getItemDimensionDisplays(item, 'in-mm');
  assert.equal(displays.primary, '48" 4 Soot × 60"');
  assert.equal(displays.secondary, '1231.9 × 1524 mm');

  const cuts = generateWorkshopCutList(item);
  // Outer frame width cut = 1231.9 mm + 6 mm weld allowance = 1237.9 mm
  assert.equal(cuts[0].cutLengthMm, 1237.9);
  // Outer frame height cut = 1524 mm + 6 mm weld allowance = 1530 mm
  assert.equal(cuts[1].cutLengthMm, 1530);
});
