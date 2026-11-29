import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect } from '@playwright/test';
import type { Page, Response } from '@playwright/test';
import Papa from 'papaparse';
import { canonicalSiteUrl, mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { assertFits, downloadCsv, test } from './browser';

const base = normalizeSiteBase(process.env.VITE_BASE);
const origin = new URL(process.env.SITE_URL ?? 'https://importmedic.example');
const viewerPath = '/csv-viewer-and-validator';
const supplierPath = '/supplier-csv-to-salla-zid';
const arabicPath = '/ar' + supplierPath;
const studio = '/shopify-price-update-diff';
const mapperTarget = mountSitePath(studio + '#task=supplier-mapper', base);
const viewerTarget = mountSitePath('/#task=repair&demo=leading-zero', base);
const downloadButton = 'Download mapped CSV';

function follow(page: Page, name: string, path: string, href = mountSitePath(path, base)) {
  const link = page.getByRole('link', { name, exact: true });
  return expect(link).toHaveAttribute('href', href).then(() => Promise.all([
    page.waitForResponse(response => response.request().isNavigationRequest() && new URL(response.url()).pathname === mountSitePath(path, base)),
    link.press('Enter'),
  ])).then(([response]) => response);
}

async function assertLanding(page: Page, response: Response, path: string, locale: 'en' | 'ar', heading: string) {
  expect(response.status()).toBe(200);
  expect(response.headers()['content-security-policy'].split('; ')).toContain("connect-src 'none'");
  const raw = await page.evaluate(html => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return {
      lang: doc.documentElement.lang,
      dir: doc.documentElement.dir,
      title: doc.title,
      heading: doc.querySelector('h1')?.textContent,
      description: doc.querySelector('meta[name=description]')?.getAttribute('content'),
      summary: doc.querySelector('main > p')?.textContent,
      canonicals: [...doc.querySelectorAll('link[rel=canonical]')].map(link => link.getAttribute('href')),
      alternates: [...doc.querySelectorAll('link[rel=alternate]')].map(link => [link.getAttribute('hreflang'), link.getAttribute('href')]),
      robots: doc.querySelector('meta[name=robots]')?.getAttribute('content'),
      localPolicy: doc.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content'),
      assets: doc.querySelectorAll('script[src], script[type=module], link[rel=modulepreload], #page-data').length,
      stylesheets: [...doc.querySelectorAll('link[rel=stylesheet]')].map(link => link.getAttribute('href')),
      faq: [...doc.querySelectorAll('main details')].map(details => ({
        '@type': 'Question',
        name: details.querySelector('summary')?.textContent,
        acceptedAnswer: { '@type': 'Answer', text: details.querySelector('p')?.textContent },
      })),
      schemas: [...doc.querySelectorAll('script[type="application/ld+json"]')].map(script => JSON.parse(script.textContent!)),
    };
  }, await response.text());
  const canonical = canonicalSiteUrl(path, base, origin);
  const alternates = path === viewerPath ? [] : ([
    ['en', supplierPath], ['ar', arabicPath], ['x-default', supplierPath],
  ] as const).map(([language, alternate]) => [language, canonicalSiteUrl(alternate, base, origin)]);
  expect(raw).toMatchObject({
    lang: locale, dir: locale === 'en' ? 'ltr' : 'rtl', title: heading + ' | ImportMedic', heading,
    canonicals: [canonical], alternates, robots: undefined, assets: 0,
  });
  expect(raw.stylesheets.length).toBeGreaterThan(0);
  for (const href of raw.stylesheets) expect(href).toMatch(new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 'assets/[\\w.-]+\\.css$'));
  expect(raw.description).toBeTruthy();
  expect(raw.summary).toBe(raw.description);
  expect(raw.faq.length).toBeGreaterThan(0);
  expect(raw.schemas).toEqual([
    { '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: locale, mainEntity: raw.faq },
    {
      '@context': 'https://schema.org', '@type': 'SoftwareApplication', inLanguage: locale, name: 'ImportMedic',
      description: raw.description, url: canonical, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Any',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
  ]);
  if (base !== '/') expect(raw.localPolicy?.split('; ')).toContain("connect-src 'none'");
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
  await assertFits(page);
}

async function mappedFile(page: Page, filename: string) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: downloadButton, exact: true }).press('Enter');
  const download = await pending;
  expect(download.suggestedFilename()).toBe(filename);
  expect(await download.failure()).toBeNull();
  const bytes = await readFile((await download.path())!);
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const csv = Papa.parse<Record<string, string>>(new TextDecoder('utf-8', { fatal: true }).decode(bytes), { header: true, skipEmptyLines: true });
  expect(csv.errors).toEqual([]);
  return csv.data;
}

