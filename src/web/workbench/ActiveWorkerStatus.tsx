import { useEffect, useRef } from 'react';
import type { WorkerProgress } from '../../core/worker/protocol';
import type { WorkerStatusProps } from './workerSession';

const PHASES: Record<WorkerProgress['phase'], string> = {
  reading: 'Reading local files',
  parsing: 'Parsing local files',
  repairing: 'Repairing CSV',
  comparing: 'Comparing prices',
  exporting: 'Preparing local output',
};

export default function ActiveWorkerStatus({ progress, paused, finished, error, focusHeading, onCancel, onResume }: WorkerStatusProps) {
  const actionHadFocus = useRef(false);
  useEffect(() => {
    if (!progress && !paused && actionHadFocus.current && document.activeElement === document.body) {
      document.getElementById(focusHeading)?.focus({ preventScroll: true });
      actionHadFocus.current = false;
    }
  }, [focusHeading, progress, paused]);
  return (
    <div className={progress || paused || error ? 'worker-feedback worker-status' : 'worker-feedback'}>
      <p className={progress || paused ? undefined : 'sr-only'} role="status">
        {paused ? 'Processing canceled. Resume to rerun with the selected files and settings.'
          : progress ? `${PHASES[progress.phase]}…` : finished ? 'Local processing complete.' : error ? 'Local processing stopped.' : ''}
      </p>
      {progress ? (
        <progress aria-label={PHASES[progress.phase]} max={100} value={progress.percent}>{progress.percent}%</progress>
      ) : null}
      {progress || paused ? (
        <button type="button" className="button button-secondary button-small"
          onFocus={() => { actionHadFocus.current = true; }} onBlur={(event) => {
            if (event.relatedTarget) actionHadFocus.current = false;
          }} onClick={paused ? onResume : onCancel}>
          {paused ? 'Resume' : 'Cancel'}
        </button>
      ) : null}
      {error ? <p className="file-message file-error" role="alert">{error}</p> : null}
    </div>
  );
}
