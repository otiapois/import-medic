import { lazy, Suspense, useState } from 'react';
import type { ColumnSelection } from '../../core/shopify-price-diff/types';
import type { StorePlatform, WorkspaceProfile } from '../../core/shopify-price-diff/workspace-profile';
import type { ImportPlatform } from '../../core/verify-import/inspector';

const WorkspaceProfileBody = lazy(() => import('./WorkspaceProfileBody'));

export const STORE_PLATFORMS = { shopify: 'Shopify', woocommerce: 'WooCommerce', bigcommerce: 'BigCommerce' } as const satisfies Record<StorePlatform, string>;
export const PRICE_UPDATE_PLATFORMS = { ...STORE_PLATFORMS, amazon: 'Amazon Seller Central' } as const satisfies Record<ImportPlatform, string>;

export { withWorkspaceDefaults } from './workspace-defaults';

export interface WorkspaceProfileProps {
  platform: StorePlatform;
  profile: WorkspaceProfile | null;
  selection: ColumnSelection | undefined;
  onApply: (value: WorkspaceProfile, defaults: typeof import('./workspace-defaults').withWorkspaceDefaults) => void;
}

export function WorkspaceProfileControls(props: WorkspaceProfileProps) {
  const [open, setOpen] = useState(false);
  const [visited, setVisited] = useState(false);

  return (
    <details className="workspace-profile recipe-bar" onToggle={(event) => {
      if (event.target !== event.currentTarget) return;
      setOpen(event.currentTarget.open);
      if (event.currentTarget.open) setVisited(true);
    }}>
      <summary>Workspace profile</summary>
      {visited ? <Suspense><WorkspaceProfileBody {...props} open={open} /></Suspense> : null}
    </details>
  );
}
