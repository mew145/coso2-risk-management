import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { KpiCard } from '@components/ui/KpiCard';
import { PageHead } from '@components/ui/PageHead';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@components/ui/select';
import { api } from '@lib/api';
import { AlertTriangle, ArrowRight, FolderKanban } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  ApiResponse,
  AuditProject,
  DashboardAlert,
  DashboardRadarItem,
  DashboardSummary,
  KRI,
  PaginatedResult,
} from '../../types/index.js';

/**
 * Dashboard del CONSULTOR (solo lectura, NAG 224 / ISA 230):
 * - NO consume /stats/dashboard ni dashboards globales (executive/erm-overview/maturity-trend).
 * - Solo proyectos asignados (GET /projects ya filtra por asignación en backend).
 * - Widgets por proyecto: /dashboard/:pid/{summary,radar,alerts} + KRI del proyecto.
 */

const LEVEL_ORDER = ['CRITICO', 'ALTO', 'MEDIO', 'BAJO'] as const;
const LEVEL_LABEL: Record<string, string> = {
  CRITICO: 'Crítico',
  ALTO: 'Alto',
  MEDIO: 'Medio',
  BAJO: 'Bajo',
};
const KRI_LABEL: Record<string, string> = { GREEN: 'Verde', YELLOW: 'Amarillo', RED: 'Rojo' };

function scoreColor(score: number | null): string {
  if (score == null) return '#9ca3af';
  if (score >= 0.67) return 'var(--color-status-green, #16a34a)';
  if (score >= 0.34) return '#E8A838';
  return 'var(--color-status-red, #dc2626)';
}

