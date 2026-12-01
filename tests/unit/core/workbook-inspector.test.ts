import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { decodeCsv, parseCsv } from '../../../src/core/csv';
import { openWorkbook } from '../../../src/core/xlsx';
import { inspectWorkbook, inspectWorkbookSheets } from '../../../src/core/xlsx/workbook-inspector';
import { analyzeSimpleFile } from '../../../src/web/workbench/simpleHomeEngine';

const filename = 'multisheet-catalog.xlsx';
const bytes = readFileSync(new URL(`../../../fixtures/p3-workbook/${filename}`, import.meta.url));
const alternate = 'W'.repeat(31);

it('recommends an occupied vendor catalog ahead of reference accounting and header-only tabs', () => {
  const sheets = [
    { name: 'Payouts', rows: [['Date', 'Amount', 'Description'], ['2024-01-01', '23.00', 'Payout']] },
    { name: 'Catalog template', rows: [['Handle', 'Title', 'Variant SKU', 'Variant Price']] },
    { name: 'Vendor catalog', rows: [['SKU编码', '品名', '单价'], ['00123', '齿轮', '23.00']] },
  ];
  const inspected = inspectWorkbookSheets(sheets.map(({ name, rows }) => ({
    name, visibility: 'visible',
    rows: rows.map((row, index) => ({ line: index + 1, cells: row.map(value => ({ value, kind: 'text' })) })),
  })));
  expect(inspected.worksheets.map(({ rowCount, headerMatchScore }) => [rowCount, headerMatchScore])).toEqual([
    [2, 14], [1, 16], [2, 3],
  ]);
  expect(inspected.recommendedSheet).toBe('Vendor catalog');
});

it('inspects every worksheet in order and recommends the first strongest visible schema', () => {
  const inspected = inspectWorkbook(bytes);
  expect(inspected.recommendedSheet).toBe('Products');
  expect(inspected.worksheets.map(({ name, visibility, rowCount, columnCount, schema }) =>
    [name, visibility, rowCount, columnCount, schema])).toEqual([
    ['Instructions', 'visible', 2, 2, 'generic-csv'],
    ['Products', 'visible', 3, 4, 'shopify-products'],
    [alternate, 'visible', 3, 4, 'shopify-products'],
    ['Blank', 'visible', 0, 0, 'generic-csv'],
    ['Hidden Products', 'hidden', 2, 6, 'shopify-products'],
    ['Very Hidden', 'veryHidden', 2, 4, 'shopify-products'],
  ]);
  const [, products, other, , hidden, veryHidden] = inspected.worksheets;
  expect(hidden.headerMatchScore).toBeGreaterThan(products.headerMatchScore);
  expect(products.headerMatchScore).toBe(other.headerMatchScore);
  expect(products.rows.map(row => row.line)).toEqual([4, 8, 9]);
  expect(products.rows.slice(1).map(row => row.cells[2])).toEqual([
    { value: '00123', kind: 'text' }, { value: '00124', kind: 'text' },
  ]);
  expect(other.rows.slice(1).map(row => row.cells[2])).toEqual([
    { value: '07777', kind: 'text' }, { value: '00042', kind: 'text' },
  ]);
  expect(hidden.rows[1].cells[2]).toEqual({ value: '123', kind: 'number' });
  expect(veryHidden.rows[1].cells[2]).toEqual({ value: '00125', kind: 'text' });

  const legacy = openWorkbook(bytes);
  expect(legacy.sheetNames).toEqual(['Instructions', 'Products', alternate, 'Blank']);
  expect(legacy.readSheets('Hidden Products')).toEqual([]);
  expect(legacy.readSheets().map(sheet => Object.keys(sheet))).toEqual(Array.from({ length: 6 }, () => ['name', 'rows']));
  expect(legacy.readSheets(alternate)[0].rows[1].cells[2]).toEqual({ value: '7777', kind: 'number' });
});

