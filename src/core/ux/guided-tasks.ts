import { serializeCsvRecords } from '../csv';
import { guardSpreadsheetCell } from '../formula-guard';
import { vatLedgerHeaders } from '../vat-audit/source';

const accounting = '/';
const studio = '/shopify-price-update-diff';

type Destination =
  | { route: typeof accounting; mode: 'repair'; subMode?: 'categorize' }
  | { route: typeof accounting; mode: 'payouts' | 'rma' | 'vat'; subMode?: never }
  | { route: typeof studio; mode: 'build'; subMode: 'shopify' | 'amazon' }
  | { route: typeof studio; mode: 'campaign'; subMode: 'retail' | 'wholesale' }
  | { route: typeof studio; mode: 'inventory-sync'; subMode: 'update' | 'po' | 'landed-cost' | 'stock-transfer' | 'order-picklist' }
  | { route: typeof studio; mode: 'verify'; subMode: 'verify' | 'hygiene' | 'salla-zid' }
  | { route: typeof studio; mode: 'delta'; subMode: 'delta' }
  | { route: typeof studio; mode: 'migrate'; subMode?: never };

type TaskDetails = Destination & {
  readonly id: string;
  readonly title: string;
  readonly outcome: string;
  readonly formats: 'CSV' | 'CSV or XLSX';
  readonly starterFor: string;
  readonly formatNote?: string;
};

const groups = [
  {
    id: 'accounting', title: 'Fix Accounting, Tax & Returns', tasks: [
      { id: 'repair', title: 'Fix a Broken CSV', outcome: 'Fix import errors and see which rows still need your attention.',
        formats: 'CSV', route: accounting, mode: 'repair', starterFor: 'Shopify products' },
      { id: 'categorize', title: 'Sort Transactions & Split Tax', outcome: 'Apply your bookkeeping rules to sort transactions and split out the tax included in each amount.',
        formats: 'CSV', route: accounting, mode: 'repair', subMode: 'categorize', starterFor: 'transactions to categorize' },
      { id: 'payouts', title: 'Match Payouts to Bank Deposits', outcome: 'Compare platform payouts with bank deposits and see what is missing or different.',
        formats: 'CSV', route: accounting, mode: 'payouts', starterFor: 'platform payouts' },
      { id: 'rma', title: 'Check Returns & Refunds', outcome: 'Compare refunds with original orders and see which returned items can go back into stock.',
        formats: 'CSV', route: accounting, mode: 'rma', starterFor: 'original order lines' },
      { id: 'vat', title: 'Check Tax & Invoice Numbers', outcome: 'Check the tax amounts and find missing or repeated invoice numbers before filing.',
        formats: 'CSV', route: accounting, mode: 'vat', starterFor: 'invoice ledger' },
    ],
  },
  {
    id: 'pricing', title: 'Update Prices & Run Promos', tasks: [
      { id: 'price-update', title: 'Update Prices with an Undo File', outcome: 'Review which store prices will change and keep a matching file to restore the original prices.',
        formats: 'CSV or XLSX', route: studio, mode: 'build', subMode: 'shopify', starterFor: 'Shopify product export',
        formatNote: 'Use CSV for the store export and CSV or XLSX for the supplier price sheet.' },
      { id: 'promo', title: 'Run a Sale & Restore Prices', outcome: 'Prepare a sale price file and a matching file to restore your usual prices when the sale ends.',
        formats: 'CSV or XLSX', route: studio, mode: 'campaign', subMode: 'retail', starterFor: 'Shopify campaign baseline',
        formatNote: 'Use CSV for the store export and CSV or XLSX for the optional cost sheet.' },
      { id: 'wholesale', title: 'Make a Wholesale Price List', outcome: 'Calculate prices and minimum quantities for each buyer tier and prepare a price list to share.',
        formats: 'CSV or XLSX', route: studio, mode: 'campaign', subMode: 'wholesale', starterFor: 'Shopify product export',
        formatNote: 'Use CSV for the store export and CSV or XLSX for the optional cost sheet.' },
      { id: 'amazon', title: 'Check Amazon Price Limits', outcome: 'Check proposed prices against your seller limits before preparing a price and quantity update.',
        formats: 'CSV', route: studio, mode: 'build', subMode: 'amazon', starterFor: 'Amazon price and quantity baseline',
        formatNote: 'Amazon also accepts tab-delimited .tsv and .txt files.' },
    ],
  },
  {
    id: 'inventory', title: 'Manage Inventory, Transfers & Costs', tasks: [
      { id: 'stock-transfer', title: 'Move Stock Between Warehouses', outcome: 'Plan stock moves between warehouses while protecting reserves and checking both locations.',
        formats: 'CSV or XLSX', route: studio, mode: 'inventory-sync', subMode: 'stock-transfer', starterFor: 'Shopify inventory at both warehouses',
        formatNote: 'Use CSV for the inventory export and CSV or XLSX for the optional transfer rules.' },
      { id: 'inventory-sync', title: 'Update Stock at One Location', outcome: 'Compare supplier stock with one Shopify location and prepare an update with a matching undo file.',
        formats: 'CSV or XLSX', route: studio, mode: 'inventory-sync', subMode: 'update', starterFor: 'Shopify inventory at one location',
        formatNote: 'Use CSV for the inventory export and CSV or XLSX for the supplier stock sheet.' },
      { id: 'purchase-order', title: 'Plan Reorders by Supplier', outcome: 'See what to reorder, then prepare purchase orders that respect supplier minimums and case sizes.',
        formats: 'CSV or XLSX', route: studio, mode: 'inventory-sync', subMode: 'po', starterFor: 'store inventory to check for reordering',
        formatNote: 'Use CSV for the inventory export and CSV or XLSX for each supplier catalog.' },
      { id: 'landed-cost', title: 'Calculate the Full Cost of a Shipment', outcome: 'Find the cost per item after adding freight, handling, and duty to your supplier costs.',
        formats: 'CSV or XLSX', route: studio, mode: 'inventory-sync', subMode: 'landed-cost', starterFor: 'shipment invoice' },
    ],
  },
  {
    id: 'catalog', title: 'Check Catalogs, Costs & Migration', tasks: [
      { id: 'verify', title: 'Verify a File Before Import', outcome: 'Compare a file with your original export and check which cells it would change.',
        formats: 'CSV', route: studio, mode: 'verify', subMode: 'verify', starterFor: 'original Shopify product export',
        formatNote: 'For Amazon files, tab-delimited .tsv and .txt also work.' },
      { id: 'hygiene', title: 'Check Item Codes & Barcodes', outcome: 'Find duplicate item codes and invalid barcodes before they cause catalog problems.',
        formats: 'CSV', route: studio, mode: 'verify', subMode: 'hygiene', starterFor: 'Shopify catalog with barcodes' },
      { id: 'supplier-delta', title: 'Compare Supplier Costs Over Time', outcome: 'Find new or missing items and see where supplier prices have risen across your price lists.',
        formats: 'CSV or XLSX', route: studio, mode: 'delta', subMode: 'delta', starterFor: 'supplier price list' },
      { id: 'migration', title: 'Move a Catalog to Another Platform', outcome: 'Prepare a catalog for your next platform and see which fields need separate attention.',
        formats: 'CSV', route: studio, mode: 'migrate', starterFor: 'Shopify source catalog' },
    ],
  },
] as const satisfies readonly { id: string; title: string; tasks: readonly TaskDetails[] }[];

