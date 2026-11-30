import type { WorkflowLandingPage } from '../seo/static-landings';
import { A12LandingContent } from './Utf8LandingShell';

export function TemplatesLandingShell({ page }: { page: WorkflowLandingPage<'starter-templates'> }) {
  return <A12LandingContent page={page} />;
}
