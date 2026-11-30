import { mkdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import Papa from 'papaparse';
import { mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { assertFits, test } from './browser';
import { auditPage } from './m10-accessibility';

const base = normalizeSiteBase(process.env.VITE_BASE);
const path = (route: string) => mountSitePath(route, base);
const source = (page: Page) => page.getByTestId('mena-source-file');
const status = (page: Page) => page.getByTestId('mena-catalog-status');
const diffs = (page: Page) => page.getByTestId('mena-inline-diff');
const language = (page: Page) => page.locator('footer select');
const headerLocale = (page: Page) => page.getByTestId('locale-switcher-header');
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

async function captureA6(page: Page, filename: string) {
  const dir = process.env.IMPORTMEDIC_A6_SCREENSHOT_DIR;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  const height = await page.evaluate(async () => {
    await document.fonts.ready;
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo({ top: 0, behavior: 'instant' });
    const target = document.querySelector('.a6-repair-workbench') ?? document.querySelector('[data-testid="mena-catalog-panel"]');
    const rect = target?.getBoundingClientRect();
    const docHeight = document.documentElement.scrollHeight;
    return rect ? Math.min(docHeight, Math.ceil(rect.bottom + window.scrollY + 28)) : Math.min(docHeight, window.innerHeight);
  });
  const viewport = page.viewportSize()!;
  await page.screenshot({
    path: resolve(dir, filename),
    fullPage: true,
    clip: { x: 0, y: 0, width: viewport.width, height },
    animations: 'disabled',
  });
}

async function openCatalog(page: Page) {
  const response = await page.goto(path('/shopify-price-update-diff#task=salla-zid'));
  expect(response?.headers()['content-security-policy']).toContain("worker-src 'self'");
  await expect(source(page)).toBeAttached();
}

function csv(rows: string[][]) {
  return Buffer.from('\uFEFF' + Papa.unparse([['Product Name', 'SKU', 'Price', 'Currency', 'Images'], ...rows]));
}

async function download(page: Page, name: string) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name, exact: true }).click()]);
  expect(await file.failure()).toBeNull();
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path())!) };
}

test('A6 streams 10,000 catalog rows in a same-origin worker, and cancel can restart the retained file', async ({ page, beginProcessing }, info) => {
  const workers: string[] = [];
  page.on('worker', worker => workers.push(new URL(worker.url()).pathname));
  await openCatalog(page);
  expect(workers).toHaveLength(0);
  beginProcessing();
  const original = csv(Array.from({ length: 10_000 }, (_, index) => [
    'قميص قطني ' + index, String(index).padStart(7, '0'), '299.50', 'SAR', '',
  ]));
  const observed = page.evaluate(() => new Promise<{ value: number; label: string }>(resolve => {
    const panel = document.querySelector('[data-testid="mena-catalog-panel"]')!;
    const watch = new MutationObserver(() => {
      const progress = panel.querySelector('progress');
      if (!progress || progress.value <= 0 || progress.value >= 100) return;
      const cancel = progress.parentElement!.querySelector('button')!;
      const label = progress.parentElement!.querySelector('span')!.textContent!;
      watch.disconnect();
      cancel.click();
      resolve({ value: progress.value, label });
    });
    watch.observe(panel, { attributes: true, childList: true, characterData: true, subtree: true });
  }));
  await source(page).setInputFiles({ name: 'catalog-10000.csv', mimeType: 'text/csv', buffer: original });
  const sample = await observed;
  expect(sample.value).toBeGreaterThan(0);
  expect(sample.value).toBeLessThan(100);
  const parsed = Number(sample.label.replace(/[^0-9]/g, ''));
  expect(parsed).toBeGreaterThan(0);
  expect(parsed).toBeLessThan(10_000);
  await expect(status(page)).toHaveText('Catalog check canceled. Run it again with the selected files.');
  await expect(page.getByText('catalog-10000.csv', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download Ready Pack' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Run catalog preflight', exact: true }).click();
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('mena-rows-checked')).toHaveText('10,000 rows checked');
  expect(workers).toHaveLength(2);
  for (const worker of workers) expect(worker).toMatch(new RegExp('^' + base + 'assets/catalog-worker-[^/]+\\.js$'));
  const updated = await download(page, 'Download UTF-8 CSV');
  const parsedOutput = Papa.parse<string[]>(new TextDecoder().decode(updated.bytes), { skipEmptyLines: true });
  expect(parsedOutput.errors).toEqual([]);
  expect(parsedOutput.data).toHaveLength(10_001);
  expect(parsedOutput.data[1]?.slice(0, 3)).toEqual(['قميص قطني 0', '0000000', '299.50']);
  expect(parsedOutput.data.at(-1)?.slice(0, 2)).toEqual(['قميص قطني 9999', '0009999']);
  info.annotations.push({ type: 'A6 worker progress', description: JSON.stringify({ fileBytes: original.length, ...sample, workers }) });
  await assertFits(page);
});

