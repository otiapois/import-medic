import { serializeCsv } from '../csv';
import { menaCatalogHeaders } from './source';
import type { MenaCatalogPreset, MenaCatalogSource } from './types';

export function buildMenaCatalogTrapDemo(preset: MenaCatalogPreset = 'salla-v1'): { source: MenaCatalogSource; baseline: MenaCatalogSource } {
  const fields = menaCatalogHeaders[preset];
  const headers = [fields.name[0], fields.price[0], fields.sku[0], fields.variant[0], fields.size[0], fields.weight[0],
    fields.supplierSku[0], fields.quantity[0], fields.images[0], fields.currency[0], 'Notes'];
  const rows = [
    ['مطحنة القهوة Coffee Grinder 咖啡磨豆机', '289.50', 'XG-120', 'Black', '', '', '', '10', '', 'SAR', 'Price control'],
    ['عبوة الشاي Tea Tin 茶叶罐', '39.00', '00419', 'Silver', '10-12', '', '', '007', '', 'SAR', 'Leading-zero control'],
    ['قهوة بن Coffee Beans', '45.00', 'SV-250', 'Small', '', '250g', 'WAVE-7', '4', '', 'SAR', 'Supplier weight'],
    ['قهوة بن Coffee Beans', '65.00', 'SV-500', 'Large', '', '500g', 'WAVE-7', '6', 'https://images.example/a.jpg;https://images.example/b.jpg', 'SAR', 'Supplier weight'],
    ['حقيبة Canvas Bag', '29.00', 'DP-5', 'Blue', '', '', '', '2', '', 'SAR', 'Duplicate SKU'],
    ['حقيبة Canvas Bag', '32.00', 'DP-5', 'Sand', '', '', '', '3', '', 'SAR', 'Duplicate SKU'],
    ['ميزان المطبخ Kitchen Scale', '299.50 ريال', 'PX-75', 'White', '', '', '', '5', '', 'SAR', 'Price includes currency text'],
    ['??? 量杯', '18.00', '4.19E+11', 'Clear', '10-Oct', '', '', '8', '', 'SAR', 'Spreadsheet-formatted identifiers'],
    ['كوب Mug 杯子', '19.90', 'IMG-1', 'Red', '', '', '', '9', ' https://images.example/mug.jpg , https://images.example/mug-side.jpg ', 'SAR', '=1+1'],
    ['حصيرة Bath Mat 防滑垫', '22.00', 'CN-22', 'Green', '', '', '', '0', '', 'SAR', 'Unchanged control'],
  ];
  const oldPrice = [...rows[0]];
  oldPrice[1] = '299.50';
  const prior = [oldPrice, rows[1], rows[8], rows[9]];
  const encode = (version: string, records: string[][]): MenaCatalogSource => ({
    filename: preset + '-' + version + '.csv',
    bytes: new TextEncoder().encode(serializeCsv(headers, records, preset)),
  });
  return { source: encode('v02', rows), baseline: encode('v01', prior) };
}
