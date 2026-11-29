import { sha256 } from '../audit/custody';
import { signoffBrandSchema } from '../branding/signoff-brand';
import { quantity } from '../purchase-order/source';
import { parseWorkspaceProfile } from '../shopify-price-diff/workspace-profile';
import { forecastPlanHtml, thresholdCsv } from './output';
import { forecastKey, readForecastSupplier, readForecastVelocity } from './source';
import { reorderForecastDefaults, reorderForecastFilenames } from './types';
import type { ReorderForecastInput, ReorderForecastIssue, ReorderForecastResult, ReorderForecastRow, ReorderForecastSource } from './types';

export { inspectReorderForecastSupplier } from './source';
export { reorderForecastDefaults, reorderForecastFilenames } from './types';
export type * from './types';

const maxM22Units = BigInt(Number.MAX_SAFE_INTEGER);
const ceil = (numerator: bigint, denominator: bigint) => (numerator + denominator - 1n) / denominator;
const fingerprint = async ({ filename, bytes }: ReorderForecastSource) =>
  ({ filename, byteLength: bytes.byteLength, sha256: await sha256(bytes) });

type VelocityRow = ReturnType<typeof readForecastVelocity>['rows'][number];
type SupplierRow = ReturnType<typeof readForecastSupplier>['rows'][number];

function daysOfCover(available: bigint, period: bigint, units: bigint): string | null {
  if (units === 0n) return null;
  const numerator = available * period * 10n;
  const tenths = numerator / units;
  const twiceRemainder = 2n * (numerator % units);
  const rounded = twiceRemainder > units || (twiceRemainder === units && tenths % 2n === 1n) ? tenths + 1n : tenths;
  return `${rounded / 10n}.${rounded % 10n}`;
}

function forecastRows(velocity: VelocityRow[], supplier: SupplierRow[], issues: ReorderForecastIssue[]) {
  const bySku = new Map<string, Map<string | null, SupplierRow>>();
  for (const row of supplier) {
    let settings = bySku.get(row.sku);
    if (!settings) {
      settings = new Map();
      bySku.set(row.sku, settings);
    }
    settings.set(row.location, row);
  }

  const rows: ReorderForecastRow[] = [];
  const usedSettings = new Set<number>();
  const finalKeys = new Map<string, ReorderForecastRow[]>();
  for (const sales of velocity) {
    const { sku, line, location: salesLocation, available, unitsSold, periodDays } = sales;
    const candidates = bySku.get(sku);
    const context = { source: 'velocity' as const, line, sku, location: salesLocation };
    const settings = salesLocation === null ? (candidates?.size === 1 ? candidates.values().next().value : undefined)
      : candidates?.get(salesLocation) ?? candidates?.get(null);
    if (!settings) {
      const related = Array.from(candidates?.values() ?? [], entry => ({ source: 'supplier' as const, line: entry.line }));
      const ambiguous = salesLocation === null && candidates !== undefined;
      issues.push({ ...context, related, code: ambiguous ? 'ambiguous-supplier-location' : 'missing-supplier-match',
        message: ambiguous ? 'Specify the sales location. More than one supplier setting could apply to this SKU.'
          : 'No supplier setting matches the exact sales SKU and location.' });
      continue;
    }

    const { leadTimeDays, safetyBufferDays, targetCoverDays } = settings;
    const location = salesLocation ?? settings.location;
    const stock = BigInt(available);
    const units = BigInt(unitsSold);
    const period = BigInt(periodDays);
    const lead = BigInt(leadTimeDays);
    const demand = ceil(units * lead, period);
    const safety = ceil(units * BigInt(safetyBufferDays), period);
    const point = demand + safety;
    const unconstrainedTarget = ceil(units * (lead + BigInt(targetCoverDays)), period);
    const target = unconstrainedTarget < point ? point : unconstrainedTarget;
    if (target > maxM22Units) {
      issues.push({ ...context, location, code: 'threshold-out-of-range', column: 'Target Stock', value: String(target),
        related: [{ source: 'supplier', line: settings.line }],
        message: 'The calculated thresholds exceed the purchase order exact integer range.' });
      continue;
    }
    const risk = units === 0n && stock > 0n ? 'SLOW_MOVER' : stock <= demand ? 'CRITICAL' : stock <= point ? 'WARNING' : 'HEALTHY';
    const row: ReorderForecastRow = { sku, location, velocityLine: line, supplierLine: settings.line, available,
      unitsSold, periodDays, leadTimeDays, safetyBufferDays, targetCoverDays, daysOfCover: daysOfCover(stock, period, units),
      leadTimeDemand: Number(demand), safetyStock: Number(safety), reorderPoint: Number(point), targetStock: Number(target), risk };
    rows.push(row);
    usedSettings.add(settings.line);
    const key = forecastKey(sku, location);
    const matches = finalKeys.get(key);
    if (matches) matches.push(row);
    else finalKeys.set(key, [row]);
  }

  for (const matches of finalKeys.values()) if (matches.length > 1) {
    const [{ sku, location, velocityLine, supplierLine }] = matches;
    issues.push({ source: 'velocity', code: 'duplicate-final-sku-location', sku, location, line: velocityLine,
      lines: matches.map(row => row.velocityLine), related: [{ source: 'supplier', line: supplierLine }],
      message: 'More than one sales row resolves to this exact SKU and location.' });
  }
  const named = rows.find(row => row.location !== null);
  const unnamed = rows.filter(row => row.location === null);
  if (named && unnamed.length) {
    const [{ sku, velocityLine }] = unnamed;
    issues.push({ source: 'velocity', code: 'mixed-location-scope', line: velocityLine, sku, location: null,
      lines: unnamed.map(row => row.velocityLine), related: [{ source: 'velocity', line: named.velocityLine }],
      message: 'Specify a location for every row or use a single unnamed location. The purchase order input cannot mix the two.' });
  }
  return { rows, hasLocation: named !== undefined, unusedSupplierRows: supplier.length - usedSettings.size };
}

