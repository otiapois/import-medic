import { validateDiagnosticNetworkEvidence } from '../diagnostic-summary';
import type { DiagnosticCustodyEntry, DiagnosticNetworkEvidence, DiagnosticSummary } from '../diagnostic-summary';
import type { InlineRepairChange } from '../inline-repair/engine';
import type { MenaCatalogResult } from './types';

export function createMenaDiagnosticSummary(result: MenaCatalogResult, {
  custody = [], networkEvidence, inlineChanges,
}: { custody?: readonly DiagnosticCustodyEntry[]; networkEvidence?: DiagnosticNetworkEvidence; inlineChanges?: readonly InlineRepairChange[] } = {}): DiagnosticSummary {
  const { filename, preset, rows, categories } = result.diagnosticSummary;
  return {
    version: 1, kind: 'mena-catalog', profile: preset, filename, status: result.status, rows, categories,
    ...(inlineChanges?.length ? { inlineChanges } : {}),
    custody: custody.filter(entry => entry.role !== 'output' || result.parts.some(part => part.filename === entry.filename)),
    processing: 'browser-local-capable', networkEvidence: validateDiagnosticNetworkEvidence(networkEvidence),
  };
}
