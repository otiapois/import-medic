# Warehouse Pick List

Choose **Build Warehouse Pick List** from **What do you need to do?** or open **Inventory Sync > Warehouse Pick List** in Price Update Studio. The direct task URL is `/shopify-price-update-diff#task=order-picklist`. **Try Synthetic Shopify + WooCommerce + Salla Demo** loads four orders, three SKUs, and 11 units against a synthetic stock snapshot. SKU `00123` has five units to pick, two from Shopify and three from WooCommerce, with seven available at bin `B-02`. Files are processed locally in the browser or CLI. [Core engine](../../src/core/order-picklist/engine.ts) · [CLI options and examples](cli-automation.md#order-picklist)

## Prepare each order CSV

Choose the channel explicitly for each of one to three comma-delimited CSVs. Use fresh order data scoped to this warehouse and include only the units still due to ship. Filter canceled, fulfilled, and out-of-scope orders at the source. A partially shipped order needs its remaining quantity verified upstream. Keep one row per order and SKU within each channel and supply the order ID on every row. If the original order legitimately has multiple lines for the same SKU, reconcile them in the source first and prepare one verified row. Duplicate imports and blank order IDs hold the batch.

Use one of these header sets. Header matching ignores case and surrounding spaces. Keep SKU and order IDs as text so leading zeros stay intact. For the canonical set, `Bin`, `Location`, or `Bin/Location` supplies an optional pick bin, and `Line ID` supplies explicit line identity.

| Channel | Order ID, SKU, and remaining quantity columns |
| --- | --- |
| Any selected channel | `Order ID`, `SKU`, `Qty` |
| Shopify (`shopify-orders`) | `Name`, `Lineitem SKU`, `Lineitem quantity` |
| WooCommerce (`woocommerce-orders`) | `order_id`, `item_sku`, `item_quantity` |
| Amazon (`amazon-orders`) | `order-id` or `amazon-order-id`, `sku`, and `quantity-to-ship`. A prefiltered file with `amazon-order-id` can use `quantity-purchased` when the purchased units are all still due to ship. |
| Salla (`salla-orders`) | Use the canonical set above. |

- **Shopify.** Its order export can put additional items on separate rows with some fields blank. Verify the order association and write an explicit order ID on each item row before importing it here. Keep the remaining quantity as `Qty` when the source's line item quantity includes shipped units. [Shopify order CSV structure](https://help.shopify.com/en/manual/fulfillment/managing-orders/exporting-orders#order-export-csv-structure)
- **WooCommerce.** Choose a flat one-row-per-item export and map the SKU and item quantity to dedicated columns. Flatten any JSON or pipe-delimited item data upstream. [WooCommerce order export formats](https://woocommerce.com/document/ordercustomer-csv-export/) · [WooCommerce flat item field mapping](https://woocommerce.com/document/customer-order-csv-import-suite/)
- **Amazon.** The documented merchant-fulfilled Unshipped Orders Report is tab-delimited. Convert it locally to comma CSV and preserve `order-id`, `sku`, and `quantity-to-ship`. Include only positive remaining quantities. When purchase and shipment counts are supplied as corroborating evidence, the engine checks their consistency with the remaining quantity. [Amazon Unshipped Orders Report](https://developer-docs.amazon/sp-api/docs/report-type-values-order#unshipped-orders-report)
- **Salla.** Use a custom order export and flatten it to the canonical columns. Verify that the file gives one row per order and SKU with the outstanding quantity. [Salla custom export templates](https://help.salla.sa/article/-%D8%AA%D8%AE%D8%B5%D9%8A%D8%B5-%D9%82%D9%88%D8%A7%D9%84%D8%A8-%D8%AA%D8%B5%D8%AF%D9%8A%D8%B1-%D8%A7%D9%84%D9%85%D9%86%D8%AA%D8%AC%D8%A7%D8%AA-%D9%88%D8%A7%D9%84%D8%B7%D9%84%D8%A8%D8%A7%D8%AA/jf2d62affb13khcfqkg76i1s)

Optional status evidence can hold a batch. Accepted nonblank status values are `unfulfilled`, `not fulfilled`, `unshipped`, `awaiting shipment`, and `ready to ship`, ignoring case and surrounding spaces. Shopify fulfillment and line status also accept `pending`. WooCommerce order status also accepts `processing` or `wc-processing`. Filter upstream even if the file has a status column.

| Format | Optional evidence fields |
| --- | --- |
| Canonical | `Status` or `Order Status`, plus `Fulfillment Status`, `Line Status`, and `Quantity Shipped` |
| Shopify | `Fulfillment Status`, `Lineitem fulfillment status`, `Cancelled at` or `Canceled at`, `Fulfilled at`, `Lineitem requires shipping`, and `Financial Status` |
| WooCommerce | `order_status` |
| Amazon | `order-status`, `item-status`, `quantity-shipped`, and `fulfillment-channel` |

Shopify evidence of cancellation, completed fulfillment, an item that requires no shipping, or a refunded, partially refunded, voided, or expired financial status holds the batch. Amazon accepts `merchant` or `MFN` as optional fulfillment-channel evidence.

## Stock, bins, and batch scope

An optional warehouse stock CSV has `SKU` and `Available Qty` with an optional `Bin`. Use one row per exact SKU, including explicit zero quantities. `Available Qty` means the available units this batch can pick from this warehouse at the snapshot time. Account for reservations for other work, damaged units, and other unavailable stock before preparing the file. When units are already reserved for this batch, verify that the supplied quantity still represents what the team can pick for it. The workflow checks this one snapshot and cannot reserve stock or reflect later changes. Without a snapshot, the pick list is a demand summary and leaves stock and remaining quantities blank.

Order quantities are positive whole units. Stock quantities are nonnegative whole units. Quantities use up to 64 ASCII digits. SKU and order ID text is preserved. SKU matching is exact and case-sensitive across channels and stock. A nonblank stock bin supplies the pick bin when the order rows agree with it. If the stock bin is blank or unavailable, the supplied order bins must agree. Conflicting bins or duplicate stock identities hold the batch. Blank order or SKU identities, duplicate channel/order/SKU triples, conflicting explicit line IDs, scientific notation in SKUs, and invalid or ambiguous input also hold the batch regardless of the shortage setting.

For each SKU with a stock snapshot, the workflow compares the combined demand with its available units. A SKU absent from the snapshot has zero verified units for planning and goes to shortage review with an unverified stock basis. A listed zero quantity retains its listed stock basis. By default, any shortage holds the full batch. **Allow a pick list for fully stocked SKUs only** is off initially and resets when a source or channel changes. If enabled, the full demand and all source lines for each short SKU go to the shortage ledger. The plan picks every requested unit for the fully covered SKUs only, and at least one such SKU is required for a partial pick list.

The audit retains exact quantities and the channel, order ID, and physical CSV line of each source record. A ready batch includes every validated demand unit. For a partial batch, picked units plus the full demand of the excluded SKUs equal total validated demand. For example, five requested units and four available create a one-unit shortage and exclude all five requested units for that SKU from the pick list. Review the shortage ledger before fulfilling orders that include excluded items.

## Downloads

| File | Contents |
| --- | --- |
| `unified-warehouse-picklist.csv` | `Bin`, `SKU`, `Total Units to Pick`, `Channel Breakdown`, `Available Stock`, `Remaining After Pick`, and `Order Count`. Rows sort by exact bin and SKU text, with empty bins first. The exported text uses spreadsheet formula protection. Import SKU columns as text to preserve leading zeros. Keep the exceptions CSV and audit with this file so its scope and stock basis stay visible. |
| `picklist-exceptions.csv` | Review reasons and available source references, including structural failures and shortages. It also records the demand, stock basis, and output scope. |
| `picklist-shortages.csv` | Offered when shortages have traceable stock and demand evidence. It lists affected source lines, SKU totals, and shortage quantities. |
| `order-picklist-audit.json` | Status, stock basis, source lines, demand and scope totals, and SHA-256 fingerprints of the input files and emitted results. |
| `warehouse-pick-sheet.html` | Offline single-page A4 or Letter sheet with pick checkboxes and Workspace Profile branding. It shows up to 12 eligible rows. Rows that exceed the print field budget may also be omitted. Check the scope and omission notice, and use the full CSV for the complete pick list. |

A full hold keeps the available exception and shortage diagnostics and audit. The pick CSV and printable HTML are withheld. The CLI also writes `custody-manifest.json` for ready, partial, and held runs, with a SHA-256 hash of the audit. Compare hashes with the original input and output bytes before editing the files. Offline HTML uses a strict content security policy and carries no scripts or external resources.
