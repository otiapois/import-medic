import { z } from 'zod';
import { hasDuplicateKeys, profileText } from '../shopify-price-diff/settings-validation';
import { supplierRetailRoundings, supplierSourceCurrencies, supplierTargetCurrencies, validateSupplierMapperPricing,
  type SupplierMapperPricing } from '../supplier-mapper/engine';
import { normalizeSupplierHeader, supplierMapperFields, supplierMapperTargets, type SupplierMapperColumn,
  type SupplierMapperField, type SupplierMapperTarget } from '../supplier-mapper/headers';

export const supplierPresetVersion = 'importmedic-supplier-preset-v1';
export const maxSupplierPresetBytes = 512_000;
const encoder = new TextEncoder();

const pricingSchema = z.strictObject({
  sourceCurrency: z.enum(supplierSourceCurrencies),
  targetCurrency: z.enum(supplierTargetCurrencies),
  fxRate: z.string().max(130),
  rule: z.discriminatedUnion('mode', [
    z.strictObject({ mode: z.literal('multiplier'), multiplier: z.string().max(130) }),
    z.strictObject({ mode: z.literal('target-margin'), marginPercent: z.string().max(130) }),
  ]),
  rounding: z.enum(supplierRetailRoundings).optional(),
}).refine(pricing => validateSupplierMapperPricing(pricing).ok, 'Enter valid supplier currencies, FX, pricing and rounding.');

const supplierPresetFields = new Set<string>(supplierMapperTargets.flatMap(target => supplierMapperFields(target).map(({ field }) => field)));
const supplierPresetSchema = z.strictObject({
  version: z.literal(supplierPresetVersion),
  name: profileText(80),
  target: z.enum(supplierMapperTargets),
  pricing: pricingSchema,
  mappings: z.array(z.strictObject({
    header: profileText(512),
    field: z.custom<SupplierMapperField | 'ignore'>(field => typeof field === 'string' && (field === 'ignore' || supplierPresetFields.has(field)),
      'Choose an available destination field or ignore.'),
  })).min(1).max(512),
}).superRefine(({ target, mappings }, context) => {
  const headers = new Set<string>();
  const fields = new Set<SupplierMapperField>();
  const available = new Map(supplierMapperFields(target).map(option => [option.field, option]));
  for (const [index, { header, field }] of mappings.entries()) {
    const key = normalizeSupplierHeader(header);
    if (!key || headers.has(key)) {
      context.addIssue({ code: 'custom', path: ['mappings', index, 'header'], message: 'Use a distinct named source header for each mapping.' });
    }
    headers.add(key);
    if (field === 'ignore') continue;
    if (!available.has(field) || fields.has(field)) {
      context.addIssue({ code: 'custom', path: ['mappings', index, 'field'], message: 'Map each available destination field at most once.' });
    }
    fields.add(field);
  }
  for (const { field, required } of available.values()) {
    if (required && !fields.has(field)) {
      context.addIssue({ code: 'custom', path: ['mappings'], message: `Add the required ${field} mapping.` });
    }
  }
});

export type SupplierPreset = z.infer<typeof supplierPresetSchema>;

export function createSupplierPreset(name: string, target: SupplierMapperTarget, pricing: SupplierMapperPricing,
  columns: readonly SupplierMapperColumn[]): SupplierPreset {
  if (columns.some(({ disposition }) => disposition === 'ambiguous')) {
    throw new Error('Resolve ambiguous supplier columns before saving the preset.');
  }
  const mappings: SupplierPreset['mappings'] = [];
  for (const { sourceHeader, disposition, field, confirmed } of columns) {
    if (disposition === 'mapped' && field !== null) mappings.push({ header: sourceHeader, field });
    if (disposition === 'ignored' && confirmed) mappings.push({ header: sourceHeader, field: 'ignore' });
  }
  const preset = supplierPresetSchema.parse({ version: supplierPresetVersion, name, target, pricing, mappings });
  resolveMappings(preset, columns.map(({ sourceHeader }) => sourceHeader));
  return preset;
}

export function serializeSupplierPreset(preset: SupplierPreset): string {
  const value = JSON.stringify(supplierPresetSchema.parse(preset), null, 2) + '\n';
  if (encoder.encode(value).byteLength > maxSupplierPresetBytes) throw new Error('The supplier preset exceeds 512,000 bytes.');
  return value;
}

export function deserializeSupplierPreset(source: string | Uint8Array): SupplierPreset {
  const byteLength = typeof source === 'string' ? encoder.encode(source).byteLength : source.byteLength;
  if (byteLength > maxSupplierPresetBytes) throw new Error('The supplier preset exceeds 512,000 bytes.');
  const value = typeof source === 'string' ? source : new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(source);
  const json = value.replace(/^\uFEFF/, '');
  const parsed: unknown = JSON.parse(json);
  if (hasDuplicateKeys(json)) throw new Error('Duplicate JSON keys are not allowed in supplier presets.');
  return supplierPresetSchema.parse(parsed);
}

function resolveMappings(preset: SupplierPreset, headers: readonly string[]) {
  const keyPositions = new Map<string, number[]>();
  for (const [index, header] of headers.entries()) {
    const key = normalizeSupplierHeader(header);
    const positions = keyPositions.get(key) ?? [];
    positions.push(index);
    keyPositions.set(key, positions);
  }
  const overrides: Record<number, SupplierMapperField | 'ignore'> = {};
  for (const { header, field } of preset.mappings) {
    const positions = keyPositions.get(normalizeSupplierHeader(header));
    if (positions && positions.length > 1) throw new Error(`The saved header “${header}” is ambiguous in this source.`);
    const position = positions?.[0];
    if (position === undefined || headers[position] !== header) throw new Error(`The saved header “${header}” is missing from this source.`);
    overrides[position + 1] = field;
  }
  return overrides;
}

export function applySupplierPreset(value: SupplierPreset, headers: readonly string[]) {
  const preset = supplierPresetSchema.parse(value);
  return { target: preset.target, pricing: preset.pricing, overrides: resolveMappings(preset, headers) };
}
