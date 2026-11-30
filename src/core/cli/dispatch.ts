import { PLATFORM_IDS, repairCsvWithBytes, type RepairOptions } from '..';
import { categorizationFilenames, categorizeTransactions, type CategorizationInput } from '../accounting/categorization-rules';
import { buildAmazonPriceDiff } from '../amazon-price-diff';
import { sha256, type PriceCustody, type RepairCustody } from '../audit/custody';
import { inspectMojibake, transcodeFilenames, type EncodingInspectorOptions } from '../encoding/mojibake-inspector';
import { generateStoreCsvStarter, starterTemplateAuditFilename, type StoreCsvStarterTarget } from '../templates/store-csv-starters';
import { buildInventorySync, inspectInventorySupplier, type InventorySupplierSource, type InventorySyncOptions } from '../inventory-sync/engine';
import { parseBigCommerceBaseline } from '../bigcommerce-price-diff';
import { parseBom } from '../bom/rollup';
import { auditCatalogHygiene, type CatalogHygieneOptions, type CatalogHygieneSource } from '../catalog-hygiene/engine';
import { buildCatalogMigration } from '../catalog-migrator/engine';
import { buildCostCreep, costCreepFilenames, type CostCreepOptions, type CostCreepPeriod } from '../cost-creep/engine';
import { serializeDiagnosticSummary, type DiagnosticCustodyEntry } from '../diagnostic-summary';
import { compareSheets, createSheetDiffAudit, sheetDiffFilenames, type SheetDiffOptions, type SheetDiffSource } from '../diff/sheet-diff';
import { createInlineRepairLedger, type InlineRepairPatch } from '../inline-repair/engine';
import { allocateLandedCost, landedCostFilenames, type LandedCostOptions, type LandedCostSource } from '../landed-cost/allocator';
import { createMenaDiagnosticSummary } from '../mena-catalog/diagnostic-summary';
import { createMenaCatalogAudit, menaCatalogFilenames, preflightMenaCatalog, type MenaCatalogInput } from '../mena-catalog/engine';
import { createMergeAudit, mergeFilenames, mergeMultiFiles, type MergeOptions, type MergeSource } from '../merge/multi-file-merger';
import { buildOrderPicklist, orderPicklistFilenames, type OrderPicklistInput } from '../order-picklist/engine';
import { buildPromoCampaign, type PromoCampaignOptions } from '../promo-campaign';
import { buildPurchaseOrder, type PurchaseOrderOptions, type PurchaseOrderSupplier } from '../purchase-order/engine';
import { createQboAudit, preflightQbo, qboAuditFilename, type QboPreflightInput } from '../qbo/qbo-preflight';
import { reconcilePayouts, type ReconciliationInput } from '../reconciliation/payout-matcher';
import { buildReorderForecast, reorderForecastFilenames, type ReorderForecastAvailabilityBasis, type ReorderForecastInput } from '../reorder-forecast/engine';
import { createBookkeeperSignoffHtml } from '../repair/bookkeeper-signoff';
import { reconcileRma, rmaFilenames, type RmaInput } from '../rma-reconcile/engine';
import { altTextFilenames, auditAltText, createAltTextAudit, type AltTextOptions, type AltTextSource } from '../seo-alt/alt-text-auditor';
import { parseBaseline, parseSupplier, suggestColumns, type ColumnSelection, type RowResolution, type SupplierDiffInput } from '../shopify-price-diff';
import { applySupplierRecipe, parseSupplierRecipe } from '../shopify-price-diff/recipe';
import { createSignoffHtml } from '../shopify-price-diff/signoff-html';
import { issue, type BatchDiffOptions, type StorePlatform } from '../shopify-price-diff/types';
import { buildStockTransfer, stockTransferFilenames, type StockTransferOptions, type StockTransferRulesSource } from '../stock-transfer/engine';
import { buildSupplierDelta, inspectSupplierDeltaSource } from '../supplier-delta/engine';
import type { SupplierDeltaMapping, SupplierDeltaSide } from '../supplier-delta/types';
import { createSupplierMapperAudit, mapSupplierCatalog, supplierMapperAuditFilename, type SupplierMapperInput } from '../supplier-mapper/engine';
import { auditVat, vatFilenames, type VatInput } from '../vat-audit/engine';
import { inspectImport, type ImportPlatform } from '../verify-import/inspector';
import { parseWooCommerceBaseline } from '../woocommerce-price-diff';
import { repairAudit } from '../worker/repair-views';
import { runPriceComparison } from '../whatif/simulator';
import type { SignoffBrand } from '../branding/signoff-brand';
import { buildWholesalePriceList, type WholesaleOptions } from '../wholesale-pricelist/engine';

