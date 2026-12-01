import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { decodeCsv, parseCsv, serializeCsvRecords } from '../../../src/core/csv';
import { openWorkbook } from '../../../src/core/xlsx';
import { analyzeSimpleFile } from '../../../src/web/workbench/simpleHomeEngine';
import { guardHeaders, guardrailEdits, p5Catalog, verifiedRows } from './p5-catalog-fixture';

it.each(['csv', 'xlsx'] as const)('normalizes digits before pricing and preserves source rows on a %s hold and re-export', async format => {
  const input = p5Catalog(format);
  const held = await analyzeSimpleFile(input);
  expect(held).toMatchObject({ status: 'blocked', fixedCsvBytes: null, buildFixedXlsx: null, blockedRowCount: 6 });
  expect(held.fixedGroups).toEqual(expect.arrayContaining([
    expect.objectContaining({ labelKey: 'leading-banner-rows', count: 3 }),
    expect.objectContaining({ labelKey: 'arabic-indic-digits', before: '١٩.٩٩', after: '19.99' }),
    expect.objectContaining({ labelKey: 'image-url-whitespace', count: 1 }),
  ]));
  const findings = held.blockingItems.map(({ row, code, column, rawToken }) => [row, code, column, rawToken]);
  expect(findings).toHaveLength(9);
  expect(findings).toEqual(expect.arrayContaining([
    [6, 'inverted-compare-at-price', 'Variant Compare At Price', '٢٠.٠٠'],
    [7, 'below-cost-price', 'Variant Price', '١٩.٩٩'],
    [7, 'invalid-stock-quantity', 'Variant Inventory Qty', '-٥'],
    [7, 'invalid-image-path', 'Image Src', 'C:\\catalog\\saucer.jpg'],
    [8, 'active-zero-price', 'Variant Price', '٠.٠٠'],
    [9, 'extreme-discount', 'Variant Compare At Price', '٩٩.٩٥'],
    [10, 'invalid-sale-price', 'Sale price', '٤٠.٠٠'],
    [13, 'invalid-stock-quantity', 'Variant Inventory Qty', '١٢.٥'],
    [13, 'invalid-image-path', 'Image Src', 'images/bundle.jpg'],
  ]));
  expect(held.blockingItems.every(({ canEdit, canSkip }) => canEdit && canSkip)).toBe(true);
  expect(JSON.parse(await held.buildAuditJson())).toMatchObject({
    canDownload: false,
    guardrails: expect.arrayContaining([expect.objectContaining({ code: 'below-cost-price', rowNumber: 7, rawValue: '١٩.٩٩' })]),
  });

  const reviewBytes = held.buildReviewXlsx({
    sheetName: 'Review', rowHeader: 'Row', actionHeader: 'Action', columnHeader: 'Column', detailsHeader: 'Details',
    formatTitle: item => item.code, formatDetail: item => item.detail,
  });
  const [review] = openWorkbook(reviewBytes).readSheets('Review');
  expect(review.rows.slice(1, 7).map(({ cells }) => cells[0]?.value)).toEqual(['6', '7', '8', '9', '10', '13']);
  expect(review.rows[2].cells[7]?.value).toBe('١٩.٩٩');
  expect(review.rows[7].cells[6]?.value).toBe('00123');

  const fixed = await analyzeSimpleFile(input, { edits: guardrailEdits, skippedRows: [13] });
  expect(fixed).toMatchObject({ status: 'pass', rowCount: 8, blockingItems: [] });
  const csv = decodeCsv(fixed.fixedCsvBytes!);
  expect(csv.encoding).toBe('utf-8-bom');
  expect(parseCsv(csv.text).records.map(({ cells }) => cells)).toEqual([guardHeaders, ...verifiedRows]);
  expect(openWorkbook(fixed.buildFixedXlsx!()).readSheets()[0].rows.map(({ cells }) => cells.map(cell => cell.value)))
    .toEqual([guardHeaders, ...verifiedRows]);
  if (format === 'csv') expect(fixed.rollbackCsvBytes).toEqual(input.bytes);
});

