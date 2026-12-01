# Changelog

## v4.6.0 (P7-IM + R1-FIX-IM Hardened)

- Review conflicting currency markers, invoice totals that differ from subtotal plus tax by more than one cent, and tax rates outside 0–30%. Normalize unambiguous accounting amount notation and retain the currency recorded in the source.
- Remove specified invisible formatting marks and tidy title and tag spacing. Hold unsafe markup in product descriptions, invalid product links, and overlong SEO text. Review and correct findings at their original spreadsheet rows.
- Close all 12 deep-audit security and data-integrity findings (`IM-R1-01`–`IM-R1-12`): preserve structural CSV quoting blockers across all platforms, unify decode/delimiter detection (UTF-16BE, `;`/`\t`, ambiguous Windows-1256 hold), enforce homepage CSV formula-injection guards (preserving `-5.00`), download exact byte-identical untouched `.xlsx` originals as backups, round-trip OOXML `_x000B_`/`_x005F_` escapes, preserve SKU/barcode custom Excel masks (`000-000`), route modern Shopify `Price` vs. `Compare-at price` and QuickBooks `Money In/Out` & `Deposits/Withdrawals` accurately, emit Row-1 missing-header diagnostics in `.review.xlsx`, block invalid WooCommerce prices, unify deduplicated blockers across UI/XLSX/JSON, and offload 30,000-row homepage analysis to a cancellable local Web Worker.
- Keep cold initial entry JS unchanged (`6,068 B` raw / `2.77 kB` gzip) and `13/13` static SEO landings at `0 B` client JS, backed by `1,533` unit tests, `116,360` fixed-seed fuzz executions (`0` discarded), and `400` real Microsoft Edge E2E checks.

## v4.5.0 (P6-IM)

- Validate GS1 check digits and flag shared barcodes and spreadsheet scientific notation in SKU and barcode fields. Remove separators from valid barcodes and keep leading zeros as text in Excel downloads.
- Clean matching shipping-weight suffixes and Arabic-Indic digits. Hold negative or nonnumeric weights, conflicting units, and repeated handles for standalone products. Review each hold at its original source row before exporting.
- Keep cold initial entry JS unchanged (`6,068 B` raw / `2.77 kB` gzip) and `13/13` static SEO landings at `0 B` client JS, verified across `1,459` unit tests, `106,360` fixed-seed fuzz executions (`0` discarded), `388` real Microsoft Edge E2E checks, and a `100,000`-row local throughput benchmark (`74,206 rows/sec` core / `18,004 rows/sec` E2E).

## v4.4.0 (P5-IM)

- Hold active catalog rows with inverted discounts, below-cost prices, zero selling prices, or compare-at prices at least five times the selling price. Review findings at their original rows before downloading store files.
- Convert Arabic-Indic and Extended Arabic-Indic digits in numeric catalog columns and trim valid image links. Hold invalid image paths and negative, fractional, or non-numeric inventory. Keep original rows in the red-marked review workbook.
- Keep cold initial entry JS unchanged (`6,068 B` raw / `2.77 kB` gzip) and `13/13` static SEO landings at `0 B` client JS, crossing the **`100,360` fixed-seed fuzz milestone** (`0` discarded) alongside `1,410` unit tests and `382` real Microsoft Edge E2E checks.

## v4.3.0 (P4-IM)

- On the homepage, detect recognizable catalog or accounting headers within the first 16 rows. Skip confirmed supplier notes and blank rows above the header. Keep the original physical row numbers in the review cards, inline edits, and red-marked workbook.
- Check option combinations within the same Shopify handle or an explicit Salla or Zid product group. Hold duplicate combinations, missing option values, and blank anchor titles for source review. Resume CSV and XLSX downloads after corrections pass validation.
- Keep cold initial entry JS unchanged (`6,068 B` raw / `2.77 kB` gzip) and `13/13` static SEO landings at `0 B` client JS, backed by `1,330` unit tests, `96,360` fixed-seed fuzz executions, and `376` real Microsoft Edge E2E checks.

## v4.2.0 (P3-IM)

- Inspect Excel workbooks locally on the default homepage. Recommend a populated, visible product worksheet and let the user switch before exporting. Support XLSX and Excel 97–2003 BIFF8 XLS, preserve text SKUs such as `00123`, and withhold store-ready CSV and XLSX files for encrypted or damaged workbooks.
- Keep simple-home outputs in CSV and XLSX. Preserve all rows in its single-file Salla and Zid result. The optional split setting belongs to the advanced workflow.
- Check worksheet visibility and recommendation, encoding detection, repair and undo, and review workbook XML in fixed-seed tests. The review workbook keeps its frozen header, filter, and row highlighting on large files.

