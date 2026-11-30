import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { assertFits, test } from './browser';
import { auditPage } from './m10-accessibility';
import { csv, parseCsv, save } from './m7-files';

const WORKFLOW = 'VAT & Invoice Sequence Auditor';
const OUTPUTS = {
  filingSummary: ['VAT Filing Summary CSV', 'vat-filing-summary.csv'],
  register: ['Verified Register CSV', 'verified-invoice-register.csv'],
  html: ['Offline Sign-Off HTML', 'vat-prefiling-sign-off.html'],
  audit: ['Audit JSON', 'vat-audit.json'],
} as const;
const BRANDING = {
  agencyName: 'Ledger Review & Co.',
  preparedFor: 'Northstar Accounts',
  contactNote: '<vat-note>https://example.invalid/records</vat-note>',
};
const DEMO_TOTALS = [
  ['AED', 'UAE', 'STANDARD', '5.00%', '1', '2000.00', '100.00', '2100.00'],
  ['GBP', 'UK', 'STANDARD', '20.00%', '3', '350.00', '70.00', '420.00'],
  ['SAR', 'KSA', 'STANDARD', '15.00%', '1', '1000.00', '150.00', '1150.00'],
];
const CSP = "default-src 'none'; script-src 'none'; connect-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
const fixture = (name: string) => resolve('fixtures', 'm30', name);
const auditor = (page: Page) => page.getByRole('region', { name: WORKFLOW, exact: true });
const schedule = (page: Page) => auditor(page).getByRole('combobox', { name: 'Rate schedule', exact: true });
const ledger = (page: Page) => auditor(page).getByLabel('Choose Invoice Ledger CSV', { exact: true });
const status = (page: Page) => auditor(page).getByTestId('vat-audit-status');
const exports = (page: Page) => auditor(page).getByRole('region', { name: 'VAT audit downloads', exact: true });
const findings = (page: Page, code: string) => auditor(page).locator(`[data-issue-code="${code}"]`);
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const cents = (decimal: string) => BigInt(decimal.replace('.', ''));

function fingerprint(filename: string, bytes: Buffer) {
  return { filename, byteLength: bytes.length, sha256: hash(bytes) };
}

async function openVat(page: Page, beginProcessing: () => void) {
  await page.goto('/?mode=advanced', { waitUntil: 'networkidle' });
  const mode = page.getByRole('group', { name: 'Accounting workflow', exact: true }).getByRole('button', { name: WORKFLOW, exact: true });
  await mode.focus();
  await mode.press('Enter');
  await expect(mode).toHaveAttribute('aria-pressed', 'true');
  await expect(auditor(page).getByRole('heading', { name: WORKFLOW, exact: true })).toBeVisible();
  beginProcessing();
  await expect(schedule(page)).toHaveValue('');
  await expect(auditor(page).getByRole('checkbox')).toHaveCount(2);
  for (const box of await auditor(page).getByRole('checkbox').all()) await expect(box).not.toBeChecked();
  await expect(status(page)).toHaveAttribute('data-state', 'waiting');
}

async function download(page: Page, info: TestInfo, stage: string, key: keyof typeof OUTPUTS) {
  const [label, filename] = OUTPUTS[key];
  const item = await save(page, info, label, filename, stage);
  return { ...item, fingerprint: fingerprint(filename, await readFile(item.path)) };
}

async function hold(page: Page, info: TestInfo, stage: string) {
  await expect(status(page)).toHaveAttribute('data-state', 'hold');
  await expect(status(page)).toHaveText('HOLD — review required');
  await expect(exports(page).getByRole('button')).toHaveText(['Audit JSON']);
  await expect(auditor(page).locator('[data-custody-field="vat-filing"],[data-custody-field="vat-register"],[data-custody-field="vat-signoff"]')).toHaveCount(0);
  await expect(auditor(page).getByRole('table')).toHaveCount(0);
  const audit = JSON.parse((await download(page, info, stage, 'audit')).text);
  expect(audit.status).toBe('blocked');
  expect(audit.custody.outputs).toEqual({});
  return audit;
}

