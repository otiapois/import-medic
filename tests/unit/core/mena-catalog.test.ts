import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeCsv, parseCsv, serializeCsv } from '../../../src/core/csv';
import {
  buildMenaCatalogTrapDemo, createMenaCatalogAudit, defaultMenaChunkBytes, menaCatalogFilenames, preflightMenaCatalog,
  type MenaCatalogInput,
} from '../../../src/core/mena-catalog/engine';

const encode = (text: string) => new TextEncoder().encode(text);
const source = (text: string, filename = 'input.csv') => ({ filename, bytes: encode(text) });
const check = (text: string, options: Partial<MenaCatalogInput> = {}) =>
  preflightMenaCatalog({ preset: 'salla-v1', source: source(text), ...options });
const records = (bytes: Uint8Array) => parseCsv(decodeCsv(bytes).text).records;

describe('Salla and Zid local CSV catalog preflight', () => {
  it.each(['salla-v1', 'zid-v1'] as const)('replays the %s trap and retains the trusted changed price', (preset) => {
    const demo = buildMenaCatalogTrapDemo(preset);
    const prefix = preset === 'salla-v1' ? 'salla' : 'zid';
    const fixture = (name: string) => readFileSync(new URL('../../../fixtures/m33/' + prefix + '-' + name + '.csv', import.meta.url));
    expect(records(demo.source.bytes)).toEqual(records(fixture('v02-trap')));
    expect(records(demo.baseline.bytes)).toEqual(records(fixture('v01')));
    const result = preflightMenaCatalog({ ...demo, preset });
    expect(result).toMatchObject({ status: 'blocked', parts: [], rollback: null, rollbackStatus: 'held',
      summary: { rows: 10, blockers: 3, reviewRequired: 6, safeAutoFixes: 3, cleanRows: 4, untouchedRows: 3, exportedRows: 0, withheldRows: 10 } });
    expect(result.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ severity: 'BLOCKER', sourceFile: demo.source.filename, rowNumber: 5, column: 'Images', sku: 'SV-500', variant: 'Large' }),
      expect.objectContaining({ severity: 'BLOCKER', rowNumber: 6, column: 'SKU', sku: 'DP-5', variant: 'Blue' }),
      expect.objectContaining({ severity: 'REVIEW_REQUIRED', rowNumber: 8, column: 'Price', sku: 'PX-75', variant: 'White', before: '299.50 ريال' }),
      expect.objectContaining({ severity: 'REVIEW_REQUIRED', rowNumber: 9, column: 'SKU', sku: '4.19E+11', variant: 'Clear' }),
      expect.objectContaining({ severity: 'SAFE_AUTO_FIX', rowNumber: 10, column: 'Notes', before: '=1+1', after: "'=1+1", applied: false }),
    ]));
    expect(result.factCheck).toMatchObject({ complete: false, changes: [{
      sku: 'XG-120', variant: 'Black', currency: 'SAR', oldPrice: '299.50', newPrice: '289.50',
      previous: { sourceFile: demo.baseline.filename, rowNumber: 2, column: 'Price' },
      current: { sourceFile: demo.source.filename, rowNumber: 2, column: 'Price' },
    }] });
    expect(result.factCheck?.html).toContain('Partial comparison');
  });

  it('conserves exact untouched source records and their cells, repeating the exact original header and one BOM', () => {
    const header = '"اسم المنتج بالعربي","السعر",SKU,المقاس,المخزون,Notes';
    const rows = ['"شاي,\r\nصيني","001.0900","00419",10-12,0007,"""茶""  "', 'قهوة,00.00,00020,250g,infinite,'];
    const original = '\uFEFF' + header + '\n' + rows.join('\n');
    const result = check(original, { preset: 'zid-v1', strict: true, maxRowsPerChunk: 1 });
    expect(result).toMatchObject({ status: 'ready', summary: { cleanRows: 2, untouchedRows: 2, exportedRows: 2 }, rollbackStatus: 'no-baseline' });
    expect(result.parts.map(part => part.rowCount)).toEqual([1, 1]);
    for (const [index, part] of result.parts.entries()) {
      expect(part.bytes).toEqual(encode('\uFEFF' + header + '\r\n' + rows[index] + '\r\n'));
      expect(decodeCsv(part.bytes).encoding).toBe('utf-8-bom');
    }
    expect(records(result.parts[0].bytes)[1].cells).toEqual(['شاي,\r\nصيني', '001.0900', '00419', '10-12', '0007', '"茶"  ']);
  });

  it('counts physical lines after quoted line breaks and excludes pending Yellow rows only in scoped mode', () => {
    const csv = 'Product Name,Price,SKU,Variant,Images,Notes\r\n"قهوة\r\nCoffee",7.50,00419,plain," https://images.example/a , https://images.example/b ",+SUM(A1)\r' +
      'شاي,SAR 150,9001,Dark,,=1+1\n  غطاء  ,9.00,7,Green,,plain\n';
    const partial = check(csv);
    expect(partial).toMatchObject({ status: 'partial', summary: { rows: 3, cleanRows: 2, untouchedRows: 1, exportedRows: 2, withheldRows: 1, reviewRequired: 1 } });
    expect(partial.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'decorated-price', rowNumber: 4, sku: '9001', variant: 'Dark', before: 'SAR 150' }),
      expect.objectContaining({ code: 'neutralize-formula', rowNumber: 4, applied: false }),
    ]));
    expect(records(partial.parts[0].bytes).slice(1).map(row => row.cells)).toEqual([
      ['قهوة\r\nCoffee', '7.50', '00419', 'plain', 'https://images.example/a,https://images.example/b', "'+SUM(A1)"],
      ['  غطاء  ', '9.00', '7', 'Green', '', 'plain'],
    ]);
    expect(check(csv, { strict: true })).toMatchObject({ status: 'blocked', parts: [], rollback: null,
      summary: { blockers: 0, exportedRows: 0, withheldRows: 3, reviewRequired: 1 } });
  });

  it('enforces the exclusive byte limit including BOM and final CRLF, without partially emitting a late oversize', () => {
    expect(defaultMenaChunkBytes).toBe(5_000_000);
    const header = 'Product Name,Price,SKU';
    const row = 'قهوة 咖啡,17.01,00419';
    const required = encode('\uFEFF' + header + '\r\n' + row + '\r\n').byteLength;
    const csv = header + '\n' + row;
    expect(check(csv, { maxChunkBytes: required + 1 }).parts[0].bytes.byteLength).toBe(required);
    expect(check(header + '\nTea,1,0\n' + row, { maxChunkBytes: required, maxRowsPerChunk: 1 })).toMatchObject({
      status: 'blocked', parts: [], diagnostics: expect.arrayContaining([expect.objectContaining({ code: 'row-over-limit', rowNumber: 3, sku: '00419' })]),
    });
    expect(check(csv, { maxChunkBytes: encode('\uFEFF' + header + '\r\n').byteLength })).toMatchObject({
      status: 'blocked', parts: [], diagnostics: expect.arrayContaining([expect.objectContaining({ code: 'header-over-limit', rowNumber: 1 })]),
    });
  });

  it('withholds all output when low row limits would create more than 1,000 files', () => {
    const csv = 'Product Name,Price,SKU\n' + Array.from({ length: 1_001 }, (_, index) => 'Tea,1,sku-' + index).join('\n');
    expect(check(csv, { maxRowsPerChunk: 1 })).toMatchObject({ status: 'blocked', parts: [], rollback: null,
      summary: { rows: 1_001, exportedRows: 0, withheldRows: 1_001 },
      diagnostics: expect.arrayContaining([expect.objectContaining({ code: 'split-output-limit', rowNumber: 1 })]) });
  });

  it('keeps the exact late blocker ahead of the earlier green findings when the audit is capped', async () => {
    const green = Array.from({ length: 510 }, (_, index) => 'قهوة,1.50,SKU-' + index + ',=1+1');
    const csv = ['Product Name,Price,SKU,Notes', ...green, 'شاي,-1,LATE-RED,check original'].join('\n');
    const input: MenaCatalogInput = { preset: 'salla-v1', source: source(csv, 'green-before-late-red.csv') };
    const result = preflightMenaCatalog(input);
    const audit = JSON.parse(await createMenaCatalogAudit(input, result));
    expect(audit).toMatchObject({ status: 'blocked', parts: [], rollback: null,
      summary: { rows: 511, blockers: 1, safeAutoFixes: 511, omittedDiagnostics: 12 } });
    expect(audit.diagnostics).toHaveLength(500);
    expect(audit.diagnostics[0]).toMatchObject({
      severity: 'BLOCKER', code: 'invalid-price', sourceFile: 'green-before-late-red.csv', rowNumber: 512,
      column: 'Price', sku: 'LATE-RED', variant: '', before: '-1',
    });
    expect(audit.diagnostics.slice(1).map(({ rowNumber }: { rowNumber: number }) => rowNumber))
      .toEqual(Array.from({ length: 499 }, (_, index) => index + 2));
  });

  it.each([
    ['Product Name,Cost,SKU\nTea,9,id', 'missing-header', 1, 'Price'],
    ['Product Name,Price,السعر,SKU\nTea,9,9,id', 'ambiguous-header', 1, 'السعر'],
    ['Product Name,Price,SKU,=Formula\nTea,9,id,old', 'unsafe-header', 1, '=Formula'],
    ['Product Name,Price,SKU,Notes,Notes\nTea,9,id,old,new', 'duplicate-header', 1, 'Notes'],
    ['Product Name,Price,SKU\nTea,1,id\nTea,1,id', 'duplicate-sku', 2, 'SKU'],
    ['Product Name,Price,SKU,Quantity\nTea,9,id,infinite', 'invalid-quantity', 2, 'Quantity'],
    ['Product Name,Price,SKU,Quantity\nTea,9,id,-2', 'invalid-quantity', 2, 'Quantity'],
    ['Product Name,Price,SKU\nTea,-1,id', 'invalid-price', 2, 'Price'],
    ['Product Name,Price,SKU\nTea,1e12,id', 'invalid-price', 2, 'Price'],
    ['Product Name,Price,SKU\nTea,,id', 'missing-price', 2, 'Price'],
    ['Product Name,Price,SKU\n,1,id', 'missing-name', 2, 'Product Name'],
    ['Product Name,Price,SKU\nTea,1,', 'missing-sku', 2, 'SKU'],
    ['Product Name,Price,SKU\nBare"Quote,1,id', 'invalid-csv', 2, '(record)'],
    ['Product Name,Price,SKU\n"Spaced" ,1,id', 'invalid-csv', 2, '(record)'],
    ['Product Name,Price,SKU,Images\nTea,1,id,https://images.example/a,https://images.example/b', 'row-width', 2, '(record)'],
  ] as const)('blocks %s at the cited source column', (csv, code, rowNumber, column) => {
    expect(check(csv)).toMatchObject({ status: 'blocked', parts: [], rollback: null,
      diagnostics: expect.arrayContaining([expect.objectContaining({ code, rowNumber, column, severity: 'BLOCKER' })]) });
  });

  it.each(['http:/short', '//relative', 'ftp://images.example/a', 'https://images.example/a,',
    'https://images.example/a,,https://images.example/b', 'https://images.example/a|https://images.example/b',
    'https://images.example/a،https://images.example/b', 'https://images.example/a，https://images.example/b',
    'https://images.example/a%ZZ', 'https://x@example.com/a', 'https://example..test/a'])(
    'holds unsafe single or list image syntax %s', (images) => {
      const result = check(serializeCsv(['Product Name', 'Price', 'SKU', 'Images'], [['Tea', '1', 'id', images]], 'mena-catalog'));
      expect(result).toMatchObject({ status: 'blocked', parts: [], diagnostics: expect.arrayContaining([
        expect.objectContaining({ code: 'invalid-images', rowNumber: 2, column: 'Images', before: images }),
      ]) });
    });

  it('holds invalid UTF-8 and doubled BOM without trying to reconstruct damaged Arabic bytes', () => {
    const csv = 'Product Name,Price,SKU\nTea,1,id';
    const invalid = Buffer.concat([Buffer.from(csv), Buffer.of(0x8D)]);
    for (const bytes of [invalid, encode('\uFEFF\uFEFF' + csv)]) {
      expect(check('', { source: { filename: 'damaged.csv', bytes } })).toMatchObject({
        status: 'blocked', parts: [], diagnostics: [expect.objectContaining({ code: 'invalid-encoding', rowNumber: 1 })],
      });
    }
  });

  it('keeps ordinary date-like codes exact and holds separator-only overload before parsing', () => {
    const csv = 'Product Name,Price,SKU,Size\nTea,1,10-Marble,10-12';
    expect(check(csv, { strict: true })).toMatchObject({ status: 'ready', summary: { untouchedRows: 1, reviewRequired: 0 } });
    expect(check('\n'.repeat(250_001))).toMatchObject({ status: 'blocked',
      diagnostics: [expect.objectContaining({ code: 'source-complexity-limit', rowNumber: 1 })] });
  });

  it('restores exact verified prior prices while preserving other current cells and excluding raw formulas and unknown currency changes', async () => {
    const current = 'Product Name,Price,SKU,Variant,Currency,Stock,Notes\nشاي,289.50,00419,Black,SAR,009,=1+1\n' +
      'قهوة,3.10,V-91,Green,AED,0,keep\nكوب,2.90,V-92,Red,SAR,0,keep\nقلم,30.00,V-93,,SAR,0,keep';
    const prior = 'SKU,Price,Product Name,Variant,Currency,Notes\n00419,00299.500,Old Tea,Black,SAR,=OLD\n' +
      'V-91,4.10,Old Coffee,Green,SAR,baseline\nV-92,6.90,Cup,Blue,SAR,baseline\nV-93,030.000,Pen,,SAR,baseline';
    const input: MenaCatalogInput = { source: source(current, 'v02.csv'), baseline: source(prior, 'v01.csv'), preset: 'salla-v1' };
    const result = preflightMenaCatalog(input);
    expect(result).toMatchObject({ status: 'ready', rollbackStatus: 'available', rollback: { rowCount: 1 } });
    expect(records(result.rollback!.bytes).map(({ cells }) => cells)).toEqual([
      ['Product Name', 'Price', 'SKU', 'Variant', 'Currency', 'Stock', 'Notes'],
      ['شاي', '00299.500', '00419', 'Black', 'SAR', '009', "'=1+1"],
    ]);
    expect(result.factCheck).toMatchObject({ complete: false, changes: [{ sku: '00419', oldPrice: '00299.500', newPrice: '289.50' }] });
    const audit = JSON.parse(await createMenaCatalogAudit(input, result));
    const expected = [
      ...result.parts, result.rollback!,
      { filename: menaCatalogFilenames.factCheckHtml, bytes: encode(result.factCheck!.html) },
      { filename: menaCatalogFilenames.factCheckJson, bytes: encode(result.factCheck!.json) },
    ];
    for (const { filename, bytes } of expected) expect(audit.custody.outputs).toContainEqual({
      filename, bytes: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex'),
    });
    expect(audit.custody.baseline.sha256).toBe(createHash('sha256').update(input.baseline!.bytes).digest('hex'));
    const held = preflightMenaCatalog({ ...input, baseline: source(prior + '\nInvalid,-1,Other,,SAR,will hold') });
    expect(held).toMatchObject({ status: 'blocked', parts: [], rollback: null,
      factCheck: { complete: false, changes: [{ sku: '00419' }] } });
  });

  it('caps only the printed comparison and escapes URL-shaped text and markup', () => {
    const header = ['Product Name', 'Price', 'SKU', 'Variant', 'Currency'];
    const rows = Array.from({ length: 14 }, (_, index) =>
      ['Tea', '289.50', index === 0 ? 'https://x.test/<script>' : 'sku-' + index, 'أسود', 'SAR']);
    const catalog = (records: string[][]) => serializeCsv(header, records, 'mena-catalog');
    const result = check(catalog(rows), { baseline: source(catalog(rows.map(row => [row[0], '299.50', ...row.slice(2)]))) });
    const fact = result.factCheck!;
    expect(fact.complete).toBe(true);
    const comparison = JSON.parse(fact.json);
    expect(comparison).toMatchObject({ printedChanges: 12, omittedFromPrint: 2, changes: expect.any(Array) });
    expect(comparison.changes[0].sku).toBe('https://x.test/<script>');
    expect(fact.changes).toHaveLength(14);
    expect(fact.html.match(/type="checkbox"/g)).toHaveLength(4);
    for (const label of ['Store CSV', 'Product Page', 'Promo Caption', 'Video Subtitles']) expect(fact.html).toContain(label);
    expect(fact.html).toContain('script-src \'none\'');
    expect(fact.html).toContain('omits 2 verified price changes');
    expect(fact.html).toContain('https&#58;&#47;/x.test/&lt;script&gt;');
    expect(fact.html).not.toContain('//');
    expect(fact.html).not.toMatch(/<script/i);
  });

  it('omits exceptionally wide Arabic compatibility ligatures only from the printed comparison', () => {
    const headers = ['Product Name', 'Price', 'SKU', 'Variant', 'Currency'];
    const rows = [
      ['قهوة', '289.50', '\uFDFD'.repeat(30) + '01', '\uFDFD'.repeat(24), 'SAR'],
      ['شاي', '289.50', 'AR-02', '\uFDFA'.repeat(2), 'SAR'],
      ['كوب', '289.50', 'XG-120', 'أسود', 'SAR'],
    ];
    const previous = rows.map(([name, , sku, variant, currency]) => [name, '299.50', sku, variant, currency]);
    const csv = (data: string[][]) => serializeCsv(headers, data, 'mena-catalog');
    const result = check(csv(rows), { baseline: source(csv(previous), 'v01.csv') });
    expect(result).toMatchObject({ status: 'ready', summary: { untouchedRows: 3, exportedRows: 3 }, rollbackStatus: 'available' });
    expect(records(result.parts[0].bytes).map(({ cells }) => cells)).toEqual([headers, ...rows]);
    expect(records(result.rollback!.bytes).map(({ cells }) => cells)).toEqual([headers, ...previous]);
    const factCheck = result.factCheck!;
    expect(JSON.parse(factCheck.json)).toMatchObject({
      complete: true, printedChanges: 1, omittedFromPrint: 2,
      changes: rows.map(([, newPrice, sku, variant, currency]) => ({ sku, variant, oldPrice: '299.50', newPrice, currency })),
    });
    expect(factCheck.html).toContain('omits 2 verified price changes');
    expect(factCheck.html).toContain('XG-120');
    expect(factCheck.html).not.toMatch(/[\uFDFA\uFDFD]/u);
  });
});
