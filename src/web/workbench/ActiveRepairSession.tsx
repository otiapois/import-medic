import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, Ref } from 'react';
import type { GuidedStepInput } from '../../core/ux/guided-step-state';
import type { ManualCellEdit, PlatformId, RepairIssue, RepairOptions } from '../../core/types';
import type { RepairSummary } from '../../core/worker/protocol';
import { useUiLocale } from '../i18n/useUiLocale';
import type { WorkbenchWorker } from '../worker/client';
import type { SourceFile } from '../Workbench';
import { downloadFile } from './downloadFile';
import type { RepairDownload } from './downloads';
import { guidedProgress } from './GuidedBindings';
import { PlatformSuggestion, Results } from './Results';
import { getCsvViewerSample, getLiveSample, getSample } from './samples';
import { useSignoffBranding } from './SignoffBrandingContext';
import { useWorkerSession } from './workerSession';
import { WorkerStatus } from './WorkerStatus';

export interface RepairSessionControls {
  reset: () => void;
  invalidate: () => void;
  changePlatform: () => void;
}

export interface RepairSessionView {
  guided: GuidedStepInput;
  saveChecked?: ReactNode;
  workerStatus: ReactNode;
  suggestion?: ReactNode;
  hasEdits: boolean;
  categorizationSource?: { source: SourceFile; headers: readonly string[] } | null;
}

export function repairSample(platform: PlatformId, kind: 'viewer' | 'live' | 'broken'): SourceFile {
  return { ...(kind === 'viewer' ? getCsvViewerSample() : kind === 'live' ? getLiveSample(platform) : getSample(platform)), sample: true };
}

export default function ActiveRepairSession({ source, platform, options, controls, onView, id, onPlatformChange, onGuardChange }: {
  source: SourceFile;
  platform: PlatformId;
  options: RepairOptions;
  controls: Ref<RepairSessionControls>;
  onView: (view: RepairSessionView) => void;
  id: string;
  onPlatformChange: (platform: PlatformId) => void;
  onGuardChange: (enabled: boolean) => void;
}) {
  const { branding } = useSignoffBranding();
  const { t } = useUiLocale();
  const [edits, setEdits] = useState<ManualCellEdit[]>([]);
  const loaded = useRef<WorkbenchWorker | null>(null);
  const [confirmedSuggestion, setConfirmedSuggestion] = useState(false);
  const { run, invalidate, reset, cancel, resume, paused, progress, error, finished } = useWorkerSession();
  const inputs = useMemo(() => ({ source, platform, options, edits }), [source, platform, options, edits]);
  const [report, setReport] = useState<{
    result: RepairSummary; worker: WorkbenchWorker; inputs: typeof inputs;
  } | null>(null);
  const current = !paused && report?.inputs === inputs;
  const checked = current ? report.result : null;

  useImperativeHandle(controls, () => ({
    reset, invalidate,
    changePlatform() {
      invalidate();
      setEdits([]);
    },
  }), [invalidate, reset]);

  useEffect(() => {
    if (paused) return;
    void run(async ({ worker, progress: update, isCurrent }) => {
      if (loaded.current !== worker) {
        await worker.request({ type: 'loadRepair', file: source.sample ? source : source.file }, update);
        if (!isCurrent()) throw new Error('The file selection changed.');
        loaded.current = worker;
      }
      return worker.request({ type: 'repair', platform, options, edits }, update);
    }, (result, worker) => setReport({ result, worker, inputs }), 'repairing');
  }, [edits, inputs, options, paused, platform, run, source]);

  const download = useCallback((format: RepairDownload) => {
    if (!current || progress || (format === 'repair-csv' && !report.result.canDownload)) return;
    void run(
      ({ worker, progress: update }) => worker.request({
        type: 'download', format, ...(format === 'repair-bookkeeper-html' && branding ? { branding } : {}),
      }, update),
      ({ filename, bytes, mime }) => downloadFile(filename, bytes, mime),
      'exporting',
    );
  }, [branding, current, progress, report, run]);

  const confirmPlatform = useCallback((suggested: PlatformId) => {
    onPlatformChange(suggested);
    setConfirmedSuggestion(true);
    document.getElementById(id + '-' + suggested + '-tab')?.focus();
  }, [id, onPlatformChange]);

  useLayoutEffect(() => {
    const suggestions = !current || source.sample ? [] : report.result.suggestions;
    onView({
      guided: guidedProgress({
        blocked: Boolean(error || paused || (checked && !checked.canDownload)),
        pending: Boolean(!checked && !error && !paused),
        ready: checked?.canDownload, warnings: Boolean(checked && (checked.warnings || checked.needsManualReviewCount)),
        changeCount: checked ? checked.fixed + checked.manuallyEdited : undefined,
        downloadLabel: 'the repaired CSV',
        holdReason: error || (paused ? 'Resume the file check to continue.' : undefined),
      }),
      saveChecked: checked?.canDownload && !checked.warnings && !checked.needsManualReviewCount ? (
        <button className="button button-primary button-small guided-ready" type="button" disabled={Boolean(progress)}
          onClick={() => download('repair-csv')}>{t('Save checked CSV')}</button>
      ) : null,
      workerStatus: <WorkerStatus progress={progress} paused={paused} finished={finished} error={error} focusHeading={id + '-file-heading'}
        onCancel={() => { setReport(null); cancel(); }} onResume={resume} />,
      suggestion: suggestions.length && !confirmedSuggestion ? (
        <PlatformSuggestion suggestions={suggestions} onConfirm={confirmPlatform} />
      ) : null,
      hasEdits: Boolean(edits.length),
      categorizationSource: current && platform !== 'shopify-products' && platform !== 'freshbooks-expenses'
        && report.result.canDownload && !report.result.warnings && !report.result.needsManualReviewCount
        && !report.result.removedRowCount && !edits.length ? { source, headers: report.result.sourceHeaders } : null,
    });
  }, [cancel, checked, confirmedSuggestion, confirmPlatform, current, download, edits.length, error, finished, id, onView, paused, platform, progress, report, resume, source, t]);

  function saveEdit(issue: RepairIssue, value: string) {
    const { row, column } = issue;
    invalidate();
    setEdits(previous => [...previous.filter(edit => edit.row !== row || edit.column !== column), { row, column, value }]);
  }

  return report ? (
    <Results key={platform} result={report.result} worker={report.worker} current={current}
      busy={Boolean(progress)} guardEnabled={options.formulaGuard ?? false} onEdit={saveEdit} onGuard={onGuardChange} onDownload={download} />
  ) : null;
}
