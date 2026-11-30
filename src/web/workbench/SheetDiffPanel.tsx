import { useId, useState } from 'react';
import {
  compareSheets, createSheetDiffAudit, inspectSheetDiffSource, maxSheetDiffSourceBytes, sheetDiffFilenames,
  type SheetDiffSource,
} from '../../core/diff/sheet-diff';
import type { UiMessage } from '../i18n/en';
import { useUiLocale } from '../i18n/useUiLocale';
import { downloadFile } from './downloadFile';
import { copyPlainTextChecklist, formatPlainTextFixChecklist } from './fixChecklist';
import { GuidedActions, guidedProgress } from './GuidedBindings';
import { SourceLabel } from './SourceLabel';
import { useAuditFile } from './useAuditFile';
import { useAuditDownload } from './useAuditDownload';
import { sheetDiffIssueMessage } from './audit-issue-copy';

const statuses = {
  added: 'Added', removed: 'Removed', changed: 'Changed', unchanged: 'Unchanged',
} as const satisfies Record<string, UiMessage>;
const encode = new TextEncoder();
const sample = {
  baseline: { filename: 'sample-baseline.csv', bytes: encode.encode('SKU,Title,Price\r\n00123,Travel mug,10.00\r\n00999,Glass jar,2.00\r\n') },
  updated: { filename: 'sample-updated.csv', bytes: encode.encode('SKU,Title,Price\r\n00123,Travel mug,12.50\r\n123,Desk cup,3.00\r\n') },
};

function prepare(source: SheetDiffSource) {
  return { source, ...inspectSheetDiffSource(source) };
}

function optionName(value: string) {
  const characters = Array.from(value);
  return characters.length <= 22 ? value : characters.slice(0, 15).join('') + '…' + characters.slice(-6).join('');
}

function percentText({ numerator, denominator }: { numerator: string; denominator: string }) {
  const n = BigInt(numerator);
  const d = BigInt(denominator);
  if (d === 0n) return `${numerator}/${denominator}%`;
  const scaled = n * 100n;
  const q = scaled / d;
  const abs = q < 0n ? -q : q;
  const value = (abs / 100n).toString() + '.' + (abs % 100n).toString().padStart(2, '0');
  return (scaled % d === 0n ? '' : '≈') + (n < 0n ? '−' : n > 0n ? '+' : '') + value.replace(/\.?0+$/, '') + '%';
}

function centsTone(deltaCents: string): 'up' | 'down' | 'neutral' {
  if (deltaCents.startsWith('-')) return 'down';
  if (deltaCents === '0') return 'neutral';
  return 'up';
}

function percentTone(numerator: string): 'up' | 'down' | 'neutral' {
  const n = BigInt(numerator);
  if (n < 0n) return 'down';
  if (n > 0n) return 'up';
  return 'neutral';
}

function teaserCell(value: string) {
  const chars = Array.from(value);
  return chars.length <= 24 ? value : chars.slice(0, 23).join('') + '…';
}

function SheetInput({ side, intake, reset, keyColumn, onKeyChange }: {
  side: 'baseline' | 'updated';
  intake: ReturnType<typeof useAuditFile<ReturnType<typeof prepare>>>;
  reset: () => void;
  keyColumn: string;
  onKeyChange: (key: string) => void;
}) {
  const { t } = useUiLocale();
  const sheet = intake.source;
  const name = t(side === 'baseline' ? 'Baseline spreadsheet' : 'Updated spreadsheet');

  return (
    <fieldset className="a10-sheet-card" data-side={side}>
      <legend className="a10-sheet-legend">{name}</legend>
      <div className="a8-drop-card a10-drop-field">
        <p className="a12-local-cue">
          {t('Processed 100% in this browser tab — your file is never uploaded to any server.')}
        </p>
        <label className="a8-file-label">{t(side === 'baseline' ? 'Choose baseline CSV or XLSX' : 'Choose updated CSV or XLSX')}{' '}
          <input type="file" accept=".csv,.xlsx" onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (!file) return;
            reset();
            onKeyChange('');
            void intake.read(file);
          }} />
        </label>
      </div>
      {sheet && (
        <>
          <p className="a10-file-chip"><SourceLabel text={sheet.source.filename} /></p>
          {!!sheet.worksheetNames.length && <p className="a10-field-row">
            <label>{t('Visible worksheet')}{' '}
              <select value={sheet.worksheet ?? ''} onChange={event => {
                reset();
                onKeyChange('');
                intake.set(prepare({ ...sheet.source, worksheet: event.currentTarget.value || undefined }));
              }}>
                <option value="">{t('Choose a visible worksheet')}</option>
                {sheet.worksheetNames.map(worksheet => (
                  <option key={worksheet} value={worksheet} title={worksheet}>{optionName(worksheet)}</option>
                ))}
              </select>
            </label>
            {sheet.worksheet && <span className="a10-selected-badge"><SourceLabel text={sheet.worksheet} /></span>}
          </p>}
          {!!sheet.headers.length && <p className="a10-field-row a10-key">
            <label>{t('Key column')}{' '}
              <select value={keyColumn} onChange={event => {
                reset();
                onKeyChange(event.currentTarget.value);
              }}>
                <option value="">{t('Detect the key column')}</option>
                {sheet.headers.map((header, index) => (
                  <option key={index} value={header} title={header}>{optionName(header)}</option>
                ))}
              </select>
            </label>
            {keyColumn && <span className="a10-selected-badge"><SourceLabel text={keyColumn} /></span>}
            <span className="a10-key-guard" aria-hidden="true"><bdi dir="ltr">00123 ≠ 123</bdi></span>
          </p>}
        </>
      )}
      {intake.error && <p className="a8-alert-banner" role="alert">{t(intake.error)}</p>}
    </fieldset>
  );
}

