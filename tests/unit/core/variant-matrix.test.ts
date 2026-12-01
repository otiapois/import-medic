import { describe, expect, it } from 'vitest';
import { decodeCsv, parseCsv } from '../../../src/core/csv';
import { auditVariantMatrix } from '../../../src/core/variants/variant-matrix';

function audit(platform: Parameters<typeof auditVariantMatrix>[0]['platform'], source: string) {
  const bytes = new TextEncoder().encode(source);
  const { records: [header, ...rows] } = parseCsv(decodeCsv(bytes).text, ',');
  return auditVariantMatrix({ platform, headers: header.cells, rows });
}

describe('variant matrix', () => {
  it('links each later Shopify tuple duplicate to the first physical line and preserves the exact option text', () => {
    const headers = 'URL handle,Title,Option1 name,Option1 value,Option2 name,Option2 value,SKU,Product image URL';
    const rows = [
      'shirt,"Cotton\nshirt",Color,Dark Blue,Size,M,0001,',
      'shirt,,,,,,,https://example.test/one.jpg',
      'shirt,,, Dark   BLUE ,,m,0002,',
      '',
      'shirt,,,DARK BLUE,, M ,0003,',
      'shirt,,,dark blue,,L,0004,',
      'other,Another shirt,Color,Dark Blue,Size,M,0005,',
    ];
    expect(audit('shopify-products', [headers, ...rows].join('\r\n'))).toEqual([
      { code: 'variant-duplicate-options', rowNumber: 5, column: 'Option1 value', rawValue: ' Dark   BLUE ', relatedRow: 2 },
      { code: 'variant-duplicate-options', rowNumber: 7, column: 'Option1 value', rawValue: 'DARK BLUE', relatedRow: 2 },
    ]);
  });

  it('flags the actual Shopify anchor and every blank bound option without matching incomplete tuples', () => {
    const source = [
      'Handle,Title,Option1 Name,Option1 Value,Option2 Name,Option2 Value,SKU,Image Src',
      'dress,,,,,,,https://example.test/dress.jpg',
      'dress,   ,Color,Red,Size,S,1,',
      'dress,Do not use as anchor,,  ,, ,2,',
      'dress,,,,,,3,',
      'solo,,,,,,4,',
    ].join('\n');
    expect(audit('shopify-products', source)).toEqual([
      { code: 'variant-missing-parent-title', rowNumber: 3, column: 'Title', rawValue: '   ' },
      { code: 'variant-missing-option', rowNumber: 4, column: 'Option1 Value', rawValue: '  ' },
      { code: 'variant-missing-option', rowNumber: 4, column: 'Option2 Value', rawValue: ' ' },
      { code: 'variant-missing-option', rowNumber: 5, column: 'Option1 Value', rawValue: '' },
      { code: 'variant-missing-option', rowNumber: 5, column: 'Option2 Value', rawValue: '' },
    ]);
  });

  it('distinguishes an absent Shopify option column from a blank source cell', () => {
    const source = [
      'Handle,Title,Option1 Name,Option1 Value,Option2 Name,SKU',
      'dress,Dress,Color,Red,Size,1',
      'dress,,,Green,,2',
    ].join('\n');
    expect(audit('shopify-products', source)).toEqual([
      { code: 'variant-missing-option', rowNumber: 2, column: 'Option2 Value' },
      { code: 'variant-missing-option', rowNumber: 3, column: 'Option2 Value' },
    ]);
  });

  it('does not group Shopify handles by case, whitespace, or similarity', () => {
    const source = [
      'Handle,Title,Option1 Name,Option1 Value,SKU',
      'dress,Dress,Title,Default Title,1',
      'Dress,Dress,Title,default title,2',
      'dress ,Dress,Title,default title,3',
      ',,,,',
      'dress-2,Dress,Title,default title,4',
    ].join('\n');
    expect(audit('shopify-products', source)).toEqual([]);
  });

  it('does not count a separate Shopify title row as a second variant', () => {
    const source = [
      'Handle,Title,Option1 Name,Option1 Value,SKU,Variant Price',
      'mug,Ceramic mug,Color,,,',
      'mug,,,Blue,00123,10.00',
    ].join('\n');
    expect(audit('shopify-products', source)).toEqual([]);
  });

  it('checks all bound Salla dimensions inside an exact shared product ID', () => {
    const source = [
      'Product ID,Product Name,SKU,Price,Variant,Size,Weight',
      '001,   ,0001,10,Dark Blue,M,5 kg',
      '001,Shirt,0002,11, dark  blue , m , 5 KG ',
      '001,Shirt,0003,12,Green,, ',
      '1,Shirt,0004,10,Dark Blue,M,5 kg',
      ',Shirt,0005,10,Dark Blue,M,5 kg',
      ',shirt,0006,10, dark blue ,m,5 kg',
    ].join('\n');
    expect(audit('salla-v1', source)).toEqual([
      { code: 'variant-missing-parent-title', rowNumber: 2, column: 'Product Name', rawValue: '   ' },
      { code: 'variant-duplicate-options', rowNumber: 3, column: 'Variant', rawValue: ' dark  blue ', relatedRow: 2 },
      { code: 'variant-missing-option', rowNumber: 4, column: 'Size', rawValue: '' },
      { code: 'variant-missing-option', rowNumber: 4, column: 'Weight', rawValue: ' ' },
    ]);
  });

  it('checks linked Zid children and the actual Arabic parent even when the anchor appears later', () => {
    const source = [
      'معرف المنتج,معرف المنتج الأب,اسم المنتج بالعربي,رمز المخزون (SKU),السعر,الخيار,المقاس,الوزن',
      'v1,001,حذاء,01,10,أسود,42,',
      'v2,001,حذاء,02,12, أسود ,42,',
      'v3,001,حذاء,03,12,أزرق,,',
      '001,, ,00,10,,,1',
      'v4,002,حذاء آخر,04,10,أسود,42,',
      '002,,حذاء آخر,05,10,,,',
    ].join('\n');
    expect(audit('zid-v1', source)).toEqual([
      { code: 'variant-duplicate-options', rowNumber: 3, column: 'الخيار', rawValue: ' أسود ', relatedRow: 2 },
      { code: 'variant-missing-option', rowNumber: 4, column: 'المقاس', rawValue: '' },
      { code: 'variant-missing-parent-title', rowNumber: 5, column: 'اسم المنتج بالعربي', rawValue: ' ' },
    ]);
  });

  it('resolves matching ID and SKU references to the same parent and leaves contradictory references ungrouped', () => {
    const source = [
      'Product ID,Parent Product ID,Parent SKU,Product Name,SKU,Price,Variant',
      'P,,,Parent,00,10,',
      'Q,,,Other parent,01,10,',
      'v1,P,,Child,02,10,Red',
      'v2,,00,Child,03,10,Green',
      'v3,P,00,Child,04,10,Blue',
      'v4,P,01,Child,05,10,Blue',
      'v5,,01,Child,06,10,Green',
      'v6,,00,Child,07,10, green ',
    ].join('\n');
    expect(audit('salla-v1', source)).toEqual([
      { code: 'variant-duplicate-options', rowNumber: 9, column: 'Variant', rawValue: ' green ', relatedRow: 5 },
    ]);
  });

  it('does not invent a title anchor for tied or absent parent references', () => {
    const source = [
      'Parent SKU,Arabic Name,SKU,Price,Option,Size',
      ', ,parent,10,,',
      ', ,parent,10,,',
      'parent,,01,12,Blue,M',
      'parent,,02,13, blue , M ',
      'absent,,03,12,Red,M',
      'absent,,04,13,Red,',
      ',,05,13,Red,',
    ].join('\n');
    expect(audit('zid-v1', source)).toEqual([
      { code: 'variant-duplicate-options', rowNumber: 5, column: 'Option', rawValue: ' blue ', relatedRow: 4 },
      { code: 'variant-missing-option', rowNumber: 7, column: 'Size', rawValue: '' },
    ]);
  });

  it('does not use conflicting identity columns or treat tuple separators as option boundaries', () => {
    const conflicting = [
      'Handle,URL handle,Title,Option1 Name,Option1 Value,SKU',
      'dress,dress-2,Dress,Color,Red,1',
      'dress,dress-3,,,Red,2',
    ].join('\n');
    expect(audit('shopify-products', conflicting)).toEqual([]);
    const distinct = [
      'Product ID,Arabic Name,SKU,Price,Option,Size',
      'p,Product,1,10,A|B,C',
      'p,Product,2,10,A,B|C',
    ].join('\n');
    expect(audit('zid-v1', distinct)).toEqual([]);
  });
});
