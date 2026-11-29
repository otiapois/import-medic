import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeCsv, parseCsv, serializeCsv } from '../../../src/core/csv';
import { buildOrderPicklist, orderPicklistFilenames, type OrderPicklistChannel } from '../../../src/core/order-picklist/engine';
import { offlineReportCsp } from '../../../src/core/report-html';

const fixture = (filename: string) => ({ filename, bytes: readFileSync(new URL(`../../../fixtures/m34/${filename}`, import.meta.url)) });
const orders = (channel: OrderPicklistChannel, filename = channel + '.csv') => ({ ...fixture(filename), channel });
const threeChannels = () => [orders('shopify-orders'), orders('woocommerce-orders'), orders('salla-orders')];
const csv = (filename: string, headers: string[], rows: string[][]) => ({
  filename, bytes: new TextEncoder().encode(serializeCsv(headers, rows, 'order-picklist')),
});
const orderCsv = (rows: string[][], headers = ['Order ID', 'SKU', 'Qty', 'Bin', 'Line ID']) =>
  ({ ...csv('order-lines.csv', headers, rows), channel: 'shopify-orders' as const });
const read = (bytes: Uint8Array) => parseCsv(decodeCsv(bytes).text).records.map(({ cells }) => cells);
const fingerprint = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');

describe('M34 exact order pick list', () => {
  it('replays three native/canonical channels and proves output and source custody', async () => {
    const files = threeChannels();
    const stock = fixture('warehouse-stock.csv');
    const result = await buildOrderPicklist({ orders: files, stock });
    expect(result).toMatchObject({ status: 'ready', summary: { totalOrders: 6, totalUnitsToPick: '19', distinctSkus: 5,
      totalValidUnits: '19', withheldDemandUnits: '0', shortageCount: 0, shortfallUnits: '0', duplicateCount: 0 } });
    const rows = read(result.files.picklist!);
    expect(rows).toEqual([
      ['Bin', 'SKU', 'Total Units to Pick', 'Channel Breakdown', 'Available Stock', 'Remaining After Pick', 'Order Count'],
      ['A-01', '00007', '8', 'shopify-orders: 3 | woocommerce-orders: 5', '10', '2', '3'],
      ['A-02', '00042', '3', 'shopify-orders: 2 | salla-orders: 1', '10', '7', '2'],
      ['B-03', 'W-01', '5', 'woocommerce-orders: 5', '5', '0', '1'],
      ['D-04', 'SA-01', '2', 'salla-orders: 2', '2', '0', '1'],
      ['Z-02', "'=1+1", '1', 'shopify-orders: 1', '1', '0', '1'],
    ]);
    expect(result.rows[4].sources).toEqual([{ channel: 'shopify-orders', filename: 'shopify-orders.csv',
      sourceIndex: 1, line: 5, orderId: '#002', sku: '=1+1', lineId: '00021', quantity: '1' }]);
    const audit = JSON.parse(result.files.audit);
    expect(audit.custody.orders.map(({ sha256 }: { sha256: string }) => sha256)).toEqual(files.map(file => fingerprint(file.bytes)));
    expect(audit.custody.stock.sha256).toBe(fingerprint(stock.bytes));
    expect(audit.custody.outputs.map(({ filename, sha256 }: { filename: string; sha256: string }) => [filename, sha256])).toEqual([
      [orderPicklistFilenames.exceptions, fingerprint(result.files.exceptions)],
      [orderPicklistFilenames.picklist, fingerprint(result.files.picklist!)],
      [orderPicklistFilenames.html, fingerprint(result.files.html!)],
    ]);
    expect(audit.formulaNeutralized).toEqual([{ filename: orderPicklistFilenames.picklist, row: 6, column: 'SKU', before: '=1+1', after: "'=1+1" }]);
    expect(result.files.shortages).toBeNull();
    expect(result.files.html).toContain(offlineReportCsp);
  });

  it('holds the unapproved batch and excludes the entire short SKU from partial picks', async () => {
    const input = { orders: threeChannels(), stock: fixture('warehouse-short-stock.csv') };
    const held = await buildOrderPicklist(input);
    expect(held).toMatchObject({ status: 'blocked', rows: [], files: { picklist: null, html: null }, summary: {
      totalUnitsToPick: '0', withheldDemandUnits: '19', totalValidUnits: '19', shortfallUnits: '1', shortageCount: 1,
    } });
    expect(held.shortages[0]).toMatchObject({ sku: '00007', demand: '8', availableStock: '7', shortfall: '1', stockBasis: 'listed' });
    const scoped = await buildOrderPicklist({ ...input, allowPartialPick: true });
    expect(scoped).toMatchObject({ status: 'partial', summary: {
      totalUnitsToPick: '11', withheldDemandUnits: '8', totalValidUnits: '19', shortfallUnits: '1', shortageCount: 1,
    } });
    expect(read(scoped.files.picklist!).slice(1).map(row => row[1])).toEqual(['00042', 'W-01', 'SA-01', "'=1+1"]);
    expect(read(scoped.files.shortages!)[1].slice(0, 6)).toEqual(['A-01', '00007', '8', '7', '1', 'Listed in snapshot']);
    expect(scoped.files.html).toContain('Partial pick');
    expect(scoped.files.html).not.toContain('Mark 00007 picked');
    expect(scoped.files.html).toContain('picklist-shortages.csv');
    const noneReady = await buildOrderPicklist({ ...input, allowPartialPick: true,
      stock: csv('stock.csv', ['SKU', 'Available Qty'], []) });
    expect(noneReady).toMatchObject({ status: 'blocked', summary: { totalUnitsToPick: '0', shortfallUnits: '19', shortageCount: 5 } });
    expect(noneReady.shortages.every(row => row.stockBasis === 'missing' && row.availableStock === '0')).toBe(true);
  });

  it('holds duplicate order-SKU pairs across files even when line IDs differ, and repeated line IDs across SKUs', async () => {
    const input = [orders('shopify-orders'), orders('shopify-orders', 'duplicate-orders.csv')];
    const duplicated = await buildOrderPicklist({ orders: input, allowPartialPick: true });
    expect(duplicated).toMatchObject({ status: 'blocked', summary: { duplicateCount: 1, totalValidUnits: '6' },
      files: { picklist: null, html: null, shortages: null } });
    expect(duplicated.issues.find(issue => issue.code === 'duplicate-order-sku')?.related).toMatchObject([
      { filename: 'shopify-orders.csv', sourceIndex: 1, line: 2, lineId: '00010' },
      { filename: 'duplicate-orders.csv', sourceIndex: 2, line: 2, lineId: '00099' },
    ]);
    const reusedId = await buildOrderPicklist({ orders: [orderCsv([['007', '001', '7', '', '0005'], ['007', '002', '4', '', '0005']])] });
    expect(reusedId.issues.find(issue => issue.code === 'duplicate-line-id')?.related?.map(line => line.sku)).toEqual(['001', '002']);
    expect(reusedId.files.picklist).toBeNull();
  });

  it('checks positive exact quantities, sparse Shopify IDs, and invalid quoting and columns', async () => {
    const input = orderCsv([['0007', 'A', '0', '', ''], ['0008', 'B', '-1', '', ''], ['0009', 'C', '1.1', '', ''],
      ['', '00007', '2', '', ''], ['0010', '1.2E+04', '1', '', ''], ['0011', ' ', '1', '', '']]);
    const bad = await buildOrderPicklist({ orders: [input], allowPartialPick: true });
    expect(bad.issues.filter(issue => issue.severity === 'hold').map(issue => [issue.code, issue.line])).toEqual([
      ['invalid-quantity', 2], ['invalid-quantity', 3], ['invalid-quantity', 4], ['blank-identifier', 5],
      ['scientific-notation-sku', 6], ['blank-identifier', 7],
    ]);
    const sparse = await buildOrderPicklist({ orders: [orderCsv([['#01', 'A', '1'], ['', 'B', '1']],
      ['Name', 'Lineitem SKU', 'Lineitem quantity'])] });
    expect(sparse.issues).toContainEqual(expect.objectContaining({ code: 'blank-identifier', line: 3, column: 'Name' }));
    const ambiguous = await buildOrderPicklist({ orders: [orderCsv([['a', '0001', '0001', '1']],
      ['Name', 'Lineitem SKU', 'sku', 'Lineitem quantity'])] });
    expect(ambiguous.issues).toContainEqual(expect.objectContaining({ code: 'duplicate-column', line: 1 }));
    const malformed = await buildOrderPicklist({ orders: [{ ...input,
      bytes: new TextEncoder().encode('Order ID,SKU,Qty\r\n1,A,1\r\n2,"B" ,1\r\n3,C,1,EXTRA') }] });
    expect(malformed.issues.filter(issue => issue.severity === 'hold').map(issue => [issue.code, issue.line])).toEqual([
      ['invalid-csv', 3], ['invalid-row-width', 4],
    ]);
  });

  it('preserves exact lexemes and distinguishes missing stock rather than normalizing identifiers', async () => {
    const input = orderCsv([['007', '0001', '2', 'ط-١', '01'], [' 007', '0001 ', '1', 'ط-١', '01']]);
    const result = await buildOrderPicklist({ orders: [input], allowPartialPick: true,
      stock: csv('stock.csv', ['SKU', 'Available Qty'], [['0001', '2']]) });
    expect(result.rows[0].sources[0]).toMatchObject({ orderId: '007', sku: '0001', lineId: '01' });
    expect(result.shortages[0]).toMatchObject({ sku: '0001 ', stockBasis: 'missing', demand: '1', shortfall: '1',
      sources: [{ orderId: ' 007', sku: '0001 ', lineId: '01' }] });
    const unchecked = await buildOrderPicklist({ orders: [input] });
    expect(read(unchecked.files.picklist!)[1].slice(4, 6)).toEqual(['', '']);
    expect(unchecked.files.html).toContain('Stock was not checked');
  });

  it('uses Amazon quantity to ship and holds contradictory or already closed demand', async () => {
    const amazon = await buildOrderPicklist({ orders: [orders('amazon-orders')] });
    expect(amazon).toMatchObject({ status: 'ready', summary: { totalUnitsToPick: '3' } });
    expect(amazon.rows[0].sources[0]).toMatchObject({ orderId: '123-0010001-0000001', lineId: '000520', quantity: '1' });
    const mismatchedSource = csv('amazon-orders.csv', ['order-id', 'sku', 'quantity-to-ship', 'quantity-purchased', 'quantity-shipped'],
      [['500', '001', '2', '5', '1']]);
    const mismatch = await buildOrderPicklist({ orders: [{ ...mismatchedSource, channel: 'amazon-orders' }] });
    expect(mismatch.issues).toContainEqual(expect.objectContaining({ code: 'unverified-remaining-quantity', line: 2 }));
    const closed = await buildOrderPicklist({ orders: [orderCsv([['#01', 'A', '1', 'fulfilled', ''], ['#02', 'B', '1', 'partial', ''],
      ['#03', 'C', '1', 'unfulfilled', '2026-11-26']],
    ['Name', 'Lineitem SKU', 'Lineitem quantity', 'Fulfillment Status', 'Canceled at'])] });
    expect(closed.issues.filter(issue => issue.code === 'unverified-order-status').map(issue => issue.line)).toEqual([2, 3, 4]);
    expect(closed.files.html).toBeNull();
  });

  it('holds ambiguous exact bins, duplicate stock, and colliding spreadsheet-protected SKUs', async () => {
    const input = orderCsv([['007', '0001', '2', 'A-01', ''], ['008', '0001', '2', 'A-02', ''],
      ['009', '=1+1', '2', 'C-01', ''], ['010', "'=1+1", '3', 'C-01', '']]);
    const invalid = await buildOrderPicklist({ orders: [input], allowPartialPick: true,
      stock: csv('stock.csv', ['SKU', 'Available Qty', 'Bin'], [['0001', '5', 'A-03'], ['0001', '9', 'A-03']]) });
    expect(invalid.issues.filter(issue => issue.severity === 'hold').map(issue => issue.code)).toEqual([
      'duplicate-stock-sku', 'conflicting-bin', 'formula-guard-sku-collision', 'conflicting-bin',
    ]);
    expect(invalid.files).toMatchObject({ picklist: null, html: null });
  });

  it('discloses every omitted print row and safely preserves display text and branded custody', async () => {
    const scoped = await buildOrderPicklist({ orders: [orderCsv([
      ...Array.from({ length: 13 }, (_, n) => [String(n), '貨'.repeat(29) + String(n).padStart(2, '0'), '1', '欄'.repeat(24), '']),
      ['www', '﷽'.repeat(15), '1', '', ''], ['url', 'https://x//a', '1', '', ''],
    ])], branding: { agencyName: 'Pick <b>', preparedFor: '', contactNote: 'https:///labels.example//a', accentKey: 'navy' } });
    const audit = JSON.parse(scoped.files.audit);
    const html = scoped.files.html!;
    expect(audit.print).toEqual({ printedRows: 12, omittedRows: 3 });
    expect(scoped.rows).toHaveLength(15);
    expect(html).toContain('3 ready SKU rows omitted');
    expect(html).toContain('unified-warehouse-picklist.csv');
    expect(html).toContain('Pick &lt;b&gt;');
    expect(html).toContain('https&#58;&#47;&#47;/labels.example&#47;/a');
    expect(html).not.toMatch(/(?:\/\/|<script|\b(?:href|src)=)/);
    expect(html.match(/type="checkbox"/g)).toHaveLength(12);
  });
});
