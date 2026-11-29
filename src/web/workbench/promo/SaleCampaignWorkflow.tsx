import { lazy, Suspense, useId, useLayoutEffect, useState } from 'react';
import type { ComponentProps } from 'react';
import { useGuidedRequest } from '../GuidedExperience';
import PromoCampaignPanel from './PromoCampaignPanel';

const WholesalePanel = lazy(() => import('../wholesale/WholesalePanel'));

export default function SaleCampaignWorkflow({ active, ...promo }: Omit<ComponentProps<typeof PromoCampaignPanel>, 'guidedActive'> & { active: boolean }) {
  const id = useId();
  const [wholesale, setWholesale] = useState(false);
  const [wholesaleVisited, setWholesaleVisited] = useState(false);
  const request = useGuidedRequest();

  function selectWholesale(next: boolean) {
    if (next) setWholesaleVisited(true);
    setWholesale(next);
  }

  useLayoutEffect(() => {
    if (request?.task.mode === 'campaign') selectWholesale(request.task.subMode === 'wholesale');
  }, [request]);

  return (
    <>
      <div className="price-section campaign-workflow">
        <div className="price-platform-toggle" role="group" aria-label="Sale campaign workflow">
          <button type="button" aria-pressed={!wholesale} aria-controls={`${id}-retail`}
            onClick={() => selectWholesale(false)}>Retail Promo Pack</button>
          <button type="button" aria-pressed={wholesale} aria-controls={`${id}-wholesale`}
            onClick={() => selectWholesale(true)}>Wholesale B2B Line-Sheet</button>
        </div>
      </div>
      <div id={`${id}-retail`} hidden={wholesale}><PromoCampaignPanel guidedActive={active && !wholesale} {...promo} /></div>
      <div id={`${id}-wholesale`} hidden={!wholesale}>
        {wholesaleVisited ? (
          <Suspense fallback={<p className="price-section" role="status">Opening Wholesale B2B Line-Sheet…</p>}>
            <WholesalePanel active={active && wholesale} initialPlatform={promo.initialPlatform} />
          </Suspense>
        ) : null}
      </div>
    </>
  );
}
