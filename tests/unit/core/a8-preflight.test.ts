import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { decodeCsv, parseCsv, serializeCsv } from '../../../src/core/csv';
import { createMergeAudit, createMergeEvidence, listMergeWorksheets, mergeMultiFiles } from '../../../src/core/merge/multi-file-merger';
import { createQboAudit, preflightQbo, qboMaxChunkBytes, qboMaxChunkRows } from '../../../src/core/qbo/qbo-preflight';
import { applySupplierPreset, createSupplierPreset, deserializeSupplierPreset, serializeSupplierPreset } from '../../../src/core/supplier/preset-codec';
import { mapSupplierCatalog, type SupplierMapperPricing } from '../../../src/core/supplier-mapper/engine';

const bytes = (value: string) => new TextEncoder().encode(value);
const source = (filename: string, value: string) => ({ filename, bytes: bytes(value) });
const bank = (value: string) => source('bank.csv', value);
const records = (csv: Uint8Array) => parseCsv(decodeCsv(csv).text).records;
const cells = (csv: Uint8Array) => records(csv).map(record => record.cells);
const digest = (value: Uint8Array) => createHash('sha256').update(value).digest('hex');

function workbook(skuType: 'text' | 'number') {
  const files = unzipSync(readFileSync(new URL('../../../fixtures/supplier-delta/synthetic-pricebook.xlsx', import.meta.url)));
  const sheet = Object.keys(files).find(name => name.endsWith('/worksheets/sheet1.xml'))!;
  files[sheet] = strToU8('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
    '<row r="4"><c r="A4" t="inlineStr"><is><t>货号</t></is></c><c r="B4" t="inlineStr"><is><t>Title</t></is></c></row>' +
    '<row r="7">' + (skuType === 'text' ? '<c r="A7" t="inlineStr"><is><t>00125</t></is></c>' : '<c r="A7"><v>125</v></c>') +
    '<c r="B7" t="inlineStr"><is><t>青色</t></is></c></row></sheetData></worksheet>');
  const metadata = Object.keys(files).find(name => name.endsWith('/workbook.xml'))!;
  const text = strFromU8(files[metadata]);
  const [name] = [...text.matchAll(/<sheet name="([^"]+)"/g)].map(match => match[1]);
  return { filename: 'products.xlsx', bytes: zipSync(files), worksheet: name };
}

describe('A8 CSV and XLSX merger', () => {
  const left = source('one.csv', 'Item Code,Title,Left\r\n00123,"Copy\r\nOne",x\r\n123,One,n');
  const right = source('two.csv', 'title,Variant SKU,Right\r\n"Copy\r\nOne",00123,y\r\nTwo,00002,z');

  it('collapses identical intersection records while accounting for each omitted column and exact original bytes', async () => {
    const book = workbook('text');
    const sources = [left, right, book];
    expect(listMergeWorksheets(book.bytes)).toContain(book.worksheet);
    const merge = mergeMultiFiles(sources, { alignment: 'intersection', includeSourceFile: true });
    expect(merge.status, JSON.stringify(merge.diagnostics)).toBe('ready');
    expect(merge.counts).toEqual({ inputRows: 5, outputRows: 4, duplicateRows: 1, removedRows: 1 });
    const csv = merge.output!.bytes;
    expect(decodeCsv(csv).encoding).toBe('utf-8-bom');
    expect(cells(csv)).toEqual([['SKU', 'Title', '_source_file'], ['00123', 'Copy\r\nOne', 'one.csv'], ['123', 'One', 'one.csv'],
      ['00002', 'Two', 'two.csv'], ['00125', '青色', 'products.xlsx']]);
    expect(merge.duplicates).toEqual([{ sku: '00123', contenders: [{ sourceIndex: 1, line: 2 }, { sourceIndex: 2, line: 2 }],
      conflictingColumns: [], winner: { sourceIndex: 1, line: 2 } }]);
    expect(merge.rowSources).toEqual([{ sourceIndex: 1, line: 2 }, { sourceIndex: 1, line: 4 }, { sourceIndex: 2, line: 4 }, { sourceIndex: 3, line: 7 }]);
    expect(merge.sources.map(({ omittedHeaders }) => omittedHeaders)).toEqual([['Left'], ['Right'], []]);
    const { audit, custodyManifest } = await createMergeEvidence(sources, merge);
    expect(audit).toBe(await createMergeAudit(sources, merge));
    const custody = JSON.parse(custodyManifest);
    expect(JSON.parse(audit).custody.outputs).toEqual([{ filename: 'merged-files.csv', byteLength: csv.byteLength, sha256: digest(csv) }]);
    expect(custody.inputs.map((file: { sha256: string }) => file.sha256)).toEqual(sources.map(file => digest(file.bytes)));
    expect(custody.outputs.map((file: { sha256: string }) => file.sha256)).toEqual([digest(csv), digest(bytes(audit))]);
  });

  it('holds unequal aligned records and preserves first or last winner on an explicit choice', () => {
    const held = mergeMultiFiles([left, right]);
    expect(held).toMatchObject({ status: 'blocked', output: null, counts: { inputRows: 4, duplicateRows: 1, removedRows: 0 },
      duplicates: [{ conflictingColumns: ['Left', 'Right'], winner: null }] });
    const first = mergeMultiFiles([left, right], { duplicatePolicy: 'keep-first', includeSourceFile: true });
    const last = mergeMultiFiles([left, right], { duplicatePolicy: 'keep-last', includeSourceFile: true });
    expect(cells(first.output!.bytes)[1]).toEqual(['00123', 'Copy\r\nOne', 'x', '', 'one.csv']);
    expect(cells(last.output!.bytes)[1]).toEqual(['00123', 'Copy\r\nOne', '', 'y', 'two.csv']);
    expect(last.duplicates[0].winner).toEqual({ sourceIndex: 2, line: 2 });
  });

  it.each([
    [source('duplicate-header.csv', 'SKU,Item Code\r\n001,002'), 'ambiguous-header', 1],
    [source('malformed.csv', 'SKU,Name\r\n001,un"quoted'), 'invalid-csv', 2],
    [source('reserved.csv', 'SKU,_SOURCE_FILE\r\n001,user'), 'provenance-header-conflict', 1],
    [{ ...workbook('text'), worksheet: undefined }, 'worksheet-required', 1],
    [workbook('number'), 'invalid-sku', 7],
  ])('reports unsafe source $code', (file, code, line) => {
    const checked = mergeMultiFiles([left, file], { includeSourceFile: true });
    expect(checked.output).toBeNull();
    expect(checked.diagnostics).toContainEqual(expect.objectContaining({ code, line, sourceIndex: 2 }));
  });
});

