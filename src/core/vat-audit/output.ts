import { brandSignoffHtml, type SignoffBrand } from '../branding/signoff-brand';
import { decodeCsv, hasMalformedCsvQuotes, parseCsv, serializeCsv } from '../csv';
import { guardSpreadsheetRow, type FormulaGuardCell } from '../formula-guard';
import { custodyFooter, escapeReportText, offlineReportCsp } from '../report-html';
import { formatMinorUnits } from '../values';
import { vatLedgerHeaders } from './source';
import type { VatCheckedRow, VatFingerprint, VatIssue, VatSummary } from './types';

export const vatFilenames = {
  filingSummary: 'vat-filing-summary.csv',
  register: 'verified-invoice-register.csv',
  audit: 'vat-audit.json',
  html: 'vat-prefiling-sign-off.html',
} as const;

const headers = {
  filingSummary: ['Currency', 'Jurisdiction', 'Tax Code', 'Rate Bps', 'Doc Count', 'Net Total', 'Tax Total', 'Gross Total'],
  register: [...vatLedgerHeaders, 'Source Line', 'Rate Bps', 'Expected Tax', 'Tax Delta'],
} as const;

const money = (cents: string) => formatMinorUnits(BigInt(cents), 2);
const utf8 = new TextEncoder();

function checkedCsv(key: keyof typeof headers, rows: string[][]) {
  const header = headers[key];
  const changes: FormulaGuardCell[] = [];
  let line = 2;
  const guarded = rows.map(row => {
    const safe = guardSpreadsheetRow(row, header, line, changes);
    line += 1 + row.reduce((count, value) => count + (value.match(/\r\n|\r|\n/g)?.length ?? 0), 0);
    return safe;
  });
  const bytes = utf8.encode(serializeCsv(header, guarded, 'vat-audit'));
  const expected = [header, ...guarded];
  const readback = parseCsv(decodeCsv(bytes).text).records;
  const checked = readback.length === expected.length && readback.every((record, index) =>
    !record.parseError && !hasMalformedCsvQuotes(record, ',') && record.cells.length === header.length &&
    record.cells.every((value, column) => value === expected[index][column]));
  return { bytes, checked, changes: changes.map(change => ({ filename: vatFilenames[key], ...change })) };
}

export function vatCsvs(summary: VatSummary, rows: VatCheckedRow[]) {
  return {
    filingSummary: checkedCsv('filingSummary', summary.buckets.map(row => [
      row.currency, row.jurisdiction, row.taxCode, String(row.rateBps), String(row.docCount),
      money(row.netCents), money(row.taxCents), money(row.grossCents),
    ])),
    register: checkedCsv('register', rows.map(row => [
      row.invoiceNumber, row.issueDate, row.documentType, row.jurisdiction, row.taxCode, row.currency,
      formatMinorUnits(row.net, 2), formatMinorUnits(row.tax, 2), formatMinorUnits(row.gross, 2),
      String(row.line), String(row.rateBps), formatMinorUnits(row.expectedTax, 2), formatMinorUnits(row.taxDelta, 2),
    ])),
  };
}

