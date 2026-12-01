import { zipSync } from 'fflate';
import { sha256 } from '../../core/audit/custody';
import { serializeDiagnosticSummary } from '../../core/diagnostic-summary';
import type { DiagnosticCustodyEntry } from '../../core/diagnostic-summary';
import { createInlineRepairLedger, type InlineRepairLedger } from '../../core/inline-repair/engine';
import { createMenaDiagnosticSummary } from '../../core/mena-catalog/diagnostic-summary';
import { createMenaCatalogAudit, menaCatalogFilenames } from '../../core/mena-catalog/engine';
import type { MenaCatalogDiagnostic, MenaCatalogInput } from '../../core/mena-catalog/engine';
import type { CatalogArtifact, CatalogRequest, CatalogResponses, CatalogSessionClient, CatalogSeverity, CatalogSummary, CatalogValue, SimpleHomeDownload, SimpleHomeSummary } from './catalogProtocol';
import type { SimpleTriageResult } from '../workbench/simpleHomeEngine';
const csv = 'text/csv;charset=utf-8';
const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const json = 'application/json;charset=utf-8';
const html = 'text/html;charset=utf-8';
const encode = new TextEncoder();

interface CatalogRun {
  input: MenaCatalogInput;
  ledger: InlineRepairLedger;
  groups: Record<CatalogSeverity, MenaCatalogDiagnostic[]>;
  ordered: readonly MenaCatalogDiagnostic[];
  audit?: string;
  diagnosticCustody?: Promise<readonly DiagnosticCustodyEntry[]>;
}

function groupFindings(input: MenaCatalogInput, ledger: InlineRepairLedger): CatalogRun {
  const groups: CatalogRun['groups'] = { BLOCKER: [], REVIEW_REQUIRED: [], SAFE_AUTO_FIX: [] };
  for (const issue of ledger.result.diagnostics) groups[issue.severity].push(issue);
  return { input, ledger, groups, ordered: [...groups.BLOCKER, ...groups.REVIEW_REQUIRED, ...groups.SAFE_AUTO_FIX] };
}

function summarize({ ledger, groups }: CatalogRun): CatalogSummary {
  const { status, summary, parts, rollbackStatus, factCheck } = ledger.result;
  return {
    status, summary, parts: parts.map(({ filename, rowCount, bytes }) => ({ filename, rowCount, size: bytes.byteLength })),
    rollbackStatus,
    issueCounts: { BLOCKER: groups.BLOCKER.length, REVIEW_REQUIRED: groups.REVIEW_REQUIRED.length, SAFE_AUTO_FIX: groups.SAFE_AUTO_FIX.length },
    factCheck: factCheck ? { complete: factCheck.complete, count: factCheck.changes.length, first: factCheck.changes[0] } : null,
    inline: ledger.summary,
  };
}

