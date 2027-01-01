/**
 * Lightweight, zero-dependency OpenXML (.xlsx & .docx) binary exporters.
 * Uses pure TypeScript STORE-mode ZIP packaging with CRC-32 so exports work
 * 100% offline in Web, Node, and Capacitor Android without heavy libraries.
 */
import type {
  BusinessProfile,
  Quotation,
  QuotationPackageTier,
} from '../types';
import { computeQuotationTotals, formatINR } from './calculations';
import type { SupplierPurchaseOrder } from './phase2WorkshopDocs';

export interface ExportSheet {
  name: string;
  rows: (string | number | boolean | null | undefined)[][];
}

const textEncoder = new TextEncoder();

// Precomputed IEEE 802.3 CRC-32 table
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function writeU16(arr: number[], v: number) {
  arr.push(v & 0xff, (v >>> 8) & 0xff);
}

function writeU32(arr: number[], v: number) {
  arr.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
}

/**
 * Packages named UTF-8 files into a valid uncompressed (STORE) ZIP archive.
 */
export function createZipArchive(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = textEncoder.encode(file.name);
    const data = file.data;
    const checksum = crc32(data);
    const size = data.length;

    const localHeader: number[] = [];
    writeU32(localHeader, 0x04034b50); // Local file header signature
    writeU16(localHeader, 20); // Version needed
    writeU16(localHeader, 0x0800); // UTF-8 flag
    writeU16(localHeader, 0); // Method: STORE
    writeU16(localHeader, 0); // Mod time
    writeU16(localHeader, 0x5421); // Mod date
    writeU32(localHeader, checksum);
    writeU32(localHeader, size);
    writeU32(localHeader, size);
    writeU16(localHeader, nameBytes.length);
    writeU16(localHeader, 0); // Extra length

    localParts.push(new Uint8Array(localHeader), nameBytes, data);

    const centralHeader: number[] = [];
    writeU32(centralHeader, 0x02014b50); // Central directory header signature
    writeU16(centralHeader, 20); // Version made by
    writeU16(centralHeader, 20); // Version needed
    writeU16(centralHeader, 0x0800); // UTF-8 flag
    writeU16(centralHeader, 0); // Method: STORE
    writeU16(centralHeader, 0); // Mod time
    writeU16(centralHeader, 0x5421); // Mod date
    writeU32(centralHeader, checksum);
    writeU32(centralHeader, size);
    writeU32(centralHeader, size);
    writeU16(centralHeader, nameBytes.length);
    writeU16(centralHeader, 0); // Extra len
    writeU16(centralHeader, 0); // Comment len
    writeU16(centralHeader, 0); // Disk start
    writeU16(centralHeader, 0); // Internal attrs
    writeU32(centralHeader, 0); // External attrs
    writeU32(centralHeader, offset); // Relative offset of local header

    centralParts.push(new Uint8Array(centralHeader), nameBytes);
    offset += localHeader.length + nameBytes.length + size;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd: number[] = [];
  writeU32(eocd, 0x06054b50); // End of central directory signature
  writeU16(eocd, 0); // Disk #
  writeU16(eocd, 0); // Central dir disk
  writeU16(eocd, files.length);
  writeU16(eocd, files.length);
  writeU32(eocd, centralSize);
  writeU32(eocd, offset);
  writeU16(eocd, 0); // Comment length

  const allParts = [...localParts, ...centralParts, new Uint8Array(eocd)];
  const totalLen = allParts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of allParts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colIndexToLetters(idx: number): string {
  let n = idx + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function sanitizeSheetName(name: string, index: number): string {
  const cleaned = String(name || `Sheet${index + 1}`)
    .replace(/[\\/?*[\]:]/g, ' ')
    .trim()
    .slice(0, 31);
  return cleaned || `Sheet${index + 1}`;
}

/**
 * Generates a valid multi-sheet `.xlsx` (OOXML SpreadsheetML) workbook.
 */
export function buildXlsxBytes(sheets: ExportSheet[]): Uint8Array {
  const safeSheets = sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [['No Data']] }];

  const files: Array<{ name: string; data: Uint8Array }> = [];

  const sheetOverrides = safeSheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  files.push({
    name: '[Content_Types].xml',
    data: textEncoder.encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
        sheetOverrides +
        `</Types>`
    ),
  });

  files.push({
    name: '_rels/.rels',
    data: textEncoder.encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
        `</Relationships>`
    ),
  });

  const workbookSheets = safeSheets
    .map(
      (sh, i) =>
        `<sheet name="${escapeXml(sanitizeSheetName(sh.name, i))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
    )
    .join('');

  files.push({
    name: 'xl/workbook.xml',
    data: textEncoder.encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
        `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
        `<sheets>${workbookSheets}</sheets></workbook>`
    ),
  });

  const wbRels = safeSheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('');
  const stylesRelId = safeSheets.length + 1;

  files.push({
    name: 'xl/_rels/workbook.xml.rels',
    data: textEncoder.encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        wbRels +
        `<Relationship Id="rId${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `</Relationships>`
    ),
  });

  files.push({
    name: 'xl/styles.xml',
    data: textEncoder.encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
        `<fonts count="2"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font></fonts>` +
        `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill></fills>` +
        `<borders count="1"><border/></borders>` +
        `<cellXfs count="2">` +
        `<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>` +
        `<xf numFmtId="0" fontId="1" fillId="1" borderId="0" applyFont="1" applyFill="1"/>` +
        `</cellXfs></styleSheet>`
    ),
  });

  safeSheets.forEach((sh, sheetIdx) => {
    const rowsXml = sh.rows
      .map((row, rIdx) => {
        const isHeader = rIdx === 0;
        const cells = row
          .map((cell, cIdx) => {
            const ref = `${colIndexToLetters(cIdx)}${rIdx + 1}`;
            const styleAttr = isHeader ? ' s="1"' : '';
            if (cell === null || cell === undefined || cell === '') {
              return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t></t></is></c>`;
            }
            if (typeof cell === 'number' && Number.isFinite(cell)) {
              return `<c r="${ref}"${styleAttr}><v>${cell}</v></c>`;
            }
            if (typeof cell === 'boolean') {
              return `<c r="${ref}"${styleAttr} t="b"><v>${cell ? 1 : 0}</v></c>`;
            }
            return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
          })
          .join('');
        return `<row r="${rIdx + 1}">${cells}</row>`;
      })
      .join('');

    files.push({
      name: `xl/worksheets/sheet${sheetIdx + 1}.xml`,
      data: textEncoder.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
          `<sheetData>${rowsXml}</sheetData></worksheet>`
      ),
    });
  });

  return createZipArchive(files);
}

