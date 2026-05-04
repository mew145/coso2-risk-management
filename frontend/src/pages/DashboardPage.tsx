import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart2,
  Building2,
  CheckCircle2,
  ClipboardList,
  Eye,
  FolderKanban,
  Lock,
  PlayCircle,
  Shield,
  Users,
} from 'lucide-react';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { api } from '@lib/api';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { StatusBadge } from './projects/ProjectsPage';
import type {
  ApiResponse,
  AuditProject,
  DashboardActivity,
  DashboardAlert,
  DashboardHeatmap,
  DashboardRadarItem,
  DashboardStats,
  DashboardSummary,
  PaginatedResult,
  ProjectStatus,
} from '../types/index.js';

// ─── Status meta ─────────────────────────────────────────────────────────────

const STATUS_META: Record<ProjectStatus, { label: string; icon: React.ElementType; color: string }> = {
  PLANIFICACION: { label: 'Planificación', icon: ClipboardList, color: 'text-slate-500' },
  EN_PROGRESO:   { label: 'En Progreso',   icon: PlayCircle,   color: 'text-blue-500' },
  EN_REVISION:   { label: 'En Revisión',   icon: Eye,          color: 'text-amber-500' },
  APROBADO:      { label: 'Aprobado',      icon: CheckCircle2, color: 'text-emerald-500' },
  CERRADO:       { label: 'Cerrado',       icon: Lock,         color: 'text-zinc-400' },
};

// ─── Heatmap helpers ──────────────────────────────────────────────────────────

