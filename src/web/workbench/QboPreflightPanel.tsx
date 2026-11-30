import { useEffect, useId, useRef, useState } from 'react';
import { maxMenaCatalogSourceBytes } from '../../core/mena-catalog/source';
import { createQboAudit, preflightQbo, qboAuditFilename } from '../../core/qbo/qbo-preflight';
import { downloadFile } from './downloadFile';
import { copyPlainTextChecklist, formatPlainTextFixChecklist } from './fixChecklist';
import { GuidedActions, guidedProgress } from './GuidedBindings';
import { SourceLabel } from './SourceLabel';
import { issueLocation, qboIssueMessage } from './audit-issue-copy';
import type { UiMessage } from '../i18n/en';
import { useUiLocale } from '../i18n/useUiLocale';

type Input = Parameters<typeof preflightQbo>[0];
type Source = Pick<Input, 'filename' | 'bytes'>;
type Settings = Required<Omit<Input, keyof Source>>;
const defaults = { dateOrder: 'auto', layout: '3col', creditDebitConvention: 'auto' } as const satisfies Settings;
const sample: Source = {
  filename: 'synthetic-bank-transactions.csv',
  bytes: new TextEncoder().encode('Date,Description,Amount\r\n2026-04-03,Shop payout,$250.00\r\n2026-04-15,Shipping,(125.50)\r\n'),
};

