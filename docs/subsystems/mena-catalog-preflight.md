# Salla / Zid Catalog Preflight

Open **Check Salla / Zid CSV** from the task launcher or choose **Salla / Zid Catalog Check** under **Verify Update / Rollback CSV** in Price Update Studio. The direct task URL is `/shopify-price-update-diff#task=salla-zid`. Select **Store** and **Choose new CSV**. Use **Choose previous CSV** for an optional price comparison. **Try 10-Row Realistic Trap Sample** loads synthetic current and prior files, including Arabic text, SKU `00419`, and the `XG-120` price change from `299.50` to `289.50` SAR. The browser and CLI process files locally. [CLI command and examples](cli-automation.md#mena-preflight)

Browser preflight parses local files in a dedicated same-origin Worker. The progress display counts parsed data records, and cancel ends the current run. A browser that cannot start the Worker can run the same checks synchronously on the main thread. [Browser and Worker contract](web-ui-seo.md#catalog-worker-and-language)

## Local CSV profiles

The profiles accept comma-delimited UTF-8 CSV with one header row and an optional UTF-8 BOM. Each input can be up to 25,000,000 bytes and 100,000 data records. Preflight also caps each input at 250,000 physical line breaks and 2,000,000 comma characters before parsing. Use one exact spelling per field. You can mix the listed English and Arabic spellings and keep a different column order. The export preserves the input header names, column order, and extra columns. A missing required header or two aliases for the same field holds the batch. Save the source as UTF-8 before retrying another encoding.

| Field | Salla `salla-v1` | Zid `zid-v1` | Local requirement |
| --- | --- | --- | --- |
| Product name | `Product Name` or `اسم المنتج` | `Arabic Name` or `اسم المنتج بالعربي` | Required |
| Price | `Price` or `السعر` | `Price` or `السعر` | Required |
| SKU | `SKU` or `رمز المنتج (SKU)` | `SKU` or `رمز المخزون (SKU)` | Required |
| Variant | `Variant` or `الخيار` | `Option` or `الخيار` | Optional |
| Size | `Size` or `المقاس` | `Size` or `المقاس` | Optional |
| Weight | `Weight` or `الوزن` | `Weight` or `الوزن` | Optional |
| Supplier SKU | `Supplier SKU` or `رمز المورد` | `Supplier SKU` or `رمز المورد` | Optional |
| Quantity | `Quantity` or `الكمية` | `Stock` or `المخزون` | Optional |
| Images | `Images` or `صور المنتج` | `Images` or `صور المنتج` | Optional |
| Currency | `Currency` or `العملة` | `Currency` or `العملة` | Optional for preflight. Supply it in both files to verify a price change. |

Zid allows the exact lowercase text `infinite` for its stock field. Keep numeric prices in a separate column from currency and leave any text-only SKU formatting intact in the source.

Before importing, confirm the store's active template, column mapping, and create or update settings in its admin. The local profiles check the fields above. For Salla's new product-import flow, the help guide accepts CSV or XLSX up to 100 MB and describes confirming mappings for arbitrary column names. The 5 MB limit in ImportMedic is a conservative default for its output parts. It applies to the local CSV workflow. Checked 2026-11-29 against the Salla guide updated 2026-11-24. [Salla Help Center guide to the new import flow](https://help.salla.sa/article/استيراد-المنتجات-التجربة-الجديدة/nn2cwjg0e40thkq0tqjs442h)

Zid accepts CSV or XLSX with distinct templates for creating and updating products. Its new-product requirements include quantity, publishing, tax exemption, shipping, and whether the product has options, in addition to the product name in Arabic and price. Download and check the correct Zid template for the planned import. Checked 2026-11-29 against the Zid guide updated 2026-10-28. [Zid Help Center import and export guide](https://help.zid.sa/ar/products/import-export)

## Review results and split limits

Each issue records its source filename, physical record-start line, and column, plus the SKU and variant where available. The header is line 1, and line breaks in quoted cells count toward physical line numbers. The audit keeps up to 500 detailed findings per source, with red findings first, then yellow and green. It records the total and omitted count. Use the original source to recover damaged SKU, size, and title values. Image checks inspect the URL and separator syntax locally. Check reachability and mapping in the platform during the manual import process.

| Result | Examples | Export behavior |
| --- | --- | --- |
| Red, `BLOCKER` | Missing required headers or values, duplicate SKUs, broken image URLs or separators, and invalid or negative numeric prices or quantities | A red finding holds the whole batch. Catalog and rollback CSVs are withheld. |
| Yellow, `REVIEW_REQUIRED` | Currency or units in price cells, Excel date-like sizes, scientific-notation SKUs, conflicting supplier SKU and variant or weight evidence, and suspicious Arabic text corruption | Browser and `--strict` CLI runs hold the batch. The default CLI can export passing rows and records the excluded rows in the audit. If every current row is excluded, the run holds. Correct and recheck yellow rows before using them. |
| Green, `SAFE_AUTO_FIX` | UTF-8 BOM in the exported CSV, preservation of leading-zero SKUs, spacing cleanup around valid comma-separated image URLs, and spreadsheet formula protection | Only safe changes are applied to rows eligible for export. Review unchanged and safely adjusted counts separately. An added file BOM leaves the cells of healthy rows unchanged. |

Each part repeats the original headers and uses UTF-8 with a BOM. Bytes are counted after serialization, including the three BOM bytes, repeated headers, quoting, and CRLF line endings. A part must be strictly below its byte ceiling, which defaults to 5,000,000 bytes. The CLI also accepts a positive row ceiling and leaves it unset by default. Exported rows retain their source order, and the sum of the part row counts equals the count of passing current rows included in the export. A row too large to fit with the header and BOM holds the batch. ImportMedic re-parses each candidate part and checks the intended cell values before allowing export.

A batch can emit at most 1,000 current-catalog parts and 50,000,000 bytes across those parts, including each repeated BOM and header. A batch exceeding either limit holds the catalog and rollback CSVs. Use a larger part limit or preflight a smaller source batch.

## Homepage variant checks

The default homepage can check extra supplier columns that explicitly link variants. Repeated, exact `Product ID` values group a flat sheet at its first row. A `Parent ID` or `Parent SKU` can link child rows to one explicit product or SKU record. Recognized Arabic identifier headers are also supported. Check the current store template and mapping before importing these columns.

The homepage compares used `Variant` or `Option`, `Size`, and `Weight` fields within each provable group. Review duplicates and missing option values at their source rows. The title check requires an identifiable anchor. The regular name, SKU, and price checks still apply per row. All active holds withhold the shop-ready CSV and XLSX.

The homepage also normalizes the two Arabic-Indic digit families in recognized monetary and inventory fields, then runs the catalog price and stock checks. A Zid `Stock` or `المخزون` cell can retain the exact `infinite` token. Image checks use link syntax locally. Confirm image reachability and permissions during store import. [Homepage guardrails](platform-rules.md#homepage-catalog-guardrails)

## Inline repair

Supported findings on current-file records offer a correction inside the review. Each edit matches the exact existing cell at a physical CSV line and literal header. Embedded line breaks in the target cell require source-file correction.

| Patch kind | Supported correction |
| --- | --- |
| `missing-price` | Enter the known price as an unsigned decimal using ASCII digits and a period as the decimal separator. An explicitly entered zero is valid. The engine retains the supplied text, including decimal precision. |
| `duplicate-sku` | Apply an offered suffix to a later duplicate. The first physical row keeps its SKU, and the suffix skips occupied SKUs, including those in a supplied previous file. |
| `strip-currency` | Confirm removal of the exact `SAR` or `ريال` token from a valid numeric price with no conflicting currency code. The numeric text stays exact. |
| `image-separator` | Apply an offered comma separator when the links and their boundaries are unambiguous. |

Use the active cell and row counts and undo or redo to review your edits. Preflight rechecks each accepted edit and holds the batch while any red or yellow finding remains. A stale or invalid edit is rejected. Recover ambiguous values from the original source and recheck the CSV. Keep the edit audit with the original CSV. The inline rollback restores that exact input snapshot. The historical price rollback uses the optional earlier catalog to restore eligible prices. [Offline patch command and hold behavior](cli-automation.md#apply-patches)

## Prices, rollback, and SHA-256

The comparison uses eligible current and prior rows with the same exact SKU, variant, size, weight, and explicit currency. Check the two file names, version labels, and source lines before using the old and new prices. A fact-check card is a historical file comparison. Open the store, campaign, and video separately to complete the checklist. A structurally invalid prior file produces zero matched rows. If both files are structurally valid, independently eligible rows can still match when other rows fail. The comparison discloses incomplete coverage.

| File | Contents and availability |
| --- | --- |
| `salla-v1-part-001.csv` or `zid-v1-part-001.csv`, and subsequent numbered parts | Checked current rows from a full or scoped pass. Every part has the same headers, BOM, and configured limits. |
| `mena-catalog-rollback.csv` | One UTF-8 BOM CSV with the current checked header and cells for eligible changed rows, with the prior exact text in the Price field. The rollback is omitted on a hold, when there is no eligible change, or when the scoped file exceeds the configured limits. Review the file and select the intended update fields in the store. |
| `mena-catalog-original-rollback.csv` | Byte-for-byte copy of the current input for a passing inline repair. This snapshot can contain the original findings. Keep it for local recovery. |
| `mena-catalog-inline-audit.csv` | Exact physical line, column, patch kind, before and after values, and inverse values for active edits. Review it in the browser after making edits or save it from a passing CLI patch run. Use it for local review and recovery. |
| `importmedic-before-after-diagnostic.html` | Offline diagnostic summary with an audit of active edit values. |
| `price-change-factcheck.html` and `price-change-factcheck.json` | The offline version comparison is available when a previous CSV is supplied, even with zero eligible changes. The A4/Letter print layout shows up to 12 price changes and can omit cells unsuitable for print. The JSON keeps all eligible comparisons. The card includes four checkboxes (**Store CSV**, **Product Page**, **Promo Caption**, and **Video Subtitles**) and uses a restrictive content security policy with no scripts or external URLs. A held batch can still provide review evidence for matched prices. |
| `mena-catalog-audit.json` | Available after a completed run, including a hold. Records the preset, findings, counts, and SHA-256 fingerprints for the supplied files and available outputs. |
| `custody-manifest.json` | The CLI records each exact input and emitted output, including the audit itself, by byte length and SHA-256. |

The browser **Download Ready Pack** bundles the available files as `salla-v1-ready-pack.zip` or `zid-v1-ready-pack.zip` when the batch passes. You can also save individual files. On a hold, use **Download Audit JSON** and, with a previous CSV, **Download Printable Fact-Check Card** or **Download Fact-Check JSON** to review the comparison. Compare the audited hashes with the exact downloads before resaving the CSVs in a spreadsheet editor. A local pass checks the supplied files. Catalog updates and any recovery still depend on the destination store's mapping, import settings, and live product data.
