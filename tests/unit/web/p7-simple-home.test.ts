import { strFromU8, unzipSync } from 'fflate';
import { expect, test } from 'vitest';
import { decodeCsv, parseCsv } from '../../../src/core/csv';
import { openWorkbook } from '../../../src/core/xlsx';
import { analyzeSimpleFile } from '../../../src/web/workbench/simpleHomeEngine';
import { p6ReviewCopy } from './p6-catalog-fixture';
import {
  inertMarkup, invoiceEdits, invoiceHeaders, listingEdits, listingHeaders, p7Invoice, p7Listing, verifiedInvoices, verifiedListings,
} from './p7-guardrail-fixture';

function readRows(bytes: Uint8Array) {
  const source = decodeCsv(bytes);
  expect(source.encoding).toBe('utf-8-bom');
  return parseCsv(source.text).records.map(record => record.cells);
}

test.each(['csv', 'xlsx'] as const)('P7 holds incorrect invoice totals and rates at physical rows in %s', async format => {
  const source = p7Invoice(format);
  const checked = await analyzeSimpleFile(source);
  expect(checked).toMatchObject({ status: 'blocked', fixedCsvBytes: null, buildFixedXlsx: null, rowCount: 3, blockedRowCount: 1 });
  expect(checked.fixedGroups.find(group => group.code === 'leading-banner-rows')?.count).toBe(3);
  expect(checked.blockingItems.map(({ row, code }) => [row, code])).toEqual([
    [6, 'tax-rate-out-of-range'], [6, 'tax-total-mismatch'],
  ]);
  expect(checked.blockingItems.find(item => item.code === 'tax-total-mismatch')).toMatchObject({
    rawToken: '117.00 SAR', expectedTotal: '115.00', column: 'Total', canEdit: true, canSkip: true,
  });
  const review = checked.buildReviewXlsx(p6ReviewCopy);
  const first = openWorkbook(review).readSheets()[0].rows[1].cells.map(cell => cell.value);
  expect(first.slice(0, 3)).toEqual(['6', 'tax-rate-out-of-range | tax-total-mismatch', 'VAT Rate, Total']);
  expect(first[8]).toBe('117.00 SAR');
  expect(strFromU8(unzipSync(review)['xl/worksheets/sheet1.xml'])).toMatch(/r="I2" t="inlineStr" s="2"/u);
  const blockedAudit = JSON.parse(await checked.buildAuditJson());
  expect(blockedAudit.custody).not.toHaveProperty('outputSha256');
  expect(blockedAudit.guardrails.some((issue: { delta?: string }) => issue.delta === '2.00')).toBe(true);

  const fixed = await analyzeSimpleFile(source, { edits: invoiceEdits });
  expect(fixed).toMatchObject({ status: 'pass', blockingItems: [] });
  expect(readRows(fixed.fixedCsvBytes!)).toEqual([invoiceHeaders, ...verifiedInvoices]);
  const audit = JSON.parse(await fixed.buildAuditJson());
  expect(audit.currencyEvidence.map((row: { currency?: string }) => row.currency)).toEqual(['USD', 'SAR', 'USD']);
  expect(audit.accountingNormalizations).toContainEqual({
    code: 'currency-amount-normalized', rowNumber: 5, column: 'Subtotal', before: '($125.50)', after: '-125.50',
  });
});

