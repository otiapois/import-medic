import { reconcileRma, rmaFilenames } from '../../../core/rma-reconcile/engine';
import type { SignoffBrand } from '../../../core/branding/signoff-brand';
import type { RmaResult } from '../../../core/rma-reconcile/engine';

export interface RmaJob {
  orders: File;
  inspection: File;
  refunds?: File;
  branding?: SignoffBrand;
}

export type RmaArtifact = keyof RmaResult['files'];
export type RmaReply = { result: RmaResult; filenames: Record<RmaArtifact, string> } | { error: string };

const scope = self as unknown as {
  onmessage: (event: MessageEvent<RmaJob>) => void;
  postMessage: (reply: RmaReply, transfer?: Transferable[]) => void;
};

async function readCsv(file: File) {
  return { filename: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

scope.onmessage = async ({ data: { orders, inspection, refunds, branding } }) => {
  try {
    const [orderSource, inspectionSource, refundSource] = await Promise.all([
      readCsv(orders), readCsv(inspection), refunds ? readCsv(refunds) : undefined,
    ]);
    const result = await reconcileRma({ orders: orderSource, inspection: inspectionSource, refunds: refundSource, branding });
    const { refundLedger, restockDelta, writeoffLedger } = result.files;
    const transfer = [refundLedger, restockDelta, writeoffLedger].flatMap((bytes) => bytes ? [bytes.buffer] : []);
    scope.postMessage({ result, filenames: rmaFilenames }, transfer);
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : 'The local CSVs could not be reconciled.' });
  }
};
