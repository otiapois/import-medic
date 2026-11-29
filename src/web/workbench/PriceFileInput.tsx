import { lazy, Suspense, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';

const PriceFileFeedback = lazy(() => import('./PriceFileDetails').then(({ PriceFileFeedback }) => ({ default: PriceFileFeedback })));
const idleFileFeedback = <p className="sr-only" role="status" />;

export function PriceFileInput({ side, field, inputTestId, showTitle = true, position, file, message, onLoad, onClear, clearLabel, worksheet, children }: {
  side: string;
  field: { title: string; formats: string; label: string; accept: string };
  inputTestId?: string;
  showTitle?: boolean;
  position?: number;
  file?: { file: File; synthetic?: boolean };
  message: { reading?: boolean; error?: string };
  onLoad: (files: FileList) => void;
  onClear?: () => void;
  clearLabel?: string;
  worksheet?: ReactNode;
  children?: ReactNode;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const suffix = position && position > 1 ? ` ${position}` : '';
  return (
    <div className="price-file">
      {showTitle ? <h3>{field.title}{position ? ` ${position}` : ''}</h3> : null}
      <div
        className="drop-zone"
        data-testid={`price-${side}-dropzone${position && position > 1 ? `-${position}` : ''}`}
        data-dragging={dragging}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
        }}
        onDrop={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          setDragging(false);
          onLoad(event.dataTransfer.files);
        }}
      >
        <p id={`${id}-formats`}>{field.formats}</p>
        <div className="file-picker">
          <input
            className="sr-only"
            id={id}
            ref={input}
            type="file"
            data-testid={inputTestId}
            accept={field.accept}
            aria-describedby={`${id}-formats`}
            onChange={(event) => {
              const target = event.currentTarget;
              if (target.files) onLoad(target.files);
              target.value = '';
            }}
          />
          <label className="button button-secondary" htmlFor={id}>{field.label}{suffix}</label>
        </div>
      </div>
      {file || message.reading || message.error ? (
        <Suspense fallback={idleFileFeedback}>
          <PriceFileFeedback file={file} title={field.title} side={side} clearLabel={clearLabel} worksheet={worksheet} message={message}
            onClear={onClear ? () => { onClear(); input.current?.focus(); } : undefined} />
        </Suspense>
      ) : idleFileFeedback}
      {children}
    </div>
  );
}
