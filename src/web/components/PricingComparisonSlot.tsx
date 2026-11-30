import { lazy, Suspense, useId, useState } from 'react';
import { flushSync } from 'react-dom';
import { getCommercialTierCopy, type CommercialTier } from '../commercial-config';
import { useUiLocale } from '../i18n/useUiLocale';

const PricingActionModal = lazy(() => import('./PricingActionModal'));

export function PricingComparisonSlot({
  tiers,
  externalModal = false,
}: {
  tiers: readonly CommercialTier[];
  externalModal?: boolean;
}) {
  const { copy: localeCopy } = useUiLocale();
  const commercial = localeCopy?.commercial;
  const headingId = useId();
  const [selected, setSelected] = useState<{ tier: CommercialTier; origin: HTMLElement } | null>(null);

  return (
    <section className="pricing-section" aria-labelledby={headingId} data-testid="pricing-comparison">
      <div className="pricing-header">
        <div>
          <span className="pricing-eyebrow">{commercial?.eyebrow ?? 'Local-First Options · No Forced Subscriptions'}</span>
          <h2 id={headingId}>{commercial?.heading ?? 'Free browser pre-flight, one-time batch packs, or single-file rescue'}</h2>
        </div>
        <p className="pricing-subtitle">
          {commercial?.subtitle ?? 'Clicking any option opens an in-page summary — your loaded CSV is never lost.'}
        </p>
      </div>

      <ul className="pricing-grid" role="list">
        {tiers.map((tier) => {
          const copy = commercial?.tiers[tier.id] ?? getCommercialTierCopy(tier);
          const showConfiguredBilling = tier.id === 'pro' && tier.priceLabel !== 'Price pending';
          return (
            <li
              key={tier.id}
              className={copy.featured ? 'pricing-card pricing-card-featured' : 'pricing-card'}
              data-tier={tier.id}
            >
              <div className="pricing-card-head">
                <span className={copy.featured ? 'pricing-badge pricing-badge-featured' : 'pricing-badge'}>
                  {copy.badge}
                </span>
                <h3>{copy.headline}</h3>
                <p className="pricing-price">{showConfiguredBilling ? tier.priceLabel : copy.anchorPrice}</p>
                <p className="pricing-billing">
                  {showConfiguredBilling ? tier.billingLabel : copy.anchorMeta}
                </p>
                {copy.comparisonAnchor ? (
                  <p className="pricing-anchor">{copy.comparisonAnchor}</p>
                ) : null}
              </div>

              <ul className="pricing-features">
                {copy.highlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>

              {copy.deliverables ? (
                <div className="pricing-deliverables" aria-label={commercial?.deliverablesAria ?? 'Rescue deliverables'}>
                  <span className="pricing-deliverables-label">{commercial?.deliverablesLabel ?? 'Deliverables included:'}</span>
                  <ul className="pricing-deliverables-list" role="list">
                    {copy.deliverables.map((file) => (
                      <li key={file}><code>{file}</code></li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="pricing-card-action">
                <button
                  type="button"
                  className={copy.featured ? 'button button-primary pricing-cta' : 'button button-secondary pricing-cta'}
                  data-pricing-tier={tier.id}
                  data-testid={`pricing-cta-${tier.id}`}
                  aria-haspopup="dialog"
                  onClick={externalModal ? undefined : (event) => setSelected({ tier, origin: event.currentTarget })}
                >
                  {copy.ctaLabel}
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {!externalModal && selected ? (
        <Suspense>
          <PricingActionModal
            tier={selected.tier}
            onClose={() => {
              const origin = selected.origin;
              flushSync(() => setSelected(null));
              if (origin.isConnected) origin.focus({ preventScroll: true });
            }}
          />
        </Suspense>
      ) : null}
    </section>
  );
}
