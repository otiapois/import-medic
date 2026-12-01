import { menaCatalogHeaders } from '../mena-catalog/source';
import { canonicalShopifyHeader, optionNames, optionValues } from '../shopify-price-diff/source';

interface VariantRow {
  line: number;
  cells: readonly string[];
}

interface VariantMatrixInput {
  platform: 'shopify-products' | keyof typeof menaCatalogHeaders;
  headers: readonly string[];
  rows: readonly VariantRow[];
}

export interface VariantMatrixDiagnostic {
  code: 'variant-duplicate-options' | 'variant-missing-option' | 'variant-missing-parent-title';
  rowNumber: number;
  column: string;
  rawValue?: string;
  relatedRow?: number;
}

type Column = number | undefined | null;

interface VariantGroup {
  anchor?: VariantRow;
  variants: VariantRow[];
}

interface OptionDimension {
  index: Column;
  header: string;
}

function findColumn(headers: readonly string[], aliases: readonly string[]): Column {
  let column: number | undefined;
  for (const [index, header] of headers.entries()) {
    if (!aliases.includes(header)) continue;
    if (column !== undefined) return null;
    column = index;
  }
  return column;
}

const cell = (row: VariantRow, column: Column) => column == null ? undefined : row.cells[column];
// Identifiers stay literal. Trimming only determines whether a cell supplies one.
const identity = (row: VariantRow, column: Column) => {
  const value = cell(row, column);
  return value?.trim() ? value : undefined;
};
const normalizeOption = (value: string) => value.trim().replace(/\s+/gu, ' ').toLowerCase();

function addVariant<Key>(groups: Map<Key, VariantGroup>, key: Key, row: VariantRow, anchor?: VariantRow): void {
  const group = groups.get(key);
  if (group) group.variants.push(row);
  else groups.set(key, { anchor, variants: [row] });
}

function collectShopify(
  headers: readonly string[], rows: readonly VariantRow[], diagnostics: VariantMatrixDiagnostic[],
): void {
  const canonical = headers.map(canonicalShopifyHeader);
  const handle = findColumn(canonical, ['Handle']);
  if (handle == null) return;
  const title = findColumn(canonical, ['Title']);
  const imageSrc = findColumn(canonical, ['Image Src']);
  const sku = findColumn(canonical, ['Variant SKU']);
  const price = findColumn(canonical, ['Variant Price']);
  const imageFields = new Set(['Handle', 'Image Src', 'Image Position', 'Image Alt Text']);
  const dimensions = optionValues.map((name, index) => {
    const valueColumn = findColumn(canonical, [name]);
    return {
      index: valueColumn,
      header: valueColumn == null ? name : headers[valueColumn],
      nameColumn: findColumn(canonical, [optionNames[index]]),
    };
  });
  const groups = new Map<string, VariantGroup & { anchor: VariantRow }>();
  for (const row of rows) {
    const key = identity(row, handle);
    if (!key) continue;
    const imageOnly = identity(row, imageSrc) && row.cells.every((value, index) => !value.trim() || imageFields.has(canonical[index]));
    if (imageOnly) continue;
    let group = groups.get(key);
    if (!group) groups.set(key, group = { anchor: row, variants: [] });
    if (identity(row, sku) || identity(row, price) || dimensions.some(dimension => identity(row, dimension.index))) {
      group.variants.push(row);
    }
  }
  for (const group of groups.values()) {
    if (group.variants.length < 2) continue;
    let dimensionCount = 0;
    for (const [index, dimension] of dimensions.entries()) {
      if (identity(group.anchor, dimension.nameColumn) ||
        group.variants.some(row => identity(row, dimension.index) || identity(row, dimension.nameColumn))) {
        dimensionCount = index + 1;
      }
    }
    const bound = dimensions.slice(0, dimensionCount);
    const reliable = bound.every(dimension => dimension.index !== null && dimension.nameColumn !== null);
    inspectGroup(group, title, headers, reliable ? bound : [], diagnostics);
  }
}

const productIdAliases = ['product id', 'معرف المنتج', 'معرّف المنتج', 'رقم المنتج'];
const parentIdAliases = [
  'parent id', 'parent product id', 'معرف المنتج الأب', 'معرّف المنتج الأب', 'معرف المنتج الرئيسي', 'معرّف المنتج الرئيسي',
];
const parentSkuAliases = [
  'parent sku', 'parent product sku', 'رمز المنتج الأب', 'رمز المنتج الأب (sku)', 'رمز المنتج الرئيسي', 'رمز المنتج الرئيسي (sku)',
  'رمز المخزون الأب', 'رمز المخزون الأب (sku)',
];

function uniqueRowsByIdentity(rows: readonly VariantRow[], column: Column): Map<string, VariantRow | null> {
  const anchors = new Map<string, VariantRow | null>();
  for (const row of rows) {
    const key = identity(row, column);
    if (key !== undefined) anchors.set(key, anchors.has(key) ? null : row);
  }
  return anchors;
}

