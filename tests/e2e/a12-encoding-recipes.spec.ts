import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import Papa from 'papaparse';
import ar from '../../src/web/i18n/ar';
import zh from '../../src/web/i18n/zh-CN';
import { mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { test } from './browser';

const base = normalizeSiteBase(process.env.VITE_BASE);
const path = (route: string) => mountSitePath(route, base);
const bom = [0xef, 0xbb, 0xbf];
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const targetFiles = ['shopify-products', 'salla-v1', 'zid-v1', 'woocommerce-products'];

async function download(page: Page, label: string, filename: string) {
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: label, exact: true }).click();
  const file = await event;
  expect(file.suggestedFilename()).toBe(filename);
  expect(await file.failure()).toBeNull();
  return readFile((await file.path())!);
}

for (const landing of [
  { guide: '/csv-viewer-and-validator', route: '/csv-utf8-bom-converter', tool: 'encoding-inspector', cta: 'Try the encoding inspector with a sample' },
  { guide: '/supplier-csv-to-salla-zid', route: '/shopify-salla-csv-templates', tool: 'starter-templates', cta: 'Open the starter template demo' },
] as const) {
  test('A12 static guide ' + landing.tool + ' is two links from Home and runs its demo locally', async ({ page, beginProcessing }) => {
    await page.goto(path('/'));
    await page.locator('footer a[href="' + path(landing.guide) + '"]').click();
    const assetRequests: string[] = [];
    page.on('request', request => {
      if (request.resourceType() === 'script') assetRequests.push(request.url());
    });
    await page.locator('a[href="' + path(landing.route) + '"]').click();
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', new RegExp(path(landing.route) + '/?$'));
    await expect(page.locator('script:not([type="application/ld+json"]),link[rel=modulepreload],style,[style]')).toHaveCount(0);
    expect(assetRequests).toEqual([]);
    const policy = (await page.request.get(path(landing.route))).headers()['content-security-policy'];
    expect(policy).toContain("connect-src 'none'");
    expect(policy).toContain("worker-src 'self'");
    const structured = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(structured.map(value => JSON.parse(value)['@type'])).toEqual(['FAQPage', 'SoftwareApplication']);
    expect(structured.join('')).not.toMatch(/aggregateRating|reviewCount/);
    const dataRequests: string[] = [];
    page.on('request', request => {
      if (['fetch', 'xhr'].includes(request.resourceType()) || request.method() !== 'GET' || request.postData() !== null) {
        dataRequests.push(request.url());
      }
    });
    const action = page.getByRole('link', { name: landing.cta });
    const demoPath = path('/#task=' + landing.tool + '&demo=1');
    await expect(action).toHaveAttribute('href', demoPath);
    await Promise.all([
      page.waitForURL(demoPath, { waitUntil: 'load' }),
      action.click(),
    ]);
    beginProcessing();
    if (landing.tool === 'encoding-inspector') {
      await expect(page.getByText('UTF-8 BOM CSV ready.')).toBeVisible();
      await expect(page.getByText('سعودي', { exact: true })).toBeVisible();
      await expect(page.getByText('café', { exact: true })).toBeVisible();
      const csv = await download(page, 'Download UTF-8 BOM CSV', 'transcoded-utf8.csv');
      expect([...csv.subarray(0, 3)]).toEqual(bom);
      expect(Papa.parse(csv.toString('utf8'), { skipEmptyLines: true }).data).toEqual([
        ['SKU', 'Name'], ['00123', 'Ø³Ø¹ÙˆØ¯ÙŠ'], ['00881', 'cafÃ©'],
      ]);
      const audit = JSON.parse((await download(page, 'Download encoding audit', 'encoding-audit.json')).toString('utf8'));
      expect(audit.custody.outputSha256).toBe(sha(csv));
    } else {
      await expect(page.getByText('Starter CSV checked.')).toBeVisible();
      for (const target of targetFiles) {
        await page.getByLabel('Store template').selectOption(target);
        await page.getByRole('button', { name: 'Check starter template' }).click();
        const csv = await download(page, 'Download starter CSV', target + '-starter.csv');
        expect([...csv.subarray(0, 3)]).toEqual(bom);
        expect(Papa.parse<string[]>(csv.toString('utf8'), { skipEmptyLines: true }).data.slice(1).map(row => row.find(value => /^00[0-9]+$/.test(value))))
          .toEqual(['00123', '00881']);
        expect(csv.toString('utf8')).toContain('كوب خزفي');
      }
    }
    expect(dataRequests).toEqual([]);
  });
}

