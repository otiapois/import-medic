import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';
import Papa from 'papaparse';
import { mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { assertFits, test } from './browser';
import { auditPage } from './m10-accessibility';

const STUDIO = '/shopify-price-update-diff';
const ENTRY = 'Check Salla / Zid CSV';
const VIEW = 'Salla / Zid Catalog Check';
const SAMPLE = 'Try 10-Row Realistic Trap Sample';
const CHECKS = ['Store CSV', 'Product Page', 'Promo Caption', 'Video Subtitles'] as const;
const AUDIT = 'mena-catalog-audit.json';
const ROLLBACK = 'mena-catalog-rollback.csv';
const CARD = 'price-change-factcheck.html';
const CARD_JSON = 'price-change-factcheck.json';
const CSP = "default-src 'none'; script-src 'none'; connect-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
const path = (uri: string) => mountSitePath(uri, normalizeSiteBase(process.env.VITE_BASE));
const panel = (page: Page) => page.getByRole('region', { name: VIEW, exact: true });
const status = (page: Page) => page.getByTestId('mena-catalog-status');
const launcher = (page: Page) => page.getByRole('region', { name: 'What do you need to do?', exact: true });
const cta = (page: Page) => launcher(page).getByRole('link', { name: ENTRY, exact: true });
const strip = (page: Page) => page.getByRole('region', { name: 'Guided progress', exact: true });
const intake = (page: Page) => panel(page).getByRole('group', { name: 'Files and examples for this task', exact: true });
const control = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true });
const store = (page: Page) => panel(page).getByRole('combobox', { name: 'Store', exact: true });
const file = (page: Page, name: string) => panel(page).getByLabel(name, { exact: true });
const fingerprint = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const receipt = (filename: string, bytes: Uint8Array) => ({ filename, bytes: bytes.length, sha256: fingerprint(bytes) });

async function aboveFold(page: Page, locator: Locator) {
  await expect(locator).toBeVisible();
  const box = (await locator.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  return box;
}

async function openDirect(page: Page) {
  const response = await page.goto(path(`${STUDIO}#task=salla-zid`));
  expect(response?.status()).toBe(200);
  expect(response?.headers()['content-security-policy']).toContain("connect-src 'none'");
  await expect(panel(page)).toBeVisible();
  await expect(intake(page)).toBeFocused();
  expect(new URL(page.url()).pathname + new URL(page.url()).hash).toBe(path(`${STUDIO}#task=salla-zid`));
}

async function capture(page: Page, filename: string, anchor?: Locator) {
  const dir = process.env.IMPORTMEDIC_M33_SCREENSHOT_DIR;
  if (!dir) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  if (anchor) await anchor.evaluate(el => window.scrollBy({ top: el.getBoundingClientRect().top - 15, behavior: 'instant' }));
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: resolve(dir, filename), animations: 'disabled' });
}

async function save(page: Page, info: TestInfo, label: string, filename: string, stage: string) {
  const [download] = await Promise.all([page.waitForEvent('download'), control(page, label).click()]);
  expect(download.suggestedFilename()).toBe(filename);
  const location = info.outputPath(stage, filename);
  await mkdir(dirname(location), { recursive: true });
  await download.saveAs(location);
  expect(await download.failure()).toBeNull();
  return { location, bytes: await readFile(location) };
}

function parseCsv(bytes: Uint8Array) {
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const parsed = Papa.parse<string[]>(text, { delimiter: ',', skipEmptyLines: true });
  expect(parsed.errors).toEqual([]);
  return parsed.data;
}

