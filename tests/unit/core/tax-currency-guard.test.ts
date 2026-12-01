import { describe, expect, it } from 'vitest';
import { accountingHeaderRole, auditTaxAndCurrency, isTaxRateHeader } from '../../../src/core/accounting/tax-currency-guard';
import { guardSpreadsheetCell } from '../../../src/core/formula-guard';

const row = (line: number, ...cells: string[]) => Object.freeze({ line, cells: Object.freeze(cells) });

describe('homepage tax and currency guard', () => {
  it('checks signed totals with inclusive cent tolerance and retains the declared total', () => {
    const headers = ['Subtotal', 'Tax', 'Total', 'Memo'];
    const rows = Object.freeze([
      row(4, '999999999999999999.90', '0.05', '999999999999999999.96', ' untouched '),
      row(7, '-0.10', '-0.05', '-0.16', 'same'),
      row(11, '0.10', '0.05', '0.17', ''),
      row(13, '-0.10', '-0.05', '-0.17', ''),
    ]);
    const result = auditTaxAndCurrency({ headers, rows });
    expect(result.rows).toBe(rows);
    expect(result.fixes).toEqual([]);
    expect(result.issues).toEqual([
      { code: 'tax-total-mismatch', rowNumber: 11, column: 'Total', rawValue: '0.17', expectedTotal: '0.15', actualTotal: '0.17', delta: '0.02' },
      { code: 'tax-total-mismatch', rowNumber: 13, column: 'Total', rawValue: '-0.17', expectedTotal: '-0.15', actualTotal: '-0.17', delta: '-0.02' },
    ]);
  });

  it('reports empty, imprecise and malformed amounts on original physical lines', () => {
    const headers = ['Net', 'VAT Amount', 'Gross'];
    const rows = [row(8, '100.00', '', '100.00'), row(19, '1.005', '0.00', '1.00'), row(22, '1,2,500.00', '0.00', '1500.00')];
    const result = auditTaxAndCurrency({ headers, rows });
    expect(result.rows).toBe(rows);
    expect(result.issues).toEqual([
      { code: 'invalid-accounting-amount', rowNumber: 8, column: 'VAT Amount', rawValue: '' },
      { code: 'invalid-accounting-amount', rowNumber: 19, column: 'Net', rawValue: '1.005' },
      { code: 'invalid-accounting-amount', rowNumber: 22, column: 'Net', rawValue: '1,2,500.00' },
    ]);
  });

  it('normalizes accounting parentheses and compatible same-row currency markers without mutating inputs', () => {
    const headers = Object.freeze(['Currency Code', 'Transaction Amount', 'Description']);
    const rows = Object.freeze([
      row(2, 'USD', '($125.50)', ' USD 10 '),
      row(4, 'SAR', '(1,250.00)', '00001'),
      row(5, 'SAR', 'ر.س 90.00', '00002'),
      row(6, 'AED', '001.00 د.إ', '00003'),
      row(8, 'AED', 'AED -12.75', '00004'),
      row(9, 'EUR', '€10. would fail', 'unchanged'),
      row(10, 'EUR', '8.10 EUR', '00005'),
    ]);
    const result = auditTaxAndCurrency({ headers, rows });
    expect(result.rows.map(({ cells }) => cells[1])).toEqual(['-125.50', '-1250.00', '90.00', '001.00', '-12.75', '€10. would fail', '8.10']);
    expect(result.rows[5]).toBe(rows[5]);
    expect(result.rows.map(({ cells }) => cells[2])).toEqual(rows.map(({ cells }) => cells[2]));
    expect(rows[0].cells[1]).toBe('($125.50)');
    expect(result.fixes[0]).toEqual({ code: 'currency-amount-normalized', rowNumber: 2, column: 'Transaction Amount', before: '($125.50)', after: '-125.50' });
    expect(result.fixes.every(({ after }) => guardSpreadsheetCell(after) === after)).toBe(true);
    expect(result.issues).toContainEqual({ code: 'invalid-accounting-amount', rowNumber: 9, column: 'Transaction Amount', rawValue: '€10. would fail' });
  });

  it('requires agreeing evidence on every populated row before stripping unretained markers', () => {
    const headers = ['Amount', 'Memo'];
    const marked = [row(2, '$10.00', 'USD?'), row(5, '$12.50', 'CAD?')];
    const uniform = auditTaxAndCurrency({ headers, rows: marked });
    expect(uniform.rows.map(({ cells }) => cells[0])).toEqual(['10.00', '12.50']);
    expect(uniform.issues).toEqual([]);
    expect(uniform.currencyEvidence).toEqual([{ rowNumber: 2, markers: ['$'] }, { rowNumber: 5, markers: ['$'] }]);

    const rows = [...marked, row(6, '32.50', 'unknown')];
    const partial = auditTaxAndCurrency({ headers, rows });
    expect(partial.rows).toBe(rows);
    expect(partial.fixes).toEqual([]);
    expect(partial.issues).toEqual([]);

    const amountOnly = auditTaxAndCurrency({ headers, rows, currencyProjection: 'amount-only' });
    expect(amountOnly.rows).toBe(rows);
    expect(amountOnly.issues).toEqual([
      { code: 'accounting-currency-conflict', rowNumber: 2, column: 'Amount', rawValue: '$10.00', marker: '$', reason: 'unmarked-currency-cohort' },
      { code: 'accounting-currency-conflict', rowNumber: 5, column: 'Amount', rawValue: '$12.50', marker: '$', reason: 'unmarked-currency-cohort' },
    ]);

    const yen = auditTaxAndCurrency({ headers, rows: [row(2, '¥125'), row(3, '¥250')] });
    expect(yen.currencyEvidence).toEqual([{ rowNumber: 2, markers: ['¥'] }, { rowNumber: 3, markers: ['¥'] }]);
  });

  it('holds incompatible marker cohorts, contradictory explicit codes and unknown currency tokens', () => {
    const headers = ['Currency', 'Subtotal', 'Tax', 'Total'];
    const rows = [
      row(2, '', 'USD 100.00', '0.00', '100.00'),
      row(5, '', 'EUR 125.00', '0.00', '125.00'),
      row(10, 'SAR', '$125.00', '0.00', '125.00'),
      row(13, 'ZZZ', 'USD 100.00', '0.00', '100.00'),
      row(17, 'AED', 'ZZZ 125.00', '0.00', '125.00'),
      row(20, 'EUR', '€130.00', '0.00', '130.00'),
    ];
    const result = auditTaxAndCurrency({ headers, rows });
    expect(result.issues).toEqual([
      { code: 'accounting-currency-conflict', rowNumber: 2, column: 'Subtotal', rawValue: 'USD 100.00', marker: 'USD', currency: 'EUR', relatedRow: 5 },
      { code: 'accounting-currency-conflict', rowNumber: 5, column: 'Subtotal', rawValue: 'EUR 125.00', marker: 'EUR', currency: 'USD', relatedRow: 2 },
      { code: 'accounting-currency-conflict', rowNumber: 10, column: 'Subtotal', rawValue: '$125.00', marker: '$', currency: 'SAR' },
      { code: 'invalid-accounting-currency', rowNumber: 13, column: 'Currency', rawValue: 'ZZZ' },
      { code: 'invalid-accounting-currency', rowNumber: 17, column: 'Subtotal', rawValue: 'ZZZ 125.00', marker: 'ZZZ' },
    ]);
    expect(result.rows.slice(0, 5)).toEqual(rows.slice(0, 5));
    expect(result.rows[5].cells[1]).toBe('130.00');
  });

  it('treats currency styles as evidence and leaves the underlying numeric text intact', () => {
    const headers = ['Amount'];
    const rows = [row(3, '000125.500'), row(5, '14.00')];
    const currencyCells = new Map([[3, new Map([[0, 'USD']])], [5, new Map([[0, '€']])]]);
    const result = auditTaxAndCurrency({ headers, rows, currencyCells });
    expect(result.rows).toBe(rows);
    expect(result.fixes).toEqual([]);
    expect(result.currencyEvidence).toEqual([
      { rowNumber: 3, currency: 'USD', markers: ['USD'] }, { rowNumber: 5, currency: 'EUR', markers: ['€'] },
    ]);
    expect(result.issues.map(({ rowNumber, marker }) => [rowNumber, marker])).toEqual([[3, 'USD'], [5, '€']]);

    const partial = auditTaxAndCurrency({ headers, rows, currencyCells: new Map([[3, new Map([[0, 'USD']])]]) });
    expect(partial.issues).toEqual([{
      code: 'accounting-currency-conflict', rowNumber: 3, column: 'Amount', rawValue: '000125.500', marker: 'USD', reason: 'unmarked-currency-cohort',
    }]);
    expect(partial.rows).toBe(rows);
  });

  it('checks both tax-rate representations exactly and only converts a numeric Excel percent style', () => {
    const headers = ['Tax Rate (%)', 'Note'];
    const rows = [
      row(2, '0', ''), row(3, '30.000%', ''), row(6, '30.00000000000000000000001%', ''),
      row(8, '0.15', 'bare'), row(9, '0.15', 'Excel'), row(10, '0.3000000000000000001', 'Excel'),
      row(12, '-0.01%', ''), row(14, '15,5%', ''), row(16, '+15%', ''), row(18, '=-12+30', ''),
    ];
    const percentCells = new Map([[9, new Set([0])], [10, new Set([0])]]);
    const result = auditTaxAndCurrency({ headers, rows, percentCells });
    expect(result.issues.map(({ code, rawValue, rowNumber }) => [code, rawValue, rowNumber])).toEqual([
      ['tax-rate-out-of-range', rows[2].cells[0], 6], ['tax-rate-out-of-range', rows[5].cells[0], 10],
      ['tax-rate-out-of-range', '-0.01%', 12], ['invalid-tax-rate', '15,5%', 14], ['invalid-tax-rate', '=-12+30', 18],
    ]);
    expect(result.fixes).toEqual([
      { code: 'tax-rate-normalized', rowNumber: 9, column: 'Tax Rate (%)', before: '0.15', after: '15%' },
      { code: 'tax-rate-normalized', rowNumber: 16, column: 'Tax Rate (%)', before: '+15%', after: '15%' },
    ]);
    expect(result.rows[3]).toBe(rows[3]);
  });

  it('keeps locale and formula ambiguity reviewable and bounds long amounts', () => {
    const badValues = ['1,250', '1.250,00', '1 250.00', 'USD 1,25.00', '+$SUM(A1)', '(USD +12.50)', '12+25', '\t125.00', '9'.repeat(200)];
    const rows = badValues.map((value, index) => row(index + 2, value));
    const result = auditTaxAndCurrency({ headers: ['Amount'], rows });
    expect(result.rows).toBe(rows);
    expect(result.fixes).toEqual([]);
    expect(result.issues.filter(({ code }) => code === 'invalid-accounting-amount').map(({ rawValue }) => rawValue)).toEqual(badValues);
  });

  it('audits translated invoice headers without treating payment Net or catalog rates as invoice arithmetic', () => {
    expect(accountingHeaderRole(' المبلغ قَبْل الضريبة ')).toBe('subtotal');
    expect(isTaxRateHeader('增值税率（%）')).toBe(true);
    const invoices = auditTaxAndCurrency({ headers: ['小计', '税额', '合计'], rows: [row(4, '10.00', '2.00', '11.00')] });
    expect(invoices.issues[0]).toMatchObject({ code: 'tax-total-mismatch', rowNumber: 4, column: '合计' });
    const settlement = auditTaxAndCurrency({ headers: ['Gross', 'Fee', 'Net', 'Sales Tax'], rows: [row(2, '100.00', '3.00', '97.00', '10.00')] });
    expect(settlement.issues).toEqual([]);
    const catalog = [row(2, '0001', '$30.00', '40%', 'Apparel')];
    expect(auditTaxAndCurrency({ headers: ['SKU', 'Price', 'Tax Rate', 'Tax class'], rows: catalog })).toEqual({ rows: catalog, fixes: [], issues: [], currencyEvidence: [] });
  });

  it('holds duplicate tax roles on the physical header without choosing a column', () => {
    const result = auditTaxAndCurrency({ headers: ['Subtotal', 'Tax', 'VAT Amount', 'Total'], rows: [row(6, '100', '9', '10', '110')], headerLine: 4 });
    expect(result.issues).toEqual([{ code: 'ambiguous-tax-columns', rowNumber: 4, column: 'CSV header', rawValue: 'Subtotal, Tax, VAT Amount, Total' }]);
  });
});
