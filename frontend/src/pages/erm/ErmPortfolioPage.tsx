import { ErmPortfolioPanel } from '@components/erm/ErmPortfolioPanel';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { PageHead } from '@components/ui/PageHead';
import { useCursorList } from '@hooks/useCursorList';
import { ShieldCheck } from 'lucide-react';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { AuditProject } from '../../types/index.js';

export default function ErmPortfolioPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  // Selector paginado por cursor: no se corta en 100 proyectos.
  const {
    items: projects,
    loading,
    error,
    hasMore,
    loadingMore,
    loadMore,
  } = useCursorList<AuditProject>('/projects', 50);

  const selectedId = searchParams.get('projectId') ?? '';

  // Preseleccionar el primer proyecto si la URL no trae uno.
  useEffect(() => {
    if (!loading && !searchParams.get('projectId') && projects[0]) {
      setSearchParams({ projectId: projects[0].id }, { replace: true });
    }
  }, [loading, projects, searchParams, setSearchParams]);

  // Si el proyecto de la URL aún no está cargado, mostrarlo igual como opción.
  const selectedMissing = !!selectedId && !projects.some((p) => p.id === selectedId);

  return (
    <div className="space-y-6">
      <PageHead
        title="Portafolio ERM"
        sub="Exposición residual vs apetito por categoría de objetivo (COSO ERM · Supervisión)"
      />

      <div
        className="rounded-xl border p-4"
        style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
      >
        <label
          htmlFor="erm-project-select"
          className="mb-1.5 block text-[12px] font-semibold uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]"
        >
          Proyecto
        </label>
        {loading ? (
          <LoadingSpinner size="sm" />
        ) : error ? (
          <p className="text-[12.5px] text-[var(--color-status-red)]">
            Error al cargar los proyectos.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <select
              id="erm-project-select"
              value={selectedId}
              onChange={(e) => setSearchParams(e.target.value ? { projectId: e.target.value } : {})}
              className="w-full max-w-xl rounded-lg border px-3 py-2 text-[13px]"
              style={{
                background: 'var(--ds-bg)',
                borderColor: 'var(--ds-border)',
                color: 'var(--ds-fg)',
              }}
            >
              <option value="">— Seleccione un proyecto —</option>
              {selectedMissing && <option value={selectedId}>Proyecto seleccionado</option>}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.client?.businessName ? `${p.client.businessName} · ` : ''}
                  {p.name}
                </option>
              ))}
            </select>
            {hasMore && (
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="rounded-lg border px-3 py-2 text-[12px] font-medium text-[var(--ds-primary)] hover:bg-[var(--ds-hover)] disabled:opacity-50"
                style={{ borderColor: 'var(--ds-border)' }}
              >
                {loadingMore ? 'Cargando…' : `Cargar más (${projects.length} cargados)`}
              </button>
            )}
          </div>
        )}
      </div>

      {selectedId ? (
        <ErmPortfolioPanel projectId={selectedId} />
      ) : (
        <div className="flex flex-col items-center gap-3 py-16 text-[var(--ds-fg-muted)]">
          <ShieldCheck className="size-10 opacity-30" />
          <p className="text-[13px]">Selecciona un proyecto para ver el portafolio ERM.</p>
        </div>
      )}
    </div>
  );
}
