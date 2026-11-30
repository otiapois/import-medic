import type { ReactNode } from 'react';
import type { BomMeta, SupplierMeta } from '../../core/worker/protocol';
import type { ShopifyMarket } from '../../core/shopify-price-diff/markets';
import type { LocalFile, MappingDrafts, PriceMapping, RecipeLoad } from './PriceDiffWorkbench';
import { PriceDiffIssues } from './PriceDiffIssues';
import { PriceFileInput } from './PriceFileInput';

export { PriceDiffIssues } from './PriceDiffIssues';


export function PriceFileFeedback({ file, title, side, clearLabel, onClear, worksheet, message }: {
  file?: { file: File; synthetic?: boolean };
  title: string;
  side: string;
  clearLabel?: string;
  onClear?: () => void;
  worksheet?: ReactNode;
  message: { reading?: boolean; error?: string };
}) {
  return (
    <>
      {file ? (
        <div className="price-file-selection">
          <div className="price-file-name">
            <p><span className="sr-only">Selected file: </span><strong>{file.file.name}</strong>{file.synthetic ? <small>Synthetic file</small> : null}</p>
            {onClear ? <button className="text-button" type="button" onClick={onClear}>{clearLabel ?? 'Clear ' + side + ' file'}</button> : null}
          </div>
          {worksheet}
        </div>
      ) : null}
      <p className={message.reading ? 'file-message' : 'sr-only'} role="status">{message.reading ? 'Reading file…' : file ? title + ' selected.' : ''}</p>
      {message.error ? <p className="file-message file-error" role="alert">{message.error}</p> : null}
    </>
  );
}

export const otherBaselineFields = {
  woocommerce: {
    title: 'WooCommerce baseline export',
    formats: 'Drop a WooCommerce Products CSV export',
    label: 'Choose WooCommerce baseline CSV',
    invalid: 'Choose one WooCommerce baseline file with a .csv extension.',
  },
  bigcommerce: {
    title: 'BigCommerce baseline export',
    formats: 'Drop a legacy BigCommerce Bulk Edit CSV export',
    label: 'Choose BigCommerce baseline CSV',
    invalid: 'Choose one BigCommerce baseline file with a .csv extension.',
  },
};

export function PricePlatformNotes({ platform, synthetic }: { platform: 'woocommerce' | 'bigcommerce'; synthetic: boolean }) {
  return (
    <>
      {platform === 'woocommerce' && synthetic ? <p className="field-help">
        For the synthetic cost sheet, select Tiered cost brackets before confirming the columns. You can also map Sale price and Stock.
      </p> : null}
      {platform === 'bigcommerce' && synthetic ? <p className="field-help">
        Optionally map Sale Price and Stock. The standalone mug has price, sale and stock changes. The shirt SKU has a stock-only change.
      </p> : null}
      {platform === 'bigcommerce' ? <p className="field-help catalog-import-note">Legacy Bulk Edit supports pricing for standalone products. For product groups with SKU rows, this studio supports tracked stock updates and holds pricing changes. SKU Price is read-only and SKU rows have no editable Sale Price.</p> : null}
    </>
  );
}

export function ConfirmPlatformChange({ target, amazon, onConfirm, onCancel }: {
  target: string;
  amazon: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="price-platform-confirm">
      <p className="field-help" role="status">Switching to {target} clears {amazon ? 'this Amazon batch' : 'this batch and its workspace settings'}.</p>
      <button type="button" className="button button-secondary button-small" onClick={onConfirm}>Switch to {target}</button>
      <button type="button" className="text-button" onClick={onCancel}>Keep this batch</button>
    </div>
  );
}

export function SupplierWorksheet({ supplier, mapping, sheetChoice, label, onChange }: {
  supplier?: SupplierMeta;
  mapping?: PriceMapping;
  sheetChoice?: string;
  label: string;
  onChange: (value: string) => void;
}) {
  const names = supplier?.sheetNames ?? supplier?.sheets.map(({ name }) => name) ?? [];
  if (names.length <= 1 && !mapping?.sheetMissing && sheetChoice === undefined) return null;
  const selected = sheetChoice ?? supplier?.sheets[mapping?.sheetIndex ?? 0]?.name;
  return (
    <label className="price-sheet">{label}
      <select aria-label={label} value={mapping?.sheetMissing ? '' : selected ?? ''} onChange={(event) => onChange(event.currentTarget.value)}>
        {mapping?.sheetMissing ? <option value="" disabled>Choose replacement worksheet</option> : null}
        {names.map((name) => <option key={name} value={name}>{name}</option>)}
      </select>
    </label>
  );
}

