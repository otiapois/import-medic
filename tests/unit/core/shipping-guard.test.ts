import { describe, expect, it } from 'vitest';
import { auditShippingAndHandles } from '../../../src/core/catalog/shipping-guard';
import { decodeCsv, parseCsv, serializeCsv } from '../../../src/core/csv';

const csv = (text: string) => {
  const [header, ...rows] = parseCsv(decodeCsv(new TextEncoder().encode(text)).text).records;
  return { headers: header.cells, rows };
};

describe('catalog shipping weight guard', () => {
  it('round trips approved weight changes without rounding or changing an unrelated cell', () => {
    const input = csv('URL handle,Title,SKU,Weight value (grams),Weight unit for display,Shipping Weight (kg),Notes\r\n' +
      'tea,"Tea\r\nbox",٠٠١,۰۰۰.٥٠G,lb,٠.٠٠٠ kg,١٢\r\n' +
      'cup,Cup,0002,١٥٠.٠٠,kg,123456789123456789.123456789,keep');
    const result = auditShippingAndHandles({ ...input, platform: 'shopify-products' });
    expect(result.issues).toEqual([]);
    expect(result.fixes).toEqual([
      { code: 'weight-unit-suffix', rowNumber: 2, column: 'Weight value (grams)', before: '۰۰۰.٥٠G', after: '000.50' },
      { code: 'weight-unit-suffix', rowNumber: 2, column: 'Shipping Weight (kg)', before: '٠.٠٠٠ kg', after: '0.000' },
      { code: 'arabic-indic-digits', rowNumber: 4, column: 'Weight value (grams)', before: '١٥٠.٠٠', after: '150.00' },
    ]);
    const [header, ...exported] = parseCsv(decodeCsv(new TextEncoder().encode(
      serializeCsv(input.headers, result.rows.map(row => row.cells), 'shopify-products'),
    )).text).records;
    expect(header.cells).toEqual(input.headers);
    expect(exported.map(row => row.cells)).toEqual([
      ['tea', 'Tea\r\nbox', '٠٠١', '000.50', 'lb', '0.000', '١٢'],
      ['cup', 'Cup', '0002', '150.00', 'kg', '123456789123456789.123456789', 'keep'],
    ]);
    expect(input.rows[0].cells[3]).toBe('۰۰۰.٥٠G');
    const replay = auditShippingAndHandles({ headers: header.cells, rows: exported, platform: 'shopify-products' });
    expect(replay).toEqual({ rows: exported, fixes: [], issues: [] });
    expect(replay.rows).toBe(exported);
  });

  it.each([
    ['Variant Grams', '0012 grams', '0012'], ['Weight (lbs)', '۱۲.٥ Lb', '12.5'],
    ['Weight [oz]', '9oz', '9'], ['Shipping Weight kg', '9kg', '9'], ['配送重量（公斤）', '۰۰.۷千克', '00.7'],
    ['الوزن بالجرام', '١٠ غرام', '10'], ['重量克', '０', null],
  ])('checks weights in %s against the unit declared on that column', (column, before, after) => {
    const rows = [{ line: 12, cells: [before] }];
    const result = auditShippingAndHandles({ headers: [column], rows });
    if (after === null) {
      expect(result.issues).toEqual([{ code: 'invalid-shipping-weight', column, rowNumber: 12, rawValue: before }]);
      expect(result.rows).toBe(rows);
    } else {
      expect(result.issues).toEqual([]);
      expect(result.fixes).toEqual([{ code: 'weight-unit-suffix', column, rowNumber: 12, before, after }]);
      expect(result.rows[0].cells).toEqual([after]);
    }
  });

  it('holds known mismatched or undeclared units with original physical line and raw text', () => {
    const input = csv('Title,Variant Grams,Weight,Shipping Weight (oz),Variant Weight Unit\n' +
      '"Tea\nset",١.٢ kg,٣ g,٤ lb,kg\nCup,0,0.00,,oz');
    const result = auditShippingAndHandles({ ...input, platform: 'shopify-products' });
    expect(result.issues).toEqual([
      { code: 'shipping-unit-mismatch', rowNumber: 2, column: 'Variant Grams', rawValue: '١.٢ kg', expectedUnit: 'g' },
      { code: 'shipping-unit-mismatch', rowNumber: 2, column: 'Weight', rawValue: '٣ g' },
      { code: 'shipping-unit-mismatch', rowNumber: 2, column: 'Shipping Weight (oz)', rawValue: '٤ lb', expectedUnit: 'oz' },
    ]);
    expect(result.fixes).toEqual([]);
    expect(result.rows).toBe(input.rows);
  });

  it('retains every byte of invalid weight cells and accepts optional blank and zero', () => {
    const values = ['', '0', '000.0000', '-١', '+١ kg', '−۲ kg', 'N/A', '=SUM(١)', '1e3', '1,2', '٠٫٥', '5 stone', '5\nkg', ' 2 '];
    const rows = Object.freeze(values.map((value, index) => Object.freeze({ line: index * 2 + 2, cells: Object.freeze([value]) })));
    const result = auditShippingAndHandles({ headers: ['Weight (kg)'], rows, platform: 'woocommerce-products' });
    expect(result.issues).toEqual(rows.slice(3).map(row => ({
      code: 'invalid-shipping-weight', rowNumber: row.line, column: 'Weight (kg)', rawValue: row.cells[0],
    })));
    expect(result.fixes).toEqual([]);
    expect(result.rows).toBe(rows);
  });

  it('keeps MENA variant labels, dimensions and accounting fields out of the weight rule', () => {
    const headers = ['Weight', 'الوزن', 'Variant Weight', 'Weight unit for display', 'Weight class', 'Length (cm)', 'Weighted cost', 'Shipping weight (g)'];
    const cells = ['250g', '500غ', '٥', 'kg', 'heavy', '٢', '٧', '٢٥٠غ'];
    const rows = [{ line: 2, cells }];
    for (const platform of ['salla-v1', 'zid-v1'] as const) {
      const result = auditShippingAndHandles({ headers, rows, platform });
      expect(result.issues).toEqual([]);
      expect(result.rows[0].cells).toEqual([...cells.slice(0, -1), '250']);
      expect(result.fixes).toHaveLength(1);
    }
  });
});

