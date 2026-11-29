import { lazy, Suspense, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ComponentType, DragEvent } from 'react';
import type { RepairSettingsProps } from './RepairSettings';
import type { WorkbenchWorker } from './worker/client';
import type { RepairSummary } from '../core/worker/protocol';
import type {
  ManualCellEdit,
  PlatformId,
  RepairIssue,
  RepairOptions,
} from '../core/types';
import { SHOPIFY_PRICE_UPDATE_PATH } from './seo/navigation';
import { mountSitePath } from './seo/base-path.mjs';
import { CSV_VIEWER_DEMO_HASH } from './seo/demo-intent';
import { GuidedActions, guidedProgress, useGuidedRequest } from './workbench/GuidedExperience';
import { LocalCliCommand } from './workbench/LocalCliCommand';
import type { Results as RepairResults } from './workbench/Results';
import { ModeNavigation } from './workbench/ModeNavigation';
import { useSignoffBranding } from './workbench/SignoffBrandingContext';
import { TabBar } from './workbench/TabBar';
import { downloadFile } from './workbench/downloadFile';
import type { RepairDownload } from './workbench/downloads';
import { useWorkerSession, WorkerStatus } from './workbench/workerSession';

const LateRepairSettings = lazy(() => import('./RepairSettings'));
const CategorizationPanel = lazy(() => import('./workbench/categorization/CategorizationPanel'));

const PLATFORMS = [
  { id: 'shopify-products', label: 'Shopify Products' },
  { id: 'quickbooks-bank', label: 'QuickBooks Bank' },
  { id: 'stripe-paypal', label: 'Stripe / PayPal' },
  { id: 'xero-bank', label: 'Xero Bank CSV' },
  { id: 'freshbooks-expenses', label: 'FreshBooks CSV' },
] as const;

const DEFAULT_OPTIONS: Record<PlatformId, RepairOptions> = {
  'shopify-products': {},
  'quickbooks-bank': { qboLayout: '3col', dateOrder: 'auto', qboCreditDebit: 'auto' },
  'stripe-paypal': { dateOrder: 'auto', stripePayPalOutput: 'accounting', excludePayPalMemo: false, stripePayPalFeeConvention: 'auto' },
  'xero-bank': { dateOrder: 'auto' },
  'freshbooks-expenses': { dateOrder: 'auto' },
};

export type SourceFile = { filename: string } & ({ sample: true; bytes: Uint8Array } | { sample: false; file: File });

