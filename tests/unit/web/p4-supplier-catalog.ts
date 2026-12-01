import { serializeCsvRecords } from '../../../src/core/csv';
import { buildSimpleXlsx } from '../../../src/web/workbench/simpleXlsxExport';

export const catalogHeaders = [
  'Handle', 'Title', 'Variant SKU', 'Variant Price', 'Option1 Name', 'Option1 Value', 'Option2 Name', 'Option2 Value', 'Image Src',
];
const banner = [['Supplier: Valley Weaves'], ['Catalog: December'], ['']];
const catalogRows = [
  ['linen-cup', 'Linen Cup', '00123', '19.95', 'Color', 'Blue', 'Size', 'M', ''],
  ['linen-cup', '', '00124', '21.00', '', '  blue  ', '', 'm', ''],
  ['linen-cup', '', '00125', 'ask', '', 'Red', '', '', ''],
  ['desk-lamp', '', '00990', '22.00', 'Color', 'Black', '', '', ''],
  ['desk-lamp', 'Desk Lamp', '00991', '24.00', '', 'White', '', '', ''],
  ['single-tea', 'Tea', '00419', '4.20', '', '', '', '', ''],
  ['single-tea', '', '', '', '', '', '', '', 'https://example.invalid/tea.jpg'],
];

export const catalogCorrections = [
  { row: 6, column: 'Option1 Value', value: 'Navy' },
  { row: 7, column: 'Option2 Value', value: 'XL' },
  { row: 7, column: 'Variant Price', value: '25.00' },
  { row: 8, column: 'Title', value: 'Desk Lamp' },
];
export const checkedCatalogRows = catalogRows.map((cells, index) =>
  cells.map((value, column) => catalogCorrections.find(edit =>
    edit.row === index + 5 && edit.column === catalogHeaders[column])?.value ?? value),
);

export function p4SupplierCatalog(format: 'csv' | 'tsv' | 'xlsx') {
  const matrix = [...banner, catalogHeaders, ...catalogRows];
  const bytes = format === 'xlsx'
    ? buildSimpleXlsx('December', matrix[0], matrix.slice(1).map(cells => ({ cells, highlight: 'none' })))
    : new TextEncoder().encode('\uFEFF' + serializeCsvRecords(matrix, 'shopify-products', format === 'tsv' ? '\t' : ','));
  return { filename: `supplier-catalog.${format}`, bytes };
}
