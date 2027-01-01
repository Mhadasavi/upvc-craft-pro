import type {
  BusinessProfile,
  ChallanReason,
  DeliveryChallan,
  FabricationJobCard,
  OffcutInventoryItem,
  QuotationItem,
  ServiceTicket,
  SiteMeasurementRecord,
} from '../types';
import {
  formatINR,
  generateWorkshopCutList,
  getFinancialYearString,
  roundCurrency,
  dateStringToIso,
} from './calculations';

export interface BarCutPiece {
  label: string;
  lengthMm: number;
}

export interface BarStickPlan {
  stickIndex: number;
  barLengthMm: number;
  sourceType?: 'stock_bar' | 'offcut';
  offcutId?: string;
  cuts: BarCutPiece[];
  usedMm: number;
  kerfLossMm: number;
  leftoverMm: number;
  isReusableOffcut: boolean;
}

export interface SuggestedOffcut {
  profileBrand: string;
  profileSeries: string;
  finish: string;
  lengthMm: number;
  quantity: number;
}

export interface BarOptimizationResult {
  profileGroup: string;
  profileBrand?: string;
  profileSeries?: string;
  finish?: string;
  barLengthMm: number;
  totalPieces: number;
  totalCutsMm: number;
  totalBarsRequired: number;
  freshBarsRequired: number;
  offcutsUsedCount: number;
  freshStockSavedMm: number;
  totalStockMm: number;
  totalWasteMm: number;
  reusableOffcutMm: number;
  scrapPercent: number;
  sticks: BarStickPlan[];
  suggestedNewOffcuts: SuggestedOffcut[];
}

export interface GlassPaneInput {
  id: string;
  itemTag: string;
  label: string;
  glassPackage: string;
  widthMm: number;
  heightMm: number;
}

export interface PlacedGlassPane {
  id: string;
  itemTag: string;
  label: string;
  x: number;
  y: number;
  widthMm: number;
  heightMm: number;
  rotated: boolean;
}

export interface GlassSheetPlan {
  sheetIndex: number;
  stockWidthMm: number;
  stockHeightMm: number;
  edgeTrimMm: number;
  panes: PlacedGlassPane[];
  usedAreaMm2: number;
  usableAreaMm2: number;
  wastagePercent: number;
}

export interface GlassOptimizationResult {
  glassPackage: string;
  stockWidthMm: number;
  stockHeightMm: number;
  edgeTrimMm: number;
  kerfMm: number;
  totalPanes: number;
  oversizedPanes: GlassPaneInput[];
  sheets: GlassSheetPlan[];
  totalSheetsRequired: number;
  usedAreaSqM: number;
  totalSheetAreaSqM: number;
  wastagePercent: number;
}

export interface GlassOptimizerOptions {
  stockWidthMm?: number;
  stockHeightMm?: number;
  edgeTrimMm?: number;
  kerfMm?: number;
  allowRotation?: boolean;
}

export interface MeasurementVarianceResult {
  hasSiteMeasurement: boolean;
  deltaWidthMm: number;
  deltaHeightMm: number;
  maxAbsVarianceMm: number;
  severity: 'ok' | 'amber' | 'red';
}

export interface ProfileCuttingLabel {
  jobNumber: string;
  customerName: string;
  windowTag: string;
  profileSection: string;
  cutPiece: string;
  cutLengthMm: number;
  miterAngles: string;
  finish: string;
  reinforcementLengthMm?: number;
}

/**
 * 1D First-Fit Decreasing (FFD) Bar Nesting Optimizer for 6m / 5.8m uPVC/Aluminium profile sticks.
 * Checks usable off-cuts from `availableOffcuts` (≥ minReusableOffcutMm) BEFORE allocating fresh
 * stock bars, preserving exact length invariants (`usedMm + kerfLossMm + leftoverMm === barLengthMm`).
 */
