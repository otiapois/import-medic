import { lazy, Suspense, useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ColumnSelection, ColumnSuggestions, DiffIssue } from '../../core/shopify-price-diff/types';
import type { SupplierRecipe } from '../../core/shopify-price-diff/recipe';
import type { StorePlatform, WorkspaceProfile } from '../../core/shopify-price-diff/workspace-profile';
import type { ImportPlatform } from '../../core/verify-import/inspector';
import type { WorkbenchWorker } from '../worker/client';
import type { BaselineMeta, BomMeta, SupplierMeta } from '../../core/worker/protocol';
import { GuidedActions, guidedProgress, useGuidedRequest } from './GuidedExperience';
import type { VerifyView } from './VerifyImportPanel';
import { ModeNavigation } from './ModeNavigation';
import { PriceFileInput } from './PriceFileInput';
import type { MappingField } from './supplierRecipe';
import { TabBar } from './TabBar';
import { useWorkerSession, WorkerStatus } from './workerSession';
import { PRICE_UPDATE_PLATFORMS, WorkspaceProfileControls } from './WorkspaceProfile';
import { useUiLocale } from '../i18n/useUiLocale';

const loadPriceFileDetails = () => import('./PriceFileDetails');
const ConfirmPlatformChange = lazy(() => loadPriceFileDetails().then(({ ConfirmPlatformChange }) => ({ default: ConfirmPlatformChange })));
const PricePlatformNotes = lazy(() => loadPriceFileDetails().then(({ PricePlatformNotes }) => ({ default: PricePlatformNotes })));
const TargetPriceList = lazy(() => loadPriceFileDetails().then(({ TargetPriceList }) => ({ default: TargetPriceList })));
const SupplierWorksheet = lazy(() => loadPriceFileDetails().then(({ SupplierWorksheet }) => ({ default: SupplierWorksheet })));
const SupplierFileDetails = lazy(() => loadPriceFileDetails().then(({ SupplierFileDetails }) => ({ default: SupplierFileDetails })));
const BomFileDetails = lazy(() => loadPriceFileDetails().then(({ BomFileDetails }) => ({ default: BomFileDetails })));
const PriceDiffIssues = lazy(() => loadPriceFileDetails().then(({ PriceDiffIssues }) => ({ default: PriceDiffIssues })));
const PriceStudioAuxiliary = lazy(() => import('./PriceStudioAuxiliary'));

const STUDIO_MODES = [
  { id: 'build', label: 'Build Update' },
  { id: 'verify', label: 'Verify Update / Rollback CSV' },
  { id: 'campaign', label: 'Sale Campaign Pack' },
  { id: 'delta', label: 'Supplier Delta' },
  { id: 'migrate', label: 'Migrate Catalog' },
  { id: 'inventory-sync', label: 'Inventory Sync' },
] as const;

type StudioMode = typeof STUDIO_MODES[number]['id'];
type PairMode = 'build' | 'campaign';

const FILE_FIELDS = {
  baseline: {
    title: 'Shopify baseline export',
    formats: 'Drop a Shopify product CSV',
    label: 'Choose Shopify baseline CSV',
    accept: '.csv',
    extension: /\.csv$/i,
    invalid: 'Choose one Shopify baseline file with a .csv extension.',
  },
  supplier: {
    title: 'Supplier price sheet',
    formats: 'Drop a supplier CSV or XLSX',
    label: 'Choose supplier price sheet',
    accept: '.csv,.xlsx',
    extension: /\.(csv|xlsx)$/i,
    invalid: 'Choose one supplier file with a .csv or .xlsx extension.',
  } as const,
};

const DEMO_LABELS = {
  shopify: 'Load Synthetic Agency Demo',
  woocommerce: 'Load Synthetic WooCommerce Demo',
  bigcommerce: 'Load Synthetic BigCommerce Demo',
} as const;

type FileSide = keyof typeof FILE_FIELDS;
export type LocalFile = { file: File; synthetic: boolean; kitDemo?: true };
export type SupplierInput = { file?: LocalFile; recipeFile?: File; sheetChoice?: string; error?: string };
export type LoadedSupplier = { file: File; sheetName: string | undefined; firstVisibleSheet?: true; meta: SupplierMeta };

export interface GeneratedPairSource {
  platform: ImportPlatform;
  market?: ShopMarket;
  baseline: File;
  load: () => Promise<{ update: File; rollback: File }>;
}