function collectMena(
  platform: Exclude<VariantMatrixInput['platform'], 'shopify-products'>, headers: readonly string[],
  rows: readonly VariantRow[], diagnostics: VariantMatrixDiagnostic[],
): void {
  const fields = menaCatalogHeaders[platform];
  const title = findColumn(headers, fields.name);
  const sku = findColumn(headers, fields.sku);
  const identityHeaders = headers.map(header => header.trim().toLowerCase());
  const productId = findColumn(identityHeaders, productIdAliases);
  const parentId = findColumn(identityHeaders, parentIdAliases);
  const parentSku = findColumn(identityHeaders, parentSkuAliases);
  if ([productId, parentId, parentSku].includes(null) ||
    [productId, parentId, parentSku].every(column => column === undefined)) return;

  const independent: VariantRow[] = [];
  const linked: { row: VariantRow; id?: string; sku?: string }[] = [];
  for (const row of rows) {
    const id = identity(row, parentId);
    const referenceSku = identity(row, parentSku);
    if (id !== undefined || referenceSku !== undefined) linked.push({ row, id, sku: referenceSku });
    else if (identity(row, productId) || identity(row, sku)) independent.push(row);
  }
  const byId = uniqueRowsByIdentity(independent, productId);
  const bySku = uniqueRowsByIdentity(independent, sku);
  const linkedGroups = new Map<VariantRow | string, VariantGroup>();
  for (const { row, id, sku: referenceSku } of linked) {
    const anchorById = id === undefined ? undefined : byId.get(id);
    const anchorBySku = referenceSku === undefined ? undefined : bySku.get(referenceSku);
    const anchor = anchorById ?? anchorBySku ?? undefined;
    if (anchor && ((id !== undefined && identity(anchor, productId) !== id) ||
      (referenceSku !== undefined && identity(anchor, sku) !== referenceSku))) continue;
    // Exact unresolved references can establish siblings without establishing a title row.
    addVariant(linkedGroups, anchor ?? JSON.stringify([id, referenceSku]), row, anchor);
  }

  const flatGroups = new Map<string, VariantGroup>();
  for (const row of independent) {
    const key = identity(row, productId);
    if (key !== undefined && !linkedGroups.has(row)) addVariant(flatGroups, key, row, row);
  }
  const dimensions: OptionDimension[] = [fields.variant, fields.size, fields.weight].flatMap(aliases => {
    const index = findColumn(headers, aliases);
    return index == null ? [] : [{ index, header: headers[index] }];
  });
  for (const groups of [flatGroups, linkedGroups]) {
    for (const group of groups.values()) {
      if (group.variants.length < 2) continue;
      const bound = dimensions.filter(dimension => group.variants.some(row => identity(row, dimension.index)));
      inspectGroup(group, title, headers, bound, diagnostics);
    }
  }
}

function inspectGroup(
  { anchor, variants }: VariantGroup, title: Column, headers: readonly string[],
  dimensions: readonly OptionDimension[], diagnostics: VariantMatrixDiagnostic[],
): void {
  if (anchor && title != null) {
    const rawValue = cell(anchor, title);
    if (!rawValue?.trim()) diagnostics.push({ code: 'variant-missing-parent-title', rowNumber: anchor.line, column: headers[title],
      ...(rawValue !== undefined ? { rawValue } : {}) });
  }
  const [firstDimension] = dimensions;
  if (!firstDimension) return;

  const firstByTuple = new Map<string, number>();
  for (const row of variants) {
    const values = dimensions.map(({ index }) => normalizeOption(cell(row, index) ?? ''));
    if (values.includes('')) {
      for (const [index, dimension] of dimensions.entries()) {
        if (values[index] !== '') continue;
        const rawValue = cell(row, dimension.index);
        diagnostics.push({ code: 'variant-missing-option', rowNumber: row.line, column: dimension.header,
          ...(rawValue !== undefined ? { rawValue } : {}) });
      }
      continue;
    }
    const tuple = JSON.stringify(values);
    const first = firstByTuple.get(tuple);
    if (first === undefined) firstByTuple.set(tuple, row.line);
    else diagnostics.push({ code: 'variant-duplicate-options', rowNumber: row.line, column: firstDimension.header,
      rawValue: cell(row, firstDimension.index), relatedRow: first });
  }
}

export function auditVariantMatrix({ platform, headers, rows }: VariantMatrixInput): VariantMatrixDiagnostic[] {
  const diagnostics: VariantMatrixDiagnostic[] = [];
  if (platform === 'shopify-products') collectShopify(headers, rows, diagnostics);
  else collectMena(platform, headers, rows, diagnostics);
  return diagnostics.sort((a, b) => a.rowNumber - b.rowNumber);
}
