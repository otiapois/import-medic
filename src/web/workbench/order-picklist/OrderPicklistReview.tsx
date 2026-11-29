import { useCallback } from 'react';
import { PAGE_SIZE, Pagination, usePagination } from '../Pagination';
import { useWorkerPage } from '../useWorkerPage';
import type { Channel, PicklistSummary, PicklistWorker } from './picklistWorker';

export const CHANNEL_LABELS = {
  'shopify-orders': 'Shopify',
  'woocommerce-orders': 'WooCommerce',
  'amazon-orders': 'Amazon',
  'salla-orders': 'Salla',
} satisfies Record<Channel, string>;

export function PicklistTotals({ summary }: { summary: PicklistSummary['summary'] }) {
  return (
    <dl className="delta-metrics order-picklist-metrics" aria-label="Warehouse pick list totals">
      <div><dt>Orders</dt><dd>{summary.totalOrders}</dd></div>
      <div><dt>Distinct SKUs</dt><dd>{summary.distinctSkus}</dd></div>
      <div><dt>Total demand</dt><dd>{summary.totalValidUnits}</dd></div>
      <div><dt>Units to pick</dt><dd>{summary.totalUnitsToPick}</dd></div>
      <div><dt>Held units</dt><dd>{summary.withheldDemandUnits}</dd></div>
      <div data-attention={summary.shortageCount > 0}><dt>Short SKUs</dt><dd>{summary.shortageCount}</dd></div>
      <div data-attention={summary.duplicateCount > 0}><dt>Duplicate lines</dt><dd>{summary.duplicateCount}</dd></div>
    </dl>
  );
}

export function PickRows({ worker, count }: { worker: PicklistWorker; count: number }) {
  const page = usePagination(count);
  const read = useCallback(() => worker.request({ type: 'rows', page: page.page, pageSize: PAGE_SIZE }), [worker, page.page]);
  const data = useWorkerPage(read);
  return (
    <>
      <div className="table-scroll order-picklist-table" role="region" aria-label="Bin-sorted pick rows" tabIndex={0}>
        <table aria-label="Warehouse picks by bin">
          <thead><tr>
            <th scope="col" aria-sort="ascending">Bin</th><th scope="col">SKU</th><th scope="col">Units to pick</th>
            <th scope="col">Channel units</th><th scope="col">Available</th><th scope="col">After pick</th><th scope="col">Orders</th>
          </tr></thead>
          <tbody aria-busy={!data}>
            {data?.page?.rows.map((row) => (
              <tr key={row.sku}>
                <td><bdi>{row.bin || 'Unassigned'}</bdi></td>
                <th scope="row"><code><bdi>{row.sku}</bdi></code></th>
                <td>{row.totalUnitsToPick}</td>
                <td><ul>{(Object.entries(row.channelBreakdown) as [Channel, string][]).map(([channel, units]) =>
                  <li key={channel}>{CHANNEL_LABELS[channel]} {units}</li>)}</ul></td>
                <td>{row.availableStock ?? '—'}</td>
                <td>{row.remainingAfterPick ?? '—'}</td>
                <td>{row.orderCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data?.error ? <p className="file-message file-error" role="alert">{data.error}</p> : null}
      <Pagination state={page} total={count} label="Warehouse pick pages" />
    </>
  );
}

export function PickShortages({ worker, count }: { worker: PicklistWorker; count: number }) {
  const page = usePagination(count);
  const read = useCallback(() => worker.request({ type: 'shortages', page: page.page, pageSize: PAGE_SIZE }), [worker, page.page]);
  const data = useWorkerPage(read);
  return (
    <div className="order-picklist-shortages">
      <h4>Stock shortages</h4>
      <p className="field-help">All demand for each short SKU is set aside, including units currently in stock.</p>
      {data?.error ? <p className="file-message file-error" role="alert">{data.error}</p> : (
        <ul className="inventory-issues" aria-label="SKU shortages" aria-busy={!data}>
          {data?.page?.rows.map((row) => (
            <li key={row.sku}>
              <p><strong><bdi>{row.sku}</bdi> · {row.shortfall} {row.shortfall === '1' ? 'unit' : 'units'} short</strong></p>
              <p>{row.demand} requested · {row.availableStock} available
                {row.stockBasis === 'missing' ? ' (SKU missing from stock CSV)' : null}
                {row.bin ? <> · Bin <bdi>{row.bin}</bdi></> : null}</p>
            </li>
          ))}
        </ul>
      )}
      <Pagination state={page} total={count} label="Shortage pages" />
    </div>
  );
}

export function PickIssues({ worker, count }: { worker: PicklistWorker; count: number }) {
  const page = usePagination(count);
  const read = useCallback(() => worker.request({ type: 'issues', page: page.page, pageSize: PAGE_SIZE }), [worker, page.page]);
  const data = useWorkerPage(read);
  return (
    <div className="order-picklist-issues">
      <h4>Order and stock checks</h4>
      {data?.error ? <p className="file-message file-error" role="alert">{data.error}</p> : (
        <ul className="inventory-issues" aria-label="Order and stock findings" aria-busy={!data}>
          {data?.page?.rows.map(({ code, channel, filename, message, line, sku, orderId, related }, index) => (
            <li key={page.start + index} data-issue-code={code}>
              {filename ? <p><strong>{channel ? CHANNEL_LABELS[channel] + ' · ' : ''}<bdi>{filename}</bdi>
                {line === undefined ? null : ` · physical line ${line}`}</strong></p> : null}
              <p>{message}</p>
              {sku || orderId ? <p className="inventory-issue-evidence">
                {orderId ? <span>Order <code><bdi>{orderId}</bdi></code></span> : null}
                {sku ? <span>SKU <code><bdi>{sku}</bdi></code></span> : null}
              </p> : null}
              {related?.map((source) => (
                <p className="field-help" key={`${source.sourceIndex}-${source.line}`}>
                  {CHANNEL_LABELS[source.channel]} · <bdi>{source.filename}</bdi> · physical line {source.line}
                </p>
              ))}
            </li>
          ))}
        </ul>
      )}
      <Pagination state={page} total={count} label="Order and stock finding pages" />
    </div>
  );
}
