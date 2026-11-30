import { SHOPIFY_PRICE_UPDATE_PATH } from '../seo/navigation';
import { useUiLocale } from '../i18n/useUiLocale';
import { mountSitePath } from '../seo/base-path.mjs';

export function ModeNavigation({ current }: { current: 'repair' | 'price' }) {
  const { t } = useUiLocale();
  return (
    <nav className="mode-navigation" aria-label={t('Workbench mode')}>
      {current === 'repair' ? <span aria-current="page">{t('CSV Repair')}</span> : <a href={mountSitePath('/shopify-csv-fixer', import.meta.env.BASE_URL)}>{t('CSV Repair')}</a>}
      <a href={mountSitePath(SHOPIFY_PRICE_UPDATE_PATH, import.meta.env.BASE_URL)} aria-current={current === 'price' ? 'page' : undefined}>{t('Shopify Safe Price Update')}</a>
    </nav>
  );
}
