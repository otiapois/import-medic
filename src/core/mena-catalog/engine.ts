import type { DiagnosticCategory } from '../diagnostic-summary';
import { createMenaFactCheck, csvHeader, csvRow, defaultMenaChunkBytes, menaCatalogFilenames, menaCsvEncoder, verifyCsv } from './output';
import { menaSeverityOrder, scanMenaCatalog, type CatalogCellEdits, type CatalogRow, type CatalogScan } from './source';
import type { MenaCatalogCsv, MenaCatalogInput, MenaCatalogPriceChange, MenaCatalogProgress, MenaCatalogResult } from './types';

export { buildMenaCatalogTrapDemo } from './demo';
export { createMenaCatalogAudit, defaultMenaChunkBytes, menaCatalogFilenames } from './output';
export { maxMenaCatalogSourceBytes, maxMenaCatalogSourceRows, menaCatalogHeaders } from './source';
export type * from './types';

const isClean = ({ blocked, review }: CatalogRow): boolean => !blocked && !review;
const maxCatalogParts = 1_000;
const maxCatalogOutputBytes = 50_000_000;

function decimalValue(price: string): string {
  const [whole, fraction = ''] = price.split('.');
  return whole.replace(/^0+(?=\d)/, '') + '.' + fraction.replace(/0+$/, '');
}

function comparePrices(current: CatalogScan, baseline: CatalogScan) {
  const priorBySku = new Map(baseline.rows.filter(isClean).map(row => [row.sku, row]));
  const changes: MenaCatalogPriceChange[] = [];
  const previousPrices = new Map<CatalogRow, string>();
  let matchedRows = 0;
  for (const row of current.rows) {
    if (!isClean(row)) continue;
    const prior = priorBySku.get(row.sku);
    if (!prior || row.variation !== prior.variation || !row.currency || row.currency !== prior.currency) continue;
    matchedRows++;
    if (decimalValue(prior.price) === decimalValue(row.price)) continue;
    changes.push({
      sku: row.sku, variant: row.variant, currency: row.currency, oldPrice: prior.price, newPrice: row.price,
      previous: { sourceFile: baseline.file.filename, rowNumber: prior.record.line, column: baseline.header!.cells[baseline.priceColumn] },
      current: { sourceFile: current.file.filename, rowNumber: row.record.line, column: current.header!.cells[current.priceColumn] },
    });
    previousPrices.set(row, prior.price);
  }
  const complete = current.header !== undefined && baseline.header !== undefined &&
    matchedRows === current.rowCount && matchedRows === baseline.rowCount;
  const factCheck = createMenaFactCheck(changes, { matchedRows, currentRows: current.rowCount, baselineRows: baseline.rowCount }, complete);
  return { factCheck, previousPrices };
}

function splitParts(
  scan: CatalogScan, rows: readonly CatalogRow[], maxBytes: number, maxRows: number, preset: MenaCatalogInput['preset'],
): MenaCatalogCsv[] {
  const header = scan.header!;
  const headerText = csvHeader(header);
  const headerBytes = menaCsvEncoder.encode(headerText).byteLength;
  if (headerBytes >= maxBytes) {
    scan.add({ severity: 'BLOCKER', code: 'header-over-limit', column: '(header)',
      message: 'The header, UTF-8 BOM and line break reach the byte limit. Increase the limit or use a shorter header.' });
    return [];
  }
  const result: MenaCatalogCsv[] = [];
  let partRows: CatalogRow[] = [];
  let partText: string[] = [];
  let partBytes = headerBytes;
  let outputBytes = 0;
  const flush = () => {
    if (result.length === maxCatalogParts || outputBytes + partBytes > maxCatalogOutputBytes) {
      scan.add({ severity: 'BLOCKER', code: 'split-output-limit', column: '(file)',
        message: 'The split requires more than 1,000 parts or 50,000,000 bytes. Increase the selected limits or run smaller source batches.' });
      return false;
    }
    const filename = preset + '-part-' + String(result.length + 1).padStart(3, '0') + '.csv';
    const part = verifyCsv(filename, header, headerText, partRows, partText);
    if (!part || part.bytes.byteLength !== partBytes) {
      scan.add({ severity: 'BLOCKER', code: 'roundtrip-failed', column: '(record)',
        message: 'The export could not be verified against its source cells.' }, partRows[0]);
      return false;
    }
    result.push(part);
    outputBytes += partBytes;
    partRows = [];
    partText = [];
    partBytes = headerBytes;
    return true;
  };
  for (const row of rows) {
    const text = csvRow(row);
    const bytes = menaCsvEncoder.encode(text).byteLength;
    if (headerBytes + bytes >= maxBytes) {
      scan.add({ severity: 'BLOCKER', code: 'row-over-limit', column: '(record)',
        message: 'This record cannot fit below the byte limit with the UTF-8 BOM and header. Increase the limit or shorten this record.' }, row);
      return [];
    }
    if ((partBytes + bytes >= maxBytes || partRows.length === maxRows) && !flush()) return [];
    partRows.push(row);
    partText.push(text);
    partBytes += bytes;
  }
  if (!flush()) return [];
  if (result.length > 1) scan.add({ severity: 'SAFE_AUTO_FIX', code: 'split-catalog', column: '(file)',
    message: 'Split the catalog into ' + result.length + ' parts. Each part repeats the exact header and stays within the selected limits.' });
  return result;
}

