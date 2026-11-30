# Commercial configuration, landing pages, and diagnostics

## Commercial configuration

[`commercial-config.ts`](../../src/web/commercial-config.ts) exports `commercialConfig`, `formatProBilling`, and `getCommercialTiers(config = commercialConfig)`. The owner controls `proCheckoutUrl`, `doneForYouContactUrl`, and `contactEmail`. Each is nullable and defaults to `null`. `proBilling` also defaults to `null`. The tier tuple contains `free`, `pro`, and `done-for-you`, with `id`, `name`, `priceLabel`, `billingLabel`, and `action` for each. An action is either `{ href, label }` or `null`.

- **Free** has no billing or payment action. Existing tools and demos run locally.
- **Pro** shows pending terms until an owner-approved `ProBilling` is configured. The positive integer `totalCents` is the real charge for the selected `monthly` or `annual` cadence. Supported currencies are `USD`, `EUR`, `GBP`, `AED`, and `SAR`. Monthly billing displays the configured charge directly. Annual billing displays the exact annual charge and a monthly equivalent rounded to the nearest cent, with rounding identified when it applies. A checkout action requires valid billing and a valid HTTPS checkout URL without embedded credentials.
- **Done For You** is quoted per project. Its action uses the configured HTTPS contact URL, with a validated email address as a fallback. A missing valid contact leaves the action `null`.

Render a configured billing label with its price label so the billed total and cadence stay visible. Keep absent actions absent. Any configured action is a user-initiated navigation and carries no file input or repair state. Public copy and structured data use the available free software metadata. Paid checkout, quoted amounts, ratings, and reviews require real owner-supplied evidence before publication.

## Static routes and indexing

| English (`lang="en"`, `dir="ltr"`) | Arabic (`lang="ar"`, `dir="rtl"`) | Existing local demo |
| --- | --- | --- |
| `/salla-zid-csv-import-fix` | `/ar/salla-zid-csv-import-fix` | The Price Update Studio opens the Salla / Zid preflight and runs its bundled ten-row Salla trap sample. |
| `/shopify-woocommerce-csv-repair` | `/ar/shopify-woocommerce-csv-repair` | The home workbench runs the bundled Shopify Products CSV through the existing repair engine. WooCommerce price review uses Price Update Studio. |

| A4 search intent | English (`lang="en"`, `dir="ltr"`) | Arabic (`lang="ar"`, `dir="rtl"`) |
| --- | --- | --- |
| View a CSV and spot encoding or leading-zero problems | `/csv-viewer-and-validator` | |
| Map a supplier sheet for a store catalog | `/supplier-csv-to-salla-zid` | `/ar/supplier-csv-to-salla-zid` |

| A8 search intent | English (`lang="en"`, `dir="ltr"`) | Workbench demo |
| --- | --- | --- |
| Merge Excel or CSV files by SKU | `/merge-excel-csv-files` | `/#task=merge-files&demo=1` |
| Prepare a bank CSV for QuickBooks Online | `/import-csv-to-qbo` | `/#task=qbo-preflight&demo=1` |

| A10 search intent | English (`lang="en"`, `dir="ltr"`) | Workbench demo |
| --- | --- | --- |
| Compare two Excel or CSV files for differences | `/compare-excel-csv-files` | `/#task=sheet-diff&demo=1` |
| Check missing Shopify image alt text in bulk | `/shopify-bulk-image-alt-text-csv` | `/#task=alt-text-audit&demo=1` |

| A12 search intent | English (`lang="en"`, `dir="ltr"`) | Workbench demo |
| --- | --- | --- |
| Check CSV encoding and convert to UTF-8 with a BOM | `/csv-utf8-bom-converter` | `/#task=encoding-inspector&demo=1` |
| Find starter CSV templates for Shopify, Salla, Zid, and WooCommerce | `/shopify-salla-csv-templates` | `/#task=starter-templates&demo=1` |

The build prerenders every route in the inventory. The sitemap contains `/`, `/shopify-price-update-diff`, and the 13 landing URLs above. Other workbench routes carry `noindex,follow` and remain crawlable so a crawler can read the directive. Mounted builds also emit a separate `noindex,follow` fallback for unknown paths.

