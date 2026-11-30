import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { repairCsvWithBytes } from '../../../src/core';
import { decodeCsv, parseCsv } from '../../../src/core/csv';
import { sheetDiffFilenames } from '../../../src/core/diff/sheet-diff';
import { transcodeFilenames } from '../../../src/core/encoding/mojibake-inspector';
import { inlineRepairFilenames } from '../../../src/core/inline-repair/engine';
import { maxMenaCatalogSourceBytes, menaCatalogFilenames } from '../../../src/core/mena-catalog/engine';
import { mergeFilenames } from '../../../src/core/merge/multi-file-merger';
import { orderPicklistFilenames } from '../../../src/core/order-picklist/engine';
import { qboAuditFilename } from '../../../src/core/qbo/qbo-preflight';
import { altTextFilenames } from '../../../src/core/seo-alt/alt-text-auditor';
import { createSupplierRecipe, serializeSupplierRecipe } from '../../../src/core/shopify-price-diff/recipe';
import { serializeWorkspaceProfile } from '../../../src/core/shopify-price-diff/workspace-profile';
import { buildSupplierMapperDemo, supplierMapperAuditFilename } from '../../../src/core/supplier-mapper/engine';
import { generateStoreCsvStarter, starterTemplateAuditFilename, storeCsvStarterTargets } from '../../../src/core/templates/store-csv-starters';
import { listWorkbookSheets } from '../../../src/core/xlsx';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const script = 'scripts/repair-cli.ts';
const tsx = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href;
const instant = '2026-01-02T10:20:30.000Z';
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64url');
const fixture = (file: string) => resolve(root, 'fixtures', file);
const readyRepair = fixture('freshbooks-expenses/expenses-verified.csv');
const reviewRepair = fixture('shopify/invalid-variant-price.csv');
// Cold tsx startup competes with the other Vitest workers on Windows.
const costCreepSpawnTimeout = 40_000;
const costCreepTestTimeout = 100_000;
const m21SpawnTimeout = 40_000;
const m21TestTimeout = 100_000;
const poSpawnTimeout = 40_000;
const poTestTimeout = 100_000;
const categorizeSpawnTimeout = 40_000;
const categorizeTestTimeout = 160_000;
const hygieneSpawnTimeout = 40_000;
const hygieneTestTimeout = 100_000;
const reconciliationSpawnTimeout = 40_000;
const reconciliationTestTimeout = 120_000;
const landedCostSpawnTimeout = 40_000;
const landedCostTestTimeout = 120_000;
const transferSpawnTimeout = 40_000;
const transferTestTimeout = 180_000;
let scratch: string;

beforeAll(() => {
  const directory = process.env.IMPORT_MEDIC_CLI_TEST_DIR ?? resolve(root, 'test-results', 'cli-automation');
  mkdirSync(directory, { recursive: true });
  scratch = mkdtempSync(resolve(directory, 'run-'));
});
afterAll(() => { if (scratch) rmSync(scratch, { recursive: true, force: true }); });

describe('A12 transcode and starter CLI', () => {
  // Cold tsx startups can compete with the full fuzz worker on Windows.
  const spawnTimeout = 75_000;
  const testTimeout = 3 * spawnTimeout + 15_000;

  it('holds ambiguous encoding and rechecks the source and emitted bytes after a confirmed override', () => {
    const input = fixture('encoding/windows-1256-products.csv');
    const held = resolve(scratch, 'transcode-encoding-held');
    verifyReceipt('transcode-utf8', 2, 'blocked', held, ['--input', input],
      { input }, [transcodeFilenames.audit], undefined, spawnTimeout);
    const heldAudit = JSON.parse(readFileSync(resolve(held, transcodeFilenames.audit), 'utf8'));
    expect(heldAudit).toMatchObject({ diagnostics: [{ code: 'ambiguous-encoding' }], mojibakeApplied: false });
    expect(heldAudit.custody).not.toHaveProperty('outputSha256');
    const ready = resolve(scratch, 'transcode-encoding-ready');
    verifyReceipt('transcode-utf8', 0, 'ready', ready, ['--input', input, '--source-encoding', 'windows-1256', '--delimiter', 'semicolon'],
      { input }, [transcodeFilenames.csv, transcodeFilenames.audit], undefined, spawnTimeout);
    const output = readFileSync(resolve(ready, transcodeFilenames.csv));
    expect(output).toEqual(Buffer.from('\uFEFFSKU,Name\r\n00123,سعودي\r\n00881,كوب', 'utf8'));
    expect(JSON.parse(readFileSync(resolve(ready, transcodeFilenames.audit), 'utf8'))).toMatchObject({
      encoding: 'windows-1256', delimiter: ';', rowCount: 2, mojibakeApplied: false,
      custody: { sourceSha256: digest(readFileSync(input)), outputSha256: digest(output), outputByteLength: output.length },
    });
  }, testTimeout);

  it('withholds the native CSV for formula risk and preserves already encoded mojibake text in ready files', () => {
    const formula = content('encoding-formula.csv', 'SKU,Name\r\n00123,"=1+1"');
    const held = resolve(scratch, 'transcode-formula-held');
    verifyReceipt('transcode-utf8', 2, 'blocked', held, ['--input', formula],
      { input: formula }, [transcodeFilenames.audit], undefined, spawnTimeout);
    expect(JSON.parse(readFileSync(resolve(held, transcodeFilenames.audit), 'utf8'))).toMatchObject({
      diagnostics: [{ code: 'formula-risk', line: 2, column: 2 }],
    });

    const source = fixture('encoding/utf8-mojibake-products.csv');
    const ready = resolve(scratch, 'transcode-mojibake-preview');
    verifyReceipt('transcode-utf8', 0, 'ready', ready, ['--input', source],
      { input: source }, [transcodeFilenames.csv, transcodeFilenames.audit], undefined, spawnTimeout);
    const output = readFileSync(resolve(ready, transcodeFilenames.csv));
    expect(parseCsv(decodeCsv(output).text).records.slice(1).map(({ cells }) => cells)).toEqual([
      ['00123', 'Ø³Ø¹ÙˆØ¯ÙŠ'], ['00881', 'cafÃ©'],
    ]);
    expect(JSON.parse(readFileSync(resolve(ready, transcodeFilenames.audit), 'utf8'))).toMatchObject({
      mojibakeApplied: false, mojibake: [{ before: 'Ø³Ø¹ÙˆØ¯ÙŠ', after: 'سعودي' }, { before: 'cafÃ©', after: 'café' }],
    });
  }, testTimeout);

  it.each(storeCsvStarterTargets)('writes deterministic local-preflight %s starter and output-only custody', target => {
    const outDir = resolve(scratch, 'starter-' + target);
    const starter = generateStoreCsvStarter(target);
    verifyReceipt('starter-template', 0, 'ready', outDir, ['--target', target], {},
      [starter.filename, starterTemplateAuditFilename], undefined, spawnTimeout);
    expect(Uint8Array.from(readFileSync(resolve(outDir, starter.filename)))).toEqual(starter.bytes);
    expect(JSON.parse(readFileSync(resolve(outDir, starterTemplateAuditFilename), 'utf8'))).toMatchObject({
      target, rowCount: 2, status: 'ready', diagnostics: [],
    });
  }, testTimeout);

  it('rejects mode-specific unknown flags and invalid choices before writing an output directory', () => {
    const outDir = resolve(scratch, 'invalid-a12');
    for (const argumentsToCheck of [
      ['--mode', 'transcode-utf8', '--target', 'shopify-products'],
      ['--mode', 'transcode-utf8', '--delimiter', 'pipe'],
      ['--mode', 'starter-template', '--target', 'unknown-store'],
    ]) {
      const run = cli([...argumentsToCheck, '--out-dir', outDir], root, spawnTimeout);
      expect(run.status).toBe(1);
      expect(run.stderr).not.toBe('');
      expect(run.stdout).toBe('');
    }
    expect(() => readdirSync(outDir)).toThrow();
  }, testTimeout);
});

describe('A10 sheet-diff and alt-text-audit CLI', () => {
  const spawnTimeout = 75_000;
  const testTimeout = 180_000;

  it('blocks a blank WooCommerce tax column and writes only an identifiable explicit custom image-alt field', () => {
    const { import: imported, rollback, audit } = altTextFilenames;
    const source = content('woo-tax-column.csv', 'ID,SKU,Name,Images,Tax class,Regular price\r\n107,00123,Cup,https://images.example.test/cup,,12.000');
    const held = resolve(scratch, 'woo-tax-column-held');
    verifyReceipt('alt-text-audit', 2, 'blocked', held, ['--platform', 'woocommerce', '--source', source, '--alt-column', 'Tax class'],
      { source }, [audit], undefined, spawnTimeout);
    expect(JSON.parse(readFileSync(resolve(held, audit), 'utf8'))).toMatchObject({ altColumn: null, proposals: [], custody: { outputs: [] },
      issues: [expect.objectContaining({ code: 'invalid-alt-column', line: 1, column: 'Tax class' })] });

    const custom = 'Meta: _product_image_alt_text';
    const csv = `ID,SKU,Name,Images,Tax class,Regular price,${custom}\r\n107,00123,Cup,https://images.example.test/cup,,12.000,`;
    const extended = content('woo-image-alt-column.csv', csv);
    const ready = resolve(scratch, 'woo-image-alt-column-ready');
    verifyReceipt('alt-text-audit', 0, 'ready', ready, ['--platform', 'woocommerce', '--source', extended, '--alt-column-b64', b64(custom)],
      { source: extended }, [imported, rollback, audit], undefined, spawnTimeout);
    const { records } = parseCsv(decodeCsv(readFileSync(resolve(ready, imported))).text);
    expect(records[0].cells.at(-1)).toBe(custom);
    expect(records[1].cells).toEqual(['107', '00123', 'Cup', 'https://images.example.test/cup', '', '12.000', 'Cup']);
    expect(readFileSync(resolve(ready, rollback)).subarray(3)).toEqual(readFileSync(extended));
  }, testTimeout);

  it('writes a CSV/XLSX diff for exact selected headers with SHA-256 and holds repeated keys', () => {
    const baseline = fixture('sheet-diff/baseline.csv');
    const updated = fixture('sheet-diff/updated.csv');
    const ready = resolve(scratch, 'sheet-diff-ready');
    verifyReceipt('sheet-diff', 0, 'ready', ready, ['--baseline', baseline, '--updated', updated, '--key-column-b64', b64('SKU')],
      { baseline, updated }, [sheetDiffFilenames.csv, sheetDiffFilenames.html, sheetDiffFilenames.audit], undefined, spawnTimeout);
    const receipt = JSON.parse(readFileSync(resolve(ready, sheetDiffFilenames.audit), 'utf8'));
    expect(receipt.summary).toEqual({ added: 1, removed: 1, changed: 2, unchanged: 1 });
    expect(receipt.rows[0]).toMatchObject({ key: '00123', baselineLine: 2, updatedLine: 2, changes: [{ deltaCents: '101', percent: null }] });
    expect(receipt.custody.outputs.map(({ filename, sha256 }: { filename: string; sha256: string }) =>
      [filename, sha256])).toEqual([sheetDiffFilenames.csv, sheetDiffFilenames.html].map(filename => [filename, digest(readFileSync(resolve(ready, filename)))]));
    const workbook = fixture('supplier-delta/synthetic-pricebook.xlsx');
    const prices = content('sheet-diff-prices.csv', 'Item Code,Cost\r\n00123,29.01\r\nKEPT,1.006');
    const sheet = resolve(scratch, 'sheet-diff-workbook');
    verifyReceipt('sheet-diff', 0, 'ready', sheet, ['--baseline', workbook, '--baseline-sheet-b64', b64('Q4_Prices'), '--updated', prices,
      '--baseline-key-column', 'SKU', '--updated-key-column', 'Item Code'], { baseline: workbook, updated: prices },
      [sheetDiffFilenames.csv, sheetDiffFilenames.html, sheetDiffFilenames.audit], undefined, spawnTimeout);
    expect(JSON.parse(readFileSync(resolve(sheet, sheetDiffFilenames.audit), 'utf8'))).toMatchObject({ baseline: { worksheet: 'Q4_Prices' },
      rows: expect.arrayContaining([
        expect.objectContaining({ key: '00123', baselineLine: 2, changes: expect.arrayContaining([expect.objectContaining({ column: 'Cost', deltaCents: '51' })]) }),
        expect.objectContaining({ key: 'KEPT', baselineLine: 8, changes: expect.arrayContaining([expect.objectContaining({ column: 'Cost', deltaCents: null })]) }),
      ]),
    });
    const repeated = fixture('sheet-diff/duplicate-keys.csv');
    const held = resolve(scratch, 'sheet-diff-held');
    verifyReceipt('sheet-diff', 2, 'blocked', held, ['--baseline', repeated, '--updated', updated], { baseline: repeated, updated },
      [sheetDiffFilenames.audit], undefined, spawnTimeout);
    expect(JSON.parse(readFileSync(resolve(held, sheetDiffFilenames.audit), 'utf8'))).toMatchObject({ issues: [{ code: 'duplicate-key', relatedLines: [2, 4] }],
      custody: { outputs: [] } });
  }, testTimeout);

  it('writes exact, reversible Shopify CSVs and a held audit without native exports', () => {
    const source = fixture('seo-alt/shopify-catalog.csv');
    const ready = resolve(scratch, 'alt-audit-ready');
    const { import: imported, rollback, audit } = altTextFilenames;
    verifyReceipt('alt-text-audit', 0, 'ready', ready, ['--source', source, '--platform', 'shopify', '--language', 'ar'],
      { source }, [imported, rollback, audit], undefined, spawnTimeout);
    const incoming = readFileSync(source);
    const reverted = readFileSync(resolve(ready, rollback));
    expect(reverted.subarray(3)).toEqual(incoming);
    const parsed = parseCsv(decodeCsv(readFileSync(resolve(ready, imported))).text).records;
    expect(parsed[1].cells).toEqual(['stoneware', 'Stoneware mug', 'Harbor Studio', '00123', 'Blue', 'https://images.example.test/mug-blue.jpg', '1',
      'Stoneware mug — Blue من Harbor Studio', 'Handmade stoneware mug', '15.50', '']);
    expect(parsed[2].cells[7]).toBe('');
    const noChanges = resolve(scratch, 'alt-audit-no-changes');
    const reviewed = resolve(ready, imported);
    verifyReceipt('alt-text-audit', 0, 'no-changes', noChanges, ['--source', reviewed, '--platform', 'shopify'], { source: reviewed },
      [audit], undefined, spawnTimeout);
    const repeated = fixture('seo-alt/shopify-duplicate-handles.csv');
    const held = resolve(scratch, 'alt-audit-held');
    verifyReceipt('alt-text-audit', 2, 'blocked', held, ['--source', repeated, '--platform', 'shopify'], { source: repeated }, [audit], undefined, spawnTimeout);
    expect(JSON.parse(readFileSync(resolve(held, audit), 'utf8'))).toMatchObject({ issues: expect.arrayContaining([
      expect.objectContaining({ code: 'duplicate-handle', relatedLines: [2, 4] }),
    ]), custody: { outputs: [] } });
  }, testTimeout);
});

