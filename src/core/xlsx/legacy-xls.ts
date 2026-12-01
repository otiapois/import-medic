import type { SourceCell, SourceRow } from '../shopify-price-diff/types';
import { readCompoundWorkbook } from './compound-workbook';
import { builtinExcelFormat, spreadsheetNumberCell } from './spreadsheet-number';

export { isCompoundWorkbook } from './compound-workbook';

const bof = 0x0809;
const eof = 0x000a;
const continuation = 0x003c;
const visibilityNames = ['visible', 'hidden', 'veryHidden'] as const;
const maxCells = 400_000;
const maxSheets = 32;
function invalid(): never { throw new Error('invalid-xls'); }
function unsupported(): never { throw new Error('unsupported-xls'); }
const dataView = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

interface RecordSlice { id: number; data: Uint8Array; view: DataView; next: number }

function record(stream: Uint8Array, position: number, limit = stream.length): RecordSlice {
  if (position + 4 > limit) invalid();
  const header = dataView(stream.subarray(position, position + 4));
  const length = header.getUint16(2, true);
  const next = position + 4 + length;
  if (length > 8224 || next > limit) invalid();
  const data = stream.subarray(position + 4, next);
  return { id: header.getUint16(0, true), data, view: dataView(data), next };
}

function requireBof(item: RecordSlice, type: number) {
  if (item.id !== bof || item.data.length < 4 || item.view.getUint16(0, true) !== 0x0600) unsupported();
  if (item.view.getUint16(2, true) !== type) invalid();
}

function appendCharacters(bytes: Uint8Array, wide: boolean): string {
  const characters: number[] = [];
  for (let i = 0; i < bytes.length; i += wide ? 2 : 1) {
    characters.push(wide ? bytes[i]! | (bytes[i + 1]! << 8) : bytes[i]!);
  }
  return String.fromCharCode(...characters);
}

function verifiedText(value: string): string {
  if (/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(value)) invalid();
  return value;
}

function literalString(bytes: Uint8Array, start: number, count: number, options: number): string {
  if (options & 0xfe) invalid();
  const wide = (options & 1) === 1;
  const end = start + count * (wide ? 2 : 1);
  if (end > bytes.length) invalid();
  return verifiedText(appendCharacters(bytes.subarray(start, end), wide));
}

// A Continue record inside the character run starts with its compression flag.
// Headers and formatting payloads use their own record boundaries.
function sharedStrings(blocks: readonly Uint8Array[]): string[] {
  const first = blocks[0]!;
  if (first.length < 8) invalid();
  const view = dataView(first);
  const total = view.getUint32(0, true);
  const unique = view.getUint32(4, true);
  if (unique > total || unique > maxCells) invalid();
  let block = 0;
  let offset = 8;
  const current = () => blocks[block]!;
  function advance() {
    block++;
    offset = 0;
    if (block >= blocks.length || !current().length) invalid();
  }
  function skip(length: number) {
    while (length > current().length - offset) {
      length -= current().length - offset;
      advance();
    }
    offset += length;
  }
  const strings: string[] = [];
  for (let index = 0; index < unique; index++) {
    if (offset === current().length) advance();
    if (current().length - offset < 3) invalid();
    const header = dataView(current());
    let characters = header.getUint16(offset, true);
    const options = header.getUint8(offset + 2);
    const rich = Boolean(options & 0x08);
    const extended = Boolean(options & 0x04);
    let wide = Boolean(options & 1);
    offset += 3;
    if (characters > 32767 || options & 0xf2 ||
        current().length - offset < (rich ? 2 : 0) + (extended ? 4 : 0)) invalid();
    const runs = rich ? header.getUint16(offset, true) : 0;
    if (rich) offset += 2;
    const extra = extended ? header.getUint32(offset, true) : 0;
    if (extended) offset += 4;
    let text = '';
    while (characters) {
      if (offset === current().length) {
        advance();
        const flag = current()[offset++]!;
        if (flag & 0xfe) invalid();
        wide = Boolean(flag);
      }
      const width = wide ? 2 : 1;
      const count = Math.min(characters, Math.floor((current().length - offset) / width));
      if (!count) invalid();
      const next = offset + count * width;
      text += appendCharacters(current().subarray(offset, next), wide);
      offset = next;
      characters -= count;
    }
    strings.push(verifiedText(text));
    skip(runs * 4 + extra);
  }
  return strings;
}

const rkView = new DataView(new ArrayBuffer(8));
function rkNumber(raw: number): number {
  const integer = (raw & 2) === 2;
  if (!integer) rkView.setUint32(4, raw & 0xfffffffc, true);
  const number = integer ? raw >> 2 : rkView.getFloat64(0, true);
  return raw & 1 ? number / 100 : number;
}

interface BoundSheet {
  name: string;
  visibility: (typeof visibilityNames)[number];
  position: number;
  type: number;
}

export interface LegacyWorksheet {
  name: string;
  visibility: BoundSheet['visibility'];
  rows: SourceRow[];
}

