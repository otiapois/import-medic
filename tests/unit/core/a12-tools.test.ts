import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildCliRecipe, type CliRecipeInput } from '../../../src/core/cli/recipe-builder';
import { readShopify } from '../../../src/core/catalog-migrator/shopify';
import { readWooCommerceCatalog } from '../../../src/core/catalog-migrator/woocommerce';
import { decodeCsv, parseCsv } from '../../../src/core/csv';
import { inspectMojibake } from '../../../src/core/encoding/mojibake-inspector';
import { preflightMenaCatalog } from '../../../src/core/mena-catalog/engine';
import { generateStoreCsvStarter, storeCsvStarterTargets } from '../../../src/core/templates/store-csv-starters';

const encode = (text: string) => new TextEncoder().encode(text);
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const source1256 = Uint8Array.of(...encode('SKU;Title\r\n00123;'), 0xd3, 0xda, 0xe6, 0xcf, 0xed);
const source1252 = Uint8Array.of(...encode('SKU\tTitle\r\n00123\tcaf'), 0xe9);

describe('A12 lossless encoding inspector', () => {
  it.each([
    { bytes: source1256, encoding: 'windows-1256', delimiter: ';', cell: 'سعودي' },
    { bytes: source1252, encoding: 'windows-1252', delimiter: '\t', cell: 'café' },
  ] as const)('holds ambiguous bytes until confirming $encoding', async ({ bytes, encoding, delimiter, cell }) => {
    const held = await inspectMojibake(bytes);
    expect(held).toMatchObject({ status: 'blocked', encoding: null, encodingCandidates: ['windows-1256', 'windows-1252'],
      output: null, diagnostics: [{ code: 'ambiguous-encoding' }], custody: { sourceSha256: digest(bytes), sourceByteLength: bytes.length } });
    expect(held.custody).not.toHaveProperty('outputSha256');
    const checked = await inspectMojibake(bytes, { sourceEncoding: encoding });
    expect(checked).toMatchObject({ status: 'ready', encoding, delimiter, rowCount: 1, columnCount: 2, diagnostics: [] });
    expect(checked.output).toEqual(encode('\uFEFFSKU,Title\r\n00123,' + cell));
    expect(checked.custody).toEqual({ sourceSha256: digest(bytes), sourceByteLength: bytes.length,
      outputSha256: digest(checked.output!), outputByteLength: checked.output!.length });
  });

  it.each(['utf-16le', 'utf-16be'] as const)('strictly recognizes %s with and without a BOM', async encoding => {
    const text = 'SKU;Name;Notes\r\n00123;سعودي;"First\rSecond\nThird\r\nFourth;""quoted"""\r00881;🎁;é';
    for (const hasBom of [true, false]) {
      const littleEndian = Buffer.from((hasBom ? '\uFEFF' : '') + text, 'utf16le');
      const source = encoding === 'utf-16le' ? littleEndian : littleEndian.swap16();
      const checked = await inspectMojibake(source);
      expect(checked).toMatchObject({ status: 'ready', encoding, delimiter: ';', rowCount: 2, columnCount: 3 });
      expect(parseCsv(decodeCsv(checked.output!).text).records.map(({ cells }) => cells)).toEqual([
        ['SKU', 'Name', 'Notes'], ['00123', 'سعودي', 'First\rSecond\nThird\r\nFourth;"quoted"'], ['00881', '🎁', 'é'],
      ]);
    }
  });

  it('offers reversible Arabic and café previews without changing decoded cells', async () => {
    const arabic = 'Ø³Ø¹ÙˆØ¯ÙŠ';
    const cafe = 'cafÃ©';
    const arabic1256 = new TextDecoder('windows-1256').decode(encode('سعودي'));
    for (const bom of ['', '\uFEFF']) {
      const text = 'SKU,Name\r\n00419,' + arabic + '\r\n00881,' + cafe + '\r\n00123,' + arabic1256 + '\r\n00008,café';
      const checked = await inspectMojibake(encode(bom + text));
      expect(checked).toMatchObject({ status: 'ready', encoding: bom ? 'utf-8-bom' : 'utf-8', rowCount: 4,
        mojibake: [{ line: 2, column: 2, before: arabic, after: 'سعودي', via: 'windows-1252' },
          { line: 3, column: 2, before: cafe, after: 'café', via: 'windows-1252' },
          { line: 4, column: 2, before: arabic1256, after: 'سعودي', via: 'windows-1256' }],
      });
      expect(checked.output).toEqual(encode('\uFEFF' + text));
    }
  });

  it.each([
    [Uint8Array.of(0xef, 0xbb, 0xbf, 0xc3, 0x28), 'invalid-encoding'],
    [Uint8Array.of(0xff, 0xfe, 0x53), 'invalid-encoding'],
    [Uint8Array.of(0xfe, 0xff, 0xd8, 0), 'invalid-encoding'],
    [Uint8Array.of(0, 0, 0xfe, 0xff), 'unsupported-encoding'],
    [Uint8Array.of(0xff, 0xfe, 0, 0), 'unsupported-encoding'],
    [encode('\uFEFF\uFEFFSKU,Name\r\n00123,Cup'), 'invalid-encoding'],
    [encode('SKU,Name\r\n00123,Cu\0p'), 'invalid-encoding'],
    [encode('SKU,Name;Color\r\n00123,Cup;Blue'), 'ambiguous-delimiter'],
    [encode('SKU,Name\r\n00123'), 'row-width'],
    [encode('SKU,Name\r\n00123,unescaped"quote'), 'invalid-csv'],
    [encode('SKU,Name\r\n00123,"unterminated'), 'invalid-csv'],
    [encode('SKU,Name\r\n00123,"Cup" unexpected'), 'invalid-csv'],
    [encode('SKU,Name\r\n00123,Cup\r\n\r\n00881,Bag'), 'row-width'],
    [encode('SKU,Name\r\n00123," \u200b=1+1"'), 'formula-risk'],
  ] as const)('withholds unsafe or ambiguous bytes %#', async (bytes, code) => {
    const result = await inspectMojibake(bytes);
    expect(result).toMatchObject({ status: 'blocked', output: null, diagnostics: [{ code }] });
    expect(result.custody).not.toHaveProperty('outputSha256');
  });

  it('chooses an explicit delimiter, keeps signed decimals, and rejects a conflicting BOM', async () => {
    const checked = await inspectMojibake(encode('\uFEFFa,b;c\r\n00123,-12.50;c'), { delimiter: ';' });
    expect(checked).toMatchObject({ status: 'ready', delimiter: ';' });
    expect(parseCsv(decodeCsv(checked.output!).text).records.map(({ cells }) => cells)).toEqual([['a,b', 'c'], ['00123,-12.50', 'c']]);
    expect((await inspectMojibake(encode('Amount\r\n-12.50'), { delimiter: ',' })).output).toEqual(encode('\uFEFFAmount\r\n-12.50'));
    expect((await inspectMojibake(encode('Name\r\n""'), { delimiter: ',' })).output).toEqual(encode('\uFEFFName\r\n""'));
    expect(await inspectMojibake(encode('\uFEFFSKU,Name'), { sourceEncoding: 'windows-1252' })).toMatchObject({
      status: 'blocked', diagnostics: [{ code: 'conflicting-encoding' }], encodingCandidates: ['utf-8'],
    });
  });
});

