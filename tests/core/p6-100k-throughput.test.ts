import { expect, it } from 'vitest';
import { auditBarcodes } from '../../src/core/catalog/barcode-guard';
import { auditMediaAndStock } from '../../src/core/catalog/media-stock-guard';
import { auditShippingAndHandles } from '../../src/core/catalog/shipping-guard';
import { decodeCsv, hasMalformedCsvQuotes, parseCsv, serializeCsv, type CsvRecord } from '../../src/core/csv';
import { analyzeSimpleFile } from '../../src/web/workbench/simpleHomeEngine';
import { gs1CheckDigit } from './p6-catalog-fixtures';

const platform = 'shopify-products';
const headers = ['Handle', 'Title', 'Variant SKU', 'Variant Barcode', 'Variant Grams', 'Variant Price', 'Variant Inventory Qty'];
const fixInterval = 512;
const encode = (text: string) => new TextEncoder().encode(text);

function fixture(count: number) {
  const expected = Array.from({ length: count }, (_, index) => {
    const suffix = String(index + 1).padStart(6, '0');
    const payload = `00123${suffix}`;
    const title = index % fixInterval === 0 ? `Tea set ${suffix},\nboxed` : `Tea set ${suffix}`;
    return [`tea-${suffix}`, title, `000${suffix}`, payload + gs1CheckDigit(payload), '00125.500', '19.50', '009'];
  });
  const dirty = expected.map((row, index) => index % fixInterval === 0
    ? [...row.slice(0, 3), `${row[3].slice(0, 6)}-${row[3].slice(6)}`, '٠٠١٢٥.٥٠٠ g', row[5], '۰۰۹']
    : row);
  return { expected, source: encode('\uFEFF' + serializeCsv(headers, dirty, 'generic-csv')) };
}

function assertExactRecords(records: readonly CsvRecord[], expected: readonly string[][]) {
  expect(records).toHaveLength(expected.length + 1);
  expect(records[0].cells).toEqual(headers);
  let line = 2;
  for (let index = 0; index < expected.length; index++) {
    const row = expected[index];
    const record = records[index + 1];
    if (record.line !== line || record.parseError || hasMalformedCsvQuotes(record, ',') ||
      record.cells.length !== row.length || row.some((cell, column) => record.cells[column] !== cell)) {
      throw new Error(`Unexpected native record at physical line ${line}: ${JSON.stringify(record)}`);
    }
    line += index % fixInterval === 0 ? 2 : 1;
  }
}

function measureCore(count: number) {
  const { expected, source } = fixture(count);
  const batches: { records: number; characters: number }[] = [];
  const cpuStart = process.cpuUsage();
  const started = performance.now();
  const { text } = decodeCsv(source);
  const { records } = parseCsv(text, ',', (records, characters) => batches.push({ records, characters }));
  const input = { headers: records[0].cells, rows: records.slice(1), platform } as const;
  const media = auditMediaAndStock(input);
  const barcode = auditBarcodes({ ...input, rows: media.rows });
  const shipping = auditShippingAndHandles({ ...input, rows: barcode.rows });
  const output = encode(serializeCsv(headers, shipping.rows.map(({ cells }) => cells), platform));
  const readback = parseCsv(decodeCsv(output).text);
  const wallMs = performance.now() - started;
  const cpu = process.cpuUsage(cpuStart);

  const changedRows = Math.ceil(count / fixInterval);
  expect(media.fixes).toHaveLength(changedRows);
  expect(barcode.fixes).toHaveLength(changedRows);
  expect(shipping.fixes).toHaveLength(changedRows);
  expect([...media.issues, ...barcode.issues, ...shipping.issues]).toEqual([]);
  expect(readback.lineEnding).toBe('lf');
  assertExactRecords(readback.records, expected);

  // The parser reports consumption while processing the input, in complete record batches.
  expect(batches).toHaveLength(Math.floor((count + 1) / 256));
  let previous = 0;
  for (const [index, batch] of batches.entries()) {
    expect(batch.records).toBe((index + 1) * 256);
    expect(batch.characters).toBeGreaterThan(previous);
    expect(text.slice(batch.characters - 2, batch.characters)).toBe('\r\n');
    previous = batch.characters;
  }
  expect(batches[0].characters).toBeLessThan(text.length / 4);
  expect(previous).toBeGreaterThan(text.length * 0.9);
  expect(previous).toBeLessThan(text.length);
  return { count, wallMs, cpuMs: (cpu.user + cpu.system) / 1000, batches: batches.length, bytes: output.byteLength };
}

it('roundtrips 25k, 50k and 100k catalog rows through production core passes with incremental parse progress', () => {
  measureCore(4_096);
  // Reverse the second sweep to balance warm-up and garbage collection across sizes.
  const samples = [25_000, 50_000, 100_000, 100_000, 50_000, 25_000].map(measureCore);
  const [quarter, half, full] = [25_000, 50_000, 100_000].map(count =>
    samples.filter(sample => sample.count === count).reduce((sum, sample) => sum + sample.cpuMs, 0));
  for (const { count, wallMs, cpuMs, batches, bytes } of samples) {
    console.info(`P6 core ${count} rows: ${wallMs.toFixed(1)} ms wall, ${cpuMs.toFixed(1)} ms CPU, ` +
      `${Math.round(count * 1000 / wallMs)} rows/s, ${batches} parse batches, ${bytes} output bytes.`);
  }
  console.info(`P6 core scaling by combined CPU time: 50k/25k ${(half / quarter).toFixed(2)}x, ` +
    `100k/50k ${(full / half).toFixed(2)}x, 100k/25k ${(full / quarter).toFixed(2)}x.`);
  // Across 4x rows, the bound leaves room for Windows CPU timer quantization and GC.
  // The 50k sample remains diagnostic because comparing adjacent sizes is sensitive to when GC runs.
  expect(full).toBeLessThan(quarter * 7 + 150);
}, 120_000);

it('exports all 100,000 normalized Shopify rows from the homepage and verifies the downloaded CSV cells', async () => {
  const count = 100_000;
  const { expected, source } = fixture(count);
  const steps: number[] = [];
  const cpuStart = process.cpuUsage();
  const started = performance.now();
  const result = await analyzeSimpleFile({ filename: '100k-shopify.csv', bytes: source }, {}, step => steps.push(step));
  expect(result).toMatchObject({ status: 'pass', platform, rowCount: count, blockedRowCount: 0, blockingItems: [] });
  expect(result.rollbackCsvBytes).toBe(source);
  expect(result.fixedCsvBytes).not.toBeNull();
  const output = decodeCsv(result.fixedCsvBytes!);
  const readback = parseCsv(output.text);
  const wallMs = performance.now() - started;
  const cpu = process.cpuUsage(cpuStart);
  expect(output.encoding).toBe('utf-8-bom');
  expect(readback.lineEnding).toBe('lf');
  expect(steps).toEqual([0, 1, 2, 3]);
  expect(result.fixedGroups).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: 'leading-zero-preserved', count }),
    expect.objectContaining({ code: 'barcode-separators', count: Math.ceil(count / fixInterval) }),
    expect.objectContaining({ code: 'weight-unit-suffix', count: Math.ceil(count / fixInterval) }),
  ]));
  assertExactRecords(readback.records, expected);
  console.info(`P6 homepage ${count} rows: ${wallMs.toFixed(1)} ms wall, ${((cpu.user + cpu.system) / 1000).toFixed(1)} ms CPU, ` +
    `${Math.round(count * 1000 / wallMs)} rows/s, ${result.fixedCsvBytes!.byteLength} output bytes, ${steps.length} phase callbacks.`);
}, 120_000);
