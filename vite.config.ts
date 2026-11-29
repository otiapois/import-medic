import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { normalizeSiteBase, unmountSitePath } from './src/web/seo/base-path.mjs';

const base = normalizeSiteBase(process.env.VITE_BASE);

export default defineConfig(({ isPreview }) => ({
  base,
  appType: isPreview && base !== '/' ? 'mpa' : 'spa',
  cacheDir: '.vite/cache',
  plugins: [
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
