/**
 * Pure-TypeScript ISO/IEC 18004 QR Code SVG Generator (Byte mode, ECC Level L/M, Versions 1..30).
 * Used to render genuine IRP SignedQRCode strings and UPI payment URIs without external runtime dependencies.
 */

export type QrEccLevel = 'L' | 'M';

// GF(256) log/antilog tables for QR Reed-Solomon (primitive poly 0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

// Version specs for ECC L and M (versions 1..30): [totalCodewords, ecPerBlock, g1Blocks, g1DataCw, g2Blocks, g2DataCw]
type VersionEcSpec = [number, number, number, number, number, number];

const VERSION_SPECS_L: Record<number, VersionEcSpec> = {
  1: [26, 7, 1, 19, 0, 0],
  2: [44, 10, 1, 34, 0, 0],
  3: [70, 15, 1, 55, 0, 0],
  4: [100, 20, 1, 80, 0, 0],
  5: [134, 26, 1, 108, 0, 0],
  6: [172, 18, 2, 68, 0, 0],
  7: [196, 20, 2, 78, 0, 0],
  8: [242, 24, 2, 97, 0, 0],
  9: [292, 30, 2, 116, 0, 0],
  10: [346, 18, 2, 68, 2, 69],
  11: [404, 20, 4, 81, 0, 0],
  12: [466, 24, 2, 92, 2, 93],
  13: [532, 26, 4, 107, 0, 0],
  14: [581, 30, 3, 115, 1, 116],
  15: [655, 22, 5, 87, 1, 88],
  16: [733, 24, 5, 98, 1, 99],
  17: [815, 28, 1, 107, 5, 108],
  18: [901, 30, 5, 120, 1, 121],
  19: [991, 28, 3, 113, 4, 114],
  20: [1085, 28, 3, 107, 5, 108],
  21: [1156, 28, 4, 116, 4, 117],
  22: [1258, 28, 2, 111, 7, 112],
  23: [1364, 30, 4, 121, 5, 122],
  24: [1474, 30, 6, 117, 4, 118],
  25: [1588, 26, 8, 106, 4, 107],
  26: [1706, 28, 10, 114, 2, 115],
  27: [1828, 30, 8, 122, 4, 123],
  28: [1921, 30, 3, 117, 10, 118],
  29: [2051, 30, 7, 116, 7, 117],
  30: [2185, 30, 5, 115, 10, 116],
};

const VERSION_SPECS_M: Record<number, VersionEcSpec> = {
  1: [26, 10, 1, 16, 0, 0],
  2: [44, 16, 1, 28, 0, 0],
  3: [70, 26, 1, 44, 0, 0],
  4: [100, 18, 2, 32, 0, 0],
  5: [134, 24, 2, 43, 0, 0],
  6: [172, 16, 4, 27, 0, 0],
  7: [196, 18, 4, 31, 0, 0],
  8: [242, 22, 2, 38, 2, 39],
  9: [292, 22, 3, 36, 2, 37],
  10: [346, 26, 4, 43, 1, 44],
  11: [404, 30, 1, 50, 4, 51],
  12: [466, 22, 6, 36, 2, 37],
  13: [532, 22, 8, 37, 1, 38],
  14: [581, 24, 4, 40, 5, 41],
  15: [655, 24, 5, 41, 5, 42],
  16: [733, 28, 7, 45, 3, 46],
  17: [815, 28, 10, 46, 1, 47],
  18: [901, 26, 9, 43, 4, 44],
  19: [991, 26, 3, 44, 11, 45],
  20: [1085, 26, 3, 41, 13, 42],
  21: [1156, 26, 17, 42, 0, 0],
  22: [1258, 28, 17, 46, 0, 0],
  23: [1364, 28, 4, 47, 14, 48],
  24: [1474, 28, 6, 45, 14, 46],
  25: [1588, 28, 8, 47, 13, 48],
  26: [1706, 28, 19, 46, 4, 47],
  27: [1828, 28, 22, 45, 3, 46],
  28: [1921, 28, 3, 45, 23, 46],
  29: [2051, 28, 21, 45, 7, 46],
  30: [2185, 28, 19, 47, 10, 48],
};

const ALIGNMENT_CENTERS: Record<number, number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
  11: [6, 30, 54],
  12: [6, 32, 58],
  13: [6, 34, 62],
  14: [6, 26, 46, 66],
  15: [6, 26, 48, 70],
  16: [6, 26, 50, 74],
  17: [6, 30, 54, 78],
  18: [6, 30, 56, 82],
  19: [6, 30, 58, 86],
  20: [6, 34, 62, 90],
  21: [6, 28, 50, 72, 94],
  22: [6, 26, 50, 74, 98],
  23: [6, 30, 54, 78, 102],
  24: [6, 28, 54, 80, 106],
  25: [6, 32, 58, 84, 110],
  26: [6, 30, 58, 86, 114],
  27: [6, 34, 62, 90, 118],
  28: [6, 26, 50, 74, 98, 122],
  29: [6, 30, 54, 78, 102, 126],
  30: [6, 26, 52, 78, 104, 130],
};

