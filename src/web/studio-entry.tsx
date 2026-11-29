import { App } from './App';
import { hydrate } from './hydrate';
import type { WorkbenchClientPage } from './seo/routes';
import { PriceDiffWorkbench } from './workbench/PriceDiffWorkbench';

hydrate<WorkbenchClientPage>((page, readStaticHtml) => <App page={page} workbench={PriceDiffWorkbench} staticHtml={readStaticHtml()} />);
