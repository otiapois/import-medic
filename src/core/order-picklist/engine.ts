import { sha256 } from '../audit/custody';
import { guardSpreadsheetCell } from '../formula-guard';
import { makeExceptionsCsv, makePicklistCsv, makeShortagesCsv, orderPicklistFilenames, renderWarehousePickSheet } from './output';
import { readOrderPicklistSource, readOrderPicklistStock } from './source';
import { orderPicklistChannels, type OrderPicklistChannel, type OrderPicklistFile, type OrderPicklistInput,
  type OrderPicklistIssue, type OrderPicklistLine, type OrderPicklistResult, type OrderPicklistRow,
  type OrderPicklistShortage, type OrderPicklistSummary } from './types';

export { orderPicklistFilenames };
export * from './types';

type OrderEvidence = { skus: Map<string, OrderPicklistLine>; lineIds: Map<string, OrderPicklistLine> };
type Demand = { units: bigint; byChannel: Map<OrderPicklistChannel, bigint>; sources: OrderPicklistLine[]; binSource?: OrderPicklistLine & { bin: string } };
const exactOrder = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const byBinThenSku = (a: { bin: string; sku: string }, b: { bin: string; sku: string }) =>
  exactOrder(a.bin, b.bin) || exactOrder(a.sku, b.sku);
const byPicklistChannel = (channel: OrderPicklistChannel, sums: Demand['byChannel']) => {
  const units = sums.get(channel);
  return units === undefined ? [] : [[channel, units.toString()]];
};
const fingerprint = async ({ filename, bytes }: OrderPicklistFile) => ({
  filename, byteLength: bytes.byteLength, sha256: await sha256(bytes),
});
const review = (code: string, message: string): OrderPicklistIssue => ({ severity: 'hold', code, message });

