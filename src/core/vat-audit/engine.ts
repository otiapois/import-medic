import { sha256 } from '../audit/custody';
import { renderVatSignoff, vatCsvs, vatFilenames } from './output';
import { rateKey, readRateSchedule } from './schedule';
import { inspectSequence } from './sequence';
import { readLedger } from './source';
import type { VatBucket, VatCheckedRow, VatCustody, VatInput, VatIssue, VatLedgerRow, VatOptions, VatResult, VatSource, VatSummary } from './types';

export { vatFilenames } from './output';
export { vatPresets } from './schedule';
export { vatPresetIds } from './types';
export type { VatInput, VatIssue, VatPresetId, VatResult } from './types';

function scheduledTax(net: bigint, rateBps: number): bigint {
  const magnitude = (net < 0n ? -net : net) * BigInt(rateBps);
  const cents = magnitude / 10_000n;
  const remainder = magnitude % 10_000n;
  const rounded = remainder > 5_000n || (remainder === 5_000n && cents % 2n === 1n) ? cents + 1n : cents;
  return net < 0n ? -rounded : rounded;
}

function checkRow(row: VatLedgerRow, rate: number | undefined, options: VatOptions, issues: VatIssue[]) {
  const { invoiceNumber, line, documentType, jurisdiction, taxCode, net, tax, gross } = row;
  const context = { line, invoiceNumber };
  let valid = true;
  const wrongSign = documentType === 'invoice' ? (cents: bigint) => cents < 0n : (cents: bigint) => cents > 0n;
  for (const [column, amount] of [['Net', net], ['Tax', tax], ['Gross', gross]] as const) if (wrongSign(amount)) {
    valid = false;
    issues.push({ ...context, code: 'document-sign', severity: 'hold', column, actualCents: amount.toString(),
      message: documentType === 'invoice' ? 'Invoice amounts must be nonnegative.' : 'Credit-note amounts must be nonpositive.' });
  }
  const expectedGross = net + tax;
  if (expectedGross !== gross) {
    valid = false;
    issues.push({ ...context, code: 'unbalanced-amounts', severity: 'hold', column: 'Gross',
      expectedCents: expectedGross.toString(), actualCents: gross.toString(), deltaCents: (gross - expectedGross).toString(),
      message: 'Net plus tax must equal declared gross exactly.' });
  }
  if (rate === undefined) {
    issues.push({ ...context, code: 'unknown-tax-code', severity: 'hold', column: 'Tax Code', value: taxCode,
      message: `No exact rate is scheduled for ${jurisdiction} / ${taxCode}.` });
    return { valid: false, rate: null, expectedTax: null, taxDelta: null } as const;
  }
  const expectedTax = scheduledTax(net, rate);
  const taxDelta = tax - expectedTax;
  if (taxDelta !== 0n) {
    const accepted = valid && options.toleranceCents === 1 && (taxDelta === 1n || taxDelta === -1n);
    issues.push({ ...context, code: accepted ? 'rate-tolerance-applied' : 'rate-mismatch', severity: accepted ? 'accepted' : 'hold',
      column: 'Tax', rateBps: rate, expectedCents: expectedTax.toString(), actualCents: tax.toString(), deltaCents: taxDelta.toString(),
      message: accepted ? 'The explicit one-cent rounding option admits this tax difference.'
        : 'Declared tax is outside the permitted difference from half-even tax.' });
    valid &&= accepted;
  }
  return { valid, rate, expectedTax, taxDelta };
}

function sumBuckets(rows: VatCheckedRow[]): VatBucket[] {
  const buckets = new Map<string, Pick<VatBucket, 'currency' | 'jurisdiction' | 'taxCode' | 'rateBps' | 'docCount'> &
    { net: bigint; tax: bigint; gross: bigint }>();
  for (const { currency, jurisdiction, taxCode, rateBps, net, tax, gross } of rows) {
    const key = JSON.stringify([currency, jurisdiction, taxCode]);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { currency, jurisdiction, taxCode, rateBps, docCount: 0, net: 0n, tax: 0n, gross: 0n };
      buckets.set(key, bucket);
    }
    bucket.docCount++;
    bucket.net += net;
    bucket.tax += tax;
    bucket.gross += gross;
  }
  return [...buckets].sort(([a], [b]) => a < b ? -1 : Number(a > b)).map(([, { net, tax, gross, ...bucket }]) =>
    ({ ...bucket, netCents: net.toString(), taxCents: tax.toString(), grossCents: gross.toString() }));
}

