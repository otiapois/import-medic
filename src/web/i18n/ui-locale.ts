import { createContext } from 'react';
import type { GuidedStepStatus } from '../../core/ux/guided-step-state';
import { en, type UiMessage } from './en';

export type UiLocale = 'en' | 'ar' | 'zh-CN';
export type LocalizedCopy = {
  groupNames: Readonly<Record<string, string>>;
  intro: Record<'repair' | 'studio', readonly [heading: string, description: string]>;
  nextAction: Record<GuidedStepStatus, string>;
};
type Translate = (message: UiMessage, values?: Record<string, string | number>) => string;

export const UI_LOCALES: Readonly<Record<UiLocale, string>> = { en: 'English', ar: 'العربية', 'zh-CN': '简体中文' };

export function makeTranslator(lookup: (message: UiMessage) => string): Translate {
  return (message, values) => values
    ? lookup(message).replace(/\{(\w+)\}/g, (match, key: string) => String(values[key] ?? match))
    : lookup(message);
}

export const english = makeTranslator(en);
export const UiLocaleContext = createContext({
  locale: 'en' as UiLocale,
  selected: 'en' as UiLocale,
  copy: undefined as LocalizedCopy | undefined,
  t: english,
  select: (_locale: UiLocale) => {},
});
