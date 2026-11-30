import assert from 'node:assert/strict';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { canonicalSiteUrl, mountSitePath } from '../src/web/seo/base-path.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = new URL('../dist/', import.meta.url);
const ssr = new URL('../.vite/prerender/entry-server.mjs', import.meta.url);
const siteUrl = new URL(process.env.SITE_URL ?? 'https://importmedic.example');

assert(
  ['http:', 'https:'].includes(siteUrl.protocol) && siteUrl.href === `${siteUrl.origin}/`,
  'SITE_URL must be an HTTP(S) origin without credentials, a path, a query, or a fragment',
);

await build({
  root,
  build: {
    ssr: 'src/web/entry-server.tsx',
    outDir: '.vite/prerender',
    emptyOutDir: true,
    rollupOptions: { output: { entryFileNames: 'entry-server.mjs' } },
  },
});

const { getClientPage, isSeoLandingPage, LAUNCH_ROUTES, pages, renderPage, siteBase, SHOPIFY_PRICE_UPDATE_PATH, validateContent } = await import(ssr.href);
validateContent();

const mounted = siteBase !== '/';
const privacyMeta = mounted ? await readMountedPrivacyMeta() : '';
const template = (await readFile(new URL('index.html', dist), 'utf8')).replace('<head>', '<head>' + privacyMeta);
const manifest = JSON.parse(await readFile(new URL('.vite/manifest.json', dist), 'utf8'));
const repairTemplate = withClientEntry('src/web/repair-entry.tsx');
const studioTemplate = withClientEntry('src/web/studio-entry.tsx');
const staticLandingTemplate = template
  .replace(/^\s*<script type="module" crossorigin src="[^"]+"><\/script>\r?\n/gm, '\n')
  .replace(/^\s*<link rel="modulepreload" crossorigin href="[^"]+">\r?\n/gm, '\n');
const headSlot = '<!--page-head-->';
const appSlot = '<div id="root"><!--app--></div>';
const languageSlot = '<html lang="en">';
for (const slot of [headSlot, appSlot, languageSlot]) {
  assert.equal(template.split(slot).length, 2, `Expected one template slot: ${slot}`);
}

const output = pages.map((page) => {
  const canonical = canonicalSiteUrl(page.path, siteBase, siteUrl);
  const landing = isSeoLandingPage(page);
  const alternates = landing && page.alternates ? Object.entries(page.alternates).map(
    ([language, path]) => [language, canonicalSiteUrl(path, siteBase, siteUrl)],
  ) : [];
  const indexable = LAUNCH_ROUTES.includes(page.path);
  const { head, app } = renderPage(page, canonical, indexable, alternates);
  const routeTemplate = landing ? staticLandingTemplate : page.path === '/' ? template
    : page.path === SHOPIFY_PRICE_UPDATE_PATH ? studioTemplate : repairTemplate;
  const html = routeTemplate
    .replace(languageSlot, landing ? `<html lang="${page.locale}" dir="${page.direction}">` : '<html lang="en" dir="ltr">')
    .replace(headSlot, () => head)
    .replace(appSlot, () => `<div id="root" data-route="${page.path}">${app}</div>`);
  verifyPage(html, page, canonical, indexable, alternates);
  return { path: page.path, canonical, html, indexable };
});

const home = output.find(({ path }) => path === '/');
for (const page of pages) {
  if (page.tool !== 'sheet-diff' && page.tool !== 'alt-text-audit') continue;
  assert(home?.html.includes(`href="${mountSitePath(page.path, siteBase)}"`), `${page.path} link from home`);
  const landing = output.find(({ path }) => path === page.path);
  const action = mountSitePath(`/#task=${page.tool}&demo=1`, siteBase).replace('&', '&amp;');
  assert(landing?.html.includes(`href="${action}"`), `${page.path} action into the local tool`);
}

for (const [path, via, task] of [
  ['/csv-utf8-bom-converter', '/csv-viewer-and-validator', 'encoding-inspector'],
  ['/shopify-salla-csv-templates', '/supplier-csv-to-salla-zid', 'starter-templates'],
]) {
  assert(home?.html.includes(`href="${mountSitePath(via, siteBase)}"`), `${via} link from home`);
  assert(output.find(page => page.path === via)?.html.includes(`href="${mountSitePath(path, siteBase)}"`), `${path} link from ${via}`);
  const action = mountSitePath(`/#task=${task}&demo=1`, siteBase).replace('&', '&amp;');
  assert(output.find(page => page.path === path)?.html.includes(`href="${action}"`), `${path} action into the local tool`);
}

await Promise.all(output.map(async ({ path, html }) => {
  const directory = path === '/' ? dist : new URL(`.${path}/`, dist);
  await mkdir(directory, { recursive: true });
  await writeFile(new URL('index.html', directory), html);
}));

