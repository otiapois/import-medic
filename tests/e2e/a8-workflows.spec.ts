import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect } from '@playwright/test';
import type { Locator, Page, TestInfo } from '@playwright/test';
import Papa from 'papaparse';
import { canonicalSiteUrl, mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { assertFits, test } from './browser';
import { auditPage } from './m10-accessibility';

const base = normalizeSiteBase(process.env.VITE_BASE);
const origin = new URL(process.env.SITE_URL ?? 'https://importmedic.example');
const path = (route: string) => mountSitePath(route, base);
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const csv = (name: string, data: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(data) });
const button = (region: Locator | Page, name: string) => region.getByRole('button', { name, exact: true });

async function saveBytes(page: Page, control: Locator, filename: string) {
  const pending = page.waitForEvent('download');
  await control.press('Enter');
  const download = await pending;
  expect(download.suggestedFilename()).toBe(filename);
  expect(await download.failure()).toBeNull();
  return readFile((await download.path())!);
}

function parse(bytes: Buffer) {
  const result = Papa.parse<string[]>(new TextDecoder('utf-8', { fatal: true }).decode(bytes), { skipEmptyLines: true });
  expect(result.errors).toEqual([]);
  return result.data;
}

async function screenshot(page: Page, info: TestInfo, variant: string, clipSelector?: string) {
  const folder = process.env.IMPORTMEDIC_A8_SCREENSHOT_DIR;
  if (!folder) return;
  const targets: Record<string, string> = {
    'desktop:qbo-preflight-landing': 'desktop-a8-qbo-landing.png',
    'desktop:merge-files-demo': 'desktop-a8-merge-qbo-workbench.png',
    'mobile:merge-files-landing': 'mobile-a8-merge-390.png',
  };
  const filename = targets[`${info.project.name}:${variant}`];
  if (!filename) return;
  await mkdir(folder, { recursive: true });
  await page.evaluate(async () => {
    await document.fonts.ready;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  let clip: { x: number; y: number; width: number; height: number } | undefined;
  if (clipSelector) {
    const metrics = await page.locator(clipSelector).evaluate(el => {
      const rect = el.getBoundingClientRect();
      return {
        bottom: Math.ceil(rect.bottom + window.scrollY + 12),
        docHeight: document.documentElement.scrollHeight,
        viewportWidth: window.innerWidth,
      };
    });
    clip = {
      x: 0,
      y: 0,
      width: metrics.viewportWidth,
      height: Math.min(metrics.docHeight, Math.max(900, metrics.bottom)),
    };
  }
  await page.screenshot({
    animations: 'disabled',
    fullPage: true,
    ...(clip ? { clip } : {}),
    path: resolve(folder, filename),
  });
}

for (const workflow of [
  {
    route: '/merge-excel-csv-files', title: 'Merge Excel and CSV files',
    task: 'merge-files', panel: 'Multi-File Merger', cta: 'Try the multi-file merger with sample files',
    review: 'Merge review', status: 'Merged CSV ready.',
  },
  {
    route: '/import-csv-to-qbo', title: 'Import CSV to QuickBooks Online', task: 'qbo-preflight',
    panel: 'QuickBooks Online Bank Preflight', cta: 'Try QuickBooks bank preflight with a sample',
    review: 'Bank preflight review', status: 'Bank-upload CSV ready.',
  },
]) {
  test(`A8 ${workflow.task} landing is entry-free and its native CTA runs a real synthetic review`, async ({ page }, info) => {
    const scripts: string[] = [];
    const dataRequests: string[] = [];
    page.on('request', request => {
      if (request.resourceType() === 'script') scripts.push(request.url());
      if (request.method() !== 'GET' || request.postData() !== null || ['xhr', 'fetch'].includes(request.resourceType())) {
        dataRequests.push(request.url());
      }
    });
    await page.goto(path('/'), { waitUntil: 'networkidle' });
    expect(scripts.filter(url => /MultiFileMergerPanel|QboPreflightPanel|SupplierPresetSlot|multi-file-merger|qbo-preflight|preset-codec/i.test(url))).toEqual([]);
    const guide = page.getByRole('link', { name: workflow.title, exact: true });
    await expect(guide).toHaveAttribute('href', path(workflow.route));
    scripts.length = 0;
    const response = page.waitForResponse(candidate => candidate.request().isNavigationRequest() &&
      new URL(candidate.url()).pathname === path(workflow.route));
    await guide.press('Enter');
    expect((await response).status()).toBe(200);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('head link[rel=canonical]')).toHaveAttribute('href', canonicalSiteUrl(workflow.route, base, origin));
    await expect(page.locator('meta[name=robots], script[src], script[type=module], link[rel=modulepreload], #page-data')).toHaveCount(0);
    await expect(page.locator('head script[type="application/ld+json"]')).toHaveCount(2);
    const schemas = await page.locator('head script[type="application/ld+json"]').evaluateAll(nodes => nodes.map(node => JSON.parse(node.textContent!)));
    expect(schemas).toEqual([
      expect.objectContaining({ '@type': 'FAQPage', inLanguage: 'en' }),
      expect.objectContaining({ '@type': 'SoftwareApplication', inLanguage: 'en', url: canonicalSiteUrl(workflow.route, base, origin) }),
    ]);
    expect(schemas[0].mainEntity.map((entry: { name: string }) => entry.name))
      .toEqual(await page.locator('main details summary').allTextContents());
    expect(schemas[1]).not.toHaveProperty('aggregateRating');
    expect(scripts).toEqual([]);
    await assertFits(page);
    await screenshot(page, info, workflow.task + '-landing');
    await auditPage(page, 'idle');

    const cta = page.getByRole('link', { name: workflow.cta, exact: true });
    const target = path(`/#task=${workflow.task}&demo=1`);
    await expect(cta).toHaveAttribute('href', target);
    await cta.press('Enter');
    await expect(page).toHaveURL(new RegExp(`#task=${workflow.task}&demo=1$`));
    const active = page.getByRole('region', { name: workflow.panel, exact: true });
    await expect(active.getByRole('group', { name: 'Files and examples for this task' })).toBeFocused();
    await expect(active.getByRole('region', { name: workflow.review }).getByRole('status')).toHaveText(workflow.status);
    expect(dataRequests).toEqual([]);
    await assertFits(page);
    await screenshot(page, info, workflow.task + '-demo', `[data-testid="${workflow.task === 'merge-files' ? 'multi-file-merger-panel' : 'qbo-preflight-panel'}"]`);
    await auditPage(page, 'workbench');
  });
}

test('A8 merge selects a visible XLSX sheet, holds duplicate conflicts, then exports exact CSV and custody', async ({ page, beginProcessing }) => {
  await page.goto(path('/?mode=advanced'));
  const guide = page.getByRole('region', { name: 'What do you need to do?' });
  await button(guide, 'Check Catalogs, Costs & Migration').press('Enter');
  await guide.locator('a[href$="#task=merge-files"]').press('Enter');
  const panel = page.getByRole('region', { name: 'Multi-File Merger', exact: true });
  await expect(panel).toBeVisible();
  beginProcessing();
  const filename = 'synthetic-pricebook.xlsx';
  const workbook = await readFile(resolve('fixtures/supplier-delta', filename));
  const incoming = csv('supplier-latest.csv', 'Item Code,Cost,Annotation\r\n00123,99.00,catalog\r\n00001,9.00,other\r\n');
  await panel.getByLabel('Choose CSV or XLSX files', { exact: true }).setInputFiles([
    { name: filename, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: workbook },
    incoming,
  ]);
  const worksheet = panel.getByRole('combobox', { name: 'Worksheet for file 1', exact: true });
  await expect(worksheet).toHaveValue('');
  await expect(worksheet.locator('option')).toHaveText(['Choose a visible worksheet', 'Instructions', 'Q4_Prices', 'Q3_Prices']);
  await worksheet.selectOption('Q3_Prices');
  await panel.getByRole('combobox', { name: 'Header alignment', exact: true }).selectOption('intersection');
  const run = button(panel, 'Review merge');
  await run.press('Enter');
  const review = panel.getByRole('region', { name: 'Merge review' });
  await expect(review.getByRole('status')).toHaveText('Merged CSV held for review.');
  await expect(review.getByText(/File 1, line 2 · SKU · Repeated SKU values/)).toBeVisible();
  await expect(button(review, 'Download merged CSV')).toHaveCount(0);
  await review.getByText('Review repeated SKUs (1)', { exact: true }).press('Enter');
  await expect(review.getByText(/00123: file 1, line 2; file 2, line 2/)).toBeVisible();
  await panel.getByRole('combobox', { name: 'Duplicate SKU policy', exact: true }).selectOption('keep-last');
  await expect(review).toHaveCount(0);
  await panel.getByRole('checkbox', { name: 'Include the _source_file column' }).check();
  await run.press('Enter');
  await expect(review.getByRole('status')).toHaveText('Merged CSV ready.');
  await expect(review.getByText('6 input rows · 5 output rows · 1 duplicate rows')).toBeVisible();
  await expect(review.getByRole('list', { name: 'Columns omitted by intersection' })).toContainText('Inventory');
  const bytes = await saveBytes(page, button(review, 'Download merged CSV'), 'merged-files.csv');
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(parse(bytes)).toEqual([
    ['SKU', 'Cost', '_source_file'],
    ['00123', '99.00', incoming.name],
    ['0045-BLK', '12.20', filename],
    ['KEPT', '1.005', filename],
    ['OLD-ONLY', '8.00', filename],
    ['00001', '9.00', incoming.name],
  ]);
  const audit = JSON.parse((await saveBytes(page, button(review, 'Download merge audit and file fingerprints'), 'merge-files-audit.json')).toString());
  expect(audit.counts).toMatchObject({ inputRows: 6, outputRows: 5, duplicateRows: 1 });
  expect(audit.custody.inputs).toEqual([
    expect.objectContaining({ filename, worksheet: 'Q3_Prices', sha256: sha256(workbook) }),
    expect.objectContaining({ filename: incoming.name, sha256: sha256(incoming.buffer) }),
  ]);
  expect(audit.custody.outputs).toEqual([expect.objectContaining({ filename: 'merged-files.csv', sha256: sha256(bytes) })]);
  const custody = (await saveBytes(page, button(review, 'Download merge custody manifest'), 'custody-manifest.json')).toString();
  expect(custody).toContain(sha256(workbook));
  expect(custody).toContain(sha256(bytes));
  await expect(review.getByRole('link', { name: 'Check a merged catalog in Salla / Zid preflight' }))
    .toHaveAttribute('href', path('/shopify-price-update-diff#task=salla-zid'));
  await assertFits(page);

  const longSku = '00123' + 'L'.repeat(260);
  await panel.getByRole('combobox', { name: 'Duplicate SKU policy', exact: true }).selectOption('flag-conflict');
  await panel.getByLabel('Choose CSV or XLSX files', { exact: true }).setInputFiles([
    csv('left.csv', `SKU,Cost\n${longSku},1.00\n`),
    csv('right.csv', `SKU,Cost\n${longSku},2.00\n`),
  ]);
  await expect(run).toBeEnabled();
  await run.press('Enter');
  await review.getByText('Review repeated SKUs (1)', { exact: true }).press('Enter');
  await expect(review.locator('bdi').filter({ hasText: longSku })).toHaveText(longSku);
  await assertFits(page);
});

test('A8 QuickBooks holds ambiguous dates and duplicate rows, then downloads both native bank layouts', async ({ page, beginProcessing }) => {
  await page.goto(path('/?mode=advanced'));
  const guide = page.getByRole('region', { name: 'What do you need to do?' });
  await button(guide, 'Fix Accounting, Tax & Returns').press('Enter');
  await guide.locator('a[href$="#task=qbo-preflight"]').press('Enter');
  const panel = page.getByRole('region', { name: 'QuickBooks Online Bank Preflight', exact: true });
  await expect(panel).toBeVisible();
  beginProcessing();
  const picker = panel.getByLabel('Choose bank or payout CSV', { exact: true });
  const run = button(panel, 'Run bank preflight');
  const review = panel.getByRole('region', { name: 'Bank preflight review' });
  const hold = async () => {
    await expect(run).toBeEnabled();
    await run.press('Enter');
    await expect(review.getByRole('status')).toHaveText('Bank-upload CSV held for review.');
    await expect(review.getByRole('button', { name: /Download bank CSV part/ })).toHaveCount(0);
  };
  const before = 'Date,Description,Amount\n03/04/2026,Shipping,(125.50)\n';
  await picker.setInputFiles(csv('ambiguous.csv', before));
  await hold();
  await expect(review.getByText(/Line 2 · Date · Choose the date order/i)).toBeVisible();
  await panel.getByRole('combobox', { name: 'Source date order' }).selectOption('DMY');
  await expect(review).toHaveCount(0);
  await picker.setInputFiles(csv('duplicate.csv', before + '03/04/2026,Shipping,(125.50)\n'));
  await hold();
  await expect(review.getByText(/matches source line.*Review duplicate group/i).first()).toBeVisible();
  await picker.setInputFiles(csv('journal.csv', 'Journal No,Date,Account Name,Debits,Credits\n17,03/04/2026,Test,10,\n'));
  await hold();
  await expect(review.getByText(/identifies a journal entry file/)).toBeVisible();
  const clean = csv('checked-bank.csv', before + '15/04/2026,Shop payout,$250.00\n');
  await picker.setInputFiles(clean);
  await expect(run).toBeEnabled();
  await run.press('Enter');
  await expect(review.getByRole('status')).toHaveText('Bank-upload CSV ready.');
  let part = await saveBytes(page, button(review, 'Download bank CSV part 1 (2 rows)'), 'qbo-preflight-001.csv');
  expect(parse(part)).toEqual([
    ['Date', 'Description', 'Amount'], ['03/04/2026', 'Shipping', '-125.50'], ['15/04/2026', 'Shop payout', '250.00'],
  ]);
  const downloaded: string[] = [];
  page.on('download', file => downloaded.push(file.suggestedFilename()));
  await page.evaluate(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    const release = new Promise<void>(resolve =>
      document.addEventListener('a8-release-audit', () => resolve(), { once: true }));
    Object.defineProperty(crypto.subtle, 'digest', {
      async value(...args: Parameters<SubtleCrypto['digest']>) {
        document.body.dataset.auditPending = '1';
        await release;
        return digest(...args);
      },
    });
  });
  await button(review, 'Download bank preflight audit').press('Enter');
  await expect(page.locator('body')).toHaveAttribute('data-audit-pending', '1');
  await panel.getByRole('combobox', { name: 'Bank CSV layout' }).selectOption('4col');
  await expect(review).toHaveCount(0);
  await page.evaluate(() => document.dispatchEvent(new Event('a8-release-audit')));
  await run.press('Enter');
  part = await saveBytes(page, button(review, 'Download bank CSV part 1 (2 rows)'), 'qbo-preflight-001.csv');
  expect(parse(part)).toEqual([
    ['Date', 'Description', 'Credit', 'Debit'], ['03/04/2026', 'Shipping', '125.50', ''], ['15/04/2026', 'Shop payout', '', '250.00'],
  ]);
  const audit = JSON.parse((await saveBytes(page, button(review, 'Download bank preflight audit'), 'qbo-preflight-audit.json')).toString());
  expect(audit.custody).toMatchObject({ source: { sha256: sha256(clean.buffer) }, outputs: [{ sha256: sha256(part) }] });
  expect(downloaded).toEqual(['qbo-preflight-001.csv', 'qbo-preflight-audit.json']);
  await assertFits(page);
});

