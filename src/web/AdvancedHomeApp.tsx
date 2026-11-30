import { AccountingWorkbench } from './AccountingWorkbench';
import { App } from './App';
import type { UiLocale } from './i18n/ui-locale';
import { getPage, isSeoLandingPage } from './seo/routes';
import type { WorkbenchClientPage } from './seo/routes';
import { SiteGuidance, SiteHeader, SiteIntro } from './seo/SiteGuidance';
import { GuidedExperience } from './workbench/GuidedExperience';

export default function AdvancedHomeApp({
  page,
  initialLocale,
}: {
  page: WorkbenchClientPage;
  initialLocale?: UiLocale;
}) {
  const fullPage = getPage(page.path);
  const workbenchPage = isSeoLandingPage(fullPage) ? undefined : fullPage;
  return (
    <App
      guided={GuidedExperience}
      page={page}
      workbench={AccountingWorkbench}
      initialLocale={initialLocale}
      staticContent={workbenchPage ? {
        header: <SiteHeader page={workbenchPage} />,
        intro: <SiteIntro page={workbenchPage} />,
        guidance: <SiteGuidance page={workbenchPage} />,
      } : undefined}
    />
  );
}
