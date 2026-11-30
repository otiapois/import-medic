import { sha256 } from '../audit/custody';
import { decodeCsv, hasMalformedCsvQuotes, parseCsv, serializeCsvRecords } from '../csv';
import { Journal } from '../journal';
import { maxMenaCatalogSourceBytes, maxMenaCatalogSourceRows } from '../mena-catalog/source';
import { QUICKBOOKS_3COL, QUICKBOOKS_4COL, quickBooksAliases, repairQuickBooks, stripBankStatement } from '../profiles/quickbooks-bank';
import { expectedPaymentNet } from '../repair/reconciliation';
import { canonicalHeader, columnIndex, headerAliases, readTable, type Table } from '../table';
import type { CreditDebitConvention, DateOrder, QuickBooksLayout, RepairIssue, RepairResult } from '../types';
import { formatMinorUnits, isKnownCurrency, normalizeAmount, readMinorUnits, reviewAmountSymbols } from '../values';

export const qboAuditFilename = 'qbo-preflight-audit.json';
export const qboMaxChunkRows = 1_000;
export const qboMaxChunkBytes = 350_000;

export interface QboPreflightInput {
  filename: string;
  bytes: Uint8Array;
  dateOrder?: DateOrder;
  layout?: QuickBooksLayout;
  creditDebitConvention?: CreditDebitConvention;
}

interface QboDiagnostic {
  code: string;
  line: number;
  column: string;
  message: string;
  value?: string;
  relatedLines?: readonly number[];
}

interface QboChunk {
  filename: string;
  bytes: Uint8Array;
  rowCount: number;
  sourceLines: number[];
}

export interface QboPreflightResult {
  status: 'ready' | 'blocked';
  headers: string[];
  rowCount: number;
  outputDateOrder: Exclude<DateOrder, 'auto'>;
  diagnostics: QboDiagnostic[];
  chunks: QboChunk[];
  duplicateTransactions?: RepairResult['duplicateTransactions'];
  balanceChain?: RepairResult['balanceChain'];
  taxReconciliation?: RepairResult['taxReconciliation'];
  currencySplit?: RepairResult['currencySplit'];
  removedRows: RepairResult['removedRows'];
  changes: RepairResult['changes'];
}

const encoder = new TextEncoder();
const bankPlatform = 'quickbooks-bank';
const payoutAliases = new Map([...quickBooksAliases, ...headerAliases({
  Date: ['Payout Date', 'Bank Date', '*Date'],
  Description: ['Payout Description', '*Description'],
  Amount: ['Net Payout Amount', 'Net Payout', 'Payout Amount', '*Amount'],
})]);
const payoutId = headerAliases({ Description: ['Payout ID', 'Payout Reference', 'Payout ID/Reference'] });
const journalIdHeaders = new Set(['journal no', 'journal number', 'journal entry no', 'journal entry number', 'journal entry id', 'journal entry']);
const payoutAmountHeaders = new Set(['net payout amount', 'net payout', 'payout amount']);
const payoutGrossHeaders = new Set(['gross', 'gross amount']);
const payoutFeeHeaders = new Set(['fee', 'fee amount', 'fees']);

