import { normalizeShopifyHandle } from '../profiles/shopify-products';
import { canonicalShopifyHeader, optionNames, optionValues } from '../shopify-price-diff/source';
import { catalogHeaderKey, shopifyVariantOption, type CatalogGuardInput, type CatalogGuardRow } from './guard-columns';
import { normalizeArabicDigits } from './media-stock-guard';

type WeightUnit = 'g' | 'kg' | 'lb' | 'oz';

export interface ShippingIssue {
  code: 'invalid-shipping-weight' | 'shipping-unit-mismatch' | 'duplicate-standalone-handle';
  rowNumber: number;
  column: string;
  rawValue: string;
  expectedUnit?: WeightUnit;
  relatedRow?: number;
}

export interface ShippingFix {
  code: 'weight-unit-suffix' | 'arabic-indic-digits';
  rowNumber: number;
  column: string;
  before: string;
  after: string;
}

const unitAliases = {
  g: ['g', 'gram', 'grams', '克', 'غ', 'غم', 'جرام', 'غرام'],
  kg: ['kg', 'kilogram', 'kilograms', '千克', '公斤', 'كغ', 'كجم', 'كيلوغرام', 'كيلوجرام', 'كيلو غرام', 'كيلو جرام'],
  lb: ['lb', 'lbs', 'pound', 'pounds', '磅', 'رطل'],
  oz: ['oz', 'ounce', 'ounces', '盎司', 'أونصة'],
} satisfies Record<WeightUnit, string[]>;
const units = new Map(Object.entries(unitAliases).flatMap(([unit, aliases]) =>
  aliases.map(alias => [alias, unit as WeightUnit] as const)));
const weightHeads = new Set(['weight', 'shipping weight', 'product weight', '重量', '配送重量', '运输重量', 'الوزن', 'وزن الشحن', 'وزن المنتج']);
const menaVariantWeights = new Set(['weight', 'الوزن']);
const plainWeight = /^[0-9]+(?:\.[0-9]+)?(?![\s\S])/u;
const weightWithSuffix = /^[\p{Zs}\t]*([0-9]+(?:\.[0-9]+)?)[\p{Zs}\t]*([\p{L}\p{M}][\p{L}\p{M}\p{Zs}\t]*)(?![\s\S])/u;

function weightUnit(header: string, key: string, isMena: boolean): WeightUnit | null | undefined {
  if (header === 'Variant Grams' || key === '重量克' || key === 'الوزن بالجرام') return 'g';
  if (weightHeads.has(key)) return isMena && menaVariantWeights.has(key) ? undefined : null;
  const marked = /^(.+?)\s*(?:\(([^()]+)\)|\[([^\[\]]+)\])$/u.exec(key);
  if (marked && weightHeads.has(marked[1])) {
    const unit = (marked[2] ?? marked[3]).trim();
    return unit === 'unit' ? null : units.get(unit);
  }
  for (const head of weightHeads) {
    if (!key.startsWith(head + ' ')) continue;
    const unit = units.get(key.slice(head.length + 1));
    if (unit) return unit;
  }
}

function uniqueColumn(headers: readonly string[], ...names: string[]): number | undefined {
  const matches = headers.flatMap((header, index) => names.includes(header) ? [index] : []);
  return matches.length === 1 ? matches[0] : undefined;
}

const cell = (row: CatalogGuardRow, index: number | undefined) => index === undefined ? '' : row.cells[index] ?? '';
const shopifyImageFields = new Set(['Handle', 'Image Src', 'Image Position', 'Image Alt Text']);
const wooImageFields = new Set(['images', 'image', 'image src', 'image url', 'product image url', 'image position', 'image alt text']);
const wooHandleFields = ['slug', 'product slug', 'handle', 'product handle', 'url handle'];

