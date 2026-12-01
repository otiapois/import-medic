import { expect, it } from 'vitest';
import { detectHeaderRowIndex } from '../../../src/core/xlsx/header-row-detector';

const commerce = ['SKU', 'Product Name', 'Price'];
const ledger = ['Date', 'Description', 'Amount'];

it.each([
  ['English commerce', [' ＳＫＵ ', 'PRODUCT\u00a0NAME', 'PRICE'], ['Catalog export']],
  ['Arabic commerce', ['رمز المنتج (SKU)', 'اِسم المنتج', 'السعر'], ['ملاحظات: الأسعار بالريال']],
  ['Chinese commerce', ['货号', '商品名称', '单价'], ['备注：报价单']],
  ['English accounting', ['Transaction Date', 'Memo', 'Credit Amount', 'Debit Amount'], ['Statement period', '2026-05']],
  ['Arabic accounting', ['تاريخ المعاملة', 'الوصف', 'المبلغ'], ['تقرير المبيعات']],
  ['Chinese accounting', ['交易日期', '交易摘要', '交易金额'], ['导出日期', '2026-06-01']],
  ['Multilingual payment', ['Gross Amount', 'الرسوم', '净额'], ['Payouts export']],
] as const)('recognizes %s exactly below empty rows and safe metadata', (_name, headers, metadata) => {
  expect(detectHeaderRowIndex([[], metadata, ['', '  '], headers, ['00001', 'June', '10.00']])).toBe(3);
});

it('prefers a recognized first header even if another header appears beneath it', () => {
  expect(detectHeaderRowIndex([commerce, ledger])).toBe(0);
});

it('examines indices 0 through 15', () => {
  expect(detectHeaderRowIndex([...Array.from({ length: 15 }, () => []), commerce])).toBe(15);
  expect(detectHeaderRowIndex([...Array.from({ length: 16 }, () => []), commerce])).toBeUndefined();
  expect(detectHeaderRowIndex([...Array.from({ length: 15 }, () => []), commerce, ledger])).toBe(15);
});

it.each([
  [['SKU stockroom', 'product name goes here', 'Our price list']],
  [['SKU', 'Product Name', 'Price', 'ＳＫＵ']],
  [['SKU', 'Variant SKU', 'Price']],
  [['货号', '商品编码', '单价']],
  [['تاريخ العملية', 'تاريخ المعاملة', 'الوصف', 'المبلغ']],
  [['Date', 'Description', 'Amount', 'Status', ' status ']],
  [['SKU', 'Price', '0012']],
  [['Date', 'Description', 'Amount', 'SKU', 'Product Name', 'Price']],
])('rejects fake, duplicate, and conflicting candidate labels %j', (header) => {
  expect(detectHeaderRowIndex([['Notes: Catalog'], header])).toBeUndefined();
});

it.each([
  [['00042', 'Wheel', '12.50']],
  [['ACME-42', 'Wheel']],
  [['Wheel']],
  [['SKU']],
  [['Notes: catalog', '00042', 'Wheel']],
])('keeps ambiguous or record-shaped leading rows %j', (record) => {
  expect(detectHeaderRowIndex([record, commerce])).toBeUndefined();
});

it('recognizes an explicit supplier label and company caption ahead of a literal header', () => {
  const prefix = [['江南纺织有限公司'], ['Supplier:', 'Valley Weaves'], ['Catalog: December'], ['']];
  expect(detectHeaderRowIndex([...prefix, commerce])).toBe(4);
});

it('keeps a note with another data cell and plausible unlabeled column headings', () => {
  expect(detectHeaderRowIndex([['Notes: dispatch', '00042'], commerce])).toBeUndefined();
  expect(detectHeaderRowIndex([['Notes', 'Status'], commerce])).toBeUndefined();
  expect(detectHeaderRowIndex([['=ACME Ltd.'], commerce])).toBeUndefined();
  expect(detectHeaderRowIndex([['Notes:', '@review'], commerce])).toBeUndefined();
});

it('does not choose between competing headers below the first row', () => {
  expect(detectHeaderRowIndex([['Report title: Reconciliation'], ledger, ['2026-06-01', 'Payout', '10.00'], commerce])).toBeUndefined();
});
