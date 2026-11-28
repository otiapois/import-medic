import type { SignoffBrand } from '../../../core/branding/signoff-brand';
import { auditVat, vatFilenames } from '../../../core/vat-audit/engine';
import type { VatPresetId, VatResult } from '../../../core/vat-audit/engine';

export interface VatJob {
  ledger: File;
  schedule: VatPresetId | File;
  allowSequenceGaps: boolean;
  allowOneCentTolerance: boolean;
  branding?: SignoffBrand;
}

export type VatArtifact = keyof VatResult['files'];
export type VatReply = { result: VatResult; filenames: Record<VatArtifact, string> } | { error: string };

const scope = self as unknown as {
  onmessage: (event: MessageEvent<VatJob>) => void;
  postMessage: (reply: VatReply, transfer?: Transferable[]) => void;
};

async function readSource(file: File) {
  return { filename: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

scope.onmessage = async ({ data: { ledger, schedule, ...options } }) => {
  try {
    const [ledgerSource, rateSchedule] = await Promise.all([
      readSource(ledger),
      typeof schedule === 'string' ? { preset: schedule } : readSource(schedule).then(file => ({ file })),
    ]);
    const result = await auditVat({ ledger: ledgerSource, schedule: rateSchedule, ...options });
    const { filingSummary, register } = result.files;
    scope.postMessage({ result, filenames: vatFilenames }, [filingSummary, register].flatMap(bytes => bytes ? [bytes.buffer] : []));
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : 'The local VAT audit could not finish.' });
  }
};
