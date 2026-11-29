import { createContext, useContext, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import type { GuidedTask } from '../../core/ux/guided-catalog';
import { deriveGuidedStepState } from '../../core/ux/guided-step-state';
import type { GuidedStepInput } from '../../core/ux/guided-step-state';
import { mountSitePath } from '../seo/base-path.mjs';
import { readGuidedTaskHash } from '../seo/demo-intent';
import type { GuidedPageData } from '../seo/routes';
import { downloadFile } from './downloadFile';
import './guided-experience.css';

type Request = { task: GuidedTask; demo?: boolean };
type StepLabels = readonly [string, string, string];
type Progress = ReturnType<typeof deriveGuidedStepState> & { labels?: StepLabels };

const TaskRequest = createContext<Request | null>(null);
const TaskNavigation = createContext<((event: MouseEvent<HTMLAnchorElement>, task: GuidedTask) => void) | null>(null);
const GuidedSession = createContext<{
  findTask: (id: string) => GuidedTask | undefined;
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
  return (
    <a className={className} href={mountSitePath(`${task.route}#task=${task.id}`, import.meta.env.BASE_URL)}
      aria-current={selected || undefined} aria-label={compactTitle ? task.title : undefined}
      onClick={(event) => followTask?.(event, task)}>
      {compactTitle ? <><span className="guided-featured-full">{task.title}</span><span className="guided-featured-compact">{compactTitle}</span></>
        : children ?? task.title}
    </a>
  );
}

const STEPS = ['Add files or try demo', 'Check green/red changes', 'Download safe files'] as const;
const INITIAL: Progress = deriveGuidedStepState({ status: 'idle' });

export function GuidedExperience({ route, guide, children }: { route: GuidedTask['route']; guide: GuidedPageData; children: ReactNode }) {
  const [request, setRequest] = useState<Request | null>(null);
  const [group, setGroup] = useState<string>();
  const [snapshot, setSnapshot] = useState<{ id: string; progress: Progress }>();
  const lastFocused = useRef<Request | null>(null);
  const lastDemo = useRef<Request | null>(null);
  const [updates] = useState(() => {
    const tasks = [...guide.groups.flatMap(({ tasks }) => tasks), guide.featured, guide.orderPicklist];
    const byId = new Map<string, GuidedTask>(tasks.map((task) => [task.id, task]));
    return {
      findTask: (id: string) => byId.get(id),
      featuredId: guide.featured.id,
      publish: (id: string, progress: Progress) => setSnapshot({ id, progress }),
      clear: (id: string) => setSnapshot((previous) => previous?.id === id ? undefined : previous),
      claimFocus: (next: Request) => {
        if (lastFocused.current === next) return false;
        lastFocused.current = next;
        return true;
      },
      claimDemo: (next: Request) => {
        if (!next.demo || lastDemo.current === next || window.location.hash !== `#task=${next.task.id}&demo=1`) return false;
        lastDemo.current = next;
        return true;
      },
    };
  });

  useEffect(() => {
    function restoreTask(initial = false) {
      const intent = readGuidedTaskHash(window.location.hash);
      const next = intent && updates.findTask(intent.id);
      if (intent && next?.route === route) setRequest({ task: next, demo: intent.demo });
      else if (!initial && !window.location.hash) {
        const defaultTask = updates.findTask(route === '/' ? 'repair' : 'price-update');
        if (defaultTask) setRequest({ task: defaultTask });
      } else {
        setRequest((previous) => previous?.demo ? null : previous);
      }
    }
    const onHashChange = () => restoreTask();
    restoreTask(true);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [route, updates]);

  const progress = snapshot?.progress ?? INITIAL;
  const currentGroup = guide.groups.find(({ id }) => id === group);

  function followTask(event: MouseEvent<HTMLAnchorElement>, task: GuidedTask) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || task.route !== route) return;
    event.preventDefault();
    const hash = `#task=${task.id}`;
    if (window.location.hash !== hash) window.history.pushState(null, '', hash);
    setRequest({ task });
    setGroup(undefined);
  }

  return (
    <TaskRequest.Provider value={request}>
      <TaskNavigation.Provider value={followTask}>
      <GuidedSession.Provider value={updates}>
        <section className="guided-launcher" aria-labelledby="guided-task-heading">
          <div className="guided-launcher-heading">
            <h2 id="guided-task-heading">What do you need to do?</h2>
            <div className="guided-featured-links">
              <GuidedTaskLink className="guided-featured" task={guide.featured} />
              <GuidedTaskLink className="guided-featured" task={guide.orderPicklist} compactTitle="Pick List" />
            </div>
          </div>
          <div className="guided-pillars">
            {guide.groups.map(({ id, title }) => (
              <button key={id} type="button" aria-expanded={group === id} aria-controls="guided-task-options"
                onClick={() => setGroup(group === id ? undefined : id)}>
                <span>{title}</span><span className="guided-disclosure" aria-hidden="true" />
              </button>
            ))}
          </div>
          <ul className="guided-task-options" id="guided-task-options" hidden={!currentGroup}>
            {currentGroup?.tasks.map((task) => (
              <li key={task.id}>
                <a href={mountSitePath(`${task.route}#task=${task.id}`, import.meta.env.BASE_URL)}
                  aria-labelledby={`guided-title-${task.id}`} aria-describedby={`guided-format-${task.id} guided-outcome-${task.id}`}
                  onClick={(event) => followTask(event, task)}>
                  <strong id={`guided-title-${task.id}`}>{task.title}</strong>
                  <span className="guided-format" id={`guided-format-${task.id}`}>{task.formats}</span>
                </a>
                <p id={`guided-outcome-${task.id}`}>{task.outcome} {task.formatNote}</p>
              </li>
            ))}
          </ul>
        </section>
        <section className="guided-strip" aria-label="Guided progress" data-step={progress.step} data-status={progress.status}>
          <ol>
            {(progress.labels ?? STEPS).map((label, index) => {
              const step = index + 1;
              return (
                <li key={label} aria-current={progress.step === step ? 'step' : undefined} data-complete={step < progress.step}>
                  <span className="guided-step-number">{step}</span>
                  <span>{label}{step < progress.step ? <span className="sr-only">, complete</span> : null}</span>
                </li>
              );
            })}
          </ol>
          <p role="status" aria-atomic="true">{progress.nextAction}</p>
        </section>
        {children}
      </GuidedSession.Provider>
      </TaskNavigation.Provider>
    </TaskRequest.Provider>
  );
}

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

