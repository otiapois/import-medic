import type { ReactNode } from 'react';

export function MoreToolsGroup({
  label,
  summaryHint,
  testId,
  children,
}: {
  label: string;
  summaryHint?: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <details className="more-tools-group" data-testid={testId}>
      <summary className="more-tools-summary">
        <span className="more-tools-title">{label}</span>
        {summaryHint ? <span className="more-tools-hint">{summaryHint}</span> : null}
      </summary>
      <div className="more-tools-body">{children}</div>
    </details>
  );
}
