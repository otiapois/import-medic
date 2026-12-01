import { sha256 } from '../audit/custody';
import { hasMalformedCsvQuotes, parseCsv, serializeCsvRecords, type CsvRecord } from '../csv';
import { maxEvidenceHeaders, maxEvidenceRows, maxEvidenceSourceBytes } from '../csv-evidence';
import { guardSpreadsheetCell } from '../formula-guard';

export const encodingOverrides = ['utf-8', 'utf-16le', 'utf-16be', 'windows-1256', 'windows-1252'] as const;
export const transcodeDelimiters = [',', ';', '\t'] as const;
export const transcodeDelimiterNames = ['comma', 'semicolon', 'tab'] as const;
export const transcodeDelimiterByName = { comma: ',', semicolon: ';', tab: '\t' } as const;
export const transcodeFilenames = { csv: 'transcoded-utf8.csv', audit: 'encoding-audit.json' } as const;
export const maxEncodingSourceBytes = maxEvidenceSourceBytes;
export type SourceEncoding = typeof encodingOverrides[number];
export type DetectedEncoding = SourceEncoding | 'utf-8-bom';
export type TranscodeDelimiter = typeof transcodeDelimiters[number];

export interface EncodingDiagnostic {
  code: 'source-byte-limit' | 'source-complexity-limit' | 'unsupported-encoding' | 'conflicting-encoding' |
    'ambiguous-encoding' | 'invalid-encoding' | 'missing-records' | 'ambiguous-delimiter' | 'undetected-delimiter' |
    'invalid-csv' | 'row-width' | 'formula-risk' | 'roundtrip-failed';
  line: number | null;
  column: number | null;
  message: string;
}

type LegacyEncoding = 'windows-1252' | 'windows-1256';
export interface MojibakeFinding {
  line: number;
  column: number;
  before: string;
  after: string;
  via: LegacyEncoding;
}

export interface EncodingInspectorOptions {
  sourceEncoding?: SourceEncoding;
  delimiter?: TranscodeDelimiter;
}

export interface EncodingInspection {
  status: 'ready' | 'blocked';
  encoding: DetectedEncoding | null;
  encodingCandidates: readonly SourceEncoding[];
  delimiter: TranscodeDelimiter | null;
  rowCount: number;
  columnCount: number;
  diagnostics: readonly EncodingDiagnostic[];
  mojibake: readonly MojibakeFinding[];
  output: Uint8Array | null;
  custody: { sourceSha256: string; outputSha256?: string; sourceByteLength: number; outputByteLength?: number };
}

const legacyEncodings = ['windows-1256', 'windows-1252'] as const;
const utf8 = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const syntaxBytes = new Set([9, 10, 13, 34, 44, 59]);
const findingLimit = 25;

function issue(code: EncodingDiagnostic['code'], message: string, line: number | null = null, column: number | null = null): EncodingDiagnostic {
  return { code, message, line, column };
}

function readText(bytes: Uint8Array, encoding: SourceEncoding): string | null {
  try {
    return (encoding === 'utf-8' ? utf8Decoder : new TextDecoder(encoding, { fatal: true, ignoreBOM: true })).decode(bytes);
  } catch {
    return null;
  }
}

function detectUtf16(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  if (bytes.length % 2 !== 0) return null;
  const le = new Set<number>();
  const be = new Set<number>();
  for (let i = 0; i < bytes.length; i += 2) {
    if (bytes[i + 1] === 0 && syntaxBytes.has(bytes[i])) le.add(bytes[i]);
    if (bytes[i] === 0 && syntaxBytes.has(bytes[i + 1])) be.add(bytes[i + 1]);
  }
  // Require an aligned record break and a delimiter. Conflicting byte orders need a choice.
  const hasCsvSyntax = (seen: Set<number>) =>
    (seen.has(10) || seen.has(13)) && (seen.has(9) || seen.has(44) || seen.has(59));
  if (hasCsvSyntax(le) && be.size === 0) return 'utf-16le';
  if (hasCsvSyntax(be) && le.size === 0) return 'utf-16be';
  return null;
}

