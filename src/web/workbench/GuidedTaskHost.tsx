import { lazy, Suspense, useEffect } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { readGuidedTaskHash } from '../seo/demo-intent';
import type { LaunchTask } from '../seo/launch-task';
import { SHOPIFY_PRICE_UPDATE_PATH, SUPPLIER_MAPPER_HASH } from '../seo/navigation';
import { useUiLocale } from '../i18n/useUiLocale';
import type { Request } from './GuidedBindings';

export { default as GuidedTaskOptions } from './GuidedTaskOptions';

const SupplierMapperPanel = lazy(() => import('./SupplierMapperPanel'));

export default function GuidedTaskHost({ route, findTask, setRequest, setMapperOpen, mapperOpen }: {
  route: LaunchTask['route'];
  findTask: (id: string) => LaunchTask | undefined;
  setRequest: Dispatch<SetStateAction<Request | null>>;
  setMapperOpen: Dispatch<SetStateAction<boolean>>;
  mapperOpen: boolean;
}) {
  useEffect(() => {
    function restoreTask(initial = false) {
      const hash = window.location.hash;
      setMapperOpen(route === SHOPIFY_PRICE_UPDATE_PATH && hash === SUPPLIER_MAPPER_HASH);
      const intent = readGuidedTaskHash(hash);
      const next = intent && findTask(intent.id);
      if (intent && next?.route === route) setRequest({ task: next, demoHash: intent.demo ? hash : undefined });
      else if (!initial && !hash) {
        const defaultTask = findTask(route === '/' ? 'repair' : 'price-update');
        if (defaultTask) setRequest({ task: defaultTask });
      } else {
        setRequest((previous) => previous?.demoHash ? null : previous);
      }
    }
    const onHashChange = () => restoreTask();
    restoreTask(true);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [route, findTask, setRequest, setMapperOpen]);

  return mapperOpen ? <Suspense><SupplierMapperPanel /></Suspense> : null;
}

const toolPanels = {
  'merge-files': lazy(() => import('./MultiFileMergerPanel')),
  'qbo-preflight': lazy(() => import('./QboPreflightPanel')),
  'sheet-diff': lazy(() => import('./SheetDiffPanel')),
  'alt-text-audit': lazy(() => import('./AltTextAuditorPanel')),
  'encoding-inspector': lazy(() => import('./EncodingInspectorPanel')),
  'starter-templates': lazy(() => import('./StarterTemplatesSlot')),
  'cli-recipe': lazy(() => import('./CliRecipeSlot')),
};

export type GuidedAccountingToolId = keyof typeof toolPanels;

export function GuidedAccountingTool({ mode }: { mode: GuidedAccountingToolId }) {
  const { t } = useUiLocale();
  const Panel = toolPanels[mode];
  return <Suspense fallback={<p role="status">{t('Opening the local workbench…')}</p>}><Panel /></Suspense>;
}