function isShopifyVariant(
  row: CatalogGuardRow, first: CatalogGuardRow, title: number | undefined, hasVariantData: boolean,
  dimensions: readonly { name: number | undefined; value: number | undefined }[],
): boolean {
  const firstTitle = cell(first, title).trim();
  const ownTitle = cell(row, title).trim();
  if (firstTitle && ownTitle && firstTitle !== ownTitle) return false;

  // An established options row can have an untitled continuation with every
  // option blank. The variant matrix reports the missing values on that row.
  if (!ownTitle && hasVariantData && dimensions.some(({ value }) => shopifyVariantOption(cell(first, value))) &&
      dimensions.every(({ name, value }) => {
        const label = catalogHeaderKey(cell(row, name));
        return !cell(row, value).trim() && (!label || label === catalogHeaderKey(cell(first, name)));
      })) return true;

  // One shared, non-default dimension establishes the group. The variant
  // matrix handles missing dimensions or a missing parent title.
  return dimensions.some(({ name, value }) => {
    if (!shopifyVariantOption(cell(row, value))) return false;
    const label = catalogHeaderKey(cell(first, name));
    const childLabel = catalogHeaderKey(cell(row, name));
    const original = cell(first, value);
    if ((label && childLabel && label !== childLabel) || (original.trim() && !shopifyVariantOption(original))) return false;
    return Boolean(label || shopifyVariantOption(original) || (firstTitle && !ownTitle));
  });
}

function shopifyDuplicates(
  { headers, rows }: CatalogGuardInput, canonical: readonly string[], handle: number, issues: ShippingIssue[],
): void {
  const title = uniqueColumn(canonical, 'Title');
  const image = uniqueColumn(canonical, 'Image Src');
  const sku = uniqueColumn(canonical, 'Variant SKU');
  const price = uniqueColumn(canonical, 'Variant Price');
  const hasVariantData = (row: CatalogGuardRow) => Boolean(cell(row, sku).trim() || cell(row, price).trim());
  const dimensions = optionNames.map((name, index) => ({
    name: uniqueColumn(canonical, name), value: uniqueColumn(canonical, optionValues[index]),
  }));
  const products = new Map<string, number>();
  let previous = '';
  let anchor: CatalogGuardRow | undefined;
  let acceptsDefaultVariant = false;
  for (const row of rows) {
    const rawValue = cell(row, handle);
    if (rawValue !== previous) {
      anchor = undefined;
      acceptsDefaultVariant = false;
    }
    previous = rawValue;
    if (!rawValue.trim() || !row.cells.some((value, index) => index !== handle && value.trim())) continue;
    if (cell(row, image).trim() && row.cells.every((value, index) => !value.trim() || shopifyImageFields.has(canonical[index]))) continue;
    const variantData = hasVariantData(row);
    const defaultVariant = acceptsDefaultVariant && !cell(row, title).trim() && variantData;
    if (defaultVariant || (anchor && isShopifyVariant(row, anchor, title, variantData, dimensions))) {
      acceptsDefaultVariant = false;
      continue;
    }
    anchor = row;
    acceptsDefaultVariant = Boolean(cell(row, title).trim()) && !variantData &&
      dimensions.every(({ name, value }) => !cell(row, name).trim() && !cell(row, value).trim());
    const key = normalizeShopifyHandle(rawValue);
    if (!key) continue;
    const relatedRow = products.get(key);
    if (relatedRow === undefined) products.set(key, row.line);
    else issues.push({ code: 'duplicate-standalone-handle', rowNumber: row.line, column: headers[handle], rawValue, relatedRow });
  }
}

