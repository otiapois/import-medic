import { useState } from 'react';
import type { InlineRepairPatch, InlineRepairSuggestion } from '../../core/inline-repair/engine';
import { useUiLocale } from '../i18n/useUiLocale';

export default function InlineCellRepairSlot({ suggestion, busy, apply }: {
  suggestion: InlineRepairSuggestion;
  busy: boolean;
  apply: (patch: InlineRepairPatch) => void;
}) {
  const { t } = useUiLocale();
  const [amount, setAmount] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const missingPrice = suggestion.kind === 'missing-price';
  const confirmCurrency = suggestion.kind === 'strip-currency';
  const disabled = busy || (missingPrice && !amount.trim()) || (confirmCurrency && !confirmed);
  return (
    <form className="a6-inline-form" data-kind={suggestion.kind} aria-label={t('Apply cell repair')} onSubmit={event => {
      event.preventDefault();
      apply({ ...suggestion, after: missingPrice ? amount.trim() : suggestion.after, confirmed });
    }}>
      {missingPrice ? (
        <div className="a6-price-input-row">
          <label className="a6-price-field">
            {t('Correct price')}
            <input type="text" inputMode="decimal" required value={amount} onChange={event => setAmount(event.currentTarget.value)} />
          </label>
          <button type="submit" className="button button-primary button-small a6-apply-btn" disabled={disabled}>
            {t('Apply cell repair')}
          </button>
        </div>
      ) : (
        <>
          <p className="mena-evidence a6-proposal-chip">
            {t('Proposed value')}{' '}
            <bdi dir="ltr" className="mena-cell a6-val-chip a6-val-after">{suggestion.after}</bdi>
          </p>
          {confirmCurrency ? (
            <label className="checkbox-label a6-confirm-check">
              <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.currentTarget.checked)} />
              <span>{t('I confirm the amount after removing the currency text.')}</span>
            </label>
          ) : null}
          <button type="submit" className="button button-primary button-small a6-apply-btn" disabled={disabled}>
            {t('Apply cell repair')}
          </button>
        </>
      )}
    </form>
  );
}
