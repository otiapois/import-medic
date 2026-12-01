import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { openWorkbook } from '../../../src/core/xlsx/index';
import { getClientPage, getPage, isSeoLandingPage } from '../../../src/web/seo/routes';
import {
  analyzeSimpleFile,
  buildSimpleBlockedSample,
  buildSimplePassSample,
} from '../../../src/web/workbench/simpleHomeEngine';
import { SimpleHomeShell } from '../../../src/web/workbench/SimpleHomeShell';
import { buildSimpleXlsx } from '../../../src/web/workbench/simpleXlsxExport';

describe('P1 minimalist default home engine & download tiering', () => {
  it('runs the real core engine on the blocked sample, flags exact rows, and exports a readable red-marked .xlsx review sheet', async () => {
    const sample = buildSimpleBlockedSample();
    const res = await analyzeSimpleFile(sample);

    expect(res.status).toBe('blocked');
    expect(res.fixedCsvBytes).toBeNull();
    expect(res.platform).toBe('shopify-products');
    expect(res.fixedCount).toBeGreaterThan(0);
    expect(res.blockingItems.length).toBeGreaterThanOrEqual(3);

    // Concrete real auto-fix evidence
    expect(res.fixedGroups.some(g => g.labelKey === 'price-normalized')).toBe(true);
    expect(res.fixedGroups.some(g => g.labelKey === 'sku-leading-zero' && g.token === '00123')).toBe(true);

    // Concrete real physical row blockers (price, mojibake, duplicate SKU)
    expect(res.blockingItems.some(b => b.titleKey === 'price-invalid' && b.row === 4)).toBe(true);
    expect(res.blockingItems.some(b => b.titleKey === 'title-garbled' && b.row === 5 && b.suggestedToken === 'Café Espresso Set')).toBe(true);
    expect(res.blockingItems.some(b => b.titleKey === 'duplicate-sku')).toBe(true);

    // Real crimson-highlighted .xlsx review sheet readable by openWorkbook with localized 4-column review headers + leading-zero SKU 00123 intact
    const reviewXlsx = res.buildReviewXlsx({
      sheetName: 'Review Needed',
      rowHeader: 'Row',
      actionHeader: 'Action Needed',
      columnHeader: 'Column',
      detailsHeader: 'Details',
      formatTitle: item => item.fallbackTitle,
      formatDetail: item => item.detail,
    });
    expect(reviewXlsx[0]).toBe(0x50);
    expect(reviewXlsx[1]).toBe(0x4b);
    const wb = openWorkbook(reviewXlsx);
    expect(wb.sheetNames).toEqual(['Review Needed']);
    const [sheet] = wb.readSheets('Review Needed');
    expect(sheet.rows[0].cells.slice(0, 4).map(c => c.value)).toEqual(['Row', 'Action Needed', 'Column', 'Details']);
    const allValues = sheet.rows.flatMap(r => r.cells.map(c => c.value ?? ''));
    expect(allValues).toContain('00123');
    expect(allValues.join(' ')).not.toMatch(/[\u0600-\u06FF]/);
    expect(sheet.rows[1].cells[0].value).toMatch(/^\d+$/);
  });

  it('resolves blocked rows inline and flips to clean pass with verified UTF-8 BOM CSV + clean .xlsx, and isolates EN / AR / ZH samples', async () => {
    const sample = buildSimpleBlockedSample('en');
    const first = await analyzeSimpleFile(sample);
    expect(first.status).toBe('blocked');

    const priceIssue = first.blockingItems.find(b => b.titleKey === 'price-invalid')!;
    const garbledIssue = first.blockingItems.find(b => b.titleKey === 'title-garbled')!;
    const dupIssue = first.blockingItems.find(b => b.titleKey === 'duplicate-sku')!;

    const resolved = await analyzeSimpleFile(sample, {
      edits: [
        { row: priceIssue.row, column: priceIssue.column, value: '180.00' },
        { row: garbledIssue.row, column: garbledIssue.column, value: garbledIssue.suggestedFix ?? 'Café Espresso Set' },
      ],
      skippedRows: [dupIssue.row],
    });

    expect(resolved.status).toBe('pass');
    expect(resolved.blockingItems).toEqual([]);
    expect(resolved.fixedCsvBytes).not.toBeNull();
    expect([...resolved.fixedCsvBytes!.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const csvText = new TextDecoder('utf-8').decode(resolved.fixedCsvBytes!);
    expect(csvText).toContain('00123');
    expect(csvText).toContain('1299.00');
    expect(csvText).toContain('180.00');
    expect(csvText).toContain('Café Espresso Set');
    expect(csvText).not.toMatch(/[\u0600-\u06FF]/);

    const fixedXlsx = resolved.buildFixedXlsx!('Fixed Catalog');
    const wb = openWorkbook(fixedXlsx);
    const [sheet] = wb.readSheets('Fixed Catalog');
    const skuCells = sheet.rows.flatMap(r => r.cells.map(c => c.value ?? ''));
    expect(skuCells).toContain('00123');

    // Regression guard (#255): large row counts (>65k) never overflow JS call stack in buildSimpleXlsx
    const largeRows = Array.from({ length: 70_000 }, (_, i) => ({ cells: [String(i + 1)] }));
    const largeXlsx = buildSimpleXlsx('Large', ['Row'], largeRows);
    expect(largeXlsx[0]).toBe(0x50);
    expect(largeXlsx[1]).toBe(0x4b);

    // Arabic Salla v1 isolated sample + Arabic 4-column review sheet headers
    const arBlocked = await analyzeSimpleFile(buildSimpleBlockedSample('ar'));
    expect(arBlocked.platform).toBe('salla-v1');
    expect(arBlocked.status).toBe('blocked');
    expect(arBlocked.blockingItems.some(b => b.titleKey === 'price-invalid')).toBe(true);
    expect(arBlocked.blockingItems.some(b => b.titleKey === 'title-garbled' && b.suggestedToken === 'العطر الملكي')).toBe(true);
    expect(arBlocked.blockingItems.some(b => b.titleKey === 'duplicate-sku')).toBe(true);
    const arXlsx = arBlocked.buildReviewXlsx({
      sheetName: 'صفوف للمراجعة',
      rowHeader: 'الصف',
      actionHeader: 'سبب المراجعة',
      columnHeader: 'العمود',
      detailsHeader: 'التفاصيل',
      formatTitle: () => 'السعر مفقود أو غير صالح',
      formatDetail: () => 'أدخل سعرًا صحيحًا',
    });
    const arWb = openWorkbook(arXlsx);
    expect(arWb.readSheets('صفوف للمراجعة')[0].rows[0].cells.slice(0, 4).map(c => c.value)).toEqual(['الصف', 'سبب المراجعة', 'العمود', 'التفاصيل']);
    const arClean = await analyzeSimpleFile(buildSimplePassSample('ar'));
    expect(arClean.platform).toBe('salla-v1');
    expect(arClean.status).toBe('pass');
    expect(new TextDecoder('utf-8').decode(arClean.fixedCsvBytes!)).toContain('ثوب قطني فاخر');

    // Simplified Chinese isolated sample + Chinese 4-column review sheet headers
    const zhBlocked = await analyzeSimpleFile(buildSimpleBlockedSample('zh-CN'));
    expect(zhBlocked.status).toBe('blocked');
    expect(zhBlocked.blockingItems.some(b => b.titleKey === 'price-invalid')).toBe(true);
    expect(zhBlocked.blockingItems.some(b => b.titleKey === 'title-garbled' && b.suggestedToken === '手工茶具 · 礼盒版')).toBe(true);
    expect(zhBlocked.blockingItems.some(b => b.titleKey === 'duplicate-sku')).toBe(true);
    const zhXlsx = zhBlocked.buildReviewXlsx({
      sheetName: '标红核对表',
      rowHeader: '行号',
      actionHeader: '需核对原因',
      columnHeader: '字段',
      detailsHeader: '说明',
      formatTitle: () => '价格缺失或格式无效',
      formatDetail: () => '请填入有效价格',
    });
    const zhWb = openWorkbook(zhXlsx);
    expect(zhWb.readSheets('标红核对表')[0].rows[0].cells.slice(0, 4).map(c => c.value)).toEqual(['行号', '需核对原因', '字段', '说明']);
    const zhClean = await analyzeSimpleFile(buildSimplePassSample('zh-CN'));
    expect(zhClean.status).toBe('pass');
    const zhCsv = new TextDecoder('utf-8').decode(zhClean.fixedCsvBytes!);
    expect(zhCsv).toContain('真丝法式连衣裙');
    expect(zhCsv).toContain('1299.00');
    expect(zhCsv).not.toMatch(/[\u0600-\u06FF]/);
  });

  it('passes cleanly on the clean sample and accepts real .xlsx uploads without format prep', async () => {
    const pass = await analyzeSimpleFile(buildSimplePassSample());
    expect(pass.status).toBe('pass');
    expect(pass.blockingItems).toHaveLength(0);
    expect(pass.fixedCsvBytes).not.toBeNull();
    expect([...pass.fixedCsvBytes!.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);

    // Real .xlsx input built with buildSimpleXlsx
    const xlsxBytes = buildSimpleXlsx('Products', ['Handle', 'Title', 'Variant SKU', 'Variant Price'], [
      { cells: ['oud-soap', 'صابون العود', '00123', '$1,250.00'] },
    ]);
    const fromXlsx = await analyzeSimpleFile({ filename: 'catalog.xlsx', bytes: xlsxBytes });
    expect(fromXlsx.status).toBe('pass');
    expect(fromXlsx.worksheets).toEqual(['Products']);
    expect(fromXlsx.fixedGroups.some(g => g.labelKey === 'sku-leading-zero' && g.token === '00123')).toBe(true);
    expect(new TextDecoder('utf-8').decode(fromXlsx.fixedCsvBytes!)).toContain('1250.00');

    // Legacy binary .xls produces a friendly localized blocker instead of throwing
    const fakeXls = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    const xlsResult = await analyzeSimpleFile({ filename: 'legacy.xls', bytes: fakeXls });
    expect(xlsResult.status).toBe('blocked');
    expect(xlsResult.blockingItems[0]?.titleKey).toBe('legacy-xls');
  });

  it('keeps .json and .txt download controls completely absent from primary default-view SSR render', () => {
    const home = getPage('/');
    expect(isSeoLandingPage(home)).toBe(false);
    if (isSeoLandingPage(home)) return;
    const clientPage = getClientPage(home);
    if ('locale' in clientPage) return;
    const html = renderToString(createElement(SimpleHomeShell, { page: clientPage, faqItems: home.faq }));

    expect(html).toContain('data-simple-home="true"');
    expect(html).toContain('type="file"');
    expect(html).toContain('.xlsx');
    expect(html).not.toMatch(/Export audit JSON|Download audit|Download encoding audit|\.txt\b/i);
    // Collapsed globe language dropdown (single trigger, menu closed on initial render)
    expect(html).toContain('data-testid="p1-lang-trigger"');
    expect(html).not.toContain('data-testid="p1-lang-menu"');
  });
});