it('scores an XLSX catalog behind safe notes while preserving its original rows and cells', () => {
  const entries = unzipSync(bytes);
  const products = 'xl/worksheets/sheet2.xml';
  entries[products] = strToU8(strFromU8(entries[products]).replace('<sheetData>',
    '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Notes: March catalog</t></is></c></row>',
  ));
  const inspection = inspectWorkbook(zipSync(entries));
  const [, catalog, other] = inspection.worksheets;
  expect(inspection.recommendedSheet).toBe('Products');
  expect(catalog.headerMatchScore).toBe(other.headerMatchScore);
  expect(catalog).toMatchObject({ headerRowIndex: 1, rowCount: 4, columnCount: 4, schema: 'shopify-products' });
  expect(catalog.rows.map(row => row.line)).toEqual([1, 4, 8, 9]);
  expect(catalog.rows[0].cells[0]).toEqual({ kind: 'text', value: 'Notes: March catalog' });
  expect(catalog.rows[2].cells[2]).toEqual({ kind: 'text', value: '00123' });
});

it('keeps the worksheet header offset within physical lines 1–16 and retains unsafe prefix cells', () => {
  const cells = (...values: string[]) => values.map(value => ({ kind: 'text' as const, value }));
  const header = cells('Handle', 'Title', 'Variant SKU', 'Variant Price');
  const data = cells('wheel', 'Wheel', '0001', '12.00');
  const inspection = inspectWorkbookSheets([
    { name: 'Leading blank lines', visibility: 'visible', rows: [{ line: 16, cells: header }, { line: 19, cells: data }] },
    { name: 'Too far down', visibility: 'visible', rows: [{ line: 17, cells: header }, { line: 20, cells: data }] },
    {
      name: 'Formula in note', visibility: 'visible', rows: [
        { line: 1, cells: [{ kind: 'formula', value: 'Notes: Catalog', formula: '"Notes: Catalog"' }] },
        { line: 2, cells: header }, { line: 3, cells: data },
      ],
    },
    {
      name: 'Unsupported note value', visibility: 'visible', rows: [
        { line: 1, cells: [...cells('Notes'), { kind: 'unsupported', value: null }] },
        { line: 2, cells: header }, { line: 3, cells: data },
      ],
    },
  ]);
  expect(inspection.worksheets.map(sheet => [sheet.headerRowIndex, sheet.schema])).toEqual([
    [0, 'shopify-products'], [undefined, 'shopify-products'], [undefined, 'generic-csv'], [undefined, 'generic-csv'],
  ]);
  expect(inspection.worksheets[2].rows[0].cells[0]).toHaveProperty('kind', 'formula');
  expect(inspection.worksheets[3].rows[0].cells[1]).toHaveProperty('kind', 'unsupported');
});

it('prioritizes an occupied catalog over a header-only catalog with front matter', () => {
  const inspected = inspectWorkbookSheets([
    { name: 'Template', rows: [['Product catalog'], ['Handle', 'Title', 'Variant SKU', 'Variant Price']] },
    { name: 'Products', rows: [['SKU编码', '品名', '单价'], ['00123', '齿轮', '23.00']] },
  ].map(({ name, rows }) => ({
    name, visibility: 'visible',
    rows: rows.map((row, index) => ({ line: index + 1, cells: row.map(value => ({ value, kind: 'text' })) })),
  })));
  expect(inspected.worksheets[0]).toMatchObject({ headerRowIndex: 1, rowCount: 2, schema: 'shopify-products' });
  expect(inspected.recommendedSheet).toBe('Products');
});

function changeZip(source: Uint8Array, edit: (view: DataView, central: number, local: number) => void): Uint8Array {
  const changed = new Uint8Array(source);
  const view = new DataView(changed.buffer);
  const central = view.getUint32(changed.length - 6, true);
  const local = view.getUint32(central + 42, true);
  edit(view, central, local);
  return changed;
}

