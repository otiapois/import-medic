import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { SupplierMapperColumn, SupplierMapperInput, SupplierMapperResult } from '../../core/supplier-mapper/engine';
import type { UiMessage } from '../i18n/en';
import { useUiLocale } from '../i18n/useUiLocale';
import { mountSitePath } from '../seo/base-path.mjs';
import { SHOPIFY_PRICE_UPDATE_PATH } from '../seo/navigation';
import { downloadFile } from './downloadFile';
import { SourceLabel } from './SourceLabel';

const SupplierPresetSlot = lazy(() => import('./SupplierPresetSlot'));

type Engine = typeof import('../../core/supplier-mapper/engine');
type Pricing = SupplierMapperInput['pricing'];
type Overrides = NonNullable<SupplierMapperInput['overrides']>;

const initialPricing: Pricing = {
  sourceCurrency: 'CNY', targetCurrency: 'SAR', fxRate: '',
  rule: { mode: 'multiplier', multiplier: '' }, rounding: 'none',
};

const DIAGNOSTIC_MESSAGES: Readonly<Record<string, UiMessage>> = {
  'This column will be excluded as explicitly confirmed.': 'This column will be excluded as explicitly confirmed.',
  'This column contains data. Confirm a mapping or explicitly ignore the column.': 'This column contains data. Confirm a mapping or explicitly ignore the column.',
  'Confirm which destination field this header represents, or explicitly ignore it.': 'Confirm which destination field this header represents, or explicitly ignore it.',
  'More than one source column maps to this field. Explicitly remap or ignore the competing columns.': 'More than one source column maps to this field. Explicitly remap or ignore the competing columns.',
  'Provide a recognized header or confirm a source column for this required field.': 'Provide a recognized header or confirm a source column for this required field.',
  'Provide at least one supplier record after the header.': 'Provide at least one supplier record after the header.',
};

function columnTone(column: SupplierMapperColumn): 'exact' | 'alias' | 'review' | 'excluded' {
  if (column.disposition === 'ignored') return 'excluded';
  if (column.disposition === 'mapped') return column.confidence === 'exact' ? 'exact' : 'alias';
  return 'review';
}

function columnHintKey(column: SupplierMapperColumn, hasOverride: boolean): UiMessage {
  if (column.disposition === 'ignored') return 'Excluded from export';
  if (column.disposition === 'mapped') {
    if (hasOverride) return 'Confirmed manually';
    if (column.confidence === 'exact') return 'Exact store header match';
    return 'Auto-mapped multilingual alias';
  }
  return 'Pick manually — never silently guessed';
}

function parsePreviewRows(bytes: Uint8Array, limit = 6): { headers: string[]; rows: string[][] } | null {
  const text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some(value => value !== '')) rows.push(row);
      row = [];
      cell = '';
      if (rows.length >= limit + 1) break;
    } else {
      cell += ch;
    }
  }
  if (rows.length < limit + 1 && (cell !== '' || row.length > 0)) {
    row.push(cell);
    if (row.some(value => value !== '')) rows.push(row);
  }
  if (rows.length === 0) return null;
  return { headers: rows[0], rows: rows.slice(1, limit + 1) };
}

