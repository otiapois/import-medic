import type { ColumnSelection } from '../../core/shopify-price-diff/types';
import type { WorkspaceProfile } from '../../core/shopify-price-diff/workspace-profile';

export function withWorkspaceDefaults(selection: ColumnSelection, profile: WorkspaceProfile): ColumnSelection {
  const { dropThresholdPercent, increaseThresholdPercent, inventoryDropThresholdPercent, pricingRule: tiered } = profile;
  if (!tiered && dropThresholdPercent === undefined && increaseThresholdPercent === undefined && inventoryDropThresholdPercent === undefined) return selection;
  const rule = selection.pricingRule;
  const fx = rule?.fx;
  const compareAtRule = rule?.compareAtRule;
  const pricingRule = tiered ? {
    ...tiered,
    ...(fx ? { fx: fx.storeCurrency === profile.storeCurrency ? fx : { ...fx, storeCurrency: profile.storeCurrency, fxRate: '' } } : {}),
    ...(compareAtRule ? { compareAtRule } : {}),
  } : rule;
  return {
    ...selection,
    dropThresholdPercent: dropThresholdPercent ?? selection.dropThresholdPercent,
    increaseThresholdPercent: increaseThresholdPercent ?? selection.increaseThresholdPercent,
    inventoryDropThresholdPercent: inventoryDropThresholdPercent ?? selection.inventoryDropThresholdPercent,
    ...(pricingRule ? { pricingRule } : {}),
    confirmed: false,
    sameCurrencyConfirmed: false,
    fxRateConfirmed: false,
  };
}
