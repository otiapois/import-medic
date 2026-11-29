import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { decodeCsv, parseCsv, serializeCsv } from '../../../src/core/csv';
import { preflightMenaCatalog } from '../../../src/core/mena-catalog/engine';
import { shopifyNativeHeaders } from '../../../src/core/profiles/shopify-products';
import { parseBaseline } from '../../../src/core/shopify-price-diff/source';
import { buildSupplierMapperDemo, listSupplierMapperWorksheets, mapSupplierCatalog, normalizeSupplierHeader,
  normalizeSupplierList, supplierMapperTargets, type SupplierMapperInput } from '../../../src/core/supplier-mapper/engine';

const encoder = new TextEncoder();
const demo = buildSupplierMapperDemo();
const source = (headers: string[], rows: string[][]) => ({
  filename: 'quote.csv', bytes: encoder.encode('\uFEFF' + serializeCsv(headers, rows, 'salla-v1')),
});
const cells = (bytes: Uint8Array) => parseCsv(decodeCsv(bytes).text).records.map(record => record.cells);
const input = (headers: string[], rows: string[][], options: Partial<SupplierMapperInput> = {}): SupplierMapperInput =>
  ({ target: demo.target, source: source(headers, rows), pricing: demo.pricing, ...options });

describe('supplier mapper from real bytes', () => {
  it.each(supplierMapperTargets)('round-trips the ten-row supplier demo into %s', target => {
    const request = buildSupplierMapperDemo(target);
    const result = mapSupplierCatalog(request);
    expect([...request.source.bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(result).toMatchObject({ status: 'ready', rowCount: 10 });
    const { bytes, filename } = result.output!;
    const [headers, first, ...others] = cells(bytes);
    expect(new Set([first, ...others].map(row => row[headers.indexOf(target === 'shopify-products' ? 'Variant SKU' : 'SKU')])).size).toBe(10);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    if (target === 'shopify-products') {
      expect(headers.every(header => shopifyNativeHeaders.has(header))).toBe(true);
      expect(parseBaseline(bytes, filename).issues).toHaveLength(0);
      expect(headers).toEqual(['Handle', 'Title', 'Tags', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Inventory Tracker',
        'Variant Inventory Qty', 'Variant Price', 'Image Src']);
      expect(first).toEqual(['sku-00881', 'زجاجة ماء معزولة / Insulated water bottle', 'تنقل, Travel', 'Variant', 'أزرق Blue',
        '00881', 'shopify', '120', '13.00', 'https://example.com/bottle.jpg']);
    } else {
      expect(preflightMenaCatalog({ preset: target, source: { bytes, filename }, strict: true }).status).toBe('ready');
      expect(headers).toEqual(target === 'salla-v1'
        ? ['Product Name', 'Price', 'SKU', 'Variant', 'Quantity', 'Images', 'Currency']
        : ['Arabic Name', 'Price', 'SKU', 'Option', 'Stock', 'Images', 'Currency']);
      expect(first).toEqual(['زجاجة ماء معزولة / Insulated water bottle', '13.00', '00881', 'أزرق Blue', '120', 'https://example.com/bottle.jpg', 'SAR']);
      expect(result.columns[6]).toMatchObject({ disposition: 'ignored', confirmed: true, nonemptyCount: 10 });
      expect(result.diagnostics).toContainEqual(expect.objectContaining({ code: 'ignored-nonempty-column', line: 2, column: '标签' }));
    }
  });

  it('uses explicit fuzzy approval and exposes missing or ignored data at physical CSV lines', () => {
    const request = input(['ＳＫＵ — 编码', 'Product Ttle', 'سِعْر الوحدة', 'Private Notes'], [
      ['00081', '  أزرق \r\n  Blue   Bottle ', '12.50', 'first'],
      ['00082', 'ثان / Second', '15.00', 'second'],
    ]);
    const held = mapSupplierCatalog(request);
    expect(held.output).toBeNull();
    expect(held.columns[0]).toMatchObject({ confidence: 'alias', field: 'sku' });
    expect(held.columns[1]).toMatchObject({ confidence: 'unmapped', field: null, suggestions: [{ field: 'name', targetHeader: 'Product Name' }] });
    expect(held.diagnostics).toContainEqual(expect.objectContaining({ code: 'unmapped-nonempty-column', line: 2, sourceHeaderLine: 1 }));
    const ignored = mapSupplierCatalog({ ...request, overrides: { 2: 'name', 4: 'ignore' } });
    expect(ignored.columns[1]).toMatchObject({ disposition: 'mapped', confirmed: true, confidence: 'unmapped' });
    expect(cells(ignored.output!.bytes)[1]).toEqual(['أزرق Blue Bottle', '13.00', '00081', 'SAR']);
    expect(normalizeSupplierHeader('رَمـزُ　المنتج (ＳＫＵ)')).toBe('رمزالمنتجsku');
    const shopify = mapSupplierCatalog(input(['sku', 'Title', 'Variant Price'], [['00881', 'Bottle', '3']],
      { target: 'shopify-products' }));
    expect(shopify.columns.map(column => column.confidence)).toEqual(['alias', 'exact', 'exact']);
  });

  it('holds overlaps, duplicates, unsupported source values and ambiguous price evidence', () => {
    const request = input(['SKU', 'Item Code', 'Product Name', 'Unit Price'], [['00081', '00082', 'One', '1.00']]);
    const overlap = mapSupplierCatalog(request);
    expect(overlap).toMatchObject({ status: 'blocked', output: null,
      diagnostics: [{ code: 'competing-columns', sourceColumns: [1, 2], line: 1 }] });
    expect(mapSupplierCatalog({ ...request, overrides: { 2: 'ignore' } }).status).toBe('ready');

    const duplicate = mapSupplierCatalog(input(['SKU', 'Product Name', 'Unit Price'], [
      ['00123', 'One\r\nBottle', '1.25'], ['００１２３', 'Two', '1.50'],
    ]));
    expect(duplicate).toMatchObject({ status: 'blocked', output: null });
    expect(duplicate.diagnostics).toContainEqual(expect.objectContaining({ code: 'duplicate-sku', line: 2, relatedLines: [2, 4] }));
    expect(mapSupplierCatalog(input(['SKU', 'Product Name', 'Unit Price'], [['00123', 'One', '12,50']])).diagnostics)
      .toContainEqual(expect.objectContaining({ code: 'invalid-supplier-cost', line: 2, value: '12,50' }));
    expect(mapSupplierCatalog(input(['SKU', 'Product Name', 'Unit Price', 'Currency'], [['00123', 'One', '12.50', 'USD']])).diagnostics)
      .toContainEqual(expect.objectContaining({ code: 'source-currency-mismatch', line: 2 }));
    expect(mapSupplierCatalog(input(['SKU', 'Product Name', 'Unit Price', 'Stock'], [['00123', 'One', '12.50']])))
      .toMatchObject({ output: null, diagnostics: [{ code: 'row-width', line: 2 }] });
  });

  it('adds exact and near title/SKU warnings with physical record positions and keeps distinct IDs', () => {
    const checked = mapSupplierCatalog(input(['SKU', 'Product Name', 'Unit Price'], [
      ['00881', '  Water\r\n Bottle ', '1.25'], ['00-881', 'Water-Bottle', '1.50'], ['00003', 'Water bottle', '1.50'],
    ]));
    expect(cells(checked.output!.bytes).slice(1).map(row => row[2])).toEqual(['00881', '00-881', '00003']);
    const { diagnostics } = checked;
    expect(diagnostics.filter(x => x.severity === 'WARNING').map(({ code, relatedLines }) => [code, relatedLines])).toEqual([
      ['near-duplicate-sku', [2, 4]], ['duplicate-title', [2, 5]], ['near-duplicate-title', [2, 4, 5]],
    ]);
  });

  it('keeps a Shopify sibling blank title and both native option values verbatim', () => {
    const checked = mapSupplierCatalog(input(['Handle', 'Title', 'Variant SKU', 'Variant Price', 'Option1 Name', 'Option1 Value', 'Vendor', 'Tags'], [
      ['water-bottle', 'Water Bottle', '00021', '5', 'Color', 'Blue, Dark', '  Harbor   Trading  ', 'Travel, travel,  سَفَر، سَفَر'],
      ['water-bottle', '', '00022', '7', '', 'Red', '', ''],
    ], { target: 'shopify-products' }));
    expect(cells(checked.output!.bytes)).toEqual([
      ['Handle', 'Title', 'Vendor', 'Tags', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price'],
      ['water-bottle', 'Water Bottle', 'Harbor Trading', 'Travel, سَفَر', 'Color', 'Blue, Dark', '00021', '5.20'],
      ['water-bottle', '', '', '', '', 'Red', '00022', '7.28'],
    ]);
    expect(normalizeSupplierList(' Red, RED，Plum، plum, ')).toBe('Red, Plum');
  });

  it.each([
    ['0.1', '0.1', '1', 'none', '0.01'],
    ['1.005', '1', '1', 'none', '1.01'],
    ['3.95', '1', '1', 'ending-95', '3.95'],
    ['3.951', '1', '1', 'ending-95', '4.95'],
    ['3.991', '1', '1', 'ending-99', '4.99'],
    ['3.50', '1', '1', 'nearest-whole', '4.00'],
  ] as const)('uses a single rounding step for %s × %s × %s (%s)', (cost, fxRate, multiplier, rounding, expected) => {
    const request = input(['SKU', 'Product Name', 'Cost'], [['00881', 'Bottle', cost]],
      { pricing: { ...demo.pricing, fxRate, rule: { mode: 'multiplier', multiplier }, rounding } });
    expect(cells(mapSupplierCatalog(request).output!.bytes)[1][1]).toBe(expected);
  });

  it('validates required FX and markup or target margin before emitting bytes', () => {
    const request = input(['SKU', 'Product Name', 'Cost'], [['00881', 'Bottle', '3.11']]);
    for (const pricing of [
      { ...request.pricing, fxRate: '0' },
      { ...request.pricing, fxRate: '1,25' },
      { ...request.pricing, rule: { mode: 'target-margin', marginPercent: '100' } as const },
      { ...request.pricing, targetCurrency: 'AED', rounding: 'nearest-whole' } as const,
    ]) {
      expect(mapSupplierCatalog({ ...request, pricing })).toMatchObject({ output: null,
        diagnostics: [{ code: 'invalid-pricing' }] });
    }
    const pricing = { ...request.pricing, fxRate: '1.21', targetCurrency: 'USD',
      rule: { mode: 'target-margin', marginPercent: '33.33' } } as const;
    expect(cells(mapSupplierCatalog({ ...request, pricing }).output!.bytes)[1]).toEqual(['Bottle', '5.64', '00881', 'USD']);
  });

  it('opens only the named visible XLSX sheet and retains text SKUs plus worksheet row references', () => {
    const workbook = unzipSync(readFileSync(new URL('../../../fixtures/supplier-delta/synthetic-pricebook.xlsx', import.meta.url)));
    const sheet = Object.keys(workbook).find(name => /\/worksheets\/sheet1\.xml$/i.test(name))!;
    const workbookXml = Object.keys(workbook).find(name => /\/workbook\.xml$/i.test(name))!;
    expect(strFromU8(workbook[workbookXml])).toContain('sheet');
    workbook[sheet] = strToU8('<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
      '<row r="3"><c r="A3" t="inlineStr"><is><t>货号</t></is></c><c r="B3" t="inlineStr"><is><t>品名</t></is></c><c r="C3" t="inlineStr"><is><t>成本价</t></is></c></row>' +
      '<row r="8"><c r="A8" t="inlineStr"><is><t>00881</t></is></c><c r="B8" t="inlineStr"><is><t>قارورة / Flask</t></is></c><c r="C8"><v>12.50</v></c></row>' +
      '</sheetData></worksheet>');
    const bytes = zipSync(workbook);
    const [worksheet] = listSupplierMapperWorksheets(bytes);
    const request = { ...demo, overrides: undefined, source: { filename: 'supplier.xlsx', bytes, worksheet } };
    const checked = mapSupplierCatalog(request);
    expect(checked).toMatchObject({ status: 'ready', worksheet, rowCount: 1 });
    expect(cells(checked.output!.bytes)[1]).toEqual(['قارورة / Flask', '13.00', '00881', 'SAR']);
    expect(mapSupplierCatalog({ ...request, source: { ...request.source, worksheet: 'Missing Sheet' } }))
      .toMatchObject({ status: 'blocked', diagnostics: expect.arrayContaining([expect.objectContaining({ code: 'worksheet-required' })]) });
    workbook[sheet] = strToU8(strFromU8(workbook[sheet]).replace('<c r="A8" t="inlineStr"><is><t>00881</t></is></c>', '<c r="A8"><v>881</v></c>'));
    expect(mapSupplierCatalog({ ...request, source: { ...request.source, bytes: zipSync(workbook) } }))
      .toMatchObject({ status: 'blocked', output: null, diagnostics: expect.arrayContaining([expect.objectContaining({ code: 'unsafe-source-cell', line: 8 })]) });
  });
});
