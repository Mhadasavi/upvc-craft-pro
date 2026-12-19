import type {
  BusinessProfile,
  ChallanReason,
  DeliveryChallan,
  FabricationJobCard,
  QuotationItem,
  ServiceTicket,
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
  cuts: BarCutPiece[];
  usedMm: number;
  kerfLossMm: number;
  leftoverMm: number;
  isReusableOffcut: boolean;
}

export interface BarOptimizationResult {
  profileGroup: string;
  barLengthMm: number;
  totalPieces: number;
  totalCutsMm: number;
  totalBarsRequired: number;
  totalStockMm: number;
  totalWasteMm: number;
  reusableOffcutMm: number;
  scrapPercent: number;
  sticks: BarStickPlan[];
}

/**
 * 1D First-Fit Decreasing (FFD) Bar Nesting Optimizer for 6m / 5.8m uPVC profile sticks.
 * Groups cuts by profile group (e.g. Outer Frame vs Sash Profile) and packs cuts greedily
 * accounting for saw blade kerf allowance.
 */
export function optimizeBarCutting(
  items: QuotationItem[],
  barLengthMm = 6000,
  sawKerfMm = 6,
  minReusableOffcutMm = 450
): BarOptimizationResult[] {
  const safeBarLen = Math.max(1000, Math.round(barLengthMm));
  const safeKerf = Math.max(0, Math.round(sawKerfMm));

  const groups = new Map<string, BarCutPiece[]>();
  (items || []).forEach((item) => {
    const cutList = generateWorkshopCutList(item);
    cutList.forEach((c) => {
      const list = groups.get(c.profileName) || [];
      for (let q = 0; q < Math.max(1, c.quantity); q++) {
        list.push({
          label: `${c.itemTag} • ${c.cutPiece}`,
          lengthMm: Math.min(safeBarLen, Math.max(50, Math.round(c.cutLengthMm))),
        });
      }
      groups.set(c.profileName, list);
    });
  });

  const results: BarOptimizationResult[] = [];
  for (const [profileGroup, pieces] of groups.entries()) {
    const sorted = [...pieces].sort((a, b) => b.lengthMm - a.lengthMm);
    const sticks: BarStickPlan[] = [];

    for (const piece of sorted) {
      let placed = false;
      for (const stick of sticks) {
        const extraKerf = stick.cuts.length > 0 ? safeKerf : 0;
        if (stick.leftoverMm >= piece.lengthMm + extraKerf) {
          stick.cuts.push(piece);
          stick.usedMm += piece.lengthMm;
          stick.kerfLossMm += extraKerf;
          stick.leftoverMm -= piece.lengthMm + extraKerf;
          stick.isReusableOffcut = stick.leftoverMm >= minReusableOffcutMm;
          placed = true;
          break;
        }
      }
      if (!placed) {
        const leftover = Math.max(0, safeBarLen - piece.lengthMm);
        sticks.push({
          stickIndex: sticks.length + 1,
          barLengthMm: safeBarLen,
          cuts: [piece],
          usedMm: piece.lengthMm,
          kerfLossMm: 0,
          leftoverMm: leftover,
          isReusableOffcut: leftover >= minReusableOffcutMm,
        });
      }
    }

    const totalCutsMm = sticks.reduce((s, st) => s + st.usedMm, 0);
    const totalStockMm = sticks.length * safeBarLen;
    const totalLeftover = sticks.reduce((s, st) => s + st.leftoverMm, 0);
    const reusableOffcutMm = sticks.reduce(
      (s, st) => s + (st.isReusableOffcut ? st.leftoverMm : 0),
      0
    );
    const totalWasteMm = Math.max(0, totalStockMm - totalCutsMm - reusableOffcutMm);
    const scrapPercent =
      totalStockMm > 0 ? roundCurrency(((totalLeftover + sticks.reduce((s, st) => s + st.kerfLossMm, 0)) / totalStockMm) * 100) : 0;

    results.push({
      profileGroup,
      barLengthMm: safeBarLen,
      totalPieces: pieces.length,
      totalCutsMm,
      totalBarsRequired: sticks.length,
      totalStockMm,
      totalWasteMm,
      reusableOffcutMm,
      scrapPercent,
      sticks,
    });
  }

  return results;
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
