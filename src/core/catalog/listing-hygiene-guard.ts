import { menaCatalogHeaders } from '../mena-catalog/source';
import { isBarcodeHeader, isCatalogSkuHeader } from './barcode-guard';
import { catalogHeaderKey, isCatalogMoneyHeader, type CatalogGuardInput, type CatalogGuardRow } from './guard-columns';

export interface ListingHygieneIssue {
  code: 'unsafe-description-markup' | 'invalid-listing-slug' | 'seo-title-too-long' | 'seo-description-too-long' | 'listing-reference-conflict';
  rowNumber: number;
  column: string;
  rawValue: string;
  limit?: number;
  relatedRow?: number;
}

export interface ListingHygieneFix {
  code: 'listing-hidden-characters' | 'listing-whitespace';
  rowNumber: number;
  column: string;
  before: string;
  after: string;
}

const titleHeaders = new Set([
  ...Object.values(menaCatalogHeaders).flatMap(({ name }) => name.map(catalogHeaderKey)),
  'title', 'product title', 'item name', '商品名称', '产品名称', '品名', 'عنوان المنتج',
]);
const tagHeaders = new Set(['tags', 'product tags', 'vendor tags', '标签', '商品标签', 'الوسوم', 'وسوم', 'وسوم المنتج']);
const handleHeaders = new Set(['handle', 'url handle', 'product handle', 'shopify handle', '链接别名', 'معرف الرابط']);
const slugHeaders = new Set(['slug', 'product slug', 'url slug']);
const bodyHeaders = new Set([
  'body (html)', 'body html', 'description (html)', 'description html', 'html description',
  'product description', 'product description (html)', 'product short description', '商品描述', '产品描述', 'وصف المنتج',
]);
const contextualBodyHeaders = new Set(['description', 'short description', '描述', '简短描述', 'الوصف', 'الوصف المختصر']);
const seoTitleHeaders = new Set(['seo title', '标题 (seo)', 'seo标题', 'seo 标题', 'عنوان seo', 'عنوان محركات البحث']);
const seoDescriptionHeaders = new Set([
  'seo description', '描述 (seo)', 'seo描述', 'seo 描述', 'وصف seo', 'وصف محركات البحث',
]);
const parentSkuHeaders = new Set([
  'parent sku', 'parent product sku', 'رمز المنتج الأب', 'رمز المنتج الأب (sku)', 'رمز المنتج الرئيسي',
  'رمز المنتج الرئيسي (sku)', 'رمز المخزون الأب', 'رمز المخزون الأب (sku)', '父级sku', '父商品编码',
]);
const wooListReferenceHeaders = new Set(['grouped products', 'upsells', 'cross sells']);
const bigCommerceSkuHeaders = new Set(['product code/sku', 'product sku']);
const supplierSkuHeaders = new Set(['vendor sku', 'supplier sku', 'رمز المورد', '供应商sku']);

export function isListingIdentityHeader(header: string): boolean {
  const key = catalogHeaderKey(header);
  return key === 'product id' || handleHeaders.has(key) || slugHeaders.has(key) ||
    (key !== 'title' && titleHeaders.has(key)) || isCatalogSkuHeader(header) || isBarcodeHeader(header) ||
    bodyHeaders.has(key) || seoTitleHeaders.has(key) || seoDescriptionHeaders.has(key);
}