export async function buildReorderForecast({ velocity, supplier, options = {} }: ReorderForecastInput): Promise<ReorderForecastResult> {
  const issues: ReorderForecastIssue[] = [];
  const readDefault = (column: string, raw: string | undefined, fallback: number) => {
    if (raw === undefined) return fallback;
    const result = quantity(raw);
    if (result === null) issues.push({ source: 'run', code: 'invalid-default', column, value: raw,
      message: 'Enter a nonnegative whole number within the exact integer range.' });
    return result;
  };
  const settings = {
    safetyBufferDays: readDefault('Safety Buffer Days', options.defaultSafetyBufferDays, reorderForecastDefaults.safetyBufferDays),
    targetCoverDays: readDefault('Target Cover Days', options.defaultTargetCoverDays, reorderForecastDefaults.targetCoverDays),
  };
  const profile = options.workspaceProfile && parseWorkspaceProfile(options.workspaceProfile.bytes);
  if (profile && !profile.ok) issues.push(...profile.diagnostics.map(({ code, message }) => ({ source: 'run' as const, code, message })));
  if (options.branding !== undefined && !signoffBrandSchema.safeParse(options.branding).success) {
    issues.push({ source: 'run', code: 'invalid-branding', message: 'Use valid Workspace Profile branding settings.' });
  }
  const branding = profile?.ok ? profile.value.branding : options.branding;
  const sales = readForecastVelocity(velocity, issues);
  const terms = readForecastSupplier(supplier, {
    safetyBufferDays: settings.safetyBufferDays ?? reorderForecastDefaults.safetyBufferDays,
    targetCoverDays: settings.targetCoverDays ?? reorderForecastDefaults.targetCoverDays,
  }, issues);
  const forecast = issues.length === 0 ? forecastRows(sales.rows, terms.rows, issues) : null;
  const { availabilityBasis } = sales;
  const availabilityNote = availabilityBasis === 'assumed-zero'
    ? 'The sales file has no stock column. Available stock was assumed to be 0 for every SKU. Check current stock before ordering.'
    : availabilityBasis === 'reported' ? 'Available stock comes from the sales velocity file.' : null;
  const [velocityCustody, supplierCustody, workspaceProfile] = await Promise.all([
    fingerprint(velocity), fingerprint(supplier), options.workspaceProfile && fingerprint(options.workspaceProfile),
  ]);
  const inputs = {
    velocity: velocityCustody,
    supplier: { ...supplierCustody, requestedSheet: supplier.sheetName ?? null, selectedSheet: terms.selectedWorksheet },
    ...(workspaceProfile && { workspaceProfile }),
  };
  const summary = { critical: 0, warning: 0, healthy: 0, slowMovers: 0 };
  const audit = (status: ReorderForecastResult['status'], rows: ReorderForecastRow[], outputs: Record<string, Awaited<ReturnType<typeof fingerprint>>> = {}) =>
    new TextEncoder().encode(JSON.stringify({
      version: 1, status, availabilityBasis, availabilityNote, settings, summary, rows, issues,
      unusedSupplierRows: status === 'ready' ? forecast!.unusedSupplierRows : null,
      custody: { ...inputs, outputs },
    }, null, 2) + '\n');
  const review = { availabilityBasis, summary, issues };

  if (issues.length || forecast === null) {
    return { ...review, status: 'blocked', rows: [], files: { audit: audit('blocked', []) } };
  }
  const { rows, hasLocation } = forecast;
  const csv = thresholdCsv(rows, hasLocation);
  if (csv === null) {
    issues.push({ source: 'run', code: 'artifact-roundtrip-failed', message: 'The thresholds CSV failed exact local readback.' });
    return { ...review, status: 'blocked', rows: [], files: { audit: audit('blocked', []) } };
  }
  const counters = { CRITICAL: 'critical', WARNING: 'warning', HEALTHY: 'healthy', SLOW_MOVER: 'slowMovers' } as const;
  for (const row of rows) summary[counters[row.risk]]++;
  const csvCustody = await fingerprint({ filename: reorderForecastFilenames.csv, bytes: csv });
  const html = forecastPlanHtml(rows, hasLocation, availabilityNote!, [
    [velocity.filename, velocityCustody.sha256],
    [supplier.filename, supplierCustody.sha256],
    ...(workspaceProfile ? [[workspaceProfile.filename, workspaceProfile.sha256] as const] : []),
    [csvCustody.filename, csvCustody.sha256],
  ], branding);
  const htmlCustody = await fingerprint({ filename: reorderForecastFilenames.html, bytes: html });
  return { ...review, status: 'ready', rows, files: { csv, html, audit: audit('ready', rows, { csv: csvCustody, html: htmlCustody }) } };
}
