import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { mountSitePath, normalizeSiteBase } from '../../src/web/seo/base-path.mjs';
import { test } from './browser';

const base = normalizeSiteBase(process.env.VITE_BASE);
const path = (route: string) => mountSitePath(route, base);

// Strictly allow only genuine brand/platform/format/protocol tokens — NEVER generic UI English words.
const ALLOWED_TOKENS = new Set([
  'shopify', 'salla', 'zid', 'woocommerce', 'quickbooks', 'qbo', 'online',
  'stripe', 'paypal', 'xero', 'freshbooks', 'amazon', 'bigcommerce', 'upwork', 'matrixify',
  'excel', 'csv', 'csvs', 'xlsx', 'xls', 'tsv', 'txt', 'json', 'html', 'md', 'zip', 'pdf',
  'sku', 'skus', 'utf', 'bom', 'seo', 'cli', 'posix', 'powershell', 'url', 'urls',
  'handle', 'handles', 'importmedic', 'mit', 'github', 'devtools', 'network',
  'sar', 'usd', 'eur', 'gbp', 'cny', 'vat', 'rma', 'po', 'pos', 'api', 'rfc',
  'gs1', 'ean', 'upc', 'gtin', 'isbn', 'asin', 'b2b', 'map', 'cbm', 'moq',
  'sha', 'wcag', 'rtl', 'ltr', 'en', 'ar', 'zh', 'windows', 'english',
  'alt', 'memo', 'net', 'gross', 'fee', 'ok', 'id', 'ids', 'yyyy', 'mm', 'dd',
  'dmy', 'mdy', 'ymd', 'v1', 'v2', 'v3', 'v4', 'v01', 'v02', 'mb', 'kb',
]);

