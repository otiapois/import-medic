import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  return useMemo(() => ({ run, invalidate, reset, cancel, resume, paused, progress, error, finished }),
    [run, invalidate, reset, cancel, resume, paused, progress, error, finished]);
}
