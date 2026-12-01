import { sha256 } from '../../core/audit/custody';
import { auditBarcodes, isBarcodeHeader, isCatalogSkuHeader, type BarcodeFix, type BarcodeIssue } from '../../core/catalog/barcode-guard';
import { catalogHeaderKey } from '../../core/catalog/guard-columns';
import { auditMediaAndStock, type MediaStockFix, type MediaStockIssue } from '../../core/catalog/media-stock-guard';
import { auditShippingAndHandles, type ShippingFix, type ShippingIssue } from '../../core/catalog/shipping-guard';
import { decodeCsv, hasMalformedCsvQuotes, parseCsv, serializeCsvRecords, type CsvRecord } from '../../core/csv';
import { inspectMojibake } from '../../core/encoding/mojibake-inspector';
import { getSourceColumn, repairCsvWithBytes } from '../../core/index';
import { createMenaCatalogAudit, runMenaCatalogPreflight } from '../../core/mena-catalog/engine';
import type { MenaCatalogDiagnostic } from '../../core/mena-catalog/types';
import { auditPriceGuardrails, type PriceGuardrailIssue } from '../../core/pricing/price-guardrails';
import type { PlatformId } from '../../core/types';
import { auditVariantMatrix, type VariantMatrixDiagnostic } from '../../core/variants/variant-matrix';
import { detectHeaderRowIndex, headerScanLimit } from '../../core/xlsx/header-row-detector';
import { inspectWorkbook, isCompoundWorkbook, type WorksheetMetadata } from '../../core/xlsx/workbook-inspector';
import { buildSimpleXlsx, type XlsxExportRow } from './simpleXlsxExport';

export type SimplePlatformKind =
  | 'shopify-products'
  | 'salla-v1'
  | 'zid-v1'
  | 'quickbooks-bank'
  | 'stripe-paypal'
  | 'generic-csv';

export interface SimpleInlineEdit {
  row: number;
  column: string;
  value: string;
}

export interface SimpleAnalyzeOptions {
  overridePlatform?: SimplePlatformKind;
  worksheet?: string;
  edits?: readonly SimpleInlineEdit[];
  skippedRows?: readonly number[];
}

type CatalogFix = MediaStockFix | BarcodeFix | ShippingFix;

export interface SimpleFixedGroup {
  code: string;
  count: number;
  labelKey:
    | 'price-normalized'
    | 'sku-leading-zero'
    | 'handle-normalized'
    | 'published-normalized'
    | 'whitespace-trimmed'
    | 'encoding-utf8-bom'
    | 'image-separator'
    | 'header-normalized'
    | 'date-amount-normalized'
    | 'inline-edited'
    | 'leading-banner-rows'
    | CatalogFix['code']
    | 'generic-fix';
  fallbackLabel: string;
  before?: string;
  after?: string;
  token?: string;
}

export interface SimpleBlockingItem {
  id: string;
  row: number;
  column: string;
  code: string;
  titleKey:
    | 'price-invalid'
    | 'title-garbled'
    | 'duplicate-sku'
    | 'sku-scientific'
    | 'date-ambiguous'
    | 'formula-cell'
    | 'missing-required'
    | 'invalid-file'
    | 'invalid-xlsx'
    | 'encrypted-workbook'
    | 'unavailable-worksheet'
    | 'empty-worksheet'
    | 'worksheet-too-large'
    | 'legacy-xls'
    | VariantMatrixDiagnostic['code']
    | PriceGuardrailIssue['code']
    | MediaStockIssue['code']
    | Exclude<BarcodeIssue['code'], 'scientific-sku'>
    | ShippingIssue['code']
    | 'generic-blocker';
  fallbackTitle: string;
  detail: string;
  rawToken?: string;
  suggestedToken?: string;
  suggestedFix?: string;
  relatedRow?: number;
  expectedCheckDigit?: string;
  expectedUnit?: ShippingIssue['expectedUnit'];
  canEdit: boolean;
  canSkip: boolean;
}

export type SimpleLocale = 'en' | 'ar' | 'zh-CN';

export interface SimpleReviewXlsxCopy {
  sheetName: string;
  rowHeader: string;
  actionHeader: string;
  columnHeader: string;
  detailsHeader: string;
  formatTitle: (item: SimpleBlockingItem) => string;
  formatDetail: (item: SimpleBlockingItem) => string;
}

export interface SimpleTriageResult {
  status: 'pass' | 'blocked';
  filename: string;
  fixedFilename: string;
  fixedXlsxFilename: string;
  reviewXlsxFilename: string;
  rollbackFilename: string;
  auditFilename: string;
  fileBytes: number;
  rowCount: number;
  platform: SimplePlatformKind;
  detectedPlatform: SimplePlatformKind;
  worksheets: readonly string[];
  activeWorksheet?: string;
  worksheetMetadata?: readonly WorksheetMetadata[];
  recommendedWorksheet?: string;
  detectedEncoding: string;
  fixedCount: number;
  blockedRowCount: number;
  fixedGroups: readonly SimpleFixedGroup[];
  blockingItems: readonly SimpleBlockingItem[];
  fixedCsvBytes: Uint8Array | null;
  buildFixedXlsx: ((sheetName?: string) => Uint8Array) | null;
  buildReviewXlsx: (copy: SimpleReviewXlsxCopy) => Uint8Array;
  rollbackCsvBytes: Uint8Array | null;
  buildAuditJson: () => Promise<string>;
}

type WorkbookSelection = Pick<SimpleTriageResult, 'worksheets' | 'activeWorksheet' | 'worksheetMetadata' | 'recommendedWorksheet'>;
type FileBlocker = Extract<SimpleBlockingItem['titleKey'],
  'invalid-file' | 'legacy-xls' | 'invalid-xlsx' | 'encrypted-workbook' | 'unavailable-worksheet' | 'empty-worksheet' | 'worksheet-too-large'>;

const UTF8_BOM = new Uint8Array([0xef, 0xbb, 0xbf]);
const encoder = new TextEncoder();
const catalogIdentities = new Set([
  'sku', 'variant sku', 'product sku', 'handle', 'url handle', 'slug', 'product slug', 'product handle', 'product id', 'product name', 'item code', 'vendor sku',
  'رمز المنتج', 'رمز المنتج (sku)', 'رمز المخزون (sku)', 'اسم المنتج', 'اسم المنتج بالعربي',
  '货号', 'sku编码', '商品编码', '商品名称', '品名',
]);
const nativeMediaIssueCodes = new Set(['invalid-image-url', 'invalid-images', 'invalid-inventory-qty', 'invalid-quantity']);
const catalogFixLabels: Record<CatalogFix['code'], string> = {
  'arabic-indic-digits': 'Arabic-Indic digits converted to 0–9',
  'image-url-whitespace': 'Whitespace trimmed from image URLs',
  'barcode-separators': 'Spaces and dashes removed from valid barcodes',
  'weight-unit-suffix': 'Matching shipping weight units removed',
};
const catalogLocation = (row: number, column: string) => `${row}:${catalogHeaderKey(column)}`;

