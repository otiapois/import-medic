import type { SignoffBrand } from '../branding/signoff-brand';

export const orderPicklistChannels = ['shopify-orders', 'woocommerce-orders', 'amazon-orders', 'salla-orders'] as const;
export type OrderPicklistChannel = typeof orderPicklistChannels[number];

export interface OrderPicklistFile {
  filename: string;
  bytes: Uint8Array;
}

export interface OrderPicklistSource extends OrderPicklistFile {
  channel: OrderPicklistChannel;
}

export interface OrderPicklistInput {
  orders: readonly OrderPicklistSource[];
  stock?: OrderPicklistFile;
  allowPartialPick?: boolean;
  branding?: SignoffBrand;
}

export interface OrderPicklistLine {
  channel: OrderPicklistChannel;
  filename: string;
  sourceIndex: number;
  line: number;
  orderId: string;
  sku: string;
  lineId?: string;
  quantity: string;
}

export interface OrderPicklistRow {
  bin: string;
  sku: string;
  totalUnitsToPick: string;
  channelBreakdown: Partial<Record<OrderPicklistChannel, string>>;
  availableStock: string | null;
  remainingAfterPick: string | null;
  orderCount: number;
  sources: OrderPicklistLine[];
}

export interface OrderPicklistShortage {
  sku: string;
  bin: string;
  demand: string;
  availableStock: string;
  shortfall: string;
  stockBasis: 'listed' | 'missing';
  sources: OrderPicklistLine[];
}

export interface OrderPicklistIssue {
  code: string;
  message: string;
  severity: 'hold' | 'shortage' | 'info';
  filename?: string;
  channel?: OrderPicklistChannel;
  sourceIndex?: number;
  line?: number;
  column?: string;
  value?: string;
  orderId?: string;
  sku?: string;
  related?: OrderPicklistLine[];
}

export interface OrderPicklistSummary {
  totalOrders: number;
  totalUnitsToPick: string;
  distinctSkus: number;
  shortageCount: number;
  duplicateCount: number;
  totalValidUnits: string;
  withheldDemandUnits: string;
  shortfallUnits: string;
  stockBasis: 'provided' | 'omitted';
}

export interface OrderPicklistResult {
  status: 'ready' | 'partial' | 'blocked';
  summary: OrderPicklistSummary;
  rows: OrderPicklistRow[];
  issues: OrderPicklistIssue[];
  shortages: OrderPicklistShortage[];
  files: {
    picklist: Uint8Array | null;
    exceptions: Uint8Array;
    shortages: Uint8Array | null;
    audit: string;
    html: string | null;
  };
}
