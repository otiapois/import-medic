import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import Papa from 'papaparse';
import ar, { copy as arCopy } from '../../src/web/i18n/ar';
import zh from '../../src/web/i18n/zh-CN';
import { canonicalSiteUrl, mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { assertFits, test } from './browser';
import { auditPage } from './m10-accessibility';

const base = normalizeSiteBase(process.env.VITE_BASE);
const origin = new URL(process.env.SITE_URL ?? 'https://importmedic.example');
const path = (route: string) => mountSitePath(route, base);
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const fixture = (name: string) => resolve('fixtures', name);
const button = (scope: Locator, name: string) => scope.getByRole('button', { name, exact: true });

async function switchLocale(page: Page, locale: 'en' | 'ar' | 'zh-CN') {
  await page.locator('footer select').selectOption(locale);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
  await assertFits(page);
}

async function save(page: Page, control: Locator, filename: string, destination?: string) {
  const [download] = await Promise.all([page.waitForEvent('download'), control.press('Enter')]);
  expect(download.suggestedFilename()).toBe(filename);
  expect(await download.failure()).toBeNull();
  if (destination) await download.saveAs(destination);
  return readFile((await download.path())!);
}

function readCsv(bytes: Buffer, bom = true) {
  expect(bytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(bom);
  const parsed = Papa.parse<string[]>(new TextDecoder('utf-8', { fatal: true }).decode(bytes), {
    delimiter: ',', skipEmptyLines: true,
  });
  expect(parsed.errors).toEqual([]);
  return parsed.data;
}

async function screenshot(page: Page, info: TestInfo, variant: string, clipSelector?: string) {
  const folder = process.env.IMPORTMEDIC_A10_SCREENSHOT_DIR;
  if (!folder) return;
  const targets: Record<string, string> = {
    'desktop:sheet-diff-landing': 'desktop-a10-diff-landing.png',
    'mobile:alt-text-audit-landing': 'mobile-a10-alt-landing-390.png',
    'desktop:sheet-diff-demo': 'desktop-a10-sheet-diff.png',
    'desktop:alt-text-audit-demo': 'desktop-a10-alt-text.png',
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

for (const landing of [
  {
    route: '/compare-excel-csv-files', homeLink: 'Compare Excel and CSV files', task: 'sheet-diff',
    cta: 'Compare two sample spreadsheets', panel: 'sheet-diff-panel', status: 'Comparison reports ready.',
  },
  {
    route: '/shopify-bulk-image-alt-text-csv', homeLink: 'Bulk Shopify image alt text', task: 'alt-text-audit',
    cta: 'Review alt text in a sample catalog', panel: 'alt-text-auditor-panel', status: 'Alt-text update and rollback ready.',
  },
] as const) {
  test(`A10 ${landing.task} static landing reaches a verified local demo in two links`, async ({ page }, info) => {
    const scripts: string[] = [];
    page.on('request', request => {
      if (request.resourceType() === 'script') scripts.push(request.url());
    });
    await page.goto(path('/'), { waitUntil: 'networkidle' });
    expect(scripts.filter(url => /SheetDiffPanel|AltTextAuditorPanel|audit-issue-copy|\/(?:ar|zh-CN)-[^/]+\.js$/.test(url))).toEqual([]);
    const link = page.getByRole('link', { name: landing.homeLink, exact: true });
    await expect(link).toHaveAttribute('href', path(landing.route));
    scripts.length = 0;
    await link.press('Enter');
    await page.waitForURL(url => url.pathname === path(landing.route));
    await page.waitForLoadState('networkidle');
    expect(scripts).toEqual([]);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', canonicalSiteUrl(landing.route, base, origin));
    await expect(page.locator('script:not([type="application/ld+json"]), link[rel=modulepreload]')).toHaveCount(0);
    const schemas = await page.locator('script[type="application/ld+json"]').evaluateAll(nodes => nodes.map(node => JSON.parse(node.textContent!)));
    expect(schemas).toEqual([
      expect.objectContaining({ '@type': 'FAQPage', inLanguage: 'en' }),
      expect.objectContaining({ '@type': 'SoftwareApplication', inLanguage: 'en', url: canonicalSiteUrl(landing.route, base, origin) }),
    ]);
    expect(schemas[1]).not.toHaveProperty('aggregateRating');
    expect(schemas[0].mainEntity.map((entry: { name: string }) => entry.name))
      .toEqual(await page.locator('main details summary').allTextContents());
    await assertFits(page);
    await screenshot(page, info, `${landing.task}-landing`);
    await auditPage(page, 'idle');
    const action = page.getByRole('link', { name: landing.cta, exact: true });
    await expect(action).toHaveAttribute('href', path(`/#task=${landing.task}&demo=1`));
    await action.press('Enter');
    const panel = page.getByTestId(landing.panel);
    await expect(panel.getByRole('status')).toHaveText(landing.status);
    if (landing.task === 'sheet-diff') {
      await panel.getByText('Changed cells (1)', { exact: true }).first().press('Enter');
      await expect(panel.getByText('+25%', { exact: true })).toBeVisible();
    }
    await assertFits(page);
    await screenshot(page, info, `${landing.task}-demo`, `[data-testid="${landing.panel}"]`);
    await auditPage(page, 'workbench');
    await switchLocale(page, 'ar');
    await expect(panel.getByRole('status')).toHaveText(ar[landing.status]);
    await auditPage(page, 'workbench');
    await switchLocale(page, 'zh-CN');
    await expect(panel.getByRole('status')).toHaveText(zh[landing.status]);
  });
}

test('A10 spreadsheet comparison retains exact keys and source evidence across locales and exports', async ({ page, beginProcessing }, info) => {
  await page.goto(path('/#task=sheet-diff'));
  const panel = page.getByTestId('sheet-diff-panel');
  await expect(panel.getByRole('heading', { name: 'Spreadsheet Diff' })).toBeVisible();
  beginProcessing();
  const left = fixture('sheet-diff/baseline.csv');
  const right = fixture('sheet-diff/updated.csv');
  await panel.getByLabel('Choose baseline CSV or XLSX').setInputFiles(left);
  await panel.getByLabel('Choose updated CSV or XLSX').setInputFiles(right);
  const keyColumns = panel.getByRole('combobox', { name: 'Key column' });
  await expect(keyColumns).toHaveCount(2);
  for (const keyColumn of await keyColumns.all()) {
    await keyColumn.selectOption('SKU');
  }
  await button(panel, 'Compare spreadsheets').press('Enter');
  const ready = panel.locator('[data-status="ready"]');
  await expect(ready.getByRole('status')).toHaveText('Comparison reports ready.');
  await panel.getByLabel('Filter comparison rows').selectOption('changed');
  await expect(ready.getByText('00123', { exact: true })).toBeVisible();
  await expect(ready.getByText('123', { exact: true })).toBeVisible();
  await ready.getByText('Changed cells (1)', { exact: true }).first().press('Enter');
  await expect(ready.getByText('101', { exact: true })).toBeVisible();

  await switchLocale(page, 'ar');
  await expect(panel.getByText('baseline.csv', { exact: true })).toBeVisible();
  await expect(panel.getByLabel(ar['Filter comparison rows'])).toHaveValue('changed');
  await expect(ready.getByText('101', { exact: true })).toBeVisible();
  const csv = await save(page, button(ready, ar['Download difference CSV']), 'sheet-diff.csv');
  const [, ...cells] = readCsv(csv);
  expect(cells.filter(row => row[0] === 'changed')).toEqual([
    ['changed', '00123', '2', '2', 'Price', '0.00', '1.01', 'true', 'true', '101', '', ''],
    ['changed', '123', '4', '4', 'Price', '-0.10', '0.23', 'true', 'true', '33', '3300', '10'],
  ]);
  expect(cells.map(row => [row[0], row[1]])).toEqual(expect.arrayContaining([
    ['removed', '00456'], ['added', '00789'], ['unchanged', '00888'],
  ]));

  await switchLocale(page, 'zh-CN');
  const reportFile = info.outputPath('sheet-diff.html');
  const html = await save(page, button(ready, zh['Download offline difference report']), 'sheet-diff.html', reportFile);
  expect(html.toString()).toContain("default-src 'none'; script-src 'none'; connect-src 'none'");
  const offline = await page.context().newPage();
  await offline.goto(pathToFileURL(reportFile).href);
  await expect(offline.getByRole('heading', { name: 'Spreadsheet diff' })).toBeVisible();
  await expect(offline.getByRole('cell', { name: '00123', exact: true })).toBeVisible();
  await offline.close();
  const audit = JSON.parse((await save(page, button(ready, zh['Download difference audit']), 'sheet-diff-audit.json')).toString());
  expect(audit.summary).toEqual({ added: 1, removed: 1, changed: 2, unchanged: 1 });
  expect(audit.custody).toEqual({
    inputs: [
      { role: 'baseline', filename: 'baseline.csv', sha256: hash(await readFile(left)) },
      { role: 'updated', filename: 'updated.csv', sha256: hash(await readFile(right)) },
    ],
    outputs: [
      { filename: 'sheet-diff.csv', sha256: hash(csv) },
      { filename: 'sheet-diff.html', sha256: hash(html) },
    ],
  });

  await panel.getByLabel(zh['Choose baseline CSV or XLSX']).setInputFiles(fixture('sheet-diff/duplicate-keys.csv'));
  await expect(ready).toHaveCount(0);
  await expect(button(panel, zh['Compare spreadsheets'])).toBeEnabled();
  await button(panel, zh['Compare spreadsheets']).press('Enter');
  const held = panel.locator('[data-status="blocked"]');
  await expect(held.getByRole('status')).toHaveText(zh['Comparison reports held for review.']);
  await expect(held.getByRole('list', { name: zh.Issues })).toContainText(zh['A key occurs more than once in this sheet.']);
  await switchLocale(page, 'ar');
  await expect(held.getByRole('list', { name: ar.Issues })).toContainText(ar['A key occurs more than once in this sheet.']);
  await expect(button(held, ar['Download difference CSV'])).toHaveCount(0);
  await expect(button(held, ar['Download offline difference report'])).toHaveCount(0);
  const heldAudit = JSON.parse((await save(page, button(held, ar['Download difference audit']), 'sheet-diff-audit.json')).toString());
  expect(heldAudit.custody.outputs).toEqual([]);
  expect(heldAudit.issues).toContainEqual(expect.objectContaining({ code: 'duplicate-key', relatedLines: [2, 4] }));

  await panel.getByLabel(ar['Choose baseline CSV or XLSX']).setInputFiles(fixture('supplier-delta/synthetic-pricebook.xlsx'));
  const worksheet = panel.getByLabel(ar['Visible worksheet']);
  await expect(worksheet).toHaveValue('');
  await button(panel, ar['Compare spreadsheets']).press('Enter');
  await expect(held.getByRole('list', { name: ar.Issues })).toContainText(ar['Select a visible worksheet from the workbook.']);
  await switchLocale(page, 'zh-CN');
  await panel.getByLabel(zh['Visible worksheet']).selectOption('Q3_Prices');
  await expect(held).toHaveCount(0);
  await button(panel, zh['Compare spreadsheets']).press('Enter');
  await expect(ready.getByRole('status')).toHaveText(zh['Comparison reports ready.']);
  const excelAudit = JSON.parse((await save(page, button(ready, zh['Download difference audit']), 'sheet-diff-audit.json')).toString());
  expect(excelAudit.baseline).toMatchObject({ filename: 'synthetic-pricebook.xlsx', worksheet: 'Q3_Prices' });
});

test('A10 Shopify alt-text audit emits a verified update and rollback, then withholds both for duplicate handles', async ({ page, beginProcessing }) => {
  await page.goto(path('/#task=alt-text-audit'));
  const panel = page.getByTestId('alt-text-auditor-panel');
  await expect(panel.getByRole('heading', { name: 'Image Alt Text & Product SEO Audit' })).toBeVisible();
  beginProcessing();
  const source = fixture('seo-alt/shopify-catalog.csv');
  await panel.getByLabel('Choose product CSV').setInputFiles(source);
  await panel.getByLabel('Language for exported alt text').selectOption('ar');
  await button(panel, 'Audit product SEO').press('Enter');
  const ready = panel.locator('[data-status="ready"]');
  await expect(ready.getByRole('status')).toHaveText('Alt-text update and rollback ready.');
  await expect(ready.getByRole('heading', { name: 'Review proposed alt text' })).toBeVisible();
  await switchLocale(page, 'ar');
  await expect(panel.getByLabel(ar['Language for exported alt text'])).toHaveValue('ar');
  await expect(ready.getByRole('status')).toHaveText(ar['Alt-text update and rollback ready.']);
  const imported = await save(page, button(ready, ar['Download alt-text import CSV']), 'alt-text-import.csv');
  await switchLocale(page, 'zh-CN');
  await expect(panel.getByText('shopify-catalog.csv', { exact: true })).toBeVisible();
  const rollback = await save(page, button(ready, zh['Download alt-text rollback CSV']), 'alt-text-rollback.csv');
  const original = await readFile(source);
  const originalBom = original.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]));
  expect(rollback).toEqual(originalBom ? original : Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), original]));
  const inputRows = readCsv(rollback);
  const outputRows = readCsv(imported);
  const column = inputRows[0].indexOf('Image alt text');
  const audit = JSON.parse((await save(page, button(ready, zh['Download product SEO audit']), 'alt-text-audit.json')).toString());
  expect(audit.summary).toMatchObject({ rows: 4, images: 4, proposals: 2, blockers: 0 });
  expect(audit.proposals.map(({ line }: { line: number }) => line)).toEqual([2, 5]);
  expect(audit.proposals[0].en).toContain('Stoneware mug');
  expect(audit.proposals[0].ar).toContain('Stoneware mug');
  expect(audit.proposals[0].ar).toMatch(/\p{Script=Arabic}/u);
  const expected = inputRows.map(row => [...row]);
  for (const proposal of audit.proposals) expected[proposal.line - 1][column] = proposal.ar;
  expect(outputRows).toEqual(expected);
  expect(audit.custody).toEqual({
    inputs: [{ filename: 'shopify-catalog.csv', sha256: hash(original) }],
    outputs: [
      { filename: 'alt-text-import.csv', sha256: hash(imported) },
      { filename: 'alt-text-rollback.csv', sha256: hash(rollback) },
    ],
  });

  await panel.getByLabel(zh['Choose product CSV']).setInputFiles(fixture('seo-alt/shopify-duplicate-handles.csv'));
  await expect(ready).toHaveCount(0);
  await expect(button(panel, zh['Audit product SEO'])).toBeEnabled();
  await button(panel, zh['Audit product SEO']).press('Enter');
  const held = panel.locator('[data-status="blocked"]');
  await expect(held.getByRole('status')).toHaveText(zh['Alt-text update and rollback held for review.']);
  await expect(held.getByRole('list', { name: zh.Issues })).toContainText(zh['This product handle identifies more than one product group.']);
  await switchLocale(page, 'ar');
  await expect(held.getByRole('list', { name: ar.Issues })).toContainText(ar['This product handle identifies more than one product group.']);
  await expect(button(held, ar['Download alt-text import CSV'])).toHaveCount(0);
  await expect(button(held, ar['Download alt-text rollback CSV'])).toHaveCount(0);
  const blocked = JSON.parse((await save(page, button(held, ar['Download product SEO audit']), 'alt-text-audit.json')).toString());
  expect(blocked.issues).toContainEqual(expect.objectContaining({ code: 'duplicate-handle' }));
  expect(blocked.custody.outputs).toEqual([]);
});

