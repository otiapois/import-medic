import { App } from './App';
import { hydrate } from './hydrate';
import type { WorkbenchClientPage } from './seo/routes';
import { RepairSettingsWorkbench } from './RepairSettingsWorkbench';

hydrate<WorkbenchClientPage>((page, readStaticHtml) => <App page={page} workbench={RepairSettingsWorkbench} staticHtml={readStaticHtml()} />);
