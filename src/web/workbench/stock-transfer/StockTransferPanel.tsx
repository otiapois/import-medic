import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { StockTransferOptions } from '../../../core/stock-transfer/engine';
import { downloadFile } from '../downloads';
import { PriceFileInput } from '../PriceFileInput';
import { SignoffBrandingDrawer, useSignoffBranding } from '../SignoffBranding';
import { TransferDeficits, TransferIssues, TransferLanes, TransferTotals } from './StockTransferReview';
import { StockTransferWorker } from './stockTransferWorker';
import type { StockTransferArtifact, TransferBaselineInspection, TransferJob, TransferSummary } from './stockTransferWorker';
import './stock-transfer.css';

const BASELINE = { title: 'Shopify inventory export', label: 'Shopify all-states inventory export',
  formats: 'Drop one Shopify All states inventory CSV', accept: '.csv' };
const RULES = { title: 'Transfer rules (optional)', label: 'Transfer rules (CSV or XLSX)',
  formats: 'Drop one rules file (.csv or .xlsx)', accept: '.csv,.xlsx' };
const DEFAULT_FIELDS = [
  ['safetyReserve', 'Safety reserve'], ['targetStock', 'Target stock'],
  ['casePack', 'Case pack'], ['minTransferQty', 'Minimum transfer quantity'],
] as const;
const DOWNLOADS = [
  ['update', 'Download Shopify Update CSV'], ['rollback', 'Download Shopify Rollback CSV'],
  ['pickList', 'Download Transfer Pick-List CSV'], ['html', 'Download Printable Transfer Slip (.html)'],
  ['audit', 'Download Transfer Audit JSON'],
] as const;

type FileChoice = { file: File; synthetic?: boolean };
type Draft = {
  baseline?: FileChoice;
  baselineError?: string;
  rules?: FileChoice;
  rulesError?: string;
  sheetName?: string;
  donors?: string[];
  recipients?: string[];
  priority: boolean;
  defaults: Record<typeof DEFAULT_FIELDS[number][0], string>;
};
type PlanRun = { worker: StockTransferWorker; branding: StockTransferOptions['branding']; summary?: TransferSummary; error?: string };
const INITIAL_DRAFT: Draft = { priority: false, defaults: { safetyReserve: '0', targetStock: '0', casePack: '1', minTransferQty: '1' } };
const NO_LOCATIONS: string[] = [];

const DEMO = [
  'Handle,Title,Option1 Name,Option1 Value,SKU,Location,Available,On hand (current),On hand (new)',
  'field-notebook,Field Notebook,Title,Default Title,00042,Warehouse A,30,0035,',
  'field-notebook,Field Notebook,Title,Default Title,00042,Warehouse B,18,23,',
  'field-notebook,Field Notebook,Title,Default Title,00042,Warehouse C,2,5,',
  'pen-case,Pen Case,Title,Default Title,00007,Warehouse A,8,11,',
  'pen-case,Pen Case,Title,Default Title,00007,Warehouse B,23,0030,',
  'pen-case,Pen Case,Title,Default Title,00007,Warehouse C,2,4,',
  'desk-tray,Desk Tray,Title,Default Title,00901,Warehouse A,8,14,',
  'desk-tray,Desk Tray,Title,Default Title,00901,Warehouse B,16,20,',
  'desk-tray,Desk Tray,Title,Default Title,00901,Warehouse C,1,2,',
].join('\r\n') + '\r\n';

function useInspection<T>(active: boolean, file: File | undefined, read: (worker: StockTransferWorker, file: File) => Promise<T>) {
  const [result, setResult] = useState<{ file: File; value?: T; error?: string }>();
  useEffect(() => {
    if (!active || !file || result?.file === file) return;
    let current = true;
    let worker: StockTransferWorker | undefined;
    async function inspect(input: File) {
      try {
        worker = new StockTransferWorker();
        const value = await read(worker, input);
        if (current) setResult({ file: input, value });
      } catch (error) {
        if (current) setResult({ file: input, error: error instanceof Error ? error.message : 'This file could not be read locally.' });
      } finally {
        worker?.terminate();
      }
    }
    void inspect(file);
    return () => { current = false; worker?.terminate(); };
  }, [active, file, read, result]);
  return result?.file === file ? result : undefined;
}

const inspectBaseline = (worker: StockTransferWorker, file: File): Promise<TransferBaselineInspection> => worker.request({ type: 'inspectBaseline', file });
const inspectWorkbook = (worker: StockTransferWorker, file: File) => worker.request({ type: 'worksheets', file });

