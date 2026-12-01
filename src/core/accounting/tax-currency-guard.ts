import { isCatalogSkuHeader } from '../catalog/barcode-guard';
import { isCatalogMoneyHeader } from '../catalog/guard-columns';
import { formatMinorUnits, isKnownCurrency, readMinorUnits } from '../values';

interface AccountingRow {
  line: number;
  cells: readonly string[];
}

export interface TaxCurrencyGuardInput {
  headers: readonly string[];
  rows: readonly AccountingRow[];
  headerLine?: number;
  percentCells?: ReadonlyMap<number, ReadonlySet<number>>;
  currencyCells?: ReadonlyMap<number, ReadonlyMap<number, string>>;
  currencyProjection?: 'amount-only' | 'keep-currency';
}

export interface TaxCurrencyFix {
  code: 'currency-amount-normalized' | 'tax-rate-normalized';
  rowNumber: number;
  column: string;
  before: string;
  after: string;
}

export interface TaxCurrencyIssue {
  code: 'invalid-accounting-amount' | 'invalid-tax-rate' | 'tax-rate-out-of-range' | 'tax-total-mismatch' |
    'invalid-accounting-currency' | 'accounting-currency-conflict' | 'ambiguous-tax-columns';
  rowNumber: number;
  column: string;
  rawValue: string;
  expectedTotal?: string;
  actualTotal?: string;
  delta?: string;
  currency?: string;
  marker?: string;
  relatedRow?: number;
  reason?: 'unmarked-currency-cohort';
}

export interface AccountingCurrencyEvidence {
  rowNumber: number;
  currency?: string;
  markers: readonly string[];
}

const aliases = {
  subtotal: ['subtotal', 'sub total', 'net before tax', 'net excluding tax', 'net excl tax', 'amount before tax',
    'pre tax amount', 'pretax amount', 'tax exclusive amount', 'vat exclusive amount', '未税金额', '税前金额', '小计',
    'المجموع الفرعي', 'الإجمالي قبل الضريبة', 'المبلغ قبل الضريبة', 'المبلغ دون الضريبة'],
  net: ['net', 'net amount', '净额', '净金额', 'الصافي', 'المبلغ الصافي', 'صافي المبلغ'],
  tax: ['tax', 'tax amount', 'total tax', 'tax total', 'vat', 'vat amount', 'sales tax', 'sales tax amount', 'gst',
    'gst amount', '税额', '税金', '增值税', '增值税额', 'الضريبة', 'قيمة الضريبة', 'مبلغ الضريبة', 'ضريبة القيمة المضافة'],
  total: ['gross', 'gross amount', 'gross total', 'total', 'total amount', 'total including tax', 'total incl tax',
    'tax inclusive total', '总额', '总金额', '合计', '含税金额', 'الإجمالي', 'المبلغ الإجمالي', 'إجمالي المبلغ', 'الإجمالي شامل الضريبة'],
  rate: ['tax rate', 'vat rate', 'gst rate', 'sales tax rate', 'tax %', 'vat %', 'gst %', '税率', '增值税率',
    '增值税税率', 'نسبة الضريبة', 'معدل الضريبة', 'نسبة ضريبة القيمة المضافة', 'معدل ضريبة القيمة المضافة'],
  amount: ['amount', '*amount', 'transaction amount', 'payment amount', 'invoice amount', 'credit', 'credit amount',
    'debit', 'debit amount', 'money in', 'money out', 'deposit', 'deposits', 'withdrawal', 'withdrawals',
    'money received', 'money spent', 'balance', 'running balance', 'tax 1 amount', 'tax 2 amount',
    '金额', '交易金额', '发生额', '借方金额', '贷方金额', '余额', 'المبلغ', 'مبلغ العملية', 'مبلغ المعاملة', 'الرصيد'],
  currency: ['currency', 'currency code', 'transaction currency', 'invoice currency', '币种', '货币', '货币代码',
    'العملة', 'رمز العملة'],
  fee: ['fee', 'fees', 'fee amount', '手续费', '费用', 'الرسوم', 'رسوم'],
} as const;

