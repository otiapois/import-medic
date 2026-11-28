import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCsv, serializeCsv } from '../../../src/core/csv';
import { rmaDemo } from '../../../src/core/rma-reconcile/demo';
import { reconcileRma, rmaFilenames, type RmaInput, type RmaResult } from '../../../src/core/rma-reconcile/engine';

const utf8 = new TextEncoder();
const decode = new TextDecoder();
const orderHeader = 'Order ID,SKU,Qty Sold,Paid Gross,Currency';
const inspectionHeader = 'RMA ID,Order ID,SKU,Returned Qty,Grade';
const refundHeader = 'Refund ID,RMA ID,Order ID,Refund Amount,Restocking Fee,Currency';
const source = (filename: string, text: string) => ({ filename, bytes: utf8.encode(text) });
const fixture = (filename: string) => ({ filename, bytes: readFileSync(new URL(`../../../fixtures/m29/${filename}`, import.meta.url)) });
const demo = () => ({ orders: fixture('orders.csv'), inspection: fixture('inspection.csv'), refunds: fixture('refunds.csv') });
const records = (bytes: Uint8Array) => parseCsv(decode.decode(bytes)).records.map(record => record.cells);
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const fingerprint = (filename: string, bytes: Uint8Array) => ({ filename, byteLength: bytes.length, sha256: hash(bytes) });

function expectHeld(result: RmaResult) {
  expect(result.status).toBe('blocked');
  expect([result.files.refundLedger, result.files.restockDelta, result.files.writeoffLedger, result.files.html]).toEqual([null, null, null, null]);
  expect(JSON.parse(result.files.audit)).toMatchObject({ status: 'blocked', custody: { outputs: {} } });
}

