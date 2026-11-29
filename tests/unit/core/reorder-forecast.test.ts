import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { parseCsv, serializeCsvRecords } from '../../../src/core/csv';
import { buildPurchaseOrder } from '../../../src/core/purchase-order/engine';
import { reorderForecastDemo } from '../../../src/core/reorder-forecast/demo';
import {
  buildReorderForecast, inspectReorderForecastSupplier, reorderForecastFilenames, type ReorderForecastOptions,
} from '../../../src/core/reorder-forecast/engine';
import { offlineReportCsp } from '../../../src/core/report-html';

const fixture = (filename: string) => readFileSync(new URL('../../../fixtures/m32/' + filename, import.meta.url));
const bytes = (text: string) => new TextEncoder().encode(text);
const text = (data: Uint8Array) => new TextDecoder().decode(data);
const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const report = (data: Uint8Array) => JSON.parse(text(data));
const csv = (data: Uint8Array) => parseCsv(text(data)).records.map(row => row.cells);
const forecast = (velocity: string, supplier: string, options?: ReorderForecastOptions) =>
  buildReorderForecast({ velocity: { filename: 'velocity.csv', bytes: bytes(velocity) },
    supplier: { filename: 'terms.csv', bytes: bytes(supplier) }, options });
const velocityHeaders = 'SKU,Available Stock,Units Sold,Lookback Days\n';
const supplierHeaders = 'SKU,Lead Time Days,Safety Buffer Days,Target Cover Days\n';

function termsWorkbook({ numericSku = false, formulaLead = false } = {}) {
  const ns = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const relationship = (id: string, type: string, path: string) =>
    '<Relationship Id="' + id + '" Type="' + ns + type + '" Target="' + path + '"/>';
  const textCell = (address: string, value: string) => '<c r="' + address + '" t="inlineStr"><is><t>' + value + '</t></is></c>';
  const sheet = '<worksheet><sheetData><row r="4">' + textCell('A4', 'SKU') + textCell('B4', 'Lead Time Days') +
    textCell('C4', 'Location') + '</row><row r="12">' +
    (numericSku ? '<c r="A12" s="1"><v>123</v></c>' : textCell('A12', '00123')) +
    '<c r="B12">' + (formulaLead ? '<f>2+3</f>' : '') + '<v>5</v></c>' + textCell('C12', 'East &amp; West') +
    '</row></sheetData></worksheet>';
  return zipSync(Object.fromEntries(Object.entries({
    '[Content_Types].xml': '<Types/>',
    '_rels/.rels': '<Relationships>' + relationship('rId1', 'officeDocument', 'xl/workbook.xml') + '</Relationships>',
    'xl/workbook.xml': '<workbook xmlns:r="' + ns + '"><sheets><sheet name="Approved Terms" r:id="rId1"/>' +
      '<sheet name="Hidden Terms" state="hidden" r:id="rId2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships>' + relationship('rId1', 'worksheet', 'worksheets/sheet1.xml') +
      relationship('rId2', 'worksheet', 'worksheets/sheet2.xml') + relationship('rId3', 'styles', 'styles.xml') + '</Relationships>',
    'xl/styles.xml': '<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="00000"/></numFmts>' +
      '<cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': sheet,
    'xl/worksheets/sheet2.xml': sheet,
  }).map(([path, xml]) => [path, strToU8(xml)])));
}

