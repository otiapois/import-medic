import { lazy, Suspense, useState } from 'react';
import { useSignoffBranding } from './SignoffBrandingContext';

export { SignoffBrandingProvider, useSignoffBranding } from './SignoffBrandingContext';

const SignoffBrandingEditor = lazy(() => import('./SignoffBrandingEditor'));

export function SignoffBrandingDrawer({ allowProfileLoad = false }: { allowProfileLoad?: boolean }) {
  const { branding } = useSignoffBranding();
  const [open, setOpen] = useState(false);
  const [visited, setVisited] = useState(false);

  return (
    <details className="signoff-branding" onToggle={(event) => {
      setOpen(event.currentTarget.open);
      if (event.currentTarget.open) setVisited(true);
    }}>
      <summary>Agency Sign-Off Branding{branding ? <span className="issue-badge badge-fixed" aria-hidden="true">Active</span> : null}</summary>
      {visited ? <Suspense><SignoffBrandingEditor open={open} allowProfileLoad={allowProfileLoad} /></Suspense> : null}
    </details>
  );
}