const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...output.filter(({ indexable }) => indexable).map(({ canonical }) => `  <url><loc>${canonical}</loc></url>`),
  '</urlset>',
  '',
].join('\n');
await Promise.all([
  writeFile(new URL('sitemap.xml', dist), sitemap),
  writeFile(new URL('robots.txt', dist), `User-agent: *\nAllow: ${siteBase}\nSitemap: ${new URL(siteBase + 'sitemap.xml', siteUrl).href}\n`),
  copyFile(new URL('../LICENSE', import.meta.url), new URL('LICENSE.txt', dist)),
  copyFile(new URL('../THIRD_PARTY_NOTICES.md', import.meta.url), new URL('THIRD_PARTY_NOTICES.txt', dist)),
]);

if (mounted) {
  await Promise.all([
    writeFile(new URL('.nojekyll', dist), ''),
    writeFile(new URL('404.html', dist), `<!doctype html>
<html lang="en">
  <head>${privacyMeta}
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex,follow" />
    <link rel="icon" href="data:," />
    <title>Page not found | ImportMedic</title>
  </head>
  <body>
    <main>
      <h1>Page not found</h1>
      <p><a href="${siteBase}">Back to ImportMedic</a></p>
    </main>
  </body>
</html>
`),
  ]);
}

console.log(`Prerendered and verified ${output.length} routes for ${siteUrl.origin}${mounted ? siteBase : ''} (${LAUNCH_ROUTES.length} in sitemap)`);

function withClientEntry(entry) {
  assert(manifest[entry]?.isEntry, `Expected a client entry for ${entry}`);
  const scriptTag = /<script type="module" crossorigin src="[^"]+"><\/script>/g;
  assert.equal([...template.matchAll(scriptTag)].length, 1, 'Expected one Vite client script in the template');
  const stylesheetHrefs = new Set([...template.matchAll(/<link rel="stylesheet" crossorigin href="([^"]+)">/g)].map((match) => match[1]));
  const visited = new Set();
  const preloadTags = [];
  function visit(key) {
    if (visited.has(key)) return;
    visited.add(key);
    const chunk = manifest[key];
    assert(/^assets\/[\w.-]+\.js$/.test(chunk?.file), `Invalid client chunk for ${key}`);
    for (const dependency of chunk.imports ?? []) visit(dependency);
    for (const css of chunk.css ?? []) {
      assert(stylesheetHrefs.has(siteBase + css), `Expected the shared stylesheet ${css} in index.html`);
    }
    if (key !== entry) preloadTags.push(`<link rel="modulepreload" crossorigin href="${siteBase}${chunk.file}">`);
  }
  visit(entry);
  const routeTags = [
    `<script type="module" crossorigin src="${siteBase}${manifest[entry].file}"></script>`,
    ...preloadTags,
  ];
  return template
    .replace(/^    <link rel="modulepreload" crossorigin href="[^"]+">\r?\n/gm, '')
    .replace(scriptTag, () => routeTags.join('\n    '));
}

async function readMountedPrivacyMeta() {
  const headers = await readFile(new URL('_headers', dist), 'utf8');
  const policy = headers.match(/^  Content-Security-Policy: (.+)$/m)?.[1];
  assert(policy, 'Expected Content-Security-Policy in dist/_headers');
  // Frame restrictions require an HTTP header, so keep them only in _headers.
  const metaPolicy = policy.split('; ').filter(rule => !rule.startsWith('frame-ancestors ')).join('; ');
  return `\n    <meta http-equiv="Content-Security-Policy" content="${metaPolicy}" />\n    <meta name="referrer" content="no-referrer" />`;
}

