import { auditTaxAndCurrency, isAccountingHeader, isTaxRateHeader, type TaxCurrencyFix, type TaxCurrencyIssue } from '../../core/accounting/tax-currency-guard';
import { sha256 } from '../../core/audit/custody';
import { auditBarcodes, isBarcodeHeader, isCatalogSkuHeader, type BarcodeFix, type BarcodeIssue } from '../../core/catalog/barcode-guard';
import { catalogHeaderKey } from '../../core/catalog/guard-columns';
import { auditListingHygiene, isListingIdentityHeader, type ListingHygieneFix, type ListingHygieneIssue } from '../../core/catalog/listing-hygiene-guard';
import { auditMediaAndStock, type MediaStockFix, type MediaStockIssue } from '../../core/catalog/media-stock-guard';
import { auditShippingAndHandles, type ShippingFix, type ShippingIssue } from '../../core/catalog/shipping-guard';
import { decodeCsv, hasMalformedCsvQuotes, parseCsv, serializeCsvRecords, type CsvRecord } from '../../core/csv';
import { maxEvidenceHeaders, maxEvidenceRows, maxEvidenceSourceBytes } from '../../core/csv-evidence';
import { decodeSource, findMojibake, transcodeDelimiters, type TranscodeDelimiter } from '../../core/encoding/mojibake-inspector';
import { guardSpreadsheetCell } from '../../core/formula-guard';
import { repairCsvWithBytes } from '../../core/index';
import { createMenaCatalogAudit, runMenaCatalogPreflight } from '../../core/mena-catalog/engine';
import type { MenaCatalogDiagnostic } from '../../core/mena-catalog/types';
import { auditPriceGuardrails, type PriceGuardrailIssue } from '../../core/pricing/price-guardrails';
import { quickBooksAliases } from '../../core/profiles/quickbooks-bank';
import { shopifyAliases } from '../../core/profiles/shopify-products';
import { stripePayPalAliases } from '../../core/profiles/stripe-paypal';
import { canonicalHeader, type HeaderAliases } from '../../core/table';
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
  columnIndex?: number;
  value: string;
}

export interface SimpleAnalyzeOptions {
  overridePlatform?: SimplePlatformKind;
  worksheet?: string;
  edits?: readonly SimpleInlineEdit[];
  skippedRows?: readonly number[];
}

type CatalogFix = MediaStockFix | BarcodeFix | ShippingFix | ListingHygieneFix;
type GuardrailFix = CatalogFix | TaxCurrencyFix;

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
    | GuardrailFix['code']
    | 'generic-fix';
  fallbackLabel: string;
  before?: string;
  after?: string;
  token?: string;
}

