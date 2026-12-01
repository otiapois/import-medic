import { validateGtin } from '../catalog-hygiene/gs1';
import { menaCatalogHeaders } from '../mena-catalog/source';
import { canonicalShopifyHeader, optionValues } from '../shopify-price-diff/source';
import { isScientific } from '../xlsx/spreadsheet-number';
import { catalogHeaderKey, shopifyVariantOption, type CatalogGuardInput, type CatalogGuardRow } from './guard-columns';

export interface BarcodeGuardInput extends CatalogGuardInput {
  scientificCells?: ReadonlyMap<number, ReadonlySet<number>>;
}

export interface BarcodeIssue {
  code: 'scientific-barcode' | 'scientific-sku' | 'invalid-gtin-format' | 'invalid-gtin-check-digit' | 'duplicate-barcode';
  rowNumber: number;
  column: string;
  rawValue: string;
  expectedCheckDigit?: string;
  relatedRow?: number;
}

export interface BarcodeFix {
  code: 'barcode-separators';
  rowNumber: number;
  column: string;
  before: string;
  after: string;
}

const barcodeHeaders = new Set([
  'barcode', 'bar code', 'barcodes', 'variant barcode', 'product barcode', 'barcode number',
  'upc/ean', 'product upc/ean', 'gtin, upc, ean, or isbn', 'global unique id', 'upc e',
  '条码', '条形码', '商品条码', '产品条码', 'الباركود', 'باركود', 'الرمز الشريطي', 'رمز الباركود',
]);
const gs1Widths = new Map<string, readonly number[]>([
  ['gtin', [8, 12, 13, 14]], ['gtin 8', [8]], ['gtin 12', [12]], ['gtin 13', [13]], ['gtin 14', [14]],
  ['ean', [8, 13]], ['ean 8', [8]], ['ean 13', [13]], ['upc', [12]], ['upc a', [12]],
]);
const skuHeaders = new Set([
  ...Object.values(menaCatalogHeaders).flatMap(({ sku }) => sku.map(catalogHeaderKey)),
  'variant sku', 'product sku', 'product code/sku', 'item code', 'product code',
  '货号', 'sku编码', '商品编码', '产品编号', '货品编码', '商品sku', 'رمز المنتج', 'رمز المخزون',
]);
const supplierSkuHeaders = new Set(['vendor sku', 'supplier sku', 'رمز المورد', '供应商sku']);
const variantIdentityHeaders = ['variant id', 'معرف الخيار', '变体编号'];
const productIdentityHeaders = ['product id', 'handle', 'url handle', 'معرف المنتج', 'معرّف المنتج', 'رقم المنتج', '商品id', '产品id'];

// Hyphens must separate groups of digits so a sign cannot become part of a repair.
const separatedDigits = /^[ \u00a0\u202f]*[0-9]+(?:[ \u00a0\u202f-]+[0-9]+)*[ \u00a0\u202f]*(?![\s\S])/u;
const separators = /[ \u00a0\u202f-]/gu;

export function isBarcodeHeader(header: string): boolean {
  const key = catalogHeaderKey(header);
  return barcodeHeaders.has(key) || gs1Widths.has(key);
}

export function isCatalogSkuHeader(header: string): boolean {
  const key = catalogHeaderKey(header);
  return skuHeaders.has(key) || supplierSkuHeaders.has(key);
}

interface BarcodeOccurrence {
  rowNumber: number;
  column: string;
  rawValue: string;
  owner: string;
  ownerKind: 'sku' | 'variant' | 'product' | 'row';
  variant?: string;
  product?: string;
}

function reportDuplicates(occurrences: BarcodeOccurrence[], issues: BarcodeIssue[]): void {
  const variantsWithSku = new Set<string>();
  const productsWithSkuOrVariant = new Set<string>();
  for (const { ownerKind, variant, product } of occurrences) {
    if (ownerKind === 'sku' && variant !== undefined) variantsWithSku.add(variant);
    if ((ownerKind === 'sku' || ownerKind === 'variant') && product !== undefined) productsWithSkuOrVariant.add(product);
  }

  const owners = new Map<string, BarcodeOccurrence>();
  for (const occurrence of occurrences) {
    const { owner, ownerKind } = occurrence;
    // A product-only export row can repeat the identifier already supplied by a more specific row.
    if ((ownerKind === 'product' && productsWithSkuOrVariant.has(owner)) ||
        (ownerKind === 'variant' && variantsWithSku.has(owner))) continue;
    if (!owners.has(owner)) owners.set(owner, occurrence);
  }

  if (owners.size < 2) return;
  const representatives = owners.values();
  const first = representatives.next().value!;
  const second = representatives.next().value!;
  for (const occurrence of owners.values()) {
    const { rowNumber, column, rawValue } = occurrence;
    issues.push({ code: 'duplicate-barcode', rowNumber, column, rawValue,
      relatedRow: occurrence === first ? second.rowNumber : first.rowNumber });
  }
}

