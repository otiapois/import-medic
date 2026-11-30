import { useUiLocale } from '../i18n/useUiLocale';
import { UI_LOCALES, type UiLocale } from '../i18n/ui-locale';

const ENTRIES = Object.entries(UI_LOCALES) as [UiLocale, string][];

export function LocaleSwitcherSlot({ compact }: { compact?: boolean }) {
  const { selected, select, t } = useUiLocale();
  const label = t('Interface language');
  return compact ? (
    <div className="a6-locale-footer">
      <select aria-label={label} value={selected} onChange={event => void select(event.currentTarget.value as UiLocale)}>
        {ENTRIES.map(([locale, name]) => <option key={locale} lang={locale} value={locale}>{name}</option>)}
      </select>
    </div>
  ) : (
    <div className="a6-locale-pill" role="group" aria-label={label} data-testid="locale-switcher-header">
      {ENTRIES.map(([locale, name]) => (
        <button key={locale} type="button" lang={locale} aria-pressed={selected === locale}
          onClick={() => void select(locale)}>{name}</button>
      ))}
    </div>
  );
}