const hiddenCharacters = /[\u200b-\u200d\ufeff\u202a-\u202e\u2066-\u2069]/gu;
const invalidSlug = /[\p{White_Space}?&#%/]/u;
// Scan raw text only. These token boundaries avoid treating lookalike tag or attribute names as markers.
const unsafeTag = /<\/?[\t\n\f\r ]*(?:script|iframe)(?=[\t\n\f\r />]|$)/i;
const unsafeAttribute = /(?<![\p{L}\p{N}_:-])on(?:error|load)[\t\n\f\r ]*=/iu;
const unsafeUri = /(?<![\p{L}\p{N}_+.-])javascript[\t\n\f\r ]*:/iu;

function collapseWhitespace(value: string): string {
  // Keep one intentional line break inside a quoted title or tag cell.
  return value.replace(/\p{White_Space}+/gu, (run: string, index: number) =>
    index === 0 || index + run.length === value.length ? '' : /\r\n|[\r\n\u2028\u2029]/u.exec(run)?.[0] ?? ' ');
}

function exceedsCharacters(value: string, limit: number): boolean {
  if (value.length <= limit) return false;
  let count = 0;
  for (const _ of value) if (++count > limit) return true;
  return false;
}

type ListingRole = 'sku' | 'handle' | 'slug' | 'title' | 'tags' | 'money' | 'barcode' | 'body' | 'seo-title' | 'seo-description';

interface ProposedFix {
  index: number;
  role: ListingRole;
  fix: ListingHygieneFix;
}

interface IdentityChange {
  rowNumber: number;
  before: string;
  relatedRow?: number;
}

function protectIdentities(
  rows: readonly CatalogGuardRow[], destinations: ReadonlyMap<number, Map<string, IdentityChange>>,
  bigRuleType: number, bigRuleSku: number,
): void {
  for (const row of rows) {
    for (const [index, byValue] of destinations) {
      const before = row.cells[index];
      if (!before || (index === bigRuleSku && row.cells[bigRuleType] === 'Rule')) continue;
      const change = byValue.get(before.replace(hiddenCharacters, ''));
      if (change && change.before !== before) change.relatedRow ??= row.line;
    }
  }
}

function protectSkuReferences(
  rows: readonly CatalogGuardRow[], references: ReadonlyMap<number, 'single' | 'list' | 'rule'>,
  affected: ReadonlyMap<string, { rowNumber: number; relatedRow?: number }>,
  headers: readonly string[], woo: boolean, bigRuleType: number, issues: ListingHygieneIssue[],
): void {
  if (!affected.size) return;
  for (const row of rows) {
    for (const [index, kind] of references) {
      const rawValue = row.cells[index];
      if (!rawValue || (kind === 'rule' && row.cells[bigRuleType] !== 'Rule')) continue;
      const tokens = kind === 'list' ? (rawValue.match(/(?:\\,|[^,])+/g) ?? []).map(token => token.replace(/\\,/g, ','))
        : [rawValue];
      let relatedRow: number | undefined;
      for (const token of tokens) {
        const trimmed = kind === 'list' ? token.trim() : token;
        if (woo && trimmed.startsWith('id:')) continue;
        for (const key of trimmed === token ? [token] : [token, trimmed]) {
          const change = affected.get(key);
          if (!change) continue;
          change.relatedRow ??= row.line;
          relatedRow ??= change.rowNumber;
        }
      }
      if (relatedRow !== undefined) issues.push({ code: 'listing-reference-conflict', rowNumber: row.line,
        column: headers[index], rawValue, relatedRow });
    }
  }
}

export function auditListingHygiene({ headers, rows, platform }: CatalogGuardInput): {
  rows: readonly CatalogGuardRow[];
  fixes: ListingHygieneFix[];
  issues: ListingHygieneIssue[];
} {
  const keys = headers.map(catalogHeaderKey);
  const knownCatalog = platform !== undefined && platform !== 'generic-csv';
  const woo = platform === 'woocommerce-products' || (!knownCatalog && keys.includes('type') &&
    (keys.includes('name') || keys.includes('parent')) && (keys.includes('sku') || keys.includes('id')));
  const bigRuleType = !knownCatalog && keys.includes('product id') ? keys.indexOf('item type') : -1;
  const bigRuleSku = bigRuleType < 0 ? -1 : keys.findIndex(key => bigCommerceSkuHeaders.has(key));
  const catalogBody = knownCatalog || woo || bigRuleSku >= 0 || keys.some(key => handleHeaders.has(key) ||
    slugHeaders.has(key) || (key !== 'title' && titleHeaders.has(key))) ||
    (keys.some(isCatalogSkuHeader) && keys.includes('title'));
  const hasNativeParent = woo || (!knownCatalog && keys.includes('sku'));

  const references = new Map<number, 'single' | 'list' | 'rule'>();
  const targetSkuColumns = new Set<number>();
  const columns = headers.flatMap((column, index) => {
    const key = keys[index];
    if (index === bigRuleSku) references.set(index, 'rule');
    if (parentSkuHeaders.has(key) || (hasNativeParent && key === 'parent')) references.set(index, 'single');
    if (woo && wooListReferenceHeaders.has(key)) references.set(index, 'list');
    let role: ListingRole;
    if (isCatalogSkuHeader(key)) {
      role = 'sku';
      if (woo ? key === 'sku' : !supplierSkuHeaders.has(key)) targetSkuColumns.add(index);
    } else if (handleHeaders.has(key)) role = 'handle';
    else if (slugHeaders.has(key)) role = 'slug';
    else if (titleHeaders.has(key) || (woo && key === 'name')) role = 'title';
    else if (tagHeaders.has(key)) role = 'tags';
    else if (isCatalogMoneyHeader(key)) role = 'money';
    else if (isBarcodeHeader(key)) role = 'barcode';
    else if (bodyHeaders.has(key) || (catalogBody && contextualBodyHeaders.has(key))) role = 'body';
    else if (seoTitleHeaders.has(key)) role = 'seo-title';
    else if (seoDescriptionHeaders.has(key)) role = 'seo-description';
    else return [];
    return [{ index, role, column }];
  });

  const issues: ListingHygieneIssue[] = [];
  const fixes: ListingHygieneFix[] = [];
  if (!columns.length) return { rows, issues, fixes };

  const proposals = new Map<number, ProposedFix[]>();
  const destinations = new Map<number, Map<string, IdentityChange>>();
  const affectedSkus = new Map<string, { rowNumber: number; relatedRow?: number }>();
  for (const [rowIndex, row] of rows.entries()) {
    for (const { index, role, column } of columns) {
      const before = row.cells[index];
      if (!before || (index === bigRuleSku && row.cells[bigRuleType] === 'Rule')) continue;
      const rowNumber = row.line;
      if (role === 'body') {
        if (unsafeTag.test(before) || unsafeAttribute.test(before) || unsafeUri.test(before)) {
          issues.push({ code: 'unsafe-description-markup', rowNumber, column, rawValue: before });
        }
        continue;
      }
      if (role === 'seo-title' || role === 'seo-description') {
        const limit = role === 'seo-title' ? 70 : 320;
        if (exceedsCharacters(before, limit)) issues.push({ code: role === 'seo-title' ? 'seo-title-too-long' : 'seo-description-too-long',
          rowNumber, column, rawValue: before, limit });
        continue;
      }
      if ((role === 'handle' || role === 'slug') && invalidSlug.test(before)) {
        issues.push({ code: 'invalid-listing-slug', rowNumber, column, rawValue: before });
        continue;
      }
      if (role === 'slug') continue;

      const stripped = role === 'tags' ? before : before.replace(hiddenCharacters, '');
      const after = role === 'title' ? collapseWhitespace(stripped) : role === 'tags'
        ? before.split(',').map(collapseWhitespace).join(',') : stripped;
      if (after === before) continue;
      const code = stripped === before ? 'listing-whitespace' : 'listing-hidden-characters';
      const fix = { code, rowNumber, column, before, after } satisfies ListingHygieneFix;
      const rowProposals = proposals.get(rowIndex);
      if (rowProposals) rowProposals.push({ index, role, fix });
      else proposals.set(rowIndex, [{ index, role, fix }]);
      if ((role === 'sku' || role === 'handle') && after) {
        let byValue = destinations.get(index);
        if (!byValue) destinations.set(index, byValue = new Map());
        if (!byValue.has(after)) byValue.set(after, { rowNumber, before });
      }
      if (references.size && targetSkuColumns.has(index)) {
        if (!affectedSkus.has(before)) affectedSkus.set(before, { rowNumber });
        if (after && !affectedSkus.has(after)) affectedSkus.set(after, { rowNumber });
      }
    }
  }
  if (destinations.size) protectIdentities(rows, destinations, bigRuleType, bigRuleSku);
  protectSkuReferences(rows, references, affectedSkus, headers, woo, bigRuleType, issues);

  let revised: CatalogGuardRow[] | undefined;
  for (const [rowIndex, rowProposals] of proposals) {
    const row = rows[rowIndex];
    let cells: string[] | undefined;
    for (const { index, role, fix } of rowProposals) {
      const { rowNumber, column, before, after } = fix;
      const identity = role === 'sku' || role === 'handle';
      const destination = destinations.get(index)?.get(after);
      const referenceRow = targetSkuColumns.has(index)
        ? affectedSkus.get(before)?.relatedRow ?? affectedSkus.get(after)?.relatedRow : undefined;
      const conflictRow = destination && (destination.before === before ? destination.relatedRow : destination.rowNumber);
      const relatedRow = referenceRow ?? conflictRow;
      if (identity && (!after.trim() || relatedRow !== undefined)) {
        issues.push({ code: 'listing-reference-conflict', rowNumber, column, rawValue: before,
          ...(relatedRow !== undefined ? { relatedRow } : {}) });
        continue;
      }
      (cells ??= row.cells.slice())[index] = after;
      fixes.push(fix);
    }
    if (cells) (revised ??= rows.slice())[rowIndex] = { ...row, cells };
  }
  issues.sort((first, second) => first.rowNumber - second.rowNumber);
  return { rows: revised ?? rows, issues, fixes };
}
