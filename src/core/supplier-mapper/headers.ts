import { menaCatalogHeaders } from '../mena-catalog/source';
import { shopifyAliases } from '../profiles/shopify-products';

export const supplierMapperTargets = ['salla-v1', 'zid-v1', 'shopify-products'] as const;
export type SupplierMapperTarget = typeof supplierMapperTargets[number];

const supplierAliases = {
  sku: ['货号', 'SKU编码', '商品编码', '产品编号', '货品编码', 'رمز المنتج', 'رمز المنتج (SKU)', 'رمز المخزون', 'رمز المخزون (SKU)', 'Item Code', 'Vendor SKU', 'SKU', 'Item Number', 'Product Code'],
  name: ['品名', '商品名称', '产品名称', '名称', 'اسم المنتج', 'اسم المنتج بالعربي', 'Product Name', 'Arabic Name', 'Product Title', 'Item Name', 'Title'],
  price: ['单价', '成本价', '供货价', '工厂价', '价格', 'السعر', 'التكلفة', 'سعر الوحدة', 'Unit Price', 'Unit Cost', 'Cost', 'Price', 'Cost per item'],
  quantity: ['库存', '库存量', '数量', 'الكمية', 'المخزون', 'Qty', 'Quantity', 'Stock'],
  images: ['图片链接', '主图', '图片', '主图链接', 'الصور', 'صور المنتج', 'رابط الصورة', 'Images', 'Image URL', 'Image Link'],
  variant: ['规格', '变体', '款式', '选项', 'الخيار', 'الخيارات', 'Variant', 'Variants', 'Option', 'Options'],
  size: ['尺码', '尺寸', 'المقاس'],
  weight: ['重量', 'الوزن'],
  supplierSku: ['供应商货号', '供应商编码', 'رمز المورد', 'Supplier Product Code'],
  currency: ['币种', '货币', '结算币种', 'العملة', 'Cost Currency', 'Source Currency'],
  tags: ['标签', '商品标签', 'الوسوم', 'وسوم', 'Vendor Tags', 'Product Tags'],
  vendor: ['供应商', '供应商名称', '厂商', '品牌', 'المورد', 'اسم المورد', 'العلامة التجارية', 'Supplier', 'Supplier Name', 'Vendor Name', 'Brand'],
  handle: ['链接别名'],
  option1Name: [],
  option2Name: [],
  option2Value: [],
  option3Name: [],
  option3Value: [],
  inventoryTracker: [],
  description: ['商品描述', 'وصف المنتج'],
  barcode: ['条形码', 'الباركود'],
  productType: ['商品类型', 'نوع المنتج'],
  weightGrams: ['重量克', 'الوزن بالجرام'],
} as const;

export type SupplierMapperField = keyof typeof supplierAliases;
export interface SupplierMapperFieldOption {
  field: SupplierMapperField;
  targetHeader: string | null;
  required: boolean;
}

export interface SupplierMapperSuggestion {
  field: SupplierMapperField;
  targetHeader: string | null;
}

export interface SupplierMapperColumn {
  sourceIndex: number;
  sourceHeader: string;
  field: SupplierMapperField | null;
  targetHeader: string | null;
  confidence: 'exact' | 'alias' | 'unmapped';
  disposition: 'mapped' | 'unmapped' | 'ignored' | 'ambiguous';
  confirmed: boolean;
  suggestions: readonly SupplierMapperSuggestion[];
  nonemptyCount: number;
}

const shopifyHeaders = {
  handle: 'Handle',
  name: 'Title',
  description: 'Body (HTML)',
  vendor: 'Vendor',
  productType: 'Type',
  tags: 'Tags',
  option1Name: 'Option1 Name',
  variant: 'Option1 Value',
  option2Name: 'Option2 Name',
  option2Value: 'Option2 Value',
  option3Name: 'Option3 Name',
  option3Value: 'Option3 Value',
  sku: 'Variant SKU',
  weightGrams: 'Variant Grams',
  inventoryTracker: 'Variant Inventory Tracker',
  quantity: 'Variant Inventory Qty',
  price: 'Variant Price',
  barcode: 'Variant Barcode',
  images: 'Image Src',
  currency: null,
} as const satisfies Partial<Record<SupplierMapperField, string | null>>;