export function optimizeBarCutting(
  items: QuotationItem[],
  barLengthMm = 6000,
  sawKerfMm = 6,
  minReusableOffcutMm = 800,
  availableOffcuts: OffcutInventoryItem[] = []
): BarOptimizationResult[] {
  const safeBarLen = Math.max(1000, Math.round(barLengthMm));
  const safeKerf = Math.max(0, Math.round(sawKerfMm));
  const safeMinOffcut = Math.max(200, Math.round(minReusableOffcutMm));

  interface GroupMeta {
    pieces: BarCutPiece[];
    profileBrand: string;
    profileSeries: string;
    finish: string;
  }

  const groups = new Map<string, GroupMeta>();
  (items || []).forEach((item) => {
    const cutList = generateWorkshopCutList(item);
    cutList.forEach((c) => {
      const existing = groups.get(c.profileName) || {
        pieces: [],
        profileBrand: item.profileBrand || 'Standard Profile',
        profileSeries: item.profileSeries || '60mm',
        finish: item.colorFoil || 'white',
      };
      for (let q = 0; q < Math.max(1, c.quantity); q++) {
        existing.pieces.push({
          label: `${c.itemTag} • ${c.cutPiece}`,
          lengthMm: Math.min(safeBarLen, Math.max(50, Math.round(c.cutLengthMm))),
        });
      }
      groups.set(c.profileName, existing);
    });
  });

  // Expand available usable offcuts into individually allocatable pieces (shortest-first when selecting to consume)
  const offcutPool: Array<{
    offcutId: string;
    lengthMm: number;
    profileBrand: string;
    profileSeries: string;
    finish: string;
    consumed: boolean;
  }> = [];

  (availableOffcuts || []).forEach((oc) => {
    const qty = Math.max(0, Math.floor(oc.quantity || 0));
    const len = Math.round(oc.lengthMm || 0);
    if (qty <= 0 || len < safeMinOffcut) return;
    for (let i = 0; i < qty; i++) {
      offcutPool.push({
        offcutId: oc.id,
        lengthMm: len,
        profileBrand: (oc.profileBrand || '').trim().toLowerCase(),
        profileSeries: (oc.profileSeries || '').trim().toLowerCase(),
        finish: (oc.finish || '').trim().toLowerCase(),
        consumed: false,
      });
    }
  });

  const results: BarOptimizationResult[] = [];
  for (const [profileGroup, meta] of groups.entries()) {
    const { pieces, profileBrand, profileSeries, finish } = meta;
    const sorted = [...pieces].sort((a, b) => b.lengthMm - a.lengthMm);
    const sticks: BarStickPlan[] = [];
    const grpBrand = profileBrand.trim().toLowerCase();
    const grpFinish = finish.trim().toLowerCase();

    const findMatchingOffcut = (pieceLen: number) => {
      // Pick the smallest usable offcut that fits this cut and matches brand/finish (when specified)
      let bestIdx = -1;
      let bestLen = Infinity;
      for (let i = 0; i < offcutPool.length; i++) {
        const oc = offcutPool[i];
        if (oc.consumed || oc.lengthMm < pieceLen) continue;
        const brandOk =
          !oc.profileBrand ||
          grpBrand.includes(oc.profileBrand) ||
          oc.profileBrand.includes(grpBrand) ||
          profileGroup.toLowerCase().includes(oc.profileBrand);
        const finishOk = !oc.finish || oc.finish === grpFinish;
        if (brandOk && finishOk && oc.lengthMm < bestLen) {
          bestIdx = i;
          bestLen = oc.lengthMm;
        }
      }
      return bestIdx;
    };

    for (const piece of sorted) {
      let placed = false;
      // 1. Try existing allocated sticks (prefer offcut sticks first)
      const orderedIndices = sticks
        .map((_, idx) => idx)
        .sort((a, b) => {
          const aOff = sticks[a].sourceType === 'offcut' ? 0 : 1;
          const bOff = sticks[b].sourceType === 'offcut' ? 0 : 1;
          return aOff - bOff || a - b;
        });

      for (const idx of orderedIndices) {
        const stick = sticks[idx];
        const extraKerf = stick.cuts.length > 0 ? safeKerf : 0;
        if (stick.leftoverMm >= piece.lengthMm + extraKerf) {
          stick.cuts.push(piece);
          stick.usedMm += piece.lengthMm;
          stick.kerfLossMm += extraKerf;
          stick.leftoverMm -= piece.lengthMm + extraKerf;
          stick.isReusableOffcut = stick.leftoverMm >= safeMinOffcut;
          placed = true;
          break;
        }
      }

      if (!placed) {
        // 2. Check usable off-cut inventory BEFORE allocating a fresh 6000mm stock bar
        const ocIdx = findMatchingOffcut(piece.lengthMm);
        if (ocIdx >= 0) {
          const oc = offcutPool[ocIdx];
          oc.consumed = true;
          const leftover = Math.max(0, oc.lengthMm - piece.lengthMm);
          sticks.push({
            stickIndex: sticks.length + 1,
            barLengthMm: oc.lengthMm,
            sourceType: 'offcut',
            offcutId: oc.offcutId,
            cuts: [piece],
            usedMm: piece.lengthMm,
            kerfLossMm: 0,
            leftoverMm: leftover,
            isReusableOffcut: leftover >= safeMinOffcut,
          });
          placed = true;
        }
      }

      if (!placed) {
        // 3. Allocate fresh stock bar
        const leftover = Math.max(0, safeBarLen - piece.lengthMm);
        sticks.push({
          stickIndex: sticks.length + 1,
          barLengthMm: safeBarLen,
          sourceType: 'stock_bar',
          cuts: [piece],
          usedMm: piece.lengthMm,
          kerfLossMm: 0,
          leftoverMm: leftover,
          isReusableOffcut: leftover >= safeMinOffcut,
        });
      }
    }

    const totalCutsMm = sticks.reduce((s, st) => s + st.usedMm, 0);
    const totalStockMm = sticks.reduce((s, st) => s + st.barLengthMm, 0);
    const totalLeftover = sticks.reduce((s, st) => s + st.leftoverMm, 0);
    const reusableOffcutMm = sticks.reduce(
      (s, st) => s + (st.isReusableOffcut ? st.leftoverMm : 0),
      0
    );
    const offcutsUsedCount = sticks.filter((st) => st.sourceType === 'offcut').length;
    const freshBarsRequired = sticks.filter((st) => st.sourceType !== 'offcut').length;
    const freshStockSavedMm = sticks
      .filter((st) => st.sourceType === 'offcut')
      .reduce((s, st) => s + st.barLengthMm, 0);
    const totalWasteMm = Math.max(0, totalStockMm - totalCutsMm - reusableOffcutMm);
    const scrapPercent =
      totalStockMm > 0
        ? roundCurrency(
            ((totalLeftover + sticks.reduce((s, st) => s + st.kerfLossMm, 0)) / totalStockMm) * 100
          )
        : 0;

    // Aggregate fresh-bar reusable leftovers so users can save them in 1 click
    const leftoverBuckets = new Map<number, number>();
    for (const st of sticks) {
      if (st.isReusableOffcut && st.leftoverMm >= safeMinOffcut) {
        const roundedLen = Math.floor(st.leftoverMm);
        leftoverBuckets.set(roundedLen, (leftoverBuckets.get(roundedLen) || 0) + 1);
      }
    }
    const suggestedNewOffcuts: SuggestedOffcut[] = Array.from(leftoverBuckets.entries())
      .map(([lengthMm, quantity]) => ({
        profileBrand,
        profileSeries,
        finish,
        lengthMm,
        quantity,
      }))
      .sort((a, b) => b.lengthMm - a.lengthMm);

    results.push({
      profileGroup,
      profileBrand,
      profileSeries,
      finish,
      barLengthMm: safeBarLen,
      totalPieces: pieces.length,
      totalCutsMm,
      totalBarsRequired: sticks.length,
      freshBarsRequired,
      offcutsUsedCount,
      freshStockSavedMm,
      totalStockMm,
      totalWasteMm,
      reusableOffcutMm,
      scrapPercent,
      sticks,
      suggestedNewOffcuts,
    });
  }

  return results;
}

