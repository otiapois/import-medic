import { decodeCsv, hasMalformedCsvQuotes, parseCsv, type CsvRecord } from '../csv';
import type { OrderPicklistChannel, OrderPicklistFile, OrderPicklistIssue, OrderPicklistLine, OrderPicklistSource } from './types';

type Field = 'id' | 'lineId' | 'sku' | 'qty' | 'bin' | 'status' | 'fulfillment' | 'itemStatus' | 'financial' |
  'shipped' | 'purchased' | 'remaining' | 'cancelledAt' | 'fulfilledAt' | 'requiresShipping' | 'fulfillmentChannel';
type Aliases = Partial<Record<Field, readonly string[]>>;
type Evidence = { severity: 'hold'; filename: string; channel?: OrderPicklistChannel; sourceIndex?: number };
type LineEvidence = Pick<OrderPicklistLine, 'channel' | 'filename' | 'sourceIndex' | 'line' | 'orderId' | 'sku' | 'lineId'>;

const orderFields: Aliases = {
  id: ['order id'],
  lineId: ['line id'],
  sku: ['sku'],
  qty: ['qty'],
  bin: ['bin', 'location', 'bin/location'],
  status: ['status', 'order status'],
  fulfillment: ['fulfillment status'],
  itemStatus: ['line status'],
  shipped: ['quantity shipped'],
};
const nativeFields: Record<OrderPicklistChannel, Aliases> = {
  'shopify-orders': {
    id: ['name'], sku: ['lineitem sku'], qty: ['lineitem quantity'], lineId: ['lineitem id'],
    itemStatus: ['lineitem fulfillment status'], cancelledAt: ['cancelled at', 'canceled at'],
    fulfilledAt: ['fulfilled at'], requiresShipping: ['lineitem requires shipping'], financial: ['financial status'],
  },
  'woocommerce-orders': {
    id: ['order_id'], sku: ['item_sku'], qty: ['item_quantity'], lineId: ['item_id'], status: ['order_status'],
  },
  'amazon-orders': {
    id: ['amazon-order-id', 'order-id'], lineId: ['order-item-id'], purchased: ['quantity-purchased'],
    remaining: ['quantity-to-ship'], shipped: ['quantity-shipped'], status: ['order-status'], itemStatus: ['item-status'],
    fulfillmentChannel: ['fulfillment-channel'],
  },
  'salla-orders': {},
};
const stockFields: Aliases = { sku: ['sku'], qty: ['available qty'], bin: orderFields.bin };
const scientificSku = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)[eE][+-]?\d+$/;
const wholeUnits = /^\d{1,64}$/;
const openFulfillmentStates = new Set(['unfulfilled', 'not fulfilled', 'unshipped', 'awaiting shipment', 'ready to ship']);

interface OrderRow {
  evidence: LineEvidence;
  quantity: bigint;
  bin: string;
}
export interface StockRow {
  sku: string;
  quantity: bigint;
  bin: string;
  line: number;
}

function readTable(file: OrderPicklistFile, origin: Evidence, aliases: Aliases, additional: Aliases, issues: OrderPicklistIssue[]) {
  const { encoding, text } = decodeCsv(file.bytes);
  const rows: CsvRecord[] = [];
  const columns = new Map<Field, { index: number; label: string }>();
  const positionByAlias = new Map<string, Field>();
  for (const fields of [aliases, additional]) {
    for (const field of Object.keys(fields) as Field[]) {
      for (const name of fields[field]!) positionByAlias.set(name, field);
    }
  }
  const records = parseCsv(text).records.filter(record => record.parseError || record.raw.trim() !== '');
  const header = records[0];
  const report = (code: string, message: string, line?: number, column?: string) =>
    issues.push({ ...origin, code, message, line, column });
  const invalidCsv = (record: CsvRecord) => record.parseError || hasMalformedCsvQuotes(record, ',');
  if (encoding === 'unknown') {
    report('invalid-encoding', 'Save this file as a supported text CSV.');
  } else if (!header) {
    report('empty-source', 'Provide a comma-separated file with a header row.');
  } else if (invalidCsv(header)) {
    report('invalid-csv', 'The header has malformed CSV quoting.', header.line);
  } else {
    const start = issues.length;
    for (const [index, label] of header.cells.entries()) {
      const field = positionByAlias.get(label.trim().toLowerCase());
      if (!field) continue;
      if (columns.has(field)) {
        report('duplicate-column', 'Use one supported column for this field.', header.line, label);
      } else columns.set(field, { index, label });
    }
    const missing = (field: Field, label: string) => {
      if (!columns.has(field)) report('missing-column', 'Provide a supported column for this required field.', header.line, label);
    };
    missing('sku', 'SKU');
    if (origin.channel) {
      missing('id', 'Order ID');
      if (columns.has('qty') && (columns.has('purchased') || columns.has('remaining'))) {
        report('duplicate-column', 'Use canonical Qty or the Amazon quantity fields.', header.line, columns.get('qty')!.label);
      }
      if (!columns.has('remaining') && !columns.has('purchased')) missing('qty', 'Qty');
      if (origin.channel === 'amazon-orders' && columns.get('id')?.label.trim().toLowerCase() === 'order-id' &&
        columns.has('purchased') && !columns.has('qty')) {
        missing('remaining', 'quantity-to-ship');
      }
    } else missing('qty', 'Available Qty');
    if (issues.length === start) {
      for (const record of records.slice(1)) {
        if (invalidCsv(record)) report('invalid-csv', 'This record has malformed CSV quoting.', record.line);
        else if (record.cells.length !== header.cells.length) {
          report('invalid-row-width', `Expected ${header.cells.length} cells, found ${record.cells.length}.`, record.line);
        } else rows.push(record);
      }
    }
  }
  return { columns, rows, evidence: { encoding, headerLine: header?.line ?? null, rowCount: Math.max(0, records.length - 1),
    columns: Object.fromEntries(Array.from(columns, ([field, { label }]) => [field, label])) } };
}

