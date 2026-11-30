import { sha256 } from '../audit/custody';
import { decodeCsv, hasMalformedCsvQuotes, parseCsv, serializeCsv } from '../csv';
import { guardSpreadsheetCell } from '../formula-guard';
import { scanMenaCatalog } from '../mena-catalog/source';
import { baselinePrice, currenciesAgree, readAmount } from '../shopify-price-diff/prices';
import { preparePricing, preTierPricingRuleSchema } from '../shopify-price-diff/pricing-rules';
import { parseBaseline } from '../shopify-price-diff/source';
import type { SourceRow } from '../shopify-price-diff/types';
import { isScientific } from '../xlsx';
import { normalizeSupplierHeader, suggestSupplierColumn, supplierMapperFields, type SupplierMapperColumn,
  type SupplierMapperField, type SupplierMapperTarget } from './headers';
import { readSupplierMapperSource } from './source';

export { buildSupplierMapperDemo } from './demo';
export { normalizeSupplierHeader, supplierMapperFields, supplierMapperTargets } from './headers';
export type { SupplierMapperColumn, SupplierMapperField, SupplierMapperTarget } from './headers';
export { listSupplierMapperWorksheets, maxSupplierMapperSourceBytes } from './source';

export const supplierSourceCurrencies = ['CNY', 'USD', 'EUR'] as const;
export const supplierTargetCurrencies = ['SAR', 'AED', 'USD'] as const;
export const supplierRetailRoundings = ['none', 'ending-95', 'ending-99', 'nearest-whole'] as const;

export interface SupplierMapperPricing {
  sourceCurrency: typeof supplierSourceCurrencies[number];
  targetCurrency: typeof supplierTargetCurrencies[number];
  fxRate: string;
  rule: { mode: 'multiplier'; multiplier: string } | { mode: 'target-margin'; marginPercent: string };
  rounding?: typeof supplierRetailRoundings[number];
}

export interface SupplierMapperSource {
  filename: string;
  bytes: Uint8Array;
  worksheet?: string;
}

export interface SupplierMapperInput {
  target: SupplierMapperTarget;
  source: SupplierMapperSource;
  pricing: SupplierMapperPricing;
  overrides?: Readonly<Record<number, SupplierMapperField | 'ignore'>>;
}

const severities = ['BLOCKER', 'REVIEW_REQUIRED', 'WARNING'] as const;
export interface SupplierMapperDiagnostic {
  severity: typeof severities[number];
  code: string;
  line: number;
  column: string;
  message: string;
  value?: string;
  relatedLines?: readonly number[];
  sourceColumns?: readonly number[];
  sourceHeaderLine?: number;
}

export interface SupplierMapperResult {
  status: 'ready' | 'blocked';
  target: SupplierMapperTarget;
  filename: string;
  worksheet: string | null;
  headers: readonly string[];
  columns: readonly SupplierMapperColumn[];
  diagnostics: readonly SupplierMapperDiagnostic[];
  diagnosticCount: number;
  rowCount: number;
  output: { filename: string; bytes: Uint8Array } | null;
}

export const supplierMapperAuditFilename = 'supplier-map-audit.json';
const textEncoder = new TextEncoder();
const maxDetailedDiagnostics = 500;
const identifierControls = /[\p{Cc}\p{Cf}\u2028\u2029]/u;
const month = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const dateIdentifier = new RegExp('^(?:\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|\\d{1,2}[-/]\\d{1,2}[-/]\\d{2,4}|\\d{1,2}[-/\\s]' + month +
  '|' + month + '[-/\\s]\\d{1,2})$', 'i');
const containsValue = (row: SourceRow, index: number): boolean => {
  const cell = row.cells[index];
  return cell !== undefined && (cell.kind === 'formula' || cell.kind === 'unsupported' || (cell.value !== null && cell.value !== ''));
};

const normalizeDisplayText = (value: string): string => value.trim().replace(/\s+/gu, ' ');
const collisionKey = (value: string): string => normalizeDisplayText(value.normalize('NFKC')).toLowerCase();