it('holds a populated WooCommerce sale in the default generic catalog even when compare-at or cost is absent', async () => {
  const headers = ['SKU', 'Name', 'Regular price', 'Sale price'];
  const rows = [['00123', 'Tea', '١٢.٥٠', '۱۲.۵۰']];
  const input = { filename: 'sale.csv', bytes: new TextEncoder().encode(serializeCsvRecords([headers, ...rows], 'catalog')) };
  const result = await analyzeSimpleFile(input);
  expect(result).toMatchObject({ platform: 'generic-csv', status: 'blocked', fixedCsvBytes: null });
  expect(result.blockingItems).toEqual([expect.objectContaining({ row: 2, column: 'Sale price', code: 'invalid-sale-price' })]);
  const audit = JSON.parse(await result.buildAuditJson());
  expect(audit.status).toBe('blocked');
  expect(audit.custody).toMatchObject({
    sourceSha256: createHash('sha256').update(input.bytes).digest('hex'),
    sourceByteLength: input.bytes.byteLength,
  });
  expect(audit.custody).not.toHaveProperty('outputSha256');
  const fixed = await analyzeSimpleFile(input, { edits: [{ row: 2, column: 'Sale price', value: '11.50' }] });
  expect(fixed.status).toBe('pass');
  expect(parseCsv(decodeCsv(fixed.fixedCsvBytes!).text).records[1].cells).toEqual(['00123', 'Tea', '12.50', '11.50']);
});

it('preserves malformed CSV evidence when numeric digit conversion would require reserialization', async () => {
  const source = 'Product Name,SKU,Price,Images\nBroken " title,00123,١٢.٥٠,  https://cdn.example.invalid/image.jpg  ';
  const bytes = new TextEncoder().encode(source);
  const result = await analyzeSimpleFile({ filename: 'supplier.csv', bytes });
  expect(result).toMatchObject({ platform: 'salla-v1', status: 'blocked', fixedCsvBytes: null });
  expect(result.fixedGroups).not.toContainEqual(expect.objectContaining({ labelKey: 'arabic-indic-digits' }));
  expect(result.blockingItems).toContainEqual(expect.objectContaining({ row: 2, code: 'invalid-csv' }));
  expect(result.rollbackCsvBytes).toEqual(bytes);
});

it('keeps the malformed source row held after repairing a different catalog cell', async () => {
  const text = [
    'Product Name,SKU,Price,Compare At Price',
    'Broken " title,00123,12.50,15.00',
    'Checked title,00124,15.00,10.00',
  ].join('\n');
  const source = { filename: 'supplier.csv', bytes: new TextEncoder().encode(text) };
  const result = await analyzeSimpleFile(source, { edits: [{ row: 3, column: 'Compare At Price', value: '16.00' }] });
  expect(result.status).toBe('blocked');
  expect(result.fixedCsvBytes).toBeNull();
  expect(result.blockingItems).toEqual([expect.objectContaining({ code: 'invalid-csv', row: 2, canEdit: false })]);
  expect(JSON.parse(await result.buildAuditJson())).toMatchObject({
    status: 'blocked',
    summary: { blockers: 1 },
    diagnostics: expect.arrayContaining([expect.objectContaining({ code: 'invalid-csv', rowNumber: 2 })]),
  });
  expect(result.rollbackCsvBytes).toEqual(source.bytes);
});

it('keeps Shopify quantity whitespace eligible for the native trim', async () => {
  const header = ['Handle', 'Title', 'Variant SKU', 'Variant Price', 'Variant Inventory Qty'];
  const input = {
    filename: 'cup.csv',
    bytes: new TextEncoder().encode(serializeCsvRecords([header, ['cup', 'Cup', '00123', '12.00', '  ٥  ']], 'shopify-products')),
  };
  const result = await analyzeSimpleFile(input);
  expect(result).toMatchObject({ status: 'pass', blockingItems: [] });
  expect(parseCsv(decodeCsv(result.fixedCsvBytes!).text).records[1].cells).toEqual(['cup', 'Cup', '00123', '12.00', '5']);
});

