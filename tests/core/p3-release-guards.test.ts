import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { XMLParser } from 'fast-xml-parser';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { parseCsv } from '../../src/core/csv';
import { openWorkbook } from '../../src/core/xlsx/index';
import ar, { copy as arCopy } from '../../src/web/i18n/ar';
import { english, makeTranslator, UiLocaleContext } from '../../src/web/i18n/ui-locale';
import type { LocalizedTaskCopy } from '../../src/web/i18n/ui-locale';
import zh, { copy as zhCopy } from '../../src/web/i18n/zh-CN';
import type { LaunchTask } from '../../src/web/seo/launch-task';
import { getPage, isSeoLandingPage } from '../../src/web/seo/routes';
import GuidedTaskOptions from '../../src/web/workbench/GuidedTaskOptions';
import {
  analyzeSimpleFile,
  buildSimpleBlockedSample,
  buildSimplePassSample,
} from '../../src/web/workbench/simpleHomeEngine';
import type { SimpleTriageResult } from '../../src/web/workbench/simpleHomeEngine';
import { buildSimpleXlsx } from '../../src/web/workbench/simpleXlsxExport';
import { createSimpleHomeDownload } from '../../src/web/workers/catalogSession';
import type { SimpleHomeDownload } from '../../src/web/workers/catalogProtocol';

