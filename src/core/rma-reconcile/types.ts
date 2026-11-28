import type { SignoffBrand } from '../branding/signoff-brand';
import type { DetectedEncoding } from '../types';

export interface RmaSource {
  filename: string;
  bytes: Uint8Array;
}

export interface RmaInput {
  orders: RmaSource;
  inspection: RmaSource;
  refunds?: RmaSource;
  branding?: SignoffBrand;
}

export type RmaSourceRole = 'orders' | 'inspection' | 'refunds';
export type RmaGrade = 'resellable' | 'damaged' | 'quarantined';

export interface RmaIssue {
  source: RmaSourceRole | 'run';
  code: string;
  message: string;
  line?: number;
  lines?: number[];
  column?: string;
  value?: string;
  orderId?: string;
  rmaId?: string;
  sku?: string;
  currency?: string;
  ordersLines?: number[];
  inspectionLines?: number[];
  refundLines?: number[];
  expectedCents?: string;
  actualCents?: string;
  deltaCents?: string;
  soldQty?: string;
  returnedQty?: string;
}

export interface RmaSummary {
  refundSource: 'provided' | 'omitted';
  byCurrency: Array<{
    currency: string;
    paidGrossCents: string;
    refundGrossCents: string;
    restockingFeeCents: string;
    netRefundCents: string;
  }>;
  receivedUnits: string;
  resellableUnits: string;
  damagedUnits: string;
  quarantinedUnits: string;
}

interface RmaArtifacts {
  refundLedger: Uint8Array;
  restockDelta: Uint8Array;
  writeoffLedger: Uint8Array;
  html: string;
}

interface RmaRun {
  summary: RmaSummary;
  issues: RmaIssue[];
}

export type RmaResult = RmaRun & (
  | { status: 'ready'; files: RmaArtifacts & { audit: string } }
  | { status: 'blocked'; files: { [Key in keyof RmaArtifacts]: null } & { audit: string } }
);

export interface RmaFingerprint {
  filename: string;
  byteLength: number;
  sha256: string;
}

export interface RmaSourceEvidence {
  encoding: DetectedEncoding;
  headerLine: number | null;
  rowCount: number;
}

export interface OrderRow {
  line: number;
  orderId: string;
  sku: string;
  sold: bigint;
  paid: bigint;
  currency: string;
}

export interface InspectionRow {
  line: number;
  rmaId: string;
  orderId: string;
  sku: string;
  returned: bigint;
  grade: RmaGrade;
}

export interface RefundRow {
  line: number;
  refundId: string;
  rmaId: string;
  orderId: string;
  gross: bigint;
  fee: bigint;
  currency: string;
}
