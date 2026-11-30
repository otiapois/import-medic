import { AccountingWorkbench } from './AccountingWorkbench';
import { App } from './App';
import { hydrate } from './hydrate';
import type { Ready } from './startup';
import type { WorkbenchClientPage } from './seo/routes';
import { GuidedExperience } from './workbench/GuidedExperience';

export function activate(ready: Ready) {
  hydrate<WorkbenchClientPage>((page, staticHtml) => <App guided={GuidedExperience} page={page} workbench={AccountingWorkbench} staticHtml={staticHtml} />, ready);
}
