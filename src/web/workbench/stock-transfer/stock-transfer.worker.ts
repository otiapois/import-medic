import { buildStockTransfer, inspectStockTransferBaseline, inspectStockTransferRules, stockTransferFilenames } from '../../../core/stock-transfer/engine';
import type { StockTransferArtifact, StockTransferMessage, StockTransferReply, TransferLine, TransferSummary } from './stockTransferWorker';

const scope = globalThis as unknown as {
  onmessage: (event: MessageEvent<StockTransferMessage>) => void;
  postMessage: (reply: StockTransferReply, transfer?: Transferable[]) => void;
};

const FORMATS = {
  update: ['updateCsv', 'text/csv;charset=utf-8'],
  rollback: ['rollbackCsv', 'text/csv;charset=utf-8'],
  pickList: ['pickListCsv', 'text/csv;charset=utf-8'],
  html: ['slipHtml', 'text/html;charset=utf-8'],
  audit: ['auditJson', 'application/json;charset=utf-8'],
} as const;
const artifactNames = Object.keys(FORMATS) as StockTransferArtifact[];
let result: Awaited<ReturnType<typeof buildStockTransfer>> | undefined;
let laneRows: TransferLine[] = [];

async function readSource(file: File) {
  return { filename: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

function readPage<T>(rows: readonly T[], page: number, pageSize: number) {
  const start = page * pageSize;
  return { rows: rows.slice(start, start + pageSize), total: rows.length, page };
}

scope.onmessage = async ({ data: { id, request } }) => {
  try {
    switch (request.type) {
      case 'inspectBaseline': {
        const { locations, issues } = await inspectStockTransferBaseline(await readSource(request.file));
        scope.postMessage({ id, value: { locations, issueCount: issues.length } });
        return;
      }
      case 'worksheets': {
        const { sheetNames } = await inspectStockTransferRules(await readSource(request.file));
        scope.postMessage({ id, value: sheetNames });
        return;
      }
      case 'build': {
        const { baseline, rules, sheetName, options } = request.job;
        const [baselineSource, rulesSource] = await Promise.all([readSource(baseline), rules ? readSource(rules) : undefined]);
        result = await buildStockTransfer(baselineSource, rulesSource && { ...rulesSource, sheetName }, options);
        const lanes = new Map<string, TransferLine[]>();
        let units = 0n;
        for (const line of result.transfers) {
          const key = JSON.stringify([line.fromLocation, line.toLocation]);
          const existing = lanes.get(key);
          if (existing) existing.push(line);
          else lanes.set(key, [line]);
          units += line.quantity;
        }
        laneRows = [...lanes.values()].flat();
        const plan = result;
        const value = {
          status: plan.status,
          artifacts: artifactNames.filter((artifact) => plan[FORMATS[artifact][0]] != null
            && (plan.status !== 'blocked' || artifact === 'audit')),
          transferCount: laneRows.length,
          laneCount: lanes.size,
          units,
          conservedSkuCount: plan.conservation.length,
          deficitCount: plan.unmetDeficits.length,
          issueCount: plan.issues.length,
        } satisfies TransferSummary;
        scope.postMessage({ id, value });
        return;
      }
    }
    if (!result) throw new Error('Build a stock transfer plan before requesting its results.');
    if (request.type === 'download') {
      const { artifact } = request;
      const [field, mime] = FORMATS[artifact];
      const content = result.status === 'blocked' && artifact !== 'audit' ? null : result[field];
      if (content == null) throw new Error('This download is unavailable for the current stock transfer plan.');
      const bytes = typeof content === 'string' ? new TextEncoder().encode(content).buffer : new Uint8Array(content).buffer;
      scope.postMessage({ id, value: { filename: stockTransferFilenames[artifact], mime, bytes } }, [bytes]);
      return;
    }
    const { type, page, pageSize } = request;
    const value = type === 'transfers' ? readPage(laneRows, page, pageSize)
      : type === 'deficits' ? readPage(result.unmetDeficits, page, pageSize)
      : readPage(result.issues, page, pageSize);
    scope.postMessage({ id, value });
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : 'The local stock transfer plan could not finish.' });
  }
};
