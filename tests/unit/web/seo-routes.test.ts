import { describe, expect, it } from 'vitest';
import { canonicalSiteUrl, mountSitePath } from '../../../src/web/seo/base-path.mjs';
import { guidedDemoPath, readGuidedTaskHash } from '../../../src/web/seo/demo-intent';
import { getClientPage, getPage, isSeoLandingPage, LAUNCH_ROUTES, pages, validateRoutes } from '../../../src/web/seo/routes';

const salla = '/salla-zid-csv-import-fix';
const shopify = '/shopify-woocommerce-csv-repair';
const site = new URL('https://catalog.example:8443');

describe('A1 static SEO routes', () => {
  it('renders four distinct bilingual records alongside the legacy workbenches', () => {
    expect(() => validateRoutes()).not.toThrow();
    expect(pages).toHaveLength(26);
    expect(LAUNCH_ROUTES).toEqual([
      '/', '/shopify-price-update-diff', salla, '/ar' + salla, shopify, '/ar' + shopify,
      '/csv-viewer-and-validator', '/supplier-csv-to-salla-zid', '/ar/supplier-csv-to-salla-zid', '/merge-excel-csv-files', '/import-csv-to-qbo',
      '/compare-excel-csv-files', '/shopify-bulk-image-alt-text-csv',
      '/csv-utf8-bom-converter',
      '/shopify-salla-csv-templates',
    ]);
    for (const [path, action] of [[salla, 'salla-zid'], [shopify, 'repair']]) {
      const alternatePaths = { en: path, ar: '/ar' + path, 'x-default': path };
      const english = getPage(path);
      const arabic = getPage('/ar' + path + '/');
      expect(isSeoLandingPage(english)).toBe(true);
      expect(isSeoLandingPage(arabic)).toBe(true);
      expect(english).toMatchObject({ locale: 'en', direction: 'ltr', alternates: alternatePaths, action });
      expect(arabic).toMatchObject({ locale: 'ar', direction: 'rtl', alternates: alternatePaths, action });
      expect(english.description).not.toBe(arabic.description);
    }
  });

  it('uses the same absolute URL rules for page and alternate canonicals', () => {
    expect(canonicalSiteUrl(salla, '/', site)).toBe('https://catalog.example:8443/salla-zid-csv-import-fix');
    expect(canonicalSiteUrl('/ar' + salla, '/import-medic/', site))
      .toBe('https://catalog.example:8443/import-medic/ar/salla-zid-csv-import-fix/');
    expect(canonicalSiteUrl(shopify, '/tools/import-medic/', site))
      .toBe('https://catalog.example:8443/tools/import-medic/shopify-woocommerce-csv-repair/');
  });

  it('keeps prerendered workbench copy out of the client page data', () => {
    const home = getClientPage(getPage('/'));
    expect(Object.keys(home)).toEqual(['path', 'platform', 'guide', 'footerLinks']);
    expect(home).toMatchObject({
      footerLinks: [{ path: salla }, { path: shopify }, { path: '/csv-viewer-and-validator' }, { path: '/supplier-csv-to-salla-zid' },
        { path: '/merge-excel-csv-files' }, { path: '/import-csv-to-qbo' }, { path: '/compare-excel-csv-files' },
        { path: '/shopify-bulk-image-alt-text-csv' }],
    });
    expect(Object.keys(getClientPage(getPage('/shopify-csv-fixer')))).toEqual(['path', 'platform']);
    const landing = getPage(salla);
    expect(getClientPage(landing)).toEqual(landing);
  });
});

describe('guided landing actions', () => {
  it('keeps fragments after the mounted directory slash and preserves plain task links', () => {
    expect(mountSitePath(guidedDemoPath('repair'), '/tools/import-medic/')).toBe('/tools/import-medic/#task=repair&demo=1');
    expect(mountSitePath(guidedDemoPath('salla-zid'), '/import-medic/')).toBe('/import-medic/shopify-price-update-diff/#task=salla-zid&demo=1');
    expect(mountSitePath(guidedDemoPath('merge-files'), '/tools/import-medic/')).toBe('/tools/import-medic/#task=merge-files&demo=1');
    expect(mountSitePath(guidedDemoPath('qbo-preflight'), '/import-medic/')).toBe('/import-medic/#task=qbo-preflight&demo=1');
    expect(mountSitePath(guidedDemoPath('sheet-diff'), '/tools/import-medic/')).toBe('/tools/import-medic/#task=sheet-diff&demo=1');
    expect(mountSitePath(guidedDemoPath('alt-text-audit'), '/import-medic/')).toBe('/import-medic/#task=alt-text-audit&demo=1');
    expect(readGuidedTaskHash('#task=qbo-preflight&demo=1')).toEqual({ id: 'qbo-preflight', demo: true });
    expect(readGuidedTaskHash('#task=verify')).toEqual({ id: 'verify', demo: false });
    expect(readGuidedTaskHash('#task=repair')).toEqual({ id: 'repair', demo: false });
    expect(readGuidedTaskHash('#task=repair&demo=1')).toEqual({ id: 'repair', demo: true });
    expect(readGuidedTaskHash('#task=salla-zid&demo=1')).toEqual({ id: 'salla-zid', demo: true });
    expect(mountSitePath(guidedDemoPath('encoding-inspector'), '/tools/import-medic/')).toBe('/tools/import-medic/#task=encoding-inspector&demo=1');
    expect(mountSitePath(guidedDemoPath('starter-templates'), '/import-medic/')).toBe('/import-medic/#task=starter-templates&demo=1');
    expect(readGuidedTaskHash('#task=cli-recipe&demo=1')).toEqual({ id: 'cli-recipe', demo: true });
    for (const hash of ['#task=verify&demo=1', '#task=repair&demo=0', '#task=repair&demo=1&extra=1', '?task=repair&demo=1']) {
      expect(readGuidedTaskHash(hash), hash).toBeUndefined();
    }
  });
});