describe('M29 RMA reconciliation', () => {
  it('replays the synthetic multi-currency sources and reads every artifact back', async () => {
    const input = demo();
    for (const key of ['orders', 'inspection', 'refunds'] as const) expect(decode.decode(input[key].bytes)).toBe(rmaDemo[key]);
    const result = await reconcileRma(input);
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') throw new Error(result.files.audit);
    expect(result.summary).toEqual({
      refundSource: 'provided', receivedUnits: '7', resellableUnits: '3', damagedUnits: '3', quarantinedUnits: '1',
      byCurrency: [
        { currency: 'AED', paidGrossCents: '6000', refundGrossCents: '1500', restockingFeeCents: '0', netRefundCents: '1500' },
        { currency: 'EUR', paidGrossCents: '7500', refundGrossCents: '2500', restockingFeeCents: '250', netRefundCents: '2250' },
        { currency: 'USD', paidGrossCents: '10000', refundGrossCents: '6000', restockingFeeCents: '175', netRefundCents: '5825' },
      ],
    });
    expect(records(result.files.refundLedger)).toEqual([
      ['RMA ID', 'Order ID', 'SKU', 'Disposition', 'Currency', 'Refund Gross', 'Restocking Fee', 'Net Refund',
        'Refund IDs', 'Orders Lines', 'Inspection Line', 'Refund Lines'],
      ['RMA-100A', 'O-100', '00123', 'resellable', 'USD', '40.00', '1.75', '38.25', '["F-101","F-103"]', '[2]', '2', '[2,4]'],
      ['RMA-100B', 'O-100', '00123', 'damaged', 'USD', '20.00', '0.00', '20.00', '["F-102"]', '[2]', '3', '[3]'],
      ['RMA-200', 'O-200', '00456', 'resellable', 'EUR', '25.00', '2.50', '22.50', '["F-201"]', '[4]', '5', '[5]'],
      ['RMA-300', 'O-300', '00088', 'damaged', 'AED', '15.00', '0.00', '15.00', '["F-301"]', '[5]', '6', '[6]'],
    ]);
    expect(records(result.files.restockDelta)).toEqual([
      ['RMA ID', 'Order ID', 'SKU', 'Restock Qty', 'Orders Line', 'Inspection Line'],
      ['RMA-100A', 'O-100', '00123', '2', '2', '2'],
      ['RMA-200', 'O-200', '00456', '1', '4', '5'],
    ]);
    expect(records(result.files.writeoffLedger)).toEqual([
      ['RMA ID', 'Order ID', 'SKU', 'Returned Qty', 'Disposition', 'Orders Line', 'Inspection Line'],
      ['RMA-100B', 'O-100', '00123', '1', 'damaged', '2', '3'],
      ['RMA-100C', 'O-100', '00007', '1', 'quarantined', '3', '4'],
      ['RMA-300', 'O-300', '00088', '2', 'damaged', '5', '6'],
    ]);
    const outputs = Object.fromEntries((['refundLedger', 'restockDelta', 'writeoffLedger', 'html'] as const).map(key => {
      const file = result.files[key];
      return [key, fingerprint(rmaFilenames[key], typeof file === 'string' ? utf8.encode(file) : file)];
    }));
    const inputs = Object.fromEntries(Object.entries(input).map(([key, file]) => [key, fingerprint(file.filename, file.bytes)]));
    const audit = JSON.parse(result.files.audit);
    expect(audit.custody).toEqual({ inputs, outputs });
    expect(audit.summary).toEqual(result.summary);
    expect(audit.verification).toEqual({ csvReadback: { refundLedger: true, restockDelta: true, writeoffLedger: true }, neutralized: [] });
    expect(audit.orderChecks[0]).toMatchObject({ orderId: 'O-100', ordersLines: [2, 3], refundLines: [2, 3, 4], remainingGrossCents: '4000' });
    expect(audit.returnChecks[0]).toMatchObject({ orderId: 'O-100', sku: '00123', soldQty: '4', returnedQty: '3', inspectionLines: [2, 3] });
    for (const { filename, sha256 } of [...Object.values(inputs), outputs.refundLedger, outputs.restockDelta, outputs.writeoffLedger]) {
      expect(result.files.html).toContain(filename);
      expect(result.files.html).toContain(sha256);
    }
  });

  it('holds an extra gross cent even though the deducted fee keeps net below the whole-order cap', async () => {
    const refunds = fixture('over-refund.csv');
    const result = await reconcileRma({ ...demo(), refunds });
    expectHeld(result);
    expect(result.issues).toEqual([expect.objectContaining({ code: 'over-refund', source: 'refunds', line: 4, orderId: 'O-100',
      expectedCents: '10000', actualCents: '10001', deltaCents: '1', ordersLines: [2, 3], inspectionLines: [2, 3], refundLines: [2, 3, 4] })]);
    expect(JSON.parse(result.files.audit).custody.inputs.refunds).toEqual(fingerprint(refunds.filename, refunds.bytes));
    const atCap = source('at-cap.csv', decode.decode(refunds.bytes).replace('50.01', '50.00'));
    const ready = await reconcileRma({ ...demo(), refunds: atCap });
    expect(ready.status).toBe('ready');
    expect(ready.summary.byCurrency.find(row => row.currency === 'USD')).toMatchObject({
      paidGrossCents: '10000', refundGrossCents: '10000', restockingFeeCents: '175', netRefundCents: '9825',
    });
  });

  it('distinguishes omitted payout history from a provided refund file with no rows', async () => {
    const { orders, inspection } = demo();
    for (const refunds of [undefined, source('empty-ledger.csv', 'Refund ID,Order ID,Refund Amount,Restocking Fee,Currency\r\n')]) {
      const result = await reconcileRma({ orders, inspection, refunds });
      expect(result.status).toBe('ready');
      if (result.status !== 'ready') throw new Error(result.files.audit);
      const audit = JSON.parse(result.files.audit);
      expect(result.summary.refundSource).toBe(refunds ? 'provided' : 'omitted');
      expect(records(result.files.refundLedger)).toHaveLength(1);
      expect(result.summary.byCurrency.every(row => row.refundGrossCents === '0' && row.netRefundCents === '0')).toBe(true);
      expect(records(result.files.restockDelta)).toHaveLength(3);
      expect(result.files.html).toContain(refunds ? 'Refund payouts source supplied' : 'Payout history remains unverified');
      if (refunds) {
        expect(audit.sources.refunds.rowCount).toBe(0);
        expect(audit.custody.inputs.refunds).toEqual(fingerprint(refunds.filename, refunds.bytes));
      } else {
        expect(audit.sources).not.toHaveProperty('refunds');
        expect(audit.custody.inputs).not.toHaveProperty('refunds');
      }
    }
  });

  it.each([
    ['orders', orderHeader + '\nO-100,00123,4,100,USD\nO-100,00123,4,100,USD', 'duplicate-order-sku', 2],
    ['orders', orderHeader + '\nO-100,00123,4,100.00,USD\nO-100,00007,1,99.99,USD', 'conflicting-order-payment', 2],
    ['orders', orderHeader + '\nO-100,00123,4,100.00,USD\nO-100,00007,1,100,EUR', 'conflicting-order-payment', 2],
    ['inspection', inspectionHeader + '\nRMA-1,O-100,00123,1,damaged\nRMA-1,O-200,00456,1,resellable', 'duplicate-rma-id', 2],
    ['inspection', inspectionHeader + '\nRMA-1,O-100,00123,3,resellable\nRMA-2,O-100,00123,2,quarantined', 'over-return', 3],
    ['inspection', inspectionHeader + '\nRMA-1,O-100,123,1,damaged', 'unknown-order-sku', 2],
    ['inspection', inspectionHeader + '\nRMA-1,O-100,00123,1,not resellable', 'invalid-grade', 2],
    ['inspection', inspectionHeader + '\nRMA-1,O-100,00123,0,damaged', 'invalid-quantity', 2],
    ['inspection', inspectionHeader + '\nRMA-1,O-100,00123,-1,damaged', 'invalid-quantity', 2],
    ['inspection', inspectionHeader + '\nRMA-1,O-100,00123,1.1,damaged', 'invalid-quantity', 2],
    ['refunds', refundHeader + '\nF,RMA-100A,,1.01,0,USD\nF,RMA-200,,2.02,0,EUR', 'duplicate-refund-id', 2],
    ['refunds', refundHeader + '\nF,RMA-100A,,1.01,0,EUR', 'currency-mismatch', 2],
    ['refunds', refundHeader + '\nF,RMA-100A,O-200,1.00,0,USD', 'refund-link-mismatch', 2],
    ['refunds', refundHeader + '\nF,rma-100A,O-100,1.00,0,USD', 'unknown-refund-link', 2],
    ['refunds', refundHeader + '\nF,,O-100,1.00,0,USD', 'ambiguous-refund-order', 2],
    ['refunds', refundHeader + '\nF,,,1.00,0,USD', 'missing-refund-link', 2],
    ['refunds', refundHeader + '\nF,RMA-100A,,1.00,1.01,USD', 'fee-exceeds-refund', 2],
    ['refunds', refundHeader + '\nF,RMA-100A,,1.00,,USD', 'invalid-money', 2],
    ['refunds', refundHeader + '\nF,RMA-100A,,-1.00,0,USD', 'invalid-money', 2],
    ['refunds', refundHeader + '\nF,RMA-100A,,1.001,0,USD', 'invalid-money', 2],
    ['refunds', refundHeader + '\nF,RMA-100A,,1.00,0,AAA', 'invalid-currency', 2],
    ['refunds', refundHeader + '\nF,RMA-100A,,1.00,0,ZZZ', 'invalid-currency', 2],
    ['refunds', refundHeader + '\nF,RMA-100A,,1.00,0,U\u017fD', 'invalid-currency', 2],
    ['refunds', refundHeader + '\nF,RMA-100A,,1.00,0,JPY', 'invalid-currency', 2],
    ['refunds', refundHeader + '\nF,RMA-100A,,1.00,0,KWD', 'invalid-currency', 2],
    ['refunds', refundHeader + '\nF,RMA-100A,,1.00,0,XDR', 'invalid-currency', 2],
    ['orders', orderHeader + ',Currency\nO-100,00123,4,100,USD,USD', 'duplicate-column', 1],
    ['orders', orderHeader.replace('Qty Sold', 'Quantity') + '\nO-100,00123,4,100,USD', 'missing-column', 1],
    ['orders', orderHeader + ',Memo\nO-100,00123,4,100,USD,extra', 'unknown-column', 1],
    ['inspection', inspectionHeader, 'missing-records', 1],
    ['refunds', 'Refund ID,Refund Amount,Restocking Fee,Currency', 'missing-refund-link', 1],
    ['refunds', refundHeader + '\nF,RMA-100A,,1.00,USD', 'invalid-row-width', 2],
  ])('holds %s with %s when exact source evidence fails', async (role, text, code, line) => {
    const result = await reconcileRma({ ...demo(), [role]: source(`${role}.csv`, text) });
    expectHeld(result);
    expect(result.issues).toContainEqual(expect.objectContaining({ code, source: role, line }));
  });

  it('counts physical lines through quoted multiline values and holds an unescaped quote Papa can parse', async () => {
    const orders = source('quoted-orders.csv', orderHeader + '\r\n"O-\r\n100",00123,4,100,USD\rO-200,Bare"Quote,3,75,EUR');
    const inspection = source('quoted-inspection.csv', inspectionHeader + '\nRMA-1,O-200,"Bare""Quote",1,resellable');
    const held = await reconcileRma({ orders, inspection });
    expectHeld(held);
    expect(held.issues).toEqual([expect.objectContaining({ code: 'invalid-csv', source: 'orders', line: 4, value: 'O-200,Bare"Quote,3,75,EUR' })]);
    const fixed = source(orders.filename, decode.decode(orders.bytes).replace('Bare"Quote', '"Bare""Quote"'));
    const ready = await reconcileRma({ orders: fixed, inspection });
    expect(ready.status).toBe('ready');
    if (ready.status !== 'ready') throw new Error(ready.files.audit);
    expect(records(ready.files.restockDelta)[1]).toEqual(['RMA-1', 'O-200', 'Bare"Quote', '1', '4', '2']);
  });

  it('guards dangerous identifier formulas while preserving originals and offline branding as text', async () => {
    const orderId = '=HYPERLINK("https://fake.invalid/x")';
    const rmaId = '@rma\r\nline';
    const sku = '00077';
    const make = (filename: string, header: string, rows: string[][]) => source(filename, serializeCsv(header.split(','), rows, 'rma-reconcile'));
    const input: RmaInput = {
      orders: make('<img src="https://fake.invalid/a">.csv', orderHeader, [[orderId, sku, '1', '8.00', 'USD']]),
      inspection: make('checks.csv', inspectionHeader, [[rmaId, orderId, sku, '1', ' Resellable ']]),
      refunds: make('payments.csv', refundHeader, [['+Refund("x")', rmaId, orderId, '3.5', '1.25', 'usd']]),
      branding: { agencyName: 'Agency <script>alert(1)</script>', preparedFor: 'Ops & Finance',
        contactNote: 'https://fake.invalid/ops //fake.invalid/brand', accentKey: 'navy' },
    };
    const result = await reconcileRma(input);
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') throw new Error(result.files.audit);
    expect(records(result.files.restockDelta)[1]).toEqual(["'" + rmaId, "'" + orderId, sku, '1', '2', '2']);
    const payout = records(result.files.refundLedger)[1];
    expect(payout.slice(0, 8)).toEqual(["'" + rmaId, "'" + orderId, sku, 'resellable', 'USD', '3.50', '1.25', '2.25']);
    expect(JSON.parse(payout[8])).toEqual(['+Refund("x")']);
    expect(JSON.parse(result.files.audit).verification.neutralized).toContainEqual(
      { filename: rmaFilenames.restockDelta, row: 2, column: 'RMA ID', before: rmaId, after: "'" + rmaId },
    );
    expect(result.files.html).toContain('Agency &lt;script&gt;alert(1)&lt;/script&gt;');
    expect(result.files.html).toContain('Ops &amp; Finance');
    expect(result.files.html).toContain("default-src 'none'; script-src 'none'; connect-src 'none'");
    expect(result.files.html).not.toMatch(/<(?:script|img)\b|<[^>]*\s(?:href|src)\s*=|https?:\/\/|\/\//i);
  });

  it('preserves quantities and whole-order cents outside JavaScript safe integers', async () => {
    const input = {
      orders: source('orders.csv', orderHeader + '\n000001,001,9007199254740993,9007199254740993.17,USD'),
      inspection: source('inspection.csv', inspectionHeader + '\n000R,000001,001,9007199254740993,resellable'),
      refunds: source('refunds.csv', 'Refund ID,RMA ID,Refund Amount,Restocking Fee,Currency\n000F,000R,9007199254740993.17,0.01,USD'),
    };
    const result = await reconcileRma(input);
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') throw new Error(result.files.audit);
    expect(result.summary.resellableUnits).toBe('9007199254740993');
    expect(result.summary.byCurrency[0]).toMatchObject({
      refundGrossCents: '900719925474099317', restockingFeeCents: '1', netRefundCents: '900719925474099316',
    });
    expect(records(result.files.restockDelta)[1]).toEqual(['000R', '000001', '001', '9007199254740993', '2', '2']);
  });
});