async function fingerprint({ filename, bytes }: VatSource) {
  return { filename, byteLength: bytes.byteLength, sha256: await sha256(bytes) };
}

export async function auditVat(input: VatInput): Promise<VatResult> {
  const options: VatOptions = { allowSequenceGaps: input.allowSequenceGaps === true, toleranceCents: input.allowOneCentTolerance === true ? 1 : 0 };
  const issues: VatIssue[] = [];
  const { rows, identities, evidence } = readLedger(input.ledger, issues);
  const { file, preset, label, rates, byKey } = readRateSchedule(input.schedule, issues);
  const [ledger, rateSchedule] = await Promise.all([fingerprint(input.ledger), fingerprint(file)]);
  const custody: VatCustody = { inputs: { ledger, rateSchedule }, outputs: {} };
  const checkedRows: VatCheckedRow[] = [];
  const evidenceRows = rows.map(({ net, tax, gross, ...row }) => {
    const { valid, rate, expectedTax, taxDelta } = checkRow({ ...row, net, tax, gross }, byKey.get(rateKey(row)), options, issues);
    if (valid && rate !== null && expectedTax !== null && taxDelta !== null) {
      checkedRows.push({ ...row, net, tax, gross, rateBps: rate, expectedTax, taxDelta });
    }
    return { ...row, netCents: net.toString(), taxCents: tax.toString(), grossCents: gross.toString(), rateBps: rate,
      expectedTaxCents: expectedTax?.toString() ?? null, taxDeltaCents: taxDelta?.toString() ?? null, centRateVerified: valid };
  });
  const { series, summary: sequence } = inspectSequence(identities, options.allowSequenceGaps, issues);
  const summary: VatSummary = {
    rowCount: evidence.rowCount, verifiedRowCount: checkedRows.length, scheduleLabel: label, buckets: [], sequence, options,
  };
  const audit = (status: VatResult['status'], neutralized: ReturnType<typeof vatCsvs>['register']['changes']) =>
    JSON.stringify({ version: 1, status, summary, issues, source: evidence, schedule: { preset, label, rates },
      series, rows: evidenceRows, formulaGuard: { enabled: true, neutralized }, custody }, null, 2) + '\n';
  const hold = (): VatResult => ({ status: 'blocked', issues, summary, custody,
    files: { filingSummary: null, register: null, html: null, audit: audit('blocked', []) } });
  if (issues.some(issue => issue.severity === 'hold')) return hold();

  summary.buckets = sumBuckets(checkedRows);
  const { filingSummary, register } = vatCsvs(summary, checkedRows);
  if (!filingSummary.checked || !register.checked) {
    issues.push({ code: 'artifact-roundtrip-failed', severity: 'hold', message: 'The generated CSVs failed exact local readback.' });
    summary.buckets = [];
    return hold();
  }
  const [summaryDigest, registerDigest] = await Promise.all([
    fingerprint({ filename: vatFilenames.filingSummary, bytes: filingSummary.bytes }),
    fingerprint({ filename: vatFilenames.register, bytes: register.bytes }),
  ]);
  const html = renderVatSignoff(summary, issues, [ledger, rateSchedule, summaryDigest, registerDigest], input.branding);
  custody.outputs = { filingSummary: summaryDigest, register: registerDigest,
    html: await fingerprint({ filename: vatFilenames.html, bytes: new TextEncoder().encode(html) }) };
  return { status: 'ready', issues, summary, custody, files: { filingSummary: filingSummary.bytes, register: register.bytes,
    html, audit: audit('ready', [...filingSummary.changes, ...register.changes]) } };
}
