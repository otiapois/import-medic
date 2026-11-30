import { useId, useState } from 'react';
import {
  altTextFilenames, altTextPlatforms, auditAltText, createAltTextAudit, maxAltTextSourceBytes,
  type AltTextOptions, type AltTextSource,
} from '../../core/seo-alt/alt-text-auditor';
import { UI_LOCALES } from '../i18n/ui-locale';
import { useUiLocale } from '../i18n/useUiLocale';
import { downloadFile } from './downloadFile';
import { copyPlainTextChecklist, formatPlainTextFixChecklist } from './fixChecklist';
import { GuidedActions, guidedProgress } from './GuidedBindings';
import { SourceLabel } from './SourceLabel';
import { useAuditFile } from './useAuditFile';
import { useAuditDownload } from './useAuditDownload';
import { altTextIssueMessage } from './audit-issue-copy';

const defaultOptions = { platform: 'shopify', language: 'en', altColumn: '' } as const;
const sample: AltTextSource = {
  filename: 'sample-product-images.csv',
  bytes: new TextEncoder().encode(
    'Handle,Title,Option1 Value,Vendor,Image Src,Image Alt Text,SEO Description\r\n' +
    'cafe-tray,Café tray,Blue,Studio,https://example.com/tray.jpg,,Blue ceramic tray\r\n',
  ),
};

const platformNames = { shopify: 'Shopify', salla: 'Salla', zid: 'Zid', woocommerce: 'WooCommerce' } as const;
const findings = {
  ready: 'Alt-text update and rollback ready.',
  'no-changes': 'Audit complete. No alt-text updates are required.',
  blocked: 'Alt-text update and rollback held for review.',
} as const;