function verifyPage(html, page, canonical, indexable, alternates) {
  const head = html.match(/<head>([\s\S]*?)<\/head>/)?.[1] ?? '';
  const body = html.match(/<body>([\s\S]*?)<\/body>/)?.[1] ?? '';
  assert.equal(decodeText(head.match(/<title>([^<]*)<\/title>/)?.[1]), page.title, `${page.path} title`);
  assert.equal(decodeText(head.match(/<meta name="description" content="([^"]*)"/)?.[1]), page.description, `${page.path} description`);
  assert.equal(head.match(/<link rel="canonical" href="([^"]*)"/)?.[1], canonical, `${page.path} canonical`);
  assert.deepEqual(
    [...head.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((match) => match.slice(1)),
    alternates,
    `${page.path} language alternates`,
  );
  assert.equal(head.match(/<meta name="robots" content="([^"]*)"/)?.[1], indexable ? undefined : 'noindex,follow', `${page.path} robots meta`);
  const pageData = head.match(/<script id="page-data" type="application\/json">([^<]*)<\/script>/)?.[1];
  if (isSeoLandingPage(page)) {
    assert.equal(pageData, undefined, `${page.path} needs no hydration data`);
    assert(!/<script\b(?! type="application\/ld\+json">)|<link\b[^>]*rel="modulepreload"/.test(html),
      `${page.path} requires no client JS assets`);
    assert(!/<style\b|\sstyle\s*=/i.test(html), `${page.path} inline CSS`);
    for (const [, href] of head.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)) {
      assert(href.startsWith(`${siteBase}assets/`) && href.endsWith('.css'), `${page.path} non-local stylesheet: ${href}`);
    }
  } else {
    assert(pageData, `${page.path} hydration data`);
    assert.deepEqual(JSON.parse(pageData), getClientPage(page), `${page.path} hydration data agrees with the prerendered page`);
  }
  assert.deepEqual(
    [...body.matchAll(/<h1>([^<]*)<\/h1>/g)].map((match) => decodeText(match[1])),
    [page.heading],
    `${page.path} H1`,
  );
  assert(body.includes(`id="root" data-route="${page.path}"`), `${page.path} hydration route`);
  if (isSeoLandingPage(page)) {
    assert(html.includes(`<html lang="${page.locale}" dir="${page.direction}">`), `${page.path} document language and direction`);
    if (page.alternates) {
      const otherLocale = page.locale === 'ar' ? 'en' : 'ar';
      const otherHref = mountSitePath(page.alternates[otherLocale], siteBase);
      assert(body.includes(`<a href="${otherHref}" lang="${otherLocale}" hrefLang="${otherLocale}">`), `${page.path} language link`);
    }
  } else {
    verifyWorkbench(body, page);
  }

  const faq = body.match(/<section\b[^>]*aria-labelledby="faq-heading"[\s\S]*?<\/section>/)?.[0] ?? '';
  const questions = [...faq.matchAll(/<details><summary>([^<]*)<\/summary><p>([^<]*)<\/p><\/details>/g)]
    .map((match) => ({ question: decodeText(match[1]), answer: decodeText(match[2]) }));
  assert.deepEqual(questions, page.faq, `${page.path} visible FAQ`);

  const schemas = [...head.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((match) => JSON.parse(match[1]));
  assert.equal(schemas.length, 2, `${page.path} JSON-LD count`);
  const byType = new Map(schemas.map((schema) => [schema['@type'], schema]));
  assert.deepEqual(
    byType.get('FAQPage')?.mainEntity,
    questions.map(({ question, answer }) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
    `${page.path} FAQPage agrees with visible FAQ`,
  );
  const software = byType.get('SoftwareApplication');
  assert(software?.name === 'ImportMedic' && software.url === canonical && software.description === page.description,
    `${page.path} SoftwareApplication`);
  assert(!software.aggregateRating && !software.review, `${page.path} software has no unverified ratings or reviews`);
  assert(schemas.every((schema) => schema['@context'] === 'https://schema.org'), `${page.path} JSON-LD context`);
}

function verifyWorkbench(body, page) {
  const fileInputs = [...body.matchAll(/<input\b[^>]*\btype="file"/g)];
  if (page.path === '/') {
    assert.equal(fileInputs.length, 1, `${page.path} minimalist dropzone file input`);
    assert(body.includes('data-simple-home="true"'), `${page.path} minimalist default home shell`);
    assert(!/Export audit JSON|Download audit|\.txt\b/i.test(body), `${page.path} must not expose .json/.txt downloads on idle default view`);
    return;
  }
  if (page.path === SHOPIFY_PRICE_UPDATE_PATH) {
    assert.equal(fileInputs.length, 2, `${page.path} baseline and supplier file inputs`);
    assert(body.includes('aria-label="Shopify Safe Price Update workbench"'), `${page.path} selected workbench`);
  } else {
    assert.equal(fileInputs.length, 1, `${page.path} static workbench`);
    const activeTabs = [...body.matchAll(/<button\b[^>]*\brole="tab"[^>]*\baria-selected="true"[^>]*>/g)];
    assert(activeTabs.length === 1 && activeTabs[0][0].includes(`-${page.platform}-tab"`), `${page.path} selected platform`);
  }

  const table = body.match(/<table class="site-example-table"[\s\S]*?<\/table>/)?.[0] ?? '';
  assert.deepEqual(
    [...table.matchAll(/<code>([\s\S]*?)<\/code>/g)].map((match) => decodeText(match[1])),
    page.examples.flatMap(({ before, after }) => [before, after]),
    `${page.path} before and after examples`,
  );
}

function decodeText(text) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'" };
  return text?.replace(/&(amp|lt|gt|quot|#x27);/g, (_, name) => entities[name]);
}
