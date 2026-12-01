import { describe, expect, it } from 'vitest';
import type { CatalogGuardInput } from '../../../src/core/catalog/guard-columns';
import { parseCsv } from '../../../src/core/csv';
import { auditPriceGuardrails } from '../../../src/core/pricing/price-guardrails';

it('exempts a native WooCommerce draft without treating Shopify online visibility as status', () => {
  const generic = auditPriceGuardrails({
    platform: 'generic-csv', headers: ['Regular price', 'Sale price', 'Published'],
    rows: [{ line: 5, cells: ['0', '0', '-1'] }, { line: 6, cells: ['20', '20', '1'] }],
  });
  expect(generic).toEqual([{ code: 'invalid-sale-price', rowNumber: 6, column: 'Sale price', rawValue: '20' }]);
  expect(auditPriceGuardrails({
    platform: 'shopify-products', headers: ['Variant Price', 'Published'], rows: [{ line: 9, cells: ['0', 'FALSE'] }],
  })).toEqual([{ code: 'active-zero-price', rowNumber: 9, column: 'Variant Price', rawValue: '0' }]);
});

const audit = (headers: readonly string[], rows: readonly string[][], platform?: CatalogGuardInput['platform']) =>
  auditPriceGuardrails({ headers, rows: rows.map((cells, index) => ({ line: index + 2, cells })), platform });

