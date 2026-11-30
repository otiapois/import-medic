import { lazy, Suspense, useState } from 'react';
import type { WorkerProgress } from '../../core/worker/protocol';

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
