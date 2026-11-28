import { z } from 'zod';
import { hasDuplicateKeys, profileText } from '../shopify-price-diff/settings-validation';
import type { VatInput, VatIssue, VatPresetId, VatRate, VatRateKey, VatSource } from './types';

const rate = (jurisdiction: string, taxCode: string, rateBps: number): VatRate => ({ jurisdiction, taxCode, rateBps });
const uk = [rate('UK', 'STANDARD', 2000), rate('UK', 'REDUCED', 500), rate('UK', 'ZERO', 0)];
const uae = [rate('UAE', 'STANDARD', 500), rate('UAE', 'ZERO', 0)];
const ksa = [rate('KSA', 'STANDARD', 1500), rate('KSA', 'ZERO', 0)];

export const vatPresets: Readonly<Record<VatPresetId, { label: string }>> = Object.freeze({
  uk: Object.freeze({ label: 'UK VAT' }),
  uae: Object.freeze({ label: 'UAE VAT' }),
  ksa: Object.freeze({ label: 'Saudi Arabia VAT' }),
  'eu-france': Object.freeze({ label: 'France VAT example (EU)' }),
  au: Object.freeze({ label: 'Australia GST' }),
  demo: Object.freeze({ label: 'UK, UAE and Saudi Arabia demo' }),
});

const presetRates: Record<VatPresetId, VatRate[]> = {
  uk, uae, ksa,
  'eu-france': [rate('FR', 'STANDARD', 2000), rate('FR', 'REDUCED', 1000)],
  au: [rate('AU', 'STANDARD', 1000), rate('AU', 'ZERO', 0)],
  demo: [...uk, ...uae, ...ksa],
};

export const rateKey = ({ jurisdiction, taxCode }: VatRateKey): string => JSON.stringify([jurisdiction, taxCode]);
const exactToken = profileText(120).refine(value => value === value.trim(), 'Preserve an exact code with no outer whitespace.');
const scheduleSchema = z.strictObject({
  version: z.literal(1),
  rates: z.array(z.strictObject({
    jurisdiction: exactToken, taxCode: exactToken, rateBps: z.number().int().min(0).max(10_000),
  })).min(1),
});

export function isExactVatCode(value: string): boolean {
  return exactToken.safeParse(value).success;
}

export function readRateSchedule(input: VatInput['schedule'], issues: VatIssue[]) {
  let file: VatSource;
  let preset: VatPresetId | null;
  let label: string;
  let rates: VatRate[] = [];
  if ('preset' in input) {
    preset = input.preset;
    label = vatPresets[preset].label;
    rates = presetRates[preset];
    file = { filename: `vat-rates-${preset}.json`,
      bytes: new TextEncoder().encode(JSON.stringify({ version: 1, rates }, null, 2) + '\n') };
  } else {
    preset = null;
    label = 'Custom rate schedule';
    file = input.file;
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(file.bytes);
      const value: unknown = JSON.parse(text);
      const checked = scheduleSchema.safeParse(value);
      if (checked.success && !hasDuplicateKeys(text)) rates = checked.data.rates;
    } catch (error) {
      if (!(error instanceof SyntaxError || error instanceof TypeError)) throw error;
    }
    if (rates.length === 0) issues.push({
      code: 'invalid-rate-schedule', severity: 'hold',
      message: 'Use a version 1 UTF-8 JSON schedule with unique keys and integer rates from 0 through 10,000 basis points.',
    });
  }

  const byKey = new Map<string, number>();
  for (const entry of rates) {
    const key = rateKey(entry);
    if (byKey.has(key)) {
      issues.push({ code: 'duplicate-scheduled-rate', severity: 'hold',
        value: key, message: 'List each exact jurisdiction and tax code combination once.' });
    } else byKey.set(key, entry.rateBps);
  }
  return { file, preset, label, rates, byKey };
}
