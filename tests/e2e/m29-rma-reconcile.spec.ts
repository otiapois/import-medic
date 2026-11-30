import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertFits, test } from './browser';
import { auditPage } from './m10-accessibility';
import { parseCsv, save } from './m7-files';

const OUTPUTS = {
  refundLedger: ['Download RMA Refund Ledger CSV', 'rma-refund-ledger.csv'],
  restockDelta: ['Download Resellable Restock CSV', 'rma-restock-delta.csv'],
  writeoffLedger: ['Download Write-Off CSV', 'rma-writeoff-ledger.csv'],
  html: ['Download Offline Sign-Off HTML', 'rma-reconciliation-sign-off.html'],
  audit: ['Download Audit JSON', 'rma-audit.json'],
} as const;
const ORDERS = resolve('fixtures/m29/orders.csv');
const INSPECTION = resolve('fixtures/m29/inspection.csv');
const REFUNDS = resolve('fixtures/m29/refunds.csv');
const OVER_REFUND = resolve('fixtures/m29/over-refund.csv');
const CSP = "default-src 'none'; script-src 'none'; connect-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
const brand = {
  agencyName: 'Harbor <script>alert(1)</script> & Co.',
  preparedFor: 'Northstar <img src="https://example.invalid/rma">',
  contactNote: 'Review <audit-note> & verify "payouts".',
};
const byCurrency = [
  ['AED', '60.00', '15.00', '0.00', '15.00'],
  ['EUR', '75.00', '25.00', '2.50', '22.50'],
  ['USD', '100.00', '60.00', '1.75', '58.25'],
];
const CSV_HEADERS = {
  refundLedger: ['RMA ID', 'Order ID', 'SKU', 'Disposition', 'Currency', 'Refund Gross', 'Restocking Fee', 'Net Refund', 'Refund IDs', 'Orders Lines', 'Inspection Line', 'Refund Lines'],
  restockDelta: ['RMA ID', 'Order ID', 'SKU', 'Restock Qty', 'Orders Line', 'Inspection Line'],
  writeoffLedger: ['RMA ID', 'Order ID', 'SKU', 'Returned Qty', 'Disposition', 'Orders Line', 'Inspection Line'],
};
const panel = (page: Page) => page.getByRole('region', { name: 'Reconcile customer returns and refunds', exact: true });
const status = (page: Page) => panel(page).getByTestId('rma-reconciliation-status');
const file = (page: Page, name: string) => panel(page).getByLabel('Choose ' + name, { exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const downloadGroup = (page: Page) => panel(page).getByRole('region', { name: 'Reconciliation downloads', exact: true });

async function openRma(page: Page, beginProcessing: () => void) {
  await page.goto('/?mode=advanced', { waitUntil: 'networkidle' });
  const switches = page.getByRole('group', { name: 'Accounting workflow', exact: true });
  const repair = switches.getByRole('button', { name: 'Single-File Bank Repair', exact: true });
  const payouts = switches.getByRole('button', { name: 'Payout vs Bank Reconciler', exact: true });
  const rma = switches.getByRole('button', { name: 'RMA Returns Reconciler', exact: true });
  await expect(repair).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('categorization-toggle')).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  await repair.focus();
  await page.keyboard.press('Tab');
  await expect(payouts).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(rma).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(panel(page)).toBeVisible();
  await expect(page).toHaveURL('/?mode=advanced');
  await expect(rma).toHaveAttribute('aria-pressed', 'true');
  await expect(payouts).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('categorization-toggle')).toBeHidden();
  beginProcessing();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Load Synthetic Multi-Currency RMA Demo')).toBeFocused();
}

