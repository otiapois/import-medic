import { createContext } from 'react';
import type { GuidedStepStatus } from '../../core/ux/guided-step-state';
import type { A12TaskId } from '../seo/launch-task';
import type { UiMessage } from './en';
import type { ALT_TEXT_LANDING_PATH, MERGE_LANDING_PATH, QBO_LANDING_PATH, SHEET_DIFF_LANDING_PATH } from '../seo/navigation';

export type UiLocale = 'en' | 'ar' | 'zh-CN';
type AuditLink = typeof ALT_TEXT_LANDING_PATH | typeof MERGE_LANDING_PATH | typeof QBO_LANDING_PATH | typeof SHEET_DIFF_LANDING_PATH;
export type LocalizedCopy = {
  groupNames: Readonly<Record<string, string>>;
  intro: Record<'repair' | 'studio', readonly [heading: string, description: string]>;
  nextAction: Record<GuidedStepStatus, string>;
  auditTasks: Record<'merge-files' | 'qbo-preflight' | 'sheet-diff' | 'alt-text-audit' | A12TaskId, {
    title: string;
    outcome: string;
    formats: string;
    formatNote?: string;
  }>;
  auditLinks: Readonly<Partial<Record<string, string>> & Record<AuditLink, string>>;
  homeFaq?: readonly { question: string; answer: string }[];
};
type Translate = (message: UiMessage, values?: Record<string, string | number>) => string;

export const UI_LOCALES: Readonly<Record<UiLocale, string>> = { en: 'English', ar: 'العربية', 'zh-CN': '简体中文' };

export function makeTranslator(lookup: (message: UiMessage) => string): Translate {
  return (message, values) => values
    ? lookup(message).replace(/\{(\w+)\}/g, (match, key: string) => String(values[key] ?? match))
    : lookup(message);
}

export const english = makeTranslator(message => message);
export const UiLocaleContext = createContext({
  locale: 'en' as UiLocale,
  selected: 'en' as UiLocale,
  copy: undefined as LocalizedCopy | undefined,
  t: english,
  select: (_locale: UiLocale) => {},
});
