import { useEffect, useId, useRef, useState } from 'react';
import { maxMenaCatalogSourceBytes } from '../../core/mena-catalog/source';
import { createQboAudit, preflightQbo, qboAuditFilename } from '../../core/qbo/qbo-preflight';
import { downloadFile } from './downloadFile';
import { GuidedActions, guidedProgress } from './GuidedExperience';
import { SourceLabel } from './SourceLabel';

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
  const revision = useRef(0);
  const [source, setSource] = useState<Source>();
  const [settings, setSettings] = useState<Settings>(defaults);
  const [review, setReview] = useState<{ input: Input; result: ReturnType<typeof preflightQbo> }>();
  const auditRequest = useRef<{ review: NonNullable<typeof review>; pending: Promise<string> }>(undefined);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const result = review?.result;

  useEffect(() => () => {
    revision.current += 1;
    auditRequest.current = undefined;
  }, []);

  function showReview(next?: typeof review) {
    auditRequest.current = undefined;
    setReview(next);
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
    } catch (cause) {
      if (attempt === revision.current) setError(cause instanceof Error ? cause.message : 'The CSV could not be read.');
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
          <span className="a8-eyebrow">100% Browser-Local · QuickBooks Online Bank CSV · 1,000-Row Chunking</span>
          <h2 id={`${id}-heading`}>QuickBooks Online Bank Preflight</h2>
          <p className="a8-subtitle">Prepare a bank-upload CSV. Journal entries use a separate import schema with accounts and balanced lines.</p>
        </div>
        <div className="a8-guard-pills" aria-label="QuickBooks Online formatting guarantees">
          <span className="a8-guard-pill">Signed Math: <code>($125.50) → -125.50</code></span>
          <span className="a8-guard-pill a8-guard-pill-amber">Ambiguous Date Guard: <code>03/04/2026</code></span>
        </div>
      </div>

      <div className="a8-card">
        <div className="a8-intake-row">
          <div className="a8-demo-card">
            <GuidedActions taskId="qbo-preflight" onDemo={loadDemo} demoLabel="Try synthetic bank transactions"
              progress={guidedProgress({
                pending: reading, blocked: Boolean(error) || result?.status === 'blocked', ready: Boolean(result?.chunks.length),
                downloadLabel: 'bank-upload CSV', holdReason: error || result?.diagnostics[0]?.message,
                setupHint: 'Add your bank CSV and choose the source date order if the dates are ambiguous.',
              })} />
            <p className="a8-file-hint">
              Verifies <bdi dir="ltr">$250.00</bdi> and <bdi dir="ltr">(125.50) → -125.50</bdi> with exact integer-cent math and duplicate fingerprinting.
            </p>
          </div>

          <div className="a8-drop-card">
            <label className="a8-file-label">
              <span>Choose bank or payout CSV</span>
              <input type="file" accept=".csv" onChange={event => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                input.value = '';
                if (file) void loadFile(file);
              }} />
            </label>
            <p className="a8-file-hint">Checks dates, signed amounts, duplicate groups, and 350 KB / 1,000-row QBO limits locally.</p>
          </div>
        </div>

        {source && (
          <p className="a8-single-source">
            <span>Source:</span>
            <strong className="a8-source-name"><SourceLabel text={source.filename} /></strong>
          </p>
        )}
      </div>

      <div className="a8-card">
        <fieldset className="repair-options a8-settings-fieldset">
          <legend>Bank upload settings</legend>
          <div className="a8-settings-grid">
            <label>Source date order
              <select value={settings.dateOrder} onChange={event => updateSettings({ dateOrder: event.currentTarget.value as Settings['dateOrder'] })}>
                <option value="auto">Detect unambiguous dates</option>
                <option value="MDY">Month first (MM/DD/YYYY)</option>
                <option value="DMY">Day first (DD/MM/YYYY)</option>
              </select>
            </label>
            <label>Bank CSV layout
              <select value={settings.layout} onChange={event =>
                updateSettings({ layout: event.currentTarget.value === '4col' ? '4col' : '3col' })}>
                <option value="3col">Date, Description, Amount</option>
                <option value="4col">Date, Description, Credit, Debit</option>
              </select>
            </label>
            <label>Source Credit / Debit convention
              <select value={settings.creditDebitConvention} onChange={event =>
                updateSettings({ creditDebitConvention: event.currentTarget.value as Settings['creditDebitConvention'] })}>
                <option value="auto">Confirm if ambiguous</option>
                <option value="bank">Bank · Credit is money in</option>
                <option value="intuit">Intuit example · Credit is money spent</option>
              </select>
            </label>
          </div>
          <div className="a8-policy-strip">
            <span className="a8-policy-chip">
              Layout: {settings.layout === '3col' ? '3-Column (Date, Description, Amount)' : '4-Column (Date, Description, Credit, Debit)'}
            </span>
            <span className="a8-policy-chip" data-tone={settings.dateOrder === 'auto' ? 'amber' : undefined}>
              Date Order: {settings.dateOrder === 'auto' ? 'Fail-closed on ambiguous dates' : settings.dateOrder === 'MDY' ? 'MM/DD/YYYY' : 'DD/MM/YYYY'}
            </span>
          </div>
        </fieldset>

        <p className="a8-action-bar">
          <button type="button" className="button button-primary" disabled={!source || reading}
            onClick={() => { if (source) run({ ...source, ...settings }); }}>Run bank preflight</button>
        </p>
      </div>

      {reading && <p className="a8-summary-line" role="status">Reading the CSV on this device…</p>}
      {error && <p className="a8-alert-banner" role="alert">{error}</p>}

      {result && (
        <section className="a8-review-card" data-status={result.status} aria-labelledby={`${id}-review`}>
          <div className="a8-review-head">
            <h3 id={`${id}-review`}>Bank preflight review</h3>
            <p className="a8-status-banner" data-status={result.status} role="status">
              {result.status === 'ready' ? 'Bank-upload CSV ready.' : 'Bank-upload CSV held for review.'}
            </p>
          </div>

          <div className="a8-kpi-grid">
            <div className="a8-kpi-tile">
              <span>Source rows</span>
              <strong>{result.rowCount}</strong>
            </div>
            <div className="a8-kpi-tile">
              <span>QBO CSV parts (≤ 1,000)</span>
              <strong>{result.chunks.length}</strong>
            </div>
            <div className="a8-kpi-tile" data-tone={result.diagnostics.length > 0 ? 'red' : undefined}>
              <span>Flagged issues</span>
              <strong>{result.diagnostics.length}</strong>
            </div>
          </div>

          <p className="a8-summary-line">{result.rowCount} source rows · {result.chunks.length} bank-upload CSV parts</p>

          {result.diagnostics.length > 0 && (
            <div className="a8-issues-box">
              <h4>Issues</h4>
              <ul className="a8-issues-list">{result.diagnostics.slice(0, 50).map((finding, index) => (
                <li key={index}>Line {finding.line} · <SourceLabel text={finding.column} /> · {finding.message}
                  {finding.relatedLines?.length ? <> Related lines: {finding.relatedLines.slice(0, 10).join(', ')}.</> : null}
                </li>
              ))}</ul>
              {result.diagnostics.length > 50 && <p className="a8-file-hint">Download the audit to see all {result.diagnostics.length} reported issues.</p>}
            </div>
          )}

          {result.chunks.length > 0 && (
            <div className="a8-guidance-box">
              <p>Choose <strong><bdi dir="ltr">{result.outputDateOrder === 'DMY' ? 'DD/MM/YYYY' : 'MM/DD/YYYY'}</bdi></strong> when mapping dates in QuickBooks.</p>
              <p>Import parts separately in order. Each part contains at most 1,000 transactions and 350 KB.</p>
              {settings.layout === '4col' && <p>For the upload, map Credit to Money Spent and Debit to Money Received.</p>}
            </div>
          )}

          <div className="a8-downloads-bar">
            {result.chunks.length > 0 && (
              <ul className="a8-chunk-list">{result.chunks.map((part, index) => (
                <li key={part.filename}>
                  <button type="button" className="button button-primary"
                    onClick={() => downloadFile(part.filename, new Uint8Array(part.bytes).buffer, 'text/csv;charset=utf-8')}>
                    Download bank CSV part {index + 1} ({part.rowCount} rows)
                  </button>
                </li>
              ))}</ul>
            )}
            <button type="button" className="button button-secondary" onClick={() => void downloadAudit()}>
              Download bank preflight audit
            </button>
          </div>
        </section>
      )}
    </section>
  );
}