/**
 * 2D Shelf-Next-Fit / Guillotine Glass Nesting Optimizer.
 * Defaults to standard Indian architectural glass sheet stock sizes: 2440×1830mm (8×6 ft) or 2140×1525mm (7×5 ft).
 */
export function optimizeGlassSheets(
  items: QuotationItem[],
  options: GlassOptimizerOptions = {}
): GlassOptimizationResult[] {
  const stockWidthMm = Math.max(500, Math.round(options.stockWidthMm || 2440));
  const stockHeightMm = Math.max(500, Math.round(options.stockHeightMm || 1830));
  const edgeTrimMm = Math.max(0, Math.round(options.edgeTrimMm ?? 15));
  const kerfMm = Math.max(0, Math.round(options.kerfMm ?? 4));
  const allowRotation = options.allowRotation !== false;

  const usableW = Math.max(100, stockWidthMm - edgeTrimMm * 2);
  const usableH = Math.max(100, stockHeightMm - edgeTrimMm * 2);

  const panesByGlass = new Map<string, GlassPaneInput[]>();
  (items || []).forEach((item) => {
    const wMm = Math.round((item.widthInInches || 0) * 25.4 * 10) / 10;
    const hMm = Math.round((item.heightInInches || 0) * 25.4 * 10) / 10;
    if (wMm <= 0 || hMm <= 0) return;

    const sashes = Math.max(1, item.panelCount || 2);
    const sashWidthMm = Math.round(wMm / sashes + 20);
    const sashHeightMm = hMm - 65;
    const glassW = Math.max(100, Math.round(sashWidthMm - 100));
    const glassH = Math.max(100, Math.round(sashHeightMm - 100));
    const pkg = item.glassPackage || '5mm Clear Float (Toughened)';
    const tag = item.locationTag || item.name;

    const glazedSashCount = item.sashTypes && item.sashTypes.length > 0
      ? item.sashTypes.filter((st) => st !== 'mesh').length
      : sashes;

    const count = Math.max(0, glazedSashCount * Math.max(1, item.quantity || 1));
    const list = panesByGlass.get(pkg) || [];
    for (let i = 0; i < count; i++) {
      list.push({
        id: `${item.id}-g-${i + 1}`,
        itemTag: tag,
        label: `${tag} (${glassW}×${glassH})`,
        glassPackage: pkg,
        widthMm: glassW,
        heightMm: glassH,
      });
    }
    if (list.length > 0) panesByGlass.set(pkg, list);
  });

  const results: GlassOptimizationResult[] = [];
  for (const [glassPackage, panes] of panesByGlass.entries()) {
    // Sort tallest (or largest area) first for Shelf-Next-Fit efficiency
    const sorted = [...panes].sort((a, b) => {
      const aMax = Math.max(a.heightMm, a.widthMm);
      const bMax = Math.max(b.heightMm, b.widthMm);
      return bMax - aMax || b.widthMm * b.heightMm - a.widthMm * a.heightMm;
    });

    interface Shelf {
      y: number;
      height: number;
      cursorX: number;
    }
    interface WorkingSheet {
      shelves: Shelf[];
      panes: PlacedGlassPane[];
    }

    const sheets: WorkingSheet[] = [];
    const oversizedPanes: GlassPaneInput[] = [];

    const canFitRaw = (pw: number, ph: number) => pw <= usableW && ph <= usableH;

    for (const pane of sorted) {
      const fitsNormal = canFitRaw(pane.widthMm, pane.heightMm);
      const fitsRotated = allowRotation && canFitRaw(pane.heightMm, pane.widthMm);
      if (!fitsNormal && !fitsRotated) {
        oversizedPanes.push(pane);
        continue;
      }

      let placed = false;

      // Try placing into an existing sheet/shelf
      for (const sheet of sheets) {
        for (const shelf of sheet.shelves) {
          const candidates: Array<{ w: number; h: number; rotated: boolean }> = [];
          if (fitsNormal) candidates.push({ w: pane.widthMm, h: pane.heightMm, rotated: false });
          if (fitsRotated && pane.widthMm !== pane.heightMm) {
            candidates.push({ w: pane.heightMm, h: pane.widthMm, rotated: true });
          }

          for (const c of candidates) {
            const needX = shelf.cursorX > 0 ? kerfMm : 0;
            if (c.h <= shelf.height && shelf.cursorX + needX + c.w <= usableW) {
              sheet.panes.push({
                id: pane.id,
                itemTag: pane.itemTag,
                label: pane.label,
                x: edgeTrimMm + shelf.cursorX + needX,
                y: edgeTrimMm + shelf.y,
                widthMm: c.w,
                heightMm: c.h,
                rotated: c.rotated,
              });
              shelf.cursorX += needX + c.w;
              placed = true;
              break;
            }
          }
          if (placed) break;
        }
        if (placed) break;

        // Try opening a new shelf on this sheet
        const lastShelf = sheet.shelves[sheet.shelves.length - 1];
        const nextY = lastShelf ? lastShelf.y + lastShelf.height + kerfMm : 0;
        const remainingH = usableH - nextY;

        // Prefer orientation that minimizes shelf height
        const candidates: Array<{ w: number; h: number; rotated: boolean }> = [];
        if (fitsNormal) candidates.push({ w: pane.widthMm, h: pane.heightMm, rotated: false });
        if (fitsRotated && pane.widthMm !== pane.heightMm) {
          candidates.push({ w: pane.heightMm, h: pane.widthMm, rotated: true });
        }
        candidates.sort((a, b) => a.h - b.h);

        for (const c of candidates) {
          if (c.h <= remainingH && c.w <= usableW) {
            sheet.shelves.push({ y: nextY, height: c.h, cursorX: c.w });
            sheet.panes.push({
              id: pane.id,
              itemTag: pane.itemTag,
              label: pane.label,
              x: edgeTrimMm,
              y: edgeTrimMm + nextY,
              widthMm: c.w,
              heightMm: c.h,
              rotated: c.rotated,
            });
            placed = true;
            break;
          }
        }
        if (placed) break;
      }

      if (!placed) {
        // Start a brand new stock sheet
        const candidates: Array<{ w: number; h: number; rotated: boolean }> = [];
        if (fitsNormal) candidates.push({ w: pane.widthMm, h: pane.heightMm, rotated: false });
        if (fitsRotated && pane.widthMm !== pane.heightMm) {
          candidates.push({ w: pane.heightMm, h: pane.widthMm, rotated: true });
        }
        candidates.sort((a, b) => a.h - b.h);
        const pick = candidates[0];
        sheets.push({
          shelves: [{ y: 0, height: pick.h, cursorX: pick.w }],
          panes: [
            {
              id: pane.id,
              itemTag: pane.itemTag,
              label: pane.label,
              x: edgeTrimMm,
              y: edgeTrimMm,
              widthMm: pick.w,
              heightMm: pick.h,
              rotated: pick.rotated,
            },
          ],
        });
      }
    }

    const totalSheetAreaMm2 = stockWidthMm * stockHeightMm;
    const usableAreaMm2 = usableW * usableH;

    const finalSheets: GlassSheetPlan[] = sheets.map((sh, idx) => {
      const usedAreaMm2 = sh.panes.reduce((s, p) => s + p.widthMm * p.heightMm, 0);
      const wastagePercent =
        totalSheetAreaMm2 > 0
          ? roundCurrency(Math.max(0, ((totalSheetAreaMm2 - usedAreaMm2) / totalSheetAreaMm2) * 100))
          : 0;
      return {
        sheetIndex: idx + 1,
        stockWidthMm,
        stockHeightMm,
        edgeTrimMm,
        panes: sh.panes,
        usedAreaMm2,
        usableAreaMm2,
        wastagePercent,
      };
    });

    const totalUsedMm2 = finalSheets.reduce((s, sh) => s + sh.usedAreaMm2, 0);
    const allSheetAreaMm2 = finalSheets.length * totalSheetAreaMm2;
    const totalWastage =
      allSheetAreaMm2 > 0
        ? roundCurrency(Math.max(0, ((allSheetAreaMm2 - totalUsedMm2) / allSheetAreaMm2) * 100))
        : 0;

    results.push({
      glassPackage,
      stockWidthMm,
      stockHeightMm,
      edgeTrimMm,
      kerfMm,
      totalPanes: panes.length,
      oversizedPanes,
      sheets: finalSheets,
      totalSheetsRequired: finalSheets.length,
      usedAreaSqM: roundCurrency(totalUsedMm2 / 1_000_000),
      totalSheetAreaSqM: roundCurrency(allSheetAreaMm2 / 1_000_000),
      wastagePercent: totalWastage,
    });
  }

  return results;
}

