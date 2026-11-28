import type { SignoffBrand } from '../branding/signoff-brand';
import type { DetectedEncoding } from '../types';

export const vatPresetIds = ['uk', 'uae', 'ksa', 'eu-france', 'au', 'demo'] as const;
export type VatPresetId = typeof vatPresetIds[number];

export interface VatSource {
  filename: string;
  bytes: Uint8Array;
}

export interface VatInput {
  ledger: VatSource;
  schedule: { preset: VatPresetId } | { file: VatSource };
  allowSequenceGaps?: boolean;
  allowOneCentTolerance?: boolean;
  branding?: SignoffBrand;
}

export interface VatRate {
  jurisdiction: string;
  taxCode: string;
  rateBps: number;
}

export interface VatGap {
  prefix: string;
  first: string;
  last: string;
  firstSlot: string;
  lastSlot: string;
  count: string;
  displayWidth: number | null;
  missingNumbers: string[] | null;
}

export type VatIssueCode = 'invalid-encoding' | 'empty-source' | 'invalid-csv' | 'duplicate-column' | 'unknown-column' |
  'missing-column' | 'missing-records' | 'invalid-row-width' | 'invalid-invoice-number' | 'invalid-issue-date' |
  'invalid-document-type' | 'invalid-jurisdiction' | 'invalid-tax-code' | 'invalid-currency' | 'invalid-amount' |
  'invalid-rate-schedule' | 'duplicate-scheduled-rate' | 'unknown-tax-code' | 'document-sign' | 'unbalanced-amounts' |
  'rate-mismatch' | 'rate-tolerance-applied' | 'sequence-gap' | 'duplicate-invoice-number' | 'duplicate-sequence-slot' |
  'date-inversion' | 'artifact-roundtrip-failed';

export interface VatIssue {
  code: VatIssueCode;
  message: string;
  severity: 'hold' | 'accepted';
  line?: number;
  lines?: number[];
  column?: string;
  value?: string;
  invoiceNumber?: string;
  invoiceNumbers?: string[];
  issueDates?: string[];
  expectedCents?: string;
  actualCents?: string;
  deltaCents?: string;
  rateBps?: number;
  range?: VatGap;
  pairs?: Array<[number, number]> | null;
  pairCount?: string;
  slot?: string;
  prefix?: string;
}

export interface VatBucket {
  currency: string;
  jurisdiction: string;
  taxCode: string;
  rateBps: number;
  docCount: number;
  netCents: string;
  taxCents: string;
  grossCents: string;
}

export interface VatSequenceSummary {
  seriesCount: number;
  gapCount: number;
  missingCount: string;
  duplicateCount: number;
  inversionCount: number;
}

export interface VatOptions {
  allowSequenceGaps: boolean;
  toleranceCents: 0 | 1;
}

export interface VatSummary {
  rowCount: number;
  verifiedRowCount: number;
  scheduleLabel: string;
  buckets: VatBucket[];
  sequence: VatSequenceSummary;
  options: VatOptions;
}

interface VatArtifacts {
  filingSummary: Uint8Array;
  register: Uint8Array;
  html: string;
}

export interface VatFingerprint {
  filename: string;
  byteLength: number;
  sha256: string;
}

export interface VatCustody {
  inputs: { ledger: VatFingerprint; rateSchedule: VatFingerprint };
  outputs: Partial<Record<keyof VatArtifacts, VatFingerprint>>;
}

export type VatResult = { issues: VatIssue[]; summary: VatSummary; custody: VatCustody } & (
  | { status: 'ready'; files: VatArtifacts & { audit: string } }
  | { status: 'blocked'; files: { [Key in keyof VatArtifacts]: null } & { audit: string } }
);

export interface VatSourceEvidence {
  encoding: DetectedEncoding;
  headerLine: number | null;
  rowCount: number;
}

export interface VatIdentity {
  line: number;
  invoiceNumber: string;
  prefix: string;
  slot: bigint;
  digits: string;
  issueDate?: string;
}

export interface VatLedgerRow extends VatRateKey {
  line: number;
  invoiceNumber: string;
  issueDate: string;
  documentType: 'invoice' | 'credit-note';
  currency: string;
  net: bigint;
  tax: bigint;
  gross: bigint;
}

export type VatRateKey = Pick<VatRate, 'jurisdiction' | 'taxCode'>;
export type VatCheckedRow = VatLedgerRow & { rateBps: number; expectedTax: bigint; taxDelta: bigint };
