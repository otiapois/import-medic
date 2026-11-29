import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { buildMenaCatalogTrapDemo } from '../../../core/mena-catalog/demo';
import type { MenaCatalogPreset } from '../../../core/mena-catalog/engine';
import { maxMenaCatalogSourceBytes } from '../../../core/mena-catalog/source';
import { downloadFile } from '../downloads';
import { GuidedActions, guidedProgress } from '../GuidedExperience';
import { PriceFileInput } from '../PriceFileInput';
import { MenaCatalogReview } from './MenaCatalogReview';
import { MenaCatalogWorker, type CatalogArtifact, type CatalogCheck, type CatalogSummary } from './menaCatalogWorker';
import './mena-catalog.css';

const FIELDS = {
  source: { title: 'New catalog', label: 'Choose new CSV', formats: 'Drop new catalog here', accept: '.csv,text/csv' },
  baseline: { title: 'Previous catalog', label: 'Choose previous CSV', formats: 'Optional · Compare prices', accept: '.csv,text/csv' },
} as const;
const STEPS = ['Pick store and add CSV', 'Read red, yellow and green', 'Download ready files'] as const;

type Source = keyof typeof FIELDS;
type Selection = { file?: File; synthetic?: boolean; error?: string };
type Draft = { preset: MenaCatalogPreset } & Partial<Record<Source, Selection>>;
type Completion = { job: CatalogCheck } & ({ worker: MenaCatalogWorker; result: CatalogSummary; error?: never }
  | { worker?: never; result?: never; error: string });

export default function MenaCatalogPanel({ active }: { active: boolean }) {
  const id = useId();
  const [draft, setDraft] = useState<Draft>({ preset: 'salla-v1' });
  const [completion, setCompletion] = useState<Completion>();
  const [download, setDownload] = useState<{ worker: MenaCatalogWorker; pending?: boolean; error?: string }>();
  const workerRef = useRef<MenaCatalogWorker>(undefined);
  const { preset, source, baseline } = draft;
  const job = useMemo<CatalogCheck | undefined>(() => active && source?.file && !source.error && !baseline?.error
    ? { type: 'check', preset, source: source.file, baseline: baseline?.file }
    : undefined, [active, preset, source?.file, source?.error, baseline?.file, baseline?.error]);
  const current = job && completion?.job === job ? completion : undefined;
  const result = current?.result;
  const worker = current?.worker;
  const downloadState = download?.worker === worker ? download : undefined;
  const held = Boolean(result && result.status !== 'ready');
  const ready = result?.status === 'ready' && result.parts.length > 0;
  const pending = Boolean(job && !current);
  const error = source?.error ?? baseline?.error ?? current?.error;

  useEffect(() => {
    if (!job) return;
    const error = 'The catalog check could not finish. Choose the files again to retry.';
    let worker: MenaCatalogWorker;
    try {
      worker = new MenaCatalogWorker();
    } catch {
      setCompletion({ job, error });
      return;
    }
    workerRef.current = worker;
    void worker.request(job).then((result) => {
      if (workerRef.current === worker) setCompletion({ worker, job, result });
    }, () => {
      if (workerRef.current === worker) setCompletion({ job, error });
    });
    return () => {
      if (workerRef.current === worker) workerRef.current = undefined;
      worker.terminate();
    };
  }, [job]);

  function update(changes: Partial<Draft>) {
    workerRef.current?.terminate();
    workerRef.current = undefined;
    setCompletion(undefined);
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
    const error = files.length !== 1 || !/\.csv$/i.test(file.name) ? 'Choose one file with a .csv extension.'
      : file.size > maxMenaCatalogSourceBytes ? `Choose a CSV of ${maxMenaCatalogSourceBytes.toLocaleString('en-US')} bytes or less.` : undefined;
    update({ [role]: { file, error } });
  }

  function loadDemo() {
    const demo = buildMenaCatalogTrapDemo(preset);
    const local = ({ filename, bytes }: typeof demo.source): Selection =>
      ({ file: new File([Uint8Array.from(bytes).buffer], filename, { type: 'text/csv' }), synthetic: true });
    update({ source: local(demo.source), baseline: local(demo.baseline) });
  }

  async function save(artifact: CatalogArtifact) {
    if (!worker || workerRef.current !== worker || downloadState?.pending) return;
    setDownload({ worker, pending: true });
    try {
      const file = await worker.request({ type: 'download', artifact });
      if (workerRef.current === worker) {
        downloadFile(file.filename, file.bytes, file.mime);
        setDownload({ worker });
      }
    } catch {
      if (workerRef.current === worker) setDownload({ worker, error: 'This file could not be downloaded. Try again.' });
    }
  }

  const setup = 'Choose your store and add the new catalog, or try the 10-row sample.';
  const holdReason = result?.summary.blockers
    ? 'Fix the red items in your CSV and check it again before importing.'
    : 'Resolve the yellow items in your CSV and check it again before importing.';
  const status = pending ? 'Checking your catalog on this device…'
    : ready ? 'Ready to download.'
      : held ? (result?.summary.blockers ? 'Upload blocked. Fix the red items first.' : 'Review required before upload.')
        : error ? 'Check the selected files.' : setup;

  return (
    <section className="price-section mena-catalog" aria-labelledby={id} data-testid="mena-catalog-panel">
      <div>
        <h2 id={id}>Salla / Zid Catalog Check</h2>
        <p className="field-help">Check your product CSV before uploading. Your files stay on this device.</p>
      </div>
      <div className="mena-setup">
        <GuidedActions taskId="salla-zid" active={active} steps={STEPS}
          onDemo={loadDemo} demoLabel="Try 10-Row Realistic Trap Sample"
          progress={guidedProgress({ pending, ready, blocked: held || Boolean(error), setupHint: setup,
            holdReason: error ?? holdReason, downloadLabel: 'the Ready Pack' })} />
        <label className="price-sheet">
          Store
          <select value={preset} onChange={(event) => {
            const next = event.currentTarget.value === 'zid-v1' ? 'zid-v1' : 'salla-v1';
            if (next !== preset) update({ preset: next });
          }}>
            <option value="salla-v1">Salla</option>
            <option value="zid-v1">Zid</option>
          </select>
        </label>
      </div>
      <div className="price-files mena-files" role="group" aria-label="Catalog files">
        {(Object.keys(FIELDS) as Source[]).map((role) => {
          const selection = draft[role];
          return (
            <PriceFileInput key={role} side={`mena-${role}`} field={FIELDS[role]} showTitle={false} inputTestId={`mena-${role}-file`}
              file={selection?.file ? { file: selection.file, synthetic: selection.synthetic } : undefined}
              message={{ error: selection?.error }} onLoad={(files) => loadFile(role, files)}
              onClear={() => loadFile(role)} clearLabel={role === 'source' ? 'Clear new CSV' : 'Clear previous CSV'} />
          );
        })}
      </div>
      <p className="mena-status" role="status" data-testid="mena-catalog-status"
        data-state={ready ? 'ready' : held || error ? 'held' : pending ? 'checking' : 'idle'}>{status}</p>
      {current?.error ? <p className="file-message file-error" role="alert">{current.error}</p> : null}
      {result && worker ? <MenaCatalogReview result={result} worker={worker} busy={downloadState?.pending} save={save} /> : null}
      {downloadState?.error ? <p className="file-message file-error" role="alert">{downloadState.error}</p> : null}
    </section>
  );
}
