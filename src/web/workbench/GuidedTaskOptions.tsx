import type { MouseEvent } from 'react';
import type { StarterTaskId } from '../../core/ux/guided-catalog';
import { useUiLocale } from '../i18n/useUiLocale';
import { mountSitePath } from '../seo/base-path.mjs';
import type { LaunchTask } from '../seo/launch-task';
import { downloadFile } from './downloadFile';

export async function downloadStarterCsv(taskId: StarterTaskId) {
  const { generateStarterCsv } = await import('../../core/ux/guided-starter-csv');
  downloadFile(`${taskId}-sample.csv`, new Uint8Array(generateStarterCsv(taskId)).buffer, 'text/csv;charset=utf-8');
}

export default function GuidedTaskOptions({ tasks, onFollow }: {
  tasks: readonly LaunchTask[];
  onFollow: (event: MouseEvent<HTMLAnchorElement>, task: LaunchTask) => void;
}) {
  const { copy } = useUiLocale();
  const auditTasks: Partial<Record<LaunchTask['id'], NonNullable<typeof copy>['auditTasks']['sheet-diff']>> | undefined = copy?.auditTasks;
  return tasks.map((task) => {
    const localized = auditTasks?.[task.id] ?? task;
    return <li key={task.id}>
      <a href={mountSitePath(`${task.route}#task=${task.id}`, import.meta.env.BASE_URL)}
        aria-labelledby={`guided-title-${task.id}`} aria-describedby={`guided-format-${task.id} guided-outcome-${task.id}`}
        onClick={(event) => onFollow(event, task)}>
        <strong id={`guided-title-${task.id}`}>{localized.title}</strong>
        <span className="guided-format" id={`guided-format-${task.id}`}>{localized.formats}</span>
      </a>
      <p id={`guided-outcome-${task.id}`}>{localized.outcome} {localized.formatNote}</p>
    </li>;
  });
}
