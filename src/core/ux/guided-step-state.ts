export type GuidedStepStatus = 'idle' | 'processing' | 'blocked' | 'ready-with-warnings' | 'ready-clean';

export interface GuidedStepInput {
  status: GuidedStepStatus;
  setupHint?: string;
  holdReason?: string;
  canDownload?: boolean;
  hasRollback?: boolean;
  downloadLabel?: string;
  changeCount?: number;
}

export function deriveGuidedStepState(input: GuidedStepInput): { step: 1 | 2 | 3; status: GuidedStepStatus; nextAction: string } {
  const { status } = input;
  if (status === 'idle') return { step: 1, status, nextAction: input.setupHint?.trim() || 'Add your files or try the demo.' };
  if (status === 'processing') return { step: 2, status, nextAction: 'Wait while ImportMedic checks your files on this device.' };
  if (status === 'blocked') {
    return { step: 2, status, nextAction: input.holdReason?.trim() || 'Fix the highlighted problem before downloading the checked files.' };
  }
  if (status === 'ready-with-warnings') return { step: 2, status, nextAction: 'Check the highlighted warnings before you continue.' };
  if (!input.canDownload) return { step: 2, status, nextAction: 'Review the results below.' };

  const files = input.hasRollback ? 'the update and its matching undo file together' : input.downloadLabel?.trim() || 'the verified files';
  const count = input.changeCount ?? 0;
  const nextAction = count === 1 ? `Review the highlighted change, then download ${files}.`
    : count > 1 ? `Review the ${count} highlighted changes, then download ${files}.` : `Download ${files}.`;
  return { step: 3, status, nextAction };
}
