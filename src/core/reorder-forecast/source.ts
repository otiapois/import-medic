import { decodeCsv, hasMalformedCsvQuotes, parseCsv } from '../csv';
import { guardSpreadsheetCell } from '../formula-guard';
import { exactSku, literalNumber, quantity } from '../purchase-order/source';
import { mappingLabel } from '../shopify-price-diff/mapping';
import { addLine } from '../shopify-price-diff/source';
import type { SourceCell, SourceRow } from '../shopify-price-diff/types';
import { openWorkbook } from '../xlsx';
import type {
  ReorderForecastAvailabilityBasis, ReorderForecastIssue, ReorderForecastSource, ReorderForecastSupplier,
} from './types';

type InputRole = 'velocity' | 'supplier';
interface Identity {
  sku: string;
  location: string | null;
  line: number;
}
interface Table {
  rows: SourceRow[];
  header: SourceRow | undefined;
  worksheetNames: string[];
  selectedWorksheet: string | null;
}
type IssueDetails = Omit<ReorderForecastIssue, 'source' | 'code' | 'message'>;
type AddIssue = (code: string, message: string, details?: IssueDetails) => void;

const issueFor = (issues: ReorderForecastIssue[], source: InputRole): AddIssue =>
  (code, message, details) => { issues.push({ source, code, message, ...details }); };

export const forecastKey = (sku: string, location: string | null) => JSON.stringify([sku, location]);

function readTable({ filename, bytes, sheetName }: ReorderForecastSupplier, source: InputRole, issue: AddIssue): Table {
  const workbookInput = source === 'supplier' && /\.xlsx$/i.test(filename);
  const worksheetNames: string[] = [];
  const empty: Table = { rows: [], header: undefined, worksheetNames, selectedWorksheet: null };
  if (workbookInput) {
    try {
      const workbook = openWorkbook(bytes);
      worksheetNames.push(...workbook.sheetNames);
      if (sheetName === undefined || !worksheetNames.includes(sheetName)) {
        issue('supplier-worksheet-required', 'Choose the exact name of a visible supplier worksheet.',
          sheetName === undefined ? undefined : { value: sheetName });
        return empty;
      }
      const [header, ...rows] = workbook.readSheets(sheetName)[0].rows;
      for (const { line, cells } of rows) {
        if (header && cells.slice(header.cells.length).some(cell => cell.kind !== 'missing' && (cell.value !== '' || cell.kind !== 'text'))) {
          issue('row-width', 'This worksheet row contains data outside the header columns.', { line });
        }
      }
      return { header, rows, worksheetNames, selectedWorksheet: sheetName };
    } catch (error) {
      if (error instanceof Error && error.message === 'external-xlsx-relationship') {
        issue('external-xlsx-relationship', 'Save a local values-only workbook without external relationships.');
      } else issue('invalid-xlsx', 'The workbook is malformed, unsupported, or exceeds the workbook limits.');
      return empty;
    }
  }
  if (!/\.csv$/i.test(filename)) {
    issue('unsupported-file', source === 'velocity' ? 'Choose a sales velocity CSV.' : 'Choose a supplier CSV or XLSX workbook.');
    return empty;
  }
  if (sheetName !== undefined) {
    issue('supplier-worksheet-invalid', 'Choose a worksheet only for a supplier XLSX workbook.', { value: sheetName });
    return empty;
  }
  const { text, encoding } = decodeCsv(bytes, { retainNulls: true });
  if (encoding === 'unknown') {
    issue('invalid-encoding', 'Save this file in a supported CSV encoding.');
    return empty;
  }
  const records = parseCsv(text).records.filter(record => record.raw !== '' || record.parseError);
  const width = records[0]?.cells.length;
  const [header, ...rows] = records.map(record => {
    const { line, cells, raw, parseError } = record;
    if (parseError || hasMalformedCsvQuotes(record, ',')) {
      issue('invalid-csv', parseError ?? 'This record contains malformed CSV quoting.', { line, value: raw });
    } else if (raw.includes('\0')) {
      issue('invalid-csv', 'This record contains a NUL character.', { line, value: raw });
    } else if (cells.length !== width) {
      issue('row-width', `Expected ${width} cells, found ${cells.length}.`, { line, value: raw });
    }
    return { line, cells: cells.map(value => ({ value, kind: 'text' as const })) };
  });
  return { header, rows, worksheetNames, selectedWorksheet: null };
}

function selectColumns(table: Table, issue: AddIssue) {
  const positions = new Map<string, number[]>();
  if (!table.header) issue('missing-header', 'Provide a header row.');
  else {
    const { line, cells } = table.header;
    for (const [index, cell] of Array.from(cells).entries()) {
      const value = cell?.value ?? '';
      const key = mappingLabel(value);
      if (cell?.kind !== 'text' || key === '' || value.includes('\0')) {
        issue('invalid-header', `Column ${index + 1} requires a text header.`, { line, value });
      } else addLine(positions, key, index);
    }
    if (!table.rows.length) issue('missing-records', 'Provide at least one data row.', { line });
  }
  return (label: string, required = false, alias?: string) => {
    const matches = [...(positions.get(mappingLabel(label)) ?? []), ...(alias ? positions.get(mappingLabel(alias)) ?? [] : [])];
    if (matches.length === 1) return matches[0];
    if (table.header && (required || matches.length > 1)) {
      const column = alias ? `${label} or ${alias}` : label;
      issue(matches.length ? 'ambiguous-column' : 'missing-column',
        matches.length ? `Keep one unambiguous ${column} column.` : `Provide the ${column} column.`,
        { line: table.header.line, column });
    }
    return -1;
  };
}

