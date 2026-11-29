import type { OrderPicklistInput, OrderPicklistResult } from '../../../core/order-picklist/engine';
import type { WorkerDownload, WorkerPage } from '../../../core/worker/protocol';

export type Channel = OrderPicklistInput['orders'][number]['channel'];
export type Artifact = keyof OrderPicklistResult['files'];
export type PickRow = Omit<OrderPicklistResult['rows'][number], 'sources'>;
export type ShortageRow = Omit<OrderPicklistResult['shortages'][number], 'sources'>;
export type IssueRow = OrderPicklistResult['issues'][number];
export type PicklistSummary = Pick<OrderPicklistResult, 'status' | 'summary'> & {
  rowCount: number;
  issueCount: number;
  holdIssueCount: number;
  shortageCount: number;
  available: Record<Artifact, boolean>;
};

type PageRequest = { page: number; pageSize: number };
type Request =
  | { type: 'build'; orders: { file: File; channel: Channel }[]; stock?: File;
      allowPartialPick: boolean; branding?: OrderPicklistInput['branding'] }
  | ({ type: 'rows' | 'issues' | 'shortages' } & PageRequest)
  | { type: 'download'; artifact: Artifact };

interface Responses {
  build: PicklistSummary;
  rows: WorkerPage<PickRow>;
  issues: WorkerPage<IssueRow>;
  shortages: WorkerPage<ShortageRow>;
  download: WorkerDownload;
}

type Value = Responses[keyof Responses];
export type PicklistMessage = { id: number; request: Request };
export type PicklistReply = { id: number } & ({ value: Value } | { error: string });

export class PicklistWorker {
  private readonly worker = new Worker(new URL('./order-picklist.worker.ts', import.meta.url), { type: 'module' });
  private readonly pending = new Map<number, { resolve: (value: Value) => void; reject: (error: Error) => void }>();
  private nextId = 0;
  private stopped?: Error;

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<PicklistReply>) => {
      const request = this.pending.get(data.id);
      if (!request) return;
      this.pending.delete(data.id);
      if ('error' in data) request.reject(new Error(data.error));
      else request.resolve(data.value);
    };
    this.worker.onerror = (event) => {
      event.preventDefault();
      this.terminate(new Error('The local pick list worker stopped. Change a source or setting to try again.'));
    };
    this.worker.onmessageerror = () => this.terminate(new Error('The local pick list worker returned an unreadable result.'));
  }

  request<R extends Request>(request: R): Promise<Responses[R['type']]> {
    if (this.stopped) return Promise.reject(this.stopped);
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: (value) => resolve(value as Responses[R['type']]), reject });
      try {
        this.worker.postMessage({ id, request } satisfies PicklistMessage);
      } catch (error) {
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  terminate(error: Error = new DOMException('The pick list inputs changed.', 'AbortError')) {
    if (this.stopped) return;
    this.stopped = error;
    this.worker.terminate();
    for (const { reject } of this.pending.values()) reject(error);
    this.pending.clear();
  }
}