describe('A8 QuickBooks bank CSV preflight', () => {
  it('holds an ambiguous date by default even beside an MDY-only row, and keeps signed cents exact', async () => {
    const input = bank('Date,Description,Amount\r\n06/15/2026,"Payout, after fees",$500.5\r\n03/04/2026,"Payment\r\nCard","($9,007,199,254,740,993.25)"');
    const blocked = preflightQbo(input);
    expect(blocked).toMatchObject({ status: 'blocked', chunks: [], rowCount: 2,
      diagnostics: [{ code: 'date-order-ambiguous', line: 3 }] });
    const explicit = { ...input, dateOrder: 'MDY', layout: '4col' } as const;
    const result = preflightQbo(explicit);
    expect(result.status, JSON.stringify(result.diagnostics)).toBe('ready');
    const [{ bytes: output, sourceLines }] = result.chunks;
    expect(sourceLines).toEqual([2, 3]);
    expect(cells(output)).toEqual([['Date', 'Description', 'Credit', 'Debit'],
      ['06/15/2026', 'Payout, after fees', '', '500.50'], ['03/04/2026', 'Payment Card', '9007199254740993.25', '']]);
    const { custody } = JSON.parse(await createQboAudit(explicit, result));
    expect(custody.source.sha256).toBe(digest(input.bytes));
    expect(custody.outputs[0].sha256).toBe(digest(output));
  });

  it('uses explicit bank/Intuit direction and chooses one signed net payout amount', () => {
    const input = bank('Date,Description,Credit,Debit\n2026-03-15,Deposit,100.50,0\n2026-03-16,Payment,,125.5');
    expect(preflightQbo(input).diagnostics).toContainEqual(expect.objectContaining({ code: 'credit-debit-direction', line: 1 }));
    const bankSource = preflightQbo({ ...input, creditDebitConvention: 'bank', dateOrder: 'DMY' });
    const intuit = preflightQbo({ ...input, creditDebitConvention: 'intuit' });
    expect(cells(bankSource.chunks[0].bytes)).toEqual([['Date', 'Description', 'Amount'], ['15/03/2026', 'Deposit', '100.50'],
      ['16/03/2026', 'Payment', '-125.50']]);
    expect(cells(intuit.chunks[0].bytes).slice(1).map(row => row[2])).toEqual(['-100.50', '125.50']);
    const payout = preflightQbo(bank('Payout Date,Payout ID,Net Payout Amount,Gross,Fee,Currency\n2026-03-15T23:30:00-07:00,PAYOUT-001,$15.50,16,-0.50,USD'));
    expect(cells(payout.chunks[0].bytes)[1]).toEqual(['03/15/2026', 'PAYOUT-001', '15.50']);
  });

  it.each([
    ['Date,Description,Amount\n2026-03-15,"Line\n Shop",$5.000\n03/15/2026,Line Shop,5', 'FAIL_DUPLICATE_TRANSACTION', 4],
    ['Date,Description,Amount\n2026-03-15,Fraction,1.001', 'invalid-amount', 2],
    ['Date,Description,Amount\n2026-03-15,Ambiguous,"$1,000"', 'invalid-amount', 2],
    ['Date,Description,Amount\n2026-03-15,un"quoted,1', 'csv-parse-error', 2],
    ['Journal No,Journal Date,Account Name,Debit,Credit\n0001,2026-03-15,Office,10,', 'qbo-journal-source', 1],
    ['Date,Description,Amount,Balance\n2026-03-15,First,15,15\n2026-03-16,Second,5,19', 'balance-chain-break', 3],
    ['Date,Description,Amount,Subtotal,Tax,Gross\n2026-03-15,First,15,10,3,15', 'FAIL_TAX_MISMATCH', 2],
    ['Payout Date,Payout ID,Net Payout Amount,Gross,Fee\n2026-03-15,PAYOUT-001,17,20,2', 'payout-total-mismatch', 2],
    ['Payout Date,Payout ID,Net Payout Amount,Gross,Fee\n2026-03-15,PAYOUT-001,18,$20,€2', 'multi-currency', 2],
  ])('holds %s with physical source evidence', (csv, code, line) => {
    const result = preflightQbo(bank(csv));
    expect(result).toMatchObject({ status: 'blocked', chunks: [] });
    expect(result.diagnostics).toContainEqual(expect.objectContaining({ code, line }));
  });

  it('conserves rows across both byte- and row-limited chunks and holds a single impossible record', () => {
    const header = ['Date', 'Description', 'Amount'];
    const data = Array.from({ length: 1004 }, (_, i) => ['2026-03-15', 'Transaction ' + i + (i < 2 ? '界'.repeat(60_000) : ''), '0.01']);
    const result = preflightQbo(bank(serializeCsv(header, data, 'qbo')));
    expect(result.status).toBe('ready');
    expect(result.chunks.map(chunk => chunk.rowCount)).toEqual([1, 1_000, 3]);
    expect(result.chunks.every(chunk => chunk.rowCount <= qboMaxChunkRows && chunk.bytes.length <= qboMaxChunkBytes)).toBe(true);
    expect(result.chunks.flatMap(chunk => cells(chunk.bytes).slice(1))).toEqual(data.map(([, name, value]) => ['03/15/2026', name, value]));
    const oversized = preflightQbo(bank('Date,Description,Amount\n2026-03-15,First,1\n2026-03-16,' + '界'.repeat(120_000) + ',1'));
    expect(oversized).toMatchObject({ status: 'blocked', chunks: [], diagnostics: [{ code: 'qbo-record-too-large', line: 3 }] });
  });
});

