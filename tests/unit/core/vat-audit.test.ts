import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCsv, serializeCsv } from '../../../src/core/csv';
import { auditVat, vatFilenames, type VatInput } from '../../../src/core/vat-audit/engine';
import { vatLedgerHeaders } from '../../../src/core/vat-audit/source';

const utf8 = new TextEncoder();
const decoder = new TextDecoder();
const digest = (value: Uint8Array) => createHash('sha256').update(value).digest('hex');
const fixture = (name: string) => readFileSync(new URL(`../../../fixtures/m30/${name}`, import.meta.url));
const row = (id = 'INV-0001', date = '2026-10-01', ...amounts: string[]) =>
  [id, date, 'invoice', 'UAE', 'STANDARD', 'AED', ...(amounts.length ? amounts : ['100', '5', '105'])];
const credit = (id: string, date: string, net: string, tax: string, gross: string) =>
  [id, date, 'credit-note', 'UAE', 'STANDARD', 'AED', net, tax, gross];
const csv = (rows: string[][]) => serializeCsv(vatLedgerHeaders, rows, 'vat-audit');
const vat = (value: string | Uint8Array, options: Partial<VatInput> = {}) => auditVat({
  ledger: { filename: 'ledger.csv', bytes: typeof value === 'string' ? utf8.encode(value) : value },
  schedule: { preset: 'demo' }, ...options,
});

