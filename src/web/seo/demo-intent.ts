import type { GuidedTask } from '../../core/ux/guided-catalog';
import { SHOPIFY_PRICE_UPDATE_PATH } from './navigation';

const demoRoutes = {
  repair: '/',
  'salla-zid': SHOPIFY_PRICE_UPDATE_PATH,
} as const satisfies Partial<Record<GuidedTask['id'], GuidedTask['route']>>;

export type GuidedDemoTaskId = keyof typeof demoRoutes;

export function guidedDemoPath(task: GuidedDemoTaskId): string {
  return `${demoRoutes[task]}#task=${task}&demo=1`;
}

export function readGuidedTaskHash(hash: string): { id: string; demo: boolean } | undefined {
  const match = /^#task=([a-z-]+)(&demo=1)?$/.exec(hash);
  if (!match) return undefined;
  const [, id, demo] = match;
  if (demo && !Object.hasOwn(demoRoutes, id)) return undefined;
  return { id, demo: Boolean(demo) };
}
