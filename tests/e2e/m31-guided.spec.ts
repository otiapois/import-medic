import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import Papa from 'papaparse';
import { mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { test } from './browser';
import { auditPage } from './m10-accessibility';

const home = '/';
const homeAdvanced = '/?mode=advanced';
const studio = '/shopify-price-update-diff';
const base = normalizeSiteBase(process.env.VITE_BASE);
const path = (route: string) => mountSitePath(route, base);
const launcher = (page: Page) => page.getByRole('region', { name: 'What do you need to do?', exact: true });
const strip = (page: Page) => page.getByRole('region', { name: 'Guided progress', exact: true });
const actions = (page: Page) => page.getByRole('group', { name: 'Files and examples for this task', exact: true });
const button = (page: Page | Locator, name: string) => page.getByRole('button', { name, exact: true });
const choose = (page: Page, name: string) => page.locator('.file-picker label:visible').and(page.getByText(name, { exact: true }));

const accounting = 'Fix Accounting, Tax & Returns';
const prices = 'Update Prices & Run Promos';
const inventory = 'Manage Inventory, Transfers & Costs';
const catalog = 'Check Catalogs, Costs & Migration';
const pillars = [accounting, prices, inventory, catalog];

const tasks = [
  [accounting, 'Fix a Broken CSV', 'repair', home, 'Choose CSV file'],
  [accounting, 'Sort Transactions & Split Tax', 'categorize', home, 'Choose Categorization CSV'],
  [accounting, 'Match Payouts to Bank Deposits', 'payouts', home, 'Choose Platform Payout CSV'],
  [accounting, 'Check Returns & Refunds', 'rma', home, 'Choose Orders CSV'],
  [accounting, 'Check Tax & Invoice Numbers', 'vat', home, 'Choose Invoice Ledger CSV'],
  [prices, 'Update Prices with an Undo File', 'price-update', studio, 'Choose Shopify baseline CSV'],
  [prices, 'Run a Sale & Restore Prices', 'promo', studio, 'Choose campaign baseline CSV'],
  [prices, 'Make a Wholesale Price List', 'wholesale', studio, 'Choose store catalog CSV'],
  [prices, 'Check Amazon Price Limits', 'amazon', studio, 'Choose Amazon baseline Price & Quantity file'],
  [inventory, 'Move Stock Between Warehouses', 'stock-transfer', studio, 'Shopify all-states inventory export'],
  [inventory, 'Update Stock at One Location', 'inventory-sync', studio, 'Choose Shopify Inventory CSV'],
  [inventory, 'Plan Reorders by Supplier', 'purchase-order', studio, 'Choose Inventory CSV'],
  [inventory, 'Calculate the Full Cost of a Shipment', 'landed-cost', studio, 'Choose shipment invoice'],
  [catalog, 'Verify a File Before Import', 'verify', studio, 'Choose baseline CSV'],
  [catalog, 'Check Item Codes & Barcodes', 'hygiene', studio, 'Choose primary catalog CSV'],
  [catalog, 'Compare Supplier Costs Over Time', 'supplier-delta', studio, 'Choose previous supplier sheet'],
  [catalog, 'Move a Catalog to Another Platform', 'migration', studio, 'Choose source catalog CSV'],
] as const;

async function aboveFold(locator: Locator, viewport: { width: number; height: number }) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box?.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box?.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height, `${locator} bottom within viewport`).toBeLessThanOrEqual(viewport.height);
}

async function saveBytes(page: Page, control: Locator) {
  const waiting = page.waitForEvent('download');
  await control.click();
  const file = await waiting;
  return { filename: file.suggestedFilename(), bytes: await readFile((await file.path())!) };
}

function parse(bytes: Buffer) {
  const rows = Papa.parse<Record<string, string>>(new TextDecoder('utf-8', { fatal: true }).decode(bytes), { header: true, skipEmptyLines: true });
  expect(rows.errors).toEqual([]);
  return rows.data;
}

async function openTask(page: Page, group: string, title: string, keyboard = false) {
  const pillar = button(launcher(page), group);
  if (keyboard) await pillar.press('Enter');
  else await pillar.click();
  await expect(pillar).toHaveAttribute('aria-expanded', 'true');
  const link = launcher(page).getByRole('link', { name: title, exact: true });
  if (keyboard) await link.press('Enter');
  else await link.click();
}