export async function buildOrderPicklist(input: OrderPicklistInput): Promise<OrderPicklistResult> {
  const { orders, stock, allowPartialPick = false, branding } = input;
  const issues: OrderPicklistIssue[] = [];
  const validSourceCount = orders.length >= 1 && orders.length <= 3;
  if (!validSourceCount) issues.push(review('invalid-source-count', 'Provide between one and three order CSVs.'));
  const parsed = validSourceCount ? orders.map((file, index) => readOrderPicklistSource(file, index + 1, issues)) : [];
  const stockSource = stock && readOrderPicklistStock(stock, issues);
  const orderEvidence = new Map<string, OrderEvidence>();
  const demand = new Map<string, Demand>();
  const spreadsheetSkus = new Map<string, OrderPicklistLine>();
  const accepted: OrderPicklistLine[] = [];
  let validUnits = 0n;
  let duplicateCount = 0;

  for (const { lines } of parsed) for (const { evidence, quantity, bin } of lines) {
    const line = { ...evidence, quantity: quantity.toString() };
    const { channel, orderId, lineId, sku } = line;
    const orderKey = JSON.stringify([channel, orderId]);
    const identity = orderEvidence.get(orderKey) ?? { skus: new Map(), lineIds: new Map() };
    orderEvidence.set(orderKey, identity);
    const priorSku = identity.skus.get(sku);
    const priorLineId = lineId === undefined ? undefined : identity.lineIds.get(lineId);
    if (!priorSku) identity.skus.set(sku, line);
    if (lineId !== undefined && !priorLineId) identity.lineIds.set(lineId, line);
    if (priorSku || priorLineId) {
      duplicateCount++;
      if (priorSku) issues.push({ ...evidence, severity: 'hold', code: 'duplicate-order-sku',
        message: 'The exact channel, order ID and SKU already occur in the order sources.', related: [priorSku, line] });
      if (priorLineId) issues.push({ ...evidence, severity: 'hold', code: 'duplicate-line-id',
        message: 'This explicit line ID already occurs within the same channel and order.', related: [priorLineId, line] });
      continue;
    }

    let group = demand.get(sku);
    if (!group) {
      const guardedSku = guardSpreadsheetCell(sku);
      const prior = spreadsheetSkus.get(guardedSku);
      if (prior) {
        issues.push({ ...evidence, severity: 'hold', code: 'formula-guard-sku-collision',
          message: 'Two exact SKUs would become the same value after spreadsheet formula protection.', related: [prior, line] });
      } else spreadsheetSkus.set(guardedSku, line);
      group = { units: 0n, byChannel: new Map(), sources: [] };
      demand.set(sku, group);
    }
    if (bin) {
      if (group.binSource && group.binSource.bin !== bin) {
        issues.push({ ...evidence, severity: 'hold', code: 'conflicting-bin', column: 'Bin', value: bin,
          message: 'Order lines assign different exact bins to this SKU.', related: [group.binSource, line] });
      } else group.binSource ??= { ...line, bin };
    }
    accepted.push(line);
    validUnits += quantity;
    group.units += quantity;
    group.sources.push(line);
    group.byChannel.set(channel, (group.byChannel.get(channel) ?? 0n) + quantity);
  }
  if (!accepted.length && !issues.length) issues.push(review('no-valid-order-lines', 'Supply at least one fresh unfulfilled order line.'));
  for (const [sku, { binSource }] of demand) {
    if (stock && binSource) {
      const available = stockSource?.stock.get(sku);
      if (available?.bin && available.bin !== binSource.bin) {
        issues.push({ filename: stock.filename, sku, line: available.line, severity: 'hold', code: 'conflicting-bin',
          column: 'Bin', value: available.bin, message: 'The exact stock bin differs from an order bin for this SKU.', related: [binSource] });
      }
    }
  }

  const shortages: OrderPicklistShortage[] = [];
  const candidates: OrderPicklistRow[] = [];
  let shortfallUnits = 0n;
  let shortageDemand = 0n;
  if (!issues.some(issue => issue.severity === 'hold')) {
    for (const [sku, { units, byChannel, sources, binSource }] of demand) {
      const matched = stockSource?.stock.get(sku);
      const bin = matched?.bin || binSource?.bin || '';
      const available = stockSource ? (matched?.quantity ?? 0n) : null;
      if (available !== null && available < units) {
        const difference = units - available;
        shortfallUnits += difference;
        shortageDemand += units;
        shortages.push({ sku, bin, demand: units.toString(), availableStock: available.toString(), shortfall: difference.toString(),
          stockBasis: matched ? 'listed' : 'missing', sources });
        issues.push({ severity: 'shortage', code: matched ? 'insufficient-stock' : 'missing-stock-sku',
          filename: stock?.filename, line: matched?.line, sku, related: sources,
          message: matched ? `Demand exceeds available stock by ${difference} unit(s).` :
            'The exact SKU is absent from the snapshot. No availability could be verified.' });
        continue;
      }
      candidates.push({
        bin, sku, totalUnitsToPick: units.toString(),
        channelBreakdown: Object.fromEntries(orderPicklistChannels.flatMap(channel => byPicklistChannel(channel, byChannel))),
        availableStock: available?.toString() ?? null, remainingAfterPick: available === null ? null : (available - units).toString(),
        orderCount: sources.length, sources,
      });
    }
  }
  shortages.sort(byBinThenSku);
  candidates.sort(byBinThenSku);
  if (shortages.length > 0 && allowPartialPick && !candidates.length) {
    issues.push(review('no-ready-picks', 'Every demanded SKU has a stock shortage. No complete SKU is ready to pick.'));
  }
  let status: OrderPicklistResult['status'] = issues.some(issue => issue.severity === 'hold') || (shortages.length > 0 && !allowPartialPick)
    ? 'blocked' : shortages.length > 0 ? 'partial' : 'ready';
  let picklistCsv = status === 'blocked' ? null : makePicklistCsv(candidates);
  let shortagesCsv = shortages.length > 0 ? makeShortagesCsv(shortages) : null;
  if (picklistCsv?.checked === false || shortagesCsv?.checked === false) {
    issues.push(review('csv-verification-failed', 'One of the generated CSVs did not replay with its exact protected values.'));
    status = 'blocked';
    picklistCsv = null;
    if (shortagesCsv?.checked === false) shortagesCsv = null;
  }
  const pickUnits = status === 'blocked' ? 0n : candidates.reduce((sum, row) => sum + BigInt(row.totalUnitsToPick), 0n);
  const withheld = status === 'blocked' ? validUnits : shortageDemand;
  if (pickUnits + withheld !== validUnits) {
    issues.push(review('unit-conservation-failed', 'The generated pick list and withheld demand do not account for every accepted unit.'));
    status = 'blocked';
    picklistCsv = null;
  }
  const rows = status === 'blocked' ? [] : candidates;
  const summary: OrderPicklistSummary = {
    totalOrders: orderEvidence.size, totalUnitsToPick: status === 'blocked' ? '0' : pickUnits.toString(), distinctSkus: demand.size,
    shortageCount: shortages.length, duplicateCount, totalValidUnits: validUnits.toString(),
    withheldDemandUnits: (status === 'blocked' ? validUnits : withheld).toString(), shortfallUnits: shortfallUnits.toString(),
    stockBasis: stock ? 'provided' : 'omitted',
  };
  const scope = {
    demand: 'Use fresh, prefiltered unfulfilled physical order lines. Blank status fields provide no independent fulfillment evidence.',
    stock: stock ? 'Available Qty is the snapshot available to this run. Unlisted SKUs have no verified availability.' :
      'No stock snapshot was supplied. Stock availability and oversell were not checked.',
    output: status === 'blocked' ? 'Warehouse picks held. Use the diagnostics to review the source before picking.' :
      status === 'partial' ? `Partial pick. All ${summary.withheldDemandUnits} units across short SKUs are withheld. See picklist-shortages.csv.` :
        'Complete pick list for the accepted unfulfilled order lines.',
  };
  for (const [aspect, message] of Object.entries(scope)) issues.push({ severity: 'info', code: aspect + '-scope', message });
  const exceptionsCsv = makeExceptionsCsv(issues);
  if (!exceptionsCsv.checked) {
    throw new Error('The order pick-list exceptions CSV did not replay with its exact protected values.');
  }

  const csvs = [
    [orderPicklistFilenames.exceptions, exceptionsCsv],
    ...(picklistCsv ? [[orderPicklistFilenames.picklist, picklistCsv] as const] : []),
    ...(shortagesCsv ? [[orderPicklistFilenames.shortages, shortagesCsv] as const] : []),
  ] as const;
  const [orderFingerprints, stockFingerprint, csvFingerprints] = await Promise.all([
    Promise.all(orders.map(async (file, index) => ({ sourceIndex: index + 1, channel: file.channel, ...(await fingerprint(file)),
      ...parsed[index]?.evidence }))),
    stock && fingerprint(stock).then(value => ({ ...value, ...stockSource?.evidence })),
    Promise.all(csvs.map(([filename, { bytes }]) => fingerprint({ filename, bytes }))),
  ]);
  const report = status === 'blocked' ? null : renderWarehousePickSheet(rows, summary, status,
    [...orderFingerprints, ...(stockFingerprint ? [stockFingerprint] : []), ...csvFingerprints].map(({ filename, sha256 }) =>
      [filename, sha256]), branding);
  const outputs = report ? [...csvFingerprints, await fingerprint({
    filename: orderPicklistFilenames.html, bytes: new TextEncoder().encode(report.html),
  })] : csvFingerprints;
  const audit = JSON.stringify({
    version: 1, status, options: { allowPartialPick }, scope, summary, issues, shortages, rows, acceptedLines: accepted,
    print: report && { printedRows: report.printedRows, omittedRows: report.omittedRows },
    formulaNeutralized: csvs.flatMap(([, { neutralized }]) => neutralized),
    custody: { orders: orderFingerprints, stock: stockFingerprint ?? null, outputs },
  }, null, 2) + '\n';
  return { status, summary, issues, rows, shortages,
    files: { picklist: picklistCsv?.bytes ?? null, shortages: shortagesCsv?.bytes ?? null, exceptions: exceptionsCsv.bytes,
      html: report?.html ?? null, audit } };
}
