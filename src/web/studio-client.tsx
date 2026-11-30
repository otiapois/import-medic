import { App } from './App';
import { GuidedExperience } from './workbench/GuidedExperience';
import { hydrate } from './hydrate';
import type { WorkbenchClientPage } from './seo/routes';
import { PriceDiffWorkbench } from './workbench/PriceDiffWorkbench';

import type { Ready } from './startup';

export function activate(ready: Ready) {
  hydrate<WorkbenchClientPage>((page, staticHtml) => <App guided={GuidedExperience} page={page} workbench={PriceDiffWorkbench} staticHtml={staticHtml} />, ready);
}