export function ConsultorDashboard({ firstName }: { firstName?: string }) {
  const [projects, setProjects] = useState<AuditProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [projectsError, setProjectsError] = useState<string | null>(null);

  const [projectId, setProjectId] = useState('');
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [radar, setRadar] = useState<DashboardRadarItem[]>([]);
  const [alerts, setAlerts] = useState<DashboardAlert[]>([]);
  const [kris, setKris] = useState<KRI[]>([]);
  const [loadingProject, setLoadingProject] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<ApiResponse<PaginatedResult<AuditProject>>>('/projects?limit=50')
      .then((r) => {
        const items = r.data.data?.items ?? [];
        setProjects(items);
        if (items[0]) setProjectId(items[0].id);
      })
      .catch(() => setProjectsError('No se pudieron cargar sus proyectos asignados'))
      .finally(() => setLoadingProjects(false));
  }, []);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    setLoadingProject(true);
    setProjectError(null);
    Promise.allSettled([
      api.get<ApiResponse<DashboardSummary>>(`/dashboard/${projectId}/summary`),
      api.get<ApiResponse<DashboardRadarItem[]>>(`/dashboard/${projectId}/radar`),
      api.get<ApiResponse<DashboardAlert[]>>(`/dashboard/${projectId}/alerts`),
      api.get<ApiResponse<PaginatedResult<KRI>>>(`/kri?projectId=${projectId}&limit=10`),
    ])
      .then(([sum, rad, alr, kri]) => {
        if (cancelled) return;
        if (sum.status === 'rejected') {
          setProjectError('No se pudo cargar el resumen del proyecto');
          setSummary(null);
        } else {
          setSummary(sum.value.data.data ?? null);
        }
        setRadar(rad.status === 'fulfilled' ? (rad.value.data.data ?? []) : []);
        setAlerts(alr.status === 'fulfilled' ? (alr.value.data.data ?? []) : []);
        setKris(kri.status === 'fulfilled' ? (kri.value.data.data?.items ?? []) : []);
      })
      .finally(() => {
        if (!cancelled) setLoadingProject(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  return (
    <div className="space-y-6">
      <PageHead
        title={firstName ? `Hola, ${firstName}` : 'Dashboard'}
        sub="Vista de solo lectura de los proyectos en los que participa como consultor."
      />

      {loadingProjects ? (
        <div className="flex justify-center py-16">
          <LoadingSpinner size="lg" />
        </div>
      ) : projectsError ? (
        <ErrorMessage message={projectsError} />
      ) : projects.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-gray-500">
          <FolderKanban className="mx-auto mb-3 size-8 text-[#1B3A5C]/60" />
          No tiene proyectos asignados. Solicite al gerente del proyecto que lo incluya en el
          equipo.
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium text-gray-600">Proyecto:</span>
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger className="w-[320px]">
                <SelectValue placeholder="Seleccione un proyecto" />
              </SelectTrigger>
              <SelectContent>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {projectId && (
              <Link
                to={`/projects/${projectId}`}
                className="inline-flex items-center gap-1 text-sm font-medium text-[#1B3A5C] hover:underline"
              >
                Ver proyecto <ArrowRight className="size-3.5" />
              </Link>
            )}
          </div>

          {loadingProject ? (
            <div className="flex justify-center py-16">
              <LoadingSpinner size="lg" />
            </div>
          ) : projectError ? (
            <ErrorMessage message={projectError} />
          ) : summary ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  label="Empresa"
                  value={<span className="text-[18px]">{summary.project.client.businessName}</span>}
                />
                <KpiCard
                  label="Avance de evaluación"
                  value={`${Math.round(summary.instances.progressPct)}%`}
                  sub={`${summary.instances.total} cuestionario(s)`}
                />
                <KpiCard
                  label="Riesgos"
                  value={summary.risks.total}
                  sub={LEVEL_ORDER.map(
                    (l) => `${LEVEL_LABEL[l]}: ${summary.risks.byLevel[l] ?? 0}`,
                  ).join(' · ')}
                />
                <KpiCard
                  label="KRI"
                  value={summary.kris.total}
                  sub={Object.entries(KRI_LABEL)
                    .map(([k, lbl]) => `${lbl}: ${summary.kris.byStatus[k] ?? 0}`)
                    .join(' · ')}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <section className="rounded-xl border bg-card p-4">
                  <h2 className="mb-3 text-sm font-semibold text-[#1B3A5C]">
                    Madurez por componente COSO
                  </h2>
                  {radar.length === 0 ? (
                    <p className="text-sm text-gray-500">Sin diagnóstico disponible todavía.</p>
                  ) : (
                    <ul className="space-y-2">
                      {radar.map((c) => (
                        <li key={c.componentId}>
                          <div className="flex justify-between text-[12.5px]">
                            <span className="truncate pr-2">{c.componentName}</span>
                            <span className="tabular-nums text-gray-600">
                              {c.score == null ? '—' : `${Math.round(c.score * 100)}%`}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 rounded-full bg-gray-100">
                            <div
                              className="h-1.5 rounded-full"
                              style={{
                                width: `${Math.round((c.score ?? 0) * 100)}%`,
                                background: scoreColor(c.score),
                              }}
                            />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="rounded-xl border bg-card p-4">
                  <h2 className="mb-3 text-sm font-semibold text-[#1B3A5C]">
                    Alertas del proyecto
                  </h2>
                  {alerts.length === 0 ? (
                    <p className="text-sm text-gray-500">Sin alertas activas.</p>
                  ) : (
                    <ul className="space-y-2">
                      {alerts.slice(0, 8).map((a, i) => (
                        <li
                          // biome-ignore lint/suspicious/noArrayIndexKey: Lista de solo lectura sin id estable; no se reordena ni mantiene estado por ítem
                          key={`${a.entityId}-${i}`}
                          className="flex items-start gap-2 text-[12.5px]"
                        >
                          <AlertTriangle
                            className="mt-0.5 size-3.5 shrink-0"
                            style={{
                              color:
                                a.severity === 'critical'
                                  ? 'var(--color-status-red, #dc2626)'
                                  : '#E8A838',
                            }}
                          />
                          <span>{a.message}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <h2 className="mb-2 mt-5 text-sm font-semibold text-[#1B3A5C]">
                    Indicadores (KRI)
                  </h2>
                  {kris.length === 0 ? (
                    <p className="text-sm text-gray-500">Sin KRI registrados.</p>
                  ) : (
                    <ul className="divide-y text-[12.5px]">
                      {kris.map((k) => (
                        <li key={k.id} className="flex items-center justify-between py-1.5">
                          <Link to={`/kri/${k.id}`} className="truncate pr-2 hover:underline">
                            {k.name}
                          </Link>
                          <span className="text-gray-600">
                            {k.latestMeasurement
                              ? (KRI_LABEL[k.latestMeasurement.status] ??
                                k.latestMeasurement.status)
                              : 'Sin medición'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}

export default ConsultorDashboard;
