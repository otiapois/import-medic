import type { RepairCustody } from '../audit/custody';
import { validateDiagnosticNetworkEvidence } from '../diagnostic-summary';
import type { DiagnosticCategory, DiagnosticCustodyEntry, DiagnosticNetworkEvidence, DiagnosticSummary } from '../diagnostic-summary';
import type { RepairResult } from '../types';

export function repairedCsvFilename(sourceFilename: string): string {
  return (sourceFilename.replace(/\.csv$/i, '') || 'import-medic') + '-repaired.csv';
}

export function createRepairDiagnosticSummary(result: RepairResult, {
  custody, networkEvidence,
}: { custody?: RepairCustody; networkEvidence?: DiagnosticNetworkEvidence } = {}): DiagnosticSummary {
  const { filename, platform, canDownload, issues, diagnosticRows, formulaGuard } = result;
  const categories = new Map<string, DiagnosticCategory>();
  function add(code: string, category: DiagnosticCategory['category'], before: number, applied: number) {
    if (before === 0) return;
    const key = category + ':' + code;
    const previous = categories.get(key);
    const total = (previous?.before ?? 0) + before;
    const fixed = (previous?.applied ?? 0) + applied;
    categories.set(key, { code, category, sourceRole: 'current', before: total, applied: fixed, remaining: total - fixed });
  }
  for (const issue of issues) add(issue.code, issue.severity, 1, canDownload && issue.autoFixed ? 1 : 0);
  add('formula-guard', 'safe-auto-fix', formulaGuard.neutralized.length + formulaGuard.blocked.length, formulaGuard.neutralized.length);
  const fingerprints: DiagnosticCustodyEntry[] = [];
  if (custody) {
    fingerprints.push({ role: 'source', filename, sha256: custody.sourceSha256 });
    if (canDownload && custody.repairedCsvSha256) {
      fingerprints.push({ role: 'output', filename: repairedCsvFilename(filename), sha256: custody.repairedCsvSha256 });
    }
  }
  return {
    version: 1, kind: 'single-file-repair', profile: platform, filename,
    status: canDownload ? (result.needsManualReviewCount ? 'partial' : 'ready') : 'blocked',
    rows: diagnosticRows, categories: [...categories.values()], custody: fingerprints,
    processing: 'browser-local-capable', networkEvidence: validateDiagnosticNetworkEvidence(networkEvidence),
  };
}