/**
 * Computes Site-vs-Quote measurement variance. Flags > 5mm as amber and > 15mm as red.
 */
export function computeMeasurementVariance(
  record: Pick<SiteMeasurementRecord, 'widthMm' | 'heightMm' | 'quotedWidthMm' | 'quotedHeightMm' | 'siteWidthMm' | 'siteHeightMm'>,
  thresholdMm = 5
): MeasurementVarianceResult {
  const qW = record.quotedWidthMm ?? record.widthMm;
  const qH = record.quotedHeightMm ?? record.heightMm;
  if (record.siteWidthMm === undefined && record.siteHeightMm === undefined) {
    return {
      hasSiteMeasurement: false,
      deltaWidthMm: 0,
      deltaHeightMm: 0,
      maxAbsVarianceMm: 0,
      severity: 'ok',
    };
  }
  const sW = record.siteWidthMm ?? qW;
  const sH = record.siteHeightMm ?? qH;
  const deltaWidthMm = Math.round((sW - qW) * 10) / 10;
  const deltaHeightMm = Math.round((sH - qH) * 10) / 10;
  const maxAbsVarianceMm = Math.max(Math.abs(deltaWidthMm), Math.abs(deltaHeightMm));
  const severity: 'ok' | 'amber' | 'red' =
    maxAbsVarianceMm > thresholdMm * 3
      ? 'red'
      : maxAbsVarianceMm > thresholdMm
      ? 'amber'
      : 'ok';
  return {
    hasSiteMeasurement: true,
    deltaWidthMm,
    deltaHeightMm,
    maxAbsVarianceMm,
    severity,
  };
}