export function decodeSource(bytes: Uint8Array, override?: SourceEncoding):
  { text: string; encoding: DetectedEncoding } | { diagnostic: EncodingDiagnostic; candidates?: readonly SourceEncoding[] } {
  const [a, b, c, d] = bytes.subarray(0, 4);
  if ((a === 0xff && b === 0xfe && c === 0 && d === 0) || (a === 0 && b === 0 && c === 0xfe && d === 0xff)) {
    return { diagnostic: issue('unsupported-encoding', 'UTF-32 is outside the supported encodings.') };
  }
  const bom = a === 0xef && b === 0xbb && c === 0xbf ? 'utf-8' :
    a === 0xff && b === 0xfe ? 'utf-16le' : a === 0xfe && b === 0xff ? 'utf-16be' : undefined;
  if (bom && override && bom !== override) {
    return { diagnostic: issue('conflicting-encoding', 'Choose the encoding indicated by the file’s byte order mark.'), candidates: [bom] };
  }
  const invalid = { diagnostic: issue('invalid-encoding', 'The file contains invalid bytes, a repeated byte order mark, or a NUL character.') };
  if (bom || override) {
    const encoding = (bom ?? override)!;
    const text = readText(bytes.subarray(bom === 'utf-8' ? 3 : bom ? 2 : 0), encoding);
    return text === null || text.startsWith('\uFEFF') || text.includes('\0') ? invalid :
      { text, encoding: bom === 'utf-8' ? 'utf-8-bom' : encoding };
  }
  if (bytes.includes(0)) {
    const wide = detectUtf16(bytes);
    const text = wide && readText(bytes, wide);
    return wide && text !== null && !text.startsWith('\uFEFF') && !text.includes('\0') ? { text, encoding: wide } : invalid;
  }
  const text = readText(bytes, 'utf-8');
  if (text !== null) return { text, encoding: 'utf-8' };
  // Single-byte tables decode the same byte stream differently. Byte validity does not resolve the source.
  return { diagnostic: issue('ambiguous-encoding', 'Confirm whether the source was saved as Windows-1256 or Windows-1252.'), candidates: legacyEncodings };
}

function checkRecords(records: readonly CsvRecord[], delimiter: TranscodeDelimiter): EncodingDiagnostic | undefined {
  const header = records[0];
  if (!header || header.raw === '') return issue('missing-records', 'Provide a CSV header.');
  if (header.cells.length > maxEvidenceHeaders || records.length > maxEvidenceRows + 1) {
    return issue('source-complexity-limit', 'Use at most 512 columns and 100,000 data records.');
  }
  for (const record of records) {
    if (record.parseError || hasMalformedCsvQuotes(record, delimiter)) {
      return issue('invalid-csv', 'Fix malformed CSV quoting.', record.line);
    }
    if (header.cells.length !== record.cells.length) {
      return issue('row-width', 'Match the number of cells in the header.', record.line);
    }
  }
  return undefined;
}

function readTable(text: string, override?: TranscodeDelimiter):
  { records: CsvRecord[]; delimiter: TranscodeDelimiter } | { diagnostic: EncodingDiagnostic } {
  if (text === '') return { diagnostic: issue('missing-records', 'Provide a CSV header.') };
  let breaks = 0;
  let separators = 0;
  for (const [symbol] of text.matchAll(/\r\n|[\r\n,;\t]/g)) {
    if ((symbol[0] === '\r' || symbol[0] === '\n') ? ++breaks > 250_000 : ++separators > 2_000_000) {
      return { diagnostic: issue('source-complexity-limit', 'Use at most 250,000 physical line breaks and 2,000,000 delimiter characters.') };
    }
  }
  if (override !== undefined) {
    const { records } = parseCsv(text, override);
    const diagnostic = checkRecords(records, override);
    return diagnostic ? { diagnostic } : { records, delimiter: override };
  }
  let valid: { records: CsvRecord[]; delimiter: TranscodeDelimiter } | undefined;
  const invalid: EncodingDiagnostic[] = [];
  for (const delimiter of transcodeDelimiters) {
    if (!text.includes(delimiter)) continue;
    const { records } = parseCsv(text, delimiter);
    if ((records[0]?.cells.length ?? 0) < 2) continue;
    const diagnostic = checkRecords(records, delimiter);
    if (diagnostic) invalid.push(diagnostic);
    else if (valid) return { diagnostic: issue('ambiguous-delimiter', 'Choose comma, semicolon, or tab to disambiguate the file.') };
    else valid = { records, delimiter };
  }
  if (valid) return valid;
  return { diagnostic: invalid.length === 1 ? invalid[0] :
    issue('undetected-delimiter', 'Choose the source delimiter and correct any malformed rows.') };
}

function legacyByteMap(encoding: LegacyEncoding): Map<string, number> {
  const bytes = Uint8Array.from({ length: 256 }, (_, index) => index);
  const text = new TextDecoder(encoding, { fatal: true, ignoreBOM: true }).decode(bytes);
  return new Map(Array.from(text, (value, index): [string, number] => [value, index]));
}

