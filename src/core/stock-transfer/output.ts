import { brandSignoffHtml, type SignoffBrand } from '../branding/signoff-brand';
import { parseCsv, serializeCsv } from '../csv';
import { guardSpreadsheetRow, type FormulaGuardCell } from '../formula-guard';
import { custodyFooter, escapeReportText as escape, offlineReportCsp } from '../report-html';
import type { StockTransferCustody, StockTransferRow, StockTransferUnmetDeficit } from './types';

export const stockTransferFilenames = {
  pickList: 'warehouse-transfer-manifest.csv',
  update: 'transfer-inventory-update.csv',
  rollback: 'transfer-inventory-rollback.csv',
  audit: 'stock-transfer-audit.json',
  html: 'warehouse-transfer-slip.html',
} as const;

const utf8 = new TextEncoder();

export function exportTransferPickList(transfers: StockTransferRow[]) {
  const headers = ['Transfer ID', 'SKU', 'From Location', 'To Location', 'Transfer Qty', 'Donor Before', 'Donor After',
    'Recipient Before', 'Recipient After'];
  const neutralized: FormulaGuardCell[] = [];
  const rows = transfers.map((transfer, index) => guardSpreadsheetRow([
    transfer.transferId, transfer.sku, transfer.fromLocation, transfer.toLocation, String(transfer.quantity),
    String(transfer.donorBefore), String(transfer.donorAfter), String(transfer.recipientBefore), String(transfer.recipientAfter),
  ], headers, index + 2, neutralized));
  const csv = serializeCsv(headers, rows, 'stock-transfer');
  const parsed = parseCsv(csv).records;
  const expected = [headers, ...rows];
  const checked = parsed.length === expected.length && parsed.every(({ cells, parseError }, index) =>
    !parseError && cells.length === headers.length && cells.every((cell, column) => cell === expected[index][column]));
  return { bytes: checked ? utf8.encode(csv) : null, neutralized };
}

export function renderTransferSlip(transfers: StockTransferRow[], unmetDeficits: StockTransferUnmetDeficit[],
  custody: StockTransferCustody, branding?: SignoffBrand) {
  const lanes = new Map<string, StockTransferRow[]>();
  for (const transfer of transfers) {
    const key = JSON.stringify([transfer.fromLocation, transfer.toLocation]);
    const lane = lanes.get(key);
    if (lane) lane.push(transfer);
    else lanes.set(key, [transfer]);
  }
  const sections = [...lanes.values()].map((lane, index) => {
    const { fromLocation, toLocation } = lane[0];
    const rows = lane.map(({ transferId, sku, quantity }) =>
      '<tr><td><input type="checkbox" class="pick-checkbox" aria-label="Picked ' + escape(transferId) + '"></td>' +
      '<td><code>' + escape(transferId) + '</code></td><th scope="row"><code>' + escape(sku) +
      '</code></th><td class="qty">' + String(quantity) + '</td></tr>').join('');
    return '<section class="lane" aria-labelledby="lane-' + index + '"><h2 id="lane-' + index + '">' +
      escape(fromLocation) + ' → ' + escape(toLocation) + '</h2>' +
      '<div class="scroll" role="region" aria-labelledby="lane-' + index + '" tabindex="0">' +
      '<table><colgroup><col class="picked"><col class="reference"><col><col class="quantity"></colgroup>' +
      '<thead><tr><th scope="col">Picked</th><th scope="col">Transfer ID</th><th scope="col">SKU</th>' +
      '<th scope="col">Qty</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>';
  }).join('');
  const total = transfers.reduce((units, { quantity }) => units + quantity, 0n);
  const unmetSkus = new Set(unmetDeficits.map(({ sku }) => sku)).size;
  const fingerprints = custodyFooter([
    [custody.baseline.filename, custody.baseline.sha256],
    ...(custody.rules ? [[custody.rules.filename, custody.rules.sha256] as const] : []),
    ...custody.outputs.map(({ filename, sha256 }) => [filename, sha256] as const),
  ]);
  return brandSignoffHtml('<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="' + offlineReportCsp + '">' +
    '<title>Warehouse Transfer Slip</title><style>' +
    '*{box-sizing:border-box}body{margin:0;padding:1rem;color:#172337;background:#fff;font:16px/1.5 system-ui,sans-serif}' +
    'main{max-width:900px;margin:auto;min-width:0}h1,h2{line-height:1.2;overflow-wrap:anywhere}' +
    '.scroll{overflow-x:auto;margin:1rem 0}.scroll:focus-visible{outline:3px solid #1a365d;outline-offset:2px}' +
    'table{width:100%;border-collapse:collapse;text-align:left;font-variant-numeric:tabular-nums}' +
    'th,td{padding:.35rem .55rem;border:1px solid #8b98a8;vertical-align:top;white-space:nowrap}' +
    'thead th{background:#eef3f8}.picked{width:4rem}.reference{width:9rem}.quantity{width:8rem}' +
    '.qty{text-align:right}.pick-checkbox{appearance:none;display:block;width:1.05em;height:1.05em;border:1px solid #172337;margin:.22em auto;cursor:pointer}' +
    '.pick-checkbox:checked{background:#1a365d;print-color-adjust:exact}.pick-checkbox:focus-visible{outline:3px solid #1a365d;outline-offset:3px}' +
    'footer{margin-top:1.5rem;font-size:.875rem}dl{margin:0}dt{font-weight:650}dd{margin:0 0 .5em;overflow-wrap:anywhere}' +
    '@media print{@page{margin:12mm}body{padding:0;font-size:10pt;line-height:1.3}.scroll{overflow:visible;margin:.5rem 0}' +
    'table{table-layout:fixed;font-size:9pt}thead{display:table-header-group}tr,footer{break-inside:avoid}' +
    'h1,h2{break-after:avoid}.lane+.lane{break-before:page}.picked{width:12%}.reference{width:23%}.quantity{width:27%}' +
    'th,td{padding:3pt 4pt;white-space:normal;overflow-wrap:anywhere}}' +
    '</style></head><body><main><h1>Warehouse Transfer Slip</h1><p>' + transfers.length + ' pick lines · ' +
    String(total) + ' units · ' + lanes.size + ' lanes</p>' +
    (unmetSkus ? '<p>Unmet deficits for ' + unmetSkus + (unmetSkus === 1 ? ' SKU.' : ' SKUs.') +
      ' Review the audit for each location.</p>' : '') +
    (transfers.length ? sections : '<p>No transfer lines for this plan.</p>') + fingerprints +
    '</main></body></html>', branding).replace(/\/(?=\/)/g, '&#47;');
}
