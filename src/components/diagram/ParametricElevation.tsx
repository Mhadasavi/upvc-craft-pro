import React, { useState } from 'react';
import {
  MeasurementUnit,
  OpeningDirection,
  ProductTypologyId,
  ProfileFoilColor,
  SashPanelType,
  SashSlideDirection,
} from '../../types';
import {
  formatInchesAndSoot,
  formatSashMixLabel,
  inchesToMm,
  resolveSashDirections,
  resolveSashTypes,
} from '../../utils/calculations';
import { useLanguage } from '../../context/LanguageContext';
import {
  RotateCcw,
  Tag,
  ZoomIn,
  ZoomOut,
  Ruler,
} from 'lucide-react';

interface ParametricElevationProps {
  typologyId: ProductTypologyId;
  widthInInches: number;
  heightInInches: number;
  unit: MeasurementUnit;
  trackCount: number;
  panelCount: number;
  sashTypes?: SashPanelType[];
  sashDirections?: SashSlideDirection[];
  selectedPanelIndex?: number | null;
  onSelectPanel?: (index: number) => void;
  openingDirection: OpeningDirection;
  profileBrand: string;
  colorFoil: ProfileFoilColor;
  glassPackage: string;
  hasMesh?: boolean;
  hasRollers?: boolean;
  hasLock?: boolean;
  hasExhaustCutout?: boolean;
}

