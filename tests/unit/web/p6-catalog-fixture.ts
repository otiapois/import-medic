import { serializeCsvRecords } from '../../../src/core/csv';
import { buildSimpleXlsx } from '../../../src/web/workbench/simpleXlsxExport';

export const p6Headers = [
  'Handle', 'Title', 'Variant SKU', 'Variant Price', 'Variant Barcode', 'Variant Grams',
  'Weight (kg)', 'Option1 Name', 'Option1 Value',
];

const source = [
  ['cup', 'Cup قهوة ٣', '00123', '19.99', '006-9212-345675', '٥٠٠ g', '1.5 kg', '', ''],
  ['tray', 'Tray', '1.23E+11', '25.00', '6.92123E+12', '٥٠٠', '', '', ''],
  ['bowl', 'Bowl', '00125', '11.00', '6921234567891', '-0.5', '', '', ''],
  ['pine', 'Pine coaster', '00126', '12.00', '000123456784', '500g', '500g', '', ''],
  ['pine', 'Pine pad', '00127', '14.00', '000123456784', '2 lb', '', '', ''],
  ['tee', 'Tee', '00401', '17.00', '0004567890128', '200', '', 'Size', 'Small'],
  ['tee', '', '00402', '17.00', '0008765432104', '220', '', '', 'Medium'],
  ['unknown', 'Incomplete shipment', '00888', '20.00', '0007777777777', 'TBD', '', '', ''],
];

export const p6Edits = [
  { row: 6, column: 'Variant SKU', value: '00124', code: 'skuScientific' },
  { row: 6, column: 'Variant Barcode', value: '0001111111111', code: 'scientific' },
  { row: 7, column: 'Variant Barcode', value: '6921234567890', code: 'digit' },
  { row: 7, column: 'Variant Grams', value: '100', code: 'weight' },
  { row: 8, column: 'Weight (kg)', value: '0.5', code: 'unit' },
  { row: 9, column: 'Variant Barcode', value: '0003333333333', code: 'barcodeDuplicate' },
  { row: 9, column: 'Variant Grams', value: '950', code: 'unit' },
  { row: 9, column: 'Handle', value: 'pine-pad', code: 'handleDuplicate' },
] as const;

export const p6VerifiedRows = [
  ['cup', 'Cup قهوة ٣', '00123', '19.99', '0069212345675', '500', '1.5', '', ''],
  ['tray', 'Tray', '00124', '25.00', '0001111111111', '500', '', '', ''],
  ['bowl', 'Bowl', '00125', '11.00', '6921234567890', '100', '', '', ''],
  ['pine', 'Pine coaster', '00126', '12.00', '000123456784', '500', '0.5', '', ''],
  ['pine-pad', 'Pine pad', '00127', '14.00', '0003333333333', '950', '', '', ''],
  source[5],
  source[6],
];

export const p6ReviewCopy = {
  sheetName: 'Review', rowHeader: 'Row', actionHeader: 'Action', columnHeader: 'Column', detailsHeader: 'Details',
  formatTitle: (item: { code: string }) => item.code,
  formatDetail: (item: { detail: string }) => item.detail,
};

export function p6Catalog(format: 'csv' | 'xlsx') {
  const matrix = [['Supplier: Valley Weaves'], [''], ['Notes: December export'], p6Headers, ...source];
  const bytes = format === 'xlsx'
    ? buildSimpleXlsx('Catalog', matrix[0], matrix.slice(1).map(cells => ({ cells })))
    : new TextEncoder().encode('\ufeff' + serializeCsvRecords(matrix, 'shopify-products'));
  return { filename: `catalog-inspection.${format}`, bytes };
}
