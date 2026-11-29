import { AccountingWorkbench } from './AccountingWorkbench';
import { App } from './App';
import { getInitialWorkbenchKind } from './initial-workbench';
import { hydrate, pathname, root } from './hydrate';
import type { WorkbenchClientPage } from './seo/routes';

if (import.meta.env.DEV) {
  void (async () => {
    const [{ createRoot }, { getPage }] = await Promise.all([import('react-dom/client'), import('./seo/routes')]);
    const page = getPage(pathname);
    document.title = page.title;
    if ('locale' in page) {
      document.documentElement.lang = page.locale;
      document.documentElement.dir = page.direction;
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
