import { describe, expect, it } from 'vitest';
import { auditListingHygiene } from '../../../src/core/catalog/listing-hygiene-guard';
import { decodeCsv, parseCsv, serializeCsv } from '../../../src/core/csv';

const hidden = '\u200b\u200c\u200d\ufeff\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069';

describe('listing hygiene guard', () => {
  it('limits repairs to eligible catalog roles and keeps exact before and after evidence', () => {
    const headers = Object.freeze(['URL handle', 'Title', 'SKU', 'Variant Barcode', 'Price', 'Tags', 'Notes', 'Slug']);
    const before = Object.freeze([
      `tea${hidden}-cup`, `  Green\u00a0${hidden}\tTea  `, `00${hidden}42`, `0123${hidden}45678905`, `19.${hidden}00`,
      ` first\u00a0  tag ,  second\t tag , , last${hidden} `, `Keep${hidden}\t  this`, 'cup_slug',
    ]);
    const untouched = Object.freeze({ line: 9, cells: Object.freeze(['clean-cup', 'Cup', '00043', '', '10', 'one,two', '', 'clean']) });
    const rows = Object.freeze([Object.freeze({ line: 6, cells: before }), untouched]);
    const result = auditListingHygiene({ headers, rows, platform: 'shopify-products' });
    const after = ['tea-cup', 'Green Tea', '0042', '012345678905', '19.00',
      `first tag,second tag,,last${hidden}`, before[6], before[7]];

    expect(result.issues).toEqual([]);
    expect(result.fixes).toEqual(headers.slice(0, 6).map((column, index) => ({
      code: index === 5 ? 'listing-whitespace' : 'listing-hidden-characters', rowNumber: 6,
      column, before: before[index], after: after[index],
    })));
    expect(result.rows[0]).toEqual({ line: 6, cells: after });
    expect(result.rows[1]).toBe(untouched);
    expect(rows[0].cells).toBe(before);
    expect(auditListingHygiene({ headers, rows: result.rows, platform: 'shopify-products' }))
      .toEqual({ rows: result.rows, issues: [], fixes: [] });
  });

  it('recognizes exact localized catalog aliases without treating accounting or image notes as body HTML', () => {
    const marker = '<script></script>';
    const headers = ['商品名称', 'رمز المخزون (SKU)', '单价', '条形码', 'وسوم', '商品描述', 'وصف المنتج', 'Image Description'];
    const rows = [{ line: 4, cells: ['  茶  壶 ', '0\u200b7', '1\u20668', '9638\ufeff5074', ' أ  ب ', marker, marker, marker] }];
    const result = auditListingHygiene({ headers, rows, platform: 'generic-csv' });
    expect(result.rows[0].cells).toEqual(['茶 壶', '07', '18', '96385074', 'أ ب', marker, marker, marker]);
    expect(result.issues).toEqual(headers.slice(5, 7).map(column => ({
      code: 'unsafe-description-markup', rowNumber: 4, column, rawValue: marker,
    })));

    const payments = [{ line: 10, cells: ['2026-12-01', marker, '20.00', 'Office'] }];
    expect(auditListingHygiene({ headers: ['Date', 'Description', 'Amount', 'Category'], rows: payments }))
      .toEqual({ rows: payments, fixes: [], issues: [] });
  });

  it('leaves other format characters and unlisted source columns at their exact text', () => {
    const retained = '\u180e\u200e\u200f\u2060\u2065\u206a';
    const headers = ['SKU', 'Title', 'Price', 'Barcode', 'Tags', 'Body (HTML)', 'Slug', 'SEO Title', 'SKU Notes'];
    const values = [`00${retained}${hidden}1`, `茶${retained}${hidden}包`, ...Array.from({ length: 7 }, () => `a${retained}b`)];
    const result = auditListingHygiene({ headers, rows: [{ line: 2, cells: values }] });
    expect(result.issues).toEqual([]);
    expect(result.fixes.map(({ column }) => column)).toEqual(['SKU', 'Title']);
    expect(result.rows[0].cells).toEqual([`00${retained}1`, `茶${retained}包`, ...values.slice(2)]);
  });

  it.each(['<ScRiPt></ScRiPt>', '<IFRAME>', 'javascript:', '<p ONERROR = "">', '<p onload\n= "">'])(
    'holds a raw description marker and keeps its exact value: %s', marker => {
      const value = `  ${'ordinary text '.repeat(500)}${marker}\n`;
      const rows = [{ line: 8, cells: [value] }];
      const result = auditListingHygiene({ headers: ['Body (HTML)'], rows });
      expect(result.rows).toBe(rows);
      expect(result.fixes).toEqual([]);
      expect(result.issues).toEqual([{ code: 'unsafe-description-markup', rowNumber: 8, column: 'Body (HTML)', rawValue: value }]);
    });

  it('preserves marketed copy, escaped markup and benign lookalike words', () => {
    const rows = [{ line: 3, cells: ['  <p data-onload="note">Tea &lt;script&gt; / iframe stand / javascript guide</p>\r\n'] }];
    const result = auditListingHygiene({ headers: ['Description'], platform: 'shopify-products', rows });
    expect(result.rows).toBe(rows);
    expect(result.issues).toEqual([]);
    expect(result.fixes).toEqual([]);
  });

  it('holds raw URL delimiters and whitespace under exact handle and slug aliases', () => {
    const headers = ['Handle', ' URL handle ', 'Slug', 'Product Slug'];
    const raw = ['cup?colour', 'cup\u00a0large', 'cup#detail&view%20', 'cup/large'];
    const rows = [{ line: 13, cells: raw }];
    const result = auditListingHygiene({ headers, rows });
    expect(result.rows).toBe(rows);
    expect(result.fixes).toEqual([]);
    expect(result.issues).toEqual(headers.map((column, index) => ({
      code: 'invalid-listing-slug', rowNumber: 13, column, rawValue: raw[index],
    })));
  });

  it('counts exact Unicode code points only in dedicated SEO fields', () => {
    const headers = ['SEO Title', 'SEO Description', 'Product Title', 'Meta Description Notes'];
    const boundary = ['🚀'.repeat(70), 'ع'.repeat(320), '巾'.repeat(80), 'x'.repeat(500)];
    const above = [boundary[0] + ' ', boundary[1] + '🚀', boundary[2], boundary[3]];
    const rows = [{ line: 3, cells: boundary }, { line: 19, cells: above }];
    const result = auditListingHygiene({ headers, rows });
    expect(result.rows).toBe(rows);
    expect(result.fixes).toEqual([]);
    expect(result.issues).toEqual([
      { code: 'seo-title-too-long', rowNumber: 19, column: headers[0], rawValue: above[0], limit: 70 },
      { code: 'seo-description-too-long', rowNumber: 19, column: headers[1], rawValue: above[1], limit: 320 },
    ]);
  });

  it('holds a candidate handle or SKU change that would merge distinct source identities', () => {
    const headers = ['Handle', 'Title', 'SKU'];
    const rows = [
      { line: 6, cells: ['te\u200ba', 'Tea', '00\u200b1'] },
      { line: 7, cells: ['te\u200ba', '', '002'] },
      { line: 12, cells: ['tea', 'Other Tea', '001'] },
      { line: 17, cells: ['\u200b', 'Tea cup', '003'] },
    ];
    const result = auditListingHygiene({ headers, rows, platform: 'shopify-products' });
    expect(result.rows).toBe(rows);
    expect(result.fixes).toEqual([]);
    expect(result.issues).toEqual([
      { code: 'listing-reference-conflict', rowNumber: 6, column: 'Handle', rawValue: rows[0].cells[0], relatedRow: 12 },
      { code: 'listing-reference-conflict', rowNumber: 6, column: 'SKU', rawValue: rows[0].cells[2], relatedRow: 12 },
      { code: 'listing-reference-conflict', rowNumber: 7, column: 'Handle', rawValue: rows[1].cells[0], relatedRow: 12 },
      { code: 'listing-reference-conflict', rowNumber: 17, column: 'Handle', rawValue: rows[3].cells[0] },
    ]);
  });

  it('preserves WooCommerce Parent and list references across prospective SKU changes', () => {
    const headers = ['ID', 'Type', 'Name', 'SKU', 'Parent', 'Grouped products', 'Upsells', 'Cross-sells'];
    const rawSku = 'P\u200b,01';
    const rows = [
      { line: 4, cells: ['41', 'variable', 'P', rawSku, '', '', '', ''] },
      { line: 9, cells: ['42', 'variation', '', 'v1', rawSku, '', '', ''] },
      { line: 11, cells: ['43', 'simple', 'Related', 'v2', '', '', 'OTHER, P\\,01', ''] },
      { line: 15, cells: ['44', 'simple', 'Unaffected', 'Q\u200b', '', 'id:41', '', ''] },
    ];
    const result = auditListingHygiene({ headers, rows });
    expect(result.fixes).toEqual([{ code: 'listing-hidden-characters', rowNumber: 15, column: 'SKU', before: 'Q\u200b', after: 'Q' }]);
    expect(result.issues).toEqual([
      { code: 'listing-reference-conflict', rowNumber: 4, column: 'SKU', rawValue: rawSku, relatedRow: 9 },
      { code: 'listing-reference-conflict', rowNumber: 9, column: 'Parent', rawValue: rawSku, relatedRow: 4 },
      { code: 'listing-reference-conflict', rowNumber: 11, column: 'Upsells', rawValue: rows[2].cells[6], relatedRow: 4 },
    ]);
    expect(result.rows.slice(0, 3).every((row, index) => row === rows[index])).toBe(true);
    expect(result.rows[3].cells[5]).toBe('id:41');
  });

  it.each([
    { platform: 'zid-v1', headers: ['رمز المخزون (SKU)', 'رمز المنتج الأب (SKU)'], rows: [['P\u202a', ''], ['V', 'P\u202a']] },
    { platform: 'generic-csv', headers: ['Item Type', 'Product ID', 'Product Code/SKU'], rows: [['Product', '5', 'P\u202a'], ['Rule', '', 'P\u202a']] },
  ] as const)('retains other native exact SKU relationships', ({ platform, headers, rows: source }) => {
    const rows = source.map((cells, index) => ({ line: 4 + index, cells }));
    const result = auditListingHygiene({ headers, rows, platform });
    expect(result.rows).toBe(rows);
    expect(result.fixes).toEqual([]);
    expect(result.issues.map(issue => [issue.code, issue.rowNumber, issue.relatedRow, issue.rawValue])).toEqual([
      ['listing-reference-conflict', 4, 5, 'P\u202a'], ['listing-reference-conflict', 5, 4, 'P\u202a'],
    ]);
  });

  it('round-trips catalog bytes and maintains physical lines and exact raw review values', () => {
    const source = new TextEncoder().encode('Product Name,SKU,Tags,Body (HTML),Notas\r\n' +
      '"  Té  verde ",00\u200b12," té,  regalo ","<p>Line one\r\nline two</p>"," x, y "\r\n' +
      '红茶,00009,,<iframe>,keep\r\n');
    const [header, ...rows] = parseCsv(decodeCsv(source).text).records;
    const result = auditListingHygiene({ headers: header.cells, rows, platform: 'salla-v1' });
    const output = new TextEncoder().encode(serializeCsv(header.cells, result.rows.map(row => row.cells), 'salla-v1'));
    const [replayedHeader, ...replayed] = parseCsv(decodeCsv(output).text).records;

    expect(result.issues).toEqual([{ code: 'unsafe-description-markup', rowNumber: 4, column: 'Body (HTML)', rawValue: '<iframe>' }]);
    expect(result.fixes.map(({ rowNumber }) => rowNumber)).toEqual([2, 2, 2]);
    expect(replayedHeader.cells).toEqual(header.cells);
    expect(replayed.map(({ line, cells }) => [line, ...cells])).toEqual([
      [2, 'Té verde', '0012', 'té,regalo', '<p>Line one\r\nline two</p>', ' x, y '],
      [4, '红茶', '00009', '', '<iframe>', 'keep'],
    ]);
  });
});
