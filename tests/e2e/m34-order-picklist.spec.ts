import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import Papa from 'papaparse';
import { mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { assertFits, test } from './browser';
import { auditPage } from './m10-accessibility';

const STUDIO = '/shopify-price-update-diff';
const DESTINATION = STUDIO + '#task=order-picklist';
const LAUNCH = 'Build Warehouse Pick List';
const VIEW = 'Warehouse Pick List';
const DEMO = 'Try Synthetic Shopify + WooCommerce + Salla Demo';
const CSP = "default-src 'none'; script-src 'none'; connect-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
const ARTIFACTS = {
  picklist: ['Download Unified Pick List CSV', 'unified-warehouse-picklist.csv'],
  exceptions: ['Download Exceptions CSV', 'picklist-exceptions.csv'],
  shortages: ['Download Shortages CSV', 'picklist-shortages.csv'],
  audit: ['Download Audit JSON', 'order-picklist-audit.json'],
  html: ['Download Printable Pick Sheet HTML', 'warehouse-pick-sheet.html'],
} as const;
const BRAND = { agencyName: 'Morning Shift <Fulfillment>', preparedFor: 'مستودع الخليج',
  contactNote: 'Local notes <ops> https://invalid.example/tracker and //invalid.example/pixel', accentKey: 'navy' };
const path = (route: string) => mountSitePath(route, normalizeSiteBase(process.env.VITE_BASE));
const launcher = (page: Page) => page.getByRole('region', { name: 'What do you need to do?', exact: true });
const entry = (page: Page) => launcher(page).getByRole('link', { name: LAUNCH, exact: true });
const strip = (page: Page) => page.getByRole('region', { name: 'Guided progress', exact: true });
const panel = (page: Page) => page.getByRole('region', { name: VIEW, exact: true });
const status = (page: Page) => page.getByTestId('order-picklist-status');
const intake = (page: Page) => panel(page).getByRole('group', { name: 'Files and examples for this task', exact: true });
const review = (page: Page) => panel(page).getByRole('region', { name: 'Review warehouse picks', exact: true });
const rows = (page: Page) => panel(page).getByRole('table', { name: 'Warehouse picks by bin', exact: true }).locator('tbody tr');
const button = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true });
const chooser = (page: Page, name: string) => panel(page).getByLabel(name, { exact: true });
const channel = (page: Page, slot: number) => panel(page).getByRole('combobox', { name: 'Channel ' + slot, exact: true });
const partial = (page: Page) => panel(page).getByRole('checkbox', { name: 'Allow a pick list for fully stocked SKUs only', exact: true });
const hasher = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const receipt = (filename: string, bytes: Uint8Array) => ({ filename, byteLength: bytes.length, sha256: hasher(bytes) });
const csvFile = (name: string, text: string) => ({ name, buffer: Buffer.from(text, 'utf8'), mimeType: 'text/csv' });

async function aboveFold(page: Page, locator: Locator) {
  await expect(locator).toBeVisible();
  const box = (await locator.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.y + box.height, `${locator} bottom within viewport`).toBeLessThanOrEqual(viewport.height);
  return box;
}

async function openDirect(page: Page) {
  const response = await page.goto(path(DESTINATION));
  expect(response?.status()).toBe(200);
  expect(response?.headers()['content-security-policy']).toContain("connect-src 'none'");
  await expect(intake(page)).toBeFocused();
}

async function save(page: Page, info: TestInfo, kind: keyof typeof ARTIFACTS, stage: string) {
  const [label, filename] = ARTIFACTS[kind];
  const [download] = await Promise.all([page.waitForEvent('download'), button(page, label).click()]);
  expect(download.suggestedFilename()).toBe(filename);
  const location = info.outputPath(stage, filename);
  await mkdir(dirname(location), { recursive: true });
  await download.saveAs(location);
  expect(await download.failure()).toBeNull();
  const bytes = await readFile(location);
  expect(bytes.length).toBeGreaterThan(0);
  return { location, bytes, receipt: receipt(filename, bytes) };
}

function csvRows(bytes: Uint8Array) {
  const csv = Papa.parse<Record<string, string>>(new TextDecoder('utf-8', { fatal: true }).decode(bytes), { header: true, skipEmptyLines: true });
  expect(csv.errors).toEqual([]);
  return csv.data;
}