describe('A8 merge-files and qbo-preflight CLI', () => {
  const spawnTimeout = 75_000;
  const testTimeout = 180_000;

  it('binds two real Excel sheets independently and writes exact BOM CSV and custody', () => {
    const first = content('merge-catalog.csv', 'SKU,Title\r\n00020,"Title, first"');
    const workbookFile = readFileSync(fixture('supplier-delta/synthetic-pricebook.xlsx'));
    const [originalName] = listWorkbookSheets(workbookFile);
    const makeWorkbook = (ordinal: number, name: string, sku: string) => {
      const workbook = unzipSync(workbookFile);
      const xml = Object.keys(workbook).find(file => file.endsWith('/workbook.xml'))!;
      const sheet = Object.keys(workbook).find(file => file.endsWith('/worksheets/sheet1.xml'))!;
      workbook[xml] = strToU8(strFromU8(workbook[xml]).replace(`name="${originalName}"`, `name="${name}"`));
      workbook[sheet] = strToU8('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
        '<row r="3"><c t="inlineStr"><is><t>Item Code</t></is></c><c t="inlineStr"><is><t>Title</t></is></c></row>' +
        `<row r="7"><c t="inlineStr"><is><t>${sku}</t></is></c><c t="inlineStr"><is><t>Title ${ordinal}</t></is></c></row>` +
        '</sheetData></worksheet>');
      return content(`merge-catalog-${ordinal}.xlsx`, zipSync(workbook));
    };
    const left = makeWorkbook(1, 'April', '00021');
    const right = makeWorkbook(2, 'مخزون', '00022');
    const dir = resolve(scratch, 'a8-merge-ready');
    verifyReceipt('merge-files', 0, 'ready', dir, ['--source', first, '--source', left, '--sheet', 'April', '--source', right,
      '--sheet-b64', b64('مخزون'), '--include-source-file'], { 'source-1': first, 'source-2': left, 'source-3': right },
    [mergeFilenames.csv, mergeFilenames.audit], undefined, spawnTimeout);
    const bytes = readFileSync(resolve(dir, mergeFilenames.csv));
    expect(decodeCsv(bytes).encoding).toBe('utf-8-bom');
    expect(parseCsv(decodeCsv(bytes).text).records.map(({ cells }) => cells)).toEqual([
      ['SKU', 'Title', '_source_file'], ['00020', 'Title, first', 'merge-catalog.csv'],
      ['00021', 'Title 1', 'merge-catalog-1.xlsx'], ['00022', 'Title 2', 'merge-catalog-2.xlsx'],
    ]);
    expect(JSON.parse(readFileSync(resolve(dir, mergeFilenames.audit), 'utf8'))).toMatchObject({
      counts: { inputRows: 3, outputRows: 3, removedRows: 0 },
      rowSources: [{ sourceIndex: 1, line: 2 }, { sourceIndex: 2, line: 7 }, { sourceIndex: 3, line: 7 }],
      custody: { inputs: [first, left, right].map(path => ({ sha256: digest(readFileSync(path)) })),
        outputs: [{ filename: mergeFilenames.csv, sha256: digest(bytes) }] },
    });
  }, testTimeout);

  it('preserves merge conflict evidence and exits 2 with no production CSV', () => {
    const first = content('merge-first-conflict.csv', 'SKU,Title\n00021,"First\nName"\n00022,Other');
    const second = content('merge-second-conflict.csv', 'Variant SKU,Title\n00021,Second Name');
    const dir = resolve(scratch, 'a8-merge-held');
    verifyReceipt('merge-files', 2, 'blocked', dir, ['--source', first, '--source', second], { 'source-1': first, 'source-2': second },
      [mergeFilenames.audit], undefined, spawnTimeout);
    expect(JSON.parse(readFileSync(resolve(dir, mergeFilenames.audit), 'utf8'))).toMatchObject({
      counts: { inputRows: 3, outputRows: 0, duplicateRows: 1, removedRows: 0 },
      duplicates: [{ sku: '00021', contenders: [{ sourceIndex: 1, line: 2 }, { sourceIndex: 2, line: 2 }], conflictingColumns: ['Title'], winner: null }],
      custody: { outputs: [] },
    });
  }, testTimeout);

  it('writes the exact ready QBO layout and explicitly holds ambiguous dates or duplicated projected transactions', () => {
    const bank = content('qbo-ambiguous-bank.csv', 'Transaction Date,Payee,Transaction Amount\r\n06/15/2026,"Shop, deposit",$75.5\r\n03/04/2026,Payment,($125.50)');
    const ready = resolve(scratch, 'a8-qbo-ready');
    const held = resolve(scratch, 'a8-qbo-ambiguous');
    const filename = 'qbo-preflight-001.csv';
    verifyReceipt('qbo-preflight', 0, 'ready', ready, ['--input', bank, '--date-order', 'MDY', '--qbo-layout', '4col'],
      { input: bank }, [filename, qboAuditFilename], undefined, spawnTimeout);
    const bytes = readFileSync(resolve(ready, filename));
    expect(bytes.toString('utf8')).toBe('Date,Description,Credit,Debit\r\n06/15/2026,"Shop, deposit",,75.50\r\n03/04/2026,Payment,125.50,');
    expect(parseCsv(decodeCsv(bytes).text).records.map(({ cells }) => cells)).toEqual([['Date', 'Description', 'Credit', 'Debit'],
      ['06/15/2026', 'Shop, deposit', '', '75.50'], ['03/04/2026', 'Payment', '125.50', '']]);
    expect(JSON.parse(readFileSync(resolve(ready, qboAuditFilename), 'utf8')).custody).toMatchObject({
      source: { sha256: digest(readFileSync(bank)) }, outputs: [{ filename, rowCount: 2, sourceLines: [2, 3], sha256: digest(bytes) }],
    });
    verifyReceipt('qbo-preflight', 2, 'blocked', held, ['--input', bank], { input: bank }, [qboAuditFilename], undefined, spawnTimeout);
    expect(JSON.parse(readFileSync(resolve(held, qboAuditFilename), 'utf8'))).toMatchObject({
      diagnostics: [{ code: 'date-order-ambiguous', line: 3 }], custody: { outputs: [] },
    });
    const duplicate = content('qbo-duplicate-bank.csv', 'Date,Description,Amount\r\n2026-03-15,"Shop\r\n One",($125.50)\r\n03/15/2026,Shop One,-125.5');
    const dupDir = resolve(scratch, 'a8-qbo-duplicate');
    verifyReceipt('qbo-preflight', 2, 'blocked', dupDir, ['--input', duplicate], { input: duplicate }, [qboAuditFilename], undefined, spawnTimeout);
    expect(JSON.parse(readFileSync(resolve(dupDir, qboAuditFilename), 'utf8'))).toMatchObject({
      duplicateTransactions: { groupCount: 1, affectedRows: 2, groups: [{ date: '2026-03-15', amount: '-125.5', lines: [2, 4] }] },
      custody: { outputs: [] },
    });
  }, testTimeout);
});