async function fingerprint(path: string, filename = basename(path)) {
  const bytes = await readFile(path);
  return { filename, byteLength: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex') };
}

async function download(page: Page, info: TestInfo, stage: string, key: keyof typeof OUTPUTS) {
  const [label, filename] = OUTPUTS[key];
  return save(page, info, label, filename, stage);
}

async function readyDownloads(page: Page, info: TestInfo, stage: string, sourceNames?: Record<'orders' | 'inspection' | 'refunds', string>) {
  const refundLedger = await download(page, info, stage, 'refundLedger');
  const restockDelta = await download(page, info, stage, 'restockDelta');
  const writeoffLedger = await download(page, info, stage, 'writeoffLedger');
  const html = await download(page, info, stage, 'html');
  const audit = JSON.parse((await download(page, info, stage, 'audit')).text);
  expect(audit.status).toBe('ready');
  expect(audit.issues).toEqual([]);
  expect(audit.custody.inputs).toEqual({
    orders: await fingerprint(ORDERS, sourceNames?.orders),
    inspection: await fingerprint(INSPECTION, sourceNames?.inspection),
    refunds: await fingerprint(REFUNDS, sourceNames?.refunds),
  });
  expect(audit.custody.outputs).toEqual({
    refundLedger: await fingerprint(refundLedger.path),
    restockDelta: await fingerprint(restockDelta.path),
    writeoffLedger: await fingerprint(writeoffLedger.path),
    html: await fingerprint(html.path),
  });
  expect(audit.verification.csvReadback).toEqual({ refundLedger: true, restockDelta: true, writeoffLedger: true });
  const [refundHeaders, ...refunds] = parseCsv(refundLedger.text);
  const [restockHeaders, ...restocks] = parseCsv(restockDelta.text);
  const [writeoffHeaders, ...writeoffs] = parseCsv(writeoffLedger.text);
  expect(refundHeaders).toEqual(CSV_HEADERS.refundLedger);
  expect(restockHeaders).toEqual(CSV_HEADERS.restockDelta);
  expect(writeoffHeaders).toEqual(CSV_HEADERS.writeoffLedger);
  expect(restocks).toEqual([
    ['RMA-100A', 'O-100', '00123', '2', '2', '2'],
    ['RMA-200', 'O-200', '00456', '1', '4', '5'],
  ]);
  expect(writeoffs).toEqual([
    ['RMA-100B', 'O-100', '00123', '1', 'damaged', '2', '3'],
    ['RMA-100C', 'O-100', '00007', '1', 'quarantined', '3', '4'],
    ['RMA-300', 'O-300', '00088', '2', 'damaged', '5', '6'],
  ]);
  const cents = (decimal: string) => BigInt(decimal.replace('.', ''));
  for (const [currency, paid, gross, fee, net] of byCurrency) {
    const totals = refunds.filter(row => row[4] === currency).reduce((sum, row) => [
      sum[0] + cents(row[5]), sum[1] + cents(row[6]), sum[2] + cents(row[7]),
    ], [0n, 0n, 0n]);
    expect(totals).toEqual([cents(gross), cents(fee), cents(net)]);
    expect(audit.summary.byCurrency).toContainEqual({
      currency, paidGrossCents: cents(paid).toString(), refundGrossCents: cents(gross).toString(),
      restockingFeeCents: cents(fee).toString(), netRefundCents: cents(net).toString(),
    });
  }
  expect(refunds).toEqual([
    ['RMA-100A', 'O-100', '00123', 'resellable', 'USD', '40.00', '1.75', '38.25', '["F-101","F-103"]', '[2]', '2', '[2,4]'],
    ['RMA-100B', 'O-100', '00123', 'damaged', 'USD', '20.00', '0.00', '20.00', '["F-102"]', '[2]', '3', '[3]'],
    ['RMA-200', 'O-200', '00456', 'resellable', 'EUR', '25.00', '2.50', '22.50', '["F-201"]', '[4]', '5', '[5]'],
    ['RMA-300', 'O-300', '00088', 'damaged', 'AED', '15.00', '0.00', '15.00', '["F-301"]', '[5]', '6', '[6]'],
  ]);
  expect(audit.summary).toMatchObject({ receivedUnits: '7', resellableUnits: '3', damagedUnits: '3', quarantinedUnits: '1', refundSource: 'provided' });
  return { audit, html };
}

async function capture(page: Page, anchor: Locator, filename: string) {
  const output = process.env.IMPORT_MEDIC_M29_SCREENSHOTS;
  if (!output) return;
  const directory = resolve(output === '1' ? 'docs/reports/screenshots/m29' : output);
  await mkdir(directory, { recursive: true });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await anchor.evaluate((element) => window.scrollBy({ top: element.getBoundingClientRect().top - 12, behavior: 'instant' }));
  await page.screenshot({ path: resolve(directory, filename + '.png'), animations: 'disabled' });
}

test('RMA demo and three local uploads preserve exact currency totals, grade-gated CSVs and branded offline custody', async ({ page, beginProcessing }, info) => {
  await openRma(page, beginProcessing);
  await page.keyboard.press('Enter');
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(panel(page).getByText('Synthetic file', { exact: true })).toHaveCount(3);
  await expect(panel(page).getByText('0 restock units', { exact: true })).toBeVisible();
  await expect(panel(page).locator('.rma-quantities dd')).toHaveText(['7', '3', '3', '1']);
  const totals = panel(page).getByRole('table', { name: 'Refund totals by currency', exact: true });
  await expect(totals.getByRole('row')).toHaveCount(4);
  for (const [index, row] of byCurrency.entries()) {
    const ticker = totals.getByRole('row').nth(index + 1);
    await expect(ticker.getByRole('rowheader')).toHaveText(row[0]);
    await expect(ticker.getByRole('cell')).toHaveText(row.slice(1));
  }
  const desktop = info.project.name === 'desktop';
  if (!desktop) {
    const scroller = panel(page).getByRole('region', { name: 'Scrollable refund totals by currency', exact: true });
    await scroller.focus();
    await expect(scroller).toBeFocused();
    await scroller.press('ArrowRight');
    await expect.poll(() => scroller.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
    await scroller.evaluate(element => { element.scrollLeft = 0; });
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
  }
  const access = await auditPage(page, 'workbench');
  await capture(page, panel(page).getByRole('heading', { name: desktop ? 'Reconcile customer returns and refunds' : 'Review RMA reconciliation', exact: true }),
    `${info.project.name}-m29-rma-reconciler`);
  await readyDownloads(page, info, 'demo', { orders: 'synthetic-orders.csv', inspection: 'synthetic-inspection.csv', refunds: 'synthetic-refunds.csv' });

  const branding = panel(page).locator('.signoff-branding summary');
  await branding.click();
  for (const [label, value] of [['Agency name', brand.agencyName], ['Prepared for', brand.preparedFor], ['Contact email or note', brand.contactNote]]) {
    await panel(page).getByLabel(label, { exact: true }).fill(value);
  }
  await panel(page).getByRole('radio', { name: 'Navy', exact: true }).check();
  await branding.click();
  await file(page, 'Orders CSV').setInputFiles(ORDERS);
  await file(page, 'Warehouse Inspection CSV').setInputFiles(INSPECTION);
  await file(page, 'Refund Payouts CSV').setInputFiles(REFUNDS);
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(panel(page).getByText('Synthetic file', { exact: true })).toHaveCount(0);
  const { audit, html } = await readyDownloads(page, info, 'uploaded');

  await page.context().setOffline(true);
  const offline = await page.context().newPage();
  const requests: string[] = [];
  offline.on('request', request => requests.push(request.url()));
  const url = pathToFileURL(html.path).href;
  await offline.goto(url);
  expect(offline.url()).toBe(url);
  const offlineBrand = offline.getByRole('complementary', { name: 'Agency branding', exact: true });
  for (const value of Object.values(brand)) await expect(offlineBrand).toContainText(value);
  await expect(offlineBrand).toHaveCSS('background-color', 'rgb(26, 54, 93)');
  await expect(offline.getByRole('heading', { name: 'RMA Reconciliation Sign-Off', exact: true })).toBeVisible();
  const offlineRows = offline.getByRole('table').getByRole('row');
  await expect(offlineRows).toHaveCount(4);
  for (const [index, row] of byCurrency.entries()) {
    await expect(offlineRows.nth(index + 1).getByRole('rowheader')).toHaveText(row[0]);
    await expect(offlineRows.nth(index + 1).getByRole('cell')).toHaveText(row.slice(1));
  }
  await expect(offline.locator('script,[src],[srcset],[href],[action],[formaction],[poster],base,form,iframe,embed,object,audit-note')).toHaveCount(0);
  expect(await offline.locator('*').evaluateAll(elements =>
    elements.flatMap(el => el.getAttributeNames().filter(name => /^on/i.test(name))))).toEqual([]);
  await expect(offline.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', CSP);
  const footer = await offline.locator('footer').innerText();
  for (const receipt of [audit.custody.inputs.orders, audit.custody.inputs.inspection, audit.custody.inputs.refunds,
    audit.custody.outputs.refundLedger, audit.custody.outputs.restockDelta, audit.custody.outputs.writeoffLedger]) {
    expect(footer).toContain(receipt.sha256);
  }
  await assertFits(offline);
  if (desktop) await capture(offline, offlineBrand, 'desktop-m29-rma-signoff');
  expect(requests).toEqual([url]);
  info.annotations.push({ type: 'm29-ready', description: JSON.stringify({
    access, requests, viewport: page.viewportSize(), edge: page.context().browser()?.version(), custody: audit.custody,
  }) });
  await offline.close();
});

test('A one-cent gross over-refund holds all operational files, retains physical lines and resets safely', async ({ page, beginProcessing }, info) => {
  await openRma(page, beginProcessing);
  await file(page, 'Orders CSV').setInputFiles(ORDERS);
  await file(page, 'Warehouse Inspection CSV').setInputFiles(INSPECTION);
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(status(page)).toContainText('Refund payout evidence is absent.');
  await expect(panel(page).getByText('Actual refund activity remains unverified.', { exact: false })).toBeVisible();
  const omitted = await download(page, info, 'omitted', 'refundLedger');
  expect(parseCsv(omitted.text)).toEqual([CSV_HEADERS.refundLedger]);
  const omittedAudit = JSON.parse((await download(page, info, 'omitted', 'audit')).text);
  expect(omittedAudit.summary).toMatchObject({ refundSource: 'omitted', receivedUnits: '7', resellableUnits: '3' });
  expect(omittedAudit.custody.inputs.refunds).toBeUndefined();
  expect(omittedAudit.custody.outputs.refundLedger).toEqual(await fingerprint(omitted.path));

  await file(page, 'Refund Payouts CSV').setInputFiles({ name: 'payouts.txt', mimeType: 'text/plain', buffer: Buffer.from('unrecognized source') });
  await expect(panel(page).getByRole('alert')).toHaveText('Choose one file with a .csv extension.');
  await expect(downloadGroup(page)).toHaveCount(0);
  const clearInvalid = panel(page).getByRole('button', { name: 'Clear Refund Payouts CSV (optional)', exact: true });
  await clearInvalid.focus();
  await clearInvalid.press('Enter');
  await expect(file(page, 'Refund Payouts CSV')).toBeFocused();
  await expect(status(page)).toHaveAttribute('data-state', 'ready');

  await file(page, 'Refund Payouts CSV').setInputFiles(OVER_REFUND);
  await expect(status(page)).toHaveAttribute('data-state', 'hold');
  await expect(downloadGroup(page).getByRole('button')).toHaveText([OUTPUTS.audit[0]]);
  const finding = panel(page).locator('[data-issue-code="over-refund"]');
  await expect(finding).toContainText('USD limit 100.00 · observed 100.01 · over by 0.01');
  for (const evidence of ['Order O-100', 'Orders CSV lines 2, 3', 'Warehouse Inspection CSV lines 2, 3', 'Refund Payouts CSV lines 2, 3, 4']) {
    await expect(finding).toContainText(evidence);
  }
  const { text } = await download(page, info, 'held', 'audit');
  const audit = JSON.parse(text);
  expect(audit.status).toBe('blocked');
  expect(audit.custody.inputs.refunds).toEqual(await fingerprint(OVER_REFUND));
  expect(audit.custody.outputs).toEqual({});
  expect(audit.verification.csvReadback).toEqual({});
  expect(audit.issues).toContainEqual(expect.objectContaining({ code: 'over-refund', orderId: 'O-100', line: 4,
    ordersLines: [2, 3], inspectionLines: [2, 3], refundLines: [2, 3, 4], currency: 'USD',
    expectedCents: '10000', actualCents: '10001', deltaCents: '1',
  }));
  info.annotations.push({ type: 'm29-hold', description: JSON.stringify({ custody: audit.custody, issues: audit.issues }) });
  const clear = panel(page).getByRole('button', { name: 'Clear Warehouse Inspection CSV', exact: true });
  await clear.focus();
  await clear.press('Enter');
  await expect(file(page, 'Warehouse Inspection CSV')).toBeFocused();
  await expect(status(page)).toHaveAttribute('data-state', 'waiting');
  await expect(downloadGroup(page)).toHaveCount(0);
  await expect(finding).toHaveCount(0);
  await assertFits(page);
});