for (const { route, name, chooser } of [
  { route: homeAdvanced, name: 'home', chooser: 'Choose CSV file' },
  { route: studio, name: 'studio', chooser: 'Choose Shopify baseline CSV' },
]) {
  test(`M31 ${name} puts all pillars, progress, the live demo and primary chooser in the cold first fold`, async ({ page }, info) => {
    await page.goto(path(route));
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const viewport = page.viewportSize()!;
    for (const name of pillars) {
      const pillar = button(launcher(page), name);
      await expect(pillar).toHaveAttribute('aria-expanded', 'false');
      await aboveFold(pillar, viewport);
    }
    await aboveFold(strip(page), viewport);
    await aboveFold(choose(page, chooser), viewport);
    await aboveFold(button(actions(page), 'Try Live Demo (No File Needed)'), viewport);
    await aboveFold(button(actions(page), 'Download Sample CSV Template'), viewport);
    await expect(strip(page)).toHaveAttribute('data-step', '1');
    await expect(strip(page).locator('li[aria-current="step"]')).toContainText('Add files or try demo');
    const dir = process.env.IMPORTMEDIC_M31_SCREENSHOT_DIR;
    if (dir && (info.project.name === 'desktop' || name === 'home')) {
      await mkdir(dir, { recursive: true });
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      const filename = info.project.name === 'mobile' && name === 'home' ? 'mobile-m31-guided' : `${info.project.name}-m31-${name}-guided`;
      await page.screenshot({ path: resolve(dir, filename + '.png'), animations: 'disabled' });
    }
    const audit = await auditPage(page, 'idle');
    info.annotations.push({ type: 'first-fold contrast', description: JSON.stringify(audit.measured) });
    const borderRatios = await strip(page).locator('li').evaluateAll((badges) => badges.map((node) => {
      function luminance(rgb: string) {
        const values = rgb.match(/\d+/g)!.slice(0, 3).map(Number);
        return values.reduce((total, value, index) => {
          const c = value / 255;
          return total + [.2126, .7152, .0722][index] * (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
        }, 0);
      }
      const badge = getComputedStyle(node);
      const outer = luminance(getComputedStyle(node.closest('.guided-strip')!).backgroundColor);
      const border = luminance(badge.borderTopColor);
      return (Math.max(outer, border) + .05) / (Math.min(outer, border) + .05);
    }));
    expect(Math.min(...borderRatios)).toBeGreaterThanOrEqual(3);
  });
}

test('M31 opens all 17 actual intake panels, including cross-route and nested tasks', async ({ page }) => {
  test.slow();
  for (const [group, title, id, route, chooser] of tasks) {
    await page.goto(path(route === home ? studio : homeAdvanced));
    await openTask(page, group, title);
    const destination = new URL(page.url());
    expect(destination.pathname + destination.hash).toBe(path(`${route}#task=${id}`));
    await expect(choose(page, chooser)).toBeVisible();
    await expect(button(actions(page), 'Try Live Demo (No File Needed)')).toBeVisible();
    await expect(button(actions(page), 'Download Sample CSV Template')).toBeVisible();
    await expect(actions(page)).toBeFocused();
  }
});

test('M31 keyboard handoff follows same-route history and leaves the original controls available', async ({ page }) => {
  await page.goto(path(studio));
  await openTask(page, inventory, 'Update Stock at One Location', true);
  const modes = page.getByRole('group', { name: 'Inventory workflow', exact: true });
  await expect(button(modes, 'Inventory Update')).toHaveAttribute('aria-pressed', 'true');
  await expect(actions(page)).toBeFocused();
  await openTask(page, inventory, 'Plan Reorders by Supplier', true);
  await expect(button(modes, 'Reorder PO Pack')).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await expect(button(modes, 'Inventory Update')).toHaveAttribute('aria-pressed', 'true');
  await page.goForward();
  await expect(button(modes, 'Reorder PO Pack')).toHaveAttribute('aria-pressed', 'true');
  await button(modes, 'Landed Cost Calculator').click();
  await expect(button(modes, 'Landed Cost Calculator')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button(modes, 'Landed Cost Calculator')).toBeFocused();
});

test('M31 home first live demo exports checked bytes within ten seconds and held input stays in step 2', async ({ page, beginProcessing }, info) => {
  const begin = performance.now();
  await page.goto(path(homeAdvanced));
  await strip(page).evaluate((element) => {
    element.setAttribute('data-observed-steps', element.getAttribute('data-step')!);
    new MutationObserver(() => element.setAttribute('data-observed-steps',
      element.getAttribute('data-observed-steps') + ',' + element.getAttribute('data-step')))
      .observe(element, { attributes: true, attributeFilter: ['data-step'] });
  });
  beginProcessing();
  await button(actions(page), 'Try Live Demo (No File Needed)').click();
  const output = await saveBytes(page, button(actions(page), 'Save checked CSV'));
  const elapsedMs = Math.round(performance.now() - begin);
  info.annotations.push({ type: 'cold navigation to actual CSV bytes, ms', description: String(elapsedMs) });
  console.log(`M31 ${info.project.name} home cold first safe demo download: ${elapsedMs} ms, ${output.bytes.length} bytes`);
  expect(elapsedMs).toBeLessThan(10_000);
  expect(parse(output.bytes).find((row) => row['Variant SKU'] === '00123')?.['Variant Price']).toBe('24.00');
  await expect(strip(page)).toHaveAttribute('data-step', '3');
  await expect(strip(page)).toHaveAttribute('data-observed-steps', /^1(?:,1)*,2(?:,2)*,3/);

  const sample = await saveBytes(page, button(actions(page), 'Download Sample CSV Template'));
  expect(sample.filename).toBe('repair-sample.csv');
  expect([...sample.bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(parse(sample.bytes)[0]['Variant SKU']).toBe('00123');
  await page.getByLabel('Choose CSV file', { exact: true }).setInputFiles({ name: sample.filename, mimeType: 'text/csv', buffer: sample.bytes });
  await expect(button(page, 'Download Repaired CSV')).toBeEnabled();

  await button(page, 'Try a Broken Sample CSV').click();
  await expect(strip(page)).toHaveAttribute('data-status', 'ready-with-warnings');
  await expect(strip(page)).toHaveAttribute('data-step', '2');
  await expect(button(actions(page), 'Save checked CSV')).toHaveCount(0);

  await page.getByRole('tab', { name: 'Xero Bank CSV', exact: true }).click();
  await button(page, 'Load Synthetic Xero Balance Break Demo').click();
  await expect(strip(page)).toHaveAttribute('data-status', 'blocked');
  await expect(strip(page)).toHaveAttribute('data-step', '2');
  await expect(strip(page).getByRole('status')).toContainText(/fix|review/i);
  await expect(button(page, 'Download Repaired CSV')).toBeDisabled();
  const audit = await saveBytes(page, button(page, 'Download Audit Report (.json)'));
  expect(audit.bytes.length).toBeGreaterThan(0);
  await expect(button(actions(page), 'Save checked CSV')).toHaveCount(0);
});

test('M31 studio first demo exports checked update bytes within ten seconds and supplies the paired rollback', async ({ page, beginProcessing }, info) => {
  const begin = performance.now();
  await page.goto(path(studio));
  beginProcessing();
  await button(actions(page), 'Try Live Demo (No File Needed)').click();
  await button(actions(page), 'Review update and rollback files').click();
  const update = await saveBytes(page, button(page, 'Download Safe Shopify Update CSV'));
  const elapsedMs = Math.round(performance.now() - begin);
  info.annotations.push({ type: 'cold navigation to actual CSV bytes, ms', description: String(elapsedMs) });
  console.log(`M31 ${info.project.name} studio cold first safe demo download: ${elapsedMs} ms, ${update.bytes.length} bytes`);
  expect(elapsedMs).toBeLessThan(10_000);
  expect(parse(update.bytes).find((row) => row['Variant SKU'] === '00123')?.['Variant Price']).toBe('80.00');
  await expect(strip(page)).toHaveAttribute('data-status', 'ready-clean');
  await expect(strip(page).getByRole('status')).toContainText('matching undo file together');
  await expect(page.getByRole('table', { name: 'Shopify price diff', exact: true })).toContainText('80.00');
  const rollback = await saveBytes(page, button(page, 'Download Shopify Rollback CSV'));
  expect(parse(rollback.bytes).find((row) => row['Variant SKU'] === '00123')?.['Variant Price']).toBe('100.00');

  await page.getByLabel('Choose supplier price sheet', { exact: true }).setInputFiles(resolve('fixtures/shopify-price-diff/supplier-duplicate-sku.csv'));
  await expect(strip(page)).toHaveAttribute('data-status', 'blocked');
  await expect(button(page, 'Download Safe Shopify Update CSV')).toBeDisabled();
  await expect(button(page, 'Download Shopify Rollback CSV')).toBeDisabled();
  const audit = await saveBytes(page, button(page, 'Download Full Diff Audit (.json)'));
  const held = JSON.parse(audit.bytes.toString('utf8'));
  expect(held.status).toBe('review');
  expect(held.custody).not.toHaveProperty('updateCsvSha256');
  expect(held.custody).not.toHaveProperty('rollbackCsvSha256');
});
