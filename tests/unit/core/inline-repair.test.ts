import { describe, expect, it } from 'vitest';
import { decodeCsv, parseCsv, serializeCsvRecords } from '../../../src/core/csv';
import { serializeDiagnosticSummary } from '../../../src/core/diagnostic-summary';
import { createInlineRepairLedger, type InlineRepairLedger, type InlineRepairOperation, type InlineRepairPatch } from '../../../src/core/inline-repair/engine';
import { createMenaDiagnosticSummary } from '../../../src/core/mena-catalog/diagnostic-summary';
import { preflightMenaCatalog, type MenaCatalogInput, type MenaCatalogProgress } from '../../../src/core/mena-catalog/engine';

const encode = (text: string) => new TextEncoder().encode(text);
const input = (text: string): MenaCatalogInput => ({ preset: 'salla-v1', source: { filename: 'catalog <script>.csv', bytes: encode(text) } });
const cells = (bytes: Uint8Array) => parseCsv(decodeCsv(bytes).text).records.map(row => row.cells);
const advance = (operation: InlineRepairOperation): InlineRepairLedger => {
  if (!operation.ok) throw new Error(operation.reason);
  return operation.ledger;
};
const patchFor = (ledger: InlineRepairLedger, code: string, row: number, after?: string): InlineRepairPatch => {
  const issue = ledger.result.diagnostics.find(issue => issue.code === code && issue.rowNumber === row)!;
  const suggestion = ledger.suggestionFor(issue)!;
  return { ...suggestion, after: (after ?? suggestion.after)!, ...(suggestion.kind === 'strip-currency' ? { confirmed: true } : {}) };
};