describe('M32 reorder forecast', () => {
  it('matches both demo fixtures, covers all four tiers, and passes the actual CSV bytes to M22', async () => {
    const demo = reorderForecastDemo();
    for (const file of [demo.velocity, demo.supplier]) {
      expect(text(fixture(file.filename)).replaceAll('\r\n', '\n')).toBe(text(file.bytes));
    }
    const result = await buildReorderForecast(demo);
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') throw new Error(text(result.files.audit));
    expect(result.summary).toEqual({ critical: 1, warning: 1, healthy: 1, slowMovers: 1 });
    expect(result.rows).toMatchObject([
      { sku: '00123', velocityLine: 2, supplierLine: 2, leadTimeDemand: 42, safetyStock: 14, reorderPoint: 56, targetStock: 70, risk: 'CRITICAL', daysOfCover: '6.0' },
      { sku: '00124', leadTimeDemand: 5, safetyStock: 7, reorderPoint: 12, targetStock: 18, risk: 'WARNING', daysOfCover: '7.6' },
      { sku: '00125', leadTimeDemand: 6, safetyStock: 3, reorderPoint: 9, targetStock: 20, risk: 'HEALTHY', daysOfCover: '15.3' },
      { sku: '00126', reorderPoint: 0, targetStock: 0, risk: 'SLOW_MOVER', daysOfCover: null },
    ]);
    expect(csv(result.files.csv)).toEqual([
      ['SKU', 'Available', 'Location', 'Reorder Point', 'Target Stock'],
      ['00123', '12', 'North', '56', '70'], ['00124', '12', 'North', '12', '18'],
      ['00125', '23', 'North', '9', '20'], ['00126', '9', 'North', '0', '0'],
    ]);
    expect(parseCsv(text(result.files.csv)).lineEnding).toBe('crlf');
    const po = await buildPurchaseOrder({ filename: reorderForecastFilenames.csv, bytes: result.files.csv },
      [{ filename: 'supplier-order-catalog.csv', bytes: fixture('supplier-order-catalog.csv'), label: 'Demo supplier' }]);
    expect(po).toMatchObject({ status: 'ready', targetLocation: 'North', issues: [],
      summary: { belowReorder: 2, unitsOrdered: 64, totalCents: 7000 }, groups: [{ lines: [
        { sku: '00123', reorderPoint: 56, targetStock: 70, orderQty: 58 },
        { sku: '00124', reorderPoint: 12, targetStock: 18, orderQty: 6 },
      ] }] });
    expect(report(result.files.audit)).toMatchObject({
      status: 'ready', availabilityBasis: 'reported', rows: result.rows,
      custody: { velocity: { sha256: hash(demo.velocity.bytes) }, supplier: { sha256: hash(demo.supplier.bytes) },
        outputs: { csv: { sha256: hash(result.files.csv) }, html: { sha256: hash(result.files.html) } } },
    });
  });

  it('clamps the independently rounded ceilings and rounds days of cover half-to-even', async () => {
    const velocity = velocityHeaders + 'A,1,4,1\nB,3,4,1\nC,0,1,2\nD,0,0,2\nE,0,9007199254740991,9007199254740990';
    const supplier = supplierHeaders + 'A,0,0,0\nB,0,0,0\nC,1,1,1\nD,0,0,0\nE,1,0,0';
    const result = await forecast(velocity, supplier);
    expect(result).toMatchObject({ status: 'ready', rows: [
      { daysOfCover: '0.2' }, { daysOfCover: '0.8' },
      { leadTimeDemand: 1, safetyStock: 1, reorderPoint: 2, targetStock: 2, daysOfCover: '0.0', risk: 'CRITICAL' },
      { daysOfCover: null, risk: 'CRITICAL' },
      { leadTimeDemand: 2, reorderPoint: 2, targetStock: 2 },
    ] });
  });

  it('uses only a missing stock column to assume zero and omits an unnamed location in the native CSV', async () => {
    const supplier = supplierHeaders + '00123,1,,';
    const result = await forecast('SKU,Units Sold,Period Days\n00123,2,7', supplier,
      { defaultSafetyBufferDays: '3', defaultTargetCoverDays: '10' });
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') throw new Error(text(result.files.audit));
    expect(result.availabilityBasis).toBe('assumed-zero');
    expect(csv(result.files.csv)).toEqual([['SKU', 'Available', 'Reorder Point', 'Target Stock'], ['00123', '0', '2', '4']]);
    expect(report(result.files.audit).availabilityNote).toContain('Available stock was assumed to be 0');
    expect(text(result.files.html)).toContain('Available stock was assumed to be 0');
    const blank = await forecast(velocityHeaders + '00123,,2,7', supplier);
    expect(blank).toMatchObject({ status: 'blocked', availabilityBasis: 'reported',
      issues: [{ code: 'invalid-whole-number', source: 'velocity', column: 'Available Stock', line: 2, value: '' }] });
    expect(Object.keys(blank.files)).toEqual(['audit']);
  });

  it('holds invalid and ambiguous fields with physical CSV coordinates and no output fingerprints', async () => {
    const velocity = 'SKU,Available,Units Sold,Period Days,Note\r\n00123,0,2,2,"first\r\nline"\r\n\r\n00123,0,-1,0,line';
    const supplier = supplierHeaders + '00123,-2,0.25,1';
    const result = await forecast(velocity, supplier);
    expect(result).toMatchObject({ status: 'blocked', issues: [
      { source: 'velocity', code: 'invalid-whole-number', line: 5, column: 'Units Sold', value: '-1' },
      { source: 'velocity', code: 'invalid-whole-number', line: 5, column: 'Period Days', value: '0' },
      { source: 'velocity', code: 'duplicate-sku-location', line: 2, lines: [2, 5], sku: '00123' },
      { source: 'supplier', code: 'invalid-whole-number', line: 2, column: 'Lead Time Days', value: '-2' },
      { source: 'supplier', code: 'invalid-whole-number', line: 2, column: 'Safety Buffer Days', value: '0.25' },
    ] });
    expect(report(result.files.audit).custody.outputs).toEqual({});
    const ambiguous = await forecast('\nSKU,Available,Available Stock,Units Sold,Period Days,Lookback Days\n00123,1,2,3,4,5', supplierHeaders + '00123,0,0,0');
    expect(ambiguous.issues).toMatchObject([
      { code: 'ambiguous-column', line: 2, column: 'Available Stock or Available' },
      { code: 'ambiguous-column', line: 2, column: 'Period Days or Lookback Days' },
    ]);
    const malformed = await forecast(velocityHeaders.trimEnd() + ',Memo\n00123,1,2,3,Bare"Quote', supplierHeaders + '00123,0,0,0');
    expect(malformed.issues).toMatchObject([{ code: 'invalid-csv', line: 2 }]);
  });

  it('uses exact keys, resolves specific/generic settings, and holds missing, ambiguous, and duplicate final keys', async () => {
    const velocity = 'SKU,Available,Units Sold,Period Days,Location\n';
    const supplier = 'SKU,Lead Time Days,Location\n';
    const terms = supplier + '00123,3,East\n00123,4,west\n00123,5,\n00124,6,Other';
    const good = await forecast(velocity + '00123,0,1,1,East\n00123,0,1,1,West', terms);
    expect(good).toMatchObject({ status: 'ready', rows: [
      { location: 'East', supplierLine: 2, leadTimeDays: 3 }, { location: 'West', supplierLine: 4, leadTimeDays: 5 },
    ] });
    expect(report(good.files.audit).unusedSupplierRows).toBe(2);
    const bad = await forecast(velocity + '00123,0,1,1,\n123,0,1,1,East\n00124,2,1,1,East', terms);
    expect(bad.issues).toMatchObject([
      { code: 'ambiguous-supplier-location', line: 2, related: [{ line: 2 }, { line: 3 }, { line: 4 }] },
      { code: 'missing-supplier-match', line: 3, sku: '123', related: [] },
      { code: 'missing-supplier-match', line: 4, related: [{ line: 5 }] },
    ]);
    const duplicate = await forecast(velocity + '00123,0,1,1,\n00123,0,1,1,East', supplier + '00123,3,East');
    expect(duplicate).toMatchObject({ status: 'blocked', issues: [{ code: 'duplicate-final-sku-location', line: 2, lines: [2, 3] }] });
    const mixed = await forecast(velocity + '00123,0,1,1,\n00124,0,1,1,', supplier + '00123,3,East\n00124,3,');
    expect(mixed).toMatchObject({ status: 'blocked', issues: [{ code: 'mixed-location-scope', line: 3, related: [{ line: 2 }] }] });
  });

  it('holds formula-like identities and exact threshold overflow without silently rewriting the join key', async () => {
    const result = await forecast('SKU,Available,Units Sold,Period Days,Location\n@00123,0,1,1,North\n00042,0,1,1,=North',
      'SKU,Lead Time Days,Location\n@00123,1,North\n00042,1,=North');
    expect(result).toMatchObject({ status: 'blocked', issues: [
      { source: 'velocity', code: 'unsafe-identifier', line: 2, column: 'SKU', value: '@00123' },
      { source: 'velocity', code: 'unsafe-identifier', line: 3, column: 'Location', value: '=North' },
      { source: 'supplier', code: 'unsafe-identifier', line: 2, column: 'SKU', value: '@00123' },
      { source: 'supplier', code: 'unsafe-identifier', line: 3, column: 'Location', value: '=North' },
    ] });
    const range = await forecast(velocityHeaders + '00123,0,9007199254740991,1', supplierHeaders + '00123,1,1,1');
    expect(range).toMatchObject({ status: 'blocked', issues: [
      { code: 'threshold-out-of-range', line: 2, value: '18014398509481982', related: [{ source: 'supplier', line: 2 }] },
    ] });
  });

  it('uses named visible XLSX rows, holds cached formula and numeric formatted IDs, and hashes the entire workbook', async () => {
    const file = { filename: 'supplier.xlsx', bytes: termsWorkbook() };
    const velocity = { filename: 'velocity.csv', bytes: bytes(velocityHeaders + '00123,0,2,2') };
    expect(inspectReorderForecastSupplier(file)).toMatchObject({ worksheetNames: ['Approved Terms'], selectedWorksheet: null,
      issues: [{ code: 'supplier-worksheet-required' }] });
    expect((await buildReorderForecast({ velocity, supplier: { ...file, sheetName: 'Hidden Terms' } })).status).toBe('blocked');
    const supplier = { ...file, sheetName: 'Approved Terms' };
    const good = await buildReorderForecast({ velocity, supplier });
    expect(good).toMatchObject({ status: 'ready', rows: [{ sku: '00123', location: 'East & West', supplierLine: 12, leadTimeDays: 5 }] });
    expect(report(good.files.audit).custody.supplier).toMatchObject({ sha256: hash(file.bytes), selectedSheet: 'Approved Terms' });
    const bad = await buildReorderForecast({ velocity, supplier: { ...supplier, bytes: termsWorkbook({ numericSku: true, formulaLead: true }) } });
    expect(bad).toMatchObject({ status: 'blocked', issues: [
      { code: 'invalid-sku', source: 'supplier', line: 12, column: 'SKU', value: '123' },
      { code: 'invalid-whole-number', source: 'supplier', line: 12, column: 'Lead Time Days', value: '5' },
    ] });
  });

  it('keeps exact quoted keys and escapes filenames and Workspace Profile branding in offline HTML', async () => {
    const sku = '00,123 "Summer"\r\n2026';
    const location = ' North, Annex ';
    const filename = '<img src=https://example.invalid/a> // files.csv';
    const velocity = { filename, bytes: bytes(serializeCsvRecords([
      ['SKU', 'Available', 'Units Sold', 'Period Days', 'Location'], [sku, '0', '9', '5', location],
    ], 'reorder-forecast')) };
    const supplier = { filename: 'terms.csv', bytes: bytes(serializeCsvRecords([
      ['SKU', 'Lead Time Days'], [sku, '5'],
    ], 'reorder-forecast')) };
    const profile = { filename: 'profile.json', bytes: bytes(JSON.stringify({
      version: 1, storeName: 'Example Store', platform: 'shopify', storeCurrency: 'USD',
      branding: { agencyName: '<script>alert(1)</script>', preparedFor: 'Client', contactNote: '// example.invalid or http://example.invalid', accentKey: 'navy' },
    })) };
    const result = await buildReorderForecast({ velocity, supplier, options: { workspaceProfile: profile } });
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') throw new Error(text(result.files.audit));
    const po = await buildPurchaseOrder({ filename: reorderForecastFilenames.csv, bytes: result.files.csv }, [{
      filename: 'supplier.csv', label: 'Supplier', bytes: bytes(serializeCsvRecords([['SKU', 'Unit Cost'], [sku, '0.01']], 'purchase-order')),
    }]);
    expect(po).toMatchObject({ status: 'ready', targetLocation: location, groups: [{ lines: [{ sku, currentQty: 0 }] }] });
    const html = text(result.files.html);
    expect(html).toContain(offlineReportCsp);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=https&#58;&#47;/example.invalid/a&gt;');
    expect(html).not.toMatch(/<script\b|<[^>]+\s(?:src|href)\s*=|(?:https?:|\/\/)/i);
    expect(html).toContain(hash(profile.bytes));
    expect(report(result.files.audit).custody.workspaceProfile.sha256).toBe(hash(profile.bytes));
  });
});
