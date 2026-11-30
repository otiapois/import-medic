import type { WorkflowLandingPage } from '../seo/static-landings';
import { WorkflowLanding } from './MergeLandingShell';

export function QboLandingShell({ page }: { page: WorkflowLandingPage<'qbo-preflight'> }) {
  return <WorkflowLanding page={page} />;
}
