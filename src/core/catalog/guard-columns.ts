export type CatalogGuardPlatform = 'shopify-products' | 'woocommerce-products' | 'salla-v1' | 'zid-v1' | 'generic-csv';

export interface CatalogGuardRow {
  line: number;
  cells: readonly string[];
}

export interface CatalogGuardInput {
  headers: readonly string[];
  rows: readonly CatalogGuardRow[];
  platform?: CatalogGuardPlatform;
}

export function catalogHeaderKey(header: string): string {
  return header.normalize('NFKC').toLowerCase().replace(/[-_]+/g, ' ').trim().replace(/\s+/g, ' ');
}

export function shopifyVariantOption(value: string): string {
  const option = value.trim().replace(/\s+/gu, ' ').toLowerCase();
  return option === 'default title' ? '' : option;
}

const moneyAliases = {
  price: ['variant price', 'price', 'selling price', 'product price', 'unit price', 'سعر البيع', 'السعر', 'سعر المنتج', 'سعر الوحدة', '售价', '价格', '销售价', '单价'],
  regular: ['regular price', 'regular selling price', 'السعر العادي', 'السعر الأساسي', '常规价格', '正常价'],
  sale: ['sale price', 'discounted price', 'special price', 'السعر المخفض', 'السعر المخفّض', 'السعر بعد الخصم', 'سعر التخفيض', '促销价', '折扣价'],
  compareAt: ['variant compare at price', 'compare at price', 'compare at', 'original price', 'list price', 'السعر قبل الخصم', 'سعر المقارنة', '原价', '划线价', '市场价'],
  cost: ['cost per item', 'cost', 'unit cost', 'cost price', 'product cost', 'التكلفة', 'تكلفة المنتج', 'تكلفة الوحدة', 'سعر التكلفة', '成本', '成本价', '采购价', '单件成本'],
} as const;

type MoneyRole = keyof typeof moneyAliases;
const moneyHeaders = new Set<string>(Object.values(moneyAliases).flat());

export function isCatalogMoneyHeader(header: string): boolean {
  const key = catalogHeaderKey(header);
  return moneyHeaders.has(key) || /^(?:price|compare at price)\s*\/\s*\S/u.test(key);
}

export function findCatalogMoneyColumn(headers: readonly string[], role: MoneyRole): number | undefined {
  const names: readonly string[] = moneyAliases[role];
  let match: number | undefined;
  for (const [index, header] of headers.entries()) {
    if (!names.includes(catalogHeaderKey(header))) continue;
    if (match !== undefined) return undefined;
    match = index;
  }
  return match;
}
