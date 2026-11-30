export function formatPlainTextFixChecklist(title: string, items: readonly string[]): string {
  const clean = items.map(item => item.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const body = clean.slice(0, 50).map((line, index) => `${index + 1}. ${line}`);
  if (clean.length > 50) body.push(`... (+${clean.length - 50} more in the downloaded audit JSON)`);
  return [`${title} — Action Checklist (${clean.length})`, ...body].join('\n');
}

export async function copyPlainTextChecklist(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Clipboard access can be denied in restricted browser contexts.
  }
  return false;
}