describe('A6 inline catalog repair', () => {
  it('applies exact current cells by physical line and writes reversible columns and exact rollback bytes', () => {
    const text = '\uFEFFProduct Name,Price,SKU,Images,Currency\r\n' +
      '"منتج أول\nدفعة",,00001,https://example.test/a.jpg,SAR\r' +
      'منتج ثان,0009.090 ريال,00001,https://example.test/a.jpg ; https://example.test/b.jpg,SAR\r\n' +
      'موجود,3,00001-2,,SAR';
    const source = input(text);
    source.baseline = { filename: 'prior.csv', bytes: encode('Product Name,Price,SKU\nقديم,10,00001-3') };
    const start = createInlineRepairLedger(source);
    const expected = encode(text);
    source.source.bytes.fill(0);
    expect(() => start.artifact('original-rollback')).toThrow('held');
    expect(Object.isFrozen(start.result)).toBe(true);
    const price = patchFor(start, 'missing-price', 2, '0012.00');
    const edited = advance(start.apply(price));
    expect(edited.apply(price)).toEqual({ ok: false, reason: 'stale' });
    expect(edited.apply({ ...price, target: { ...price.target, rowNumber: 3 } })).toEqual({ ok: false, reason: 'conflict' });
    const sku = patchFor(edited, 'duplicate-sku', 4);
    expect(sku.after).toBe('00001-4');
    const renamed = advance(edited.apply(sku));
    const strip = patchFor(renamed, 'decorated-price', 4);
    expect(renamed.apply({ ...strip, confirmed: false })).toEqual({ ok: false, reason: 'confirmation-required' });
    expect(renamed.apply({ ...strip, after: '9.09' })).toEqual({ ok: false, reason: 'invalid-value' });
    const stripped = advance(renamed.apply(strip));
    const image = patchFor(stripped, 'invalid-images', 4);
    const ready = advance(stripped.apply(image));
    expect(ready.summary).toEqual({ changedCells: 4, changedRows: 2, canUndo: true, canRedo: false });
    expect(start.summary.changedCells).toBe(0);
    expect(ready.result.status).toBe('ready');
    expect(ready.result.summary).toMatchObject({ blockers: 0, reviewRequired: 0, exportedRows: 3 });
    expect(cells(ready.result.parts[0].bytes).slice(1)).toEqual([
      ['منتج أول\nدفعة', '0012.00', '00001', 'https://example.test/a.jpg', 'SAR'],
      ['منتج ثان', '0009.090', '00001-4', 'https://example.test/a.jpg,https://example.test/b.jpg', 'SAR'],
      ['موجود', '3', '00001-2', '', 'SAR'],
    ]);
    expect(preflightMenaCatalog({ ...source, source: ready.result.parts[0], strict: true }).status).toBe('ready');
    expect(ready.artifact('original-rollback').bytes).toEqual(expected);
    const auditRows = cells(ready.artifact('inline-audit-csv').bytes).slice(1);
    expect(auditRows).toEqual(
      [price, sku, strip, image].map(({ target, kind, before, after }) => [String(target.rowNumber), target.column, kind, before, after, after, before]),
    );
    const replay = parseCsv(decodeCsv(ready.result.parts[0].bytes).text).records;
    for (const [line, column, , , , undoExpected, undoRestore] of auditRows.slice().reverse()) {
      const record = replay.find(row => row.line === Number(line))!;
      const cell = replay[0].cells.indexOf(column);
      expect(record.cells[cell]).toBe(undoExpected);
      record.cells[cell] = undoRestore;
    }
    expect(replay.map(row => row.cells)).toEqual(cells(expected));
    const report = serializeDiagnosticSummary(createMenaDiagnosticSummary(ready.result, { inlineChanges: ready.changes }), 'html');
    const html = new TextDecoder().decode(report.bytes);
    expect(html).toContain('Inline cell repairs');
    expect(html).toContain('0009.090 ريال');
    expect(html).toContain('catalog &lt;script&gt;.csv');
    expect(html).toContain('https&#58;&#47;/example.test');
    expect(html).not.toMatch(/<script|\bsrc=|\bhref=|https?:\/\//);
    const undone = advance(ready.undo());
    expect(undone.result).toEqual(stripped.result);
    expect(advance(undone.redo()).result).toEqual(ready.result);
    expect(advance(undone.apply(image)).redo()).toEqual({ ok: false, reason: 'nothing-to-redo' });
  });

  it('keeps the first physical SKU and recomputes deterministic collision-free suggestions', () => {
    let ledger = createInlineRepairLedger(input('Product Name,Price,SKU\nالأول,1,00007\nالثاني,1,00007\nالثالث,1,00007\nرابع,1,00007-2'));
    const matrix = ledger.result.diagnostics.filter(issue => issue.code === 'duplicate-sku').map(issue => ledger.suggestionFor(issue)?.after);
    expect(matrix).toEqual([undefined, '00007-3', '00007-4']);
    const later = patchFor(ledger, 'duplicate-sku', 4);
    ledger = advance(ledger.apply(later));
    expect(ledger.apply({ ...later, target: { rowNumber: 3, column: 'SKU' } })).toEqual({ ok: false, reason: 'conflict' });
    ledger = advance(ledger.apply(patchFor(ledger, 'duplicate-sku', 3)));
    expect(cells(ledger.result.parts[0].bytes).slice(1).map(row => row[2])).toEqual(['00007', '00007-3', '00007-4', '00007-2']);

    const datePrefix = createInlineRepairLedger(input('Product Name,Price,SKU\nالأول,1,2020-01\nالثاني,1,2020-01\nموجود,1,2020-01-DUP-2'));
    const safe = patchFor(datePrefix, 'duplicate-sku', 3);
    expect(safe.after).toBe('2020-01-DUP-3');
    expect(advance(datePrefix.apply(safe)).result.status).toBe('ready');
  });

  it('holds malformed structure, ambiguous URL separators and unclear money or SKU cells', () => {
    const ledger = createInlineRepairLedger(input('Product Name,Price,SKU,Images,Currency\n' +
      'خطأ,,,https://example.test/a.jpg,SAR,extra\n' +
      'استعلام,20,00007,https://example.test/a?next=thing;https://example.test/b,SAR\n' +
      'نهاية,20,00008,https://example.test/a.jpg;,SAR\n' +
      'عملة,0002 ريال,00009,,USD\n' +
      'تاريخ,20,01-02-03,,SAR\n' +
      'تاريخ آخر,20,01-02-03,,SAR\n' +
      'علامة,"\n",00010,,SAR\n' +
      'باق,3,00011,,SAR'));
    expect(ledger.result.status).toBe('blocked');
    expect(ledger.result.parts).toEqual([]);
    for (const issue of ledger.result.diagnostics) expect(ledger.suggestionFor(issue)).toBeUndefined();
    expect(ledger.apply({ target: { rowNumber: 2, column: 'Price' }, kind: 'missing-price', before: '', after: '0' }))
      .toEqual({ ok: false, reason: 'conflict' });
    expect(ledger.apply({ target: { rowNumber: 8, column: 'Price' }, kind: 'missing-price', before: '\n', after: '0' }))
      .toEqual({ ok: false, reason: 'conflict' });
    const blank = createInlineRepairLedger(input('Product Name,Price,SKU\nمنتج,,00007'));
    for (const invalid of ['0\n', '٠', '12,30', '1e2', '-0', ' 0', '.0', '0.', 'NaN', '']) {
      expect(blank.apply({ ...patchFor(blank, 'missing-price', 2), after: invalid })).toEqual({ ok: false, reason: 'invalid-value' });
    }
    expect(advance(blank.apply(patchFor(blank, 'missing-price', 2, '0'))).result.status).toBe('ready');
  });

  it('emits actual monotonic parser batches for 10,413 records and preserves exact sync results', () => {
    const size = 10_413;
    const source = input(serializeCsvRecords([
      ['Product Name', 'Price', 'SKU', 'Images'],
      ...Array.from({ length: size }, (_, index) =>
        ['منتج ' + index + (index % 23 === 0 ? '\r\n١' : ''), index === size - 1 ? '' : '05.060',
          String(index).padStart(7, '0'), 'https://example.test/p.jpg']),
    ], 'mena-catalog'));
    const events: MenaCatalogProgress[] = [];
    const ledger = createInlineRepairLedger(source, progress => events.push(progress));
    expect(ledger.result).toEqual(preflightMenaCatalog({ ...source, strict: true }));
    expect(events[0]).toMatchObject({ rowsParsed: 255 });
    expect(events.at(-1)).toEqual({ rowsParsed: size, percent: 100 });
    expect(events.length).toBeGreaterThan(25);
    for (const [index, event] of events.slice(1).entries()) {
      expect(event.rowsParsed).toBeGreaterThan(events[index].rowsParsed);
      expect(event.percent).toBeGreaterThanOrEqual(events[index].percent);
    }
    const last = ledger.result.diagnostics.find(issue => issue.code === 'missing-price')!;
    expect(last.rowNumber).toBe(size + 1 + Math.ceil((size - 1) / 23));
    const ready = advance(ledger.apply(patchFor(ledger, 'missing-price', last.rowNumber, '05.060')));
    expect(preflightMenaCatalog({ ...source, source: ready.result.parts[0], strict: true }).summary.rows).toBe(size);
  }, 30_000);
});
