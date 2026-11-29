import { GuidedActions, guidedProgress } from '../GuidedExperience';
import { useEffect, useId, useMemo, useState } from 'react';
import { vatDemo } from '../../../core/vat-audit/demo';
import type { VatPresetId } from '../../../core/vat-audit/engine';
import { downloadFile } from '../downloads';
import { PriceFileInput } from '../PriceFileInput';
import { SignoffBrandingDrawer, useSignoffBranding } from '../SignoffBranding';
import { VatReview } from './VatReview';
import type { VatArtifact, VatJob, VatReply } from './vat-audit.worker';
import './vat-audit.css';

const RATE_CHOICES = {
  uk: 'United Kingdom (UK)',
  uae: 'United Arab Emirates (UAE)',
  ksa: 'Saudi Arabia (KSA)',
  'eu-france': 'European Union (France example)',
  au: 'Australia (AU)',
  custom: 'Custom JSON',
  demo: 'Synthetic UK / UAE / KSA demo',
} as const satisfies Record<VatPresetId | 'custom', string>;
type RateChoice = keyof typeof RATE_CHOICES;

const LEDGER = {
  title: 'Invoice Ledger CSV',
  label: 'Choose Invoice Ledger CSV',
  accept: '.csv,text/csv',
  formats: 'Invoice Number, Issue Date, Document Type, Jurisdiction, Tax Code, Currency, Net, Tax, Gross',
};
const CUSTOM_SCHEDULE = {
  title: 'Custom Rate Schedule JSON',
  label: 'Choose Custom Rate Schedule JSON',
  accept: '.json,application/json',
  formats: 'Version 1 JSON with jurisdiction, taxCode and rateBps in each rates entry. Enter 500 for 5%.',
};

const DOWNLOADS = [
  ['filingSummary', 'VAT Filing Summary CSV', 'text/csv;charset=utf-8'],
  ['register', 'Verified Register CSV', 'text/csv;charset=utf-8'],
  ['html', 'Offline Sign-Off HTML', 'text/html;charset=utf-8'],
  ['audit', 'Audit JSON', 'application/json;charset=utf-8'],
] as const satisfies ReadonlyArray<readonly [VatArtifact, string, string]>;

type FileSlot = { selection?: { file: File; synthetic?: boolean }; error?: string };

function selectFile(files: FileList, extension: 'csv' | 'json'): FileSlot {
  return {
    selection: { file: files[0] },
    error: files.length === 1 && files[0].name.toLowerCase().endsWith(`.${extension}`)
      ? undefined : `Choose one file with a .${extension} extension.`,
  };
}

function useVatResult(job?: VatJob) {
  const [completion, setCompletion] = useState<{ job: VatJob; reply: VatReply }>();
  useEffect(() => {
    if (!job) return;
    let active = true;
    let worker: Worker | undefined;
    const finish = (reply: VatReply) => {
      worker?.terminate();
      if (active) setCompletion({ job, reply });
    };
    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('./vat-audit.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }: MessageEvent<VatReply>) => finish(data);
        worker.onmessageerror = () => finish({ error: 'The local worker returned an unreadable result.' });
        worker.onerror = (event) => {
          event.preventDefault();
          finish({ error: 'The local worker stopped. Change a file or setting to try again.' });
        };
        worker.postMessage(job);
      } catch (error) {
        finish({ error: error instanceof Error ? error.message : 'The local worker could not start.' });
      }
    }, 100);
    return () => {
      active = false;
      window.clearTimeout(timer);
      worker?.terminate();
    };
  }, [job]);
  // The current render already hides the old results, even before worker cleanup.
  if (completion && completion.job !== job) {
    setCompletion(undefined);
    return undefined;
  }
  return completion?.reply;
}

