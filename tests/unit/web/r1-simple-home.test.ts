import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it, vi } from 'vitest';
import { decodeCsv, parseCsv } from '../../../src/core/csv';
import { parseSupplier } from '../../../src/core/shopify-price-diff';
import { openWorkbook } from '../../../src/core/xlsx';
import { analyzeSimpleFile, type SimpleTriageResult } from '../../../src/web/workbench/simpleHomeEngine';
import { buildSimpleXlsx } from '../../../src/web/workbench/simpleXlsxExport';
import { createCatalogSession } from '../../../src/web/workers/catalogSession';
import * as catalogWorker from '../../../src/web/workers/useCatalogWorker';
import { legacySupplierWorkbook } from '../core/legacy-xls-fixture';
import { p6ReviewCopy } from './p6-catalog-fixture';

const xlsxMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const csv = (text: string, filename = 'upload.csv') => ({ filename, bytes: strToU8(text) });
const sheetXml = 'xl/worksheets/sheet1.xml';
const shopifyHeader = ['Handle', 'Title', 'Variant SKU', 'Variant Price'];
const csvRows = (bytes: Uint8Array) => parseCsv(decodeCsv(bytes).text).records.map(({ cells }) => cells);
const workbookRows = (bytes: Uint8Array) => openWorkbook(bytes).readSheets()[0].rows.map(({ cells }) => cells.map(({ value }) => value));
const fixture = (filename: string) => ({ filename, bytes: new Uint8Array(readFileSync(new URL(`../../../fixtures/${filename}`, import.meta.url))) });

function expectHold(result: SimpleTriageResult, row: number, column?: string) {
  expect(result).toMatchObject({ status: 'blocked', fixedCsvBytes: null, buildFixedXlsx: null });
  expect(result.blockingItems).toContainEqual(expect.objectContaining(column === undefined ? { row } : { row, column }));
}

