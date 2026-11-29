import { brandSignoffHtml, type SignoffBrand } from '../branding/signoff-brand';
import { parseCsv, serializeCsvRecords } from '../csv';
import { custodyFooter, escapeReportText as escape, offlineReportCsp } from '../report-html';
import type { ReorderForecastRow } from './types';

export function thresholdCsv(rows: readonly ReorderForecastRow[], hasLocation: boolean): Uint8Array | null {
  const matrix = [
    ['SKU', 'Available', ...(hasLocation ? ['Location'] : []), 'Reorder Point', 'Target Stock'],
    ...rows.map(row => [row.sku, String(row.available), ...(hasLocation ? [row.location!] : []),
      String(row.reorderPoint), String(row.targetStock)]),
  ];
  const bytes = new TextEncoder().encode(serializeCsvRecords(matrix, 'reorder-forecast'));
  const { records } = parseCsv(new TextDecoder().decode(bytes));
  const exact = records.length === matrix.length && records.every(({ cells, parseError }, index) =>
    !parseError && cells.length === matrix[index].length && cells.every((cell, column) => cell === matrix[index][column]));
  return exact ? bytes : null;
}

export function forecastPlanHtml(rows: readonly ReorderForecastRow[], hasLocation: boolean, availabilityNote: string,
  custody: readonly (readonly [string, string | undefined])[], branding?: SignoffBrand): Uint8Array {
  const columns = [
    { label: 'SKU', className: 'sku-column' },
    ...(hasLocation ? [{ label: 'Location', className: 'location-column' }] : []),
    { label: 'Available', className: 'stock-column' },
    ...['Lead demand', 'Safety stock', 'Reorder point', 'Target stock', 'Days of cover'].map(label => ({ label })),
    { label: 'Risk', className: 'risk-column' },
  ];
  const columnGroup = columns.map(column => 'className' in column ? '<col class="' + column.className + '">' : '<col>').join('');
  const tableRows = rows.map(row => {
    const leading = '<th scope="row">' + escape(row.sku) + '</th>' +
      (hasLocation ? '<td class="location">' + escape(row.location!) + '</td>' : '');
    const numbers = [row.available, row.leadTimeDemand, row.safetyStock, row.reorderPoint, row.targetStock, row.daysOfCover ?? 'No sales']
      .map(value => '<td class="amount">' + escape(String(value)) + '</td>').join('');
    return '<tr>' + leading + numbers + '<td class="risk">' + escape(row.risk) + '</td></tr>';
  }).join('');
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${offlineReportCsp}">
<title>Replenishment Forecast Plan</title>
<style>
  * { box-sizing: border-box; }
  body { max-width: 1120px; margin: 0 auto; padding: 1.25rem; color: #17232b; background: #fff; font: 1rem/1.45 system-ui,sans-serif; }
  h1 { margin: 0 0 .4rem; font-size: 1.75rem; }
  h2 { margin: 0 0 .4rem; font-size: 1.15rem; }
  p { margin: 0 0 .75rem; }
  .table-wrap { max-width: 100%; overflow-x: auto; }
  .table-wrap:focus-visible { outline: 2px solid #1a365d; outline-offset: 2px; }
  table { width: 100%; min-width: 44rem; border-collapse: collapse; }
  th, td { padding: .45rem; border-bottom: 1px solid #b8c4ce; text-align: left; }
  thead { background: #edf3f7; }
  tbody th { font-weight: 600; }
  tbody th, .location { white-space: pre-wrap; overflow-wrap: anywhere; }
  .amount, .risk { white-space: nowrap; }
  .amount { text-align: right; font-variant-numeric: tabular-nums; }
  .risk { font-weight: 600; }
  footer { margin-top: 1rem; }
  dl { display: grid; grid-template-columns: minmax(7rem, 1fr) minmax(0, 2fr); gap: .35rem .75rem; margin: 0; }
  dt, dd { margin: 0; overflow-wrap: anywhere; }
  @page { margin: 12mm; }
  @media print {
    body { margin: 0; padding: 0; max-width: none; font-size: 9pt; }
    .table-wrap { overflow: visible; }
    table { min-width: 0; table-layout: fixed; }
    .sku-column { width: 11%; }
    .location-column { width: 13%; }
    .stock-column { width: 11%; }
    .risk-column { width: 17%; }
    thead { display: table-header-group; }
    th, td { padding: 4pt; overflow-wrap: anywhere; }
    thead th { overflow-wrap: normal; }
    .amount { white-space: normal; }
    tr, .signoff-brand, footer { break-inside: avoid; }
    code { font-size: 8pt; }
  }
</style></head>
<body><main>
<h1>Replenishment Forecast Plan</h1>
<p>${escape(availabilityNote)}</p>
<div class="table-wrap" role="region" aria-label="Replenishment forecast" tabindex="0">
<table aria-label="Replenishment forecast rows"><colgroup>${columnGroup}</colgroup><thead><tr>${columns.map(({ label }) => '<th scope="col">' + escape(label) + '</th>').join('')}</tr></thead>
<tbody>${tableRows}</tbody></table></div>
${custodyFooter(custody)}
</main></body></html>`;
  return new TextEncoder().encode(brandSignoffHtml(html, branding).replaceAll('//', '&#47;/'));
}
