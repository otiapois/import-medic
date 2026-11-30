import { sha256 } from '../audit/custody';
import { serializeCsv } from '../csv';
import { checkEvidenceHeaders, maxEvidenceHeaders, maxEvidenceSourceBytes, maxEvidenceRows, readEvidenceCsv, type TableIssue } from '../csv-evidence';
import { guardSpreadsheetCell } from '../formula-guard';
import { escapeReportText, offlineReportCsp } from '../report-html';
import { readMinorUnits } from '../values';
import { openWorkbook } from '../xlsx';

export const maxSheetDiffSourceBytes = maxEvidenceSourceBytes;
export const sheetDiffFilenames = { csv: 'sheet-diff.csv', html: 'sheet-diff.html', audit: 'sheet-diff-audit.json' } as const;

export interface SheetDiffSource { filename: string; bytes: Uint8Array; worksheet?: string }
export interface SheetDiffOptions { keyColumn?: string; baselineKeyColumn?: string; updatedKeyColumn?: string }
export type SheetDiffSide = 'baseline' | 'updated';
export type SheetDiffIssueCode = TableIssue['code'] | 'source-format' | 'worksheet-required' | 'worksheet-not-found' |
  'unexpected-worksheet' | 'invalid-workbook' | 'invalid-header' | 'formula-cell' | 'unsupported-cell' |
  'invalid-key-selection' | 'ambiguous-key-column' | 'missing-key-column' | 'missing-key' | 'duplicate-key' | 'comparison-cell-limit' | 'report-size-limit';

export interface SheetDiffIssue extends Omit<TableIssue, 'code'> {
  code: SheetDiffIssueCode;
  source: SheetDiffSide;
  relatedLines: number[];
}

type Finding = (code: SheetDiffIssueCode, message: string, line?: number | null, column?: string | null,
  value?: string | null, relatedLines?: number[]) => void;

export interface SheetDiffInspection { worksheetNames: string[]; worksheet: string | null; headers: string[]; issues: SheetDiffIssue[] }
interface SheetRow { line: number; cells: (string | null)[] }
interface ParsedSheet extends SheetDiffInspection { headerLine: number; rows: SheetRow[] }

export interface SheetDiffChange {
  column: string;
  before: string | null;
  after: string | null;
  deltaCents: string | null;
  percent: { numerator: string; denominator: string } | null;
}

export interface SheetDiffRow {
  key: string;
  status: 'added' | 'removed' | 'changed' | 'unchanged';
  baselineLine: number | null;
  updatedLine: number | null;
  changes: SheetDiffChange[];
}

export interface SheetDiffResult {
  status: 'ready' | 'blocked';
  baseline: SheetDiffInspection & { filename: string };
  updated: SheetDiffInspection & { filename: string };
  keyColumns: Record<SheetDiffSide, string> | null;
  rows: SheetDiffRow[];
  summary: Record<SheetDiffRow['status'], number>;
  issues: SheetDiffIssue[];
  reportCsv: Uint8Array | null;
  reportHtml: string | null;
}

const utf8 = new TextEncoder();
const reportColumns = ['Status', 'Key', 'Baseline line', 'Updated line', 'Column', 'Before', 'After',
  'Before present', 'After present', 'Delta cents', 'Percent numerator', 'Percent denominator'];
const maxComparedCells = 1_000_000;
const makeFinding = (issues: SheetDiffIssue[], source: SheetDiffSide): Finding =>
  (code, message, line = null, column = null, value = null, relatedLines = []) => {
    issues.push({ code, source, line, column, value, relatedLines, message });
  };

