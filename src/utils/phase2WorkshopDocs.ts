/**
 * Phase 2 Utilities:
 * - Package Comparison Quotes (Economy / Standard / Premium)
 * - Consolidated Supplier Purchase Order (net of off-cut inventory, RBAC cost-maskable)
 * - 7-Document Work-Order Production Pack (print-ready A4 HTML)
 * - Low-Stock Reorder Alert helpers
 * - Project Tag styles
 */
import type {
  BusinessProfile,
  FabricationJobCard,
  OffcutInventoryItem,
  ProjectTag,
  QuotationItem,
  QuotationPackageTier,
  RawMaterialStockItem,
} from '../types';
import { formatINR, generateWorkshopCutList } from './calculations';
import { optimizeBarCutting, optimizeGlassSheets } from './workshopUtils';

const toPaise = (r: number) => Math.round((Number(r) || 0) * 100);
const fromPaise = (p: number) => Math.round(p) / 100;

export const PROJECT_TAG_STYLES: Record<ProjectTag, string> = {
  Urgent: 'bg-red-100 text-red-800 border-red-200',
  Villa: 'bg-amber-100 text-amber-800 border-amber-200',
  Builder: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  Commercial: 'bg-blue-100 text-blue-800 border-blue-200',
  Repeat: 'bg-emerald-100 text-emerald-800 border-emerald-200',
};

/**
 * Generates up to 3 comparison quote tiers (Economy / Standard / Premium) from a quotation's
 * base items using integer-paise-safe arithmetic.
 */
export function buildPackageComparisonTiers(
  baseItems: QuotationItem[],
  gstRate = 18
): QuotationPackageTier[] {
  const specs: Array<{
    id: string;
    label: string;
    description: string;
    rateMultiplier: number;
  }> = [
    {
      id: 'tier-economy',
      label: 'Option A: Economy',
      description: '58/60mm Eco Series, 5mm Clear Float, Standard Hardware',
      rateMultiplier: 0.88,
    },
    {
      id: 'tier-standard',
      label: 'Option B: Standard',
      description: '60mm Multi-Chamber, 5mm Toughened, SS304 Rollers & Locks',
      rateMultiplier: 1.0,
    },
    {
      id: 'tier-premium',
      label: 'Option C: Premium',
      description: '70mm Class-A / DGU Acoustic Glazing, Multipoint German Hardware',
      rateMultiplier: 1.28,
    },
  ];

  return specs.map((sp) => {
    let subPaise = 0;
    let gstPaise = 0;
    const items = (baseItems || []).map((it) => {
      const scaledRatePaise = Math.round(toPaise(it.ratePerSqFt) * sp.rateMultiplier);
      const area = Math.max(0, Number(it.totalAreaSqFt) || 0);
      const hwPaise = Math.round(toPaise(it.hardwareCostPerUnit || 0) * Math.max(1, it.quantity || 1));
      const fitPaise = Math.round(toPaise(it.fittingCostPerSqFt || 0) * area);
      const meshPaise = Math.round(toPaise(it.meshCostPerSqFt || 0) * area);
      const lineSubPaise = Math.round(area * scaledRatePaise) + hwPaise + fitPaise + meshPaise;
      const itemGstRate = it.gstRate ?? gstRate;
      const lineGstPaise = Math.round((lineSubPaise * itemGstRate) / 100);
      subPaise += lineSubPaise;
      gstPaise += lineGstPaise;
      return {
        ...it,
        id: `${it.id}-${sp.id}`,
        ratePerSqFt: fromPaise(scaledRatePaise),
        subtotal: fromPaise(lineSubPaise),
        gstAmount: fromPaise(lineGstPaise),
        itemTotal: fromPaise(lineSubPaise),
      };
    });

    const subtotal = fromPaise(subPaise);
    const gstAmount = fromPaise(gstPaise);
    const rawGrand = fromPaise(subPaise + gstPaise);
    const grandTotal = Math.round(rawGrand);

    return {
      id: sp.id,
      label: sp.label,
      description: sp.description,
      rateMultiplier: sp.rateMultiplier,
      items,
      subtotal,
      gstAmount,
      grandTotal,
    };
  });
}

