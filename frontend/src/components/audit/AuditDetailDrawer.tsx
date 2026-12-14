import { cn } from '@lib/utils';
import { Copy, History, X } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { AuditLog } from '../../types/index.js';
import { ACTION_BADGE, ACTION_LABELS } from './auditMeta';
import { JsonDiff } from './JsonDiff';

function Field({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[10.5px] font-medium uppercase tracking-wide text-[var(--ds-fg-subtle)]">
        {label}
      </span>
      <span
        className={cn(
          'text-[12.5px] text-[var(--ds-fg)] break-all',
          mono && 'font-mono text-[11.5px]',
        )}
      >
        {value}
      </span>
    </div>
  );
}

export function AuditDetailDrawer({
  log,
  onClose,
  onEntityHistory,
}: {
  log: AuditLog | null;
  onClose: () => void;
  onEntityHistory: (entityType: string, entityId: string) => void;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  if (!log) return null;

  const copy = (t: string) => navigator.clipboard.writeText(t).catch(() => {});

  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: Backdrop de modal: el clic fuera es atajo de mouse; el cierre por teclado está en los botones Cancelar/Cerrar del diálogo
    // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop de modal: el clic fuera es atajo de mouse; el cierre por teclado está en los botones Cancelar/Cerrar del diálogo
    <div
      className="fixed inset-0 z-[60] flex justify-end bg-black/40"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Detalle del registro de auditoría"
        className="flex h-full w-full max-w-[520px] flex-col bg-card shadow-2xl"
        style={{ borderLeft: '1px solid var(--ds-border)' }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-5 py-4"
          style={{ borderColor: 'var(--ds-border)' }}
        >
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'rounded-full px-2.5 py-1 text-[11.5px] font-semibold',
                ACTION_BADGE[log.action],
              )}
            >
              {ACTION_LABELS[log.action]}
            </span>
            <span className="text-[13px] font-semibold text-[var(--ds-fg)]">{log.entityType}</span>
            {log.seq && (
              <span className="rounded bg-[var(--ds-bg-sunken)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--ds-fg-muted)]">
                #{log.seq}
              </span>
            )}
          </div>
          <button
            type="button"
            aria-label="Cerrar detalle"
            onClick={onClose}
            className="text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Contexto */}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Fecha" value={new Date(log.createdAt).toLocaleString('es-BO')} />
            <Field label="Actor" value={log.actorName ?? log.user?.fullName ?? '—'} />
            <Field label="Email" value={log.actorEmail ?? log.user?.email ?? '—'} />
            <Field label="Rol" value={log.actorRole ?? '—'} />
            <Field label="IP" value={log.ipAddress ?? '—'} mono />
            <Field
              label="Sesión"
              value={log.sessionId ? `${log.sessionId.slice(0, 8)}…` : '—'}
              mono
            />
            <Field
              label="Request ID"
              value={log.requestId ? `${log.requestId.slice(0, 8)}…` : '—'}
              mono
            />
            <Field label="Entity ID" value={`${log.entityId.slice(0, 14)}…`} mono />
          </div>
          {log.userAgent && <Field label="Navegador" value={log.userAgent} />}
          {log.reason && (
            <div className="rounded-lg border border-[#E8A838]/40 bg-[#E8A838]/10 p-3">
              <span className="text-[10.5px] font-medium uppercase tracking-wide text-[#B45309]">
                Motivo / Justificación
              </span>
              <p className="mt-0.5 text-[13px] text-[var(--ds-fg)]">{log.reason}</p>
            </div>
          )}

          {/* Integridad */}
          {log.hash && (
            <div className="rounded-lg border p-3" style={{ borderColor: 'var(--ds-border)' }}>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ds-fg-muted)]">
                  Cadena de integridad
                </span>
                <button
                  type="button"
                  onClick={() => copy(log.hash!)}
                  className="flex items-center gap-1 text-[11px] text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]"
                >
                  <Copy className="size-3" /> Copiar hash
                </button>
              </div>
              <Field label="Hash" value={`${log.hash.slice(0, 32)}…`} mono />
              <div className="mt-1.5">
                <Field
                  label="Prev"
                  value={log.prevHash ? `${log.prevHash.slice(0, 32)}…` : '—'}
                  mono
                />
              </div>
            </div>
          )}

          {/* Diff */}
          <div>
            <h4 className="mb-2 text-[12px] font-semibold text-[var(--ds-fg)]">Cambios</h4>
            <JsonDiff previous={log.previousValues} next={log.newValues} />
          </div>

          <button
            type="button"
            onClick={() => onEntityHistory(log.entityType, log.entityId)}
            className="flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-[13px] font-medium text-[#1B3A5C] hover:bg-[#1B3A5C]/5 dark:text-[#E8A838]"
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <History className="size-4" /> Ver historial completo de este registro
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
