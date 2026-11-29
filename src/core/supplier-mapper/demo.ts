import { serializeCsv } from '../csv';
import type { SupplierMapperInput, SupplierMapperTarget } from './engine';

export function buildSupplierMapperDemo(target: SupplierMapperTarget = 'salla-v1'): SupplierMapperInput {
  const headers = ['货号', '品名', '单价', '库存', '图片链接', '规格', '标签', '币种'];
  const rows = [
    ['00881', 'زجاجة ماء معزولة / Insulated water bottle', '12.50', '120', 'bottle', 'أزرق Blue', 'تنقل, Travel, travel'],
    ['00925', 'حقيبة غداء قماشية / Canvas lunch tote', '9.20', '85', 'lunch-tote', 'بيج Beige', 'مطبخ, Kitchen, kitchen'],
    ['01046', 'مصباح مكتب قابل للطي / Foldable desk lamp', '26.80', '42', 'desk-lamp', 'أبيض White', 'مكتب, Desk, desk'],
    ['01278', 'حامل هاتف معدني / Metal phone stand', '7.35', '150', 'phone-stand', 'فضي Silver', 'مكتب, Desk, desk'],
    ['01493', 'علبة تخزين قابلة للتكديس / Stackable storage box', '16.40', '70', 'storage-box', 'شفاف Clear', 'تنظيم, Storage, storage'],
    ['01837', 'منشفة رياضية سريعة الجفاف / Quick-dry gym towel', '6.85', '95', 'gym-towel', 'رمادي Gray', 'رياضة, Fitness, fitness'],
    ['02156', 'حصيرة سيليكون للمطبخ / Silicone kitchen mat', '11.50', '64', 'kitchen-mat', 'أخضر Green', 'مطبخ, Kitchen, kitchen'],
    ['02594', 'منظم أسلاك مرن / Flexible cable organizer', '3.80', '210', 'cable-organizer', 'أسود Black', 'تنظيم, Storage, storage'],
    ['03082', 'وسادة سفر مدمجة / Compact travel pillow', '19.95', '38', 'travel-pillow', 'أزرق Blue', 'تنقل, Travel, travel'],
    ['04671', 'فرشاة تنظيف قابلة لإعادة الاستخدام / Reusable cleaning brush', '5.60', '130', 'cleaning-brush', 'أبيض White', 'منزل, Home, home'],
  ].map(([sku, name, cost, stock, image, variant, tags]) =>
    [sku, name, cost, stock, 'https://example.com/' + image + '.jpg', variant + '， ' + variant, tags, 'CNY']);
  return {
    target,
    source: { filename: '1688-supplier-demo.csv', bytes: new TextEncoder().encode('\uFEFF' + serializeCsv(headers, rows, 'salla-v1')) },
    pricing: { sourceCurrency: 'CNY', targetCurrency: 'SAR', fxRate: '0.52', rule: { mode: 'multiplier', multiplier: '2' }, rounding: 'none' },
    ...(target === 'shopify-products' ? {} : { overrides: { 7: 'ignore' } }),
  };
}
