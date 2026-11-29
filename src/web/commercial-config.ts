export interface ProBilling {
  readonly currency: 'USD' | 'EUR' | 'GBP' | 'AED' | 'SAR';
  readonly totalCents: number;
  readonly cadence: 'monthly' | 'annual';
}

export interface CommercialConfig {
  readonly proCheckoutUrl: string | null;
  readonly doneForYouContactUrl: string | null;
  readonly contactEmail: string | null;
  readonly proBilling: ProBilling | null;
}

export interface CommercialTier {
  readonly id: 'free' | 'pro' | 'done-for-you';
  readonly name: string;
  readonly priceLabel: string;
  readonly billingLabel: string;
  readonly action: { readonly href: string; readonly label: string } | null;
}

export interface CommercialTierCopy {
  readonly badge: string;
  readonly headline: string;
  readonly anchorPrice: string;
  readonly anchorMeta: string;
  readonly summary: string;
  readonly ctaLabel: string;
  readonly featured?: boolean;
  readonly highlights: readonly string[];
  readonly deliverables?: readonly string[];
  readonly comparisonAnchor?: string;
  readonly modalTitle: string;
  readonly modalIntro: string;
  readonly unconfiguredNote: string;
}

export const commercialConfig: CommercialConfig = {
  proCheckoutUrl: null,
  doneForYouContactUrl: null,
  contactEmail: null,
  proBilling: null,
};

function httpsLink(value: string | null): string | null {
  if (!value || !/^https:\/\/[^/?#]/i.test(value) || /[\s\\\u0000-\u001f\u007f]/u.test(value)) return null;
  try {
    const url = new URL(value);
    return url.username || url.password ? null : url.href;
  } catch {
    return null;
  }
}

function emailLink(email: string | null): string | null {
  if (!email || !/^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email)) return null;
  const [local, host] = email.split('@');
  return 'mailto:' + encodeURIComponent(local) + '@' + host;
}

export function formatProBilling(billing: ProBilling): { priceLabel: string; billingLabel: string } | null {
  const { totalCents, currency, cadence } = billing;
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) return null;
  const cents = BigInt(totalCents);
  const wholeUnits = new Intl.NumberFormat('en-US');
  const format = (amount: bigint) => {
    const whole = wholeUnits.format(amount / 100n);
    return currency + ' ' + whole + '.' + String(amount % 100n).padStart(2, '0');
  };
  if (cadence === 'monthly') {
    const total = format(cents);
    return { priceLabel: total + ' / month', billingLabel: total + ' billed monthly' };
  }
  const monthlyCents = (cents + 6n) / 12n;
  const rounded = cents % 12n !== 0n;
  return {
    priceLabel: (rounded ? 'About ' : '') + format(monthlyCents) + ' / month equivalent',
    billingLabel: format(cents) + ' billed annually' + (rounded ? ' (monthly equivalent rounded to the nearest cent)' : ''),
  };
}

export function getCommercialTiers(config: CommercialConfig = commercialConfig): readonly [CommercialTier, CommercialTier, CommercialTier] {
  const billing = config.proBilling && formatProBilling(config.proBilling);
  const checkout = billing && httpsLink(config.proCheckoutUrl);
  const contact = httpsLink(config.doneForYouContactUrl) ?? emailLink(config.contactEmail);
  return [
    { id: 'free', name: 'Free', priceLabel: '0', billingLabel: 'No billing', action: null },
    {
      id: 'pro', name: 'Pro', priceLabel: billing?.priceLabel ?? 'Price pending',
      billingLabel: billing?.billingLabel ?? 'Billing terms pending',
      action: checkout ? { href: checkout, label: 'Go to Pro checkout' } : null,
    },
    {
      id: 'done-for-you', name: 'Done For You', priceLabel: 'By quote', billingLabel: 'Quoted for each project',
      action: contact ? { href: contact, label: 'Request a quote' } : null,
    },
  ];
}

export function getCommercialTierCopy(tier: CommercialTier): CommercialTierCopy {
  if (tier.id === 'free') {
    return {
      badge: 'Browser-Local · Always Free',
      headline: 'Free Browser Tool',
      anchorPrice: '$0',
      anchorMeta: 'No billing · Zero sign-up · 100% on-device',
      summary: 'Full browser-local CSV pre-flight, Salla/Zid checks, and Shopify/WooCommerce repair.',
      ctaLabel: 'See Free Browser Scope',
      highlights: [
        'Full browser-local CSV repair & Salla/Zid pre-flight',
        'Zero file uploads (connect-src \'none\'), zero sign-up',
        'Matched rollback CSV, JSON audit & diagnostic HTML',
      ],
      modalTitle: 'Free Browser Tool — Already Active Locally',
      modalIntro: 'Every browser workbench on this page runs 100% locally in your tab with no usage wall or login.',
      unconfiguredNote: 'No checkout or account needed. Close this panel to continue working — your loaded files and edits remain untouched.',
    };
  }
  if (tier.id === 'pro') {
    const hasConfiguredPrice = tier.priceLabel !== 'Price pending';
    return {
      badge: 'Recommended · One-Time Pack',
      headline: 'One-Time Batch / Multi-Store Pack',
      anchorPrice: hasConfiguredPrice ? tier.priceLabel : 'One-Time Pack',
      anchorMeta: hasConfiguredPrice
        ? `${tier.billingLabel} · No auto-renewal`
        : 'Credit / CLI batch pack · Pricing pending launch',
      summary: 'Pay once for multi-store batch automation and CLI packs — never locked into default subscriptions.',
      ctaLabel: 'View One-Time Pack Details',
      featured: true,
      highlights: [
        'One-time credit / CLI pack — zero hidden auto-renewal',
        'Optional Pro shows monthly equivalent billed annually',
        'Supplier recipes, white-label HTML & SHA-256 custody',
      ],
      modalTitle: 'One-Time Batch / Multi-Store Pack',
      modalIntro: 'Built for agencies and multi-store operators who prefer a one-time batch/CLI pack over recurring subscription bloat. Optional annual Pro billing always discloses the exact annual charge alongside the monthly equivalent.',
      unconfiguredNote: 'Direct checkout is not active in this local build yet (proCheckoutUrl and proBilling are unset). Your current browser files stay untouched, and you can download a blank multi-store brief below.',
    };
  }
  return {
    badge: 'Single-File Rescue Anchor',
    headline: 'Done-For-You Catalog Rescue',
    anchorPrice: '$29–$49',
    anchorMeta: 'Up to 500 rows · By quote per catalog',
    summary: 'Send a broken catalog and receive clean, verified import files ready for upload.',
    ctaLabel: 'View Rescue Deliverables',
    comparisonAnchor: 'vs Upwork ($49–$149) · Matrixify ($20/30d)',
    highlights: [
      '47-col readback, Arabic UTF-8 BOM & leading-zero SKUs',
    ],
    deliverables: [
      'fixed_shopify.csv',
      'changes_diff.html',
      'exceptions_to_confirm.csv',
      'preflight_report.md',
    ],
    modalTitle: 'Done-For-You Catalog Rescue ($29–$49 / up to 500 rows)',
    modalIntro: 'Fixed-scope single-file rescue priced transparently against Upwork ($49–$149) and Matrixify ($20/30d). Every handoff includes all four verification artifacts so you can inspect every change before store import.',
    unconfiguredNote: 'Direct rescue intake contact is not configured in this local build yet (doneForYouContactUrl and contactEmail are unset). Download the blank scope brief below to prepare your catalog summary locally — your loaded files stay untouched in this tab.',
  };
}