export interface SupplierPoLine {
  category: 'Profile Bars' | 'Glass Sheets' | 'GI Reinforcement' | 'Hardware Sets' | 'Gaskets & Seals' | 'Fasteners';
  itemName: string;
  spec: string;
  unit: string;
  quantityRequired: number;
  offcutSavedQty: number;
  estimatedUnitCost: number;
  estimatedLineTotal: number;
}

export interface SupplierPurchaseOrder {
  poNumber: string;
  generatedAt: string;
  sourceLabel: string;
  lines: SupplierPoLine[];
  estimatedTotalCost: number;
}

/**
 * Generates a consolidated Supplier Purchase Order from quotation/job items,
 * deducting reusable off-cut bars via `optimizeBarCutting`.
 */
export function buildSupplierPurchaseOrder(
  items: QuotationItem[],
  options: {
    sourceLabel?: string;
    offcutItems?: OffcutInventoryItem[];
    barLengthMm?: number;
    stockSheetWidthMm?: number;
    stockSheetHeightMm?: number;
  } = {}
): SupplierPurchaseOrder {
  const barLen = options.barLengthMm || 6000;
  const offcuts = options.offcutItems || [];
  const barResults = optimizeBarCutting(items, barLen, 6, 800, offcuts);
  const glassResults = optimizeGlassSheets(items, {
    stockWidthMm: options.stockSheetWidthMm || 2440,
    stockHeightMm: options.stockSheetHeightMm || 1830,
  });

  const lines: SupplierPoLine[] = [];

  // 1. Profile Bars (net of usable off-cuts)
  for (const grp of barResults) {
    const unitCost = 1450;
    const freshQty = Math.max(0, grp.freshBarsRequired);
    lines.push({
      category: 'Profile Bars',
      itemName: grp.profileGroup,
      spec: `${barLen}mm stick • ${grp.finish || 'white'}`,
      unit: 'BAR_6M',
      quantityRequired: freshQty,
      offcutSavedQty: grp.offcutsUsedCount,
      estimatedUnitCost: unitCost,
      estimatedLineTotal: fromPaise(freshQty * toPaise(unitCost)),
    });
  }

  // 2. Glass Sheets
  for (const g of glassResults) {
    const sheetSqFt = Math.round(((g.stockWidthMm * g.stockHeightMm) / 92903.04) * 10) / 10;
    const estCostPerSheet = Math.round(sheetSqFt * 95);
    lines.push({
      category: 'Glass Sheets',
      itemName: g.glassPackage,
      spec: `${g.stockWidthMm}×${g.stockHeightMm}mm (~${sheetSqFt} sq.ft/sheet, ${g.usedAreaSqM} m² net)`,
      unit: 'SHEET',
      quantityRequired: g.totalSheetsRequired,
      offcutSavedQty: 0,
      estimatedUnitCost: estCostPerSheet,
      estimatedLineTotal: fromPaise(g.totalSheetsRequired * toPaise(estCostPerSheet)),
    });
  }

  // 3. GI Steel Reinforcement (in 6m sticks)
  let totalReinfMm = 0;
  let totalPerimeterMtr = 0;
  let totalRollers = 0;
  let totalLocks = 0;
  let totalStays = 0;
  let totalUnits = 0;
  (items || []).forEach((it) => {
    const qty = Math.max(1, it.quantity || 1);
    totalUnits += qty;
    const cuts = generateWorkshopCutList(it);
    cuts.forEach((c) => {
      if (it.accessories?.steelReinforcement !== false && c.reinforcementLengthMm > 0) {
        totalReinfMm += c.reinforcementLengthMm * Math.max(1, c.quantity);
      }
    });
    const wM = (it.widthInInches * 25.4) / 1000;
    const hM = (it.heightInInches * 25.4) / 1000;
    const panels = Math.max(1, it.panelCount || 2);
    totalPerimeterMtr += ((wM + hM) * 2 + panels * hM * 1.5) * qty;
    if (it.accessories?.heavyDutyRollers) totalRollers += panels * 2 * qty;
    if (it.accessories?.crescentLock || it.accessories?.multipointLock || it.accessories?.touchLock) totalLocks += Math.max(1, Math.ceil(panels / 2)) * qty;
    if (it.accessories?.frictionStay || it.typologyId.includes('casement') || it.typologyId === 'top-hung-vent') totalStays += qty;
  });

  if (totalReinfMm > 0) {
    const giBars = Math.ceil(totalReinfMm / 5800);
    lines.push({
      category: 'GI Reinforcement',
      itemName: '1.2mm GI Galvanized Channel',
      spec: `5800mm length (${Math.round(totalReinfMm / 1000)}m net required)`,
      unit: 'BAR_6M',
      quantityRequired: giBars,
      offcutSavedQty: 0,
      estimatedUnitCost: 620,
      estimatedLineTotal: fromPaise(giBars * toPaise(620)),
    });
  }

  // 4. Hardware Sets
  if (totalRollers > 0) {
    lines.push({
      category: 'Hardware Sets',
      itemName: 'Heavy-Duty Sliding Rollers',
      spec: 'Tandem SS/Brass bearing wheels',
      unit: 'NOS',
      quantityRequired: totalRollers,
      offcutSavedQty: 0,
      estimatedUnitCost: 110,
      estimatedLineTotal: fromPaise(totalRollers * toPaise(110)),
    });
  }
  if (totalLocks > 0) {
    lines.push({
      category: 'Hardware Sets',
      itemName: 'Crescent / Multipoint Locks',
      spec: 'Zinc die-cast lock + keeper set',
      unit: 'SET',
      quantityRequired: totalLocks,
      offcutSavedQty: 0,
      estimatedUnitCost: 240,
      estimatedLineTotal: fromPaise(totalLocks * toPaise(240)),
    });
  }
  if (totalStays > 0) {
    lines.push({
      category: 'Hardware Sets',
      itemName: 'SS304 Friction Stays (Pair)',
      spec: 'Side/Top-hung balanced stay pair',
      unit: 'PAIR',
      quantityRequired: totalStays,
      offcutSavedQty: 0,
      estimatedUnitCost: 420,
      estimatedLineTotal: fromPaise(totalStays * toPaise(420)),
    });
  }

  // 5. EPDM Gaskets & Wool Pile
  const gasketMtr = Math.max(1, Math.ceil(totalPerimeterMtr));
  lines.push({
    category: 'Gaskets & Seals',
    itemName: 'EPDM Glazing Gasket & Wool Pile',
    spec: 'UV-stabilized perimeter seal',
    unit: 'MTR',
    quantityRequired: gasketMtr,
    offcutSavedQty: 0,
    estimatedUnitCost: 22,
    estimatedLineTotal: fromPaise(gasketMtr * toPaise(22)),
  });

  // 6. Fasteners & Anchors
  const fastenersQty = Math.max(12, totalUnits * 12);
  lines.push({
    category: 'Fasteners',
    itemName: 'Anchor Fasteners, Screws & Silicone',
    spec: '10×100mm SS anchors + self-drilling screws',
    unit: 'SET',
    quantityRequired: Math.ceil(fastenersQty / 12),
    offcutSavedQty: 0,
    estimatedUnitCost: 145,
    estimatedLineTotal: fromPaise(Math.ceil(fastenersQty / 12) * toPaise(145)),
  });

  const totalPaise = lines.reduce((s, ln) => s + toPaise(ln.estimatedLineTotal), 0);
  const stamp = new Date();
  return {
    poNumber: `PO-${String(stamp.getFullYear()).slice(-2)}-${String(stamp.getTime()).slice(-4)}`,
    generatedAt: stamp.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    sourceLabel: options.sourceLabel || 'Approved Work Order Batch',
    lines,
    estimatedTotalCost: fromPaise(totalPaise),
  };
}