// Common Windows-1252 traces and Windows-1256 readings of UTF-8 Arabic lead bytes.
// A marker alone is insufficient. Every character must encode back to one legacy byte,
// and the resulting bytes must strictly decode as UTF-8.
const suspiciousTrace = /[ÃÂØÙâطظ][^\u0000-\u007f]/u;
const reversedText = /[\p{L}\p{P}\p{S}]/u;
let legacyMaps: ReadonlyMap<LegacyEncoding, Map<string, number>> | undefined;

export function findMojibake(records: readonly { line: number; cells: readonly string[] }[], limit = findingLimit): MojibakeFinding[] {
  const findings: MojibakeFinding[] = [];
  for (const { line, cells } of records) {
    for (const [index, before] of cells.entries()) {
      if (before.length > 4096 || !suspiciousTrace.test(before)) continue;
      legacyMaps ??= new Map(legacyEncodings.map(encoding => [encoding, legacyByteMap(encoding)]));
      const alternatives = new Map<string, LegacyEncoding>();
      for (const [via, map] of legacyMaps) {
        const bytes: number[] = [];
        for (const character of before) {
          const byte = map.get(character);
          if (byte === undefined) break;
          bytes.push(byte);
        }
        if (bytes.length !== before.length) continue;
        const after = readText(Uint8Array.from(bytes), 'utf-8');
        if (after && after !== before && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\uFFFD]/u.test(after) &&
            reversedText.test(after) && !alternatives.has(after)) alternatives.set(after, via);
      }
      if (alternatives.size === 1) {
        const [after, via] = alternatives.entries().next().value!;
        findings.push({ line, column: index + 1, before, after, via });
        if (findings.length === limit) return findings;
      }
    }
  }
  return findings;
}

export async function inspectMojibake(bytes: Uint8Array, options: EncodingInspectorOptions = {}): Promise<EncodingInspection> {
  const sourceByteLength = bytes.byteLength;
  const sourceSha256 = sha256(bytes);
  const inspection: Omit<EncodingInspection, 'custody'> = { status: 'blocked', encoding: null, encodingCandidates: [],
    delimiter: null, rowCount: 0, columnCount: 0, diagnostics: [], mojibake: [], output: null };
  const finish = async (diagnostic?: EncodingDiagnostic): Promise<EncodingInspection> => ({
    ...inspection,
    diagnostics: diagnostic === undefined ? [] : [diagnostic],
    custody: {
      sourceSha256: await sourceSha256,
      sourceByteLength,
      ...(inspection.output ? { outputSha256: await sha256(inspection.output), outputByteLength: inspection.output.byteLength } : {}),
    },
  });
  if (sourceByteLength > maxEncodingSourceBytes) return finish(issue('source-byte-limit', 'Use a source file of at most 16 MiB.'));
  const decoded = decodeSource(bytes, options.sourceEncoding);
  if ('diagnostic' in decoded) {
    inspection.encodingCandidates = decoded.candidates ?? [];
    return finish(decoded.diagnostic);
  }
  inspection.encoding = decoded.encoding;
  const table = readTable(decoded.text, options.delimiter);
  if ('diagnostic' in table) return finish(table.diagnostic);
  const { records, delimiter } = table;
  inspection.delimiter = delimiter;
  inspection.rowCount = records.length - 1;
  inspection.columnCount = records[0].cells.length;
  inspection.mojibake = findMojibake(records);
  for (const { line, cells } of records) {
    const risky = cells.findIndex(cell => guardSpreadsheetCell(cell) !== cell);
    if (risky !== -1) return finish(issue('formula-risk', 'Review this spreadsheet formula risk in the source file before exporting unchanged cells.', line, risky + 1));
  }
  // A final empty one-column record needs quotes to distinguish it from a trailing record separator.
  const output = utf8.encode('\uFEFF' + serializeCsvRecords(records.map(record => record.cells), 'transcode-utf8', ',', inspection.columnCount === 1));
  const checked = readText(output.subarray(3), 'utf-8');
  if (checked === null) return finish(issue('roundtrip-failed', 'The export failed strict UTF-8 re-decoding.'));
  const replay = parseCsv(checked, ',').records;
  if (checkRecords(replay, ',') || replay.length !== records.length ||
      !replay.every(({ cells }, index) => cells.length === records[index].cells.length &&
        cells.every((cell, column) => cell === records[index].cells[column]))) {
    return finish(issue('roundtrip-failed', 'The export did not reproduce every original cell.'));
  }
  inspection.output = output;
  inspection.status = 'ready';
  return finish();
}