async function capture(page: Page, filename: string, anchor?: Locator) {
  const setting = process.env.IM_M30_SCREENSHOT_DIR;
  if (!setting) return;
  const directory = resolve(setting === '1' ? 'docs/reports/screenshots/m30' : setting);
  await mkdir(directory, { recursive: true });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  if (anchor) await anchor.evaluate(element => window.scrollBy({ top: element.getBoundingClientRect().top - 12, behavior: 'instant' }));
  await page.screenshot({ path: resolve(directory, filename), animations: 'disabled' });
}

test('VAT demo keeps exact currency totals and native-byte custody and opens an offline printable branded sign-off', async ({ page, beginProcessing }, info) => {
  await openVat(page, beginProcessing);
  const drawer = auditor(page).locator('.signoff-branding summary');
  await drawer.click();
  await auditor(page).getByLabel('Agency name', { exact: true }).fill(BRANDING.agencyName);
  await auditor(page).getByLabel('Prepared for', { exact: true }).fill(BRANDING.preparedFor);
  await auditor(page).getByLabel('Contact email or note', { exact: true }).fill(BRANDING.contactNote);
  await auditor(page).getByRole('radio', { name: 'Navy', exact: true }).check();
  await drawer.click();

  const demo = auditor(page).getByRole('button', { name: 'Load Synthetic Multi-Jurisdiction Demo', exact: true });
  await demo.focus();
  await demo.press('Enter');
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(status(page)).toHaveText('Filing pack ready');
  await expect(schedule(page)).toHaveValue('demo');
  await expect(auditor(page).getByText('Synthetic file', { exact: true })).toBeVisible();
  await expect(auditor(page).getByRole('region', { name: 'Sequence continuity receipt', exact: true }))
    .toContainText('4 invoice and credit note series');
  const totals = auditor(page).getByRole('table', { name: 'Tax totals by currency, jurisdiction and tax code', exact: true });
  await expect(totals.getByRole('row')).toHaveCount(4);
  for (const [index, [currency, ...columns]] of DEMO_TOTALS.entries()) {
    const row = totals.getByRole('row').nth(index + 1);
    await expect(row.getByRole('rowheader')).toHaveText(currency);
    await expect(row.getByRole('cell')).toHaveText(columns);
  }
  const desktop = info.project.name === 'desktop';
  if (!desktop) {
    const scroller = auditor(page).getByRole('region', { name: 'Scrollable tax totals', exact: true });
    await scroller.focus();
    await expect(scroller).toBeFocused();
    await scroller.press('ArrowRight');
    await expect.poll(() => scroller.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
    await scroller.evaluate(element => { element.scrollLeft = 0; });
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
  }
  const access = await auditPage(page, 'workbench');
  await capture(page, `${info.project.name}-m30-vat-auditor.png`, auditor(page).getByRole('heading', {
    name: desktop ? WORKFLOW : 'Review VAT and invoice sequence', exact: true,
  }));

  const filing = await download(page, info, 'demo', 'filingSummary');
  const register = await download(page, info, 'demo', 'register');
  const html = await download(page, info, 'demo', 'html');
  const diagnostic = await download(page, info, 'demo', 'audit');
  const audit = JSON.parse(diagnostic.text);
  expect(audit.status).toBe('ready');
  expect(audit.custody.inputs.ledger).toEqual(fingerprint('synthetic-invoice-ledger.csv', await readFile(fixture('invoice-ledger.csv'))));
  const demoPreset = Buffer.from(JSON.stringify({ version: 1, rates: [
    { jurisdiction: 'UK', taxCode: 'STANDARD', rateBps: 2000 },
    { jurisdiction: 'UK', taxCode: 'REDUCED', rateBps: 500 },
    { jurisdiction: 'UK', taxCode: 'ZERO', rateBps: 0 },
    { jurisdiction: 'UAE', taxCode: 'STANDARD', rateBps: 500 },
    { jurisdiction: 'UAE', taxCode: 'ZERO', rateBps: 0 },
    { jurisdiction: 'KSA', taxCode: 'STANDARD', rateBps: 1500 },
    { jurisdiction: 'KSA', taxCode: 'ZERO', rateBps: 0 },
  ] }, null, 2) + '\n');
  expect(audit.custody.inputs.rateSchedule).toEqual(fingerprint('vat-rates-demo.json', demoPreset));
  expect(audit.custody.outputs).toEqual({ filingSummary: filing.fingerprint, register: register.fingerprint, html: html.fingerprint });
  const receipt = auditor(page).getByTestId('custody-fingerprints');
  await receipt.locator('summary').click();
  for (const [field, sha256] of [
    ['ledger', audit.custody.inputs.ledger.sha256], ['schedule', audit.custody.inputs.rateSchedule.sha256],
    ['filing', filing.fingerprint.sha256], ['register', register.fingerprint.sha256], ['signoff', html.fingerprint.sha256],
  ]) await expect(receipt.locator(`[data-custody-field="vat-${field}"]`)).toHaveText(sha256);

  const [fields, ...rows] = parseCsv(register.text);
  const value = (row: string[], label: string) => row[fields.indexOf(label)];
  expect(rows).toHaveLength(5);
  expect(rows.map(row => value(row, 'Source Line'))).toEqual(['2', '3', '4', '5', '6']);
  for (const row of rows) expect(cents(value(row, 'Net')) + cents(value(row, 'Tax'))).toBe(cents(value(row, 'Gross')));
  expect(rows.some(row => value(row, 'Document Type') === 'credit-note' && value(row, 'Gross') === '-60.00')).toBe(true);
  const [filingHeader, ...filingRows] = parseCsv(filing.text);
  expect(filingRows).toHaveLength(DEMO_TOTALS.length);
  for (const [currency, jurisdiction, taxCode, , count, ...amounts] of DEMO_TOTALS) {
    const bucket = rows.filter(row => value(row, 'Currency') === currency && value(row, 'Jurisdiction') === jurisdiction && value(row, 'Tax Code') === taxCode);
    expect(bucket).toHaveLength(Number(count));
    const [bucketRow] = filingRows.filter(row => [currency, jurisdiction, taxCode].every((entry, index) => row[index] === entry));
    expect(bucketRow).toBeDefined();
    expect(bucketRow.slice(-4)).toEqual([count, ...amounts]);
    for (const [index, column] of ['Net', 'Tax', 'Gross'].entries()) {
      expect(bucket.reduce((s, row) => s + cents(value(row, column)), 0n)).toBe(cents(amounts[index]));
    }
  }
  expect(filingHeader.slice(0, 3)).toEqual(['Currency', 'Jurisdiction', 'Tax Code']);

  expect(html.text).not.toMatch(/<script\b|https?:\/\//i);
  await page.context().setOffline(true);
  const offline = await page.context().newPage();
  const requests: string[] = [];
  offline.on('request', request => requests.push(request.url()));
  const url = pathToFileURL(html.path).href;
  await offline.goto(url);
  expect(offline.url()).toBe(url);
  await expect(offline.getByRole('heading', { name: 'VAT Pre-Filing Sign-Off', exact: true })).toBeVisible();
  await expect(offline.getByRole('heading', { name: 'Sequence continuity receipt', exact: true })).toBeVisible();
  const brand = offline.getByRole('complementary', { name: 'Agency branding', exact: true });
  for (const text of Object.values(BRANDING)) await expect(brand).toContainText(text);
  await expect(brand).toHaveCSS('background-color', 'rgb(26, 54, 93)');
  await expect(offline.locator('script,[src],[srcset],[href],[action],[formaction],[poster],base,form,iframe,object,embed,vat-note')).toHaveCount(0);
  expect(await offline.locator('*').evaluateAll(nodes => nodes.flatMap(node => node.getAttributeNames().filter(name => /^on/i.test(name))))).toEqual([]);
  await expect(offline.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', CSP);
  for (const sha of [audit.custody.inputs.ledger.sha256, audit.custody.inputs.rateSchedule.sha256, filing.fingerprint.sha256, register.fingerprint.sha256]) {
    await expect(offline.locator('footer')).toContainText(sha);
  }
  for (const [currency, jurisdiction, taxCode, rate, count, ...amounts] of DEMO_TOTALS) {
    const bucket = offline.locator('section.card').filter({ has: offline.getByRole('heading', { name: currency + ' · ' + jurisdiction, exact: true }) });
    await expect(bucket.getByRole('rowheader')).toHaveText(taxCode);
    await expect(bucket.locator('tbody td')).toHaveText([String(Number(rate.slice(0, -1)) * 100), count, ...amounts]);
  }
  await assertFits(offline);
  if (desktop) await capture(offline, 'desktop-m30-vat-signoff.png');

  const printProofs = [];
  await offline.emulateMedia({ media: 'print' });
  for (const [format, width] of [['A4', 702], ['Letter', 720]] as const) {
    await offline.setViewportSize({ width, height: 1000 });
    const bounds = await offline.locator('table,main,footer').evaluateAll(nodes => nodes.map(node => {
      const { left, right } = node.getBoundingClientRect();
      return { left, right };
    }));
    expect(bounds.length).toBeGreaterThan(0);
    for (const { left, right } of bounds) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(width);
    }
    const pdf = await offline.pdf({ format, printBackground: true });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    await writeFile(info.outputPath(`vat-signoff-${format.toLowerCase()}.pdf`), pdf);
    printProofs.push({ format, width, bounds, bytes: pdf.length, sha256: hash(pdf) });
  }
  expect(requests).toEqual([url]);
  info.annotations.push({ type: 'm30-ready', description: JSON.stringify({
    viewport: page.viewportSize(), edge: page.context().browser()?.version(), access, custody: audit.custody,
    diagnostic: diagnostic.fingerprint, requests, printProofs,
  }) });
  await offline.close();
});

test('Default sequence gaps hold, allowed gaps stay documented and neither setting permits duplicate slots', async ({ page, beginProcessing }, info) => {
  await openVat(page, beginProcessing);
  await ledger(page).setInputFiles(fixture('sequence-gap.csv'));
  await expect(exports(page)).toHaveCount(0);
  await schedule(page).selectOption('demo');
  const blocked = await hold(page, info, 'gap-held');
  const gap = findings(page, 'sequence-gap');
  await expect(gap).toContainText('Physical lines 2, 5');
  await expect(gap).toContainText('INV-UK-2026-0002');
  expect(blocked.issues).toContainEqual(expect.objectContaining({
    code: 'sequence-gap', severity: 'hold', lines: [2, 5],
    range: expect.objectContaining({ missingNumbers: ['INV-UK-2026-0002'] }),
  }));
  const allowGaps = auditor(page).getByRole('checkbox', { name: 'Allow sequence gaps', exact: true });
  await allowGaps.focus();
  await allowGaps.press('Space');
  await expect(allowGaps).toBeChecked();
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await expect(gap).toHaveAttribute('data-severity', 'accepted');
  await expect(gap).toContainText('INV-UK-2026-0002');
  const allowed = JSON.parse((await download(page, info, 'gap-allowed', 'audit')).text);
  expect(allowed.summary.options).toEqual({ allowSequenceGaps: true, toleranceCents: 0 });
  expect(allowed.issues).toContainEqual(expect.objectContaining({ code: 'sequence-gap', severity: 'accepted', lines: [2, 5] }));
  const gapReport = await download(page, info, 'gap-allowed', 'html');
  expect(gapReport.fingerprint).toEqual(allowed.custody.outputs.html);
  expect(gapReport.text).toContain('INV-UK-2026-0002');

  await ledger(page).setInputFiles(fixture('duplicate-invoice.csv'));
  const duplicate = await hold(page, info, 'duplicate-held');
  await expect(findings(page, 'duplicate-invoice-number')).toContainText('Physical lines 2, 5');
  expect(duplicate.issues).toContainEqual(expect.objectContaining({ code: 'duplicate-invoice-number', severity: 'hold', lines: [2, 5] }));
  const tolerance = auditor(page).getByRole('checkbox', { name: 'Allow ±1 cent tax tolerance', exact: true });
  await tolerance.focus();
  await tolerance.press('Space');
  expect((await hold(page, info, 'duplicate-held-with-tolerance')).summary.options).toEqual({ allowSequenceGaps: true, toleranceCents: 1 });
  await tolerance.press('Space');
  await expect(tolerance).not.toBeChecked();

  await ledger(page).setInputFiles(fixture('rate-mismatch.csv'));
  const mismatch = await hold(page, info, 'rate-held');
  await expect(findings(page, 'rate-mismatch')).toContainText('Physical line 5');
  await expect(findings(page, 'rate-mismatch')).toContainText('Expected 30.00 · declared 30.01 · difference 0.01');
  expect(mismatch.issues).toContainEqual(expect.objectContaining({ code: 'rate-mismatch', severity: 'hold', line: 5 }));
  await tolerance.check();
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  const tolerated = JSON.parse((await download(page, info, 'rate-allowed', 'audit')).text);
  expect(tolerated.summary.options).toEqual({ allowSequenceGaps: true, toleranceCents: 1 });
  expect(tolerated.issues).toContainEqual(expect.objectContaining({ code: 'rate-tolerance-applied', severity: 'accepted', line: 5 }));

  const inverted = (await readFile(fixture('sequence-gap.csv'), 'utf8'))
    .replace('INV-UK-2026-0003,2026-10-02', 'INV-UK-2026-1000,2026-09-30')
    .replace('INV-UK-2026-0001,', 'INV-UK-2026-1,');
  await ledger(page).setInputFiles({ name: 'inverted-invoices.csv', mimeType: 'text/csv', buffer: Buffer.from(inverted) });
  const inversion = await hold(page, info, 'inversion-held');
  await expect(gap).toContainText('Missing numeric slots 2 through 999 (998 missing) in series INV-UK-2026-');
  await expect(findings(page, 'date-inversion')).toContainText('Physical lines 2, 5');
  await expect(findings(page, 'date-inversion')).toContainText('Issue dates 2026-10-01, 2026-09-30');
  expect(inversion.issues).toContainEqual(expect.objectContaining({
    code: 'sequence-gap', severity: 'accepted', range: expect.objectContaining({ displayWidth: null, missingNumbers: null, count: '998' }),
  }));
  info.annotations.push({ type: 'm30-held', description: JSON.stringify({
    gap: blocked.issues, allowed: allowed.issues, duplicate: duplicate.issues, mismatch: mismatch.issues, tolerated: tolerated.issues, inversion: inversion.issues,
  }) });
});

test('Replacing inputs clears receipts and custom rates keep formula-shaped IDs and tax buckets safe', async ({ page, beginProcessing }, info) => {
  await openVat(page, beginProcessing);
  await auditor(page).getByRole('button', { name: 'Load Synthetic Multi-Jurisdiction Demo', exact: true }).click();
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  const original = auditor(page).getByTestId('custody-fingerprints');
  await expect(original).toHaveCount(1);
  const source = csv('uploaded-invoices.csv', [
    ['Invoice Number', 'Issue Date', 'Document Type', 'Jurisdiction', 'Tax Code', 'Currency', 'Net', 'Tax', 'Gross'],
    ['=1+1-001', '2026-10-01', 'invoice', 'UK', 'STANDARD', 'GBP', '10.00', '2.00', '12.00'],
    ['=1+1-002', '2026-10-01', 'invoice', 'UK', 'REDUCED', 'GBP', '10.00', '0.50', '10.50'],
    ['=1+1-003', '2026-10-01', 'invoice', 'UK', 'STANDARD', 'AED', '10.00', '2.00', '12.00'],
    ['=1+1-004', '2026-10-01', 'invoice', 'UAE', 'STANDARD', 'AED', '10.00', '0.50', '10.50'],
  ]);
  await ledger(page).setInputFiles(source);
  await expect(schedule(page)).toHaveValue('');
  await expect(status(page)).toHaveAttribute('data-state', 'waiting');
  await expect(exports(page)).toHaveCount(0);
  await expect(original).toHaveCount(0);

  await schedule(page).selectOption('custom');
  const rateFile = auditor(page).getByLabel('Choose Custom Rate Schedule JSON', { exact: true });
  const custom = {
    name: 'custom-filing-rates.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 1, rates: [
      { jurisdiction: 'UK', taxCode: 'STANDARD', rateBps: 2000 },
      { jurisdiction: 'UK', taxCode: 'REDUCED', rateBps: 500 },
      { jurisdiction: 'UAE', taxCode: 'STANDARD', rateBps: 500 },
    ] })),
  };
  await rateFile.setInputFiles(custom);
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  const filing = await download(page, info, 'custom', 'filingSummary');
  expect(parseCsv(filing.text).slice(1).map(row => row.slice(0, 3))).toEqual([
    ['AED', 'UAE', 'STANDARD'], ['AED', 'UK', 'STANDARD'], ['GBP', 'UK', 'REDUCED'], ['GBP', 'UK', 'STANDARD'],
  ]);
  const register = await download(page, info, 'custom', 'register');
  const [header, ...transactions] = parseCsv(register.text);
  const formulaIds = ['=1+1-001', '=1+1-002', '=1+1-003', '=1+1-004'];
  expect(transactions.map(row => row[header.indexOf('Invoice Number')])).toEqual(formulaIds.map(id => "'" + id));
  const audit = JSON.parse((await download(page, info, 'custom', 'audit')).text);
  expect(audit.rows.map(({ invoiceNumber }: { invoiceNumber: string }) => invoiceNumber)).toEqual(formulaIds);
  expect(audit.custody.inputs.ledger).toEqual(fingerprint(source.name, source.buffer));
  expect(audit.custody.inputs.rateSchedule).toEqual(fingerprint(custom.name, custom.buffer));
  for (const [kind, artifact] of [['filingSummary', filing], ['register', register]] as const) expect(audit.custody.outputs[kind]).toEqual(artifact.fingerprint);

  await schedule(page).selectOption('uk');
  await hold(page, info, 'preset-changed');
  await schedule(page).selectOption('custom');
  await expect(status(page)).toHaveAttribute('data-state', 'ready');
  await rateFile.setInputFiles({ name: 'rates.txt', mimeType: 'text/plain', buffer: Buffer.from('{}') });
  await expect(auditor(page).getByRole('alert')).toHaveText('Choose one file with a .json extension.');
  await expect(exports(page)).toHaveCount(0);
  await expect(original).toHaveCount(0);
  const clear = auditor(page).getByRole('button', { name: 'Clear Custom Rate Schedule JSON', exact: true });
  await clear.focus();
  await clear.press('Enter');
  await expect(rateFile).toBeFocused();
  await expect(status(page)).toHaveAttribute('data-state', 'waiting');
  await expect(exports(page)).toHaveCount(0);
  info.annotations.push({ type: 'm30-custom', description: JSON.stringify({ custody: audit.custody, register: transactions }) });
});
