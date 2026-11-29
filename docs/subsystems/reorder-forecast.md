# Lead-Time & Safety Stock

Open **Inventory Sync > Lead-Time & Safety Stock** in Price Update Studio at `/shopify-price-update-diff`. Use **Choose Velocity CSV** and **Choose Supplier Lead-Time File**, or select **Synthetic Seasonal Lead-Time Forecast Demo**. The workbench recalculates when the files, selected worksheet, or defaults change. Review the risk counts, sortable rows, and any issues before taking the thresholds to **Reorder PO Pack**. [Forecast engine](../../src/core/reorder-forecast/engine.ts) · [CLI options and examples](cli-automation.md#reorder-forecast)

## Inputs and stock evidence

| Input | Required fields | Optional fields |
| --- | --- | --- |
| Sales velocity CSV | `SKU`, `Units Sold`, either `Period Days` or `Lookback Days` | `Location`, either `Available Stock` or `Available` |
| Supplier lead-time CSV or XLSX | `SKU`, `Lead Time Days` | `Location`, `Safety Buffer Days`, `Target Cover Days` |

For Excel, keep identifiers in text cells and use a visible worksheet. The browser selects it automatically for a workbook with exactly one visible sheet. Choose **Supplier worksheet** when there are several. The CLI requires an exact visible worksheet name for XLSX. Preserve leading zeros, case and spacing in identifier text. The forecast holds unsafe identifiers, including formula-like strings, scientific-notation SKUs, and numeric or formula identifier cells in Excel.

Use decimal whole numbers from 0 through 9,007,199,254,740,991. The sales period must be at least 1. Missing or blank supplier buffer and target-cover fields use the batch defaults of 7 and 14 days, respectively. Supply zero explicitly to use a zero-day buffer or target cover. Use one header for each field.

If the velocity CSV has no accepted stock header, every row uses an assumed available stock of zero. The result and audit record the assumption, and the printable plan discloses it. If a stock header is present, every row must provide a valid value. An empty, negative, or fractional stock value holds the run with its source line. Supply actual available stock before relying on the forecast for purchase quantities.

## Location matching and holds

An explicit sales location matches the exact SKU and location in the supplier file first. If that key is absent, a supplier row with a blank or absent location can supply the lead time and settings for the requested location. When the sales location is absent, a sole named supplier match supplies both the settings and its location. A sole generic supplier match keeps the result unscoped. Multiple named matches, or a mixture of generic and named matches for an unscoped sales row, require the location in the sales file.

Duplicate SKU and location keys within either input or after resolving the locations hold the run. Missing supplier matches and a mixture of scoped and unscoped output rows also hold the run. A valid supplier schedule may include unused rows. Correct the reported issues at their physical CSV lines or XLSX row numbers and recalculate.

## Calculation and risk

The forecast engine's `buildReorderForecast` calculates from the exact rational demand `d = unitsSold / periodDays` with `BigInt` arithmetic. Rounded display values never enter the threshold calculations.

| Measure | Calculation |
| --- | --- |
| Lead-time demand | `ceil(d × leadTimeDays)` |
| Safety stock | `ceil(d × safetyBufferDays)` |
| Reorder point | Lead-time demand plus safety stock |
| Target stock | `max(reorderPoint, ceil(d × (leadTimeDays + targetCoverDays)))` |
| Days of cover | `available × periodDays / unitsSold`, rounded to one decimal with ties to even. Zero sales produce a null value, displayed as **No sales**. |

Separate demand ceilings can put the reorder point above a single ceiling of the combined lead and cover window. The maximum keeps the target at least as high as the reorder point. For one unit sold over three days and one day each of lead, buffer and target cover, lead-time demand and safety stock each round up to 1, so the reorder point and target are both 2. For days of cover, `0.25` rounds to `0.2` and `0.75` to `0.8`. A threshold above the safe integer limit holds with `threshold-out-of-range` and the exact value in the issue.

| Risk | Meaning |
| --- | --- |
| `SLOW_MOVER` | Zero units sold and positive available stock. |
| `CRITICAL` | Available stock is at or below lead-time demand, including zero sales with zero available stock. |
| `WARNING` | Available stock is above lead-time demand and at or below the reorder point. |
| `HEALTHY` | Available stock is above the reorder point and the SKU has sales. |

## Handoff, print, and file custody

| File | Contents |
| --- | --- |
| `replenishment-thresholds.csv` | RFC 4180 thresholds with `SKU`, `Available`, optional `Location`, `Reorder Point`, and `Target Stock`, in that order. The forecast holds identifiers that would require spreadsheet formula escaping so the planner receives the exact SKU and location text. Keep SKU columns as text when inspecting the file. |
| `reorder-forecast-audit.json` | Settings, result rows, stock evidence, source issues, and SHA-256 fingerprints. A hold retains the audit for review. |
| `replenishment-forecast-plan.html` | Branded offline Replenishment Forecast Plan with the thresholds and risk review. The compact demo is designed for one A4 or Letter page. Print styles wrap long cells, keep rows together, and repeat table headings when longer plans paginate. |

Use the thresholds CSV directly as the inventory CSV in **Reorder PO Pack**. Select the exact location if the file lists more than one. Supply one to three supplier cost catalogs that match the exact SKUs. The planner uses the exported row-level thresholds, qualifies stock at or below its reorder point, applies minimum order quantities and case packs, and assigns suppliers under the selected policy. Review the resulting orders before sharing them. [Reorder PO Pack routing and order quantities](purchase-order.md)

Compare `custody.velocity`, `custody.supplier`, and any `custody.workspaceProfile` against the original file bytes. The supplier fingerprint covers the entire workbook and records `requestedSheet` and `selectedSheet` separately. The offline plan prints the input and thresholds CSV hashes in its footer. Check `custody.outputs.csv` and `custody.outputs.html` against the emitted bytes before resaving. A hold withholds the CSV and HTML and leaves `custody.outputs` empty. The CLI also writes an unsigned `custody-manifest.json` that fingerprints all emitted files, including the audit. [CLI custody contract](cli-automation.md#file-custody)

Browser processing and downloads stay local. The offline plan uses the current Agency Sign-Off Branding, escapes source and brand text, and uses a restrictive content security policy. It loads no scripts or external resources. CLI batches read and write local files. [Agency Sign-Off Branding](web-ui-seo.md#agency-sign-off-branding)
