import { useEffect, useRef, useState } from 'react';
import type { UiMessage } from '../i18n/en';

type FileSource = { filename: string; bytes: Uint8Array };

export function useAuditFile<T>(prepare: (source: FileSource) => T, extension: RegExp, maxBytes: number, extensionError: UiMessage) {
  const [source, setSource] = useState<T>();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<UiMessage>();
  const revision = useRef(0);

  useEffect(() => () => { revision.current += 1; }, []);

  function set(next?: T) {
    revision.current += 1;
    setReading(false);
    setError(undefined);
    setSource(next);
  }

  async function read(file: File) {
    set();
    const request = revision.current;
    if (!extension.test(file.name)) {
      setError(extensionError);
      return;
    }
    if (file.size > maxBytes) {
      setError('Choose a file of at most 16 MiB.');
      return;
    }
    setReading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (request === revision.current) setSource(prepare({ filename: file.name, bytes }));
    } catch {
      if (request === revision.current) setError('The source file could not be read.');
    } finally {
      if (request === revision.current) setReading(false);
    }
  }

  return { source, reading, error, read, set };
}
