import { describe, expect, it } from 'vitest';
import { isCompoundWorkbook, parseLegacyWorkbook } from '../../../src/core/xlsx/legacy-xls';
import { inspectWorkbook } from '../../../src/core/xlsx/workbook-inspector';
import { analyzeSimpleFile } from '../../../src/web/workbench/simpleHomeEngine';
import { legacySupplierWorkbook } from './legacy-xls-fixture';

describe('local BIFF8 supplier workbooks', () => {
  it.each([[true, 3], [false, 3], [true, 4], [false, 4]] as const)('reads all worksheet records with mini storage = %s and CFB v%s', (mini, version) => {
    const source = legacySupplierWorkbook({ mini, version });
    const copied = new Uint8Array(source.length + 10);
    copied.set(source, 5);
    const view = copied.subarray(5, 5 + source.length);
    expect(isCompoundWorkbook(view)).toBe(true);
    const sheets = parseLegacyWorkbook(view);
    expect(sheets.map(({ name, visibility }) => [name, visibility])).toEqual([
      ['说明', 'visible'], ['Catalog', 'visible'], ['Warehouse', 'hidden'], ['Rates', 'veryHidden'],
    ]);
    const rows = sheets[1]!.rows;
    expect(rows.map(row => row.line)).toEqual([1, 2, 4]);
    expect(rows[1]!.cells).toEqual([
      { kind: 'text', value: 'gear' }, { kind: 'text', value: 'Gear 齿轮' },
      { kind: 'text', value: '00123' }, { kind: 'number', value: '19.95' },
    ]);
    expect(rows[2]!.cells[2]).toEqual({ kind: 'text', value: '00124' });
    expect(sheets[2]!.rows[1]!.cells[0]).toEqual({ kind: 'text', value: '北仓' });
    expect(sheets[3]!.rows[1]!.cells[0]).toEqual({ kind: 'number', value: '-27' });
    expect(view).toEqual(source);
  });

  it('holds cells with formula records and never returns their cached results as data', () => {
    const sheets = parseLegacyWorkbook(legacySupplierWorkbook({ risky: true }));
    expect(sheets[1]!.rows[2]!.cells[3]).toEqual({ kind: 'formula', value: null });
  });

  it('identifies FilePass and compound encrypted-package workbooks before any worksheet is returned', () => {
    expect(() => parseLegacyWorkbook(legacySupplierWorkbook({ filePass: true }))).toThrow('encrypted-workbook');
    expect(() => parseLegacyWorkbook(legacySupplierWorkbook({ encryptedPackage: true }))).toThrow('encrypted-workbook');
  });

  it('fails closed on a truncated sector, a cyclic directory, and a cyclic mini stream', () => {
    const source = legacySupplierWorkbook();
    expect(() => parseLegacyWorkbook(source.subarray(0, source.length - 1))).toThrow('invalid-xls');
    const cyclicDirectory = source.slice();
    new DataView(cyclicDirectory.buffer).setUint32(512 * 2 + 128 + 68, 1, true);
    expect(() => parseLegacyWorkbook(cyclicDirectory)).toThrow('invalid-xls');
    const cyclicMini = source.slice();
    new DataView(cyclicMini.buffer).setUint32(512 * 3, 0, true);
    expect(() => parseLegacyWorkbook(cyclicMini)).toThrow('invalid-xls');
  });

  it('holds a workbook if a hidden sheet has damaged Unicode', () => {
    expect(() => parseLegacyWorkbook(legacySupplierWorkbook({ damagedText: true }))).toThrow('invalid-xls');
  });

  it('reports workbook metadata and withholds the store CSV for encrypted or damaged binary files', async () => {
    const source = legacySupplierWorkbook();
    const inspection = inspectWorkbook(source);
    expect(inspection.recommendedSheet).toBe('Catalog');
    expect(inspection.worksheets.map(({ name, rowCount, columnCount }) => [name, rowCount, columnCount])).toEqual([
      ['说明', 2, 1], ['Catalog', 3, 4], ['Warehouse', 2, 1], ['Rates', 2, 1],
    ]);
    for (const [bytes, titleKey] of [
      [legacySupplierWorkbook({ encryptedPackage: true }), 'encrypted-workbook'],
      [source.subarray(0, source.length - 1), 'invalid-xlsx'],
    ] as const) {
      const held = await analyzeSimpleFile({ filename: 'supplier.xls', bytes });
      expect(held.status).toBe('blocked');
      expect(held.blockingItems[0]?.titleKey).toBe(titleKey);
      expect(held.fixedCsvBytes).toBeNull();
      expect(held.buildFixedXlsx).toBeNull();
    }
  });
});
