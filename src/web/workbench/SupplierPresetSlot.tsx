import { useEffect, useRef, useState } from 'react';
import {
  applySupplierPreset, createSupplierPreset, deserializeSupplierPreset, maxSupplierPresetBytes, serializeSupplierPreset,
} from '../../core/supplier/preset-codec';
import type { SupplierMapperColumn, SupplierMapperInput } from '../../core/supplier-mapper/engine';
import { readSupplierMapperSource } from '../../core/supplier-mapper/source';
import { useUiLocale } from '../i18n/useUiLocale';
import { downloadFile } from './downloadFile';
import { PresetChangeError, useSupplierPresets } from './useSupplierPresets';
import type { SupplierPreset } from './useSupplierPresets';

interface Props {
  source?: SupplierMapperInput['source'];
  target: SupplierMapperInput['target'];
  pricing: SupplierMapperInput['pricing'];
  columns?: readonly SupplierMapperColumn[];
  onApply: (preset: ReturnType<typeof applySupplierPreset>) => void;
}

export default function SupplierPresetSlot({ source, target, pricing, columns, onApply }: Props) {
  const { t } = useUiLocale();
  const { presets, error: storageError, update } = useSupplierPresets();
  const importRevision = useRef(0);
  const [selectedName, setSelectedName] = useState('');
  const [name, setName] = useState('');
  const [importCandidate, setImportCandidate] = useState<SupplierPreset>();
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const selected = presets.find(preset => preset.name === selectedName);

  useEffect(() => () => { importRevision.current += 1; }, []);

  function act(action: () => string) {
    try {
      setFeedback({ error: false, text: action() });
    } catch (cause) {
      setFeedback({ error: true, text: cause instanceof Error ? cause.message : t('The preset action could not finish.') });
    }
  }

  function store(preset: SupplierPreset, replace: boolean) {
    update(current => {
      const exists = current.some(item => item.name === preset.name);
      if (replace && !exists) throw new PresetChangeError(t('The saved preset is no longer available.'));
      if (!replace && exists) throw new PresetChangeError(t('That preset name is already saved. Select it and choose Replace preset.'));
      return replace ? current.map(item => item.name === preset.name ? preset : item) : [...current, preset];
    });
    setSelectedName(preset.name);
    setImportCandidate(undefined);
  }

  async function importFile(file: File) {
    const revision = ++importRevision.current;
    setImportCandidate(undefined);
    try {
      if (file.size > maxSupplierPresetBytes) throw new Error(t('Use a preset JSON file of at most 512,000 bytes.'));
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (revision !== importRevision.current) return;
      const preset = deserializeSupplierPreset(bytes);
      try {
        store(preset, false);
        setFeedback({ error: false, text: t('Preset JSON imported. Select Apply preset to use it.') });
      } catch (cause) {
        if (!(cause instanceof PresetChangeError)) throw cause;
        setImportCandidate(preset);
        setFeedback({ error: false, text: t('A saved preset has this name. Confirm replacement to import this JSON.') });
      }
    } catch (cause) {
      if (revision === importRevision.current) {
        setFeedback({ error: true, text: cause instanceof Error ? cause.message : t('The preset JSON could not be read.') });
      }
    }
  }

  return (
    <fieldset className="repair-options a8-preset-panel" data-testid="supplier-preset-slot">
      <legend>{t('Saved presets')}</legend>
      <p className="a8-preset-note">{t('Presets store header mappings, target, FX, and rounding on this browser (localStorage only · zero row data or PII).')}</p>

      {presets.length > 0 && (
        <div className="a8-preset-chips" role="group" aria-label={t('Quick select saved preset')}>
          {presets.map(preset => (
            <button
              key={preset.name}
              type="button"
              className="a8-preset-chip"
              aria-pressed={selected?.name === preset.name}
              onClick={() => {
                setSelectedName(preset.name);
                setFeedback(undefined);
              }}
            >
              {preset.name}
            </button>
          ))}
        </div>
      )}

      <div className="a8-preset-grid">
        <div className="a8-preset-box">
          <label>{t('Preset name')} <input type="text" maxLength={80} value={name} onChange={event => setName(event.currentTarget.value)} /></label>
          <div className="a8-preset-actions">
            <button type="button" className="button button-primary" disabled={!columns || !name.trim()}
              onClick={() => act(() => {
                if (!columns) return '';
                store(createSupplierPreset(name, target, pricing, columns), false);
                setName('');
                return t('Preset saved on this browser.');
              })}>{t('Save new preset')}</button>
          </div>
          {!columns && <p className="a8-preset-hint">{t('Build a ready supplier CSV before saving or replacing a preset.')}</p>}
        </div>

        <div className="a8-preset-box">
          <label>
            {t('Saved supplier preset')}
            <select value={selected?.name ?? ''} onChange={event => {
              setSelectedName(event.currentTarget.value);
              setFeedback(undefined);
            }}>
              <option value="">{t('Choose a saved preset')}</option>
              {presets.map(preset => <option key={preset.name} value={preset.name}>{preset.name}</option>)}
            </select>
          </label>
          <div className="a8-preset-actions">
            <button type="button" className="button button-primary" disabled={!selected || !source}
              onClick={() => act(() => {
                if (!selected || !source) return '';
                const { headers } = readSupplierMapperSource(source, () => {});
                onApply(applySupplierPreset(selected, headers));
                setImportCandidate(undefined);
                return t('Preset applied. Review the current supplier CSV results.');
              })}>{t('Apply preset')}</button>
            <button type="button" className="button button-secondary" disabled={!selected || !columns}
              onClick={() => act(() => {
                if (!selected || !columns) return '';
                store(createSupplierPreset(selected.name, target, pricing, columns), true);
                return t('Saved preset replaced.');
              })}>{t('Replace preset')}</button>
            <button type="button" className="button button-secondary" disabled={!selected}
              onClick={() => act(() => {
                if (!selected) return '';
                update(current => current.filter(preset => preset.name !== selected.name));
                setSelectedName('');
                setImportCandidate(undefined);
                return t('Saved preset deleted.');
              })}>{t('Delete preset')}</button>
            <button type="button" className="button button-secondary" disabled={!selected}
              onClick={() => act(() => {
                if (!selected) return '';
                downloadFile('supplier-preset.json', serializeSupplierPreset(selected), 'application/json;charset=utf-8');
                return t('Preset JSON downloaded.');
              })}>{t('Export preset JSON')}</button>
          </div>
        </div>
      </div>

      <div className="a8-preset-box">
        <label>{t('Import preset JSON')} <input type="file" accept=".json,application/json" onChange={event => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          input.value = '';
          if (file) void importFile(file);
        }} /></label>
        {importCandidate && (
          <div className="a8-preset-actions">
            <button type="button" className="button button-primary" onClick={() => act(() => {
              store(importCandidate, true);
              return t('Saved preset replaced with imported JSON.');
            })}>{t('Replace saved preset with imported JSON')}</button>
          </div>
        )}
      </div>

      {storageError && <p className="a8-preset-status" data-error="true" role="alert">{storageError}</p>}
      {feedback && <p className="result-filename a8-preset-status" data-error={feedback.error} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    </fieldset>
  );
}
