import { sha256 } from '../audit/custody';
import { makeInventoryPair } from '../inventory-sync/output';
import type { InventoryIssue } from '../inventory-sync/types';
import { exportTransferPickList, renderTransferSlip, stockTransferFilenames } from './output';
import { applyTransferRules, readStockTransferBaseline, readStockTransferRules } from './source';
import type { StockTransferConservation, StockTransferCustody, StockTransferInventoryRow, StockTransferIssue, StockTransferOptions,
  StockTransferResult, StockTransferRow, StockTransferRulesSource, StockTransferSource, StockTransferUnmetDeficit } from './types';

export { stockTransferFilenames } from './output';
export type * from './types';

const utf8 = new TextEncoder();
const compareText = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;
const min = (left: bigint, right: bigint) => left < right ? left : right;
const max = (left: bigint, right: bigint) => left > right ? left : right;
const floor = (row: StockTransferInventoryRow) => max(row.rules.safetyReserve, row.rules.targetStock);
const surplus = (row: StockTransferInventoryRow) => row.availableAfter - floor(row);

export function inspectStockTransferBaseline(source: StockTransferSource) {
  const { baseline, issues } = readStockTransferBaseline(source);
  return { locations: baseline.locations, issues };
}

export function inspectStockTransferRules(source: StockTransferRulesSource) {
  const { issues, sheetNames, selectedWorksheet } = readStockTransferRules(source);
  return { issues, sheetNames, selectedWorksheet };
}

function selectLocations(option: string, values: readonly string[] | undefined, locations: readonly string[], issues: StockTransferIssue[]) {
  const available = new Set(locations);
  const selected = new Set(values ?? locations);
  if (values !== undefined && (selected.size === 0 || selected.size !== values.length)) issues.push({
    source: 'run', code: 'invalid-location-selection', column: option, message: 'Select at least one location and list each location once.',
  });
  for (const location of selected) if (!available.has(location)) issues.push({
    source: 'run', code: 'unknown-location', column: option, location, value: location,
    message: 'Choose the exact location name from the Shopify inventory CSV.',
  });
  return selected;
}

function leastCommonMultiple(left: bigint, right: bigint): bigint {
  let a = left;
  let b = right;
  while (b !== 0n) [a, b] = [b, a % b];
  return left / a * right;
}

function allocate(inventory: StockTransferInventoryRow[], donors: ReadonlySet<string>, recipients: ReadonlySet<string>,
  donorPriority: ReadonlyMap<string, number> | undefined) {
  const transfers: StockTransferRow[] = [];
  const unmetDeficits: StockTransferUnmetDeficit[] = [];
  const conservation: StockTransferConservation[] = [];
  const network = new Map<string, StockTransferInventoryRow[]>();
  for (const row of inventory) {
    const group = network.get(row.sku);
    if (group) group.push(row);
    else network.set(row.sku, [row]);
  }
  const targets = (row: StockTransferInventoryRow) => row.rules.targetStock > row.availableAfter;
  for (const sku of [...network.keys()].sort(compareText)) {
    const rows = network.get(sku)!;
    const sending = rows.filter(row => donors.has(row.location) && surplus(row) > 0n);
    const receiving = rows.filter(row => recipients.has(row.location) && targets(row))
      .sort((a, b) => compareText(a.location, b.location));
    for (const recipient of receiving) {
      const candidates = sending.filter(donor => donor !== recipient && surplus(donor) > 0n).sort((a, b) =>
        donorPriority ? donorPriority.get(a.location)! - donorPriority.get(b.location)! :
          surplus(a) > surplus(b) ? -1 : surplus(a) < surplus(b) ? 1 : compareText(a.location, b.location));
      for (const donor of candidates) {
        if (!targets(recipient)) break;
        const pack = leastCommonMultiple(donor.rules.casePack, recipient.rules.casePack);
        const limit = min(surplus(donor), recipient.rules.targetStock - recipient.availableAfter);
        const quantity = limit / pack * pack;
        if (quantity < max(donor.rules.minTransferQty, recipient.rules.minTransferQty)) continue;
        const donorBefore = donor.availableAfter;
        const recipientBefore = recipient.availableAfter;
        const donorOnHandBefore = donor.onHandAfter;
        const recipientOnHandBefore = recipient.onHandAfter;
        donor.availableAfter -= quantity;
        donor.onHandAfter -= quantity;
        recipient.availableAfter += quantity;
        recipient.onHandAfter += quantity;
        transfers.push({ transferId: 'TR-' + String(transfers.length + 1).padStart(6, '0'),
          sku, fromLocation: donor.location, toLocation: recipient.location, quantity,
          donorBefore, donorAfter: donor.availableAfter, recipientBefore, recipientAfter: recipient.availableAfter,
          donorOnHandBefore, donorOnHandAfter: donor.onHandAfter, recipientOnHandBefore, recipientOnHandAfter: recipient.onHandAfter });
      }
      if (targets(recipient)) unmetDeficits.push({ sku, location: recipient.location, line: recipient.line,
        targetStock: recipient.rules.targetStock, available: recipient.availableAfter, quantity: recipient.rules.targetStock - recipient.availableAfter });
    }
    const before = rows.reduce((sum, row) => sum + row.onHandBefore, 0n);
    const after = rows.reduce((sum, row) => sum + row.onHandAfter, 0n);
    conservation.push({ sku, before, after, drift: after - before });
  }
  return { transfers, unmetDeficits, conservation };
}

