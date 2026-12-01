import { createHash } from 'node:crypto';
import { menaCatalogHeaders, preflightMenaCatalog, type MenaCatalogProgress } from '../../../src/core/mena-catalog/engine';
import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import Papa from 'papaparse';
import { beforeAll, describe, expect, it } from 'vitest';
import { repairCsv, repairCsvWithBytes } from '../../../src/core';
import { categorizeTransactions, serializeRulePack, splitInclusiveTax, validateRulePack, type BookkeeperRule } from '../../../src/core/accounting/categorization-rules';
import { readCategorizationSource } from '../../../src/core/accounting/categorization-source';
import { auditTaxAndCurrency } from '../../../src/core/accounting/tax-currency-guard';
import { buildAmazonPriceDiff } from '../../../src/core/amazon-price-diff';
import { readAmazonTable } from '../../../src/core/amazon-price-diff/source';
import { sha256 } from '../../../src/core/audit/custody';
import { analyzeCatalogImpact, createCatalogImpact } from '../../../src/core/analytics/catalog-impact';
import { parseBigCommerceBaseline } from '../../../src/core/bigcommerce-price-diff/source';
import { SIGNOFF_ACCENTS, brandSignoffHtml, type SignoffBrand } from '../../../src/core/branding/signoff-brand';
import { brandCatalogMigrationReports, buildCatalogMigration, type CatalogPlatform } from '../../../src/core/catalog-migrator/engine';
import { auditCatalogHygiene, validateGtin } from '../../../src/core/catalog-hygiene/engine';
import { auditBarcodes } from '../../../src/core/catalog/barcode-guard';
import { auditListingHygiene } from '../../../src/core/catalog/listing-hygiene-guard';
import { auditMediaAndStock } from '../../../src/core/catalog/media-stock-guard';
import { auditShippingAndHandles } from '../../../src/core/catalog/shipping-guard';
import { allocateLandedCost, allocationMethods } from '../../../src/core/landed-cost/allocator';
import { readInvoice } from '../../../src/core/landed-cost/source';
import { mergeMultiFiles } from '../../../src/core/merge/multi-file-merger';
import { readBigCommerce } from '../../../src/core/catalog-migrator/bigcommerce';
import { readShopify } from '../../../src/core/catalog-migrator/shopify';
import { readWooCommerceCatalog } from '../../../src/core/catalog-migrator/woocommerce';
import { createCustodyManifest, dispatchCli, type CliResult } from '../../../src/core/cli/dispatch';
import { isSafeFileName, isSafeLocalPath } from '../../../src/core/cli/paths';
import { buildCliRecipe, type CliRecipeInput, type RecipeShell } from '../../../src/core/cli/recipe-builder';
import { buildCostCreep } from '../../../src/core/cost-creep/engine';
import { decodeCsv, parseCsv, serializeCsv, serializeCsvRecords } from '../../../src/core/csv';
import { compareSheets } from '../../../src/core/diff/sheet-diff';
import { inspectMojibake, transcodeDelimiters, type SourceEncoding } from '../../../src/core/encoding/mojibake-inspector';
import { guardSpreadsheetCell } from '../../../src/core/formula-guard';
import { createInlineRepairLedger } from '../../../src/core/inline-repair/engine';
import { buildInventorySync } from '../../../src/core/inventory-sync/engine';
import { buildOrderPicklist, orderPicklistChannels, type OrderPicklistChannel } from '../../../src/core/order-picklist/engine';
import { inventoryIdentity, readInventoryBaseline } from '../../../src/core/inventory-sync/source';
import { auditPriceGuardrails } from '../../../src/core/pricing/price-guardrails';
import { buildPromoCampaign, type PromoCampaignOptions } from '../../../src/core/promo-campaign/engine';
import { buildPurchaseOrder } from '../../../src/core/purchase-order/engine';
import { readPurchaseOrderInventory } from '../../../src/core/purchase-order/source';
import { preflightQbo } from '../../../src/core/qbo/qbo-preflight';
import { reconcilePayouts } from '../../../src/core/reconciliation/payout-matcher';
import { parseReconciliationSource } from '../../../src/core/reconciliation/source';
import { buildReorderForecast, reorderForecastFilenames } from '../../../src/core/reorder-forecast/engine';
import { reconcileRma } from '../../../src/core/rma-reconcile/engine';
import { readOrders } from '../../../src/core/rma-reconcile/source';
import type { RmaIssue } from '../../../src/core/rma-reconcile/types';
import { auditAltText } from '../../../src/core/seo-alt/alt-text-auditor';
import { createBookkeeperSignoffHtml } from '../../../src/core/repair/bookkeeper-signoff';
import { escapeReportText, offlineReportCsp } from '../../../src/core/report-html';
import { buildMultiSupplierDiff, buildPriceDiff, parseBaseline, parseSupplier } from '../../../src/core/shopify-price-diff';
import { preparePricing, validatePricingRule } from '../../../src/core/shopify-price-diff/pricing-rules';
import type { PricingBracket, PricingRule } from '../../../src/core/shopify-price-diff/pricing-rules';
import { readAmount } from '../../../src/core/shopify-price-diff/prices';
import { applySupplierRecipe, createSupplierRecipe, parseSupplierRecipe, serializeSupplierRecipe } from '../../../src/core/shopify-price-diff/recipe';
import type { SupplierRecipe } from '../../../src/core/shopify-price-diff/recipe';
import { createWorkspaceProfile, parseWorkspaceProfile, serializeWorkspaceProfile } from '../../../src/core/shopify-price-diff/workspace-profile';
import { createSignoffHtml } from '../../../src/core/shopify-price-diff/signoff-html';
import type { RowResolution } from '../../../src/core/shopify-price-diff/types';
import { auditVat, type VatInput } from '../../../src/core/vat-audit/engine';
import { readLedger, vatLedgerHeaders } from '../../../src/core/vat-audit/source';
import type { VatIssue } from '../../../src/core/vat-audit/types';
import { buildStockTransfer } from '../../../src/core/stock-transfer/engine';
import { readStockTransferBaseline } from '../../../src/core/stock-transfer/source';
import { parseWooCommerceBaseline } from '../../../src/core/woocommerce-price-diff';
import { auditVariantMatrix } from '../../../src/core/variants/variant-matrix';
import { inspectImport } from '../../../src/core/verify-import/inspector';
import { brandSupplierDeltaReports, buildSupplierDelta, inspectSupplierDeltaSource } from '../../../src/core/supplier-delta/engine';
import { mapSupplierCatalog, normalizeSupplierList, supplierMapperTargets, type SupplierMapperInput } from '../../../src/core/supplier-mapper/engine';
import { applySupplierPreset, deserializeSupplierPreset, serializeSupplierPreset, supplierPresetVersion, type SupplierPreset } from '../../../src/core/supplier/preset-codec';
import { generateStoreCsvStarter, storeCsvStarterTargets } from '../../../src/core/templates/store-csv-starters';
import { deriveGuidedStepState, generateStarterCsv, getGuidedTask, GUIDED_TASK_GROUPS,
  type GuidedStepStatus, type GuidedTaskId } from '../../../src/core/ux/guided-tasks';
import { runPriceComparison, simulatePriceScenarios, type PriceComparison, type WhatIfScenario } from '../../../src/core/whatif/simulator';
import { listWorkbookSheets, openWorkbook } from '../../../src/core/xlsx';
import { detectHeaderRowIndex } from '../../../src/core/xlsx/header-row-detector';
import { inspectWorkbook } from '../../../src/core/xlsx/workbook-inspector';
import { parseBom, rollupBom, type BomCost } from '../../../src/core/bom/rollup';
import { buildWholesalePriceList, type WholesaleOptions, type WholesaleTier } from '../../../src/core/wholesale-pricelist/engine';
import { readWholesaleBaseline } from '../../../src/core/wholesale-pricelist/source';
import type { WholesaleIssue } from '../../../src/core/wholesale-pricelist/types';
import { LAUNCH_ROUTES } from '../../../src/web/seo/routes';
import { analyzeSimpleFile, type SimpleReviewXlsxCopy } from '../../../src/web/workbench/simpleHomeEngine';
import { buildSimpleXlsx } from '../../../src/web/workbench/simpleXlsxExport';
import { gs1CheckDigit } from '../../core/p6-catalog-fixtures';
import { syntheticBomBaseline } from './bom-fixtures';


const fuzzExecutions = { accepted: 0, discarded: 0, properties: 0 };

function recordFuzz<T>(details: fc.RunDetails<T>, target: number) {
  if (details.failed) throw new Error(fc.defaultReportMessage(details), { cause: details.errorInstance });
  expect(details.interrupted).toBe(false);
  expect(details.numRuns).toBe(target);
  expect(details.numSkips).toBe(0);
  fuzzExecutions.accepted += details.numRuns;
  fuzzExecutions.discarded += details.numSkips;
  fuzzExecutions.properties++;
}

function checkFuzz<T>(property: fc.IProperty<T>, settings: { seed: number; numRuns: number }) {
  recordFuzz(fc.check(property, settings), settings.numRuns);
}

async function checkAsyncFuzz<T>(property: fc.IAsyncProperty<T>, settings: { seed: number; numRuns: number }) {
  recordFuzz(await fc.check(property, settings), settings.numRuns);
}

const seed = 20261126;
const fixture = (name: string) => readFileSync(new URL(`../../../fixtures/shopify-price-diff/${name}`, import.meta.url));
const bytes = (value: string) => new TextEncoder().encode(value);
const csvBytes = (headers: string[], rows: string[][]) => bytes(serializeCsv(headers, rows, 'shopify-products'));
function cents(units: bigint): string {
  const digits = (units < 0n ? -units : units).toString().padStart(3, '0');
  return (units < 0n ? '-' : '') + digits.slice(0, -2) + '.' + digits.slice(-2);
}
const signedDecimal = fc.tuple(fc.constantFrom('-', '+'), fc.nat({ max: 1_000_000 }), fc.integer({ min: 10, max: 99 }))
  .map(([sign, integer, decimal]) => `${sign}${integer}.${decimal}`);
const dangerousText = fc.tuple(
  fc.constantFrom('', ' ', '\t', '\r', '\n', '\uFEFF', '\u200b'),
  fc.constantFrom('=HYPERLINK("https://example.invalid")', '+text', '-markup', '@label', '＝column', '＋tag', '－batch', '＠file', '-1e5'),
).map(([prefix, value]) => prefix + value);
const variedText = fc.oneof(
  { weight: 12, arbitrary: fc.string({ maxLength: 64 }) },
  { weight: 3, arbitrary: fc.constantFrom('a"b,c', 'first\rsecond\r\nthird\nfourth', '00,005', 'العربية / français', 'café', '🎁') },
  { weight: 1, arbitrary: fc.constant('part "quoted",\n'.repeat(4096)) },
  { weight: 3, arbitrary: dangerousText },
);

describe('M3 deterministic property replay', () => {
  it('preserves 240 serialized CSV matrices across encodings and fails closed on damaged encodings', () => {
    checkFuzz(fc.property(
      fc.array(variedText, { minLength: 1, maxLength: 6 }),
      fc.constantFrom('utf-8', 'utf-8-bom', 'utf-16le', 'windows-1252'),
      fc.uint8Array({ maxLength: 72 }),
      (values, encoding, mutation) => {
        const rows = values.map((value, index) => [`00${index}`, encoding === 'windows-1252' ? 'café ' + value.replace(/[^\x20-\x7e]/g, '?') : value]);
        const csv = serializeCsv(['SKU', 'Note'], rows, 'price-audit');
        const buffer = encoding === 'utf-8-bom' ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), bytes(csv)]) :
          encoding === 'utf-16le' ? Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(csv, 'utf16le')]) :
          encoding === 'windows-1252' ? Buffer.from(csv, 'latin1') : bytes(csv);
        const decoded = decodeCsv(buffer);
        expect(decoded.encoding).toBe(encoding);
        const parsed = parseCsv(decoded.text).records;
        expect(parsed.map(({ cells }) => cells)).toEqual([['SKU', 'Note'], ...rows]);
        expect(parsed.every((entry, index) => !entry.parseError && (index === 0 || entry.line > parsed[index - 1].line))).toBe(true);
        const invalidBytes = Buffer.concat([Buffer.from([0xfe, 0xff]), mutation]);
        expect(parseSupplier(invalidBytes, 'invalid.csv').sheets[0].issues[0].code).toBe('invalid-encoding');
        const arbitrary = parseSupplier(mutation, 'untrusted.csv');
        expect(arbitrary.sheets).toHaveLength(1);
      },
    ), { seed, numRuns: 240 });
  });

  it('processes 160 sparse XLSX and corrupted archive cases using real workbook bytes', () => {
    const entries = unzipSync(fixture('supplier-agency.xlsx'));
    const sheetPart = 'xl/worksheets/sheet2.xml';
    const worksheet = strFromU8(entries[sheetPart]);
    checkFuzz(fc.property(
      fc.integer({ min: 5, max: 1_000_000 }), fc.constantFrom('18.75', '0', '-12.50', 'NaN', '1e999', '1.234E1', 'Infinity'),
      fc.constantFrom('sparse', 'mismatched-address', 'formula', 'truncated'),
      (line, amount, mode) => {
        const adjusted = worksheet.replaceAll(/([="A-B])2(?=["<])/g, `$1${line}`).replace('<v>18.00</v>',
          mode === 'formula' ? '<f>2*9</f><v>18</v>' : `<v>${amount}</v>`);
        const data = zipSync({ ...entries, [sheetPart]: strToU8(mode === 'mismatched-address' ? adjusted.replace(`A${line}`, `A${line + 1}`) : adjusted) });
        const parsed = parseSupplier(mode === 'truncated' ? data.subarray(0, data.length - 15) : data, 'updated.xlsx');
        if (mode === 'truncated' || mode === 'mismatched-address') {
          expect(parsed.issues.map(({ code }) => code)).toEqual(['invalid-xlsx']);
          expect(parsed.sheets).toHaveLength(0);
        } else {
          expect(parsed.issues).toEqual([]);
          expect(parsed.sheets[1].rows).toHaveLength(1);
          const [row] = parsed.sheets[1].rows;
          expect(row.line).toBe(line);
          expect(row.cells[0]).toMatchObject({ value: 'P-02', kind: 'text' });
          expect(row.cells[1]).toMatchObject(mode === 'formula' ? { kind: 'formula', value: '18', formula: '2*9' } : { kind: 'number', value: amount });
        }
      },
    ), { seed: seed + 1, numRuns: 160 });
  });

  it('executes 220 Shopify joins and replays projections against every original variant field', () => {
    const headers = ['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price', 'Variant Compare At Price', 'Body (HTML)', 'Tags'];
    checkFuzz(fc.property(
      fc.array(fc.constantFrom('none', 'first', 'second', 'both'), { minLength: 1, maxLength: 8 }),
      fc.constantFrom('sku', 'handle-options'), fc.boolean(), fc.boolean(), fc.boolean(),
      (updates, joinKey, compareAt, duplicate, guardEnabled) => {
        const source = updates.flatMap((_, group) => [
          [`item-${group}`, `  Item ${group}, "new"  `, 'Color', 'Sand', `000${group}0`, '10.00', '19.00', 'first\r\nsecond', 'tags, original'],
          [`item-${group}`, '', '', 'Forest', `000${group}1`, '11.00', '', '', ''],
        ]);
        const supplierRows = source.flatMap(([handle, , , option, sku], index) => {
          const state = updates[Math.floor(index / 2)];
          if (!(state === 'both' || state === (index % 2 ? 'second' : 'first'))) return [];
          return [[...(joinKey === 'sku' ? [sku] : [handle, option]), '12.25', index % 2 ? '21.75' : '']];
        });
        if (duplicate) {
          const key = joinKey === 'sku' ? [source[0][4]] : [source[0][0], source[0][3]];
          if (!supplierRows.some((row) => row[0] === key[0] && (joinKey === 'sku' || row[1] === key[1]))) supplierRows.push([...key, '14.25', '']);
          supplierRows.push([...key, '11.50', '']);
        }
        const baseline = parseBaseline(csvBytes(headers, source));
        const input = parseSupplier(csvBytes([...(joinKey === 'sku' ? ['SKU'] : ['Handle', 'Option1 Value']), 'New Price', 'Compare-at price'], supplierRows.reverse()), 'batch.csv').sheets[0];
        const result = buildPriceDiff(baseline, input, { joinKey, compareAtColumn: compareAt ? input.headers.length - 1 : null, formulaGuard: guardEnabled });
        if (duplicate) {
          expect(result.issues.some(({ code }) => code === (joinKey === 'sku' ? 'duplicate-sku' : 'duplicate-variant-key'))).toBe(true);
          expect(result.updateCsv).toBeNull();
          return;
        }
        if (supplierRows.length === 0) {
          expect(result.status).toBe('no-changes');
          return;
        }
        expect(result.verification).toEqual({ checked: true, nonTargetFieldsChanged: 0, brokenVariantGroups: 0 });
        const [header, ...records] = parseCsv(decodeCsv(bytes(result.updateCsv!)).text).records;
        const expected = source.filter((_, index) => updates[Math.floor(index / 2)] !== 'none');
        expect(records).toHaveLength(expected.length);
        records.forEach(({ cells, parseError }, index) => {
          expect(parseError).toBeUndefined();
          const original = expected[index];
          const originalIndex = source.indexOf(original);
          const state = updates[Math.floor(originalIndex / 2)];
          const updated = state === 'both' || state === (originalIndex % 2 ? 'second' : 'first');
          expect(cells).toEqual([
            ...original.slice(0, 4), '', '', '', '', original[4], updated ? '12.25' : original[5],
            ...(compareAt ? [updated && originalIndex % 2 ? '21.75' : original[6]] : []),
          ]);
          expect(header.cells).not.toContain('Tags');
          expect(header.cells).not.toContain('Body (HTML)');
        });
        expect(baseline.rows.map(({ cells }) => cells.map(({ value }) => value))).toEqual(source);
      },
    ), { seed: seed + 2, numRuns: 220 });
  });

  it('executes 220 strict recipe roundtrips, reordered headers and unsafe mutations', () => {
    checkFuzz(fc.property(
      fc.nat({ max: 1_000_000 }), fc.integer({ min: 0, max: 100_000 }), fc.integer({ min: 0, max: 100_000_000 }),
      fc.boolean(), fc.constantFrom('schema', 'duplicate', 'missing', 'renamed', 'oversize', 'bad-encoding', 'valid'),
      (key, drop, increase, formulaGuard, mode) => {
        const sku = `SKU ${key}`;
        const price = `New price ${key}`;
        const recipe: SupplierRecipe = {
          version: 1, supplierLabel: `Agency ${key}`, joinKey: { type: 'sku', skuColumn: sku }, priceColumn: price,
          compareAtColumn: null, sheetName: null, dropThresholdPercent: drop / 1000, increaseThresholdPercent: increase / 1000, formulaGuard,
        };
        const validRecipe = serializeSupplierRecipe(recipe);
        expect(parseSupplierRecipe(bytes(validRecipe))).toEqual({ ok: true, value: recipe });
        if (mode === 'schema' || mode === 'duplicate' || mode === 'oversize' || mode === 'bad-encoding') {
          const mutated = mode === 'schema' ? bytes(JSON.stringify({ ...recipe, privateKey: 'unexpected' })) :
            mode === 'duplicate' ? bytes(validRecipe.replace('"version": 1', '"version": 0, "version": 1')) :
            mode === 'oversize' ? bytes(validRecipe + ' '.repeat(65_536)) : new Uint8Array([0xff, 0xfe, 0x7b]);
          expect(parseSupplierRecipe(mutated).ok).toBe(false);
          return;
        }
        const supplier = parseSupplier(csvBytes([mode === 'missing' ? 'Selling price' : mode === 'renamed' ? price.toUpperCase() : price, 'Notes', sku], []), 'batch.csv');
        const applied = applySupplierRecipe(recipe, supplier, 0);
        if (mode === 'valid') {
          expect(applied).toMatchObject({ ok: true, value: { selection: { priceColumn: 0, skuColumn: 2, confirmed: false, sameCurrencyConfirmed: false, formulaGuard } } });
        } else {
          expect(applied).toMatchObject({ ok: false, diagnostics: [{ code: 'recipe-missing-column', expected: price }] });
        }
      },
    ), { seed: seed + 3, numRuns: 220 });
  });

  it('neutralizes 180 dangerous text prefixes without changing any plain signed decimal', () => {
    checkFuzz(fc.property(signedDecimal, dangerousText, (amount, text) => {
      const guarded = guardSpreadsheetCell(text);
      expect(guarded).toBe("'" + text);
      expect(guardSpreadsheetCell(guarded)).toBe(guarded);
      expect(guardSpreadsheetCell(amount)).toBe(amount);
      const reparsed = parseCsv(decodeCsv(csvBytes(['Text', 'Amount'], [[guarded, amount]])).text);
      expect(reparsed.records[1].cells).toEqual([guarded, amount]);
    }), { seed: seed + 4, numRuns: 180 });
  });

  it('re-parses all 240 available bank and Stripe/PayPal repair exports without silent amount repair', () => {
    checkFuzz(fc.property(
      signedDecimal, variedText, dangerousText, fc.boolean(),
      fc.constantFrom('valid', 'NaN', 'Infinity', '1e9', '1,23', '($12.50)', '03/04/2026'),
      fc.constantFrom('bank', 'stripe', 'paypal'),
      (amount, description, formula, enabled, variant, format) => {
        const valid = variant === 'valid' || variant === '($12.50)';
        const date = variant === '03/04/2026' ? variant : '2026-11-24';
        const val = variant === 'valid' || variant === '03/04/2026' ? amount : variant;
        const platform = format === 'bank' ? 'quickbooks-bank' : 'stripe-paypal';
        const headers = format === 'bank' ? ['Date', 'Description', 'Amount'] :
          [format === 'stripe' ? 'Created (UTC)' : 'Date', 'Description', 'Gross', 'Fee', 'Net', 'Currency', ...(format === 'paypal' ? ['Balance Impact'] : [])];
        const row = (when: string, text: string, money: string) => format === 'bank' ? [when, text, money] :
          [when, text, money, '0', money, 'USD', ...(format === 'paypal' ? [money.startsWith('-') || money.startsWith('(') ? 'Debit' : 'Credit'] : [])];
        const options = { formulaGuard: enabled };
        const result = repairCsv(csvBytes(headers, [row(date, description, val), row('2026-11-25', formula, '-12.50')]), 'batch.csv', platform, options);
        if (!result.canDownload) {
          expect(result.repairedCsv).toBe('');
          expect(result.formulaGuard.neutralized).toEqual([]);
          expect(result.needsManualReviewCount).toBeGreaterThan(0);
          return;
        }
        expect(result.roundtripCheck).toMatchObject({ checked: true, autoFixableRemaining: 0 });
        const exported = parseCsv(decodeCsv(bytes(result.repairedCsv)).text).records;
        expect(exported.map(({ cells }) => cells)).toEqual([result.headers, ...result.rows.map(({ after }) => after)]);
        const amountIndex = result.headers.indexOf(platform === 'quickbooks-bank' ? 'Amount' : 'Net');
        expect(exported[2].cells[amountIndex]).toBe('-12.50');
        if (!valid && variant !== '03/04/2026') expect(exported[1].cells[amountIndex]).toBe(val);
        expect(result.formulaGuard.blocked).toEqual([]);
        if (enabled) expect(result.formulaGuard.neutralized).toContainEqual(expect.objectContaining({ row: result.rows[1].row, column: 'Description' }));
      },
    ), { seed: seed + 5, numRuns: 240 });
  });
});

describe('M8 deterministic catalog impact and non-target replay', () => {
  const decimal = (units: bigint, places: number) => {
    const digits = (units < 0n ? -units : units).toString().padStart(places + 1, '0');
    return `${units < 0n ? '-' : ''}${digits.slice(0, -places)}.${digits.slice(-places)}`;
  };
  const percent = (numerator: bigint, denominator: bigint) => {
    const negative = numerator < 0n;
    const absolute = (negative ? -numerator : numerator) * 10_000n;
    const remainder = absolute % denominator;
    const cents = absolute / denominator + (remainder + remainder >= denominator ? 1n : 0n);
    return decimal(negative ? -cents : cents, 2);
  };

  it('checks 800 exact FX margin cohorts and replays actual bytes through the whole catalog matrix', async () => {
    const amount = fc.bigInt({ min: 1n, max: 900719925474099300n });
    const headers = ['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price', 'Body (HTML)', 'Tags'];
    await checkAsyncFuzz(fc.asyncProperty(amount, amount, amount, amount, fc.bigInt({ min: 2400n, max: 25_000n }),
      fc.string({ maxLength: 30 }), async (retailA, retailB, costA, costB, rate, tag) => {
        const originals = [
          ['product', 'Exact title', 'Size', 'Small', 'A', decimal(retailA + 19n, 2), '<b>Markup & text</b>', tag],
          ['product', '', '', 'Large', 'B', decimal(retailB + 23n, 2), 'Keep,\n"bytes"', 'sibling'],
        ];
        const baselineBytes = csvBytes(headers, originals);
        const baseline = parseBaseline(baselineBytes);
        const supplier = parseSupplier(csvBytes(['SKU', 'Cost'], [['A', decimal(costA, 2)], ['B', decimal(costB, 2)]]), 'wholesale.csv').sheets[0];
        const pricingRule: PricingRule = { mode: 'direct', fx: { sourceCurrency: 'EUR', storeCurrency: 'USD', fxRate: decimal(rate, 4) } };
        const result = buildPriceDiff(baseline, supplier, { confirmed: true, fxRateConfirmed: true, pricingRule }, {
          2: { price: decimal(retailA, 2), confirm: true }, 3: { price: decimal(retailB, 2), confirm: true },
        });
        expect(result.canDownload).toBe(true);
        expect(await inspectImport('shopify', baselineBytes, result.updateBytes!)).toMatchObject({ verdict: 'PASS', changedSkus: 2 });
        expect(await inspectImport('shopify', baselineBytes, result.rollbackBytes!, result.updateBytes!))
          .toMatchObject({ verdict: 'PASS', rollback: { scope: 'paired-update', residualDiffs: 0 } });
        const denominatorA = retailA * 10_000n;
        const denominatorB = retailB * 10_000n;
        const numeratorA = denominatorA - costA * rate;
        const numeratorB = denominatorB - costB * rate;
        const a = numeratorA * denominatorB;
        const b = numeratorB * denominatorA;
        const den = denominatorA * denominatorB;
        const summary = analyzeCatalogImpact(result.rows, false);
        expect(summary.margin).toEqual({ count: 2, averagePercent: percent(a + b, 2n * den),
          lowestPercent: percent(a < b ? a : b, den), highestPercent: percent(a > b ? a : b, den),
          watchlistCount: Number(numeratorA <= 0n) + Number(numeratorB <= 0n) });
        expect(result.verification).toMatchObject({ nonTargetFieldsChanged: 0, brokenVariantGroups: 0 });
        for (const [restoring, payload] of [result.updateBytes!, result.rollbackBytes!].entries()) {
          const [head, ...records] = parseCsv(decodeCsv(payload).text).records;
          const actual = originals.map(row => [...row]);
          for (const [index, record] of records.entries()) {
            const fields = record.cells;
            for (const [position, column] of head.cells.entries()) {
              const originalIndex = headers.indexOf(column);
              if (originalIndex >= 0) actual[index][originalIndex] = fields[position];
            }
          }
          const expected = originals.map(row => [...row]);
          if (!restoring) {
            expected[0][5] = decimal(retailA, 2);
            expected[1][5] = decimal(retailB, 2);
          }
          expect(actual).toEqual(expected);
        }
      }), { seed: seed + 15, numRuns: 800 });
  }, 15_000);

  it('checks 550 half-open histogram and Woo sale-margin cases with BigInt sub-cent offsets', () => {
    const bounds = [-20n, -5n, 0n, 5n, 20n];
    checkFuzz(fc.property(fc.integer({ min: 0, max: 4 }), fc.integer({ min: -1, max: 1 }),
      fc.bigInt({ min: 1n, max: 5_000_000_000_000_000n }), fc.constantFrom('keep', 'watch', 'safe'), (index, direction, scale, mode) => {
        const units = scale * 100n + 17n;
        const oldPrice = units * 100n;
        const cut = bounds[index];
        const next = (100n + cut) * units + BigInt(direction);
        const sale = next / 2n;
        const cost = mode === 'watch' ? sale + 1n : sale - 1n;
        const headers = ['ID', 'Type', 'SKU', 'Parent', 'Name', 'Regular price', 'Sale price', 'Description'];
        const baseline = parseWooCommerceBaseline(csvBytes(headers, [['1', 'simple', '001', '', 'Item', decimal(oldPrice, 6), decimal(sale, 6), 'Exact']]));
        const supplier = parseSupplier(csvBytes(['SKU', 'Wholesale Price'], [['001', decimal(cost, 6)]]), 'costs.csv').sheets[0];
        const result = buildPriceDiff(baseline, supplier, { confirmed: true }, { 2: { price: decimal(next, 6), confirm: true } });
        const impact = createCatalogImpact(false);
        const row = impact.add(result.rows[0]);
        expect(row?.grossMarginPercent).toBe(percent(sale - cost, sale));
        expect(row?.belowOrAtCost).toBe(mode === 'watch');
        const expected = [
          [0, 1, 1], [1, 2, 2], [2, 3, 4], [4, 4, 5], [5, 5, 6],
        ][index][direction + 1];
        expect(impact.summarize().histogram.map(({ count }) => count)).toEqual(Array.from({ length: 7 }, (_, key) => Number(key === expected)));
      }), { seed: seed + 16, numRuns: 550 });
  });
});

describe('M4 deterministic property replay', () => {
  it('checks 290 exact wholesale transformations against independently derived cents and ending bounds', () => {
    const decimal = (value: number, places: number) => {
      const digits = Math.abs(value).toString().padStart(places + 1, '0');
      return (value < 0 ? '-' : '') + digits.slice(0, -places) + '.' + digits.slice(-places);
    };
    checkFuzz(fc.property(
      fc.integer({ min: 1, max: 1_000_000 }), fc.integer({ min: 1, max: 700 }),
      fc.integer({ min: 0, max: 3_999 }), fc.integer({ min: -9_999, max: 9_999 }),
      fc.integer({ min: 0, max: 2_500_000 }), fc.constantFrom('multiplier', 'percent-markup', 'target-margin'),
      fc.constantFrom('none', 'ending-99', 'ending-95', 'nearest-whole'),
      (cost, factor, fee, percent, minimum, mode, rounding) => {
        const floor = minimum === 0 ? undefined : decimal(minimum, 4);
        const rule: PricingRule = mode === 'multiplier'
          ? { mode, multiplier: decimal(factor, 2), fixedFee: decimal(fee, 3), minimumRetail: floor, rounding }
          : mode === 'percent-markup'
            ? { mode, markupPercent: decimal(percent, 2), minimumRetail: floor, rounding }
            : { mode, marginPercent: decimal(Math.abs(percent), 2), minimumRetail: floor, rounding };
        // Input uses 1/10,000 currency units. Express each result in cents as an
        // independent integer ratio so divisibility and the exact ties are visible.
        const [numerator, denominator] = mode === 'multiplier'
          ? [BigInt(cost * factor + fee * 1_000), 10_000n]
          : mode === 'percent-markup'
            ? [BigInt(cost * (10_000 + percent)), 1_000_000n]
            : [BigInt(cost * 100), BigInt(10_000 - Math.abs(percent))];
        const output = preparePricing(rule)(readAmount(decimal(cost, 4))!);
        const cents = output?.units ?? 0n;
        const minimumCents = BigInt(minimum);
        expect(cents * 100n >= minimumCents).toBe(true);
        if (rounding === 'ending-99' || rounding === 'ending-95') {
          expect(cents % 100n).toBe(rounding === 'ending-99' ? 99n : 95n);
          expect(cents * denominator >= numerator).toBe(true);
          expect((cents - 100n) * denominator < numerator || (cents - 100n) * 100n < minimumCents).toBe(true);
        } else {
          const interval = rounding === 'nearest-whole' ? 100n : 1n;
          const divisor = interval * denominator;
          const minimumSteps = (minimumCents + interval * 100n - 1n) / (interval * 100n);
          const nearest = numerator / divisor + (numerator % divisor * 2n >= divisor ? 1n : 0n);
          expect(cents).toBe(interval * (nearest > minimumSteps ? nearest : minimumSteps));
        }
        if (output) expect(output.text).toMatch(/^\d+\.\d{2}$/);
      },
    ), { seed: seed + 6, numRuns: 290 });
  });

  it('replays 300 actual update and rollback byte pairs into exact original full matrices', async () => {
    const headers = ['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price', 'Variant Compare At Price', 'Tags', 'Image Src'];
    await checkAsyncFuzz(fc.asyncProperty(
      fc.integer({ min: 1, max: 900 }),
      fc.array(fc.constantFrom('none', 'first', 'second', 'both'), { minLength: 1, maxLength: 8 }),
      fc.constantFrom('sku', 'handle-options'), fc.boolean(), fc.boolean(),
      async (cost, affected, joinKey, compareAt, guardEnabled) => {
        const groups = ['first', ...affected];
        const base = groups.flatMap((_, group) => [
          [`item-${group}`, `  Côte "${group}", Red  `, 'Color', 'Red', `000${group}0`, '0010.000', '', 'a,b', ''],
          [`item-${group}`, '', '', 'Blue', `000${group}1`, '0011.000', '020.000', '', ''],
          [`item-${group}`, '', '', '', '', '', '', '', `https://example.invalid/${group}.png`],
        ]);
        const inputRows = base.flatMap(([handle, , , option, sku], index) => {
          const state = groups[Math.floor(index / 3)];
          if (!sku || !(state === 'both' || state === (index % 3 ? 'second' : 'first'))) return [];
          return [[...(joinKey === 'sku' ? [sku] : [handle, option]), String(cost), `${2 * cost + 5}.${index % 3 ? '75' : '25'}`]];
        });
        const supplierHeaders = [...(joinKey === 'sku' ? ['SKU'] : ['Handle', 'Option1 Value']), 'Cost', 'Compare-at price'];
        const supplier = parseSupplier(csvBytes(supplierHeaders, inputRows.reverse()), 'batch.csv').sheets[0];
        const baselineBytes = csvBytes(headers, base);
        const baseline = parseBaseline(baselineBytes);
        const result = buildPriceDiff(baseline, supplier, {
          joinKey, confirmed: true, compareAtColumn: compareAt ? supplierHeaders.length - 1 : null, formulaGuard: guardEnabled,
          dropThresholdPercent: 100, increaseThresholdPercent: 100_000,
          pricingRule: { mode: 'multiplier', multiplier: '2', rounding: 'ending-99' },
        });
        expect(result.canDownload).toBe(true);
        expect(await inspectImport('shopify', baselineBytes, result.updateBytes!)).toMatchObject({ verdict: 'PASS' });
        expect(await inspectImport('shopify', baselineBytes, result.rollbackBytes!, result.updateBytes!))
          .toMatchObject({ verdict: 'PASS', rollback: { scope: 'paired-update', residualDiffs: 0 } });
        const original = base.map((row) => [...row]);
        const replay = (data: Uint8Array) => {
          const [header, ...records] = parseCsv(decodeCsv(data).text).records;
          const keys: string[] = [];
          for (const { cells, parseError } of records) {
            expect(parseError).toBeUndefined();
            const sku = cells[header.cells.indexOf('Variant SKU')];
            keys.push(sku);
            const row = original.find((row) => row[4] === sku)!;
            header.cells.forEach((column, index) => {
              const position = headers.indexOf(column);
              if (position !== -1) row[position] = cells[index];
              else expect(cells[index]).toBe('');
            });
          }
          return keys;
        };
        const keys = replay(result.updateBytes!);
        expect(keys).toEqual(base.filter((row, index) => row[4] && groups[Math.floor(index / 3)] !== 'none').map((row) => row[4]));
        expect(original).toEqual(base.map((record, index) => {
          const state = groups[Math.floor(index / 3)];
          if (!record[4] || !(state === 'both' || state === (index % 3 ? 'second' : 'first'))) return record;
          const row = [...record];
          row[5] = `${2 * cost}.99`;
          if (compareAt) row[6] = `${2 * cost + 5}.${index % 3 ? '75' : '25'}`;
          return row;
        }));
        expect(replay(result.rollbackBytes!)).toEqual(keys);
        expect(original).toEqual(base);
        expect(result.rollbackVerification).toEqual({ checked: true, restoredVariants: keys.length });
      },
    ), { seed: seed + 7, numRuns: 300 });
  }, 15_000);
});

describe('M5 deterministic property replay', () => {
  it('matches independently computed FX retail and automatic compare-at cents across 350 full comparisons', () => {
    const baseline = parseBaseline(fixture('baseline-fx.csv'));
    const centsText = (cents: bigint) => `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
    checkFuzz(fc.property(
      fc.integer({ min: 1_000, max: 6_000 }), fc.integer({ min: 8_000, max: 18_000 }),
      fc.integer({ min: 100, max: 300 }), fc.integer({ min: 0, max: 150 }),
      fc.constantFrom('none', 'ending-99', 'ending-95', 'nearest-whole'),
      (cost, rate, markup, fee, rounding) => {
        const source = csvBytes(['SKU', 'Cost', 'Currency'], [['001', centsText(BigInt(cost)), 'EUR']]);
        const sheet = parseSupplier(source, 'batch.csv').sheets[0];
        const rule: PricingRule = {
          mode: 'multiplier', multiplier: centsText(BigInt(markup)), fixedFee: centsText(BigInt(fee)), rounding,
          fx: { sourceCurrency: 'EUR', storeCurrency: 'USD', fxRate: (rate / 10_000).toFixed(4) },
          compareAtRule: { multiplier: '1.25' },
        };
        function expected(numerator: bigint, denominator: bigint): bigint {
          if (rounding === 'ending-99' || rounding === 'ending-95') {
            const whole = numerator / (denominator * 100n);
            const ending = rounding === 'ending-99' ? 99n : 95n;
            const lower = whole * 100n + ending;
            return lower * denominator < numerator ? lower + 100n : lower;
          }
          const stepSize = rounding === 'nearest-whole' ? 100n : 1n;
          const divisor = denominator * stepSize;
          const fraction = numerator % divisor;
          return (numerator / divisor + (fraction >= divisor - fraction ? 1n : 0n)) * stepSize;
        }
        const retail = expected(BigInt(cost * rate * markup + fee * 1_000_000), 1_000_000n);
        const compareAt = expected(retail * 5n, 4n);
        const result = buildPriceDiff(baseline, sheet, {
          confirmed: true, fxRateConfirmed: true, dropThresholdPercent: 100, increaseThresholdPercent: 100_000, pricingRule: rule,
        });
        const finalRetail = retail === 2_000n ? '020.000' : centsText(retail);
        expect(result.canDownload).toBe(true);
        expect(result.rows[0]).toMatchObject({ computedPrice: centsText(retail), newPrice: finalRetail, newCompareAtPrice: centsText(compareAt), fxApplied: rule.fx });
        const [, record] = parseCsv(decodeCsv(result.updateBytes!).text).records;
        expect(record.cells.slice(-2)).toEqual([finalRetail, centsText(compareAt)]);
      },
    ), { seed: seed + 8, numRuns: 350 });
  });

  it('checks 350 v3 recipe and exact FX rollback replays, including unsafe batch and Compare-at inputs', () => {
    const baseline = parseBaseline(fixture('baseline-fx.csv'));
    const original = baseline.rows.map(({ cells }) => cells.map(({ value }) => value));
    checkFuzz(fc.property(
      fc.integer({ min: 5, max: 100 }), fc.integer({ min: 1000, max: 2000 }),
      fc.constantFrom('auto', 'mapped', 'unconfirmed', 'lower', 'conflicting-unit'),
      (cost, rate, mode) => {
        const auto = mode === 'auto' || mode === 'unconfirmed';
        const unit = mode === 'conflicting-unit' ? 'GBP' : 'EUR';
        const compare = (mode === 'lower' ? cost : 3 * cost).toString();
        const initial = ['SKU', 'Cost', 'Compare-at price', 'Currency'];
        const pricingRule: PricingRule = {
          mode: 'multiplier', multiplier: '2.2', rounding: 'ending-99',
          fx: { sourceCurrency: 'EUR', storeCurrency: 'USD', fxRate: (rate / 1000).toFixed(3) },
          ...(auto ? { compareAtRule: { multiplier: '1.25' } } : {}),
        };
        const created = createSupplierRecipe('Agency', initial, {
          confirmed: true, fxRateConfirmed: true, joinKey: 'sku', skuColumn: 0, priceColumn: 1, compareAtColumn: auto ? null : 2,
          dropThresholdPercent: 100, increaseThresholdPercent: 100_000, pricingRule,
        }, null);
        if (!created.ok) throw new Error('Expected v3 recipe');
        const parsed = parseSupplierRecipe(bytes(serializeSupplierRecipe(created.value)));
        expect(parsed).toEqual(created);
        if (!parsed.ok) throw new Error('Expected valid serialized recipe');
        const supplier = parseSupplier(csvBytes(initial.reverse(), [[unit, compare, cost.toString(), '001']]), 'new.csv');
        const applied = applySupplierRecipe(parsed.value, supplier, 0);
        expect(applied).toMatchObject({ ok: true, value: { selection: { confirmed: false, fxRateConfirmed: false, skuColumn: 3, priceColumn: 2 } } });
        if (!applied.ok) throw new Error('Expected an applied v3 recipe');
        const result = buildPriceDiff(baseline, supplier.sheets[0], { ...applied.value.selection, confirmed: true, fxRateConfirmed: mode !== 'unconfirmed' });
        if (mode === 'unconfirmed' || mode === 'lower' || mode === 'conflicting-unit') {
          const code = mode === 'unconfirmed' ? 'fx-rate-confirmation-required' : mode === 'lower' ? 'compare-at-not-above-price' : 'fx-source-currency-conflict';
          expect(result.issues).toContainEqual(expect.objectContaining({ code, blocking: true }));
          expect(result).toMatchObject({ canDownload: false, updateBytes: null, rollbackBytes: null });
          return;
        }
        expect(result.canDownload).toBe(true);
        const matrix = original.map((row) => [...row]);
        for (const data of [result.updateBytes!, result.rollbackBytes!]) {
          const [header, ...records] = parseCsv(decodeCsv(data).text).records;
          expect(records).toHaveLength(2);
          for (const { cells, parseError } of records) {
            expect(parseError).toBeUndefined();
            const sku = cells[header.cells.indexOf('Variant SKU')];
            const originalIndex = original.findIndex((row) => row[4] === sku);
            header.cells.forEach((column, index) => {
              const position = baseline.headers.indexOf(column);
              if (position >= 0) matrix[originalIndex][position] = cells[index];
              else expect(cells[index]).toBe('');
            });
          }
        }
        expect(matrix).toEqual(original);
        expect(result.rollbackVerification).toEqual({ checked: true, restoredVariants: 2 });
      },
    ), { seed: seed + 9, numRuns: 350 });
  });
});


describe('M6 deterministic multi-supplier and inventory replay', () => {
  const headers = ['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price', 'Inventory quantity', 'Tags', 'Image Src'];
  const baselineRows = [
    ['stock', 'Stock', 'Color', 'Red', '0001', '10.000', '00100', 'unchanged', ''],
    ['stock', '', '', 'Blue', '0002', '020.00', '-0003', '', ''],
    ['stock', '', '', '', '', '', '', '', 'https://example.invalid/image.png'],
    ['other', 'Other', 'Title', 'Default Title', '9000', '011.00', '27', 'original', ''],
  ];
  const baselineBytes = csvBytes(headers, baselineRows);
  const baseline = parseBaseline(baselineBytes);
  const selection = { inventoryColumn: 2, inventoryDropThresholdPercent: 100 };

  it('replays 500 three-source exact price choices in both directions against the whole original matrix', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.uniqueArray(fc.integer({ min: 1, max: 9_999 }), { minLength: 3, maxLength: 3 }),
      fc.tuple(fc.integer({ min: 20, max: 200 }), fc.integer({ min: 20, max: 200 }), fc.integer({ min: 20, max: 200 })),
      fc.constantFrom('prefer-first', 'prefer-last', 'prefer-lowest', 'prefer-highest'), fc.boolean(),
      async (amounts, quantities, conflictPolicy, guardEnabled) => {
        const prices = amounts.map(amount => `11.0000000000000000${String(amount).padStart(4, '0')}`);
        const inputs = prices.map((price, index) => {
          const filename = `supplier-${index}.csv`;
          const sheet = parseSupplier(csvBytes(['SKU', 'Price', 'Stock'], [['0001', price, String(quantities[index])]]), filename).sheets[0];
          return { supplierId: filename, filename, sheet, selection: { ...selection, formulaGuard: guardEnabled } };
        });
        const winner = conflictPolicy === 'prefer-first' ? 0 : conflictPolicy === 'prefer-last' ? 2 :
          amounts.indexOf(conflictPolicy === 'prefer-lowest' ? Math.min(...amounts) : Math.max(...amounts));
        const expectedQuantity = quantities[winner] === 100 ? '00100' : String(quantities[winner]);
        const result = buildMultiSupplierDiff(baseline, inputs, { conflictPolicy, conflictPolicyConfirmed: true });
        expect(result).toMatchObject({ canDownload: true, overlapCount: 1, conflictCount: 1, rollbackVerification: { checked: true, restoredVariants: 2 } });
        expect(await inspectImport('shopify', baselineBytes, result.updateBytes!))
          .toMatchObject({ verdict: 'PASS', matchedRows: 2, changedSkus: 1, unchangedSiblingSkus: 1 });
        expect(await inspectImport('shopify', baselineBytes, result.rollbackBytes!, result.updateBytes!))
          .toMatchObject({ verdict: 'PASS', rollback: { scope: 'paired-update', residualDiffs: 0 } });
        expect(result.rows[0]).toMatchObject({ supplierId: inputs[winner].supplierId, newPrice: prices[winner], newInventoryQty: expectedQuantity });
        const copy = baselineRows.map(row => [...row]);
        const replay = (payload: Uint8Array) => {
          const [header, ...variants] = parseCsv(decodeCsv(payload).text).records;
          expect(variants).toHaveLength(2);
          expect(header.cells).not.toContain('Tags');
          expect(header.cells).not.toContain('Image Src');
          for (const { cells, parseError } of variants) {
            expect(parseError).toBeUndefined();
            const sku = cells[header.cells.indexOf('Variant SKU')];
            const target = copy.find(row => row[4] === sku)!;
            header.cells.forEach((column, index) => {
              const position = headers.indexOf(column === 'Variant Inventory Qty' ? 'Inventory quantity' : column);
              if (position < 0) expect(cells[index]).toBe('');
              else target[position] = cells[index];
            });
          }
        };
        replay(result.updateBytes!);
        expect(copy).toEqual(baselineRows.map((row, index) => index === 0
          ? [...row.slice(0, 5), prices[winner], expectedQuantity, ...row.slice(7)] : row));
        replay(result.rollbackBytes!);
        expect(copy).toEqual(baselineRows);
        expect(baseline.rows.map(({ cells }) => cells.map(({ value }) => value))).toEqual(baselineRows);
      },
    ), { seed: seed + 10, numRuns: 500 });
  }, 15_000);

  it('replays 450 v4 recipes and verifies exact independent threshold decisions and immutable inputs', () => {
    checkFuzz(fc.property(
      fc.integer({ min: 0, max: 200 }), fc.integer({ min: 0, max: 100_000 }),
      fc.constantFrom('valid', 'explicit-approval', 'fractional', 'missing', 'negative'),
      (stock, tolerance, mode) => {
        const source = mode === 'fractional' ? `${stock}.0` : mode === 'missing' ? '' : mode === 'negative' ? `-${stock}` : String(stock);
        const recipe = createSupplierRecipe('Vendor', ['SKU', 'Price', 'Stock'], {
          skuColumn: 0, priceColumn: 1, inventoryColumn: 2, joinKey: 'sku', confirmed: true,
          conflictPolicy: 'prefer-lowest', inventoryDropThresholdPercent: tolerance / 1000,
        }, null);
        expect(recipe.ok).toBe(true);
        if (!recipe.ok) throw new Error('Expected a v4 recipe');
        expect(parseSupplierRecipe(bytes(serializeSupplierRecipe(recipe.value)))).toEqual(recipe);
        const supplier = parseSupplier(csvBytes(['Stock', 'Price', 'SKU'], [[source, '11', '0001']]), 'reordered.csv');
        const recovered = applySupplierRecipe(recipe.value, supplier, 0);
        expect(recovered).toMatchObject({ ok: true, value: { selection: { confirmed: false, inventoryColumn: 0, conflictPolicy: 'prefer-lowest' } } });
        if (!recovered.ok) throw new Error('Expected exact recipe mapping');
        const output = buildPriceDiff(baseline, supplier.sheets[0], { ...recovered.value.selection, confirmed: true },
          mode === 'explicit-approval' ? { 2: { confirm: true } } : {});
        const invalid = mode === 'fractional' || mode === 'missing' || mode === 'negative';
        const guard = stock === 0 || (100 - stock) * 1000 > tolerance;
        if (invalid || guard && mode !== 'explicit-approval') {
          expect(output).toMatchObject({ canDownload: false, updateBytes: null, rollbackBytes: null });
          expect(output.issues).toContainEqual(expect.objectContaining({ blocking: true, code: invalid
            ? 'invalid-inventory-qty' : stock === 0 ? 'inventory-zero-out' : 'inventory-drop' }));
        } else {
          expect(output).toMatchObject({ canDownload: true, verification: { nonTargetFieldsChanged: 0, brokenVariantGroups: 0 } });
          const update = parseCsv(decodeCsv(output.updateBytes!).text).records;
          const rollback = parseCsv(decodeCsv(output.rollbackBytes!).text).records;
          expect(update.map(({ cells }) => cells.at(-1))).toEqual(['Variant Inventory Qty', stock === 100 ? '00100' : String(stock), '-0003']);
          expect(rollback.map(({ cells }) => cells.at(-1))).toEqual(['Variant Inventory Qty', '00100', '-0003']);
        }
        expect(supplier.sheets[0].rows[0].cells[0].value).toBe(source);
        expect(baseline.rows.map(({ cells }) => cells.map(({ value }) => value))).toEqual(baselineRows);
      },
    ), { seed: seed + 11, numRuns: 450 });
  });
});

describe('M7 deterministic tiered pricing and WooCommerce replay', () => {
  const decimal = (number: number | bigint, places: number) => {
    const digits = number.toString().padStart(places + 1, '0');
    return digits.slice(0, -places) + '.' + digits.slice(-places);
  };

  it('matches 900 exact FX tier and rounding decisions against independent integer arithmetic', () => {
    checkFuzz(fc.property(
      fc.integer({ min: 1, max: 50_000 }), fc.constantFrom(10_000, 12_500, 17_500),
      fc.uniqueArray(fc.integer({ min: 1, max: 300_000 }), { minLength: 1, maxLength: 5 }),
      fc.integer({ min: 100, max: 500 }), fc.integer({ min: 0, max: 50_000 }), fc.integer({ min: 0, max: 500 }),
      fc.integer({ min: 0, max: 400_000 }), fc.constantFrom('none', 'ending-99', 'ending-95', 'nearest-whole'),
      fc.constantFrom('boundary', 'over', 'under', 'natural', 'non-monotonic', 'missing-catch-all'),
      (amount, rate, limits, factor, percent, fee, floor, rounding, mode) => {
        const force = mode === 'boundary' || mode === 'over' || mode === 'under';
        const source = force ? amount * 4 + (mode === 'over' ? 1 : mode === 'under' ? -1 : 0) : amount;
        const cutoffs = [...new Set(force ? [amount * 4 * rate / 10_000, ...limits.slice(1)] : limits)].sort((a, b) => a - b);
        const brackets: PricingBracket[] = [...cutoffs.map(limit => decimal(limit, 2)), null].map((upTo, index) =>
          index % 2 === 0 ? { upTo, mode: 'multiplier', multiplier: decimal(factor + index, 2), fixedFee: decimal(fee, 2) } :
            { upTo, mode: 'percent-markup', markupPercent: decimal(percent + index, 2), fixedFee: decimal(fee, 2) });
        if (mode === 'non-monotonic') brackets.splice(1, 0, { ...brackets[0] });
        if (mode === 'missing-catch-all') brackets.at(-1)!.upTo = '999999.99';
        const rule: PricingRule = {
          mode: 'tiered-brackets', brackets, rounding, minimumRetail: floor > 0 ? decimal(floor, 4) : undefined,
          fx: { sourceCurrency: 'EUR', storeCurrency: 'USD', fxRate: decimal(rate, 4) },
        };
        if (mode === 'non-monotonic' || mode === 'missing-catch-all') {
          expect(validatePricingRule(rule)).toBeTruthy();
          return;
        }
        expect(validatePricingRule(rule)).toBeNull();
        const comparison = BigInt(source) * BigInt(rate);
        const tier = cutoffs.filter(cutoff => comparison > BigInt(cutoff) * 10_000n).length;
        const denominator = 100_000_000n;
        const ratePerTenThousand = BigInt(tier % 2 === 0 ? 100 * (factor + tier) : 10_000 + percent + tier);
        const adjusted = comparison * ratePerTenThousand + BigInt(fee) * denominator;
        const minimum = BigInt(floor) * 1_000_000n;
        const step = rounding === 'nearest-whole' ? 100n : 1n;
        let expected: bigint;
        if (rounding === 'ending-99' || rounding === 'ending-95') {
          const ending = rounding === 'ending-99' ? 99n : 95n;
          const target = adjusted < minimum ? minimum : adjusted;
          const candidate = (target / (100n * denominator)) * 100n + ending;
          expected = candidate * denominator < target ? candidate + 100n : candidate;
          expect((expected - 100n) * denominator < target).toBe(true);
        } else {
          const divisor = denominator * step;
          const remainder = adjusted % divisor;
          const nearest = (adjusted / divisor + (remainder >= divisor - remainder ? 1n : 0n)) * step;
          const floored = (minimum / divisor + (minimum % divisor === 0n ? 0n : 1n)) * step;
          expected = nearest < floored ? floored : nearest;
        }
        const result = preparePricing(rule)(readAmount(decimal(source, 2))!);
        if (expected === 0n) expect(result).toBeNull();
        else {
          expect(result?.text).toBe(decimal(expected, 2));
          expect(result?.matchedTier).toMatch(new RegExp('^Tier ' + (tier + 1) + ' '));
        }
      },
    ), { seed: seed + 12, numRuns: 900 });
  });

  it('replays 650 WooCommerce parent groups and rejects anomaly cases before either download', async () => {
    const headers = ['ID', 'Type', 'SKU', 'Parent', 'Regular price', 'Sale price', 'Stock', 'Description', 'Images', 'Meta:test'];
    await checkAsyncFuzz(fc.asyncProperty(
      fc.integer({ min: 1, max: 100_000 }), fc.integer({ min: 50, max: 150 }), fc.integer({ min: 1, max: 1000 }), fc.boolean(),
      fc.constantFrom('ordinary', 'backorder', 'broken-parent', 'duplicate-sku', 'duplicate-id', 'scientific', 'inherited-stock', 'retained-sale'),
      async (key, amount, stock, idRef, mode) => {
        const parentId = String(key * 3);
        const parentSku = '00' + parentId;
        const childId = String(key * 3 + 1);
        const siblingId = String(key * 3 + 2);
        const sku = '00' + childId;
        const parent = mode === 'broken-parent' ? 'id:999999999' : idRef ? 'id:' + parentId : parentSku;
        const regular = mode === 'retained-sale' ? '39.00' : decimal(amount * 100 + 3, 2);
        const originals = [
          [parentId, 'variable', parentSku, '', '', '', '', 'Parent, exact"\r\nText', 'https://example.invalid/p', 'literal'],
          [childId, 'variation, virtual', sku, parent, '045.000', '40.00', mode === 'inherited-stock' ? 'parent' : mode === 'backorder' ? '-003' : '004', 'Variation', '', ''],
          [mode === 'duplicate-id' ? childId : siblingId, 'variation', mode === 'duplicate-sku' ? sku : '00' + siblingId,
            parentSku, '30', '', '002', 'Untouched sibling', '', 'sibling'],
        ];
        const baselineBytes = csvBytes(headers, originals);
        const baseline = parseWooCommerceBaseline(baselineBytes);
        const supplier = parseSupplier(csvBytes(['SKU', 'Price', 'Stock'], [[mode === 'scientific' ? '123E4' : sku, regular, String(stock)]]), 'woo.csv').sheets[0];
        const result = buildMultiSupplierDiff(baseline, [{ supplierId: 'csv', filename: 'woo.csv', sheet: supplier,
          selection: { confirmed: true, inventoryColumn: 2, dropThresholdPercent: 100, increaseThresholdPercent: 100_000 } }]);
        const anomalies: Record<string, string> = { 'broken-parent': 'invalid-woo-parent', 'duplicate-sku': 'duplicate-sku',
          'duplicate-id': 'duplicate-woo-id', scientific: 'scientific-sku', 'inherited-stock': 'woo-stock-not-managed', 'retained-sale': 'woo-sale-not-below-regular' };
        if (anomalies[mode]) {
          expect(result.issues).toContainEqual(expect.objectContaining({ code: anomalies[mode], blocking: true }));
          expect(result).toMatchObject({ canDownload: false, updateBytes: null, rollbackBytes: null });
          return;
        }
        expect(result).toMatchObject({ canDownload: true, verification: { checked: true, nonTargetFieldsChanged: 0, brokenVariantGroups: 0 },
          rollbackVerification: { checked: true, restoredVariants: 1 } });
        expect(await inspectImport('woocommerce', baselineBytes, result.updateBytes!)).toMatchObject({ verdict: 'PASS', matchedRows: 1 });
        expect(await inspectImport('woocommerce', baselineBytes, result.rollbackBytes!, result.updateBytes!))
          .toMatchObject({ verdict: 'PASS', rollback: { scope: 'paired-update', residualDiffs: 0 } });
        const matrix = originals.map(row => [...row]);
        for (const [restoring, payload] of [result.updateBytes!, result.rollbackBytes!].entries()) {
          const [header, ...data] = parseCsv(decodeCsv(payload).text).records;
          expect(header.cells).toEqual([...headers.slice(0, 5), 'Stock']);
          expect(data).toHaveLength(1);
          const [{ cells, parseError }] = data;
          expect(parseError).toBeUndefined();
          expect(cells.slice(0, 4)).toEqual(originals[1].slice(0, 4));
          header.cells.forEach((column, index) => { matrix[1][headers.indexOf(column)] = cells[index]; });
          const expected = originals.map(row => [...row]);
          if (!restoring) {
            expected[1][4] = regular;
            expected[1][6] = stock === 4 && mode !== 'backorder' ? '004' : String(stock);
          }
          expect(matrix).toEqual(expected);
        }
      },
    ), { seed: seed + 13, numRuns: 650 });
  }, 15_000);

  it('roundtrips 100 v5 tier recipes and strict portable workspace profiles', () => {
    checkFuzz(fc.property(
      fc.integer({ min: 1, max: 99_999 }), fc.constantFrom('shopify', 'woocommerce'), fc.boolean(),
      (cost, platform, withFx) => {
        const pricingRule = { mode: 'tiered-brackets', brackets: [
          { mode: 'multiplier', upTo: decimal(cost, 2), multiplier: '2.5' },
          { mode: 'percent-markup', upTo: null, markupPercent: '35', fixedFee: '0.01' },
        ] } satisfies PricingRule;
        const profile = createWorkspaceProfile({ version: 1, storeName: 'Store ' + cost, platform, storeCurrency: 'USD', pricingRule });
        if (!profile.ok) throw new Error('Expected valid profile');
        const json = serializeWorkspaceProfile(profile.value);
        expect(parseWorkspaceProfile(bytes(json))).toEqual(profile);
        expect(parseWorkspaceProfile(bytes(json.replace('"version": 1,', '"version": 2, "version": 1,'))).ok).toBe(false);
        const fx = withFx ? { sourceCurrency: 'EUR', storeCurrency: 'USD', fxRate: '1.23' } : undefined;
        const recipe = createSupplierRecipe('Vendor', ['SKU', 'Price'], {
          joinKey: 'sku', skuColumn: 0, priceColumn: 1, confirmed: true, pricingRule: { ...pricingRule, ...(fx ? { fx } : {}) },
        }, null);
        if (!recipe.ok) throw new Error('Expected valid recipe');
        expect(recipe.value.version).toBe(5);
        expect(parseSupplierRecipe(bytes(serializeSupplierRecipe(recipe.value)))).toEqual(recipe);
      },
    ), { seed: seed + 14, numRuns: 100 });
  });
});

describe('M9 deterministic fee, currency split and custody replay', () => {
  it('replays 1,200 exact signed fee reconciliations and blocked cent mutations across both layouts', () => {
    checkFuzz(fc.property(
      fc.bigInt({ min: -(10n ** 24n), max: 10n ** 24n }), fc.bigInt({ min: -25_000n, max: 25_000n }),
      fc.constantFrom(-1n, 0n, 1n), fc.boolean(),
      (gross, fee, discrepancy, paypal) => {
        const computed = paypal ? gross + fee : gross - fee;
        const received = computed + discrepancy;
        const rawAmounts = [cents(gross), cents(fee), cents(received)];
        const headers = paypal ? ['Date', 'Name', 'Gross', 'Fee', 'Net', 'Currency', 'Transaction ID', 'Balance Impact'] :
          ['created_utc', 'description', 'gross', 'fee', 'net', 'currency', 'balance_transaction_id'];
        const input = csvBytes(headers, [['2026-11-24', 'Splits,\nunchanged', ...rawAmounts, 'USD', 'D1',
          ...(paypal ? [received < 0n ? 'Debit' : 'Credit'] : [])]]);
        for (const stripePayPalOutput of ['accounting', 'quickbooks-3col'] as const) {
          const result = repairCsv(input, 'ledger.csv', 'stripe-paypal', { stripePayPalOutput });
          const blocked = discrepancy !== 0n || (stripePayPalOutput === 'quickbooks-3col' && received === 0n);
          expect(result.canDownload).toBe(!blocked);
          expect(result.rows[0].before.slice(2, 5)).toEqual(rawAmounts);
          if (blocked) {
            expect(result.repairedCsv).toBe('');
            if (discrepancy !== 0n) {
              expect(result.issues).toContainEqual(expect.objectContaining({ code: 'reconciliation-mismatch', row: 2,
                reconciliation: { gross: rawAmounts[0], fee: rawAmounts[1], net: rawAmounts[2], expectedNet: cents(computed),
                  feeConvention: paypal ? 'signed-movement' : 'deduction' },
              }));
            }
            continue;
          }
          const exported = parseCsv(result.repairedCsv);
          expect(exported.records[1].cells).toEqual(stripePayPalOutput === 'accounting'
            ? ['2026-11-24', 'Splits,\nunchanged', ...rawAmounts, 'USD', 'D1'] : ['11/24/2026', 'Splits, unchanged', rawAmounts[2]]);
          expect(result.roundtripCheck).toEqual({ checked: true, autoFixableRemaining: 0, needsManualReviewCount: 0 });
        }
      },
    ), { seed: seed + 17, numRuns: 1200 });
  });

  it('replays 1,200 bank currency groupings through the exact physical lines of both QuickBooks layouts', () => {
    const currency = fc.constantFrom('USD', 'EUR', 'SAR', 'AED', 'GBP');
    checkFuzz(fc.property(
      fc.array(fc.tuple(currency, fc.boolean(), fc.integer({ min: 1, max: 100000 })), { minLength: 1, maxLength: 10 }),
      (transactions) => {
        let line = 2;
        const groups = new Map<string, number[]>();
        const rows = transactions.map(([code, multiline, value], index) => {
          const entry = [index % 2 ? cents(-BigInt(value)) : cents(BigInt(value)), code];
          groups.set(code, [...(groups.get(code) ?? []), line]);
          line += multiline ? 2 : 1;
          return ['2026-11-24', multiline ? 'First\nSecond' : 'One line', ...entry];
        });
        const input = csvBytes(['Date', 'Description', 'Amount', 'Currency'], rows);
        for (const qboLayout of ['3col', '4col'] as const) {
          const result = repairCsv(input, 'bank.csv', 'quickbooks-bank', { qboLayout });
          expect(result.rows.map(({ before }) => before)).toEqual(rows);
          if (groups.size > 1) {
            expect(result.canDownload).toBe(false);
            expect(result.repairedCsv).toBe('');
            expect(result.currencySplit).toEqual([...groups].map(([currency, lines]) => ({ currency, lines })));
            const expectedLines = [...groups.values()].slice(1).flat().sort((a, b) => a - b);
            expect(result.issues.filter(({ code }) => code === 'multi-currency').map(({ row }) => row)).toEqual(expectedLines);
            continue;
          }
          expect(result.canDownload).toBe(true);
          expect(result.currencySplit).toBeUndefined();
          const projected = parseCsv(result.repairedCsv).records.slice(1).map(({ cells }) => cells);
          expect(projected.map((cells) => cells[1])).toEqual(rows.map((row) => row[1].replace('\n', ' ')));
          expect(projected.map((cells) => qboLayout === '3col' ? cells[2] : cells[2] ? '-' + cells[2] : cells[3])).toEqual(rows.map((row) => row[2]));
        }
      },
    ), { seed: seed + 18, numRuns: 1200 });
  });

  it('matches 1,200 independent Node hashes over exact byte views and deterministic verified update and rollback pairs', async () => {
    const sha = (input: Uint8Array) => createHash('sha256').update(input).digest('hex');
    const details = await fc.check(fc.asyncProperty(
      fc.uint8Array({ maxLength: 128 }), fc.integer({ min: 1001, max: 2500 }), fc.boolean(),
      async (raw, supplierPrice, woo) => {
        const backed = Uint8Array.from([0xef, 0xbb, 0xbf, ...raw, 0, 0xff]);
        const view = backed.subarray(3, 3 + raw.byteLength);
        expect(await sha256(view)).toBe(sha(raw));
        expect(await sha256(backed)).toBe(sha(backed));
        const baselineBytes = woo ? csvBytes(['ID', 'Type', 'SKU', 'Parent', 'Regular price', 'Name'], [['1', 'simple', '001', '', '10.000', 'Original name']]) :
          csvBytes(['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price', 'Tags'],
            [['product', 'Original name', 'Title', 'Default Title', '001', '10.000', 'metadata']]);
        const baseline = woo ? parseWooCommerceBaseline(baselineBytes) : parseBaseline(baselineBytes);
        const supplier = parseSupplier(csvBytes(['SKU', 'Price'], [['001', cents(BigInt(supplierPrice))]]), 'supplier.csv');
        const compare = () => buildPriceDiff(baseline, supplier.sheets[0], { confirmed: true });
        const result = compare();
        expect(result.canDownload, JSON.stringify(result.issues)).toBe(true);
        expect(result.verification.nonTargetFieldsChanged).toBe(0);
        const platform = woo ? 'woocommerce' : 'shopify';
        expect(await inspectImport(platform, baselineBytes, result.updateBytes!)).toMatchObject({ verdict: 'PASS', changedSkus: 1 });
        expect(await inspectImport(platform, baselineBytes, result.rollbackBytes!, result.updateBytes!))
          .toMatchObject({ verdict: 'PASS', rollback: { scope: 'paired-update', residualDiffs: 0 } });
        for (const key of ['updateBytes', 'rollbackBytes'] as const) {
          const exported = result[key]!;
          expect(await sha256(exported)).toBe(sha(exported));
          expect(await sha256(compare()[key]!)).toBe(sha(exported));
        }
        const rollback = parseCsv(decodeCsv(result.rollbackBytes!).text).records;
        expect(rollback[1].cells[rollback[0].cells.indexOf(woo ? 'Regular price' : 'Variant Price')]).toBe('10.000');
      },
    ), { seed: seed + 19, numRuns: 1200 });
    recordFuzz(details, 1200);
  }, 120_000);
});

it('verifies 420 generated native pairs and rejects independently mutated import bytes', async () => {
  await checkAsyncFuzz(fc.asyncProperty(
    fc.constantFrom('shopify', 'woocommerce'), fc.integer({ min: 1, max: 9999 }), fc.integer({ min: 3101, max: 5000 }),
    fc.integer({ min: 1, max: 1000 }), fc.boolean(),
    fc.constantFrom('forbidden', 'leading-zero', 'scientific', 'missing-sibling-or-parent', 'empty-record',
      'missing-coordinate', 'changed-lexical-value', 'missing-product', 'unsafe-paired-update'),
    async (platform, id, amount, stock, idRef, mutation) => {
      const woo = platform === 'woocommerce';
      const sku = '000' + id;
      const parentId = id * 4;
      const catalog = woo ? csvBytes(['ID', 'Type', 'SKU', 'Parent', 'Regular price', 'Sale price', 'Stock', 'Description'], [
        [String(parentId), 'variable', 'parent-' + id, '', '', '', '', 'Original parent'],
        [String(parentId + 1), 'variation', sku, idRef ? 'id:' + parentId : 'parent-' + id, '030.000', '20.000', "'-003", 'Original variation'],
        [String(parentId + 2), 'variation', 'sibling-' + id, 'parent-' + id, '35.000', '', '8', 'Unchanged sibling'],
        [String(parentId + 3), 'simple', 'other-' + id, '', '40.000', '10.000', '3', 'Original separate product'],
      ]) : csvBytes(['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price', 'Variant Compare At Price', 'Variant Inventory Qty', 'Tags'], [
        ['product-' + id, 'Exact Title, includes\nline break', 'Color', 'Red', sku, '030.000', '', '-003', 'Original product'],
        ['product-' + id, '', '', 'Blue', 'sibling-' + id, '30.000', '40.000', '', ''],
        ['separate-' + id, 'Separate product', 'Title', 'Default Title', 'other-' + id, '40.000', '60.000', '3', 'Preserved metadata'],
      ]);
      const baseline = woo ? parseWooCommerceBaseline(catalog) : parseBaseline(catalog);
      const offers = csvBytes(['SKU', 'Price', 'Sale or compare', 'Stock'], [
        [sku, (amount / 100).toFixed(2), woo ? '18.05' : '75.55', String(stock)],
        ['other-' + id, '45.00', woo ? '10.000' : '60.000', '3'],
      ]);
      const supplier = parseSupplier(offers, 'offers.csv').sheets[0];
      const { canDownload, issues, updateBytes, rollbackBytes } = buildPriceDiff(baseline, supplier,
        { confirmed: true, skuColumn: 0, priceColumn: 1, compareAtColumn: 2, inventoryColumn: 3 });
      expect(canDownload, JSON.stringify(issues)).toBe(true);
      expect(await inspectImport(platform, catalog, updateBytes!)).toMatchObject({ verdict: 'PASS', changedSkus: 2, nonTargetMutations: 0, brokenGroups: 0 });
      expect(await inspectImport(platform, catalog, rollbackBytes!, updateBytes!)).toMatchObject({
        verdict: 'PASS', rollback: { scope: 'paired-update', residualDiffs: 0, restored: true },
      });

      const pairMutation = ['missing-coordinate', 'changed-lexical-value', 'missing-product', 'unsafe-paired-update'].includes(mutation);
      const original = pairMutation && mutation !== 'unsafe-paired-update' ? rollbackBytes! : updateBytes!;
      const [header, ...body] = parseCsv(decodeCsv(original).text).records.map(({ cells }) => cells);
      const skuOffset = header.indexOf(woo ? 'SKU' : 'Variant SKU');
      if (mutation === 'forbidden' || mutation === 'unsafe-paired-update') {
        header.push(woo ? 'Meta:danger' : 'Body (HTML)');
        body.forEach((row) => row.push(''));
      } else if (mutation === 'leading-zero') {
        body[0][skuOffset] = String(id);
      } else if (mutation === 'scientific') {
        body[0][skuOffset] = '1.23E+9';
      } else if (mutation === 'missing-sibling-or-parent') {
        if (woo) body[0][header.indexOf('Parent')] = 'id:999999';
        else body.splice(1, 1);
      } else if (mutation === 'empty-record') {
        body.push(header.map(() => ''));
      } else if (mutation === 'missing-coordinate') {
        const offset = header.indexOf(woo ? 'Stock' : 'Variant Inventory Qty');
        header.splice(offset, 1);
        body.forEach((row) => row.splice(offset, 1));
      } else if (mutation === 'changed-lexical-value') {
        body[0][header.indexOf(woo ? 'Regular price' : 'Variant Price')] = '30';
      } else {
        body.pop();
      }
      const tampered = csvBytes(header, body);
      const result = mutation === 'unsafe-paired-update' ? await inspectImport(platform, catalog, rollbackBytes!, tampered) :
        await inspectImport(platform, catalog, tampered, pairMutation ? updateBytes! : undefined);
      expect(result.verdict, JSON.stringify(result.issues)).toBe('FAIL_UNSAFE');
      expect(result.rollback.restored).toBe(false);
      if (pairMutation && mutation !== 'unsafe-paired-update') expect(result.rollback.residualDiffs).toBe(1);
    },
  ), { seed: seed + 20, numRuns: 420 });
}, 45_000);

it('replays 760 Shopify Markets pairs on the selected price list and rejects cross-market and unsafe compare-at files', async () => {
  await checkAsyncFuzz(fc.asyncProperty(
    fc.integer({ min: 1, max: 100_000 }), fc.integer({ min: 30, max: 70 }), fc.integer({ min: 1, max: 20 }),
    fc.constantFrom('UAE', 'European Union', 'Émirats arabes unis', 'United Kingdom'), fc.boolean(), fc.boolean(),
    async (id, amount, increase, market, mapCompare, inheritSibling) => {
      const sku = '000' + id;
      const target = 'Price / ' + market;
      const compare = 'Compare At Price / ' + market;
      const headers = ['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price',
        target, compare, 'Price / Secondary', 'Compare At Price / Secondary', 'Included / ' + market, 'Body (HTML)', 'Tags', 'Image Src', 'Variant Inventory Qty'];
      const originals = [
        ['product-' + id, 'Exact title,\nwith newline', 'Color', 'Red', sku, '052.000', '0' + amount + '.000', String(amount + 22),
          '099.500', '115.000', 'true', '<p>Original</p>', 'Keep, exact', '', '12'],
        ['product-' + id, '', '', 'Blue', 'sibling-' + id, '053.000', inheritSibling ? '' : '034.000', inheritSibling ? '' : '45.50',
          '098.500', '115.100', 'true', '', '', '', '15'],
        ['other-' + id, 'Other', 'Title', 'Default Title', 'other-' + id, '54.000', '035.000', '45.50',
          '097.500', '115.200', 'false', '', '', 'https://example.test/photo.png', '16'],
      ];
      const originalBytes = csvBytes(headers, originals);
      const inputs = parseSupplier(csvBytes(['SKU', 'Price', 'Compare At Price'], [[sku, String(amount + increase), String(amount + 30)]]), 'offers.csv').sheets[0];
      const result = buildPriceDiff(parseBaseline(originalBytes), inputs, { confirmed: true, market, compareAtColumn: mapCompare ? 2 : null });
      expect(result.canDownload, JSON.stringify(result.issues)).toBe(true);
      expect(result.rollbackVerification).toEqual({ checked: true, restoredVariants: 2 });
      const update = result.updateBytes!;
      expect(await inspectImport('shopify', originalBytes, update)).toMatchObject({ verdict: 'PASS', changedSkus: 1, nonTargetMutations: 0, brokenGroups: 0 });
      expect(await inspectImport('shopify', originalBytes, result.rollbackBytes!, update)).toMatchObject({ verdict: 'PASS', rollback: { residualDiffs: 0 } });
      const matrix = originals.map(row => [...row]);
      for (const [restoring, payload] of [update, result.rollbackBytes!].entries()) {
        const [columns, ...rows] = parseCsv(decodeCsv(payload).text).records.map(({ cells }) => cells);
        expect(columns).toEqual([...headers.slice(0, 5), target, ...(mapCompare ? [compare] : [])]);
        expect(rows).toHaveLength(2);
        for (const [index, row] of rows.entries()) {
          expect(row.slice(0, 5)).toEqual(originals[index].slice(0, 5));
          for (const [offset, column] of columns.entries()) matrix[index][headers.indexOf(column)] = row[offset];
        }
        const expected = originals.map(row => [...row]);
        if (!restoring) {
          expected[0][6] = String(amount + increase);
          if (mapCompare) expected[0][7] = String(amount + 30);
        }
        expect(matrix).toEqual(expected);
      }
      const [columns, ...data] = parseCsv(decodeCsv(update).text).records.map(({ cells }) => cells);
      if (id % 2 === 0) {
        columns.push('Price / Secondary');
        for (const row of data) row.push('77.50');
      } else {
        data[0][columns.indexOf(target)] = mapCompare ? String(amount + 30) : String(amount + 22);
      }
      expect(await inspectImport('shopify', originalBytes, csvBytes(columns, data))).toMatchObject({ verdict: 'FAIL_UNSAFE' });
    },
  ), { seed: seed + 21, numRuns: 760 });
}, 45_000);

it('replays 760 BigCommerce pairs through Product and SKU identities, and rejects unsafe read-only prices and blank stock restoration', async () => {
  await checkAsyncFuzz(fc.asyncProperty(
    fc.integer({ min: 1, max: 100_000 }), fc.integer({ min: 30, max: 70 }), fc.integer({ min: 1, max: 59 }),
    fc.integer({ min: 0, max: 999 }), fc.boolean(), fc.boolean(),
    async (id, price, increase, stock, mapSale, useAlias) => {
      const sku = '001' + id;
      const child = '002' + id;
      const stockHeader = useAlias ? 'Current Stock Level' : 'Stock Level';
      const headers = ['Item Type', 'Product ID', 'Product Name', 'Product Code/SKU', 'Price', 'Sale Price', stockHeader,
        'Track Inventory', 'Product Description', 'Category', 'Product Image File - 1', 'Meta Keywords'];
      const originals = [
        ['Product', String(id * 5), 'Simple, "original"', sku, '0' + price + '.000', String(price - 5), '0' + stock,
          'by product', '<p>Keep</p>', 'Category', 'sample.jpg', 'Metadata'],
        ['Product', String(id * 5 + 1), 'Grouped product', 'group-' + id, '040.000', '', '', 'by option', 'Keep', 'Category', 'group.jpg', 'Keep'],
        ['SKU', '00' + (id * 5 + 2), '[RB]Color=Red,[S]Size=Small', child, '040.000', '', '0' + stock, '', '', '', '', ''],
        ['SKU', '00' + (id * 5 + 3), '[RB]Color=Blue,[S]Size=Small', 'sibling-' + id, '', '', '5', '', '', '', '', ''],
        ['Product', String(id * 5 + 4), 'Separate product', 'other-' + id, '50.000', '40', '8', 'by product', 'Keep', 'Other', 'other.jpg', 'Keep'],
      ];
      const originalBytes = csvBytes(headers, originals);
      const sheet = parseSupplier(csvBytes(['SKU', 'Price', 'Sale Price', 'Stock'], [[sku, String(price + increase), String(price - 4), String(stock + 1)],
        [child, '', '', String(stock + 2)]]), 'offers.csv').sheets[0];
      const result = buildPriceDiff(parseBigCommerceBaseline(originalBytes), sheet, { confirmed: true, compareAtColumn: mapSale ? 2 : null, inventoryColumn: 3 });
      expect(result.canDownload, JSON.stringify(result.issues)).toBe(true);
      const update = result.updateBytes!;
      const rollback = result.rollbackBytes!;
      expect(await inspectImport('bigcommerce', originalBytes, update)).toMatchObject({ verdict: 'PASS', changedSkus: 2, nonTargetMutations: 0, brokenGroups: 0 });
      expect(await inspectImport('bigcommerce', originalBytes, rollback, update)).toMatchObject({ verdict: 'PASS', rollback: { residualDiffs: 0 } });
      const matrix = originals.map(row => [...row]);
      for (const [restoring, payload] of [update, rollback].entries()) {
        const [columns, ...rows] = parseCsv(decodeCsv(payload).text).records.map(({ cells }) => cells);
        expect(columns).toEqual([...headers.slice(0, 5), ...(mapSale ? ['Sale Price'] : []), stockHeader]);
        expect(rows).toHaveLength(4);
        for (const [index, row] of rows.entries()) {
          expect(row.slice(0, 4)).toEqual(originals[index].slice(0, 4));
          for (const [offset, column] of columns.entries()) if (row[offset] !== '') matrix[index][headers.indexOf(column)] = row[offset];
        }
        const expected = originals.map(row => [...row]);
        if (!restoring) {
          expected[0][4] = String(price + increase);
          if (mapSale) expected[0][5] = String(price - 4);
          expected[0][6] = String(stock + 1);
          expected[2][6] = String(stock + 2);
        }
        expect(matrix).toEqual(expected);
      }
      if (id % 2 === 0) {
        const [columns, ...rows] = parseCsv(decodeCsv(update).text).records.map(({ cells }) => cells);
        rows[2][columns.indexOf('Price')] = '100.00';
        expect(await inspectImport('bigcommerce', originalBytes, csvBytes(columns, rows))).toMatchObject({ verdict: 'FAIL_UNSAFE', nonTargetMutations: 1 });
      } else {
        const [columns, ...rows] = parseCsv(decodeCsv(rollback).text).records.map(({ cells }) => cells);
        rows[2][columns.indexOf(stockHeader)] = '';
        expect(await inspectImport('bigcommerce', originalBytes, csvBytes(columns, rows), update))
          .toMatchObject({ verdict: 'FAIL_UNSAFE', rollback: { residualDiffs: 1 } });
      }
    },
  ), { seed: seed + 22, numRuns: 760 });
}, 45_000);

it.each(['shopify', 'woocommerce', 'bigcommerce'] as const)('replays 1,020 %s promo pairs and independently checks floor, scope and custody', async (platform) => {
  const shop = platform === 'shopify';
  const woo = platform === 'woocommerce';
  const big = platform === 'bigcommerce';
  await checkAsyncFuzz(fc.asyncProperty(
    fc.integer({ min: 1, max: 300_000 }), fc.integer({ min: 1_800, max: 450_000 }),
    fc.integer({ min: 10, max: 90 }), fc.integer({ min: 150, max: 900 }), fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(),
    fc.constantFrom<PromoCampaignOptions['rule']['rounding']>('none', 'ending-99', 'ending-95', 'nearest-whole'),
    async (id, effectivePrice, percent, fixed, byPercent, hasOriginalSale, preserveHigher, useCurrent, rounding) => {
      const sku = '00' + id;
      const parent = String(id * 3 + 1);
      const handle = 'promo-' + id;
      const saleExists = !shop && (big || hasOriginalSale);
      const money = (value: number) => cents(BigInt(value));
      const original = (value: number) => '0' + money(value) + '0';
      const regular = original(effectivePrice + (saleExists ? 437 : 0));
      const oldSale = saleExists ? original(effectivePrice) : shop && hasOriginalSale ? original(effectivePrice + 741) : '';
      const shopIdentity = ['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU'];
      const sourceIdentity = useCurrent ? ['URL handle', 'Title', 'Option1 name', 'Option1 value', 'SKU'] : shopIdentity;
      const wooIdentity = ['ID', 'Type', 'SKU', 'Parent'];
      const bigIdentity = ['Item Type', 'Product ID', 'Product Name', useCurrent ? 'Product SKU' : 'Product Code/SKU'];
      const headers = shop ? [...sourceIdentity, useCurrent ? 'Price' : 'Variant Price', useCurrent ? 'Compare-at price' : 'Variant Compare At Price',
        'Tags', 'Description', 'Image Src', 'Price / UAE'] : woo ? [...wooIdentity, 'Regular price', 'Sale price', 'Description', 'Meta:example'] :
        [...bigIdentity, 'Price', 'Sale Price', 'Option Set', 'Product Description', 'Category'];
      const originals = shop ? [
        [handle, 'Exact title, "quoted"\r\nnext line', 'Color', 'Red', sku, regular, oldSale, 'Promo, Ramadan', '<p>Keep</p>', '', '89.00'],
        [handle, '', '', 'Blue', 'sibling-' + id, '070.088', '090.000', '', '', '', '090.0'],
        [handle, '', '', '', '', '', '', '', '', 'https://example.invalid/image.png', ''],
        ['unrelated-' + id, 'Other product', 'Title', 'Default Title', 'other-' + id, '087.000', '', 'Other', 'Keep', '', '093.00'],
      ] : woo ? [
        [parent, 'variable', 'parent-' + id, '', '', '', 'Parent,\n keep', '01'],
        [String(id * 3 + 2), 'variation', sku, useCurrent ? 'id:' + parent : 'parent-' + id, regular, oldSale, '<b>Keep</b>', '00002'],
        [String(id * 3 + 3), 'variation', 'sibling-' + id, 'id:' + parent, '070.088', '', 'Unchanged', '03'],
      ] : [
        ['Product', '00' + id, 'Exact "original", product', sku, regular, oldSale, '', 'Unchanged', 'Original category'],
        ['Product', '00' + (id + 1), 'Grouped product', 'group-' + id, '073.450', '043.000', 'Colors', 'Original product', 'Original category'],
        ['SKU', '00' + (id + 2), '[RB]Color=Red', 'other-' + id, '050.000', '', '', '', ''],
      ];
      const originalBytes = csvBytes(headers, originals);
      const baseline = Uint8Array.from([0, ...originalBytes, 0xff]).subarray(1, originalBytes.length + 1);
      const settings: PromoCampaignOptions['rule'] = {
        mode: byPercent ? 'percent-off' : 'fixed-amount-off', amount: byPercent ? String(percent) : money(fixed),
        rounding, minimumRetail: '0.01', preserveHigherCompareAt: preserveHigher,
      };
      const scope: PromoCampaignOptions['scope'] = shop ? { skus: [sku], handle, tag: 'Ramadan' } : { skuPrefix: sku };
      const pack = await buildPromoCampaign(platform, baseline, { rule: settings, scope, storeLabel: 'Exact Store' });
      expect(pack.canExport, JSON.stringify(pack.issues)).toBe(true);

      // Independent cent arithmetic with an exact denominator of 100.
      const subtotal = byPercent ? effectivePrice * (100 - percent) : (effectivePrice - fixed) * 100;
      const ending = rounding === 'ending-99' ? 99 : 95;
      const expectedCents = rounding === 'none' ? Math.floor((subtotal + 50) / 100) : rounding === 'nearest-whole' ?
        100 * Math.floor((subtotal + 5000) / 10000) : 100 * Math.ceil((subtotal - 100 * ending) / 10_000) + ending;
      const launch = bytes(pack.launchCsv!);
      const revert = bytes(pack.revertCsv!);
      const targetIndex = woo ? 1 : 0;
      const firstTarget = shop ? 5 : 4;
      const originalSaleColumn = shop ? 6 : 5;
      const targetColumns = shop ? ['Variant Price', 'Variant Compare At Price'] : [woo ? 'Sale price' : 'Sale Price'];
      const identity = shop ? shopIdentity : woo ? wooIdentity : bigIdentity;
      const catalog = originals.map(row => [...row]);
      const proposed = originals.map(row => [...row]);
      proposed[targetIndex][shop ? firstTarget : originalSaleColumn] = money(expectedCents);
      if (shop) proposed[targetIndex][originalSaleColumn] = preserveHigher && oldSale ? oldSale : regular;
      for (const [restoring, payload] of [launch, revert].entries()) {
        const [columns, ...rows] = parseCsv(decodeCsv(payload).text).records.map(({ cells }) => cells);
        expect(columns).toEqual([...identity, ...targetColumns]);
        expect(rows).toHaveLength(shop ? 2 : 1);
        for (const [offset, row] of rows.entries()) {
          const catalogIndex = targetIndex + offset;
          expect(row.slice(0, identity.length)).toEqual(originals[catalogIndex].slice(0, identity.length));
          if (shop) catalog[catalogIndex][firstTarget] = row[identity.length];
          const sale = row.at(-1)!;
          if (!big || sale !== '') catalog[catalogIndex][originalSaleColumn] = sale;
        }
        expect(catalog).toEqual(restoring ? originals : proposed);
      }
      const audit = JSON.parse(pack.auditJson);
      const independentSha = (input: Uint8Array) => createHash('sha256').update(input).digest('hex');
      expect(pack.custody).toEqual({ baselineSha256: independentSha(baseline), launchSha256: independentSha(launch), revertSha256: independentSha(revert) });
      expect(audit.custody).toEqual(pack.custody);
      expect(audit.verification).toMatchObject({ restored: true, residualDiffs: 0, nonTargetMutations: 0 });
      expect(pack.signoffHtml).toContain(pack.custody.launchSha256!);
      expect(pack.signoffHtml).toContain(pack.custody.revertSha256!);

      const minimumRetail = money(expectedCents) + '1';
      const blocked = await buildPromoCampaign(platform, baseline, { rule: { ...settings, minimumRetail }, scope });
      expect(blocked).toMatchObject({ canExport: false, launchCsv: null, revertCsv: null, signoffHtml: null,
        custody: { baselineSha256: independentSha(baseline), launchSha256: null, revertSha256: null } });
      expect(blocked.rows[targetIndex]).toMatchObject({ status: 'held', promoPrice: money(expectedCents), minimumRetail,
        issues: [{ code: 'minimum-retail-breach', severity: 'hold' }] });
    },
  ), { seed: seed + (shop ? 23 : woo ? 24 : 25), numRuns: 1020 });
}, 120_000);

it('replays 2,000 workbook selections with exact worksheet names, leading zeros and sparse lines', () => {
  const book = readFileSync(new URL('../../../fixtures/supplier-delta/synthetic-pricebook.xlsx', import.meta.url));
  const entries = unzipSync(book);
  const metaPath = 'xl/workbook.xml';
  const previousPath = 'xl/worksheets/sheet3.xml';
  const currentPath = 'xl/worksheets/sheet2.xml';
  const metadata = strFromU8(entries[metaPath]);
  const previous = strFromU8(entries[previousPath]);
  const current = strFromU8(entries[currentPath]);
  checkFuzz(fc.property(
    fc.integer({ min: 0, max: 999_999 }),
    fc.integer({ min: 11, max: 1_048_576 }),
    fc.record({ swapped: fc.boolean(), malformedOther: fc.boolean(), hideFirst: fc.boolean(), paddedName: fc.boolean() }),
    (suffix, line, variation) => {
      const exactName = variation.paddedName ? ' Q4 Prices ' : 'Q4 Prices';
      const exactSku = '00' + suffix + '-BLK';
      let sheetList = metadata.replace('Q4_Prices', exactName);
      if (variation.swapped) sheetList = sheetList.replace(/(<sheet name=" Q4 Prices "|<sheet name="Q4 Prices")([^>]+>)(<sheet name="Q3_Prices"[^>]+>)/,
        (_, start: string, end: string, earlier: string) => earlier + start + end);
      if (variation.hideFirst) sheetList = sheetList.replace('name="Instructions"', 'name="Instructions" state="hidden"');
      const bytes = zipSync({ ...entries, [metaPath]: strToU8(sheetList),
        [currentPath]: strToU8(current.replace('00123', exactSku).replace(/(r="[A-C]?)10"/g, (_, start: string) => start + line + '"')),
        [previousPath]: strToU8(variation.malformedOther ? '<worksheet>' : previous),
      }, { mtime: new Date(2026, 0, 1) });
      expect(listWorkbookSheets(bytes)).toEqual([...(variation.hideFirst ? [] : ['Instructions']),
        ...(variation.swapped ? ['Q3_Prices', exactName] : [exactName, 'Q3_Prices'])]);
      const selected = parseSupplier(bytes, 'book.xlsx', { sheetName: exactName });
      expect(selected.issues).toEqual([]);
      expect(selected.sheets[0].rows[0].cells[0]).toMatchObject({ value: exactSku, kind: 'text' });
      expect(selected.sheets[0].rows[3].line).toBe(line);
      expect(parseSupplier(bytes, 'book.xlsx', { sheetName: exactName.toLowerCase() }).issues[0].code).toBe('missing-worksheet');
    },
  ), { seed: seed + 26, numRuns: 2_000 });
}, 120_000);

it('replays 1,800 exact Supplier Delta cases with added, removed and blocked physical lines', async () => {
  const fromMills = (units: bigint): string => (units / 1000n).toString() + '.' + (units % 1000n).toString().padStart(3, '0');
  const source = (rows: string[][], filename: string) => ({ bytes: csvBytes(['SKU', 'Cost', 'Inventory', 'Description'], rows), filename });
  await checkAsyncFuzz(fc.asyncProperty(
    fc.bigInt({ min: 0n, max: 999_999_999_999_999_999n }),
    fc.bigInt({ min: 0n, max: 999_999_999_999_999_999n }),
    fc.integer({ min: 0, max: 999_999 }),
    fc.constantFrom('ready', 'duplicate-previous', 'duplicate-next', 'invalid-cost', 'same', 'zero'),
    async (first, second, suffix, mode) => {
      const sku = '00' + suffix;
      const oldMills = mode === 'zero' ? 0n : first;
      const newMills = mode === 'same' ? oldMills : second;
      const before = [sku, fromMills(oldMills), '50', 'quoted,\r\nphysical'];
      const after = [sku, mode === 'invalid-cost' ? '1e4' : fromMills(newMills), '51', 'quoted,\r\nphysical'];
      const previous = source([before, ['REMOVED-' + suffix, '1.000', '10', ''], ...(mode === 'duplicate-previous' ? [before] : [])], 'previous.csv');
      const next = source([after, ['ADDED-' + suffix, '0.000', '0', ''], ...(mode === 'duplicate-next' ? [after] : [])], 'next.csv');
      const report = await buildSupplierDelta(previous, next);
      expect(report.counts['added-sku']).toBe(1);
      expect(report.counts['removed-sku']).toBe(1);
      expect(report.rows[0].sku).toBe(sku);
      if (mode === 'duplicate-previous' || mode === 'duplicate-next' || mode === 'invalid-cost') {
        expect(report).toMatchObject({ status: 'blocked', deltaCsv: null, signOffHtml: null });
        expect(report.issues).toContainEqual(expect.objectContaining(mode === 'invalid-cost'
          ? { code: 'blocked-invalid-cost', side: 'next', rows: [2] }
          : { code: 'blocked-duplicate-sku', side: mode === 'duplicate-previous' ? 'previous' : 'next', rows: [2, 5] }));
        expect(Object.keys(report.custody)).toEqual(['previousSha256', 'newSha256']);
        return;
      }
      expect(report.status).toBe('ready');
      const difference = newMills - oldMills;
      const row = report.rows[0];
      expect(row.inventoryDelta).toBe('1');
      expect(row.status).toBe(difference === 0n ? 'unchanged' : difference > 0n ? 'cost-increased' : 'cost-decreased');
      const magnitude = difference < 0n ? -difference : difference;
      const fraction = (magnitude % 1000n).toString().padStart(3, '0').replace(/0$/, '');
      const sign = difference < 0n ? '-' : difference > 0n ? '+' : '';
      expect(row.delta).toBe(sign + (magnitude / 1000n).toString() + '.' + fraction);
      const rounded = oldMills === 0n ? null : (magnitude * 10_000n + oldMills / 2n) / oldMills;
      expect(row.deltaPercent).toBe(rounded === null ? newMills === 0n ? '0.00' : null :
        sign + (rounded / 100n).toString() + '.' + (rounded % 100n).toString().padStart(2, '0'));
      const csv = parseCsv(report.deltaCsv!);
      expect(csv.records.map((record) => record.cells[0])).toEqual(['SKU', sku, 'REMOVED-' + suffix, 'ADDED-' + suffix]);
      expect(report.custody.deltaCsvSha256).toBe(createHash('sha256').update(report.deltaCsv!).digest('hex'));
      expect(report.custody.signOffHtmlSha256).toBe(createHash('sha256').update(report.signOffHtml!).digest('hex'));
    },
  ), { seed: seed + 27, numRuns: 1_800 });
}, 60_000);

it('replays 1,200 version 1–6 recipe cases across exact worksheet mappings', () => {
  const workbook = readFileSync(new URL('../../../fixtures/supplier-delta/synthetic-pricebook.xlsx', import.meta.url));
  const selected = parseSupplier(workbook, 'book.xlsx', { sheetName: 'Q4_Prices' });
  const headers = selected.sheets[0].headers;
  checkFuzz(fc.property(
    fc.integer({ min: 1, max: 6 }),
    fc.integer({ min: 1, max: 999_999 }),
    fc.integer({ min: 0, max: 100 }),
    (version, label, threshold) => {
      const fx = { sourceCurrency: 'USD', storeCurrency: 'CAD', fxRate: '1.25' };
      let pricingRule: PricingRule | undefined;
      if (version === 2) pricingRule = { mode: 'multiplier', multiplier: '2' };
      if (version === 3 || version === 4) pricingRule = { mode: 'direct', fx };
      if (version === 5 || version === 6) pricingRule = {
        mode: 'tiered-brackets', fx, brackets: [{ mode: 'multiplier', multiplier: '3', upTo: '33.5' },
          { mode: 'multiplier', multiplier: '2', upTo: null }],
      };
      const created = createSupplierRecipe('Synthetic ' + label, headers, {
        confirmed: true, joinKey: 'sku', skuColumn: 0, priceColumn: 1, pricingRule, dropThresholdPercent: threshold,
        ...(version >= 4 ? { inventoryColumn: 2, inventoryDropThresholdPercent: threshold } : {}),
      }, 'Q4_Prices', undefined, version === 6 ? { selectedSheet: 'Q4_Prices' } : undefined);
      if (!created.ok) throw new Error(JSON.stringify(created));
      expect(created.value.version).toBe(version);
      const read = parseSupplierRecipe(bytes(serializeSupplierRecipe(created.value)));
      expect(read).toEqual(created);
      expect(applySupplierRecipe(created.value, selected, 0)).toMatchObject({ ok: true, value: { sheetIndex: 0, selection: {
        confirmed: false, skuColumn: 0, priceColumn: 1, dropThresholdPercent: threshold,
        ...(version >= 4 ? { inventoryColumn: 2 } : {}),
      } } });
    },
  ), { seed: seed + 28, numRuns: 1_200 });
}, 60_000);

const catalogPlatforms: CatalogPlatform[] = ['shopify', 'woocommerce', 'bigcommerce'];
const catalogDirections = catalogPlatforms.flatMap(source => catalogPlatforms.filter(target => source !== target).map(target => [source, target] as const));
const catalogParsers = { shopify: readShopify, woocommerce: readWooCommerceCatalog, bigcommerce: readBigCommerce };
const catalogDamage = ['corrupt-price', 'inverted-price', 'duplicate-sku', 'formula-sku', 'orphan'] as const;
type CatalogDamage = typeof catalogDamage[number];

function generatedCatalog(platform: CatalogPlatform, suffix: number, regular: string, sale: string, secondPrice: string, quantity: string,
  color: string, damage?: CatalogDamage): Uint8Array {
  const slug = 'canvas-' + suffix;
  const title = 'Canvas, limited "' + suffix + '"';
  const sku = '00' + suffix + '-A';
  const alternate = damage === 'duplicate-sku' ? sku.toLowerCase() : damage === 'formula-sku' ? ' =2+2' : '00' + suffix + '-B';
  const first = damage === 'corrupt-price' ? '1e2' : regular;
  const discount = damage === 'inverted-price' ? regular : sale;
  if (platform === 'shopify') {
    return csvBytes(['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Option2 Name', 'Option2 Value', 'Variant SKU', 'Variant Price',
      'Variant Compare At Price', 'Variant Inventory Tracker', 'Variant Inventory Qty', 'Variant Requires Shipping', 'Published', 'Status', 'Memo'], [
      [slug, title, 'Color', color, 'Size', 'Small', sku, discount || first, first, 'shopify', quantity, 'FALSE', 'TRUE', 'active', 'Line one\nline two'],
      [damage === 'orphan' ? 'unknown' : slug, '', '', 'Natural', '', 'Small', alternate, secondPrice, '', 'shopify', '0', 'FALSE', '', '', ''],
    ]);
  }
  if (platform === 'woocommerce') {
    return csvBytes(['ID', 'SKU', 'Name', 'Type', 'Parent', 'Regular price', 'Sale price', 'Stock', 'Attribute 1 name', 'Attribute 1 value(s)',
      'Attribute 2 name', 'Attribute 2 value(s)', 'Published', 'Visibility in catalog', 'Memo'], [
      ['51', slug, title, 'variable', '', '', '', '', 'Color', color.replace(/,/g, '\\,') + ', Natural', 'Size', 'Small', '1', 'visible', 'Line one\nline two'],
      ['52', sku, title, 'variation, virtual', 'id:51', first, discount, quantity, 'Color', color.replace(/,/g, '\\,'), 'Size', 'Small', '1', '', ''],
      ['53', alternate, title, 'variation, virtual', damage === 'orphan' ? 'id:99' : slug, secondPrice, '', '0', 'Color', 'Natural', 'Size', 'Small', '1', '', ''],
    ]);
  }
  const base = ['Product', '100', 'digital', title, slug, '', regular, '', '', 'variant', 'true', '/' + slug + '/', 'Line one\nline two'];
  const variants = [
    ['Variant', '101', '', '', sku, 'Type=Dropdown|Name=Color|Value=' + color + '\nType=Dropdown|Name=Size|Value=Small', first, discount, quantity, '', '', '', ''],
    ['Variant', '102', '', '', alternate, 'Type=Dropdown|Name=Color|Value=Natural\nType=Dropdown|Name=Size|Value=Small', secondPrice, '', '0', '', '', '', ''],
  ];
  return csvBytes(['Item', 'ID', 'Type', 'Name', 'SKU', 'Options', 'Price', 'Sale Price', 'Current Stock', 'Inventory Tracking', 'Is Visible',
    'Product URL', 'Memo'], damage === 'orphan' ? [variants[0], base, variants[1]] : [base, ...variants]);
}

const catalogIdentity = (platform: CatalogPlatform, input: Uint8Array) =>
  catalogParsers[platform](input, 'fuzz.csv').products.map(product => ({
    title: product.title, grouped: product.grouped, variants: product.variants.map(variant => ({
      sku: variant.sku, price: variant.prices, stock: variant.stock, shipping: variant.shipping,
      options: variant.options.map(({ name, value }) => [name, value]),
    })),
  }));

describe('M14 catalog migration', () => {
  const baseCents = fc.bigInt({ min: 200n, max: 99_999_999n });
  const discountedCents = fc.bigInt({ min: 0n, max: 199n });
  const labels = fc.constantFrom('Indigo', 'Ink, storm', '青色', 'أزرق', 'Gris "Pierre"');
  const suffixes = fc.nat({ max: 1_000_000_000 });
  for (const [index, [source, target]] of catalogDirections.entries()) {
    it('replays 350 exact ' + source + ' → ' + target + ' → ' + source + ' catalogs', async () => {
      await checkAsyncFuzz(fc.asyncProperty(suffixes, baseCents, discountedCents, baseCents, fc.nat({ max: 9_999 }), labels,
        async (suffix, base, discounted, second, qty, color) => {
          const original = generatedCatalog(source, suffix, cents(base), cents(discounted), cents(second), String(qty).padStart(5, '0'), color);
          const first = await buildCatalogMigration(source, target, original);
          const output = first.artifacts.targetCsv?.bytes;
          expect(first.issues.filter(issue => issue.level === 'blocked')).toEqual([]);
          expect(first.unmappedColumns).toContain('Memo');
          expect(first.summary).toEqual({ sourceProducts: 1, sourceVariants: 2, targetProducts: 1, targetVariants: 2, variantParity: true });
          const expected = catalogIdentity(source, original);
          expect(catalogIdentity(target, output!)).toEqual(expected);
          const returned = await buildCatalogMigration(target, source, output!);
          expect(returned.issues.filter(issue => issue.level === 'blocked')).toEqual([]);
          expect(catalogIdentity(source, returned.artifacts.targetCsv!.bytes)).toEqual(expected);
        }), { seed: seed + 29 + index, numRuns: 350 });
    }, 60_000);

    it('holds 70 adversarial ' + source + ' → ' + target + ' catalogs without issuing a target hash', async () => {
      await checkAsyncFuzz(fc.asyncProperty(suffixes, baseCents, discountedCents, labels, fc.constantFrom(...catalogDamage),
        async (suffix, base, discounted, color, damage) => {
          const original = generatedCatalog(source, suffix, cents(base), cents(discounted), '23.47', '7', color, damage);
          const result = await buildCatalogMigration(source, target, original);
          expect(result.preview).toBeNull();
          expect(result.artifacts.targetCsv).toBeNull();
          expect(result.custody.targetSha256).toBeUndefined();
          expect(result.custody.sourceSha256).toBe(createHash('sha256').update(original).digest('hex'));
          const priceLine = source === 'shopify' ? 2 : 4;
          const secondLine = source === 'shopify' ? 4 : source === 'woocommerce' ? 5 : 6;
          const expectedIssue = damage === 'corrupt-price' ? { code: 'invalid-price', line: priceLine } :
            damage === 'inverted-price' ? { code: 'inverted-price', line: priceLine } :
              damage === 'duplicate-sku' ? { code: 'duplicate-sku', line: secondLine } :
                damage === 'formula-sku' ? { code: 'unsafe-sku', line: secondLine } :
                  source === 'shopify' ? { code: 'unsafe-title', line: secondLine } :
                    source === 'woocommerce' ? { code: 'orphan-variation', line: secondLine } : { code: 'orphan-catalog-row', line: 2 };
          expect(result.issues).toContainEqual(expect.objectContaining({ ...expectedIssue, level: 'blocked' }));
        }), { seed: seed + 35 + index, numRuns: 70 });
    }, 60_000);
  }
});

describe('M15 exact bank and expense repair', () => {
  const movement = fc.bigInt({ min: -999_999n, max: 999_999n }).map((value) => value === 0n ? 1n : value);
  const openingValue = fc.bigInt({ min: -(10n ** 26n), max: 10n ** 26n });

  it('replays 900 Xero sign, chronology, missing movement and cent-tamper cases', () => {
    checkFuzz(fc.property(
      openingValue, fc.array(movement, { minLength: 3, maxLength: 7 }), fc.boolean(),
      fc.constantFrom('valid', 'penny', 'missing', 'date', 'symbols', 'precision'),
      (opening, amounts, descending, mode) => {
        let balance = opening;
        const chronological = amounts.map((amount, index) => {
          balance += amount;
          const sourceAmount = amount < 0n ? index % 2 === 0 ? `(${cents(-amount)})` : `${cents(-amount)}-` : cents(amount);
          return [`2026-05-0${index + 1}`, sourceAmount, index === 0 ? '=display\ncontinued' : 'Record ' + index, cents(balance), `0000${index}`];
        });
        const last = chronological.at(-1)!;
        let affected: string[] | undefined;
        let delta = 0n;
        if (mode === 'penny') {
          last[3] = cents(balance - 1n);
          affected = last;
          delta = -1n;
        } else if (mode === 'missing') {
          chronological.splice(1, 1);
          affected = chronological[1];
          delta = amounts[1];
        } else if (mode === 'date') last[0] = '04/05/2026';
        else if (mode === 'symbols') {
          last[1] = amounts.at(-1)! < 0n ? `(£${cents(-amounts.at(-1)!)})` : '£' + cents(amounts.at(-1)!);
          last[3] = balance < 0n ? '-$' + cents(-balance) : '$' + cents(balance);
        } else if (mode === 'precision') last[3] += '1';

        const ordered = descending ? chronological.slice().reverse() : chronological;
        const source = serializeCsv(['Date', 'Amount', 'Payee', 'Running Balance', 'Reference'], ordered, 'xero-bank');
        const result = repairCsv(bytes(source), 'xero.csv', 'xero-bank', { formulaGuard: false });
        expect(result.balanceChain?.totalLinks).toBe(ordered.length - 1);
        expect(result.balanceChain?.currency).toBeNull();
        if (mode === 'valid') {
          expect(result.canDownload).toBe(true);
          expect(result.balanceChain).toMatchObject({
            status: 'VERIFIED', direction: descending ? 'descending' : 'ascending', openingBalance: cents(opening),
            netMovement: cents(balance - opening), closingBalance: cents(balance), verifiedLinks: ordered.length - 1, breaks: [],
          });
          const output = parseCsv(result.repairedCsv).records;
          expect(output[0].cells).toEqual(['*Date', '*Amount', 'Payee', 'Reference']);
          expect(output.slice(1).map(({ cells }) => cells[1])).toEqual((descending ? amounts.slice().reverse() : amounts).map(cents));
          expect(output.slice(1).map(({ cells }) => cells[3])).toEqual(ordered.map((row) => row[4]));
          expect(output.some(({ cells }) => cells[2] === "'=display\ncontinued")).toBe(true);
        } else {
          expect(result.canDownload).toBe(false);
          expect(result.repairedCsv).toBe('');
          if (affected) {
            const affectedLine = parseCsv(source).records[ordered.indexOf(affected) + 1].line;
            expect(result.balanceChain).toMatchObject({
              status: 'FAIL_BALANCE_BREAK', verifiedLinks: ordered.length - 2,
              breaks: [{ row: affectedLine, delta: cents(delta) }],
            });
          } else {
            expect(result.balanceChain?.status).toBe('UNVERIFIABLE');
            if (mode === 'date') expect(result.issues.some(({ code }) => code === 'date-order-ambiguous')).toBe(true);
            if (mode === 'symbols') expect(result.issues.some(({ code }) => code === 'multi-currency')).toBe(true);
          }
        }
      },
    ), { seed: seed + 41, numRuns: 900 });
  }, 60_000);

  it('replays 850 QuickBooks signed and split cases in both chronological directions', () => {
    checkFuzz(fc.property(
      openingValue, movement, movement, movement, fc.boolean(), fc.boolean(),
      fc.constantFrom('signed', 'bank', 'intuit'), fc.constantFrom('valid', 'flipped', 'duplicate', 'invalid-date', 'invalid-balance', 'mixed'),
      (opening, first, second, third, descending, targetFour, layout, mode) => {
        let balance = opening;
        const canonical = [first, second, third].map((amount, index) => {
          balance += amount;
          return [`2026-05-0${index + 1}`, index === 0 ? 'first\nrecord' : 'line ' + index, cents(amount), cents(balance), 'USD'];
        });
        const affected = canonical[1];
        if (mode === 'flipped') affected[2] = cents(-second);
        if (mode === 'duplicate') canonical.splice(1, 0, affected.slice());
        if (mode === 'invalid-date') affected[0] = '2026-02-30';
        if (mode === 'invalid-balance') affected[3] = '1e30';
        if (mode === 'mixed') affected[4] = 'EUR';
        if (descending) canonical.reverse();
        const isSplit = layout !== 'signed';
        const rows = isSplit ? canonical.map(([date, description, amount, after, currency]) => {
          const negative = amount.startsWith('-');
          const spent = negative ? amount.slice(1) : '';
          const received = negative ? '' : amount;
          return [date, description, ...(layout === 'bank' ? [received, spent] : [spent, received]), after, currency];
        }) : canonical;
        const source = serializeCsv(['Date', 'Description', ...(isSplit ? ['Credit', 'Debit'] : ['Amount']), 'Balance', 'Currency'], rows, 'quickbooks-bank');
        const result = repairCsv(bytes(source), 'bank.csv', 'quickbooks-bank', {
          qboLayout: targetFour ? '4col' : '3col', qboCreditDebit: isSplit ? layout : 'auto',
        });
        expect(result.balanceChain?.totalLinks).toBe(rows.length - 1);
        if (mode === 'valid') {
          expect(result.canDownload).toBe(true);
          expect(result.balanceChain).toMatchObject({
            status: 'VERIFIED', direction: descending ? 'descending' : 'ascending', currency: 'USD',
            openingBalance: cents(opening), netMovement: cents(first + second + third), closingBalance: cents(balance), verifiedLinks: 2,
          });
          const [header, ...output] = parseCsv(result.repairedCsv).records;
          expect(header.cells).toEqual(targetFour ? ['Date', 'Description', 'Credit', 'Debit'] : ['Date', 'Description', 'Amount']);
          expect(output.map(({ cells }) => targetFour ? cells[2] ? '-' + cells[2] : cells[3] : cells[2])).toEqual(canonical.map((row) => row[2]));
        } else {
          expect(result.canDownload).toBe(false);
          expect(result.repairedCsv).toBe('');
          if (mode === 'flipped') {
            const expectedLine = parseCsv(source).records[canonical.indexOf(affected) + 1].line;
            expect(result.balanceChain).toMatchObject({ status: 'FAIL_BALANCE_BREAK', breaks: [{ row: expectedLine, delta: cents(2n * second) }] });
          } else if (mode === 'duplicate') {
            expect(result.balanceChain).toMatchObject({ status: 'FAIL_BALANCE_BREAK', breaks: [{ delta: cents(-second) }] });
            expect(result.balanceChain?.reasons.some(({ message }) => message.includes('duplicates source line'))).toBe(true);
          } else {
            expect(result.balanceChain?.status).toBe('UNVERIFIABLE');
            if (mode === 'mixed') expect(result.balanceChain?.currency).toBeNull();
          }
        }
      },
    ), { seed: seed + 42, numRuns: 850 });
  }, 60_000);

  it('replays 850 FreshBooks exact signed, explicit currency and date-order cases', () => {
    checkFuzz(fc.property(
      movement, movement, fc.boolean(), fc.boolean(), fc.constantFrom('USD', 'GBP', 'AED', 'CAD', 'EUR'),
      fc.constantFrom('valid', 'mixed-sign', 'mixed-currency', 'unknown-currency', 'missing-currency', 'date', 'subcent'),
      (first, second, negative, guard, currency, mode) => {
        const absolute = (amount: bigint) => amount < 0n ? -amount : amount;
        const sign = negative ? -1n : 1n;
        const firstAmount = absolute(first) * sign;
        const secondAmount = absolute(second) * (mode === 'mixed-sign' ? -sign : sign);
        const secondValue = cents(secondAmount) + (mode === 'subcent' ? '1' : '');
        const secondCurrency = mode === 'mixed-currency' ? currency === 'EUR' ? 'USD' : 'EUR' :
          mode === 'unknown-currency' ? 'ZZZ' : mode === 'missing-currency' ? '' : currency;
        const source = csvBytes(['Date', 'Merchant', 'Category', 'Description', 'Amount', 'Tax Name', 'Tax Amount', 'Currency'], [
          ['2026-05-01', '=vendor', 'Supplies', 'with\nnewline', cents(firstAmount), 'Tax', '2.50', currency.toLowerCase()],
          [mode === 'date' ? '04/05/2026' : '2026-05-03', 'Other', 'Supplies', 'Second', secondValue, 'Tax', '3.50', secondCurrency],
        ]);
        const result = repairCsv(source, 'expenses.csv', 'freshbooks-expenses', { formulaGuard: guard });
        expect(result.balanceChain).toBeUndefined();
        expect(result.freshBooksTaxes).toEqual([{ row: 2, name: 'Tax', amount: '2.50' }, { row: 4, name: 'Tax', amount: '3.50' }]);
        if (mode === 'valid') {
          expect(result.canDownload).toBe(true);
          const cells = parseCsv(result.repairedCsv).records.map(({ cells: row }) => row);
          expect(cells[1]).toEqual(['2026-05-01', guard ? "'=vendor" : '=vendor', 'Supplies', 'with\nnewline', cents(firstAmount), 'Tax', '2.50', currency]);
          expect(cells[2][4]).toBe(cents(secondAmount));
          expect(cells[2][7]).toBe(currency);
        } else {
          const issue = {
            'mixed-sign': 'freshbooks-mixed-sign', 'mixed-currency': 'multi-currency', 'unknown-currency': 'invalid-currency',
            'missing-currency': 'invalid-currency', date: 'date-order-ambiguous', subcent: 'freshbooks-amount-scale',
          }[mode];
          expect(result.canDownload).toBe(false);
          expect(result.repairedCsv).toBe('');
          expect(result.issues).toContainEqual(expect.objectContaining({ code: issue, row: 4 }));
        }
      },
    ), { seed: seed + 43, numRuns: 850 });
  }, 60_000);
});

describe('M16 agency branding and native price replay', () => {
  const attacks = fc.tuple(fc.string({ maxLength: 8 }), fc.array(fc.constantFrom(
    '<script>alert(1)</script>', '</aside><img src="https://evil.invalid/a" onerror="run()">',
    '" onfocus=\'evil\' autofocus="', '&lt;svg/onload=run()&gt;', '"><style>@import "https://evil.invalid"</style>',
    '<meta http-equiv="refresh" content="0;url=//evil.invalid">', 'url(data:text/html,<svg/onload=foo>)',
    'أهلاً & "Client\'" 🎁', 'a$b$&c$$d', 'mailto:agency@example.invalid',
  ), { minLength: 1, maxLength: 1 }), fc.string({ maxLength: 8 })).map(([prefix, [value], suffix]) => prefix + ' ' + value + ' ' + suffix);
  const accents = Object.keys(SIGNOFF_ACCENTS) as SignoffBrand['accentKey'][];
  const brand = fc.record({ agencyName: attacks, preparedFor: attacks, contactNote: attacks, accentKey: fc.constantFrom(...accents) });
  const decoder = new TextDecoder();
  const baseColumns = ['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price', 'Variant Compare At Price'];
  const baseRows = [['bag', 'Bag', 'Color', 'Red', '0088', '50.00', '60.00']];

  it('escapes 850 sets of hostile branding text in all five offline report paths', async () => {
    const baselineBytes = csvBytes(baseColumns, baseRows);
    const baseline = parseBaseline(baselineBytes, 'agency-shop.csv');
    const sheet = parseSupplier(bytes('SKU,Cost\n0088,60.00'), 'offers.csv').sheets[0];
    const diff = buildPriceDiff(baseline, sheet, { confirmed: true });
    const repair = repairCsv(bytes('Date,Description,Amount\n2026-09-15,Client,10.25'), 'agency-bank.csv', 'quickbooks-bank');
    const generatedAt = new Date('2026-11-27T00:00:00.000Z');
    const campaign = await buildPromoCampaign('shopify', baselineBytes, { rule: {
      mode: 'percent-off', amount: '20', rounding: 'none', minimumRetail: '1',
    } });
    const delta = await buildSupplierDelta({ bytes: bytes('SKU,Cost\n0088,10'), filename: 'catalog-a.csv' },
      { bytes: bytes('SKU,Cost\n0088,15'), filename: 'catalog-b.csv' });
    const migration = await buildCatalogMigration('shopify', 'woocommerce',
      new Uint8Array(readFileSync(new URL('../../../fixtures/catalog-migrator/shopify-canvas.csv', import.meta.url))));
    expect(campaign.canExport).toBe(true);
    expect(delta.status).toBe('ready');
    expect(migration.artifacts.targetCsv).not.toBeNull();
    const originals = [createSignoffHtml(baseline, diff), createBookkeeperSignoffHtml(repair, { generatedAt }), campaign.signoffHtml!,
      delta.signOffHtml!, decoder.decode(migration.artifacts.signOffHtml.bytes)];
    await checkAsyncFuzz(fc.asyncProperty(brand, async (branding) => {
      const [deltaReports, migrationReports] = await Promise.all([
        brandSupplierDeltaReports(delta, branding), brandCatalogMigrationReports(migration, branding),
      ]);
      const reports = [createSignoffHtml(baseline, diff, undefined, undefined, undefined, branding),
        createBookkeeperSignoffHtml(repair, { generatedAt, branding }), brandSignoffHtml(campaign.signoffHtml!, branding),
        deltaReports.signOffHtml!, decoder.decode(migrationReports.signOffHtml.bytes)];
      for (const [index, report] of reports.entries()) {
        const header = /<aside class="signoff-brand"[\s\S]+?<\/aside>/.exec(report)![0];
        expect(report.replace(header, '')).toBe(originals[index]);
        expect(report).toContain(offlineReportCsp);
        for (const value of [branding.agencyName, branding.preparedFor, branding.contactNote]) expect(header).toContain(escapeReportText(value));
        expect(header).toContain('background:' + SIGNOFF_ACCENTS[branding.accentKey].background + ';color:#ffffff');
        expect(header).not.toMatch(/<(?:script|style|img|svg|iframe|meta|object|link)\b|https?:\/\/|\b(?:href|src|onerror|onfocus)=["']/i);
      }
      const deltaSha = createHash('sha256').update(deltaReports.signOffHtml!).digest('hex');
      expect(deltaReports.signOffHtmlSha256).toBe(deltaSha);
      expect(JSON.parse(deltaReports.auditJson)).toEqual({ ...JSON.parse(delta.auditJson), custody: { ...delta.custody, signOffHtmlSha256: deltaSha } });
      const migrationSha = createHash('sha256').update(migrationReports.signOffHtml.bytes).digest('hex');
      expect(migrationReports.signOffSha256).toBe(migrationSha);
      expect(JSON.parse(decoder.decode(migrationReports.auditJson.bytes))).toEqual({
        ...JSON.parse(decoder.decode(migration.artifacts.auditJson.bytes)), custody: { ...migration.custody, signOffSha256: migrationSha },
      });
    }), { seed: seed + 44, numRuns: 850 });
  }, 60_000);

  it('replays 750 old and branded profile round-trips with invalid palette and duplicate-key mutations', () => {
    checkFuzz(fc.property(brand, fc.constantFrom('shopify', 'woocommerce', 'bigcommerce'),
      fc.constantFrom('USD', 'AED', 'EUR'), (branding, platform, storeCurrency) => {
        const v1 = { version: 1, storeName: 'Agency Sandbox', platform, storeCurrency, dropThresholdPercent: 10 } as const;
        expect(parseWorkspaceProfile(bytes(serializeWorkspaceProfile(v1)))).toEqual({ ok: true, value: v1 });
        const branded = { ...v1, branding };
        const serialized = serializeWorkspaceProfile(branded);
        expect(parseWorkspaceProfile(bytes(serialized))).toEqual({ ok: true, value: branded });
        expect(parseWorkspaceProfile(bytes(serialized.replace('"accentKey":', '"accentKey": "navy", "accentKey":')))).toMatchObject({
          ok: false, diagnostics: [{ code: 'duplicate-workspace-profile-property' }],
        });
        expect(createWorkspaceProfile({ ...v1, branding: { ...branding, accentKey: 'navy; color:' + branding.contactNote } })).toMatchObject({ ok: false });
        expect(createWorkspaceProfile({ ...v1, branding: { ...branding, contactNote: branding.contactNote + '\u202e' } })).toMatchObject({ ok: false });
        expect(createWorkspaceProfile({ ...v1, branding: { ...branding, background: 'navy' } })).toMatchObject({ ok: false });
      }), { seed: seed + 45, numRuns: 750 });
  });

  it('matches applied update and rollback CSV cents across 900 combinations of pricing, market scope and review', () => {
    checkFuzz(fc.property(fc.integer({ min: 100, max: 999 }), fc.bigInt({ min: 1900n, max: 3300n }), fc.bigInt({ min: 1800n, max: 3700n }),
      fc.integer({ min: -15, max: 45 }), fc.integer({ min: -5, max: 8 }), fc.boolean(),
      fc.constantFrom('normal', 'override', 'skip', 'invalid', 'unconfirmed-fx', 'supplier-conflict'),
      fc.constantFrom('markup', 'buffer', 'ending', 'combined'), (id, costA, costB, markup, fxBuffer, market, state, mode) => {
        const sku = '00' + id;
        const sibling = String(id);
        const targetColumn = market ? 'Price / EU' : 'Variant Price';
        const original = { [sku]: '50.00', [sibling]: '48.00' };
        const source = csvBytes([...baseColumns, 'Price / EU', 'Price / UAE'], [
          ['bag', 'Bag', 'Color', 'Red', sku, market ? '333.00' : original[sku], '', original[sku], '555.00'],
          ['bag', '', 'Color', 'Blue', sibling, market ? '444.00' : original[sibling], '', original[sibling], '666.00'],
        ]);
        const baseline = parseBaseline(source);
        const sheet = parseSupplier(bytes('SKU,Cost,Currency\n' + sku + ',' + cents(costA) + ',USD\n' + sibling + ',' +
          (state === 'invalid' ? 'unparseable' : cents(costB)) + ',USD'), 'pricebook.csv').sheets[0];
        const selection = { confirmed: true, skuColumn: 0, priceColumn: 1, fxRateConfirmed: state !== 'unconfirmed-fx',
          ...(market ? { market: 'EU' } : {}), pricingRule: { mode: 'multiplier', multiplier: '2', fixedFee: '.11',
            fx: { sourceCurrency: 'USD', storeCurrency: 'EUR', fxRate: '1.25' } } } as const;
        const resolutions: Readonly<Record<number, RowResolution>> = state === 'skip' ? { 3: { skip: true } } :
          state === 'override' ? { 3: { price: '59.25' } } : {};
        const supplier = { supplierId: 'agency', filename: 'pricebook.csv', sheet, selection, resolutions };
        const other = { ...supplier, supplierId: 'alternate', sheet: parseSupplier(bytes('SKU,Cost,Currency\n' +
          sku + ',30.25,USD'), 'second.csv').sheets[0] };
        const comparison: PriceComparison = state === 'supplier-conflict'
          ? { kind: 'batch', suppliers: [supplier, other], options: { ...(market ? { market: 'EU' } : {}), conflictPolicy: 'prefer-last' } }
          : { kind: 'single', supplier };
        const scenario: WhatIfScenario = { id: mode,
          ...(mode === 'markup' || mode === 'combined' ? { markupPercent: String(markup) } : {}),
          ...(mode === 'buffer' || mode === 'combined' ? { fxBufferPercent: String(fxBuffer) } : {}),
          ...(mode === 'ending' || mode === 'combined' ? { rounding: 'ending-95' } : {}),
          ...(mode === 'combined' ? { minimumRetail: '25.125' } : {}),
        };
        const current = runPriceComparison(baseline, comparison);
        const [plan] = simulatePriceScenarios(baseline, comparison, [scenario], current);
        const apply = (entry: typeof supplier | typeof other) => ({
          ...entry, selection: { ...entry.selection, pricingRule: plan.suppliers.find(({ supplierId }) => entry.supplierId === supplierId)!.pricingRule },
        });
        const exported = runPriceComparison(baseline, comparison.kind === 'batch'
          ? { ...comparison, suppliers: [apply(supplier), apply(other)] } : { kind: 'single', supplier: apply(supplier) });
        expect(plan.status).toBe(exported.status);
        if (state === 'invalid' || state === 'unconfirmed-fx' || state === 'supplier-conflict') {
          expect(plan).toMatchObject({ canApply: false, status: 'review', averageMarginPercent: null, totalRetailDeltaCents: null });
          expect(exported.updateBytes).toBeNull();
          return;
        }
        if (!exported.updateBytes || !exported.rollbackBytes) {
          expect(plan).toMatchObject({ canApply: false });
          return;
        }
        expect(exported.canDownload).toBe(true);
        const [header, ...rows] = parseCsv(decoder.decode(exported.updateBytes)).records;
        expect(header.cells.at(-1)).toBe(targetColumn);
        const [rollbackHeader, ...restored] = parseCsv(decoder.decode(exported.rollbackBytes)).records;
        expect(rollbackHeader.cells).toEqual(header.cells);
        const key = header.cells.indexOf('Variant SKU');
        const price = header.cells.indexOf(targetColumn);
        let total = 0n;
        let changes = 0;
        for (const [index, { cells }] of rows.entries()) {
          const previous = original[cells[key]];
          expect(restored[index].cells[key]).toBe(cells[key]);
          expect(restored[index].cells[price]).toBe(previous);
          if (cells[price] !== previous) changes++;
          total += BigInt(cells[price].replace('.', '')) - BigInt(previous.replace('.', ''));
          if (cells[key] === sibling && state === 'skip') expect(cells[price]).toBe(previous);
          if (cells[key] === sibling && state === 'override') expect(cells[price]).toBe('59.25');
        }
        expect(plan.totalRetailDeltaCents).toBe(total.toString());
        expect(plan.changedSkuCount).toBe(changes);
        expect(plan.unknownRetailSkuCount).toBe(0);
      }), { seed: seed + 46, numRuns: 900 });
  }, 60_000);
});

describe('M17 bundle DAG, cycle, orphan and native byte replay', () => {
  const bomBytes = (entries: string[][]) => bytes(serializeCsv(['Bundle SKU', 'Component SKU', 'Quantity', 'Assembly Cost'], entries, 'price-audit'));
  const bomRead = (entries: string[][]) => parseBom(bomBytes(entries), 'bundles.csv');
  const priced = (value: bigint): BomCost => ({ cents: value, source: { kind: 'baseline', filename: 'store.csv', line: 2, column: 'Cost' } });
  const qty = fc.integer({ min: 1, max: 9 });

  it('conserves every nested cost across 900 independent five-level DAGs', () => {
    checkFuzz(fc.property(
      fc.array(fc.tuple(fc.bigInt({ min: 0n, max: 2n ** 60n }), fc.bigInt({ min: 0n, max: 500n }), qty, qty, fc.nat(99)), { minLength: 1, maxLength: 5 }),
      (inputs) => {
        const expected = new Map<string, bigint>();
        const depths = new Map<string, number>();
        const leaves = new Map<string, BomCost>();
        const entries: string[][] = [];
        for (const [index, [leafUnits, assembly, leafCount, bundleCount, prior]] of inputs.entries()) {
          const sku = 'B-' + index;
          const leaf = '00123' + index;
          leaves.set(leaf, priced(leafUnits));
          entries.push([sku, leaf, String(leafCount), cents(assembly)]);
          let sum = assembly + leafUnits * BigInt(leafCount);
          let depth = 1;
          if (index > 0) {
            const parent = 'B-' + prior % index;
            entries.push([sku, parent, String(bundleCount), cents(assembly)]);
            sum += BigInt(bundleCount) * expected.get(parent)!;
            depth = depths.get(parent)! + 1;
          }
          expected.set(sku, sum);
          depths.set(sku, depth);
        }
        const result = rollupBom(bomRead(entries.reverse()), (sku) => ({ current: leaves.get(sku) ?? null, previous: leaves.get(sku) ?? null }));
        expect(result.issues).toEqual([]);
        expect(result.kits).toHaveLength(inputs.length);
        for (const kit of result.kits) {
          expect(kit).toMatchObject({ newCost: cents(expected.get(kit.sku)!), oldCost: cents(expected.get(kit.sku)!),
            oldCostSource: 'recomputed', depth: depths.get(kit.sku) });
        }
      },
    ), { seed: seed + 47, numRuns: 900 });
  });

  it('reports 350 exact cycle paths and physical source lines', () => {
    checkFuzz(fc.property(
      fc.integer({ min: 1, max: 12 }), fc.integer({ min: 0, max: 8 }), qty,
      (length, blank, count) => {
        const chain = Array.from({ length }, (_, index) => 'KIT-' + index);
        const source = chain.map((sku, index) => sku + ',' + chain[(index + 1) % length] + ',' + count).join('\n');
        const parsed = parseBom(bytes('Bundle SKU,Component SKU,Quantity\n' + '\n'.repeat(blank) + source), 'cycle.csv');
        const result = rollupBom(parsed, () => ({ current: null, previous: null }));
        expect(result.issues).toMatchObject([{ code: 'bom-cycle', bomPath: [...chain, chain[0]],
          rows: chain.map((_, index) => blank + index + 2) }]);
        expect(result.kits.every(({ newCost }) => newCost === null)).toBe(true);
      },
    ), { seed: seed + 48, numRuns: 350 });
  });

  it('holds 350 orphan and unknown-price cases without replacing them with explicit zero', () => {
    checkFuzz(fc.property(
      fc.bigInt({ min: 0n, max: 50_000n }), qty, qty, fc.nat(1_000_000),
      (baselineCost, count, kitCount, suffix) => {
        const orphan = '00-' + suffix;
        const result = rollupBom(bomRead([['B-2', 'B-1', String(kitCount), '0.10'],
          ['B-1', '0000', String(count), '0.00'], ['B-1', orphan, '1', '0.000']]),
        (sku) => ({ current: sku === '0000' ? priced(baselineCost) : null, previous: null }));
        expect(result.issues).toMatchObject([{ code: 'orphan-component', row: 4, value: orphan }]);
        expect(result.kits).toMatchObject([{ newCost: null }, { newCost: null, components: [{ unitCost: cents(baselineCost) }, { unitCost: null }] }]);
      },
    ), { seed: seed + 49, numRuns: 350 });
  });

  for (const [index, platform] of (['shopify', 'woocommerce', 'bigcommerce'] as const).entries()) {
    it('replays 300 matching ' + platform + ' native update and rollback byte pairs', async () => {
      await checkAsyncFuzz(fc.asyncProperty(
        fc.bigInt({ min: 500n, max: 50000n }), fc.bigInt({ min: 1n, max: 250n }), fc.bigInt({ min: 0n, max: 10000n }),
        fc.bigInt({ min: 0n, max: 1000n }), qty, qty, qty,
        async (beforeLeaf, increase, fallback, assembly, leafCount, kitCount, fallbackCount) => {
          const first = (leaf: bigint) => BigInt(leafCount) * leaf + assembly;
          const second = (leaf: bigint) => BigInt(kitCount) * first(leaf) + BigInt(fallbackCount) * fallback + assembly;
          const baselineLeaf = cents(beforeLeaf * 2n) + '0';
          const baselineFirst = cents(first(beforeLeaf) * 2n) + '00';
          const baselineSecond = cents(second(beforeLeaf) * 2n) + '000';
          const { baseline, data } = syntheticBomBaseline(platform, [
            ['00123', baselineLeaf, cents(beforeLeaf)], ['00004', '200.000', cents(fallback)],
            ['KIT-A', baselineFirst, ''], ['KIT-B', baselineSecond, ''],
          ]);
          const after = beforeLeaf + increase;
          const [supplier] = parseSupplier(bytes('SKU,Cost\n00123,' + cents(after)), 'offer.csv').sheets;
          const sheet = bomRead([['KIT-B', 'KIT-A', String(kitCount), cents(assembly)],
            ['KIT-B', '00004', String(fallbackCount), ''], ['KIT-A', '00123', String(leafCount), cents(assembly)]]);
          const result = buildPriceDiff(baseline, supplier, { confirmed: true, pricingRule: { mode: 'multiplier', multiplier: '2' } },
            {}, undefined, undefined, undefined, { sheet });
          expect(result.issues).toEqual([]);
          expect(result.bom?.kits).toMatchObject([
            { sku: 'KIT-B', newCost: cents(second(after)), oldCost: cents(second(beforeLeaf)), grossMarginPercent: '50.00' },
            { sku: 'KIT-A', newCost: cents(first(after)), oldCost: cents(first(beforeLeaf)), grossMarginPercent: '50.00' },
          ]);
          expect(result.canDownload).toBe(true);
          const { updateBytes, rollbackBytes } = result;
          expect(parseCsv(decodeCsv(updateBytes!).text).records.slice(1).map(({ cells }) => cells.at(-1)))
            .toEqual([cents(after * 2n), cents(first(after) * 2n), cents(second(after) * 2n)]);
          expect(parseCsv(decodeCsv(rollbackBytes!).text).records.slice(1).map(({ cells }) => cells.at(-1)))
            .toEqual([baselineLeaf, baselineFirst, baselineSecond]);
          const inspected = await inspectImport(platform, data, rollbackBytes!, updateBytes!);
          expect(inspected).toMatchObject({ verdict: 'PASS', nonTargetMutations: 0, brokenGroups: 0,
            rollback: { scope: 'paired-update', residualDiffs: 0, restored: true } });
        },
      ), { seed: seed + 50 + index, numRuns: 300 });
    });
  }
});

describe('M18 CLI engine parity and custody', () => {
  const catalog = (sku: string, price: string) => csvBytes(
    ['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price', 'Variant Compare At Price'],
    [['part', 'Spare Part', 'Title', 'Default Title', sku, price, '']],
  );
  const amount = fc.integer({ min: 1_000, max: 50_000 });
  const sku = fc.integer({ min: 1, max: 900_000 }).map(value => '00' + value);
  const artifact = (run: CliResult, role: string) => run.artifacts.find(file => file.role === role)?.bytes;
  const guarded = (run: CliResult, unsafe: boolean) => {
    expect(run.exitCode).toBe(unsafe ? 2 : 0);
    if (unsafe) expect(run.artifacts.every(file => !file.filename.endsWith('.csv'))).toBe(true);
  };

  it('checks 450 CLI repairs for exact native bytes or an explicit hold with a receipt', async () => {
    await checkAsyncFuzz(fc.asyncProperty(sku, amount, fc.boolean(), async (key, price, unsafe) => {
      const source = { filename: 'products.csv', bytes: catalog(key, unsafe ? 'Call for price' : cents(BigInt(price))) };
      const generatedAt = new Date('2026-01-01T12:00:00.000Z');
      const expected = repairCsvWithBytes(source.bytes, source.filename, 'shopify-products', {}, []);
      const run = await dispatchCli({ mode: 'repair', platform: 'shopify-products', source, options: {}, generatedAt });
      guarded(run, unsafe);
      if (!unsafe) expect(artifact(run, 'repaired')).toEqual(expected.verifiedBytes);
      else expect(expected.result.needsManualReviewCount).toBeGreaterThan(0);
      const manifest = JSON.parse(await createCustodyManifest('repair', run.exitCode, [{ role: 'source', ...source }], run.artifacts));
      const digest = ({ bytes: content }: { bytes: Uint8Array }) => createHash('sha256').update(content).digest('hex');
      expect(manifest.inputs[0]).toEqual({ role: 'source', filename: source.filename, byteLength: source.bytes.byteLength, sha256: digest(source) });
      expect(manifest.outputs.map((file: { sha256: string }) => file.sha256)).toEqual(run.artifacts.map(digest));
    }), { seed: seed + 53, numRuns: 450 });
  }, 30_000);

  it('checks 500 price comparisons against both exact core CSVs and withholds unsafe pairs', async () => {
    await checkAsyncFuzz(fc.asyncProperty(sku, amount, fc.boolean(), async (key, price, unsafe) => {
      const baseline = { filename: 'store.csv', bytes: catalog(key, cents(BigInt(price))) };
      const file = { filename: 'offer.csv', bytes: csvBytes(['SKU', 'Price'], [[key, unsafe ? 'Invalid' : cents(BigInt(price + 100))]]) };
      const directBase = parseBaseline(baseline.bytes, baseline.filename);
      const expected = buildPriceDiff(directBase, parseSupplier(file.bytes, file.filename).sheets[0]);
      const run = await dispatchCli({ mode: 'price-diff', platform: 'shopify', baseline, suppliers: [{ file }], options: {} });
      guarded(run, unsafe);
      expect(artifact(run, 'update') ?? null).toEqual(expected.updateBytes);
      expect(artifact(run, 'rollback') ?? null).toEqual(expected.rollbackBytes);
      expect(JSON.parse(decodeCsv(artifact(run, 'audit')!).text).status).toBe(expected.status);
    }), { seed: seed + 54, numRuns: 500 });
  }, 120_000);

  it('checks 450 standalone verification reports against the direct inspector', async () => {
    await checkAsyncFuzz(fc.asyncProperty(sku, amount, fc.boolean(), async (key, price, unsafe) => {
      const baseline = { filename: 'store.csv', bytes: catalog(key, cents(BigInt(price))) };
      const candidate = { filename: 'candidate.csv', bytes: catalog(unsafe ? key + '0' : key, cents(BigInt(price + 100))) };
      const direct = await inspectImport('shopify', baseline.bytes, candidate.bytes);
      const run = await dispatchCli({ mode: 'verify', platform: 'shopify', baseline, candidate });
      guarded(run, unsafe);
      expect(run.status).toBe(unsafe ? 'FAIL_UNSAFE' : 'PASS');
      expect(artifact(run, 'report')).toEqual(bytes(JSON.stringify(direct, null, 2) + '\n'));
    }), { seed: seed + 55, numRuns: 450 });
  }, 30_000);

  it('checks 600 promotion, supplier delta and migration cases against their direct downloadable artifacts', async () => {
    await checkAsyncFuzz(fc.asyncProperty(sku, amount, fc.boolean(), fc.constantFrom('promo', 'supplier-delta', 'migrate'),
      async (key, price, unsafe, mode) => {
        const baseline = { filename: 'store.csv', bytes: catalog(key, cents(BigInt(price))) };
        if (mode === 'promo') {
          const options: PromoCampaignOptions = { rule: { mode: 'percent-off', amount: unsafe ? '101' : '15', rounding: 'none', minimumRetail: '1' } };
          const direct = await buildPromoCampaign('shopify', baseline.bytes, options);
          const run = await dispatchCli({ mode, baseline, platform: 'shopify', options });
          guarded(run, unsafe);
          expect(artifact(run, 'audit')).toEqual(bytes(direct.auditJson));
          expect(artifact(run, 'launch')).toEqual(direct.launchCsv === null ? undefined : bytes(direct.launchCsv));
          expect(artifact(run, 'revert')).toEqual(direct.revertCsv === null ? undefined : bytes(direct.revertCsv));
        } else if (mode === 'supplier-delta') {
          const previous = { filename: 'previous.csv', bytes: csvBytes(['SKU', 'Cost'], [[key, cents(BigInt(price))]]) };
          const next = { filename: 'next.csv', bytes: csvBytes(['SKU', 'Cost'], [[key, unsafe ? 'Invalid' : cents(BigInt(price + 100))]]) };
          const direct = await buildSupplierDelta(previous, next);
          const run = await dispatchCli({ mode, previous, next });
          guarded(run, unsafe);
          expect(artifact(run, 'audit')).toEqual(bytes(direct.auditJson));
          expect(artifact(run, 'delta')).toEqual(direct.deltaCsv === null ? undefined : bytes(direct.deltaCsv));
        } else {
          const source = unsafe ? { ...baseline, bytes: catalog(key, 'Invalid') } : baseline;
          const direct = await buildCatalogMigration('shopify', 'woocommerce', source.bytes, source.filename);
          const run = await dispatchCli({ mode, source, sourcePlatform: 'shopify', targetPlatform: 'woocommerce' });
          guarded(run, unsafe);
          expect(artifact(run, 'target')).toEqual(direct.artifacts.targetCsv?.bytes);
          expect(artifact(run, 'audit')).toEqual(direct.artifacts.auditJson.bytes);
        }
      }), { seed: seed + 56, numRuns: 600 });
  }, 120_000);

  it('checks 500 safe local path pairs and rejects unsafe components in both path syntaxes', () => {
    const bad = fc.constantFrom('..', 'x.', 'report ', 'con', 'PrN.csv', 'NUL .csv', 'com1.json', 'LPT².xlsx', 'CONOUT$',
      'name:stream', 'file\u0001', 'name\u202e.csv', 'name*', 'name?', 'name|', '<name>');
    checkFuzz(fc.property(fc.integer({ min: 1, max: 999_999 }), bad, fc.constantFrom('D', 'z'), (id, component, drive) => {
      const name = `دفتر-${id}.csv`;
      expect(isSafeFileName(name)).toBe(true);
      expect(isSafeFileName(component)).toBe(false);
      expect(isSafeLocalPath(`${drive}:\\Données\\${name}`)).toBe(true);
      expect(isSafeLocalPath(`/données/${name}`)).toBe(true);
      expect(isSafeLocalPath(`./données/${name}`)).toBe(true);
      expect(isSafeLocalPath(`${drive}:\\Données\\${component}\\${name}`)).toBe(false);
      expect(isSafeLocalPath(`/données/${component}/${name}`)).toBe(false);
      expect(isSafeLocalPath(`//server/share/${name}`)).toBe(false);
      expect(isSafeLocalPath(`\\\\?\\${drive}:\\${name}`)).toBe(false);
      expect(isSafeLocalPath(`${drive}:${name}`)).toBe(false);
    }), { seed: seed + 57, numRuns: 500 });
  });
});

describe('M19 Shopify stock conservation and safety boundaries', () => {
  const mapping = { skuColumn: 0, quantityColumn: 1 };
  const file = (filename: string, value: string) => ({ filename, bytes: bytes(value) });
  const baselineHeaders = ['Handle', 'Title', 'Option 1 Value', 'SKU', 'Location', 'Available', 'On hand (new)', 'On hand (current)'];
  const whole = fc.nat({ max: 20_000 });
  const costed = (sku: string, stock: string) => ({ filename: 'offer.csv', bytes: csvBytes(['SKU', 'Qty'], [[sku, stock]]), mapping });
  const reserve = { reserveUnits: 0, zeroOutThreshold: 0 };

  it('replays 1,200 selected-location pairs and conserves original raw rows, padding and independent location bytes', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.integer({ min: -20_000, max: 20_000 }), whole, whole, whole, fc.option(whole, { nil: undefined }),
      fc.nat({ max: 900_000 }), fc.constantFrom('\r\n', '\r', '\n'), fc.constantFrom('é漢', 'رمل', '"Quoted, title"'),
      async (original, supplier, reserveUnits, zeroOutThreshold, maxCap, suffix, ending, text) => {
        const sku = '00' + suffix;
        const current = (original < 0 ? '-' : '') + '00' + Math.abs(original);
        const other = '00' + (suffix + 1);
        const onHand = Math.min(maxCap ?? Number.MAX_SAFE_INTEGER,
          supplier > zeroOutThreshold ? Math.max(0, supplier - reserveUnits) : 0);
        const header = baselineHeaders.join(',');
        const unique = [text, 'first\nsecond', 'third\r\nfourth'];
        const sourceRows = [['Warehouse A', current], ['Warehouse B', other], ['Warehouse C', 'Not stocked']] as const;
        const rawRows = sourceRows.map(([location, rawValue], i) => {
          const withQty = serializeCsv(baselineHeaders, [['part', unique[i], 'Special, "Sand"', sku,
            location, String(suffix + i), String(suffix + i + 100), rawValue]], 'shopify-products').slice(header.length + 1);
          return { location, raw: withQty, stock: rawValue };
        });
        const baseline = file('store.csv', [header, ...rawRows.map(({ raw }) => raw)].join(ending));
        const result = await buildInventorySync(baseline, [costed(sku, String(supplier))],
          { targetLocation: 'Warehouse A', reserveUnits, zeroOutThreshold, maxCap, approveLargeDrop: true });
        expect(result.issues).toEqual([]);
        expect(result.rows).toMatchObject([{ sku, currentRaw: current, currentQty: original, proposedQty: onHand, bufferWithheld: supplier - onHand }]);
        if (onHand === original) {
          expect(result).toMatchObject({ status: 'no-changes', updateCsv: null, rollbackCsv: null });
          return;
        }
        const replay = (native: Uint8Array) => {
          const [head, ...rows] = parseCsv(decodeCsv(native).text).records;
          expect(rows).toHaveLength(1);
          expect(head.cells).toEqual(['Handle', 'Title', 'Option 1 Value', 'SKU', 'Location', 'On hand (current)', 'On hand (new)']);
          for (const { cells } of rows) {
            const [handle, title, option, key, location, expected, desired] = cells;
            expect([handle, title, option, key, location]).toEqual(['part', text, 'Special, "Sand"', sku, 'Warehouse A']);
            const state = rawRows.find(row => row.location === location)!;
            expect(state.stock).toBe(expected);
            state.raw = state.raw.slice(0, -state.stock.length) + desired;
            state.stock = desired;
          }
        };
        const preserved = rawRows.slice(1).map(({ raw }) => bytes(raw));
        replay(result.updateCsv!);
        expect(rawRows[0].stock).toBe(String(onHand));
        expect(rawRows.slice(1).map(({ raw }) => bytes(raw))).toEqual(preserved);
        replay(result.rollbackCsv!);
        expect(bytes([header, ...rawRows.map(({ raw }) => raw)].join(ending))).toEqual(baseline.bytes);
        expect(result.verification).toEqual({ checked: true, restoredRows: 1, otherLocationRowsUntouched: 2 });
      },
    ), { seed: seed + 58, numRuns: 1200 });
  }, 120_000);

  it('agrees with an exact rational 80% oracle on 750 whole-number proposals up to the safe integer boundary', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.bigInt({ min: 1n, max: BigInt(Number.MAX_SAFE_INTEGER) }), fc.integer({ min: -3, max: 3 }), fc.boolean(),
      async (original, offset, approved) => {
        const projected = original / 5n + BigInt(offset);
        const after = projected < 0n ? 0n : projected;
        const requiresApproval = (original - after) * 100n > original * 80n;
        const sku = '00001';
        const baseline = { filename: 'shop.csv', bytes: csvBytes(baselineHeaders,
          [['part', 'Original', 'Default Title', sku, 'Shelf', '0', '923', String(original)]]) };
        const result = await buildInventorySync(baseline, [costed(sku, String(after))], { ...reserve, approveLargeDrop: approved });
        expect(result.status).toBe(requiresApproval && !approved ? 'blocked' : after === original ? 'no-changes' : 'ready');
        expect(result.issues.map(issue => issue.code)).toEqual(requiresApproval && !approved ? ['large-stock-drop'] : []);
        if (result.status === 'ready') {
          expect(parseCsv(decodeCsv(result.updateCsv!).text).records[1].cells.slice(-2)).toEqual([String(original), String(after)]);
          expect(parseCsv(decodeCsv(result.rollbackCsv!).text).records[1].cells.slice(-2)).toEqual([String(after), String(original)]);
        } else expect([result.updateCsv, result.rollbackCsv]).toEqual([null, null]);
      },
    ), { seed: seed + 59, numRuns: 750 });
  }, 30_000);

  it('holds 550 invalid stock inputs after multiline rows on their actual physical CSV start line', async () => {
    const invalid = fc.constantFrom('-0', '-1', ' +1', '+2', '4.2', '1e2', 'NA', 'Infinity', '7,000', '9007199254740992', '');
    await checkAsyncFuzz(fc.asyncProperty(
      invalid, whole, fc.nat({ max: 10 }), fc.constantFrom('\r\n', '\r', '\n'), fc.boolean(),
      async (value, before, blanks, ending, approveLargeDrop) => {
        const sku = '00001';
        const baseline = { filename: 'shop.csv', bytes: csvBytes(baselineHeaders,
          [['part', 'Original', 'Default Title', sku, 'Shelf', '0', '923', String(before)]]) };
        const feed = file('offer.csv', ['SKU,Qty,Note', `00001,${before},"one\r\ntwo\nthree"`,
          ...Array.from({ length: blanks }, () => ''), `unmatched,"${value}",invalid`].join(ending));
        const result = await buildInventorySync(baseline, [{ ...feed, mapping }], { ...reserve, approveLargeDrop });
        expect(result).toMatchObject({ status: 'blocked', updateCsv: null, rollbackCsv: null, issues: [
          { code: 'invalid-supplier-quantity', source: 'supplier', supplierIndex: 0, line: 5 + blanks, sku: 'unmatched', value },
        ] });
        expect(result.custody).not.toHaveProperty('updateCsvSha256');
        expect(result.custody).not.toHaveProperty('rollbackCsvSha256');
      },
    ), { seed: seed + 60, numRuns: 550 });
  }, 30_000);
});

describe('M20 deterministic cost-creep properties', () => {
  const file = (index: number, rows: string[][]) => ({
    label: 'Period ' + (index + 1), filename: 'period-' + (index + 1) + '.csv',
    bytes: csvBytes(['SKU', 'Cost USD'], rows),
  });
  const sku = '00042';

  it('conserves exact cumulative cents and compares 1,250 near-threshold ratios without rounding', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.bigInt({ min: 1n, max: 10n ** 26n }), fc.integer({ min: -140, max: 140 }), fc.nat({ max: 40 }),
      async (before, offset, thresholdTail) => {
        const thresholdUnits = BigInt(1000 + thresholdTail);
        const next = before + before * thresholdUnits / 10_000n + BigInt(offset);
        const after = next < 0n ? 0n : next;
        const result = await buildCostCreep([file(0, [[sku, cents(before)]]), file(1, [[sku, cents(after)]])],
          { creepThresholdPercent: cents(thresholdUnits) });
        expect(result.status).toBe('ready');
        const row = result.rows[0];
        const delta = readAmount(row.cumulativeDelta)!;
        expect(delta.units * 10n ** BigInt(2 - delta.scale)).toBe(after - before);
        expect(row.meetsThreshold).toBe((after - before) * 10_000n >= thresholdUnits * before);
        expect(parseCsv(result.historyCsv!).records[1].cells[0]).toBe(sku);
      },
    ), { seed: seed + 61, numRuns: 1_250 });
  }, 30_000);

  it('replays 750 two-to-six period histories with missing values, exact drops, and broken streaks', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.array(fc.option(fc.integer({ min: 0, max: 30 }), { nil: null }), { minLength: 2, maxLength: 6 }),
      fc.nat({ max: 30 }),
      async (generated, keeper) => {
        const values = generated.map((value, index) => index === keeper % generated.length ? keeper : value);
        const inputs = values.map((value, index) => file(index, value === null ? [] : [[sku, value.toString()]]));
        const result = await buildCostCreep(inputs);
        expect(result.status).toBe('ready');
        const [row] = result.rows;
        const observed = values.filter((value) => value !== null);
        const first = values.findIndex((value) => value !== null);
        const edges = values.slice(1).map((after, index) => {
          const before = values[index];
          if (before === null || after === null || before === after) return '.';
          return before < after ? '+' : '-';
        }).join('');
        const lifecycle = values.at(-1) === null ? 'discontinued' :
          values.slice(first).includes(null) ? 'reappeared' : first > 0 ? 'added-later' : 'active-all-periods';
        expect(row).toMatchObject({ lifecycle, firstObservedCost: String(observed[0]), latestObservedCost: String(observed.at(-1)),
          cumulativeDelta: String(observed.at(-1)! - observed[0]), volatility: String(Math.max(...observed) - Math.min(...observed)),
          hikeCount: (edges.match(/\+/g) ?? []).length, dropCount: (edges.match(/-/g) ?? []).length,
          consecutiveHikes: Math.max(0, ...(edges.match(/\++/g) ?? []).map((run) => run.length)),
        });
        expect(row.observations.map((observation) => observation ? Number(observation.cost) : null)).toEqual(values);
        if (observed.length === 1 || observed[0] === 0) expect(row.cumulativeDeltaPercent).toBeNull();
      },
    ), { seed: seed + 62, numRuns: 750 });
  }, 30_000);

  it('replays 500 hostile briefs and holds conflicting duplicates at their multiline source lines', async () => {
    const hostile = fc.constantFrom('"><img src=https://evil.invalid/a onerror=alert(1)>',
      '=HYPERLINK("http://evil.invalid/")', '=<script src=//evil.invalid/app></script>',
      '<svg/onload=alert(1)> javascript:alert(1)', '<iframe src=ftp://evil.invalid/a>');
    await checkAsyncFuzz(fc.asyncProperty(
      hostile, fc.nat({ max: 99_999 }), fc.integer({ min: 1, max: 7 }), fc.constantFrom('\r\n', '\n', '\r'),
      async (payload, suffix, embedded, ending) => {
        const key = payload + suffix;
        const initial = { ...file(0, [[key, '10']]), label: payload + ' before' };
        const later = { ...file(1, [[key, '12']]), label: payload + ' after' };
        const branding = { agencyName: payload, preparedFor: 'Buyer', contactNote: payload, accentKey: 'slate' as const };
        const ready = await buildCostCreep([initial, later], { branding });
        expect(ready.status).toBe('ready');
        expect(ready.briefHtml).toContain("script-src 'none'");
        expect(ready.briefHtml?.match(/<(?:script|img|iframe)\b|\b(?:https?|ftp|javascript):|\/\//i)).toBeNull();
        expect(parseCsv(ready.historyCsv!).records[1].cells[0]).toBe(guardSpreadsheetCell(key));
        expect(ready.rows[0].sku).toBe(key);
        const note = Array.from({ length: embedded + 1 }, (_, index) => 'note' + index).join(ending);
        const conflict = { ...later, bytes: bytes(serializeCsv(['SKU', 'Cost USD', 'Note'],
          [[key, '12', note], [key, '13', 'Different']], 'cost-creep')) };
        const held = await buildCostCreep([initial, conflict], { branding });
        expect(held).toMatchObject({ status: 'blocked', historyCsv: null, briefHtml: null,
          issues: [{ code: 'conflicting-duplicate-sku', periodLabel: later.label, row: 2, rows: [2, embedded + 3], sku: key }] });
        expect(held.custody.historyCsvSha256).toBeUndefined();
        expect(held.custody.briefHtmlSha256).toBeUndefined();
      },
    ), { seed: seed + 63, numRuns: 500 });
  }, 30_000);
});

describe('M21 Amazon corridor and accounting audit', () => {
  it('roundtrips scoped flat-file cells or holds precise corridor violations', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.integer({ min: 100, max: 1_000_000 }), fc.integer({ min: 0, max: 1_000_000 }), fc.nat({ max: 500 }),
      fc.constantFrom(',' as const, '\t' as const), fc.boolean(), fc.integer({ min: 0, max: 5 }),
      fc.constantFrom('min', 'max', 'below', 'above', 'inverted', 'malformed', 'unrestorable'),
      async (minimum, identifier, quantity, delimiter, textExtension, embedded, variant) => {
        const sku = '00' + identifier;
        const maximum = minimum + 25;
        const next = variant === 'min' ? minimum : variant === 'max' ? maximum : variant === 'below' ? minimum - 1 :
          variant === 'above' ? maximum + 1 : minimum + 1;
        const money = (units: number) => cents(BigInt(units));
        const oldPrice = '0' + money(variant === 'unrestorable' ? minimum - 1 : minimum + 2);
        const oldQuantity = '007' + quantity;
        const baselineRows = [['sku', 'price', 'minimum-seller-allowed-price', 'maximum-seller-allowed-price', 'quantity', 'handling-time', 'note'],
          ['SIBLING', '15.00', '', '', '04', '01', 'a\n'.repeat(embedded) + 'b'],
          [sku, oldPrice, variant === 'malformed' ? 'invalid' : money(minimum), money(variant === 'inverted' ? minimum - 1 : maximum), oldQuantity, '02', 'untouched']];
        const filename = 'catalog.' + (delimiter === ',' ? 'csv' : textExtension ? 'txt' : 'tsv');
        const baseline = { filename, bytes: bytes(serializeCsvRecords(baselineRows, 'amazon', delimiter)) };
        const proposal = { filename: 'changes.csv', bytes: csvBytes(['sku', 'price', 'quantity'], [
          ['SIBLING', '15.00', ''], [sku, money(next), String(quantity)],
        ]) };
        const report = await buildAmazonPriceDiff(baseline, proposal);
        if (variant === 'min' || variant === 'max') {
          expect(report).toMatchObject({ status: 'ready', delimiter, rows: [{ sku, baselineLine: 3 + embedded, candidateLine: 3 }] });
          const records = (file: Uint8Array) => parseCsv(decodeCsv(file).text, delimiter).records.map(row => row.cells);
          expect(records(report.updateBytes!)).toEqual([['sku', 'price', 'quantity'], [sku, money(next), String(quantity)]]);
          expect(records(report.rollbackBytes!)).toEqual([['sku', 'price', 'quantity'], [sku, oldPrice, oldQuantity]]);
          expect(await inspectImport('amazon', baseline.bytes, report.rollbackBytes!, report.updateBytes!)).toMatchObject({
            verdict: 'PASS', nonTargetMutations: 0, rollback: { restored: true, residualDiffs: 0 } });
          const wrong = bytes(decodeCsv(report.rollbackBytes!).text.replace(oldPrice, oldPrice.slice(1)));
          expect(await inspectImport('amazon', baseline.bytes, wrong, report.updateBytes!)).toMatchObject({
            verdict: 'FAIL_UNSAFE', rollback: { restored: false, residualDiffs: 1 } });
        } else {
          const code = variant === 'malformed' ? 'amazon-invalid-corridor' : variant === 'inverted' ? 'amazon-inverted-corridor' :
            variant === 'unrestorable' ? 'amazon-unrestorable-value' : 'amazon-price-outside-corridor';
          expect(report).toMatchObject({ status: 'blocked', updateBytes: null, rollbackBytes: null,
            issues: expect.arrayContaining([expect.objectContaining({ code, baselineLine: 3 + embedded, candidateLine: 3 })]) });
        }
      },
    ), { seed: seed + 64, numRuns: 1_000 });
  }, 30_000);

  it('finds exact-cent tax changes without floating-point conversion or losing physical lines', () => {
    checkFuzz(fc.property(
      fc.bigInt({ min: -99_999_999_999_999_999n, max: 99_999_999_999_999_999n }), fc.bigInt({ min: -99_999n, max: 99_999n }),
      fc.constantFrom('verified', 'cent-positive', 'cent-negative', 'fraction', 'blank'), fc.integer({ min: 0, max: 7 }),
      fc.constantFrom(['Subtotal', 'Tax', 'Gross'], ['Net', 'VAT Amount', 'Total'], ['Net before tax', 'Sales Tax', 'Total Amount']),
      (net, tax, variant, embedded, headers) => {
        const target = net + tax;
        const shift = variant === 'cent-negative' ? -1n : variant === 'cent-positive' ? 1n : 0n;
        const report = repairCsv(csvBytes(['Date', 'Payee', 'Amount', ...headers], [
          ['2026-08-01', 'different\n'.repeat(embedded) + 'vendor', '1', '9', '1', '10'],
          ['2026-08-02', 'another merchant', '2', variant === 'fraction' ? cents(net) + '5' : cents(net),
            variant === 'blank' ? '' : cents(tax), cents(target + shift)],
        ]), 'audit.csv', 'quickbooks-bank');
        expect(report.rows.map(({ row }) => row)).toEqual([2, 3 + embedded]);
        if (variant === 'verified') {
          expect(report).toMatchObject({ canDownload: true, taxReconciliation: { status: 'VERIFIED', checkedRows: 2 } });
        } else if (shift !== 0n) {
          expect(report).toMatchObject({ canDownload: false, taxReconciliation: { mismatchCount: 1,
            mismatches: [{ row: 3 + embedded, expectedGross: cents(target), delta: cents(shift) }] } });
        } else {
          expect(report).toMatchObject({ canDownload: false, taxReconciliation: { status: 'UNVERIFIABLE',
            reasons: [{ row: 3 + embedded, column: variant === 'fraction' ? headers[0] : headers[1] }] } });
        }
      },
    ), { seed: seed + 65, numRuns: 800 });
  });

  it('retains every exact group member while separating signs, currencies and source descriptions', () => {
    checkFuzz(fc.property(
      fc.integer({ min: 1, max: 900_000 }), fc.boolean(), fc.integer({ min: 0, max: 7 }),
      fc.constantFrom('\r\n', '\n', '\r'), fc.constantFrom('pair', 'triple', 'sign', 'currency', 'descriptor', 'date'),
      (amount, negative, embedded, ending, kind) => {
        const net = BigInt(negative ? -amount : amount);
        const text = Array.from({ length: embedded + 1 }, (_, index) => 'description ' + index).join(ending);
        const start2 = 3 + embedded;
        const start3 = start2 + embedded + 1;
        const rows = [
          ['2026-08-01', text, cents(net), '0', cents(net), 'USD', 'first'],
          [kind === 'date' ? '2026-08-02' : '2026/08/01', kind === 'descriptor' ? text + ' ' : text,
            cents(kind === 'sign' ? -net : net), '0.00', cents(kind === 'sign' ? -net : net) + '00', kind === 'currency' ? 'EUR' : 'USD', 'second'],
        ];
        if (kind === 'triple') rows.push(['2026-08-01', text, cents(net), '0', cents(net), 'USD', 'third']);
        const report = repairCsv(csvBytes(['Date', 'Description', 'Gross', 'Fee', 'Net', 'Currency', 'Reference ID'], rows), 'settlement.csv', 'stripe-paypal');
        const lines = kind === 'triple' ? [2, start2, start3] : [2, start2];
        expect(report.rows.map(({ row }) => row)).toEqual(lines);
        expect(report.removedRows).toEqual([]);
        if (kind === 'pair' || kind === 'triple') {
          expect(report).toMatchObject({ canDownload: false, duplicateTransactions: { affectedRows: lines.length,
            groupCount: 1, groups: [{ lines, date: '2026-08-01', currency: 'USD', description: text }] } });
          expect(report.issues.filter(({ code }) => code === 'FAIL_DUPLICATE_TRANSACTION').map(({ row }) => row)).toEqual(lines);
        } else {
          expect(report.canDownload).toBe(true);
          expect(report.duplicateTransactions).toBeUndefined();
        }
      },
    ), { seed: seed + 66, numRuns: 700 });
  });
});

describe('M22 deterministic purchase order property replay', () => {
  const terms = fc.record({
    current: fc.integer({ min: -100_000, max: 100_000 }), target: fc.nat({ max: 100_000 }),
    moq: fc.nat({ max: 100_000 }), pack: fc.integer({ min: 1, max: 1024 }), unit: fc.nat({ max: 100_000 }),
  });

  it('rounds each split order to the least valid MOQ and case-pack multiple and conserves cents', async () => {
    await checkAsyncFuzz(fc.asyncProperty(terms, terms, async (left, right) => {
      const rows = [left, right];
      const skus = ['00123', '00007'];
      const inventory = { filename: 'inventory.csv', bytes: csvBytes(['SKU', 'Available', 'Reorder Point', 'Target Stock'],
        rows.map(({ current, target }, index) => [skus[index], String(current), String(Math.max(0, current)), String(target)])) };
      const suppliers = rows.map(({ moq, pack, unit }, index) => ({ filename: `vendor-${index}.csv`, label: `Vendor ${index}`,
        bytes: csvBytes(['SKU', 'Unit Cost', 'MOQ', 'Case Pack'], [[skus[index], cents(BigInt(unit)), String(moq), String(pack)]]) }));
      const result = await buildPurchaseOrder(inventory, suppliers);
      expect(result.issues).toEqual([]);
      expect(result.status).toBe('ready');
      expect(result.summary.belowReorder).toBe(2);
      const expected = rows.map(({ current, target, moq, pack, unit }) => {
        const rawNeed = Math.max(0, target - current);
        const units = Math.ceil(Math.max(rawNeed, moq) / pack) * pack;
        return { rawNeed, moq, pack, units, subtotal: unit * units };
      });
      expect(result.summary.unitsOrdered).toBe(expected[0].units + expected[1].units);
      const grandTotal = expected[0].subtotal + expected[1].subtotal;
      expect(result.summary.totalCents).toBe(grandTotal);
      expect(result.summary.totalSpend).toBe(cents(BigInt(grandTotal)));
      expect(result.groups.reduce((sum, { totalCents }) => sum + BigInt(totalCents), 0n)).toBe(BigInt(grandTotal));
      expect(result.supplierCsvs.length).toBe(expected.filter(({ units }) => units > 0).length);
      for (const { supplierIndex, lines, totalCents } of result.groups) {
        const [{ orderQty, unitCostCents, lineTotalCents }] = lines;
        const { units, rawNeed, moq, pack, subtotal } = expected[supplierIndex];
        expect(orderQty).toBe(units);
        expect(orderQty).toBeGreaterThanOrEqual(Math.max(rawNeed, moq));
        expect(orderQty - pack).toBeLessThan(Math.max(rawNeed, moq));
        expect(orderQty % pack).toBe(0);
        expect(totalCents).toBe(subtotal);
        expect(BigInt(lineTotalCents)).toBe(BigInt(orderQty) * BigInt(unitCostCents));
      }
    }), { seed: seed + 67, numRuns: 1_100 });
  }, 120_000);

  it('holds the exact winning tie and every invalid matching financial term', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.integer({ min: 1, max: 128 }), fc.nat({ max: 100_000 }),
      fc.constantFrom('tie', 'blank', 'negative', 'sub-cent', 'not-a-number', 'bad-pack', 'bad-moq', 'explicit-zero'),
      fc.constantFrom('lowest-landed-cost', 'prefer-first', 'block-ties'),
      async (pack, unit, mode, policy) => {
        const inventory = { filename: 'inventory.csv', bytes: bytes('SKU,Available,Reorder Point,Target Stock\r\n00123,0,0,1') };
        const a = { label: 'First', filename: 'first.csv', bytes: csvBytes(['SKU', 'Unit Cost', 'Case Pack'], [['00123', cents(BigInt(unit) * 2n), String(pack)]]) };
        const cost = mode === 'blank' ? '' : mode === 'negative' ? '-0.01' : mode === 'sub-cent' ? '0.005' : mode === 'not-a-number' ? 'NaN' :
          mode === 'explicit-zero' ? '0.00' : cents(BigInt(unit));
        const b = { label: 'Second', filename: 'second.csv', bytes: csvBytes(['SKU', 'Unit Cost', 'Case Pack', 'MOQ'],
          [['unmatched', 'garbage', '0', 'NaN'], ['00123', cost, mode === 'bad-pack' ? '0' : String(pack * 2), mode === 'bad-moq' ? '1.1' : '0']]) };
        const result = await buildPurchaseOrder(inventory, [a, b], { policy });
        const tie = mode === 'tie' || (mode === 'explicit-zero' && unit === 0);
        if ((tie && policy === 'prefer-first') || (mode === 'explicit-zero' && !tie)) {
          expect(result.status).toBe('ready');
          const first = policy === 'prefer-first';
          expect(result.groups[0]).toMatchObject({ label: first ? 'First' : 'Second', totalCents: first ? 2 * unit * pack : 0 });
          return;
        }
        expect(result).toMatchObject({ status: 'blocked', groups: [], supplierCsvs: [], summaryCsv: null, packHtml: null });
        expect(JSON.parse(result.auditJson.content).custody).not.toHaveProperty('outputs');
        if (tie) expect(result.issues).toMatchObject([{ code: 'supplier-cost-tie', line: 2,
          offers: [{ supplierIndex: 0, line: 2 }, { supplierIndex: 1, line: 3 }] }]);
        else expect(result.issues).toMatchObject([{ code: mode === 'bad-pack' ? 'invalid-case-pack' : mode === 'bad-moq' ? 'invalid-moq' : 'invalid-unit-cost',
          line: 3, sku: '00123', supplierIndex: 1 }]);
      },
    ), { seed: seed + 68, numRuns: 750 });
  }, 120_000);

  it('keeps exact source lines and isolates case-sensitive location quantities and eligibility', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.integer({ min: -7500, max: 0 }), fc.integer({ min: 1, max: 7500 }), fc.boolean(), fc.integer({ min: 0, max: 8 }),
      fc.constantFrom('East', 'Distribution', 'Depot'), async (targetCurrent, otherCurrent, upperFirst, newlines, label) => {
        const other = label.toLowerCase();
        const note = `${'line\r\n'.repeat(newlines)}memo`;
        const active = ['00123', label, String(targetCurrent), String(otherCurrent), note];
        const skipped = ['00123', other, String(otherCurrent), String(targetCurrent), note];
        const inventory = { filename: 'inventory.csv', bytes: csvBytes(['SKU', 'Location', 'Available', 'On hand (current)', 'Note'],
          upperFirst ? [active, skipped] : [skipped, active]) };
        const supplier = { filename: 'catalog.csv', label: 'Vendor', bytes: bytes('SKU,Unit Cost\r\n00123,0.01\r\n123,invalid') };
        const settings = { reorderPoint: '0', targetStock: '12' };
        const missing = await buildPurchaseOrder(inventory, [supplier], settings);
        expect(missing).toMatchObject({ status: 'blocked', targetLocation: null, issues: [{ code: 'target-location-required' }] });
        const result = await buildPurchaseOrder(inventory, [supplier], { ...settings, targetLocation: label });
        expect(result).toMatchObject({ status: 'ready', quantityBasis: 'Available', summary: { belowReorder: 1, totalCents: 12 - targetCurrent },
          groups: [{ lines: [{ sku: '00123', inventoryLine: upperFirst ? 2 : 3 + newlines, currentQty: targetCurrent, orderQty: 12 - targetCurrent }] }] });
        const inverse = await buildPurchaseOrder(inventory, [supplier], { ...settings, targetLocation: other });
        expect(inverse).toMatchObject({ status: 'ready', groups: [], summary: { belowReorder: 0, totalCents: 0 } });
      },
    ), { seed: seed + 69, numRuns: 650 });
  }, 120_000);
});

describe('M23 deterministic Bookkeeper categorization replay', () => {
  const rule: BookkeeperRule = { id: 'cloud', label: 'Cloud service', matchType: 'contains', pattern: 'Café [.*]+', direction: 'any',
    accountCode: '00120', accountName: 'Cloud services', taxCode: 'VAT', inclusiveTaxRateBps: 2000 };
  const file = (rules: BookkeeperRule[], conflictPolicy?: 'first-match-wins') =>
    ({ filename: 'rules.json', bytes: bytes(serializeRulePack({ schemaVersion: 1, rules, ...(conflictPolicy ? { conflictPolicy } : {}) })) });
  const magnitude = (value: bigint) => value < 0n ? -value : value;

  it('preserves signed cents, selects the nearest net and forces exact ties to even', () => {
    checkFuzz(fc.property(
      fc.bigInt({ min: -(10n ** 30n), max: 10n ** 30n }), fc.integer({ min: 0, max: 2500 }), fc.boolean(),
      fc.constantFrom('wide', 'one-cent', 'tie-even', 'tie-odd'), (wide, rate, negative, mode) => {
        const gross = (negative ? -1n : 1n) * (mode === 'wide' ? wide : mode === 'one-cent' ? 1n : mode === 'tie-even' ? 21n : 27n);
        const bps = mode.startsWith('tie') ? 2000 : rate;
        const { netCents, taxCents } = splitInclusiveTax(gross, bps);
        const denominator = 10_000n + BigInt(bps);
        const residual = magnitude(netCents * denominator - gross * 10_000n);
        expect(netCents + taxCents).toBe(gross);
        expect(residual * 2n).toBeLessThanOrEqual(denominator);
        if (residual * 2n === denominator) expect(netCents % 2n).toBe(0n);
        expect(magnitude(netCents) + magnitude(taxCents)).toBe(magnitude(gross));
        const inverse = splitInclusiveTax(-gross, bps);
        expect(inverse).toEqual({ netCents: -netCents, taxCents: -taxCents });
      },
    ), { seed: seed + 70, numRuns: 1_150 });
  });

  it('reparses both protected CSVs and reconciles each currency separately, including uncategorized lines', async () => {
    const amounts = fc.tuple(fc.integer({ min: -100_000, max: 100_000 }), fc.integer({ min: -100_000, max: 100_000 }), fc.integer({ min: -100_000, max: 100_000 }));
    await checkAsyncFuzz(fc.asyncProperty(amounts, fc.integer({ min: 0, max: 2500 }), fc.integer({ min: 1, max: 8 }), async (raw, rate, newlines) => {
      const gross = raw.map(BigInt);
      const source = [['first\r\n'.repeat(newlines), ' cafe\u0301 [.*]+ ', cents(gross[0]), 'AED'],
        ['CAFÉ [.*]+', '', cents(gross[1]), 'GBP'], ['Elsewhere', '', cents(gross[2]), 'GBP']];
      const csv = { filename: 'transactions.csv', bytes: csvBytes(['Description', 'Payee', 'Amount', 'Currency'], source) };
      const result = await categorizeTransactions({ csv, rulePack: file([{ ...rule, inclusiveTaxRateBps: rate }]) });
      expect(result).toMatchObject({ status: 'ready', issues: [], metrics: { categorizedRows: 2, uncategorizedRows: 1, ambiguousConflicts: 0 } });
      expect(result.rows.map(row => row.line)).toEqual([2, 3 + newlines, 4 + newlines]);
      const decode = (value: Uint8Array) => parseCsv(new TextDecoder().decode(value)).records;
      const [categorized, summary] = [decode(result.artifacts.categorizedCsv!), decode(result.artifacts.accountSummaryCsv!)];
      expect(categorized.slice(1).map(row => row.cells.slice(0, 4))).toEqual(source);
      expect(summary).toHaveLength(4);
      for (const [index, row] of result.rows.entries()) {
        const { netCents, taxCents } = splitInclusiveTax(gross[index], index === 2 ? 0 : rate);
        expect(categorized[index + 1].cells.slice(7, 9)).toEqual([cents(netCents), cents(taxCents)]);
        expect(summary[index + 1].cells.slice(5)).toEqual([cents(gross[index]), cents(netCents), cents(taxCents)]);
        expect(BigInt(row.grossCents!)).toEqual(netCents + taxCents);
      }
      expect(result.currencyTotals.map(row => BigInt(row.grossCents))).toEqual([gross[0], gross[1] + gross[2]]);
      for (const total of result.currencyTotals) {
        const groups = result.accountSummary.filter(item => item.currency === total.currency);
        for (const field of ['grossCents', 'netCents', 'taxCents'] as const) {
          expect(groups.reduce((sum, item) => sum + BigInt(item[field]), 0n)).toBe(BigInt(total[field]));
        }
      }
    }), { seed: seed + 71, numRuns: 800 });
  }, 120_000);

  it('roundtrips an ordered strict pack and holds ambiguous assignments at their physical line', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.nat({ max: 2500 }), fc.integer({ min: 1, max: 10_000 }), fc.integer({ min: 1, max: 9 }), fc.boolean(),
      async (rate, absolute, newlines, credit) => {
        const [first, second] = [{ ...rule, inclusiveTaxRateBps: rate }, { ...rule, id: 'other', accountCode: '999', taxCode: 'DIFFERENT' }];
        const rules = credit ? [second, first] : [first, second];
        const expectedIds = rules.map(item => item.id);
        const rulePack = file(rules);
        const parsed = validateRulePack(rulePack.bytes);
        expect(parsed).toEqual({ ok: true, value: { schemaVersion: 1, rules } });
        expect(validateRulePack(bytes(JSON.stringify({ schemaVersion: 1, rules, unknown: absolute })))).toMatchObject({ ok: false });
        const raw = ['CAFÉ [.*]+', cents(BigInt(credit ? absolute : -absolute)), 'GBP'];
        const csv = { filename: 'transactions.csv', bytes: csvBytes(['Description', 'Amount', 'Currency'], [['other\n'.repeat(newlines), '0.01', 'AED'], raw]) };
        const held = await categorizeTransactions({ csv, rulePack });
        expect(held).toMatchObject({ status: 'blocked', issues: [{ line: 3 + newlines, raw: raw.join(','), matchingRuleIds: expectedIds }],
          artifacts: { categorizedCsv: null, accountSummaryCsv: null, signoffHtml: null } });
        expect(held.custody).not.toHaveProperty('outputs');
        const ordered = await categorizeTransactions({ csv, rulePack: file(rules, 'first-match-wins') });
        expect(ordered).toMatchObject({ status: 'ready', rows: [{ matchedRuleId: null }, { matchedRuleId: expectedIds[0], matchingRuleIds: expectedIds }] });
      },
    ), { seed: seed + 72, numRuns: 650 });
  }, 120_000);
});

describe('M24 deterministic wholesale pricing, confidentiality, and floor replay', () => {
  const titles = ['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price', 'Body (HTML)'];
  const source = (sku: string, price: string, name = 'Product', note = '') => csvBytes(titles,
    [['product', name, 'Title', 'Default Title', sku, price, note]]);
  const baseTier: WholesaleTier = { tierName: 'Bronze', discountMode: 'percent-off-retail', minOrderQty: '1', rounding: 'none', value: '0' };
  const options: WholesaleOptions = { brandLabel: 'Brand', currency: 'USD', effectiveDate: '2026-10-01', shopifyCatalogTitle: 'Catalog',
    shopifyTierName: 'Bronze', tiers: [baseTier] };

  it('agrees with exact integer-cent pricing and post-rounding monotonicity across one to five tiers', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.integer({ min: 1_000, max: 1_000_000 }), fc.integer({ min: 1, max: 30 }), fc.integer({ min: 1, max: 300 }),
      fc.array(fc.tuple(fc.nat({ max: 8_500 }), fc.constantFrom('none', 'ending-95', 'ending-99', 'nearest-whole')),
        { minLength: 1, maxLength: 5 }),
      async (retail, pack, moq, generated) => {
        const ordered = generated.slice().sort(([left], [right]) => left - right);
        const sku = '00024';
        const tiers: WholesaleTier[] = ordered.map(([discount, rounding], index) => ({
          ...baseTier, tierName: index === 0 ? 'Bronze' : 'Tier ' + index, minOrderQty: String(1 + 23 * index), value: cents(BigInt(discount)),
          rounding,
        }));
        const expected = ordered.map(([discount, rounding]) => {
          const scaled = BigInt(retail) * BigInt(10_000 - discount);
          if (rounding === 'nearest-whole') return (scaled + 500_000n) / 1_000_000n * 100n;
          if (rounding === 'none') return (scaled + 5_000n) / 10_000n;
          const ending = rounding === 'ending-95' ? 95n : 99n;
          const next = (scaled + 9_999n) / 10_000n;
          const difference = (ending - next % 100n + 100n) % 100n;
          return next + difference;
        });
        const costSheet = csvBytes(['SKU', 'Case Pack', 'MOQ'], [[sku, String(pack), String(moq)]]);
        const selected = tiers.length - 1;
        const result = await buildWholesalePriceList('shopify', source(sku, cents(BigInt(retail))),
          { ...options, costSheet, tiers, shopifyTierName: tiers[selected].tierName });
        expect(result.rows[0].tiers.map(({ unitPrice }) => unitPrice)).toEqual(expected.map(cents));
        const inverted = expected.findIndex((value, index) => index > 0 && value > expected[index - 1]);
        if (inverted >= 0) {
          expect(result).toMatchObject({ canExport: false, buyerCsv: null, shopifyCsv: null, lineSheetHtml: null });
          expect(result.issues[0]).toMatchObject({ code: 'non-monotonic-tier-price', sku, line: 2, tierName: tiers[inverted].tierName });
        } else {
          expect(result.canExport).toBe(true);
          const min = tiers.map(tier => String(Math.ceil(Math.max(moq, Number(tier.minOrderQty)) / pack) * pack));
          expect(result.buyerRows[0].tiers.map(({ minOrderQty }) => minOrderQty)).toEqual(min);
          expect(parseCsv(result.shopifyCsv!).records[1].cells.slice(4)).toEqual([cents(expected[selected]), String(pack), min[selected]]);
        }
      },
    ), { seed: seed + 73, numRuns: 1_100 });
  }, 120_000);

  it('keeps buyer bytes independent of internal-only evidence and escapes untrusted visible content', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.nat({ max: 20_000 }), fc.constantFrom('<img src=//evil.invalid onerror=run()>', '<svg onload=run()>',
        '</td><script>run()</script>', '<iframe src=https://evil.invalid>'), fc.boolean(),
      async (value, attack, formula) => {
        const sku = '00' + value + attack;
        const brandLabel = 'Buyer ' + attack;
        const marker = 'PRIVATE-M24-DATA-' + value;
        const product = (formula ? '=HYPERLINK ' : '') + attack;
        const firstCost = cents(910_001n + BigInt(value));
        const secondCost = cents(940_001n + BigInt(value));
        const evidence = (cost: string, label: string) => csvBytes(['SKU', 'Cost', 'MAP', 'Label'], [[sku, cost, '10101.37', label]]);
        const first = await buildWholesalePriceList('shopify', source(sku, '25000.53', product, marker),
          { ...options, brandLabel, costSheet: evidence(firstCost, marker) });
        const second = await buildWholesalePriceList('shopify', source(sku, '25000.53', product, marker + '-CATALOG'),
          { ...options, brandLabel, costSheet: evidence(secondCost, marker + '-COST') });
        expect(first.canExport && second.canExport).toBe(true);
        expect(first.internalCsv).toContain(firstCost);
        expect(second.internalCsv).toContain(secondCost);
        expect(first.custody.costSheetSha256).not.toBe(second.custody.costSheetSha256);
        for (const key of ['buyerCsv', 'shopifyCsv', 'lineSheetHtml'] as const) {
          expect(first[key]).toBe(second[key]);
          for (const secret of [firstCost, secondCost, marker, '10101.37', 'Landed Cost', 'Gross Margin %', 'SHA-256']) {
            expect(first[key]).not.toContain(secret);
          }
        }
        expect(parseCsv(first.buyerCsv!).records[1].cells.slice(0, 2)).toEqual([sku, formula ? "'" + product : product]);
        expect(first.lineSheetHtml).toContain(escapeReportText(sku).replaceAll('//', '&#47;/'));
        expect(first.lineSheetHtml).toContain(escapeReportText(brandLabel).replaceAll('//', '&#47;/'));
        expect(first.lineSheetHtml).not.toMatch(/<script|<img|<svg|<iframe|\/\/|https?:/i);
      },
    ), { seed: seed + 74, numRuns: 800 });
  }, 120_000);

  it('withholds all buyer artifacts on one-cent MAP/cost breaches or an exact margin boundary breach', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.integer({ min: 2, max: 100_000 }), fc.integer({ min: 1, max: 8 }), fc.constantFrom('map', 'cost', 'margin'),
      async (amount, extraLines, kind) => {
        const sku = '00024';
        const rawPrice = BigInt(amount) * 2n;
        const minMargin = kind === 'margin' ? '50.0000000000001' : undefined;
        const targetCost = kind === 'cost' ? rawPrice + 1n : BigInt(amount);
        const map = kind === 'map' ? rawPrice + 1n : rawPrice;
        const baseline = source(sku, cents(rawPrice));
        const costSheet = csvBytes(['SKU', 'Cost', 'MAP', 'Note'],
          [['00123', '', '', 'line\n'.repeat(extraLines)], [sku, cents(targetCost), cents(map), '']]);
        const result = await buildWholesalePriceList('shopify', baseline, { ...options, costSheet, minimumMarginPercent: minMargin, requireMap: true });
        const code = kind === 'map' ? 'below-map' : kind === 'cost' ? 'below-landed-cost' : 'below-minimum-margin';
        expect(result.issues).toEqual([expect.objectContaining({ code, sku, tierName: 'Bronze', baselineLine: 2, line: extraLines + 3,
          costLine: extraLines + 3 })]);
        expect(result.rows[0].tiers[0].unitPrice).toBe(cents(rawPrice));
        expect(result).toMatchObject({ canExport: false, buyerCsv: null, shopifyCsv: null, lineSheetHtml: null, internalCsv: null,
          custody: { buyerSha256: null, shopifySha256: null, lineSheetSha256: null, internalSha256: null } });
        expect(JSON.parse(result.auditJson).issues).toEqual(result.issues);
      },
    ), { seed: seed + 75, numRuns: 700 });
  }, 120_000);
});

describe('M25 Catalog and Barcode Hygiene adversarial cases', () => {
  it('tests 1,250 payloads across every GS1 length and rejects all nine mutations at every digit', () => {
    checkFuzz(fc.property(
      fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 13, maxLength: 13 }), fc.boolean(),
      (digits, forceLeadingZero) => {
        if (forceLeadingZero) digits = [0, ...digits.slice(1)];
        for (const length of [8, 12, 13, 14]) {
          const payload = digits.slice(0, length - 1);
          // Independent left-based weights, including the different GTIN-13 parity.
          const factors = length === 13 ? [1, 3] : [3, 1];
          const total = payload.reduce((sum, digit, index) => sum + digit * factors[index % 2], 0);
          const expected = String(Math.ceil(total / 10) * 10 - total);
          const original = payload.join('') + expected;
          expect(validateGtin(original)).toEqual({ valid: true, expectedCheckDigit: expected, suppliedCheckDigit: expected });
          for (let index = 0; index < original.length; index++) {
            for (const digit of '0123456789') {
              if (digit === original[index]) continue;
              const tampered = original.slice(0, index) + digit + original.slice(index + 1);
              if (validateGtin(tampered).valid) throw new Error('GS1 accepted tampered ' + tampered + ' at index ' + index);
            }
          }
        }
      },
    ), { seed: seed + 76, numRuns: 1_250 });
  }, 120_000);

  it('holds 650 cross-file SKU collisions using true multiline and blank-record source coordinates', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.nat({ max: 999_999 }), fc.nat({ max: 7 }), fc.nat({ max: 7 }),
      fc.constantFrom('exact', 'case', 'cleanup'), fc.boolean(),
      async (number, linesA, linesB, kind, optIn) => {
        const sku = 'ITEM-' + String(number).padStart(6, '0');
        const other = kind === 'exact' ? sku : kind === 'case' ? sku.toLowerCase() : ' ' + sku.toLowerCase() + '\u200b ';
        const input = (filename: string, suffix: string, lines: number, identity: string) => ({
          filename, platform: 'shopify' as const,
          bytes: csvBytes(['Handle', 'Title', 'SKU', 'Price', 'Barcodes', 'Description'], [
            ['lead-' + suffix, 'Lead', 'LEAD-' + suffix, '12', '', 'line "quoted"\n'.repeat(lines) + 'end'],
            [''],
            ['product-' + suffix, 'Product', identity, '1.20', '', ''],
          ]),
        });
        const result = await auditCatalogHygiene([input('one.csv', 'a', linesA, sku), input('two.csv', 'b', linesB, other)],
          { trimSkus: optIn, stripZeroWidth: optIn });
        expect(result.status).toBe('HOLD');
        expect(result.summary.duplicateSkus).toBe(2);
        expect(result.issues).toContainEqual(expect.objectContaining({
          code: 'duplicate-sku-' + kind, sourceIndex: 1, line: linesA + 4, related: [{ sourceIndex: 2, line: linesB + 4 }],
        }));
        expect(result.artifacts.catalogs).toEqual([]);
        expect(JSON.parse(new TextDecoder().decode(result.artifacts.auditJson.bytes)).custody.outputs.map(({ filename }: { filename: string }) => filename))
          .toEqual(['catalog-hygiene-issues.csv', 'catalog-hygiene-report.html']);
      },
    ), { seed: seed + 77, numRuns: 650 });
  }, 120_000);

  it('reparses 600 scoped native cleanups and restores the literal BOM, quotes and line-ending bytes', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.nat({ max: 999_999 }), fc.constantFrom('\n', '\r\n', '\r'), fc.constantFrom('utf8', 'utf8bom', 'utf16le', 'latin1'),
      fc.nat({ max: 6 }), fc.boolean(),
      async (number, separator, encoding, lineCount, finalSeparator) => {
        const sku = String(number).padStart(8, '0');
        const zeroWidth = encoding === 'latin1' ? '' : '\u200b';
        const originalBarcode = '012345678905';
        const dirty = originalBarcode.slice(0, 5) + zeroWidth + originalBarcode.slice(5);
        const comment = '"Café ""Shelf""' + separator.repeat(lineCount) + 'end"';
        const csv = 'Handle,Title,SKU,Price,Barcode,Description' + separator + separator +
          'shelf,Shelf," ' + sku + ' ",15.05,' + dirty + ',' + comment + (finalSeparator ? separator : '');
        const original = Buffer.concat([
          Buffer.from(encoding === 'utf8bom' ? [0xef, 0xbb, 0xbf] : encoding === 'utf16le' ? [0xff, 0xfe] : []),
          Buffer.from(csv, encoding === 'utf8bom' ? 'utf8' : encoding),
        ]);
        const result = await auditCatalogHygiene([{ filename: 'shop.csv', platform: 'shopify', bytes: original }],
          { trimSkus: true, stripZeroWidth: true });
        expect(result.status, JSON.stringify(result.issues)).toBe('READY');
        const [{ cleanedCsv, rollbackCsv }] = result.artifacts.catalogs;
        expect(Buffer.from(rollbackCsv.bytes).equals(original)).toBe(true);
        const matrix = (payload: Uint8Array) => parseCsv(decodeCsv(payload).text).records.map(record => record.cells);
        const expected = matrix(original);
        expected[2][2] = sku;
        expected[2][4] = originalBarcode;
        expect(matrix(cleanedCsv.bytes)).toEqual(expected);
        expect(result.summary).toMatchObject({ safeTrimFixes: 1, safeZeroWidthFixes: zeroWidth ? 1 : 0 });
      },
    ), { seed: seed + 78, numRuns: 600 });
  }, 120_000);
});

describe('M26 deterministic payout reconciliation adversaries', () => {
  type Transaction = { currency: string; cents: bigint; day: number };
  const day = (value: number) => `2026-11-${String(value + 1).padStart(2, '0')}`;
  const sample = (payouts: Transaction[], bank: Transaction[], maxLagDays: number) => reconcilePayouts({
    maxLagDays,
    payouts: { filename: 'payouts.csv', bytes: csvBytes(['Payout ID', 'Date', 'Net', 'Currency'],
      payouts.map((row, index) => [String(index).padStart(4, '0'), day(row.day), cents(row.cents), row.currency])) },
    bank: { filename: 'bank.csv', bytes: csvBytes(['Date', 'Description', 'Amount', 'Currency'],
      bank.map((row, index) => [day(row.day), index % 3 === 0 ? 'Line one\r\nLine two' : 'Deposit', cents(row.cents), row.currency])) },
  });
  const currency = fc.constantFrom('USD', 'EUR', 'GBP');
  const exactAmounts = fc.constantFrom(1n, 50n, 51n, 25_000n, 25_001n, 300_000n, 306_000n, 9_007_199_254_740_993n);
  const payouts = fc.array(fc.record({ currency, cents: exactAmounts, day: fc.integer({ min: 0, max: 8 }) }), { maxLength: 12 });
  const bank = fc.array(fc.record({ currency, cents: fc.oneof(exactAmounts, exactAmounts.map(amount => -amount), fc.constant(0n)),
    day: fc.integer({ min: 0, max: 20 }) }), { maxLength: 16 });

  it('checks 1,500 independent exact-edge, cent conservation, and near-candidate models with physical lines', async () => {
    await checkAsyncFuzz(fc.asyncProperty(payouts, bank, fc.integer({ min: 0, max: 10 }), async (payouts, bank, lag) => {
      const result = await sample(payouts, bank, lag);
      let bankLine = 2;
      const payoutRows = payouts.map((row, index) => ({ ...row, line: index + 2 }));
      const deposits = bank.map((row, index) => {
        const line = bankLine;
        bankLine += index % 3 === 0 ? 2 : 1;
        return { ...row, line };
      }).filter(row => row.cents > 0n);
      const eligible = (p: Transaction, b: Transaction) => p.currency === b.currency && b.day >= p.day && b.day <= p.day + lag;
      const edges = payoutRows.flatMap(p => deposits.flatMap(b => p.cents === b.cents && eligible(p, b) ? [{ p, b }] : []));
      const isIsolated = ({ p, b }: typeof edges[number]) =>
        edges.filter(edge => edge.p.line === p.line).length === 1 && edges.filter(edge => edge.b.line === b.line).length === 1;
      const isolated = edges.filter(isIsolated);
      const ambiguous = edges.filter(edge => !isIsolated(edge));
      const unmatchedPayouts = payoutRows.filter(p => !edges.some(edge => edge.p.line === p.line));
      const unmatchedDeposits = deposits.filter(b => !edges.some(edge => edge.b.line === b.line));
      expect(result.pairs.map(({ payoutLine, bankLine, currency, amountCents, lagDays }) => [payoutLine, bankLine, currency, amountCents, lagDays]))
        .toEqual(isolated.map(({ p, b }) => [p.line, b.line, p.currency, p.cents.toString(), b.day - p.day]));
      expect(new Set(result.pairs.map(pair => pair.bankLine)).size).toBe(result.pairs.length);
      const tied = result.exceptions.filter(issue => issue.code === 'AMBIGUOUS_TIE');
      expect(new Set(tied.flatMap(issue => issue.payoutLines))).toEqual(new Set(ambiguous.map(edge => edge.p.line)));
      expect(new Set(tied.flatMap(issue => issue.bankLines))).toEqual(new Set(ambiguous.map(edge => edge.b.line)));
      for (const tie of tied) for (const group of tie.candidateSets!) {
        for (const line of group.payoutLines) {
          expect(new Set(group.bankLines)).toEqual(new Set(ambiguous.filter(edge => edge.p.line === line).map(edge => edge.b.line)));
        }
      }
      const near = unmatchedPayouts.flatMap(p => unmatchedDeposits.flatMap(b => {
        const delta = b.cents - p.cents;
        const magnitude = delta < 0n ? -delta : delta;
        return eligible(p, b) && delta !== 0n && (magnitude <= 2500n || magnitude * 100n <= p.cents * 2n)
          ? [[p.line, b.line, delta.toString()]] : [];
      }));
      const byLines = (a: [number, number, string], b: [number, number, string]) => a[0] - b[0] || a[1] - b[1];
      expect(result.exceptions.filter(item => item.code === 'UNMATCHED_NEAR_AMOUNT')
        .flatMap(item => item.payoutLines.flatMap(p => item.bankLines.map(b => [p, b, item.deltaCents!] as const)))
        .map(([p, b, delta]): [number, number, string] => [p, b, delta]).sort(byLines)).toEqual(near);
      const sum = (rows: Transaction[], currency: string) =>
        rows.filter(row => row.currency === currency).reduce((total, row) => total + row.cents, 0n);
      const matchedPayouts = isolated.map(edge => edge.p);
      const matchedBank = isolated.map(edge => edge.b);
      const ambiguousPayouts = payoutRows.filter(p => ambiguous.some(edge => edge.p.line === p.line));
      const ambiguousBank = deposits.filter(b => ambiguous.some(edge => edge.b.line === b.line));
      expect(result.summary.byCurrency).toEqual([...new Set([...payoutRows, ...deposits].map(row => row.currency))].map(currency => ({
        currency, totalPayoutCents: sum(payoutRows, currency).toString(), totalBankInflowCents: sum(deposits, currency).toString(),
        matchedPayoutCents: sum(matchedPayouts, currency).toString(), matchedBankCents: sum(matchedBank, currency).toString(),
        unmatchedPayoutCents: sum(unmatchedPayouts, currency).toString(), unmatchedBankCents: sum(unmatchedDeposits, currency).toString(),
        ambiguousPayoutCents: sum(ambiguousPayouts, currency).toString(), ambiguousBankCents: sum(ambiguousBank, currency).toString(),
      })));
      for (const totals of result.summary.byCurrency) {
        expect(BigInt(totals.totalPayoutCents)).toBe(BigInt(totals.matchedPayoutCents) + BigInt(totals.unmatchedPayoutCents) + BigInt(totals.ambiguousPayoutCents));
        expect(BigInt(totals.totalBankInflowCents)).toBe(BigInt(totals.matchedBankCents) + BigInt(totals.unmatchedBankCents) + BigInt(totals.ambiguousBankCents));
      }
    }), { seed: seed + 2601, numRuns: 1500 });
  }, 120_000);

  it('checks 1,000 single-cent tamper cases through both bank and payout accounting', async () => {
    await checkAsyncFuzz(fc.asyncProperty(fc.bigInt({ min: 2n, max: 10n ** 20n }), currency,
      fc.constantFrom(-1n, 1n), fc.integer({ min: 0, max: 10 }), async (amount, currency, delta, lag) => {
        const result = await sample([{ currency, cents: amount, day: 0 }], [
          { currency, cents: amount + delta, day: lag },
          { currency: currency === 'USD' ? 'EUR' : 'USD', cents: amount, day: lag },
        ], lag);
        expect(result.status).toBe('HOLD');
        expect(result.pairs).toEqual([]);
        expect(result.exceptions.filter(issue => issue.code === 'UNMATCHED_NEAR_AMOUNT')).toEqual([
          expect.objectContaining({ currency, payoutLines: [2], bankLines: [2], deltaCents: delta.toString(), lagDays: lag }),
        ]);
        const contradicted = await reconcilePayouts({
          maxLagDays: lag,
          payouts: { filename: 'payouts.csv', bytes: csvBytes(['Payout ID', 'Date', 'Net', 'Gross', 'Fees', 'Currency'],
            [['0001', day(0), cents(amount + delta), cents(amount + 1n), '0.01', currency]]) },
          bank: { filename: 'bank.csv', bytes: csvBytes(['Date', 'Description', 'Amount', 'Currency'],
            [[day(lag), 'Transfer', cents(amount + delta), currency]]) },
        });
        expect(contradicted.pairs).toEqual([]);
        expect(contradicted.summary.byCurrency[0].unmatchedPayoutCents).toBe((amount + delta).toString());
        expect(contradicted.exceptions[0]).toMatchObject({
          code: 'PAYOUT_TOTAL_MISMATCH', payoutLines: [2], expectedCents: amount.toString(),
          actualCents: (amount + delta).toString(), deltaCents: delta.toString(),
        });
      }), { seed: seed + 2602, numRuns: 1000 });
  }, 120_000);
});

describe('M27 landed-cost adversarial allocation', () => {
  const headers = ['SKU', 'Quantity', 'FOB Unit Cost', 'Unit Weight Kg', 'Unit Volume CBM', 'Duty Rate %', 'Description'];
  const make = (rows: string[][]) => ({ name: 'shipment.csv', bytes: csvBytes(headers, rows) });
  const line = fc.record({
    quantity: fc.bigInt({ min: 1n, max: 50_000n }),
    fob: fc.bigInt({ min: 1n, max: 10_000_000_000n }),
    weight: fc.bigInt({ min: 1n, max: 400n }),
    volume: fc.bigInt({ min: 1n, max: 100n }),
    rate: fc.bigInt({ min: 0n, max: 20_000n }),
  });
  const prime = fc.constantFrom(2n, 3n, 7n, 11n, 101n, 100_003n, 2_305_843_009_213_693_951n);
  const add = (values: bigint[]) => values.reduce((sum, value) => sum + value, 0n);
  const sku = (index: number) => String(index).padStart(5, '0');

  it.each(allocationMethods)('checks floor-or-ceiling quotas, remainder rank, physical ties and exact totals for %s', async method => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.array(line, { minLength: 2, maxLength: 8 }), fc.tuple(prime, prime, prime, prime), fc.boolean(),
      async (items, pools, cif) => {
        const [freightCents, insuranceCents, handlingCents, otherChargesCents] = pools;
        const charges = { freightCents, insuranceCents, handlingCents, otherChargesCents };
        const source = make(items.map(({ quantity, fob, weight, volume, rate }, index) => [
          sku(items.length - index), String(quantity), cents(fob), cents(weight), '0.' + String(volume).padStart(3, '0'), cents(rate), '',
        ]));
        const result = await allocateLandedCost({ source, options: { ...charges, currency: 'USD', method, dutyBase: cif ? 'CIF' : 'FOB' } });
        if (result.status !== 'ready') throw new Error(result.files.audit);
        const { rows, totals, proof } = result;
        const weight = items.map(item => item.quantity * (method === 'by-value' ? item.fob
          : method === 'by-weight' ? item.weight : method === 'by-cbm' ? item.volume : 1n));
        const totalWeight = add(weight);
        for (const [bucket, pool] of Object.entries(charges) as [keyof typeof charges, bigint][]) {
          expect(add(rows.map(row => row[bucket]))).toBe(pool);
          expect(proof[bucket]).toEqual({ expected: pool, allocated: pool, drift: 0n });
          const wins: { remainder: bigint; line: number }[] = [];
          const losses: typeof wins = [];
          rows.forEach((row, index) => {
            const scaled = pool * weight[index];
            const remainder = scaled % totalWeight;
            const increment = row[bucket] - scaled / totalWeight;
            expect(increment === 0n || increment === 1n && remainder > 0n).toBe(true);
            (increment === 1n ? wins : losses).push({ remainder, line: row.line });
          });
          for (const win of wins) for (const loss of losses) {
            expect(win.remainder > loss.remainder || win.remainder === loss.remainder && win.line < loss.line).toBe(true);
          }
        }
        expect(totals.fobCents).toBe(add(items.map(item => item.quantity * item.fob)));
        expect(totals.dutyCents).toBe(add(rows.map(row => row.dutyCents)));
        const expected = totals.fobCents + add(pools) + totals.dutyCents;
        expect(add(rows.map(row => row.landedExtendedCents))).toBe(expected);
        expect(proof.landedExtendedCents).toEqual({ expected, allocated: expected, drift: 0n });
      }), { seed: seed + 2700 + allocationMethods.indexOf(method), numRuns: 425 });
  }, 120_000);

  it('withholds artifacts for a missing, zero, negative or malformed required physical driver', async () => {
    await checkAsyncFuzz(fc.asyncProperty(fc.array(line, { minLength: 2, maxLength: 8 }), fc.nat(), fc.boolean(),
      fc.constantFrom('', '0', '0.0000', '-3.525', '5e-4', 'one'),
      async (items, index, byWeight, invalid) => {
        const bad = index % items.length;
        const source = make(items.map(({ quantity, fob, weight, volume, rate }, row) => [
          sku(row), String(quantity), cents(fob), bad === row && byWeight ? invalid : cents(weight),
          bad === row && !byWeight ? invalid : cents(volume), cents(rate), '',
        ]));
        const result = await allocateLandedCost({ source, options: { currency: 'USD', dutyBase: 'FOB',
          method: byWeight ? 'by-weight' : 'by-cbm', freightCents: 83n, insuranceCents: 127n, handlingCents: 167n } });
        expect(result.status).toBe('blocked');
        expect(Object.keys(result.files)).toEqual(['audit']);
        expect(result.issues).toMatchObject([{ code: byWeight ? 'invalid-unit-weight' : 'invalid-unit-cbm', sku: sku(bad), line: bad + 2, value: invalid }]);
      }), { seed: seed + 2704, numRuns: 400 });
  }, 120_000);

  it('preserves zero-padded SKUs and neutralizes formula and XSS payloads in emitted bytes', async () => {
    await checkAsyncFuzz(fc.asyncProperty(line, fc.integer({ min: 0, max: 9_999 }),
      fc.string({ unit: fc.constantFrom('"', "'", '&', '\r\n', ',', 'رحلة', '-', '0', 'x'), maxLength: 35 }),
      async (item, id, text) => {
        const exactSku = sku(id);
        const dangerous = '=HYPERLINK("https://outside.invalid") <script>' + text + '</script>';
        const source = make([[exactSku, String(item.quantity), cents(item.fob), cents(item.weight), cents(item.volume), cents(item.rate), dangerous]]);
        const result = await allocateLandedCost({ source, options: { currency: 'USD', dutyBase: 'CIF', method: 'by-cbm',
          freightCents: 101n, insuranceCents: 19n, handlingCents: 13n } });
        if (result.status !== 'ready') throw new Error(result.files.audit);
        const [{ cells: columns }, { cells: exported }] = parseCsv(result.files.csv).records;
        expect(exported[columns.indexOf('SKU')]).toBe(exactSku);
        expect(exported[columns.indexOf('Description')]).toBe("'" + dangerous);
        expect(result.files.html).toContain('&lt;script&gt;');
        expect(result.files.html).not.toMatch(/<script|https?:|\/\/|\b(?:src|href)=/i);
        expect(result.files.html).toContain("script-src 'none'; connect-src 'none'");
      }), { seed: seed + 2705, numRuns: 400 });
  }, 120_000);
});

describe('M28 deterministic stock transfer replay', () => {
  const stock = fc.record({
    available: fc.nat({ max: 200 }), committed: fc.nat({ max: 40 }), unavailable: fc.nat({ max: 30 }),
    reserve: fc.nat({ max: 60 }), target: fc.nat({ max: 140 }), pack: fc.integer({ min: 1, max: 7 }), minimum: fc.integer({ min: 1, max: 14 }),
  });
  const locations = ['A', 'C', 'Z', 'a', 'x', 'é', '湾', '🚚'];
  const headers = ['Handle', 'Title', 'SKU', 'Option1 Value', 'Location', 'Available', 'On hand (current)', 'Committed', 'Unavailable', 'Bin'];
  const rulesHeaders = ['SKU', 'Location', 'Safety Reserve', 'Target Stock', 'Case Pack', 'Min Transfer Qty'];
  const quantities = (bytes: Uint8Array) => parseCsv(decodeCsv(bytes).text).records.map(({ cells }) => cells);
  const baseline = (fields: string[], rows: string[][]) => ({ filename: 'stock.csv', bytes: csvBytes(fields, rows) });
  const rules = (rows: string[][]) => ({ filename: 'rules.csv', bytes: csvBytes(rulesHeaders, rows) });

  it('replays 2,100 deterministic exact warehouse allocations with reserve, case-pack and unmet-deficit oracles', async () => {
    const coveredCounts = new Set<number>();
    await checkAsyncFuzz(fc.asyncProperty(fc.array(fc.tuple(stock, stock), { minLength: 2, maxLength: 8 }),
      fc.boolean(), fc.boolean(), fc.boolean(), async (warehouse, derived, overridePriority, reverseRows) => {
        coveredCounts.add(warehouse.length);
        const modeled = ['00001', '00002'].map((sku, product) => warehouse.map((pair, index) => ({
          ...pair[product], sku, location: locations[index], index,
          ...(product === 0 && index === 0 ? { available: 200, reserve: 11, target: 10, pack: 2, minimum: 1 } : {}),
          ...(product === 0 && index === 1 ? { available: 0, target: 90, pack: 3, minimum: 1 } : {}),
        })));
        const order = overridePriority ? locations.slice(0, warehouse.length).reverse() : undefined;
        const all = modeled.flat();
        const records = (reverseRows ? all.slice().reverse() : all).map(row => [
          'item-' + row.sku, 'Inventory\r\nitem ' + row.sku, row.sku, 'Default Title', row.location,
          String(row.available), String(row.available + row.committed + row.unavailable).padStart(6, '0'),
          String(row.committed), String(row.unavailable), 'R-' + row.index,
        ]);
        const selectedHeaders = headers.slice();
        if (derived) {
          selectedHeaders.splice(5, 1);
          records.forEach(row => row.splice(5, 1));
        }
        const result = await buildStockTransfer(baseline(selectedHeaders, records),
          rules(all.map(row => [row.sku, row.location, String(row.reserve), String(row.target), String(row.pack), String(row.minimum)])),
          { donorPriority: order });
        if (result.status !== 'ready') throw new Error(result.auditJson);

        const expectedTransfers: [string, string, string, bigint][] = [];
        const expectedUnmet: [string, string, bigint][] = [];
        for (const rows of modeled) {
          for (const to of rows) {
            while (to.available < to.target) {
              const feasible = rows.flatMap(from => {
                const surplus = from.available - Math.max(from.target, from.reserve);
                if (from === to || surplus <= 0) return [];
                const minimum = Math.max(from.minimum, to.minimum);
                for (let units = Math.min(surplus, to.target - to.available); units >= minimum; units--) {
                  if (units % from.pack === 0 && units % to.pack === 0) return [{ from, units, surplus }];
                }
                return [];
              }).sort((a, b) => overridePriority ? b.from.index - a.from.index : b.surplus - a.surplus || a.from.index - b.from.index);
              if (!feasible.length) break;
              const [{ from, units }] = feasible;
              expectedTransfers.push([from.sku, from.location, to.location, BigInt(units)]);
              from.available -= units;
              to.available += units;
              expect(from.available).toBeGreaterThanOrEqual(from.reserve);
              expect(to.available).toBeLessThanOrEqual(to.target);
            }
            if (to.available < to.target) expectedUnmet.push([to.sku, to.location, BigInt(to.target - to.available)]);
          }
        }
        expect(result.transfers.map(row => [row.sku, row.fromLocation, row.toLocation, row.quantity])).toEqual(expectedTransfers);
        expect(result.unmetDeficits.map(row => [row.sku, row.location, row.quantity])).toEqual(expectedUnmet);
        const matrix = records.map(row => row.slice());
        const current = selectedHeaders.indexOf('On hand (current)');
        const apply = (bytes: Uint8Array) => {
          const [columns, ...changes] = quantities(bytes);
          expect(columns).toEqual(['Handle', 'Title', 'SKU', 'Option1 Value', 'Location', 'On hand (current)', 'On hand (new)']);
          for (const row of changes) {
            const before = matrix.find(record => record[0] === row[0] && record[3] === row[3] && record[4] === row[4])!;
            expect(before.slice(0, 5)).toEqual(row.slice(0, 5));
            expect(before[current]).toBe(row[5]);
            before[current] = row[6];
          }
        };
        apply(result.updateCsv!);
        for (const [index, row] of matrix.entries()) {
          const expected = all.find(location => location.sku === row[2] && location.location === row[4])!;
          expect(BigInt(row[current])).toBe(BigInt(expected.available + expected.committed + expected.unavailable));
          expect(row.filter((_, column) => column !== current)).toEqual(records[index].filter((_, column) => column !== current));
        }
        for (const { sku, before, after, drift } of result.conservation) {
          const total = (rows: string[][]) => rows.filter(row => row[2] === sku).reduce((sum, row) => sum + BigInt(row[current]), 0n);
          expect([before, after, drift]).toEqual([total(records), total(matrix), 0n]);
          expect(before).toBe(after);
        }
        apply(result.rollbackCsv!);
        expect(matrix).toEqual(records);
      }), { seed: seed + 2800, numRuns: 2100 });
    expect([...coveredCounts].sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6, 7, 8]);
  }, 120_000);

  it('holds 450 adverse snapshots, rule and selection cases with exact physical evidence and no output digests', async () => {
    await checkAsyncFuzz(fc.asyncProperty(fc.integer({ min: 2, max: 8 }), fc.nat(), fc.nat({ max: 100 }),
      fc.constantFrom('negative', 'fractional', 'contradiction', 'pack', 'min', 'duplicate', 'unknown-rule', 'unknown-selection'),
      async (count, index, available, fault) => {
        const bad = index % count;
        const rows = locations.slice(0, count).map(location => ['item', 'Item', '00001', 'Default Title', location,
          String(available), String(available + 5), '3', '2', 'B-00']);
        const ruleRows = locations.slice(0, count).map(location => ['00001', location, '2', '10', '1', '1']);
        let code: string;
        if (fault === 'negative') { rows[bad][5] = '-1'; code = 'invalid-inventory-state'; }
        else if (fault === 'fractional') { rows[bad][6] = '1.1'; code = 'invalid-on-hand'; }
        else if (fault === 'contradiction') { rows[bad][6] = String(available + 6); code = 'contradictory-inventory-states'; }
        else if (fault === 'pack') { ruleRows[bad][4] = '0'; code = 'invalid-case-pack'; }
        else if (fault === 'min') { ruleRows[bad][5] = '0'; code = 'invalid-min-transfer-qty'; }
        else if (fault === 'duplicate') { rows.push(rows[bad].slice()); code = 'duplicate-baseline-sku-location'; }
        else if (fault === 'unknown-rule') { ruleRows[bad][1] = 'absent'; code = 'unknown-rules-sku-location'; }
        else code = 'unknown-location';
        const result = await buildStockTransfer(baseline(headers, rows), rules(ruleRows),
          fault === 'unknown-selection' ? { donorLocations: ['absent'] } : undefined);
        expect(result.status).toBe('blocked');
        expect(result.issues.find(issue => issue.code === code)).toMatchObject({
          code, ...(fault === 'unknown-selection' ? { location: 'absent' } : { line: bad + 2 }),
        });
        expect([result.pickListCsv, result.updateCsv, result.rollbackCsv, result.slipHtml]).toEqual([null, null, null, null]);
        expect(result.custody.outputs).toEqual([]);
      }), { seed: seed + 2801, numRuns: 450 });
  }, 120_000);
});

describe('M29 deterministic RMA refund and restock adversaries', () => {
  const ordersFile = (rows: string[][]) => ({ filename: 'orders.csv', bytes: csvBytes(
    ['Order ID', 'SKU', 'Qty Sold', 'Paid Gross', 'Currency'], rows,
  ) });
  const inspectionFile = (rows: string[][]) => ({ filename: 'inspection.csv', bytes: csvBytes(
    ['RMA ID', 'Order ID', 'SKU', 'Returned Qty', 'Grade'], rows,
  ) });
  const refundsFile = (rows: string[][]) => ({ filename: 'refunds.csv', bytes: csvBytes(
    ['Refund ID', 'RMA ID', 'Order ID', 'Refund Amount', 'Restocking Fee', 'Currency'], rows,
  ) });
  const rowsFrom = (csv: Uint8Array) => parseCsv(decodeCsv(csv).text).records.slice(1).map(row => row.cells);
  const units = fc.bigInt({ min: 1n, max: 99_999_999_999_999_999n });
  const payment = fc.bigInt({ min: 2n, max: 99_999_999_999_999_999_999_999n });
  const hold = (result: Awaited<ReturnType<typeof reconcileRma>>) => {
    expect(result.status).toBe('blocked');
    expect([result.files.refundLedger, result.files.restockDelta, result.files.writeoffLedger, result.files.html])
      .toEqual([null, null, null, null]);
    expect(JSON.parse(result.files.audit).custody.outputs).toEqual({});
  };

  it('preserves currency, grades and leading-zero SKUs in 1,000 exported CSV replays', async () => {
    const sample = fc.record({ paid: payment, shelf: units, damage: units, quarantine: units });
    await checkAsyncFuzz(fc.asyncProperty(fc.tuple(sample, sample, sample), async samples => {
      const currencies = ['AED', 'EUR', 'USD'];
      const groups = samples.map((value, index) => ({ ...value, currency: currencies[index], orderId: '00' + index,
        sku: '000' + index, secondSku: '001' + index, rma: 'R' + index }));
      const orders = ordersFile(groups.flatMap(({ orderId, sku, secondSku, paid, shelf, damage, quarantine, currency }) => [
        [orderId, sku, String(shelf + damage), cents(paid), currency],
        [orderId, secondSku, String(quarantine), cents(paid), currency],
      ]));
      const inspection = inspectionFile(groups.flatMap(({ orderId, sku, secondSku, rma, shelf, damage, quarantine }) => [
        [rma + 'D', orderId, sku, String(damage), 'damaged'],
        [rma + 'Q', orderId, secondSku, String(quarantine), 'quarantined'],
        [rma + 'R', orderId, sku, String(shelf), 'resellable'],
      ]));
      const refunds = refundsFile(groups.flatMap(({ orderId, rma, currency, paid }) => [
        [rma + '-1', rma + 'D', orderId, cents(paid / 2n), cents(paid / 8n), currency],
        [rma + '-2', rma + 'D', '', cents(paid / 3n), cents(paid / 9n), currency],
      ]));
      const result = await reconcileRma({ orders, inspection, refunds });
      if (result.status !== 'ready') throw new Error(result.files.audit);
      expect(rowsFrom(result.files.restockDelta).map(([rma, , sku, qty]) => [rma, sku, qty]))
        .toEqual(groups.map(({ rma, sku, shelf }) => [rma + 'R', sku, String(shelf)]));
      expect(rowsFrom(result.files.writeoffLedger).map(([rma, , sku, qty, grade]) => [rma, sku, qty, grade]))
        .toEqual(groups.flatMap(({ rma, sku, secondSku, damage, quarantine }) => [
          [rma + 'D', sku, String(damage), 'damaged'], [rma + 'Q', secondSku, String(quarantine), 'quarantined'],
        ]));
      expect(rowsFrom(result.files.refundLedger).map(row => row.slice(3, 8))).toEqual(groups.map(({ currency, paid }) => {
        const gross = paid / 2n + paid / 3n;
        const fee = paid / 8n + paid / 9n;
        return ['damaged', currency, cents(gross), cents(fee), cents(gross - fee)];
      }));
      expect(result.summary.byCurrency).toEqual(groups.map(({ paid, currency }) => {
        const gross = paid / 2n + paid / 3n;
        const fee = paid / 8n + paid / 9n;
        return { currency, paidGrossCents: String(paid), refundGrossCents: String(gross),
          restockingFeeCents: String(fee), netRefundCents: String(gross - fee) };
      }));
    }), { seed: seed + 2900, numRuns: 1_000 });
  }, 120_000);

  it('accepts the paid-gross boundary and holds an extra cent in 900 partial-refund sequences', async () => {
    await checkAsyncFuzz(fc.asyncProperty(payment, units, fc.constantFrom('USD', 'AED', 'EUR', 'GBP'), async (paid, qty, currency) => {
      const orders = ordersFile([
        ['0001', '0011', String(qty), cents(paid), currency], ['0001', '0022', String(qty), cents(paid), currency],
      ]);
      const inspection = inspectionFile([
        ['R01', '0001', '0011', String(qty), 'resellable'], ['R02', '0001', '0022', String(qty), 'quarantined'],
      ]);
      const first = paid / 3n;
      const replay = (extra: bigint) => reconcileRma({
        orders, inspection, refunds: refundsFile([
          ['P01', 'R01', '', cents(first), '0', currency], ['P02', 'R02', '0001', cents(paid - first + extra), '0.02', currency],
        ]),
      });
      const valid = await replay(0n);
      expect(valid.status).toBe('ready');
      expect(valid.summary.byCurrency).toEqual([{
        currency, paidGrossCents: String(paid), refundGrossCents: String(paid), restockingFeeCents: '2', netRefundCents: String(paid - 2n),
      }]);
      const excess = await replay(1n);
      hold(excess);
      expect(excess.issues).toEqual([expect.objectContaining({
        code: 'over-refund', orderId: '0001', currency, line: 3, ordersLines: [2, 3], refundLines: [2, 3],
        expectedCents: String(paid), actualCents: String(paid + 1n), deltaCents: '1',
      })]);
    }), { seed: seed + 2901, numRuns: 900 });
  }, 120_000);

  it('holds duplicate refund IDs across currencies and grade-mixed over-returns in 600 cases', async () => {
    await checkAsyncFuzz(fc.asyncProperty(payment, units, async (paid, qty) => {
      const orders = ordersFile([
        ['O1', '001', String(qty), cents(paid), 'USD'], ['O2', '001', String(qty), cents(paid), 'EUR'],
      ]);
      const inspectionRows = [['R1', 'O1', '001', String(qty), 'resellable'], ['R2', 'O2', '001', String(qty), 'quarantined']];
      const duplicate = await reconcileRma({
        orders, inspection: inspectionFile(inspectionRows), refunds: refundsFile([
          ['P0', 'R1', 'O1', cents(paid), '0', 'USD'], ['P0', 'R2', 'O2', cents(paid), '0', 'EUR'],
        ]),
      });
      hold(duplicate);
      expect(duplicate.issues).toEqual([expect.objectContaining({ code: 'duplicate-refund-id', source: 'refunds', line: 2, lines: [2, 3] })]);
      const excess = await reconcileRma({
        orders, inspection: inspectionFile([...inspectionRows, ['R3', 'O1', '001', '1', 'damaged']]),
      });
      hold(excess);
      expect(excess.issues).toEqual([expect.objectContaining({
        code: 'over-return', source: 'inspection', line: 4, ordersLines: [2], inspectionLines: [2, 4],
        soldQty: String(qty), returnedQty: String(qty + 1n),
      })]);
    }), { seed: seed + 2902, numRuns: 600 });
  }, 120_000);
});

describe('M30 deterministic VAT and sequence adversaries', () => {
  const encode = (rows: string[][]) => serializeCsv(vatLedgerHeaders, rows, 'vat-audit');
  const vat = (text: string, options: Partial<VatInput> = {}) =>
    auditVat({ ledger: { filename: 'invoices.csv', bytes: bytes(text) }, schedule: { preset: 'demo' }, ...options });
  const invoice = (id: string, date: string) => [id, date, 'invoice', 'UK', 'STANDARD', 'GBP', '100', '20', '120'];

  it('identifies exact prefixes, numeric aliases and inversions at original physical lines', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.integer({ min: 1, max: 9000 }), fc.integer({ min: 1, max: 95 }), fc.boolean(), fc.boolean(), fc.nat({ max: 3 }),
      fc.constantFrom('clean', 'gap', 'duplicate', 'alias', 'inversion', 'gap-and-inversion'),
      async (start, missing, allowSequenceGaps, reversed, blanks, mutation) => {
        const digits = (n: number) => String(n).padStart(5, '0');
        const hasGap = mutation === 'gap' || mutation === 'gap-and-inversion';
        const inversion = mutation === 'inversion' || mutation === 'gap-and-inversion';
        const duplicate = mutation === 'duplicate' || mutation === 'alias';
        const second = mutation === 'duplicate' ? digits(start) : mutation === 'alias' ? String(start) : digits(start + 1 + (hasGap ? missing : 0));
        const first = invoice('INV-' + digits(start), '2026-10-02');
        const higher = invoice('INV-' + second, inversion ? '2026-10-01' : '2026-10-03');
        const other = invoice('OTHER, "quoted"\r\n\nprefix-' + digits(start), '2026-10-04');
        const text = encode(reversed ? [higher, other, first] : [first, other, higher]).replace('\r\n', '\r\n'.repeat(1 + blanks));
        const result = await vat(text, { allowSequenceGaps });
        expect(result.status).toBe(inversion || duplicate || (hasGap && !allowSequenceGaps) ? 'blocked' : 'ready');
        expect(result.summary.sequence).toEqual({ seriesCount: 2, gapCount: Number(hasGap), missingCount: hasGap ? String(missing) : '0',
          duplicateCount: Number(duplicate), inversionCount: Number(inversion) });
        const lines = (reversed ? [6, 2] : [2, 6]).map(line => line + blanks);
        if (hasGap) expect(result.issues.find(issue => issue.code === 'sequence-gap')).toMatchObject({
          lines, severity: allowSequenceGaps ? 'accepted' : 'hold',
          range: { count: String(missing), missingNumbers: Array.from({ length: missing }, (_, i) => 'INV-' + digits(start + 1 + i)) },
        });
        if (inversion) expect(result.issues.find(issue => issue.code === 'date-inversion')).toMatchObject({ lines });
        if (duplicate) expect(result.issues[0]).toMatchObject({
          code: mutation === 'alias' ? 'duplicate-sequence-slot' : 'duplicate-invoice-number', pairs: [[blanks + 2, blanks + 6]],
        });
        if (result.status === 'ready') expect(parseCsv(strFromU8(result.files.register)).records.slice(1).map(record => record.cells[9]))
          .toEqual([2, 3, 6].map(line => String(line + blanks)));
      },
    ), { seed: seed + 3000, numRuns: 1_000 });
  }, 120_000);

  it('matches an independent nearest-even reference across signed amounts, presets and isolated currencies', async () => {
    const rates = [
      ['uk', 'UK', 'STANDARD', 2000, 'GBP'], ['uk', 'UK', 'REDUCED', 500, 'GBP'], ['uk', 'UK', 'ZERO', 0, 'GBP'],
      ['uae', 'UAE', 'STANDARD', 500, 'AED'], ['ksa', 'KSA', 'STANDARD', 1500, 'SAR'],
      ['au', 'AU', 'STANDARD', 1000, 'AUD'], ['eu-france', 'FR', 'REDUCED', 1000, 'EUR'],
    ] as const;
    await checkAsyncFuzz(fc.asyncProperty(
      fc.constantFrom(...rates), fc.bigInt({ min: 0n, max: 10n ** 30n }), fc.nat({ max: 39 }), fc.boolean(),
      async ([preset, jurisdiction, taxCode, bps, currency], amount, residue, credit) => {
        const magnitude = amount * 40n + BigInt(residue);
        const sign = credit ? -1n : 1n;
        const net = magnitude * sign;
        const product = magnitude * BigInt(bps);
        const lower = product / 10_000n;
        const upper = lower + 1n;
        const midpoint = (lower + upper) * 10_000n;
        const tax = (product * 2n < midpoint || (product * 2n === midpoint && lower % 2n === 0n) ? lower : upper) * sign;
        const line = (id: string, code: string) => [id, '2000-02-29', credit ? 'credit-note' : 'invoice',
          jurisdiction, taxCode, code, cents(net), cents(tax), cents(net + tax)];
        const result = await vat(encode([line('0005', currency), line('0006', 'USD')]), { schedule: { preset } });
        expect(result.status, result.files.audit).toBe('ready');
        expect(result.summary.buckets.map(bucket => [bucket.currency, bucket.netCents, bucket.taxCents, bucket.grossCents]))
          .toEqual([currency, 'USD'].sort().map(code => [code, String(net), String(tax), String(net + tax)]));
        expect(JSON.parse(result.files.audit).rows.map((row: { expectedTaxCents: string }) => row.expectedTaxCents))
          .toEqual([String(tax), String(tax)]);
      },
    ), { seed: seed + 3001, numRuns: 1_000 });
  }, 120_000);

  it('keeps both overrides from bypassing identity, signs, unknown rates and larger tax differences', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.bigInt({ min: 1n, max: 10n ** 30n }), fc.boolean(), fc.boolean(), fc.boolean(),
      fc.constantFrom('one-cent', 'unbalanced', 'sign-flipped', 'unknown', 'two-cents'),
      async (dollars, credit, allowOneCentTolerance, zeroRate, error) => {
        const sign = credit ? -1n : 1n;
        const net = dollars * 100n * sign;
        const expected = zeroRate ? 0n : dollars * 5n * sign;
        const tax = expected + (error === 'one-cent' ? sign : error === 'two-cents' ? sign * 2n : 0n);
        const gross = net + tax + (error === 'unbalanced' ? sign : 0n);
        const direction = error === 'sign-flipped' ? -1n : 1n;
        const input = encode([['P-0001', '2026-01-01', credit ? 'credit-note' : 'invoice', 'UAE',
          error === 'unknown' ? 'standard' : zeroRate ? 'ZERO' : 'STANDARD', 'AED',
          cents(net * direction), cents(tax * direction), cents(gross * direction)]]);
        const result = await vat(input, { schedule: { preset: 'uae' }, allowSequenceGaps: true, allowOneCentTolerance });
        const code = error === 'unbalanced' ? 'unbalanced-amounts' : error === 'sign-flipped' ? 'document-sign' :
          error === 'unknown' ? 'unknown-tax-code' : error === 'one-cent' && allowOneCentTolerance ? 'rate-tolerance-applied' : 'rate-mismatch';
        expect(result.issues[0]?.code).toBe(code);
        expect(result.status).toBe(code === 'rate-tolerance-applied' ? 'ready' : 'blocked');
        if (result.status === 'blocked') expect(result.custody.outputs).toEqual({});
        if (error === 'one-cent' || error === 'two-cents') expect(result.issues[0]).toMatchObject({
          rateBps: zeroRate ? 0 : 500, expectedCents: String(expected), actualCents: String(tax), deltaCents: String(tax - expected),
        });
      },
    ), { seed: seed + 3002, numRuns: 500 });
  }, 120_000);
});

it('accounts for all 62,970 seeded executions without skips', () => {
  expect(fuzzExecutions).toEqual({ accepted: 62_970, discarded: 0, properties: 95 });
  console.info(`Deterministic fuzz: ${fuzzExecutions.accepted} accepted, ${fuzzExecutions.discarded} discarded across ${fuzzExecutions.properties} properties.`);
});

describe('M31 deterministic guided intake and progress', () => {
  let prior: typeof fuzzExecutions;
  beforeAll(() => { prior = { ...fuzzExecutions }; });

  type M31TaskId = Exclude<GuidedTaskId, 'merge-files' | 'qbo-preflight' | 'sheet-diff' | 'alt-text-audit'>;
  const studio = '/shopify-price-update-diff';
  const destinations: Record<M31TaskId, readonly [string, string, string?]> = {
    repair: ['/', 'repair'], categorize: ['/', 'repair', 'categorize'],
    payouts: ['/', 'payouts'], rma: ['/', 'rma'], vat: ['/', 'vat'],
    'price-update': [studio, 'build', 'shopify'], promo: [studio, 'campaign', 'retail'],
    wholesale: [studio, 'campaign', 'wholesale'], amazon: [studio, 'build', 'amazon'],
    'stock-transfer': [studio, 'inventory-sync', 'stock-transfer'], 'inventory-sync': [studio, 'inventory-sync', 'update'],
    'purchase-order': [studio, 'inventory-sync', 'po'], 'landed-cost': [studio, 'inventory-sync', 'landed-cost'],
    verify: [studio, 'verify', 'verify'], hygiene: [studio, 'verify', 'hygiene'],
    'supplier-delta': [studio, 'delta', 'delta'], migration: [studio, 'migrate'],
  };

  type Starter = { filename: string; bytes: Uint8Array };
  const checkSource: Record<M31TaskId, (file: Starter) => void | Promise<void>> = {
    repair(file) {
      const result = repairCsv(file.bytes, file.filename, 'shopify-products');
      expect(result.canDownload).toBe(true);
      expect(result.needsManualReviewCount).toBe(0);
      expect(result.rows).toHaveLength(1);
    },
    categorize(file) {
      const input = { csv: file, rulePack: { filename: 'rules.json', bytes: bytes('{"version":1,"rules":[]}') } };
      const parsed = readCategorizationSource(input);
      expect(parsed.issues).toEqual([]);
      expect(parsed.rows[0].amount?.currency).toBe('USD');
      expect(parsed.rows[0].amount?.grossCents).toBeLessThan(0n);
    },
    payouts(file) {
      const parsed = parseReconciliationSource(file, 'payouts');
      expect(parsed.exceptions).toEqual([]);
      expect(parsed.candidates).toHaveLength(1);
      expect(parsed.candidates[0].amount).toBeGreaterThan(0n);
    },
    rma(file) {
      const issues: RmaIssue[] = [];
      const parsed = readOrders(file, issues);
      expect(issues).toEqual([]);
      expect(parsed.records[0]).toMatchObject({ sku: '00123', sold: 2n });
    },
    vat(file) {
      const issues: VatIssue[] = [];
      const parsed = readLedger(file, issues);
      expect(issues).toEqual([]);
      expect(parsed.rows[0]).toMatchObject({ currency: 'AED', jurisdiction: 'UAE', taxCode: 'STANDARD' });
    },
    'price-update'(file) {
      const parsed = parseBaseline(file.bytes, file.filename);
      expect(parsed.issues).toEqual([]);
      expect(parsed.variants[0].sku).toBe('00123');
    },
    async promo(file) {
      const result = await buildPromoCampaign('shopify', file.bytes, {
        scope: { skus: ['00123'] },
        rule: { mode: 'percent-off', amount: '10', rounding: 'none', minimumRetail: '0.01', preserveHigherCompareAt: false },
      });
      expect(result.canExport, JSON.stringify(result.issues)).toBe(true);
      expect(result.rows[0].sku).toBe('00123');
    },
    wholesale(file) {
      const issues: WholesaleIssue[] = [];
      const rows = readWholesaleBaseline('shopify', file.bytes, 'USD', issues);
      expect(issues).toEqual([]);
      expect(rows[0].sku).toBe('00123');
    },
    amazon(file) {
      const parsed = readAmazonTable(file.bytes, 'baseline');
      expect(parsed.issues).toEqual([]);
      expect(parsed.delimiter).toBe(',');
      expect([...parsed.rows.keys()]).toEqual(['00123']);
    },
    'stock-transfer'(file) {
      const parsed = readStockTransferBaseline(file);
      expect(parsed.issues).toEqual([]);
      expect(parsed.rows.map(({ sku }) => sku)).toEqual(['00123', '00123']);
      expect(parsed.baseline.locations).toEqual(['Main Warehouse', 'Second Warehouse']);
    },
    'inventory-sync'(file) {
      const parsed = readInventoryBaseline(file);
      expect(parsed.issues).toEqual([]);
      expect(inventoryIdentity(parsed.records[0], parsed.columns)).toMatchObject({ sku: '00123', valid: true });
    },
    'purchase-order'(file) {
      const parsed = readPurchaseOrderInventory(file);
      expect(parsed.issues).toEqual([]);
      expect(parsed.quantityBasis).toBe('Available');
      expect(parsed.rows[0].cells[parsed.columns.sku]?.value).toBe('00123');
    },
    'landed-cost'(file) {
      for (const method of allocationMethods) {
        const parsed = readInvoice({ name: file.filename, bytes: file.bytes }, method, 'USD');
        expect(parsed.issues).toEqual([]);
        expect(parsed.rows[0].sku).toBe('00123');
      }
    },
    async verify(file) {
      const parsed = await inspectImport('shopify', file.bytes, file.bytes);
      expect(parsed.verdict, JSON.stringify(parsed.issues)).toBe('PASS');
      expect(parsed.matchedRows).toBe(1);
    },
    async hygiene(file) {
      const result = await auditCatalogHygiene([{ ...file, platform: 'shopify' }]);
      expect(result.issues).toEqual([]);
      expect(result.status).toBe('READY');
    },
    'supplier-delta'(file) {
      const parsed = inspectSupplierDeltaSource(file);
      expect(parsed.issues).toEqual([]);
      expect(parsed.rowCount).toBe(1);
      expect(parsed.suggestions.mapping).toMatchObject({ skuColumn: 0, costColumn: 1 });
      expect(parseSupplier(file.bytes, file.filename).sheets[0].rows[0].cells[0]?.value).toBe('00123');
    },
    migration(file) {
      const parsed = readShopify(file.bytes, file.filename);
      expect(parsed.issues).toEqual([]);
      expect(parsed.products[0].sku).toBe('00123');
    },
  };

  function alterStarterCell(header: string, value: string, label: string, sample: number): string {
    if (header === 'Description' || header === 'Title') return `${value} ${label} ${sample}`;
    if (header === 'Payout ID' || header === 'Order ID' || header === 'Invoice Number') return `${value}-${sample}`;
    if (['price', 'Variant Price', 'Amount', 'Net Payout Amount', 'Paid Gross', 'Unit Cost', 'FOB Unit Cost'].includes(header)) {
      const amount = BigInt(1_001 + sample % 1_499);
      return cents(header === 'Amount' ? -amount : amount);
    }
    if (header === 'Available' || header === 'On hand (current)') return String(Number(value) + sample % 19);
    return value;
  }

  const guidedM31 = GUIDED_TASK_GROUPS.flatMap(({ tasks }) => tasks).flatMap(task =>
    Object.hasOwn(destinations, task.id) ? [{ task, id: task.id as M31TaskId }] : []);
  it.each(guidedM31.map((entry, index) => ({ ...entry, index })))('replays 120 $id starters through the real intake', async ({ task, id, index }) => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.nat({ max: 1_000_000 }), fc.constantFrom('small shop', 'café, "mugs"', 'متجر', '箱 📦'), fc.boolean(), fc.boolean(),
      async (sample, label, useLf, trailingNewline) => {
        expect(getGuidedTask(id)).toBe(task);
        const [route, mode, subMode] = destinations[id];
        expect([task.route, task.mode, task.subMode]).toEqual([route, mode, subMode]);
        expect(LAUNCH_ROUTES).toContain(task.route);
        const original = generateStarterCsv(id);
        const decoded = decodeCsv(original);
        expect(decoded.encoding).toBe('utf-8-bom');
        const [header, ...rows] = parseCsv(decoded.text).records;
        const filename = `starter-${sample}.csv`;
        await checkSource[id]({ filename, bytes: original });

        const records = [header.cells, ...rows.map(({ cells }) => cells.map((value, column) => alterStarterCell(header.cells[column], value, label, sample)))];
        const csv = serializeCsvRecords(records, useLf ? 'shopify-products' : 'quickbooks-bank');
        const revised = bytes('\uFEFF' + csv + (trailingNewline ? (useLf ? '\n' : '\r\n') : ''));
        const replay = decodeCsv(revised);
        expect(replay.encoding).toBe('utf-8-bom');
        expect(parseCsv(replay.text).records.map(record => record.cells)).toEqual(records);
        const skuIndex = header.cells.findIndex(value => /^(?:Variant )?SKU$/i.test(value));
        for (const record of records) expect(record).toEqual(record.map(guardSpreadsheetCell));
        if (skuIndex >= 0) expect(records.slice(1).every(row => row[skuIndex] === '00123')).toBe(true);
        await checkSource[id]({ filename, bytes: revised });
      },
    ), { seed: seed + 3100 + index, numRuns: 120 });
  }, 120_000);

  it('replays 600 ordered guided setup, review and artifact combinations without advertising held exports', () => {
    const statuses: GuidedStepStatus[] = ['idle', 'processing', 'blocked', 'ready-with-warnings', 'ready-clean', 'idle'];
    checkFuzz(fc.property(
      fc.constantFrom(undefined, ' ', 'Add the supplier price sheet next.'),
      fc.constantFrom(undefined, ' ', 'Correct the invoice total on line 2.'),
      fc.constantFrom(undefined, ' ', 'the audit report'),
      fc.oneof(fc.constant(undefined), fc.nat({ max: 30_000 })),
      (setupHint, holdReason, downloadLabel, changeCount) => {
        for (const canDownload of [undefined, false, true]) for (const hasRollback of [undefined, false, true]) {
          const trace = statuses.map(status => deriveGuidedStepState({ status, setupHint, holdReason, downloadLabel, changeCount, canDownload, hasRollback }));
          expect(trace.map(state => [state.status, state.step])).toEqual(statuses.map((status, index) =>
            [status, index === 0 || index === 5 ? 1 : index === 4 && canDownload ? 3 : 2]));
          for (const state of trace) expect(state.nextAction).toMatch(/^[A-Z][^.]+\.$/);
          expect(trace[0].nextAction).toBe(setupHint?.trim() || 'Add your files or try the demo.');
          expect(trace[2].nextAction).toBe(holdReason?.trim() || 'Fix the highlighted problem before downloading the checked files.');
          const download = trace[4].nextAction;
          expect(/\bdownload\b/i.test(download)).toBe(canDownload === true);
          expect(download.includes('matching undo file')).toBe(canDownload === true && hasRollback === true);
          if (canDownload && !hasRollback && downloadLabel?.trim()) expect(download).toContain(downloadLabel);
          expect(trace[5]).toEqual(trace[0]);
        }
      },
    ), { seed: seed + 3117, numRuns: 600 });
  }, 120_000);

  it('accounts for all 2,640 guided executions without skips', () => {
    expect(fuzzExecutions.accepted - prior.accepted).toBe(2_640);
    expect(fuzzExecutions.discarded - prior.discarded).toBe(0);
    expect(fuzzExecutions.properties - prior.properties).toBe(18);
    console.info('M31 deterministic fuzz: 2,640 accepted, 0 discarded across 18 guided properties.');
  });
});

it('accounts for all 65,610 seeded executions without skips', () => {
  expect(fuzzExecutions).toEqual({ accepted: 65_610, discarded: 0, properties: 113 });
  console.info(`Deterministic fuzz: ${fuzzExecutions.accepted} accepted, ${fuzzExecutions.discarded} discarded across ${fuzzExecutions.properties} properties.`);
});

describe('M32 deterministic reorder forecast replay', () => {
  const velocityHeaders = ['SKU', 'Available Stock', 'Units Sold', 'Period Days'];
  const supplierHeaders = ['SKU', 'Lead Time Days', 'Safety Buffer Days', 'Target Cover Days'];
  const source = (filename: string, headers: string[], rows: string[][]) => ({ filename, bytes: csvBytes(headers, rows) });
  const velocity = (rows: string[][], headers = velocityHeaders) => source('velocity.csv', headers, rows);
  const supplier = (rows: string[][], headers = supplierHeaders) => source('supplier.csv', headers, rows);
  const exactCeiling = (units: number, numerator: bigint, period: bigint) => {
    const actual = BigInt(units) * period;
    expect(actual).toBeGreaterThanOrEqual(numerator);
    expect(actual - period).toBeLessThan(numerator);
  };

  it('proves the least independent ceilings and target floor over prime lookback windows', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.constantFrom(2, 7, 13, 101, 997, 9973, 65537, 104729),
      fc.nat({ max: 1_000_000_000 }), fc.nat({ max: 104729 }), fc.nat({ max: 1_000_000 }),
      fc.tuple(fc.nat({ max: 100_000 }), fc.nat({ max: 100_000 }), fc.nat({ max: 100_000 })),
      async (period, coefficient, tail, stock, [lead, safety, cover]) => {
        const sold = BigInt(coefficient) * BigInt(period) + BigInt(tail % period);
        const result = await buildReorderForecast({
          velocity: velocity([['00123', String(stock), String(sold), String(period)]]),
          supplier: supplier([['00123', String(lead), String(safety), String(cover)]]),
        });
        expect(result.status).toBe('ready');
        const [line] = result.rows;
        const window = BigInt(period);
        exactCeiling(line.leadTimeDemand, sold * BigInt(lead), window);
        exactCeiling(line.safetyStock, sold * BigInt(safety), window);
        expect(line.reorderPoint).toBe(line.leadTimeDemand + line.safetyStock);
        expect(line.reorderPoint).toBeGreaterThanOrEqual(line.leadTimeDemand);
        expect(line.targetStock).toBeGreaterThanOrEqual(line.reorderPoint);
        const demand = sold * BigInt(lead + cover);
        expect(BigInt(line.targetStock) * window).toBeGreaterThanOrEqual(demand);
        if (line.targetStock > line.reorderPoint) exactCeiling(line.targetStock, demand, window);
      },
    ), { seed: seed + 3201, numRuns: 900 });
  }, 120_000);

  it('returns explicit no-sales states and rounds exact 0.05-day cover ties to even', async () => {
    await checkAsyncFuzz(fc.asyncProperty(fc.nat({ max: 1_000_000 }), fc.boolean(), fc.boolean(), async (stock, reported, roundUp) => {
      const oddStock = stock * 4 + (roundUp ? 3 : 1);
      const result = await buildReorderForecast({
        velocity: reported ? velocity([['00123', String(stock), '0', '29'], ['00124', String(oddStock), '4', '1']])
          : velocity([['00123', '0', '29'], ['00124', '4', '1']], ['SKU', 'Units Sold', 'Period Days']),
        supplier: supplier([['00123', '31', '2', '7'], ['00124', '3', '0', '0']]),
      });
      expect(result).toMatchObject({ status: 'ready', availabilityBasis: reported ? 'reported' : 'assumed-zero', rows: [
        { available: reported ? stock : 0, risk: reported && stock > 0 ? 'SLOW_MOVER' : 'CRITICAL', daysOfCover: null,
          leadTimeDemand: 0, safetyStock: 0, reorderPoint: 0, targetStock: 0 },
        { daysOfCover: reported ? `${stock}.${roundUp ? 8 : 2}` : '0.0' },
      ] });
    }), { seed: seed + 3202, numRuns: 500 });
  }, 120_000);

  it('holds invalid numbers, exact duplicate identities, and unsafe keys with physical evidence', async () => {
    const mutation = fc.constantFrom('negative-units', 'fractional-units', 'zero-period', 'blank-available', 'negative-lead',
      'negative-safety', 'fractional-target', 'velocity-duplicate', 'supplier-duplicate', 'resolved-duplicate', 'formula-key');
    await checkAsyncFuzz(fc.asyncProperty(fc.nat({ max: 250_000 }), fc.nat({ max: 7 }), mutation, async (value, embedded, kind) => {
      const sales = ['00123', '0', '2', '7', '', 'signal'];
      const terms = ['00123', '3', '4', '7', 'North'];
      const salesRows = [['00088', '1', '2', '7', 'North', 'record' + '\r\n'.repeat(embedded) + 'end'], sales];
      const termsRows = [['00088', '3', '4', '7', 'North'], terms];
      const line = 3 + embedded;
      let issue: object;
      switch (kind) {
        case 'velocity-duplicate':
        case 'resolved-duplicate':
          salesRows.push([...sales.slice(0, 4), kind === 'resolved-duplicate' ? 'North' : '', 'repeat']);
          issue = { source: 'velocity', code: kind === 'resolved-duplicate' ? 'duplicate-final-sku-location' : 'duplicate-sku-location',
            line, lines: [line, line + 1] };
          break;
        case 'supplier-duplicate':
          termsRows.push([...terms]);
          issue = { source: 'supplier', code: 'duplicate-sku-location', line: 3, lines: [3, 4] };
          break;
        case 'formula-key':
          sales[0] = '@' + value;
          issue = { source: 'velocity', code: 'unsafe-identifier', line, column: 'SKU', value: sales[0] };
          break;
        default: {
          const invalidCells = {
            'negative-units': [sales, 2, 'Units Sold', '-' + (value + 1)],
            'fractional-units': [sales, 2, 'Units Sold', value + '.1'],
            'zero-period': [sales, 3, 'Period Days', '0'],
            'blank-available': [sales, 1, 'Available Stock', ''],
            'negative-lead': [terms, 1, 'Lead Time Days', '-' + (value + 1)],
            'negative-safety': [terms, 2, 'Safety Buffer Days', '-' + (value + 1)],
            'fractional-target': [terms, 3, 'Target Cover Days', value + '.1'],
          } as const;
          const [row, cell, column, invalid] = invalidCells[kind];
          row[cell] = invalid;
          issue = { code: 'invalid-whole-number', source: row === sales ? 'velocity' : 'supplier',
            line: row === sales ? line : 3, column, value: invalid };
        }
      }
      const result = await buildReorderForecast({
        velocity: velocity(salesRows, [...velocityHeaders, 'Location', 'Memo']),
        supplier: supplier(termsRows, [...supplierHeaders, 'Location']),
      });
      expect(result).toMatchObject({ status: 'blocked', rows: [], issues: [issue] });
      expect(Object.keys(result.files)).toEqual(['audit']);
      expect(JSON.parse(strFromU8(result.files.audit)).custody.outputs).toEqual({});
    }), { seed: seed + 3203, numRuns: 750 });
  }, 120_000);

  it('feeds emitted threshold bytes unchanged to actual M22 order planning', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.nat({ max: 99_999 }), fc.integer({ min: 1, max: 200_000 }), fc.integer({ min: 1, max: 100 }),
      fc.constantFrom('', 'North, Depot', 'Warehouse "A"', ' دبي '), async (id, sold, lead, location) => {
        const sku = '00' + id;
        const result = await buildReorderForecast({
          velocity: velocity([[sku, '0', String(sold), '37']]),
          supplier: supplier([[sku, String(lead), '3', '14', location]], [...supplierHeaders, 'Location']),
        });
        if (result.status !== 'ready') throw new Error(strFromU8(result.files.audit));
        const inventory = { filename: reorderForecastFilenames.csv, bytes: result.files.csv };
        const catalog = { ...source('catalog.csv', ['SKU', 'Unit Cost'], [[sku, '0.01']]), label: 'Supplier' };
        const po = await buildPurchaseOrder(inventory, [catalog]);
        const [row] = result.rows;
        expect(po).toMatchObject({ status: 'ready', targetLocation: location || null, issues: [],
          groups: [{ lines: [{ sku, reorderPoint: row.reorderPoint, targetStock: row.targetStock, orderQty: row.targetStock,
            currentQty: 0, lineTotalCents: row.targetStock }] }],
        });
        expect(JSON.parse(po.auditJson.content).custody.inventory.sha256).toBe(createHash('sha256').update(result.files.csv).digest('hex'));
      },
    ), { seed: seed + 3204, numRuns: 450 });
  }, 120_000);
});

describe('M33 seeded local MENA catalog preflight', () => {
  const preset = fc.constantFrom('salla-v1', 'zid-v1');
  const textRow = fc.record({
    label: fc.constantFrom('قهوة 咖啡', 'شاي, Tea', 'كوب\r\n杯子', 'مقاس "كبير"', '  تمر 日期  '),
    value: fc.nat({ max: 9999 }),
    variant: fc.constantFrom('أزرق', '10-12', '250g', 'Big'),
    note: fc.constantFrom('مورد', '中国', 'عربي\rEnglish', 'text,quote "keep"'),
  });
  const writeCsv = (fields: string[], rows: string[][], bom = '') =>
    bytes(bom + serializeCsv(fields, rows, 'mena-catalog'));

  it('preserves every clean byte while partitioning arbitrary strict UTF-8 byte and row limits', () => {
    checkFuzz(fc.property(
      preset, fc.boolean(), fc.constantFrom('', '\uFEFF'), fc.constantFrom('\n', '\r\n', '\r'),
      fc.array(textRow, { minLength: 1, maxLength: 12 }), fc.nat({ max: 500 }), fc.integer({ min: 1, max: 15 }),
      (id, arabic, bom, separator, generatedRows, cushion, maxRowsPerChunk) => {
        const fields = menaCatalogHeaders[id];
        const language = arabic ? 1 : 0;
        const headers = [fields.name[language], fields.price[language], fields.sku[language], fields.variant[language], 'Notes'];
        const quote = (cell: string) => '"' + cell.replaceAll('"', '""') + '"';
        const header = headers.map(quote).join(',');
        const rows = generatedRows.map(({ label, value, variant, note }, index) => [
          label, '000' + value + '.0500', '000' + index, variant, note,
        ]);
        const rawRecords = rows.map(row => row.map(quote).join(','));
        const headerBytes = bytes('\uFEFF' + header + '\r\n').byteLength;
        const maxChunkBytes = headerBytes + Math.max(...rawRecords.map(raw => bytes(raw + '\r\n').byteLength)) + 1 + cushion;
        const source = { filename: 'catalog.csv', bytes: bytes(bom + [header, ...rawRecords].join(separator)) };
        const result = preflightMenaCatalog({ preset: id, source, maxChunkBytes, maxRowsPerChunk, strict: true });
        expect(result).toMatchObject({ status: 'ready', summary: {
          rows: rows.length, cleanRows: rows.length, untouchedRows: rows.length, exportedRows: rows.length, withheldRows: 0,
        } });
        let offset = 0;
        for (const part of result.parts) {
          expect(part.rowCount).toBeGreaterThan(0);
          expect(part.rowCount).toBeLessThanOrEqual(maxRowsPerChunk);
          expect(part.bytes.byteLength).toBeLessThan(maxChunkBytes);
          const expectedRecords = rawRecords.slice(offset, offset + part.rowCount);
          expect(part.bytes).toEqual(bytes('\uFEFF' + header + '\r\n' + expectedRecords.join('\r\n') + '\r\n'));
          const decoded = decodeCsv(part.bytes);
          expect(decoded.encoding).toBe('utf-8-bom');
          const replayed = parseCsv(decoded.text).records;
          expect(replayed.map(record => record.cells)).toEqual([headers, ...rows.slice(offset, offset + part.rowCount)]);
          offset += part.rowCount;
        }
        expect(offset).toBe(rows.length);
      },
    ), { seed: seed + 3300, numRuns: 1_100 });
  }, 120_000);

  it('fails closed on generated negative prices, exact duplicate SKUs or missing required template columns', () => {
    checkFuzz(fc.property(
      preset, textRow, fc.constantFrom('', '\uFEFF'), fc.constantFrom('duplicate-sku', 'invalid-price', 'missing-header'),
      (id, { label, value, variant, note }, bom, fault) => {
        const { name, price, sku, variant: variantHeader } = menaCatalogHeaders[id];
        const headers = [name[0], fault === 'missing-header' ? 'Old Price' : price[0], sku[0], variantHeader[0], 'Notes'];
        const rows = [
          [label, value + '.00', '00419', variant, note],
          ['صيني', fault === 'invalid-price' ? '-0.50' : '0008.75', fault === 'duplicate-sku' ? '00419' : '00420', variant + ' 改', '箱'],
        ];
        const source = { filename: 'unsafe.csv', bytes: writeCsv(headers, rows, bom) };
        const result = preflightMenaCatalog({ preset: id, source });
        expect(result).toMatchObject({ status: 'blocked', parts: [], rollback: null, summary: { exportedRows: 0, withheldRows: 2 } });
        expect(result.diagnostics.some(item => item.code === fault && item.severity === 'BLOCKER' && item.sourceFile === 'unsafe.csv')).toBe(true);
      },
    ), { seed: seed + 3301, numRuns: 800 });
  }, 120_000);

  it('leaves any generated decorated price and conflicting supplier variant pending review', () => {
    checkFuzz(fc.property(
      preset, textRow, fc.constantFrom('', '\uFEFF'), fc.constantFrom('ريال', 'SAR', 'USD', 'ريال سعودي'),
      (id, { label, value, note }, bom, suffix) => {
        const fields = menaCatalogHeaders[id];
        const headers = [fields.name[0], fields.price[0], fields.sku[0], fields.variant[0], fields.weight[0], fields.supplierSku[0], 'Notes'];
        const decorated = value + '.50 ' + suffix;
        const rows = [
          [label, '9.25', '00419', 'Stable', '', '', note],
          ['منتج', '4', 'SKU-A', '250g', '250g', 'A-001', ''],
          ['منتج', '7', 'SKU-B', '500g', '500g', 'A-001', ''],
          ['منتج', decorated, 'SKU-C', 'Test', '', '', ''],
        ];
        const input = { preset: id, source: { filename: 'review.csv', bytes: writeCsv(headers, rows, bom) } };
        const partial = preflightMenaCatalog(input);
        expect(partial).toMatchObject({
          status: 'partial', summary: { rows: 4, reviewRequired: 3, exportedRows: 1, withheldRows: 3, blockers: 0 },
        });
        expect(partial.diagnostics.filter(({ code }) => code === 'supplier-variant-conflict')).toHaveLength(2);
        expect(partial.diagnostics).toContainEqual(expect.objectContaining({
          code: 'decorated-price', severity: 'REVIEW_REQUIRED', before: decorated, sku: 'SKU-C',
        }));
        expect(parseCsv(decodeCsv(partial.parts[0].bytes).text).records.map(({ cells }) => cells)).toEqual([headers, rows[0]]);
        expect(preflightMenaCatalog({ ...input, strict: true })).toMatchObject({ status: 'blocked', parts: [], rollback: null });
      },
    ), { seed: seed + 3302, numRuns: 650 });
  }, 120_000);
});

describe('M34 seeded warehouse order pick list', () => {
  const whole = fc.bigInt({ min: 1n, max: 10n ** 36n });
  const code = fc.integer({ min: 1, max: 999_999 }).map(value => value.toString().padStart(8, '0'));
  const orderCsv = (channel: OrderPicklistChannel, filename: string, rows: string[][]) => ({ channel, filename,
    bytes: csvBytes(['Order ID', 'SKU', 'Qty', 'Bin', 'Line ID'], rows) });
  const warehouse = (rows: string[][]) => ({ filename: 'warehouse-stock.csv', bytes: csvBytes(['SKU', 'Available Qty', 'Bin'], rows) });
  const exported = (bytes: Uint8Array) => parseCsv(decodeCsv(bytes).text).records.slice(1).map(({ cells }) => cells);
  const channel = fc.constantFrom(...orderPicklistChannels);

  it('replays exact SKU and channel subtotals across one to three source files', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.uniqueArray(channel, { minLength: 1, maxLength: 3 }), fc.tuple(whole, whole, whole), whole, code,
      async (channels, shared, unique, sku) => {
        const orders = channels.map((source, index) => orderCsv(source, `orders-${index}.csv`, [
          ['0005', sku, String(shared[index]), 'A-01', '00010'],
          ['0005', sku + '-' + index, String(unique), 'B-01', '00011'],
        ]));
        const expected = shared.slice(0, channels.length).reduce((sum, units) => sum + units, 0n);
        const total = expected + unique * BigInt(channels.length);
        const result = await buildOrderPicklist({ orders });
        expect(result).toMatchObject({ status: 'ready', summary: { totalOrders: channels.length, totalValidUnits: String(total),
          totalUnitsToPick: String(total), withheldDemandUnits: '0', distinctSkus: channels.length + 1 } });
        const rows = exported(result.files.picklist!);
        expect(rows[0].slice(0, 3)).toEqual(['A-01', sku, String(expected)]);
        expect(rows.reduce((sum, row) => sum + BigInt(row[2]), 0n)).toBe(total);
        expect(result.rows[0].channelBreakdown).toEqual(Object.fromEntries(channels.map((source, index) => [source, String(shared[index])])));
        expect(result.rows[0].sources.map(({ orderId, lineId, line, sourceIndex }) => [orderId, lineId, line, sourceIndex]))
          .toEqual(channels.map((_, index) => ['0005', '00010', 2, index + 1]));
      }), { seed: seed + 3400, numRuns: 900 });
  }, 120_000);

  it('holds repeated channel/order/SKU and repeated explicit line IDs across source files', async () => {
    await checkAsyncFuzz(fc.asyncProperty(channel, code, code, whole, fc.boolean(), async (source, sku, orderId, qty, sharedSku) => {
      const first = orderCsv(source, 'first-orders.csv', [[orderId, sku, String(qty), 'A-01', '00010']]);
      const second = orderCsv(source, 'second-orders.csv', [[orderId, sharedSku ? sku : sku + '-2', '1', 'A-01', sharedSku ? '00011' : '00010']]);
      const result = await buildOrderPicklist({ orders: [first, second], allowPartialPick: true });
      expect(result).toMatchObject({ status: 'blocked', summary: { duplicateCount: 1, totalUnitsToPick: '0',
        totalValidUnits: String(qty), withheldDemandUnits: String(qty) },
      rows: [], files: { picklist: null, html: null, shortages: null } });
      const code = sharedSku ? 'duplicate-order-sku' : 'duplicate-line-id';
      expect(result.issues.find(issue => issue.code === code)?.related).toMatchObject([
        { channel: source, orderId, sku, filename: 'first-orders.csv', line: 2 },
        { channel: source, orderId, sku: sharedSku ? sku : sku + '-2', filename: 'second-orders.csv', line: 2 },
      ]);
      expect(JSON.parse(result.files.audit).custody.outputs.map(({ filename }: { filename: string }) => filename)).toEqual(['picklist-exceptions.csv']);
    }), { seed: seed + 3401, numRuns: 650 });
  }, 120_000);

  it('identifies a one-unit deficit and partitions entire short SKU demand only with approval', async () => {
    await checkAsyncFuzz(fc.asyncProperty(code, whole, whole, whole, channel, async (sku, first, second, readyUnits, source) => {
      const total = first + second + readyUnits;
      const demand = first + second;
      const shared = orderCsv(source, 'source-orders.csv', [
        ['0001', sku, String(first), 'A-01', '001'], ['0002', sku, String(second), 'A-01', '002'],
        ['0002', sku + '-R', String(readyUnits), 'B-01', '003'],
      ]);
      const input = { orders: [shared], stock: warehouse([[sku, String(demand - 1n), 'A-01'], [sku + '-R', String(readyUnits), 'B-01']]) };
      const held = await buildOrderPicklist(input);
      expect(held).toMatchObject({ status: 'blocked', summary: { withheldDemandUnits: String(total), totalUnitsToPick: '0',
        shortfallUnits: '1', shortageCount: 1 }, files: { picklist: null, html: null } });
      const partial = await buildOrderPicklist({ ...input, allowPartialPick: true });
      expect(partial).toMatchObject({ status: 'partial', summary: { totalValidUnits: String(total), withheldDemandUnits: String(demand),
        totalUnitsToPick: String(readyUnits), shortfallUnits: '1' } });
      expect(exported(partial.files.picklist!).map(row => row.slice(0, 3))).toEqual([['B-01', sku + '-R', String(readyUnits)]]);
      expect(exported(partial.files.shortages!)[0].slice(0, 5)).toEqual(['A-01', sku, String(demand), String(demand - 1n), '1']);
      expect(BigInt(partial.summary.withheldDemandUnits) + BigInt(partial.summary.totalUnitsToPick)).toBe(total);
    }), { seed: seed + 3402, numRuns: 700 });
  }, 120_000);

  it('preserves leading zeros and guards formula-leading SKU and bin bytes with exact audit provenance', async () => {
    await checkAsyncFuzz(fc.asyncProperty(code, fc.constantFrom('=', '+', '-', '@', '＝', '\t', '\u202e='), whole,
      async (sku, danger, qty) => {
        const dangerousSku = danger + 'ITEM-' + sku;
        const bin = danger + 'BIN-' + sku;
        const source = orderCsv('shopify-orders', 'shopify-orders.csv', [
          ['0003', dangerousSku, String(qty), bin, '00007'], ['0004', sku, String(qty), 'A-01', '00008'],
        ]);
        const result = await buildOrderPicklist({ orders: [source] });
        expect(result.status).toBe('ready');
        const rows = exported(result.files.picklist!);
        expect(rows).toContainEqual(["'" + bin, "'" + dangerousSku, String(qty), 'shopify-orders: ' + qty, '', '', '1']);
        expect(rows.find(row => row[1] === sku)?.[1]).toBe(sku);
        const audit = JSON.parse(result.files.audit);
        expect(audit.acceptedLines[0]).toMatchObject({ orderId: '0003', lineId: '00007', sku: dangerousSku, quantity: String(qty) });
        expect(audit.formulaNeutralized).toHaveLength(2);
      }), { seed: seed + 3403, numRuns: 300 });
  }, 120_000);
});

describe('A4 seeded supplier mapper', () => {
  const normalPricing: SupplierMapperInput['pricing'] = {
    sourceCurrency: 'CNY', targetCurrency: 'SAR', fxRate: '1', rule: { mode: 'multiplier', multiplier: '1' },
  };
  const make = (headers: string[], row: string[], target: SupplierMapperInput['target'] = 'salla-v1',
    pricing = normalPricing): SupplierMapperInput => ({
    target, pricing, source: { filename: 'supplier.csv', bytes: bytes('\uFEFF' + serializeCsv(headers, [row], target)) },
  });
  const singleRow = (output: Uint8Array) => parseCsv(decodeCsv(output).text).records[1].cells;

  it('uses deterministic synonyms and holds nonempty unmapped data until explicit disposition', () => {
    checkFuzz(fc.property(
      fc.constantFrom('货号', 'SKU编码', 'رَمْزُ المنتج', 'Ｖｅｎｄｏｒ＿ＳＫＵ', 'Item　Code'),
      fc.constantFrom('品名', '商品名称', 'اسم المنتج', 'Product—Title', 'Product Name'),
      fc.constantFrom('单价', '成本价', 'السعر', 'Unit-Price', 'Cost'),
      fc.constantFrom(...supplierMapperTargets), fc.integer({ min: 1, max: 999_999 }), fc.boolean(),
      (skuHeader, nameHeader, costHeader, target, id, reverse) => {
        const sku = '00' + id;
        const note = 'Source note #' + id;
        const pairs = [[skuHeader, sku], [nameHeader, 'قارورة / Flask'], [costHeader, '4.95'], [note, 'valuable']];
        if (reverse) pairs.reverse();
        const request = make(pairs.map(pair => pair[0]), pairs.map(pair => pair[1]), target);
        const held = mapSupplierCatalog(request);
        expect(mapSupplierCatalog(request)).toEqual(held);
        expect(held).toMatchObject({ status: 'blocked', output: null, diagnostics: [{ code: 'unmapped-nonempty-column' }] });
        expect(Object.fromEntries(held.columns.map(column => [column.sourceHeader, column.field])))
          .toEqual({ [skuHeader]: 'sku', [nameHeader]: 'name', [costHeader]: 'price', [note]: null });
        const ready = mapSupplierCatalog({ ...request, overrides: { [reverse ? 1 : 4]: 'ignore' } });
        expect(ready.columns[reverse ? 0 : 3]).toMatchObject({ disposition: 'ignored', nonemptyCount: 1 });
        expect(singleRow(ready.output!.bytes)).toContain(sku);
      },
    ), { seed: seed + 3600, numRuns: 700 });
  }, 120_000);

  it('checks exact cent rounding with independently scaled quotient and remainder bounds', () => {
    checkFuzz(fc.property(
      fc.bigInt({ min: 100n, max: 10n ** 36n }),
      fc.bigInt({ min: 10_000n, max: 1_970_000n }),
      fc.bigInt({ min: 100n, max: 9_999n }), fc.boolean(),
      fc.constantFrom('none', 'ending-95', 'ending-99', 'nearest-whole'),
      fc.constantFrom('SAR', 'AED', 'USD'), fc.constantFrom('CNY', 'EUR', 'USD'),
      (costInCents, rateTenThousandths, factor, margin, rounding, selectedCurrency, sourceCurrency) => {
        const targetCurrency = rounding === 'nearest-whole' ? 'SAR' : selectedCurrency;
        const rateText = rateTenThousandths.toString().padStart(5, '0');
        const fxRate = rateText.slice(0, -4) + '.' + rateText.slice(-4);
        const rule = margin ? { mode: 'target-margin', marginPercent: cents(factor) } as const
          : { mode: 'multiplier', multiplier: cents(factor) } as const;
        const pricing = { sourceCurrency, targetCurrency, fxRate, rule, rounding };
        const request = make(['SKU', 'Product Name', 'Price'], ['00881', 'Bottle', cents(costInCents)], 'salla-v1', pricing);
        const result = mapSupplierCatalog(request);
        expect(result.status).toBe('ready');
        const [, retail, , currency] = singleRow(result.output!.bytes);
        expect(currency).toBe(targetCurrency);
        const retailCents = BigInt(retail.replace('.', ''));
        const scaledCost = costInCents * rateTenThousandths;
        const exactCentsNumerator = margin ? scaledCost : scaledCost * factor;
        const exactCentsDenominator = margin ? 10_000n - factor : 1_000_000n;
        if (rounding === 'ending-95' || rounding === 'ending-99') {
          expect(retailCents % 100n).toBe(rounding === 'ending-95' ? 95n : 99n);
          expect(retailCents * exactCentsDenominator >= exactCentsNumerator).toBe(true);
          expect((retailCents - 100n) * exactCentsDenominator < exactCentsNumerator).toBe(true);
        } else {
          const step = rounding === 'nearest-whole' ? 100n : 1n;
          const denominator = exactCentsDenominator * step;
          const quotient = exactCentsNumerator / denominator;
          const remainder = exactCentsNumerator % denominator;
          expect(retailCents).toBe((quotient + (remainder >= (denominator + 1n) / 2n ? 1n : 0n)) * step);
        }
      },
    ), { seed: seed + 3601, numRuns: 850 });
  }, 120_000);

  it('removes repeated list values while retaining their first spelling and order across replays', () => {
    checkFuzz(fc.property(fc.uniqueArray(fc.integer({ min: 0, max: 9999 }), { minLength: 1, maxLength: 12 }),
      fc.constantFrom(',', '،', '，'), fc.boolean(), (ids, separator, reversedDuplicate) => {
        const unique = ids.map(id => 'Item ' + id);
        const source = unique.flatMap(item => reversedDuplicate
          ? ['  ' + item.toUpperCase() + '  ', item] : ['  ' + item.replace(' ', '\u3000 ') + ' ', item.toLowerCase()]).join(separator);
        const expected = unique.map(item => reversedDuplicate ? item.toUpperCase() : item).join(', ');
        expect(normalizeSupplierList(source)).toBe(expected);
        expect(normalizeSupplierList(normalizeSupplierList(source))).toBe(expected);
      },
    ), { seed: seed + 3602, numRuns: 500 });
  }, 120_000);

  it('re-parses output BOM and compares exact Arabic and leading-zero SKU UTF-8 bytes', () => {
    checkFuzz(fc.property(fc.constantFrom(...supplierMapperTargets), fc.integer({ min: 1, max: 999_999 }),
      fc.constantFrom('قهوة / Coffee', 'هاتف "أزرق", Blue', 'مِصْباح / Lamp', 'بطاقة 🎁 / Card'), (target, id, title) => {
        const sku = id.toString().padStart(10, '0');
        const result = mapSupplierCatalog(make(['货号', '品名', '单价'], [sku, title, '9.75'], target));
        expect(result.status).toBe('ready');
        const output = result.output!.bytes;
        expect([...output.slice(0, 3)]).toEqual([239, 187, 191]);
        const [headers, row] = parseCsv(decodeCsv(output).text).records.map(value => value.cells);
        const skuIndex = headers.indexOf(target === 'shopify-products' ? 'Variant SKU' : 'SKU');
        const titleIndex = headers.indexOf(target === 'shopify-products' ? 'Title' : target === 'zid-v1' ? 'Arabic Name' : 'Product Name');
        expect([...bytes(row[skuIndex])]).toEqual([...bytes(sku)]);
        expect([...bytes(row[titleIndex])]).toEqual([...bytes(title)]);
      },
    ), { seed: seed + 3603, numRuns: 500 });
  }, 120_000);
});

describe('A6 seeded inline catalog repair and progress', () => {
  it('retains exact source bytes, physical coordinates and immutable edit history', () => {
    checkFuzz(fc.property(
      fc.constantFrom('salla-v1', 'zid-v1'), fc.nat(999_999), fc.nat(9999),
      fc.constantFrom('قميص', 'عباءة', 'كتاب', 'أحذية'), fc.constantFrom('', '\r', '\n', '\r\n'), fc.boolean(),
      (preset, identifier, fractional, title, embeddedLine, bom) => {
        const sku = String(identifier).padStart(8, '0');
        const after = '000' + identifier + '.' + String(fractional).padStart(4, '0');
        const sourceText = (bom ? '\uFEFF' : '') + serializeCsvRecords([
          [menaCatalogHeaders[preset].name[1], 'السعر', menaCatalogHeaders[preset].sku[1]],
          [title + (embeddedLine ? embeddedLine + 'نسخة' : ''), '0001.00', sku],
          [title + ' جديد', '', sku + '-ب'],
        ], 'mena-catalog');
        const source = { filename: 'catalog.csv', bytes: bytes(sourceText) };
        const start = createInlineRepairLedger({ preset, source });
        const target = { rowNumber: embeddedLine ? 4 : 3, column: 'السعر' };
        const patch = { target, kind: 'missing-price', before: '', after } as const;
        const applied = start.apply(patch);
        if (!applied.ok) throw new Error(applied.reason);
        const { ledger } = applied;
        const oldLine = target.rowNumber;
        target.rowNumber = 1;
        expect(start.changes).toEqual([]);
        expect(ledger.changes[0]).toEqual({ ...patch, target: { rowNumber: oldLine, column: 'السعر' } });
        expect(ledger.summary).toEqual({ changedCells: 1, changedRows: 1, canUndo: true, canRedo: false });
        expect(ledger.artifact('original-rollback').bytes).toEqual(source.bytes);
        expect(ledger.apply({ ...patch, target: { ...target, rowNumber: oldLine } })).toEqual({ ok: false, reason: 'stale' });
        const [, first, second] = parseCsv(decodeCsv(ledger.result.parts[0].bytes).text).records;
        expect(first.cells).toEqual([title + (embeddedLine ? embeddedLine + 'نسخة' : ''), '0001.00', sku]);
        expect(second.cells).toEqual([title + ' جديد', after, sku + '-ب']);
        const undone = ledger.undo();
        if (!undone.ok) throw new Error(undone.reason);
        expect(undone.ledger.result).toEqual(start.result);
        const replayed = undone.ledger.redo();
        if (!replayed.ok) throw new Error(replayed.reason);
        expect(replayed.ledger.result).toEqual(ledger.result);
      },
    ), { seed: seed + 3700, numRuns: 1_000 });
  });

  it('rejects malformed records, unsupported price strings and unproven URL separators', () => {
    checkFuzz(fc.property(
      fc.nat(999_999), fc.constantFrom('SAR', 'ريال'),
      fc.constantFrom(';', '|', '،', '；', '，'),
      fc.constantFrom('ambiguous-query', 'invalid-https', 'empty-url', 'structure', 'ambiguous-price', 'conflicting-currency'),
      (number, unit, separator, hazard) => {
        const amount = '000' + number + '.00';
        const address = 'https://example.test/' + number;
        const images = hazard === 'ambiguous-query' ? address + '?next=ref' + separator + address
          : hazard === 'invalid-https' ? address + separator + 'https://user@host.test/x'
            : hazard === 'empty-url' ? address + separator : '';
        const price = hazard === 'conflicting-currency' ? amount + ' ' + unit
          : hazard === 'ambiguous-price' ? amount.replace('.', ',') : images ? amount : '';
        const row = ['منتج', price, '000' + number, images, hazard === 'conflicting-currency' ? 'USD' : 'SAR'];
        if (hazard === 'structure') row.push('extra');
        const source = { filename: 'input.csv', bytes: csvBytes(['Product Name', 'Price', 'SKU', 'Images', 'Currency'], [row]) };
        const ledger = createInlineRepairLedger({ preset: 'salla-v1', source });
        expect(ledger.result.status).toBe('blocked');
        expect(ledger.result.parts).toEqual([]);
        expect(ledger.result.diagnostics.every(issue => ledger.suggestionFor(issue) === undefined)).toBe(true);
        const patch = images
          ? { target: { rowNumber: 2, column: 'Images' }, kind: 'image-separator', before: images, after: address + ',' + address } as const
          : { target: { rowNumber: 2, column: 'Price' }, kind: hazard === 'conflicting-currency' ? 'strip-currency' : 'missing-price',
            before: price, after: amount, confirmed: true } as const;
        expect(ledger.apply(patch)).toEqual({ ok: false, reason: 'conflict' });
      },
    ), { seed: seed + 3701, numRuns: 850 });
  });

  it('replays exactly with or without progress across varied row endings and local profile results', () => {
    checkFuzz(fc.property(
      fc.integer({ min: 1, max: 280 }), fc.nat(999_999), fc.constantFrom('\r\n', '\n', '\r'),
      fc.constantFrom('salla-v1', 'zid-v1'), fc.boolean(), fc.boolean(),
      (rowCount, start, newline, preset, bom, held) => {
        const header = [menaCatalogHeaders[preset].name[0], 'Price', 'SKU', 'Images'];
        const rows = Array.from({ length: rowCount }, (_, index) => [
          index % 11 === 0 ? 'منتج\r\nصغير' : 'منتج ' + index,
          held && index === rowCount - 1 ? '' : '0008.070', String(start + index).padStart(8, '0'),
          'https://example.test/catalog-' + index,
        ]);
        const text = (bom ? '\uFEFF' : '') + [header, ...rows].map(row => serializeCsvRecords([row], 'mena-catalog')).join(newline);
        const input = { preset, source: { filename: 'catalog.csv', bytes: bytes(text) }, strict: true, maxRowsPerChunk: 37 };
        const progress: MenaCatalogProgress[] = [];
        const streamed = preflightMenaCatalog(input, entry => progress.push(entry));
        expect(streamed).toEqual(preflightMenaCatalog(input));
        expect(progress.at(-1)).toEqual({ rowsParsed: rowCount, percent: 100 });
        expect(progress.length).toBe(rowCount >= 255 ? 2 : 1);
        if (rowCount >= 255) expect(progress[0]).toMatchObject({ rowsParsed: 255, percent: expect.any(Number) });
        expect(streamed.status).toBe(held ? 'blocked' : 'ready');
      },
    ), { seed: seed + 3702, numRuns: 700 });
  }, 120_000);
});

describe('A8 exact merge, QuickBooks projection and supplier presets', () => {
  it('replays alignment and duplicate selection without coercing SKU text', () => {
    checkFuzz(fc.property(
      fc.nat(999_999), fc.constantFrom('name', '产品\r\n副本', 'عبوة, زرقاء', '"Quoted"'),
      fc.constantFrom('union', 'intersection'), fc.constantFrom('flag-conflict', 'keep-first', 'keep-last'), fc.boolean(),
      (serial, name, alignment, duplicatePolicy, different) => {
        const sku = '00' + serial;
        const first = { filename: 'left.csv', bytes: csvBytes(['Item Code', 'Name', 'Cost'], [[sku, name, '3.00']]) };
        const second = { filename: 'right.csv', bytes: csvBytes(['Name', 'SKU'], [[different ? name + ' B' : name, sku], ['Other', String(serial)]]) };
        const merged = mergeMultiFiles([first, second], { alignment, duplicatePolicy, includeSourceFile: true });
        const conflict = alignment === 'union' || different;
        expect(merged.counts.inputRows).toBe(3);
        expect(merged.counts.duplicateRows).toBe(1);
        if (duplicatePolicy === 'flag-conflict' && conflict) {
          expect(merged.status).toBe('blocked');
          expect(merged.output).toBeNull();
          expect(merged.duplicates[0].winner).toBeNull();
        } else {
          const left = duplicatePolicy !== 'keep-last';
          expect(merged.status).toBe('ready');
          expect(merged.counts.outputRows).toBe(2);
          const [head, first, second] = parseCsv(decodeCsv(merged.output!.bytes).text).records;
          expect(head.cells).toEqual(['SKU', 'Name', ...(alignment === 'union' ? ['Cost'] : []), '_source_file']);
          expect(first.cells).toEqual([sku, !left && different ? name + ' B' : name,
            ...(alignment === 'union' ? [left ? '3.00' : ''] : []), left ? 'left.csv' : 'right.csv']);
          expect(second.cells).toEqual([String(serial), 'Other', ...(alignment === 'union' ? [''] : []), 'right.csv']);
          expect(merged.duplicates[0].winner).toEqual({ sourceIndex: left ? 1 : 2, line: 2 });
        }
      },
    ), { seed: seed + 3800, numRuns: 1_000 });
  });

  it('conserves signed cents in both QBO layouts and holds ambiguous dates beside valid calendar clues', () => {
    checkFuzz(fc.property(
      fc.integer({ min: 1, max: 1_000_000 }), fc.integer({ min: 1, max: 1_000_000 }), fc.boolean(), fc.boolean(),
      fc.constantFrom('3col', '4col'), fc.constantFrom('MDY', 'DMY', 'auto'),
      (units, other, negative, ambiguous, layout, dateOrder) => {
        const signed = negative ? -BigInt(units) : BigInt(units);
        const inputDate = ambiguous ? '03/04/2026' : '2026-03-04';
        const clue = dateOrder === 'DMY' ? '15/06/2026' : '06/15/2026';
        const formatted = cents(signed);
        const dollar = negative ? `($${formatted.slice(1)})` : '$' + formatted;
        const input = { filename: 'bank.csv', bytes: csvBytes(['Date', 'Description', 'Amount'], [[clue, 'Payout', cents(BigInt(other))],
          [inputDate, 'Item', dollar]]), dateOrder, layout };
        const result = preflightQbo(input);
        if (ambiguous && dateOrder === 'auto') {
          expect(result.status).toBe('blocked');
          expect(result.chunks).toEqual([]);
          expect(result.diagnostics).toContainEqual(expect.objectContaining({ code: 'date-order-ambiguous', line: 3 }));
        } else {
          expect(result.status).toBe('ready');
          expect(result.chunks).toHaveLength(1);
          const [head, ...rows] = parseCsv(decodeCsv(result.chunks[0].bytes).text).records;
          expect(head.cells).toEqual(layout === '3col' ? ['Date', 'Description', 'Amount'] : ['Date', 'Description', 'Credit', 'Debit']);
          expect(rows[1].cells[0]).toBe(dateOrder === 'DMY' && !ambiguous ? '04/03/2026' : '03/04/2026');
          const actual = rows.map(({ cells }) => layout === '3col' ? cells[2] : cells[2] ? '-' + cells[2] : cells[3]);
          expect(actual).toEqual([cents(BigInt(other)), formatted]);
        }
      },
    ), { seed: seed + 3801, numRuns: 1_000 });
  });

  it('replays strict preset JSON and applies names after reordering source columns', () => {
    checkFuzz(fc.property(
      fc.nat(99_999), fc.integer({ min: 1, max: 1000 }), fc.integer({ min: 0, max: 99 }), fc.boolean(),
      fc.constantFrom(...supplierMapperTargets), fc.constantFrom('none', 'ending-95', 'ending-99', 'nearest-whole'),
      (serial, rate, margin, useMultiplier, target, rounding) => {
        const skuHeader = 'SKU 编码 ' + serial;
        const pricing: SupplierPreset['pricing'] = { sourceCurrency: 'CNY', targetCurrency: 'SAR', fxRate: `${rate}.01`, rounding,
          rule: useMultiplier ? { mode: 'multiplier', multiplier: '1.05' } : { mode: 'target-margin', marginPercent: String(margin) } };
        const preset: SupplierPreset = { version: supplierPresetVersion, name: 'Preset ' + serial, target, pricing, mappings: [
          { header: skuHeader, field: 'sku' as const }, { header: '名称', field: 'name' as const }, { header: 'Unit Cost', field: 'price' as const },
          { header: 'Internal Note', field: 'ignore' as const },
        ] };
        const text = serializeSupplierPreset(preset);
        const replayed = deserializeSupplierPreset(bytes(text));
        expect(replayed).toEqual(preset);
        expect(serializeSupplierPreset(replayed)).toBe(text);
        const reordered = ['Internal Note', '名称', 'Unit Cost', skuHeader];
        expect(applySupplierPreset(replayed, reordered)).toEqual({ target, pricing, overrides: { 1: 'ignore', 2: 'name', 3: 'price', 4: 'sku' } });
        expect(() => applySupplierPreset(replayed, [...reordered, skuHeader.toUpperCase()])).toThrow('ambiguous');
      },
    ), { seed: seed + 3802, numRuns: 750 });
  });
});

describe('A10 exact sheet diff and alt-text synthesis', () => {
  it('conserves signed cents and source evidence across reversals and exact leading-zero keys', () => {
    const amount = fc.bigInt({ min: -(10n ** 28n), max: 10n ** 28n });
    checkFuzz(fc.property(fc.integer({ min: 1, max: 999_999 }), amount, amount, amount, amount, fc.boolean(),
      (identity, first, next, second, last, reorder) => {
        const key = String(identity);
        const zeroKey = '00' + key;
        const baseline = { filename: 'baseline.csv', bytes: csvBytes(['SKU', 'Price'], [[zeroKey, cents(first)],
          [key, cents(second)], ['removed', '10.00']]) };
        const rows = [[key, cents(last)], [zeroKey, cents(next)], ['added', '1.00']];
        const updated = { filename: 'updated.csv', bytes: reorder ? csvBytes(['Price', 'SKU'], rows.map(row => [...row].reverse())) : csvBytes(['SKU', 'Price'], rows) };
        const forward = compareSheets(baseline, updated);
        const reverse = compareSheets(updated, baseline);
        expect(forward.status).toBe('ready');
        expect(reverse.status).toBe('ready');
        expect(forward.summary).toEqual({ ...reverse.summary, added: reverse.summary.removed, removed: reverse.summary.added });
        for (const [id, before, after, lines] of [[zeroKey, first, next, [2, 3]], [key, second, last, [3, 2]]] as const) {
          const forwardRow = forward.rows.find(row => row.key === id)!;
          const reverseRow = reverse.rows.find(row => row.key === id)!;
          expect([forwardRow.baselineLine, forwardRow.updatedLine]).toEqual(lines);
          expect([reverseRow.updatedLine, reverseRow.baselineLine]).toEqual(lines);
          if (before === after) {
            expect([forwardRow.status, reverseRow.status]).toEqual(['unchanged', 'unchanged']);
          } else {
            expect(forwardRow.changes[0]).toMatchObject({ before: cents(before), after: cents(after), deltaCents: (after - before).toString() });
            expect(BigInt(forwardRow.changes[0].deltaCents!) + BigInt(reverseRow.changes[0].deltaCents!)).toBe(0n);
            expect(forwardRow.changes[0].percent).toEqual(before === 0n ? null : {
              numerator: ((after - before) * 100n).toString(), denominator: (before < 0n ? -before : before).toString(),
            });
          }
        }
        expect(forward.rows.find(row => row.key === 'removed')!.changes[0].deltaCents).toBeNull();
        expect(reverse.rows.find(row => row.key === 'removed')!.status).toBe('added');
      },
    ), { seed: seed + 3901, numRuns: 1_600 });
  });

  it('emits deterministic bounded formula-safe EN/AR proposals and never silently changes source values', () => {
    checkFuzz(fc.property(fc.constantFrom('=', '+', '-', '@', '＝', '\t', '\u202e=', ''),
      fc.constantFrom('Stoneware', 'صحن', '杯子', '🛍️'), fc.nat({ max: 160 }), fc.boolean(),
      (prefix, label, width, arabic) => {
        const title = prefix + label.repeat(width + 1);
        const original = ['a', title, 'Orange', 'Harbor', '00123', 'https://images.example.test/cup.jpg', '', '12.3400'];
        const source = { filename: 'catalog.csv', bytes: csvBytes(['Handle', 'Title', 'Option1 Value', 'Vendor', 'Variant SKU',
          'Image Src', 'Image Alt Text', 'Variant Price'], [original]) };
        const options = { platform: 'shopify' as const, language: arabic ? 'ar' as const : 'en' as const };
        const result = auditAltText(source, options);
        expect(result.proposals).toEqual(auditAltText(source, options).proposals);
        expect(result.proposals).toHaveLength(1);
        const { en, ar, after } = result.proposals[0];
        expect(after).toBe(arabic ? ar : en);
        for (const text of [en, ar]) {
          expect(guardSpreadsheetCell(text)).toBe(text);
          expect(Array.from(text).length).toBeLessThanOrEqual(125);
        }
        if (prefix !== '') {
          expect(result).toMatchObject({ status: 'blocked', importCsv: null, rollbackCsv: null });
        } else {
          expect(result.status).toBe('ready');
          expect(parseCsv(decodeCsv(result.importCsv!).text).records[1].cells).toEqual(original.map((cell, i) => i === 6 ? after : cell));
          expect(parseCsv(decodeCsv(result.rollbackCsv!).text).records[1].cells).toEqual(original);
        }
      },
    ), { seed: seed + 3902, numRuns: 1_600 });
  });
});

describe('A12 encoding, native starters, and offline recipes', () => {
  const cp1256 = new Map([['س', 0xd3], ['ع', 0xda], ['و', 0xe6], ['د', 0xcf], ['ي', 0xed], ['ب', 0xc8], ['خ', 0xce], ['ل', 0xe1]]);
  const cp1252 = new Map([['é', 0xe9], ['€', 0x80], ['Š', 0x8a], ['’', 0x92], ['—', 0x97], ['ö', 0xf6], ['©', 0xa9], ['Ÿ', 0x9f]]);
  const cases = ['utf-8', 'utf-8-bom', 'utf-16le', 'utf-16be', 'windows-1256', 'windows-1252'] as const;
  for (const [index, encoding] of cases.entries()) {
    it('re-parses actual ' + encoding + ' bytes with exact cells and custody', async () => {
      const legacy = encoding === 'windows-1256' ? cp1256 : encoding === 'windows-1252' ? cp1252 : undefined;
      const alphabet = legacy ? [...legacy.keys()] : ['🎁', 'è', 'س', 'م', '中', 'ً', 'e\u0301', 'Ö'];
      const rawCharacters = fc.array(fc.constantFrom(...alphabet, '"', ',', ';', '\t', '\r', '\n', ' '), { minLength: 1, maxLength: 18 });
      await checkAsyncFuzz(fc.asyncProperty(fc.constantFrom(...transcodeDelimiters), fc.boolean(),
        fc.array(fc.tuple(fc.integer({ min: 0, max: 9999 }), rawCharacters), { minLength: 1, maxLength: 4 }),
        async (delimiter, bom, data) => {
          const cells = [['SKU', 'Name'], ...data.map(([sku, name]) => [String(sku).padStart(5, '0'), 'Item ' + name.join('') + ' – sample'])];
          if (legacy) for (const row of cells.slice(1)) row[1] = row[1].replace(' – sample', ' - sample');
          const text = Papa.unparse(cells, { delimiter, quotes: true, newline: bom ? '\r\n' : '\n', escapeFormulae: false });
          const isWide = encoding === 'utf-16le' || encoding === 'utf-16be';
          const marked = (encoding === 'utf-8-bom' || (isWide && bom) ? '\uFEFF' : '') + text;
          const source = legacy ? Uint8Array.from(Array.from(text, char => legacy.get(char) ?? char.charCodeAt(0))) :
            encoding === 'utf-16le' ? Buffer.from(marked, 'utf16le') :
            encoding === 'utf-16be' ? Buffer.from(marked, 'utf16le').swap16() : bytes(marked);
          const output = await inspectMojibake(source, legacy ? { sourceEncoding: encoding as SourceEncoding } : {});
          expect(output).toMatchObject({ status: 'ready', encoding, delimiter, rowCount: data.length, diagnostics: [] });
          expect(output.output!.subarray(0, 3)).toEqual(Uint8Array.of(0xef, 0xbb, 0xbf));
          expect(parseCsv(decodeCsv(output.output!).text).records.map(record => record.cells)).toEqual(cells);
          expect(output.custody).toEqual({
            sourceSha256: createHash('sha256').update(source).digest('hex'), sourceByteLength: source.byteLength,
            outputSha256: createHash('sha256').update(output.output!).digest('hex'), outputByteLength: output.output!.byteLength,
          });
        },
      ), { seed: seed + 4000 + index, numRuns: 400 });
    });
  }

  it('replays each built-in starter after any generation order with zero native preflight errors', () => {
    checkFuzz(fc.property(fc.shuffledSubarray([...storeCsvStarterTargets], { minLength: 4, maxLength: 4 }), targets => {
      for (const target of targets) {
        const template = generateStoreCsvStarter(target);
        expect(template).toMatchObject({ status: 'ready', rowCount: 2, diagnostics: [] });
        const source = { filename: template.filename, bytes: template.bytes! };
        if (target === 'salla-v1' || target === 'zid-v1') {
          expect(preflightMenaCatalog({ preset: target, source, strict: true })).toMatchObject({
            status: 'ready', summary: { blockers: 0, reviewRequired: 0, exportedRows: 2 },
          });
        } else {
          const reader = target === 'shopify-products' ? readShopify : readWooCommerceCatalog;
          expect(reader(source.bytes, source.filename).issues).toEqual([]);
        }
        const { records } = parseCsv(decodeCsv(source.bytes).text);
        const sku = records[0].cells.indexOf(target === 'shopify-products' ? 'Variant SKU' : 'SKU');
        expect(records.slice(1).map(({ cells }) => cells[sku])).toEqual(['00123', '00881']);
      }
    }), { seed: seed + 4006, numRuns: 100 });
  });

  it('produces one unmodified argument per shell word for all recipe modes', () => {
    checkFuzz(fc.property(fc.array(fc.constantFrom('a', '1', ' ', "'", 'م', 'é', '_', '-'), { minLength: 1, maxLength: 18 }),
      fc.integer({ min: 0, max: 5 }), (characters, index) => {
        const label = 'Weekly ' + characters.join('') + ' Sales';
        const csv = './' + label + '.csv';
        const xlsx = './' + label + '.xlsx';
        const outDir = './Batches/' + label;
        const requests: CliRecipeInput[] = [
          { mode: 'transcode-utf8', outDir, input: csv, delimiter: 'semicolon', sourceEncoding: 'windows-1256' },
          { mode: 'supplier-map', outDir, input: xlsx, target: 'salla-v1', worksheet: label, sourceCurrency: 'USD',
            targetCurrency: 'SAR', fxRate: '3.75', markupMultiplier: '2', rounding: 'ending-95' },
          { mode: 'merge-files', outDir, sources: [{ path: csv }, { path: xlsx, worksheet: label }], includeSourceFile: true },
          { mode: 'qbo-preflight', outDir, input: csv, dateOrder: 'DMY', layout: '4col', creditDebitConvention: 'bank' },
          { mode: 'sheet-diff', outDir, baseline: csv, updated: xlsx, updatedSheet: label, keyColumn: label },
          { mode: 'alt-text-audit', outDir, source: csv, platform: 'woocommerce', language: 'ar', altColumn: label },
        ];
        for (const shell of ['posix', 'powershell'] as const satisfies readonly RecipeShell[]) {
          const result = buildCliRecipe(requests[index], shell);
          expect(result.ok).toBe(true);
          if (!result.ok) throw new Error(result.message);
          const prefix = 'node --import tsx scripts/repair-cli.ts ';
          expect(result.command.startsWith(prefix)).toBe(true);
          const tail = result.command.slice(prefix.length);
          const tokens = tail.match(shell === 'posix' ? /'(?:[^']|'"'"')*'/gu : /'(?:[^']|'')*'/gu) ?? [];
          expect(tokens.join(' ')).toBe(tail);
          expect(tokens.map(token => token.slice(1, -1).replaceAll(shell === 'posix' ? "'\"'\"'" : "''", "'"))).toEqual(result.args.slice(3));
          expect(result.args).toContain(outDir);
        }
      }), { seed: seed + 4007, numRuns: 600 });
  });

  it('rejects metacharacters in both shell renderers before producing a command', () => {
    checkFuzz(fc.property(fc.constantFrom(';', '|', '&', '$', '\u0060', '%', '\n', '\r', '\0', '“', '’', '‘', '”', '"', '>', '<', '\u202a', '\u2069'),
      fc.integer({ min: 0, max: 999999 }), (character, id) => {
        const input = './data' + character + id + '.csv';
        for (const shell of ['posix', 'powershell'] as const) {
          const result = buildCliRecipe({ mode: 'transcode-utf8', input, outDir: './batch' }, shell);
          expect(result).toMatchObject({ ok: false });
          expect(result).not.toHaveProperty('command');
        }
      }), { seed: seed + 4008, numRuns: 400 });
  });
});

describe('P3-IM seeded byte replay', () => {
  let prior: typeof fuzzExecutions;
  beforeAll(() => {
    prior = { ...fuzzExecutions };
  });

  const workbookPart = 'xl/workbook.xml';
  const workbookRelationships = 'xl/_rels/workbook.xml.rels';
  const sheetPart = (index: number) => 'xl/worksheets/sheet' + index + '.xml';
  const workbookFixture = unzipSync(readFileSync(new URL('../../../fixtures/supplier-delta/synthetic-pricebook.xlsx', import.meta.url)));
  const workbookXml = strFromU8(workbookFixture[workbookPart]);
  const workbookDate = new Date(2026, 0, 1);
  const shopifyHeader = ['Handle', 'Title', 'Variant SKU', 'Variant Price'];
  const genericHeader = ['Column One', 'Column Two', 'Column Three', 'Column Four'];
  const inlineXmlCell = (address: string, value: string) => '<c r="' + address + '" t="inlineStr"><is><t>' + value + '</t></is></c>';
  const worksheetXml = (rows: string) => strToU8(
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<dimension ref="A1:XFD1048576"/><sheetData>' + rows + '</sheetData></worksheet>',
  );
  const zipHeaders = (archive: Uint8Array, path: string) => {
    const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
    const end = archive.byteLength - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    for (let central = view.getUint32(end + 16, true); central < end;) {
      expect(view.getUint32(central, true)).toBe(0x02014b50);
      const nameLength = view.getUint16(central + 28, true);
      const name = strFromU8(archive.subarray(central + 46, central + 46 + nameLength));
      if (name === path) {
        const local = view.getUint32(central + 42, true);
        expect(view.getUint32(local, true)).toBe(0x04034b50);
        return { view, central, local, data: local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true) };
      }
      central += 46 + nameLength + view.getUint16(central + 30, true) + view.getUint16(central + 32, true);
    }
    throw new Error('Missing ZIP entry ' + path);
  };

  it('inspects exact sparse worksheet metadata and selects the best visible schema in workbook order', () => {
    checkFuzz(fc.property(
      fc.nat(999_999), fc.integer({ min: 4, max: 1_048_576 }), fc.boolean(), fc.boolean(),
      fc.constantFrom('earlier-match', 'later-match', 'visible-tie', 'hidden-only'),
      (id, line, wide, hideCover, layout) => {
        const sku = '000' + id;
        const names = ['Instructions', '商品 ' + id, 'أسعار ' + id, 'Hidden_Notes', 'Archived_Notes'];
        const metadata = workbookXml.replace('Q4_Prices', names[1]).replace('Q3_Prices', names[2])
          .replace('name="Instructions"', hideCover ? 'name="Instructions" state="hidden"' : 'name="Instructions"');
        const cover = worksheetXml('<row r="1"><c r="F1"/></row>');
        const dataFor = (header: string[]) => {
          const columns = ['A', 'B', 'C', 'D'];
          const row = ['item-' + id, '中文 عربي café', sku, '0012.5000'];
          return worksheetXml('<row r="1">' + header.map((value, index) => inlineXmlCell(columns[index] + '1', value)).join('') +
            '</row><row r="3"><c r="F3"/></row><row r="' + line + '">' +
            row.map((value, index) => inlineXmlCell(columns[index] + line, value)).join('') +
            (wide ? inlineXmlCell('H' + line, '备注') : '') + '<c r="J' + line + '"/></row>');
        };
        const generic = dataFor(genericHeader);
        const matched = dataFor(shopifyHeader);
        const earlierMatches = layout === 'earlier-match' || layout === 'visible-tie';
        const laterMatches = layout === 'later-match' || layout === 'visible-tie';
        const archive = zipSync({
          ...workbookFixture, [workbookPart]: strToU8(metadata), [sheetPart(1)]: cover,
          [sheetPart(2)]: earlierMatches ? matched : generic, [sheetPart(3)]: laterMatches ? matched : generic,
          [sheetPart(4)]: matched, [sheetPart(5)]: matched,
        }, { mtime: workbookDate });
        const inspection = inspectWorkbook(archive);
        expect(inspection.worksheets.map(({ name, visibility }) => [name, visibility])).toEqual([
          [names[0], hideCover ? 'hidden' : 'visible'], [names[1], 'visible'], [names[2], 'visible'],
          [names[3], 'hidden'], [names[4], 'veryHidden'],
        ]);
        expect(inspection.recommendedSheet).toBe(layout === 'later-match' ? names[2] : names[1]);
        const [empty, earlier, later, hidden, archived] = inspection.worksheets;
        expect(empty).toMatchObject({ rowCount: 0, columnCount: 0, schema: 'generic-csv', headerMatchScore: 0, rows: [] });
        expect(hidden.headerMatchScore).toBeGreaterThan(0);
        for (const [sheet, matches] of [[earlier, earlierMatches], [later, laterMatches], [hidden, true], [archived, true]] as const) {
          expect(sheet).toMatchObject({
            rowCount: 2, columnCount: wide ? 8 : 4, schema: matches ? 'shopify-products' : 'generic-csv',
            headerMatchScore: matches ? hidden.headerMatchScore : 0,
          });
          expect(sheet.rows.map(row => row.line)).toEqual([1, line]);
          expect(sheet.rows[0].cells.map(cell => cell.value)).toEqual(matches ? shopifyHeader : genericHeader);
          expect(sheet.rows[1].cells[2]).toEqual({ value: sku, kind: 'text' });
        }
      },
    ), { seed: seed + 4100, numRuns: 660 });
  }, 120_000);

  it('rejects tampered ZIP headers, CRCs, content and workbook relationships starting from a readable archive', () => {
    checkFuzz(fc.property(
      fc.nat(999_999), fc.integer({ min: 1, max: 255 }),
      fc.constantFrom('content', 'local-crc', 'central-crc', 'both-crcs', 'name', 'orphan', 'external'),
      (id, mask, damage) => {
        const exactName = 'Catalog-' + id;
        const entries: Record<string, Uint8Array> = {
          ...workbookFixture, [workbookPart]: strToU8(workbookXml.replace('Q4_Prices', exactName)),
        };
        const control = zipSync(entries, { level: 0, mtime: workbookDate });
        expect(inspectWorkbook(control).worksheets[1].name).toBe(exactName);
        if (damage === 'orphan' || damage === 'external') {
          const inner = strFromU8(entries[workbookRelationships]);
          entries[workbookRelationships] = strToU8(damage === 'orphan'
            ? inner.replace('worksheets/sheet2.xml', 'worksheets/absent.xml')
            : inner.replace('Target="worksheets/sheet2.xml"', 'Target="https://example.invalid/sheet.xml" TargetMode="External"'));
          const rebuilt = zipSync(entries, { level: 6, mtime: workbookDate });
          expect(() => inspectWorkbook(rebuilt)).toThrow(damage === 'external' ? 'external-xlsx-relationship' : 'invalid-xlsx');
        } else {
          const { view, central, local, data } = zipHeaders(control, workbookPart);
          if (damage === 'content') {
            // Change a name character in stored XML without invalidating the XML itself.
            const nameOffset = strFromU8(entries[workbookPart]).indexOf(exactName);
            expect(control[data + nameOffset]).toBe(0x43);
            control[data + nameOffset] = 0x44;
          } else if (damage === 'name') {
            control[local + 30] ^= mask;
          } else {
            if (damage !== 'central-crc') view.setUint32(local + 14, view.getUint32(local + 14, true) ^ mask, true);
            if (damage !== 'local-crc') view.setUint32(central + 16, view.getUint32(central + 16, true) ^ mask, true);
          }
          expect(() => inspectWorkbook(control)).toThrow('invalid-xlsx');
        }
      },
    ), { seed: seed + 4101, numRuns: 480 });
  }, 120_000);

  it('holds archives with any encryption flag in either ZIP header before attempting worksheet reads', () => {
    checkFuzz(fc.property(
      fc.nat(999_999), fc.constantFrom(0, 6), fc.constantFrom('local', 'central', 'both'),
      fc.constantFrom(0x0001, 0x0040, 0x2000), fc.integer({ min: 1, max: 5 }),
      (id, level, side, flag, index) => {
        const exactName = 'P3-' + id;
        const archive = zipSync({ ...workbookFixture, [workbookPart]: strToU8(workbookXml.replace('Q4_Prices', exactName)) },
          { level, mtime: workbookDate });
        expect(inspectWorkbook(archive).worksheets[1].name).toBe(exactName);
        const { view, local, central } = zipHeaders(archive, sheetPart(index));
        if (side !== 'central') view.setUint16(local + 6, view.getUint16(local + 6, true) | flag, true);
        if (side !== 'local') view.setUint16(central + 8, view.getUint16(central + 8, true) | flag, true);
        expect(() => inspectWorkbook(archive)).toThrow('encrypted-workbook');
      },
    ), { seed: seed + 4102, numRuns: 500 });
  }, 120_000);

  const cp1256Bytes = { 'س': 0xd3, 'ع': 0xda, 'ر': 0xd1, 'ب': 0xc8, 'ي': 0xed, 'م': 0xe3 };
  const cp1252Bytes = { 'é': 0xe9, '€': 0x80, 'œ': 0x9c, '’': 0x92, '—': 0x97, 'ö': 0xf6 };
  const encodings = ['utf-8', 'utf-16le', 'utf-16be', 'windows-1256', 'windows-1252'] as const;
  for (const [index, encoding] of encodings.entries()) {
    it('detects CSV and TSV delimiters from actual ' + encoding + ' bytes and confirms ambiguous code pages', async () => {
      // This encoder uses pinned code-page bytes and Node buffers, independent of the native decoder under test.
      const codePage: Readonly<Record<string, number>> | undefined =
        encoding === 'windows-1256' ? cp1256Bytes : encoding === 'windows-1252' ? cp1252Bytes : undefined;
      const alphabet = codePage ? Object.keys(codePage) : ['عربي', '中文', 'Café', 'e\u0301', '🎁'];
      await checkAsyncFuzz(fc.asyncProperty(
        fc.constantFrom(',', '\t'), fc.constantFrom('\n', '\r\n', '\r'), fc.boolean(), fc.nat(999_999),
        fc.array(fc.constantFrom(...alphabet, '"', '\n', '\t', ',', ';'), { minLength: 1, maxLength: 12 }),
        async (delimiter, newline, bom, id, tokens) => {
          const sku = '000' + id;
          const cells = [
            ['SKU', 'Name', 'Amount'],
            [sku, alphabet[0] + ' ' + tokens.join(''), '-12.50'],
            [sku + '-B', ' ' + alphabet.at(-1) + ' "', '0001.2500'],
          ];
          const text = cells.map(row => row.map(cell => '"' + cell.replaceAll('"', '""') + '"').join(delimiter)).join(newline);
          const marked = bom && !codePage ? '\uFEFF' + text : text;
          const source = codePage ? Uint8Array.from(Array.from(text, symbol => codePage[symbol] ?? symbol.charCodeAt(0))) :
            encoding === 'utf-16le' ? Buffer.from(marked, 'utf16le') :
            encoding === 'utf-16be' ? Buffer.from(marked, 'utf16le').swap16() : Buffer.from(marked, 'utf8');
          const sourceSha256 = createHash('sha256').update(source).digest('hex');
          const auto = await inspectMojibake(source);
          if (codePage) {
            expect(auto).toMatchObject({
              status: 'blocked', encoding: null, delimiter: null, output: null,
              encodingCandidates: ['windows-1256', 'windows-1252'],
              diagnostics: [{ code: 'ambiguous-encoding', line: null, column: null }],
            });
            expect(auto.custody).toEqual({ sourceSha256, sourceByteLength: source.byteLength });
          }
          const ready = codePage ? await inspectMojibake(source, { sourceEncoding: encoding }) : auto;
          expect(ready).toMatchObject({
            status: 'ready', encoding: encoding === 'utf-8' && bom ? 'utf-8-bom' : encoding,
            encodingCandidates: [], delimiter, rowCount: 2, columnCount: 3, diagnostics: [],
          });
          expect(ready.output!.subarray(0, 3)).toEqual(Uint8Array.of(0xef, 0xbb, 0xbf));
          const reparsed = parseCsv(new TextDecoder('utf-8', { fatal: true }).decode(ready.output!), ',');
          expect(reparsed.records.map(({ cells }) => cells)).toEqual(cells);
          expect(ready.custody).toEqual({
            sourceSha256, sourceByteLength: source.byteLength,
            outputSha256: createHash('sha256').update(ready.output!).digest('hex'), outputByteLength: ready.output!.byteLength,
          });
        },
      ), { seed: seed + 4103 + index, numRuns: 320 });
    });
  }

  it('undoes multiple inline edits across native CSV parts and replays the exact exported bytes', () => {
    checkFuzz(fc.property(
      fc.constantFrom('salla-v1', 'zid-v1'), fc.nat(999_999), fc.nat(9999),
      fc.constantFrom('', '\r', '\n', '\r\n'), fc.boolean(), fc.boolean(), fc.integer({ min: 1, max: 2 }),
      (preset, id, fraction, embeddedLine, bom, reverse, maxRowsPerChunk) => {
        const header = [menaCatalogHeaders[preset].name[0], 'Price', 'SKU'];
        const sku = '000' + id;
        const title = embeddedLine ? 'عطر' + embeddedLine + 'فاخر' : 'عطر فاخر';
        const sourceRows = [[title, '', sku], ['قهوة', '', sku + '-ب']];
        const filename = 'catalog-' + id + '.csv';
        const text = Papa.unparse([header, ...sourceRows], { newline: '\n' });
        const source = { filename, bytes: bytes((bom ? '\uFEFF' : '') + text) };
        const ledger = createInlineRepairLedger({ preset, source, maxRowsPerChunk });
        const prices = ['000' + id + '.' + String(fraction).padStart(4, '0'), '0.00'];
        const lines = [2, embeddedLine ? 4 : 3];
        const patches = lines.map((rowNumber, index) => ({
          target: { rowNumber, column: 'Price' }, kind: 'missing-price' as const, before: '', after: prices[index],
        }));
        if (reverse) patches.reverse();
        const first = ledger.apply(patches[0]);
        if (!first.ok) throw new Error(first.reason);
        const second = first.ledger.apply(patches[1]);
        if (!second.ok) throw new Error(second.reason);
        const ready = second.ledger;
        expect(ready.result).toMatchObject({ status: 'ready', summary: { exportedRows: 2 } });
        expect(ready.result.parts).toHaveLength(3 - maxRowsPerChunk);
        const exportedRows = ready.result.parts.flatMap(part => {
          expect(part.bytes.subarray(0, 3)).toEqual(Uint8Array.of(0xef, 0xbb, 0xbf));
          const [firstRow, ...data] = parseCsv(decodeCsv(part.bytes).text).records;
          expect(firstRow.cells).toEqual(header);
          return data.map(({ cells }) => cells);
        });
        expect(exportedRows).toEqual(sourceRows.map(([name, , key], index) => [name, prices[index], key]));
        const rollback = ready.artifact('original-rollback').bytes;
        expect(rollback).toEqual(source.bytes);
        expect(parseCsv(decodeCsv(rollback).text).records.map(({ cells }) => cells)).toEqual([header, ...sourceRows]);
        const audit = ready.artifact('inline-audit-csv').bytes;
        expect(parseCsv(decodeCsv(audit).text).records.slice(1).map(({ cells }) => cells)).toEqual(patches.map(
          ({ target, kind, before, after }) => [String(target.rowNumber), target.column, kind, before, after, after, before],
        ));

        const partial = ready.undo();
        if (!partial.ok) throw new Error(partial.reason);
        expect(partial.ledger.result).toMatchObject({ status: 'blocked', parts: [] });
        expect(partial.ledger.result.diagnostics).toContainEqual(expect.objectContaining({
          code: 'missing-price', rowNumber: patches[1].target.rowNumber, before: '',
        }));
        expect(partial.ledger.artifact('inline-audit-csv').bytes).toEqual(first.ledger.artifact('inline-audit-csv').bytes);
        expect(() => partial.ledger.artifact('original-rollback')).toThrow('held');
        const undone = partial.ledger.undo();
        if (!undone.ok) throw new Error(undone.reason);
        expect(undone.ledger.result).toEqual(ledger.result);
        expect(undone.ledger.artifact('inline-audit-csv').bytes).toEqual(ledger.artifact('inline-audit-csv').bytes);
        const replayFirst = undone.ledger.redo();
        if (!replayFirst.ok) throw new Error(replayFirst.reason);
        const replaySecond = replayFirst.ledger.redo();
        if (!replaySecond.ok) throw new Error(replaySecond.reason);
        expect(replaySecond.ledger.result.parts).toEqual(ready.result.parts);
        expect(replaySecond.ledger.artifact('inline-audit-csv').bytes).toEqual(audit);
        expect(replaySecond.ledger.artifact('original-rollback').bytes).toEqual(rollback);
      },
    ), { seed: seed + 4108, numRuns: 420 });
  }, 120_000);

  it('reopens the source for simple-home inline apply, undo and repeat without stale CSV bytes', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.nat(999_999), fc.bigInt({ min: 0n, max: 100_000_000n }), fc.constantFrom('قهوة', '咖啡', 'Café'), fc.boolean(),
      async (id, amount, title, bom) => {
        const header = ['Handle', 'Title', 'Variant SKU', 'Variant Price'];
        const rows = [['item-' + id, title, '000' + id, 'check-price'], ['other-' + id, 'Tea', '000' + id + '-B', '10.00']];
        const source = { filename: 'product-' + id + '.csv', bytes: bytes((bom ? '\uFEFF' : '') + Papa.unparse([header, ...rows])) };
        const initial = await analyzeSimpleFile(source);
        expect(initial).toMatchObject({ status: 'blocked', fixedCsvBytes: null });
        const blocker = initial.blockingItems.find(item => item.titleKey === 'price-invalid');
        expect(blocker).toMatchObject({ row: 2, column: 'Variant Price', canEdit: true });
        const location = { row: blocker!.row, column: blocker!.column };
        if (amount === 0n) {
          const zeroEdit = await analyzeSimpleFile(source, { edits: [{ ...location, value: '0.00' }] });
          expect(zeroEdit).toMatchObject({ status: 'blocked', fixedCsvBytes: null, buildFixedXlsx: null,
            blockingItems: [{ ...location, code: 'active-zero-price', rawToken: '0.00', canEdit: true }],
            rollbackCsvBytes: source.bytes });
        }
        const value = cents(amount === 0n ? 1n : amount);
        const edits = [{ ...location, value }];
        const applied = await analyzeSimpleFile(source, { edits });
        expect(applied).toMatchObject({ status: 'pass', blockingItems: [] });
        expect(parseCsv(decodeCsv(applied.fixedCsvBytes!).text).records.map(({ cells }) => cells))
          .toEqual([header, [...rows[0].slice(0, 3), value], rows[1]]);
        const undone = await analyzeSimpleFile(source, { edits: edits.slice(0, -1) });
        expect(undone).toMatchObject({ status: 'blocked', fixedCsvBytes: null, blockingItems: initial.blockingItems });
        expect(undone.rollbackCsvBytes).toEqual(source.bytes);
        expect((await analyzeSimpleFile(source, { edits })).fixedCsvBytes).toEqual(applied.fixedCsvBytes);
      },
    ), { seed: seed + 4109, numRuns: 300 });
  }, 120_000);

  it('writes the held review as valid XML with literal text, safe formula prefixes and exact SKUs', async () => {
    const xmlParser = new XMLParser({ ignoreAttributes: false, trimValues: false, parseTagValue: false });
    await checkAsyncFuzz(fc.asyncProperty(
      fc.nat(999_999),
      fc.constantFrom('=', '+', '-', '@', '＝', '＋', '－', '＠', '\t='),
      fc.constantFrom('\0', '\u0007', '\u000b', '\u001f', '\ufffe', '\uffff', '\ud800', '\udfff'),
      fc.constantFrom('مرحبا', '茶具', 'Café', '🎁'),
      async (id, prefix, invalidXml, label) => {
        const sku = '000' + id;
        const input = 'Handle,Title,Variant SKU,Variant Price\nitem-' + id + ',' + label + ',' + sku + ',check-price';
        const review = await analyzeSimpleFile({ filename: 'catalog-' + id + '.csv', bytes: bytes(input) });
        expect(review).toMatchObject({ status: 'blocked', fixedCsvBytes: null });
        expect(review.reviewXlsxFilename).toMatch(/\.xlsx$/);
        const literalFormula = prefix + 'SUM(1,2)';
        const visibleDetail = label + '\t</t><f>SUM(1,2)</f><t>\n&A "<x>" _x0041_';
        const unsafeDetail = visibleDetail + invalidXml;
        const output = review.buildReviewXlsx({
          sheetName: 'Review & ' + id, rowHeader: 'Row', actionHeader: 'Action', columnHeader: 'Column', detailsHeader: 'Details',
          formatTitle: () => literalFormula, formatDetail: () => unsafeDetail,
        });
        const entries = unzipSync(output);
        for (const xmlBytes of Object.values(entries)) {
          const xml = new TextDecoder('utf-8', { fatal: true }).decode(xmlBytes);
          expect(XMLValidator.validate(xml)).toBe(true);
          expect(xml).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u);
        }
        const worksheetXml = strFromU8(entries['xl/worksheets/sheet1.xml']);
        const { worksheet } = xmlParser.parse(worksheetXml);
        const rows = worksheet.sheetData.row;
        expect(rows).toHaveLength(2);
        expect(rows.every((row: { c: { '@_t'?: string; f?: unknown }[] }) =>
          row.c.every(cell => cell['@_t'] === 'inlineStr' && cell.f === undefined))).toBe(true);
        expect(worksheetXml).toContain('&lt;/t&gt;&lt;f&gt;SUM(1,2)&lt;/f&gt;&lt;t&gt;');
        expect(worksheetXml).toContain('_x005F_x0041_');
        expect(worksheetXml).not.toContain('\uFFFD');
        const [sheet] = openWorkbook(output).readSheets('Review & ' + id);
        const row = sheet.rows[1].cells;
        expect(row[1]).toEqual({ value: literalFormula, kind: 'text' });
        expect(row[3].value).toContain(visibleDetail);
        expect(row[6]).toEqual({ value: sku, kind: 'text' });
      },
    ), { seed: seed + 4110, numRuns: 340 });
  });

  it('accounts for 4,300 new accepted cases with zero discards', () => {
    const added = {
      accepted: fuzzExecutions.accepted - prior.accepted,
      discarded: fuzzExecutions.discarded - prior.discarded,
      properties: fuzzExecutions.properties - prior.properties,
    };
    expect(added).toEqual({ accepted: 4_300, discarded: 0, properties: 11 });
    console.info('P3-IM deterministic fuzz: 4,300 accepted, 0 discarded across 11 properties.');
  });
});

describe('P4-IM seeded header and variant replay', () => {
  let prior: typeof fuzzExecutions;
  beforeAll(() => { prior = { ...fuzzExecutions }; });

  const headerLayouts = fc.constantFrom(
    ['Handle', 'Title', 'Variant SKU', 'Variant Price'],
    ['URL handle', 'Title', 'SKU', 'Price'],
    ['Product Name', 'SKU', 'Price'],
    ['اسم المنتج', 'رمز المنتج (SKU)', 'السعر'],
    ['اسم المنتج بالعربي', 'رمز المخزون (SKU)', 'السعر'],
    ['商品编码', '商品名称', '单价', '库存'],
    ['رمز المنتج', 'اسم المنتج', 'السعر'],
    ['Date', 'Description', 'Amount'],
    ['تاريخ المعاملة', 'الوصف', 'المبلغ'],
    ['交易日期', '摘要', '交易金额'],
    ['Gross', 'Fee', 'Net', 'Currency'],
  );
  const noteLabel = fc.constantFrom('Notes:', 'ملاحظات:', '备注：');
  const normalizedPairs = fc.constantFrom(
    ['  Ocean  Blue ', 'ocean blue', 'Forest green'],
    ['  أخضر   فاتح ', 'أخضر فاتح', 'أزرق'],
    ['白  瓷', ' 白 瓷 ', '青瓷'],
  );
  const blank = fc.constantFrom('', ' ', '\t');

  it('finds literal commerce and accounting headers after zero to eight notes in three languages', () => {
    checkFuzz(fc.property(
      headerLayouts, fc.array(fc.tuple(noteLabel, fc.constantFrom('empty', 'combined', 'split')), { maxLength: 8 }), fc.nat(999_999),
      fc.nat(9), fc.boolean(),
      (layout, notes, id, rotation, padHeaders) => {
        const offset = rotation % layout.length;
        const header = [...layout.slice(offset), ...layout.slice(0, offset)]
          .map(label => padHeaders ? ` ${label} ` : label);
        const prefix = notes.map(([label, display], index) => {
          const value = `export ${id}-${index}`;
          if (display === 'empty') return ['', ''];
          return display === 'combined' ? [`${label} ${value}`] : [label, value];
        });
        const data = [`00123-${id}`, 'Tea set', '10.50', '12'].slice(0, header.length);
        expect(detectHeaderRowIndex([...prefix, header, data])).toBe(prefix.length);
        expect(detectHeaderRowIndex([header, data, ...prefix])).toBe(0);
      },
    ), { seed: seed + 4200, numRuns: 950 });
  });

  it('keeps recognized row zero and rejects ambiguous, unsafe or out-of-range header promotion', () => {
    checkFuzz(fc.property(
      headerLayouts, noteLabel, fc.nat(999_999), fc.integer({ min: 16, max: 21 }),
      fc.constantFrom(' Variant   SKU ', 'SKU'), fc.boolean(),
      (firstHeader, label, id, overLimit, repeatedSku, noteFirst) => {
        const catalogHeader = ['Handle', 'Title', 'Variant SKU', 'Variant Price'];
        const note = [`${label} export ${id}`];
        const product = [`teapot-${id}`, 'Tea set', '00123', '10.50'];
        const bankHeader = ['Date', 'Description', 'Credit', 'Debit'];
        expect(detectHeaderRowIndex([firstHeader, product, catalogHeader, bankHeader])).toBe(0);
        expect(detectHeaderRowIndex([...(noteFirst ? [note] : []), product, catalogHeader, product])).toBeUndefined();
        expect(detectHeaderRowIndex([note, ['=HYPERLINK("https://example.invalid")'], catalogHeader, product])).toBeUndefined();
        expect(detectHeaderRowIndex([note, [...catalogHeader, repeatedSku], [...product, '00999']])).toBeUndefined();
        expect(detectHeaderRowIndex([note, catalogHeader, bankHeader, product])).toBeUndefined();
        const excessivePrefix = Array.from({ length: overLimit }, (_, index) => [`${label} ${id}-${index}`]);
        expect(detectHeaderRowIndex([...excessivePrefix, catalogHeader, product])).toBeUndefined();
      },
    ), { seed: seed + 4201, numRuns: 850 });
  });

  it('checks one to three Shopify option dimensions with physical evidence and exact handle scope', () => {
    checkFuzz(fc.property(
      fc.integer({ min: 1, max: 3 }), normalizedPairs, blank, fc.integer({ min: 2, max: 1_000_000 }),
      fc.integer({ min: 1, max: 300 }), fc.boolean(), fc.boolean(),
      (depth, [original, equivalent, alternate], empty, firstLine, gap, missingTitle, newSchema) => {
        const valueColumns = Array.from({ length: depth }, (_, index) => `Option${index + 1} ${newSchema ? 'value' : 'Value'}`);
        const headers = [newSchema ? 'URL handle' : 'Handle', 'Title', newSchema ? 'SKU' : 'Variant SKU',
          newSchema ? 'Price' : 'Variant Price', newSchema ? 'Product image URL' : 'Image Src', ...valueColumns];
        const handle = `tea-set-${firstLine}`;
        const optionTail = ['Medium', 'Matte'].slice(0, depth - 1);
        const tuple = [original, ...optionTail];
        const distinct = depth === 1 ? [alternate] : [original, 'Large', ...optionTail.slice(1)];
        const missing = [...distinct.slice(0, -1), empty];
        const rows = [
          { line: firstLine, cells: [handle, missingTitle ? empty : 'Tea Set', '00123', '10.50', '', ...tuple] },
          { line: firstLine + gap, cells: [handle, '', '00124', '10.50', '', ...distinct] },
          { line: firstLine + 2 * gap, cells: [handle, '', '', '', 'https://example.invalid/detail.jpg'] },
          { line: firstLine + 3 * gap, cells: [handle, '', '00125', '11.50', '', equivalent, ...optionTail] },
          { line: firstLine + 4 * gap, cells: [handle, '', '00126', '11.50', '', ...missing] },
          { line: firstLine + 5 * gap, cells: [handle.toUpperCase(), 'Another set', '00127', '12.00', '', ...tuple] },
          { line: firstLine + 6 * gap, cells: ['single', 'Single product', '00128', '12.00', '', 'Default Title'] },
          { line: firstLine + 7 * gap, cells: ['no-options', 'Without options', '00129', '12.00'] },
        ];
        const issues = auditVariantMatrix({ platform: 'shopify-products', headers, rows });
        expect(issues.map(({ code, rowNumber, column }) => [code, rowNumber, column])).toEqual([
          ...(missingTitle ? [['variant-missing-parent-title', firstLine, 'Title']] : []),
          ['variant-duplicate-options', rows[3].line, valueColumns[0]],
          ['variant-missing-option', rows[4].line, valueColumns[depth - 1]],
        ]);
        expect(issues.find(({ code }) => code === 'variant-duplicate-options')).toMatchObject({
          rawValue: equivalent, relatedRow: firstLine,
        });
      },
    ), { seed: seed + 4202, numRuns: 950 });
  });

  it('requires explicit Salla and Zid parent evidence and retains localized variant findings', () => {
    checkFuzz(fc.property(
      fc.constantFrom('salla-v1', 'zid-v1'), fc.constantFrom('shared-id', 'parent-id', 'parent-sku'), fc.boolean(),
      normalizedPairs, blank, fc.integer({ min: 2, max: 1_000_000 }), fc.integer({ min: 1, max: 300 }),
      fc.boolean(), fc.boolean(),
      (platform, link, arabic, [original, equivalent, alternate], empty, firstLine, gap, missingTitle, reverse) => {
        const aliases = menaCatalogHeaders[platform];
        const locale = Number(arabic);
        const name = aliases.name[locale];
        const sku = aliases.sku[locale];
        const option = aliases.variant[locale];
        const size = aliases.size[locale];
        const productId = arabic ? 'معرف المنتج' : 'Product ID';
        const parent = link === 'parent-sku' ? (arabic ? 'رمز المنتج الأب' : 'Parent SKU')
          : (arabic ? 'معرف المنتج الأب' : 'Parent ID');
        const headers = [name, sku, option, size, ...(link === 'parent-sku' ? [parent] : [productId]),
          ...(link === 'parent-id' ? [parent] : [])];
        const shared = link === 'shared-id';
        const groupId = `group-${firstLine}`;
        const parentKey = link === 'parent-sku' ? '00123' : groupId;
        const parentName = missingTitle ? empty : (arabic ? 'طقم شاي' : 'Tea Set');
        const groupCells = (id: string, parentReference = '') => {
          if (link === 'parent-sku') return [parentReference];
          return shared ? [id] : [id, parentReference];
        };
        const childLinks = (id: string) => shared ? groupCells(groupId) : groupCells(id, parentKey);
        const row = (offset: number, cells: string[]) => ({ line: firstLine + offset * gap, cells: reverse ? cells.reverse() : cells });
        const rows = [
          row(0, [parentName, '00123', shared ? original : '', shared ? 'Large' : '', ...groupCells(groupId)]),
          row(1, ['', '00124', shared ? alternate : original, 'Large', ...childLinks('a')]),
          row(2, ['', '00125', equivalent, 'Large', ...childLinks('b')]),
          row(3, ['', '00126', alternate, empty, ...childLinks('c')]),
          row(4, ['Standalone', '00127', equivalent, 'Large', ...groupCells('unrelated')]),
        ];
        if (reverse) headers.reverse();
        const issues = auditVariantMatrix({ platform, headers, rows });
        expect(issues.map(({ code, rowNumber, column }) => [code, rowNumber, column])).toEqual([
          ...(missingTitle ? [['variant-missing-parent-title', firstLine, name]] : []),
          ['variant-duplicate-options', rows[2].line, option],
          ['variant-missing-option', rows[3].line, size],
        ]);
        expect(issues.find(({ code }) => code === 'variant-duplicate-options')).toMatchObject({
          rawValue: equivalent, relatedRow: rows[shared ? 0 : 1].line,
        });
        const withoutLinks = [name, sku, option, size];
        expect(auditVariantMatrix({ platform, headers: withoutLinks, rows: rows.slice(1, 3).map(({ line }) => ({
          line, cells: ['Tea Set', '00123', equivalent, 'Large'],
        })) })).toEqual([]);
      },
    ), { seed: seed + 4203, numRuns: 850 });
  });

  it('carries sparse workbook row numbers into a reopened review and an inline repair', async () => {
    const columns = ['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price'];
    const part = 'xl/worksheets/sheet1.xml';
    await checkAsyncFuzz(fc.asyncProperty(
      fc.array(noteLabel, { maxLength: 8 }), fc.nat(7), fc.integer({ min: 1, max: 400 }),
      fc.integer({ min: 1, max: 1_000_000 }), fc.constantFrom('Tea set', 'طقم شاي', '茶具'),
      normalizedPairs, fc.boolean(),
      async (notes, offset, gap, id, name, [original, equivalent, alternate], missing) => {
        const handle = `pot-${id}`;
        const matrix = [
          ...notes.map((label, index) => [`${label} catalog ${index}-${id}`]),
          columns,
          [handle, name, 'Color', original, '00123', '10.50'],
          [handle, '', '', missing ? '' : equivalent, '00124', '11.50'],
        ];
        const headerLine = notes.length + offset + 1;
        const firstLine = headerLine + gap;
        const flaggedLine = firstLine + gap;
        const lines = [...notes.map((_, index) => index + 1), headerLine, firstLine, flaggedLine];
        const entries = unzipSync(buildSimpleXlsx('Catalog', matrix[0], matrix.slice(1).map(cells => ({ cells }))));
        entries[part] = strToU8(strFromU8(entries[part]).replace(/<row r="(\d+)">(.*?)<\/row>/g, (_, ordinal, cells) => {
          const line = lines[Number(ordinal) - 1];
          const placed = cells.replace(/r="([A-Z]+)\d+"/g, (_: string, column: string) => `r="${column}${line}"`);
          return `<row r="${line}">${placed}</row>`;
        }));
        const archive = zipSync(entries, { mtime: new Date(2026, 0, 1) });
        const source = { filename: `catalog-${id}.xlsx`, bytes: archive };
        const result = await analyzeSimpleFile(source);
        const code = missing ? 'variant-missing-option' : 'variant-duplicate-options';
        expect(result).toMatchObject({ status: 'blocked', activeWorksheet: 'Catalog', platform: 'shopify-products',
          rowCount: 2, blockedRowCount: 1, fixedCsvBytes: null, buildFixedXlsx: null });
        expect(result.blockingItems).toHaveLength(1);
        expect(result.blockingItems[0]).toMatchObject({ code, row: flaggedLine, column: 'Option1 Value', canEdit: true });
        if (!missing) expect(result.blockingItems[0]).toMatchObject({ rawToken: equivalent, relatedRow: firstLine });
        const review = result.buildReviewXlsx({
          sheetName: 'Source review', rowHeader: 'Row', actionHeader: 'Action', columnHeader: 'Column', detailsHeader: 'Details',
          formatTitle: item => item.code, formatDetail: item => item.detail,
        });
        const [sheet] = openWorkbook(review).readSheets('Source review');
        const [reviewHeader, flagged, clean] = sheet.rows.map(({ cells }) => cells.map(({ value }) => value));
        expect(sheet.rows).toHaveLength(3);
        expect(reviewHeader).toEqual(['Row', 'Action', 'Column', 'Details', ...columns]);
        expect(flagged.slice(0, 3)).toEqual([String(flaggedLine), code, 'Option1 Value']);
        expect(flagged.slice(4)).toEqual(matrix.at(-1));
        expect(clean).toEqual([String(firstLine), '', '', '', ...matrix.at(-2)!]);
        expect(sheet.rows[2].cells[8]).toEqual({ value: '00123', kind: 'text' });

        const repaired = await analyzeSimpleFile(source, { edits: [{ row: flaggedLine, column: 'Option1 Value', value: alternate }] });
        expect(repaired).toMatchObject({ status: 'pass', rowCount: 2, blockingItems: [] });
        expect(parseCsv(decodeCsv(repaired.fixedCsvBytes!).text).records.map(({ cells }) => cells)).toEqual([
          columns, matrix.at(-2), [handle, '', '', alternate, '00124', '11.50'],
        ]);
      },
    ), { seed: seed + 4204, numRuns: 400 });
  }, 120_000);

  it('retains CSV lines for both variant and price issues after notes and a quoted newline', async () => {
    const headers = ['Handle', 'Title', 'Option1 Value', 'Variant SKU', 'Variant Price'];
    await checkAsyncFuzz(fc.asyncProperty(
      fc.array(noteLabel, { maxLength: 8 }), fc.nat(999_999), normalizedPairs,
      fc.constantFrom('\n', '\r\n'), fc.boolean(), fc.constantFrom('Tea set', 'طقم شاي', '茶具'),
      async (notes, id, [original, equivalent, alternate], newline, bom, label) => {
        const handle = `teapot-${id}`;
        const rows = [
          [handle, `${label},${newline}20 cm`, original, '00123', '10.50'],
          [handle, '', equivalent, '00124', '11.50'],
          [`other-${id}`, label, '', '00125', 'check-price'],
        ];
        const preamble = notes.map(note => [`${note} catalog, ${id}`]);
        const source = { filename: `catalog-${id}.csv`, bytes: bytes((bom ? '\uFEFF' : '') +
          Papa.unparse([...preamble, headers, ...rows], { newline })) };
        const firstLine = notes.length + 2;
        const variantLine = firstLine + 2;
        const priceLine = variantLine + 1;
        const initial = await analyzeSimpleFile(source);
        expect(initial).toMatchObject({ status: 'blocked', platform: 'shopify-products', rowCount: 3,
          blockedRowCount: 2, fixedCsvBytes: null, rollbackCsvBytes: source.bytes });
        expect(initial.blockingItems.map(({ code, row, column, relatedRow }) => [code, row, column, relatedRow])).toEqual([
          ['variant-duplicate-options', variantLine, 'Option1 Value', firstLine],
          ['invalid-price', priceLine, 'Variant Price', undefined],
        ]);
        expect(initial.fixedGroups.find(group => group.code === 'leading-banner-rows')?.count ?? 0).toBe(notes.length);
        const edited = await analyzeSimpleFile(source, { edits: [
          { row: variantLine, column: 'Option1 Value', value: alternate },
          { row: priceLine, column: 'Variant Price', value: '12.50' },
        ] });
        expect(edited).toMatchObject({ status: 'pass', rowCount: 3, blockingItems: [] });
        expect(parseCsv(decodeCsv(edited.fixedCsvBytes!).text).records.map(({ cells }) => cells)).toEqual([
          headers, rows[0], [handle, '', alternate, '00124', '11.50'], [`other-${id}`, label, '', '00125', '12.50'],
        ]);
      },
    ), { seed: seed + 4205, numRuns: 200 });
  }, 120_000);

  it('accounts for 4,200 added accepted cases with zero discards', () => {
    const added = {
      accepted: fuzzExecutions.accepted - prior.accepted,
      discarded: fuzzExecutions.discarded - prior.discarded,
      properties: fuzzExecutions.properties - prior.properties,
    };
    expect(added).toEqual({ accepted: 4_200, discarded: 0, properties: 6 });
    console.info(`P4-IM deterministic fuzz: ${added.accepted} accepted, ${added.discarded} discarded across ${added.properties} properties.`);
  });
});

describe('P5-IM seeded catalog guardrail replay', () => {
  let prior: typeof fuzzExecutions;
  beforeAll(() => { prior = { ...fuzzExecutions }; });

  const firstLine = fc.integer({ min: 2, max: 1_000_000 });
  const gap = fc.integer({ min: 1, max: 400 });
  const amount = fc.bigInt({ min: 10n, max: 999_999_999_999_999_999_999n });
  const scale = fc.integer({ min: 3, max: 40 });
  const digitFamily = fc.constantFrom('٠١٢٣٤٥٦٧٨٩', '۰۱۲۳۴۵۶۷۸۹');
  const noteLabel = fc.constantFrom('Notes:', 'ملاحظات:', '备注：');
  const reviewCopy: SimpleReviewXlsxCopy = {
    sheetName: 'Source review', rowHeader: 'Row', actionHeader: 'Action', columnHeader: 'Column', detailsHeader: 'Details',
    formatTitle: item => item.code, formatDetail: item => String(item.row),
  };
  const decimal = (units: bigint, places: number) => {
    const digits = String(units).padStart(places + 1, '0');
    return `${digits.slice(0, -places)}.${digits.slice(-places)}`;
  };
  const localDigits = (value: string, family: string) => value.replace(/[0-9]/g, digit => family[Number(digit)]);

  it('compares sale and compare-at tokens exactly around equality without cent rounding', () => {
    checkFuzz(fc.property(
      amount, scale, firstLine, gap, fc.boolean(), fc.constantFrom(
        ['Variant Price', 'Variant Compare At Price', 'Regular Price', 'Sale Price'],
        ['السعر', 'السعر قبل الخصم', 'السعر العادي', 'السعر المخفض'],
        ['售价', '原价', '常规价格', '促销价'],
      ),
      (major, places, line, stride, reverse, [price, compareAt, regular, sale]) => {
        const units = major * 10n ** BigInt(places) + 23n;
        const base = decimal(units, places);
        const below = decimal(units - 1n, places);
        const above = decimal(units + 1n, places);
        const ordered = (values: string[]) => reverse ? values.reverse() : values;
        const rows = [below, `${base}0`, above, ''].map((value, index) => ({
          line: line + index * stride, cells: ordered([base, value]),
        }));
        expect(auditPriceGuardrails({ headers: ordered([price, compareAt]), rows })).toEqual([
          expect.objectContaining({ code: 'inverted-compare-at-price', rowNumber: line, column: compareAt, rawValue: below }),
        ]);
        for (const regularHeader of [regular, price]) {
          expect(auditPriceGuardrails({ headers: ordered([regularHeader, sale]), rows })).toEqual([
            expect.objectContaining({ code: 'invalid-sale-price', rowNumber: rows[1].line, column: sale, rawValue: `${base}0` }),
            expect.objectContaining({ code: 'invalid-sale-price', rowNumber: rows[2].line, column: sale, rawValue: above }),
          ]);
        }
      },
    ), { seed: seed + 4300, numRuns: 800 });
  });

  it('holds only subcost selling prices and discounts at or beyond the exact 80 percent boundary', () => {
    checkFuzz(fc.property(amount, scale, firstLine, gap, fc.boolean(), (major, places, line, stride, useSale) => {
      const units = major * 10n ** BigInt(places) + 23n;
      const price = decimal(units, places);
      const regular = decimal(2n * units, places);
      const headers = ['Price', 'Compare-at price', 'Cost per item', 'Sale Price'];
      const rows = [
        [price, decimal(5n * units - 1n, places), decimal(units - 1n, places), ''],
        [price, decimal(5n * units, places), `${price}0`, ''],
        [price, decimal(5n * units + 1n, places), '', ''],
        [useSale ? regular : price, '', decimal(units + 1n, places), useSale ? price : ''],
        ['not-a-price', '1', '2', ''],
        ['1,234', '900', '900', ''],
      ].map((cells, index) => ({ line: line + index * stride, cells }));
      expect(auditPriceGuardrails({ headers, rows })).toEqual([
        expect.objectContaining({ code: 'extreme-discount', rowNumber: rows[1].line, column: headers[1], rawValue: rows[1].cells[1] }),
        expect.objectContaining({ code: 'extreme-discount', rowNumber: rows[2].line, column: headers[1], rawValue: rows[2].cells[1] }),
        expect.objectContaining({ code: 'below-cost-price', rowNumber: rows[3].line, column: useSale ? headers[3] : headers[0], rawValue: price }),
      ]);
    }), { seed: seed + 4301, numRuns: 800 });
  });

  it('inherits only the exact contiguous Shopify parent status and holds active zero at its own row', () => {
    checkFuzz(fc.property(firstLine, gap, scale, fc.nat(999_999), fc.boolean(), (line, stride, places, id, archiveFirst) => {
      const unavailable = archiveFirst ? ' ARCHIVED ' : 'DrAfT';
      const handle = `set-${id}`;
      const zero = decimal(0n, places);
      const headers = ['Handle', 'Status', 'Variant Price'];
      const rows = [
        [handle, unavailable, zero],
        [handle, '', zero],
        [handle, 'active', zero],
        [handle, ' ', zero],
        [handle.toUpperCase(), '', zero],
        [handle, '', zero],
        [`other-${id}`, 'unknown', zero],
        [`healthy-${id}`, 'active', decimal(1n, places)],
      ].map((cells, index) => ({ line: line + index * stride, cells }));
      const finding = (index: number) => expect.objectContaining({
        code: 'active-zero-price', rowNumber: rows[index].line, column: headers[2], rawValue: zero,
      });
      expect(auditPriceGuardrails({ platform: 'shopify-products', headers, rows })).toEqual([2, 4, 5, 6].map(finding));
      expect(auditPriceGuardrails({ platform: 'shopify-products', headers: [headers[0], headers[2]],
        rows: rows.map(({ line: row, cells }) => ({ line: row, cells: [cells[0], cells[2]] })) })).toEqual(
        [0, 1, 2, 3, 4, 5, 6].map(finding),
      );
      expect(auditPriceGuardrails({ platform: 'generic-csv', headers, rows })).toEqual([1, 2, 3, 4, 5, 6].map(finding));
    }), { seed: seed + 4302, numRuns: 650 });
  });

  it('normalizes both digit families only in recognized numbers before applying relational guards', () => {
    checkFuzz(fc.property(
      firstLine, fc.nat(999_999), digitFamily, fc.constantFrom(
        ['Variant Price', 'Variant Compare At Price', 'Cost per item', 'Variant Inventory Qty'],
        ['السعر', 'السعر قبل الخصم', 'تكلفة الوحدة', 'المخزون'],
        ['单价', '原价', '成本', '库存'],
      ),
      (line, id, family, [price, compareAt, cost, stock]) => {
        const headers = [price, compareAt, cost, stock, 'SKU', 'Barcode', 'Name', 'Image Alt Text', 'Fee', 'Amount', 'Stock Notes'];
        const numbers = [`${id + 1}.0100`, `${id + 1}.0099`, `${id + 1}.0110`, `00${id}`];
        const arabic = numbers.map(value => localDigits(value, family));
        const text = ['00123-' + localDigits(String(id), family), localDigits('001092', family),
          `Tea ${arabic[0]}`, `Image ${arabic[3]}`, arabic[0], arabic[0], arabic[3]];
        const rows = [{ line, cells: Object.freeze([...arabic, ...text]) }];
        const normalized = auditMediaAndStock({ headers, rows });
        expect(normalized.issues).toEqual([]);
        expect(normalized.rows).toEqual([{ line, cells: [...numbers, ...text] }]);
        expect(rows[0].cells).toEqual([...arabic, ...text]);
        expect(normalized.fixes).toEqual(numbers.map((after, column) => expect.objectContaining({
          code: 'arabic-indic-digits', rowNumber: line, column: headers[column], before: arabic[column], after,
        })));
        const issues = auditPriceGuardrails({ headers, rows: normalized.rows });
        expect(issues.map(({ code, rowNumber, column, rawValue }) => [code, rowNumber, column, rawValue]).sort()).toEqual([
          ['below-cost-price', line, price, numbers[0]], ['inverted-compare-at-price', line, compareAt, numbers[1]],
        ]);
      },
    ), { seed: seed + 4303, numRuns: 750 });
  });

  it('distinguishes complete image URLs, malformed paths, integral stock, and Zid infinite stock', () => {
    checkFuzz(fc.property(
      firstLine, gap, fc.nat(999_999), fc.constantFrom(' ', '\t', '\u00a0'),
      fc.constantFrom('relative', 'protocol-relative', 'data', 'file', 'credentials', 'embedded-space', 'bad-host'),
      fc.constantFrom('fraction', 'negative', 'grouped', 'scientific', 'spaces'),
      (line, stride, id, padding, pathKind, stockKind) => {
        const url = `https://example.invalid/cup-%2F${id}.jpg?size=2&order=%2B01#catalog`;
        const invalidUrl = {
          relative: `images/cup-${id}.jpg`, 'protocol-relative': `//example.invalid/cup-${id}.jpg`,
          data: `data:image/png;base64,AA${id}`, file: `file:///d:/cup-${id}.jpg`,
          credentials: `https://user:pass@example.invalid/cup-${id}.jpg`,
          'embedded-space': `https://example.invalid/cup ${id}.jpg`, 'bad-host': `https://[broken-${id}/cup.jpg`,
        }[pathKind];
        const invalidStock = {
          fraction: `${id}.0`, negative: `-${id + 1}`, grouped: `${id + 1},000`, scientific: `${id + 1}e2`, spaces: ` ${id} `,
        }[stockKind];
        const headers = ['Product image URL', 'Stock', 'SKU'];
        const rows = [
          [`${padding}${url}${padding}`, `00${id}`, '0001'],
          [invalidUrl, '', '0002'],
          ['', invalidStock, '0003'],
          [url, 'infinite', '0004'],
          ['', 'unlimited', '0005'],
        ].map((cells, index) => ({ line: line + index * stride, cells }));
        const zid = auditMediaAndStock({ headers, rows, platform: 'zid-v1' });
        expect(zid.rows).toEqual([{ line, cells: [url, `00${id}`, '0001'] }, ...rows.slice(1)]);
        expect(zid.fixes).toEqual([expect.objectContaining({ code: 'image-url-whitespace', rowNumber: line,
          column: headers[0], before: rows[0].cells[0], after: url })]);
        const imageIssue = expect.objectContaining({ code: 'invalid-image-path', rowNumber: rows[1].line,
          column: headers[0], rawValue: invalidUrl });
        const stockIssue = (index: number) => expect.objectContaining({ code: 'invalid-stock-quantity',
          rowNumber: rows[index].line, column: headers[1], rawValue: rows[index].cells[1] });
        expect(zid.issues).toEqual([imageIssue, stockIssue(2), stockIssue(4)]);
        expect(auditMediaAndStock({ headers, rows, platform: 'generic-csv' }).issues).toEqual([
          imageIssue, stockIssue(2), stockIssue(3), stockIssue(4),
        ]);
        const nativeStock = 'Inventory quantity';
        const shopify = auditMediaAndStock({ platform: 'shopify-products', headers: [nativeStock], rows: [
          { line, cells: [` ${id} `] }, { line: line + stride, cells: ['infinite'] },
        ] });
        expect(shopify.issues).toEqual([expect.objectContaining({ code: 'invalid-stock-quantity',
          rowNumber: line + stride, column: nativeStock, rawValue: 'infinite' })]);
      },
    ), { seed: seed + 4304, numRuns: 600 });
  });

  it('checks CSV lines after supplier notes and a multiline title, then releases an exact edited catalog', async () => {
    const headers = ['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price',
      'Variant Compare At Price', 'Cost per item', 'Image Src', 'Variant Inventory Qty'];
    await checkAsyncFuzz(fc.asyncProperty(
      fc.array(noteLabel, { minLength: 1, maxLength: 8 }), fc.nat(999_999), digitFamily,
      fc.constantFrom('Tea set', 'طقم شاي', '茶具'), fc.constantFrom('\n', '\r\n'), fc.boolean(),
      async (notes, id, family, title, newline, bom) => {
        const base = id + 10;
        const handle = `tea-set-${id}`;
        const url = `https://example.invalid/tea-${id}.jpg?size=2&view=front`;
        const first = [handle, `${title},${newline}20 cm`, 'Color', 'Ocean Blue', `000${id}1`,
          localDigits(`${base}.50`, family), '', `${base}.25`, ` ${url} `, localDigits('007', family)];
        const second = [handle, '', '', ' ocean  blue ', `000${id}2`, `${base + 2}.50`,
          localDigits(`${base + 2}.49`, family), '', `pictures/${id}.jpg`, '1.5'];
        const prefix = notes.map((label, index) => [`${label} catalog ${index}, ${id}`]);
        const source = { filename: `supplier-${id}.csv`, bytes: bytes((bom ? '\uFEFF' : '') +
          Papa.unparse([...prefix, headers, first, second], { newline })) };
        const cleanLine = notes.length + 2;
        const flaggedLine = cleanLine + 2;
        const held = await analyzeSimpleFile(source);
        expect(held).toMatchObject({ status: 'blocked', platform: 'shopify-products', rowCount: 2, blockedRowCount: 1,
          fixedCsvBytes: null, buildFixedXlsx: null, rollbackCsvBytes: source.bytes });
        expect(held.fixedGroups).toContainEqual(expect.objectContaining({ code: 'leading-banner-rows', count: notes.length }));
        expect(held.blockingItems).toHaveLength(4);
        expect(held.blockingItems).toEqual(expect.arrayContaining([
          expect.objectContaining({ code: 'variant-duplicate-options', row: flaggedLine, column: headers[3],
            rawToken: second[3], relatedRow: cleanLine, canEdit: true }),
          expect.objectContaining({ code: 'inverted-compare-at-price', row: flaggedLine, column: headers[6], rawToken: second[6], canEdit: true }),
          expect.objectContaining({ code: 'invalid-image-path', row: flaggedLine, column: headers[8], rawToken: second[8], canEdit: true }),
          expect.objectContaining({ code: 'invalid-stock-quantity', row: flaggedLine, column: headers[9], rawToken: second[9], canEdit: true }),
        ]));
        const [sheet] = openWorkbook(held.buildReviewXlsx(reviewCopy)).readSheets(reviewCopy.sheetName);
        expect(sheet.rows.map(({ cells }) => cells.map(({ value }) => value))).toEqual([
          ['Row', 'Action', 'Column', 'Details', ...headers],
          [String(flaggedLine), expect.any(String), expect.any(String), expect.any(String), ...second],
          [String(cleanLine), '', '', '', ...first],
        ]);
        expect(sheet.rows[1].cells[1].value?.split(' | ').sort()).toEqual([
          'invalid-image-path', 'invalid-stock-quantity', 'inverted-compare-at-price', 'variant-duplicate-options',
        ]);
        expect(sheet.rows[1].cells[8]).toEqual({ value: second[4], kind: 'text' });
        const wrongLine = await analyzeSimpleFile(source, { edits: [{ row: flaggedLine - 1, column: headers[6], value: `${base + 3}.00` }] });
        expect(wrongLine.fixedCsvBytes).toBeNull();
        expect(wrongLine.blockingItems).toEqual(held.blockingItems);

        const edits = [
          { row: flaggedLine, column: headers[3], value: 'Forest Green' },
          { row: flaggedLine, column: headers[6], value: localDigits(`${base + 3}.00`, family) },
          { row: flaggedLine, column: headers[8], value: ` ${url} ` },
          { row: flaggedLine, column: headers[9], value: localDigits('009', family) },
        ];
        const fixed = await analyzeSimpleFile(source, { edits });
        expect(fixed).toMatchObject({ status: 'pass', rowCount: 2, blockingItems: [], rollbackCsvBytes: source.bytes });
        expect(parseCsv(decodeCsv(fixed.fixedCsvBytes!).text).records.map(({ cells }) => cells)).toEqual([
          headers,
          [...first.slice(0, 5), `${base}.50`, '', first[7], url, '007'],
          [...second.slice(0, 3), 'Forest Green', second[4], second[5], `${base + 3}.00`, '', url, '009'],
        ]);
      },
    ), { seed: seed + 4305, numRuns: 200 });
  }, 120_000);

  it('preserves sparse worksheet evidence in the review workbook and verifies both repaired byte formats', async () => {
    const headers = ['Handle', 'Title', 'Variant SKU', 'Variant Price', 'Cost per item', 'Image Src', 'Variant Inventory Qty'];
    const part = 'xl/worksheets/sheet1.xml';
    await checkAsyncFuzz(fc.asyncProperty(
      fc.array(noteLabel, { minLength: 1, maxLength: 8 }), fc.nat(7), gap, fc.nat(999_999), digitFamily,
      async (notes, offset, stride, id, family) => {
        const base = id + 10;
        const url = `https://example.invalid/cup-%2F${id}.png?part=%2B01&size=2`;
        const clean = [`cup-${id}`, 'Tea cup', `000${id}1`, `${base}.45`, `${base}.44`, ` ${url} `, localDigits('003', family)];
        const flagged = [`pot-${id}`, 'طقم شاي 茶具', `000${id}2-${localDigits('012', family)}`,
          localDigits(`${base}.450000`, family), localDigits(`${base}.450001`, family), url, localDigits('0009', family)];
        const headerLine = notes.length + offset + 1;
        const cleanLine = headerLine + stride;
        const flaggedLine = cleanLine + stride;
        const matrix = [...notes.map((label, index) => [`${label} catalog ${index}, ${id}`]), headers, clean, flagged];
        const lines = [...notes.map((_, index) => index + 1), headerLine, cleanLine, flaggedLine];
        const entries = unzipSync(buildSimpleXlsx('Catalog', matrix[0], matrix.slice(1).map(cells => ({ cells }))));
        entries[part] = strToU8(strFromU8(entries[part]).replace(/<row r="(\d+)">(.*?)<\/row>/g, (_, ordinal, cells) => {
          const line = lines[Number(ordinal) - 1];
          const positioned = cells.replace(/r="([A-Z]+)\d+"/g, (_: string, column: string) => `r="${column}${line}"`);
          return `<row r="${line}">${positioned}</row>`;
        }));
        const source = { filename: `supplier-${id}.xlsx`, bytes: zipSync(entries, { mtime: new Date(2026, 0, 1) }) };
        const held = await analyzeSimpleFile(source);
        expect(held).toMatchObject({ status: 'blocked', activeWorksheet: 'Catalog', platform: 'shopify-products', rowCount: 2,
          blockedRowCount: 1, fixedCsvBytes: null, buildFixedXlsx: null });
        expect(held.blockingItems).toEqual([expect.objectContaining({ code: 'below-cost-price', row: flaggedLine,
          column: headers[3], rawToken: flagged[3], canEdit: true })]);
        const [sheet] = openWorkbook(held.buildReviewXlsx(reviewCopy)).readSheets(reviewCopy.sheetName);
        expect(sheet.rows.map(({ cells }) => cells.map(({ value }) => value))).toEqual([
          ['Row', 'Action', 'Column', 'Details', ...headers],
          [String(flaggedLine), 'below-cost-price', headers[3], `${flaggedLine} [${flagged[3]}]`, ...flagged],
          [String(cleanLine), '', '', '', ...clean],
        ]);
        expect(sheet.rows[1].cells[6]).toEqual({ value: flagged[2], kind: 'text' });

        const fixed = await analyzeSimpleFile(source, {
          edits: [{ row: flaggedLine, column: headers[4], value: localDigits(`${base}.450000`, family) }],
        });
        expect(fixed).toMatchObject({ status: 'pass', rowCount: 2, blockingItems: [] });
        const expected = [headers, [...clean.slice(0, 5), url, '003'],
          [...flagged.slice(0, 3), `${base}.450000`, `${base}.450000`, url, '0009']];
        expect(parseCsv(decodeCsv(fixed.fixedCsvBytes!).text).records.map(({ cells }) => cells)).toEqual(expected);
        expect(openWorkbook(fixed.buildFixedXlsx!()).readSheets()[0].rows.map(({ cells }) => cells.map(({ value }) => value))).toEqual(expected);
      },
    ), { seed: seed + 4306, numRuns: 200 });
  }, 120_000);

  it('accounts for 4,000 added accepted cases with zero discards', () => {
    const added = {
      accepted: fuzzExecutions.accepted - prior.accepted,
      discarded: fuzzExecutions.discarded - prior.discarded,
      properties: fuzzExecutions.properties - prior.properties,
    };
    expect(added).toEqual({ accepted: 4_000, discarded: 0, properties: 7 });
    console.info(`P5-IM deterministic fuzz: ${added.accepted} accepted, ${added.discarded} discarded across ${added.properties} properties.`);
  });
});

it('accounts for all 100,360 seeded executions without skips', () => {
  expect(fuzzExecutions).toEqual({ accepted: 100_360, discarded: 0, properties: 169 });
  console.info(`Deterministic fuzz: ${fuzzExecutions.accepted} accepted, ${fuzzExecutions.discarded} discarded across ${fuzzExecutions.properties} properties.`);
});

describe('P6-IM seeded barcode, shipping weight and handle replay', () => {
  let prior: typeof fuzzExecutions;
  beforeAll(() => { prior = { ...fuzzExecutions }; });

  const platform = 'shopify-products';
  const firstLine = fc.integer({ min: 2, max: 1_000_000 });
  const gap = fc.integer({ min: 1, max: 400 });
  const productId = fc.nat(999_999);
  const asGtin = (payload: string) => payload + gs1CheckDigit(payload);

  it('checks independent GS1 values, exact leading zeros and only safe barcode separators', () => {
    checkFuzz(fc.property(
      firstLine, gap, fc.constantFrom(8, 12, 13, 14), fc.array(fc.nat(9), { minLength: 12, maxLength: 12 }),
      fc.constantFrom('Variant Barcode', 'Barcode', 'GTIN', 'الباركود', '条形码'),
      fc.constantFrom('-', ' ', '\u00a0', '\u202f'), fc.integer({ min: 1, max: 9 }),
      (line, stride, width, digits, barcodeColumn, separator, corruption) => {
        const gtin = asGtin(`0${digits.join('').slice(0, width - 2)}`);
        const separated = `${gtin.slice(0, 4)}${separator}${gtin.slice(4)}`;
        const badCheckDigit = gtin.slice(0, -1) + (Number(gtin.at(-1)) + corruption) % 10;
        const headers = ['SKU', barcodeColumn, 'Note'];
        const rows = [
          { line, cells: Object.freeze(['00123', separated, separated]) },
          { line: line + stride, cells: Object.freeze(['00124', badCheckDigit, gtin]) },
        ];
        const result = auditBarcodes({ platform: 'generic-csv', headers, rows });
        expect(result.rows).toEqual([{ line, cells: ['00123', gtin, separated] }, rows[1]]);
        expect(rows[0].cells[1]).toBe(separated);
        expect(result.fixes).toEqual([expect.objectContaining({ code: 'barcode-separators', rowNumber: line,
          column: barcodeColumn, before: separated, after: gtin })]);
        expect(result.issues).toEqual([expect.objectContaining({ code: 'invalid-gtin-check-digit', rowNumber: line + stride,
          column: barcodeColumn, rawValue: badCheckDigit, expectedCheckDigit: gtin.at(-1) })]);
        expect(auditBarcodes({ platform: 'generic-csv', headers, rows: [result.rows[0]] })).toEqual({
          rows: [result.rows[0]], fixes: [], issues: [],
        });
      },
    ), { seed: seed + 4400, numRuns: 1_450 });
  });

  it('holds whole scientific identifiers verbatim while preserving ordinary textual SKU and barcode data', () => {
    checkFuzz(fc.property(
      firstLine, gap, productId, fc.constantFrom('+', '-', ''), fc.constantFrom('E', 'e'),
      fc.constantFrom('+', '-', ''), fc.nat(9_999_999), fc.constantFrom('', ' ', '\u00a0'),
      (line, stride, id, mantissaSign, exponentLetter, exponentSign, exponent, padding) => {
        const token = `${padding}${mantissaSign}00${id}.001${exponentLetter}${exponentSign}${exponent}${padding}`;
        const custom = `part-${id}E9`;
        const sku = `000${id}e`;
        const headers = ['Variant SKU', 'Variant Barcode', 'Note'];
        const rows = [
          { line, cells: [token, token, token] },
          { line: line + stride, cells: [sku, custom, token] },
        ];
        const result = auditBarcodes({ platform, headers, rows });
        expect(result.rows).toEqual(rows);
        expect(result.fixes).toEqual([]);
        expect(result.issues).toHaveLength(2);
        expect(result.issues).toEqual(expect.arrayContaining([
          expect.objectContaining({ code: 'scientific-sku', rowNumber: line, column: headers[0], rawValue: token }),
          expect.objectContaining({ code: 'scientific-barcode', rowNumber: line, column: headers[1], rawValue: token }),
        ]));
      },
    ), { seed: seed + 4401, numRuns: 1_150 });
  });

  it('links distinct barcode owners across GS1 lengths without duplicating evidence for an exact same SKU', () => {
    checkFuzz(fc.property(
      firstLine, gap, productId, fc.constantFrom(12, 13, 14),
      (line, stride, id, equivalentWidth) => {
        const original = asGtin(`1${String(id).padStart(6, '0')}`);
        const equivalent = original.padStart(equivalentWidth, '0');
        expect(gs1CheckDigit(equivalent.slice(0, -1))).toBe(equivalent.at(-1));
        const headers = ['Handle', 'Variant SKU', 'Variant Barcode'];
        const rows = [
          ['original', `001${id}`, original],
          ['original', `001${id}`, equivalent],
          ['different', `002${id}`, equivalent],
          ['unrelated', `003${id}`, asGtin(`2${String(id).padStart(6, '0')}`)],
        ].map((cells, index) => ({ line: line + index * stride, cells }));
        const result = auditBarcodes({ platform, headers, rows });
        expect(result.rows).toEqual(rows);
        expect(result.fixes).toEqual([]);
        expect(result.issues).toEqual([
          expect.objectContaining({ code: 'duplicate-barcode', rowNumber: rows[0].line, column: headers[2],
            rawValue: original, relatedRow: rows[2].line }),
          expect.objectContaining({ code: 'duplicate-barcode', rowNumber: rows[2].line, column: headers[2],
            rawValue: equivalent, relatedRow: rows[0].line }),
        ]);
      },
    ), { seed: seed + 4402, numRuns: 1_000 });
  });

  it('accepts only declared weight units and preserves the exact decimal, scale, and untouched cells', () => {
    checkFuzz(fc.property(
      firstLine, gap, fc.bigInt({ min: 0n, max: 10n ** 25n - 1n }), fc.array(fc.nat(9), { minLength: 1, maxLength: 18 }),
      fc.constantFrom('٠١٢٣٤٥٦٧٨٩', '۰۱۲۳۴۵۶۷۸۹'), fc.constantFrom(
        ['Variant Grams', 'g', 'kg'], ['Weight value (grams)', 'g', 'oz'],
        ['Weight (kg)', 'kg', 'lb'], ['Shipping weight (kg)', 'kg', 'g'],
      ),
      (line, stride, units, fraction, family, [weightColumn, unit, otherUnit]) => {
        const decimal = `00${units}.${fraction.join('')}`;
        const localized = decimal.replace(/[0-9]/g, digit => family[Number(digit)]);
        const safe = `${localized} ${unit}`;
        const mismatch = `${localized} ${otherUnit}`;
        const invalid = `${units}.00E+10`;
        const headers = [weightColumn, 'Variant Weight Unit', 'Length', 'SKU'];
        const rows = [safe, mismatch, invalid, decimal, localized].map((value, index) => ({
          line: line + index * stride, cells: Object.freeze([value, 'lb', localized, `00${index}`]),
        }));
        const result = auditShippingAndHandles({ platform, headers, rows });
        expect(result.rows).toEqual(rows.map((row, index) => index === 0 || index === 4
          ? { line: row.line, cells: [decimal, ...row.cells.slice(1)] } : row));
        expect(rows[0].cells[0]).toBe(safe);
        expect(result.fixes).toEqual([
          expect.objectContaining({ code: 'weight-unit-suffix', rowNumber: rows[0].line, column: weightColumn, before: safe, after: decimal }),
          expect.objectContaining({ code: 'arabic-indic-digits', rowNumber: rows[4].line, column: weightColumn, before: localized, after: decimal }),
        ]);
        expect(result.issues).toEqual([
          expect.objectContaining({ code: 'shipping-unit-mismatch', rowNumber: rows[1].line, column: weightColumn,
            rawValue: mismatch, expectedUnit: unit }),
          expect.objectContaining({ code: 'invalid-shipping-weight', rowNumber: rows[2].line, column: weightColumn, rawValue: invalid }),
        ]);
      },
    ), { seed: seed + 4403, numRuns: 1_200 });
  });

  it('flags independent same-handle products while excluding real variants and image-only continuation rows', () => {
    checkFuzz(fc.property(
      firstLine, gap, productId, fc.constantFrom('Handle', 'URL handle'), fc.boolean(),
      (line, stride, id, handleColumn, sentinel) => {
        const handle = `tea-${id}`;
        const variant = `pot-${id}`;
        const [optionName, optionValue] = sentinel ? ['Title', 'Default Title'] : ['', ''];
        const headers = [handleColumn, 'Title', 'Variant SKU', 'Option1 Name', 'Option1 Value', 'Image Src'];
        const rows = [
          [handle, 'Tea', `0001${id}`, optionName, optionValue, ''],
          [handle, '', '', '', '', `https://example.invalid/${id}.jpg`],
          [variant, 'Pot', `0002${id}`, 'Color', 'Blue', ''],
          [variant, '', `0003${id}`, '', 'Red', ''],
          [handle, 'Another tea', `0004${id}`, optionName, optionValue, ''],
        ].map((cells, index) => ({ line: line + index * stride, cells }));
        const result = auditShippingAndHandles({ platform, headers, rows });
        expect(result.rows).toEqual(rows);
        expect(result.fixes).toEqual([]);
        expect(result.issues).toEqual([expect.objectContaining({ code: 'duplicate-standalone-handle',
          rowNumber: rows[4].line, column: handleColumn, rawValue: handle, relatedRow: rows[0].line })]);
      },
    ), { seed: seed + 4404, numRuns: 900 });
  });

  const headers = ['Handle', 'Title', 'Variant SKU', 'Variant Barcode', 'Variant Grams', 'Variant Price'];
  const noteLabel = fc.constantFrom('Notes:', 'ملاحظات:', '备注：');
  const titles = fc.constantFrom('Tea set', 'طقم شاي', '茶具');

  function replayRows(id: number, title: string, scientific: string) {
    const suffix = String(id).padStart(6, '0');
    const firstGtin = asGtin(`00123${suffix}`);
    const secondGtin = asGtin(`00456${suffix}`);
    const clean = [`tea-${id}`, title, `001${suffix}`, `${firstGtin.slice(0, 6)}-${firstGtin.slice(6)}`, '١٠٠.٠٠ g', '١٩.٥٠'];
    const flagged = [`pot-${id}`, 'Tea pot', `002${suffix}`, scientific, '0002.500 kg', '20.50'];
    const expected = [headers, [...clean.slice(0, 3), firstGtin, '100.00', '19.50'],
      [...flagged.slice(0, 3), secondGtin, '0002.500', '20.50']];
    return { clean, flagged, expected };
  }

  async function verifyPhysicalReplay(
    source: { filename: string; bytes: Uint8Array }, cleanLine: number, flaggedLine: number,
    { clean, flagged, expected }: ReturnType<typeof replayRows>, workbook: boolean,
  ) {
    const held = await analyzeSimpleFile(source);
    expect(held).toMatchObject({ status: 'blocked', platform, rowCount: 2, blockedRowCount: 1,
      fixedCsvBytes: null, buildFixedXlsx: null });
    expect(held.blockingItems).toHaveLength(2);
    expect(held.blockingItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'scientific-barcode', row: flaggedLine, column: headers[3], rawToken: flagged[3], canEdit: true }),
      expect.objectContaining({ code: 'shipping-unit-mismatch', row: flaggedLine, column: headers[4], rawToken: flagged[4], canEdit: true }),
    ]));
    expect(held.blockingItems.find(({ code }) => code === 'scientific-barcode')?.suggestedFix).toBeUndefined();
    const review = held.buildReviewXlsx({ sheetName: 'Review', rowHeader: 'Row', actionHeader: 'Action', columnHeader: 'Column',
      detailsHeader: 'Details', formatTitle: item => item.code, formatDetail: item => String(item.row) });
    const [sheet] = openWorkbook(review).readSheets('Review');
    const [reviewHeader, reviewFlagged, reviewClean] = sheet.rows.map(({ cells }) => cells.map(({ value }) => value));
    expect(sheet.rows).toHaveLength(3);
    expect(reviewHeader).toEqual(['Row', 'Action', 'Column', 'Details', ...headers]);
    expect(reviewFlagged[0]).toBe(String(flaggedLine));
    expect(reviewFlagged[1]?.split(' | ').sort()).toEqual(['scientific-barcode', 'shipping-unit-mismatch']);
    expect(reviewFlagged.slice(4)).toEqual(flagged);
    expect(reviewClean).toEqual([String(cleanLine), '', '', '', ...clean]);
    expect(sheet.rows[2].cells[6]).toEqual({ value: clean[2], kind: 'text' });

    const repaired = await analyzeSimpleFile(source, { edits: [
      { row: flaggedLine, column: headers[3], value: expected[2][3] },
      { row: flaggedLine, column: headers[4], value: `${expected[2][4]} g` },
    ] });
    expect(repaired).toMatchObject({ status: 'pass', platform, rowCount: 2, blockingItems: [] });
    expect(parseCsv(decodeCsv(repaired.fixedCsvBytes!).text).records.map(({ cells }) => cells)).toEqual(expected);
    if (workbook) {
      const [reopened] = openWorkbook(repaired.buildFixedXlsx!()).readSheets();
      expect(reopened.rows.map(({ cells }) => cells.map(({ value }) => value))).toEqual(expected);
      expect(reopened.rows[2].cells[3]).toEqual({ value: expected[2][3], kind: 'text' });
    }
  }

  it('finds new holds at the original CSV line after notes and a quoted newline', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.array(noteLabel, { minLength: 1, maxLength: 8 }), productId, titles, fc.constantFrom('\n', '\r\n'), fc.boolean(),
      async (notes, id, title, newline, bom) => {
        const rows = replayRows(id, `${title},${newline}boxed`, `${id}.012E+7`);
        const matrix = [...notes.map(label => [`${label} supplier file, ${id}`]), headers, rows.clean, rows.flagged];
        const source = { filename: 'supplier.csv', bytes: bytes((bom ? '\uFEFF' : '') + Papa.unparse(matrix, { newline })) };
        const cleanLine = notes.length + 2;
        await verifyPhysicalReplay(source, cleanLine, cleanLine + 2, rows, false);
      },
    ), { seed: seed + 4405, numRuns: 150 });
  }, 120_000);

  it('keeps sparse XLSX row anchors and holds cells with an explicit scientific number format', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      fc.array(noteLabel, { minLength: 1, maxLength: 8 }), fc.nat(7), gap, productId, titles, fc.boolean(),
      async (notes, offset, stride, id, title, numericFormat) => {
        const rawToken = numericFormat ? asGtin(`84721${String(id).padStart(6, '0')}`) : `${id}.012E+7`;
        const rows = replayRows(id, title, rawToken);
        const headerLine = notes.length + offset + 1;
        const cleanLine = headerLine + stride;
        const flaggedLine = cleanLine + stride;
        const lines = [...notes.map((_, index) => index + 1), headerLine, cleanLine, flaggedLine];
        const matrix = [...notes.map(label => [`${label} supplier file, ${id}`]), headers, rows.clean, rows.flagged];
        const parts = unzipSync(buildSimpleXlsx('Catalog', matrix[0], matrix.slice(1).map(cells => ({ cells }))));
        const sheet = 'xl/worksheets/sheet1.xml';
        parts[sheet] = strToU8(strFromU8(parts[sheet]).replace(/<row r="(\d+)">(.*?)<\/row>/g, (_, ordinal, cells) => {
          const line = lines[Number(ordinal) - 1];
          let placed = cells.replace(/r="([A-Z]+)\d+"/g, (_: string, column: string) => `r="${column}${line}"`);
          if (numericFormat && line === flaggedLine) {
            placed = placed.replace(new RegExp(`<c r="D${line}"[^>]*>.*?<\\/c>`), `<c r="D${line}" t="n" s="2"><v>${rawToken}</v></c>`);
          }
          return `<row r="${line}">${placed}</row>`;
        }));
        if (numericFormat) {
          const styles = 'xl/styles.xml';
          parts[styles] = strToU8(strFromU8(parts[styles]).replace('<xf numFmtId="49" fontId="2"', '<xf numFmtId="11" fontId="2"'));
        }
        const source = { filename: 'supplier.xlsx', bytes: zipSync(parts, { mtime: new Date(2026, 0, 1) }) };
        await verifyPhysicalReplay(source, cleanLine, flaggedLine, rows, true);
      },
    ), { seed: seed + 4406, numRuns: 150 });
  }, 120_000);

  it('accounts for 6,000 added accepted cases with zero discards', () => {
    const added = {
      accepted: fuzzExecutions.accepted - prior.accepted,
      discarded: fuzzExecutions.discarded - prior.discarded,
      properties: fuzzExecutions.properties - prior.properties,
    };
    expect(added).toEqual({ accepted: 6_000, discarded: 0, properties: 7 });
    console.info(`P6-IM deterministic fuzz: ${added.accepted} accepted, ${added.discarded} discarded across ${added.properties} properties.`);
  });
});

it('accounts for all 106,360 seeded executions without skips', () => {
  expect(fuzzExecutions).toEqual({ accepted: 106_360, discarded: 0, properties: 176 });
  console.info(`Deterministic fuzz through P6-IM: ${fuzzExecutions.accepted} accepted, ${fuzzExecutions.discarded} discarded across ${fuzzExecutions.properties} properties.`);
});

describe('P7-IM seeded tax, currency, and listing replay', () => {
  let prior: typeof fuzzExecutions;
  beforeAll(() => { prior = { ...fuzzExecutions }; });

  const sourceInputs = new Set<string>();
  const lineNumber = fc.integer({ min: 2, max: 1_000_000 });
  const id = fc.noBias(fc.maxSafeNat());
  const minorUnits = fc.noBias(fc.bigInt({ min: 1n, max: 10n ** 21n }));
  const taxUnits = fc.bigInt({ min: 1n, max: 10n ** 8n });
  const currencies = fc.constantFrom('USD', 'EUR', 'GBP', 'CAD', 'AUD', 'SAR');
  const accountHeaders = ['Subtotal', 'Tax', 'Total'];
  const catalogPlatform = 'shopify-products';

  it('preserves mixed bare and coded amounts and holds a projection that would erase the marker', () => {
    checkFuzz(fc.property(lineNumber, minorUnits, taxUnits, currencies, (line, base, tax, code) => {
      const marked = [base, tax, base + tax].map(value => `${code} ${cents(value)}`);
      const bare = [base + 100n, tax, base + 100n + tax].map(cents);
      const rows = [
        { line, cells: Object.freeze(marked) },
        { line: line + 1, cells: Object.freeze(bare) },
      ];
      sourceInputs.add(JSON.stringify(['implicit-currency', rows]));
      const mixed = auditTaxAndCurrency({ headers: accountHeaders, rows });
      expect(mixed.rows).toEqual(rows);
      expect(mixed.issues).toEqual([]);
      expect(mixed.fixes).toEqual([]);
      expect(mixed.currencyEvidence).toEqual([{ rowNumber: line, currency: code, markers: [code] }]);
      const amountOnly = auditTaxAndCurrency({ headers: accountHeaders, rows, currencyProjection: 'amount-only' });
      expect(amountOnly.rows).toEqual(rows);
      expect(amountOnly.fixes).toEqual([]);
      expect(amountOnly.issues).toEqual([expect.objectContaining({ code: 'accounting-currency-conflict', rowNumber: line,
        column: 'Subtotal', rawValue: marked[0], marker: code, reason: 'unmarked-currency-cohort' })]);
      const explicit = auditTaxAndCurrency({ headers: [...accountHeaders, 'Currency'],
        rows: rows.map(row => ({ line: row.line, cells: [...row.cells, code] })) });
      expect(explicit.issues).toEqual([]);
      expect(explicit.rows.map(row => row.cells)).toEqual([[cents(base), cents(tax), cents(base + tax), code], [...bare, code]]);
    }), { seed: seed + 4500, numRuns: 750 });
  });

  it('keeps conflicting currency markers as raw evidence even when the cent totals match', () => {
    checkFuzz(fc.property(
      lineNumber, minorUnits, taxUnits, fc.constantFrom(['USD ', 'EUR '], ['EUR ', '$'], ['£', '€'], ['CAD ', 'AUD ']),
      (line, base, tax, [marker, conflict]) => {
        const cells = Object.freeze([`${marker}${cents(base)}`, `${conflict}${cents(tax)}`, `${marker}${cents(base + tax)}`]);
        const rows = [{ line, cells }];
        sourceInputs.add(JSON.stringify(['currency-conflict', rows]));
        const held = auditTaxAndCurrency({ headers: accountHeaders, rows });
        expect(held.rows).toEqual(rows);
        expect(held.fixes).toEqual([]);
        expect(held.issues).toEqual([expect.objectContaining({ code: 'accounting-currency-conflict', rowNumber: line,
          column: 'Tax', rawValue: cells[1], marker: conflict.trim() })]);

        const differentRows = [marker, conflict].map((prefix, index) => ({
          line: line + index * 2, cells: [base, tax, base + tax].map(value => prefix + cents(value)),
        }));
        const split = auditTaxAndCurrency({ headers: accountHeaders, rows: differentRows });
        expect(split.rows).toEqual(differentRows);
        expect(split.fixes).toEqual([]);
        expect(split.issues).toEqual(differentRows.map((row, index) => expect.objectContaining({
          code: 'accounting-currency-conflict', rowNumber: row.line, column: 'Subtotal', rawValue: row.cells[0],
          relatedRow: differentRows[1 - index].line,
        })));
      },
    ), { seed: seed + 4501, numRuns: 650 });
  });

  it('compares signed subtotal and tax in BigInt cents at and just beyond both tolerance edges', () => {
    checkFuzz(fc.property(lineNumber, minorUnits, taxUnits, fc.constantFrom(-1n, 1n), (line, amount, taxAmount, sign) => {
      const subtotal = sign * amount;
      const tax = sign * taxAmount;
      const total = subtotal + tax;
      const rows = [0n, -1n, 1n, -2n, 2n].map((delta, index) => ({
        line: line + index, cells: [subtotal, tax, total + delta].map(cents),
      }));
      sourceInputs.add(JSON.stringify(['tax-cents', rows]));
      const result = auditTaxAndCurrency({ headers: accountHeaders, rows });
      expect(result.rows).toEqual(rows);
      expect(result.fixes).toEqual([]);
      expect(result.issues).toEqual([-2n, 2n].map((delta, index) => expect.objectContaining({
        code: 'tax-total-mismatch', rowNumber: line + index + 3, column: 'Total', rawValue: cents(total + delta),
        expectedTotal: cents(total), actualTotal: cents(total + delta), delta: cents(delta),
      })));
    }), { seed: seed + 4502, numRuns: 850 });
  });

  it('holds strictly negative and above-30 rates with the exact endpoints available', () => {
    checkFuzz(fc.property(
      lineNumber, minorUnits, fc.constantFrom('Tax Rate', 'VAT Rate', 'GST Rate'), fc.integer({ min: 1, max: 10000 }),
      fc.constantFrom('%', ''),
      (line, amount, rateHeader, excessBasisPoints, suffix) => {
        const rates = ['0', '30', cents(-BigInt(excessBasisPoints)), cents(3000n + BigInt(excessBasisPoints))]
          .map(rate => rate + suffix);
        const rows = rates.map((rate, index) => ({ line: line + index, cells: [cents(amount), '0.00', cents(amount), rate] }));
        sourceInputs.add(JSON.stringify(['tax-rate', rateHeader, rows]));
        const result = auditTaxAndCurrency({ headers: [...accountHeaders, rateHeader], rows });
        expect(result.issues).toEqual(rates.slice(2).map((rawValue, index) => expect.objectContaining({
          code: 'tax-rate-out-of-range', rowNumber: line + index + 2, column: rateHeader, rawValue,
        })));
        expect(result.rows).toEqual(rows);
        expect(result.fixes).toEqual([]);
      },
    ), { seed: seed + 4503, numRuns: 650 });
  });

  it('conserves exact positive and parenthesized negative amounts with uniform markers', () => {
    checkFuzz(fc.property(
      lineNumber, minorUnits, taxUnits, fc.constantFrom('$', '€', '£', 'USD ', 'EUR ', 'GBP ', 'SAR '), fc.boolean(),
      (line, amount, tax, marker, grouping) => {
        const display = (value: bigint) => {
          const token = cents(value);
          return marker + (grouping ? token.replace(/\B(?=(?:\d{3})+\.)/g, ',') : token);
        };
        const values = [amount, tax, amount + tax];
        const rows = [
          { line, cells: Object.freeze(values.map(display)) },
          { line: line + 1, cells: Object.freeze(values.map(value => `(${display(value)})`)) },
        ];
        sourceInputs.add(JSON.stringify(['currency-conservation', rows]));
        const expected = [
          { line, cells: values.map(cents) },
          { line: line + 1, cells: values.map(value => cents(-value)) },
        ];
        const result = auditTaxAndCurrency({ headers: accountHeaders, rows });
        expect(result.issues).toEqual([]);
        expect(result.rows).toEqual(expected);
        expect(result.fixes).toEqual(expect.arrayContaining(rows.flatMap((row, rowIndex) =>
          row.cells.map((before, columnIndex) => expect.objectContaining({ code: 'currency-amount-normalized', rowNumber: row.line,
            column: accountHeaders[columnIndex], before, after: expected[rowIndex].cells[columnIndex] })))));
        expect(result.fixes).toHaveLength(6);
        expect(auditTaxAndCurrency({ headers: accountHeaders, rows: result.rows })).toMatchObject({
          rows: expected, fixes: [], issues: [],
        });
      },
    ), { seed: seed + 4504, numRuns: 850 });
  });

  it('strips only designated zero-width and BiDi controls from the intended listing fields', () => {
    const controls = fc.constantFrom('\u200B', '\u200C', '\u200D', '\uFEFF', '\u202A', '\u202B', '\u202C', '\u202D', '\u202E',
      '\u2066', '\u2067', '\u2068', '\u2069');
    const retained = fc.constantFrom('\u200E', '\u200F', '\u2060');
    checkFuzz(fc.property(lineNumber, id, controls, retained, (line, suffix, hidden, retainedMark) => {
      const headers = ['Handle', 'Variant SKU', 'Title', 'Variant Barcode', 'Variant Price', 'Tags', 'Body (HTML)', 'Note'];
      const barcode = '00123456789';
      const tail = `${retainedMark}茶 ${suffix}`;
      const expected = [`tea-${suffix}`, `00${suffix}`, `Café ${tail}`, `${barcode}${gs1CheckDigit(barcode)}`, '19.50', 'tea,قهوة',
        `<p>Tea ${hidden} ${tail}</p>`, `Keep ${hidden} ${tail}`];
      const raw = Object.freeze([`tea-${hidden}${suffix}`, `00${hidden}${suffix}`, `  Ca${hidden}fé\t  ${tail}  `,
        `00${hidden}${expected[3].slice(2)}`, `19.${hidden}50`, ' tea  ,  قهوة ', ...expected.slice(6)]);
      const rows = [{ line, cells: raw }];
      sourceInputs.add(JSON.stringify(['listing-hidden', rows]));
      const result = auditListingHygiene({ platform: catalogPlatform, headers, rows });
      expect(result.rows).toEqual([{ line, cells: expected }]);
      expect(result.issues).toEqual([]);
      expect(result.fixes).toEqual(expect.arrayContaining(headers.slice(0, 6).map((column, index) => expect.objectContaining({
        code: index < 5 ? 'listing-hidden-characters' : 'listing-whitespace', rowNumber: line,
        column, before: raw[index], after: expected[index],
      }))));
      expect(result.fixes).toHaveLength(6);
      expect(auditListingHygiene({ platform: catalogPlatform, headers, rows: result.rows })).toEqual({
        rows: [{ line, cells: expected }], fixes: [], issues: [],
      });
    }), { seed: seed + 4505, numRuns: 700 });
  });

  it('preserves benign description HTML while holding inert markup and disallowed slug characters verbatim', () => {
    const punctuation = fc.constantFrom('?', '&', '#', '%', '/', ' ', '\t', '\u00A0');
    checkFuzz(fc.property(
      lineNumber, id, punctuation, fc.constantFrom('Handle', 'URL handle', 'Slug'),
      (line, suffix, forbidden, slugHeader) => {
        const headers = [slugHeader, 'Body (HTML)'];
        const goodSlug = `tea-${suffix}`;
        const badSlug = `tea${forbidden}${suffix}`;
        const benign = `<p data-sku="00${suffix}">Tea &amp; قهوة</p>`;
        const inertScript = `<ScRiPt type="application/json">{"id":${suffix}}</ScRiPt>`;
        const inertHandler = `<img alt="Tea ${suffix}" onerror="void 0">`;
        const rows = [[goodSlug, benign], [badSlug, inertScript], [`pot-${suffix}`, inertHandler]]
          .map((cells, index) => ({ line: line + index, cells: Object.freeze(cells) }));
        sourceInputs.add(JSON.stringify(['listing-markup-slug', headers, rows]));
        const result = auditListingHygiene({ platform: catalogPlatform, headers, rows });
        expect(result.rows).toEqual(rows);
        expect(result.fixes).toEqual([]);
        expect(result.issues).toHaveLength(3);
        expect(result.issues).toEqual(expect.arrayContaining([
          expect.objectContaining({ code: 'invalid-listing-slug', rowNumber: line + 1, column: slugHeader, rawValue: badSlug }),
          ...[inertScript, inertHandler].map((rawValue, index) => expect.objectContaining({
            code: 'unsafe-description-markup', rowNumber: line + index + 1, column: 'Body (HTML)', rawValue,
          })),
        ]));
      },
    ), { seed: seed + 4506, numRuns: 650 });
  });

  it('holds SEO text one Unicode code point over 70 or 320 and preserves the exact limits', () => {
    checkFuzz(fc.property(lineNumber, id, fc.constantFrom('🎁', '🫖', 'م', '茶'), (line, suffix, glyph) => {
      const headers = ['SEO Title', 'SEO Description'];
      const prefix = `Tea ${suffix} `;
      const limits = [70, 320];
      const boundary = limits.map(limit => prefix + glyph.repeat(limit - prefix.length));
      const excessive = boundary.map(value => value + glyph);
      const rows = [
        { line, cells: Object.freeze(boundary) },
        { line: line + 1, cells: Object.freeze(excessive) },
      ];
      sourceInputs.add(JSON.stringify(['listing-seo', rows]));
      const result = auditListingHygiene({ platform: catalogPlatform, headers, rows });
      expect(result.rows).toEqual(rows);
      expect(result.fixes).toEqual([]);
      expect(result.issues).toEqual(['seo-title-too-long', 'seo-description-too-long'].map((code, index) => expect.objectContaining({
        code, rowNumber: line + 1, column: headers[index], rawValue: excessive[index], limit: limits[index],
      })));
    }), { seed: seed + 4507, numRuns: 700 });
  });

  it('reads held listing evidence and explicit correction at physical CSV lines through the P4 banner path', async () => {
    const headers = ['Handle', 'Title', 'Variant SKU', 'Variant Price', 'Body (HTML)'];
    const reviewCopy: SimpleReviewXlsxCopy = {
      sheetName: 'Review', rowHeader: 'Row', actionHeader: 'Action', columnHeader: 'Column', detailsHeader: 'Details',
      formatTitle: item => item.code, formatDetail: item => String(item.row),
    };
    await checkAsyncFuzz(fc.asyncProperty(
      id, fc.array(fc.constantFrom('Supplier:', 'Notes:', 'المورد:', '备注:'), { minLength: 1, maxLength: 5 }),
      fc.constantFrom('\n', '\r\n'), fc.boolean(),
      async (suffix, labels, newline, bom) => {
        const banner = labels.map((label, index) => [`${label} ${suffix}${index === 0 ? `${newline}stock` : ''}`]);
        const clean = [`tea-${suffix}`, 'Tea', `001${suffix}`, '12.50', `<p>Tea,${newline}boxed</p>`];
        const raw = [`pot-${suffix}`, 'Tea pot', `002${suffix}`, '18.75', '<script type="application/json">{}</script>'];
        const text = (bom ? '\uFEFF' : '') + Papa.unparse([...banner, headers, clean, raw], { newline });
        sourceInputs.add(text);
        const source = { filename: `supplier-${suffix}.csv`, bytes: bytes(text) };
        const cleanLine = labels.length + 3;
        const flaggedLine = cleanLine + 2;
        const held = await analyzeSimpleFile(source);
        expect(held).toMatchObject({ status: 'blocked', platform: catalogPlatform, rowCount: 2, blockedRowCount: 1,
          fixedCsvBytes: null, buildFixedXlsx: null });
        expect(held.fixedGroups).toContainEqual(expect.objectContaining({ code: 'leading-banner-rows', count: labels.length + 1 }));
        expect(held.blockingItems).toEqual([expect.objectContaining({ code: 'unsafe-description-markup', row: flaggedLine,
          column: headers[4], rawToken: raw[4], canEdit: true })]);
        const [review] = openWorkbook(held.buildReviewXlsx(reviewCopy)).readSheets(reviewCopy.sheetName);
        expect(review.rows.map(row => row.cells.map(cell => cell.value))).toEqual([
          ['Row', 'Action', 'Column', 'Details', ...headers],
          [String(flaggedLine), 'unsafe-description-markup', headers[4], `${flaggedLine} [${raw[4]}]`, ...raw],
          [String(cleanLine), '', '', '', ...clean],
        ]);
        const replacement = '<p>Tea pot &amp; lid</p>';
        const fixed = await analyzeSimpleFile(source, { edits: [{ row: flaggedLine, column: headers[4], value: replacement }] });
        expect(fixed).toMatchObject({ status: 'pass', blockingItems: [] });
        const expected = [headers, clean, [...raw.slice(0, 4), replacement]];
        expect(parseCsv(decodeCsv(fixed.fixedCsvBytes!).text).records.map(record => record.cells)).toEqual(expected);
        expect(openWorkbook(fixed.buildFixedXlsx!()).readSheets()[0].rows.map(row => row.cells.map(cell => cell.value))).toEqual(expected);
      },
    ), { seed: seed + 4508, numRuns: 200 });
  }, 120_000);

  it('accounts for 6,000 distinct added accepted cases with zero discards', () => {
    const added = {
      accepted: fuzzExecutions.accepted - prior.accepted,
      discarded: fuzzExecutions.discarded - prior.discarded,
      properties: fuzzExecutions.properties - prior.properties,
    };
    expect(added).toEqual({ accepted: 6_000, discarded: 0, properties: 9 });
    expect(sourceInputs.size).toBe(added.accepted);
    console.info(`P7-IM deterministic fuzz: ${added.accepted} distinct accepted, ${added.discarded} discarded across ${added.properties} properties.`);
  });
});

it('accounts for all 112,360 previously seeded executions without skips', () => {
  expect(fuzzExecutions).toEqual({ accepted: 112_360, discarded: 0, properties: 185 });
});

describe('R1-FIX-IM seeded source and artifact replay', () => {
  let prior: typeof fuzzExecutions;
  beforeAll(() => { prior = { ...fuzzExecutions }; });
  const sourceInputs = new Set<string>();
  const identity = fc.uuid();
  const csvMatrix = (output: Uint8Array) => {
    expect(Array.from(output.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const records = parseCsv(decodeCsv(output).text).records;
    expect(records.some(record => record.parseError)).toBe(false);
    return records.map(({ cells }) => cells);
  };
  const xlsxMatrix = (output: Uint8Array) => openWorkbook(output).readSheets()[0].rows.map(({ cells }) => cells.map(({ value }) => value));
  const reviewCopy: SimpleReviewXlsxCopy = {
    sheetName: 'Review', rowHeader: 'Row', actionHeader: 'Action', columnHeader: 'Column', detailsHeader: 'Details',
    formatTitle: item => item.code, formatDetail: item => item.detail,
  };

  it('holds 800 malformed bank records after unrelated edits or skips and retains their original bytes', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      identity, fc.constantFrom('\r\n', '\n', '\r'), fc.boolean(), fc.nat({ max: 99_999 }),
      async (id, newline, skip, amount) => {
        const raw = [
          'Date,Amount,Description', 'bad,20.00,Coffee', `2026-10-01,5.00,"Unclosed ${id}`,
          `2026-10-02,${cents(BigInt(amount + 1))},Independent` + newline,
        ].join(newline);
        sourceInputs.add(raw);
        const source = { filename: 'bank.csv', bytes: bytes(raw) };
        const options = skip ? { skippedRows: [2] } : { edits: [{ row: 2, column: 'Date', value: '2026-09-30' }] };
        const held = await analyzeSimpleFile(source, options);
        expect(held).toMatchObject({ platform: 'quickbooks-bank', status: 'blocked', fixedCsvBytes: null, buildFixedXlsx: null,
          rollbackCsvBytes: source.bytes, rollbackFilename: source.filename });
        expect(held.blockingItems).toContainEqual(expect.objectContaining({ row: 3, endRow: 4 }));
        expect(xlsxMatrix(held.buildReviewXlsx(reviewCopy)).some(line => line[0] === '3–4' && Boolean(line[1]))).toBe(true);
      },
    ), { seed: seed + 4600, numRuns: 800 });
  }, 120_000);

  it('replays 800 canonical source tables against CSV and XLSX across delimiters, encodings, and BOMs', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      identity, fc.constantFrom(',', ';', '\t'), fc.constantFrom('utf-8', 'utf-8-bom', 'utf-16le', 'utf-16be'),
      fc.constantFrom('Blue, white', 'Tea; cup', 'Café', 'شاي', '茶杯', 'Tea "set"'), fc.nat({ max: 99_999 }),
      async (id, delimiter, encoding, title, amount) => {
        const header = ['Handle', 'Title', 'Variant SKU', 'Variant Price'];
        const row = [`tea-${id}`, title, String(amount).padStart(7, '0'), cents(BigInt(amount + 100))];
        const raw = Papa.unparse([['Supplier: Central'], header, row], { delimiter, newline: '\n' });
        sourceInputs.add(raw);
        const wide = encoding === 'utf-16le' || encoding === 'utf-16be';
        const data = wide ? Buffer.from('\ufeff' + raw, 'utf16le') : bytes((encoding === 'utf-8-bom' ? '\ufeff' : '') + raw);
        if (encoding === 'utf-16be' && Buffer.isBuffer(data)) data.swap16();
        const filename = delimiter === '\t' ? 'wide.tsv' : 'wide.csv';
        const checked = await analyzeSimpleFile({ filename, bytes: data });
        expect(checked).toMatchObject({ detectedEncoding: encoding, status: 'pass', platform: 'shopify-products', blockingItems: [], rollbackCsvBytes: data });
        expect(checked.fixedGroups).toContainEqual(expect.objectContaining({ code: 'leading-banner-rows', count: 1 }));
        expect(csvMatrix(checked.fixedCsvBytes!)).toEqual([header, row]);
        expect(xlsxMatrix(checked.buildFixedXlsx!())).toEqual([header, row]);
      },
    ), { seed: seed + 4601, numRuns: 800 });
  }, 120_000);

  it('replays 800 modern Shopify edits without touching the earlier comparison-price column', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      identity, fc.array(fc.constantFrom('Supplier: Central', 'Notes: October', 'Report: current prices'), { maxLength: 4 }),
      fc.nat({ max: 100_000 }), fc.constantFrom('needs review', 'pending', 'check'),
      async (id, banners, units, bad) => {
        const headers = ['Handle', 'Title', 'SKU', 'Compare-at price', 'Price'];
        const row = [`tea-${id}`, 'Tea', String(units).padStart(7, '0'), cents(BigInt(units + 200)), bad];
        const sourceLine = banners.length + 2;
        const raw = serializeCsvRecords([...banners.map(label => [label]), headers, row], 'shopify-products');
        sourceInputs.add(raw);
        const source = { filename: 'modern.csv', bytes: bytes(raw) };
        const held = await analyzeSimpleFile(source);
        expect(held).toMatchObject({ status: 'blocked', fixedCsvBytes: null, buildFixedXlsx: null });
        expect(held.blockingItems).toContainEqual(expect.objectContaining({ row: sourceLine, column: 'Price', rawToken: bad, canEdit: true }));
        const price = cents(BigInt(units + 100));
        const fixed = await analyzeSimpleFile(source, { edits: [{ row: sourceLine, column: 'Price', value: price }] });
        const expected = [['Handle', 'Title', 'Variant SKU', 'Variant Compare At Price', 'Variant Price'], [...row.slice(0, 4), price]];
        expect(fixed).toMatchObject({ status: 'pass', blockingItems: [] });
        expect(csvMatrix(fixed.fixedCsvBytes!)).toEqual(expected);
        expect(xlsxMatrix(fixed.buildFixedXlsx!())).toEqual(expected);
      },
    ), { seed: seed + 4602, numRuns: 800 });
  }, 120_000);

  it('keeps 800 control characters and literal Excel-escape strings reversible or holds the exact Notes cell', async () => {
    await checkAsyncFuzz(fc.asyncProperty(
      identity, fc.array(fc.constantFrom('\u0001', '\u000b', '\u000c', '\u001f', '_x000B_', '_x005F_', '茶', 'شاي', '🎁'),
        { minLength: 1, maxLength: 8 }),
      async (id, fragments) => {
        const title = `North${fragments.join('')}${id}South`;
        const expected = [['Code', 'Notes'], ['00017', title]];
        const raw = serializeCsvRecords(expected, 'shopify-products');
        sourceInputs.add(raw);
        const data = bytes(raw);
        const checked = await analyzeSimpleFile({ filename: 'text.csv', bytes: data });
        if (checked.status === 'blocked') {
          expect(checked).toMatchObject({ fixedCsvBytes: null, buildFixedXlsx: null, rollbackCsvBytes: data });
          expect(checked.blockingItems).toContainEqual(expect.objectContaining({ row: 2, column: 'Notes' }));
        } else {
          expect(csvMatrix(checked.fixedCsvBytes!)).toEqual(expected);
          expect(xlsxMatrix(checked.buildFixedXlsx!())).toEqual(expected);
        }
      },
    ), { seed: seed + 4603, numRuns: 800 });
  }, 120_000);

  it('keeps 800 cross-platform P4 review positions and replays corrected exports from original locations', async () => {
    const platformHeaders = {
      'shopify-products': ['Handle', 'Title', 'Variant SKU', 'Variant Price'],
      'salla-v1': ['Product ID', 'اسم المنتج', 'SKU', 'Price'],
      'zid-v1': ['Product ID', 'اسم المنتج بالعربي', 'SKU', 'Price'],
    };
    await checkAsyncFuzz(fc.asyncProperty(
      identity, fc.constantFrom('shopify-products', 'salla-v1', 'zid-v1'), fc.constantFrom(',', ';', '\t'),
      fc.array(fc.constantFrom('Supplier: Central', 'Notes: October', 'Report: current prices'), { maxLength: 4 }), fc.nat({ max: 10_000 }),
      async (id, platform, delimiter, banners, units) => {
        const headers = platformHeaders[platform];
        const clean = [`tea-${id}`, 'Blue\r\nWhite', '00017', '12.00'];
        const flagged = [`bowl-${id}`, 'Bowl', '00018', 'check'];
        const raw = Papa.unparse([...banners.map(label => [label]), headers, clean, flagged], { delimiter, newline: '\n' });
        sourceInputs.add(raw);
        const source = { filename: delimiter === '\t' ? 'supplier.tsv' : 'supplier.csv', bytes: bytes(raw) };
        const flaggedLine = banners.length + 4;
        const column = headers[3];
        const held = await analyzeSimpleFile(source);
        expect(held).toMatchObject({ status: 'blocked', platform, rowCount: 2, blockedRowCount: 1, fixedCsvBytes: null, buildFixedXlsx: null });
        expect(held.blockingItems).toContainEqual(expect.objectContaining({ row: flaggedLine, column }));
        const review = xlsxMatrix(held.buildReviewXlsx(reviewCopy));
        expect(review[1].slice(0, 3)).toEqual([String(flaggedLine), expect.any(String), column]);
        expect(review[2][0]).toBe(String(flaggedLine - 2));
        const price = cents(BigInt(units + 100));
        const fixed = await analyzeSimpleFile(source, { edits: [{ row: flaggedLine, column, value: price }] });
        expect(fixed).toMatchObject({ status: 'pass', blockingItems: [] });
        const expected = [headers, clean, [...flagged.slice(0, 3), price]];
        expect(csvMatrix(fixed.fixedCsvBytes!)).toEqual(expected);
        expect(xlsxMatrix(fixed.buildFixedXlsx!())).toEqual(expected);
      },
    ), { seed: seed + 4604, numRuns: 800 });
  }, 120_000);

  it('accounts for 4,000 distinct added accepted cases with zero discards', () => {
    const added = {
      accepted: fuzzExecutions.accepted - prior.accepted,
      discarded: fuzzExecutions.discarded - prior.discarded,
      properties: fuzzExecutions.properties - prior.properties,
    };
    expect(added).toEqual({ accepted: 4_000, discarded: 0, properties: 5 });
    expect(sourceInputs.size).toBe(added.accepted);
    console.info(`R1-FIX-IM deterministic fuzz: ${added.accepted} distinct accepted, ${added.discarded} discarded across ${added.properties} properties.`);
  });
});

it('accounts for all 116,360 seeded executions without skips', () => {
  expect(fuzzExecutions).toEqual({ accepted: 116_360, discarded: 0, properties: 190 });
  console.info(`Deterministic fuzz total: ${fuzzExecutions.accepted} accepted, ${fuzzExecutions.discarded} discarded across ${fuzzExecutions.properties} properties.`);
});