/**
 * Builds individual printable sticker labels for every cut piece of a Fabrication Job Card.
 */
export function buildJobCuttingLabels(job: Pick<FabricationJobCard, 'jobNumber' | 'customerName' | 'items'>): ProfileCuttingLabel[] {
  const labels: ProfileCuttingLabel[] = [];
  (job.items || []).forEach((item, idx) => {
    const windowTag = item.locationTag?.trim() || `W-${String(idx + 1).padStart(2, '0')}`;
    const finish = item.colorFoil
      ? item.colorFoil.charAt(0).toUpperCase() + item.colorFoil.slice(1)
      : 'White';
    const cutList = generateWorkshopCutList(item);
    cutList.forEach((c) => {
      const qty = Math.max(1, Math.round(c.quantity || 1));
      const miter = c.cutAngle?.includes('90') ? '90°/90°' : '45°/45°';
      for (let q = 0; q < qty; q++) {
        labels.push({
          jobNumber: job.jobNumber,
          customerName: job.customerName,
          windowTag,
          profileSection: c.profileName,
          cutPiece: c.cutPiece,
          cutLengthMm: Math.round(c.cutLengthMm),
          miterAngles: miter,
          finish,
          reinforcementLengthMm: c.reinforcementLengthMm > 0 ? Math.round(c.reinforcementLengthMm) : undefined,
        });
      }
    });
  });
  return labels;
}

