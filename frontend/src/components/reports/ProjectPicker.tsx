import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { FolderOpen, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AuditProject, ProjectStatus, ReportStage } from '../../types/index.js';

const STATUS_LABEL: Record<ProjectStatus, string> = {
  PLANIFICACION: 'Planificación',
  EN_PROGRESO: 'En progreso',
  EN_REVISION: 'En revisión',
  APROBADO: 'Aprobado',
  CERRADO: 'Cerrado',
};

const STATUS_CSS: Record<ProjectStatus, { bg: string; color: string }> = {
  PLANIFICACION: { bg: 'rgb(100 116 139 / 0.12)', color: 'var(--color-status-slate)' },
  EN_PROGRESO: { bg: 'rgb(59 130 246 / 0.12)', color: 'var(--color-status-blue)' },
  EN_REVISION: { bg: 'rgb(245 158 11 / 0.12)', color: 'var(--color-status-yellow)' },
  APROBADO: { bg: 'rgb(16 185 129 / 0.12)', color: 'var(--color-status-green)' },
  CERRADO: { bg: 'rgb(100 116 139 / 0.12)', color: 'var(--color-status-slate)' },
};

const STAGE_LABEL: Record<ReportStage, string> = {
  PENDIENTE: 'Pendiente',
  EVALUACION_COMPLETA: 'Evaluación completa',
  INFORME_BORRADOR: 'Borrador',
  INFORME_REVISADO: 'Revisado',
  INFORME_FINAL: 'Informe final',
  ENTREGADO: 'Entregado',
};

interface Props {
  projects: AuditProject[];
  loading: boolean;
  error: string | null;
  selectedId: string;
  onSelect: (project: AuditProject) => void;
  /** Paginación por cursor: hay más proyectos en el servidor. */
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

/** Panel izquierdo del Centro de Reportes: búsqueda + cards de proyecto. */
export function ProjectPicker({
  projects,
  loading,
  error,
  selectedId,
  onSelect,
  hasMore,
  loadingMore,
  onLoadMore,
}: Props) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | ''>('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) || (p.client?.businessName ?? '').toLowerCase().includes(q)
      );
    });
  }, [projects, query, statusFilter]);

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 pb-3">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--ds-fg-subtle)]" />
          <input
            aria-label="Buscar proyecto o cliente"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar proyecto o cliente…"
            className="w-full rounded-lg border bg-card py-2 pl-8 pr-3 text-[12.5px] text-[var(--ds-fg)] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
            style={{ borderColor: 'var(--ds-border)' }}
          />
        </div>
        <select
          aria-label="Filtrar proyectos por estado"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as ProjectStatus | '')}
          className="w-full rounded-lg border bg-card px-2.5 py-1.5 text-[12px] text-[var(--ds-fg-muted)] outline-none"
          style={{ borderColor: 'var(--ds-border)' }}
        >
          <option value="">Todos los estados</option>
          {(Object.keys(STATUS_LABEL) as ProjectStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
        {loading ? (
          <div className="flex justify-center py-8">
            <LoadingSpinner size="sm" />
          </div>
        ) : error ? (
          <ErrorMessage message={error} />
        ) : filtered.length === 0 ? (
          <div className="py-8 text-center">
            <FolderOpen className="mx-auto mb-2 size-6 text-[var(--ds-fg-subtle)]" />
            <p className="text-[12px] text-[var(--ds-fg-muted)]">Sin proyectos que coincidan.</p>
          </div>
        ) : (
          filtered.map((p) => {
            const selected = p.id === selectedId;
            const css = STATUS_CSS[p.status];
            return (
              <button
                type="button"
                key={p.id}
                aria-pressed={selected}
                onClick={() => onSelect(p)}
                className="w-full rounded-xl border p-3 text-left transition-all"
                style={{
                  borderColor: selected ? 'var(--ds-primary)' : 'var(--ds-border)',
                  background: selected ? 'rgb(27 58 92 / 0.06)' : 'var(--ds-bg, transparent)',
                  boxShadow: selected ? '0 0 0 1px var(--ds-primary)' : undefined,
                }}
              >
                <div className="text-[11.5px] font-medium text-[var(--ds-fg-muted)]">
                  {p.client?.businessName ?? '—'}
                </div>
                <div
                  className="mt-0.5 line-clamp-2 text-[13px] font-semibold leading-snug"
                  style={{ color: selected ? 'var(--ds-primary)' : 'var(--ds-fg)' }}
                >
                  {p.name}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span
                    className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                    style={{ background: css.bg, color: css.color }}
                  >
                    {STATUS_LABEL[p.status]}
                  </span>
                  {p.reportStage && (
                    <span
                      className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                      style={{ background: 'rgb(232 168 56 / 0.14)', color: '#1B3A5C' }}
                    >
                      {STAGE_LABEL[p.reportStage]}
                    </span>
                  )}
                </div>
              </button>
            );
          })
        )}
        {!loading && !error && hasMore && onLoadMore && (
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="w-full rounded-lg border py-2 text-[12px] font-medium text-[var(--ds-primary)] hover:bg-[var(--ds-hover)] disabled:opacity-50"
            style={{ borderColor: 'var(--ds-border)' }}
          >
            {loadingMore ? 'Cargando…' : `Cargar más proyectos (${projects.length} cargados)`}
          </button>
        )}
      </div>
    </div>
  );
}