type AccountingHeaderRole = keyof typeof aliases;
const roles = new Map<string, AccountingHeaderRole>();
for (const role of Object.keys(aliases) as AccountingHeaderRole[]) {
  for (const name of aliases[role]) roles.set(name, role);
}
const headerKey = (header: string): string => header.normalize('NFKC').toLowerCase()
  .replace(/[\u061c\u0640\u064b-\u065f\u0670\u200e\u200f]/gu, '').replace(/[_-]+/gu, ' ').trim().replace(/\s+/gu, ' ');
const settlementHeaders = new Set(['balance impact', 'time zone', 'balance transaction id', 'payment id']);

export function accountingHeaderRole(header: string): AccountingHeaderRole | undefined {
  const key = headerKey(header);
  const role = roles.get(key);
  if (role !== undefined) return role;
  const noPercentSuffix = key.replace(/\s*(?:%|\(%\))$/u, '');
  return roles.get(noPercentSuffix) === 'rate' ? 'rate' : undefined;
}

export const isAccountingHeader = (header: string): boolean => accountingHeaderRole(header) !== undefined;
export const isTaxRateHeader = (header: string): boolean => accountingHeaderRole(header) === 'rate';

// Bound both the source spelling and the digits passed to BigInt.
const maxNumericLength = 192;
const plainDecimal = /^[+-]?(?:[0-9]{1,64}(?:\.[0-9]{1,64})?|\.[0-9]{1,64})(?![\s\S])/u;
const groupedDecimal = /^[0-9]{1,3}(?:,[0-9]{3}){1,21}(?:\.[0-9]{1,64})?(?![\s\S])/u;
const currencyToken = String.raw`(?:ر\.س\.?|د\.إ\.?|[a-zA-Z]{3}|\p{Sc})`;
const leadingMarker = new RegExp(`^(${currencyToken})(?![a-zA-Z])`, 'u');
const trailingMarker = new RegExp(`(${currencyToken})(?![\\s\\S])`, 'u');
const mayHaveCurrency = /[a-zA-Zرد\p{Sc}]/u;
const fixedMarkers = new Map([['ر.س', 'SAR'], ['ر.س.', 'SAR'], ['د.إ', 'AED'], ['د.إ.', 'AED'], ['€', 'EUR'], ['£', 'GBP'], ['₹', 'INR']]);
const ambiguousMarkers = new Set(['$', '¥']);
const trimSpaces = (source: string): string => source.replace(/^[ \u00a0\u202f]+|[ \u00a0\u202f]+$/gu, '');

function splitAmount(source: string) {
  let digits = trimSpaces(source);
  const parentheses = digits.startsWith('(') && digits.endsWith(')');
  if (parentheses) digits = trimSpaces(digits.slice(1, -1));
  const trailingMinus = digits.endsWith('-');
  if (trailingMinus) digits = trimSpaces(digits.slice(0, -1));
  const primarySign = /^[+-]/u.exec(digits)?.[0];
  if (primarySign) digits = trimSpaces(digits.slice(1));
  const prefix = leadingMarker.exec(digits)?.[1];
  if (prefix) digits = trimSpaces(digits.slice(prefix.length));
  const secondarySign = prefix ? /^[+-]/u.exec(digits)?.[0] : undefined;
  if (secondarySign) digits = trimSpaces(digits.slice(1));
  const suffix = trailingMarker.exec(digits)?.[1];
  if (suffix) digits = trimSpaces(digits.slice(0, -suffix.length));
  const signs = Number(parentheses) + Number(trailingMinus) + Number(Boolean(primarySign)) + Number(Boolean(secondarySign));
  const invalid = signs > 1 || Boolean(prefix && suffix);
  const negative = parentheses || trailingMinus || primarySign === '-' || secondarySign === '-';
  return { digits, invalid, negative, prefix, suffix };
}

function normalizedAmount(raw: string): string | undefined {
  if (plainDecimal.test(raw)) return raw;
  if (raw.length > maxNumericLength) return undefined;
  const { digits, invalid, negative } = splitAmount(raw);
  if (invalid) return undefined;
  // A single comma without a decimal point could also be a decimal separator.
  const grouped = groupedDecimal.test(digits) && (digits.includes('.') || digits.indexOf(',') !== digits.lastIndexOf(','));
  if (!grouped && !plainDecimal.test(digits)) return undefined;
  if (/^[+-]/u.test(digits)) return undefined;
  const magnitude = digits.replaceAll(',', '').replace(/^\./u, '0.');
  if (!plainDecimal.test(magnitude)) return undefined;
  return (negative ? '-' : '') + magnitude;
}

