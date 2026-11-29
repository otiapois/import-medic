import { buildOrderPicklist, orderPicklistFilenames } from '../../../core/order-picklist/engine';
import type { OrderPicklistResult } from '../../../core/order-picklist/engine';
import type { Artifact, PicklistMessage, PicklistReply, PicklistSummary } from './picklistWorker';

const scope = self as unknown as {
  onmessage: (event: MessageEvent<PicklistMessage>) => void;
  postMessage: (reply: PicklistReply, transfer?: Transferable[]) => void;
};
const MIME = {
  picklist: 'text/csv;charset=utf-8',
  exceptions: 'text/csv;charset=utf-8',
  shortages: 'text/csv;charset=utf-8',
  audit: 'application/json;charset=utf-8',
  html: 'text/html;charset=utf-8',
} satisfies Record<Artifact, string>;

let result: OrderPicklistResult | undefined;

async function readFile(file: File) {
  return { filename: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

function pageOf<T>(rows: readonly T[], page: number, pageSize: number) {
  const start = page * pageSize;
  return { rows: rows.slice(start, start + pageSize), total: rows.length, page };
}

scope.onmessage = ({ data: { id, request } }) => {
  void (async () => {
    try {
      if (request.type === 'build') {
        result = undefined;
        const { allowPartialPick, branding } = request;
        const [orders, stock] = await Promise.all([
          Promise.all(request.orders.map(async ({ file, channel }) => ({ ...await readFile(file), channel }))),
          request.stock ? readFile(request.stock) : undefined,
        ]);
        result = await buildOrderPicklist({ orders, stock, allowPartialPick, branding });
        const { status, summary, rows, issues, shortages, files } = result;
        const value = { status, summary, rowCount: rows.length, issueCount: issues.length,
          holdIssueCount: issues.filter(({ severity }) => severity === 'hold').length, shortageCount: shortages.length,
          available: { picklist: files.picklist !== null, exceptions: true, shortages: files.shortages !== null, audit: true,
            html: files.html !== null } } satisfies PicklistSummary;
        scope.postMessage({ id, value });
        return;
      }
      if (!result) throw new Error('Wait for the current pick list review.');
      if (request.type === 'download') {
        const { artifact } = request;
        const file = result.files[artifact];
        if (file === null) throw new Error('This file is held for the current batch.');
        const bytes = typeof file === 'string' ? new TextEncoder().encode(file).buffer : new Uint8Array(file).buffer;
        scope.postMessage({ id, value: { filename: orderPicklistFilenames[artifact], mime: MIME[artifact], bytes } }, [bytes]);
        return;
      }
      const { page, pageSize } = request;
      if (request.type === 'issues') {
        scope.postMessage({ id, value: pageOf(result.issues, page, pageSize) });
      } else if (request.type === 'shortages') {
        const value = pageOf(result.shortages, page, pageSize);
        scope.postMessage({ id, value: { ...value, rows: value.rows.map(({ sources, ...row }) => row) } });
      } else {
        const value = pageOf(result.rows, page, pageSize);
        scope.postMessage({ id, value: { ...value, rows: value.rows.map(({ sources, ...row }) => row) } });
      }
    } catch (error) {
      scope.postMessage({ id, error: error instanceof Error ? error.message : 'The local pick list could not finish.' });
    }
  })();
};
