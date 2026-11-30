import { decodeCsv, hasMalformedCsvQuotes, parseCsv, type CsvRecord } from './csv';

export const maxEvidenceSourceBytes = 16 * 1024 * 1024;
export const maxEvidenceRows = 100_000;
export const maxEvidenceHeaders = 512;

export type TableIssueCode = 'source-byte-limit' | 'source-complexity-limit' | 'source-row-limit' |
  'invalid-encoding' | 'invalid-csv' | 'row-width' | 'missing-header' | 'duplicate-header' | 'header-column-limit';

export interface TableIssue {
  code: TableIssueCode;
  line: number | null;
  column: string | null;
  value: string | null;
  message: string;
}

export function checkEvidenceHeaders(headers: string[], line: number, add: (issue: TableIssue) => void): void {
  const used = new Set<string>();
  if (headers.length > maxEvidenceHeaders) {
    add({ code: 'header-column-limit', line, column: null, value: null, message: 'Use at most 512 header columns.' });
    return;
  }
  for (const [index, value] of headers.entries()) {
    const key = value.trim().toLowerCase();
    if (key === '') {
      add({ code: 'missing-header', line, column: `Column ${index + 1}`, value, message: 'Name every source column.' });
    } else if (used.has(key)) {
      add({ code: 'duplicate-header', line, column: value, value, message: 'Use unique source column names.' });
    }
    used.add(key);
  }
}

export function readEvidenceCsv(bytes: Uint8Array, add: (issue: TableIssue) => void) {
  const empty = { header: undefined, rows: [], records: [] };
  const fileIssue = (code: TableIssueCode, message: string) => add({ code, line: null, column: null, value: null, message });
  if (bytes.byteLength > maxEvidenceSourceBytes) {
    fileIssue('source-byte-limit', 'Use a source file of at most 16 MiB.');
    return empty;
  }
  const { text, encoding } = decodeCsv(bytes);
  if ((encoding !== 'utf-8' && encoding !== 'utf-8-bom') || text.startsWith('\uFEFF')) {
    fileIssue('invalid-encoding', 'Save the source CSV as valid UTF-8 with at most one BOM.');
    return empty;
  }
  let breaks = 0;
  let commas = 0;
  for (const [separator] of text.matchAll(/\r\n|[\r\n,]/g)) {
    if (separator === ',' ? ++commas > 2_000_000 : ++breaks > 250_000) {
      fileIssue('source-complexity-limit', 'Use at most 250,000 physical line breaks and 2,000,000 comma characters.');
      return empty;
    }
  }
  const { records } = parseCsv(text);
  const [header, ...sourceRows] = records;
  if (!header) {
    fileIssue('missing-header', 'Provide a CSV header.');
    return empty;
  }
  const rows: CsvRecord[] = sourceRows.filter(({ raw, parseError }) => raw !== '' || parseError !== undefined);
  if (rows.length > maxEvidenceRows) {
    fileIssue('source-row-limit', 'Use at most 100,000 data records.');
    return { header, rows: [], records: [] };
  }
  checkEvidenceHeaders(header.cells, header.line, add);
  for (const record of [header, ...rows]) {
    if (record.parseError || hasMalformedCsvQuotes(record, ',')) {
      add({ code: 'invalid-csv', line: record.line, column: null, value: record.raw, message: 'Fix malformed CSV quoting.' });
    } else if (record.cells.length !== header.cells.length) {
      add({ code: 'row-width', line: record.line, column: null, value: record.raw, message: 'Match the number of cells in the header.' });
    }
  }
  return { header, rows, records };
}