function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateSupplierPoPrintHtml(
  po: SupplierPurchaseOrder,
  profile: BusinessProfile,
  includeCosts = true
): string {
  const rows = po.lines
    .map(
      (ln, idx) => `
      <tr>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:center;">${idx + 1}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;"><strong>${esc(ln.category)}</strong></td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${esc(ln.itemName)}<br/><span style="color:#64748b;font-size:10px;">${esc(ln.spec)}</span></td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${esc(ln.unit)}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;font-weight:700;">${ln.quantityRequired}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;color:#047857;">${ln.offcutSavedQty > 0 ? `-${ln.offcutSavedQty} off-cut` : '—'}</td>
        ${
          includeCosts
            ? `<td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${formatINR(ln.estimatedUnitCost)}</td>
               <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;font-weight:700;">${formatINR(ln.estimatedLineTotal)}</td>`
            : ''
        }
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"/><title>Supplier PO ${esc(po.poNumber)}</title>
  <style>@page{size:A4 portrait;margin:10mm;}body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;font-size:11px;margin:0;padding:12px;}table{width:100%;border-collapse:collapse;}th{background:#f1f5f9;text-align:left;padding:7px 8px;font-size:10px;text-transform:uppercase;border-bottom:1.5px solid #cbd5e1;}</style></head>
  <body>
    <div style="display:flex;justify-content:space-between;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:12px;">
      <div>
        <div style="font-size:17px;font-weight:800;">RAW MATERIAL SUPPLIER PURCHASE ORDER</div>
        <div style="font-size:12px;font-weight:700;">${esc(profile.shopName)}</div>
        <div style="color:#475569;">${esc(profile.address)}, ${esc(profile.city)} • GSTIN: <span style="font-family:monospace;">${esc(profile.gstin)}</span></div>
      </div>
      <div style="text-align:right;font-family:monospace;">
        <div><strong>PO #:</strong> ${esc(po.poNumber)}</div>
        <div><strong>Date:</strong> ${esc(po.generatedAt)}</div>
        <div><strong>Ref:</strong> ${esc(po.sourceLabel)}</div>
      </div>
    </div>
    <table><thead><tr>
      <th style="text-align:center;">#</th><th>Category</th><th>Material &amp; Spec</th><th>Unit</th>
      <th style="text-align:right;">Order Qty</th><th style="text-align:right;">Off-Cut Net</th>
      ${includeCosts ? '<th style="text-align:right;">Est. Rate</th><th style="text-align:right;">Est. Total</th>' : ''}
    </tr></thead><tbody>${rows}</tbody></table>
    ${
      includeCosts
        ? `<div style="margin-top:12px;text-align:right;font-size:14px;font-weight:800;font-family:monospace;">Estimated PO Total: ${formatINR(po.estimatedTotalCost)}</div>`
        : `<div style="margin-top:12px;font-size:10px;color:#64748b;"><em>Quantities-only material indent (pricing masked for staff role).</em></div>`
    }
  </body></html>`;
}

export function generateSupplierPoWhatsAppText(po: SupplierPurchaseOrder, includeCosts = true): string {
  const lines = po.lines.map(
    (l, i) =>
      `${i + 1}. ${l.itemName} (${l.spec}) — ${l.quantityRequired} ${l.unit}` +
      (l.offcutSavedQty > 0 ? ` [saved ${l.offcutSavedQty} off-cut]` : '') +
      (includeCosts ? ` ≈ ${formatINR(l.estimatedLineTotal)}` : '')
  );
  return [
    `*Material Purchase Order: ${po.poNumber}*`,
    `Ref: ${po.sourceLabel} (${po.generatedAt})`,
    '',
    ...lines,
    ...(includeCosts ? ['', `*Est. Total:* ${formatINR(po.estimatedTotalCost)}`] : []),
  ].join('\n');
}

export type ProductionPackDocId =
  | 'glass_cutting'
  | 'profile_cutting'
  | 'reinforcement_cutting'
  | 'hardware_fasteners'
  | 'production_job_card'
  | 'factory_qc_checklist'
  | 'site_installation_handover';

export const PRODUCTION_PACK_DOCS: Array<{
  id: ProductionPackDocId;
  num: number;
  label: string;
  shortLabel: string;
}> = [
  { id: 'glass_cutting', num: 1, label: 'Glass Cutting List', shortLabel: '1. Glass List' },
  { id: 'profile_cutting', num: 2, label: 'Profile Cutting List', shortLabel: '2. Profile List' },
  { id: 'reinforcement_cutting', num: 3, label: 'Reinforcement Cutting List', shortLabel: '3. GI Steel List' },
  { id: 'hardware_fasteners', num: 4, label: 'Hardware & Fastener List', shortLabel: '4. Hardware List' },
  { id: 'production_job_card', num: 5, label: 'Complete Production Job Card', shortLabel: '5. Job Card' },
  { id: 'factory_qc_checklist', num: 6, label: 'Factory QC Checklist', shortLabel: '6. QC Checklist' },
  { id: 'site_installation_handover', num: 7, label: 'Site Installation & Handover Sheet', shortLabel: '7. Handover Sheet' },
];

/**
 * Generates any of the 7 print-ready Work-Order Production Pack documents (no pricing/costs).
 */
export function generateProductionPackDocHtml(
  docId: ProductionPackDocId,
  job: FabricationJobCard,
  profile: BusinessProfile,
  offcutItems: OffcutInventoryItem[] = []
): string {
  const docMeta = PRODUCTION_PACK_DOCS.find((d) => d.id === docId) || PRODUCTION_PACK_DOCS[0];
  const items = job.items || [];
  const allCuts = items.flatMap((it) =>
    generateWorkshopCutList(it).map((c) => ({ ...c, brand: it.profileBrand, finish: it.colorFoil, glass: it.glassPackage }))
  );

  const header = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:12px;">
      <div>
        <div style="font-size:10px;text-transform:uppercase;color:#1d4ed8;font-weight:800;">Production Pack #${docMeta.num} of 7</div>
        <div style="font-size:17px;font-weight:800;">${esc(docMeta.label)}</div>
        <div style="color:#475569;font-size:11px;">${esc(profile.shopName)} • Job: <strong style="font-family:monospace;">${esc(job.jobNumber)}</strong> • Customer: <strong>${esc(job.customerName)}</strong></div>
      </div>
      <div style="text-align:right;font-size:10.5px;">
        <div>Quote Ref: <strong style="font-family:monospace;">${esc(job.quoteNumber || 'Direct')}</strong></div>
        <div>Team: <strong>${esc(job.assignedTeam || 'Workshop')}</strong></div>
        <div>Stage: <strong style="text-transform:uppercase;">${esc(job.stage)}</strong></div>
      </div>
    </div>`;

  let body = '';
  if (docId === 'glass_cutting') {
    const gRes = optimizeGlassSheets(items);
    const rows = gRes
      .flatMap((g) =>
        g.sheets.flatMap((s) =>
          s.panes.map(
            (p) => `<tr><td>${esc(g.glassPackage)}</td><td>${esc(p.itemTag)}</td><td style="font-family:monospace;font-weight:700;">${p.widthMm} × ${p.heightMm} mm</td><td>Sheet #${s.sheetIndex} ${p.rotated ? '(Rotated)' : ''}</td></tr>`
          )
        )
      )
      .join('');
    body = `<table><thead><tr><th>Glass Package</th><th>Window Tag</th><th>Cut Pane Size (mm)</th><th>Sheet Allocation</th></tr></thead><tbody>${rows || '<tr><td colspan="4">No glass panes.</td></tr>'}</tbody></table>`;
  } else if (docId === 'profile_cutting') {
    const bRes = optimizeBarCutting(items, job.barLengthMm || 6000, 6, 800, offcutItems);
    const rows = allCuts
      .map(
        (c) => `<tr><td>${esc(c.itemTag)}</td><td>${esc(c.profileName)}</td><td>${esc(c.cutPiece)}</td><td style="font-family:monospace;font-weight:700;">${Math.round(c.cutLengthMm)} mm</td><td>${esc(c.cutAngle)}</td><td style="text-align:right;">${c.quantity}</td></tr>`
      )
      .join('');
    const summary = bRes.map((g) => `${esc(g.profileGroup)}: ${g.freshBarsRequired} fresh bar(s), ${g.offcutsUsedCount} off-cut(s) reused`).join(' • ');
    body = `<div style="margin-bottom:8px;padding:6px 10px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;font-size:10.5px;"><strong>Bar Optimization Summary:</strong> ${summary || '—'}</div>
      <table><thead><tr><th>Tag</th><th>Profile Section</th><th>Cut Piece</th><th>Length</th><th>Miter</th><th style="text-align:right;">Qty</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No cuts.</td></tr>'}</tbody></table>`;
  } else if (docId === 'reinforcement_cutting') {
    const rows = allCuts
      .filter((c) => c.reinforcementLengthMm > 0)
      .map(
        (c) => `<tr><td>${esc(c.itemTag)}</td><td>${esc(c.profileName)}</td><td>${esc(c.cutPiece)}</td><td style="font-family:monospace;font-weight:700;">${Math.round(c.reinforcementLengthMm)} mm</td><td style="text-align:right;">${c.quantity}</td></tr>`
      )
      .join('');
    body = `<table><thead><tr><th>Tag</th><th>Profile</th><th>Piece</th><th>GI Steel Cut Length</th><th style="text-align:right;">Qty</th></tr></thead><tbody>${rows || '<tr><td colspan="5">No reinforcement cuts.</td></tr>'}</tbody></table>`;
  } else if (docId === 'hardware_fasteners') {
    const po = buildSupplierPurchaseOrder(items, { sourceLabel: job.jobNumber, offcutItems });
    const hwLines = po.lines.filter((l) => l.category === 'Hardware Sets' || l.category === 'Gaskets & Seals' || l.category === 'Fasteners');
    const rows = hwLines
      .map(
        (l) => `<tr><td>${esc(l.category)}</td><td><strong>${esc(l.itemName)}</strong></td><td>${esc(l.spec)}</td><td style="font-family:monospace;font-weight:700;text-align:right;">${l.quantityRequired} ${esc(l.unit)}</td><td>☐ Issued</td></tr>`
      )
      .join('');
    body = `<table><thead><tr><th>Group</th><th>Hardware / Consumable</th><th>Specification</th><th style="text-align:right;">Qty</th><th>Check</th></tr></thead><tbody>${rows}</tbody></table>`;
  } else if (docId === 'production_job_card') {
    const mRows = (job.measurements || [])
      .map(
        (m) => `<tr><td>${esc(m.roomTag)}</td><td>${esc(m.openingLabel)}</td><td style="font-family:monospace;">${m.quotedWidthMm ?? m.widthMm} × ${m.quotedHeightMm ?? m.heightMm} mm</td><td style="font-family:monospace;">${m.siteWidthMm ?? '—'} × ${m.siteHeightMm ?? '—'} mm</td></tr>`
      )
      .join('');
    body = `<table><thead><tr><th>Room / Tag</th><th>Opening</th><th>Quoted (Locked)</th><th>Site Verified</th></tr></thead><tbody>${mRows || '<tr><td colspan="4">No openings.</td></tr>'}</tbody></table>
      <div style="margin-top:12px;display:grid;grid-template-columns:repeat(4,1fr);gap:8px;font-size:10px;">
        <div style="border:1px solid #cbd5e1;padding:8px;border-radius:6px;">☐ Cutting Complete<br/><br/>Sign: ________</div>
        <div style="border:1px solid #cbd5e1;padding:8px;border-radius:6px;">☐ Welding &amp; GI<br/><br/>Sign: ________</div>
        <div style="border:1px solid #cbd5e1;padding:8px;border-radius:6px;">☐ Glazing &amp; HW<br/><br/>Sign: ________</div>
        <div style="border:1px solid #cbd5e1;padding:8px;border-radius:6px;">☐ Dispatch Ready<br/><br/>Sign: ________</div>
      </div>`;
  } else if (docId === 'factory_qc_checklist') {
    const checks = [
      'Diagonal squareness tolerance within ±2mm on all welded frames',
      'Corner weld beads cleanly machined & drainage slots punched',
      'GI steel reinforcement screwed at ≤ 300mm pitch',
      'Glass panes free of scratches, chips & spacer misalignment',
      'Smooth roller travel, interlock alignment & lock engagement verified',
      'SS304 mosquito mesh tension taut with intact wool-pile seals',
      'Protective brand tape intact & corner guards strapped for dispatch',
    ];
    body = `<table><thead><tr><th style="width:40px;">#</th><th>Factory Quality Inspection Point</th><th style="width:90px;">Pass / Fail</th><th style="width:140px;">Remarks</th></tr></thead><tbody>${checks
      .map((ch, i) => `<tr><td style="text-align:center;">${i + 1}</td><td>${esc(ch)}</td><td>☐ P &nbsp; ☐ F</td><td></td></tr>`)
      .join('')}</tbody></table>
      <div style="margin-top:20px;display:flex;justify-content:space-between;"><div>QC Inspector: ___________________</div><div>Date: _______________</div></div>`;
  } else {
    body = `<p style="font-size:11px;margin-top:0;">Site: <strong>${esc(job.siteLabel || job.customerName)}</strong> • Total Openings: <strong>${items.reduce((s, i) => s + (i.quantity || 1), 0)}</strong></p>
      <table><thead><tr><th>Check Item</th><th style="width:100px;">Status</th><th>Customer Remarks</th></tr></thead><tbody>
      <tr><td>All openings plumb, level &amp; anchored with silicone perimeter seal</td><td>☐ OK ☐ Fix</td><td></td></tr>
      <tr><td>All sliding/casement sashes operate smoothly &amp; lock securely</td><td>☐ OK ☐ Fix</td><td></td></tr>
      <tr><td>Protective film peeled, site glass cleaned &amp; keys handed over</td><td>☐ OK ☐ Fix</td><td></td></tr>
      <tr><td>10-Year Profile / 1-Year Hardware warranty terms explained</td><td>☐ Yes</td><td></td></tr>
      </tbody></table>
      <div style="margin-top:28px;display:flex;justify-content:space-between;">
        <div><strong>Customer / Site Engineer Signature</strong><br/><br/>___________________________</div>
        <div><strong>Installer / Supervisor</strong><br/><br/>___________________________</div>
      </div>`;
  }

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"/><title>${esc(docMeta.label)} - ${esc(job.jobNumber)}</title>
  <style>@page{size:A4 portrait;margin:10mm;}body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;font-size:11px;margin:0;padding:12px;}table{width:100%;border-collapse:collapse;}th{background:#f1f5f9;text-align:left;padding:6px 8px;font-size:10px;text-transform:uppercase;border-bottom:1.5px solid #cbd5e1;}td{padding:6px 8px;border-bottom:1px solid #e2e8f0;}</style></head>
  <body>${header}${body}</body></html>`;
}

export interface LowStockAlertItem {
  item: RawMaterialStockItem;
  threshold: number;
  shortfall: number;
  suggestedReorderQty: number;
}

/**
 * Identifies raw material SKUs at or below their configured `reorderLevel` (falling back to `minAlertQty`).
 */
export function getLowStockAlerts(stockItems: RawMaterialStockItem[]): LowStockAlertItem[] {
  return (stockItems || [])
    .map((item) => {
      const threshold = item.reorderLevel !== undefined ? item.reorderLevel : item.minAlertQty;
      const shortfall = Math.max(0, Math.round((threshold - item.currentQty) * 100) / 100);
      return {
        item,
        threshold,
        shortfall,
        suggestedReorderQty: Math.max(1, Math.ceil(threshold * 2 - item.currentQty)),
      };
    })
    .filter((entry) => entry.item.currentQty <= entry.threshold)
    .sort((a, b) => b.shortfall - a.shortfall);
}
