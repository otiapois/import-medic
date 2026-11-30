import { lazy, Suspense, useCallback, useId, useRef, useState } from 'react';
import { useUiLocale } from '../../i18n/useUiLocale';
import type { CatalogArtifact, CatalogEdit, CatalogFinding, CatalogMutation, CatalogSessionClient, CatalogSeverity, CatalogSummary } from '../../workers/catalogProtocol';
import { PAGE_SIZE, Pagination, usePagination } from '../Pagination';
import { useWorkerPage } from '../useWorkerPage';

const InlineCellRepairSlot = lazy(() => import('../../components/InlineCellRepairSlot'));

const SEVERITIES = {
  BLOCKER: { color: 'red', title: 'Blocks Upload', filter: 'Red — blocks upload' },
  REVIEW_REQUIRED: { color: 'yellow', title: 'Review', filter: 'Yellow — review required' },
  SAFE_AUTO_FIX: { color: 'green', title: 'Fixed Safely', filter: 'Green — safe checks' },
} as const;
const LEVELS = Object.keys(SEVERITIES) as CatalogSeverity[];
const EDIT_ERRORS = {
  stale: 'The finding changed. Review the current value and try again.',
  conflict: 'This repair conflicts with another catalog value.',
  'invalid-value': 'Enter a valid price or use the displayed proposal.',
  'confirmation-required': 'Confirm the amount before applying this repair.',
  'nothing-to-undo': 'There is no cell repair to undo.',
  'nothing-to-redo': 'There is no cell repair to redo.',
  failed: 'The cell repair could not finish. Try again.',
} as const;

interface ReviewProps {
  result: CatalogSummary;
  worker: CatalogSessionClient;
  busy?: boolean;
  save: (artifact: CatalogArtifact) => Promise<void>;
  mutate: (request: CatalogMutation) => Promise<void>;
  editError?: Extract<CatalogEdit, { ok: false }>['reason'] | 'failed';
}

