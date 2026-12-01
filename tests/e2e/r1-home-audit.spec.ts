import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { decodeCsv, parseCsv } from '../../src/core/csv';
import { openWorkbook } from '../../src/core/xlsx';
import { mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { test } from './browser';

const base = normalizeSiteBase(process.env.VITE_BASE);
const home = mountSitePath('/?lang=en', base);
const spreadsheetMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function upload(page: Page, name: string, buffer: Buffer, mimeType = 'text/csv') {
  await page.locator('.p1-drop input[type=file]').setInputFiles({ name, mimeType, buffer });
  const result = page.getByTestId('p1-result');
  await expect(result.locator('.p1-meta').getByText(name, { exact: true })).toBeVisible();
  return result;
}

async function download(page: Page, action: string, name: string) {
  const [artifact] = await Promise.all([page.waitForEvent('download'), page.getByTestId(action).click()]);
  expect(artifact.suggestedFilename()).toBe(name);
  expect(await artifact.failure()).toBeNull();
  return readFile((await artifact.path())!);
}

function csvMatrix(bytes: Uint8Array) {
  const decoded = decodeCsv(bytes);
  expect(decoded.encoding).toBe('utf-8-bom');
  return parseCsv(decoded.text).records.map(record => record.cells);
}

test('R1 bank quoting stays held after correcting another physical row', async ({ page, beginProcessing }) => {
  await page.goto(home, { waitUntil: 'networkidle' });
  const bank = Buffer.from([
    'Date,Amount,Description',
    'bad-date,10.00,Earlier deposit',
    '2026-04-04,4.50,"Open description',
    '2026-04-05,8.00,Independent deposit',
  ].join('\r\n'));
  beginProcessing();
  const result = await upload(page, 'r1-bank.csv', bank);
  expect(await result.getAttribute('data-status')).toBe('blocked');
  await expect(page.getByTestId('p1-format-select')).toHaveValue('quickbooks-bank');
  const issues = page.getByTestId('p1-blocker-row');
  const date = issues.filter({ has: page.getByText('Row 2', { exact: true }) });
  await date.getByRole('textbox').fill('2026-04-03');
  await date.getByTestId('p1-inline-apply').click();
  await expect(date).toHaveCount(0);
  await expect(result.getByRole('heading', { name: /1 row needs a look in your original file/ })).toBeVisible();
  const quote = issues.filter({ has: page.getByText('Row 3', { exact: true }) });
  await expect(quote).toContainText('CSV quoting is malformed');
  await expect(quote).toContainText('row 3 to row 4');
  await expect(quote.getByTestId('p1-inline-skip')).toHaveCount(0);
  await expect(page.getByTestId('p1-download-xlsx')).toHaveCount(0);
  const review = await download(page, 'p1-primary-action', 'r1-bank-review-needed.xlsx');
  const rows = openWorkbook(review).readSheets()[0].rows.map(row => row.cells.map(cell => cell.value));
  expect(rows[1][0]).toBe('3–4');
  expect(rows[1][3]).toContain('row 3 to row 4');
});

test('R1 canonical downloads, exact Shopify edit, and original Excel backup retain source evidence', async ({ page, beginProcessing }) => {
  await page.goto(home, { waitUntil: 'networkidle' });
  beginProcessing();
  const wide = Buffer.from('\ufeffCode;Label\r\n00123;Blue case\r\n', 'utf16le').swap16();
  const first = await upload(page, 'r1-wide.csv', wide);
  await expect(first).toHaveAttribute('data-status', 'pass');
  const csv = await download(page, 'p1-primary-action', 'r1-wide.fixed.csv');
  const xlsx = await download(page, 'p1-download-xlsx', 'r1-wide.fixed.xlsx');
  const expected = [['Code', 'Label'], ['00123', 'Blue case']];
  expect(csvMatrix(csv)).toEqual(expected);
  expect(openWorkbook(xlsx).readSheets()[0].rows.map(row => row.cells.map(cell => cell.value))).toEqual(expected);
  await page.getByTestId('p1-restart-btn').click();

  const modern = Buffer.from('Handle,Title,SKU,Compare-at price,Price\ncup,Cup,00123,29.95,needs review\n');
  const second = await upload(page, 'r1-catalog.csv', modern);
  await expect(second).toHaveAttribute('data-status', 'blocked');
  const blocked = page.getByTestId('p1-blocker-row');
  await expect(blocked.locator('.p1-col-chip')).toHaveText('Price');
  await blocked.getByRole('textbox').fill('22.00');
  await blocked.getByTestId('p1-inline-apply').click();
  await expect(second).toHaveAttribute('data-status', 'pass');
  const [headers, item] = csvMatrix(await download(page, 'p1-primary-action', 'r1-catalog.fixed.csv'));
  expect(item[headers.indexOf('Variant Compare At Price')]).toBe('29.95');
  expect(item[headers.indexOf('Variant Price')]).toBe('22.00');
  await page.getByTestId('p1-restart-btn').click();

  const source = await readFile('fixtures/shopify-price-diff/supplier-formula.xlsx');
  const last = await upload(page, 'supplier-formula.xlsx', source, spreadsheetMime);
  await expect(last).toHaveAttribute('data-status', 'blocked');
  await page.getByTestId('p1-advanced-drawer').getByRole('button', { name: 'Advanced', exact: true }).click();
  await expect(page.getByTestId('p1-adv-rollback')).toContainText('Original unmodified file');
  const backup = await download(page, 'p1-adv-rollback', 'supplier-formula.xlsx');
  expect(backup.equals(source)).toBe(true);
  expect(openWorkbook(backup).readSheets()[0].rows.find(row => row.line === 9)?.cells[1].kind).toBe('formula');
  const audit = JSON.parse((await download(page, 'p1-adv-audit', 'supplier-formula-audit.json')).toString('utf8'));
  expect(audit.issues).toContainEqual(expect.objectContaining({ row: 9, column: 'New Price', code: 'xlsx-formula-cell' }));
});

interface AnalysisObservation {
  frames: number;
  finished: boolean;
}

test('R1 native worker leaves browser frames running during a 30,000-row analysis', async ({ page, beginProcessing }, info) => {
  await page.addInitScript(() => {
    const observations: AnalysisObservation[] = [];
    (window as Window & { r1Analysis?: AnalysisObservation[] }).r1Analysis = observations;
    const post = Worker.prototype.postMessage as (message: unknown, options?: StructuredSerializeOptions | Transferable[]) => void;
    Worker.prototype.postMessage = function (message: unknown, options?: StructuredSerializeOptions | Transferable[]) {
      const payload = message as { id?: number; request?: { type?: string } };
      if (payload.request?.type === 'simple-check') {
        const observed: AnalysisObservation = { frames: 0, finished: false };
        observations.push(observed);
        const markFinished = ({ data }: MessageEvent<{ id?: number; value?: unknown; error?: unknown }>) => {
          if (data.id !== payload.id || (!('value' in data) && !('error' in data))) return;
          observed.finished = true;
          this.removeEventListener('message', markFinished);
        };
        this.addEventListener('message', markFinished);
        const frame = () => {
          if (observed.finished) return;
          observed.frames += 1;
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      }
      post.call(this, message, options);
    };
  });
  await page.goto(home, { waitUntil: 'networkidle' });
  const products = Array.from({ length: 30_000 }, (_, i) =>
    [String(i + 1).padStart(6, '0'), 'Product ' + (i + 1), '15.90', '10.00'].join(','));
  const bytes = Buffer.from(['SKU,Name,Regular price,Sale price', ...products].join('\n'));
  beginProcessing();
  const workerStarted = page.waitForEvent('worker');
  const ready = await upload(page, 'r1-inventory.csv', bytes);
  const worker = await workerStarted;
  expect(new URL(worker.url()).origin).toBe(new URL(page.url()).origin);
  await expect(ready).toHaveAttribute('data-status', 'pass');
  const observed = await page.evaluate(() => (window as Window & { r1Analysis?: AnalysisObservation[] }).r1Analysis);
  expect(observed).toHaveLength(1);
  expect(observed![0].finished).toBe(true);
  expect(observed![0].frames).toBeGreaterThanOrEqual(2);
  info.annotations.push({ type: 'r1-native-analysis', description: JSON.stringify({ rows: products.length, frames: observed![0].frames }) });
  const fixed = csvMatrix(await download(page, 'p1-primary-action', 'r1-inventory.fixed.csv'));
  expect(fixed).toHaveLength(30_001);
  expect(fixed[1]).toEqual(['000001', 'Product 1', '15.90', '10.00']);
  expect(fixed.at(-1)).toEqual(['030000', 'Product 30000', '15.90', '10.00']);
  const stopped = new Promise<void>(resolve => worker.once('close', () => resolve()));
  await page.getByTestId('p1-restart-btn').click();
  await stopped;
  await expect(page.getByTestId('p1-result')).toHaveCount(0);
});
