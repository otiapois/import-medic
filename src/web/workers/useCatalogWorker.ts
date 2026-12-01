import { useCallback, useEffect, useRef, useState } from 'react';
import type { MenaCatalogProgress } from '../../core/mena-catalog/engine';
import type { CatalogCheck, CatalogMessage, CatalogMutation, CatalogReply, CatalogRequest, CatalogResponses, CatalogSessionClient, CatalogSummary, CatalogValue } from './catalogProtocol';

class WorkerStartupError extends Error {}

function openNativeWorker(jobId: number, signal: AbortSignal): Promise<CatalogSessionClient> {
  let worker: Worker;
  try {
    worker = new Worker(new URL('./catalog-worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return Promise.reject(new WorkerStartupError('The catalog worker could not start.'));
  }

  return new Promise((resolve, reject) => {
    const pending = new Map<number, {
      resolve: (value: CatalogValue) => void;
      reject: (error: unknown) => void;
      onProgress?: (progress: MenaCatalogProgress) => void;
    }>();
    let nextId = 0;
    let ready = false;
    let stopped: unknown;
    const abort = () => stop(signal.reason);
    function stop(error: unknown) {
      stopped = error;
      worker.terminate();
      signal.removeEventListener('abort', abort);
      reject(error);
      for (const request of pending.values()) request.reject(error);
      pending.clear();
    }
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) {
      abort();
      return;
    }
    worker.onmessage = ({ data }: MessageEvent<CatalogReply>) => {
      if ('ready' in data) {
        ready = true;
        resolve({
          request<R extends CatalogRequest>(request: R, onProgress?: (progress: MenaCatalogProgress) => void) {
            if (stopped) return Promise.reject(stopped);
            const id = ++nextId;
            return new Promise<CatalogResponses[R['type']]>((accept, rejectRequest) => {
              pending.set(id, { resolve: value => accept(value as CatalogResponses[R['type']]), reject: rejectRequest, onProgress });
              try {
                worker.postMessage({ jobId, id, request } satisfies CatalogMessage);
              } catch (error) {
                pending.delete(id);
                rejectRequest(error);
              }
            });
          },
        });
        return;
      }
      if (jobId !== data.jobId) return;
      const request = pending.get(data.id);
      if (!request) return;
      if ('progress' in data) {
        request.onProgress?.(data.progress);
        return;
      }
      pending.delete(data.id);
      if ('error' in data) request.reject(new Error(data.error));
      else request.resolve(data.value);
    };
    worker.onerror = event => {
      event.preventDefault();
      const message = 'The local catalog worker stopped.';
      stop(ready ? new Error(message) : new WorkerStartupError(message));
    };
    worker.onmessageerror = () => stop(new Error('The local catalog worker returned an unreadable result.'));
  });
}

export async function openCatalogSession(jobId: number, signal: AbortSignal) {
  try {
    return { client: await openNativeWorker(jobId, signal), fallback: false };
  } catch (error) {
    if (!(error instanceof WorkerStartupError)) throw error;
    const { createCatalogSession } = await import('./catalogSession');
    signal.throwIfAborted();
    return { client: createCatalogSession(signal), fallback: true };
  }
}

type State = {
  job: CatalogCheck;
  client?: CatalogSessionClient;
  progress?: MenaCatalogProgress;
  result?: CatalogSummary;
  fallback?: boolean;
  failed?: boolean;
  cancelled?: boolean;
  editing?: boolean;
  editError?: 'stale' | 'conflict' | 'invalid-value' | 'confirmation-required' | 'nothing-to-undo' | 'nothing-to-redo' | 'failed';
};

export function useCatalogWorker(job: CatalogCheck | undefined) {
  const [state, setState] = useState<State>();
  const [attempt, setAttempt] = useState(0);
  const active = useRef<{ id: number; controller: AbortController; editing: boolean; client?: CatalogSessionClient }>(undefined);
  const nextId = useRef(0);
  const current = state?.job === job ? state : undefined;

  useEffect(() => {
    if (!job) return;
    const check = job;
    const run: NonNullable<typeof active.current> = { id: ++nextId.current, controller: new AbortController(), editing: false };
    const { signal } = run.controller;
    active.current = run;
    function update(patch: Omit<Partial<State>, 'job'>) {
      if (!signal.aborted && active.current === run) {
        setState(previous => previous?.job === check ? { ...previous, ...patch } : { job: check, ...patch });
      }
    }
    setState({ job: check });
    void openCatalogSession(run.id, signal).then(async ({ client, fallback }) => {
      signal.throwIfAborted();
      update({ fallback });
      const result = await client.request(check, progress => update({ progress }));
      run.client = client;
      update({ result, client });
    }).catch(() => update({ failed: true }));
    return () => {
      run.controller.abort();
      if (active.current === run) active.current = undefined;
    };
  }, [job, attempt]);

  function cancel() {
    if (!job || !active.current) return;
    active.current.controller.abort();
    active.current = undefined;
    setState({ job, cancelled: true });
  }

  function restart() {
    if (!job) return;
    setState({ job });
    setAttempt(previous => previous + 1);
  }

  async function mutate(request: CatalogMutation) {
    const run = active.current;
    if (!current?.client || !run || run.editing) return;
    run.editing = true;
    setState({ ...current, editing: true, editError: undefined });
    try {
      const updated = await current.client.request(request);
      if (active.current === run) {
        setState(updated.ok
          ? { ...current, result: updated.result, editing: false }
          : { ...current, editError: updated.reason, editing: false });
      }
    } catch {
      if (active.current === run) setState({ ...current, editing: false, editError: 'failed' });
    } finally {
      run.editing = false;
    }
  }

  const invalidate = useCallback(() => {
    active.current?.controller.abort();
    active.current = undefined;
    setState(undefined);
  }, []);

  return { current, cancel, restart, mutate, invalidate, isCurrent: (client: CatalogSessionClient) => active.current?.client === client };
}
