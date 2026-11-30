import { useRef, useState } from 'react';
import { buildCliRecipe, cliRecipeModes } from '../../core/cli/recipe-builder';
import type { CliRecipeInput, RecipeShell } from '../../core/cli/recipe-builder';
import { encodingOverrides, transcodeDelimiterNames } from '../../core/encoding/mojibake-inspector';
import { useUiLocale } from '../i18n/useUiLocale';
import { useGuidedTaskDemo } from './GuidedBindings';

type Mode = CliRecipeInput['mode'];
const DEMO = { mode: 'transcode-utf8', input: "supplier's catalog.csv", outDir: 'converted files', delimiter: 'comma' } satisfies CliRecipeInput;
const titles = {
  'supplier-map': 'Map a supplier sheet', 'merge-files': 'Merge local files', 'qbo-preflight': 'QuickBooks bank preflight',
  'sheet-diff': 'Compare two spreadsheets', 'alt-text-audit': 'Audit product alt text', 'transcode-utf8': 'Convert to UTF-8 BOM',
} as const satisfies Record<Mode, string>;

function readRecipe(mode: Mode, data: FormData): CliRecipeInput {
  const field = (name: string) => String(data.get(name) ?? '');
  const optional = <T extends string>(name: string) => (field(name) || undefined) as T | undefined;
  const outDir = field('outDir');
  const input = field('input');
  switch (mode) {
    case 'supplier-map': {
      type MapRecipe = Extract<CliRecipeInput, { mode: 'supplier-map' }>;
      return {
        mode, outDir, input, worksheet: optional('worksheet'),
        target: field('target') as MapRecipe['target'],
        sourceCurrency: field('sourceCurrency') as MapRecipe['sourceCurrency'],
        targetCurrency: field('targetCurrency') as MapRecipe['targetCurrency'],
        fxRate: field('fxRate'), markupMultiplier: optional('markupMultiplier'), targetMargin: optional('targetMargin'),
        rounding: optional('rounding'),
      };
    }
    case 'merge-files':
      return {
        mode, outDir, alignment: optional('alignment'), duplicatePolicy: optional('duplicatePolicy'),
        includeSourceFile: data.has('includeSourceFile'),
        sources: field('sources').split(/\r?\n/).filter(Boolean).map(line => {
          const separator = line.indexOf('|');
          return separator < 0 ? { path: line } : { path: line.slice(0, separator), worksheet: line.slice(separator + 1) };
        }),
      };
    case 'qbo-preflight':
      return { mode, outDir, input, dateOrder: optional('dateOrder'), layout: optional('layout'), creditDebitConvention: optional('creditDebitConvention') };
    case 'sheet-diff':
      return {
        mode, outDir, baseline: input, updated: field('updated'), baselineSheet: optional('baselineSheet'), updatedSheet: optional('updatedSheet'),
        keyColumn: optional('keyColumn'), baselineKeyColumn: optional('baselineKeyColumn'), updatedKeyColumn: optional('updatedKeyColumn'),
      };
    case 'alt-text-audit':
      return {
        mode, outDir, source: input, platform: field('platform') as Extract<CliRecipeInput, { mode: 'alt-text-audit' }>['platform'],
        language: optional('language'), altColumn: optional('altColumn'),
      };
    case 'transcode-utf8':
      return { mode, outDir, input, sourceEncoding: optional('sourceEncoding'), delimiter: optional('delimiter') };
  }
}

