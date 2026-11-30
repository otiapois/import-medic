import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, parse, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { creditDebitConventions } from '../src/core/accounting/categorization-rules';
import { amazonFileExtension } from '../src/core/amazon-price-diff';
import { sha256, type RepairCustody } from '../src/core/audit/custody';
import { cliModes, createCustodyManifest, dispatchCli, importPlatforms, storePlatforms, type CliArtifact, type CliInventorySupplier, type CliRequest, type DeltaSource, type PriceSupplier } from '../src/core/cli/dispatch';
import { isSafeFileName, isSafeLocalPath } from '../src/core/cli/paths';
import { maxSheetDiffSourceBytes } from '../src/core/diff/sheet-diff';
import { encodingOverrides, maxEncodingSourceBytes, transcodeDelimiterByName, transcodeDelimiterNames } from '../src/core/encoding/mojibake-inspector';
import { PLATFORM_IDS, repairCsvWithBytes } from '../src/core/index';
import { inlineRepairKinds } from '../src/core/inline-repair/engine';
import { allocationMethods, dutyBases } from '../src/core/landed-cost/allocator';
import { maxMenaCatalogSourceBytes } from '../src/core/mena-catalog/engine';
import { mergeAlignments, mergeDuplicatePolicies } from '../src/core/merge/multi-file-merger';
import { orderPicklistChannels } from '../src/core/order-picklist/types';
import { purchaseOrderPolicies } from '../src/core/purchase-order/engine';
import { altTextLanguages, altTextPlatforms, maxAltTextSourceBytes } from '../src/core/seo-alt/alt-text-auditor';
import { hasDuplicateKeys, profileText } from '../src/core/shopify-price-diff/settings-validation';
import { conflictPolicies } from '../src/core/shopify-price-diff/types';
import { parseWorkspaceProfile } from '../src/core/shopify-price-diff/workspace-profile';
import { maxSupplierMapperSourceBytes, supplierMapperFields, supplierMapperTargets, supplierRetailRoundings,
  supplierSourceCurrencies, supplierTargetCurrencies, type SupplierMapperField } from '../src/core/supplier-mapper/engine';
import { vatPresetIds } from '../src/core/vat-audit/engine';
import { storeCsvStarterTargets } from '../src/core/templates/store-csv-starters';
import { wholesaleSettings } from '../src/core/wholesale-pricelist/engine';

const usage = `Usage: npm run repair-cli -- --platform <${PLATFORM_IDS.join('|')}> <input.csv>
  --output <repaired.csv>              Write CSV to a new file (default: stdout)
  --audit <audit.json>                 Write JSON audit to a new file
  --date-order <auto|MDY|DMY>           Source date order
  --qbo-layout <3col|4col>               QuickBooks output layout
  --qbo-credit-debit <auto|bank|intuit>  Source Credit/Debit convention
  --stripe-paypal-output <accounting|quickbooks-3col>
  --stripe-paypal-fee-convention <auto|deduction|signed-movement>
  --exclude-paypal-memo                 Exclude PayPal rows without balance impact`;

const cliOptions = z.object({
  platform: z.enum(PLATFORM_IDS),
  dateOrder: z.enum(['auto', 'MDY', 'DMY']).optional(),
  qboLayout: z.enum(['3col', '4col']).optional(),
  qboCreditDebit: z.enum(['auto', 'bank', 'intuit']).optional(),
  stripePayPalOutput: z.enum(['accounting', 'quickbooks-3col']).optional(),
  stripePayPalFeeConvention: z.enum(['auto', 'deduction', 'signed-movement']).optional(),
  excludePayPalMemo: z.boolean().optional(),
});

