import { catalogHeaderKey, findCatalogMoneyColumn, type CatalogGuardInput } from '../catalog/guard-columns';
import { amountGreaterThan, baselinePrice, currenciesAgree, readAmount, scaled, sourceCurrency, type Amount } from '../shopify-price-diff/prices';
import { amountCurrencySymbol, isKnownCurrency, normalizeAmount } from '../values';

export interface PriceGuardrailIssue {
  code: 'invalid-regular-price' | 'invalid-sale-price-value' | 'inverted-compare-at-price' | 'invalid-sale-price' | 'below-cost-price' | 'active-zero-price' | 'extreme-discount';
  rowNumber: number;
  column: string;
  rawValue: string;
}

interface PriceCell extends Amount {
  column: number;
  rawValue: string;
}

const exemptStatuses = new Set(['draft', 'archived', 'مسودة', 'مؤرشف', 'مؤرشفة', '草稿', '已归档']);

function readPrice(raw: string): Amount | null {
  let amount: Amount | null;
  if (raw.includes(',')) {
    const [unit, trailingUnit] = sourceCurrency(raw);
    if (trailingUnit) return null;
    const text = raw.trim();
    const digits = !unit ? text : text.toUpperCase().startsWith(unit) ? text.slice(unit.length) : text.slice(0, -unit.length);
    if (unit && amountCurrencySymbol(digits)) return null;
    // Only conventional grouping accepted by normalizeAmount can contain commas here.
    const normalized = normalizeAmount(digits);
    amount = normalized === undefined ? null : readAmount(normalized);
    if (amount) amount.currency = unit ?? (amountCurrencySymbol(raw) || null);
  } else {
    amount = readAmount(raw);
  }
  if (!amount || amount.text.startsWith('-')) return null;
  if (amount.currency && /^[A-Z]{3}$/.test(amount.currency) && !isKnownCurrency(amount.currency)) return null;
  return amount;
}

function currencyCompatible(currencies: readonly (string | null)[]): boolean {
  return currenciesAgree(currencies.filter(unit => unit !== null));
}

export function auditPriceGuardrails({ headers, rows, platform }: CatalogGuardInput): PriceGuardrailIssue[] {
  const priceColumn = findCatalogMoneyColumn(headers, 'price');
  const regularColumn = findCatalogMoneyColumn(headers, 'regular');
  const saleColumn = findCatalogMoneyColumn(headers, 'sale');
  const compareAtColumn = findCatalogMoneyColumn(headers, 'compareAt');
  const costColumn = findCatalogMoneyColumn(headers, 'cost');
  const baseColumn = priceColumn ?? regularColumn;
  if (baseColumn === undefined && saleColumn === undefined) return [];

  const headerKeys = headers.map(catalogHeaderKey);
  const matchingColumns = (aliases: readonly string[]) =>
    headerKeys.flatMap((key, index) => aliases.includes(key) ? [index] : []);
  const nativeWooShape = regularColumn !== undefined && headerKeys[regularColumn] === 'regular price' &&
    ['id', 'type', 'sku'].every(header => matchingColumns([header]).length === 1) &&
    ['name', 'parent'].some(header => matchingColumns([header]).length === 1);
  const checkWooPrices = platform === 'woocommerce-products' || ((!platform || platform === 'generic-csv') && nativeWooShape);
  const statusColumns = matchingColumns(['status', 'product status', 'الحالة', 'حالة المنتج', '状态', '商品状态']);
  const wooPublishedColumns = regularColumn !== undefined && (!platform || platform === 'generic-csv')
    ? matchingColumns(['published']) : [];
  const handleColumns = platform === 'shopify-products' ? matchingColumns(['handle', 'url handle']) : [];
  const currencyColumns = matchingColumns(['currency', 'currency code', 'العملة', 'رمز العملة', '币种', '货币']);
  const statusColumn = statusColumns.length === 1 ? statusColumns[0] : undefined;
  const wooPublished = statusColumns.length <= 1 && wooPublishedColumns.length === 1 ? wooPublishedColumns[0] : undefined;
  const handleColumn = handleColumns.length === 1 ? handleColumns[0] : undefined;

  const issues: PriceGuardrailIssue[] = [];
  let previousHandle = '';
  let productStatus = '';
  for (const { line, cells } of rows) {
    const valueAt = (column: number | undefined) => column === undefined ? '' : cells[column] ?? '';
    const checkWooPrice = (column: number | undefined, code: 'invalid-regular-price' | 'invalid-sale-price-value') => {
      if (!checkWooPrices || column === undefined) return false;
      const rawValue = valueAt(column);
      const trimmed = rawValue.trim();
      if (trimmed === '' || baselinePrice.test(trimmed)) return false;
      issues.push({ code, rowNumber: line, column: headers[column], rawValue });
      return true;
    };
    const invalidWooRegular = checkWooPrice(regularColumn, 'invalid-regular-price');
    const invalidWooSale = checkWooPrice(saleColumn, 'invalid-sale-price-value');
    const ownStatus = valueAt(statusColumn).trim().toLowerCase();
    const handle = valueAt(handleColumn);
    if (!handle.trim() || handle !== previousHandle) productStatus = ownStatus;
    previousHandle = handle;
    if (exemptStatuses.has(ownStatus || productStatus) ||
      (!ownStatus && ['-1', 'false'].includes(valueAt(wooPublished).trim().toLowerCase()))) continue;

    const rowCurrencies = currencyColumns.map(index => valueAt(index).trim().toUpperCase()).filter(Boolean);
    const priceAt = (column: number | undefined): PriceCell | undefined => {
      if (column === undefined || (invalidWooRegular && column === regularColumn) || (invalidWooSale && column === saleColumn)) return undefined;
      const rawValue = valueAt(column);
      if (!rawValue.trim()) return undefined;
      const amount = readPrice(rawValue);
      if (amount && currencyCompatible([...rowCurrencies, amount.currency])) return { ...amount, column, rawValue };
    };
    const base = priceAt(baseColumn);
    const regular = regularColumn === undefined || regularColumn === baseColumn ? base : priceAt(regularColumn);
    const sale = priceAt(saleColumn);
    const selling = valueAt(saleColumn).trim() ? sale : base;
    const compareAt = priceAt(compareAtColumn);
    const cost = priceAt(costColumn);
    const add = (code: PriceGuardrailIssue['code'], { column, rawValue }: PriceCell) => {
      issues.push({ code, rowNumber: line, column: headers[column], rawValue });
    };

    if (selling && compareAt && currencyCompatible([selling.currency, compareAt.currency])) {
      const [sellingUnits, compareAtUnits] = scaled(selling, compareAt);
      if (compareAtUnits < sellingUnits) add('inverted-compare-at-price', compareAt);
      else if (sellingUnits > 0n && compareAtUnits >= 5n * sellingUnits) add('extreme-discount', compareAt);
    }
    if (sale && regular && currencyCompatible([sale.currency, regular.currency]) && !amountGreaterThan(regular, sale)) {
      add('invalid-sale-price', sale);
    }
    if (selling && cost && currencyCompatible([selling.currency, cost.currency]) && amountGreaterThan(cost, selling)) {
      add('below-cost-price', selling);
    }
    if (selling?.units === 0n) add('active-zero-price', selling);
  }
  return issues;
}
