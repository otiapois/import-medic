import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const forbiddenGlobals = new Set([
  'window', 'document', 'self', 'navigator', 'location', 'history', 'screen', 'localStorage', 'sessionStorage', 'indexedDB',
  'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'Worker', 'SharedWorker', 'BroadcastChannel', 'MessageChannel',
  'File', 'FileReader', 'Blob', 'FormData', 'Image', 'DOMParser', 'MutationObserver', 'postMessage', 'onmessage',
  'importScripts', 'requestAnimationFrame',
]);
const browserMembers = new Set([
  'querySelector', 'querySelectorAll', 'getElementById', 'createElement', 'appendChild', 'ownerDocument',
  'localStorage', 'sessionStorage', 'indexedDB', 'postMessage', 'onmessage', 'sendBeacon',
]);

it('keeps runtime browser APIs and network transports out of the core', () => {
  const files = readdirSync('src/core', { recursive: true, encoding: 'utf8' })
    .filter(name => name.endsWith('.ts')).map(name => resolve('src/core', name));
  const program = ts.createProgram(files, { noResolve: true, noLib: true, target: ts.ScriptTarget.ES2022, types: [] });
  const checker = program.getTypeChecker();
  const hits: string[] = [];
  for (const file of files) {
    const source = program.getSourceFile(file)!;
    const record = (node: ts.Node, name: string) => {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      hits.push(file + ':' + (line + 1) + ' ' + name);
    };
    function visit(node: ts.Node) {
      if (ts.isIdentifier(node) && forbiddenGlobals.has(node.text) &&
        !ts.isTypeReferenceNode(node.parent) && !ts.isTypeQueryNode(node.parent) &&
        !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) &&
        !(ts.isBindingElement(node.parent) && (node.parent.name === node || node.parent.propertyName === node))) {
        const symbol = checker.getSymbolAtLocation(node);
        if (!symbol || symbol.declarations?.some(declaration => declaration.getSourceFile().isDeclarationFile)) record(node, node.text);
      } else if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        const member = ts.isPropertyAccessExpression(node) ? node.name : node.argumentExpression;
        if ((ts.isIdentifier(member) && ts.isPropertyAccessExpression(node)) || ts.isStringLiteral(member)) {
          if (browserMembers.has(member.text) ||
            (node.expression.getText(source) === 'globalThis' && forbiddenGlobals.has(member.text))) record(node, member.text);
        }
      } else if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) &&
        /^(?:node:)?(?:https?|http2|net|tls|dgram|undici)$/.test(node.moduleSpecifier.text)) {
        record(node, node.moduleSpecifier.text);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  expect(hits, 'CORE_SCAN must equal 0').toEqual([]);
}, 15_000);
