import { currentHeader, inventoryIdentity, newHeader, readInventoryBaseline, readInventorySupplier } from '../inventory-sync/source';
import { exactSku, literalNumber } from '../purchase-order/source';
import { addLine } from '../shopify-price-diff/source';
import type { StockTransferInventoryRow, StockTransferIssue, StockTransferOptions, StockTransferRules,
  StockTransferRulesSource, StockTransferSource } from './types';

const states = ['Available', 'Committed', 'Unavailable', 'Incoming'] as const;
type State = typeof states[number];

const ruleFields = {
  safetyReserve: 'Safety Reserve', targetStock: 'Target Stock', casePack: 'Case Pack', minTransferQty: 'Min Transfer Qty',
} as const;
type RuleField = keyof typeof ruleFields;
const ruleKeys = Object.keys(ruleFields) as RuleField[];
const defaults: StockTransferRules = { safetyReserve: 0n, targetStock: 0n, casePack: 1n, minTransferQty: 1n };
const minimum = (field: RuleField) => field === 'casePack' || field === 'minTransferQty' ? 1n : 0n;
const whole = (value: string) => /^\d{1,64}(?![\s\S])/.test(value) ? BigInt(value) : null;
const headerKey = (label: string) => label.trim().toLowerCase();
const rowKey = (sku: string, location: string) => JSON.stringify([sku, location]);

