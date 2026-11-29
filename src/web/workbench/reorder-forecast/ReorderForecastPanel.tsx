import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { reorderForecastDemo } from '../../../core/reorder-forecast/demo';
import { reorderForecastDefaults } from '../../../core/reorder-forecast/types';
import { downloadFile } from '../downloads';
import { guidedProgress, useGuidedProgress } from '../GuidedExperience';
import { PriceFileInput } from '../PriceFileInput';
import { SignoffBrandingDrawer, useSignoffBranding } from '../SignoffBranding';
import { ForecastWorker, type ForecastArtifact, type ForecastSummary } from './forecastWorker';
import { ForecastIssues, ForecastRows, ForecastTotals } from './ReorderForecastReview';
import './reorder-forecast.css';

const SOURCES = {
  velocity: { title: 'Sales velocity', formats: 'CSV with SKU, Units Sold, Period Days and optional Available Stock.',
    label: 'Choose Velocity CSV', accept: '.csv,text/csv', extensions: /\.csv$/i },
  supplier: { title: 'Supplier lead time', formats: 'CSV or XLSX with SKU, Lead Time Days and optional Safety Buffer Days and Target Cover Days.',
    label: 'Choose Supplier Lead-Time File', accept: '.csv,.xlsx', extensions: /\.(csv|xlsx)$/i },
} as const;
const SETTINGS = [
  ['defaultSafetyBufferDays', 'Safety Buffer Days'],
  ['defaultTargetCoverDays', 'Target Cover Days'],
] as const;
const DEFAULTS = {
  defaultSafetyBufferDays: String(reorderForecastDefaults.safetyBufferDays),
  defaultTargetCoverDays: String(reorderForecastDefaults.targetCoverDays),
};
const DOWNLOADS: ReadonlyArray<[ForecastArtifact, string]> = [
  ['csv', 'Download PO-Ready Thresholds CSV'],
  ['audit', 'Download Audit JSON'],
  ['html', 'Download Branded Printable Forecast HTML'],
];

type Source = keyof typeof SOURCES;
type Slot = { file?: File; synthetic?: boolean; error?: string };
type Draft = { velocity?: Slot; supplier?: Slot; sheet?: string; settings: typeof DEFAULTS };
type Inspection = { workbook: File; names?: string[]; error?: string };

