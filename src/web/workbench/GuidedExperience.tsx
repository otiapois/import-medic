import { createContext, lazy, Suspense, useContext, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import type { GuidedTask } from '../../core/ux/guided-catalog';
import { deriveGuidedStepState } from '../../core/ux/guided-step-state';
import type { GuidedStepInput } from '../../core/ux/guided-step-state';
import { mountSitePath } from '../seo/base-path.mjs';
import { readGuidedTaskHash } from '../seo/demo-intent';
import { SHOPIFY_PRICE_UPDATE_PATH, SUPPLIER_MAPPER_HASH } from '../seo/navigation';
import type { GuidedPageData } from '../seo/routes';
import { useUiLocale } from '../i18n/useUiLocale';

type Request = { task: GuidedTask; demoHash?: string };
type StepLabels = readonly [string, string, string];
type Progress = ReturnType<typeof deriveGuidedStepState> & { labels?: StepLabels };

const TaskRequest = createContext<Request | null>(null);
const GuidedTaskOptions = lazy(() => import('./GuidedTaskOptions'));
const SupplierMapperPanel = lazy(() => import('./SupplierMapperPanel'));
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
  const { t } = useUiLocale();
  const title = task.id === 'salla-zid' ? t('Check Salla / Zid CSV')
    : task.id === 'order-picklist' ? t('Build Warehouse Pick List') : task.title;
  return (
    <a className={className} href={mountSitePath(`${task.route}#task=${task.id}`, import.meta.env.BASE_URL)}
      aria-current={selected || undefined} aria-label={compactTitle ? title : undefined}
      onClick={(event) => followTask?.(event, task)}>
      {compactTitle ? <><span className="guided-featured-full">{title}</span><span className="guided-featured-compact">{compactTitle}</span></>
        : children ?? title}
    </a>
  );
}

const STEPS = ['Add files or try demo', 'Check green/red changes', 'Download safe files'] as const;
const INITIAL: Progress = deriveGuidedStepState({ status: 'idle' });

export function GuidedExperience({ route, guide, children }: { route: GuidedTask['route']; guide: GuidedPageData; children: ReactNode }) {
  const { copy, t } = useUiLocale();
  const [request, setRequest] = useState<Request | null>(null);
  const [mapperOpen, setMapperOpen] = useState(false);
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
        if (!next.demoHash || lastDemo.current === next || window.location.hash !== next.demoHash) return false;
        lastDemo.current = next;
        return true;
      },
    };
  });

  useEffect(() => {
    function restoreTask(initial = false) {
      const hash = window.location.hash;
      setMapperOpen(route === SHOPIFY_PRICE_UPDATE_PATH && hash === SUPPLIER_MAPPER_HASH);
      const intent = readGuidedTaskHash(hash);
      const next = intent && updates.findTask(intent.id);
      if (intent && next?.route === route) setRequest({ task: next, demoHash: intent.demo ? hash : undefined });
      else if (!initial && !hash) {
        const defaultTask = updates.findTask(route === '/' ? 'repair' : 'price-update');
        if (defaultTask) setRequest({ task: defaultTask });
      } else {
        setRequest((previous) => previous?.demoHash ? null : previous);
      }
    }
    const onHashChange = () => restoreTask();
    restoreTask(true);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [route, updates]);

  const progress = snapshot?.progress ?? INITIAL;
  const currentGroup = guide.groups.find(({ id }) => id === group);
  const nextAction = copy?.nextAction[progress.status] ?? progress.nextAction;

  function followTask(event: MouseEvent<HTMLAnchorElement>, task: GuidedTask) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || task.route !== route) return;
    event.preventDefault();
    const hash = `#task=${task.id}`;
    if (window.location.hash !== hash) window.history.pushState(null, '', hash);
    setRequest({ task });
    setGroup(undefined);
  }

  if (mapperOpen) return <Suspense><SupplierMapperPanel /></Suspense>;

  return (
    <TaskRequest.Provider value={request}>
      <TaskNavigation.Provider value={followTask}>
      <GuidedSession.Provider value={updates}>
        <section className="guided-launcher" aria-labelledby="guided-task-heading">
          <div className="guided-launcher-heading">
            <h2 id="guided-task-heading">{t('What do you need to do?')}</h2>
            <div className="guided-featured-links">
              <GuidedTaskLink className="guided-featured" task={guide.featured} />
              <GuidedTaskLink className="guided-featured" task={guide.orderPicklist} compactTitle={t('Pick List')} />
            </div>
          </div>
          <div className="guided-pillars">
            {guide.groups.map(({ id, title }) => (
              <button key={id} type="button" aria-expanded={group === id} aria-controls="guided-task-options"
                onClick={() => setGroup(group === id ? undefined : id)}>
                <span>{copy?.groupNames[id] ?? title}</span><span className="guided-disclosure" aria-hidden="true" />
              </button>
            ))}
          </div>
          <ul className="guided-task-options" id="guided-task-options" hidden={!currentGroup}>
            {currentGroup && <Suspense><GuidedTaskOptions tasks={currentGroup.tasks} onFollow={followTask} /></Suspense>}
          </ul>
        </section>
        <section className="guided-strip" aria-label={t('Guided progress')} data-step={progress.step} data-status={progress.status}>
          <ol>
            {(progress.labels ?? STEPS.map(label => t(label))).map((label, index) => {
              const step = index + 1;
              return (
                <li key={label} aria-current={progress.step === step ? 'step' : undefined} data-complete={step < progress.step}>
                  <span className="guided-step-number">{step}</span>
                  <span>{label}{step < progress.step ? <span className="sr-only">{t(', complete')}</span> : null}</span>
                </li>
              );
            })}
          </ol>
          <p role="status" aria-atomic="true">{nextAction}</p>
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
  const { t } = useUiLocale();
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
          <span className="guided-starter-for">{starterLabel ?? `Template for ${updates.findTask(taskId)!.starterFor}.`}</span>
        </>
      ) : null}
      {children}
    </div>
  );
}
