import { getCommercialTiers } from '../commercial-config';
import { useUiLocale } from '../i18n/useUiLocale';
import { mountSitePath } from '../seo/base-path.mjs';
import { landingNavLinks, SHOPIFY_PRICE_UPDATE_PATH } from '../seo/navigation';
import { MoreToolsGroup } from './MoreToolsGroup';
import { PricingComparisonSlot } from './PricingComparisonSlot';

const ADVANCED_CATALOG_LINKS = [
  { label: 'Sale Campaign Pack', hash: '#task=promo' },
  { label: 'Wholesale B2B Line-Sheet', hash: '#task=wholesale' },
  { label: 'Supplier Delta & Cost Creep', hash: '#task=supplier-delta' },
  { label: 'Migrate Catalog', hash: '#task=migration' },
  { label: 'Catalog & Barcode Hygiene', hash: '#task=hygiene' },
  { label: 'Check Amazon Price Limits', hash: '#task=amazon' },
] as const;

const INVENTORY_LINKS = [
  { label: 'Inventory Sync (Single Location)', hash: '#task=inventory-sync' },
  { label: 'Stock Transfer Planner', hash: '#task=stock-transfer' },
  { label: 'Build Warehouse Pick List', hash: '#task=order-picklist' },
  { label: 'Reorder PO Pack', hash: '#task=purchase-order' },
  { label: 'Landed Cost Calculator', hash: '#task=landed-cost' },
] as const;

export function HomeExtras({ externalModal = false }: { externalModal?: boolean }) {
  const { copy, locale } = useUiLocale();
  const moreTools = copy?.moreTools;
  const base = import.meta.env.BASE_URL;
  const studio = SHOPIFY_PRICE_UPDATE_PATH;
  const langQuery = locale === 'en' ? '' : `?lang=${locale}`;
  const sallaPath = landingNavLinks.sallaZid.path;
  const arSallaPath = `/ar${sallaPath}`;
  const shopifyPath = landingNavLinks.shopifyWooCommerce.path;
  const arShopifyPath = `/ar${shopifyPath}`;

  return (
    <div className="home-extras">
      <MoreToolsGroup
        label={moreTools?.label ?? 'More Tools'}
        summaryHint={moreTools?.summaryHint ?? 'Advanced catalog, inventory, promo workflows & EN/AR guides'}
        testId="more-tools-group"
      >
        <div className="more-tools-grid">
          <div className="more-tools-column">
            <h3>{moreTools?.catalogHeading ?? 'Catalog, Campaigns & Costs'}</h3>
            <ul>
              {ADVANCED_CATALOG_LINKS.map(({ label, hash }) => (
                <li key={hash}>
                  <a href={mountSitePath(`${studio}${langQuery}${hash}`, base)}>{moreTools?.links[hash] ?? label}</a>
                </li>
              ))}
            </ul>
          </div>
          <div className="more-tools-column">
            <h3>{moreTools?.inventoryHeading ?? 'Inventory & Warehouse'}</h3>
            <ul>
              {INVENTORY_LINKS.map(({ label, hash }) => (
                <li key={hash}>
                  <a href={mountSitePath(`${studio}${langQuery}${hash}`, base)}>{moreTools?.links[hash] ?? label}</a>
                </li>
              ))}
            </ul>
          </div>
          <div className="more-tools-column">
            <h3>{moreTools?.guidesHeading ?? 'Store Pre-Flight Guides (EN & العربية)'}</h3>
            <ul>
              <li>
                <a href={mountSitePath(sallaPath, base)}>
                  {moreTools?.links[sallaPath] ?? 'Salla & Zid CSV Import Fix (EN)'}
                </a>
              </li>
              <li>
                <a href={mountSitePath(arSallaPath, base)} lang={moreTools ? undefined : 'ar'} hrefLang="ar">
                  {moreTools?.links[arSallaPath] ?? 'إصلاح ملفات CSV لسلة وزد (العربية)'}
                </a>
              </li>
              <li>
                <a href={mountSitePath(shopifyPath, base)}>
                  {moreTools?.links[shopifyPath] ?? 'Shopify & WooCommerce CSV Repair (EN)'}
                </a>
              </li>
              <li>
                <a href={mountSitePath(arShopifyPath, base)} lang={moreTools ? undefined : 'ar'} hrefLang="ar">
                  {moreTools?.links[arShopifyPath] ?? 'إصلاح ملفات CSV لشوبيفاي وووكومرس (العربية)'}
                </a>
              </li>
            </ul>
          </div>
        </div>
      </MoreToolsGroup>

      <PricingComparisonSlot tiers={getCommercialTiers()} externalModal={externalModal} />
    </div>
  );
}
