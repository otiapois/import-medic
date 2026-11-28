import { brandSignoffHtml, type SignoffBrand } from '../branding/signoff-brand';
import { decodeCsv, hasMalformedCsvQuotes, parseCsv, serializeCsv } from '../csv';
import { guardSpreadsheetRow, type FormulaGuardCell } from '../formula-guard';
import { custodyFooter, offlineReportCsp } from '../report-html';
import { formatMinorUnits } from '../values';
import type { RmaFingerprint, RmaSummary } from './types';

export const rmaFilenames = {
  refundLedger: 'rma-refund-ledger.csv',
  restockDelta: 'rma-restock-delta.csv',
  writeoffLedger: 'rma-writeoff-ledger.csv',
  audit: 'rma-audit.json',
  html: 'rma-reconciliation-sign-off.html',
} as const;

const headers = {
  refundLedger: ['RMA ID', 'Order ID', 'SKU', 'Disposition', 'Currency', 'Refund Gross', 'Restocking Fee', 'Net Refund',
    'Refund IDs', 'Orders Lines', 'Inspection Line', 'Refund Lines'],
  restockDelta: ['RMA ID', 'Order ID', 'SKU', 'Restock Qty', 'Orders Line', 'Inspection Line'],
  writeoffLedger: ['RMA ID', 'Order ID', 'SKU', 'Returned Qty', 'Disposition', 'Orders Line', 'Inspection Line'],
} as const;

export type RmaCsv = keyof typeof headers;
const utf8 = new TextEncoder();

export function checkedRmaCsv(key: RmaCsv, rows: string[][]) {
  const header = headers[key];
  const neutralized: FormulaGuardCell[] = [];
  let line = 2;
  const guarded = rows.map(row => {
    const safe = guardSpreadsheetRow(row, header, line, neutralized);
    line += 1 + row.reduce((count, value) => count + (value.match(/\r\n|\r|\n/g)?.length ?? 0), 0);
    return safe;
  });
  const bytes = utf8.encode(serializeCsv(header, guarded, 'rma-reconcile'));
  const expected = [header, ...guarded];
  const readback = parseCsv(decodeCsv(bytes).text).records;
  const checked = readback.length === expected.length && readback.every((record, index) =>
    !record.parseError && !hasMalformedCsvQuotes(record) && record.cells.length === header.length &&
    record.cells.every((value, column) => value === expected[index][column]));
  return { bytes, checked, neutralized: neutralized.map(change => ({ filename: rmaFilenames[key], ...change })) };
}

export function renderRmaSignoff(summary: RmaSummary, inputs: RmaFingerprint[], csvs: RmaFingerprint[], branding?: SignoffBrand) {
  const amount = (cents: string) => formatMinorUnits(BigInt(cents), 2);
  const moneyRows = summary.byCurrency.map(({ currency, paidGrossCents, refundGrossCents, restockingFeeCents, netRefundCents }) =>
    '<tr><th scope="row">' + currency + '</th><td>' + amount(paidGrossCents) + '</td><td>' +
    amount(refundGrossCents) + '</td><td>' + amount(restockingFeeCents) + '</td><td>' + amount(netRefundCents) + '</td></tr>').join('');
  const refundScope = summary.refundSource === 'omitted'
    ? 'Refund payouts source omitted. Refund totals reflect the supplied files only. Payout history remains unverified.'
    : 'Refund payouts source supplied. Refund totals cover its rows. Confirm it contains the complete payout history before approving a payout.';
  const fingerprints = custodyFooter([...inputs, ...csvs].map(({ filename, sha256 }) => [filename, sha256]));
  return brandSignoffHtml('<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="' + offlineReportCsp + '">' +
    '<title>RMA Reconciliation Sign-Off</title><style>' +
    '*{box-sizing:border-box}body{margin:0;padding:1rem;color:#172337;background:#fff;font:16px/1.5 system-ui,sans-serif}' +
    'main{max-width:900px;margin:auto}h1,h2{line-height:1.2}table{width:100%;border-collapse:collapse;text-align:left;' +
    'font-variant-numeric:tabular-nums}th,td{padding:.45em;border:1px solid #8290a2;vertical-align:top;overflow-wrap:anywhere}' +
    'thead th{background:#eef3f8}td{text-align:right}dl{margin:0}dt{font-weight:650}dd{margin:0 0 .55em;overflow-wrap:anywhere}' +
    'footer{margin-top:1.5rem;font-size:.875rem}@media(max-width:480px){table{table-layout:fixed;font-size:.875rem}' +
    'th,td{padding:.3em}thead th{overflow-wrap:normal}thead th:first-child{width:21%}thead th:nth-child(4){width:26%}}' +
    '@media print{@page{margin:12mm}body{padding:0;font-size:10pt}tr,footer{break-inside:avoid}h2{break-after:avoid}}' +
    '</style></head><body><main><h1>RMA Reconciliation Sign-Off</h1><p>Reconciliation ready for review</p>' +
    '<p>Compare this report with the original orders, warehouse inspections and complete payout history before approving a payout or inventory change.</p>' +
    '<section><h2>Refund totals by currency</h2><p>' + refundScope + '</p>' +
    '<table><thead><tr><th scope="col">Currency</th><th scope="col">Paid gross</th><th scope="col">Refund gross</th>' +
    '<th scope="col">Restocking fee</th><th scope="col">Net refund</th></tr></thead><tbody>' + moneyRows +
    '</tbody></table></section><section><h2>Warehouse dispositions</h2><dl>' +
    '<dt>Received units</dt><dd>' + summary.receivedUnits + '</dd>' +
    '<dt>Resellable units</dt><dd>' + summary.resellableUnits + '</dd>' +
    '<dt>Damaged units</dt><dd>' + summary.damagedUnits + '</dd>' +
    '<dt>Quarantined units</dt><dd>' + summary.quarantinedUnits + '</dd></dl>' +
    '<p>Only resellable units are included in the restock delta.</p></section>' + fingerprints +
    '</main></body></html>', branding).replace(/\/(?=\/)/g, '&#47;');
}
