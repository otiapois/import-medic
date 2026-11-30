import { App } from './App';
import { hydrate } from './hydrate';
import type { WorkbenchClientPage } from './seo/routes';
import { RepairSettingsWorkbench } from './RepairSettingsWorkbench';

import type { Ready } from './startup';

export function activate(ready: Ready) {
  hydrate<WorkbenchClientPage>((page, staticHtml) => <App page={page} workbench={RepairSettingsWorkbench} staticHtml={staticHtml} />, ready);
}
