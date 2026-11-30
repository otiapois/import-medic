import { createContext } from 'react';
import type { GuidedStepStatus } from '../../core/ux/guided-step-state';
import type { CommercialTier, CommercialTierCopy } from '../commercial-config';
import type { LaunchTask } from '../seo/launch-task';
import type { UiMessage } from './en';
import type { ALT_TEXT_LANDING_PATH, MERGE_LANDING_PATH, QBO_LANDING_PATH, SHEET_DIFF_LANDING_PATH } from '../seo/navigation';

export type UiLocale = 'en' | 'ar' | 'zh-CN';
type AuditLink = typeof ALT_TEXT_LANDING_PATH | typeof MERGE_LANDING_PATH | typeof QBO_LANDING_PATH | typeof SHEET_DIFF_LANDING_PATH;

export type LocalizedTaskCopy = {
  title: string;
  outcome: string;
  formats: string;
  formatNote?: string;
  starterFor?: string;
};

export type LocalizedCommercialCopy = {
  eyebrow: string;
  heading: string;
  subtitle: string;
  deliverablesAria: string;
  deliverablesLabel: string;
  modalClose: string;
  modalOffer: string;
  modalTerms: string;
  modalDeliverablesLabel: string;
  modalConfiguredNote: string;
  downloadRescueBrief: string;
  downloadBatchBrief: string;
  tiers: Record<CommercialTier['id'], CommercialTierCopy>;
};

export type LocalizedGuidanceCopy = {
  examplesHeading: string;
  beforeCol: string;
  afterCol: string;
  reviewLabels: Record<'auto' | 'conditional' | 'manual', string>;
  faqHeading: string;
  referencesHeading: string;
  examples: Readonly<Record<string, { title: string; trigger: string; before?: string; after?: string }>>;
  sources: Readonly<Record<string, string>>;
};

export type LocalizedStudioGuidanceCopy = {
  example: {
    title: string;
    trigger: string;
    fixMode: 'auto' | 'conditional' | 'manual';
    before: string;
    after: string;
  };
  faq: readonly { question: string; answer: string }[];
  sourceTitle: string;
  sourceUrl: string;
};

export type LocalizedMoreToolsCopy = {
  label: string;
  summaryHint: string;
  catalogHeading: string;
  inventoryHeading: string;
  guidesHeading: string;
  links: Readonly<Record<string, string>>;
};

export type LocalizedCopy = {
  groupNames: Readonly<Record<string, string>>;
  intro: Record<'repair' | 'studio', readonly [heading: string, description: string]>;
  nextAction: Record<GuidedStepStatus, string>;
  auditTasks: Record<LaunchTask['id'], LocalizedTaskCopy>;
  auditLinks: Readonly<Partial<Record<string, string>> & Record<AuditLink, string>>;
  homeFaq?: readonly { question: string; answer: string }[];
  commercial?: LocalizedCommercialCopy;
  guidance?: LocalizedGuidanceCopy;
  studioGuidance?: LocalizedStudioGuidanceCopy;
  moreTools?: LocalizedMoreToolsCopy;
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