export const cliModes = ['repair', 'price-diff', 'verify', 'promo', 'supplier-delta', 'migrate', 'inventory-sync', 'cost-creep', 'purchase-order', 'categorize', 'wholesale-sheet', 'catalog-hygiene', 'reconcile-payouts', 'landed-cost', 'stock-transfer', 'rma-reconcile', 'vat-audit', 'reorder-forecast', 'mena-preflight', 'order-picklist', 'supplier-map', 'apply-patches', 'merge-files', 'qbo-preflight', 'sheet-diff', 'alt-text-audit', 'transcode-utf8', 'starter-template'] as const;
export const storePlatforms = ['shopify', 'woocommerce', 'bigcommerce'] as const satisfies readonly StorePlatform[];
export const importPlatforms = [...storePlatforms, 'amazon'] as const satisfies readonly ImportPlatform[];
export type CliMode = typeof cliModes[number];
export interface CliFile { filename: string; bytes: Uint8Array }
export type CliArtifact = CliFile & { role: string };
export type CliStatus = 'ready' | 'partial' | 'blocked' | 'no-changes' | 'PASS' | 'FAIL_UNSAFE';
export interface CliResult {
  status: CliStatus;
  exitCode: 0 | 2;
  artifacts: CliArtifact[];
  availabilityBasis?: ReorderForecastAvailabilityBasis | null;
}

export interface PriceSupplier {
  file: CliFile;
  sheet?: string;
  recipe?: CliFile;
  label?: string;
  confirmed?: boolean;
  currencyConfirmed?: boolean;
  fxConfirmed?: boolean;
  resolutions?: Readonly<Record<number, RowResolution>>;
}

type CliColumn = { header: string } | { index: number };
export interface DeltaSource extends CliFile {
  sheetName?: string;
  columns?: { skuColumn?: CliColumn; costColumn?: CliColumn; inventoryColumn?: CliColumn | null };
}

export interface CliInventorySupplier extends Omit<InventorySupplierSource, 'mapping'> {
  columns: { skuColumn?: CliColumn; quantityColumn?: CliColumn };
}

type PriceRequest = { mode: 'price-diff'; platform: StorePlatform; baseline: CliFile; suppliers: PriceSupplier[];
  bom?: CliFile; bomSupplierId?: string; storeLabel?: string; options: BatchDiffOptions };

export type CliRequest =
  | { mode: 'repair'; source: CliFile; platform: typeof PLATFORM_IDS[number]; options: RepairOptions; generatedAt: Date }
  | PriceRequest
  | { mode: 'price-diff'; platform: 'amazon'; baseline: CliFile; proposal: CliFile }
  | { mode: 'verify'; platform: ImportPlatform; baseline: CliFile; candidate: CliFile; matchedUpdate?: CliFile }
  | { mode: 'promo'; platform: StorePlatform; baseline: CliFile; costSheet?: CliFile; options: Omit<PromoCampaignOptions, 'costSheet'> }
  | { mode: 'supplier-delta'; previous: DeltaSource; next: DeltaSource }
  | { mode: 'inventory-sync'; baseline: CliFile; suppliers: CliInventorySupplier[]; options: InventorySyncOptions }
  | { mode: 'cost-creep'; periods: readonly CostCreepPeriod[]; options?: CostCreepOptions }
  | { mode: 'purchase-order'; baseline: CliFile; suppliers: readonly PurchaseOrderSupplier[]; options?: PurchaseOrderOptions }
  | { mode: 'wholesale-sheet'; platform: StorePlatform; baseline: CliFile; options: WholesaleOptions; branding?: SignoffBrand }
  | { mode: 'catalog-hygiene'; sources: readonly CatalogHygieneSource[]; options?: CatalogHygieneOptions }
  | ({ mode: 'reconcile-payouts' } & ReconciliationInput)
  | { mode: 'landed-cost'; source: LandedCostSource; options: LandedCostOptions }
  | { mode: 'stock-transfer'; baseline: CliFile; rules?: StockTransferRulesSource; options?: StockTransferOptions }
  | ({ mode: 'rma-reconcile' } & RmaInput)
  | ({ mode: 'vat-audit' } & VatInput)
  | ({ mode: 'reorder-forecast' } & ReorderForecastInput)
  | ({ mode: 'mena-preflight' } & MenaCatalogInput)
  | ({ mode: 'apply-patches'; patches: readonly InlineRepairPatch[] } & Omit<MenaCatalogInput, 'strict'>)
  | ({ mode: 'order-picklist' } & OrderPicklistInput)
  | ({ mode: 'supplier-map' } & SupplierMapperInput)
  | { mode: 'merge-files'; sources: readonly MergeSource[]; options?: MergeOptions }
  | ({ mode: 'qbo-preflight' } & QboPreflightInput)
  | { mode: 'sheet-diff'; baseline: SheetDiffSource; updated: SheetDiffSource; options?: SheetDiffOptions }
  | { mode: 'alt-text-audit'; source: AltTextSource; options: AltTextOptions }
  | { mode: 'transcode-utf8'; source: CliFile; options?: EncodingInspectorOptions }
  | { mode: 'starter-template'; target: StoreCsvStarterTarget }
  | ({ mode: 'categorize' } & CategorizationInput)
  | { mode: 'migrate'; source: CliFile; sourcePlatform: StorePlatform; targetPlatform: StorePlatform };

