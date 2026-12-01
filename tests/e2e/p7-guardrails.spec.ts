import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { decodeCsv, parseCsv } from '../../src/core/csv';
import { openWorkbook } from '../../src/core/xlsx';
import { mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import {
  inertMarkup, invoiceEdits, invoiceHeaders, listingEdits, listingHeaders, p7Invoice, p7Listing, verifiedInvoices, verifiedListings,
} from '../unit/web/p7-guardrail-fixture';
import { assertFits, test } from './browser';

const base = normalizeSiteBase(process.env.VITE_BASE);
const locales = [
  {
    lang: 'en', dir: 'ltr', row: (line: number) => 'Row ' + line,
    banner: 'Skipped 3 leading banner rows',
    currency: 'Accounting amount formatting cleaned',
    hidden: 'Invisible formatting marks removed',
    spacing: 'Extra spacing removed from titles and tags',
    'tax-total-mismatch': 'Subtotal plus tax does not match total',
    'tax-rate-out-of-range': 'Tax rate is outside 0–30%',
    'unsafe-description-markup': 'Product description contains unsafe markup',
    'invalid-listing-slug': 'Product link contains an invalid character',
    'seo-title-too-long': 'Search title is too long',
    'seo-description-too-long': 'Search description is too long',
  },
  {
    lang: 'zh-CN', dir: 'ltr', row: (line: number) => '第 ' + line + ' 行',
    banner: '跳过前 3 行非表头说明',
    currency: '已统一会计金额格式',
    hidden: '已移除不可见格式控制字符',
    spacing: '已清理标题和标签中的多余空格',
    'tax-total-mismatch': '小计加税额与合计不符',
    'tax-rate-out-of-range': '税率超出 0–30% 范围',
    'unsafe-description-markup': '商品描述含有不安全标记',
    'invalid-listing-slug': '商品链接标识含有无效字符',
    'seo-title-too-long': '搜索标题过长',
    'seo-description-too-long': '搜索描述过长',
  },
  {
    lang: 'ar', dir: 'rtl', row: (line: number) => 'الصف ' + line,
    banner: 'تم تخطي 3 صفوف تمهيدية قبل رؤوس الأعمدة',
    currency: 'وُحّد تنسيق المبالغ المحاسبية',
    hidden: 'أُزيلت علامات التنسيق الخفية',
    spacing: 'أُزيلت المسافات الزائدة من العناوين والوسوم',
    'tax-total-mismatch': 'المجموع الفرعي مع الضريبة لا يطابق الإجمالي',
    'tax-rate-out-of-range': 'نسبة الضريبة خارج نطاق 0–30٪',
    'unsafe-description-markup': 'وصف المنتج يحتوي على علامات غير آمنة',
    'invalid-listing-slug': 'رابط المنتج يحتوي على محرف غير صالح',
    'seo-title-too-long': 'عنوان المنتج في نتائج البحث طويل جدًا',
    'seo-description-too-long': 'وصف المنتج في نتائج البحث طويل جدًا',
  },
] as const;

async function downloadBytes(page: Page, control: string, name: string) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId(control).click()]);
  expect(download.suggestedFilename()).toBe(name);
  expect(await download.failure()).toBeNull();
  return readFile((await download.path())!);
}

async function screenshot(page: Page, name: string) {
  const output = process.env.IMPORTMEDIC_P7_SCREENSHOT_DIR;
  if (!output) return;
  await mkdir(output, { recursive: true });
  await expect(page.locator('.p1-toast')).toBeHidden();
  await page.evaluate(async () => {
    await document.fonts.ready;
    (document.activeElement as HTMLElement | null)?.blur();
  });
  await page.screenshot({ path: resolve(output, name), animations: 'disabled' });
}

