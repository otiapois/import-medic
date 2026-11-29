import { z } from 'zod';
import { escapeReportText } from '../report-html';
import { profileText } from '../shopify-price-diff/settings-validation';
import { SIGNOFF_ACCENTS, signoffTextLimits } from './signoff-settings';
import type { SignoffBrand } from './signoff-settings';

export { SIGNOFF_ACCENTS } from './signoff-settings';
export type { SignoffBrand } from './signoff-settings';

export const signoffBrandSchema = z.strictObject({
  agencyName: profileText(signoffTextLimits.agencyName),
  preparedFor: z.union([z.literal(''), profileText(signoffTextLimits.preparedFor)]),
  contactNote: z.union([z.literal(''), profileText(signoffTextLimits.contactNote)]),
  accentKey: z.enum(Object.keys(SIGNOFF_ACCENTS) as [SignoffBrand['accentKey'], ...SignoffBrand['accentKey'][]]),
});

/** Add a header to an existing, trusted ImportMedic offline report template. */
export function brandSignoffHtml(html: string, branding?: SignoffBrand): string {
  if (branding === undefined) return html;
  const { agencyName, preparedFor, contactNote, accentKey } = signoffBrandSchema.parse(branding);
  const { background, foreground } = SIGNOFF_ACCENTS[accentKey];
  const header = '<aside class="signoff-brand" aria-label="Agency branding" style="box-sizing:border-box;max-width:1120px;' +
    'margin:0 auto 1rem;padding:.75rem 1rem;border-radius:.5rem;overflow-wrap:anywhere;white-space:pre-wrap;' +
    'print-color-adjust:exact;background:' + background + ';color:' + foreground + '">' +
    '<div>Prepared by <strong>' + escapeReportText(agencyName) + '</strong></div>' +
    (preparedFor ? '<div>Prepared for <strong>' + escapeReportText(preparedFor) + '</strong></div>' : '') +
    (contactNote ? '<div>' + escapeReportText(contactNote) + '</div>' : '') + '</aside>';
  return html.replace('<body>', () => '<body>' + header);
}
