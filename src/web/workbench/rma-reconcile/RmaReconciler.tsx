import { GuidedActions, guidedProgress } from '../GuidedExperience';
import { useEffect, useId, useMemo, useState } from 'react';
import { rmaDemo } from '../../../core/rma-reconcile/demo';
import { downloadFile } from '../downloads';
import { PriceFileInput } from '../PriceFileInput';
import { SignoffBrandingDrawer, useSignoffBranding } from '../SignoffBranding';
import { RmaReview } from './RmaReview';
import type { RmaArtifact, RmaJob, RmaReply } from './rma-reconcile.worker';
import './rma-reconcile.css';

const ACCEPT_CSV = '.csv,text/csv';
const SOURCES = [
  { id: 'orders', title: 'Orders CSV', label: 'Choose Orders CSV', accept: ACCEPT_CSV,
    formats: 'Order ID, SKU, Qty Sold, Paid Gross, Currency' },
  { id: 'inspection', title: 'Warehouse Inspection CSV', label: 'Choose Warehouse Inspection CSV', accept: ACCEPT_CSV,
    formats: 'RMA ID, Order ID, SKU, Returned Qty, Grade' },
  { id: 'refunds', title: 'Refund Payouts CSV (optional)', label: 'Choose Refund Payouts CSV', accept: ACCEPT_CSV,
    formats: 'Refund ID, RMA ID or Order ID, Refund Amount, Restocking Fee, Currency' },
] as const;
const DOWNLOADS = [
  ['refundLedger', 'RMA Refund Ledger CSV', 'text/csv;charset=utf-8'],
  ['restockDelta', 'Resellable Restock CSV', 'text/csv;charset=utf-8'],
  ['writeoffLedger', 'Write-Off CSV', 'text/csv;charset=utf-8'],
  ['html', 'Offline Sign-Off HTML', 'text/html;charset=utf-8'],
  ['audit', 'Audit JSON', 'application/json;charset=utf-8'],
] as const satisfies ReadonlyArray<readonly [RmaArtifact, string, string]>;

type Source = typeof SOURCES[number]['id'];
type FileSlot = { selection?: { file: File; synthetic?: boolean }; error?: string };
type Completion = { job: RmaJob; reply: RmaReply };

function useRmaResult(job?: RmaJob) {
  const [completion, setCompletion] = useState<Completion>();
  useEffect(() => {
    if (!job) return;
    let active = true;
    let worker: Worker | undefined;
    const finish = (reply: RmaReply) => {
      worker?.terminate();
      if (active) setCompletion({ job, reply });
    };
    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('./rma-reconcile.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }: MessageEvent<RmaReply>) => finish(data);
        worker.onmessageerror = () => finish({ error: 'The local worker returned an unreadable result.' });
        worker.onerror = (event) => {
          event.preventDefault();
          finish({ error: 'The local worker stopped. Replace a source file to try again.' });
        };
        worker.postMessage(job);
      } catch (error) {
        finish({ error: error instanceof Error ? error.message : 'The local worker could not start.' });
      }
    }, 100);
    return () => {
      active = false;
      window.clearTimeout(timer);
      worker?.terminate();
    };
  }, [job]);
  if (completion && completion.job !== job) {
    setCompletion(undefined);
    return undefined;
  }
  return completion?.reply;
}