function checkRate(raw: string, percentFormat: boolean): { code: 'invalid-tax-rate' | 'tax-rate-out-of-range' } | { value: string } {
  if (raw.length > maxNumericLength) return { code: 'invalid-tax-rate' };
  const token = trimSpaces(raw);
  const explicitPercent = token.endsWith('%');
  const digits = explicitPercent ? trimSpaces(token.slice(0, -1)) : token;
  if (!plainDecimal.test(digits)) return { code: 'invalid-tax-rate' };
  let [whole, fraction = ''] = digits.replace(/^[+-]/u, '').split('.');
  if (percentFormat && !explicitPercent) {
    whole += fraction.slice(0, 2).padEnd(2, '0');
    fraction = fraction.slice(2);
  }
  const integral = BigInt(whole || '0');
  const nonzeroFraction = /[1-9]/u.test(fraction);
  if ((digits.startsWith('-') && (integral > 0n || nonzeroFraction)) || integral > 30n || (integral === 30n && nonzeroFraction)) {
    return { code: 'tax-rate-out-of-range' };
  }
  if (percentFormat || explicitPercent && /^[+-]/u.test(digits)) {
    const remainder = fraction.replace(/0+$/u, '');
    return { value: `${integral}${remainder ? `.${remainder}` : ''}%` };
  }
  if (!explicitPercent && /^[+-]/u.test(digits)) return { value: digits };
  return { value: raw };
}

interface Column {
  index: number;
  name: string;
}

interface CurrencySignal {
  key: string;
  rowNumber: number;
}

interface MarkerLocation {
  column: string;
  rawValue: string;
  marker: string;
}

interface RowCurrency {
  anchor?: MarkerLocation;
  styleAnchor?: MarkerLocation;
  declared?: string;
  key?: string;
  invalid: boolean;
}