function isJournal(headers: readonly string[]): boolean {
  const normalized = headers.map(header => header.trim().toLowerCase().replace(/[\s_#.-]+/g, ' ').trim());
  const canonical = headers.map(header => canonicalHeader(header, quickBooksAliases));
  return normalized.some(header => journalIdHeaders.has(header)) ||
    (normalized.includes('account name') && canonical.includes('Credit') && canonical.includes('Debit'));
}

function toDiagnostic(issue: RepairIssue): QboDiagnostic {
  return { code: issue.code, line: issue.row, column: issue.column, message: issue.message, value: issue.rawValue,
    ...(issue.relatedLines && { relatedLines: issue.relatedLines }) };
}

function auditPayoutTotals(table: Table, journal: Journal, diagnostics: QboDiagnostic[]): void {
  const headers = table.sourceHeaders.map(header => header.trim().toLowerCase());
  const find = (options: ReadonlySet<string>) => headers.flatMap((header, index) => options.has(header) ? [index] : []);
  const [net, gross, fee] = [find(payoutAmountHeaders), find(payoutGrossHeaders), find(payoutFeeHeaders)];
  if (!net.length || !gross.length || !fee.length) return;
  if (net.length !== 1 || gross.length !== 1 || fee.length !== 1) {
    diagnostics.push({ code: 'ambiguous-payout-total', line: table.headerLine, column: '(header)',
      message: 'Use one gross, fee, and net payout amount header to verify payout totals.' });
    return;
  }
  const currencyColumn = columnIndex(table, 'Currency');
  const positions = [gross[0], fee[0], net[0]];
  const rows = table.rows.filter(row => !row.invalid);
  if (currencyColumn === undefined) reviewAmountSymbols(rows, positions.map(index => ({ index, name: table.sourceHeaders[index] })), journal);
  for (const { source, cells } of rows) {
    const currency = currencyColumn === undefined ? undefined : cells[currencyColumn].trim().toUpperCase();
    if (currency !== undefined && !isKnownCurrency(currency)) continue; // The bank profile cites this currency separately.
    const amounts = positions.map(position => readMinorUnits(normalizeAmount(cells[position], currency), 2));
    const invalidPosition = amounts.findIndex(amount => amount === undefined);
    if (invalidPosition >= 0) {
      const column = positions[invalidPosition];
      diagnostics.push({ code: 'unverifiable-payout-total', line: source.line, column: table.sourceHeaders[column], value: cells[column],
        message: 'Provide gross, fee, and net payout amounts in exact cents to verify the settlement.' });
      continue;
    }
    const [grossCents, feeCents, netCents] = amounts as bigint[];
    const expected = expectedPaymentNet(formatMinorUnits(grossCents, 2), formatMinorUnits(feeCents < 0n ? -feeCents : feeCents, 2),
      formatMinorUnits(netCents, 2), 'deduction');
    if (expected !== undefined) {
      diagnostics.push({ code: 'payout-total-mismatch', line: source.line, column: table.sourceHeaders[net[0]], value: cells[net[0]],
        message: `Gross minus the fee deduction is ${expected}. The net payout is ${formatMinorUnits(netCents, 2)}.` });
    }
  }
}

function planChunks(headers: string[], rows: readonly { source: { line: number }; after: string[] }[], diagnostics: QboDiagnostic[]): QboChunk[] {
  const header = serializeCsvRecords([headers], bankPlatform);
  const headerBytes = encoder.encode(header).byteLength;
  let records = [header];
  let sourceLines: number[] = [];
  let byteLength = headerBytes;
  const chunks: QboChunk[] = [];
  const flush = () => {
    if (!sourceLines.length) return;
    const filename = `qbo-preflight-${String(chunks.length + 1).padStart(3, '0')}.csv`;
    chunks.push({ filename, bytes: encoder.encode(records.join('\r\n')), rowCount: sourceLines.length, sourceLines });
    records = [header];
    sourceLines = [];
    byteLength = headerBytes;
  };
  for (const { source: { line }, after } of rows) {
    const record = serializeCsvRecords([after], bankPlatform);
    const addedBytes = encoder.encode(record).byteLength + 2;
    if (headerBytes + addedBytes > qboMaxChunkBytes) {
      diagnostics.push({ code: 'qbo-record-too-large', line, column: '(record)',
        message: 'This transaction and its header exceed 350,000 UTF-8 bytes. Review this source record before importing.' });
      return [];
    }
    if (sourceLines.length === qboMaxChunkRows || byteLength + addedBytes > qboMaxChunkBytes) flush();
    records.push(record);
    sourceLines.push(line);
    byteLength += addedBytes;
  }
  flush();
  return chunks;
}

export function preflightQbo(input: QboPreflightInput): QboPreflightResult {
  const { filename, bytes, dateOrder = 'auto', layout = '3col', creditDebitConvention = 'auto' } = input;
  const headers = [...(layout === '4col' ? QUICKBOOKS_4COL : QUICKBOOKS_3COL)];
  const journal = new Journal(bankPlatform, true);
  const diagnostics: QboDiagnostic[] = [];
  const result: QboPreflightResult = { status: 'blocked', headers, rowCount: 0, diagnostics, chunks: [],
    outputDateOrder: dateOrder === 'DMY' ? 'DMY' : 'MDY', removedRows: journal.removedRows, changes: journal.changes };
  if (!/\.csv$/i.test(filename) || bytes.byteLength > maxMenaCatalogSourceBytes) {
    diagnostics.push({ code: 'invalid-source-file', line: 1, column: '(file)', message: 'Use a bank or payout CSV of at most 25,000,000 bytes.' });
    return result;
  }
  const { text, encoding } = decodeCsv(bytes);
  if (encoding === 'unknown' || text.startsWith('\uFEFF')) {
    diagnostics.push({ code: 'invalid-encoding', line: 1, column: '(file)', message: 'Save the source as a valid CSV with at most one byte order mark.' });
    return result;
  }
  let lineBreaks = 0;
  let commas = 0;
  for (const [separator] of text.matchAll(/\r\n|[\r\n,]/g)) {
    if (separator === ',' ? ++commas > 2_000_000 : ++lineBreaks > 250_000) {
      diagnostics.push({ code: 'source-complexity-limit', line: 1, column: '(file)',
        message: 'Use a CSV with at most 250,000 line breaks and 2,000,000 comma characters.' });
      return result;
    }
  }
  const { records } = parseCsv(text);
  for (const record of records) {
    if (record.parseError || hasMalformedCsvQuotes(record, ',')) {
      record.parseError ??= 'A cell contains a quote outside CSV quoting.';
      diagnostics.push({ code: 'csv-parse-error', line: record.line, column: '(record)', message: record.parseError });
    }
  }
  const body = stripBankStatement(records, journal);
  const head = body.find(record => record.parseError || record.raw.trim() !== '');
  if (head && !head.parseError && isJournal(head.cells)) {
    diagnostics.push({ code: 'qbo-journal-source', line: head.line, column: '(header)',
      message: 'This header identifies a journal entry file. Use QuickBooks Online’s journal entry import with the account and journal-number columns.' });
    result.rowCount = body.filter(record => record.line > head.line && record.raw.trim() !== '').length;
    return result;
  }
  const hasDescription = head?.cells.some(header => canonicalHeader(header, payoutAliases) === 'Description');
  const aliases = hasDescription ? payoutAliases : new Map([...payoutAliases, ...payoutId]);
  const table = readTable(body, aliases, journal, [], { fixWindowsPunctuation: false, keepDelimitedEmptyRows: true });
  result.rowCount = table.rows.length;
  if (table.rows.length > maxMenaCatalogSourceRows || table.rows.length === 0) {
    diagnostics.push({ code: 'source-row-count', line: table.headerLine, column: '(file)',
      message: 'Provide at least one and no more than 100,000 transaction records.' });
  }
  if (head && !head.parseError && table.rows.length > 0 && table.rows.length <= maxMenaCatalogSourceRows && !journal.blockedLines.has(table.headerLine)) {
    repairQuickBooks(table, journal, { dateOrder, qboLayout: layout, qboCreditDebit: creditDebitConvention }, true);
    auditPayoutTotals(table, journal, diagnostics);
  }
  for (const issue of journal.issues) {
    if (!issue.autoFixed) diagnostics.push(toDiagnostic(issue));
  }
  Object.assign(result, { duplicateTransactions: journal.duplicateTransactions, balanceChain: journal.balanceChain,
    taxReconciliation: journal.taxReconciliation, currencySplit: journal.currencySplit });
  if (diagnostics.length) return result;

  const chunks = planChunks(headers, table.rows, diagnostics);
  let checkedRows = 0;
  for (const chunk of chunks) {
    const outputRecords = parseCsv(decodeCsv(chunk.bytes).text).records;
    const check = new Journal(bankPlatform, true);
    const outgoing = readTable(outputRecords, quickBooksAliases, check, [], { fixWindowsPunctuation: false });
    repairQuickBooks(outgoing, check, { dateOrder: result.outputDateOrder, qboLayout: layout, qboCreditDebit: 'intuit' }, true);
    const sameRow = (cells: string[], expected: string[]) => cells.length === expected.length && cells.every((cell, index) => cell === expected[index]);
    if (check.issues.some(issue => !issue.autoFixed) || !sameRow(outgoing.sourceHeaders, headers) || outgoing.rows.length !== chunk.rowCount ||
        outgoing.rows.some(({ source, after }, index) => source.parseError || !sameRow(source.cells, table.rows[checkedRows + index].after) ||
          !sameRow(source.cells, after))) {
      diagnostics.push({ code: 'roundtrip-failed', line: chunk.sourceLines[0], column: '(file)',
        message: 'The generated bank CSV did not preserve the original transaction projection.' });
      return result;
    }
    checkedRows += chunk.rowCount;
  }
  if (diagnostics.length) return result;
  result.chunks = chunks;
  result.status = 'ready';
  return result;
}

export async function createQboAudit(input: QboPreflightInput, result: QboPreflightResult): Promise<string> {
  const { chunks, ...report } = result;
  const [sourceSha256, outputs] = await Promise.all([sha256(input.bytes), Promise.all(chunks.map(async ({ bytes, ...chunk }) =>
    ({ ...chunk, byteLength: bytes.byteLength, sha256: await sha256(bytes) })))]);
  return JSON.stringify({ version: 1, ...report, options: { dateOrder: input.dateOrder ?? 'auto', layout: input.layout ?? '3col',
    creditDebitConvention: input.creditDebitConvention ?? 'auto' }, limits: { rows: qboMaxChunkRows, bytes: qboMaxChunkBytes },
    custody: { source: { filename: input.filename, byteLength: input.bytes.byteLength, sha256: sourceSha256 }, outputs } }, null, 2) + '\n';
}
