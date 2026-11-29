import type { ReorderForecastIssue, ReorderForecastOptions, ReorderForecastResult, ReorderForecastRow } from '../../../core/reorder-forecast/types';
import type { WorkerDownload, WorkerPage } from '../../../core/worker/protocol';

export type ForecastArtifact = 'csv' | 'audit' | 'html';
export type ForecastColumn = keyof Pick<ReorderForecastRow, 'sku' | 'location' | 'available' | 'leadTimeDays'
  | 'safetyStock' | 'reorderPoint' | 'targetStock' | 'daysOfCover' | 'risk'>;
export type ForecastSort = { column: ForecastColumn; direction: 'ascending' | 'descending' };
export type ForecastSummary = Pick<ReorderForecastResult, 'status' | 'availabilityBasis' | 'summary'> & {
  rowCount: number;
  issueCount: number;
};

type PageRequest = { page: number; pageSize: number };
type Request =
  | { type: 'worksheets'; file: File }
  | { type: 'build'; velocity: File; supplier: File; sheetName?: string; options: ReorderForecastOptions }
  | ({ type: 'rows'; sort: ForecastSort } & PageRequest)
  | ({ type: 'issues' } & PageRequest)
  | { type: 'download'; artifact: ForecastArtifact };

interface Responses {
  worksheets: string[];
  build: ForecastSummary;
  rows: WorkerPage<ReorderForecastRow>;
  issues: WorkerPage<ReorderForecastIssue>;
  download: WorkerDownload;
}

type Value = Responses[keyof Responses];
export type ForecastMessage = { id: number; request: Request };
export type ForecastReply = { id: number } & ({ value: Value } | { error: string });

export class ForecastWorker {
  private readonly worker = new Worker(new URL('./reorder-forecast.worker.ts', import.meta.url), { type: 'module' });
  private readonly pending = new Map<number, { resolve: (value: Value) => void; reject: (error: Error) => void }>();
  private nextId = 0;
  private stopped?: Error;

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<ForecastReply>) => {
      const request = this.pending.get(data.id);
      if (!request) return;
      this.pending.delete(data.id);
      if ('error' in data) request.reject(new Error(data.error));
      else request.resolve(data.value);
    };
    this.worker.onerror = (event) => {
      event.preventDefault();
      this.terminate(new Error('The local forecast worker stopped. Change a source or setting to try again.'));
    };
    this.worker.onmessageerror = () => this.terminate(new Error('The local forecast worker returned an unreadable result.'));
  }

  request<R extends Request>(request: R): Promise<Responses[R['type']]> {
    if (this.stopped) return Promise.reject(this.stopped);
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: (value) => resolve(value as Responses[R['type']]), reject });
      try {
        this.worker.postMessage({ id, request } satisfies ForecastMessage);
      } catch (error) {
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  terminate(error: Error = new DOMException('The forecast inputs changed.', 'AbortError')) {
    if (this.stopped) return;
    this.stopped = error;
    this.worker.terminate();
    for (const { reject } of this.pending.values()) reject(error);
    this.pending.clear();
  }
}
