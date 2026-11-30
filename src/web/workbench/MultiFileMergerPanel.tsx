import { useEffect, useId, useRef, useState } from 'react';
import {
  createMergeEvidence, listMergeWorksheets, mergeFilenames, mergeMultiFiles,
} from '../../core/merge/multi-file-merger';
import type { MergeOptions, MergeSource } from '../../core/merge/multi-file-merger';
import { maxSupplierMapperSourceBytes } from '../../core/supplier-mapper/source';
import { mountSitePath } from '../seo/base-path.mjs';
import { SHOPIFY_PRICE_UPDATE_PATH } from '../seo/navigation';
import { downloadFile } from './downloadFile';
import { copyPlainTextChecklist, formatPlainTextFixChecklist } from './fixChecklist';
import { GuidedActions, guidedProgress } from './GuidedBindings';
import { SourceLabel } from './SourceLabel';
import { issueLocation, mergeIssueMessage } from './audit-issue-copy';
import type { UiMessage } from '../i18n/en';
import { useUiLocale } from '../i18n/useUiLocale';

interface SelectedSheet extends MergeSource {
  worksheets: readonly string[];
}

const defaults = {
  alignment: 'union',
  duplicatePolicy: 'flag-conflict',
  includeSourceFile: false,
} as const satisfies MergeOptions;
const encoder = new TextEncoder();
const sampleSheets: readonly SelectedSheet[] = [
  {
    filename: 'synthetic-supplier-east.csv', worksheets: [],
    bytes: encoder.encode('SKU,Name\r\n00123,Cafe tray\r\n00700,Glass cup\r\n'),
  },
  {
    filename: 'synthetic-supplier-west.csv', worksheets: [],
    bytes: encoder.encode('Item Code,Name\r\n00123,Cafe tray\r\n00091,Cleaning cloth\r\n'),
  },
];

