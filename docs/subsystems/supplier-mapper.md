# Cross-border supplier mapper

Open the supplier mapper in Price Update Studio at `/shopify-price-update-diff#task=supplier-mapper`. Use **Try the 1688-to-Salla demo** for the ten-row synthetic example, or choose **Supplier CSV or XLSX** for your own batch. For XLSX, select **Supplier worksheet**. The browser and offline CLI use the same engine and work without uploading the file or requesting exchange rates. [Entry pages](commercial-and-seo.md#static-routes-and-indexing) · [CLI command](cli-automation.md#supplier-map) · [Mapper engine](../../src/core/supplier-mapper/engine.ts)

## Source and mapping

- Use a comma-delimited UTF-8 CSV with an optional BOM, or select an exact visible worksheet in an XLSX workbook. Use one header row and at least one data record. The limits are 25,000,000 input bytes, 100,000 data records, and 512 header columns. CSV also has limits of 250,000 line breaks and 2,000,000 comma characters. Store spreadsheet SKU and barcode identifiers as text to preserve leading zeros.
- Choose `salla-v1`, `zid-v1`, or `shopify-products`. SKU, name, and supplier cost mappings are required. The exported Salla headers are based on `SKU`, `Product Name`, and `Price`. Zid uses `SKU`, `Arabic Name`, and `Price`. Shopify uses `Variant SKU`, `Title`, and `Variant Price` with its product identity and relevant variant fields. Optional columns use the chosen profile's names. [Header definitions](../../src/core/supplier-mapper/headers.ts) · [Salla and Zid local profiles](mena-catalog-preflight.md#local-csv-profiles)
- Examples of supplier headers include `货号`, `SKU编码`, `商品名称`, `成本价`, `رمز المنتج`, `اسم المنتج`, `الكمية`, `Item Code`, `Product Title`, `Cost`, and `Image URL`. A recognized native spelling is `exact`. A recognized synonym or normalized spelling is `alias`. A fuzzy candidate is a suggestion for an `unmapped` column. Competing columns and populated unmapped columns need explicit mapping or exclusion. Review mapping decisions by one-based source column number so duplicate header text stays distinguishable.
- The mapper trims and collapses extra spaces in titles and vendor names. It deduplicates supported comma-separated tags and variant lists by keeping the first spelling of each value. The demo includes duplicate lists, leading-zero SKU `00881`, and Arabic and English product names. Salla and Zid have no tag field in these local profiles. The demo explicitly excludes that column for those destinations. Shopify can carry tags.
- Exact or normalized duplicate SKUs hold the batch. Near-duplicate SKUs and duplicate or near-duplicate titles retain source-line warnings. Near comparisons group values that differ in spacing or punctuation. Rows and SKU text stay distinct in the export. Source diagnostics use the physical CSV record-start line or XLSX row.

## Cost-to-retail pricing

Select the source currency (`CNY`, `USD`, or `EUR`) and the destination currency (`SAR`, `AED`, or `USD`). Enter the number of destination currency units per source currency unit. A populated source currency column must agree with the selected source currency. Choose a markup multiplier or a target margin.

| Rule | Retail before rounding |
| --- | --- |
| Positive markup multiplier | Supplier cost × exchange rate × multiplier |
| Target margin from 0% to below 100% | Supplier cost × exchange rate ÷ (1 − target margin ÷ 100) |

The engine uses exact integer arithmetic without intermediate cent rounding. The default rounds the final positive price to the nearest cent, with half cents rounded up. The `.95` and `.99` options round up to the first matching ending at or above the unrounded retail price. Whole-unit rounding is available for SAR and rounds half units up. A cost of `12.50 CNY` at `0.52 SAR` per CNY and a multiplier of `2` gives `13.00 SAR` with the default rounding.

## Saved local presets

In **Supplier mapping presets**, give the current settings a name and save them. Choose and apply the preset to a later sheet explicitly. Each saved header must match the current spelling and identify a single source column. Fix a missing or repeated header or remap the current sheet before building. Check that the saved exchange rate is still correct for this batch.

Export a preset as JSON to share the settings or move them to another browser. The [preset codec](../../src/core/supplier/preset-codec.ts) strictly validates `version: "importmedic-supplier-preset-v1"`, `name`, `target`, `pricing`, and `mappings`. The mapping list identifies each header by name and its destination field or `ignore`. The pricing object holds the currencies, FX rate, rounding, and multiplier or target margin. Presets store settings and header names only, in `localStorage` for the current site origin. The downloaded JSON is the portable copy. **Build Update** continues to use its own [Supplier Recipe](shopify-price-diff.md) format.

## Review and download

Select **Build supplier CSV** after reviewing the mapping and pricing inputs. A ready result lets you use **Download mapped CSV** to save `<target>-supplier-map.csv` encoded as UTF-8 with BOM. The engine re-parses the output bytes, compares the projected cells, and checks the destination's local profile before exposing the file. Salla and Zid output the destination currency in the Currency column. Shopify prices use the selected destination currency, which you should confirm against your store's settings.

A completed CLI run provides `supplier-map-audit.json` with source and mapping decisions, pricing inputs, physical-line findings, and SHA-256 for the source and available output. A blocked result withholds the catalog CSV and its hash. Review the audit, correct the source or column decisions, and rerun. The local profile checks the generated file. Before importing it manually, verify your store's current template, required fields, mapping, and create or update settings.
