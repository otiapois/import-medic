import { readShopify } from '../catalog-migrator/shopify';
import { readWooCommerceCatalog } from '../catalog-migrator/woocommerce';
import { decodeCsv, parseCsv, serializeCsvRecords, type CsvRecord } from '../csv';
import { guardSpreadsheetCell } from '../formula-guard';
import { preflightMenaCatalog } from '../mena-catalog/engine';
import { menaCatalogHeaders } from '../mena-catalog/source';
import { compareAtHeader, priceHeader, skuHeader } from '../shopify-price-diff/source';
import { wooRegularHeader, wooSaleHeader } from '../woocommerce-price-diff/source';

export const storeCsvStarterTargets = ['shopify-products', 'salla-v1', 'zid-v1', 'woocommerce-products'] as const;
export const starterTemplateAuditFilename = 'starter-template-audit.json';
export type StoreCsvStarterTarget = typeof storeCsvStarterTargets[number];

type StarterEvidence = {
  target: StoreCsvStarterTarget;
  filename: string;
  headers: readonly string[];
  rowCount: number;
  diagnostics: readonly string[];
};
export type StoreCsvStarter = StarterEvidence &
  ({ status: 'ready'; bytes: Uint8Array } | { status: 'blocked'; bytes: null });

const titles = ['Ceramic cup — كوب خزفي', 'Canvas tote — حقيبة قماشية'] as const;
const skus = ['00123', '00881'] as const;
const prices = ['24.50', '19.00'] as const;
const handles = ['sample-ceramic-cup', 'sample-canvas-tote'] as const;
const quantities = ['8', '12'] as const;

const salla = menaCatalogHeaders['salla-v1'];
const zid = menaCatalogHeaders['zid-v1'];
const headersByTarget = {
  'shopify-products': ['Handle', 'Title', 'Option1 Name', 'Option1 Value', skuHeader, priceHeader, compareAtHeader, 'Published', 'Status'],
  'salla-v1': [salla.name[0], salla.sku[0], salla.price[0], salla.quantity[0], salla.currency[0]],
  'zid-v1': [zid.name[0], zid.sku[0], zid.price[0], zid.quantity[0], zid.currency[0]],
  'woocommerce-products': ['ID', 'Type', 'SKU', 'Name', 'Published', 'Visibility in catalog', wooRegularHeader, wooSaleHeader],
} as const satisfies Record<StoreCsvStarterTarget, readonly string[]>;

function starterRows(target: StoreCsvStarterTarget): string[][] {
  return titles.map((title, index) => {
    const sku = skus[index];
    const price = prices[index];
    switch (target) {
      case 'shopify-products':
        return [handles[index], title, 'Title', 'Default Title', sku, price, '', 'FALSE', 'draft'];
      case 'salla-v1':
      case 'zid-v1':
        return [title, sku, price, quantities[index], 'SAR'];
      case 'woocommerce-products':
        return ['', 'simple', sku, title, '-1', 'hidden', price, ''];
    }
  });
}

function exactReplay(records: readonly CsvRecord[], expected: readonly (readonly string[])[]): boolean {
  return records.length === expected.length && records.every(({ cells, parseError }, row) =>
    !parseError && cells.length === expected[row].length && cells.every((value, column) => value === expected[row][column]));
}

export function generateStoreCsvStarter(target: StoreCsvStarterTarget): StoreCsvStarter {
  const filename = target + '-starter.csv';
  const headers = headersByTarget[target];
  const rows = starterRows(target);
  const expected = [headers, ...rows];
  const evidence = { target, filename, headers: [...headers], rowCount: rows.length };
  if (expected.some(row => row.some(cell => guardSpreadsheetCell(cell) !== cell))) {
    return { ...evidence, status: 'blocked', diagnostics: ['formula-risk'], bytes: null };
  }
  const bytes = new TextEncoder().encode('\uFEFF' + serializeCsvRecords(expected, 'store-starter'));
  const { encoding, text } = decodeCsv(bytes);
  if (encoding !== 'utf-8-bom' || !exactReplay(parseCsv(text).records, expected)) {
    return { ...evidence, status: 'blocked', diagnostics: ['roundtrip-failed'], bytes: null };
  }
  let diagnostics: string[];
  if (target === 'salla-v1' || target === 'zid-v1') {
    const checked = preflightMenaCatalog({ preset: target, source: { filename, bytes }, strict: true });
    diagnostics = checked.diagnostics.filter(({ severity }) => severity !== 'SAFE_AUTO_FIX').map(({ code }) => code);
    if (checked.status !== 'ready' || checked.summary.exportedRows !== rows.length || checked.parts.length !== 1 ||
        !exactReplay(parseCsv(decodeCsv(checked.parts[0].bytes).text).records, expected)) {
      diagnostics.push('native-preflight-failed');
    }
  } else {
    const checked = (target === 'shopify-products' ? readShopify : readWooCommerceCatalog)(bytes, filename);
    diagnostics = checked.issues.map(({ code }) => code);
    if (checked.products.length !== rows.length) diagnostics.push('native-preflight-failed');
  }
  return diagnostics.length === 0 ? { ...evidence, status: 'ready', diagnostics, bytes } :
    { ...evidence, status: 'blocked', diagnostics, bytes: null };
}
