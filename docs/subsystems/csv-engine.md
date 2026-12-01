# Subsystem: Core CSV Repair Engine (`src/core/`)

`repairCsv(bytes, filename, platform, options?)` runs in the browser and Node with no file, storage, or network access. `applyManualCellEdits(bytes, filename, platform, options, edits)` runs the same pipeline on the original bytes with the supplied changes. The caller keeps the accumulated edit list. Edits use the original 1-based physical CSV line and either the original or canonical header. `getSourceColumn(platform, sourceHeaders, column)` resolves a canonical issue column to its original header.

## Repair result

- `sourceHeaders` and each row's `before` contain the decoded original cell strings. `headers` and each row's `after` describe the selected output schema. Removed records have a separate audit entry with their physical line, raw text, reason, and rule code.
- `issues` contains stable IDs, severity, code, physical line, column, raw value, replacement where applicable, editability, and a local rule page path. A multi-line record uses the physical line on which it starts. `RECOGNIZED_RULE_IDS` lets the SEO catalog check its diagnostic codes against the engine.
- `changes` records normalized headers, manual edits, changed cells, and projected columns. Structural issues such as malformed quoting, duplicate headers, and excess cells have `editable: false`. These require a change to the source file or selected options.
- `needsManualReviewCount` counts unresolved errors. `canDownload` allows errors that are still represented in the output and blocks structural errors or unresolved decisions that make conversion unsafe. Blocked results have an empty `repairedCsv`. The issue and change records remain available for an audit.
- `roundtripCheck` reports whether a candidate export was checked, how many auto-fixes the checked bytes would still need, and how many review items remain in those bytes. The check compares the exact output cells and unresolved rule codes after UTF-8 encoding, parsing, and validation as the target schema. QuickBooks's generated date format and credit/debit convention and the payment source's fee convention are fixed for this validation pass. Any mismatch blocks export.
- Stripe or PayPal `reconciliation-mismatch` holds the CSV and records the physical source line, Gross, Fee, Net, expected Net, and the applicable fee convention. A mixed-currency bank projection adds `currencySplit` with the explicitly identified currencies and their physical source lines in first-seen currency order. The workbench and sign-off derive the counts from those lines.
- `options.formulaGuard` opts into spreadsheet formula protection for the repaired CSV. The engine prefixes risky text with an apostrophe, keeps plain signed decimals such as `-12.50`, and validates the guarded bytes with the same platform roundtrip. `formulaGuard.neutralized` lists each exported change using the original physical line, column, exact before, and exact after. If guarded output fails verification, the proposed changes appear under `formulaGuard.blocked` and no CSV is offered. Both audit formats record the distinction.

## Decoding and quoting

The engine decodes strict UTF-8 and BOM-marked UTF-8 or UTF-16LE with `TextDecoder`. It falls back to Windows-1252 when BOM-free, NUL-free bytes fail strict UTF-8 decoding. Unsupported UTF-16BE/UTF-32, malformed BOM-marked encodings, and decoded NUL bytes block export. Windows-1252 smart quotes, en/em dashes, and nonbreaking spaces are normalized with cell-level audit entries.

Papa Parse handles CSV quoting and supplies the record boundaries used to measure physical lines. The engine accepts mixed record separators and preserves the original newlines embedded in quoted cells. Export uses UTF-8 without a BOM, LF record separators for Shopify and CRLF for the accounting profiles, with Papa Parse quoting and doubling embedded quotes.

## UTF-8 inspection and transcoding

The [encoding inspector](../../src/core/encoding/mojibake-inspector.ts) checks UTF-8 with or without a BOM, UTF-16LE and UTF-16BE, Windows-1256, and Windows-1252. It can recognize comma, semicolon, and tab input. BOM-free bytes that fail UTF-8 and fit either Windows code page require an explicit choice. An ambiguous delimiter also needs confirmation. Overrides must still pass decoding and CSV checks. The source file limit is 16 MiB.

The audit identifies likely mojibake, such as `cafÃ©` and `Ø³Ø¹ÙˆØ¯ÙŠ`, for review. Possible reversals are evidence. Conversion preserves the actual decoded cell text, including whitespace, embedded line breaks, and leading-zero identifiers such as `00123`.