const expectedHeaders = {
  'shopify-products': ['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Price', 'Variant Compare At Price', 'Published', 'Status'],
  'salla-v1': ['Product Name', 'SKU', 'Price', 'Quantity', 'Currency'],
  'zid-v1': ['Arabic Name', 'SKU', 'Price', 'Stock', 'Currency'],
  'woocommerce-products': ['ID', 'Type', 'SKU', 'Name', 'Published', 'Visibility in catalog', 'Regular price', 'Sale price'],
};

describe('A12 native store starter templates', () => {
  it.each(storeCsvStarterTargets)('replays literal %s headers and product rows through native preflight', target => {
    const starter = generateStoreCsvStarter(target);
    expect(starter).toMatchObject({ status: 'ready', headers: expectedHeaders[target], rowCount: 2, diagnostics: [] });
    expect(starter.bytes).toEqual(generateStoreCsvStarter(target).bytes);
    const { filename, bytes } = starter;
    const { encoding, text } = decodeCsv(bytes!);
    const [header, ...rows] = parseCsv(text).records;
    expect(encoding).toBe('utf-8-bom');
    expect(header.cells).toEqual(expectedHeaders[target]);
    const sku = header.cells.indexOf(target === 'shopify-products' ? 'Variant SKU' : 'SKU');
    expect(rows.map(({ cells }) => cells[sku])).toEqual(['00123', '00881']);
    expect(text).toContain('Ceramic cup — كوب خزفي');
    expect(text).toContain('Canvas tote — حقيبة قماشية');
    if (target === 'salla-v1' || target === 'zid-v1') {
      const checked = preflightMenaCatalog({ preset: target, source: { filename, bytes: bytes! }, strict: true });
      expect(checked).toMatchObject({ status: 'ready', summary: { exportedRows: 2, blockers: 0, reviewRequired: 0 } });
    } else {
      const checked = (target === 'shopify-products' ? readShopify : readWooCommerceCatalog)(bytes!, filename);
      expect(checked.issues).toEqual([]);
      expect(checked.products).toHaveLength(2);
    }
  });
});