const fingerprint = async ({ filename, bytes }: StockTransferSource) => ({ filename, byteLength: bytes.byteLength, sha256: await sha256(bytes) });

export async function buildStockTransfer(source: StockTransferSource, rules?: StockTransferRulesSource,
  options: StockTransferOptions = {}): Promise<StockTransferResult> {
  const { baseline, issues, rows } = readStockTransferBaseline(source);
  const baselineVerified = issues.length === 0;
  const ruleSheet = rules === undefined ? undefined : readStockTransferRules(rules);
  if (ruleSheet) issues.push(...ruleSheet.issues);
  const donors = selectLocations('Donor locations', options.donorLocations, baseline.locations, issues);
  const recipients = selectLocations('Recipient locations', options.recipientLocations, baseline.locations, issues);
  const priority = options.donorPriority === undefined ? undefined :
    new Map(options.donorPriority.map((location, rank) => [location, rank]));
  if (priority && (options.donorPriority!.length !== donors.size || priority.size !== donors.size ||
    [...donors].some(location => !priority.has(location)))) issues.push({ source: 'run', code: 'invalid-donor-priority',
      column: 'Donor priority', message: 'List every selected donor exactly once in the priority order.' });
  const { globalRules, inventory } = applyTransferRules(rows, ruleSheet, options, issues, baselineVerified);
  const plan = issues.length ? null : allocate(inventory, donors, recipients, priority);
  for (const proof of plan?.conservation ?? []) if (proof.drift !== 0n) issues.push({
    source: 'run', sku: proof.sku, code: 'inventory-conservation-failed', message: 'The network on-hand total drifted during replay.',
  });
  const changes = inventory.filter(row => row.onHandBefore !== row.onHandAfter);
  const nativeIssues: InventoryIssue[] = [];
  const pair = !issues.length && changes.length ? makeInventoryPair(baseline, new Set(changes.map(row => row.location)),
    changes.map(row => ({ sku: row.sku, baselineLine: row.line, currentRaw: row.onHandRaw, proposedQty: row.onHandAfter, status: 'changed' })),
    nativeIssues) : null;
  issues.push(...nativeIssues.map(issue => ({ ...issue, source: issue.source === 'baseline' ? 'baseline' as const : 'run' as const })));
  const pickList = !issues.length && plan ? exportTransferPickList(plan.transfers) : null;
  if (pickList && !pickList.bytes) issues.push({ source: 'run', code: 'pick-list-replay-failed',
    message: 'The serialized pick list did not replay against the exact planned rows.' });
  const status = issues.length ? 'blocked' : changes.length ? 'ready' : 'no-changes';
  const [baselinePrint, rulesPrint] = await Promise.all([fingerprint(source), rules && fingerprint(rules)]);
  const custody: StockTransferCustody = { baseline: baselinePrint, outputs: [] };
  if (rulesPrint) custody.rules = { ...rulesPrint, ...(ruleSheet?.selectedWorksheet ? { sheetName: ruleSheet.selectedWorksheet } : {}) };
  const pickListCsv = status === 'blocked' ? null : pickList?.bytes ?? null;
  const updateCsv = status === 'ready' ? pair?.updateCsv ?? null : null;
  const rollbackCsv = status === 'ready' ? pair?.rollbackCsv ?? null : null;
  const transfers = status === 'blocked' ? [] : plan!.transfers;
  const unmetDeficits = status === 'blocked' ? [] : plan!.unmetDeficits;
  const conservation = status === 'blocked' ? [] : plan!.conservation;
  const files = [
    [stockTransferFilenames.pickList, pickListCsv], [stockTransferFilenames.update, updateCsv], [stockTransferFilenames.rollback, rollbackCsv],
  ] as const;
  custody.outputs = await Promise.all(files.flatMap(([filename, bytes]) => bytes ? [fingerprint({ filename, bytes })] : []));
  const slipHtml = status === 'blocked' ? null : renderTransferSlip(transfers, unmetDeficits, custody, options.branding);
  if (slipHtml) custody.outputs.push(await fingerprint({ filename: stockTransferFilenames.html, bytes: utf8.encode(slipHtml) }));
  const restoredRows = status === 'ready' ? pair?.verification.restoredRows ?? 0 : 0;
  const verification = { checked: status === 'ready' && pair?.verification.checked === true, restoredRows,
    unchangedRows: status === 'blocked' ? 0 : baseline.records.length - restoredRows,
    pickListChecked: pickListCsv !== null, neutralized: pickListCsv !== null ? pickList!.neutralized : [] };
  const settings = { donorLocations: [...donors], recipientLocations: [...recipients], donorPriority: options.donorPriority ?? null,
    ...globalRules, requestedRulesSheet: rules?.sheetName ?? null };
  const inventoryEvidence = status === 'blocked' ? inventory.map(row => ({
    ...row, onHandAfter: row.onHandBefore, availableAfter: row.availableBefore,
  })) : inventory;
  const report = { status, issues, transfers, unmetDeficits, conservation, inventory: inventoryEvidence, custody, verification } as const;
  const auditJson = JSON.stringify({ schemaVersion: 1, ...report, settings },
    (_, value) => typeof value === 'bigint' ? String(value) : value, 2) + '\n';
  return { ...report, pickListCsv, updateCsv, rollbackCsv, auditJson, slipHtml };
}