test('A6 without Worker support runs the same catalog locally and preserves exact downloaded fields', async ({ page, beginProcessing }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'Worker', { value: undefined }); });
  await openCatalog(page);
  beginProcessing();
  const original = csv([['قميص', '00419', '299.50', 'SAR', '']]);
  await source(page).setInputFiles({ name: 'fallback.csv', mimeType: 'text/csv', buffer: original });
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(status(page)).toHaveAttribute('data-execution', 'fallback');
  await expect(page.getByTestId('mena-rows-checked')).toHaveText('1 row checked');
  const checked = await download(page, 'Download UTF-8 CSV');
  expect(Papa.parse<string[]>(new TextDecoder().decode(checked.bytes)).data[1]?.slice(0, 3)).toEqual(['قميص', '00419', '299.50']);
});

test('A6 applies a typed amount and a confirmed currency repair, then revalidates undo, redo and paired artifacts', async ({ page, beginProcessing }, info) => {
  await openCatalog(page);
  beginProcessing();
  const original = csv([
    ['قميص', '00419', '', 'SAR', ''],
    ['جاكيت', '00420', '299.50 ريال', 'SAR', ''],
  ]);
  await source(page).setInputFiles({ name: 'original-ar.csv', mimeType: 'text/csv', buffer: original });
  await expect(status(page)).toHaveAttribute('data-state', 'held');
  const price = page.getByRole('listitem').filter({ hasText: /Row 2 · Column Price · SKU 00419/ });
  const currency = page.getByRole('listitem').filter({ hasText: /Row 3 · Column Price · SKU 00420/ });
  const applyPrice = price.getByRole('button', { name: 'Apply cell repair', exact: true });
  await expect(applyPrice).toBeDisabled();
  await expect(currency.getByRole('checkbox')).toBeVisible();
  await auditPage(page, 'workbench');
  await price.getByRole('textbox', { name: 'Correct price' }).fill('145.90');
  await applyPrice.click();
  await expect(diffs(page)).toHaveText('Changed cells: 1 · Changed rows: 1');
  if (info.project.name === 'desktop') await captureA6(page, 'desktop-a6-inline-repair-en.png');
  const applyCurrency = currency.getByRole('button', { name: 'Apply cell repair', exact: true });
  await expect(applyCurrency).toBeDisabled();
  await currency.getByRole('checkbox', { name: 'I confirm the amount after removing the currency text.' }).check();
  await applyCurrency.click();
  await expect(diffs(page)).toHaveText('Changed cells: 2 · Changed rows: 2');
  await expect(status(page)).toHaveAttribute('data-state', 'ready');

  await page.getByRole('button', { name: 'Undo cell repair', exact: true }).click();
  await expect(diffs(page)).toHaveText('Changed cells: 1 · Changed rows: 1');
  await expect(status(page)).toHaveAttribute('data-state', 'held');
  await expect(page.getByRole('button', { name: 'Download Original Rollback CSV' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo cell repair', exact: true }).click();
  await expect(diffs(page)).toHaveText('Changed cells: 2 · Changed rows: 2');
  await expect(status(page)).toHaveAttribute('data-state', 'ready');

  const corrected = await download(page, 'Download UTF-8 CSV');
  expect(Papa.parse<string[]>(new TextDecoder().decode(corrected.bytes), { skipEmptyLines: true }).data.slice(1).map(row => row.slice(0, 3)))
    .toEqual([['قميص', '00419', '145.90'], ['جاكيت', '00420', '299.50']]);
  const rollback = await download(page, 'Download Original Rollback CSV');
  expect(rollback.name).toBe('mena-catalog-original-rollback.csv');
  expect(rollback.bytes).toEqual(original);
  const audit = await download(page, 'Download Inline Repair Audit CSV');
  expect(audit.name).toBe('mena-catalog-inline-audit.csv');
  expect(audit.bytes.toString('utf8')).toContain('299.50 ريال');
  expect(audit.bytes.toString('utf8')).toContain('145.90');
  const diagnostic = await download(page, 'Download Before / After Sheet (.html)');
  expect(diagnostic.bytes.toString('utf8')).toContain('299.50 ريال');
  expect(diagnostic.bytes.toString('utf8')).toContain('145.90');
  const json = (await download(page, 'Download Audit JSON')).bytes.toString('utf8');
  expect(json).toContain(sha256(rollback.bytes));
  expect(json).toContain(sha256(audit.bytes));
  const packed = unzipSync((await download(page, 'Download Ready Pack')).bytes);
  expect(Buffer.from(packed[rollback.name])).toEqual(rollback.bytes);
  expect(Buffer.from(packed[audit.name])).toEqual(audit.bytes);
  await assertFits(page);
});

test('A6 applies exact duplicate SKU and image separator proposals in one action per finding', async ({ page, beginProcessing }) => {
  await openCatalog(page);
  beginProcessing();
  const original = csv([
    ['قميص', '00419', '1.00', 'SAR', ''],
    ['معطف', '00419', '2.00', 'SAR', 'https://images.example/a.jpg; https://images.example/b.jpg'],
  ]);
  await source(page).setInputFiles({ name: 'catalog-proposals.csv', mimeType: 'text/csv', buffer: original });
  await expect(status(page)).toHaveAttribute('data-state', 'held');
  const sku = page.getByRole('listitem').filter({ hasText: /Row 3 · Column SKU · SKU 00419/ });
  await expect(sku.getByText('Proposed value')).toContainText('00419-2');
  await sku.getByRole('button', { name: 'Apply cell repair', exact: true }).click();
  await expect(diffs(page)).toHaveText('Changed cells: 1 · Changed rows: 1');
  const images = page.getByRole('listitem').filter({ hasText: /Row 3 · Column Images · SKU 00419-2/ });
  const expected = 'https://images.example/a.jpg,https://images.example/b.jpg';
  await expect(images.getByText('Proposed value')).toContainText(expected);
  await images.getByRole('button', { name: 'Apply cell repair', exact: true }).click();
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(diffs(page)).toHaveText('Changed cells: 2 · Changed rows: 1');
  const corrected = await download(page, 'Download UTF-8 CSV');
  const data = Papa.parse<string[]>(new TextDecoder().decode(corrected.bytes), { skipEmptyLines: true }).data;
  expect(data[1][1]).toBe('00419');
  expect(data[2][1]).toBe('00419-2');
  expect(data[2][4]).toBe(expected);
});

test('A6 explicitly switches EN, AR and ZH with lazy locale requests and retains Repair and Studio state', async ({ page }, info) => {
  const js: string[] = [];
  page.on('request', request => {
    const pathname = new URL(request.url()).pathname;
    if (pathname.endsWith('.js')) js.push(pathname);
  });
  const seen = (locale: 'ar' | 'zh-CN') => js.filter(name => new RegExp('/' + locale + '-[^/]+\\.js$').test(name));
  await page.goto(path('/?mode=advanced'));
  await page.waitForLoadState('networkidle');
  expect(seen('ar')).toEqual([]);
  expect(seen('zh-CN')).toEqual([]);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(headerLocale(page).getByRole('button', { name: 'English', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Try a Broken Sample CSV', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Repair results', exact: true })).toBeVisible();
  const filename = await page.locator('.result-filename').textContent();
  await language(page).selectOption('ar');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(headerLocale(page).getByRole('button', { name: 'العربية', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'نتائج الإصلاح', exact: true })).toBeVisible();
  await expect(page.getByLabel('اختر ملف CSV', { exact: true })).toBeAttached();
  await expect(page.locator('.result-filename')).toHaveText(filename!);
  expect(seen('ar')).toHaveLength(1);
  expect(seen('zh-CN')).toEqual([]);
  await assertFits(page);

  await openCatalog(page);
  await source(page).setInputFiles({
    name: 'locale-state.csv',
    mimeType: 'text/csv',
    buffer: csv([
      ['قميص قطني', '000123', '', 'SAR', ''],
      ['جاكيت شتوي', '000124', '299.50 ريال', 'SAR', ''],
    ]),
  });
  await page.getByRole('textbox', { name: 'Correct price', exact: true }).fill('97.54');
  if (info.project.name === 'desktop') {
    await headerLocale(page).getByRole('button', { name: 'العربية', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { name: 'فحص كتالوج سلة / زد', exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'السعر الصحيح', exact: true })).toHaveValue('97.54');
    await assertFits(page);
    await captureA6(page, 'ar-a6-rtl-workbench-desktop.png');
  }
  await headerLocale(page).getByRole('button', { name: '简体中文', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(language(page)).toHaveValue('zh-CN');
  await expect(page.getByRole('heading', { name: 'Salla / Zid 商品目录检查', exact: true })).toBeVisible();
  await expect(page.getByText('已暂缓 2 行。请修复源 CSV 中标出的问题并重新检查，以获取导入文件。', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: '正确价格', exact: true })).toHaveValue('97.54');
  if (info.project.name === 'mobile') {
    await assertFits(page);
    await captureA6(page, 'mobile-a6-zh-390.png');
  }
  await page.getByRole('listitem').filter({ hasText: /000123/ }).getByRole('button', { name: '修复单元格', exact: true }).click();
  await expect(diffs(page)).toHaveText('已更改单元格：1 · 已更改行：1');
  const zhCurrency = page.getByRole('listitem').filter({ hasText: /000124/ });
  await zhCurrency.getByRole('checkbox', { name: '我确认去除币种文字后的金额。', exact: true }).check();
  await zhCurrency.getByRole('button', { name: '修复单元格', exact: true }).click();
  await expect(diffs(page)).toHaveText('已更改单元格：2 · 已更改行：2');
  await expect(page.getByText('2 行数据分为 1 个 UTF-8 CSV 分卷。每个分卷均含 BOM，小于本工具的 5 MB 上限（5,000,000 字节）。', { exact: true })).toBeVisible();
  expect(seen('zh-CN')).toHaveLength(1);
  await language(page).selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(headerLocale(page).getByRole('button', { name: 'English', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(diffs(page)).toHaveText('Changed cells: 2 · Changed rows: 2');
  await expect(page.getByText('locale-state.csv', { exact: true })).toBeVisible();
  await expect(status(page)).toHaveText('Ready to download.');
  await expect(page.getByText('2 rows in 1 UTF-8 CSV part. Each part includes a BOM and stays under this tool’s 5 MB limit (5,000,000 bytes).',
    { exact: true })).toBeVisible();
  await assertFits(page);
});

test('A6 all seven public static landing pages idle with zero client JavaScript', async ({ page }) => {
  const paths = [
    '/salla-zid-csv-import-fix', '/ar/salla-zid-csv-import-fix',
    '/shopify-woocommerce-csv-repair', '/ar/shopify-woocommerce-csv-repair',
    '/csv-viewer-and-validator', '/supplier-csv-to-salla-zid', '/ar/supplier-csv-to-salla-zid',
  ];
  const js: string[] = [];
  page.on('request', request => {
    if (request.resourceType() === 'script') js.push(request.url());
  });
  for (const route of paths) {
    const response = await page.goto(path(route));
    expect(response?.status()).toBe(200);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('script[src], script[type=module], link[rel=modulepreload], #page-data')).toHaveCount(0);
    expect(js, route).toEqual([]);
  }
});
