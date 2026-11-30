import { describe, expect, it } from 'vitest';
import { decodeCsv, parseCsv } from '../../../src/core/csv';
import { guardSpreadsheetCell } from '../../../src/core/formula-guard';
import { deriveGuidedStepState, generateStarterCsv, getGuidedTask, GUIDED_TASK_GROUPS,
  type GuidedStepInput } from '../../../src/core/ux/guided-tasks';

const tasks = GUIDED_TASK_GROUPS.flatMap(({ tasks }) => tasks);

describe('guided task catalog', () => {
  it('keeps all 21 distinct tasks in their four ordered goal groups', () => {
    expect(GUIDED_TASK_GROUPS.map(({ id, tasks }) => [id, tasks.map(task => task.id)])).toEqual([
      ['accounting', ['repair', 'categorize', 'payouts', 'rma', 'vat', 'qbo-preflight']],
      ['pricing', ['price-update', 'promo', 'wholesale', 'amazon']],
      ['inventory', ['stock-transfer', 'inventory-sync', 'purchase-order', 'landed-cost']],
      ['catalog', ['verify', 'hygiene', 'supplier-delta', 'migration', 'merge-files', 'sheet-diff', 'alt-text-audit']],
    ]);
    expect(new Set(tasks.map(task => task.id)).size).toBe(21);
    expect(getGuidedTask('missing')).toBeUndefined();
    expect(getGuidedTask('__proto__')).toBeUndefined();
    for (const task of tasks) {
      expect(getGuidedTask(task.id)).toBe(task);
      expect(task.outcome).toMatch(/^[A-Z][^.]+\.$/);
      expect(task.starterFor).not.toBe('');
    }
  });

  it('distinguishes which workflows take spreadsheets and explains CSV-only slots and Amazon text files', () => {
    expect(tasks.filter(task => task.formats === 'CSV or XLSX').map(task => task.id)).toEqual([
      'price-update', 'promo', 'wholesale', 'stock-transfer', 'inventory-sync', 'purchase-order', 'landed-cost', 'supplier-delta', 'merge-files', 'sheet-diff',
    ]);
    expect(getGuidedTask('inventory-sync')?.formatNote).toMatch(/CSV for the inventory export/);
    expect(getGuidedTask('amazon')?.formatNote).toMatch(/\.tsv and \.txt/);
    expect(getGuidedTask('verify')?.formatNote).toMatch(/\.tsv and \.txt/);
  });

  it.each(tasks)('generates an independent, formula-safe BOM CSV for $id', ({ id }) => {
    const first = generateStarterCsv(id);
    const bytes = generateStarterCsv(id);
    expect(first).toEqual(bytes);
    first[0] = 0;
    expect(Array.from(bytes.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const decoded = decodeCsv(bytes);
    expect(decoded.encoding).toBe('utf-8-bom');
    const [header, ...rows] = parseCsv(decoded.text).records;
    expect(header.cells.every(value => value !== '')).toBe(true);
    expect(rows).toHaveLength(id === 'stock-transfer' ? 2 : 1);
    const skuIndex = header.cells.findIndex(value => /^(?:Variant )?SKU$/i.test(value));
    for (const record of [header, ...rows]) {
      expect(record.parseError).toBeUndefined();
      expect(record.cells).toEqual(record.cells.map(guardSpreadsheetCell));
      expect(record.cells).toHaveLength(header.cells.length);
      if (skuIndex >= 0 && record !== header) expect(record.cells[skuIndex]).toBe('00123');
    }
  });
});

describe('guided progress', () => {
  it.each<{ input: GuidedStepInput; step: 1 | 2 | 3; action: string }>([
    { input: { status: 'idle' }, step: 1, action: 'Add your files or try the demo.' },
    { input: { status: 'idle', setupHint: '  Add the supplier price sheet next.  ' }, step: 1, action: 'Add the supplier price sheet next.' },
    { input: { status: 'processing', canDownload: true }, step: 2, action: 'Wait while ImportMedic checks your files on this device.' },
    { input: { status: 'blocked', canDownload: true, hasRollback: true }, step: 2, action: 'Fix the highlighted problem before downloading the checked files.' },
    { input: { status: 'blocked', holdReason: 'Choose a location before running the check.' }, step: 2, action: 'Choose a location before running the check.' },
    { input: { status: 'ready-with-warnings', canDownload: true }, step: 2, action: 'Check the highlighted warnings before you continue.' },
    { input: { status: 'ready-clean', hasRollback: true }, step: 2, action: 'Review the results below.' },
    { input: { status: 'ready-clean', canDownload: true, downloadLabel: 'the audit report' }, step: 3, action: 'Download the audit report.' },
    { input: { status: 'ready-clean', canDownload: true, hasRollback: true, changeCount: 2 }, step: 3,
      action: 'Review the 2 highlighted changes, then download the update and its matching undo file together.' },
    { input: { status: 'ready-clean', canDownload: true, changeCount: 1 }, step: 3,
      action: 'Review the highlighted change, then download the verified files.' },
  ])('renders step $step for $input.status without promising unavailable files', ({ input, step, action }) => {
    expect(deriveGuidedStepState(input)).toEqual({ step, status: input.status, nextAction: action });
  });
});