function ensureUtf8Bom(bytes: Uint8Array): Uint8Array {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return bytes;
  const out = new Uint8Array(UTF8_BOM.length + bytes.length);
  out.set(UTF8_BOM, 0);
  out.set(bytes, UTF8_BOM.length);
  return out;
}

function baseFileStem(filename: string): string {
  return filename.replace(/\.(csv|tsv|txt|xlsx|xls)$/i, '') || 'catalog';
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function detectPlatform(headers: readonly string[]): SimplePlatformKind {
  const set = new Set(headers.map(normalizeHeader));
  const has = (...names: string[]) => names.some(name => set.has(name));

  if (has('handle', 'url handle', 'variant sku', 'variant price')) return 'shopify-products';
  if (has('arabic name', 'اسم المنتج بالعربي') && has('price', 'السعر', 'stock', 'المخزون') && has('sku', 'رمز المخزون (sku)')) return 'zid-v1';
  if (has('product name', 'اسم المنتج') && has('price', 'السعر') && has('sku', 'رمز المنتج (sku)')) return 'salla-v1';
  if (has('balance_transaction_id', 'created_utc') || (has('gross') && has('fee') && has('net'))) return 'stripe-paypal';
  if (has('date', 'post date') && has('description', 'memo') && (has('amount') || (has('debit') && has('credit')))) {
    return 'quickbooks-bank';
  }
  if (has('title') && has('price')) return 'shopify-products';
  return 'generic-csv';
}

function classifyFixLabel(code: string): SimpleFixedGroup['labelKey'] {
  if (code.includes('price') || code.includes('amount')) return 'price-normalized';
  if (code.includes('handle')) return 'handle-normalized';
  if (code.includes('published') || code.includes('boolean') || code.includes('status')) return 'published-normalized';
  if (code.includes('trim') || code.includes('whitespace') || code.includes('space')) return 'whitespace-trimmed';
  if (code.includes('encoding') || code.includes('bom') || code.includes('line-ending')) return 'encoding-utf8-bom';
  if (code.includes('image')) return 'image-separator';
  if (code.includes('header')) return 'header-normalized';
  if (code.includes('date')) return 'date-amount-normalized';
  return 'generic-fix';
}

function classifyBlockerTitle(code: string): SimpleBlockingItem['titleKey'] {
  if (code.includes('price') || code.includes('currency')) return 'price-invalid';
  if (code.includes('mojibake') || code.includes('damaged') || code.includes('encoding') || code.includes('garbled')) return 'title-garbled';
  if (code.includes('duplicate')) return 'duplicate-sku';
  if (code.includes('scientific') || code.includes('coerced') || code.includes('leading-zero')) return 'sku-scientific';
  if (code.includes('date')) return 'date-ambiguous';
  if (code.includes('formula')) return 'formula-cell';
  if (code.includes('missing') || code.includes('required') || code.includes('empty')) return 'missing-required';
  return 'generic-blocker';
}

function findLeadingZeroSku(rows: readonly (readonly string[])[], skuIndex: number): { count: number; token: string } | null {
  if (skuIndex < 0) return null;
  let count = 0;
  let first = '';
  for (const row of rows) {
    const val = (row[skuIndex] ?? '').trim();
    if (/^0\d+$/.test(val)) {
      count += 1;
      if (!first) first = val;
    }
  }
  return count > 0 ? { count, token: first } : null;
}

function findColumnIndex(headers: readonly string[], columnName: string): number {
  const exact = headers.indexOf(columnName);
  if (exact >= 0) return exact;
  const target = normalizeHeader(columnName);
  const byNorm = headers.findIndex(header => normalizeHeader(header) === target);
  if (byNorm >= 0) return byNorm;
  if (target === 'variant price' || target === 'price') return headers.findIndex(h => /price|السعر/i.test(h));
  if (target === 'variant sku' || target === 'sku') return headers.findIndex(h => /sku|رمز/i.test(h));
  if (target === 'title' || target === 'name' || target === 'product name') return headers.findIndex(h => /title|name|اسم/i.test(h));
  return -1;
}

function delimitedHeaderIndex(records: readonly CsvRecord[], delimiter: ',' | '\t'): number {
  const candidates = records.slice(0, headerScanLimit).filter(record => record.line <= headerScanLimit);
  const candidate = detectHeaderRowIndex(candidates.map(({ cells }) => cells));
  if (!candidate) return 0;
  return records.slice(0, candidate + 1).some(record => record.parseError || hasMalformedCsvQuotes(record, delimiter))
    ? 0 : candidate;
}

function fromCsvLine(bytes: Uint8Array, { text, encoding }: ReturnType<typeof decodeCsv>, line: number): Uint8Array {
  let start = 0;
  let physical = 1;
  for (const ending of text.matchAll(/\r\n|\r|\n/g)) {
    if (++physical === line) {
      start = ending.index + ending[0].length;
      break;
    }
  }
  // Preserve the original BOM, encoding, and record bytes after the selected header.
  const bom = encoding === 'utf-16le' ? 2 : encoding === 'utf-8-bom' ? 3 : 0;
  const prefix = encoding === 'utf-16le' ? start * 2 :
    encoding === 'windows-1252' ? start : encoder.encode(text.slice(0, start)).length;
  const tail = bytes.subarray(bom + prefix);
  if (bom === 0) return tail;
  const output = new Uint8Array(bom + tail.length);
  output.set(bytes.subarray(0, bom));
  output.set(tail, bom);
  return output;
}

function applyUserEditsToCsv(
  rawCsvBytes: Uint8Array,
  edits: readonly SimpleInlineEdit[],
  skippedRows: readonly number[],
  worksheetLines?: readonly number[],
) {
  const decoded = decodeCsv(rawCsvBytes);
  const { records } = parseCsv(decoded.text);
  const headerIndex = worksheetLines ? 0 : delimitedHeaderIndex(records, ',');
  const headerRecord = records[headerIndex];
  const headerLine = worksheetLines?.[0] ?? headerRecord?.line ?? 1;
  const skippedBannerRows = headerIndex > 0 ? headerLine - 1 : 0;
  const headers = headerRecord ? [...headerRecord.cells] : [];
  const skipSet = new Set(skippedRows);

  const editMap = new Map<number, Map<number, string>>();
  for (const edit of edits) {
    const colIdx = findColumnIndex(headers, edit.column);
    if (colIdx < 0) continue;
    let rowEdits = editMap.get(edit.row);
    if (!rowEdits) {
      rowEdits = new Map<number, string>();
      editMap.set(edit.row, rowEdits);
    }
    rowEdits.set(colIdx, edit.value);
  }

  let appliedEdits = 0;
  let skippedCount = 0;
  const rows: { line: number; cells: string[] }[] = [];
  for (const [index, record] of records.slice(headerIndex + 1).entries()) {
    const line = worksheetLines?.[index + 1] ?? record.line;
    if (skipSet.has(line)) {
      skippedCount += 1;
      continue;
    }
    const cells = [...record.cells];
    const rowEdits = editMap.get(line);
    if (rowEdits) {
      for (const [colIdx, nextVal] of rowEdits) {
        while (cells.length <= colIdx) cells.push('');
        cells[colIdx] = nextVal;
        appliedEdits += 1;
      }
    }
    rows.push({ line, cells });
  }

  const edited = appliedEdits > 0 || skippedCount > 0;
  const malformedLines = edited ? records.slice(headerIndex).flatMap((record, index) => {
    const line = worksheetLines?.[index] ?? record.line;
    return (index === 0 || !skipSet.has(line)) && (record.parseError || hasMalformedCsvQuotes(record, ','))
      ? [line] : [];
  }) : [];
  const bytes = edited
    ? encoder.encode(serializeCsvRecords([headers, ...rows.map(r => r.cells)], 'shopify-products', ',', worksheetLines !== undefined))
    : headerIndex > 0 ? fromCsvLine(rawCsvBytes, decoded, headerLine) : rawCsvBytes;
  return {
    bytes,
    headers,
    headerLine,
    rows,
    editsByLine: editMap,
    appliedEdits,
    skippedCount,
    skippedBannerRows,
    malformedLines,
  };
}

export function buildSimpleBlockedSample(locale: SimpleLocale = 'en'): { filename: string; bytes: Uint8Array } {
  if (locale === 'ar') {
    const lines = [
      'اسم المنتج,رمز المنتج (SKU),السعر,العملة,صور المنتج',
      'ثوب قطني فاخر,00123,289.50,SAR,"https://images.example/thobe-1.jpg , https://images.example/thobe-2.jpg"',
      'عود كمبودي أصلي,00215,145.00,SAR,"https://images.example/oud-1.jpg , https://images.example/oud-2.jpg"',
      'طقم بخور العنبر,00310,,SAR,https://images.example/incense.jpg',
      'Ø§Ù„Ø¹Ø·Ø± Ø§Ù„Ù…Ù„ÙƒÙŠ,00412,220.00,SAR,https://images.example/musk.jpg',
      'صينية سفر جلدية,00456,185.00,SAR,https://images.example/tray-1.jpg',
      'صينية سفر صغيرة,00456,95.00,SAR,https://images.example/tray-2.jpg',
      'مبخرة نحاسية فاخرة,00789,340.00,SAR,"https://images.example/mabkhara-1.jpg , https://images.example/mabkhara-2.jpg"',
      'سجادة صلاة مطرزة,00881,89.00,SAR,https://images.example/rug.jpg',
    ];
    return {
      filename: 'salla-zid-sample.csv',
      bytes: encoder.encode(lines.join('\r\n') + '\r\n'),
    };
  }
  if (locale === 'zh-CN') {
    const lines = [
      'Handle,Title,Variant SKU,Variant Price,Published',
      'Silk Dress 01,  真丝法式连衣裙  ,00123,"¥1,299.00",yes',
      'Ceramic Mug 02,  景德镇手工陶瓷杯  ,00215,"¥145.00",yes',
      'Walnut Lamp 03,胡桃木充电台灯,00310,待确认价格,yes',
      'Tea Set 04,æ‰‹å·¥èŒ¶å…· Â· ç¤¼ç›’ç‰ˆ,00412,"¥220.00",yes',
      'Travel Tray 05,头层牛皮收纳盘,00456,"¥185.00",yes',
      'Travel Tray Mini 06,头层牛皮迷你盘,00456,"¥95.00",yes',
      'Brass Kettle 07,  手工黄铜手冲壶  ,00789,"¥1,450.00",yes',
      'Linen Pillow 08,亚麻纯色抱枕套,00881,"¥89.00",yes',
    ];
    return {
      filename: 'products-zh-sample.csv',
      bytes: encoder.encode(lines.join('\r\n') + '\r\n'),
    };
  }
  const lines = [
    'Handle,Title,Variant SKU,Variant Price,Published',
    'Classic Linen Shirt,  Classic Linen Shirt  ,00123,"$1,299.00",yes',
    'Stoneware Coffee Mug,  Stoneware Coffee Mug  ,00215,"$48.50",yes',
    'Walnut Desk Lamp,Walnut Desk Lamp,00310,call for price,yes',
    'Cafe Espresso Set,CafÃ© Espresso Set,00412,"$125.00",yes',
    'Leather Travel Tray,Leather Travel Tray,00456,"$85.00",yes',
    'Leather Travel Tray Mini,Leather Travel Tray Mini,00456,"$55.00",yes',
    'Brushed Brass Kettle,  Brushed Brass Kettle  ,00789,"$149.00",yes',
    'Cotton Throw Pillow,Cotton Throw Pillow,00881,"$39.00",yes',
  ];
  return {
    filename: 'shopify-products-sample.csv',
    bytes: encoder.encode(lines.join('\r\n') + '\r\n'),
  };
}

export function buildSimplePassSample(locale: SimpleLocale = 'en'): { filename: string; bytes: Uint8Array } {
  if (locale === 'ar') {
    const lines = [
      'اسم المنتج,رمز المنتج (SKU),السعر,العملة,صور المنتج',
      'ثوب قطني فاخر,00123,289.50,SAR,"https://images.example/thobe-1.jpg , https://images.example/thobe-2.jpg"',
      'عود كمبودي أصلي,00215,145.00,SAR,"https://images.example/oud-1.jpg , https://images.example/oud-2.jpg"',
      'طقم بخور العنبر,00310,340.00,SAR,https://images.example/incense.jpg',
      'العطر الملكي,00412,220.00,SAR,https://images.example/musk.jpg',
      'صينية سفر جلدية,00456,185.00,SAR,https://images.example/tray-1.jpg',
      'صينية سفر صغيرة,00457,95.00,SAR,https://images.example/tray-2.jpg',
      'مبخرة نحاسية فاخرة,00789,340.00,SAR,"https://images.example/mabkhara-1.jpg , https://images.example/mabkhara-2.jpg"',
      'سجادة صلاة مطرزة,00881,89.00,SAR,https://images.example/rug.jpg',
    ];
    return {
      filename: 'salla-zid-clean.csv',
      bytes: encoder.encode(lines.join('\r\n') + '\r\n'),
    };
  }
  if (locale === 'zh-CN') {
    const lines = [
      'Handle,Title,Variant SKU,Variant Price,Published',
      'Silk Dress 01,  真丝法式连衣裙  ,00123,"¥1,299.00",yes',
      'Ceramic Mug 02,  景德镇手工陶瓷杯  ,00215,"¥145.00",yes',
      'Walnut Lamp 03,胡桃木充电台灯,00310,"¥340.00",yes',
      'Tea Set 04,手工茶具 · 礼盒版,00412,"¥220.00",yes',
      'Travel Tray 05,头层牛皮收纳盘,00456,"¥185.00",yes',
      'Travel Tray Mini 06,头层牛皮迷你盘,00457,"¥95.00",yes',
      'Brass Kettle 07,  手工黄铜手冲壶  ,00789,"¥1,450.00",yes',
      'Linen Pillow 08,亚麻纯色抱枕套,00881,"¥89.00",yes',
    ];
    return {
      filename: 'products-zh-clean.csv',
      bytes: encoder.encode(lines.join('\r\n') + '\r\n'),
    };
  }
  const lines = [
    'Handle,Title,Variant SKU,Variant Price,Published',
    'Classic Linen Shirt,  Classic Linen Shirt  ,00123,"$1,299.00",yes',
    'Stoneware Coffee Mug,  Stoneware Coffee Mug  ,00215,"$48.50",yes',
    'Walnut Desk Lamp,Walnut Desk Lamp,00310,"$180.00",yes',
    'Cafe Espresso Set,Café Espresso Set,00412,"$125.00",yes',
    'Leather Travel Tray,Leather Travel Tray,00456,"$85.00",yes',
    'Leather Travel Tray Mini,Leather Travel Tray Mini,00457,"$55.00",yes',
    'Brushed Brass Kettle,  Brushed Brass Kettle  ,00789,"$149.00",yes',
    'Cotton Throw Pillow,Cotton Throw Pillow,00881,"$39.00",yes',
  ];
  return {
    filename: 'shopify-products-clean.csv',
    bytes: encoder.encode(lines.join('\r\n') + '\r\n'),
  };
}

export async function analyzeSimpleFile(
  input: { filename: string; bytes: Uint8Array },
  options: SimpleAnalyzeOptions = {},
  onStep?: (stepIndex: number) => void,
): Promise<SimpleTriageResult> {
  const { filename, bytes } = input;
  const stem = baseFileStem(filename);
  const fixedFilename = `${stem}.fixed.csv`;
  const fixedXlsxFilename = `${stem}.fixed.xlsx`;
  const reviewXlsxFilename = `${stem}-review-needed.xlsx`;
  const rollbackFilename = `${stem}.original-backup.csv`;
  const auditFilename = `${stem}-audit.json`;

  onStep?.(0);

  const zippedWorkbook = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const compoundWorkbook = isCompoundWorkbook(bytes);
  const legacyWorkbook = compoundWorkbook && bytes.length >= 512;
  const legacyConversion = 'Save an Excel 97–2003 workbook or a fresh .xlsx or UTF-8 CSV copy in Excel, then try again.';
  if (!legacyWorkbook && (compoundWorkbook || (/\.xls$/i.test(filename) && !zippedWorkbook))) {
    return makeFileBlockedResult(
      filename,
      bytes,
      'legacy-xls',
      legacyConversion,
    );
  }

  let baseCsvBytes = bytes;
  let workbookSelection: WorkbookSelection = { worksheets: [] };
  let worksheetLines: number[] | undefined;
  let skippedBannerRows = 0;
  const xlsxBlockers: SimpleBlockingItem[] = [];
  const scientificCells = new Map<number, Set<number>>();

  if (legacyWorkbook || zippedWorkbook || /\.xlsx$/i.test(filename)) {
    try {
      const workbook = inspectWorkbook(bytes);
      const visible = workbook.worksheets.filter(sheet => sheet.visibility === 'visible');
      const sheet = visible.find(({ name }) => name === (options.worksheet ?? workbook.recommendedSheet));
      workbookSelection = {
        worksheets: visible.map(({ name }) => name),
        worksheetMetadata: workbook.worksheets.map(({ name, visibility, rowCount, columnCount, schema, headerMatchScore }) =>
          ({ name, visibility, rowCount, columnCount, schema, headerMatchScore })),
        recommendedWorksheet: workbook.recommendedSheet,
        activeWorksheet: sheet?.name,
      };
      if (!sheet) return makeFileBlockedResult(filename, bytes, 'unavailable-worksheet', 'Choose a visible worksheet in the Excel workbook.', workbookSelection);
      const headerIndex = sheet.headerRowIndex ?? 0;
      const rows = sheet.rows.slice(headerIndex);
      if (rows.length < 2) return makeFileBlockedResult(filename, bytes, 'empty-worksheet', 'Choose a worksheet with at least one row below the headers.', workbookSelection);
      const width = headerIndex > 0
        ? rows.reduce((greatest, row) => Math.max(greatest, row.cells.length), 0)
        : sheet.columnCount;
      if (rows.length * width > 2_000_000) {
        return makeFileBlockedResult(filename, bytes, 'worksheet-too-large', 'Choose a smaller worksheet or split it into smaller files.', workbookSelection);
      }
      const header = rows[0];
      const headerLabels = Array.from({ length: width }, (_, index) => header.cells[index]?.value ?? '');
      worksheetLines = rows.map(({ line }) => line);
      if (sheet.headerRowIndex !== undefined) skippedBannerRows = header.line - 1;
      const matrix: string[][] = [];
      for (const row of rows) {
        const outRow: string[] = [];
        for (let col = 0; col < width; col++) {
          const cell = row.cells[col];
          if (!cell || cell.kind === 'missing') {
            outRow.push('');
          } else if (cell.kind === 'formula') {
            const colName = headerLabels[col] || `Column ${col + 1}`;
            xlsxBlockers.push({
              id: `xlsx-formula-${row.line}-${col}`,
              row: row.line,
              column: colName,
              code: 'xlsx-formula-cell',
              titleKey: 'formula-cell',
              fallbackTitle: 'Formula cell cannot be guessed',
              detail: 'Enter the verified plain value here or replace the formula in Excel.',
              rawToken: cell.formula ?? '=...',
              canEdit: row !== header && findColumnIndex(headerLabels, colName) === col,
              canSkip: row !== header,
            });
            outRow.push('');
          } else if (cell.kind === 'unsupported') {
            const colName = headerLabels[col] || `Column ${col + 1}`;
            xlsxBlockers.push({
              id: `xlsx-unsupported-${row.line}-${col}`,
              row: row.line,
              column: colName,
              code: 'xlsx-unsupported-cell',
              titleKey: 'generic-blocker',
              fallbackTitle: 'Unsupported Excel cell type',
              detail: 'Enter plain text or a number to replace this unsupported cell.',
              canEdit: row !== header && findColumnIndex(headerLabels, colName) === col,
              canSkip: row !== header,
            });
            outRow.push('');
          } else {
            const column = headerLabels[col] ?? '';
            if (row !== header && cell.scientific && (isBarcodeHeader(column) || isCatalogSkuHeader(column))) {
              let columns = scientificCells.get(row.line);
              if (!columns) scientificCells.set(row.line, columns = new Set());
              columns.add(col);
            }
            outRow.push(cell.value ?? '');
          }
        }
        matrix.push(outRow);
      }
      baseCsvBytes = encoder.encode(serializeCsvRecords(matrix, 'shopify-products', ',', true));
    } catch (error) {
      const errorCode = error instanceof Error ? error.message : '';
      if (errorCode === 'encrypted-workbook') {
        return makeFileBlockedResult(filename, bytes, 'encrypted-workbook', 'Open the workbook in Excel and save an unprotected copy before uploading it.');
      }
      if (errorCode === 'unsupported-xls') return makeFileBlockedResult(filename, bytes, 'legacy-xls', legacyConversion);
      return makeFileBlockedResult(
        filename,
        bytes,
        'invalid-xlsx',
        'Save a fresh .xlsx or CSV UTF-8 copy in Excel, then try again.',
      );
    }
  } else if (/\.tsv$/i.test(filename)) {
    const decoded = decodeCsv(bytes);
    const { records } = parseCsv(decoded.text, '\t');
    const headerIndex = delimitedHeaderIndex(records, '\t');
    const headerLine = records[headerIndex]?.line ?? 1;
    const tsvBytes = headerIndex > 0 ? fromCsvLine(bytes, decoded, headerLine) : bytes;
    const inspected = await inspectMojibake(tsvBytes, { delimiter: '\t' });
    if (inspected.output) {
      baseCsvBytes = inspected.output;
      if (headerIndex > 0) {
        skippedBannerRows = headerLine - 1;
        worksheetLines = records.slice(headerIndex).map(({ line }) => line);
      }
    }
  }

  // Apply any in-place user edits & skipped rows cleanly before running the real core engine!
  const edits = options.edits ?? [];
  const skippedRows = options.skippedRows ?? [];
  const edited = applyUserEditsToCsv(baseCsvBytes, edits, skippedRows, worksheetLines);
  skippedBannerRows += edited.skippedBannerRows;

  const intake = decodeCsv(edited.bytes);
  const sourceTable = parseCsv(intake.text);
  const headerCells = sourceTable.records[0]?.cells ?? [];
  const detectedPlatform = detectPlatform(headerCells);
  const platform: SimplePlatformKind = options.overridePlatform ?? detectedPlatform;
  const catalogInput = platform === 'shopify-products' || platform === 'salla-v1' || platform === 'zid-v1' ||
    (platform === 'generic-csv' && headerCells.some(header =>
      catalogIdentities.has(catalogHeaderKey(header)) || isCatalogSkuHeader(header) || isBarcodeHeader(header)))
    ? { platform, headers: headerCells, rows: edited.rows }
    : undefined;
  const media = catalogInput && auditMediaAndStock(catalogInput);
  if (edited.appliedEdits > 0) {
    for (const [line, columns] of scientificCells) {
      for (const column of columns) {
        if (edited.editsByLine.get(line)?.has(column)) columns.delete(column);
      }
    }
  }
  const barcodes = catalogInput && auditBarcodes({ ...catalogInput, rows: media?.rows ?? edited.rows, scientificCells });
  const shipping = catalogInput && auditShippingAndHandles({ ...catalogInput, rows: barcodes?.rows ?? media?.rows ?? edited.rows });
  const catalogFixes: CatalogFix[] = [...(media?.fixes ?? []), ...(barcodes?.fixes ?? []), ...(shipping?.fixes ?? [])];
  const preparedRows = shipping?.rows ?? barcodes?.rows ?? media?.rows ?? edited.rows;
  // Retain original record syntax whenever decoding is uncertain or a rewrite could hide a broken record.
  const normalization = catalogFixes.length > 0 && intake.encoding !== 'windows-1252' && edited.malformedLines.length === 0 &&
    sourceTable.records.every(record => !record.parseError && !hasMalformedCsvQuotes(record, ','));
  const preparedText = normalization
    ? serializeCsvRecords([headerCells, ...preparedRows.map(row => row.cells)], 'shopify-products', ',', worksheetLines !== undefined)
    : intake.text;
  const workingCsvBytes = normalization
    ? encoder.encode(intake.encoding === 'utf-8-bom' ? '\ufeff' + preparedText : preparedText)
    : edited.bytes;
  const parsed = normalization ? parseCsv(preparedText) : sourceTable;

  onStep?.(1);
  const mojibakeResult = await inspectMojibake(workingCsvBytes);
  const detectedEncoding = normalization ? intake.encoding : mojibakeResult.encoding ?? 'utf-8';

  const workingLineToOriginal = new Map<number, number>();
  parsed.records.forEach((record, index) => {
    const originalLine = index === 0 ? edited.headerLine : edited.rows[index - 1]?.line;
    if (originalLine !== undefined) workingLineToOriginal.set(record.line, originalLine);
  });
  const toOriginalRow = (workingRow: number) => workingLineToOriginal.get(workingRow) ?? workingRow;
  const isDataRow = (originalRow: number) => originalRow > edited.headerLine;

  onStep?.(2);

  const fixedGroups: SimpleFixedGroup[] = [];
  const blockingItems: SimpleBlockingItem[] = [];
  const malformedCatalogRows = catalogInput ? edited.malformedLines : [];
  for (const row of malformedCatalogRows) {
    blockingItems.push({
      id: `source-invalid-csv-${row}`, row, column: '', code: 'invalid-csv', titleKey: 'generic-blocker',
      fallbackTitle: 'Malformed source row', detail: 'Correct the original CSV quoting before exporting.',
      canEdit: false, canSkip: isDataRow(row),
    });
  }
  if (skippedBannerRows > 0) {
    fixedGroups.push({
      code: 'leading-banner-rows',
      count: skippedBannerRows,
      labelKey: 'leading-banner-rows',
      fallbackLabel: `Skipped ${skippedBannerRows} leading banner rows`,
    });
  }

  const normalizations = normalization ? catalogFixes : [];
  const groupedFixes = new Map<string, SimpleFixedGroup>();
  for (const fix of normalizations) {
    const group = groupedFixes.get(fix.code);
    if (group) group.count++;
    else groupedFixes.set(fix.code, {
      code: fix.code, labelKey: fix.code, count: 1,
      fallbackLabel: catalogFixLabels[fix.code],
      before: fix.before, after: fix.after,
    });
  }
  fixedGroups.push(...groupedFixes.values());

  const sourceValues = new Map(normalizations.map(fix => [catalogLocation(fix.rowNumber, fix.column), fix.before]));
  const priceIssues = catalogInput
    ? auditPriceGuardrails({ ...catalogInput, rows: normalization ? preparedRows : edited.rows })
      .map(issue => ({ ...issue, rawValue: sourceValues.get(catalogLocation(issue.rowNumber, issue.column)) ?? issue.rawValue }))
    : [];
  const mediaIssues = media?.issues ?? [];
  const barcodeIssues = barcodes?.issues ?? [];
  const guardrailIssues = [...priceIssues, ...mediaIssues, ...barcodeIssues, ...(shipping?.issues ?? [])];
  const catalogIssueCodes = new Set<string>(guardrailIssues.map(issue => issue.code));
  const catalogAuditIssues = [
    ...guardrailIssues,
    ...malformedCatalogRows.map(rowNumber => ({ code: 'invalid-csv', rowNumber, column: '(record)', rawValue: '' })),
  ];
  const mediaLocations = new Set(mediaIssues.map(issue => catalogLocation(issue.rowNumber, issue.column)));
  const scientificSkuLocations = new Set(barcodeIssues.filter(issue => issue.code === 'scientific-sku')
    .map(issue => catalogLocation(issue.rowNumber, issue.column)));
  const repeatsCatalogFinding = (code: string, row: number, column: string) =>
    (nativeMediaIssueCodes.has(code) && mediaLocations.has(catalogLocation(row, column))) ||
    ((code === 'scientific-identifier' || code === 'scientific-sku') && scientificSkuLocations.has(catalogLocation(row, column)));
  for (const issue of guardrailIssues) {
    blockingItems.push({
      id: `${issue.code}-${issue.rowNumber}-${issue.column}`,
      row: issue.rowNumber,
      column: issue.column,
      code: issue.code,
      titleKey: issue.code === 'scientific-sku' ? 'sku-scientific' : issue.code,
      fallbackTitle: 'Check the catalog value',
      detail: 'Verify the value in the original catalog before exporting.',
      rawToken: issue.rawValue,
      ...('relatedRow' in issue && { relatedRow: issue.relatedRow }),
      ...('expectedCheckDigit' in issue && { expectedCheckDigit: issue.expectedCheckDigit }),
      ...('expectedUnit' in issue && { expectedUnit: issue.expectedUnit }),
      canEdit: headerCells.filter(header => header === issue.column).length === 1,
      canSkip: true,
    });
  }

  const variantIssues = platform === 'shopify-products' || platform === 'salla-v1' || platform === 'zid-v1'
    ? auditVariantMatrix({ platform, headers: headerCells, rows: edited.rows })
    : [];
  const missingParentRows = new Set<number>();
  for (const item of variantIssues) {
    if (item.code === 'variant-missing-parent-title') missingParentRows.add(item.rowNumber);
    const fallbackTitle = item.code === 'variant-duplicate-options' ? 'Duplicate variant options' :
      item.code === 'variant-missing-option' ? 'Variant option is missing' : 'Parent product title is missing';
    blockingItems.push({
      id: `${item.code}-${item.rowNumber}-${item.column}`,
      row: item.rowNumber,
      column: item.column,
      code: item.code,
      titleKey: item.code,
      fallbackTitle,
      detail: fallbackTitle,
      rawToken: item.rawValue,
      relatedRow: item.relatedRow,
      canEdit: headerCells.includes(item.column),
      canSkip: true,
    });
  }

  // Keep XLSX blockers only if their row wasn't edited or skipped
  const skippedSet = new Set(skippedRows);
  for (const xb of xlsxBlockers) {
    const confirmed = xb.canEdit && edited.editsByLine.get(xb.row)?.has(findColumnIndex(headerCells, xb.column));
    if (!(xb.canSkip && skippedSet.has(xb.row)) && !confirmed) {
      blockingItems.push(xb);
    }
  }

  if (edited.appliedEdits > 0 || edited.skippedCount > 0) {
    fixedGroups.push({
      code: 'inline-user-edits',
      count: edited.appliedEdits + edited.skippedCount,
      labelKey: 'inline-edited',
      fallbackLabel: 'Inline edits applied locally',
    });
  }

  if (mojibakeResult.mojibake.length > 0) {
    for (const hit of mojibakeResult.mojibake) {
      const origRow = toOriginalRow(hit.line);
      const colName = headerCells[hit.column - 1] ?? `Column ${hit.column}`;
      blockingItems.push({
        id: `mojibake-${origRow}-${hit.column}`,
        row: origRow,
        column: colName,
        code: 'suspected-mojibake',
        titleKey: 'title-garbled',
        fallbackTitle: 'Text is garbled (mojibake)',
        detail: `Suggested reading: ${hit.after}`,
        rawToken: hit.before,
        suggestedToken: hit.after,
        suggestedFix: hit.after,
        canEdit: isDataRow(origRow) && colName !== '',
        canSkip: isDataRow(origRow),
      });
    }
  }

  let rowCount = Math.max(parsed.records.length - 1, 0);
  let fixedCsvBytes: Uint8Array | null = null;
  let fixedHeaders: readonly string[] = headerCells;
  let fixedRowsData: readonly (readonly string[])[] = [];
  let rollbackCsvBytes = baseCsvBytes;
  let buildAuditJson: () => Promise<string> = async () =>
    JSON.stringify({ filename, platform, detectedEncoding, rowCount, status: 'blocked' }, null, 2) + '\n';

  if (platform === 'generic-csv') {
    rowCount = mojibakeResult.rowCount;
    for (const diag of mojibakeResult.diagnostics) {
      const origRow = diag.line !== null ? toOriginalRow(diag.line) : edited.headerLine;
      const colName = diag.column !== null ? (headerCells[diag.column - 1] ?? `Column ${diag.column}`) : '';
      blockingItems.push({
        id: `enc-${diag.code}-${origRow}-${diag.column ?? 0}`,
        row: origRow,
        column: colName,
        code: diag.code,
        titleKey: classifyBlockerTitle(diag.code),
        fallbackTitle: colName || diag.code,
        detail: diag.message,
        canEdit: isDataRow(origRow) && colName !== '',
        canSkip: isDataRow(origRow),
      });
    }
    if (mojibakeResult.output) {
      fixedGroups.push({
        code: 'encoding-utf8-bom',
        count: 1,
        labelKey: 'encoding-utf8-bom',
        fallbackLabel: 'UTF-8 BOM (EF BB BF) & clean line endings',
        token: 'EF BB BF',
      });
      if (blockingItems.length === 0) {
        fixedCsvBytes = ensureUtf8Bom(mojibakeResult.output);
        fixedHeaders = headerCells;
        fixedRowsData = parsed.records.slice(1).map(r => r.cells);
      }
    }
    buildAuditJson = async () => {
      const { output: _output, ...audit } = mojibakeResult;
      const { outputSha256: _hash, outputByteLength: _length, ...sourceCustody } = audit.custody;
      const custody = blockingItems.length > 0 ? sourceCustody : audit.custody;
      return JSON.stringify({
        ...audit,
        ...(blockingItems.length > 0 && { status: 'blocked' }),
        ...(normalization && { encoding: intake.encoding }),
        custody: workingCsvBytes === bytes ? custody : { ...custody, sourceSha256: await sha256(bytes), sourceByteLength: bytes.byteLength },
        ...(catalogAuditIssues.length > 0 && { guardrails: catalogAuditIssues }),
        ...(normalizations.length > 0 && { catalogNormalizations: normalizations }),
      }, null, 2) + '\n';
    };
  } else if (platform === 'salla-v1' || platform === 'zid-v1') {
    const menaInput = {
      preset: platform,
      source: { filename, bytes: workingCsvBytes },
      strict: true,
      // This entry issues a single file. Keep the split workflow's smaller default in Advanced.
      maxChunkBytes: 50_000_001,
    };
    const { result } = runMenaCatalogPreflight(menaInput);
    rowCount = result.summary.rows;

    const groupMap = new Map<string, SimpleFixedGroup>();
    const nativeDiagnostics: MenaCatalogDiagnostic[] = [];
    const replacedFindings = { BLOCKER: 0, REVIEW_REQUIRED: 0 };
    for (const diagnostic of result.diagnostics) {
      const diag = { ...diagnostic, rowNumber: toOriginalRow(diagnostic.rowNumber) };
      if (diag.severity !== 'SAFE_AUTO_FIX' && repeatsCatalogFinding(diag.code, diag.rowNumber, diag.column)) {
        replacedFindings[diag.severity]++;
        continue;
      }
      nativeDiagnostics.push(diag);
      if (diag.severity === 'SAFE_AUTO_FIX') {
        const key = diag.code;
        const existing = groupMap.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          groupMap.set(key, {
            code: diag.code,
            count: 1,
            labelKey: classifyFixLabel(diag.code),
            fallbackLabel: diag.message,
            before: diag.before,
            after: diag.after,
          });
        }
      } else {
        const origRow = diag.rowNumber;
        if (diag.code === 'missing-name' && missingParentRows.has(origRow)) continue;
        const colName = diag.column && !diag.column.startsWith('(') ? diag.column : '';
        const isDup = diag.code.includes('duplicate');
        blockingItems.push({
          id: `mena-${diag.code}-${origRow}-${colName}`,
          row: origRow,
          column: colName,
          code: diag.code,
          titleKey: classifyBlockerTitle(diag.code),
          fallbackTitle: colName || diag.code,
          detail: diag.message,
          rawToken: diag.before || (isDup ? diag.sku : undefined),
          suggestedFix: isDup && diag.sku ? `${diag.sku}-2` : undefined,
          canEdit: isDataRow(origRow) && colName !== '',
          canSkip: isDataRow(origRow),
        });
      }
    }
    fixedGroups.push(...groupMap.values());

    const skuCol = headerCells.findIndex(h => /sku|رمز/i.test(h));
    const leadZero = findLeadingZeroSku(parsed.records.slice(1).map(r => r.cells), skuCol);
    if (leadZero) {
      fixedGroups.push({
        code: 'leading-zero-preserved',
        count: leadZero.count,
        labelKey: 'sku-leading-zero',
        fallbackLabel: 'Leading zeros in SKUs kept as text',
        token: leadZero.token,
      });
    }

    if (blockingItems.length === 0 && result.parts.length === 1 && result.summary.exportedRows === rowCount) {
      fixedCsvBytes = ensureUtf8Bom(result.parts[0].bytes);
      const outParsed = parseCsv(decodeCsv(fixedCsvBytes).text);
      fixedHeaders = outParsed.records[0]?.cells ?? headerCells;
      fixedRowsData = outParsed.records.slice(1).map(r => r.cells);
    }
    if (result.rollback) {
      rollbackCsvBytes = result.rollback.bytes;
    }
    buildAuditJson = () => createMenaCatalogAudit({ ...menaInput, source: { filename, bytes } }, {
      ...result,
      diagnostics: [
        ...nativeDiagnostics.map(diagnostic => diagnostic.applied && blockingItems.length > 0
          ? { ...diagnostic, applied: false } : diagnostic),
        ...variantIssues.map(issue => ({
          severity: 'BLOCKER' as const,
          code: issue.code,
          sourceRole: 'current' as const,
          sourceFile: filename,
          rowNumber: issue.rowNumber,
          column: issue.column,
          sku: '',
          variant: issue.rawValue ?? '',
          message: 'Confirm the variant options or parent title in the original file.',
          relatedRow: issue.relatedRow,
        })),
        ...catalogAuditIssues.map(issue => ({
          severity: 'BLOCKER' as const,
          code: issue.code,
          sourceRole: 'current' as const,
          sourceFile: filename,
          rowNumber: issue.rowNumber,
          column: issue.column,
          sku: '',
          variant: '',
          message: 'Verify the value in the original catalog before exporting.',
          before: issue.rawValue,
          ...('relatedRow' in issue && { relatedRow: issue.relatedRow }),
          ...('expectedCheckDigit' in issue && { expectedCheckDigit: issue.expectedCheckDigit }),
          ...('expectedUnit' in issue && { expectedUnit: issue.expectedUnit }),
        })),
        ...normalizations.map(fix => ({
          severity: 'SAFE_AUTO_FIX' as const,
          code: fix.code,
          sourceRole: 'current' as const,
          sourceFile: filename,
          rowNumber: fix.rowNumber,
          column: fix.column,
          sku: '',
          variant: '',
          message: catalogFixLabels[fix.code],
          before: fix.before,
          after: fix.after,
          applied: fixedCsvBytes !== null,
        })),
      ],
      ...(blockingItems.length > 0 && {
        status: 'blocked' as const,
        parts: [],
        rollback: null,
      }),
      summary: {
        ...result.summary,
        ...(blockingItems.length > 0 && { exportedRows: 0, withheldRows: result.summary.rows }),
        blockers: result.summary.blockers - replacedFindings.BLOCKER + variantIssues.length + catalogAuditIssues.length,
        reviewRequired: result.summary.reviewRequired - replacedFindings.REVIEW_REQUIRED,
        safeAutoFixes: result.summary.safeAutoFixes + normalizations.length,
      },
    });
  } else {
    const corePlatform: PlatformId = platform;
    const repairOptions =
      corePlatform === 'quickbooks-bank'
        ? { qboLayout: '3col' as const, dateOrder: 'auto' as const, qboCreditDebit: 'auto' as const }
        : corePlatform === 'stripe-paypal'
          ? { dateOrder: 'auto' as const, stripePayPalOutput: 'accounting' as const, excludePayPalMemo: false, stripePayPalFeeConvention: 'auto' as const }
          : {};
    const { result, verifiedBytes } = repairCsvWithBytes(workingCsvBytes, filename, corePlatform, repairOptions, []);
    rowCount = result.rows.length;

    const groupMap = new Map<string, SimpleFixedGroup>();
    for (const change of result.changes) {
      const labelKey = classifyFixLabel(change.code);
      const groupKey = `${labelKey}:${change.code}`;
      const existing = groupMap.get(groupKey);
      if (existing) {
        existing.count += 1;
      } else {
        groupMap.set(groupKey, {
          code: change.code,
          count: 1,
          labelKey,
          fallbackLabel: change.reason,
          before: change.before,
          after: change.after,
        });
      }
    }
    for (const issue of result.issues) {
      if (issue.autoFixed) {
        if (issue.code === 'encoding-repaired' || issue.code === 'line-ending-repaired') {
          if (![...groupMap.values()].some(g => g.labelKey === 'encoding-utf8-bom')) {
            groupMap.set('encoding-utf8-bom', {
              code: 'encoding-utf8-bom',
              count: 1,
              labelKey: 'encoding-utf8-bom',
              fallbackLabel: 'UTF-8 BOM (EF BB BF) & clean line endings',
              token: 'EF BB BF',
            });
          }
        }
      } else {
        const origRow = toOriginalRow(issue.row);
        if (issue.code === 'missing-title' && missingParentRows.has(origRow)) continue;
        if (repeatsCatalogFinding(issue.code, origRow, getSourceColumn(corePlatform, headerCells, issue.column) ?? issue.column)) continue;
        const colIdx = findColumnIndex(headerCells, issue.column);
        const canEdit = isDataRow(origRow) && colIdx >= 0;
        const isDup = issue.code.includes('duplicate');
        blockingItems.push({
          id: `core-${issue.code}-${origRow}-${issue.column}`,
          row: origRow,
          column: issue.column,
          code: issue.code,
          titleKey: classifyBlockerTitle(issue.code),
          fallbackTitle: issue.column || issue.code,
          detail: issue.message,
          rawToken: issue.rawValue || undefined,
          suggestedFix: isDup && issue.rawValue ? `${issue.rawValue}-2` : undefined,
          canEdit,
          canSkip: isDataRow(origRow),
        });
      }
    }

    const skuCol = result.headers.findIndex(h => /sku/i.test(h));
    const leadZero = findLeadingZeroSku(result.rows.map(r => r.after), skuCol);
    if (leadZero) {
      groupMap.set('leading-zero-preserved', {
        code: 'leading-zero-preserved',
        count: leadZero.count,
        labelKey: 'sku-leading-zero',
        fallbackLabel: 'Leading zeros in SKUs kept as text',
        token: leadZero.token,
      });
    }
    if (![...groupMap.values()].some(g => g.labelKey === 'encoding-utf8-bom') && verifiedBytes) {
      groupMap.set('encoding-utf8-bom', {
        code: 'encoding-utf8-bom',
        count: 1,
        labelKey: 'encoding-utf8-bom',
        fallbackLabel: 'UTF-8 BOM (EF BB BF) ready for Excel & store import',
        token: 'EF BB BF',
      });
    }

    fixedGroups.push(...groupMap.values());

    if (blockingItems.length === 0 && verifiedBytes) {
      fixedCsvBytes = ensureUtf8Bom(verifiedBytes);
      fixedHeaders = result.headers;
      fixedRowsData = result.rows.map(r => r.after);
    }

    buildAuditJson = async () => JSON.stringify({
      filename,
      platform: result.platform,
      detectedEncoding: result.detectedEncoding,
      rowCount: result.rows.length,
      canDownload: blockingItems.length === 0 && result.canDownload,
      fixedCount: result.changes.length,
      manualReviewCount: blockingItems.length,
      changes: result.changes.slice(0, 200).map(change => ({ ...change, row: toOriginalRow(change.row) })),
      issues: result.issues.slice(0, 200).map(issue => ({ ...issue, row: toOriginalRow(issue.row) })),
      ...(variantIssues.length > 0 && { variantMatrix: variantIssues }),
      ...(catalogAuditIssues.length > 0 && { guardrails: catalogAuditIssues }),
      ...(normalizations.length > 0 && { catalogNormalizations: normalizations }),
    }, null, 2) + '\n';
  }

  onStep?.(3);

  const dedupedBlockers: SimpleBlockingItem[] = [];
  const seenBlockers = new Set<string>();
  for (const item of blockingItems.sort((a, b) => a.row - b.row)) {
    const location = item.code.startsWith('variant-') || catalogIssueCodes.has(item.code)
      ? `${item.row}:${item.column}` : item.row;
    const key = `${location}:${item.code}:${item.rawToken ?? ''}`;
    if (seenBlockers.has(key)) continue;
    seenBlockers.add(key);
    dedupedBlockers.push(item);
  }

  const fixedCount = fixedGroups.reduce((sum, group) => sum + group.count, 0);
  const blockedRows = new Set(dedupedBlockers.map(item => item.row));
  const status: 'pass' | 'blocked' = dedupedBlockers.length === 0 && fixedCsvBytes !== null ? 'pass' : 'blocked';

  const buildReviewXlsx = (copy: SimpleReviewXlsxCopy): Uint8Array => {
    const issuesByRow = new Map<number, SimpleBlockingItem[]>();
    for (const item of dedupedBlockers) {
      const list = issuesByRow.get(item.row) ?? [];
      list.push(item);
      issuesByRow.set(item.row, list);
    }
    const flaggedRows: XlsxExportRow[] = [];
    const cleanRows: XlsxExportRow[] = [];
    const reviewRows = skippedBannerRows > 0 && issuesByRow.has(edited.headerLine)
      ? [{ line: edited.headerLine, cells: edited.headers }, ...edited.rows]
      : edited.rows;
    for (const entry of reviewRows) {
      const rowIssues = issuesByRow.get(entry.line);
      if (rowIssues?.length) {
        const actions = rowIssues.map(i => copy.formatTitle(i)).join(' | ');
        const cols = [...new Set(rowIssues.map(i => i.column).filter(Boolean))].join(', ');
        const details = rowIssues
          .map(i => `${copy.formatDetail(i)}${i.rawToken ? ` [${i.rawToken}]` : ''}`)
          .join(' | ');
        flaggedRows.push({ cells: [String(entry.line), actions, cols, details, ...entry.cells], highlight: 'red' });
      } else {
        cleanRows.push({ cells: [String(entry.line), '', '', '', ...entry.cells], highlight: 'none' });
      }
    }
    return buildSimpleXlsx(
      copy.sheetName,
      [copy.rowHeader, copy.actionHeader, copy.columnHeader, copy.detailsHeader, ...edited.headers],
      [...flaggedRows, ...cleanRows],
    );
  };

  const buildFixedXlsx =
    status === 'pass' && fixedCsvBytes !== null
      ? (sheetName = 'Fixed Catalog') =>
          buildSimpleXlsx(sheetName, fixedHeaders, fixedRowsData.map(cells => ({ cells, highlight: 'none' })))
      : null;

  return {
    status,
    filename,
    fixedFilename,
    fixedXlsxFilename,
    reviewXlsxFilename,
    rollbackFilename,
    auditFilename,
    fileBytes: bytes.byteLength,
    rowCount,
    platform,
    detectedPlatform,
    ...workbookSelection,
    detectedEncoding,
    fixedCount,
    blockedRowCount: blockedRows.size || dedupedBlockers.length,
    fixedGroups,
    blockingItems: dedupedBlockers,
    fixedCsvBytes: status === 'pass' ? fixedCsvBytes : null,
    buildFixedXlsx,
    buildReviewXlsx,
    rollbackCsvBytes,
    buildAuditJson,
  };
}

