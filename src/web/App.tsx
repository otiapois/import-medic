import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import type { PlatformId } from '../core/types';
import { SignoffBrandingProvider } from './workbench/SignoffBrandingContext';
import type { GuidedExperienceProps } from './workbench/GuidedExperience';
import { mountSitePath } from './seo/base-path.mjs';
import { SHOPIFY_PRICE_UPDATE_PATH } from './seo/navigation';
import type { WorkbenchClientPage } from './seo/routes';
import { LocaleSwitcherSlot } from './components/LocaleSwitcherSlot';
import { UiLocaleContext, type UiLocale } from './i18n/ui-locale';
import { useUiLocaleSelection } from './i18n/useUiLocale';

const ShortcutsDialog = lazy(() => import('./ShortcutsDialog'));

export type WorkbenchView = ComponentType<{ initialPlatform: PlatformId; characterKeys: boolean }>;
type StaticRegions<T> = { header: T; intro: T; guidance: T };

export function App({ page, workbench: Workbench, guided: Guided, staticContent, staticHtml, initialLocale }: {
  page: WorkbenchClientPage;
  workbench: WorkbenchView;
  guided?: ComponentType<GuidedExperienceProps>;
  staticContent?: StaticRegions<ReactNode>;
  staticHtml?: StaticRegions<string>;
  initialLocale?: UiLocale;
}) {
  const priceStudio = page.path === SHOPIFY_PRICE_UPDATE_PATH;
  const { guide } = page;
  const ui = useUiLocaleSelection(initialLocale);
  const intro = guide && ui.copy?.intro[priceStudio ? 'studio' : 'repair'];
  const shortcutsButton = useRef<HTMLButtonElement>(null);
  const [shortcutOrigin, setShortcutOrigin] = useState<HTMLElement>();
  const [characterKeys, setCharacterKeys] = useState(true);
  function region(name: keyof StaticRegions<ReactNode>) {
    return staticHtml ? { dangerouslySetInnerHTML: { __html: staticHtml[name] } } : { children: staticContent?.[name] };
  }
  useEffect(() => {
    if (!characterKeys || shortcutOrigin) return;
    function handleShortcut(event: KeyboardEvent) {
      if ((event.key !== '?' && event.key !== '/') || event.defaultPrevented || event.isComposing || event.repeat ||
        event.altKey || event.ctrlKey || event.metaKey || document.designMode === 'on' || document.querySelector('dialog[open]')) return;
      const { target } = event;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, select, textarea, [role="textbox"], [role="combobox"]'))) return;
      if (event.key === '?') {
        const focused = document.activeElement;
        const origin = focused instanceof HTMLElement && focused !== document.body ? focused : shortcutsButton.current;
        if (!origin) return;
        event.preventDefault();
        setShortcutOrigin(origin);
      } else {
        const search = document.querySelector<HTMLInputElement>('[data-price-row-search]:not([hidden] *)');
        if (!search) return;
        event.preventDefault();
        search.focus();
      }
    }
    document.addEventListener('keydown', handleShortcut);
    return () => document.removeEventListener('keydown', handleShortcut);
  }, [characterKeys, shortcutOrigin]);
  return (
    <UiLocaleContext.Provider value={ui}>
      <header className="site-header">
        <div className="site-header-inner">
          <div className="site-header-main" {...region('header')} />
          <LocaleSwitcherSlot />
        </div>
      </header>
      <main className={guide ? 'site-content guided-entry' : 'site-content'}>
        {intro ? (
          <div className="site-intro">
            <h1>{intro[0]}</h1>
            <p>{intro[1]}</p>
          </div>
        ) : <div className="site-intro" {...region('intro')} />}
        <SignoffBrandingProvider>
          {guide && Guided ? (
            <Guided route={priceStudio ? SHOPIFY_PRICE_UPDATE_PATH : '/'} guide={guide}>
              <Workbench characterKeys={characterKeys} initialPlatform={page.platform} />
            </Guided>
          )
            : <Workbench characterKeys={characterKeys} initialPlatform={page.platform} />}
        </SignoffBrandingProvider>
        {priceStudio && ui.copy?.studioGuidance && ui.copy?.guidance ? (
          <div className="site-guidance">
            <section aria-labelledby="examples-heading">
              <h2 id="examples-heading">{ui.copy.guidance.examplesHeading}</h2>
              <table className="site-example-table" aria-labelledby="examples-heading">
                <thead>
                  <tr>
                    <th scope="col">{ui.copy.guidance.beforeCol}</th>
                    <th scope="col">{ui.copy.guidance.afterCol}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="rowgroup" colSpan={2}>
                      {ui.copy.studioGuidance.example.title}
                      <p>{ui.copy.studioGuidance.example.trigger}</p>
                      <p>{ui.copy.guidance.reviewLabels[ui.copy.studioGuidance.example.fixMode]}</p>
                    </th>
                  </tr>
                  <tr>
                    <td><code>{ui.copy.studioGuidance.example.before}</code></td>
                    <td><code>{ui.copy.studioGuidance.example.after}</code></td>
                  </tr>
                </tbody>
              </table>
            </section>
            <section className="site-faq" aria-labelledby="faq-heading">
              <h2 id="faq-heading">{ui.copy.guidance.faqHeading}</h2>
              {ui.copy.studioGuidance.faq.map(({ question, answer }) => (
                <details key={question}>
                  <summary>{question}</summary>
                  <p>{answer}</p>
                </details>
              ))}
            </section>
            <section aria-labelledby="references-heading">
              <h2 id="references-heading">{ui.copy.guidance.referencesHeading}</h2>
              <ul>
                <li><a href={ui.copy.studioGuidance.sourceUrl}>{ui.copy.studioGuidance.sourceTitle}</a></li>
              </ul>
            </section>
          </div>
        ) : <div className="site-guidance" {...region('guidance')} />}
      </main>
      <footer className="site-footer">
        <span>{ui.t('ImportMedic · Local CSV repair')}</span>
        <button ref={shortcutsButton} type="button" className="text-button" data-testid="shortcuts-open"
          aria-haspopup="dialog" aria-keyshortcuts={characterKeys ? '?' : undefined}
          onClick={(event) => setShortcutOrigin(event.currentTarget)}>{ui.t('Shortcuts (?)')}</button>
        {page.footerLinks?.map(({ path, label }) => (
          <a href={mountSitePath(path, import.meta.env.BASE_URL)} key={path}>{ui.copy?.auditLinks[path] ?? label}</a>
        ))}
        <LocaleSwitcherSlot compact />
      </footer>
      {shortcutOrigin ? (
        <Suspense>
          <ShortcutsDialog priceStudio={priceStudio} characterKeys={characterKeys} onChangeCharacterKeys={setCharacterKeys}
            origin={shortcutOrigin} fallbackOrigin={shortcutsButton} onClose={() => setShortcutOrigin(undefined)} />
        </Suspense>
      ) : null}
    </UiLocaleContext.Provider>
  );
}
