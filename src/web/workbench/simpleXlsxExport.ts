import { strToU8, zipSync } from 'fflate';

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/\r/g, '&#13;');
}

// ST_Xstring escapes XML-forbidden characters and carriage returns. A literal escape
// prefix also needs protection when the next encoded character will add its closing underscore.
const escapedCharacters = '\\u0000-\\u0008\\u000B-\\u001F\\uD800-\\uDFFF\\uFFFE\\uFFFF';
const spreadsheetEscapes = new RegExp(`_(?=x[0-9a-f]{4}[_${escapedCharacters}])|[${escapedCharacters}]`, 'giu');

function escapeSpreadsheetText(value: string): string {
  return xmlEscape(value.replace(spreadsheetEscapes, character =>
    '_x' + character.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '_'));
}

function colLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export interface XlsxExportRow {
  cells: readonly string[];
  highlight?: 'red' | 'none';
}

/**
 * Build a minimal, standards-compliant OOXML .xlsx workbook locally using fflate.
 * Every cell is stored as an inline text string (t="inlineStr") so Excel NEVER strips
 * leading zeros from text SKUs like 00123 or coerces strings into dates.
 * Style 0 = default text, Style 1 = bold dark header, Style 2 = crimson highlight row.
 */
export function buildSimpleXlsx(sheetName: string, headers: readonly string[], rows: readonly XlsxExportRow[]): Uint8Array {
  const safeSheetName = sheetName.replace(/[\\/*?:[\]]/g, ' ').trim().slice(0, 31)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu, '') || 'Sheet1';
  const allRows: { cells: readonly string[]; style: number }[] = [
    { cells: headers, style: 1 },
    ...rows.map(row => ({ cells: row.cells, style: row.highlight === 'red' ? 2 : 0 })),
  ];

  let colCount = Math.max(headers.length, 1);
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].cells.length > colCount) colCount = rows[i].cells.length;
  }
  const colWidths: number[] = Array.from({ length: colCount }, (_, colIdx) => {
    let maxLen = (headers[colIdx] ?? '').length;
    for (let i = 0; i < Math.min(rows.length, 60); i++) {
      maxLen = Math.max(maxLen, (rows[i].cells[colIdx] ?? '').length);
    }
    return Math.min(Math.max(maxLen + 4, 12), 46);
  });

  const sheetViewsXml =
    '<sheetViews><sheetView tabSelected="1" workbookViewId="0">' +
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
    '</sheetView></sheetViews>';

  const colsXml = `<cols>${colWidths.map((w, idx) =>
    `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`,
  ).join('')}</cols>`;

  const sheetRowsXml = allRows.map((row, rowIdx) => {
    const r = rowIdx + 1;
    const cellsXml = row.cells.map((raw, colIdx) => {
      const ref = `${colLetter(colIdx)}${r}`;
      const text = escapeSpreadsheetText(raw ?? '');
      return `<c r="${ref}" t="inlineStr" s="${row.style}"><is><t xml:space="preserve">${text}</t></is></c>`;
    }).join('');
    return `<row r="${r}">${cellsXml}</row>`;
  }).join('');

  const autoFilterRef = `A1:${colLetter(colCount - 1)}${allRows.length}`;
  const worksheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    sheetViewsXml +
    colsXml +
    `<sheetData>${sheetRowsXml}</sheetData>` +
    `<autoFilter ref="${autoFilterRef}"/>` +
    '</worksheet>';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="3">' +
    '<font><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FF8F2A20"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="4">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFDECEA"/><bgColor indexed="64"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="2">' +
    '<border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left style="thin"><color rgb="FFE4B7B1"/></left><right style="thin"><color rgb="FFE4B7B1"/></right><top style="thin"><color rgb="FFE4B7B1"/></top><bottom style="thin"><color rgb="FFE4B7B1"/></bottom><diagonal/></border>' +
    '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="3">' +
    '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/>' +
    '<xf numFmtId="49" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1"/>' +
    '</cellXfs>' +
    '</styleSheet>';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets><sheet name="${xmlEscape(safeSheetName)}" sheetId="1" r:id="rId1"/></sheets>` +
    '</workbook>';

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '</Types>';

  return zipSync(
    {
      '[Content_Types].xml': strToU8(contentTypesXml),
      '_rels/.rels': strToU8(rootRelsXml),
      'xl/workbook.xml': strToU8(workbookXml),
      'xl/_rels/workbook.xml.rels': strToU8(workbookRelsXml),
      'xl/styles.xml': strToU8(stylesXml),
      'xl/worksheets/sheet1.xml': strToU8(worksheetXml),
    },
    { level: 6 },
  );
}
