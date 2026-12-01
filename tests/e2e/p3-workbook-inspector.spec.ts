import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { decodeCsv, parseCsv } from '../../src/core/csv';
import { mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { assertFits, test } from './browser';

const fixture = resolve('fixtures', 'p3-workbook', 'multisheet-catalog.xlsx');
const alternate = 'W'.repeat(31);
const base = normalizeSiteBase(process.env.VITE_BASE);
const locales = [
  { lang: 'en', dir: 'ltr', picker: 'Visible worksheet', recommended: 'Recommended worksheet', dimensions: '3 worksheet rows · 4 columns', empty: 'This worksheet has no data rows' },
  { lang: 'zh-CN', dir: 'ltr', picker: '可见工作表', recommended: '推荐工作表', dimensions: '工作表共 3 行 · 4 列', empty: '此工作表没有数据行' },
  { lang: 'ar', dir: 'rtl', picker: 'ورقة العمل الظاهرة', recommended: 'ورقة العمل المقترحة', dimensions: 'صفوف الورقة: 3 · الأعمدة: 4', empty: 'لا تحتوي هذه الورقة على صفوف بيانات' },
] as const;

async function downloadRows(page: Page) {
  const waiting = page.waitForEvent('download');
  await page.getByTestId('p1-primary-action').click();
  const download = await waiting;
  expect(download.suggestedFilename()).toBe('multisheet-catalog.fixed.csv');
  expect(await download.failure()).toBeNull();
  const bytes = await readFile((await download.path())!);
  const decoded = decodeCsv(bytes);
  expect(decoded.encoding).toBe('utf-8-bom');
  return parseCsv(decoded.text).records.slice(1).map(({ cells }) => cells);
}

for (const copy of locales) {
  test(`P3 real workbook chooses, repairs, and exports only the current worksheet (${copy.lang})`, async ({ page, beginProcessing }, info) => {
    await page.goto(mountSitePath(`/?lang=${copy.lang}`, base), { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', copy.lang);
    await expect(page.locator('html')).toHaveAttribute('dir', copy.dir);

    beginProcessing();
    await page.locator('input[type=file]').setInputFiles(fixture);
    const result = page.getByTestId('p1-result');
    const picker = page.getByTestId('p1-sheet-select');
    await expect(result).toHaveAttribute('data-status', 'blocked');
    await expect(picker).toHaveAccessibleName(copy.picker);
    await expect(picker).toHaveValue('Products');
    await expect(picker.locator('option')).toHaveText(['Instructions', 'Products', alternate, 'Blank']);
    await expect(page.getByTestId('p3-worksheet-recommended')).toHaveText(copy.recommended);
    await expect(page.getByTestId('p3-worksheet-dimensions')).toHaveText(copy.dimensions);
    await expect(page.getByTestId('p1-blocker-row')).toHaveCount(1);
    const price = page.getByTestId('p1-blocker-row').getByRole('textbox');
    await price.fill('12.00');
    await page.getByTestId('p1-inline-apply').click();
    await expect(result).toHaveAttribute('data-status', 'pass');
    await expect(page.getByTestId('p1-undo-btn')).toBeVisible();
    expect(await downloadRows(page)).toEqual([
      ['catalog-cup', 'Catalog Cup', '00123', '10.00'],
      ['catalog-bowl', 'Catalog Bowl', '00124', '12.00'],
    ]);

    const unexpectedDownloads: string[] = [];
    const recordDownload = (download: { suggestedFilename(): string }) => unexpectedDownloads.push(download.suggestedFilename());
    page.on('download', recordDownload);
    await picker.evaluate((select: HTMLSelectElement, value) => {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector<HTMLButtonElement>('[data-testid="p1-primary-action"]')?.click();
    }, alternate);
    await expect(result).toHaveAttribute('data-status', 'blocked');
    await expect(picker).toHaveValue(alternate);
    await expect(page.getByTestId('p3-worksheet-recommended')).toHaveCount(0);
    await expect(page.getByTestId('p1-undo-btn')).toHaveCount(0);
    await expect(page.getByTestId('p1-blocker-row')).toHaveCount(1);
    await expect(price).toHaveValue('');
    expect(unexpectedDownloads).toEqual([]);
    page.off('download', recordDownload);
    await assertFits(page);

    const screenshots = process.env.IMPORTMEDIC_P3_SCREENSHOT_DIR;
    if (screenshots) {
      await mkdir(screenshots, { recursive: true });
      await picker.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.screenshot({ path: resolve(screenshots, `p3-workbook-${info.project.name}-${copy.lang}.png`), animations: 'disabled' });
    }

    await price.fill('35.00');
    await page.getByTestId('p1-inline-apply').click();
    await expect(result).toHaveAttribute('data-status', 'pass');
    expect(await downloadRows(page)).toEqual([
      ['alternate-cup', 'Alternate Cup', '07777', '30'],
      ['alternate-bowl', 'Alternate Bowl', '00042', '35.00'],
    ]);

    await picker.selectOption('Blank');
    await expect(result).toHaveAttribute('data-status', 'blocked');
    await expect(page.getByText(copy.empty, { exact: true })).toBeVisible();
    await picker.selectOption('Products');
    await expect(page.getByTestId('p3-worksheet-recommended')).toHaveText(copy.recommended);
    await expect(page.getByTestId('p1-undo-btn')).toHaveCount(0);
    await expect(price).toHaveValue('');
  });
}
