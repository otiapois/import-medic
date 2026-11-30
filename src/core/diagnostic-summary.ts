import type { InlineRepairChange } from './inline-repair/engine';
import { custodyFooter, escapeReportText, offlineReportCsp } from './report-html';

export interface DiagnosticNetworkEvidence {
  readonly scope: 'file-selection-through-export';
  readonly observedRequestCount: number;
  readonly outboundRequestCount: number;
  readonly requestsWithSourceDataCount: number;
}

export interface DiagnosticCategory {
  readonly code: string;
  readonly category: 'error' | 'warning' | 'blocker' | 'review-required' | 'safe-auto-fix';
  readonly sourceRole: 'current' | 'baseline';
  readonly before: number;
  readonly applied: number;
  readonly remaining: number;
}

export interface DiagnosticRowEvidence {
  readonly sourceRows: number | null;
  readonly reviewedRows: number;
  readonly unreviewedRows: number | null;
  readonly blockedRows: number;
  readonly needsReviewRows: number;
  readonly healthyUnchangedRows: number;
  readonly healthyUnchangedExportedRows: number;
  readonly exportedRows: number;
  readonly removedRows: number;
  readonly withheldRows: number | null;
}

export interface DiagnosticCustodyEntry {
  readonly role: 'source' | 'baseline' | 'output';
  readonly filename: string;
  readonly sha256: string;
}

export interface DiagnosticSummary {
  readonly version: 1;
  readonly kind: 'single-file-repair' | 'mena-catalog';
  readonly profile: string;
  readonly filename: string;
  readonly status: 'ready' | 'partial' | 'blocked';
  readonly rows: DiagnosticRowEvidence;
  readonly categories: readonly DiagnosticCategory[];
  readonly inlineChanges?: readonly InlineRepairChange[];
  readonly custody: readonly DiagnosticCustodyEntry[];
  readonly processing: 'browser-local-capable';
  readonly networkEvidence: DiagnosticNetworkEvidence | null;
}

export type DiagnosticSummaryFormat = 'json' | 'html';

export function validateDiagnosticNetworkEvidence(evidence?: DiagnosticNetworkEvidence): DiagnosticNetworkEvidence | null {
  if (evidence === undefined) return null;
  const { scope, observedRequestCount, outboundRequestCount, requestsWithSourceDataCount } = evidence;
  if (scope !== 'file-selection-through-export' ||
    ![observedRequestCount, outboundRequestCount, requestsWithSourceDataCount].every(value => Number.isSafeInteger(value) && value >= 0) ||
    outboundRequestCount > observedRequestCount || requestsWithSourceDataCount > observedRequestCount) {
    throw new Error('Provide observed network counts for file selection through export.');
  }
  return { scope, observedRequestCount, outboundRequestCount, requestsWithSourceDataCount };
}

export function serializeDiagnosticSummary(summary: DiagnosticSummary, format: DiagnosticSummaryFormat) {
  const filename = 'importmedic-before-after-diagnostic.' + format;
  const mime = format === 'json' ? 'application/json;charset=utf-8' : 'text/html;charset=utf-8';
  const text = format === 'json' ? JSON.stringify(summary, null, 2) + '\n' : diagnosticHtml(summary);
  return { filename, mime, bytes: new TextEncoder().encode(text) };
}

