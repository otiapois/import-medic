import { generateStoreCsvStarter, storeCsvStarterTargets } from '../../core/templates/store-csv-starters';
import type { StoreCsvStarterTarget } from '../../core/templates/store-csv-starters';
import { mountSitePath } from '../seo/base-path.mjs';
import { guidedDemoPath } from '../seo/demo-intent';
import {
  CSV_VIEWER_PATH,
  SHEET_DIFF_LANDING_PATH,
  SHOPIFY_PRICE_UPDATE_PATH,
  SUPPLIER_MAPPER_LANDING_PATH,
  TEMPLATES_LANDING_PATH,
  UTF8_LANDING_PATH,
  landingNavLinks,
} from '../seo/navigation';
import type { WorkflowLandingPage } from '../seo/static-landings';

const platformLabels: Record<StoreCsvStarterTarget, string> = {
  'shopify-products': 'Shopify Products',
  'salla-v1': 'Salla v1',
  'zid-v1': 'Zid v1',
  'woocommerce-products': 'WooCommerce Products',
};

function Ltr({ children }: { children: string }) {
  return <bdi dir="ltr" className="ltr-token">{children}</bdi>;
}

function StarterMatrixRows() {
  const decode = new TextDecoder('utf-8');
  return (
    <>
      {storeCsvStarterTargets.map(target => {
        const starter = generateStoreCsvStarter(target);
        const decoded = starter.status === 'ready' ? decode.decode(starter.bytes) : '';
        const hasZeroSku = /00\d+/.test(decoded);
        const preview = starter.headers.slice(0, 4).join(', ');
        const extra = starter.headers.length > 4 ? ` +${starter.headers.length - 4}` : '';
        return (
          <tr key={target}>
            <td>{platformLabels[target]}</td>
            <td>{starter.headers.length} columns · {starter.rowCount} EN+AR rows</td>
            <td><bdi dir="ltr">{preview}{extra}</bdi></td>
            <td>
              <span className="a12-matrix-badge">
                <bdi dir="ltr">{hasZeroSku ? 'UTF-8 BOM · 00123, 00881' : 'UTF-8 BOM'}</bdi>
              </span>
            </td>
          </tr>
        );
      })}
    </>
  );
}

