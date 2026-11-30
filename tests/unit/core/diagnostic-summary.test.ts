import { describe, expect, it, vi } from 'vitest';
import { repairCsvWithBytes } from '../../../src/core';
import { sha256 } from '../../../src/core/audit/custody';
import { serializeDiagnosticSummary } from '../../../src/core/diagnostic-summary';
import { createMenaDiagnosticSummary } from '../../../src/core/mena-catalog/diagnostic-summary';
import { preflightMenaCatalog } from '../../../src/core/mena-catalog/engine';
import { createRepairDiagnosticSummary } from '../../../src/core/repair/diagnostic-summary';
import { offlineReportCsp } from '../../../src/core/report-html';
import type { WorkerDownload } from '../../../src/core/worker/protocol';
import type { CatalogMessage, CatalogReply } from '../../../src/web/workers/catalogProtocol';

const encode = (csv: string) => new TextEncoder().encode(csv);
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const header = 'Product Name,Price,SKU,Images\n';
const source = (csv: string, filename = 'current.csv') => ({ filename, bytes: encode(csv) });
const filename = 'catalog</style><script src="https://hostile.test">explode</script> //hostile.test.csv';

describe('before and after diagnostic summaries', () => {
  it('counts all MENA diagnostics across capped details and separates healthy, withheld and applied evidence', () => {
    const normal = 'Healthy,11,00123,\n';
    const changed = 'Fixed,12,00124, https://assets.example.test/photo.png \n';
    const held = Array.from({ length: 503 }, (_, index) => 'Confirm,USD 1,review-' + index + ',\n').join('');
    const result = preflightMenaCatalog({ preset: 'salla-v1', source: source(header + normal + changed + held) });
    expect(result.diagnostics).toHaveLength(500);
    const summary = createMenaDiagnosticSummary(result);
    expect(summary).toMatchObject({
      status: 'partial', networkEvidence: null,
      rows: { sourceRows: 505, reviewedRows: 505, unreviewedRows: 0, blockedRows: 0, needsReviewRows: 503,
        healthyUnchangedRows: 1, healthyUnchangedExportedRows: 1, exportedRows: 2, withheldRows: 503 },
    });
    expect(summary.categories).toEqual([
      { code: 'decorated-price', category: 'review-required', sourceRole: 'current', before: 503, applied: 0, remaining: 503 },
      { code: 'trim-image-list', category: 'safe-auto-fix', sourceRole: 'current', before: 1, applied: 1, remaining: 0 },
      { code: 'add-utf8-bom', category: 'safe-auto-fix', sourceRole: 'current', before: 1, applied: 1, remaining: 0 },
    ]);
    expect(decode(result.parts[0].bytes)).toContain('Healthy,11,00123,');
    expect(decode(result.parts[0].bytes)).toContain('Fixed,12,00124,https://assets.example.test/photo.png');
  });

  it('keeps baseline blockers, rows skipped for a bad header and unknown scope separate', () => {
    const good = source(header + 'Healthy,11,00123,\n');
    const blocked = preflightMenaCatalog({
      preset: 'salla-v1', source: good, baseline: source(header + 'Broken,-1,00123,\n', 'previous.csv'),
    });
    const summary = createMenaDiagnosticSummary(blocked);
    expect(summary.rows).toMatchObject({ healthyUnchangedRows: 1, healthyUnchangedExportedRows: 0, withheldRows: 1 });
    expect(summary.categories).toContainEqual({
      code: 'invalid-price', category: 'blocker', sourceRole: 'baseline', before: 1, applied: 0, remaining: 1,
    });
    const invalid = createMenaDiagnosticSummary(preflightMenaCatalog({
      preset: 'salla-v1', source: source('SKU\n00123\n00124\n'),
    }));
    expect(invalid.rows).toMatchObject({ sourceRows: 2, reviewedRows: 0, unreviewedRows: 2, healthyUnchangedRows: 0, withheldRows: 2 });
    const unknown = createMenaDiagnosticSummary(preflightMenaCatalog({
      preset: 'salla-v1', source: { filename, bytes: Uint8Array.from([0xff]) },
    }));
    expect(unknown.rows).toMatchObject({ sourceRows: null, unreviewedRows: null, healthyUnchangedRows: 0, withheldRows: null });
  });

  it('uses repair row evidence and actual byte custody for local serializers', async () => {
    const csv = encode('Handle,Title,Variant SKU,Variant Price\na,A,00123,12.50\nb,B,00124,$4.50\n');
    const { result, verifiedBytes } = repairCsvWithBytes(csv, filename, 'shopify-products', {}, []);
    expect(verifiedBytes).not.toBeNull();
    const custody = { sourceSha256: await sha256(csv), repairedCsvSha256: await sha256(verifiedBytes!) };
    const networkEvidence = { scope: 'file-selection-through-export', observedRequestCount: 2,
      outboundRequestCount: 0, requestsWithSourceDataCount: 0 } as const;
    const summary = createRepairDiagnosticSummary(result, { custody, networkEvidence });
    expect(summary.rows).toMatchObject({ sourceRows: 2, healthyUnchangedRows: 1, healthyUnchangedExportedRows: 1, exportedRows: 2, withheldRows: 0 });
    expect(summary.categories.map(({ category, before, applied, remaining }) => [category, before, applied, remaining]))
      .toContainEqual(['warning', 1, 1, 0]);
    expect(summary.custody.map(({ sha256 }) => sha256)).toEqual([custody.sourceSha256, custody.repairedCsvSha256]);
    const json = serializeDiagnosticSummary(summary, 'json');
    expect(json).toMatchObject({ filename: 'importmedic-before-after-diagnostic.json', mime: 'application/json;charset=utf-8' });
    expect(JSON.parse(decode(json.bytes))).toEqual(summary);
    const html = decode(serializeDiagnosticSummary(summary, 'html').bytes);
    expect(html).toContain(offlineReportCsp);
    expect(html).toContain('&lt;script src=&quot;https&#58;&#47;/hostile.test');
    expect(html).toContain('<dt>Outbound requests observed</dt><dd>0</dd>');
    expect(html).toContain('<dt>Requests carrying source data observed</dt><dd>0</dd>');
    expect(html).toContain('<style>');
    expect(html).toContain('@media print');
    expect(html).not.toMatch(/https?:|\/\/|@import\b|url\s*\(|<script\b|<[^>]*\s(?:style|src|href|action|on\w+)\s*=/i);
    expect(decode(serializeDiagnosticSummary(createRepairDiagnosticSummary(result), 'html').bytes))
      .toContain('Network observations were not supplied.');
    expect(() => createRepairDiagnosticSummary(result, { networkEvidence: { ...networkEvidence, outboundRequestCount: 3 } })).toThrow('observed network counts');
  });

  it('uses the selected MENA worker files and withheld custody without invented network observations', async () => {
    let task = 0;
    type TerminalReply = Extract<CatalogReply, { value: unknown } | { error: string }>;
    let resolveReply: (reply: TerminalReply) => void;
    const worker = {
      onmessage: (_event: Pick<MessageEvent<CatalogMessage>, 'data'>) => {},
      postMessage: (reply: CatalogReply, transfer?: Transferable[]) => {
        if ('value' in reply || 'error' in reply) resolveReply(structuredClone(reply, { transfer }));
      },
    };
    vi.stubGlobal('self', worker);
    try {
      await import('../../../src/web/workers/catalog-worker');
      const request = (request: CatalogMessage['request']) => new Promise<TerminalReply>((resolve) => {
        resolveReply = resolve;
        worker.onmessage({ data: { jobId: 1, id: ++task, request } });
      }).then(reply => {
        if ('error' in reply) throw new Error(reply.error);
        return reply.value;
      });
      const input = new File([header + 'Healthy,11,00123,\n'], filename);
      await request({ type: 'check', preset: 'salla-v1', source: input });
      const native = await request({ type: 'download', artifact: 0 }) as WorkerDownload;
      const json = await request({ type: 'download', artifact: 'diagnostic-json' }) as WorkerDownload;
      expect(JSON.parse(decode(new Uint8Array(json.bytes)))).toMatchObject({ status: 'ready', networkEvidence: null, custody: [
        { role: 'source', filename, sha256: await sha256(new Uint8Array(await input.arrayBuffer())) },
        { role: 'output', filename: native.filename, sha256: await sha256(new Uint8Array(native.bytes)) },
      ] });
      await request({ type: 'check', preset: 'salla-v1', source: new File([header + 'Blocked,-1,00123,\n'], filename) });
      const held = await request({ type: 'download', artifact: 'diagnostic-json' }) as WorkerDownload;
      expect(JSON.parse(decode(new Uint8Array(held.bytes)))).toMatchObject({ status: 'blocked', custody: [{ role: 'source', filename }] });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does not upgrade blocked or unreviewed repair rows to healthy output', () => {
    const bytes = encode('Handle,Title,Variant SKU,Variant Price\na,A,00123,12.50\nb,B,00124,1.00,excess\n');
    const { result } = repairCsvWithBytes(bytes, 'source.csv', 'shopify-products', {}, []);
    expect(createRepairDiagnosticSummary(result, { custody: { sourceSha256: 'source', repairedCsvSha256: 'ignored' } }))
      .toMatchObject({ status: 'blocked', rows: { sourceRows: 2, blockedRows: 1, healthyUnchangedRows: 1,
        healthyUnchangedExportedRows: 0, exportedRows: 0, withheldRows: 2 }, custody: [{ role: 'source' }] });
    const missing = repairCsvWithBytes(encode('Title\nA\n'), 'missing.csv', 'shopify-products', {}, []);
    expect(createRepairDiagnosticSummary(missing.result).rows).toMatchObject({
      sourceRows: 1, reviewedRows: 0, unreviewedRows: 1, healthyUnchangedRows: 0,
    });
  });
});