describe('A4 supplier-map CLI', () => {
  const spawnTimeout = 75_000;
  const testTimeout = 180_000;
  const audit = supplierMapperAuditFilename;
  const baseFlags = ['--source-currency', 'CNY', '--target-currency', 'SAR', '--fx-rate', '0.52'];

  it('writes native BOM CSV, stable audit and exact custody for the real supplier demo', () => {
    const demo = buildSupplierMapperDemo();
    const input = content(demo.source.filename, demo.source.bytes);
    const dir = resolve(scratch, 'supplier-map-ready');
    const filename = 'salla-v1-supplier-map.csv';
    verifyReceipt('supplier-map', 0, 'ready', dir, ['--target', 'salla', '--input', input, ...baseFlags,
      '--markup-multiplier', '2', '--rounding', 'none', '--ignore-column', '7'],
      { input }, [filename, audit], undefined, spawnTimeout);
    const data = readFileSync(resolve(dir, filename));
    expect([...data.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const [header, first, ...rows] = parseCsv(decodeCsv(data).text).records;
    expect(header.cells).toEqual(['Product Name', 'Price', 'SKU', 'Variant', 'Quantity', 'Images', 'Currency']);
    expect(first.cells).toEqual(['زجاجة ماء معزولة / Insulated water bottle', '13.00', '00881',
      'أزرق Blue', '120', 'https://example.com/bottle.jpg', 'SAR']);
    expect(rows).toHaveLength(9);
    const checked = JSON.parse(readFileSync(resolve(dir, audit), 'utf8'));
    expect(checked).toMatchObject({
      target: 'salla-v1', rowCount: 10,
      source: { sha256: digest(readFileSync(input)) },
      output: { filename, sha256: digest(data), byteLength: data.length },
    });
    expect(checked.columns[6]).toMatchObject({ confirmed: true, disposition: 'ignored', nonemptyCount: 10 });
  }, testTimeout);

  it('applies a confirmed fuzzy column and target-margin roundings via a short target flag', () => {
    const input = content('supplier-fuzzy.csv', 'Vendor SKU,Product Ttle,Unit Price\r\n00881,قارورة / Flask,12.50');
    const dir = resolve(scratch, 'supplier-map-confirmed');
    const filename = 'zid-v1-supplier-map.csv';
    verifyReceipt('supplier-map', 0, 'ready', dir, ['--target', 'zid', '--input', input, ...baseFlags,
      '--map', '2=name', '--target-margin', '20', '--rounding', 'ending-95'],
      { input }, [filename, audit], undefined, spawnTimeout);
    const data = readFileSync(resolve(dir, filename));
    expect(parseCsv(decodeCsv(data).text).records.map(row => row.cells)).toEqual([
      ['Arabic Name', 'Price', 'SKU', 'Currency'], ['قارورة / Flask', '8.95', '00881', 'SAR'],
    ]);
  }, testTimeout);

  it('reads a selected XLSX worksheet through the same CLI boundary and keeps its text SKU', () => {
    const workbook = unzipSync(readFileSync(fixture('supplier-delta/synthetic-pricebook.xlsx')));
    const sheet = Object.keys(workbook).find(name => /\/worksheets\/sheet1\.xml$/i.test(name))!;
    workbook[sheet] = strToU8('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
      '<row r="4"><c t="inlineStr"><is><t>SKU编码</t></is></c><c t="inlineStr"><is><t>商品名称</t></is></c><c t="inlineStr"><is><t>成本价</t></is></c></row>' +
      '<row r="7"><c t="inlineStr"><is><t>00881</t></is></c><c t="inlineStr"><is><t>قارورة / Flask</t></is></c><c><v>12.50</v></c></row>' +
      '</sheetData></worksheet>');
    const bytes = zipSync(workbook);
    const [worksheet] = listWorkbookSheets(bytes);
    const input = content('supplier-quotes.xlsx', bytes);
    const dir = resolve(scratch, 'supplier-map-xlsx');
    const filename = 'shopify-products-supplier-map.csv';
    verifyReceipt('supplier-map', 0, 'ready', dir, ['--target', 'shopify', '--input', input, '--worksheet', worksheet, ...baseFlags,
      '--markup-multiplier', '2'], { input }, [filename, audit], undefined, spawnTimeout);
    const checked = JSON.parse(readFileSync(resolve(dir, audit), 'utf8'));
    expect(checked).toMatchObject({ worksheet, rowCount: 1, source: { requestedWorksheet: worksheet, sha256: digest(bytes) } });
    const rows = parseCsv(decodeCsv(readFileSync(resolve(dir, filename))).text).records;
    expect(rows[1].cells).toEqual(['sku-00881', 'قارورة / Flask', 'Title', 'Default Title', '00881', '13.00']);
  }, testTimeout);

  it.each([
    ['competing-columns', 'SKU,Item Code,Title,Cost\n00881,00882,Flask,12.50', 1],
    ['missing-required-mapping', 'SKU,Cost\n00881,12.50', 1],
    ['duplicate-sku', 'SKU,Title,Cost\n00881,"قارورة\nFlask",12.50\n00881,Bottle,10.00', 2],
  ] as const)('withholds import bytes and records the physical source line for %s', (code, source, line) => {
    const input = content('supplier-' + code + '.csv', source);
    const dir = resolve(scratch, 'supplier-map-' + code);
    verifyReceipt('supplier-map', 2, 'blocked', dir, ['--target', 'shopify', '--input', input, ...baseFlags, '--markup-multiplier', '2'],
      { input }, [audit], undefined, spawnTimeout);
    const checked = JSON.parse(readFileSync(resolve(dir, audit), 'utf8'));
    expect(checked.output).toBeNull();
    expect(checked.diagnostics).toContainEqual(expect.objectContaining({
      code, line, ...(code === 'duplicate-sku' ? { relatedLines: [2, 4] } : {}),
    }));
  }, testTimeout);
});

describe('M34 order pick-list CLI', () => {
  const spawnTimeout = 75_000;
  const testTimeout = 180_000;
  const { picklist, exceptions, shortages, audit, html } = orderPicklistFilenames;
  const shopify = fixture('m34/shopify-orders.csv');
  const woo = fixture('m34/woocommerce-orders.csv');
  const salla = fixture('m34/salla-orders.csv');
  const sources = { 'order-1-shopify-orders': shopify, 'order-2-woocommerce-orders': woo, 'order-3-salla-orders': salla };
  const flags = ['--order', 'shopify-orders=' + shopify, '--order', 'woocommerce-orders=' + woo, '--order', 'salla-orders=' + salla];
  const readAudit = (directory: string) => JSON.parse(readFileSync(resolve(directory, audit), 'utf8'));

  it('writes a complete native three-channel batch with profile branding and exact custody', () => {
    const dir = resolve(scratch, 'warehouse-picklist');
    const stock = fixture('m34/warehouse-stock.csv');
    const profile = content('warehouse-profile.json', serializeWorkspaceProfile({
      version: 1, storeName: 'Warehouse Demo', platform: 'shopify', storeCurrency: 'USD',
      branding: { agencyName: 'Demo Warehouse', preparedFor: '', contactNote: 'Morning dispatch', accentKey: 'navy' },
    }));
    verifyReceipt('order-picklist', 0, 'ready', dir, [...flags, '--workspace-profile', profile, '--stock', stock],
      { ...sources, 'workspace-profile': profile, stock }, [picklist, exceptions, audit, html], undefined, spawnTimeout);
    expect(readAudit(dir).summary).toMatchObject({ totalOrders: 6, totalUnitsToPick: '19', totalValidUnits: '19', withheldDemandUnits: '0' });
    const body = readFileSync(resolve(dir, html), 'utf8');
    expect(body).toContain('Demo Warehouse');
    expect(body).toContain('Showing 5 of 5 ready SKU rows.');
    expect(body).toContain(digest(readFileSync(resolve(dir, picklist))));
  }, testTimeout);

  it('holds oversell without approval and fully isolates the short SKU when authorized', () => {
    const stock = fixture('m34/warehouse-short-stock.csv');
    const dir = resolve(scratch, 'warehouse-picklist-held');
    verifyReceipt('order-picklist', 2, 'blocked', dir, [...flags, '--stock', stock], { ...sources, stock },
      [exceptions, shortages, audit], undefined, spawnTimeout);
    expect(readAudit(dir).shortages[0]).toMatchObject({ sku: '00007', demand: '8', shortfall: '1', availableStock: '7' });
    const partial = resolve(scratch, 'warehouse-picklist-scoped');
    verifyReceipt('order-picklist', 0, 'partial', partial, [...flags, '--stock', stock, '--allow-partial-pick'], { ...sources, stock },
      [picklist, exceptions, shortages, audit, html], undefined, spawnTimeout);
    expect(readAudit(partial).summary).toMatchObject({ totalUnitsToPick: '11', totalValidUnits: '19', withheldDemandUnits: '8' });
    const rows = parseCsv(readFileSync(resolve(partial, picklist), 'utf8')).records.slice(1);
    expect(rows.map(({ cells }) => cells[1])).toEqual(['00042', 'W-01', 'SA-01', "'=1+1"]);
  }, testTimeout);

  it('holds a duplicate order/SKU across two exports even when partial picks are allowed', () => {
    const dir = resolve(scratch, 'warehouse-picklist-repeat');
    const duplicate = fixture('m34/duplicate-orders.csv');
    verifyReceipt('order-picklist', 2, 'blocked', dir,
      ['--order', 'shopify-orders=' + shopify, '--order', 'shopify-orders=' + duplicate, '--allow-partial-pick'],
      { 'order-1-shopify-orders': shopify, 'order-2-shopify-orders': duplicate }, [exceptions, audit], undefined, spawnTimeout);
    expect(readAudit(dir).issues).toContainEqual(expect.objectContaining({
      code: 'duplicate-order-sku', orderId: '#001', sku: '00007', filename: 'duplicate-orders.csv', line: 2,
    }));
  }, testTimeout);
});

describe('M33 MENA local CLI', () => {
  const spawnTimeout = 75_000;
  const testTimeout = 180_000;
  const { audit, factCheckHtml, factCheckJson, rollback } = menaCatalogFilenames;

  it('writes BOM splits and verified scoped rollback on ready and only review artifacts on RED', () => {
    const baseline = fixture('m33/salla-v01.csv');
    const input = fixture('m33/salla-v02-ready.csv');
    const dir = resolve(scratch, 'mena-salla-ready');
    const parts = ['salla-v1-part-001.csv', 'salla-v1-part-002.csv'];
    verifyReceipt('mena-preflight', 0, 'ready', dir, ['--preset', 'salla', '--input', input, '--baseline', baseline,
      '--max-chunk-bytes', '480', '--strict'], { input, baseline }, [...parts, rollback, factCheckHtml, factCheckJson, audit], undefined, spawnTimeout);
    const sourceRows = parseCsv(decodeCsv(readFileSync(input)).text).records;
    const exported = parts.flatMap((filename) => {
      const bytes = readFileSync(resolve(dir, filename));
      expect(bytes.length).toBeLessThan(480);
      expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      const decoded = decodeCsv(bytes);
      expect(decoded.text.startsWith('\uFEFF')).toBe(false);
      const [headers, ...data] = parseCsv(decoded.text).records;
      expect(headers.raw).toBe(sourceRows[0].raw);
      return data;
    });
    expect(exported).toHaveLength(4);
    for (const index of [0, 1, 3]) expect(exported[index].raw).toBe(sourceRows[index + 1].raw);
    expect(exported[2].cells[10]).toBe("'=1+1");
    const restored = parseCsv(decodeCsv(readFileSync(resolve(dir, rollback))).text).records;
    const previous = [...exported[0].cells];
    previous[1] = '299.50';
    expect(restored.map(({ cells }) => cells)).toEqual([sourceRows[0].cells, previous]);
    const receipt = JSON.parse(readFileSync(resolve(dir, audit), 'utf8'));
    expect(receipt.summary).toMatchObject({ exportedRows: 4, withheldRows: 0, untouchedRows: 3 });
    expect(receipt.custody.source.sha256).toBe(digest(readFileSync(input)));
    expect(receipt.custody.baseline.sha256).toBe(digest(readFileSync(baseline)));
    for (const record of receipt.custody.outputs) {
      const bytes = readFileSync(resolve(dir, record.filename));
      expect(record).toMatchObject({ bytes: bytes.length, sha256: digest(bytes) });
    }
    expect(JSON.parse(readFileSync(resolve(dir, factCheckJson), 'utf8'))).toMatchObject({
      complete: true, changes: [{ sku: 'XG-120', oldPrice: '299.50', newPrice: '289.50', currency: 'SAR' }],
    });

    const trap = fixture('m33/zid-v02-trap.csv');
    const prior = fixture('m33/zid-v01.csv');
    const hold = resolve(scratch, 'mena-zid-held');
    verifyReceipt('mena-preflight', 2, 'blocked', hold, ['--preset', 'zid', '--input', trap, '--baseline', prior],
      { input: trap, baseline: prior }, [factCheckHtml, factCheckJson, audit], undefined, spawnTimeout);
    const held = JSON.parse(readFileSync(resolve(hold, audit), 'utf8'));
    expect(held.summary).toMatchObject({ rows: 10, blockers: 3, reviewRequired: 6, exportedRows: 0 });
    expect(held.custody.outputs.map(({ filename }: { filename: string }) => filename)).toEqual([factCheckHtml, factCheckJson]);
  }, testTimeout);

  it('makes the default scoped partial explicit and withholds all CSV under strict review', () => {
    const input = content('mena-review.csv', 'Arabic Name,Price,SKU,Stock\nقهوة,14.00,00419,infinite\nشاي,SAR 20,00900,5');
    const flags = ['--preset', 'zid', '--input', input, '--max-rows-per-chunk', '1'];
    const partial = resolve(scratch, 'mena-review-partial');
    verifyReceipt('mena-preflight', 0, 'partial', partial, flags, { input },
      ['zid-v1-part-001.csv', audit], undefined, spawnTimeout);
    const auditData = JSON.parse(readFileSync(resolve(partial, audit), 'utf8'));
    expect(auditData.summary).toMatchObject({ rows: 2, exportedRows: 1, withheldRows: 1 });
    expect(auditData.diagnostics).toContainEqual(expect.objectContaining({ rowNumber: 3, sku: '00900', before: 'SAR 20' }));
    const held = resolve(scratch, 'mena-review-strict');
    verifyReceipt('mena-preflight', 2, 'blocked', held, [...flags, '--strict'], { input }, [audit], undefined, spawnTimeout);
  }, testTimeout);

  it('rejects oversized local inputs before publishing any artifacts', () => {
    const path = content('oversized-mena.csv', '');
    truncateSync(path, maxMenaCatalogSourceBytes + 1);
    const out = 'mena-oversized';
    const run = cli(['--mode', 'mena-preflight', '--preset', 'salla', '--input', path, '--out-dir', resolve(scratch, out)], root, spawnTimeout);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('25,000,000 bytes');
    expect(readdirSync(scratch)).not.toContain(out);
  }, testTimeout);
});

describe('A6 apply-patches local CLI', () => {
  const spawnTimeout = 75_000;
  const { audit } = menaCatalogFilenames;
  const blank = { target: { rowNumber: 2, column: 'Price' }, kind: 'missing-price', before: '', after: '0012.30' };

  it('publishes exact native, rollback, audit and diagnostic files with repeatable custody', () => {
    const original = '\uFEFFProduct Name,Price,SKU,Currency\r\n"منتج\nجديد",,00007,SAR\rعربي,0010.09 ريال,00008,SAR';
    const input = content('a6-ready-unsigned.csv', original);
    const strip = { target: { rowNumber: 4, column: 'Price' }, kind: 'strip-currency', before: '0010.09 ريال', after: '0010.09', confirmed: true };
    const patches = content('a6-patches.json', JSON.stringify([blank, strip]));
    const flags = ['--preset', 'salla', '--input', input, '--patches', patches];
    const first = resolve(scratch, 'a6-apply-first');
    const repeat = resolve(scratch, 'a6-apply-repeat');
    const output = ['salla-v1-part-001.csv', inlineRepairFilenames['original-rollback'], inlineRepairFilenames['inline-audit-csv'],
      'importmedic-before-after-diagnostic.html', audit];
    verifyReceipt('apply-patches', 0, 'ready', first, flags, { input, patches }, output, undefined, spawnTimeout);
    verifyReceipt('apply-patches', 0, 'ready', repeat, flags, { input, patches }, output, undefined, spawnTimeout);
    for (const filename of [...output, 'custody-manifest.json']) {
      expect(readFileSync(resolve(first, filename))).toEqual(readFileSync(resolve(repeat, filename)));
    }
    expect(readFileSync(resolve(first, output[1]))).toEqual(readFileSync(input));
    expect(parseCsv(decodeCsv(readFileSync(resolve(first, output[0]))).text).records.slice(1).map(row => row.cells)).toEqual([
      ['منتج\nجديد', '0012.30', '00007', 'SAR'],
      ['عربي', '0010.09', '00008', 'SAR'],
    ]);
    expect(parseCsv(decodeCsv(readFileSync(resolve(first, output[2]))).text).records.at(-1)?.cells)
      .toEqual(['4', 'Price', 'strip-currency', '0010.09 ريال', '0010.09', '0010.09', '0010.09 ريال']);
    const html = readFileSync(resolve(first, output[3]), 'utf8');
    expect(html).toContain('Inline cell repairs');
    expect(html).toContain('0010.09 ريال');
    expect(html).toContain(digest(readFileSync(input)));
    expect(html).toContain("connect-src 'none'");
  }, 180_000);

  it('holds residual findings, repeated targets and structurally valid files with bad coordinates', () => {
    const input = content('a6-residual.csv', 'Product Name,Price,SKU\nمنتج,,00007\nمراجعة,+4,00008');
    const flags = ['--preset', 'salla-v1', '--input', input];
    const run = (label: string, sequence: unknown[]) => {
      const patches = content('a6-' + label + '.json', JSON.stringify(sequence));
      const directory = resolve(scratch, 'a6-' + label);
      verifyReceipt('apply-patches', 2, 'blocked', directory, [...flags, '--patches', patches], { input, patches }, [audit], undefined, spawnTimeout);
      return JSON.parse(readFileSync(resolve(directory, audit), 'utf8'));
    };
    expect(run('residual', [blank])).toMatchObject({ summary: { blockers: 1, exportedRows: 0, withheldRows: 2 }, custody: { outputs: [] } });
    expect(run('repeated-target', [blank, blank])).toMatchObject({ patchRejection: { patchNumber: 2, reason: 'stale' }, custody: { outputs: [] } });
    const target = { rowNumber: 0.5, column: '' };
    expect(run('invalid-target', [{ ...blank, target }])).toMatchObject({
      patchRejection: { patchNumber: 1, reason: 'conflict', patch: { target } },
      custody: { outputs: [] },
    });
  }, 250_000);
});

function content(name: string, value: string | Uint8Array): string {
  const filename = resolve(scratch, name);
  writeFileSync(filename, value);
  return filename;
}

function cli(args: string[], cwd = root, timeout = 15_000) {
  const run = spawnSync(process.execPath, ['--import', tsx, resolve(root, script), ...args], {
    cwd, windowsHide: true, timeout, env: { ...process.env, TEMP: scratch, TMP: scratch, TMPDIR: scratch },
  });
  if (run.error) throw run.error;
  return { ...run, stdout: run.stdout.toString('utf8'), stderr: run.stderr.toString('utf8') };
}

describe('M30 VAT audit CLI on real invoice files', () => {
  // The cold Node/tsx child crossed 40 seconds during parallel Windows validation.
  const spawnTimeout = 75_000;
  const testTimeout = 180_000;
  const audit = 'vat-audit.json';
  const report = 'vat-prefiling-sign-off.html';
  const summary = 'vat-filing-summary.csv';
  const register = 'verified-invoice-register.csv';
  const fixtureFor = (name: string) => fixture('m30/' + name);
  const auditFor = (dir: string) => JSON.parse(readFileSync(resolve(dir, audit), 'utf8'));

  it('writes exact custody for the ready demo files and checks explicit custom rates', () => {
    const ledger = fixtureFor('invoice-ledger.csv');
    const dir = resolve(scratch, 'vat-demo');
    verifyReceipt('vat-audit', 0, 'ready', dir, ['--ledger', ledger, '--vat-preset', 'demo'],
      { ledger }, [summary, register, report, audit], undefined, spawnTimeout);
    const result = auditFor(dir);
    expect(result.summary).toMatchObject({ rowCount: 5, verifiedRowCount: 5, sequence: { gapCount: 0 } });
    expect(result.custody.inputs.ledger.sha256).toBe(digest(readFileSync(ledger)));
    for (const [key, filename] of Object.entries({ filingSummary: summary, register, html: report })) {
      const data = readFileSync(resolve(dir, filename));
      expect(result.custody.outputs[key]).toEqual({ filename, byteLength: data.length, sha256: digest(data) });
    }
    const csv = parseCsv(readFileSync(resolve(dir, summary), 'utf8')).records.map(row => row.cells);
    expect(csv.slice(1)).toEqual([
      ['AED', 'UAE', 'STANDARD', '500', '1', '2000.00', '100.00', '2100.00'],
      ['GBP', 'UK', 'STANDARD', '2000', '3', '350.00', '70.00', '420.00'],
      ['SAR', 'KSA', 'STANDARD', '1500', '1', '1000.00', '150.00', '1150.00'],
    ]);
    expect(readFileSync(resolve(dir, report), 'utf8')).toContain(result.custody.inputs.rateSchedule.sha256);

    const rateSchedule = fixtureFor('rate-schedule.json');
    const customDir = resolve(scratch, 'vat-custom');
    verifyReceipt('vat-audit', 0, 'ready', customDir, ['--ledger', ledger, '--rate-schedule', rateSchedule],
      { ledger, 'rate-schedule': rateSchedule }, [summary, register, report, audit], undefined, spawnTimeout);
    expect(auditFor(customDir).custody.inputs.rateSchedule.sha256).toBe(digest(readFileSync(rateSchedule)));
    expect(readFileSync(resolve(customDir, summary))).toEqual(readFileSync(resolve(dir, summary)));
  }, testTimeout);

  it('withholds all filing outputs for each unsafe ledger and stamps the permitted exceptions', () => {
    for (const [name, code] of [['sequence-gap', 'sequence-gap'], ['duplicate-invoice', 'duplicate-invoice-number'],
      ['rate-mismatch', 'rate-mismatch']] as const) {
      const ledger = fixtureFor(name + '.csv');
      const dir = resolve(scratch, 'vat-' + name);
      verifyReceipt('vat-audit', 2, 'blocked', dir, ['--ledger', ledger, '--vat-preset', 'demo'],
        { ledger }, [audit], undefined, spawnTimeout);
      expect(auditFor(dir)).toMatchObject({ custody: { outputs: {} }, issues: [{ code, severity: 'hold' }] });
    }
    const ledger = fixtureFor('rate-mismatch.csv');
    const dir = resolve(scratch, 'vat-tolerance');
    verifyReceipt('vat-audit', 0, 'ready', dir, ['--ledger', ledger, '--vat-preset', 'demo', '--allow-one-cent-tolerance'],
      { ledger }, [summary, register, report, audit], undefined, spawnTimeout);
    expect(auditFor(dir)).toMatchObject({ summary: { options: { toleranceCents: 1 } },
      issues: [{ code: 'rate-tolerance-applied', line: 5, deltaCents: '1', severity: 'accepted' }] });
  }, 360_000);
});

it('runs the stock-transfer CLI, fingerprints the real files and withholds both native files on a hold', () => {
  const baseline = fixture('m28/three-warehouses.csv');
  const rules = fixture('m28/transfer-rules.csv');
  const audit = 'stock-transfer-audit.json';
  const pickList = 'warehouse-transfer-manifest.csv';
  const report = 'warehouse-transfer-slip.html';
  const update = 'transfer-inventory-update.csv';
  const rollback = 'transfer-inventory-rollback.csv';
  const ready = resolve(scratch, 'transfer-run');
  verifyReceipt('stock-transfer', 0, 'ready', ready,
    ['--baseline', baseline, '--rules', rules, '--donor-location-b64', b64('North'), '--donor-location', 'Central',
      '--donor-priority', 'North', '--donor-priority', 'Central', '--recipient-location', 'South', '--recipient-location', 'Central'],
    { baseline, rules }, [audit, pickList, update, rollback, report], undefined, transferSpawnTimeout);
  const review = JSON.parse(readFileSync(resolve(ready, audit), 'utf8'));
  expect(review.transfers.map((row: { sku: string; quantity: string }) => [row.sku, row.quantity]))
    .toEqual([['00007', '11'], ['00123', '12'], ['00123', '6']]);
  expect(review.conservation).toEqual([
    { sku: '00007', before: '60', after: '60', drift: '0' },
    { sku: '00123', before: '57', after: '57', drift: '0' },
    { sku: '00420', before: '5', after: '5', drift: '0' },
  ]);
  expect(review.custody.outputs).toEqual([pickList, update, rollback, report].map(filename => {
    const bytes = readFileSync(resolve(ready, filename));
    return { filename, byteLength: bytes.length, sha256: digest(bytes) };
  }));

  const noChanges = resolve(scratch, 'transfer-no-changes');
  verifyReceipt('stock-transfer', 0, 'no-changes', noChanges, ['--baseline', baseline],
    { baseline }, [audit, pickList, report], undefined, transferSpawnTimeout);
  expect(parseCsv(readFileSync(resolve(noChanges, pickList), 'utf8')).records).toHaveLength(1);

  const duplicate = fixture('m28/duplicate-location.csv');
  const duplicateHold = resolve(scratch, 'transfer-duplicate-hold');
  verifyReceipt('stock-transfer', 2, 'blocked', duplicateHold, ['--baseline', duplicate],
    { baseline: duplicate }, [audit], undefined, transferSpawnTimeout);
  expect(JSON.parse(readFileSync(resolve(duplicateHold, audit), 'utf8')).issues[0]).toMatchObject({
    code: 'duplicate-baseline-sku-location', line: 2, lines: [2, 5],
  });

  const invalid = fixture('m28/invalid-pack.csv');
  const packHold = resolve(scratch, 'transfer-pack-hold');
  verifyReceipt('stock-transfer', 2, 'blocked', packHold, ['--baseline', baseline, '--rules', invalid],
    { baseline, rules: invalid }, [audit], undefined, transferSpawnTimeout);
  expect(JSON.parse(readFileSync(resolve(packHold, audit), 'utf8'))).toMatchObject({
    issues: [{ code: 'invalid-case-pack', line: 3 }], custody: { outputs: [] },
  });
}, transferTestTimeout);

it('runs M29 RMA CLI on real inputs and holds every CSV and HTML for a one-cent over-refund', () => {
  const orders = fixture('m29/orders.csv');
  const inspection = fixture('m29/inspection.csv');
  const refunds = fixture('m29/refunds.csv');
  const profile = content('rma-brand.json', serializeWorkspaceProfile({ version: 1, storeName: 'Returns',
    platform: 'shopify', storeCurrency: 'USD', branding: { agencyName: 'Returns team', preparedFor: 'Finance & Ops',
      contactNote: 'https://example.invalid/returns', accentKey: 'navy' } }));
  const files = ['rma-refund-ledger.csv', 'rma-restock-delta.csv', 'rma-writeoff-ledger.csv',
    'rma-audit.json', 'rma-reconciliation-sign-off.html'];
  const ready = resolve(scratch, 'rma-ready');
  const sourceFlags = ['--orders', orders, '--inspection', inspection];
  const sources = { orders, inspection };
  verifyReceipt('rma-reconcile', 0, 'ready', ready, [...sourceFlags, '--refunds', refunds, '--workspace-profile', profile],
    { ...sources, refunds, 'workspace-profile': profile }, files, undefined, 40_000);
  const readCsv = (filename: string) => parseCsv(readFileSync(resolve(ready, filename), 'utf8')).records.map(row => row.cells);
  expect(readCsv(files[1]).slice(1)).toEqual([
    ['RMA-100A', 'O-100', '00123', '2', '2', '2'],
    ['RMA-200', 'O-200', '00456', '1', '4', '5'],
  ]);
  expect(readCsv(files[2]).slice(1).map(row => [row[0], row[3], row[4]])).toEqual([
    ['RMA-100B', '1', 'damaged'], ['RMA-100C', '1', 'quarantined'], ['RMA-300', '2', 'damaged'],
  ]);
  const report = readFileSync(resolve(ready, files[4]), 'utf8');
  expect(report).toContain('Returns team');
  expect(report).toContain('Finance &amp; Ops');
  expect(report).not.toMatch(/https?:\/\/|<script\b/i);
  const audit = JSON.parse(readFileSync(resolve(ready, files[3]), 'utf8'));
  expect(Object.values(audit.custody.outputs)).toEqual([files[0], files[1], files[2], files[4]].map(filename => {
    const data = readFileSync(resolve(ready, filename));
    return { filename, byteLength: data.length, sha256: digest(data) };
  }));

  const unsafe = fixture('m29/over-refund.csv');
  const held = resolve(scratch, 'rma-held');
  verifyReceipt('rma-reconcile', 2, 'blocked', held, [...sourceFlags, '--refunds', unsafe], { ...sources, refunds: unsafe },
    ['rma-audit.json'], undefined, 40_000);
  expect(JSON.parse(readFileSync(resolve(held, files[3]), 'utf8'))).toMatchObject({
    issues: [{ code: 'over-refund', line: 4, ordersLines: [2, 3], refundLines: [2, 3, 4], deltaCents: '1' }],
    custody: { outputs: {} },
  });

  const omitted = resolve(scratch, 'rma-omitted-payouts');
  verifyReceipt('rma-reconcile', 0, 'ready', omitted, sourceFlags, sources, files, undefined, 40_000);
  expect(parseCsv(readFileSync(resolve(omitted, files[0]), 'utf8')).records).toHaveLength(1);
  expect(JSON.parse(readFileSync(resolve(omitted, files[3]), 'utf8')).summary.refundSource).toBe('omitted');
}, 120_000);

function verifyReceipt(mode: string, code: 0 | 2, status: string, directory: string,
  args: string[], inputs: Record<string, string>, outputFiles: string[], cwd?: string, timeout = mode === 'cost-creep' ? costCreepSpawnTimeout : undefined) {
  const run = cli(['--mode', mode, ...args, '--out-dir', directory], cwd, timeout);
  const outputPath = resolve(cwd ?? root, directory);
  const diagnostic = run.status === 2 && code !== 2
    ? readdirSync(outputPath).filter(name => /(?:-audit|-report)\.json$/.test(name)).map(name => readFileSync(resolve(outputPath, name), 'utf8')).join('\n')
    : run.stderr;
  expect(run.status, diagnostic).toBe(code);
  expect(run.stderr).toBe('');
  const summary = JSON.parse(run.stdout);
  const filenames = [...outputFiles, 'custody-manifest.json'].sort();
  expect(summary).toMatchObject({ mode, status, exitCode: code });
  expect(summary.outputs.sort()).toEqual(filenames);
  expect(readdirSync(outputPath).sort()).toEqual(filenames);
  const manifest = JSON.parse(readFileSync(resolve(outputPath, 'custody-manifest.json'), 'utf8'));
  const fingerprint = (role: string, path: string) => {
    const bytes = readFileSync(path);
    return { role, filename: basename(path), byteLength: bytes.length, sha256: digest(bytes) };
  };
  expect(manifest).toMatchObject({ version: 1, mode, exitCode: code });
  expect(manifest.inputs).toEqual(Object.entries(inputs).map(([role, path]) => fingerprint(role, path)));
  expect(manifest.outputs.map((file: { filename: string }) => file.filename).sort()).toEqual([...outputFiles].sort());
  const roles = new Set(manifest.outputs.map(({ role }: { role: string }) => role));
  expect(roles.size).toBe(outputFiles.length);
  for (const { role, filename } of manifest.outputs) expect(manifest.outputs.find((file: { role: string }) => file.role === role))
    .toEqual(fingerprint(role, resolve(outputPath, filename)));
  if (code === 2) {
    const reviewCsvs = mode === 'catalog-hygiene' ? ['catalog-hygiene-issues.csv']
      : mode === 'reconcile-payouts' ? ['payout-reconciled-pairs.csv', 'payout-exceptions.csv']
        : mode === 'order-picklist' ? [orderPicklistFilenames.exceptions, orderPicklistFilenames.shortages].filter(name => outputFiles.includes(name)) : [];
    expect(outputFiles.filter(file => file.endsWith('.csv'))).toEqual(reviewCsvs);
  }
  return run;
}

describe('M32 reorder forecast CLI and M22 handoff', () => {
  const spawnTimeout = 75_000;
  const supplier = fixture('m32/supplier-lead-time.csv');
  const thresholds = 'replenishment-thresholds.csv';
  const audit = 'reorder-forecast-audit.json';
  const html = 'replenishment-forecast-plan.html';

  it('emits hashed forecast files and passes their unchanged bytes to purchase-order', () => {
    const velocity = fixture('m32/sales-velocity.csv');
    const directory = resolve(scratch, 'reorder-forecast-ready');
    const run = verifyReceipt('reorder-forecast', 0, 'ready', directory,
      ['--velocity', velocity, '--supplier-lead-time', supplier, '--safety-buffer-days', '7', '--target-cover-days', '14'],
      { velocity, 'supplier-lead-time': supplier }, [thresholds, audit, html], undefined, spawnTimeout);
    expect(JSON.parse(run.stdout).availabilityBasis).toBe('reported');
    const receipt = JSON.parse(readFileSync(resolve(directory, audit), 'utf8'));
    for (const [key, filename] of Object.entries({ csv: thresholds, html })) {
      const data = readFileSync(resolve(directory, filename));
      expect(receipt.custody.outputs[key]).toEqual({ filename, byteLength: data.length, sha256: digest(data) });
    }
    const baseline = resolve(directory, thresholds);
    const catalog = fixture('m32/supplier-order-catalog.csv');
    const poDirectory = resolve(scratch, 'reorder-forecast-po');
    const poRun = cli(['--mode', 'purchase-order', '--baseline', baseline, '--supplier', catalog,
      '--supplier-label', 'Demo supplier', '--out-dir', poDirectory], root, spawnTimeout);
    expect(poRun.status, poRun.stderr).toBe(0);
    const po = JSON.parse(readFileSync(resolve(poDirectory, 'po-audit.json'), 'utf8'));
    expect(po).toMatchObject({ status: 'ready', targetLocation: 'North', summary: { unitsOrdered: 64, totalCents: 7000 },
      custody: { inventory: { sha256: receipt.custody.outputs.csv.sha256 } },
      groups: [{ lines: [{ sku: '00123', orderQty: 58 }, { sku: '00124', orderQty: 6 }] }] });
  }, 180_000);

  it('withholds threshold CSV and HTML for a negative or duplicate row and identifies the source lines', () => {
    const velocity = fixture('m32/sales-velocity-hold.csv');
    const directory = resolve(scratch, 'reorder-forecast-hold');
    verifyReceipt('reorder-forecast', 2, 'blocked', directory, ['--velocity', velocity, '--supplier-lead-time', supplier],
      { velocity, 'supplier-lead-time': supplier }, [audit], undefined, spawnTimeout);
    const receipt = JSON.parse(readFileSync(resolve(directory, audit), 'utf8'));
    expect(receipt).toMatchObject({ status: 'blocked', custody: { outputs: {} }, issues: [
      { code: 'invalid-whole-number', column: 'Units Sold', line: 3, value: '-11' },
      { code: 'duplicate-sku-location', line: 2, lines: [2, 4], sku: '00123' },
    ] });
    expect(receipt.custody.outputs).toEqual({});
  }, 120_000);

  it('exposes assumed-zero availability in machine-readable stdout', () => {
    const velocity = content('velocity-only.csv', 'SKU,Units Sold,Period Days\n00123,4,2');
    const directory = resolve(scratch, 'reorder-forecast-assumed-zero');
    const run = verifyReceipt('reorder-forecast', 0, 'ready', directory, ['--velocity', velocity, '--supplier-lead-time', supplier],
      { velocity, 'supplier-lead-time': supplier }, [thresholds, audit, html], undefined, spawnTimeout);
    expect(JSON.parse(run.stdout).availabilityBasis).toBe('assumed-zero');
    expect(JSON.parse(readFileSync(resolve(directory, audit), 'utf8')).availabilityBasis).toBe('assumed-zero');
    expect(readFileSync(resolve(directory, html), 'utf8')).toContain('Available stock was assumed to be 0');
  }, 120_000);
});

const pricingHeaders = 'Handle,Title,Option1 Name,Option1 Value,Variant SKU,Variant Price,Variant Compare At Price,Cost per item\n';
const catalog = (price: string) => pricingHeaders + `part,Spare Part,Title,Default Title,0001,${price},,5.00\nkit,Bundle,Title,Default Title,KIT,20.00,,10.00\n`;

describe('M27 landed-cost CLI subprocess', () => {
  const invoice = fixture('m27/container-invoice.csv');
  const [csvName, auditName, htmlName] = ['shipment-landed-cost.csv', 'landed-cost-audit.json', 'landed-cost-sheet.html'];
  const options = ['--currency', 'USD', '--duty-base', 'CIF', '--freight-cents', '10103', '--insurance-cents', '211',
    '--handling-cents', '307', '--other-charges-cents', '19'];
  it('writes a conserved branded receipt and holds both artifacts for a missing weight', () => {
    const profile = content('landed-cost-brand.json', serializeWorkspaceProfile({ version: 1, storeName: 'Demo Container', platform: 'shopify',
      storeCurrency: 'USD', branding: { agencyName: 'Dock <&> Studio', preparedFor: 'Demo Buyer', contactNote: '', accentKey: 'forest' } }));
    const ready = resolve(scratch, 'landed-cost-ready');
    verifyReceipt('landed-cost', 0, 'ready', ready, ['--invoice', invoice, '--method', 'by-value', ...options, '--workspace-profile', profile],
      { invoice, 'workspace-profile': profile }, [csvName, auditName, htmlName], root, landedCostSpawnTimeout);
    const readyCsv = readFileSync(resolve(ready, csvName));
    const readyHtml = readFileSync(resolve(ready, htmlName));
    const readyAudit = JSON.parse(readFileSync(resolve(ready, auditName), 'utf8'));
    expect(readyAudit).toMatchObject({ totals: { fobCents: '8843', dutyCents: '833', landedExtendedCents: '20316', driftCents: '0' },
      custody: { sourceSha256: digest(readFileSync(invoice)), csvSha256: digest(readyCsv), htmlSha256: digest(readyHtml) } });
    expect(readyHtml.toString()).toContain('Dock &lt;&amp;&gt; Studio');
    const [{ cells: headers }, ...rows] = parseCsv(readyCsv.toString()).records;
    expect(rows.map(({ cells }) => cells[0])).toEqual(['00042', '00007', '00901']);
    expect(rows[2].cells[headers.indexOf('Landed Unit Cost')]).toBe('5.4418');
    expect(rows[2].cells[headers.indexOf('Cost')]).toBe('5.45');

    const noWeight = fixture('m27/container-missing-weight.csv');
    const held = resolve(scratch, 'landed-cost-held');
    verifyReceipt('landed-cost', 2, 'blocked', held, ['--invoice', noWeight, '--method', 'by-weight', ...options],
      { invoice: noWeight }, [auditName], root, landedCostSpawnTimeout);
    const heldAudit = JSON.parse(readFileSync(resolve(held, auditName), 'utf8'));
    expect(heldAudit).toMatchObject({ status: 'blocked',
      issues: [{ code: 'invalid-unit-weight', line: 3, sku: '00007', column: 'Unit Weight Kg', value: '' }] });
    expect(heldAudit.custody).toEqual({ sourceSha256: digest(readFileSync(noWeight)) });
  }, landedCostTestTimeout);
});

describe('M26 reconcile-payouts CLI subprocess', () => {
  const files = ['payout-reconciled-pairs.csv', 'payout-exceptions.csv', 'payout-reconciliation-audit.json',
    'payout-reconciliation-sign-off.html'];
  const [pairsName, exceptionsName, auditName, htmlName] = files;
  const payouts = fixture('m26/shopify-payouts.csv');
  const cases = [
    ['matched', 0, 3, []],
    ['missing', 2, 2, ['UNMATCHED_PAYOUT']],
    ['ambiguous', 2, 2, ['AMBIGUOUS_TIE']],
    ['fee', 2, 2, ['UNMATCHED_PAYOUT', 'UNMATCHED_BANK_DEPOSIT', 'UNMATCHED_NEAR_AMOUNT']],
  ] as const;
  it.each(cases)('keeps four report files and validates the %s receipt', (scenario, code, pairs, issues) => {
    const bank = fixture(`m26/bank-${scenario}.csv`);
    const output = resolve(scratch, 'm26-' + scenario);
    verifyReceipt('reconcile-payouts', code, code === 0 ? 'ready' : 'blocked', output,
      ['--payouts', payouts, '--bank', bank, '--max-lag-days', '5'], { payouts, bank }, files, undefined, reconciliationSpawnTimeout);
    const reports = (name: string) => readFileSync(resolve(output, name));
    expect(parseCsv(reports(pairsName).toString('utf8')).records).toHaveLength(pairs + 1);
    const rows = parseCsv(reports(exceptionsName).toString('utf8')).records.slice(1);
    expect(rows.map(({ cells }) => cells[0])).toEqual(issues);
    const audit = JSON.parse(reports(auditName).toString('utf8'));
    expect(audit.custody.inputs.payouts.sha256).toBe(digest(readFileSync(payouts)));
    expect(audit.custody.inputs.bank.sha256).toBe(digest(readFileSync(bank)));
    expect(audit.custody.outputs.pairsCsv.sha256).toBe(digest(reports(pairsName)));
    expect(audit.custody.outputs.exceptionsCsv.sha256).toBe(digest(reports(exceptionsName)));
    expect(audit.custody.outputs.signoffHtml.sha256).toBe(digest(reports(htmlName)));
    if (scenario === 'fee') expect(audit.exceptions.at(-1)).toMatchObject({ payoutLines: [2], bankLines: [2], deltaCents: '-1' });
  }, reconciliationTestTimeout);

  it('honors separately specified currencies and Workspace Profile branding, including a header-only held ledger', () => {
    const payouts = content('no-payout-currency.csv', 'Payout ID,Payout Date,Net Payout Amount\n00001,2026-11-01,1.00');
    const bank = content('no-bank-currency.csv', 'Bank Date,Description,Amount\n2026-11-01,Bank,1.00');
    const profile = content('payout-branding.json', serializeWorkspaceProfile({
      version: 1, storeName: 'Northstar', platform: 'shopify', storeCurrency: 'EUR',
      branding: { agencyName: 'North & Co', preparedFor: '', contactNote: '', accentKey: 'navy' },
    }));
    const inputs = { payouts, bank, 'workspace-profile': profile };
    const args = ['--payouts', payouts, '--bank', bank, '--max-lag-days', '0', '--workspace-profile', profile, '--payout-currency', 'USD'];
    const held = resolve(scratch, 'm26-missing-currency');
    verifyReceipt('reconcile-payouts', 2, 'blocked', held, args, inputs, files, undefined, reconciliationSpawnTimeout);
    expect(parseCsv(readFileSync(resolve(held, pairsName), 'utf8')).records).toHaveLength(1);
    const confirmed = resolve(scratch, 'm26-confirmed-currency');
    verifyReceipt('reconcile-payouts', 0, 'ready', confirmed, [...args, '--bank-currency', 'USD'], inputs,
      files, undefined, reconciliationSpawnTimeout);
    expect(readFileSync(resolve(confirmed, htmlName), 'utf8')).toContain('North &amp; Co');
    const invalid = cli(['--mode', 'reconcile-payouts', '--payouts', payouts, '--bank', bank, '--max-lag-days', '11',
      '--out-dir', resolve(scratch, 'm26-invalid-lag')], root, reconciliationSpawnTimeout);
    expect(invalid.status).toBe(1);
    expect(invalid.stderr).toMatch(/max-lag-days.*0 to 10/i);
  }, reconciliationTestTimeout);
});

describe('M25 catalog-hygiene CLI subprocess', () => {
  const reports = ['catalog-hygiene-issues.csv', 'catalog-hygiene-audit.json', 'catalog-hygiene-report.html'];
  const readAudit = (directory: string) => JSON.parse(readFileSync(resolve(directory, reports[1]), 'utf8'));
  it('publishes independent verified pairs and hashes the exact workspace profile', () => {
    const source = fixture('m25/shopify-ready.csv');
    const second = content('second-shop.csv', 'Handle,Title,SKU,Price,Barcode\nsecond,Second Store,SECOND-1,1.99,96385074\n');
    const profile = content('hygiene-brand.json', serializeWorkspaceProfile({ version: 1, storeName: 'Northstar Supply', platform: 'shopify', storeCurrency: 'USD',
      branding: { agencyName: 'Northstar Studio', preparedFor: 'Harbor Shops', contactNote: '', accentKey: 'forest' } }));
    const output = resolve(scratch, 'hygiene-ready');
    const pairs = [1, 2].flatMap(index => ['cleaned', 'rollback'].map(kind => 'catalog-hygiene-source-' + index + '-' + kind + '.csv'));
    verifyReceipt('catalog-hygiene', 0, 'ready', output, ['--platform', 'shopify', '--source', source, '--second', second,
      '--trim-skus', '--strip-zero-width', '--workspace-profile', profile], { source, second, 'workspace-profile': profile },
    [...reports, ...pairs], undefined, hygieneSpawnTimeout);
    const file = (filename: string) => readFileSync(resolve(output, filename));
    expect(file(pairs[1])).toEqual(readFileSync(source));
    expect(file(pairs[3])).toEqual(readFileSync(second));
    const row = parseCsv(file(pairs[0]).toString('utf8')).records.find(({ line }) => line === 2);
    expect(row?.cells.slice(2, 5)).toEqual(['AURORA-01', '18.50', '012345678905']);
    expect(file(reports[2]).toString('utf8')).toContain('Northstar Studio');
    const audit = readAudit(output);
    expect(audit.status).toBe('READY');
    expect(audit.custody.workspaceProfile).toMatchObject({ filename: basename(profile), sha256: digest(readFileSync(profile)) });
    expect(audit.custody.outputs).toEqual([reports[0], reports[2], ...pairs].map(filename => {
      const bytes = file(filename);
      return { filename, byteLength: bytes.length, sha256: digest(bytes) };
    }));
  }, hygieneTestTimeout);

  it('exits 2 and publishes only diagnostic artifacts on a bad EAN or a cross-platform SKU collision', () => {
    const source = fixture('m25/shopify-hold.csv');
    const hold = resolve(scratch, 'hygiene-held');
    verifyReceipt('catalog-hygiene', 2, 'blocked', hold, ['--platform', 'shopify', '--source', source], { source }, reports, undefined, hygieneSpawnTimeout);
    const audit = readAudit(hold);
    expect(audit.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'invalid-gtin-check-digit', line: 2, suppliedCheckDigit: '2', expectedCheckDigit: '1' }),
      expect.objectContaining({ code: 'duplicate-sku-case', line: 2, related: [{ sourceIndex: 1, line: 5 }] }),
    ]));
    expect(audit.custody.outputs.map(({ filename }: { filename: string }) => filename)).toEqual([reports[0], reports[2]]);

    const primary = fixture('m25/shopify-ready.csv');
    const second = fixture('m25/woocommerce-second.csv');
    const cross = resolve(scratch, 'hygiene-cross-held');
    verifyReceipt('catalog-hygiene', 2, 'blocked', cross, ['--platform', 'shopify', '--source', primary,
      '--second', second, '--second-platform', 'woocommerce', '--trim-skus', '--strip-zero-width'], { source: primary, second },
    reports, undefined, hygieneSpawnTimeout);
    expect(readAudit(cross).issues).toContainEqual(expect.objectContaining({
      code: 'duplicate-sku-cleanup', sourceIndex: 1, line: 2, related: [{ sourceIndex: 2, line: 2 }],
    }));
  }, hygieneTestTimeout);
});

