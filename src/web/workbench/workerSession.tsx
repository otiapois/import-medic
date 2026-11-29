import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { WorkbenchWorker } from '../worker/client';
import type { WorkerProgress } from '../../core/worker/protocol';

export interface WorkbenchTask {
  worker: WorkbenchWorker;
  progress: (progress: WorkerProgress) => void;
  isCurrent: () => boolean;
}

export function useWorkerSession() {
  const workerRef = useRef<WorkbenchWorker | null>(null);
  const revision = useRef(0);
  const [progress, setProgress] = useState<WorkerProgress | null>(null);
  const [error, setError] = useState('');
  const [paused, setPaused] = useState(false);
  const [finished, setFinished] = useState(false);

  const release = useCallback(() => {
    revision.current += 1;
    workerRef.current?.terminate();
    workerRef.current = null;
  }, []);
  useEffect(() => release, [release]);

  const run = useCallback(async <T,>(
    start: (task: WorkbenchTask) => Promise<T>,
    complete: (value: T, worker: WorkbenchWorker) => void,
    phase: WorkerProgress['phase'],
  ) => {
    const job = ++revision.current;
    const isCurrent = () => revision.current === job;
    const shown: WorkerProgress = { phase, percent: 0 };
    setProgress(shown);
    setError('');
    setFinished(false);
    try {
      const { runWorkerTask } = await import('./runWorkerTask');
      await runWorkerTask({ workerRef, isCurrent, setProgress, setError, setFinished, start, complete, shown });
    } catch (cause) {
      if (isCurrent()) {
        setProgress(null);
        setError(cause instanceof Error ? cause.message : 'The local task could not finish.');
      }
    }
  }, []);

  const invalidate = useCallback(() => {
    revision.current += 1;
    setProgress(null);
    setError('');
    setFinished(false);
  }, []);

  const reset = useCallback(() => {
    release();
    invalidate();
    setPaused(false);
  }, [release, invalidate]);

  const cancel = useCallback(() => {
    reset();
    setPaused(true);
  }, [reset]);

  const resume = useCallback(() => setPaused(false), []);
  return { run, invalidate, reset, cancel, resume, paused, progress, error, finished };
}

export interface WorkerStatusProps {
  progress: WorkerProgress | null;
  paused: boolean;
  finished: boolean;
  error: string;
  focusHeading: string;
  onCancel: () => void;
  onResume: () => void;
}

const ActiveWorkerStatus = lazy(() => import('./ActiveWorkerStatus'));
const idleStatus = <div className="worker-feedback"><p className="sr-only" role="status" /></div>;

export function WorkerStatus(props: WorkerStatusProps) {
  const [activated, setActivated] = useState(false);
  if (!activated && (props.progress || props.paused || props.finished || props.error)) setActivated(true);
  return activated ? <Suspense fallback={idleStatus}><ActiveWorkerStatus {...props} /></Suspense> : idleStatus;
}