export function A12LandingContent({ page }: { page: WorkflowLandingPage<'encoding-inspector' | 'starter-templates'> }) {
  const base = import.meta.env.BASE_URL;
  const isUtf8 = page.tool === 'encoding-inspector';
  const homeHref = mountSitePath('/', base);
  const studioHref = mountSitePath(SHOPIFY_PRICE_UPDATE_PATH, base);
  const supplierHref = mountSitePath(SUPPLIER_MAPPER_LANDING_PATH, base);
  const viewerHref = mountSitePath(CSV_VIEWER_PATH, base);
  const diffHref = mountSitePath(SHEET_DIFF_LANDING_PATH, base);
  const sallaHref = mountSitePath(landingNavLinks.sallaZid.path, base);
  const siblingHref = mountSitePath(isUtf8 ? TEMPLATES_LANDING_PATH : UTF8_LANDING_PATH, base);

  return (
    <>
      <header className="site-header seo-header">
        <div className="site-header-inner seo-header-inner">
          <a className="site-brand" href={homeHref} aria-label="ImportMedic">
            <bdi dir="ltr">ImportMedic</bdi>
          </a>
          <nav className="seo-nav" aria-label="ImportMedic navigation">
            <a href={homeHref}>CSV Repair</a>
            <a href={studioHref}>Price Studio</a>
            <a href={supplierHref}>Supplier Mapper</a>
            <a href={viewerHref}>CSV Viewer</a>
          </nav>
        </div>
      </header>

      <main className="seo-landing">
        <div className="seo-hero-meta">
          <span className="seo-eyebrow">
            {isUtf8 ? (
              <>100% Browser-Local Encoding Inspector · <Ltr>connect-src &apos;none&apos;</Ltr> · Zero Uploads</>
            ) : (
              <>100% Browser-Local Store CSV Templates · <Ltr>connect-src &apos;none&apos;</Ltr> · Zero Uploads</>
            )}
          </span>
          <span className="seo-platform-pill">
            {isUtf8 ? 'UTF-8 BOM (EF BB BF) · Windows-1256 & 1252' : 'Shopify · Salla v1 · Zid v1 · WooCommerce'}
          </span>
        </div>

        <h1>{page.heading}</h1>
        <p className="seo-lead">{page.description}</p>

        <p className="a12-local-cue">
          Processed 100% in this browser tab — your file is never uploaded to any server.
        </p>

        <div className="seo-cta-bar a12-cta">
          <a className="button button-primary seo-cta-primary" href={mountSitePath(guidedDemoPath(page.tool), base)}>
            {page.actionLabel}
          </a>
          <a className="button button-secondary seo-cta-secondary" href={mountSitePath('/#task=' + page.tool, base)}>
            Open the local workbench
          </a>
        </div>

        <p className="seo-cta-note" role="status">
          {isUtf8 ? (
            <>
              This guide ships <Ltr>0 B</Ltr> of client JavaScript. The synthetic sample checks{' '}
              <Ltr>Ø³Ø¹ÙˆØ¯ÙŠ</Ltr> and <Ltr>cafÃ©</Ltr>, preserves text SKUs <Ltr>00123</Ltr> and <Ltr>00881</Ltr>,
              and exports a verified <Ltr>UTF-8 BOM</Ltr> CSV plus <Ltr>SHA-256</Ltr> audit JSON locally.
            </>
          ) : (
            <>
              This guide ships <Ltr>0 B</Ltr> of client JavaScript. Every starter template includes{' '}
              <Ltr>UTF-8 BOM (EF BB BF)</Ltr>, text SKUs <Ltr>00123</Ltr> and <Ltr>00881</Ltr>, and bilingual English
              plus Arabic sample rows checked by the local validator.
            </>
          )}
        </p>

        <ul className="seo-trust-strip" aria-label="Browser-local guarantees">
          {isUtf8 ? (
            <>
              <li>
                <strong>Zero server uploads</strong>
                <span>Enforced <Ltr>connect-src &apos;none&apos;</Ltr> — supplier catalogs and customer files stay inside this browser tab.</span>
              </li>
              <li>
                <strong>Honest two-tier triage</strong>
                <span>Separates lossless <Ltr>UTF-8 BOM</Ltr> &amp; delimiter fixes from already-corrupted cells (<Ltr>????</Ltr>, <Ltr>00881 → 881</Ltr>) that must never be guessed.</span>
              </li>
              <li>
                <strong>SHA-256 audit trail</strong>
                <span>Exports a clean <Ltr>UTF-8 BOM</Ltr> CSV with original decoded cells preserved alongside a verifiable JSON audit.</span>
              </li>
            </>
          ) : (
            <>
              <li>
                <strong>Zero server uploads</strong>
                <span>Templates generate deterministically in your browser under strict <Ltr>connect-src &apos;none&apos;</Ltr> CSP.</span>
              </li>
              <li>
                <strong>Verified store headers</strong>
                <span>Each file matches the exact header schema expected by its matching Shopify, Salla, Zid, or WooCommerce validator.</span>
              </li>
              <li>
                <strong>Text SKUs &amp; Arabic UTF-8 BOM</strong>
                <span>Ships with <Ltr>EF BB BF</Ltr> BOM and leading-zero text SKUs (<Ltr>00123</Ltr>, <Ltr>00881</Ltr>) ready for Excel inspection.</span>
              </li>
            </>
          )}
        </ul>

        {isUtf8 ? (
          <section className="seo-benchmark a12-specimen" aria-labelledby="utf8-triage-heading">
            <div className="seo-section-head">
              <span className="seo-proof-tag">Two-Tier Pre-Import Triage · Lossless Fixes vs Irreversible Loss</span>
              <h2 id="utf8-triage-heading">Know what UTF-8 BOM fixes — and when to stop and check your source export</h2>
            </div>

            <div className="a12-table-well">
              <table className="a12-triage-table">
                <thead>
                  <tr>
                    <th scope="col">Issue</th>
                    <th scope="col">What it looks like</th>
                    <th scope="col">How ImportMedic handles it</th>
                  </tr>
                </thead>
                <tbody data-tier="1">
                  <tr className="a12-tier-banner">
                    <th colSpan={3} scope="colgroup">Tier 1 · Losslessly auto-fixable</th>
                  </tr>
                  <tr>
                    <td>Missing BOM</td>
                    <td>Excel opens UTF-8 Arabic as garbled glyphs</td>
                    <td>Writes verified <Ltr>UTF-8 BOM (EF BB BF)</Ltr> bytes locally without changing decoded values</td>
                  </tr>
                  <tr>
                    <td>Mojibake</td>
                    <td><Ltr>Ø³Ø¹ÙˆØ¯ÙŠ</Ltr> or <Ltr>cafÃ©</Ltr></td>
                    <td>Detects Windows-1256/1252, shows suggested readings (<bdi dir="rtl">سعودي</bdi>, <Ltr>café</Ltr>), and preserves original decoded cells</td>
                  </tr>
                  <tr>
                    <td>Delimiter</td>
                    <td><Ltr>;</Ltr> or <Ltr>TSV</Ltr> collapses into one column</td>
                    <td>Detects <Ltr>,</Ltr>, <Ltr>;</Ltr>, or <Ltr>Tab</Ltr> and normalizes RFC-4180 CSV fields</td>
                  </tr>
                </tbody>
                <tbody data-tier="2">
                  <tr className="a12-tier-banner">
                    <th colSpan={3} scope="colgroup">Tier 2 · Irreversible loss — stop &amp; verify source sheet (never guess)</th>
                  </tr>
                  <tr>
                    <td>Literal <Ltr>????</Ltr></td>
                    <td>Question marks replace Arabic text</td>
                    <td>Original characters were already destroyed before export — recover from the untouched source file</td>
                  </tr>
                  <tr>
                    <td>Zeros &amp; dates</td>
                    <td><Ltr>00881 → 881</Ltr> · <Ltr>10-Oct</Ltr></td>
                    <td>Excel already mutated the cell value — never guessed; cross-check baseline in Spreadsheet Diff</td>
                  </tr>
                  <tr>
                    <td>Ambiguous / formulas</td>
                    <td>Conflicting bytes or <Ltr>=CMD|...</Ltr></td>
                    <td>Held fail-closed with exact line and column diagnostics before any CSV download</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <section className="seo-benchmark a12-specimen" aria-labelledby="templates-matrix-heading">
            <div className="seo-section-head">
              <span className="seo-proof-tag">Live Starter Matrix · Generated Directly from Store Validators</span>
              <h2 id="templates-matrix-heading">Compare required headers, bilingual sample rows, and UTF-8 BOM guards</h2>
            </div>

            <div className="a12-table-well">
              <table className="a12-tpl-matrix">
                <thead>
                  <tr>
                    <th scope="col">Store platform</th>
                    <th scope="col">Columns &amp; rows</th>
                    <th scope="col">Key headers</th>
                    <th scope="col">Encoding &amp; SKU guard</th>
                  </tr>
                </thead>
                <tbody>
                  <StarterMatrixRows />
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section className="seo-faq" aria-labelledby="faq-heading">
          <h2 id="faq-heading">Frequently asked questions</h2>
          {page.faq.map(({ question, answer }) => (
            <details key={question}><summary>{question}</summary><p>{answer}</p></details>
          ))}
        </section>

        <section className="seo-related" aria-labelledby="related-heading">
          <h2 id="related-heading">Continue in ImportMedic</h2>
          <div className="seo-related-links">
            {isUtf8 ? (
              <>
                <a href={siblingHref}>
                  <strong>Store CSV Starter Templates</strong>
                  <span>Download verified Shopify, Salla v1, Zid v1, and WooCommerce UTF-8 BOM templates</span>
                </a>
                <a href={viewerHref}>
                  <strong>Local CSV Viewer &amp; Validator</strong>
                  <span>Inspect Windows-1252 text and leading-zero SKUs locally with zero uploads</span>
                </a>
                <a href={diffHref}>
                  <strong>Compare Excel and CSV files</strong>
                  <span>Cross-check coerced SKUs (00881 vs 881) and exact cent deltas against your baseline</span>
                </a>
              </>
            ) : (
              <>
                <a href={siblingHref}>
                  <strong>CSV vs CSV UTF-8 BOM Converter</strong>
                  <span>Inspect Windows-1256 / 1252 Arabic mojibake and export verified UTF-8 BOM locally</span>
                </a>
                <a href={supplierHref}>
                  <strong>Supplier CSV to Salla &amp; Zid Mapper</strong>
                  <span>Map Chinese, Arabic, and English supplier sheets to Salla, Zid, or Shopify with offline FX</span>
                </a>
                <a href={sallaHref}>
                  <strong>Salla &amp; Zid CSV Import Fix</strong>
                  <span>Run Arabic catalog pre-flight checks with leading-zero SKU protection and safe batch exports</span>
                </a>
              </>
            )}
          </div>
        </section>
      </main>

      <footer className="site-footer seo-footer">
        <span><bdi dir="ltr">ImportMedic</bdi> · Browser-local CSV encoding inspector, store templates &amp; repair</span>
        <div className="seo-footer-links">
          <a href={homeHref}>Home workbench</a>
          <a href={studioHref}>Price Studio</a>
        </div>
      </footer>
    </>
  );
}

export function Utf8LandingShell({ page }: { page: WorkflowLandingPage<'encoding-inspector'> }) {
  return <A12LandingContent page={page} />;
}
