import type { AuditLog } from '../../types/index.js';
import { ACTION_DOT, ACTION_LABELS } from './auditMeta';

function dayKey(iso: string): string {
  return new Date(iso).toLocaleDateString('es-BO', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function AuditTimeline({
  items,
  onSelect,
}: {
  items: AuditLog[];
  onSelect: (log: AuditLog) => void;
}) {
  const groups: Array<{ day: string; rows: AuditLog[] }> = [];
  for (const it of items) {
    const k = dayKey(it.createdAt);
    const last = groups[groups.length - 1];
    if (last && last.day === k) last.rows.push(it);
    else groups.push({ day: k, rows: [it] });
  }

  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <div key={g.day}>
          <div className="sticky top-0 z-10 mb-2 bg-[var(--ds-bg)] py-1 text-[11.5px] font-semibold capitalize text-[var(--ds-fg-muted)]">
            {g.day}
          </div>
          <ol
            className="relative ml-2 space-y-1 border-l pl-5"
            style={{ borderColor: 'var(--ds-border)' }}
          >
            {g.rows.map((log) => (
              <li key={log.id}>
                <button
                  type="button"
                  onClick={() => onSelect(log)}
                  className="group relative -ml-[26px] flex w-full items-center gap-3 rounded-lg py-1.5 pl-[26px] pr-2 text-left transition-colors hover:bg-[var(--ds-hover)]"
                >
                  <span
                    className="absolute left-[18px] size-2.5 rounded-full ring-2 ring-[var(--ds-bg)]"
                    style={{ background: ACTION_DOT[log.action] }}
                  />
                  <span className="w-12 shrink-0 font-mono text-[11px] text-[var(--ds-fg-subtle)]">
                    {new Date(log.createdAt).toLocaleTimeString('es-BO', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <span className="text-[12.5px] text-[var(--ds-fg)]">
                    <span className="font-medium">
                      {log.actorName ?? log.user?.fullName ?? 'Sistema'}
                    </span>
                    <span className="text-[var(--ds-fg-muted)]">
                      {' '}
                      · {ACTION_LABELS[log.action].toLowerCase()} ·{' '}
                    </span>
                    <span className="font-medium">{log.entityType}</span>
                    {log.reason && (
                      <span className="text-[var(--ds-fg-subtle)]">
                        {' '}
                        — “{log.reason.slice(0, 50)}”
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}
