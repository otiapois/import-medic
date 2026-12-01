import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type { SourceCell, SourceRow } from '../shopify-price-diff/types';
import { builtinExcelFormat, spreadsheetNumberCell } from './spreadsheet-number';
import { invalidWorkbook as invalid, unzipWorkbook, validPartPath } from './workbook-archive';

export { isScientific } from './spreadsheet-number';

export type WorksheetVisibility = 'visible' | 'hidden' | 'veryHidden';
export interface ParsedWorkbookSheet {
  name: string;
  visibility: WorksheetVisibility;
  rows: SourceRow[];
}

interface Relationship { '@_Id'?: string; '@_Type'?: string; '@_Target'?: string; '@_TargetMode'?: string }
interface WorkbookSheet { '@_name'?: string; '@_id'?: string; '@_state'?: string }
type TextNode = string | { '#text'?: string };
interface XmlString { t?: TextNode; r?: { t?: TextNode }[] }
interface XmlCell { '@_r'?: string; '@_t'?: string; '@_s'?: string; v?: string; is?: XmlString; f?: TextNode }
interface XmlRow { '@_r'?: string; c?: XmlCell[] }
interface NumberStyle { code: string; id: number }
interface XmlDocument {
  Types?: unknown;
  workbook?: { sheets?: { sheet?: WorkbookSheet[] } };
  Relationships?: { Relationship?: Relationship[] };
  sst?: { si?: XmlString[] };
  styleSheet?: { numFmts?: { numFmt?: { '@_numFmtId': string; '@_formatCode': string }[] }; cellXfs?: { xf?: { '@_numFmtId': string }[] } };
  worksheet?: { sheetData?: { row?: XmlRow[] } };
}

const entriesAsArrays = new Set(['Relationship', 'sheet', 'si', 'r', 'row', 'c', 'numFmt', 'xf']);
const xmlParser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  htmlEntities: true,
  maxNestedTags: 64,
  isArray: (name) => entriesAsArrays.has(name),
});

const maxSheets = 32;
const maxColumns = 16_384;
const maxRows = 1_048_576;
const maxCells = 400_000;
const relationPrefix = /^(?:http:\/\/schemas\.openxmlformats\.org\/officeDocument\/2006\/relationships|http:\/\/purl\.oclc\.org\/ooxml\/officeDocument\/relationships)\//;