/**
 * Generates an Excel BOQ (.xlsx) workbook for a quotation, optionally including a
 * Package Comparison sheet (Economy / Standard / Premium).
 */
export function buildQuotationBoqXlsx(
  quote: Pick<
    Quotation,
    | 'quoteNumber'
    | 'date'
    | 'validUntil'
    | 'customer'
    | 'items'
    | 'extraCharges'
    | 'discountType'
    | 'discountValue'
    | 'gstRate'
    | 'autoRoundOff'
    | 'supplyNature'
    | 'packageTiers'
  >,
  profile: BusinessProfile,
  options?: { packageTiers?: QuotationPackageTier[] }
): Uint8Array {
  const totals = computeQuotationTotals(quote as Quotation, profile, quote.gstRate ?? 18);
  const boqRows: ExportSheet['rows'] = [
    ['Item #', 'Tag / Location', 'Typology / Description', 'Profile & Finish', 'Glass Package', 'Width (in)', 'Height (in)', 'Area/Unit (sq.ft)', 'Qty', 'Total Area (sq.ft)', 'Rate (INR/sq.ft)', 'Amount (INR)', 'GST %', 'GST (INR)', 'Total (INR)'],
    ...quote.items.map((it, idx) => [
      idx + 1,
      it.locationTag || '-',
      it.name,
      `${it.profileBrand} (${it.colorFoil})`,
      it.glassPackage,
      it.widthInInches,
      it.heightInInches,
      it.areaPerUnitSqFt,
      it.quantity,
      it.totalAreaSqFt,
      it.ratePerSqFt,
      it.subtotal,
      it.gstRate ?? quote.gstRate ?? 18,
      it.gstAmount,
      Math.round((it.subtotal + it.gstAmount) * 100) / 100,
    ]),
    [],
    ['', '', 'Taxable Subtotal', '', '', '', '', '', '', '', '', totals.taxableSubtotal],
    ['', '', 'Total GST', '', '', '', '', '', '', '', '', totals.totalGst],
    ['', '', 'Round Off', '', '', '', '', '', '', '', '', totals.roundOff],
    ['', '', 'GRAND TOTAL (INR)', '', '', '', '', '', '', '', '', totals.grandTotal],
  ];

  const metaRows: ExportSheet['rows'] = [
    ['Field', 'Value'],
    ['Quote Number', quote.quoteNumber],
    ['Date', quote.date],
    ['Valid Until', quote.validUntil],
    ['Seller', profile.shopName],
    ['Seller GSTIN', profile.gstin || ''],
    ['Customer', quote.customer.companyName || quote.customer.name],
    ['Customer Mobile', quote.customer.mobile || ''],
    ['Customer GSTIN', quote.customer.gstin || ''],
    ['City / Address', `${quote.customer.address || ''} ${quote.customer.city || ''}`.trim()],
  ];

  const sheets: ExportSheet[] = [
    { name: 'BOQ Schedule', rows: boqRows },
    { name: 'Quote Summary', rows: metaRows },
  ];

  const tiers = options?.packageTiers || quote.packageTiers || [];
  if (tiers.length > 0) {
    sheets.push({
      name: 'Package Comparison',
      rows: [
        ['Tier Option', 'Description', 'Items Count', 'Subtotal (INR)', 'GST (INR)', 'Grand Total (INR)'],
        ...tiers.map((t) => [
          t.label,
          t.description || '',
          t.items.length,
          t.subtotal ?? 0,
          t.gstAmount ?? 0,
          t.grandTotal ?? 0,
        ]),
      ],
    });
  }

  return buildXlsxBytes(sheets);
}