export function getNextChallanNumber(existing: DeliveryChallan[], prefix = 'DC'): string {
  const { shortFY } = getFinancialYearString(new Date());
  const cleanPrefix = (prefix || 'DC').trim().toUpperCase();
  const re = new RegExp(`^${cleanPrefix}-(?:\\d{2}-\\d{2}-)?(\\d+)$`, 'i');
  let maxSeq = 0;
  existing.forEach((c) => {
    const m = (c.challanNumber || '').match(re);
    if (m && m[1]) maxSeq = Math.max(maxSeq, parseInt(m[1], 10) || 0);
  });
  return `${cleanPrefix}-${shortFY}-${String(maxSeq + 1).padStart(3, '0')}`;
}

export function getNextJobNumber(existing: FabricationJobCard[], prefix = 'JOB'): string {
  const { shortFY } = getFinancialYearString(new Date());
  const cleanPrefix = (prefix || 'JOB').trim().toUpperCase();
  const re = new RegExp(`^${cleanPrefix}-(?:\\d{2}-\\d{2}-)?(\\d+)$`, 'i');
  let maxSeq = 0;
  existing.forEach((j) => {
    const m = (j.jobNumber || '').match(re);
    if (m && m[1]) maxSeq = Math.max(maxSeq, parseInt(m[1], 10) || 0);
  });
  return `${cleanPrefix}-${shortFY}-${String(maxSeq + 1).padStart(3, '0')}`;
}

