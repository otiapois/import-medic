import type { SignoffBrand } from '../branding/signoff-brand';

export const reorderForecastDefaults = { safetyBufferDays: 7, targetCoverDays: 14 } as const;
export const reorderForecastFilenames = {
  csv: 'replenishment-thresholds.csv',
  audit: 'reorder-forecast-audit.json',
  html: 'replenishment-forecast-plan.html',
} as const;

export interface ReorderForecastSource {
  filename: string;
  bytes: Uint8Array;
}

export interface ReorderForecastSupplier extends ReorderForecastSource {
  sheetName?: string;
}

export interface ReorderForecastOptions {
  defaultSafetyBufferDays?: string;
  defaultTargetCoverDays?: string;
  branding?: SignoffBrand;
  workspaceProfile?: ReorderForecastSource;
}

export interface ReorderForecastInput {
  velocity: ReorderForecastSource;
  supplier: ReorderForecastSupplier;
  options?: ReorderForecastOptions;
}

export type ReorderForecastAvailabilityBasis = 'reported' | 'assumed-zero';
export type ReorderForecastRisk = 'CRITICAL' | 'WARNING' | 'HEALTHY' | 'SLOW_MOVER';

export interface ReorderForecastIssue {
  source: 'velocity' | 'supplier' | 'run';
  code: string;
  message: string;
  line?: number;
  lines?: number[];
  sku?: string;
  location?: string | null;
  column?: string;
  value?: string;
  related?: { source: 'velocity' | 'supplier'; line: number }[];
}

export interface ReorderForecastRow {
  sku: string;
  location: string | null;
  velocityLine: number;
  supplierLine: number;
  available: number;
  unitsSold: number;
  periodDays: number;
  leadTimeDays: number;
  safetyBufferDays: number;
  targetCoverDays: number;
  leadTimeDemand: number;
  safetyStock: number;
  reorderPoint: number;
  targetStock: number;
  daysOfCover: string | null;
  risk: ReorderForecastRisk;
}

interface ReorderForecastReview {
  availabilityBasis: ReorderForecastAvailabilityBasis | null;
  summary: { critical: number; warning: number; healthy: number; slowMovers: number };
  rows: ReorderForecastRow[];
  issues: ReorderForecastIssue[];
}

export type ReorderForecastResult = ReorderForecastReview & (
  | { status: 'ready'; files: { audit: Uint8Array; csv: Uint8Array; html: Uint8Array } }
  | { status: 'blocked'; files: { audit: Uint8Array } }
);
