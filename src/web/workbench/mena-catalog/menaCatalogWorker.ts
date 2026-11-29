import type { MenaCatalogDiagnostic, MenaCatalogPreset, MenaCatalogResult } from '../../../core/mena-catalog/engine';
import type { WorkerDownload, WorkerPage } from '../../../core/worker/protocol';

export type CatalogArtifact = 'pack' | 'rollback' | 'audit' | 'factcheck-html' | 'factcheck-json' | 'diagnostic-html' | 'diagnostic-json' | number;
export type CatalogSeverity = MenaCatalogDiagnostic['severity'];
export type CatalogCheck = { type: 'check'; preset: MenaCatalogPreset; source: File; baseline?: File };
export type CatalogSummary = Pick<MenaCatalogResult, 'status' | 'summary' | 'rollbackStatus'> & {
  parts: { filename: string; rowCount: number; size: number }[];
  issueCounts: Record<CatalogSeverity, number>;
  factCheck: { complete: boolean; count: number; first: NonNullable<MenaCatalogResult['factCheck']>['changes'][number] | undefined } | null;
};

type Request =
  | CatalogCheck
  | { type: 'issues'; severity?: CatalogSeverity; page: number; pageSize: number }
  | { type: 'download'; artifact: CatalogArtifact };

interface Responses {
  check: CatalogSummary;
  issues: WorkerPage<MenaCatalogDiagnostic>;
  download: WorkerDownload;
}

type Value = Responses[keyof Responses];
export type CatalogMessage = { id: number; request: Request };
export type CatalogReply = { id: number } & ({ value: Value } | { error: string });

export class MenaCatalogWorker {
  private readonly worker = new Worker(new URL('./mena-catalog.worker.ts', import.meta.url), { type: 'module' });
  private readonly pending = new Map<number, { resolve: (value: Value) => void; reject: (error: Error) => void }>();
  private nextId = 0;
  private stopped?: Error;

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<CatalogReply>) => {
      const request = this.pending.get(data.id);
      if (!request) return;
      this.pending.delete(data.id);
      if ('error' in data) request.reject(new Error(data.error));
      else request.resolve(data.value);
    };
    this.worker.onerror = (event) => {
      event.preventDefault();
      this.terminate(new Error('The local catalog check stopped. Choose the files again to retry.'));
    };
    this.worker.onmessageerror = () => this.terminate(new Error('The local catalog check returned an unreadable result.'));
  }

  request<R extends Request>(request: R): Promise<Responses[R['type']]> {
    if (this.stopped) return Promise.reject(this.stopped);
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: (value) => resolve(value as Responses[R['type']]), reject });
      try {
        this.worker.postMessage({ id, request } satisfies CatalogMessage);
      } catch (error) {
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  terminate(error: Error = new DOMException('The catalog inputs changed.', 'AbortError')) {
    if (this.stopped) return;
    this.stopped = error;
    this.worker.terminate();
    for (const { reject } of this.pending.values()) reject(error);
    this.pending.clear();
  }
}
