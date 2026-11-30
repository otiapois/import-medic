import { serializeCsvRecords } from '../csv';
import { runMenaCatalogPreflight } from '../mena-catalog/engine';
import { canSuffixMenaSku, isMenaImageUrl, isMenaPrice, type CatalogRow } from '../mena-catalog/source';
import type { MenaCatalogDiagnostic, MenaCatalogInput, MenaCatalogProgress } from '../mena-catalog/types';

export const inlineRepairKinds = ['missing-price', 'duplicate-sku', 'strip-currency', 'image-separator'] as const;
export type InlineRepairKind = typeof inlineRepairKinds[number];

interface InlineRepairTarget {
  readonly rowNumber: number;
  readonly column: string;
}

interface InlineRepairCell {
  readonly target: InlineRepairTarget;
  readonly before: string;
}

export type InlineRepairSuggestion = InlineRepairCell & (
  { kind: 'missing-price'; after?: never } |
  { kind: Exclude<InlineRepairKind, 'missing-price'>; after: string }
);

export interface InlineRepairChange extends InlineRepairCell {
  readonly kind: InlineRepairKind;
  readonly after: string;
}

export interface InlineRepairPatch extends InlineRepairChange {
  readonly confirmed?: boolean;
}

export type InlineRepairOperation = { ok: true; ledger: InlineRepairLedger } | {
  ok: false;
  reason: 'stale' | 'conflict' | 'invalid-value' | 'confirmation-required' | 'nothing-to-undo' | 'nothing-to-redo';
};

export const inlineRepairFilenames = {
  'original-rollback': 'mena-catalog-original-rollback.csv',
  'inline-audit-csv': 'mena-catalog-inline-audit.csv',
} as const;
type InlineArtifact = keyof typeof inlineRepairFilenames;

const codes: Record<string, InlineRepairKind | undefined> = {
  'missing-price': 'missing-price',
  'duplicate-sku': 'duplicate-sku',
  'decorated-price': 'strip-currency',
  'invalid-images': 'image-separator',
};
const fields = { 'missing-price': 'price', 'duplicate-sku': 'sku', 'strip-currency': 'price', 'image-separator': 'images' } as const;

function strippedSarPrice({ price, currency }: CatalogRow): string | undefined {
  if (currency !== '' && currency !== 'SAR') return undefined;
  const match = /^(?:(?:SAR|ريال) *([0-9]+(?:\.[0-9]+)?)|([0-9]+(?:\.[0-9]+)?) *(?:SAR|ريال))$/u.exec(price.trim());
  return match?.[1] ?? match?.[2];
}

