import { sha256 } from '../audit/custody';
import { decodeCsv, hasMalformedCsvQuotes, parseCsv, serializeCsvRecords, type CsvRecord } from '../csv';
import type { InlineRepairChange, InlineRepairOperation, InlineRepairPatch } from '../inline-repair/engine';
import { escapeReportText, offlineReportCsp } from '../report-html';
import type { CatalogRow } from './source';
import type { MenaCatalogCsv, MenaCatalogFactCheck, MenaCatalogInput, MenaCatalogPriceChange, MenaCatalogResult, MenaCatalogSource } from './types';

export const menaCatalogFilenames = {
  audit: 'mena-catalog-audit.json',
  rollback: 'mena-catalog-rollback.csv',
  factCheckHtml: 'price-change-factcheck.html',
  factCheckJson: 'price-change-factcheck.json',
} as const;

export const defaultMenaChunkBytes = 5_000_000;
export const menaCsvEncoder = new TextEncoder();
const end = '\r\n';
const bom = '\uFEFF';

export const csvHeader = (header: CsvRecord): string => bom + header.raw + end;
export const csvRow = (row: CatalogRow): string =>
  (row.cells === row.record.cells ? row.record.raw : serializeCsvRecords([row.cells], 'mena-catalog')) + end;

export function verifyCsv(filename: string, header: CsvRecord, headerText: string, rows: readonly CatalogRow[], rowText: readonly string[]): MenaCatalogCsv | null {
  const bytes = menaCsvEncoder.encode(headerText + rowText.join(''));
  const { text, encoding } = decodeCsv(bytes);
  if (encoding !== 'utf-8-bom' || text.startsWith(bom)) return null;
  const { records } = parseCsv(text);
  if (records.length !== rows.length + 1 || records[0].raw !== header.raw) return null;
  for (const [index, row] of rows.entries()) {
    const replayed = records[index + 1];
    if (replayed.raw + end !== rowText[index] || replayed.parseError || hasMalformedCsvQuotes(replayed, ',') || replayed.cells.length !== row.cells.length ||
      replayed.cells.some((cell, column) => cell !== row.cells[column])) return null;
  }
  return { filename, bytes, rowCount: rows.length };
}

interface FactCheckCoverage {
  matchedRows: number;
  currentRows: number;
  baselineRows: number;
}

const printLimit = 12;
const checkboxes = ['Store CSV', 'Product Page', 'Promo Caption', 'Video Subtitles'] as const;
// The FDFD–FDFF Arabic phrase ligatures have no compatibility decomposition.
const unsafePrintText = /[\u0000-\u001F\u007F-\u009F\u2028-\u202E\u2060-\u206F\uFDFD-\uFDFF]/u;
const printSafe = (text: string, max: number) => text.length <= max * 2 && [...text].length <= max &&
  !unsafePrintText.test(text) && [...text.normalize('NFKC')].length <= max;