function expectExports(result: SimpleTriageResult, rows: string[][]) {
  expect(result).toMatchObject({ status: 'pass', blockingItems: [] });
  expect(Array.from(result.fixedCsvBytes!.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  expect(csvRows(result.fixedCsvBytes!)).toEqual(rows);
  expect(workbookRows(result.buildFixedXlsx!())).toEqual(rows);
}

function replaceXlsxCells(headers: string[], rows: string[][], cells: Record<string, string>, numberFormat?: string) {
  const parts = unzipSync(buildSimpleXlsx('Catalog', headers, rows.map(value => ({ cells: value }))));
  let sheet = strFromU8(parts[sheetXml]);
  for (const [ref, replacement] of Object.entries(cells)) {
    const cell = new RegExp(`<c r="${ref}"[^>]*>.*?</c>`, 'u');
    expect(sheet).toMatch(cell);
    sheet = sheet.replace(cell, () => `<c r="${ref}" ${replacement}</c>`);
  }
  parts[sheetXml] = strToU8(sheet);
  if (numberFormat) {
    const stylePart = 'xl/styles.xml';
    parts[stylePart] = strToU8(strFromU8(parts[stylePart])
      .replace('<fonts ', `<numFmts count="1"><numFmt numFmtId="164" formatCode="${numberFormat}"/></numFmts><fonts `)
      .replace('<cellXfs count="3">', '<cellXfs count="4">')
      .replace('</cellXfs>', '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'));
  }
  return { filename: 'catalog.xlsx', bytes: zipSync(parts) };
}

it('IM-R1-01 retains the original malformed transaction when an unrelated transaction is edited or skipped', async () => {
  const source = csv('Date,Amount,Description\r\nbad,20.00,Coffee\r\n2026-10-01,5.00,"Unclosed\r\n2026-10-02,8.00,Independent\r\n');
  for (const options of [{}, { edits: [{ row: 2, column: 'Date', value: '2026-09-30' }] }, { skippedRows: [2] }]) {
    const held = await analyzeSimpleFile(source, options);
    expect(held.platform).toBe('quickbooks-bank');
    expectHold(held, 3);
    expect(held.rollbackCsvBytes).toEqual(source.bytes);
    expect(new TextDecoder().decode(held.rollbackCsvBytes!)).toContain('2026-10-02,8.00,Independent');
    expect(held.blockingItems).toContainEqual(expect.objectContaining({ row: 3, endRow: 4 }));
    expect(workbookRows(held.buildReviewXlsx(p6ReviewCopy)).some(row => row[0] === '3–4' && Boolean(row[1]))).toBe(true);
  }
  const corrected = await analyzeSimpleFile(csv('Date,Amount,Description\r\n2026-09-30,20.00,Coffee\r\n2026-10-01,5.00,Closed\r\n2026-10-02,8.00,Independent\r\n'));
  expectExports(corrected, [['Date', 'Description', 'Amount'], ['09/30/2026', 'Coffee', '20.00'],
    ['10/01/2026', 'Closed', '5.00'], ['10/02/2026', 'Independent', '8.00']]);
});

it('IM-R1-02 drives UTF-16BE and semicolon CSV and XLSX from the same verified cells', async () => {
  const wide = { filename: 'wide.csv', bytes: new Uint8Array(Buffer.from('\ufeffCode,Label\r\n00017,Blue case\r\n', 'utf16le').swap16()) };
  const wideResult = await analyzeSimpleFile(wide);
  expect(wideResult.detectedEncoding).toBe('utf-16be');
  expectExports(wideResult, [['Code', 'Label'], ['00017', 'Blue case']]);
  for (const delimiter of [',', ';']) {
    const headers = ['SKU', 'Name', 'Regular price', 'Sale price'];
    const valid = await analyzeSimpleFile(csv(`${headers.join(delimiter)}\n${['A', 'Mug', '10', '8'].join(delimiter)}`));
    expectExports(valid, [headers, ['A', 'Mug', '10', '8']]);
    const inverted = await analyzeSimpleFile(csv(`${headers.join(delimiter)}\n${['A', 'Mug', '10', '12'].join(delimiter)}`));
    expectHold(inverted, 2, 'Sale price');
  }
});

it('IM-R1-02 withholds ambiguous Windows-1256/1252 instead of exporting a garbled Shopify title', async () => {
  const bytes = new Uint8Array(Buffer.concat([
    Buffer.from('Handle,Title,Variant SKU,Variant Price\ntea,'), Buffer.from([0xd4, 0xc7, 0xed]), Buffer.from(',00017,12.00\n'),
  ]));
  expect(new TextDecoder('windows-1256').decode(bytes)).toContain('شاي');
  const held = await analyzeSimpleFile({ filename: 'arabic.csv', bytes });
  expect(held).toMatchObject({ status: 'blocked', fixedCsvBytes: null, buildFixedXlsx: null, rollbackCsvBytes: bytes });
  expect(held.blockingItems).toHaveLength(1);
  expect(held.blockingItems[0].code).toMatch(/encoding/u);
});

it.each([
  { platform: 'shopify-products', source: 'Handle,Title,Variant SKU,Variant Price\ntea,=review-marker,00123,12.00', column: 'Title' },
  { platform: 'quickbooks-bank', source: 'Date,Description,Amount\n2026-10-01,=review-marker,-5.00', column: 'Description' },
] as const)('IM-R1-03 keeps formula-like $platform text out of unguarded CSV and leaves negative bank amounts numeric', async ({ platform, source, column }) => {
  const result = await analyzeSimpleFile(csv(source));
  expect(result.platform).toBe(platform);
  if (result.status === 'blocked') {
    expectHold(result, 2, column);
  } else {
    const rows = csvRows(result.fixedCsvBytes!);
    const index = rows[0].indexOf(column);
    expect(rows[1][index]).toBe("'=review-marker");
    expect(openWorkbook(result.buildFixedXlsx!()).readSheets()[0].rows[1].cells[index]).toMatchObject({ kind: 'text' });
  }
  if (platform === 'quickbooks-bank') {
    const safe = await analyzeSimpleFile(csv(source.replace('=review-marker', 'Bank charge')));
    expectExports(safe, [['Date', 'Description', 'Amount'], ['10/01/2026', 'Bank charge', '-5.00']]);
  }
});

it('IM-R1-03 protects a formula-like header that would survive Shopify export', async () => {
  const held = await analyzeSimpleFile(csv('Handle,Title,Variant SKU,Variant Price,@review-marker\ntea,Tea,00123,12.00,Notes'));
  if (held.status === 'blocked') {
    expectHold(held, 1, '@review-marker');
  } else {
    expect(csvRows(held.fixedCsvBytes!)[0]).not.toContain('@review-marker');
    expect(csvRows(held.fixedCsvBytes!)[0]).toContain("'@review-marker");
  }
});

it('IM-R1-04 keeps the exact original workbook bytes, full filename, and XLSX MIME even when selecting a worksheet', async () => {
  const formula = { ...fixture('shopify-price-diff/supplier-formula.xlsx'), filename: 'Supplier formula.xlsx' };
  const held = await analyzeSimpleFile(formula);
  expectHold(held, 9, 'New Price');
  expect(held).toMatchObject({ rollbackFilename: formula.filename, rollbackMimeType: xlsxMime, rollbackCsvBytes: formula.bytes });
  const [backedUp] = openWorkbook(held.rollbackCsvBytes!).readSheets();
  expect(backedUp.rows.find(row => row.line === 9)?.cells.some(cell => cell.kind === 'formula')).toBe(true);

  const multiple = { ...fixture('p3-workbook/multisheet-catalog.xlsx'), filename: 'Supplier tabs.xlsx' };
  const alternate = 'W'.repeat(31);
  const selected = await analyzeSimpleFile(multiple, { worksheet: alternate });
  expect(selected.activeWorksheet).toBe(alternate);
  expect(selected).toMatchObject({ rollbackFilename: multiple.filename, rollbackMimeType: xlsxMime, rollbackCsvBytes: multiple.bytes });
  const original = openWorkbook(selected.rollbackCsvBytes!);
  expect(original.sheetNames).toEqual(selected.worksheets);
  expect(original.readSheets().map(sheet => sheet.name)).toContain('Hidden Products');
  expect(selected.worksheets.length).toBeGreaterThan(1);
});

it('IM-R1-05 uses the actual Shopify price header without rewriting Compare-at price', async () => {
  const source = csv('Handle,Title,SKU,Compare-at price,Price\ntea,Tea,00123,29.95,needs review');
  const held = await analyzeSimpleFile(source);
  const price = held.blockingItems.find(item => item.rawToken === 'needs review');
  expect(price).toMatchObject({ row: 2, column: 'Price', canEdit: true });
  const fixed = await analyzeSimpleFile(source, { edits: [{ row: price!.row, column: price!.column, value: '22.00' }] });
  expectExports(fixed, [['Handle', 'Title', 'Variant SKU', 'Variant Compare At Price', 'Variant Price'], ['tea', 'Tea', '00123', '29.95', '22.00']]);
});

it.each(['', 'Supplier: Valley Weaves\r\n'])('IM-R1-06 marks the physical source header row in the review workbook with prefix %j', async prefix => {
  const source = csv(`${prefix}Handle,Variant SKU,Variant Price\r\ntea,00123,12.00`);
  const headerLine = prefix ? 2 : 1;
  const held = await analyzeSimpleFile(source);
  expectHold(held, headerLine, 'Title');
  const review = held.buildReviewXlsx(p6ReviewCopy);
  const rows = workbookRows(review);
  expect(rows[1].slice(0, 3)).toEqual([String(headerLine), 'missing-header', 'Title']);
  expect(rows[1].slice(4)).toEqual(['Handle', 'Variant SKU', 'Variant Price']);
  expect(rows[2].slice(0, 3)).toEqual([String(headerLine + 1), '', '']);
  expect(strFromU8(unzipSync(review)[sheetXml])).toMatch(/r="A2" t="inlineStr" s="2"/u);
});

it.each(['Money In,Money Out', 'Deposits,Withdrawals'])('IM-R1-07 detects QuickBooks from %s and exports signed amounts in native layout', async columns => {
  const source = csv(`Date,Description,${columns}\r\n2026-10-01,Charge,,5.00\r\n2026-10-02,Refund,8.00,`);
  const automatic = await analyzeSimpleFile(source);
  expect(automatic).toMatchObject({ platform: 'quickbooks-bank', detectedPlatform: 'quickbooks-bank' });
  const expected = [['Date', 'Description', 'Amount'], ['10/01/2026', 'Charge', '-5.00'], ['10/02/2026', 'Refund', '8.00']];
  expectExports(automatic, expected);
  const selected = await analyzeSimpleFile(source, { overridePlatform: 'quickbooks-bank' });
  expect(selected.fixedCsvBytes).toEqual(automatic.fixedCsvBytes);
});

it('IM-R1-08 identifies negative and unparseable WooCommerce prices without treating a blank price as invalid', async () => {
  const header = 'ID,Type,SKU,Name,Regular price,Sale price';
  const source = csv(`${header}\n1,simple,W-1,Tea,-25.00,10.00\n2,simple,W-2,Coffee,twelve,10.00\n3,simple,W-3,Blend,,10.00`);
  const held = await analyzeSimpleFile(source);
  expectHold(held, 2, 'Regular price');
  expectHold(held, 3, 'Regular price');
  expect(held.blockingItems.map(item => [item.row, item.column, item.rawToken])).toEqual([[2, 'Regular price', '-25.00'], [3, 'Regular price', 'twelve']]);
  const fixed = await analyzeSimpleFile(source, { edits: [2, 3].map(row => ({ row, column: 'Regular price', value: '12.00' })) });
  expectExports(fixed, [header.split(','), ['1', 'simple', 'W-1', 'Tea', '12.00', '10.00'],
    ['2', 'simple', 'W-2', 'Coffee', '12.00', '10.00'], ['3', 'simple', 'W-3', 'Blend', '', '10.00']]);

  const badSale = csv(`${header}\n1,simple,W-1,Tea,20.00,twelve\n2,simple,W-2,Coffee,20.00,-25.00\n3,simple,W-3,Blend,20.00,`);
  const saleHold = await analyzeSimpleFile(badSale);
  expectHold(saleHold, 2, 'Sale price');
  expectHold(saleHold, 3, 'Sale price');
  expect(saleHold.blockingItems.map(({ code, rawToken }) => [code, rawToken])).toEqual([
    ['invalid-sale-price-value', 'twelve'], ['invalid-sale-price-value', '-25.00'],
  ]);
  const saleFixed = await analyzeSimpleFile(badSale, { edits: [2, 3].map(row => ({ row, column: 'Sale price', value: '12.00' })) });
  expectExports(saleFixed, [header.split(','), ['1', 'simple', 'W-1', 'Tea', '20.00', '12.00'],
    ['2', 'simple', 'W-2', 'Coffee', '20.00', '12.00'], ['3', 'simple', 'W-3', 'Blend', '20.00', '']]);
});

it('IM-R1-09 retains both Excel invalid cells from one physical row in review and audit', async () => {
  const source = replaceXlsxCells([...shopifyHeader, 'Published', 'Variant Taxable'], [['tea', 'Tea', '00123', '12.00', '1', '0']], {
    E2: 't="b"><v>1</v>', F2: 't="b"><v>0</v>',
  });
  const held = await analyzeSimpleFile(source);
  expectHold(held, 2, 'Published');
  expectHold(held, 2, 'Variant Taxable');
  expect(held.blockingItems).toHaveLength(2);
  const review = workbookRows(held.buildReviewXlsx(p6ReviewCopy));
  expect(review[1][0]).toBe('2');
  expect(review[1][2]?.split(', ').sort()).toEqual(['Published', 'Variant Taxable']);
  const audit = JSON.parse(await held.buildAuditJson());
  expect(audit).toMatchObject({ manualReviewCount: 2, blockedRowCount: 1, issues: held.blockingItems });
});

it('IM-R1-09 includes the generic workbook formula in the final audit issue list', async () => {
  const source = { ...fixture('shopify-price-diff/supplier-formula.xlsx'), filename: 'supplier-formula.xlsx' };
  const held = await analyzeSimpleFile(source);
  expectHold(held, 9, 'New Price');
  const audit = JSON.parse(await held.buildAuditJson());
  expect(audit).toMatchObject({ manualReviewCount: held.blockingItems.length, blockedRowCount: 1, issues: held.blockingItems });
});

it('IM-R1-10 sends home checks through a worker and ignores a reply and artifact from a canceled session', async () => {
  type Message = { jobId: number; id: number; request: { type: string } };
  const workers: CaptureWorker[] = [];
  class CaptureWorker {
    readonly messages: Message[] = [];
    readonly terminate = vi.fn();
    onmessage?: (reply: { data: unknown }) => void;

    constructor() {
      workers.push(this);
      queueMicrotask(() => this.onmessage?.({ data: { ready: true } }));
    }

    postMessage(message: Message) {
      this.messages.push(structuredClone(message));
    }
  }
  expect(catalogWorker).toHaveProperty('openCatalogSession', expect.any(Function));
  vi.stubGlobal('Worker', CaptureWorker);
  try {
    const first = new AbortController();
    const old = await catalogWorker.openCatalogSession(100, first.signal);
    expect(old.fallback).toBe(false);
    const pending = old.client.request({ type: 'simple-check', source: csv('Code,Label\n00123,First'), options: {} });
    const cancelled = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers[0].messages).toMatchObject([{ jobId: 100, request: { type: 'simple-check' } }]);
    first.abort();
    await cancelled;
    expect(workers[0].terminate).toHaveBeenCalledOnce();

    const second = new AbortController();
    const active = await catalogWorker.openCatalogSession(101, second.signal);
    expect(active.fallback).toBe(false);
    const source = csv('Code,Label\n00124,Second', 'current.csv');
    const next = active.client.request({ type: 'simple-check', source, options: {} });
    const last = workers[1].messages[0];
    expect(last).toMatchObject({ jobId: 101, request: { type: 'simple-check', source, options: {} } });
    workers[0].onmessage?.({ data: { jobId: 100, id: workers[0].messages[0].id, value: { status: 'blocked' } } });
    workers[1].onmessage?.({ data: { jobId: 100, id: last.id, value: { status: 'blocked' } } });
    workers[1].onmessage?.({ data: { jobId: 101, id: last.id, value: { status: 'pass', hasOriginal: true } } });
    await expect(next).resolves.toMatchObject({ status: 'pass', hasOriginal: true });
    await expect(old.client.request({ type: 'simple-download', artifact: 'original' })).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers[0].messages).toHaveLength(1);
    second.abort();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('IM-R1-10 serves exact artifacts for the current check and rejects commands after abort', async () => {
  const controller = new AbortController();
  const session = createCatalogSession(controller.signal);
  const source = { ...csv('Code,Label\n00123,Tea', 'Original tea.csv'), mimeType: 'text/csv' };
  const checked = await session.request({ type: 'simple-check', source, options: {} });
  expect(checked).toMatchObject({ status: 'pass', hasOriginal: true, hasFixedXlsx: true });
  const original = await session.request({ type: 'simple-download', artifact: 'original' });
  expect(original).toMatchObject({ filename: source.filename, mime: source.mimeType });
  expect(new Uint8Array(original.bytes)).toEqual(source.bytes);
  const clean = await session.request({ type: 'simple-download', artifact: 'fixed-csv' });
  expect(csvRows(new Uint8Array(clean.bytes))).toEqual([['Code', 'Label'], ['00123', 'Tea']]);
  controller.abort();
  await expect(session.request({ type: 'simple-download', artifact: 'fixed-csv' })).rejects.toMatchObject({ name: 'AbortError' });
  await expect(session.request({ type: 'simple-check', source, options: {} })).rejects.toMatchObject({ name: 'AbortError' });
});

it('IM-R1-11 round-trips vertical tabs and a literal OOXML-looking string or holds the exact cell', async () => {
  const notes = 'North\u000bSouth / _x000B_ / \u000b_x005F_';
  const checked = await analyzeSimpleFile(csv(`Code,Notes\n00017,${notes}`));
  if (checked.status === 'blocked') {
    expectHold(checked, 2, 'Notes');
  } else {
    expectExports(checked, [['Code', 'Notes'], ['00017', notes]]);
  }
});

it('IM-R1-12 preserves the XLSX SKU display mask and keeps whole or fractional prices numeric', async () => {
  for (const price of ['12.00', '12.50']) {
    const source = replaceXlsxCells(shopifyHeader, [['tea', 'Tea', '', '']], {
      C2: 's="3"><v>1234</v>', D2: `s="3"><v>${price}</v>`,
    }, '000-000');
    expectExports(await analyzeSimpleFile(source), [shopifyHeader, ['tea', 'Tea', '001-234', price]]);
  }
  const generic = replaceXlsxCells(['SKU', 'Label', 'Notes'], [['', 'Tea', 'Legacy numeric identifier']], {
    A2: '><v>1234</v>',
  });
  expectExports(await analyzeSimpleFile(generic), [['SKU', 'Label', 'Notes'], ['1234', 'Tea', 'Legacy numeric identifier']]);
  const supplier = replaceXlsxCells(['SKU', 'New Price'], [['00017', '']], { B2: 's="3"><v>19.995</v>' }, '000-000');
  const parsed = parseSupplier(supplier.bytes, supplier.filename);
  expect(parsed.issues).toEqual([]);
  expect(parsed.sheets[0].rows[0].cells[1]).toMatchObject({ kind: 'number', value: '19.995' });
});

it('IM-R1-12 preserves or precisely holds the BIFF8 display mask while leaving ordinary legacy XLS prices intact', async () => {
  const original = legacySupplierWorkbook({ mini: false });
  const styled = original.slice();
  const maskOffset = Buffer.from(styled).indexOf(Buffer.from('00000', 'utf16le'));
  expect(maskOffset).toBeGreaterThan(0);
  styled.set(Buffer.from('00-00', 'utf16le'), maskOffset);
  const checked = await analyzeSimpleFile({ filename: 'legacy.xls', bytes: styled });
  if (checked.status === 'blocked') {
    expectHold(checked, 4, 'Variant SKU');
    expect(checked.blockingItems).toHaveLength(1);
  } else {
    expectExports(checked, [shopifyHeader, ['gear', 'Gear 齿轮', '00123', '19.95'], ['wheel', 'Wheel', '01-24', '12.05']]);
  }
  expectExports(await analyzeSimpleFile({ filename: 'legacy.xls', bytes: original }),
    [shopifyHeader, ['gear', 'Gear 齿轮', '00123', '19.95'], ['wheel', 'Wheel', '00124', '12.05']]);
});
