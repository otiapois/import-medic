import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { decodeCsv, parseCsv } from '../../src/core/csv';
import { openWorkbook } from '../../src/core/xlsx';
import { mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { guardHeaders, guardrailEdits, p5Catalog, verifiedRows } from '../unit/web/p5-catalog-fixture';
import { assertFits, test } from './browser';

const base = normalizeSiteBase(process.env.VITE_BASE);
const locales = [
  {
    lang: 'en', dir: 'ltr', format: 'xlsx', row: (n: number) => `Row ${n}`,
    digits: 'Arabic-Indic digits converted to 0–9', urls: 'Whitespace trimmed from image URLs',
    compare: 'Compare-at price is below the selling price', floor: 'Selling price is below cost',
    zero: 'Active product has a zero price', extreme: 'Compare-at price is at least five times the selling price',
    sale: 'Sale price must be below the regular price', image: 'Image path needs a web URL',
    stock: 'Stock quantity needs a whole number of zero or more',
    invalidAmount: 'Enter the verified amount using digits and a period for decimals.',
  },
  {
    lang: 'zh-CN', dir: 'ltr', format: 'csv', row: (n: number) => `第 ${n} 行`,
    digits: '阿拉伯-印度数字已转换为 0–9', urls: '图片链接两端空格已清理',
    compare: '划线价低于售价', floor: '售价低于成本', zero: '在售商品的价格为零', extreme: '划线价至少是售价的五倍',
    sale: '促销价必须低于常规价格', image: '图片路径需要使用网页链接', stock: '库存数量必须是非负整数',
    invalidAmount: '请输入核实过的金额，小数使用点号。',
  },
  {
    lang: 'ar', dir: 'rtl', format: 'xlsx', row: (n: number) => `الصف ${n}`,
    digits: 'توحيد الأرقام العربية الهندية إلى 0–9', urls: 'إزالة المسافات المحيطة بروابط الصور',
    compare: 'سعر المقارنة أقل من سعر البيع', floor: 'سعر البيع أقل من التكلفة', zero: 'سعر المنتج النشط صفر',
    extreme: 'سعر المقارنة خمسة أضعاف سعر البيع أو أكثر', sale: 'يجب أن يقل سعر التخفيض عن السعر العادي',
    image: 'مسار الصورة يحتاج إلى رابط ويب', stock: 'كمية المخزون تحتاج إلى عدد صحيح من صفر فأكثر',
    invalidAmount: 'أدخل المبلغ المؤكد بالأرقام واستخدم النقطة للفاصل العشري.',
  },
] as const;

async function downloadBytes(page: Page, testId: string, expectedName: string) {
  const waiting = page.waitForEvent('download');
  await page.getByTestId(testId).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toBe(expectedName);
  expect(await download.failure()).toBeNull();
  return readFile((await download.path())!);
}

for (const copy of locales) {
  test(`P5 price, media and digit checks preserve localized physical rows and safe exports (${copy.lang})`, async ({ page, beginProcessing }, info) => {
    await page.goto(mountSitePath(`/?lang=${copy.lang}`, base), { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', copy.lang);
    await expect(page.locator('html')).toHaveAttribute('dir', copy.dir);
    const fixture = p5Catalog(copy.format);
    beginProcessing();
    await page.locator('.p1-drop input[type=file]').setInputFiles({
      name: fixture.filename,
      mimeType: copy.format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(fixture.bytes),
    });
    const result = page.getByTestId('p1-result');
    const rows = page.getByTestId('p1-blocker-row');
    const issue = (line: number, title: string) => rows
      .filter({ has: page.getByText(copy.row(line), { exact: true }) })
      .filter({ has: page.getByText(title, { exact: true }) });
    const titles = [copy.compare, copy.floor, copy.stock, copy.image, copy.zero, copy.extreme, copy.sale];
    await expect(result).toHaveAttribute('data-status', 'blocked');
    await expect(page.getByTestId('p1-tier-fixed').getByText(copy.digits, { exact: true })).toBeVisible();
    await expect(page.getByTestId('p1-tier-fixed').getByText(copy.urls, { exact: true })).toBeVisible();
    await expect(page.getByTestId('p1-download-xlsx')).toHaveCount(0);
    await expect(rows).toHaveCount(9);
    for (const [index, edit] of guardrailEdits.entries()) {
      await expect(issue(edit.row, titles[index]).locator('.p1-col-chip')).toHaveText(edit.column);
    }
    await expect(issue(13, copy.stock)).toBeVisible();
    await expect(issue(13, copy.image)).toBeVisible();
    await assertFits(page);

    const screenshots = process.env.IMPORTMEDIC_P5_SCREENSHOT_DIR;
    if (screenshots) {
      await mkdir(screenshots, { recursive: true });
      if (info.project.name === 'mobile' && copy.lang === 'ar') {
        await issue(6, copy.compare).evaluate(element => element.scrollIntoView({ block: 'start' }));
      }
      await page.screenshot({ path: resolve(screenshots, `p5-guardrails-${info.project.name}-${copy.lang}.png`), animations: 'disabled' });
    }

    const review = await downloadBytes(page, 'p1-primary-action', 'catalog-guardrails-review-needed.xlsx');
    const [reviewSheet] = openWorkbook(review).readSheets();
    const red = reviewSheet.rows.slice(1, 7).map(({ cells }) => cells.map(cell => cell.value));
    expect(red.map(cells => cells[0])).toEqual(['6', '7', '8', '9', '10', '13']);
    expect(red[1][1]).toContain(copy.floor);
    expect(red[1][1]).toContain(copy.stock);
    expect(red[1][1]).toContain(copy.image);
    expect(red[1][7]).toBe('١٩.٩٩');
    expect(red[2][1]).toBe(copy.zero);
    expect(red[3][1]).toBe(copy.extreme);
    expect(red[4][1]).toBe(copy.sale);

    const compareEdit = issue(6, copy.compare);
    await compareEdit.getByRole('textbox').fill('check-price');
    await compareEdit.getByTestId('p1-inline-apply').click();
    await expect(compareEdit.getByTestId('p1-inline-err')).toHaveText(copy.invalidAmount);

    for (const [index, edit] of guardrailEdits.entries()) {
      const current = issue(edit.row, titles[index]);
      await current.getByRole('textbox').fill(edit.value);
      await current.getByTestId('p1-inline-apply').click();
      await expect(current).toHaveCount(0);
    }
    await issue(13, copy.image).getByTestId('p1-inline-skip').click();
    await expect(result).toHaveAttribute('data-status', 'pass');
    const csv = decodeCsv(await downloadBytes(page, 'p1-primary-action', 'catalog-guardrails.fixed.csv'));
    expect(csv.encoding).toBe('utf-8-bom');
    expect(parseCsv(csv.text).records.map(({ cells }) => cells)).toEqual([guardHeaders, ...verifiedRows]);
    const xlsx = await downloadBytes(page, 'p1-download-xlsx', 'catalog-guardrails.fixed.xlsx');
    expect(openWorkbook(xlsx).readSheets()[0].rows.map(({ cells }) => cells.map(cell => cell.value)))
      .toEqual([guardHeaders, ...verifiedRows]);
  });
}
