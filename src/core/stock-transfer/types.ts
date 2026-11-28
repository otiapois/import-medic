import type { SignoffBrand } from '../branding/signoff-brand';
import type { FormulaGuardCell } from '../formula-guard';
import type { InventoryFingerprint, InventorySource } from '../inventory-sync/types';

export type StockTransferSource = InventorySource;
export type StockTransferRulesSource = StockTransferSource & { sheetName?: string };

export interface StockTransferOptions {
  donorLocations?: readonly string[];
  recipientLocations?: readonly string[];
  donorPriority?: readonly string[];
  safetyReserve?: string;
  targetStock?: string;
  casePack?: string;
  minTransferQty?: string;
  branding?: SignoffBrand;
}

export interface StockTransferIssue {
  code: string;
  source: 'baseline' | 'rules' | 'run';
  message: string;
  line?: number;
  lines?: number[];
  sku?: string;
  location?: string;
  column?: string;
  value?: string;
}

export interface StockTransferRules {
  safetyReserve: bigint;
  targetStock: bigint;
  casePack: bigint;
  minTransferQty: bigint;
}

export interface StockTransferInventoryRow {
  sku: string;
  location: string;
  line: number;
  onHandRaw: string;
  onHandBefore: bigint;
  onHandAfter: bigint;
  availableBefore: bigint;
  availableAfter: bigint;
  availabilityBasis: 'explicit' | 'derived';
  committed: bigint | null;
  unavailable: bigint | null;
  incoming: bigint | null;
  pendingOnHandNew: string | null;
  rules: StockTransferRules;
  ruleLine?: number;
}

export interface StockTransferRow {
  transferId: string;
  sku: string;
  fromLocation: string;
  toLocation: string;
  quantity: bigint;
  donorBefore: bigint;
  donorAfter: bigint;
  recipientBefore: bigint;
  recipientAfter: bigint;
  donorOnHandBefore: bigint;
  donorOnHandAfter: bigint;
  recipientOnHandBefore: bigint;
  recipientOnHandAfter: bigint;
}

export interface StockTransferUnmetDeficit {
  sku: string;
  location: string;
  line: number;
  targetStock: bigint;
  available: bigint;
  quantity: bigint;
}

export interface StockTransferConservation {
  sku: string;
  before: bigint;
  after: bigint;
  drift: bigint;
}

export interface StockTransferCustody {
  baseline: InventoryFingerprint;
  rules?: InventoryFingerprint;
  outputs: InventoryFingerprint[];
}

export interface StockTransferResult {
  status: 'ready' | 'no-changes' | 'blocked';
  issues: StockTransferIssue[];
  transfers: StockTransferRow[];
  unmetDeficits: StockTransferUnmetDeficit[];
  conservation: StockTransferConservation[];
  inventory: StockTransferInventoryRow[];
  pickListCsv: Uint8Array<ArrayBuffer> | null;
  updateCsv: Uint8Array<ArrayBuffer> | null;
  rollbackCsv: Uint8Array<ArrayBuffer> | null;
  auditJson: string;
  slipHtml: string | null;
  custody: StockTransferCustody;
  verification: {
    checked: boolean;
    restoredRows: number;
    unchangedRows: number;
    pickListChecked: boolean;
    neutralized: FormulaGuardCell[];
  };
}