function wooDuplicates(
  { headers, rows }: CatalogGuardInput, keys: readonly string[], handle: number, issues: ShippingIssue[],
): void {
  const type = uniqueColumn(keys, 'type');
  const sku = uniqueColumn(keys, 'sku');
  const id = uniqueColumn(keys, 'id');
  const parent = uniqueColumn(keys, 'parent');
  const image = uniqueColumn(keys, 'images', 'image', 'image src', 'image url', 'product image url');
  const typeOf = (row: CatalogGuardRow) => {
    const [kind, ...flags] = cell(row, type).split(',').map(value => value.trim());
    return flags.every(flag => flag === 'virtual' || flag === 'downloadable') ? kind : '';
  };
  const owners = new Map<string, CatalogGuardRow | null>();
  for (const row of rows) {
    const skuValue = cell(row, sku);
    const idValue = cell(row, id);
    if (skuValue.trim() && !skuValue.startsWith('id:')) owners.set(skuValue, owners.has(skuValue) ? null : row);
    if (/^[1-9][0-9]{0,18}$/u.test(idValue)) {
      const reference = 'id:' + idValue;
      owners.set(reference, owners.has(reference) ? null : row);
    }
  }
  const products = new Map<string, number>();
  for (const row of rows) {
    const rawValue = cell(row, handle);
    const key = rawValue.normalize('NFC').trim().toLowerCase();
    if (!key || !row.cells.some((value, index) => index !== handle && value.trim())) continue;
    if (cell(row, image).trim() && row.cells.every((value, index) => !value.trim() || index === handle || wooImageFields.has(keys[index]))) continue;
    if (typeOf(row) === 'variation') {
      const owner = owners.get(cell(row, parent));
      if (owner && typeOf(owner) === 'variable') continue;
    }
    const relatedRow = products.get(key);
    if (relatedRow === undefined) products.set(key, row.line);
    else issues.push({ code: 'duplicate-standalone-handle', rowNumber: row.line, column: headers[handle], rawValue, relatedRow });
  }
}

export function auditShippingAndHandles(input: CatalogGuardInput): {
  rows: readonly CatalogGuardRow[];
  issues: ShippingIssue[];
  fixes: ShippingFix[];
} {
  const keys = input.headers.map(catalogHeaderKey);
  const canonical = input.headers.map(canonicalShopifyHeader);
  const isMena = input.platform === 'salla-v1' || input.platform === 'zid-v1';
  const columns = input.headers.flatMap((column, index) => {
    const expectedUnit = weightUnit(canonical[index], keys[index], isMena);
    return expectedUnit === undefined ? [] : [{ column, index, expectedUnit }];
  });
  const issues: ShippingIssue[] = [];
  const fixes: ShippingFix[] = [];
  let rows: CatalogGuardRow[] | undefined;
  if (columns.length) {
    for (const [rowIndex, row] of input.rows.entries()) {
      let cells: string[] | undefined;
      for (const { column, index, expectedUnit } of columns) {
        const before = cell(row, index);
        if (!before) continue;
        const number = normalizeArabicDigits(before);
        const weight = weightWithSuffix.exec(number);
        const suppliedUnit = weight && units.get(catalogHeaderKey(weight[2]));
        let after: string;
        let code: ShippingFix['code'];
        if (weight && suppliedUnit) {
          if (suppliedUnit !== expectedUnit) {
            issues.push({ code: 'shipping-unit-mismatch', rowNumber: row.line, column, rawValue: before,
              ...(expectedUnit ? { expectedUnit } : {}) });
            continue;
          }
          after = weight[1];
          code = 'weight-unit-suffix';
        } else if (plainWeight.test(number)) {
          after = number;
          code = 'arabic-indic-digits';
        } else {
          issues.push({ code: 'invalid-shipping-weight', rowNumber: row.line, column, rawValue: before });
          continue;
        }
        if (after === before) continue;
        (cells ??= row.cells.slice())[index] = after;
        fixes.push({ code, rowNumber: row.line, column, before, after });
      }
      if (cells) (rows ??= input.rows.slice())[rowIndex] = { ...row, cells };
    }
  }

  if (!isMena) {
    const wooShape = keys.includes('type') && (keys.includes('name') || keys.includes('parent')) &&
      (keys.includes('sku') || keys.includes('id'));
    if (input.platform === 'woocommerce-products' || (input.platform !== 'shopify-products' && wooShape)) {
      const handle = uniqueColumn(keys, ...wooHandleFields);
      if (handle !== undefined) wooDuplicates(input, keys, handle, issues);
    } else {
      const handle = uniqueColumn(canonical, 'Handle');
      if (handle !== undefined && (input.platform === 'shopify-products' || canonical.includes('Title'))) {
        shopifyDuplicates(input, canonical, handle, issues);
      }
    }
  }
  issues.sort((first, second) => first.rowNumber - second.rowNumber);
  return { rows: rows ?? input.rows, issues, fixes };
}