describe('catalog standalone handle guard', () => {
  it('uses the Shopify repair identity and retains physical lines for adjacent and split duplicates', () => {
    const input = csv('URL handle,Title,Option1 name,Option1 value,SKU,Price,Product image URL,Image position\r\n' +
      'Café Press!,"First\r\nProduct",Title,Default Title,01,10,,\r\n' +
      'Café Press!,,,,,,https://cdn.example/first.jpg,2\r\n' +
      'Café Press!,Second Product,Title,default title,02,20,,\r\n' +
      'other,Other,Title,Default Title,03,30,,\r\n' +
      'cafe-press,Third Product,,,04,30,,');
    const result = auditShippingAndHandles({ ...input, platform: 'shopify-products' });
    expect(result.issues).toEqual([
      { code: 'duplicate-standalone-handle', rowNumber: 5, column: 'URL handle', rawValue: 'Café Press!', relatedRow: 2 },
      { code: 'duplicate-standalone-handle', rowNumber: 7, column: 'URL handle', rawValue: 'cafe-press', relatedRow: 2 },
    ]);
    expect(result.rows).toBe(input.rows);
    expect(result.fixes).toEqual([]);
  });

  it('keeps positive Shopify variant and image continuations independent of another product reusing their handle', () => {
    const input = csv('Handle,Title,Option1 Name,Option1 Value,Option2 Name,Option2 Value,Variant SKU,Variant Price,Image Src,Image Alt Text\n' +
      'shirt,Shirt,Color,Red,Size,S,S-1,15,,\n' +
      'shirt,,,,,,,,https://cdn.example/shirt.jpg,front\n' +
      'shirt,,,Blue,,M,S-2,16,,\n' +
      'shirt,Shirt,Color,Black,Size,L,S-3,17,,\n' +
      'shirt,A separate product,Color,Pink,Size,XL,P-1,18,,\n' +
      'shirt,,,White,,XS,P-2,19,,');
    expect(auditShippingAndHandles(input).issues).toEqual([
      { code: 'duplicate-standalone-handle', rowNumber: 6, column: 'Handle', rawValue: 'shirt', relatedRow: 2 },
    ]);
  });

  it('finds identical products even without prices or SKUs and does not treat Default Title as proof', () => {
    const input = csv('Handle,Title,Option1 name,Option1 value,SKU\n' +
      'single,Single,Title,Default Title,\n' +
      'single,Single,,default title,\n' +
      'single,,,Default Title,other');
    expect(auditShippingAndHandles(input).issues.map(({ rowNumber, relatedRow }) => [rowNumber, relatedRow])).toEqual([[3, 2], [4, 2]]);
  });

  it('requires option evidence rather than a repeated SKU or a blank title for a Shopify variant', () => {
    const input = csv('Handle,Title,Option1 Name,Option1 Value,SKU\n' +
      'first,First,Color,,\nfirst,,,Blue,SKU-01\nfirst,,,,SKU-02');
    expect(auditShippingAndHandles(input).issues).toEqual([
      { code: 'duplicate-standalone-handle', rowNumber: 4, column: 'Handle', rawValue: 'first', relatedRow: 2 },
    ]);
  });

  it('keeps an untitled SKU with missing options under its established variant group', () => {
    const input = csv('Handle,Title,Option1 Name,Option1 Value,SKU,Variant Grams\n' +
      'pot,Pot,Color,Blue,00123,500\npot,,,,00124,-0.5\npot,Separate pot,,,00125,550');
    expect(auditShippingAndHandles(input).issues).toEqual([
      { code: 'invalid-shipping-weight', rowNumber: 3, column: 'Variant Grams', rawValue: '-0.5' },
      { code: 'duplicate-standalone-handle', rowNumber: 4, column: 'Handle', rawValue: 'pot', relatedRow: 2 },
    ]);
  });

  it('leaves image-only rows and unsupported handle schemas alone', () => {
    const input = csv('Handle,Title,Image Src,Image Position,Image Alt Text\n' +
      'one,One,https://cdn.example/one.jpg,1,front\n' +
      'one,,https://cdn.example/one-2.jpg,2,back\n' +
      'one,,https://cdn.example/one-3.jpg,3,side');
    expect(auditShippingAndHandles(input).issues).toEqual([]);
    const ambiguous = csv('Handle,URL handle,Title\none,one,One\none,one,Another');
    expect(auditShippingAndHandles(ambiguous).issues).toEqual([]);
    expect(auditShippingAndHandles(csv('Handle,Note\none,x\none,y')).issues).toEqual([]);
  });

  it('links Woo variations using the original parent SKU and ID and checks independent product slugs', () => {
    const input = csv('ID,Type,SKU,Parent,Name,Product slug,Images\n' +
      '51,variable,P-01,,Product,product,\n' +
      '52,variation,P-02,id:51,Blue,product,\n' +
      '53,variation,P-03,P-01,Red,product,\n' +
      ',,,,,product,https://cdn.example/product.jpg\n' +
      '54,"simple, virtual",P-04,,Independent, PRODUCT ,\n' +
      '55,variation,P-05,id:54,Unproven child,product,\n' +
      '56,variation,P-06,p-01,Mismatched parent,product,');
    const issues = [6, 7, 8].map(rowNumber => ({
      code: 'duplicate-standalone-handle', rowNumber, column: 'Product slug', rawValue: rowNumber === 6 ? ' PRODUCT ' : 'product', relatedRow: 2,
    }));
    expect(auditShippingAndHandles({ ...input, platform: 'woocommerce-products' }).issues).toEqual(issues);
    expect(auditShippingAndHandles({ ...input, platform: 'generic-csv' }).issues).toEqual(issues);
  });

  it('holds when Woo variation evidence cannot resolve one unique variable owner', () => {
    const input = csv('ID,Type,SKU,Parent,Name,Slug\n' +
      '51,variable,SAME,,One,one\n' +
      '52,variable,SAME,,Two,two\n' +
      '53,variation,CHILD,SAME,Child,one');
    expect(auditShippingAndHandles(input).issues).toEqual([
      { code: 'duplicate-standalone-handle', rowNumber: 4, column: 'Slug', rawValue: 'one', relatedRow: 2 },
    ]);
  });
});
