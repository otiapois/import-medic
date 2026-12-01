import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { normalizeSiteBase, unmountSitePath } from './src/web/seo/base-path.mjs';

const base = normalizeSiteBase(process.env.VITE_BASE);
const rawLimit = 6_500;
const gzipLimit = 3_000;
const deferredCore = /\/src\/core\/(?:csv\.ts$|formula-guard\.ts$|index\.ts$|ux\/guided-catalog\.ts$|(?:repair|profiles|shopify-price-diff|woocommerce-price-diff|bigcommerce-price-diff|worker|audit|cli|encoding|templates|xlsx|variants|pricing|catalog|supplier-mapper|inline-repair|merge|qbo|supplier|diff|seo-alt)\/)/;
const deferredLibraries = /\/node_modules\/(?:fast-xml-parser|zod|papaparse|react|react-dom|scheduler)\//;
const deferredWeb = /\/src\/web\/(?:workbench\/(?:ActiveAccountingSession|ActiveRepairSession|ActivePriceDiffSession|GuidedTaskHost|SignoffBrandingEditor|EncodingInspectorPanel|StarterTemplatesSlot|CliRecipeSlot|SupplierMapperPanel|MultiFileMergerPanel|QboPreflightPanel|SupplierPresetSlot|SheetDiffPanel|AltTextAuditorPanel|samples|priceStudioDemos|kitBomDemo|preparePriceFiles|workerSession)\.tsx?$|(?:home-client|repair-client|studio-client|hydrate)\.tsx$|pages\/(?:Utf8LandingShell|TemplatesLandingShell)\.tsx$|seo\/static-landings\.ts$|i18n\/(?:ar|zh-CN)\.ts$|workers\/catalogSession\.ts$)/;