function readSheet(source: SheetDiffSource, side: SheetDiffSide): ParsedSheet {
  const { bytes, filename, worksheet } = source;
  const report: ParsedSheet = { worksheetNames: [], worksheet: null, headers: [], headerLine: 1, rows: [], issues: [] };
  const add = makeFinding(report.issues, side);
  const tableIssue = (issue: TableIssue) => report.issues.push({ ...issue, source: side, relatedLines: [] });
  if (/\.csv$/i.test(filename)) {
    if (worksheet !== undefined) add('unexpected-worksheet', 'Only XLSX files accept a worksheet selection.');
    const input = readEvidenceCsv(bytes, tableIssue);
    report.headers = input.header?.cells ?? [];
    report.headerLine = input.header?.line ?? 1;
    report.rows = input.rows;
  } else if (/\.xlsx$/i.test(filename)) {
    if (bytes.byteLength > maxSheetDiffSourceBytes) {
      add('source-byte-limit', 'Use a source file of at most 16 MiB.');
      return report;
    }
    try {
      const workbook = openWorkbook(bytes);
      report.worksheetNames = workbook.sheetNames;
      const selected = worksheet ?? (workbook.sheetNames.length === 1 ? workbook.sheetNames[0] : undefined);
      if (selected === undefined) {
        add('worksheet-required', 'Choose one exact visible worksheet.');
        return report;
      }
      if (!workbook.sheetNames.includes(selected)) {
        add('worksheet-not-found', 'The selected worksheet must exist and be visible.', null, null, selected);
        return report;
      }
      report.worksheet = selected;
      const [head, ...rows] = workbook.readSheets(selected)[0].rows;
      if (!head) {
        add('missing-header', 'Provide a worksheet header.');
        return report;
      }
      report.headerLine = head.line;
      report.headers = Array.from(head.cells, (cell, index) => {
        if (cell && ((cell.kind !== 'missing' && cell.kind !== 'text') || cell.value?.includes('\0'))) {
          add('invalid-header', 'Use text for each header.', head.line, `Column ${index + 1}`, cell.formula ?? cell.value);
        }
        return cell?.value ?? '';
      });
      checkEvidenceHeaders(report.headers, head.line, tableIssue);
      if (rows.length > maxEvidenceRows) {
        add('source-row-limit', 'Use at most 100,000 worksheet records.');
      } else if (head.cells.length <= maxEvidenceHeaders) {
        report.rows = rows.map(({ line, cells }) => {
          if (cells.length > head.cells.length) {
            add('row-width', 'A worksheet row has data outside the header columns.', line);
            return { line, cells: [] };
          }
          return { line, cells: cells.map((cell, index) => {
            if (cell.kind === 'formula' || cell.kind === 'unsupported' || cell.value?.includes('\0')) {
              const code = cell.kind === 'formula' ? 'formula-cell' : 'unsupported-cell';
              add(code, 'Use plain worksheet text or numbers.', line, report.headers[index] ?? `Column ${index + 1}`, cell.formula ?? cell.value);
            }
            return cell.value;
          }) };
        });
      }
    } catch {
      add('invalid-workbook', 'Use a valid XLSX workbook without external relationships or macros.');
    }
  } else {
    add('source-format', 'Use a CSV or XLSX source file.');
  }
  return report;
}

const inspection = ({ worksheetNames, worksheet, headers, issues }: ParsedSheet): SheetDiffInspection =>
  ({ worksheetNames, worksheet, headers, issues });

export function inspectSheetDiffSource(source: SheetDiffSource, side: SheetDiffSide = 'baseline'): SheetDiffInspection {
  return inspection(readSheet(source, side));
}

function chooseColumns(baseline: ParsedSheet, updated: ParsedSheet, options: SheetDiffOptions, issues: SheetDiffIssue[]) {
  const { keyColumn, baselineKeyColumn, updatedKeyColumn } = options;
  const add = makeFinding(issues, 'baseline');
  const separate = baselineKeyColumn !== undefined || updatedKeyColumn !== undefined;
  if (separate && (keyColumn !== undefined || baselineKeyColumn === undefined || updatedKeyColumn === undefined)) {
    add('invalid-key-selection', 'Choose one shared key header or provide both exact source key headers.');
    return null;
  }
  if (keyColumn !== undefined || separate) {
    const left = baselineKeyColumn ?? keyColumn!;
    const right = updatedKeyColumn ?? keyColumn!;
    if (!baseline.headers.includes(left)) add('missing-key-column', 'Select a key header present in the baseline.', baseline.headerLine, left);
    if (!updated.headers.includes(right)) {
      makeFinding(issues, 'updated')('missing-key-column', 'Select a key header present in the updated file.', updated.headerLine, right);
    }
    return issues.length ? null : { baseline: left, updated: right };
  }
  for (const names of [new Set(['sku', 'variant sku']), new Set(['handle', 'url handle'])]) {
    const matching = (file: ParsedSheet) => file.headers.filter(header => names.has(header.trim().toLowerCase()));
    const left = matching(baseline);
    const right = matching(updated);
    if (!left.length || !right.length) continue;
    if (left.length === 1 && right.length === 1) return { baseline: left[0], updated: right[0] };
    if (left.length > 1) add('ambiguous-key-column', 'Select an exact baseline key header.', baseline.headerLine, null, left.join(', '));
    if (right.length > 1) makeFinding(issues, 'updated')('ambiguous-key-column', 'Select an exact updated key header.', updated.headerLine, null, right.join(', '));
    return null;
  }
  add('missing-key-column', 'Select the exact key headers for these two sources.');
  return null;
}

