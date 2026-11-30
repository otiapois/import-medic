import { lazy, Suspense } from 'react';
import { AccountingWorkbench } from './AccountingWorkbench';
import { App } from './App';
import { getInitialWorkbenchKind } from './initial-workbench';
import { hydrate, pathname, root } from './hydrate';
import type { WorkbenchClientPage } from './seo/routes';

if (import.meta.env.DEV) {
  void (async () => {
    const [{ createRoot }, { getPage, isStaticLandingPage }] = await Promise.all([import('react-dom/client'), import('./seo/routes')]);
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
    const kind = getInitialWorkbenchKind(page);
    const workbench = kind === 'studio' ? (await import('./workbench/PriceDiffWorkbench')).PriceDiffWorkbench
      : kind === 'repair' ? (await import('./RepairSettingsWorkbench')).RepairSettingsWorkbench : AccountingWorkbench;
    const { SiteHeader, SiteIntro, SiteGuidance } = await import('./seo/SiteGuidance');
    createRoot(root).render(<App page={page} workbench={workbench}
      staticContent={{ header: <SiteHeader page={page} />, intro: <SiteIntro page={page} />, guidance: <SiteGuidance page={page} /> }} />);
  })();
} else {
  hydrate<WorkbenchClientPage>((page, readStaticHtml) => <App page={page} workbench={AccountingWorkbench} staticHtml={readStaticHtml()} />);
}
