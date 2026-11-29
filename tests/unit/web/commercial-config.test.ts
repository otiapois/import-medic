import { describe, expect, it } from 'vitest';
import { commercialConfig, formatProBilling, getCommercialTiers } from '../../../src/web/commercial-config';

describe('commercial tier contract', () => {
  it('publishes only configured offers', () => {
    expect(commercialConfig).toEqual({ proCheckoutUrl: null, doneForYouContactUrl: null, contactEmail: null, proBilling: null });
    const [free, pro, quote] = getCommercialTiers();
    expect([free.id, pro.id, quote.id]).toEqual(['free', 'pro', 'done-for-you']);
    expect([free.priceLabel, pro.priceLabel, quote.priceLabel]).toEqual(['0', 'Price pending', 'By quote']);
    expect([free.action, pro.action, quote.action]).toEqual([null, null, null]);
    expect(getCommercialTiers({ ...commercialConfig, proCheckoutUrl: 'https://checkout.example.test/' })[1].action).toBeNull();
  });

  it('discloses a monthly equivalent and the actual billing total', () => {
    expect(formatProBilling({ currency: 'EUR', totalCents: 1_200, cadence: 'monthly' })).toEqual({
      priceLabel: 'EUR 12.00 / month', billingLabel: 'EUR 12.00 billed monthly',
    });
    expect(formatProBilling({ currency: 'USD', totalCents: 14_400, cadence: 'annual' })).toEqual({
      priceLabel: 'USD 12.00 / month equivalent', billingLabel: 'USD 144.00 billed annually',
    });
    expect(formatProBilling({ currency: 'SAR', totalCents: 14_406, cadence: 'annual' })).toEqual({
      priceLabel: 'About SAR 12.01 / month equivalent',
      billingLabel: 'SAR 144.06 billed annually (monthly equivalent rounded to the nearest cent)',
    });
    for (const totalCents of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(formatProBilling({ currency: 'USD', cadence: 'annual', totalCents })).toBeNull();
    }
  });

  it('exposes safe owner actions only when terms and targets are available', () => {
    const proBilling = { currency: 'USD', totalCents: 14_400, cadence: 'annual' } as const;
    const checkout = 'https://checkout.example.test/plan?term=annual';
    const contact = 'https://sales.example.test/quote';
    const configured = { proBilling, proCheckoutUrl: checkout, doneForYouContactUrl: contact, contactEmail: 'sales+quote@example.test' };
    const [, pro, quote] = getCommercialTiers(configured);
    expect(pro.action?.href).toBe(checkout);
    expect(quote.action?.href).toBe(contact);
    for (const bad of ['javascript:alert(1)', 'http://example.test', '//example.test', 'https://u:p@example.test', 'https://example.test/\n', 'https://']) {
      const [, badPro, emailed] = getCommercialTiers({ ...configured, proCheckoutUrl: bad, doneForYouContactUrl: bad });
      expect(badPro.action).toBeNull();
      expect(emailed.action?.href).toBe('mailto:sales%2Bquote@example.test');
    }
    expect(getCommercialTiers({ ...commercialConfig, contactEmail: 'person@example.test?bcc=other@example.test' })[2].action).toBeNull();
  });
});