export function getNextServiceTicketNumber(existing: ServiceTicket[], prefix = 'SRV'): string {
  const { shortFY } = getFinancialYearString(new Date());
  const cleanPrefix = (prefix || 'SRV').trim().toUpperCase();
  const re = new RegExp(`^${cleanPrefix}-(?:\\d{2}-\\d{2}-)?(\\d+)$`, 'i');
  let maxSeq = 0;
  existing.forEach((t) => {
    const m = (t.ticketNumber || '').match(re);
    if (m && m[1]) maxSeq = Math.max(maxSeq, parseInt(m[1], 10) || 0);
  });
  return `${cleanPrefix}-${shortFY}-${String(maxSeq + 1).padStart(3, '0')}`;
}

export function computeWarrantyStatus(handoverDateStr: string, refDate = new Date()): {
  profileWarrantyActive: boolean;
  hardwareWarrantyActive: boolean;
  profileExpiryIso: string;
  hardwareExpiryIso: string;
} {
  const iso = dateStringToIso(handoverDateStr);
  const start = new Date(iso);
  if (isNaN(start.getTime())) {
    return {
      profileWarrantyActive: true,
      hardwareWarrantyActive: true,
      profileExpiryIso: '',
      hardwareExpiryIso: '',
    };
  }
  const profEnd = new Date(start);
  profEnd.setFullYear(profEnd.getFullYear() + 10);
  const hwEnd = new Date(start);
  hwEnd.setFullYear(hwEnd.getFullYear() + 1);
  return {
    profileWarrantyActive: refDate <= profEnd,
    hardwareWarrantyActive: refDate <= hwEnd,
    profileExpiryIso: profEnd.toISOString().split('T')[0],
    hardwareExpiryIso: hwEnd.toISOString().split('T')[0],
  };
}

export function computeJobProfitability(job: Pick<
  FabricationJobCard,
  'quotedRevenue' | 'actualMaterialCost' | 'estimatedMaterialCost' | 'labourCost' | 'wastageCost'
>): {
  directCost: number;
  grossMargin: number;
  marginPercent: number;
} {
  const mat = job.actualMaterialCost > 0 ? job.actualMaterialCost : job.estimatedMaterialCost;
  const directCost = roundCurrency(mat + (job.labourCost || 0) + (job.wastageCost || 0));
  const grossMargin = roundCurrency((job.quotedRevenue || 0) - directCost);
  const marginPercent =
    job.quotedRevenue > 0 ? roundCurrency((grossMargin / job.quotedRevenue) * 100) : 0;
  return { directCost, grossMargin, marginPercent };
}

const CHALLAN_REASON_LABELS: Record<ChallanReason, string> = {
  installation_batch: 'Supply on Approval / Site Installation Batch (Rule 55)',
  job_work: 'Job Work Movement (Sec 143 / Rule 55)',
  warranty_replacement: 'Warranty / Free Replacement Movement',
  own_use: 'Own Transfer / Exhibition Sample',
  return: 'Goods Return',
};

