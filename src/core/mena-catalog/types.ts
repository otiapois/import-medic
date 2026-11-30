import type { DiagnosticCategory, DiagnosticRowEvidence } from '../diagnostic-summary';

export type MenaCatalogPreset = 'salla-v1' | 'zid-v1';

export interface MenaCatalogSource {
  filename: string;
  bytes: Uint8Array;
}

export interface MenaCatalogInput {
  preset: MenaCatalogPreset;
  source: MenaCatalogSource;
  baseline?: MenaCatalogSource;
  maxChunkBytes?: number;
  maxRowsPerChunk?: number;
  strict?: boolean;
}

export interface MenaCatalogProgress {
  rowsParsed: number;
  percent: number;
}

export type MenaCatalogSeverity = 'BLOCKER' | 'REVIEW_REQUIRED' | 'SAFE_AUTO_FIX';

export interface MenaCatalogDiagnostic {
  severity: MenaCatalogSeverity;
  code: string;
  sourceRole: 'current' | 'baseline';
  sourceFile: string;
  rowNumber: number;
  column: string;
  sku: string;
  variant: string;
  message: string;
  before?: string;
  after?: string;
  applied?: boolean;
}

export interface MenaCatalogCsv extends MenaCatalogSource {
  rowCount: number;
}

export interface MenaCatalogPriceChange {
  sku: string;
  variant: string;
  currency: string;
  oldPrice: string;
  newPrice: string;
  previous: { sourceFile: string; rowNumber: number; column: string };
  current: { sourceFile: string; rowNumber: number; column: string };
}

export interface MenaCatalogFactCheck {
  html: string;
  json: string;
  changes: readonly MenaCatalogPriceChange[];
  complete: boolean;
}

export interface MenaCatalogSummary {
  rows: number;
  cleanRows: number;
  untouchedRows: number;
  exportedRows: number;
  withheldRows: number;
  blockers: number;
  reviewRequired: number;
  safeAutoFixes: number;
  omittedDiagnostics: number;
}

export interface MenaCatalogResult {
  status: 'ready' | 'partial' | 'blocked';
  summary: MenaCatalogSummary;
  diagnosticSummary: {
    filename: string;
    preset: MenaCatalogPreset;
    rows: DiagnosticRowEvidence;
    categories: readonly DiagnosticCategory[];
  };
  diagnostics: readonly MenaCatalogDiagnostic[];
  parts: readonly MenaCatalogCsv[];
  rollback: MenaCatalogCsv | null;
  rollbackStatus: 'available' | 'held' | 'no-baseline' | 'no-verified-price-changes' | 'over-limit';
  factCheck: MenaCatalogFactCheck | null;
}
