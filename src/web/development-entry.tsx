import { AccountingWorkbench } from './AccountingWorkbench';
import { App } from './App';
import { mount } from './startup';
import { GuidedExperience } from './workbench/GuidedExperience';

const { root, pathname } = mount();

void (async () => {
  const [{ createRoot }, { getPage, isStaticLandingPage }, { lazy, Suspense }, { getInitialWorkbenchKind }] = await Promise.all([
    import('react-dom/client'), import('./seo/routes'), import('react'), import('./initial-workbench'),
  ]);
  const page = getPage(pathname);
  document.title = page.title;
  if ('locale' in page) {
    document.documentElement.lang = page.locale;
    document.documentElement.dir = page.direction;
    if (isStaticLandingPage(page)) {
      const StaticLanding = lazy(async () => {
        if (page.tool === 'merge-files') {
          const { MergeLandingShell } = await import('./pages/MergeLandingShell');
          return { default: () => <MergeLandingShell page={page} /> };
        }
        if (page.tool === 'qbo-preflight') {
          const { QboLandingShell } = await import('./pages/QboLandingShell');
          return { default: () => <QboLandingShell page={page} /> };
        }
        if (page.tool === 'sheet-diff') {
          const { DiffLandingShell } = await import('./pages/DiffLandingShell');
          return { default: () => <DiffLandingShell page={page} /> };
        }
        if (page.tool === 'alt-text-audit') {
          const { AltTextLandingShell } = await import('./pages/AltTextLandingShell');
          return { default: () => <AltTextLandingShell page={page} /> };
        }
        if (page.tool === 'encoding-inspector') {
          const { Utf8LandingShell } = await import('./pages/Utf8LandingShell');
          return { default: () => <Utf8LandingShell page={page} /> };
        }
        if (page.tool === 'starter-templates') {
          const { TemplatesLandingShell } = await import('./pages/TemplatesLandingShell');
          return { default: () => <TemplatesLandingShell page={page} /> };
        }
        const { CsvViewerLandingShell, SupplierMapperLandingShell } = await import('./pages/CsvViewerLandingShell');
        return { default: () => page.tool === 'viewer'
          ? <CsvViewerLandingShell page={page} />
          : page.tool === 'supplier-mapper' ? <SupplierMapperLandingShell page={page} /> : null };
      });
      createRoot(root).render(<Suspense><StaticLanding /></Suspense>);
      return;
    }
    const { SeoLandingShell } = await import('./pages/SeoLandingShell');
    createRoot(root).render(<SeoLandingShell page={page} />);
    return;
  }
  if (page.path === '/') {
    const homePage = page;
    const [{ SimpleHomeShell }, { UiLocaleContext }, { useUiLocaleSelection }, { default: AdvancedHomeApp }] = await Promise.all([
      import('./workbench/SimpleHomeShell'),
      import('./i18n/ui-locale'),
      import('./i18n/useUiLocale'),
      import('./AdvancedHomeApp'),
    ]);
    function DevHome() {
      const ui = useUiLocaleSelection();
      const advanced = window.location.hash.startsWith('#task=') || new URLSearchParams(window.location.search).get('mode') === 'advanced';
      if (advanced) return <AdvancedHomeApp page={homePage} initialLocale={ui.locale} />;
      return (
        <UiLocaleContext.Provider value={ui}>
          <SimpleHomeShell page={homePage} faqItems={homePage.faq} />
        </UiLocaleContext.Provider>
      );
    }
    createRoot(root).render(<DevHome />);
    return;
  }
  const kind = getInitialWorkbenchKind(page);
  const workbench = kind === 'studio' ? (await import('./workbench/PriceDiffWorkbench')).PriceDiffWorkbench
    : kind === 'repair' ? (await import('./RepairSettingsWorkbench')).RepairSettingsWorkbench : AccountingWorkbench;
  const { SiteHeader, SiteIntro, SiteGuidance } = await import('./seo/SiteGuidance');
  createRoot(root).render(<App guided={GuidedExperience} page={page} workbench={workbench}
    staticContent={{ header: <SiteHeader page={page} />, intro: <SiteIntro page={page} />, guidance: <SiteGuidance page={page} /> }} />);
})();
