import { sha256 } from '../audit/custody';
import { decodeCsv, parseCsv, serializeCsv } from '../csv';
import { suggestSupplierColumn } from '../supplier-mapper/headers';
import { listSupplierMapperWorksheets, readSupplierMapperSource } from '../supplier-mapper/source';

export const mergeAlignments = ['union', 'intersection'] as const;
export const mergeDuplicatePolicies = ['flag-conflict', 'keep-first', 'keep-last'] as const;
export const mergeFilenames = { csv: 'merged-files.csv', audit: 'merge-files-audit.json', custody: 'custody-manifest.json' } as const;
export { listSupplierMapperWorksheets as listMergeWorksheets };

export interface MergeSource {
  filename: string;
  bytes: Uint8Array;
  worksheet?: string;
}

export interface MergeOptions {
  alignment?: typeof mergeAlignments[number];
  duplicatePolicy?: typeof mergeDuplicatePolicies[number];
  includeSourceFile?: boolean;
}

interface SourceLine {
  sourceIndex: number;
  line: number;
}

interface MergeDiagnostic {
  code: string;
  sourceIndex?: number;
  line: number;
  column: string;
  message: string;
}

interface DuplicateGroup {
  sku: string;
  contenders: SourceLine[];
  conflictingColumns: string[];
  winner: SourceLine | null;
}

interface MergeSheetSummary {
  sourceIndex: number;
  filename: string;
  worksheet: string | null;
  headerLine: number;
  rowCount: number;
  omittedHeaders: string[];
}

export interface MergeResult {
  status: 'ready' | 'blocked';
  options: Required<MergeOptions>;
  headers: string[];
  counts: { inputRows: number; outputRows: number; duplicateRows: number; removedRows: number };
  diagnostics: MergeDiagnostic[];
  duplicates: DuplicateGroup[];
  sources: MergeSheetSummary[];
  rowSources: SourceLine[];
  output: { filename: string; bytes: Uint8Array } | null;
}

const encoder = new TextEncoder();
const skuHeader = 'SKU';
const skuKey = 'sku';
const provenance = '_source_file';
const maxOutputCells = 2_000_000;

function parseSource(source: MergeSource, sourceIndex: number, options: Required<MergeOptions>, diagnostics: MergeDiagnostic[]) {
  const add = (diagnostic: Omit<MergeDiagnostic, 'sourceIndex'>) => diagnostics.push({ sourceIndex, ...diagnostic });
  const sheet = readSupplierMapperSource(source, ({ code, line, column, message }) => add({ code, line, column, message }));
  const { headers, rows, headerLine } = sheet;
  const columns = new Map<string, { label: string; index: number }>();
  for (const [index, header] of headers.entries()) {
    const match = suggestSupplierColumn('shopify-products', header, index + 1);
    const key = match.field === 'sku' ? skuKey : header.trim().toLowerCase();
    const location = { line: headerLine, column: header || `Column ${index + 1}` };
    if (!key) {
      add({ ...location, code: 'missing-header', message: 'Add a name for every source column.' });
    } else if (columns.has(key)) {
      add({ ...location, code: 'ambiguous-header', message: 'Use only one source header for each aligned column, including the SKU.' });
    } else if (options.includeSourceFile && key === provenance) {
      add({ ...location, code: 'provenance-header-conflict', message: 'Rename the existing _source_file column or turn off the provenance column.' });
    } else {
      columns.set(key, { label: key === skuKey ? skuHeader : header, index });
    }
  }
  if (!columns.has(skuKey)) {
    add({ line: headerLine, column: skuHeader, code: 'missing-sku-header', message: 'Provide one recognized SKU header such as SKU, Variant SKU or Item Code.' });
  }
  if (headers.length && !rows.length) {
    add({ line: headerLine, column: '(file)', code: 'missing-rows', message: 'Provide at least one data record in each selected sheet.' });
  }
  return { ...sheet, source, sourceIndex, columns, add };
}

type ParsedSheet = ReturnType<typeof parseSource>;

