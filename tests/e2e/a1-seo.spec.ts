import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { assertFits, test } from './browser';
import { auditPage } from './m10-accessibility';

const base = normalizeSiteBase(process.env.VITE_BASE);
const origin = process.env.SITE_URL ?? 'https://importmedic.example';
const mounted = (path: string) => path === '/' ? base : base === '/' ? path : base + path.slice(1) + '/';
const pairs = [
  {
    path: '/salla-zid-csv-import-fix',
    en: { heading: 'Salla and Zid CSV import fix', action: 'Check the 10-row Salla sample' },
    ar: { heading: 'إصلاح ملفات CSV للاستيراد إلى سلة وزد', action: 'افحص ملف سلة التجريبي المكوّن من ١٠ صفوف' },
    destination: '/shopify-price-update-diff',
    hash: '#task=salla-zid&demo=1',
  },
  {
    path: '/shopify-woocommerce-csv-repair',
    en: { heading: 'Shopify and WooCommerce CSV repair', action: 'Repair a sample Shopify CSV' },
    ar: { heading: 'إصلاح ملفات CSV لشوبيفاي وووكومرس', action: 'أصلح ملف شوبيفاي التجريبي' },
    destination: '/',
    hash: '#task=repair&demo=1',
  },
] as const;

function followLink(page: Page, anchor: Locator, path: string) {
  return Promise.all([
    page.waitForResponse((response) => response.request().isNavigationRequest() && new URL(response.url()).pathname === path),
    anchor.press('Enter'),
  ]).then(([response]) => response);
}

for (const pair of pairs) {
  for (const locale of ['en', 'ar'] as const) {
    test(`A1 ${pair.path} ${locale} is reachable, prerendered, and runs its sample in one action`, async ({ page }, info) => {
      expect(info.project.use.channel).toBe('msedge');
      await page.goto(base);
      const footer = page.getByRole('contentinfo');
      const english = footer.getByRole('link', { name: pair.en.heading, exact: true });
      const enPath = mounted(pair.path);
      const arPath = mounted('/ar' + pair.path);
      await expect(english).toHaveAttribute('href', enPath);
      await assertFits(page);

      const englishResponse = await followLink(page, english, enPath);
      const arabic = page.getByRole('link', { name: 'العربية', exact: true });
      await expect(arabic).toHaveAttribute('href', arPath);
      const response = locale === 'en' ? englishResponse : await followLink(page, arabic, arPath);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-security-policy'].split('; ')).toContain("connect-src 'none'");
      const expected = pair[locale];
      const canonical = new URL(locale === 'en' ? enPath : arPath, origin).href;
      const alternates = [
        ['en', new URL(enPath, origin).href],
        ['ar', new URL(arPath, origin).href],
        ['x-default', new URL(enPath, origin).href],
      ];
      const ssr = await page.evaluate((html) => {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        return {
          lang: doc.documentElement.lang,
          dir: doc.documentElement.dir,
          title: doc.title,
          h1: doc.querySelector('main h1')?.textContent,
          canonical: doc.querySelector('link[rel=canonical]')?.getAttribute('href'),
          robots: doc.querySelector('meta[name=robots]')?.getAttribute('content') ?? null,
          alternates: [...doc.querySelectorAll('link[rel=alternate]')]
            .map((element) => [element.getAttribute('hreflang'), element.getAttribute('href')]),
          summary: doc.querySelector('main > p')?.textContent,
          description: doc.querySelector('meta[name=description]')?.getAttribute('content'),
          mountPolicy: doc.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content'),
          questions: [...doc.querySelectorAll('main details')].map((element) => ({
            '@type': 'Question',
            name: element.querySelector('summary')?.textContent,
            acceptedAnswer: { '@type': 'Answer', text: element.querySelector('p')?.textContent },
          })),
          schemas: [...doc.querySelectorAll('script[type="application/ld+json"]')].map((script) => JSON.parse(script.textContent!)),
        };
      }, await response.text());
      expect(ssr).toMatchObject({
        lang: locale,
        dir: locale === 'ar' ? 'rtl' : 'ltr',
        title: expected.heading + ' | ImportMedic',
        h1: expected.heading,
        canonical,
        alternates,
        robots: null,
      });
      expect(ssr.description).toBeTruthy();
      expect(ssr.description).toBe(ssr.summary);
      if (base !== '/') expect(ssr.mountPolicy?.split('; ')).toContain("connect-src 'none'");
      expect(ssr.questions.length).toBeGreaterThan(0);
      expect(ssr.schemas).toHaveLength(2);
      expect(ssr.schemas).toContainEqual({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        inLanguage: locale,
        mainEntity: ssr.questions,
      });
      expect(ssr.schemas).toContainEqual({
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        inLanguage: locale,
        name: 'ImportMedic',
        description: ssr.summary,
        url: ssr.canonical,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      });

      const localeLink = page.getByRole('link', { name: locale === 'en' ? 'العربية' : 'English', exact: true });
      await expect(localeLink).toHaveAttribute('href', locale === 'en' ? arPath : enPath);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(expected.heading);
      await expect(page.locator('html')).toHaveAttribute('dir', ssr.dir);
      await expect(page.locator('.seo-benchmark')).toContainText('P2A-DUP');
      await expect(page.locator('.seo-benchmark')).toContainText('$0.00');
      await expect(page.locator('.seo-benchmark')).toContainText('47');
      await auditPage(page, 'idle');
      if (process.env.IMPORTMEDIC_M35_SCREENSHOT_DIR && pair.path === '/salla-zid-csv-import-fix' && locale === 'ar') {
        const dir = process.env.IMPORTMEDIC_M35_SCREENSHOT_DIR;
        await mkdir(dir, { recursive: true });
        await page.evaluate(() => {
          (document.activeElement as HTMLElement | null)?.blur();
          window.scrollTo({ top: 0, behavior: 'instant' });
          return document.fonts.ready;
        });
        const filename = info.project.name === 'mobile' ? 'mobile-a1-salla-seo-ar.png' : 'desktop-a1-salla-seo-ar.png';
        await page.screenshot({ path: resolve(dir, filename), animations: 'disabled' });
      }
      await assertFits(page);

      const action = page.getByRole('link', { name: expected.action, exact: true });
      const target = mounted(pair.destination);
      await expect(action).toHaveAttribute('href', target + pair.hash);
      const dataRequests: string[] = [];
      page.on('request', (request) => {
        if (['fetch', 'xhr'].includes(request.resourceType()) || request.method() !== 'GET' || request.postData() !== null) {
          dataRequests.push(request.url());
        }
      });
      await followLink(page, action, target);
      const destination = new URL(page.url());
      expect(destination.pathname + destination.hash).toBe(target + pair.hash);
      await expect(page.getByRole('group', { name: 'Files and examples for this task', exact: true })).toBeFocused();
      if (pair.destination === '/') {
        const result = page.getByRole('region', { name: 'Repair results', exact: true });
        await expect(result.getByText('synthetic-shopify-products-live.csv', { exact: true })).toBeVisible();
        await expect(result.getByTestId('auto-fixed-count')).toHaveText(/^[1-9]\d*$/);
        await expect(result.getByRole('button', { name: 'Download Repaired CSV', exact: true })).toBeEnabled();
        await assertFits(page);
        await page.getByRole('button', { name: 'Clear file', exact: true }).click();
        await expect(result).toHaveCount(0);
      } else {
        const files = page.getByRole('group', { name: 'Catalog files', exact: true });
        await expect(files.getByText('salla-v1-v02.csv', { exact: true })).toBeVisible();
        await expect(files.getByText('salla-v1-v01.csv', { exact: true })).toBeVisible();
        await expect(page.getByTestId('mena-rows-checked')).toHaveText('10 rows checked');
        await expect(page.getByTestId('mena-price-change')).toContainText('299.50 → 289.50 SAR');
        await expect(page.getByRole('button', { name: 'Download Ready Pack', exact: true })).toHaveCount(0);
      }
      expect(dataRequests).toEqual([]);
    });
  }
}

