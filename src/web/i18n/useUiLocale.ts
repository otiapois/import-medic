import { useContext, useRef, useState } from 'react';
import { english, makeTranslator, UiLocaleContext, type LocalizedCopy, type UiLocale } from './ui-locale';

export function useUiLocale() {
  return useContext(UiLocaleContext);
}

export function useUiLocaleSelection() {
  const [active, setActive] = useState({ locale: 'en' as UiLocale, t: english, copy: undefined as LocalizedCopy | undefined });
  const [selected, setSelected] = useState<UiLocale>('en');
  const request = useRef(0);

  async function select(locale: UiLocale) {
    const version = ++request.current;
    setSelected(locale);
    try {
      const dictionary = locale === 'en' ? undefined
        : locale === 'ar' ? await import('./ar') : await import('./zh-CN');
      if (request.current !== version) return;
      const { documentElement } = document;
      documentElement.lang = locale;
      documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
      setActive({ locale, t: dictionary ? makeTranslator(message => dictionary.default[message]) : english, copy: dictionary?.copy });
    } catch {
      if (request.current === version) setSelected(active.locale);
    }
  }

  return { ...active, selected, select };
}
