import { decodeCsv, hasMalformedCsvQuotes, parseCsv, type CsvRecord } from '../csv';
import { currencyFractionDigits, isKnownCurrency, readMinorUnits } from '../values';
import type { InspectionRow, OrderRow, RefundRow, RmaIssue, RmaSource, RmaSourceEvidence, RmaSourceRole } from './types';

const orderHeaders = ['Order ID', 'SKU', 'Qty Sold', 'Paid Gross', 'Currency'];
const inspectionHeaders = ['RMA ID', 'Order ID', 'SKU', 'Returned Qty', 'Grade'];
const refundHeaders = ['Refund ID', 'Refund Amount', 'Restocking Fee', 'Currency'];
const refundLinks = ['RMA ID', 'Order ID'];
// ISO 4217 assigns no minor unit to these units of account. ICU uses its two-digit fallback.
const noMinorUnit = new Set(['XDR', 'XSU']);
const grades = ['resellable', 'damaged', 'quarantined'] as const;

function readSource(file: RmaSource, role: RmaSourceRole, required: readonly string[], issues: RmaIssue[]) {
  const { encoding, text } = decodeCsv(file.bytes);
  const records = parseCsv(text).records.filter(record => record.parseError || record.raw.trim() !== '');
  const [header, ...data] = records;
  const evidence: RmaSourceEvidence = { encoding, headerLine: header?.line ?? null, rowCount: data.length };
  const rows: CsvRecord[] = [];
  const columns = new Map<string, number>();
  const allowed = new Map([...required, ...(role === 'refunds' ? refundLinks : [])]
    .map(name => [name.toLowerCase(), name]));
  const start = issues.length;

  if (encoding === 'unknown') {
    issues.push({ source: role, code: 'invalid-encoding', message: 'Save this file as a supported text CSV.' });
  } else if (!header) {
    issues.push({ source: role, code: 'empty-source', message: 'Provide a CSV header for this source.' });
  } else if (header.parseError || hasMalformedCsvQuotes(header)) {
    issues.push({ source: role, code: 'invalid-csv', line: header.line, value: header.raw,
      message: header.parseError ?? 'The CSV header contains malformed quoting.' });
  } else {
    for (const [index, label] of header.cells.entries()) {
      const column = allowed.get(label.trim().toLowerCase());
      if (!column) issues.push({ source: role, code: 'unknown-column', line: header.line, column: label,
        message: 'Use the RMA column names for this source.' });
      else if (columns.has(column)) issues.push({ source: role, code: 'duplicate-column', line: header.line, column,
        message: 'Provide one unambiguous column with this name.' });
      else columns.set(column, index);
    }
    for (const column of required) if (!columns.has(column)) {
      issues.push({ source: role, code: 'missing-column', line: header.line, column, message: 'This column is required.' });
    }
    if (role === 'refunds' && !refundLinks.some(name => columns.has(name))) {
      issues.push({ source: role, code: 'missing-refund-link', line: header.line,
        message: 'Provide an RMA ID column, an Order ID column, or both.' });
    }
    if (role !== 'refunds' && !data.length) {
      issues.push({ source: role, code: 'missing-records', line: header.line,
        message: 'This source requires at least one record after its header.' });
    }
    if (issues.length === start) for (const record of data) {
      const { line, raw, cells, parseError } = record;
      if (parseError || hasMalformedCsvQuotes(record)) {
        issues.push({ source: role, code: 'invalid-csv', line, value: raw,
          message: parseError ?? 'A field contains a quote outside RFC 4180 quoting.' });
      } else if (cells.length !== header.cells.length) {
        issues.push({ source: role, code: 'invalid-row-width', line, value: raw,
          message: `Expected ${header.cells.length} cells, found ${cells.length}.` });
      } else rows.push(record);
    }
  }
  return { rows, columns, evidence };
}

