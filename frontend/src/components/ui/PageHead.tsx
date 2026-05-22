import type { ReactNode } from 'react';

interface PageHeadProps {
  title: string;
  sub?: ReactNode;
  actions?: ReactNode;
}

export function PageHead({ title, sub, actions }: PageHeadProps) {
  return (
    <div className="mb-6 flex items-start justify-between gap-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--ds-fg)]">
          {title}
        </h1>
        {sub && (
          <p className="mt-1 text-[13px] text-[var(--ds-fg-muted)]">{sub}</p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      )}
    </div>
  );
}