describe('A12 offline CLI recipes', () => {
  it('escapes the same exact argv for POSIX and PowerShell', () => {
    const input = { mode: 'transcode-utf8', input: "./Supplier O'Brien/فاتورة café.csv", outDir: './Batch output',
      sourceEncoding: 'windows-1256', delimiter: 'semicolon' } as const;
    const posix = buildCliRecipe(input, 'posix');
    const powershell = buildCliRecipe(input, 'powershell');
    expect(posix).toMatchObject({ ok: true, args: [
      '--import', 'tsx', 'scripts/repair-cli.ts', '--mode', 'transcode-utf8', '--out-dir', './Batch output', '--input',
      "./Supplier O'Brien/فاتورة café.csv", '--source-encoding', 'windows-1256', '--delimiter', 'semicolon',
    ] });
    expect(posix.ok && posix.command).toContain("'./Supplier O'\"'\"'Brien/فاتورة café.csv'");
    expect(powershell.ok && powershell.command).toContain("'./Supplier O''Brien/فاتورة café.csv'");
    expect(powershell.ok && powershell.args).toEqual(posix.ok && posix.args);
  });

  it.each([
    '../bad.csv', '\\\\server\\share\\bad.csv', 'NUL.csv', '--out-dir.csv', 'C:relative.csv', 'C:\\safe\\aux.csv',
    'test\n.csv', 'bad;node.csv', 'bad|pipe.csv', '$HOME.csv', 'bad\u0060name.csv', 'bad%name.csv', 'bad&name.csv',
    'bad“name.csv', 'bad’name.csv', 'bad"name.csv', 'bad[glob].csv', 'bad\u202Ename.csv', 'mine//other.csv',
  ])('rejects an untrusted path %s in both shells', input => {
    const recipe = { mode: 'transcode-utf8', input, outDir: './batch' } as const;
    expect(buildCliRecipe(recipe, 'posix')).toMatchObject({ ok: false });
    expect(buildCliRecipe(recipe, 'powershell')).toMatchObject({ ok: false });
  });

  it.each([
    { mode: 'transcode-utf8', input: './source.csv', sourceEncoding: 'utf-7' },
    { mode: 'transcode-utf8', input: './source.csv', source: './other.csv' },
    { mode: 'qbo-preflight', input: './source.xlsx' },
    { mode: 'sheet-diff', baseline: './book.xlsx', updated: './other.csv' },
    { mode: 'sheet-diff', baseline: './book.csv', updated: './other.csv', baselineKeyColumn: 'Left' },
    { mode: 'merge-files', sources: [{ path: './source.csv' }, { path: './next.csv', worksheet: 'Q4' }] },
    { mode: 'merge-files', sources: [{ path: './source.csv' }] },
    { mode: 'alt-text-audit', source: './source.csv', platform: 'shopify', altColumn: 'Image Alt; Write-Host' },
    { mode: 'supplier-map', input: './source.csv', target: 'shopify-products', sourceCurrency: 'USD', targetCurrency: 'USD',
      fxRate: '1', markupMultiplier: '2', targetMargin: '3' },
  ])('rejects incompatible mode options %#', request => {
    expect(buildCliRecipe({ ...request, outDir: './batch' } as CliRecipeInput, 'posix')).toMatchObject({ ok: false });
  });
});
