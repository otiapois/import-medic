import { describe, expect, it } from 'vitest';
import { mountSitePath, normalizeSiteBase, unmountSitePath } from '../../../src/web/seo/base-path.mjs';

describe('static deployment base', () => {
  it('normalizes root, project, and nested base paths', () => {
    expect([undefined, '', '/', 'import-medic', '/import-medic', '/tools/import-medic/'].map(normalizeSiteBase))
      .toEqual(['/', '/', '/', '/import-medic/', '/import-medic/', '/tools/import-medic/']);
  });

  it.each(['https://example.com/tools/', '//example.com/', '/a//b/', '/a/../b/', '/a/./b/', '/a/%2e%2e/', '/a?b', '/a#b'])
    ('rejects invalid path %s', value => {
      expect(() => normalizeSiteBase(value)).toThrow('VITE_BASE must be a site pathname');
    });

  it('keeps root URLs and gives mounted directories a slash before their query or fragment', () => {
    const task = '/shopify-price-update-diff?task=verify#review';
    expect(mountSitePath(task, '/')).toBe(task);
    expect(mountSitePath(task, '/import-medic/')).toBe('/import-medic/shopify-price-update-diff/?task=verify#review');
    expect(mountSitePath('/fix/example/', '/tools/import-medic/')).toBe('/tools/import-medic/fix/example/');
    expect(mountSitePath('/#main', '/tools/import-medic/')).toBe('/tools/import-medic/#main');
  });

  it('strips a full mount prefix and preserves neighboring paths', () => {
    const base = '/tools/import-medic/';
    expect(unmountSitePath('/tools/import-medic', base)).toBe('/');
    expect(unmountSitePath('/tools/import-medic/', base)).toBe('/');
    expect(unmountSitePath('/tools/import-medic/shopify-price-update-diff/', base)).toBe('/shopify-price-update-diff/');
    expect(unmountSitePath('/tools/import-medic-guide/studio', base)).toBe('/tools/import-medic-guide/studio');
    expect(unmountSitePath('/shopify-price-update-diff', '/')).toBe('/shopify-price-update-diff');
  });
});