export default function CliRecipeSlot() {
  const { t } = useUiLocale();
  const section = useRef<HTMLElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<Mode>('transcode-utf8');
  const [shell, setShell] = useState<RecipeShell>('posix');
  const [result, setResult] = useState<ReturnType<typeof buildCliRecipe>>();
  const [feedback, setFeedback] = useState<'copied' | 'selected'>();
  const [demo, setDemo] = useState(0);
  const command = result?.ok ? result.command : '';

  function showDemo() {
    setMode('transcode-utf8');
    setDemo(value => value + 1);
    setFeedback(undefined);
    setResult(buildCliRecipe(DEMO, shell));
  }

  useGuidedTaskDemo('cli-recipe', section, showDemo);

  async function copy() {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(command);
        if (field.current?.value === command) setFeedback('copied');
        return;
      }
    } catch {
      // Use normal text selection when the browser denies clipboard access.
    }
    if (field.current?.value !== command) return;
    field.current.focus({ preventScroll: true });
    field.current.select();
    setFeedback('selected');
  }

  function clearResult() {
    setResult(undefined);
    setFeedback(undefined);
  }

  function options(values: readonly string[]) {
    return values.map(value => <option key={value} value={value}>{value}</option>);
  }

  return (
    <section ref={section} tabIndex={-1} aria-labelledby="a12-cli-heading" className="a8-workbench-panel a12-cli">
      <div className="a8-panel-header">
        <div className="a8-header-copy">
          <h2 id="a12-cli-heading">{t('Build a Local CLI Recipe')}</h2>
          <p className="a8-subtitle">{t('Run the command in your local ImportMedic checkout with its dependencies installed.')}</p>
        </div>
        <div className="a8-guard-pills" aria-hidden="true">
          <span className="a8-guard-pill"><code dir="ltr">POSIX · PowerShell</code></span>
          <span className="a8-guard-pill"><code dir="ltr">Shell-Quoted</code></span>
        </div>
      </div>

      <div className="a8-demo-card a12-cli-demo-bar">
        <button type="button" className="button button-secondary" onClick={showDemo}>{t('Load an example recipe')}</button>
        <p className="a8-file-hint">
          <code dir="ltr">repair-cli.ts --mode transcode-utf8 --input &quot;supplier&apos;s catalog.csv&quot;</code>
        </p>
      </div>

      <div className="a8-card">
        <div className="a12-cli-switch">
          <p><label>{t('Batch workflow')} <select value={mode} onChange={event => {
            clearResult();
            setMode(event.currentTarget.value as Mode);
            setDemo(0);
          }}>{cliRecipeModes.map(value => <option key={value} value={value}>{t(titles[value])}</option>)}</select></label></p>
          <p><label>{t('Shell')} <select value={shell} onChange={event => {
            clearResult();
            setShell(event.currentTarget.value as RecipeShell);
          }}><option value="posix">POSIX (Bash / Zsh)</option><option value="powershell">PowerShell</option></select></label></p>
        </div>

        <form key={mode + '-' + demo} className="a12-cli-form" onInput={clearResult} onSubmit={event => {
          event.preventDefault();
          setFeedback(undefined);
          setResult(buildCliRecipe(readRecipe(mode, new FormData(event.currentTarget)), shell));
        }}>
          {mode === 'merge-files' ? (
            <p className="a12-cli-full"><label>{t('Source file paths')} <textarea name="sources" required rows={3} spellCheck={false} dir="ltr" /></label>
              <span className="a12-cli-hint">{t('Use one path per line. For XLSX, add | and the exact worksheet name after the path.')}</span></p>
          ) : <p><label>{t(mode === 'sheet-diff' ? 'Baseline path' : 'Input path')} <input name="input" required
            defaultValue={demo ? DEMO.input : ''} dir="ltr" spellCheck={false} /></label></p>}
          {mode === 'supplier-map' ? (
            <>
              <p><label>{t('Worksheet name')} <input name="worksheet" /></label></p>
              <p><label>{t('Store template')} <select name="target">{options(['shopify-products', 'salla-v1', 'zid-v1'])}</select></label></p>
              <p><label>{t('Source currency')} <select name="sourceCurrency">{options(['CNY', 'USD', 'EUR'])}</select></label></p>
              <p><label>{t('Target currency')} <select name="targetCurrency">{options(['SAR', 'AED', 'USD'])}</select></label></p>
              <p><label>{t('Exchange rate')} <input name="fxRate" inputMode="decimal" required /></label></p>
              <p className="a12-cli-note">{t('Enter exactly one multiplier or target margin.')}</p>
              <p><label>{t('Price multiplier')} <input name="markupMultiplier" inputMode="decimal" /></label></p>
              <p><label>{t('Target margin percent')} <input name="targetMargin" inputMode="decimal" /></label></p>
            </>
          ) : null}
          {mode === 'merge-files' ? (
            <>
              <p><label>{t('Header alignment')} <select name="alignment"><option value="">{t('Default')}</option>
                <option value="union">{t('Union (all columns)')}</option><option value="intersection">{t('Intersection (shared columns)')}</option>
              </select></label></p>
              <p><label>{t('Duplicate SKU policy')} <select name="duplicatePolicy"><option value="">{t('Default')}</option>
                <option value="flag-conflict">{t('Hold conflicting rows')}</option><option value="keep-first">{t('Keep first')}</option><option value="keep-last">{t('Keep last')}</option>
              </select></label></p>
              <div className="a8-check-tile a12-cli-full">
                <label className="checkbox-label"><input name="includeSourceFile" type="checkbox" /> <span>{t('Include the _source_file column')}</span></label>
              </div>
            </>
          ) : null}
          {mode === 'qbo-preflight' ? (
            <>
              <p><label>{t('Source date order')} <select name="dateOrder"><option value="">{t('Default')}</option>
                <option value="auto">{t('Detect unambiguous dates')}</option><option value="MDY">{t('Month first (MM/DD/YYYY)')}</option>
                <option value="DMY">{t('Day first (DD/MM/YYYY)')}</option>
              </select></label></p>
              <p><label>{t('Bank CSV layout')} <select name="layout"><option value="">{t('Default')}</option>
                <option value="3col">{t('Date, Description, Amount')}</option><option value="4col">{t('Date, Description, Credit, Debit')}</option>
              </select></label></p>
              <p><label>{t('Source Credit / Debit convention')} <select name="creditDebitConvention"><option value="">{t('Default')}</option>
                <option value="auto">{t('Confirm if ambiguous')}</option><option value="bank">{t('Bank · Credit is money in')}</option>
                <option value="intuit">{t('Intuit example · Credit is money spent')}</option>
              </select></label></p>
            </>
          ) : null}
          {mode === 'sheet-diff' ? (
            <>
              <p><label>{t('Updated file path')} <input name="updated" required dir="ltr" /></label></p>
              <p><label>{t('Baseline worksheet')} <input name="baselineSheet" /></label></p>
              <p><label>{t('Updated worksheet')} <input name="updatedSheet" /></label></p>
              <p><label>{t('Key column')} <input name="keyColumn" /></label></p>
              <p><label>{t('Baseline key column')} <input name="baselineKeyColumn" /></label></p>
              <p><label>{t('Updated key column')} <input name="updatedKeyColumn" /></label></p>
            </>
          ) : null}
          {mode === 'alt-text-audit' ? (
            <>
              <p><label>{t('Store platform')} <select name="platform">{options(['shopify', 'salla', 'zid', 'woocommerce'])}</select></label></p>
              <p><label>{t('Language for exported alt text')} <select name="language"><option value="">{t('Default')}</option>
                <option value="en" lang="en">English</option><option value="ar" lang="ar">العربية</option>
              </select></label></p>
              <p><label>{t('Alt-text header override (optional)')} <input name="altColumn" /></label></p>
            </>
          ) : null}
          {mode === 'transcode-utf8' ? (
            <>
              <p><label>{t('Source encoding')} <select name="sourceEncoding"><option value="">{t('Detect automatically')}</option>
                {options(encodingOverrides)}
              </select></label></p>
              <p><label>{t('Field delimiter')} <select name="delimiter" defaultValue={demo ? DEMO.delimiter : ''}>
                <option value="">{t('Detect automatically')}</option>
                {transcodeDelimiterNames.map(value => <option key={value} value={value}>{t(value === 'comma' ? 'Comma' : value === 'semicolon' ? 'Semicolon' : 'Tab')}</option>)}
              </select></label></p>
            </>
          ) : null}
          <p><label>{t('Output directory')} <input name="outDir" required defaultValue={demo ? DEMO.outDir : ''} dir="ltr" spellCheck={false} /></label></p>
          <div className="a12-cli-submit-row">
            <button type="submit" className="button button-primary">{t('Build CLI recipe')}</button>
          </div>
        </form>
      </div>

      {result && !result.ok ? <p className="a8-alert-banner" role="alert">{t('Check the recipe settings.')} {result.message}</p> : null}

      {command ? (
        <div className="a12-cli-output">
          <p className="a12-cli-well">
            <textarea ref={field} className="a12-cli-code" aria-label={t('CLI command')} dir="ltr" readOnly value={command} rows={2} wrap="off" spellCheck={false} />
          </p>
          <div className="a12-cli-actions">
            <button type="button" className="button button-primary a12-copy-btn"
              data-copied={feedback === 'copied' ? 'true' : undefined}
              onClick={() => void copy()}>
              {t('Copy CLI recipe')}
            </button>
            <p className="a12-cli-status" role="status">
              {feedback ? t(feedback === 'copied' ? 'CLI command copied.' : 'Command selected. Use your device’s copy command.') : ''}
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