test('A8 supplier presets persist settings, match reordered columns and require explicit import replacement', async ({ page, beginProcessing }) => {
  await page.goto(path('/shopify-price-update-diff#task=supplier-mapper'));
  const mapper = page.getByRole('region', { name: 'Supplier CSV mapper', exact: true });
  await expect(mapper).toBeVisible();
  const picker = mapper.getByLabel('Supplier CSV or XLSX', { exact: true });
  const results = mapper.getByRole('region', { name: 'Supplier mapping results', exact: true });
  const open = async () => {
    await mapper.getByText('Supplier mapping presets', { exact: true }).press('Enter');
    return mapper.getByRole('group', { name: 'Saved presets', exact: true });
  };
  const input = csv('supplier.csv', 'Item Code,Product Title,Cost,Custom Note\n00019,Sensitive Row Name,8.25,private description\n');
  await picker.setInputFiles(input);
  const build = button(mapper, 'Build supplier CSV');
  await expect(build).toBeEnabled();
  await build.press('Enter');
  await mapper.getByLabel('Exchange rate (retail per cost unit)', { exact: true }).fill('0.52');
  await mapper.getByLabel('Price multiplier', { exact: true }).fill('2');
  await mapper.getByRole('combobox', { name: 'Column 4: Custom Note', exact: true }).selectOption('ignore');
  await build.press('Enter');
  await expect(results.getByRole('status')).toHaveText('1 supplier rows checked. CSV ready.');
  let presets = await open();
  await presets.getByLabel('Preset name', { exact: true }).fill('Factory test');
  await button(presets, 'Save new preset').press('Enter');
  await expect(presets.getByRole('status')).toHaveText('Preset saved on this browser.');
  const preset = await saveBytes(page, button(presets, 'Export preset JSON'), 'supplier-preset.json');
  expect(JSON.parse(preset.toString())).toMatchObject({
    version: 'importmedic-supplier-preset-v1', name: 'Factory test', target: 'salla-v1',
    pricing: { fxRate: '0.52' }, mappings: expect.arrayContaining([
      { header: 'Item Code', field: 'sku' }, { header: 'Custom Note', field: 'ignore' },
    ]),
  });
  expect(preset.toString()).not.toMatch(/Sensitive Row Name|private description|00019|supplier\.csv/);
  const stored = await page.evaluate(() => localStorage.getItem('importmedic-supplier-presets-v1'));
  expect(stored).toContain('Factory test');
  expect(stored).not.toMatch(/Sensitive Row Name|private description|00019|supplier\.csv/);

  await page.reload();
  await expect(mapper).toBeVisible();
  beginProcessing();
  presets = await open();
  const choose = presets.getByRole('combobox', { name: 'Saved supplier preset', exact: true });
  await choose.selectOption('Factory test');
  await picker.setInputFiles(csv('changed-order.csv', 'Custom Note,Cost,Item Code,Product Title\nsecret,8.25,00029,Second Tray\n'));
  const apply = button(presets, 'Apply preset');
  await expect(apply).toBeEnabled();
  await apply.press('Enter');
  await expect(presets.getByRole('status')).toHaveText('Preset applied. Review the current supplier CSV results.');
  const mapped = await saveBytes(page, button(results, 'Download mapped CSV'), 'salla-v1-supplier-map.csv');
  expect(parse(mapped)).toEqual([['Product Name', 'Price', 'SKU', 'Currency'], ['Second Tray', '8.58', '00029', 'SAR']]);
  await mapper.getByLabel('Price multiplier', { exact: true }).fill('3');
  await build.press('Enter');
  await button(presets, 'Replace preset').press('Enter');
  await expect(presets.getByRole('status')).toHaveText('Saved preset replaced.');

  await picker.setInputFiles(csv('different.csv', 'Different Code,Cost,Product Title,Custom Note\n00030,5,Tray,private\n'));
  await expect(apply).toBeEnabled();
  await apply.press('Enter');
  await expect(presets.getByRole('alert')).toHaveText(/Item Code.*missing/);
  await expect(results).toHaveCount(0);
  await picker.setInputFiles(csv('ambiguous-header.csv', 'Item Code,Cost,Item Code,Product Title,Custom Note\n00040,5,00041,Tray,private\n'));
  await expect(apply).toBeEnabled();
  await apply.press('Enter');
  await expect(presets.getByRole('alert')).toHaveText(/Item Code.*ambiguous/);
  await expect(results).toHaveCount(0);

  const importPicker = presets.getByLabel('Import preset JSON', { exact: true });
  const file = { name: 'factory.json', mimeType: 'application/json', buffer: preset };
  await importPicker.setInputFiles(file);
  const replace = button(presets, 'Replace saved preset with imported JSON');
  await expect(replace).toBeVisible();
  const unchanged = await saveBytes(page, button(presets, 'Export preset JSON'), 'supplier-preset.json');
  expect(JSON.parse(unchanged.toString()).pricing.rule.multiplier).toBe('3');
  await replace.press('Enter');
  await expect(presets.getByRole('status')).toHaveText('Saved preset replaced with imported JSON.');
  await button(presets, 'Delete preset').press('Enter');
  await expect(choose.locator('option')).toHaveCount(1);
  await importPicker.setInputFiles(file);
  await expect(presets.getByRole('status')).toHaveText('Preset JSON imported. Select Apply preset to use it.');
  await expect(choose).toHaveValue('Factory test');
  await assertFits(page);
  await auditPage(page, 'workbench');
});

test('A8 blocked browser storage is reported without throwing or changing supplier processing', async ({ page, beginProcessing }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Storage denied', 'SecurityError'); } });
  });
  await page.goto(path('/shopify-price-update-diff#task=supplier-mapper'));
  const mapper = page.getByRole('region', { name: 'Supplier CSV mapper', exact: true });
  await expect(mapper).toBeVisible();
  beginProcessing();
  await mapper.getByText('Supplier mapping presets', { exact: true }).press('Enter');
  const presets = mapper.getByRole('group', { name: 'Saved presets', exact: true });
  await expect(presets.getByRole('alert')).toHaveText('Saved presets are unavailable in this browser.');
  await button(mapper, 'Try the 1688-to-Salla demo').press('Enter');
  await expect(mapper.getByRole('region', { name: 'Supplier mapping results', exact: true }).getByRole('status'))
    .toHaveText('10 supplier rows checked. CSV ready.');
  await presets.getByLabel('Preset name').fill('Storage denied test');
  await button(presets, 'Save new preset').press('Enter');
  await expect(presets.getByText('The browser could not save the preset change.')).toBeVisible();
});