export const normalizeSupplierHeader = (header: string): string =>
  header.normalize('NFKC').toLowerCase().replace(/[\p{White_Space}\p{P}\p{Cf}\u0640\u064B-\u065F\u0670]+/gu, '');

const required = new Set<SupplierMapperField>(['name', 'price', 'sku']);
const profile = (fields: Partial<Record<SupplierMapperField, readonly string[] | null>>, aliases?: ReadonlyMap<string, string>) => {
  const options: SupplierMapperFieldOption[] = [];
  const native = new Map<string, SupplierMapperField>();
  const matches = new Map<string, Set<SupplierMapperField>>();
  const add = (header: string, field: SupplierMapperField) => {
    const key = normalizeSupplierHeader(header);
    const previous = matches.get(key) ?? new Set();
    previous.add(field);
    matches.set(key, previous);
  };
  for (const [field, labels] of Object.entries(fields) as [SupplierMapperField, readonly string[] | null][]) {
    options.push({ field, targetHeader: labels?.[0] ?? null, required: required.has(field) });
    for (const header of labels ?? []) {
      native.set(header, field);
      add(header, field);
    }
    if (aliases && labels?.[0]) {
      for (const [alias, canonical] of aliases) {
        if (canonical === labels[0]) add(alias, field);
      }
    }
    for (const alias of supplierAliases[field]) add(alias, field);
    if (field === 'currency') add('Currency', field);
  }
  return { options, native, matches };
};
const templates = {
  'salla-v1': profile(menaCatalogHeaders['salla-v1']),
  'zid-v1': profile(menaCatalogHeaders['zid-v1']),
  'shopify-products': profile(Object.fromEntries(Object.entries(shopifyHeaders).map(([field, header]) =>
    [field, header === null ? null : [header]])), shopifyAliases),
};

export const supplierMapperFields = (target: SupplierMapperTarget): readonly SupplierMapperFieldOption[] => templates[target].options;

function oneEdit(left: string, right: string): boolean {
  if (Math.abs(left.length - right.length) > 1) return false;
  if (left.length > right.length) return oneEdit(right, left);
  let leftIndex = 0;
  let rightIndex = 0;
  while (leftIndex < left.length && left[leftIndex] === right[rightIndex]) {
    leftIndex++;
    rightIndex++;
  }
  if (left.length === right.length) leftIndex++;
  rightIndex++;
  return left.slice(leftIndex) === right.slice(rightIndex);
}

export function suggestSupplierColumn(target: SupplierMapperTarget, sourceHeader: string, sourceIndex: number): SupplierMapperColumn {
  const { options, native, matches } = templates[target];
  const key = normalizeSupplierHeader(sourceHeader);
  const candidates = matches.get(key);
  const field = candidates?.size === 1 ? [...candidates][0] : null;
  const fuzzy = new Set<SupplierMapperField>(candidates);
  if (!field && !candidates && key.length >= 3 && key.length <= 40) {
    for (const [alias, fields] of matches) {
      if (alias.length >= 3 && oneEdit(key, alias)) for (const possible of fields) fuzzy.add(possible);
    }
  }
  return {
    sourceIndex, sourceHeader, field,
    targetHeader: options.find(option => option.field === field)?.targetHeader ?? null,
    confidence: field ? native.get(sourceHeader) === field ? 'exact' : 'alias' : 'unmapped',
    disposition: field ? 'mapped' : candidates ? 'ambiguous' : 'unmapped',
    confirmed: false,
    suggestions: options.filter(option => fuzzy.has(option.field)).map(({ field, targetHeader }) => ({ field, targetHeader })),
    nonemptyCount: 0,
  };
}
