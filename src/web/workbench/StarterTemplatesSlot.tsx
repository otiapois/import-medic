import { useMemo, useRef, useState } from 'react';
import { generateStoreCsvStarter, storeCsvStarterTargets } from '../../core/templates/store-csv-starters';
import type { StoreCsvStarterTarget } from '../../core/templates/store-csv-starters';
import { useUiLocale } from '../i18n/useUiLocale';
import { downloadFile } from './downloadFile';
import { useGuidedTaskDemo } from './GuidedBindings';

const storeNames = {
  'shopify-products': 'Shopify Products', 'salla-v1': 'Salla v1', 'zid-v1': 'Zid v1', 'woocommerce-products': 'WooCommerce Products',
} as const satisfies Record<StoreCsvStarterTarget, string>;

const storeMarks = {
  'shopify-products': 'S',
  'salla-v1': 'س',
  'zid-v1': 'Z',
  'woocommerce-products': 'W',
} as const satisfies Record<StoreCsvStarterTarget, string>;

export default function StarterTemplatesSlot() {
  const { t } = useUiLocale();
  const section = useRef<HTMLElement>(null);
  const [target, setTarget] = useState<StoreCsvStarterTarget>('shopify-products');
  const [result, setResult] = useState<ReturnType<typeof generateStoreCsvStarter>>();

  const gallery = useMemo(() => {
    const decode = new TextDecoder('utf-8');
    return storeCsvStarterTargets.map(store => {
      const starter = generateStoreCsvStarter(store);
      const hasZeroSku = starter.status === 'ready' && /00\d+/.test(decode.decode(starter.bytes));
      return { store, starter, hasZeroSku };
    });
  }, []);

  useGuidedTaskDemo('starter-templates', section, () => {
    setTarget('shopify-products');
    setResult(generateStoreCsvStarter('shopify-products'));
  });

  return (
    <section ref={section} tabIndex={-1} aria-labelledby="a12-template-heading" className="a8-workbench-panel a12-tpl">
      <div className="a8-panel-header">
        <div className="a8-header-copy">
          <h2 id="a12-template-heading">{t('Get Store CSV Templates')}</h2>
          <p className="a8-subtitle">{t('Replace the English and Arabic sample products with your own data before importing.')}</p>
        </div>
        <div className="a8-guard-pills" aria-hidden="true">
          <span className="a8-guard-pill"><code dir="ltr">UTF-8 BOM · EF BB BF</code></span>
          <span className="a8-guard-pill"><code dir="ltr">00123 · 00881</code></span>
          <span className="a8-guard-pill"><code dir="ltr">EN + AR</code></span>
        </div>
      </div>

      <div className="a12-tpl-gallery-wrap">
        <div className="a12-tpl-gallery">
          {gallery.map(({ store, starter, hasZeroSku }) => {
            const label = t(storeNames[store]);
            const previewHeaders = starter.headers.slice(0, 4).join(', ');
            const extraCount = starter.headers.length > 4 ? starter.headers.length - 4 : 0;
            return (
              <article key={store} className="a12-tpl-card" data-store={store} data-selected={target === store ? 'true' : undefined}>
                <div className="a12-tpl-head">
                  <span className="a12-tpl-mark" data-store={store} aria-hidden="true">{storeMarks[store]}</span>
                  <h3>{label}</h3>
                </div>
                <p className="a12-tpl-meta">
                  {t('{columns} columns · {rows} sample rows', { columns: starter.headers.length, rows: starter.rowCount })}
                </p>
                <p className="a12-tpl-headers">
                  <bdi lang="en" dir="ltr">{previewHeaders}{extraCount > 0 ? ` +${extraCount}` : ''}</bdi>
                </p>
                <p className="a12-tpl-sku">
                  {hasZeroSku ? (
                    <span className="a12-sku-badge">
                      <bdi dir="ltr">00123</bdi> · {t('SKU kept as text')}
                    </span>
                  ) : null}
                </p>
                <p className="a12-tpl-cta">
                  <button type="button" className="button button-secondary a12-tpl-btn" onClick={() => {
                    setTarget(store);
                    setResult(starter);
                    if (starter.status === 'ready') {
                      downloadFile(starter.filename, new Uint8Array(starter.bytes).buffer, 'text/csv;charset=utf-8');
                    }
                  }}>
                    {t('Download {store} starter CSV', { store: label })}
                  </button>
                </p>
              </article>
            );
          })}
        </div>
      </div>

      <div className="a8-card">
        <form className="a12-tpl-form" onSubmit={event => { event.preventDefault(); setResult(generateStoreCsvStarter(target)); }}>
          <p><label>{t('Store template')} <select value={target} onChange={event => {
            setTarget(event.currentTarget.value as StoreCsvStarterTarget);
            setResult(undefined);
          }}>
            {storeCsvStarterTargets.map(value => <option key={value} value={value}>{t(storeNames[value])}</option>)}
          </select></label></p>
          <button type="submit" className="button button-primary">{t('Check starter template')}</button>
        </form>
      </div>

      {result ? (
        <section aria-label={t('Starter template results')} className="a8-review-card a12-tpl-result" data-status={result.status}>
          <div className="a8-review-head">
            <h3>{t('Starter template results')}</h3>
            <p className="a8-status-banner" data-status={result.status} role="status">
              {t(result.status === 'ready' ? 'Starter CSV checked.' : 'Starter CSV held for review.')}
            </p>
          </div>
          {result.status === 'ready' ? (
            <>
              <p className="a8-summary-line">
                {t('{count} sample rows', { count: result.rowCount })} · <bdi dir="ltr">UTF-8 BOM (EF BB BF)</bdi>
              </p>
              <p className="a8-columns-bar">
                <span>{t('Header row')}:</span> <bdi lang="en" dir="ltr">{result.headers.join(', ')}</bdi>
              </p>
              <div className="a8-downloads-bar">
                <button type="button" className="button button-primary" onClick={() => downloadFile(result.filename, new Uint8Array(result.bytes).buffer, 'text/csv;charset=utf-8')}>
                  {t('Download starter CSV')}
                </button>
              </div>
            </>
          ) : (
            <ul className="a8-issues-list">{result.diagnostics.map((diagnostic, index) => <li key={index}>{diagnostic}</li>)}</ul>
          )}
        </section>
      ) : null}
    </section>
  );
}
