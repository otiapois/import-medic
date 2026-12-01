import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { openWorkbook } from '../../src/core/xlsx/index';
import { mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { buildSimpleXlsx } from '../../src/web/workbench/simpleXlsxExport';
import { assertFits, test } from './browser';
import { auditPage } from './m10-accessibility';

const base = normalizeSiteBase(process.env.VITE_BASE);
const path = (route: string) => mountSitePath(route, base);

async function saveDownload(page: Page, action: () => Promise<void>) {
  const waiting = page.waitForEvent('download');
  await action();
  const file = await waiting;
  expect(await file.failure()).toBeNull();
  return {
    filename: file.suggestedFilename(),
    bytes: await readFile((await file.path())!),
  };
}

async function captureP1(page: Page, name: string) {
  const dir = process.env.IMPORTMEDIC_P1_SCREENSHOT_DIR;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.evaluate(async () => {
    await document.fonts.ready;
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await page.screenshot({ path: resolve(dir, `${name}.png`), animations: 'disabled' });
}

test('P1 default / renders minimalist foolproof idle screen, collapsed globe menu, zero technical buttons, and passes WCAG AA', async ({ page }, info) => {
  await page.goto(path('/'), { waitUntil: 'networkidle' });
  await expect(page.locator('[data-simple-home="true"]')).toBeVisible();
  await expect(page.locator('header .p1-brand-tag')).toHaveCount(0);
  await expect(page.locator('header .p1-brand')).toHaveText('Fix Store Import Errors');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Drop in a broken product sheet. We fix what’s safe to fix.');
  await expect(page.getByTestId('p1-works-with')).toContainText('Shopify · WooCommerce · QuickBooks · Salla · Zid');

  // Collapsed globe language dropdown: strictly ONE language switcher on the page, closed until clicked, Arabic first
  const langTrigger = page.getByTestId('p1-lang-trigger');
  await expect(langTrigger).toBeVisible();
  await expect(page.getByLabel('Interface language')).toHaveCount(1);
  await expect(langTrigger).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('p1-lang-menu')).toHaveCount(0);

  // Zero .json / .txt download buttons in default view
  await expect(page.locator('button, a').filter({ hasText: /\.json|\.txt|Export audit|Download Audit/i })).toHaveCount(0);

  // <= 5 primary interactive elements above the fold (brand, More Tools, Language, file dropzone, sample button)
  const aboveFoldControls = await page.evaluate(() => {
    const vh = window.innerHeight;
    const nodes = [...document.querySelectorAll<HTMLElement>('.p1-head a, .p1-head button, .p1-stage button, .p1-stage .p1-drop')];
    return nodes.filter(el => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= vh;
    }).length;
  });
  expect(aboveFoldControls).toBeLessThanOrEqual(5);

  await assertFits(page);
  await auditPage(page, 'idle');

  // Open globe language dropdown and verify exact Arabic-first ordering
  await langTrigger.click();
  const menu = page.getByTestId('p1-lang-menu');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitemradio')).toHaveText([/^العربية/, /^English/, /^简体中文/]);
  await expect(menu.getByRole('menuitemradio', { checked: true })).toContainText('English');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  // Verify switching language writes BOTH importmedic.locale and shared smart-tools-language key
  await langTrigger.click();
  await page.getByTestId('p1-lang-menu').getByRole('menuitemradio', { name: /العربية/ }).click();
  expect(await page.evaluate(() => [
    window.localStorage.getItem('importmedic.locale'),
    window.localStorage.getItem('smart-tools-language'),
  ])).toEqual(['ar', 'ar']);

  // Switch to Simplified Chinese via URL ?lang=zh-CN and capture P1-S1 desktop idle screenshot
  await page.goto(path('/?lang=zh-CN'), { waitUntil: 'networkidle' });
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('把出错的商品表拖进来，能修的自动修好。');
  await assertFits(page);
  if (info.project.name === 'desktop') {
    await captureP1(page, 'P1-S1-idle-desktop-zh');
  }
});

test('P1 Simplified Chinese sample runs real triage with zero stray Arabic, exports Chinese red-marked .xlsx and checklist', async ({ page, context, beginProcessing }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(path('/?lang=zh-CN'), { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('把出错的商品表拖进来，能修的自动修好。');

  beginProcessing();
  await page.getByTestId('p1-sample-btn').click();

  const result = page.getByTestId('p1-result');
  await expect(result).toBeVisible();
  await expect(result).toHaveAttribute('data-status', 'blocked');
  await expect(page.getByTestId('p1-tier-fixed')).toBeVisible();
  await expect(page.getByTestId('p1-tier-blocked')).toBeVisible();
  await expect(page.getByTestId('p1-blocker-row')).toHaveCount(4);
  await expect(page.getByTestId('p1-req-badge').first()).toContainText('必填');
  await expect(page.locator('.p1-inline-input[data-empty="true"]')).toHaveCount(1);

  // 100% pure Simplified Chinese isolation: ZERO stray Arabic characters & zero programmer jargon anywhere in result
  const mainText = await page.locator('main').innerText();
  expect(mainText).not.toMatch(/[\u0600-\u06FF]/);
  expect(mainText).not.toMatch(/EF BB BF|mojibake|Rollback|crlf\s*→\s*lf/i);
  expect(mainText).toContain('手工茶具 · 礼盒版');
  await expect(page.locator('#faq-heading')).toHaveText('常见问题');
  const zhFaqSummaries = await page.locator('.p1-faq summary').allTextContents();
  expect(zhFaqSummaries).toHaveLength(3);
  for (const s of zhFaqSummaries) expect(s).toMatch(/[\u4E00-\u9FFF]/);
  const zhFooterLinks = await page.locator('footer a').allTextContents();
  expect(zhFooterLinks.length).toBeGreaterThanOrEqual(8);
  for (const label of zhFooterLinks) expect(label).toMatch(/[\u4E00-\u9FFF]/);
  await expect(page.locator('main details:not(.site-faq details)')).toHaveCount(0);

  // Verify empty-submit validation shows crisp error instead of silent no-op
  const emptyPriceRow = page.getByTestId('p1-blocker-row').first();
  await emptyPriceRow.getByTestId('p1-inline-apply').click();
  await expect(emptyPriceRow.getByTestId('p1-inline-err')).toBeVisible();
  await expect(emptyPriceRow.locator('input')).toHaveAttribute('aria-invalid', 'true');
  // Re-run clean sample so screenshot P1-S2 shows fresh unsubmitted blocked state
  await page.getByTestId('p1-sample-block').click();

  // Zero .json / .txt buttons mounted while Advanced drawer is closed
  await expect(page.getByTestId('p1-adv-audit')).toHaveCount(0);
  await expect(page.locator('button').filter({ hasText: /\.json|\.txt/i })).toHaveCount(0);

  // Primary CTA while blocked is red-marked Excel review sheet (never broken store CSV!)
  const primary = page.getByTestId('p1-primary-action');
  await expect(primary).toContainText('导出标红核对表 (.xlsx)');
  await assertFits(page);
  if (info.project.name === 'desktop') {
    await captureP1(page, 'P1-S2-triage-blocked-desktop-zh');
  }

  // Export real crimson-highlighted .xlsx review sheet and verify 4 Chinese review headers
  const reviewFile = await saveDownload(page, () => primary.click());
  expect(reviewFile.filename).toMatch(/\.xlsx$/);
  const wb = openWorkbook(new Uint8Array(reviewFile.bytes));
  expect(wb.sheetNames).toEqual(['标红核对表']);
  const [sheet] = wb.readSheets('标红核对表');
  expect(sheet.rows[0].cells.slice(0, 4).map(c => c.value)).toEqual(['行号', '需核对原因', '字段', '说明']);
  const reviewText = sheet.rows.flatMap(r => r.cells.map(c => c.value ?? '')).join(' ');
  expect(reviewText).toContain('00123');
  expect(reviewText).toContain('真丝法式连衣裙');
  expect(reviewText).not.toMatch(/[\u0600-\u06FF]/);

  // Copy plain-text checklist in Simplified Chinese
  await page.getByTestId('p1-copy-checklist').click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('products-zh-sample.csv');
  expect(copied).toContain('第 4 行');
  expect(copied).not.toMatch(/[\u0600-\u06FF]/);
});

test('P1 English inline repair flips blocked to clean pass, exports UTF-8 BOM CSV + clean XLSX, and mounts Advanced only on expand', async ({ page, beginProcessing }, info) => {
  await page.goto(path('/?lang=en'), { waitUntil: 'networkidle' });
  beginProcessing();
  await page.getByTestId('p1-sample-btn').click();

  const result = page.getByTestId('p1-result');
  await expect(result).toHaveAttribute('data-status', 'blocked');

  // 100% pure English isolation: ZERO stray Arabic or Chinese in result
  const blockedText = await result.innerText();
  expect(blockedText).not.toMatch(/[\u0600-\u06FF\u4E00-\u9FFF]/);

  // Fix Row 4 invalid price inline via Enter key submit!
  const priceRow = page.getByTestId('p1-blocker-row').filter({ hasText: 'Price is missing or invalid' });
  await expect(priceRow.getByTestId('p1-req-badge')).toContainText('Required');
  await priceRow.locator('input').fill('180.00');
  await priceRow.locator('input').press('Enter');
  await expect(page.getByTestId('p1-blocker-row').filter({ hasText: 'Price is missing or invalid' })).toHaveCount(0);

  // Fix Row 5 garbled text (prefilled with 'Café Espresso Set') -> Apply
  const mojibakeRow = page.getByTestId('p1-blocker-row').filter({ hasText: 'Garbled or unreadable text' });
  await expect(mojibakeRow.locator('input')).toHaveValue('Café Espresso Set');
  await mojibakeRow.getByTestId('p1-inline-apply').click();
  await expect(page.getByTestId('p1-blocker-row').filter({ hasText: 'Garbled or unreadable text' })).toHaveCount(0);

  // Skip one duplicate SKU row -> both duplicate blockers clear -> flips to PASS!
  const dupRow = page.getByTestId('p1-blocker-row').filter({ hasText: 'Duplicate SKU' }).last();
  await dupRow.getByTestId('p1-inline-skip').click();
  await expect(result).toHaveAttribute('data-status', 'pass');
  await expect(page.getByTestId('p1-primary-action')).toHaveText('Download fixed CSV');
  await expect(page.getByTestId('p1-download-xlsx')).toHaveText('Download Excel (.xlsx)');

  await assertFits(page);
  if (info.project.name === 'desktop') {
    await captureP1(page, 'P1-S3-triage-pass-desktop-en');
  }

  // Test Undo flips cleanly back to blocked, then re-skip back to pass
  await page.getByTestId('p1-undo-btn').click();
  await expect(result).toHaveAttribute('data-status', 'blocked');
  await page.getByTestId('p1-blocker-row').filter({ hasText: 'Duplicate SKU' }).last().getByTestId('p1-inline-skip').click();
  await expect(result).toHaveAttribute('data-status', 'pass');

  // Download fixed UTF-8 BOM CSV and verify bytes + leading zero 00123 + inline edits
  const fixedCsv = await saveDownload(page, () => page.getByTestId('p1-primary-action').click());
  expect([...fixedCsv.bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const csvText = fixedCsv.bytes.toString('utf8');
  expect(csvText).toContain('00123');
  expect(csvText).toContain('1299.00');
  expect(csvText).toContain('180.00');
  expect(csvText).toContain('Café Espresso Set');
  expect(csvText).not.toMatch(/[\u0600-\u06FF]/);

  // Download fixed .xlsx and confirm valid OOXML with text SKU 00123
  const fixedXlsx = await saveDownload(page, () => page.getByTestId('p1-download-xlsx').click());
  const wb = openWorkbook(new Uint8Array(fixedXlsx.bytes));
  const [sheet] = wb.readSheets('Fixed Catalog');
  expect(sheet.rows.flatMap(r => r.cells.map(c => c.value ?? ''))).toContain('00123');

  // Expand Advanced drawer (button+region, zero non-FAQ <details>) -> Audit & Backup mount only now
  await expect(page.locator('main details:not(.site-faq details)')).toHaveCount(0);
  await expect(page.getByTestId('p1-adv-audit')).toHaveCount(0);
  await page.getByTestId('p1-advanced-drawer').locator('button').first().click();
  await expect(page.getByTestId('p1-adv-audit')).toBeVisible();
  await expect(page.getByTestId('p1-advanced-drawer')).not.toContainText(/Rollback|developers/i);
  const auditFile = await saveDownload(page, () => page.getByTestId('p1-adv-audit').click());
  const audit = JSON.parse(auditFile.bytes.toString('utf8'));
  expect(audit.platform).toBe('shopify-products');
  expect(audit.manualReviewCount).toBe(0);
});

test('P1 Arabic RTL mode prioritizes Salla/Zid, renders native Arabic sample & review XLSX with zero mobile overflow', async ({ page, beginProcessing }, info) => {
  await page.goto(path('/?lang=ar'), { waitUntil: 'networkidle' });
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('p1-lang-trigger')).toContainText('العربية');
  await expect(page.getByTestId('p1-works-with')).toContainText('Salla · Zid · Shopify · WooCommerce · QuickBooks');
  await expect(page.locator('.p1-drop-t bdi[dir="ltr"]').first()).toHaveText('Excel (.xlsx/.xls)');
  await expect(page.locator('#faq-heading')).toHaveText('الأسئلة الشائعة');
  const arFaqSummaries = await page.locator('.p1-faq summary').allTextContents();
  expect(arFaqSummaries).toHaveLength(3);
  for (const s of arFaqSummaries) expect(s).toMatch(/[\u0600-\u06FF]/);
  const arFooterLinks = await page.locator('footer a').allTextContents();
  expect(arFooterLinks.length).toBeGreaterThanOrEqual(8);
  for (const label of arFooterLinks) expect(label).toMatch(/[\u0600-\u06FF]/);
  await assertFits(page);
  await auditPage(page, 'idle');

  if (info.project.name === 'mobile') {
    await captureP1(page, 'P1-S4-mobile-ar-rtl');
  }

  // Run native Arabic Salla sample
  beginProcessing();
  await page.getByTestId('p1-sample-btn').click();
  const result = page.getByTestId('p1-result');
  await expect(result).toHaveAttribute('data-status', 'blocked');
  await expect(page.getByTestId('p1-format-select')).toHaveValue('salla-v1');
  await expect(result).toContainText('العطر الملكي');
  await assertFits(page);

  // Download Arabic red-marked Excel review sheet and verify 4 Arabic headers
  const reviewFile = await saveDownload(page, () => page.getByTestId('p1-primary-action').click());
  const wb = openWorkbook(new Uint8Array(reviewFile.bytes));
  expect(wb.sheetNames).toEqual(['صفوف للمراجعة']);
  const [sheet] = wb.readSheets('صفوف للمراجعة');
  expect(sheet.rows[0].cells.slice(0, 4).map(c => c.value)).toEqual(['الصف', 'سبب المراجعة', 'العمود', 'التفاصيل']);
  expect(sheet.rows.flatMap(r => r.cells.map(c => c.value ?? ''))).toContain('ثوب قطني فاخر');
});

test('P1 accepts real .xlsx upload directly, supports format switching, More Tools, and ?mode=advanced escape hatch', async ({ page, beginProcessing }) => {
  await page.goto(path('/?lang=en'), { waitUntil: 'networkidle' });
  beginProcessing();

  const xlsxBytes = buildSimpleXlsx('Products', ['Handle', 'Title', 'Variant SKU', 'Variant Price'], [
    { cells: ['linen-apron', '  Linen Apron  ', '00123', '$64.50'] },
    { cells: ['oak-serving-board', 'Oak Serving Board', '00456', '$1,120.00'] },
  ]);

  await page.locator('.p1-drop input[type="file"]').setInputFiles({
    name: 'summer-products.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(xlsxBytes),
  });

  const result = page.getByTestId('p1-result');
  await expect(result).toHaveAttribute('data-status', 'pass');
  await expect(page.getByTestId('p1-format-select')).toHaveValue('shopify-products');
  await expect(page.getByTestId('p1-tier-fixed')).toContainText('00123');

  // Switch detected format pill manually to Generic CSV and confirm re-run
  await page.getByTestId('p1-format-select').selectOption('generic-csv');
  await expect(page.getByTestId('p1-format-select')).toHaveValue('generic-csv');
  await expect(result).toHaveAttribute('data-status', 'pass');

  // Open More Tools menu with plain-language descriptions (zero programmer jargon!) and jump into Encoding Inspector
  await page.getByTestId('p1-more-tools-btn').click();
  const menu = page.getByTestId('p1-more-tools-menu');
  await expect(menu).toBeVisible();
  await expect(menu).toContainText('Turn unreadable Excel characters back into clean text');
  await menu.getByRole('menuitem', { name: /Fix garbled spreadsheet text/ }).click();
  await expect(page.getByLabel('Source encoding')).toBeVisible();
});

test('P1 ?mode=advanced URL preserves full legacy workbench cleanly', async ({ page }) => {
  await page.goto(path('/?mode=advanced'), { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Fix CSV import errors' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Shopify Products', selected: true })).toBeVisible();
});
