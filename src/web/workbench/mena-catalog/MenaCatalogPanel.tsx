import { lazy, Suspense, useId, useMemo, useState } from 'react';
import { buildMenaCatalogTrapDemo } from '../../../core/mena-catalog/demo';
import type { MenaCatalogPreset } from '../../../core/mena-catalog/engine';
import { maxMenaCatalogSourceBytes } from '../../../core/mena-catalog/source';
import { useUiLocale } from '../../i18n/useUiLocale';
import { useCatalogWorker } from '../../workers/useCatalogWorker';
import type { CatalogArtifact, CatalogCheck, CatalogSessionClient } from '../../workers/catalogProtocol';
import { downloadFile } from '../downloads';
import { GuidedActions, guidedProgress } from '../GuidedExperience';
import { PriceFileInput } from '../PriceFileInput';
import { MenaCatalogReview } from './MenaCatalogReview';
import './mena-catalog.css';

const WorkerProgressBarSlot = lazy(() => import('../../components/WorkerProgressBarSlot'));

const FIELDS = {
  source: { title: 'New catalog', label: 'Choose new CSV', formats: 'Drop new catalog here', accept: '.csv,text/csv' },
  baseline: { title: 'Previous catalog', label: 'Choose previous CSV', formats: 'Optional · Compare prices', accept: '.csv,text/csv' },
} as const;
const STEPS = ['Pick store and add CSV', 'Read red, yellow and green', 'Download ready files'] as const;

type Source = keyof typeof FIELDS;
type Selection = { file?: File; synthetic?: boolean; error?: 'extension' | 'size' };
type Draft = { preset: MenaCatalogPreset } & Partial<Record<Source, Selection>>;

