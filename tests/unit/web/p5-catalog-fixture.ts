import { serializeCsvRecords } from '../../../src/core/csv';
import { buildSimpleXlsx } from '../../../src/web/workbench/simpleXlsxExport';

export const guardHeaders = [
  'Handle', 'Title', 'Variant SKU', 'Variant Price', 'Variant Compare At Price', 'Cost per item',
  'Variant Inventory Qty', 'Image Src', 'Status', 'Regular price', 'Sale price',
];
const banner = [['Supplier: Valley Weaves'], [''], ['Notes: December export']];
const sourceRows = [
  ['cup', 'Cup قهوة ٣', '00123', '١٩.٩٩', '۳۰.۰۰', '١٢.٠٠', '۰۰۸', '  https://cdn.example.invalid/cup-١.jpg  ', 'active', '', ''],
  ['inverted', 'Plate', '۰۰۱۲۴', '۲٥.٠٠', '٢٠.٠٠', '10.00', '3', '', 'active', '', ''],
  ['cost-floor', 'Saucer', '00125', '١٩.٩٩', '', '۲۰.۰۰', '-٥', 'C:\\catalog\\saucer.jpg', 'active', '', ''],
  ['active-zero', 'Mug', '00126', '٠.٠٠', '٩٠.٠٠', '', '٢', '', 'active', '', ''],
  ['decimal-slip', 'Jar', '00127', '١٩.٩٩', '٩٩.٩٥', '', '5', '', 'active', '', ''],
  ['sale-equals-regular', 'Kettle', '00128', '٤٠.٠٠', '', '20.00', '٤', '', 'active', '۴۰.۰۰', '٤٠.٠٠'],
  ['draft', 'Draft sample', '00129', '۰.۰۰', '٠.٠٠', '١٠.٠٠', '۰', '', 'draft', '', ''],
  ['archive', 'Archived sample', '00130', '10.00', '١.٠٠', '14.00', '0', '', 'archived', '', ''],
  ['reject-asset', 'Incomplete bundle', '00131', '30.00', '', '', '١٢.٥', 'images/bundle.jpg', 'active', '', ''],
];

export const verifiedRows = [
  ['cup', 'Cup قهوة ٣', '00123', '19.99', '30.00', '12.00', '008', 'https://cdn.example.invalid/cup-١.jpg', 'active', '', ''],
  ['inverted', 'Plate', '۰۰۱۲۴', '25.00', '30.00', '10.00', '3', '', 'active', '', ''],
  ['cost-floor', 'Saucer', '00125', '25.00', '', '20.00', '6', 'https://cdn.example.invalid/checked.jpg', 'active', '', ''],
  ['active-zero', 'Mug', '00126', '25.00', '90.00', '', '2', '', 'active', '', ''],
  ['decimal-slip', 'Jar', '00127', '19.99', '40.00', '', '5', '', 'active', '', ''],
  ['sale-equals-regular', 'Kettle', '00128', '40.00', '', '20.00', '4', '', 'active', '40.00', '35.00'],
  ['draft', 'Draft sample', '00129', '0.00', '0.00', '10.00', '0', '', 'draft', '', ''],
  ['archive', 'Archived sample', '00130', '10.00', '1.00', '14.00', '0', '', 'archived', '', ''],
];

export const guardrailEdits = [
  { row: 6, column: 'Variant Compare At Price', value: '٣٠.٠٠' },
  { row: 7, column: 'Variant Price', value: '۲۵.۰۰' },
  { row: 7, column: 'Variant Inventory Qty', value: '٦' },
  { row: 7, column: 'Image Src', value: 'https://cdn.example.invalid/checked.jpg' },
  { row: 8, column: 'Variant Price', value: '25.00' },
  { row: 9, column: 'Variant Compare At Price', value: '40.00' },
  { row: 10, column: 'Sale price', value: '35.00' },
];

export function p5Catalog(format: 'csv' | 'xlsx') {
  const matrix = [...banner, guardHeaders, ...sourceRows];
  const bytes = format === 'xlsx'
    ? buildSimpleXlsx('Catalog', matrix[0], matrix.slice(1).map(cells => ({ cells })))
    : new TextEncoder().encode('\uFEFF' + serializeCsvRecords(matrix, 'shopify-products'));
  return { filename: `catalog-guardrails.${format}`, bytes };
}
