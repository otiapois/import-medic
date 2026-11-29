import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { downloadFile } from '../downloads';
import { GuidedActions, guidedProgress } from '../GuidedExperience';
import { PriceFileInput } from '../PriceFileInput';
import { SignoffBrandingDrawer, useSignoffBranding } from '../SignoffBranding';
import { CHANNEL_LABELS, PickIssues, PickRows, PickShortages, PicklistTotals } from './OrderPicklistReview';
import { PicklistWorker, type Artifact, type Channel, type PicklistMessage, type PicklistSummary } from './picklistWorker';
import './order-picklist.css';

const CHANNELS = Object.entries(CHANNEL_LABELS) as [Channel, string][];
const STOCK_FIELD = { title: 'Warehouse stock (optional)', formats: 'Drop a CSV with SKU, Available Qty, and optional Bin.',
  label: 'Choose Warehouse Stock CSV', accept: '.csv,text/csv' };
const ORDER_FIELD = { title: 'Channel orders', formats: 'Drop one unfulfilled orders CSV.',
  label: 'Choose Order CSV 1', accept: '.csv,text/csv' };
const DOWNLOADS: ReadonlyArray<[Artifact, string]> = [
  ['picklist', 'Download Unified Pick List CSV'],
  ['html', 'Download Printable Pick Sheet HTML'],
  ['exceptions', 'Download Exceptions CSV'],
  ['shortages', 'Download Shortages CSV'],
  ['audit', 'Download Audit JSON'],
];
const STEPS = ['Add orders and stock', 'Review picks and holds', 'Download pick files'] as const;
const DEMO_LABEL = 'Try Synthetic Shopify + WooCommerce + Salla Demo';
const DEMO_SOURCES = [
  ['shopify-orders', 'shopify-open-orders.csv', 'Name,Lineitem SKU,Lineitem quantity\r\n#S-1042,00123,2\r\n#S-1043,MUG-08,1\r\n'],
  ['woocommerce-orders', 'woocommerce-open-orders.csv', 'Order ID,SKU,Qty\r\nWC-207,00123,3\r\nWC-207,TEA-04,1\r\n'],
  ['salla-orders', 'salla-open-orders.csv', 'Order ID,SKU,Qty\r\nSL-081,TEA-04,4\r\n'],
] as const satisfies ReadonlyArray<readonly [Channel, string, string]>;
const DEMO_STOCK = 'SKU,Available Qty,Bin\r\n00123,7,B-02\r\nTEA-04,5,C-01\r\nMUG-08,8,A-03\r\n';

type Selection = { file: File; synthetic?: boolean };
type Source = { selection?: Selection; error?: string };
type OrderSource = Source & { id: number; channel: Channel | '' };
type Build = Extract<PicklistMessage['request'], { type: 'build' }>;

function csvSelection(files?: FileList): Source {
  const file = files?.[0];
  if (!file) return {};
  return files?.length === 1 && /\.csv$/i.test(file.name) ? { selection: { file } }
    : { error: 'Choose one file with a .csv extension for this source.' };
}

