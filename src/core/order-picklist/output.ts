import { brandSignoffHtml, type SignoffBrand } from '../branding/signoff-brand';
import { decodeCsv, hasMalformedCsvQuotes, parseCsv, serializeCsv } from '../csv';
import { guardSpreadsheetRow, type FormulaGuardCell } from '../formula-guard';
import { custodyFooter, escapeReportText, offlineReportCsp } from '../report-html';
import type { OrderPicklistIssue, OrderPicklistRow, OrderPicklistShortage, OrderPicklistSummary } from './types';

export const orderPicklistFilenames = {
  picklist: 'unified-warehouse-picklist.csv',
  exceptions: 'picklist-exceptions.csv',
  shortages: 'picklist-shortages.csv',
  audit: 'order-picklist-audit.json',
  html: 'warehouse-pick-sheet.html',
} as const;

const columns = {
  picklist: ['Bin', 'SKU', 'Total Units to Pick', 'Channel Breakdown', 'Available Stock', 'Remaining After Pick', 'Order Count'],
  exceptions: ['Severity', 'Code', 'Message', 'Source File', 'Channel', 'Source Slot', 'Physical Line', 'Column', 'Order ID', 'SKU',
    'Original Value', 'Related Lines'],
  shortages: ['Bin', 'SKU', 'Demand Withheld', 'Verified Available Stock', 'Shortfall', 'Stock Basis', 'Source Lines'],
};
const utf8 = new TextEncoder();

function checkedCsv(key: keyof typeof columns, rows: string[][]) {
  const header = columns[key];
  const neutralized: FormulaGuardCell[] = [];
  let line = 2;
  const guarded = rows.map(row => {
    const safe = guardSpreadsheetRow(row, header, line, neutralized);
    line += 1 + row.reduce((count, value) => count + (value.match(/\r\n|\r|\n/g)?.length ?? 0), 0);
    return safe;
  });
  const bytes = utf8.encode(serializeCsv(header, guarded, 'order-picklist'));
  const expected = [header, ...guarded];
  const readback = parseCsv(decodeCsv(bytes).text).records;
  const checked = readback.length === expected.length && readback.every((record, index) =>
    !record.parseError && !hasMalformedCsvQuotes(record, ',') && record.cells.length === header.length &&
    record.cells.every((value, column) => value === expected[index][column]));
  return { bytes, checked, neutralized: neutralized.map(change => ({ filename: orderPicklistFilenames[key], ...change })) };
}

export const makePicklistCsv = (rows: readonly OrderPicklistRow[]) => checkedCsv('picklist', rows.map(row => [
  row.bin, row.sku, row.totalUnitsToPick,
  Object.entries(row.channelBreakdown).map(([channel, units]) => `${channel}: ${units}`).join(' | '),
  row.availableStock ?? '', row.remainingAfterPick ?? '', String(row.orderCount),
]));

export const makeExceptionsCsv = (issues: readonly OrderPicklistIssue[]) => checkedCsv('exceptions', issues.map(issue => [
  issue.severity, issue.code, issue.message, issue.filename ?? '', issue.channel ?? '', issue.sourceIndex?.toString() ?? '',
  issue.line?.toString() ?? '', issue.column ?? '', issue.orderId ?? '', issue.sku ?? '', issue.value ?? '',
  issue.related ? JSON.stringify(issue.related) : '',
]));

export const makeShortagesCsv = (shortages: readonly OrderPicklistShortage[]) => checkedCsv('shortages', shortages.map(shortage => [
  shortage.bin, shortage.sku, shortage.demand, shortage.availableStock, shortage.shortfall,
  shortage.stockBasis === 'listed' ? 'Listed in snapshot' : 'SKU absent from snapshot. Availability unverified.',
  JSON.stringify(shortage.sources),
]));

const maxPrintedRows = 12;
// Compatibility decompositions expose wider glyphs. FDFD–FDFF have no decomposition.
const unsafePrintText = /[\u0000-\u001F\u007F-\u009F\u2028-\u202E\u2060-\u206F\uFDFD-\uFDFF]/u;
const printSafe = (text: string, max: number) => text.length <= max * 2 && text === text.trim() && [...text].length <= max &&
  !unsafePrintText.test(text) && [...text.normalize('NFKC')].length <= max;

