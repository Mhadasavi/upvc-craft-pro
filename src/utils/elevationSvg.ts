import React from 'react';
import { QuotationItem } from '../types';
import { resolveSashDirections, resolveSashTypes } from './calculations';

export interface ElevationSvgOptions {
  showDimensions?: boolean;
  showPanelTags?: boolean;
  showOpeningArrows?: boolean;
}

/**
 * Generates an SVG string of the UPVC window/door elevation with proportional dimensions and hardware annotations.
 * Self-contained and usable in standalone printable HTML documents without React dependencies.
 */
export function generateElevationSvgString(
  item: QuotationItem,
  options: ElevationSvgOptions = {}
): string {
  const showDimensions = options.showDimensions !== false;
  const showPanelTags = options.showPanelTags !== false;
  const showOpeningArrows = options.showOpeningArrows !== false;
  const safeW = Math.max(12, item.widthInInches || item.rawWidth || 48);
  const safeH = Math.max(12, item.heightInInches || item.rawHeight || 60);

  const typologyId = (item.typologyId || '').toLowerCase();
  const colorFoil = item.colorFoil || 'white';

  const isDoor = typologyId.includes('door');
  const isTopHung = typologyId === 'top-hung-vent';
  const isTiltTurn = typologyId.includes('tilt');
  const isFrench = typologyId === 'french-door';
  const isBifold = typologyId.includes('bifold') || typologyId.includes('folding');
  const isCombination = typologyId === 'combination-win';
  const isFixedSlidingDoor = typologyId === 'fixed-sliding-door';
  const isPartition = typologyId === 'fixed-glass-partition';
  const isVent = !isTopHung && (typologyId.includes('louver') || typologyId.includes('vent'));
  const isCasement =
    !isTopHung &&
    !isTiltTurn &&
    !isFrench &&
    !isBifold &&
    !isCombination &&
    (typologyId.includes('casement') || typologyId.includes('openable'));
  const isFixed =
    !isPartition &&
    !isFixedSlidingDoor &&
    !isCombination &&
    (typologyId === 'fixed-glazed-win' || (typologyId.includes('fixed') && !typologyId.includes('sliding')));
  const is3Track = typologyId.includes('3track');
  const is4Track = typologyId.includes('4track');

  // SVG canvas setup — dynamically adjusts margins when dimensions/legend are toggled off
  const maxW = 114;
  const maxH = 82;
  const cx = 68;
  const cy = showDimensions ? 67 : 54;

  const aspectRatio = safeW / safeH;
  let w = maxW;
  let h = maxH;

  if (aspectRatio > maxW / maxH) {
    w = maxW;
    h = Math.max(34, Math.min(maxH, Math.round(maxW / aspectRatio)));
  } else {
    h = maxH;
    w = Math.max(34, Math.min(maxW, Math.round(maxH * aspectRatio)));
  }

  const x0 = Math.round(cx - w / 2);
  const y0 = Math.round(cy - h / 2);
  const border = Math.max(3, Math.min(5, Math.round(w * 0.05)));

  // Profile Colors
  let frameFill = '#f8fafc';
  let frameStroke = '#334155';
  let sashFill = '#eff6ff';
  let sashStroke = '#2563eb';

  if (colorFoil === 'wooden') {
    frameFill = '#fef3c7';
    frameStroke = '#78350f';
    sashFill = '#fde68a';
    sashStroke = '#92400e';
  } else if (colorFoil === 'grey') {
    frameFill = '#f1f5f9';
    frameStroke = '#1e293b';
    sashFill = '#cbd5e1';
    sashStroke = '#334155';
  }

  const glassLower = (item.glassPackage || '').toLowerCase();
  const isFrostedGlass = glassLower.includes('frosted') || glassLower.includes('pinhead');
  const isTintedGlass = glassLower.includes('tinted') || glassLower.includes('grey');
  const glassPaneFill = isTintedGlass
    ? '#94a3b8'
    : isFrostedGlass
    ? '#f8fafc'
    : colorFoil === 'white'
    ? '#dbeafe'
    : sashFill;

  // Inner elements aligned with Design Preview (ParametricElevation)
  let innerHtml = '';
  const presentPanelTags = new Set<'glass' | 'mesh' | 'fixed'>();
  const renderGlassReflection = (gx: number, gy: number, gw: number, gh: number, subtleLight = false) => {
    if (isFrostedGlass || gw < 10 || gh < 14) return '';
    const strokeColor = subtleLight ? '#93c5fd' : '#ffffff';
    const strokeSecondary = subtleLight ? '#bfdbfe' : '#ffffff';
    const x1 = Number((gx + 3.5).toFixed(1));
    const yStartOffset = showPanelTags && gh >= 28 ? 11 : 4;
    const y1 = Number((gy + yStartOffset).toFixed(1));
    const span = Math.max(4, Math.min(gw - 7, gh - (yStartOffset + 4), 11));
    const x2 = Number((x1 + span).toFixed(1));
    const y2 = Number((y1 + span).toFixed(1));
    const secX2 = Number(Math.min(gx + gw - 2.5, x2 + 2.5).toFixed(1));
    const secY2 = Number(Math.max(y1 + 3, y2 - 2.5).toFixed(1));
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${strokeColor}" stroke-width="1.4" stroke-linecap="round" opacity="0.88" /><line x1="${Number((x1 + 3.2).toFixed(1))}" y1="${y1}" x2="${secX2}" y2="${secY2}" stroke="${strokeSecondary}" stroke-width="0.95" stroke-linecap="round" opacity="0.6" />`;
  };
  const tagFont = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  const renderPanelTag = (tx: number, ty: number, widthAvail: number, type: 'glass' | 'mesh' | 'fixed') => {
    presentPanelTags.add(type);
    if (!showPanelTags) return '';
    const label =
      widthAvail >= 26
        ? type === 'mesh'
          ? 'Mesh'
          : type === 'fixed'
          ? 'Fixed'
          : 'Glass'
        : widthAvail >= 15
        ? type === 'mesh'
          ? 'MSH'
          : type === 'fixed'
          ? 'FIX'
          : 'GLS'
        : type === 'mesh'
        ? 'M'
        : type === 'fixed'
        ? 'F'
        : 'G';
    const fontSize = widthAvail >= 26 ? 6.2 : widthAvail >= 15 ? 5.3 : 5.8;
    const fill = type === 'mesh' ? '#047857' : type === 'fixed' ? '#475569' : '#1d4ed8';
    return `<text x="${tx}" y="${ty}" text-anchor="middle" font-size="${fontSize}" font-family="${tagFont}" font-weight="800" fill="${fill}" data-sash-tag="${type}">${label}</text>`;
  };

  if (isVent) {
    // Louver blades
    const bladeStep = Math.max(7, Math.round((h - 2 * border) / 5));
    let lines = '';
    for (let ly = y0 + border + bladeStep; ly < y0 + h - border; ly += bladeStep) {
      lines += `<line x1="${x0 + border}" y1="${ly}" x2="${x0 + w - border}" y2="${ly}" stroke="#64748b" stroke-width="1.3" />`;
    }
    const exhaustCircle = item.accessories?.exhaustFanCutout
      ? `<circle cx="${x0 + w / 2}" cy="${y0 + h / 2}" r="${Math.min(w, h) * 0.22}" fill="#ffffff" stroke="#0284c7" stroke-width="1.5" stroke-dasharray="2.5 2"/>`
      : '';
    innerHtml = `<rect x="${x0 + border}" y="${y0 + border}" width="${w - 2 * border}" height="${h - 2 * border}" fill="#f8fafc" />${lines}${exhaustCircle}`;
  } else if (isTopHung) {
    // Top-Hung Awning: hinges at top, dashed cone to bottom center handle
    const topTag = w - 2 * border >= 22 ? renderPanelTag(x0 + w / 2, y0 + border + 8.5, w - 2 * border, 'glass') : '';
    const awningLines = showOpeningArrows
      ? `<line x1="${x0 + border + 6}" y1="${y0 + border}" x2="${x0 + border + 14}" y2="${y0 + border}" stroke="#006242" stroke-width="2" />
         <line x1="${x0 + w - border - 14}" y1="${y0 + border}" x2="${x0 + w - border - 6}" y2="${y0 + border}" stroke="#006242" stroke-width="2" />
         <polyline points="${x0 + border + 2},${y0 + border + 2} ${x0 + w / 2},${y0 + h - border - 2} ${x0 + w - border - 2},${y0 + border + 2}" fill="none" stroke="#2563eb" stroke-width="1.1" stroke-dasharray="3 2" />
         <line x1="${x0 + w / 2 - 5}" y1="${y0 + h - border - 3}" x2="${x0 + w / 2 + 5}" y2="${y0 + h - border - 3}" stroke="#0f172a" stroke-width="2" stroke-linecap="round" />`
      : '';
    innerHtml = `
      <rect x="${x0 + border}" y="${y0 + border}" width="${w - 2 * border}" height="${h - 2 * border}" fill="${glassPaneFill}" stroke="${sashStroke}" stroke-width="1.2" />
      ${renderGlassReflection(x0 + border, y0 + border, w - 2 * border, h - 2 * border)}
      ${awningLines}
      ${topTag}
    `;
  } else if (isTiltTurn) {
    // Tilt & Turn: side swing + bottom tilt cone
    const tiltTag = w - 2 * border >= 22 ? renderPanelTag(x0 + w / 2, y0 + border + 8.5, w - 2 * border, 'glass') : '';
    const tiltLines = showOpeningArrows
      ? `<polyline points="${x0 + border + 2},${y0 + border + 2} ${x0 + w - border - 2},${y0 + h / 2} ${x0 + border + 2},${y0 + h - border - 2}" fill="none" stroke="#2563eb" stroke-width="1" stroke-dasharray="3 2" />
         <polyline points="${x0 + border + 2},${y0 + h - border - 2} ${x0 + w / 2},${y0 + border + 2} ${x0 + w - border - 2},${y0 + h - border - 2}" fill="none" stroke="#006242" stroke-width="1" stroke-dasharray="3 2" />
         <circle cx="${x0 + w - border - 5}" cy="${y0 + h / 2}" r="2" fill="#0f172a" />`
      : '';
    innerHtml = `
      <rect x="${x0 + border}" y="${y0 + border}" width="${w - 2 * border}" height="${h - 2 * border}" fill="${glassPaneFill}" stroke="${sashStroke}" stroke-width="1.2" />
      ${renderGlassReflection(x0 + border, y0 + border, w - 2 * border, h - 2 * border)}
      ${tiltLines}
      ${tiltTag}
    `;
  } else if (isFrench || (isCasement && !isDoor && (item.panelCount || 1) >= 2)) {
    // Dual-Panel Double Casement or French Double Door
    const halfW = Math.round((w - 2 * border - 2) / 2);
    const rightX = x0 + border + halfW + 2;
    const rightW = w - 2 * border - halfW - 2;
    const leftTag = renderPanelTag(x0 + border + halfW / 2, y0 + border + 8.5, halfW, 'glass');
    const rightTag = renderPanelTag(rightX + rightW / 2, y0 + border + 8.5, rightW, 'glass');
    const leftSwing = showOpeningArrows
      ? `<polyline points="${x0 + border + 2},${y0 + border + 2} ${x0 + border + halfW - 2},${y0 + h / 2} ${x0 + border + 2},${y0 + h - border - 2}" fill="none" stroke="#2563eb" stroke-width="1" stroke-dasharray="3 2" />
         <circle cx="${x0 + border + halfW - 4}" cy="${y0 + h / 2}" r="1.8" fill="#0f172a" />`
      : '';
    const rightSwing = showOpeningArrows
      ? `<polyline points="${x0 + w - border - 2},${y0 + border + 2} ${rightX + 2},${y0 + h / 2} ${x0 + w - border - 2},${y0 + h - border - 2}" fill="none" stroke="#2563eb" stroke-width="1" stroke-dasharray="3 2" />
         <circle cx="${rightX + 4}" cy="${y0 + h / 2}" r="1.8" fill="#0f172a" />`
      : '';
    innerHtml = `
      <rect x="${x0 + border}" y="${y0 + border}" width="${halfW}" height="${h - 2 * border}" fill="${glassPaneFill}" stroke="${sashStroke}" stroke-width="1.1" />
      ${renderGlassReflection(x0 + border, y0 + border, halfW, h - 2 * border)}
      ${leftSwing}
      ${leftTag}
      <line x1="${x0 + border + halfW + 1}" y1="${y0 + border}" x2="${x0 + border + halfW + 1}" y2="${y0 + h - border}" stroke="${frameStroke}" stroke-width="2" />
      <rect x="${rightX}" y="${y0 + border}" width="${rightW}" height="${h - 2 * border}" fill="${glassPaneFill}" stroke="${sashStroke}" stroke-width="1.1" />
      ${renderGlassReflection(rightX, y0 + border, rightW, h - 2 * border)}
      ${rightSwing}
      ${rightTag}
    `;
  } else if (isCasement) {
    // Single Casement sash respecting swing direction
    const swingLeft = item.openingDirection === 'swing-left';
    const swingPoints = swingLeft
      ? `${x0 + w - border - 2},${y0 + border + 2} ${x0 + border + 2},${y0 + h / 2} ${x0 + w - border - 2},${y0 + h - border - 2}`
      : `${x0 + border + 2},${y0 + border + 2} ${x0 + w - border - 2},${y0 + h / 2} ${x0 + border + 2},${y0 + h - border - 2}`;
    const handleX = swingLeft ? x0 + border + 5 : x0 + w - border - 5;
    const casementTag = renderPanelTag(x0 + w / 2, y0 + border + 8.5, w - 2 * border, 'glass');
    const casementSwing = showOpeningArrows
      ? `<polyline points="${swingPoints}" fill="none" stroke="#2563eb" stroke-width="1.1" stroke-dasharray="3 2" />
         <circle cx="${handleX}" cy="${y0 + h / 2}" r="2" fill="#0f172a" />`
      : '';
    innerHtml = `
      <rect x="${x0 + border}" y="${y0 + border}" width="${w - 2 * border}" height="${h - 2 * border}" fill="${glassPaneFill}" stroke="${sashStroke}" stroke-width="1.2" />
      ${renderGlassReflection(x0 + border, y0 + border, w - 2 * border, h - 2 * border)}
      ${casementSwing}
      ${casementTag}
    `;
  } else if (isBifold) {
    // 3-Leaf Accordion Folding / Bi-fold Door
    const leafW = Math.round((w - 2 * border - 2) / 3);
    let leaves = '';
    for (let i = 0; i < 3; i++) {
      const lx = x0 + border + i * (leafW + 1);
      const lw = i === 2 ? w - 2 * border - i * (leafW + 1) : leafW;
      const midY = y0 + h / 2;
      const peakY = i % 2 === 0 ? midY - 9 : midY + 9;
      const leafTag = renderPanelTag(lx + lw / 2, y0 + border + 8, lw, 'glass');
      const foldLine = showOpeningArrows
        ? `<polyline points="${lx + 3},${midY} ${lx + lw / 2},${peakY} ${lx + lw - 3},${midY}" fill="none" stroke="#2563eb" stroke-width="1" stroke-dasharray="2.5 2" />`
        : '';
      leaves += `
        <rect x="${lx}" y="${y0 + border}" width="${lw}" height="${h - 2 * border}" fill="${glassPaneFill}" stroke="${sashStroke}" stroke-width="1" />
        ${renderGlassReflection(lx, y0 + border, lw, h - 2 * border)}
        ${foldLine}
        ${leafTag}
      `;
    }
    innerHtml = leaves;
  } else if (isCombination) {
    // Top fixed transom + horizontal transom bar + bottom 2-track sliding (matching Design Preview)
    const topH = Math.round((h - 2 * border) * 0.32);
    const barH = 4;
    const bottomY = y0 + border + topH + barH;
    const bottomH = h - 2 * border - topH - barH;
    const halfW = Math.round((w - 2 * border) / 2) + 1;
    const topTag = topH >= 12 ? renderPanelTag(x0 + w / 2, y0 + border + topH / 2 + 2.2, w - 2 * border, 'fixed') : '';
    const botLeftTag = renderPanelTag(x0 + border + halfW / 2, bottomY + bottomH / 2 + 2.2, halfW, 'fixed');
    const botRightTag = renderPanelTag(x0 + w - border - halfW / 2, bottomY + bottomH / 2 + 2.2, halfW, 'glass');
    innerHtml = `
      <rect x="${x0 + border}" y="${y0 + border}" width="${w - 2 * border}" height="${topH}" fill="#f1f5f9" stroke="#64748b" stroke-width="1" />
      ${renderGlassReflection(x0 + border, y0 + border, w - 2 * border, topH, true)}
      ${topTag}
      <rect x="${x0 + border}" y="${y0 + border + topH}" width="${w - 2 * border}" height="${barH}" fill="${frameFill}" stroke="${frameStroke}" stroke-width="1" />
      <rect x="${x0 + border}" y="${bottomY}" width="${halfW}" height="${bottomH}" fill="#f1f5f9" stroke="${frameStroke}" stroke-width="1" />
      ${renderGlassReflection(x0 + border, bottomY, halfW, bottomH, true)}
      ${botLeftTag}
      <rect x="${x0 + w - border - halfW}" y="${bottomY}" width="${halfW}" height="${bottomH}" fill="${glassPaneFill}" stroke="${sashStroke}" stroke-width="1.1" />
      ${renderGlassReflection(x0 + w - border - halfW, bottomY, halfW, bottomH)}
      ${botRightTag}
    `;
  } else if (isFixedSlidingDoor) {
    // Left Fixed + Right Active Sliding Door
    const halfW = Math.round((w - 2 * border) / 2);
    const rightX = x0 + border + halfW;
    const rightW = w - 2 * border - halfW;
    const leftTag = renderPanelTag(x0 + border + halfW / 2, y0 + border + 8.5, halfW, 'fixed');
    const rightTag = renderPanelTag(rightX + rightW / 2, y0 + border + 8.5, rightW, 'glass');
    const rightArrow = showOpeningArrows
      ? `<line x1="${rightX + rightW - 6}" y1="${y0 + h / 2 + 3}" x2="${rightX + 8}" y2="${y0 + h / 2 + 3}" stroke="#2563eb" stroke-width="1.1" />
         <polygon points="${rightX + 8},${y0 + h / 2} ${rightX + 3},${y0 + h / 2 + 3} ${rightX + 8},${y0 + h / 2 + 6}" fill="#2563eb" />`
      : '';
    innerHtml = `
      <rect x="${x0 + border}" y="${y0 + border}" width="${halfW}" height="${h - 2 * border}" fill="#f1f5f9" stroke="#64748b" stroke-width="1" />
      ${renderGlassReflection(x0 + border, y0 + border, halfW, h - 2 * border, true)}
      ${leftTag}
      <rect x="${rightX}" y="${y0 + border}" width="${rightW}" height="${h - 2 * border}" fill="${glassPaneFill}" stroke="${sashStroke}" stroke-width="1.2" />
      ${renderGlassReflection(rightX, y0 + border, rightW, h - 2 * border)}
      ${rightArrow}
      ${rightTag}
    `;
  } else if (isFixed || isPartition) {
    // Fixed Picture glazing or Partition with center mullion
    const hasCenterMullion = isPartition || safeW > 48;
    const mullion = hasCenterMullion
      ? `<line x1="${x0 + w / 2}" y1="${y0 + border}" x2="${x0 + w / 2}" y2="${y0 + h - border}" stroke="${frameStroke}" stroke-width="2" />`
      : '';
    const innerSpan = w - 2 * border;
    const fixedTag = hasCenterMullion
      ? `${renderPanelTag(x0 + border + innerSpan / 4, y0 + border + 9, innerSpan / 2, 'fixed')}${renderPanelTag(x0 + border + (innerSpan * 3) / 4, y0 + border + 9, innerSpan / 2, 'fixed')}`
      : renderPanelTag(x0 + w / 2, y0 + border + 9, innerSpan, 'fixed');
    const fixedRefl = hasCenterMullion
      ? `${renderGlassReflection(x0 + border, y0 + border, innerSpan / 2, h - 2 * border, true)}${renderGlassReflection(x0 + border + innerSpan / 2, y0 + border, innerSpan / 2, h - 2 * border, true)}`
      : renderGlassReflection(x0 + border, y0 + border, innerSpan, h - 2 * border, true);
    innerHtml = `
      <rect x="${x0 + border}" y="${y0 + border}" width="${w - 2 * border}" height="${h - 2 * border}" fill="#f1f5f9" stroke="#94a3b8" stroke-width="1" />
      ${mullion}
      ${fixedRefl}
      ${fixedTag}
    `;
  } else {
    // Sliding (2..8 panels, custom sash types, wire mesh & opening direction matching Design Preview)
    const effectivePanels =
      item.panelCount && item.panelCount >= 2 ? Math.min(8, item.panelCount) : is4Track ? 4 : is3Track ? 3 : 2;
    const resolvedSashes = resolveSashTypes(
      effectivePanels,
      typologyId,
      Boolean(item.accessories?.mosquitoMesh),
      item.openingDirection,
      item.sashTypes
    );
    const resolvedDirs = resolveSashDirections(
      effectivePanels,
      item.openingDirection,
      item.sashDirections
    );
    const overlap = effectivePanels >= 6 ? 1 : 2;
    const innerSpanW = w - 2 * border;
    const pw = Math.round((innerSpanW + overlap * (effectivePanels - 1)) / effectivePanels);

    let panelsHtml = '';
    for (let idx = 0; idx < effectivePanels; idx++) {
      const px = x0 + border + idx * (pw - overlap);
      const thisW = idx === effectivePanels - 1 ? x0 + w - border - px : pw;
      const sType = resolvedSashes[idx] || 'glass';
      const sDir = resolvedDirs[idx] || 'left';
      const isMeshPanel = sType === 'mesh';
      const isActiveSliding = sType === 'glass' || sType === 'mesh';
      const panelFill = isMeshPanel ? 'url(#cad-mesh-grid)' : isActiveSliding ? glassPaneFill : '#f1f5f9';
      const panelStroke = isMeshPanel ? '#059669' : isActiveSliding ? sashStroke : '#64748b';
      const dash = isMeshPanel ? ' stroke-dasharray="2 2"' : '';
      const midX = px + thisW / 2;
      const arrowY = showPanelTags ? y0 + h / 2 + 4 : y0 + h / 2;
      const tagHtml = renderPanelTag(midX, y0 + border + 7.5, thisW, sType);
      const reflectionHtml = !isMeshPanel
        ? renderGlassReflection(px, y0 + border, thisW, h - 2 * border, sType === 'fixed')
        : '';

      let arrowHtml = '';
      if (showOpeningArrows && isActiveSliding && thisW >= 11) {
        if (sDir === 'right') {
          arrowHtml = `<line x1="${midX - 4}" y1="${arrowY}" x2="${midX + 3}" y2="${arrowY}" stroke="#2563eb" stroke-width="1" /><polygon points="${midX + 2},${arrowY - 2.5} ${midX + 6},${arrowY} ${midX + 2},${arrowY + 2.5}" fill="#2563eb" />`;
        } else if (sDir === 'bi') {
          arrowHtml = `<polygon points="${midX - 2},${arrowY - 2.5} ${midX - 6},${arrowY} ${midX - 2},${arrowY + 2.5}" fill="#2563eb" /><polygon points="${midX + 2},${arrowY - 2.5} ${midX + 6},${arrowY} ${midX + 2},${arrowY + 2.5}" fill="#2563eb" />`;
        } else {
          arrowHtml = `<line x1="${midX - 3}" y1="${arrowY}" x2="${midX + 4}" y2="${arrowY}" stroke="#2563eb" stroke-width="1" /><polygon points="${midX - 2},${arrowY - 2.5} ${midX - 6},${arrowY} ${midX - 2},${arrowY + 2.5}" fill="#2563eb" />`;
        }
      }

      panelsHtml += `<rect x="${px}" y="${y0 + border}" width="${thisW}" height="${h - 2 * border}" fill="${panelFill}" stroke="${panelStroke}" stroke-width="${isActiveSliding ? '1.2' : '1'}"${dash} />${reflectionHtml}${tagHtml}${arrowHtml}`;
    }
    innerHtml = panelsHtml;
  }

  // Door bottom threshold line
  const doorLine = isDoor
    ? `<line x1="${x0 - 3}" y1="${y0 + h}" x2="${x0 + w + 3}" y2="${y0 + h}" stroke="#0f172a" stroke-width="3" />`
    : '';

  const widthText = `${Number(safeW.toFixed(3))}"`;
  const heightText = `${Number(safeH.toFixed(3))}"`;
  const wFontSize = widthText.length >= 7 ? 9 : widthText.length >= 6 ? 9.5 : 10.5;
  const hFontSize = heightText.length >= 7 ? 9 : heightText.length >= 6 ? 9.5 : 10.5;
  const wPillW = Math.max(40, Math.round(widthText.length * (wFontSize * 0.62) + 12));
  const hPillW = Math.max(38, Math.round(heightText.length * (hFontSize * 0.62) + 12));

  // Width dimension annotation (above frame with boundary ticks & dynamically sized navy pill)
  const widthDim = showDimensions
    ? `
    <g>
      <line x1="${x0}" y1="${y0 - 9}" x2="${x0 + w}" y2="${y0 - 9}" stroke="#0284c7" stroke-width="1.2" />
      <line x1="${x0}" y1="${y0 - 15}" x2="${x0}" y2="${y0 - 3}" stroke="#0284c7" stroke-width="1.3" />
      <line x1="${x0 + w}" y1="${y0 - 15}" x2="${x0 + w}" y2="${y0 - 3}" stroke="#0284c7" stroke-width="1.3" />
      <rect x="${Math.round(x0 + w / 2 - wPillW / 2)}" y="${y0 - 21}" width="${wPillW}" height="17" rx="3.5" fill="#1e3a8a" />
      <text x="${Math.round(x0 + w / 2)}" y="${y0 - 9.5}" text-anchor="middle" font-size="${wFontSize}" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-weight="800" fill="#ffffff">${widthText}</text>
    </g>
  `
    : '';

  // Height dimension annotation (right side of frame with boundary ticks & dynamically sized navy pill)
  const hPillX = x0 + w + 12;
  const heightDim = showDimensions
    ? `
    <g>
      <line x1="${x0 + w + 7}" y1="${y0}" x2="${x0 + w + 7}" y2="${y0 + h}" stroke="#0284c7" stroke-width="1.2" />
      <line x1="${x0 + w + 2}" y1="${y0}" x2="${x0 + w + 12}" y2="${y0}" stroke="#0284c7" stroke-width="1.3" />
      <line x1="${x0 + w + 2}" y1="${y0 + h}" x2="${x0 + w + 12}" y2="${y0 + h}" stroke="#0284c7" stroke-width="1.3" />
      <rect x="${hPillX}" y="${Math.round(y0 + h / 2 - 9)}" width="${hPillW}" height="18" rx="3.5" fill="#1e3a8a" />
      <text x="${Math.round(hPillX + hPillW / 2)}" y="${Math.round(y0 + h / 2 + 3.5)}" text-anchor="middle" font-size="${hFontSize}" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-weight="800" fill="#ffffff">${heightText}</text>
    </g>
  `
    : '';

  // Bottom color-coded legend for panel material tags (Glass / Mesh / Fixed)
  const legendConfig: Array<{ key: 'glass' | 'mesh' | 'fixed'; label: string; fill: string; stroke: string; textColor: string }> = [
    { key: 'glass', label: 'Glass', fill: '#dbeafe', stroke: '#2563eb', textColor: '#1e40af' },
    { key: 'mesh', label: 'Mesh', fill: '#d1fae5', stroke: '#059669', textColor: '#065f46' },
    { key: 'fixed', label: 'Fixed', fill: '#f1f5f9', stroke: '#64748b', textColor: '#334155' },
  ];
  const activeLegend = showPanelTags ? legendConfig.filter((entry) => presentPanelTags.has(entry.key)) : [];
  const legendY = y0 + h + (isDoor ? 16 : 14);
  const legendStep = 38;
  const legendStartX = Math.round(cx - ((activeLegend.length - 1) * legendStep) / 2);
  const legendHtml =
    activeLegend.length > 0
      ? `<g data-sash-legend="true">${activeLegend
          .map((entry, i) => {
            const ex = legendStartX + i * legendStep;
            return `<circle cx="${ex - 11}" cy="${legendY - 2.2}" r="3.2" fill="${entry.fill}" stroke="${entry.stroke}" stroke-width="1" /><text x="${ex - 5.5}" y="${legendY}" font-size="7.2" font-family="${tagFont}" font-weight="700" fill="${entry.textColor}">${entry.label}</text>`;
          })
          .join('')}</g>`
      : '';

  const vbWidth = showDimensions ? 204 : 136;
  const vbHeight = activeLegend.length > 0 ? Math.max(122, legendY + 10) : Math.max(114, y0 + h + (isDoor ? 12 : 10));

  const defsHtml = presentPanelTags.has('mesh')
    ? `<defs><pattern id="cad-mesh-grid" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0 H4 V4 H0 Z" fill="#ecfdf5" /><path d="M 4 0 L 0 0 0 4" fill="none" stroke="#10b981" stroke-width="0.5" opacity="0.55" /></pattern></defs>`
    : '';

  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbWidth} ${vbHeight}" width="190" height="136" preserveAspectRatio="xMidYMid meet" style="display:block; width:100%; height:100%; max-width:100%; max-height:100%; overflow:visible;">
      ${defsHtml}
      <!-- Outer UPVC Frame Profile -->
      <rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="2" fill="${frameFill}" stroke="${frameStroke}" stroke-width="1.8" />
      ${innerHtml}
      ${doorLine}
      ${widthDim}
      ${heightDim}
      ${legendHtml}
    </svg>
  `;
}

/**
 * React elevation component with real-time measurement dimensions for table thumbnails and print preview modals.
 */
export const ElevationDiagram: React.FC<{
  item: QuotationItem;
  className?: string;
  showDimensions?: boolean;
  showPanelTags?: boolean;
  showOpeningArrows?: boolean;
}> = ({
  item,
  className = 'w-[190px] h-[136px]',
  showDimensions = true,
  showPanelTags = true,
  showOpeningArrows = true,
}) => {
  const svgMarkup = generateElevationSvgString(item, {
    showDimensions,
    showPanelTags,
    showOpeningArrows,
  });
  return React.createElement('div', {
    className: `relative inline-flex items-center justify-center p-1 rounded-lg bg-slate-50 border border-slate-200 shadow-2xs ${className}`,
    dangerouslySetInnerHTML: { __html: svgMarkup },
    title: `${item.name} (${item.widthInInches}" × ${item.heightInInches}")`,
  });
};
