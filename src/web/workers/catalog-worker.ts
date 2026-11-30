import { createCatalogSession } from './catalogSession';
import type { CatalogMessage, CatalogReply } from './catalogProtocol';

const scope = self as unknown as {
  onmessage: (event: MessageEvent<CatalogMessage>) => void;
  postMessage: (reply: CatalogReply, transfer?: Transferable[]) => void;
};
const session = createCatalogSession();

scope.onmessage = ({ data: { jobId, id, request } }) => {
  void session.request(request, progress => scope.postMessage({ jobId, id, progress })).then(value => {
    const transfer = 'bytes' in value ? [value.bytes] : [];
    scope.postMessage({ jobId, id, value }, transfer);
  }, (error: unknown) => {
    scope.postMessage({ jobId, id, error: error instanceof Error ? error.message : 'The local catalog operation could not finish.' });
  });
};
scope.postMessage({ ready: true });