function mergeParsedSheets(sheets: readonly ParsedSheet[], result: MergeResult) {
  const { options, counts, diagnostics } = result;
  const headerMap = new Map<string, string>();
  for (const { columns } of sheets) {
    for (const [key, { label }] of columns) {
      if (!headerMap.has(key) && (options.alignment === 'union' || sheets.every(sheet => sheet.columns.has(key)))) {
        headerMap.set(key, label);
      }
    }
  }
  const alignedKeys = [...headerMap.keys()];
  const alignedHeaders = [...headerMap.values()];
  result.headers = options.includeSourceFile ? [...alignedHeaders, provenance] : alignedHeaders;
  result.sources = sheets.map(({ sourceIndex, source, worksheet, headerLine, rows, headers, columns }) => ({
    sourceIndex, filename: source.filename, worksheet, headerLine, rowCount: rows.length,
    omittedHeaders: [...columns].flatMap(([key, { index }]) => headerMap.has(key) ? [] : [headers[index]]),
  }));
  counts.inputRows = sheets.reduce((sum, { rows }) => sum + rows.length, 0);
  if (diagnostics.length) return;
  if (counts.inputRows * result.headers.length > maxOutputCells) {
    diagnostics.push({ code: 'output-cell-limit', line: 1, column: '(file)',
      message: 'The aligned table exceeds 2,000,000 cells. Use fewer input rows or columns in this merge.' });
    return;
  }

  const bySku = new Map<string, { from: SourceLine; cells: string[] }>();
  const repeated = new Map<string, { first: string[]; contenders: SourceLine[]; conflicts: Set<string> }>();
  for (const { columns, sourceIndex, rows, headers, add } of sheets) {
    const positions = alignedKeys.map(key => columns.get(key)?.index);
    const skuColumn = columns.get(skuKey)!.index;
    for (const row of rows) {
      const skuCell = row.cells[skuColumn];
      const sku = skuCell?.value ?? '';
      const location = { line: row.line, column: headers[skuColumn] };
      const unsafeCell = row.cells.findIndex((cell, index) => cell && (index >= headers.length ||
        cell.kind === 'formula' || cell.kind === 'unsupported' || cell.value?.includes('\0')));
      if (unsafeCell >= 0) {
        add({ ...location, column: headers[unsafeCell] ?? `Column ${unsafeCell + 1}`, code: 'unsafe-source-cell',
          message: 'Resolve formula cells, unsupported values or cells beyond the header before merging.' });
        continue;
      }
      if (!sku.trim() || skuCell?.kind !== 'text') {
        add({ ...location, code: 'invalid-sku', message: 'Provide the full SKU as text, including its original leading zeros.' });
        continue;
      }
      const from = { sourceIndex, line: row.line };
      const cells = positions.map(index => index === undefined ? '' : row.cells[index]?.value ?? '');
      const previous = bySku.get(sku);
      if (!previous) {
        bySku.set(sku, { from, cells });
        continue;
      }
      const group = repeated.get(sku) ?? { first: previous.cells, contenders: [previous.from], conflicts: new Set<string>() };
      group.contenders.push(from);
      cells.forEach((cell, index) => { if (cell !== group.first[index]) group.conflicts.add(alignedHeaders[index]); });
      repeated.set(sku, group);
      if (options.duplicatePolicy === 'keep-last') bySku.set(sku, { from, cells });
      counts.duplicateRows++;
    }
  }

  for (const [sku, group] of repeated) {
    const conflict = group.conflicts.size > 0 && options.duplicatePolicy === 'flag-conflict';
    result.duplicates.push({ sku, contenders: group.contenders,
      conflictingColumns: alignedHeaders.filter(header => group.conflicts.has(header)), winner: conflict ? null : bySku.get(sku)!.from });
    if (conflict) {
      diagnostics.push({ ...group.contenders[0], code: 'duplicate-sku-conflict', column: skuHeader,
        message: 'Repeated SKU values have different data in aligned columns. Review the contenders before choosing a duplicate policy.' });
    }
  }
  if (diagnostics.length) return;

  const picked = [...bySku.values()];
  const rows = picked.map(({ from, cells }) => options.includeSourceFile ? [...cells, sheets[from.sourceIndex - 1].source.filename] : cells);
  const output = encoder.encode('\uFEFF' + serializeCsv(result.headers, rows, 'merge-files'));
  const parsed = parseCsv(decodeCsv(output).text).records;
  if (parsed.length !== rows.length + 1 || parsed.some(({ cells, parseError }, index) => {
    const expected = index === 0 ? result.headers : rows[index - 1];
    return parseError || cells.length !== expected.length || cells.some((cell, position) => cell !== expected[position]);
  })) {
    diagnostics.push({ code: 'roundtrip-failed', line: 1, column: '(file)', message: 'The generated CSV did not preserve the aligned records.' });
    return;
  }
  counts.outputRows = rows.length;
  counts.removedRows = counts.duplicateRows;
  result.rowSources = picked.map(({ from }) => from);
  result.output = { filename: mergeFilenames.csv, bytes: output };
  result.status = 'ready';
}