test('A4 viewer is prerendered and runs the Windows-1252 and leading-zero check in Repair', async ({ page, beginProcessing }) => {
  await page.goto(base);
  if (base !== '/') {
    const missing = await page.request.get(base + 'a4-missing');
    expect(missing.status()).toBe(404);
    expect(missing.headers()['content-security-policy'].split('; ')).toContain("connect-src 'none'");
    expect(await missing.text()).toContain(`<a href="${base}">Back to ImportMedic</a>`);
    expect(await missing.text()).toContain('content="noindex,follow"');
  }
  const landing = await follow(page, 'CSV viewer and validator', viewerPath);
  await assertLanding(page, landing, viewerPath, 'en', 'CSV viewer and validator');
  const dataRequests: string[] = [];
  page.on('request', request => {
    if (['fetch', 'xhr'].includes(request.resourceType()) || request.method() !== 'GET' || request.postData() !== null) {
      dataRequests.push(request.url());
    }
  });
  await follow(page, 'Check the leading-zero and encoding sample', '/', viewerTarget);
  expect(new URL(page.url()).hash).toBe('#task=repair&demo=leading-zero');
  await page.waitForLoadState('load');
  beginProcessing();
  await expect(page.getByRole('group', { name: 'Files and examples for this task', exact: true })).toBeFocused();
  const result = page.getByRole('region', { name: 'Repair results', exact: true });
  await expect(result.getByText('synthetic-leading-zero-windows-1252.csv', { exact: true })).toBeVisible();
  await expect(result.getByText('Windows-1252 / CRLF', { exact: true })).toBeVisible();
  await expect(result.getByTestId('auto-fixed-count')).toHaveText(/^[1-9]\d*$/);
  await result.getByRole('tab', { name: 'Before / After Table', exact: true }).press('Enter');
  for (const name of ['Original CSV', 'Repaired CSV']) {
    const table = result.getByRole('table', { name, exact: true });
    await expect(table.getByRole('cell', { name: '00123', exact: true })).toBeVisible();
    await expect(table.getByRole('cell', { name: 'Café Tray', exact: true })).toBeVisible();
  }
  const rows = await downloadCsv(page, 'synthetic-leading-zero-windows-1252', 'LF');
  expect(rows[1]).toEqual(['cafe-tray', 'Café Tray', '00123', '24.00']);
  expect(dataRequests).toEqual([]);
});

