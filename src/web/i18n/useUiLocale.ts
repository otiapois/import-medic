import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { english, makeTranslator, UiLocaleContext, type LocalizedCopy, type UiLocale } from './ui-locale';

export function useUiLocale() {
  return useContext(UiLocaleContext);
}

export function useUiLocaleSelection(initialLocale?: UiLocale) {
  const [active, setActive] = useState({ locale: 'en' as UiLocale, t: english, copy: undefined as LocalizedCopy | undefined });
  const [selected, setSelected] = useState<UiLocale>('en');
  const request = useRef(0);

  const select = useCallback(async (locale: UiLocale) => {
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
      if (request.current === version) setSelected(prev => prev);
    }
  }, []);

  useEffect(() => {
    const raw = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('lang')?.toLowerCase() : null;
    const fromUrl: UiLocale | undefined = raw === 'ar' ? 'ar' : raw === 'zh' || raw === 'zh-cn' ? 'zh-CN' : undefined;
    const target = initialLocale && initialLocale !== 'en' ? initialLocale : fromUrl;
    if (target) {
      void select(target);
    }
  }, [initialLocale, select]);

  return { ...active, selected, select };
}
