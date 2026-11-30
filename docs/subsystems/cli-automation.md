# Local Automation CLI

Run the CLI from an ImportMedic source checkout with the locked dependencies installed. Use Node.js 24 with its bundled npm. Check `node --version` and `npm --version`. On Windows, if an older global npm appears first on `PATH`, use the `npm.cmd` next to the Node.js 24 installation's `node.exe`.

```sh
npm ci --ignore-scripts --cache .vite/npm-cache
npm run --silent repair-cli -- --mode repair --platform xero-bank fixtures/xero-bank/balance-verified.csv --out-dir ./batches/xero-demo
```

The [Node entry point](../../scripts/repair-cli.ts) reads local files and writes the batch outputs. The [CLI dispatcher](../../src/core/cli/) calls the same core engines as the browser. A run needs no browser, store credentials, or network connection. Installing the locked dependencies is a separate step.

## Run and check a batch

Every explicit mode needs `--mode <mode>` and `--out-dir <dir>`. Choose a new or empty output directory for each run. Use regular local paths without symlink or junction components, parent traversals, or network shares. Quote paths containing spaces. Run `npm run repair-cli -- --mode <mode> --help` to list the options for a mode.

| Exit | Meaning | Files |
| --- | --- | --- |
| `0` | The run completed and its output passed local checks. `verify` reports `PASS`. `mena-preflight` and `order-picklist` can return `partial` for a checked subset. A price diff, inventory sync, stock transfer, or image alt-text audit with no changes can pass without a native pair. | Available mode outputs and `custody-manifest.json` |
| `2` | The run completed with a hold, unsafe result, or reconciliation exceptions. `verify` reports `FAIL_UNSAFE`. | The manifest and mode-specific review files. Native import files are withheld on a hold. Payout reconciliation also leaves the individually proven pairs for review. |
| `1` | Usage, filesystem, or execution error. | Read stderr and treat the run as failed. A completed batch receipt is unavailable. |

A completed explicit batch with exit `0` or `2` writes one JSON line to stdout with `mode`, `status`, `exitCode`, and `outputs`, an array of the output filenames including the manifest. Use `npm run --silent repair-cli -- …` to suppress npm's script banner. `verify` uses `PASS` or `FAIL_UNSAFE`. The other modes use `ready` or `blocked`, with `partial` for scoped `mena-preflight` or `order-picklist` output and `no-changes` for a valid price diff, inventory sync, stock transfer, or image alt-text audit that leaves the applicable cells unchanged. A help invocation prints usage text.

Options ending in `-b64` accept canonical unpadded base64url of UTF-8 text. They can carry values with shell metacharacters. For example, use `node -p "Buffer.from('Q4 Prices').toString('base64url')"` to encode a worksheet name. For a single value, choose one spelling of the option.

## File custody

`custody-manifest.json` has `version: 1`, `mode`, `exitCode`, `inputs`, and `outputs`. Each file entry has `role`, `filename`, `byteLength`, and `sha256`. The input digest covers the original raw bytes, including an entire XLSX workbook even when only one worksheet is read. It also covers auxiliary files supplied to the run, such as recipes and a BOM. The output digest covers the exact bytes of each file emitted in the batch. The manifest lists filenames without local directory paths and omits its own digest. Held CSVs have no output entries or digests.

Use this unsigned manifest with a trusted copy of the original inputs and outputs to check byte equality. Authenticating who produced or approved the batch requires a separate signature or trusted record. The hashes cover file bytes. The mode audit explains options, field decisions, and local checks. Review that audit and use the store or accounting app for any actual import.

## repair

```sh
npm run --silent repair-cli -- --mode repair --platform xero-bank fixtures/xero-bank/balance-verified.csv --out-dir ./batches/xero-demo
```

Provide one positional CSV path and `--platform <shopify-products|quickbooks-bank|stripe-paypal|xero-bank|freshbooks-expenses>`.

| Flag | Value or use |
| --- | --- |
| `--date-order` | `auto`, `MDY`, or `DMY` |
| `--qbo-layout` | `3col` or `4col` |
| `--qbo-credit-debit` | `auto`, `bank`, or `intuit` |
| `--stripe-paypal-output` | `accounting` or `quickbooks-3col` |
| `--stripe-paypal-fee-convention` | `auto`, `deduction`, or `signed-movement` |
| `--exclude-paypal-memo` | Exclude PayPal rows without balance impact |
| `--formula-guard` | Guard spreadsheet formula-leading cells and recheck the resulting CSV |
| `--generated-at` | Pin the Bookkeeper Sign-Off time to an ISO 8601 UTC timestamp such as `2026-11-28T00:00:00.000Z` |

Output files are `repaired.csv`, `repair-audit.json`, and `bookkeeper-sign-off.html`. Unresolved review items hold `repaired.csv` and retain the audit and sign-off. [Repair engine and running-balance checks](csv-engine.md)

## price-diff

```sh
npm run --silent repair-cli -- --mode price-diff --platform shopify --baseline fixtures/shopify-price-diff/baseline-agency.csv --supplier fixtures/shopify-price-diff/supplier-precision.csv --out-dir ./batches/price-demo
```

Use `--platform <shopify|woocommerce|bigcommerce>`, `--baseline <csv>`, and one to three `--supplier <csv|xlsx>` flags in the intended source order. Supply the options for a slot immediately after its `--supplier`.

| Per-supplier flag | Value or use |
| --- | --- |
| `--sheet` or `--sheet-b64` | Exact visible XLSX worksheet name. An XLSX input requires a name here or in its bound recipe. |
| `--recipe` | Supplier Recipe JSON from the workbench. Use the recipe for this slot and verify the current headers and worksheet. |
| `--label` or `--label-b64` | Supplier display label |

| Batch flag | Value or use |
| --- | --- |
| `--confirm-mapping`, `--confirm-currency`, `--confirm-fx` | Confirm the current mappings, same-currency settings, or saved manual FX rate for the batch after review. A mapping with more than one plausible choice needs a recipe that identifies the exact columns. |
| `--confirm-mapping-supplier`, `--confirm-currency-supplier`, `--confirm-fx-supplier` | Confirm only the specified supplier. Give a one-based slot number from `1` to `3` and repeat the flag for multiple slots. |
| `--conflict-policy` | `block-conflicts`, `prefer-first`, `prefer-last`, `prefer-lowest`, or `prefer-highest`. Preference policies need `--confirm-conflict-policy` for the current batch. |
| `--resolutions-b64` | Base64url-encoded JSON for batch row decisions, keyed by one-based supplier slot and physical supplier CSV line or XLSX row |
| `--bom` | Optional bill-of-materials CSV for base-store kit costs |
| `--bom-pricing-supplier` | With `--bom`, one-based slot whose reviewed pricing rule applies to the kits |
| `--market` or `--market-b64` | Exact Shopify market name |
| `--store-label` or `--store-label-b64` | Display label for the offline sign-off |

For example, `{"1":{"3":{"skip":true}}}` applies a skip to physical line 3 of the first supplier file. Each row decision can include `skip` or `confirm` as a boolean and `price`, `compareAtPrice`, or `inventoryQty` as strings. Check the current row before applying a decision from a prior run.