export default function OrderPicklistPanel({ active }: { active: boolean }) {
  const id = useId();
  const { branding } = useSignoffBranding();
  const nextSource = useRef(1);
  const [orders, setOrders] = useState<OrderSource[]>([{ id: 1, channel: '' }]);
  const [stock, setStock] = useState<Source>({});
  const [allowPartialPick, setAllowPartialPick] = useState(false);
  const [completion, setCompletion] = useState<{ job: Build; worker?: PicklistWorker; result?: PicklistSummary; error?: string }>();
  const [download, setDownload] = useState<{ worker: PicklistWorker; pending?: boolean; error?: string }>();
  const currentWorker = useRef<PicklistWorker>(undefined);
  const job = useMemo<Build | undefined>(() => {
    if (!active || stock.error) return;
    const selected = orders.flatMap(({ channel, selection }) => channel && selection ? [{ channel, file: selection.file }] : []);
    if (selected.length === orders.length) return { type: 'build', orders: selected, stock: stock.selection?.file, allowPartialPick, branding };
  }, [active, orders, stock, allowPartialPick, branding]);
  const current = completion?.job === job ? completion : undefined;
  const result = current?.result;
  const worker = current?.worker;
  const downloadState = download?.worker === worker ? download : undefined;

  useLayoutEffect(() => {
    if (!job) return;
    let worker: PicklistWorker;
    try {
      worker = new PicklistWorker();
    } catch {
      setCompletion({ job, error: 'The local pick list worker could not start.' });
      return;
    }
    currentWorker.current = worker;
    void worker.request(job).then((result) => {
      if (currentWorker.current === worker) setCompletion({ job, worker, result });
    }, (error: Error) => {
      if (currentWorker.current === worker) setCompletion({ job, worker, error: error.message });
    });
    return () => {
      if (currentWorker.current === worker) currentWorker.current = undefined;
      worker.terminate();
    };
  }, [job]);

  function invalidate() {
    currentWorker.current?.terminate();
    currentWorker.current = undefined;
    setCompletion(undefined);
    setDownload(undefined);
  }

  function updateOrder(source: number, update: Partial<OrderSource>) {
    invalidate();
    setAllowPartialPick(false);
    setOrders((entries) => entries.map((entry) => entry.id === source ? { ...entry, ...update } : entry));
  }

  function loadStock(files?: FileList) {
    if (files && !files.length) return;
    invalidate();
    setAllowPartialPick(false);
    setStock(csvSelection(files));
  }

  function loadDemo() {
    invalidate();
    setAllowPartialPick(false);
    function sample(name: string, csv: string): Selection {
      return { file: new File([csv], name, { type: 'text/csv' }), synthetic: true };
    }
    setOrders(DEMO_SOURCES.map(([channel, name, csv]) => ({ id: ++nextSource.current, channel, selection: sample(name, csv) })));
    setStock({ selection: sample('warehouse-stock.csv', DEMO_STOCK) });
  }

  async function save(artifact: Artifact) {
    if (!worker || currentWorker.current !== worker || downloadState?.pending) return;
    setDownload({ worker, pending: true });
    try {
      const file = await worker.request({ type: 'download', artifact });
      if (currentWorker.current === worker) {
        downloadFile(file.filename, file.bytes, file.mime);
        setDownload({ worker });
      }
    } catch {
      if (currentWorker.current === worker) setDownload({ worker, error: 'This pick list file could not be downloaded.' });
    }
  }

  const ready = result?.available.picklist === true;
  const held = result?.status === 'blocked' || Boolean(current?.error || stock.error || orders.some(({ error }) => error));
  const pending = Boolean(job && !current);
  const partial = result?.status === 'partial' && ready;
  const defaultShortageHold = held && result?.holdIssueCount === 0 && result.summary.shortageCount > 0 && !allowPartialPick;
  const holdReason = defaultShortageHold
    ? 'Stock is short. Picking is on hold for the whole batch. Correct the stock CSV or explicitly allow picking fully stocked SKUs.'
    : 'Review the order and stock checks. The pick list and print sheet are on hold.';
  const setupHint = orders.some(({ selection, channel }) => selection && !channel)
    ? 'Select the sales channel for each order CSV.'
    : 'Add one to three order CSVs and choose their channels, or try the synthetic demo.';
  const status = partial ? 'Pick list ready for fully stocked SKUs. Short SKUs are set aside in full.'
    : ready ? 'Warehouse pick list ready.'
    : held ? defaultShortageHold ? 'HOLD — Stock shortage. The whole batch is held.' : 'HOLD — Review order and stock checks.'
    : pending ? 'Checking orders and stock on this device…' : setupHint;

  return (
    <section className="price-section order-picklist" aria-labelledby={id} data-testid="order-picklist-panel">
      <header className="price-heading">
        <div>
          <h2 id={id}>Warehouse Pick List</h2>
          <p className="field-help">Combine up to three unfulfilled order exports. Add warehouse stock to check for shortages.</p>
        </div>
      </header>
      <GuidedActions taskId="order-picklist" active={active} onDemo={loadDemo} demoLabel={DEMO_LABEL} steps={STEPS}
        progress={guidedProgress({ ready, pending, blocked: held, setupHint, holdReason,
          downloadLabel: partial ? 'the fully stocked pick list and separate shortages' : 'the warehouse pick list and print sheet' })} />
      <div className="price-files order-picklist-files" role="group" aria-label="Warehouse pick list source files">
        <div className="order-picklist-orders">
          {orders.map(({ id: sourceId, channel, selection, error }, index) => (
            <PriceFileInput key={sourceId} side={`order-picklist-order-${index + 1}`} showTitle={false}
              field={{ ...ORDER_FIELD, label: `Choose Order CSV ${index + 1}` }}
              file={selection} message={{ error }} clearLabel={`Clear order CSV ${index + 1}`}
              onLoad={(files) => { if (files.length) updateOrder(sourceId, { selection: undefined, error: undefined, ...csvSelection(files) }); }}
              onClear={() => updateOrder(sourceId, { selection: undefined, error: undefined })}
            >
              <label className="price-sheet">Channel {index + 1}
                <select id={`${id}-channel-${sourceId}`} value={channel}
                  onChange={(event) => updateOrder(sourceId, { channel: event.currentTarget.value as Channel | '' })}>
                  <option value="">Choose sales channel</option>
                  {CHANNELS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              {index > 0 ? <button type="button" className="text-button"
                onClick={() => {
                  invalidate();
                  setAllowPartialPick(false);
                  setOrders((entries) => entries.filter((entry) => entry.id !== sourceId));
                  document.getElementById(`${id}-channel-${orders[index - 1].id}`)?.focus();
                }}>Remove order source {index + 1}</button> : null}
            </PriceFileInput>
          ))}
          {orders.length < 3 ? (
            <button className="button button-secondary button-small" type="button" onClick={() => {
              invalidate();
              setAllowPartialPick(false);
              const source = ++nextSource.current;
              setOrders((entries) => [...entries, { id: source, channel: '' }]);
            }}>Add another order CSV</button>
          ) : null}
        </div>
        <PriceFileInput side="order-picklist-stock" field={STOCK_FIELD} file={stock.selection}
          message={{ error: stock.error }} clearLabel="Clear warehouse stock CSV"
          onLoad={loadStock} onClear={() => loadStock()} />
      </div>
      <fieldset className="inventory-settings order-picklist-policy">
        <legend>When stock is short</legend>
        <label className="checkbox-label">
          <input type="checkbox" checked={allowPartialPick} disabled={!stock.selection}
            aria-describedby={`${id}-policy-help`} onChange={(event) => {
              invalidate();
              setAllowPartialPick(event.currentTarget.checked);
            }} />
          <span>Allow a pick list for fully stocked SKUs only</span>
        </label>
        <p className="field-help" id={`${id}-policy-help`}>A shortage holds the whole batch by default. Check this box to set aside all demand for each short SKU and pick only fully stocked SKUs from these files.</p>
      </fieldset>
      <SignoffBrandingDrawer allowProfileLoad />
      <section className="inventory-review" aria-labelledby={`${id}-review`}>
        <h3 id={`${id}-review`}>Review warehouse picks</h3>
        <p className="delta-state" role="status" data-testid="order-picklist-status"
          data-state={partial ? 'partial' : ready ? 'ready' : held ? 'held' : pending ? 'processing' : 'idle'}
          data-ready={ready} data-held={held}>{status}</p>
        {current?.error ? <p className="file-message file-error" role="alert">{current.error}</p> : null}
        {result && worker ? (
          <>
            <PicklistTotals summary={result.summary} />
            {result.summary.stockBasis === 'omitted' ? <p className="inventory-approval">Stock was not checked. Confirm inventory before picking these units.</p> : null}
            {result.shortageCount > 0 ? <PickShortages worker={worker} count={result.shortageCount} /> : null}
            {ready && result.rowCount > 0 ? <PickRows worker={worker} count={result.rowCount} /> : null}
            {result.issueCount > 0 ? <PickIssues worker={worker} count={result.issueCount} /> : null}
            <div className="export-buttons" role="group" aria-label="Warehouse pick list downloads">
              {DOWNLOADS.map(([artifact, label]) => result.available[artifact] ? (
                <button key={artifact} type="button" className={`button ${artifact === 'picklist' ? 'button-primary' : 'button-secondary'}`}
                  disabled={downloadState?.pending} onClick={() => void save(artifact)}>{label}</button>
              ) : null)}
            </div>
          </>
        ) : null}
        {downloadState?.error ? <p className="file-message file-error" role="alert">{downloadState.error}</p> : null}
      </section>
    </section>
  );
}
