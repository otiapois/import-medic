import { decodeCsv, hasMalformedCsvQuotes, parseCsv, type CsvRecord } from '../csv';
import { guardSpreadsheetCell } from '../formula-guard';
import type { MenaCatalogDiagnostic, MenaCatalogPreset, MenaCatalogProgress, MenaCatalogSource } from './types';

export const menaCatalogHeaders = {
  'salla-v1': {
    name: ['Product Name', 'اسم المنتج'],
    price: ['Price', 'السعر'],
    sku: ['SKU', 'رمز المنتج (SKU)'],
    variant: ['Variant', 'الخيار'],
    size: ['Size', 'المقاس'],
    weight: ['Weight', 'الوزن'],
    supplierSku: ['Supplier SKU', 'رمز المورد'],
    quantity: ['Quantity', 'الكمية'],
    images: ['Images', 'صور المنتج'],
    currency: ['Currency', 'العملة'],
  },
  'zid-v1': {
    name: ['Arabic Name', 'اسم المنتج بالعربي'],
    price: ['Price', 'السعر'],
    sku: ['SKU', 'رمز المخزون (SKU)'],
    variant: ['Option', 'الخيار'],
    size: ['Size', 'المقاس'],
    weight: ['Weight', 'الوزن'],
    supplierSku: ['Supplier SKU', 'رمز المورد'],
    quantity: ['Stock', 'المخزون'],
    images: ['Images', 'صور المنتج'],
    currency: ['Currency', 'العملة'],
  },
} as const;

export const maxMenaCatalogSourceBytes = 25_000_000;
export const maxMenaCatalogSourceRows = 100_000;
export const menaSeverityOrder = ['BLOCKER', 'REVIEW_REQUIRED', 'SAFE_AUTO_FIX'] as const;
const maxDiagnostics = 500;
const maxPhysicalLineBreaks = 250_000;
const maxCommaCharacters = 2_000_000;
const requiredColumns = ['name', 'price', 'sku'] as const;
type Column = keyof typeof menaCatalogHeaders['salla-v1'];
type DiagnosticDetails = Pick<MenaCatalogDiagnostic, 'severity' | 'code' | 'column' | 'message' | 'before' | 'after'>;
type DiagnosticAdd = (details: DiagnosticDetails, row?: CatalogRow) => void;

export interface CatalogRow {
  record: CsvRecord;
  cells: string[];
  sku: string;
  variant: string;
  variation: string;
  supplierSku: string;
  price: string;
  currency: string;
  blocked: boolean;
  review: boolean;
  validRecord: boolean;
  safeFixes?: Map<string, number>;
}

export type CatalogCellEdits = ReadonlyMap<number, ReadonlyMap<string, string>>;

export interface CatalogScan {
  file: MenaCatalogSource;
  header: CsvRecord | undefined;
  priceColumn: number;
  rowCount: number;
  rowCountKnown: boolean;
  rows: CatalogRow[];
  columns: Map<Column, number>;
  skuGroups: Map<string, CatalogRow[]>;
  diagnostics: readonly MenaCatalogDiagnostic[];
  counts: Record<MenaCatalogDiagnostic['severity'], number>;
  categoryCounts: Record<MenaCatalogDiagnostic['severity'], Map<string, number>>;
  fileFixes: Map<string, number>;
  add: DiagnosticAdd;
}

