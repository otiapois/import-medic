import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { strToU8, unzipSync, zipSync } from 'fflate';
import Papa from 'papaparse';
import { assertFits, test } from './browser';
import { auditPage } from './m10-accessibility';

const BASELINE = 'Handle,Title,Option1 Name,Option1 Value,SKU,Location,Available,On hand (current),On hand (new)\r\n';
const filenames = { update: 'transfer-inventory-update.csv', rollback: 'transfer-inventory-rollback.csv',
  pickList: 'warehouse-transfer-manifest.csv', html: 'warehouse-transfer-slip.html', audit: 'stock-transfer-audit.json' } as const;
type Artifact = keyof typeof filenames;
const view = (page: Page) => page.getByTestId('stock-transfer-workflow');
const status = (page: Page) => page.getByTestId('stock-transfer-status');
const field = (page: Page, name: string) => view(page).getByLabel(name, { exact: true });
const artifactButton = (page: Page, artifact: Artifact) => view(page).getByTestId(`stock-transfer-download-${artifact}`);
const build = (page: Page) => view(page).getByRole('button', { name: 'Build stock transfer plan', exact: true });
const source = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

async function open(page: Page, beginProcessing: () => void) {
  const earlyAssets: string[] = [];
  const record = (request: { url(): string }) => earlyAssets.push(new URL(request.url()).pathname);
  page.on('request', record);
  await page.goto('/shopify-price-update-diff', { waitUntil: 'networkidle' });
  await page.getByRole('tab', { name: 'Inventory Sync', exact: true }).click();
  const group = page.getByRole('group', { name: 'Inventory workflow' });
  await expect(group.getByRole('button', { name: 'Inventory Update', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(earlyAssets.filter(path => /stock[-]?transfer/i.test(path))).toEqual([]);
  page.off('request', record);
  const choice = group.getByRole('button', { name: 'Stock Transfer', exact: true });
  await choice.focus();
  await choice.press('Enter');
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await expect(status(page)).toHaveAttribute('data-ready', 'false');
  await expect(status(page)).toHaveAttribute('data-held', 'false');
  await expect(build(page)).toBeDisabled();
  for (const artifact of Object.keys(filenames) as Artifact[]) await expect(artifactButton(page, artifact)).toBeDisabled();
  await page.waitForLoadState('networkidle');
  beginProcessing();
}

async function download(page: Page, info: TestInfo, stage: string, artifact: Artifact) {
  const [item] = await Promise.all([page.waitForEvent('download'), artifactButton(page, artifact).click()]);
  const filename = filenames[artifact];
  expect(item.suggestedFilename()).toBe(filename);
  const path = info.outputPath(stage, filename);
  await mkdir(dirname(path), { recursive: true });
  await item.saveAs(path);
  expect(await item.failure()).toBeNull();
  return { path, bytes: await readFile(path) };
}

function csv(bytes: Buffer) {
  const result = Papa.parse<Record<string, string>>(new TextDecoder('utf-8', { fatal: true }).decode(bytes), {
    header: true, delimiter: ',', skipEmptyLines: true,
  });
  expect(result.errors).toEqual([]);
  return result;
}

async function capture(page: Page, anchor: Locator, info: TestInfo, filename: string) {
  const root = process.env.IMPORT_MEDIC_M28_SCREENSHOTS;
  if (!root) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await anchor.evaluate(el => window.scrollBy({ top: el.getBoundingClientRect().top - 16, behavior: 'instant' }));
  await mkdir(root, { recursive: true });
  await page.screenshot({ path: resolve(root, `${info.project.name}-${filename}.png`), animations: 'disabled' });
}

test('Stock Transfer demo exports a conserving pair, separate available quantities and a branded offline slip', async ({ page, beginProcessing }, info) => {
  await open(page, beginProcessing);
  await view(page).locator('.signoff-branding summary').click();
  const agency = 'Harbor <dispatch-note> & Co.';
  await field(page, 'Agency name').fill(agency);
  await field(page, 'Prepared for').fill('Regional Warehouse Team');
  await field(page, 'Contact email or note').fill('Route notes at https://dispatch.invalid and //example.invalid');
  const demo = view(page).getByRole('button', { name: 'Synthetic 3-Warehouse Rebalance Demo', exact: true });
  await demo.focus();
  await demo.press('Enter');
  await expect(status(page)).toHaveAttribute('data-ready', 'true');
  await expect(status(page)).toHaveAttribute('data-held', 'false');
  const aToC = view(page).getByRole('region', { name: 'Warehouse A → Warehouse C', exact: true });
  const bToC = view(page).getByRole('region', { name: 'Warehouse B → Warehouse C', exact: true });
  await expect(aToC.getByRole('cell')).toHaveText(['10', '30 → 20', '2 → 12', '35 → 25', '5 → 15']);
  await expect(bToC.getByRole('rowheader')).toHaveCount(2);
  const deficits = page.getByTestId('stock-transfer-deficits');
  await expect(deficits.getByRole('rowheader')).toHaveText('00901');
  await expect(deficits.getByRole('cell')).toHaveText(['7', 'Warehouse C', '5', '12']);
  const short = deficits.getByRole('cell', { name: '7', exact: true });
  expect(await short.evaluate(cell => {
    const region = cell.closest('.table-scroll')!.getBoundingClientRect();
    const bounds = cell.getBoundingClientRect();
    return bounds.left >= region.left && bounds.right <= region.right;
  }), 'Unmet quantity is visible before scrolling').toBe(true);
  await capture(page, view(page).getByRole('heading', { name: 'Transfer plan', exact: true }), info, 'm28-stock-transfer');
  const a11y = await auditPage(page, 'workbench');
  info.annotations.push({ type: 'm28-accessibility', description: JSON.stringify(a11y.measured) });
  if (info.project.name === 'mobile') {
    await aToC.focus();
    await expect(aToC).toBeFocused();
    await aToC.evaluate(element => { element.scrollLeft = 0; });
    await aToC.press('ArrowRight');
    await expect.poll(() => aToC.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
  }

  const pick = await download(page, info, 'demo', 'pickList');
  const update = await download(page, info, 'demo', 'update');
  const rollback = await download(page, info, 'demo', 'rollback');
  const html = await download(page, info, 'demo', 'html');
  const audit = JSON.parse((await download(page, info, 'demo', 'audit')).bytes.toString('utf8'));
  const moves = csv(pick.bytes).data;
  expect(moves.map(row => [row.SKU, row['From Location'], row['To Location'], row['Transfer Qty']])).toEqual([
    ['00007', 'Warehouse B', 'Warehouse C', '10'], ['00042', 'Warehouse A', 'Warehouse C', '10'], ['00901', 'Warehouse B', 'Warehouse C', '4'],
  ]);
  const before = new Map<string, string>([
    ['00042:Warehouse A', '0035'], ['00042:Warehouse B', '23'], ['00042:Warehouse C', '5'],
    ['00007:Warehouse A', '11'], ['00007:Warehouse B', '0030'], ['00007:Warehouse C', '4'],
    ['00901:Warehouse A', '14'], ['00901:Warehouse B', '20'], ['00901:Warehouse C', '2'],
  ]);
  const snapshot = new Map(before);
  const pair = [csv(update.bytes), csv(rollback.bytes)];
  const expectedNativeFields = ['Handle', 'Title', 'Option1 Name', 'Option1 Value', 'SKU', 'Location', 'On hand (current)', 'On hand (new)'];
  for (const [index, file] of pair.entries()) {
    expect(file.meta.fields).toEqual(expectedNativeFields);
    expect(file.data).toHaveLength(6);
    for (const row of file.data) {
      const key = `${row.SKU}:${row.Location}`;
      expect(snapshot.get(key)).toBe(row['On hand (current)']);
      snapshot.set(key, row['On hand (new)']);
    }
    if (index === 0) {
      for (const [sku, total] of [['00007', '45'], ['00042', '63'], ['00901', '36']]) {
        const after = [...snapshot].filter(([key]) => key.startsWith(sku + ':')).reduce((sum, [, quantity]) => sum + BigInt(quantity), 0n);
        expect(after.toString()).toBe(total);
        expect(audit.conservation).toContainEqual({ sku, before: total, after: total, drift: '0' });
      }
    }
  }
  expect(snapshot).toEqual(before);
  for (const artifact of [pick, update, rollback, html]) {
    expect(audit.custody.outputs).toContainEqual(expect.objectContaining({ filename: artifact.path.split(/[\\/]/).at(-1), sha256: hash(artifact.bytes) }));
  }
  expect(audit.unmetDeficits).toContainEqual(expect.objectContaining({ sku: '00901', location: 'Warehouse C', quantity: '7' }));

  await page.context().setOffline(true);
  const offline = await page.context().newPage();
  const requests: string[] = [];
  offline.on('request', request => requests.push(request.url()));
  const url = pathToFileURL(html.path).href;
  await offline.goto(url);
  const title = offline.getByRole('heading', { name: 'Warehouse Transfer Slip', exact: true });
  await expect(title).toBeVisible();
  await expect(offline.getByRole('complementary', { name: 'Agency branding', exact: true })).toContainText(agency);
  await expect(offline.locator('script,[src],[srcset],[href],form,iframe,dispatch-note')).toHaveCount(0);
  expect(html.bytes.toString('utf8')).not.toContain('//');
  const checkboxes = offline.getByRole('checkbox');
  await expect(checkboxes).toHaveCount(3);
  await checkboxes.first().focus();
  await checkboxes.first().press('Space');
  await expect(checkboxes.first()).toBeChecked();
  await assertFits(offline);
  if (info.project.name === 'desktop') await capture(offline, title, info, 'm28-transfer-slip');
  await offline.emulateMedia({ media: 'print' });
  await expect(offline.locator('.lane').nth(1)).toHaveCSS('break-before', 'page');
  expect(requests).toEqual([url]);
  await offline.close();
});

test('Selecting an exact visible worksheet and explicit donor priority updates the result without exposing stale files', async ({ page, beginProcessing }, info) => {
  await open(page, beginProcessing);
  const raw = BASELINE + [
    'part,Part,Title,Default Title,00017,Warehouse A,30,0035,',
    'part,Part,Title,Default Title,00017,Warehouse B,20,23,',
    'part,Part,Title,Default Title,00017,Warehouse C,2,4,',
  ].join('\r\n') + '\r\n';
  await field(page, 'Shopify all-states inventory export').setInputFiles(source('inventory.csv', raw));
  const recipients = view(page).getByRole('group', { name: 'Recipient locations', exact: true });
  const donors = view(page).getByRole('group', { name: 'Donor locations', exact: true });
  await recipients.getByRole('checkbox', { name: 'Warehouse A', exact: true }).uncheck();
  await recipients.getByRole('checkbox', { name: 'Warehouse B', exact: true }).uncheck();
  const c = donors.getByRole('checkbox', { name: 'Warehouse C', exact: true });
  await c.focus();
  await c.press('Space');
  await expect(c).not.toBeChecked();

  const workbook = unzipSync(await readFile(resolve('fixtures/supplier-delta/synthetic-pricebook.xlsx')));
  const cell = (ref: string, text: string) => `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`;
  workbook['xl/worksheets/sheet2.xml'] = strToU8('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
    `<row r="1">${cell('A1', 'SKU')}${cell('B1', 'Location')}${cell('C1', 'Target Stock')}</row>` +
    `<row r="7">${cell('A7', '00017')}${cell('B7', 'Warehouse C')}<c r="C7"><v>8</v></c></row></sheetData></worksheet>`);
  const workbookBytes = Buffer.from(zipSync(workbook, { mtime: new Date(2020, 0, 1) }));
  await field(page, 'Transfer rules (CSV or XLSX)').setInputFiles({ name: 'rules.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: workbookBytes });
  const sheets = field(page, 'Transfer rules worksheet');
  await expect(sheets.locator('option')).toHaveText(['Choose a visible worksheet', 'Instructions', 'Q4_Prices', 'Q3_Prices']);
  await expect(sheets).toHaveValue('');
  await expect(build(page)).toBeDisabled();
  await sheets.selectOption('Q4_Prices');
  await build(page).click();
  await expect(status(page)).toHaveAttribute('data-ready', 'true');
  await expect(view(page).getByRole('region', { name: 'Warehouse A → Warehouse C', exact: true })).toBeVisible();

  await field(page, 'Donor order').selectOption('priority');
  await expect(status(page)).toHaveAttribute('data-ready', 'false');
  for (const artifact of Object.keys(filenames) as Artifact[]) await expect(artifactButton(page, artifact)).toBeDisabled();
  const promote = view(page).getByRole('button', { name: 'Move Warehouse B up', exact: true });
  await promote.focus();
  await promote.press('Enter');
  await expect(promote).toBeFocused();
  await expect(promote).toHaveAttribute('aria-disabled', 'true');
  await build(page).click();
  await expect(status(page)).toHaveAttribute('data-ready', 'true');
  await expect(view(page).getByRole('region', { name: 'Warehouse B → Warehouse C', exact: true }).getByRole('cell').first()).toHaveText('6');
  const audit = JSON.parse((await download(page, info, 'worksheet', 'audit')).bytes.toString('utf8'));
  expect(audit.custody.rules).toMatchObject({ filename: 'rules.xlsx', sheetName: 'Q4_Prices', sha256: hash(workbookBytes) });
  expect(audit.settings.donorPriority).toEqual(['Warehouse B', 'Warehouse A']);
  expect(audit.inventory).toContainEqual(expect.objectContaining({ sku: '00017', location: 'Warehouse C', ruleLine: 7 }));
  const clear = view(page).getByRole('button', { name: 'Clear transfer rules', exact: true });
  await clear.focus();
  await clear.press('Enter');
  await expect(field(page, 'Transfer rules (CSV or XLSX)')).toBeFocused();
  await expect(artifactButton(page, 'audit')).toBeDisabled();
});

test('Clean no-op has an audit while invalid rules and duplicate lines hold every planning artifact', async ({ page, beginProcessing }, info) => {
  await open(page, beginProcessing);
  const a = 'part,Part,Title,Default Title,00017,Warehouse A,12,0015,\r\n';
  const b = 'part,Part,Title,Default Title,00017,Warehouse B,10,14,\r\n';
  const plain = source('inventory.csv', BASELINE + a + b);
  await field(page, 'Shopify all-states inventory export').setInputFiles(plain);
  await build(page).click();
  await expect(status(page)).toHaveText('No stock transfers meet the current rules.');
  await expect(status(page)).toHaveAttribute('data-ready', 'false');
  await expect(status(page)).toHaveAttribute('data-held', 'false');
  await expect(artifactButton(page, 'update')).toBeDisabled();
  await expect(artifactButton(page, 'rollback')).toBeDisabled();
  expect(csv((await download(page, info, 'no-changes', 'pickList')).bytes).data).toEqual([]);
  const noOp = JSON.parse((await download(page, info, 'no-changes', 'audit')).bytes.toString('utf8'));
  expect(noOp.status).toBe('no-changes');
  expect(noOp.custody.outputs.map((output: { filename: string }) => output.filename)).toEqual([filenames.pickList, filenames.html]);

  const rules = source('rules.csv', 'SKU,Location,Case Pack\r\n00017,Warehouse B,0\r\n');
  await field(page, 'Transfer rules (CSV or XLSX)').setInputFiles(rules);
  await expect(artifactButton(page, 'audit')).toBeDisabled();
  await build(page).click();
  await expect(status(page)).toHaveAttribute('data-held', 'true');
  const diagnostics = page.getByTestId('stock-transfer-issues');
  await expect(diagnostics.locator('[data-issue-code="invalid-case-pack"]')).toContainText('Transfer rules line 2');
  for (const artifact of ['pickList', 'update', 'rollback', 'html'] as const) await expect(artifactButton(page, artifact)).toBeDisabled();
  const hold = JSON.parse((await download(page, info, 'invalid-rules', 'audit')).bytes.toString('utf8'));
  expect(hold.status).toBe('blocked');
  expect(hold.custody.outputs).toEqual([]);
  expect(hold.custody.rules.sha256).toBe(hash(rules.buffer));

  const duplicate = source('duplicate.csv', BASELINE + a.replace('part,Part,', 'part,"Part\r\nsize",') + b + a);
  await field(page, 'Shopify all-states inventory export').setInputFiles(duplicate);
  await build(page).click();
  await expect(diagnostics.locator('[data-issue-code="duplicate-baseline-sku-location"]')).toContainText('Source lines 2, 5');
  for (const artifact of ['pickList', 'update', 'rollback', 'html'] as const) await expect(artifactButton(page, artifact)).toBeDisabled();
  const invalid = JSON.parse((await download(page, info, 'duplicate', 'audit')).bytes.toString('utf8'));
  expect(invalid.custody.baseline.sha256).toBe(hash(duplicate.buffer));
  expect(invalid.issues).toContainEqual(expect.objectContaining({ code: 'duplicate-baseline-sku-location', lines: [2, 5], sku: '00017' }));
});