function buildRollback(
  source: CatalogScan, previousPrices: ReadonlyMap<CatalogRow, string>, maxBytes: number, maxRows: number,
): MenaCatalogCsv | null {
  if (previousPrices.size > maxRows) return null;
  const header = source.header!;
  const headerText = csvHeader(header);
  let bytes = menaCsvEncoder.encode(headerText).byteLength;
  const rows: CatalogRow[] = [];
  const rowText: string[] = [];
  for (const [row, previousPrice] of previousPrices) {
    const cells = [...row.cells];
    cells[source.priceColumn] = previousPrice;
    const rollback = { ...row, cells };
    const text = csvRow(rollback);
    bytes += menaCsvEncoder.encode(text).byteLength;
    if (bytes >= maxBytes) return null;
    rows.push(rollback);
    rowText.push(text);
  }
  return verifyCsv(menaCatalogFilenames.rollback, header, headerText, rows, rowText);
}

export function preflightMenaCatalog(
  input: MenaCatalogInput, onProgress?: (progress: MenaCatalogProgress) => void,
): MenaCatalogResult {
  return runMenaCatalogPreflight(input, onProgress).result;
}

export function runMenaCatalogPreflight(
  input: MenaCatalogInput, onProgress?: (progress: MenaCatalogProgress) => void, edits?: CatalogCellEdits, diagnosticLimit?: number,
): { result: MenaCatalogResult; current: CatalogScan; previous?: CatalogScan } {
  const { source, baseline, preset, strict = false, maxChunkBytes = defaultMenaChunkBytes,
    maxRowsPerChunk = Number.MAX_SAFE_INTEGER } = input;
  const current = scanMenaCatalog(source, preset, 'current', onProgress, edits, diagnosticLimit);
  const previous = baseline && scanMenaCatalog(baseline, preset, 'baseline');
  const compared = previous && comparePrices(current, previous);
  const optionsValid = [maxChunkBytes, maxRowsPerChunk].every(value => Number.isSafeInteger(value) && value > 0);
  if (!optionsValid) current.add({ severity: 'BLOCKER', code: 'invalid-limits', column: '(file)',
    message: 'Set a positive whole-number byte limit and, if supplied, a positive whole-number row limit.' });
  if (current.header && !(source.bytes[0] === 0xef && source.bytes[1] === 0xbb && source.bytes[2] === 0xbf)) {
    current.add({ severity: 'SAFE_AUTO_FIX', code: 'add-utf8-bom', column: '(file)', message: 'Added a UTF-8 BOM to preserve Arabic text in spreadsheet programs.' });
  }

  const count = (severity: keyof CatalogScan['counts']) => current.counts[severity] + (previous?.counts[severity] ?? 0);
  const readyRows = current.rows.filter(isClean);
  const held = count('BLOCKER') > 0 || (strict && count('REVIEW_REQUIRED') > 0) || readyRows.length === 0;
  const parts = held ? [] : splitParts(current, readyRows, maxChunkBytes, maxRowsPerChunk, preset);
  const exportedRows = parts.reduce((sum, part) => sum + part.rowCount, 0);
  const cleanRows = current.rows.filter(isClean);
  const withheldRows = current.rowCount - exportedRows;
  const status = exportedRows === 0 ? 'blocked' : withheldRows > 0 ? 'partial' : 'ready';
  let rollback: MenaCatalogCsv | null = null;
  let rollbackStatus: MenaCatalogResult['rollbackStatus'] = baseline ? 'held' : 'no-baseline';
  if (exportedRows > 0 && compared) {
    if (compared.previousPrices.size === 0) rollbackStatus = 'no-verified-price-changes';
    else {
      rollback = buildRollback(current, compared.previousPrices, maxChunkBytes, maxRowsPerChunk);
      rollbackStatus = rollback ? 'available' : 'over-limit';
    }
  }

  const greenRows = new Set(status === 'blocked' ? [] : readyRows.map(({ record }) => record.line));
  const diagnostics = [...current.diagnostics, ...(previous?.diagnostics ?? [])]
    .sort((left, right) => menaSeverityOrder.indexOf(left.severity) - menaSeverityOrder.indexOf(right.severity))
    .map(diagnostic => diagnostic.severity === 'SAFE_AUTO_FIX' ? { ...diagnostic, applied: exportedRows > 0 &&
      (diagnostic.code === 'add-utf8-bom' || diagnostic.code === 'split-catalog' || greenRows.has(diagnostic.rowNumber)) } : diagnostic);
  const blockers = count('BLOCKER');
  const reviewRequired = count('REVIEW_REQUIRED');
  const safeAutoFixes = count('SAFE_AUTO_FIX');
  const untouchedRows = cleanRows.filter(row => row.cells === row.record.cells).length;
  const applied = new Map<string, number>();
  if (exportedRows > 0) {
    for (const fixes of [current.fileFixes, ...readyRows.map(row => row.safeFixes)]) {
      if (fixes) for (const [code, count] of fixes) applied.set(code, (applied.get(code) ?? 0) + count);
    }
  }
  const labels = { BLOCKER: 'blocker', REVIEW_REQUIRED: 'review-required', SAFE_AUTO_FIX: 'safe-auto-fix' } as const;
  const categories: DiagnosticCategory[] = [];
  for (const [sourceRole, scan] of [['current', current], ['baseline', previous]] as const) {
    if (!scan) continue;
    for (const severity of menaSeverityOrder) {
      for (const [code, before] of scan.categoryCounts[severity]) {
        const fixed = sourceRole === 'current' && severity === 'SAFE_AUTO_FIX' ? applied.get(code) ?? 0 : 0;
        categories.push({ code, category: labels[severity], sourceRole, before, applied: fixed, remaining: before - fixed });
      }
    }
  }
  const result: MenaCatalogResult = {
    status, parts, rollback, rollbackStatus, diagnostics, factCheck: compared?.factCheck ?? null,
    diagnosticSummary: {
      filename: source.filename, preset, categories,
      rows: {
        sourceRows: current.rowCountKnown ? current.rowCount : null,
        reviewedRows: current.rows.length,
        unreviewedRows: current.rowCountKnown ? current.rowCount - current.rows.length : null,
        blockedRows: current.rows.filter(row => row.blocked).length,
        needsReviewRows: current.rows.filter(row => row.review && !row.blocked).length,
        healthyUnchangedRows: untouchedRows,
        healthyUnchangedExportedRows: exportedRows ? untouchedRows : 0,
        exportedRows, removedRows: 0,
        withheldRows: current.rowCountKnown ? withheldRows : null,
      },
    },
    summary: {
      rows: current.rowCount, cleanRows: cleanRows.length, untouchedRows,
      exportedRows, withheldRows, blockers, reviewRequired, safeAutoFixes,
      omittedDiagnostics: blockers + reviewRequired + safeAutoFixes - diagnostics.length,
    },
  };
  onProgress?.({ rowsParsed: current.rowCount, percent: 100 });
  return { result, current, previous };
}