## v4.1.1 (Deep ZH/AR i18n Sweep)

- Complete deep **Simplified Chinese (`zh-CN`)** and **Arabic (`ar` RTL)** localization across all advanced pillar drawers, sub-tools (`#task=*`), and all 5 Accounting Workbench platform tabs (`Shopify`, `QuickBooks`, `Stripe / PayPal`, `Xero`, `FreshBooks`) including `Import settings` labels, options, and help notes (`BUG-P1-I18N-01`).
- Localize the full lower `SiteGuidance` section (examples, 3 FAQ Q&As, and reference links) on `/shopify-price-update-diff` when `?lang=zh` or `?lang=ar` (`BUG-P1-I18N-02`), and localize the QuickBooks date-order example prose (`BUG-P1-I18N-03`).
- Keep cold initial entry JS unchanged (`+0 B`, `6,068 B` raw / `2.77 kB` gzip) by housing all translations inside lazy `zh-CN.ts` and `ar.ts` dictionaries, with `13/13` static SEO landings remaining at `0 B` client JS.
- Add permanent Playwright deep i18n regression gate (`tests/e2e/i18n-deep-sweep.spec.ts`) verified at `0` untranslated English leaks across 20 crawled views, 8 pillar expansions, and 10 platform tab switches.

## v4.1.0 (P1 Minimalist Default View)

- Introduce a minimalist single-dropzone default home view (`/`), keeping the full multi-panel Accounting Workbench & Price Update Studio intact at `/?mode=advanced`.
- Accept multi-format `.xlsx`, `.xls`, `.csv`, and `.tsv` files directly in the default view with two-tier triage (losslessly auto-fixed rows vs. blocked rows requiring original source verification).
- Support in-place inline repair with Undo/Skip/Enter-to-apply, localized colleague review checklists, and red-marked `.xlsx` colleague review exports alongside clean UTF-8 BOM CSV downloads.
- Add 3-way language isolation (`English`, `العربية` RTL, `简体中文`) via a collapsed header `🌐` switcher synced across `/tools/`, including localized below-the-fold FAQs and footer links while keeping English SSR `FAQPage` JSON-LD intact.
- Preserve `2.78 kB` gzip cold initial entry JS (`6,068 B` raw) and `13/13` `0 B` client-JS static SEO landing pages across all three deployment mounts (`/`, `/import-medic/`, `/tools/import-medic/`).

## v4.0.0 (A12-Infra)

