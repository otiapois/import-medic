import { sha256 } from '../audit/custody';
import { decodeCsv, parseCsv, serializeCsvRecords, type CsvRecord } from '../csv';
import { maxEvidenceSourceBytes, readEvidenceCsv, type TableIssue } from '../csv-evidence';
import { guardSpreadsheetCell } from '../formula-guard';
import { menaCatalogHeaders } from '../mena-catalog/source';
import { shopifyAliases } from '../profiles/shopify-products';
import { canonicalHeader } from '../table';

export const maxAltTextSourceBytes = maxEvidenceSourceBytes;
export const altTextPlatforms = ['shopify', 'salla', 'zid', 'woocommerce'] as const;
export const altTextLanguages = ['en', 'ar'] as const;
export const altTextFilenames = { import: 'alt-text-import.csv', rollback: 'alt-text-rollback.csv', audit: 'alt-text-audit.json' } as const;

export type AltTextPlatform = typeof altTextPlatforms[number];
export type AltTextLanguage = typeof altTextLanguages[number];
export interface AltTextSource { filename: string; bytes: Uint8Array }
export interface AltTextOptions { platform: AltTextPlatform; language?: AltTextLanguage; altColumn?: string }
export type AltTextIssueCode = TableIssue['code'] | 'source-format' | 'missing-catalog-column' | 'ambiguous-catalog-column' |
  'unsupported-alt-column' | 'invalid-alt-column' | 'missing-alt' | 'alt-too-long' | 'meta-too-long' |
  'invalid-image-url' | 'non-https-image-url' | 'whitespace-image-url' | 'ambiguous-image-list' | 'orphan-alt' |
  'missing-handle' | 'duplicate-handle' | 'missing-product-identity' | 'missing-proposal-title' | 'unsafe-source-cell' | 'export-verification';

export interface AltTextIssue extends Omit<TableIssue, 'code'> {
  code: AltTextIssueCode;
  severity: 'warning' | 'blocking';
  relatedLines: number[];
}

export interface AltTextProposal { line: number; column: string; before: string; en: string; ar: string; after: string }

export interface AltTextResult {
  status: 'ready' | 'no-changes' | 'blocked';
  platform: AltTextPlatform;
  language: AltTextLanguage;
  headers: string[];
  altColumn: string | null;
  issues: AltTextIssue[];
  proposals: AltTextProposal[];
  summary: { rows: number; images: number; proposals: number; warnings: number; blockers: number };
  importCsv: Uint8Array | null;
  rollbackCsv: Uint8Array | null;
}

type AddIssue = (severity: AltTextIssue['severity'], code: AltTextIssueCode, message: string,
  line?: number | null, column?: string | null, value?: string | null, relatedLines?: number[]) => void;

const utf8 = new TextEncoder();
const bom = utf8.encode('\uFEFF');
const maxAltLength = 125;
const maxMetaLength = 160;
const commonAlt = ['Image Alt Text', 'Image Description', 'Image Descriptions', 'وصف الصورة', 'وصف الصور'];
const commonMeta = ['SEO Description', 'Meta Description', 'وصف الميتا', 'وصف SEO', 'وصف محركات البحث'];
const wooMeta = ['Meta: _yoast_wpseo_metadesc', 'Meta: rank_math_description'];
const titleHeader = 'Title';
const handleHeader = 'Handle';
const imageHeader = 'Image Src';
const altHeader = 'Image Alt Text';
const lowerHeader = (header: string): string => header.trim().toLowerCase();
const textLength = (value: string): number => Array.from(value).length;
const plainDescriptionPart = (value: string): string => value.replace(/[\p{Cc}\u200b-\u200f\u202a-\u202e\u2060-\u206f]/gu, ' ')
  .replace(/\s+/gu, ' ').trim();

function isImageAltHeader(header: string): boolean {
  const words = header.normalize('NFKC').replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
    .toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  return /(?:^| )(?:(?:image|photo|picture)s? (?:alt(?: text)?|alternative text|descriptions?)|وصف (?:الصورة|الصور)|(?:النص البديل|نص بديل) (?:للصورة|للصور))$/u.test(words);
}