Each landing document has one absolute self-canonical. Bilingual pairs have reciprocal `hreflang="en"` and `hreflang="ar"` alternates. Their `hreflang="x-default"` points to the English canonical for that pair. The CSV viewer and the A8, A10, and A12 guides use English self-canonicals. Locale sets `lang` and `dir` on the document root. The title, description, H1, visible FAQs, and `inLanguage` in both JSON-LD objects match the landing locale. `FAQPage` repeats the visible questions and answers. `SoftwareApplication.url` uses the canonical URL. Structured data omits ratings and review counts. All 13 landing pages ship static HTML with zero client JavaScript. The workbench language selection affects the open tool and keeps the landing metadata and alternate URLs intact.

[`base-path.mjs`](../../src/web/seo/base-path.mjs) resolves page URLs against the `SITE_URL` origin and normalized `VITE_BASE`. At `/`, the root canonical ends in `/` and a non-root canonical uses its route as written in the table. Mounted paths end in `/`, including alternate URLs and sitemap entries. For example, the Arabic Salla canonical is `https://otiapois.github.io/import-medic/ar/salla-zid-csv-import-fix/` with `VITE_BASE=/import-medic/`. With `VITE_BASE=/tools/import-medic/`, the same path becomes `/tools/import-medic/ar/salla-zid-csv-import-fix/` at the configured origin. Use the same base for preview. See the [workbench and static host contract](web-ui-seo.md#static-routes).

## Typed presentation entry points

- [`SeoLandingShell({ page })`](../../src/web/pages/SeoLandingShell.tsx) consumes `SeoLandingPage` from [`seo/landing-pages.ts`](../../src/web/seo/landing-pages.ts). It receives the `path`, `title`, `heading`, `description`, `locale`, `direction`, `action`, `actionLabel`, `faq`, and alternate path map. The build renders the heading, demo anchor, language link, and FAQs into the static HTML.
- [`guidedDemoPath(action)`](../../src/web/seo/demo-intent.ts) maps `salla-zid` to `/shopify-price-update-diff#task=salla-zid&demo=1` and `repair` to `/#task=repair&demo=1` before `mountSitePath` applies the base. The action uses the existing demo handlers on the workbenches. English is the workbench default, and the footer can switch to Arabic or Simplified Chinese.
- [`PricingComparisonSlot({ tiers })`](../../src/web/components/PricingComparisonSlot.tsx) takes `readonly CommercialTier[]` from `getCommercialTiers()`. [`MoreToolsGroup({ label, children })`](../../src/web/components/MoreToolsGroup.tsx) takes a string label and React children. Both are available for the presentation stage.

Stage A1-UI will use these inputs for the Gemini-designed landing pages, Studio and Home presentation, and comparison and diagnostic slots. Preserve the typed actions, base-aware links, local report semantics, and SSR metadata when changing presentation. Visual acceptance and publication follow in Stage A1-QA.

The A4 landing shells are prerendered semantic HTML. The viewer action opens `/#task=repair&demo=leading-zero` to run a Windows-1252 sample in the existing Repair workbench. The supplier action opens `/shopify-price-update-diff#task=supplier-mapper` in Price Update Studio. The mapper loads when selected and processes local files or the bundled synthetic 1688 sheet. [Supplier mapping and CLI contract](supplier-mapper.md)

The A8 guide actions use ordinary same-origin anchors into the home workbench at the mounted paths shown in the table. The merge and bank CSV preflight panels load on selection. Their local sample files stay separate from the landing page's initial payload. [Workbench contract](web-ui-seo.md#a8-workbench-tools)

The A10 landing shells are `DiffLandingShell` and `AltTextLandingShell`. Their ordinary anchors open the matching synthetic demo under the current base. The interactive comparison and image auditor load after navigation in the home workbench. The guide metadata uses the route's own canonical and describes the local tool and its supported inputs. [Workbench behavior](web-ui-seo.md#a10-workbench-tools)

The A12 landing shells are `Utf8LandingShell` and `TemplatesLandingShell`. The CSV viewer guide links to the encoding guide, and the supplier mapping guide links to the templates guide. Both A12 guides use same-origin links to the home workbench under the active base. [A12 workbench tools](web-ui-seo.md#a12-workbench-tools)

## A12 visual and release gates

A12-Infra delivers the local engines, semantic slots, static guides, and initial entry split. Tracked CSS stays byte-for-byte unchanged in this stage. **Claude Opus 5.5 High** leads A12-UI with **Gemini Assist**. Its scope includes the encoding evidence, four-template gallery, CLI command controls, and both guides. Review their desktop and mobile Edge screenshots and preserve the localized workflow, typed actions, and static page and entry budgets during visual work.

A12-Infra verification checks the core boundary, typecheck, unit tests, at least 87,500 fixed-seed fuzz cases with zero discards, all three build mounts, and the full serial Edge suite with A12 smokes. The public export must exclude private paths and pass standalone typecheck and build. Restore the default mount after the build matrix.

A12-QA requires independent acceptance of the reviewed revision and its standalone public export, a bilingual v4.0.0 release, green Linux CI and GitHub Pages checks, and SmartBio staging. The two v4.0.0 guides and corresponding tools become available on GitHub Pages when the approved build is deployed. [Build and deployment checks](web-ui-seo.md#verification-commands)

## Before and after diagnostic summary

[`createRepairDiagnosticSummary`](../../src/core/repair/diagnostic-summary.ts) and [`createMenaDiagnosticSummary`](../../src/core/mena-catalog/diagnostic-summary.ts) consume completed local engine results. The version 1 summary records `kind`, `profile`, `filename`, and `status` (`ready`, `partial`, or `blocked`). Diagnostic categories carry counts `before`, `applied`, and `remaining` by rule code, category, and current or baseline source role. The MENA engine counts all tallied findings even when its issue list is capped. The row evidence distinguishes source, reviewed, unreviewed, blocked, needs-review, exported, and withheld rows. It counts healthy unchanged rows separately from healthy unchanged rows actually included in an export. Unknown row totals are `null`. A summary remains useful when the underlying engine holds its native CSV. Held outputs have no output custody digest.

[`serializeDiagnosticSummary(summary, format)`](../../src/core/diagnostic-summary.ts) accepts `json` or `html` and returns `{ filename, mime, bytes }` for `importmedic-before-after-diagnostic.<format>`. The HTML escapes dynamic data and uses the [offline report policy](../../src/core/report-html.ts), including `default-src 'none'`, `script-src 'none'`, `connect-src 'none'`, and `form-action 'none'`. It contains no script, external resource reference, or remote action.

Files supplied to a browser workflow are local engine inputs. The helper summarizes one result and any available SHA-256 custody. Its `processing` capability is `browser-local-capable`. Optional `networkEvidence` covers the caller's `file-selection-through-export` observation and records `observedRequestCount`, `outboundRequestCount`, and `requestsWithSourceDataCount`. Missing evidence is `null`. An observed zero applies to the supplied window. Verify live network behavior separately from a report's row counts or a synthetic fixture.

The [repair worker client](../../src/web/worker/client.ts) accepts download formats `repair-diagnostic-json` and `repair-diagnostic-html`. The [catalog worker protocol](../../src/web/workers/catalogProtocol.ts) accepts `diagnostic-json` and `diagnostic-html` and can include the physical row, column, and exact before and after values of active inline edits. Both use the current result, add its custody evidence, and return a transferable `ArrayBuffer` with filename and MIME type. Worker-generated reports leave network observation unset.

The web runtime uses same-origin static assets and workers, with `worker-src 'self'`, `connect-src 'none'`, and `form-action 'none'`. Cloudflare Pages and local production preview serve the policy from [`public/_headers`](../../public/_headers). Mounted HTML carries the applicable policy as metadata for hosts such as GitHub Pages. Stage verification observes actual demo and file-selection-to-download traffic for outbound requests and file data.

## Initial JavaScript budget

[`vite.config.ts`](../../vite.config.ts) enforces the browser budget during `npm run build`. For each client entry it sums the emitted JavaScript for the entry, its eager static imports, and HTML modulepreloads, counting each file once. It measures raw bytes and per-file gzip bytes. The Home, Repair, and Studio entries must each stay below **260,000 bytes raw** and at or below **74,000 bytes gzip** on all three builds (`/`, `/import-medic/`, and `/tools/import-medic/`). SSR and separately started workers have their own bundles. Active workbench sessions, heavy engines, report code, and the Arabic and Simplified Chinese dictionaries load when needed. Verify all nine entry measurements, the lazy assets and worker URLs, and the canonicals, alternates, and exact sitemap under each base.
