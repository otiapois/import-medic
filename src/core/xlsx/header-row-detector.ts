import { accountingHeaderRole } from '../accounting/tax-currency-guard';
import { menaCatalogHeaders } from '../mena-catalog/source';
import { quickBooksAliases } from '../profiles/quickbooks-bank';
import { shopifyAliases } from '../profiles/shopify-products';
import { stripePayPalAliases } from '../profiles/stripe-paypal';

export const headerScanLimit = 16;

const normalize = (text: string): string => text.normalize('NFKC').toLowerCase()
  .replace(/[\u061c\u0640\u064b-\u065f\u0670\u200e\u200f]/g, '').trim().replace(/\s+/g, ' ');

function withAliases(base: ReadonlyMap<string, string>, aliases: Record<string, readonly string[]>): ReadonlyMap<string, string> {
  const fields = new Map(base);
  for (const [field, labels] of Object.entries(aliases)) {
    for (const label of labels) fields.set(normalize(label), field);
  }
  return fields;
}

const { 'salla-v1': salla, 'zid-v1': zid } = menaCatalogHeaders;
const commerceAliases = withAliases(shopifyAliases, {
  'Variant SKU': [...salla.sku, ...zid.sku, 'Product SKU', 'Item Code', 'Product Code', 'Vendor SKU', '商品编码', '产品编号', 'SKU编码', '货号', '货品编码', '商品SKU', 'رمز المنتج', 'رمز المخزون'],
  Title: [...salla.name, ...zid.name, 'Name', 'Product', 'Item Name', 'Product Title', '商品名称', '产品名称', '品名', '名称'],
  'Variant Price': [...salla.price, 'Unit Price', 'Retail Price', '价格', '售价', '单价', '销售价', 'سعر الوحدة'],
  'Cost per item': ['Cost', 'Unit Cost', '成本价', '供货价', 'التكلفة'],
  'Variant Inventory Qty': [...salla.quantity, ...zid.quantity, 'Qty', 'Inventory', '数量', '库存', '库存量', '库存数量'],
  'Variant Barcode': ['EAN', 'UPC', '条形码', '条码', 'الباركود'],
  Currency: [...salla.currency, '币种', '货币'],
  'Supplier SKU': salla.supplierSku,
});

const bankAliases = withAliases(quickBooksAliases, {
  Date: ['*Date', '日期', '交易日期', '入账日期', '记账日期', 'التاريخ', 'تاريخ العملية', 'تاريخ المعاملة', 'تاريخ القيد'],
  Description: ['描述', '备注', '摘要', '说明', '交易描述', '交易摘要', 'الوصف', 'البيان', 'الملاحظات', 'وصف العملية', 'وصف المعاملة'],
  Amount: ['*Amount', '金额', '交易金额', '发生额', 'المبلغ', 'مبلغ العملية', 'مبلغ المعاملة'],
  Credit: ['贷方', '贷方金额', 'دائن', 'المبلغ الدائن'],
  Debit: ['借方', '借方金额', 'مدين', 'المبلغ المدين'],
  'Money In': ['收入', 'الإيداع'],
  'Money Out': ['支出', 'السحب'],
  Balance: ['余额', '账户余额', 'الرصيد'],
  Currency: [...salla.currency, '币种', '货币'],
});

const paymentAliases = withAliases(stripePayPalAliases, {
  Gross: ['总额', '总金额', 'الإجمالي', 'المبلغ الإجمالي', 'إجمالي المبلغ'],
  Fee: ['手续费', '费用', 'الرسوم', 'رسوم'],
  Net: ['净额', '净金额', 'الصافي', 'المبلغ الصافي', 'صافي المبلغ'],
});

const metadataLabels = new Set([
  'note', 'notes', 'remarks', 'report title', 'report name', 'sheet title', 'report period',
  'statement period', 'account number', 'opening balance', 'exported', 'exported at', 'exported on',
  'export date', 'generated', 'generated at', 'generated on', 'report generated',
  '备注', '说明', '报表名称', '导出时间', '导出日期', '生成日期', '生成时间', '报表期间', '账户号码', '期初余额',
  'ملاحظة', 'ملاحظات', 'عنوان التقرير', 'اسم التقرير', 'فترة التقرير', 'تاريخ التصدير', 'تاريخ الإنشاء', 'رقم الحساب', 'الرصيد الافتتاحي',
].map(normalize));