function readFields(record: CsvRecord, columns: ReadonlyMap<string, number>, source: RmaSourceRole, issues: RmaIssue[]) {
  const { line, cells } = record;
  const field = (column: string) => cells[columns.get(column) ?? -1] ?? '';
  const invalid = (code: string, column: string, message: string) => {
    issues.push({ source, code, line, column, value: field(column), message });
  };

  return {
    field,
    id(column: string) {
      const value = field(column);
      if (value.trim() !== '') return value;
      invalid('invalid-identifier', column, 'Enter a nonempty exact identifier.');
      return undefined;
    },
    quantity(column: string) {
      const value = field(column).trim();
      if (/^\d{1,64}$/.test(value)) {
        const units = BigInt(value);
        if (units > 0n) return units;
      }
      invalid('invalid-quantity', column, 'Enter a positive whole quantity of up to 64 digits.');
      return undefined;
    },
    money(column: string) {
      const value = field(column).trim();
      if (/^\d{1,64}(?:\.\d{1,2})?$/.test(value)) return readMinorUnits(value, 2);
      invalid('invalid-money', column, 'Enter a nonnegative amount with up to 64 whole digits and two decimal places.');
      return undefined;
    },
    currency() {
      const value = field('Currency').trim();
      const code = value.toUpperCase();
      if (/^[A-Za-z]{3}$/.test(value) && isKnownCurrency(code) && !noMinorUnit.has(code) && currencyFractionDigits(code) === 2) return code;
      invalid('invalid-currency', 'Currency', 'Enter an explicit supported ISO currency code with two decimal places.');
      return undefined;
    },
    invalid,
  };
}

export function readOrders(file: RmaSource, issues: RmaIssue[]) {
  const { rows, columns, evidence } = readSource(file, 'orders', orderHeaders, issues);
  const records: OrderRow[] = [];
  for (const row of rows) {
    const { id, quantity, money, currency } = readFields(row, columns, 'orders', issues);
    const orderId = id('Order ID');
    const sku = id('SKU');
    const sold = quantity('Qty Sold');
    const paid = money('Paid Gross');
    const code = currency();
    if (orderId !== undefined && sku !== undefined && sold !== undefined && paid !== undefined && code !== undefined) {
      records.push({ line: row.line, orderId, sku, sold, paid, currency: code });
    }
  }
  return { records, evidence };
}

export function readInspection(file: RmaSource, issues: RmaIssue[]) {
  const { rows, columns, evidence } = readSource(file, 'inspection', inspectionHeaders, issues);
  const records: InspectionRow[] = [];
  for (const row of rows) {
    const { field, id, quantity, invalid } = readFields(row, columns, 'inspection', issues);
    const rmaId = id('RMA ID');
    const orderId = id('Order ID');
    const sku = id('SKU');
    const returned = quantity('Returned Qty');
    const value = field('Grade').trim().toLowerCase();
    const grade = grades.find(candidate => candidate === value);
    if (!grade) invalid('invalid-grade', 'Grade', 'Choose resellable, damaged, or quarantined.');
    if (rmaId !== undefined && orderId !== undefined && sku !== undefined && returned !== undefined && grade !== undefined) {
      records.push({ line: row.line, rmaId, orderId, sku, returned, grade });
    }
  }
  return { records, evidence };
}

export function readRefunds(file: RmaSource, issues: RmaIssue[]) {
  const { rows, columns, evidence } = readSource(file, 'refunds', refundHeaders, issues);
  const records: RefundRow[] = [];
  for (const row of rows) {
    const { field, id, money, currency, invalid } = readFields(row, columns, 'refunds', issues);
    const refundId = id('Refund ID');
    const orderId = field('Order ID');
    const rmaId = field('RMA ID');
    const gross = money('Refund Amount');
    const fee = money('Restocking Fee');
    const code = currency();
    const hasLink = Boolean(orderId.trim() || rmaId.trim());
    if (!hasLink) issues.push({ source: 'refunds', code: 'missing-refund-link', line: row.line,
      message: 'Enter at least one exact RMA ID or Order ID for this refund.' });
    if (gross !== undefined && fee !== undefined && fee > gross) {
      invalid('fee-exceeds-refund', 'Restocking Fee', 'The fee cannot exceed the gross refund amount.');
    } else if (hasLink && refundId !== undefined && gross !== undefined && fee !== undefined && code !== undefined) {
      records.push({ line: row.line, refundId, orderId: orderId.trim() ? orderId : '',
        rmaId: rmaId.trim() ? rmaId : '', gross, fee, currency: code });
    }
  }
  return { records, evidence };
}
