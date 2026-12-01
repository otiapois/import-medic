import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { auditPriceGuardrails } from '../../../src/core/pricing/price-guardrails';
import { openWorkbook } from '../../../src/core/xlsx';
import { buildSimpleXlsx } from '../../../src/web/workbench/simpleXlsxExport';

const sheet = 'xl/worksheets/sheet1.xml';
const styles = 'xl/styles.xml';

describe('homepage workbook text and number formats', () => {
  it('round-trips XML-forbidden controls and literal escape-looking text exactly', () => {
    const values = [
      'North\u000bSouth _x000B_ & <東>', '\u0000\u0001\u000c\u001f\ufffe\uffff',
      'a\r\nb\tc 😀', '_x000B_x000C_', '_x000B\u000c', '_x005F_x000B_',
    ];
    const bytes = buildSimpleXlsx('Table', ['Notes'], values.map(value => ({ cells: [value] })));
    const xml = strFromU8(unzipSync(bytes)[sheet]);
    expect(xml).toContain('North_x000B_South _x005F_x000B_ &amp; &lt;東&gt;');
    expect(xml).toContain('a_x000D_\nb\tc 😀');
    expect(openWorkbook(bytes).readWorksheets()[0].rows.slice(1).map(row => row.cells[0].value)).toEqual(values);
  });

  it('decodes each rich-text run separately and joins the decoded text', () => {
    const files = unzipSync(buildSimpleXlsx('Table', ['Notes'], [{ cells: ['placeholder'] }]));
    files[sheet] = strToU8(strFromU8(files[sheet]).replace('<t xml:space="preserve">placeholder</t>',
      '<r><t>_x000B</t></r><r><t>__x000C__x005F_x000D_</t></r>'));
    expect(openWorkbook(zipSync(files)).readWorksheets()[0].rows[1].cells[0].value).toBe('_x000B_\u000c_x000D_');
  });

  it('keeps stored SKU and price values when both cells use the same separator mask', () => {
    const files = unzipSync(buildSimpleXlsx('Table', ['Variant SKU', 'Variant Price', 'Barcode', 'Cost', 'Custom', 'Padded SKU'], []));
    files[styles] = strToU8(strFromU8(files[styles])
      .replace('<fonts', '<numFmts count="3"><numFmt numFmtId="164" formatCode="000-000"/>' +
        '<numFmt numFmtId="165" formatCode="&quot;Item-&quot;000"/>' +
        '<numFmt numFmtId="167" formatCode="00000"/></numFmts><fonts')
      .replace('<cellXfs count="3">', '<cellXfs count="8">')
      .replace('</cellXfs>', '<xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="2"/>' +
        '<xf numFmtId="166"/><xf numFmtId="167"/></cellXfs>'));
    files[sheet] = strToU8(strFromU8(files[sheet]).replace('</sheetData>', '<row r="9">' +
      '<c r="A9" s="3"><v>1234</v></c><c r="B9" s="3"><v>12.00</v></c>' +
      '<c r="C9" s="4"><v>123</v></c><c r="D9" s="5"><v>123.4500</v></c>' +
      '<c r="E9" s="6"><v>5.5000</v></c><c r="F9" s="7"><v>124</v></c></row></sheetData>'));
    const workbook = openWorkbook(zipSync(files));
    expect(workbook.readWorksheets()[0].rows[1]).toEqual({ line: 9, cells: [
      { value: '1234', kind: 'number', identifierDisplay: '001-234' },
      { value: '12.00', kind: 'number', identifierDisplay: '000-012' },
      { value: '123', kind: 'number', numberFormat: '"Item-"000' },
      { value: '123.4500', kind: 'number', numberFormat: 'format id 2' },
      { value: '5.5000', kind: 'number', numberFormat: 'format id 166' },
      { value: '00124', kind: 'text' },
    ] });
    expect(workbook.readSheets('Table')[0].rows[1].cells).toEqual([
      ...['1234', '12.00', '123', '123.4500', '5.5000', '124'].map(value => ({ value, kind: 'number' })),
    ]);
  });
});

it('reviews invalid regular prices only in native WooCommerce shapes and keeps optional blank prices', () => {
  const headers = ['ID', 'Type', 'SKU', 'Name', 'Regular price', 'Sale price', 'Published'];
  const rows = [
    { line: 2, cells: ['1', 'simple', '001', 'Mug', '-25.00', '10.00', '1'] },
    { line: 4, cells: ['2', 'simple', '002', 'Cup', 'twelve', '10.00', '-1'] },
    { line: 5, cells: ['3', 'variable', '003', 'Case', '', '', '1'] },
    { line: 9, cells: ['4', 'simple', '004', 'Pot', '25.00', '30.00', '1'] },
  ];
  expect(auditPriceGuardrails({ headers, rows, platform: 'generic-csv' })).toEqual([
    { code: 'invalid-regular-price', rowNumber: 2, column: 'Regular price', rawValue: '-25.00' },
    { code: 'invalid-regular-price', rowNumber: 4, column: 'Regular price', rawValue: 'twelve' },
    { code: 'invalid-sale-price', rowNumber: 9, column: 'Sale price', rawValue: '30.00' },
  ]);
  expect(auditPriceGuardrails({ headers: headers.slice(3, 6), rows: rows.slice(0, 2).map(({ line, cells }) => ({
    line, cells: cells.slice(3, 6),
  })) })).toEqual([]);
});
