import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { hydrateRoot } from 'react-dom/client';
import type { Ready } from './startup';

function readStaticHtml(root: HTMLElement) {
  const markup = (selector: string) => root.querySelector(selector)?.innerHTML ?? '';
  return { header: markup('.site-header-main'), intro: markup('.site-intro'), guidance: markup('.site-guidance') };
}

function HydrationCommit({ children, ready }: { children: ReactNode; ready: Ready }) {
  useEffect(() => {
    // The root and its child listeners have committed. Replay outside React's effect.
    queueMicrotask(() => ready(flushSync));
  }, [ready]);
  return children;
}

export function hydrate<PageContract>(view: (page: PageContract, staticHtml: ReturnType<typeof readStaticHtml>) => ReactNode, ready: Ready) {
  const root = document.getElementById('root')!;
  const source = document.getElementById('page-data')!;
  const page = JSON.parse(source.textContent!) as PageContract;
  hydrateRoot(root, <HydrationCommit ready={ready}>{view(page, readStaticHtml(root))}</HydrationCommit>);
}