type ShopMarket = NonNullable<BaselineMeta['markets']>[number];

export interface PriceMapping {
  sheetIndex: number;
  sheetMissing: boolean;
  recipeBlocked: boolean;
  suggestions: ColumnSuggestions;
  selection: ColumnSelection;
  diagnostics: string[];
  missing: MappingField[];
  remapped: boolean;
}

export interface RecipeLoad {
  recipe: SupplierRecipe | null;
  recipeErrors: string[];
}

export interface PreparedSupplier extends RecipeLoad {
  supplier?: SupplierMeta;
  mapping?: PriceMapping;
}

export interface ReviewSource extends RecipeLoad {
  id: string;
  label: string;
  labelOverride?: string;
  filename: string;
  worksheet?: string;
  mapping: PriceMapping;
  headers: readonly string[];
  issues: readonly DiffIssue[];
}

export interface MappingDraft {
  selection: ColumnSelection;
  remapped: boolean;
  unresolved: readonly MappingField[];
}

export type MappingDrafts = Readonly<Record<string, MappingDraft>>;

export interface PreparedFiles {
  baseline?: BaselineMeta;
  bom?: BomMeta;
  suppliers: Readonly<Record<string, PreparedSupplier>>;
  fileChecksBlocked: boolean;
}

export interface PriceStudioCache {
  worker: WorkbenchWorker;
  baseline?: BaselineMeta;
  bom?: BomMeta;
  suppliers: Map<string, LoadedSupplier>;
}

const PRIMARY = 'primary';