function indexRows(sheet: ParsedSheet, column: string, add: Finding) {
  const keyIndex = sheet.headers.indexOf(column);
  const rows = new Map<string, SheetRow>();
  const duplicates = new Map<string, number[]>();
  for (const row of sheet.rows) {
    const key = row.cells[keyIndex] ?? '';
    if (key.trim() === '') {
      add('missing-key', 'Provide the exact row key.', row.line, column, key);
      continue;
    }
    const first = rows.get(key);
    if (first) {
      const related = duplicates.get(key) ?? [first.line];
      related.push(row.line);
      duplicates.set(key, related);
    } else rows.set(key, row);
  }
  for (const [key, lines] of duplicates) add('duplicate-key', 'Resolve repeated keys before comparing these files.', lines[0], column, key, lines);
  return rows;
}

const decimal = /^[+-]?(?:\d{1,64}(?:\.\d{1,64})?|\.\d{1,64})(?![\s\S])/;

function cellChange(column: string, before: string | null, after: string | null): SheetDiffChange {
  const rawBefore = before !== null && decimal.test(before) ? readMinorUnits(before, 2) : undefined;
  const rawAfter = after !== null && decimal.test(after) ? readMinorUnits(after, 2) : undefined;
  if (rawBefore === undefined || rawAfter === undefined) return { column, before, after, deltaCents: null, percent: null };
  const delta = rawAfter - rawBefore;
  const magnitude = rawBefore < 0n ? -rawBefore : rawBefore;
  return { column, before, after, deltaCents: delta.toString(), percent: magnitude === 0n ? null :
    { numerator: (delta * 100n).toString(), denominator: magnitude.toString() } };
}

function reportRows(rows: SheetDiffRow[]): string[][] {
  return rows.flatMap(({ key, status, baselineLine, updatedLine, changes }) => {
    const prefix = [status, key, String(baselineLine ?? ''), String(updatedLine ?? '')];
    return changes.length ? changes.map(({ column, before, after, deltaCents, percent }) => [...prefix,
      column, before ?? '', after ?? '', String(before !== null), String(after !== null), deltaCents ?? '',
      percent?.numerator ?? '', percent?.denominator ?? '']) : [[...prefix, '', '', '', '', '', '', '', '']];
  });
}

