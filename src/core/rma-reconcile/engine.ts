import { sha256 } from '../audit/custody';
import { formatMinorUnits } from '../values';
import { checkedRmaCsv, renderRmaSignoff, rmaFilenames, type RmaCsv } from './output';
import { readInspection, readOrders, readRefunds } from './source';
import type { InspectionRow, OrderRow, RefundRow, RmaInput, RmaIssue, RmaResult, RmaSource, RmaSummary } from './types';

export { rmaFilenames } from './output';
export type { RmaInput, RmaIssue, RmaResult, RmaSummary } from './types';

const orderSku = (orderId: string, sku: string) => JSON.stringify([orderId, sku]);
type LinkedInspection = InspectionRow & { order: OrderRow };
type LinkedRefund = RefundRow & { inspection: LinkedInspection };

function groupBy<T, Key>(items: T[], keyFor: (item: T) => Key) {
  const groups = new Map<Key, T[]>();
  for (const item of items) {
    const key = keyFor(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

function joinSources(orders: OrderRow[], inspections: InspectionRow[], refunds: RefundRow[], issues: RmaIssue[]) {
  const ordersBySku = groupBy(orders, row => orderSku(row.orderId, row.sku));
  const ordersById = groupBy(orders, row => row.orderId);
  for (const rows of ordersBySku.values()) {
    if (rows.length < 2) continue;
    const { line, orderId, sku } = rows[0];
    issues.push({ source: 'orders', code: 'duplicate-order-sku', line, lines: rows.map(row => row.line), orderId, sku,
      message: 'Provide one original sale record per exact Order ID and SKU.' });
  }
  for (const [orderId, rows] of ordersById) {
    const { line, paid, currency } = rows[0];
    if (rows.some(row => row.paid !== paid || row.currency !== currency)) {
      issues.push({ source: 'orders', code: 'conflicting-order-payment', line, lines: rows.map(row => row.line), orderId,
        message: 'All SKU lines for the same order must repeat the same original whole-order Paid Gross and currency.' });
    }
  }
  for (const [rmaId, rows] of groupBy(inspections, row => row.rmaId)) {
    if (rows.length < 2) continue;
    issues.push({ source: 'inspection', code: 'duplicate-rma-id', line: rows[0].line, lines: rows.map(row => row.line),
      rmaId, column: 'RMA ID', value: rmaId, message: 'This exact RMA ID is repeated in warehouse inspection.' });
  }
  for (const [refundId, rows] of groupBy(refunds, row => row.refundId)) {
    if (rows.length < 2) continue;
    issues.push({ source: 'refunds', code: 'duplicate-refund-id', line: rows[0].line, lines: rows.map(row => row.line),
      column: 'Refund ID', value: refundId, message: 'This exact Refund ID is repeated in the payout records.' });
  }
  if (issues.length) return null;

  const linkedInspections: LinkedInspection[] = [];
  for (const row of inspections) {
    const order = ordersBySku.get(orderSku(row.orderId, row.sku))?.[0];
    if (order) linkedInspections.push({ ...row, order });
    else issues.push({ source: 'inspection', code: 'unknown-order-sku', line: row.line, orderId: row.orderId, rmaId: row.rmaId, sku: row.sku,
      message: 'The exact Order ID and SKU combination is absent from the original orders.' });
  }
  // An invalid inspection can hide a competing RMA for an order-only payout.
  if (issues.length) return null;

  const returnsByOrderLine = groupBy(linkedInspections, row => row.order);
  for (const [order, rows] of returnsByOrderLine) {
    const returned = rows.reduce((total, row) => total + row.returned, 0n);
    if (returned > order.sold) {
      const lines = rows.map(row => row.line);
      issues.push({ source: 'inspection', code: 'over-return', line: lines.at(-1), lines, orderId: order.orderId, sku: order.sku,
        ordersLines: [order.line], inspectionLines: lines, soldQty: String(order.sold), returnedQty: String(returned),
        message: 'The cumulative returned quantity exceeds the quantity originally sold for this exact Order ID and SKU.' });
    }
  }

  const rmasById = new Map(linkedInspections.map(row => [row.rmaId, row]));
  const rmasByOrder = groupBy(linkedInspections, row => row.orderId);
  const linkedRefunds: LinkedRefund[] = [];
  const ambiguousRefunds: RefundRow[] = [];
  for (const row of refunds) {
    const { line, orderId, rmaId, currency } = row;
    const candidates = rmasByOrder.get(orderId);
    const explicit = rmaId ? rmasById.get(rmaId) : undefined;
    const evidence = { source: 'refunds' as const, line, refundLines: [line], orderId: orderId || explicit?.orderId,
      rmaId: rmaId || undefined };
    if (rmaId ? !explicit : !candidates) {
      issues.push({ ...evidence, code: 'unknown-refund-link', column: rmaId ? 'RMA ID' : 'Order ID',
        value: rmaId || orderId, message: 'The supplied refund reference does not identify a warehouse inspection.' });
      continue;
    }
    if (explicit && orderId && explicit.orderId !== orderId) {
      issues.push({ ...evidence, code: 'refund-link-mismatch', column: 'Order ID', value: orderId, inspectionLines: [explicit.line],
        ordersLines: [explicit.order.line], message: 'This RMA belongs to a different exact Order ID.' });
      continue;
    }
    if (!explicit && candidates!.length > 1) {
      ambiguousRefunds.push(row);
      continue;
    }
    const inspection = explicit ?? candidates![0];
    if (inspection.order.currency !== currency) {
      issues.push({ ...evidence, code: 'currency-mismatch', column: 'Currency', value: currency, currency,
        rmaId: inspection.rmaId, ordersLines: [inspection.order.line], inspectionLines: [inspection.line],
        message: `Refund currency ${currency} differs from the original order currency ${inspection.order.currency}.` });
    } else linkedRefunds.push({ ...row, inspection });
  }
  for (const [orderId, rows] of groupBy(ambiguousRefunds, row => row.orderId)) {
    const refundLines = rows.map(row => row.line);
    issues.push({ source: 'refunds', code: 'ambiguous-refund-order', line: refundLines[0], orderId, column: 'Order ID', value: orderId,
      refundLines, inspectionLines: rmasByOrder.get(orderId)!.map(row => row.line),
      message: 'This order has several returns. Provide the exact RMA ID on these payout rows.' });
  }

  const refundsByOrder = groupBy(linkedRefunds, row => row.inspection.orderId);
  for (const [orderId, rows] of refundsByOrder) {
    const orders = ordersById.get(orderId)!;
    const { paid, currency } = orders[0];
    const total = rows.reduce((sum, row) => sum + row.gross, 0n);
    if (total > paid) {
      const lines = rows.map(row => row.line);
      issues.push({ source: 'refunds', code: 'over-refund', line: lines.at(-1), lines, orderId, currency,
        ordersLines: orders.map(order => order.line), inspectionLines: [...new Set(rows.map(({ inspection }) => inspection.line))].sort((a, b) => a - b),
        refundLines: lines, expectedCents: String(paid), actualCents: String(total), deltaCents: String(total - paid),
        message: 'Cumulative gross refunds exceed the original whole-order payment before any fee deduction.' });
    }
  }

  return issues.length ? null : { ordersById, linkedInspections, returnsByOrderLine, linkedRefunds, refundsByOrder };
}

const amount = (cents: bigint) => formatMinorUnits(cents, 2);
const fingerprint = async ({ filename, bytes }: RmaSource) => ({ filename, byteLength: bytes.length, sha256: await sha256(bytes) });

export async function reconcileRma({ orders, inspection, refunds, branding }: RmaInput): Promise<RmaResult> {
  const issues: RmaIssue[] = [];
  const orderSource = readOrders(orders, issues);
  const inspectionSource = readInspection(inspection, issues);
  const refundSource = refunds ? readRefunds(refunds, issues) : undefined;
  const sources = { orders: orderSource.evidence, inspection: inspectionSource.evidence, ...(refundSource && { refunds: refundSource.evidence }) };
  const joined = issues.length ? null : joinSources(orderSource.records, inspectionSource.records, refundSource?.records ?? [], issues);
  const [ordersHash, inspectionHash, refundsHash] = await Promise.all([
    fingerprint(orders), fingerprint(inspection), refunds && fingerprint(refunds),
  ]);
  const inputs = { orders: ordersHash, inspection: inspectionHash, ...(refundsHash && { refunds: refundsHash }) };
  const summary: RmaSummary = {
    refundSource: refunds ? 'provided' : 'omitted',
    byCurrency: [],
    receivedUnits: '0', resellableUnits: '0', damagedUnits: '0', quarantinedUnits: '0',
  };
  const verification = { csvReadback: {} as Partial<Record<RmaCsv, boolean>>,
    neutralized: [] as ReturnType<typeof checkedRmaCsv>['neutralized'] };
  const auditBase = { version: 1, summary, issues, sources, verification };
  const auditJson = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
  const blocked = (): RmaResult => ({
    status: 'blocked', issues, summary, files: { refundLedger: null, restockDelta: null, writeoffLedger: null, html: null,
      audit: auditJson({ ...auditBase, status: 'blocked', custody: { inputs, outputs: {} } }) },
  });
  if (!joined) return blocked();

  const { ordersById, linkedInspections, returnsByOrderLine, linkedRefunds, refundsByOrder } = joined;
  const refundRows = groupBy(linkedRefunds, row => row.inspection.rmaId);
  const csvRows: Record<RmaCsv, string[][]> = { refundLedger: [], restockDelta: [], writeoffLedger: [] };
  const gradeTotals = { resellable: 0n, damaged: 0n, quarantined: 0n };
  for (const { rmaId, orderId, sku, returned, grade, line, order } of linkedInspections) {
    gradeTotals[grade] += returned;
    const identity = [rmaId, orderId, sku];
    const lines = [String(order.line), String(line)];
    if (grade === 'resellable') csvRows.restockDelta.push([...identity, String(returned), ...lines]);
    else csvRows.writeoffLedger.push([...identity, String(returned), grade, ...lines]);

    const payouts = refundRows.get(rmaId);
    if (payouts) {
      const gross = payouts.reduce((sum, row) => sum + row.gross, 0n);
      const fee = payouts.reduce((sum, row) => sum + row.fee, 0n);
      csvRows.refundLedger.push([...identity, grade, order.currency, amount(gross), amount(fee), amount(gross - fee),
        JSON.stringify(payouts.map(row => row.refundId)), JSON.stringify([order.line]), String(line),
        JSON.stringify(payouts.map(row => row.line))]);
    }
  }

  const refundLedger = checkedRmaCsv('refundLedger', csvRows.refundLedger);
  const restockDelta = checkedRmaCsv('restockDelta', csvRows.restockDelta);
  const writeoffLedger = checkedRmaCsv('writeoffLedger', csvRows.writeoffLedger);
  const csvs = { refundLedger, restockDelta, writeoffLedger };
  for (const key of ['refundLedger', 'restockDelta', 'writeoffLedger'] as const) {
    const { checked, neutralized } = csvs[key];
    verification.csvReadback[key] = checked;
    for (const change of neutralized) verification.neutralized.push(change);
    if (!checked) issues.push({ source: 'run', code: 'csv-readback-failed', value: rmaFilenames[key],
      message: 'The generated CSV did not preserve its verified rows when read back.' });
  }
  if (issues.length) return blocked();

  const currencyTotals = new Map<string, { paid: bigint; gross: bigint; fee: bigint }>();
  const orderChecks = [...ordersById].map(([orderId, lines]) => {
    const { paid, currency } = lines[0];
    const payouts = refundsByOrder.get(orderId) ?? [];
    const gross = payouts.reduce((sum, row) => sum + row.gross, 0n);
    const fee = payouts.reduce((sum, row) => sum + row.fee, 0n);
    const total = currencyTotals.get(currency) ?? { paid: 0n, gross: 0n, fee: 0n };
    total.paid += paid;
    total.gross += gross;
    total.fee += fee;
    currencyTotals.set(currency, total);
    return { orderId, currency, paidGrossCents: String(paid), refundGrossCents: String(gross), restockingFeeCents: String(fee),
      netRefundCents: String(gross - fee), remainingGrossCents: String(paid - gross),
      ordersLines: lines.map(row => row.line), refundLines: payouts.map(row => row.line) };
  });
  const returnChecks = [...returnsByOrderLine].map(([{ orderId, sku, sold, line }, rows]) => ({
    orderId, sku, soldQty: String(sold), returnedQty: String(rows.reduce((sum, row) => sum + row.returned, 0n)),
    ordersLine: line, inspectionLines: rows.map(row => row.line),
  }));
  const { resellable, damaged, quarantined } = gradeTotals;
  summary.receivedUnits = String(resellable + damaged + quarantined);
  summary.resellableUnits = String(resellable);
  summary.damagedUnits = String(damaged);
  summary.quarantinedUnits = String(quarantined);
  summary.byCurrency = [...currencyTotals.keys()].sort().map(currency => {
    const { paid, gross, fee } = currencyTotals.get(currency)!;
    return { currency, paidGrossCents: String(paid), refundGrossCents: String(gross), restockingFeeCents: String(fee),
      netRefundCents: String(gross - fee) };
  });
  const [refundLedgerHash, restockDeltaHash, writeoffLedgerHash] = await Promise.all([
    fingerprint({ filename: rmaFilenames.refundLedger, bytes: refundLedger.bytes }),
    fingerprint({ filename: rmaFilenames.restockDelta, bytes: restockDelta.bytes }),
    fingerprint({ filename: rmaFilenames.writeoffLedger, bytes: writeoffLedger.bytes }),
  ]);
  const csvHashes = { refundLedger: refundLedgerHash, restockDelta: restockDeltaHash, writeoffLedger: writeoffLedgerHash };
  const html = renderRmaSignoff(summary, Object.values(inputs), Object.values(csvHashes), branding);
  const htmlHash = await fingerprint({ filename: rmaFilenames.html, bytes: new TextEncoder().encode(html) });
  const audit = auditJson({ ...auditBase, status: 'ready', orderChecks, returnChecks, custody: { inputs, outputs: { ...csvHashes, html: htmlHash } } });
  return { status: 'ready', issues, summary,
    files: { refundLedger: refundLedger.bytes, restockDelta: restockDelta.bytes, writeoffLedger: writeoffLedger.bytes, html, audit } };
}
