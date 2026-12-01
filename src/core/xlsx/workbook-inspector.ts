import type { SourceCell } from '../shopify-price-diff/types';
import { menaCatalogHeaders } from '../mena-catalog/source';
import { detectHeaderRowIndex, headerScanLimit } from './header-row-detector';
import { openWorkbook, type ParsedWorkbookSheet } from './index';
import { isCompoundWorkbook, parseLegacyWorkbook } from './legacy-xls';

export type { ParsedWorkbookSheet, WorksheetVisibility } from './index';
export { isCompoundWorkbook } from './legacy-xls';

export type WorksheetSchema = 'shopify-products' | 'salla-v1' | 'zid-v1' | 'quickbooks-bank' | 'stripe-paypal' | 'generic-csv';

export interface WorksheetMetadata {
  name: string;
  visibility: ParsedWorkbookSheet['visibility'];
  rowCount: number;
  columnCount: number;
  schema: WorksheetSchema;
  headerMatchScore: number;
}

export interface WorksheetInspection extends WorksheetMetadata, ParsedWorkbookSheet {
  headerRowIndex?: number;
}

export interface WorkbookInspection {
  worksheets: WorksheetInspection[];
  recommendedSheet: string | undefined;
}

const normalizeHeader = (value: string): string => value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
const { 'salla-v1': salla, 'zid-v1': zid } = menaCatalogHeaders;
const supplierHeaders = [
  ['sku', 'item code', 'product code', 'vendor sku', '商品编码', 'SKU编码', '货号', 'رمز المنتج'],
  ['name', 'title', 'product', 'product name', 'product title', '商品名称', '产品名称', '品名', 'اسم المنتج'],
  ['price', 'unit price', 'cost', '价格', '售价', '单价', '成本价', 'السعر'],
  ['quantity', 'stock', 'inventory', '库存', '数量', 'الكمية'],
  ['barcode', 'ean', 'upc', '条形码', 'الباركود'],
] as const;

const schemas: { schema: WorksheetSchema; required: readonly (readonly string[])[]; optional: readonly (readonly string[])[] }[] = [
  {
    schema: 'shopify-products',
    required: [['handle', 'url handle', 'variant sku', 'variant price'], ['title', 'variant sku', 'sku'], ['variant price', 'price']],
    optional: [['title'], ['variant sku'], ['handle', 'url handle'], ['option1 name'], ['variant inventory qty', 'inventory quantity']],
  },
  {
    schema: 'zid-v1',
    required: [zid.name, zid.price, zid.sku],
    optional: [zid.quantity, zid.currency, zid.variant],
  },
  {
    schema: 'salla-v1',
    required: [salla.name, salla.price, salla.sku],
    optional: [salla.quantity, salla.currency, salla.variant],
  },
  {
    schema: 'quickbooks-bank',
    required: [['date', 'post date'], ['description', 'memo'], ['amount', 'debit', 'credit']],
    optional: [['balance'], ['amount'], ['debit'], ['credit']],
  },
  {
    schema: 'stripe-paypal',
    required: [['gross', 'balance_transaction_id'], ['fee'], ['net']],
    optional: [['currency'], ['balance_transaction_id', 'transaction id'], ['created_utc', 'date']],
  },
  {
    schema: 'generic-csv',
    required: [],
    optional: supplierHeaders,
  },
];

function populated(cell: SourceCell): boolean {
  return cell.kind === 'formula' || cell.kind === 'unsupported' || (cell.value !== null && cell.value !== '');
}

export function inspectWorkbookSheets(sheets: readonly ParsedWorkbookSheet[]): WorkbookInspection {
  let recommendedSheet: string | undefined;
  let bestPriority = -1;
  const worksheets = sheets.map(sheet => {
    let columnCount = 0;
    const rows = sheet.rows.filter(row => {
      let nonblank = false;
      for (const index of Object.keys(row.cells)) {
        if (!populated(row.cells[Number(index)])) continue;
        columnCount = Math.max(columnCount, Number(index) + 1);
        nonblank = true;
      }
      return nonblank;
    });

    const candidates = rows.slice(0, headerScanLimit).filter(row => row.line <= headerScanLimit);
    const detected = detectHeaderRowIndex(candidates.map(({ cells }) => cells.map(cell => cell.value ?? '')));
    const headerRowIndex = detected !== undefined && !candidates.slice(0, detected + 1).some(({ cells }) =>
      cells.some(({ kind }) => kind === 'formula' || kind === 'unsupported')) ? detected : undefined;

    const headers = new Set<string>();
    rows[headerRowIndex ?? 0]?.cells.forEach(cell => {
      if (cell.kind === 'text' && cell.value !== null) headers.add(normalizeHeader(cell.value));
    });
    const hasHeader = (aliases: readonly string[]) => aliases.some(alias => headers.has(normalizeHeader(alias)));
    let schema: WorksheetSchema = 'generic-csv';
    let headerMatchScore = 0;
    for (const candidate of schemas) {
      if (!candidate.required.every(hasHeader)) continue;
      const score = (candidate.required.length === 0 ? 0 : 10 + candidate.required.length) + candidate.optional.filter(hasHeader).length;
      if (score > headerMatchScore) {
        schema = candidate.schema;
        headerMatchScore = score;
      }
    }

    const productHeaders = schema === 'shopify-products' || schema === 'salla-v1' || schema === 'zid-v1' ||
      (hasHeader(supplierHeaders[0]) && supplierHeaders.slice(1).some(hasHeader));
    // Populated tabs come first, then catalogs, then the schema score. Ties keep workbook order.
    const tableRowCount = rows.length - (headerRowIndex ?? 0);
    const priority = Math.min(tableRowCount, 2) * 100 + Number(productHeaders) * 40 + headerMatchScore;
    if (sheet.visibility === 'visible' && priority > bestPriority) {
      bestPriority = priority;
      recommendedSheet = sheet.name;
    }
    return { ...sheet, rows, rowCount: rows.length, columnCount, schema, headerMatchScore, headerRowIndex };
  });
  return { worksheets, recommendedSheet };
}

export function inspectWorkbook(bytes: Uint8Array): WorkbookInspection {
  const sheets = isCompoundWorkbook(bytes) ? parseLegacyWorkbook(bytes) : openWorkbook(bytes).readWorksheets();
  if (sheets.length === 0) throw new Error('invalid-xlsx');
  return inspectWorkbookSheets(sheets);
}