function readFields(record: CsvRecord, columns: ReturnType<typeof readTable>['columns'], origin: Evidence, issues: OrderPicklistIssue[]) {
  const field = (key: Field) => record.cells[columns.get(key)?.index ?? -1] ?? '';
  const report = (code: string, key: Field, message: string) => issues.push({
    ...origin, code, message, line: record.line, column: columns.get(key)?.label,
    value: field(key), orderId: field('id') || undefined, sku: field('sku') || undefined,
  });
  const identifier = (key: 'id' | 'sku' | 'lineId') => {
    const value = field(key);
    if (key === 'lineId' && value === '') return undefined;
    if (!value.trim()) report('blank-identifier', key, 'Provide the original nonblank identifier for this record.');
    else if (key === 'sku' && scientificSku.test(value.trim())) {
      report('scientific-notation-sku', key, 'Restore the original SKU text from the source system.');
    }
    return value;
  };
  const quantity = (key: Field, allowZero: boolean): bigint | undefined => {
    const original = field(key);
    if (wholeUnits.test(original) && (allowZero || BigInt(original) > 0n)) return BigInt(original);
    report('invalid-quantity', key, `Enter a ${allowZero ? 'nonnegative' : 'positive'} whole quantity of up to 64 ASCII digits.`);
    return undefined;
  };
  return { field, report, identifier, quantity, bin: field('bin').trim() ? field('bin') : '' };
}

export function readOrderPicklistSource(file: OrderPicklistSource, sourceIndex: number, issues: OrderPicklistIssue[]) {
  const { channel, filename } = file;
  const origin = { channel, filename, sourceIndex, severity: 'hold' } as const;
  const { columns, rows, evidence } = readTable(file, origin, orderFields, nativeFields[channel], issues);
  const lines: OrderRow[] = [];
  for (const record of rows) {
    const start = issues.length;
    const { field, report, identifier, quantity, bin } = readFields(record, columns, origin, issues);
    const orderId = identifier('id')!;
    const sku = identifier('sku')!;
    const lineId = identifier('lineId');
    const amountKey = columns.has('remaining') ? 'remaining' : columns.has('purchased') ? 'purchased' : 'qty';
    const units = quantity(amountKey, false);
    const shipped = field('shipped') === '' ? undefined : quantity('shipped', true);
    if (amountKey === 'remaining') {
      const bought = field('purchased') === '' ? undefined : quantity('purchased', false);
      if (units !== undefined && bought !== undefined && (units > bought || (shipped !== undefined && units + shipped !== bought))) {
        report('unverified-remaining-quantity', 'remaining', 'Quantity to ship disagrees with the purchased and shipped quantities.');
      }
    } else if (shipped !== undefined && shipped > 0n) {
      report('unverified-remaining-quantity', 'shipped', 'A shipped quantity is present. Supply verified remaining quantity in a fresh unfulfilled export.');
    }
    for (const key of ['status', 'fulfillment', 'itemStatus'] as const) {
      const state = field(key).trim().toLowerCase();
      const wooProcessing = channel === 'woocommerce-orders' && key === 'status' && /^(?:wc-)?processing$/.test(state);
      const shopifyPending = channel === 'shopify-orders' && key !== 'status' && state === 'pending';
      if (state && !wooProcessing && !shopifyPending && !openFulfillmentStates.has(state)) {
        report('unverified-order-status', key, 'This status does not verify wholly unfulfilled demand. Review the order in its source channel.');
      }
    }
    for (const key of ['cancelledAt', 'fulfilledAt'] as const) {
      if (field(key).trim()) report('unverified-order-status', key, 'This order shows cancellation or fulfillment evidence.');
    }
    const financial = field('financial').trim().toLowerCase();
    if (/^(?:refunded|partially[_ -]refunded|voided|expired)$/.test(financial)) {
      report('unverified-order-status', 'financial', 'This order shows refund or void evidence. Verify remaining physical demand.');
    }
    const requiresShipping = field('requiresShipping').trim().toLowerCase();
    if (requiresShipping && requiresShipping !== 'true') {
      report('unverified-order-status', 'requiresShipping', 'This line does not show that physical shipping is required.');
    }
    const fulfillmentChannel = field('fulfillmentChannel').trim().toLowerCase();
    if (fulfillmentChannel && !['merchant', 'mfn'].includes(fulfillmentChannel)) {
      report('unverified-order-status', 'fulfillmentChannel', 'Supply merchant-fulfilled Amazon demand for this warehouse.');
    }
    if (issues.length === start && units !== undefined) lines.push({
      quantity: units, bin, evidence: { channel, filename, sourceIndex, line: record.line, orderId, sku, lineId },
    });
  }
  return { lines, evidence };
}

export function readOrderPicklistStock(file: OrderPicklistFile, issues: OrderPicklistIssue[]) {
  const origin = { filename: file.filename, severity: 'hold' } as const;
  const { columns, rows, evidence } = readTable(file, origin, stockFields, {}, issues);
  const stock = new Map<string, StockRow>();
  for (const record of rows) {
    const start = issues.length;
    const { identifier, quantity, bin, report } = readFields(record, columns, origin, issues);
    const sku = identifier('sku')!;
    const available = quantity('qty', true);
    if (issues.length !== start || available === undefined) continue;
    const first = stock.get(sku);
    if (first) report('duplicate-stock-sku', 'sku', `This exact stock SKU is already listed on line ${first.line}.`);
    else stock.set(sku, { sku, bin, quantity: available, line: record.line });
  }
  return { stock, evidence };
}
