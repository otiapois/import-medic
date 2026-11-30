export const SHOPIFY_PRICE_UPDATE_PATH = '/shopify-price-update-diff';
export const MERGE_LANDING_PATH = '/merge-excel-csv-files';
export const QBO_LANDING_PATH = '/import-csv-to-qbo';
export const SHEET_DIFF_LANDING_PATH = '/compare-excel-csv-files';
export const ALT_TEXT_LANDING_PATH = '/shopify-bulk-image-alt-text-csv';
export const CSV_VIEWER_PATH = '/csv-viewer-and-validator';
export const UTF8_LANDING_PATH = '/csv-utf8-bom-converter';
export const TEMPLATES_LANDING_PATH = '/shopify-salla-csv-templates';
export const SUPPLIER_MAPPER_LANDING_PATH = '/supplier-csv-to-salla-zid';
export const SUPPLIER_MAPPER_HASH = '#task=supplier-mapper';
export const SUPPLIER_MAPPER_PATH = SHOPIFY_PRICE_UPDATE_PATH + SUPPLIER_MAPPER_HASH;

export const platformNavLinks = {
  shopify: { path: '/shopify-csv-fixer', label: 'Shopify' },
  quickbooks: { path: '/quickbooks-csv-fixer', label: 'QuickBooks' },
  stripePayPal: { path: '/stripe-paypal-csv-fixer', label: 'Stripe / PayPal' },
} as const;

export const landingNavLinks = {
  sallaZid: { path: '/salla-zid-csv-import-fix', label: 'Salla and Zid CSV import fix' },
  shopifyWooCommerce: { path: '/shopify-woocommerce-csv-repair', label: 'Shopify and WooCommerce CSV repair' },
} as const;
