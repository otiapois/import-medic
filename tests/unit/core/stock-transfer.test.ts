import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { decodeCsv, parseCsv, serializeCsv } from '../../../src/core/csv';
import { buildStockTransfer, inspectStockTransferBaseline, inspectStockTransferRules, stockTransferFilenames } from '../../../src/core/stock-transfer/engine';
import type { StockTransferSource } from '../../../src/core/stock-transfer/types';

const utf8 = new TextEncoder();
const fixture = (filename: string) => ({ filename, bytes: readFileSync(new URL('../../../fixtures/m28/' + filename, import.meta.url)) });
const sample = () => fixture('three-warehouses.csv');
const read = (bytes: Uint8Array) => parseCsv(decodeCsv(bytes).text).records.map(({ cells }) => cells);
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const input = (filename: string, head: string[], rows: string[][]): StockTransferSource =>
  ({ filename, bytes: utf8.encode(serializeCsv(head, rows, 'stock-transfer')) });
const rules = (rows: string[][]) => input('transfer-rules.csv', ['SKU', 'Location', 'Target Stock'], rows);

describe('M28 stock-transfer engine', () => {
  it('verifies on-hand conservation and restores exact native state on real input bytes', async () => {
    const baseline = sample();
    const policy = fixture('transfer-rules.csv');
    const result = await buildStockTransfer(baseline, policy);
    expect(result.issues).toEqual([]);
    expect(result.status).toBe('ready');
    expect(result.transfers.map(row => [row.sku, row.fromLocation, row.toLocation, row.quantity])).toEqual([
      ['00007', 'North', 'Central', 11n], ['00123', 'North', 'South', 12n], ['00123', 'Central', 'South', 6n],
    ]);
    expect(result.transfers[1]).toMatchObject({ donorBefore: 24n, donorAfter: 12n, recipientBefore: 3n, recipientAfter: 15n,
      donorOnHandBefore: 31n, donorOnHandAfter: 19n, recipientOnHandBefore: 7n, recipientOnHandAfter: 19n });
    expect(result.unmetDeficits).toEqual([{ sku: '00123', location: 'South', targetStock: 22n, available: 21n, quantity: 1n, line: 4 }]);
    expect(result.slipHtml).toContain('Unmet deficits for 1 SKU.');
    expect(result.conservation).toEqual([
      { sku: '00007', before: 60n, after: 60n, drift: 0n },
      { sku: '00123', before: 57n, after: 57n, drift: 0n },
      { sku: '00420', before: 5n, after: 5n, drift: 0n },
    ]);
    expect(result.inventory[0]).toMatchObject({ onHandRaw: '0031', pendingOnHandNew: '0099', committed: 4n, unavailable: 3n, incoming: 8n });
    expect(result.verification).toMatchObject({ checked: true, restoredRows: 5, unchangedRows: 2, pickListChecked: true });
    expect(read(result.pickListCsv!)).toEqual([
      ['Transfer ID', 'SKU', 'From Location', 'To Location', 'Transfer Qty', 'Donor Before', 'Donor After', 'Recipient Before', 'Recipient After'],
      ['TR-000001', '00007', 'North', 'Central', '11', '32', '21', '4', '15'],
      ['TR-000002', '00123', 'North', 'South', '12', '24', '12', '3', '15'],
      ['TR-000003', '00123', 'Central', 'South', '6', '15', '9', '15', '21'],
    ]);

    const original = read(baseline.bytes);
    const restored = original.map(row => row.slice());
    const headers = ['Handle', 'Title', 'SKU', 'Option 1 Name', 'Option 1 Value', 'Location', 'On hand (current)', 'On hand (new)'];
    for (const candidate of [result.updateCsv!, result.rollbackCsv!]) {
      const [head, ...changes] = read(candidate);
      expect(head).toEqual(headers);
      for (const change of changes) {
        const source = restored.find(row => row[2] === change[2] && row[5] === change[5])!;
        expect(source.slice(0, 6)).toEqual(change.slice(0, 6));
        expect(source[10]).toBe(change[6]);
        source[10] = change[7];
      }
    }
    expect(read(result.updateCsv!).slice(1).map(row => row.slice(-2))).toEqual([
      ['0031', '19'], ['0019', '13'], ['0007', '25'], ['0037', '26'], ['0008', '19'],
    ]);
    expect(restored).toEqual(original);
    expect(JSON.parse(result.auditJson).conservation).toEqual(result.conservation.map(proof => ({
      sku: proof.sku, before: String(proof.before), after: String(proof.after), drift: '0',
    })));
    const outputs = [
      [stockTransferFilenames.pickList, result.pickListCsv!], [stockTransferFilenames.update, result.updateCsv!],
      [stockTransferFilenames.rollback, result.rollbackCsv!], [stockTransferFilenames.html, utf8.encode(result.slipHtml!)],
    ] as const;
    expect(result.custody.outputs).toEqual(outputs.map(([filename, bytes]) => ({ filename, byteLength: bytes.length, sha256: hash(bytes) })));
    expect(result.custody.baseline.sha256).toBe(hash(baseline.bytes));
    expect(result.custody.rules?.sha256).toBe(hash(policy.bytes));
  });

  it('uses pledged and unavailable units only as evidence, keeping 64-digit values exact', async () => {
    const large = '1234567890'.repeat(6);
    const baseline = input('network.csv', ['Handle', 'SKU', 'Option1 Value', 'Location', 'On hand (current)', 'Committed', 'Unavailable'],
      [['part', '00050', 'Default Title', 'East', large, (BigInt(large) - 9n).toString(), '1'],
        ['part', '00050', 'Default Title', 'West', '0007', '6', '1']]);
    const result = await buildStockTransfer(baseline, rules([['00050', 'West', '10']]), { safetyReserve: '3' });
    expect(result.status).toBe('ready');
    expect(result.transfers).toMatchObject([{ quantity: 5n, donorBefore: 8n, donorAfter: 3n, recipientAfter: 5n }]);
    expect(result.inventory.map(({ availabilityBasis }) => availabilityBasis)).toEqual(['derived', 'derived']);
    expect(result.conservation).toMatchObject([{ before: BigInt(large) + 7n, after: BigInt(large) + 7n, drift: 0n }]);
    expect(read(result.rollbackCsv!).map(row => row.at(-1))).toEqual(['On hand (new)', large, '0007']);
  });

  it('sorts exact equal surpluses by code units and honors an explicit whole donor order', async () => {
    const baseline = input('network.csv', ['Handle', 'SKU', 'Option1 Value', 'Location', 'Available', 'On hand (current)'],
      [['part', '00050', 'Default Title', 'é', '10', '10'], ['part', '00050', 'Default Title', 'z', '10', '10'],
        ['part', '00050', 'Default Title', 'South', '0', '0']]);
    const policy = rules([['00050', 'South', '5']]);
    const scopes = { donorLocations: ['é', 'z'], recipientLocations: ['South'] };
    const bySurplus = await buildStockTransfer(baseline, policy, scopes);
    expect(bySurplus.transfers.map(({ fromLocation }) => fromLocation)).toEqual(['z']);
    const byPriority = await buildStockTransfer(baseline, policy, { ...scopes, donorPriority: ['é', 'z'] });
    expect(byPriority.transfers.map(({ fromLocation }) => fromLocation)).toEqual(['é']);
    expect((await buildStockTransfer(baseline, policy, { ...scopes, donorPriority: ['é'] })).issues)
      .toMatchObject([{ code: 'invalid-donor-priority' }]);
  });

  it('keeps a useful no-change report on infeasible packed deficits and withholds both native files', async () => {
    const result = await buildStockTransfer(sample(), undefined, { targetStock: '24', casePack: '60' });
    expect(result.status).toBe('no-changes');
    expect(result.unmetDeficits).toContainEqual({ sku: '00123', location: 'South', targetStock: 24n, available: 3n, quantity: 21n, line: 4 });
    expect(read(result.pickListCsv!)).toHaveLength(1);
    expect(result.slipHtml).toContain('No transfer lines for this plan.');
    expect(result.slipHtml).toContain('Unmet deficits for 3 SKUs.');
    expect(result.updateCsv).toBeNull();
    expect(result.rollbackCsv).toBeNull();
    expect(result.custody.outputs.map(({ filename }) => filename)).toEqual([stockTransferFilenames.pickList, stockTransferFilenames.html]);
  });

  it.each([
    ['On hand (current)', '7', 'missing-availability-evidence', 1],
    ['Available,On hand (current)', '-1,7', 'invalid-inventory-state', 2],
    ['Available,On hand (current)', '1,7.4', 'invalid-on-hand', 2],
    ['Available,Committed,Unavailable,On hand (current)', '4,2,2,7', 'contradictory-inventory-states', 2],
    ['Available,Committed,On hand (current)', '6,2,7', 'contradictory-inventory-states', 2],
    ['Available,Available (not editable),On hand (current)', '3,3,7', 'ambiguous-inventory-state', 1],
  ])('holds invalid availability evidence in %s', async (headers, values, code, line) => {
    const baseline = { filename: 'source.csv', bytes: utf8.encode('Handle,SKU,Option1 Value,Location,' + headers +
      '\npart,0020,Default Title,North,' + values) };
    expect(inspectStockTransferBaseline(baseline).issues).toMatchObject([{ code, line }]);
    const result = await buildStockTransfer(baseline);
    expect(result.status).toBe('blocked');
    expect([result.pickListCsv, result.updateCsv, result.rollbackCsv, result.slipHtml]).toEqual([null, null, null, null]);
    expect(result.custody.outputs).toEqual([]);
    expect(JSON.parse(result.auditJson).custody.baseline.sha256).toBe(hash(baseline.bytes));
  });

  it('holds exact duplicate and malformed source records on their physical lines', async () => {
    const duplicate = await buildStockTransfer(fixture('duplicate-location.csv'));
    expect(duplicate.issues[0]).toMatchObject({ code: 'duplicate-baseline-sku-location', line: 2, lines: [2, 5], sku: '00123', location: 'North' });
    const baseline = { filename: 'source.csv', bytes: utf8.encode(
      'Handle,SKU,Option1 Value,Location,Available,On hand (current)\npart,019,Default Title,North,3,7\n' +
      'part,020,Default Title,North,2,7') };
    expect((await buildStockTransfer(baseline)).issues).toMatchObject([{ code: 'duplicate-native-identity', lines: [2, 3] }]);
    const malformed = { ...baseline, bytes: utf8.encode(
      'Handle,SKU,Option1 Value,Location,Available,On hand (current)\npart,019,"First\nSecond",North,3,7\n' +
      'part,019,Default Title,So"uth,2,7') };
    expect((await buildStockTransfer(malformed)).issues).toMatchObject([{ code: 'invalid-csv', line: 4 }]);
    expect((await buildStockTransfer(sample(), fixture('invalid-pack.csv'))).issues).toMatchObject([
      { code: 'invalid-case-pack', source: 'rules', line: 3, sku: '00123', location: 'South', value: '0' },
    ]);
    expect((await buildStockTransfer(sample(), rules([['00123', 'south', '5']]))).issues)
      .toMatchObject([{ code: 'unknown-rules-sku-location', line: 2, location: 'south' }]);
    expect((await buildStockTransfer(sample(), undefined, { donorLocations: ['South'], recipientLocations: ['south'] })).issues)
      .toMatchObject([{ code: 'unknown-location', location: 'south' }]);
    expect((await buildStockTransfer(sample(), undefined, { minTransferQty: '0' })).issues)
      .toMatchObject([{ code: 'invalid-min-transfer-qty', source: 'run' }]);
  });

  it('holds cross-location native variants with conflicting SKU identities before moving units', async () => {
    const columns = ['Handle', 'Title', 'SKU', 'Option1 Value', 'Location', 'Available', 'On hand (current)'];
    const north = ['part', 'Part\nNorth', '00047', 'Standard', 'North', '15', '15'];
    const south = ['part', 'Part South', '00047', 'Standard', 'South', '0', '0'];
    const policy = rules([['00047', 'South', '8']]);
    const wrongHandle = await buildStockTransfer(input('stock.csv', columns, [north, ['other-part', ...south.slice(1)]]), policy);
    const wrongOption = await buildStockTransfer(input('stock.csv', columns, [north, south.map((value, index) => index === 3 ? 'Large' : value)]), policy);
    for (const result of [wrongHandle, wrongOption]) {
      expect(result.status).toBe('blocked');
      expect(result.issues).toMatchObject([{ code: 'sku-variant-conflict', sku: '00047', lines: [2, 4] }]);
      expect(result.updateCsv).toBeNull();
      expect(result.rollbackCsv).toBeNull();
    }
    const wrongSku = await buildStockTransfer(input('stock.csv', columns, [north, south.map((value, index) => index === 2 ? '0047' : value)]));
    expect(wrongSku.status).toBe('blocked');
    expect(wrongSku.issues).toMatchObject([{ code: 'variant-sku-conflict', lines: [2, 4] }]);
    const titles = await buildStockTransfer(input('stock.csv', columns, [north, south]), policy);
    expect(titles.status).toBe('ready');
    expect(read(titles.updateCsv!).slice(1).map(row => row[1])).toEqual(['Part\nNorth', 'Part South']);
  });

  it('accepts a sole visible XLSX rules tab and carries physical worksheet evidence', async () => {
    const relationType = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
    const workbook = {
      filename: 'rules.xlsx',
      bytes: zipSync({
        '[Content_Types].xml': strToU8('<Types/>'),
        '_rels/.rels': strToU8('<Relationships><Relationship Id="rId1" Type="' + relationType +
          'officeDocument" Target="xl/workbook.xml"/></Relationships>'),
        'xl/workbook.xml': strToU8('<workbook xmlns:r="' + relationType + '"><sheets><sheet name="Move list" r:id="rId1"/>' +
          '<sheet name="Hidden" r:id="rId2" state="hidden"/></sheets></workbook>'),
        'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Type="' + relationType +
          'worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + relationType +
          'worksheet" Target="worksheets/sheet2.xml"/></Relationships>'),
        'xl/worksheets/sheet1.xml': strToU8('<worksheet><sheetData><row r="3">' +
          '<c r="A3" t="inlineStr"><is><t>SKU</t></is></c><c r="B3" t="inlineStr"><is><t>Location</t></is></c>' +
          '<c r="C3" t="inlineStr"><is><t>Target Stock</t></is></c></row><row r="9">' +
          '<c r="A9" t="inlineStr"><is><t>00123</t></is></c><c r="B9" t="inlineStr"><is><t>South</t></is></c>' +
          '<c r="C9"><v>12</v></c></row></sheetData></worksheet>'),
        'xl/worksheets/sheet2.xml': strToU8('<worksheet><sheetData/></worksheet>'),
      }),
    };
    expect(inspectStockTransferRules(workbook)).toEqual({ issues: [], sheetNames: ['Move list'], selectedWorksheet: 'Move list' });
    const result = await buildStockTransfer(sample(), workbook);
    expect(result.status).toBe('ready');
    expect(result.inventory.find(({ sku, location }) => sku === '00123' && location === 'South'))
      .toMatchObject({ ruleLine: 9, rules: { targetStock: 12n } });
    expect(result.custody.rules).toMatchObject({ sha256: hash(workbook.bytes), sheetName: 'Move list' });
    expect((await buildStockTransfer(sample(), { ...workbook, sheetName: 'Hidden' })).issues)
      .toMatchObject([{ code: 'rules-worksheet-invalid' }]);
  });

  it('renders branded offline pick checkboxes and inert URL-shaped lane names', async () => {
    const donor = 'North <script> https://example.invalid';
    const recipient = 'South //storage.invalid';
    const baseline = input('network.csv', ['Handle', 'SKU', 'Option1 Value', 'Location', 'Available', 'On hand (current)'],
      [['part', '00570', 'Default Title', donor, '10', '10'], ['part', '00570', 'Default Title', recipient, '0', '0']]);
    const result = await buildStockTransfer(baseline, rules([['00570', recipient, '5']]), {
      branding: { agencyName: 'Harbor <Partners>', preparedFor: '', contactNote: 'https://brand.invalid //label', accentKey: 'navy' },
    });
    expect(result.status).toBe('ready');
    const html = result.slipHtml!;
    expect(html).toContain('Harbor &lt;Partners&gt;');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('thead{display:table-header-group}');
    expect(html).toContain('break-before:page');
    expect(html).toContain("script-src 'none'; connect-src 'none'");
    expect(html).not.toMatch(/<script|https?:|\/\/|\b(?:src|href)=/i);
    expect(read(result.pickListCsv!)[1].slice(1, 5)).toEqual(['00570', donor, recipient, '5']);
  });
});
