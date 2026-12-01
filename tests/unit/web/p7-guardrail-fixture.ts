import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { serializeCsvRecords } from '../../../src/core/csv';
import { buildSimpleXlsx } from '../../../src/web/workbench/simpleXlsxExport';

const banners = [['Company: Horizon Supply'], [''], ['Notes: December export']];
export const invoiceHeaders = ['Invoice Number', 'Currency', 'Subtotal', 'VAT Amount', 'Total', 'VAT Rate', 'Note'];
const invoiceRows = [
  ['INV-0001', 'USD', '($125.50)', '($12.55)', '($138.05)', '10%', 'Credit note'],
  ['INV-0002', 'SAR', '100.00 SAR', 'SAR 15.00', '117.00 SAR', '150%', 'Wholesale order'],
  ['INV-0003', 'USD', '$20.00', '0.00', '20.01', '0%', 'Original one-cent difference'],
];
export const verifiedInvoices = [
  ['INV-0001', 'USD', '-125.50', '-12.55', '-138.05', '10%', 'Credit note'],
  ['INV-0002', 'SAR', '100.00', '15.00', '115.00', '15%', 'Wholesale order'],
  ['INV-0003', 'USD', '20.00', '0.00', '20.01', '0%', 'Original one-cent difference'],
];
export const invoiceEdits = [
  { row: 6, column: 'Total', value: '115.00', code: 'tax-total-mismatch' },
  { row: 6, column: 'VAT Rate', value: '15%', code: 'tax-rate-out-of-range' },
] as const;

export const listingHeaders = [
  'Handle', 'Title', 'Variant SKU', 'Variant Price', 'Variant Barcode', 'Body (HTML)', 'Tags', 'SEO Title', 'SEO Description',
];
export const inertMarkup = '<iframe>supplier note</iframe>';
const rawListings = [
  ['cup\u200b', '  Cup   Blue ', '00\u202e123', '١٢\u200b.50', '0069212\u200c345675', 'Ceramic cup', '  blue   sale  ', 'Blue cup', 'Ceramic cup\u200f'],
  ['tray', 'Gift tray', '00124', '25.00', '', inertMarkup, '', 'Tray', 'Gift tray'],
  ['bowl#old', 'Bowl', '00125', '13.00', '', 'Ceramic bowl', '', '长'.repeat(71), 'Ceramic bowl'],
  ['linen', 'Linen', '00126', '10.00', '', '<b>Woven</b>', 'linen', 'Woven linen', 'd'.repeat(321)],
];
export const listingEdits = [
  { row: 6, column: 'Body (HTML)', value: 'Serving tray', code: 'unsafe-description-markup' },
  { row: 7, column: 'Handle', value: 'bowl', code: 'invalid-listing-slug' },
  { row: 7, column: 'SEO Title', value: 'Ceramic bowl', code: 'seo-title-too-long' },
] as const;
export const verifiedListings = [
  ['cup', 'Cup Blue', '00123', '12.50', '0069212345675', 'Ceramic cup', 'blue sale', 'Blue cup', 'Ceramic cup\u200f'],
  ['tray', 'Gift tray', '00124', '25.00', '', 'Serving tray', '', 'Tray', 'Gift tray'],
  ['bowl', 'Bowl', '00125', '13.00', '', 'Ceramic bowl', '', 'Ceramic bowl', 'Ceramic bowl'],
];

function buildFixture(stem: string, headers: string[], rows: string[][], format: 'csv' | 'xlsx') {
  const matrix = [...banners, headers, ...rows];
  const bytes = format === 'xlsx'
    ? buildSimpleXlsx('Source', matrix[0], matrix.slice(1).map(cells => ({ cells })))
    : new TextEncoder().encode('\ufeff' + serializeCsvRecords(matrix, 'shopify-products'));
  return { filename: stem + '.' + format, bytes };
}

export function p7Invoice(format: 'csv' | 'xlsx') {
  const file = buildFixture('invoice-review', invoiceHeaders, invoiceRows, format);
  if (format === 'csv') return file;

  // Replay Excel numeric percentage formatting, where 0.1 displays as 10%.
  const archive = unzipSync(file.bytes);
  const stylesPath = 'xl/styles.xml';
  archive[stylesPath] = strToU8(strFromU8(archive[stylesPath])
    .replace('<cellXfs count="3">', '<cellXfs count="4">')
    .replace('</cellXfs>', '<xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'));
  const sheetPath = 'xl/worksheets/sheet1.xml';
  archive[sheetPath] = strToU8(strFromU8(archive[sheetPath])
    .replace(/<c r="F([567])" t="inlineStr" s="0">[^<]*<is>.*?<\/is><\/c>/gu,
      (_match, line: '5' | '6' | '7') => '<c r="F' + line + '" s="3"><v>' + { 5: '0.1', 6: '1.5', 7: '0' }[line] + '</v></c>'));
  return { ...file, bytes: zipSync(archive) };
}

export const p7Listing = (format: 'csv' | 'xlsx') => buildFixture('listing-review', listingHeaders, rawListings, format);