export default function ReorderForecastPanel({ active }: { active: boolean }) {
  const id = useId();
  const { branding } = useSignoffBranding();
  const [draft, setDraft] = useState<Draft>({ settings: DEFAULTS });
  const { velocity, supplier, settings } = draft;
  const workbook = supplier?.file && /\.xlsx$/i.test(supplier.file.name) ? supplier.file : undefined;
  const [inspection, setInspection] = useState<Inspection>();
  const currentInspection = inspection?.workbook === workbook ? inspection : undefined;
  const worksheets = currentInspection?.names;
  const sheetName = draft.sheet ?? (worksheets?.length === 1 ? worksheets[0] : undefined);
  const waitingForInspection = Boolean(workbook && !currentInspection);
  const waitingForSheet = Boolean(worksheets && worksheets.length > 1 && !sheetName);
  const job = useMemo(() => active && velocity?.file && supplier?.file && !waitingForInspection && !waitingForSheet
    ? { type: 'build' as const, velocity: velocity.file, supplier: supplier.file, sheetName, options: { ...settings, branding } }
    : undefined, [active, velocity, supplier, sheetName, settings, branding, waitingForInspection, waitingForSheet]);
  const [completion, setCompletion] = useState<{ job: typeof job; worker?: ForecastWorker; summary?: ForecastSummary; error?: string }>();
  const [download, setDownload] = useState<{ worker: ForecastWorker; pending?: boolean; error?: string }>();
  const currentWorker = useRef<ForecastWorker>(undefined);
  const current = job && completion?.job === job ? completion : undefined;
  const result = current?.summary;
  const worker = current?.worker;
  const downloadState = download?.worker === worker ? download : undefined;

  useEffect(() => {
    if (!active || !workbook || !waitingForInspection) return;
    let cancelled = false;
    let inspector: ForecastWorker | undefined;
    async function inspect(file: File) {
      try {
        inspector = new ForecastWorker();
        const names = await inspector.request({ type: 'worksheets', file });
        if (!cancelled) setInspection({ workbook: file, names });
      } catch (error) {
        if (!cancelled) setInspection({ workbook: file, error: error instanceof Error ? error.message : 'This workbook could not be opened.' });
      } finally {
        inspector?.terminate();
      }
    }
    void inspect(workbook);
    return () => { cancelled = true; inspector?.terminate(); };
  }, [active, workbook, waitingForInspection]);

  useLayoutEffect(() => {
    if (!job) return;
    let cancelled = false;
    let worker: ForecastWorker | undefined;
    const timer = window.setTimeout(async () => {
      try {
        worker = new ForecastWorker();
        currentWorker.current = worker;
        const summary = await worker.request(job);
        if (!cancelled) setCompletion({ job, worker, summary });
      } catch (error) {
        if (!cancelled) setCompletion({ job, error: error instanceof Error ? error.message : 'The forecast could not finish.' });
      }
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      worker?.terminate();
      if (currentWorker.current === worker) currentWorker.current = undefined;
    };
  }, [job]);

  function update(changes: Partial<Draft>) {
    currentWorker.current?.terminate();
    currentWorker.current = undefined;
    setCompletion(undefined);
    setDownload(undefined);
    if ('supplier' in changes) setInspection(undefined);
    setDraft((previous) => ({ ...previous, ...changes }));
  }

  function loadSource(source: Source, files?: FileList) {
    if (files && !files.length) return;
    const [file] = files ?? [];
    const selection = !files ? undefined : files.length === 1 && SOURCES[source].extensions.test(file.name) ? { file }
      : { error: source === 'velocity' ? 'Choose one .csv file.' : 'Choose one .csv or .xlsx file.' };
    update({ [source]: selection, ...(source === 'supplier' ? { sheet: undefined } : {}) });
  }

  function loadDemo() {
    const demo = reorderForecastDemo();
    const demoFile = ({ filename, bytes }: typeof demo.velocity): Slot =>
      ({ file: new File([bytes.slice().buffer], filename, { type: 'text/csv' }), synthetic: true });
    update({ velocity: demoFile(demo.velocity), supplier: demoFile(demo.supplier), sheet: undefined, settings: DEFAULTS });
  }

  async function save(artifact: ForecastArtifact) {
    if (!worker || currentWorker.current !== worker || downloadState?.pending) return;
    setDownload({ worker, pending: true });
    try {
      const file = await worker.request({ type: 'download', artifact });
      if (currentWorker.current === worker) {
        downloadFile(file.filename, file.bytes, file.mime);
        setDownload({ worker });
      }
    } catch {
      if (currentWorker.current === worker) setDownload({ worker, error: 'This forecast file could not be downloaded.' });
    }
  }

  const ready = result?.status === 'ready';
  const held = result?.status === 'blocked' || Boolean(current?.error || currentInspection?.error || velocity?.error || supplier?.error);
  const pending = waitingForInspection || Boolean(job && !current);
  let status = 'Choose both source files or try the seasonal demo.';
  if (ready) status = 'Replenishment forecast ready.';
  else if (held) status = 'HOLD — Review the forecast input checks.';
  else if (waitingForInspection) status = 'Reading visible supplier worksheets locally…';
  else if (waitingForSheet) status = 'Choose a visible supplier worksheet to calculate the forecast.';
  else if (pending) status = 'Calculating the forecast locally…';
  useGuidedProgress(active, guidedProgress({ ready, pending, blocked: held,
    downloadLabel: 'the PO-ready thresholds and forecast reports',
    setupHint: waitingForSheet ? 'Choose a visible supplier worksheet.' : 'Add the sales velocity and supplier lead-time files or try the seasonal demo.',
    holdReason: 'Review the forecast source lines and day settings before downloading thresholds.' }));

  return (
    <section className="price-section reorder-forecast" aria-labelledby={id} data-testid="reorder-forecast-panel">
      <header className="price-heading">
        <div>
          <h2 id={id}>Lead-Time &amp; Safety Stock</h2>
          <p className="field-help">Forecast reorder points from sales velocity and supplier lead times. Use the thresholds CSV as inventory in Reorder PO Pack.</p>
        </div>
        <button type="button" className="button button-secondary inventory-demo" onClick={loadDemo}>
          Synthetic Seasonal Lead-Time Forecast Demo
        </button>
      </header>
      <div className="price-files inventory-files" role="group" aria-label="Forecast source files">
        {(['velocity', 'supplier'] as const).map((source) => {
          const selection = draft[source];
          return (
            <PriceFileInput key={source} side={`reorder-forecast-${source}`} field={SOURCES[source]}
              inputTestId={`reorder-forecast-${source}-file`} file={selection?.file ? { file: selection.file, synthetic: selection.synthetic } : undefined}
              clearLabel={source === 'velocity' ? 'Clear velocity CSV' : 'Clear supplier lead-time file'}
              message={{ reading: source === 'supplier' && waitingForInspection, error: selection?.error ?? (source === 'supplier' ? currentInspection?.error : undefined) }}
              onLoad={(files) => loadSource(source, files)} onClear={() => loadSource(source)}
              worksheet={source === 'supplier' && Boolean(worksheets?.length) ? (
                <label className="price-sheet">Supplier worksheet
                  <select value={sheetName ?? ''} onChange={(event) => update({ sheet: event.currentTarget.value })}>
                    <option value="" disabled>Choose a visible worksheet</option>
                    {worksheets?.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
              ) : null} />
          );
        })}
      </div>
      <fieldset className="inventory-settings forecast-settings">
        <legend>Forecast defaults</legend>
        <div className="price-fields pricing-fields">
          {SETTINGS.map(([key, label]) => (
            <label key={key}>{label}
              <input type="text" inputMode="numeric" value={settings[key]} aria-describedby={`${id}-defaults`}
                onChange={(event) => update({ settings: { ...settings, [key]: event.currentTarget.value } })} />
            </label>
          ))}
        </div>
        <p className="field-help" id={`${id}-defaults`}>A lead-time row can supply its own day values. Defaults apply to empty or absent fields.</p>
      </fieldset>
      <SignoffBrandingDrawer allowProfileLoad />
      <section className="inventory-review" aria-labelledby={`${id}-review`}>
        <h3 id={`${id}-review`}>Forecast review</h3>
        <p className="delta-state" role="status" data-testid="reorder-forecast-status"
          data-ready={ready} data-held={held}>{status}</p>
        {current?.error ? <p className="file-message file-error" role="alert">{current.error}</p> : null}
        {result && worker ? (
          <>
            {ready ? (
              <>
                {result.availabilityBasis === 'assumed-zero' ? (
                  <p className="inventory-approval">Available Stock is missing from the velocity CSV. This forecast uses 0 available units per SKU. Add current stock before using these thresholds for a purchase order.</p>
                ) : null}
                <ForecastTotals summary={result.summary} />
                <ForecastRows worker={worker} count={result.rowCount} />
              </>
            ) : <ForecastIssues worker={worker} count={result.issueCount}
              velocity={velocity?.file?.name} supplier={supplier?.file?.name} sheet={sheetName} />}
            <div className="export-buttons forecast-downloads" role="group" aria-label="Forecast downloads">
              {DOWNLOADS.map(([artifact, label]) => ready || artifact === 'audit' ? (
                <button key={artifact} type="button" className={`button ${artifact === 'csv' ? 'button-primary' : 'button-secondary'}`}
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
