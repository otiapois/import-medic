import type { InlineRepairLedger, InlineRepairPatch, InlineRepairOperation, InlineRepairSuggestion } from '../../core/inline-repair/engine';
import type { MenaCatalogDiagnostic, MenaCatalogPreset, MenaCatalogProgress, MenaCatalogResult } from '../../core/mena-catalog/engine';
import type { WorkerDownload, WorkerPage } from '../../core/worker/protocol';

export type CatalogArtifact = 'pack' | 'rollback' | 'original-rollback' | 'inline-audit-csv' | 'audit' | 'factcheck-html' | 'factcheck-json' | 'diagnostic-html' | 'diagnostic-json' | number;
export type CatalogSeverity = MenaCatalogDiagnostic['severity'];
export type CatalogCheck = { type: 'check'; preset: MenaCatalogPreset; source: File; baseline?: File };
export type CatalogMutation = { type: 'apply'; patch: InlineRepairPatch } | { type: 'undo' } | { type: 'redo' };
export type CatalogFinding = { issue: MenaCatalogDiagnostic; suggestion?: InlineRepairSuggestion };
export type CatalogSummary = Pick<MenaCatalogResult, 'status' | 'summary' | 'rollbackStatus'> & {
  parts: { filename: string; rowCount: number; size: number }[];
  issueCounts: Record<CatalogSeverity, number>;
  factCheck: { complete: boolean; count: number; first: NonNullable<MenaCatalogResult['factCheck']>['changes'][number] | undefined } | null;
  inline: InlineRepairLedger['summary'];
};
export type CatalogEdit = { ok: true; result: CatalogSummary } | Extract<InlineRepairOperation, { ok: false }>;

export type CatalogRequest =
  | CatalogCheck
  | CatalogMutation
  | { type: 'issues'; severity?: CatalogSeverity; page: number; pageSize: number }
  | { type: 'download'; artifact: CatalogArtifact };

export interface CatalogResponses {
  check: CatalogSummary;
  apply: CatalogEdit;
  undo: CatalogEdit;
  redo: CatalogEdit;
  issues: WorkerPage<CatalogFinding>;
  download: WorkerDownload;
}

export type CatalogValue = CatalogResponses[keyof CatalogResponses];
export type CatalogMessage = { jobId: number; id: number; request: CatalogRequest };
export type CatalogReply = { ready: true } | { jobId: number; id: number } &
  ({ value: CatalogValue } | { error: string } | { progress: MenaCatalogProgress });

export interface CatalogSessionClient {
  request<R extends CatalogRequest>(request: R, onProgress?: (progress: MenaCatalogProgress) => void): Promise<CatalogResponses[R['type']]>;
}
