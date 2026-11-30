import { mountSitePath } from '../seo/base-path.mjs';
import { guidedDemoPath } from '../seo/demo-intent';
import {
  ALT_TEXT_LANDING_PATH,
  CSV_VIEWER_PATH,
  MERGE_LANDING_PATH,
  QBO_LANDING_PATH,
  SHEET_DIFF_LANDING_PATH,
  SHOPIFY_PRICE_UPDATE_PATH,
  SUPPLIER_MAPPER_LANDING_PATH,
} from '../seo/navigation';
import type { WorkflowLandingPage } from '../seo/static-landings';

function Ltr({ children }: { children: string }) {
  return <bdi dir="ltr" className="ltr-token">{children}</bdi>;
}

export function AuditLanding({ page }: { page: WorkflowLandingPage<'sheet-diff' | 'alt-text-audit'> }) {
  const base = import.meta.env.BASE_URL;
  const isDiff = page.tool === 'sheet-diff';
  const homeHref = mountSitePath('/', base);
  const studioHref = mountSitePath(SHOPIFY_PRICE_UPDATE_PATH, base);
  const supplierHref = mountSitePath(SUPPLIER_MAPPER_LANDING_PATH, base);
  const viewerHref = mountSitePath(CSV_VIEWER_PATH, base);
  const mergeHref = mountSitePath(MERGE_LANDING_PATH, base);
  const qboHref = mountSitePath(QBO_LANDING_PATH, base);
  const siblingHref = mountSitePath(isDiff ? ALT_TEXT_LANDING_PATH : SHEET_DIFF_LANDING_PATH, base);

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
            {isDiff ? (
              <>100% Browser-Local Spreadsheet Diff · <Ltr>connect-src &apos;none&apos;</Ltr> · Zero Uploads</>
            ) : (
              <>100% Browser-Local Image Alt-Text &amp; SEO Audit · <Ltr>connect-src &apos;none&apos;</Ltr> · Zero Uploads</>
            )}
          </span>
          <span className="seo-platform-pill">
            {isDiff ? 'CSV ↔ XLSX · Exact Text Keys' : 'Shopify · Salla · Zid · WooCommerce'}
          </span>
        </div>

        <h1>{page.heading}</h1>
        <p className="seo-lead">{page.description}</p>

        <div className="seo-cta-bar">
          <a className="button button-primary seo-cta-primary" href={mountSitePath(guidedDemoPath(page.tool), base)}>
            {page.actionLabel}
          </a>
          <a className="button button-secondary seo-cta-secondary" href={mountSitePath(`/#task=${page.tool}`, base)}>
            Open with your files
          </a>
        </div>

        <p className="seo-cta-note" role="status">
          {isDiff ? (
            <>
              This guide ships <Ltr>0 B</Ltr> of client JavaScript. The demo compares two synthetic sheets:{' '}
              <Ltr>00123</Ltr> stays distinct from <Ltr>123</Ltr>, and a <Ltr>10.00 → 12.50</Ltr> price change shows its
              exact cent delta (<Ltr>+250¢</Ltr>) and percentage (<Ltr>+25%</Ltr>).
            </>
          ) : (
            <>
              This guide ships <Ltr>0 B</Ltr> of client JavaScript. Clicking above opens a synthetic Shopify catalog where a
              blank image alt text receives proposed English and Arabic text, with an import CSV and a byte-identical rollback CSV.
            </>
          )}
        </p>

        <ul className="seo-trust-strip" aria-label="Browser-local guarantees">
          {isDiff ? (
            <>
              <li>
                <strong>Zero server uploads</strong>
                <span>Enforced <Ltr>connect-src &apos;none&apos;</Ltr> — supplier price lists and catalogs stay inside this browser tab.</span>
              </li>
              <li>
                <strong>Text keys, never numbers</strong>
                <span>Keeps leading zeros distinct (<Ltr>00123 ≠ 123</Ltr>) with an explicit key column selector for each file.</span>
              </li>
              <li>
                <strong>Integer-cent deltas</strong>
                <span>Computes exact cent differences and percentages, exporting <Ltr>UTF-8 BOM</Ltr> CSV, offline HTML report, and <Ltr>SHA-256</Ltr> audit JSON.</span>
              </li>
            </>
          ) : (
            <>
              <li>
                <strong>Zero server uploads</strong>
                <span>Catalog exports never leave this device under strict <Ltr>connect-src &apos;none&apos;</Ltr> CSP.</span>
              </li>
              <li>
                <strong>Only alt text changes</strong>
                <span>Prices, SKUs, handles, and inventory columns stay untouched while proposed alt text is filled in.</span>
              </li>
              <li>
                <strong>Rollback + audit</strong>
                <span>Downloads an import CSV, a rollback CSV matching your original bytes, and a <Ltr>SHA-256</Ltr> custody audit JSON.</span>
              </li>
            </>
          )}
        </ul>

        {isDiff ? (
          <section className="seo-benchmark" aria-labelledby="diff-specimen-heading">
            <div className="seo-section-head">
              <span className="seo-proof-tag">Live Spreadsheet Diff Specimen · Exact Text Keys &amp; Cent Math</span>
              <h2 id="diff-specimen-heading">See added, removed, and price-changed rows without coerced SKU keys</h2>
            </div>

            <div className="seo-proof-grid">
              <article className="seo-proof-card seo-proof-risk">
                <div className="seo-proof-card-top">
                  <h3>Eyeballing two exports or a VLOOKUP</h3>
                  <span className="seo-badge seo-badge-risk">Coerced keys &amp; missed rows</span>
                </div>
                <p>
                  Spreadsheet lookups coerce text keys like <Ltr>00123</Ltr> into <Ltr>123</Ltr>, hide rows removed from
                  the updated sheet, and drift on floating-point percentage checks.
                </p>
                <dl className="seo-proof-facts">
                  <div>
                    <dt>Key match</dt>
                    <dd><Ltr>00123 → 123</Ltr> (coerced)</dd>
                  </div>
                  <div>
                    <dt>Removed rows</dt>
                    <dd>Easy to miss</dd>
                  </div>
                </dl>
              </article>

              <article className="seo-proof-card seo-proof-safe">
                <div className="seo-proof-card-top">
                  <h3>ImportMedic Spreadsheet Diff</h3>
                  <span className="seo-badge seo-badge-safe">Exact &amp; Audited</span>
                </div>
                <p>
                  Matches baseline and updated <Ltr>.csv</Ltr> / <Ltr>.xlsx</Ltr> sheets by exact text key, holds duplicate keys
                  fail-closed, and records integer-cent deltas alongside <Ltr>SHA-256</Ltr> fingerprints.
                </p>
                <dl className="seo-proof-facts">
                  <div>
                    <dt>Text key kept</dt>
                    <dd><Ltr>00123 ≠ 123</Ltr></dd>
                  </div>
                  <div>
                    <dt>Price delta</dt>
                    <dd><Ltr>10.00 → 12.50 · +250¢ · +25%</Ltr></dd>
                  </div>
                </dl>
                <ul className="a10-mini-specimen" aria-label="Sample comparison rows">
                  <li data-status="changed">
                    <Ltr>00123</Ltr>
                    <span className="a10-mini-pill">Changed</span>
                    <span>Price <Ltr>10.00 → 12.50</Ltr> (<Ltr>+250¢</Ltr> · <Ltr>+25%</Ltr>)</span>
                  </li>
                  <li data-status="removed">
                    <Ltr>00999</Ltr>
                    <span className="a10-mini-pill">Removed</span>
                    <span>Glass jar · <Ltr>2.00</Ltr></span>
                  </li>
                  <li data-status="added">
                    <Ltr>123</Ltr>
                    <span className="a10-mini-pill">Added</span>
                    <span>Desk cup · <Ltr>3.00</Ltr></span>
                  </li>
                </ul>
              </article>
            </div>
          </section>
        ) : (
          <section className="seo-benchmark" aria-labelledby="alt-specimen-heading">
            <div className="seo-section-head">
              <span className="seo-proof-tag">Live Alt-Text &amp; SEO Audit Specimen · Deterministic EN &amp; AR Proposals</span>
              <h2 id="alt-specimen-heading">Fill missing image alt text cleanly with a byte-verified rollback CSV</h2>
            </div>

            <div className="seo-proof-grid">
              <article className="seo-proof-card seo-proof-risk">
                <div className="seo-proof-card-top">
                  <h3>Hand-editing image alt text</h3>
                  <span className="seo-badge seo-badge-risk">Blank alt &amp; broken image links</span>
                </div>
                <p>
                  Manual CSV edits leave missing alt cells unfilled, miss non-HTTPS or space-broken image URLs, and risk
                  shifting prices or handles without a rollback copy.
                </p>
                <dl className="seo-proof-facts">
                  <div>
                    <dt>Image Alt Text</dt>
                    <dd><Ltr>(blank)</Ltr></dd>
                  </div>
                  <div>
                    <dt>Image Src checks</dt>
                    <dd><Ltr>http://</Ltr> or spaces missed</dd>
                  </div>
                </dl>
              </article>

              <article className="seo-proof-card seo-proof-safe">
                <div className="seo-proof-card-top">
                  <h3>ImportMedic Alt-Text Audit</h3>
                  <span className="seo-badge seo-badge-safe">Proposal + Rollback</span>
                </div>
                <p>
                  Builds deterministic English and Arabic alt-text proposals from the product title, variant, and vendor for{' '}
                  <Ltr>cafe-tray</Ltr>, keeping every non-alt column byte-intact.
                </p>
                <dl className="seo-proof-facts">
                  <div>
                    <dt>English proposal</dt>
                    <dd><Ltr>Café tray — Blue by Studio</Ltr></dd>
                  </div>
                  <div>
                    <dt>Arabic proposal</dt>
                    <dd><bdi dir="rtl" lang="ar" className="a10-ar-sample">Café tray — Blue من Studio</bdi></dd>
                  </div>
                </dl>
              </article>
            </div>
          </section>
        )}

        <section className="seo-checks" aria-labelledby="workflow-checks-heading">
          <h2 id="workflow-checks-heading">
            {isDiff ? 'Built for catalog updates, supplier revisions, and audit sign-off' : 'Built for Shopify, Salla, Zid, and WooCommerce product SEO audits'}
          </h2>
          <div className="seo-check-grid">
            {isDiff ? (
              <>
                <article className="seo-check-card">
                  <h3>Explicit key column per file</h3>
                  <p>Match identical headers automatically or pick distinct baseline and updated key columns such as <Ltr>SKU</Ltr> and <Ltr>Item Code</Ltr>.</p>
                </article>
                <article className="seo-check-card">
                  <h3>Visible-worksheet picker for XLSX</h3>
                  <p>Lists only visible Excel tabs so hidden sheets never silently enter a baseline-to-updated comparison.</p>
                </article>
                <article className="seo-check-card">
                  <h3>Duplicate keys hold the report</h3>
                  <p>Stops fail-closed when a key repeats inside either sheet and lists the exact conflicting source line numbers.</p>
                </article>
                <article className="seo-check-card">
                  <h3>Offline HTML report + SHA-256 audit</h3>
                  <p>Exports a standalone CSP-locked HTML diff sheet, <Ltr>UTF-8 BOM</Ltr> CSV, and <Ltr>SHA-256</Ltr> custody JSON locally.</p>
                </article>
              </>
            ) : (
              <>
                <article className="seo-check-card">
                  <h3>Platform-aware alt column</h3>
                  <p>Recognizes Shopify, Salla, Zid, and WooCommerce alt headers and guards optional overrides against non-alt fields.</p>
                </article>
                <article className="seo-check-card">
                  <h3>Length limits (125 / 160)</h3>
                  <p>Flags image alt text longer than <Ltr>125</Ltr> characters and SEO meta descriptions longer than <Ltr>160</Ltr> characters.</p>
                </article>
                <article className="seo-check-card">
                  <h3>Non-HTTPS and whitespace URL checks</h3>
                  <p>Catches malformed, <Ltr>http://</Ltr>, or whitespace-broken <Ltr>Image Src</Ltr> links before store import rejects images.</p>
                </article>
                <article className="seo-check-card">
                  <h3>Duplicate handles hold the export</h3>
                  <p>Withholds both update and rollback CSVs when duplicate handles conflict, listing exact source lines in the audit.</p>
                </article>
              </>
            )}
          </div>
        </section>

        <section className="seo-faq" aria-labelledby="faq-heading">
          <h2 id="faq-heading">Frequently asked questions</h2>
          {page.faq.map(({ question, answer }) => (
            <details key={question}><summary>{question}</summary><p>{answer}</p></details>
          ))}
        </section>

        <section className="seo-related" aria-labelledby="related-heading">
          <h2 id="related-heading">Continue in ImportMedic</h2>
          <div className="seo-related-links">
            {isDiff ? (
              <>
                <a href={mergeHref}>
                  <strong>Merge Excel &amp; CSV Files</strong>
                  <span>Combine 2–10 CSV/XLSX sheets locally with 00123 SKU protection &amp; dedup audit</span>
                </a>
                <a href={qboHref}>
                  <strong>QuickBooks Online CSV Pre-Flight</strong>
                  <span>Check dates, ($125.50) signs &amp; duplicates for 3- or 4-column QBO bank CSVs</span>
                </a>
                <a href={siblingHref}>
                  <strong>Bulk Shopify image alt text</strong>
                  <span>Audit missing alt text, HTTPS URLs &amp; 125/160 length rules with EN/AR proposals &amp; rollback</span>
                </a>
              </>
            ) : (
              <>
                <a href={siblingHref}>
                  <strong>Compare Excel and CSV files</strong>
                  <span>Diff baseline vs updated CSV/XLSX sheets with 00123 text keys &amp; exact cent deltas</span>
                </a>
                <a href={mergeHref}>
                  <strong>Merge Excel &amp; CSV Files</strong>
                  <span>Combine 2–10 CSV/XLSX sheets locally with 00123 SKU protection &amp; dedup audit</span>
                </a>
                <a href={viewerHref}>
                  <strong>Local CSV Viewer &amp; Validator</strong>
                  <span>Inspect Windows-1252 encoding and leading-zero SKUs locally with zero uploads</span>
                </a>
              </>
            )}
          </div>
        </section>
      </main>

      <footer className="site-footer seo-footer">
        <span><bdi dir="ltr">ImportMedic</bdi> · Browser-local spreadsheet diff, image SEO audit &amp; store repair</span>
        <div className="seo-footer-links">
          <a href={homeHref}>Home workbench</a>
          <a href={studioHref}>Price Studio</a>
        </div>
      </footer>
    </>
  );
}

export function DiffLandingShell({ page }: { page: WorkflowLandingPage<'sheet-diff'> }) {
  return <AuditLanding page={page} />;
}