describe('M24 wholesale-sheet CLI subprocess', () => {
  const baseline = fixture('m24/wholesale-shopify.csv');
  const options = fixture('m24/wholesale-options.json');
  const workbook = fixture('m24/wholesale-costs.xlsx');
  const unsafe = fixture('m24/wholesale-map-hold.csv');
  const auditName = 'wholesale-margin-audit.json';
  const defaults = ['--platform', 'shopify', '--baseline', baseline, '--options', options];
  const files = [auditName, 'northstar-supply-wholesale-buyer-sheet.csv', 'northstar-supply-shopify-b2b-catalog.csv',
    'northstar-supply-wholesale-line-sheet.html', 'northstar-supply-wholesale-margin-matrix.csv'];

  it('publishes a branded ready 3-tier pack with verified receipts for the workbook, options and every artifact', () => {
    const output = resolve(scratch, 'wholesale-ready');
    const profile = content('wholesale-brand.json', serializeWorkspaceProfile({ version: 1, storeName: 'Northstar Supply',
      platform: 'shopify', storeCurrency: 'USD',
      branding: { agencyName: 'Example Design', preparedFor: '', contactNote: '', accentKey: 'navy' } }));
    verifyReceipt('wholesale-sheet', 0, 'ready', output, [...defaults, '--cost-sheet', workbook, '--cost-sheet-tab', 'Wholesale Costs',
      '--workspace-profile', profile], { baseline, options, 'cost-sheet': workbook, 'workspace-profile': profile }, files, undefined, 40_000);
    const [auditRaw, buyer, shopify, html, merchant] = files.map(name => readFileSync(resolve(output, name), 'utf8'));
    const audit = JSON.parse(auditRaw);
    expect(audit.selectedWorksheet).toBe('Wholesale Costs');
    expect(audit.custody).toMatchObject({ baselineSha256: digest(readFileSync(baseline)), costSheetSha256: digest(readFileSync(workbook)),
      buyerSha256: digest(Buffer.from(buyer)), shopifySha256: digest(Buffer.from(shopify)), lineSheetSha256: digest(Buffer.from(html)),
      internalSha256: digest(Buffer.from(merchant)) });
    expect(parseCsv(buyer).records[1].cells.slice(0, 4)).toEqual(['00007', 'Travel Mug\n12 oz', '6', '12']);
    expect(parseCsv(shopify).records[1].cells).toEqual(['Northstar Wholesale Silver', '00007', '', '', '34.97', '6', '54']);
    expect(html).toContain('Example Design');
    expect(merchant).toContain('17.31');
    for (const output of [buyer, shopify, html]) expect(output).not.toMatch(/17\.31|Landed Cost|Gross Margin|SHA-256/);
  }, 120_000);

  it('publishes only the diagnostic audit and manifest on MAP and margin holds', () => {
    const mapPath = resolve(scratch, 'wholesale-map-hold');
    verifyReceipt('wholesale-sheet', 2, 'blocked', mapPath, [...defaults, '--cost-sheet', unsafe],
      { baseline, options, 'cost-sheet': unsafe }, [auditName], undefined, 40_000);
    const mapAudit = JSON.parse(readFileSync(resolve(mapPath, auditName), 'utf8'));
    expect(mapAudit.issues[0]).toMatchObject({ code: 'below-map', tierName: 'Silver', sku: '00007', line: 2, baselineLine: 2, costLine: 2 });
    expect(mapAudit.custody).toEqual({ baselineSha256: digest(readFileSync(baseline)), costSheetSha256: digest(readFileSync(unsafe)),
      buyerSha256: null, shopifySha256: null, lineSheetSha256: null, internalSha256: null });
    const marginPath = resolve(scratch, 'wholesale-margin-hold');
    const marginOptions = content('wholesale-margin-options.json', JSON.stringify({ ...JSON.parse(readFileSync(options, 'utf8')),
      minimumMarginPercent: '80' }));
    const safe = fixture('m24/wholesale-costs.csv');
    verifyReceipt('wholesale-sheet', 2, 'blocked', marginPath,
      ['--platform', 'shopify', '--baseline', baseline, '--options', marginOptions, '--cost-sheet', safe],
      { baseline, options: marginOptions, 'cost-sheet': safe }, [auditName], undefined, 40_000);
    const marginAudit = JSON.parse(readFileSync(resolve(marginPath, auditName), 'utf8'));
    expect(marginAudit.issues[0]).toMatchObject({ code: 'below-minimum-margin', sku: '00007', tierName: 'Bronze' });
  }, 120_000);
});