// Format info bits (ECC L = 01, ECC M = 00) pre-computed with BCH + 0x5412 XOR mask
const FORMAT_BITS_L = [0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976];
const FORMAT_BITS_M = [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0];

const REMAINDER_BITS: Record<number, number> = {
  1: 0, 2: 7, 3: 7, 4: 7, 5: 7, 6: 7, 7: 0, 8: 0, 9: 0, 10: 0,
  11: 0, 12: 0, 13: 0, 14: 3, 15: 3, 16: 3, 17: 3, 18: 3, 19: 3, 20: 3,
  21: 4, 22: 4, 23: 4, 24: 4, 25: 4, 26: 4, 27: 4, 28: 3, 29: 3, 30: 3,
};

function computeVersionInfoBits(version: number): number {
  let rem = version << 12;
  const poly = 0x1f25;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) {
      rem ^= poly << (i - 12);
    }
  }
  return (version << 12) | rem;
}

function getDataCapacity(spec: VersionEcSpec): number {
  return spec[2] * spec[3] + spec[4] * spec[5];
}

function encodeQrMatrix(text: string, ecc: QrEccLevel = 'M'): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const specs = ecc === 'L' ? VERSION_SPECS_L : VERSION_SPECS_M;

  let version = 0;
  for (let v = 1; v <= 30; v++) {
    const capBytes = getDataCapacity(specs[v]);
    const charCountBits = v >= 10 ? 16 : 8;
    const neededBits = 4 + charCountBits + bytes.length * 8;
    if (neededBits <= capBytes * 8) {
      version = v;
      break;
    }
  }

  // Fallback to ECC L if M capacity exceeded for very long payloads
  let activeEcc: QrEccLevel = ecc;
  let activeSpecs = specs;
  if (version === 0 && ecc === 'M') {
    activeEcc = 'L';
    activeSpecs = VERSION_SPECS_L;
    for (let v = 1; v <= 30; v++) {
      const capBytes = getDataCapacity(activeSpecs[v]);
      const charCountBits = v >= 10 ? 16 : 8;
      if (4 + charCountBits + bytes.length * 8 <= capBytes * 8) {
        version = v;
        break;
      }
    }
  }

  if (version === 0) return null;

  const spec = activeSpecs[version];
  const dataCap = getDataCapacity(spec);
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Mode 0100 = Byte
  pushBits(0b0100, 4);
  pushBits(bytes.length, version >= 10 ? 16 : 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = dataCap * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCw: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    dataCw.push(val);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataCw.length < dataCap) {
    dataCw.push(padBytes[padIdx % 2]);
    padIdx++;
  }

  // Split into RS blocks and interleave
  const [, ecPerBlock, g1Blocks, g1DataCw, g2Blocks, g2DataCw] = spec;
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let b = 0; b < g1Blocks; b++) {
    const blk = Uint8Array.from(dataCw.slice(offset, offset + g1DataCw));
    offset += g1DataCw;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEcc(blk, ecPerBlock));
  }
  for (let b = 0; b < g2Blocks; b++) {
    const blk = Uint8Array.from(dataCw.slice(offset, offset + g2DataCw));
    offset += g2DataCw;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEcc(blk, ecPerBlock));
  }

  const finalCodewords: number[] = [];
  const maxDataLen = Math.max(g1DataCw, g2DataCw);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) finalCodewords.push(blk[i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const ecBlk of ecBlocks) {
      finalCodewords.push(ecBlk[i]);
    }
  }

  const finalBits: number[] = [];
  for (const cw of finalCodewords) {
    for (let b = 7; b >= 0; b--) finalBits.push((cw >>> b) & 1);
  }
  const remBits = REMAINDER_BITS[version] || 0;
  for (let i = 0; i < remBits; i++) finalBits.push(0);

  // Build QR module grid
  const size = version * 4 + 17;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const isFunc: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      grid[r][c] = dark;
      isFunc[r][c] = true;
    }
  };

  // Finder patterns + separators
  const drawFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inBorder = dr === -1 || dr === 7 || dc === -1 || dc === 7;
        const dark =
          !inBorder &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(r, c, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Dark module
  setFunc(size - 8, 8, true);

  // Alignment patterns
  const centers = ALIGNMENT_CENTERS[version] || [];
  for (const r of centers) {
    for (const c of centers) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunc(r + dr, c + dc, dark);
        }
      }
    }
  }

  // Reserve format info cells
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, false);
    setFunc(size - 1 - i, 8, false);
  }

  // Version info (>= 7)
  if (version >= 7) {
    const vBits = computeVersionInfoBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = ((vBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = i % 3;
      setFunc(size - 11 + b, a, dark);
      setFunc(a, size - 11 + b, dark);
    }
  }

  // Place data bits in zigzag columns
  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const upward = ((right + 1) & 2) === 0;
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (!isFunc[r][c]) {
          grid[r][c] = bitIdx < finalBits.length ? finalBits[bitIdx] === 1 : false;
          bitIdx++;
        }
      }
    }
  }

  // Evaluate all 8 mask patterns and pick lowest penalty
  const maskPredicate = (m: number, r: number, c: number): boolean => {
    switch (m) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  };

  const applyFormat = (mGrid: boolean[][], maskNum: number) => {
    const fBits = (activeEcc === 'L' ? FORMAT_BITS_L : FORMAT_BITS_M)[maskNum];
    for (let i = 0; i <= 5; i++) mGrid[8][i] = ((fBits >>> i) & 1) === 1;
    mGrid[8][7] = ((fBits >>> 6) & 1) === 1;
    mGrid[8][8] = ((fBits >>> 7) & 1) === 1;
    mGrid[7][8] = ((fBits >>> 8) & 1) === 1;
    for (let i = 9; i < 15; i++) mGrid[14 - i][8] = ((fBits >>> i) & 1) === 1;
    for (let i = 0; i < 8; i++) mGrid[8][size - 1 - i] = ((fBits >>> i) & 1) === 1;
    for (let i = 8; i < 15; i++) mGrid[size - 15 + i][8] = ((fBits >>> i) & 1) === 1;
    mGrid[size - 8][8] = true;
  };

  const scorePenalty = (mGrid: boolean[][]): number => {
    let penalty = 0;
    for (let r = 0; r < size; r++) {
      let runLen = 1;
      for (let c = 1; c < size; c++) {
        if (mGrid[r][c] === mGrid[r][c - 1]) {
          runLen++;
          if (runLen === 5) penalty += 3;
          else if (runLen > 5) penalty += 1;
        } else {
          runLen = 1;
        }
      }
    }
    for (let c = 0; c < size; c++) {
      let runLen = 1;
      for (let r = 1; r < size; r++) {
        if (mGrid[r][c] === mGrid[r - 1][c]) {
          runLen++;
          if (runLen === 5) penalty += 3;
          else if (runLen > 5) penalty += 1;
        } else {
          runLen = 1;
        }
      }
    }
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = mGrid[r][c];
        if (v === mGrid[r][c + 1] && v === mGrid[r + 1][c] && v === mGrid[r + 1][c + 1]) {
          penalty += 3;
        }
      }
    }
    return penalty;
  };

  let bestMask = 0;
  let bestScore = Infinity;
  let bestGrid = grid;

  for (let m = 0; m < 8; m++) {
    const candidate = grid.map((row, r) =>
      row.map((val, c) => (isFunc[r][c] ? val : maskPredicate(m, r, c) ? !val : val))
    );
    applyFormat(candidate, m);
    const sc = scorePenalty(candidate);
    if (sc < bestScore) {
      bestScore = sc;
      bestMask = m;
      bestGrid = candidate;
    }
  }

  void bestMask;
  return bestGrid;
}

/**
 * Generates a self-contained crisp SVG QR code for printable HTML and PDF export.
 */
export function generateQrSvgString(
  data: string,
  options?: { sizePx?: number; ecc?: QrEccLevel; quietZone?: number }
): string {
  const clean = (data || '').trim();
  if (!clean) return '';
  const matrix = encodeQrMatrix(clean, options?.ecc || 'M');
  if (!matrix) return '';

  const n = matrix.length;
  const qz = options?.quietZone ?? 2;
  const total = n + qz * 2;
  const sizePx = options?.sizePx ?? 104;

  const paths: string[] = [];
  for (let r = 0; r < n; r++) {
    let runStart = -1;
    for (let c = 0; c <= n; c++) {
      const dark = c < n && matrix[r][c];
      if (dark && runStart === -1) {
        runStart = c;
      } else if (!dark && runStart !== -1) {
        const w = c - runStart;
        paths.push(`M${runStart + qz},${r + qz}h${w}v1h-${w}z`);
        runStart = -1;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${paths.join('')}" fill="#0f172a"/></svg>`;
}