export function renderWarehousePickSheet(
  rows: readonly OrderPicklistRow[], summary: OrderPicklistSummary, status: 'ready' | 'partial',
  fingerprints: readonly (readonly [string, string])[], branding?: SignoffBrand,
) {
  const printed = rows.filter(({ sku, bin, totalUnitsToPick }) =>
    printSafe(sku, 32) && printSafe(bin, 24) && printSafe(totalUnitsToPick, 20)).slice(0, maxPrintedRows);
  const printOmitted = rows.length - printed.length;
  const table = printed.map(({ bin, sku, totalUnitsToPick, orderCount }) => '<tr>' +
    '<td><input type="checkbox" aria-label="' + escapeReportText('Mark ' + sku + ' picked') + '"></td>' +
    '<td><bdi>' + escapeReportText(bin || 'Unassigned') + '</bdi></td><th scope="row"><bdi>' + escapeReportText(sku) +
    '</bdi></th><td>' + totalUnitsToPick + '</td><td>' + orderCount + '</td></tr>').join('');
  const scope = status === 'partial'
    ? '<strong>Partial pick.</strong> All demand for ' + summary.shortageCount + ' short SKU(s) is withheld (' +
      summary.withheldDemandUnits + ' units). Demand exceeds verified availability by ' + summary.shortfallUnits +
      ' units. See picklist-shortages.csv and resolve shortages before picking those SKUs.'
    : summary.stockBasis === 'provided'
      ? 'The supplied warehouse snapshot covers every SKU in the pick list.'
      : 'Stock was not checked because no warehouse snapshot was supplied. Verify availability before picking.';
  const html = brandSignoffHtml('<!doctype html>\n<html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="' + offlineReportCsp + '"><title>Warehouse Pick Sheet</title><style>' +
    '*{box-sizing:border-box}body{margin:1rem auto;padding:0 1rem;max-width:56rem;background:#fff;color:#172337;' +
    'font:15px/1.4 system-ui,sans-serif}h1{font-size:1.6rem;margin:.35rem 0}h2{font-size:1rem;margin:.75rem 0 .35rem}' +
    'p{margin:.35rem 0;overflow-wrap:anywhere}.scope{border-inline-start:3px solid #344960;padding:.3rem .5rem;background:#edf2f7}' +
    'table{border-collapse:collapse;table-layout:fixed;width:100%;margin:.7rem 0;font-variant-numeric:tabular-nums}' +
    'td,th{border:1px solid #8290a2;padding:.3em;text-align:start;vertical-align:top;overflow-wrap:anywhere}td bdi,th bdi{white-space:pre-wrap}' +
    'thead th{background:#edf2f7}thead th:first-child{width:12%}thead th:nth-child(2){width:25%}' +
    'thead th:nth-child(4){width:18%}thead th:nth-child(5){width:14%}td:first-child{text-align:center}' +
    'input{appearance:none;width:1rem;height:1rem;margin:.1rem auto;border:1px solid #172337;border-radius:2px;' +
    'display:grid;place-items:center;color:#172337;background:#fff}input:checked::after{content:"✓"}' +
    'input:focus-visible{outline:2px solid #174ba3;outline-offset:2px}dl{margin:0}dt{font-weight:650}dd{margin:0 0 .35em}' +
    'footer{font-size:.8rem;overflow-wrap:anywhere}.print-brand-note{display:none}' +
    '@page{margin:12mm}@media print{' +
    'body{margin:0;padding:0;max-width:none;font-size:9pt;line-height:1.15}h1{font-size:16pt;margin:0 0 3pt}' +
    'h2{font-size:10pt;margin:5pt 0 3pt}p{margin:2pt 0}.scope{padding:2pt 4pt}table{margin:5pt 0}' +
    'th,td{padding:2pt 3pt}thead th:first-child{width:8%}thead th:nth-child(3){width:40%}' +
    'thead th:nth-child(4){width:18%}thead th:nth-child(5){width:9%}tr,footer{break-inside:avoid}' +
    'input{width:10pt;height:10pt;margin:0 auto}.signoff-brand{font-size:8pt;padding:3pt 6pt!important;margin:0 0 4pt!important}' +
    '.signoff-brand div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.print-brand-note{display:block;font-size:7pt}' +
    'footer{font-size:7pt}footer dl{display:grid;grid-template-columns:30% 70%;row-gap:1pt;align-items:baseline}' +
    'footer dt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}footer dd{margin:0 0 0 4pt;white-space:nowrap}}' +
    '</style></head><body><main><h1>Warehouse Pick Sheet</h1>' +
    (branding ? '<p class="print-brand-note">Open this HTML on screen to see full branding text.</p>' : '') +
    '<p class="scope">' + scope + '</p><p><strong>' + summary.totalUnitsToPick + ' units ready to pick.</strong> Showing ' +
    printed.length + ' of ' + rows.length + ' ready SKU rows.</p>' +
    (printOmitted > 0 ? '<p><strong>' + printOmitted + ' ready SKU rows omitted from this sheet.</strong> ' : '<p>') +
    'Use unified-warehouse-picklist.csv for the complete ready pick list.</p>' +
    (printed.length ? '<table><thead><tr><th scope="col">Pick</th><th scope="col">Bin</th><th scope="col">SKU</th>' +
      '<th scope="col">Units</th><th scope="col">Orders</th></tr></thead><tbody>' + table + '</tbody></table>' : '') +
    custodyFooter(fingerprints) + '</main></body></html>\n', branding);
  return { html: html.replaceAll('//', '&#47;/').replace(/\/(?=\/)/g, '&#47;'), printedRows: printed.length, omittedRows: printOmitted };
}
