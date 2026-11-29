import { useCallback, useState } from 'react';
import type { ReorderForecastIssue } from '../../../core/reorder-forecast/types';
import { PAGE_SIZE, Pagination, usePagination } from '../Pagination';
import { useWorkerPage } from '../useWorkerPage';
import type { ForecastColumn, ForecastSort, ForecastSummary, ForecastWorker } from './forecastWorker';

const METRICS = [
  ['critical', 'Critical Stockouts'],
  ['warning', 'At Reorder Point'],
  ['healthy', 'Healthy SKUs'],
  ['slowMovers', 'Slow Movers'],
] as const;
const COLUMNS = [
  ['sku', 'SKU'], ['risk', 'Risk'], ['location', 'Location'], ['available', 'Available'],
  ['leadTimeDays', 'Lead Time Days'], ['safetyStock', 'Safety Stock'], ['reorderPoint', 'Reorder Point'],
  ['targetStock', 'Target Stock'], ['daysOfCover', 'Days of Cover'],
] as const satisfies ReadonlyArray<readonly [ForecastColumn, string]>;
const RISK_LABELS = { CRITICAL: 'Critical', WARNING: 'Warning', HEALTHY: 'Healthy', SLOW_MOVER: 'Slow mover' };

export function ForecastTotals({ summary }: { summary: ForecastSummary['summary'] }) {
  return (
    <dl className="delta-metrics forecast-metrics" aria-label="Forecast risk totals">
      {METRICS.map(([key, label]) => <div key={key} data-risk={key}><dt>{label}</dt><dd>{summary[key].toLocaleString('en-US')}</dd></div>)}
    </dl>
  );
}

export function ForecastRows({ worker, count }: { worker: ForecastWorker; count: number }) {
  const [sort, setSort] = useState<ForecastSort>({ column: 'sku', direction: 'ascending' });
  const page = usePagination(count);
  const read = useCallback(() => worker.request({ type: 'rows', sort, page: page.page, pageSize: PAGE_SIZE }),
    [worker, sort, page.page]);
  const data = useWorkerPage(read);

  return (
    <>
      <div className="table-scroll forecast-table-scroll" role="region" aria-label="Replenishment forecast rows" tabIndex={0}>
        <table className="forecast-table" aria-label="Replenishment forecast">
          <thead>
            <tr>
              {COLUMNS.map(([column, label]) => (
                <th key={column} scope="col" aria-sort={sort.column === column ? sort.direction : undefined}>
                  <button type="button" className="text-button forecast-sort" onClick={() => {
                    setSort({ column, direction: sort.column === column && sort.direction === 'ascending' ? 'descending' : 'ascending' });
                    page.setPage(0);
                  }}>
                    {label}{sort.column === column ? <span aria-hidden="true">{sort.direction === 'ascending' ? ' ↑' : ' ↓'}</span> : null}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody aria-busy={!data}>
            {data?.page?.rows.map((row) => (
              <tr key={row.velocityLine}>
                <th scope="row"><code>{row.sku}</code></th>
                <td><span className="delta-row-status forecast-risk" data-risk={row.risk}>{RISK_LABELS[row.risk]}</span></td>
                <td>{row.location ?? '—'}</td>
                <td>{row.available.toString()}</td>
                <td>{row.leadTimeDays.toString()}</td>
                <td>{row.safetyStock.toString()}</td>
                <td>{row.reorderPoint.toString()}</td>
                <td>{row.targetStock.toString()}</td>
                <td>{row.daysOfCover ?? 'No Sales'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data?.error ? <p className="file-message file-error" role="alert">{data.error}</p> : null}
      <Pagination state={page} total={count} label="Forecast pages" />
    </>
  );
}

export function ForecastIssues({ worker, count, velocity, supplier, sheet }: {
  worker: ForecastWorker; count: number; velocity?: string; supplier?: string; sheet?: string;
}) {
  const page = usePagination(count);
  const read = useCallback(() => worker.request({ type: 'issues', page: page.page, pageSize: PAGE_SIZE }), [worker, page.page]);
  const data = useWorkerPage(read);
  const origins = {
    velocity: velocity ? `Velocity CSV (${velocity})` : 'Velocity CSV',
    supplier: supplier ? `Supplier lead-time file (${supplier}${sheet ? ` · ${sheet}` : ''})` : 'Supplier lead-time file',
    run: 'Forecast settings',
  } satisfies Record<ReorderForecastIssue['source'], string>;

  return (
    <div className="delta-issues forecast-issues">
      <h4>Input checks ({count.toLocaleString('en-US')})</h4>
      {data?.error ? <p className="file-message file-error" role="alert">{data.error}</p> : data?.page ? (
        <ul className="inventory-issues" aria-label="Forecast diagnostics">
          {data.page.rows.map(({ source, code, message, line, lines, sku, location, column, value, related }, index) => {
            const physicalLines = lines?.length ? lines : line === undefined ? [] : [line];
            return (
              <li key={page.start + index} data-issue-code={code}>
                <p><strong>{origins[source]}{physicalLines.length ? ` · physical ${physicalLines.length === 1 ? 'line' : 'lines'} ${physicalLines.join(', ')}` : ''}</strong></p>
                <p>{message}</p>
                <p className="inventory-issue-evidence">
                  {sku !== undefined ? <span>SKU <code>{sku}</code></span> : null}
                  {location ? <span>Location <code>{location}</code></span> : null}
                  {column ? <span>Column <code>{column}</code></span> : null}
                  {value !== undefined ? <span>Value <code>{value || '(blank)'}</code></span> : null}
                </p>
                {related?.map((item) => (
                  <p className="field-help" key={`${item.source}-${item.line}`}>{origins[item.source]} · physical line {item.line}</p>
                ))}
              </li>
            );
          })}
        </ul>
      ) : <p className="field-help" role="status">Loading forecast diagnostics…</p>}
      <Pagination state={page} total={count} label="Forecast diagnostic pages" />
    </div>
  );
}
