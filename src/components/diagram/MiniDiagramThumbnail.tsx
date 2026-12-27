import React from 'react';
import { OpeningDirection, ProductTypologyId, SashPanelType, SashSlideDirection } from '../../types';
import { resolveSashDirections, resolveSashTypes } from '../../utils/calculations';

interface MiniDiagramThumbnailProps {
  typologyId: ProductTypologyId | string;
  colorFoil?: string;
  panelCount?: number;
  trackCount?: number;
  sashTypes?: SashPanelType[];
  sashDirections?: SashSlideDirection[];
  openingDirection?: OpeningDirection | string;
  glassPackage?: string;
  hasMesh?: boolean;
  hasExhaustCutout?: boolean;
  className?: string;
}

/**
 * Compact, crisp technical SVG schematic for every UPVC window, door, ventilator,
 * partition, and custom catalog typology — matching Design Preview geometry without dimensions.
 */
export const MiniDiagramThumbnail: React.FC<MiniDiagramThumbnailProps> = ({
  typologyId,
  colorFoil = 'white',
  panelCount,
  trackCount: _trackCount,
  sashTypes,
  sashDirections,
  openingDirection,
  glassPackage = '',
  hasMesh = false,
  hasExhaustCutout = false,
  className = 'w-14 h-11',
}) => {
  const frameFill =
    colorFoil === 'wooden' ? '#92400e' : colorFoil === 'grey' ? '#334155' : '#ffffff';
  const frameStroke = colorFoil === 'grey' ? '#1e293b' : '#475569';

  const glassLower = glassPackage.toLowerCase();
  const isFrostedGlass = glassLower.includes('frosted') || glassLower.includes('pinhead');
  const isTintedGlass = glassLower.includes('tinted') || glassLower.includes('grey');
  const glassFillPrimary = isTintedGlass ? '#94a3b8' : isFrostedGlass ? '#f8fafc' : '#e0edff';
  const glassFillSecondary = isTintedGlass ? '#64748b' : isFrostedGlass ? '#f1f5f9' : '#dbeafe';
  const glassFillMuted = isTintedGlass ? '#cbd5e1' : isFrostedGlass ? '#f8fafc' : '#eff6ff';

  const isDoor = typologyId.includes('door');
  const isLouver = typologyId === 'upvc-louver-vent' || typologyId.includes('louver');
  const isTopHung = typologyId === 'top-hung-vent';
  const isTiltTurn = typologyId === 'tilt-turn-win';
  const isFrenchDoor = typologyId === 'french-door';
  const isBifoldDoor = typologyId === 'folding-bifold-door' || typologyId.includes('bifold');
  const isFixedSlidingDoor = typologyId === 'fixed-sliding-door';
  const isCombination = typologyId === 'combination-win';
  const isPartition = typologyId === 'fixed-glass-partition';
  const isCustomProduct = typologyId === 'custom-upvc-product';
  const isCasement =
    !isLouver &&
    !isTopHung &&
    !isTiltTurn &&
    !isFrenchDoor &&
    !isBifoldDoor &&
    !isCombination &&
    (typologyId.includes('casement') || typologyId.includes('openable'));
  const isFixed =
    !isPartition &&
    !isFixedSlidingDoor &&
    !isCombination &&
    (typologyId === 'fixed-glazed-win' ||
      (typologyId.includes('fixed') && !typologyId.includes('sliding')));
  const is3Track = typologyId.includes('3track');
  const is4Track = typologyId.includes('4track');

  const renderSchematic = () => {
    // 1. Louver Ventilator — angled ventilation slats (+ optional exhaust cutout)
    if (isLouver) {
      return (
        <g>
          <rect x="6" y="6" width="52" height="32" rx="1" fill="#f8fafc" stroke="#94a3b8" strokeWidth="0.9" />
          {[11, 16.5, 22, 27.5, 33].map((y) => (
            <g key={y}>
              <line x1="8" y1={y + 1} x2="56" y2={y - 1.5} stroke="#334155" strokeWidth="1.2" strokeLinecap="round" />
              <line x1="8" y1={y + 2} x2="56" y2={y - 0.5} stroke="#cbd5e1" strokeWidth="0.6" />
            </g>
          ))}
          {hasExhaustCutout && (
            <circle cx="32" cy="22" r="9" fill="#ffffff" fillOpacity="0.92" stroke="#004ac6" strokeWidth="1.4" strokeDasharray="2.2 1.8" />
          )}
        </g>
      );
    }

    // 2. Top-Hung Ventilator — top-hinged awning projection dashed triangle
    if (isTopHung) {
      return (
        <g>
          <rect x="6" y="6" width="52" height="32" rx="1" fill={glassFillPrimary} stroke="#2563eb" strokeWidth="1" />
          {/* Top hinges */}
          <line x1="16" y1="6" x2="22" y2="6" stroke="#1e293b" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="42" y1="6" x2="48" y2="6" stroke="#1e293b" strokeWidth="1.8" strokeLinecap="round" />
          {/* Top-hinge opening cone */}
          <polyline
            points="7.5,37 32,7.5 56.5,37"
            fill="none"
            stroke="#1d4ed8"
            strokeWidth="1.05"
            strokeDasharray="2.5 2"
            strokeLinejoin="round"
          />
          {/* Bottom handle */}
          <line x1="28" y1="36.5" x2="36" y2="36.5" stroke="#1e293b" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      );
    }

    // 3. Tilt & Turn Window — dual axis (side-turn + bottom-tilt) dashed indicators
    if (isTiltTurn) {
      return (
        <g>
          <rect x="6" y="6" width="52" height="32" rx="1" fill={glassFillPrimary} stroke="#2563eb" strokeWidth="1" />
          {/* Side turn */}
          <polyline
            points="7.5,7.5 56,22 7.5,36.5"
            fill="none"
            stroke="#1d4ed8"
            strokeWidth="1"
            strokeDasharray="2.2 2"
            strokeLinejoin="round"
          />
          {/* Bottom tilt */}
          <polyline
            points="7.5,36.5 32,7.5 56.5,36.5"
            fill="none"
            stroke="#006242"
            strokeWidth="1"
            strokeDasharray="2.2 2"
            strokeLinejoin="round"
          />
          {/* Handle */}
          <line x1="54.5" y1="18" x2="54.5" y2="26" stroke="#1e293b" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      );
    }

    // 4. Casement Window (1 or 2 Panels) or Single Casement Door
    if (isCasement) {
      const isDoubleCasement = !isDoor && (panelCount || 1) >= 2;
      if (isDoubleCasement) {
        return (
          <g>
            <rect x="6" y="6" width="24.5" height="32" rx="0.8" fill={glassFillPrimary} stroke="#2563eb" strokeWidth="0.95" />
            <rect x="33.5" y="6" width="24.5" height="32" rx="0.8" fill={glassFillPrimary} stroke="#2563eb" strokeWidth="0.95" />
            {/* Center Vertical Mullion */}
            <rect x="30.5" y="5" width="3" height="34" fill="#cbd5e1" stroke="#475569" strokeWidth="0.7" />
            {/* Left panel swing (hinged left) & Right panel swing (hinged right) */}
            <polyline points="7.5,7.5 29.5,22 7.5,36.5" fill="none" stroke="#1d4ed8" strokeWidth="0.95" strokeDasharray="2.2 1.8" />
            <polyline points="56.5,7.5 34.5,22 56.5,36.5" fill="none" stroke="#1d4ed8" strokeWidth="0.95" strokeDasharray="2.2 1.8" />
            {/* Center twin handles */}
            <line x1="29" y1="19" x2="29" y2="25" stroke="#1e293b" strokeWidth="1.4" strokeLinecap="round" />
            <line x1="35" y1="19" x2="35" y2="25" stroke="#1e293b" strokeWidth="1.4" strokeLinecap="round" />
          </g>
        );
      }

      const swingLeft = openingDirection === 'swing-left';
      return (
        <g>
          <rect x="6" y="6" width="52" height="32" rx="1" fill={glassFillPrimary} stroke="#2563eb" strokeWidth="1" />
          <polyline
            points={swingLeft ? '56.5,7.5 8,22 56.5,36.5' : '7.5,7.5 56,22 7.5,36.5'}
            fill="none"
            stroke="#1d4ed8"
            strokeWidth="1.05"
            strokeDasharray="2.5 2"
            strokeLinejoin="round"
          />
          {/* Handle on active stile */}
          <line x1={swingLeft ? 10 : 54} y1="18.5" x2={swingLeft ? 10 : 54} y2="25.5" stroke="#1e293b" strokeWidth="1.8" strokeLinecap="round" />
          {/* Door bottom sill / kickplate hint */}
          {isDoor && (
            <>
              <line x1="6" y1="31" x2="58" y2="31" stroke="#64748b" strokeWidth="0.9" />
              <line x1="3" y1="40.5" x2="61" y2="40.5" stroke="#0f766e" strokeWidth="2" />
            </>
          )}
        </g>
      );
    }

    // 5. French Door — double meeting-stile casement leaves with threshold sill
    if (isFrenchDoor) {
      return (
        <g>
          <rect x="6" y="6" width="25.5" height="32" rx="0.8" fill="#e0edff" stroke="#2563eb" strokeWidth="0.95" />
          <rect x="32.5" y="6" width="25.5" height="32" rx="0.8" fill="#e0edff" stroke="#2563eb" strokeWidth="0.95" />
          {/* Center meeting stile */}
          <line x1="32" y1="5" x2="32" y2="39" stroke="#334155" strokeWidth="1.3" />
          {/* Mirrored opening cones */}
          <polyline points="7.5,7.5 30.5,22 7.5,36.5" fill="none" stroke="#1d4ed8" strokeWidth="0.9" strokeDasharray="2.2 1.8" />
          <polyline points="56.5,7.5 33.5,22 56.5,36.5" fill="none" stroke="#1d4ed8" strokeWidth="0.9" strokeDasharray="2.2 1.8" />
          {/* Twin handles */}
          <line x1="30" y1="19" x2="30" y2="25" stroke="#1e293b" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="34" y1="19" x2="34" y2="25" stroke="#1e293b" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="3" y1="40.5" x2="61" y2="40.5" stroke="#0f766e" strokeWidth="2" />
        </g>
      );
    }

    // 6. Folding / Bi-Fold Door — 3 pleated accordion panels + track rail
    if (isBifoldDoor) {
      return (
        <g>
          <polygon points="7,7 22,11 22,33 7,37" fill="#dbeafe" stroke="#2563eb" strokeWidth="0.95" strokeLinejoin="round" />
          <polygon points="22,11 38,7 38,37 22,33" fill="#eff6ff" stroke="#1d4ed8" strokeWidth="0.95" strokeLinejoin="round" />
          <polygon points="38,7 55,11 55,33 38,37" fill="#dbeafe" stroke="#2563eb" strokeWidth="0.95" strokeLinejoin="round" />
          {/* Pivot hinges */}
          <circle cx="22" cy="14" r="1.1" fill="#1e293b" />
          <circle cx="22" cy="30" r="1.1" fill="#1e293b" />
          <circle cx="38" cy="14" r="1.1" fill="#1e293b" />
          <circle cx="38" cy="30" r="1.1" fill="#1e293b" />
          <line x1="3" y1="40.5" x2="61" y2="40.5" stroke="#0f766e" strokeWidth="2" />
        </g>
      );
    }

    // 7. Combination Window — top fixed transom + horizontal bar + bottom 2-track sliding (matching Design Preview)
    if (isCombination) {
      return (
        <g>
          <rect x="6" y="6" width="52" height="10.5" rx="0.6" fill={glassFillPrimary} stroke="#2563eb" strokeWidth="0.9" />
          <line x1="12" y1="9" x2="18" y2="14" stroke="#94a3b8" strokeWidth="0.8" strokeLinecap="round" />
          {/* Horizontal transom bar */}
          <rect x="5" y="16.5" width="54" height="3" fill="#cbd5e1" stroke="#475569" strokeWidth="0.7" />
          {/* Bottom 2-track sliding panels */}
          <rect x="6" y="19.5" width="27" height="18.5" rx="0.6" fill={glassFillMuted} stroke="#64748b" strokeWidth="0.85" />
          <rect x="31" y="19.5" width="27" height="18.5" rx="0.6" fill={glassFillSecondary} stroke="#1d4ed8" strokeWidth="0.95" />
          <polyline points="43,26 39,28.8 43,31.5" fill="none" stroke="#1d4ed8" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    }

    // 8. Fixed + Sliding Door — stationary panel + active sliding door with slide arrow
    if (isFixedSlidingDoor) {
      return (
        <g>
          <rect x="6" y="6" width="26" height="32" rx="0.8" fill="#f1f5f9" stroke="#64748b" strokeWidth="0.95" />
          <line x1="13" y1="13" x2="21" y2="21" stroke="#94a3b8" strokeWidth="0.9" strokeLinecap="round" />
          <rect x="30" y="6" width="28" height="32" rx="0.8" fill="#dbeafe" stroke="#1d4ed8" strokeWidth="1.05" />
          {/* Slide arrow */}
          <line x1="51" y1="22" x2="36" y2="22" stroke="#1d4ed8" strokeWidth="1.2" strokeLinecap="round" />
          <polyline points="39.5,19 36,22 39.5,25" fill="none" stroke="#1d4ed8" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="3" y1="40.5" x2="61" y2="40.5" stroke="#0f766e" strokeWidth="2" />
        </g>
      );
    }

    // 9. Fixed Glass Partition — architectural 3-bay mullioned frame
    if (isPartition) {
      return (
        <g>
          <rect x="6" y="6" width="16.5" height="32" fill="#eef4ff" stroke="#64748b" strokeWidth="0.9" />
          <rect x="23.8" y="6" width="16.5" height="32" fill="#e0edff" stroke="#2563eb" strokeWidth="0.9" />
          <rect x="41.5" y="6" width="16.5" height="32" fill="#eef4ff" stroke="#64748b" strokeWidth="0.9" />
          <line x1="11" y1="12" x2="17" y2="18" stroke="#94a3b8" strokeWidth="0.85" strokeLinecap="round" />
          <line x1="29" y1="14" x2="35" y2="20" stroke="#94a3b8" strokeWidth="0.85" strokeLinecap="round" />
          <line x1="47" y1="12" x2="53" y2="18" stroke="#94a3b8" strokeWidth="0.85" strokeLinecap="round" />
        </g>
      );
    }

    // 10. Fixed Glazed Picture Frame
    if (isFixed) {
      return (
        <g>
          <rect x="6" y="6" width="52" height="32" rx="1" fill={glassFillPrimary} stroke="#2563eb" strokeWidth="1" />
          <line x1="13" y1="12" x2="23" y2="22" stroke="#94a3b8" strokeWidth="1" strokeLinecap="round" />
          <line x1="18" y1="11" x2="26" y2="19" stroke="#94a3b8" strokeWidth="0.8" strokeLinecap="round" />
          <line x1="41" y1="26" x2="51" y2="34" stroke="#94a3b8" strokeWidth="0.85" strokeLinecap="round" />
        </g>
      );
    }

    // 11. Custom / Materials / Services — blueprint profile / modular unit
    if (isCustomProduct) {
      return (
        <g>
          <rect x="8" y="8" width="48" height="28" rx="1.5" fill="#f8fafc" stroke="#475569" strokeWidth="1" strokeDasharray="3 2" />
          <line x1="32" y1="15" x2="32" y2="29" stroke="#2563eb" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="25" y1="22" x2="39" y2="22" stroke="#2563eb" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      );
    }

    // 12. Sliding Windows & Doors (2..8 Panels, Custom Sash Types, Mesh & Opening Direction matching Design Preview)
    const effectiveSlidingPanels =
      panelCount && panelCount >= 2 ? Math.min(8, panelCount) : is4Track ? 4 : is3Track ? 3 : 2;
    const resolvedSashes = resolveSashTypes(
      effectiveSlidingPanels,
      typologyId,
      hasMesh,
      openingDirection as OpeningDirection | undefined,
      sashTypes
    );
    const resolvedDirs = resolveSashDirections(
      effectiveSlidingPanels,
      openingDirection as OpeningDirection | undefined,
      sashDirections
    );
    const overlap = effectiveSlidingPanels >= 6 ? 1 : 2;
    const totalInnerW = 52;
    const singleW = (totalInnerW + overlap * (effectiveSlidingPanels - 1)) / effectiveSlidingPanels;

    return (
      <g>
        {Array.from({ length: effectiveSlidingPanels }).map((_, idx) => {
          const px = 6 + idx * (singleW - overlap);
          const sType = resolvedSashes[idx] || 'glass';
          const sDir = resolvedDirs[idx] || 'left';
          const isMeshPanel = sType === 'mesh';
          const isActivePanel = sType === 'glass' || sType === 'mesh';
          const arrowMidX = px + singleW / 2;

          return (
            <g key={idx}>
              <rect
                x={px}
                y="6"
                width={singleW}
                height="32"
                rx="0.6"
                fill={isMeshPanel ? '#e2e8f0' : isActivePanel ? glassFillSecondary : glassFillMuted}
                stroke={isMeshPanel ? '#475569' : isActivePanel ? '#1d4ed8' : '#64748b'}
                strokeWidth={isActivePanel ? '1' : '0.85'}
              />
              {isMeshPanel && (
                <>
                  <line x1={px + singleW * 0.33} y1="7" x2={px + singleW * 0.33} y2="37" stroke="#64748b" strokeWidth="0.45" strokeDasharray="1.4 1.4" />
                  <line x1={px + singleW * 0.67} y1="7" x2={px + singleW * 0.67} y2="37" stroke="#64748b" strokeWidth="0.45" strokeDasharray="1.4 1.4" />
                  <line x1={px + 1} y1="14" x2={px + singleW - 1} y2="14" stroke="#64748b" strokeWidth="0.45" strokeDasharray="1.4 1.4" />
                  <line x1={px + 1} y1="22" x2={px + singleW - 1} y2="22" stroke="#64748b" strokeWidth="0.45" strokeDasharray="1.4 1.4" />
                  <line x1={px + 1} y1="30" x2={px + singleW - 1} y2="30" stroke="#64748b" strokeWidth="0.45" strokeDasharray="1.4 1.4" />
                </>
              )}
              {isActivePanel && singleW >= 7 && (
                sDir === 'right' ? (
                  <polyline points={`${arrowMidX - 1.5},19.5 ${arrowMidX + 2},22 ${arrowMidX - 1.5},24.5`} fill="none" stroke="#1d4ed8" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" />
                ) : sDir === 'bi' ? (
                  <>
                    <polyline points={`${arrowMidX - 1.5},19.5 ${arrowMidX - 4},22 ${arrowMidX - 1.5},24.5`} fill="none" stroke="#1d4ed8" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
                    <polyline points={`${arrowMidX + 1.5},19.5 ${arrowMidX + 4},22 ${arrowMidX + 1.5},24.5`} fill="none" stroke="#1d4ed8" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
                  </>
                ) : (
                  <polyline points={`${arrowMidX + 1.5},19.5 ${arrowMidX - 2},22 ${arrowMidX + 1.5},24.5`} fill="none" stroke="#1d4ed8" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" />
                )
              )}
            </g>
          );
        })}
        {isDoor && <line x1="3" y1="40.5" x2="61" y2="40.5" stroke="#0f766e" strokeWidth="2" />}
      </g>
    );
  };

  return (
    <div
      className={`${className} rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700 p-1 mx-auto flex items-center justify-center shrink-0`}
    >
      <svg className="w-full h-full select-none" viewBox="0 0 64 44" fill="none" aria-hidden="true">
        {/* Outer UPVC Frame */}
        <rect
          x="3"
          y="3"
          width="58"
          height="38"
          rx="1.5"
          fill={frameFill}
          stroke={frameStroke}
          strokeWidth="1.5"
        />
        {renderSchematic()}
      </svg>
    </div>
  );
};