Saved recipes carry supported settings and mappings. Check a carried FX rate, confirm the current inputs, and resolve any row or supplier conflicts for this batch. Output files are `price-update.csv`, `price-rollback.csv`, `price-audit.json`, and `client-sign-off.html`. Held runs retain diagnostic JSON and the review HTML when available. A valid batch with no changes can complete without the pair. [Price Diff rules, recipes, and BOM](shopify-price-diff.md)

### Amazon price diff

Give `--platform amazon`, `--baseline <csv|tsv|txt>`, and exactly one `--supplier <csv|tsv|txt>` for the proposed changes. The proposal uses the canonical `sku`, `price`, and `quantity` fields. The Amazon path applies the supplied price limits and exact SKU matching directly from the files. Supplier recipes and pricing formulas are for the other catalog platforms. [Amazon flat-file scope](amazon-price-diff.md)

```sh
npm run --silent repair-cli -- --mode price-diff --platform amazon --baseline fixtures/amazon/price-quantity.tsv --supplier fixtures/amazon/proposed.csv --out-dir ./batches/amazon-demo
npm run --silent repair-cli -- --mode verify --platform amazon --baseline fixtures/amazon/price-quantity.tsv --candidate ./batches/amazon-demo/amazon-rollback.tsv --matched-update ./batches/amazon-demo/amazon-update.tsv --out-dir ./batches/amazon-verify
```

Check `price-audit.json` and the custody manifest beside `amazon-update.tsv` and `amazon-rollback.tsv`. The native pair uses the baseline's comma or tab delimiter. A held batch exits `2` and writes the audit and manifest with original source lines. A verified rollback check writes `verify-report.json` and its own manifest. Use fresh output directories for each run.

## verify

