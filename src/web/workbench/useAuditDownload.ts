import { useEffect, useRef, useState } from 'react';
import { downloadFile } from './downloadFile';

export function useAuditDownload() {
  const [error, setError] = useState(false);
  const revision = useRef(0);
  useEffect(() => () => { revision.current += 1; }, []);

  function reset() {
    revision.current += 1;
    setError(false);
  }

  async function download(filename: string, report: () => Promise<string>) {
    reset();
    const request = revision.current;
    try {
      const contents = await report();
      if (request === revision.current) downloadFile(filename, contents, 'application/json;charset=utf-8');
    } catch {
      if (request === revision.current) setError(true);
    }
  }

  return { error, reset, download };
}
