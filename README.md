# ImportMedic

**English** · [العربية](README.ar.md) · [简体中文](README.zh-CN.md)

### Start a task

On the Accounting Workbench or Price Update Studio, open **What do you need to do?** and choose a task. Add your files, select **Try Live Demo (No File Needed)**, or choose **Download Sample CSV Template** to see the expected columns. Follow the three steps to review the result and download the available files. If a check blocks a download, the current step tells you what to review.

[Open ImportMedic on GitHub Pages](https://otiapois.github.io/import-medic/)

The link above opens the currently deployed build. Build v3.9.0 locally to compare two sheets and audit image alt text and product SEO. In the default local preview, open the guide paths below without the `/import-medic` prefix. The two A10 guides and their workbench tools become available on GitHub Pages when a build that includes them is published.

- Salla / Zid CSV import preflight · [English](https://otiapois.github.io/import-medic/salla-zid-csv-import-fix/) · [العربية](https://otiapois.github.io/import-medic/ar/salla-zid-csv-import-fix/)
- Shopify / WooCommerce CSV repair · [English](https://otiapois.github.io/import-medic/shopify-woocommerce-csv-repair/) · [العربية](https://otiapois.github.io/import-medic/ar/shopify-woocommerce-csv-repair/)
- CSV viewer and validator · [English](https://otiapois.github.io/import-medic/csv-viewer-and-validator/)
- Supplier sheet to Salla, Zid, or Shopify · [English](https://otiapois.github.io/import-medic/supplier-csv-to-salla-zid/) · [العربية](https://otiapois.github.io/import-medic/ar/supplier-csv-to-salla-zid/)
- Merge Excel and CSV files · [English](https://otiapois.github.io/import-medic/merge-excel-csv-files/)
- Prepare a CSV for QuickBooks Online Bank Transactions · [English](https://otiapois.github.io/import-medic/import-csv-to-qbo/)
- Compare two Excel or CSV files · [English](https://otiapois.github.io/import-medic/compare-excel-csv-files/)
- Audit Shopify image alt text and product SEO in bulk · [English](https://otiapois.github.io/import-medic/shopify-bulk-image-alt-text-csv/)

Select **English**, **العربية**, or **简体中文** in the workbench footer to change the interface language while keeping your open task and selected files. Arabic displays right-to-left. The CSV headers and values retain their original text.

Use the bundled samples to try the existing Salla catalog preflight and Shopify Products fixer. Your own CSV and XLSX files are local engine inputs. The v3.5.0 before-and-after diagnostic helper summarizes findings and unchanged healthy rows from the current result. A sample result covers only its own input. Network observations, when supplied, identify the window measured. [Diagnostic summary contract](docs/subsystems/commercial-and-seo.md#before-and-after-diagnostic-summary)

The CSV viewer entry opens a local repair demo with a Windows-1252 sample and SKU `00123`. The supplier entry opens the mapper in Price Update Studio. Choose Salla, Zid, or Shopify Products, then add a CSV or XLSX sheet or try the ten-row synthetic 1688 example. Review the suggested column matches, enter the exchange rate and a pricing rule, and resolve any blocking findings. A passing run offers a UTF-8 CSV with a BOM. Keep SKU cells such as `00881` as text in Excel, and check your store's current template and import settings before importing. [Supplier mapping workflow](docs/subsystems/supplier-mapper.md)

ImportMedic compares a Shopify, WooCommerce, or legacy BigCommerce product export with one to three supplier CSV or XLSX files in your browser. Use supplier prices directly or calculate retail prices from wholesale costs, with optional manual currency conversion, cost brackets, and stock updates where supported. Attach a bundle bill of materials to recalculate kit costs when component prices change. Review proposed changes and competing offers before downloading matched update and rollback CSVs, audits, or a standalone Client Sign-Off HTML report. Save supplier mappings and store defaults as separate JSON files. A separate workbench repairs Shopify Products, QuickBooks Online Bank, Stripe or PayPal, Xero bank statement, and FreshBooks expense CSVs and offers a printable Bookkeeper Sign-Off HTML report.

**Amazon Seller Central** compares a legacy Price & Quantity TSV or CSV with one local proposal file. It checks prices against the supplied minimum and maximum and prepares a matched update and rollback in the baseline delimiter.

**Verify Before Import** inspects an existing update or rollback against the original Shopify, WooCommerce, legacy BigCommerce, or Amazon Price & Quantity file. It checks SKU identity, allowed price and stock changes, and catalog grouping where applicable. It fingerprints the supplied files in the browser. Store checks and imports take place in the store's admin.

**Catalog & Barcode Hygiene** audits one or two product catalog CSVs for SKU collisions, GS1 check digits, shared barcodes, and damaged identifiers. Review findings by source and physical line, then download the audit and branded offline report. A passing run also offers a cleaned native CSV and exact original rollback for each source.

**Sale Campaign Pack** prepares a discount and its matched revert from one product export. It previews the final sale prices against a required minimum retail floor and packages the pair with a JSON audit and offline Campaign Sign-Off report.

**Wholesale B2B Line-Sheet** builds up to five tiers from a product export, checks rounded prices and ordering, and prepares a buyer matrix, printable offline sheet, and one-tier Shopify B2B catalog CSV. Use the separate internal margin files to review landed costs and floor checks.

**Supplier Delta** compares two supplier pricebooks or tracks cost creep across two to six periods. Review hikes, drops, and SKU availability. In the multi-period view, add store retail data to check gross margin changes and download a Vendor Negotiation Brief for offline review.

**Migrate Catalog** converts a supported product CSV between Shopify, WooCommerce, and BigCommerce. Review parent and variant rows, pricing, source fields that need separate handling, and the file fingerprints before downloading a creation CSV for the destination platform.

**Inventory Sync** prepares an on-hand update for one Shopify location from an **All states** inventory export and supplier stock sheets. Review the reserve, low-stock threshold, and optional cap before downloading the update, matched rollback, and offline sign-off.

**Stock Transfer** plans warehouse-to-warehouse moves across two to eight locations in **Inventory Sync**. Review the lanes and remaining shortages, then save the pick list, branded offline slip, guarded Shopify on-hand update, and matched rollback.

**Warehouse Pick List** combines order demand by exact SKU across Shopify, WooCommerce, Amazon, and Salla. Add a warehouse stock snapshot to check whether the current batch can be picked in full.

**Reorder PO Pack** is another workflow inside **Inventory Sync**. Plan replenishment for one location using inventory quantities and up to three supplier cost catalogs, then download separate purchase order CSVs and a printable offline pack.

**Lead-Time & Safety Stock** uses recent sales and supplier lead times to estimate stockout risk and calculate reorder points and target stock. Download the thresholds as the inventory input for **Reorder PO Pack**.

**Landed Cost Calculator** allocates freight, insurance, port and brokerage fees, and other charges across one shipment. Review per-SKU duty estimates and exact shipment totals, then download a cost CSV for pricing review, an audit, and an offline breakdown.

**Auto-Categorize Rules** applies saved account and tax rules to a local transaction CSV. Review coverage and signed inclusive-tax splits, then download the categorized rows, account summary, audit, and offline sign-off for review.

**Payout vs Bank Reconciler** compares a prepared platform payout summary with the bank's posted deposits in the home Accounting Workbench. Review exact pairs and gaps by currency, then download the pairs, exception queue, audit, and branded offline sign-off.

**RMA Returns Reconciler** checks original orders, warehouse inspections, and optional refund records in the home Accounting Workbench. Review refund amounts by currency and proposed positive stock increments for resellable returns. Download the review ledgers, audit, and branded offline sign-off when the checks pass.

**VAT & Invoice Sequence Auditor (v3.0.0)** checks an invoice and credit-note ledger against a selected VAT/GST schedule. Review gaps, duplicate IDs, and date inversions by invoice series, verify tax in exact cents, and prepare a branded offline pre-filing review with separate totals by currency, jurisdiction, and tax code.

## Run locally

Use Node.js 24 and its bundled npm.

Run `node --version` and `npm --version` first. If your shell finds an older npm on `PATH`, use the npm from your Node.js 24 installation.

```sh
npm ci --ignore-scripts --cache .vite/npm-cache
npm run build
npm run preview -- --port 4173 --strictPort
```

Open the price update workbench and choose **Load Synthetic Agency Demo** for a Shopify direct-price example. To compare your own files, choose the platform and select a fresh product export and a supplier CSV or XLSX. Use **+ Add another supplier sheet** for a second or third file. **Build Update** and single-file repair run in local Web Workers with progress and **Cancel**. [Local price update workbench](http://127.0.0.1:4173/shopify-price-update-diff)

### Verify an update or rollback before import

1. Open **Verify Update / Rollback CSV** in the price workbench, choose the matching catalog platform, then add the original export and candidate file. For Amazon select **Amazon Seller Central** and use the baseline's tab or comma delimiter. You can inspect files someone else prepared without rebuilding the batch.
2. Read **PASS** or **FAIL_UNSAFE**, compare both SHA-256 fingerprints with the files you received, and review each changed SKU and its exact before-and-after values. Check the allowed native columns, product or variation identities, and group rules. A change from `20.00` to `20.000` still changes the cell text.
3. If you generated the pair in the current workbench batch, choose **Load last generated pair** and verify the update and rollback in their respective tabs. For a saved pair, choose the rollback as the candidate and add the update under **Check a rollback with its matching update**. ImportMedic applies the actual update, applies the rollback, and compares the full result with the original catalog data.

With a baseline and candidate alone, zero residual differences means the supplied scoped cells agree with the original values. To verify that a rollback covers and reverses a particular update, use the actual matched update. Check the intended values and the current catalog before importing either file. Store login and live changes happen in the store's admin.

Open **Shortcuts (?)** or press `?` outside text entry. Press `/` to focus workbench search when available. Use `Escape` to close the dialog or cancel an active edit and return to its trigger. The dialog has a switch to turn off single-character shortcuts.

### Check a Salla or Zid catalog CSV

1. Choose **Check Salla / Zid CSV** in **What do you need to do?**. Pick **Salla** or **Zid** and add the new CSV. Optionally add a previous CSV for price comparison, or select **Try 10-Row Realistic Trap Sample**. Use the column names in the matching local profile. [Profile headers and platform guides](docs/subsystems/mena-catalog-preflight.md#local-csv-profiles)
2. Follow the parsing progress and cancel if you need to replace the file. Red and yellow findings hold browser export. Each finding points to the file and physical line, with SKU and variant when available. For supported current-file findings, review the proposed SKU or image correction, enter a known missing price, or confirm removal of currency text from a price such as `299.50 ريال`. Use undo or redo to review the active edits. Recover ambiguous values such as `10-Oct` from the original source, then check the corrected file again. [Inline repair and hold rules](docs/subsystems/mena-catalog-preflight.md#inline-repair)
3. When all rows pass, choose **Download Ready Pack** or save the individual files. Each UTF-8 CSV part includes a BOM and the same headers, and defaults to strictly less than 5,000,000 bytes, including the BOM. Review the exact cell edits and original rollback when available. If you added a previous CSV, open the offline A4/Letter card to review eligible changes and check **Store CSV**, **Product Page**, **Promo Caption**, and **Video Subtitles**. The separate price rollback covers eligible historical price changes. Confirm your store's active template, mapping, and import settings before uploading the CSVs yourself. [File scope and SHA-256](docs/subsystems/mena-catalog-preflight.md#prices-rollback-and-sha-256)

### Merge Excel and CSV files by SKU

1. Open **Multi-File Merger** from its guide or the home workbench. Add 2–10 CSV or XLSX files and pick a visible worksheet for each Excel file. Store all SKU cells as text, including `00123`. Check the recognized SKU column in every sheet.
2. Use **Union** to keep all columns, filling gaps with empty cells, or **Intersection** to keep only shared columns. Review the omitted columns before using the result. The default duplicate policy keeps one identical row and holds export when rows for the same exact SKU disagree in a retained column. **Keep first** and **Keep last** use the displayed input order and original row order.
3. Review input and output counts and duplicate source lines. Add `_source_file` to trace each kept row to its file. Save the checked UTF-8 BOM CSV, audit, and SHA-256 custody manifest with the originals. A held batch keeps the review evidence and withholds the merged CSV. [Merge contract](docs/subsystems/csv-engine.md#multi-file-merge)

### Compare two Excel or CSV files

1. In the home workbench, open **Check Catalogs, Costs & Migration** and choose **Compare Two Excel or CSV Files**. Select a baseline and an updated CSV or XLSX file. When a workbook has multiple visible sheets, choose the intended sheet.
2. Check the key columns before comparing. Store identifiers as text in Excel. `00123` and `123` are different keys. A duplicate key holds the comparison and the audit identifies the affected source lines.
3. Review added, removed, changed, and unchanged rows and the exact before and after text in changed cells. Eligible decimal changes include the signed difference in cents and the percentage shift when the baseline allows it. Save the diff CSV, offline HTML, and audit from a passing run. [Comparison rules and outputs](docs/subsystems/csv-engine.md#two-file-spreadsheet-diff)

### Audit image alt text and product SEO

1. In the same group, choose **Check Image Alt Text & Product SEO**. Select the Shopify, Salla, Zid, or WooCommerce profile and load your product CSV. The tool checks for missing image descriptions, long alt text and SEO descriptions, invalid image URLs, and duplicate product or image identities.
2. Review the proposed English or Arabic text for eligible blanks. Confirm it describes what is visible in the image. The audit uses 125 characters for alt text and 160 for meta descriptions as local review thresholds.
3. When the file passes the blocking checks and has eligible changes, save the UTF-8 BOM update and matched rollback CSVs with the JSON audit. A valid product group can keep multiple rows for one handle. Confirm that your store's current importer supports the source format and image description column before using the files. [Platform scope and export behavior](docs/subsystems/platform-rules.md#bulk-image-alt-text-and-product-seo-audit)

### Audit catalog SKUs and barcodes

1. Open **Verify Update / Rollback CSV > Catalog & Barcode Hygiene**. Select a platform and choose its native product catalog CSV. Choose a second platform and CSV to check for collisions across both sources. Use **Load Synthetic GS1 & Duplicate SKU Audit Demo** to inspect a held example.
2. Filter the issues and compare each finding with its physical line in the source file. GS1 Mod 10 checks the final digit of EAN-8, UPC-A, EAN-13, and GTIN-14 strings, preserving leading zeros. Check assignment and product identity separately through GS1 when needed. [GS1 General Specifications](https://ref.gs1.org/standards/genspecs/23.0.0/) · [Verified by GS1](https://support.gs1.org/support/solutions/articles/43000734070/)
3. Review **Trim outer SKU whitespace** and **Remove allowlisted zero-width characters**. Both are opt-in. Resolve blocking findings in the original catalog and re-run the audit. ImportMedic keeps every row and leaves barcode digits and prices to the operator.
4. Download the issues CSV, audit JSON, and branded offline HTML. When the run passes, keep each cleaned catalog with its original-byte rollback and compare their SHA-256 hashes with the audit before editing or resaving. Review any store import separately in the store's admin. [Supported headers, issue codes, and output files](docs/subsystems/catalog-hygiene.md)

### Prepare an Amazon Price & Quantity update

1. In **Build Update**, choose **Amazon Seller Central** and select **Load Synthetic Amazon Demo**, or supply a legacy Price & Quantity baseline and one proposal file. Tab-delimited `.tsv` or `.txt` and comma-delimited `.csv` are supported. Use exact `sku` text and a `price` or `quantity` column in the proposal. Keep leading zeros when preparing the files.
2. Review the proposed values and source lines. Prices outside a supplied minimum or maximum, invalid or inverted limits, and quantity changes for offers the baseline identifies as Amazon-fulfilled hold the native pair. The price limits are inclusive. A write also requires a restorable original value.
3. Keep **Download Amazon Update File**, **Download Amazon Rollback File**, and **Download Amazon Audit JSON** with the baseline. The pair uses the baseline delimiter and contains exact `sku` values and scoped `price` or `quantity` writes. In **Verify Update / Rollback CSV**, select Amazon and replay the actual rollback with its matching update. The replay checks recovery of the original catalog cells, including handling time and other fields outside the write scope. [Amazon adapter contract](docs/subsystems/amazon-price-diff.md)

Seller Central offers a separate generated `.xlsx` Price & Quantity template. Confirm the required format and fulfillment rules in the destination account before using any file. ImportMedic checks the supplied local flat files and has no account, marketplace, or FBA integration. [Legacy Price & Quantity file](https://sellercentral.amazon.com/help/hub/reference/external/G200385490?locale=en-US) · [Generated Price & Quantity template](https://sellercentral.amazon.com/help/hub/reference/external/GP2SE99TZ8SLDS7G?locale=en-US)

### Prepare a sale and its revert

1. Open **Sale Campaign Pack > Retail Promo Pack**, choose the catalog platform, and select a fresh product CSV or **Load Synthetic Promo Demo**. Use all priced rows or scope the campaign by SKU prefix or exact SKU list. Shopify also supports product handle and tag filters.
2. Set a **Percent off** from `1` to `90` or a **Fixed amount off** in store currency, then select rounding and enter a positive **Minimum retail floor**. Shopify starts with the current variant price. WooCommerce and BigCommerce start with a lower existing sale price when present, or the regular price otherwise. ImportMedic applies the discount and rounds before checking the floor. A result below the floor, at or under zero, or at or above the starting price holds the pair. Change the settings or skip the affected row. The optional cost check flags a promo price below recorded cost for review.
3. Review the before, promo, and revert cells. Shopify updates base variant price and compare-at price while preserving original titles, handles, options, SKUs, and sibling rows. WooCommerce updates `Sale price` while leaving `Regular price` in place. Legacy BigCommerce updates `Sale Price` on standalone `Product` rows with an original numeric sale price. The legacy **Ignore blank values during import** setting prevents an empty sale cell from clearing a price during revert, so a row with a blank original sale is held. [Native fields and exact clear behavior](docs/subsystems/promo-campaign.md#native-csv-scope)
4. Keep the Promo Launch and Promo End Revert downloads with the original CSV, JSON audit, and Campaign Sign-Off HTML. Compare SHA-256 values against the actual downloaded files. In **Verify Update / Rollback CSV**, replay the actual launch followed by its matched revert to check that every original catalog cell is recovered locally.

Schedule and import the files manually in the store's admin. Confirm the current prices and identities against the baseline before launch and against the matched launch before reverting. [Sale Campaign Pack contract](docs/subsystems/promo-campaign.md)

### Prepare a wholesale buyer sheet

1. Open **Sale Campaign Pack > Wholesale B2B Line-Sheet** and choose **Load Synthetic 3-Tier Wholesale Demo**, or add a Shopify, WooCommerce, or legacy BigCommerce product CSV. Add the optional landed cost and MAP CSV or XLSX. For a workbook with several visible sheets, select **Cost and MAP worksheet**.
2. Set the seller, currency, and effective date. Configure one to five tiers with a minimum order quantity, percent-off-retail or cost-plus pricing, and rounding. Choose the **Shopify B2B tier** and enter the exact title of the existing destination catalog. Review **Internal margin review** for cost, minimum gross margin, MAP (Minimum Advertised Price), and higher-quantity tiers with higher prices. Correct a hold using the affected SKU, tier, and source line.
3. Switch to **Buyer-safe preview** before sharing. Download the buyer matrix CSV and open the printable HTML offline. These use the buyer field list in the wholesale contract. Keep the margin audit, internal margin matrix, and CLI custody manifest with your internal files. [Wholesale pricing and file contract](docs/subsystems/wholesale-pricelist.md)
4. Before using the Shopify catalog CSV, verify the destination catalog, currency, and SKU matches in Shopify admin. Review **Preview Import** for the chosen tier's fixed prices and quantity fields. [Shopify catalog CSV instructions](https://help.shopify.com/en/manual/b2b/catalogs/creating-catalogs#using-catalog-csv-files)

### Prepare a Shopify inventory update for one location

1. Open **Inventory Sync > Inventory Update** in Price Update Studio and choose **Load Synthetic Multi-Location Demo**, or export a fresh **All states** inventory CSV in Shopify under **Products > Inventory**. Add up to three supplier CSV or XLSX stock sheets. For each workbook choose the intended visible worksheet, then select the SKU and quantity columns. [Shopify inventory export and import](https://help.shopify.com/en/manual/inventory-and-locations/setup/inventory-csv)
2. Choose **Target Location**. Set **Safety reserve units** and **Zero-out threshold**, and optionally set **Max cap (optional)**. A supplier quantity at or below the threshold becomes zero. Otherwise the reserve is subtracted, with zero as the floor, then the cap limits the result. Review each SKU's on-hand change, withheld units, and status. Resolve any holds before downloading the pair.
3. Download **Inventory Update CSV**, **Inventory Rollback CSV**, **Inventory Audit JSON**, and **Inventory Sign-Off (.html)**. The native files cover changed variants at the selected location. The update expects the original on-hand quantity and sets the proposed quantity. The rollback expects that proposed quantity and restores the original quantity text. Keep the pair with the source export and compare the SHA-256 values before resaving the files. [Inventory Sync contract](docs/subsystems/inventory-sync.md)
4. Use **Products > Inventory > Import** for an approved update. ImportMedic prepares and checks files against the uploaded snapshot. Shopify compares the expected quantity with current stock during import and rejects affected rows when they differ. Review Shopify's import result before using a matched rollback, and use a fresh export to reconcile any intervening stock movement. [Shopify import validation](https://help.shopify.com/en/manual/inventory-and-locations/setup/inventory-csv)

### Plan stock transfers across Shopify locations

1. Open **Inventory Sync > Stock Transfer** in Price Update Studio and choose **Synthetic 3-Warehouse Rebalance Demo**, or upload a fresh Shopify **All states** inventory CSV covering two to eight locations. ImportMedic plans against **Available** stock. A CSV without that column needs both explicit **Committed** and **Unavailable** quantities to derive it from **On hand (current)**. [Shopify inventory states](https://help.shopify.com/en/manual/inventory-and-locations/fundamentals/inventory-states)
2. Select donor and recipient locations and set the reserve, target, case pack, and minimum transfer. Add optional **Transfer rules (CSV or XLSX)** to override those settings for individual SKU and location pairs. Choose **Build stock transfer plan**, then review each lane, the conservation totals, and any unmet deficit. A blocking issue keeps the audit available with source evidence.
3. For a plan with moves, download the transfer pick list, printable transfer slip, Shopify update and rollback CSVs, and transfer audit. Use the slip offline during picking and keep both native files with the source and audit. The files prove conservation and rollback locally against the uploaded snapshot. Shopify checks the current on-hand value on each row at import, so review the actual import result and reconcile both sides of each move before using the matched rollback. [Transfer inputs, rules, and download contract](docs/subsystems/stock-transfer.md)

### Build a warehouse pick list across sales channels

1. Choose **Build Warehouse Pick List** from **What do you need to do?** or open **Inventory Sync > Warehouse Pick List** in Price Update Studio. Choose **Try Synthetic Shopify + WooCommerce + Salla Demo** to preview four orders, three SKUs, and 11 units with stock.
2. Choose the channel for each of one to three comma-delimited order CSVs. Include only units still due to ship from this warehouse. Give every order and SKU pair one row with an explicit order ID. Use `Order ID,SKU,Qty` for a flat export, with optional `Bin`. Shopify continuation rows with blank order references need to be checked and filled from the source before upload. Add a `SKU,Available Qty,Bin` stock CSV to check combined demand against the units available for this batch.
3. Review quantities and source lines. Duplicate rows, bin conflicts, and invalid inputs hold the batch. With stock, shortages hold by default. Select **Allow a pick list for fully stocked SKUs only** to put each short SKU and all its order rows into the shortage review while picking only complete SKUs. A full hold leaves the diagnostics and audit available.
4. Download the unified pick CSV and, when available, the printable HTML. If the print sheet reports omitted rows, pick from the complete CSV for the full scope. Without the stock file, the result is demand only. [Exact columns, stock rules, and output files](docs/subsystems/order-picklist.md)

### Calculate reorder points from sales and supplier lead times

1. Open **Inventory Sync > Lead-Time & Safety Stock** in Price Update Studio. Choose **Synthetic Seasonal Lead-Time Forecast Demo**, or add a sales velocity CSV and a supplier lead-time CSV or XLSX. For a workbook with several visible sheets, choose **Supplier worksheet**.
2. Check **Safety Buffer Days** and **Target Cover Days**. They start at 7 and 14. Values supplied on a supplier row take precedence. Review days of cover and risk for each SKU and location. A velocity CSV with no available-stock column uses an explicit zero-stock assumption. Include a current quantity for every row to assess risk against actual stock.
3. Select **Download PO-Ready Thresholds CSV**, **Download Audit JSON**, and **Download Branded Printable Forecast HTML**. A hold keeps the audit available with the source lines to review. To plan orders, give `replenishment-thresholds.csv` to **Reorder PO Pack** as its inventory CSV, add your supplier cost catalogs, and select the intended location if prompted. [Forecast inputs, calculations, and file custody](docs/subsystems/reorder-forecast.md)

### Plan replenishment and split purchase orders by supplier

1. Open **Inventory Sync > Reorder PO Pack** in Price Update Studio. Choose **Load Synthetic Multi-Supplier PO Demo**, or add an inventory CSV and one to three supplier catalogs. Choose the exact visible worksheet for each XLSX catalog. Select **Target Location** when your inventory contains multiple locations.
2. Set **Reorder Point**, **Target Stock**, and **Supplier Policy**, and enter a **PO Reference** if needed. Inventory row values take precedence over the defaults. A SKU qualifies when current stock is at or below its reorder point. The planner raises quantities to meet each supplier's minimum order quantity and case-pack multiple. **Lowest PO subtotal** compares extended subtotals after pack rounding and holds exact lowest-subtotal ties. Choose **Prefer first listed supplier** to use the first matching catalog in the displayed order.
3. Review the supplier breakdown, quantities, and total spend. Download the individual PO CSVs, **Download Consolidated Summary CSV**, **Download PO Audit JSON**, and **Download Branded Offline PO Pack (.html)**. The files are for buyer review and supplier ordering. A hold keeps the audit with the affected source lines and withholds every order CSV and the HTML pack. [Reorder PO Pack contract](docs/subsystems/purchase-order.md)

### Allocate landed costs for a shipment

1. Open **Inventory Sync > Landed Cost Calculator** in Price Update Studio. Choose **Load Synthetic Container Import Demo** or upload an invoice CSV or XLSX with `SKU`, `Quantity`, and `FOB Unit Cost`. Select the exact visible **Shipment worksheet** when the workbook has multiple visible sheets. Supply positive unit weight or volume on every line if allocating by weight or CBM.
2. Confirm the FOB invoice currency and enter the shared charges in the target store currency. When the two currencies differ, enter and confirm a manual rate in target currency per unit of invoice currency. Set the allocation method and select the FOB or CIF basis for estimating duty from your invoice rates. CIF in this calculator includes allocated freight and insurance.
3. Compare the total FOB, shared charges, estimated duty, grand total, and per-SKU costs. Download the landed-cost CSV, audit JSON, and branded offline sheet. For a hold, use the audit's source lines to correct the input and rerun.
4. In **Build Update**, attach the CSV as a supplier sheet and confirm the `SKU` and four-decimal `Landed Unit Cost` mappings. In **Wholesale B2B Line-Sheet**, attach the same CSV as the optional **Cost and MAP** sheet alongside the catalog. Wholesale uses `Cost`, which rounds the exact unit cost up to the next cent when a fraction remains. Check that the catalog and cost sheet use the same currency. [Input columns, calculation, and handoff](docs/subsystems/landed-cost.md)

### Review Shopify prices and download the matched files

1. Check the join key and price mapping. For wholesale input, open **Pricing formula & rounding** and choose a multiplier, percentage markup, or target gross margin. You can add a minimum retail price. For a cross-currency batch, enable **Convert supplier currency (manual rate)** and enter the source code, store code, and exact positive decimal rate as store currency per unit of source currency. ImportMedic applies that rate before the retail formula and rounding, entirely in the browser. Conflicting currency evidence prevents export until resolved.
2. To update compare-at prices, map a supplier compare-at column or leave it unmapped and choose **Calculate compare-at price automatically**. Mapped amounts use the manual rate and round half up to cents when currency conversion is on. The automatic rule multiplies the final retail price and uses the same rounding setting. In a synthetic example, `10.00 EUR` at `1.0850` USD per EUR with a `2.2` retail multiplier and `.99` rounding yields `23.99 USD`. A `1.25` compare-at multiplier yields `29.99 USD`.
3. Confirm the columns and pricing settings, including the rate or store currency when prompted. Search by SKU or handle and review the supplier amount, computed retail price, and flagged rows. Enter manual overrides as final store-currency amounts. An opted-in compare-at amount must be strictly higher than the final retail price after rounding. Resolve the row or skip it before downloading. Shopify specifies a higher compare-at price for displaying a sale. [Shopify sale pricing](https://help.shopify.com/en/manual/products/details/product-pricing/sale-pricing)
4. Select **Download Safe Shopify Update CSV** and **Download Shopify Rollback CSV**, then download the CSV or JSON audit and the offline **Download Client Sign-Off (.html)** report as needed. The audit records any applied currency pair and exact rate. Keep the matched files with the source export. Both carry the original title, handle, options, and SKUs for complete affected product groups. The rollback preserves original price text and any included compare-at and inventory cells, including explicit blanks. To update compare-at, use a baseline with that column. Unrelated columns such as description, tags, and images are omitted. [Shopify product CSV requirements and overwrite rules](https://help.shopify.com/en/manual/products/import-export/using-csv#overwriting-product-details-using-an-import-csv-file)

ImportMedic re-parses both downloads and replays the update followed by its matched rollback against the uploaded snapshot in the browser. For a Shopify admin import, check the destination store, current titles, handles, option names and values, prices, and any included quantities against the relevant snapshot. Pause if anything has changed. Use the rollback only for its matched update after checking for later catalog edits and stock movement. The Shopify import and overwrite confirmation are manual steps.

Each XLSX supplier slot starts with the workbook's first visible worksheet. If there are multiple visible tabs, open **Supplier worksheet** beside that supplier's filename and select the intended tab. Check the new headers and suggested mapping before confirming. An explicit selection binds that slot to the exact worksheet name independently of the other slots. Store XLSX SKUs as text to preserve leading zeros. Numeric and scientific-notation SKU cells, formulas in mapped key, price or quantity cells, and duplicate keys within a sheet require review. ImportMedic warns about formulas with missing cached values and never evaluates workbook formulas.

### Reprice bundles and kits

1. In **Build Update**, choose a platform, load a fresh catalog export and supplier cost sheet, and attach a **Bundle BOM sheet** for base store pricing. Use CSV or an XLSX file with one visible worksheet. Include `Bundle SKU`, `Component SKU`, `Quantity`, and optional `Assembly Cost`. Use exact SKUs and keep leading-zero Excel SKUs as text. Quantities must be positive whole numbers. Enter the assembly cost once per kit or repeat the same value across its component rows.
2. Confirm the supplier cost mapping and a cost-based retail rule, such as a multiplier. The rollup uses validated supplier costs and shows any fallback to an explicit baseline cost. A component found only in the supplier sheet can contribute its verified cost and remains unmatched for the native update. Each kit needs its own eligible catalog row. The BOM assembly costs and baseline component costs are in store currency. Any supplier conversion uses the existing confirmed manual FX settings.
3. Review **Bundle Cost Rollup** for each kit's old cost, new cost, components, and projected margin. Circular references, missing or unpriced components, invalid inputs, and nesting beyond five kit levels hold the native pair. Correct the source using the reported lines and rebuild. A proposed price below the rolled-up cost also holds the pair. Review the confirmed pricing rule and any sale price.
4. Download the verified native update and rollback for the selected platform, then check both in **Verify Update / Rollback CSV**. Keep the JSON audit and offline Client Sign-Off with the catalog, supplier, BOM, and CSV files. Compare the BOM and available file digests with the original and downloaded bytes. The replay checks exact recovery of the uploaded catalog cells. [Bundle BOM contract](docs/subsystems/shopify-price-diff.md#bundle-and-kit-cost-rollup)

Choose **Load Synthetic Kit BOM Demo** to try a nested example. Leaving the BOM field empty uses the regular supplier comparison.

### Compare two supplier pricebooks

1. Open **Supplier Delta** and choose **2-Sheet Delta** in the price workbench. Add the previous and new CSV or XLSX pricebooks, or choose **Load Synthetic Supplier Delta Demo**. For multi-tab Excel files, set **Previous worksheet** and **New worksheet** as needed.
2. Check each SKU and cost or price mapping. Map inventory on either side if needed. Compare amounts in the same currency. Review the signed changes and use **Cost Hikes**, **Cost Drops**, **Added**, **Removed**, and **Blocked** to inspect matching rows and source lines.
3. If duplicate SKUs or invalid mapped cells hold the CSV and sign-off, inspect the issue rows and download the JSON audit for review. Correct the files or mapping and compare again.
4. Keep **Supplier Delta CSV**, **JSON Audit**, and **Delta Sign-Off (.html)** with the original pricebooks. The HTML shows the top hikes and includes filters that work offline. Its footer records the source and CSV SHA-256 digests. The JSON audit records those digests and the SHA-256 of the actual downloaded HTML bytes. An XLSX input digest covers the whole original workbook. [Supplier Delta contract](docs/subsystems/supplier-delta.md)

### Track supplier cost creep across periods

1. In **Supplier Delta**, choose **Multi-Period Cost Creep (2–6 sheets)** and **Load Synthetic 4-Quarter Cost-Creep Demo**, or add two to six supplier CSV or XLSX files in oldest-to-newest order. Enter a unique label per slot and check each worksheet, SKU column, and cost column. Keep SKUs with leading zeros in Excel text cells.
2. Set **Cumulative creep threshold (%)**, which starts at `10`. The watchlist applies the inclusive threshold before rounding percentages for display. Review missing periods and consecutive hikes alongside the first and latest observed costs. For a margin comparison, add **Store Baseline CSV** with an exact SKU and a positive retail price in the same known currency as the supplier costs. Use **Cost currency** and **Baseline retail currency** for confirmed denominations. Both margins use the same supplied retail price.
3. Keep **Cost-Creep CSV**, **Audit JSON**, and **Vendor Negotiation Brief (.html)** with the original files. Open the brief locally to review the ranked hikes and charts. It uses the current Agency Sign-Off Branding and displays input and history CSV hashes. Verify the exact HTML bytes against the separate JSON audit. A held comparison retains the audit with the affected period and source row. The history CSV is for supplier review. Use **Build Update** with a fresh catalog export to prepare a store update. [Cost-creep contract and file custody](docs/subsystems/cost-creep.md)

### Prepare a catalog migration

1. Open **Migrate Catalog** in the price update workbench. Set **Source platform** and **Target platform**, then use **Choose source catalog CSV** or **Load Synthetic Multi-Variant Demo**. Check the **Target catalog preview**. Keep leading-zero SKUs as text when inspecting the files.
2. Read **Field Mapping & Unmapped Disclosure** and resolve blocking issues using their physical CSV lines. A Shopify variant priced at `20.00` with a compare-at price of `28.00` becomes a regular price of `28.00` and a sale price of `20.00` in WooCommerce or modern BigCommerce. BigCommerce creation files use modern `Product` and `Variant` rows. WooCommerce creation files leave IDs blank for the destination to assign.
3. Keep the original CSV with **Target Import CSV**, **Migration Audit JSON**, and **Migration Sign-Off (.html)**. Compare SHA-256 for the original and both generated files with **Migration file custody** and the JSON audit. The HTML footer records the source and target CSV hashes. Check the HTML itself against the separate JSON audit. For a held run, use the JSON audit and HTML to review the issues.
4. Review the destination's creation import settings and test a small batch in a staging store before authorizing a live import. Compare the resulting products, variants, prices, stock, and visibility with the reviewed file. The browser check covers the uploaded and generated bytes. [Supported formats, held runs, and destination settings](docs/subsystems/catalog-migrator.md)

### Update prices for one Shopify market

Use a Shopify product export containing `Price / <Market>`. In **Target price list**, choose that exact market. Enter final prices in the market's currency. If converting supplier currency, enter and confirm your own rate in market-currency units per one supplier-currency unit. The browser applies it before formulas, cost brackets, and rounding. Check the selected scope and applied rate in the review and audit. [Shopify international CSV columns](https://help.shopify.com/en/manual/products/import-export/using-csv#international-csv-columns)

The matched files carry the selected `Price / <Market>`, the same market's `Compare At Price / <Market>` if enabled, and the original identity fields and variant siblings for affected products. The base price, other markets, market inclusion, stock, and product content are omitted. Any retained or proposed fixed compare-at price must be above the final market price. Rows that need to turn a blank market value into a fixed amount require review. The rollback carries the exact original cell text. The paired replay checks the uploaded snapshot. Before either manual import, verify the exact market, currency, and affected groups in Shopify. Check current values against the matched update before applying its rollback. [Shopify overwrite rules](https://help.shopify.com/en/manual/products/import-export/using-csv#overwriting-product-details-using-an-import-csv-file)

### Price by cost bracket

Select **Tiered cost brackets** in **Pricing formula & rounding**. Add two to six tiers with strictly increasing positive upper limits and a final open-ended tier. Each tier uses a multiplier or percentage markup and can add a fixed fee in store currency. The rule matches on the exact cost after manual FX, before markup, floor, or rounding. A cost of `20.00` matches an upper limit of `20.00`, while `20.01` uses the next tier. With `2.5×` and `2.0×` in those tiers, **End in .99** gives `50.99` and `40.99` respectively. Check the matched tier in the diff, CSV and JSON audits, and Client Sign-Off HTML.

### Update existing WooCommerce products

Choose **WooCommerce** and try **Load Synthetic WooCommerce Demo**, or use a fresh export from the destination store. Match by exact SKU text. The native files carry changed simple products and variations with their original `ID`, `Type`, `SKU`, and `Parent`, plus `Regular price` and any enabled `Sale price` or `Stock` fields. The baseline needs a `Sale price` column when lowering regular prices and numeric tracked stock for rows included in a stock update. Attributes, descriptions, categories, tags, images, and metadata are omitted. Download both files together and inspect the variation IDs and parent references, prices, and included stock. [WooCommerce product CSV schema](https://woocommerce.com/document/product-csv-importer-exporter/#product-csv-import-schema)

The browser verifies both files against the uploaded snapshot. Use the pair with WooCommerce's built-in **Update existing products** importer in the same store after checking the current product identities and affected values. For rollback, compare the current values with the matched update and check for later price edits or stock movements first. [WooCommerce update instructions](https://woocommerce.com/document/product-csv-importer-exporter/#update-existing-products)

### Update existing BigCommerce products

Choose **BigCommerce** and **Load Synthetic BigCommerce Demo**, or use a fresh legacy Bulk Edit product export. Match by exact SKU text. The native files preserve `Item Type`, `Product ID`, `Product Name`, and the original `Product Code/SKU` or `Product SKU` heading. Standalone `Product` rows can carry `Price` and optional `Sale Price`. Eligible `Product` or `SKU` rows can carry mapped stock when the export confirms the corresponding tracking mode. The workbench holds grouped parent pricing because a change could flow through to variants. The legacy import treats SKU-row `Price` as read-only. [BigCommerce legacy product updates](https://support.bigcommerce.com/s/article/Updating-via-Import?language=en_US) · [Legacy export field names](https://support.bigcommerce.com/s/article/Legacy-to-Modern-Product-Transfer?language=en_US)

Download the matched files and inspect both in **Verify Update / Rollback CSV**. Read the original IDs and relationships with the proposed price and stock values. The files omit product descriptions, categories, images, and metadata. Review the current catalog values and the legacy importer mapping in your store before each manual import. Compare the current catalog with the matched update and check for later price edits or stock movement before rollback. [BigCommerce native CSV scope](docs/subsystems/bigcommerce-price-diff.md)

### Review batch impact and margins

After a catalog comparison, check **Batch Impact & Margin Summary** for price moves, average and range of gross margins, and the change in comparable stock when quantity is mapped. Margin uses a known landed supplier cost and the effective retail price, including a WooCommerce sale price when present. Select **Zero / Negative Margin Alert** to show affected SKUs in the diff. The offline Client Sign-Off HTML includes the batch summary for review before import.

The onscreen price-change column shows a sign and up to two decimal places. Calculations and the six-decimal audit values keep their existing precision.

Expand **Interactive Margin What-If** in the completed **Build Update** review. Compare **Current Rule** with **+5% Markup**, **FX +3% Buffer**, **.95 Rounding**, or a custom scenario. FX scenarios use the rate confirmed for the batch. Review the average margin, negative-margin SKU count, and total retail impact. Use **Apply Scenario** for an eligible result, then review the updated comparison and download the verified pair. The retail impact sums price changes across the affected catalog rows. [Scenario calculations and review rules](docs/subsystems/shopify-price-diff.md#margin-what-if-simulator)

### Resolve competing supplier offers

Check the mapping for each sheet and use the supplier label to identify each source in review. **Block conflicts** is the default. The comparison shows competing suppliers, their original row numbers, and raw values for an affected SKU while it holds the native pair. To resolve competing prices, select and confirm **Prefer lowest price**, **Prefer highest price**, **Prefer first supplier**, or **Prefer last supplier**. First and last follow the visible supplier order. Low and high compare supplier prices in the same currency before pricing adjustments. Review the selected source in the diff, the CSV or JSON audit, and the Client Sign-Off report. Correct unresolved inputs or skip the affected row before exporting.

### Update inventory quantity

**Inventory qty column (optional)** starts at **Leave unchanged**. For a single-location store, map a supplier stock column and use a fresh product CSV with **Inventory quantity** or **Variant Inventory Qty** as the baseline. Enter a nonnegative whole number. Blank, fractional, negative, or formula-derived quantities require correction or an explicit skip. A drop greater than **Maximum stock drop (%)**, 80% by default, or a drop from positive stock to zero needs review. Confirm a valid proposed quantity, override it, or skip the row. [Shopify product CSV reference](https://help.shopify.com/en/manual/products/import-export/using-csv)

When any supplier has stock mapped, both native CSVs include **Variant Inventory Qty** for complete affected product groups. The rollback keeps the original quantity text. The update preserves original values for unchanged siblings and variants whose selected supplier has no stock mapping. For stores with multiple locations, use [Inventory Sync](#prepare-a-shopify-inventory-update-for-one-location) with a Shopify inventory CSV.

### Reuse a supplier mapping

In the cross-border supplier mapper, open **Supplier mapping presets** and save a named preset after checking the column decisions, destination, currencies, rate, pricing rule, and rounding. When processing the next sheet, select and apply the preset yourself. Resolve missing or repeated headers and reconfirm the rate before building the catalog CSV. Presets stay in the current browser's local storage. Export or import their validated JSON to move the settings between browsers. The preset contains column names and settings only. [Saved supplier mapping presets](docs/subsystems/supplier-mapper.md#saved-local-presets)

For **Build Update**, use a Supplier Recipe file.

Once the columns are confirmed, enter a supplier label and select **Save Supplier Recipe (.json)**. A recipe holds the supplier's column names, price thresholds, and formula guard setting. Explicitly choosing a worksheet saves its exact name in a v6 recipe. Versions 1–5 still load. They support direct pricing, other pricing adjustments, manual FX or automatic compare-at, optional inventory or supplier conflict settings, and tiered pricing according to their version.

For the next batch, choose fresh files, select **Load Supplier Recipe (.json)** for the supplier, and verify the mapped fields before selecting **Confirm columns**. Remap any missing header or worksheet. Verify or replace a carried FX rate and confirm it again. Confirm a carried preference or store currency when prompted. Row overrides, skips, and confirmations apply to one batch.

### Carry store defaults to another session

Open **Workspace profile** and set the store name and currency. Select **Save Workspace Profile (.json)** to carry those settings, the platform, and the first supplier's guardrails and tiered pricing defaults. To reuse them, select the matching platform and choose **Load Workspace Profile (.json)**. Review the defaults before confirming the new batch. Keep a separate supplier recipe when you also need to reuse a mapping. Workspace settings stay in memory during the session and the downloaded JSON is the portable copy.

### Brand an offline sign-off

Open **Workspace profile** and expand **Agency Sign-Off Branding**. Enter **Agency name** and choose Forest, Navy, Slate, or Burgundy. Use **Prepared for** and **Contact email or note** if needed. Check the preview before downloading a Client, Campaign, Supplier Delta, Migration, or Inventory Sign-Off, a Vendor Negotiation Brief, a Reorder PO Pack, or the offline Catalog Hygiene report from the price workbench. The report includes the supplied branding as text and opens offline.

Save the Workspace Profile JSON to reuse the branding after navigating away. In the home workbench, complete a repair and open **Agency Sign-Off Branding** by the Bookkeeper export. Set the branding there or use **Load Workspace Profile (.json)** to bring in the same branding before downloading the Bookkeeper Sign-Off. [Branding and Workspace Profile contract](docs/subsystems/web-ui-seo.md#agency-sign-off-branding)

### Guard spreadsheet formulas

**Guard spreadsheet formulas (=, +, -, @)** is optional in most single-file repairs and always applied for Xero bank CSVs. The guard prefixes an apostrophe to formula-like text in the exported cells, preserves signed decimal values such as `-12.50`, and records each changed cell in the audit. The Shopify price workbench blocks the native pair if guarding would change a value carried into it. The audit remains available.

### Prepare a QuickBooks Online bank CSV

1. Open **QuickBooks Online Bank Preflight** from its guide or the home Accounting Workbench. Select a bank or payout CSV for one account and currency. If `03/04/2026` could mean March 4 or April 3, select the source's date order. Confirm which source column means money in when the source has bare `Credit` and `Debit` headings.
2. For `Date,Description,Amount`, deposits are positive and payments are negative. Parentheses such as `(125.50)` become `-125.50`. For `Date,Description,Credit,Debit`, the output follows Intuit's example. Payments use `Credit`, deposits use `Debit`, and the other cell stays blank. Review matching date, description, and signed amount lines before exporting. Resolve duplicates in the source and rerun.
3. Save the passing CSV parts and use **Download bank preflight audit** to keep their file fingerprints. Each part has at most 1,000 transactions and 350,000 bytes. In QuickBooks, select the intended bank or credit card account and verify the date and money-in/money-out mapping before importing each part. The download is a `.csv` file for Bank Transactions. Journal Entries use a separate import with journal numbers, account names, and debit and credit mappings. [Bank CSV preflight](docs/subsystems/platform-rules.md#quickbooks-online-bank-csv-preflight)

### Prepare Xero bank statements and FreshBooks expenses

On the home workbench, choose **Xero Bank CSV** for a single bank account's statement. Confirm the source **Date format** if a date such as `04/05/2026` could mean two different days. ImportMedic writes `YYYY/MM/DD` in `*Date` and puts incoming and outgoing transactions in the signed `*Amount` column. Use Xero's bank statement import screen to review the mapping, optional details, and date format. Source running balances are used in the local check and left out of the import CSV. [Xero bank statement CSV guidance](https://central.xero.com/0/article/Import-a-CSV-bank-statement)

Choose **FreshBooks CSV** for an expense file with one explicit currency and amounts of the same sign. Check that all rows describe expenses. FreshBooks' expense importer can omit positive amounts in a mixed-sign file, so ImportMedic holds that file for review. In FreshBooks, map `Vendor` to Merchant, `Notes` to Description, and match Date, Category, and Amount directly. Select the file's currency and year-first date format. The file retains the recorded tax fields for review. Apply taxes using the FreshBooks expense editor where needed. Signed transactions for Bank Reconciliation use a separate FreshBooks import flow. [FreshBooks expense imports](https://support.freshbooks.com/hc/en-us/articles/360001651111-How-do-I-import-expenses-from-a-file) · [FreshBooks Bank Reconciliation](https://support.freshbooks.com/hc/en-us/articles/6787282269325-How-do-I-add-edit-or-delete-manual-transactions-in-bank-reconciliation)

### Check a running bank balance

When a QuickBooks or Xero bank source has `Balance` or `Running Balance`, open **Running-Balance Chain Audit**. ImportMedic checks adjacent rows in exact minor units, such as cents for USD, and interprets same-day rows in the detected statement direction. Confirm the source date order and amount directions before relying on the check. A balance break or a chain the workbench cannot verify holds the CSV. Review the physical source lines and re-export the original statement or correct a confirmed transcription error. A line break inside a quoted description counts toward the file's physical line numbers.

The check measures consistency between the rows supplied. The opening balance is derived from the first transaction in time. Confirm the statement period and account balances against the bank, since omitted transactions outside the supplied range or gaps that cancel to zero can pass the arithmetic check. [Running-balance contract](docs/subsystems/csv-engine.md#running-balance-chain)

### Prepare a bookkeeper sign-off

Open the home workbench, select the platform, and repair the CSV. For a Stripe or PayPal reconciliation mismatch, review Gross, Fee, Net, and the expected Net on the original source line. Correct the source or re-export it from the provider before retrying. If you reopen a generic accounting CSV with confirmed PayPal signed fees, select the PayPal option under **Fee convention**. If multiple currencies prevent a QuickBooks bank export, use the counts and physical lines in **Mixed currencies block QuickBooks export** to locate transactions in the source. Prepare a separate input for each currency and check it again before using the bank layout.

In **Issues & Review**, use **Tax Reconciliation (Net + Tax == Gross)** to check whether the pre-tax subtotal plus tax equals gross on each applicable line. Even a one-cent difference holds the CSV. In a payment report, a fee-adjusted Net belongs to the separate fee check. Use **Duplicate Transaction Alerts** to compare the original line pairs for records that share a normalized date, exact signed amount, and applicable payee and description fields within compatible currency data. Confirm the transactions against the original records. The repair holds the CSV and keeps the flagged rows available for review. [Tax and duplicate checks](docs/subsystems/csv-engine.md#tax-and-duplicate-transaction-checks)

Use **Download Bookkeeper Sign-Off (.html)** to open or print the standalone report locally, including for a held CSV. It records the current repair state, source and platform, automatic and manual edit counts, physical CSV lines, exclusions, and totals by verified currency where available. Tax, duplicate, fee, currency, and running-balance evidence appears when applicable. Keep the current report with its source file and JSON audit. When the CSV is held, the report carries the original file fingerprint only.

### Categorize transactions and split inclusive tax

1. On `/`, open **Auto-Categorize Rules**. Choose **Load Synthetic SaaS & GCC/UK VAT Rule Pack Demo** or use **Choose Categorization CSV**. After a verified accounting repair with no manual edits or removed rows, **Use Current Source CSV** uses the original file bytes and physical lines when the headers are supported.
2. Add or reorder rules, or use **Load Rule Pack (.json)** to reuse a saved pack. Check the payee or description matches and confirm the account, tax code, gross amount direction, and any inclusive rate for the current transactions. Use **Save Rule Pack (.json)** to reuse the current rules locally.
3. Review the categorized percentage, unmatched and conflicting rows, calculated tax, and account summary by currency. Open a ready run's HTML sign-off offline and keep it with the source, rule pack, CSVs, and JSON audit. For a held run, use the audit's physical lines and rule IDs to resolve the issue. The CSVs and HTML stay withheld.

These CSVs are for bookkeeping review. Confirm the codes and rates against your chart of accounts and the transaction records, then use your accounting software's applicable import workflow. [Supported transaction inputs, rule pack, and output contract](docs/subsystems/categorization.md)

### Reconcile platform payouts against bank deposits

1. On `/`, open **Payout vs Bank Reconciler** and select **Load Synthetic Month-End Shopify Payout vs Bank Demo** or choose the two local CSVs. Prepare the platform summary with one completed payout per row and the actual net amount. Use the bank's posted date and signed amount, with deposits positive. Supply currency on both sources. If a file has no currency column, confirm its actual single currency before using a default for that file. Both values for any match must be the same currency.
2. Set **Settlement lag window (days)** to 0–10 calendar days, with 5 as the default. A bank deposit may post on the payout date through the last day of the window, inclusive. A match requires exact cents. When several exact candidates are connected across the two sources, the entire group stays in review even if a reference agrees. Review the physical lines, missing rows, and near amounts, including a one-cent shortfall.
3. Review the matched, unmatched, and ambiguous amounts separately for each currency. Download the **Reconciled Pairs CSV**, **Exceptions CSV**, **Audit JSON**, and branded offline **Month-End Sign-Off**. A run with exceptions can still include independently proven pairs. Keep the files for review and compare the SHA-256 fingerprints before resaving them. [Supported inputs, matching rules, and output files](docs/subsystems/payout-reconciliation.md)

### Reconcile customer returns, refunds, and restocks

1. On `/`, open **Accounting workflow > RMA Returns Reconciler** and select **Load Synthetic Multi-Currency RMA Demo** or choose **Orders CSV** and **Warehouse Inspection CSV**. Add **Refund Payouts CSV (optional)** to check recorded refunds. Prepare orders with one row per order and SKU, repeating the same whole-order paid gross across its SKU rows.
2. Review gross refunds, fees, and net refunds by currency. The gross refund cap applies before fees. Review positive restock quantities for explicitly resellable returns and the separate damaged and quarantined quantities. An omitted refund file leaves refund payouts unverified.
3. Download the **RMA Refund Ledger CSV**, **Resellable Restock CSV**, **Write-Off CSV**, **Offline Sign-Off HTML**, and **Audit JSON** from a passing run. On a hold, download the audit, check its original source lines, and rerun with corrected data. Use the files to review recorded refunds and proposed stock increments before any action in the payment or inventory system. [Source headers, matching rules, and review files](docs/subsystems/rma-reconcile.md)

### Audit VAT/GST rates and invoice sequences

1. On `/`, choose **VAT & Invoice Sequence Auditor** under **Accounting workflow**. Select **Load Synthetic Multi-Jurisdiction Demo** for UK, UAE, and KSA sample invoices, or set **Rate schedule** and choose your **Invoice Ledger CSV**. Use **Custom JSON** to apply your own rate schedule. The built-in EU preset uses France as an example at 20% standard and 10% reduced. Rates vary by member state.
2. Review gaps, duplicates, and date inversions within each observed invoice prefix. Check physical source lines, expected tax, and separate currency, jurisdiction, and tax-code totals. The audit checks invoice and credit-note signs, exact `Net + Tax = Gross`, and signed half-even tax rounding. Keep the defaults for strict checks. Turn on **Allow sequence gaps** or **Allow ±1 cent tax tolerance** only if applicable to the batch and review the recorded findings.
3. On **Filing pack ready**, download **VAT Filing Summary CSV**, **Verified Register CSV**, **Offline Sign-Off HTML**, and **Audit JSON**. Load a Workspace Profile or enter Agency Sign-Off Branding for the HTML. On **HOLD — review required**, download **Audit JSON** to review the issues and correct the sources. Use the outputs to review the ledger against the selected schedule before filing. [Ledger headers, schedules, and checks](docs/subsystems/vat-audit.md)

### Verify file fingerprints

Use **SHA-256 file fingerprints** in the price workbench to compare the baseline, supplier files, optional BOM, and available update and rollback CSVs with the JSON audit or Client Sign-Off HTML. An explicit XLSX worksheet selection is recorded alongside the original whole-workbook fingerprint. The single-file repair shows the source and available repaired CSV fingerprints with the same values in its JSON audit and Bookkeeper Sign-Off HTML. Hash the original files and the downloads before resaving them in a spreadsheet editor. A digest match verifies that the file bytes match the recorded fingerprint. Keep the audit or report with the files it references.

## Run a local batch from the command line

From the source checkout with its locked dependencies installed, use `npm run --silent repair-cli` for a batch on your machine or in your own CI environment. The CLI reads and writes files on the filesystem and makes no network requests. Installation uses npm separately.

```sh
npm run --silent repair-cli -- --mode repair --platform xero-bank fixtures/xero-bank/balance-verified.csv --out-dir ./batches/xero-demo
```

Use a separate output directory for each run. Completed explicit modes write `custody-manifest.json` alongside their available results.

| Mode | Use it to prepare |
| --- | --- |
| `repair` | A repaired CSV, JSON audit, and offline Bookkeeper Sign-Off |
| `price-diff` | A matched catalog or Amazon flat-file update and rollback, JSON audit, and offline Client Sign-Off where available |
| `verify` | A JSON inspection of a candidate file against its baseline, with optional matched rollback replay |
| `promo` | Matched sale launch and revert CSVs, JSON audit, and offline campaign sign-off |
| `supplier-delta` | A supplier review CSV, JSON audit, and offline delta sign-off |
| `migrate` | A creation CSV, JSON audit, and offline migration sign-off |
| `inventory-sync` | A Shopify inventory update and matched rollback for one location, JSON audit, and offline Inventory Sign-Off |
| `cost-creep` | A multi-period supplier history CSV, JSON audit, and offline Vendor Negotiation Brief |
| `purchase-order` | A supplier split PO pack with one CSV per chosen supplier, a consolidated summary, a JSON audit, and printable offline HTML |
| `reorder-forecast` | Replenishment thresholds for the PO planner, a JSON audit, and a branded offline forecast plan |
| `categorize` | A categorized transaction CSV, a per-currency account summary, a JSON audit, and offline Bookkeeper Categorization Sign-Off |
| `wholesale-sheet` | A buyer matrix CSV, printable buyer HTML, a selected-tier Shopify catalog CSV, and separate internal margin files |
| `catalog-hygiene` | Catalog diagnostics and branded offline HTML, plus one cleaned catalog and original-byte rollback per source when the batch passes |
| `reconcile-payouts` | Individually proven payout-to-deposit pairs, exceptions, a JSON audit, and branded offline Month-End Sign-Off for review |
| `landed-cost` | A shipment cost CSV, exact cent allocation audit, and branded offline Landed-Cost Sheet |
| `stock-transfer` | A warehouse pick list, guarded Shopify inventory update and rollback, per-SKU conservation audit, and branded offline transfer slip |
| `order-picklist` | A cross-channel warehouse pick list, exception and shortage review, JSON audit, and branded offline pick sheet |
| `rma-reconcile` | A refund ledger, resellable-only stock delta, damaged and quarantine ledger, JSON audit, and branded offline RMA sign-off for review |
| `vat-audit` | A VAT/GST filing summary and verified invoice register, JSON audit, and branded offline pre-filing sign-off |
| `mena-preflight` | Salla or Zid CSV parts, a SHA-256 audit, and an optional offline price check card and scoped rollback |
| `apply-patches` | Strict Salla or Zid preflight with explicit cell edits, a before-and-after audit, and the checked catalog parts and original rollback on a pass |
| `supplier-map` | A checked Salla, Zid, or Shopify Products CSV from a local supplier sheet, with column decisions and source-line findings in the JSON audit |
| `merge-files` | One merged CSV from 2–10 sources, an audit of the header and duplicate decisions, and file custody |
| `qbo-preflight` | Checked QuickBooks Online bank CSV parts, a transaction review audit, and file custody |
| `sheet-diff` | Keyed two-file comparison, diff CSV, standalone HTML, and JSON audit |
| `alt-text-audit` | Product image and SEO audit, with a matched alt-text update and rollback when eligible |

Exit `0` means the local run passed. Exit `2` means a hold, rejected candidate, or reconciliation with exceptions. The available files remain in the batch directory for review. Exit `1` means an argument, input/output, or execution error. The unsigned manifest lists the SHA-256 of the original input bytes and each emitted result. Keep it with the originals and outputs to check for byte changes.

For Salla or Zid, use `--mode mena-preflight --preset <salla|zid> --input <csv>` with an optional `--baseline <csv>` and a fresh `--out-dir <dir>`. Add `--strict` for the same whole-batch yellow hold as the browser. Without it, a run with yellow findings can export a partial set of passing rows. Red always holds the batch. [Preflight commands, split limits, and exit codes](docs/subsystems/cli-automation.md#mena-preflight)

Use `--mode apply-patches` to apply explicit cell edits and run strict preflight. Exit `2` keeps the audit and custody manifest for review. [Patch JSON, runnable example, and file names](docs/subsystems/cli-automation.md#apply-patches)

Use `--mode supplier-map` to map a local supplier file and price it using your rate and rule. Exit `2` retains the audit and custody manifest so you can correct the source or mapping and rerun. [Supplier mapping command and options](docs/subsystems/cli-automation.md#supplier-map)

Use `--mode merge-files` with repeated `--source` flags, and `--mode qbo-preflight` with `--input` for one bank or payout CSV. Both modes keep the audit and manifest on exit `2`. [Merger command](docs/subsystems/cli-automation.md#merge-files) · [Bank preflight command](docs/subsystems/cli-automation.md#qbo-preflight)

Use `--mode sheet-diff --baseline <csv|xlsx> --updated <csv|xlsx>` for a two-file comparison or `--mode alt-text-audit --source <csv> --platform <shopify|salla|zid|woocommerce>` to review product images. Both modes need a fresh `--out-dir <dir>` and keep the JSON audit and custody manifest on exit `2`. [Spreadsheet diff command](docs/subsystems/cli-automation.md#sheet-diff) · [Image audit command](docs/subsystems/cli-automation.md#alt-text-audit)

Pass a saved Supplier Recipe JSON to `price-diff` with its supplier file. Review the current mapping, worksheet, and any currency or conflict settings before confirming them for this batch. For earlier single-file scripts, omitting `--mode` preserves `--platform`, the CSV stream on stdout or `--output`, and the optional `--audit` JSON. [CLI commands, options, and exit codes](docs/subsystems/cli-automation.md)

For an Amazon Price & Quantity batch, run `price-diff` with `--platform amazon` and a single proposal file. Use the actual downloaded pair as inputs for `verify` with the original baseline. [Runnable Amazon TSV and CSV example](docs/subsystems/cli-automation.md#amazon-price-diff)

For a reorder batch, use `--mode purchase-order` with one inventory CSV and one to three supplier catalogs. Set the location, worksheet, and supplier policy for the current files. [Runnable PO split and hold examples](docs/subsystems/cli-automation.md#purchase-order)

Use `--mode reorder-forecast` with `--velocity <csv>` and `--supplier-lead-time <csv|xlsx>` to calculate the thresholds first. Exit `2` leaves the audit and custody manifest. [Forecast commands and M22 handoff example](docs/subsystems/cli-automation.md#reorder-forecast)

For a bookkeeping review batch, use `--mode categorize` with a transaction CSV and `--rules <rules.json>`. Compare the CSV and HTML bytes against the audit before resaving the downloads. [Runnable categorization and hold examples](docs/subsystems/cli-automation.md#categorize)

For a wholesale batch, use `--mode wholesale-sheet` with a catalog CSV, tier options, and optional landed cost and MAP input. Check the audit and custody manifest for a hold or compare the ready outputs byte for byte with their reported hashes. [Runnable wholesale and hold examples](docs/subsystems/cli-automation.md#wholesale-sheet)

For a catalog audit, use `--mode catalog-hygiene` with `--platform` and `--source`. Add a second catalog to compare identities across the files. Check the source lines and available output hashes before using the results. [Runnable catalog hygiene and hold examples](docs/subsystems/cli-automation.md#catalog-hygiene)

For month-end reconciliation, use `--mode reconcile-payouts --payouts <csv> --bank <csv>`. Check the lag and currency settings against the supplied files. Exit `0` means every eligible payout and incoming bank deposit reconciled with zero exceptions. Exit `2` keeps the pairs CSV, exception queue, JSON audit, offline sign-off, and custody manifest for review. [Runnable clean and exception examples](docs/subsystems/cli-automation.md#reconcile-payouts)

For a landed-cost run, use `--mode landed-cost --invoice <csv|xlsx>` with the target currency, allocation method, duty basis, and shipment charges in target-currency cents. Exit `2` leaves the audit and custody manifest for review. [Runnable allocation and hold examples](docs/subsystems/cli-automation.md#landed-cost)

For a warehouse transfer, use `--mode stock-transfer --baseline <csv>` and set the donor and recipient locations, reserve, and target. Add an optional CSV or XLSX rules sheet for individual SKU and location pairs. Exit `2` leaves only the audit and custody manifest. [Stock-transfer commands and options](docs/subsystems/cli-automation.md#stock-transfer)

For an order pick list, pass one to three `--order <channel>=<csv>` arguments to `--mode order-picklist` and add `--stock <csv>` to check availability. Exit `0` can include an explicitly scoped partial pick. Exit `2` keeps the review files and withholds the actionable CSV and HTML. [Order pick list commands and outputs](docs/subsystems/cli-automation.md#order-picklist)

For a returns batch, use `--mode rma-reconcile --orders <csv> --inspection <csv>` with optional `--refunds <csv>`. Exit `2` leaves only the audit and custody manifest. [Runnable RMA reconciliation and hold examples](docs/subsystems/cli-automation.md#rma-reconcile)

For a VAT/GST batch, use `--mode vat-audit --ledger <csv>` with exactly one of `--vat-preset <uk|uae|ksa|eu-france|au|demo>` or `--rate-schedule <json>` and a fresh `--out-dir <dir>`. The optional flags are `--allow-sequence-gaps`, `--allow-one-cent-tolerance`, and `--workspace-profile <json>`. Exit `2` leaves only `vat-audit.json` and the custody manifest. [Runnable VAT audit and hold examples](docs/subsystems/cli-automation.md#vat-audit)

```sh
npm run --silent repair-cli -- --mode vat-audit --ledger fixtures/m30/invoice-ledger.csv --vat-preset demo --out-dir ./batches/vat-demo
```

## Verify local processing

1. In the browser's Network panel, select the page document and check for `connect-src 'none'`, `worker-src 'self'`, and `form-action 'none'` in its Content Security Policy. Preview serves the policy from the same `_headers` file included in the release build.
2. Clear the Network panel and use the synthetic demo. Review the diff and download the update, rollback, audit, and Client Sign-Off report. A first run can load a bundled worker or other static asset from the site origin. Check that these are static asset requests and that no file data leaves the browser. Open the sign-off file locally for offline review.
3. Open both native CSVs in a text editor. Compare the affected variants and options with the baseline, final prices and any quantities with the audit, and the rollback's original cell text with the source export. For compare-at or inventory updates, inspect restored blanks where present. For a cross-currency run, check the applied rate and final currency in the audit.

## Screenshots

M2 screenshots of the price update workbench with a synthetic Shopify export and supplier workbook.

![Scoped Shopify price update on desktop](docs/reports/screenshots/m2/desktop-shopify-diff.png)

[Flagged 60% price drop](docs/reports/screenshots/m2/desktop-shopify-flagged.png) · [Mobile price diff](docs/reports/screenshots/m2/mobile-shopify-diff.png)

The single-file repair workbench in a local desktop browser run with synthetic data.

![Shopify CSV repair diff on desktop](docs/reports/screenshots/desktop-shopify-diff.png)

[Mobile repair screenshot](docs/reports/screenshots/mobile-diff.png)

## Architecture

```mermaid
flowchart LR
  A[Local catalog CSV, supplier sheets, and optional bundle BOM] --> B[React workbench]
  B --> C[Supplier merge and diff in local Web Worker]
  C --> D[Matched native CSV pair, audits, and offline sign-off]
  E[Local CSV] --> F[Repair workbench]
  F --> G[Repair engine in local Web Worker]
  G --> H[Repaired CSV, audits, and offline bookkeeper sign-off]
  I[Original catalog CSV and candidate CSV] --> J[Verify Before Import]
  J --> K[Safety checks, exact cell changes, and fingerprints]
  L[One local catalog CSV and campaign settings] --> M[Sale Campaign Pack]
  M --> N[Matched launch and revert, audit, and offline sign-off]
  O[One local catalog CSV] --> P[Migrate Catalog]
  P --> Q[Target creation CSV, migration audit, and offline sign-off]
```

Vite bundles the workbenches and prerenders the public guide pages as static HTML. The guides have no client JavaScript entry. The browser reads file bytes and builds downloads in memory. React provides the workbench, Papa Parse handles CSV, and fflate with fast-xml-parser reads XLSX worksheet data. [Subsystem contracts](docs/subsystems/README.md)

## Build and checks

```sh
npm run typecheck
npm test
npm run test:fuzz
npm run build
npm run test:e2e
```

GitHub CI installs the locked dependencies and runs type checking, unit tests, seeded fuzz tests, and the build on pushes and pull requests. It also exports the committed public source and typechecks from that directory. The browser suite runs against the local production preview with installed Microsoft Edge. Use `npm run dev` for development.

For Cloudflare Pages, build into `dist/` with `SITE_URL` set to the approved HTTPS origin. The build default `https://importmedic.example` is for local use. For GitHub Pages, the manually triggered workflow builds with `VITE_BASE=/import-medic/` and `SITE_URL=https://otiapois.github.io`. Both builds list the public guides, home, and Price Update Studio in the sitemap. Other workbench route pages carry `noindex,follow`. [Deployment and indexing contract](docs/subsystems/commercial-and-seo.md#static-routes-and-indexing)

To prepare a source snapshot from a Git checkout, use `npm run export:public -- <targetDir>` with a new or empty destination. The exporter verifies committed `HEAD` files, including the three manuals, the CI and Pages workflows, and production source with names such as `local-settings.ts`. Its public path allowlist keeps research, internal tasks, logs, and scratch material out of the snapshot. Keep the exclusion tokens `local`, `draft`, `scratch`, `temp`, `tmp`, `backup`, `cache`, `research`, `internal`, `private`, `secret`, and `secrets` out of new public fixture filenames. Run `npm run typecheck` and `npm run build` from the exported directory with the locked release dependencies. Release changes are listed in the [changelog](CHANGELOG.md).

## 中文简介

**ImportMedic** 是一款纯浏览器本地运行、零文件上传的跨境电商表格处理与财务对账工具（同时提供本地离线 CLI），面向 Shopify、Shopify Markets、WooCommerce、BigCommerce、Amazon Seller Central 以及 QuickBooks / Stripe / PayPal / Xero / FreshBooks 记账表格场景。所有解析、计算与回滚文件生成都在用户本机内存和 Web Worker 中完成，页面启用严格内容安全策略（`Content-Security-Policy: connect-src 'none'`），商品价格表、成本表和银行流水不会上传到任何外部服务器。

### 核心功能模块

- **双表差异比对与商品图片审核（v3.9.0）**按原始键值比对两份 Excel 或 CSV，查看新增、删除和单元格变化。可另行检查商品图片替代文本、链接与 SEO 描述，对合格的空白图片描述生成英文或阿语建议。 [中文操作说明](README.zh-CN.md#比较两份-excel-或-csv-文件)
- **供应商表列映射（v3.6.0）**识别中文、阿语和英文表头，根据手工输入的汇率和定价规则计算零售价。核对映射与重复项后，可下载供 Salla、Zid 或 Shopify 使用的 CSV。 [中文操作说明](README.zh-CN.md#供应商表列映射与换汇定价)
- **多平台安全改价与逐字节回滚（Build Update & Rollback）**：将 Shopify / Shopify Markets / WooCommerce / BigCommerce / Amazon 商品导出表与 1–3 份供应商 CSV/XLSX 对比，支持成本倍率、毛利率、阶梯成本档、人工汇率换算、套装 BOM 成本汇总及毛利 What-If 模拟；每次导出均成对生成**更新 CSV** 与**逐字节可回滚 CSV**，以及可离线打开的签字 HTML 报告。
- **导入前独立核验（Verify Before Import）**：上传原始导出表与待导入/回滚 CSV，在不重建批次的情况下独立校验 SKU 身份、允许改动的列、商品分组规则与 SHA-256 指纹。
- **Salla / Zid 商品目录预检（v3.3.0）**在本机按所选配置检查新 CSV，按文件、物理行号、SKU 和商品变体定位问题。通过后下载带 UTF-8 BOM 的分卷文件。提供旧表时，可核对可验证的价格变化。 [完整中文操作说明](README.zh-CN.md#salla--zid-商品目录预检)
- **VAT/GST 税率与发票编号审计（v3.0.0）**按选定税率表核对发票和贷项通知单，按原编号前缀查缺号、重复和日期倒序，并按币种、税务辖区和税码分开汇总。通过后可下载汇总 CSV、明细 CSV、审计 JSON 和可离线打开的会计师复核报告。遇到阻断项时可下载审计 JSON 查看原始行号。 [完整中文操作说明](README.zh-CN.md#vatgst-税率与发票编号审计)
- **退货、退款与库存核对（RMA Returns Reconciler，v2.9.0）**在本机比对原订单、仓库验收表和可选的退款流水，按币种核算退款总额、退货处理费和实退金额，检查扣费前的累计退款是否超过原订单实收。可再次销售的商品计入建议入库量，破损和隔离商品另列台账。核对通过后可下载复核 CSV、审计 JSON 和离线签字报告。未提供退款流水时，仍可核对退货数量和仓库处置，退款待核。
- **多仓调拨规划（Stock Transfer，v2.8.0）**：面向 Shopify 2–8 个仓库的「All states」库存导出，按可用库存与安全预留自动规划跨仓调拨，严格遵守两端箱规与最小调拨量，逐 SKU 证明全网在手库存守恒，输出拣货单、可打印调拨单 HTML 及带现存校验的更新/回滚 CSV。
- **到岸成本分摊（Landed Cost Calculator）**：按货值、重量、体积（CBM）或件数，使用 BigInt 最大余数法将运费、保险、清关港杂和 FOB/CIF 关税精确分摊到每个 SKU，零分钱漂移，结果可直接衔接到改价或批发价目表。
- **库存同步与补货采购单（Inventory Sync & Reorder PO Pack）**：支持单仓安全库存预留、零库存阈值和上限同步；根据补货点与多供应商报价自动按供应商拆单生成采购单 CSV 与离线汇总包。
- **商品目录去重与条码体检（Catalog & Barcode Hygiene）**：支持单表或跨平台双表检测 SKU 大小写冲突、共享条码及 GS1 Mod-10 条码校验位（EAN-8 / UPC-A / EAN-13 / GTIN-14），并保护前导零不被破坏。
- **B2B 批发价目表与促销活动包（Wholesale Line-Sheet & Sale Campaign）**：生成 1–5 阶批发报价与严格对买家隐藏成本/毛利的离线报价单；支持折扣促销及一键还原 CSV 生成，跌破底价或成本时自动拦下。
- **财务表格修复、自动分类与回款对账（Bookkeeper Workbench）**：支持记账规则自动分类与含税 VAT/GST 精确拆税、月末平台回款与银行流水按币种独立对账，以及 QuickBooks / Stripe / PayPal / Xero / FreshBooks CSV 编码与公式注入防护。

### 本地运行

环境要求：Node.js 24 及自带 npm。

```sh
npm ci --ignore-scripts --cache .vite/npm-cache
npm run build
npm run preview -- --port 4173 --strictPort
```

启动后在本地浏览器打开 `http://127.0.0.1:4173/shopify-price-update-diff`，即可使用内置合成示例数据体验全部流程；命令行批处理用法见 [CLI 文档](docs/subsystems/cli-automation.md)，各模块详细规则见 [子系统合同](docs/subsystems/README.md)。

## License

[MIT](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