const unsignedPrice = /^[0-9]+(?:\.[0-9]+)?$/;
const unsignedInteger = /^[0-9]+$/;
const currencyCode = /^[A-Z]{3}$/;
const currencyDecoratedPrice = /^(?:[\p{L}\p{Sc}][\p{L}\p{Sc}.\u0020]*[0-9]+(?:\.[0-9]+)?|[0-9]+(?:\.[0-9]+)?[\u0020]*[\p{L}\p{Sc}][\p{L}\p{Sc}.\u0020]*)$/u;
const scientific = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)e[+-]?[0-9]+$/i;
const numericDate = /^(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})$/;
const month = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const namedDate = new RegExp('^(?:\\d{1,2}[-/\\s]' + month + '|' + month + '[-/\\s]\\d{1,2})(?:[-/\\s]\\d{2,4})?$', 'i');
const damagedName = /\?{3,}|\uFFFD|(?:[ØÙ][\u0080-\u00BF\u0152\u0160\u0178\u017d\u0192\u02c6\u02dc\u2013-\u203a\u20ac\u2122]){2,}/u;
const identityControl = /[\u0000-\u001F\u007F-\u009F\u200B\u200E\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/u;
const identities: readonly Column[] = ['sku', 'variant', 'size', 'weight', 'supplierSku'];

export function isMenaPrice(value: string): boolean {
  return value === value.trim() && unsignedPrice.test(value);
}

function ambiguousIdentity(value: string): boolean {
  return value !== value.trim() || identityControl.test(value) || guardSpreadsheetCell(value) !== value;
}

function dateIdentity(value: string): boolean {
  return numericDate.test(value) || namedDate.test(value);
}

export function canSuffixMenaSku(value: string): boolean {
  return value !== '' && !ambiguousIdentity(value) && !scientific.test(value) && !dateIdentity(value);
}

export function isHttpImageUrl(value: string): boolean {
  if (!/^https?:\/\/[^/?#]/i.test(value) || /^https?:\/\/[^/?#]*@/i.test(value) ||
    identityControl.test(value) || /[\s\\<>"]/u.test(value) || /%(?![0-9a-f]{2})/i.test(value)) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/\.$/, '');
    // A parsed IPv6 address already has validated brackets and components.
    return host.startsWith('[') || host.length <= 253 &&
      host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
  } catch {
    return false;
  }
}

export function isMenaImageUrl(value: string): boolean {
  return !/[|;，،；]/u.test(value) && isHttpImageUrl(value);
}

function scanRecord(
  record: CsvRecord, header: CsvRecord, columns: ReadonlyMap<Column, number>, preset: MenaCatalogPreset,
  isCurrent: boolean, add: DiagnosticAdd, edits?: ReadonlyMap<string, string>,
): CatalogRow {
  const invalidQuotes = Boolean(record.parseError) || hasMalformedCsvQuotes(record, ',');
  const validRecord = !invalidQuotes && record.cells.length === header.cells.length;
  const cells = validRecord && edits ? record.cells.map((value, index) => edits.get(header.cells[index]) ?? value) : record.cells;
  const get = (column: Column) => cells[columns.get(column) ?? -1] ?? '';
  const row: CatalogRow = {
    record, cells, sku: get('sku'), variant: get('variant'), supplierSku: get('supplierSku'),
    variation: JSON.stringify([get('variant'), get('size'), get('weight')]),
    price: get('price'), currency: get('currency'), blocked: false, review: false, validRecord,
  };
  const finding = (severity: MenaCatalogDiagnostic['severity'], field: Column, code: string, message: string, after?: string) =>
    add({ severity, code, column: header.cells[columns.get(field)!], message, before: get(field), after }, row);

  if (invalidQuotes) {
    add({ severity: 'BLOCKER', code: 'invalid-csv', column: '(record)', message: 'Fix malformed CSV quoting in this record.' }, row);
    return row;
  }
  if (record.cells.length !== header.cells.length) {
    add({ severity: 'BLOCKER', code: 'row-width', column: '(record)', message: 'This record has a different number of cells than the header. Check delimiters and quote comma-separated image lists.' }, row);
    return row;
  }

  if (!get('name').trim()) finding('BLOCKER', 'name', 'missing-name', 'Enter the product name.');
  else if (damagedName.test(get('name'))) finding('REVIEW_REQUIRED', 'name', 'damaged-name', 'Recover the original name. The text looks damaged by an encoding conversion.');
  if (!row.sku.trim()) finding('BLOCKER', 'sku', 'missing-sku', 'Enter the product or variant’s exact SKU.');

  if (!row.price.trim()) finding('BLOCKER', 'price', 'missing-price', 'Enter the product price as a plain unsigned decimal.');
  else if (!isMenaPrice(row.price)) {
    if (!scientific.test(row.price.trim()) && currencyDecoratedPrice.test(row.price.trim())) {
      finding('REVIEW_REQUIRED', 'price', 'decorated-price', 'Confirm the original price and currency or unit, then enter a plain unsigned decimal.');
    } else finding('BLOCKER', 'price', 'invalid-price', 'Use a plain unsigned decimal price with a period as the decimal mark.');
  }

  const quantity = get('quantity');
  if (quantity !== '' && !(preset === 'zid-v1' && quantity === 'infinite') && !unsignedInteger.test(quantity)) {
    finding('BLOCKER', 'quantity', 'invalid-quantity', preset === 'zid-v1'
      ? 'Use unsigned whole units or the exact Zid stock token “infinite”.' : 'Use unsigned whole units.');
  }
  if (row.currency !== '' && !currencyCode.test(row.currency)) {
    finding('REVIEW_REQUIRED', 'currency', 'invalid-currency', 'Use the explicit three-letter uppercase currency code from the original catalog.');
  }

  const replacements = new Map<number, string>();
  const images = get('images');
  if (images !== '') {
    const urls = images.split(',').map(url => url.trim());
    if (!urls.every(isMenaImageUrl)) {
      finding('BLOCKER', 'images', 'invalid-images', 'Use complete HTTP or HTTPS image URLs with a comma between each URL and no empty entries.');
    } else if (isCurrent && images !== urls.join(',')) {
      const joined = urls.join(',');
      replacements.set(columns.get('images')!, joined);
      finding('SAFE_AUTO_FIX', 'images', 'trim-image-list', 'Trimmed whitespace around valid image URLs.', joined);
    }
  }

  const identityIndices = new Set<number>();
  for (const field of identities) {
    const index = columns.get(field);
    if (index === undefined) continue;
    identityIndices.add(index);
    const value = get(field);
    const trimmed = value.trim();
    if (value !== '' && ambiguousIdentity(value)) {
      finding('REVIEW_REQUIRED', field, 'ambiguous-identifier', 'Confirm this identifier using the original catalog. It contains outer spaces, hidden characters or spreadsheet formula text.');
    }
    if ((field === 'sku' || field === 'supplierSku') && scientific.test(trimmed)) {
      finding('REVIEW_REQUIRED', field, 'scientific-identifier', 'Recover the original identifier. The spreadsheet may have rounded or reformatted it as scientific notation.');
    }
    if ((field === 'sku' || field === 'supplierSku' || field === 'size' || field === 'variant') && dateIdentity(trimmed)) {
      finding('REVIEW_REQUIRED', field, 'date-identifier', 'Recover the original identifier or size. The spreadsheet may have converted it to a date.');
    }
  }
  if (isCurrent) {
    const validated = new Set([columns.get('price'), columns.get('quantity'), columns.get('images'), columns.get('currency')]);
    for (const [index, before] of cells.entries()) {
      if (identityIndices.has(index) || validated.has(index)) continue;
      const after = guardSpreadsheetCell(before);
      if (after === before) continue;
      replacements.set(index, after);
      add({ severity: 'SAFE_AUTO_FIX', code: 'neutralize-formula', column: header.cells[index],
        message: 'Added a leading apostrophe to neutralize spreadsheet formula text.', before, after }, row);
    }
  }
  if (replacements.size) row.cells = cells.map((cell, index) => replacements.get(index) ?? cell);
  return row;
}

export function scanMenaCatalog(
  file: MenaCatalogSource, preset: MenaCatalogPreset, sourceRole: MenaCatalogDiagnostic['sourceRole'],
  onProgress?: (progress: MenaCatalogProgress) => void, edits?: CatalogCellEdits, diagnosticLimit = maxDiagnostics,
): CatalogScan {
  const retained: Record<MenaCatalogDiagnostic['severity'], MenaCatalogDiagnostic[]> = {
    BLOCKER: [], REVIEW_REQUIRED: [], SAFE_AUTO_FIX: [],
  };
  const counts = { BLOCKER: 0, REVIEW_REQUIRED: 0, SAFE_AUTO_FIX: 0 };
  const categoryCounts = { BLOCKER: new Map<string, number>(), REVIEW_REQUIRED: new Map<string, number>(),
    SAFE_AUTO_FIX: new Map<string, number>() };
  const fileFixes = new Map<string, number>();
  let header: CsvRecord | undefined;
  const add: DiagnosticAdd = (details, row) => {
    const { severity, code } = details;
    counts[severity]++;
    const categories = categoryCounts[severity];
    categories.set(code, (categories.get(code) ?? 0) + 1);
    if (severity === 'SAFE_AUTO_FIX') {
      const fixes = row ? (row.safeFixes ??= new Map()) : fileFixes;
      fixes.set(code, (fixes.get(code) ?? 0) + 1);
    }
    if (row && severity === 'BLOCKER') row.blocked = true;
    if (row && severity === 'REVIEW_REQUIRED') row.review = true;
    if (retained[severity].length >= diagnosticLimit) return;
    retained[severity].push({ ...details, sourceRole, sourceFile: file.filename, rowNumber: row?.record.line ?? header?.line ?? 1,
      sku: row?.sku ?? '', variant: row?.variant ?? '' });
  };
  const columns = new Map<Column, number>();
  const bySku = new Map<string, CatalogRow[]>();
  const scan: CatalogScan = {
    file, header, priceColumn: -1, rowCount: 0, rowCountKnown: false, rows: [], counts, categoryCounts, fileFixes, add,
    columns, skuGroups: bySku,
    get diagnostics() { return menaSeverityOrder.flatMap(severity => retained[severity]).slice(0, diagnosticLimit); },
  };
  const block = (code: string, column: string, message: string) => add({ severity: 'BLOCKER', code, column, message });
  if (file.bytes.byteLength > maxMenaCatalogSourceBytes) {
    block('source-byte-limit', '(file)', 'Use a CSV no larger than 25,000,000 bytes for each local input.');
    return scan;
  }
  const { text, encoding } = decodeCsv(file.bytes);
  if ((encoding !== 'utf-8' && encoding !== 'utf-8-bom') || text.startsWith('\uFEFF')) {
    block('invalid-encoding', '(file)', 'Save the original CSV as valid UTF-8 with at most one UTF-8 BOM.');
    return scan;
  }
  // Cap parser allocations before opening CSVs with millions of separators.
  let commas = 0;
  let lineBreaks = 0;
  for (const [separator] of text.matchAll(/\r\n|[\r\n,]/g)) {
    if (separator === ',' ? ++commas > maxCommaCharacters : ++lineBreaks > maxPhysicalLineBreaks) {
      block('source-complexity-limit', '(file)', 'Use at most 250,000 physical line breaks and 2,000,000 comma characters per local input.');
      return scan;
    }
  }
  const { records } = parseCsv(text, ',', onProgress && ((recordsParsed, charactersParsed) => {
    onProgress({ rowsParsed: recordsParsed - 1, percent: Math.min(99, Math.floor(charactersParsed * 100 / text.length)) });
  }));
  [header] = records;
  scan.rowCount = Math.max(0, records.length - 1);
  scan.rowCountKnown = true;
  if (!header || header.parseError || hasMalformedCsvQuotes(header, ',')) {
    block('invalid-header', '(header)', 'Provide one valid comma-separated header record.');
    return scan;
  }
  if (scan.rowCount > maxMenaCatalogSourceRows) {
    block('source-row-limit', '(file)', 'Use no more than 100,000 data records in each local input.');
    return scan;
  }
  if (scan.rowCount === 0) {
    block('no-data-rows', '(file)', 'Add at least one data record below the catalog header.');
    return scan;
  }

  const seen = new Set<string>();
  const positions = new Map<string, number>();
  for (const [index, cell] of header.cells.entries()) {
    if (!cell.trim() || identityControl.test(cell) || guardSpreadsheetCell(cell) !== cell) {
      block('unsafe-header', cell, 'Use a nonempty header without hidden characters or spreadsheet formula text.');
    } else if (seen.has(cell)) {
      block('duplicate-header', cell, 'Keep exactly one copy of this column header.');
    }
    seen.add(cell);
    positions.set(cell, index);
  }
  const accepted = menaCatalogHeaders[preset];
  for (const field of Object.keys(accepted) as Column[]) {
    const matches = accepted[field].filter(alias => positions.has(alias));
    if (matches.length > 1) {
      for (const alias of matches) block('ambiguous-header', alias, 'Keep one supported header for this field.');
    } else if (matches.length === 1) {
      columns.set(field, positions.get(matches[0])!);
    }
  }
  for (const field of requiredColumns) {
    if (!columns.has(field) && !accepted[field].every(alias => positions.has(alias))) {
      const [english, arabic] = accepted[field];
      block('missing-header', english, 'Use exactly one supported header for this field. Accepted headings are “' + english + '” and “' + arabic + '”.');
    }
  }
  if (counts.BLOCKER > 0) return scan;

  scan.header = header;
  scan.priceColumn = columns.get('price')!;
  const bySupplier = new Map<string, CatalogRow[]>();
  for (let index = 1; index < records.length; index++) {
    const record = records[index];
    const row = scanRecord(record, header, columns, preset, sourceRole === 'current', add, edits?.get(record.line));
    scan.rows.push(row);
    for (const [key, groups] of [[row.sku, bySku], [row.supplierSku, bySupplier]] as const) {
      if (!key.trim() || !row.validRecord) continue;
      const group = groups.get(key);
      if (group) group.push(row);
      else groups.set(key, [row]);
    }
  }
  for (const group of bySku.values()) {
    if (group.length < 2) continue;
    for (const row of group) add({ severity: 'BLOCKER', code: 'duplicate-sku', column: header.cells[columns.get('sku')!],
      message: 'This exact SKU appears on more than one record. Verify which SKU belongs to each product or variant.', before: row.sku }, row);
  }
  for (const group of bySupplier.values()) {
    if (!group.some(row => row.variation !== group[0].variation)) continue;
    for (const row of group) add({ severity: 'REVIEW_REQUIRED', code: 'supplier-variant-conflict', column: header.cells[columns.get('supplierSku')!],
      message: 'The same supplier SKU is used for different variant, size or weight values. Confirm the original supplier records.', before: row.supplierSku }, row);
  }
  return scan;
}