Ready output is comma-separated UTF-8 CSV with a BOM. The engine re-parses the candidate and requires exact headers, row order, and decoded cell values. Invalid decoding, unsafe CSV structure, or spreadsheet-formula risk holds the CSV. The original bytes and any emitted CSV have separate SHA-256 fingerprints. CSV delimiter and record separators can change during conversion. Import SKU and other identifier columns as text when opening the result in Excel. [CLI options and artifacts](cli-automation.md#transcode-utf8)

### Homepage intake and review exports

The homepage confirms encoding and delimiter before choosing a platform. BOMs, unambiguous UTF-8, and recognizable UTF-16 are supported. Ambiguous Windows code pages or multiple viable delimiters require a saved source copy with an explicit format. Malformed quoting remains attached to the original physical row or inclusive range until a corrected source is uploaded. Other rows can still be reviewed and corrected without releasing this hold.

Review cards, the review workbook, and the audit's `issues` all use the same final blockers. A blocker includes the physical row and its source column when known. The optional `columnIndex` is zero-based and identifies the exact source cell for an inline edit. Unsafe spreadsheet formula text in retained headers or cells holds the export. Plain signed decimal amounts remain intact.

Available clean CSV and XLSX artifacts use the same checked output cells. The original backup downloads the unchanged input bytes, original filename, and source MIME type. A workbook backup keeps every sheet and all source formulas.

## Running-balance chain

QuickBooks and Xero bank repair checks `Balance` or `Running Balance` on the source before projecting to the target columns. A generic bank statement can use either profile when its date and amount columns match that profile's supported source schema. Each balance is interpreted as the balance after that row's transaction. The amount must be signed under the source's confirmed convention. The verifier uses exact integer minor units for the explicit supported currency, such as cents for USD, whole yen for JPY, and three decimal places for KWD and BHD. With no currency column, it uses two decimal places and reports an unspecified currency. Values requiring rounding at the applicable precision hold the chain.

The verifier determines ascending or descending order from distinct normalized dates. It checks older balance plus the newer row's signed amount against the newer balance for each adjacent pair. In a descending file the older row appears next. Equal dates use the physical order within the detected direction. A date reversal, an entirely same-day multi-row file, or an unresolved date, amount, balance, or currency can make the chain unverifiable. The reported `row` is the original physical starting line of the affected record, including when earlier records contain quoted newlines.

- `VERIFIED` means the supplied links agree. Opening balance is the oldest supplied post-transaction balance minus the oldest transaction amount. Net movement adds the supplied amounts, and closing balance is the newest supplied post-transaction balance. A one-row source has zero links to check.
- `FAIL_BALANCE_BREAK` records the physical row, expected and actual balances, and the signed difference (`actual − expected`). Even one minor unit holds the export.
- `UNVERIFIABLE` records physical lines and reasons when the inputs do not support the check. The CSV remains held until the source or settings resolve the reasons.

`balanceChain` is an optional additive JSON audit field. It includes `status`, `direction`, `currency`, `openingBalance`, `netMovement`, `closingBalance`, `verifiedLinks`, `totalLinks`, `breaks`, and `reasons`. Each break has `row`, `expected`, `actual`, and `delta`. Each unverifiable reason has `row`, `column`, and `message`. Summary values can be null when undetermined. A currency label requires one explicit supported source currency. A source without a balance column has no `balanceChain` field. A verified chain covers the supplied records and can miss omitted transactions outside the supplied range or groups of omitted transactions with zero net movement. Reconcile statement dates and totals against the bank separately.

FreshBooks runs add `freshBooksTaxes` when the source supplies tax details. Each entry records the physical `row` and original `name` and `amount` cells. The offline sign-off repeats these details for review.

## Tax and duplicate transaction checks

The [accounting auditor](../../src/core/accounting/tax-duplicate.ts) checks applicable source rows for QuickBooks Bank, Xero Bank, FreshBooks, and Stripe or PayPal before the repair projects them into the output layout.

- Tax reconciliation uses exact integer arithmetic for `Net/subtotal + Tax == Gross`. A one-cent difference at two-decimal precision is a mismatch. The optional `taxReconciliation` audit records `VERIFIED`, `FAIL_TAX_MISMATCH`, or `UNVERIFIABLE` with source line evidence where applicable. A mismatch or unusable values in a supplied tax trio hold the repaired CSV. When a payment report supplies settlement Net and sales tax without a pre-tax subtotal, the audit can report unverifiable tax coverage and the separate fee checks govern settlement Net. [PayPal monthly and custom statement fields](https://developer.paypal.com/reports/monthly-custom-statements)
- Exact duplicate keys use the normalized calendar date, exact signed amount under the source convention, and the applicable payee and description fields. The check accounts for currency evidence. Amounts of opposite signs and amounts in different explicitly identified currencies form separate keys. The optional `duplicateTransactions` audit maps matching records back to their original physical lines and identifies the pairs for review. The flagged records are retained. `FAIL_DUPLICATE_TRANSACTION` holds the repaired CSV until the source is reconciled.
- Both findings appear in Issues & Review, the JSON audit, and the offline Bookkeeper Sign-Off. Source lines refer to the original file and count physical newlines embedded in quoted records.

Use [Bookkeeper Categorization](categorization.md) to calculate a separate inclusive-tax split from a rule and a supplied gross amount. Continue to use the repair checks above to validate tax values, duplicate transactions, fees, or balances already present in a source.

## Offline bookkeeper sign-off

The Bookkeeper Sign-Off HTML uses the current completed single-file repair and its audit ledger. It records the source filename, selected platform, generation time, download state, automatic fixes, manual edits, flagged lines, and excluded records. The total covers retained and excluded data records, the cell counts use distinct source cells, and the flagged and excluded counts use distinct physical lines. The audit table uses physical source line numbers, including when normalization changes the output columns. Available transaction amounts are kept in separate totals by validated source currency, including when the selected QuickBooks export layout omits currency. The report also carries reconciliation mismatch details, bank currency groups, and running-balance link counts, balances, breaks, and reasons where applicable. Amounts on unreconciled lines appear in the source line audit and are excluded from the currency totals. The standalone HTML escapes report values, carries print styles and its own content security policy, and can be opened offline for review even when a repaired CSV is held.

The report accepts the optional Workspace Profile branding used by the other offline sign-offs. [Agency Sign-Off Branding contract](web-ui-seo.md#agency-sign-off-branding)

## File fingerprints

The browser worker hashes the original source bytes before decoding and the exact UTF-8 bytes of the verified repaired CSV when available. The JSON audit adds `custody.sourceSha256` and, for an available output, `custody.repairedCsvSha256`. The same digests appear in the workbench and the Bookkeeper Sign-Off HTML footer. When a run holds the CSV, only the source digest appears. A manual edit can change the repaired CSV digest while the original source digest stays the same. SHA-256 runs locally without a new dependency. Compare the hex digest of each file against a retained audit or report to verify byte equality.

## Local browser worker

[`WorkbenchWorker`](../../src/web/worker/client.ts) starts Vite's same-origin module worker. It reads local files, checks platform suggestions, runs the engine and roundtrip, and serializes downloads. The worker keeps the full source and reports in memory. The UI receives file and run metadata, bounded pages of preview rows and issues, and a transferable `ArrayBuffer` per requested download. A worker instance assigns a distinct ID to each request and reports progress by phase. Cancel terminates that instance and rejects pending requests. A later run can start a new worker with the files still selected in the UI.

The current result can also feed the pure before-and-after diagnostic summary. Its counts carry their input and network evidence scope. [Diagnostic summary contract](commercial-and-seo.md#before-and-after-diagnostic-summary)

## Salla and Zid cell patches

The catalog preflight uses the separate [inline repair engine](../../src/core/inline-repair/engine.ts) for explicit changes to current-file data cells. Each patch addresses the physical record-start line and exact source header. The supplied `before` must equal the current cell text. Applying, undoing or redoing a patch creates a new ledger state. Active counts describe distinct cells and rows whose values differ from the original. Each accepted edit reruns strict preflight and the native part roundtrip checks. The original input remains the custody source, and the edit audit records the inverse values needed to restore each active cell. [Supported changes and rollback scope](mena-catalog-preflight.md#inline-repair)

## Multi-file merge

The [merge engine](../../src/core/merge/multi-file-merger.ts) takes 2–10 UTF-8 CSV files or visible worksheet selections from XLSX files, in input order. Give each source a header row, at least one data row, and one recognizable SKU heading such as `SKU`, `Variant SKU`, or `Item Code`. Ambiguous aligned headers, invalid data records, and missing or nontext SKUs require review. Store Excel SKUs as text before export to retain their leading zeros and full identity. `00123` and `123` are different keys. SKU comparison also preserves case and whitespace.

- `union` is the default. It keeps all aligned columns and fills missing cells with empty text. `intersection` keeps the headers present in every selected sheet and records the omitted source columns. Recognized SKU aliases become `SKU`. Other headings align case-insensitively after trimming outer whitespace. All retained headings follow first appearance and use the first spelling for non-SKU headings.
- The default `flag-conflict` keeps the first row when an exact SKU repeats with identical values in all retained columns. Differing retained values block output. Explicit `keep-first` or `keep-last` selects the corresponding complete aligned row in source then row order. It records every contender, conflicting column, and selected source line. The optional `_source_file` column records each retained row's input filename and is excluded from duplicate comparison.
- The audit reports parsed input rows, duplicate rows, output rows, and actual removals, with the exact worksheet or CSV physical record-start lines. A held result withholds the output CSV. A ready run re-parses `merged-files.csv` and checks exact cells, then records SHA-256 for the original inputs and the emitted UTF-8 BOM CSV. Keep the entire XLSX workbook for source hash verification. [CLI options and custody manifest](cli-automation.md#merge-files)

## Two-file spreadsheet diff

The [spreadsheet diff engine](../../src/core/diff/sheet-diff.ts) compares one baseline and one updated local CSV or XLSX file. Each input is limited to 16 MiB. CSV input is UTF-8 and may start with a BOM. XLSX comparison uses a single visible worksheet per workbook. Supply an exact worksheet name when there is more than one visible sheet. XLSX formula cells and unsupported cell types hold the comparison for review.

- Choose an exact key header for each source. The default tries an unambiguous SKU or Variant SKU match before Handle or URL handle. Conflicting candidates at the same priority require an explicit choice. Key cells compare as literal text, including case, whitespace, and leading zeros. Use text cells for identifiers in Excel. A missing or duplicate key holds the comparison and identifies the affected source lines in the audit.
- The result classifies rows as added, removed, changed, or unchanged. It records physical CSV record-start lines or Excel worksheet row numbers where present. Changed cells retain the original values. A missing column or row is distinct from a present cell containing empty text. The engine checks column names independently of their order and holds comparisons whose aligned grid exceeds 1,000,000 cells or whose estimated report text exceeds 32 MiB. Split larger comparisons before retrying.
- Eligible decimal changes carry a signed delta in integer cents. The percentage is `(updated − baseline) × 100 ÷ abs(baseline)`, represented as an exact ratio in the result. A zero baseline has no percentage. When either value is absent or ineligible, the numeric fields are unavailable. Use the source text to review the change.
- A passing run exposes a formula-guarded, UTF-8 BOM diff CSV, a standalone HTML report, and a JSON audit. The CSV carries separate presence flags for before and after cells. The HTML displays escaped source text and uses `default-src 'none'`, `script-src 'none'`, and `connect-src 'none'`. A hold keeps the JSON audit and withholds the CSV and HTML. SHA-256 covers the original input bytes and the actual available output bytes. [CLI options and file names](cli-automation.md#sheet-diff)

## Verification commands

```text
npm run typecheck
npm test
npm run test:fuzz
npm run repair-cli -- --platform quickbooks-bank fixtures/quickbooks/amount-parentheses.csv --output repaired.csv --audit repair-audit.json
```

The legacy CLI invocation shown here runs the same engine. Its JSON audit records the same source and verified output SHA-256 fingerprints. Pass `--stripe-paypal-fee-convention` with the confirmed source convention when reopening a generic accounting report. With no output path it writes the validated CSV to stdout and the summary to stderr. Output and audit paths create new files. A result with review items returns exit code 2, including when a reviewable CSV was written. Invalid arguments and filesystem failures return exit code 1.

Use `--mode repair` with `--out-dir` for a fail-closed batch. This entry point withholds the CSV when unresolved review items return exit code 2. It writes the JSON audit, offline Bookkeeper Sign-Off, and a batch manifest for completed runs, including held runs. [Explicit repair flags and custody contract](cli-automation.md#repair)
