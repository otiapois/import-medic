import type { SheetDiffIssueCode } from '../../core/diff/sheet-diff';
import type { AltTextIssueCode } from '../../core/seo-alt/alt-text-auditor';
import type { UiMessage } from '../i18n/en';

const shared = {
  "source-byte-limit": "Use a source file of at most 16 MiB.",
  "source-complexity-limit": "Use a CSV with at most 250,000 line breaks and 2,000,000 commas.",
  "source-row-limit": "Use at most 100,000 data records.",
  "invalid-encoding": "Save the source CSV as valid UTF-8 with at most one BOM.",
  "invalid-csv": "Correct the malformed CSV record.",
  "row-width": "Match the number of fields in the row to the header.",
  "missing-header": "Provide each required source column and name every column.",
  "duplicate-header": "Give every source column a unique name.",
  "header-column-limit": "Use at most 512 header columns.",
} satisfies Record<string, UiMessage>;
const diff = {
  ...shared,
  "source-format": "Use a .csv or .xlsx spreadsheet.",
  "worksheet-required": "Select a visible worksheet from the workbook.",
  "worksheet-not-found": "The selected worksheet is unavailable. Choose a visible worksheet.",
  "unexpected-worksheet": "Select a worksheet only for an XLSX file.",
  "invalid-workbook": "Use a valid XLSX workbook without external links or embedded macros.",
  "invalid-header": "Use a text value in every header cell.",
  "formula-cell": "Replace the formula with verified source text or a value.",
  "unsupported-cell": "Review the unsupported cell in the original spreadsheet.",
  "invalid-key-selection": "Choose the exact key column for each sheet.",
  "ambiguous-key-column": "Choose which column identifies the rows.",
  "missing-key-column": "Provide a SKU or handle column, or choose another key column.",
  "missing-key": "Provide a nonempty text key for this row.",
  "duplicate-key": "A key occurs more than once in this sheet.",
  "comparison-cell-limit": "The comparison exceeds the cell limit. Use fewer rows or columns.",
  "report-size-limit": "The comparison exceeds the report size limit. Use smaller spreadsheets.",
} satisfies Record<SheetDiffIssueCode, UiMessage>;
const alt = {
  ...shared,
  "source-format": "Use a .csv product catalog.",
  "missing-catalog-column": "Provide this catalog field from the source export.",
  "ambiguous-catalog-column": "Use one source column for this field.",
  "unsupported-alt-column": "Use the image alt-text column for the selected store platform.",
  "invalid-alt-column": "Enter the exact name of the image alt-text header.",
  "missing-alt": "The image has no alt text.",
  "alt-too-long": "The image alt text is longer than 125 characters.",
  "meta-too-long": "The SEO description is longer than 160 characters.",
  "invalid-image-url": "Provide a valid image URL.",
  "non-https-image-url": "Use an HTTPS image URL.",
  "whitespace-image-url": "Remove unexpected whitespace from the image URL.",
  "ambiguous-image-list": "Verify which image URL belongs to this alt text.",
  "orphan-alt": "This alt text has no matching image URL.",
  "missing-handle": "Provide the product handle for this row.",
  "duplicate-handle": "This product handle identifies more than one product group.",
  "missing-product-identity": "Provide a product identifier for this image.",
  "missing-proposal-title": "Provide the original product title to generate alt text.",
  "unsafe-source-cell": "Review the source cell that could be interpreted as a formula.",
  "export-verification": "The CSV pair could not be verified against the source.",
} satisfies Record<AltTextIssueCode, UiMessage>;
const merge = {
  "source-byte-limit": "Use a supplier file of at most 25,000,000 bytes.",
  "source-format": "Use a supported file extension.",
  "worksheet-required": "Select a visible worksheet from the workbook.",
  "unexpected-worksheet": "Select a worksheet only for an XLSX file.",
  "invalid-workbook": "Use a valid XLSX workbook without external links or embedded macros.",
  "invalid-header": "Use a text value in every header cell.",
  "invalid-encoding": "Save the source CSV as valid UTF-8 with at most one BOM.",
  "source-complexity-limit": "Use a CSV with at most 250,000 line breaks and 2,000,000 commas.",
  "invalid-csv": "Correct the malformed CSV record.",
  "row-width": "Match the number of fields in the row to the header.",
  "missing-header": "Provide each required source column and name every column.",
  "header-column-limit": "Use at most 512 header columns.",
  "source-row-limit": "Use at most 100,000 data records.",
  "ambiguous-header": "Use one source column for each matching field.",
  "provenance-header-conflict": "Rename the existing _source_file column or turn off the provenance column.",
  "missing-sku-header": "Provide one recognized SKU header such as SKU, Variant SKU or Item Code.",
  "missing-rows": "Provide at least one data record in each selected sheet.",
  "output-cell-limit": "The merged table exceeds 2,000,000 cells. Use fewer rows or columns.",
  "unsafe-source-cell": "Correct formula cells, unsupported values, or cells beyond the header.",
  "invalid-sku": "Provide the full SKU as text, including its original leading zeros.",
  "duplicate-sku-conflict": "Repeated SKU values have different data. Review the source rows before choosing a duplicate policy.",
  "roundtrip-failed": "The generated CSV did not preserve the aligned records.",
  "source-count": "Choose 2 to 10 CSV files or selected XLSX sheets.",
} satisfies Record<string, UiMessage>;
const qbo = {
  "invalid-source-file": "Use a bank or payout CSV of at most 25,000,000 bytes.",
  "invalid-encoding": "Save the source as a valid CSV with at most one byte order mark.",
  "source-complexity-limit": "Use a CSV with at most 250,000 line breaks and 2,000,000 commas.",
  "csv-parse-error": "Correct the malformed CSV record.",
  "qbo-journal-source": "Use QuickBooks Online’s journal entry import for this journal entry file.",
  "source-row-count": "Provide between 1 and 100,000 transaction records.",
  "ambiguous-payout-total": "Use one gross, fee, and net payout amount header to verify payout totals.",
  "unverifiable-payout-total": "Provide gross, fee, and net payout amounts in exact cents to verify the settlement.",
  "payout-total-mismatch": "The gross amount minus the fee does not match the net payout.",
  "qbo-record-too-large": "This transaction and its header exceed 350,000 UTF-8 bytes.",
  "roundtrip-failed": "The generated bank CSV did not preserve the original transaction projection.",
  "missing-header": "Provide each required source column and name every column.",
  "duplicate-header": "Give every source column a unique name.",
  "row-width": "Match the number of fields in the row to the header.",
  "ambiguous-header": "Use one signed Amount column or exactly one payment and deposit column pair.",
  "credit-debit-direction": "Choose which source column represents money spent.",
  "missing-amount": "Enter the original transaction amount.",
  "credit-debit-conflict": "Leave one amount cell blank and verify the source transaction direction.",
  "invalid-amount": "Enter a valid, nonzero amount from the source transaction.",
  "missing-description": "Enter the source transaction description or payout reference.",
  "invalid-currency": "Use a valid currency code from the source.",
  "multi-currency": "Use a separate bank CSV for each currency.",
  "missing-date": "Enter the date from the source transaction.",
  "date-order-ambiguous": "Choose the date order or enter this date as YYYY-MM-DD.",
  "invalid-date": "Enter a real calendar date using YYYY-MM-DD or the selected date order.",
  "balance-chain-unverifiable": "Verify the running balance against the source statement.",
  "balance-chain-break": "The running balance does not match the transaction movement.",
  "FAIL_TAX_UNVERIFIABLE": "Provide the source amounts needed to verify tax and totals.",
  "FAIL_TAX_MISMATCH": "Net plus tax does not match the gross amount.",
  "FAIL_DUPLICATE_TRANSACTION": "Verify the repeated bank transaction against the source.",
} satisfies Record<string, UiMessage>;

export const sheetDiffIssueMessage = (code: SheetDiffIssueCode): UiMessage => diff[code];
export const altTextIssueMessage = (code: AltTextIssueCode): UiMessage => alt[code];
const fallback = "Review the flagged source record before continuing.";
export const mergeIssueMessage = (code: string): UiMessage => Object.hasOwn(merge, code) ? merge[code as keyof typeof merge] : fallback;
export const qboIssueMessage = (code: string): UiMessage => Object.hasOwn(qbo, code) ? qbo[code as keyof typeof qbo] : fallback;

export function issueLocation(column: string): UiMessage | undefined {
  switch (column) {
    case '(file)': return 'Source file';
    case '(header)': case 'CSV header': return 'Header row';
    case '(record)': case 'CSV row': return 'Source record';
  }
}