export function PriceDiffWorkbench({ characterKeys }: { characterKeys: boolean }) {
  const heading = useId();
  const request = useGuidedRequest();
  const { locale, t } = useUiLocale();
  const [mode, setMode] = useState<StudioMode>('build');
  const [verifyVisited, setVerifyVisited] = useState(false);
  const [verifyView, setVerifyView] = useState<VerifyView>('verify');
  const [campaignVisited, setCampaignVisited] = useState(false);
  const [deltaVisited, setDeltaVisited] = useState(false);
  const [migrationVisited, setMigrationVisited] = useState(false);
  const [inventoryVisited, setInventoryVisited] = useState(false);
  const [pairMode, setPairMode] = useState<PairMode>('build');
  const [buildPair, setBuildPair] = useState<GeneratedPairSource | null>(null);
  const [campaignPair, setCampaignPair] = useState<GeneratedPairSource | null>(null);
  const [buildPlatform, setBuildPlatform] = useState<ImportPlatform>('shopify');
  const [amazonBatchStarted, setAmazonBatchStarted] = useState(false);
  const [marketName, setMarketName] = useState<string>();
  const [targetChanged, setTargetChanged] = useState(false);
  const [pendingPlatform, setPendingPlatform] = useState<ImportPlatform | null>(null);
  const platformControls = useRef<HTMLDivElement>(null);
  const [profile, setProfile] = useState<WorkspaceProfile | null>(null);
  const [profileRevision, setProfileRevision] = useState(0);
  const [baselineField, setBaselineField] = useState(FILE_FIELDS.baseline);
  const [baselineFile, setBaselineFile] = useState<LocalFile>();
  const [baselineError, setBaselineError] = useState('');
  const [bomFile, setBomFile] = useState<LocalFile>();
  const [bomError, setBomError] = useState('');
  const [bomOpen, setBomOpen] = useState(false);
  const bomDisclosure = useRef<HTMLDetailsElement>(null);
  const [supplierInputs, setSupplierInputs] = useState<Record<string, SupplierInput>>({ [PRIMARY]: {} });
  const [order, setOrder] = useState<string[]>([PRIMARY]);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<MappingDrafts>({});
  const nextSupplier = useRef(2);
  const demoAttempt = useRef(0);
  const [validWorker, setValidWorker] = useState(false);
  const loaded = useRef<PriceStudioCache | null>(null);
  const imported = useRef(new WeakMap<File, RecipeLoad>());
  const session = useWorkerSession();
  const { run, invalidate, reset, cancel, resume, paused, progress, error, finished } = session;
  const inputs = useMemo(() => ({ baselineFile, bomFile, bomError, supplierInputs }), [baselineFile, bomFile, bomError, supplierInputs]);
  const [prepared, setPrepared] = useState<{
    data: PreparedFiles;
    inputs: typeof inputs;
    worker: WorkbenchWorker;
    review: typeof import('./preparePriceFiles').reviewSourcesFor;
    Review: typeof import('./preparePriceFiles').PreparedPriceReview;
  } | null>(null);
  const active = prepared?.inputs === inputs ? prepared.data : null;
  const busy = Boolean(progress) || paused;
  const multiple = order.length > 1;
  const amazon = buildPlatform === 'amazon';
  const platform: StorePlatform = buildPlatform === 'amazon' ? 'shopify' : buildPlatform;
  const platformLabel = PRICE_UPDATE_PLATFORMS[buildPlatform];
  const woo = platform === 'woocommerce';
  const bigCommerce = platform === 'bigcommerce';
  const usingKitDemo = baselineFile?.kitDemo;
  const markets = active?.baseline?.markets;
  const market = markets?.find(({ name }) => name === marketName);

  useEffect(() => {
    const { baselineFile, bomFile, supplierInputs } = inputs;
    const entries = Object.entries(supplierInputs);
    if (paused || (!baselineFile && !bomFile && !entries.some(([, { file, recipeFile }]) => file || recipeFile))) return;
    void run(async task => {
      const { preparePriceFiles, reviewSourcesFor, PreparedPriceReview } = await import('./preparePriceFiles');
      if (!task.isCurrent()) throw new Error('The price files changed.');
      const data = await preparePriceFiles(task, inputs, platform, loaded, imported);
      return { data, review: reviewSourcesFor, Review: PreparedPriceReview };
    }, ({ data, review, Review }, worker) => {
      setPrepared((previous) => ({ data: previous?.inputs === inputs ? previous.data : data, inputs, worker, review, Review }));
      setValidWorker(true);
    }, baselineFile || bomFile || entries.some(([, { file }]) => file) ? 'reading' : 'parsing');
  }, [inputs, paused, platform, run]);

  function clearPriceReport(reloadFiles: boolean, duringRead = false) {
    demoAttempt.current += 1;
    setBuildPair(null);
    if (reloadFiles) {
      reset();
      setValidWorker(false);
      loaded.current = null;
      setPrepared(null);
      return;
    }
    // A label or order change is applied when the pending file read completes.
    // Invalidating the shared session during that read would discard its result.
    if ((!active && !duringRead) || !validWorker) return;
    invalidate();
    void prepared?.worker.request({ type: 'invalidatePrice' }).catch(() => undefined);
  }

  function updateSupplier(id: string, change: Partial<SupplierInput>, reloadFile: boolean) {
    clearPriceReport(reloadFile, true);
    setDrafts(({ [id]: removed, ...remaining }) => remaining);
    setSupplierInputs((previous) => ({ ...previous, [id]: { ...previous[id], ...change } }));
  }

  function replaceBaseline(file: LocalFile | undefined) {
    clearPriceReport(true);
    setDrafts({});
    setMarketName(undefined);
    setTargetChanged(false);
    setBaselineFile(file);
  }

  function load(side: FileSide, choices: FileList, supplierId?: string) {
    if (!choices.length) return;
    const file = choices[0];
    const field = side === 'baseline' ? baselineField : FILE_FIELDS.supplier;
    const correct = choices.length === 1 && field.extension.test(file.name);
    const next = correct ? { file, synthetic: false } : undefined;
    const error = correct ? '' : field.invalid;
    if (supplierId) {
      setLabels(({ [supplierId]: removed, ...remaining }) => remaining);
      updateSupplier(supplierId, { file: next, sheetChoice: undefined, error }, true);
    } else {
      setBaselineError(error);
      replaceBaseline(next);
    }
  }

  function replaceBom(file: LocalFile | undefined, error = '') {
    clearPriceReport(true);
    setBomFile(file);
    setBomError(error);
  }

  function resetBatch() {
    clearPriceReport(true);
    setDrafts({});
    setMarketName(undefined);
    setTargetChanged(false);
    setBaselineError('');
    setBomFile(undefined);
    setBomError('');
    if (bomDisclosure.current) bomDisclosure.current.open = false;
    setLabels({});
    setOrder([PRIMARY]);
  }

  async function switchPlatform(next: ImportPlatform) {
    const attempt = ++demoAttempt.current;
    const field = next === 'woocommerce' || next === 'bigcommerce'
      ? { ...FILE_FIELDS.baseline, ...(await loadPriceFileDetails()).otherBaselineFields[next] }
      : FILE_FIELDS.baseline;
    if (attempt !== demoAttempt.current) return;
    resetBatch();
    setBaselineField(field);
    setBaselineFile(undefined);
    setSupplierInputs({ [PRIMARY]: {} });
    setProfile(null);
    setAmazonBatchStarted(false);
    setPendingPlatform(null);
    setBuildPlatform(next);
    platformControls.current?.querySelector<HTMLButtonElement>(`[data-platform="${next}"]`)?.focus({ preventScroll: true });
  }

  function choosePlatform(next: ImportPlatform) {
    if (buildPlatform === next) {
      demoAttempt.current += 1;
      setPendingPlatform(null);
    }
    else if (amazonBatchStarted || baselineFile || bomFile || bomError || profile || Object.values(supplierInputs).some(({ file, recipeFile }) => file || recipeFile)) setPendingPlatform(next);
    else void switchPlatform(next);
  }

  async function loadDemo(guided = false) {
    const attempt = ++demoAttempt.current;
    const { priceStudioDemo } = await import('./priceStudioDemos');
    if (attempt !== demoAttempt.current) return;
    resetBatch();
    const demo = priceStudioDemo(platform, guided);
    setBaselineFile({ file: demo.baseline, synthetic: true });
    setSupplierInputs({ [PRIMARY]: { file: { file: demo.supplier, synthetic: true } } });
  }

  async function loadKitDemo() {
    const attempt = ++demoAttempt.current;
    const { kitBomDemo } = await import('./kitBomDemo');
    if (attempt !== demoAttempt.current) return;
    resetBatch();
    const demo = kitBomDemo(platform);
    setBaselineFile(demo.baseline);
    setSupplierInputs({ [PRIMARY]: { file: demo.supplier } });
    setBomFile(demo.bom);
    setDrafts({ [PRIMARY]: demo.draft });
    if (bomDisclosure.current) bomDisclosure.current.open = true;
  }

  function addSupplier() {
    if (order.length >= 3) return;
    clearPriceReport(false);
    const id = `supplier-${nextSupplier.current++}`;
    setSupplierInputs((previous) => ({ ...previous, [id]: {} }));
    setOrder((previous) => [...previous, id]);
  }

  function moveSupplier(index: number, direction: -1 | 1) {
    clearPriceReport(false);
    setOrder((previous) => {
      const next = [...previous];
      [next[index], next[index + direction]] = [next[index + direction], next[index]];
      return next;
    });
  }

  function clearSupplier(id: string) {
    setLabels(({ [id]: removed, ...remaining }) => remaining);
    if (multiple) {
      clearPriceReport(true);
      setDrafts(({ [id]: removed, ...remaining }) => remaining);
      setSupplierInputs(({ [id]: removed, ...remaining }) => remaining);
      setOrder((previous) => previous.filter((supplierId) => supplierId !== id));
      document.getElementById(heading)?.focus({ preventScroll: true });
    } else {
      updateSupplier(id, { file: undefined, sheetChoice: undefined, error: undefined }, true);
    }
  }

  const review = prepared?.review;
  const reviewSources = useMemo(() => active && review ? review(active, labels, order, profile) : null, [active, labels, order, profile, review]);

  function applyProfile(value: WorkspaceProfile, withWorkspaceDefaults: typeof import('./workspace-defaults').withWorkspaceDefaults) {
    clearPriceReport(false);
    setDrafts((previous) => Object.fromEntries(Object.entries(previous).map(([id, draft]) => [id,
      supplierInputs[id]?.recipeFile ? draft : { ...draft, selection: withWorkspaceDefaults(draft.selection, value) },
    ])));
    setProfile(value);
    setProfileRevision((revision) => revision + 1);
  }

  const profileSelection = drafts[order[0]]?.selection ?? reviewSources?.[0].mapping.selection;
  const targetSelector = markets?.length ? (
    <Suspense>
      <TargetPriceList heading={heading} markets={markets} market={market} onChange={(name, clearMarketConfirmations) => {
        clearPriceReport(false);
        setTargetChanged(true);
        setMarketName(name);
        setDrafts(clearMarketConfirmations);
      }} />
    </Suspense>
  ) : null;

  function changeMode(next: StudioMode) {
    setMode(next);
    if (next === 'verify') setVerifyVisited(true);
    if (next === 'build' || next === 'campaign') setPairMode(next);
    if (next === 'campaign') setCampaignVisited(true);
    if (next === 'delta') setDeltaVisited(true);
    if (next === 'migrate') setMigrationVisited(true);
    if (next === 'inventory-sync') setInventoryVisited(true);
  }

  const openGuidedMode = useEffectEvent((next: StudioMode, subMode?: string) => {
    changeMode(next);
    if (next === 'build' && (subMode === 'shopify' || subMode === 'amazon')) choosePlatform(subMode);
    if (next === 'verify') setVerifyView(subMode === 'hygiene' || subMode === 'salla-zid' ? subMode : 'verify');
  });

  useLayoutEffect(() => {
    if (!request) return;
    const { mode, subMode } = request.task;
    for (const item of STUDIO_MODES) {
      if (item.id === mode) {
        openGuidedMode(item.id, subMode);
        break;
      }
    }
  }, [request]);

  function openCampaignVerification() {
    setVerifyView('verify');
    changeMode('verify');
    document.getElementById(`${heading}-verify-tab`)?.focus({ preventScroll: true });
  }

  const pairSource = pairMode === 'campaign' ? campaignPair : buildPair;
  const workbenchLabels = {
    build: '{platform} Safe Price Update workbench', verify: 'Verify Before Import workbench', campaign: 'Sale Campaign Pack workbench',
    delta: 'Supplier Delta workbench', migrate: 'Catalog migration workbench',
    'inventory-sync': 'Inventory Sync workbench',
  } as const;

  return (
    <section className="workbench price-workbench" aria-label={t(workbenchLabels[mode], { platform: platformLabel })}>
      <div className="workbench-input price-studio-top">
        <ModeNavigation current="price" />
        <TabBar id={heading} label={t('Price Update Studio mode')} items={STUDIO_MODES.map(item => ({ ...item, label: t(item.label) }))} active={mode} className="price-studio-tabs"
          onChange={changeMode} />
      </div>
      <div id={`${heading}-build-panel`} role="tabpanel" aria-labelledby={`${heading}-build-tab`} hidden={mode !== 'build'}>
        <div className="workbench-input price-studio-pane">
          <div className="price-section price-build-platform">
            <div className="price-store-platform">
              <span id={`${heading}-platform`}>{t('Store platform')}</span>
              <div className="price-platform-toggle" role="group" aria-labelledby={`${heading}-platform`} ref={platformControls}>
                {(Object.keys(PRICE_UPDATE_PLATFORMS) as ImportPlatform[]).map((option) => (
                  <button key={option} type="button" data-platform={option} aria-pressed={buildPlatform === option}
                    onClick={() => choosePlatform(option)}>{PRICE_UPDATE_PLATFORMS[option]}</button>
                ))}
              </div>
            </div>
            {pendingPlatform ? <Suspense>
              <ConfirmPlatformChange target={PRICE_UPDATE_PLATFORMS[pendingPlatform]} amazon={amazon}
                onConfirm={() => void switchPlatform(pendingPlatform)} onCancel={() => {
                  platformControls.current?.querySelector<HTMLButtonElement>(`[data-platform="${buildPlatform}"]`)?.focus({ preventScroll: true });
                  setPendingPlatform(null);
                }} />
            </Suspense> : null}
          </div>
          {amazon ? (
            <Suspense>
              <PriceStudioAuxiliary mode="amazon" active={mode === 'build'} onBatchStarted={setAmazonBatchStarted} onPairAvailable={setBuildPair} />
            </Suspense>
          ) : null}
          {!amazon ? <div className="price-section price-build-files">
            <div className="price-heading">
              <div>
                <h2 id={heading} tabIndex={-1}>{multiple ? t('Add your {platform} baseline and supplier sheets', { platform: platformLabel }) : t('Add your two price files')}</h2>
                <p className="field-help">{multiple
                  ? 'Add up to three supplier sheets. The order applies when you prefer the first or last supplier. Files stay in this browser.'
                  : `Use a current ${platformLabel} product export and a supplier price sheet. Both files stay in this browser.`}</p>
              </div>
              <button type="button" className="button button-secondary" onClick={() => void loadDemo()}>{t(DEMO_LABELS[platform])}</button>
            </div>
            <GuidedActions taskId="price-update" active={mode === 'build'} onDemo={() => void loadDemo(true)}
              progress={reviewSources ? undefined : guidedProgress({
                blocked: Boolean(baselineError || bomError || error || paused ||
                  active?.fileChecksBlocked ||
                  Object.values(supplierInputs).some(({ error }) => error)),
                pending: Boolean(progress),
                holdReason: baselineError || bomError || error || (paused ? 'Resume the file check to continue.' : undefined),
                setupHint: baselineFile ? 'Add your supplier sheet to compare store prices.' : 'Add the store export and supplier sheet, or try the demo.',
              })}>
              {buildPair && !busy ? <button className="button button-primary button-small guided-ready" type="button"
                onClick={() => document.querySelector<HTMLElement>('[data-guided-price-export]:not([hidden] *)')?.focus()}>
                {t('Review update and rollback files')}
              </button> : null}
            </GuidedActions>
            {woo || bigCommerce ? <Suspense>
              <PricePlatformNotes platform={woo ? 'woocommerce' : 'bigcommerce'} synthetic={Boolean(!usingKitDemo && baselineFile?.synthetic && supplierInputs[PRIMARY]?.file?.synthetic)} />
            </Suspense> : null}
            <div className="price-files" data-multiple={multiple} role="group" aria-labelledby={heading}>
              <PriceFileInput side="baseline" field={locale === 'en' ? baselineField : {
                ...baselineField, title: t('{platform} baseline export', { platform: platformLabel }),
                label: t('Choose {platform} baseline CSV', { platform: platformLabel }),
                formats: t('Drop a {platform} product CSV', { platform: platformLabel }),
              }} file={baselineFile}
                message={{ reading: Boolean(progress && baselineFile && !active), error: baselineError }}
                onLoad={(choices) => load('baseline', choices)} onClear={() => { setBaselineError(''); replaceBaseline(undefined); }} />
              <div className="price-supplier-area">
                <ol className="price-supplier-stack" aria-label="Supplier sheet order" role="list">
                  {order.map((supplierId, index) => {
                    const { file, sheetChoice, error } = supplierInputs[supplierId];
                    const previous = prepared?.inputs.supplierInputs[supplierId]?.file === file
                      ? prepared?.data.suppliers[supplierId]?.supplier : undefined;
                    const { supplier = previous, mapping, recipe, recipeErrors } = active?.suppliers[supplierId] ?? {};
                    const position = index + 1;
                    const worksheet = supplier || mapping?.sheetMissing || sheetChoice !== undefined ? (
                      <Suspense>
                        <SupplierWorksheet supplier={supplier} mapping={mapping} sheetChoice={sheetChoice}
                          label={multiple ? 'Supplier worksheet ' + position : 'Supplier worksheet'}
                          onChange={(name) => updateSupplier(supplierId, { sheetChoice: name }, false)} />
                      </Suspense>
                    ) : undefined;
                    return (
                      <li key={supplierId}>
                        <PriceFileInput side="supplier" field={{
                          ...FILE_FIELDS.supplier, title: t(FILE_FIELDS.supplier.title), label: t(FILE_FIELDS.supplier.label), formats: t(FILE_FIELDS.supplier.formats),
                        }} position={multiple ? position : undefined} file={file}
                          message={{ reading: Boolean(progress && file && !active), error }}
                          onLoad={(choices) => load('supplier', choices, supplierId)}
                          onClear={multiple ? undefined : () => clearSupplier(supplierId)} worksheet={worksheet}>
                          {supplier || file || multiple || recipe || recipeErrors?.length ? (
                            <Suspense>
                              <SupplierFileDetails supplier={supplier} mapping={mapping} recipe={recipe} recipeErrors={recipeErrors}
                                sheetChoice={sheetChoice} file={file} label={labels[supplierId]} multiple={multiple}
                                position={position} last={index === order.length - 1} reviewReady={Boolean(reviewSources)} busy={busy}
                                onLabel={(label) => {
                                  clearPriceReport(false);
                                  setLabels((previous) => ({ ...previous, [supplierId]: label }));
                                }}
                                onMove={(direction) => moveSupplier(index, direction)} onRemove={() => clearSupplier(supplierId)}
                                onRecipeReset={() => updateSupplier(supplierId, { recipeFile: undefined, sheetChoice: undefined }, false)} />
                            </Suspense>
                          ) : null}
                        </PriceFileInput>
                      </li>
                    );
                  })}
                </ol>
                <button type="button" className="button button-secondary button-small" disabled={order.length >= 3}
                  onClick={addSupplier}>{t('+ Add another supplier sheet')}</button>
                <div className="bom-entry">
                  <details className="bom-input" ref={bomDisclosure} onToggle={(event) => setBomOpen(event.currentTarget.open)}>
                    <summary>Bundle BOM sheet (optional){bomFile ? <span className="bom-attached" aria-hidden="true">Attached</span> : null}</summary>
                    {bomOpen ? (
                      <Suspense>
                        <BomFileDetails file={bomFile} metadata={active?.bom} reading={Boolean(progress && bomFile && !active)}
                          error={bomError} reviewReady={Boolean(reviewSources)} onLoad={replaceBom} onClear={() => replaceBom(undefined)} />
                      </Suspense>
                    ) : null}
                  </details>
                  <button type="button" className="text-button" onClick={() => void loadKitDemo()}>Load Synthetic Kit BOM Demo</button>
                </div>
              </div>
            </div>
            <WorkerStatus progress={progress} paused={paused} finished={finished} error={error} focusHeading={heading} onCancel={() => {
              setValidWorker(false);
              cancel();
            }} onResume={resume} />
            {!reviewSources && active?.baseline?.issues.length ? <Suspense><PriceDiffIssues issues={active.baseline.issues} title="Baseline file checks" /></Suspense> : null}
            {!reviewSources ? targetSelector : null}
            <WorkspaceProfileControls key={platform} platform={platform} profile={profile} selection={profileSelection} onApply={applyProfile} />
          </div> : null}
        </div>
        {!amazon && reviewSources && prepared ? (
          <Suspense fallback={<p role="status">Opening price review…</p>}>
            <prepared.Review key={profileRevision} platform={platform} workspaceCurrency={profile?.storeCurrency} session={session} worker={validWorker && !paused && !bomError ? prepared?.worker ?? null : null}
              sources={reviewSources} baselineIssues={active?.baseline?.issues ?? []} drafts={drafts} setDrafts={setDrafts}
              baselineFile={baselineFile?.file} bom={active?.bom} onPairAvailable={setBuildPair} characterKeys={characterKeys}
              market={market} targetChanged={targetChanged} targetSelector={targetSelector} active={mode === 'build'}
              onRecipe={(supplierId, file) => updateSupplier(supplierId, { recipeFile: file ?? undefined, sheetChoice: undefined }, false)} />
          </Suspense>
        ) : null}
      </div>
      <div id={`${heading}-verify-panel`} role="tabpanel" aria-labelledby={`${heading}-verify-tab`}
        className="workbench-input price-studio-pane" hidden={mode !== 'verify'}>
        {verifyVisited ? (
          <Suspense>
            <PriceStudioAuxiliary mode="verify" pairSource={pairSource} buildPlatform={buildPlatform} active={mode === 'verify'}
              view={verifyView} onViewChange={setVerifyView} />
          </Suspense>
        ) : null}
      </div>
      <div id={`${heading}-campaign-panel`} role="tabpanel" aria-labelledby={`${heading}-campaign-tab`}
        className="workbench-input price-studio-pane" hidden={mode !== 'campaign'}>
        {campaignVisited ? (
          <Suspense>
            <PriceStudioAuxiliary mode="campaign" active={mode === 'campaign'} initialPlatform={platform} onPairAvailable={setCampaignPair} onVerify={openCampaignVerification} />
          </Suspense>
        ) : null}
      </div>
      <div id={`${heading}-delta-panel`} role="tabpanel" aria-labelledby={`${heading}-delta-tab`}
        className="workbench-input price-studio-pane" hidden={mode !== 'delta'}>
        {deltaVisited ? (
          <Suspense><PriceStudioAuxiliary mode="delta" active={mode === 'delta'} /></Suspense>
        ) : null}
      </div>
      <div id={`${heading}-migrate-panel`} role="tabpanel" aria-labelledby={`${heading}-migrate-tab`}
        className="workbench-input price-studio-pane" hidden={mode !== 'migrate'}>
        {migrationVisited ? (
          <Suspense><PriceStudioAuxiliary mode="migrate" active={mode === 'migrate'} /></Suspense>
        ) : null}
      </div>
      <div id={`${heading}-inventory-sync-panel`} role="tabpanel" aria-labelledby={`${heading}-inventory-sync-tab`}
        className="workbench-input price-studio-pane" hidden={mode !== 'inventory-sync'}>
        {inventoryVisited ? (
          <Suspense><PriceStudioAuxiliary mode="inventory-sync" active={mode === 'inventory-sync'} characterKeys={characterKeys} /></Suspense>
        ) : null}
      </div>
    </section>
  );
}
