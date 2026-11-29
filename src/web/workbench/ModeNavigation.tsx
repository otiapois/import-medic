import { SHOPIFY_PRICE_UPDATE_PATH } from '../seo/navigation';
import { mountSitePath } from '../seo/base-path.mjs';

export function ModeNavigation({ current }: { current: 'repair' | 'price' }) {
  return (
    <nav className="mode-navigation" aria-label="Workbench mode">
      {current === 'repair' ? <span aria-current="page">CSV Repair</span> : <a href={mountSitePath('/shopify-csv-fixer', import.meta.env.BASE_URL)}>CSV Repair</a>}
      <a href={mountSitePath(SHOPIFY_PRICE_UPDATE_PATH, import.meta.env.BASE_URL)} aria-current={current === 'price' ? 'page' : undefined}>Shopify Safe Price Update</a>
    </nav>
  );
}