export function auditTaxAndCurrency({ headers, rows, headerLine = 1, percentCells, currencyCells,
  currencyProjection = 'keep-currency' }: TaxCurrencyGuardInput): {
  rows: readonly AccountingRow[];
  fixes: TaxCurrencyFix[];
  issues: TaxCurrencyIssue[];
  currencyEvidence: AccountingCurrencyEvidence[];
} {
  const issues: TaxCurrencyIssue[] = [];
  const fixes: TaxCurrencyFix[] = [];
  const currencyEvidence: AccountingCurrencyEvidence[] = [];
  const columns = headers.flatMap((name, index) => {
    const role = accountingHeaderRole(name);
    return role ? [{ role, index, name }] : [];
  });
  const ofRole = (role: AccountingHeaderRole) => columns.filter(column => column.role === role);
  const explicitSubtotals = ofRole('subtotal');
  const settlement = ofRole('fee').length > 0 || headers.some(header => settlementHeaders.has(headerKey(header)));
  const subtotals = explicitSubtotals.length || settlement ? explicitSubtotals : ofRole('net');
  const taxColumns = ofRole('tax');
  const totals = ofRole('total');
  const rates = ofRole('rate');
  const currencyColumns = ofRole('currency');
  const moneyColumns = columns.filter(({ role }) => role !== 'currency' && role !== 'rate');
  if (!rates.length && !moneyColumns.some(({ role }) => role !== 'tax')) return { rows, fixes, issues, currencyEvidence };

  const hasTaxTrio = subtotals.length > 0 && taxColumns.length > 0 && totals.length > 0;
  if (!hasTaxTrio && !settlement && headers.some(isCatalogSkuHeader) && headers.some(isCatalogMoneyHeader)) {
    return { rows, fixes, issues, currencyEvidence };
  }
  let taxTrio: readonly [Column, Column, Column] | undefined;
  if (hasTaxTrio) {
    if (subtotals.length === 1 && taxColumns.length === 1 && totals.length === 1) taxTrio = [subtotals[0], taxColumns[0], totals[0]];
    else issues.push({ code: 'ambiguous-tax-columns', rowNumber: headerLine, column: 'CSV header',
      rawValue: [...subtotals, ...taxColumns, ...totals].map(({ name }) => name).join(', ') });
  }
  if (currencyColumns.length > 1) {
    issues.push({ code: 'invalid-accounting-currency', rowNumber: headerLine, column: 'CSV header',
      rawValue: currencyColumns.map(({ name }) => name).join(', ') });
  }
  const currencyColumn = currencyColumns.length === 1 ? currencyColumns[0] : undefined;
  const currencyKey = (marker: string): string | undefined => {
    if (ambiguousMarkers.has(marker)) return marker;
    const code = fixedMarkers.get(marker) ?? marker.toUpperCase();
    return isKnownCurrency(code) ? code : undefined;
  };
  const narrowSymbols = new Map<string, string | undefined>();
  const compatible = (left: string, right: string): boolean => {
    if (left === right) return true;
    const leftIsSymbol = ambiguousMarkers.has(left);
    if (leftIsSymbol === ambiguousMarkers.has(right)) return false;
    const code = leftIsSymbol ? right : left;
    if (!narrowSymbols.has(code)) {
      narrowSymbols.set(code, new Intl.NumberFormat('en-US', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
        .formatToParts(0).find(({ type }) => type === 'currency')?.value);
    }
    return narrowSymbols.get(code) === (leftIsSymbol ? left : right);
  };

  let fileCurrency: CurrencySignal | undefined;
  let conflictingCurrency: CurrencySignal | undefined;
  let firstInvalidCurrency: CurrencySignal | undefined;
  let hasUnmarkedMoney = false;
  const rowCurrencies = new Map<number, RowCurrency>();
  for (const [rowIndex, { line, cells }] of rows.entries()) {
    const rawCurrency = currencyColumn ? cells[currencyColumn.index] ?? '' : '';
    const code = rawCurrency.trim().toUpperCase();
    const declared = code && isKnownCurrency(code) ? code : undefined;
    let rowCurrency = declared ? { key: declared, rowNumber: line } : undefined;
    let anchor: MarkerLocation | undefined;
    let styleAnchor: MarkerLocation | undefined;
    let markers: Set<string> | undefined;
    let invalid = Boolean(code && !declared);
    let material = false;
    if (invalid && currencyColumn) {
      issues.push({ code: 'invalid-accounting-currency', rowNumber: line, column: currencyColumn.name, rawValue: rawCurrency });
    }

    const styled = currencyCells?.get(line);
    for (const { index, name } of moneyColumns) {
      const rawValue = cells[index] ?? '';
      if (!rawValue.trim()) continue;
      material = true;
      const parsed = rawValue.length <= maxNumericLength && mayHaveCurrency.test(rawValue) ? splitAmount(rawValue) : undefined;
      const style = styled?.get(index);
      if (!parsed?.prefix && !parsed?.suffix && !style) continue;
      if (style && !parsed?.prefix && !parsed?.suffix) styleAnchor ??= { column: name, rawValue, marker: style };
      for (const marker of [parsed?.prefix, parsed?.suffix, style]) {
        if (!marker) continue;
        (markers ??= new Set()).add(marker);
        anchor ??= { column: name, rawValue, marker };
        const key = currencyKey(marker);
        if (!key) {
          invalid = true;
          issues.push({ code: 'invalid-accounting-currency', rowNumber: line, column: name, rawValue, marker });
        } else if (rowCurrency && !compatible(rowCurrency.key, key)) {
          invalid = true;
          issues.push({ code: 'accounting-currency-conflict', rowNumber: line, column: name, rawValue, marker, currency: rowCurrency.key });
        } else if (!rowCurrency || ambiguousMarkers.has(rowCurrency.key) && !ambiguousMarkers.has(key)) {
          rowCurrency = { key, rowNumber: line };
        }
      }
    }
    const currency = rowCurrency && !ambiguousMarkers.has(rowCurrency.key) ? rowCurrency.key : undefined;
    const identified = invalid ? declared : currency;
    if (rowCurrency || markers) currencyEvidence.push({ rowNumber: line, ...(identified ? { currency: identified } : {}), markers: [...markers ?? []] });
    if (invalid || declared || anchor) rowCurrencies.set(rowIndex, { invalid, anchor, styleAnchor, declared, key: rowCurrency?.key });
    if (material && !rowCurrency) hasUnmarkedMoney = true;
    if (rowCurrency) {
      if (fileCurrency && !compatible(fileCurrency.key, rowCurrency.key)) conflictingCurrency ??= rowCurrency;
      else if (!fileCurrency || ambiguousMarkers.has(fileCurrency.key) && !ambiguousMarkers.has(rowCurrency.key)) fileCurrency = rowCurrency;
    }
    if (invalid) firstInvalidCurrency ??= { key: declared ?? '', rowNumber: line };
  }

  const fileConflict = conflictingCurrency ?? firstInvalidCurrency;
  let revised: AccountingRow[] | undefined;
  for (const [rowIndex, row] of rows.entries()) {
    const { line: rowNumber, cells: original } = row;
    let cells: string[] | undefined;
    const fix = (code: TaxCurrencyFix['code'], { index, name }: Column, before: string, after: string) => {
      if (before === after) return;
      (cells ??= original.slice())[index] = after;
      fixes.push({ code, rowNumber, column: name, before, after });
    };

    for (const column of rates) {
      const rawValue = original[column.index] ?? '';
      if (!rawValue.trim()) continue;
      const rate = checkRate(rawValue, percentCells?.get(rowNumber)?.has(column.index) ?? false);
      if ('code' in rate) issues.push({ code: rate.code, rowNumber, column: column.name, rawValue });
      else fix('tax-rate-normalized', column, rawValue, rate.value);
    }

    const rowCurrency = rowCurrencies.get(rowIndex);
    const currencyConflict = !rowCurrency?.declared && fileConflict &&
      (rowCurrency?.anchor || currencyColumn && moneyColumns.some(({ index }) => original[index]?.trim()));
    if (fileConflict && currencyConflict && !rowCurrency?.invalid) {
      const anchor = rowCurrency?.anchor ?? { column: currencyColumn!.name, rawValue: original[currencyColumn!.index] ?? '' };
      const other = fileCurrency && rowCurrency?.key && !compatible(rowCurrency.key, fileCurrency.key) ? fileCurrency : fileConflict;
      issues.push({ code: 'accounting-currency-conflict', rowNumber, ...anchor, currency: other?.key || undefined, relatedRow: other?.rowNumber });
    }
    const lostMarker = hasUnmarkedMoney && !rowCurrency?.declared &&
      (currencyProjection === 'amount-only' ? rowCurrency?.anchor : rowCurrency?.styleAnchor);
    if (lostMarker && !currencyConflict && !rowCurrency?.invalid) {
      issues.push({ code: 'accounting-currency-conflict', rowNumber, ...lostMarker, reason: 'unmarked-currency-cohort' });
    }
    const safeCurrency = currencyColumns.length < 2 && !rowCurrency?.invalid && !currencyConflict && !lostMarker;
    const hasTaxData = taxTrio?.some(({ index }) => original[index]?.trim());
    const cents: bigint[] = [];
    for (const column of moneyColumns) {
      const { index, name } = column;
      const rawValue = original[index] ?? '';
      const taxIndex = hasTaxData ? taxTrio!.findIndex(member => member.index === index) : -1;
      if (taxIndex < 0 && !rawValue.trim()) continue;
      const value = normalizedAmount(rawValue);
      if (value === undefined) {
        issues.push({ code: 'invalid-accounting-amount', rowNumber, column: name, rawValue });
        continue;
      }
      if (taxIndex >= 0) {
        const amount = readMinorUnits(value.startsWith('+') ? value.slice(1) : value, 2);
        if (amount === undefined) {
          issues.push({ code: 'invalid-accounting-amount', rowNumber, column: name, rawValue });
          continue;
        }
        cents[taxIndex] = amount;
      }
      const canStrip = rowCurrency?.declared || !hasUnmarkedMoney || !mayHaveCurrency.test(rawValue);
      if (safeCurrency && canStrip) fix('currency-amount-normalized', column, rawValue, value);
    }
    if (safeCurrency && cents[0] !== undefined && cents[1] !== undefined && cents[2] !== undefined) {
      const expected = cents[0] + cents[1];
      const delta = cents[2] - expected;
      if (delta < -1n || delta > 1n) {
        const total = taxTrio![2];
        issues.push({ code: 'tax-total-mismatch', rowNumber, column: total.name, rawValue: original[total.index],
          expectedTotal: formatMinorUnits(expected, 2), actualTotal: formatMinorUnits(cents[2], 2), delta: formatMinorUnits(delta, 2) });
      }
    }
    if (cells) (revised ??= rows.slice())[rowIndex] = { ...row, cells };
  }

  issues.sort((left, right) => left.rowNumber - right.rowNumber);
  return { rows: revised ?? rows, issues, fixes, currencyEvidence };
}