const metadataTitles = new Set([
  'product catalog', 'supplier price list', 'for reference only', 'invoice report', 'invoice export',
  '商品目录', '产品目录', '商品清单', '产品清单', '库存报表', '销售报表', '银行对账单', '供应商报价单', '商品导出',
  'تقرير المبيعات', 'كشف حساب', 'كشف الحساب', 'تصدير المنتجات', 'تقرير المخزون', 'قائمة المنتجات',
].map(normalize));
const metadataTitle = /^(?:(?:shopify|salla|zid|stripe|paypal|quickbooks) )?(?:(?:daily|weekly|monthly|quarterly|annual) )?(?:products?|catalog|inventory|stock|sales|payouts?|transactions?|bank) (?:report|export|statement)$/;
const labeledBanners = new Set([
  'supplier', 'supplier name', 'company', 'company name', 'vendor', 'catalog', 'report', 'title',
  '供应商', '供应商名称', '公司', '公司名称', '报表', '商品目录',
  'المورد', 'اسم المورد', 'الشركة', 'اسم الشركة', 'الكتالوج', 'التقرير',
].map(normalize));
const companyCaption = /(?:\s(?:ltd\.?|limited|llc|inc\.?|corp\.?|gmbh)|公司)$|^(?:شركة|مؤسسة)\s/u;

function isMetadata(columns: readonly string[]): boolean {
  if (!columns.length) return true;
  if (columns.some(column => /^[=+@-]/u.test(column))) return false;
  const [label] = columns;
  const colon = label.indexOf(':');
  const key = colon >= 0 ? label.slice(0, colon).trim() : label;
  if (columns.length === 1) {
    return (colon >= 0 && (metadataLabels.has(key) || labeledBanners.has(key))) ||
      metadataTitles.has(label) || metadataTitle.test(label) || companyCaption.test(label);
  }
  if (columns.length !== 2) return false;
  // A split label cannot also hold a value. Bare labels need date-like data in the next cell.
  if (colon >= 0) return colon === label.length - 1 && (metadataLabels.has(key) || labeledBanners.has(key));
  return metadataLabels.has(label) && /^\p{N}{4}[-/]\p{N}{1,2}(?:$|[-/\s])/u.test(columns[1]);
}

function matchFields(columns: readonly string[], aliases: ReadonlyMap<string, string>) {
  const fields = new Set<string>();
  let duplicates = false;
  for (const column of columns) {
    const field = aliases.get(column);
    if (field === undefined) continue;
    if (fields.has(field)) duplicates = true;
    fields.add(field);
  }
  return { fields, duplicates };
}

function headerStatus(columns: readonly string[]): 'header' | 'ambiguous' | 'none' {
  if (columns.length < 2 || columns.some(column => !/\p{L}/u.test(column) || /^[=+@\-\p{N}]|https?:\/\//u.test(column))) return 'none';

  const commerce = matchFields(columns, commerceAliases);
  const catalog = (commerce.fields.has('Variant SKU') &&
    ['Title', 'Variant Price', 'Cost per item', 'Variant Inventory Qty', 'Variant Barcode'].some(field => commerce.fields.has(field))) ||
    (commerce.fields.has('Title') && commerce.fields.has('Variant Price') && (columns.length === 2 || commerce.fields.has('Handle')));

  const bank = matchFields(columns, bankAliases);
  const ledger = bank.fields.has('Date') && bank.fields.has('Description') && (bank.fields.has('Amount') ||
    (bank.fields.has('Credit') && bank.fields.has('Debit')) || (bank.fields.has('Money In') && bank.fields.has('Money Out')));

  const payment = matchFields(columns, paymentAliases);
  const payout = ['Gross', 'Fee', 'Net'].every(field => payment.fields.has(field));
  const invoiceFields = columns.map(accountingHeaderRole);
  const invoice = invoiceFields.includes('tax') && invoiceFields.includes('total') &&
    (invoiceFields.includes('subtotal') || (!payout && invoiceFields.includes('net')));
  if (!catalog && !ledger && !payout && !invoice) return 'none';

  if (new Set(columns).size !== columns.length || (catalog && (commerce.duplicates || ledger || payout)) ||
    (ledger && bank.duplicates) || (payout && payment.duplicates)) return 'ambiguous';
  return 'header';
}

/** Finds a recognizable header without dropping any rows or changing the original cell strings. */
export function detectHeaderRowIndex(rows: readonly (readonly string[])[]): number | undefined {
  let detected: number | undefined;
  for (let index = 0; index < Math.min(rows.length, headerScanLimit); index++) {
    const columns = rows[index].map(normalize).filter(Boolean);
    const status = headerStatus(columns);
    if (status === 'ambiguous') return undefined;
    if (status === 'header') {
      if (index === 0) return 0;
      if (detected !== undefined) return undefined;
      detected = index;
    } else if (detected === undefined && !isMetadata(columns)) {
      return undefined;
    }
  }
  return detected;
}