export default function StockTransferPanel({ active }: { active: boolean }) {
  const id = useId();
  const { branding } = useSignoffBranding();
  const [draft, setDraft] = useState<Draft>(INITIAL_DRAFT);
  const [run, setRun] = useState<PlanRun>();
  const [workerError, setWorkerError] = useState<string>();
  const [downloadState, setDownloadState] = useState<{ worker: StockTransferWorker; pending?: boolean; error?: string }>();
  const currentWorker = useRef<StockTransferWorker | undefined>(undefined);
  const priorityFocus = useRef<HTMLButtonElement | undefined>(undefined);

  const baseline = draft.baselineError ? undefined : draft.baseline?.file;
  const rules = draft.rulesError ? undefined : draft.rules?.file;
  const workbook = rules && /\.xlsx$/i.test(rules.name) ? rules : undefined;
  const inventory = useInspection(active, baseline, inspectBaseline);
  const worksheet = useInspection(active, workbook, inspectWorkbook);
  const sheetNames = worksheet?.value;
  const sheetName = draft.sheetName ?? (sheetNames?.length === 1 ? sheetNames[0] : undefined);
  const waitingForSheet = Boolean(sheetNames?.length && !sheetName);
  const readingBaseline = Boolean(baseline && !inventory);
  const readingWorkbook = Boolean(workbook && !worksheet);
  const locations = inventory?.value?.locations ?? NO_LOCATIONS;
  const donors = draft.donors ?? locations;
  const recipients = draft.recipients ?? locations;
  const latest = active && run?.worker === currentWorker.current && run?.branding === branding ? run : undefined;
  const summary = latest?.summary;
  const pending = Boolean(latest && !summary && !latest.error);
  const ready = summary?.status === 'ready';
  const held = Boolean(summary?.status === 'blocked' || latest?.error || workerError || draft.baselineError || draft.rulesError);
  const currentDownload = downloadState?.worker === latest?.worker ? downloadState : undefined;
  const canBuild = Boolean(active && baseline && !readingBaseline && !readingWorkbook && !waitingForSheet && !draft.rulesError && !pending);

  useLayoutEffect(() => () => {
    currentWorker.current?.terminate();
    currentWorker.current = undefined;
  }, [active, branding]);
  useLayoutEffect(() => {
    priorityFocus.current?.focus({ preventScroll: true });
    priorityFocus.current = undefined;
  }, [draft.donors]);

  function invalidatePlan() {
    currentWorker.current?.terminate();
    currentWorker.current = undefined;
    setRun(undefined);
    setWorkerError(undefined);
    setDownloadState(undefined);
  }

  function change(patch: Partial<Draft>) {
    invalidatePlan();
    setDraft((previous) => ({ ...previous, ...patch }));
  }

  function loadFiles(files: FileList, kind: 'baseline' | 'rules') {
    if (!files.length) return;
    const selected = { file: files[0] };
    if (kind === 'baseline') {
      const valid = files.length === 1 && /\.csv$/i.test(selected.file.name);
      change({ baseline: selected, baselineError: valid ? undefined : 'Choose one Shopify inventory .csv file.', donors: undefined, recipients: undefined });
    } else {
      const valid = files.length === 1 && /\.(csv|xlsx)$/i.test(selected.file.name);
      change({ rules: selected, rulesError: valid ? undefined : 'Choose one rules file with a .csv or .xlsx extension.', sheetName: undefined });
    }
  }

  async function build(job: TransferJob) {
    invalidatePlan();
    let worker: StockTransferWorker;
    try {
      worker = new StockTransferWorker();
    } catch (error) {
      setWorkerError(error instanceof Error ? error.message : 'The local stock transfer worker could not start.');
      return;
    }
    currentWorker.current = worker;
    const run = { worker, branding };
    setRun(run);
    try {
      const summary = await worker.request({ type: 'build', job });
      if (currentWorker.current === worker) setRun({ ...run, summary });
    } catch (error) {
      if (currentWorker.current === worker) setRun({ ...run, error: error instanceof Error ? error.message : 'The local plan could not finish.' });
    }
  }

  function loadDemo() {
    const file = new File([DEMO], 'synthetic-warehouse-inventory.csv', { type: 'text/csv' });
    const donors = ['Warehouse A', 'Warehouse B'];
    const recipients = ['Warehouse C'];
    const defaults = { safetyReserve: '12', targetStock: '12', casePack: '2', minTransferQty: '4' };
    setDraft({ ...INITIAL_DRAFT, baseline: { file, synthetic: true }, donors, recipients, defaults });
    void build({ baseline: file, options: { ...defaults, donorLocations: donors, recipientLocations: recipients, branding } });
  }

  function selectRole(role: 'donors' | 'recipients', selected: string[], location: string, checked: boolean) {
    change({ [role]: checked ? [...selected, location] : selected.filter((name) => name !== location) });
  }

  function moveDonor(button: HTMLButtonElement, index: number, offset: number) {
    const target = index + offset;
    if (target < 0 || target >= donors.length) return;
    const order = [...donors];
    [order[index], order[target]] = [order[target], order[index]];
    priorityFocus.current = button;
    change({ donors: order });
  }

  async function download(artifact: StockTransferArtifact) {
    if (!latest || !summary?.artifacts.includes(artifact) || currentDownload?.pending) return;
    const { worker } = latest;
    setDownloadState({ worker, pending: true });
    try {
      const file = await worker.request({ type: 'download', artifact });
      if (currentWorker.current === worker) {
        downloadFile(file.filename, file.bytes, file.mime);
        setDownloadState({ worker });
      }
    } catch {
      if (currentWorker.current === worker) setDownloadState({ worker, error: 'This download could not be prepared.' });
    }
  }

  const status = ready ? 'Stock transfer plan is ready.'
    : held ? 'Stock transfer downloads held. Review the input checks.'
    : summary?.status === 'no-changes' ? 'No stock transfers meet the current rules.'
    : pending ? 'Building the stock transfer plan locally…'
    : readingBaseline ? 'Reading Shopify locations locally…'
    : readingWorkbook ? 'Reading visible rules worksheets locally…'
    : waitingForSheet ? 'Choose a visible rules worksheet to continue.'
    : inventory?.value?.issueCount ? 'Build the plan to view the inventory input checks.'
    : baseline ? 'Review the warehouse roles and defaults, then build the plan.'
    : 'Choose a Shopify inventory export or load the synthetic demo.';

  return (
    <section className="price-section stock-transfer" aria-labelledby={id} data-testid="stock-transfer-workflow">
      <div className="price-heading">
        <div>
          <h2 id={id}>Stock Transfer</h2>
          <p className="field-help">Move available stock between Shopify locations while protecting donor reserves. Files stay in this browser.</p>
        </div>
        <button type="button" className="button button-secondary button-small" onClick={loadDemo}>Synthetic 3-Warehouse Rebalance Demo</button>
        <GuidedActions taskId="stock-transfer" active={active} onDemo={loadDemo}
          progress={guidedProgress({
            blocked: held || waitingForSheet || Boolean(inventory?.error || worksheet?.error) || summary?.status === 'no-changes',
            pending: pending || readingBaseline || readingWorkbook,
            ready, hasRollback: true, downloadLabel: 'the stock transfer update CSV',
            holdReason: waitingForSheet ? 'Choose the transfer rules worksheet.'
              : summary?.status === 'no-changes' ? 'No stock transfers meet the current rules.' : latest?.error || workerError,
            setupHint: canBuild ? 'Select Build stock transfer plan to check the file and your rules.' : undefined,
          })} />
      </div>
      <div className="stock-transfer-files">
        <PriceFileInput side="stock-transfer-baseline" field={BASELINE} inputTestId="stock-transfer-baseline-input" file={draft.baseline}
          message={{ reading: readingBaseline, error: draft.baselineError ?? inventory?.error }} onLoad={(files) => loadFiles(files, 'baseline')}
          clearLabel="Clear inventory export" onClear={() => change({ baseline: undefined, baselineError: undefined, donors: undefined, recipients: undefined })}>
          <p className="field-help">Use the All states export with On hand (current) and Available. If Available is absent, supply both Committed and Unavailable.</p>
        </PriceFileInput>
        <PriceFileInput side="stock-transfer-rules" field={RULES} inputTestId="stock-transfer-rules-input" file={draft.rules}
          message={{ reading: readingWorkbook, error: draft.rulesError ?? worksheet?.error }} onLoad={(files) => loadFiles(files, 'rules')}
          clearLabel="Clear transfer rules" onClear={() => change({ rules: undefined, rulesError: undefined, sheetName: undefined })}
          worksheet={sheetNames?.length ? (
            <div className="price-sheet">
              <label htmlFor={`${id}-sheet`}>Transfer rules worksheet</label>
              <select id={`${id}-sheet`} value={sheetName ?? ''} onChange={(event) => change({ sheetName: event.currentTarget.value || undefined })}>
                {sheetNames.length > 1 ? <option value="">Choose a visible worksheet</option> : null}
                {sheetNames.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </div>
          ) : undefined}>
          <p className="field-help">Use SKU and Location to override Safety Reserve, Target Stock, Case Pack, or Min Transfer Qty. Keep XLSX SKUs as text.</p>
        </PriceFileInput>
      </div>
      {locations.length ? (
        <fieldset className="stock-transfer-settings">
          <legend>Warehouse roles</legend>
          <p className="field-help">A warehouse can donate one SKU and receive another.</p>
          <div className="stock-transfer-role-grid">
            <fieldset>
              <legend>Donor locations</legend>
              {locations.map((location) => (
                <label className="checkbox-label" key={location}>
                  <input type="checkbox" checked={donors.includes(location)} onChange={(event) => selectRole('donors', donors, location, event.currentTarget.checked)} />
                  <span>{location}</span>
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>Recipient locations</legend>
              {locations.map((location) => (
                <label className="checkbox-label" key={location}>
                  <input type="checkbox" checked={recipients.includes(location)} onChange={(event) => selectRole('recipients', recipients, location, event.currentTarget.checked)} />
                  <span>{location}</span>
                </label>
              ))}
            </fieldset>
          </div>
          <div className="stock-transfer-donor-order">
            <div className="price-sheet">
              <label htmlFor={`${id}-donor-order`}>Donor order</label>
              <select id={`${id}-donor-order`} value={draft.priority ? 'priority' : 'surplus'}
                onChange={(event) => change({ priority: event.currentTarget.value === 'priority' })}>
                <option value="surplus">Largest surplus first</option>
                <option value="priority">Explicit donor priority</option>
              </select>
            </div>
            {draft.priority && donors.length ? (
              <ol aria-label="Donor priority order">
                {donors.map((location, index) => (
                  <li key={location}>
                    <div>
                      <span>{location}</span>
                      <div>
                        <button type="button" className="button button-secondary button-small" aria-label={`Move ${location} up`}
                          aria-disabled={index === 0} onClick={(event) => moveDonor(event.currentTarget, index, -1)}>Move up</button>
                        <button type="button" className="button button-secondary button-small" aria-label={`Move ${location} down`}
                          aria-disabled={index === donors.length - 1} onClick={(event) => moveDonor(event.currentTarget, index, 1)}>Move down</button>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
        </fieldset>
      ) : null}
      <fieldset className="stock-transfer-settings">
        <legend>Global defaults</legend>
        <div className="price-fields">
          {DEFAULT_FIELDS.map(([field, label]) => (
            <label key={field}>{label}
              <input value={draft.defaults[field]} inputMode="numeric" autoComplete="off"
                onChange={(event) => change({ defaults: { ...draft.defaults, [field]: event.currentTarget.value } })} />
            </label>
          ))}
        </div>
      </fieldset>
      <SignoffBrandingDrawer allowProfileLoad />
      <div className="export-buttons">
        <button type="button" className="button button-primary" disabled={!canBuild} onClick={() => {
          if (!baseline || !canBuild) return;
          void build({ baseline, rules, sheetName, options: { ...draft.defaults, branding,
            donorLocations: inventory?.value ? donors : draft.donors, recipientLocations: inventory?.value ? recipients : draft.recipients,
            donorPriority: draft.priority ? donors : undefined } });
        }}>Build stock transfer plan</button>
      </div>
      <section className="stock-transfer-review" aria-labelledby={`${id}-result`}>
        <h3 id={`${id}-result`}>Transfer plan</h3>
        <p className="field-help" role="status" data-testid="stock-transfer-status" data-ready={ready} data-held={held}>{status}</p>
        {latest?.error || workerError ? <p className="file-message file-error" role="alert">{latest?.error ?? workerError}</p> : null}
        {latest && summary ? (
          <div className="stock-transfer-results">
            {summary.status !== 'blocked' ? <TransferTotals summary={summary} /> : null}
            {summary.issueCount ? <TransferIssues worker={latest.worker} count={summary.issueCount} /> : null}
            {summary.status !== 'blocked' ? <TransferDeficits worker={latest.worker} count={summary.deficitCount} /> : null}
            {summary.transferCount ? <TransferLanes worker={latest.worker} count={summary.transferCount} /> : null}
          </div>
        ) : null}
        <div className="export-buttons" role="group" aria-label="Stock transfer downloads">
          {DOWNLOADS.map(([artifact, label]) => (
            <button type="button" className={`button ${artifact === 'update' ? 'button-primary' : 'button-secondary'}`} key={artifact}
              data-testid={`stock-transfer-download-${artifact}`} disabled={!summary?.artifacts.includes(artifact) || currentDownload?.pending}
              onClick={() => void download(artifact)}>{label}</button>
          ))}
        </div>
        {currentDownload?.error ? <p className="file-message file-error" role="alert">{currentDownload.error}</p> : null}
      </section>
    </section>
  );
}
import { GuidedActions, guidedProgress } from '../GuidedExperience';
