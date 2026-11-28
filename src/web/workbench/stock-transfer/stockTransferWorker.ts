import type { StockTransferIssue, StockTransferOptions, buildStockTransfer, stockTransferFilenames } from '../../../core/stock-transfer/engine';
import type { WorkerDownload, WorkerPage } from '../../../core/worker/protocol';

type Plan = Awaited<ReturnType<typeof buildStockTransfer>>;
export type StockTransferArtifact = keyof typeof stockTransferFilenames;
export type TransferLine = Plan['transfers'][number];
export type TransferDeficit = Plan['unmetDeficits'][number];
export type TransferBaselineInspection = { locations: string[]; issueCount: number };
export type TransferJob = { baseline: File; rules?: File; sheetName?: string; options: StockTransferOptions };
export type TransferSummary = {
  status: Plan['status'];
  artifacts: StockTransferArtifact[];
  transferCount: number;
  laneCount: number;
  units: bigint;
  conservedSkuCount: number;
  deficitCount: number;
  issueCount: number;
};

type Request =
  | { type: 'inspectBaseline'; file: File }
  | { type: 'worksheets'; file: File }
  | { type: 'build'; job: TransferJob }
  | { type: 'transfers' | 'deficits' | 'issues'; page: number; pageSize: number }
  | { type: 'download'; artifact: StockTransferArtifact };

interface Responses {
  inspectBaseline: TransferBaselineInspection;
  worksheets: string[];
  build: TransferSummary;
  transfers: WorkerPage<TransferLine>;
  deficits: WorkerPage<TransferDeficit>;
  issues: WorkerPage<StockTransferIssue>;
  download: WorkerDownload;
}

type Value = Responses[keyof Responses];
export type StockTransferMessage = { id: number; request: Request };
export type StockTransferReply = { id: number } & ({ value: Value } | { error: string });

export class StockTransferWorker {
  private readonly worker = new Worker(new URL('./stock-transfer.worker.ts', import.meta.url), { type: 'module' });
  private readonly pending = new Map<number, { resolve: (value: Value) => void; reject: (error: Error) => void }>();
  private nextId = 0;
  private stopped?: Error;

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<StockTransferReply>) => {
      const request = this.pending.get(data.id);
      if (!request) return;
      this.pending.delete(data.id);
      if ('error' in data) request.reject(new Error(data.error));
      else request.resolve(data.value);
    };
    this.worker.onerror = (event) => {
      event.preventDefault();
      this.terminate(new Error('The local stock transfer worker stopped. Try building the plan again.'));
    };
    this.worker.onmessageerror = () => this.terminate(new Error('The local stock transfer worker returned an unreadable result.'));
  }

  request<R extends Request>(request: R): Promise<Responses[R['type']]> {
    if (this.stopped) return Promise.reject(this.stopped);
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: (value) => resolve(value as Responses[R['type']]), reject });
      try {
        this.worker.postMessage({ id, request } satisfies StockTransferMessage);
      } catch (error) {
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  terminate(error: Error = new DOMException('The stock transfer inputs changed.', 'AbortError')) {
    if (this.stopped) return;
    this.stopped = error;
    this.worker.terminate();
    for (const { reject } of this.pending.values()) reject(error);
    this.pending.clear();
  }
}