const utf8 = new TextEncoder();
const json = (value: unknown): string => JSON.stringify(value, null, 2) + '\n';
const artifact = (role: string, filename: string, content: string | Uint8Array): CliArtifact =>
  ({ role, filename, bytes: typeof content === 'string' ? utf8.encode(content) : content });

function result(status: CliStatus, ...artifacts: CliArtifact[]): CliResult {
  const exitCode = status === 'blocked' || status === 'FAIL_UNSAFE' ? 2 : 0;
  return { status, exitCode, artifacts };
}

function blockedAudit(filename: string, issues: unknown[]): CliResult {
  return result('blocked', artifact('audit', filename, json({ version: 1, status: 'blocked', issues })));
}

async function repair(request: Extract<CliRequest, { mode: 'repair' }>): Promise<CliResult> {
  const { source, platform, options, generatedAt } = request;
  const repaired = repairCsvWithBytes(source.bytes, source.filename, platform, options, []);
  const output = repaired.result.needsManualReviewCount === 0 ? repaired.verifiedBytes : null;
  // A legacy repair may have reviewable, verified bytes. Explicit automation holds those bytes.
  const report = { ...repaired.result, canDownload: output !== null };
  const custody: RepairCustody = { sourceSha256: await sha256(source.bytes), ...(output ? { repairedCsvSha256: await sha256(output) } : {}) };
  return result(output ? 'ready' : 'blocked',
    artifact('audit', 'repair-audit.json', json(repairAudit(report, options, custody))),
    artifact('sign-off', 'bookkeeper-sign-off.html', createBookkeeperSignoffHtml(report, { generatedAt, generatedAtDisplay: generatedAt.toISOString(), options, custody })),
    ...(output ? [artifact('repaired', 'repaired.csv', output)] : []));
}