describe('M23 categorization CLI subprocess', () => {
  const source = fixture('m23/transactions.csv');
  const rules = fixture('m23/rules.json');
  const conflictRules = fixture('m23/conflict-rules.json');
  const categorized = 'categorized-transactions.csv';
  const summary = 'account-summary.csv';
  const auditName = 'categorization-audit.json';
  const signoff = 'bookkeeper-categorization-sign-off.html';

  it('publishes only verified artifacts and preserves an existing batch on a held rerun', () => {
    const profile = content('categorization-profile.json', JSON.stringify({ version: 1, storeName: 'Example Client', platform: 'shopify', storeCurrency: 'GBP', branding: {
      agencyName: 'Ledger team', preparedFor: 'Example Client', contactNote: 'Markup <strong> //office.invalid', accentKey: 'navy',
    } }));
    const ready = resolve(scratch, 'categorization-ready');
    verifyReceipt('categorize', 0, 'ready', ready, [source, '--rules', rules, '--workspace-profile', profile],
      { source, rules, 'workspace-profile': profile }, [categorized, summary, auditName, signoff], undefined, categorizeSpawnTimeout);
    const readReady = (name: string) => readFileSync(resolve(ready, name));
    const audit = JSON.parse(readReady(auditName).toString('utf8'));
    expect(audit.metrics).toEqual({ totalRows: 5, categorizedRows: 4, uncategorizedRows: 1, ambiguousConflicts: 0 });
    expect(audit.custody.outputs.map(({ sha256 }: { sha256: string }) => sha256)).toEqual([categorized, summary, signoff].map(name => digest(readReady(name))));
    expect(audit.custody.workspaceProfile.sha256).toBe(digest(readFileSync(profile)));
    expect(readReady(signoff).toString('utf8')).toContain('Prepared by <strong>Ledger team</strong>');
    expect(readReady(signoff).toString('utf8')).not.toContain('//office.invalid');
    const transactions = parseCsv(readReady(categorized).toString('utf8')).records;
    expect(transactions[1].cells.slice(5)).toEqual(['6100', 'Cloud services', 'UK-VAT20', '-100.00', '-20.00', 'aws-uk']);
    expect(transactions[2].cells.slice(5)).toEqual(['6100', 'Cloud services', 'UAE-VAT5', '-100.00', '-5.00', 'aws-uae']);

    const held = resolve(scratch, 'categorization-held');
    verifyReceipt('categorize', 2, 'blocked', held, [source, '--rules', conflictRules], { source, rules: conflictRules },
      [auditName], undefined, categorizeSpawnTimeout);
    const diagnostic = JSON.parse(readFileSync(resolve(held, auditName), 'utf8'));
    expect(diagnostic.issues).toMatchObject([{ code: 'ambiguous-rule-match', line: 2, matchingRuleIds: ['aws-uk', 'aws-overlap'] }]);
    expect(diagnostic.custody).not.toHaveProperty('outputs');

    const existing = cli(['--mode', 'categorize', source, '--rules', conflictRules, '--out-dir', ready], root, categorizeSpawnTimeout);
    expect(existing.status).toBe(1);
    expect(existing.stderr).toContain('Existing artifacts were preserved.');
    expect(digest(readReady(categorized))).toBe(audit.custody.outputs[0].sha256);
  }, categorizeTestTimeout);
});

