import type { MenaCatalogProgress } from '../../core/mena-catalog/engine';
import { useUiLocale } from '../i18n/useUiLocale';

export default function WorkerProgressBarSlot({ progress, cancelled, onCancel, onRestart }: {
  progress?: MenaCatalogProgress;
  cancelled?: boolean;
  onCancel: () => void;
  onRestart: () => void;
}) {
  const { locale, t } = useUiLocale();
  const percent = progress ? Math.min(100, Math.max(0, Math.round(progress.percent))) : undefined;
  return (
    <div className="worker-feedback a6-worker-strip" data-state={cancelled ? 'cancelled' : 'running'} data-testid="worker-progress-strip">
      {!cancelled ? (
        <>
          <div className="a6-worker-head">
            <p className="a6-worker-privacy">
              <strong className="a6-worker-dot" aria-hidden="true" />
              {t('100% Local in Your Browser')} · {t('Processing catalog rows')}
            </p>
            {percent !== undefined ? <output className="a6-worker-pct">{percent}%</output> : null}
          </div>
          <div className="a6-worker-bar-row">
            <progress className="a6-worker-progress" aria-label={t('Processing catalog rows')} max={100} value={progress?.percent} />
            {progress ? <span className="a6-worker-rows">{t('{count} rows parsed', { count: progress.rowsParsed.toLocaleString(locale) })}</span> : null}
            <button type="button" className="button button-secondary button-small a6-worker-action" onClick={onCancel}>
              {t('Cancel catalog preflight')}
            </button>
          </div>
        </>
      ) : (
        <div className="a6-worker-bar-row a6-worker-cancelled-row">
          <p className="a6-worker-cancelled-note">{t('Local processing stopped.')}</p>
          <button type="button" className="button button-primary button-small a6-worker-action" onClick={onRestart}>
            {t('Run catalog preflight')}
          </button>
        </div>
      )}
    </div>
  );
}