- Inspect a delimited file's encoding and likely mojibake. Review ambiguous source bytes before converting to UTF-8 with a BOM. A passing result preserves decoded headers and cells, including leading-zero SKUs, and records SHA-256 custody. [Encoding inspector](docs/subsystems/csv-engine.md#utf-8-inspection-and-transcoding) · [CLI](docs/subsystems/cli-automation.md#transcode-utf8)
- Download starter CSVs for Shopify Products, Salla v1, Zid v1, and WooCommerce Products. Each uses the profile's expected headers and contains synthetic English and Arabic product text. ImportMedic checks the generated bytes with its local preflight. Confirm the active template in your store before import. [Starter CSV contract](docs/subsystems/platform-rules.md#store-csv-starters)
- Build a copyable POSIX or PowerShell command for supplier mapping, file merging, bank CSV preflight, sheet comparison, image alt-text audit, or encoding conversion. The browser prepares the command locally. Run it from an ImportMedic checkout. [Offline CLI recipes](docs/subsystems/cli-automation.md#offline-cli-recipe-builder)
- Add two static guides for CSV encoding and store starter templates. The build checks all 13 landing pages for zero client JavaScript and caps each of the three client entries at 74,000 gzip bytes on each supported mount. A later UI stage handles visual design, and the new guides become available on GitHub Pages after deployment. [Routes and release checks](docs/subsystems/commercial-and-seo.md#a12-visual-and-release-gates)

## v3.9.0 (A10-Infra)

- Compare two CSV or Excel files by an exact key. Review added, removed, changed, and unchanged rows, before and after values, and exact cent differences. Download a diff CSV and standalone offline HTML after the comparison passes. A duplicate key holds those downloads and leaves source evidence in the audit. [Spreadsheet diff](docs/subsystems/csv-engine.md#two-file-spreadsheet-diff) · [CLI](docs/subsystems/cli-automation.md#sheet-diff)
- Audit image alt text, image URLs, product identity, and SEO text in a product CSV. Review suggested English or Arabic descriptions for eligible blanks, then keep the checked UTF-8 BOM update, rollback, and JSON audit together. Store import compatibility depends on the source format and configured column support. [Image and SEO audit](docs/subsystems/platform-rules.md#bulk-image-alt-text-and-product-seo-audit) · [CLI](docs/subsystems/cli-automation.md#alt-text-audit)
- Extend the English, Arabic, and Simplified Chinese workbench labels for the merger, QuickBooks bank preflight, spreadsheet diff, and image audit. Add static English guides for comparing Excel or CSV files and auditing Shopify image alt text. Visual design and publication follow in separate stages. [Workbench and guide routes](docs/subsystems/web-ui-seo.md#a10-workbench-tools)

## v3.8.0 (A8-Infra)

- Merge 2–10 CSV files or selected visible Excel worksheets. Choose all columns or only shared columns. Compare exact SKU text, including leading zeros, review duplicate decisions, and optionally add `_source_file`. Passing runs produce a BOM CSV and retain audit and SHA-256 custody evidence. [Merger](docs/subsystems/csv-engine.md#multi-file-merge) · [CLI](docs/subsystems/cli-automation.md#merge-files)
- Prepare three- or four-column bank transaction CSVs for QuickBooks Online. Confirm ambiguous dates or source Credit / Debit directions, review duplicate transactions, and download checked parts within the bank upload size and row guidance. Journal entries use QuickBooks' separate import setup. [Bank CSV preflight](docs/subsystems/platform-rules.md#quickbooks-online-bank-csv-preflight) · [CLI](docs/subsystems/cli-automation.md#qbo-preflight)
- Save named supplier mapping and pricing presets in the browser and share validated JSON settings without including source files. Choose and apply a preset explicitly for the current sheet. [Supplier presets](docs/subsystems/supplier-mapper.md#saved-local-presets)
- Add English entry pages for merging Excel or CSV files and preparing a QuickBooks Online bank CSV. The build prerenders 22 route documents, including nine landing pages with no client JavaScript entry. [Route index](docs/subsystems/commercial-and-seo.md#static-routes-and-indexing)

## v3.7.0 (A6-Infra)

- Run Salla / Zid catalog preflight in a local Web Worker. Follow parsing progress by record count and cancel a run. Browsers without a working Worker can run the same checks locally on the main thread. [Catalog preflight](docs/subsystems/mena-catalog-preflight.md)
- Repair supported findings in the catalog review. Enter a missing price yourself, confirm currency text removal, or review an offered SKU or image separator correction. Undo or redo edits, then review the exact before and after values in the audit. Passing runs with edits can download the original CSV and checked catalog parts. The offline CLI offers the same strict checks with `repair-cli --mode apply-patches`. [Inline repair](docs/subsystems/mena-catalog-preflight.md#inline-repair) · [CLI contract](docs/subsystems/cli-automation.md#apply-patches)
- Switch between English, Arabic, and Simplified Chinese in the workbench. Arabic switches the document to right-to-left. The seven search landing pages are served as static HTML with ordinary links to the tools. [Workbench and routes](docs/subsystems/web-ui-seo.md)

## v3.6.0 (A4-Infra)

- Prepare a local catalog CSV for Salla, Zid, or Shopify Products from a supplier sheet. Review Chinese, Arabic, or English header matches, duplicate SKU and title findings, and vendor tag cleanup before export. The ten-row synthetic 1688 sample includes SKU `00881`.
- Convert supplier costs to retail prices with a manually entered rate, a markup multiplier or target margin, and optional price rounding. Run the same mapper offline with `repair-cli --mode supplier-map`. Completed runs keep an audit, and blocking findings withhold the catalog CSV. [Supplier mapper contract](docs/subsystems/supplier-mapper.md)
- Add a CSV viewer and validator entry page and English and Arabic supplier mapping pages. The build emits 20 route documents and includes nine in the sitemap. Visual design and publication follow in separate stages. [Routes and indexing](docs/subsystems/commercial-and-seo.md#static-routes-and-indexing)

## v3.5.0 (A1-Infra)

- Load low-frequency workbenches, spreadsheet parsing, and report code on demand. The production build checks the initial JavaScript budget of under 260,000 bytes raw and under 82,000 bytes gzip.
- Add English and Arabic entry pages for Salla / Zid catalog preflight and Shopify / WooCommerce CSV repair. The static build emits 17 pages and indexes six. The demo actions open the existing local workflows with bundled samples.
- Add local before-and-after diagnostic summaries for single-file repair and Salla / Zid preflight. The JSON and offline HTML carry finding counts, verified untouched rows, and the source of any network evidence supplied to the report.
- Add owner-editable Free, Pro, and Done-For-You tier definitions. Pro pricing, checkout, and contact values start unconfigured. Visual presentation and public release of these routes are separate stages. [Commercial configuration and SEO contract](docs/subsystems/commercial-and-seo.md)

## v3.4.0 (M34)

- Choose **Build Warehouse Pick List** or open **Inventory Sync > Warehouse Pick List** in Price Update Studio. Combine one to three local order CSVs from Shopify, WooCommerce, Amazon, or Salla with optional warehouse stock. Each input uses an explicit channel and a nonblank order ID on every row.
- Review exact demand by SKU and channel. Duplicate order items, conflicting bin assignments, and invalid inputs hold the batch. Stock shortages also hold by default. With explicit partial picking, all demand and source lines for each short SKU stay in the shortage review, and only fully covered SKUs enter the pick list.
- Download the available CSVs, a SHA-256 audit, and a branded offline print sheet. The print sheet identifies any rows outside its page limit. Keep the complete pick CSV as the picking record.
- Run the same workflow locally with `repair-cli --mode order-picklist`. A hold exits `2` and retains diagnostics and file custody while withholding the pick CSV and HTML. [Warehouse pick list workflow](docs/subsystems/order-picklist.md)

## v3.3.0 (M33)

- Choose **Check Salla / Zid CSV** to check a catalog locally against the `salla-v1` or `zid-v1` profile. Try the 10-row sample to see why findings need attention and which healthy rows remain unchanged. Each row finding identifies its file, physical line, SKU, and available variant.
- A browser run that passes local checks can download UTF-8 CSV parts with a BOM, repeated headers, and a default limit below 5 MB per part. A red blocker holds all catalog CSVs. Yellow findings require review before browser export, and the local CLI can explicitly scope a run to passing rows.
- Add a previous CSV to compare verified prices by exact SKU, variant, and currency. Review the offline price check card alongside the Store CSV, Product Page, Promo Caption, and Video Subtitles. Available files include an audit with SHA-256 fingerprints and a scoped price rollback where eligible.
- Run the preflight in a local checkout with `repair-cli --mode mena-preflight`. Confirm your store's active template and column mapping before the manual import. [Salla and Zid preflight contract](docs/subsystems/mena-catalog-preflight.md)

## v3.2.0 (M32)

- Open **Inventory Sync > Lead-Time & Safety Stock** in Price Update Studio. Combine a sales velocity CSV with a supplier lead-time CSV or XLSX to calculate reorder points, target stock, days of cover, and stockout risk using exact sales ratios.
- Download replenishment thresholds for **Reorder PO Pack**, a SHA-256 audit, and a branded offline Replenishment Forecast Plan. The audit records whether available stock was supplied or assumed and identifies the source lines behind a hold.
- Run the same calculation locally with `repair-cli --mode reorder-forecast`. Exit `2` keeps the audit and custody manifest for review.

## v3.1.0 (M31)

- **What do you need to do?** groups 17 workflows by goal on the Accounting Workbench and Price Update Studio. Pick a task to open its workflow and try a built-in demo or download a starter CSV with example columns.
- The three steps guide you from adding files through reviewing changes to downloading the available results. Blocking issues explain what needs review and keep unsafe downloads unavailable.
- Static builds support a subpath via `VITE_BASE`. The GitHub Pages workflow builds the app for `/import-medic/` and is included in the public source export.
- Seeded tests check workflow destinations, starter CSV round trips, and the guided step state.

## v3.0.0 (M30)

- Open **VAT & Invoice Sequence Auditor** in the home Accounting Workbench to check an invoice ledger against a selected VAT/GST rate schedule. Review missing invoice numbers, duplicates, and date inversions within each observed prefix series.
- Check invoice and credit-note signs, exact net-plus-tax arithmetic, and signed half-even rounding at the scheduled rate. Review totals separately by currency, jurisdiction, and tax code. Gap allowance and a one-cent tax tolerance require explicit opt-in and remain visible in the audit.
- Download the filing summary CSV, verified register CSV, audit JSON, and branded offline pre-filing sign-off from a passing run. Run the same checks with `repair-cli --mode vat-audit`. A hold keeps the audit available. The CLI returns exit `2` and also keeps the custody manifest.

## v2.9.0 (M29)

- Open **RMA Returns Reconciler** in the Accounting Workbench to compare original orders and warehouse inspections with an optional refund payout CSV. Review gross refunds, restocking fees, and net refunds by currency. The reconciler checks cumulative gross refunds against the original order payment in exact cents.
- Review resellable stock increments and a separate damaged and quarantined ledger. A passing run offers three review CSVs, a SHA-256 audit, and branded offline RMA sign-off. A hold keeps the audit and withholds the CSVs and HTML.
- Run the same checks with `repair-cli --mode rma-reconcile`. A held batch returns exit `2` and keeps the audit and custody manifest.

## v2.8.0 (M28)

- Open **Inventory Sync > Stock Transfer** in Price Update Studio to plan moves across two to eight Shopify locations. Use an **All states** export and optional per-SKU and location rules for safety reserve, target, case-pack size, and minimum transfer. Review the proposed lanes and remaining deficits before moving stock.
- Download the pick list, printable branded offline slip, and the guarded Shopify on-hand update and matched rollback. The audit records SHA-256 fingerprints and exact per-SKU conservation across the uploaded snapshot. Local rollback replay checks restoration of the original on-hand cell text. Shopify can accept or reject rows individually at import.
- Run `repair-cli --mode stock-transfer` to build the same plan locally. A held run returns exit `2` and keeps the audit and custody manifest with source diagnostics.

## v2.7.0 (M27)

- Open **Inventory Sync > Landed Cost Calculator** in Price Update Studio to allocate freight, insurance, and other shipment charges from a local CSV or XLSX invoice. Choose value, weight, CBM, or units and enter the shipment's rates and duty estimate basis.
- Review exact cent totals for each shared charge, per-SKU duty estimates, and the landed total. Download the landed-cost CSV, an audit with SHA-256 fingerprints, and a branded offline breakdown. Use the same CSV as a supplier cost input for Price Diff or with a catalog in Wholesale B2B Line-Sheet.
- Run `repair-cli --mode landed-cost` for the same calculation locally. A held run returns exit `2` and retains the audit and custody manifest with source diagnostics. Added seeded coverage for all four allocation methods, cent conservation, invalid dimensions, and safe report output.

## v2.6.0 (M26)

- Open **Payout vs Bank Reconciler** in the Accounting Workbench to compare one row per completed platform payout with bank deposits. Match in exact cents, in the same currency, on or after the payout date. Choose an inclusive window of 0 to 10 calendar days, with 5 days as the default.
- Review missing deposits, small amount differences, and all physical lines in each connected group of competing exact matches. References remain visible for review. Totals reconcile separately for each currency and source.
- Download the individually proven pairs and exception queue as review CSVs, a SHA-256 audit, and a branded offline Month-End Payout Reconciliation Sign-Off. Run the same checks with `repair-cli --mode reconcile-payouts`. Exit `2` keeps all review files and the custody manifest available.

## v2.5.0 (M25)

- Open **Verify Update / Rollback CSV > Catalog & Barcode Hygiene** to audit a Shopify, WooCommerce, or legacy BigCommerce catalog CSV. Add a second catalog to find collisions across both files. Review source lines, conflicting SKUs, and the supplied and expected digits for GS1 checksum failures.
- Review optional SKU trimming and removal of allowlisted zero-width characters. A blocking finding withholds the cleaned catalogs and their rollback files. The issues CSV, JSON audit, and branded offline report remain available. Each available rollback contains the exact original CSV bytes.
- Use `repair-cli --mode catalog-hygiene` to run the checks locally and record file hashes in the custody manifest. Exit `2` leaves the diagnostics available for review.

## v2.4.0 (M24)

- Open **Sale Campaign Pack > Wholesale B2B Line-Sheet** to configure up to five tiers from a Shopify, WooCommerce, or legacy BigCommerce catalog. Calculate percent-off-retail or cost-plus prices and review cost, gross-margin, MAP, and tier-order checks before sharing the sheet.
- Download a buyer price matrix, a printable offline line sheet, and a selected-tier catalog CSV for an existing Shopify B2B catalog. Keep the separate margin audit and internal matrix within the agency or merchant team. Review the destination catalog and SKU mapping in Shopify before importing.
- Run the same checks with `repair-cli --mode wholesale-sheet`. A hold returns exit `2`, keeps the audit and custody manifest, and withholds price sheets. The seeded suite covers tier rounding and order, price floors, buyer fields, and escaped HTML.

## v2.3.0 (M23)

- Open **Auto-Categorize Rules** in the home workbench to apply reusable local rule packs to transaction CSVs. Match literal payee or description text, transaction direction, and optional amount bounds to assign account and tax codes. Review unmatched transactions and hold batches with conflicting rules or unmatched amounts above a configured threshold.
- Split inclusive gross into signed net and tax amounts that add back to gross to the cent. Download a categorized transaction CSV, an account summary grouped by currency, an audit with SHA-256 fingerprints, and a branded offline Bookkeeper Categorization Sign-Off. Held runs retain the audit.
- Run the same calculation with `repair-cli --mode categorize` using a saved rule pack. Seeded tests cover cent conservation, rule pack roundtrips, and conflict holds.

## v2.2.0 (M22)

- Open **Inventory Sync > Reorder PO Pack** in Price Update Studio to plan replenishment for a selected location using one to three supplier CSV or XLSX catalogs. The reorder point is inclusive. Order quantities meet each supplier's minimum order quantity and case-pack multiple, and supplier comparison uses the exact extended subtotal after that rounding.
- Download supplier-specific purchase order CSVs, a consolidated summary CSV, a SHA-256 audit, and a printable offline HTML pack with Workspace Profile branding. A held plan keeps the source diagnostics and withholds the order files.
- Run the same planner locally with `repair-cli --mode purchase-order`. Use exit `2` to hold the batch and inspect the audit and custody manifest. The planner adds seeded fuzz coverage for case-pack and MOQ ceilings, exact cent totals, location isolation, and supplier ties and invalid costs.

## v2.1.0 (M21)

- Choose **Amazon Seller Central** in Price Update Studio to compare a legacy Price & Quantity TSV or CSV with a proposed change file. Review price limits and original source lines before downloading the matched, same-delimiter files. In Verify Before Import, check each scoped change and replay the actual rollback against its matching update.
- The accounting workbench checks `Net/subtotal + Tax == Gross` with exact integer arithmetic when the source supplies the relevant amounts. It also flags repeated transaction keys with the original physical line pairs. A mismatch or unresolved duplicate holds the repaired CSV and retains the evidence in the workbench, JSON audit, and offline Bookkeeper Sign-Off.
- The existing local CLI `price-diff` and `verify` modes accept `--platform amazon`. The single-file `repair` mode carries the same tax and duplicate evidence into its batch reports.

## v2.0.0 (M20)

- Open **Multi-Period Cost Creep (2–6 sheets)** inside **Supplier Delta** to compare chronological supplier CSV or XLSX pricebooks. Review cumulative cost increases, consecutive hikes, and changes in SKU availability. Add a store retail CSV to compare gross margins where the costs and retail are in the same known currency.
- Download a cost history CSV, a SHA-256 audit, and a branded Vendor Negotiation Brief with offline SVG trends. The CSV is a supplier review report. Held runs preserve source diagnostics in the audit and withhold the CSV and brief.
- Run the same comparison with `repair-cli --mode cost-creep`, the eighth explicit CLI mode. The batch manifest fingerprints each original file and each emitted result.
- Add deterministic fuzz coverage for exact cumulative arithmetic, missing observations, unsafe duplicate SKUs, and hostile report text.

## v1.9.0 (M19)

- Open **Inventory Sync** in Price Update Studio to compare a Shopify **All states** inventory CSV with one to three supplier stock sheets. Select an exact location and apply a safety reserve, a low-stock zero-out threshold, and an optional cap.
- Preview on-hand changes and withheld units. Review conflicting quantities, invalid values, and large drops before downloading a location-scoped update and matched rollback. Both files carry the expected current quantity for Shopify's import validation. The JSON audit and offline Inventory Sign-Off record the local comparison and file fingerprints.
- Run the same inventory comparison locally with `repair-cli --mode inventory-sync`. A held run returns exit `2` and retains the diagnostic files and custody manifest while withholding both native CSVs.

## v1.8.0 (M18)

- Run local repair, price comparison, candidate verification, sale campaigns, supplier deltas, and catalog migration with `repair-cli --mode` from the source checkout. Use `--out-dir` for the batch's available CSVs, JSON audits or verification reports, and offline sign-offs.
- Use exit codes to gate the next step in a batch. Unsafe explicit runs return `2`, preserve diagnostics, and withhold CSVs. The custody manifest records the SHA-256 of each original input and emitted result. Existing `--platform` invocations keep their single-file output and audit behavior.
- Copy a local CLI command from the workbench and use a saved supplier recipe with the current batch's files and confirmations.
- Add seeded CLI fuzz cases for parity with the core engines, unsafe-input holds, and rejection of unsafe output names and paths.

## v1.7.0 (M17)

- Attach an optional **Bundle BOM sheet** to **Build Update** for Shopify, WooCommerce, or legacy BigCommerce. Recalculate kit costs from supplier and baseline component costs, apply the confirmed retail rule, and review the projected margin and cost breakdown for nested kits up to five levels deep.
- Hold both native files for unsafe BOM inputs such as circular references, unpriced components, invalid quantities, or excessive nesting. Keep the original BOM fingerprint and the affected source lines with the JSON audit and offline Client Sign-Off.
- Add seeded fuzz coverage for nested cost rollups, invalid dependency graphs, and matched native update and rollback replay on all three platforms.

## v1.6.0 (M16)

- Set an agency name and accent for the offline Client, Campaign, Supplier Delta, Migration, and Bookkeeper Sign-Off reports. Add a client name and contact note if needed. Save the branding in a Workspace Profile JSON and load it in either workbench.
- Open **Interactive Margin What-If** in **Build Update** to compare the current rule with markup, rounding, and FX scenarios. Review the price and margin impact, then apply an eligible scenario to the batch and review the verified native CSV pair.
- Add seeded fuzz coverage for hostile branding text across all five offline reports, Workspace Profile compatibility, and exact agreement between scenario results and the native pricing replay.

## v1.5.0 (M15)

- Choose **Xero Bank CSV** or **FreshBooks CSV** in the local repair workbench. Prepare a Xero bank statement CSV or a FreshBooks expense CSV with explicit field mapping and a single currency. Resolve ambiguous source dates before export.
- Check a source running balance in QuickBooks and Xero bank repairs. The verifier follows the statement's date order and compares adjacent transactions in exact minor units. A discrepancy as small as one cent on a USD statement holds the CSV and reports the physical source line, expected and actual balances, and signed difference.
- Review the current balance check in the workbench, JSON audit, and offline Bookkeeper Sign-Off. Held CSVs retain the source fingerprint and review evidence. The repaired CSV fingerprint is included when a verified export is available.

## v1.4.0 (M14)

- Open **Migrate Catalog** in the price workbench to convert a supported catalog CSV in any of the six directions between Shopify, WooCommerce, and BigCommerce. Review exact SKU text, parent and variant grouping, and the conversion between Shopify compare-at prices and regular and sale prices.
- Inspect the field mapping, unmapped source columns, and physical source lines for issues. Download a target creation CSV after local re-parse and parity checks, plus a JSON audit and offline Migration Sign-Off with SHA-256 fingerprints.
- Prepare WooCommerce creation CSVs with blank IDs for the destination store to assign. Use modern BigCommerce `Product` and `Variant` rows to carry separate regular and sale prices for individual variants. The store import is a separate manual step.

## v1.3.0 (M13)

- Choose a visible Excel worksheet in each supplier slot. Each workbook initially uses its first visible worksheet. An explicit selection can be saved by exact name in a v6 supplier recipe and recorded in the audit and Client Sign-Off HTML. Recipes v1–v5 remain loadable.
- Compare previous and new supplier pricebooks in **Supplier Delta**. Map SKU and cost or price, review hikes, drops, additions and removals, and resolve invalid cells or duplicate SKUs before issuing a delta CSV or offline sign-off.
- Download a Supplier Delta audit with SHA-256 fingerprints of the original inputs and available deliverables. The offline sign-off includes filterable top cost hikes and fingerprints for the inputs and CSV.

## v1.2.0 (M12)

- Open **Sale Campaign Pack** in the price workbench and use one catalog CSV to preview a percentage or fixed-amount discount. Scope the campaign by SKU, review optional cost warnings, and resolve or skip any row whose final rounded price falls below the minimum retail floor.
- Download a matched Promo Launch and Promo End Revert pair with a JSON audit and an offline Campaign Sign-Off report. Shopify preserves the original product groups and updates base prices and compare-at prices. WooCommerce and eligible legacy BigCommerce rows carry a sale price while preserving regular prices. Legacy BigCommerce campaigns require a numeric original sale price that the revert can restore.
- Check the actual launch and revert bytes, SHA-256 fingerprints, and recovery of the uploaded catalog in **Verify Update / Rollback CSV**. Schedule and perform both store imports manually.

## v1.1.0 (M11)

- Choose a single Shopify Markets price column from a product export. Use the existing pricing formulas, cost brackets, rounding, and a confirmed manual FX rate to calculate prices in the target market currency. The paired files carry the target market price, its compare-at column when enabled, and the original Shopify identity and variant group fields.
- Review pricing and tracked stock changes for existing products in BigCommerce's legacy Bulk Edit format. Product pricing uses `Price` and optional `Sale Price`. Legacy SKU rows can carry eligible stock changes under their original identities. Keep the paired CSVs with their audits, SHA-256 fingerprints, and offline Client Sign-Off report.
- Inspect a Shopify Markets or BigCommerce candidate using **Verify Update / Rollback CSV**. Use the actual matched pair to replay recovery of the uploaded snapshot. Try the BigCommerce workflow with the labeled synthetic demo.

## v1.0.0 (M10)

- Check a Shopify or WooCommerce update or rollback CSV against an original catalog export. Verify Before Import computes SHA-256 for both files, reports exact price and stock cell changes, and flags unsafe columns, SKU or identity changes, and invalid product groups.
- Verify either file from the current workbench batch with **Load last generated pair**. The matched rollback can be replayed after its update to verify exact recovery of the uploaded catalog data. With only a baseline and a candidate, the inspector reports agreement for the scoped rows and fields in that candidate.
- Open the keyboard shortcuts dialog with `?` or its button, and return focus with `Escape`. Use `/` to reach available workbench search. Turn off single-character shortcuts from the dialog.
- Typecheck the public source export from its own directory in CI. The update builder remains the default on the existing price workbench URL.

## v0.9.0 (M9)

- Compare SHA-256 fingerprints for the original catalog and supplier files and the verified update and rollback CSVs. The single-file repair shows fingerprints for the source and available repaired CSV. JSON audits and the standalone Client and Bookkeeper Sign-Off reports carry the corresponding checksums.
- Hold Stripe and PayPal exports when Gross, Fee, and Net do not reconcile in exact cents. Review the stated amounts and expected Net on the original source line, including refund and reversal cases.
- Hold single-currency QuickBooks bank CSVs when multiple explicit currencies are present. Review counts and physical source lines by currency in the repair workbench and Bookkeeper Sign-Off report.

## v0.8.0 (M8)

- Review price movement, gross margins where landed cost is available, and mapped inventory changes for Shopify and WooCommerce batches. Filter the diff to zero- or negative-margin SKUs and include the batch summary in the offline Client Sign-Off HTML.
- Download printable Bookkeeper Sign-Off HTML from the single-file repair workbench. It records automatic fixes, manual edits, flagged and excluded source lines, and transaction amounts grouped by confirmed currency.
- Keep tracked production modules with names such as `local-settings.ts` in the public source export. Internal research, tasks, and scratch files remain outside the public export.

## v0.7.0 (M7)

- Set two to six wholesale cost brackets with separate markups. Each finite upper limit includes the exact store-currency cost after manual FX. The matched bracket appears in the comparison, audits, and Client Sign-Off HTML. Version 5 supplier recipes save tiered rules, and versions 1–4 still load.
- Switch the price update workbench to WooCommerce to compare an existing product export with supplier prices and optional stock. Download a scoped update and its matched rollback after local replay. Both preserve the original product IDs and variation relationships.
- Save and load store defaults as a workspace profile JSON file. A workspace profile carries the store name, platform, currency, price guardrails, and default brackets between sessions.
- Show signed price changes with up to two decimal places in the diff while keeping six-place audit values. Keep the desktop Review column usable when supplier and quantity columns are visible.

## v0.6.0 (M6)

- Compare one Shopify product export with up to three local CSV or XLSX supplier sheets. Conflicting offers require a decision, with the selected supplier and the competing source rows recorded for review.
- Opt into inventory quantity changes for single-location Shopify stores. Invalid quantities and large stock drops require review. Both native files carry quantity only when mapped, and the matched rollback restores original price and quantity cells in the local replay.
- Save optional quantity mapping and supplier conflict settings in v4 recipes. Versions 1–3 still load.
- Download a standalone Client Sign-Off HTML report for offline review of the comparison, including supplier provenance and inventory changes.

## v0.5.0 (M5)

- Added manual currency conversion before the retail formula and rounding. The audit records the entered rate, and v3 recipes require rate confirmation on each batch.
- Added optional automatic compare-at pricing. Mapped or generated compare-at prices must exceed the final variant price before export.
- Added a source snapshot export for the public repository.

## v0.4.0 (M4)

- Added multipliers with optional fixed fees, percentage markups, target margins, rounding, and minimum retail prices using exact decimal arithmetic.
- Added paired Shopify update and rollback CSVs with local readback against the original baseline. Version 2 recipes save the pricing rule.

## v0.3.0 (M3)

- Added reusable JSON supplier recipes and local workers with progress and cancellation. The browser suite verified a synthetic 20,000-variant batch.
- Added optional spreadsheet formula protection with audit entries and preserved signed decimal values.

## v0.2.0 (M2)

- Added Shopify baseline comparison against supplier CSV or XLSX, scoped price updates, and CSV and JSON diff audits.
- Added duplicate-key and price-change review, inline overrides, and explicit skips.

## v0.1.0 (M1)

- Added browser-local CSV repair for Shopify Products, QuickBooks Online Bank, and Stripe or PayPal, with before-and-after review, manual corrections, and downloadable audits.
