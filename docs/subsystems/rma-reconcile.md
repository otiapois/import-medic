# RMA Returns Reconciler

Open **Accounting workflow > RMA Returns Reconciler** in the Accounting Workbench on `/`, or run `--mode rma-reconcile` on a local checkout. Choose the local CSVs or click **Load Synthetic Multi-Currency RMA Demo**. Keep the review files with the original orders, inspection results, and refund records for the accounting and warehouse teams. Apply any approved refund or inventory changes in the system that maintains those records. [CLI flags and examples](cli-automation.md#rma-reconcile)

## Prepare the sources

| Source | Required headers | Additional headers |
| --- | --- | --- |
| Orders and original payments | `Order ID`, `SKU`, `Qty Sold`, `Paid Gross`, `Currency` | |
| Warehouse inspection | `RMA ID`, `Order ID`, `SKU`, `Returned Qty`, `Grade` | |
| Refund payouts, optional file | `Refund ID`, `Refund Amount`, `Restocking Fee`, `Currency` | `RMA ID` or `Order ID` or both. Each row must supply at least one of those values. |

Header names can appear in any order and are compared case-insensitively after trimming outer whitespace. Unknown, empty, or repeated headers hold the run. Orders and inspections each need at least one data row. Match IDs and SKUs as exact, case-sensitive text and retain leading zeros.

- **Orders.** Use one row per order and SKU. On a multi-SKU order, repeat the same whole-order payment and currency on each row. The reconciler counts that payment once. Supply quantities as positive whole units.
- **Inspection.** Use a unique RMA ID on each inspection row. Match the order and SKU, enter a positive whole-unit quantity, and use the grade `resellable`, `damaged`, or `quarantined`. Cumulative returns for the order and SKU must stay within the original sold quantity.
- **Refunds.** Use a unique Refund ID for each payout. An RMA can have multiple distinct payouts. A refund identified only by Order ID can match only when the order has one candidate RMA. When both IDs are present, they must refer to the same inspection. Use positive or zero decimal amounts with up to two fractional digits and enter an explicit zero if there is no fee. Supply the gross refund before the fee. The fee must be between zero and the gross amount, inclusive.

Enter money as plain decimals such as `100.00` or `0` and quantities as digits such as `3`. Use at most 64 integral digits. Enter an explicit currency code from ImportMedic's supported two-decimal ISO 4217 set on each payment and refund row. The calculations use exact integer cents, group amounts by currency, and use no exchange rates. ISO 4217 specifies minor-unit precision by currency. [ISO 4217 currency codes](https://www.iso.org/iso-4217-currency-codes.html)

## Review the reconciliation

The refund check compares the sum of gross refunds across all matched RMAs for an order with the original paid gross. Net refund equals gross less the restocking fee. For an order paid 100.00, a gross refund of 100.01 holds even when fees lower the net refund below 100.00. Duplicate RMA or Refund IDs, excess returned quantities, refund currency conflicts, ambiguous or missing source matches, unknown grades, and malformed source data also hold the batch. The audit records the affected original source lines where available. Physical lines include line breaks inside quoted CSV fields.

Look for `over-refund` and `over-return` when reviewing exceeded limits. The audit reports duplicate source identities as `duplicate-rma-id` or `duplicate-refund-id`, and inconsistent links or amounts as findings such as `ambiguous-refund-order`, `currency-mismatch`, or `fee-exceeds-refund`.

Only `resellable` inspection rows produce positive stock increments. `damaged` and `quarantined` rows go to the write-off ledger for review. A passing run produces a header-only refund ledger when refund evidence is absent or the supplied refund file contains headers only. The audit distinguishes those two cases. Any zero payout figures describe the supplied records, with actual payout activity unverified when the source was omitted.

## Files and fingerprints

| File | Contents |
| --- | --- |
| `rma-refund-ledger.csv` | One row per RMA with recorded refunds. Columns are `RMA ID`, `Order ID`, `SKU`, `Disposition`, `Currency`, `Refund Gross`, `Restocking Fee`, `Net Refund`, `Refund IDs`, `Orders Lines`, `Inspection Line`, and `Refund Lines`. List-valued cells carry JSON arrays. `Orders Lines` links to the original line for the RMA's SKU. |
| `rma-restock-delta.csv` | Positive increments for resellable returns. Columns are `RMA ID`, `Order ID`, `SKU`, `Restock Qty`, `Orders Line`, and `Inspection Line`. Use the delta as a warehouse review file. |
| `rma-writeoff-ledger.csv` | Damaged and quarantined inspection rows. Columns are `RMA ID`, `Order ID`, `SKU`, `Returned Qty`, `Disposition`, `Orders Line`, and `Inspection Line`. |
| `rma-audit.json` | The run status and source issues, exact refund totals by currency, received and disposition quantities, refund source presence, verification, and SHA-256 custody. |
| `rma-reconciliation-sign-off.html` | Offline review of per-currency amounts and warehouse disposition, with original input and review CSV fingerprints. Use **Agency Sign-Off Branding** or load a Workspace Profile to customize its header. The file opens locally with a restrictive content security policy and has no scripts or external assets. |
| `custody-manifest.json` | CLI receipt with the hashes of input and emitted file bytes, including the audit and an input Workspace Profile when supplied. |

The review CSVs guard formula-like text. Import identifier columns as text when opening them in spreadsheets to retain leading zeros. The browser makes the audit available on a completed hold and withholds all three CSVs and the HTML. The CLI also writes the custody manifest on a hold.

The audit's `summary.refundSource` records `provided` or `omitted`. Its `summary.byCurrency` lists paid gross, refund gross, restocking fees, and net refunds as strings of integer cents. Read `orderChecks` for the cap comparison and original SKU lines across the whole order and `returnChecks` for the sold and returned quantities by order and SKU.

`custody.inputs` records `orders`, `inspection`, and `refunds` when supplied. `custody.outputs` records available `refundLedger`, `restockDelta`, `writeoffLedger`, and `html` artifacts. Each fingerprint includes the filename, byte length, and SHA-256 digest. Compare the original files and the downloads with these digests before changing them.

The browser and CLI use the pure TypeScript entry point [`reconcileRma`](../../src/core/rma-reconcile/engine.ts). It accepts `{ orders, inspection, refunds?, branding? }`, where each source has a `filename` and its original `Uint8Array` `bytes`. It returns a `Promise<RmaResult>` with status `ready` or `blocked`.
