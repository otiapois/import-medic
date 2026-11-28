# Shopify Stock Transfer

Use **Inventory Sync > Stock Transfer** in Price Update Studio at `/shopify-price-update-diff`, or run the same planner with `--mode stock-transfer`. It works locally from an inventory snapshot and optional transfer rules. [Planner](../../src/core/stock-transfer/engine.ts) · [CLI flags and examples](cli-automation.md#stock-transfer)

## Inventory and rules inputs

- Export **All states** from **Products > Inventory** for two to eight locations. The CSV needs `Handle`, `SKU`, `Location`, the variant's option value columns, and `On hand (current)`. Use exact, case-sensitive SKU and location text, including leading zeros in SKUs. A SKU needs the same handle and option values across locations, and a variant needs the same SKU. Shopify's **Available** export uses location names as columns. Choose **All states** to get a separate row per location and on-hand guards. [Shopify inventory CSV formats](https://help.shopify.com/en/manual/inventory-and-locations/setup/inventory-csv)
- The planner uses a numeric `Available` or `Available (not editable)` cell. With no Available column, it derives `On hand (current) − Committed − Unavailable` only when both subtracted quantities are supplied explicitly. `Committed`, `Unavailable`, and `Incoming` also accept Shopify's ` (not editable)` suffix. Incoming stock stays outside the calculation. Every supplied inventory state needs a nonnegative whole number. Blank and `Not stocked` quantities, insufficient evidence, or states that contradict `On hand (current)` need review. [Shopify inventory states](https://help.shopify.com/en/manual/inventory-and-locations/fundamentals/inventory-states)
- An optional rules CSV or XLSX uses `SKU` and `Location` to identify an existing snapshot row. Add any of `Safety Reserve`, `Target Stock`, `Case Pack`, and `Min Transfer Qty`. Blank rule cells use the run's settings. Check header spelling because unexpected rules columns hold the plan. Reserve and target may be zero. Case pack and minimum transfer need to be at least one. Store worksheet SKUs and locations as text. A single visible worksheet loads automatically. When there are several, choose the exact name. Donor and recipient selections refer to existing locations. A move requires corresponding inventory rows for that SKU at both ends.
- Duplicate SKU and location pairs, missing or ambiguous identity, unknown locations in the selections or rules, negative or fractional stock, and invalid rule values such as a zero or negative case pack hold the plan. Check the audit for the source, physical CSV line or worksheet row where available, and the affected field.

## How quantities are chosen

The defaults are zero for reserve and target and one for case pack and minimum transfer. A donor's usable surplus is `Available − max(Safety Reserve, Target Stock)`, floored at zero. A selected recipient's deficit is `Target Stock − Available`, floored at zero. All quantities use exact whole-unit arithmetic. A move draws from the donor surplus and never fills beyond the recipient's deficit.

The planner works through SKUs and recipients in a stable order. It prefers the largest remaining usable donor surplus and breaks ties by location name in JavaScript code-unit order. A CLI donor priority list can replace this order and must list every selected donor once. A location can play both roles within the same run, and each individual lane connects distinct locations.

Each move respects the larger of the two minimum transfer quantities and is divisible by both endpoint case packs. For example, packs of 4 and 6 require multiples of 12. If the smaller of surplus and deficit is 15, at most 12 can move on that lane. If the minimum transfer is 13, that lane has no qualifying move. The audit reports the remaining deficit by SKU and location after eligible moves. Use these quantities to review where replenishment is still needed.

## Files and local verification

| File | Contents |
| --- | --- |
| `warehouse-transfer-manifest.csv` | The pick list columns are `Transfer ID`, `SKU`, `From Location`, `To Location`, `Transfer Qty`, `Donor Before`, `Donor After`, `Recipient Before`, and `Recipient After`. Before and after values show Available stock for each move. The CSV neutralizes spreadsheet formulas. Import identifiers as text to preserve leading zeros. |
| `transfer-inventory-update.csv` | Changed location rows with the original `On hand (current)` text and the projected `On hand (new)` quantity. |
| `transfer-inventory-rollback.csv` | The same rows with the update's projected quantity as the guard and the exact original current quantity text as `On hand (new)`. |
| `warehouse-transfer-slip.html` | Offline, printable pick slip grouped by origin and destination, with pick checkboxes and print page breaks per lane. It uses shared Workspace Profile branding and a strict content security policy, with no scripts or external assets. |
| `stock-transfer-audit.json` | Run settings, source issues, planned moves, unmet deficits, local verification, and SHA-256 fingerprints for the input and available output files. |

The paired native files use both changed ends of each move and preserve the supplied Shopify identity fields. Separate inventory states, metadata, and any pending `On hand (new)` instruction from the snapshot are outside the pair's write scope. Temporary Available changes from the plan are applied as matching deltas to the two on-hand quantities. For a baseline cell `0007` and an on-hand proposal `9`, the update uses `0007,9` in the guard and write columns and the rollback uses `9,0007`.

Read `conservation` in the audit to compare the exact on-hand `before`, `after`, and `drift` values per SKU across the uploaded locations. These values are decimal strings. The planner checks that the serialized update and rollback reproduce the planned change and restore the exact source quantity text under the two current-value guards. Use `custody.baseline`, `custody.rules` when supplied, and `custody.outputs` to find the SHA-256 and byte count for each source or emitted artifact. A rules fingerprint covers the whole workbook. Recompute the hashes before editing or resaving a download. The CLI custody manifest also fingerprints the audit itself.

A completed plan with no moves can still show unmet deficits and offers the audit, a header-only pick list, and the slip. A hold retains the audit with diagnostics and withholds all CSVs and the slip. The CLI writes a custody manifest for both outcomes.

The conservation and rollback checks apply to the uploaded snapshot and the generated bytes. Shopify validates current inventory during import and may accept one row while rejecting another. Review the Shopify import summary and reconcile both sides of every lane, the physical movement, and any subsequent inventory changes against a fresh export before using the matched rollback. Keep both on-hand columns populated to retain Shopify's current-stock comparison. [Shopify inventory import validation](https://help.shopify.com/en/manual/inventory-and-locations/setup/inventory-csv)