export default function QboPreflightPanel() {
  const id = useId();
  const { locale, t } = useUiLocale();
  const revision = useRef(0);
  const [source, setSource] = useState<Source>();
  const [settings, setSettings] = useState<Settings>(defaults);
  const [review, setReview] = useState<{ input: Input; result: ReturnType<typeof preflightQbo> }>();
  const auditRequest = useRef<{ review: NonNullable<typeof review>; pending: Promise<string> }>(undefined);
  const [error, setError] = useState<UiMessage | ''>('');
  const [reading, setReading] = useState(false);
  const [checklistCopied, setChecklistCopied] = useState(false);
  const result = review?.result;
  const firstIssue = result?.diagnostics[0];

  useEffect(() => () => {
    revision.current += 1;
    auditRequest.current = undefined;
  }, []);

  function showReview(next?: typeof review) {
    auditRequest.current = undefined;
    setChecklistCopied(false);
    setReview(next);
  }

  async function copyChecklist() {
    if (!result || !result.diagnostics.length) return;
    const items = result.diagnostics.map(finding => {
      const location = issueLocation(finding.column);
      const col = locale !== 'en' && location ? t(location) : finding.column;
      const msg = locale === 'en' ? finding.message : t(qboIssueMessage(finding.code));
      const rel = finding.relatedLines?.length
        ? ` ${t('Related lines: {lines}.', { lines: finding.relatedLines.slice(0, 10).join(', ') })}`
        : '';
      return `${t('Line {count}', { count: finding.line })} · ${col} · ${msg}${rel}`;
    });
    const ok = await copyPlainTextChecklist(formatPlainTextFixChecklist(t('Bank preflight review'), items));
    if (ok) setChecklistCopied(true);
  }

  function run(input: Input) {
    setError('');
    showReview({ input, result: preflightQbo(input) });
  }

  function loadDemo() {
    ++revision.current;
    setReading(false);
    setSource(sample);
    setSettings(defaults);
    run({ ...sample, ...defaults });
  }

  async function loadFile(file: File) {
    const attempt = ++revision.current;
    setSource(undefined);
    showReview();
    setReading(false);
    setError('');
    if (!/\.csv$/i.test(file.name)) {
      setError('Choose a bank or payout file with a .csv extension.');
      return;
    }
    if (file.size > maxMenaCatalogSourceBytes) {
      setError('Choose a CSV of at most 25,000,000 bytes.');
      return;
    }
    setReading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (attempt === revision.current) setSource({ filename: file.name, bytes });
    } catch {
      if (attempt === revision.current) setError('The CSV could not be read.');
    } finally {
      if (attempt === revision.current) setReading(false);
    }
  }

  function updateSettings(next: Partial<Settings>) {
    setSettings({ ...settings, ...next });
    showReview();
    if (source) setError('');
  }

  async function downloadAudit() {
    if (!review) return;
    setError('');
    if (!auditRequest.current || auditRequest.current.review !== review) {
      auditRequest.current = { review, pending: createQboAudit(review.input, review.result) };
    }
    const requested = auditRequest.current;
    try {
      const audit = await requested.pending;
      if (requested === auditRequest.current) downloadFile(qboAuditFilename, audit, 'application/json;charset=utf-8');
    } catch {
      if (requested === auditRequest.current) {
        auditRequest.current = undefined;
        setError('The QuickBooks audit could not be created.');
      }
    }
  }

  return (
    <section className="price-section a8-workbench-panel" aria-labelledby={`${id}-heading`} data-testid="qbo-preflight-panel">
      <div className="a8-panel-header">
        <div className="a8-header-copy">
          <span className="a8-eyebrow">{t("100% Browser-Local · QuickBooks Online Bank CSV · 1,000-Row Chunking")}</span>
          <h2 id={`${id}-heading`}>{t("QuickBooks Online Bank Preflight")}</h2>
          <p className="a8-subtitle">{t("Prepare a bank-upload CSV. Journal entries use a separate import schema with accounts and balanced lines.")}</p>
        </div>
        <div className="a8-guard-pills" aria-label={t("QuickBooks Online formatting guarantees")}>
          <span className="a8-guard-pill">{t('Signed Math:')}{' '}<code>($125.50) → -125.50</code></span>
          <span className="a8-guard-pill a8-guard-pill-amber">{t('Ambiguous Date Guard:')}{' '}<code>03/04/2026</code></span>
        </div>
      </div>

      <div className="a8-card">
        <div className="a8-intake-row">
          <div className="a8-demo-card">
            <GuidedActions taskId="qbo-preflight" onDemo={loadDemo} demoLabel={t('Try synthetic bank transactions')} starterLabel={t('Template for bank transactions.')}
              progress={guidedProgress({
                pending: reading, blocked: Boolean(error) || result?.status === 'blocked', ready: Boolean(result?.chunks.length),
                downloadLabel: t('bank-upload CSV'), holdReason: error ? t(error)
                  : firstIssue && (locale === 'en' ? firstIssue.message : t(qboIssueMessage(firstIssue.code))),
                setupHint: t('Add your bank CSV and choose the source date order if the dates are ambiguous.'),
              })} />
            <p className="a8-file-hint">
              {locale === 'en' ? <>Verifies <bdi dir="ltr">$250.00</bdi> and <bdi dir="ltr">(125.50) → -125.50</bdi> with exact integer-cent math and duplicate fingerprinting.</>
                : t('Verifies $250.00 and (125.50) → -125.50 with exact integer-cent math and duplicate fingerprinting.')}
            </p>
          </div>

          <div className="a8-drop-card">
            <p className="a12-local-cue">
              {t('Processed 100% in this browser tab — your file is never uploaded to any server.')}
            </p>
            <label className="a8-file-label">
              <span>{t("Choose bank or payout CSV")}</span>
              <input type="file" accept=".csv" onChange={event => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                input.value = '';
                if (file) void loadFile(file);
              }} />
            </label>
            <p className="a8-file-hint">{t("Checks dates, signed amounts, duplicate groups, and 350 KB / 1,000-row QBO limits locally.")}</p>
          </div>
        </div>

        {source && (
          <p className="a8-single-source">
            <span>{t("Source:")}</span>
            <strong className="a8-source-name"><SourceLabel text={source.filename} /></strong>
          </p>
        )}
      </div>

      <div className="a8-card">
        <fieldset className="repair-options a8-settings-fieldset">
          <legend>{t("Bank upload settings")}</legend>
          <div className="a8-settings-grid">
            <label>{t("Source date order")}
              <select value={settings.dateOrder} onChange={event => updateSettings({ dateOrder: event.currentTarget.value as Settings['dateOrder'] })}>
                <option value="auto">{t("Detect unambiguous dates")}</option>
                <option value="MDY">{t("Month first (MM/DD/YYYY)")}</option>
                <option value="DMY">{t("Day first (DD/MM/YYYY)")}</option>
              </select>
            </label>
            <label>{t("Bank CSV layout")}
              <select value={settings.layout} onChange={event =>
                updateSettings({ layout: event.currentTarget.value === '4col' ? '4col' : '3col' })}>
                <option value="3col">{t("Date, Description, Amount")}</option>
                <option value="4col">{t("Date, Description, Credit, Debit")}</option>
              </select>
            </label>
            <label>{t("Source Credit / Debit convention")}
              <select value={settings.creditDebitConvention} onChange={event =>
                updateSettings({ creditDebitConvention: event.currentTarget.value as Settings['creditDebitConvention'] })}>
                <option value="auto">{t("Confirm if ambiguous")}</option>
                <option value="bank">{t("Bank · Credit is money in")}</option>
                <option value="intuit">{t("Intuit example · Credit is money spent")}</option>
              </select>
            </label>
          </div>
          <div className="a8-policy-strip">
            <span className="a8-policy-chip">
              {t('Layout: {layout}', { layout: t(settings.layout === '3col' ? '3-Column (Date, Description, Amount)' : '4-Column (Date, Description, Credit, Debit)') })}
            </span>
            <span className="a8-policy-chip" data-tone={settings.dateOrder === 'auto' ? 'amber' : undefined}>
              {t('Date Order: {order}', { order: settings.dateOrder === 'auto' ? t('Fail-closed on ambiguous dates')
                : settings.dateOrder === 'MDY' ? 'MM/DD/YYYY' : 'DD/MM/YYYY' })}
            </span>
          </div>
        </fieldset>

        <p className="a8-action-bar">
          <button type="button" className="button button-primary" disabled={!source || reading}
            onClick={() => { if (source) run({ ...source, ...settings }); }}>{t("Run bank preflight")}</button>
        </p>
      </div>

      {reading && <p className="a8-summary-line" role="status">{t("Reading the CSV on this device…")}</p>}
      {error && <p className="a8-alert-banner" role="alert">{t(error)}</p>}

      {result && (
        <section className="a8-review-card" data-status={result.status} aria-labelledby={`${id}-review`}>
          <div className="a8-review-head">
            <h3 id={`${id}-review`}>{t("Bank preflight review")}</h3>
            <p className="a8-status-banner" data-status={result.status} role="status">
              {t(result.status === 'ready' ? 'Bank-upload CSV ready.' : 'Bank-upload CSV held for review.')}
            </p>
          </div>

          <div className="a8-kpi-grid">
            <div className="a8-kpi-tile">
              <span>{t("Source rows")}</span>
              <strong>{result.rowCount}</strong>
            </div>
            <div className="a8-kpi-tile">
              <span>{t("QBO CSV parts (≤ 1,000)")}</span>
              <strong>{result.chunks.length}</strong>
            </div>
            <div className="a8-kpi-tile" data-tone={result.diagnostics.length > 0 ? 'red' : undefined}>
              <span>{t("Flagged issues")}</span>
              <strong>{result.diagnostics.length}</strong>
            </div>
          </div>

          <p className="a8-summary-line">{t('{rows} source rows · {parts} bank-upload CSV parts', { rows: result.rowCount, parts: result.chunks.length })}</p>

          {result.diagnostics.length > 0 && (
            <div className="a8-issues-box">
              <h4>{t("Issues")}</h4>
              <ul className="a8-issues-list">{result.diagnostics.slice(0, 50).map((finding, index) => {
                const location = issueLocation(finding.column);
                return <li key={index}>{t('Line {count}', { count: finding.line })} · <SourceLabel text={locale !== 'en' && location ? t(location) : finding.column} />
                  {' · '}{locale === 'en' ? finding.message : t(qboIssueMessage(finding.code))}
                  {finding.relatedLines?.length ? <> {t('Related lines: {lines}.', { lines: finding.relatedLines.slice(0, 10).join(', ') })}</> : null}
                </li>;
              })}</ul>
              {result.diagnostics.length > 50 && <p className="a8-file-hint">{t('Download the audit to see all {count} reported issues.', { count: result.diagnostics.length })}</p>}
              {result.status === 'blocked' && (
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

          {result.chunks.length > 0 && (
            <div className="a8-guidance-box">
              <p>{locale === 'en'
                ? <>Choose <strong><bdi dir="ltr">{result.outputDateOrder === 'DMY' ? 'DD/MM/YYYY' : 'MM/DD/YYYY'}</bdi></strong> when mapping dates in QuickBooks.</>
                : t('Choose {format} when mapping dates in QuickBooks.', { format: result.outputDateOrder === 'DMY' ? 'DD/MM/YYYY' : 'MM/DD/YYYY' })}</p>
              <p>{t("Import parts separately in order. Each part contains at most 1,000 transactions and 350 KB.")}</p>
              {settings.layout === '4col' && <p>{t("For the upload, map Credit to Money Spent and Debit to Money Received.")}</p>}
            </div>
          )}

          <div className="a8-downloads-bar">
            {result.chunks.length > 0 && (
              <ul className="a8-chunk-list">{result.chunks.map((part, index) => (
                <li key={part.filename}>
                  <button type="button" className="button button-primary"
                    onClick={() => downloadFile(part.filename, new Uint8Array(part.bytes).buffer, 'text/csv;charset=utf-8')}>
                    {t('Download bank CSV part {part} ({count} rows)', { part: index + 1, count: part.rowCount })}
                  </button>
                </li>
              ))}</ul>
            )}
            <button type="button" className="button button-secondary" onClick={() => void downloadAudit()}>
              {t("Download bank preflight audit")}
            </button>
          </div>
        </section>
      )}
    </section>
  );
}
