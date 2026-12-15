import { useMemo } from 'react';

/** Aplana un objeto a pares path→valor (paths "a.b.c"). */
function flatten(
  obj: unknown,
  prefix = '',
  out: Record<string, unknown> = {},
): Record<string, unknown> {
  if (obj === null || obj === undefined) return out;
  if (typeof obj !== 'object') {
    out[prefix || '(valor)'] = obj;
    return out;
  }
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => {
      flatten(v, prefix ? `${prefix}[${i}]` : `[${i}]`, out);
    });
    return out;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') flatten(v, path, out);
    else out[path] = v;
  }
  return out;
}

function fmt(v: unknown): string {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'string') return v;
  return JSON.stringify(v);
}

type Kind = 'added' | 'removed' | 'changed' | 'unchanged';

interface Row {
  path: string;
  kind: Kind;
  prev: unknown;
  next: unknown;
}

const KIND_STYLE: Record<Kind, { bg: string; label: string; color: string }> = {
  added: { bg: 'rgb(16 185 129 / 0.10)', label: '＋', color: 'var(--color-status-green)' },
  removed: { bg: 'rgb(239 68 68 / 0.10)', label: '－', color: 'var(--color-status-red)' },
  changed: { bg: 'rgb(232 168 56 / 0.12)', label: '≠', color: '#B45309' },
  unchanged: { bg: 'transparent', label: '', color: 'var(--ds-fg-muted)' },
};

/**
 * Diff por campo entre `previous` y `next` (valores del AuditLog).
 * Muestra cada path con su valor anterior y nuevo, color-coded. Sin dependencias.
 */
export function JsonDiff({ previous, next }: { previous: unknown; next: unknown }) {
  const rows = useMemo<Row[]>(() => {
    const a = flatten(previous);
    const b = flatten(next);
    const paths = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).sort();
    return paths
      .map((path) => {
        const inA = path in a;
        const inB = path in b;
        const prev = a[path];
        const nxt = b[path];
        let kind: Kind = 'unchanged';
        if (inA && !inB) kind = 'removed';
        else if (!inA && inB) kind = 'added';
        else if (JSON.stringify(prev) !== JSON.stringify(nxt)) kind = 'changed';
        return { path, kind, prev, next: nxt };
      })
      .filter((r) => r.kind !== 'unchanged' || (previous && next));
  }, [previous, next]);

  if (rows.length === 0) {
    return <p className="text-[12.5px] text-[var(--ds-fg-muted)]">Sin datos de cambio.</p>;
  }

  const onlyNew = !previous && !!next;
  const onlyPrev = !!previous && !next;

  return (
    <div className="overflow-hidden rounded-lg border" style={{ borderColor: 'var(--ds-border)' }}>
      <div
        className="grid grid-cols-[140px_1fr_1fr] border-b bg-[var(--ds-bg-sunken)] px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--ds-fg-subtle)]"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <span>Campo</span>
        <span>{onlyNew ? 'Valor' : 'Anterior'}</span>
        {!onlyNew && <span>{onlyPrev ? '' : 'Nuevo'}</span>}
      </div>
      <div
        className="max-h-[40vh] divide-y overflow-y-auto"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        {rows.map((r) => {
          const s = KIND_STYLE[r.kind];
          return (
            <div
              key={r.path}
              className="grid grid-cols-[140px_1fr_1fr] gap-2 px-3 py-1.5 text-[12px]"
              style={{ background: s.bg }}
            >
              <span className="flex items-center gap-1 truncate font-mono text-[11px] text-[var(--ds-fg)]">
                {s.label && <span style={{ color: s.color }}>{s.label}</span>}
                {r.path}
              </span>
              <span className="break-all text-[var(--ds-fg-muted)]">
                {onlyNew ? fmt(r.next) : fmt(r.prev)}
              </span>
              {!onlyNew && (
                <span
                  className="break-all"
                  style={{
                    color:
                      r.kind === 'changed' || r.kind === 'added' ? s.color : 'var(--ds-fg-muted)',
                  }}
                >
                  {onlyPrev ? '' : fmt(r.next)}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