describe('VAT audit', () => {
  it('reparses ready bytes in original source order and hashes them independently', async () => {
    const bytes = fixture('invoice-ledger.csv');
    const result = await vat(bytes);
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') throw new Error(result.files.audit);
    const register = parseCsv(decoder.decode(result.files.register)).records;
    expect(register.slice(1).map(record => [record.cells[0], record.cells[9]])).toEqual([
      ['INV-UK-2026-0001', '2'], ['INV-UAE-2026-0001', '3'], ['INV-KSA-2026-0001', '4'],
      ['INV-UK-2026-0002', '5'], ['CN-UK-2026-0001', '6'],
    ]);
    expect(result.summary.sequence).toEqual({ seriesCount: 4, gapCount: 0, missingCount: '0', duplicateCount: 0, inversionCount: 0 });
    const actual = { filingSummary: result.files.filingSummary, register: result.files.register, html: utf8.encode(result.files.html) };
    for (const key of ['filingSummary', 'register', 'html'] as const) {
      expect(result.custody.outputs[key]).toEqual({ filename: vatFilenames[key], byteLength: actual[key].length, sha256: digest(actual[key]) });
    }
    expect(result.custody.inputs.ledger.sha256).toBe(digest(bytes));
    const parsed = JSON.parse(result.files.audit);
    expect(parsed.rows[4]).toMatchObject({ line: 6, documentType: 'credit-note', taxCents: '-1000', expectedTaxCents: '-1000', taxDeltaCents: '0' });
    expect(result.custody.inputs.rateSchedule.sha256).toBe(digest(utf8.encode(JSON.stringify({ version: 1, rates: parsed.schedule.rates }, null, 2) + '\n')));
  });

  it('detects exact record-start lines, including blank records, embedded CRLF and numeric aliases', async () => {
    const entries = csv([row(), row('@Note\r\nWith comma, and "quotes"-0001'), row(), row('INV-1'), row()]);
    const [header, first, ...rest] = entries.split('\r\n');
    const result = await vat([header, first, '', ...rest].join('\r\n'), { allowSequenceGaps: true, allowOneCentTolerance: true });
    expect(result.status).toBe('blocked');
    expect(result.issues).toEqual([
      expect.objectContaining({ code: 'duplicate-invoice-number', lines: [2, 6, 8], pairs: [[2, 6], [2, 8], [6, 8]], invoiceNumber: 'INV-0001' }),
      expect.objectContaining({ code: 'duplicate-sequence-slot', lines: [2, 6, 7, 8], pairs: [[2, 7], [6, 7], [7, 8]], slot: '1' }),
    ]);
    expect(result.summary.sequence.duplicateCount).toBe(3);
    expect(result.custody.outputs).toEqual({});
  });

  it('lists small gaps and exact huge bounds and keeps chronology blocking after gap approval', async () => {
    const source = csv([row('INV-99999999999999999999', '2026-09-30'), row('INV-0001', '2026-10-01'), row('CN-0030'),
      row('CN-0033', '2026-10-05')]);
    const result = await vat(source, { allowSequenceGaps: true });
    expect(result.status).toBe('blocked');
    expect(result.summary.sequence).toMatchObject({ gapCount: 2, missingCount: '99999999999999999999', inversionCount: 1 });
    expect(result.issues).toEqual([
      expect.objectContaining({ code: 'sequence-gap', severity: 'accepted', lines: [3, 2], range: expect.objectContaining({
        firstSlot: '2', lastSlot: '99999999999999999998', count: '99999999999999999997', displayWidth: null, missingNumbers: null,
      }) }),
      expect.objectContaining({ code: 'date-inversion', severity: 'hold', lines: [3, 2], issueDates: ['2026-10-01', '2026-09-30'] }),
      expect.objectContaining({ code: 'sequence-gap', severity: 'accepted', range: expect.objectContaining({ missingNumbers: ['CN-0031', 'CN-0032'] }) }),
    ]);
    expect(result.files).toMatchObject({ filingSummary: null, register: null, html: null });
  });

  it('validates exact Gregorian dates and RFC quoting at the input boundary', async () => {
    const result = await vat(csv([row('INV-0001', '1900-02-29'), row('INV-0002', '2000-02-29'), row('INV-0003', '0000-01-01'),
      row('INV-0004', '2026-11-31'), row('INV-0005', '02/03/2026'), row('INV-0006', '2026-10-01\n'), row('INV-0007')])
      .replace('INV-0007,', '"INV-0007" ,'));
    expect(result.issues.map(({ code, line }) => [code, line])).toEqual([
      ['invalid-issue-date', 2], ['invalid-issue-date', 4], ['invalid-issue-date', 5], ['invalid-issue-date', 6],
      ['invalid-issue-date', 7], ['invalid-csv', 9],
    ]);
  });

  it('uses signed half-even at basis points and preserves formula-safe and numeric-only identifiers', async () => {
    const result = await vat(csv([
      row('0001', '2026-10-01', '0.10', '0.00', '0.10'),
      row('0002', '2026-10-02', '0.30', '0.02', '0.32'),
      credit('@CN-0001', '2026-10-01', '-0.10', '-0.00', '-0.10'),
      credit('@CN-0002', '2026-10-02', '-0.30', '-0.02', '-0.32'),
      row('INV-1', '2026-10-01', '9007199254740999.95', '450359962737050.00', '9457559217478049.95'),
    ]), { branding: { agencyName: 'Tax <Office>', preparedFor: 'Finance & Ops', contactNote: 'https://example.invalid/a', accentKey: 'navy' } });
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') throw new Error(result.files.audit);
    const register = parseCsv(decoder.decode(result.files.register)).records.map(record => record.cells);
    expect(register.slice(1).map(cells => [cells[0], cells[7]])).toEqual([
      ['0001', '0.00'], ['0002', '0.02'], ["'@CN-0001", '0.00'], ["'@CN-0002", '-0.02'], ['INV-1', '450359962737050.00'],
    ]);
    expect(result.files.html).toContain('Tax &lt;Office&gt;');
    expect(result.files.html).toContain("default-src 'none'; script-src 'none'");
    expect(result.files.html).not.toMatch(/https?:\/\/|<script\b|\b(?:src|href)=/i);
    expect(JSON.parse(result.files.audit).formulaGuard.neutralized).toHaveLength(2);
  });

  it('permits only exact pair matches and applies the explicit tolerance without relaxing other invariants', async () => {
    const source = [
      row('INV-0001', '2026-10-01', '1.00', '0.06', '1.06'),
      credit('CN-0001', '2026-10-01', '-1.00', '-0.04', '-1.04'),
    ];
    const strict = await vat(csv(source));
    expect(strict.issues.map(({ code, deltaCents }) => [code, deltaCents])).toEqual([['rate-mismatch', '1'], ['rate-mismatch', '1']]);
    const allowed = await vat(csv(source), { allowOneCentTolerance: true });
    expect(allowed.status).toBe('ready');
    expect(allowed.issues.every(issue => issue.code === 'rate-tolerance-applied' && issue.severity === 'accepted')).toBe(true);
    const zeroRate = csv([['INV-0001', '2026-10-01', 'invoice', 'UAE', 'ZERO', 'AED', '1.00', '0.01', '1.01']]);
    expect((await vat(zeroRate)).status).toBe('blocked');
    expect(await vat(zeroRate, { allowOneCentTolerance: true })).toMatchObject({ status: 'ready',
      issues: [{ code: 'rate-tolerance-applied', rateBps: 0, expectedCents: '0', actualCents: '1' }] });

    const invalid = await vat(csv([
      row('INV-0001', '2026-10-01', '1.00', '0.06', '1.05'),
      ['CN-0001', '2026-10-01', 'credit-note', 'UAE', 'ZERO', 'AED', '-1.00', '0.01', '-0.99'],
      ['INV-0002', '2026-10-01', 'invoice', 'UAE', 'standard', 'AED', '1.00', '0.05', '1.05'],
    ]), { allowSequenceGaps: true, allowOneCentTolerance: true });
    expect(invalid.status).toBe('blocked');
    expect(invalid.issues.map(({ code }) => code)).toEqual([
      'unbalanced-amounts', 'rate-mismatch', 'document-sign', 'rate-mismatch', 'unknown-tax-code',
    ]);
    expect(invalid.summary.buckets).toEqual([]);
  });

  it('separates three grouping keys and rejects ambiguous editable JSON', async () => {
    const rates = [
      { jurisdiction: 'FR', taxCode: 'LOW', rateBps: 550 }, { jurisdiction: 'FR', taxCode: 'LOWER', rateBps: 550 },
      { jurisdiction: 'AU', taxCode: 'LOW', rateBps: 1000 },
    ];
    const rateFile = (value: string) => ({ file: { filename: 'editable.json', bytes: utf8.encode(value) } });
    const source = csv([
      ['A1', '2026-10-01', 'invoice', 'FR', 'LOW', 'EUR', '1.00', '0.06', '1.06'],
      ['A2', '2026-10-01', 'invoice', 'FR', 'LOW', 'GBP', '1.00', '0.06', '1.06'],
      ['A3', '2026-10-01', 'invoice', 'FR', 'LOWER', 'EUR', '1.00', '0.06', '1.06'],
      ['A4', '2026-10-01', 'invoice', 'AU', 'LOW', 'EUR', '1.00', '0.10', '1.10'],
    ]);
    const valid = await vat(source, { schedule: rateFile(JSON.stringify({ version: 1, rates })) });
    expect(valid.status).toBe('ready');
    expect(valid.summary.buckets.map(({ currency, jurisdiction, taxCode }) => [currency, jurisdiction, taxCode])).toEqual([
      ['EUR', 'AU', 'LOW'], ['EUR', 'FR', 'LOW'], ['EUR', 'FR', 'LOWER'], ['GBP', 'FR', 'LOW'],
    ]);
    const malformed = await vat(source, { schedule: rateFile('{"version":1,"rates":[],"rates":' + JSON.stringify(rates) + '}') });
    expect(malformed.issues[0]?.code).toBe('invalid-rate-schedule');
    const duplicate = await vat(source, { schedule: rateFile(JSON.stringify({ version: 1, rates: [rates[0], ...rates] })) });
    expect(duplicate.issues[0]?.code).toBe('duplicate-scheduled-rate');
    expect(duplicate.status).toBe('blocked');
  });
});