export function auditBarcodes({ headers, rows, platform, scientificCells }: BarcodeGuardInput): {
  rows: readonly CatalogGuardRow[];
  issues: BarcodeIssue[];
  fixes: BarcodeFix[];
} {
  const keys = headers.map(catalogHeaderKey);
  const barcodeColumns = keys.flatMap((key, index) => {
    const widths = gs1Widths.get(key);
    return widths || barcodeHeaders.has(key) ? [{ key, index, widths, column: headers[index] }] : [];
  });
  const skuColumns = keys.flatMap((key, index) => skuHeaders.has(key) || supplierSkuHeaders.has(key) ? [{ key, index }] : []);
  const skuPriority = (key: string) => key === 'variant sku' ? 0 : key === 'sku' ? 1 : skuHeaders.has(key) ? 2 : 3;
  skuColumns.sort((a, b) => skuPriority(a.key) - skuPriority(b.key));

  const issues: BarcodeIssue[] = [];
  const fixes: BarcodeFix[] = [];
  if (!barcodeColumns.length && !skuColumns.length) return { rows, issues, fixes };

  const variantIndex = keys.findIndex(key => variantIdentityHeaders.includes(key));
  const productIndex = keys.findIndex(key => productIdentityHeaders.includes(key));
  const shopifyHeaders = platform === 'shopify-products' ? headers.map(canonicalShopifyHeader) : [];
  const optionColumns = optionValues.map(name => shopifyHeaders.indexOf(name));
  const optionIdentity = optionColumns[0] >= 0;
  const byGtin = new Map<string, BarcodeOccurrence | BarcodeOccurrence[]>();
  let revised: CatalogGuardRow[] | undefined;
  for (const [rowIndex, row] of rows.entries()) {
    const marked = scientificCells?.get(row.line);
    let primarySku: string | undefined;
    let uncertainSku = false;
    for (const { index } of skuColumns) {
      const rawValue = row.cells[index];
      if (!rawValue?.trim()) continue;
      const scientific = marked?.has(index) || isScientific(rawValue);
      if (primarySku === undefined) {
        primarySku = rawValue;
        uncertainSku = scientific;
      }
      if (scientific) issues.push({ code: 'scientific-sku', rowNumber: row.line, column: headers[index], rawValue });
    }

    let cells: string[] | undefined;
    for (const { key, index, column, widths } of barcodeColumns) {
      const rawValue = row.cells[index];
      if (!rawValue?.trim()) continue;
      const evidence = { rowNumber: row.line, column, rawValue };
      if (marked?.has(index) || isScientific(rawValue)) {
        issues.push({ code: 'scientific-barcode', ...evidence });
        continue;
      }
      if (key === 'upc e') continue;

      const digits = separatedDigits.test(rawValue) ? rawValue.replace(separators, '') : rawValue;
      if (key === 'upc' && /^[0-9]{8}$/u.test(digits)) continue; // UPC-E needs its own expansion algorithm.
      const { valid, expectedCheckDigit } = validateGtin(digits);
      if (expectedCheckDigit === null || (widths && !widths.includes(digits.length))) {
        if (widths) issues.push({ code: 'invalid-gtin-format', ...evidence });
        continue;
      }
      if (!valid) {
        issues.push({ code: 'invalid-gtin-check-digit', ...evidence, expectedCheckDigit });
        continue;
      }
      if (digits !== rawValue) {
        (cells ??= row.cells.slice())[index] = digits;
        fixes.push({ code: 'barcode-separators', rowNumber: row.line, column, before: rawValue, after: digits });
      }
      if (uncertainSku) continue;

      const rawVariant = row.cells[variantIndex];
      const rawProduct = row.cells[productIndex];
      const product = rawProduct?.trim() ? `product:${rawProduct}` : undefined;
      const options = optionIdentity && product && shopifyVariantOption(row.cells[optionColumns[0]] ?? '')
        ? optionColumns.map(option => shopifyVariantOption(row.cells[option] ?? '')) : undefined;
      const variant = rawVariant?.trim() ? `variant:${rawVariant}`
        : options ? `options:${JSON.stringify([product, options])}` : undefined;
      const ownerKind = primarySku !== undefined ? 'sku' : variant ? 'variant' : product ? 'product' : 'row';
      const owner = primarySku !== undefined ? `sku:${primarySku}` : variant ?? product ?? `row:${row.line}`;
      const occurrence: BarcodeOccurrence = { ...evidence, owner, ownerKind, variant, product };
      // GS1 comparisons use a 14-digit key. The export keeps the source width.
      const gtin = digits.padStart(14, '0');
      const group = byGtin.get(gtin);
      if (Array.isArray(group)) group.push(occurrence);
      else byGtin.set(gtin, group ? [group, occurrence] : occurrence);
    }
    if (cells) (revised ??= rows.slice())[rowIndex] = { ...row, cells };
  }

  for (const group of byGtin.values()) {
    if (Array.isArray(group)) reportDuplicates(group, issues);
  }
  issues.sort((a, b) => a.rowNumber - b.rowNumber);
  return { rows: revised ?? rows, issues, fixes };
}
