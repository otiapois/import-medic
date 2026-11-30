import type { PlatformId } from '../../core/types';
import { FEATURED_GUIDED_TASK, GUIDED_TASK_GROUPS, ORDER_PICKLIST_GUIDED_TASK } from '../../core/ux/guided-catalog';
import type { A12Task, LaunchTask } from './launch-task';
import { catalogErrors } from './catalog';
import type { CatalogError, Faq } from './catalog';
import { seoLandingPages } from './landing-pages';
import type { SeoLandingPage } from './landing-pages';
import { ALT_TEXT_LANDING_PATH, CSV_VIEWER_PATH, landingNavLinks, MERGE_LANDING_PATH, platformNavLinks, QBO_LANDING_PATH, SHEET_DIFF_LANDING_PATH, SHOPIFY_PRICE_UPDATE_PATH, SUPPLIER_MAPPER_LANDING_PATH } from './navigation';
import { staticLandingPages } from './static-landings';
import type { StaticLandingPage } from './static-landings';

export type { SeoLandingPage } from './landing-pages';
export { SHOPIFY_PRICE_UPDATE_PATH } from './navigation';

export interface GuidedPageData {
  featured: typeof FEATURED_GUIDED_TASK;
  orderPicklist: typeof ORDER_PICKLIST_GUIDED_TASK;
  groups: readonly { id: string; title: string; tasks: readonly LaunchTask[] }[];
}

export interface WorkbenchPage {
  path: string;
  platform: PlatformId;
  heading: string;
  title: string;
  description: string;
  examples: readonly CatalogError[];
  faq: readonly Faq[];
  guide?: GuidedPageData;
  footerLinks?: readonly { path: string; label: string }[];
}

type LandingPage = SeoLandingPage | StaticLandingPage;
export type Page = WorkbenchPage | LandingPage;
export type WorkbenchClientPage = Pick<WorkbenchPage, 'path' | 'platform' | 'guide' | 'footerLinks'>;

export function isSeoLandingPage(page: Page): page is LandingPage {
  return 'locale' in page;
}

export function isStaticLandingPage(page: Page): page is StaticLandingPage {
  return 'kind' in page && page.kind === 'static';
}

export function getClientPage(page: Page): WorkbenchClientPage | LandingPage {
  if (isSeoLandingPage(page)) return page;
  const { path, platform, guide, footerLinks } = page;
  return { path, platform, ...(guide ? { guide } : {}), ...(footerLinks ? { footerLinks } : {}) };
}

export const platformPages = [
  {
    ...platformNavLinks.shopify,
    platform: 'shopify-products',
    heading: 'Shopify product CSV fixer',
    description: 'Repair product CSV encoding and headers, normalize variant prices, and review missing titles and duplicate SKUs before importing to Shopify.',
  },
  {
    ...platformNavLinks.quickbooks,
    platform: 'quickbooks-bank',
    heading: 'QuickBooks bank CSV fixer',
    description: 'Prepare bank transactions for QuickBooks Online. Resolve date and amount errors and choose a three- or four-column export with a clear audit trail.',
  },
  {
    ...platformNavLinks.stripePayPal,
    platform: 'stripe-paypal',
    heading: 'Stripe and PayPal CSV fixer',
    description: 'Clean Stripe reconciliation and PayPal activity CSVs for accounting or QuickBooks. Review currencies, Net amounts, and PayPal Memo rows.',
  },
] as const satisfies ReadonlyArray<Pick<WorkbenchPage, 'path' | 'platform' | 'heading' | 'description'> & { label: string }>;

