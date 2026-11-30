import { Suspense, useEffect, useLayoutEffect, useRef } from 'react';
import type { ComponentProps, Dispatch, SetStateAction } from 'react';
import type { StorePlatform } from '../../core/shopify-price-diff/workspace-profile';
import type { WorkbenchWorker } from '../worker/client';
import type { LocalFile, PreparedFiles, PriceStudioCache, RecipeLoad, SupplierInput } from './PriceDiffWorkbench';
import { PreparedPriceReview, preparePriceFiles, reviewSourcesFor } from './preparePriceFiles';
import { useWorkerSession } from './workerSession';

export { priceStudioDemo } from './priceStudioDemos';
export { kitBomDemo } from './kitBomDemo';

export interface PricePreparationInput {
  baselineFile?: LocalFile;
  bomFile?: LocalFile;
  bomError: string;
  supplierInputs: Record<string, SupplierInput>;
}

export interface PricePreparation {
  data: PreparedFiles;
  inputs: PricePreparationInput;
  worker: WorkbenchWorker;
  review: typeof reviewSourcesFor;
}

export default function ActivePriceDiffSession({ inputs, platform, onSession, onPrepared, onWorkerReady, review, reviewRevision }: {
  inputs: PricePreparationInput;
  platform: StorePlatform;
  onSession: (session: ReturnType<typeof useWorkerSession>) => void;
  onPrepared: Dispatch<SetStateAction<PricePreparation | null>>;
  onWorkerReady: (ready: boolean) => void;
  review: ComponentProps<typeof PreparedPriceReview> | null;
  reviewRevision: number;
}) {
  const loaded = useRef<PriceStudioCache | null>(null);
  const imported = useRef(new WeakMap<File, RecipeLoad>());
  const session = useWorkerSession();
  const { paused, run } = session;

  useLayoutEffect(() => onSession(session), [onSession, session]);

  useEffect(() => {
    const { baselineFile, bomFile, supplierInputs } = inputs;
    const entries = Object.values(supplierInputs);
    if (paused || (!baselineFile && !bomFile && !entries.some(({ file, recipeFile }) => file || recipeFile))) return;
    void run(async task => {
      if (!task.isCurrent()) throw new Error('The price files changed.');
      return preparePriceFiles(task, inputs, platform, loaded, imported);
    }, (data, worker) => {
      onPrepared(previous => ({ data: previous?.inputs === inputs ? previous.data : data, inputs, worker, review: reviewSourcesFor }));
      onWorkerReady(true);
    }, baselineFile || bomFile || entries.some(({ file }) => file) ? 'reading' : 'parsing');
  }, [inputs, onPrepared, onWorkerReady, paused, platform, run]);

  return review ? (
    <Suspense fallback={<p role="status">Opening price review?</p>}>
      <PreparedPriceReview key={reviewRevision} {...review} />
    </Suspense>
  ) : null;
}