export function readStockTransferBaseline(source: StockTransferSource) {
  const baseline = readInventoryBaseline(source, true);
  const issues: StockTransferIssue[] = baseline.issues.map(issue => ({ ...issue, source: 'baseline' }));
  const rows: Omit<StockTransferInventoryRow, 'rules' | 'ruleLine'>[] = [];
  const { records, headerLine } = baseline;
  if (issues.length) return { baseline, issues, rows };
  const columns = new Map<State, { name: string; position: number }>();
  for (const state of states) {
    const key = state.toLowerCase();
    const matches = [...baseline.columns].filter(([name]) => [key, key + ' (not editable)'].includes(headerKey(name)));
    if (matches.length > 1) issues.push({ source: 'baseline', code: 'ambiguous-inventory-state', line: headerLine,
      column: state, message: `Keep one unambiguous ${state} column.` });
    if (matches.length === 1) {
      const [[name, position]] = matches;
      columns.set(state, { name, position });
    }
  }
  if (issues.length) return { baseline, issues, rows };
  if (!columns.has('Available') && !(columns.has('Committed') && columns.has('Unavailable'))) {
    issues.push({ source: 'baseline', code: 'missing-availability-evidence', line: headerLine, column: 'Available',
      message: 'Provide Available or both Committed and Unavailable to prove transferable stock.' });
  }
  if (records.length === 0) issues.push({ source: 'baseline', code: 'missing-inventory-rows', line: headerLine,
    message: 'Provide an inventory snapshot with at least one location row.' });
  if (issues.length) return { baseline, issues, rows };

  const identities = records.map(record => ({ record, ...inventoryIdentity(record, baseline.columns) }));
  const depths = new Map<string, number>();
  for (const { handle, declaredDepth } of identities) depths.set(handle, Math.max(depths.get(handle) ?? 0, declaredDepth));
  const skuLines = new Map<string, number[]>();
  const identityLines = new Map<string, number[]>();
  type IdentityEvidence = { identifiers: Set<string>; locations: Set<string>; lines: number[] };
  const variantsBySku = new Map<string, IdentityEvidence>();
  const skusByVariant = new Map<string, IdentityEvidence>();
  const bindIdentity = (group: Map<string, IdentityEvidence>, key: string, identifier: string, location: string, line: number) => {
    const entry = group.get(key);
    if (entry) {
      entry.identifiers.add(identifier);
      entry.locations.add(location);
      entry.lines.push(line);
    } else group.set(key, { identifiers: new Set([identifier]), locations: new Set([location]), lines: [line] });
  };
  for (const { record, sku, location, key, currentRaw, options, valid, optionDepth, handle } of identities) {
    const { line } = record;
    const evidence = { source: 'baseline', sku, location, line } as const;
    const validSku = exactSku({ value: sku, kind: 'text' });
    const validVariant = valid && optionDepth === depths.get(handle);
    if (!validSku) issues.push({ ...evidence, code: 'invalid-inventory-sku', column: 'SKU', value: sku,
      message: 'Provide an exact nonempty SKU rather than a scientific-notation value.' });
    else addLine(skuLines, rowKey(sku, location), line);
    if (!validVariant) issues.push({ ...evidence, code: 'invalid-native-identity',
      message: 'Provide the exact Shopify handle and all required variant option values.' });
    else addLine(identityLines, key, line);
    if (validSku && validVariant) {
      const variant = JSON.stringify([handle, ...options]);
      bindIdentity(variantsBySku, sku, variant, location, line);
      bindIdentity(skusByVariant, variant, sku, location, line);
    }

    const beforeStates = new Map<State, bigint>();
    const onHand = whole(currentRaw);
    if (onHand === null) issues.push({ ...evidence, code: 'invalid-on-hand', column: currentHeader, value: currentRaw,
      message: 'On hand (current) needs a nonnegative whole-number value of up to 64 digits.' });
    for (const [state, { name, position }] of columns) {
      const value = record.cells[position];
      const parsed = whole(value);
      if (parsed === null) issues.push({ ...evidence, code: 'invalid-inventory-state', column: name, value,
        message: `${name} needs a nonnegative whole-number value of up to 64 digits.` });
      else beforeStates.set(state, parsed);
    }
    if (onHand === null || beforeStates.size !== columns.size) continue;
    const declaredAvailable = beforeStates.get('Available');
    const committed = beforeStates.get('Committed') ?? null;
    const unavailable = beforeStates.get('Unavailable') ?? null;
    const reserved = (committed ?? 0n) + (unavailable ?? 0n);
    const available = declaredAvailable ?? onHand - reserved;
    if (available < 0n || available + reserved > onHand ||
      committed !== null && unavailable !== null && available + reserved !== onHand) {
      issues.push({ ...evidence, code: 'contradictory-inventory-states', column: 'Available',
        message: 'Available, Committed and Unavailable must agree with On hand (current) wherever their values are known.',
        value: JSON.stringify({ onHand: currentRaw, available: declaredAvailable?.toString() ?? null,
          committed: committed?.toString() ?? null, unavailable: unavailable?.toString() ?? null }) });
      continue;
    }
    const pending = record.cells[baseline.columns.get(newHeader) ?? -1];
    rows.push({ sku, location, line, onHandRaw: currentRaw, onHandBefore: onHand, onHandAfter: onHand,
      availableBefore: available, availableAfter: available, availabilityBasis: declaredAvailable === undefined ? 'derived' : 'explicit',
      committed, unavailable, incoming: beforeStates.get('Incoming') ?? null, pendingOnHandNew: pending || null });
  }
  for (const [key, lines] of skuLines) {
    if (lines.length < 2) continue;
    const [sku, location]: [string, string] = JSON.parse(key);
    issues.push({ source: 'baseline', code: 'duplicate-baseline-sku-location', sku, location, line: lines[0], lines,
      message: 'This exact SKU is repeated at the same Shopify location.' });
  }
  for (const [value, lines] of identityLines) {
    if (lines.length < 2) continue;
    issues.push({ source: 'baseline', code: 'duplicate-native-identity', value, line: lines[0], lines,
      message: 'This Shopify handle and variant option combination is repeated at the same location.' });
  }
  for (const [sku, { identifiers, locations, lines }] of variantsBySku) {
    if (identifiers.size < 2 || locations.size < 2) continue;
    issues.push({ source: 'baseline', code: 'sku-variant-conflict', sku, column: 'SKU', line: lines[0], lines,
      message: 'This exact SKU identifies different Shopify handle and option combinations across locations.' });
  }
  for (const [value, { identifiers, locations, lines }] of skusByVariant) {
    if (identifiers.size < 2 || locations.size < 2) continue;
    issues.push({ source: 'baseline', code: 'variant-sku-conflict', value, column: 'SKU', line: lines[0], lines,
      message: 'This Shopify handle and option combination uses different SKU text across locations.' });
  }
  return { baseline, issues, rows };
}