export default function VatAuditor({ active }: { active: boolean }) {
  const id = useId();
  const { branding } = useSignoffBranding();
  const [ledgerSlot, setLedger] = useState<FileSlot>({});
  const [customSlot, setCustom] = useState<FileSlot>({});
  const [choice, setChoice] = useState<RateChoice | ''>('');
  const [allowSequenceGaps, setAllowSequenceGaps] = useState(false);
  const [allowOneCentTolerance, setAllowOneCentTolerance] = useState(false);
  const ledger = ledgerSlot.error ? undefined : ledgerSlot.selection?.file;
  const schedule = choice === 'custom' ? (customSlot.error ? undefined : customSlot.selection?.file) : choice;
  const job = useMemo(() => ledger && schedule
    ? { ledger, schedule, allowSequenceGaps, allowOneCentTolerance, branding } : undefined,
  [ledger, schedule, allowSequenceGaps, allowOneCentTolerance, branding]);
  const reply = useVatResult(job);
  const completed = reply && 'result' in reply ? reply : undefined;
  const error = reply && 'error' in reply ? reply.error : undefined;
  const state = completed ? (completed.result.status === 'ready' ? 'ready' : 'hold') : error ? 'error' : job ? 'working' : 'waiting';

  function replaceLedger(files?: FileList) {
    if (files && !files.length) return;
    if (ledgerSlot.selection?.synthetic && choice === 'demo') setChoice('');
    setLedger(files ? selectFile(files, 'csv') : {});
  }

  function loadDemo() {
    setLedger({ selection: { file: new File([vatDemo], 'synthetic-invoice-ledger.csv', { type: 'text/csv' }), synthetic: true } });
    setChoice('demo');
    setAllowSequenceGaps(false);
    setAllowOneCentTolerance(false);
  }

  const status = {
    ready: 'Filing pack ready',
    hold: 'HOLD — review required',
    error: 'Local audit stopped.',
    working: 'Checking invoice sequences and VAT amounts locally…',
    waiting: 'Choose a rate schedule and an invoice ledger to start.',
  }[state];

  return (
    <section className="price-section vat-auditor" aria-labelledby={`${id}-heading`}>
      <header className="price-heading vat-heading">
        <div>
          <h2 id={`${id}-heading`}>VAT &amp; Invoice Sequence Auditor</h2>
          <p className="field-help">Check invoice numbering, credit notes and VAT/GST amounts against your chosen rate schedule. Files stay in this browser.</p>
        </div>
        <button type="button" className="button button-secondary" onClick={loadDemo}>Load Synthetic Multi-Jurisdiction Demo</button>
        <GuidedActions taskId="vat" active={active} onDemo={loadDemo}
          progress={guidedProgress({ blocked: Boolean(error || ledgerSlot.error || (choice === 'custom' && customSlot.error) || state === 'hold'), pending: state === 'working',
            ready: state === 'ready', downloadLabel: 'the tax summary and invoice register', holdReason: error })} />
      </header>
      <div className="vat-setup">
        <PriceFileInput side="vat-ledger" field={LEDGER} file={ledgerSlot.selection} message={ledgerSlot}
          clearLabel="Clear Invoice Ledger CSV" onLoad={replaceLedger} onClear={() => replaceLedger()} />
        <div className="vat-schedule">
          <label htmlFor={`${id}-schedule`}>Rate schedule</label>
          <select id={`${id}-schedule`} value={choice} aria-describedby={`${id}-scope`}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setChoice(Object.hasOwn(RATE_CHOICES, value) ? value as RateChoice : '');
            }}>
            <option value="">Choose a rate schedule</option>
            {Object.entries(RATE_CHOICES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <p className="field-help" id={`${id}-scope`}>
            Choose the rates that apply to the ledger and filing period. The combined demo schedule uses synthetic UK, UAE and KSA examples.
          </p>
          {choice === 'custom' ? (
            <PriceFileInput side="vat-schedule" field={CUSTOM_SCHEDULE} showTitle={false} file={customSlot.selection} message={customSlot}
              clearLabel="Clear Custom Rate Schedule JSON" onLoad={(files) => {
                if (files.length) setCustom(selectFile(files, 'json'));
              }} onClear={() => setCustom({})} />
          ) : null}
        </div>
      </div>
      <fieldset className="vat-policies">
        <legend>Audit exceptions</legend>
        <div>
          <label className="checkbox-label">
            <input type="checkbox" checked={allowSequenceGaps} aria-describedby={`${id}-gap-policy`}
              onChange={(event) => setAllowSequenceGaps(event.currentTarget.checked)} />
            <span>Allow sequence gaps</span>
          </label>
          <p id={`${id}-gap-policy`} className="field-help">Record missing numbers in the filing pack and let those gaps pass.</p>
        </div>
        <div>
          <label className="checkbox-label">
            <input type="checkbox" checked={allowOneCentTolerance} aria-describedby={`${id}-cent-policy`}
              onChange={(event) => setAllowOneCentTolerance(event.currentTarget.checked)} />
            <span>Allow ±1 cent tax tolerance</span>
          </label>
          <p id={`${id}-cent-policy`} className="field-help">Accept a one-cent difference from scheduled tax. Net plus tax must still equal gross.</p>
        </div>
      </fieldset>
      <SignoffBrandingDrawer allowProfileLoad />
      <section className="vat-review" aria-labelledby={`${id}-review`}>
        <div className="vat-review-heading">
          <h3 id={`${id}-review`}>Review VAT and invoice sequence</h3>
          <p role="status" className="delta-state" data-testid="vat-audit-status" data-state={state}
            data-ready={state === 'ready'} data-held={state === 'hold'}>{status}</p>
        </div>
        {error ? <p className="file-message file-error" role="alert">{error}</p> : null}
        {completed ? (
          <>
            <VatReview result={completed.result} />
            <section className="vat-downloads" aria-labelledby={`${id}-downloads`}>
              <h4 id={`${id}-downloads`}>VAT audit downloads</h4>
              {state === 'hold' ? <p className="field-help">Correct the blocking findings to unlock both CSVs and the offline sign-off.</p> : null}
              <div className="export-buttons">
                {DOWNLOADS.map(([artifact, label, mime]) => {
                  const content = completed.result.files[artifact];
                  if ((artifact !== 'audit' && state !== 'ready') || content === null) return null;
                  return (
                    <button key={artifact} type="button" className={`button ${artifact === 'filingSummary' ? 'button-primary' : 'button-secondary'}`}
                      onClick={() => downloadFile(completed.filenames[artifact], typeof content === 'string' ? content : content.slice().buffer, mime)}>
                      {label}
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        ) : null}
      </section>
    </section>
  );
}
