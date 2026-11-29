import { buildReorderForecast, inspectReorderForecastSupplier } from '../../../core/reorder-forecast/engine';
import { reorderForecastFilenames, type ReorderForecastResult, type ReorderForecastRow } from '../../../core/reorder-forecast/types';
import type { ForecastColumn, ForecastMessage, ForecastReply, ForecastSort, ForecastSummary } from './forecastWorker';

const scope = self as unknown as {
  onmessage: (event: MessageEvent<ForecastMessage>) => void;
  postMessage: (reply: ForecastReply, transfer?: Transferable[]) => void;
};
const MIME = { csv: 'text/csv;charset=utf-8', audit: 'application/json;charset=utf-8', html: 'text/html;charset=utf-8' };
const RISK = { CRITICAL: 0, WARNING: 1, HEALTHY: 2, SLOW_MOVER: 3 };

let result: ReorderForecastResult | undefined;
let sorted: { sort: ForecastSort; rows: ReorderForecastRow[] } | undefined;

async function readFile(file: File) {
  return { filename: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

function sortValue(row: ReorderForecastRow, column: ForecastColumn) {
  switch (column) {
    case 'location': return row.location ?? '';
    case 'risk': return RISK[row.risk];
    case 'daysOfCover': return row.daysOfCover === null ? null : BigInt(row.daysOfCover.replace('.', ''));
    default: return row[column];
  }
}

function pageOf<T>(rows: readonly T[], page: number, pageSize: number) {
  const start = page * pageSize;
  return { rows: rows.slice(start, start + pageSize), total: rows.length, page };
}

scope.onmessage = ({ data: { id, request } }) => {
  void (async () => {
    try {
      if (request.type === 'worksheets') {
        const inspection = inspectReorderForecastSupplier(await readFile(request.file));
        scope.postMessage({ id, value: [...inspection.worksheetNames] });
        return;
      }
      if (request.type === 'build') {
        const [velocity, supplier] = await Promise.all([readFile(request.velocity), readFile(request.supplier)]);
        result = await buildReorderForecast({ velocity, supplier: { ...supplier, sheetName: request.sheetName }, options: request.options });
        sorted = undefined;
        const { status, summary, availabilityBasis, rows, issues } = result;
        const value = { status, summary, availabilityBasis, rowCount: rows.length, issueCount: issues.length } satisfies ForecastSummary;
        scope.postMessage({ id, value });
        return;
      }
      if (!result) throw new Error('Wait for the current forecast.');
      if (request.type === 'issues') {
        scope.postMessage({ id, value: pageOf(result.issues, request.page, request.pageSize) });
        return;
      }
      if (request.type === 'rows') {
        const { sort } = request;
        if (sorted?.sort.column !== sort.column || sorted.sort.direction !== sort.direction) {
          const rows = result.rows.slice().sort((first, second) => {
            const a = sortValue(first, sort.column), b = sortValue(second, sort.column);
            const order = a === b ? 0 : b === null || (a !== null && a < b) ? -1 : 1;
            return sort.direction === 'ascending' ? order : -order;
          });
          sorted = { sort, rows };
        }
        scope.postMessage({ id, value: pageOf(sorted.rows, request.page, request.pageSize) });
        return;
      }
      const { artifact } = request;
      const content = artifact === 'audit' ? result.files.audit : result.status === 'ready' ? result.files[artifact] : undefined;
      if (!content) throw new Error('This forecast file is held for review.');
      const bytes = content.slice().buffer;
      scope.postMessage({ id, value: { filename: reorderForecastFilenames[artifact], bytes, mime: MIME[artifact] } }, [bytes]);
    } catch (error) {
      scope.postMessage({ id, error: error instanceof Error ? error.message : 'The local forecast operation could not finish.' });
    }
  })();
};