it.each([
  ['salla-v1', 'اسم المنتج', 'الكمية', '٣', '3'],
  ['zid-v1', 'اسم المنتج بالعربي', 'المخزون', 'infinite', 'infinite'],
] as const)('normalizes supported Arabic fields before native %s checks', async (platform, name, quantity, stock, expectedStock) => {
  const header = [name, 'SKU', 'السعر', 'السعر قبل الخصم', 'التكلفة', quantity, 'صور المنتج'];
  const images = 'https://cdn.example.invalid/one.jpg,https://cdn.example.invalid/two.jpg';
  const data = ['شاي', '00123', '١٠.٠٠', '٩.٠٠', '۶.۰۰', stock, '  https://cdn.example.invalid/one.jpg , https://cdn.example.invalid/two.jpg  '];
  const bytes = new TextEncoder().encode(serializeCsvRecords([['ملاحظات: أسعار المورد'], header, data], platform));
  const source = { filename: 'mena-prices.csv', bytes };
  const held = await analyzeSimpleFile(source);
  expect(held).toMatchObject({ platform, status: 'blocked', fixedCsvBytes: null });
  expect(held.blockingItems).toEqual([expect.objectContaining({
    code: 'inverted-compare-at-price', row: 3, column: 'السعر قبل الخصم', rawToken: '٩.٠٠',
  })]);
  const audit = JSON.parse(await held.buildAuditJson());
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  expect(audit).toMatchObject({
    status: 'blocked', parts: [],
    custody: { source: { filename: source.filename, sha256, bytes: bytes.byteLength }, outputs: [] },
  });
  const ready = await analyzeSimpleFile(source, { edits: [{ row: 3, column: 'السعر قبل الخصم', value: '١٢.٠٠' }] });
  expect(ready.status).toBe('pass');
  expect(parseCsv(decodeCsv(ready.fixedCsvBytes!).text).records[1].cells)
    .toEqual(['شاي', '00123', '10.00', '12.00', '6.00', expectedStock, images]);
  expect(JSON.parse(await ready.buildAuditJson())).toMatchObject({
    custody: {
      source: { sha256 },
      outputs: [expect.objectContaining({ sha256: createHash('sha256').update(ready.fixedCsvBytes!).digest('hex') })],
    },
  });
});

it('reports each native MENA media hold once and keeps the uploaded BOM in source custody', async () => {
  const input = {
    filename: 'salla-stock.csv',
    bytes: new TextEncoder().encode('\ufeffProduct Name,SKU,Price,Quantity,Images\nشاي,00123,١٢.٥٠,12.5,images/tea.jpg'),
  };
  const result = await analyzeSimpleFile(input);
  expect(result).toMatchObject({ platform: 'salla-v1', status: 'blocked', fixedCsvBytes: null });
  expect(result.blockingItems.map(({ code }) => code)).toEqual(['invalid-stock-quantity', 'invalid-image-path']);
  expect(result.rollbackCsvBytes).toEqual(input.bytes);
  expect(JSON.parse(await result.buildAuditJson())).toMatchObject({
    summary: { blockers: 2, safeAutoFixes: 1 },
    diagnostics: [
      expect.objectContaining({ code: 'invalid-stock-quantity', rowNumber: 2 }),
      expect.objectContaining({ code: 'invalid-image-path', rowNumber: 2 }),
      expect.objectContaining({ code: 'arabic-indic-digits', rowNumber: 2, before: '١٢.٥٠', after: '12.50' }),
    ],
    custody: { source: { sha256: createHash('sha256').update(input.bytes).digest('hex') }, outputs: [] },
  });
});
