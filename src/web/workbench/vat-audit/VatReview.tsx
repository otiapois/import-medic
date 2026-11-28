import { useId } from 'react';
import type { VatResult } from '../../../core/vat-audit/engine';
import { formatMinorUnits } from '../../../core/values';
import { CustodyFingerprints } from '../CustodyFingerprints';
import { Pagination, usePagination } from '../Pagination';

function amount(cents: string | number) {
  return formatMinorUnits(BigInt(cents), 2);
}

function VatTotals({ rows }: { rows: VatResult['summary']['buckets'] }) {
  const id = useId();
  const pagination = usePagination(rows.length);
  return (
    <section className="preview-card vat-totals" aria-labelledby={id}>
      <h4 id={id}>Tax totals by currency, jurisdiction and tax code</h4>
      <div className="table-scroll" role="region" aria-label="Scrollable tax totals" tabIndex={0}>
        <table aria-labelledby={id}>
          <thead>
            <tr>
              <th scope="col">Currency</th><th scope="col">Jurisdiction</th><th scope="col">Tax code</th>
              <th scope="col">Rate</th><th scope="col">Documents</th><th scope="col">Net</th>
              <th scope="col">Tax</th><th scope="col">Gross</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(pagination.start, pagination.end).map((row) => (
              <tr key={JSON.stringify([row.currency, row.jurisdiction, row.taxCode])}>
                <th scope="row">{row.currency}</th><td>{row.jurisdiction}</td><td>{row.taxCode}</td>
                <td>{amount(row.rateBps)}%</td><td>{row.docCount}</td><td>{amount(row.netCents)}</td>
                <td>{amount(row.taxCents)}</td><td>{amount(row.grossCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination state={pagination} total={rows.length} label="Tax totals pages" />
    </section>
  );
}

function VatIssues({ issues }: { issues: VatResult['issues'] }) {
  const id = useId();
  const pagination = usePagination(issues.length);
  return (
    <section className="vat-issues" aria-labelledby={id}>
      <h4 id={id}>Audit findings ({issues.length.toLocaleString('en-US')})</h4>
      <ul className="verify-issues">
        {issues.slice(pagination.start, pagination.end).map((issue, index) => {
          const { code, message, severity, line, lines, column, value, invoiceNumber, invoiceNumbers, issueDates,
            range, expectedCents, actualCents, deltaCents } = issue;
          return (
            <li key={pagination.start + index} data-issue-code={code} data-severity={severity}>
              <strong>{severity === 'hold' ? 'Blocking finding' : 'Accepted under your settings'}</strong>
              <p>{message}</p>
              {lines?.length ? <p className="field-help">Physical lines {lines.join(', ')}</p>
                : line !== undefined ? <p className="field-help">Physical line {line}</p> : null}
              {invoiceNumbers?.length ? <p className="field-help">Invoice numbers <code>{invoiceNumbers.join(', ')}</code></p>
                : invoiceNumber !== undefined ? <p className="field-help">Invoice number <code>{invoiceNumber}</code></p> : null}
              {issueDates?.length ? <p className="field-help">Issue dates <code>{issueDates.join(', ')}</code></p> : null}
              {column || value !== undefined ? (
                <p className="field-help">
                  {column ? <>Column {column}</> : null}
                  {value !== undefined ? <>{column ? ' · ' : ''}Source value <code>{JSON.stringify(value)}</code></> : null}
                </p>
              ) : null}
              {range?.displayWidth === null ? (
                <p className="field-help">
                  Missing numeric slots <code>{range.firstSlot} through {range.lastSlot}</code> ({range.count} missing)
                  {range.prefix ? <> in series <code>{range.prefix}</code></> : null}
                </p>
              ) : range ? (
                <p className="field-help">
                  Missing numbers <code>{range.missingNumbers?.join(', ') ?? `${range.first} through ${range.last}`}</code> ({range.count} missing)
                </p>
              ) : null}
              {expectedCents !== undefined && actualCents !== undefined && deltaCents !== undefined ? (
                <p className="field-help">Expected {amount(expectedCents)} · declared {amount(actualCents)} · difference {amount(deltaCents)}</p>
              ) : actualCents !== undefined ? <p className="field-help">Declared {amount(actualCents)}</p> : null}
            </li>
          );
        })}
      </ul>
      <Pagination state={pagination} total={issues.length} label="Audit findings pages" />
    </section>
  );
}

export function VatReview({ result }: { result: VatResult }) {
  const { summary, status, issues, custody } = result;
  const { sequence, options, scheduleLabel, verifiedRowCount, rowCount } = summary;
  const metrics = [
    ['Tax-verified rows', `${verifiedRowCount.toLocaleString('en-US')} of ${rowCount.toLocaleString('en-US')}`],
    ['Missing numbers', BigInt(sequence.missingCount).toLocaleString('en-US')],
    ['Duplicate rows', sequence.duplicateCount.toLocaleString('en-US')],
    ['Date inversions', sequence.inversionCount.toLocaleString('en-US')],
  ];
  const hasSequenceExceptions = sequence.gapCount > 0 || sequence.duplicateCount > 0 || sequence.inversionCount > 0;
  const continuity = !sequence.seriesCount ? 'Sequence continuity unavailable'
    : hasSequenceExceptions ? 'Sequence exceptions found' : 'Sequence continuity checked';
  return (
    <>
      <section className="vat-receipt" aria-label="Sequence continuity receipt">
        <div className="vat-receipt-heading">
          <strong className="delta-state" data-ready={sequence.seriesCount > 0 && !hasSequenceExceptions}
            data-held={hasSequenceExceptions}>{continuity}</strong>
          <span>{sequence.seriesCount.toLocaleString('en-US')} invoice and credit note series</span>
        </div>
        <dl className="vat-metrics">
          {metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        <p className="field-help">{scheduleLabel} · Gaps {options.allowSequenceGaps ? 'allowed' : 'blocked'} · Tax tolerance {options.toleranceCents} {options.toleranceCents === 1 ? 'cent' : 'cents'}</p>
      </section>
      {issues.length ? <VatIssues issues={issues} /> : null}
      {status === 'ready' ? <VatTotals rows={summary.buckets} /> : null}
      <CustodyFingerprints entries={[
        { field: 'vat-ledger', label: 'Invoice ledger CSV', sha256: custody.inputs.ledger.sha256, detail: custody.inputs.ledger.filename },
        { field: 'vat-schedule', label: 'Rate schedule', sha256: custody.inputs.rateSchedule.sha256, detail: custody.inputs.rateSchedule.filename },
        { field: 'vat-filing', label: 'VAT filing summary CSV', sha256: status === 'ready' ? custody.outputs.filingSummary?.sha256 : undefined },
        { field: 'vat-register', label: 'Verified register CSV', sha256: status === 'ready' ? custody.outputs.register?.sha256 : undefined },
        { field: 'vat-signoff', label: 'Offline sign-off HTML', sha256: status === 'ready' ? custody.outputs.html?.sha256 : undefined },
      ]} />
    </>
  );
}
