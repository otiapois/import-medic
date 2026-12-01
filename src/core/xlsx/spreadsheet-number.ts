import type { SourceCell } from '../shopify-price-diff/types';

const scientificValue = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)[Ee][+-]?[0-9]+$/;
export const isScientific = (value: string): boolean => scientificValue.test(value.trim());

export function builtinExcelFormat(id: number): string {
  if ((id >= 5 && id <= 8) || id === 42 || id === 44) return '$0.00';
  if (id === 9 || id === 10) return '0%';
  if (id === 11 || id === 48) return '0.00E+00';
  if ((id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58)) return 'yyyy-mm-dd';
  if (id === 49) return '@';
  return '';
}

export function spreadsheetNumberCell(value: string, format: string, preserveDisplay = false): SourceCell {
  if (preserveDisplay && format === '@') return { value, kind: 'text' };
  if (preserveDisplay && /^0{2,64}$/.test(format) && /^\+?\d+(?:\.0+)?$/.test(value) &&
      Number.isSafeInteger(Number(value))) {
    return { value: String(Number(value)).padStart(format.length, '0'), kind: 'text' };
  }
  const scientific = isScientific(value) || /[eE][+-]0/.test(format);
  const currency = /\[\$([A-Z]{3}|[$€£¥₹])(?:-[^\]]+)?\]/.exec(format)?.[1] ??
    /"([A-Z]{3})"/.exec(format)?.[1] ?? /[$€£¥₹]/.exec(format.replace(/\[\$-[^\]]+\]/g, ''))?.[0];
  const tokens = format.replace(/\[[^\]]*]|"[^"]*"|\\./g, '');
  if (/%|[ymdhs]/i.test(tokens) && !scientific) return { value, kind: 'unsupported',
    ...(/^[#0]+(?:\.[#0]+)?%$/.test(format) ? { percentFormat: true } : {}) };
  return { value, kind: 'number', ...(scientific ? { scientific } : {}), ...(currency ? { currency } : {}) };
}
