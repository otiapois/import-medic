import demoBaseline from '../../../fixtures/shopify-price-diff/baseline-agency.csv?raw';
import demoSupplier from '../../../fixtures/shopify-price-diff/supplier-agency.csv?raw';
import wooDemoBaseline from '../../../fixtures/woocommerce-price-diff/baseline.csv?raw';
import wooDemoSupplier from '../../../fixtures/woocommerce-price-diff/supplier.csv?raw';
import { BIGCOMMERCE_DEMO } from './bigCommerceDemo';
import type { StorePlatform } from '../../core/shopify-price-diff/workspace-profile';

const demos = {
  shopify: { baseline: demoBaseline, baselineName: 'baseline-agency.csv', supplier: demoSupplier, supplierName: 'supplier-agency.csv' },
  woocommerce: { baseline: wooDemoBaseline, baselineName: 'woocommerce-baseline-synthetic.csv', supplier: wooDemoSupplier, supplierName: 'woocommerce-supplier-synthetic.csv' },
  bigcommerce: BIGCOMMERCE_DEMO,
};

export function priceStudioDemo(platform: StorePlatform, guided: boolean) {
  const demo = demos[platform];
  const supplier = guided && platform === 'shopify'
    ? 'SKU,New Price,Compare-at price\r\n00123,80.00,130.00\r\n00045-XL,24.00,32.00\r\n'
    : demo.supplier;
  return {
    baseline: new File([demo.baseline], demo.baselineName, { type: 'text/csv' }),
    supplier: new File([supplier], demo.supplierName, { type: 'text/csv' }),
  };
}
