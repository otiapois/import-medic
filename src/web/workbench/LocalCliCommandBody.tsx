import { useId, useRef, useState } from 'react';
import { useUiLocale } from '../i18n/useUiLocale';
import type { LocalCliCommandProps } from './LocalCliCommand';

const SHELL_TOKEN = /^[A-Za-z0-9_.=-]+$/;
const WINDOWS_SHELL_LIMIT = 8191;

export default function LocalCliCommandBody({ mode, getArguments, unavailable, children }: LocalCliCommandProps) {
  const { t } = useUiLocale();
  const [feedback, setFeedback] = useState<{ command: string; kind: 'copied' | 'selected' }>();
  const field = useRef<HTMLTextAreaElement>(null);
  const description = useId();
  const args = getArguments();
  const command = args?.every((token) => SHELL_TOKEN.test(token))
    ? ['npm', 'run', 'repair-cli', '--', '--mode', mode, ...args, '--out-dir', 'output'].join(' ')
    : '';

  async function copy() {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(command);
        if (field.current?.value === command) setFeedback({ command, kind: 'copied' });
        return;
      }
    } catch {
      // Clipboard access can be unavailable in browser or permission-restricted sessions.
    }
    if (field.current?.value !== command) return;
    field.current.focus({ preventScroll: true });
    field.current.select();
    setFeedback({ command, kind: 'selected' });
  }

  return (
    <div className="local-cli-body">
      {children}
      {command ? (
        <>
          <p className="field-help" id={description}>
            {t('Run from your ImportMedic checkout with its dependencies installed. Use the npm bundled with a supported Node.js release. Replace the example input filenames with your local files and choose a fresh output directory.')}
          </p>
          {command.length > WINDOWS_SHELL_LIMIT ? (
            <p className="field-help">{t('This command exceeds the Windows npm launcher’s length limit. Run it in an environment that accepts longer commands.')}</p>
          ) : null}
          <textarea ref={field} aria-label={t('CLI command')} aria-describedby={description}
            dir="ltr" readOnly value={command} rows={4} spellCheck={false} />
          <div className="local-cli-actions">
            <button className="button button-secondary button-small" type="button" onClick={() => void copy()}>{t('Copy CLI Command')}</button>
            <span role="status">{feedback?.command === command ? t(feedback.kind === 'copied' ? 'CLI command copied.' : 'Command selected. Use your device’s copy command.') : ''}</span>
          </div>
        </>
      ) : <p className="field-help">{unavailable ?? t('Complete the current settings to prepare a command.')}</p>}
    </div>
  );
}