async function readLocal(file: File) {
  return { filename: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

async function fileFor(artifact: CatalogArtifact, state: CatalogRun) {
  const { input, ledger } = state;
  const { result, changes } = ledger;
  if (artifact === 'diagnostic-html' || artifact === 'diagnostic-json') {
    const withHash = async ({ filename, bytes }: MenaCatalogInput['source'], role: DiagnosticCustodyEntry['role']) =>
      ({ filename, role, sha256: await sha256(bytes) });
    state.diagnosticCustody ??= Promise.all([
      withHash(input.source, 'source'),
      ...(input.baseline ? [withHash(input.baseline, 'baseline')] : []),
      ...result.parts.map(part => withHash(part, 'output')),
    ]);
    const summary = createMenaDiagnosticSummary(result, {
      custody: await state.diagnosticCustody, inlineChanges: changes.length ? changes : undefined,
    });
    const { bytes: content, ...file } = serializeDiagnosticSummary(summary, artifact === 'diagnostic-html' ? 'html' : 'json');
    return { ...file, content };
  }
  if (artifact === 'inline-audit-csv') {
    const { filename, bytes: content, mime } = ledger.artifact(artifact);
    return { filename, content, mime };
  }
  if (artifact === 'audit' || artifact === 'pack') {
    state.audit ??= await createMenaCatalogAudit(input, result, changes.length ? {
      inlineChanges: changes,
      inlineArtifacts: [
        ledger.artifact('inline-audit-csv'),
        ...(result.status === 'ready' ? [ledger.artifact('original-rollback')] : []),
      ],
    } : undefined);
  }
  if (artifact === 'audit') return { filename: menaCatalogFilenames.audit, content: encode.encode(state.audit), mime: json };
  if (artifact === 'factcheck-html' && result.factCheck) {
    return { filename: menaCatalogFilenames.factCheckHtml, content: encode.encode(result.factCheck.html), mime: html };
  }
  if (artifact === 'factcheck-json' && result.factCheck) {
    return { filename: menaCatalogFilenames.factCheckJson, content: encode.encode(result.factCheck.json), mime: json };
  }
  if (result.status !== 'ready' || !result.parts.length) throw new Error('Import files are held until the catalog check passes.');
  if (artifact === 'original-rollback') {
    const { filename, bytes: content, mime } = ledger.artifact(artifact);
    return { filename, content, mime };
  }
  if (artifact === 'pack') {
    const files = Object.fromEntries(result.parts.map(({ filename, bytes }) => [filename, bytes]));
    files[menaCatalogFilenames.audit] = encode.encode(state.audit);
    if (result.rollback) files[result.rollback.filename] = result.rollback.bytes;
    if (changes.length) {
      for (const id of ['original-rollback', 'inline-audit-csv'] as const) {
        const { filename, bytes } = ledger.artifact(id);
        files[filename] = bytes;
      }
    }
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

function summarizeSimpleHome(result: SimpleTriageResult): SimpleHomeSummary {
  const { fixedCsvBytes, buildFixedXlsx, buildReviewXlsx, rollbackCsvBytes, buildAuditJson, ...summary } = result;
  return { ...summary, hasFixedCsv: fixedCsvBytes !== null, hasFixedXlsx: buildFixedXlsx !== null, hasOriginal: rollbackCsvBytes !== null };
}

export async function createSimpleHomeDownload(result: SimpleTriageResult, request: SimpleHomeDownload): Promise<CatalogResponses['simple-download']> {
  let file: { content: Uint8Array | null; filename: string; mime: string };
  switch (request.artifact) {
    case 'fixed-csv':
      file = { content: result.fixedCsvBytes, filename: result.fixedFilename, mime: csv };
      break;
    case 'fixed-xlsx':
      file = { content: result.buildFixedXlsx?.(request.sheetName) ?? null, filename: result.fixedXlsxFilename, mime: xlsx };
      break;
    case 'review-xlsx': {
      const labels = new Map(request.labels.map(({ id, title, detail }) => [id, { title, detail }]));
      const content = result.buildReviewXlsx({
        ...request.copy,
        formatTitle: item => labels.get(item.id)?.title ?? item.fallbackTitle,
        formatDetail: item => labels.get(item.id)?.detail ?? item.detail,
      });
      file = { content, filename: result.reviewXlsxFilename, mime: xlsx };
      break;
    }
    case 'original':
      // Never transfer the buffer held by the current result. More downloads may follow.
      file = { content: result.rollbackCsvBytes, filename: result.rollbackFilename, mime: result.rollbackMimeType };
      break;
    case 'audit':
      file = { content: encode.encode(await result.buildAuditJson()), filename: result.auditFilename, mime: json };
      break;
  }
  if (!file.content) throw new Error('This file is unavailable for the current check.');
  return { filename: file.filename, bytes: Uint8Array.from(file.content).buffer, mime: file.mime };
}

export function createCatalogSession(signal?: AbortSignal): CatalogSessionClient {
  let run: CatalogRun | undefined;
  let simpleRun: SimpleTriageResult | undefined;

  const execute = async (request: CatalogRequest, onProgress?: Parameters<CatalogSessionClient['request']>[1]): Promise<CatalogValue> => {
    signal?.throwIfAborted();
    if (request.type === 'simple-check') {
      const { analyzeSimpleFile } = await import('../workbench/simpleHomeEngine');
      signal?.throwIfAborted();
      const result = await analyzeSimpleFile(request.source, request.options);
      signal?.throwIfAborted();
      simpleRun = result;
      return summarizeSimpleHome(result);
    }
    if (request.type === 'simple-download') {
      if (!simpleRun) throw new Error('Wait for the current file check.');
      const download = await createSimpleHomeDownload(simpleRun, request);
      signal?.throwIfAborted();
      return download;
    }
    if (request.type === 'check') {
      const [source, baseline] = await Promise.all([readLocal(request.source), request.baseline ? readLocal(request.baseline) : undefined]);
      signal?.throwIfAborted();
      const input: MenaCatalogInput = { preset: request.preset, source, baseline, strict: true };
      run = groupFindings(input, createInlineRepairLedger(input, onProgress));
      return summarize(run);
    }
    if (!run) throw new Error('Wait for the current catalog check.');
    if (request.type === 'issues') {
      const { severity, page, pageSize } = request;
      const { ledger } = run;
      const issues = severity ? run.groups[severity] : run.ordered;
      const start = page * pageSize;
      return {
        rows: issues.slice(start, start + pageSize).map(issue => ({ issue, suggestion: ledger.suggestionFor(issue) })),
        total: issues.length,
        page,
      };
    }
    if (request.type === 'download') {
      const { filename, content, mime } = await fileFor(request.artifact, run);
      signal?.throwIfAborted();
      return { filename, bytes: Uint8Array.from(content).buffer, mime };
    }
    const edit = request.type === 'apply' ? run.ledger.apply(request.patch) : run.ledger[request.type]();
    if (!edit.ok) return edit;
    run = groupFindings(run.input, edit.ledger);
    return { ok: true, result: summarize(run) };
  };

  return {
    request<R extends CatalogRequest>(request: R, onProgress?: Parameters<CatalogSessionClient['request']>[1]) {
      return execute(request, onProgress) as Promise<CatalogResponses[R['type']]>;
    },
  };
}
