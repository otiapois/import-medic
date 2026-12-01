import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { decodeCsv, parseCsv } from '../../src/core/csv';
import { openWorkbook } from '../../src/core/xlsx';
import { mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { catalogCorrections, catalogHeaders, checkedCatalogRows, p4SupplierCatalog } from '../unit/web/p4-supplier-catalog';
import { assertFits, test } from './browser';

const base = normalizeSiteBase(process.env.VITE_BASE);
const locales = [
  {
    lang: 'en', dir: 'ltr', format: 'xlsx', banner: 'Skipped 3 leading banner rows',
    duplicate: 'Duplicate variant options', missing: 'Variant option is missing', title: 'Parent product title is missing',
    price: 'Price is missing or invalid', rowSix: 'Row 6', rowSeven: 'Row 7', rowEight: 'Row 8',
    duplicateDetail: 'These options also appear on row 5.',
  },
  {
    lang: 'zh-CN', dir: 'ltr', format: 'csv', banner: '跳过前 3 行非表头说明',
    duplicate: '变体选项组合重复', missing: '缺少变体选项值', title: '缺少主商品标题',
    price: '价格缺失或格式无效', rowSix: '第 6 行', rowSeven: '第 7 行', rowEight: '第 8 行',
    duplicateDetail: '第 5 行也使用了此选项组合。',
  },
  {
    lang: 'ar', dir: 'rtl', format: 'xlsx', banner: 'تم تخطي 3 صفوف تمهيدية قبل رؤوس الأعمدة',
    duplicate: 'تكرار مجموعة خيارات المتغير', missing: 'قيمة خيار المتغير مفقودة', title: 'اسم المنتج الرئيسي مفقود',
    price: 'السعر مفقود أو غير صالح', rowSix: 'الصف 6', rowSeven: 'الصف 7', rowEight: 'الصف 8',
    duplicateDetail: 'تظهر هذه الخيارات أيضًا في الصف 5.',
  },
] as const;

async function downloadBytes(page: Page, testId: string, filename: string) {
  const waiting = page.waitForEvent('download');
  await page.getByTestId(testId).click();
  const file = await waiting;
  expect(file.suggestedFilename()).toBe(filename);
  expect(await file.failure()).toBeNull();
  return readFile((await file.path())!);
}

for (const copy of locales) {
  test(`P4 supplier banner and variant review keep source rows through repair and download (${copy.lang})`, async ({ page, beginProcessing }, info) => {
    await page.goto(mountSitePath(`/?lang=${copy.lang}`, base), { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', copy.lang);
    await expect(page.locator('html')).toHaveAttribute('dir', copy.dir);
    const fixture = p4SupplierCatalog(copy.format);
    beginProcessing();
    await page.locator('.p1-drop input[type=file]').setInputFiles({
      name: fixture.filename,
      mimeType: copy.format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(fixture.bytes),
    });
    const result = page.getByTestId('p1-result');
    await expect(result).toHaveAttribute('data-status', 'blocked');
    await expect(page.getByTestId('p1-tier-fixed').getByText(copy.banner, { exact: true })).toBeVisible();
    await expect(page.getByTestId('p1-download-xlsx')).toHaveCount(0);
    const row = (label: string) => page.getByTestId('p1-blocker-row').filter({ has: page.getByText(label, { exact: true }) });
    const issues = [
      { label: copy.duplicate, line: copy.rowSix }, { label: copy.missing, line: copy.rowSeven },
      { label: copy.price, line: copy.rowSeven }, { label: copy.title, line: copy.rowEight },
    ];
    await expect(page.getByTestId('p1-blocker-row')).toHaveCount(4);
    for (const { label, line } of issues) await expect(row(label).locator('.p1-rowno')).toHaveText(line);
    await expect(row(copy.duplicate)).toContainText(copy.duplicateDetail);
    await assertFits(page);

    const screenshots = process.env.IMPORTMEDIC_P4_SCREENSHOT_DIR;
    if (screenshots) {
      await mkdir(screenshots, { recursive: true });
      await page.screenshot({ path: resolve(screenshots, `p4-supplier-${info.project.name}-${copy.lang}.png`), animations: 'disabled' });
    }

    const review = await downloadBytes(page, 'p1-primary-action', 'supplier-catalog-review-needed.xlsx');
    const [sheet] = openWorkbook(review).readSheets();
    const red = sheet.rows.slice(1, 4).map(({ cells }) => cells.map(cell => cell.value));
    expect(red.map(cells => cells[0])).toEqual(['6', '7', '8']);
    expect(red[0][1]).toBe(copy.duplicate);
    expect(red[0][3]).toContain(copy.duplicateDetail);
    expect(red[1][1]).toBe(`${copy.missing} | ${copy.price}`);
    expect(red[1][6]).toBe('00125');
    expect(red[2][1]).toBe(copy.title);
    expect(sheet.rows).toHaveLength(8);

    for (const [index, { label }] of issues.entries()) {
      const active = row(label);
      await active.getByRole('textbox').fill(catalogCorrections[index].value);
      await active.getByTestId('p1-inline-apply').click();
      await expect(active).toHaveCount(0);
    }
    await expect(result).toHaveAttribute('data-status', 'pass');
    const csv = await downloadBytes(page, 'p1-primary-action', 'supplier-catalog.fixed.csv');
    const decoded = decodeCsv(csv);
    expect(decoded.encoding).toBe('utf-8-bom');
    expect(parseCsv(decoded.text).records.map(({ cells }) => cells)).toEqual([catalogHeaders, ...checkedCatalogRows]);
    const xlsx = await downloadBytes(page, 'p1-download-xlsx', 'supplier-catalog.fixed.xlsx');
    expect(openWorkbook(xlsx).readSheets()[0].rows.map(({ cells }) => cells.map(cell => cell.value)))
      .toEqual([catalogHeaders, ...checkedCatalogRows]);
  });
}