export interface SimpleBlockingItem {
  id: string;
  row: number;
  endRow?: number;
  column: string;
  columnIndex?: number;
  code: string;
  titleKey:
    | 'price-invalid'
    | 'title-garbled'
    | 'duplicate-sku'
    | 'sku-scientific'
    | 'date-ambiguous'
    | 'formula-cell'
    | 'formula-risk'
    | 'invalid-csv'
    | 'ambiguous-encoding'
    | 'ambiguous-delimiter'
    | 'ambiguous-platform'
    | 'xlsx-identifier-number-format'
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
    | ListingHygieneIssue['code']
    | TaxCurrencyIssue['code']
    | 'generic-blocker';
  fallbackTitle: string;
  detail: string;
  rawToken?: string;
  suggestedToken?: string;
  suggestedFix?: string;
  relatedRow?: number;
  expectedCheckDigit?: string;
  expectedUnit?: ShippingIssue['expectedUnit'];
  expectedTotal?: TaxCurrencyIssue['expectedTotal'];
  limit?: ListingHygieneIssue['limit'];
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
  rollbackMimeType: string;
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
const UTF8_BOM = new Uint8Array([0xef, 0xbb, 0xbf]);
const encoder = new TextEncoder();
const nativeAliases = {
  'shopify-products': shopifyAliases,
  'quickbooks-bank': quickBooksAliases,
  'stripe-paypal': stripePayPalAliases,
};
const nativeMediaIssueCodes = new Set(['invalid-image-url', 'invalid-images', 'invalid-inventory-qty', 'invalid-quantity']);
const guardrailFixLabels: Record<GuardrailFix['code'], string> = {
  'arabic-indic-digits': 'Arabic-Indic digits converted to 0–9',
  'image-url-whitespace': 'Whitespace trimmed from image URLs',
  'barcode-separators': 'Spaces and dashes removed from valid barcodes',
  'weight-unit-suffix': 'Matching shipping weight units removed',
  'listing-hidden-characters': 'Invisible formatting marks removed',
  'listing-whitespace': 'Extra spacing removed from titles and tags',
  'currency-amount-normalized': 'Accounting amount formatting cleaned',
  'tax-rate-normalized': 'Tax percentages kept as displayed',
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

function detectPlatform(headers: readonly string[]): SimplePlatformKind | 'ambiguous' {
  const set = new Set(headers.map(normalizeHeader));
  const has = (...names: string[]) => names.some(name => set.has(name));

  const storefront =
    has('handle', 'url handle', 'variant sku', 'variant price') ? 'shopify-products' :
    has('arabic name', 'اسم المنتج بالعربي') && has('price', 'السعر', 'stock', 'المخزون') && has('sku', 'رمز المخزون (sku)') ? 'zid-v1' :
    has('product name', 'اسم المنتج') && has('price', 'السعر') && has('sku', 'رمز المنتج (sku)') ? 'salla-v1' :
    has('title') && has('price') ? 'shopify-products' : undefined;
  if (has('balance_transaction_id', 'balance transaction id', 'created_utc', 'created (utc)', 'created date (utc)') ||
    (has('balance impact') && has('transaction id', 'name'))) return storefront ? 'ambiguous' : 'stripe-paypal';
  const payments = new Set(headers.map(header => canonicalHeader(header, stripePayPalAliases)));
  const isPaymentFile = ['Gross', 'Fee', 'Net'].every(header => payments.has(header));
  const bank = new Set(headers.map(header => canonicalHeader(header, quickBooksAliases)));
  const isBankFile = bank.has('Date') && bank.has('Description') &&
    (bank.has('Amount') || (bank.has('Debit') && bank.has('Credit')) || (bank.has('Money In') && bank.has('Money Out')));
  if ((isPaymentFile && isBankFile) || (storefront && (isPaymentFile || isBankFile))) return 'ambiguous';
  if (isPaymentFile) return 'stripe-paypal';
  if (isBankFile) return 'quickbooks-bank';
  return storefront ?? 'generic-csv';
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
  if (code === 'invalid-csv' || code === 'ambiguous-encoding' || code === 'ambiguous-delimiter') return code;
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

function findColumnIndex(headers: readonly string[], columnName: string, aliases?: HeaderAliases): number | undefined {
  if (columnName.trim() === '') return undefined;
  if (!aliases) {
    const exact = headers.indexOf(columnName);
    if (exact >= 0) return headers.lastIndexOf(columnName) === exact ? exact : undefined;
  }
  const key = (header: string) => aliases ? canonicalHeader(header, aliases).toLowerCase() : normalizeHeader(header);
  const target = key(columnName);
  if (!target) return undefined;
  let match: number | undefined;
  for (const [index, header] of headers.entries()) {
    if (key(header) !== target) continue;
    if (match !== undefined) return undefined;
    match = index;
  }
  return match;
}

function delimitedHeaderIndex(records: readonly CsvRecord[], delimiter: TranscodeDelimiter): number {
  const candidates = records.slice(0, headerScanLimit).filter(record => record.line <= headerScanLimit);
  const candidate = detectHeaderRowIndex(candidates.map(({ cells }) => cells));
  if (!candidate) return 0;
  return records.slice(0, candidate + 1).some(record => record.parseError || hasMalformedCsvQuotes(record, delimiter))
    ? 0 : candidate;
}

function readSourceTable(text: string, explicitDelimiter?: TranscodeDelimiter):
  { records: CsvRecord[]; skippedBannerRows: number; delimiter: TranscodeDelimiter } | { error: string } | { ambiguous: true } {
  let breaks = 0;
  let separators = 0;
  let headerPreviewEnd = text.length;
  for (const match of text.matchAll(/\r\n|[\r\n,;\t]/g)) {
    if (match[0][0] === '\n' || match[0][0] === '\r') {
      if (++breaks === headerScanLimit) headerPreviewEnd = match.index + match[0].length;
      if (breaks > 250_000) return { error: 'Use at most 250,000 physical line breaks.' };
    } else if (++separators > 2_000_000) {
      return { error: 'Use at most 2,000,000 delimiter characters.' };
    }
  }
  const read = (delimiter: TranscodeDelimiter) => {
    const { records } = parseCsv(text, delimiter);
    const headerIndex = delimitedHeaderIndex(records, delimiter);
    return { records: records.slice(headerIndex), skippedBannerRows: headerIndex > 0 ? records[headerIndex].line - 1 : 0, delimiter };
  };
  if (explicitDelimiter) return read(explicitDelimiter);
  const preview = text.slice(0, headerPreviewEnd);
  const candidates = transcodeDelimiters.filter(delimiter => {
    if (!preview.includes(delimiter)) return false;
    const { records } = parseCsv(preview, delimiter);
    return (records[delimitedHeaderIndex(records, delimiter)]?.cells.length ?? 0) > 1;
  });
  if (candidates.length < 2) return read(candidates[0] ?? ',');
  const consistent = candidates.map(read).filter(({ records, delimiter }) => records.every(record =>
    !record.parseError && !hasMalformedCsvQuotes(record, delimiter) && record.cells.length === records[0].cells.length));
  return consistent.length === 1 ? consistent[0] : { ambiguous: true };
}

function applyUserEdits(
  headers: readonly string[],
  sourceRows: readonly CsvRecord[],
  edits: readonly SimpleInlineEdit[],
  skippedRows: readonly number[],
  malformedRows: ReadonlySet<number>,
  aliases?: HeaderAliases,
) {
  const skipSet = new Set(skippedRows);

  const editMap = new Map<number, Map<number, string>>();
  for (const edit of edits) {
    const colIdx = findColumnIndex(headers, edit.column, aliases);
    if (colIdx === undefined || (edit.columnIndex !== undefined &&
      (edit.columnIndex !== colIdx || headers[colIdx] !== edit.column)) || malformedRows.has(edit.row)) continue;
    let rowEdits = editMap.get(edit.row);
    if (!rowEdits) {
      rowEdits = new Map<number, string>();
      editMap.set(edit.row, rowEdits);
    }
    rowEdits.set(colIdx, edit.value);
  }

  let appliedEdits = 0;
  let skippedCount = 0;
  const rows: CsvRecord[] = [];
  for (const record of sourceRows) {
    const { line } = record;
    if (skipSet.has(line) && !malformedRows.has(line)) {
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
    rows.push({ ...record, cells });
  }

  return {
    rows,
    editsByLine: editMap,
    appliedEdits,
    skippedCount,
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
      'silk-dress-01,  真丝法式连衣裙  ,00123,"¥1,299.00",yes',
      'ceramic-mug-02,  景德镇手工陶瓷杯  ,00215,"¥145.00",yes',
      'walnut-lamp-03,胡桃木充电台灯,00310,待确认价格,yes',
      'tea-set-04,æ‰‹å·¥èŒ¶å…· Â· ç¤¼ç›’ç‰ˆ,00412,"¥220.00",yes',
      'travel-tray-05,头层牛皮收纳盘,00456,"¥185.00",yes',
      'travel-tray-mini-06,头层牛皮迷你盘,00456,"¥95.00",yes',
      'brass-kettle-07,  手工黄铜手冲壶  ,00789,"¥1,450.00",yes',
      'linen-pillow-08,亚麻纯色抱枕套,00881,"¥89.00",yes',
    ];
    return {
      filename: 'products-zh-sample.csv',
      bytes: encoder.encode(lines.join('\r\n') + '\r\n'),
    };
  }
  const lines = [
    'Handle,Title,Variant SKU,Variant Price,Published',
    'classic-linen-shirt,  Classic Linen Shirt  ,00123,"$1,299.00",yes',
    'stoneware-coffee-mug,  Stoneware Coffee Mug  ,00215,"$48.50",yes',
    'walnut-desk-lamp,Walnut Desk Lamp,00310,call for price,yes',
    'cafe-espresso-set,CafÃ© Espresso Set,00412,"$125.00",yes',
    'leather-travel-tray,Leather Travel Tray,00456,"$85.00",yes',
    'leather-travel-tray-mini,Leather Travel Tray Mini,00456,"$55.00",yes',
    'brushed-brass-kettle,  Brushed Brass Kettle  ,00789,"$149.00",yes',
    'cotton-throw-pillow,Cotton Throw Pillow,00881,"$39.00",yes',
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
      'silk-dress-01,  真丝法式连衣裙  ,00123,"¥1,299.00",yes',
      'ceramic-mug-02,  景德镇手工陶瓷杯  ,00215,"¥145.00",yes',
      'walnut-lamp-03,胡桃木充电台灯,00310,"¥340.00",yes',
      'tea-set-04,手工茶具 · 礼盒版,00412,"¥220.00",yes',
      'travel-tray-05,头层牛皮收纳盘,00456,"¥185.00",yes',
      'travel-tray-mini-06,头层牛皮迷你盘,00457,"¥95.00",yes',
      'brass-kettle-07,  手工黄铜手冲壶  ,00789,"¥1,450.00",yes',
      'linen-pillow-08,亚麻纯色抱枕套,00881,"¥89.00",yes',
    ];
    return {
      filename: 'products-zh-clean.csv',
      bytes: encoder.encode(lines.join('\r\n') + '\r\n'),
    };
  }
  const lines = [
    'Handle,Title,Variant SKU,Variant Price,Published',
    'classic-linen-shirt,  Classic Linen Shirt  ,00123,"$1,299.00",yes',
    'stoneware-coffee-mug,  Stoneware Coffee Mug  ,00215,"$48.50",yes',
    'walnut-desk-lamp,Walnut Desk Lamp,00310,"$180.00",yes',
    'cafe-espresso-set,Café Espresso Set,00412,"$125.00",yes',
    'leather-travel-tray,Leather Travel Tray,00456,"$85.00",yes',
    'leather-travel-tray-mini,Leather Travel Tray Mini,00457,"$55.00",yes',
    'brushed-brass-kettle,  Brushed Brass Kettle  ,00789,"$149.00",yes',
    'cotton-throw-pillow,Cotton Throw Pillow,00881,"$39.00",yes',
  ];
  return {
    filename: 'shopify-products-clean.csv',
    bytes: encoder.encode(lines.join('\r\n') + '\r\n'),
  };
}

export async function analyzeSimpleFile(
  input: { filename: string; bytes: Uint8Array; mimeType?: string },
  options: SimpleAnalyzeOptions = {},
  onStep?: (stepIndex: number) => void,
): Promise<SimpleTriageResult> {
  const { filename, bytes } = input;
  const stem = baseFileStem(filename);
  const fixedFilename = `${stem}.fixed.csv`;
  const fixedXlsxFilename = `${stem}.fixed.xlsx`;
  const reviewXlsxFilename = `${stem}-review-needed.xlsx`;
  const auditFilename = `${stem}-audit.json`;

  onStep?.(0);

  const zippedWorkbook = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const compoundWorkbook = isCompoundWorkbook(bytes);
  const legacyWorkbook = compoundWorkbook && bytes.length >= 512;
  const isWorkbook = legacyWorkbook || zippedWorkbook || /\.xlsx$/i.test(filename);
  const rollbackMimeType = input.mimeType || (compoundWorkbook || (/\.xls$/i.test(filename) && !zippedWorkbook)
    ? 'application/vnd.ms-excel' : isWorkbook ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    : /\.tsv$/i.test(filename) ? 'text/tab-separated-values' : /\.txt$/i.test(filename) ? 'text/plain'
    : /\.csv$/i.test(filename) ? 'text/csv' : 'application/octet-stream');
  const blockedFile = (code: string, detail: string, titleKey?: SimpleBlockingItem['titleKey']) =>
    makeFileBlockedResult(filename, bytes, rollbackMimeType, code, detail, workbookSelection, titleKey);
  const legacyConversion = 'Save an Excel 97–2003 workbook or a fresh .xlsx or UTF-8 CSV copy in Excel, then try again.';
  let workbookSelection: WorkbookSelection = { worksheets: [] };
  if (!legacyWorkbook && (compoundWorkbook || (/\.xls$/i.test(filename) && !zippedWorkbook))) {
    return blockedFile('legacy-xls', legacyConversion, 'legacy-xls');
  }

  let records: CsvRecord[];
  let delimiter: TranscodeDelimiter = ',';
  let detectedEncoding: string = 'utf-8';
  let skippedBannerRows = 0;
  const xlsxBlockers: SimpleBlockingItem[] = [];
  const scientificCells = new Map<number, Set<number>>();
  const percentCells = new Map<number, Set<number>>();
  const currencyCells = new Map<number, Map<number, string>>();

  if (isWorkbook) {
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
      if (!sheet) return blockedFile('unavailable-worksheet', 'Choose a visible worksheet in the Excel workbook.', 'unavailable-worksheet');
      const headerIndex = sheet.headerRowIndex ?? 0;
      const rows = sheet.rows.slice(headerIndex);
      if (rows.length < 2) return blockedFile('empty-worksheet', 'Choose a worksheet with at least one row below the headers.', 'empty-worksheet');
      const width = headerIndex > 0
        ? rows.reduce((greatest, row) => Math.max(greatest, row.cells.length), 0)
        : sheet.columnCount;
      if (rows.length * width > 2_000_000) {
        return blockedFile('worksheet-too-large', 'Choose a smaller worksheet or split it into smaller files.', 'worksheet-too-large');
      }
      const header = rows[0];
      const headerLabels = Array.from({ length: width }, (_, index) => header.cells[index]?.value ?? '');
      const editableColumns = headerLabels.map((label, col) => findColumnIndex(headerLabels, label) === col);
      if (sheet.headerRowIndex !== undefined) skippedBannerRows = header.line - 1;
      records = rows.map(row => {
        const outRow: string[] = [];
        for (let col = 0; col < width; col++) {
          const cell = row.cells[col];
          const column = headerLabels[col];
          const colName = column || `Column ${col + 1}`;
          const canEdit = row !== header && editableColumns[col];
          const identifier = row !== header && (isBarcodeHeader(column) || isCatalogSkuHeader(column));
          if (!cell || cell.kind === 'missing') {
            outRow.push('');
          } else if (cell.kind === 'formula') {
            xlsxBlockers.push({
              id: `xlsx-formula-${row.line}-${col}`,
              row: row.line,
              column: colName,
              columnIndex: col,
              code: 'xlsx-formula-cell',
              titleKey: 'formula-cell',
              fallbackTitle: 'Formula cell cannot be guessed',
              detail: 'Enter the verified plain value here or replace the formula in Excel.',
              rawToken: cell.formula ?? '=...',
              canEdit,
              canSkip: row !== header,
            });
            outRow.push('');
          } else if (identifier && !cell.scientific && 'numberFormat' in cell && typeof cell.numberFormat === 'string') {
            xlsxBlockers.push({
              id: `xlsx-identifier-number-format-${row.line}-${col}`,
              row: row.line, column: colName, columnIndex: col,
              code: 'xlsx-identifier-number-format', titleKey: 'xlsx-identifier-number-format',
              fallbackTitle: 'Excel identifier format needs review',
              detail: `Check the identifier displayed in Excel and enter it as plain text. Source number format: ${cell.numberFormat}.`,
              rawToken: cell.value ?? undefined, canEdit, canSkip: true,
            });
            outRow.push(cell.value ?? '');
          } else if (row !== header && cell.percentFormat && isTaxRateHeader(headerLabels[col])) {
            let columns = percentCells.get(row.line);
            if (!columns) percentCells.set(row.line, columns = new Set());
            columns.add(col);
            outRow.push(cell.value ?? '');
          } else if (cell.kind === 'unsupported') {
            xlsxBlockers.push({
              id: `xlsx-unsupported-${row.line}-${col}`,
              row: row.line,
              column: colName,
              columnIndex: col,
              code: 'xlsx-unsupported-cell',
              titleKey: 'generic-blocker',
              fallbackTitle: 'Unsupported Excel cell type',
              detail: 'Enter plain text or a number to replace this unsupported cell.',
              canEdit,
              canSkip: row !== header,
            });
            outRow.push('');
          } else {
            if (identifier && cell.scientific) {
              let columns = scientificCells.get(row.line);
              if (!columns) scientificCells.set(row.line, columns = new Set());
              columns.add(col);
            }
            if (row !== header && cell.currency && isAccountingHeader(column)) {
              let columns = currencyCells.get(row.line);
              if (!columns) currencyCells.set(row.line, columns = new Map());
              columns.set(col, cell.currency);
            }
            outRow.push((identifier && 'identifierDisplay' in cell ? cell.identifierDisplay : undefined) ?? cell.value ?? '');
          }
        }
        return { line: row.line, cells: outRow, raw: '' };
      });
    } catch (error) {
      const errorCode = error instanceof Error ? error.message : '';
      if (errorCode === 'encrypted-workbook') {
        return blockedFile('encrypted-workbook', 'Open the workbook in Excel and save an unprotected copy before uploading it.', 'encrypted-workbook');
      }
      if (errorCode === 'unsupported-xls') return blockedFile('legacy-xls', legacyConversion, 'legacy-xls');
      return blockedFile('invalid-xlsx', 'Save a fresh .xlsx or CSV UTF-8 copy in Excel, then try again.', 'invalid-xlsx');
    }
  } else {
    const decoded = decodeSource(bytes);
    if ('diagnostic' in decoded) return blockedFile(decoded.diagnostic.code, decoded.diagnostic.message);
    detectedEncoding = decoded.encoding;
    const source = readSourceTable(decoded.text, /\.tsv$/i.test(filename) ? '\t' : undefined);
    if ('error' in source) return blockedFile('source-complexity-limit', source.error);
    if ('ambiguous' in source) return blockedFile('ambiguous-delimiter', 'Save a copy with one unambiguous delimiter, then upload it again.');
    ({ records, delimiter, skippedBannerRows } = source);
  }

  const [headerRecord, ...sourceRows] = records;
  const headerCells = headerRecord?.cells ?? [];
  const headerLine = headerRecord?.line ?? 1;
  const detected = detectPlatform(headerCells);
  const detectedPlatform = detected === 'ambiguous' ? 'generic-csv' : detected;
  const platform = options.overridePlatform ?? detectedPlatform;
  const ambiguousPlatform = detected === 'ambiguous' && !options.overridePlatform;
  const aliases = platform in nativeAliases ? nativeAliases[platform as keyof typeof nativeAliases] : undefined;
  const malformedRecords = isWorkbook ? [] : records.filter(record => record.parseError || hasMalformedCsvQuotes(record, delimiter));
  const malformedRows = new Set(malformedRecords.map(({ line }) => line));
  const edits = options.edits ?? [];
  const skippedRows = options.skippedRows ?? [];
  const edited = applyUserEdits(headerCells, sourceRows, edits, skippedRows, malformedRows, aliases);
  const readableRows = malformedRows.size === 0 ? edited.rows : edited.rows.filter(({ line }) => !malformedRows.has(line));
  const catalogInput = platform === 'shopify-products' || platform === 'salla-v1' || platform === 'zid-v1' ||
    (platform === 'generic-csv' && headerCells.some(isListingIdentityHeader))
    ? { platform, headers: headerCells, rows: readableRows }
    : undefined;
  const shipping = catalogInput && auditShippingAndHandles(catalogInput);
  const listing = catalogInput && auditListingHygiene({ ...catalogInput, rows: shipping?.rows ?? readableRows });
  const media = catalogInput && auditMediaAndStock({ ...catalogInput, rows: listing?.rows ?? readableRows });
  if (edited.appliedEdits > 0) {
    for (const [line, columns] of edited.editsByLine) {
      for (const column of columns.keys()) {
        scientificCells.get(line)?.delete(column);
        percentCells.get(line)?.delete(column);
        currencyCells.get(line)?.delete(column);
      }
    }
  }
  const barcodes = catalogInput && auditBarcodes({ ...catalogInput, rows: media?.rows ?? readableRows, scientificCells });
  const catalogFixes: CatalogFix[] = [
    ...(shipping?.fixes ?? []), ...(listing?.fixes ?? []), ...(media?.fixes ?? []), ...(barcodes?.fixes ?? []),
  ];
  const catalogRows = barcodes?.rows ?? readableRows;
  const accounting = auditTaxAndCurrency({
    headers: headerCells, rows: catalogRows, headerLine, percentCells, currencyCells,
    currencyProjection: platform === 'quickbooks-bank' ? 'amount-only' : 'keep-currency',
  });
  const proposedFixes = [...catalogFixes, ...accounting.fixes];
  const preparedRows = accounting.rows;
  const normalization = proposedFixes.length > 0 && malformedRows.size === 0;
  const workingRows = normalization ? preparedRows : readableRows;
  const matrix = [headerCells, ...workingRows.map(row => row.cells)];
  const workingText = serializeCsvRecords(matrix, 'shopify-products', ',', isWorkbook || headerCells.length === 1);
  const workingCsvBytes = encoder.encode(detectedEncoding === 'utf-8-bom' ? '\ufeff' + workingText : workingText);

  onStep?.(1);
  const mojibake = findMojibake([{ line: headerLine, cells: headerCells }, ...workingRows], Infinity);

  const workingLineToOriginal = new Map<number, number>();
  let workingLine = 1;
  for (const [index, cells] of matrix.entries()) {
    workingLineToOriginal.set(workingLine, index === 0 ? headerLine : workingRows[index - 1].line);
    workingLine += 1 + cells.reduce((breaks, cell) => breaks + (cell.match(/\r\n|\r|\n/g)?.length ?? 0), 0);
  }
  const toOriginalRow = (workingRow: number) => workingLineToOriginal.get(workingRow) ?? workingRow;
  const isDataRow = (originalRow: number) => originalRow > headerLine;

  onStep?.(2);

  const fixedGroups: SimpleFixedGroup[] = [];
  const blockingItems: SimpleBlockingItem[] = [];
  for (const record of malformedRecords) {
    const row = record.line;
    const breaks = record.raw.replace(/(?:\r\n|\r|\n)$/, '').match(/\r\n|\r|\n/g)?.length ?? 0;
    blockingItems.push({
      id: `source-invalid-csv-${row}`, row, ...(breaks > 0 && { endRow: row + breaks }), column: '', code: 'invalid-csv', titleKey: 'invalid-csv',
      fallbackTitle: 'Malformed source row', detail: 'Correct the source CSV quoting and upload the repaired file.',
      rawToken: record.raw, canEdit: false, canSkip: false,
    });
  }
  if (ambiguousPlatform) blockingItems.push({
    id: 'ambiguous-platform', row: headerLine, column: '', code: 'ambiguous-platform', titleKey: 'ambiguous-platform',
    fallbackTitle: 'Multiple platforms match', detail: 'Choose the intended platform using the platform selector.',
    canEdit: false, canSkip: false,
  });
  if (skippedBannerRows > 0) {
    fixedGroups.push({
      code: 'leading-banner-rows',
      count: skippedBannerRows,
      labelKey: 'leading-banner-rows',
      fallbackLabel: `Skipped ${skippedBannerRows} leading banner rows`,
    });
  }

  const normalizations = normalization ? proposedFixes : [];
  const groupedFixes = new Map<string, SimpleFixedGroup>();
  const sourceValues = new Map<string, string>();
  for (const fix of normalizations) {
    const location = catalogLocation(fix.rowNumber, fix.column);
    if (!sourceValues.has(location)) sourceValues.set(location, fix.before);
    const group = groupedFixes.get(fix.code);
    if (group) group.count++;
    else groupedFixes.set(fix.code, {
      code: fix.code, labelKey: fix.code, count: 1,
      fallbackLabel: guardrailFixLabels[fix.code],
      before: fix.before, after: fix.after,
    });
  }
  fixedGroups.push(...groupedFixes.values());

  const priceIssues = catalogInput
    ? auditPriceGuardrails({ ...catalogInput, rows: workingRows })
    : [];
  const mediaIssues = media?.issues ?? [];
  const barcodeIssues = barcodes?.issues ?? [];
  const guardrailIssues = [
    ...priceIssues, ...mediaIssues, ...barcodeIssues, ...(shipping?.issues ?? []), ...(listing?.issues ?? []), ...accounting.issues,
  ].map(issue => ({
    ...issue, rawValue: sourceValues.get(catalogLocation(issue.rowNumber, issue.column)) ?? issue.rawValue,
  }));
  const guardrailEvidence = {
    ...(normalization && catalogFixes.length > 0 && { catalogNormalizations: catalogFixes }),
    ...(normalization && accounting.fixes.length > 0 && { accountingNormalizations: accounting.fixes }),
    ...(accounting.currencyEvidence.length > 0 && { currencyEvidence: accounting.currencyEvidence }),
  };
  const mediaLocations = new Set(mediaIssues.map(issue => catalogLocation(issue.rowNumber, issue.column)));
  const scientificSkuLocations = new Set(barcodeIssues.filter(issue => issue.code === 'scientific-sku')
    .map(issue => catalogLocation(issue.rowNumber, issue.column)));
  const repeatsCatalogFinding = (code: string, row: number, column: string) =>
    (nativeMediaIssueCodes.has(code) && mediaLocations.has(catalogLocation(row, column))) ||
    ((code === 'scientific-identifier' || code === 'scientific-sku') && scientificSkuLocations.has(catalogLocation(row, column)));
  for (const issue of guardrailIssues) {
    const columnIndex = findColumnIndex(headerCells, issue.column, aliases);
    blockingItems.push({
      id: `${issue.code}-${issue.rowNumber}-${issue.column}`,
      row: issue.rowNumber,
      column: issue.column,
      columnIndex,
      code: issue.code,
      titleKey: issue.code === 'scientific-sku' ? 'sku-scientific' : issue.code,
      fallbackTitle: 'Check the source value',
      detail: 'Verify the value in the original file before exporting.',
      rawToken: issue.rawValue,
      ...('relatedRow' in issue && { relatedRow: issue.relatedRow }),
      ...('expectedCheckDigit' in issue && { expectedCheckDigit: issue.expectedCheckDigit }),
      ...('expectedUnit' in issue && { expectedUnit: issue.expectedUnit }),
      ...('expectedTotal' in issue && { expectedTotal: issue.expectedTotal }),
      ...('limit' in issue && { limit: issue.limit }),
      canEdit: isDataRow(issue.rowNumber) && columnIndex !== undefined,
      canSkip: isDataRow(issue.rowNumber),
    });
  }

  const variantIssues = platform === 'shopify-products' || platform === 'salla-v1' || platform === 'zid-v1'
    ? auditVariantMatrix({ platform, headers: headerCells, rows: normalization ? catalogRows : readableRows })
    : [];
  const missingParentRows = new Set<number>();
  for (const item of variantIssues) {
    if (item.code === 'variant-missing-parent-title') missingParentRows.add(item.rowNumber);
    const columnIndex = findColumnIndex(headerCells, item.column, aliases);
    const fallbackTitle = item.code === 'variant-duplicate-options' ? 'Duplicate variant options' :
      item.code === 'variant-missing-option' ? 'Variant option is missing' : 'Parent product title is missing';
    blockingItems.push({
      id: `${item.code}-${item.rowNumber}-${item.column}`,
      row: item.rowNumber,
      column: item.column,
      columnIndex,
      code: item.code,
      titleKey: item.code,
      fallbackTitle,
      detail: fallbackTitle,
      rawToken: item.rawValue,
      relatedRow: item.relatedRow,
      canEdit: columnIndex !== undefined,
      canSkip: true,
    });
  }

  // Keep XLSX blockers only if their row wasn't edited or skipped
  const skippedSet = new Set(skippedRows);
  for (const xb of xlsxBlockers) {
    const confirmed = xb.canEdit && xb.columnIndex !== undefined && edited.editsByLine.get(xb.row)?.has(xb.columnIndex);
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

  for (const hit of mojibake) {
    const columnIndex = hit.column - 1;
    const column = headerCells[columnIndex] || `Column ${hit.column}`;
    blockingItems.push({
      id: `mojibake-${hit.line}-${hit.column}`,
      row: hit.line, column, columnIndex,
      code: 'suspected-mojibake',
      titleKey: 'title-garbled',
      fallbackTitle: 'Text is garbled (mojibake)',
      detail: `Suggested reading: ${hit.after}`,
      rawToken: hit.before,
      suggestedToken: hit.after,
      suggestedFix: hit.after,
      canEdit: isDataRow(hit.line) && findColumnIndex(headerCells, column, aliases) === columnIndex,
      canSkip: isDataRow(hit.line),
    });
  }

  // Inspect the cells that would actually be emitted, including retained native
  // headings and text rewritten by the platform rules. Keep signed decimals.
  const checkFormulaRow = (row: number, cells: readonly string[], resolveColumn: (index: number) => number | undefined, outputHeaders: readonly string[]) => {
    for (const [index, rawToken] of cells.entries()) {
      if (guardSpreadsheetCell(rawToken) === rawToken) continue;
      const columnIndex = resolveColumn(index);
      const column = (columnIndex === undefined ? outputHeaders[index] : headerCells[columnIndex]) || `Column ${index + 1}`;
      const dataRow = isDataRow(row);
      blockingItems.push({
        id: `formula-risk-${row}-${index}`, row, column, columnIndex, rawToken,
        code: 'formula-risk', titleKey: 'formula-risk', fallbackTitle: 'Spreadsheet formula risk',
        detail: 'Verify the original value and enter safe plain text before exporting.',
        canEdit: dataRow && columnIndex !== undefined && findColumnIndex(headerCells, column, aliases) === columnIndex,
        canSkip: dataRow,
      });
    }
  };
  let rowCount = edited.rows.length;
  let fixedCsvBytes: Uint8Array | null = null;
  let fixedHeaders: readonly string[] = headerCells;
  let fixedRowsData: readonly (readonly string[])[] = [];
  let buildBranchAudit: () => Promise<Record<string, unknown>>;

  if (platform === 'generic-csv') {
    const addIssue = (code: string, detail: string, row = headerLine, canSkip = false) => {
      blockingItems.push({
        id: `enc-${code}-${row}`, row, column: '', code, titleKey: classifyBlockerTitle(code),
        fallbackTitle: code, detail, canEdit: false, canSkip,
      });
    };
    if (!headerRecord || (!isWorkbook && headerRecord.raw === '')) addIssue('missing-records', 'Provide a CSV header.');
    else if (!isWorkbook && headerCells.length === 1 && !/\.tsv$/i.test(filename)) {
      addIssue('undetected-delimiter', 'Provide a table with a recognizable comma, semicolon, or tab delimiter.');
    }
    if (bytes.length > maxEvidenceSourceBytes) addIssue('source-byte-limit', 'Use a source file of at most 16 MiB.');
    if (headerCells.length > maxEvidenceHeaders || edited.rows.length > maxEvidenceRows) {
      addIssue('source-complexity-limit', 'Use at most 512 columns and 100,000 data records.');
    }
    for (const { line, cells } of workingRows) {
      if (cells.length !== headerCells.length) addIssue('row-width', 'Match the number of cells in the header.', line, true);
      checkFormulaRow(line, cells, index => index < headerCells.length ? index : undefined, headerCells);
    }
    checkFormulaRow(headerLine, headerCells, index => index, headerCells);
    if (blockingItems.length === 0) {
      const csv = serializeCsvRecords(matrix, 'generic-csv', ',', headerCells.length === 1);
      const output = ensureUtf8Bom(encoder.encode(csv));
      const checked = decodeSource(output);
      const replay = 'text' in checked ? parseCsv(checked.text).records : [];
      if (replay.length !== matrix.length || !replay.every(({ cells, parseError }, index) =>
        !parseError && cells.length === matrix[index].length && cells.every((cell, col) => cell === matrix[index][col]))) {
        addIssue('roundtrip-failed', 'The export did not reproduce every original cell.');
      } else {
        fixedCsvBytes = output;
        fixedRowsData = workingRows.map(row => row.cells);
        fixedGroups.push({
          code: 'encoding-utf8-bom', count: 1, labelKey: 'encoding-utf8-bom',
          fallbackLabel: 'UTF-8 BOM (EF BB BF) & clean line endings', token: 'EF BB BF',
        });
      }
    }
    buildBranchAudit = async () => ({
      encoding: detectedEncoding, delimiter, columnCount: headerCells.length, mojibake,
      diagnostics: dedupedBlockers.map(({ code, row, column, columnIndex, detail }) =>
        ({ code, line: row, column: columnIndex === undefined ? null : columnIndex + 1, sourceColumn: column, message: detail })),
      custody: {
        sourceSha256: await sha256(bytes), sourceByteLength: bytes.byteLength,
        ...(fixedCsvBytes && { outputSha256: await sha256(fixedCsvBytes), outputByteLength: fixedCsvBytes.byteLength }),
      },
    });
  } else if (platform === 'salla-v1' || platform === 'zid-v1') {
    const menaInput = {
      preset: platform,
      source: { filename, bytes: workingCsvBytes },
      strict: true,
      // This entry issues a single file. Keep the split workflow's smaller default in Advanced.
      maxChunkBytes: 50_000_001,
    };
    const { result } = runMenaCatalogPreflight(menaInput, undefined, undefined, Infinity);
    if (malformedRows.size === 0) rowCount = result.summary.rows;

    const groupMap = new Map<string, SimpleFixedGroup>();
    const nativeDiagnostics: MenaCatalogDiagnostic[] = [];
    for (const diagnostic of result.diagnostics) {
      const diag = { ...diagnostic, rowNumber: toOriginalRow(diagnostic.rowNumber) };
      if (diag.severity !== 'SAFE_AUTO_FIX' && repeatsCatalogFinding(diag.code, diag.rowNumber, diag.column)) continue;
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
        const columnIndex = findColumnIndex(headerCells, colName);
        const isDup = diag.code.includes('duplicate');
        blockingItems.push({
          id: `mena-${diag.code}-${origRow}-${colName}`,
          row: origRow,
          column: colName,
          columnIndex,
          code: diag.code,
          titleKey: classifyBlockerTitle(diag.code),
          fallbackTitle: colName || diag.code,
          detail: diag.message,
          rawToken: diag.before || (isDup ? diag.sku : undefined),
          suggestedFix: isDup && diag.sku ? `${diag.sku}-2` : undefined,
          canEdit: isDataRow(origRow) && columnIndex !== undefined,
          canSkip: isDataRow(origRow),
        });
      }
    }
    fixedGroups.push(...groupMap.values());

    const skuCol = headerCells.findIndex(h => /sku|رمز/i.test(h));
    const leadZero = findLeadingZeroSku(workingRows.map(r => r.cells), skuCol);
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
    buildBranchAudit = async () => {
      const nativeByLocation = new Map(nativeDiagnostics.map(diagnostic =>
        [JSON.stringify([diagnostic.rowNumber, diagnostic.column, diagnostic.code]), diagnostic]));
      const reviewDiagnostics = dedupedBlockers.map(item => {
        const native = nativeByLocation.get(JSON.stringify([item.row, item.column, item.code]));
        return {
          ...native, code: item.code, rowNumber: item.row, column: item.column, message: item.detail,
          severity: native?.severity === 'REVIEW_REQUIRED' ? 'REVIEW_REQUIRED' as const : 'BLOCKER' as const,
          sourceRole: 'current' as const, sourceFile: filename, sku: native?.sku ?? '', variant: native?.variant ?? '',
          before: item.rawToken, relatedRow: item.relatedRow, endRow: item.endRow, columnIndex: item.columnIndex,
        };
      });
      const safeFixes: MenaCatalogDiagnostic[] = [
        ...nativeDiagnostics.filter(diagnostic => diagnostic.severity === 'SAFE_AUTO_FIX')
          .map(diagnostic => ({ ...diagnostic, applied: status === 'pass' && diagnostic.applied })),
        ...normalizations.map(fix => ({
          severity: 'SAFE_AUTO_FIX' as const, code: fix.code, sourceRole: 'current' as const, sourceFile: filename,
          rowNumber: fix.rowNumber, column: fix.column, sku: '', variant: '', message: guardrailFixLabels[fix.code],
          before: fix.before, after: fix.after, applied: status === 'pass',
        })),
      ];
      const reviewRequired = reviewDiagnostics.filter(diagnostic => diagnostic.severity === 'REVIEW_REQUIRED').length;
      const audit = await createMenaCatalogAudit({ ...menaInput, source: { filename, bytes } }, {
        ...result, diagnostics: [...reviewDiagnostics, ...safeFixes],
        ...(status === 'blocked' && { status: 'blocked' as const, parts: [], rollback: null }),
        summary: {
          ...result.summary, rows: rowCount,
          ...(status === 'blocked' && { exportedRows: 0, withheldRows: rowCount }),
          blockers: reviewDiagnostics.length - reviewRequired, reviewRequired,
          safeAutoFixes: safeFixes.length, omittedDiagnostics: 0,
        },
      });
      return JSON.parse(audit);
    };
  } else {
    const corePlatform: PlatformId = platform;
    const repairOptions =
      corePlatform === 'quickbooks-bank'
        ? { qboLayout: '3col' as const, dateOrder: 'auto' as const, qboCreditDebit: 'auto' as const }
        : corePlatform === 'stripe-paypal'
          ? { dateOrder: 'auto' as const, stripePayPalOutput: 'accounting' as const, excludePayPalMemo: false, stripePayPalFeeConvention: 'auto' as const }
          : {};
    const { result, verifiedBytes } = repairCsvWithBytes(workingCsvBytes, filename, corePlatform, repairOptions, []);
    if (malformedRows.size === 0) rowCount = result.rows.length;
    const nativeColumnIndex = (column: string) => findColumnIndex(headerCells, column, aliases);
    const toSourceColumn = (column: string) => {
      const index = nativeColumnIndex(column);
      return index === undefined ? column : headerCells[index];
    };

    // The legacy profile can propose a slug that a homepage listing hold requires the user to verify.
    const listingHolds = new Set(listing?.issues.map(issue => catalogLocation(issue.rowNumber, issue.column)));
    const isHeldListingCell = ({ row, column }: { row: number; column: string }) =>
      listingHolds.has(catalogLocation(toOriginalRow(row), toSourceColumn(column)));
    const reportableChanges = listingHolds.size === 0 ? result.changes : result.changes.filter(change => !isHeldListingCell(change));
    const reportableIssues = listingHolds.size === 0 ? result.issues : result.issues.filter(issue => !issue.autoFixed || !isHeldListingCell(issue));
    const groupMap = new Map<string, SimpleFixedGroup>();
    for (const change of reportableChanges) {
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
    for (const issue of reportableIssues) {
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
        const column = toSourceColumn(issue.column);
        if (repeatsCatalogFinding(issue.code, origRow, column)) continue;
        const columnIndex = nativeColumnIndex(issue.column);
        const canEdit = isDataRow(origRow) && columnIndex !== undefined && issue.editable === true;
        const isDup = issue.code.includes('duplicate');
        blockingItems.push({
          id: `core-${issue.code}-${origRow}-${column}`,
          row: origRow,
          column, columnIndex,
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

    const outputColumnIndexes = result.headers.map(nativeColumnIndex);
    const resolveOutputColumn = (index: number) => outputColumnIndexes[index];
    checkFormulaRow(headerLine, result.headers, resolveOutputColumn, result.headers);
    for (const row of result.rows) checkFormulaRow(toOriginalRow(row.row), row.after, resolveOutputColumn, result.headers);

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

    buildBranchAudit = async () => ({
      canDownload: status === 'pass',
      changes: reportableChanges.map(change => ({ ...change, row: toOriginalRow(change.row), column: toSourceColumn(change.column) })),
      nativeIssues: reportableIssues.map(issue => ({ ...issue, row: toOriginalRow(issue.row), column: toSourceColumn(issue.column) })),
      ...(variantIssues.length > 0 && { variantMatrix: variantIssues }),
    });
  }

  onStep?.(3);

  const dedupedBlockers: SimpleBlockingItem[] = [];
  const seenBlockers = new Set<string>();
  for (const item of blockingItems.sort((a, b) => a.row - b.row)) {
    const key = JSON.stringify([item.row, item.endRow, item.columnIndex ?? item.column, item.code, item.rawToken]);
    if (seenBlockers.has(key)) continue;
    seenBlockers.add(key);
    dedupedBlockers.push(item);
  }

  const fixedCount = fixedGroups.reduce((sum, group) => sum + group.count, 0);
  const blockedRows = new Set(dedupedBlockers.map(item => item.row));
  const status: 'pass' | 'blocked' = dedupedBlockers.length === 0 && fixedCsvBytes !== null ? 'pass' : 'blocked';
  const buildAuditJson = async () => JSON.stringify({
    ...await buildBranchAudit(),
    filename, platform, detectedEncoding, rowCount, status, fixedCount,
    manualReviewCount: dedupedBlockers.length, blockedRowCount: blockedRows.size,
    issues: dedupedBlockers,
    ...(guardrailIssues.length > 0 && { guardrails: guardrailIssues }),
    ...guardrailEvidence,
  }, null, 2) + '\n';

  const buildReviewXlsx = (copy: SimpleReviewXlsxCopy): Uint8Array => {
    const issuesByRow = new Map<number, SimpleBlockingItem[]>();
    for (const item of dedupedBlockers) {
      const list = issuesByRow.get(item.row) ?? [];
      list.push(item);
      issuesByRow.set(item.row, list);
    }
    const flaggedRows: XlsxExportRow[] = [];
    const cleanRows: XlsxExportRow[] = [];
    const reviewRows = issuesByRow.has(headerLine)
      ? [{ line: headerLine, cells: headerCells }, ...edited.rows]
      : edited.rows;
    for (const entry of reviewRows) {
      const rowIssues = issuesByRow.get(entry.line);
      if (rowIssues?.length) {
        const actions = rowIssues.map(i => copy.formatTitle(i)).join(' | ');
        const cols = [...new Set(rowIssues.map(i => i.column).filter(Boolean))].join(', ');
        const details = rowIssues
          .map(i => `${copy.formatDetail(i)}${i.rawToken ? ` [${i.rawToken}]` : ''}`)
          .join(' | ');
        const endRow = rowIssues.reduce((last, item) => Math.max(last, item.endRow ?? entry.line), entry.line);
        const line = endRow > entry.line ? `${entry.line}–${endRow}` : String(entry.line);
        flaggedRows.push({ cells: [line, actions, cols, details, ...entry.cells], highlight: 'red' });
      } else {
        cleanRows.push({ cells: [String(entry.line), '', '', '', ...entry.cells], highlight: 'none' });
      }
    }
    return buildSimpleXlsx(
      copy.sheetName,
      [copy.rowHeader, copy.actionHeader, copy.columnHeader, copy.detailsHeader, ...headerCells],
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
    rollbackFilename: filename,
    rollbackMimeType,
    auditFilename,
    fileBytes: bytes.byteLength,
    rowCount,
    platform,
    detectedPlatform,
    ...workbookSelection,
    detectedEncoding,
    fixedCount,
    blockedRowCount: blockedRows.size,
    fixedGroups,
    blockingItems: dedupedBlockers,
    fixedCsvBytes: status === 'pass' ? fixedCsvBytes : null,
    buildFixedXlsx,
    buildReviewXlsx,
    rollbackCsvBytes: bytes,
    buildAuditJson,
  };
}

function makeFileBlockedResult(
  filename: string,
  bytes: Uint8Array,
  rollbackMimeType: string,
  code: string,
  detail: string,
  workbookSelection: WorkbookSelection,
  titleKey = classifyBlockerTitle(code),
): SimpleTriageResult {
  const stem = baseFileStem(filename);
  const blocker: SimpleBlockingItem = {
    id: `${code}-1`,
    row: 1,
    column: '',
    code,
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
    rollbackFilename: filename,
    rollbackMimeType,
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
    rollbackCsvBytes: bytes,
    buildAuditJson: async () => JSON.stringify({
      filename, platform: 'generic-csv', detectedEncoding: 'unknown', rowCount: 0, status: 'blocked',
      fixedCount: 0, manualReviewCount: 1, blockedRowCount: 1, issues: [blocker],
      custody: { sourceSha256: await sha256(bytes), sourceByteLength: bytes.byteLength },
    }, null, 2) + '\n',
  };
}
