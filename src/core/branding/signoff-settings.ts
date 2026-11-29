import { isSafeProfileText } from '../shopify-price-diff/profile-text';

export const SIGNOFF_ACCENTS = Object.freeze({
  forest: Object.freeze({ label: 'Forest', background: '#1b432e', foreground: '#ffffff' }),
  navy: Object.freeze({ label: 'Navy', background: '#1a365d', foreground: '#ffffff' }),
  slate: Object.freeze({ label: 'Slate', background: '#334155', foreground: '#ffffff' }),
  burgundy: Object.freeze({ label: 'Burgundy', background: '#69223e', foreground: '#ffffff' }),
} as const);

export interface SignoffBrand {
  agencyName: string;
  preparedFor: string;
  contactNote: string;
  accentKey: keyof typeof SIGNOFF_ACCENTS;
}

export const signoffTextLimits = { agencyName: 120, preparedFor: 120, contactNote: 240 } as const;

export function isValidSignoffDraft(draft: SignoffBrand): boolean {
  return (Object.keys(signoffTextLimits) as (keyof typeof signoffTextLimits)[]).every(key => {
    const value = draft[key];
    return (value === '' && key !== 'agencyName') ||
      (value.length <= signoffTextLimits[key] && isSafeProfileText(value));
  });
}
