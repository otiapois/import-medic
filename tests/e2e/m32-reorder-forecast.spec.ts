import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { assertFits, test } from './browser';
import { auditPage } from './m10-accessibility';
import { button, csv, parseCsv, save } from './m7-files';
import { metric } from './m8-reports';

const VIEW = 'Lead-Time & Safety Stock';
const DEMO = 'Synthetic Seasonal Lead-Time Forecast Demo';
const BRAND = {
  'Agency name': 'Northline <script>alert(1)</script> & Co.',
  'Prepared for': 'Harbor <img src="https://example.invalid/forecast">',
  'Contact email or note': 'Seasonal review //planning.invalid, "North" scope',
};
const CSP = "default-src 'none'; script-src 'none'; connect-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
const ARTIFACTS = {
  csv: ['Download PO-Ready Thresholds CSV', 'replenishment-thresholds.csv'],
  audit: ['Download Audit JSON', 'reorder-forecast-audit.json'],
  html: ['Download Branded Printable Forecast HTML', 'replenishment-forecast-plan.html'],
} as const;
type Artifact = keyof typeof ARTIFACTS;

const panel = (page: Page) => page.getByTestId('reorder-forecast-panel');
const status = (page: Page) => panel(page).getByTestId('reorder-forecast-status');
const field = (page: Page, name: string) => panel(page).getByLabel(name, { exact: true });
const scroller = (page: Page) => panel(page).getByRole('region', { name: 'Replenishment forecast rows', exact: true });
const table = (page: Page) => panel(page).getByRole('table', { name: 'Replenishment forecast', exact: true });
const row = (page: Page, sku: string) => table(page).getByRole('row').filter({ has: page.getByRole('rowheader', { name: sku, exact: true }) });
const group = (page: Page) => page.getByRole('group', { name: 'Inventory workflow', exact: true });
const viewButton = (page: Page, name: string) => group(page).getByRole('button', { name, exact: true });
const artifact = (page: Page, kind: Artifact) => panel(page).getByRole('button', { name: ARTIFACTS[kind][0], exact: true });
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const receipt = (filename: string, bytes: Buffer) => ({ filename, byteLength: bytes.length, sha256: hash(bytes) });

async function openForecast(page: Page, begin: () => void, primePurchaseOrder = false) {
  const initialRequests: string[] = [];
  const record = (request: { url(): string }) => initialRequests.push(new URL(request.url()).pathname);
  page.on('request', record);
  await page.goto(mountSitePath('/shopify-price-update-diff', normalizeSiteBase(process.env.VITE_BASE)), { waitUntil: 'networkidle' });
  const modes = page.getByRole('tablist', { name: /studio/i });
  await expect(modes.getByRole('tab')).toHaveCount(6);
  await modes.getByRole('tab', { name: 'Inventory Sync', exact: true }).click();
  await expect(viewButton(page, 'Inventory Update')).toHaveAttribute('aria-pressed', 'true');
  await expect(group(page).getByRole('button')).toHaveText(['Inventory Update', 'Reorder PO Pack', 'Landed Cost Calculator', 'Stock Transfer', VIEW]);
  expect(initialRequests.filter(path => /reorder-?forecast/i.test(path))).toEqual([]);
  if (primePurchaseOrder) {
    await viewButton(page, 'Reorder PO Pack').click();
    await expect(page.getByRole('heading', { name: 'Plan reorder purchase orders', exact: true })).toBeVisible();
  }
  await viewButton(page, 'Inventory Update').focus();
  for (const name of ['Reorder PO Pack', 'Landed Cost Calculator', 'Stock Transfer', VIEW]) {
    await page.keyboard.press('Tab');
    await expect(viewButton(page, name)).toBeFocused();
  }
  const launch = viewButton(page, VIEW);
  await launch.press('Enter');
  await expect(launch).toHaveAttribute('aria-pressed', 'true');
  await expect(status(page)).toHaveText('Choose both source files or try the seasonal demo.');
  await page.keyboard.press('Tab');
  await expect(button(page, DEMO)).toBeFocused();
  await page.waitForLoadState('networkidle');
  expect(initialRequests.some(path => /reorder-?forecast/i.test(path))).toBe(true);
  page.off('request', record);
  begin();
}

async function download(page: Page, info: TestInfo, kind: Artifact, stage: string) {
  const [label, filename] = ARTIFACTS[kind];
  const { path, text } = await save(page, info, label, filename, stage);
  return { path, text, fingerprint: receipt(basename(path), await readFile(path)) };
}

