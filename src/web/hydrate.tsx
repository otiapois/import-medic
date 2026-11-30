import { hydrateRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { unmountSitePath } from './seo/base-path.mjs';
import './styles.css';
// The guided workbenches refine the base rules, including their compact mobile layout.
import './workbench/guided-experience.css';

export const root = document.getElementById('root')!;
export const pathname = unmountSitePath(window.location.pathname, import.meta.env.BASE_URL);

function readStaticHtml() {
  const markup = (selector: string) => root.querySelector(selector)?.innerHTML ?? '';
  return { header: markup('.site-header-main'), intro: markup('.site-intro'), guidance: markup('.site-guidance') };
}

export function hydrate<PageContract>(view: (page: PageContract, staticHtml: typeof readStaticHtml) => ReactNode) {
  // Prerender writes only the validated page that produced this HTML, including the fallback.
  const source = document.getElementById('page-data')!;
  const page = JSON.parse(source.textContent!) as PageContract;
  hydrateRoot(root, view(page, readStaticHtml));
}