/** Opens the BIFF8 worksheet records from a local Excel 97–2003 compound workbook. */
export function parseLegacyWorkbook(bytes: Uint8Array): LegacyWorksheet[] {
  const stream = readCompoundWorkbook(bytes);
  const first = record(stream, 0);
  requireBof(first, 0x0005);
  const bounds: BoundSheet[] = [];
  const formats = new Map<number, string>();
  const xfs: number[] = [];
  const names = new Set<string>();
  let strings: string[] | undefined;
  let position = first.next;
  while (true) {
    const item = record(stream, position);
    const { id, data, view } = item;
    position = item.next;
    if (id === eof) break;
    if (id === 0x002f) throw new Error('encrypted-workbook');
    if (id === 0x0085) {
      if (data.length < 8 || bounds.length >= maxSheets) invalid();
      const visibility = visibilityNames[data[4]! & 3];
      const type = data[5]!;
      const count = data[6]!;
      if (!visibility || !count || count > 31) invalid();
      if (type !== 0 && type !== 2) unsupported();
      const name = literalString(data, 8, count, data[7]!);
      const key = name.toLowerCase();
      if (name.includes('\0') || names.has(key)) invalid();
      names.add(key);
      bounds.push({ name, visibility, position: view.getUint32(0, true), type });
    } else if (id === 0x00fc) {
      if (strings) invalid();
      const blocks = [data];
      while (position + 4 <= stream.length && dataView(stream.subarray(position, position + 4)).getUint16(0, true) === continuation) {
        const next = record(stream, position);
        blocks.push(next.data);
        position = next.next;
      }
      strings = sharedStrings(blocks);
    } else if (id === 0x00e0) {
      if (data.length < 4) invalid();
      xfs.push(view.getUint16(2, true));
    } else if (id === 0x041e) {
      if (data.length < 5) invalid();
      const key = view.getUint16(0, true);
      if (formats.has(key)) invalid();
      formats.set(key, literalString(data, 5, view.getUint16(2, true), data[4]!));
    }
  }
  const ordered = bounds.map(sheet => sheet.position).sort((a, b) => a - b);
  if (!ordered.length || ordered[0]! < position || ordered.at(-1)! >= stream.length ||
      new Set(ordered).size !== ordered.length) invalid();
  let cellsRead = 0;
  const numberCell = (value: number, style: number): SourceCell => {
    const format = xfs[style];
    if (format === undefined || !Number.isFinite(value)) invalid();
    return spreadsheetNumberCell(String(value), formats.get(format) ?? builtinExcelFormat(format), true, format);
  };

  return bounds.filter(sheet => sheet.type === 0).map(({ name, visibility, position: start }) => {
    const limit = ordered[ordered.indexOf(start) + 1] ?? stream.length;
    const firstRecord = record(stream, start, limit);
    requireBof(firstRecord, 0x0010);
    const rows = new Map<number, SourceCell[]>();
    const used = new Set<number>();
    function add(row: number, column: number, cell: SourceCell) {
      const key = row * 256 + column;
      if (column > 255 || ++cellsRead > maxCells || used.has(key)) invalid();
      used.add(key);
      if (cell.kind === 'missing') return;
      let cells = rows.get(row);
      if (!cells) rows.set(row, cells = []);
      cells[column] = cell;
    }

    let position = firstRecord.next;
    let nested = 0;
    while (true) {
      const { id, data, view, next } = record(stream, position, limit);
      position = next;
      if (id === bof) { nested++; continue; }
      if (id === eof) {
        if (!nested) break;
        nested--;
        continue;
      }
      if (nested || ![0x00fd, 0x0203, 0x027e, 0x00bd, 0x0204, 0x00d6, 0x0006, 0x0205, 0x0201, 0x00be].includes(id)) continue;
      if (data.length < 6) invalid();
      const row = view.getUint16(0, true);
      const column = view.getUint16(2, true);
      const style = view.getUint16(4, true);
      if (id === 0x00bd || id === 0x00be) {
        const last = view.getUint16(data.length - 2, true);
        const width = id === 0x00bd ? 6 : 2;
        if (last <= column || last > 255 || data.length !== 6 + (last - column + 1) * width) invalid();
        for (let i = column; i <= last; i++) {
          const at = 4 + (i - column) * width;
          add(row, i, id === 0x00bd ? numberCell(rkNumber(view.getUint32(at + 2, true)), view.getUint16(at, true)) :
            { value: null, kind: 'missing' });
        }
      } else if (id === 0x00fd) {
        if (data.length !== 10) invalid();
        const value = strings?.[view.getUint32(6, true)];
        if (value === undefined) invalid();
        add(row, column, { value, kind: 'text' });
      } else if (id === 0x0203 || id === 0x027e) {
        if (data.length !== (id === 0x0203 ? 14 : 10)) invalid();
        add(row, column, numberCell(id === 0x0203 ? view.getFloat64(6, true) : rkNumber(view.getUint32(6, true)), style));
      } else if (id === 0x0204 || id === 0x00d6) {
        if (data.length < 9) invalid();
        add(row, column, { value: literalString(data, 9, view.getUint16(6, true), data[8]!), kind: 'text' });
      } else if (id === 0x0006) {
        if (data.length < 22 || view.getUint16(20, true) + 22 > data.length) invalid();
        add(row, column, { value: null, kind: 'formula' });
      } else if (id === 0x0205) {
        if (data.length !== 8) invalid();
        add(row, column, { value: null, kind: 'unsupported' });
      } else {
        if (data.length !== 6) invalid();
        add(row, column, { value: null, kind: 'missing' });
      }
    }
    return { name, visibility, rows: [...rows.entries()].sort(([a], [b]) => a - b)
      .filter(([, cells]) => cells.some(cell => cell.kind !== 'text' || cell.value !== ''))
      .map(([row, cells]) => ({ line: row + 1, cells })) };
  });
}
