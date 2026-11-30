import { createContext, useContext, useEffect, useEffectEvent, useId, useLayoutEffect, useRef } from 'react';
import type { MouseEvent, ReactNode, RefObject } from 'react';
import type { GuidedTask } from '../../core/ux/guided-catalog';
import { deriveGuidedStepState } from '../../core/ux/guided-step-state';
import type { GuidedStepInput } from '../../core/ux/guided-step-state';
import { mountSitePath } from '../seo/base-path.mjs';
import type { LaunchTask } from '../seo/launch-task';
import type { GuidedPageData } from '../seo/routes';
import { useUiLocale } from '../i18n/useUiLocale';

export type Request = { task: LaunchTask; demoHash?: string };
type StepLabels = readonly [string, string, string];
export type Progress = ReturnType<typeof deriveGuidedStepState> & { labels?: StepLabels };

export const TaskRequest = createContext<Request | null>(null);
export const TaskNavigation = createContext<((event: MouseEvent<HTMLAnchorElement>, task: GuidedTask) => void) | null>(null);
export const GuidedSession = createContext<{
  findTask: (id: string) => LaunchTask | undefined;
  featuredId: GuidedPageData['featured']['id'];
  publish: (id: string, progress: Progress) => void;
  clear: (id: string) => void;
  claimFocus: (request: Request) => boolean;
  claimDemo: (request: Request) => boolean;
} | null>(null);

export function useGuidedRequest() {
  return useContext(TaskRequest);
}

export function GuidedTaskLink({ task, className, selected, compactTitle, children }: {
  task: GuidedTask; className: string; selected?: boolean; compactTitle?: string; children?: ReactNode;
}) {
  const followTask = useContext(TaskNavigation);
  const { locale, t } = useUiLocale();
  const title = task.id === 'salla-zid' ? t('Check Salla / Zid CSV')
    : task.id === 'order-picklist' ? t('Build Warehouse Pick List') : task.title;
  const langQuery = locale === 'en' ? '' : `?lang=${locale}`;
  return (
    <a className={className} href={mountSitePath(`${task.route}${langQuery}#task=${task.id}`, import.meta.env.BASE_URL)}
      aria-current={selected || undefined} aria-label={compactTitle ? title : undefined}
      onClick={(event) => followTask?.(event, task)}>
      {compactTitle ? <><span className="guided-featured-full">{title}</span><span className="guided-featured-compact">{compactTitle}</span></>
        : children ?? title}
    </a>
  );
}

export const INITIAL: Progress = deriveGuidedStepState({ status: 'idle' });

export function useGuidedProgress(active: boolean, input?: GuidedStepInput, labels?: StepLabels) {
  const updates = useContext(GuidedSession);
  const id = useId();
  const { step, status, nextAction } = input ? deriveGuidedStepState(input) : INITIAL;
  const enabled = active && Boolean(input);
  useLayoutEffect(() => {
    if (enabled && updates) return () => updates.clear(id);
  }, [enabled, id, updates]);
  useLayoutEffect(() => {
    if (enabled) updates?.publish(id, { step, status, nextAction, labels });
  }, [enabled, id, labels, nextAction, status, step, updates]);
}

export function guidedProgress({ blocked, pending, ready, checkedWithoutDownload, warnings, changeCount, hasRollback, downloadLabel, holdReason, setupHint }: {
  blocked?: boolean;
  pending?: boolean;
  ready?: boolean;
  checkedWithoutDownload?: boolean;
  warnings?: boolean;
} & Omit<GuidedStepInput, 'status' | 'canDownload'>): GuidedStepInput {
  return {
    status: blocked ? 'blocked' : pending ? 'processing' : ready || checkedWithoutDownload ? warnings ? 'ready-with-warnings' : 'ready-clean' : 'idle',
    canDownload: ready && !blocked && !pending,
    changeCount, hasRollback, downloadLabel, holdReason, setupHint,
  };
}

export function useGuidedTaskDemo(taskId: LaunchTask['id'], target: RefObject<HTMLElement | null>, onDemo: () => void, active = true, demoDisabled?: boolean) {
  const updates = useContext(GuidedSession);
  const request = useContext(TaskRequest);
  const runDemo = useEffectEvent(onDemo);
  useEffect(() => {
    if (!active || request?.task.id !== taskId || !target.current || !updates) return;
    if (updates.claimFocus(request)) target.current.focus();
    if (!demoDisabled && updates.claimDemo(request)) runDemo();
  }, [active, demoDisabled, request, target, taskId, updates]);
  return updates;
}

export function GuidedActions({ taskId, active = true, progress, steps, onDemo, demoDisabled, demoLabel, starterLabel, children }: {
  taskId: GuidedTask['id'];
  active?: boolean;
  progress?: GuidedStepInput;
  steps?: StepLabels;
  onDemo: () => void;
  demoDisabled?: boolean;
  demoLabel?: string;
  starterLabel?: string;
  children?: ReactNode;
}) {
  const { copy, t } = useUiLocale();
  const intake = useRef<HTMLDivElement>(null);
  useGuidedProgress(active, progress, steps);
  const updates = useGuidedTaskDemo(taskId, intake, onDemo, active, demoDisabled);
  if (!updates || !active) return null;
  const target = copy?.auditTasks[taskId]?.starterFor ?? updates.findTask(taskId)!.starterFor;
  return (
    <div className="guided-actions" role="group" aria-label={t('Files and examples for this task')} tabIndex={-1} ref={intake}>
      <button className="button button-secondary button-small" type="button" onClick={onDemo} disabled={demoDisabled}>{demoLabel ?? t('Try Live Demo (No File Needed)')}</button>
      {taskId !== updates.featuredId ? (
        <>
          <button className="guided-template" type="button" onClick={async () => {
            const { downloadStarterCsv } = await import('./GuidedTaskOptions');
            await downloadStarterCsv(taskId);
          }}>
            {t('Download Sample CSV Template')}
          </button>
          <span className="guided-starter-for">{starterLabel ?? t('Template for {target}.', { target })}</span>
        </>
      ) : null}
      {children}
    </div>
  );
}