export function GuidedActions({ taskId, active = true, progress, steps, onDemo, demoDisabled, demoLabel = 'Try Live Demo (No File Needed)', children }: {
  taskId: GuidedTask['id'];
  active?: boolean;
  progress?: GuidedStepInput;
  steps?: StepLabels;
  onDemo: () => void;
  demoDisabled?: boolean;
  demoLabel?: string;
  children?: ReactNode;
}) {
  const updates = useContext(GuidedSession);
  const request = useContext(TaskRequest);
  const intake = useRef<HTMLDivElement>(null);
  const runDemo = useEffectEvent(onDemo);
  useGuidedProgress(active, progress, steps);
  useEffect(() => {
    if (!active || request?.task.id !== taskId || !intake.current || !updates) return;
    if (updates.claimFocus(request)) intake.current.focus();
    if (!demoDisabled && updates.claimDemo(request)) runDemo();
  }, [active, demoDisabled, request, taskId, updates]);
  if (!updates || !active) return null;
  return (
    <div className="guided-actions" role="group" aria-label="Files and examples for this task" tabIndex={-1} ref={intake}>
      <button className="button button-secondary button-small" type="button" onClick={onDemo} disabled={demoDisabled}>{demoLabel}</button>
      {taskId !== updates.featuredId ? (
        <>
          <button className="guided-template" type="button" onClick={async () => {
            const { generateStarterCsv } = await import('../../core/ux/guided-starter-csv');
            downloadFile(`${taskId}-sample.csv`, new Uint8Array(generateStarterCsv(taskId)).buffer, 'text/csv;charset=utf-8');
          }}>
            Download Sample CSV Template
          </button>
          <span className="guided-starter-for">Template for {updates.findTask(taskId)!.starterFor}.</span>
        </>
      ) : null}
      {children}
    </div>
  );
}
