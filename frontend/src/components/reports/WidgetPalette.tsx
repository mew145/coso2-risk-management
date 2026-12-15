import { Plus } from 'lucide-react';
import type { MetricCatalogItem } from '../../types/index.js';

export function WidgetPalette({
  metrics,
  onAdd,
}: {
  metrics: MetricCatalogItem[];
  onAdd: (m: MetricCatalogItem) => void;
}) {
  const groups = metrics.reduce<Record<string, MetricCatalogItem[]>>((acc, m) => {
    const list = acc[m.group] ?? [];
    list.push(m);
    acc[m.group] = list;
    return acc;
  }, {});

  return (
    <div
      className="rounded-xl border"
      style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
    >
      <div className="border-b px-4 py-3" style={{ borderColor: 'var(--ds-border)' }}>
        <span className="text-[13px] font-semibold text-[var(--ds-fg)]">Indicadores</span>
        <p className="text-[11px] text-[var(--ds-fg-muted)]">Clic para agregar al reporte</p>
      </div>
      <div className="max-h-[60vh] overflow-y-auto p-2">
        {Object.entries(groups).map(([group, items]) => (
          <div key={group} className="mb-2">
            <div className="px-2 pb-1 pt-2 text-[10.5px] font-medium uppercase tracking-wide text-[var(--ds-fg-subtle)]">
              {group}
            </div>
            {items.map((m) => (
              <button
                type="button"
                key={m.key}
                onClick={() => onAdd(m)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-[var(--ds-fg-muted)] transition-colors hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)]"
              >
                <span className="min-w-0 truncate">{m.label}</span>
                <span className="flex shrink-0 items-center gap-1 text-[10px] text-[var(--ds-fg-subtle)]">
                  {m.scope === 'PORTFOLIO' ? 'Port.' : m.scope === 'CLIENT' ? 'Cliente' : ''}
                  <Plus className="size-3.5" />
                </span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
