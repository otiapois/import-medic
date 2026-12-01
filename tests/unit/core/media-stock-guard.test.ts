import { describe, expect, it } from 'vitest';
import { auditMediaAndStock } from '../../../src/core/catalog/media-stock-guard';
import { decodeCsv, parseCsv, serializeCsv } from '../../../src/core/csv';

describe('catalog media and stock guard', () => {
  it('changes digits only in recognized stock and money cells without mutating the source', () => {
    const headers = Object.freeze(['SKU', '商品名称', 'السعر', 'Regular price', 'Compare-at price / UAE', '库存量', 'In stock?', 'Notes']);
    const first = Object.freeze({ line: 2, cells: Object.freeze(['٠٠۱', '茶 ١', '٠٠١٢٫۳۴', '۰۹.٥٠', '٤٢', '٠۷', '١', '٥']) });
    const second = Object.freeze({ line: 4, cells: Object.freeze(['۰۰۲', 'شاي ٢', '8.50', '', '9', '0', 'yes', '۱']) });
    const rows = Object.freeze([first, second]);

    const result = auditMediaAndStock({ headers, rows });

    expect(result.issues).toEqual([]);
    expect(result.rows[0].cells).toEqual(['٠٠۱', '茶 ١', '0012٫34', '09.50', '42', '07', '١', '٥']);
    expect(result.rows[1]).toBe(second);
    expect(first.cells[2]).toBe('٠٠١٢٫۳۴');
    expect(result.fixes).toEqual([
      { code: 'arabic-indic-digits', rowNumber: 2, column: 'السعر', before: '٠٠١٢٫۳۴', after: '0012٫34' },
      { code: 'arabic-indic-digits', rowNumber: 2, column: 'Regular price', before: '۰۹.٥٠', after: '09.50' },
      { code: 'arabic-indic-digits', rowNumber: 2, column: 'Compare-at price / UAE', before: '٤٢', after: '42' },
      { code: 'arabic-indic-digits', rowNumber: 2, column: '库存量', before: '٠۷', after: '07' },
    ]);
    const replay = auditMediaAndStock({ headers, rows: result.rows });
    expect(replay.fixes).toEqual([]);
    expect(replay.rows).toBe(result.rows);
  });

  it.each(['Inventory quantity', 'Variant Inventory Qty', 'Quantity', 'الكمية', 'Stock', 'Stock Quantity', 'المخزون', '库存', '数量'])(
    'normalizes whole stock in %s, preserving leading zeros', (column) => {
      const result = auditMediaAndStock({ headers: [column], rows: [{ line: 4, cells: ['۰١۲۳٤٥۶٧۸٩'] }] });
      expect(result.issues).toEqual([]);
      expect(result.fixes).toEqual([{ code: 'arabic-indic-digits', rowNumber: 4, column, before: '۰١۲۳٤٥۶٧۸٩', after: '0123456789' }]);
    },
  );

  it.each([
    ['-٥', '-5'], ['٢.۵', '2.5'], ['٢٫۵', '2٫5'], ['۱٬٠٠٠', '1٬000'], ['-1', '-1'], ['0.0', '0.0'],
    ['out', 'out'], ['2e3', '2e3'], ['1,000', '1,000'],
  ])('holds invalid stock %j with the original value', (before, after) => {
    const column = ' Inventory quantity ';
    const rows = [{ line: 8, cells: [before] }];
    const result = auditMediaAndStock({ headers: [column], rows, platform: 'shopify-products' });
    expect(result.issues).toEqual([{ code: 'invalid-stock-quantity', rowNumber: 8, column, rawValue: before }]);
    expect(result.rows[0].cells[0]).toBe(after);
    expect(result.fixes).toEqual(before === after ? [] : [{ code: 'arabic-indic-digits', rowNumber: 8, column, before, after }]);
  });

  it('defers valid Shopify quantity whitespace to the native trim and keeps the MENA profile strict', () => {
    const rows = [' 5 ', '5\n', ' '].map((value, index) => ({ line: index + 3, cells: [value] }));
    expect(auditMediaAndStock({ headers: ['Inventory quantity'], rows, platform: 'shopify-products' }))
      .toEqual({ rows, issues: [], fixes: [] });
    expect(auditMediaAndStock({ headers: ['الكمية'], rows, platform: 'salla-v1' }).issues.map(issue => issue.rowNumber))
      .toEqual([3, 4, 5]);
  });

  it('preserves valid single URL punctuation and rejects malformed DNS labels', () => {
    const urls = [' https://cdn.example/path;format=png?fields=a,b ', 'https://-cdn.example/pic.jpg', 'https://cdn_.example/pic.jpg'];
    const rows = urls.map((url, index) => ({ line: index + 4, cells: [url] }));
    const result = auditMediaAndStock({ headers: ['Image Src'], rows });
    expect(result.rows[0].cells).toEqual([urls[0].trim()]);
    expect(result.issues.map(issue => issue.rowNumber)).toEqual([5, 6]);
    expect(result.fixes).toHaveLength(1);
  });

  it('keeps blank stock optional and preserves the exact native Zid token', () => {
    const headers = ['Stock', 'المخزون', 'Quantity', 'Inventory quantity', 'In stock?', 'Stock Quantity'];
    const rows = [{ line: 2, cells: ['infinite', 'infinite', 'infinite', 'Infinite', 'yes', ''] }];
    const zid = auditMediaAndStock({ headers, rows, platform: 'zid-v1' });
    expect(zid.issues.map(issue => issue.column)).toEqual(['Quantity', 'Inventory quantity']);
    expect(zid.rows).toBe(rows);
    expect(zid.fixes).toEqual([]);
    expect(auditMediaAndStock({ headers, rows, platform: 'salla-v1' }).issues.map(issue => issue.column))
      .toEqual(['Stock', 'المخزون', 'Quantity', 'Inventory quantity']);
  });

  it('leaves spreadsheet formula text intact in numeric fields', () => {
    const rows = [{ line: 2, cells: ['=SUM(١)', '+SUM(۱)', '-٥', '@SUM(٢)'] }];
    const result = auditMediaAndStock({ headers: ['Price', 'Cost per item', 'Stock', 'Quantity'], rows });
    expect(result.rows[0].cells).toEqual(['=SUM(١)', '+SUM(۱)', '-5', '@SUM(٢)']);
    expect(result.fixes).toEqual([{ code: 'arabic-indic-digits', rowNumber: 2, column: 'Stock', before: '-٥', after: '-5' }]);
    expect(result.issues.map(issue => issue.rawValue)).toEqual(['-٥', '@SUM(٢)']);
  });

  it.each(['Image Src', 'Product image URL', 'Variant Image', 'Variant image URL', 'Image URL', '主图', 'رابط الصورة'])(
    'trims a valid single image URL in %s and leaves commas and other characters intact', (column) => {
      const url = 'HTTPS://Example.test/a,b%20١.jpg?lot=۲#۳';
      const before = '\t' + url + '\u00a0';
      const result = auditMediaAndStock({ headers: [column], rows: [{ line: 8, cells: [before] }] });
      expect(result.issues).toEqual([]);
      expect(result.rows[0].cells).toEqual([url]);
      expect(result.fixes).toEqual([{ code: 'image-url-whitespace', rowNumber: 8, column, before, after: url }]);
    },
  );

  it.each(['Images', 'صور المنتج', 'الصور', '图片'])(
    'trims complete image lists in %s without changing URL text or commas', (column) => {
      const before = ' https://images.example/a%2cb.jpg ,\tHTTP://images.example/b.jpg?part=١ ';
      const after = 'https://images.example/a%2cb.jpg,HTTP://images.example/b.jpg?part=١';
      const result = auditMediaAndStock({ headers: [column], rows: [{ line: 4, cells: [before] }] });
      expect(result.issues).toEqual([]);
      expect(result.rows[0].cells).toEqual([after]);
      expect(result.fixes).toEqual([{ code: 'image-url-whitespace', rowNumber: 4, column, before, after }]);
    },
  );

  it.each([
    'C:\\images\\photo.jpg', '/var/photos/photo.jpg', '../photos/photo.jpg', '//images.example/a.jpg',
    'file:///C:/images/photo.jpg', 'data:image/png;base64,abc', 'blob:https://images.example/abc',
    'ftp://images.example/photo.jpg', 'https:///photo.jpg', 'https://user:pass@images.example/photo.jpg',
    'https://@images.example/photo.jpg', 'https://images..example/photo.jpg', 'https://images.example/a%zz.jpg',
    'https://images.example/a b.jpg', 'https://images.example/a\tb.jpg', 'https://images.example/a\\b.jpg', '   ',
  ])('holds an invalid image path %j without changing any cells', (path) => {
    const rows = [{ line: 9, cells: [path] }];
    const result = auditMediaAndStock({ headers: [' Image URL '], rows });
    expect(result.rows).toBe(rows);
    expect(result.fixes).toEqual([]);
    expect(result.issues).toEqual([{ code: 'invalid-image-path', rowNumber: 9, column: ' Image URL ', rawValue: path }]);
  });

  it.each(['../photo.jpg', '', 'https://images.example/a b.jpg'])(
    'holds an image list containing invalid %j without trimming any part of it', (invalid) => {
      const before = ' https://images.example/photo.jpg , ' + invalid;
      const rows = [{ line: 2, cells: [before] }];
      const result = auditMediaAndStock({ headers: ['Images'], rows });
      expect(result.rows).toBe(rows);
      expect(result.fixes).toEqual([]);
      expect(result.issues).toEqual([{ code: 'invalid-image-path', rowNumber: 2, column: 'Images', rawValue: before }]);
    },
  );

  it('replays normalized CSV bytes while preserving quoted source lines and unrelated cells', () => {
    const original = 'اسم المنتج,SKU,السعر,الكمية,صور المنتج\r\n' +
      '"شاي\r\nالأول",٠٠١,٠٩.٥٠,۰۵," https://images.example/a , https://images.example/b "\r\n' +
      'شاي,٠٠٢,١٠,٠,';
    const [header, ...rows] = parseCsv(decodeCsv(new TextEncoder().encode(original)).text).records;
    const result = auditMediaAndStock({ headers: header.cells, rows, platform: 'salla-v1' });
    const serialized = serializeCsv(header.cells, result.rows.map(row => row.cells), 'salla-v1');
    const [exportedHeader, ...exportedRows] = parseCsv(decodeCsv(new TextEncoder().encode(serialized)).text).records;

    expect(result.issues).toEqual([]);
    expect(result.fixes.map(fix => fix.rowNumber)).toEqual([2, 2, 2, 4, 4]);
    expect(exportedHeader.cells).toEqual(header.cells);
    expect(exportedRows.map(row => [row.line, ...row.cells])).toEqual([
      [2, 'شاي\r\nالأول', '٠٠١', '09.50', '05', 'https://images.example/a,https://images.example/b'],
      [4, 'شاي', '٠٠٢', '10', '0', ''],
    ]);
    expect(auditMediaAndStock({ headers: exportedHeader.cells, rows: exportedRows, platform: 'salla-v1' }))
      .toEqual({ rows: exportedRows, issues: [], fixes: [] });
  });
});
