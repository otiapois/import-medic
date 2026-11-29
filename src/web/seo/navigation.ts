export const SHOPIFY_PRICE_UPDATE_PATH = '/shopify-price-update-diff';

export const platformNavLinks = {
  shopify: { path: '/shopify-csv-fixer', label: 'Shopify' },
  quickbooks: { path: '/quickbooks-csv-fixer', label: 'QuickBooks' },
  stripePayPal: { path: '/stripe-paypal-csv-fixer', label: 'Stripe / PayPal' },
} as const;

export const landingNavLinks = {
  sallaZid: { path: '/salla-zid-csv-import-fix', label: 'Salla and Zid CSV import fix' },
  shopifyWooCommerce: { path: '/shopify-woocommerce-csv-repair', label: 'Shopify and WooCommerce CSV repair' },
} as const;
