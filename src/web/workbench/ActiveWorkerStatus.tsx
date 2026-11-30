import { useEffect, useRef } from 'react';
import { useUiLocale } from '../i18n/useUiLocale';
import type { WorkerProgress } from '../../core/worker/protocol';
import type { WorkerStatusProps } from './workerSession';

const PHASES = {
  reading: 'Reading local files',
  parsing: 'Parsing local files',
  repairing: 'Repairing CSV',
  comparing: 'Comparing prices',
  exporting: 'Preparing local output',
} as const satisfies Record<WorkerProgress['phase'], string>;

export default function ActiveWorkerStatus({ progress, paused, finished, error, focusHeading, onCancel, onResume }: WorkerStatusProps) {
  const { t } = useUiLocale();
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
        {paused ? t('Processing canceled. Resume to rerun with the selected files and settings.')
          : progress ? `${t(PHASES[progress.phase])}…` : finished ? t('Local processing complete.') : error ? t('Local processing stopped.') : ''}
      </p>
      {progress ? (
        <progress aria-label={t(PHASES[progress.phase])} max={100} value={progress.percent}>{progress.percent}%</progress>
      ) : null}
      {progress || paused ? (
        <button type="button" className="button button-secondary button-small"
          onFocus={() => { actionHadFocus.current = true; }} onBlur={(event) => {
            if (event.relatedTarget) actionHadFocus.current = false;
          }} onClick={paused ? onResume : onCancel}>
          {t(paused ? 'Resume' : 'Cancel')}
        </button>
      ) : null}
      {error ? <p className="file-message file-error" role="alert">{error}</p> : null}
    </div>
  );
}
