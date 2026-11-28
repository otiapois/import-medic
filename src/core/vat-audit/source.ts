import { decodeCsv, hasMalformedCsvQuotes, parseCsv } from '../csv';
import { currencyFractionDigits, isIsoCalendarDate, isKnownCurrency, readMinorUnits } from '../values';
import { isExactVatCode } from './schedule';
import type { VatIdentity, VatIssue, VatIssueCode, VatLedgerRow, VatSource, VatSourceEvidence } from './types';

export const vatLedgerHeaders = [
  'Invoice Number', 'Issue Date', 'Document Type', 'Jurisdiction', 'Tax Code', 'Currency', 'Net', 'Tax', 'Gross',
] as const;
type LedgerHeader = typeof vatLedgerHeaders[number];
const headerNames = new Map(vatLedgerHeaders.map(column => [column.toLowerCase(), column]));
const unavailableMinorUnits = new Set(['XDR', 'XSU']);

export function readLedger(file: VatSource, issues: VatIssue[]) {
  const { text, encoding } = decodeCsv(file.bytes);
  const [header, ...data] = parseCsv(text).records.filter(record => record.parseError || record.raw !== '');
  const evidence: VatSourceEvidence = { encoding, headerLine: header?.line ?? null, rowCount: data.length };
  const rows: VatLedgerRow[] = [];
  const identities: VatIdentity[] = [];
  const columns = new Map<LedgerHeader, number>();
  const initialIssueCount = issues.length;
  function invalid(code: VatIssueCode, message: string, details: Partial<VatIssue> = {}) {
    issues.push({ ...details, code, message, severity: 'hold' });
  }

  if (encoding === 'unknown') invalid('invalid-encoding', 'Save the ledger as a supported text CSV.');
  else if (!header) invalid('empty-source', 'Provide an invoice ledger with a CSV header.');
  else if (header.parseError || hasMalformedCsvQuotes(header, ',')) {
    invalid('invalid-csv', header.parseError ?? 'The CSV header contains malformed quoting.', { line: header.line });
  } else {
    for (const [index, name] of header.cells.entries()) {
      const column = headerNames.get(name.trim().toLowerCase());
      if (!column) invalid('unknown-column', 'Use the invoice ledger column names.', { line: header.line, column: name });
      else if (columns.has(column)) invalid('duplicate-column', 'Provide one column with this name.', { line: header.line, column });
      else columns.set(column, index);
    }
    for (const column of vatLedgerHeaders) if (!columns.has(column)) {
      invalid('missing-column', 'This invoice ledger column is required.', { line: header.line, column });
    }
    if (!data.length) invalid('missing-records', 'Provide at least one invoice or credit note.', { line: header.line });
  }
  if (initialIssueCount !== issues.length) return { rows, identities, evidence };

  for (const record of data) {
    const { line, raw, cells, parseError } = record;
    if (parseError || hasMalformedCsvQuotes(record, ',')) {
      invalid('invalid-csv', parseError ?? 'This record contains malformed CSV quoting.', { line, value: raw });
      continue;
    }
    if (cells.length !== vatLedgerHeaders.length) {
      invalid('invalid-row-width', `Expected ${vatLedgerHeaders.length} cells, found ${cells.length}.`, { line, value: raw });
      continue;
    }

    const field = (column: LedgerHeader) => cells[columns.get(column)!];
    const invalidField = (code: VatIssueCode, column: LedgerHeader, message: string) =>
      invalid(code, message, { line, column, value: field(column) });
    const before = issues.length;
    const invoiceNumber = field('Invoice Number');
    const sequence = /^([\s\S]*?\D)?(\d{1,64})$/.exec(invoiceNumber);
    const issueDate = field('Issue Date');
    const validDate = isIsoCalendarDate(issueDate);
    if (sequence && sequence[0] === invoiceNumber && (sequence[1] === undefined || sequence[1].trim() !== '')) {
      const [, prefix = '', digits] = sequence;
      identities.push({ line, invoiceNumber, prefix, digits, slot: BigInt(digits), ...(validDate ? { issueDate } : {}) });
    } else invalidField('invalid-invoice-number', 'Invoice Number', 'Enter 1 to 64 decimal digits after any nonblank prefix.');
    if (!validDate) invalidField('invalid-issue-date', 'Issue Date', 'Enter a real Gregorian date using YYYY-MM-DD.');

    const documentType = field('Document Type');
    if (documentType !== 'invoice' && documentType !== 'credit-note') {
      invalidField('invalid-document-type', 'Document Type', 'Enter invoice or credit-note.');
    }
    const jurisdiction = field('Jurisdiction');
    const taxCode = field('Tax Code');
    if (!isExactVatCode(jurisdiction)) invalidField('invalid-jurisdiction', 'Jurisdiction', 'Enter the exact schedule jurisdiction.');
    if (!isExactVatCode(taxCode)) invalidField('invalid-tax-code', 'Tax Code', 'Enter the exact schedule tax code.');
    const currency = field('Currency');
    if (!isKnownCurrency(currency) || unavailableMinorUnits.has(currency) || currencyFractionDigits(currency) !== 2) {
      invalidField('invalid-currency', 'Currency', 'Enter an uppercase ISO currency code with a two-decimal minor unit.');
    }
    const money = (column: 'Net' | 'Tax' | 'Gross') => {
      const value = field(column);
      if (/^[+-]?\d{1,64}(?:\.\d{1,2})?$/.exec(value)?.[0] === value) return readMinorUnits(value, 2);
      invalidField('invalid-amount', column, 'Enter a signed decimal amount with up to 64 whole digits and two decimal places.');
      return undefined;
    };
    const net = money('Net');
    const tax = money('Tax');
    const gross = money('Gross');
    if (issues.length === before && (documentType === 'invoice' || documentType === 'credit-note') &&
        net !== undefined && tax !== undefined && gross !== undefined) {
      rows.push({ line, invoiceNumber, issueDate, documentType, jurisdiction, taxCode, currency, net, tax, gross });
    }
  }
  return { rows, identities, evidence };
}
