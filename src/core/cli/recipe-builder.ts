import { z } from 'zod';
import { encodingOverrides, transcodeDelimiterNames } from '../encoding/mojibake-inspector';
import { mergeAlignments, mergeDuplicatePolicies } from '../merge/multi-file-merger';
import { altTextLanguages, altTextPlatforms } from '../seo-alt/alt-text-auditor';
import {
  supplierMapperTargets, supplierRetailRoundings, supplierSourceCurrencies, supplierTargetCurrencies, validateSupplierMapperPricing,
} from '../supplier-mapper/engine';
import { isSafeLocalPath } from './paths';

export const cliRecipeModes = ['supplier-map', 'merge-files', 'qbo-preflight', 'sheet-diff', 'alt-text-audit', 'transcode-utf8'] as const;
export type RecipeShell = 'posix' | 'powershell';
export type CliRecipeResult = { ok: true; command: string; args: readonly string[] } | { ok: false; message: string };

const path = z.string().min(1).max(1024).refine(value => {
  if (!isSafeLocalPath(value) || value.startsWith('-')) return false;
  const local = value.replace(/^(?:[a-z]:)?[\\/]/i, '');
  return local.split(/[\\/]/).every(part => /^[\p{L}\p{M}\p{N} ._'-]+(?![\s\S])/u.test(part));
}, 'Use a local path with letters, numbers, spaces, dots, underscores, hyphens or ASCII apostrophes.');
const csv = path.refine(value => /\.csv$/i.test(value), 'Choose a .csv file.');
const sheetPath = path.refine(value => /\.(?:csv|xlsx)$/i.test(value), 'Choose a .csv or .xlsx file.');
const name = z.string().min(1).max(240).refine(value => value.trim() === value && !value.startsWith('-') &&
  /^[\p{L}\p{M}\p{N} ._:/()'-]+(?![\s\S])/u.test(value), 'Use an exact worksheet or column name without shell control characters.');
const decimal = z.string().regex(/^(?:\d{1,64}(?:\.\d{1,64})?|\.\d{1,64})(?![\s\S])/, 'Enter a plain unsigned decimal.');
const worksheetMatchesPath = (file: string, sheet?: string) => /\.xlsx$/i.test(file) === (sheet !== undefined);
const worksheetMessage = 'Choose the exact worksheet name for each XLSX file. CSV files do not take a worksheet name.';
const sheetSource = z.strictObject({ path: sheetPath, worksheet: name.optional() })
  .refine(source => worksheetMatchesPath(source.path, source.worksheet), worksheetMessage);

const recipe = z.discriminatedUnion('mode', [
  z.strictObject({
    mode: z.literal('supplier-map'), outDir: path, input: sheetPath, worksheet: name.optional(),
    target: z.enum(supplierMapperTargets), sourceCurrency: z.enum(supplierSourceCurrencies), targetCurrency: z.enum(supplierTargetCurrencies),
    fxRate: decimal, markupMultiplier: decimal.optional(), targetMargin: decimal.optional(), rounding: z.enum(supplierRetailRoundings).optional(),
  }).refine(input => worksheetMatchesPath(input.input, input.worksheet), worksheetMessage)
    .refine(input => (input.markupMultiplier === undefined) !== (input.targetMargin === undefined), 'Enter exactly one multiplier or target margin.'),
  z.strictObject({
    mode: z.literal('merge-files'), outDir: path, sources: z.array(sheetSource).min(2).max(10), alignment: z.enum(mergeAlignments).optional(),
    duplicatePolicy: z.enum(mergeDuplicatePolicies).optional(), includeSourceFile: z.boolean().optional(),
  }),
  z.strictObject({
    mode: z.literal('qbo-preflight'), outDir: path, input: csv, dateOrder: z.enum(['auto', 'MDY', 'DMY']).optional(),
    layout: z.enum(['3col', '4col']).optional(), creditDebitConvention: z.enum(['auto', 'bank', 'intuit']).optional(),
  }),
  z.strictObject({
    mode: z.literal('sheet-diff'), outDir: path, baseline: sheetPath, updated: sheetPath, baselineSheet: name.optional(), updatedSheet: name.optional(),
    keyColumn: name.optional(), baselineKeyColumn: name.optional(), updatedKeyColumn: name.optional(),
  }).refine(input => worksheetMatchesPath(input.baseline, input.baselineSheet) && worksheetMatchesPath(input.updated, input.updatedSheet), worksheetMessage)
    .refine(input => (input.baselineKeyColumn === undefined && input.updatedKeyColumn === undefined) ||
      (input.keyColumn === undefined && input.baselineKeyColumn !== undefined && input.updatedKeyColumn !== undefined),
    'Choose one shared key column or one key column per file.'),
  z.strictObject({
    mode: z.literal('alt-text-audit'), outDir: path, source: csv, platform: z.enum(altTextPlatforms),
    language: z.enum(altTextLanguages).optional(), altColumn: name.optional(),
  }),
  z.strictObject({
    mode: z.literal('transcode-utf8'), outDir: path,
    input: path.refine(value => /\.(?:csv|tsv|txt)$/i.test(value), 'Choose a .csv, .tsv, or .txt file.'),
    sourceEncoding: z.enum(encodingOverrides).optional(), delimiter: z.enum(transcodeDelimiterNames).optional(),
  }),
]);

export type CliRecipeInput = z.input<typeof recipe>;

export function buildCliRecipe(input: CliRecipeInput, shell: RecipeShell): CliRecipeResult {
  if (shell !== 'posix' && shell !== 'powershell') return { ok: false, message: 'Choose POSIX shell or PowerShell.' };
  const parsed = recipe.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const selected = parsed.data;
  const commandArgs = ['--mode', selected.mode, '--out-dir', selected.outDir];
  const add = (flag: string, value?: string) => { if (value !== undefined) commandArgs.push('--' + flag, value); };
  switch (selected.mode) {
    case 'supplier-map': {
      const { sourceCurrency, targetCurrency, fxRate, markupMultiplier, targetMargin, rounding } = selected;
      const checked = validateSupplierMapperPricing({ sourceCurrency, targetCurrency, fxRate, rounding,
        rule: markupMultiplier === undefined ? { mode: 'target-margin', marginPercent: targetMargin! } :
          { mode: 'multiplier', multiplier: markupMultiplier } });
      if (!checked.ok) return { ok: false, message: checked.message };
      add('input', selected.input);
      add('worksheet', selected.worksheet);
      add('target', selected.target);
      add('source-currency', sourceCurrency);
      add('target-currency', targetCurrency);
      add('fx-rate', fxRate);
      add('markup-multiplier', markupMultiplier);
      add('target-margin', targetMargin);
      add('rounding', rounding);
      break;
    }
    case 'merge-files':
      for (const source of selected.sources) {
        add('source', source.path);
        add('sheet', source.worksheet);
      }
      add('alignment', selected.alignment);
      add('duplicate-policy', selected.duplicatePolicy);
      if (selected.includeSourceFile) commandArgs.push('--include-source-file');
      break;
    case 'qbo-preflight':
      add('input', selected.input);
      add('date-order', selected.dateOrder);
      add('qbo-layout', selected.layout);
      add('qbo-credit-debit', selected.creditDebitConvention);
      break;
    case 'sheet-diff':
      add('baseline', selected.baseline);
      add('updated', selected.updated);
      add('baseline-sheet', selected.baselineSheet);
      add('updated-sheet', selected.updatedSheet);
      add('key-column', selected.keyColumn);
      add('baseline-key-column', selected.baselineKeyColumn);
      add('updated-key-column', selected.updatedKeyColumn);
      break;
    case 'alt-text-audit':
      add('source', selected.source);
      add('platform', selected.platform);
      add('language', selected.language);
      add('alt-column', selected.altColumn);
      break;
    case 'transcode-utf8':
      add('input', selected.input);
      add('source-encoding', selected.sourceEncoding);
      add('delimiter', selected.delimiter);
      break;
  }
  const escapeApostrophe = shell === 'posix' ? "'\"'\"'" : "''";
  const display = commandArgs.map(arg => "'" + arg.replaceAll("'", escapeApostrophe) + "'").join(' ');
  const prefix = ['--import', 'tsx', 'scripts/repair-cli.ts'];
  return { ok: true, command: 'node ' + prefix.join(' ') + ' ' + display, args: [...prefix, ...commandArgs] };
}