describe('M22 purchase order CLI subprocess', () => {
  const baseline = fixture('purchase-order/store-inventory.csv');
  const harbor = fixture('purchase-order/harbor-supply.csv');
  const metro = fixture('purchase-order/metro-wholesale.csv');

  it('publishes a branded split order and matches both custody manifests against actual bytes', () => {
    const profile = content('agency-brand.json', JSON.stringify({ version: 1, storeName: 'Shop', platform: 'shopify', storeCurrency: 'USD',
      branding: { agencyName: 'CLI <Warehouse>', preparedFor: 'Shop', contactNote: 'https://example.invalid/warehouse', accentKey: 'forest' } }));
    const destination = resolve(scratch, 'po-ready');
    const orders = ['po-harbor-supply.csv', 'po-metro-wholesale.csv', 'po-consolidated-summary.csv', 'purchase-order-pack.html'];
    verifyReceipt('purchase-order', 0, 'ready', destination, ['--baseline', baseline, '--supplier', harbor, '--supplier-label', 'Harbor Supply',
      '--supplier', metro, '--supplier-label-b64', b64('Metro Wholesale'), '--target-location-b64', b64('East'), '--po-reference', 'PO-017',
      '--workspace-profile', profile], { baseline, 'supplier-1': harbor, 'supplier-2': metro, 'workspace-profile': profile },
    ['po-audit.json', ...orders], root, poSpawnTimeout);
    const audit = JSON.parse(readFileSync(resolve(destination, 'po-audit.json'), 'utf8'));
    expect(audit).toMatchObject({ targetLocation: 'East', summary: { totalCents: 5000, totalSpend: '50.00', supplierCount: 2, unitsOrdered: 20 },
      custody: { inventory: { sha256: digest(readFileSync(baseline)) }, suppliers: [harbor, metro].map(path => ({ sha256: digest(readFileSync(path)) })),
        workspaceProfile: { sha256: digest(readFileSync(profile)) },
        outputs: orders.map(filename => {
          const bytes = readFileSync(resolve(destination, filename));
          return { filename, byteLength: bytes.byteLength, sha256: digest(bytes) };
        }),
      },
    });
    const summaryCsv = parseCsv(readFileSync(resolve(destination, orders[2]), 'utf8'));
    expect(summaryCsv.records.slice(1).map(({ cells }) => cells)).toEqual([
      ['00123', '3', '3', '12', 'Harbor Supply', '2.00', '24.00'], ['00007', '2', '4', '8', 'Metro Wholesale', '3.25', '26.00'],
    ]);
    const html = readFileSync(resolve(destination, orders[3]), 'utf8');
    expect(html).toContain('CLI &lt;Warehouse&gt;');
    expect(html).toContain('PO-017');
    expect(html).toContain(digest(readFileSync(profile)));
    expect(html).not.toMatch(/<script|\b(?:href|src)=|https?:|\/\//i);
  }, poTestTimeout);

  it('publishes only source-backed diagnostics for an exact cost tie and invalid pack', () => {
    const tie = content('tied-offers.csv', 'SKU,Unit Cost,MOQ,Case Pack\n00123,1.20,20,4\n00007,3.25,6,4');
    const invalid = fixture('purchase-order/invalid-offers.csv');
    for (const [name, supplier, policy, issue] of [
      ['po-tie', tie, 'block-ties', { code: 'supplier-cost-tie', sku: '00123', line: 2,
        offers: [{ supplierIndex: 0, line: 2 }, { supplierIndex: 1, line: 2 }] }],
      ['po-invalid-pack', invalid, 'prefer-first', { code: 'invalid-case-pack', sku: '00123', line: 2, supplierIndex: 1, value: '0' }],
    ] as const) {
      const destination = resolve(scratch, name);
      verifyReceipt('purchase-order', 2, 'blocked', destination, ['--baseline', baseline, '--supplier', harbor,
        '--supplier', supplier, '--target-location', 'East', '--supplier-policy', policy],
      { baseline, 'supplier-1': harbor, 'supplier-2': supplier }, ['po-audit.json'], root, poSpawnTimeout);
      const audit = JSON.parse(readFileSync(resolve(destination, 'po-audit.json'), 'utf8'));
      expect(audit.issues).toMatchObject([issue]);
      expect(audit.custody.suppliers[1].sha256).toBe(digest(readFileSync(supplier)));
      expect(audit.custody).not.toHaveProperty('outputs');
    }
  }, poTestTimeout);
});

describe('M21 native CLI subprocess', () => {
  it('writes Amazon text files and independently verifies the matched rollback', () => {
    const baseline = content('amazon-base.txt', readFileSync(fixture('amazon/price-quantity.tsv')));
    const supplier = fixture('amazon/proposed.csv');
    const built = resolve(scratch, 'amazon-built');
    const update = resolve(built, 'amazon-update.txt');
    const rollback = resolve(built, 'amazon-rollback.txt');
    verifyReceipt('price-diff', 0, 'ready', built, ['--platform', 'amazon', '--baseline', baseline, '--supplier', supplier],
      { baseline, supplier }, ['amazon-update.txt', 'amazon-rollback.txt', 'price-audit.json'], root, m21SpawnTimeout);
    expect(readFileSync(update, 'utf8')).toBe('sku\tprice\tquantity\r\n00007\t11.25\t0\r\n00008\t19.99\t');
    expect(readFileSync(rollback, 'utf8')).toBe('sku\tprice\tquantity\r\n00007\t010.00\t007\r\n00008\t20.00\t');
    const verified = resolve(scratch, 'amazon-verified');
    verifyReceipt('verify', 0, 'PASS', verified,
      ['--platform', 'amazon', '--baseline', baseline, '--candidate', rollback, '--matched-update', update],
      { baseline, candidate: rollback, 'matched-update': update }, ['verify-report.json'], root, m21SpawnTimeout);
    expect(JSON.parse(readFileSync(resolve(verified, 'verify-report.json'), 'utf8'))).toMatchObject({ verdict: 'PASS', nonTargetMutations: 0,
      rollback: { restored: true, residualDiffs: 0, pairedUpdateSha256: digest(readFileSync(update)) } });
  }, m21TestTimeout);

  it('holds out-of-corridor Amazon files in build and standalone verify', () => {
    const baseline = fixture('amazon/price-quantity.tsv');
    const supplier = fixture('amazon/outside-corridor.tsv');
    const built = resolve(scratch, 'amazon-held');
    verifyReceipt('price-diff', 2, 'blocked', built, ['--platform', 'amazon', '--baseline', baseline, '--supplier', supplier],
      { baseline, supplier }, ['price-audit.json'], root, m21SpawnTimeout);
    const audit = JSON.parse(readFileSync(resolve(built, 'price-audit.json'), 'utf8'));
    expect(audit).toMatchObject({ issues: [{ code: 'amazon-price-outside-corridor', baselineLine: 2, candidateLine: 4 }] });
    expect(audit.custody).not.toHaveProperty('updateSha256');
    const verified = resolve(scratch, 'amazon-unsafe');
    verifyReceipt('verify', 2, 'FAIL_UNSAFE', verified,
      ['--platform', 'amazon', '--baseline', baseline, '--candidate', supplier],
      { baseline, candidate: supplier }, ['verify-report.json'], root, m21SpawnTimeout);
    expect(JSON.parse(readFileSync(resolve(verified, 'verify-report.json'), 'utf8'))).toMatchObject({ verdict: 'FAIL_UNSAFE',
      issues: [{ code: 'amazon-price-outside-corridor', baselineLine: 2, candidateLine: 4 }] });
  }, m21TestTimeout);

  it('holds the same tax mismatch and duplicates in explicit and legacy repair', () => {
    const source = fixture('accounting/tax-duplicate.csv');
    const held = resolve(scratch, 'accounting-held');
    verifyReceipt('repair', 2, 'blocked', held, ['--platform', 'quickbooks-bank', source, '--generated-at', instant],
      { source }, ['repair-audit.json', 'bookkeeper-sign-off.html'], root, m21SpawnTimeout);
    const audit = JSON.parse(readFileSync(resolve(held, 'repair-audit.json'), 'utf8'));
    expect(audit).toMatchObject({ retainedRowCount: 3, canDownload: false,
      taxReconciliation: { mismatchCount: 1, mismatches: [{ row: 4, delta: '0.01' }] },
      duplicateTransactions: { groupCount: 1, affectedRows: 2, groups: [{ lines: [2, 4] }] } });
    expect(audit.custody).not.toHaveProperty('repairedCsvSha256');
    expect(readFileSync(resolve(held, 'bookkeeper-sign-off.html'), 'utf8')).toContain('<td>2, 4</td>');
    const legacy = resolve(scratch, 'accounting-legacy-audit.json');
    const run = cli(['--platform', 'quickbooks-bank', source, '--audit', legacy], root, m21SpawnTimeout);
    expect(run.status).toBe(2);
    expect(run.stdout).toBe('');
    expect(JSON.parse(readFileSync(legacy, 'utf8'))).toMatchObject({
      taxReconciliation: audit.taxReconciliation, duplicateTransactions: audit.duplicateTransactions });
  }, m21TestTimeout);
});

describe('M20 real cost-creep CLI subprocess', () => {
  it('writes exact branded reports or holds every analysis artifact on ambiguous data', () => {
    const q1 = fixture('cost-creep/q1.csv');
    const q2 = fixture('cost-creep/q2.csv');
    const q3 = fixture('cost-creep/q3.csv');
    const q4 = fixture('cost-creep/q4.csv');
    const baseline = fixture('cost-creep/store-retail.csv');
    const profile = content('agency.json', JSON.stringify({ version: 1, platform: 'shopify', storeName: 'Studio', storeCurrency: 'USD',
      branding: { agencyName: 'Sand & Sea', preparedFor: 'Buyer', contactNote: 'Offline review', accentKey: 'navy' } }));
    const periodArgs = ['--period', q1, '--period-label-b64', b64('Q1 · Prior'), '--period-cost-column-b64', b64('Cost USD'),
      '--period', q2, '--period-label', 'Q2', '--period', q3, '--period-label', 'Q3'];
    const ready = resolve(scratch, 'cost-creep-quarterly');
    verifyReceipt('cost-creep', 0, 'ready', ready, [...periodArgs, '--period', q4, '--period-label', 'Q4',
      '--baseline', baseline, '--baseline-retail-column', 'Retail Price USD', '--workspace-profile', profile, '--creep-threshold-percent', '10.000'],
    { 'period-1': q1, 'period-2': q2, 'period-3': q3, 'period-4': q4, baseline, 'workspace-profile': profile },
    ['supplier-cost-creep.csv', 'supplier-cost-creep-audit.json', 'vendor-negotiation-brief.html']);
    const report = readFileSync(resolve(ready, 'vendor-negotiation-brief.html'));
    const history = readFileSync(resolve(ready, 'supplier-cost-creep.csv'));
    const audit = JSON.parse(readFileSync(resolve(ready, 'supplier-cost-creep-audit.json'), 'utf8'));
    expect(report.toString()).toContain('Prepared by <strong>Sand &amp; Sea</strong>');
    expect(audit.custody).toMatchObject({ historyCsvSha256: digest(history), briefHtmlSha256: digest(report),
      periods: [{ label: 'Q1 · Prior' }, { label: 'Q2' }, { label: 'Q3' }, { label: 'Q4' }] });
    expect(parseCsv(history.toString()).records[1].cells[0]).toBe('00098');

    const conflicted = fixture('cost-creep/conflicting-offers.csv');
    const held = resolve(scratch, 'cost-creep-held');
    verifyReceipt('cost-creep', 2, 'blocked', held, [...periodArgs, '--period', conflicted, '--period-label', 'Q4'],
      { 'period-1': q1, 'period-2': q2, 'period-3': q3, 'period-4': conflicted }, ['supplier-cost-creep-audit.json']);
    const heldAudit = JSON.parse(readFileSync(resolve(held, 'supplier-cost-creep-audit.json'), 'utf8'));
    expect(heldAudit.custody).not.toHaveProperty('briefHtmlSha256');
    expect(heldAudit.custody).not.toHaveProperty('historyCsvSha256');
    expect(heldAudit.issues).toMatchObject([{ code: 'conflicting-duplicate-sku', periodLabel: 'Q4', rows: [2, 4] }]);
  }, costCreepTestTimeout);

  it('resolves named visible sheets and literal digit headers, and rejects worksheet options on CSV', () => {
    const before = content('digit-header.csv', 'SKU,1\n00042,8.00\n');
    const sheet = fixture('shopify-price-diff/supplier-agency.xlsx');
    const names = listWorkbookSheets(readFileSync(sheet));
    const label = 'Earlier';
    const ready = resolve(scratch, 'cost-creep-named-sheet');
    verifyReceipt('cost-creep', 0, 'ready', ready, ['--period', before, '--period-label', label, '--period-cost-column', '1',
      '--period', sheet, '--period-label', 'Later', '--period-sheet-b64', b64(names[0]), '--period-sku-column', 'SKU',
      '--period-cost-column', 'New Price'],
    { 'period-1': before, 'period-2': sheet },
    ['supplier-cost-creep.csv', 'supplier-cost-creep-audit.json', 'vendor-negotiation-brief.html']);
    const audit = JSON.parse(readFileSync(resolve(ready, 'supplier-cost-creep-audit.json'), 'utf8'));
    expect(audit.custody.periods[1].selectedSheet).toBe(names[0]);

    const held = resolve(scratch, 'cost-creep-csv-worksheet');
    verifyReceipt('cost-creep', 2, 'blocked', held, ['--period', before, '--period-label', label, '--period-cost-column', '1',
      '--period-sheet', 'Unexpected', '--period', before, '--period-label', 'Later', '--period-cost-column', '1'],
    { 'period-1': before, 'period-2': before }, ['supplier-cost-creep-audit.json']);
    const heldAudit = JSON.parse(readFileSync(resolve(held, 'supplier-cost-creep-audit.json'), 'utf8'));
    expect(heldAudit.issues).toMatchObject([{ code: 'unexpected-worksheet', periodLabel: label, value: 'Unexpected' }]);
  }, costCreepTestTimeout);
});

describe('M19 real CLI subprocess', () => {
  it('publishes exact scoped CAS bytes and holds the same inputs without a location', () => {
    const baseline = fixture('inventory-sync/synthetic-shopify-baseline.csv');
    const supplier = fixture('inventory-sync/synthetic-supplier.csv');
    const second = content('another-supplier.csv', 'Stock,SKU\n00011,00042\n');
    const baseArgs = ['--baseline', baseline, '--supplier', supplier, '--sku-column-b64', b64('Supplier SKU'),
      '--quantity-column', '2', '--supplier', second, '--sku-column', 'SKU', '--quantity-column', 'Stock',
      '--reserve-units', '2', '--zero-out-threshold', '2'];
    const inputs = { baseline, 'supplier-1': supplier, 'supplier-2': second };
    const good = resolve(scratch, 'inventory-good');
    const reportFiles = ['inventory-audit.json', 'inventory-sign-off.html'];
    verifyReceipt('inventory-sync', 0, 'ready', good, [...baseArgs, '--target-location-b64', b64('Warehouse A')], inputs,
      [...reportFiles, 'inventory-update.csv', 'inventory-rollback.csv']);
    const update = readFileSync(resolve(good, 'inventory-update.csv'));
    const rollback = readFileSync(resolve(good, 'inventory-rollback.csv'));
    const qty = (file: Buffer) => parseCsv(file.toString('utf8')).records.slice(1).map(({ cells }) => cells.slice(-4));
    expect(qty(update)).toEqual([['00042', 'Warehouse A', '0007', '9'], ['00087', 'Warehouse A', '0002', '6']]);
    expect(qty(rollback)).toEqual([['00042', 'Warehouse A', '9', '0007'], ['00087', 'Warehouse A', '6', '0002']]);
    const audit = JSON.parse(readFileSync(resolve(good, 'inventory-audit.json'), 'utf8'));
    expect(audit).toMatchObject({ status: 'ready', targetLocation: 'Warehouse A',
      custody: { updateCsvSha256: digest(update), rollbackCsvSha256: digest(rollback) } });
    const html = readFileSync(resolve(good, 'inventory-sign-off.html'), 'utf8');
    for (const data of [readFileSync(baseline), readFileSync(supplier), readFileSync(second), update, rollback]) expect(html).toContain(digest(data));

    const held = resolve(scratch, 'inventory-held');
    verifyReceipt('inventory-sync', 2, 'blocked', held, baseArgs, inputs, reportFiles);
    const heldAudit = JSON.parse(readFileSync(resolve(held, 'inventory-audit.json'), 'utf8'));
    expect(heldAudit.issues).toMatchObject([{ code: 'target-location-required' }]);
    expect(heldAudit.custody.updateCsvSha256).toBeUndefined();
    expect(heldAudit.custody.rollbackCsvSha256).toBeUndefined();
  }, 45_000);
});

describe('M18 real CLI subprocess', () => {
  it('preserves the original help, audit, CSV streams and reviewable exit 2', () => {
    expect(cli(['--help']).stdout).toBe('Usage: npm run repair-cli -- --platform <shopify-products|quickbooks-bank|stripe-paypal|xero-bank|freshbooks-expenses> <input.csv>\n' +
      '  --output <repaired.csv>              Write CSV to a new file (default: stdout)\n' +
      '  --audit <audit.json>                 Write JSON audit to a new file\n' +
      '  --date-order <auto|MDY|DMY>           Source date order\n' +
      '  --qbo-layout <3col|4col>               QuickBooks output layout\n' +
      '  --qbo-credit-debit <auto|bank|intuit>  Source Credit/Debit convention\n' +
      '  --stripe-paypal-output <accounting|quickbooks-3col>\n' +
      '  --stripe-paypal-fee-convention <auto|deduction|signed-movement>\n' +
      '  --exclude-paypal-memo                 Exclude PayPal rows without balance impact\n');
    const auditPath = resolve(scratch, 'legacy-audit.json');
    const reviewed = cli(['--platform', 'shopify-products', reviewRepair, '--audit', auditPath]);
    const source = readFileSync(reviewRepair);
    const { result, verifiedBytes } = repairCsvWithBytes(source, basename(reviewRepair), 'shopify-products', {}, []);
    expect(reviewed.status).toBe(2);
    expect(verifiedBytes).not.toBeNull();
    expect(reviewed.stdout).toBe(Buffer.from(verifiedBytes!).toString('utf8'));
    expect(reviewed.stderr).toBe(`${result.rows.length} data rows, ${result.removedRows.length} removed, ${result.needsManualReviewCount} review items. CSV export validated.\n`);
    const { repairedCsv, rows, ...audit } = result;
    expect(readFileSync(auditPath, 'utf8')).toBe(JSON.stringify({ ...audit, rowCount: rows.length,
      custody: { sourceSha256: digest(source), repairedCsvSha256: digest(verifiedBytes!) } }, null, 2) + '\n');
    content('--mode', readFileSync(readyRepair));
    expect(cli(['--platform', 'freshbooks-expenses', '--', '--mode'], scratch).status).toBe(0);
    expect(cli(['--platform', 'freshbooks-expenses']).stderr).toBe('Provide exactly one CSV input path. Run with --help for available options.\n');
  }, 45_000);

  it('issues repair artifacts only for fully cleared source rows', () => {
    const safeDir = resolve(scratch, 'repair-good');
    mkdirSync(safeDir);
    const flags = ['--platform', 'freshbooks-expenses', '--generated-at', instant, '--formula-guard', readyRepair];
    const ready = ['repaired.csv', 'repair-audit.json', 'bookkeeper-sign-off.html'];
    verifyReceipt('repair', 0, 'ready', safeDir, flags, { source: readyRepair }, ready);
    const again = resolve(scratch, 'repair-repeat');
    verifyReceipt('repair', 0, 'ready', again, flags, { source: readyRepair }, ready);
    expect(readFileSync(resolve(again, 'custody-manifest.json'))).toEqual(readFileSync(resolve(safeDir, 'custody-manifest.json')));
    expect(readFileSync(resolve(safeDir, 'bookkeeper-sign-off.html'), 'utf8')).toContain(instant);
    const blocked = resolve(scratch, 'repair-held');
    verifyReceipt('repair', 2, 'blocked', blocked, ['--platform', 'shopify-products', reviewRepair],
      { source: reviewRepair }, ['repair-audit.json', 'bookkeeper-sign-off.html']);
    const audit = JSON.parse(readFileSync(resolve(blocked, 'repair-audit.json'), 'utf8'));
    expect(audit).toMatchObject({ canDownload: false, needsManualReviewCount: 1, custody: { sourceSha256: digest(readFileSync(reviewRepair)) } });
    expect(audit.custody.repairedCsvSha256).toBeUndefined();
    expect(readFileSync(resolve(blocked, 'bookkeeper-sign-off.html'), 'utf8')).toContain('<strong>Repaired CSV</strong> Blocked');
  }, 45_000);

  it('uses the original recipe and BOM bytes and verifies the exact native update pair', () => {
    const baseline = content('store.csv', catalog('10.00'));
    const supplier = content('pricebook.csv', 'SKU,Cost\n0001,6.00\n');
    const recipe = createSupplierRecipe('Vendor', ['SKU', 'Cost'], { joinKey: 'sku', skuColumn: 0, priceColumn: 1,
      confirmed: true, pricingRule: { mode: 'multiplier', multiplier: '2' } }, null);
    if (!recipe.ok) throw new Error('Expected the fixture to be a valid recipe.');
    const recipePath = content('rules.json', serializeSupplierRecipe(recipe.value));
    const bom = content('parts.csv', 'Bundle SKU,Component SKU,Quantity\nKIT,0001,2\n');
    const outDir = resolve(scratch, 'price-good');
    const args = ['--platform', 'shopify', '--baseline', baseline, '--supplier', supplier, '--recipe', recipePath,
      '--confirm-mapping', '--bom', bom, '--store-label-b64', b64('Client $(literal) <script>')];
    verifyReceipt('price-diff', 0, 'ready', outDir, args, { baseline, 'supplier-1': supplier, 'recipe-1': recipePath, bom },
      ['price-update.csv', 'price-rollback.csv', 'price-audit.json', 'client-sign-off.html']);
    expect(readFileSync(resolve(outDir, 'client-sign-off.html'), 'utf8')).toContain('Client $(literal) &lt;script&gt;');
    const update = resolve(outDir, 'price-update.csv');
    const rollback = resolve(outDir, 'price-rollback.csv');
    const corrupt = content('corrupt.json', '{"version":1,"version":1}');
    verifyReceipt('price-diff', 2, 'blocked', resolve(scratch, 'price-held'),
      ['--platform', 'shopify', '--baseline', baseline, '--supplier', supplier, '--recipe', corrupt, '--bom', bom],
      { baseline, 'supplier-1': supplier, 'recipe-1': corrupt, bom }, ['price-audit.json']);
    verifyReceipt('verify', 0, 'PASS', resolve(scratch, 'verify-good'),
      ['--platform', 'shopify', '--baseline', baseline, '--candidate', rollback, '--matched-update', update],
      { baseline, candidate: rollback, 'matched-update': update }, ['verify-report.json']);
    const tampered = content('tampered.csv', readFileSync(update, 'utf8').replace('Spare Part', 'Changed Title'));
    verifyReceipt('verify', 2, 'FAIL_UNSAFE', resolve(scratch, 'verify-held'),
      ['--platform', 'shopify', '--baseline', baseline, '--candidate', tampered], { baseline, candidate: tampered }, ['verify-report.json']);
    const noGuess = resolve(scratch, 'price-ambiguous');
    verifyReceipt('price-diff', 2, 'blocked', noGuess, ['--platform', 'shopify', '--baseline', baseline, '--supplier', supplier, '--confirm-mapping'],
      { baseline, 'supplier-1': supplier }, ['price-audit.json']);
    expect(readFileSync(resolve(noGuess, 'price-audit.json'), 'utf8')).toContain('ambiguous-cli-mapping');
  }, 60_000);

  it('uses native promo names and suppresses both CSVs when the discount is unsafe', () => {
    const baseline = content('sale.csv', catalog('10.00'));
    const args = ['--platform', 'shopify', '--baseline', baseline, '--discount-mode', 'percent-off', '--minimum-retail', '1.00',
      '--sku-b64', b64('0001'), '--store-label', 'Spring Sale'];
    verifyReceipt('promo', 0, 'ready', resolve(scratch, 'promo-good'), [...args, '--discount-amount', '15'], { baseline },
      ['spring-sale-promo-launch.csv', 'spring-sale-promo-revert.csv', 'spring-sale-promo-audit.json', 'spring-sale-promo-sign-off.html']);
    verifyReceipt('promo', 2, 'blocked', resolve(scratch, 'promo-held'), [...args, '--discount-amount', '101'], { baseline }, ['spring-sale-promo-audit.json']);
    const costSheet = fixture('supplier-delta/synthetic-pricebook.xlsx');
    const badCost = resolve(scratch, 'promo-ambiguous-cost');
    verifyReceipt('promo', 2, 'blocked', badCost, [...args, '--discount-amount', '15', '--cost-sheet', costSheet],
      { baseline, 'cost-sheet': costSheet }, ['spring-sale-promo-audit.json']);
    expect(readFileSync(resolve(badCost, 'spring-sale-promo-audit.json'), 'utf8')).toContain('multiple-cost-worksheets');
  }, 45_000);

  it('holds unconfirmed supplier conflicts and associates review choices with supplier physical rows', () => {
    const baseline = content('batch-store.csv', catalog('10.00'));
    const first = content('batch-first.csv', 'SKU,Price\n0001,12.00\n');
    const second = content('batch-second.csv', 'SKU,Price\n0001,13.00\n');
    const files = { baseline, 'supplier-1': first, 'supplier-2': second };
    const args = ['--platform', 'shopify', '--baseline', baseline, '--supplier', first, '--label', 'First', '--supplier', second,
      '--label-b64', b64('Second $(literal)'), '--conflict-policy', 'prefer-last'];
    verifyReceipt('price-diff', 2, 'blocked', resolve(scratch, 'batch-held'), args, files, ['price-audit.json', 'client-sign-off.html']);
    const outDir = resolve(scratch, 'batch-good');
    const goodFiles = ['price-update.csv', 'price-rollback.csv', 'price-audit.json', 'client-sign-off.html'];
    verifyReceipt('price-diff', 0, 'ready', outDir, [...args, '--confirm-conflict-policy'], files, goodFiles);
    expect(readFileSync(resolve(outDir, 'price-update.csv'), 'utf8')).toContain('13.00');
    const choices = b64(JSON.stringify({ 2: { 2: { skip: true } } }));
    const reviewed = resolve(scratch, 'batch-reviewed');
    verifyReceipt('price-diff', 0, 'ready', reviewed, [...args, '--resolutions-b64', choices], files, goodFiles);
    expect(readFileSync(resolve(reviewed, 'price-update.csv'), 'utf8')).toContain('12.00');
  }, 45_000);

  it('requires the exact visible XLSX name and accepts explicit delta mappings', () => {
    const fixtureBytes = readFileSync(fixture('supplier-delta/synthetic-pricebook.xlsx'));
    const archive = unzipSync(fixtureBytes);
    const workbookPath = 'xl/workbook.xml';
    const sheetName = 'دفتر $(echo inert)';
    archive[workbookPath] = strToU8(strFromU8(archive[workbookPath]).replace('name="Q4_Prices"', `name="${sheetName}"`));
    expect(listWorkbookSheets(zipSync(archive))).toContain(sheetName);
    const previous = content('earlier.xlsx', zipSync(archive));
    const next = content('current.xlsx', zipSync(archive));
    const args = ['--previous', previous, '--next', next, '--next-sheet-b64', b64(sheetName)];
    const options = ['--previous-inventory-column', 'none', '--next-inventory-column', 'none'];
    verifyReceipt('supplier-delta', 0, 'ready', resolve(scratch, 'delta-good'), [...args, ...options, '--previous-sheet-b64', b64(sheetName)],
      { previous, next }, ['supplier-delta-audit.json', 'supplier-delta-report.csv', 'supplier-delta-sign-off.html']);
    verifyReceipt('supplier-delta', 2, 'blocked', resolve(scratch, 'delta-held'), [...args, '--previous-sheet', 'Absent'],
      { previous, next }, ['supplier-delta-audit.json']);
    const exactPrevious = content('exact-prior.csv', 'SKU,Cost,none,Inventory,Stock\n0001,1.00,2,3,4\n');
    const exactNext = content('exact-next.csv', 'SKU,Cost,none,Inventory,Stock\n0001,2.00,4,5,6\n');
    verifyReceipt('supplier-delta', 0, 'ready', resolve(scratch, 'delta-columns'), ['--previous', exactPrevious, '--next', exactNext,
      '--previous-sku-column', '1', '--previous-cost-column-b64', b64('Cost'), '--previous-inventory-column-b64', b64('none'),
      '--next-inventory-column', 'none'], { previous: exactPrevious, next: exactNext },
    ['supplier-delta-audit.json', 'supplier-delta-report.csv', 'supplier-delta-sign-off.html']);
  }, 45_000);

  it('keeps migration diagnostics when the native target is held', () => {
    const source = content('catalog café.csv', catalog('10.00'));
    const corrupt = content('broken-catalog.csv', catalog('Call for price'));
    const flags = ['--source-platform', 'shopify', '--target-platform', 'woocommerce'];
    verifyReceipt('migrate', 0, 'ready', './migration dir/good', [...flags, './' + basename(source)], { source },
      ['migration-audit.json', 'migration-sign-off.html', 'migrated-shopify-to-woocommerce.csv'], scratch);
    verifyReceipt('migrate', 2, 'blocked', resolve(scratch, 'migration-held'), [...flags, corrupt], { source: corrupt },
      ['migration-audit.json', 'migration-sign-off.html']);
  }, 45_000);

  it('rejects invalid mode switches, unsafe paths, symbolic links and pre-existing artifacts', () => {
    const args = ['--mode', 'repair', '--platform', 'freshbooks-expenses', readyRepair];
    for (const unsafe of ['../escape', 'NUL.txt', 'C:relative', '//host/share/file', 'folder/file:ads']) {
      expect(cli([...args, '--out-dir', unsafe], scratch).status).toBe(1);
    }
    const output = resolve(scratch, 'write-safety');
    expect(cli([...args, '--out-dir', output, '--recipe', 'unused.json']).status).toBe(1);
    expect(cli(['--mode', 'repair', '--platform', 'freshbooks-expenses', 'missing.csv', '--out-dir', output]).status).toBe(1);
    mkdirSync(output);
    const original = resolve(output, 'repaired.csv');
    writeFileSync(original, 'existing-artifact');
    const collision = cli([...args, '--out-dir', output]);
    expect(collision.status).toBe(1);
    expect(readdirSync(output)).toEqual(['repaired.csv']);
    expect(readFileSync(original, 'utf8')).toBe('existing-artifact');
    const real = resolve(scratch, 'real-dir');
    const linked = resolve(scratch, 'linked-dir');
    mkdirSync(real);
    symlinkSync(real, linked, process.platform === 'win32' ? 'junction' : 'dir');
    expect(cli([...args, '--out-dir', resolve(linked, 'nested')]).status).toBe(1);
    expect(readdirSync(real)).toEqual([]);
    const linkedFile = resolve(scratch, 'linked-file.csv');
    writeFileSync(resolve(real, 'normal.csv'), readFileSync(readyRepair));
    const wrongSource = cli(['--mode', 'repair', '--platform', 'freshbooks-expenses', resolve(linked, 'normal.csv'), '--out-dir', linkedFile]);
    expect(wrongSource.status).toBe(1);
    expect(readdirSync(real)).toEqual(['normal.csv']);
  }, 120_000);
});
