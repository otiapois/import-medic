import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { decodeCsv, parseCsv } from '../../src/core/csv';
import { openWorkbook } from '../../src/core/xlsx';
import { mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { p6Catalog, p6Edits, p6Headers, p6VerifiedRows } from '../unit/web/p6-catalog-fixture';
import { assertFits, test } from './browser';

const base = normalizeSiteBase(process.env.VITE_BASE);
const locales = [
  {
    lang: 'en', dir: 'ltr', row: (n: number) => `Row ${n}`,
    barcodeFix: 'Spaces and dashes removed from valid barcodes', weightFix: 'Matching shipping weight units removed',
    skuScientific: 'SKU damaged by spreadsheet formatting', scientific: 'Barcode damaged by spreadsheet formatting',
    digit: 'Barcode check digit is invalid', digitHint: 'Expected last digit: 0.',
    barcodeDuplicate: 'Barcode is shared by different products', weight: 'Shipping weight needs a number of zero or more',
    unit: 'Shipping weight unit does not match the column', handleDuplicate: 'Standalone products share a handle',
  },
  {
    lang: 'zh-CN', dir: 'ltr', row: (n: number) => `第 ${n} 行`,
    barcodeFix: '有效条码中的空格和连字符已移除', weightFix: '与列头一致的运费重量单位已移除',
    skuScientific: 'SKU 被表格软件改坏', scientific: '条码受表格数字格式影响',
    digit: '条码校验位有误', digitHint: '预期末位为 0。',
    barcodeDuplicate: '不同商品使用相同条码', weight: '运费重量必须是非负数',
    unit: '运费重量单位与列头不符', handleDuplicate: '独立商品使用相同链接标识',
  },
  {
    lang: 'ar', dir: 'rtl', row: (n: number) => `الصف ${n}`,
    barcodeFix: 'أُزيلت المسافات والشرطات من الرموز الشريطية الصالحة', weightFix: 'أُزيلت وحدات وزن الشحن المطابقة للعمود',
    skuScientific: 'تلف رمز SKU بسبب تنسيق جدول البيانات', scientific: 'تأثر الرمز الشريطي بتنسيق الجدول',
    digit: 'رقم التحقق في الرمز الشريطي غير صحيح', digitHint: 'الرقم الأخير المتوقع 0.',
    barcodeDuplicate: 'منتجات مختلفة تستخدم الرمز الشريطي نفسه', weight: 'وزن الشحن يحتاج إلى رقم لا يقل عن صفر',
    unit: 'وحدة وزن الشحن لا تطابق وحدة العمود', handleDuplicate: 'منتجات مستقلة تستخدم معرّف الرابط نفسه',
  },
] as const;

async function downloadBytes(page: Page, control: string, filename: string) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId(control).click()]);
  expect(download.suggestedFilename()).toBe(filename);
  expect(await download.failure()).toBeNull();
  return readFile((await download.path())!);
}

for (const copy of locales) {
  test(`P6 barcode and shipping checks preserve physical rows and real downloads (${copy.lang})`, async ({ page, beginProcessing }, info) => {
    await page.goto(mountSitePath(`/?lang=${copy.lang}`, base), { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', copy.lang);
    await expect(page.locator('html')).toHaveAttribute('dir', copy.dir);
    const format = info.project.name === 'desktop' ? 'xlsx' : 'csv';
    const source = p6Catalog(format);
    beginProcessing();
    await page.locator('.p1-drop input[type=file]').setInputFiles({
      name: source.filename,
      mimeType: format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv',
      buffer: Buffer.from(source.bytes),
    });
    const result = page.getByTestId('p1-result');
    const rows = page.getByTestId('p1-blocker-row');
    const issue = (line: number, title: string) => rows
      .filter({ has: page.getByText(copy.row(line), { exact: true }) })
      .filter({ has: page.getByText(title, { exact: true }) });
    await expect(result).toHaveAttribute('data-status', 'blocked');
    await expect(page.getByTestId('p1-tier-fixed').getByText(copy.barcodeFix, { exact: true })).toBeVisible();
    await expect(page.getByTestId('p1-tier-fixed').getByText(copy.weightFix, { exact: true })).toBeVisible();
    await expect(page.getByTestId('p1-download-xlsx')).toHaveCount(0);
    for (const edit of p6Edits) {
      await expect(issue(edit.row, copy[edit.code]).locator('.p1-col-chip')).toHaveText(edit.column);
    }
    await expect(issue(7, copy.digit)).toContainText(copy.digitHint);
    await expect(issue(7, copy.digit)).toContainText('6921234567891');
    await expect(issue(12, copy.weight)).toContainText('TBD');
    for (const row of [10, 11]) await expect(rows.filter({ hasText: copy.row(row) })).toHaveCount(0);
    await assertFits(page);

    const screenshots = process.env.IMPORTMEDIC_P6_SCREENSHOT_DIR;
    if (screenshots) {
      await mkdir(screenshots, { recursive: true });
      if (info.project.name === 'mobile' && copy.lang === 'ar') {
        await issue(7, copy.digit).evaluate(element => element.scrollIntoView({ block: 'center' }));
      }
      await page.screenshot({ path: resolve(screenshots, `p6-inspection-${info.project.name}-${copy.lang}.png`), animations: 'disabled' });
    }
    const review = await downloadBytes(page, 'p1-primary-action', 'catalog-inspection-review-needed.xlsx');
    const reviewRows = openWorkbook(review).readSheets()[0].rows.slice(1, 6);
    expect(reviewRows.map(row => row.cells[0].value)).toEqual(['6', '7', '8', '9', '12']);
    expect(reviewRows[1].cells[1].value).toContain(copy.digit);
    expect(reviewRows[1].cells[3].value).toContain(copy.digitHint);
    expect(reviewRows[1].cells[8].value).toBe('6921234567891');
    const reviewXml = strFromU8(unzipSync(review)['xl/worksheets/sheet1.xml']);
    expect(reviewXml).toMatch(/r="I3" t="inlineStr" s="2"/);
    const styleXml = strFromU8(unzipSync(review)['xl/styles.xml']);
    expect(styleXml).toContain('<fgColor rgb="FFFDECEA"/>');

    for (const edit of p6Edits) {
      const current = issue(edit.row, copy[edit.code]);
      await current.getByRole('textbox').fill(edit.value);
      await current.getByTestId('p1-inline-apply').click();
      await expect(current).toHaveCount(0);
    }
    await issue(12, copy.weight).getByTestId('p1-inline-skip').click();
    await expect(result).toHaveAttribute('data-status', 'pass');
    const csv = decodeCsv(await downloadBytes(page, 'p1-primary-action', 'catalog-inspection.fixed.csv'));
    expect(csv.encoding).toBe('utf-8-bom');
    expect(parseCsv(csv.text).records.map(record => record.cells)).toEqual([p6Headers, ...p6VerifiedRows]);
    const sheet = openWorkbook(await downloadBytes(page, 'p1-download-xlsx', 'catalog-inspection.fixed.xlsx')).readSheets()[0];
    expect(sheet.rows[1].cells[4]).toMatchObject({ kind: 'text', value: '0069212345675' });
    expect(sheet.rows.map(row => row.cells.map(cell => cell.value))).toEqual([p6Headers, ...p6VerifiedRows]);
  });
}
