import { useId } from 'react';
import { formatMinorUnits } from '../../../core/values';
import type { RmaResult } from '../../../core/rma-reconcile/engine';
import { Pagination, usePagination } from '../Pagination';

const SOURCE_LABELS = {
  orders: 'Orders CSV',
  inspection: 'Warehouse Inspection CSV',
  refunds: 'Refund Payouts CSV',
  run: 'Reconciliation',
};

function RmaCurrencyTotals({ rows }: { rows: RmaResult['summary']['byCurrency'] }) {
  const id = useId();
  return (
    <section className="preview-card rma-currency-totals" aria-labelledby={id}>
      <h4 id={id}>Refund totals by currency</h4>
      <div className="table-scroll" role="region" aria-label="Scrollable refund totals by currency" tabIndex={0}>
        <table aria-labelledby={id}>
          <thead>
            <tr>
              <th scope="col">Currency</th><th scope="col">Original paid</th><th scope="col">Gross refund</th>
              <th scope="col">Restocking fee</th><th scope="col">Net refund</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ currency, paidGrossCents, refundGrossCents, restockingFeeCents, netRefundCents }) => (
              <tr key={currency}>
                <th scope="row">{currency}</th>
                {[paidGrossCents, refundGrossCents, restockingFeeCents, netRefundCents].map((cents, column) => (
                  <td key={column}>{formatMinorUnits(BigInt(cents), 2)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RmaIssues({ issues }: { issues: RmaResult['issues'] }) {
  const id = useId();
  const pagination = usePagination(issues.length);
  return (
    <section className="rma-issues" aria-labelledby={id}>
      <h4 id={id}>Source findings ({issues.length.toLocaleString('en-US')})</h4>
      <ul className="verify-issues">
        {issues.slice(pagination.start, pagination.end).map((issue, index) => {
          const { source, line, lines, column, code, message, orderId, rmaId, sku, value, currency, expectedCents, actualCents, deltaCents } = issue;
          const evidence = [
            [SOURCE_LABELS.orders, issue.ordersLines],
            [SOURCE_LABELS.inspection, issue.inspectionLines],
            [SOURCE_LABELS.refunds, issue.refundLines],
          ] as const;
          return (
            <li key={pagination.start + index} data-issue-code={code}>
              <strong>{SOURCE_LABELS[source]}{line === undefined ? '' : ` line ${line}`}{column ? ` · ${column}` : ''}</strong>
              <p>{message}</p>
              {orderId || rmaId || sku ? (
                <p className="field-help">{[orderId && `Order ${orderId}`, rmaId && `RMA ${rmaId}`, sku && `SKU ${sku}`].filter(Boolean).join(' · ')}</p>
              ) : null}
              {value !== undefined ? <p className="field-help">Source value <code>{JSON.stringify(value)}</code></p> : null}
              {currency && expectedCents !== undefined && actualCents !== undefined && deltaCents !== undefined ? (
                <p className="field-help">
                  {currency} limit {formatMinorUnits(BigInt(expectedCents), 2)} · observed {formatMinorUnits(BigInt(actualCents), 2)} · over by {formatMinorUnits(BigInt(deltaCents), 2)}
                </p>
              ) : null}
              {evidence.map(([label, sourceLines]) => sourceLines?.length
                ? <p className="field-help" key={label}>{label} lines {sourceLines.join(', ')}</p> : null)}
              {evidence.every(([, sourceLines]) => !sourceLines?.length) && lines?.length
                ? <p className="field-help">Source lines {lines.join(', ')}</p> : null}
            </li>
          );
        })}
      </ul>
      <Pagination state={pagination} total={issues.length} label="Source findings pages" />
    </section>
  );
}

export function RmaReview({ result }: { result: RmaResult }) {
  const { status, summary, issues } = result;
  return (
    <>
      <div className="rma-shields" role="group" aria-label="Reconciliation safety checks">
        <section>
          <h4>Over-Refund Shield</h4>
          <p>{summary.refundSource === 'omitted'
            ? 'Provide the complete refund payout history to check the cap.'
            : 'Gross refunds are checked against original paid cents per order before restocking fees.'}</p>
        </section>
        <section>
          <h4>Damaged-Restock Shield</h4>
          <p>Damaged and quarantined returns add <strong>0 restock units</strong>. Review resellable deltas before applying Shopify inventory changes.</p>
        </section>
      </div>
      {status === 'ready' ? (
        <>
          <dl className="rma-quantities" aria-label="Received units by inspection grade">
            <div><dt>Units received</dt><dd>{BigInt(summary.receivedUnits).toLocaleString('en-US')}</dd></div>
            <div><dt>Resellable</dt><dd>{BigInt(summary.resellableUnits).toLocaleString('en-US')}</dd></div>
            <div><dt>Damaged</dt><dd>{BigInt(summary.damagedUnits).toLocaleString('en-US')}</dd></div>
            <div><dt>Quarantined</dt><dd>{BigInt(summary.quarantinedUnits).toLocaleString('en-US')}</dd></div>
          </dl>
          {summary.refundSource === 'omitted' ? <p className="export-warning">The supplied CSVs have no payout amounts. Actual refund activity remains unverified.</p> : null}
          <RmaCurrencyTotals rows={summary.byCurrency} />
        </>
      ) : null}
      {issues.length ? <RmaIssues issues={issues} /> : null}
    </>
  );
}
