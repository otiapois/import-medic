import { guardSpreadsheetCell } from '../formula-guard';
import { isHttpImageUrl, isMenaImageUrl, menaCatalogHeaders } from '../mena-catalog/source';
import { catalogHeaderKey, isCatalogMoneyHeader, type CatalogGuardInput, type CatalogGuardRow } from './guard-columns';

export interface MediaStockIssue {
  code: 'invalid-image-path' | 'invalid-stock-quantity';
  rowNumber: number;
  column: string;
  rawValue: string;
}

export interface MediaStockFix {
  code: 'arabic-indic-digits' | 'image-url-whitespace';
  rowNumber: number;
  column: string;
  before: string;
  after: string;
}

const zidStockHeaders = new Set(menaCatalogHeaders['zid-v1'].quantity.map(catalogHeaderKey));
const stockHeaders = new Set([
  ...zidStockHeaders, ...menaCatalogHeaders['salla-v1'].quantity.map(catalogHeaderKey),
  'variant inventory qty', 'inventory quantity', 'inventory qty', 'qty', 'stock quantity', 'stock qty',
  'stock level', 'current stock level', 'quantity on hand', 'available quantity',
  '库存', '库存量', '库存数量', '可用库存', '数量', 'كمية المخزون', 'الكمية المتاحة', 'الكمية المتوفرة',
]);
const imageListHeaders = new Set([
  ...menaCatalogHeaders['salla-v1'].images.map(catalogHeaderKey),
  'image urls', 'image links', 'product images', 'photos', 'الصور', 'روابط الصور', '图片', '商品图片',
]);
const singleImageHeaders = new Set([
  'image', 'image src', 'image url', 'image link', 'product image', 'product image url',
  'variant image', 'variant image url', 'photo url', '主图', '主图链接', '图片链接', 'الصورة', 'رابط الصورة',
]);
const arabicDigitOrder = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';

export function normalizeArabicDigits(value: string): string {
  const normalized = value.replace(/[٠-٩۰-۹]/gu, digit => String(arabicDigitOrder.indexOf(digit) % 10));
  return normalized !== value && guardSpreadsheetCell(normalized) === normalized ? normalized : value;
}

export function auditMediaAndStock(input: CatalogGuardInput): {
  rows: readonly CatalogGuardRow[];
  issues: MediaStockIssue[];
  fixes: MediaStockFix[];
} {
  const columns = input.headers.flatMap((column, index) => {
    const key = catalogHeaderKey(column);
    const kind = stockHeaders.has(key) ? 'stock' : imageListHeaders.has(key) ? 'image-list'
      : singleImageHeaders.has(key) ? 'image' : isCatalogMoneyHeader(column) ? 'money' : null;
    return kind ? [{
      column, index, kind,
      allowInfinite: input.platform === 'zid-v1' && zidStockHeaders.has(key),
      nativeStockTrim: input.platform === 'shopify-products' && (key === 'variant inventory qty' || key === 'inventory quantity'),
    }] : [];
  });
  const issues: MediaStockIssue[] = [];
  const fixes: MediaStockFix[] = [];
  if (!columns.length) return { rows: input.rows, issues, fixes };

  let rows: CatalogGuardRow[] | undefined;
  for (const [rowIndex, row] of input.rows.entries()) {
    let cells: string[] | undefined;
    for (const { column, index, kind, allowInfinite, nativeStockTrim } of columns) {
      const before = row.cells[index];
      if (before === undefined || before === '') continue;

      let after: string;
      let code: MediaStockFix['code'];
      if (kind === 'image' || kind === 'image-list') {
        const urls = kind === 'image-list' ? before.split(',').map(url => url.trim()) : [before.trim()];
        if (!urls.every(kind === 'image-list' ? isMenaImageUrl : isHttpImageUrl)) {
          issues.push({ code: 'invalid-image-path', rowNumber: row.line, column, rawValue: before });
          continue;
        }
        after = urls.join(',');
        code = 'image-url-whitespace';
      } else {
        after = normalizeArabicDigits(before);
        const quantity = nativeStockTrim ? after.trim() : after;
        if (kind === 'stock' && /[^0-9]/u.test(quantity) && !(allowInfinite && after === 'infinite')) {
          issues.push({ code: 'invalid-stock-quantity', rowNumber: row.line, column, rawValue: before });
        }
        code = 'arabic-indic-digits';
      }
      if (after === before) continue;
      (cells ??= row.cells.slice())[index] = after;
      fixes.push({ code, rowNumber: row.line, column, before, after });
    }
    if (cells) (rows ??= input.rows.slice())[rowIndex] = { ...row, cells };
  }

  return { rows: rows ?? input.rows, issues, fixes };
}