function renderReport(result: SheetDiffResult, report: string[][]): string {
  const text = (value: string) => escapeReportText(value).replace(/\/\//g, '&#47;/');
  const cells = (values: string[], tag: 'th' | 'td') => values.map(value => `<${tag}>${text(value)}</${tag}>`).join('');
  const label = ({ filename, worksheet }: SheetDiffResult['baseline']) => text(worksheet ? `${filename} / ${worksheet}` : filename);
  const counts = Object.entries(result.summary).map(([status, count]) => `<li>${escapeReportText(status)}: ${count}</li>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${offlineReportCsp}">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><title>Spreadsheet diff</title></head><body>` +
    `<main><h1>Spreadsheet diff</h1><p>Baseline: ${label(result.baseline)}. Updated: ${label(result.updated)}.</p>` +
    `<ul>${counts}</ul><table><caption>Rows and cell changes</caption><thead><tr>${cells(reportColumns, 'th')}</tr></thead>` +
    `<tbody>${report.map(row => `<tr>${cells(row, 'td')}</tr>`).join('')}</tbody></table></main></body></html>\n`;
}

export function compareSheets(baseline: SheetDiffSource, updated: SheetDiffSource, options: SheetDiffOptions = {}): SheetDiffResult {
  const left = readSheet(baseline, 'baseline');
  const right = readSheet(updated, 'updated');
  const issues = [...left.issues, ...right.issues];
  const result: SheetDiffResult = { status: 'blocked', baseline: { filename: baseline.filename, ...inspection(left) },
    updated: { filename: updated.filename, ...inspection(right) }, keyColumns: null, rows: [],
    summary: { added: 0, removed: 0, changed: 0, unchanged: 0 }, issues, reportCsv: null, reportHtml: null };
  if (issues.length) return result;
  const columns = chooseColumns(left, right, options, issues);
  if (!columns) return result;
  result.keyColumns = columns;
  const before = indexRows(left, columns.baseline, makeFinding(issues, 'baseline'));
  const after = indexRows(right, columns.updated, makeFinding(issues, 'updated'));
  if (issues.length) return result;
  const leftHeaders = new Map(left.headers.map((header, index) => [header, index]));
  const rightHeaders = new Map(right.headers.map((header, index) => [header, index]));
  leftHeaders.delete(columns.baseline);
  rightHeaders.delete(columns.updated);
  const keys = new Set([...before.keys(), ...after.keys()]);
  const headers = new Set([...leftHeaders.keys(), ...rightHeaders.keys()]);
  if (keys.size * Math.max(1, headers.size) > maxComparedCells) {
    makeFinding(issues, 'baseline')('comparison-cell-limit', 'Compare at most 1,000,000 aligned cells per run.');
    return result;
  }
  const rows: SheetDiffRow[] = [];
  let reportTextSize = 0;
  for (const key of keys) {
    const oldRow = before.get(key);
    const newRow = after.get(key);
    const changes: SheetDiffChange[] = [];
    for (const header of headers) {
      const oldCell = oldRow?.cells[leftHeaders.get(header) ?? -1] ?? null;
      const newCell = newRow?.cells[rightHeaders.get(header) ?? -1] ?? null;
      if (oldCell !== newCell) changes.push(cellChange(header, oldCell, newCell));
    }
    const status = !oldRow ? 'added' : !newRow ? 'removed' : changes.length ? 'changed' : 'unchanged';
    reportTextSize += Math.max(1, changes.length) * (key.length + 20) + changes.reduce((size, change) =>
      size + change.column.length + (change.before?.length ?? 0) + (change.after?.length ?? 0), 0);
    if (reportTextSize > 32 * 1024 * 1024) {
      makeFinding(issues, 'baseline')('report-size-limit', 'Split the comparison into smaller reports.');
      return result;
    }
    rows.push({ key, status, baselineLine: oldRow?.line ?? null, updatedLine: newRow?.line ?? null, changes });
  }
  result.rows = rows;
  for (const { status } of rows) result.summary[status]++;
  const report = reportRows(rows);
  result.reportCsv = utf8.encode('\uFEFF' + serializeCsv(reportColumns, report.map(row => row.map(guardSpreadsheetCell)), 'sheet-diff'));
  result.reportHtml = renderReport(result, report);
  result.status = 'ready';
  return result;
}

export async function createSheetDiffAudit(baseline: SheetDiffSource, updated: SheetDiffSource, result: SheetDiffResult): Promise<string> {
  const { reportCsv, reportHtml, ...report } = result;
  const inputs = await Promise.all([baseline, updated].map(async (source, index) => ({
    role: index === 0 ? 'baseline' : 'updated', filename: source.filename, sha256: await sha256(source.bytes),
  })));
  const outputs = reportCsv === null || reportHtml === null ? [] : await Promise.all([
    { filename: sheetDiffFilenames.csv, bytes: reportCsv }, { filename: sheetDiffFilenames.html, bytes: utf8.encode(reportHtml) },
  ].map(async ({ filename, bytes }) => ({ filename, sha256: await sha256(bytes) })));
  return JSON.stringify({ version: 1, ...report, custody: { inputs, outputs } }, null, 2) + '\n';
}