function commaSeparatedImages(value: string): string | undefined {
  const segments = value.split(/([,;|，،；])/u);
  if (!/[;|，،；]/u.test(value)) return undefined;
  const urls: string[] = [];
  for (let index = 0; index < segments.length; index += 2) {
    const raw = segments[index];
    const url = raw.trim();
    if (!isMenaImageUrl(url)) return undefined;
    // An unspaced punctuation character can be part of a query or fragment.
    const separator = segments[index + 1];
    if (separator && separator !== ',' && /[?#]/u.test(url) && raw === raw.trimEnd() &&
      segments[index + 2] === segments[index + 2].trimStart()) return undefined;
    urls.push(url);
  }
  return urls.join(',');
}

export function createInlineRepairLedger(
  input: MenaCatalogInput, onProgress?: (progress: MenaCatalogProgress) => void,
): InlineRepairLedger {
  const copy = ({ filename, bytes }: MenaCatalogInput['source']) => ({ filename, bytes: Uint8Array.from(bytes) });
  return new InlineRepairLedger({ ...input, strict: true, source: copy(input.source), baseline: input.baseline && copy(input.baseline) },
    [], [], onProgress);
}

export type { InlineRepairLedger };

class InlineRepairLedger {
  readonly result;
  readonly summary;
  readonly changes;
  readonly #input: MenaCatalogInput;
  readonly #undone: readonly InlineRepairChange[];
  readonly #rows = new Map<number, CatalogRow>();
  readonly #suffixes = new Map<number, string>();
  readonly #columns;
  readonly #header;

  constructor(
    input: MenaCatalogInput, changes: readonly InlineRepairChange[], undone: readonly InlineRepairChange[],
    onProgress?: (progress: MenaCatalogProgress) => void,
  ) {
    this.#input = input;
    this.#undone = undone;
    this.changes = Object.freeze(changes);
    const edits = new Map<number, Map<string, string>>();
    for (const { target: { rowNumber, column }, after } of changes) {
      let row = edits.get(rowNumber);
      if (!row) edits.set(rowNumber, row = new Map());
      row.set(column, after);
    }
    this.summary = Object.freeze({
      changedCells: changes.length, changedRows: edits.size, canUndo: changes.length > 0, canRedo: undone.length > 0,
    });
    const { result, current, previous } = runMenaCatalogPreflight(input, onProgress && (progress => {
      if (progress.percent < 100) onProgress(progress);
    }), edits);
    this.result = Object.freeze(result);
    this.#columns = current.columns;
    this.#header = current.header?.cells;
    for (const row of current.rows) this.#rows.set(row.record.line, row);

    const used = new Set(current.skuGroups.keys());
    if (previous) for (const sku of previous.skuGroups.keys()) used.add(sku);
    for (const [sku, group] of current.skuGroups) {
      if (group.length < 2 || !canSuffixMenaSku(sku)) continue;
      let suffix = 2;
      // Keep the first physical record and reserve each suggested SKU across all groups.
      for (let index = 1; index < group.length; index++) {
        let candidate: string;
        do {
          const ordinal = suffix++;
          const plain = sku + '-' + ordinal;
          candidate = canSuffixMenaSku(plain) ? plain : sku + '-DUP-' + ordinal;
        } while (used.has(candidate));
        if (!canSuffixMenaSku(candidate)) continue;
        used.add(candidate);
        this.#suffixes.set(group[index].record.line, candidate);
      }
    }
    Object.freeze(this);
    onProgress?.({ rowsParsed: result.summary.rows, percent: 100 });
  }

  #findCell(target: InlineRepairTarget, kind: InlineRepairKind): { row: CatalogRow; before: string } | undefined {
    const index = this.#columns.get(fields[kind]);
    const row = this.#rows.get(target.rowNumber);
    if (index === undefined || this.#header?.[index] !== target.column || !row?.validRecord || /[\r\n]/.test(row.cells[index])) return undefined;
    return { row, before: row.cells[index] };
  }

  #suggestion(target: InlineRepairTarget, kind: InlineRepairKind, row: CatalogRow, before: string): InlineRepairSuggestion | undefined {
    if (kind === 'missing-price') return before.trim() === '' ? { kind, target, before } : undefined;
    const after = kind === 'duplicate-sku' ? this.#suffixes.get(target.rowNumber)
      : kind === 'strip-currency' ? strippedSarPrice(row) : commaSeparatedImages(before);
    return after === undefined ? undefined : { kind, target, before, after };
  }

  suggestionFor(issue: MenaCatalogDiagnostic): InlineRepairSuggestion | undefined {
    if (issue.sourceRole !== 'current' || issue.sourceFile !== this.#input.source.filename) return undefined;
    const kind = codes[issue.code];
    if (kind === undefined) return undefined;
    const target = { rowNumber: issue.rowNumber, column: issue.column };
    const cell = this.#findCell(target, kind);
    if (!cell || cell.before !== issue.before) return undefined;
    return this.#suggestion(target, kind, cell.row, cell.before);
  }

  apply(patch: InlineRepairPatch): InlineRepairOperation {
    const { target, kind, before, after, confirmed } = patch;
    const cell = this.#findCell(target, kind);
    if (!cell) return { ok: false, reason: 'conflict' };
    if (cell.before !== before) return { ok: false, reason: 'stale' };
    const suggestion = this.#suggestion(target, kind, cell.row, before);
    if (!suggestion) return { ok: false, reason: 'conflict' };
    if (kind === 'strip-currency' && confirmed !== true) return { ok: false, reason: 'confirmation-required' };
    if (kind === 'missing-price' ? !isMenaPrice(after) : suggestion.after !== after) {
      return { ok: false, reason: kind === 'duplicate-sku' ? 'conflict' : 'invalid-value' };
    }
    const { rowNumber, column } = target;
    const change = Object.freeze({ target: Object.freeze({ rowNumber, column }), kind, before, after });
    return { ok: true, ledger: new InlineRepairLedger(this.#input, [...this.changes, change], []) };
  }

  undo(): InlineRepairOperation {
    const change = this.changes.at(-1);
    return change ? { ok: true, ledger: new InlineRepairLedger(this.#input, this.changes.slice(0, -1), [...this.#undone, change]) }
      : { ok: false, reason: 'nothing-to-undo' };
  }

  redo(): InlineRepairOperation {
    const change = this.#undone.at(-1);
    return change ? { ok: true, ledger: new InlineRepairLedger(this.#input, [...this.changes, change], this.#undone.slice(0, -1)) }
      : { ok: false, reason: 'nothing-to-redo' };
  }

  artifact(id: InlineArtifact): { filename: string; bytes: Uint8Array; mime: string } {
    if (id === 'original-rollback' && this.result.status !== 'ready') throw new Error('The original rollback is held until the catalog is ready.');
    const bytes = id === 'original-rollback' ? Uint8Array.from(this.#input.source.bytes)
      : new TextEncoder().encode('\uFEFF' + serializeCsvRecords([
        ['Physical line', 'Column', 'Repair', 'Before', 'After', 'Undo expected before', 'Undo restore value'],
        ...this.changes.map(({ target: { rowNumber, column }, kind, before, after }) =>
          [String(rowNumber), column, kind, before, after, after, before]),
      ], 'mena-catalog'));
    return { filename: inlineRepairFilenames[id], bytes, mime: 'text/csv;charset=utf-8' };
  }
}