export default function MenaCatalogPanel({ active }: { active: boolean }) {
  const id = useId();
  const { locale, t } = useUiLocale();
  const [draft, setDraft] = useState<Draft>({ preset: 'salla-v1' });
  const [download, setDownload] = useState<{ worker: CatalogSessionClient; pending?: boolean; error?: boolean }>();
  const { preset, source, baseline } = draft;
  const job = useMemo<CatalogCheck | undefined>(() => active && source?.file && !source.error && !baseline?.error
    ? { type: 'check', preset, source: source.file, baseline: baseline?.file }
    : undefined, [active, preset, source?.file, source?.error, baseline?.file, baseline?.error]);
  const { current, cancel, restart, mutate, invalidate, isCurrent } = useCatalogWorker(job);
  const result = current?.result;
  const worker = current?.client;
  const downloadState = download?.worker === worker ? download : undefined;
  const held = Boolean(result && result.status !== 'ready');
  const ready = result?.status === 'ready' && result.parts.length > 0;
  const pending = Boolean(job && !result && !current?.failed && !current?.cancelled);
  const error = selectionError(source?.error ?? baseline?.error)
    ?? (current?.failed ? t('The catalog check could not finish. Choose the files again to retry.') : undefined);
  const steps = useMemo(() => STEPS.map(step => t(step)) as [string, string, string], [t]);

  function update(changes: Partial<Draft>) {
    invalidate();
    setDownload(undefined);
    setDraft((previous) => ({ ...previous, ...changes }));
  }

  function loadFile(role: Source, files?: FileList) {
    if (!files) {
      update({ [role]: undefined });
      return;
    }
    const [file] = files;
    if (!file) return;
    const error = files.length !== 1 || !/\.csv$/i.test(file.name) ? 'extension'
      : file.size > maxMenaCatalogSourceBytes ? 'size' : undefined;
    update({ [role]: { file, error } });
  }

  function selectionError(kind: Selection['error']) {
    return kind === 'extension' ? t('Choose one file with a .csv extension.')
      : kind === 'size' ? t('Choose a CSV of {count} bytes or less.', { count: maxMenaCatalogSourceBytes.toLocaleString(locale) })
        : undefined;
  }

  function loadDemo() {
    const demo = buildMenaCatalogTrapDemo(preset);
    const local = ({ filename, bytes }: typeof demo.source): Selection =>
      ({ file: new File([Uint8Array.from(bytes).buffer], filename, { type: 'text/csv' }), synthetic: true });
    update({ source: local(demo.source), baseline: local(demo.baseline) });
  }

  async function save(artifact: CatalogArtifact) {
    if (!worker || !isCurrent(worker) || downloadState?.pending || current?.editing) return;
    setDownload({ worker, pending: true });
    try {
      const file = await worker.request({ type: 'download', artifact });
      if (isCurrent(worker)) {
        downloadFile(file.filename, file.bytes, file.mime);
        setDownload({ worker });
      }
    } catch {
      if (isCurrent(worker)) setDownload({ worker, error: true });
    }
  }

  const setup = t('Choose your store and add the new catalog, or try the 10-row sample.');
  const holdReason = result?.summary.blockers
    ? t('Fix the red items in your CSV and check it again before importing.')
    : t('Resolve the yellow items in your CSV and check it again before importing.');
  const status = current?.cancelled ? t('Catalog check canceled. Run it again with the selected files.')
    : current?.editing ? t('Rechecking the catalog after the edit…')
      : pending ? t(current?.fallback ? 'Checking locally without a background worker…' : 'Checking your catalog on this device…')
        : ready ? t('Ready to download.')
          : held ? t(result?.summary.blockers ? 'Upload blocked. Fix the red items first.' : 'Review required before upload.')
            : error ? t('Check the selected files.') : setup;

  return (
    <section className="price-section mena-catalog" aria-labelledby={id} data-testid="mena-catalog-panel">
      <div>
        <h2 id={id}>{t('Salla / Zid Catalog Check')}</h2>
        <p className="field-help">{t('Check your product CSV before uploading. Your files stay on this device.')}</p>
      </div>
      <div className="mena-setup">
        <GuidedActions taskId="salla-zid" active={active} steps={steps}
          onDemo={loadDemo} demoLabel={t('Try 10-Row Realistic Trap Sample')}
          progress={guidedProgress({ pending: pending || current?.editing, ready, blocked: held || Boolean(error), setupHint: setup,
            holdReason: error ?? holdReason, downloadLabel: 'the Ready Pack' })} />
        <label className="price-sheet">
          {t('Store')}
          <select value={preset} onChange={(event) => {
            const next = event.currentTarget.value === 'zid-v1' ? 'zid-v1' : 'salla-v1';
            if (next !== preset) update({ preset: next });
          }}>
            <option value="salla-v1">Salla</option>
            <option value="zid-v1">Zid</option>
          </select>
        </label>
      </div>
      <div className="price-files mena-files" role="group" aria-label={t('Catalog files')}>
        {(Object.keys(FIELDS) as Source[]).map((role) => {
          const selection = draft[role];
          const { title, label, formats, accept } = FIELDS[role];
          return (
            <PriceFileInput key={role} side={`mena-${role}`} field={{ title: t(title), label: t(label), formats: t(formats), accept }}
              showTitle={false} inputTestId={`mena-${role}-file`}
              file={selection?.file ? { file: selection.file, synthetic: selection.synthetic } : undefined}
              message={{ error: selectionError(selection?.error) }} onLoad={(files) => loadFile(role, files)}
              onClear={() => loadFile(role)} clearLabel={t(role === 'source' ? 'Clear new CSV' : 'Clear previous CSV')} />
          );
        })}
      </div>
      <p className="mena-status" role="status" data-testid="mena-catalog-status"
        data-state={pending || current?.editing ? 'checking' : ready ? 'ready' : held || error ? 'held' : 'idle'}
        data-execution={current?.fallback === undefined ? undefined : current.fallback ? 'fallback' : 'worker'}>{status}</p>
      {pending || current?.cancelled ? (
        <Suspense>
          <WorkerProgressBarSlot progress={current?.progress} cancelled={current?.cancelled} onCancel={cancel} onRestart={restart} />
        </Suspense>
      ) : null}
      {current?.failed ? <p className="file-message file-error" role="alert">{error}</p> : null}
      {result && worker ? <MenaCatalogReview result={result} worker={worker} busy={downloadState?.pending || current?.editing}
        save={save} mutate={mutate} editError={current?.editError} /> : null}
      {downloadState?.error ? <p className="file-message file-error" role="alert">{t('This file could not be downloaded. Try again.')}</p> : null}
    </section>
  );
}
