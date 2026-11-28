import { lazy, Suspense, useId, useState } from 'react';
import type { PlatformId } from '../core/types';
import { Workbench } from './Workbench';
import { ModeNavigation } from './workbench/ModeNavigation';

const PayoutReconciler = lazy(() => import('./workbench/payout-reconciliation/PayoutReconciler'));
const RmaReconciler = lazy(() => import('./workbench/rma-reconcile/RmaReconciler'));
const VatAuditor = lazy(() => import('./workbench/vat-audit/VatAuditor'));

export function AccountingWorkbench({ initialPlatform }: { initialPlatform: PlatformId }) {
  const id = useId();
  const [workflow, setWorkflow] = useState<'repair' | 'payouts' | 'rma' | 'vat'>('repair');
  const [reconcilerVisited, setReconcilerVisited] = useState(false);
  const [rmaVisited, setRmaVisited] = useState(false);
  const [vatVisited, setVatVisited] = useState(false);

  return (
    <section className="workbench accounting-workbench" aria-label="Accounting Workbench">
      <div className="workbench-input accounting-switcher" data-open={workflow !== 'repair'}>
        <ModeNavigation current="repair" />
        <div className="accounting-workflow" role="group" aria-label="Accounting workflow">
          <button type="button" className="button button-secondary" aria-pressed={workflow === 'vat'}
            aria-controls={`${id}-vat`} onClick={() => { setVatVisited(true); setWorkflow('vat'); }}>VAT &amp; Invoice Sequence Auditor</button>
          <button type="button" className="button button-secondary" aria-pressed={workflow === 'repair'}
            aria-controls={`${id}-single-file`} onClick={() => setWorkflow('repair')}>Single-File Bank Repair</button>
          <button type="button" className="button button-secondary" aria-pressed={workflow === 'payouts'}
            aria-controls={`${id}-payouts`} onClick={() => { setReconcilerVisited(true); setWorkflow('payouts'); }}>Payout vs Bank Reconciler</button>
          <button type="button" className="button button-secondary" aria-pressed={workflow === 'rma'}
            aria-controls={`${id}-rma`} onClick={() => { setRmaVisited(true); setWorkflow('rma'); }}>RMA Returns Reconciler</button>
        </div>
        <div id={`${id}-payouts`} hidden={workflow !== 'payouts'}>
          {reconcilerVisited ? (
            <Suspense fallback={<p className="price-section" role="status">Opening the payout reconciler…</p>}>
              <PayoutReconciler />
            </Suspense>
          ) : null}
        </div>
        <div id={`${id}-rma`} hidden={workflow !== 'rma'}>
          {rmaVisited ? (
            <Suspense fallback={<p className="price-section" role="status">Opening the RMA reconciler…</p>}>
              <RmaReconciler />
            </Suspense>
          ) : null}
        </div>
        <div id={`${id}-vat`} hidden={workflow !== 'vat'}>
          {vatVisited ? (
            <Suspense fallback={<p className="price-section" role="status">Opening the VAT auditor…</p>}>
              <VatAuditor />
            </Suspense>
          ) : null}
        </div>
      </div>
      <div id={`${id}-single-file`} className="accounting-single-file" hidden={workflow !== 'repair'}>
        <Workbench initialPlatform={initialPlatform} accountingHome />
      </div>
    </section>
  );
}