function clientBundleBudget(): Plugin {
  return {
    name: 'client-bundle-budget',
    apply: (_config, env) => env.command === 'build' && !env.isSsrBuild,
    writeBundle: {
      order: 'post',
      handler(options, bundle) {
        const chunks = Object.values(bundle).filter(chunk => chunk.type === 'chunk');
        const entries = chunks.filter(chunk => chunk.isEntry);
        const costs = new Map<string, { raw: number; gzip: number }>();
        const htmlPreloads = new Map<string, string[]>();
        for (const output of Object.values(bundle)) {
          if (output.type !== 'asset' || !output.fileName.endsWith('.html')) continue;
          const entryScripts: string[] = [];
          const preloads: string[] = [];
          for (const [, element, markup] of String(output.source).matchAll(/<(script|link)\b([^>]*)>/gi)) {
            const attrs = new Map([...markup.matchAll(/\b([\w-]+)\s*=\s*(?:(["'])(.*?)\2|([^\s"'=<>]+))/g)]
              .map(([, key, , quoted, bare]) => [key.toLowerCase(), quoted ?? bare]));
            const src = attrs.get('src');
            const href = attrs.get('href');
            if (element.toLowerCase() === 'script' && attrs.get('type') === 'module') {
              if (!src) this.error('Inline client module in ' + output.fileName + ' cannot be measured as an emitted file.');
              entryScripts.push(unmountSitePath(src, base).slice(1));
            }
            if (element.toLowerCase() === 'link' && attrs.get('rel') === 'modulepreload' && href) {
              preloads.push(unmountSitePath(href, base).slice(1));
            }
          }
          for (const entry of entryScripts) {
            htmlPreloads.set(entry, [...(htmlPreloads.get(entry) ?? []), ...preloads]);
          }
        }
        if (!entries.length) this.error('The browser build emitted no client entries to measure.');
        for (const name of htmlPreloads.keys()) {
          if (!entries.some(entry => entry.fileName === name)) this.error('HTML references an unaccounted client entry: ' + name);
        }
        const failures: string[] = [];
        for (const entry of entries) {
          const pending = [entry.fileName, ...(htmlPreloads.get(entry.fileName) ?? [])];
          const measured = new Set<string>();
          let raw = 0;
          let gzip = 0;
          while (pending.length) {
            const name = pending.pop()!;
            if (measured.has(name)) continue;
            const chunk = bundle[name];
            if (!chunk || chunk.type !== 'chunk') this.error('Client entry references unaccounted JavaScript: ' + name);
            measured.add(name);
            pending.push(...chunk.imports);
            const deferredModule = Object.keys(chunk.modules).find(id => {
              const normalized = id.replaceAll('\\', '/');
              return deferredCore.test(normalized) || deferredLibraries.test(normalized) || deferredWeb.test(normalized) ||
                (entry.name === 'repair-entry' && normalized.endsWith('/workbench/GuidedExperience.tsx'));
            });
            if (deferredModule) this.error('Client entry ' + entry.fileName + ' eagerly imports ' + deferredModule);
            let cost = costs.get(name);
            if (!cost) {
              // Read written bytes after Vite has injected import analysis and preload wrappers.
              const bytes = readFileSync(resolve(options.dir!, name));
              cost = { raw: bytes.byteLength, gzip: gzipSync(bytes).byteLength };
              costs.set(name, cost);
            }
            raw += cost.raw;
            gzip += cost.gzip;
          }
          const receipt = entry.fileName + ' with ' + measured.size + ' eager JS files: ' + raw + ' B raw, ' + gzip + ' B gzip';
          if (raw > rawLimit || gzip > gzipLimit) failures.push(receipt);
          this.info(receipt);
        }
        if (failures.length) this.error('Required <= ' + rawLimit + ' B raw and <= ' + gzipLimit + ' B gzip per client entry.\n' + failures.join('\n'));
      },
    },
  };
}

export default defineConfig(({ isPreview, isSsrBuild }) => ({
  base,
  appType: isPreview && base !== '/' ? 'mpa' : 'spa',
  cacheDir: '.vite/cache',
  worker: { format: 'es' },
  build: isSsrBuild ? {} : {
    manifest: true,
    modulePreload: {
      resolveDependencies(_filename, dependencies, { hostType }) {
        if (hostType === 'html') return dependencies;
        // Native imports fetch their own JS dependencies. Keep CSS preloads so
        // a lazy workbench still waits for its stylesheet before it renders.
        return dependencies.filter(name => name.endsWith('.css'));
      },
    },
    rollupOptions: {
      input: ['index.html', 'src/web/repair-entry.tsx', 'src/web/studio-entry.tsx'],
    },
  },
  plugins: [
    clientBundleBudget(),
    react(),
    tailwindcss(),
    {
      name: 'preview-prerendered-routes',
      configurePreviewServer(server) {
        const dist = resolve(server.config.root, server.config.build.outDir);
        // Serve the same wildcard response headers as the Cloudflare Pages artifact.
        const [pattern, ...rules] = readFileSync(resolve(dist, '_headers'), 'utf8').trimEnd().split(/\r?\n/);
        if (pattern !== '/*' || rules.length === 0) throw new Error('Expected a single /* rule in dist/_headers');
        const headers = rules.map((rule) => {
          const match = /^[ \t]+([\w-]+): (.+)$/.exec(rule);
          if (!match) throw new Error(`Invalid header in dist/_headers: ${rule}`);
          return [match[1], match[2]] as const;
        });
        server.middlewares.use((request, response, next) => {
          for (const [name, value] of headers) response.setHeader(name, value);
          const url = request.url ?? '';
          const [pathname] = url.split('?', 1);
          const route = unmountSitePath(pathname, base);
          // Vite's directory-index lookup requires a trailing slash.
          const atMount = base !== '/' && pathname === base.slice(0, -1);
          const hasDirectoryIndex = (base === '/' || pathname.startsWith(base)) &&
            /^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(route) &&
            existsSync(resolve(dist, `.${route}`, 'index.html'));
          if (atMount || hasDirectoryIndex) {
            request.url = `${pathname}/${url.slice(pathname.length)}`;
          }
          next();
        });
        if (base !== '/') {
          const notFound = readFileSync(resolve(dist, '404.html'));
          return () => {
            server.middlewares.use((request, response, next) => {
              // Let Vite serve a known HTML route after its directory-index rewrite.
              const [path] = (request.url ?? '').split('?', 1);
              if (/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.html$/.test(path) && existsSync(resolve(dist, `.${path}`))) {
                next();
                return;
              }
              response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
              response.end(request.method === 'HEAD' ? undefined : notFound);
            });
          };
        }
      },
    },
  ],
}));