async function findUntranslatedEnglish(page: Page, rootSelector = 'body'): Promise<string[]> {
  const texts = await page.evaluate((selector) => {
    const root = document.querySelector(selector);
    if (!root) return [];
    const out: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const raw = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!raw) continue;
      const el = node.parentElement;
      if (!el) continue;
      // Ignore code blocks, literal CLI textareas, literal CSV data preview tables, filenames, hidden/sr-only nodes, and option lists inside closed selects
      if (el.closest('script,style,noscript,code,pre,kbd,samp,textarea,option,.p1-col-chip,.sm-preview-table,.sr-only,[hidden],.p1-lang-menu,[lang="en"]')) {
        continue;
      }
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      // Skip collapsed <details> body paragraphs (not visible until expanded)
      const details = el.closest('details');
      if (details && !details.open && !el.closest('summary')) continue;
      out.push(raw);
    }
    return out;
  }, rootSelector);

  const violations: string[] = [];
  const seen = new Set<string>();
  const bannedPhrases = [
    /\bCSV or XLSX\b/i,
    /\bShopify Products\b/i,
    /\bQuickBooks Bank\b/i,
    /\bLocal CLI Command\b/i,
    /\bMore Tools\b/i,
    /\bBefore\b/,
    /\bAfter or action\b/i,
  ];
  for (const snippet of texts) {
    // Strip filename tokens (foo-bar.csv / fixed_shopify.csv), URLs, and email/path tokens before checking prose
    const scrubbed = snippet
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/\b[\w.-]+\.(?:csv|xlsx|xls|tsv|json|html|md|txt|zip)\b/gi, ' ')
      .replace(/\b(?:UTF-8|UTF-16LE|UTF-16BE|Windows-1252|Windows-1256|SHA-256|QuickBooks Online|RFC 4180)\b/gi, ' ')
      .replace(/--[\w-]+/g, ' ');

    for (const pattern of bannedPhrases) {
      const hit = scrubbed.match(pattern);
      if (hit) {
        const key = `${hit[0]}  <<<  ${snippet.slice(0, 120)}`;
        if (!seen.has(key)) {
          seen.add(key);
          violations.push(key);
        }
      }
    }

    const runs = scrubbed.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*(?:\s+[A-Za-z]+(?:['’-][A-Za-z]+)*)+/g) ?? [];
    for (const run of runs) {
      const words = run.split(/\s+/).filter(w => {
        const clean = w.toLowerCase().replace(/^['’-]+|['’-]+$/g, '');
        return clean.length >= 2 && !ALLOWED_TOKENS.has(clean);
      });
      if (words.length >= 2) {
        const key = `${run}  <<<  ${snippet.slice(0, 120)}`;
        if (!seen.has(key)) {
          seen.add(key);
          violations.push(key);
        }
      }
    }
  }
  return violations;
}

const LOCALES = [
  {
    code: 'zh-CN' as const,
    param: 'zh-CN',
    catalogPillar: '目录检查、成本与迁移',
    allPillars: ['会计、税务与退货', '价格更新与促销', '库存、调拨与成本', '目录检查、成本与迁移'],
    shotName: 'desktop-advanced-catalog-zh.png',
  },
  {
    code: 'ar' as const,
    param: 'ar',
    catalogPillar: 'الكتالوجات والتكاليف والترحيل',
    allPillars: ['المحاسبة والضرائب والمرتجعات', 'تحديث الأسعار والعروض', 'المخزون والتحويلات والتكاليف', 'الكتالوجات والتكاليف والترحيل'],
    shotName: 'desktop-advanced-catalog-ar.png',
  },
] as const;

for (const loc of LOCALES) {
  test(`Deep i18n sweep (${loc.code}): zero untranslated English across default /, /?mode=advanced pillars, and all sub-tools`, async ({ page }, info) => {
    const report: Record<string, string[]> = {};
    const record = async (label: string, rootSelector = 'body') => {
      const hits = await findUntranslatedEnglish(page, rootSelector);
      if (hits.length > 0) report[label] = hits;
    };

    // 1. Default minimalist / + More Tools + sample result + Advanced drawer
    await page.goto(path(`/?lang=${loc.param}`), { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', loc.code);
    await record('default-idle');

    await page.getByTestId('p1-more-tools-btn').click();
    await expect(page.getByTestId('p1-more-tools-menu')).toBeVisible();
    await record('default-more-tools');
    await page.keyboard.press('Escape');

    await page.getByTestId('p1-sample-btn').click();
    await expect(page.getByTestId('p1-result')).toBeVisible();
    await page.getByTestId('p1-advanced-drawer').locator('button').first().click();
    await expect(page.getByTestId('p1-adv-audit')).toBeVisible();
    await record('default-result-advanced');

    // 2. /?mode=advanced + ALL 4 pillar drawers + More Tools group + Pricing + Guidance
    await page.goto(path(`/?mode=advanced&lang=${loc.param}`), { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', loc.code);
    await expect(page.locator('.guided-pillars button')).toHaveCount(4);
    await record('advanced-idle');

    const moreGroup = page.getByTestId('more-tools-group');
    if (await moreGroup.count()) {
      await moreGroup.locator('summary').click();
      await record('advanced-more-tools-group');
      await moreGroup.locator('summary').click();
    }

    const cliDetails = page.locator('.local-cli-command');
    if (await cliDetails.count()) {
      await cliDetails.locator('summary').click();
      await expect(cliDetails.locator('.local-cli-body')).toBeVisible();
      await record('advanced-local-cli');
      await cliDetails.locator('summary').click();
    }

    for (const tierId of ['pro', 'done-for-you'] as const) {
      await page.getByTestId(`pricing-cta-${tierId}`).click();
      await expect(page.getByTestId('pricing-modal')).toBeVisible();
      await record(`advanced-pricing-modal:${tierId}`, '[data-testid="pricing-modal"]');
      await page.getByTestId('pricing-modal-close').click();
      await expect(page.getByTestId('pricing-modal')).toHaveCount(0);
    }

    for (const pillarName of loc.allPillars) {
      const btn = page.locator('.guided-pillars button', { hasText: pillarName });
      await expect(btn).toBeVisible();
      await btn.click();
      await expect(btn).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator('#guided-task-options li').first()).toBeVisible();
      await record(`advanced-pillar:${pillarName}`);

      if (pillarName === loc.catalogPillar && info.project.name === 'desktop' && process.env.IMPORTMEDIC_I18N_SCREENSHOT_DIR) {
        const dir = process.env.IMPORTMEDIC_I18N_SCREENSHOT_DIR;
        await mkdir(dir, { recursive: true });
        await page.evaluate(async () => {
          await document.fonts.ready;
          window.scrollTo({ top: 0, behavior: 'instant' });
        });
        await page.screenshot({ path: resolve(dir, loc.shotName), animations: 'disabled' });
      }
    }

    // Also check all 4 non-Shopify Platform Tabs (QuickBooks, Stripe/PayPal, Xero, FreshBooks) Import settings panels
    const platformTabButtons = page.locator('.platform-tabs [role="tab"]');
    const tabCount = await platformTabButtons.count();
    for (let i = 1; i < tabCount; i++) {
      const tab = platformTabButtons.nth(i);
      const tabName = (await tab.textContent())?.trim() ?? `tab-${i}`;
      await tab.click();
      await expect(page.locator('.repair-options')).toBeVisible();
      await record(`advanced-platform-tab:${tabName}`);
      // Also check visible <option> text inside Import settings selects so dropdown items never leak English
      const optionTexts = await page.locator('.repair-options select option').allTextContents();
      for (const opt of optionTexts) {
        const cleaned = opt
          .replace(/\b(?:MM\/DD\/YYYY|DD\/MM\/YYYY|QuickBooks|Stripe|PayPal|Intuit|Gross|Fee|CSV)\b/gi, ' ')
          .trim();
        const runs = cleaned.match(/[A-Za-z]+(?:\s+[A-Za-z]+)+/g) ?? [];
        const leaked = runs.filter(r => r.split(/\s+/).filter(w => !ALLOWED_TOKENS.has(w.toLowerCase())).length >= 2);
        if (leaked.length > 0) {
          (report[`advanced-platform-tab-options:${tabName}`] ??= []).push(`${leaked.join('; ')}  <<<  ${opt}`);
        }
      }
    }

    // Lock BUG-P1-I18N-03: QuickBooks example <code> instruction must be localized on /?mode=advanced
    const exampleCodeText = (await page.locator('.site-example-table').textContent()) ?? '';
    expect(exampleCodeText).not.toContain('Choose MDY for March 4');

    // 3. All More-Tools sub-tool panels (#task=...)
    const subTasks = [
      'sheet-diff',
      'alt-text-audit',
      'encoding-inspector',
      'starter-templates',
      'qbo-preflight',
      'merge-files',
      'cli-recipe',
    ] as const;

    for (const taskId of subTasks) {
      await page.goto(path(`/?lang=${loc.param}#task=${taskId}`), { waitUntil: 'networkidle' });
      await expect(page.locator('html')).toHaveAttribute('lang', loc.code);
      if (taskId === 'starter-templates') {
        // The template's native CSV header samples retain their exact source language.
        await expect(page.locator('.a12-tpl-headers bdi[lang="en"][dir="ltr"]')).toHaveCount(4);
        await expect(page.locator('.a12-tpl-headers').first()).toBeVisible();
      } else {
        await page.waitForTimeout(250);
      }
      await record(`subtask:${taskId}`);
    }

    // 4. Supplier Mapper & Presets + full lower SiteGuidance (linked from More Tools -> Save or reuse supplier column rules)
    await page.goto(path(`/shopify-price-update-diff?lang=${loc.param}#task=supplier-mapper`), { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', loc.code);
    await expect(page.locator('.sm-shell')).toBeVisible();
    await page.locator('.sm-preset-drawer summary').click();
    await expect(page.getByTestId('supplier-preset-slot')).toBeVisible();
    // Expand all 3 FAQ items in lower SiteGuidance so every answer is scanned too
    const studioFaqs = page.locator('.site-guidance .site-faq details summary');
    const studioFaqCount = await studioFaqs.count();
    expect(studioFaqCount).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < studioFaqCount; i++) {
      await studioFaqs.nth(i).click();
    }
    await record('subtask:supplier-mapper-full-page', 'body');
    const studioExampleCode = (await page.locator('.site-guidance .site-example-table').textContent()) ?? '';
    expect(studioExampleCode).not.toContain('Other variants keep their baseline prices');
    await page.locator('.sm-demo-btn').click();
    await expect(page.locator('.sm-results')).toBeVisible();
    await record('subtask:supplier-mapper-demo', '.sm-shell');

    expect(report, `Untranslated English phrases in ${loc.code}:\n${JSON.stringify(report, null, 2)}`).toEqual({});
  });
}