test('A4 bilingual supplier pages stay asset-free and the activated mapper downloads the real demo', async ({ page, beginProcessing }, info) => {
  const scriptRequests: string[] = [];
  page.on('request', request => {
    if (request.resourceType() === 'script') scriptRequests.push(new URL(request.url()).pathname);
  });
  const manifest = JSON.parse(await readFile('dist/.vite/manifest.json', 'utf8')) as Record<string, { file: string; imports?: string[] }>;
  const mapperAsset = manifest['src/web/workbench/SupplierMapperPanel.tsx'].file;
  const engineAsset = manifest['src/core/supplier-mapper/engine.ts'].file;
  const startupPaths = Object.entries(manifest).filter(([key]) => /papaparse|core\/xlsx|supplier-mapper/.test(key))
    .map(([, entry]) => mountSitePath('/' + entry.file, base).replace(/\/$/, ''));
  const parserAndEngine = () => scriptRequests.filter(path => startupPaths.includes(path));
  await page.goto(base);
  await page.waitForLoadState('networkidle');
  expect(parserAndEngine()).toEqual([]);
  expect(scriptRequests).not.toContain(base + mapperAsset);
  scriptRequests.length = 0;
  const english = await follow(page, 'Supplier CSV mapping guide', supplierPath);
  await assertLanding(page, english, supplierPath, 'en', 'Map supplier CSVs for Salla, Zid and Shopify');
  const arabic = await follow(page, 'العربية', arabicPath);
  await assertLanding(page, arabic, arabicPath, 'ar', 'مطابقة أعمدة ملفات الموردين لسلة وزد وشوبيفاي');
  await expect(page.getByRole('link', { name: 'English', exact: true })).toHaveAttribute('href', mountSitePath(supplierPath, base));
  const screenshots = process.env.IMPORTMEDIC_A4_SCREENSHOT_DIR;
  if (screenshots) {
    await mkdir(screenshots, { recursive: true });
    await page.evaluate(async () => {
      await document.fonts.ready;
      (document.activeElement as HTMLElement | null)?.blur();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    const seoName = info.project.name === 'mobile' ? 'mobile-a4-supplier-seo-ar.png' : 'desktop-a4-supplier-seo-ar.png';
    await page.screenshot({ path: resolve(screenshots, seoName), fullPage: true, animations: 'disabled' });
  }
  expect(scriptRequests).toEqual([]);
  await follow(page, 'افتح أداة مطابقة أعمدة المورد', studio, mapperTarget);
  await expect(page.getByRole('heading', { name: 'Supplier CSV mapper', exact: true })).toBeFocused();
  await page.waitForLoadState('networkidle');
  expect(scriptRequests).toContain(base + mapperAsset);
  expect(parserAndEngine()).toEqual([]);
  beginProcessing();
  await page.getByRole('button', { name: 'Try the 1688-to-Salla demo', exact: true }).press('Enter');
  const results = page.getByRole('region', { name: 'Supplier mapping results', exact: true });
  await expect(results.getByRole('status')).toHaveText('10 supplier rows checked. CSV ready.');
  expect(parserAndEngine()).toContain(base + engineAsset);
  await expect(page.getByText(/货号.*mapped · alias.*SKU/)).toBeVisible();
  await expect(results.getByRole('table', { name: 'Mapped supplier catalog preview' })).toBeVisible();
  await expect(results.getByRole('button', { name: 'Download audit JSON', exact: true })).toBeVisible();
  if (screenshots && info.project.name === 'desktop') {
    await page.evaluate(async () => {
      await document.fonts.ready;
      (document.activeElement as HTMLElement | null)?.blur();
      document.getElementById('supplier-mapper-heading')?.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    await page.screenshot({ path: resolve(screenshots, 'desktop-a4-supplier-mapper-en.png'), fullPage: true, animations: 'disabled' });
  }
  const csv = await mappedFile(page, 'salla-v1-supplier-map.csv');
  expect(csv).toHaveLength(10);
  expect(csv[0]).toEqual({
    'Product Name': 'زجاجة ماء معزولة / Insulated water bottle', Price: '13.00', SKU: '00881',
    Variant: 'أزرق Blue', Quantity: '120', Images: 'https://example.com/bottle.jpg', Currency: 'SAR',
  });
});

test('A4 supplier upload holds an unresolved column and builds from explicitly confirmed pricing and mapping', async ({ page, beginProcessing }) => {
  await page.goto(mapperTarget);
  await expect(page.getByRole('heading', { name: 'Supplier CSV mapper', exact: true })).toBeFocused();
  const header = 'UnknownSupplierColumn'.repeat(7);
  beginProcessing();
  await page.getByLabel('Supplier CSV or XLSX', { exact: true }).setInputFiles({
    name: 'synthetic-long-filename'.repeat(7) + '.csv', mimeType: 'text/csv',
    buffer: Buffer.from(`Item Code,Product Title,Cost,${header}\r\n00099,صندوق / Storage box,1.00,manual note\r\n`, 'utf8'),
  });
  const build = page.getByRole('button', { name: 'Build supplier CSV', exact: true });
  await expect(build).toBeEnabled();
  await build.press('Enter');
  const results = page.getByRole('region', { name: 'Supplier mapping results', exact: true });
  await expect(results.getByRole('status')).toHaveText('1 supplier rows checked. CSV held for review.');
  await expect(results.getByText(/Enter a positive decimal exchange rate/)).toBeVisible();
  await expect(results.getByText(/This column contains data/)).toBeVisible();
  await expect(page.getByRole('button', { name: downloadButton, exact: true })).toHaveCount(0);
  await assertFits(page);
  await page.getByRole('combobox', { name: 'Retail currency', exact: true }).selectOption('AED');
  await page.getByLabel('Exchange rate (retail per cost unit)', { exact: true }).fill('1.5');
  await page.getByLabel('Price multiplier', { exact: true }).fill('1.2');
  await page.getByRole('combobox', { name: 'Column 4: ' + header, exact: true }).selectOption('ignore');
  await build.press('Enter');
  await expect(results.getByRole('status')).toHaveText('1 supplier rows checked. CSV ready.');
  const csv = await mappedFile(page, 'salla-v1-supplier-map.csv');
  expect(csv).toEqual([expect.objectContaining({ 'Product Name': 'صندوق / Storage box', Price: '1.80', SKU: '00099', Currency: 'AED' })]);
  await page.getByLabel('Exchange rate (retail per cost unit)', { exact: true }).fill('2');
  await expect(results.getByRole('status')).toHaveText('Build again to check your changes.');
  await expect(page.getByRole('button', { name: downloadButton, exact: true })).toHaveCount(0);
});

test('A4 mapper asks for the XLSX worksheet when a workbook has multiple visible choices', async ({ page, beginProcessing }) => {
  await page.goto(mapperTarget);
  beginProcessing();
  await page.getByLabel('Supplier CSV or XLSX', { exact: true })
    .setInputFiles(resolve('fixtures/supplier-delta/synthetic-pricebook.xlsx'));
  const worksheet = page.getByRole('combobox', { name: 'Supplier worksheet', exact: true });
  await expect(worksheet).toHaveValue('');
  const build = page.getByRole('button', { name: 'Build supplier CSV', exact: true });
  await build.press('Enter');
  const results = page.getByRole('region', { name: 'Supplier mapping results', exact: true });
  await expect(results.getByText(/select an exact visible worksheet/i)).toBeVisible();
  await worksheet.selectOption('Q3_Prices');
  await build.press('Enter');
  await expect(page.getByRole('group', { name: 'Supplier column mappings', exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: /^Column 1:/ })).toBeVisible();
});