export default function SupplierMapperPanel() {
  const { locale, t } = useUiLocale();
  const langQuery = locale === 'en' ? '' : `?lang=${locale}`;
  const heading = useRef<HTMLHeadingElement>(null);
  const attempt = useRef(0);
  const [loaded, setLoaded] = useState<{ engine: Engine; worksheets: readonly string[]; demo?: true }>();
  const [source, setSource] = useState<SupplierMapperInput['source']>();
  const [target, setTarget] = useState<SupplierMapperInput['target']>('salla-v1');
  const [pricing, setPricing] = useState(initialPricing);
  const [overrides, setOverrides] = useState<Overrides>({});
  const [result, setResult] = useState<SupplierMapperResult>();
  const [checked, setChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [presetsVisited, setPresetsVisited] = useState(false);
  const output = checked ? result?.output : undefined;
  const choices = loaded?.engine.supplierMapperFields(target);
  const rule = pricing.rule;

  const preview = useMemo(() => (output ? parsePreviewRows(output.bytes, 6) : null), [output]);
  const counts = useMemo(() => {
    const summary = { exact: 0, alias: 0, review: 0, excluded: 0 };
    for (const column of result?.columns ?? []) summary[columnTone(column)]++;
    return summary;
  }, [result]);

  useEffect(() => {
    heading.current?.focus();
    return () => { attempt.current += 1; };
  }, []);

  function clearMapping() {
    setOverrides({});
    setResult(undefined);
    setChecked(false);
  }

  async function loadSource(file?: File) {
    const revision = ++attempt.current;
    if (file && loaded?.demo) setPricing(initialPricing);
    clearMapping();
    setSource(undefined);
    setLoaded(undefined);
    setError('');
    setLoading(true);
    try {
      const engine = await import('../../core/supplier-mapper/engine');
      if (revision !== attempt.current) return;
      if (file) {
        if (file.size > engine.maxSupplierMapperSourceBytes) {
          setError(t('Use a supplier file of at most {bytes} bytes.', { bytes: engine.maxSupplierMapperSourceBytes.toLocaleString('en-US') }));
          return;
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (revision !== attempt.current) return;
        const worksheets = /\.xlsx$/i.test(file.name) ? engine.listSupplierMapperWorksheets(bytes) : [];
        setSource({ filename: file.name, bytes, worksheet: worksheets.length === 1 ? worksheets[0] : undefined });
        setLoaded({ engine, worksheets });
      } else {
        const demo = engine.buildSupplierMapperDemo();
        setSource(demo.source);
        setTarget(demo.target);
        setPricing(demo.pricing);
        setOverrides(demo.overrides ?? {});
        setLoaded({ engine, worksheets: [], demo: true });
        setResult(engine.mapSupplierCatalog(demo));
        setChecked(true);
      }
    } catch (cause) {
      if (revision === attempt.current) setError(cause instanceof Error ? cause.message : t('The supplier file could not be opened.'));
    } finally {
      if (revision === attempt.current) setLoading(false);
    }
  }

  function updatePricing(update: Partial<Pricing>) {
    setPricing(previous => ({ ...previous, ...update }));
    setChecked(false);
  }

  function runMapper() {
    if (!loaded || !source) return;
    setResult(loaded.engine.mapSupplierCatalog({ source, target, pricing, overrides }));
    setChecked(true);
  }

  async function downloadAuditJson() {
    if (!loaded || !source || !result) return;
    const json = await loaded.engine.createSupplierMapperAudit({ source, target, pricing, overrides }, result);
    downloadFile(
      loaded.engine.supplierMapperAuditFilename,
      new TextEncoder().encode(json).buffer,
      'application/json;charset=utf-8',
    );
  }

  const step1State = source ? 'done' : 'active';
  const step2State = output ? 'done' : source ? 'active' : 'idle';
  const step3State = output ? 'active' : 'idle';
  const targetLabel = target === 'salla-v1' ? t('Salla v1') : target === 'zid-v1' ? t('Zid v1') : t('Shopify Products');
  const pricingSummary = pricing.fxRate
    ? `${pricing.sourceCurrency} × ${pricing.fxRate} → ${pricing.targetCurrency}`
    : `${pricing.sourceCurrency} → ${pricing.targetCurrency}`;

  return (
    <section className="sm-shell" aria-labelledby="supplier-mapper-heading">
      <header className="sm-header">
        <div className="sm-header-copy">
          <span className="sm-eyebrow">{t('Cross-Border Supplier Auto-Mapper · 100% Browser-Local')}</span>
          <h2 ref={heading} tabIndex={-1} id="supplier-mapper-heading">{t('Supplier CSV mapper')}</h2>
          <p className="sm-subtitle">
            {t('Map Chinese (货号 / 品名 / 单价), Arabic (رمز المنتج / السعر), and English supplier sheets to Salla v1, Zid v1, or Shopify Products with deterministic offline FX math.')}
          </p>
        </div>
        <a className="sm-back-link" href={mountSitePath(`${SHOPIFY_PRICE_UPDATE_PATH}${langQuery}`, import.meta.env.BASE_URL)}>
          {t('Back to Price Update Studio')}
        </a>
      </header>

      <ol className="sm-stepper" aria-label={t('Supplier mapping workflow steps')}>
        <li className="sm-step-pill" data-state={step1State}>
          <span className="sm-step-num" aria-hidden="true">{step1State === 'done' ? '✓' : '1'}</span>
          <span>{t('Upload supplier sheet or try demo')}</span>
        </li>
        <li className="sm-step-pill" data-state={step2State}>
          <span className="sm-step-num" aria-hidden="true">{step2State === 'done' ? '✓' : '2'}</span>
          <span>{t('Review column pills & offline FX')}</span>
        </li>
        <li className="sm-step-pill" data-state={step3State}>
          <span className="sm-step-num" aria-hidden="true">3</span>
          <span>{t('Preview & download UTF-8 BOM CSV')}</span>
        </li>
      </ol>

      <div className="sm-card">
        <div className="sm-card-head">
          <h3 className="sm-card-title">
            <span className="sm-step-tag">{t('Step 1')}</span>
            <span>{t('Choose a supplier sheet or load the 10-row 1688 demo')}</span>
          </h3>
        </div>

        <div className="sm-intake-grid">
          <div className="sm-demo-box">
            <p>
              {t('Test Chinese headers (货号, 品名, 单价), leading-zero SKU 00881, bilingual Arabic titles, duplicate variant deduplication, and CNY → SAR conversion in one click.')}
            </p>
            <button type="button" className="button button-primary sm-demo-btn" onClick={() => void loadSource()}>
              {t('Try the 1688-to-Salla demo')}
            </button>
          </div>

          <div className="sm-upload-box">
            <p className="a12-local-cue">
              {t('Processed 100% in this browser tab — your file is never uploaded to any server.')}
            </p>
            <label className="sm-upload-label">
              <span>{t('Supplier CSV or XLSX')}</span>
              <input type="file" accept=".csv,.xlsx" onChange={event => {
                const input = event.currentTarget;
                if (input.files?.[0]) void loadSource(input.files[0]);
                input.value = '';
              }} />
            </label>
          </div>
        </div>

        {source && (
          <div className="sm-source-bar">
            <p className="sm-source-file">
              {t('Source file:')} <strong><SourceLabel text={source.filename} /></strong>
            </p>
            {loaded && loaded.worksheets.length > 0 && (
              <p className="sm-worksheet-picker">
                <label>
                  {t('Supplier worksheet')}{' '}
                  <select value={source.worksheet ?? ''} onChange={event => {
                    setSource({ ...source, worksheet: event.currentTarget.value || undefined });
                    clearMapping();
                  }}>
                    <option value="">{t('Choose a worksheet')}</option>
                    {loaded.worksheets.map(name => <option key={name}>{name}</option>)}
                  </select>
                </label>
              </p>
            )}
          </div>
        )}
      </div>

      <div className="sm-card">
        <div className="sm-card-head">
          <h3 className="sm-card-title">
            <span className="sm-step-tag">{t('Step 2')}</span>
            <span>{t('Target store, offline currency math & column mappings')}</span>
          </h3>
        </div>

        <fieldset className="sm-fieldset" disabled={loading}>
          <legend>{t('Target and retail pricing')}</legend>
          <p className="sm-offline-caption">
            {t('100% offline integer-cent math — zero live FX calls · runs strictly inside your browser')}
          </p>
          <div className="sm-pricing-grid">
            <p className="sm-field">
              <label>
                {t('Target platform')}
                <select value={target} onChange={event => {
                  setTarget(event.currentTarget.value as SupplierMapperInput['target']);
                  clearMapping();
                }}>
                  <option value="salla-v1">{t('Salla v1')}</option>
                  <option value="zid-v1">{t('Zid v1')}</option>
                  <option value="shopify-products">{t('Shopify Products')}</option>
                </select>
              </label>
            </p>
            <p className="sm-field">
              <label>
                {t('Cost currency')}
                <select value={pricing.sourceCurrency} onChange={event => {
                  updatePricing({ sourceCurrency: event.currentTarget.value as Pricing['sourceCurrency'], fxRate: '' });
                }}>
                  <option>CNY</option>
                  <option>USD</option>
                  <option>EUR</option>
                </select>
              </label>
            </p>
            <p className="sm-field">
              <label>
                {t('Retail currency')}
                <select value={pricing.targetCurrency} onChange={event => {
                  const targetCurrency = event.currentTarget.value as Pricing['targetCurrency'];
                  updatePricing({ targetCurrency, fxRate: '', rounding: pricing.rounding === 'nearest-whole' ? 'none' : pricing.rounding });
                }}>
                  <option>SAR</option>
                  <option>AED</option>
                  <option>USD</option>
                </select>
              </label>
            </p>
            <p className="sm-field">
              <label>
                {t('Exchange rate (retail per cost unit)')}
                <input inputMode="decimal" placeholder={t('e.g. {example}', { example: '0.52' })} value={pricing.fxRate} onChange={event => {
                  updatePricing({ fxRate: event.currentTarget.value });
                }} />
              </label>
            </p>
            <p className="sm-field">
              <label>
                {t('Pricing rule')}
                <select value={rule.mode} onChange={event => {
                  updatePricing({ rule: event.currentTarget.value === 'multiplier'
                    ? { mode: 'multiplier', multiplier: '' }
                    : { mode: 'target-margin', marginPercent: '' } });
                }}>
                  <option value="multiplier">{t('Multiplier')}</option>
                  <option value="target-margin">{t('Target margin')}</option>
                </select>
              </label>
            </p>
            {rule.mode === 'multiplier' ? (
              <p className="sm-field">
                <label>
                  {t('Price multiplier')}
                  <input inputMode="decimal" placeholder={t('e.g. {example}', { example: '2' })} value={rule.multiplier} onChange={event => {
                    updatePricing({ rule: { mode: 'multiplier', multiplier: event.currentTarget.value } });
                  }} />
                </label>
              </p>
            ) : (
              <p className="sm-field">
                <label>
                  {t('Target margin (percent)')}
                  <input inputMode="decimal" placeholder={t('e.g. {example}', { example: '45' })} value={rule.marginPercent} onChange={event => {
                    updatePricing({ rule: { mode: 'target-margin', marginPercent: event.currentTarget.value } });
                  }} />
                </label>
              </p>
            )}
            <p className="sm-field">
              <label>
                {t('Retail rounding')}
                <select value={pricing.rounding ?? 'none'} onChange={event => {
                  updatePricing({ rounding: event.currentTarget.value as Pricing['rounding'] });
                }}>
                  <option value="none">{t('None')}</option>
                  <option value="ending-95">{t('End in .95')}</option>
                  <option value="ending-99">{t('End in .99')}</option>
                  {pricing.targetCurrency === 'SAR' && <option value="nearest-whole">{t('Nearest whole SAR')}</option>}
                </select>
              </label>
            </p>
          </div>
        </fieldset>

        {result && result.columns.length > 0 && (
          <fieldset className="sm-fieldset">
            <legend>{t('Supplier column mappings')}</legend>
            <div className="sm-legend-bar" aria-label={t('Column mapping confidence summary')}>
              <span className="sm-summary-chip sm-chip-exact">{t('Exact: {count}', { count: counts.exact })}</span>
              <span className="sm-summary-chip sm-chip-alias">{t('Auto-Alias / Confirmed: {count}', { count: counts.alias })}</span>
              <span className="sm-summary-chip sm-chip-review">{t('Pick Manually: {count}', { count: counts.review })}</span>
              <span className="sm-summary-chip sm-chip-excluded">{t('Excluded: {count}', { count: counts.excluded })}</span>
            </div>
            <ul className="sm-column-grid">
              {result.columns.map(column => {
                const tone = columnTone(column);
                return (
                  <li key={column.sourceIndex} className="sm-column-card" data-tone={tone}>
                    <label className="sm-column-label">
                      <span>{t('Column {count}:', { count: column.sourceIndex })} <SourceLabel text={column.sourceHeader || t('(blank)')} /></span>
                      <select value={overrides[column.sourceIndex] ?? ''} onChange={event => {
                        const value = choices?.find(choice => choice.field === event.currentTarget.value)?.field;
                        const next = { ...overrides };
                        if (value || event.currentTarget.value === 'ignore') next[column.sourceIndex] = value ?? 'ignore';
                        else delete next[column.sourceIndex];
                        setOverrides(next);
                        setChecked(false);
                      }}>
                        <option value="">{t('Automatic')}</option>
                        {choices?.map(choice => {
                          const choiceLabel = choice.targetHeader ?? t('Source currency verification');
                          return (
                            <option key={choice.field} value={choice.field}>
                              {choice.required ? t('{label} (required)', { label: choiceLabel }) : choiceLabel}
                            </option>
                          );
                        })}
                        <option value="ignore">{t('Exclude this column')}</option>
                      </select>
                    </label>
                    <div className="sm-column-meta">
                      <span className="sm-confidence-pill">
                        {t(column.disposition)} · {t(column.confidence)}{column.targetHeader ? <> → <code dir="ltr">{column.targetHeader}</code></> : ''}
                      </span>
                      <span className="sm-column-hint">{t(columnHintKey(column, Boolean(overrides[column.sourceIndex])))}</span>
                    </div>
                    {column.suggestions.length > 0 && column.disposition !== 'mapped' && (
                      <span className="sm-column-hint">
                        {t('Candidates: {list}', { list: column.suggestions.map(choice => choice.targetHeader ?? t('Source currency verification')).join(', ') })}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </fieldset>
        )}

        <details className="sm-preset-drawer" onToggle={(event) => { if (event.currentTarget.open) setPresetsVisited(true); }}>
          <summary>{t('Supplier mapping presets')}</summary>
          {presetsVisited && (
            <Suspense fallback={<p role="status">{t('Opening supplier presets…')}</p>}>
              <SupplierPresetSlot
                source={source && (!/\.xlsx$/i.test(source.filename) || source.worksheet) ? source : undefined}
                target={target}
                pricing={pricing}
                columns={output ? result?.columns : undefined}
                onApply={({ target: nextTarget, pricing: nextPricing, overrides: nextOverrides }) => {
                  if (!loaded || !source) return;
                  const next = loaded.engine.mapSupplierCatalog({ source, target: nextTarget, pricing: nextPricing, overrides: nextOverrides });
                  setTarget(nextTarget);
                  setPricing(nextPricing);
                  setOverrides(nextOverrides);
                  setResult(next);
                  setChecked(true);
                }}
              />
            </Suspense>
          )}
        </details>

        <div className="sm-build-bar">
          <button type="button" className="button button-primary sm-build-btn" disabled={!source || loading} onClick={runMapper}>
            {t('Build supplier CSV')}
          </button>
          {loading && <p role="status">{t('Reading the supplier sheet…')}</p>}
        </div>
      </div>

      {error && <p className="sm-alert" role="alert">{error}</p>}

      {result && (
        <section
          className="sm-results"
          aria-label={t('Supplier mapping results')}
          data-status={!checked ? 'stale' : result.status}
        >
          <div className="sm-card-head">
            <h3 className="sm-card-title">
              <span className="sm-step-tag">{t('Step 3')}</span>
              <span>{t('Live preview & ready-to-import downloads')}</span>
            </h3>
          </div>

          <p
            role="status"
            className={`sm-status-banner ${!checked ? 'sm-status-stale' : result.status === 'ready' ? 'sm-status-ready' : 'sm-status-blocked'}`}
          >
            {!checked ? t('Build again to check your changes.')
              : t(result.status === 'ready' ? '{count} supplier rows checked. CSV ready.' : '{count} supplier rows checked. CSV held for review.', { count: result.rowCount })}
          </p>

          {checked && (
            <div className="sm-kpi-strip">
              <div className="sm-kpi">
                <span>{t('Target Store')}</span>
                <strong>{targetLabel}</strong>
              </div>
              <div className="sm-kpi">
                <span>{t('Rows Checked')}</span>
                <strong>{result.rowCount}</strong>
              </div>
              <div className="sm-kpi">
                <span>{t('Mapped Columns')}</span>
                <strong>{counts.exact + counts.alias} / {result.columns.length}</strong>
              </div>
              <div className="sm-kpi">
                <span>{t('Offline FX')}</span>
                <strong><bdi dir="ltr">{pricingSummary}</bdi></strong>
              </div>
            </div>
          )}

          {output && (
            <p className="sm-dedup-note">
              <strong>{t('Normalization & Safety Check:')}</strong>{' '}
              {t('Output encoded as UTF-8 BOM ({bytes} bytes) with leading-zero SKUs preserved, bilingual Arabic text intact, and duplicate variant/tag tokens idempotently deduplicated.', { bytes: output.bytes.byteLength.toLocaleString('en-US') })}
            </p>
          )}

          {checked && result.diagnosticCount > 0 && (
            <div className="sm-diagnostics">
              <p className="sm-diagnostics-count">{t('{count} diagnostics.', { count: result.diagnosticCount })}</p>
              <ul>
                {result.diagnostics.map((diagnostic, index) => {
                  const messageKey = DIAGNOSTIC_MESSAGES[diagnostic.message];
                  return (
                    <li key={index}>
                      <strong>{diagnostic.severity}</strong> · {t('Line {count}', { count: diagnostic.line })} · <SourceLabel text={diagnostic.column} /> · {messageKey ? t(messageKey) : diagnostic.message}
                      {diagnostic.relatedLines?.length ? ` ${t('Related lines: {lines}.', { lines: diagnostic.relatedLines.join(', ') })}` : ''}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {preview && (
            <div className="sm-preview-wrap">
              <div className="sm-preview-head">
                <h3>{t('Mapped CSV Preview')}</h3>
                <span>{t('Showing first {shown} of {total} rows', { shown: preview.rows.length, total: result.rowCount })}</span>
              </div>
              <div className="sm-table-scroll">
                <table className="sm-preview-table" aria-label={t('Mapped supplier catalog preview')}>
                  <thead>
                    <tr>
                      {preview.headers.map((col, idx) => <th key={idx} scope="col">{col}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((cells, rowIdx) => (
                      <tr key={rowIdx}>
                        {cells.map((value, colIdx) => {
                          const header = preview.headers[colIdx] ?? '';
                          const isSku = /sku/i.test(header);
                          const isPrice = /price/i.test(header);
                          return (
                            <td key={colIdx} className={isSku ? 'sm-sku-cell' : isPrice ? 'sm-price-cell' : undefined}>
                              <bdi dir={isSku || isPrice ? 'ltr' : 'auto'}>{value}</bdi>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {output && (
            <div className="sm-download-bar">
              <button
                type="button"
                className="button button-primary"
                onClick={() => {
                  downloadFile(output.filename, new Uint8Array(output.bytes).buffer, 'text/csv;charset=utf-8');
                }}
              >
                {t('Download mapped CSV')}
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => void downloadAuditJson()}
              >
                {t('Download audit JSON')}
              </button>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
