import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { decodeCsv, parseCsv } from '../../../src/core/csv';
import { openWorkbook } from '../../../src/core/xlsx';
import { analyzeSimpleFile } from '../../../src/web/workbench/simpleHomeEngine';
import { buildSimpleXlsx } from '../../../src/web/workbench/simpleXlsxExport';
import { p6Catalog, p6Edits, p6Headers, p6ReviewCopy, p6VerifiedRows } from './p6-catalog-fixture';

function withScientificStyle(workbook: Uint8Array, identifiers: Readonly<Record<string, string>>): Uint8Array {
  const files = unzipSync(workbook);
  files['xl/styles.xml'] = strToU8(strFromU8(files['xl/styles.xml'])
    .replace('<cellXfs count="3">', '<cellXfs count="4">')
    .replace('</cellXfs>', '<xf numFmtId="11" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'));
  const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
  files['xl/worksheets/sheet1.xml'] = strToU8(sheet.replace(/<c r="([A-Z]+[1-9][0-9]*)" t="inlineStr" s="0">.*?<\/c>/gu,
    (cell, reference: string) => identifiers[reference] === undefined ? cell :
      `<c r="${reference}" s="3"><v>${identifiers[reference]}</v></c>`));
  return zipSync(files);
}

it.each(['csv', 'xlsx'] as const)('holds P6 catalog problems at physical lines and rereads corrected %s output', async format => {
  const original = p6Catalog(format);
  const held = await analyzeSimpleFile(original);
  expect(held).toMatchObject({ platform: 'shopify-products', status: 'blocked', fixedCsvBytes: null });
  const findings = held.blockingItems.map(({ row, code, column, rawToken, expectedCheckDigit, relatedRow }) =>
    ({ row, code, column, rawToken, expectedCheckDigit, relatedRow }));
  expect(findings).toEqual(expect.arrayContaining([
    expect.objectContaining({ row: 6, code: 'scientific-sku', rawToken: '1.23E+11', column: 'Variant SKU' }),
    expect.objectContaining({ row: 6, code: 'scientific-barcode', rawToken: '6.92123E+12', column: 'Variant Barcode' }),
    expect.objectContaining({ row: 7, code: 'invalid-gtin-check-digit', rawToken: '6921234567891', expectedCheckDigit: '0' }),
    expect.objectContaining({ row: 7, code: 'invalid-shipping-weight', rawToken: '-0.5' }),
    expect.objectContaining({ row: 8, code: 'shipping-unit-mismatch', column: 'Weight (kg)', rawToken: '500g' }),
    expect.objectContaining({ row: 9, code: 'duplicate-barcode', relatedRow: 8 }),
    expect.objectContaining({ row: 9, code: 'duplicate-standalone-handle', relatedRow: 8 }),
    expect.objectContaining({ row: 12, code: 'invalid-shipping-weight', rawToken: 'TBD' }),
  ]));
  expect(findings.filter(item => item.row === 10 || item.row === 11)).toEqual([]);
  expect(held.fixedGroups).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: 'leading-banner-rows', count: 3 }),
    expect.objectContaining({ code: 'barcode-separators', before: '006-9212-345675', after: '0069212345675' }),
    expect.objectContaining({ code: 'weight-unit-suffix' }),
  ]));
  const report = openWorkbook(held.buildReviewXlsx(p6ReviewCopy)).readSheets()[0];
  expect(report.rows.slice(1, 6).map(({ cells }) => cells[0].value)).toEqual(['6', '7', '8', '9', '12']);
  expect(report.rows[2].cells.map(cell => cell.value)).toContain('6921234567891');
  expect(JSON.parse(await held.buildAuditJson()).guardrails).toContainEqual(expect.objectContaining({
    rowNumber: 7, code: 'invalid-gtin-check-digit', expectedCheckDigit: '0', rawValue: '6921234567891',
  }));

  const fixed = await analyzeSimpleFile(original, { edits: p6Edits, skippedRows: [12] });
  expect(fixed).toMatchObject({ status: 'pass', blockingItems: [], rowCount: 7 });
  const decoded = decodeCsv(fixed.fixedCsvBytes!);
  expect(decoded.encoding).toBe('utf-8-bom');
  expect(parseCsv(decoded.text).records.map(record => record.cells)).toEqual([p6Headers, ...p6VerifiedRows]);
  const workbook = fixed.buildFixedXlsx!();
  const sheet = openWorkbook(workbook).readSheets()[0];
  expect(sheet.rows[1].cells[4]).toMatchObject({ value: '0069212345675', kind: 'text' });
  expect(sheet.rows.map(({ cells }) => cells.map(cell => cell.value))).toEqual([p6Headers, ...p6VerifiedRows]);
  const xml = strFromU8(unzipSync(workbook)['xl/worksheets/sheet1.xml']);
  expect(xml).toMatch(/r="E2" t="inlineStr" s="0"[^>]*><is><t xml:space="preserve">0069212345675<\/t>/);
  if (format === 'csv') expect(fixed.rollbackCsvBytes).toEqual(original.bytes);
});