Use `--platform <shopify|woocommerce|bigcommerce>`, `--baseline <csv>`, and `--candidate <csv>`. To check a rollback against the update it is meant to reverse, give the rollback as `--candidate` and the update as `--matched-update <csv>`. It writes `verify-report.json` with `PASS` or `FAIL_UNSAFE`, and the batch manifest. [Verify Before Import contract](shopify-price-diff.md#verify-before-import)

For `--platform amazon`, the same flags accept flat files using the baseline's tab or comma delimiter. [Amazon matched rollback example](#amazon-price-diff)

## promo

Use `--platform <shopify|woocommerce|bigcommerce>`, `--baseline <csv>`, `--discount-mode <percent-off|fixed-amount-off>`, `--discount-amount <decimal>`, and `--minimum-retail <decimal>`.

| Flag | Value or use |
| --- | --- |
| `--rounding` | `none`, `ending-99`, `ending-95`, or `nearest-whole` |
| `--preserve-higher-compare-at` | Retain a higher valid original Shopify compare-at value |
| `--sku-prefix` or `--sku-prefix-b64` | Limit the campaign to an exact SKU prefix |
| `--sku` or `--sku-b64` | Limit the campaign to exact SKU text. Repeat for multiple SKUs. Use the prefix or the SKU list. |
| `--handle` or `--handle-b64` | Limit by exact Shopify handle |
| `--tag` or `--tag-b64` | Limit by exact Shopify tag |
| `--skip-line` | Skip a selected physical baseline line. Repeat for multiple lines. |
| `--cost-check` | Check final prices against available cost evidence |
| `--cost-sheet` | Optional separate cost CSV or XLSX with one visible worksheet |
| `--store-label` or `--store-label-b64` | Store display label |

The platform name supplies the default output prefix. A store label supplies a normalized filename prefix. Output filenames are `<store>-promo-launch.csv`, `<store>-promo-revert.csv`, `<store>-promo-audit.json`, and `<store>-promo-sign-off.html`. A hold retains the JSON audit and manifest. [Sale Campaign Pack contract](promo-campaign.md)

## supplier-delta

Use `--previous <csv|xlsx>` and `--next <csv|xlsx>`. For each workbook supply its exact visible worksheet. The remaining options select the worksheet and columns for each side.

| Option | Previous | New |
| --- | --- | --- |
| Worksheet | `--previous-sheet`, `--previous-sheet-b64` | `--next-sheet`, `--next-sheet-b64` |
| SKU column | `--previous-sku-column`, `--previous-sku-column-b64` | `--next-sku-column`, `--next-sku-column-b64` |
| Cost column | `--previous-cost-column`, `--previous-cost-column-b64` | `--next-cost-column`, `--next-cost-column-b64` |
| Inventory column | `--previous-inventory-column`, `--previous-inventory-column-b64` | `--next-inventory-column`, `--next-inventory-column-b64` |

Each column flag accepts an exact case-sensitive header name or a one-based column number. For inventory only, `none` leaves that column unmapped. Use the `-b64` form for a literal header named `none` or a numeric header as well as for other encoded text. Ambiguous column matches and out-of-range positions hold the run. Choose a column or `none` when optional inventory mapping is ambiguous.

Output files are `supplier-delta-report.csv`, `supplier-delta-audit.json`, and `supplier-delta-sign-off.html`. A hold retains the JSON audit and manifest. The report CSV is for supplier review. To prepare a store update, run `price-diff` with a current catalog export. [Supplier Delta contract](supplier-delta.md)

## migrate

Provide one positional CSV path, `--source-platform <shopify|woocommerce|bigcommerce>`, and `--target-platform <shopify|woocommerce|bigcommerce>`. Choose distinct platforms. Output files are `migrated-<source>-to-<target>.csv`, `migration-audit.json`, and `migration-sign-off.html`. Review the source fields that need separate handling in the destination. A hold retains the audit, sign-off, and manifest. [Catalog migration contract](catalog-migrator.md)

## inventory-sync

```sh
npm run --silent repair-cli -- --mode inventory-sync --baseline fixtures/inventory-sync/synthetic-shopify-baseline.csv --supplier fixtures/inventory-sync/synthetic-supplier.csv --sku-column "Supplier SKU" --quantity-column Stock --target-location "Warehouse A" --reserve-units 2 --zero-out-threshold 2 --out-dir ./batches/inventory-demo
```

Give `--baseline <csv>` for the Shopify **All states** export and one to three `--supplier <csv|xlsx>` flags. Provide each slot's worksheet and mapping directly after its `--supplier`. Use the exact case-sensitive worksheet name for XLSX. Each column flag accepts an exact unique header or a one-based index. Use a `-b64` flag for a literal numeric header.

| Per-supplier flag | Value or use |
| --- | --- |
| `--sheet`, `--sheet-b64` | Exact visible worksheet for XLSX |
| `--sku-column`, `--sku-column-b64` | Supplier SKU column |
| `--quantity-column`, `--quantity-column-b64` | Supplier whole-unit stock column |

| Batch flag | Value or use |
| --- | --- |
| `--target-location`, `--target-location-b64` | Exact Shopify location name. Required when the source has multiple locations. |
| `--reserve-units` | Nonnegative whole units to withhold. Defaults to `0`. |
| `--zero-out-threshold` | Supplier stock at or below this whole-unit threshold becomes zero. Defaults to `0`. |
| `--max-cap` | Optional nonnegative whole-unit cap on the final quantity. |
| `--approve-large-drop` | Approve proposed cuts greater than 80% for the current batch after review. |

A ready run writes `inventory-update.csv`, `inventory-rollback.csv`, `inventory-audit.json`, `inventory-sign-off.html`, and `custody-manifest.json`. A `no-changes` run exits `0`. A `blocked` run exits `2`. Both retain the audit, sign-off, and manifest without the native CSVs. [Inventory matching, quantity rules, and Shopify validation](inventory-sync.md)

## cost-creep

```sh
npm run --silent repair-cli -- --mode cost-creep --period fixtures/cost-creep/q1.csv --period-label Q1 --period fixtures/cost-creep/q2.csv --period-label Q2 --period fixtures/cost-creep/q3.csv --period-label Q3 --period fixtures/cost-creep/q4.csv --period-label Q4 --baseline fixtures/cost-creep/store-retail.csv --out-dir ./batches/cost-creep-demo
```

Repeat `--period <csv|xlsx>` two to six times in oldest-to-newest order. After each path supply its `--period-label <label>` and any worksheet or column overrides for that slot. Labels must be unique. Column names are literal headers. Omitting a mapping uses the unique recognized suggestion when available.

| Flag | Value or use |
| --- | --- |
| `--period-label`, `--period-label-b64` | Label shown in the audit and brief |
| `--period-sheet`, `--period-sheet-b64` | Exact visible worksheet name for an XLSX period |
| `--period-sku-column`, `--period-sku-column-b64` | Supplier SKU column |
| `--period-cost-column`, `--period-cost-column-b64` | Supplier cost column |
| `--creep-threshold-percent` | Nonnegative decimal percent. Defaults to `10`. Threshold comparison uses the exact ratio. |
| `--currency` | Three-letter uppercase supplier cost currency declaration |
| `--baseline` | Optional store retail CSV |
| `--baseline-sku-column`, `--baseline-sku-column-b64` | Store baseline SKU column |
| `--baseline-retail-column`, `--baseline-retail-column-b64` | Store baseline retail price column |
| `--baseline-currency` | Three-letter uppercase store retail currency declaration |
| `--workspace-profile` | Optional Workspace Profile JSON for the Vendor Negotiation Brief branding |

Exit `0` writes `supplier-cost-creep.csv`, `supplier-cost-creep-audit.json`, `vendor-negotiation-brief.html`, and `custody-manifest.json`. Exit `2` writes the audit and manifest with source diagnostics. The receipt uses `period-1` through `period-6` for the supplied period slots and records the optional baseline and Workspace Profile when supplied. The history CSV is a supplier review report. [Cost-creep inputs, calculation, and reports](cost-creep.md)

## purchase-order

Give `--baseline <inventory.csv>` and one to three `--supplier <csv|xlsx>` flags in catalog order. Put the optional label and worksheet flags immediately after the supplier they describe.

| Flag | Value or use |
| --- | --- |
| `--supplier-label` or `--supplier-label-b64` | Catalog label. Labels must be unique and default to the filename stem. |
| `--sheet` or `--sheet-b64` | Exact visible worksheet for this XLSX supplier. |
| `--target-location` or `--target-location-b64` | Exact location name. Required when the snapshot lists multiple locations. |
| `--reorder-point`, `--target-stock` | Nonnegative whole-unit defaults where the corresponding inventory row values are blank. |
| `--supplier-policy` | `lowest-landed-cost` (default), `block-ties`, or `prefer-first`. The first two compare exact extended subtotals after quantity rounding and hold lowest-subtotal ties. The last uses catalog order. |
| `--po-reference` or `--po-reference-b64` | Reference for the order pack. |
| `--workspace-profile <profile.json>` | Apply Agency Sign-Off Branding from a saved Workspace Profile. |

Run these synthetic examples in distinct, fresh output directories.

```sh
npm run --silent repair-cli -- --mode purchase-order --baseline fixtures/purchase-order/store-inventory.csv --supplier fixtures/purchase-order/harbor-supply.csv --supplier-label "Harbor Supply" --supplier fixtures/purchase-order/metro-wholesale.csv --supplier-label "Metro Wholesale" --target-location East --po-reference DEMO-22 --out-dir ./batches/po-demo
npm run --silent repair-cli -- --mode purchase-order --baseline fixtures/purchase-order/store-inventory.csv --supplier fixtures/purchase-order/harbor-supply.csv --supplier-label "Harbor Supply" --supplier fixtures/purchase-order/invalid-offers.csv --supplier-label "Metro Wholesale" --target-location East --out-dir ./batches/po-hold
```

The first command exits `0`. East has 3 units of SKU `00123` available, exactly at its reorder point. Harbor Supply wins at 12 units × 2.00 = 24.00 USD. Metro Wholesale's 1.50 unit cost requires an order of 20 units for 30.00 USD. SKU `00007` goes to Metro Wholesale at 8 units × 3.25 = 26.00 USD. Check both supplier CSVs, the consolidated rows, and the audit's 20 units and 5000 cents. Open `purchase-order-pack.html` locally and check `DEMO-22` and both supplier groups. Hash the actual output bytes and compare with the audit and manifest.

The second command exits `2`. Check physical line 2 of `invalid-offers.csv` for the invalid case pack. The directory contains `po-audit.json` and `custody-manifest.json` only. [Reorder calculation and file custody](purchase-order.md)

## reorder-forecast

Give `--velocity <csv>` with the sales history, `--supplier-lead-time <csv|xlsx>` with the supplier schedule, and a fresh `--out-dir <dir>`. Include an available stock value on every velocity row for a forecast based on actual stock. If the stock column is absent, the forecast uses zero and records that assumption. This mode adds `availabilityBasis` to the stdout receipt with a value of `reported`, `assumed-zero`, or `null` when the stock basis could not be established.

| Flag | Value or use |
| --- | --- |
| `--sheet` or `--sheet-b64` | Exact visible worksheet name. Required for a supplier lead-time XLSX. |
| `--safety-buffer-days <integer>` | Default buffer where a supplier row leaves the field blank or omits the column. Starts at `7`. |
| `--target-cover-days <integer>` | Default target cover beyond lead time where a supplier row leaves the field blank or omits the column. Starts at `14`. |
| `--workspace-profile <json>` | Apply Agency Sign-Off Branding from a saved Workspace Profile. |

Run the forecast and feed its emitted thresholds into M22, then run a separate held case. Give each command a fresh output directory.

```sh
npm run --silent repair-cli -- --mode reorder-forecast --velocity fixtures/m32/sales-velocity.csv --supplier-lead-time fixtures/m32/supplier-lead-time.csv --out-dir ./batches/forecast-demo
npm run --silent repair-cli -- --mode purchase-order --baseline ./batches/forecast-demo/replenishment-thresholds.csv --supplier fixtures/m32/supplier-order-catalog.csv --target-location North --out-dir ./batches/forecast-po
npm run --silent repair-cli -- --mode reorder-forecast --velocity fixtures/m32/sales-velocity-hold.csv --supplier-lead-time fixtures/m32/supplier-lead-time.csv --out-dir ./batches/forecast-hold
```

In the example, North has 12 units of `00123` available against 42 units of lead-time demand, a reorder point of 56, and a target of 70. SKU `00124` is at its reorder point of 12. Both qualify for purchase-order planning, with raw deficits of 58 and 6 before the supplier's minimum order quantity and case-pack rules.

Exit `0` writes `replenishment-thresholds.csv`, `reorder-forecast-audit.json`, `replenishment-forecast-plan.html`, and `custody-manifest.json`. Check the audit and manifest against the input and output bytes. The held example has negative units sold on physical line 3 and a duplicate SKU/location key on lines 2 and 4 of the velocity CSV. Exit `2` retains the audit and custody manifest only. [Forecast inputs and calculation](reorder-forecast.md) · [Purchase order options](#purchase-order)

## categorize

Give one positional transaction CSV and a `--rules <rules.json>` rule pack. Use a fresh `--out-dir` for each batch.

| Flag | Value or use |
| --- | --- |
| `--rules <rules.json>` | Required version 1 rule pack. Rule order sets priority. |
| `--currency <ISO>` | Confirm the source's two-decimal currency when the input lacks a currency column. Plain amounts without a confirmed currency stay in a separate unspecified group. |
| `--credit-debit-convention` | Required only for split Debit and Credit columns. `bank` makes Debit negative. `intuit` makes Credit negative. |
| `--workspace-profile <profile.json>` | Apply saved Agency Sign-Off Branding in the offline HTML. |

```sh
npm run --silent repair-cli -- --mode categorize fixtures/m23/transactions.csv --rules fixtures/m23/rules.json --out-dir ./batches/categorize-demo
npm run --silent repair-cli -- --mode categorize fixtures/m23/transactions.csv --rules fixtures/m23/conflict-rules.json --out-dir ./batches/categorize-hold
```

The first command exits `0` and writes `categorized-transactions.csv`, `account-summary.csv`, `categorization-audit.json`, `bookkeeper-categorization-sign-off.html`, and `custody-manifest.json`. Check four categorized rows out of five. At physical lines 2 and 3, the synthetic 20% and 5% rules split gross −120.00 GBP and −105.00 AED into net −100.00 each and tax −20.00 GBP and −5.00 AED. The 12.00 GBP refund at line 4 splits into 10.00 net and 2.00 tax. Keep the currency totals separate.

The second command exits `2`. Check physical line 2 for the conflicting rule IDs `aws-uk` and `aws-overlap`. The directory contains only `categorization-audit.json` and `custody-manifest.json`. [Inputs, split arithmetic, and review files](categorization.md)

## wholesale-sheet

Give `--platform <shopify|woocommerce|bigcommerce>`, `--baseline <catalog.csv>`, and `--options <options.json>`. The options file sets the seller label, effective date, currency, tier definitions, exact existing Shopify catalog title, and selected Shopify tier. It can set a minimum gross margin and require MAP on every SKU.

| Flag | Value or use |
| --- | --- |
| `--cost-sheet <csv|xlsx>` | Additional cost, MAP, case pack, and MOQ values by SKU. |
| `--cost-sheet-tab` or `--cost-sheet-tab-b64` | Exact visible worksheet for the XLSX cost sheet. |
| `--workspace-profile <profile.json>` | Apply saved Agency Sign-Off Branding to the buyer HTML. |

Run these commands in distinct, fresh output directories.

```sh
npm run --silent repair-cli -- --mode wholesale-sheet --platform shopify --baseline fixtures/m24/wholesale-shopify.csv --options fixtures/m24/wholesale-options.json --cost-sheet fixtures/m24/wholesale-costs.csv --out-dir ./batches/wholesale-demo
npm run --silent repair-cli -- --mode wholesale-sheet --platform shopify --baseline fixtures/m24/wholesale-shopify.csv --options fixtures/m24/wholesale-options.json --cost-sheet fixtures/m24/wholesale-map-hold.csv --out-dir ./batches/wholesale-hold
```

The first command exits `0`. Check SKU `00007` for Bronze, Silver, and Gold unit prices of `39.96`, `34.97`, and `29.97` USD and minimum order quantities of `12`, `54`, and `102`. The Shopify CSV addresses `Northstar Wholesale Silver` and carries the Silver price `34.97` and quantity fields `6` and `54` for this SKU. Review the buyer files against the public field list. Compare the catalog, cost sheet, and four export hashes against the internal audit. Check the CLI manifest for every file, including the exact options JSON and audit hashes.

The second command exits `2`. The `35.00` MAP for `00007` holds Silver and Gold. Check the physical line 2 evidence and confirm the directory contains only `wholesale-margin-audit.json` and `custody-manifest.json`. [Tier rules, buyer fields, and Shopify review](wholesale-pricelist.md)

## catalog-hygiene

Give `--platform <shopify|woocommerce|bigcommerce>` and `--source <catalog.csv>`. For BigCommerce, supply a legacy Bulk Edit product CSV. Use a fresh `--out-dir` for each run.

| Flag | Value or use |
| --- | --- |
| `--second <catalog.csv>` | Optional second native catalog to include in the same collision check |
| `--second-platform <shopify|woocommerce|bigcommerce>` | Platform for `--second`. Defaults to the primary platform. This flag requires a second catalog. |
| `--trim-skus` | Trim outer SKU whitespace where the projected SKU remains safe |
| `--strip-zero-width` | Remove allowlisted U+200B and U+FEFF from eligible identifiers |
| `--workspace-profile <profile.json>` | Apply saved Agency Sign-Off Branding in the offline HTML |

```sh
npm run --silent repair-cli -- --mode catalog-hygiene --platform shopify --source fixtures/m25/shopify-ready.csv --trim-skus --strip-zero-width --out-dir ./batches/hygiene-demo
npm run --silent repair-cli -- --mode catalog-hygiene --platform shopify --source fixtures/m25/shopify-hold.csv --out-dir ./batches/hygiene-hold
npm run --silent repair-cli -- --mode catalog-hygiene --platform shopify --source fixtures/m25/shopify-ready.csv --second fixtures/m25/woocommerce-second.csv --second-platform woocommerce --trim-skus --strip-zero-width --out-dir ./batches/hygiene-cross-file
```

The first command exits `0`. In source 1's cleaned CSV, compare line 2's SKU `AURORA-01` and UPC-A `012345678905` with the source. Verify the source 1 rollback is byte-identical to the original CSV. The second command exits `2`. Line 2 carries `4006381333932`, with supplied check digit `2` and expected `1`. Compare the case-variant SKU at lines 2 and 5 and the barcode collision at lines 5 and 6. The third command exits `2`. Review the SKU collision at physical line 2 in each input.

Each completed run writes `catalog-hygiene-issues.csv`, `catalog-hygiene-audit.json`, `catalog-hygiene-report.html`, and `custody-manifest.json`. Ready runs add `catalog-hygiene-source-<N>-cleaned.csv` and `catalog-hygiene-source-<N>-rollback.csv` for the available sources. On exit `2`, confirm that both kinds of native catalog files are withheld for every source. Check the manifest's input roles `source`, `second` and `workspace-profile` for the files supplied, its diagnostic roles `issues-csv`, `audit-json`, and `report-html`, and its ready output roles `source-<N>-cleaned-csv` and `source-<N>-rollback-csv`. [Catalog checks and file contract](catalog-hygiene.md)

## reconcile-payouts

Supply `--payouts <csv>` as the prepared payout summary and `--bank <csv>` as the signed bank statement. Both paths and `--out-dir <dir>` are required.

| Flag | Use |
| --- | --- |
| `--max-lag-days <0–10>` | Latest allowed bank date in calendar days after the payout date, inclusive. Defaults to `5`. Both dates may be the same day. |
| `--payout-currency <CODE>` | Actual currency of the whole payout file, when it has no currency header. |
| `--bank-currency <CODE>` | Actual currency of the whole bank file, when it has no currency header. |
| `--workspace-profile <json>` | Optional saved Workspace Profile for offline sign-off branding. |

```sh
npm run --silent repair-cli -- --mode reconcile-payouts --payouts fixtures/m26/shopify-payouts.csv --bank fixtures/m26/bank-matched.csv --max-lag-days 5 --out-dir ./batches/payout-demo
npm run --silent repair-cli -- --mode reconcile-payouts --payouts fixtures/m26/shopify-payouts.csv --bank fixtures/m26/bank-fee.csv --out-dir ./batches/payout-review
```

The first command exits `0` with three exact pairs totaling `207.55 USD` and `210.00 EUR`. The second exits `2`. Compare the first USD payout with the bank's one-cent-short deposit in `payout-exceptions.csv`. The other independently proven pairs remain in the pairs CSV. Repeat with `bank-missing.csv` and `bank-ambiguous.csv`, using a separate output directory for each run, to check the missing deposit and tied candidate lines.

Both exit codes retain `payout-reconciled-pairs.csv`, `payout-exceptions.csv`, `payout-reconciliation-audit.json`, `payout-reconciliation-sign-off.html`, and `custody-manifest.json`. The pairs CSV can contain only the header when no pair is provable. The two CSVs are review files. Compare the original input and emitted artifact hashes before resaving. [Payout inputs, matching rules, and output contract](payout-reconciliation.md)

## landed-cost

Supply `--invoice <csv|xlsx>`, `--out-dir <dir>`, and the following shipment settings. Enter each shared charge as a nonnegative integer number of target-currency cents, including `0` for any unused required charge.

| Flag | Use |
| --- | --- |
| `--currency <CODE>` | Required target currency for allocations and charges. |
| `--source-currency <CODE>` | FOB invoice currency. Defaults to the target currency. |
| `--fx-rate <decimal>` | Required when source and target currencies differ. Give a positive rate in target currency per invoice-currency unit. |
| `--invoice-sheet`, `--invoice-sheet-b64` | Select the exact visible worksheet when the invoice workbook has more than one. |
| `--method <by-value\|by-weight\|by-cbm\|by-units>` | Required allocation method. |
| `--duty-base <FOB\|CIF>` | Required basis for the duty estimate using the supplied rates. |
| `--freight-cents`, `--insurance-cents`, `--handling-cents` | Required freight, insurance, and port or brokerage amounts. |
| `--other-charges-cents` | Optional amount. Defaults to `0`. |
| `--workspace-profile <json>` | Optional saved Agency Sign-Off Branding for the offline sheet. |

```sh
npm run --silent repair-cli -- --mode landed-cost --invoice fixtures/m27/container-invoice.csv --currency USD --method by-value --duty-base CIF --freight-cents 10103 --insurance-cents 211 --handling-cents 307 --other-charges-cents 19 --out-dir ./batches/landed-cost-demo
npm run --silent repair-cli -- --mode landed-cost --invoice fixtures/m27/container-missing-weight.csv --currency USD --method by-weight --duty-base CIF --freight-cents 10103 --insurance-cents 211 --handling-cents 307 --other-charges-cents 19 --out-dir ./batches/landed-cost-hold
```

The first run exits `0` with a landed total of `203.16 USD` and zero cents of drift. Compare the `00901` row's `Landed Unit Cost` of `5.4418` and wholesale `Cost` of `5.45`. A ready run writes `shipment-landed-cost.csv`, `landed-cost-sheet.html`, `landed-cost-audit.json`, and `custody-manifest.json`. The second run exits `2` and reports the missing weight at physical line 3. Its output directory contains the audit and custody manifest only. [Shipment inputs, cent allocation, and pricing handoff](landed-cost.md)

## stock-transfer

Give `--baseline <inventory.csv>` with a Shopify **All states** snapshot spanning two to eight locations and a fresh `--out-dir <dir>`. Use exact case-sensitive names for the warehouse options.

| Flag | Use |
| --- | --- |
| `--rules <csv\|xlsx>` | Optional per-SKU and location rules. |
| `--rules-sheet`, `--rules-sheet-b64` | Exact visible worksheet name for an XLSX rules file. |
| `--donor-location`, `--donor-location-b64` | Repeat for each included donor location. Defaults to all locations. |
| `--recipient-location`, `--recipient-location-b64` | Repeat for each included recipient location. Defaults to all locations. |
| `--donor-priority`, `--donor-priority-b64` | Repeat in preferred order, listing every selected donor once. Defaults to largest surplus first, with ties broken by location name. |
| `--safety-reserve <units>`, `--target-stock <units>` | Default per-row reserve and target. Each defaults to `0`. |
| `--case-pack <units>`, `--min-transfer-qty <units>` | Default per-row case-pack size and minimum transfer. Each defaults to `1`. |
| `--workspace-profile <json>` | Apply saved Agency Sign-Off Branding to the printable slip. |

```sh
npm run --silent repair-cli -- --mode stock-transfer --baseline fixtures/m28/three-warehouses.csv --rules fixtures/m28/transfer-rules.csv --out-dir ./batches/transfer-demo
npm run --silent repair-cli -- --mode stock-transfer --baseline fixtures/m28/duplicate-location.csv --out-dir ./batches/transfer-duplicate
npm run --silent repair-cli -- --mode stock-transfer --baseline fixtures/m28/three-warehouses.csv --rules fixtures/m28/invalid-pack.csv --out-dir ./batches/transfer-pack-hold
```

The first command moves 12 units of SKU `00123` from North to South and six from Central to South. South remains one unit short. SKU `00007` moves 11 units from North to Central. Check that the network on-hand totals stay at 57 for `00123` and 60 for `00007`. The second and third commands hold for duplicate SKU and location rows and a nonpositive case pack, respectively.

On `0` with moves, the CLI writes `warehouse-transfer-manifest.csv`, `transfer-inventory-update.csv`, `transfer-inventory-rollback.csv`, `warehouse-transfer-slip.html`, `stock-transfer-audit.json`, and `custody-manifest.json`. On `0` with `no-changes`, both native CSVs are absent and the pick list contains only its header. An unmet deficit can occur in either successful result. On `2`, the audit and custody manifest are the only files. Compare any review lines, the per-SKU `conservation` values, and the emitted file hashes against your snapshot and output bytes. [Input fields, lane rules, and local replay](stock-transfer.md)

## order-picklist

Pass one to three `--order <channel>=<csv>` arguments and a fresh `--out-dir <dir>`. The channel values are `shopify-orders`, `woocommerce-orders`, `amazon-orders`, and `salla-orders`. Each file needs a supported flat header set, an explicit order ID on every row, and only the quantities this warehouse still needs to ship. [Input headers and batch scope](order-picklist.md)

| Optional flag | Use |
| --- | --- |
| `--stock <csv>` | Stock snapshot with `SKU`, `Available Qty`, and optional `Bin`. Omitting it produces a demand summary without a stock check. |
| `--allow-partial-pick` | Include only fully stocked SKUs when shortage is the only issue that would hold the pick. Every short SKU and all of its order rows go to the shortage ledger. |
| `--workspace-profile <json>` | Apply saved Agency Sign-Off Branding to the offline HTML. |

```sh
npm run --silent repair-cli -- --mode order-picklist --order shopify-orders=fixtures/m34/shopify-orders.csv --order woocommerce-orders=fixtures/m34/woocommerce-orders.csv --order salla-orders=fixtures/m34/salla-orders.csv --stock fixtures/m34/warehouse-stock.csv --out-dir ./batches/pick-ready
npm run --silent repair-cli -- --mode order-picklist --order shopify-orders=fixtures/m34/shopify-orders.csv --order woocommerce-orders=fixtures/m34/woocommerce-orders.csv --order salla-orders=fixtures/m34/salla-orders.csv --stock fixtures/m34/warehouse-short-stock.csv --out-dir ./batches/pick-held
npm run --silent repair-cli -- --mode order-picklist --order shopify-orders=fixtures/m34/shopify-orders.csv --order woocommerce-orders=fixtures/m34/woocommerce-orders.csv --order salla-orders=fixtures/m34/salla-orders.csv --stock fixtures/m34/warehouse-short-stock.csv --allow-partial-pick --out-dir ./batches/pick-partial
npm run --silent repair-cli -- --mode order-picklist --order shopify-orders=fixtures/m34/shopify-orders.csv --order shopify-orders=fixtures/m34/duplicate-orders.csv --out-dir ./batches/pick-duplicate
```

The first command exits `0` with `ready` and picks 19 units for six orders across five SKUs. The second holds with a one-unit shortage for SKU `00007`. The third exits `0` with `partial` and picks 11 units, with all eight requested units for `00007` in shortage review. The last holds because the same Shopify order and SKU appear in both files.

Exit `0` writes `unified-warehouse-picklist.csv` and `warehouse-pick-sheet.html` together with the review files. Exit `2` withholds both picking files. Both exit codes retain `picklist-exceptions.csv`, `order-picklist-audit.json`, and `custody-manifest.json`. When the run has traceable shortages, it also writes `picklist-shortages.csv`. Check scope and stock basis in the audit before using the pick CSV. If the printable HTML omits rows, use the complete pick CSV to cover them.

## rma-reconcile

Give `--orders <csv>` with the original payments and quantities, `--inspection <csv>` with the warehouse grades, and a fresh `--out-dir <dir>`.

| Flag | Use |
| --- | --- |
| `--refunds <csv>` | Optional recorded refund payouts, including gross amount, restocking fee, and currency. The audit records whether refund evidence was supplied. |
| `--workspace-profile <json>` | Apply saved Agency Sign-Off Branding to the offline RMA sign-off. |

```sh
npm run --silent repair-cli -- --mode rma-reconcile --orders fixtures/m29/orders.csv --inspection fixtures/m29/inspection.csv --refunds fixtures/m29/refunds.csv --out-dir ./batches/rma-demo
npm run --silent repair-cli -- --mode rma-reconcile --orders fixtures/m29/orders.csv --inspection fixtures/m29/inspection.csv --refunds fixtures/m29/over-refund.csv --out-dir ./batches/rma-over-refund
```

The first command passes with USD, EUR, and AED totals shown separately. Compare the resellable stock increments with the damaged and quarantined rows in the separate write-off ledger. The second command holds for a one-cent gross over-refund on order `O-100` despite the lower net amount after fees.

Exit `0` writes `rma-refund-ledger.csv`, `rma-restock-delta.csv`, `rma-writeoff-ledger.csv`, `rma-audit.json`, `rma-reconciliation-sign-off.html`, and `custody-manifest.json`. Exit `2` retains only the audit and custody manifest. Check the issues and physical source lines in the audit. Verify SHA-256 against the original bytes before resaving files. [Supported headers, refund cap, and review artifact contract](rma-reconcile.md)

## vat-audit

Provide `--ledger <csv>`, a fresh `--out-dir <dir>`, and exactly one schedule option.

| Flag | Use |
| --- | --- |
| `--vat-preset <uk\|uae\|ksa\|eu-france\|au\|demo>` | Built-in rate schedule. `eu-france` is a France example and `demo` is the combined UK, UAE, and KSA example. |
| `--rate-schedule <json>` | Local version 1 schedule with a rate in integer basis points for each jurisdiction and tax-code pair. |
| `--allow-sequence-gaps` | Allow gaps between observed invoice slots, retaining the sequence findings in the audit. |
| `--allow-one-cent-tolerance` | Allow a one-cent difference from the computed tax. Net plus tax must still equal gross exactly. |
| `--workspace-profile <json>` | Apply saved Agency Sign-Off Branding to the offline report. |

```sh
npm run --silent repair-cli -- --mode vat-audit --ledger fixtures/m30/invoice-ledger.csv --vat-preset demo --out-dir ./batches/vat-demo
npm run --silent repair-cli -- --mode vat-audit --ledger fixtures/m30/sequence-gap.csv --vat-preset demo --out-dir ./batches/vat-gap
npm run --silent repair-cli -- --mode vat-audit --ledger fixtures/m30/duplicate-invoice.csv --vat-preset demo --out-dir ./batches/vat-duplicate
npm run --silent repair-cli -- --mode vat-audit --ledger fixtures/m30/rate-mismatch.csv --vat-preset demo --out-dir ./batches/vat-rate-hold
```

The first command passes with separate GBP, AED, and SAR buckets. The next three hold for a sequence gap, a duplicate invoice number, and a one-cent scheduled tax mismatch. The gap and rate options can be used independently when the relevant difference is accepted for the batch. Duplicate invoice numbers and chronological inversions always hold.

Exit `0` writes `vat-filing-summary.csv`, `verified-invoice-register.csv`, `vat-prefiling-sign-off.html`, `vat-audit.json`, and `custody-manifest.json`. Exit `2` leaves `vat-audit.json` and `custody-manifest.json`. Compare the input and output hashes against the file bytes and use the audit to review the issue lines and options. [Ledger fields, schedules, and audit rules](vat-audit.md)

## mena-preflight

Provide `--preset <salla|zid>`, `--input <csv>`, and `--out-dir <dir>`. Use a UTF-8, comma-delimited file with the supported headers for the selected local profile. [Exact headers and platform scope](mena-catalog-preflight.md#local-csv-profiles)

The CLI checks the on-disk size of each input before reading it. A file above 25,000,000 bytes returns exit `1` with a size error before any batch artifacts are written.

| Optional flag | Use |
| --- | --- |
| `--baseline <csv>` | Compare the current file with a previous UTF-8 CSV under the same preset. |
| `--max-chunk-bytes <integer>` | Exclusive size ceiling per part, including BOM, header, separators, quotes, and line endings. The default is 5,000,000 bytes. |
| `--max-rows-per-chunk <integer>` | Maximum data records per part, excluding the repeated header. No row limit is configured by default. |
| `--strict` | Hold the whole batch if either supplied file has a yellow finding. Matches the browser's export rule. |

```sh
npm run --silent repair-cli -- --mode mena-preflight --preset salla --input fixtures/m33/salla-v02-ready.csv --baseline fixtures/m33/salla-v01.csv --max-chunk-bytes 480 --strict --out-dir ./batches/salla-ready
npm run --silent repair-cli -- --mode mena-preflight --preset zid --input fixtures/m33/zid-v02-trap.csv --baseline fixtures/m33/zid-v01.csv --out-dir ./batches/zid-held
```

The Salla example exits `0` and writes two numbered CSV parts, the audit, the price comparison, and a scoped rollback. The Zid trap example exits `2` and leaves the audit, custody manifest, and historical price comparison for review. A red blocker in either input always holds the catalog and rollback files. Without `--strict`, `partial` with exit `0` means the CLI emitted a checked subset and excluded every current row that still needs review. If all current rows are held, the exit is `2`. Read the audit before acting on a partial output. [File names, SHA-256, and rollback scope](mena-catalog-preflight.md#prices-rollback-and-sha-256)

## apply-patches

Provide `--preset <salla|zid>`, `--input <csv>`, `--patches <json>`, and `--out-dir <dir>`. The preset also accepts `salla-v1` or `zid-v1`. Optional `--baseline <csv>`, `--max-chunk-bytes <integer>`, and `--max-rows-per-chunk <integer>` work as in `mena-preflight`. The command always uses strict preflight. [Supported cell repairs and source constraints](mena-catalog-preflight.md#inline-repair)

Save this UTF-8 text as `catalog.csv`.

```csv
Product Name,Price,SKU,Currency
Blue Tray,,00419,SAR
صينية صغيرة,299.50 ريال,00420,SAR
```

Save a JSON array of explicit changes as `edits.json`. Use the exact CSV header and the 1-based physical line where the record begins. `before` must match the cell exactly. JSON strings preserve price precision and SKU formatting. `confirmed: true` records the operator's approval to remove an eligible currency token.

```json
[
  {"target":{"rowNumber":2,"column":"Price"},"kind":"missing-price","before":"","after":"12.50"},
  {"target":{"rowNumber":3,"column":"Price"},"kind":"strip-currency","before":"299.50 ريال","after":"299.50","confirmed":true}
]
```

```sh
npm run --silent repair-cli -- --mode apply-patches --preset salla --input catalog.csv --patches edits.json --out-dir ./batches/apply-patches-demo
```

This example exits `0` and writes `salla-v1-part-001.csv`, `mena-catalog-original-rollback.csv`, `mena-catalog-inline-audit.csv`, `importmedic-before-after-diagnostic.html`, `mena-catalog-audit.json`, and `custody-manifest.json`. An optional baseline can add its price comparison and eligible price rollback. The original rollback is byte-for-byte identical to `catalog.csv`. The inline audit includes the exact before and after values and inverse values for each active edit.

A rejected patch stops the sequence and records its 1-based position, reason, and supplied values in the audit. A rejected patch or a remaining red or yellow finding exits `2` and leaves only `mena-catalog-audit.json` and `custody-manifest.json`. To reproduce a hold, change the first patch's `before` to `"0"` and use a fresh output directory. [Review and file scope](mena-catalog-preflight.md#prices-rollback-and-sha-256)

## supplier-map

Save the following UTF-8 CSV as `supplier.csv`.

```csv
货号,品名,单价,库存,币种
00881,زجاجة ماء / Water bottle,12.50,120,CNY
```

Run this command from the source checkout with a new or empty output directory.

```sh
npm run --silent repair-cli -- --mode supplier-map \
  --target salla --input supplier.csv \
  --source-currency CNY --target-currency SAR --fx-rate 0.52 \
  --markup-multiplier 2 --out-dir ./batches/supplier-map-demo
```

This example produces `salla-v1-supplier-map.csv` with SKU `00881` and a retail price of `13.00` SAR.

| Option | Meaning |
| --- | --- |
| `--target <salla\|zid\|shopify>` | Select the destination. The canonical profile IDs `salla-v1`, `zid-v1`, and `shopify-products` are also accepted. |
| `--input <csv\|xlsx>` | Read a UTF-8 CSV or an XLSX workbook |
| `--worksheet <exact visible name>` | Required for XLSX. Choose a visible worksheet. |
| `--source-currency <CNY\|USD\|EUR>` and `--target-currency <SAR\|AED\|USD>` | Declare the cost and retail currencies |
| `--fx-rate <decimal>` | Positive number of target currency units per source currency unit |
| `--markup-multiplier <decimal>` or `--target-margin <percent>` | Choose one. The multiplier must be positive, and margin must be at least 0% and below 100%. |
| `--rounding <none\|ending-95\|ending-99\|nearest-whole>` | Default `none` rounds to cents. `nearest-whole` requires SAR. |
| `--map <column=field>` | Confirm a destination field from the selected profile for a one-based source column, for example `--map 3=price` |
| `--ignore-column <column>` | Explicitly exclude a one-based source column |

Repeat `--map` and `--ignore-column` for different source columns. A column can have one override. Exit `0` writes the checked catalog CSV, `supplier-map-audit.json`, and `custody-manifest.json`. Exit `2` keeps the audit and manifest only. The audit identifies columns requiring confirmation and source rows with duplicate SKUs or other blocking findings. [Input, pricing, and output contract](supplier-mapper.md)

## merge-files

Provide two to ten `--source <csv|xlsx>` options in the desired precedence order and a fresh `--out-dir <dir>`. For each XLSX source, give its exact visible `--sheet <name>` immediately after the matching source, or pass the same name as `--sheet-b64`.

| Option | Meaning |
| --- | --- |
| `--alignment <union\|intersection>` | The default `union` includes every aligned header. `intersection` keeps the shared headers and records the exclusions. |
| `--duplicate-policy <flag-conflict\|keep-first\|keep-last>` | The default `flag-conflict` collapses identical retained values and holds differing rows for the same exact SKU. Explicit first or last uses input then row order. |
| `--include-source-file` | Append `_source_file` with the retained row's input filename. |

For a local example, save `east.csv` with `SKU,Name` and `00123,Tray`, and save `west.csv` with `Item Code,Name,Region` and `123,Spare tray,West`. The header and record go on separate lines in each file.

```sh
npm run --silent repair-cli -- --mode merge-files --source east.csv --source west.csv --alignment union --include-source-file --out-dir ./batches/merge-demo
```

Exit `0` writes `merged-files.csv` with two distinct SKUs and a UTF-8 BOM, `merge-files-audit.json`, and `custody-manifest.json`. Exit `2` keeps the audit and manifest for review. Compare file hashes before resaving the CSV in a spreadsheet, and use text import for SKU. [Header and deduplication contract](csv-engine.md#multi-file-merge)

## qbo-preflight

Provide `--input <csv>` for one account's bank or payout transactions and a fresh `--out-dir <dir>`.

| Option | Meaning |
| --- | --- |
| `--qbo-layout <3col\|4col>` | Default `3col` uses signed Amount. `4col` uses one populated Credit or Debit field. |
| `--date-order <auto\|MDY\|DMY>` | Default `auto` holds ambiguous dates. Choose the source order explicitly. `DMY` also selects day-first output. |
| `--qbo-credit-debit <auto\|bank\|intuit>` | Default `auto` holds ambiguous source directions. `bank` means Credit is money in. `intuit` means Debit is money in. Export uses the selected layout's fixed signs or directions. |

```sh
npm run --silent repair-cli -- --mode qbo-preflight --input fixtures/quickbooks/amount-parentheses.csv --qbo-layout 4col --out-dir ./batches/qbo-demo
```

Exit `0` writes each available `qbo-preflight-001.csv`, `qbo-preflight-002.csv`, and subsequent part, plus `qbo-preflight-audit.json` and `custody-manifest.json`. Exit `2` keeps the audit and manifest. Use the audit to review physical source lines and duplicate transaction fingerprints. Each ready part follows the 1,000-transaction and 350,000-byte limits including the header in the byte count. [Input conventions and QuickBooks import setup](platform-rules.md#quickbooks-online-bank-csv-preflight)

## sheet-diff

Provide `--baseline <csv|xlsx>`, `--updated <csv|xlsx>`, and a fresh `--out-dir <dir>`. A single visible Excel worksheet is selected automatically.

| Option | Meaning |
| --- | --- |
| `--baseline-sheet <name>`, `--updated-sheet <name>` | Exact visible worksheet on the named side. Choose a worksheet explicitly when an XLSX file contains multiple visible sheets. |
| `--key-column <header>` | Exact key header used in both sources. |
| `--baseline-key-column <header>`, `--updated-key-column <header>` | Set both exact key headers when they differ. Use this pair or the common-key flag. |

The worksheet and key options each accept a `-b64` spelling. Without explicit key flags, the engine attempts to identify an unambiguous SKU, Variant SKU, Handle, or URL handle key.

```sh
npm run --silent repair-cli -- --mode sheet-diff --baseline fixtures/sheet-diff/baseline.csv --updated fixtures/sheet-diff/updated.csv --out-dir ./batches/sheet-diff-demo
```

Exit `0` writes `sheet-diff.csv`, `sheet-diff.html`, `sheet-diff-audit.json`, and `custody-manifest.json`. Exit `2` keeps the audit and manifest. For a duplicate-key replay, use `fixtures/sheet-diff/duplicate-keys.csv` as the updated file and choose a fresh output directory. [Key comparison, numeric deltas and offline report](csv-engine.md#two-file-spreadsheet-diff)

## alt-text-audit

Provide `--source <csv>`, `--platform <shopify|salla|zid|woocommerce>`, and a fresh `--out-dir <dir>`. Set `--language <en|ar>` for the proposal language. English is the default. Set `--alt-column <header>` or `--alt-column-b64 <value>` to identify an exact existing image-description heading.

```sh
npm run --silent repair-cli -- --mode alt-text-audit --source fixtures/seo-alt/shopify-catalog.csv --platform shopify --language ar --out-dir ./batches/alt-text-audit-demo
```

A ready run exits `0` and writes `alt-text-import.csv`, `alt-text-rollback.csv`, `alt-text-audit.json`, and `custody-manifest.json`. A `no-changes` run exits `0` and keeps the audit and manifest. A blocked run exits `2` and also keeps those two files. For a duplicate-identity replay, use `fixtures/seo-alt/shopify-duplicate-handles.csv` as the source and choose a fresh output directory. [Source schemas, proposals, and store import scope](platform-rules.md#bulk-image-alt-text-and-product-seo-audit)

## transcode-utf8

Provide `--input <csv|tsv|txt>` and a fresh `--out-dir <dir>`. Omit the optional flags to attempt automatic detection. For an ambiguous source, verify the original encoding or delimiter and specify it explicitly.

| Option | Accepted values |
| --- | --- |
| `--source-encoding` | `utf-8` (with or without BOM), `utf-16le`, `utf-16be`, `windows-1256`, `windows-1252` |
| `--delimiter` | `comma`, `semicolon`, `tab` |

```sh
npm run --silent repair-cli -- --mode transcode-utf8 --input supplier.tsv --source-encoding windows-1256 --delimiter tab --out-dir ./batches/supplier-utf8
```

Exit `0` writes `transcoded-utf8.csv`, `encoding-audit.json`, and `custody-manifest.json`. Exit `2` keeps the audit and manifest. The audit records detection and mojibake findings. Its `mojibakeApplied` field is `false` because the export re-encodes the actual decoded cells as UTF-8 BOM comma CSV. [Detection and round-trip checks](csv-engine.md#utf-8-inspection-and-transcoding)

## starter-template

Provide a fresh `--out-dir <dir>` and `--target <shopify-products|salla-v1|zid-v1|woocommerce-products>`. The generator uses built-in synthetic rows as its source.

```sh
npm run --silent repair-cli -- --mode starter-template --target shopify-products --out-dir ./batches/shopify-starter
```

Exit `0` writes `<target>-starter.csv`, `starter-template-audit.json`, and `custody-manifest.json`. Exit `2` keeps the audit and manifest. The sample uses the profile's expected headers and locally checked UTF-8 BOM bytes. [Store CSV starter formats](platform-rules.md#store-csv-starters)

## Offline CLI recipe builder

Choose POSIX (bash or zsh) or PowerShell (pwsh). The [recipe builder](../../src/core/cli/recipe-builder.ts) uses a fixed `node --import tsx scripts/repair-cli.ts` command prefix. All recipes include `--mode <mode>` and `--out-dir <dir>`. Install the locked dependencies first and run the command from the source checkout. The browser builds text from the supplied arguments.

| Recipe | Required flags and options |
| --- | --- |
| [`supplier-map`](#supplier-map) | `--input`, `--target`, `--source-currency`, `--target-currency`, `--fx-rate`, and one of `--markup-multiplier` or `--target-margin`. Give `--worksheet` for XLSX. `--rounding` is optional. |
| [`merge-files`](#merge-files) | Two to ten `--source` flags. Attach `--sheet` immediately after its XLSX source. Optional flags are `--alignment`, `--duplicate-policy`, and `--include-source-file`. |
| [`qbo-preflight`](#qbo-preflight) | `--input`. Use `--date-order`, `--qbo-layout`, and `--qbo-credit-debit` when applicable. |
| [`sheet-diff`](#sheet-diff) | `--baseline` and `--updated`. The recipe requires the corresponding `--baseline-sheet` or `--updated-sheet` for each XLSX file. To set explicit comparison keys, use `--key-column` or both `--baseline-key-column` and `--updated-key-column`. |
| [`alt-text-audit`](#alt-text-audit) | `--source` and `--platform`. Use `--language` or `--alt-column` as needed. |
| [`transcode-utf8`](#transcode-utf8) | `--input`. Use `--source-encoding` and `--delimiter` when source detection needs confirmation. |

The builder only emits flags for the selected workflow. It quotes allowed argument values for the selected shell, including spaces and plain apostrophes. It rejects option-shaped paths, parent traversal, network or device paths, control characters, curly quotes, and shell control metacharacters. Choose ordinary local paths, a fresh output directory, and inspect the command before running it.

## Legacy single-file repair

Keep `--mode` absent for the original single-file interface.

```sh
npm run --silent repair-cli -- --platform quickbooks-bank fixtures/quickbooks/amount-parentheses.csv --output repaired.csv --audit repair-audit.json
```

The legacy command uses `--platform`, a positional input, and the original repair options through `--exclude-paypal-memo`. The original `--help` / `-h`, stderr summary, CSV stdout bytes, optional `--output` file, and `--audit` JSON remain compatible. Omitting `--output` streams the verified CSV when available. Pass `--output` when your shell's redirection would re-encode stdout. The `--output` and `--audit` files must be new. The legacy command may write a reviewable CSV and return exit `2` in the same run. Use explicit `--mode repair` to enforce a fail-closed batch and get the custody manifest and sign-off.