export function generateDeliveryChallanPrintHtml(
  challan: DeliveryChallan,
  profile: BusinessProfile
): string {
  const esc = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const rows = challan.items
    .map(
      (it, idx) => `
      <tr>
        <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;">${idx + 1}</td>
        <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;">
          <strong>${esc(it.name)}</strong>${it.locationTag ? `<br/><span style="color:#64748b;font-size:10px;">Tag: ${esc(it.locationTag)}</span>` : ''}
        </td>
        <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${esc(it.hsnCode || '39252000')}</td>
        <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;">${it.widthInInches}" × ${it.heightInInches}"</td>
        <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${it.quantity} ${esc(it.uqc || 'NOS')}</td>
        <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${formatINR(it.itemTotal)}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Delivery Challan - ${esc(challan.challanNumber)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; font-size: 11px; margin: 0; padding: 14px; }
    .box { border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-bottom: 10px; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #f1f5f9; text-align: left; padding: 7px 8px; font-size: 10px; text-transform: uppercase; border-bottom: 1.5px solid #cbd5e1; }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:12px;">
    <div>
      <div style="font-size:17px;font-weight:800;">DELIVERY CHALLAN (CGST RULE 55)</div>
      <div style="font-size:12px;font-weight:700;margin-top:2px;">${esc(profile.shopName)}</div>
      <div style="color:#475569;">${esc(profile.address)}, ${esc(profile.city)}, ${esc(profile.state)} • GSTIN: <strong style="font-family:monospace;">${esc(profile.gstin)}</strong></div>
    </div>
    <div style="text-align:right;background:#f8fafc;padding:8px 12px;border:1px solid #cbd5e1;border-radius:6px;">
      <div style="font-size:10px;color:#64748b;">Challan No.</div>
      <div style="font-size:15px;font-weight:800;font-family:monospace;color:#1d4ed8;">${esc(challan.challanNumber)}</div>
      <div style="font-size:10.5px;margin-top:2px;">Date: <strong>${esc(challan.challanDate)}</strong></div>
    </div>
  </div>

  <div class="box">
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
      <div>
        <strong>Consignee / Delivery Site:</strong><br/>
        <strong>${esc(challan.customer.companyName || challan.customer.name)}</strong><br/>
        ${esc(challan.customer.shippingAddress || challan.customer.address)}<br/>
        ${esc(challan.customer.shippingCity || challan.customer.city)} ${challan.customer.shippingPinCode ? `- ${esc(challan.customer.shippingPinCode)}` : ''}<br/>
        GSTIN: <span style="font-family:monospace;">${esc(challan.customer.gstin || 'Unregistered / URP')}</span>
      </div>
      <div>
        <strong>Movement Reason:</strong><br/>
        ${esc(CHALLAN_REASON_LABELS[challan.reason])}<br/><br/>
        <strong>Transport / Dispatch:</strong><br/>
        Vehicle: <strong style="font-family:monospace;">${esc(challan.vehicleNumber || '—')}</strong> • Transporter: ${esc(challan.transporterName || 'Own')}<br/>
        E-Way Bill: <strong style="font-family:monospace;">${esc(challan.eWayBillNumber || 'Pending / Exempt')}</strong>
      </div>
    </div>
  </div>

  <div class="box">
    <table>
      <thead>
        <tr>
          <th style="text-align:center;">#</th>
          <th>Goods Description</th>
          <th>HSN</th>
          <th>Size</th>
          <th style="text-align:right;">Qty / Unit</th>
          <th style="text-align:right;">Est. Value</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;">
      <span style="font-size:10px;color:#475569;"><em>Not a Tax Invoice — Tax Invoice to be issued upon installation / supply completion where applicable.</em></span>
      <span style="font-family:monospace;font-weight:800;">Estimated Value: ${formatINR(challan.totalEstimatedValue)}</span>
    </div>
  </div>

  <div style="display:flex;justify-content:space-between;margin-top:28px;font-size:10.5px;">
    <div>Receiver's Signature &amp; Site Stamp</div>
    <div>For <strong>${esc(profile.shopName)}</strong><br/>Authorised Signatory</div>
  </div>
</body>
</html>`;
}