export const ParametricElevation: React.FC<ParametricElevationProps> = ({
  typologyId,
  widthInInches,
  heightInInches,
  unit,
  trackCount,
  panelCount,
  sashTypes,
  sashDirections,
  selectedPanelIndex = null,
  onSelectPanel,
  openingDirection,
  profileBrand,
  colorFoil,
  glassPackage,
  hasMesh = false,
  hasRollers = true,
  hasLock = true,
  hasExhaustCutout = false,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const [showDimensions, setShowDimensions] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [zoomLevel, setZoomLevel] = useState(1);

  // Separate real user-entered dimensions from fallback SVG aspect-ratio geometry (4:5)
  const hasValidWidth = Number.isFinite(widthInInches) && widthInInches > 0;
  const hasValidHeight = Number.isFinite(heightInInches) && heightInInches > 0;
  const hasCompleteDimensions = hasValidWidth && hasValidHeight;

  const placeholderW =
    typologyId.includes('sliding') && panelCount >= 6
      ? 96
      : typologyId.includes('sliding') && panelCount >= 4
      ? 72
      : 48;
  const rawW = hasValidWidth ? widthInInches : placeholderW;
  const rawH = hasValidHeight ? heightInInches : 60;
  const actualW = Math.min(480, Math.max(1, rawW));
  const actualH = Math.min(480, Math.max(1, rawH));
  const safeW = Math.max(12, actualW);
  const safeH = Math.max(12, actualH);
  const wMm = hasValidWidth ? inchesToMm(actualW) : 0;
  const hMm = hasValidHeight ? inchesToMm(actualH) : 0;
  const widthDimLabel = hasValidWidth
    ? unit === 'in-soot'
      ? formatInchesAndSoot(actualW)
      : `${Number(actualW.toFixed(3))}"`
    : '—';
  const heightDimLabel = hasValidHeight
    ? unit === 'in-soot'
      ? formatInchesAndSoot(actualH)
      : `${Number(actualH.toFixed(3))}"`
    : '—';
  const overallWidthBadgeText = hasValidWidth ? `W: ${widthDimLabel} (${wMm} mm)` : 'W: —';
  const overallHeightBadgeText = hasValidHeight ? `H: ${heightDimLabel} (${hMm} mm)` : 'H: —';

  // Compute bounding box in SVG coordinate space (Adaptive Viewbox Width: 560)
  const maxAvailableW = 466;
  const maxAvailableH = 248;
  const originX = 64;
  const originY = 54;

  const aspectRatio = safeW / safeH;

  let frameW = maxAvailableW;
  let frameH = maxAvailableH;

  if (aspectRatio > maxAvailableW / maxAvailableH) {
    // Width constrained
    frameW = maxAvailableW;
    frameH = Math.max(126, Math.min(maxAvailableH, maxAvailableW / aspectRatio));
  } else {
    // Height constrained
    frameH = maxAvailableH;
    frameW = Math.max(130, Math.min(maxAvailableW, maxAvailableH * aspectRatio));
  }

  // Fit SVG canvas height tightly to the window geometry so 2:1 elevations scale up instead of leaving dead grid space
  const frameX = originX + (maxAvailableW - frameW) / 2;
  const frameY = originY;
  const svgHeight = Math.max(220, Math.round(frameY + frameH + 34));

  // Profile Color styling
  let profileFill = 'url(#profileWhite)';
  let profileBorder = '#737686';
  let innerFrameFill = '#f8f9ff';

  if (colorFoil === 'wooden') {
    profileFill = 'url(#profileWood)';
    profileBorder = '#59290b';
    innerFrameFill = '#854d0e';
  } else if (colorFoil === 'grey') {
    profileFill = 'url(#profileGrey)';
    profileBorder = '#1e293b';
    innerFrameFill = '#334155';
  }

  // Glass Tint styling
  const isFrosted =
    glassPackage.toLowerCase().includes('frosted') || glassPackage.toLowerCase().includes('pinhead');
  const isTinted =
    glassPackage.toLowerCase().includes('tinted') || glassPackage.toLowerCase().includes('grey');

  let glassFill = 'url(#glassClear)';
  if (isFrosted) glassFill = 'url(#glassFrosted)';
  if (isTinted) glassFill = 'url(#glassTinted)';

  // Determine typology classification
  const isDoor =
    typologyId.includes('door') ||
    typologyId === 'casement-door' ||
    typologyId === 'french-door' ||
    typologyId === 'folding-bifold-door';
  const isSliding = typologyId.includes('sliding');
  const isCasement = typologyId.includes('casement') || typologyId.includes('openable');
  const isTiltTurn = typologyId.includes('tilt');
  const isFixed = typologyId.includes('fixed') && !typologyId.includes('sliding');
  const isLouverVent = typologyId.includes('louver') || typologyId.includes('vent');
  const isCombination = typologyId.includes('combination');
  const isFrench = typologyId === 'french-door';
  const isBifold = typologyId === 'folding-bifold-door';
  const isTopHung = typologyId === 'top-hung-vent';

  // Panels & track counts based on typology defaults when unset
  const effectivePanels =
    panelCount ||
    (isFrench
      ? 2
      : isSliding || isCombination
      ? typologyId.includes('4track')
        ? 4
        : typologyId.includes('3track')
        ? 3
        : 2
      : 1);
  const effectiveTracks =
    trackCount ||
    (typologyId.includes('4track') ? 4 : typologyId.includes('3track') ? 3 : 2);

  const resolvedSlidingSashes =
    isSliding && !isCombination
      ? resolveSashTypes(effectivePanels, typologyId, hasMesh, openingDirection, sashTypes)
      : [];
  const resolvedSlidingDirections =
    isSliding && !isCombination
      ? resolveSashDirections(effectivePanels, openingDirection, sashDirections)
      : [];
  const customSashMixLabel = formatSashMixLabel(resolvedSlidingSashes);
  const meshSashCount = resolvedSlidingSashes.filter((t) => t === 'mesh').length;

  // Live plain-language selection summary cards for non-technical shop owners
  const finishLabel =
    colorFoil === 'wooden'
      ? isHi
        ? 'वुडन / गोल्डन ओक फ़िनिश'
        : 'Wooden / Oak Finish'
      : colorFoil === 'grey'
      ? isHi
        ? 'डार्क ग्रे फ़िनिश'
        : 'Anthracite Grey Finish'
      : isHi
      ? 'सफ़ेद फ़िनिश'
      : 'Classic White Finish';

  const glassHint = glassPackage.toLowerCase().includes('dgu')
    ? ''
    : isFrosted
    ? isHi
      ? 'प्राइवेसी ग्लास (धुंधला)'
      : 'Privacy / Translucent'
    : isTinted
    ? isHi
      ? 'धूप रोकने वाला ग्लास'
      : 'Heat & Glare Control'
    : isHi
    ? 'साफ़ ग्लास'
    : 'Clear View Glass';

  let layoutPrimary = '';
  let layoutSecondary = '';
  if (isSliding && !isCombination) {
    layoutPrimary = isHi
      ? `${effectiveTracks} ट्रैक • ${effectivePanels} पल्ले`
      : `${effectiveTracks} Tracks • ${effectivePanels} Panels`;
    const movableDirs = resolvedSlidingSashes
      .map((sType, idx) =>
        sType === 'glass' || sType === 'mesh' ? resolvedSlidingDirections[idx] || 'left' : null
      )
      .filter((d): d is SashSlideDirection => d !== null);
    const hasLeftSlide = movableDirs.some((d) => d === 'left' || d === 'bi');
    const hasRightSlide = movableDirs.some((d) => d === 'right' || d === 'bi');
    layoutSecondary =
      hasLeftSlide && hasRightSlide
        ? isHi
          ? 'बाएँ + दाएँ स्लाइड'
          : 'Slides Left + Right'
        : hasRightSlide
        ? isHi
          ? 'दाईं ओर स्लाइड'
          : 'Slides Right'
        : hasLeftSlide
        ? isHi
          ? 'बाईं ओर स्लाइड'
          : 'Slides Left'
        : isHi
        ? 'सभी पल्ले फिक्स्ड'
        : 'All Panels Fixed';
  } else if (isFrench) {
    layoutPrimary = isHi ? '2 पल्ले • डबल डोर' : '2 Panels • Double Door';
    layoutSecondary = isHi ? 'बीच से बाहर की ओर खुलता है' : 'Center Opening Swing';
  } else if (isBifold) {
    layoutPrimary = isHi ? '3 पल्ले • फ़ोल्डिंग डोर' : '3 Panels • Folding Door';
    layoutSecondary = isHi ? 'मुड़कर खुलने वाला' : 'Accordion Fold Opening';
  } else if (isCombination) {
    layoutPrimary = isHi ? 'फिक्स्ड + स्लाइडिंग / खुलने वाला' : 'Fixed + Sliding / Openable';
    layoutSecondary = isHi ? 'कॉम्बिनेशन फ्रेम' : 'Multi-Section Frame';
  } else if (isTopHung) {
    layoutPrimary = isHi ? 'सिंगल पल्ला • टॉप-हंग' : 'Single Top-Hung Sash';
    layoutSecondary = isHi ? 'ऊपर से बाहर खुलता है' : 'Opens Outward from Top';
  } else if (isLouverVent) {
    layoutPrimary = isHi ? 'लूवर ब्लेड वेंटिलेटर' : 'Louvered Ventilator';
    layoutSecondary = hasExhaustCutout
      ? isHi
        ? 'एग्ज़ॉस्ट कटआउट के साथ'
        : 'With Exhaust Fan Cutout'
      : isHi
      ? 'हवादार फिक्स्ड ब्लेड्स'
      : 'Fixed Air-Flow Blades';
  } else if (isFixed || typologyId === 'fixed-glass-partition') {
    layoutPrimary = isHi ? 'फिक्स्ड ग्लास फ्रेम' : 'Fixed Glazed Frame';
    layoutSecondary = isHi ? 'न खुलने वाला (सीलबंद)' : 'Non-Opening Sealed View';
  } else if (isTiltTurn) {
    layoutPrimary = isHi ? 'टिल्ट और टर्न पल्ला' : 'Tilt & Turn Sash';
    layoutSecondary =
      openingDirection === 'swing-left'
        ? isHi
          ? 'बाईं ओर खुलता है'
          : 'Opens Left'
        : isHi
        ? 'दाईं ओर खुलता है'
        : 'Opens Right';
  } else if (isCasement && !isDoor && effectivePanels >= 2) {
    layoutPrimary = isHi ? `${effectivePanels} पल्ले • डबल केसमेंट` : `${effectivePanels} Panels • Double Casement`;
    layoutSecondary = isHi ? 'दोनों तरफ़ बाहर खुलने वाले' : 'Dual Outward Swing';
  } else {
    layoutPrimary = isHi ? '1 पल्ला • सिंगल केसमेंट' : '1 Panel • Single Casement';
    layoutSecondary =
      openingDirection === 'swing-left'
        ? isHi
          ? 'बाईं ओर खुलता है'
          : 'Opens Left'
        : isHi
        ? 'दाईं ओर खुलता है'
        : 'Opens Right';
  }

  const includesWireMesh =
    isSliding && !isCombination ? meshSashCount > 0 : hasMesh || typologyId.includes('3track');

  const extraHardware = [
    hasLock ? (isHi ? 'क्रेसेंट लॉक' : 'Crescent Lock') : null,
    isSliding && hasRollers ? (isHi ? 'हैवी रोलर' : 'Heavy Rollers') : null,
  ].filter(Boolean) as string[];

  const meshPrimary = includesWireMesh
    ? isSliding && !isCombination && meshSashCount > 1
      ? isHi
        ? `${meshSashCount} मच्छर जाली पल्ले`
        : `${meshSashCount} Mesh Sashes (SS304)`
      : isHi
      ? 'मच्छर जाली शामिल'
      : 'Mosquito Mesh Included'
    : hasExhaustCutout
    ? isHi
      ? 'एग्ज़ॉस्ट कटआउट शामिल'
      : 'Exhaust Cutout Included'
    : isSliding && !isCombination
    ? isHi
      ? 'सभी कांच के पल्ले (बिना जाली)'
      : 'All Glass (No Mesh)'
    : isHi
    ? 'बिना मच्छर जाली'
    : 'No Mosquito Mesh';

  const meshSecondary = includesWireMesh
    ? customSashMixLabel || (isHi ? 'SS304 मच्छर जाली' : 'SS304 Wire Mesh')
    : hasExhaustCutout
    ? isHi
      ? 'फैन फिटिंग के लिए तैयार'
      : 'Fan Opening Ready'
    : customSashMixLabel || (isHi ? 'मानक फ्रेम फिटिंग' : 'Standard Frame Fitting');

  const hardwareBadges = [
    ...extraHardware,
    includesWireMesh ? 'SS304 Mesh' : null,
  ].filter(Boolean) as string[];

  const summaryCards = [
    {
      label: isHi ? 'प्रोफ़ाइल और रंग' : 'Profile & Finish',
      value: profileBrand || (isHi ? 'मानक प्रोफ़ाइल' : 'Standard Profile'),
      sub: finishLabel,
    },
    {
      label: isHi ? 'कांच (ग्लास)' : 'Glass',
      value: glassPackage || (isHi ? 'मानक ग्लास' : 'Standard Glass'),
      sub: glassHint,
    },
    {
      label: isHi ? 'बनावट और खुलने का तरीका' : 'Layout & Opening',
      value: layoutPrimary,
      sub: layoutSecondary,
    },
    {
      label: isHi ? 'जाली और हार्डवेयर' : 'Mesh & Hardware',
      value: meshPrimary,
      sub: meshSecondary,
    },
  ];

  // Sill and profile thickness
  const outerWallThick = 9;
  const sashBorderThick = 8;
  const innerW = frameW - outerWallThick * 2;
  const innerH = frameH - outerWallThick * 2;
  const innerX = frameX + outerWallThick;
  const innerY = frameY + outerWallThick;

  // Zoom handlers
  const handleZoomIn = () => {
    setZoomLevel((prev) => Math.min(1.6, Math.round((prev + 0.15) * 100) / 100));
  };

  const handleZoomOut = () => {
    setZoomLevel((prev) => Math.max(0.65, Math.round((prev - 0.15) * 100) / 100));
  };

  const handleResetView = () => {
    setZoomLevel(1);
    setShowDimensions(true);
    setShowLabels(true);
  };

  return (
    <div className="bg-white rounded-xl shadow-md border border-slate-200 p-5 flex flex-col gap-4">
      {/* Interactive Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-blue-100 text-blue-700">
            <Ruler className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 tracking-tight">Design Preview</h3>
            <p className="text-xs text-slate-500 font-medium">
              {hasCompleteDimensions
                ? `Opening Size: ${widthDimLabel} × ${heightDimLabel} (${wMm} × ${hMm} mm)`
                : hasValidWidth || hasValidHeight
                ? `Opening Size: ${hasValidWidth ? `${widthDimLabel} (${wMm} mm)` : '—'} × ${hasValidHeight ? `${heightDimLabel} (${hMm} mm)` : '—'}`
                : 'Enter width and height to calculate opening dimensions'}
            </p>
          </div>
        </div>

        {/* Interactive Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Show/Hide Dimensions Button */}
          <button
            onClick={() => setShowDimensions(!showDimensions)}
            className={`h-8 px-2.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all border ${
              showDimensions
                ? 'bg-blue-50 border-blue-300 text-blue-700 shadow-2xs'
                : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
            }`}
            title="Toggle Overall and Panel Dimensions"
            type="button"
          >
            <Ruler className="w-3.5 h-3.5" />
            <span>{showDimensions ? 'Dimensions: ON' : 'Dimensions: OFF'}</span>
          </button>

          {/* Show/Hide Panel Labels Button */}
          <button
            onClick={() => setShowLabels(!showLabels)}
            className={`h-8 px-2.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all border ${
              showLabels
                ? 'bg-blue-50 border-blue-300 text-blue-700 shadow-2xs'
                : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
            }`}
            title="Toggle Panel SASH Labels"
            type="button"
          >
            <Tag className="w-3.5 h-3.5" />
            <span>{showLabels ? 'Labels: ON' : 'Labels: OFF'}</span>
          </button>

          {/* Zoom In & Zoom Out Controls */}
          <div className="inline-flex items-center rounded-lg bg-white border border-slate-200 shadow-2xs p-0.5">
            <button
              onClick={handleZoomOut}
              disabled={zoomLevel <= 0.65}
              className="p-1.5 rounded text-slate-600 hover:text-blue-700 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition-colors"
              title="Zoom Out"
              type="button"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[11px] font-bold text-slate-700 px-2 min-w-11 text-center select-none">
              {Math.round(zoomLevel * 100)}%
            </span>
            <button
              onClick={handleZoomIn}
              disabled={zoomLevel >= 1.6}
              className="p-1.5 rounded text-slate-600 hover:text-blue-700 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition-colors"
              title="Zoom In"
              type="button"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Reset View Button */}
          <button
            onClick={handleResetView}
            className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-blue-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs"
            title="Reset Zoom and Re-enable All Annotations"
            type="button"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Full Elevation SVG */}
      <div className="relative w-full min-h-56 bg-slate-50/70 dark:bg-slate-950/70 rounded-xl p-2.5 sm:p-3.5 flex items-center justify-center overflow-hidden border border-slate-200 dark:border-slate-800">
          {/* Technical CAD Blueprint Grid Background */}
          <div className="absolute inset-0 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:16px_16px] opacity-55 dark:opacity-35 pointer-events-none"></div>

          {/* Main Dynamic Parametric SVG Viewport */}
          <svg
            className="w-full h-auto max-h-[340px] drop-shadow-sm select-none transition-transform duration-150"
            style={{ transform: `scale(${zoomLevel})` }}
            viewBox={`0 0 560 ${svgHeight}`}
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              {/* Profile Gradient - White */}
              <linearGradient id="profileWhite" x1="0%" x2="100%" y1="0%" y2="100%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="100%" stopColor="#f1f5f9" />
              </linearGradient>

              {/* Profile Gradient - Wooden Golden Oak */}
              <linearGradient id="profileWood" x1="0%" x2="100%" y1="0%" y2="100%">
                <stop offset="0%" stopColor="#b45309" />
                <stop offset="50%" stopColor="#92400e" />
                <stop offset="100%" stopColor="#78350f" />
              </linearGradient>

              {/* Profile Gradient - Anthracite Grey */}
              <linearGradient id="profileGrey" x1="0%" x2="100%" y1="0%" y2="100%">
                <stop offset="0%" stopColor="#475569" />
                <stop offset="100%" stopColor="#1e293b" />
              </linearGradient>

              {/* Glass Gradient - Clear Toughened */}
              <linearGradient id="glassClear" x1="0%" x2="100%" y1="0%" y2="100%">
                <stop offset="0%" stopColor="#dce9ff" stopOpacity="0.75" />
                <stop offset="100%" stopColor="#b4c5ff" stopOpacity="0.5" />
              </linearGradient>

              {/* Glass Gradient - Frosted */}
              <linearGradient id="glassFrosted" x1="0%" x2="100%" y1="0%" y2="100%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#e2e8f0" stopOpacity="0.8" />
              </linearGradient>

              {/* Glass Gradient - Tinted Reflective */}
              <linearGradient id="glassTinted" x1="0%" x2="100%" y1="0%" y2="100%">
                <stop offset="0%" stopColor="#64748b" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#334155" stopOpacity="0.9" />
              </linearGradient>

              {/* SS304 Mosquito Mesh Pattern */}
              <pattern id="meshPattern" width="4" height="4" patternUnits="userSpaceOnUse">
                <line x1="0" y1="2" x2="4" y2="2" stroke="#64748b" strokeWidth="0.6" opacity="0.6" />
                <line x1="2" y1="0" x2="2" y2="4" stroke="#64748b" strokeWidth="0.6" opacity="0.6" />
              </pattern>

              {/* Arrow Markers for CAD Dimension Lines */}
              <marker id="cadArrowEnd" markerHeight="6" markerWidth="6" orient="auto" refX="3" refY="3">
                <polygon fill="#004ac6" points="0 0, 6 3, 0 6" />
              </marker>
              <marker id="cadArrowStart" markerHeight="6" markerWidth="6" orient="auto-start-reverse" refX="3" refY="3">
                <polygon fill="#004ac6" points="0 0, 6 3, 0 6" />
              </marker>

              {/* Mini Arrow for Panel Dimensions */}
              <marker id="panelArrowEnd" markerHeight="4" markerWidth="4" orient="auto" refX="2" refY="2">
                <polygon fill="#006242" points="0 0, 4 2, 0 4" />
              </marker>
              <marker id="panelArrowStart" markerHeight="4" markerWidth="4" orient="auto-start-reverse" refX="2" refY="2">
                <polygon fill="#006242" points="0 0, 4 2, 0 4" />
              </marker>
            </defs>

            {/* 1. TOP OVERALL WIDTH DIMENSION ANNOTATION */}
            {showDimensions && (
              <g id="topOverallDimension">
                <line
                  x1={frameX}
                  y1={frameY - 32}
                  x2={frameX + frameW}
                  y2={frameY - 32}
                  stroke="#004ac6"
                  strokeWidth="1.5"
                  markerEnd="url(#cadArrowEnd)"
                  markerStart="url(#cadArrowStart)"
                />
                {/* Extension ticks */}
                <line x1={frameX} y1={frameY - 40} x2={frameX} y2={frameY - 6} stroke="#94a3b8" strokeWidth="1" />
                <line
                  x1={frameX + frameW}
                  y1={frameY - 40}
                  x2={frameX + frameW}
                  y2={frameY - 6}
                  stroke="#94a3b8"
                  strokeWidth="1"
                />
                {/* Overall Width Label pill */}
                {(() => {
                  const wPillW = hasValidWidth ? Math.max(130, overallWidthBadgeText.length * 7.2 + 18) : 66;
                  return (
                    <>
                      <rect
                        x={frameX + frameW / 2 - wPillW / 2}
                        y={frameY - 44}
                        width={wPillW}
                        height="22"
                        rx="4"
                        fill="#ffffff"
                        stroke="#004ac6"
                        strokeWidth="1.2"
                      />
                      <text
                        x={frameX + frameW / 2}
                        y={frameY - 29}
                        fill="#004ac6"
                        fontFamily="JetBrains Mono"
                        fontSize="11"
                        fontWeight="bold"
                        textAnchor="middle"
                      >
                        {overallWidthBadgeText}
                      </text>
                    </>
                  );
                })()}
              </g>
            )}

            {/* 2. INDIVIDUAL PANEL WIDTH DIMENSION ANNOTATIONS */}
            {showDimensions && hasValidWidth && (effectivePanels >= 2 || isFrench || isBifold) && !isFixed && !isLouverVent && (
              <g id="individualPanelDimensions">
                {(() => {
                  const numPanels = isBifold ? 3 : isFrench ? 2 : effectivePanels;
                  const panelInches = (safeW / numPanels).toFixed(1);
                  const panelMm = Math.round((safeW / numPanels) * 25.4);
                  const panelSpanSvg = frameW / numPanels;

                  return Array.from({ length: numPanels }).map((_, pIdx) => {
                    const pStartX = frameX + pIdx * panelSpanSvg;
                    const pEndX = pStartX + panelSpanSvg;
                    const pMidX = (pStartX + pEndX) / 2;
                    const pY = frameY - 12;
                    // Reserve >= 18px horizontal clearance so arrows & bracket ticks never touch the dimension badge
                    const maxPillW = Math.max(24, panelSpanSvg - 18);
                    const dropPrefix = numPanels >= 4;
                    const candidates = dropPrefix
                      ? [
                          `${panelInches}" (${panelMm} mm)`,
                          `${panelInches}" (${panelMm})`,
                          `${panelInches}"`,
                          `P${pIdx + 1}`,
                        ]
                      : [
                          `P${pIdx + 1}: ${panelInches}" (${panelMm} mm)`,
                          `P${pIdx + 1}: ${panelInches}" (${panelMm})`,
                          `P${pIdx + 1}: ${panelInches}"`,
                          `P${pIdx + 1}`,
                        ];
                    const compactPanelLabel =
                      candidates.find((lbl) => lbl.length * 4.8 + 10 <= maxPillW) ||
                      candidates[candidates.length - 1];
                    const pillW = Math.min(maxPillW, Math.max(24, compactPanelLabel.length * 4.8 + 10));

                    return (
                      <g key={pIdx}>
                        {/* Panel width dimension segment */}
                        <line
                          x1={pStartX + 3}
                          y1={pY}
                          x2={pEndX - 3}
                          y2={pY}
                          stroke="#006242"
                          strokeWidth="1.2"
                          markerEnd="url(#panelArrowEnd)"
                          markerStart="url(#panelArrowStart)"
                        />
                        <line x1={pStartX} y1={pY - 4} x2={pStartX} y2={pY + 4} stroke="#006242" strokeWidth="1" />
                        <line x1={pEndX} y1={pY - 4} x2={pEndX} y2={pY + 4} stroke="#006242" strokeWidth="1" />

                        {/* Individual Panel Width Label badge */}
                        <rect
                          x={pMidX - pillW / 2}
                          y={pY - 8.5}
                          width={pillW}
                          height="17"
                          rx="3.5"
                          fill="#ffffff"
                          stroke="#a7f3d0"
                          strokeWidth="1"
                        />
                        <text
                          x={pMidX}
                          y={pY + 3}
                          fill="#006242"
                          fontFamily="Inter, sans-serif"
                          fontSize={pillW < 60 ? '7.5' : '8'}
                          fontWeight="600"
                          textAnchor="middle"
                        >
                          {compactPanelLabel}
                        </text>
                      </g>
                    );
                  });
                })()}
              </g>
            )}

            {/* 3. LEFT OVERALL HEIGHT DIMENSION ANNOTATION */}
            {showDimensions && (
              <g id="leftOverallDimension">
                <line
                  x1={frameX - 25}
                  y1={frameY}
                  x2={frameX - 25}
                  y2={frameY + frameH}
                  stroke="#004ac6"
                  strokeWidth="1.5"
                  markerEnd="url(#cadArrowEnd)"
                  markerStart="url(#cadArrowStart)"
                />
                {/* Extension ticks */}
                <line x1={frameX - 35} y1={frameY} x2={frameX - 6} y2={frameY} stroke="#94a3b8" strokeWidth="1" />
                <line
                  x1={frameX - 35}
                  y1={frameY + frameH}
                  x2={frameX - 6}
                  y2={frameY + frameH}
                  stroke="#94a3b8"
                  strokeWidth="1"
                />
                {/* Rotated label pill sized dynamically to prevent text clipping */}
                {(() => {
                  const hText = overallHeightBadgeText;
                  const hPillLen = hasValidHeight
                    ? Math.max(118, Math.min(frameH - 8, hText.length * 6.8 + 18))
                    : 64;
                  const hFontSize = hText.length * 6.8 + 12 > hPillLen ? '9.5' : '10.5';
                  return (
                    <>
                      <rect
                        x={frameX - 36}
                        y={frameY + frameH / 2 - hPillLen / 2}
                        width="22"
                        height={hPillLen}
                        rx="4"
                        fill="#ffffff"
                        stroke="#004ac6"
                        strokeWidth="1.2"
                      />
                      <text
                        x={frameX - 25}
                        y={frameY + frameH / 2 + 3.5}
                        transform={`rotate(-90 ${frameX - 25} ${frameY + frameH / 2})`}
                        fill="#004ac6"
                        fontFamily="JetBrains Mono"
                        fontSize={hFontSize}
                        fontWeight="bold"
                        textAnchor="middle"
                      >
                        {hText}
                      </text>
                    </>
                  );
                })()}
              </g>
            )}

            {/* OUTER UPVC MAIN FRAME (Welded Multi-Chamber Outer Box) */}
            <rect
              x={frameX}
              y={frameY}
              width={frameW}
              height={frameH}
              rx="3"
              fill={profileFill}
              stroke={profileBorder}
              strokeWidth="2.5"
            />
            <rect
              x={innerX}
              y={innerY}
              width={innerW}
              height={innerH}
              rx="2"
              fill={innerFrameFill}
              stroke="#cbd5e1"
              strokeWidth="1.2"
            />

            {/* PRODUCT-SPECIFIC INTERNAL ELEVATION DRAWING */}

            {/* 1. SLIDING WINDOWS & DOORS (2-TRACK, 3-TRACK, 4-TRACK, 2..8 SASHES, CUSTOM SASH TYPES) */}
            {isSliding && !isCombination && (
              <g id="slidingSashes">
                {Array.from({ length: effectivePanels }).map((_, idx) => {
                  const sashOverlap = effectivePanels >= 6 ? 7 : 12;
                  const individualW = (innerW + sashOverlap * (effectivePanels - 1)) / effectivePanels;
                  const sashX = innerX + idx * (individualW - sashOverlap);
                  const sashY = innerY + 3;
                  const sashH = innerH - 6;

                  const sashType = resolvedSlidingSashes[idx] || 'glass';
                  const isLastPanelMesh = sashType === 'mesh';
                  const isActiveSliding = sashType === 'glass' || sashType === 'mesh';
                  const isSelectedPanel = selectedPanelIndex === idx;

                  return (
                    <g
                      key={idx}
                      id={`sash-${idx}`}
                      onClick={onSelectPanel ? () => onSelectPanel(idx) : undefined}
                      className={onSelectPanel ? 'cursor-pointer' : undefined}
                    >
                      {/* Sash Profile Outer */}
                      <rect
                        x={sashX}
                        y={sashY}
                        width={individualW}
                        height={sashH}
                        rx="2"
                        fill={isLastPanelMesh ? '#f1f5f9' : profileFill}
                        stroke={isSelectedPanel ? '#2563eb' : isActiveSliding ? '#475569' : profileBorder}
                        strokeWidth={isSelectedPanel ? '2.5' : '1.6'}
                      />
                      {/* Glass or Mesh fill */}
                      <rect
                        x={sashX + sashBorderThick}
                        y={sashY + sashBorderThick}
                        width={individualW - sashBorderThick * 2}
                        height={sashH - sashBorderThick * 2}
                        rx="1"
                        fill={isLastPanelMesh ? 'url(#meshPattern)' : glassFill}
                        stroke={isLastPanelMesh ? '#94a3b8' : '#93c5fd'}
                        strokeWidth="0.9"
                      />

                      {/* Glass reflection highlight streaks */}
                      {!isLastPanelMesh && !isFrosted && (
                        <>
                          <line
                            x1={sashX + 16}
                            y1={sashY + 16}
                            x2={sashX + Math.min(individualW - 20, 44)}
                            y2={sashY + Math.min(sashH - 20, 44)}
                            stroke="#ffffff"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            opacity="0.45"
                          />
                          <line
                            x1={sashX + 24}
                            y1={sashY + 16}
                            x2={sashX + Math.min(individualW - 20, 38)}
                            y2={sashY + Math.min(sashH - 20, 30)}
                            stroke="#ffffff"
                            strokeWidth="1"
                            strokeLinecap="round"
                            opacity="0.3"
                          />
                        </>
                      )}

                      {/* Roller Wheel indicators at sash bottom */}
                      {hasRollers && (
                        <g>
                          <circle cx={sashX + 16} cy={sashY + sashH - 4} r="2.5" fill="#d97706" />
                          <circle cx={sashX + individualW - 16} cy={sashY + sashH - 4} r="2.5" fill="#d97706" />
                        </g>
                      )}

                      {/* Crescent Lock on Meeting Stile */}
                      {hasLock && idx === 0 && (
                        <g transform={`translate(${sashX + individualW - 5}, ${sashY + sashH / 2 - 14})`}>
                          <rect width="8" height="28" rx="2" fill="#004ac6" />
                          <circle cx="4" cy="14" r="2" fill="#ffffff" />
                        </g>
                      )}

                      {/* Door handle for Sliding Doors */}
                      {isDoor && idx === (openingDirection === 'slide-right' ? 0 : 1) && (
                        <g transform={`translate(${sashX + (openingDirection === 'slide-right' ? individualW - 10 : 6)}, ${sashY + sashH / 2 - 22})`}>
                          <rect width="5" height="44" rx="2.5" fill="#0b1c30" stroke="#cbd5e1" strokeWidth="0.8" />
                          <circle cx="2.5" cy="14" r="1.5" fill="#ffffff" />
                        </g>
                      )}

                      {/* Clean flat directional arrow overlaid on glass in a subtle dark translucent capsule */}
                      {isActiveSliding && (() => {
                        const sashDir = resolvedSlidingDirections[idx] || 'left';
                        const arrowW = Math.min(36, Math.max(20, individualW - sashBorderThick * 2 - 6));
                        const dirLabel =
                          sashDir === 'right'
                            ? 'Slide Right'
                            : sashDir === 'bi'
                            ? 'Bi-Parting'
                            : 'Slide Left';
                        return (
                        <g
                          transform={`translate(${sashX + individualW / 2 - arrowW / 2}, ${sashY + sashH - 28})`}
                          data-slide-dir={sashDir}
                        >
                          <title>{dirLabel}</title>
                          <rect width={arrowW} height="16" rx="8" fill="#0f172a" fillOpacity="0.56" />
                          {sashDir === 'right' ? (
                            <>
                              <line x1={arrowW / 2 - 7} y1="8" x2={arrowW / 2 + 7} y2="8" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" />
                              <polyline points={`${arrowW / 2 + 3},4.8 ${arrowW / 2 + 7},8 ${arrowW / 2 + 3},11.2`} fill="none" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                            </>
                          ) : sashDir === 'bi' ? (
                            <>
                              <line x1={arrowW / 2 - 7} y1="8" x2={arrowW / 2 + 7} y2="8" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
                              <polyline points={`${arrowW / 2 - 3.5},5 ${arrowW / 2 - 7},8 ${arrowW / 2 - 3.5},11`} fill="none" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                              <polyline points={`${arrowW / 2 + 3.5},5 ${arrowW / 2 + 7},8 ${arrowW / 2 + 3.5},11`} fill="none" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                            </>
                          ) : (
                            <>
                              <line x1={arrowW / 2 - 7} y1="8" x2={arrowW / 2 + 7} y2="8" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" />
                              <polyline points={`${arrowW / 2 - 3},4.8 ${arrowW / 2 - 7},8 ${arrowW / 2 - 3},11.2`} fill="none" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                            </>
                          )}
                        </g>
                        );
                      })()}
                    </g>
                  );
                })}

                {/* Overlay Sash Label Badges rendered AFTER all sashes so adjacent sashes never clip text */}
                {showLabels &&
                  Array.from({ length: effectivePanels }).map((_, idx) => {
                    const sashOverlap = effectivePanels >= 6 ? 7 : 12;
                    const individualW = (innerW + sashOverlap * (effectivePanels - 1)) / effectivePanels;
                    const sashX = innerX + idx * (individualW - sashOverlap);
                    const sashY = innerY + 3;
                    const sashH = innerH - 6;
                    const sashType = resolvedSlidingSashes[idx] || 'glass';
                    const isLastPanelMesh = sashType === 'mesh';
                    const isActiveSliding = sashType === 'glass' || sashType === 'mesh';

                    const panelStep = individualW - sashOverlap;
                    const needsStagger = panelStep < 68;
                    const badgeW = Math.min(92, Math.max(26, needsStagger ? individualW - 4 : panelStep - 8));
                    const isMicro = badgeW < 38;
                    const isUltraCompact = badgeW < 58;
                    const isCompact = badgeW < 78;
                    const sashId = `SASH 0${idx + 1}`;
                    const sashLabelText = isMicro
                      ? isLastPanelMesh
                        ? `S${idx + 1}•M`
                        : `S${idx + 1}`
                      : isLastPanelMesh
                      ? isCompact
                        ? 'MESH'
                        : 'SS 304 MESH'
                      : isUltraCompact
                      ? `S${idx + 1}`
                      : isActiveSliding
                      ? isCompact
                        ? `S${idx + 1} Active`
                        : `${sashId} (Active)`
                      : isCompact
                      ? `S${idx + 1} Fixed`
                      : `${sashId} (Fixed)`;

                    // Keep all cards aligned on one clean horizontal baseline whenever panels fit side-by-side;
                    // only stagger vertically as a fallback on narrow multi-panel frames.
                    const staggerY = !needsStagger
                      ? 0
                      : effectivePanels >= 5
                      ? idx % 3 === 0
                        ? -26
                        : idx % 3 === 1
                        ? -4
                        : 18
                      : idx % 2 === 0
                      ? 14
                      : -18;
                    const baseTop = sashY + Math.max(10, (sashH - 36) / 2 - 20);
                    const maxBadgeTop = sashY + sashH - 32 - 38;
                    const safeBadgeTop = Math.max(
                      sashY + 6,
                      Math.min(maxBadgeTop, baseTop + staggerY)
                    );
                    const trackNumber = Math.min(effectiveTracks, Math.floor((idx * effectiveTracks) / effectivePanels) + 1);
                    const isSelectedPanel = selectedPanelIndex === idx;

                    return (
                      <g
                        key={`lbl-${idx}`}
                        transform={`translate(${sashX + individualW / 2 - badgeW / 2}, ${safeBadgeTop})`}
                        onClick={onSelectPanel ? () => onSelectPanel(idx) : undefined}
                        className={onSelectPanel ? 'cursor-pointer' : undefined}
                      >
                        <rect
                          width={badgeW}
                          height="38"
                          rx="6"
                          fill={isSelectedPanel ? '#eff6ff' : '#ffffff'}
                          fillOpacity="0.96"
                          stroke={isSelectedPanel ? '#2563eb' : '#cbd5e1'}
                          strokeWidth={isSelectedPanel ? '1.8' : '1'}
                        />
                        <text
                          x={badgeW / 2}
                          y="13.5"
                          fill={isSelectedPanel ? '#1d4ed8' : isActiveSliding ? '#0f172a' : '#334155'}
                          fontFamily="Inter, sans-serif"
                          fontSize={isMicro ? '7.5' : isUltraCompact ? '8.5' : isCompact ? '8.5' : '9'}
                          fontWeight="700"
                          textAnchor="middle"
                        >
                          {sashLabelText}
                        </text>
                        <text
                          x={badgeW / 2}
                          y="24.5"
                          fill="#64748b"
                          fontFamily="Inter, sans-serif"
                          fontSize={isMicro ? '6.5' : isUltraCompact ? '7' : isCompact ? '7.5' : '7.8'}
                          textAnchor="middle"
                        >
                          {hasValidWidth
                            ? isCompact
                              ? `${(safeW / effectivePanels).toFixed(0)}"`
                              : `W: ${(safeW / effectivePanels).toFixed(1)}" • ${isLastPanelMesh ? 'SS304' : 'Glass'}`
                            : isLastPanelMesh
                            ? isMicro
                              ? 'Mesh'
                              : isUltraCompact
                              ? 'SS304'
                              : 'SS304 Mesh'
                            : isMicro
                            ? isActiveSliding
                              ? 'Gls'
                              : 'Fix'
                            : isUltraCompact
                            ? isActiveSliding
                              ? 'Glass'
                              : 'Fixed'
                            : 'Glass'}
                        </text>
                        <text
                          x={badgeW / 2}
                          y="33.5"
                          fill="#475569"
                          fontFamily="Inter, sans-serif"
                          fontSize={isMicro ? '6.5' : '7'}
                          fontWeight="600"
                          textAnchor="middle"
                        >
                          T#{trackNumber}
                        </text>
                      </g>
                    );
                  })}
              </g>
            )}

            {/* 2. CASEMENT OPENABLE WINDOW (1 OR 2 PANELS) OR OPEN DOOR WITH HINGE INDICATORS */}
            {(isCasement || typologyId === 'casement-door' || isTopHung) && !isFrench && !isTiltTurn && (
              <g id="casementSash">
                {!isTopHung && !isDoor && effectivePanels >= 2 ? (
                  <>
                    {/* 2-Panel Double Casement: Left & Right Outward Sashes + Center Mullion */}
                    {(() => {
                      const mullionW = 8;
                      const sashGap = 3;
                      const panelW = (innerW - sashGap * 2 - mullionW) / 2;
                      const leftSashX = innerX + sashGap;
                      const rightSashX = leftSashX + panelW + mullionW;
                      const sashY = innerY + 4;
                      const sashH = innerH - 8;
                      const glassW = Math.max(12, panelW - sashBorderThick * 2);
                      const glassH = Math.max(20, sashH - sashBorderThick * 2);
                      return (
                        <>
                          {/* Left Casement Panel (Hinges Left, Opens Outward) */}
                          <rect x={leftSashX} y={sashY} width={panelW} height={sashH} rx="2" fill={profileFill} stroke="#004ac6" strokeWidth="2.2" />
                          <rect x={leftSashX + sashBorderThick} y={sashY + sashBorderThick} width={glassW} height={glassH} rx="1" fill={glassFill} stroke="#2563eb" strokeWidth="1" />
                          <line x1={leftSashX + 6} y1={sashY + 6} x2={leftSashX + panelW - 6} y2={sashY + sashH / 2} stroke="#004ac6" strokeWidth="1.8" strokeDasharray="4 3" />
                          <line x1={leftSashX + 6} y1={sashY + sashH - 6} x2={leftSashX + panelW - 6} y2={sashY + sashH / 2} stroke="#004ac6" strokeWidth="1.8" strokeDasharray="4 3" />
                          <rect x={innerX + 1} y={sashY + 22} width="5" height="22" rx="1.5" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />
                          <rect x={innerX + 1} y={sashY + sashH - 44} width="5" height="22" rx="1.5" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />
                          <rect x={leftSashX + panelW - 9} y={sashY + sashH / 2 - 14} width="5" height="28" rx="1.5" fill="#0b1c30" stroke="#cbd5e1" strokeWidth="0.8" />

                          {/* Center Vertical Mullion */}
                          <rect x={leftSashX + panelW} y={innerY} width={mullionW} height={innerH} fill={profileFill} stroke={profileBorder} strokeWidth="1.5" />

                          {/* Right Casement Panel (Hinges Right, Opens Outward) */}
                          <rect x={rightSashX} y={sashY} width={panelW} height={sashH} rx="2" fill={profileFill} stroke="#004ac6" strokeWidth="2.2" />
                          <rect x={rightSashX + sashBorderThick} y={sashY + sashBorderThick} width={glassW} height={glassH} rx="1" fill={glassFill} stroke="#2563eb" strokeWidth="1" />
                          <line x1={rightSashX + panelW - 6} y1={sashY + 6} x2={rightSashX + 6} y2={sashY + sashH / 2} stroke="#004ac6" strokeWidth="1.8" strokeDasharray="4 3" />
                          <line x1={rightSashX + panelW - 6} y1={sashY + sashH - 6} x2={rightSashX + 6} y2={sashY + sashH / 2} stroke="#004ac6" strokeWidth="1.8" strokeDasharray="4 3" />
                          <rect x={innerX + innerW - 6} y={sashY + 22} width="5" height="22" rx="1.5" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />
                          <rect x={innerX + innerW - 6} y={sashY + sashH - 44} width="5" height="22" rx="1.5" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />
                          <rect x={rightSashX + 4} y={sashY + sashH / 2 - 14} width="5" height="28" rx="1.5" fill="#0b1c30" stroke="#cbd5e1" strokeWidth="0.8" />
                        </>
                      );
                    })()}

                    {showLabels && (
                      <g transform={`translate(${innerX + innerW / 2 - 60}, ${innerY + innerH / 2 - 20})`}>
                        <rect width="120" height="40" rx="5" fill="#ffffff" fillOpacity="0.96" stroke="#004ac6" strokeWidth="1.5" />
                        <text x="60" y="16" fill="#004ac6" fontFamily="Inter" fontSize="9.5" fontWeight="bold" textAnchor="middle">
                          DOUBLE CASEMENT
                        </text>
                        <text x="60" y="29" fill="#565e74" fontFamily="JetBrains Mono" fontSize="8" textAnchor="middle">
                          2 Panels • Dual Swing
                        </text>
                      </g>
                    )}
                  </>
                ) : (
                  <>
                <rect
                  x={innerX + 4}
                  y={innerY + 4}
                  width={innerW - 8}
                  height={innerH - 8}
                  rx="2"
                  fill={profileFill}
                  stroke="#004ac6"
                  strokeWidth="2.5"
                />
                <rect
                  x={innerX + 4 + sashBorderThick}
                  y={innerY + 4 + sashBorderThick}
                  width={innerW - 8 - sashBorderThick * 2}
                  height={innerH - 8 - sashBorderThick * 2}
                  rx="1"
                  fill={glassFill}
                  stroke="#2563eb"
                  strokeWidth="1"
                />

                {/* ISO Fenestration Swing Indicators (Dashed) */}
                {isTopHung ? (
                  // Top hung awning indicator pointing downward to bottom latch
                  <>
                    <line x1={innerX + 8} y1={innerY + 8} x2={innerX + innerW / 2} y2={innerY + innerH - 8} stroke="#004ac6" strokeWidth="2" strokeDasharray="5 3" />
                    <line x1={innerX + innerW - 8} y1={innerY + 8} x2={innerX + innerW / 2} y2={innerY + innerH - 8} stroke="#004ac6" strokeWidth="2" strokeDasharray="5 3" />
                    {/* Top hinges */}
                    <rect x={innerX + 24} y={innerY + 2} width="22" height="4" rx="1.5" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />
                    <rect x={innerX + innerW - 46} y={innerY + 2} width="22" height="4" rx="1.5" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />
                    {/* Bottom Handle */}
                    <rect x={innerX + innerW / 2 - 12} y={innerY + innerH - 12} width="24" height="6" rx="2" fill="#0b1c30" stroke="#cbd5e1" strokeWidth="0.8" />
                  </>
                ) : openingDirection === 'swing-left' ? (
                  // Hinges on right, swing apex pointing left to handle
                  <>
                    <line x1={innerX + innerW - 8} y1={innerY + 6} x2={innerX + 8} y2={innerY + innerH / 2} stroke="#004ac6" strokeWidth="2" strokeDasharray="5 3" />
                    <line x1={innerX + innerW - 8} y1={innerY + innerH - 6} x2={innerX + 8} y2={innerY + innerH / 2} stroke="#004ac6" strokeWidth="2" strokeDasharray="5 3" />
                    {/* Butt Hinges on Right Stile */}
                    <rect x={innerX + innerW - 6} y={innerY + 24} width="5" height="24" rx="2" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />
                    <rect x={innerX + innerW - 6} y={innerY + innerH - 48} width="5" height="24" rx="2" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />
                    {/* Handle on Left */}
                    <g transform={`translate(${innerX + 8}, ${innerY + innerH / 2 - 16})`}>
                      <rect width="6" height="32" rx="2" fill="#0b1c30" stroke="#cbd5e1" strokeWidth="1" />
                      <circle cx="3" cy="10" r="1.5" fill="#ffffff" />
                    </g>
                  </>
                ) : (
                  // Default: Hinges on left, swing apex pointing right to handle
                  <>
                    <line x1={innerX + 8} y1={innerY + 6} x2={innerX + innerW - 8} y2={innerY + innerH / 2} stroke="#004ac6" strokeWidth="2" strokeDasharray="5 3" />
                    <line x1={innerX + 8} y1={innerY + innerH - 6} x2={innerX + innerW - 8} y2={innerY + innerH / 2} stroke="#004ac6" strokeWidth="2" strokeDasharray="5 3" />
                    {/* Butt Hinges on Left Stile */}
                    <rect x={innerX + 1} y={innerY + 24} width="5" height="24" rx="2" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />
                    <rect x={innerX + 1} y={innerY + innerH - 48} width="5" height="24" rx="2" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />
                    {/* Handle on Right */}
                    <g transform={`translate(${innerX + innerW - 14}, ${innerY + innerH / 2 - 16})`}>
                      <rect width="6" height="32" rx="2" fill="#0b1c30" stroke="#cbd5e1" strokeWidth="1" />
                      <circle cx="3" cy="10" r="1.5" fill="#ffffff" />
                    </g>
                  </>
                )}

                {/* Casement Status Badge */}
                {showLabels && (
                  <g transform={`translate(${innerX + innerW / 2 - 55}, ${innerY + innerH / 2 - 20})`}>
                    <rect width="110" height="40" rx="5" fill="#ffffff" fillOpacity="0.95" stroke="#004ac6" strokeWidth="1.5" />
                    <text x="55" y="16" fill="#004ac6" fontFamily="Inter" fontSize="10" fontWeight="bold" textAnchor="middle">
                      {isTopHung ? 'TOP HUNG AWNING' : 'CASEMENT OPENABLE'}
                    </text>
                    <text x="55" y="29" fill="#565e74" fontFamily="JetBrains Mono" fontSize="8.5" textAnchor="middle">
                      {isTopHung ? 'Top Axis Outward' : openingDirection === 'swing-left' ? 'Hinge Right • Open Left' : 'Hinge Left • Open Right'}
                    </text>
                  </g>
                )}
                  </>
                )}
              </g>
            )}

            {/* 3. TILT AND TURN WINDOW WITH DUAL ACTION INDICATORS */}
            {isTiltTurn && (
              <g id="tiltTurnSash">
                <rect
                  x={innerX + 4}
                  y={innerY + 4}
                  width={innerW - 8}
                  height={innerH - 8}
                  rx="2"
                  fill={profileFill}
                  stroke="#004ac6"
                  strokeWidth="2.5"
                />
                <rect
                  x={innerX + 4 + sashBorderThick}
                  y={innerY + 4 + sashBorderThick}
                  width={innerW - 8 - sashBorderThick * 2}
                  height={innerH - 8 - sashBorderThick * 2}
                  rx="1"
                  fill={glassFill}
                  stroke="#2563eb"
                  strokeWidth="1"
                />

                {/* Dual Axis Swing Lines: Side Swing + Bottom Tilt V */}
                <line x1={innerX + 6} y1={innerY + 6} x2={innerX + innerW - 10} y2={innerY + innerH / 2} stroke="#004ac6" strokeWidth="1.8" strokeDasharray="4 3" />
                <line x1={innerX + 6} y1={innerY + innerH - 6} x2={innerX + innerW - 10} y2={innerY + innerH / 2} stroke="#004ac6" strokeWidth="1.8" strokeDasharray="4 3" />
                <line x1={innerX + 8} y1={innerY + innerH - 8} x2={innerX + innerW / 2} y2={innerY + 8} stroke="#006242" strokeWidth="1.8" strokeDasharray="4 2" />
                <line x1={innerX + innerW - 8} y1={innerY + innerH - 8} x2={innerX + innerW / 2} y2={innerY + 8} stroke="#006242" strokeWidth="1.8" strokeDasharray="4 2" />

                {/* Hinges & Dual-Action Espag Handle */}
                <rect x={innerX + 1} y={innerY + 20} width="5" height="24" rx="2" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />
                <rect x={innerX + 1} y={innerY + innerH - 44} width="5" height="24" rx="2" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />

                <g transform={`translate(${innerX + innerW - 14}, ${innerY + innerH / 2 - 16})`}>
                  <rect width="6" height="32" rx="2" fill="#0b1c30" stroke="#cbd5e1" strokeWidth="1" />
                  <circle cx="3" cy="10" r="1.5" fill="#ffffff" />
                </g>

                {showLabels && (
                  <g transform={`translate(${innerX + innerW / 2 - 55}, ${innerY + innerH / 2 - 20})`}>
                    <rect width="110" height="40" rx="5" fill="#ffffff" fillOpacity="0.95" stroke="#004ac6" strokeWidth="1.5" />
                    <text x="55" y="16" fill="#004ac6" fontFamily="Inter" fontSize="10" fontWeight="bold" textAnchor="middle">
                      TILT &amp; TURN SASH
                    </text>
                    <text x="55" y="29" fill="#006242" fontFamily="JetBrains Mono" fontSize="8.5" fontWeight="bold" textAnchor="middle">
                      Dual Action Mechanism
                    </text>
                  </g>
                )}
              </g>
            )}

            {/* 4. FIXED GLAZED FRAME / PARTITION */}
            {(isFixed || typologyId === 'fixed-glass-partition') && (
              <g id="fixedGlazed">
                <rect
                  x={innerX + 2}
                  y={innerY + 2}
                  width={innerW - 4}
                  height={innerH - 4}
                  rx="1"
                  fill={glassFill}
                  stroke="#2563eb"
                  strokeWidth="1.5"
                />

                {/* Center vertical mullion for partitions or large fixed frames */}
                {(typologyId === 'fixed-glass-partition' || safeW > 48) && (
                  <g>
                    <rect
                      x={innerX + innerW / 2 - 6}
                      y={innerY}
                      width="12"
                      height={innerH}
                      fill={profileFill}
                      stroke={profileBorder}
                      strokeWidth="1.5"
                    />
                  </g>
                )}

                {/* Picture Glass Diagonal Reflective Lines */}
                <line x1={innerX + 25} y1={innerY + 20} x2={innerX + innerW - 25} y2={innerY + innerH - 20} stroke="#cbd5e1" strokeWidth="1" strokeDasharray="5 5" opacity="0.6" />
                <line x1={innerX + innerW - 25} y1={innerY + 20} x2={innerX + 25} y2={innerY + innerH - 20} stroke="#cbd5e1" strokeWidth="1" strokeDasharray="5 5" opacity="0.6" />

                {showLabels && (
                  <g transform={`translate(${innerX + innerW / 2 - 45}, ${innerY + innerH / 2 - 16})`}>
                    <rect width="90" height="32" rx="4" fill="#ffffff" fillOpacity="0.92" stroke="#cbd5e1" strokeWidth="1" />
                    <text x="45" y="15" fill="#0b1c30" fontFamily="Inter" fontSize="10" fontWeight="bold" textAnchor="middle">
                      FIXED GLAZED
                    </text>
                    <text x="45" y="26" fill="#64748b" fontFamily="JetBrains Mono" fontSize="8" textAnchor="middle">
                      Picture Section
                    </text>
                  </g>
                )}
              </g>
            )}

            {/* 5. FRENCH DOUBLE DOOR WITH DUAL MEETING SWING INDICATORS */}
            {isFrench && (
              <g id="frenchDoorSashes">
                {/* Left Leaf */}
                <rect x={innerX + 2} y={innerY + 2} width={innerW / 2 - 3} height={innerH - 4} rx="2" fill={profileFill} stroke="#004ac6" strokeWidth="2" />
                <rect x={innerX + 2 + sashBorderThick} y={innerY + 2 + sashBorderThick} width={innerW / 2 - 3 - sashBorderThick * 2} height={innerH - 4 - sashBorderThick * 2} rx="1" fill={glassFill} stroke="#2563eb" strokeWidth="1" />
                {/* Left swing triangle pointing to center */}
                <line x1={innerX + 4} y1={innerY + 4} x2={innerX + innerW / 2 - 5} y2={innerY + innerH / 2} stroke="#004ac6" strokeWidth="1.5" strokeDasharray="3 3" />
                <line x1={innerX + 4} y1={innerY + innerH - 4} x2={innerX + innerW / 2 - 5} y2={innerY + innerH / 2} stroke="#004ac6" strokeWidth="1.5" strokeDasharray="3 3" />
                {/* Outer Left Hinges */}
                <rect x={innerX + 1} y={innerY + 24} width="4" height="24" rx="1.5" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />
                <rect x={innerX + 1} y={innerY + innerH - 48} width="4" height="24" rx="1.5" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />

                {/* Right Leaf */}
                <rect x={innerX + innerW / 2 + 1} y={innerY + 2} width={innerW / 2 - 3} height={innerH - 4} rx="2" fill={profileFill} stroke="#004ac6" strokeWidth="2" />
                <rect x={innerX + innerW / 2 + 1 + sashBorderThick} y={innerY + 2 + sashBorderThick} width={innerW / 2 - 3 - sashBorderThick * 2} height={innerH - 4 - sashBorderThick * 2} rx="1" fill={glassFill} stroke="#2563eb" strokeWidth="1" />
                {/* Right swing triangle pointing to center */}
                <line x1={innerX + innerW - 4} y1={innerY + 4} x2={innerX + innerW / 2 + 3} y2={innerY + innerH / 2} stroke="#004ac6" strokeWidth="1.5" strokeDasharray="3 3" />
                <line x1={innerX + innerW - 4} y1={innerY + innerH - 4} x2={innerX + innerW / 2 + 3} y2={innerY + innerH / 2} stroke="#004ac6" strokeWidth="1.5" strokeDasharray="3 3" />
                {/* Outer Right Hinges */}
                <rect x={innerX + innerW - 5} y={innerY + 24} width="4" height="24" rx="1.5" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />
                <rect x={innerX + innerW - 5} y={innerY + innerH - 48} width="4" height="24" rx="1.5" fill="#006242" stroke="#ffffff" strokeWidth="0.8" />

                {/* Meeting Stile and Twin Lever Handles */}
                <g transform={`translate(${innerX + innerW / 2 - 6}, ${innerY + innerH / 2 - 18})`}>
                  <rect x="0" y="0" width="4" height="36" rx="2" fill="#0b1c30" stroke="#cbd5e1" strokeWidth="0.8" />
                  <rect x="8" y="0" width="4" height="36" rx="2" fill="#0b1c30" stroke="#cbd5e1" strokeWidth="0.8" />
                  <circle cx="2" cy="12" r="1.5" fill="#ffffff" />
                  <circle cx="10" cy="12" r="1.5" fill="#ffffff" />
                </g>

                {showLabels && (
                  <g transform={`translate(${innerX + innerW / 2 - 50}, ${innerY + 30})`}>
                    <rect width="100" height="28" rx="4" fill="#ffffff" fillOpacity="0.94" stroke="#004ac6" strokeWidth="1.2" />
                    <text x="50" y="18" fill="#004ac6" fontFamily="Inter" fontSize="10" fontWeight="bold" textAnchor="middle">
                      FRENCH PAIR
                    </text>
                  </g>
                )}
              </g>
            )}

            {/* 6. FOLDING / BI-FOLD DOOR WITH ACCORDION INDICATORS */}
            {isBifold && (
              <g id="bifoldDoor">
                {Array.from({ length: 3 }).map((_, idx) => {
                  const leafW = (innerW - 6) / 3;
                  const leafX = innerX + 2 + idx * (leafW + 1);
                  return (
                    <g key={idx}>
                      <rect x={leafX} y={innerY + 2} width={leafW} height={innerH - 4} rx="2" fill={profileFill} stroke="#004ac6" strokeWidth="2" />
                      <rect x={leafX + 5} y={innerY + 7} width={leafW - 10} height={innerH - 14} rx="1" fill={glassFill} stroke="#2563eb" strokeWidth="1" />
                      {/* Accordion hinge folding zig-zag indicators */}
                      <path
                        d={`M ${leafX + 10} ${innerY + innerH / 2} L ${leafX + leafW / 2} ${innerY + innerH / 2 - (idx % 2 === 0 ? 15 : -15)} L ${leafX + leafW - 10} ${innerY + innerH / 2}`}
                        fill="none"
                        stroke="#004ac6"
                        strokeWidth="1.8"
                        strokeDasharray="3 3"
                      />
                    </g>
                  );
                })}
                {showLabels && (
                  <g transform={`translate(${innerX + innerW / 2 - 55}, ${innerY + innerH / 2 - 18})`}>
                    <rect width="110" height="36" rx="4" fill="#ffffff" fillOpacity="0.95" stroke="#004ac6" strokeWidth="1.2" />
                    <text x="55" y="16" fill="#004ac6" fontFamily="Inter" fontSize="9.5" fontWeight="bold" textAnchor="middle">
                      3-LEAF BI-FOLD
                    </text>
                    <text x="55" y="28" fill="#006242" fontFamily="JetBrains Mono" fontSize="8" textAnchor="middle">
                      Slide &amp; Fold Track
                    </text>
                  </g>
                )}
              </g>
            )}

            {/* 7. COMBINATION WINDOW */}
            {isCombination && (
              <g id="combinationWin">
                {(() => {
                  const transomY = innerY + innerH * 0.32;
                  const topH = innerH * 0.32;
                  const bottomH = innerH - topH - 10;
                  const bottomY = transomY + 10;

                  return (
                    <>
                      {/* Top Fixed Transom Glass */}
                      <rect x={innerX + 2} y={innerY + 2} width={innerW - 4} height={topH - 4} rx="1" fill={glassFill} stroke="#2563eb" strokeWidth="1" />
                      <text x={innerX + innerW / 2} y={innerY + topH / 2 + 4} fill="#0b1c30" fontFamily="Inter" fontSize="9.5" fontWeight="bold" textAnchor="middle">
                        FIXED TRANSOM ARCH
                      </text>

                      {/* Transom Profile Bar */}
                      <rect x={innerX} y={transomY} width={innerW} height="10" fill={profileFill} stroke={profileBorder} strokeWidth="1.5" />

                      {/* Bottom 2-Track Sliding section */}
                      <g transform={`translate(0, 0)`}>
                        <rect x={innerX + 3} y={bottomY + 2} width={innerW / 2 + 5} height={bottomH - 4} rx="2" fill={profileFill} stroke={profileBorder} strokeWidth="2" />
                        <rect x={innerX + 3 + sashBorderThick} y={bottomY + 2 + sashBorderThick} width={innerW / 2 + 5 - sashBorderThick * 2} height={bottomH - 4 - sashBorderThick * 2} rx="1" fill={glassFill} stroke="#2563eb" strokeWidth="1" />

                        <rect x={innerX + innerW / 2 - 5} y={bottomY + 2} width={innerW / 2 + 2} height={bottomH - 4} rx="2" fill={profileFill} stroke="#004ac6" strokeWidth="2" />
                        <rect x={innerX + innerW / 2 - 5 + sashBorderThick} y={bottomY + 2 + sashBorderThick} width={innerW / 2 + 2 - sashBorderThick * 2} height={bottomH - 4 - sashBorderThick * 2} rx="1" fill={glassFill} stroke="#2563eb" strokeWidth="1" />
                      </g>
                    </>
                  );
                })()}
              </g>
            )}

            {/* 8. UPVC LOUVERED VENTILATOR */}
            {isLouverVent && (
              <g id="louverBlades">
                {Array.from({ length: 5 }).map((_, idx) => {
                  const bladeH = (innerH - 8) / 5;
                  const bladeY = innerY + 4 + idx * bladeH;
                  return (
                    <g key={idx}>
                      <rect
                        x={innerX + 4}
                        y={bladeY}
                        width={innerW - 8}
                        height={bladeH - 3}
                        rx="1"
                        fill="url(#glassFrosted)"
                        stroke="#94a3b8"
                        strokeWidth="1.2"
                      />
                      <line
                        x1={innerX + 10}
                        y1={bladeY + (bladeH - 3) / 2}
                        x2={innerX + innerW - 10}
                        y2={bladeY + (bladeH - 3) / 2}
                        stroke="#64748b"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                      />
                    </g>
                  );
                })}

                {/* Optional Circular Exhaust Fan Provision Ring */}
                {hasExhaustCutout && (
                  <g transform={`translate(${innerX + innerW / 2}, ${innerY + innerH / 2})`}>
                    <circle r={Math.min(32, innerW / 3.5)} fill="#ffffff" fillOpacity="0.9" stroke="#004ac6" strokeWidth="2.5" />
                    <circle r={Math.min(32, innerW / 3.5) - 4} fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" strokeDasharray="3 3" />
                    <text y="4" fill="#004ac6" fontFamily="JetBrains Mono" fontSize="8" fontWeight="bold" textAnchor="middle">
                      Ø EXHAUST CUTOUT
                    </text>
                  </g>
                )}

                {showLabels && (
                  <g transform={`translate(${innerX + innerW / 2 - 45}, ${innerY + 14})`}>
                    <rect width="90" height="24" rx="4" fill="#ffffff" fillOpacity="0.95" stroke="#cbd5e1" strokeWidth="1" />
                    <text x="45" y="16" fill="#0b1c30" fontFamily="Inter" fontSize="9" fontWeight="bold" textAnchor="middle">
                      LOUVERED VENT
                    </text>
                  </g>
                )}
              </g>
            )}

            {/* BOTTOM SILL & DRAINAGE WEEP HOLES */}
            <g id="bottomSill">
              <rect
                x={frameX}
                y={frameY + frameH}
                width={frameW}
                height="8"
                rx="1"
                fill={isDoor ? '#94a3b8' : '#dae2fd'}
                stroke="#737686"
                strokeWidth="1"
              />
              {/* Integrated Weep Drain Holes */}
              <circle cx={frameX + frameW * 0.3} cy={frameY + frameH + 4} r="1.5" fill="#006242" />
              <circle cx={frameX + frameW * 0.7} cy={frameY + frameH + 4} r="1.5" fill="#006242" />

              {/* Sill specification sub-label */}
              <text
                x={frameX + frameW / 2}
                y={frameY + frameH + 19}
                className="fill-slate-600 dark:fill-slate-300"
                fontFamily="JetBrains Mono"
                fontSize="8.5"
                fontWeight="bold"
                textAnchor="middle"
              >
                {effectiveTracks}-TRACK ANODIZED SILL • INTEGRATED WEEP DRAIN HOLES
              </text>
            </g>
          </svg>
        </div>

      {/* Live Plain-Language Selection Summary below diagram */}
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          {summaryCards.map((card) => (
            <div
              key={card.label}
              className="p-2.5 rounded-lg bg-slate-50/90 flex flex-col justify-start gap-0.5 min-w-0"
            >
              <span className="text-[11px] text-slate-500 font-medium truncate">{card.label}</span>
              <span className="text-xs font-semibold text-slate-900 leading-snug break-words">
                {card.value}
              </span>
              {card.sub ? (
                <span className="text-[11px] text-slate-500 leading-snug truncate" title={card.sub}>
                  {card.sub}
                </span>
              ) : null}
            </div>
          ))}
        </div>

        {hardwareBadges.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
            <span className="text-slate-400 font-medium mr-0.5">
              {isHi ? 'शामिल फिटिंग:' : 'Hardware:'}
            </span>
            {hardwareBadges.map((item) => (
              <span
                key={item}
                className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium"
              >
                {item}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