function partTarget(parent: string, target: string): string {
  if (!validPartPath.test(target.replace(/^\//, '')) || target.endsWith('/')) invalid();
  const parts = target.startsWith('/') ? [] : parent.split('/').slice(0, -1);
  for (const step of target.replace(/^\//, '').split('/')) {
    if (step === '..') {
      if (!parts.length) invalid();
      parts.pop();
    } else if (step !== '.') parts.push(step);
  }
  return parts.join('/');
}

function readLinks(relationships: Relationship[]): Map<string, { type: string; target: string }> {
  const links = new Map<string, { type: string; target: string }>();
  for (const relationship of relationships) {
    const { '@_Id': id, '@_Type': type, '@_Target': target, '@_TargetMode': mode } = relationship;
    if ((mode !== undefined && mode !== 'Internal') || (target && /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) ||
      (type && /\/externalLink(?:Path)?$/i.test(type))) {
      throw new Error('external-xlsx-relationship');
    }
    if (!id || !type || !target || links.has(id)) return invalid();
    links.set(id, { type: type.replace(relationPrefix, ''), target });
  }
  return links;
}

const textNode = (node: TextNode | undefined): string => {
  const text = typeof node === 'string' ? node : node?.['#text'] ?? '';
  return typeof text === 'string' ? text : invalid();
};
const spreadsheetTextNode = (node: TextNode | undefined): string =>
  textNode(node).replace(/_x([0-9a-f]{4})_/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
const spreadsheetText = (source: XmlString | undefined): string =>
  source?.r ? source.r.map(part => spreadsheetTextNode(part.t)).join('') : spreadsheetTextNode(source?.t);

const numericValue = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[Ee][+-]?[0-9]+)?$/;

function workbookCell(
  cell: XmlCell, strings: readonly string[], formats: readonly NumberStyle[], preserveNumericDisplay: boolean,
): SourceCell {
  const { '@_t': type, '@_s': style, v, is, f } = cell;
  if (v !== undefined && typeof v !== 'string') return invalid();
  const stored = v ?? null;
  if (f !== undefined) return { value: stored, kind: 'formula', formula: textNode(f) };
  if (type === 's') {
    const index = stored && /^\d+$/.test(stored) ? Number(stored) : -1;
    const text = strings[index];
    return text === undefined ? invalid() : { value: text, kind: 'text' };
  }
  if (type === 'inlineStr') return { value: spreadsheetText(is), kind: 'text' };
  if (type === 'str') return { value: stored, kind: 'text' };
  if (type !== undefined && type !== 'n') return { value: stored, kind: 'unsupported' };
  if (stored === null) return { value: null, kind: 'missing' };
  const numberStyle = formats[Number(style ?? '0')];
  const format = numberStyle?.code ?? '';
  if (preserveNumericDisplay && format !== '@') {
    if (stored === '') return { value: null, kind: 'missing' };
    if (!numericValue.test(stored)) return invalid();
  }
  return spreadsheetNumberCell(stored, format, preserveNumericDisplay, numberStyle?.id);
}

function formatCodes(styles: XmlDocument['styleSheet']): NumberStyle[] {
  const formats = new Map(styles?.numFmts?.numFmt?.map((entry) => [entry['@_numFmtId'], entry['@_formatCode']]));
  return (styles?.cellXfs?.xf ?? []).map((style) => {
    const raw = style['@_numFmtId'];
    const id = Number(raw);
    return { code: formats.get(raw) ?? builtinExcelFormat(id), id };
  });
}

export function openWorkbook(bytes: Uint8Array) {
  const entries = unzipWorkbook(bytes);
  const xml = new Map<string, string>();
  for (const [part, data] of entries) {
    const encoding = data[0] === 0xff && data[1] === 0xfe ? 'utf-16le' : data[0] === 0xfe && data[1] === 0xff ? 'utf-16be' : 'utf-8';
    let content: string;
    try {
      content = new TextDecoder(encoding, { fatal: true }).decode(data);
    } catch {
      return invalid();
    }
    if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(content) || content.includes('\0')) invalid();
    xml.set(part, content);
  }
  const parts = xml.get('[Content_Types].xml');
  if (!parts || /macroenabled/i.test(parts)) return invalid();
  const readXml = (part: string): XmlDocument => {
    const content = xml.get(part);
    if (!content || XMLValidator.validate(content) !== true) return invalid();
    try {
      return xmlParser.parse(content) as XmlDocument;
    } catch {
      return invalid();
    }
  };
  if (readXml('[Content_Types].xml').Types === undefined) return invalid();

  const relations = new Map<string, ReturnType<typeof readLinks>>();
  for (const part of xml.keys()) {
    if (!/\.rels$/i.test(part)) continue;
    const root = readXml(part).Relationships;
    if (root === undefined) invalid();
    relations.set(part, readLinks(root?.Relationship ?? []));
  }

  const rootLinks = [...relations.get('_rels/.rels')?.values() ?? []].filter(({ type }) => type === 'officeDocument');
  if (rootLinks.length !== 1) return invalid();
  const workbookPart = partTarget('', rootLinks[0].target);
  const workbookDir = workbookPart.split('/').slice(0, -1);
  const workbookFile = workbookPart.split('/').at(-1)!;
  const workbookLinks = relations.get([...workbookDir, '_rels', workbookFile + '.rels'].join('/'));
  const sheets = readXml(workbookPart).workbook?.sheets?.sheet;
  if (!sheets?.length || sheets.length > maxSheets || !workbookLinks) return invalid();

  const part = (type: string) => {
    const matches = [...workbookLinks.values()].filter((link) => link.type === type);
    if (matches.length > 1) invalid();
    return matches[0] ? readXml(partTarget(workbookPart, matches[0].target)) : undefined;
  };
  const knownNames = new Set<string>();
  const sheetPaths = new Set<string>();
  const worksheets: { name: string; path: string; visibility: WorksheetVisibility }[] = [];
  for (const { '@_name': name, '@_id': id, '@_state': state } of sheets) {
    const link = id && workbookLinks.get(id);
    if (!name || !link || knownNames.has(name.toLowerCase())) return invalid();
    if (state !== undefined && state !== 'visible' && state !== 'hidden' && state !== 'veryHidden') return invalid();
    knownNames.add(name.toLowerCase());
    if (link.type === 'chartsheet') continue;
    if (link.type !== 'worksheet') return invalid();
    const path = partTarget(workbookPart, link.target);
    if (sheetPaths.has(path) || !xml.has(path)) return invalid();
    sheetPaths.add(path);
    worksheets.push({ name, path, visibility: state ?? 'visible' });
  }
  const sheetNames = worksheets.filter(({ visibility }) => visibility === 'visible').map(({ name }) => name);
  return { sheetNames, readSheets, readWorksheets };

  function readSheets(selectedName?: string) {
    const selected = selectedName === undefined ? worksheets :
      worksheets.filter(({ name, visibility }) => visibility === 'visible' && name === selectedName);
    if (selectedName === undefined && selected.length === 0) return invalid();
    if (!selected.length) return [];
    return read(selected, false).map(({ name, rows }) => ({ name, rows }));
  }

  function readWorksheets(): ParsedWorkbookSheet[] {
    return read(worksheets, true);
  }

  function read(selected: typeof worksheets, preserveNumericDisplay: boolean): ParsedWorkbookSheet[] {
    const strings = part('sharedStrings')?.sst?.si?.map(spreadsheetText) ?? [];
    const formats = formatCodes(part('styles')?.styleSheet);
    let cellCount = 0;
    return selected.map(({ name, path, visibility }) => {
      const worksheet = readXml(path).worksheet;
      if (worksheet?.sheetData === undefined || Array.isArray(worksheet.sheetData)) return invalid();

      const rows: SourceRow[] = [];
      let previousLine = 0;
      for (const xmlRow of worksheet.sheetData?.row ?? []) {
        const firstAddress = xmlRow.c?.[0]?.['@_r'];
        const rowNumber = xmlRow['@_r'] ?? (firstAddress && /^[A-Z]+([0-9]+)$/.exec(firstAddress)?.[1]);
        const line = rowNumber ? Number(rowNumber) : previousLine + 1;
        if ((rowNumber && !/^[1-9]\d*$/.test(rowNumber)) || !Number.isSafeInteger(line) || line <= previousLine || line > maxRows) invalid();
        previousLine = line;
        const cells: SourceCell[] = [];
        let hasData = false;
        for (const cell of xmlRow.c ?? []) {
          cellCount++;
          if (cellCount > maxCells) invalid();
          const ref = cell['@_r'];
          const address = ref === undefined ? undefined : /^([A-Z]{1,3})([1-9]\d*)$/.exec(ref);
          if (ref !== undefined && (!address || Number(address[2]) !== line)) invalid();
          let column = cells.length;
          if (address) {
            column = 0;
            for (const character of address[1]) column = column * 26 + character.charCodeAt(0) - 64;
            column--;
          }
          if (column >= maxColumns || cells[column]) invalid();
          const source = workbookCell(cell, strings, formats, preserveNumericDisplay);
          cells[column] = source;
          if (source.kind === 'formula' || source.kind === 'unsupported' || (source.value !== null && source.value !== '')) hasData = true;
        }
        while (cells.length && cells.at(-1)?.kind === 'missing') cells.pop();
        if (hasData) rows.push({ line, cells });
      }
      return { name, visibility, rows };
    });
  }
}

export function listWorkbookSheets(bytes: Uint8Array): string[] {
  return openWorkbook(bytes).sheetNames;
}
