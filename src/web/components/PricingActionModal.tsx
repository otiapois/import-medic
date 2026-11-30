import { useEffect, useId, useRef } from 'react';
import { getCommercialTierCopy, getCommercialTiers, type CommercialTier } from '../commercial-config';
import { useUiLocale } from '../i18n/useUiLocale';
import { downloadFile } from '../workbench/downloadFile';

export default function PricingActionModal({
  tier,
  tierId,
  onClose,
}: {
  tier?: CommercialTier;
  tierId?: CommercialTier['id'];
  onClose: () => void;
}) {
  const { copy: localeCopy } = useUiLocale();
  const commercial = localeCopy?.commercial;
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const resolvedTier = tier ?? getCommercialTiers().find((entry) => entry.id === tierId) ?? getCommercialTiers()[0];
  const copy = commercial?.tiers[resolvedTier.id] ?? getCommercialTierCopy(resolvedTier);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  function downloadBrief() {
    const brief = resolvedTier.id === 'done-for-you'
      ? [
          'ImportMedic — Done-For-You Catalog Rescue Scope ($29–$49 / up to 500 rows)',
          '',
          'Target platform (Shopify / WooCommerce / Salla / Zid):',
          'Approximate row count:',
          'Primary import issues (duplicate SKUs, $0.00 blanks, UTF-8 Arabic, leading zeros):',
          'Required deliverables: fixed_shopify.csv, changes_diff.html, exceptions_to_confirm.csv, preflight_report.md',
          '',
          'Note: Share only generic examples until you review the rescue scope. No customer PII needed.',
          '',
        ].join('\n')
      : [
          'ImportMedic — One-Time Batch / Multi-Store Pack Scope',
          '',
          'Number of stores / client catalogs:',
          'Workflows used (CSV Repair, Salla/Zid Pre-Flight, Price Update Diff, CLI):',
          'Preferred option (One-Time Batch Credit Pack / Annual Pro):',
          '',
          'Note: No customer or transaction data required.',
          '',
        ].join('\n');
    downloadFile(
      resolvedTier.id === 'done-for-you' ? 'importmedic-rescue-brief.txt' : 'importmedic-batch-pack-brief.txt',
      brief,
      'text/plain;charset=utf-8',
    );
  }

  function handleClose() {
    if (dialogRef.current?.open) dialogRef.current.close();
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      className="pricing-dialog"
      data-testid="pricing-modal"
      data-tier={resolvedTier.id}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
    >
      <header className="pricing-dialog-header">
        <div>
          <span className={copy.featured ? 'pricing-badge pricing-badge-featured' : 'pricing-badge'}>{copy.badge}</span>
          <h2 id={titleId}>{copy.modalTitle}</h2>
        </div>
        <button
          ref={closeRef}
          type="button"
          className="button button-secondary button-small"
          data-testid="pricing-modal-close"
          onClick={handleClose}
        >
          {commercial?.modalClose ?? 'Close'}
        </button>
      </header>

      <div className="pricing-dialog-body">
        <p className="pricing-dialog-intro">{copy.modalIntro}</p>

        <dl className="pricing-dialog-meta">
          <div>
            <dt>{commercial?.modalOffer ?? 'Offer'}</dt>
            <dd>{resolvedTier.id === 'pro' && resolvedTier.priceLabel !== 'Price pending' ? resolvedTier.priceLabel : copy.anchorPrice}</dd>
          </div>
          <div>
            <dt>{commercial?.modalTerms ?? 'Terms'}</dt>
            <dd>{resolvedTier.id === 'pro' && resolvedTier.priceLabel !== 'Price pending' ? resolvedTier.billingLabel : copy.anchorMeta}</dd>
          </div>
        </dl>

        {copy.comparisonAnchor ? (
          <p className="pricing-dialog-anchor">{copy.comparisonAnchor}</p>
        ) : null}

        <ul className="pricing-features">
          {copy.highlights.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>

        {copy.deliverables ? (
          <div className="pricing-deliverables">
            <span className="pricing-deliverables-label">{commercial?.modalDeliverablesLabel ?? 'Guaranteed rescue package files:'}</span>
            <ul className="pricing-deliverables-list" role="list">
              {copy.deliverables.map((file) => (
                <li key={file}><code>{file}</code></li>
              ))}
            </ul>
          </div>
        ) : null}

        {resolvedTier.action ? (
          <div className="pricing-dialog-configured">
            <p>{commercial?.modalConfiguredNote ?? 'Opening the owner-configured link opens a new tab so your loaded files in this tab stay intact.'}</p>
            <a
              className="button button-primary"
              href={resolvedTier.action.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {resolvedTier.action.label}
            </a>
          </div>
        ) : (
          <div className="pricing-dialog-fallback" role="note">
            <p>{copy.unconfiguredNote}</p>
            {resolvedTier.id !== 'free' ? (
              <button
                type="button"
                className="button button-secondary button-small"
                onClick={downloadBrief}
              >
                {resolvedTier.id === 'done-for-you'
                  ? (commercial?.downloadRescueBrief ?? 'Download Rescue Scope Brief (.txt)')
                  : (commercial?.downloadBatchBrief ?? 'Download Batch Pack Brief (.txt)')}
              </button>
            ) : null}
          </div>
        )}
      </div>
    </dialog>
  );
}