function resolveColumns(platform: AltTextPlatform, header: CsvRecord, explicitAlt: string | undefined, add: AddIssue) {
  const names = header.cells;
  const find = (aliases: readonly string[], label: string, required = false) => {
    const accepted = new Set(aliases.map(lowerHeader));
    const indices = names.flatMap((name, index) => accepted.has(lowerHeader(name)) ? [index] : []);
    if (indices.length > 1) {
      add('blocking', 'ambiguous-catalog-column', 'Use one source column for this field.', header.line, label, indices.map(index => names[index]).join(', '));
    } else if (required && !indices.length) {
      add('blocking', 'missing-catalog-column', 'Provide this catalog field from the source export.', header.line, label);
    }
    return indices.length === 1 ? indices[0] : -1;
  };
  const shopify = (field: string, required = false) => find([field, ...names.filter(name => canonicalHeader(name, shopifyAliases) === field)], field, required);
  const mena = platform === 'salla' ? menaCatalogHeaders['salla-v1'] : platform === 'zid' ? menaCatalogHeaders['zid-v1'] : null;
  const handle = platform === 'shopify' ? shopify(handleHeader, true) : find(['Handle', 'URL Handle', 'Slug', 'معرف الرابط'], handleHeader);
  const title = platform === 'shopify' ? shopify(titleHeader, true) : find(mena?.name ?? ['Name', 'Product Name'], titleHeader, true);
  const image = platform === 'shopify' ? shopify(imageHeader, true) : find(mena?.images ?? ['Images'], 'Images', true);
  const sku = platform === 'shopify' ? shopify('Variant SKU') : find(mena?.sku ?? ['SKU'], 'SKU');
  const vendor = platform === 'shopify' ? shopify('Vendor') : find(['Vendor', 'Brand', 'Brands', 'العلامة التجارية', 'المورد'], 'Vendor');
  const variant = platform === 'shopify' ? ['Option1 Value', 'Option2 Value', 'Option3 Value'].map(name => shopify(name)) : mena ?
    [find(mena.variant, 'Variant'), find(mena.size, 'Size'), find(mena.weight, 'Weight')] :
    [find(['Attribute 1 value(s)'], 'Attribute 1 value(s)'), find(['Attribute 2 value(s)'], 'Attribute 2 value(s)'),
      find(['Attribute 3 value(s)'], 'Attribute 3 value(s)')];
  const id = platform === 'woocommerce' ? find(['ID'], 'ID') : -1;
  const position = platform === 'shopify' ? shopify('Image Position') : -1;
  const variantImage = platform === 'shopify' ? shopify('Variant Image') : -1;
  const metaNames = new Set((platform === 'woocommerce' ? [...commonMeta, ...wooMeta] : commonMeta).map(lowerHeader));
  const meta = names.flatMap((name, index) => metaNames.has(lowerHeader(name)) ? [index] : []);
  let alt: number;
  if (explicitAlt === undefined) {
    alt = platform === 'shopify' ? shopify(altHeader) : find(commonAlt, altHeader);
    if (alt < 0) add('blocking', 'unsupported-alt-column', 'Supply a source with an existing image alt-text field.', header.line, altHeader);
  } else {
    alt = names.indexOf(explicitAlt);
    const supported = platform === 'shopify' ? canonicalHeader(explicitAlt, shopifyAliases) === altHeader : isImageAltHeader(explicitAlt);
    if (alt < 0 || !supported) {
      add('blocking', 'invalid-alt-column', 'Choose an exact source header supported as image alt text or image description.', header.line, explicitAlt);
      alt = -1;
    }
  }
  return { handle, title, image, sku, vendor, variant, id, position, variantImage, meta, alt };
}