async function priceDiff({ baseline: source, platform, suppliers, bom, bomSupplierId, storeLabel, options }: PriceRequest): Promise<CliResult> {
  const parse = platform === 'bigcommerce' ? parseBigCommerceBaseline : platform === 'woocommerce' ? parseWooCommerceBaseline : parseBaseline;
  const baseline = parse(source.bytes, source.filename);
  const diagnostics: unknown[] = [];
  const inputs: SupplierDiffInput[] = [];
  for (const [index, supplier] of suppliers.entries()) {
    const { file, sheet, recipe: recipeFile, confirmed, currencyConfirmed, fxConfirmed, resolutions } = supplier;
    const supplierId = String(index + 1);
    const details = { supplierId, supplierSource: file.filename };
    const recipe = recipeFile && parseSupplierRecipe(recipeFile.bytes);
    if (recipe && !recipe.ok) {
      diagnostics.push(...recipe.diagnostics.map(diagnostic => ({ ...diagnostic, ...details })));
      continue;
    }
    const named = sheet ?? recipe?.value.sheetName ?? undefined;
    const workbook = /\.xlsx$/i.test(file.filename);
    if (workbook !== (named !== undefined)) {
      diagnostics.push(issue('supplier', 'worksheet-selection-required', workbook ? 'Choose the exact name of a visible worksheet.' : 'Only an XLSX workbook accepts a named worksheet.', details));
      continue;
    }
    if (sheet !== undefined && recipe?.value.sheetName != null && sheet !== recipe.value.sheetName) {
      diagnostics.push(issue('supplier', 'recipe-worksheet-mismatch', 'The chosen worksheet must match the exact worksheet in the recipe.', details));
      continue;
    }
    const parsed = parseSupplier(file.bytes, file.filename, named === undefined ? undefined : { sheetName: named });
    const picked = parsed.sheets[0];
    if (!picked || parsed.issues.some(({ blocking }) => blocking)) {
      diagnostics.push(...parsed.issues.map(entry => ({ ...entry, ...details })));
      continue;
    }
    let selection: ColumnSelection;
    if (recipe) {
      const applied = applySupplierRecipe(recipe.value, parsed, 0);
      if (!applied.ok) {
        diagnostics.push(...applied.diagnostics.map(diagnostic => ({ ...diagnostic, ...details })));
        continue;
      }
      selection = { ...applied.value.selection, confirmed: confirmed === true };
    } else {
      const suggestions = suggestColumns(baseline, picked);
      if (suggestions.requiresConfirmation) {
        diagnostics.push(issue('mapping', 'ambiguous-cli-mapping', 'Save a recipe that chooses the exact supplier columns and confirm its mapping for this run.', details));
        continue;
      }
      selection = { ...suggestions.selection, confirmed };
    }
    if (resolutions) {
      const lines = new Set(picked.rows.map(row => String(row.line)));
      if (Object.keys(resolutions).some(line => !lines.has(line))) {
        diagnostics.push(issue('supplier', 'missing-resolution-row', 'Apply review choices only to physical rows present in this supplier sheet.', details));
        continue;
      }
    }
    const selected = { ...selection, sameCurrencyConfirmed: currencyConfirmed, fxRateConfirmed: fxConfirmed, market: options.market };
    inputs.push({ supplierId, filename: file.filename, label: supplier.label ?? recipe?.value.supplierLabel, sheet: picked, selection: selected, resolutions });
  }
  if (diagnostics.length) return blockedAudit('price-audit.json', [...baseline.issues, ...diagnostics]);
  const bomInputs = bom ? { sheet: parseBom(bom.bytes, bom.filename), pricingSupplierId: bomSupplierId } : undefined;
  const policies = new Set(inputs.flatMap(input => input.selection?.conflictPolicy === undefined ? [] : [input.selection.conflictPolicy]));
  if (options.conflictPolicy === undefined && policies.size > 1) {
    return blockedAudit('price-audit.json', [issue('mapping', 'conflicting-recipe-policies', 'Choose an explicit conflict policy for the supplier batch.')]);
  }
  const compared = runPriceComparison(baseline, inputs.length === 1 && options.conflictPolicy === undefined
    ? { kind: 'single', supplier: inputs[0], bom: bomInputs }
    : { kind: 'batch', suppliers: inputs, options: { ...options, conflictPolicy: options.conflictPolicy ?? [...policies][0] }, bom: bomInputs });
  const { canDownload, updateBytes, rollbackBytes } = compared;
  const available = canDownload && updateBytes !== null && rollbackBytes !== null;
  const custody: PriceCustody = {
    baselineSha256: await sha256(source.bytes),
    suppliers: await Promise.all(inputs.map(async ({ supplierId, filename, sheet }) => {
      const { bytes } = suppliers[Number(supplierId) - 1].file;
      return { filename, ...(sheet.selectedSheet === undefined ? {} : { selectedSheet: sheet.selectedSheet }), bytes: bytes.byteLength, sha256: await sha256(bytes) };
    })),
  };
  if (bom && bomInputs) {
    const { worksheet } = bomInputs.sheet;
    custody.bom = { filename: bom.filename, ...(worksheet ? { worksheet } : {}), bytes: bom.bytes.byteLength, sha256: await sha256(bom.bytes) };
  }
  if (available) [custody.updateCsvSha256, custody.rollbackCsvSha256] = await Promise.all([sha256(updateBytes), sha256(rollbackBytes)]);
  const status = available ? 'ready' : compared.status === 'no-changes' ? 'no-changes' : 'blocked';
  return result(status,
    artifact('audit', 'price-audit.json', compared.serializeAuditJson(custody)),
    artifact('sign-off', 'client-sign-off.html', createSignoffHtml(baseline, compared, undefined, undefined, custody, undefined, storeLabel)),
    ...(available ? [artifact('update', 'price-update.csv', updateBytes), artifact('rollback', 'price-rollback.csv', rollbackBytes)] : []));
}

async function supplierDelta(previous: DeltaSource, next: DeltaSource): Promise<CliResult> {
  const issues: unknown[] = [];
  const mappingFor = (source: DeltaSource, side: SupplierDeltaSide): SupplierDeltaMapping => {
    const xlsx = /\.xlsx$/i.test(source.filename);
    const mapping: SupplierDeltaMapping = {};
    if (xlsx !== (source.sheetName !== undefined)) {
      issues.push({ code: 'worksheet-selection-required', side, blocking: true, message: xlsx ? 'Choose the exact name of a visible worksheet.' : 'Only an XLSX workbook accepts a named worksheet.' });
      return mapping;
    }
    const { headers, suggestions } = inspectSupplierDeltaSource(source);
    for (const field of ['skuColumn', 'costColumn', 'inventoryColumn'] as const) {
      const value = source.columns?.[field];
      if (value === undefined) {
        if (field === 'inventoryColumn' && suggestions.inventoryColumns.length > 1) {
          issues.push({ code: 'ambiguous-inventory-column', side, field, blocking: true, message: 'Choose the inventory column or explicitly exclude inventory.' });
        }
        continue;
      }
      if (value === null) {
        mapping.inventoryColumn = null;
        continue;
      }
      const matches = 'index' in value ? (value.index < headers.length ? [value.index] : []) :
        headers.flatMap((header, index) => header === value.header ? [index] : []);
      if (matches.length === 1) mapping[field] = matches[0];
      else issues.push({ code: 'invalid-column-selection', side, field, value, blocking: true, message: 'Choose one available, unambiguous column.' });
    }
    return mapping;
  };
  const mappings = { previous: mappingFor(previous, 'previous'), next: mappingFor(next, 'next') };
  if (issues.length) return blockedAudit('supplier-delta-audit.json', issues);
  const { status, deltaCsv, signOffHtml, auditJson } = await buildSupplierDelta(previous, next, mappings);
  const audit = artifact('audit', 'supplier-delta-audit.json', auditJson);
  return status === 'ready' && deltaCsv !== null && signOffHtml !== null
    ? result('ready', audit, artifact('sign-off', 'supplier-delta-sign-off.html', signOffHtml), artifact('delta', 'supplier-delta-report.csv', deltaCsv))
    : result('blocked', audit);
}

