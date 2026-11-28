# VAT/GST and invoice sequence audit

The auditor checks one local ledger against a selected rate schedule. Use its outputs to review that ledger before filing. Choose the jurisdiction and tax code for each document using the filing rules that apply to your records. The schedule supplies one rate per jurisdiction and tax code for the batch.

## Run an audit

1. On `/`, open **VAT & Invoice Sequence Auditor** under **Accounting workflow**. Use **Load Synthetic Multi-Jurisdiction Demo** to try the UK, UAE, and KSA fixtures with strict settings.
2. To audit your own data, select a **Rate schedule** and use **Choose Invoice Ledger CSV**. For **Custom JSON**, also use **Choose Custom Rate Schedule JSON**. All file processing takes place locally.
3. Review invoice series, grouped tax totals, and the issues tied to physical CSV lines. Leave **Allow sequence gaps** and **Allow ±1 cent tax tolerance** off for a strict audit. If you enable either, review the resulting warnings and recorded settings before using the outputs.
4. If the run is ready, download the two CSVs, offline sign-off, and audit JSON. Enter Agency Sign-Off Branding or load a Workspace Profile to apply branding to the HTML. On a hold, download the audit JSON, inspect the affected source lines, and correct the files or settings.

[CLI flags, ready and held examples](cli-automation.md#vat-audit)

## Ledger CSV

Use one row for each invoice or credit note and the following field names.

```csv
Invoice Number,Issue Date,Document Type,Jurisdiction,Tax Code,Currency,Net,Tax,Gross
INV-2026-0001,2026-01-05,invoice,UK,STANDARD,GBP,250.00,50.00,300.00
CN-2026-0001,2026-01-06,credit-note,UK,STANDARD,GBP,-50.00,-10.00,-60.00
```

| Field | Accepted value |
| --- | --- |
| Invoice Number | An optional prefix followed by 1–64 decimal digits. Separators and padding remain part of the visible ID. Numbers without a prefix form their own series. |
| Issue Date | A real Gregorian date in `YYYY-MM-DD` format. |
| Document Type | `invoice` or `credit-note`. |
| Jurisdiction, Tax Code | An exact case-sensitive pair in the selected schedule. |
| Currency | An uppercase ISO currency code with two decimal minor-unit digits. |
| Net, Tax, Gross | Signed decimal amounts with 1–64 whole digits and up to two fractional digits, using a period and no grouping separators or currency symbols. Invoice amounts are nonnegative and credit-note amounts are nonpositive. |

## Rate schedules

| Preset ID | Jurisdiction | Included tax codes and rates |
| --- | --- | --- |
| `uk` | `UK` | `STANDARD` 20%, `REDUCED` 5%, `ZERO` 0%. [GOV.UK](https://www.gov.uk/charge-reclaim-record-vat) |
| `uae` | `UAE` | `STANDARD` 5%, `ZERO` 0%. [UAE Federal Tax Authority](https://tax.gov.ae/en/faq.aspx?keyword=Does+VAT+apply+to+all+goods+and+services) |
| `ksa` | `KSA` | `STANDARD` 15%, `ZERO` 0%. [ZATCA](https://zatca.gov.sa/en/HelpCenter/FAQs/Pages/FAQArchiveEservices.aspx?page=Tax-FAQs-9) |
| `eu-france` | `FR` | France example with `STANDARD` 20% and one `REDUCED` rate at 10%. EU member states set their own rates. [Your Europe VAT rate table](https://europa.eu/youreurope/business/finance-and-tax/vat/vat-rules-rates/index_en.htm#vat-rates-applied-in-eu-countries) |
| `au` | `AU` | `STANDARD` 10%, `ZERO` 0% for batches coded as GST-free. [Australian Taxation Office](https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst/how-gst-works?page_id=5739) |
| `demo` | `UK`, `UAE`, `KSA` | Combined synthetic schedule for the sample ledger. |

Provide a local UTF-8 JSON file for other rates. Each `rateBps` is an integer from 0 to 10,000, where 100 basis points equal 1%. Each pair of `jurisdiction` and `taxCode` must be unique.

```json
{
  "version": 1,
  "rates": [
    { "jurisdiction": "UK", "taxCode": "STANDARD", "rateBps": 2000 }
  ]
}
```

## Audit rules

- **Sequence.** The engine groups exact prefixes independently, so `INV-2026-0001` and `CN-2026-0001` belong to separate series. It compares numeric slots within each series, looking for gaps between observed slots. The audit reports exact ranges and counts. It expands up to 100 missing IDs per gap and 5,000 per run. When the bounding IDs have different widths, review the numeric bounds and original source lines for the affected range.
- **Duplicates and chronological order.** An exact repeated ID or a repeated numeric slot within one prefix holds the run. A higher slot dated earlier than its predecessor also holds. Duplicate and date findings identify the relevant original lines, even if the CSV rows are out of order.
- **Signed arithmetic.** `Net + Tax = Gross` is exact in integer cents. Expected tax is the signed result of half-even rounding `net cents × rateBps ÷ 10,000`. At a half-cent tie, round to the nearest even cent. The standard check allows zero cents of difference between calculated and declared tax.
- **Explicit options.** Gap allowance retains gap diagnostics without holding for gaps alone. One-cent tolerance allows a one-cent difference from the scheduled tax, with the declared and expected amounts retained for review. Expected tax at a zero rate is zero. The two options leave duplicate, date, sign, exact addition, and missing-rate checks in force.
- **Totals.** Currency, jurisdiction, and tax code form the grouping tuple. Totals use the declared signed amounts, including any accepted difference that was recorded separately. Credit notes reduce totals in their own bucket.

## Files and custody

| File | Contents |
| --- | --- |
| `vat-filing-summary.csv` | `Currency,Jurisdiction,Tax Code,Rate Bps,Doc Count,Net Total,Tax Total,Gross Total`. |
| `verified-invoice-register.csv` | The nine ledger fields followed by `Source Line,Rate Bps,Expected Tax,Tax Delta`. Spreadsheet formula-leading text is neutralized in the CSV. |
| `vat-prefiling-sign-off.html` | Branded offline accountant review, including tax buckets, sequence findings, audit options, and input and CSV fingerprints. The HTML is standalone with a restrictive content security policy. |
| `vat-audit.json` | Status, settings, issues, source encoding and row counts, schedule, series ranges, row evidence, formula guard, and SHA-256 custody. |

A ready run emits all four files. A held browser run emits only `vat-audit.json`, with findings and input fingerprints. The CLI also writes `custody-manifest.json` on both completed outcomes. Hash original files and downloads before resaving them. A custom schedule fingerprint covers its original bytes. A built-in schedule fingerprint covers the canonical UTF-8 JSON snapshot of its rate list. The audit records the HTML digest for the selected branding.

The browser and CLI use the same [audit engine](../../src/core/vat-audit/engine.ts). The engine accepts source bytes and settings and returns output bytes or diagnostics for its caller to display or write.
