import { lazy, Suspense } from 'react';
import type { StorePlatform } from '../../core/shopify-price-diff/workspace-profile';
import type { ImportPlatform } from '../../core/verify-import/inspector';
import type { GeneratedPairSource } from './PriceDiffWorkbench';
import type { VerifyView } from './VerifyImportPanel';

const VerifyImportPanel = lazy(() => import('./VerifyImportPanel'));
const SaleCampaignWorkflow = lazy(() => import('./promo/SaleCampaignWorkflow'));
const SupplierDeltaPanel = lazy(() => import('./supplier-delta/SupplierDeltaPanel'));
const CatalogMigrationPanel = lazy(() => import('./catalog-migrator/CatalogMigrationPanel'));
const InventoryWorkflow = lazy(() => import('./inventory-sync/InventoryWorkflow'));
const AmazonPricePanel = lazy(() => import('./amazon/AmazonPricePanel'));

type AuxiliaryPanel =
  | { mode: 'verify'; pairSource: GeneratedPairSource | null; buildPlatform: ImportPlatform;
      view: VerifyView; onViewChange: (view: VerifyView) => void }
  | { mode: 'campaign'; initialPlatform: StorePlatform; onPairAvailable: (pair: GeneratedPairSource | null) => void; onVerify: () => void }
  | { mode: 'delta' | 'migrate' }
  | { mode: 'inventory-sync'; characterKeys: boolean }
  | { mode: 'amazon'; onBatchStarted: (started: boolean) => void; onPairAvailable: (pair: GeneratedPairSource | null) => void };

export default function PriceStudioAuxiliary({ active, ...panel }: AuxiliaryPanel & { active: boolean }) {
  switch (panel.mode) {
    case 'verify':
      return <Suspense fallback={<p className="price-section" role="status">Opening CSV verification…</p>}>
        <VerifyImportPanel pairSource={panel.pairSource} buildPlatform={panel.buildPlatform} active={active}
          view={panel.view} onViewChange={panel.onViewChange} />
      </Suspense>;
    case 'campaign':
      return <Suspense fallback={<p className="price-section" role="status">Opening Sale Campaign Pack…</p>}>
        <SaleCampaignWorkflow active={active} initialPlatform={panel.initialPlatform} onPairAvailable={panel.onPairAvailable} onVerify={panel.onVerify} />
      </Suspense>;
    case 'delta':
      return <Suspense fallback={<p className="price-section" role="status">Opening Supplier Delta…</p>}>
        <SupplierDeltaPanel active={active} />
      </Suspense>;
    case 'migrate':
      return <Suspense fallback={<p className="price-section" role="status">Opening Catalog Migration…</p>}>
        <CatalogMigrationPanel active={active} />
      </Suspense>;
    case 'inventory-sync':
      return <Suspense fallback={<p className="price-section" role="status">Opening Inventory Sync…</p>}>
        <InventoryWorkflow active={active} characterKeys={panel.characterKeys} />
      </Suspense>;
    case 'amazon':
      return <Suspense fallback={<p className="price-section price-build-files" role="status">Opening Amazon Price &amp; Quantity…</p>}>
        <AmazonPricePanel active={active} onBatchStarted={panel.onBatchStarted} onPairAvailable={panel.onPairAvailable} />
      </Suspense>;
  }
}
