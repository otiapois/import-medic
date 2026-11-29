import { zipSync } from 'fflate';
import { sha256 } from '../../../core/audit/custody';
import { serializeDiagnosticSummary } from '../../../core/diagnostic-summary';
import type { DiagnosticCustodyEntry } from '../../../core/diagnostic-summary';
import { createMenaDiagnosticSummary } from '../../../core/mena-catalog/diagnostic-summary';
import { createMenaCatalogAudit, menaCatalogFilenames, preflightMenaCatalog } from '../../../core/mena-catalog/engine';
import type { MenaCatalogDiagnostic, MenaCatalogInput, MenaCatalogResult } from '../../../core/mena-catalog/engine';
import type { CatalogArtifact, CatalogMessage, CatalogReply, CatalogSeverity, CatalogSummary } from './menaCatalogWorker';

const scope = self as unknown as {
  onmessage: (event: MessageEvent<CatalogMessage>) => void;
  postMessage: (reply: CatalogReply, transfer?: Transferable[]) => void;
};
const csv = 'text/csv;charset=utf-8';
const json = 'application/json;charset=utf-8';
const html = 'text/html;charset=utf-8';
const encode = new TextEncoder();

let run: {
  input: MenaCatalogInput;
  result: MenaCatalogResult;
  groups: Record<CatalogSeverity, MenaCatalogDiagnostic[]>;
  ordered: readonly MenaCatalogDiagnostic[];
  audit?: string;
  diagnosticCustody?: Promise<readonly DiagnosticCustodyEntry[]>;
} | undefined;

async function readLocal(file: File) {
  return { filename: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

async function fileFor(artifact: CatalogArtifact, state: NonNullable<typeof run>) {
  const { input, result } = state;
  if (artifact === 'diagnostic-html' || artifact === 'diagnostic-json') {
    const withHash = async ({ filename, bytes }: MenaCatalogInput['source'], role: DiagnosticCustodyEntry['role']) =>
      ({ filename, role, sha256: await sha256(bytes) });
    state.diagnosticCustody ??= Promise.all([
      withHash(input.source, 'source'),
      ...(input.baseline ? [withHash(input.baseline, 'baseline')] : []),
      ...result.parts.map(part => withHash(part, 'output')),
    ]);
    const summary = createMenaDiagnosticSummary(result, { custody: await state.diagnosticCustody });
    const { bytes: content, ...file } = serializeDiagnosticSummary(summary, artifact === 'diagnostic-html' ? 'html' : 'json');
    return { ...file, content };
  }
  if (artifact === 'audit' || artifact === 'pack') state.audit ??= await createMenaCatalogAudit(input, result);
  if (artifact === 'audit') return { filename: menaCatalogFilenames.audit, content: encode.encode(state.audit), mime: json };
  if (artifact === 'factcheck-html' && result.factCheck) {
    return { filename: menaCatalogFilenames.factCheckHtml, content: encode.encode(result.factCheck.html), mime: html };
  }
  if (artifact === 'factcheck-json' && result.factCheck) {
    return { filename: menaCatalogFilenames.factCheckJson, content: encode.encode(result.factCheck.json), mime: json };
  }
  if (result.status !== 'ready' || !result.parts.length) throw new Error('Import files are held until the catalog check passes.');
  if (artifact === 'pack') {
    const files = Object.fromEntries(result.parts.map(({ filename, bytes }) => [filename, bytes]));
    files[menaCatalogFilenames.audit] = encode.encode(state.audit);
    if (result.rollback) files[result.rollback.filename] = result.rollback.bytes;
    if (result.factCheck) {
      files[menaCatalogFilenames.factCheckHtml] = encode.encode(result.factCheck.html);
      files[menaCatalogFilenames.factCheckJson] = encode.encode(result.factCheck.json);
    }
    return { filename: `${input.preset}-ready-pack.zip`, content: zipSync(files, { level: 3 }), mime: 'application/zip' };
  }
  const part = artifact === 'rollback' ? result.rollback : typeof artifact === 'number' ? result.parts[artifact] : undefined;
  if (!part) throw new Error('This catalog file is unavailable for the current check.');
  return { filename: part.filename, content: part.bytes, mime: csv };
}

scope.onmessage = ({ data: { id, request } }) => {
  void (async () => {
    try {
      if (request.type === 'check') {
        const [source, baseline] = await Promise.all([readLocal(request.source), request.baseline ? readLocal(request.baseline) : undefined]);
        const input: MenaCatalogInput = { preset: request.preset, source, baseline, strict: true };
        const result = preflightMenaCatalog(input);
        const groups: NonNullable<typeof run>['groups'] = { BLOCKER: [], REVIEW_REQUIRED: [], SAFE_AUTO_FIX: [] };
        for (const issue of result.diagnostics) groups[issue.severity].push(issue);
        run = { input, result, groups, ordered: [...groups.BLOCKER, ...groups.REVIEW_REQUIRED, ...groups.SAFE_AUTO_FIX] };
        const { status, summary, parts, rollbackStatus, factCheck } = result;
        const value: CatalogSummary = {
          status, summary, parts: parts.map(({ filename, rowCount, bytes }) => ({ filename, rowCount, size: bytes.byteLength })),
          rollbackStatus,
          issueCounts: { BLOCKER: groups.BLOCKER.length, REVIEW_REQUIRED: groups.REVIEW_REQUIRED.length, SAFE_AUTO_FIX: groups.SAFE_AUTO_FIX.length },
          factCheck: factCheck ? { complete: factCheck.complete, count: factCheck.changes.length, first: factCheck.changes[0] } : null,
        };
        scope.postMessage({ id, value });
        return;
      }
      if (!run) throw new Error('Wait for the current catalog check.');
      if (request.type === 'issues') {
        const { severity, page, pageSize } = request;
        const issues = severity ? run.groups[severity] : run.ordered;
        const start = page * pageSize;
        scope.postMessage({ id, value: { rows: issues.slice(start, start + pageSize), total: issues.length, page } });
        return;
      }
      const { filename, content, mime } = await fileFor(request.artifact, run);
      const bytes = Uint8Array.from(content).buffer;
      scope.postMessage({ id, value: { filename, bytes, mime } }, [bytes]);
    } catch (error) {
      scope.postMessage({ id, error: error instanceof Error ? error.message : 'The local catalog operation could not finish.' });
    }
  })();
};