export function createMenaFactCheck(
  changes: readonly MenaCatalogPriceChange[], coverage: FactCheckCoverage, complete: boolean,
): MenaCatalogFactCheck {
  const printed = changes.filter(({ sku, variant, oldPrice, newPrice }) =>
    printSafe(sku, 32) && printSafe(variant, 24) && printSafe(oldPrice, 20) && printSafe(newPrice, 20)).slice(0, printLimit);
  const printOmitted = changes.length - printed.length;
  const json = JSON.stringify({ version: 1, previousVersion: 'v01', currentVersion: 'v02', complete, coverage,
    printedChanges: printed.length, omittedFromPrint: printOmitted, changes }, null, 2) + '\n';
  const table = printed.map(({ sku, variant, oldPrice, newPrice, currency }) => '<tr>' +
    [sku, variant, oldPrice, newPrice, currency].map(cell => '<td><bdi>' + escapeReportText(cell) + '</bdi></td>').join('') + '</tr>').join('');
  const result = complete ? 'All source rows have an exact matched identifier and declared currency.' :
    'Partial comparison. Unverified, unmatched and held rows may contain other changes.';
  const html = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="' + offlineReportCsp + '"><title>Price/SKU Change Fact-Check</title>' +
    '<style>' +
    'body{margin:1rem auto;padding:0 1rem;max-width:48rem;color:#111827;background:#fff;font:14px/1.35 system-ui,sans-serif}' +
    'h1{font-size:1.45rem;margin:.4rem 0}h2{font-size:1.1rem;margin:.8rem 0 .3rem}p{margin:.35rem 0}' +
    'table{width:100%;border-collapse:collapse;table-layout:fixed;margin:.7rem 0}th,td{text-align:start;overflow-wrap:anywhere;padding:.28rem;border:1px solid #7c8794}' +
    'th{background:#eef2f6}th:first-child{width:25%}th:nth-child(2){width:22%}th:last-child{width:13%}' +
    '.checks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.3rem .5rem}.checks label{display:flex;gap:.45rem;align-items:center}' +
    'input{appearance:none;border:1px solid #111827;border-radius:2px;flex:none;width:1rem;height:1rem;margin:0;display:grid;place-items:center}' +
    'input:checked::after{content:"✓"}input:focus-visible{outline:2px solid #174ba3;outline-offset:2px}' +
    '@page{margin:13mm}@media print{' +
    'body{margin:0;padding:0;max-width:none;font-size:10pt;line-height:1.15}' +
    'h1{font-size:16pt;margin:0 0 3pt}h2{font-size:12pt;margin:5pt 0 3pt}p{margin:2pt 0}' +
    'table{margin:5pt 0}th,td{padding:2pt 3pt}th:first-child{width:28%}th:nth-child(2){width:21%}' +
    'th:nth-child(3),th:nth-child(4){width:20%}th:last-child{width:11%}' +
    '.checks{row-gap:2pt}tr,.checks{break-inside:avoid}}' +
    '</style></head><body><main><h1>Price/SKU Change Fact-Check</h1><p><strong>v01 → v02</strong></p><p>' + result + '</p>' +
    '<p>Compared ' + coverage.matchedRows + ' matching rows across ' + coverage.baselineRows + ' previous and ' + coverage.currentRows +
    ' current records. Verified price changes: ' + changes.length + '.</p>' +
    (printed.length > 0 ? '<table><thead><tr><th>SKU</th><th>Variant</th><th>Old Price</th><th>New Price</th><th>Currency</th></tr></thead><tbody>' +
      table + '</tbody></table>' : '') +
    (printOmitted > 0 ? '<p>This card omits ' + printOmitted + ' verified price changes. See the Fact-Check JSON for all changes.</p>' : '') +
    '<h2>Confirm the same price in each place</h2><div class="checks">' +
    checkboxes.map(label => '<label><input type="checkbox">' + label + '</label>').join('') +
    '</div></main></body></html>\n';
  return { html: html.replaceAll('//', '&#47;/'), json, changes, complete };
}

async function fingerprint({ filename, bytes }: MenaCatalogSource) {
  return { filename, bytes: bytes.byteLength, sha256: await sha256(bytes) };
}

export async function createMenaCatalogAudit(input: MenaCatalogInput, result: MenaCatalogResult, {
  inlineChanges, inlineArtifacts = [], patchRejection,
}: {
  inlineChanges?: readonly InlineRepairChange[];
  inlineArtifacts?: readonly MenaCatalogSource[];
  patchRejection?: { patchNumber: number; reason: Extract<InlineRepairOperation, { ok: false }>['reason']; patch: InlineRepairPatch };
} = {}): Promise<string> {
  const { source, baseline, preset } = input;
  const { status, summary, parts, rollback, rollbackStatus, diagnostics, factCheck } = result;
  const reportFiles = factCheck ? [
    { filename: menaCatalogFilenames.factCheckHtml, bytes: menaCsvEncoder.encode(factCheck.html) },
    { filename: menaCatalogFilenames.factCheckJson, bytes: menaCsvEncoder.encode(factCheck.json) },
  ] : [];
  const [sourceFingerprint, baselineFingerprint, outputs] = await Promise.all([
    fingerprint(source), baseline && fingerprint(baseline),
    Promise.all([...parts, ...(rollback ? [rollback] : []), ...reportFiles, ...inlineArtifacts].map(fingerprint)),
  ]);
  return JSON.stringify({
    version: 1, preset, status, summary, diagnostics, rollbackStatus,
    options: { strict: input.strict === true, maxChunkBytes: input.maxChunkBytes ?? defaultMenaChunkBytes, maxRowsPerChunk: input.maxRowsPerChunk ?? null },
    parts: parts.map(({ filename, rowCount }) => ({ filename, rowCount })),
    rollback: rollback && { filename: rollback.filename, rowCount: rollback.rowCount },
    factCheck: factCheck && { complete: factCheck.complete, changes: factCheck.changes.length },
    ...(inlineChanges?.length ? { inlineChanges } : {}),
    ...(patchRejection ? { patchRejection } : {}),
    custody: { source: sourceFingerprint, baseline: baselineFingerprint, outputs },
  }, null, 2) + '\n';
}
