import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { hydrateRoot } from 'react-dom/client';
import { UiLocaleContext, type UiLocale } from './i18n/ui-locale';
import { useUiLocaleSelection } from './i18n/useUiLocale';
import { mountSitePath } from './seo/base-path.mjs';
import type { WorkbenchClientPage } from './seo/routes';
import type { Ready } from './startup';
import { SimpleHomeShell } from './workbench/SimpleHomeShell';

const AdvancedHomeApp = lazy(() => import('./AdvancedHomeApp'));

function parseRequestedLocale(): UiLocale | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('lang')?.toLowerCase();
  if (raw === 'ar') return 'ar';
  if (raw === 'en') return 'en';
  if (raw === 'zh' || raw === 'zh-cn') return 'zh-CN';
  try {
    const saved = window.localStorage.getItem('importmedic.locale');
    if (saved === 'ar' || saved === 'en' || saved === 'zh-CN') return saved;
    const shared = window.localStorage.getItem('smart-tools-language')?.toLowerCase();
    if (shared === 'ar') return 'ar';
    if (shared === 'en') return 'en';
    if (shared === 'zh' || shared === 'zh-cn') return 'zh-CN';
  } catch {
    // Ignore storage restriction
  }
  const nav = (window.navigator.language ?? '').toLowerCase();
  if (nav.startsWith('ar')) return 'ar';
  return null;
}

function isAdvancedLocation(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.hash.startsWith('#task=')) return true;
  return new URLSearchParams(window.location.search).get('mode') === 'advanced';
}

function HydrationCommit({ children, ready }: { children: React.ReactNode; ready: Ready }) {
  useEffect(() => {
    queueMicrotask(() => ready(flushSync));
  }, [ready]);
  return children;
}

function HomeRoot({ page, faqHtml }: { page: WorkbenchClientPage; faqHtml: string }) {
  const ui = useUiLocaleSelection();
  // Always hydrate matching SSR first (0 React hydration warnings), then switch immediately if URL requests advanced/#task=.
  const [advanced, setAdvanced] = useState(false);
  const localeInitialized = useRef(false);

  useEffect(() => {
    if (localeInitialized.current) return;
    localeInitialized.current = true;
    const preferred = parseRequestedLocale();
    const urlLang = new URLSearchParams(window.location.search).get('lang')?.toLowerCase();
    if (urlLang && preferred) {
      try {
        window.localStorage.setItem('importmedic.locale', preferred);
        window.localStorage.setItem('smart-tools-language', preferred === 'zh-CN' ? 'zh' : preferred);
      } catch {
        // Ignore storage restriction
      }
    }
    if (preferred && preferred !== 'en') {
      void ui.select(preferred);
    }
  }, [ui.select]);

  useLayoutEffect(() => {
    const sync = () => setAdvanced(isAdvancedLocation());
    sync();
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  const openAdvanced = useCallback((target: string) => {
    const mounted = mountSitePath(target, import.meta.env.BASE_URL);
    if (window.history.pushState) {
      window.history.pushState(null, '', mounted);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } else {
      window.location.assign(mounted);
      return;
    }
    setAdvanced(true);
  }, []);

  if (advanced) {
    return (
      <Suspense fallback={<div className="p1-shell"><div className="p1-stage"><p role="status">{ui.t('Opening the local workbench…')}</p></div></div>}>
        <AdvancedHomeApp page={page} initialLocale={ui.selected} />
      </Suspense>
    );
  }

  return (
    <UiLocaleContext.Provider value={ui}>
      <SimpleHomeShell page={page} faqHtml={faqHtml} onOpenAdvanced={openAdvanced} />
    </UiLocaleContext.Provider>
  );
}

export function activate(ready: Ready) {
  const root = document.getElementById('root')!;
  const source = document.getElementById('page-data')!;
  const page = JSON.parse(source.textContent!) as WorkbenchClientPage;
  const faqHtml = root.querySelector('.p1-faq-list')?.innerHTML ?? '';
  hydrateRoot(root, <HydrationCommit ready={ready}><HomeRoot page={page} faqHtml={faqHtml} /></HydrationCommit>);
}
