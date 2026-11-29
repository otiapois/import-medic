import { useCallback, useId, useState } from 'react';
import type { MenaCatalogDiagnostic } from '../../../core/mena-catalog/engine';
import { PAGE_SIZE, Pagination, usePagination } from '../Pagination';
import { useWorkerPage } from '../useWorkerPage';
import type { CatalogArtifact, CatalogSeverity, CatalogSummary, MenaCatalogWorker } from './menaCatalogWorker';

const SEVERITIES = {
  BLOCKER: { color: 'red', title: 'Blocks Upload', filter: 'Red — blocks upload' },
  REVIEW_REQUIRED: { color: 'yellow', title: 'Review', filter: 'Yellow — review required' },
  SAFE_AUTO_FIX: { color: 'green', title: 'Fixed Safely', filter: 'Green — safe checks' },
} as const;
const LEVELS = Object.keys(SEVERITIES) as CatalogSeverity[];

interface ReviewProps {
  result: CatalogSummary;
  worker: MenaCatalogWorker;
  busy?: boolean;
  save: (artifact: CatalogArtifact) => Promise<void>;
}

export function MenaCatalogReview({ result, worker, busy, save }: ReviewProps) {
  const id = useId();
  const { summary, parts, rollbackStatus, factCheck } = result;
  const { rows, untouchedRows, blockers, reviewRequired, safeAutoFixes, exportedRows, withheldRows } = summary;
  const ready = result.status === 'ready' && parts.length > 0;
  const slots = usePagination(parts.length);
  const counts = { BLOCKER: blockers, REVIEW_REQUIRED: reviewRequired, SAFE_AUTO_FIX: safeAutoFixes };

  return (
    <div className="mena-results">
      <section aria-labelledby={`${id}-results`}>
        <h3 id={`${id}-results`}>Catalog results</h3>
        <p className="field-help mena-row-counts">
          <strong data-testid="mena-rows-checked">{rows.toLocaleString('en-US')} {rows === 1 ? 'row checked' : 'rows checked'}</strong>
          <span data-testid="mena-untouched">{untouchedRows.toLocaleString('en-US')} {untouchedRows === 1 ? 'row' : 'rows'} untouched and clean</span>
        </p>
        <ul className="mena-traffic" aria-label="Red, yellow and green summary" role="list">
          {LEVELS.map((severity) => {
            const { color, title } = SEVERITIES[severity];
            return (
              <li key={severity} data-tone={color}>
                <strong>{severity === 'SAFE_AUTO_FIX' && !ready ? 'Safe checks' : title}</strong>
                <span className="mena-count" data-testid={`mena-${color}-count`}>{counts[severity].toLocaleString('en-US')}</span>
                <span>{severity === 'BLOCKER' ? 'Fix red items first'
                  : severity === 'REVIEW_REQUIRED' ? 'Never auto-guessed' : ready ? 'Safe changes and checks' : 'Safe changes pending'}</span>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="mena-downloads" aria-labelledby={`${id}-download`}>
        <h3 id={`${id}-download`}>{ready ? 'Ready files' : 'Review files'}</h3>
        <p className="field-help">{ready
          ? `${exportedRows.toLocaleString('en-US')} rows in ${parts.length.toLocaleString('en-US')} UTF-8 CSV ${parts.length === 1 ? 'part' : 'parts'}. Each part includes a BOM and stays under this tool’s 5 MB limit (5,000,000 bytes).`
          : `${withheldRows.toLocaleString('en-US')} ${withheldRows === 1 ? 'row held' : 'rows held'}. Fix the flagged items in the source CSV and check it again to get import files.`}</p>
        <div className="export-buttons">
          {ready ? <Download artifact="pack" primary busy={busy} save={save}>Download Ready Pack</Download> : null}
          {ready && rollbackStatus === 'available' ? <Download artifact="rollback" busy={busy} save={save}>Download Rollback CSV</Download> : null}
          <Download artifact="audit" busy={busy} save={save}>Download Audit JSON</Download>
          <Download artifact="diagnostic-html" busy={busy} save={save}>Download Before / After Sheet (.html)</Download>
        </div>
        {ready && rollbackStatus === 'over-limit' ? <p className="field-help">The rollback exceeded the local limit for a single CSV.</p> : null}
        {ready && rollbackStatus === 'no-verified-price-changes' ? <p className="field-help">There are no verified price changes to roll back.</p> : null}
        {ready ? (
          <>
            <ul className="mena-parts" aria-label="Import CSV parts" role="list">
              {parts.slice(slots.start, slots.end).map(({ filename, rowCount, size }, index) => (
                <li key={filename}>
                  <Download artifact={slots.start + index} busy={busy} save={save}>
                    {parts.length === 1 ? 'Download UTF-8 CSV' : `Download CSV part ${slots.start + index + 1}`}
                  </Download>
                  <span className="field-help">{rowCount.toLocaleString('en-US')} {rowCount === 1 ? 'row' : 'rows'} · {size.toLocaleString('en-US')} bytes</span>
                </li>
              ))}
            </ul>
            <Pagination state={slots} total={parts.length} label="CSV parts pages" />
          </>
        ) : null}
      </section>
      {factCheck ? (
        <section className="mena-factcheck" aria-labelledby={`${id}-factcheck`}>
          <h3 id={`${id}-factcheck`}>Price/SKU Change Fact-Check Card</h3>
          <p className="field-help">{factCheck.complete
            ? 'Compare the store file, product page, promo caption and video subtitles before publishing.'
            : 'Partial comparison. The card includes price changes verified from both files. Check the flagged rows separately.'}</p>
          {factCheck.first ? (
            <p className="mena-price-change" data-testid="mena-price-change">
              <strong><bdi>{factCheck.first.sku}</bdi></strong> · <bdi>{factCheck.first.variant || 'No variant'}</bdi> ·{' '}
              <bdi>{factCheck.first.oldPrice} → {factCheck.first.newPrice} {factCheck.first.currency}</bdi>
            </p>
          ) : <p className="field-help">No verified price changes.</p>}
          {factCheck.count > 1 ? <p className="field-help">{factCheck.count.toLocaleString('en-US')} verified changes in the downloaded fact-check files.</p> : null}
          <div className="export-buttons">
            <Download artifact="factcheck-html" busy={busy} save={save}>Download Printable Fact-Check Card</Download>
            <Download artifact="factcheck-json" busy={busy} save={save}>Download Fact-Check JSON</Download>
          </div>
        </section>
      ) : null}
      <MenaIssues result={result} worker={worker} />
    </div>
  );
}

function Download({ artifact, primary, busy, save, children }: {
  artifact: CatalogArtifact;
  primary?: boolean;
  busy?: boolean;
  save: ReviewProps['save'];
  children: string;
}) {
  return (
    <button className={`button ${primary ? 'button-primary' : 'button-secondary'}`} type="button"
      disabled={busy} onClick={() => void save(artifact)}>{children}</button>
  );
}

function MenaIssues({ result, worker }: Pick<ReviewProps, 'result' | 'worker'>) {
  const id = useId();
  const [severity, setSeverity] = useState<CatalogSeverity | ''>('');
  const counts = result.issueCounts;
  const total = severity ? counts[severity] : counts.BLOCKER + counts.REVIEW_REQUIRED + counts.SAFE_AUTO_FIX;
  const state = usePagination(total);
  const { page, setPage } = state;
  const read = useCallback(() => worker.request({ type: 'issues', severity: severity || undefined, page, pageSize: PAGE_SIZE }),
    [worker, severity, page]);
  const shown = useWorkerPage(total ? read : null);

  return (
    <section className="mena-issues" aria-labelledby={id}>
      <h3 id={id}>What to fix or check</h3>
      <label className="price-sheet">
        Filter catalog findings
        <select value={severity} onChange={(event) => {
          const next = event.currentTarget.value;
          setSeverity(LEVELS.find((level) => level === next) ?? '');
          setPage(0);
        }}>
          <option value="">All findings</option>
          {LEVELS.map((level) => <option key={level} value={level}>{SEVERITIES[level].filter}</option>)}
        </select>
      </label>
      {result.summary.omittedDiagnostics > 0 ? (
        <p className="field-help">Additional findings exceeded the reporting limit. Correct the displayed issues and rerun the check.</p>
      ) : null}
      {shown?.error ? <p className="file-message file-error" role="alert">{shown.error}</p> : null}
      {!total ? <p className="field-help">No findings to show.</p>
        : shown?.page ? (
          <ul className="mena-issue-list" aria-label="Catalog findings" role="list">
            {shown.page.rows.map((issue, index) => <DiagnosticCard key={state.start + index} issue={issue} />)}
          </ul>
        ) : !shown?.error ? <p className="field-help" role="status">Reading catalog findings…</p> : null}
      <Pagination state={state} total={total} label="Catalog findings pages" />
    </section>
  );
}

function DiagnosticCard({ issue }: { issue: MenaCatalogDiagnostic }) {
  const { color, title } = SEVERITIES[issue.severity];
  return (
    <li data-tone={color} className="mena-issue">
      <p className="mena-issue-label"><strong>{issue.severity === 'SAFE_AUTO_FIX' && issue.applied === false ? 'Safe check' : title}</strong></p>
      <p className="mena-evidence">
        {issue.sourceRole === 'baseline' ? 'Previous file ' : 'New file '}<bdi>{issue.sourceFile}</bdi> · Row {issue.rowNumber} · Column <bdi>{issue.column}</bdi>
        {' · '}SKU <bdi>{issue.sku || '—'}</bdi> · Variant <bdi>{issue.variant || '—'}</bdi>
      </p>
      <p>{issue.message}</p>
      {issue.before !== undefined ? <p className="mena-evidence">Original value <bdi className="mena-cell">{issue.before || '(blank)'}</bdi></p> : null}
      {issue.after !== undefined ? (
        <p className="mena-evidence">{issue.applied === false ? 'Safe value when released' : 'Safe value'} <bdi className="mena-cell">{issue.after || '(blank)'}</bdi></p>
      ) : null}
    </li>
  );
}