export function renderVatSignoff(summary: VatSummary, issues: VatIssue[], custody: VatFingerprint[], branding?: SignoffBrand) {
  const cards = new Map<string, { heading: string; rows: string[] }>();
  for (const row of summary.buckets) {
    const key = JSON.stringify([row.currency, row.jurisdiction]);
    let card = cards.get(key);
    if (!card) {
      card = { heading: escapeReportText(row.currency + ' · ' + row.jurisdiction), rows: [] };
      cards.set(key, card);
    }
    card.rows.push('<tr><th scope="row">' + escapeReportText(row.taxCode) + '</th><td>' + row.rateBps +
      '</td><td>' + row.docCount + '</td><td>' + money(row.netCents) + '</td><td>' + money(row.taxCents) +
      '</td><td>' + money(row.grossCents) + '</td></tr>');
  }
  const tables = [...cards.values()].map(({ heading, rows }) =>
    '<section class="card"><h3>' + heading + '</h3><div class="table-scroll" tabindex="0" aria-label="' + heading +
    ' totals"><table><thead><tr><th scope="col">Tax code</th><th scope="col">Basis points</th>' +
    '<th scope="col">Documents</th><th scope="col">Net</th><th scope="col">Tax</th><th scope="col">Gross</th></tr></thead><tbody>' +
    rows.join('') + '</tbody></table></div></section>').join('');
  const accepted = issues.map(issue => {
    if (issue.range) {
      const { first, last, firstSlot, lastSlot, displayWidth, prefix, count } = issue.range;
      const bounds = displayWidth === null
        ? 'numeric slots ' + firstSlot + ' through ' + lastSlot + ' in ' + (prefix ? 'prefix ' + escapeReportText(prefix) : 'the numeric-only series')
        : escapeReportText(first) + ' through ' + escapeReportText(last);
      return '<li>Accepted gap: ' + bounds + ' (' + count + ' missing).</li>';
    }
    return '<li>Accepted tax rounding on source line ' + issue.line + ': expected ' + money(issue.expectedCents!) +
      ', declared ' + money(issue.actualCents!) + '.</li>';
  }).join('');
  const { sequence, options } = summary;
  const fingerprints = custodyFooter(custody.map(({ filename, sha256 }) => [filename, sha256]));
  return brandSignoffHtml('<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="' + offlineReportCsp + '">' +
    '<title>VAT Pre-Filing Sign-Off</title><style>' +
    '*{box-sizing:border-box}body{margin:0;padding:1rem;color:#172337;background:#fff;font:16px/1.5 system-ui,sans-serif}' +
    'main{max-width:900px;margin:auto}h1,h2,h3{line-height:1.2}h3{margin-top:0;overflow-wrap:anywhere}' +
    '.card{margin:0 0 1rem;padding:.75rem;border:1px solid #8290a2;border-radius:.35rem;min-width:0}' +
    '.table-scroll{overflow-x:auto}.table-scroll:focus-visible{outline:2px solid #164f87;outline-offset:3px}' +
    'table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;text-align:left}' +
    'th,td{padding:.4em;border:1px solid #8290a2;vertical-align:top;overflow-wrap:anywhere}' +
    'thead th{background:#eef3f8;white-space:normal;overflow-wrap:normal}td{text-align:right}' +
    'dl{margin:0}dt{font-weight:650;overflow-wrap:anywhere}dd{margin:0 0 .55em;overflow-wrap:anywhere}' +
    'li{overflow-wrap:anywhere}footer{margin-top:1.5rem;font-size:.875rem}' +
    '@media screen and (max-width:480px){table{min-width:31rem;font-size:.875rem}}' +
    '@media print{@page{margin:12mm}body{padding:0;font-size:10pt}.table-scroll{overflow:visible}' +
    'table{table-layout:fixed}tr{break-inside:avoid}h2,h3{break-after:avoid}}' +
    '</style></head><body><main><h1>VAT Pre-Filing Sign-Off</h1><p>Filing pack ready for review</p>' +
    '<p>Rate schedule: ' + escapeReportText(summary.scheduleLabel) + '</p>' +
    '<section><h2>VAT/GST totals by currency and jurisdiction</h2>' + tables + '</section>' +
    '<section><h2>Sequence continuity receipt</h2><dl>' +
    '<dt>Verified source documents</dt><dd>' + summary.verifiedRowCount + '</dd>' +
    '<dt>Prefix series</dt><dd>' + sequence.seriesCount + '</dd>' +
    '<dt>Missing invoice numbers</dt><dd>' + sequence.missingCount + ' in ' + sequence.gapCount + ' ranges</dd>' +
    '<dt>Duplicate sequence slots and date inversions</dt><dd>' + sequence.duplicateCount + ' duplicates, ' +
    sequence.inversionCount + ' inversions</dd>' +
    '<dt>Allow sequence gaps</dt><dd>' + (options.allowSequenceGaps ? 'Yes' : 'No') + '</dd>' +
    '<dt>Tax rounding tolerance</dt><dd>' + (options.toleranceCents ? 'Up to 1 cent per line' : 'Exact to the cent') +
    '</dd></dl>' + (accepted ? '<h3>Accepted exceptions</h3><ul>' + accepted + '</ul>' : '') +
    '</section>' + fingerprints + '</main></body></html>', branding).replace(/\/(?=\/)/g, '&#47;');
}