test('P7 does not remove ambiguous currency evidence or project it into a single QuickBooks account', async () => {
  const input = (text: string) => ({ filename: 'journal.csv', bytes: new TextEncoder().encode(text) });
  const mixed = await analyzeSimpleFile(input('Amount,Description\n$120.00,Payout\n450.00 SAR,Payout\n'));
  expect(mixed).toMatchObject({ status: 'blocked', fixedCsvBytes: null });
  expect(mixed.blockingItems.filter(item => item.code === 'accounting-currency-conflict').map(item => item.row)).toEqual([2, 3]);
  const bare = await analyzeSimpleFile(input('Amount,Description\n$120.00,Payout\n450.00,Payout\n'));
  expect(bare).toMatchObject({ status: 'pass', blockingItems: [] });
  expect(readRows(bare.fixedCsvBytes!)[1][0]).toBe('$120.00');
  const bank = await analyzeSimpleFile(input('Date,Description,Amount\n2026-10-01,Payout,$120.00\n2026-10-02,Payout,450.00\n'));
  expect(bank).toMatchObject({ platform: 'quickbooks-bank', status: 'blocked', fixedCsvBytes: null });
  expect(bank.blockingItems).toContainEqual(expect.objectContaining({
    row: 2, code: 'accounting-currency-conflict', rawToken: '$120.00',
  }));
});

test.each(['csv', 'xlsx'] as const)('P7 preserves source listing evidence and reports the correct rows in %s', async format => {
  const source = p7Listing(format);
  const checked = await analyzeSimpleFile(source);
  expect(checked).toMatchObject({ status: 'blocked', fixedCsvBytes: null, blockedRowCount: 3 });
  expect(checked.blockingItems.map(({ row, code }) => [row, code])).toEqual([
    [6, 'unsafe-description-markup'], [7, 'invalid-listing-slug'], [7, 'seo-title-too-long'], [8, 'seo-description-too-long'],
  ]);
  expect(checked.fixedGroups.some(group => group.after === 'bowl-old')).toBe(false);
  const audit = JSON.parse(await checked.buildAuditJson());
  expect(audit.changes).not.toContainEqual(expect.objectContaining({ row: 7, column: 'Handle', after: 'bowl-old' }));
  expect(audit.issues).not.toContainEqual(expect.objectContaining({ row: 7, column: 'Handle', fixedValue: 'bowl-old' }));
  expect(audit.guardrails).toContainEqual(expect.objectContaining({
    code: 'invalid-listing-slug', rowNumber: 7, column: 'Handle', rawValue: 'bowl#old',
  }));
  const review = checked.buildReviewXlsx(p6ReviewCopy);
  const worksheet = openWorkbook(review).readSheets()[0];
  expect(worksheet.rows.slice(1, 4).map(row => row.cells[0].value)).toEqual(['6', '7', '8']);
  expect(worksheet.rows[1].cells[9].value).toBe(inertMarkup);
  expect(strFromU8(unzipSync(review)['xl/worksheets/sheet1.xml'])).toContain('&lt;iframe&gt;supplier note&lt;/iframe&gt;');

  const fixed = await analyzeSimpleFile(source, { edits: listingEdits, skippedRows: [8] });
  expect(fixed).toMatchObject({ status: 'pass', blockingItems: [] });
  expect(readRows(fixed.fixedCsvBytes!)).toEqual([listingHeaders, ...verifiedListings]);
  expect(openWorkbook(fixed.buildFixedXlsx!()).readSheets()[0].rows[1].cells[2]).toMatchObject({ value: '00123', kind: 'text' });
});

test('P7 audits generic catalogs with exact URL Slug headers and leaves a bank description alone', async () => {
  const input = (text: string) => ({ filename: 'source.csv', bytes: new TextEncoder().encode(text) });
  const listing = await analyzeSimpleFile(input('URL Slug,Product Title,SEO Title\nbad/path,  Blue   Hat  ,' + 'Z'.repeat(71)));
  expect(listing).toMatchObject({ platform: 'generic-csv', status: 'blocked', fixedCsvBytes: null });
  expect(listing.blockingItems.map(({ row, code }) => [row, code])).toEqual([
    [2, 'invalid-listing-slug'], [2, 'seo-title-too-long'],
  ]);
  const ledger = await analyzeSimpleFile(input('Date,Description,Amount\n2026-10-01,Maintenance <script></script>,120.00\n'));
  expect(ledger).toMatchObject({ platform: 'quickbooks-bank', status: 'pass', blockingItems: [] });
});