// The M1 slug contract is checked against the evidence catalog at build time.
const fixRoutes = {
  'shopify-csv-invalid-utf8': 'shopify-products',
  'shopify-csv-missing-headers': 'shopify-products',
  'shopify-csv-variant-price-sku': 'shopify-products',
  'quickbooks-csv-date-format-error': 'quickbooks-bank',
  'quickbooks-csv-negative-parentheses': 'quickbooks-bank',
  'quickbooks-3-column-vs-4-column': 'quickbooks-bank',
  'stripe-payout-csv-to-quickbooks': 'stripe-paypal',
  'paypal-balance-impact-csv': 'stripe-paypal',
} as const satisfies Record<string, PlatformId>;

const sluggedErrors = catalogErrors.filter((error) => error.slug !== null);
const fixPages = Object.entries(fixRoutes).map(([slug, platform]): WorkbenchPage => {
  const error = sluggedErrors.find((entry) => entry.slug === slug);
  if (!error || error.platform !== platform) {
    throw new Error(`Missing ${platform} catalog evidence for /fix/${slug}`);
  }
  return {
    path: `/fix/${slug}`,
    platform,
    title: `${error.title} | ImportMedic`,
    heading: error.title,
    description: error.symptom,
    examples: [error],
    faq: error.faq,
  };
});

const homeExamples = platformPages.map(({ platform }) => (
  fixPages.find((page) => page.platform === platform)!.examples[0]
));

const a12Tasks = [
  { id: 'encoding-inspector', mode: 'encoding-inspector', route: '/', title: 'Inspect CSV Encoding',
    formats: 'CSV / TSV', outcome: 'Detect encoding and review garbled text before exporting UTF-8 BOM.', starterFor: 'encoding inspection' },
  { id: 'starter-templates', mode: 'starter-templates', route: '/', title: 'Get Store CSV Templates',
    formats: 'CSV', outcome: 'Download a starter CSV for Shopify, Salla, Zid or WooCommerce.', starterFor: 'store products' },
  { id: 'cli-recipe', mode: 'cli-recipe', route: '/', title: 'Build a Local CLI Recipe',
    formats: 'POSIX / PowerShell', outcome: 'Build a command for a supported offline batch workflow.', starterFor: 'local batch processing' },
] as const satisfies readonly A12Task[];

const guide: GuidedPageData = {
  featured: FEATURED_GUIDED_TASK,
  orderPicklist: ORDER_PICKLIST_GUIDED_TASK,
  groups: GUIDED_TASK_GROUPS.map(group => group.id === 'catalog' ? { ...group, tasks: [...group.tasks, ...a12Tasks] } : group),
};

const homePage: WorkbenchPage = {
  path: '/',
  platform: 'shopify-products',
  title: 'Shopify, QuickBooks, Stripe and PayPal CSV Import Fixer | ImportMedic',
  heading: 'Drop in a broken product sheet. We fix what’s safe to fix.',
  description: 'Repair Shopify product, QuickBooks bank, and Stripe or PayPal CSVs locally. Review changes before you download.',
  examples: homeExamples,
  faq: homeExamples.map((error) => error.faq[0]),
  guide,
  footerLinks: [
    ...Object.values(landingNavLinks),
    { path: CSV_VIEWER_PATH, label: 'CSV viewer and validator' },
    { path: SUPPLIER_MAPPER_LANDING_PATH, label: 'Supplier CSV mapping guide' },
    { path: MERGE_LANDING_PATH, label: 'Merge Excel and CSV files' },
    { path: QBO_LANDING_PATH, label: 'Import CSV to QuickBooks Online' },
    { path: SHEET_DIFF_LANDING_PATH, label: 'Compare Excel and CSV files' },
    { path: ALT_TEXT_LANDING_PATH, label: 'Bulk Shopify image alt text' },
  ],
};

const landingPages = [...seoLandingPages, ...staticLandingPages];
export const LAUNCH_ROUTES: readonly string[] = ['/', SHOPIFY_PRICE_UPDATE_PATH, ...landingPages.map(({ path }) => path)];

