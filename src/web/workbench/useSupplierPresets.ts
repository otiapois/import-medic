import { useEffect, useState } from 'react';
import { deserializeSupplierPreset, serializeSupplierPreset } from '../../core/supplier/preset-codec';

export type SupplierPreset = ReturnType<typeof deserializeSupplierPreset>;
const key = 'importmedic-supplier-presets-v1';

function readPresets(): SupplierPreset[] {
  const stored = window.localStorage.getItem(key);
  if (stored === null) return [];
  const entries: unknown = JSON.parse(stored);
  if (!Array.isArray(entries) || entries.some(entry => typeof entry !== 'string')) {
    throw new Error('Invalid saved preset list.');
  }
  const presets = entries.map(entry => deserializeSupplierPreset(entry));
  if (new Set(presets.map(preset => preset.name)).size !== presets.length) throw new Error('Duplicate preset names.');
  return presets;
}

interface Snapshot {
  presets: readonly SupplierPreset[];
  error?: string;
}

function readSnapshot(): Snapshot {
  try {
    return { presets: readPresets() };
  } catch {
    return { presets: [], error: 'Saved presets are unavailable in this browser.' };
  }
}

export function useSupplierPresets() {
  const [snapshot, setSnapshot] = useState(readSnapshot);
  useEffect(() => {
    function refresh(event: StorageEvent) {
      if (event.key === key || event.key === null) setSnapshot(readSnapshot());
    }
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);

  function update(change: (current: readonly SupplierPreset[]) => readonly SupplierPreset[]) {
    try {
      const current = readPresets();
      const presets = change(current);
      window.localStorage.setItem(key, JSON.stringify(presets.map(serializeSupplierPreset)));
      setSnapshot({ presets });
    } catch (cause) {
      if (cause instanceof PresetChangeError) throw cause;
      throw new Error('The browser could not save the preset change.');
    }
  }

  return { ...snapshot, update };
}

export class PresetChangeError extends Error {}