export function mergeMultiFiles(sources: readonly MergeSource[], options: MergeOptions = {}): MergeResult {
  const settings: Required<MergeOptions> = { alignment: options.alignment ?? 'union',
    duplicatePolicy: options.duplicatePolicy ?? 'flag-conflict', includeSourceFile: options.includeSourceFile ?? false };
  const result: MergeResult = { status: 'blocked', options: settings, headers: [], diagnostics: [], duplicates: [], sources: [], rowSources: [],
    counts: { inputRows: 0, outputRows: 0, duplicateRows: 0, removedRows: 0 }, output: null };
  if (sources.length < 2 || sources.length > 10) {
    result.diagnostics.push({ code: 'source-count', line: 1, column: '(file)', message: 'Choose 2 to 10 CSV files or selected XLSX sheets.' });
    return result;
  }
  mergeParsedSheets(sources.map((source, index) => parseSource(source, index + 1, settings, result.diagnostics)), result);
  return result;
}

async function mergeCustody(sources: readonly MergeSource[], output: MergeResult['output']) {
  const [inputs, csv] = await Promise.all([
    Promise.all(sources.map(async ({ filename, worksheet, bytes }, index) => ({
      sourceIndex: index + 1, filename, worksheet: worksheet ?? null, byteLength: bytes.byteLength, sha256: await sha256(bytes),
    }))),
    output && sha256(output.bytes).then(sha256 => ({ filename: output.filename, byteLength: output.bytes.byteLength, sha256 })),
  ]);
  return { inputs, outputs: csv ? [csv] : [] };
}

function serializeMergeAudit({ output: _, ...report }: MergeResult, custody: Awaited<ReturnType<typeof mergeCustody>>): string {
  return JSON.stringify({ version: 1, ...report, custody }, null, 2) + '\n';
}

export async function createMergeAudit(sources: readonly MergeSource[], result: MergeResult): Promise<string> {
  return serializeMergeAudit(result, await mergeCustody(sources, result.output));
}

export async function createMergeEvidence(sources: readonly MergeSource[], result: MergeResult): Promise<{ audit: string; custodyManifest: string }> {
  const custody = await mergeCustody(sources, result.output);
  const audit = serializeMergeAudit(result, custody);
  const auditBytes = encoder.encode(audit);
  const inputs = custody.inputs.map(({ sourceIndex, ...file }) => ({ role: `source-${sourceIndex}`, ...file }));
  const outputs = [...custody.outputs.map(file => ({ role: 'merged-csv', ...file })),
    { role: 'audit-json', filename: mergeFilenames.audit, byteLength: auditBytes.byteLength, sha256: await sha256(auditBytes) }];
  const custodyManifest = JSON.stringify({ version: 1, mode: 'merge-files', exitCode: result.status === 'ready' ? 0 : 2, inputs, outputs }, null, 2) + '\n';
  return { audit, custodyManifest };
}