/**
 * Generates an Excel (.xlsx) workbook for a Supplier Purchase Order.
 * Strictly omits unit/total costs when `includeCosts` is false (RBAC staff role).
 */
export function buildSupplierPoXlsx(po: SupplierPurchaseOrder, includeCosts = true): Uint8Array {
  const header = includeCosts
    ? ['#', 'Category', 'Item / Section', 'Spec / Brand', 'Unit', 'Qty Required', 'Off-Cut Saved', 'Est. Unit Cost (INR)', 'Est. Line Total (INR)']
    : ['#', 'Category', 'Item / Section', 'Spec / Brand', 'Unit', 'Qty Required', 'Off-Cut Saved'];

  const rows: ExportSheet['rows'] = [
    header,
    ...po.lines.map((ln, idx) => {
      const base = [
        idx + 1,
        ln.category,
        ln.itemName,
        ln.spec,
        ln.unit,
        ln.quantityRequired,
        ln.offcutSavedQty || 0,
      ];
      return includeCosts ? [...base, ln.estimatedUnitCost, ln.estimatedLineTotal] : base;
    }),
  ];

  if (includeCosts) {
    rows.push([]);
    rows.push(['', '', 'EST. TOTAL PO VALUE (INR)', '', '', '', '', '', po.estimatedTotalCost]);
  }

  return buildXlsxBytes([{ name: 'Supplier PO', rows }]);
}

