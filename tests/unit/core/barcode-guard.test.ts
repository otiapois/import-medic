import { describe, expect, it } from 'vitest';
import { auditBarcodes, isBarcodeHeader, isCatalogSkuHeader } from '../../../src/core/catalog/barcode-guard';
import { decodeCsv, parseCsv, serializeCsv } from '../../../src/core/csv';

describe('catalog barcode guard', () => {
  it('uses explicit Shopify options for distinct owners when the export has no SKU or variant ID', () => {
    const result = auditBarcodes({
      platform: 'shopify-products',
      headers: ['Handle', 'Title', 'Variant SKU', 'Option1 Value', 'Variant Barcode'],
      rows: [
        { line: 5, cells: ['tee', 'Tee', '', '', '96385074'] },
        { line: 6, cells: ['tee', '', '', 'Red', '96385074'] },
        { line: 12, cells: ['tee', '', '', 'Blue', '96385074'] },
        { line: 13, cells: ['tee', '', '', ' red ', '96385074'] },
      ],
    });
    expect(result.fixes).toEqual([]);
    expect(result.issues).toEqual([
      { code: 'duplicate-barcode', rowNumber: 6, relatedRow: 12, column: 'Variant Barcode', rawValue: '96385074' },
      { code: 'duplicate-barcode', rowNumber: 12, relatedRow: 6, column: 'Variant Barcode', rawValue: '96385074' },
    ]);
  });

  it('recognizes explicit barcode and SKU aliases without matching unrelated or list-adjacent fields', () => {
    expect(['Variant Barcode', 'Product UPC/EAN', 'EAN-13', 'gtin_14', '  Ｂａｒｃｏｄｅ ', 'الباركود', '商品条码', 'Barcodes']
      .every(isBarcodeHeader)).toBe(true);
    expect(['QR code', 'Barcode image URL', 'Shipping barcode format', 'Notes'].some(isBarcodeHeader)).toBe(false);
    expect(['SKU', 'Variant_SKU', 'Product Code/SKU', 'Supplier SKU', 'رمز المخزون (SKU)', '商品编码']
      .every(isCatalogSkuHeader)).toBe(true);
    expect(['Product ID', 'Parent SKU', 'Quantity', 'SKU Notes'].some(isCatalogSkuHeader)).toBe(false);
  });

  it.each([
    ['EAN-8', '9638-5074', '96385074'],
    ['UPC-A', '\u00a00123 456 78905\u202f', '012345678905'],
    ['EAN-13', ' 400-6381-333931 ', '4006381333931'],
    ['GTIN-14', ' 000 123456 78905 ', '00012345678905'],
  ])('repairs only separations in a valid %s', (column, before, after) => {
    const headers = Object.freeze(['SKU', column, 'Description']);
    const original = Object.freeze({ line: 7, cells: Object.freeze(['00003', before, before]) });
    const rows = Object.freeze([original]);
    const result = auditBarcodes({ headers, rows });

    expect(result.issues).toEqual([]);
    expect(result.fixes).toEqual([{ code: 'barcode-separators', rowNumber: 7, column, before, after }]);
    expect(result.rows).toEqual([{ line: 7, cells: ['00003', after, before] }]);
    expect(original.cells).toEqual(['00003', before, before]);
    expect(auditBarcodes({ headers, rows: result.rows })).toEqual({ rows: result.rows, issues: [], fixes: [] });
  });

  it('reports the expected check digit but never replaces, pads or reformats an invalid barcode', () => {
    const column = ' Variant Barcode ';
    const rawValue = ' 400-6381-333932 ';
    const rows = [{ line: 8, cells: [rawValue] }];
    const result = auditBarcodes({ headers: [column], rows });

    expect(result.issues).toEqual([{ code: 'invalid-gtin-check-digit', rowNumber: 8, column, rawValue, expectedCheckDigit: '1' }]);
    expect(result.fixes).toEqual([]);
    expect(result.rows).toBe(rows);
  });

  it('preserves custom and native legacy identifiers, numerical look-alikes and blanks', () => {
    const headers = ['Barcode', 'Barcodes', 'GTIN, UPC, EAN, or ISBN', 'UPC', 'UPC-E'];
    const rows = [
      { line: 2, cells: ['BOX-001', String.raw`gtin:012345678905; custom:A\;B`, '123456789X', '01234567', '01234567'] },
      { line: 3, cells: ['00012345A', 'custom:012345678905', 'STORE-2', '', ''] },
      { line: 4, cells: ['000123', '', '', '', ''] },
      { line: 5, cells: ['012,345678905', '', '', '', ''] },
      { line: 6, cells: ['012.345678905', '', '', '', ''] },
      { line: 7, cells: ['-012345678905', '', '', '', ''] },
      { line: 8, cells: ['012345678905-', '', '', '', ''] },
      { line: 9, cells: ['012345678905\n', '', '', '', ''] },
      { line: 10, cells: ['012345\t678905', '', '', '', ''] },
      { line: 11, cells: ['012345\u200b678905', '', '', '', ''] },
      { line: 12, cells: ['０１２３４５６７８９０５', '', '', '', ''] },
      { line: 13, cells: ['012345\u2212678905', '', '', '', ''] },
      { line: 14, cells: [' \u00a0', '', '', '', ''] },
    ];

    const result = auditBarcodes({ headers, rows, platform: 'shopify-products' });
    expect(result).toEqual({ rows, issues: [], fixes: [] });
    expect(result.rows).toBe(rows);
  });

  it('validates declared GS1 widths without treating a blank explicit field as malformed', () => {
    const headers = ['GTIN', 'EAN', 'UPC-A', 'GTIN-14', 'SKU'];
    const rows = [{ line: 3, cells: ['A-012345678905', '012345678905', '96385074', ' 9638-5074 ', '001'] },
      { line: 4, cells: ['', '', ' ', '', '002'] }];
    const result = auditBarcodes({ headers, rows });

    expect(result.issues).toEqual(headers.slice(0, 4).map((column, index) => ({
      code: 'invalid-gtin-format', rowNumber: 3, column, rawValue: rows[0].cells[index],
    })));
    expect(result.rows).toBe(rows);
    expect(result.fixes).toEqual([]);
  });

  it('preserves lexical and worksheet scientific evidence and excludes uncertain owners from duplicate checks', () => {
    const headers = ['SKU', '条形码', 'Notes'];
    const rows = [
      { line: 3, cells: [' 1.234E+10 ', '012345678905', '5E4'] },
      { line: 6, cells: ['00011', ' 4.006381333931e+12 ', '7E2'] },
      { line: 8, cells: ['012345678905', '012345678905', '6E7'] },
      { line: 9, cells: ['CAT-012', '012345678905'] },
      { line: 14, cells: ['CAT-013', '012345678905'] },
    ];
    const scientificCells = new Map([[8, new Set([0, 2])], [9, new Set([1])]]);
    const result = auditBarcodes({ headers, rows, scientificCells });

    expect(result.issues).toEqual([
      { code: 'scientific-sku', rowNumber: 3, column: 'SKU', rawValue: ' 1.234E+10 ' },
      { code: 'scientific-barcode', rowNumber: 6, column: '条形码', rawValue: ' 4.006381333931e+12 ' },
      { code: 'scientific-sku', rowNumber: 8, column: 'SKU', rawValue: '012345678905' },
      { code: 'scientific-barcode', rowNumber: 9, column: '条形码', rawValue: '012345678905' },
    ]);
    expect(result.rows).toBe(rows);
    expect(result.fixes).toEqual([]);
  });

  it('uses only valid equivalent GS1 strings across exact SKU or standalone owners', () => {
    const headers = ['Handle', 'Variant SKU', 'Barcode'];
    const rows = [
      { line: 2, cells: ['aurora', '001', '012345678905'] },
      { line: 3, cells: ['aurora', '001', '0012345678905'] },
      { line: 5, cells: ['aurora', '', '00012345678905'] },
      { line: 7, cells: ['aurora-second-variant', '01', '000 12345678905'] },
      { line: 9, cells: [' standalone ', '', '012345678905'] },
      { line: 10, cells: [' standalone ', '', '00012345678905'] },
      { line: 11, cells: ['shipper', '002', '012345678904'] },
      { line: 12, cells: ['shipper', '', '4006381333931'] },
    ];
    const result = auditBarcodes({ headers, rows, platform: 'shopify-products' });

    expect(result.issues).toEqual([
      { code: 'duplicate-barcode', rowNumber: 2, column: 'Barcode', rawValue: '012345678905', relatedRow: 7 },
      { code: 'duplicate-barcode', rowNumber: 7, column: 'Barcode', rawValue: '000 12345678905', relatedRow: 2 },
      { code: 'duplicate-barcode', rowNumber: 9, column: 'Barcode', rawValue: '012345678905', relatedRow: 2 },
      { code: 'invalid-gtin-check-digit', rowNumber: 11, column: 'Barcode', rawValue: '012345678904', expectedCheckDigit: '5' },
    ]);
    expect(result.rows[3].cells[2]).toBe('00012345678905');
    expect(result.rows[0]).toBe(rows[0]);
  });

  it('keeps exact variant identity ahead of product and treats anonymous standalone rows as separate owners', () => {
    const headers = ['Product ID', 'Variant ID', 'Variant SKU', 'Barcode'];
    const rows = [
      { line: 2, cells: ['100', '4', 'C-04', '96385074'] },
      { line: 3, cells: ['100', '4', '', '96385074'] },
      { line: 4, cells: ['100', '5', '', '96385074'] },
      { line: 5, cells: ['', '', '', '000096385074'] },
      { line: 6, cells: ['', '', '', '96385074'] },
    ];
    const result = auditBarcodes({ headers, rows });

    expect(result.issues.map(({ rowNumber, relatedRow }) => [rowNumber, relatedRow]))
      .toEqual([[2, 4], [4, 2], [5, 2], [6, 2]]);
    expect(result.fixes).toEqual([]);
  });

  it('never lets a shared product or supplier SKU mask distinct variant SKUs', () => {
    const headers = ['Product SKU', 'Supplier SKU', 'Variant SKU', 'Barcode'];
    const rows = ['A', 'a'].map((sku, index) => ({ line: index + 1, cells: ['BASE-00', 'SUP-00', sku, '4006381333931'] }));
    const result = auditBarcodes({ headers, rows });

    expect(result.issues.map(({ rowNumber, relatedRow }) => [rowNumber, relatedRow])).toEqual([[1, 2], [2, 1]]);
  });

  it('round-trips CSV bytes with leading zeros, unchanged custom data and physical source lines', () => {
    const source = new TextEncoder().encode('Product Name,SKU,Barcode\r\n' +
      '"First\r\nItem",00001," 0123-4567 8905 "\r\nSecond,00002,custom-009\r\n');
    const [header, ...rows] = parseCsv(decodeCsv(source).text).records;
    const result = auditBarcodes({ headers: header.cells, rows, platform: 'salla-v1' });
    const output = new TextEncoder().encode(serializeCsv(header.cells, result.rows.map(row => row.cells), 'salla-v1'));
    const [replayedHeader, ...replayedRows] = parseCsv(decodeCsv(output).text).records;

    expect(result.issues).toEqual([]);
    expect(result.fixes.map(fix => fix.rowNumber)).toEqual([2]);
    expect(replayedHeader.cells).toEqual(header.cells);
    expect(replayedRows.map(row => [row.line, ...row.cells])).toEqual([
      [2, 'First\r\nItem', '00001', '012345678905'], [4, 'Second', '00002', 'custom-009'],
    ]);
    expect(auditBarcodes({ headers: replayedHeader.cells, rows: replayedRows, platform: 'salla-v1' }))
      .toEqual({ rows: replayedRows, issues: [], fixes: [] });
  });
});