it('holds scientific-format Excel numbers until the original identifier is confirmed in its physical cell', async () => {
  const original = buildSimpleXlsx('Catalog', ['Supplier: Valley Weaves'], [
    { cells: p6Headers },
    { cells: ['cup', 'Cup', '00123', '19.99', '6921234567890', '500', '', '', ''] },
  ]);
  const input = { filename: 'formatted-catalog.xlsx', bytes: withScientificStyle(original, { E3: '6921234567890' }) };
  const held = await analyzeSimpleFile(input);
  expect(held).toMatchObject({ status: 'blocked', fixedCsvBytes: null });
  expect(held.blockingItems).toEqual([expect.objectContaining({
    row: 3, column: 'Variant Barcode', code: 'scientific-barcode', rawToken: '6921234567890', canEdit: true,
  })]);
  const fixed = await analyzeSimpleFile(input, { edits: [{ row: 3, column: 'Variant Barcode', value: '6921234567890' }] });
  expect(fixed.status).toBe('pass');
  expect(openWorkbook(fixed.buildFixedXlsx!()).readSheets()[0].rows[1].cells[4])
    .toMatchObject({ value: '6921234567890', kind: 'text' });
});

it('confirms only the exact scientific-format cell when the headings differ by case', async () => {
  const values = ['00123', 'Mug', '6921234567890', '0069212345675'];
  const source = buildSimpleXlsx('Catalog', ['SKU', 'Name', 'Barcode', 'BARCODE'], [{ cells: values }]);
  const input = { filename: 'barcode-workbook.xlsx', bytes: withScientificStyle(source, { C2: values[2], D2: values[3] }) };
  const scientificColumns = (result: Awaited<ReturnType<typeof analyzeSimpleFile>>) =>
    result.blockingItems.filter(item => item.code === 'scientific-barcode').map(item => item.column);
  expect(scientificColumns(await analyzeSimpleFile(input))).toEqual(['Barcode', 'BARCODE']);
  const partlyConfirmed = await analyzeSimpleFile(input, { edits: [{ row: 2, column: 'Barcode', value: values[2] }] });
  expect(scientificColumns(partlyConfirmed)).toEqual(['BARCODE']);
  expect(partlyConfirmed.fixedCsvBytes).toBeNull();
});

it('keeps a titled Shopify anchor and its single default variant under the same handle', async () => {
  const bytes = new TextEncoder().encode([
    'Handle,Title,Variant SKU,Variant Price,Variant Barcode,Variant Grams',
    'cup,Cup,,,,',
    'cup,,00881,12.00,6921234567890,250',
  ].join('\n'));
  const result = await analyzeSimpleFile({ filename: 'product.csv', bytes });
  expect(result).toMatchObject({ platform: 'shopify-products', status: 'pass', blockingItems: [] });
  expect(parseCsv(decodeCsv(result.fixedCsvBytes!).text).records[2].cells)
    .toEqual(['cup', '', '00881', '12.00', '6921234567890', '250']);
});