test('A1 home More Tools, in-page pricing modal preserves CSV state, and diagnostic sheet downloads offline', async ({ page, beginProcessing }, info) => {
  expect(info.project.use.channel).toBe('msedge');
  await page.goto(base + '?mode=advanced');
  const moreTools = page.getByTestId('more-tools-group');
  const pricing = page.getByTestId('pricing-comparison');
  await expect(moreTools).toBeVisible();
  await expect(pricing).toBeVisible();
  await expect(pricing).toContainText('$0');
  await expect(pricing).toContainText('One-Time Batch / Multi-Store Pack');
  await expect(pricing).toContainText('$29–$49');
  await expect(pricing).toContainText('fixed_shopify.csv');
  await expect(pricing).toContainText('changes_diff.html');
  await expect(pricing).toContainText('exceptions_to_confirm.csv');
  await expect(pricing).toContainText('preflight_report.md');
  await auditPage(page, 'idle');

  if (process.env.IMPORTMEDIC_M35_SCREENSHOT_DIR && info.project.name === 'desktop') {
    const dir = process.env.IMPORTMEDIC_M35_SCREENSHOT_DIR;
    await mkdir(dir, { recursive: true });
    await page.locator('.guided-strip').evaluate((element) => {
      (document.activeElement as HTMLElement | null)?.blur();
      const top = element.getBoundingClientRect().top + window.scrollY - 6;
      window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
    });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: resolve(dir, 'desktop-a1-home-slim-pricing.png'), animations: 'disabled' });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  }

  await moreTools.locator('summary').click();
  await expect(moreTools).toHaveAttribute('open', '');
  await expect(moreTools.getByRole('link', { name: 'Sale Campaign Pack', exact: true })).toBeVisible();
  await expect(moreTools.getByRole('link', { name: /سلة وزد/ })).toHaveAttribute('href', mounted('/ar/salla-zid-csv-import-fix'));
  await moreTools.locator('summary').click();

  beginProcessing();
  await page.getByRole('button', { name: 'Try Live Demo (No File Needed)', exact: true }).click();
  const result = page.getByRole('region', { name: 'Repair results', exact: true });
  await expect(result.getByText('synthetic-shopify-products-live.csv', { exact: true })).toBeVisible();

  const rescueCta = page.getByTestId('pricing-cta-done-for-you');
  await rescueCta.click();
  const modal = page.getByTestId('pricing-modal');
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('Upwork ($49–$149)');
  await expect(modal).toContainText('Matrixify ($20/30d)');
  await expect(modal).toContainText('doneForYouContactUrl');
  await auditPage(page, 'dialog');
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(rescueCta).toBeFocused();
  await expect(result.getByText('synthetic-shopify-products-live.csv', { exact: true })).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    result.getByRole('button', { name: 'Download Before / After Sheet (.html)', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('importmedic-before-after-diagnostic.html');
  const html = await readFile((await download.path())!, 'utf8');
  expect(html).toContain('<style>');
  expect(html).toContain('@media print');
  expect(html).toContain("default-src 'none'");
  expect(html).not.toMatch(/https?:|\/\/|@import\b|url\s*\(|<script\b/i);
  await assertFits(page);
});