async function capture(page: Page, name: string, anchor?: Locator) {
  const dir = process.env.IMPORTMEDIC_M32_SCREENSHOT_DIR;
  if (!dir) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  if (anchor) await anchor.evaluate(element => window.scrollBy({ top: element.getBoundingClientRect().top - 16, behavior: 'instant' }));
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: resolve(dir, name), animations: 'disabled' });
}

async function openReport(page: Page, report: Awaited<ReturnType<typeof download>>) {
  expect(report.text).not.toMatch(/<script\b|https?:\/\/|\/\/|@import\b|url\s*\(/i);
  await page.context().setOffline(true);
  const offline = await page.context().newPage();
  const requests: string[] = [];
  offline.on('request', (request) => requests.push(request.url()));
  const url = pathToFileURL(report.path).href;
  await offline.goto(url);
  expect(offline.url()).toBe(url);
  await expect(offline.getByRole('heading', { name: 'Replenishment Forecast Plan', exact: true })).toBeVisible();
  await expect(offline.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', CSP);
  await expect(offline.locator('script,[src],[srcset],[href],[action],[formaction],[poster],base,form,iframe,object,embed')).toHaveCount(0);
  expect(await offline.locator('*').evaluateAll(elements =>
    elements.flatMap(element => element.getAttributeNames().filter(name => /^on/i.test(name))))).toEqual([]);
  await assertFits(offline);
  return { offline, requests, url };
}

async function printForecast(page: Page, info: TestInfo) {
  await page.emulateMedia({ media: 'print' });
  const prints = [];
  for (const [format, width, expectedPoints] of [['A4', 702, [595.3, 841.9]], ['Letter', 720, [612, 792]]] as const) {
    await page.setViewportSize({ width, height: 1000 });
    const bounds = await page.locator('table,table th,table td,main,footer').evaluateAll(elements =>
      elements.map(element => {
        const { left, right } = element.getBoundingClientRect();
        return { left, right };
      }));
    expect(bounds.length, 'Visible forecast table and detail cells').toBeGreaterThan(10);
    for (const { left, right } of bounds) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(width);
    }
    const brokenWords = await page.locator('table th,table td').evaluateAll(cells => cells.flatMap(cell => {
      const { left, right } = cell.getBoundingClientRect();
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      const broken: string[] = [];
      while (walker.nextNode()) {
        const node = walker.currentNode;
        for (const match of (node.textContent ?? '').matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          const fragments = range.getClientRects();
          if (fragments.length !== 1 || fragments[0].left < left || fragments[0].right > right) broken.push(match[0]);
        }
      }
      return broken;
    }));
    expect(brokenWords, `${format} forecast words fit their own cells`).toEqual([]);
    const pdf = await page.pdf({ format, printBackground: true });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const signature = pdf.toString('latin1');
    expect(signature.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    const mediaBox = /\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/.exec(signature);
    expect(mediaBox).not.toBeNull();
    expect(Math.abs(Number(mediaBox![1]) - expectedPoints[0])).toBeLessThan(2);
    expect(Math.abs(Number(mediaBox![2]) - expectedPoints[1])).toBeLessThan(2);
    const name = `replenishment-forecast-${format.toLowerCase()}.pdf`;
    await writeFile(info.outputPath(name), pdf);
    prints.push({ format, width, bounds, ...receipt(name, pdf) });
  }
  return prints;
}

test('M32 seasonal demo renders four risk tiers and exports a branded single-page forecast offline', async ({ page, beginProcessing }, info) => {
  await openForecast(page, beginProcessing);
  await expect(field(page, 'Safety Buffer Days')).toHaveValue('7');
  await expect(field(page, 'Target Cover Days')).toHaveValue('14');
  const branding = panel(page).locator('.signoff-branding > summary');
  await branding.click();
  for (const [name, value] of Object.entries(BRAND)) await field(page, name).fill(value);
  await panel(page).getByRole('radio', { name: 'Navy', exact: true }).check();
  await branding.click();
  await button(page, DEMO).press('Enter');
  await expect(status(page)).toHaveAttribute('data-ready', 'true');
  await expect(page.getByRole('region', { name: 'Guided progress', exact: true })).toHaveAttribute('data-step', '3');
  const metrics = panel(page).locator('dl[aria-label="Forecast risk totals"]');
  for (const label of ['Critical Stockouts', 'At Reorder Point', 'Healthy SKUs', 'Slow Movers']) await metric(metrics, label, '1');
  await expect(table(page).getByRole('rowheader')).toHaveText(['00123', '00124', '00125', '00126']);
  for (const [sku, cells] of [
    ['00123', ['Critical', 'North', '12', '21', '14', '56', '70', '6.0']],
    ['00124', ['Warning', 'North', '12', '3', '7', '12', '18', '7.6']],
    ['00125', ['Healthy', 'North', '23', '4', '3', '9', '20', '15.3']],
    ['00126', ['Slow mover', 'North', '9', '14', '0', '0', '0', 'No Sales']],
  ] as const) await expect(row(page, sku).getByRole('cell')).toHaveText([...cells]);

  const reorder = table(page).getByRole('columnheader', { name: 'Reorder Point', exact: true });
  await reorder.getByRole('button').press('Enter');
  await expect(reorder).toHaveAttribute('aria-sort', 'ascending');
  await expect(table(page).getByRole('rowheader')).toHaveText(['00126', '00125', '00124', '00123']);
  await reorder.getByRole('button').press('Enter');
  await expect(reorder).toHaveAttribute('aria-sort', 'descending');
  await expect(table(page).getByRole('rowheader')).toHaveText(['00123', '00124', '00125', '00126']);
  const access = await auditPage(page, 'workbench');
  const region = scroller(page);
  await region.evaluate(element => { element.scrollLeft = 0; });
  if (info.project.name === 'mobile') {
    const framing = await table(page).locator('tbody th').evaluateAll(elements => elements.map(element => {
      const { left, right } = element.getBoundingClientRect();
      const container = element.closest('.table-scroll')!.getBoundingClientRect();
      const sku = document.createRange();
      sku.selectNodeContents(element.querySelector('code')!);
      return left >= container.left && right <= container.right && sku.getClientRects().length === 1;
    }));
    expect(framing).toEqual([true, true, true, true]);
  }
  const heading = info.project.name === 'desktop' ? VIEW : 'Forecast review';
  await capture(page, `${info.project.name}-m32-reorder-forecast.png`, panel(page).getByRole('heading', { name: heading, exact: true }));
  if (info.project.name === 'mobile') {
    await region.focus();
    await expect(region).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => region.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
    await assertFits(page);
  }

  const thresholds = await download(page, info, 'csv', 'demo');
  expect(parseCsv(thresholds.text)).toEqual([
    ['SKU', 'Available', 'Location', 'Reorder Point', 'Target Stock'],
    ['00123', '12', 'North', '56', '70'], ['00124', '12', 'North', '12', '18'],
    ['00125', '23', 'North', '9', '20'], ['00126', '9', 'North', '0', '0'],
  ]);
  const audit = JSON.parse((await download(page, info, 'audit', 'demo')).text);
  const report = await download(page, info, 'html', 'demo');
  expect(audit.status).toBe('ready');
  expect(audit.custody.outputs).toEqual({ csv: thresholds.fingerprint, html: report.fingerprint });
  const { offline, requests, url } = await openReport(page, report);
  const brand = offline.getByRole('complementary', { name: 'Agency branding', exact: true });
  for (const value of Object.values(BRAND)) await expect(brand).toContainText(value);
  await expect(brand).toHaveCSS('background-color', 'rgb(26, 54, 93)');
  for (const sha of [audit.custody.velocity.sha256, audit.custody.supplier.sha256, thresholds.fingerprint.sha256]) {
    await expect(offline.locator('footer')).toContainText(sha);
  }
  await expect(offline.locator('table tbody tr')).toHaveCount(4);
  for (const sku of ['00123', '00124', '00125', '00126']) await expect(offline.locator('table')).toContainText(sku);
  if (info.project.name === 'desktop') await capture(offline, 'desktop-m32-forecast-html.png');
  const printProof = await printForecast(offline, info);
  expect(requests).toEqual([url]);
  info.annotations.push({ type: 'm32-ready', description: JSON.stringify({ access, printProof, custody: audit.custody, requests }) });
  await offline.close();
});

async function supplierWorkbook() {
  const book = unzipSync(await readFile(resolve('fixtures/supplier-delta/synthetic-pricebook.xlsx')));
  const cell = (reference: string, value: string) => `<c r="${reference}" t="inlineStr"><is><t>${value}</t></is></c>`;
  const headers = ['SKU', 'Lead Time Days', 'Safety Buffer Days', 'Target Cover Days', 'Location'];
  const sheet = (days: string, firstLine: number) =>
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
    `<row r="1">${headers.map((value, index) => cell('ABCDE'[index] + '1', value)).join('')}</row>` +
    `<row r="${firstLine}">${cell('A' + firstLine, '00017')}<c r="B${firstLine}"><v>${days}</v></c>${cell('E' + firstLine, 'North')}</row>` +
    `<row r="11">${cell('A11', '00028')}<c r="B11"><v>2</v></c>${cell('E11', 'North')}</row></sheetData></worksheet>`;
  book['xl/worksheets/sheet2.xml'] = strToU8(sheet('3', 7));
  book['xl/worksheets/sheet3.xml'] = strToU8(sheet('-3', 8));
  return {
    name: 'supplier <lead-source> & partners.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(zipSync(book, { mtime: new Date(2020, 0, 1) })),
  };
}

test('M32 requires the exact supplier worksheet, invalidates prior exports and feeds downloaded thresholds to M22', async ({ page, beginProcessing }, info) => {
  await openForecast(page, beginProcessing, true);
  const velocity = csv('velocity <img src=x> & North.csv', [
    ['SKU', 'Available Stock', 'Units Sold', 'Lookback Days'], ['00017', '4', '11', '7'], ['00028', '4', '0', '7'],
  ]);
  const workbook = await supplierWorkbook();
  await field(page, 'Choose Velocity CSV').setInputFiles(velocity);
  await field(page, 'Choose Supplier Lead-Time File').setInputFiles(workbook);
  const sheets = panel(page).getByRole('combobox', { name: 'Supplier worksheet', exact: true });
  await expect(sheets.locator('option')).toHaveText(['Choose a visible worksheet', 'Instructions', 'Q4_Prices', 'Q3_Prices']);
  await expect(sheets).toHaveValue('');
  await expect(artifact(page, 'csv')).toHaveCount(0);
  await sheets.selectOption('Q4_Prices');
  await expect(status(page)).toHaveAttribute('data-ready', 'true');
  await expect(row(page, '00017').getByRole('cell')).toHaveText(['Critical', 'North', '4', '3', '11', '16', '27', '2.5']);
  const thresholds = await download(page, info, 'csv', 'uploaded');
  expect(parseCsv(thresholds.text)).toEqual([
    ['SKU', 'Available', 'Location', 'Reorder Point', 'Target Stock'],
    ['00017', '4', 'North', '16', '27'], ['00028', '4', 'North', '0', '0'],
  ]);
  const audit = JSON.parse((await download(page, info, 'audit', 'uploaded')).text);
  expect(audit.custody.velocity).toEqual(receipt(velocity.name, velocity.buffer));
  expect(audit.custody.supplier).toMatchObject({ ...receipt(workbook.name, workbook.buffer), selectedSheet: 'Q4_Prices' });
  expect(audit.rows).toContainEqual(expect.objectContaining({ sku: '00017', velocityLine: 2, supplierLine: 7 }));
  expect(audit.custody.outputs.csv).toEqual(thresholds.fingerprint);
  const report = await download(page, info, 'html', 'uploaded');
  expect(audit.custody.outputs.html).toEqual(report.fingerprint);
  const { offline, requests, url } = await openReport(page, report);
  await expect(offline.locator('footer')).toContainText(velocity.name);
  await expect(offline.locator('footer')).toContainText(workbook.name);
  expect(requests).toEqual([url]);
  await offline.close();
  await page.context().setOffline(false);

  await field(page, 'Safety Buffer Days').fill('8');
  await expect(artifact(page, 'csv')).toHaveCount(0);
  await expect(row(page, '00017').getByRole('cell')).toHaveText(['Critical', 'North', '4', '3', '13', '18', '27', '2.5']);
  await field(page, 'Target Cover Days').fill('12');
  await expect(artifact(page, 'csv')).toHaveCount(0);
  await expect(row(page, '00017').getByRole('cell')).toHaveText(['Critical', 'North', '4', '3', '13', '18', '24', '2.5']);
  await sheets.selectOption('Q3_Prices');
  await expect(artifact(page, 'csv')).toHaveCount(0);
  await expect(status(page)).toHaveAttribute('data-held', 'true');
  const issue = panel(page).getByRole('list', { name: 'Forecast diagnostics' }).locator('[data-issue-code="invalid-whole-number"]');
  await expect(issue).toContainText(`Supplier lead-time file (${workbook.name} · Q3_Prices) · physical line 8`);
  await expect(issue).toContainText('Lead Time Days');
  await expect(artifact(page, 'html')).toHaveCount(0);
  const held = JSON.parse((await download(page, info, 'audit', 'worksheet-hold')).text);
  expect(held.custody.outputs).toEqual({});
  expect(held.custody.supplier.selectedSheet).toBe('Q3_Prices');
  expect(held.issues).toContainEqual(expect.objectContaining({ source: 'supplier', line: 8, column: 'Lead Time Days', value: '-3' }));
  const broken = { ...workbook, name: 'unreadable-lead-times.xlsx', buffer: Buffer.from('This is not an XLSX archive.') };
  await field(page, 'Choose Supplier Lead-Time File').setInputFiles(broken);
  await expect(sheets).toHaveCount(0);
  await expect(artifact(page, 'audit')).toHaveCount(0);
  await expect(status(page)).toHaveAttribute('data-held', 'true');
  await expect(panel(page).getByRole('list', { name: 'Forecast diagnostics' })).toContainText(broken.name);
  const unreadable = JSON.parse((await download(page, info, 'audit', 'unreadable-workbook')).text);
  expect(unreadable.custody.supplier).toMatchObject(receipt(broken.name, broken.buffer));
  expect(unreadable.custody.outputs).toEqual({});
  const clear = panel(page).getByRole('button', { name: 'Clear supplier lead-time file', exact: true });
  await clear.press('Enter');
  await expect(field(page, 'Choose Supplier Lead-Time File')).toBeFocused();
  await expect(artifact(page, 'audit')).toHaveCount(0);

  await viewButton(page, 'Reorder PO Pack').click();
  await page.getByLabel('Choose Inventory CSV', { exact: true }).setInputFiles(thresholds.path);
  await page.getByLabel('Choose supplier catalog', { exact: true }).setInputFiles(csv('catalog.csv', [
    ['SKU', 'Unit Cost', 'MOQ', 'Case Pack'], ['00017', '2.00', '12', '6'], ['00028', '2.00', '1', '1'],
  ]));
  await expect(page.getByTestId('purchase-order-status')).toHaveAttribute('data-ready', 'true');
  const purchase = await save(page, info, 'Download Consolidated Summary CSV', 'po-consolidated-summary.csv', 'm22-handoff');
  expect(parseCsv(purchase.text)).toEqual([
    ['SKU', 'Current Qty', 'Reorder Point', 'Order Qty', 'Chosen Supplier', 'Unit Cost', 'Line Total'],
    ['00017', '4', '16', '24', 'catalog', '2.00', '48.00'],
  ]);
});

test('M32 invalid velocity and duplicate supplier records show physical lines and audit-only downloads', async ({ page, beginProcessing }, info) => {
  await openForecast(page, beginProcessing);
  const velocity = csv('negative-velocity.csv', [
    ['SKU', 'Available Stock', 'Units Sold', 'Period Days', 'Note'],
    ['00123', '12', '28', '14', 'Seasonal\nitem'], ['00124', '12', '-2', '0', 'After the multiline row'],
  ]);
  const supplier = csv('duplicate-lead-times.csv', [
    ['SKU', 'Location', 'Lead Time Days'], ['00123', 'North', '21'], ['00124', 'North', '3'], ['00124', 'North', '5'],
  ]);
  await field(page, 'Choose Velocity CSV').setInputFiles(velocity);
  await field(page, 'Choose Supplier Lead-Time File').setInputFiles(supplier);
  await expect(status(page)).toHaveAttribute('data-held', 'true');
  const diagnostics = panel(page).getByRole('list', { name: 'Forecast diagnostics', exact: true });
  await expect(diagnostics.locator('[data-issue-code="invalid-whole-number"]').first()).toContainText('Velocity CSV (negative-velocity.csv) · physical line 4');
  await expect(diagnostics.locator('[data-issue-code="duplicate-sku-location"]')).toContainText('Supplier lead-time file (duplicate-lead-times.csv) · physical lines 3, 4');
  await expect(artifact(page, 'csv')).toHaveCount(0);
  await expect(artifact(page, 'html')).toHaveCount(0);
  const audit = JSON.parse((await download(page, info, 'audit', 'csv-hold')).text);
  expect(audit.status).toBe('blocked');
  expect(audit.rows).toEqual([]);
  expect(audit.custody.velocity).toEqual(receipt(velocity.name, velocity.buffer));
  expect(audit.custody.supplier).toMatchObject(receipt(supplier.name, supplier.buffer));
  expect(audit.custody.outputs).toEqual({});
  expect(audit.issues).toEqual(expect.arrayContaining([
    expect.objectContaining({ source: 'velocity', line: 4, column: 'Units Sold', value: '-2' }),
    expect.objectContaining({ source: 'velocity', line: 4, column: 'Period Days', value: '0' }),
    expect.objectContaining({ source: 'supplier', lines: [3, 4], sku: '00124' }),
  ]));
});
