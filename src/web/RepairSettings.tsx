import { useId } from 'react';
import type { CreditDebitConvention, DateOrder, PlatformId, QuickBooksLayout, RepairOptions, StripePayPalOutput } from '../core/types';
import { useUiLocale } from './i18n/useUiLocale';

export interface RepairSettingsProps {
  platform: Exclude<PlatformId, 'shopify-products'>;
  options: RepairOptions;
  id: string;
  updateOption: <K extends keyof RepairOptions>(key: K, value: RepairOptions[K]) => void;
}

export default function RepairSettings({ platform, options, id, updateOption }: RepairSettingsProps) {
  const { t } = useUiLocale();
  const isXero = platform === 'xero-bank';
    return platform === 'quickbooks-bank' ? (
      <fieldset className="repair-options">
        <legend>{t('Import settings')}</legend>
        <label>
          {t('QuickBooks output layout')}
          <select value={options.qboLayout} onChange={(event) => updateOption('qboLayout', event.currentTarget.value as QuickBooksLayout)}>
            <option value="3col">{t('3 columns · Amount')}</option>
            <option value="4col">{t('4 columns · Credit and Debit')}</option>
          </select>
        </label>
        <DateFormatField value={options.dateOrder} onChange={(value) => updateOption('dateOrder', value)} />
        <label>
          {t('Credit / Debit convention')}
          <select value={options.qboCreditDebit} onChange={(event) => updateOption('qboCreditDebit', event.currentTarget.value as CreditDebitConvention)}>
            <option value="auto">{t('Auto (confirm if ambiguous)')}</option>
            <option value="bank">{t('Bank · Credit is money in')}</option>
            <option value="intuit">{t('Intuit example · Credit is payments')}</option>
          </select>
        </label>
        {options.qboLayout === '4col' ? (
          <p className="field-help">{t('In the output, map Credit to Money Spent and Debit to Money Received.')}</p>
        ) : null}
      </fieldset>
    ) : platform === 'stripe-paypal' ? (
      <fieldset className="repair-options">
        <legend>{t('Import settings')}</legend>
        <label>
          {t('Export format')}
          <select value={options.stripePayPalOutput} onChange={(event) => updateOption('stripePayPalOutput', event.currentTarget.value as StripePayPalOutput)}>
            <option value="accounting">{t('Standard accounting')}</option>
            <option value="quickbooks-3col">{t('QuickBooks Bank · 3 columns')}</option>
          </select>
        </label>
        <DateFormatField value={options.dateOrder} onChange={(value) => updateOption('dateOrder', value)} />
        <label className="checkbox-label">
          <input type="checkbox" checked={options.excludePayPalMemo} onChange={(event) => updateOption('excludePayPalMemo', event.currentTarget.checked)} />
          <span>{t('Exclude PayPal Memo rows')}</span>
        </label>
        <label>
          <span id={`${id}-fee-label`}>{t('Fee convention')}</span>
          <select value={options.stripePayPalFeeConvention} aria-labelledby={`${id}-fee-label`} aria-describedby={`${id}-fee-help`}
            onChange={(event) => updateOption('stripePayPalFeeConvention', event.currentTarget.value as RepairOptions['stripePayPalFeeConvention'])}>
            <option value="auto">{t('Auto (source headers)')}</option>
            <option value="deduction">{t('Stripe / deduction (Gross − Fee)')}</option>
            <option value="signed-movement">{t('PayPal / signed movement (Gross + Fee)')}</option>
          </select>
        </label>
        <p className="field-help" id={`${id}-fee-help`}>{t('If your export has generic headers, choose the convention used by the source report.')}</p>
      </fieldset>
    ) : (
      <fieldset className="repair-options">
        <legend>{t('Import settings')}</legend>
        <DateFormatField value={options.dateOrder} onChange={(value) => updateOption('dateOrder', value)} helpId={`${id}-date-help`} />
        <p className="field-help" id={`${id}-date-help`}>{t('Choose the date order used by the source for dates like 04/05/2026.')}</p>
        {isXero ? (
          <p className="field-help">{t('Import into the Xero bank account for the source currency. Include a Balance or Running Balance column to verify the chain.')}</p>
        ) : (
          <p className="field-help">{t('In FreshBooks Expenses, map Merchant to Vendor and Description to Notes. Use the account currency. The Expenses importer reads only the negative rows in a mixed-sign file. Check the transaction types before preparing separate imports.')}</p>
        )}
      </fieldset>
    );
}

function DateFormatField({ value, onChange, helpId }: {
  value: DateOrder | undefined;
  onChange: (value: DateOrder) => void;
  helpId?: string;
}) {
  const { t } = useUiLocale();
  const id = useId();
  return (
    <label htmlFor={id}>
      <span id={`${id}-label`}>{t('Date format')}</span>
      <select id={id} value={value} aria-labelledby={`${id}-label`} aria-describedby={[`${id}-auto`, helpId].filter(Boolean).join(' ')} onChange={(event) => onChange(event.currentTarget.value as DateOrder)}>
        <option value="auto">{t('Auto (Fail-Closed)')}</option>
        <option value="MDY">MM/DD/YYYY</option>
        <option value="DMY">DD/MM/YYYY</option>
      </select>
      <span id={`${id}-auto`} className="field-help">{t('In Auto, an ambiguous date holds the export until you choose its date order.')}</span>
    </label>
  );
}
