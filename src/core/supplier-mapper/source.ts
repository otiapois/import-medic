import { decodeCsv, hasMalformedCsvQuotes, parseCsv } from '../csv';
import { maxMenaCatalogSourceBytes, maxMenaCatalogSourceRows } from '../mena-catalog/source';
import type { SourceRow } from '../shopify-price-diff/types';
import { openWorkbook } from '../xlsx';
import type { SupplierMapperDiagnostic, SupplierMapperSource } from './engine';

export const maxSupplierMapperSourceBytes = maxMenaCatalogSourceBytes;
const maxHeaderColumns = 512;

export function listSupplierMapperWorksheets(bytes: Uint8Array): string[] {
  return openWorkbook(bytes).sheetNames;
}

export function readSupplierMapperSource(source: SupplierMapperSource, add: (issue: SupplierMapperDiagnostic) => void) {
  const { filename, bytes, worksheet } = source;
  const block = (code: string, message: string, line = 1, column = '(file)') =>
    add({ severity: 'BLOCKER', code, line, column, message });
  let rows: SourceRow[] = [];
  let selected: string | null = null;
  if (bytes.byteLength > maxSupplierMapperSourceBytes) {
    block('source-byte-limit', 'Use a supplier file of at most 25,000,000 bytes.');
  } else if (/\.xlsx$/i.test(filename)) {
    try {
      const workbook = openWorkbook(bytes);
      if (worksheet === undefined || !workbook.sheetNames.includes(worksheet)) {
        block('worksheet-required', 'Select an exact visible worksheet from this workbook.');
      } else {
        selected = worksheet;
        rows = workbook.readSheets(worksheet)[0].rows;
      }
    } catch {
      block('invalid-workbook', 'Use a valid XLSX workbook without external relationships or embedded macros.');
    }
  } else if (/\.csv$/i.test(filename)) {
    if (worksheet !== undefined) block('unexpected-worksheet', 'Select a worksheet only for XLSX inputs.');
    const { text, encoding } = decodeCsv(bytes);
    if ((encoding !== 'utf-8' && encoding !== 'utf-8-bom') || text.startsWith('\uFEFF')) {
      block('invalid-encoding', 'Save the source CSV as valid UTF-8 with at most one BOM.');
    } else {
      let lineBreaks = 0;
      let commas = 0;
      for (const [separator] of text.matchAll(/\r\n|[\r\n,]/g)) {
        if (separator === ',' ? ++commas > 2_000_000 : ++lineBreaks > 250_000) {
          block('source-complexity-limit', 'Use at most 250,000 line breaks and 2,000,000 comma characters.');
          return { headers: [], headerLine: 1, rows, worksheet: selected };
        }
      }
      for (const record of parseCsv(text).records) {
        if (record.raw === '' && record.line > 1) continue;
        if (record.parseError || hasMalformedCsvQuotes(record, ',')) {
          block('invalid-csv', 'Fix the malformed comma-delimited record.', record.line, '(record)');
        } else if (rows.length > 0 && record.cells.length !== rows[0].cells.length) {
          block('row-width', 'Match the header’s column count. Quote supplier cells that contain commas.', record.line, '(record)');
        }
        rows.push({ line: record.line, cells: record.cells.map(value => ({ value, kind: 'text' })) });
      }
    }
  } else {
    block('source-format', 'Use a comma-delimited UTF-8 CSV or XLSX supplier file.');
  }

  const header = rows.shift();
  if (!header) {
    if (!/\.xlsx$/i.test(filename) || selected) block('missing-header', 'Provide a header followed by the supplier records.');
    return { headers: [], headerLine: 1, rows, worksheet: selected };
  }
  if (header.cells.length > maxHeaderColumns) {
    block('header-column-limit', 'Use at most 512 header columns.', header.line, '(header)');
    return { headers: [], headerLine: header.line, rows: [], worksheet: selected };
  }
  const headers = Array.from(header.cells, (cell, index) => {
    if (cell && cell.kind !== 'text' && cell.kind !== 'missing') {
      block('invalid-header', 'Use a text value in each header cell.', header.line, 'Column ' + (index + 1));
    }
    return cell?.value ?? '';
  });
  if (rows.length > maxMenaCatalogSourceRows) {
    block('source-row-limit', 'Use at most 100,000 supplier data records.');
    return { headers, headerLine: header.line, rows: [], worksheet: selected };
  }
  return { headers, headerLine: header.line, rows, worksheet: selected };
}
