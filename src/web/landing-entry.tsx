import { hydrate } from './hydrate';
import { SeoLandingShell } from './pages/SeoLandingShell';
import type { SeoLandingPage } from './seo/routes';

hydrate<SeoLandingPage>(page => <SeoLandingShell page={page} />);