export function normalizeSupplierList(value: string): string {
  const seen = new Set<string>();
  return value.split(/[,،，]/u).map(normalizeDisplayText).filter(item => {
    const key = collisionKey(item);
    if (key === '' || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(', ');
}

export function validateSupplierMapperPricing(pricing: SupplierMapperPricing) {
  const { sourceCurrency, targetCurrency, fxRate, rule, rounding } = pricing;
  if (!supplierSourceCurrencies.includes(sourceCurrency) || !supplierTargetCurrencies.includes(targetCurrency) ||
      (rounding === 'nearest-whole' && targetCurrency !== 'SAR')) {
    return { ok: false, message: 'Use CNY, USD or EUR as source and SAR, AED or USD as destination. Nearest whole is available only for SAR.' } as const;
  }
  const parsed = preTierPricingRuleSchema.safeParse({
    ...rule, rounding, fx: { sourceCurrency, storeCurrency: targetCurrency, fxRate },
  });
  return parsed.success && (rule.mode === 'multiplier' || rule.mode === 'target-margin') ? { ok: true, rule: parsed.data } as const :
    { ok: false, message: 'Enter a positive decimal exchange rate and multiplier, or a target margin from 0% to below 100%.' } as const;
}

function configurePricing(pricing: SupplierMapperPricing, add: (issue: SupplierMapperDiagnostic) => void) {
  const parsed = validateSupplierMapperPricing(pricing);
  if (parsed.ok) return preparePricing(parsed.rule);
  add({ severity: 'BLOCKER', code: 'invalid-pricing', line: 1, column: '(pricing)', message: parsed.message });
  return null;
}

function resolveColumns(
  target: SupplierMapperTarget, headers: string[], headerLine: number, rows: SourceRow[],
  overrides: SupplierMapperInput['overrides'], add: (issue: SupplierMapperDiagnostic) => void,
) {
  const profile = new Map(supplierMapperFields(target).map(option => [option.field, option]));
  const columns = headers.map((header, index) => suggestSupplierColumn(target, header, index + 1));
  const firstValues = new Map<number, SourceRow>();
  for (const row of rows) {
    for (const [index, cell] of row.cells.entries()) {
      if (!cell || !containsValue(row, index)) continue;
      if (!firstValues.has(index)) firstValues.set(index, row);
      if (index < columns.length) columns[index].nonemptyCount++;
    }
  }
  for (const [index, first] of firstValues) {
    if (index >= columns.length) add({ severity: 'BLOCKER', code: 'value-beyond-header', line: first.line, column: 'Column ' + (index + 1),
      message: 'A populated cell has no column in the header. Add and map its header, or remove it from the source.' });
  }
  for (const [position, selection] of Object.entries(overrides ?? {})) {
    const index = Number(position) - 1;
    const column = columns[index];
    if (!/^[1-9]\d*$/.test(position) || !column || (selection !== 'ignore' && !profile.has(selection))) {
      add({ severity: 'BLOCKER', code: 'invalid-override', line: headerLine, column: 'Column ' + position,
        message: 'Confirm a valid one-based source column and an available destination field, or mark the column ignored.' });
      continue;
    }
    column.confirmed = true;
    if (selection === 'ignore') {
      column.field = null;
      column.targetHeader = null;
      column.disposition = 'ignored';
    } else {
      if (column.field !== selection) column.confidence = 'unmapped';
      column.field = selection;
      column.targetHeader = profile.get(selection)!.targetHeader;
      column.disposition = 'mapped';
    }
  }
  const byField = new Map<SupplierMapperField, SupplierMapperColumn[]>();
  for (const [index, column] of columns.entries()) {
    if (column.field !== null) {
      const contenders = byField.get(column.field);
      if (contenders) contenders.push(column);
      else byField.set(column.field, [column]);
      continue;
    }
    const first = firstValues.get(index);
    const label = column.sourceHeader || 'Column ' + column.sourceIndex;
    if (column.disposition === 'ambiguous') {
      add({ severity: 'REVIEW_REQUIRED', code: 'ambiguous-header', line: headerLine, column: label,
        message: 'Confirm which destination field this header represents, or explicitly ignore it.' });
    } else if (first) {
      add({ severity: column.confirmed ? 'WARNING' : 'REVIEW_REQUIRED',
        code: column.confirmed ? 'ignored-nonempty-column' : 'unmapped-nonempty-column',
        line: first.line, column: label, sourceHeaderLine: headerLine, sourceColumns: [column.sourceIndex],
        message: column.confirmed ? 'This column will be excluded as explicitly confirmed.'
          : 'This column contains data. Confirm a mapping or explicitly ignore the column.',
      });
    }
  }
  const selected = new Map<SupplierMapperField, SupplierMapperColumn>();
  for (const [field, contenders] of byField) {
    if (contenders.length === 1) {
      selected.set(field, contenders[0]);
      continue;
    }
    for (const column of contenders) column.disposition = 'ambiguous';
    add({ severity: 'REVIEW_REQUIRED', code: 'competing-columns', line: headerLine,
      column: profile.get(field)?.targetHeader ?? field, sourceColumns: contenders.map(column => column.sourceIndex),
      message: 'More than one source column maps to this field. Explicitly remap or ignore the competing columns.' });
  }
  for (const option of profile.values()) {
    if (option.required && !byField.has(option.field)) {
      add({ severity: 'BLOCKER', code: 'missing-required-mapping', line: headerLine, column: option.targetHeader!,
        message: 'Provide a recognized header or confirm a source column for this required field.' });
    }
  }
  return { columns, selected };
}

type ProjectedRecord = { line: number; values: Partial<Record<SupplierMapperField, string>> };

function reportCollisions(projected: ProjectedRecord[], field: 'name' | 'sku', column: string, add: (issue: SupplierMapperDiagnostic) => void) {
  const exact = new Map<string, number[]>();
  const near = new Map<string, Map<string, number[]>>();
  for (const { line, values } of projected) {
    const raw = values[field] ?? '';
    if (!raw) continue;
    const key = collisionKey(raw);
    const lines = exact.get(key) ?? [];
    if (lines.length === 0) exact.set(key, lines);
    lines.push(line);
    const compact = normalizeSupplierHeader(raw);
    if (compact.length >= 2 && compact.length <= 256) {
      const groups = near.get(compact) ?? new Map();
      if (groups.size === 0) near.set(compact, groups);
      groups.set(key, lines);
    }
  }
  const noun = field === 'sku' ? 'SKU' : 'product title';
  for (const lines of exact.values()) {
    if (lines.length > 1) add({ severity: field === 'sku' ? 'BLOCKER' : 'WARNING',
      code: field === 'sku' ? 'duplicate-sku' : 'duplicate-title', line: lines[0], column, relatedLines: lines,
      message: 'The same normalized ' + noun + ' occurs on multiple source rows.' });
  }
  for (const groups of near.values()) {
    if (groups.size > 1) {
      const lines = [...groups.values()].flat().sort((a, b) => a - b);
      add({ severity: 'WARNING', code: field === 'sku' ? 'near-duplicate-sku' : 'near-duplicate-title',
        line: lines[0], column, relatedLines: lines,
        message: 'Different values share the same ' + noun + ' after punctuation and spacing are removed. The source rows remain separate.' });
    }
  }
}

const identityFields = new Set<SupplierMapperField>(['sku', 'supplierSku', 'barcode', 'handle', 'variant',
  'option1Name', 'option2Name', 'option2Value', 'option3Name', 'option3Value', 'size', 'weight']);
const exactTextFields = new Set<SupplierMapperField>(['sku', 'supplierSku', 'barcode', 'handle']);
const numericFields = new Set<SupplierMapperField>(['price', 'quantity', 'weight', 'weightGrams']);
const unsignedInteger = /^\d{1,64}(?![\s\S])/;

function projectRows(
  rows: SourceRow[], selected: ReadonlyMap<SupplierMapperField, SupplierMapperColumn>, target: SupplierMapperTarget,
  pricing: SupplierMapperPricing, calculate: NonNullable<ReturnType<typeof configurePricing>>, add: (issue: SupplierMapperDiagnostic) => void,
): ProjectedRecord[] {
  const shopify = target === 'shopify-products';
  const optionOne = selected.get('variant');
  const nativeVariant = optionOne !== undefined && normalizeSupplierHeader(optionOne.sourceHeader) === 'option1value';
  let previousHandle = '';
  return rows.map(row => {
    const { line } = row;
    const values: ProjectedRecord['values'] = {};
    const finding = (field: SupplierMapperField, code: string, message: string, value?: string) =>
      add({ severity: 'BLOCKER', code, line, column: selected.get(field)?.sourceHeader || field, value, message });
    for (const [field, { sourceIndex }] of selected) {
      const cell = row.cells[sourceIndex - 1];
      const value = cell?.value ?? '';
      if (cell?.kind === 'formula' || cell?.kind === 'unsupported' || cell?.scientific ||
          (cell?.kind === 'number' && !numericFields.has(field))) {
        finding(field, 'unsafe-source-cell', 'Recover the original cell. Formulas, reformatted numbers, unsupported cells and numeric spreadsheet identifiers cannot prove the original text.', value);
        continue;
      }
      if (guardSpreadsheetCell(value) !== value ||
          (identityFields.has(field) && identifierControls.test(value)) ||
          (exactTextFields.has(field) && (value !== value.trim() || isScientific(value) || dateIdentifier.test(value)))) {
        finding(field, 'unsafe-source-value', 'Verify the original text. This value has a spreadsheet formula, date, scientific notation, hidden characters or ambiguous identifier spacing.', value);
        continue;
      }
      if (field === 'price') {
        const amount = baselinePrice.test(value.trim()) ? readAmount(value) : null;
        const computed = amount && (!cell?.currency || currenciesAgree([cell.currency, pricing.sourceCurrency])) ? calculate(amount) : null;
        if (!computed) finding(field, 'invalid-supplier-cost', 'Enter a positive plain decimal cost in the declared source currency that produces a positive retail price.', value);
        else values.price = computed.text;
      } else if (field === 'currency') {
        if (value !== '' && value.trim().toUpperCase() !== pricing.sourceCurrency) {
          finding(field, 'source-currency-mismatch', 'The supplier row currency differs from the explicitly selected source currency.', value);
        }
      } else if (field === 'quantity' || field === 'weightGrams') {
        const text = value.trim();
        if (text !== '' && !unsignedInteger.test(text) && !(field === 'quantity' && target === 'zid-v1' && text === 'infinite')) {
          finding(field, 'invalid-' + field, 'Use a nonnegative whole quantity or weight, or the exact Zid stock token “infinite” where applicable.', value);
        }
        values[field] = text;
      } else if ((field === 'variant' && (!shopify || !nativeVariant)) || field === 'tags') {
        const normalized = normalizeSupplierList(value);
        if (field === 'variant' && shopify && normalized.includes(', ')) {
          finding(field, 'multiple-shopify-variants', 'Use separate native Shopify variant records with their own SKUs and option columns.', value);
        }
        if (guardSpreadsheetCell(normalized) !== normalized) {
          finding(field, 'unsafe-normalized-value', 'Remove spreadsheet formula text from the normalized list.', value);
        }
        values[field] = normalized;
      } else if (field === 'name' || field === 'vendor') {
        values[field] = normalizeDisplayText(value);
      } else if (field === 'images') {
        const links = value.split(',').map(link => link.trim());
        const images = links.join(',');
        if (value !== '' && (links.some(link => !/^https?:\/\/[^\s\\]+$/i.test(link) || !URL.canParse(link)) || (shopify && links.length !== 1))) {
          finding(field, 'invalid-images', shopify ? 'Provide one complete HTTP or HTTPS image URL per Shopify product row.'
            : 'Provide complete HTTP or HTTPS image URLs separated by commas.', value);
        }
        values.images = images;
      } else {
        values[field] = value;
      }
    }
    if (!values.sku) finding('sku', 'missing-sku', 'Enter this product or variant’s exact nonempty text SKU.');
    if (shopify) {
      if (!selected.has('handle') && values.sku) {
        const suffix = /^[0-9]+$/.test(values.sku) ? values.sku
          : 'x-' + Array.from(textEncoder.encode(values.sku), byte => byte.toString(16).padStart(2, '0')).join('');
        values.handle = 'sku-' + suffix;
      }
      if (!values.handle || values.handle.length > 255 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(values.handle)) {
        finding('handle', 'invalid-shopify-handle', 'Use an explicit lowercase Shopify handle with letters, digits and hyphens, or provide a shorter SKU.', values.handle);
      }
      const sibling = Boolean(values.handle) && previousHandle === values.handle;
      if (!sibling && !values.name) finding('name', 'missing-name', 'Enter the product title on its first Shopify row.');
      previousHandle = values.handle ?? '';
      if (!selected.has('variant')) values.variant = 'Default Title';
      if (!sibling && !selected.has('option1Name')) values.option1Name = selected.has('variant') ? 'Variant' : 'Title';
      if (!selected.has('inventoryTracker') && values.quantity) values.inventoryTracker = 'shopify';
      if (values.inventoryTracker && values.inventoryTracker !== 'shopify') {
        finding('inventoryTracker', 'invalid-inventory-tracker', 'Use the exact “shopify” inventory tracker or leave its field blank.', values.inventoryTracker);
      }
      if (values.quantity && !values.inventoryTracker) {
        finding('inventoryTracker', 'untracked-quantity', 'Confirm Shopify inventory tracking for this populated quantity.');
      }
    } else if (!values.name) {
      finding('name', 'missing-name', 'Enter this product’s name.');
    }
    if (!shopify) values.currency = pricing.targetCurrency;
    return { line, values };
  });
}

export function mapSupplierCatalog(input: SupplierMapperInput): SupplierMapperResult {
  const { target, source, pricing, overrides } = input;
  const retained: Record<SupplierMapperDiagnostic['severity'], SupplierMapperDiagnostic[]> = {
    BLOCKER: [], REVIEW_REQUIRED: [], WARNING: [],
  };
  let diagnosticCount = 0;
  const add = (issue: SupplierMapperDiagnostic) => {
    diagnosticCount++;
    if (retained[issue.severity].length < maxDetailedDiagnostics) retained[issue.severity].push(issue);
  };
  const { headers, headerLine, rows, worksheet } = readSupplierMapperSource(source, add);
  const { columns, selected } = resolveColumns(target, headers, headerLine, rows, overrides, add);
  const calculate = configurePricing(pricing, add);
  const shopify = target === 'shopify-products';
  const blocked = () => retained.BLOCKER.length !== 0 || retained.REVIEW_REQUIRED.length !== 0;
  let output: SupplierMapperResult['output'] = null;
  if (headers.length > 0 && rows.length === 0) add({ severity: 'BLOCKER', code: 'missing-data-rows', line: headerLine,
    column: '(file)', message: 'Provide at least one supplier record after the header.' });
  if (calculate && !blocked()) {
    const projected = projectRows(rows, selected, target, pricing, calculate, add);
    for (const field of ['sku', 'name'] as const) reportCollisions(projected, field, selected.get(field)!.sourceHeader, add);
    if (!blocked()) {
      const outputFields = supplierMapperFields(target).filter(({ field, targetHeader }) => targetHeader !== null &&
        (selected.has(field) || field === 'currency' || (shopify &&
          (field === 'handle' || field === 'variant' || field === 'option1Name' || (field === 'inventoryTracker' && selected.has('quantity'))))));
      const outputHeaders = outputFields.map(({ targetHeader }) => targetHeader!);
      const outputRows = projected.map(({ values }) => outputFields.map(({ field }) => values[field] ?? ''));
      const bytes = textEncoder.encode('\uFEFF' + serializeCsv(outputHeaders, outputRows, target));
      const filename = target + '-supplier-map.csv';
      const checked = parseCsv(decodeCsv(bytes).text).records;
      const expected = [outputHeaders, ...outputRows];
      if (checked.length !== expected.length || checked.some((record, index) => record.parseError ||
          hasMalformedCsvQuotes(record, ',') || record.cells.length !== expected[index].length ||
          record.cells.some((value, column) => value !== expected[index][column]))) {
        add({ severity: 'BLOCKER', code: 'output-roundtrip', line: headerLine, column: '(output)',
          message: 'The proposed output did not re-parse to the intended cells.' });
      } else {
        const sourceLineByOutput = new Map(checked.slice(1).map(({ line }, index) => [line, projected[index].line]));
        if (shopify) {
          for (const issue of parseBaseline(bytes, filename).issues) {
            add({ severity: 'BLOCKER', code: 'target-' + issue.code, line: sourceLineByOutput.get(issue.row ?? 1) ?? headerLine,
              column: issue.column ?? '(output)', message: issue.message,
              ...(issue.rows.length ? { relatedLines: issue.rows.map(line => sourceLineByOutput.get(line) ?? headerLine) } : {}) });
          }
        } else {
          const scanned = scanMenaCatalog({ bytes, filename }, target, 'current');
          for (const issue of scanned.diagnostics) {
            add({ severity: 'BLOCKER', code: 'target-' + issue.code, line: sourceLineByOutput.get(issue.rowNumber) ?? headerLine,
              column: issue.column, message: issue.message, value: issue.before });
          }
          const checkedCount = Object.values(scanned.counts).reduce((total, count) => total + count, 0);
          diagnosticCount += checkedCount - scanned.diagnostics.length;
        }
        if (!blocked()) output = { filename, bytes };
      }
    }
  }
  return { status: output ? 'ready' : 'blocked', target, filename: source.filename, worksheet, rowCount: rows.length,
    headers, columns, diagnostics: severities.flatMap(severity => retained[severity]).slice(0, maxDetailedDiagnostics),
    diagnosticCount, output };
}

export async function createSupplierMapperAudit(input: SupplierMapperInput, result: SupplierMapperResult): Promise<string> {
  const { output, ...review } = result;
  return JSON.stringify({ version: 1, ...review, pricing: input.pricing,
    source: { filename: result.filename, requestedWorksheet: input.source.worksheet ?? null,
      byteLength: input.source.bytes.byteLength, sha256: await sha256(input.source.bytes) },
    output: output && { filename: output.filename, byteLength: output.bytes.byteLength, sha256: await sha256(output.bytes) },
  }, null, 2) + '\n';
}
