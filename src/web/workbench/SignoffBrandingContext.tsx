import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { isValidSignoffDraft } from '../../core/branding/signoff-settings';
import type { SignoffBrand } from '../../core/branding/signoff-settings';

export const EMPTY_BRAND: SignoffBrand = { agencyName: '', preparedFor: '', contactNote: '', accentKey: 'forest' };

interface BrandingState {
  draft: SignoffBrand;
  valid: boolean;
  branding?: SignoffBrand;
}

const BrandContext = createContext<BrandingState & {
  editBranding: (draft: SignoffBrand) => void;
  restoreBranding: (branding?: SignoffBrand) => void;
} | null>(null);

export function SignoffBrandingProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<BrandingState>({ draft: EMPTY_BRAND, valid: false });
  return (
    <BrandContext.Provider value={{
      ...state,
      editBranding(draft) {
        const valid = isValidSignoffDraft(draft);
        setState((previous) => ({ draft, valid, branding: valid ? draft : previous.branding }));
      },
      restoreBranding(branding) {
        setState({ draft: branding ?? EMPTY_BRAND, valid: Boolean(branding), branding });
      },
    }}>
      {children}
    </BrandContext.Provider>
  );
}

export function useSignoffBranding() {
  return useContext(BrandContext)!;
}