const shellPath = 'src/web/workbench/SimpleHomeShell.tsx';
const shell = ts.createSourceFile(shellPath, readFileSync(shellPath, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const csvMime = 'text/csv;charset=utf-8';
const xlsxMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const xmlParser = new XMLParser({
  ignoreAttributes: false,
  trimValues: false,
  parseTagValue: false,
  htmlEntities: true,
  isArray: (name, jPath) => name === 'row' || name === 'c' || name === 'fill' ||
    name === 'font' || jPath === 'styleSheet.cellXfs.xf' || name === 'li',
});

function nodesWithin(root: ts.Node): ts.Node[] {
  const nodes: ts.Node[] = [];
  function visit(node: ts.Node) {
    nodes.push(node);
    ts.forEachChild(node, visit);
  }
  visit(root);
  return nodes;
}

const shellNodes = nodesWithin(shell);

function jsxAttribute(element: ts.JsxOpeningLikeElement, name: string) {
  return element.attributes.properties.find((attr): attr is ts.JsxAttribute =>
    ts.isJsxAttribute(attr) && ts.isIdentifier(attr.name) && attr.name.text === name)?.initializer;
}

function attributeText(element: ts.JsxOpeningLikeElement, name: string) {
  const attr = jsxAttribute(element, name);
  return attr && ts.isStringLiteral(attr) ? attr.text : undefined;
}

function findElement(node: ts.Node, attribute: string, value: string) {
  const elements = nodesWithin(node).filter(ts.isJsxElement)
    .filter(element => attributeText(element.openingElement, attribute) === value);
  expect(elements, `${attribute}=${value}`).toHaveLength(1);
  return elements[0];
}

function shellBinding(name: string) {
  const declaration = shellNodes.filter(ts.isVariableDeclaration)
    .find(node => ts.isIdentifier(node.name) && node.name.text === name);
  if (!declaration?.initializer) throw new Error(`Missing SimpleHomeShell binding ${name}`);
  return declaration.initializer;
}

function clickHandler(element: ts.JsxOpeningLikeElement) {
  const click = jsxAttribute(element, 'onClick');
  if (!click || !ts.isJsxExpression(click) || !click.expression) throw new Error('Missing onClick');
  if (ts.isIdentifier(click.expression)) return click.expression.text;
  if (ts.isArrowFunction(click.expression) && ts.isVoidExpression(click.expression.body)) {
    const call = click.expression.body.expression;
    if (ts.isCallExpression(call) && ts.isIdentifier(call.expression) && call.arguments.length === 0) return call.expression.text;
  }
  throw new Error(`Review the download boundary of ${click.getText(shell)}`);
}

function runResultAction(handler: string, result: SimpleTriageResult, locale: 'en' | 'ar' | 'zh-CN' = 'en') {
  const initializer = shellBinding(handler);
  if (!ts.isCallExpression(initializer) || !ts.isIdentifier(initializer.expression) ||
      initializer.expression.text !== 'useCallback' || !ts.isArrowFunction(initializer.arguments[0])) {
    throw new Error(`Review the download boundary of ${handler}`);
  }
  const downloadFile = vi.fn<(filename: string, content: ArrayBuffer | string, mime: string) => void>();
  const copyPlainTextChecklist = vi.fn(async (_text: string) => true);
  const bindings = {
    result: {
      ...result,
      hasFixedCsv: result.fixedCsvBytes !== null,
      hasFixedXlsx: result.buildFixedXlsx !== null,
      hasOriginal: result.rollbackCsvBytes !== null,
    },
    requestSimpleArtifact: (request: SimpleHomeDownload) => createSimpleHomeDownload(result, request),
    downloadFile,
    copyPlainTextChecklist,
    showToast: vi.fn(),
    setCopiedChecklist: vi.fn(),
    runToken: { current: 0 },
    resultToken: { current: 0 },
    selected: locale,
    t: locale === 'en' ? english : makeTranslator(message => (locale === 'ar' ? ar : zh)[message]),
    formatBlockerDetail: (item: SimpleTriageResult['blockingItems'][number]) => item.detail,
  };
  // Evaluate the actual callback wired by JSX. Inject browser side effects as spies.
  const script = ts.transpile(`
    const BLOCKER_TITLES = ${shellBinding('BLOCKER_TITLES').getText(shell)};
    return (${initializer.arguments[0].getText(shell)});
  `, { target: ts.ScriptTarget.ES2022 });
  const action = new Function(...Object.keys(bindings), script)(...Object.values(bindings)) as () => void | Promise<void>;
  return { action, downloadFile, copyPlainTextChecklist };
}

function workbookXml(bytes: Uint8Array) {
  const archive = unzipSync(bytes);
  expect(Object.keys(archive).sort()).toEqual([
    '[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels',
    'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml',
  ]);
  return {
    worksheet: strFromU8(archive['xl/worksheets/sheet1.xml']),
    styles: strFromU8(archive['xl/styles.xml']),
  };
}

const resultBar = () => findElement(shell, 'className', 'p1-actbar');
const primaryButton = () => findElement(resultBar(), 'data-testid', 'p1-primary-action').openingElement;

describe('P3 release guards', () => {
  it('keeps download-bearing result actions in the CSV/XLSX bar or the advanced drawer', () => {
    const actionBar = resultBar();
    const controls = nodesWithin(actionBar)
      .filter(node => ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))
      .filter(element => jsxAttribute(element, 'onClick') || element.tagName.getText(shell) === 'button');
    expect(controls.map(element => attributeText(element, 'data-testid')).sort()).toEqual([
      'p1-copy-checklist', 'p1-download-xlsx', 'p1-primary-action', 'p1-restart-btn',
    ]);
    for (const node of nodesWithin(actionBar)) {
      if (!ts.isJsxOpeningElement(node) && !ts.isJsxSelfClosingElement(node)) continue;
      expect(ts.isIdentifier(node.tagName) && /^[a-z]/.test(node.tagName.text), node.getText(shell)).toBe(true);
      expect(['a', 'form', 'input'].includes(node.tagName.getText(shell)), node.getText(shell)).toBe(false);
      expect(jsxAttribute(node, 'download')).toBeUndefined();
      expect(node.attributes.properties.some(ts.isJsxSpreadAttribute)).toBe(false);
    }
    expect(clickHandler(findElement(actionBar, 'data-testid', 'p1-restart-btn').openingElement)).toBe('resetToIdle');
    const primaryControls = shellNodes.filter(ts.isJsxOpeningElement)
      .filter(element => attributeText(element, 'className')?.split(' ').includes('p1-btn-primary'));
    expect(primaryControls).toEqual([primaryButton()]);
    const advanced = findElement(shell, 'data-testid', 'p1-advanced-drawer');
    const advancedHandlers = ['p1-adv-rollback', 'p1-adv-audit'].map(id =>
      clickHandler(findElement(advanced, 'data-testid', id).openingElement));
    const allowedHandlers = [
      clickHandler(primaryButton()),
      clickHandler(findElement(actionBar, 'data-testid', 'p1-download-xlsx').openingElement),
      ...advancedHandlers,
    ];
    const downloadHandlers = shellNodes.filter(ts.isCallExpression)
      .filter(call => ts.isIdentifier(call.expression) && call.expression.text === 'downloadFile')
      .map(call => {
        let parent: ts.Node = call.parent;
        while (parent && !ts.isVariableDeclaration(parent)) parent = parent.parent;
        return parent?.name.getText(shell);
      });
    expect([...new Set(downloadHandlers)].sort()).toEqual(allowedHandlers.sort());
    for (const handler of advancedHandlers) expect(controls.map(clickHandler)).not.toContain(handler);
  });

  it.each(['en', 'ar', 'zh-CN'] as const)('executes the %s primary and companion actions with real results', async locale => {
    const pass = await analyzeSimpleFile(buildSimplePassSample(locale));
    const blocked = await analyzeSimpleFile(buildSimpleBlockedSample(locale));
    expect(pass.status).toBe('pass');
    expect(blocked.status).toBe('blocked');
    expect(blocked.fixedCsvBytes).toBeNull();

    const primary = clickHandler(primaryButton());
    const cleanDownload = runResultAction(primary, pass, locale);
    await cleanDownload.action();
    expect(cleanDownload.downloadFile.mock.calls).toEqual([[pass.fixedFilename, pass.fixedCsvBytes!.buffer, csvMime]]);
    expect(cleanDownload.downloadFile.mock.calls[0][0]).toMatch(/\.csv$/i);
    const clean = parseCsv(new TextDecoder().decode(cleanDownload.downloadFile.mock.calls[0][1] as ArrayBuffer));
    expect(clean.records.length - 1).toBe(pass.rowCount);
    expect(clean.records.some(row => row.cells.some(cell => /^0\d+$/.test(cell)))).toBe(true);

    const blockedDownload = runResultAction(primary, blocked, locale);
    await blockedDownload.action();
    expect(blockedDownload.downloadFile).toHaveBeenCalledTimes(1);
    const [name, buffer, mime] = blockedDownload.downloadFile.mock.calls[0];
    expect(name).toBe(blocked.reviewXlsxFilename);
    expect(name).toMatch(/\.xlsx$/i);
    expect(mime).toBe(xlsxMime);
    expect(openWorkbook(new Uint8Array(buffer as ArrayBuffer)).readSheets()[0].rows.length).toBe(blocked.rowCount + 1);

    const fixedExcelHandler = clickHandler(findElement(resultBar(), 'data-testid', 'p1-download-xlsx').openingElement);
    const fixedExcel = runResultAction(fixedExcelHandler, pass, locale);
    await fixedExcel.action();
    expect(fixedExcel.downloadFile).toHaveBeenCalledOnce();
    const [excelName, excelBytes, excelMime] = fixedExcel.downloadFile.mock.calls[0];
    expect(excelName).toBe(pass.fixedXlsxFilename);
    expect(excelName).toMatch(/\.xlsx$/i);
    expect(excelMime).toBe(xlsxMime);
    expect(openWorkbook(new Uint8Array(excelBytes as ArrayBuffer)).readSheets()[0].rows.length).toBe(pass.rowCount + 1);
    const blockedExcel = runResultAction(fixedExcelHandler, blocked, locale);
    await blockedExcel.action();
    expect(blockedExcel.downloadFile).not.toHaveBeenCalled();

    const checklistHandler = clickHandler(findElement(resultBar(), 'data-testid', 'p1-copy-checklist').openingElement);
    const checklist = runResultAction(checklistHandler, blocked, locale);
    await checklist.action();
    expect(checklist.copyPlainTextChecklist).toHaveBeenCalledOnce();
    expect(checklist.downloadFile).not.toHaveBeenCalled();
  });

  it('keeps the existing JSON audit available in Advanced', async () => {
    const advanced = findElement(shell, 'data-testid', 'p1-advanced-drawer');
    const pass = await analyzeSimpleFile(buildSimplePassSample());
    const audit = runResultAction(clickHandler(findElement(advanced, 'data-testid', 'p1-adv-audit').openingElement), pass);
    await audit.action();
    expect(audit.downloadFile).toHaveBeenCalledOnce();
    const [name, body, mime] = audit.downloadFile.mock.calls[0];
    expect(name).toMatch(/\.json$/i);
    expect(mime).toBe('application/json;charset=utf-8');
    expect(JSON.parse(new TextDecoder().decode(body as ArrayBuffer))).toBeInstanceOf(Object);
  });

  it.each([
    { locale: 'zh-CN', copy: zhCopy, t: makeTranslator(message => zh[message]), script: /\p{Script=Han}/u },
    { locale: 'ar', copy: arCopy, t: makeTranslator(message => ar[message]), script: /\p{Script=Arabic}/u },
  ] as const)('renders every launch task with explicit $locale copy and no English fallback', ({ locale, copy, t, script }) => {
    const home = getPage('/');
    if (isSeoLandingPage(home) || !home.guide) throw new Error('Home is missing the task launcher');
    const { groups, featured, orderPicklist } = home.guide;
    const tasks = [...groups.flatMap(group => group.tasks), featured, orderPicklist];
    const taskIds = tasks.map(task => task.id);
    const localized: Record<LaunchTask['id'], LocalizedTaskCopy> = copy.auditTasks;
    expect(taskIds).toHaveLength(new Set(taskIds).size);
    expect(Object.keys(localized).sort()).toEqual(taskIds.sort());

    const markup = renderToStaticMarkup(createElement(
      UiLocaleContext.Provider, { value: { locale, selected: locale, copy, t, select: () => {} } },
      createElement('ul', null, createElement(GuidedTaskOptions, { tasks, onFollow: () => {} })),
    ));
    const items = xmlParser.parse(markup).ul.li;
    expect(items).toHaveLength(tasks.length);
    for (const [index, task] of tasks.entries()) {
      const fields = localized[task.id];
      const why = `${locale}:${task.id}`;
      expect(Object.hasOwn(localized, task.id), why).toBe(true);
      for (const field of ['title', 'outcome', 'starterFor', 'formatNote'] as const) {
        const base = (task as LocalizedTaskCopy)[field];
        if (base === undefined && fields[field] === undefined) continue;
        expect(fields[field], `${why}:${field}`).toMatch(script);
        expect(fields[field], `${why}:${field}`).not.toBe(base);
        const latinTerms = fields[field]?.match(/\p{Script=Latin}+/gu) ?? [];
        expect(latinTerms.filter(term => !launchTerms.has(term)), `${why}:${field} English leak`).toEqual([]);
      }
      if (['CSV', 'CSV / TSV', 'POSIX / PowerShell'].includes(task.formats)) {
        expect(fields.formats, why).toBe(task.formats);
      } else {
        expect(fields.formats, why).toMatch(script);
      }
      const rendered = items[index];
      expect(rendered.a['@_href'], why).toContain(`?lang=${locale}#task=${task.id}`);
      expect(rendered.a.strong['#text'], why).toBe(fields.title);
      expect(rendered.a.span['#text'], why).toBe(fields.formats);
      expect(rendered.p['#text'].trim(), why).toBe([fields.outcome, fields.formatNote].filter(Boolean).join(' '));
    }
  });

  it('recognizes production copy about output parts and catches 5 MB platform claims', () => {
    for (const claim of [
      'Salla has a 5 MB upload limit.',
      'Zid accepts CSV parts under 5 MB only.',
      'The maximum supported upload is 5,000,000 bytes.',
      'الحد الأقصى للرفع على سلة ٥ ميغابايت.',
      'زد يرفض أي ملف أكبر من 5 MB.',
      'Salla 的文件上传上限为 5 MB。',
      'Zid 最大支持 5 兆字节。',
    ]) expect(unscopedFiveMb(claim), claim).toBe(true);
    for (const copy of [
      'Salla / Zid CSV output parts under 5 MB.',
      'CSV split target under 5 MB.',
      'أجزاء CSV الناتجة أقل من 5 MB.',
      '每个分卷均含 BOM，小于本工具的 5 MB 上限（5,000,000 字节）。',
      'A separate tool accepts 25 MB.',
    ]) expect(unscopedFiveMb(copy), copy).toBe(false);

    const hits: string[] = [];
    for (const file of readdirSync('src/web', { recursive: true, encoding: 'utf8' })) {
      if (!/\.(?:[cm]?[jt]sx?|json|html)$/i.test(file) || file.endsWith('.test.ts')) continue;
      const sourcePath = join('src/web', file);
      const code = readFileSync(sourcePath, 'utf8');
      if (!/[5٥۵]/u.test(code)) continue;
      const source = ts.createSourceFile(sourcePath, code, ts.ScriptTarget.Latest, true);
      for (const node of nodesWithin(source)) {
        if (!(ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateLiteralToken(node)) || !/[5٥۵]/u.test(node.text)) continue;
        const copy = ts.isJsxText(node) ? jsxTextContext(node, source) : node.text;
        if (!unscopedFiveMb(copy)) continue;
        const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
        hits.push(`${sourcePath}:${line + 1} ${copy.trim()}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('writes and reads back the freeze, filter, red styles, and exact text in a 70,000-row review XLSX', async () => {
    const rowCount = 70_000;
    const inputRows = Array.from({ length: rowCount }, (_, index) =>
      `${String(index + 123).padStart(6, '0')},${index === 0 ? 'CafÃ©' : 'Plain product'}`);
    const blocked = await analyzeSimpleFile({
      filename: 'p3-large-review.csv',
      bytes: new TextEncoder().encode(`SKU,Name\r\n${inputRows.join('\r\n')}\r\n`),
    });
    expect(blocked.status).toBe('blocked');
    expect(blocked.rowCount).toBe(rowCount);
    expect(blocked.blockedRowCount).toBe(1);
    const client = runResultAction(clickHandler(primaryButton()), blocked);
    await client.action();
    expect(client.downloadFile).toHaveBeenCalledOnce();
    const [name, content, mime] = client.downloadFile.mock.calls[0];
    expect(name).toMatch(/\.xlsx$/);
    expect(mime).toBe(xlsxMime);
    const { worksheet, styles } = workbookXml(new Uint8Array(content as ArrayBuffer));

    // Parse the sheet metadata and selected rows without materializing 420,006 XML cell objects.
    const sheetDataStart = worksheet.indexOf('<sheetData>') + '<sheetData>'.length;
    const sheetDataEnd = worksheet.indexOf('</sheetData>');
    expect(sheetDataEnd).toBeGreaterThan(sheetDataStart);
    const frame = xmlParser.parse(worksheet.slice(0, sheetDataStart) + worksheet.slice(sheetDataEnd)).worksheet;
    expect(frame.sheetViews.sheetView.pane).toMatchObject({
      '@_ySplit': '1', '@_topLeftCell': 'A2', '@_state': 'frozen',
    });
    expect(frame.autoFilter['@_ref']).toBe('A1:F70001');
    const sheetData = worksheet.slice(sheetDataStart, sheetDataEnd);
    let rowNumber = 0;
    let rowOffset = 0;
    for (const rowMatch of sheetData.matchAll(/<row r="(\d+)">[\s\S]*?<\/row>/g)) {
      const [rowXml, position] = rowMatch;
      rowNumber += 1;
      if (rowMatch.index !== rowOffset || Number(position) !== rowNumber) {
        throw new Error(`Unexpected worksheet row ${position} at ${rowNumber}`);
      }
      rowOffset += rowXml.length;
      if (rowNumber !== 1 && rowNumber !== 2 && rowNumber !== 3 && rowNumber !== rowCount + 1) continue;
      const { c: cells } = xmlParser.parse(rowXml).row[0];
      expect(cells.map((cell: { '@_t': string }) => cell['@_t'])).toEqual(Array(6).fill('inlineStr'));
      expect(cells.map((cell: { '@_s': string }) => cell['@_s'])).toEqual(Array(6).fill(rowNumber === 1 ? '1' : rowNumber === 2 ? '2' : '0'));
      const sku = rowNumber === 1 ? 'SKU' : String(rowNumber + 121).padStart(6, '0');
      expect(cells[4]).toMatchObject({ '@_r': `E${rowNumber}`, is: { t: { '#text': sku, '@_xml:space': 'preserve' } } });
    }
    expect(rowNumber).toBe(rowCount + 1);
    expect(rowOffset).toBe(sheetData.length);
    expect(worksheet).not.toMatch(/<f[\s/>]/);
    const stylesheet = xmlParser.parse(styles).styleSheet;
    const redStyle = stylesheet.cellXfs.xf[2];
    expect(redStyle).toMatchObject({ '@_numFmtId': '49', '@_applyFill': '1', '@_applyFont': '1' });
    expect(stylesheet.fills.fill[Number(redStyle['@_fillId'])].patternFill.fgColor['@_rgb']).toBe('FFFDECEA');
    expect(stylesheet.fonts.font[Number(redStyle['@_fontId'])].color['@_rgb']).toBe('FF8F2A20');
  }, 30_000);

  it('reads source rows a linear number of times when writing XLSX', () => {
    function measureRowReads(size: number) {
      let reads = 0;
      const rows = Array.from({ length: size }, () => ({
        get cells() {
          reads += 1;
          return ['00123'];
        },
      }));
      buildSimpleXlsx('Scaling', ['SKU'], rows);
      return reads;
    }
    const first = measureRowReads(1_000);
    const double = measureRowReads(2_000);
    expect(first).toBeGreaterThanOrEqual(1_000);
    expect(first).toBeLessThanOrEqual(4_000);
    expect(double).toBeLessThanOrEqual(first * 2 + 60);
  });

  it('round-trips literal XML and Excel escape syntax and stores formula prefixes as text', () => {
    const visible = `<&>"' &lt; &#65; _x0041_ _x0041_x0042_ 商品 📦\t\n\r`;
    const input = visible + '_x00\u000141_' + '\u0000\u0008\u000B\u000C\u001F\uD800\uFFFE\uFFFF\uDC00';
    const formulaLike = ['=A1', '+42', '-007', '@name', '＝字段', '  =A1'];
    const bytes = buildSimpleXlsx('Review', ['SKU', 'Source'], [
      { cells: ['00123', input], highlight: 'red' },
      ...formulaLike.map(value => ({ cells: ['00419', value] })),
    ]);
    const { worksheet } = workbookXml(bytes);
    expect(worksheet).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/u);
    expect(worksheet).toContain('&lt;&amp;&gt;&quot;&apos; &amp;lt; &amp;#65;');
    expect(worksheet).toContain('_x000D_');
    expect(worksheet).toContain('_x000B_');
    const dataRows = xmlParser.parse(worksheet).worksheet.sheetData.row.slice(1);
    for (const [index, value] of formulaLike.entries()) {
      expect(dataRows[index + 1].c[1]).toMatchObject({ '@_t': 'inlineStr', is: { t: { '#text': value } } });
      expect(dataRows[index + 1].c[1]).not.toHaveProperty('f');
    }
    const [sheet] = openWorkbook(bytes).readSheets();
    expect(sheet.rows.slice(1).map(row => row.cells.map(cell => cell.value))).toEqual([
      ['00123', input], ...formulaLike.map(value => ['00419', value]),
    ]);
  });
});

const launchTerms = new Set([
  'Amazon', 'BOM', 'CLI', 'CSV', 'Excel', 'Online', 'POSIX', 'PowerShell', 'QuickBooks',
  'SEO', 'SKU', 'Salla', 'Shopify', 'TSV', 'UTF', 'WooCommerce', 'XLSX', 'Zid', 'tsv', 'txt',
]);
const fiveMb = /(?<![\p{N}.,٬])(?:[5٥۵]\s*(?:[-–]\s*)?(?:m(?:i)?b\b|megabytes?\b|[Mm]字节|兆(?:字节)?|مي(?:غا|جا)\s?بايت)|[5٥۵][, .٬]?[0٠۰]{3}[, .٬]?[0٠۰]{3}(?!\p{N}))/iu;

function unscopedFiveMb(copy: string) {
  const text = copy.replace(/&lt;/g, '<').replace(/\s+/g, ' ');
  if (!fiveMb.test(text)) return false;
  if (/(?:salla|zid|سلة|زد)/iu.test(text) &&
      /(?:\b(?:accepts?|rejects?|requires?|upload (?:cap|limit|maximum)|hard (?:cap|limit))\b|الحد الأقصى للرفع|يرفض|上传上限|最大支持)/iu.test(text)) return true;
  const toolCopy = text
    .replace(/(?:\bCSV (?:output parts|split target) under 5\s*MB|\bstrictly under 5\s*MB per part|أجزاء CSV (?:الناتجة )?أقل من 5\s*MB)/giu, '')
    .replace(/(?:this tool’s 5 MB limit \(5,000,000 bytes\)|حد الأداة البالغ 5 ميغابايت \(5,000,000 بايت\)|本工具的 5 MB 上限（5,000,000 字节）)/giu, '');
  return fiveMb.test(toolCopy);
}

function jsxTextContext(node: ts.JsxText, source: ts.SourceFile) {
  let container = node.parent;
  if (ts.isJsxElement(container) && ['Ltr', 'bdi', 'strong', 'em', 'b', 'i'].includes(container.openingElement.tagName.getText(source))) {
    if (ts.isJsxElement(container.parent) || ts.isJsxFragment(container.parent)) container = container.parent;
  }
  return container.getText(source).replace(/<\/?[A-Za-z][^>]*>|<>|<\/>|\{' '\}/g, ' ');
}