export type GuidedTaskId = typeof groups[number]['tasks'][number]['id'];
export const FEATURED_GUIDED_TASK = {
  id: 'salla-zid',
  title: 'Check Salla / Zid CSV',
  outcome: 'Find problems in a product catalog before uploading it to your store.',
  formats: 'CSV',
  route: studio,
  mode: 'verify',
  subMode: 'salla-zid',
  starterFor: 'Salla or Zid',
} as const satisfies TaskDetails;
export const ORDER_PICKLIST_GUIDED_TASK = {
  id: 'order-picklist',
  title: 'Build Warehouse Pick List',
  outcome: 'Combine orders from your stores and check available stock before picking.',
  formats: 'CSV',
  route: studio,
  mode: 'inventory-sync',
  subMode: 'order-picklist',
  starterFor: 'orders from any supported channel',
} as const satisfies TaskDetails;
type StarterTaskId = GuidedTaskId | typeof ORDER_PICKLIST_GUIDED_TASK.id;
export type GuidedTask = Readonly<TaskDetails & { id: StarterTaskId | typeof FEATURED_GUIDED_TASK.id }>;

export const GUIDED_TASK_GROUPS: readonly {
  readonly id: string;
  readonly title: string;
  readonly tasks: readonly (GuidedTask & { id: GuidedTaskId })[];
}[] = groups;

const tasksById = new Map<string, GuidedTask>(GUIDED_TASK_GROUPS.flatMap(({ tasks }) => tasks.map(task => [task.id, task])));
tasksById.set(FEATURED_GUIDED_TASK.id, FEATURED_GUIDED_TASK);
tasksById.set(ORDER_PICKLIST_GUIDED_TASK.id, ORDER_PICKLIST_GUIDED_TASK);

export function getGuidedTask(id: string): GuidedTask | undefined {
  return tasksById.get(id);
}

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
};

export function generateStarterCsv(taskId: StarterTaskId): Uint8Array {
  const records = starters[taskId].map(row => row.map(guardSpreadsheetCell));
  return new TextEncoder().encode('\uFEFF' + serializeCsvRecords(records, 'starter'));
}

export type GuidedStepStatus = 'idle' | 'processing' | 'blocked' | 'ready-with-warnings' | 'ready-clean';

export interface GuidedStepInput {
  status: GuidedStepStatus;
  setupHint?: string;
  holdReason?: string;
  canDownload?: boolean;
  hasRollback?: boolean;
  downloadLabel?: string;
  changeCount?: number;
}

export function deriveGuidedStepState(input: GuidedStepInput): { step: 1 | 2 | 3; status: GuidedStepStatus; nextAction: string } {
  const { status } = input;
  if (status === 'idle') return { step: 1, status, nextAction: input.setupHint?.trim() || 'Add your files or try the demo.' };
  if (status === 'processing') return { step: 2, status, nextAction: 'Wait while ImportMedic checks your files on this device.' };
  if (status === 'blocked') {
    return { step: 2, status, nextAction: input.holdReason?.trim() || 'Fix the highlighted problem before downloading the checked files.' };
  }
  if (status === 'ready-with-warnings') return { step: 2, status, nextAction: 'Check the highlighted warnings before you continue.' };
  if (!input.canDownload) return { step: 2, status, nextAction: 'Review the results below.' };

  const files = input.hasRollback ? 'the update and its matching undo file together' : input.downloadLabel?.trim() || 'the verified files';
  const count = input.changeCount ?? 0;
  const nextAction = count === 1 ? `Review the highlighted change, then download ${files}.`
    : count > 1 ? `Review the ${count} highlighted changes, then download ${files}.` : `Download ${files}.`;
  return { step: 3, status, nextAction };
}
