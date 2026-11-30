import { lazy, Suspense, useState } from 'react';
import type { ReactNode } from 'react';
import { useUiLocale } from '../i18n/useUiLocale';

type Mode = 'repair' | 'price-diff' | 'verify' | 'promo' | 'supplier-delta' | 'migrate' | 'inventory-sync';

export function encodeCliText(value: string) {
  let bytes = '';
  for (const byte of new TextEncoder().encode(value)) bytes += String.fromCharCode(byte);
  return btoa(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function exampleSheetPath(stem: string, filename?: string) {
  return `${stem}.${filename && /\.xlsx$/i.test(filename) ? 'xlsx' : 'csv'}`;
}

export interface LocalCliCommandProps {
  mode: Mode;
  getArguments: () => string[] | null;
  unavailable?: string;
  children?: ReactNode;
}

const LocalCliCommandBody = lazy(() => import('./LocalCliCommandBody'));

export function LocalCliCommand(props: LocalCliCommandProps) {
  const { t } = useUiLocale();
  const [open, setOpen] = useState(false);
  return (
    <details className="local-cli-command" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{t('Local CLI Command')}</summary>
      {open ? <Suspense><LocalCliCommandBody {...props} /></Suspense> : null}
    </details>
  );
}
