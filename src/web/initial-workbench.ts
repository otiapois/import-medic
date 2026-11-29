import { SHOPIFY_PRICE_UPDATE_PATH } from './seo/navigation';
import type { Page } from './seo/routes';

export function getInitialWorkbenchKind(page: Page): 'accounting' | 'studio' | 'repair' | null {
  if ('locale' in page) return null;
  if (page.path === '/') return 'accounting';
  return page.path === SHOPIFY_PRICE_UPDATE_PATH ? 'studio' : 'repair';
}