test('M33 featured launcher and direct hash open the local check with six Studio tabs and browser history', async ({ page }, info) => {
  const requests: string[] = [];
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  await page.goto(path('/?mode=advanced'));
  const homeLauncher = await aboveFold(page, cta(page));
  const homeSteps = await aboveFold(page, strip(page));
  await expect(launcher(page).getByRole('button')).toHaveCount(4);
  await expect(cta(page)).toHaveAttribute('href', path(`${STUDIO}#task=salla-zid`));
  await cta(page).press('Enter');
  await expect(panel(page)).toBeVisible();
  await expect(intake(page)).toBeFocused();
  await expect(page.getByRole('tablist', { name: 'Price Update Studio mode', exact: true }).getByRole('tab')).toHaveCount(6);
  await expect(strip(page).locator('li')).toHaveText(['1Pick store and add CSV', '2Read red, yellow and green', '3Download ready files']);
  await cta(page).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  const demo = await aboveFold(page, control(page, SAMPLE));
  const choices = [];
  for (const label of ['Choose new CSV', 'Choose previous CSV']) {
    choices.push({ label, ...await aboveFold(page, panel(page).getByText(label, { exact: true })) });
  }
  await page.keyboard.press('Tab');
  await expect(control(page, SAMPLE)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(store(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(file(page, 'Choose new CSV')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(file(page, 'Choose previous CSV')).toBeFocused();

  await page.goto(path(STUDIO));
  const studioLauncher = await aboveFold(page, cta(page));
  const studioSteps = await aboveFold(page, strip(page));
  await expect(launcher(page).getByRole('button')).toHaveCount(4);
  await cta(page).press('Enter');
  await expect(intake(page)).toBeFocused();
  await page.goBack();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Build Update', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.goForward();
  await expect(intake(page)).toBeFocused();

  const switches = page.getByRole('group', { name: 'CSV verification view', exact: true });
  const verify = switches.getByRole('button', { name: 'Verify Update / Rollback', exact: true });
  const hygiene = switches.getByRole('button', { name: 'Catalog & Barcode Hygiene', exact: true });
  await verify.press('Enter');
  await expect(verify).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Tab');
  await expect(hygiene).toBeFocused();
  await hygiene.press('Enter');
  await expect(hygiene).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Choose primary catalog CSV', { exact: true })).toBeAttached();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Load Synthetic GS1 & Duplicate SKU Audit Demo', exact: true })).toBeFocused();
  const mena = switches.getByRole('button', { name: VIEW, exact: true });
  await mena.press('Enter');
  await expect(mena).toHaveAttribute('aria-pressed', 'true');
  await expect(control(page, SAMPLE)).toBeVisible();
  await page.goto(path('/?mode=advanced'));
  await openDirect(page);
  expect(requests.filter(path => /mena-catalog\.worker/i.test(path))).toEqual([]);
  info.annotations.push({ type: 'm33 first fold', description: JSON.stringify({ viewport: page.viewportSize(),
    homeLauncher, homeSteps, studioLauncher, studioSteps, demo, choices }) });
});

test('M33 sample holds all 10 import rows, explains exact findings and prints its trusted price change offline', async ({ page, beginProcessing }, info) => {
  await openDirect(page);
  beginProcessing();
  const start = performance.now();
  await control(page, SAMPLE).press('Enter');
  await expect(status(page)).toHaveAttribute('data-state', 'held');
  const finding = panel(page).getByRole('list', { name: 'Catalog findings', exact: true }).getByRole('listitem');
  await expect(finding.first()).toBeVisible();
  await expect(panel(page).getByTestId('mena-price-change')).toContainText('299.50 → 289.50 SAR');
  const elapsed = Math.round(performance.now() - start);
  expect(elapsed).toBeLessThan(2_000);
  const files = panel(page).getByRole('group', { name: 'Catalog files', exact: true });
  await expect(files.getByText('salla-v1-v02.csv', { exact: true })).toBeVisible();
  await expect(files.getByText('salla-v1-v01.csv', { exact: true })).toBeVisible();
  await expect(strip(page)).toHaveAttribute('data-step', '2');
  await expect(panel(page).getByTestId('mena-rows-checked')).toHaveText('10 rows checked');
  await expect(panel(page).getByTestId('mena-untouched')).toHaveText('3 rows untouched and clean');
  for (const color of ['red', 'yellow', 'green']) await expect(panel(page).getByTestId(`mena-${color}-count`)).toHaveText(/^[1-9]\d*$/);
  await expect(control(page, 'Download Ready Pack')).toHaveCount(0);
  await expect(control(page, 'Download Rollback CSV')).toHaveCount(0);
  await expect(panel(page).getByRole('list', { name: 'Import CSV parts', exact: true })).toHaveCount(0);
  await expect(panel(page).getByTestId('mena-price-change')).toContainText('XG-120');

  const filter = panel(page).getByRole('combobox', { name: 'Filter catalog findings', exact: true });
  await filter.selectOption({ label: 'Red — blocks upload' });
  const images = finding.filter({ hasText: /Row 5 · Column Images · SKU SV-500 · Variant Large/ });
  await expect(images).toContainText('salla-v1-v02.csv');
  await expect(images).toContainText('Use complete HTTP or HTTPS image URLs');
  for (const row of [6, 7]) await expect(finding.filter({ hasText: new RegExp(`Row ${row} · Column SKU · SKU DP-5`) })).toBeVisible();
  await filter.selectOption({ label: 'Yellow — review required' });
  const price = finding.filter({ hasText: /Row 8 · Column Price · SKU PX-75 · Variant White/ });
  await expect(price).toContainText('299.50 ريال');
  await expect(price).toContainText('Original value');
  await expect(price).toContainText('Confirm the original price and currency or unit');
  await expect(finding.filter({ hasText: /Row 9 · Column Size · SKU 4\.19E\+11/ })).toContainText('10-Oct');
  await filter.selectOption({ label: 'Green — safe checks' });
  await expect(finding.filter({ hasText: /Row 1 · Column \(file\)/ })).toContainText('UTF-8 BOM');
  const formula = finding.filter({ hasText: /Row 10 · Column Notes · SKU IMG-1 · Variant Red/ });
  await expect(formula).toContainText('Safe check');
  await expect(formula).toContainText("Safe value when released '=1+1");
  const access = await auditPage(page, 'workbench');
  await filter.selectOption({ label: 'All findings' });
  await expect(finding.first()).toBeVisible();
  await capture(page, `${info.project.name}-m33-salla-preflight.png`,
    info.project.name === 'desktop' ? panel(page).getByRole('heading', { name: VIEW, exact: true }) : status(page));

  const audit = JSON.parse((await save(page, info, 'Download Audit JSON', AUDIT, 'sample')).bytes.toString('utf8'));
  expect(audit.status).toBe('blocked');
  expect(audit.summary).toMatchObject({ rows: 10, cleanRows: 4, untouchedRows: 3, exportedRows: 0, withheldRows: 10 });
  expect(audit.diagnostics.map(({ severity }: { severity: string }) => severity)).toEqual(
    expect.arrayContaining(['BLOCKER', 'REVIEW_REQUIRED', 'SAFE_AUTO_FIX']));
  expect(audit.custody.outputs.map(({ filename }: { filename: string }) => filename).sort()).toEqual([CARD, CARD_JSON].sort());
  const report = await save(page, info, 'Download Printable Fact-Check Card', CARD, 'sample');
  const factCheck = await save(page, info, 'Download Fact-Check JSON', CARD_JSON, 'sample');
  expect(audit.custody.outputs).toEqual(expect.arrayContaining([receipt(CARD, report.bytes), receipt(CARD_JSON, factCheck.bytes)]));
  const comparisons = JSON.parse(factCheck.bytes.toString('utf8'));
  expect(comparisons.complete).toBe(false);
  expect(comparisons.changes).toEqual([expect.objectContaining({ sku: 'XG-120', currency: 'SAR', oldPrice: '299.50', newPrice: '289.50',
    previous: expect.objectContaining({ sourceFile: 'salla-v1-v01.csv', rowNumber: 2 }),
    current: expect.objectContaining({ sourceFile: 'salla-v1-v02.csv', rowNumber: 2 }) })]);

  const source = report.bytes.toString('utf8');
  expect(source).not.toMatch(/<script\b|https?:\/\/|\/\/|@import\b|url\s*\(/i);
  await page.context().setOffline(true);
  const offline = await page.context().newPage();
  const requests: string[] = [];
  offline.on('request', request => requests.push(request.url()));
  const localUrl = pathToFileURL(report.location).href;
  await offline.goto(localUrl);
  expect(offline.url()).toBe(localUrl);
  await expect(offline.getByRole('heading', { name: 'Price/SKU Change Fact-Check', exact: true })).toBeVisible();
  await expect(offline.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', CSP);
  await expect(offline.locator('script,[src],[srcset],[href],[action],[formaction],[poster],base,form,iframe,object,embed')).toHaveCount(0);
  for (const text of ['v01 → v02', 'Partial comparison.', 'XG-120', '299.50', '289.50', 'SAR']) await expect(offline.locator('body')).toContainText(text);
  await assertFits(offline);
  for (const name of CHECKS) await expect(offline.getByRole('checkbox', { name, exact: true })).toBeVisible();
  if (info.project.name === 'desktop') await capture(offline, 'desktop-m33-price-factcheck.png');
  const first = offline.getByRole('checkbox', { name: CHECKS[0], exact: true });
  await first.press('Space');
  await expect(first).toBeChecked();
  await first.press('Space');

  await offline.emulateMedia({ media: 'print' });
  const prints = [];
  for (const [format, width, height, points] of [['A4', 702, 1010, [595.3, 841.9]], ['Letter', 720, 936, [612, 792]]] as const) {
    await offline.setViewportSize({ width, height });
    const geometry = [];
    for (const name of CHECKS) {
      const checkbox = offline.getByRole('checkbox', { name, exact: true });
      await expect(checkbox).toBeVisible();
      const dimensions = await checkbox.evaluate(el => {
        const { x, y, width, height } = el.getBoundingClientRect();
        const label = el.closest('label')!.getBoundingClientRect();
        return { x, y, width, height, labelRight: label.right, labelBottom: label.bottom };
      });
      expect(dimensions.width).toBeGreaterThan(6);
      expect(dimensions.height).toBeGreaterThan(6);
      expect(dimensions.x).toBeGreaterThanOrEqual(0);
      expect(dimensions.y).toBeGreaterThanOrEqual(0);
      expect(dimensions.labelRight).toBeLessThanOrEqual(width);
      expect(dimensions.labelBottom).toBeLessThanOrEqual(height);
      geometry.push({ name, ...dimensions });
    }
    const bytes = await offline.pdf({ format, printBackground: true });
    const structure = bytes.toString('latin1');
    expect(structure.startsWith('%PDF-')).toBe(true);
    expect(structure.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    const media = /\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/.exec(structure);
    expect(media).not.toBeNull();
    expect(Math.abs(Number(media![1]) - points[0])).toBeLessThan(2);
    expect(Math.abs(Number(media![2]) - points[1])).toBeLessThan(2);
    const filename = `price-change-factcheck-${format.toLowerCase()}.pdf`;
    await writeFile(info.outputPath(filename), bytes);
    prints.push({ format, geometry, ...receipt(filename, bytes) });
  }
  expect(requests).toEqual([localUrl]);
  info.annotations.push({ type: 'm33 sample local evidence', description: JSON.stringify({ elapsed, access, custody: audit.custody, prints, requests }) });
  await offline.close();
});

test('M33 byte-sized Ready Pack keeps all uploaded cells, verified rollback and custody, then clears stale files', async ({ page, beginProcessing }, info) => {
  await openDirect(page);
  beginProcessing();
  const headers = ['Product Name', 'Price', 'SKU', 'Variant', 'Size', 'Weight', 'Supplier SKU', 'Quantity', 'Images', 'Currency', 'Notes'];
  const inputRows = Array.from({ length: 650 }, (_, index) => [
    index === 0 ? 'حقيبة سفر، قماش' : `منتج ${index}`, index === 0 ? '289.50' : '47.25', index === 0 ? '00419' : `CAT-${index}`,
    'Default', '10-12', '250g', `SUP-${index}`, '12', 'https://example.invalid/catalog.jpg', 'SAR',
    'مق'.repeat(2300),
  ]);
  const previous = [...inputRows[0]];
  previous[1] = '299.50';
  const rowsToBytes = (rows: string[][]) => Buffer.from(Papa.unparse([headers, ...rows]), 'utf8');
  const upload = rowsToBytes(inputRows);
  const baseline = rowsToBytes([previous]);
  const uploaded = { name: 'supplier-v02.csv', mimeType: 'text/csv', buffer: upload };
  const supplied = { name: 'supplier-v01.csv', mimeType: 'text/csv', buffer: baseline };
  expect(upload.length).toBeGreaterThan(5_000_000);
  const inputs = info.outputPath('inputs');
  await mkdir(inputs, { recursive: true });
  await Promise.all([
    writeFile(resolve(inputs, uploaded.name), upload),
    writeFile(resolve(inputs, supplied.name), baseline),
  ]);
  await file(page, 'Choose previous CSV').setInputFiles(supplied);
  await file(page, 'Choose new CSV').setInputFiles(uploaded);
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(strip(page)).toHaveAttribute('data-step', '3');
  await expect(panel(page).getByTestId('mena-untouched')).toHaveText('650 rows untouched and clean');
  await expect(panel(page).getByText('650 rows in 2 UTF-8 CSV parts.', { exact: false })).toBeVisible();
  const zip = await save(page, info, 'Download Ready Pack', 'salla-v1-ready-pack.zip', 'ready');
  const files = unzipSync(zip.bytes);
  const names = ['salla-v1-part-001.csv', 'salla-v1-part-002.csv'];
  expect(Object.keys(files).sort()).toEqual([...names, AUDIT, ROLLBACK, CARD, CARD_JSON].sort());
  const reconstructed: string[][] = [];
  const partReceipts = [];
  for (const [index, name] of names.entries()) {
    const bytes = files[name];
    expect(bytes.byteLength).toBeLessThan(5_000_000);
    const [header, ...rows] = parseCsv(bytes);
    expect(header).toEqual(headers);
    expect(rows.length).toBeGreaterThan(0);
    reconstructed.push(...rows);
    const individual = await save(page, info, `Download CSV part ${index + 1}`, name, 'ready');
    expect(fingerprint(individual.bytes)).toBe(fingerprint(bytes));
    partReceipts.push({ rows: rows.length, ...receipt(name, bytes) });
  }
  expect(reconstructed).toHaveLength(inputRows.length);
  expect(reconstructed[0]).toEqual(inputRows[0]);
  expect(fingerprint(Buffer.from(JSON.stringify(reconstructed)))).toBe(fingerprint(Buffer.from(JSON.stringify(inputRows))));
  expect(parseCsv(files[ROLLBACK])).toEqual([headers, previous]);
  const individualRollback = await save(page, info, 'Download Rollback CSV', ROLLBACK, 'ready');
  expect(fingerprint(individualRollback.bytes)).toBe(fingerprint(files[ROLLBACK]));
  const individualAudit = await save(page, info, 'Download Audit JSON', AUDIT, 'ready');
  const audit = JSON.parse(individualAudit.bytes.toString('utf8'));
  expect(fingerprint(files[AUDIT])).toBe(fingerprint(individualAudit.bytes));
  expect(audit.custody.source).toEqual(receipt(uploaded.name, upload));
  expect(audit.custody.baseline).toEqual(receipt(supplied.name, baseline));
  expect(audit.custody.outputs).toEqual(expect.arrayContaining([...names, ROLLBACK, CARD, CARD_JSON].map(name => receipt(name, files[name]))));
  info.annotations.push({ type: 'm33 split local evidence', description: JSON.stringify({ partReceipts, custody: audit.custody }) });

  await control(page, 'Clear previous CSV').press('Enter');
  await expect(file(page, 'Choose previous CSV')).toBeFocused();
  await expect(control(page, 'Download Printable Fact-Check Card')).toHaveCount(0);
  await expect(control(page, 'Download Rollback CSV')).toHaveCount(0);
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(control(page, 'Download Ready Pack')).toBeEnabled();
  const damaged = [...inputRows[0]];
  damaged[1] = '299.50 ريال';
  await file(page, 'Choose new CSV').setInputFiles({ name: 'hold-review.csv', mimeType: 'text/csv', buffer: rowsToBytes([damaged]) });
  await expect(control(page, 'Download Ready Pack')).toHaveCount(0);
  await expect(status(page)).toHaveText('Review required before upload.');
  await expect(control(page, 'Download CSV part 1')).toHaveCount(0);
  const held = JSON.parse((await save(page, info, 'Download Audit JSON', AUDIT, 'held')).bytes.toString('utf8'));
  expect(held.custody.outputs).toEqual([]);

  await store(page).selectOption({ label: 'Zid' });
  await expect(status(page)).toHaveText('Upload blocked. Fix the red items first.');
  const zidHeader = headers.map(value => ({ 'Product Name': 'Arabic Name', Variant: 'Option', Quantity: 'Stock' })[value] ?? value);
  const zid = Buffer.from(Papa.unparse([zidHeader, inputRows[0].slice(0, -1).concat('وصف')]), 'utf8');
  await file(page, 'Choose new CSV').setInputFiles({ name: 'zid-clean.csv', mimeType: 'text/csv', buffer: zid });
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  const output = await save(page, info, 'Download UTF-8 CSV', 'zid-v1-part-001.csv', 'zid');
  expect(parseCsv(output.bytes)).toEqual([zidHeader, inputRows[0].slice(0, -1).concat('وصف')]);
  await file(page, 'Choose previous CSV').setInputFiles({ name: 'wrong.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('wrong') });
  await expect(status(page)).toHaveText('Check the selected files.');
  await expect(control(page, 'Download Ready Pack')).toHaveCount(0);
  await control(page, 'Clear previous CSV').press('Enter');
  await expect(file(page, 'Choose previous CSV')).toBeFocused();
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
});
