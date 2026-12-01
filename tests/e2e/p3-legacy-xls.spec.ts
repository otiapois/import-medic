import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import Papa from 'papaparse';
import { normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { legacySupplierWorkbook } from '../unit/core/legacy-xls-fixture';
import { test } from './browser';

test('P3 imports a real BIFF8 upload and downloads its exact displayed SKU strings', async ({ page, beginProcessing }, info) => {
  const base = normalizeSiteBase(process.env.VITE_BASE);
  await page.goto(base + '?lang=en');
  beginProcessing();
  await page.locator('.p1-drop input[type="file"]').setInputFiles({
    name: 'supplier-panels.xls',
    mimeType: 'application/vnd.ms-excel',
    buffer: Buffer.from(legacySupplierWorkbook({ mini: false })),
  });
  await expect(page.getByTestId('p1-result')).toHaveAttribute('data-status', 'pass');
  const sheet = page.getByTestId('p1-sheet-select');
  await expect(sheet).toHaveValue('Catalog');
  await expect(page.getByTestId('p3-worksheet-recommended')).toBeVisible();
  await expect(sheet.locator('option')).toHaveText(['说明', 'Catalog']);
  const waiting = page.waitForEvent('download');
  await page.getByTestId('p1-primary-action').click();
  const download = await waiting;
  expect(download.suggestedFilename()).toBe('supplier-panels.fixed.csv');
  const destination = info.outputPath('supplier-panels.fixed.csv');
  await download.saveAs(destination);
  const bytes = await readFile(destination);
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const result = Papa.parse<Record<string, string>>(new TextDecoder('utf-8', { fatal: true }).decode(bytes), {
    header: true, skipEmptyLines: true,
  });
  expect(result.errors).toEqual([]);
  expect(result.data.map(row => ({
    sku: row['Variant SKU'], title: row.Title, price: row['Variant Price'],
  }))).toEqual([
    { sku: '00123', title: 'Gear 齿轮', price: '19.95' },
    { sku: '00124', title: 'Wheel', price: '12.05' },
  ]);
  await page.screenshot({ path: info.outputPath('p3-biff8-review.png') });
});
