import type { WorkflowLandingPage } from '../seo/static-landings';
import { AuditLanding } from './DiffLandingShell';

export function AltTextLandingShell({ page }: { page: WorkflowLandingPage<'alt-text-audit'> }) {
  return <AuditLanding page={page} />;
}