function readImageUrls(platform: AltTextPlatform, raw: string, line: number, column: string, add: AddIssue): string[] {
  if (raw === '') return [];
  const urls = platform === 'shopify' ? [raw] : raw.split(/,[ ]*/, 251);
  if (urls.length > 250) {
    add('blocking', 'ambiguous-image-list', 'Use at most 250 image URLs in one CSV cell.', line, column, raw);
    return [];
  }
  for (const value of urls) {
    if (/[\s\p{Cc}\u200b-\u200f\u202a-\u202e\u2060-\u206f]/u.test(value)) {
      add('blocking', 'whitespace-image-url', 'Use an image URL with no raw whitespace or invisible control characters.', line, column, value);
      continue;
    }
    let url: URL | null = null;
    try { if (/^[a-z][a-z\d+.-]*:\/\/[^/?#]/i.test(value)) url = new URL(value); } catch { /* Invalid URL. */ }
    if (!url || url.hostname.replace(/\.$/, '').split('.').includes('') || url.username || url.password ||
      /[\\<>"|]/u.test(value) || /%(?![\da-f]{2})/i.test(value)) {
      add('blocking', 'invalid-image-url', 'Use a complete image URL without credentials or malformed characters.', line, column, value);
    } else if (url.protocol !== 'https:') {
      add('blocking', 'non-https-image-url', 'Use an HTTPS image URL.', line, column, value);
    }
  }
  return urls;
}

interface ProductGroup {
  handle: string;
  line: number;
  title: string;
  vendor: string;
  variants: Map<string, number>;
  imagePositions: Map<string, number>;
  images: Map<string, { line: number; positioned: boolean }>;
}

function noteDuplicateIdentity(group: ProductGroup, identities: Map<string, number>, value: string, line: number,
  column: string, add: AddIssue): void {
  if (value === '') return;
  const first = identities.get(value);
  if (first !== undefined) {
    add('blocking', 'duplicate-handle', 'This product handle repeats the same variant or image identity.', line, column, group.handle, [first, line]);
  } else identities.set(value, line);
}

function groupRow(platform: AltTextPlatform, groups: Map<string, ProductGroup>, handle: string, priorHandle: string,
  row: { line: number; title: string; vendor: string; sku: string; variant: string[]; urls: string[]; position: string },
  column: string, add: AddIssue): ProductGroup | undefined {
  const { line, title, vendor, sku, variant, urls, position } = row;
  if (handle.trim() === '') {
    if (platform === 'shopify') add('blocking', 'missing-handle', 'Repeat the exact product handle on each Shopify row.', line, column, handle);
    return undefined;
  }
  const handleKey = handle.normalize('NFC').trim().toLowerCase();
  let group = groups.get(handleKey);
  if (group === undefined) {
    if (platform === 'shopify' && title.trim() === '') {
      add('blocking', 'missing-proposal-title', 'Give the first row of each Shopify product group its original title.', line, titleHeader, title);
    }
    group = { handle, line, title, vendor, variants: new Map(), imagePositions: new Map(), images: new Map() };
    groups.set(handleKey, group);
  } else {
    const conflictingGroup = handle !== group.handle || (platform === 'shopify' && handle !== priorHandle) ||
      (title.trim() !== '' && group.title.trim() !== '' && title !== group.title) ||
      (vendor.trim() !== '' && group.vendor.trim() !== '' && vendor !== group.vendor) ||
      (sku === '' && !variant.some(Boolean) && urls.length === 0);
    if (conflictingGroup) {
      add('blocking', 'duplicate-handle', 'This handle has disconnected or conflicting product records.', line, column, handle, [group.line, line]);
    }
    if (group.title.trim() === '' && title.trim() !== '') group.title = title;
    if (group.vendor.trim() === '' && vendor.trim() !== '') group.vendor = vendor;
  }
  const hasOptions = variant.some(Boolean);
  if (platform === 'shopify') {
    if (hasOptions) noteDuplicateIdentity(group, group.variants, 'options:' + JSON.stringify(variant), line, column, add);
    if (sku !== '') noteDuplicateIdentity(group, group.variants, 'sku:' + sku, line, column, add);
    if (urls.length && position !== '') {
      const positionKey = /^\d+$/.test(position) ? position.replace(/^0+(?=\d)/, '') : position;
      noteDuplicateIdentity(group, group.imagePositions, positionKey, line, column, add);
    }
    for (const url of urls) {
      const priorImage = group.images.get(url);
      if (priorImage && (!priorImage.positioned || position === '')) {
        add('blocking', 'duplicate-handle', 'Repeated product images need distinct source positions.', line, column, handle, [priorImage.line, line]);
      } else if (!priorImage) group.images.set(url, { line, positioned: position !== '' });
    }
  } else {
    const identity = JSON.stringify([sku, variant, urls]);
    noteDuplicateIdentity(group, group.variants, identity, line, column, add);
  }
  return group;
}

function proposalText(title: string, variant: string[], vendor: string, language: AltTextLanguage, position: number | null): string {
  const clean = (value: string) => plainDescriptionPart(position === null ? value : value.replace(/[,،]/gu, ' '));
  const descriptors = variant.map(clean).filter(value => value !== '' && value.toLowerCase() !== 'default title');
  const maker = clean(vendor);
  const name = clean(title);
  const base = [name, ...descriptors].join(' — ') + (maker ? (language === 'en' ? ' by ' : ' من ') + maker : '');
  const suffix = position === null ? '' : (language === 'en' ? ` — image ${position}` : ` — الصورة ${position}`);
  const guarded = guardSpreadsheetCell(base + suffix);
  const safeBase = guarded === base + suffix ? base : "'" + base;
  return Array.from(safeBase).slice(0, maxAltLength - textLength(suffix)).join('').trimEnd() + suffix;
}

function verifyNativeRows(bytes: Uint8Array, expected: readonly (readonly string[])[]): boolean {
  const checked = parseCsv(decodeCsv(bytes).text).records;
  return checked.length === expected.length && checked.every(({ cells, parseError }, index) =>
    !parseError && cells.length === expected[index].length && cells.every((value, column) => value === expected[index][column]));
}

export function auditAltText(source: AltTextSource, { platform, language = 'en', altColumn }: AltTextOptions): AltTextResult {
  const result: AltTextResult = { status: 'blocked', platform, language, headers: [], altColumn: null, issues: [], proposals: [],
    summary: { rows: 0, images: 0, proposals: 0, warnings: 0, blockers: 0 }, importCsv: null, rollbackCsv: null };
  const add: AddIssue = (severity, code, message, line = null, column = null, value = null, relatedLines = []) => {
    result.issues.push({ severity, code, line, column, value, relatedLines, message });
    result.summary[severity === 'warning' ? 'warnings' : 'blockers']++;
  };
  if (!/\.csv$/i.test(source.filename)) {
    add('blocking', 'source-format', 'Use a product CSV source file.');
    return result;
  }
  const { header, rows, records } = readEvidenceCsv(source.bytes, ({ code, message, line, column, value }) => add('blocking', code, message, line, column, value));
  result.summary.rows = rows.length;
  result.headers = header?.cells ?? [];
  if (!header || result.summary.blockers) return result;
  const fields = resolveColumns(platform, header, altColumn, add);
  result.altColumn = header.cells[fields.alt] ?? null;
  const groups = new Map<string, ProductGroup>();
  const edits = new Map<number, string>();
  let previousHandle = '';

  for (const record of [header, ...rows]) {
    for (const [index, value] of record.cells.entries()) {
      if (guardSpreadsheetCell(value) !== value) {
        add('blocking', 'unsafe-source-cell', 'Resolve spreadsheet-formula risk in the original catalog before exporting an exact native pair.',
          record.line, header.cells[index], value);
      }
    }
  }

  for (const { line, cells } of rows) {
    const get = (index: number) => cells[index] ?? '';
    const handle = get(fields.handle);
    const title = get(fields.title);
    const vendor = get(fields.vendor);
    const sku = get(fields.sku);
    const variant = fields.variant.map(get);
    const position = get(fields.position);
    const rawImage = get(fields.image);
    const urls = readImageUrls(platform, rawImage, line, header.cells[fields.image], add);
    const variantUrls = readImageUrls('shopify', get(fields.variantImage), line, header.cells[fields.variantImage], add);
    result.summary.images += urls.length + variantUrls.length;
    const group = groupRow(platform, groups, handle, previousHandle, { line, title, vendor, sku, variant, urls, position },
      header.cells[fields.handle] ?? handleHeader, add);
    previousHandle = handle;
    for (const index of fields.meta) {
      const meta = get(index);
      if (textLength(meta) > maxMetaLength) add('warning', 'meta-too-long', 'Review the meta description over 160 characters.', line, header.cells[index], meta);
    }
    if (fields.alt === -1) continue;
    const column = header.cells[fields.alt];
    const before = get(fields.alt);
    if (urls.length === 0) {
      if (textLength(before) > maxAltLength) add('warning', 'alt-too-long', 'Review image alt text over 125 characters.', line, column, before);
      if (before.trim() !== '') add('warning', 'orphan-alt', 'Check this alt text against its product image URL.', line, column, before);
      continue;
    }
    const slots = platform === 'salla' && urls.length > 1 ? (before.trim() === '' ? Array<string>(urls.length).fill('') : before.split(',')) : [before];
    if (slots.length !== urls.length) {
      add('blocking', 'ambiguous-image-list', 'Match one description to each image using a verified source layout.', line, column, before);
      continue;
    }
    if (slots.some(slot => textLength(slot) > maxAltLength)) add('warning', 'alt-too-long', 'Review image alt text over 125 characters.', line, column, before);
    if (slots.every(slot => slot.trim() !== '')) continue;
    add('warning', 'missing-alt', 'Review the proposed text for each blank image description.', line, column, before);
    if (handle.trim() === '' && sku.trim() === '' && get(fields.id).trim() === '') {
      add('blocking', 'missing-product-identity', 'Supply the source product handle, SKU or ID before exporting.', line, column);
      continue;
    }
    const productTitle = title.trim() === '' ? group?.title ?? '' : title;
    const productVendor = vendor.trim() === '' ? group?.vendor ?? '' : vendor;
    if (plainDescriptionPart(slots.length > 1 ? productTitle.replace(/[,،]/gu, ' ') : productTitle) === '') {
      add('blocking', 'missing-proposal-title', 'Supply the product title for a grounded alt-text proposal.', line, header.cells[fields.title] ?? titleHeader);
      continue;
    }
    const option = (locale: AltTextLanguage) => slots.map((slot, index) => slot.trim() === '' ?
      proposalText(productTitle, variant, productVendor, locale, slots.length > 1 ? index + 1 : null) : slot).join(',');
    const en = option('en');
    const ar = option('ar');
    const after = language === 'ar' ? ar : en;
    if (after === before || after.trim() === '') {
      add('blocking', 'missing-proposal-title', 'Supply readable product text for the image description.', line, header.cells[fields.title] ?? titleHeader);
      continue;
    }
    if (guardSpreadsheetCell(after) !== after) {
      add('blocking', 'unsafe-source-cell', 'Resolve an unsafe first description before exporting the image list.', line, column, before);
      continue;
    }
    result.proposals.push({ line, column, before, en, ar, after });
    edits.set(line, after);
  }
  result.summary.proposals = result.proposals.length;
  if (result.summary.blockers) return result;
  if (!edits.size) {
    result.status = 'no-changes';
    return result;
  }
  const original = records.map(({ cells }) => cells);
  const updated = records.map(({ line, cells }) => {
    const change = edits.get(line);
    if (change === undefined) return cells;
    const changed = [...cells];
    changed[fields.alt] = change;
    return changed;
  });
  const format = platform === 'shopify' ? 'shopify-products' : platform;
  const lastBlankRecord = records.at(-1)?.raw === '' ? (platform === 'shopify' ? '\n' : '\r\n') : '';
  const imported = utf8.encode('\uFEFF' + serializeCsvRecords(updated, format) + lastBlankRecord);
  const hasBom = bom.every((value, index) => source.bytes[index] === value);
  const rollback = new Uint8Array(source.bytes.length + (hasBom ? 0 : bom.length));
  if (!hasBom) rollback.set(bom);
  rollback.set(source.bytes, hasBom ? 0 : bom.length);
  if (!verifyNativeRows(imported, updated) || !verifyNativeRows(rollback, original)) {
    add('blocking', 'export-verification', 'The paired CSVs could not preserve the exact source rows.');
    return result;
  }
  result.importCsv = imported;
  result.rollbackCsv = rollback;
  result.status = 'ready';
  return result;
}

export async function createAltTextAudit(source: AltTextSource, result: AltTextResult): Promise<string> {
  const { importCsv, rollbackCsv, ...report } = result;
  const input = { filename: source.filename, sha256: await sha256(source.bytes) };
  const outputs = importCsv === null || rollbackCsv === null ? [] : await Promise.all([
    { filename: altTextFilenames.import, bytes: importCsv }, { filename: altTextFilenames.rollback, bytes: rollbackCsv },
  ].map(async ({ filename, bytes }) => ({ filename, sha256: await sha256(bytes) })));
  return JSON.stringify({ version: 1, ...report, custody: { inputs: [input], outputs } }, null, 2) + '\n';
}