export function readStockTransferRules(source: StockTransferRulesSource) {
  const sheet = readInventorySupplier(source, { strictQuotes: true, selectSoleSheet: true });
  const issues: StockTransferIssue[] = sheet.issues.map(issue => ({ ...issue, source: 'rules',
    code: issue.code.replace(/^supplier-/, 'rules-'),
    message: issue.message.replace('XLSX suppliers', 'XLSX rules workbooks').replace(/\bsupplier\b/g, 'rules') }));
  const { headers, headerLine, rows, sheetNames, selectedWorksheet } = sheet;
  const terms = new Map<string, { line: number; rules: Partial<StockTransferRules> }>();
  if (issues.length) return { issues, sheetNames, selectedWorksheet, terms };
  const fields = ['SKU', 'Location', ...Object.values(ruleFields)];
  const known = new Set(fields.map(headerKey));
  for (const column of headers) if (headerKey(column) && !known.has(headerKey(column))) issues.push({
    source: 'rules', code: 'unknown-rules-column', column, line: headerLine, message: 'Use one of the supported stock-transfer rules columns.',
  });
  const indexes = new Map<string, number>();
  for (const field of fields) {
    const matches = headers.flatMap((label, index) => headerKey(label) === headerKey(field) ? [index] : []);
    if (matches.length === 1) indexes.set(field, matches[0]);
    else if (matches.length > 1 || field === 'SKU' || field === 'Location') issues.push({ source: 'rules', line: headerLine,
      column: field, code: matches.length ? 'duplicate-rules-column' : 'missing-rules-column',
      message: `Provide one unambiguous ${field} column in the rules sheet.` });
  }
  if (issues.length) return { issues, sheetNames, selectedWorksheet, terms };
  const linesByKey = new Map<string, number[]>();
  for (const { line, cells } of rows) {
    const skuCell = cells[indexes.get('SKU')!];
    const locationCell = cells[indexes.get('Location')!];
    const validSku = exactSku(skuCell);
    const location = locationCell?.kind === 'text' ? locationCell.value : null;
    if (!validSku || location === null || location.trim() === '') {
      const column = !validSku ? 'SKU' : 'Location';
      issues.push({ source: 'rules', code: 'invalid-rules-identity', line, column,
        message: 'Store the exact nonempty SKU and Shopify location as text in the rules.' });
      continue;
    }
    const sku = skuCell.value;
    const key = rowKey(sku, location);
    addLine(linesByKey, key, line);
    const rules: Partial<StockTransferRules> = {};
    for (const field of ruleKeys) {
      const column = ruleFields[field];
      const cell = cells[indexes.get(column) ?? -1];
      if (cell === undefined || cell.kind === 'missing' || (cell.kind === 'text' && cell.value === '')) continue;
      const value = literalNumber(cell) && !cell.currency && !cell.percentFormat && cell.value !== null ? whole(cell.value) : null;
      if (value === null || value < minimum(field)) issues.push({ source: 'rules', code: 'invalid-' + fieldCode(field),
        line, sku, location, column, value: cell.value ?? '', message: ruleMessage(field) });
      else rules[field] = value;
    }
    terms.set(key, { line, rules });
  }
  for (const [key, lines] of linesByKey) {
    if (lines.length < 2) continue;
    const [sku, location]: [string, string] = JSON.parse(key);
    issues.push({ source: 'rules', code: 'duplicate-rules-sku-location', sku, location, line: lines[0], lines,
      message: 'Use one rules row per exact SKU and Shopify location.' });
  }
  return { issues, sheetNames, selectedWorksheet, terms };
}

const fieldCode = (field: RuleField) => ruleFields[field].toLowerCase().replaceAll(' ', '-');
const ruleMessage = (field: RuleField) => `${ruleFields[field]} needs a ${minimum(field) === 1n ? 'positive' : 'nonnegative'} whole number of up to 64 digits.`;

export function applyTransferRules(rows: ReturnType<typeof readStockTransferBaseline>['rows'],
  sheet: ReturnType<typeof readStockTransferRules> | undefined, options: StockTransferOptions,
  issues: StockTransferIssue[], baselineVerified: boolean) {
  const globalRules = { ...defaults };
  for (const field of ruleKeys) {
    const raw = options[field];
    if (raw === undefined) continue;
    const value = whole(raw);
    if (value === null || value < minimum(field)) issues.push({ source: 'run', code: 'invalid-' + fieldCode(field),
      column: ruleFields[field], value: raw, message: ruleMessage(field) });
    else globalRules[field] = value;
  }
  const unmatched = new Map(sheet?.terms);
  const inventory = rows.map(row => {
    const key = rowKey(row.sku, row.location);
    const term = unmatched.get(key);
    unmatched.delete(key);
    return { ...row, rules: { ...globalRules, ...term?.rules }, ...(term ? { ruleLine: term.line } : {}) };
  });
  if (baselineVerified && sheet && !sheet.issues.length) for (const [key, { line }] of unmatched) {
    const [sku, location]: [string, string] = JSON.parse(key);
    issues.push({ source: 'rules', code: 'unknown-rules-sku-location', sku, location, line,
      message: 'This exact SKU and location pair is absent from the Shopify snapshot.' });
  }
  return { globalRules, inventory };
}
