import { expect, it } from 'vitest';
import { decodeCsv, parseCsv, serializeCsvRecords } from '../../../src/core/csv';
import { openWorkbook } from '../../../src/core/xlsx';
import { analyzeSimpleFile } from '../../../src/web/workbench/simpleHomeEngine';
import { catalogCorrections, catalogHeaders, checkedCatalogRows, p4SupplierCatalog } from './p4-supplier-catalog';

it.each(['csv', 'tsv', 'xlsx'] as const)('keeps physical lines and checked cell values from a banner-prefixed %s upload', async format => {
  const source = p4SupplierCatalog(format);
  const held = await analyzeSimpleFile(source);
  expect(held.status).toBe('blocked');
  expect(held.fixedCsvBytes).toBeNull();
  expect(held.buildFixedXlsx).toBeNull();
  expect(held.fixedGroups).toContainEqual(expect.objectContaining({ code: 'leading-banner-rows', count: 3 }));
  expect(held.blockingItems.map(({ code, row, column }) => [code, row, column])).toEqual([
    ['variant-duplicate-options', 6, 'Option1 Value'],
    ['variant-missing-option', 7, 'Option2 Value'],
    ['invalid-price', 7, 'Variant Price'],
    ['variant-missing-parent-title', 8, 'Title'],
  ]);
  expect(held.blockingItems[0]?.relatedRow).toBe(5);
  expect(JSON.parse(await held.buildAuditJson())).toMatchObject({
    canDownload: false, variantMatrix: [
      expect.objectContaining({ code: 'variant-duplicate-options', rowNumber: 6, relatedRow: 5 }),
      expect.objectContaining({ code: 'variant-missing-option', rowNumber: 7 }),
      expect.objectContaining({ code: 'variant-missing-parent-title', rowNumber: 8 }),
    ],
  });
  const review = held.buildReviewXlsx({
    sheetName: 'Review', rowHeader: 'Row', actionHeader: 'Action', columnHeader: 'Column', detailsHeader: 'Details',
    formatTitle: item => item.code, formatDetail: item => item.detail,
  });
  const [sheet] = openWorkbook(review).readSheets('Review');
  expect(sheet.rows.slice(1, 4).map(({ cells }) => cells[0]?.value)).toEqual(['6', '7', '8']);
  const rowSeven = sheet.rows[2].cells.map(cell => cell.value);
  expect(rowSeven.slice(1, 3)).toEqual(['variant-missing-option | invalid-price', 'Option2 Value, Variant Price']);
  expect(rowSeven[6]).toBe('00125');
  expect(sheet.rows).toHaveLength(8);

  const fixed = await analyzeSimpleFile(source, { edits: catalogCorrections });
  expect(fixed.status).toBe('pass');
  expect(fixed.blockingItems).toEqual([]);
  const decoded = decodeCsv(fixed.fixedCsvBytes!);
  expect(decoded.encoding).toBe('utf-8-bom');
  expect(parseCsv(decoded.text).records.map(record => record.cells)).toEqual([catalogHeaders, ...checkedCatalogRows]);
  expect(openWorkbook(fixed.buildFixedXlsx!()).readSheets()[0].rows.map(({ cells }) => cells.map(cell => cell.value)))
    .toEqual([catalogHeaders, ...checkedCatalogRows]);
  if (format === 'csv') expect(fixed.rollbackCsvBytes).toEqual(source.bytes);
});

it('preserves UTF-16, quoted line breaks, and original row numbers when removing a supplier banner', async () => {
  const text = [
    '"Supplier: 江南\r\nWholesale"',
    'Report: current prices',
    'Handle,Title,Variant SKU,Variant Price',
    'first,"Café\r\nقهوة",00001,12.00',
    'second,Tea,00002,check',
  ].join('\r\n');
  const source = { filename: 'export.csv', bytes: Buffer.from('\ufeff' + text, 'utf16le') };
  const held = await analyzeSimpleFile(source);
  expect(held.detectedEncoding).toBe('utf-16le');
  expect(held.fixedGroups).toContainEqual(expect.objectContaining({ code: 'leading-banner-rows', count: 3 }));
  expect(held.blockingItems.map(({ code, row }) => [code, row])).toEqual([['invalid-price', 7]]);
  const fixed = await analyzeSimpleFile(source, { edits: [{ row: 7, column: 'Variant Price', value: '20.00' }] });
  expect(fixed.status).toBe('pass');
  const result = parseCsv(decodeCsv(fixed.fixedCsvBytes!).text).records;
  expect(result.slice(1).map(({ cells }) => cells)).toEqual([
    ['first', 'Café\r\nقهوة', '00001', '12.00'],
    ['second', 'Tea', '00002', '20.00'],
  ]);
});

it('includes a diagnostic on the actual header line in the review workbook', async () => {
  const held = await analyzeSimpleFile({
    filename: 'header-review.csv',
    bytes: new TextEncoder().encode('Supplier: Valley Weaves\nHandle,Variant SKU,Variant Price\ncup,00123,15.00'),
  });
  expect(held.status).toBe('blocked');
  expect(held.blockingItems).toEqual([expect.objectContaining({ row: 2, column: 'Title', canEdit: false })]);
  const review = held.buildReviewXlsx({
    sheetName: 'Review', rowHeader: 'Row', actionHeader: 'Action', columnHeader: 'Column', detailsHeader: 'Details',
    formatTitle: item => item.code, formatDetail: item => item.detail,
  });
  expect(openWorkbook(review).readSheets()[0].rows.slice(1).map(({ cells }) => cells[0]?.value)).toEqual(['2', '3']);
});

it.each([
  { platform: 'salla-v1', name: 'اسم المنتج', variant: 'Variant' },
  { platform: 'zid-v1', name: 'اسم المنتج بالعربي', variant: 'Option' },
] as const)('holds a $platform variant combination under its explicit Product ID', async ({ platform, name, variant }) => {
  const header = ['Product ID', name, 'SKU', 'Price', variant, 'Size'];
  const body = [
    ['cup-a', 'كوب', '00123', '15.00', 'Blue', 'M'],
    ['cup-a', 'كوب', '00124', '17.00', 'BLUE', 'm'],
    ['cup-b', 'كوب', '00125', '19.00', 'Blue', 'M'],
  ];
  const bytes = new TextEncoder().encode(serializeCsvRecords([['Supplier: Valley Weaves'], header, ...body], platform));
  const source = { filename: 'mena-variants.csv', bytes };
  const held = await analyzeSimpleFile(source);
  expect(held.platform).toBe(platform);
  expect(held.blockingItems).toEqual([expect.objectContaining({
    code: 'variant-duplicate-options', row: 4, column: variant, relatedRow: 3,
  })]);
  expect(held.fixedCsvBytes).toBeNull();
  expect(JSON.parse(await held.buildAuditJson())).toMatchObject({
    status: 'blocked', parts: [], custody: { outputs: [] },
    summary: { exportedRows: 0, withheldRows: 3 }, diagnostics: expect.arrayContaining([
      expect.objectContaining({ code: 'variant-duplicate-options', rowNumber: 4, relatedRow: 3 }),
    ]),
  });
  const fixed = await analyzeSimpleFile(source, { edits: [{ row: 4, column: variant, value: 'Red' }] });
  expect(fixed.status).toBe('pass');
  expect(parseCsv(decodeCsv(fixed.fixedCsvBytes!).text).records.map(({ cells }) => cells)).toEqual([
    header, body[0], ['cup-a', 'كوب', '00124', '17.00', 'Red', 'm'], body[2],
  ]);
});