const DIAGNOSTIC_REPORT_CSS =
  '*{box-sizing:border-box}' +
  'body{margin:0;padding:clamp(12px,3.5vw,32px);font:14px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;color:#142b2b;background:#f3f7f6}' +
  'main{max-width:960px;margin:auto;padding:clamp(16px,3.5vw,30px);border:1px solid #d6e2df;border-radius:14px;background:#fff;overflow-wrap:anywhere}' +
  'header{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:12px;padding-bottom:16px;border-bottom:1px solid #d6e2df}' +
  '.brand{display:inline-flex;align-items:center;gap:8px;margin:0 0 6px;font-weight:750;font-size:13px;color:#064d4a;letter-spacing:.02em;text-transform:uppercase}' +
  '.brand-mark{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:5px;background:#064d4a;color:#fff;font-size:15px;line-height:1}' +
  'h1{margin:0;font-size:clamp(20px,3.2vw,28px);line-height:1.18;letter-spacing:-.025em}' +
  'h2{margin:22px 0 10px;font-size:15px;font-weight:730;color:#142b2b}' +
  '.status-pill{padding:5px 12px;border-radius:999px;font-size:12px;font-weight:750;letter-spacing:.04em;text-transform:uppercase;border:1px solid currentColor}' +
  '.status-ready{background:#e7f5f1;color:#064d4a}' +
  '.status-partial{background:#fff3d9;color:#764b08}' +
  '.status-blocked{background:#fdf0ee;color:#80251f}' +
  '.meta-grid,.kpi-grid,.net-grid{display:grid;gap:8px;margin:14px 0 0}' +
  '.meta-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr))}' +
  '.kpi-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,10.5rem),1fr))}' +
  '.net-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr))}' +
  '.meta-grid div,.kpi-grid div,.net-grid div{padding:10px 12px;border:1px solid #d6e2df;border-radius:9px;background:#f7fbfa}' +
  'dt{font-size:11.5px;font-weight:650;color:#49615f;line-height:1.3}' +
  'dd{margin:4px 0 0;font-size:15px;font-weight:730;color:#142b2b;font-variant-numeric:tabular-nums}' +
  '.kpi-grid dd{font-size:19px}' +
  '.table-wrap{overflow-x:auto;border:1px solid #d6e2df;border-radius:10px}' +
  'table{width:100%;border-collapse:collapse;font-size:13px}' +
  'th,td{padding:8px 10px;border-bottom:1px solid #e1ece9;text-align:left;vertical-align:top}' +
  'thead th{background:#edf5f3;color:#142b2b;font-weight:700;font-size:12px}' +
  'tbody tr:last-child th,tbody tr:last-child td{border-bottom:0}' +
  'tbody tr:nth-child(even){background:#fafdfc}' +
  '.num{text-align:right;font-variant-numeric:tabular-nums;font-weight:680}' +
  '.cat-badge{display:inline-block;padding:2px 7px;border-radius:5px;font-size:11.5px;font-weight:700;background:#edf5f3;color:#064d4a}' +
  '.cat-blocker,.cat-error{background:#fdf0ee;color:#80251f}' +
  '.cat-warning,.cat-review-required{background:#fff3d9;color:#764b08}' +
  '.note{margin:6px 0 0;color:#49615f;font-size:13px}' +
  'footer{margin-top:22px;padding-top:16px;border-top:1px solid #d6e2df}' +
  'footer dl{display:grid;gap:6px;margin:8px 0 0}' +
  'footer dd{margin:2px 0 8px;font-size:12.5px;font-weight:500}' +
  'code{font-family:Cascadia Code,SFMono-Regular,Consolas,monospace;font-size:12px;padding:2px 5px;border-radius:4px;background:#edf5f3;color:#142b2b}' +
  '@media print{body{padding:0;background:#fff;font-size:11pt}main{border:0;padding:0;border-radius:0}.meta-grid div,.kpi-grid div,.net-grid div,thead th,tbody tr:nth-child(even){background:#fff}.meta-grid div,.kpi-grid div,.net-grid div,tr{break-inside:avoid}thead{display:table-header-group}}';