describe('catalog pricing guardrails', () => {
  it('reports each actionable source field with physical lines and exact header and cell text', () => {
    const { records: [header, ...rows] } = parseCsv('Title,Regular Price,SALE_PRICE,Compare-at price,Cost per item\r\n' +
      '"Title\r\ncontinued",25, 20.00 ,19.9999,20.0001\r\n' +
      'Next,25,25.0000,30,\r\n' +
      'Free,25,0.00,,\r\n' +
      'Large discount,25,2,10,\r\n', ',');
    expect(auditPriceGuardrails({ headers: header.cells, rows })).toEqual([
      { code: 'inverted-compare-at-price', rowNumber: 2, column: 'Compare-at price', rawValue: '19.9999' },
      { code: 'below-cost-price', rowNumber: 2, column: 'SALE_PRICE', rawValue: ' 20.00 ' },
      { code: 'invalid-sale-price', rowNumber: 4, column: 'SALE_PRICE', rawValue: '25.0000' },
      { code: 'active-zero-price', rowNumber: 5, column: 'SALE_PRICE', rawValue: '0.00' },
      { code: 'extreme-discount', rowNumber: 6, column: 'Compare-at price', rawValue: '10' },
    ]);
  });

  it('uses exact comparisons at equality and on both sides of the inclusive five-times boundary', () => {
    const headers = ['Variant Price', 'Variant Compare At Price', 'Cost per item'];
    expect(audit(headers, [
      ['0.00041', '0.00204999999', '.00041000'],
      ['0.00041', '0.00205000000', ''],
      ['0.00041', '0.00205000001', ''],
      ['9007199254740993.000001', '9007199254740993.000000', '9007199254740993.000002'],
      ['1.123456789', '1.1234567890', '1.123456789000'],
    ]).map(({ code, rowNumber }) => [code, rowNumber])).toEqual([
      ['extreme-discount', 3], ['extreme-discount', 4],
      ['inverted-compare-at-price', 5], ['below-cost-price', 5],
    ]);
  });

  it('uses the regular price or selling price as the sale reference only when present', () => {
    expect(audit(['Price', 'Sale Price', 'Cost'], [['12.00', '12', ''], ['12.00', '', '12.001']])).toEqual([
      { code: 'invalid-sale-price', rowNumber: 2, column: 'Sale Price', rawValue: '12' },
      { code: 'below-cost-price', rowNumber: 3, column: 'Price', rawValue: '12.00' },
    ]);
    expect(audit(['Regular Price', 'Sale Price', 'Cost'], [['12', '', '13'], ['Call', '3', '2']])).toEqual([
      { code: 'below-cost-price', rowNumber: 2, column: 'Regular Price', rawValue: '12' },
    ]);
    expect(audit(['Sale Price', 'Cost'], [['2', '2.001']])).toEqual([
      { code: 'below-cost-price', rowNumber: 2, column: 'Sale Price', rawValue: '2' },
    ]);
  });

  it('does not derive a discount or margin from blank, malformed, negative, or ambiguous inputs', () => {
    expect(audit(['Price', 'Sale Price', 'Compare At Price', 'Cost'], [
      ['10', '', '', ''], ['10', '', '15,000', '1,234'], ['10', '', '2,01', '1.234,56'],
      ['10', 'Call for price', '5', '20'], ['10', '', '(1.00)', '-11'],
      ['NaN', '', '5', '20'], [''], ['0e0'],
    ])).toEqual([]);
    expect(audit(['Compare At Price', 'Cost'], [['5', '20']])).toEqual([]);
    expect(audit(['Price', 'Variant Price', 'Cost'], [['10', '12', '20']])).toEqual([]);
  });

  it('checks only comparable currencies and allows known equivalent symbols and codes', () => {
    expect(audit(['Price', 'Sale Price', 'Compare At Price', 'Cost', 'Currency'], [
      ['USD 20', '', 'EUR 10', '99 EUR', ''],
      ['USD 20', '', '100 EUR', '', ''],
      ['20', '25 EUR', 'USD 10', 'USD 30', 'USD'],
      ['20', '$10', '€5', '21 CAD', ' usd '],
      ['€20', '', '10 EUR', 'EUR 20.0012', 'EUR'],
      ['USD 20', '', 'USD 1,000.00', '$18', 'USD'],
      ['20', '', 'USD 1.234', '', 'USD'],
    ])).toEqual([
      { code: 'inverted-compare-at-price', rowNumber: 6, column: 'Compare At Price', rawValue: '10 EUR' },
      { code: 'below-cost-price', rowNumber: 6, column: 'Price', rawValue: '€20' },
      { code: 'extreme-discount', rowNumber: 7, column: 'Compare At Price', rawValue: 'USD 1,000.00' },
    ]);
  });

  it('exempts draft and archived rows without requiring an explicit active status on other rows', () => {
    expect(audit(['Price', 'Sale Price', 'Compare At Price', 'Cost', 'Status'], [
      ['0', '1', '5', '20', ' Draft '], ['0', '', '1', '20', 'ARCHIVED'], ['0', '', '', '', 'active'],
      ['0.0', '', '', '', ''], ['0.000', '', '', '', 'unknown'],
    ]).map(({ code, rowNumber }) => [code, rowNumber])).toEqual([
      ['active-zero-price', 4], ['active-zero-price', 5], ['active-zero-price', 6],
    ]);
    expect(audit(['السعر', 'السعر المخفض', 'العملة', 'حالة المنتج'], [['5', '0', 'SAR', 'مسودة']], 'salla-v1')).toEqual([]);
  });

  it('inherits a Shopify anchor status only within its contiguous exact-handle group', () => {
    const headers = ['URL handle', 'Variant Price', 'Status'];
    const rows = [
      ['lamp', '', 'draft'], ['lamp', '0', ''], ['lamp', '0', 'active'], ['lamp', '0', ''],
      ['Lamp', '0', ''], ['lamp', '0', ''], ['rug', '', 'archived'], ['rug', '0', ''],
      ['', '0', ''], ['rug', '0', ''], ['rug ', '0', ''],
    ];
    expect(audit(headers, rows, 'shopify-products').map(({ rowNumber }) => rowNumber)).toEqual([4, 6, 7, 10, 11, 12]);
    expect(audit(headers, rows.slice(0, 2), 'generic-csv')).toEqual([
      { code: 'active-zero-price', rowNumber: 3, column: 'Variant Price', rawValue: '0' },
    ]);
  });
});