export function MenaCatalogReview({ result, worker, busy, save, mutate, editError }: ReviewProps) {
  const id = useId();
  const { locale, t } = useUiLocale();
  const { summary, parts, rollbackStatus, factCheck, inline } = result;
  const { rows, untouchedRows, blockers, reviewRequired, safeAutoFixes, exportedRows, withheldRows } = summary;
  const ready = result.status === 'ready' && parts.length > 0;
  const slots = usePagination(parts.length);
  const counts = { BLOCKER: blockers, REVIEW_REQUIRED: reviewRequired, SAFE_AUTO_FIX: safeAutoFixes };
  const partCount = parts.length;
  const downloadDetails = ready
    ? t(partCount === 1
      ? '{rows} rows in {parts} UTF-8 CSV part. Each part includes a BOM and stays under this tool’s 5 MB limit (5,000,000 bytes).'
      : '{rows} rows in {parts} UTF-8 CSV parts. Each part includes a BOM and stays under this tool’s 5 MB limit (5,000,000 bytes).',
    { rows: exportedRows.toLocaleString(locale), parts: partCount.toLocaleString(locale) })
    : t(withheldRows === 1
      ? '{count} row held. Fix the flagged items in the source CSV and check it again to get import files.'
      : '{count} rows held. Fix the flagged items in the source CSV and check it again to get import files.',
    { count: withheldRows.toLocaleString(locale) });

  return (
    <div className="mena-results">
      <section aria-labelledby={`${id}-results`}>
        <h3 id={`${id}-results`}>{t('Catalog results')}</h3>
        <p className="field-help mena-row-counts">
          <strong data-testid="mena-rows-checked">{t(rows === 1 ? '{count} row checked' : '{count} rows checked', { count: rows.toLocaleString(locale) })}</strong>
          <span data-testid="mena-untouched">{t(untouchedRows === 1 ? '{count} row untouched and clean' : '{count} rows untouched and clean',
            { count: untouchedRows.toLocaleString(locale) })}</span>
        </p>
        <ul className="mena-traffic" aria-label={t('Red, yellow and green summary')} role="list">
          {LEVELS.map((severity) => {
            const { color, title } = SEVERITIES[severity];
            return (
              <li key={severity} data-tone={color}>
                <strong>{t(severity === 'SAFE_AUTO_FIX' && !ready ? 'Safe checks' : title)}</strong>
                <span className="mena-count" data-testid={`mena-${color}-count`}>{counts[severity].toLocaleString(locale)}</span>
                <span>{t(severity === 'BLOCKER' ? 'Fix red items first'
                  : severity === 'REVIEW_REQUIRED' ? 'Never auto-guessed' : ready ? 'Safe changes and checks' : 'Safe changes pending')}</span>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="mena-downloads" aria-labelledby={`${id}-download`}>
        <h3 id={`${id}-download`}>{t(ready ? 'Ready files' : 'Review files')}</h3>
        <p className="field-help">{downloadDetails}</p>
        <div className="export-buttons">
          {ready ? <Download artifact="pack" primary busy={busy} save={save}>{t('Download Ready Pack')}</Download> : null}
          {ready && rollbackStatus === 'available' ? <Download artifact="rollback" busy={busy} save={save}>{t('Download Rollback CSV')}</Download> : null}
          {ready && inline.changedCells > 0 ? <Download artifact="original-rollback" busy={busy} save={save}>{t('Download Original Rollback CSV')}</Download> : null}
          {inline.changedCells > 0 ? <Download artifact="inline-audit-csv" busy={busy} save={save}>{t('Download Inline Repair Audit CSV')}</Download> : null}
          <Download artifact="audit" busy={busy} save={save}>{t('Download Audit JSON')}</Download>
          <Download artifact="diagnostic-html" busy={busy} save={save}>{t('Download Before / After Sheet (.html)')}</Download>
        </div>
        {ready && rollbackStatus === 'over-limit' ? <p className="field-help">{t('The rollback exceeded the local limit for a single CSV.')}</p> : null}
        {ready && rollbackStatus === 'no-verified-price-changes' ? <p className="field-help">{t('There are no verified price changes to roll back.')}</p> : null}
        {ready ? (
          <>
            <ul className="mena-parts" aria-label={t('Import CSV parts')} role="list">
              {parts.slice(slots.start, slots.end).map(({ filename, rowCount, size }, index) => (
                <li key={filename}>
                  <Download artifact={slots.start + index} busy={busy} save={save}>
                    {parts.length === 1 ? t('Download UTF-8 CSV') : t('Download CSV part {count}', { count: slots.start + index + 1 })}
                  </Download>
                  <span className="field-help">{t(rowCount === 1 ? '{rows} row · {bytes} bytes' : '{rows} rows · {bytes} bytes',
                    { rows: rowCount.toLocaleString(locale), bytes: size.toLocaleString(locale) })}</span>
                </li>
              ))}
            </ul>
            <Pagination state={slots} total={parts.length} label={t('CSV parts pages')} />
          </>
        ) : null}
      </section>
      {factCheck ? (
        <section className="mena-factcheck" aria-labelledby={`${id}-factcheck`}>
          <h3 id={`${id}-factcheck`}>{t('Price/SKU Change Fact-Check Card')}</h3>
          <p className="field-help">{t(factCheck.complete
            ? 'Compare the store file, product page, promo caption and video subtitles before publishing.'
            : 'Partial comparison. The card includes price changes verified from both files. Check the flagged rows separately.')}</p>
          {factCheck.first ? (
            <p className="mena-price-change" data-testid="mena-price-change">
              <strong><bdi dir="ltr">{factCheck.first.sku}</bdi></strong> · <bdi>{factCheck.first.variant || t('No variant')}</bdi> ·{' '}
              <bdi dir="ltr">{factCheck.first.oldPrice} → {factCheck.first.newPrice} {factCheck.first.currency}</bdi>
            </p>
          ) : <p className="field-help">{t('No verified price changes.')}</p>}
          {factCheck.count > 1 ? <p className="field-help">{t('{count} verified changes in the downloaded fact-check files.',
            { count: factCheck.count.toLocaleString(locale) })}</p> : null}
          <div className="export-buttons">
            <Download artifact="factcheck-html" busy={busy} save={save}>{t('Download Printable Fact-Check Card')}</Download>
            <Download artifact="factcheck-json" busy={busy} save={save}>{t('Download Fact-Check JSON')}</Download>
          </div>
        </section>
      ) : null}
      <MenaIssues result={result} worker={worker} busy={busy} mutate={mutate} editError={editError} />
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

function MenaIssues({ result, worker, busy, mutate, editError }: Omit<ReviewProps, 'save'>) {
  const id = useId();
  const { t } = useUiLocale();
  const heading = useRef<HTMLHeadingElement>(null);
  const [severity, setSeverity] = useState<CatalogSeverity | ''>('');
  const counts = result.issueCounts;
  const total = severity ? counts[severity] : counts.BLOCKER + counts.REVIEW_REQUIRED + counts.SAFE_AUTO_FIX;
  const state = usePagination(total);
  const { page, setPage } = state;
  const read = useCallback(() => worker.request({ type: 'issues', severity: severity || undefined, page, pageSize: PAGE_SIZE }),
    // A committed edit invalidates a previously read page even when its total is unchanged.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [worker, severity, page, result]);
  const shown = useWorkerPage(total ? read : null);
  const inline = result.inline;

  return (
    <section className="mena-issues a6-repair-workbench" aria-labelledby={id}>
      <div className="a6-repair-toolbar">
        <div className="a6-repair-title-group">
          <h3 id={id} tabIndex={-1} ref={heading}>{t('What to fix or check')}</h3>
          <p className="a6-diff-pill" data-has-edits={inline.changedCells > 0} role="status" data-testid="mena-inline-diff">
            {t('Changed cells: {cells} · Changed rows: {rows}', { cells: inline.changedCells, rows: inline.changedRows })}
          </p>
        </div>
        <div className="a6-toolbar-controls">
          {inline.canUndo || inline.canRedo || total > 0 ? (
            <div className="a6-history-actions">
              <button type="button" className="button button-secondary button-small a6-history-btn" disabled={busy || !inline.canUndo}
                onClick={() => void mutate({ type: 'undo' })}>
                <span className="a6-btn-icon" aria-hidden="true">↺</span>{t('Undo cell repair')}
              </button>
              <button type="button" className="button button-secondary button-small a6-history-btn" disabled={busy || !inline.canRedo}
                onClick={() => void mutate({ type: 'redo' })}>
                <span className="a6-btn-icon" aria-hidden="true">↻</span>{t('Redo cell repair')}
              </button>
            </div>
          ) : null}
          <label className="price-sheet a6-filter-label">
            {t('Filter catalog findings')}
            <select value={severity} onChange={(event) => {
              const next = event.currentTarget.value;
              setSeverity(LEVELS.find((level) => level === next) ?? '');
              setPage(0);
            }}>
              <option value="">{t('All findings')}</option>
              {LEVELS.map((level) => <option key={level} value={level}>{t(SEVERITIES[level].filter)}</option>)}
            </select>
          </label>
        </div>
      </div>
      {editError ? <p className="file-message file-error" role="alert">{t(EDIT_ERRORS[editError])}</p> : null}
      {result.summary.omittedDiagnostics > 0 ? (
        <p className="field-help">{t('Additional findings exceeded the reporting limit. Correct the displayed issues and rerun the check.')}</p>
      ) : null}
      {shown?.error ? <p className="file-message file-error" role="alert">{shown.error}</p> : null}
      {!total ? <p className="field-help">{t('No findings to show.')}</p>
        : shown?.page ? (
          <div className="a6-repair-table-wrap">
            <div className="a6-repair-thead" aria-hidden="true">
              <span>{t('Catalog findings')}</span>
              <span>{t('Original value')}</span>
              <span>{t('Apply cell repair')}</span>
            </div>
            <ul className="mena-issue-list a6-repair-list" aria-label={t('Catalog findings')} role="list">
              {shown.page.rows.map(({ issue, suggestion }, index) => (
                <DiagnosticCard key={`${issue.sourceRole}-${issue.rowNumber}-${issue.column}-${issue.code}-${index}`}
                  issue={issue} suggestion={suggestion} busy={Boolean(busy)} mutate={edit => {
                    heading.current?.focus({ preventScroll: true });
                    void mutate(edit);
                  }} />
              ))}
            </ul>
          </div>
        ) : !shown?.error ? <p className="field-help" role="status">{t('Reading catalog findings…')}</p> : null}
      <Pagination state={state} total={total} label={t('Catalog findings pages')} />
    </section>
  );
}

function DiagnosticCard({ issue, suggestion, busy, mutate }: CatalogFinding & { busy: boolean; mutate: (request: CatalogMutation) => void }) {
  const { t } = useUiLocale();
  const { color, title } = SEVERITIES[issue.severity];
  const hasReplacement = Boolean(suggestion) || issue.after !== undefined;
  return (
    <li data-tone={color} className="mena-issue a6-repair-row">
      <div className="a6-col-meta">
        <div className="a6-row-head">
          <strong className="a6-severity-pill">{t(issue.severity === 'SAFE_AUTO_FIX' && issue.applied === false ? 'Safe check' : title)}</strong>
        </div>
        <p className="mena-evidence a6-meta-line">
          {t(issue.sourceRole === 'baseline' ? 'Previous file' : 'New file')} <bdi dir="ltr">{issue.sourceFile}</bdi>
          {' · '}{t('Row {count}', { count: issue.rowNumber })} · {t('Column')} <bdi dir="ltr">{issue.column}</bdi>
          {' · '}SKU <bdi dir="ltr">{issue.sku || '—'}</bdi> · {t('Variant')} <bdi>{issue.variant || '—'}</bdi>
        </p>
        <p className="a6-issue-msg" dir="auto">{issue.message}</p>
      </div>
      <div className="a6-col-before">
        {issue.before !== undefined ? (
          <p className="mena-evidence a6-cell-block">
            {t('Original value')}{' '}
            {hasReplacement ? (
              <del className="a6-before-del">
                <bdi className="mena-cell a6-val-chip a6-val-before" dir="auto">{issue.before || t('(blank)')}</bdi>
              </del>
            ) : (
              <bdi className="mena-cell a6-val-chip a6-val-before" dir="auto">{issue.before || t('(blank)')}</bdi>
            )}
          </p>
        ) : <p className="a6-empty-dash" aria-hidden="true">—</p>}
      </div>
      <div className="a6-col-after">
        {issue.after !== undefined ? (
          <p className="mena-evidence a6-cell-block">
            {t(issue.applied === false ? 'Safe value when released' : 'Safe value')}{' '}
            <bdi className="mena-cell a6-val-chip a6-val-safe" dir="auto">{issue.after || t('(blank)')}</bdi>
          </p>
        ) : null}
        {suggestion ? (
          <Suspense><InlineCellRepairSlot suggestion={suggestion} busy={busy} apply={patch => mutate({ type: 'apply', patch })} /></Suspense>
        ) : issue.after === undefined ? <p className="a6-empty-dash" aria-hidden="true">—</p> : null}
      </div>
    </li>
  );
}
