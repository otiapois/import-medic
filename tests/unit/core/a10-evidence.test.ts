import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { decodeCsv, parseCsv, serializeCsv } from '../../../src/core/csv';
import { compareSheets, createSheetDiffAudit, inspectSheetDiffSource } from '../../../src/core/diff/sheet-diff';
import { guardSpreadsheetCell } from '../../../src/core/formula-guard';
import { auditAltText, createAltTextAudit } from '../../../src/core/seo-alt/alt-text-auditor';

const fixture = (name: string) => readFileSync(new URL(`../../../fixtures/${name}`, import.meta.url));
const file = (name: string) => ({ filename: name.split('/').at(-1)!, bytes: fixture(name) });
const csv = (text: string, filename = 'items.csv') => ({ filename, bytes: strToU8(text) });
const document = (headers: string[], rows: string[][]) => csv(serializeCsv(headers, rows, 'evidence'));
const cells = (value: Uint8Array) => parseCsv(decodeCsv(value).text).records.map(({ cells }) => cells);
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

describe('A10 spreadsheet differences', () => {
  it('joins exact raw keys despite reordered columns and roundtrips BOM review and custody', async () => {
    const baseline = file('sheet-diff/baseline.csv');
    const updated = file('sheet-diff/updated.csv');
    const report = compareSheets(baseline, updated);
    expect(report.status).toBe('ready');
    expect(report.summary).toEqual({ added: 1, removed: 1, changed: 2, unchanged: 1 });
    expect(report.rows.slice(0, 2)).toEqual([
      { key: '00123', status: 'changed', baselineLine: 2, updatedLine: 2, changes: [
        { column: 'Price', before: '0.00', after: '1.01', deltaCents: '101', percent: null },
      ] },
      { key: '123', status: 'changed', baselineLine: 4, updatedLine: 4, changes: [
        { column: 'Price', before: '-0.10', after: '0.23', deltaCents: '33', percent: { numerator: '3300', denominator: '10' } },
      ] },
    ]);
    expect(report.rows[2].changes).toContainEqual({ column: 'Notes', before: '', after: null, deltaCents: null, percent: null });
    expect(report.rows[4].changes).toContainEqual({ column: 'Notes', before: null, after: '', deltaCents: null, percent: null });
    expect(decodeCsv(report.reportCsv!).encoding).toBe('utf-8-bom');
    expect(cells(report.reportCsv!)[1]).toEqual(['changed', '00123', '2', '2', 'Price', '0.00', '1.01', 'true', 'true', '101', '', '']);
    const audit = JSON.parse(await createSheetDiffAudit(baseline, updated, report));
    expect(audit.custody.inputs.map(({ sha256 }: { sha256: string }) => sha256)).toEqual([digest(baseline.bytes), digest(updated.bytes)]);
    expect(audit.custody.outputs.map(({ sha256 }: { sha256: string }) => sha256)).toEqual([digest(report.reportCsv!), digest(strToU8(report.reportHtml!))]);
  });

  it('holds ambiguous defaults, duplicate physical lines and malformed source values', async () => {
    const left = file('sheet-diff/duplicate-keys.csv');
    const right = file('sheet-diff/updated.csv');
    const report = compareSheets(left, right);
    expect(report).toMatchObject({ status: 'blocked', reportCsv: null, reportHtml: null, rows: [], issues: [
      { code: 'duplicate-key', source: 'baseline', column: 'SKU', value: '00123', relatedLines: [2, 4] },
    ] });
    expect(JSON.parse(await createSheetDiffAudit(left, right, report)).custody.outputs).toEqual([]);
    const ambiguous = csv('Handle,SKU,Variant SKU\nmug,00123,00123');
    expect(compareSheets(ambiguous, ambiguous).issues).toContainEqual(expect.objectContaining({ code: 'ambiguous-key-column' }));
    expect(compareSheets(ambiguous, ambiguous, { keyColumn: 'Handle' }).summary.unchanged).toBe(1);
    const malformed = csv('SKU,Title\n00123,bad"quote');
    expect(compareSheets(malformed, right).issues).toContainEqual(expect.objectContaining({ code: 'invalid-csv', line: 2 }));
    expect(compareSheets(csv('SKU,Title\n ,missing'), right).issues).toContainEqual(expect.objectContaining({ code: 'missing-key', line: 2 }));
    expect(compareSheets(csv('SKU,Title'), right).summary.added).toBe(4);
  });

  it('uses exact per-side selectors and the stored workbook text, preserves worksheet row numbers, and holds formulas', () => {
    const parts = unzipSync(fixture('supplier-delta/synthetic-pricebook.xlsx'));
    const workbook = Object.keys(parts).find(name => name.endsWith('/workbook.xml'))!;
    const sheetPart = Object.keys(parts).find(name => name.endsWith('/worksheets/sheet1.xml'))!;
    parts[workbook] = strToU8(strFromU8(parts[workbook]).replace(/(<sheet\s+name=")[^"]+/, '$1April'));
    const worksheet = (tail: string) => {
      parts[sheetPart] = strToU8('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
        '<row r="3"><c r="A3" t="inlineStr"><is><t>Item Code</t></is></c><c r="B3" t="inlineStr"><is><t>Price</t></is></c></row>' +
        '<row r="7"><c r="A7" t="inlineStr"><is><t>00123</t></is></c>' + tail + '</row></sheetData></worksheet>');
      return { filename: 'vendor.xlsx', bytes: zipSync(parts) };
    };
    const excel = worksheet('<c r="B7"><v>12345678901234567890.1100</v></c>');
    const updated = csv('SKU,Price\n00123,12345678901234567890.12\n123,9.00');
    expect(inspectSheetDiffSource(excel)).toMatchObject({ worksheet: null, worksheetNames: expect.arrayContaining(['April']),
      issues: [{ code: 'worksheet-required' }] });
    expect(inspectSheetDiffSource({ ...excel, worksheet: 'April' }).worksheet).toBe('April');
    expect(inspectSheetDiffSource({ ...excel, worksheet: 'april' }).issues[0].code).toBe('worksheet-not-found');
    const selection = { baselineKeyColumn: 'Item Code', updatedKeyColumn: 'SKU' };
    expect(compareSheets({ ...excel, worksheet: 'April' }, updated, selection).rows[0]).toMatchObject({ key: '00123', baselineLine: 7, updatedLine: 2,
      changes: [{ column: 'Price', deltaCents: '1', percent: { numerator: '100', denominator: '1234567890123456789011' } }] });
    const bad = worksheet('<c r="B7"><f>1+1</f><v>2</v></c>');
    expect(compareSheets({ ...bad, worksheet: 'April' }, updated, selection).issues[0]).toMatchObject({ code: 'formula-cell', line: 7, value: '1+1' });
  });

  it('guards exported cells and escapes literal URLs and markup in an offline report', () => {
    const name = 'https://assets.example.test/<catalog>.csv';
    const baseline = csv('SKU,Notes\n=00123,"<img src=https://assets.example.test/x>"', name);
    const updated = csv('SKU,Notes\n=00123,@NEW');
    const report = compareSheets(baseline, updated);
    expect(report.rows[0]).toMatchObject({ key: '=00123', changes: [{ after: '@NEW' }] });
    expect(cells(report.reportCsv!)[1].slice(0, 7)).toEqual(['changed', "'=00123", '2', '2', 'Notes',
      '<img src=https://assets.example.test/x>', "'@NEW"]);
    expect(report.reportHtml).toContain("default-src 'none'; script-src 'none'; connect-src 'none'");
    expect(report.reportHtml).toContain('&lt;img src=https&#58;&#47;/assets.example.test/x&gt;');
    expect(report.reportHtml).not.toMatch(/https?:|<img\b|<script\b|\/\//i);
  });
});

describe('A10 image alt text and SEO auditing', () => {
  it('keeps Shopify variant and image-only siblings and changes only selected alt cells in a BOM pair', async () => {
    const catalog = file('seo-alt/shopify-catalog.csv');
    const report = auditAltText(catalog, { platform: 'shopify', language: 'ar' });
    expect(report).toMatchObject({ status: 'ready', altColumn: 'Image alt text', summary: { rows: 4, images: 4, proposals: 2, blockers: 0 } });
    expect(report.proposals[0]).toEqual({ line: 2, column: 'Image alt text', before: '', en: 'Stoneware mug — Blue by Harbor Studio',
      ar: 'Stoneware mug — Blue من Harbor Studio', after: 'Stoneware mug — Blue من Harbor Studio' });
    const original = cells(catalog.bytes);
    const expected = original.map(row => [...row]);
    for (const edit of report.proposals) expected[edit.line - 1][7] = edit.after;
    expect(cells(report.importCsv!)).toEqual(expected);
    expect(cells(report.rollbackCsv!)).toEqual(original);
    expect(report.rollbackCsv!.slice(3)).toEqual(new Uint8Array(catalog.bytes));
    expect(decodeCsv(report.importCsv!).encoding).toBe('utf-8-bom');
    const audit = JSON.parse(await createAltTextAudit(catalog, report));
    expect(audit.custody.outputs.map(({ sha256 }: { sha256: string }) => sha256)).toEqual([digest(report.importCsv!), digest(report.rollbackCsv!)]);
    expect(auditAltText({ ...catalog, bytes: report.importCsv! }, { platform: 'shopify' }).status).toBe('no-changes');
  });

  it('reports disconnected duplicate handles and insecure image URLs while withholding both files', () => {
    const duplicate = auditAltText(file('seo-alt/shopify-duplicate-handles.csv'), { platform: 'shopify' });
    expect(duplicate).toMatchObject({ status: 'blocked', importCsv: null, rollbackCsv: null });
    expect(duplicate.issues).toContainEqual(expect.objectContaining({ code: 'duplicate-handle', line: 4, relatedLines: [2, 4] }));
    const notes = document(['Handle', 'Title', 'Image Src', 'Image Alt Text', 'SEO Description'], [
      ['a', 'Cup', 'http://images.example.test/a', 'a'.repeat(126), 'b'.repeat(161)],
      ['b', 'Bowl', 'https://images.example.test/a b', '', ''],
      ['c', 'Bottle', '//images.example.test/a', '', ''],
    ]);
    const urls = auditAltText(notes, { platform: 'shopify' });
    expect(urls.issues.map(({ code }) => code)).toEqual(expect.arrayContaining([
      'non-https-image-url', 'whitespace-image-url', 'invalid-image-url', 'alt-too-long', 'meta-too-long',
    ]));
    expect(urls.status).toBe('blocked');
  });

  it('distinguishes separate image positions from an ambiguous same-handle image or missing product anchor', () => {
    const header = ['Handle', 'Title', 'Image Src', 'Image Position', 'Image Alt Text'];
    const url = 'https://images.example.test/cup.jpg';
    const distinct = document(header, [['cup', 'Cup', url, '1', ''], ['cup', '', url, '2', '']]);
    expect(auditAltText(distinct, { platform: 'shopify' }).status).toBe('ready');
    const same = document(header, [['cup', 'Cup', url, '01', ''], ['cup', '', url, '1', '']]);
    expect(auditAltText(same, { platform: 'shopify' }).issues).toContainEqual(expect.objectContaining({ code: 'duplicate-handle', relatedLines: [2, 3] }));
    const unanchored = document(header, [['cup', '', '', '', ''], ['cup', 'Cup', url, '1', '']]);
    expect(auditAltText(unanchored, { platform: 'shopify' })).toMatchObject({ status: 'blocked', issues: expect.arrayContaining([
      expect.objectContaining({ code: 'missing-proposal-title', line: 2 }),
    ]) });
  });

  it('uses Salla image positions, requires a safe Zid layout, and only uses an explicit supplied WooCommerce alt field', () => {
    const urls = 'https://images.example.test/one, https://images.example.test/two';
    const salla = document(['اسم المنتج', 'رمز المنتج (SKU)', 'الخيار', 'صور المنتج', 'وصف الصور', 'السعر'], [
      ['كوب, خزف', '00123', 'أسود', urls, 'وصف أصلي,', '3.1400'],
    ]);
    const positional = auditAltText(salla, { platform: 'salla', language: 'ar' });
    expect(positional.status).toBe('ready');
    expect(cells(positional.importCsv!)[1]).toEqual(['كوب, خزف', '00123', 'أسود', urls, 'وصف أصلي,كوب خزف — أسود — الصورة 2', '3.1400']);
    const zid = document(['اسم المنتج بالعربي', 'رمز المخزون (SKU)', 'صور المنتج', 'وصف الصورة'], [['كوب', '00123', urls, '']]);
    expect(auditAltText(zid, { platform: 'zid' }).issues).toContainEqual(expect.objectContaining({ code: 'ambiguous-image-list' }));
    const custom = 'Meta: _product_image_alt_text';
    const woo = document(['ID', 'SKU', 'Name', 'Images', custom, 'Regular price'],
      [['107', '00123', 'Cup', 'https://images.example.test/one', '', '12.000']]);
    expect(auditAltText(woo, { platform: 'woocommerce' }).issues).toContainEqual(expect.objectContaining({ code: 'unsupported-alt-column' }));
    expect(auditAltText(woo, { platform: 'woocommerce', altColumn: 'Regular price' }).issues).toContainEqual(expect.objectContaining({ code: 'invalid-alt-column' }));
    expect(cells(auditAltText(woo, { platform: 'woocommerce', altColumn: custom }).importCsv!)[1]).toEqual([
      '107', '00123', 'Cup', 'https://images.example.test/one', 'Cup', '12.000',
    ]);
  });

  it.each([
    ['shopify', ['Handle', 'Title', 'Image Src'], ['cup', 'Cup']],
    ['salla', ['SKU', 'Product Name', 'Images'], ['00123', 'Cup']],
    ['zid', ['SKU', 'Arabic Name', 'Images'], ['00123', 'كوب']],
    ['woocommerce', ['SKU', 'Name', 'Images'], ['00123', 'Cup']],
  ] as const)('never applies an explicit alt edit to ordinary or ambiguous %s source fields', (platform, headers, row) => {
    const forbidden = ['Tax class', 'Description', 'Body (HTML)', 'SEO Title', 'Regular price', 'Stock', 'ID', 'URL handle',
      'Image Accessibility', 'Image Alternative', 'Image Description Count', 'Image ALT history', 'imageAltTextEnabled'];
    const source = document([...headers, ...forbidden], [[...row, 'https://images.example.test/cup', ...forbidden.map(() => '')]]);
    for (const altColumn of [...forbidden, 'Image Alt Text']) {
      const result = auditAltText(source, { platform, altColumn });
      expect(result, altColumn).toMatchObject({ status: 'blocked', altColumn: null, proposals: [], importCsv: null, rollbackCsv: null });
      expect(result.issues, altColumn).toContainEqual(expect.objectContaining({ code: 'invalid-alt-column', line: 1, column: altColumn }));
    }
  });

  it('uses exact native and clearly named custom image text headers', () => {
    const shopify = document(['Handle', 'Title', 'Image Src', 'Image Alt Text'], [['cup', 'Cup', 'https://images.example.test/cup', '']]);
    expect(auditAltText(shopify, { platform: 'shopify', altColumn: 'Image Alt Text' }).status).toBe('ready');
    expect(auditAltText(shopify, { platform: 'shopify', altColumn: 'image alt text' }).issues[0].code).toBe('invalid-alt-column');
    const sallaHeader = 'custom.productPhotoDescription';
    const salla = document(['SKU', 'Product Name', 'Images', sallaHeader], [['00123', 'Cup', 'https://images.example.test/cup', '']]);
    expect(auditAltText(salla, { platform: 'salla', altColumn: sallaHeader }).proposals[0]).toMatchObject({ column: sallaHeader, after: 'Cup' });
    const zidHeader = 'ملف: النص البديل للصورة';
    const zid = document(['SKU', 'Arabic Name', 'Images', zidHeader], [['00123', 'كوب', 'https://images.example.test/cup', '']]);
    expect(auditAltText(zid, { platform: 'zid', altColumn: zidHeader }).proposals[0]).toMatchObject({ column: zidHeader, after: 'كوب' });
  });

  it('keeps exact blank lines in the replay and guards proposals without silently modifying risky source cells', () => {
    const safe = csv('Handle,Title,Image Src,Image Alt Text\r\na,Cup,https://images.example.test/a,\r\n\r\n');
    const result = auditAltText(safe, { platform: 'shopify' });
    expect(result.status).toBe('ready');
    expect(cells(result.importCsv!).length).toBe(cells(safe.bytes).length);
    const source = document(['Handle', 'Title', 'Image Src', 'Image Alt Text'], [['mug', '＝' + '字'.repeat(130), 'https://images.example.test/x', '']]);
    const risky = auditAltText(source, { platform: 'shopify' });
    expect(risky).toMatchObject({ status: 'blocked', importCsv: null, rollbackCsv: null });
    const { en, ar } = risky.proposals[0];
    for (const text of [en, ar]) {
      expect(text.startsWith("'＝")).toBe(true);
      expect(guardSpreadsheetCell(text)).toBe(text);
      expect(Array.from(text)).toHaveLength(125);
    }
  });
});
