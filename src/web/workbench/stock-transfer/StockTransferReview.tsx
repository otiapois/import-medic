import { useCallback, useId } from 'react';
import { PAGE_SIZE, Pagination, usePagination } from '../Pagination';
import { useWorkerPage } from '../useWorkerPage';
import type { StockTransferWorker, TransferLine, TransferSummary } from './stockTransferWorker';

export function TransferTotals({ summary }: { summary: TransferSummary }) {
  return (
    <dl className="stock-transfer-totals" data-testid="stock-transfer-totals">
      <div><dt>Units to move</dt><dd>{summary.units.toString()}</dd></div>
      <div><dt>Transfer lanes</dt><dd>{summary.laneCount}</dd></div>
      <div><dt>SKUs with conserved on hand</dt><dd>{summary.conservedSkuCount}</dd></div>
    </dl>
  );
}

export function TransferIssues({ worker, count }: { worker: StockTransferWorker; count: number }) {
  const id = useId();
  const page = usePagination(count);
  const read = useCallback(() => worker.request({ type: 'issues', page: page.page, pageSize: PAGE_SIZE }), [worker, page.page]);
  const data = useWorkerPage(read);
  const sources = { baseline: 'Inventory export', rules: 'Transfer rules', run: 'Plan settings' };
  return (
    <section className="stock-transfer-issues" aria-labelledby={id} data-testid="stock-transfer-issues">
      <h4 id={id}>Input checks ({count})</h4>
      {data?.error ? <p className="file-message file-error" role="alert">{data.error}</p> : data?.page ? (
        <ul className="verify-issues">
          {data.page.rows.map(({ code, source, line, lines, column, sku, location, message, value }, index) => (
            <li key={page.start + index} data-issue-code={code}>
              <strong>{sources[source]}{line === undefined ? '' : ` line ${line}`}{sku === undefined ? null : <> · SKU <code>{sku}</code></>}
                {location === undefined ? null : <> · {location}</>}</strong>
              <p>{message}</p>
              {lines?.length ? <p className="field-help">Source lines {lines.join(', ')}</p> : null}
              {column || value !== undefined ? (
                <p className="field-help">{column ? <>Field <code>{column}</code></> : null}
                  {column && value !== undefined ? ' · ' : null}{value === undefined ? null : <>Source value <code>{JSON.stringify(value)}</code></>}</p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : <p className="field-help" role="status">Loading input checks…</p>}
      <Pagination state={page} total={count} label="Input check pages" />
    </section>
  );
}

export function TransferDeficits({ worker, count }: { worker: StockTransferWorker; count: number }) {
  const id = useId();
  const page = usePagination(count);
  const read = useCallback(() => worker.request({ type: 'deficits', page: page.page, pageSize: PAGE_SIZE }), [worker, page.page]);
  const data = useWorkerPage(count ? read : null);
  return (
    <section className="stock-transfer-deficits" aria-labelledby={id} data-unmet={count > 0} data-testid="stock-transfer-deficits">
      <h4 id={id}>Unmet Deficit</h4>
      {count ? (
        <>
          <p>Available stock remains below target at {count} SKU and warehouse {count === 1 ? 'pair' : 'pairs'}. Review these quantities before preparing a purchase order.</p>
          {data?.error ? <p className="file-message file-error" role="alert">{data.error}</p> : data?.page ? (
            <div className="table-scroll stock-transfer-deficit-table" role="region" aria-label="Unmet deficit rows" tabIndex={0}>
              <table aria-labelledby={id}>
                <thead><tr><th scope="col">SKU</th><th scope="col">Units short</th><th scope="col">Warehouse</th><th scope="col">Available after</th><th scope="col">Target</th></tr></thead>
                <tbody>{data.page.rows.map(({ sku, location, available, targetStock, quantity, line }) => (
                  <tr key={line} data-source-line={line}>
                    <th scope="row"><code>{sku}</code></th><td><strong>{quantity.toString()}</strong></td>
                    <td>{location}</td><td>{available.toString()}</td><td>{targetStock.toString()}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="field-help" role="status">Loading unmet deficits…</p>}
          <Pagination state={page} total={count} label="Unmet deficit pages" />
        </>
      ) : <p>The selected recipients meet their targets.</p>}
    </section>
  );
}

export function TransferLanes({ worker, count }: { worker: StockTransferWorker; count: number }) {
  const id = useId();
  const page = usePagination(count);
  const read = useCallback(() => worker.request({ type: 'transfers', page: page.page, pageSize: PAGE_SIZE }), [worker, page.page]);
  const data = useWorkerPage(read);
  const lanes = new Map<string, TransferLine[]>();
  for (const row of data?.page?.rows ?? []) {
    const key = JSON.stringify([row.fromLocation, row.toLocation]);
    const existing = lanes.get(key);
    if (existing) existing.push(row);
    else lanes.set(key, [row]);
  }
  return (
    <section className="stock-transfer-lanes" aria-labelledby={id} data-testid="stock-transfer-lanes">
      <h4 id={id}>Transfer lanes</h4>
      <p id={`${id}-basis`} className="field-help">Available quantities drive the plan. The Shopify Update and Rollback CSVs use the separate on-hand quantities. Values below show before → after for each move.</p>
      {data?.error ? <p className="file-message file-error" role="alert">{data.error}</p> : data?.page ? (
        [...lanes].map(([key, rows], index) => {
          const { fromLocation, toLocation } = rows[0];
          const laneId = `${id}-lane-${index}`;
          return (
            <div className="preview-card" key={key}>
              <h5 id={laneId}>{fromLocation} → {toLocation}</h5>
              <div className="table-scroll stock-transfer-lane-table" role="region" aria-labelledby={laneId} tabIndex={0}>
                <table aria-labelledby={laneId} aria-describedby={`${id}-basis`}>
                  <thead><tr><th scope="col">SKU</th><th scope="col">Move</th><th scope="col">Donor available</th>
                    <th scope="col">Recipient available</th><th scope="col">Donor on hand</th><th scope="col">Recipient on hand</th></tr></thead>
                  <tbody>{rows.map((row) => (
                    <tr key={row.transferId} data-transfer-id={row.transferId}>
                      <th scope="row"><code>{row.sku}</code><small>{row.transferId}</small></th><td>{row.quantity.toString()}</td>
                      <td>{row.donorBefore.toString()} → {row.donorAfter.toString()}</td>
                      <td>{row.recipientBefore.toString()} → {row.recipientAfter.toString()}</td>
                      <td>{row.donorOnHandBefore.toString()} → {row.donorOnHandAfter.toString()}</td>
                      <td>{row.recipientOnHandBefore.toString()} → {row.recipientOnHandAfter.toString()}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
          );
        })
      ) : <p className="field-help" role="status">Loading transfer lanes…</p>}
      <Pagination state={page} total={count} label="Transfer lane pages" />
    </section>
  );
}
