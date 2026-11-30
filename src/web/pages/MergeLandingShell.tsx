import { mountSitePath } from '../seo/base-path.mjs';
import { guidedDemoPath } from '../seo/demo-intent';
import {
  CSV_VIEWER_PATH,
  MERGE_LANDING_PATH,
  QBO_LANDING_PATH,
  SHOPIFY_PRICE_UPDATE_PATH,
  SUPPLIER_MAPPER_LANDING_PATH,
} from '../seo/navigation';
import type { WorkflowLandingPage } from '../seo/static-landings';

function Ltr({ children }: { children: string }) {
  return <bdi dir="ltr" className="ltr-token">{children}</bdi>;
}

export function WorkflowLanding({ page }: { page: WorkflowLandingPage }) {
  const base = import.meta.env.BASE_URL;
  const isMerge = page.tool === 'merge-files';
  const homeHref = mountSitePath('/', base);
  const studioHref = mountSitePath(SHOPIFY_PRICE_UPDATE_PATH, base);
  const viewerHref = mountSitePath(CSV_VIEWER_PATH, base);
  const supplierHref = mountSitePath(SUPPLIER_MAPPER_LANDING_PATH, base);
  const siblingHref = mountSitePath(isMerge ? QBO_LANDING_PATH : MERGE_LANDING_PATH, base);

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
            {isMerge ? (
              <>100% Browser-Local Multi-File Merger · <Ltr>connect-src &apos;none&apos;</Ltr> · Zero Uploads</>
            ) : (
              <>100% Browser-Local QuickBooks Online Bank Pre-Flight · <Ltr>connect-src &apos;none&apos;</Ltr> · Zero Uploads</>
            )}
          </span>
          <span className="seo-platform-pill">
            {isMerge ? '2–10 CSV / XLSX · Leading-Zero Safe' : 'QBO 3-Col & 4-Col · 1,000-Row Chunks'}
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
          {isMerge ? (
            <>
              This guide ships <Ltr>0 B</Ltr> of client JavaScript. Clicking above opens the interactive workbench with
              two synthetic supplier sheets so you can inspect <Ltr>SKU 00123</Ltr>, <Ltr>Item Code</Ltr> header alignment,
              and <Ltr>SHA-256</Ltr> custody locally.
            </>
          ) : (
            <>
              This guide ships <Ltr>0 B</Ltr> of client JavaScript. Clicking above opens the bank pre-flight workbench with
              synthetic transactions verifying <Ltr>($125.50) → -125.50</Ltr>, explicit <Ltr>MM/DD</Ltr> vs <Ltr>DD/MM</Ltr>{' '}
              date checks, and 1,000-row chunk splits locally.
            </>
          )}
        </p>

        <ul className="seo-trust-strip" aria-label="Browser-local guarantees">
          {isMerge ? (
            <>
              <li>
                <strong>Zero server uploads</strong>
                <span>Enforced <Ltr>connect-src &apos;none&apos;</Ltr> — supplier sheets and pricing stay inside this browser tab.</span>
              </li>
              <li>
                <strong>Text SKU preservation</strong>
                <span>Keeps leading zeros distinct (<Ltr>00123 ≠ 123</Ltr>) across 2 to 10 <Ltr>.csv</Ltr> and <Ltr>.xlsx</Ltr> sheets.</span>
              </li>
              <li>
                <strong>Fail-closed conflict audit</strong>
                <span>Holds conflicting duplicate SKUs by default and exports a <Ltr>UTF-8 BOM CSV</Ltr> plus <Ltr>SHA-256</Ltr> custody manifest.</span>
              </li>
            </>
          ) : (
            <>
              <li>
                <strong>Zero server uploads</strong>
                <span>Bank statements and payouts never leave this device under strict <Ltr>connect-src &apos;none&apos;</Ltr> CSP.</span>
              </li>
              <li>
                <strong>Ambiguous date protection</strong>
                <span>Refuses to guess <Ltr>03/04/2026</Ltr> silently — requires explicit <Ltr>MM/DD/YYYY</Ltr> or <Ltr>DD/MM/YYYY</Ltr> confirmation.</span>
              </li>
              <li>
                <strong>Exact integer-cent math</strong>
                <span>Converts <Ltr>($125.50) → -125.50</Ltr>, flags duplicate fingerprints, and splits cleanly at <Ltr>1,000 rows / 350 KB</Ltr>.</span>
              </li>
            </>
          )}
        </ul>

        {isMerge ? (
          <section className="seo-benchmark" aria-labelledby="merge-specimen-heading">
            <div className="seo-section-head">
              <span className="seo-proof-tag">Live Multi-File Merge Specimen · Leading-Zero &amp; Conflict Guard</span>
              <h2 id="merge-specimen-heading">How ImportMedic aligns headers and catches SKU collisions before export</h2>
            </div>

            <div className="seo-proof-grid">
              <article className="seo-proof-card seo-proof-risk">
                <div className="seo-proof-card-top">
                  <h3>Manual Copy-Paste or Naive Script Merge</h3>
                  <span className="seo-badge seo-badge-risk">Silent Coercion &amp; Overwrite</span>
                </div>
                <p>
                  Opening CSVs in Excel strips leading zeros (<Ltr>00123 → 123</Ltr>), shifts misaligned columns like{' '}
                  <Ltr>SKU</Ltr> vs <Ltr>Item Code</Ltr>, and silently overwrites conflicting supplier prices without an audit trail.
                </p>
                <dl className="seo-proof-facts">
                  <div>
                    <dt>SKU drift</dt>
                    <dd><Ltr>00123 → 123</Ltr></dd>
                  </div>
                  <div>
                    <dt>Price conflicts</dt>
                    <dd>Overwritten silently</dd>
                  </div>
                </dl>
              </article>

              <article className="seo-proof-card seo-proof-safe">
                <div className="seo-proof-card-top">
                  <h3>ImportMedic Multi-File Merger</h3>
                  <span className="seo-badge seo-badge-safe">Deterministic &amp; Audited</span>
                </div>
                <p>
                  Combines 2–10 CSV/XLSX sheets in deterministic file order using <Ltr>Union</Ltr> or <Ltr>Intersection</Ltr>{' '}
                  alignment, holds conflicting duplicate SKUs fail-closed, and attaches optional <Ltr>_source_file</Ltr> provenance.
                </p>
                <dl className="seo-proof-facts">
                  <div>
                    <dt>Text SKU kept</dt>
                    <dd><Ltr>00123 ≠ 123</Ltr></dd>
                  </div>
                  <div>
                    <dt>Export bundle</dt>
                    <dd><Ltr>UTF-8 BOM</Ltr> + <Ltr>SHA-256</Ltr></dd>
                  </div>
                </dl>
              </article>
            </div>
          </section>
        ) : (
          <section className="seo-benchmark" aria-labelledby="qbo-specimen-heading">
            <div className="seo-section-head">
              <span className="seo-proof-tag">Live QuickBooks Online Pre-Flight Specimen · Fail-Closed Banking Rules</span>
              <h2 id="qbo-specimen-heading">Catch flipped dates, accounting parentheses, and duplicate bank lines first</h2>
            </div>

            <div className="seo-proof-grid">
              <article className="seo-proof-card seo-proof-risk">
                <div className="seo-proof-card-top">
                  <h3>Unchecked Bank CSV Upload</h3>
                  <span className="seo-badge seo-badge-risk">Flipped Dates &amp; Duplicate Lines</span>
                </div>
                <p>
                  Raw bank exports mix accounting parentheses <Ltr>($125.50)</Ltr>, ambiguous dates like <Ltr>03/04/2026</Ltr>,
                  inverted Credit/Debit signs, or exceed QuickBooks Online&apos;s <Ltr>1,000-row / 350 KB</Ltr> upload limit.
                </p>
                <dl className="seo-proof-facts">
                  <div>
                    <dt>Parentheses risk</dt>
                    <dd><Ltr>($125.50)</Ltr> rejected or mis-signed</dd>
                  </div>
                  <div>
                    <dt>Date ambiguity</dt>
                    <dd><Ltr>03/04/2026</Ltr> flips month/day</dd>
                  </div>
                </dl>
              </article>

              <article className="seo-proof-card seo-proof-safe">
                <div className="seo-proof-card-top">
                  <h3>ImportMedic QBO Bank Pre-Flight</h3>
                  <span className="seo-badge seo-badge-safe">3-Col / 4-Col Ready</span>
                </div>
                <p>
                  Normalizes signed amounts (<Ltr>($125.50) → -125.50</Ltr>), holds ambiguous <Ltr>03/04/2026</Ltr> dates and
                  duplicate <Ltr>(Date, Description, Amount)</Ltr> rows, and emits clean <Ltr>3-column</Ltr> or <Ltr>4-column</Ltr>{' '}
                  chunked bank CSVs.
                </p>
                <dl className="seo-proof-facts">
                  <div>
                    <dt>Signed normalization</dt>
                    <dd><Ltr>($125.50) → -125.50</Ltr></dd>
                  </div>
                  <div>
                    <dt>Chunked delivery</dt>
                    <dd><Ltr>≤ 1,000 rows · ≤ 350 KB</Ltr></dd>
                  </div>
                </dl>
              </article>
            </div>
          </section>
        )}

        <section className="seo-checks" aria-labelledby="workflow-checks-heading">
          <h2 id="workflow-checks-heading">
            {isMerge ? 'Built for multi-supplier catalogs and warehouse exports' : 'Built for bookkeepers and store owners preparing QBO bank feeds'}
          </h2>
          <div className="seo-check-grid">
            {isMerge ? (
              <>
                <article className="seo-check-card">
                  <h3>Explicit XLSX worksheet picker</h3>
                  <p>Lists only visible workbook tabs and never guesses hidden sheets when combining Excel files with CSV exports.</p>
                </article>
                <article className="seo-check-card">
                  <h3>Union vs Intersection alignment</h3>
                  <p>Choose <Ltr>Union</Ltr> to preserve every supplier column or <Ltr>Intersection</Ltr> to keep only shared headers with an omitted-column report.</p>
                </article>
                <article className="seo-check-card">
                  <h3>Repeatable duplicate policies</h3>
                  <p>Hold conflicting SKUs fail-closed by default, or switch explicitly to <Ltr>Keep first</Ltr> or <Ltr>Keep last</Ltr> in displayed file order.</p>
                </article>
                <article className="seo-check-card">
                  <h3>Ready for Salla / Zid pre-flight</h3>
                  <p>Exports a <Ltr>UTF-8 BOM CSV</Ltr>, audit log, and <Ltr>SHA-256</Ltr> custody manifest ready to hand straight into store pre-flight checks.</p>
                </article>
              </>
            ) : (
              <>
                <article className="seo-check-card">
                  <h3>3-column &amp; 4-column QBO layouts</h3>
                  <p>Switch cleanly between <Ltr>Date, Description, Amount</Ltr> and <Ltr>Date, Description, Credit, Debit</Ltr> with explicit column-mapping guidance.</p>
                </article>
                <article className="seo-check-card">
                  <h3>Journal-entry schema guard</h3>
                  <p>Detects multi-line journal-entry CSV headers early and holds export honestly instead of producing a broken bank feed.</p>
                </article>
                <article className="seo-check-card">
                  <h3>Duplicate transaction fingerprint</h3>
                  <p>Flags exact <Ltr>(Date, Description, Amount)</Ltr> collisions with physical line numbers so duplicate payouts never double-post.</p>
                </article>
                <article className="seo-check-card">
                  <h3>Audited local custody JSON</h3>
                  <p>Records source and chunked output <Ltr>SHA-256</Ltr> digests locally alongside exact row counts and date-order settings.</p>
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
            <a href={siblingHref}>
              <strong>{isMerge ? 'QuickBooks Online CSV Pre-Flight' : 'Merge Excel & CSV Files'}</strong>
              <span>
                {isMerge
                  ? 'Check dates, ($125.50) signs & duplicates for 3- or 4-column QBO bank CSVs'
                  : 'Combine 2–10 CSV/XLSX sheets locally with 00123 SKU protection & dedup audit'}
              </span>
            </a>
            <a href={supplierHref}>
              <strong>Supplier CSV Mapping Guide</strong>
              <span>Map 1688, factory &amp; distributor sheets to Salla, Zid &amp; Shopify with saved local presets</span>
            </a>
            <a href={viewerHref}>
              <strong>Local CSV Viewer &amp; Validator</strong>
              <span>Inspect Windows-1252 encoding and leading-zero SKUs locally with zero uploads</span>
            </a>
          </div>
        </section>
      </main>

      <footer className="site-footer seo-footer">
        <span><bdi dir="ltr">ImportMedic</bdi> · Browser-local CSV merging, accounting pre-flight &amp; store repair</span>
        <div className="seo-footer-links">
          <a href={homeHref}>Home workbench</a>
          <a href={studioHref}>Price Studio</a>
        </div>
      </footer>
    </>
  );
}

export function MergeLandingShell({ page }: { page: WorkflowLandingPage<'merge-files'> }) {
  return <WorkflowLanding page={page} />;
}