test('A12 existing guide group exposes localized encoding, templates and shell-safe CLI recipe', async ({ page, context }) => {
  const scripts: string[] = [];
  page.on('request', request => {
    if (request.resourceType() === 'script') scripts.push(request.url());
  });
  await page.goto(path('/'));
  expect(scripts.filter(url => /home-client|hydrate-|GuidedTaskHost|ActiveRepairSession|ActiveAccountingSession|EncodingInspectorPanel|StarterTemplatesSlot|CliRecipeSlot|\/(?:ar|zh-CN)-/.test(url))).toEqual([]);
  await page.goto(path('/?mode=advanced'));
  await page.getByRole('button', { name: 'Check Catalogs, Costs & Migration' }).click();
  await page.getByRole('link', { name: 'Inspect CSV Encoding' }).click();
  await expect(page.getByLabel('Source encoding')).toBeVisible();
  await page.getByTestId('locale-switcher-header').getByRole('button', { name: 'العربية' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByLabel(ar['Source encoding'])).toBeVisible();
  await page.evaluate(() => { location.hash = '#task=starter-templates&demo=1'; });
  await expect(page.getByLabel(ar['Store template'])).toBeVisible();
  await expect(page.getByText(ar['Starter CSV checked.'])).toBeVisible();
  await page.getByTestId('locale-switcher-header').getByRole('button', { name: '简体中文' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page.getByLabel(zh['Store template'])).toBeVisible();
  await page.evaluate(() => { location.hash = '#task=cli-recipe&demo=1'; });
  const command = page.getByLabel(zh['CLI command'], { exact: true });
  await expect(command).toHaveValue(/supplier'"'"'s catalog\.csv/);
  await page.getByRole('combobox', { name: zh.Shell, exact: true }).selectOption('powershell');
  await page.getByRole('button', { name: zh['Build CLI recipe'], exact: true }).click();
  await expect(command).toHaveValue(/supplier''s catalog\.csv/);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: zh['Copy CLI recipe'], exact: true }).click();
  await expect(page.getByText(zh['CLI command copied.'])).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await command.inputValue());
  await page.getByLabel(zh['Input path']).fill('input;unsafe.csv');
  await page.getByRole('button', { name: zh['Build CLI recipe'], exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(zh['Check the recipe settings.']);
  await expect(command).toHaveCount(0);
});

test('A12 retains both Studio inputs while hydration and the active session download', async ({ page, beginProcessing }) => {
  let releaseHydration!: () => void;
  let releaseSession!: () => void;
  const holdHydration = new Promise<void>(resolve => { releaseHydration = resolve; });
  const holdSession = new Promise<void>(resolve => { releaseSession = resolve; });
  let requestedHydration = false;
  let requestedSession = false;
  await page.route(/\/studio-client-[^/]+\.js$/, async route => {
    requestedHydration = true;
    await holdHydration;
    await route.continue();
  });
  await page.route(/\/ActivePriceDiffSession-[^/]+\.js$/, async route => {
    requestedSession = true;
    await holdSession;
    await route.continue();
  });
  await page.goto(path('/shopify-price-update-diff'));
  const workbench = page.getByRole('region', { name: 'Shopify Safe Price Update workbench' });
  const inputs = workbench.locator('input[type=file]');
  await expect(inputs).toHaveCount(2);
  await inputs.evaluateAll(elements => {
    Reflect.set(window, 'a12OriginalInputs', elements);
  });
  expect(requestedHydration).toBe(false);
  expect(requestedSession).toBe(false);
  beginProcessing();
  try {
    await workbench.getByLabel('Choose Shopify baseline CSV').setInputFiles({
      name: 'baseline.css-check.csv', mimeType: 'text/csv',
      buffer: Buffer.from('Handle,Title,Option1 Name,Option1 Value,Variant SKU,Variant Price\ntray,Tray,Title,Default Title,00123,20.00\n'),
    });
    await workbench.getByLabel('Choose supplier price sheet').setInputFiles({
      name: 'supplier.csv', mimeType: 'text/csv', buffer: Buffer.from('SKU,Price\n00123,21.00\n'),
    });
    await expect.poll(() => requestedHydration).toBe(true);
    expect(requestedSession).toBe(false);
    releaseHydration();
    await expect.poll(() => requestedSession).toBe(true);
  } finally {
    releaseHydration();
    releaseSession();
  }
  await expect(workbench.getByText('baseline.css-check.csv', { exact: true })).toBeVisible();
  await expect(workbench.getByText('supplier.csv', { exact: true })).toBeVisible();
  await expect(workbench.getByText('Local processing complete.', { exact: true })).toHaveCount(1);
  await expect.poll(() => inputs.evaluateAll(elements => {
    const originals: Element[] = Reflect.get(window, 'a12OriginalInputs');
    return originals.every((element, index) => element === elements[index]);
  })).toBe(true);
});

test('A12 cold platform tabs select immediately and keep the native picker on hydration', async ({ page }) => {
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  let requested = false;
  await page.route(/\/repair-client-[^/]+\.js$/, async route => {
    requested = true;
    await hold;
    await route.continue();
  });
  await page.goto(path('/shopify-csv-fixer'));
  const picker = page.getByLabel('Choose CSV file');
  await picker.evaluate(node => Reflect.set(window, 'a12OriginalRepairInput', node));
  expect(requested).toBe(false);
  const tab = page.getByRole('tab', { name: 'QuickBooks Bank', exact: true });
  try {
    await tab.click();
    await expect.poll(() => requested).toBe(true);
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  } finally {
    release();
  }
  await expect(page.getByText('Import settings', { exact: true })).toBeVisible();
  expect(await picker.evaluate(node => Reflect.get(window, 'a12OriginalRepairInput') === node)).toBe(true);
});

test('A12 first global shortcut works while hydration is still downloading', async ({ page }) => {
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  let requested = false;
  await page.route(/\/home-client-[^/]+\.js$/, async route => {
    requested = true;
    await hold;
    await route.continue();
  });
  await page.goto(path('/'));
  expect(requested).toBe(false);
  try {
    await page.keyboard.press('Shift+Slash');
    await expect.poll(() => requested).toBe(true);
  } finally {
    release();
  }
  const dialog = page.getByTestId('shortcuts-dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('shortcuts-open')).toBeFocused();
});

test('A12 cold repair checkbox keeps its native and hydrated checked state', async ({ page }) => {
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  let requested = false;
  await page.route(/\/repair-client-[^/]+\.js$/, async route => {
    requested = true;
    await hold;
    await route.continue();
  });
  await page.goto(path('/stripe-paypal-csv-fixer'));
  const exclude = page.getByRole('checkbox', { name: 'Exclude PayPal Memo rows' });
  await expect(exclude).not.toBeChecked();
  try {
    await exclude.check();
    await expect.poll(() => requested).toBe(true);
    await expect(exclude).toBeChecked();
  } finally {
    release();
  }
  await page.getByRole('button', { name: 'Try a Broken Sample CSV' }).click();
  await expect(page.getByRole('region', { name: 'Repair results' })).toBeVisible();
  await expect(exclude).toBeChecked();
});