export default function AltTextAuditorPanel() {
  const id = useId();
  const { t } = useUiLocale();
  const file = useAuditFile((source: AltTextSource) => source, /\.csv$/i, maxAltTextSourceBytes, 'Choose a product .csv file.');
  const audit = useAuditDownload();
  const [options, setOptions] = useState<Required<AltTextOptions>>(defaultOptions);
  const [result, setResult] = useState<ReturnType<typeof auditAltText>>();
  const [checklistCopied, setChecklistCopied] = useState(false);
  const source = file.source;
  const blocker = result?.issues.find(issue => issue.severity === 'blocking');

  function reset() {
    audit.reset();
    setChecklistCopied(false);
    setResult(undefined);
  }

  async function copyChecklist() {
    if (!result || !result.issues.length) return;
    const items = result.issues.map(issue => [
      t(issue.severity === 'blocking' ? 'Blocking issue' : 'Warning'),
      issue.line !== null ? t('Line {count}', { count: issue.line }) : '',
      issue.column ?? '',
      issue.value ?? '',
      t(altTextIssueMessage(issue.code)),
      issue.relatedLines.length ? t('Related lines: {lines}.', { lines: issue.relatedLines.slice(0, 10).join(', ') }) : '',
    ].filter(Boolean).join(' · '));
    const ok = await copyPlainTextChecklist(formatPlainTextFixChecklist(t('Product SEO audit results'), items));
    if (ok) setChecklistCopied(true);
  }

  function update(next: Partial<Required<AltTextOptions>>) {
    reset();
    setOptions({ ...options, ...next });
  }

  function loadDemo() {
    reset();
    file.set(sample);
    setOptions(defaultOptions);
    setResult(auditAltText(sample, { platform: 'shopify' }));
  }

  return (
    <section aria-labelledby={`${id}-heading`} data-testid="alt-text-auditor-panel" className="a8-workbench-panel a10-alt">
      <div className="a8-panel-header">
        <div className="a8-header-copy">
          <h2 id={`${id}-heading`}>{t('Image Alt Text & Product SEO Audit')}</h2>
          <p className="a8-subtitle">{t('Check product image and SEO fields locally, then review the proposed alt text before importing.')}</p>
        </div>
        <div className="a8-guard-pills" aria-hidden="true">
          <span className="a8-guard-pill"><bdi dir="ltr">Shopify · Salla · Zid · WooCommerce</bdi></span>
          <span className="a8-guard-pill"><code dir="ltr">125 / 160</code></span>
          <span className="a8-guard-pill"><code dir="ltr">HTTPS</code></span>
        </div>
      </div>

      <div className="a8-demo-card">
        <GuidedActions taskId="alt-text-audit" onDemo={loadDemo} demoLabel={t('Try a sample product catalog')}
          starterLabel={t('Template for a Shopify product catalog.')}
          progress={guidedProgress({ pending: file.reading, blocked: !!file.error || result?.status === 'blocked',
            ready: result?.status === 'ready', checkedWithoutDownload: result?.status === 'no-changes',
            warnings: !!result?.summary.warnings, hasRollback: !!result?.rollbackCsv, downloadLabel: t('product CSV'),
            setupHint: t('Choose a store platform and add its product CSV.'),
            holdReason: blocker && t(altTextIssueMessage(blocker.code)),
          })} />
      </div>

      <div className="a8-card">
        <fieldset className="a8-settings-fieldset">
          <legend>{t('Product audit settings')}</legend>
          <div className="a10-alt-grid">
            <p><label>{t('Store platform')}{' '}
              <select value={options.platform} onChange={event => update({ platform: event.currentTarget.value as AltTextOptions['platform'] })}>
                {altTextPlatforms.map(platform => <option key={platform} value={platform}>{platformNames[platform]}</option>)}
              </select>
            </label></p>
            <p><label>{t('Language for exported alt text')}{' '}
              <select value={options.language} onChange={event => update({ language: event.currentTarget.value as Required<AltTextOptions>['language'] })}>
                <option value="en">{UI_LOCALES.en}</option>
                <option value="ar">{UI_LOCALES.ar}</option>
              </select>
            </label></p>
            <p><label>{t('Alt-text header override (optional)')}{' '}
              <input type="text" value={options.altColumn} onChange={event => update({ altColumn: event.currentTarget.value })} />
            </label></p>
            <div className="a8-drop-card a10-drop-field a10-alt-drop">
              <p className="a12-local-cue">
                {t('Processed 100% in this browser tab — your file is never uploaded to any server.')}
              </p>
              <label className="a8-file-label">{t('Choose product CSV')}{' '}
                <input type="file" accept=".csv" onChange={event => {
                  const selected = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (!selected) return;
                  reset();
                  void file.read(selected);
                }} />
              </label>
            </div>
            {source && <p className="a10-file-chip a10-alt-file"><SourceLabel text={source.filename} /></p>}
          </div>
        </fieldset>
      </div>

      <p className="a8-action-bar">
        <button type="button" className="button button-primary" disabled={!source || file.reading} onClick={() => {
          if (!source) return;
          reset();
          setResult(auditAltText(source, { ...options, altColumn: options.altColumn || undefined }));
        }}>{t('Audit product SEO')}</button>
      </p>

      {file.reading && <p className="a8-status-banner" role="status">{t('Reading the CSV on this device…')}</p>}
      {file.error && <p className="a8-alert-banner" role="alert">{t(file.error)}</p>}
      {audit.error && <p className="a8-alert-banner" role="alert">{t('The audit could not be created. Try again.')}</p>}

      {source && result && (
        <section aria-labelledby={`${id}-review`} data-status={result.status} className="a8-review-card">
          <div className="a8-review-head">
            <h3 id={`${id}-review`}>{t('Product SEO audit results')}</h3>
            <p className="a8-status-banner" data-status={result.status} role="status">{t(findings[result.status])}</p>
          </div>

          <dl className="a10-kpi a10-kpi-5">
            <div data-kind="unchanged"><dt>{t('Source rows')}</dt><dd>{result.summary.rows}</dd></div>
            <div data-kind="unchanged"><dt>{t('Images checked')}</dt><dd>{result.summary.images}</dd></div>
            <div data-kind="added"><dt>{t('Alt-text proposals')}</dt><dd>{result.summary.proposals}</dd></div>
            <div data-kind="changed"><dt>{t('Warnings')}</dt><dd>{result.summary.warnings}</dd></div>
            <div data-kind="removed"><dt>{t('Blocking issues')}</dt><dd>{result.summary.blockers}</dd></div>
          </dl>

          {result.altColumn !== null && (
            <p className="a8-columns-bar a10-key-bar">
              <span>{t('Alt-text column')}</span>
              <span className="a10-key-chip"><SourceLabel text={result.altColumn} /></span>
            </p>
          )}

          {!!result.issues.length && (
            <ul className="a8-issues-list a10-alt-issues" aria-label={t('Issues')}>{result.issues.slice(0, 50).map((issue, index) => (
              <li key={index} data-severity={issue.severity}>{t(issue.severity === 'blocking' ? 'Blocking issue' : 'Warning')}
                {issue.line !== null && ` · ${t('Line {count}', { count: issue.line })}`}
                {issue.column !== null && <> · <SourceLabel text={issue.column} /></>}
                {issue.value !== null && <> · <SourceLabel text={issue.value} /></>}
                {' · '}{t(altTextIssueMessage(issue.code))}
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

          {!!result.proposals.length && (
            <>
              <h4 className="a10-proposals-heading">{t('Review proposed alt text')}</h4>
              <p className="a10-safety-note">
                {t('Only the alt-text column changes. Prices, SKUs and handles stay exactly as they are.')}
              </p>
              <ul className="a10-proposals">{result.proposals.slice(0, 50).map(({ line, before, en, ar, after }) => (
                <li key={line}>
                  <div className="a10-proposal-head">
                    <span className="a10-line-chip">{t('Line {count}', { count: line })}</span>
                  </div>
                  <dl className="a10-proposal-grid">
                    <div className="a10-prop-cell" data-field="before">
                      <dt>{t('Original value')}</dt>
                      <dd className={before ? 'a10-prop-orig' : 'a10-prop-blank'}>
                        <SourceLabel text={before || t('(blank)')} />
                      </dd>
                    </div>
                    <div className="a10-prop-cell" data-field="en">
                      <dt lang="en">{UI_LOCALES.en}</dt>
                      <dd lang="en" dir="ltr"><SourceLabel text={en} /></dd>
                    </div>
                    <div className="a10-prop-cell" data-field="ar">
                      <dt lang="ar">{UI_LOCALES.ar}</dt>
                      <dd lang="ar" dir="rtl"><SourceLabel text={ar} /></dd>
                    </div>
                    <div className="a10-prop-cell" data-field="exported">
                      <dt>{t('Exported alt text')}</dt>
                      <dd><SourceLabel text={after} /></dd>
                    </div>
                  </dl>
                </li>
              ))}</ul>
            </>
          )}
          {result.proposals.length > 50 && <p className="a10-truncation-note">{t('Download the audit to see all proposed alt text.')}</p>}

          <ul className="a8-downloads-bar a10-downloads">
            {result.importCsv && <li><button type="button" className="button button-primary" onClick={() => {
              if (result.importCsv) downloadFile(altTextFilenames.import, new Uint8Array(result.importCsv).buffer, 'text/csv;charset=utf-8');
            }}>{t('Download alt-text import CSV')}</button></li>}
            {result.rollbackCsv && <li><button type="button" className="button button-secondary" onClick={() => {
              if (result.rollbackCsv) downloadFile(altTextFilenames.rollback, new Uint8Array(result.rollbackCsv).buffer, 'text/csv;charset=utf-8');
            }}>{t('Download alt-text rollback CSV')}</button></li>}
            <li><button type="button" className="button button-secondary" onClick={() =>
              void audit.download(altTextFilenames.audit, () => createAltTextAudit(source, result))
            }>{t('Download product SEO audit')}</button></li>
          </ul>
        </section>
      )}
    </section>
  );
}
