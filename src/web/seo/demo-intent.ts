import type { LaunchTask } from './launch-task';
import { SHOPIFY_PRICE_UPDATE_PATH } from './navigation';

const demoRoutes = {
  repair: '/',
  'merge-files': '/',
  'qbo-preflight': '/',
  'sheet-diff': '/',
  'alt-text-audit': '/',
  'salla-zid': SHOPIFY_PRICE_UPDATE_PATH,
  'encoding-inspector': '/',
  'starter-templates': '/',
  'cli-recipe': '/',
} as const satisfies Partial<Record<LaunchTask['id'], LaunchTask['route']>>;

export type GuidedDemoTaskId = keyof typeof demoRoutes;
export const CSV_VIEWER_DEMO_HASH = '#task=repair&demo=leading-zero';

export function guidedDemoPath(task: GuidedDemoTaskId): string {
  return `${demoRoutes[task]}#task=${task}&demo=1`;
}

export function readGuidedTaskHash(hash: string): { id: string; demo: boolean } | undefined {
  if (hash === CSV_VIEWER_DEMO_HASH) return { id: 'repair', demo: true };
  const match = /^#task=([a-z-]+)(&demo=1)?$/.exec(hash);
  if (!match) return undefined;
  const [, id, demo] = match;
  if (demo && !Object.hasOwn(demoRoutes, id)) return undefined;
  return { id, demo: Boolean(demo) };
}
