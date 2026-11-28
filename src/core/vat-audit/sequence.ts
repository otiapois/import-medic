import type { VatGap, VatIdentity, VatIssue, VatSequenceSummary } from './types';

const MAX_DETAIL_PER_FINDING = 100;
const MAX_GAP_DETAILS = 5_000;
const compareSlots = (a: bigint, b: bigint) => a < b ? -1 : Number(a > b);
const countPairs = (count: number) => BigInt(count) * BigInt(count - 1) / 2n;

function linePairs(rows: VatIdentity[], count: bigint, aliasesOnly: boolean) {
  if (count > BigInt(MAX_DETAIL_PER_FINDING)) return null;
  const pairs: Array<[number, number]> = [];
  for (const [index, row] of rows.entries()) {
    for (let next = index + 1; next < rows.length; next++) {
      if (!aliasesOnly || row.invoiceNumber !== rows[next].invoiceNumber) pairs.push([row.line, rows[next].line]);
    }
  }
  return pairs;
}

function checkDuplicates(rows: VatIdentity[], issues: VatIssue[]) {
  if (rows.length < 2) return;
  const exact = new Map<string, VatIdentity[]>();
  for (const row of rows) {
    const group = exact.get(row.invoiceNumber) ?? [];
    if (!exact.has(row.invoiceNumber)) exact.set(row.invoiceNumber, group);
    group.push(row);
  }
  let aliasPairs = countPairs(rows.length);
  for (const [invoiceNumber, matching] of exact) {
    if (matching.length < 2) continue;
    const count = countPairs(matching.length);
    aliasPairs -= count;
    issues.push({
      code: 'duplicate-invoice-number', severity: 'hold',
      line: matching[0].line, lines: matching.map(row => row.line), invoiceNumber,
      pairCount: count.toString(), pairs: linePairs(matching, count, false),
      message: 'This exact invoice number appears on multiple source records.',
    });
  }
  if (aliasPairs > 0n) issues.push({
    code: 'duplicate-sequence-slot', severity: 'hold',
    line: rows[0].line, lines: rows.map(row => row.line), invoiceNumbers: rows.map(row => row.invoiceNumber),
    prefix: rows[0].prefix, slot: rows[0].slot.toString(),
    pairCount: aliasPairs.toString(), pairs: linePairs(rows, aliasPairs, true),
    message: 'Differently padded invoice numbers occupy the same numeric slot in one prefix series.',
  });
}

export function inspectSequence(identities: VatIdentity[], allowGaps: boolean, issues: VatIssue[]) {
  const groups = new Map<string, Map<bigint, VatIdentity[]>>();
  for (const row of identities) {
    const slots = groups.get(row.prefix) ?? new Map<bigint, VatIdentity[]>();
    if (!groups.has(row.prefix)) groups.set(row.prefix, slots);
    const matching = slots.get(row.slot) ?? [];
    if (!slots.has(row.slot)) slots.set(row.slot, matching);
    matching.push(row);
  }
  const series: Array<{ prefix: string; first: string; last: string; docCount: number; slotCount: number }> = [];
  const summary: VatSequenceSummary = { seriesCount: groups.size, gapCount: 0, missingCount: '0', duplicateCount: 0, inversionCount: 0 };
  let missingCount = 0n;
  let gapDetailsRemaining = MAX_GAP_DETAILS;
  for (const [prefix, slots] of groups) {
    const sorted = [...slots.keys()].sort(compareSlots).map(slot => slots.get(slot)!);
    let preceding: VatIdentity | undefined;
    let latestEarlier: (VatIdentity & { issueDate: string }) | undefined;
    let docCount = 0;
    for (const rows of sorted) {
      docCount += rows.length;
      summary.duplicateCount += rows.length - 1;
      checkDuplicates(rows, issues);
      const current = rows[0];
      if (preceding && current.slot - preceding.slot > 1n) {
        const firstSlot = preceding.slot + 1n;
        const lastSlot = current.slot - 1n;
        const count = lastSlot - firstSlot + 1n;
        const displayWidth = preceding.digits.length === current.digits.length ? current.digits.length : null;
        const format = (slot: bigint) => prefix + slot.toString().padStart(displayWidth ?? 0, '0');
        const expand = displayWidth !== null && count <= BigInt(Math.min(MAX_DETAIL_PER_FINDING, gapDetailsRemaining));
        const range: VatGap = {
          prefix, first: format(firstSlot), last: format(lastSlot),
          firstSlot: firstSlot.toString(), lastSlot: lastSlot.toString(), count: count.toString(), displayWidth,
          missingNumbers: expand ? Array.from({ length: Number(count) }, (_, index) => format(firstSlot + BigInt(index))) : null,
        };
        if (expand) gapDetailsRemaining -= Number(count);
        issues.push({
          code: 'sequence-gap', severity: allowGaps ? 'accepted' : 'hold',
          line: current.line, lines: [preceding.line, current.line], invoiceNumbers: [preceding.invoiceNumber, current.invoiceNumber],
          range, message: allowGaps ? 'Missing invoice numbers accepted by the sequence-gap option.' : 'Missing invoice numbers in this prefix series.',
        });
        summary.gapCount++;
        missingCount += count;
      }
      for (const row of rows) if (row.issueDate !== undefined && latestEarlier && row.issueDate < latestEarlier.issueDate) {
        issues.push({
          code: 'date-inversion', severity: 'hold', line: row.line, lines: [latestEarlier.line, row.line],
          invoiceNumber: row.invoiceNumber, invoiceNumbers: [latestEarlier.invoiceNumber, row.invoiceNumber],
          issueDates: [latestEarlier.issueDate, row.issueDate],
          message: 'The higher invoice number has an earlier issue date than a lower number in this series.',
        });
        summary.inversionCount++;
      }
      // Compare only distinct numeric slots. A bad date in one slot cannot hide
      // a valid date inversion between the slots on either side.
      for (const row of rows) if (row.issueDate !== undefined && (!latestEarlier || row.issueDate > latestEarlier.issueDate)) {
        latestEarlier = { ...row, issueDate: row.issueDate };
      }
      preceding = current;
    }
    series.push({ prefix, first: sorted[0][0].invoiceNumber, last: sorted.at(-1)![0].invoiceNumber, docCount, slotCount: sorted.length });
  }
  summary.missingCount = missingCount.toString();
  return { series, summary };
}