function makeFileBlockedResult(
  filename: string,
  bytes: Uint8Array,
  titleKey: FileBlocker,
  detail: string,
  workbookSelection: WorkbookSelection = { worksheets: [] },
): SimpleTriageResult {
  const stem = baseFileStem(filename);
  const blocker: SimpleBlockingItem = {
    id: `${titleKey}-1`,
    row: 1,
    column: '',
    code: titleKey,
    titleKey,
    fallbackTitle: 'File could not be parsed',
    detail,
    canEdit: false,
    canSkip: false,
  };
  return {
    status: 'blocked',
    filename,
    fixedFilename: `${stem}.fixed.csv`,
    fixedXlsxFilename: `${stem}.fixed.xlsx`,
    reviewXlsxFilename: `${stem}-review-needed.xlsx`,
    rollbackFilename: `${stem}.original-backup.csv`,
    auditFilename: `${stem}-audit.json`,
    fileBytes: bytes.byteLength,
    rowCount: 0,
    platform: 'generic-csv',
    detectedPlatform: 'generic-csv',
    ...workbookSelection,
    detectedEncoding: 'unknown',
    fixedCount: 0,
    blockedRowCount: 1,
    fixedGroups: [],
    blockingItems: [blocker],
    fixedCsvBytes: null,
    buildFixedXlsx: null,
    buildReviewXlsx: (copy: SimpleReviewXlsxCopy) =>
      buildSimpleXlsx(
        copy.sheetName,
        [copy.rowHeader, copy.actionHeader, copy.columnHeader, copy.detailsHeader, 'File'],
        [{ cells: ['1', copy.formatTitle(blocker), '', copy.formatDetail(blocker), filename], highlight: 'red' }],
      ),
    rollbackCsvBytes: titleKey === 'legacy-xls' ? bytes : null,
    buildAuditJson: async () => JSON.stringify({ filename, status: 'blocked', issues: [blocker] }, null, 2) + '\n',
  };
}