async function legacyMain() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      platform: { type: 'string' },
      output: { type: 'string' },
      audit: { type: 'string' },
      'date-order': { type: 'string' },
      'qbo-layout': { type: 'string' },
      'qbo-credit-debit': { type: 'string' },
      'stripe-paypal-output': { type: 'string' },
      'stripe-paypal-fee-convention': { type: 'string' },
      'exclude-paypal-memo': { type: 'boolean' },
    },
  });
  if (values.help) {
    process.stdout.write(`${usage}\n`);
    return;
  }
  if (positionals.length !== 1) throw new Error('Provide exactly one CSV input path. Run with --help for available options.');

  const { platform, ...options } = cliOptions.parse({
    platform: values.platform,
    dateOrder: values['date-order'],
    qboLayout: values['qbo-layout'],
    qboCreditDebit: values['qbo-credit-debit'],
    stripePayPalOutput: values['stripe-paypal-output'],
    stripePayPalFeeConvention: values['stripe-paypal-fee-convention'],
    excludePayPalMemo: values['exclude-paypal-memo'],
  });
  const input = positionals[0];
  const sourceBytes = readFileSync(input);
  const { result, verifiedBytes } = repairCsvWithBytes(sourceBytes, basename(input), platform, options, []);
  if (values.audit) {
    const [sourceSha256, repairedCsvSha256] = await Promise.all([
      sha256(sourceBytes),
      verifiedBytes ? sha256(verifiedBytes) : undefined,
    ]);
    const custody: RepairCustody = { sourceSha256, repairedCsvSha256 };
    const { repairedCsv, rows, ...audit } = result;
    writeFileSync(values.audit, `${JSON.stringify({ ...audit, rowCount: rows.length, custody }, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  }
  if (verifiedBytes) {
    if (values.output) writeFileSync(values.output, verifiedBytes, { flag: 'wx' });
    else process.stdout.write(verifiedBytes);
  }
  process.stderr.write(`${result.rows.length} data rows, ${result.removedRows.length} removed, ${result.needsManualReviewCount} review items. ${result.canDownload ? 'CSV export validated.' : 'CSV export blocked.'}\n`);
  if (result.needsManualReviewCount > 0) process.exitCode = 2;
}

const repairFlags = ['date-order', 'qbo-layout', 'qbo-credit-debit', 'stripe-paypal-output', 'stripe-paypal-fee-convention', 'exclude-paypal-memo', 'formula-guard'];
const supplierFlags = ['supplier', 'sheet', 'sheet-b64', 'recipe', 'label', 'label-b64'];
const inventorySupplierFlags = ['supplier', 'sheet', 'sheet-b64', 'sku-column', 'sku-column-b64', 'quantity-column', 'quantity-column-b64'];
const orderSupplierFlags = ['supplier', 'sheet', 'sheet-b64', 'supplier-label', 'supplier-label-b64'];
const mergeSourceFlags = ['source', 'sheet', 'sheet-b64'];
const sheetDiffSelectionFlags = ['baseline-sheet', 'updated-sheet', 'key-column', 'baseline-key-column', 'updated-key-column'];
const periodFlags = ['period', ...['period-label', 'period-sheet', 'period-sku-column', 'period-cost-column']
  .flatMap((name) => [name, name + '-b64'])];
const checks = ['mapping', 'currency', 'fx'] as const;
const deltaSides = ['previous', 'next'] as const;
const deltaFields = { skuColumn: 'sku', costColumn: 'cost', inventoryColumn: 'inventory' } as const;
const deltaFlags = deltaSides.flatMap(side => [side, `${side}-sheet`, `${side}-sheet-b64`,
  ...Object.values(deltaFields).flatMap(field => [`${side}-${field}-column`, `${side}-${field}-column-b64`])]);
const scopeFlags = ['sku-prefix', 'sku', 'handle', 'tag'];
const transferLocations = ['donor-location', 'recipient-location', 'donor-priority'].flatMap(name => [name, name + '-b64']);
const modeFlags = {
  'transcode-utf8': ['input', 'source-encoding', 'delimiter'],
  'starter-template': ['target'],
  'sheet-diff': ['baseline', 'updated', ...sheetDiffSelectionFlags.flatMap(flag => [flag, `${flag}-b64`])],
  'alt-text-audit': ['source', 'platform', 'language', 'alt-column', 'alt-column-b64'],
  repair: ['platform', 'generated-at', ...repairFlags],
  'price-diff': ['platform', 'baseline', ...supplierFlags, 'bom', 'bom-pricing-supplier', 'market', 'market-b64',
    'store-label', 'store-label-b64', ...checks.flatMap(check => [`confirm-${check}`, `confirm-${check}-supplier`]),
    'conflict-policy', 'confirm-conflict-policy', 'resolutions-b64'],
  verify: ['platform', 'baseline', 'candidate', 'matched-update'],
  promo: ['platform', 'baseline', 'discount-mode', 'discount-amount', 'minimum-retail', 'rounding', 'preserve-higher-compare-at',
    ...scopeFlags.flatMap(flag => [flag, `${flag}-b64`]), 'skip-line', 'cost-check', 'cost-sheet', 'store-label', 'store-label-b64'],
  'supplier-delta': deltaFlags,
  'inventory-sync': ['baseline', ...inventorySupplierFlags, 'target-location', 'target-location-b64', 'reserve-units',
    'zero-out-threshold', 'max-cap', 'approve-large-drop'],
  'cost-creep': [...periodFlags, 'creep-threshold-percent', 'currency', 'baseline', 'baseline-currency',
    'baseline-sku-column', 'baseline-sku-column-b64', 'baseline-retail-column', 'baseline-retail-column-b64', 'workspace-profile'],
  'purchase-order': ['baseline', ...orderSupplierFlags, 'reorder-point', 'target-stock', 'supplier-policy',
    'target-location', 'target-location-b64', 'po-reference', 'po-reference-b64', 'workspace-profile'],
  categorize: ['rules', 'currency', 'credit-debit-convention', 'workspace-profile'],
  'wholesale-sheet': ['platform', 'baseline', 'options', 'cost-sheet', 'cost-sheet-tab', 'cost-sheet-tab-b64', 'workspace-profile'],
  'catalog-hygiene': ['platform', 'source', 'second', 'second-platform', 'trim-skus', 'strip-zero-width', 'workspace-profile'],
  'reconcile-payouts': ['payouts', 'bank', 'max-lag-days', 'payout-currency', 'bank-currency', 'workspace-profile'],
  'landed-cost': ['invoice', 'invoice-sheet', 'invoice-sheet-b64', 'currency', 'source-currency', 'fx-rate', 'method', 'duty-base',
    'freight-cents', 'insurance-cents', 'handling-cents', 'other-charges-cents', 'workspace-profile'],
  'stock-transfer': ['baseline', 'rules', 'rules-sheet', 'rules-sheet-b64', ...transferLocations,
    'safety-reserve', 'target-stock', 'case-pack', 'min-transfer-qty', 'workspace-profile'],
  'rma-reconcile': ['orders', 'inspection', 'refunds', 'workspace-profile'],
  'vat-audit': ['ledger', 'vat-preset', 'rate-schedule', 'allow-sequence-gaps', 'allow-one-cent-tolerance', 'workspace-profile'],
  'reorder-forecast': ['velocity', 'supplier-lead-time', 'sheet', 'sheet-b64', 'safety-buffer-days', 'target-cover-days', 'workspace-profile'],
  'mena-preflight': ['preset', 'input', 'baseline', 'max-chunk-bytes', 'max-rows-per-chunk', 'strict'],
  'apply-patches': ['preset', 'input', 'patches', 'baseline', 'max-chunk-bytes', 'max-rows-per-chunk'],
  'order-picklist': ['order', 'stock', 'allow-partial-pick', 'workspace-profile'],
  'supplier-map': ['target', 'input', 'worksheet', 'source-currency', 'target-currency', 'fx-rate', 'markup-multiplier',
    'target-margin', 'rounding', 'map', 'ignore-column'],
  'merge-files': [...mergeSourceFlags, 'alignment', 'duplicate-policy', 'include-source-file'],
  'qbo-preflight': ['input', 'date-order', 'qbo-layout', 'qbo-credit-debit'],
  migrate: ['source-platform', 'target-platform'],
};
const booleanFlags = new Set(['help', 'exclude-paypal-memo', 'formula-guard', ...checks.map(check => `confirm-${check}`),
  'confirm-conflict-policy', 'preserve-higher-compare-at', 'cost-check', 'approve-large-drop', 'trim-skus', 'strip-zero-width',
  'allow-sequence-gaps', 'allow-one-cent-tolerance', 'strict', 'allow-partial-pick', 'include-source-file']);
const sharedFlags = ['mode', 'help', 'out-dir'];
const repeatable = new Set([...supplierFlags, ...inventorySupplierFlags, ...periodFlags, ...orderSupplierFlags,
  ...checks.map(check => `confirm-${check}-supplier`), 'sku', 'sku-b64', 'skip-line', 'order', 'map', 'ignore-column', ...transferLocations]);
const allOptions = Object.fromEntries([...new Set([...sharedFlags, ...Object.values(modeFlags).flat()])].map(name =>
  [name, { type: booleanFlags.has(name) ? 'boolean' as const : 'string' as const, ...(name === 'help' ? { short: 'h' } : {}) }]));

const modeUsage = {
  'transcode-utf8': '--input <csv|tsv|txt> [--source-encoding <' + encodingOverrides.join('|') + '>] [--delimiter <comma|semicolon|tab>]',
  'starter-template': '--target <' + storeCsvStarterTargets.join('|') + '>',
  'sheet-diff': '--baseline <csv|xlsx> --updated <csv|xlsx> [--baseline-sheet <name>] [--updated-sheet <name>] [--key-column <header> | --baseline-key-column <header> --updated-key-column <header>]',
  'alt-text-audit': '--source <csv> --platform <shopify|salla|zid|woocommerce> [--language <en|ar>] [--alt-column <exact image alt-text or description header>]',
  repair: '--platform <repair-platform> <input.csv>',
  'price-diff': '--platform <store|amazon> --baseline <csv> --supplier <csv|xlsx> [--sheet <name>] [--recipe <json>] … (Amazon takes one proposal; each file may be csv|tsv|txt)',
  verify: '--platform <store|amazon> --baseline <csv> --candidate <csv> [--matched-update <csv>] (Amazon also accepts tsv|txt)',
  promo: '--platform <store> --baseline <csv> --discount-mode <percent-off|fixed-amount-off> --discount-amount <decimal> --minimum-retail <decimal> [--cost-sheet <csv|xlsx>]',
  'supplier-delta': '--previous <csv|xlsx> --next <csv|xlsx> [--previous-sheet <name>] [--next-sheet <name>]',
  'inventory-sync': '--baseline <csv> --supplier <csv|xlsx> [--sheet <name>] --sku-column <header|1-based position> --quantity-column <header|1-based position> … [--target-location <name>]',
  'cost-creep': '--period <csv|xlsx> --period-label <label> [--period-sheet <name>] [--period-sku-column <header>] [--period-cost-column <header>] … [--baseline <csv>]',
  'purchase-order': '--baseline <csv> --supplier <csv|xlsx> [--supplier-label <label>] [--sheet <name>] … [--reorder-point <integer>] [--target-stock <integer>] [--supplier-policy <policy>] [--target-location <name>] [--po-reference <reference>] [--workspace-profile <json>]',
  categorize: '<input.csv> --rules <json> [--currency <ISO>] [--credit-debit-convention <bank|intuit>] [--workspace-profile <json>]',
  'wholesale-sheet': '--platform <store> --baseline <csv> --options <json> [--cost-sheet <csv|xlsx>] [--cost-sheet-tab <name>] [--workspace-profile <json>]',
  'catalog-hygiene': '--platform <store> --source <csv> [--second <csv> [--second-platform <store>]] [--trim-skus] [--strip-zero-width] [--workspace-profile <json>]',
  'reconcile-payouts': '--payouts <csv> --bank <csv> [--max-lag-days <0..10>] [--payout-currency <ISO>] [--bank-currency <ISO>] [--workspace-profile <json>]',
  'landed-cost': '--invoice <csv|xlsx> --currency <ISO> --method <by-value|by-weight|by-cbm|by-units> --duty-base <FOB|CIF> --freight-cents <integer> --insurance-cents <integer> --handling-cents <integer> [--other-charges-cents <integer>] [--invoice-sheet <name>] [--source-currency <ISO> --fx-rate <rate>] [--workspace-profile <json>]',
  'stock-transfer': '--baseline <csv> [--rules <csv|xlsx> [--rules-sheet <name>]] [--donor-location <name>] … [--recipient-location <name>] … [--donor-priority <name>] … [--safety-reserve <integer>] [--target-stock <integer>] [--case-pack <integer>] [--min-transfer-qty <integer>] [--workspace-profile <json>]',
  'rma-reconcile': '--orders <csv> --inspection <csv> [--refunds <csv>] [--workspace-profile <json>]',
  'vat-audit': `--ledger <csv> (--vat-preset <${vatPresetIds.join('|')}> | --rate-schedule <json>) [--allow-sequence-gaps] [--allow-one-cent-tolerance] [--workspace-profile <json>]`,
  'reorder-forecast': '--velocity <csv> --supplier-lead-time <csv|xlsx> [--sheet <name> | --sheet-b64 <name>] [--safety-buffer-days <integer>] [--target-cover-days <integer>] [--workspace-profile <json>]',
  'mena-preflight': '--preset <salla|zid> --input <csv> [--baseline <csv>] [--max-chunk-bytes <integer>] [--max-rows-per-chunk <integer>] [--strict]',
  'apply-patches': '--preset <salla|zid> --input <csv> --patches <json> [--baseline <csv>] [--max-chunk-bytes <integer>] [--max-rows-per-chunk <integer>]',
  'order-picklist': `--order <${orderPicklistChannels.join('|')}>=<csv> [--order <channel>=<csv>] … [--stock <csv>] [--allow-partial-pick] [--workspace-profile <json>]`,
  'supplier-map': '--target <salla|zid|shopify> --input <csv|xlsx> [--worksheet <exact visible name>] --source-currency <CNY|USD|EUR> --target-currency <SAR|AED|USD> --fx-rate <decimal> (--markup-multiplier <decimal>|--target-margin <percent>) [--rounding <none|ending-95|ending-99|nearest-whole>] [--map <column=field>]... [--ignore-column <column>]...',
  'merge-files': '--source <csv|xlsx> [--sheet <exact visible name> | --sheet-b64 <name>] … [--alignment <union|intersection>] [--duplicate-policy <flag-conflict|keep-first|keep-last>] [--include-source-file]',
  'qbo-preflight': '--input <csv> [--date-order <auto|MDY|DMY>] [--qbo-layout <3col|4col>] [--qbo-credit-debit <auto|bank|intuit>]',
  migrate: '--source-platform <store> --target-platform <store> <input.csv>',
};

function localPath(value: string): string {
  const resolved = resolve(value);
  if (!isSafeLocalPath(value) || !isSafeLocalPath(resolved) || (sep === '/' && /\\|^[a-z]:/i.test(value))) {
    throw new Error('Use a safe local file or directory path.');
  }
  return resolved;
}

function pathEntries(path: string): string[] {
  const { root } = parse(path);
  let current = root;
  return path.slice(root.length).split(sep).map(part => current = join(current, part));
}

function readLocal(path: string, maxBytes?: number): Uint8Array {
  const entries = pathEntries(path);
  for (const [index, entry] of entries.entries()) {
    const details = lstatSync(entry);
    const isFile = index === entries.length - 1;
    const regular = isFile ? details.isFile() : details.isDirectory();
    if (details.isSymbolicLink() || !regular) throw new Error('Use regular local input files with no symbolic links in the path.');
    if (isFile && maxBytes !== undefined && details.size > maxBytes) {
      throw new Error('Use input files no larger than ' + maxBytes.toLocaleString('en-US') + ' bytes.');
    }
  }
  return readFileSync(path);
}

function publish(dir: string, artifacts: readonly CliArtifact[], manifest: string) {
  const names = artifacts.map(({ filename }) => filename.toLowerCase());
  if (names.includes('custody-manifest.json') || new Set(names).size !== names.length || artifacts.some(({ filename }) => !isSafeFileName(filename))) {
    throw new Error('Generated artifact names are unsafe or duplicated.');
  }
  const parentDir = dirname(dir);
  const parents = pathEntries(parentDir);
  const created: string[] = [];
  let staging: string | undefined;
  let removedEmpty = false;
  const verifyDestination = () => {
    const target = lstatSync(dir, { throwIfNoEntry: false });
    if (target && (target.isSymbolicLink() || !target.isDirectory() || readdirSync(dir).length > 0)) {
      throw new Error('Choose a new or empty output directory without symbolic links. Existing artifacts were preserved.');
    }
    return target;
  };
  try {
    for (const parent of parents) {
      const details = lstatSync(parent, { throwIfNoEntry: false });
      if (details) {
        if (details.isSymbolicLink() || !details.isDirectory()) throw new Error('Use an output directory with no symbolic links in its path.');
      } else {
        mkdirSync(parent);
        created.push(parent);
      }
    }
    verifyDestination();
    staging = mkdtempSync(join(parentDir, '.importmedic-'));
    for (const { filename, bytes } of artifacts) writeFileSync(join(staging, filename), bytes, { flag: 'wx' });
    writeFileSync(join(staging, 'custody-manifest.json'), manifest, { flag: 'wx' });
    // Windows refuses to move a directory over an existing empty directory.
    if (verifyDestination() && process.platform === 'win32') {
      rmdirSync(dir);
      removedEmpty = true;
    }
    renameSync(staging, dir);
  } catch (error) {
    if (staging) {
      for (const name of readdirSync(staging)) unlinkSync(join(staging, name));
      rmdirSync(staging);
    }
    if (removedEmpty && !lstatSync(dir, { throwIfNoEntry: false })) mkdirSync(dir);
    for (const path of created.reverse()) {
      if (readdirSync(path).length === 0) rmdirSync(path);
    }
    throw error;
  }
}

function decodeName(value: string): string {
  if (!/^[\w-]+$/.test(value) || value.length > 87_382) throw new Error('Use unpadded UTF-8 base64url for an encoded option.');
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.toString('base64url') !== value) throw new Error('Use canonical unpadded UTF-8 base64url for an encoded option.');
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}

const rowNumber = z.string().regex(/^[1-9]\d{0,8}$/);
const rowResolutions = z.partialRecord(z.enum(['1', '2', '3']), z.record(rowNumber, z.strictObject({
  skip: z.boolean().optional(), confirm: z.boolean().optional(), price: z.string().max(160).optional(),
  compareAtPrice: z.string().max(160).optional(), inventoryQty: z.string().max(160).optional(),
})));
const inlinePatches = z.array(z.strictObject({
  target: z.strictObject({ rowNumber: z.number(), column: z.string() }),
  kind: z.enum(inlineRepairKinds),
  before: z.string(),
  after: z.string(),
  confirmed: z.boolean().optional(),
}));

async function explicitMain(args: string[]) {
  const { values, positionals, tokens } = parseArgs({ args, options: allOptions, allowPositionals: true, tokens: true });
  const mode = z.enum(cliModes).parse(values.mode);
  const allowed = new Set([...sharedFlags, ...modeFlags[mode]]);
  const seen = new Set<string>();
  for (const token of tokens) {
    if (token.kind !== 'option') continue;
    const { name } = token;
    if (!allowed.has(name)) throw new Error(`Option --${name} does not apply to ${mode}.`);
    if (seen.has(name) && !repeatable.has(name) && !(mode === 'merge-files' && name === 'source')) throw new Error(`Use --${name} once.`);
    seen.add(name);
  }
  if (values.help) {
    process.stdout.write(`Usage: npm run repair-cli -- --mode ${mode} ${modeUsage[mode]} --out-dir <dir>\nOptions: ${modeFlags[mode].map(name => '--' + name).join(', ')}\n`);
    return;
  }
  const expectInput = mode === 'repair' || mode === 'migrate' || mode === 'categorize';
  if (positionals.length !== (expectInput ? 1 : 0)) throw new Error(expectInput ? 'Provide exactly one CSV input path.' : `Use named input paths for ${mode}.`);

  const option = (name: string) => values[name] as string | undefined;
  const flag = (name: string) => values[name] === true;
  const required = (name: string): string => {
    const value = option(name);
    if (!value) throw new Error(`Provide --${name}.`);
    return value;
  };
  const named = (name: string) => {
    const raw = option(name);
    const encoded = option(name + '-b64');
    if (raw !== undefined && encoded !== undefined) throw new Error(`Use either --${name} or --${name}-b64 for one value.`);
    return encoded === undefined ? raw : decodeName(encoded);
  };
  const repeated = (name: string) => tokens.flatMap(token => token.kind === 'option' && token.name === name ? [token.value!] : []);
  const groupedInputs = (fileFlag: 'supplier' | 'period' | 'source', flags: string[]) => {
    const groups: Array<Record<string, { value: string; encoded: boolean }>> = [];
    for (const token of tokens) {
      if (token.kind !== 'option' || !flags.includes(token.name)) continue;
      const { name, value } = token;
      if (name === fileFlag) { groups.push({ [fileFlag]: { value: value!, encoded: false } }); continue; }
      const group = groups.at(-1);
      const field = name.replace(/-b64$/, '');
      if (!group || group[field] !== undefined) throw new Error(`Place one --${field} after the relevant --${fileFlag}.`);
      const encoded = name.endsWith('-b64');
      group[field] = { value: encoded ? decodeName(value!) : value!, encoded };
    }
    if (fileFlag === 'period' && (groups.length < 2 || groups.length > 6)) throw new Error('Provide two to six --period inputs.');
    if (fileFlag === 'supplier' && (groups.length < 1 || groups.length > 3)) throw new Error('Provide one to three --supplier inputs.');
    return groups;
  };
  const outDir = localPath(required('out-dir'));
  const inputs: CliArtifact[] = [];
  const read = (role: string, filename: string | undefined, extension?: RegExp, maxBytes?: number) => {
    if (filename === undefined) throw new Error(`Provide --${role}.`);
    const path = localPath(filename);
    const name = basename(path);
    if (extension && !extension.test(name)) throw new Error(`The ${role} filename has the wrong extension.`);
    const file = { role, filename: name, bytes: readLocal(path, maxBytes) };
    inputs.push(file);
    return file;
  };
  const csv = /\.csv$/i;
  const source = (name: string) => read(name, option(name), csv);
  const optional = (name: string) => option(name) === undefined ? undefined : source(name);
  const store = (name: string) => z.enum(storePlatforms).parse(required(name));
  const text = (value: string | undefined) => profileText(240).optional().parse(value);
  const number = (value: string) => Number(rowNumber.parse(value));
  let request: CliRequest;
  switch (mode) {
    case 'transcode-utf8': {
      const delimiter = z.enum(transcodeDelimiterNames).optional().parse(option('delimiter'));
      request = { mode, source: read('input', option('input'), /\.(?:csv|tsv|txt)$/i, maxEncodingSourceBytes), options: {
        sourceEncoding: z.enum(encodingOverrides).optional().parse(option('source-encoding')),
        delimiter: delimiter === undefined ? undefined : transcodeDelimiterByName[delimiter],
      } };
      break;
    }
    case 'starter-template':
      request = { mode, target: z.enum(storeCsvStarterTargets).parse(required('target')) };
      break;
    case 'sheet-diff': {
      const extension = /\.(?:csv|xlsx)$/i;
      request = { mode, baseline: { ...read('baseline', option('baseline'), extension, maxSheetDiffSourceBytes), worksheet: named('baseline-sheet') },
        updated: { ...read('updated', option('updated'), extension, maxSheetDiffSourceBytes), worksheet: named('updated-sheet') },
        options: { keyColumn: named('key-column'), baselineKeyColumn: named('baseline-key-column'), updatedKeyColumn: named('updated-key-column') } };
      break;
    }
    case 'alt-text-audit': {
      request = { mode, source: read('source', option('source'), csv, maxAltTextSourceBytes), options: {
        platform: z.enum(altTextPlatforms).parse(required('platform')), language: z.enum(altTextLanguages).optional().parse(option('language')),
        altColumn: named('alt-column'),
      } };
      break;
    }
    case 'merge-files': {
      const groups = groupedInputs('source', mergeSourceFlags);
      if (groups.length < 2 || groups.length > 10) throw new Error('Provide two to ten --source inputs.');
      const sources = groups.map((group, index) => ({
        ...read(`source-${index + 1}`, group.source.value, /\.(?:csv|xlsx)$/i, maxSupplierMapperSourceBytes), worksheet: group.sheet?.value,
      }));
      request = { mode, sources, options: { alignment: z.enum(mergeAlignments).optional().parse(option('alignment')),
        duplicatePolicy: z.enum(mergeDuplicatePolicies).optional().parse(option('duplicate-policy')), includeSourceFile: flag('include-source-file') } };
      break;
    }
    case 'qbo-preflight': {
      const { dateOrder, qboLayout, qboCreditDebit } = cliOptions.omit({ platform: true }).parse({
        dateOrder: option('date-order'), qboLayout: option('qbo-layout'), qboCreditDebit: option('qbo-credit-debit'),
      });
      request = { mode, ...read('input', option('input'), csv, maxMenaCatalogSourceBytes),
        dateOrder, layout: qboLayout, creditDebitConvention: qboCreditDebit };
      break;
    }
    case 'categorize': {
      const profilePath = option('workspace-profile');
      request = { mode, csv: read('source', positionals[0], csv), rulePack: read('rules', required('rules'), /\.json$/i),
        sourceCurrency: option('currency'), creditDebitConvention: z.enum(creditDebitConventions).optional().parse(option('credit-debit-convention')),
        workspaceProfile: profilePath === undefined ? undefined : read('workspace-profile', profilePath, /\.json$/i) };
      break;
    }
    case 'repair': {
      const { platform, ...options } = cliOptions.parse({ platform: option('platform'), dateOrder: option('date-order'),
        qboLayout: option('qbo-layout'), qboCreditDebit: option('qbo-credit-debit'), stripePayPalOutput: option('stripe-paypal-output'),
        stripePayPalFeeConvention: option('stripe-paypal-fee-convention'), excludePayPalMemo: values['exclude-paypal-memo'] });
      const instant = option('generated-at');
      const generatedAt = instant === undefined ? new Date() : new Date(z.union([z.iso.datetime({ precision: 0 }), z.iso.datetime({ precision: 3 })]).parse(instant));
      request = { mode, platform, source: read('source', positionals[0], csv), generatedAt, options: { ...options, formulaGuard: values['formula-guard'] === true || undefined } };
      break;
    }
    case 'price-diff': {
      const platform = z.enum(importPlatforms).parse(required('platform'));
      if (platform === 'amazon') {
        const amazonFlags = new Set([...sharedFlags, 'platform', 'baseline', 'supplier']);
        for (const name of seen) if (!amazonFlags.has(name)) throw new Error(`Option --${name} does not apply to Amazon price-diff.`);
        if (repeated('supplier').length !== 1) throw new Error('Provide exactly one Amazon proposal with --supplier.');
        request = { mode, platform, baseline: read('baseline', option('baseline'), amazonFileExtension),
          proposal: read('supplier', option('supplier'), amazonFileExtension) };
        break;
      }
      const groups = groupedInputs('supplier', supplierFlags);
      const supplierNumber = (value: string) => {
        const index = number(value);
        if (index > groups.length) throw new Error('Choose an available supplier by its 1-based command order.');
        return index;
      };
      const confirmations = Object.fromEntries(checks.map(check => [check, new Set(repeated(`confirm-${check}-supplier`).map(supplierNumber))])) as Record<typeof checks[number], Set<number>>;
      const confirm = (check: typeof checks[number], index: number) => flag(`confirm-${check}`) || confirmations[check].has(index) || undefined;
      const resolutionText = option('resolutions-b64');
      const decoded = resolutionText === undefined ? '{}' : decodeName(resolutionText);
      if (hasDuplicateKeys(decoded)) throw new Error('Duplicate supplier or row keys in --resolutions-b64.');
      const resolutions = rowResolutions.parse(JSON.parse(decoded));
      Object.keys(resolutions).forEach(supplierNumber);
      const bomPricing = option('bom-pricing-supplier');
      if (bomPricing !== undefined && option('bom') === undefined) throw new Error('--bom-pricing-supplier requires --bom.');
      const market = text(named('market'));
      if (market !== undefined && platform !== 'shopify') throw new Error('--market applies to Shopify only.');
      const conflictPolicy = z.enum(conflictPolicies).optional().parse(option('conflict-policy'));
      const baseline = source('baseline');
      const suppliers = groups.map(({ supplier, sheet, recipe, label }, index): PriceSupplier => {
        const order = index + 1;
        return {
          file: read(`supplier-${order}`, supplier.value, /\.(?:csv|xlsx)$/i), sheet: text(sheet?.value), label: text(label?.value),
          recipe: recipe === undefined ? undefined : read(`recipe-${order}`, recipe.value, /\.json$/i),
          confirmed: confirm('mapping', order), currencyConfirmed: confirm('currency', order), fxConfirmed: confirm('fx', order),
          resolutions: resolutions[String(order) as keyof typeof resolutions],
        };
      });
      request = { mode, platform, baseline, suppliers, bom: optional('bom'), bomSupplierId: bomPricing === undefined ? undefined : String(supplierNumber(bomPricing)),
        storeLabel: text(named('store-label')), options: { market, conflictPolicy, conflictPolicyConfirmed: flag('confirm-conflict-policy') } };
      break;
    }
    case 'verify': {
      const platform = z.enum(importPlatforms).parse(required('platform'));
      const extension = platform === 'amazon' ? amazonFileExtension : csv;
      request = { mode, platform, baseline: read('baseline', option('baseline'), extension), candidate: read('candidate', option('candidate'), extension),
        matchedUpdate: option('matched-update') === undefined ? undefined : read('matched-update', option('matched-update'), extension) };
      break;
    }
    case 'promo': {
      const rounding = z.enum(['none', 'ending-99', 'ending-95', 'nearest-whole']).parse(option('rounding') ?? 'none');
      const discount = z.enum(['percent-off', 'fixed-amount-off']).parse(required('discount-mode'));
      const skuPrefix = text(named('sku-prefix'));
      const handle = text(named('handle'));
      const tag = text(named('tag'));
      const skus = tokens.flatMap(token => token.kind === 'option' && (token.name === 'sku' || token.name === 'sku-b64')
        ? [profileText(240).parse(token.name === 'sku' ? token.value : decodeName(token.value!))] : []);
      const scope = skuPrefix === undefined && handle === undefined && tag === undefined && !skus.length ? undefined :
        { skuPrefix, handle, tag, ...(skus.length ? { skus } : {}) };
      const rule = { mode: discount, rounding, amount: required('discount-amount'), minimumRetail: required('minimum-retail'),
        ...(flag('preserve-higher-compare-at') ? { preserveHigherCompareAt: true } : {}) };
      const costSheet = option('cost-sheet');
      request = { mode, platform: store('platform'), baseline: source('baseline'),
        costSheet: costSheet === undefined ? undefined : read('cost-sheet', costSheet, /\.(?:csv|xlsx)$/i),
        options: { rule, scope, skipLineNumbers: repeated('skip-line').map(number), costCheck: flag('cost-check'), storeLabel: text(named('store-label')) } };
      break;
    }
    case 'supplier-delta': {
      const side = (name: typeof deltaSides[number]): DeltaSource => {
        const column = (field: typeof deltaFields[keyof typeof deltaFields]) => {
          const optionName = `${name}-${field}-column`;
          const value = text(named(optionName));
          if (value === undefined) return undefined;
          if (option(optionName + '-b64') === undefined && rowNumber.safeParse(value).success) return { index: number(value) - 1 };
          return { header: value };
        };
        const inventoryOff = option(`${name}-inventory-column`) === 'none' && option(`${name}-inventory-column-b64`) === undefined;
        return { ...read(name, option(name), /\.(?:csv|xlsx)$/i), sheetName: text(named(`${name}-sheet`)),
          columns: { skuColumn: column('sku'), costColumn: column('cost'), inventoryColumn: inventoryOff ? null : column('inventory') } };
      };
      request = { mode, previous: side('previous'), next: side('next') };
      break;
    }
    case 'inventory-sync': {
      const groups = groupedInputs('supplier', inventorySupplierFlags);
      const baseline = source('baseline');
      const suppliers = groups.map((group, index): CliInventorySupplier => {
        const column = (optionName: string) => {
          const choice = group[optionName];
          if (choice === undefined) return undefined;
          return !choice.encoded && /^\d+$/.test(choice.value)
            ? { index: rowNumber.safeParse(choice.value).success ? number(choice.value) - 1 : -1 }
            : { header: choice.value };
        };
        return { ...read(`supplier-${index + 1}`, group.supplier.value, /\.(?:csv|xlsx)$/i), sheetName: group.sheet?.value,
          columns: { skuColumn: column('sku-column'), quantityColumn: column('quantity-column') } };
      });
      const wholeNumber = (name: string) => {
        const value = option(name);
        return value === undefined ? undefined : /^\d+$/.test(value) ? Number(value) : NaN;
      };
      request = { mode, baseline, suppliers, options: {
        targetLocation: named('target-location'),
        reserveUnits: wholeNumber('reserve-units') ?? 0,
        zeroOutThreshold: wholeNumber('zero-out-threshold') ?? 0,
        maxCap: wholeNumber('max-cap'),
        approveLargeDrop: flag('approve-large-drop'),
      } };
      break;
    }
    case 'cost-creep': {
      const periods = groupedInputs('period', periodFlags).map((group, index) => {
        const label = group['period-label']?.value;
        if (label === undefined) throw new Error('Provide --period-label for period ' + (index + 1) + '.');
        return { ...read('period-' + (index + 1), group.period.value, /\.(?:csv|xlsx)$/i), label,
          sheetName: group['period-sheet']?.value,
          mapping: { skuColumn: group['period-sku-column']?.value, amountColumn: group['period-cost-column']?.value } };
      });
      const baseline = optional('baseline');
      const baselineCurrency = option('baseline-currency');
      const baselineSku = named('baseline-sku-column');
      const baselineRetail = named('baseline-retail-column');
      if (!baseline && [baselineCurrency, baselineSku, baselineRetail].some((value) => value !== undefined)) {
        throw new Error('Baseline column and currency options require --baseline.');
      }
      const profilePath = option('workspace-profile');
      const profile = profilePath === undefined ? undefined : parseWorkspaceProfile(read('workspace-profile', profilePath, /\.json$/i).bytes);
      if (profile && !profile.ok) throw new Error(profile.diagnostics.map(({ message }) => message).join('\n'));
      request = { mode, periods, options: {
        creepThresholdPercent: option('creep-threshold-percent'), currency: option('currency'), branding: profile?.value.branding,
        retail: baseline ? { ...baseline, currency: baselineCurrency, mapping: { skuColumn: baselineSku, amountColumn: baselineRetail } } : undefined,
      } };
      break;
    }
    case 'purchase-order': {
      const groups = groupedInputs('supplier', orderSupplierFlags);
      const baseline = source('baseline');
      const suppliers = groups.map((group, index) => {
        const file = read(`supplier-${index + 1}`, group.supplier.value, /\.(?:csv|xlsx)$/i);
        return { ...file, label: group['supplier-label']?.value ?? parse(file.filename).name, sheetName: group.sheet?.value };
      });
      const profilePath = option('workspace-profile');
      request = { mode, baseline, suppliers, options: {
        targetLocation: named('target-location'), reorderPoint: option('reorder-point'), targetStock: option('target-stock'),
        policy: z.enum(purchaseOrderPolicies).optional().parse(option('supplier-policy')),
        poReference: named('po-reference'),
        workspaceProfile: profilePath === undefined ? undefined : read('workspace-profile', profilePath, /\.json$/i),
      } };
      break;
    }
    case 'migrate': {
      const sourcePlatform = store('source-platform');
      const targetPlatform = store('target-platform');
      if (sourcePlatform === targetPlatform) throw new Error('Choose distinct migration platforms.');
      request = { mode, sourcePlatform, targetPlatform, source: read('source', positionals[0], csv) };
      break;
    }
    case 'wholesale-sheet': {
      const platform = store('platform');
      const baseline = source('baseline');
      const { bytes } = read('options', required('options'), /\.json$/i);
      if (bytes.length > 65_536) throw new Error('Wholesale options exceed the 64 KiB limit.');
      const payload = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const value: unknown = JSON.parse(payload);
      if (hasDuplicateKeys(payload)) throw new Error('Wholesale options contain a duplicate JSON key.');
      const settings = wholesaleSettings.parse(value);
      const costPath = option('cost-sheet');
      const costSheet = costPath === undefined ? undefined : read('cost-sheet', costPath, /\.(?:csv|xlsx)$/i).bytes;
      const profilePath = option('workspace-profile');
      const profile = profilePath === undefined ? undefined : parseWorkspaceProfile(read('workspace-profile', profilePath, /\.json$/i).bytes);
      if (profile && !profile.ok) throw new Error(profile.diagnostics.map(({ message }) => message).join('\n'));
      request = { mode, platform, baseline, options: { ...settings, costSheet, worksheetName: named('cost-sheet-tab') },
        branding: profile?.value.branding };
      break;
    }
    case 'catalog-hygiene': {
      const platform = store('platform');
      const primary = source('source');
      const second = optional('second');
      const secondPlatform = z.enum(storePlatforms).optional().parse(option('second-platform'));
      if (!second && secondPlatform !== undefined) throw new Error('--second-platform requires --second.');
      const profilePath = option('workspace-profile');
      const workspaceProfile = profilePath === undefined ? undefined : read('workspace-profile', profilePath, /\.json$/i);
      const profile = workspaceProfile && parseWorkspaceProfile(workspaceProfile.bytes);
      if (profile && !profile.ok) throw new Error(profile.diagnostics.map(({ message }) => message).join('\n'));
      request = { mode, sources: [{ ...primary, platform }, ...(second ? [{ ...second, platform: secondPlatform ?? platform }] : [])],
        options: { trimSkus: flag('trim-skus'), stripZeroWidth: flag('strip-zero-width'), branding: profile?.value.branding, workspaceProfile } };
      break;
    }
    case 'reconcile-payouts': {
      const lag = option('max-lag-days');
      if (lag !== undefined && !/^(?:[0-9]|10)$/.test(lag)) throw new Error('Choose --max-lag-days as an integer from 0 to 10.');
      const payouts = source('payouts');
      const bank = source('bank');
      const profilePath = option('workspace-profile');
      const profile = profilePath === undefined ? undefined : parseWorkspaceProfile(read('workspace-profile', profilePath, /\.json$/i).bytes);
      if (profile && !profile.ok) throw new Error(profile.diagnostics.map(({ message }) => message).join('\n'));
      request = { mode, payouts, bank, maxLagDays: lag === undefined ? undefined : Number(lag),
        payoutCurrency: option('payout-currency'), bankCurrency: option('bank-currency'), branding: profile?.value.branding };
      break;
    }
    case 'landed-cost': {
      const { filename: name, bytes } = read('invoice', option('invoice'), /\.(?:csv|xlsx)$/i);
      const profilePath = option('workspace-profile');
      const profile = profilePath === undefined ? undefined : parseWorkspaceProfile(read('workspace-profile', profilePath, /\.json$/i).bytes);
      if (profile && !profile.ok) throw new Error(profile.diagnostics.map(({ message }) => message).join('\n'));
      request = { mode, source: { name, bytes, sheetName: named('invoice-sheet') },
        options: { currency: required('currency'), sourceCurrency: option('source-currency'), fxRate: option('fx-rate'),
          method: z.enum(allocationMethods).parse(required('method')), dutyBase: z.enum(dutyBases).parse(required('duty-base')),
          freightCents: required('freight-cents'), insuranceCents: required('insurance-cents'), handlingCents: required('handling-cents'),
          otherChargesCents: option('other-charges-cents'), branding: profile?.value.branding } };
      break;
    }
    case 'stock-transfer': {
      const baseline = source('baseline');
      const rulesPath = option('rules');
      const sheetName = named('rules-sheet');
      if (rulesPath === undefined && sheetName !== undefined) throw new Error('--rules-sheet requires --rules.');
      const rules = rulesPath === undefined ? undefined : { ...read('rules', rulesPath, /\.(?:csv|xlsx)$/i), sheetName };
      const profilePath = option('workspace-profile');
      const profile = profilePath === undefined ? undefined : parseWorkspaceProfile(read('workspace-profile', profilePath, /\.json$/i).bytes);
      if (profile && !profile.ok) throw new Error(profile.diagnostics.map(({ message }) => message).join('\n'));
      const locations = (name: string) => {
        const exact = tokens.flatMap(token => token.kind === 'option' && (token.name === name || token.name === name + '-b64')
          ? [token.name === name ? token.value! : decodeName(token.value!)] : []);
        return exact.length ? exact : undefined;
      };
      request = { mode, baseline, rules, options: {
        donorLocations: locations('donor-location'), recipientLocations: locations('recipient-location'), donorPriority: locations('donor-priority'),
        safetyReserve: option('safety-reserve'), targetStock: option('target-stock'), casePack: option('case-pack'),
        minTransferQty: option('min-transfer-qty'), branding: profile?.value.branding,
      } };
      break;
    }
    case 'rma-reconcile': {
      const orders = source('orders');
      const inspection = source('inspection');
      const refunds = optional('refunds');
      const profilePath = option('workspace-profile');
      const profile = profilePath === undefined ? undefined : parseWorkspaceProfile(read('workspace-profile', profilePath, /\.json$/i).bytes);
      if (profile && !profile.ok) throw new Error(profile.diagnostics.map(({ message }) => message).join('\n'));
      request = { mode, orders, inspection, refunds, branding: profile?.value.branding };
      break;
    }
    case 'vat-audit': {
      const preset = option('vat-preset');
      const ratesPath = option('rate-schedule');
      if ((preset === undefined) === (ratesPath === undefined)) throw new Error('Choose exactly one of --vat-preset and --rate-schedule.');
      const ledger = source('ledger');
      const schedule = preset === undefined ? { file: read('rate-schedule', ratesPath, /\.json$/i) }
        : { preset: z.enum(vatPresetIds).parse(preset) };
      const profilePath = option('workspace-profile');
      const profile = profilePath === undefined ? undefined : parseWorkspaceProfile(read('workspace-profile', profilePath, /\.json$/i).bytes);
      if (profile && !profile.ok) throw new Error(profile.diagnostics.map(({ message }) => message).join('\n'));
      request = { mode, ledger, schedule, allowSequenceGaps: flag('allow-sequence-gaps'),
        allowOneCentTolerance: flag('allow-one-cent-tolerance'), branding: profile?.value.branding };
      break;
    }
    case 'reorder-forecast': {
      if (tokens.filter(token => token.kind === 'option' && (token.name === 'sheet' || token.name === 'sheet-b64')).length > 1) {
        throw new Error('Use --sheet or --sheet-b64 once.');
      }
      const velocity = source('velocity');
      const supplier = { ...read('supplier-lead-time', option('supplier-lead-time'), /\.(?:csv|xlsx)$/i), sheetName: named('sheet') };
      const profilePath = option('workspace-profile');
      const workspaceProfile = profilePath === undefined ? undefined : read('workspace-profile', profilePath, /\.json$/i);
      request = { mode, velocity, supplier, options: {
        defaultSafetyBufferDays: option('safety-buffer-days'),
        defaultTargetCoverDays: option('target-cover-days'),
        workspaceProfile,
      } };
      break;
    }
    case 'order-picklist': {
      const sources = repeated('order');
      if (sources.length < 1 || sources.length > 3) throw new Error('Provide one to three --order inputs.');
      const orders = sources.map((source, index) => {
        const separator = source.indexOf('=');
        if (separator < 1 || separator === source.length - 1) throw new Error('Use --order <channel>=<csv>.');
        const channel = z.enum(orderPicklistChannels).parse(source.slice(0, separator));
        return { ...read(`order-${index + 1}-${channel}`, source.slice(separator + 1), csv), channel };
      });
      const profilePath = option('workspace-profile');
      const profile = profilePath === undefined ? undefined : parseWorkspaceProfile(read('workspace-profile', profilePath, /\.json$/i).bytes);
      if (profile && !profile.ok) throw new Error(profile.diagnostics.map(({ message }) => message).join('\n'));
      request = { mode, orders, stock: optional('stock'), allowPartialPick: flag('allow-partial-pick'), branding: profile?.value.branding };
      break;
    }
    case 'mena-preflight':
    case 'apply-patches': {
      const preset = mode === 'mena-preflight' ? z.enum(['salla', 'zid']).parse(required('preset'))
        : z.enum(['salla', 'zid', 'salla-v1', 'zid-v1']).parse(required('preset'));
      const baseline = option('baseline');
      const maxChunkBytes = option('max-chunk-bytes');
      const maxRowsPerChunk = option('max-rows-per-chunk');
      const input = {
        preset: preset === 'salla' || preset === 'salla-v1' ? 'salla-v1' as const : 'zid-v1' as const,
        source: read('input', option('input'), csv, maxMenaCatalogSourceBytes),
        baseline: baseline === undefined ? undefined : read('baseline', baseline, csv, maxMenaCatalogSourceBytes),
        maxChunkBytes: maxChunkBytes === undefined ? undefined : number(maxChunkBytes),
        maxRowsPerChunk: maxRowsPerChunk === undefined ? undefined : number(maxRowsPerChunk),
      };
      if (mode === 'mena-preflight') {
        request = { mode, ...input, strict: flag('strict') };
      } else {
        const { bytes } = read('patches', required('patches'), /\.json$/i, maxMenaCatalogSourceBytes);
        const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        const value: unknown = JSON.parse(text);
        if (hasDuplicateKeys(text)) throw new Error('Patch input contains a duplicate JSON key.');
        request = { mode, ...input, patches: inlinePatches.parse(value) };
      }
      break;
    }
    case 'supplier-map': {
      const chosen = z.enum(['salla', 'zid', 'shopify', ...supplierMapperTargets]).parse(required('target'));
      const target = chosen === 'salla' ? 'salla-v1' : chosen === 'zid' ? 'zid-v1' : chosen === 'shopify' ? 'shopify-products' : chosen;
      const multiplier = option('markup-multiplier');
      const marginPercent = option('target-margin');
      if ((multiplier === undefined) === (marginPercent === undefined)) {
        throw new Error('Provide exactly one of --markup-multiplier or --target-margin.');
      }
      const fields = supplierMapperFields(target).map(({ field }) => field);
      const overrides: Record<number, SupplierMapperField | 'ignore'> = {};
      const setOverride = (position: string, field: SupplierMapperField | 'ignore') => {
        const index = Number(rowNumber.parse(position));
        if (overrides[index] !== undefined) throw new Error('Use one override for source column ' + index + '.');
        overrides[index] = field;
      };
      for (const mapping of repeated('map')) {
        const [position, field, extra] = mapping.split('=');
        const confirmed = fields.find(value => value === field);
        if (confirmed === undefined || extra !== undefined) {
          throw new Error('Use --map <one-based column=field>. Available fields: ' + fields.join(', ') + '.');
        }
        setOverride(position, confirmed);
      }
      for (const position of repeated('ignore-column')) setOverride(position, 'ignore');
      request = {
        mode, target, overrides,
        source: { ...read('input', option('input'), /\.(csv|xlsx)$/i, maxSupplierMapperSourceBytes), worksheet: option('worksheet') },
        pricing: {
          sourceCurrency: z.enum(supplierSourceCurrencies).parse(required('source-currency')),
          targetCurrency: z.enum(supplierTargetCurrencies).parse(required('target-currency')),
          fxRate: required('fx-rate'),
          rule: multiplier !== undefined ? { mode: 'multiplier', multiplier } : { mode: 'target-margin', marginPercent: marginPercent! },
          rounding: z.enum(supplierRetailRoundings).optional().parse(option('rounding')),
        },
      };
      break;
    }
  }
  const { status, exitCode, artifacts, availabilityBasis } = await dispatchCli(request);
  const manifest = await createCustodyManifest(mode, exitCode, inputs, artifacts);
  publish(outDir, artifacts, manifest);
  process.stdout.write(JSON.stringify({ mode, status, exitCode, availabilityBasis,
    outputs: [...artifacts.map(({ filename }) => filename), 'custody-manifest.json'] }) + '\n');
  process.exitCode = exitCode;
}

try {
  const args = process.argv.slice(2);
  const separator = args.indexOf('--');
  const options = separator === -1 ? args : args.slice(0, separator);
  if (options.some(arg => arg === '--mode' || arg.startsWith('--mode='))) await explicitMain(args);
  else await legacyMain();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