function readRows<T>(table: Table, keyColumns: { sku: number; location: number }, issue: AddIssue,
  parse: (row: SourceRow, identity: Identity) => T | null): T[] {
  const rows: T[] = [];
  const keys = new Map<string, { identity: Identity; lines: number[] }>();
  const header = table.header!.cells;
  for (const row of table.rows) {
    const { line, cells } = row;
    const skuCell = cells[keyColumns.sku];
    const locationCell = cells[keyColumns.location];
    const location = locationCell?.value || null;
    let valid = true;
    if (!exactSku(skuCell)) {
      issue('invalid-sku', 'Use an exact, nonblank SKU stored as text without scientific notation.',
        { line, column: header[keyColumns.sku].value!, value: skuCell?.value ?? '' });
      valid = false;
    }
    if (locationCell && locationCell.kind !== 'missing' &&
        (locationCell.kind !== 'text' || (location !== null && (location.trim() === '' || location.includes('\0'))))) {
      issue('invalid-location', 'Enter an exact location as text, or leave it empty for an unspecified location.',
        { line, column: header[keyColumns.location].value!, value: locationCell.value ?? '' });
      valid = false;
    }
    const sku = skuCell?.value ?? '';
    if (sku !== '' && guardSpreadsheetCell(sku) !== sku) {
      issue('unsafe-identifier', 'Spreadsheet formula-like SKUs cannot be exported with their exact identity.',
        { line, sku, location, column: header[keyColumns.sku].value!, value: sku });
      valid = false;
    }
    if (location !== null && guardSpreadsheetCell(location) !== location) {
      issue('unsafe-identifier', 'Spreadsheet formula-like locations cannot be exported with their exact identity.',
        { line, sku, location, column: header[keyColumns.location].value!, value: location });
      valid = false;
    }
    const identity = { line, sku, location };
    if (valid) {
      const key = forecastKey(sku, location);
      const seen = keys.get(key);
      if (seen) seen.lines.push(line);
      else keys.set(key, { identity, lines: [line] });
    }
    const value = parse(row, identity);
    if (valid && value !== null) rows.push(value);
  }
  for (const { identity, lines } of keys.values()) if (lines.length > 1) {
    issue('duplicate-sku-location', 'This exact SKU and location occurs more than once in the source.', { ...identity, lines });
  }
  return rows;
}

function wholeNumber(row: SourceRow, identity: Identity, index: number, header: SourceRow, issue: AddIssue,
  fallback?: number, positive = false): number | null {
  const cell = row.cells[index];
  const raw = cell?.value ?? '';
  if (fallback !== undefined && (!cell || cell.kind === 'missing' || cell.kind === 'text' && raw === '')) return fallback;
  const value = literalNumber(cell) && !cell?.currency ? quantity(raw) : null;
  if (value === null || positive && value === 0) {
    issue('invalid-whole-number', positive ? 'Enter a positive whole number of days within the exact integer range.'
      : 'Enter a nonnegative whole number within the exact integer range.', { ...identity, column: header.cells[index].value!, value: raw });
    return null;
  }
  return value;
}

export function readForecastVelocity(file: ReorderForecastSource, issues: ReorderForecastIssue[]) {
  const issue = issueFor(issues, 'velocity');
  const before = issues.length;
  const table = readTable(file, 'velocity', issue);
  const select = selectColumns(table, issue);
  const sku = select('SKU', true);
  const location = select('Location');
  const available = select('Available Stock', false, 'Available');
  const units = select('Units Sold', true);
  const period = select('Period Days', true, 'Lookback Days');
  const availabilityBasis: ReorderForecastAvailabilityBasis | null = issues.length === before
    ? available === -1 ? 'assumed-zero' : 'reported'
    : null;
  const rows = availabilityBasis === null ? [] : readRows(table, { sku, location }, issue, (row, identity) => {
    const stock = wholeNumber(row, identity, available, table.header!, issue, available === -1 ? 0 : undefined);
    const unitsSold = wholeNumber(row, identity, units, table.header!, issue);
    const periodDays = wholeNumber(row, identity, period, table.header!, issue, undefined, true);
    return stock === null || unitsSold === null || periodDays === null ? null
      : { ...identity, available: stock, unitsSold, periodDays };
  });
  return { availabilityBasis, rows };
}

interface ForecastDayDefaults { safetyBufferDays: number; targetCoverDays: number }

export function readForecastSupplier(file: ReorderForecastSupplier, defaults: ForecastDayDefaults, issues: ReorderForecastIssue[]) {
  const issue = issueFor(issues, 'supplier');
  const before = issues.length;
  const table = readTable(file, 'supplier', issue);
  const select = selectColumns(table, issue);
  const sku = select('SKU', true);
  const location = select('Location');
  const lead = select('Lead Time Days', true);
  const safety = select('Safety Buffer Days');
  const target = select('Target Cover Days');
  const rows = issues.length !== before ? [] : readRows(table, { sku, location }, issue, (row, identity) => {
    const leadTimeDays = wholeNumber(row, identity, lead, table.header!, issue);
    const safetyBufferDays = wholeNumber(row, identity, safety, table.header!, issue, defaults.safetyBufferDays);
    const targetCoverDays = wholeNumber(row, identity, target, table.header!, issue, defaults.targetCoverDays);
    return leadTimeDays === null || safetyBufferDays === null || targetCoverDays === null ? null
      : { ...identity, leadTimeDays, safetyBufferDays, targetCoverDays };
  });
  return { worksheetNames: table.worksheetNames, selectedWorksheet: table.selectedWorksheet, rows };
}

export function inspectReorderForecastSupplier(file: ReorderForecastSupplier) {
  const issues: ReorderForecastIssue[] = [];
  const { worksheetNames, selectedWorksheet } = readTable(file, 'supplier', issueFor(issues, 'supplier'));
  return { worksheetNames, selectedWorksheet, issues };
}