async function capture(page: Page, filename: string, anchor?: Locator) {
  const dir = process.env.IMPORTMEDIC_M34_SCREENSHOT_DIR;
  if (!dir) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  if (anchor) await anchor.evaluate(el => window.scrollBy({ top: el.getBoundingClientRect().top - 18, behavior: 'instant' }));
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: resolve(dir, filename), animations: 'disabled' });
}

async function verifyOffline(page: Page, info: TestInfo, file: Awaited<ReturnType<typeof save>>, options: {
  stage: string; pickCheckboxes: number; sampleSku: string; notice?: string; branding?: typeof BRAND; screenshots?: boolean;
}) {
  expect(file.bytes.toString('utf8')).not.toMatch(/<script\b|https?:\/\/|\/\/|@import\b|url\s*\(/i);
  await page.context().setOffline(true);
  const offline = await page.context().newPage();
  const requests: string[] = [];
  offline.on('request', request => requests.push(request.url()));
  const localUrl = pathToFileURL(file.location).href;
  await offline.goto(localUrl);
  expect(offline.url()).toBe(localUrl);
  await expect(offline.getByRole('heading', { name: 'Warehouse Pick Sheet', exact: true })).toBeVisible();
  await expect(offline.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', CSP);
  await expect(offline.locator('script,[src],[srcset],[href],[action],[formaction],[poster],base,form,iframe,object,embed')).toHaveCount(0);
  const boxes = offline.getByRole('checkbox');
  await expect(boxes).toHaveCount(options.pickCheckboxes);
  const first = offline.getByRole('checkbox', { name: 'Mark ' + options.sampleSku + ' picked', exact: true });
  await first.press('Space');
  await expect(first).toBeFocused();
  await expect(first).toBeChecked();
  await first.press('Space');
  await expect(first).not.toBeChecked();
  await expect(offline.getByRole('heading', { name: 'SHA-256 chain of custody', exact: true })).toBeVisible();
  if (options.notice) await expect(offline.locator('main')).toContainText(options.notice);
  if (options.branding) {
    const brand = offline.getByRole('complementary', { name: 'Agency branding', exact: true });
    for (const value of [options.branding.agencyName, options.branding.preparedFor, options.branding.contactNote]) {
      await expect(brand).toContainText(value);
    }
    await expect(brand).toHaveCSS('background-color', 'rgb(26, 54, 93)');
  }
  await assertFits(offline);
  if (options.screenshots && info.project.name === 'desktop') await capture(offline, 'desktop-m34-pick-sheet.png');

  await offline.emulateMedia({ media: 'print' });
  const prints = [];
  for (const [format, width, height, points] of [['A4', 702, 1010, [595.3, 841.9]], ['Letter', 720, 936, [612, 792]]] as const) {
    await offline.setViewportSize({ width, height });
    const geometry = await offline.locator('table, tbody tr, tbody input, footer').evaluateAll((elements) => elements.map(el => {
      const { left, top, right, bottom, width, height } = el.getBoundingClientRect();
      return { element: el.tagName, left, top, right, bottom, width, height };
    }));
    expect(geometry.length).toBe(options.pickCheckboxes * 2 + 2);
    for (const rect of geometry) {
      expect(rect.left).toBeGreaterThanOrEqual(0);
      expect(rect.top).toBeGreaterThanOrEqual(0);
      expect(rect.right).toBeLessThanOrEqual(width);
      expect(rect.bottom).toBeLessThanOrEqual(height);
      expect(rect.height).toBeGreaterThan(6);
    }
    const bytes = await offline.pdf({ format, printBackground: true });
    const structure = bytes.toString('latin1');
    expect(structure.startsWith('%PDF-')).toBe(true);
    expect(structure.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    const media = /\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/.exec(structure);
    expect(media).not.toBeNull();
    expect(Math.abs(Number(media![1]) - points[0])).toBeLessThan(2);
    expect(Math.abs(Number(media![2]) - points[1])).toBeLessThan(2);
    const filename = 'warehouse-pick-sheet-' + format.toLowerCase() + '.pdf';
    await writeFile(info.outputPath(options.stage, filename), bytes);
    prints.push({ format, geometry, ...receipt(filename, bytes) });
  }
  expect(requests).toEqual([localUrl]);
  info.annotations.push({ type: 'offline browser and actual PDFs', description: JSON.stringify({ prints, requests }) });
  await offline.close();
  await page.context().setOffline(false);
}

test('M34 direct links open one warehouse workflow and preserve the original launcher and inventory keyboard paths', async ({ page }, info) => {
  const requests: string[] = [];
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  const firstFold = [];
  for (const route of ['/?mode=advanced', STUDIO]) {
    await page.goto(path(route));
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const old = launcher(page).getByRole('link', { name: 'Check Salla / Zid CSV', exact: true });
    await expect(launcher(page).getByRole('button')).toHaveCount(4);
    await expect(entry(page)).toHaveAttribute('href', path(DESTINATION));
    const defaultChooser = route === '/?mode=advanced' ? 'Choose CSV file' : 'Choose Shopify baseline CSV';
    const coldPicker = page.locator('.file-picker label:visible').and(page.getByText(defaultChooser, { exact: true }));
    const coldDemo = page.getByRole('button', { name: 'Try Live Demo (No File Needed)', exact: true });
    const coldTemplate = page.getByRole('button', { name: 'Download Sample CSV Template', exact: true });
    firstFold.push({ route, old: await aboveFold(page, old), current: await aboveFold(page, entry(page)),
      coldPicker: await aboveFold(page, coldPicker), coldDemo: await aboveFold(page, coldDemo), coldTemplate: await aboveFold(page, coldTemplate) });
    await old.focus();
    await page.keyboard.press('Tab');
    await expect(entry(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(launcher(page).getByRole('button').first()).toBeFocused();
    await entry(page).press('Enter');
    await expect(intake(page)).toBeFocused();
    expect(new URL(page.url()).pathname + new URL(page.url()).hash).toBe(path(DESTINATION));
    await expect(page.getByRole('tablist', { name: 'Price Update Studio mode', exact: true }).getByRole('tab')).toHaveCount(6);
    await expect(strip(page).locator('li')).toHaveText(['1Add orders and stock', '2Review picks and holds', '3Download pick files']);
    await page.evaluate(async () => {
      await document.fonts.ready;
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    firstFold.push({ route, demo: await aboveFold(page, button(page, DEMO)),
      primaryPicker: await aboveFold(page, panel(page).locator('.file-picker label').filter({ hasText: 'Choose Order CSV 1' })) });
    await page.keyboard.press('Tab');
    await expect(button(page, DEMO)).toBeFocused();
  }
  await page.goBack();
  await expect(page.getByRole('tab', { name: 'Build Update', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.goForward();
  await expect(intake(page)).toBeFocused();
  const modes = page.getByRole('group', { name: 'Inventory workflow', exact: true });
  const pick = modes.getByRole('link', { name: VIEW, exact: true });
  await expect(pick).toHaveAttribute('aria-current', 'true');
  await pick.focus();
  for (const name of ['Inventory Update', 'Reorder PO Pack', 'Landed Cost Calculator', 'Stock Transfer', 'Lead-Time & Safety Stock']) {
    await page.keyboard.press('Tab');
    await expect(modes.getByRole('button', { name, exact: true })).toBeFocused();
  }
  await pick.press('Enter');
  await expect(intake(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button(page, DEMO)).toBeFocused();
  expect(requests.filter(request => /order-picklist\.worker/i.test(request))).toEqual([]);
  info.annotations.push({ type: 'warehouse first-fold geometry', description: JSON.stringify(firstFold) });
});

test('M34 synthetic demo shows live totals, exports exact bin rows, and prints a branded sheet entirely offline', async ({ page, beginProcessing }, info) => {
  const start = performance.now();
  await page.goto(path('/?mode=advanced'));
  await entry(page).click();
  await expect(intake(page)).toBeFocused();
  beginProcessing();
  await strip(page).evaluate(el => {
    const steps = [el.getAttribute('data-step')];
    el.setAttribute('data-observed-steps', steps.join(','));
    new MutationObserver(() => {
      steps.push(el.getAttribute('data-step'));
      el.setAttribute('data-observed-steps', steps.join(','));
    }).observe(el, { attributes: true, attributeFilter: ['data-step'] });
  });
  const beganDemo = performance.now();
  await button(page, DEMO).click();
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(rows(page)).toHaveCount(3);
  const demoMs = Math.round(performance.now() - beganDemo);
  expect(demoMs).toBeLessThan(2_000);
  await expect(strip(page)).toHaveAttribute('data-step', '3');
  await expect(strip(page)).toHaveAttribute('data-observed-steps', /^1(?:,1)*,2(?:,2)*,3/);
  const kpis = panel(page).locator('dl[aria-label="Warehouse pick list totals"] > div');
  await expect(kpis.locator('dd')).toHaveText(['4', '3', '11', '11', '0', '0', '0']);
  for (const [slot, expected] of ['shopify-orders', 'woocommerce-orders', 'salla-orders'].entries()) {
    await expect(channel(page, slot + 1)).toHaveValue(expected);
  }
  await expect(rows(page).locator('td:nth-child(1)')).toHaveText(['A-03', 'B-02', 'C-01']);
  const pickfile = await save(page, info, 'picklist', 'demo');
  const elapsed = Math.round(performance.now() - start);
  expect(elapsed).toBeLessThan(10_000);
  expect(csvRows(pickfile.bytes)).toEqual([
    { Bin: 'A-03', SKU: 'MUG-08', 'Total Units to Pick': '1', 'Channel Breakdown': 'shopify-orders: 1', 'Available Stock': '8', 'Remaining After Pick': '7', 'Order Count': '1' },
    { Bin: 'B-02', SKU: '00123', 'Total Units to Pick': '5', 'Channel Breakdown': 'shopify-orders: 2 | woocommerce-orders: 3', 'Available Stock': '7', 'Remaining After Pick': '2', 'Order Count': '2' },
    { Bin: 'C-01', SKU: 'TEA-04', 'Total Units to Pick': '5', 'Channel Breakdown': 'woocommerce-orders: 1 | salla-orders: 4', 'Available Stock': '5', 'Remaining After Pick': '0', 'Order Count': '2' },
  ]);

  const drawer = panel(page).locator('.signoff-branding > summary');
  await drawer.click();
  await chooser(page, 'Load Workspace Profile (.json)').setInputFiles({
    name: 'warehouse-profile.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 1, platform: 'shopify', storeName: 'Morning Shift', storeCurrency: 'USD', branding: BRAND })),
  });
  await expect(panel(page).getByText('Agency branding loaded from the workspace profile.', { exact: true })).toBeVisible();
  await drawer.click();
  const auditFile = await save(page, info, 'audit', 'demo');
  const exceptionsFile = await save(page, info, 'exceptions', 'demo');
  const html = await save(page, info, 'html', 'demo');
  const audit = JSON.parse(auditFile.bytes.toString('utf8'));
  expect(audit.status).toBe('ready');
  expect(audit.custody.outputs).toEqual(expect.arrayContaining([pickfile.receipt, exceptionsFile.receipt, html.receipt]));
  expect(audit.custody.outputs).toHaveLength(3);
  expect(audit.custody.orders.map(({ channel }: { channel: string }) => channel)).toEqual(['shopify-orders', 'woocommerce-orders', 'salla-orders']);
  await capture(page, info.project.name + '-m34-order-picklist.png', info.project.name === 'desktop' ? panel(page) : review(page));
  const access = await auditPage(page, 'workbench');
  info.annotations.push({ type: 'synthetic first result and actual download milliseconds with AA', description: JSON.stringify({ demoMs, elapsed, access }) });
  await verifyOffline(page, info, html, { stage: 'demo', pickCheckboxes: 3, sampleSku: '00123', branding: BRAND, screenshots: true });
});

test('M34 real shipments fail closed on one short unit and duplicate exports, and only explicit allowance releases a proven subset', async ({ page, beginProcessing }, info) => {
  await openDirect(page);
  beginProcessing();
  const shopify = csvFile('shopify-unfulfilled.csv', 'Name,Lineitem SKU,Lineitem quantity\r\nS-100,00123,9007199254740993\r\nS-101,BACKORDER,4\r\n');
  const amazon = csvFile('amazon-unshipped.csv', 'amazon-order-id,sku,quantity-purchased\r\nA-101,00123,2\r\nA-102,BACKORDER,4\r\n');
  const stock = csvFile('warehouse-available.csv', 'SKU,Available Qty,Bin\r\n00123,9007199254740999,B-02\r\nBACKORDER,7,A-01\r\n');
  await chooser(page, 'Choose Order CSV 1').setInputFiles(shopify);
  await expect(status(page)).toContainText('Select the sales channel');
  await expect(button(page, ARTIFACTS.picklist[0])).toHaveCount(0);
  await channel(page, 1).selectOption({ label: 'Shopify' });
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(review(page)).toContainText('Stock was not checked');
  await button(page, 'Add another order CSV').click();
  await expect(button(page, ARTIFACTS.picklist[0])).toHaveCount(0);
  await chooser(page, 'Choose Order CSV 2').setInputFiles(amazon);
  await chooser(page, 'Choose Warehouse Stock CSV').setInputFiles(stock);
  await channel(page, 2).selectOption({ label: 'Amazon' });
  await expect(status(page)).toHaveAttribute('data-state', 'held');
  await expect(status(page)).toContainText('The whole batch is held');
  await expect(strip(page)).toHaveAttribute('data-step', '2');
  await expect(button(page, ARTIFACTS.picklist[0])).toHaveCount(0);
  await expect(button(page, ARTIFACTS.html[0])).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  const kpis = panel(page).locator('dl[aria-label="Warehouse pick list totals"] dd');
  await expect(kpis).toHaveText(['4', '2', '9007199254741003', '0', '9007199254741003', '1', '0']);
  await expect(panel(page).getByRole('list', { name: 'SKU shortages', exact: true })).toContainText('BACKORDER · 1 unit short');
  const heldAudit = JSON.parse((await save(page, info, 'audit', 'hold')).bytes.toString('utf8'));
  expect(heldAudit.custody.outputs.map(({ filename }: { filename: string }) => filename).sort()).toEqual(['picklist-exceptions.csv', 'picklist-shortages.csv']);
  expect(heldAudit.rows).toEqual([]);

  const consent = partial(page);
  await expect(consent).not.toBeChecked();
  await consent.press('Space');
  await expect(consent).toBeFocused();
  await expect(consent).toBeChecked();
  await expect(status(page)).toHaveAttribute('data-state', 'partial');
  await expect(status(page)).toContainText('Short SKUs are set aside in full');
  await expect(kpis).toHaveText(['4', '2', '9007199254741003', '9007199254740995', '8', '1', '0']);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('00123');
  await expect(rows(page).first()).not.toContainText('BACKORDER');
  const pick = await save(page, info, 'picklist', 'subset');
  const shortages = await save(page, info, 'shortages', 'subset');
  const exceptions = await save(page, info, 'exceptions', 'subset');
  const html = await save(page, info, 'html', 'subset');
  const audit = JSON.parse((await save(page, info, 'audit', 'subset')).bytes.toString('utf8'));
  expect(csvRows(pick.bytes)).toEqual([{ Bin: 'B-02', SKU: '00123', 'Total Units to Pick': '9007199254740995',
    'Channel Breakdown': 'shopify-orders: 9007199254740993 | amazon-orders: 2', 'Available Stock': '9007199254740999',
    'Remaining After Pick': '4', 'Order Count': '2' }]);
  const shortRows = csvRows(shortages.bytes);
  expect(shortRows).toHaveLength(1);
  expect(shortRows[0]).toMatchObject({ SKU: 'BACKORDER', 'Demand Withheld': '8', 'Verified Available Stock': '7', Shortfall: '1' });
  expect(audit.options.allowPartialPick).toBe(true);
  expect(audit.custody.orders).toEqual([
    expect.objectContaining(receipt(shopify.name, shopify.buffer)),
    expect.objectContaining(receipt(amazon.name, amazon.buffer)),
  ]);
  expect(audit.custody.stock).toMatchObject(receipt(stock.name, stock.buffer));
  expect(audit.custody.outputs).toEqual(expect.arrayContaining([pick.receipt, shortages.receipt, exceptions.receipt, html.receipt]));
  expect(audit.custody.outputs).toHaveLength(4);
  expect(html.bytes.toString('utf8')).toContain('All demand for 1 short SKU(s) is withheld (8 units)');
  expect(html.bytes.toString('utf8')).not.toContain('Mark BACKORDER picked');
  expect(audit.rows[0].sources).toEqual([
    expect.objectContaining({ channel: 'shopify-orders', line: 2, orderId: 'S-100', quantity: '9007199254740993' }),
    expect.objectContaining({ channel: 'amazon-orders', line: 2, orderId: 'A-101', quantity: '2' }),
  ]);

  await button(page, 'Add another order CSV').click();
  await expect(consent).not.toBeChecked();
  await expect(button(page, ARTIFACTS.picklist[0])).toHaveCount(0);
  await expect(button(page, ARTIFACTS.html[0])).toHaveCount(0);
  const duplicate = csvFile('second-amazon-export.csv', 'amazon-order-id,sku,quantity-purchased\r\nA-101,00123,2\r\n');
  await chooser(page, 'Choose Order CSV 3').setInputFiles(duplicate);
  await channel(page, 3).selectOption({ label: 'Amazon' });
  await expect(status(page)).toHaveAttribute('data-state', 'held');
  await expect(kpis.last()).toHaveText('1');
  await expect(panel(page).getByRole('list', { name: 'Order and stock findings', exact: true })).toContainText('second-amazon-export.csv · physical line 2');
  await consent.press('Space');
  await expect(status(page)).toHaveAttribute('data-state', 'held');
  await expect(button(page, ARTIFACTS.picklist[0])).toHaveCount(0);
  await expect(button(page, ARTIFACTS.html[0])).toHaveCount(0);
  const duplicateAudit = JSON.parse((await save(page, info, 'audit', 'duplicate')).bytes.toString('utf8'));
  expect(duplicateAudit.status).toBe('blocked');
  expect(duplicateAudit.summary.duplicateCount).toBe(1);
  for (const withheld of [ARTIFACTS.picklist[1], ARTIFACTS.html[1]]) {
    expect(duplicateAudit.custody.outputs.map(({ filename }: { filename: string }) => filename)).not.toContain(withheld);
  }
  const clearStock = button(page, 'Clear warehouse stock CSV');
  await clearStock.press('Enter');
  await expect(chooser(page, 'Choose Warehouse Stock CSV')).toBeFocused();
  await expect(consent).not.toBeChecked();
  await expect(consent).toBeDisabled();
  await expect(button(page, ARTIFACTS.picklist[0])).toHaveCount(0);
});

test('M34 dense CJK and wide Arabic order rows preserve the complete CSV and fit the disclosed print allowance on both sheets', async ({ page, beginProcessing }, info) => {
  await openDirect(page);
  beginProcessing();
  const arabicWide = '\uFDFD'.repeat(32);
  const makeSku = (index: number) => '商品漢字'.repeat(7) + String(index).padStart(2, '0');
  const orders = [
    `ORDER-WIDE,${arabicWide},1,AA-0`,
    ...Array.from({ length: 24 }, (_, index) => `ORDER-${index},${makeSku(index)},1,${'庫'.repeat(22)}${String(index).padStart(2, '0')}`),
  ];
  await chooser(page, 'Choose Order CSV 1').setInputFiles(csvFile('international-orders.csv', 'Order ID,SKU,Qty,Bin\r\n' + orders.join('\r\n') + '\r\n'));
  await channel(page, 1).selectOption({ label: 'Salla' });
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(rows(page)).toHaveCount(10);
  const viewport = page.viewportSize()!;
  await assertFits(page);
  if (viewport.width === 390) {
    const scroll = panel(page).getByRole('region', { name: 'Bin-sorted pick rows', exact: true });
    await scroll.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => scroll.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
    await assertFits(page);
  }
  const csv = await save(page, info, 'picklist', 'dense');
  const html = await save(page, info, 'html', 'dense');
  const audit = JSON.parse((await save(page, info, 'audit', 'dense')).bytes.toString('utf8'));
  expect(csvRows(csv.bytes).map(row => row.SKU)).toEqual([arabicWide, ...Array.from({ length: 24 }, (_, index) => makeSku(index))]);
  expect(audit.print).toEqual({ printedRows: 12, omittedRows: 13 });
  expect(audit.custody.outputs).toEqual(expect.arrayContaining([csv.receipt, html.receipt]));
  expect(html.bytes.toString('utf8')).not.toContain(arabicWide);
  await verifyOffline(page, info, html, { stage: 'dense', pickCheckboxes: 12, sampleSku: makeSku(0), notice: '13 ready SKU rows omitted from this sheet.' });
});
