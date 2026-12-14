import { cn } from '@lib/utils';
import { Search } from 'lucide-react';
import type { ReactNode } from 'react';

interface Chip {
  label: string;
  value: string;
  count?: number;
}

interface FilterBarProps {
  search?: string;
  onSearch?: (v: string) => void;
  placeholder?: string;
  chips?: Chip[];
  activeChip?: string;
  onChip?: (v: string) => void;
  actions?: ReactNode;
}

export function FilterBar({
  search,
  onSearch,
  placeholder = 'Buscar…',
  chips,
  activeChip,
  onChip,
  actions,
}: FilterBarProps) {
  return (
    <div
      className="mb-4 flex flex-wrap items-center gap-2.5 rounded-xl border bg-card px-3 py-2.5"
      style={{ borderColor: 'var(--ds-border)' }}
    >
      {onSearch !== undefined && (
        <div className="relative min-w-[240px] flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--ds-fg-subtle)]" />
          <input
            value={search ?? ''}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={placeholder}
            className="w-full rounded-lg border bg-[var(--ds-bg-sunken)] py-1.5 pl-8 pr-3 text-[13px] text-[var(--ds-fg)] outline-none focus:border-[var(--ds-primary)] focus:ring-2 focus:ring-[var(--ds-ring)]"
            style={{ borderColor: 'var(--ds-border)', height: '32px' }}
          />
        </div>
      )}

      {chips?.map((chip) => (
        <button
          type="button"
          key={chip.value}
          onClick={() => onChip?.(chip.value)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors',
            activeChip === chip.value
              ? 'border-transparent bg-primary text-primary-foreground'
              : 'border-[var(--ds-border)] bg-[var(--ds-bg-sunken)] text-[var(--ds-fg-muted)] hover:border-[var(--ds-border-strong)] hover:text-[var(--ds-fg)]',
          )}
        >
          {chip.label}
          {chip.count !== undefined && (
            <span className="font-mono text-[11px] opacity-75">{chip.count}</span>
          )}
        </button>
      ))}

      {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
    </div>
  );
}