export async function dispatchCli(request: CliRequest): Promise<CliResult> {
  switch (request.mode) {
    case 'transcode-utf8': {
      const { source, options } = request;
      const { output, ...report } = await inspectMojibake(source.bytes, options);
      const audit = artifact('audit-json', transcodeFilenames.audit, json({
        version: 1, filename: source.filename, options, mojibakeApplied: false, ...report,
      }));
      return result(report.status, ...(output ? [artifact('utf8-csv', transcodeFilenames.csv, output)] : []), audit);
    }
    case 'starter-template': {
      const { bytes, ...report } = generateStoreCsvStarter(request.target);
      const audit = artifact('audit-json', starterTemplateAuditFilename, json({ version: 1, ...report }));
      return result(report.status, ...(bytes ? [artifact('starter-csv', report.filename, bytes)] : []), audit);
    }
    case 'sheet-diff': {
      const { baseline, updated, options } = request;
      const checked = compareSheets(baseline, updated, options);
      const audit = artifact('audit-json', sheetDiffFilenames.audit, await createSheetDiffAudit(baseline, updated, checked));
      return checked.reportCsv && checked.reportHtml
        ? result(checked.status, artifact('diff-csv', sheetDiffFilenames.csv, checked.reportCsv),
          artifact('diff-html', sheetDiffFilenames.html, checked.reportHtml), audit)
        : result(checked.status, audit);
    }
    case 'alt-text-audit': {
      const checked = auditAltText(request.source, request.options);
      const audit = artifact('audit-json', altTextFilenames.audit, await createAltTextAudit(request.source, checked));
      return checked.importCsv && checked.rollbackCsv
        ? result(checked.status, artifact('import-csv', altTextFilenames.import, checked.importCsv),
          artifact('rollback-csv', altTextFilenames.rollback, checked.rollbackCsv), audit)
        : result(checked.status, audit);
    }
    case 'merge-files': {
      const checked = mergeMultiFiles(request.sources, request.options);
      const audit = artifact('audit-json', mergeFilenames.audit, await createMergeAudit(request.sources, checked));
      return checked.output ? result('ready', artifact('merged-csv', checked.output.filename, checked.output.bytes), audit) : result('blocked', audit);
    }
    case 'qbo-preflight': {
      const checked = preflightQbo(request);
      const audit = artifact('audit-json', qboAuditFilename, await createQboAudit(request, checked));
      return result(checked.status, ...checked.chunks.map(({ filename, bytes }, index) => artifact(`bank-csv-${index + 1}`, filename, bytes)), audit);
    }
    case 'repair': return repair(request);
    case 'categorize': {
      const { status, artifacts: { categorizedCsv, accountSummaryCsv, auditJson, signoffHtml } } = await categorizeTransactions(request);
      const filenames = categorizationFilenames;
      const audit = artifact('audit', filenames.auditJson, auditJson);
      return categorizedCsv !== null && accountSummaryCsv !== null && signoffHtml !== null
        ? result(status, artifact('categorized', filenames.categorizedCsv, categorizedCsv),
          artifact('account-summary', filenames.accountSummaryCsv, accountSummaryCsv), audit,
          artifact('sign-off', filenames.signoffHtml, signoffHtml))
        : result(status, audit);
    }
    case 'price-diff': {
      if (request.platform !== 'amazon') return priceDiff(request);
      const { status, updateBytes, rollbackBytes, fileNames, auditJson } = await buildAmazonPriceDiff(request.baseline, request.proposal);
      return result(status, artifact('audit', fileNames.audit, auditJson),
        ...(updateBytes && rollbackBytes ? [artifact('update', fileNames.update, updateBytes), artifact('rollback', fileNames.rollback, rollbackBytes)] : []));
    }
    case 'verify': {
      const report = await inspectImport(request.platform, request.baseline.bytes, request.candidate.bytes, request.matchedUpdate?.bytes);
      return result(report.verdict, artifact('report', 'verify-report.json', json(report)));
    }
    case 'promo': {
      const promo = await buildPromoCampaign(request.platform, request.baseline.bytes, { ...request.options, costSheet: request.costSheet?.bytes });
      const { audit, signoff, launch, revert } = promo.fileNames;
      const report = artifact('audit', audit, promo.auditJson);
      return promo.canExport && promo.launchCsv !== null && promo.revertCsv !== null && promo.signoffHtml !== null
        ? result('ready', report, artifact('sign-off', signoff, promo.signoffHtml), artifact('launch', launch, promo.launchCsv), artifact('revert', revert, promo.revertCsv))
        : result('blocked', report);
    }
    case 'wholesale-sheet': {
      const { platform, baseline, options, branding } = request;
      const { buyerCsv, shopifyCsv, lineSheetHtml, internalCsv, auditJson, fileNames } =
        await buildWholesalePriceList(platform, baseline.bytes, options, branding);
      const audit = artifact('audit', fileNames.audit, auditJson);
      return buyerCsv !== null && shopifyCsv !== null && lineSheetHtml !== null && internalCsv !== null
        ? result('ready', audit, artifact('buyer-csv', fileNames.buyer, buyerCsv), artifact('shopify-b2b-csv', fileNames.shopify, shopifyCsv),
          artifact('buyer-line-sheet-html', fileNames.lineSheet, lineSheetHtml), artifact('internal-margin-csv', fileNames.internal, internalCsv))
        : result('blocked', audit);
    }
    case 'catalog-hygiene': {
      const { status, artifacts: { issuesCsv, auditJson, reportHtml, catalogs } } =
        await auditCatalogHygiene(request.sources, request.options);
      return result(status === 'READY' ? 'ready' : 'blocked',
        { role: 'issues-csv', ...issuesCsv }, { role: 'audit-json', ...auditJson }, { role: 'report-html', ...reportHtml },
        ...catalogs.flatMap(({ sourceIndex, cleanedCsv, rollbackCsv }) => [
          { role: 'source-' + sourceIndex + '-cleaned-csv', ...cleanedCsv },
          { role: 'source-' + sourceIndex + '-rollback-csv', ...rollbackCsv },
        ]));
    }
    case 'reconcile-payouts': {
      const { status, artifacts: { pairsCsv, exceptionsCsv, auditJson, signoffHtml } } = await reconcilePayouts(request);
      return result(status === 'READY' ? 'ready' : 'blocked', { role: 'reconciled-pairs-csv', ...pairsCsv },
        { role: 'exceptions-csv', ...exceptionsCsv }, { role: 'audit-json', ...auditJson },
        { role: 'sign-off-html', ...signoffHtml });
    }
    case 'landed-cost': {
      const shipment = await allocateLandedCost(request);
      const audit = artifact('audit-json', landedCostFilenames.audit, shipment.files.audit);
      return shipment.status === 'blocked' ? result('blocked', audit) : result('ready',
        artifact('landed-cost-csv', landedCostFilenames.csv, shipment.files.csv), audit,
        artifact('landed-cost-html', landedCostFilenames.html, shipment.files.html));
    }
    case 'stock-transfer': {
      const { status, auditJson, pickListCsv, updateCsv, rollbackCsv, slipHtml } =
        await buildStockTransfer(request.baseline, request.rules, request.options);
      return result(status, artifact('audit-json', stockTransferFilenames.audit, auditJson),
        ...(pickListCsv ? [artifact('pick-list-csv', stockTransferFilenames.pickList, pickListCsv)] : []),
        ...(updateCsv && rollbackCsv ? [
          artifact('inventory-update-csv', stockTransferFilenames.update, updateCsv),
          artifact('inventory-rollback-csv', stockTransferFilenames.rollback, rollbackCsv),
        ] : []),
        ...(slipHtml ? [artifact('transfer-slip-html', stockTransferFilenames.html, slipHtml)] : []));
    }
    case 'rma-reconcile': {
      const { status, files } = await reconcileRma(request);
      const audit = artifact('audit-json', rmaFilenames.audit, files.audit);
      return status === 'blocked' ? result(status, audit) : result(status,
        artifact('refund-ledger-csv', rmaFilenames.refundLedger, files.refundLedger),
        artifact('restock-delta-csv', rmaFilenames.restockDelta, files.restockDelta),
        artifact('writeoff-ledger-csv', rmaFilenames.writeoffLedger, files.writeoffLedger),
        artifact('sign-off-html', rmaFilenames.html, files.html), audit);
    }
    case 'vat-audit': {
      const { status, files } = await auditVat(request);
      const audit = artifact('audit-json', vatFilenames.audit, files.audit);
      return status === 'blocked' ? result(status, audit) : result(status,
        artifact('filing-summary-csv', vatFilenames.filingSummary, files.filingSummary),
        artifact('verified-register-csv', vatFilenames.register, files.register),
        artifact('sign-off-html', vatFilenames.html, files.html), audit);
    }
    case 'reorder-forecast': {
      const forecast = await buildReorderForecast(request);
      const audit = artifact('audit-json', reorderForecastFilenames.audit, forecast.files.audit);
      const batch = forecast.status === 'blocked' ? result('blocked', audit) : result('ready',
        artifact('po-ready-thresholds-csv', reorderForecastFilenames.csv, forecast.files.csv),
        artifact('forecast-plan-html', reorderForecastFilenames.html, forecast.files.html), audit);
      return { ...batch, availabilityBasis: forecast.availabilityBasis };
    }
    case 'order-picklist': {
      const { status, files } = await buildOrderPicklist(request);
      return result(status,
        ...(files.picklist ? [artifact('picklist-csv', orderPicklistFilenames.picklist, files.picklist)] : []),
        artifact('exceptions-csv', orderPicklistFilenames.exceptions, files.exceptions),
        ...(files.shortages ? [artifact('shortages-csv', orderPicklistFilenames.shortages, files.shortages)] : []),
        artifact('audit-json', orderPicklistFilenames.audit, files.audit),
        ...(files.html ? [artifact('pick-sheet-html', orderPicklistFilenames.html, files.html)] : []));
    }
    case 'mena-preflight': {
      const checked = preflightMenaCatalog(request);
      const { status, parts, rollback, factCheck } = checked;
      const artifacts = [
        ...parts.map(({ filename, bytes }, index) => artifact('catalog-part-' + (index + 1) + '-csv', filename, bytes)),
        ...(rollback ? [artifact('price-rollback-csv', rollback.filename, rollback.bytes)] : []),
        ...(factCheck ? [
          artifact('fact-check-html', menaCatalogFilenames.factCheckHtml, factCheck.html),
          artifact('fact-check-json', menaCatalogFilenames.factCheckJson, factCheck.json),
        ] : []),
        artifact('audit-json', menaCatalogFilenames.audit, await createMenaCatalogAudit(request, checked)),
      ];
      return { ...result(status), artifacts };
    }
    case 'apply-patches': {
      const input = { ...request, strict: true };
      let ledger = createInlineRepairLedger(input);
      let patchRejection: NonNullable<Parameters<typeof createMenaCatalogAudit>[2]>['patchRejection'];
      for (const [index, patch] of request.patches.entries()) {
        const applied = ledger.apply(patch);
        if (!applied.ok) {
          patchRejection = { patchNumber: index + 1, reason: applied.reason, patch };
          break;
        }
        ledger = applied.ledger;
      }
      const checked = ledger.result;
      const inlineChanges = ledger.changes;
      if (patchRejection || checked.status !== 'ready') {
        const held = {
          ...checked, status: 'blocked' as const, parts: [], rollback: null, factCheck: null,
          rollbackStatus: request.baseline ? 'held' as const : 'no-baseline' as const,
          summary: { ...checked.summary, exportedRows: 0, withheldRows: checked.summary.rows },
          diagnostics: checked.diagnostics.map(issue => issue.applied ? { ...issue, applied: false } : issue),
        };
        return result('blocked', artifact('audit-json', menaCatalogFilenames.audit,
          await createMenaCatalogAudit(input, held, { inlineChanges, patchRejection })));
      }
      const custodyFile = async (role: DiagnosticCustodyEntry['role'], { filename, bytes }: CliFile): Promise<DiagnosticCustodyEntry> =>
        ({ role, filename, sha256: await sha256(bytes) });
      const custody = await Promise.all([
        custodyFile('source', request.source),
        ...(request.baseline ? [custodyFile('baseline', request.baseline)] : []),
        ...checked.parts.map(part => custodyFile('output', part)),
      ]);
      const diagnostic = serializeDiagnosticSummary(createMenaDiagnosticSummary(checked, { custody, inlineChanges }), 'html');
      const original = ledger.artifact('original-rollback');
      const inlineAudit = ledger.artifact('inline-audit-csv');
      const native = checked.parts.map(({ filename, bytes }, index) => artifact('catalog-part-' + (index + 1) + '-csv', filename, bytes));
      const { rollback, factCheck } = checked;
      return result('ready', ...native, artifact('original-rollback-csv', original.filename, original.bytes),
        artifact('inline-audit-csv', inlineAudit.filename, inlineAudit.bytes), artifact('diagnostic-html', diagnostic.filename, diagnostic.bytes),
        ...(rollback ? [artifact('price-rollback-csv', rollback.filename, rollback.bytes)] : []),
        ...(factCheck ? [artifact('fact-check-html', menaCatalogFilenames.factCheckHtml, factCheck.html),
          artifact('fact-check-json', menaCatalogFilenames.factCheckJson, factCheck.json)] : []),
        artifact('audit-json', menaCatalogFilenames.audit, await createMenaCatalogAudit(input, checked, {
          inlineChanges, inlineArtifacts: [original, inlineAudit, diagnostic],
        })));
    }
    case 'supplier-delta': return supplierDelta(request.previous, request.next);
    case 'supplier-map': {
      const checked = mapSupplierCatalog(request);
      const audit = artifact('audit-json', supplierMapperAuditFilename, await createSupplierMapperAudit(request, checked));
      return checked.output
        ? result(checked.status, artifact('supplier-catalog-csv', checked.output.filename, checked.output.bytes), audit)
        : result(checked.status, audit);
    }
    case 'cost-creep': {
      const { status, auditJson, historyCsv, briefHtml } = await buildCostCreep(request.periods, request.options);
      const audit = artifact('audit-json', costCreepFilenames.auditJson, auditJson);
      return status === 'ready' && historyCsv !== null && briefHtml !== null
        ? result('ready', artifact('history-csv', costCreepFilenames.historyCsv, historyCsv), audit,
          artifact('vendor-brief-html', costCreepFilenames.briefHtml, briefHtml))
        : result('blocked', audit);
    }
    case 'purchase-order': {
      const { status, auditJson, supplierCsvs, summaryCsv, packHtml } = await buildPurchaseOrder(request.baseline, request.suppliers, request.options);
      const audit = artifact('audit-json', auditJson.filename, auditJson.content);
      return status === 'ready' && summaryCsv !== null && packHtml !== null
        ? result(status, ...supplierCsvs.map(({ supplierIndex, filename, content }) => artifact(`supplier-${supplierIndex + 1}-po-csv`, filename, content)),
          artifact('summary-csv', summaryCsv.filename, summaryCsv.content), audit, artifact('order-pack-html', packHtml.filename, packHtml.content))
        : result('blocked', audit);
    }
    case 'inventory-sync': {
      const suppliers = request.suppliers.map(({ columns, ...source }): InventorySupplierSource => {
        const { skuColumn, quantityColumn } = columns;
        if (skuColumn === undefined || quantityColumn === undefined) return source;
        if ('index' in skuColumn && 'index' in quantityColumn) {
          return { ...source, mapping: { skuColumn: skuColumn.index, quantityColumn: quantityColumn.index } };
        }
        const { headers } = inspectInventorySupplier(source);
        const indexOf = (selection: CliColumn) => {
          if ('index' in selection) return selection.index;
          const first = headers.indexOf(selection.header);
          return first === headers.lastIndexOf(selection.header) ? first : -1;
        };
        return { ...source, mapping: { skuColumn: indexOf(skuColumn), quantityColumn: indexOf(quantityColumn) } };
      });
      const { status, updateCsv, rollbackCsv, auditJson, signOffHtml } = await buildInventorySync(request.baseline, suppliers, request.options);
      return result(status, artifact('audit', 'inventory-audit.json', auditJson), artifact('sign-off', 'inventory-sign-off.html', signOffHtml),
        ...(updateCsv && rollbackCsv ? [artifact('update', 'inventory-update.csv', updateCsv), artifact('rollback', 'inventory-rollback.csv', rollbackCsv)] : []));
    }
    case 'migrate': {
      const { sourcePlatform, targetPlatform, source } = request;
      const { artifacts: { targetCsv, auditJson, signOffHtml } } = await buildCatalogMigration(sourcePlatform, targetPlatform, source.bytes, source.filename);
      return result(targetCsv ? 'ready' : 'blocked', { role: 'audit', ...auditJson }, { role: 'sign-off', ...signOffHtml },
        ...(targetCsv ? [{ role: 'target', ...targetCsv }] : []));
    }
  }
}

export async function createCustodyManifest(mode: CliMode, exitCode: CliResult['exitCode'], inputs: readonly CliArtifact[], outputs: readonly CliArtifact[]): Promise<string> {
  const fingerprints = (files: readonly CliArtifact[]) => Promise.all(files.map(async ({ role, filename, bytes }) =>
    ({ role, filename, byteLength: bytes.byteLength, sha256: await sha256(bytes) })));
  const [inputFingerprints, outputFingerprints] = await Promise.all([fingerprints(inputs), fingerprints(outputs)]);
  return json({ version: 1, mode, exitCode, inputs: inputFingerprints, outputs: outputFingerprints });
}