for (const tool of [
  {
    id: 'merge-files', panel: 'multi-file-merger-panel', group: 'catalog',
    picker: 'Choose CSV or XLSX files', run: 'Review merge', ready: 'Merged CSV ready.', held: 'Merged CSV held for review.',
    download: 'Download merged CSV', filename: 'merged-files.csv',
    files: [
      { name: 'left.csv', mimeType: 'text/csv', buffer: Buffer.from('SKU,Cost\n00123,1.00\n') },
      { name: 'right.csv', mimeType: 'text/csv', buffer: Buffer.from('SKU,Cost\n00123,2.00\n') },
    ],
    issue: 'Repeated SKU values have different data. Review the source rows before choosing a duplicate policy.',
  },
  {
    id: 'qbo-preflight', panel: 'qbo-preflight-panel', group: 'accounting',
    picker: 'Choose bank or payout CSV', run: 'Run bank preflight', ready: 'Bank-upload CSV ready.', held: 'Bank-upload CSV held for review.',
    download: 'Download bank CSV part {part} ({count} rows)', filename: 'qbo-preflight-001.csv',
    files: [{ name: 'ambiguous.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount\n03/04/2026,Shipping,(125.50)\n') }],
    issue: 'Choose the date order or enter this date as YYYY-MM-DD.',
  },
] as const) {
  test(`A10 keeps A8 ${tool.id} launcher, controls, results and diagnostics trilingual`, async ({ page, beginProcessing }) => {
    await page.goto(path('/?mode=advanced'));
    await switchLocale(page, 'ar');
    const group = page.getByRole('button', { name: arCopy.groupNames[tool.group], exact: true });
    await group.press('Enter');
    await page.getByRole('link', { name: arCopy.auditTasks[tool.id].title, exact: true }).press('Enter');
    const panel = page.getByTestId(tool.panel);
    await expect(panel.getByLabel(ar[tool.picker], { exact: true })).toBeVisible();
    await button(panel, ar[tool.id === 'merge-files' ? 'Try synthetic supplier sheets' : 'Try synthetic bank transactions']).press('Enter');
    const ready = panel.locator('section[data-status="ready"]');
    await expect(ready.getByRole('status')).toHaveText(ar[tool.ready]);
    await switchLocale(page, 'zh-CN');
    await expect(ready.getByRole('status')).toHaveText(zh[tool.ready]);
    beginProcessing();
    const downloadLabel = zh[tool.download].replace('{part}', '1').replace('{count}', '2');
    const bytes = await save(page, button(ready, downloadLabel), tool.filename);
    expect(readCsv(bytes, tool.id === 'merge-files')[0])
      .toEqual(tool.id === 'merge-files' ? ['SKU', 'Name'] : ['Date', 'Description', 'Amount']);
    await panel.getByLabel(zh[tool.picker], { exact: true }).setInputFiles([...tool.files]);
    await expect(button(panel, zh[tool.run])).toBeEnabled();
    await button(panel, zh[tool.run]).press('Enter');
    const held = panel.locator('section[data-status="blocked"]');
    await expect(held.getByRole('status')).toHaveText(zh[tool.held]);
    await expect(held).toContainText(zh[tool.issue]);
    await switchLocale(page, 'ar');
    await expect(held.getByRole('status')).toHaveText(ar[tool.held]);
    await expect(held).toContainText(ar[tool.issue]);
    await switchLocale(page, 'en');
    await expect(held.getByRole('status')).toHaveText(tool.held);
  });
}
