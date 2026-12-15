import { cn } from '@lib/utils';
import type { ReactNode } from 'react';

interface KpiCardProps {
  label: string;
  value: ReactNode;
  delta?: ReactNode;
  sub?: ReactNode;
  footer?: ReactNode;
  valueColor?: string;
  className?: string;
}

export function KpiCard({ label, value, delta, sub, footer, valueColor, className }: KpiCardProps) {
  return (
    <div
      className={cn(
        'rounded-[var(--ds-radius-card,14px)] border bg-card p-4 flex flex-col gap-1.5',
        className,
      )}
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      <div className="text-[11.5px] font-medium uppercase tracking-[0.03em] text-[var(--ds-fg-muted)]">
        {label}
      </div>
      <div
        className="text-[28px] font-semibold tracking-[-0.025em] leading-none tabular-nums"
        style={{ color: valueColor ?? 'var(--ds-fg)' }}
      >
        {value}
      </div>
      {delta && <div className="text-[11.5px] text-[var(--ds-fg-muted)]">{delta}</div>}
      {sub && <div className="text-[11px] text-[var(--ds-fg-subtle)]">{sub}</div>}
      {footer && <div className="mt-1">{footer}</div>}
    </div>
  );
}