for (const copy of locales) {
  test('P7 invoice and listing holds stay localized and preserve physical rows (' + copy.lang + ')', async ({ page, beginProcessing }, info) => {
    await page.goto(mountSitePath('/?lang=' + copy.lang, base), { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', copy.lang);
    await expect(page.locator('html')).toHaveAttribute('dir', copy.dir);
    const desktop = info.project.name === 'desktop';
    const format = desktop ? 'xlsx' : 'csv';
    const result = page.getByTestId('p1-result');
    const rows = page.getByTestId('p1-blocker-row');
    const fixed = page.getByTestId('p1-tier-fixed');
    const issue = (line: number, title: string) => rows
      .filter({ has: page.getByText(copy.row(line), { exact: true }) })
      .filter({ has: page.getByText(title, { exact: true }) });

    async function upload(source: { filename: string; bytes: Uint8Array }) {
      beginProcessing();
      await page.locator('.p1-drop input[type=file]').setInputFiles({
        name: source.filename,
        mimeType: desktop ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv',
        buffer: Buffer.from(source.bytes),
      });
      await expect(result).toHaveAttribute('data-status', 'blocked');
      await expect(page.getByTestId('p1-download-xlsx')).toHaveCount(0);
      await assertFits(page);
    }

    await upload(p7Invoice(format));
    await expect(fixed.getByText(copy.banner, { exact: true })).toBeVisible();
    await expect(fixed.getByText(copy.currency, { exact: true })).toBeVisible();
    await expect(rows).toHaveCount(2);
    await expect(issue(6, copy['tax-total-mismatch'])).toContainText('115.00');
    for (const edit of invoiceEdits) {
      await expect(issue(edit.row, copy[edit.code]).locator('.p1-col-chip')).toHaveText(edit.column);
    }
    if (desktop && copy.lang === 'en') await screenshot(page, 'desktop-p7-tax-en.png');
    if (!desktop && copy.lang === 'ar') {
      await issue(6, copy['tax-total-mismatch']).evaluate(element => element.scrollIntoView({ block: 'center' }));
      await screenshot(page, 'mobile-p7-tax-ar.png');
    }

    const invoiceReview = await downloadBytes(page, 'p1-primary-action', 'invoice-review-review-needed.xlsx');
    const flaggedInvoice = openWorkbook(invoiceReview).readSheets()[0].rows[1].cells;
    expect(flaggedInvoice[0].value).toBe('6');
    expect(flaggedInvoice[1].value).toContain(copy['tax-total-mismatch']);
    expect(flaggedInvoice[8].value).toBe('117.00 SAR');
    expect(strFromU8(unzipSync(invoiceReview)['xl/worksheets/sheet1.xml'])).toMatch(/r="I2" t="inlineStr" s="2"/u);
    for (const edit of invoiceEdits) {
      const match = issue(edit.row, copy[edit.code]);
      await match.getByRole('textbox').fill(edit.value);
      await match.getByTestId('p1-inline-apply').click();
      await expect(match).toHaveCount(0);
    }
    await expect(result).toHaveAttribute('data-status', 'pass');
    const invoiceCsv = decodeCsv(await downloadBytes(page, 'p1-primary-action', 'invoice-review.fixed.csv'));
    expect(invoiceCsv.encoding).toBe('utf-8-bom');
    expect(parseCsv(invoiceCsv.text).records.map(record => record.cells)).toEqual([invoiceHeaders, ...verifiedInvoices]);

    await upload(p7Listing(format));
    await expect(fixed.getByText(copy.hidden, { exact: true })).toBeVisible();
    await expect(fixed.getByText(copy.spacing, { exact: true })).toBeVisible();
    await expect(fixed).not.toContainText('bowl-old');
    await expect(rows).toHaveCount(4);
    await expect(issue(6, copy['unsafe-description-markup'])).toContainText(inertMarkup);
    await expect(result.locator('iframe, script')).toHaveCount(0);
    await expect(issue(8, copy['seo-description-too-long'])).toContainText('320');
    if (!desktop && copy.lang === 'zh-CN') {
      await issue(6, copy['unsafe-description-markup']).evaluate(element => element.scrollIntoView({ block: 'center' }));
      await screenshot(page, 'mobile-p7-listing-zh-CN.png');
    }

    const listingReview = await downloadBytes(page, 'p1-primary-action', 'listing-review-review-needed.xlsx');
    const flaggedListings = openWorkbook(listingReview).readSheets()[0].rows.slice(1, 4);
    expect(flaggedListings.map(row => row.cells[0].value)).toEqual(['6', '7', '8']);
    expect(flaggedListings[0].cells[9].value).toBe(inertMarkup);
    for (const edit of listingEdits) {
      const match = issue(edit.row, copy[edit.code]);
      await expect(match.locator('.p1-col-chip')).toHaveText(edit.column);
      await match.getByRole('textbox').fill(edit.value);
      await match.getByTestId('p1-inline-apply').click();
      await expect(match).toHaveCount(0);
    }
    await issue(8, copy['seo-description-too-long']).getByTestId('p1-inline-skip').click();
    await expect(result).toHaveAttribute('data-status', 'pass');
    await assertFits(page);
    const listingCsv = decodeCsv(await downloadBytes(page, 'p1-primary-action', 'listing-review.fixed.csv'));
    expect(listingCsv.encoding).toBe('utf-8-bom');
    expect(parseCsv(listingCsv.text).records.map(record => record.cells)).toEqual([listingHeaders, ...verifiedListings]);
    const listingXlsx = await downloadBytes(page, 'p1-download-xlsx', 'listing-review.fixed.xlsx');
    const worksheet = openWorkbook(listingXlsx).readSheets()[0];
    expect(worksheet.rows[1].cells[2]).toMatchObject({ kind: 'text', value: '00123' });
    expect(worksheet.rows[1].cells[4]).toMatchObject({ kind: 'text', value: '0069212345675' });
  });
}