function wParagraph(text: string, opts?: { bold?: boolean; sizeHalfPt?: number; color?: string }): string {
  const rPr = [
    opts?.bold ? '<w:b/>' : '',
    opts?.sizeHalfPt ? `<w:sz w:val="${opts.sizeHalfPt}"/>` : '<w:sz w:val="20"/>',
    opts?.color ? `<w:color w:val="${opts.color}"/>` : '',
  ]
    .filter(Boolean)
    .join('');
  return `<w:p><w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}

function wTable(rows: string[][]): string {
  const trs = rows
    .map((cells, rIdx) => {
      const tcs = cells
        .map((c) => {
          const shd = rIdx === 0 ? '<w:shd w:val="clear" w:fill="E2E8F0"/>' : '';
          const bold = rIdx === 0 ? '<w:b/>' : '';
          return (
            `<w:tc><w:tcPr>${shd}<w:tcW w:w="1500" w:type="dxa"/></w:tcPr>` +
            `<w:p><w:r><w:rPr>${bold}<w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${escapeXml(c)}</w:t></w:r></w:p></w:tc>`
          );
        })
        .join('');
      return `<w:tr>${tcs}</w:tr>`;
    })
    .join('');

  return (
    `<w:tbl><w:tblPr>` +
    `<w:tblBorders>` +
    `<w:top w:val="single" w:sz="4" w:color="CBD5E1"/>` +
    `<w:left w:val="single" w:sz="4" w:color="CBD5E1"/>` +
    `<w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/>` +
    `<w:right w:val="single" w:sz="4" w:color="CBD5E1"/>` +
    `<w:insideH w:val="single" w:sz="4" w:color="CBD5E1"/>` +
    `<w:insideV w:val="single" w:sz="4" w:color="CBD5E1"/>` +
    `</w:tblBorders></w:tblPr>${trs}</w:tbl>`
  );
}

/**
 * Generates a valid Word (.docx / OOXML WordprocessingML) quotation proposal document.
 */
export function buildQuotationDocx(
  quote: Pick<
    Quotation,
    | 'quoteNumber'
    | 'date'
    | 'validUntil'
    | 'customer'
    | 'items'
    | 'extraCharges'
    | 'discountType'
    | 'discountValue'
    | 'gstRate'
    | 'autoRoundOff'
    | 'supplyNature'
    | 'notes'
    | 'packageTiers'
  >,
  profile: BusinessProfile,
  options?: { packageTiers?: QuotationPackageTier[] }
): Uint8Array {
  const totals = computeQuotationTotals(quote as Quotation, profile, quote.gstRate ?? 18);
  const tiers = options?.packageTiers || quote.packageTiers || [];

  const boqTableRows: string[][] = [
    ['#', 'Tag / Item', 'Size', 'Qty', 'Area (sq.ft)', 'Rate', 'Amount'],
    ...quote.items.map((it, i) => [
      String(i + 1),
      `${it.locationTag ? `${it.locationTag} — ` : ''}${it.name} (${it.profileBrand}, ${it.glassPackage})`,
      `${it.widthInInches}" × ${it.heightInInches}"`,
      String(it.quantity),
      String(it.totalAreaSqFt),
      formatINR(it.ratePerSqFt),
      formatINR(it.subtotal),
    ]),
  ];

  const comparisonXml =
    tiers.length > 0
      ? wParagraph('Package Comparison Options', { bold: true, sizeHalfPt: 24, color: '1D4ED8' }) +
        wTable([
          ['Tier', 'Description', 'Subtotal', 'GST', 'Grand Total'],
          ...tiers.map((t) => [
            t.label,
            t.description || '-',
            formatINR(t.subtotal ?? 0),
            formatINR(t.gstAmount ?? 0),
            formatINR(t.grandTotal ?? 0),
          ]),
        ])
      : '';

  const bodyXml =
    wParagraph(profile.shopName || 'Quotation Proposal', { bold: true, sizeHalfPt: 32, color: '0F172A' }) +
    wParagraph(`${profile.address || ''} ${profile.city || ''} ${profile.state || ''} | GSTIN: ${profile.gstin || '-'}`, { sizeHalfPt: 18, color: '475569' }) +
    wParagraph(`QUOTATION #${quote.quoteNumber}   |   Date: ${quote.date}   |   Valid Until: ${quote.validUntil}`, { bold: true, sizeHalfPt: 22, color: '1D4ED8' }) +
    wParagraph(`Prepared For: ${quote.customer.companyName || quote.customer.name} (${quote.customer.mobile || ''}) — ${quote.customer.address || ''} ${quote.customer.city || ''}`, { sizeHalfPt: 20 }) +
    wParagraph('Bill of Quantities (BOQ)', { bold: true, sizeHalfPt: 24, color: '0F172A' }) +
    wTable(boqTableRows) +
    wParagraph(`Taxable Subtotal: ${formatINR(totals.taxableSubtotal)}   |   GST: ${formatINR(totals.totalGst)}   |   Round-Off: ${formatINR(totals.roundOff)}`, { sizeHalfPt: 20 }) +
    wParagraph(`GRAND TOTAL: ${formatINR(totals.grandTotal)}`, { bold: true, sizeHalfPt: 26, color: '047857' }) +
    comparisonXml +
    (quote.notes ? wParagraph(`Notes: ${quote.notes}`, { sizeHalfPt: 18, color: '475569' }) : '') +
    (profile.termsAndConditions?.length
      ? wParagraph('Terms & Conditions', { bold: true, sizeHalfPt: 22 }) +
        profile.termsAndConditions.map((t, idx) => wParagraph(`${idx + 1}. ${t}`, { sizeHalfPt: 18, color: '334155' })).join('')
      : '');

  const files: Array<{ name: string; data: Uint8Array }> = [
    {
      name: '[Content_Types].xml',
      data: textEncoder.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
          `<Default Extension="xml" ContentType="application/xml"/>` +
          `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
          `</Types>`
      ),
    },
    {
      name: '_rels/.rels',
      data: textEncoder.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
          `</Relationships>`
      ),
    },
    {
      name: 'word/document.xml',
      data: textEncoder.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
          `<w:body>${bodyXml}<w:sectPr/></w:body></w:document>`
      ),
    },
  ];

  return createZipArchive(files);
}

/**
 * Triggers a browser/WebView download for binary `.xlsx` or `.docx` files.
 */
export function downloadBinaryFile(bytes: Uint8Array, filename: string, mimeType: string): void {
  const blob = new Blob([bytes as unknown as BlobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
