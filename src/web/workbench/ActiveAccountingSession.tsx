import { lazy, Suspense } from 'react';
import { GuidedAccountingTool } from './GuidedTaskHost';
import type { GuidedAccountingToolId } from './GuidedTaskHost';

const PayoutReconciler = lazy(() => import('./payout-reconciliation/PayoutReconciler'));
const RmaReconciler = lazy(() => import('./rma-reconcile/RmaReconciler'));
const VatAuditor = lazy(() => import('./vat-audit/VatAuditor'));

export type AccountingTool = 'payouts' | 'rma' | 'vat' | GuidedAccountingToolId;

export default function ActiveAccountingSession({ mode, active = true }: { mode: AccountingTool; active?: boolean }) {
  if (mode === 'payouts') return <PayoutReconciler active={active} />;
  if (mode === 'rma') return <RmaReconciler active={active} />;
  if (mode === 'vat') return <VatAuditor active={active} />;
  return <Suspense><GuidedAccountingTool mode={mode} /></Suspense>;
}
