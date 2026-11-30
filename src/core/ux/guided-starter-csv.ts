import { serializeCsvRecords } from '../csv';
import { guardSpreadsheetCell } from '../formula-guard';
import { vatLedgerHeaders } from '../vat-audit/source';
import type { StarterTaskId } from './guided-catalog';

const shopifyCatalog = [
  ['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price', 'Variant Compare At Price'],
  ['sample-mug', 'Sample Mug', 'Title', 'Default Title', '00123', '15.00', ''],
] as const;
const inventoryHeaders = ['Handle', 'Title', 'SKU', 'Option 1 Value', 'Location', 'On hand (current)'] as const;
const inventoryRow = ['sample-mug', 'Sample Mug', '00123', 'Default Title', 'Main Warehouse', '20'] as const;

const starters: Record<StarterTaskId, readonly (readonly string[])[]> = {
  repair: shopifyCatalog,
  categorize: [['Date', 'Description', 'Amount', 'Currency'], ['2026-01-15', 'Office supplies', '-15.00', 'USD']],
  payouts: [['Payout ID', 'Payout Date', 'Net Payout Amount', 'Currency'], ['PAYOUT-001', '2026-01-15', '25.00', 'USD']],
  rma: [['Order ID', 'SKU', 'Qty Sold', 'Paid Gross', 'Currency'], ['ORDER-001', '00123', '2', '30.00', 'USD']],
  vat: [vatLedgerHeaders, ['INV-001', '2026-01-15', 'invoice', 'UAE', 'STANDARD', 'AED', '100.00', '5.00', '105.00']],
  'qbo-preflight': [['Date', 'Description', 'Amount'], ['2026-01-15', 'Office supplies', '-15.00']],
  'price-update': shopifyCatalog,
  promo: shopifyCatalog,
  wholesale: shopifyCatalog,
  amazon: [['sku', 'price', 'quantity', 'minimum-seller-allowed-price', 'maximum-seller-allowed-price'], ['00123', '15.00', '20', '10.00', '25.00']],
  'stock-transfer': [[...inventoryHeaders, 'Available'], [...inventoryRow, '20'],
    ['sample-mug', 'Sample Mug', '00123', 'Default Title', 'Second Warehouse', '2', '2']],
  'inventory-sync': [inventoryHeaders, inventoryRow],
  'purchase-order': [['SKU', 'Available', 'Location', 'Reorder Point', 'Target Stock'], ['00123', '2', 'Main Warehouse', '5', '20']],
  'order-picklist': [['Order ID', 'SKU', 'Qty', 'Bin'], ['ORDER-001', '00123', '2', 'B-02']],
  'landed-cost': [['SKU', 'Quantity', 'FOB Unit Cost', 'Unit Weight Kg', 'Unit Volume CBM', 'Duty Rate %', 'Currency'],
    ['00123', '10', '5.00', '0.45', '0.01', '5', 'USD']],
  verify: shopifyCatalog,
  hygiene: [[...shopifyCatalog[0], 'Variant Barcode'], [...shopifyCatalog[1], '012345678905']],
  'supplier-delta': [['SKU', 'Unit Cost', 'Currency'], ['00123', '5.00', 'USD']],
  migration: shopifyCatalog,
  'merge-files': [['SKU', 'Name'], ['00123', 'Sample Mug']],
  'sheet-diff': [['SKU', 'Title', 'Price'], ['00123', 'Sample Mug', '15.00']],
  'alt-text-audit': [['Handle', 'Title', 'Image Src', 'Image Alt Text'], ['sample-mug', 'Sample Mug', 'https://example.com/mug.jpg', '']],
};

export function generateStarterCsv(taskId: StarterTaskId): Uint8Array {
  const records = starters[taskId].map(row => row.map(guardSpreadsheetCell));
  return new TextEncoder().encode('\uFEFF' + serializeCsvRecords(records, 'starter'));
}