export function Workbench({ initialPlatform, accountingHome = false, active = true, settings: Settings }: {
  initialPlatform: PlatformId;
  accountingHome?: boolean;
  active?: boolean;
  settings?: ComponentType<RepairSettingsProps>;
}) {
  const { branding } = useSignoffBranding();
  const id = useId();
  const [platform, setPlatform] = useState(initialPlatform);
  const [source, setSource] = useState<SourceFile | null>(null);
  const [platformOptions, setPlatformOptions] = useState(DEFAULT_OPTIONS);
  const [edits, setEdits] = useState<ManualCellEdit[]>([]);
  const [sourceVersion, setSourceVersion] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState('');
  const [confirmedSuggestion, setConfirmedSuggestion] = useState(false);
  const [categorizationOpened, setCategorizationOpened] = useState(false);
  const [categorizationOpen, setCategorizationOpen] = useState(false);
  const categorizationDrawer = useRef<HTMLDetailsElement>(null);
  const request = useGuidedRequest();
  const loaded = useRef<{ source: SourceFile; worker: WorkbenchWorker } | null>(null);
  const sampleAttempt = useRef(0);
  const { run, invalidate, reset, cancel, resume, paused, progress, error, finished } = useWorkerSession();
  const options = platformOptions[platform];
  const isXero = platform === 'xero-bank';
  const isFreshBooks = platform === 'freshbooks-expenses';
  const inputs = useMemo(() => ({ source, platform, options, edits }), [source, platform, options, edits]);
  const [report, setReport] = useState<{
    result: RepairSummary; worker: WorkbenchWorker; inputs: typeof inputs; Results: typeof RepairResults;
  } | null>(null);
  const current = !paused && report?.inputs === inputs;
  const suggestions = !current || source?.sample ? [] : report?.result.suggestions ?? [];
  const checked = current ? report.result : null;

  useLayoutEffect(() => {
    if (!categorizationDrawer.current || request?.task.mode !== 'repair') return;
    const open = request.task.subMode === 'categorize';
    categorizationDrawer.current.open = open;
    setCategorizationOpen(open);
    if (open) setCategorizationOpened(true);
  }, [request]);

  useEffect(() => {
    const { source, platform, options, edits } = inputs;
    if (!source || paused) return;
    void run(async ({ worker, progress: update, isCurrent }) => {
      if (loaded.current?.worker !== worker || loaded.current.source !== source) {
        await worker.request({ type: 'loadRepair', file: source.sample ? source : source.file }, update);
        if (!isCurrent()) throw new Error('The file selection changed.');
        loaded.current = { worker, source };
      }
      const [result, { Results }] = await Promise.all([
        worker.request({ type: 'repair', platform, options, edits }, update),
        import('./workbench/Results'),
      ]);
      return { result, Results };
    }, ({ result, Results }, worker) => setReport({ result, worker, inputs, Results }), 'repairing');
  }, [inputs, paused, run]);

  function replaceSource(next: SourceFile | null) {
    sampleAttempt.current += 1;
    reset();
    setReport(null);
    setSource(next);
    setEdits([]);
    setFileError('');
    setConfirmedSuggestion(false);
    setSourceVersion((version) => version + 1);
  }

  async function openSample(live: boolean) {
    const attempt = ++sampleAttempt.current;
    const { getCsvViewerSample, getLiveSample, getSample } = await import('./workbench/samples');
    const viewer = live && request?.demoHash === CSV_VIEWER_DEMO_HASH;
    if (attempt !== sampleAttempt.current) return;
    if (viewer) selectPlatform('shopify-products');
    replaceSource({ ...(viewer ? getCsvViewerSample() : live ? getLiveSample(platform) : getSample(platform)), sample: true });
  }

  function selectPlatform(next: PlatformId) {
    if (next === platform) return;
    sampleAttempt.current += 1;
    if (source?.sample) replaceSource(null);
    else {
      invalidate();
      setEdits([]);
    }
    setPlatform(next);
  }

  function loadFile(files: FileList) {
    if (!files.length) return;
    if (files.length !== 1 || !/\.csv$/i.test(files[0].name)) {
      replaceSource(null);
      setFileError('Choose one file with a .csv extension.');
      return;
    }
    replaceSource({ file: files[0], filename: files[0].name, sample: false });
  }

  function dropFile(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setDragging(false);
    void loadFile(event.dataTransfer.files);
  }

  function updateOption<K extends keyof RepairOptions>(key: K, value: RepairOptions[K]) {
    invalidate();
    setPlatformOptions((current) => ({ ...current, [platform]: { ...current[platform], [key]: value } }));
  }

  function saveEdit(issue: RepairIssue, value: string) {
    const { row, column } = issue;
    invalidate();
    setEdits((current) => [
      ...current.filter((edit) => edit.row !== row || edit.column !== column),
      { row, column, value },
    ]);
  }

  function download(format: RepairDownload) {
    if (!current || progress || (format === 'repair-csv' && !report.result.canDownload)) return;
    void run(
      ({ worker, progress: update }) => worker.request({
        type: 'download', format, ...(format === 'repair-bookkeeper-html' && branding ? { branding } : {}),
      }, update),
      ({ filename, bytes, mime }) => downloadFile(filename, bytes, mime),
      'exporting',
    );
  }

  return (
    <section className="workbench" aria-label="CSV repair workbench">
      <div className="workbench-input">
        {accountingHome ? null : <ModeNavigation current="repair" />}
        <div className="workbench-platforms">
          <h2>Choose a platform</h2>
          <TabBar
            id={id}
            label="Import platform"
            items={PLATFORMS}
            active={platform}
            onChange={selectPlatform}
            className="platform-tabs"
            sharedPanel
          />
        </div>
        <div
          className="workbench-platform-panel"
          role="tabpanel"
          id={`${id}-panel`}
          aria-labelledby={`${id}-${platform}-tab`}
        >
          <div className="workbench-file">
            <h2 id={`${id}-file-heading`} tabIndex={-1}>Add a CSV file</h2>
            <div
              className="drop-zone"
              data-dragging={dragging}
              onDragOver={(event) => {
                if (!event.dataTransfer.types.includes('Files')) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'copy';
                setDragging(true);
              }}
              onDragLeave={(event) => {
                if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                  setDragging(false);
                }
              }}
              onDrop={dropFile}
            >
              <span className="file-symbol" aria-hidden="true">↑</span>
              <p>Drop a CSV file here</p>
              <div className="file-picker">
                <input
                  className="sr-only"
                  id={`${id}-file`}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(event) => {
                    const input = event.currentTarget;
                    if (input.files) void loadFile(input.files);
                    input.value = '';
                  }}
                />
                <label className="button button-primary" htmlFor={`${id}-file`}>Choose CSV file</label>
              </div>
            </div>
            <GuidedActions taskId="repair" active={active && !categorizationOpen}
              onDemo={() => void openSample(true)}
              progress={guidedProgress({
                blocked: Boolean(fileError || error || paused || (checked && !checked.canDownload)),
                pending: Boolean(source && !checked && !error && !paused),
                ready: checked?.canDownload, warnings: Boolean(checked && (checked.warnings || checked.needsManualReviewCount)),
                changeCount: checked ? checked.fixed + checked.manuallyEdited : undefined,
                downloadLabel: 'the repaired CSV',
                holdReason: fileError || error || (paused ? 'Resume the file check to continue.' : undefined),
              })}>
              {checked?.canDownload && !checked.warnings && !checked.needsManualReviewCount ? (
                <button className="button button-primary button-small guided-ready" type="button" disabled={Boolean(progress)}
                  onClick={() => download('repair-csv')}>Save checked CSV</button>
              ) : null}
            </GuidedActions>
            <div className="workbench-file-actions">
              <button
                className="sample-button"
                type="button"
                onClick={() => void openSample(false)}
              >
                {isXero ? 'Load Synthetic Xero Balance Break Demo'
                  : isFreshBooks ? 'Load Synthetic FreshBooks Sample'
                    : 'Try a Broken Sample CSV'}
              </button>
              {source ? (
                <div className="selected-file">
                  <span title={source.filename}>{source.filename}</span>
                  <button className="text-button" type="button" onClick={() => { replaceSource(null); document.getElementById(`${id}-file`)?.focus(); }}>Clear file</button>
                </div>
              ) : null}
            </div>
            <WorkerStatus progress={progress} paused={paused} finished={finished} error={error} focusHeading={`${id}-file-heading`}
              onCancel={() => { setReport(null); cancel(); }} onResume={resume} />
            {fileError ? <p className="file-message file-error" role="alert">{fileError}</p> : null}
            {suggestions.length && !confirmedSuggestion ? (
              <div className="platform-suggestion" role="region" aria-label="Platform suggestion">
                <p role="status">{suggestions.length > 1 ? 'These headers fit more than one platform. Confirm which format you want to use.' : `The headers look like ${suggestions[0].provider}. Use this suggestion to confirm your platform.`}</p>
                <div>
                  {suggestions.map(({ platform: suggested, provider }) => (
                    <button type="button" key={suggested} className="button button-secondary button-small" onClick={() => {
                      selectPlatform(suggested);
                      setConfirmedSuggestion(true);
                      document.getElementById(`${id}-${suggested}-tab`)?.focus();
                    }}>Use {provider}</button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          <aside className="workbench-sidebar" aria-label="Privacy and import settings">
            <div className="privacy-note">
              <span className="privacy-symbol" aria-hidden="true" />
              <div>
                <p><strong>100% Local in Your Browser</strong></p>
                <p>Your CSV never leaves this device. Verify in the DevTools Network tab.</p>
              </div>
            </div>
            {platform !== 'shopify-products' ? (
              Settings
                ? <Settings platform={platform} options={options} id={id} updateOption={updateOption} />
                : <Suspense><LateRepairSettings platform={platform} options={options} id={id} updateOption={updateOption} /></Suspense>
            ) : (
              <div className="platform-note">
                <h3>Shopify Products CSV</h3>
                <p>Check product headers, variant prices, duplicate SKUs, and image URLs before importing.</p>
                <a className="text-button" href={mountSitePath(SHOPIFY_PRICE_UPDATE_PATH, import.meta.env.BASE_URL)}>Compare a supplier price sheet</a>
              </div>
            )}
          </aside>
        </div>
      </div>
      {report ? (
        <report.Results
          key={`${platform}-${sourceVersion}`}
          result={report.result}
          worker={report.worker}
          current={current}
          busy={Boolean(progress)}
          guardEnabled={options.formulaGuard ?? false}
          onEdit={saveEdit}
          onGuard={(enabled) => updateOption('formulaGuard', enabled)}
          onDownload={download}
        />
      ) : null}
      <div className="workbench-utilities">
        <div className="price-section local-cli-section">
          <LocalCliCommand mode="repair" getArguments={() => [
            '--platform', platform, 'source.csv',
            ...(options.dateOrder ? ['--date-order', options.dateOrder] : []),
            ...(options.qboLayout ? ['--qbo-layout', options.qboLayout] : []),
            ...(options.qboCreditDebit ? ['--qbo-credit-debit', options.qboCreditDebit] : []),
            ...(options.stripePayPalOutput ? ['--stripe-paypal-output', options.stripePayPalOutput] : []),
            ...(options.stripePayPalFeeConvention ? ['--stripe-paypal-fee-convention', options.stripePayPalFeeConvention] : []),
            ...(options.excludePayPalMemo ? ['--exclude-paypal-memo'] : []),
            ...(options.formulaGuard ? ['--formula-guard'] : []),
          ]}>
            {edits.length ? <p className="field-help">Browser cell corrections stay in this session. Apply those corrections to a local copy of the source before replaying it.</p> : null}
          </LocalCliCommand>
        </div>
        {accountingHome ? (
          <details className="categorization-drawer" ref={categorizationDrawer} onToggle={(event) => {
            if (event.target !== event.currentTarget) return;
            setCategorizationOpen(event.currentTarget.open);
            if (event.currentTarget.open) setCategorizationOpened(true);
          }}>
            <summary data-testid="categorization-toggle">Auto-Categorize Rules</summary>
            {categorizationOpened ? (
              <Suspense fallback={<p className="field-help" role="status">Opening auto-categorization…</p>}>
                <CategorizationPanel active={active && categorizationOpen}
                  currentSource={current && source && platform !== 'shopify-products' && platform !== 'freshbooks-expenses'
                  && report.result.canDownload && !report.result.warnings && !report.result.needsManualReviewCount
                  && !report.result.removedRowCount && !edits.length ? { source, headers: report.result.sourceHeaders } : null} />
              </Suspense>
            ) : null}
          </details>
        ) : null}
      </div>
    </section>
  );
}