function cellColor(p: number, i: number): string {
  const s = p * i;
  if (s >= 15) return 'bg-red-600 text-white';
  if (s >= 9)  return 'bg-orange-400 text-white';
  if (s >= 4)  return 'bg-yellow-300 text-gray-800';
  return 'bg-green-300 text-gray-800';
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({
  icon: Icon, label, value, to, accent,
}: { icon: React.ElementType; label: string; value: number; to: string; accent: string }) {
  return (
    <Link to={to}>
      <Card className="transition-shadow hover:shadow-md">
        <CardContent className="pt-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
              <p className={`mt-2 text-3xl font-bold ${accent}`}>{value}</p>
            </div>
            <Icon className={`size-10 ${accent} opacity-30`} />
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

function MiniKpi({ label, value, sub, accent = '' }: { label: string; value: string | number; sub?: string; accent?: string }) {
  return (
    <div className="rounded-lg border bg-card/50 p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-2xl font-bold mt-1 ${accent || 'text-foreground'}`}>{value}</p>
      {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  // Global stats
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  // Project list + selector
  const [projects, setProjects] = useState<AuditProject[]>([]);
  const [projectId, setProjectId] = useState<string>('');

  // Per-project data
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [radar, setRadar] = useState<DashboardRadarItem[]>([]);
  const [heatmap, setHeatmap] = useState<DashboardHeatmap | null>(null);
  const [activity, setActivity] = useState<DashboardActivity | null>(null);
  const [alerts, setAlerts] = useState<DashboardAlert[]>([]);
  const [loadingProject, setLoadingProject] = useState(false);

  // Load global stats + project list on mount
  useEffect(() => {
    Promise.all([
      api.get<ApiResponse<DashboardStats>>('/stats/dashboard'),
      api.get<ApiResponse<PaginatedResult<AuditProject>>>('/projects?limit=50'),
    ])
      .then(([statsRes, projectsRes]) => {
        if (statsRes.data.success && statsRes.data.data) setStats(statsRes.data.data);
        const items = projectsRes.data.data?.items ?? [];
        setProjects(items);
        if (items.length > 0) setProjectId(items[0]!.id);
      })
      .catch(() => setStatsError('Error al cargar estadísticas'))
      .finally(() => setLoadingStats(false));
  }, []);

  // Load per-project dashboard when project changes
  const loadProject = useCallback(async (pid: string) => {
    if (!pid) return;
    setLoadingProject(true);
    try {
      const [sumRes, radRes, heatRes, actRes, alrRes] = await Promise.all([
        api.get<ApiResponse<DashboardSummary>>(`/dashboard/${pid}/summary`),
        api.get<ApiResponse<DashboardRadarItem[]>>(`/dashboard/${pid}/radar`),
        api.get<ApiResponse<DashboardHeatmap>>(`/dashboard/${pid}/heatmap`),
        api.get<ApiResponse<DashboardActivity>>(`/dashboard/${pid}/activity`),
        api.get<ApiResponse<DashboardAlert[]>>(`/dashboard/${pid}/alerts`),
      ]);
      setSummary(sumRes.data.data);
      setRadar(radRes.data.data ?? []);
      setHeatmap(heatRes.data.data);
      setActivity(actRes.data.data);
      setAlerts(alrRes.data.data ?? []);
    } finally {
      setLoadingProject(false);
    }
  }, []);

  useEffect(() => {
    if (projectId) loadProject(projectId);
  }, [projectId, loadProject]);

  const feed = [
    ...(activity?.auditLogs.map((l) => ({
      id: l.id, text: `${l.action} ${l.entityType}`, user: l.user.fullName, date: l.createdAt,
    })) ?? []),
    ...(activity?.transitions.map((t) => ({
      id: t.id, text: `${t.fromStatus} → ${t.toStatus}`, user: t.user.fullName, date: t.createdAt,
    })) ?? []),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  if (loadingStats) {
    return <div className="flex items-center justify-center py-24"><LoadingSpinner size="lg" /></div>;
  }
  if (statsError || !stats) {
    return <ErrorMessage message={statsError ?? 'No hay datos'} />;
  }

  return (
    <div className="space-y-6">
      {/* ── Header ── */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Resumen general del sistema</p>
      </div>

      {/* ── KPIs globales ── */}
      <div className="grid gap-4 md:grid-cols-3">
        <KpiCard icon={FolderKanban} label="Proyectos Totales" value={stats.projectsTotal}  to="/projects"     accent="text-[#1B3A5C] dark:text-[#E8A838]" />
        <KpiCard icon={Building2}   label="Empresas Activas"  value={stats.clientsActive}   to="/clients"      accent="text-emerald-600 dark:text-emerald-400" />
        <KpiCard icon={Users}       label="Usuarios Activos"  value={stats.usersActive}      to="/admin/users"  accent="text-violet-600 dark:text-violet-400" />
      </div>

      {/* ── Proyectos por estado ── */}
      <Card>
        <CardContent className="pt-6">
          <h2 className="mb-4 font-semibold text-foreground">Proyectos por estado</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {(Object.keys(STATUS_META) as ProjectStatus[]).map((s) => {
              const { label, icon: Icon, color } = STATUS_META[s];
              return (
                <div key={s} className="flex items-center gap-3 rounded-lg border bg-card/50 p-4">
                  <Icon className={`size-6 ${color}`} />
                  <div>
                    <p className="text-2xl font-bold text-foreground">{stats.projectsByStatus[s] ?? 0}</p>
                    <p className="text-xs text-muted-foreground">{label}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* ── Proyectos recientes ── */}
      <Card>
        <CardContent className="pt-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-foreground">Proyectos recientes</h2>
            <Link to="/projects" className="flex items-center gap-1 text-xs font-medium text-[#1B3A5C] hover:underline dark:text-[#E8A838]">
              Ver todos <ArrowRight className="size-3" />
            </Link>
          </div>
          {stats.recentProjects.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No hay proyectos aún</p>
          ) : (
            <ul className="divide-y">
              {stats.recentProjects.map((p) => (
                <li key={p.id}>
                  <Link to={`/projects/${p.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-muted/30 -mx-2 px-2 rounded-md transition-colors">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{p.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{p.client.businessName}</p>
                    </div>
                    <StatusBadge status={p.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* ══ Análisis por proyecto ══════════════════════════════════════════════ */}
      <div className="border-t pt-6">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Análisis por proyecto</h2>
            <p className="text-xs text-muted-foreground">Radar COSO, riesgos y KRIs del proyecto seleccionado</p>
          </div>
          {projects.length > 0 && (
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="border border-border rounded-lg px-3 py-2 text-sm text-foreground bg-background focus:outline-none focus:ring-2 focus:ring-[#1B3A5C] min-w-[200px]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}
        </div>

        {projects.length === 0 && (
          <p className="text-sm text-muted-foreground">No hay proyectos para analizar.</p>
        )}

        {loadingProject && (
          <div className="flex justify-center py-8"><LoadingSpinner /></div>
        )}

        {!loadingProject && summary && (
          <div className="space-y-4">
            {/* Mini KPIs del proyecto */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <MiniKpi
                label="Instancias"
                value={summary.instances.total}
                sub={`${summary.instances.progressPct}% aprobadas`}
              />
              <MiniKpi
                label="Riesgos CRITICO/ALTO"
                value={(summary.risks.byLevel['CRITICO'] ?? 0) + (summary.risks.byLevel['ALTO'] ?? 0)}
                sub={`${summary.risks.total} total`}
                accent={(summary.risks.byLevel['CRITICO'] ?? 0) > 0 ? 'text-red-600' : ''}
              />
              <MiniKpi
                label="KRIs en ROJO"
                value={summary.kris.byStatus['RED'] ?? 0}
                sub={`${summary.kris.total} KRIs activos`}
                accent={(summary.kris.byStatus['RED'] ?? 0) > 0 ? 'text-red-600' : 'text-emerald-600'}
              />
              <MiniKpi
                label="KRIs en AMARILLO"
                value={summary.kris.byStatus['YELLOW'] ?? 0}
                sub={`${summary.kris.byStatus['GREEN'] ?? 0} en verde`}
                accent={(summary.kris.byStatus['YELLOW'] ?? 0) > 0 ? 'text-amber-500' : ''}
              />
            </div>

            {/* Radar + Heatmap */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card>
                <CardContent className="pt-5">
                  <h3 className="text-sm font-semibold text-foreground mb-3">Madurez por Componente COSO</h3>
                  {radar.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4">Sin diagnósticos — ejecuta el motor experto en una instancia.</p>
                  ) : (
                    <ResponsiveContainer width="100%" height={260}>
                      <RadarChart data={radar.map((r) => ({ ...r, pct: r.score !== null ? Math.round(r.score * 100) : 0 }))}>
                        <PolarGrid stroke="hsl(var(--border))" />
                        <PolarAngleAxis dataKey="componentName" tick={{ fontSize: 9, fill: 'hsl(var(--muted-foreground))' }} />
                        <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 8 }} tickCount={4} />
                        <Radar name="Madurez %" dataKey="pct" stroke="#1B3A5C" fill="#1B3A5C" fillOpacity={0.3} />
                        <Tooltip formatter={(v) => [`${v ?? 0}%`, 'Madurez']} labelFormatter={(l) => String(l)} />
                      </RadarChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardContent className="pt-5">
                  <h3 className="text-sm font-semibold text-foreground mb-3">Mapa de Calor de Riesgos (P × I)</h3>
                  {!heatmap || heatmap.risks.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4">Sin riesgos registrados.</p>
                  ) : (
                    <div>
                      <table className="w-full text-center text-xs border-collapse">
                        <thead>
                          <tr>
                            <th className="p-1 text-muted-foreground font-normal text-right pr-2">P\I</th>
                            {[1,2,3,4,5].map((i) => <th key={i} className="p-1 text-muted-foreground font-semibold">{i}</th>)}
                          </tr>
                        </thead>
                        <tbody>
                          {[5,4,3,2,1].map((p) => (
                            <tr key={p}>
                              <td className="pr-2 text-muted-foreground font-semibold">{p}</td>
                              {[1,2,3,4,5].map((i) => {
                                const count = heatmap.grid[p-1]?.[i-1]?.count ?? 0;
                                return (
                                  <td key={i} className={`w-9 h-9 rounded font-bold ${cellColor(p,i)} border border-background`} title={`P=${p} I=${i}: ${count}`}>
                                    {count > 0 ? count : ''}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div className="flex gap-3 mt-3 text-xs text-muted-foreground flex-wrap">
                        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-600 inline-block" />Crítico</span>
                        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-orange-400 inline-block" />Alto</span>
                        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-yellow-300 inline-block" />Medio</span>
                        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-green-300 inline-block" />Bajo</span>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Alertas + Actividad */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card>
                <CardContent className="pt-5">
                  <h3 className="text-sm font-semibold text-foreground mb-3">
                    Alertas activas {alerts.length > 0 && <span className="text-red-500">({alerts.length})</span>}
                  </h3>
                  {alerts.length === 0 ? (
                    <div className="flex items-center gap-2 text-emerald-600 text-sm">
                      <Shield className="w-4 h-4" /> Sin alertas activas.
                    </div>
                  ) : (
                    <ul className="space-y-2 max-h-52 overflow-y-auto">
                      {alerts.map((a, idx) => (
                        <li key={`${a.entityId}-${idx}`} className={`flex items-start gap-2 p-2 rounded text-xs ${a.severity === 'critical' ? 'bg-red-50 text-red-800 dark:bg-red-950/30 dark:text-red-400' : 'bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-400'}`}>
                          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                          <span>{a.message}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardContent className="pt-5">
                  <h3 className="text-sm font-semibold text-foreground mb-3">Actividad reciente</h3>
                  {feed.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Sin actividad registrada.</p>
                  ) : (
                    <ul className="space-y-2 max-h-52 overflow-y-auto">
                      {feed.slice(0, 20).map((item) => (
                        <li key={item.id} className="flex items-start gap-2 text-xs">
                          <BarChart2 className="w-3.5 h-3.5 text-[#1B3A5C] mt-0.5 shrink-0 dark:text-[#E8A838]" />
                          <div>
                            <span className="text-foreground">{item.text}</span>
                            <span className="text-muted-foreground ml-1">— {item.user}</span>
                            <p className="text-muted-foreground">{new Date(item.date).toLocaleString('es-BO')}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
