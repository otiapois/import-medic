import { useRef, useState } from 'react';
import {
  encodingOverrides, inspectMojibake, maxEncodingSourceBytes, transcodeDelimiterByName, transcodeDelimiterNames, transcodeFilenames,
} from '../../core/encoding/mojibake-inspector';
import type { SourceEncoding } from '../../core/encoding/mojibake-inspector';
import { useUiLocale } from '../i18n/useUiLocale';
import { downloadFile } from './downloadFile';
import { copyPlainTextChecklist, formatPlainTextFixChecklist } from './fixChecklist';
import { useGuidedTaskDemo } from './GuidedBindings';

const sample = 'SKU,Name\r\n00123,Ø³Ø¹ÙˆØ¯ÙŠ\r\n00881,cafÃ©\r\n';

export default function EncodingInspectorPanel() {
  const { t } = useUiLocale();
  const section = useRef<HTMLElement>(null);
  const version = useRef(0);
  const [source, setSource] = useState<File>();
  const [encoding, setEncoding] = useState<SourceEncoding>();
  const [delimiter, setDelimiter] = useState<keyof typeof transcodeDelimiterByName>();
  const [result, setResult] = useState<Awaited<ReturnType<typeof inspectMojibake>>>();
  const [reading, setReading] = useState(false);
  const [failure, setFailure] = useState(false);
  const [tooLarge, setTooLarge] = useState(false);
  const [checklistCopied, setChecklistCopied] = useState(false);

  function clearResult() {
    version.current += 1;
    setReading(false);
    setFailure(false);
    setTooLarge(false);
    setChecklistCopied(false);
    setResult(undefined);
  }

  async function run(file?: File) {
    clearResult();
    const request = version.current;
    if (file && file.size > maxEncodingSourceBytes) {
      setTooLarge(true);
      return;
    }
    setReading(true);
    try {
      const bytes = file ? new Uint8Array(await file.arrayBuffer()) : new TextEncoder().encode(sample);
      const next = await inspectMojibake(bytes, file ? {
        sourceEncoding: encoding, delimiter: delimiter ? transcodeDelimiterByName[delimiter] : undefined,
      } : undefined);
      if (version.current === request) setResult(next);
    } catch {
      if (version.current === request) setFailure(true);
    } finally {
      if (version.current === request) setReading(false);
    }
  }

  function demo() {
    setSource(undefined);
    setEncoding(undefined);
    setDelimiter(undefined);
    void run();
  }

  async function copyChecklist() {
    if (!result || !result.diagnostics.length) return;
    const items = result.diagnostics.map(({ code, message, line, column }) => [
      code,
      line !== null ? t('Line {count}', { count: line }) : '',
      column !== null ? t('Column {count}', { count: column }) : '',
      message,
    ].filter(Boolean).join(' · '));
    const ok = await copyPlainTextChecklist(formatPlainTextFixChecklist(t('Encoding inspection results'), items));
    if (ok) setChecklistCopied(true);
  }

  useGuidedTaskDemo('encoding-inspector', section, demo);

  const hasTier1 = Boolean(result?.output) || Boolean(result?.mojibake.length);
  const hasTier2 = Boolean(result?.diagnostics.length);

  return (
    <section ref={section} tabIndex={-1} aria-labelledby="a12-encoding-heading" className="a8-workbench-panel a12-enc">
      <div className="a8-panel-header">
        <div className="a8-header-copy">
          <h2 id="a12-encoding-heading">{t('Inspect CSV Encoding')}</h2>
          <p className="a8-subtitle">{t('Review suspected garbled text. The converted CSV keeps the original decoded cells.')}</p>
        </div>
        <div className="a8-guard-pills" aria-hidden="true">
          <span className="a8-guard-pill"><code dir="ltr">UTF-8 BOM · EF BB BF</code></span>
          <span className="a8-guard-pill"><code dir="ltr">Windows-1256 · 1252</code></span>
          <span className="a8-guard-pill"><code dir="ltr">CSV · TSV</code></span>
        </div>
      </div>

      <div className="a8-card">
        <form className="a12-enc-form" onSubmit={event => { event.preventDefault(); if (source) void run(source); }}>
          <div className="a12-enc-intake">
            <div className="a8-demo-card">
              <button type="button" className="button button-secondary a12-enc-demo-btn" onClick={demo}>
                {t('Try a synthetic encoding sample')}
              </button>
              <p className="a8-file-hint a12-sample-preview">
                <bdi dir="ltr">00123 · Ø³Ø¹ÙˆØ¯ÙŠ</bdi>
                <span aria-hidden="true">·</span>
                <bdi dir="ltr">00881 · cafÃ©</bdi>
              </p>
            </div>

            <div className="a8-drop-card a12-enc-drop">
              <p className="a12-local-cue">
                {t('Processed 100% in this browser tab — your file is never uploaded to any server.')}
              </p>
              <label className="a8-file-label">
                <span>{t('Choose a CSV or TSV file')}</span>
                <input type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values"
                  onChange={event => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = '';
                    clearResult();
                    setSource(file);
                  }} />
              </label>
              {source ? <p className="a12-source-chip"><span>{t('Source file')}</span> <bdi dir="ltr">{source.name}</bdi></p> : null}
            </div>
          </div>

          <div className="a12-enc-controls">
            <div className="a12-enc-settings">
              <p><label>{t('Source encoding')} <select value={encoding ?? ''} onChange={event => {
                clearResult();
                setEncoding((event.currentTarget.value || undefined) as SourceEncoding | undefined);
              }}>
                <option value="">{t('Detect automatically')}</option>
                {encodingOverrides.map(value => <option key={value} value={value}>{value}</option>)}
              </select></label></p>
              <p><label>{t('Field delimiter')} <select value={delimiter ?? ''} onChange={event => {
                clearResult();
                setDelimiter((event.currentTarget.value || undefined) as typeof delimiter);
              }}>
                <option value="">{t('Detect automatically')}</option>
                {transcodeDelimiterNames.map(value => <option key={value} value={value}>{t(value === 'comma' ? 'Comma' : value === 'semicolon' ? 'Semicolon' : 'Tab')}</option>)}
              </select></label></p>
            </div>

            <p className="a8-action-bar">
              <button type="submit" className="button button-primary" disabled={!source || reading}>{t('Inspect local file')}</button>
            </p>
          </div>
        </form>
      </div>

      {reading ? <p className="a8-summary-line" role="status">{t('Reading the CSV on this device…')}</p> : null}
      {failure || tooLarge ? <p className="a8-alert-banner" role="alert">{t(tooLarge ? 'Choose a file of at most 16 MiB.' : 'The CSV could not be read.')}</p> : null}

      {result ? (
        <section aria-labelledby="a12-encoding-result" className="a8-review-card a12-enc-result" data-status={result.status}>
          <div className="a8-review-head">
            <h3 id="a12-encoding-result">{t('Encoding inspection results')}</h3>
            <p className="a8-status-banner" data-status={result.status} role="status">
              {t(result.status === 'ready' ? 'UTF-8 BOM CSV ready.' : 'CSV conversion held for review.')}
            </p>
          </div>

          <dl className="a12-enc-facts">
            <div className="a12-fact-tile">
              <dt>{t('Detected encoding')}</dt>
              <dd>{result.encoding ? <bdi dir="ltr">{result.encoding}</bdi> : t('Undetermined')}</dd>
            </div>
            <div className="a12-fact-tile">
              <dt>{t('Field delimiter')}</dt>
              <dd>{result.delimiter == null ? t('Undetermined') : t(result.delimiter === ',' ? 'Comma' : result.delimiter === ';' ? 'Semicolon' : 'Tab')}</dd>
            </div>
            <div className="a12-fact-tile">
              <dt>{t('Rows and columns')}</dt>
              <dd>{t('{rows} rows · {columns} columns', { rows: result.rowCount, columns: result.columnCount })}</dd>
            </div>
          </dl>

          {(hasTier1 || hasTier2) ? (
            <div className="a12-tier-grid" data-both={hasTier1 && hasTier2 ? 'true' : undefined}>
              {hasTier1 ? (
                <div className="a12-tier-card" data-tier="1">
                  <p className="a12-tier-head">{t('Tier 1 · Losslessly auto-fixable')}</p>
                  {result.output ? (
                    <p className="a12-bom-ready">{t('UTF-8 BOM (EF BB BF) ready for export')}</p>
                  ) : null}
                  {result.mojibake.length ? (
                    <section className="a12-mojibake" aria-label={t('Suspected garbled text')}>
                      <h4>{t('Suspected garbled text')}</h4>
                      <ul className="a12-mojibake-list">{result.mojibake.map(({ line, column, before, after }) => (
                        <li key={line + '-' + column} className="a12-mojibake-item">
                          <span className="a12-mojibake-loc">
                            {t('Line {count}', { count: line })} · {t('Column {count}', { count: column })}
                          </span>
                          <dl className="a12-mojibake-pair">
                            <div className="a12-pair-cell" data-side="before">
                              <dt>{t('Original value')}</dt>
                              <dd className="a12-before"><bdi dir="ltr">{before}</bdi></dd>
                            </div>
                            <div className="a12-pair-cell" data-side="after">
                              <dt>{t('Suggested reading')}</dt>
                              <dd className="a12-after"><bdi dir="auto">{after}</bdi></dd>
                            </div>
                          </dl>
                        </li>
                      ))}</ul>
                    </section>
                  ) : null}
                </div>
              ) : null}

              {hasTier2 ? (
                <div className="a12-tier-card" data-tier="2">
                  <p className="a12-tier-head">{t('Tier 2 · Irreversible loss — stop & verify source sheet (never guess)')}</p>
                  <ul className="a8-issues-list a12-enc-issues" aria-label={t('Issues')}>{result.diagnostics.map(({ code, message, line, column }, index) => (
                    <li key={index}><bdi dir="ltr">{code}</bdi>{line !== null ? ' · ' + t('Line {count}', { count: line }) : ''}
                      {column !== null ? ' · ' + t('Column {count}', { count: column }) : ''}<p>{message}</p></li>
                  ))}</ul>
                  {result.status !== 'ready' ? (
                    <p className="a12-checklist-bar">
                      <button type="button" className="button button-secondary a12-copy-checklist"
                        data-testid="copy-fix-checklist"
                        data-copied={checklistCopied ? 'true' : undefined}
                        onClick={() => void copyChecklist()}>
                        {t('Copy Plain-Text Fix Checklist')}
                      </button>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          <p className="a12-tier-key">
            <strong>{t('Tier 2 examples:')}</strong>{' '}
            <bdi dir="ltr" className="a12-tier-tokens">???? · 00881 → 881 · 10-Oct</bdi>{' — '}
            {t('Duplicate SKUs or already-corrupted cells must be recovered from the untouched source export or checked in Spreadsheet Diff.')}
          </p>

          <div className="a8-downloads-bar a12-downloads">
            {result.output ? <button type="button" className="button button-primary" onClick={() => {
              if (result.output) downloadFile(transcodeFilenames.csv, new Uint8Array(result.output).buffer, 'text/csv;charset=utf-8');
            }}>{t('Download UTF-8 BOM CSV')}</button> : null}
            <button type="button" className="button button-secondary" onClick={() => {
              const { output: _output, ...audit } = result;
              downloadFile(transcodeFilenames.audit, JSON.stringify(audit, null, 2) + '\n', 'application/json');
            }}>{t('Download encoding audit')}</button>
          </div>
        </section>
      ) : null}
    </section>
  );
}