it('reports encrypted header flags and refuses corrupt ZIP headers, member CRCs and expansion sizes', async () => {
  const encrypted = changeZip(bytes, (view, _, local) => view.setUint16(local + 6, 0x40, true));
  expect(() => inspectWorkbook(encrypted)).toThrow('encrypted-workbook');
  expect(() => inspectWorkbook(changeZip(bytes, (view, central) => view.setUint16(central + 8, 1, true))))
    .toThrow('encrypted-workbook');
  const stored = zipSync(unzipSync(bytes), { level: 0 });
  const badCrc = changeZip(stored, (view, _, local) => {
    const payload = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    view.setUint8(payload, view.getUint8(payload) ^ 1);
  });
  const badHeader = changeZip(bytes, (view, _, local) => view.setUint32(local, 0, true));
  const badExpansion = changeZip(bytes, (view, central, local) => {
    const short = view.getUint32(central + 24, true) - 1;
    view.setUint32(central + 24, short, true);
    view.setUint32(local + 22, short, true);
  });
  for (const corrupted of [badCrc, badHeader, badExpansion, bytes.subarray(0, bytes.length - 1)]) {
    expect(() => inspectWorkbook(corrupted)).toThrow('invalid-xlsx');
  }
  for (const [broken, code] of [[encrypted, 'encrypted-workbook'], [badCrc, 'invalid-xlsx']] as const) {
    const result = await analyzeSimpleFile({ filename, bytes: broken });
    expect(result.blockingItems[0].code).toBe(code);
    expect(result.fixedCsvBytes).toBeNull();
    expect(result).toMatchObject({
      rollbackCsvBytes: broken,
      rollbackFilename: filename,
      rollbackMimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
  }
});

it('keeps original sparse Excel row lines through formula repair and the verified CSV output', async () => {
  const entries = unzipSync(bytes);
  const products = 'xl/worksheets/sheet2.xml';
  entries[products] = strToU8(strFromU8(entries[products]).replace(
    '<c r="D9" t="inlineStr"><is><t>ask</t></is></c>', '<c r="D9"><f>6+6</f><v>12</v></c>',
  ));
  const input = { filename, bytes: zipSync(entries) };
  const original = await analyzeSimpleFile(input);
  expect(original.activeWorksheet).toBe('Products');
  expect(original.blockingItems).toEqual(expect.arrayContaining([
    expect.objectContaining({ row: 9, code: 'xlsx-formula-cell', canEdit: true }),
  ]));
  expect(original.fixedCsvBytes).toBeNull();
  const repaired = await analyzeSimpleFile(input, { edits: [{ row: 9, column: 'Variant Price', value: '12.00' }] });
  expect(repaired.status).toBe('pass');
  const records = parseCsv(decodeCsv(repaired.fixedCsvBytes!).text).records;
  expect(records.slice(1).map(({ cells }) => cells.slice(2))).toEqual([['00123', '10.00'], ['00124', '12.00']]);
  const empty = await analyzeSimpleFile(input, { worksheet: 'Blank' });
  expect(empty.activeWorksheet).toBe('Blank');
  expect(empty.blockingItems[0].code).toBe('empty-worksheet');
  const hidden = await analyzeSimpleFile(input, { worksheet: 'Hidden Products' });
  expect(hidden.blockingItems[0].code).toBe('unavailable-worksheet');
  expect(hidden.fixedCsvBytes).toBeNull();
});

it('downloads every Salla row when the default advanced workflow would split at 5 MB', async () => {
  const detail = 'x'.repeat(10_000);
  const rows = Array.from({ length: 510 }, (_, index) => `Product ${index},001${index},10,${detail}`);
  const bytes = new TextEncoder().encode(['Product Name,SKU,Price,Notes', ...rows].join('\n'));
  expect(bytes.length).toBeGreaterThan(5_000_000);
  const result = await analyzeSimpleFile({ filename: 'large-salla.csv', bytes });
  expect(result.status).toBe('pass');
  const decoded = decodeCsv(result.fixedCsvBytes!);
  expect(decoded.encoding).toBe('utf-8-bom');
  expect(parseCsv(decoded.text).records.slice(1).map(({ cells }) => cells[1])).toEqual(rows.map(row => row.split(',')[1]));
});