export default function SheetDiffPanel() {
  const id = useId();
  const { t } = useUiLocale();
  const baselineFile = useAuditFile(prepare, /\.(csv|xlsx)$/i, maxSheetDiffSourceBytes, 'Choose a .csv or .xlsx file.');
  const updatedFile = useAuditFile(prepare, /\.(csv|xlsx)$/i, maxSheetDiffSourceBytes, 'Choose a .csv or .xlsx file.');
  const audit = useAuditDownload();
  const [baselineKey, setBaselineKey] = useState('');
  const [updatedKey, setUpdatedKey] = useState('');
  const [result, setResult] = useState<ReturnType<typeof compareSheets>>();
  const [rowStatus, setRowStatus] = useState<keyof typeof statuses | ''>('');
  const [checklistCopied, setChecklistCopied] = useState(false);
  const baseline = baselineFile.source;
  const updated = updatedFile.source;
  const reading = baselineFile.reading || updatedFile.reading;
  const firstIssue = result?.issues[0];
  const rows = rowStatus ? result?.rows.filter(row => row.status === rowStatus) : result?.rows;

  function reset() {
    audit.reset();
    setChecklistCopied(false);
    setResult(undefined);
    setRowStatus('');
  }

  async function copyChecklist() {
    if (!result || !result.issues.length) return;
    const items = result.issues.map(issue => [
      t(issue.source === 'baseline' ? 'Baseline spreadsheet' : 'Updated spreadsheet'),
      issue.line !== null ? t('Line {count}', { count: issue.line }) : '',
      issue.column ?? '',
      issue.value ?? '',
      t(sheetDiffIssueMessage(issue.code)),
      issue.relatedLines.length ? t('Related lines: {lines}.', { lines: issue.relatedLines.slice(0, 10).join(', ') }) : '',
    ].filter(Boolean).join(' · '));
    const ok = await copyPlainTextChecklist(formatPlainTextFixChecklist(t('Spreadsheet comparison results'), items));
    if (ok) setChecklistCopied(true);
  }

  function loadDemo() {
    reset();
    baselineFile.set(prepare(sample.baseline));
    updatedFile.set(prepare(sample.updated));
    setBaselineKey('');
    setUpdatedKey('');
    setResult(compareSheets(sample.baseline, sample.updated));
  }

  function run() {
    if (!baseline || !updated) return;
    reset();
    const key = baselineKey || updatedKey;
    const selection = baselineKey && updatedKey
      ? { baselineKeyColumn: baselineKey, updatedKeyColumn: updatedKey }
      : key && baseline.headers.includes(key) && updated.headers.includes(key)
        ? { keyColumn: key }
        : { baselineKeyColumn: baselineKey || undefined, updatedKeyColumn: updatedKey || undefined };
    setResult(compareSheets(
      { ...baseline.source, worksheet: baseline.worksheet ?? undefined },
      { ...updated.source, worksheet: updated.worksheet ?? undefined },
      selection,
    ));
  }

  return (
    <section aria-labelledby={`${id}-heading`} data-testid="sheet-diff-panel" className="a8-workbench-panel a10-diff">
      <div className="a8-panel-header">
        <div className="a8-header-copy">
          <h2 id={`${id}-heading`}>{t('Spreadsheet Diff')}</h2>
          <p className="a8-subtitle">{t('Compare two CSV or XLSX files by an exact text key. Leading zeros are preserved.')}</p>
        </div>
        <div className="a8-guard-pills" aria-hidden="true">
          <span className="a8-guard-pill"><code dir="ltr">00123 ≠ 123</code></span>
          <span className="a8-guard-pill"><code dir="ltr">CSV · XLSX</code></span>
        </div>
      </div>

      <div className="a8-demo-card">
        <GuidedActions taskId="sheet-diff" onDemo={loadDemo} demoLabel={t('Try two sample spreadsheets')}
          starterLabel={t('Template for a sheet to compare.')}
          progress={guidedProgress({ pending: reading, blocked: !!(baselineFile.error || updatedFile.error) || result?.status === 'blocked',
            ready: result?.status === 'ready', downloadLabel: t('difference reports'),
            setupHint: t('Choose a baseline and an updated spreadsheet.'),
            holdReason: firstIssue && t(sheetDiffIssueMessage(firstIssue.code)) })} />
      </div>

      <div className="a10-diff-inputs">
        <SheetInput side="baseline" intake={baselineFile} reset={reset} keyColumn={baselineKey} onKeyChange={setBaselineKey} />
        <SheetInput side="updated" intake={updatedFile} reset={reset} keyColumn={updatedKey} onKeyChange={setUpdatedKey} />
      </div>

      <p className="a8-action-bar">
        <button type="button" className="button button-primary" disabled={reading || !baseline || !updated} onClick={run}>
          {t('Compare spreadsheets')}
        </button>
      </p>

      {reading && <p className="a8-status-banner" role="status">{t('Reading files on this device…')}</p>}
      {audit.error && <p className="a8-alert-banner" role="alert">{t('The audit could not be created. Try again.')}</p>}

      {result && (
        <section aria-labelledby={`${id}-review`} data-status={result.status} className="a8-review-card">
          <div className="a8-review-head">
            <h3 id={`${id}-review`}>{t('Spreadsheet comparison results')}</h3>
            <p className="a8-status-banner" data-status={result.status} role="status">
              {t(result.status === 'ready' ? 'Comparison reports ready.' : 'Comparison reports held for review.')}
            </p>
          </div>

          {result.keyColumns && (
            <p className="a8-columns-bar a10-key-bar">
              <span>{t('Comparison keys')}</span>
              <span className="a10-key-chip"><SourceLabel text={result.keyColumns.baseline} /></span>
              <span className="a10-key-sep" aria-hidden="true">/</span>
              <span className="a10-key-chip"><SourceLabel text={result.keyColumns.updated} /></span>
            </p>
          )}

          {!!result.issues.length && (
            <ul className="a8-issues-list" aria-label={t('Issues')}>{result.issues.slice(0, 50).map((issue, index) => (
              <li key={index}>{t(issue.source === 'baseline' ? 'Baseline spreadsheet' : 'Updated spreadsheet')}
                {issue.line !== null && ` · ${t('Line {count}', { count: issue.line })}`}
                {issue.column !== null && <> · <SourceLabel text={issue.column} /></>}
                {issue.value !== null && <> · <SourceLabel text={issue.value} /></>}
                {' · '}{t(sheetDiffIssueMessage(issue.code))}
                {!!issue.relatedLines.length && ` ${t('Related lines: {lines}.', { lines: issue.relatedLines.slice(0, 10).join(', ') })}`}
              </li>
            ))}</ul>
          )}
          {result.issues.length > 50 && <p className="a10-truncation-note">{t('Download the audit to see all {count} reported issues.', { count: result.issues.length })}</p>}
          {result.status === 'blocked' && !!result.issues.length && (
            <p className="a12-checklist-bar">
              <button type="button" className="button button-secondary a12-copy-checklist"
                data-testid="copy-fix-checklist"
                data-copied={checklistCopied ? 'true' : undefined}
                onClick={() => void copyChecklist()}>
                {t('Copy Plain-Text Fix Checklist')}
              </button>
            </p>
          )}

          {result.status === 'ready' && (
            <>
              <dl className="a10-kpi">{Object.entries(statuses).map(([status, label]) => (
                <div key={status} data-kind={status}><dt>{t(label)}</dt><dd>{result.summary[status as keyof typeof statuses]}</dd></div>
              ))}</dl>

              <div className="a10-toolbar">
                <label>{t('Filter comparison rows')}{' '}
                  <select value={rowStatus} onChange={event => setRowStatus(event.currentTarget.value as typeof rowStatus)}>
                    <option value="">{t('All comparison rows')}</option>
                    {Object.entries(statuses).map(([status, label]) => <option key={status} value={status}>{t(label)}</option>)}
                  </select>
                </label>
              </div>

              {!!rows?.length && <ol className="a10-diff-rows">{rows.slice(0, 50).map(row => {
                const lead = row.changes[0];
                const teaser = lead
                  ? `${lead.column}: ${teaserCell(lead.before ?? t('(blank)'))} → ${teaserCell(lead.after ?? t('(blank)'))}` +
                    `${lead.percent ? ` (${percentText(lead.percent)})` : ''}` +
                    `${row.changes.length > 1 ? ` · +${row.changes.length - 1}` : ''}`
                  : '';
                return (
                <li key={row.key} data-status={row.status}>
                  <div className="a10-row-head">
                    <span className="a10-row-key"><SourceLabel text={row.key} /></span>
                    <span className="a10-status-pill">{t(statuses[row.status])}</span>
                    {teaser && <span className="a12-diff-teaser"><bdi dir="auto">{teaser}</bdi></span>}
                  </div>
                  {!!row.changes.length && <details className="a10-row-details">
                    <summary>{t('Changed cells ({count})', { count: row.changes.length })}</summary>
                    <ul className="a10-change-list">{row.changes.slice(0, 50).map(change => (
                      <li key={change.column} className="a10-change">
                        <span className="a10-change-col"><SourceLabel text={change.column} /></span>
                        <span className="a10-change-values">
                          <span className="sr-only">{t('Before')} </span>
                          <del className="a10-before"><SourceLabel text={change.before ?? t('(blank)')} /></del>
                          <span className="a10-arrow" aria-hidden="true">→</span>
                          <span className="sr-only">{t('After')} </span>
                          <strong className="a10-after"><SourceLabel text={change.after ?? t('(blank)')} /></strong>
                        </span>
                        {change.deltaCents !== null && (
                          <span className="a10-delta-pill" data-tone={centsTone(change.deltaCents)} title={t('Change in cents')}>
                            <span className="sr-only">{t('Change in cents')} </span>
                            <SourceLabel text={change.deltaCents} />
                            <span aria-hidden="true">¢</span>
                          </span>
                        )}
                        {change.percent && (
                          <span className="a10-delta-pill" data-tone={percentTone(change.percent.numerator)}
                            title={`${change.percent.numerator}/${change.percent.denominator}%`}>
                            <span className="sr-only">{t('Exact percentage change')} </span>
                            <bdi dir="ltr">{percentText(change.percent)}</bdi>
                          </span>
                        )}
                      </li>
                    ))}</ul>
                    {row.changes.length > 50 && <p className="a10-truncation-note">{t('The reports include all changed cells.')}</p>}
                  </details>}
                </li>
                );
              })}</ol>}
              {rows && rows.length > 50 && <p className="a10-truncation-note">{t('The reports include all comparison rows.')}</p>}
            </>
          )}

          <ul className="a8-downloads-bar a10-downloads">
            {result.reportCsv && <li><button type="button" className="button button-primary" onClick={() => {
              if (result.reportCsv) downloadFile(sheetDiffFilenames.csv, new Uint8Array(result.reportCsv).buffer, 'text/csv;charset=utf-8');
            }}>{t('Download difference CSV')}</button></li>}
            {result.reportHtml && <li><button type="button" className="button button-secondary" onClick={() => {
              if (result.reportHtml) downloadFile(sheetDiffFilenames.html, result.reportHtml, 'text/html;charset=utf-8');
            }}>{t('Download offline difference report')}</button></li>}
            {baseline && updated && <li><button type="button" className="button button-secondary" onClick={() =>
              void audit.download(sheetDiffFilenames.audit, () => createSheetDiffAudit(baseline.source, updated.source, result))
            }>{t('Download difference audit')}</button></li>}
          </ul>
        </section>
      )}
    </section>
  );
}
