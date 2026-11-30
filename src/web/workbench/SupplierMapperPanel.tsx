import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { SupplierMapperColumn, SupplierMapperInput, SupplierMapperResult } from '../../core/supplier-mapper/engine';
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

function columnTone(column: SupplierMapperColumn): 'exact' | 'alias' | 'review' | 'excluded' {
  if (column.disposition === 'ignored') return 'excluded';
  if (column.disposition === 'mapped') return column.confidence === 'exact' ? 'exact' : 'alias';
  return 'review';
}

function columnHint(column: SupplierMapperColumn, hasOverride: boolean): string {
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
          setError(`Use a supplier file of at most ${engine.maxSupplierMapperSourceBytes.toLocaleString('en-US')} bytes.`);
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
      if (revision === attempt.current) setError(cause instanceof Error ? cause.message : 'The supplier file could not be opened.');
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
  const targetLabel = target === 'salla-v1' ? 'Salla v1' : target === 'zid-v1' ? 'Zid v1' : 'Shopify Products';
  const pricingSummary = pricing.fxRate
    ? `${pricing.sourceCurrency} × ${pricing.fxRate} → ${pricing.targetCurrency}`
    : `${pricing.sourceCurrency} → ${pricing.targetCurrency}`;

  return (
    <section className="sm-shell" aria-labelledby="supplier-mapper-heading">
      <header className="sm-header">
        <div className="sm-header-copy">
          <span className="sm-eyebrow">Cross-Border Supplier Auto-Mapper · 100% Browser-Local</span>
          <h2 ref={heading} tabIndex={-1} id="supplier-mapper-heading">Supplier CSV mapper</h2>
          <p className="sm-subtitle">
            Map Chinese (<bdi dir="ltr">货号 / 品名 / 单价</bdi>), Arabic (<bdi dir="rtl">رمز المنتج / السعر</bdi>),
            and English supplier sheets to Salla v1, Zid v1, or Shopify Products with deterministic offline FX math.
          </p>
        </div>
        <a className="sm-back-link" href={mountSitePath(SHOPIFY_PRICE_UPDATE_PATH, import.meta.env.BASE_URL)}>
          Back to Price Update Studio
        </a>
      </header>

      <ol className="sm-stepper" aria-label="Supplier mapping workflow steps">
        <li className="sm-step-pill" data-state={step1State}>
          <span className="sm-step-num" aria-hidden="true">{step1State === 'done' ? '✓' : '1'}</span>
          <span>Upload supplier sheet or try demo</span>
        </li>
        <li className="sm-step-pill" data-state={step2State}>
          <span className="sm-step-num" aria-hidden="true">{step2State === 'done' ? '✓' : '2'}</span>
          <span>Review column pills &amp; offline FX</span>
        </li>
        <li className="sm-step-pill" data-state={step3State}>
          <span className="sm-step-num" aria-hidden="true">3</span>
          <span>Preview &amp; download UTF-8 BOM CSV</span>
        </li>
      </ol>

      <div className="sm-card">
        <div className="sm-card-head">
          <h3 className="sm-card-title">
            <span className="sm-step-tag">Step 1</span>
            <span>Choose a supplier sheet or load the 10-row 1688 demo</span>
          </h3>
        </div>

        <div className="sm-intake-grid">
          <div className="sm-demo-box">
            <p>
              Test Chinese headers (<code dir="ltr">货号</code>, <code dir="ltr">品名</code>, <code dir="ltr">单价</code>),
              leading-zero SKU <code dir="ltr">00881</code>, bilingual Arabic titles, duplicate variant deduplication, and{' '}
              <code dir="ltr">CNY → SAR</code> conversion in one click.
            </p>
            <button type="button" className="button button-primary sm-demo-btn" onClick={() => void loadSource()}>
              Try the 1688-to-Salla demo
            </button>
          </div>

          <div className="sm-upload-box">
            <p className="a12-local-cue">
              Processed 100% in this browser tab — your file is never uploaded to any server.
            </p>
            <label className="sm-upload-label">
              <span>Supplier CSV or XLSX</span>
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
              Source file: <strong><SourceLabel text={source.filename} /></strong>
            </p>
            {loaded && loaded.worksheets.length > 0 && (
              <p className="sm-worksheet-picker">
                <label>
                  Supplier worksheet{' '}
                  <select value={source.worksheet ?? ''} onChange={event => {
                    setSource({ ...source, worksheet: event.currentTarget.value || undefined });
                    clearMapping();
                  }}>
                    <option value="">Choose a worksheet</option>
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
            <span className="sm-step-tag">Step 2</span>
            <span>Target store, offline currency math &amp; column mappings</span>
          </h3>
        </div>

        <fieldset className="sm-fieldset" disabled={loading}>
          <legend>Target and retail pricing</legend>
          <p className="sm-offline-caption">
            100% offline integer-cent math — zero live FX calls · runs strictly inside your browser
          </p>
          <div className="sm-pricing-grid">
            <p className="sm-field">
              <label>
                Target platform
                <select value={target} onChange={event => {
                  setTarget(event.currentTarget.value as SupplierMapperInput['target']);
                  clearMapping();
                }}>
                  <option value="salla-v1">Salla v1</option>
                  <option value="zid-v1">Zid v1</option>
                  <option value="shopify-products">Shopify Products</option>
                </select>
              </label>
            </p>
            <p className="sm-field">
              <label>
                Cost currency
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
                Retail currency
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
                Exchange rate (retail per cost unit)
                <input inputMode="decimal" placeholder="e.g. 0.52" value={pricing.fxRate} onChange={event => {
                  updatePricing({ fxRate: event.currentTarget.value });
                }} />
              </label>
            </p>
            <p className="sm-field">
              <label>
                Pricing rule
                <select value={rule.mode} onChange={event => {
                  updatePricing({ rule: event.currentTarget.value === 'multiplier'
                    ? { mode: 'multiplier', multiplier: '' }
                    : { mode: 'target-margin', marginPercent: '' } });
                }}>
                  <option value="multiplier">Multiplier</option>
                  <option value="target-margin">Target margin</option>
                </select>
              </label>
            </p>
            {rule.mode === 'multiplier' ? (
              <p className="sm-field">
                <label>
                  Price multiplier
                  <input inputMode="decimal" placeholder="e.g. 2" value={rule.multiplier} onChange={event => {
                    updatePricing({ rule: { mode: 'multiplier', multiplier: event.currentTarget.value } });
                  }} />
                </label>
              </p>
            ) : (
              <p className="sm-field">
                <label>
                  Target margin (percent)
                  <input inputMode="decimal" placeholder="e.g. 45" value={rule.marginPercent} onChange={event => {
                    updatePricing({ rule: { mode: 'target-margin', marginPercent: event.currentTarget.value } });
                  }} />
                </label>
              </p>
            )}
            <p className="sm-field">
              <label>
                Retail rounding
                <select value={pricing.rounding ?? 'none'} onChange={event => {
                  updatePricing({ rounding: event.currentTarget.value as Pricing['rounding'] });
                }}>
                  <option value="none">None</option>
                  <option value="ending-95">End in .95</option>
                  <option value="ending-99">End in .99</option>
                  {pricing.targetCurrency === 'SAR' && <option value="nearest-whole">Nearest whole SAR</option>}
                </select>
              </label>
            </p>
          </div>
        </fieldset>

        {result && result.columns.length > 0 && (
          <fieldset className="sm-fieldset">
            <legend>Supplier column mappings</legend>
            <div className="sm-legend-bar" aria-label="Column mapping confidence summary">
              <span className="sm-summary-chip sm-chip-exact">Exact: {counts.exact}</span>
              <span className="sm-summary-chip sm-chip-alias">Auto-Alias / Confirmed: {counts.alias}</span>
              <span className="sm-summary-chip sm-chip-review">Pick Manually: {counts.review}</span>
              <span className="sm-summary-chip sm-chip-excluded">Excluded: {counts.excluded}</span>
            </div>
            <ul className="sm-column-grid">
              {result.columns.map(column => {
                const tone = columnTone(column);
                return (
                  <li key={column.sourceIndex} className="sm-column-card" data-tone={tone}>
                    <label className="sm-column-label">
                      <span>Column {column.sourceIndex}: <SourceLabel text={column.sourceHeader || '(blank)'} /></span>
                      <select value={overrides[column.sourceIndex] ?? ''} onChange={event => {
                        const value = choices?.find(choice => choice.field === event.currentTarget.value)?.field;
                        const next = { ...overrides };
                        if (value || event.currentTarget.value === 'ignore') next[column.sourceIndex] = value ?? 'ignore';
                        else delete next[column.sourceIndex];
                        setOverrides(next);
                        setChecked(false);
                      }}>
                        <option value="">Automatic</option>
                        {choices?.map(choice => (
                          <option key={choice.field} value={choice.field}>
                            {choice.targetHeader ?? 'Source currency verification'}{choice.required ? ' (required)' : ''}
                          </option>
                        ))}
                        <option value="ignore">Exclude this column</option>
                      </select>
                    </label>
                    <div className="sm-column-meta">
                      <span className="sm-confidence-pill">
                        {column.disposition} · {column.confidence}{column.targetHeader ? ` → ${column.targetHeader}` : ''}
                      </span>
                      <span className="sm-column-hint">{columnHint(column, Boolean(overrides[column.sourceIndex]))}</span>
                    </div>
                    {column.suggestions.length > 0 && column.disposition !== 'mapped' && (
                      <span className="sm-column-hint">
                        Candidates: {column.suggestions.map(choice => choice.targetHeader ?? 'Source currency verification').join(', ')}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </fieldset>
        )}

        <details className="sm-preset-drawer" onToggle={(event) => { if (event.currentTarget.open) setPresetsVisited(true); }}>
          <summary>Supplier mapping presets</summary>
          {presetsVisited && (
            <Suspense fallback={<p role="status">Opening supplier presets…</p>}>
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
            Build supplier CSV
          </button>
          {loading && <p role="status">Reading the supplier sheet…</p>}
        </div>
      </div>

      {error && <p className="sm-alert" role="alert">{error}</p>}

      {result && (
        <section
          className="sm-results"
          aria-label="Supplier mapping results"
          data-status={!checked ? 'stale' : result.status}
        >
          <div className="sm-card-head">
            <h3 className="sm-card-title">
              <span className="sm-step-tag">Step 3</span>
              <span>Live preview &amp; ready-to-import downloads</span>
            </h3>
          </div>

          <p
            role="status"
            className={`sm-status-banner ${!checked ? 'sm-status-stale' : result.status === 'ready' ? 'sm-status-ready' : 'sm-status-blocked'}`}
          >
            {!checked ? 'Build again to check your changes.'
              : `${result.rowCount} supplier rows checked. ${result.status === 'ready' ? 'CSV ready.' : 'CSV held for review.'}`}
          </p>

          {checked && (
            <div className="sm-kpi-strip">
              <div className="sm-kpi">
                <span>Target Store</span>
                <strong>{targetLabel}</strong>
              </div>
              <div className="sm-kpi">
                <span>Rows Checked</span>
                <strong>{result.rowCount}</strong>
              </div>
              <div className="sm-kpi">
                <span>Mapped Columns</span>
                <strong>{counts.exact + counts.alias} / {result.columns.length}</strong>
              </div>
              <div className="sm-kpi">
                <span>Offline FX</span>
                <strong><bdi dir="ltr">{pricingSummary}</bdi></strong>
              </div>
            </div>
          )}

          {output && (
            <p className="sm-dedup-note">
              <strong>Normalization &amp; Safety Check:</strong> Output encoded as <code dir="ltr">UTF-8 BOM</code>{' '}
              ({output.bytes.byteLength.toLocaleString('en-US')} bytes) with leading-zero SKUs preserved, bilingual Arabic
              text intact, and duplicate variant/tag tokens idempotently deduplicated.
            </p>
          )}

          {checked && result.diagnosticCount > 0 && (
            <div className="sm-diagnostics">
              <p className="sm-diagnostics-count">{result.diagnosticCount} diagnostics.</p>
              <ul>
                {result.diagnostics.map((diagnostic, index) => (
                  <li key={index}>
                    <strong>{diagnostic.severity}</strong> · Line {diagnostic.line} · <SourceLabel text={diagnostic.column} /> · {diagnostic.message}
                    {diagnostic.relatedLines?.length ? ` Related lines: ${diagnostic.relatedLines.join(', ')}.` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {preview && (
            <div className="sm-preview-wrap">
              <div className="sm-preview-head">
                <h3>Mapped CSV Preview</h3>
                <span>Showing first {preview.rows.length} of {result.rowCount} rows</span>
              </div>
              <div className="sm-table-scroll">
                <table className="sm-preview-table" aria-label="Mapped supplier catalog preview">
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
                Download mapped CSV
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => void downloadAuditJson()}
              >
                Download audit JSON
              </button>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