export function SupplierFileDetails({ supplier, mapping, recipe, recipeErrors, sheetChoice, file, label, multiple,
  position, last, reviewReady, busy, onLabel, onMove, onRemove, onRecipeReset }: {
  supplier?: SupplierMeta;
  mapping?: PriceMapping;
  recipe?: RecipeLoad['recipe'];
  recipeErrors?: RecipeLoad['recipeErrors'];
  sheetChoice?: string;
  file?: LocalFile;
  label?: string;
  multiple: boolean;
  position: number;
  last: boolean;
  reviewReady: boolean;
  busy: boolean;
  onLabel: (label: string) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  onRecipeReset: () => void;
}) {
  const selected = sheetChoice ?? supplier?.sheets[mapping?.sheetIndex ?? 0]?.name;
  const sheet = supplier?.sheets.find(({ name }) => name === selected);
  return (
    <>
      {sheet ? <p className="price-source-count field-help">{sheet.rowCount.toLocaleString('en-US')} {sheet.rowCount === 1 ? 'row' : 'rows'} in selected sheet</p> : null}
      {file && (multiple || label !== undefined) ? (
        <label className="price-supplier-label">Supplier sheet label{multiple ? ' ' + position : ''}
          <input type="text" value={label ?? file.file.name.slice(0, 120)} maxLength={120} onChange={(event) => onLabel(event.currentTarget.value)} />
        </label>
      ) : null}
      {multiple ? (
        <div className="price-supplier-actions">
          <button type="button" className="text-button" aria-label={'Move supplier sheet ' + position + ' up'}
            disabled={position === 1} onClick={() => onMove(-1)}>Move up</button>
          <button type="button" className="text-button" aria-label={'Move supplier sheet ' + position + ' down'}
            disabled={last} onClick={() => onMove(1)}>Move down</button>
          <button type="button" className="text-button" aria-label={'Remove supplier sheet ' + position}
            onClick={onRemove}>Remove</button>
        </div>
      ) : null}
      <PriceDiffIssues issues={supplier?.issues ?? []} title="Supplier file checks" />
      {!reviewReady && (recipe || recipeErrors?.length) ? (
        <div className="recipe-retained">
          {recipe ? <p className="field-help" role="status">Recipe loaded: {recipe.supplierLabel}. Add the price files to check the saved mapping.</p> : null}
          {recipeErrors?.map((message) => <p key={message} role="alert">{message}</p>)}
          <button type="button" className="text-button" disabled={busy} onClick={onRecipeReset}>Use manual mapping</button>
        </div>
      ) : null}
    </>
  );
}

function clearMarketConfirmations(drafts: MappingDrafts): MappingDrafts {
  return Object.fromEntries(Object.entries(drafts).map(([id, draft]) => [id, {
    ...draft, selection: { ...draft.selection, confirmed: false, sameCurrencyConfirmed: false, fxRateConfirmed: false },
  }]));
}

export function TargetPriceList({ heading, markets, market, onChange }: {
  heading: string;
  markets: readonly ShopifyMarket[];
  market?: ShopifyMarket;
  onChange: (name: string | undefined, resetDrafts: typeof clearMarketConfirmations) => void;
}) {
  const id = heading + '-target';
  const help = id + '-help';
  return (
    <div className="price-target">
      <div className="price-sheet">
        <label htmlFor={id}>Target price list</label>
        <select id={id} value={market?.name ?? ''} aria-describedby={help}
          onChange={(event) => onChange(event.currentTarget.value || undefined, clearMarketConfirmations)}>
          <option value="">Base store (Variant Price)</option>
          {markets.map(({ name, priceHeader }) => <option key={name} value={name}>{priceHeader}</option>)}
        </select>
      </div>
      <p id={help} className="field-help">
        {market ? <>Only <code>{market.priceHeader}</code>{market.compareAtHeader ? <> and <code>{market.compareAtHeader}</code></> : null} can change. Use this market’s currency and confirm your columns again.</>
          : 'Choose which Shopify price list to update.'}
      </p>
    </div>
  );
}

const BOM_FIELD = {
  title: 'Bundle BOM sheet',
  formats: 'Drop a Bundle BOM CSV or XLSX',
  label: 'Choose Bundle BOM sheet',
  accept: '.csv,.xlsx',
};

export function BomFileDetails({ file, metadata, reading, error, reviewReady, onLoad, onClear }: {
  file?: LocalFile;
  metadata?: BomMeta;
  reading: boolean;
  error: string;
  reviewReady: boolean;
  onLoad: (file: LocalFile | undefined, error?: string) => void;
  onClear: () => void;
}) {
  return (
    <>
      <p className="field-help">Required columns are Bundle SKU, Component SKU, and Quantity. Assembly Cost is optional. XLSX needs one visible worksheet.</p>
      <PriceFileInput side="bom" field={BOM_FIELD} showTitle={false} file={file}
        message={{ reading, error }} onLoad={(choices) => {
          if (!choices.length) return;
          const [file] = choices;
          if (choices.length !== 1 || !/\.(csv|xlsx)$/i.test(file.name)) {
            onLoad(undefined, 'Choose one Bundle BOM file with a .csv or .xlsx extension.');
            return;
          }
          onLoad({ file, synthetic: false });
        }} onClear={onClear} clearLabel="Remove Bundle BOM sheet">
        {metadata ? <p className="field-help">
          {metadata.worksheet ? <>Worksheet <strong>{metadata.worksheet}</strong> · </> : null}
          {metadata.rowCount.toLocaleString('en-US')} {metadata.rowCount === 1 ? 'BOM row' : 'BOM rows'}
        </p> : null}
        {!reviewReady ? <PriceDiffIssues issues={metadata?.issues ?? []} title="Bundle BOM file checks" /> : null}
        {error ? <button className="text-button" type="button" onClick={onClear}>Clear BOM selection</button> : null}
      </PriceFileInput>
    </>
  );
}
