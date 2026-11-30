import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import type { LaunchTask } from '../seo/launch-task';
import type { GuidedPageData } from '../seo/routes';
import { useUiLocale } from '../i18n/useUiLocale';
import { GuidedSession, GuidedTaskLink, INITIAL, TaskNavigation, TaskRequest } from './GuidedBindings';
import type { Progress, Request } from './GuidedBindings';

const GuidedTaskOptions = lazy(() => import('./GuidedTaskHost').then(({ GuidedTaskOptions }) => ({ default: GuidedTaskOptions })));
const GuidedTaskHost = lazy(() => import('./GuidedTaskHost'));
const STEPS = ['Add files or try demo', 'Check green/red changes', 'Download safe files'] as const;

export type GuidedExperienceProps = { route: LaunchTask['route']; guide: GuidedPageData; children: ReactNode };

export function GuidedExperience({ route, guide, children }: GuidedExperienceProps) {
  const { copy, t } = useUiLocale();
  const [request, setRequest] = useState<Request | null>(null);
  const [mapperOpen, setMapperOpen] = useState(false);
  const [hostActive, setHostActive] = useState(false);
  const [group, setGroup] = useState<string>();
  const [snapshot, setSnapshot] = useState<{ id: string; progress: Progress }>();
  const lastFocused = useRef<Request | null>(null);
  const lastDemo = useRef<Request | null>(null);
  const [updates] = useState(() => {
    const tasks = [...guide.groups.flatMap(({ tasks }) => tasks), guide.featured, guide.orderPicklist];
    const byId = new Map<string, LaunchTask>(tasks.map((task) => [task.id, task]));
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
    function activateForHash() {
      if (window.location.hash) setHostActive(true);
    }
    activateForHash();
    window.addEventListener('hashchange', activateForHash);
    return () => window.removeEventListener('hashchange', activateForHash);
  }, []);

  const host = hostActive ? (
    <Suspense><GuidedTaskHost route={route} findTask={updates.findTask} setRequest={setRequest} setMapperOpen={setMapperOpen} mapperOpen={mapperOpen} /></Suspense>
  ) : null;
  const progress = snapshot?.progress ?? (route === '/' ? INITIAL : {
    ...INITIAL, nextAction: 'Add the store export and supplier sheet, or try the demo.',
  });
  const currentGroup = guide.groups.find(({ id }) => id === group);
  const nextAction = copy?.nextAction[progress.status] ?? progress.nextAction;

  function followTask(event: MouseEvent<HTMLAnchorElement>, task: LaunchTask) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || task.route !== route) return;
    event.preventDefault();
    const hash = `#task=${task.id}`;
    if (window.location.hash !== hash) window.history.pushState(null, '', hash);
    setRequest({ task });
    setHostActive(true);
    setGroup(undefined);
  }

  if (mapperOpen) return host;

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
            {host}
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