function formatBytes(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

export default function MultiFileMergerPanel() {
  const id = useId();
  const { locale, t } = useUiLocale();
  const revision = useRef(0);
  const [sources, setSources] = useState<readonly SelectedSheet[]>([]);
  const [options, setOptions] = useState<Required<MergeOptions>>(defaults);
  const [review, setReview] = useState<ReturnType<typeof mergeMultiFiles>>();
  const evidence = useRef<{ review: NonNullable<typeof review>; pending: ReturnType<typeof createMergeEvidence> }>(undefined);
  const [error, setError] = useState<UiMessage | ''>('');
  const [reading, setReading] = useState(false);
  const [checklistCopied, setChecklistCopied] = useState(false);

  useEffect(() => () => {
    revision.current += 1;
    evidence.current = undefined;
  }, []);

  function showReview(next?: typeof review) {
    evidence.current = undefined;
    setChecklistCopied(false);
    setReview(next);
  }

  async function copyChecklist() {
    if (!review || !review.diagnostics.length) return;
    const items = review.diagnostics.map(finding => {
      const location = issueLocation(finding.column);
      const col = locale !== 'en' && location ? t(location) : finding.column;
      const msg = locale === 'en' ? finding.message : t(mergeIssueMessage(finding.code));
      const prefix = finding.sourceIndex === undefined ? '' : `${t('File {count},', { count: finding.sourceIndex })} `;
      return `${prefix}${t('line {count}', { count: finding.line })} · ${col} · ${msg}`;
    });
    const ok = await copyPlainTextChecklist(formatPlainTextFixChecklist(t('Merge review'), items));
    if (ok) setChecklistCopied(true);
  }

  function loadDemo() {
    ++revision.current;
    setReading(false);
    setSources(sampleSheets);
    setOptions(defaults);
    setError('');
    showReview(mergeMultiFiles(sampleSheets, defaults));
  }

  async function loadFiles(files: readonly File[]) {
    const attempt = ++revision.current;
    setSources([]);
    showReview();
    setError('');
    setReading(false);
    if (files.length < 2 || files.length > 10 || files.some(file => !/\.(csv|xlsx)$/i.test(file.name))) {
      setError('Choose two to ten files with a .csv or .xlsx extension.');
      return;
    }
    if (files.some(file => file.size > maxSupplierMapperSourceBytes)) {
      setError('Choose files of at most 25,000,000 bytes each.');
      return;
    }
    setReading(true);
    try {
      const selected = await Promise.all(files.map(async file => {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const worksheets = /\.xlsx$/i.test(file.name) ? listMergeWorksheets(bytes) : [];
        return { filename: file.name, bytes, worksheets, worksheet: worksheets.length === 1 ? worksheets[0] : undefined };
      }));
      if (attempt === revision.current) setSources(selected);
    } catch {
      if (attempt === revision.current) setError('A source file could not be read.');
    } finally {
      if (attempt === revision.current) setReading(false);
    }
  }

  function updateOptions(next: Partial<Required<MergeOptions>>) {
    setOptions({ ...options, ...next });
    showReview();
    if (sources.length) setError('');
  }

  async function downloadEvidence(kind: 'audit' | 'custody') {
    if (!review) return;
    setError('');
    if (!evidence.current || evidence.current.review !== review) {
      evidence.current = { review, pending: createMergeEvidence(sources, review) };
    }
    const requested = evidence.current;
    try {
      const { audit, custodyManifest } = await requested.pending;
      if (requested === evidence.current) {
        downloadFile(mergeFilenames[kind], kind === 'audit' ? audit : custodyManifest, 'application/json;charset=utf-8');
      }
    } catch {
      if (requested === evidence.current) {
        evidence.current = undefined;
        setError('The merger audit and custody manifest could not be created.');
      }
    }
  }

  const output = review?.output;
  const firstIssue = review?.diagnostics[0];
  return (
    <section className="price-section a8-workbench-panel" aria-labelledby={`${id}-heading`} data-testid="multi-file-merger-panel">
      <div className="a8-panel-header">
        <div className="a8-header-copy">
          <span className="a8-eyebrow">{t("100% Browser-Local · connect-src 'none' · 2–10 CSV / XLSX Files")}</span>
          <h2 id={`${id}-heading`}>{t("Multi-File Merger")}</h2>
          <p className="a8-subtitle">{t("Add two to ten CSV or XLSX files. CSV rows follow the displayed file order.")}</p>
        </div>
        <div className="a8-guard-pills" aria-label={t("Leading-zero and deduplication guarantees")}>
          <span className="a8-guard-pill">{t('Text SKU Guard:')}{' '}<code>00123 ≠ 123</code></span>
          <span className="a8-guard-pill a8-guard-pill-amber">{t("Fail-Closed Conflicts")}</span>
        </div>
      </div>

      <div className="a8-card">
        <div className="a8-intake-row">
          <div className="a8-demo-card">
            <GuidedActions taskId="merge-files" onDemo={loadDemo} demoLabel={t('Try synthetic supplier sheets')} starterLabel={t('Template for a source catalog.')}
              progress={guidedProgress({
                pending: reading, blocked: Boolean(error) || review?.status === 'blocked', ready: Boolean(output),
                downloadLabel: t('merged CSV'), holdReason: error ? t(error)
                  : firstIssue && (locale === 'en' ? firstIssue.message : t(mergeIssueMessage(firstIssue.code))),
                setupHint: t('Add at least two sources, choose any required worksheets, and review the merge.'),
              })} />
            <p className="a8-file-hint">
              {locale === 'en' ? <>Loads two synthetic supplier sheets with <bdi dir="ltr">SKU 00123</bdi>, <bdi dir="ltr">Item Code</bdi> alignment, and duplicate verification.</>
                : t('Loads two synthetic supplier sheets with SKU 00123, Item Code alignment, and duplicate verification.')}
            </p>
          </div>

          <div className="a8-drop-card">
            <p className="a12-local-cue">
              {t('Processed 100% in this browser tab — your file is never uploaded to any server.')}
            </p>
            <label className="a8-file-label">
              <span>{t("Choose CSV or XLSX files")}</span>
              <input type="file" accept=".csv,.xlsx" multiple onChange={event => {
                const input = event.currentTarget;
                const files = Array.from(input.files ?? []);
                input.value = '';
                if (files.length) void loadFiles(files);
              }} />
            </label>
            <p className="a8-file-hint">{t("Select 2 to 10 local files (up to 25 MB each). Zero uploads.")}</p>
          </div>
        </div>

        {sources.length > 0 && (
          <ol className="a8-source-list" aria-label={t("Merge sources in order")}>
            {sources.map((source, index) => (
              <li key={index} className="a8-source-item">
                <span className="a8-source-badge-group">
                  <span className="a8-file-index" aria-hidden="true">{index + 1}</span>
                  <span className="a8-source-name"><SourceLabel text={source.filename} /></span>
                  <span className="a8-size-chip"><bdi dir="ltr">{formatBytes(source.bytes.byteLength)}</bdi></span>
                </span>
                {/\.xlsx$/i.test(source.filename) && (
                  <p className="a8-sheet-picker">
                    <label>{t('Worksheet for file {count}', { count: index + 1 })}{' '}
                      <select value={source.worksheet ?? ''} onChange={event => {
                        const worksheet = event.currentTarget.value || undefined;
                        setSources(sources.map((item, at) => at === index ? { ...item, worksheet } : item));
                        showReview();
                      }}>
                        <option value="">{t(source.worksheets.length ? 'Choose a visible worksheet' : 'No visible worksheets')}</option>
                        {source.worksheets.map(name => <option key={name} value={name}>{name}</option>)}
                      </select>
                    </label>
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="a8-card">
        <fieldset className="repair-options a8-settings-fieldset">
          <legend>{t("Merge settings")}</legend>
          <div className="a8-settings-grid">
            <label>{t("Header alignment")}
              <select value={options.alignment} onChange={event =>
                updateOptions({ alignment: event.currentTarget.value === 'intersection' ? 'intersection' : 'union' })}>
                <option value="union">{t("Union (all columns)")}</option>
                <option value="intersection">{t("Intersection (shared columns)")}</option>
              </select>
            </label>
            <label>{t("Duplicate SKU policy")}
              <select value={options.duplicatePolicy} onChange={event =>
                updateOptions({ duplicatePolicy: event.currentTarget.value as Required<MergeOptions>['duplicatePolicy'] })}>
                <option value="flag-conflict">{t("Hold conflicting rows")}</option>
                <option value="keep-first">{t("Keep first")}</option>
                <option value="keep-last">{t("Keep last")}</option>
              </select>
            </label>
            <div className="a8-check-tile">
              <label className="checkbox-label">
                <input type="checkbox" checked={options.includeSourceFile} onChange={event =>
                  updateOptions({ includeSourceFile: event.currentTarget.checked })} />
                <span>{t("Include the _source_file column")}</span>
              </label>
            </div>
          </div>
          <div className="a8-policy-strip">
            <span className="a8-policy-chip">
              {t('Mode: {mode}', { mode: t(options.alignment === 'union' ? 'Union (all headers)' : 'Intersection (shared headers)') })}
            </span>
            <span className="a8-policy-chip" data-tone={options.duplicatePolicy === 'flag-conflict' ? 'amber' : undefined}>
              {t('Duplicates: {policy}', { policy: t(options.duplicatePolicy === 'flag-conflict' ? 'Flag Conflicts — Fail-Closed'
                : options.duplicatePolicy === 'keep-first' ? 'Keep First' : 'Keep Last') })}
            </span>
            {options.includeSourceFile && <span className="a8-policy-chip">{t("Provenance: _source_file enabled")}</span>}
          </div>
        </fieldset>

        <p className="a8-action-bar">
          <button type="button" className="button button-primary" disabled={reading || sources.length < 2}
            onClick={() => {
              setError('');
              showReview(mergeMultiFiles(sources, options));
            }}>{t("Review merge")}</button>
        </p>
      </div>

      {reading && <p className="a8-summary-line" role="status">{t("Reading files on this device…")}</p>}
      {error && <p className="a8-alert-banner" role="alert">{t(error)}</p>}

      {review && (
        <section className="a8-review-card" data-status={review.status} aria-labelledby={`${id}-review`}>
          <div className="a8-review-head">
            <h3 id={`${id}-review`}>{t("Merge review")}</h3>
            <p className="a8-status-banner" data-status={review.status} role="status">
              {t(review.status === 'ready' ? 'Merged CSV ready.' : 'Merged CSV held for review.')}
            </p>
          </div>

          <div className="a8-kpi-grid">
            <div className="a8-kpi-tile">
              <span>{t("Input rows")}</span>
              <strong>{review.counts.inputRows}</strong>
            </div>
            <div className="a8-kpi-tile">
              <span>{t("Output rows")}</span>
              <strong>{review.counts.outputRows}</strong>
            </div>
            <div className="a8-kpi-tile" data-tone={review.counts.duplicateRows > 0 ? 'amber' : undefined}>
              <span>{t("Duplicate rows")}</span>
              <strong>{review.counts.duplicateRows}</strong>
            </div>
          </div>

          <p className="a8-summary-line">
            {t('{input} input rows · {output} output rows · {duplicates} duplicate rows', {
              input: review.counts.inputRows, output: review.counts.outputRows, duplicates: review.counts.duplicateRows,
            })}
          </p>

          {review.headers.length > 0 && (
            <p className="a8-columns-bar">{t('Merged columns:')}{' '}<SourceLabel text={review.headers.join(', ')} /></p>
          )}

          {review.sources.some(source => source.omittedHeaders.length > 0) && (
            <ul className="a8-omitted-list" aria-label={t("Columns omitted by intersection")}>
              {review.sources.filter(source => source.omittedHeaders.length > 0).map(source => (
                <li key={source.sourceIndex}>{t('File {count}:', { count: source.sourceIndex })}{' '}<SourceLabel text={source.omittedHeaders.join(', ')} /></li>
              ))}
            </ul>
          )}

          {review.duplicates.length > 0 && (
            <details className="a8-dup-drawer">
              <summary>{t('Review repeated SKUs ({count})', { count: review.duplicates.length })}</summary>
              <ul>
                {review.duplicates.slice(0, 50).map(({ sku, contenders, conflictingColumns, winner }, index) => (
                  <li key={index}>
                    <SourceLabel text={sku} />: {contenders.slice(0, 10).map(({ sourceIndex, line }) =>
                      t('file {file}, line {line}', { file: sourceIndex, line })).join('; ')}
                    {contenders.length > 10 && t(', and {count} more', { count: contenders.length - 10 })}.
                    {conflictingColumns.length > 0 && <> {t('Differences in')}{' '}<SourceLabel text={conflictingColumns.join(', ')} />.</>}
                    {winner && <> {t('Retained source: file {file}, line {line}.', { file: winner.sourceIndex, line: winner.line })}</>}
                  </li>
                ))}
              </ul>
              {review.duplicates.length > 50 && <p className="a8-file-hint">{t("Download the audit to see all repeated SKUs.")}</p>}
            </details>
          )}

          {review.diagnostics.length > 0 && (
            <div className="a8-issues-box">
              <h4>{t("Issues")}</h4>
              <ul className="a8-issues-list">{review.diagnostics.slice(0, 50).map((finding, index) => {
                const location = issueLocation(finding.column);
                return <li key={index}>
                  {finding.sourceIndex === undefined ? '' : `${t('File {count},', { count: finding.sourceIndex })} `}
                  {t('line {count}', { count: finding.line })} · <SourceLabel text={locale !== 'en' && location ? t(location) : finding.column} />
                  {' · '}{locale === 'en' ? finding.message : t(mergeIssueMessage(finding.code))}
                </li>;
              })}</ul>
              {review.diagnostics.length > 50 && <p className="a8-file-hint">{t('Download the audit to see all {count} reported issues.', { count: review.diagnostics.length })}</p>}
              {review.status === 'blocked' && (
                <p className="a12-checklist-bar">
                  <button type="button" className="button button-secondary a12-copy-checklist"
                    data-testid="copy-fix-checklist"
                    data-copied={checklistCopied ? 'true' : undefined}
                    onClick={() => void copyChecklist()}>
                    {t('Copy Plain-Text Fix Checklist')}
                  </button>
                </p>
              )}
            </div>
          )}

          <div className="a8-downloads-bar">
            {output && (
              <button type="button" className="button button-primary"
                onClick={() => downloadFile(output.filename, new Uint8Array(output.bytes).buffer, 'text/csv;charset=utf-8')}>
                {t("Download merged CSV")}
              </button>
            )}
            <button type="button" className="button button-secondary" onClick={() => void downloadEvidence('audit')}>
              {t("Download merge audit and file fingerprints")}
            </button>
            <button type="button" className="button button-secondary" onClick={() => void downloadEvidence('custody')}>
              {t("Download merge custody manifest")}
            </button>
            {output && (
              <a className="a8-followup-link" href={mountSitePath(`${SHOPIFY_PRICE_UPDATE_PATH}#task=salla-zid`, import.meta.env.BASE_URL)}>
                {t("Check a merged catalog in Salla / Zid preflight")}
              </a>
            )}
          </div>
        </section>
      )}
    </section>
  );
}