export default function RmaReconciler({ active }: { active: boolean }) {
  const id = useId();
  const { branding } = useSignoffBranding();
  const [sources, setSources] = useState<Partial<Record<Source, FileSlot>>>({});
  const orders = sources.orders?.selection?.file;
  const inspection = sources.inspection?.selection?.file;
  const refunds = sources.refunds?.selection?.file;
  const hasSelectionError = SOURCES.some(({ id }) => Boolean(sources[id]?.error));
  const job = useMemo(() => orders && inspection && !hasSelectionError
    ? { orders, inspection, refunds, branding } : undefined, [orders, inspection, refunds, branding, hasSelectionError]);
  const reply = useRmaResult(job);
  const completed = reply && 'result' in reply ? reply : undefined;
  const error = reply && 'error' in reply ? reply.error : undefined;
  const ready = completed?.result.status === 'ready';
  const blocked = completed?.result.status === 'blocked';
  const state = ready ? 'ready' : blocked ? 'hold' : error ? 'error' : job ? 'working' : 'waiting';

  function replaceFile(field: typeof SOURCES[number], files?: FileList) {
    if (files && !files.length) return;
    const slot: FileSlot = files ? {
      selection: { file: files[0] },
      error: files.length === 1 && /\.csv$/i.test(files[0].name) ? undefined : 'Choose one file with a .csv extension.',
    } : {};
    setSources((current) => ({ ...current, [field.id]: slot }));
  }

  function loadDemo() {
    setSources({
      orders: { selection: { file: new File([rmaDemo.orders], 'synthetic-orders.csv', { type: 'text/csv' }), synthetic: true } },
      inspection: { selection: { file: new File([rmaDemo.inspection], 'synthetic-inspection.csv', { type: 'text/csv' }), synthetic: true } },
      refunds: { selection: { file: new File([rmaDemo.refunds], 'synthetic-refunds.csv', { type: 'text/csv' }), synthetic: true } },
    });
  }

  let status = 'Add Orders and Warehouse Inspection CSVs to start.';
  if (ready) status = refunds ? 'Reconciliation ready for review.' : 'Inspection ready for review. Refund payout evidence is absent.';
  else if (blocked) status = 'Reconciliation on hold. Review the source findings before exporting.';
  else if (error) status = 'Reconciliation stopped.';
  else if (job) status = 'Checking the CSVs in this browser…';
  else if (hasSelectionError) status = 'Choose valid CSV files to continue.';

  return (
    <section className="price-section rma-reconciler" aria-labelledby={`${id}-heading`}>
      <header className="price-heading rma-heading">
        <div>
          <h2 id={`${id}-heading`}>Reconcile customer returns and refunds</h2>
          <p className="field-help">Review return grades and refund limits locally. For the refund cap check, include the complete payout history for the supplied orders.</p>
        </div>
        <button type="button" className="button button-secondary" onClick={loadDemo}>Load Synthetic Multi-Currency RMA Demo</button>
        <GuidedActions taskId="rma" active={active} onDemo={loadDemo}
          progress={guidedProgress({ blocked: Boolean(blocked || error || hasSelectionError), pending: Boolean(job && !reply),
            ready, downloadLabel: 'the returns review files', holdReason: error })} />
      </header>
      <div className="price-files rma-sources" role="group" aria-label="RMA source files">
        {SOURCES.map((field) => (
          <PriceFileInput key={field.id} side={`rma-${field.id}`} field={field} inputTestId={`rma-${field.id}-file`}
            file={sources[field.id]?.selection} message={{ error: sources[field.id]?.error }} clearLabel={`Clear ${field.title}`}
            onLoad={(files) => replaceFile(field, files)} onClear={() => replaceFile(field)} />
        ))}
      </div>
      <SignoffBrandingDrawer allowProfileLoad />
      <section className="rma-review" aria-labelledby={`${id}-review`}>
        <h3 id={`${id}-review`}>Review RMA reconciliation</h3>
        <p role="status" className="delta-state" data-testid="rma-reconciliation-status" data-state={state} data-ready={ready} data-held={blocked}>{status}</p>
        {error ? <p className="file-message file-error" role="alert">{error}</p> : null}
        {completed ? (
          <>
            <RmaReview result={completed.result} />
            <section className="rma-downloads" aria-labelledby={`${id}-downloads`}>
              <h4 id={`${id}-downloads`}>Reconciliation downloads</h4>
              <div className="export-buttons">
                {DOWNLOADS.map(([artifact, label, mime]) => {
                  const content = completed.result.files[artifact];
                  return content === null ? null : (
                    <button className={`button ${artifact === 'refundLedger' ? 'button-primary' : 'button-secondary'}`}
                      key={artifact} type="button" data-testid={`rma-download-${artifact}`}
                      onClick={() => downloadFile(completed.filenames[artifact], typeof content === 'string' ? content : content.slice().buffer, mime)}>
                      Download {label}
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        ) : null}
      </section>
    </section>
  );
}
