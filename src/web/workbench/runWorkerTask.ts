import { WorkbenchWorker } from '../worker/client';
import type { WorkerProgress } from '../../core/worker/protocol';
import type { WorkbenchTask } from './workerSession';

export async function runWorkerTask<T>({
  workerRef, isCurrent, setProgress, setError, setFinished, start, complete, shown,
}: {
  workerRef: { current: WorkbenchWorker | null };
  isCurrent: () => boolean;
  setProgress: (progress: WorkerProgress | null) => void;
  setError: (message: string) => void;
  setFinished: (finished: boolean) => void;
  start: (task: WorkbenchTask) => Promise<T>;
  complete: (value: T, worker: WorkbenchWorker) => void;
  shown: WorkerProgress;
}) {
  if (!isCurrent()) return;
  let next = shown;
  let frame: number | null = null;
  try {
    const worker = workerRef.current ??= new WorkbenchWorker();
    const value = await start({ worker, isCurrent, progress: (update) => {
      if (!isCurrent()) return;
      if (update.phase !== shown.phase || (shown.percent === 0 && update.percent > 0)) {
        // Keep new phases and their first actual progress visible even when replies arrive in a burst.
        if (frame !== null) window.cancelAnimationFrame(frame);
        frame = null;
        shown = update;
        setProgress(update);
      } else if (update.percent !== shown.percent) {
        next = update;
        frame ??= window.requestAnimationFrame(() => {
          frame = null;
          if (!isCurrent()) return;
          shown = next;
          setProgress(next);
        });
      }
    } });
    if (isCurrent()) {
      complete(value, worker);
      setFinished(true);
    }
  } catch (cause) {
    if (isCurrent()) setError(cause instanceof Error ? cause.message : 'The local task could not finish.');
  } finally {
    if (frame !== null) window.cancelAnimationFrame(frame);
    if (isCurrent()) setProgress(null);
  }
}