function diagnosticHtml(summary: DiagnosticSummary): string {
  const { filename, profile, status, rows, categories, inlineChanges, custody, networkEvidence } = summary;
  const text = (value: string | number | null) => escapeReportText(String(value ?? 'Unknown')).replaceAll('//', '&#47;/');
  const item = (label: string, value: string | number | null) => '<div><dt>' + label + '</dt><dd>' + text(value) + '</dd></div>';
  const list = (className: string, ...items: string[]) => '<dl class="' + className + '">' + items.join('') + '</dl>';
  const statusClass = status === 'ready' ? 'status-ready' : status === 'partial' ? 'status-partial' : 'status-blocked';
  const counts = categories.map((entry) => {
    const categoryClass = 'cat-badge cat-' + entry.category;
    return '<tr><th scope="row"><code>' + text(entry.code) + '</code></th><td><span class="' + categoryClass + '">' + text(entry.category) +
      '</span></td><td>' + text(entry.sourceRole) + '</td><td class="num">' + text(entry.before) +
      '</td><td class="num">' + text(entry.applied) + '</td><td class="num">' + text(entry.remaining) + '</td></tr>';
  });
  const fingerprints = custody.length ? custodyFooter(custody.map(entry => [entry.role + ': ' + entry.filename, entry.sha256])).replaceAll('//', '&#47;/') : '';
  const inline = inlineChanges?.map(({ target, kind, before, after }) => '<tr><th scope="row">' + text(target.rowNumber) +
    '</th><td><bdi>' + text(target.column) + '</bdi></td><td>' + text(kind) + '</td><td><bdi>' + text(before) +
    '</bdi></td><td><bdi>' + text(after) + '</bdi></td></tr>').join('');
  const network = networkEvidence ? list(
    'net-grid',
    item('Observation scope', networkEvidence.scope),
    item('Requests observed', networkEvidence.observedRequestCount),
    item('Outbound requests observed', networkEvidence.outboundRequestCount),
    item('Requests carrying source data observed', networkEvidence.requestsWithSourceDataCount),
  ) : '<p class="note">Network observations were not supplied.</p>';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="' + offlineReportCsp + '">' +
    '<title>Before and After Diagnostic Summary</title>' +
    '<style>' + DIAGNOSTIC_REPORT_CSS + '</style></head><body>' +
    '<main><header><div><p class="brand"><span class="brand-mark" aria-hidden="true">+</span>ImportMedic Offline Report</p>' +
    '<h1>Before and After Diagnostic Summary</h1></div>' +
    '<span class="status-pill ' + statusClass + '">' + text(status) + '</span></header>' +
    list('meta-grid', item('File', filename), item('Profile', profile), item('Status', status)) +
    '<section><h2>Source and export rows</h2>' +
    list('kpi-grid', item('Source rows', rows.sourceRows), item('Reviewed', rows.reviewedRows), item('Unreviewed', rows.unreviewedRows),
      item('Blocked', rows.blockedRows), item('Require review', rows.needsReviewRows),
      item('Healthy rows with unchanged cells', rows.healthyUnchangedRows),
      item('Healthy rows with unchanged cells in the export', rows.healthyUnchangedExportedRows),
      item('Exported', rows.exportedRows), item('Removed', rows.removedRows), item('Withheld', rows.withheldRows)) +
    '</section><section><h2>Diagnostics by category</h2>' +
    (counts.length
      ? '<div class="table-wrap"><table><thead><tr><th scope="col">Code</th><th scope="col">Category</th>' +
        '<th scope="col">Source</th><th scope="col" class="num">Before</th><th scope="col" class="num">Applied</th><th scope="col" class="num">Remaining</th>' +
        '</tr></thead><tbody>' + counts.join('') + '</tbody></table></div>'
      : '<p class="note">No diagnostic findings were recorded for this file.</p>') +
    '</section>' +
    (inline ? '<section><h2>Inline cell repairs</h2><div class="table-wrap"><table><thead><tr>' +
      '<th scope="col">Physical line</th><th scope="col">Column</th><th scope="col">Repair</th>' +
      '<th scope="col">Before</th><th scope="col">After</th></tr></thead><tbody>' + inline + '</tbody></table></div></section>' : '') +
    '<section><h2>Processing and network evidence</h2><p class="note">ImportMedic supports browser-local processing.</p>' + network +
    '</section>' + fingerprints + '</main></body></html>\n';
}