describe('A8 supplier preset codec', () => {
  const pricing: SupplierMapperPricing = { sourceCurrency: 'CNY', targetCurrency: 'SAR', fxRate: '0.52',
    rule: { mode: 'multiplier', multiplier: '2' }, rounding: 'ending-95' };
  const original = source('source.csv', '货号,Prod Label,成本价,Private\n00042,Arabic Bag,12.50,excluded customer record');
  const target = 'salla-v1';
  const first = mapSupplierCatalog({ source: original, target, pricing, overrides: { 2: 'name', 4: 'ignore' } });
  const saved = createSupplierPreset('Salla repeat buy', target, pricing, first.columns);
  const json = serializeSupplierPreset(saved);

  it('keeps explicit mappings after reorder while excluding source names and data from the portable JSON', () => {
    expect(json).not.toMatch(/source\.csv|customer record|00042|Arabic Bag/);
    expect(deserializeSupplierPreset(bytes(json))).toEqual(saved);
    const reordered = source('next.csv', 'Private,成本价,Prod Label,货号\nignore me,12.50,Arabic Bag,00042');
    const mapping = applySupplierPreset(saved, ['Private', '成本价', 'Prod Label', '货号']);
    expect(mapping.overrides).toEqual({ 1: 'ignore', 2: 'price', 3: 'name', 4: 'sku' });
    const output = mapSupplierCatalog({ source: reordered, ...mapping }).output!;
    expect(cells(output.bytes)).toEqual([['Product Name', 'Price', 'SKU', 'Currency'], ['Arabic Bag', '13.95', '00042', 'SAR']]);
  });

  it('holds moved, missing or ambiguous headers and strictly rejects extraneous JSON fields or invalid pricing', () => {
    expect(() => applySupplierPreset(saved, ['成本价', 'Prod Label', '货号'])).toThrow('missing');
    expect(() => applySupplierPreset(saved, ['Private', '成本价', 'Prod Label', '货号', 'ProdLabel'])).toThrow('ambiguous');
    expect(() => applySupplierPreset(saved, ['private', '成本价', 'Prod Label', '货号'])).toThrow('missing');
    expect(() => deserializeSupplierPreset(json.replace('"name":', '"name":"duplicate", "na\\u006de":'))).toThrow('Duplicate JSON keys');
    expect(() => deserializeSupplierPreset(JSON.stringify({ ...saved, source: { bytes: [1, 2, 3] } }))).toThrow();
    expect(() => deserializeSupplierPreset(JSON.stringify({ ...saved, version: 'v2' }))).toThrow();
    expect(() => deserializeSupplierPreset(JSON.stringify({ ...saved, pricing: { ...pricing, fxRate: '0' } }))).toThrow();
    expect(() => deserializeSupplierPreset(JSON.stringify({ ...saved, pricing: { ...pricing, targetCurrency: 'USD', rounding: 'nearest-whole' } }))).toThrow();
    expect(() => deserializeSupplierPreset(JSON.stringify({ ...saved, mappings: [{ header: '货号', field: 'sku', index: 1 }] }))).toThrow();
  });
});
