import type { MouseEvent } from 'react';
import type { GuidedTask, StarterTaskId } from '../../core/ux/guided-catalog';
import { mountSitePath } from '../seo/base-path.mjs';
import { downloadFile } from './downloadFile';

export async function downloadStarterCsv(taskId: StarterTaskId) {
  const { generateStarterCsv } = await import('../../core/ux/guided-starter-csv');
  downloadFile(`${taskId}-sample.csv`, new Uint8Array(generateStarterCsv(taskId)).buffer, 'text/csv;charset=utf-8');
}

export default function GuidedTaskOptions({ tasks, onFollow }: {
  tasks: readonly GuidedTask[];
  onFollow: (event: MouseEvent<HTMLAnchorElement>, task: GuidedTask) => void;
}) {
  return tasks.map((task) => (
    <li key={task.id}>
      <a href={mountSitePath(`${task.route}#task=${task.id}`, import.meta.env.BASE_URL)}
        aria-labelledby={`guided-title-${task.id}`} aria-describedby={`guided-format-${task.id} guided-outcome-${task.id}`}
        onClick={(event) => onFollow(event, task)}>
        <strong id={`guided-title-${task.id}`}>{task.title}</strong>
        <span className="guided-format" id={`guided-format-${task.id}`}>{task.formats}</span>
      </a>
      <p id={`guided-outcome-${task.id}`}>{task.outcome} {task.formatNote}</p>
    </li>
  ));
}