const priceUpdateExample: CatalogError = {
  code: 'supplier-price-update',
  platform: 'shopify-products',
  title: 'Match a supplier price to an existing Shopify variant',
  symptom: 'A supplier sheet contains a new price for an existing Shopify variant.',
  trigger: 'A synthetic supplier row changes the price for SKU 00123 from 24.00 to 26.00.',
  slug: null,
  before: 'Shopify SKU 00123: 24.00\nSupplier SKU 00123: 26.00',
  after: 'Shopify SKU 00123: 26.00\nOther variants keep their baseline prices.',
  fixMode: 'conditional',
  faq: [
    {
      question: 'How do I compare supplier prices with a Shopify export?',
      answer: 'Open a Shopify Products CSV and a supplier CSV or XLSX. Confirm the matching key and price columns, then review the changes and flagged rows before downloading an update.',
    },
    {
      question: 'Which fields go into the Shopify price update CSV?',
      answer: 'The CSV keeps the original title, handle, variant option names and values, and SKU for each affected product group. It includes the variant price. Compare-at is included when you map a supplier column or enable the automatic rule. Descriptions, tags and image columns are omitted.',
    },
    {
      question: 'Does ImportMedic upload my files or change my store?',
      answer: 'Both files stay in your browser. You download the update and audit files locally, then review and import the update in Shopify yourself.',
    },
  ],
  sources: [{
    title: 'Shopify product CSV columns and overwrite rules',
    url: 'https://help.shopify.com/en/manual/products/import-export/using-csv',
  }],
};

const priceUpdatePage: WorkbenchPage = {
  path: SHOPIFY_PRICE_UPDATE_PATH,
  platform: 'shopify-products',
  title: 'Shopify Supplier Price Update CSV Diff | ImportMedic',
  heading: 'Shopify price update diff',
  description: 'Compare a Shopify product export with a supplier CSV or XLSX. Review price changes and download a scoped variant update CSV and audit in your browser.',
  examples: [priceUpdateExample],
  faq: priceUpdateExample.faq,
  guide,
};

const workbenchPages: readonly WorkbenchPage[] = [
  homePage,
  ...platformPages.map(({ path, platform, heading, description }) => {
    const examples = catalogErrors.filter((error) => error.platform === platform);
    return {
      path,
      platform,
      heading,
      title: `${heading} | ImportMedic`,
      description,
      examples,
      faq: examples.map((error) => error.faq[0]),
    };
  }),
  ...fixPages,
  priceUpdatePage,
];

export const pages: readonly Page[] = [...workbenchPages, ...landingPages];

export function validateRoutes() {
  const paths = new Set(pages.map(({ path }) => path));
  if (sluggedErrors.length !== fixPages.length || workbenchPages.length !== 13 ||
      seoLandingPages.length !== 4 || staticLandingPages.length !== 9 || paths.size !== pages.length) {
    throw new Error('Expected 13 workbench routes and 13 landing routes');
  }
  const launch = new Set(LAUNCH_ROUTES);
  if (LAUNCH_ROUTES.length !== 15 || launch.size !== 15 || !launch.has('/') || !launch.has(SHOPIFY_PRICE_UPDATE_PATH) ||
      landingPages.some(({ path }) => !launch.has(path))) {
    throw new Error('Expected the two workbench launch routes and 13 landing routes in the sitemap');
  }
  for (const field of ['title', 'description', 'heading'] as const) {
    if (new Set(pages.map((page) => page[field])).size !== pages.length) {
      throw new Error(`Each route must have a unique ${field}`);
    }
  }
  for (const page of pages) {
    if (!page.faq.length || new Set(page.faq.map(({ question }) => question)).size !== page.faq.length) {
      throw new Error(`Expected distinct FAQ questions on ${page.path}`);
    }
    if (!isSeoLandingPage(page) && !page.examples.length) {
      throw new Error(`Expected workbench examples on ${page.path}`);
    }
  }
}

export function getPage(pathname: string): Page {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return pages.find(({ path }) => path === normalized) ?? homePage;
}
