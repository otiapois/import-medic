import { lazy, Suspense, useEffect, useId, useLayoutEffect, useState } from 'react';
import type { PlatformId } from '../core/types';
import type { CommercialTier } from './commercial-config';
import { useUiLocale } from './i18n/useUiLocale';
import { Workbench } from './Workbench';
import { ModeNavigation } from './workbench/ModeNavigation';
import { useGuidedRequest } from './workbench/GuidedExperience';

const PayoutReconciler = lazy(() => import('./workbench/payout-reconciliation/PayoutReconciler'));
const RmaReconciler = lazy(() => import('./workbench/rma-reconcile/RmaReconciler'));
const VatAuditor = lazy(() => import('./workbench/vat-audit/VatAuditor'));
const toolPanels = {
  'merge-files': lazy(() => import('./workbench/MultiFileMergerPanel')),
  'qbo-preflight': lazy(() => import('./workbench/QboPreflightPanel')),
  'sheet-diff': lazy(() => import('./workbench/SheetDiffPanel')),
  'alt-text-audit': lazy(() => import('./workbench/AltTextAuditorPanel')),
};
const PricingActionModal = lazy(() => import('./components/PricingActionModal'));
type Workflow = 'repair' | 'payouts' | 'rma' | 'vat' | keyof typeof toolPanels;

function isToolPanel(mode: string): mode is keyof typeof toolPanels {
  return Object.hasOwn(toolPanels, mode);
}

export function AccountingWorkbench({ initialPlatform }: { initialPlatform: PlatformId }) {
  const id = useId();
  const { t } = useUiLocale();
  const [workflow, setWorkflow] = useState<Workflow>('repair');
  const [reconcilerVisited, setReconcilerVisited] = useState(false);
  const [rmaVisited, setRmaVisited] = useState(false);
  const [vatVisited, setVatVisited] = useState(false);
  const [pricingModal, setPricingModal] = useState<{ tierId: CommercialTier['id']; origin: HTMLElement } | null>(null);
  const request = useGuidedRequest();
  const ToolPanel = isToolPanel(workflow) ? toolPanels[workflow] : null;

  useEffect(() => {
    const container = document.getElementById('root');
    if (!container) return;
    function onClick(event: MouseEvent) {
      const button = (event.target as Element | null)?.closest<HTMLButtonElement>('button[data-pricing-tier]');
      const tierId = button?.dataset.pricingTier;
      if (button && (tierId === 'free' || tierId === 'pro' || tierId === 'done-for-you')) {
        setPricingModal({ tierId, origin: button });
      }
    }
    container.addEventListener('click', onClick);
    return () => container.removeEventListener('click', onClick);
  }, []);

  function selectWorkflow(next: typeof workflow) {
    if (next === 'payouts') setReconcilerVisited(true);
    if (next === 'rma') setRmaVisited(true);
    if (next === 'vat') setVatVisited(true);
    setWorkflow(next);
  }

  useLayoutEffect(() => {
    const mode = request?.task.mode;
    if (mode === 'repair' || mode === 'payouts' || mode === 'rma' || mode === 'vat' || (mode && isToolPanel(mode))) {
      selectWorkflow(mode);
    }
  }, [request]);

  return (
    <section className="workbench accounting-workbench" aria-label={t('Accounting Workbench')}>
      <div className="workbench-input accounting-switcher" data-open={workflow !== 'repair'}>
        <ModeNavigation current="repair" />
        <div className="accounting-workflow" role="group" aria-label={t('Accounting workflow')}>
          <button type="button" className="button button-secondary" aria-pressed={workflow === 'vat'}
            aria-controls={`${id}-vat`} onClick={() => selectWorkflow('vat')}>{t('VAT & Invoice Sequence Auditor')}</button>
          <button type="button" className="button button-secondary" aria-pressed={workflow === 'repair'}
            aria-controls={`${id}-single-file`} onClick={() => selectWorkflow('repair')}>{t('Single-File Bank Repair')}</button>
          <button type="button" className="button button-secondary" aria-pressed={workflow === 'payouts'}
            aria-controls={`${id}-payouts`} onClick={() => selectWorkflow('payouts')}>{t('Payout vs Bank Reconciler')}</button>
          <button type="button" className="button button-secondary" aria-pressed={workflow === 'rma'}
            aria-controls={`${id}-rma`} onClick={() => selectWorkflow('rma')}>{t('RMA Returns Reconciler')}</button>
        </div>
        <div id={`${id}-payouts`} hidden={workflow !== 'payouts'}>
          {reconcilerVisited ? (
            <Suspense fallback={<p className="price-section" role="status">Opening the payout reconciler…</p>}>
              <PayoutReconciler active={workflow === 'payouts'} />
            </Suspense>
          ) : null}
        </div>
        <div id={`${id}-rma`} hidden={workflow !== 'rma'}>
          {rmaVisited ? (
            <Suspense fallback={<p className="price-section" role="status">Opening the RMA reconciler…</p>}>
              <RmaReconciler active={workflow === 'rma'} />
            </Suspense>
          ) : null}
        </div>
        <div id={`${id}-vat`} hidden={workflow !== 'vat'}>
          {vatVisited ? (
            <Suspense fallback={<p className="price-section" role="status">Opening the VAT auditor…</p>}>
              <VatAuditor active={workflow === 'vat'} />
            </Suspense>
          ) : null}
        </div>
      </div>
      <div id={`${id}-single-file`} className="accounting-single-file" hidden={workflow !== 'repair'}>
        <Workbench initialPlatform={initialPlatform} accountingHome active={workflow === 'repair'} />
      </div>
      {ToolPanel ? (
        <Suspense fallback={<p role="status">{t('Opening the local workbench…')}</p>}>
          <ToolPanel />
        </Suspense>
      ) : null}
      {pricingModal ? (
        <Suspense>
          <PricingActionModal
            tierId={pricingModal.tierId}
            onClose={() => {
              const origin = pricingModal.origin;
              setPricingModal(null);
              if (origin.isConnected) origin.focus({ preventScroll: true });
            }}
          />
        </Suspense>
      ) : null}
    </section>
  );
}
