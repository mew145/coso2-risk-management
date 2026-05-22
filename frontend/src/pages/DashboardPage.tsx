import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Eye,
  Lock,
  PlayCircle,
  Shield,
  Activity,
  TrendingUp,
  TrendingDown,
  Minus,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '@lib/api';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { KpiCard } from '@components/ui/KpiCard';
import { KriGauge } from '@components/ui/KriGauge';
import { PageHead } from '@components/ui/PageHead';
import { StatusBadge } from './projects/ProjectsPage';
import { useAuthStore } from '@stores/authStore';
import type {
  ApiResponse,
  AuditProject,
  DashboardActivity,
  DashboardAlert,
  DashboardHeatmap,
  DashboardRadarItem,
  DashboardStats,
  DashboardSummary,
  KRI,
  PaginatedResult,
  ProjectStatus,
} from '../types/index.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const HM_CLASSES = ['hm-0', 'hm-1', 'hm-2', 'hm-3', 'hm-4'] as const;

function hmClass(p: number, i: number): string {
  const s = p * i;
  if (s >= 15) return HM_CLASSES[4];
  if (s >= 9)  return HM_CLASSES[3];
  if (s >= 4)  return HM_CLASSES[2];
  if (s >= 1)  return HM_CLASSES[1];
  return HM_CLASSES[0];
}

function firstNameOf(fullName?: string): string {
  if (!fullName) return '';
  return fullName.split(' ')[0] ?? fullName;
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'hace un momento';
  if (m < 60) return `hace ${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h}h`;
  return `hace ${Math.floor(h / 24)}d`;
}

const STATUS_LABEL: Record<ProjectStatus, string> = {
  PLANIFICACION: 'Planificación',
  EN_PROGRESO:   'En Progreso',
  EN_REVISION:   'En Revisión',
  APROBADO:      'Aprobado',
  CERRADO:       'Cerrado',
};

const PIPELINE_STAGES: ProjectStatus[] = ['PLANIFICACION', 'EN_PROGRESO', 'EN_REVISION', 'APROBADO', 'CERRADO'];

const STATUS_COLOR: Record<ProjectStatus, string> = {
  PLANIFICACION: 'var(--color-status-slate)',
  EN_PROGRESO:   'var(--color-status-blue)',
  EN_REVISION:   'var(--color-status-yellow)',
  APROBADO:      'var(--color-status-green)',
  CERRADO:       'var(--color-fg-subtle, #8a94a4)',
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ds-fg-subtle)]">
      {children}
    </p>
  );
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-[var(--ds-radius-card,14px)] border bg-card ${className}`}
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      {children}
    </div>
  );
}

function CardInner({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`p-5 ${className}`}>{children}</div>;
}

function KriTrendIcon({ status }: { status: 'GREEN' | 'YELLOW' | 'RED' }) {
  if (status === 'GREEN')  return <TrendingUp className="size-3.5 text-[var(--color-status-green)]" />;
  if (status === 'RED')    return <TrendingDown className="size-3.5 text-[var(--color-status-red)]" />;
  return <Minus className="size-3.5 text-[var(--color-status-yellow)]" />;
}

function StatusDot({ status }: { status: 'GREEN' | 'YELLOW' | 'RED' }) {
  const cls = {
    GREEN: 'bg-[var(--color-status-green)]',
    YELLOW: 'bg-[var(--color-status-yellow)]',
    RED: 'bg-[var(--color-status-red)]',
  }[status];
  return <span className={`inline-block size-2 rounded-full ${cls}`} />;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { user } = useAuthStore();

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
  const [kris, setKris] = useState<KRI[]>([]);
  const [loadingProject, setLoadingProject] = useState(false);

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

  const loadProject = useCallback(async (pid: string) => {
    if (!pid) return;
    setLoadingProject(true);
    try {
      const [sumRes, radRes, heatRes, actRes, alrRes, kriRes] = await Promise.all([
        api.get<ApiResponse<DashboardSummary>>(`/dashboard/${pid}/summary`),
        api.get<ApiResponse<DashboardRadarItem[]>>(`/dashboard/${pid}/radar`),
        api.get<ApiResponse<DashboardHeatmap>>(`/dashboard/${pid}/heatmap`),
        api.get<ApiResponse<DashboardActivity>>(`/dashboard/${pid}/activity`),
        api.get<ApiResponse<DashboardAlert[]>>(`/dashboard/${pid}/alerts`),
        api.get<ApiResponse<PaginatedResult<KRI>>>(`/kri?projectId=${pid}&limit=5`),
      ]);
      setSummary(sumRes.data.data);
      setRadar(radRes.data.data ?? []);
      setHeatmap(heatRes.data.data);
      setActivity(actRes.data.data);
      setAlerts(alrRes.data.data ?? []);
      setKris(kriRes.data.data?.items ?? []);
    } catch {
      // Per-project data optional — don't block page render
    } finally {
      setLoadingProject(false);
    }
  }, []);

  useEffect(() => {
    if (projectId) loadProject(projectId);
  }, [projectId, loadProject]);

  const feed = [
    ...(activity?.auditLogs.map((l) => ({
      id: l.id,
      text: `${l.action} en ${l.entityType}`,
      user: l.user.fullName,
      date: l.createdAt,
    })) ?? []),
    ...(activity?.transitions.map((t) => ({
      id: t.id,
      text: `Estado: ${t.fromStatus} → ${t.toStatus}`,
      user: t.user.fullName,
      date: t.createdAt,
    })) ?? []),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const radarChartData = radar.map((r) => ({
    name: r.componentName.split(' ')[0] ?? r.componentName,
    fullName: r.componentName,
    pct: r.score !== null ? Math.round(r.score * 100) : 0,
  }));

  const deadlines = [...(stats?.recentProjects ?? [])]
    .sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime())
    .slice(0, 5);

  if (loadingStats) {
    return <div className="flex items-center justify-center py-24"><LoadingSpinner size="lg" /></div>;
  }
  if (statsError || !stats) {
    return <ErrorMessage message={statsError ?? 'No hay datos'} />;
  }

  const activeProjects = stats.projectsByStatus['EN_PROGRESO'] ?? 0;
  const criticalRisks = (summary?.risks.byLevel['CRITICO'] ?? 0) + (summary?.risks.byLevel['ALTO'] ?? 0);
  const redKris = summary?.kris.byStatus['RED'] ?? 0;
  const pendingInstances = (summary?.instances.byStatus['EN_PROGRESO'] ?? 0) + (summary?.instances.byStatus['PENDIENTE_REVISION'] ?? 0);

  return (
    <div className="space-y-6">
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between gap-4">
        <PageHead
          title={`Bienvenido${user?.fullName ? `, ${firstNameOf(user.fullName)}` : ''}`}
          sub="Resumen de auditorías, riesgos e indicadores"
        />
        {projects.length > 0 && (
          <div className="shrink-0 pt-0.5">
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="rounded-lg border px-3 py-2 text-[13px] text-[var(--ds-fg)] bg-card outline-none focus:ring-2 focus:ring-[var(--ds-primary)] min-w-[220px]"
              style={{ borderColor: 'var(--ds-border)' }}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* ── KPI Grid ────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          label="Proyectos activos"
          value={activeProjects}
          footer={
            <Link to="/projects" className="inline-flex items-center gap-1 text-[11.5px] text-[var(--ds-primary)] hover:underline">
              Ver proyectos <ArrowRight className="size-3" />
            </Link>
          }
        />
        <KpiCard
          label="Riesgos críticos/altos"
          value={criticalRisks}
          valueColor={criticalRisks > 0 ? 'var(--color-status-red)' : undefined}
          footer={
            <Link to="/risks" className="inline-flex items-center gap-1 text-[11.5px] text-[var(--ds-primary)] hover:underline">
              Ver riesgos <ArrowRight className="size-3" />
            </Link>
          }
        />
        <KpiCard
          label="KRIs en rojo"
          value={redKris}
          valueColor={redKris > 0 ? 'var(--color-status-red)' : undefined}
          footer={
            <Link to="/kri" className="inline-flex items-center gap-1 text-[11.5px] text-[var(--ds-primary)] hover:underline">
              Ver KRIs <ArrowRight className="size-3" />
            </Link>
          }
        />
        <KpiCard
          label="Cuestionarios pendientes"
          value={pendingInstances}
          footer={
            <Link to="/questionnaires" className="inline-flex items-center gap-1 text-[11.5px] text-[var(--ds-primary)] hover:underline">
              Ver cuestionarios <ArrowRight className="size-3" />
            </Link>
          }
        />
      </div>

      {/* ── Pipeline ────────────────────────────────────────────────────────── */}
      <Card>
        <CardInner>
          <SectionLabel>Pipeline de proyectos</SectionLabel>
          <div className="flex gap-2">
            {PIPELINE_STAGES.map((s, idx) => {
              const count = stats.projectsByStatus[s] ?? 0;
              const total = stats.projectsTotal || 1;
              const pct = Math.round((count / total) * 100);
              return (
                <div key={s} className="flex-1 min-w-0">
                  <div className="text-[22px] font-semibold tabular-nums leading-none text-[var(--ds-fg)]">{count}</div>
                  <div className="mt-1 text-[11px] text-[var(--ds-fg-muted)]">{STATUS_LABEL[s]}</div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-[var(--ds-bg-sunken)]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, background: STATUS_COLOR[s] }}
                    />
                  </div>
                  {idx < PIPELINE_STAGES.length - 1 && (
                    <div className="mt-2 text-[11px] text-[var(--ds-fg-subtle)]">{pct}%</div>
                  )}
                </div>
              );
            })}
          </div>
        </CardInner>
      </Card>

      {/* ── Charts row ──────────────────────────────────────────────────────── */}
      {loadingProject ? (
        <div className="flex justify-center py-8"><LoadingSpinner /></div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Madurez por componente COSO — col-span-7 */}
            <Card className="lg:col-span-7">
              <CardInner>
                <SectionLabel>Madurez COSO por componente</SectionLabel>
                {radarChartData.length === 0 ? (
                  <div className="flex h-[200px] items-center justify-center text-[13px] text-[var(--ds-fg-muted)]">
                    Sin diagnósticos — ejecute el motor experto en una instancia.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={radarChartData} layout="vertical" margin={{ left: 8, right: 16 }}>
                      <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: 'var(--ds-fg-muted)' }} tickFormatter={(v) => `${v}%`} />
                      <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: 'var(--ds-fg-muted)' }} width={90} />
                      <Tooltip
                        formatter={(v) => [`${v}%`, 'Madurez']}
                        labelFormatter={(_, p) => (p[0]?.payload as { fullName: string })?.fullName ?? ''}
                        contentStyle={{ background: 'var(--ds-bg-elev)', border: '1px solid var(--ds-border)', borderRadius: 8, fontSize: 12 }}
                      />
                      <Bar dataKey="pct" radius={[0, 4, 4, 0]}>
                        {radarChartData.map((entry) => (
                          <Cell
                            key={entry.name}
                            fill={entry.pct >= 70 ? 'var(--color-status-green)' : entry.pct >= 40 ? 'var(--color-status-yellow)' : 'var(--color-status-red)'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardInner>
            </Card>

            {/* Heatmap de riesgos — col-span-5 */}
            <Card className="lg:col-span-5">
              <CardInner>
                <SectionLabel>Mapa de calor P × I</SectionLabel>
                {!heatmap || heatmap.risks.length === 0 ? (
                  <div className="flex h-[200px] items-center justify-center text-[13px] text-[var(--ds-fg-muted)]">
                    Sin riesgos en este proyecto.
                  </div>
                ) : (
                  <div>
                    <table className="w-full border-collapse text-center text-[11px]">
                      <thead>
                        <tr>
                          <th className="pb-1 pr-1.5 text-right text-[var(--ds-fg-subtle)] font-normal">P\I</th>
                          {[1,2,3,4,5].map((i) => <th key={i} className="pb-1 font-semibold text-[var(--ds-fg-muted)]">{i}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {[5,4,3,2,1].map((p) => (
                          <tr key={p}>
                            <td className="pr-1.5 font-semibold text-[var(--ds-fg-muted)]">{p}</td>
                            {[1,2,3,4,5].map((i) => {
                              const count = heatmap.grid[p-1]?.[i-1]?.count ?? 0;
                              return (
                                <td
                                  key={i}
                                  className={`size-9 rounded-md border border-[var(--ds-bg)] font-bold ${hmClass(p,i)}`}
                                  title={`P=${p} I=${i}: ${count} riesgos`}
                                >
                                  {count > 0 ? count : ''}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-[var(--ds-fg-muted)]">
                      <span className="flex items-center gap-1.5"><span className="hm-4 inline-block size-3 rounded" />Crítico</span>
                      <span className="flex items-center gap-1.5"><span className="hm-3 inline-block size-3 rounded" />Alto</span>
                      <span className="flex items-center gap-1.5"><span className="hm-2 inline-block size-3 rounded" />Medio</span>
                      <span className="flex items-center gap-1.5"><span className="hm-0 inline-block size-3 rounded" />Bajo</span>
                    </div>
                  </div>
                )}
              </CardInner>
            </Card>
          </div>

          {/* ── Projects + Deadlines row ──────────────────────────────────── */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Proyectos recientes — col-span-8 */}
            <Card className="lg:col-span-8">
              <CardInner>
                <div className="mb-3 flex items-center justify-between">
                  <SectionLabel>Proyectos recientes</SectionLabel>
                  <Link
                    to="/projects"
                    className="flex items-center gap-1 text-[12px] font-medium text-[var(--ds-primary)] hover:underline"
                  >
                    Ver todos <ArrowRight className="size-3" />
                  </Link>
                </div>
                {stats.recentProjects.length === 0 ? (
                  <p className="py-6 text-center text-[13px] text-[var(--ds-fg-muted)]">No hay proyectos aún</p>
                ) : (
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b text-left text-[11px] uppercase tracking-[0.04em] text-[var(--ds-fg-subtle)]"
                          style={{ borderColor: 'var(--ds-border)' }}>
                        <th className="pb-2 font-medium">Proyecto</th>
                        <th className="pb-2 font-medium">Empresa</th>
                        <th className="pb-2 font-medium text-right">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.recentProjects.map((p) => (
                        <tr
                          key={p.id}
                          className="border-b last:border-0 transition-colors hover:bg-[var(--ds-hover)]"
                          style={{ borderColor: 'var(--ds-border)' }}
                        >
                          <td className="py-2.5 pr-3">
                            <Link
                              to={`/projects/${p.id}`}
                              className="font-medium text-[var(--ds-fg)] hover:text-[var(--ds-primary)] hover:underline"
                            >
                              {p.name}
                            </Link>
                          </td>
                          <td className="py-2.5 pr-3 text-[var(--ds-fg-muted)]">{p.client.businessName}</td>
                          <td className="py-2.5 text-right">
                            <StatusBadge status={p.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardInner>
            </Card>

            {/* Próximos vencimientos — col-span-4 */}
            <Card className="lg:col-span-4">
              <CardInner>
                <SectionLabel>Próximos vencimientos</SectionLabel>
                {deadlines.length === 0 ? (
                  <p className="py-6 text-center text-[13px] text-[var(--ds-fg-muted)]">Sin proyectos</p>
                ) : (
                  <ul className="space-y-3">
                    {deadlines.map((p) => {
                      const end = new Date(p.updatedAt);
                      const daysLeft = Math.ceil((end.getTime() - Date.now()) / 86400000);
                      const isOverdue = daysLeft < 0;
                      return (
                        <li key={p.id} className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <Link
                              to={`/projects/${p.id}`}
                              className="block truncate text-[13px] font-medium text-[var(--ds-fg)] hover:underline"
                            >
                              {p.name}
                            </Link>
                            <p className="text-[11.5px] text-[var(--ds-fg-muted)]">{p.client.businessName}</p>
                          </div>
                          <span
                            className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium"
                            style={{
                              background: isOverdue ? 'rgb(239 68 68 / 0.1)' : 'rgb(245 158 11 / 0.1)',
                              color: isOverdue ? 'var(--color-status-red)' : 'var(--color-status-yellow)',
                            }}
                          >
                            {isOverdue ? `${Math.abs(daysLeft)}d vencido` : `${daysLeft}d`}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardInner>
            </Card>
          </div>

          {/* ── KRI + Activity row ────────────────────────────────────────── */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* KRIs bajo monitoreo — col-span-7 */}
            <Card className="lg:col-span-7">
              <CardInner>
                <div className="mb-3 flex items-center justify-between">
                  <SectionLabel>KRIs bajo monitoreo</SectionLabel>
                  <Link
                    to="/kri"
                    className="flex items-center gap-1 text-[12px] font-medium text-[var(--ds-primary)] hover:underline"
                  >
                    Ver todos <ArrowRight className="size-3" />
                  </Link>
                </div>
                {kris.length === 0 ? (
                  <p className="py-6 text-center text-[13px] text-[var(--ds-fg-muted)]">Sin KRIs en este proyecto.</p>
                ) : (
                  <ul className="space-y-4">
                    {kris.map((kri) => {
                      const status = kri.latestMeasurement?.status ?? 'GREEN';
                      const value = kri.latestMeasurement?.value ?? 0;
                      const maxVal = Math.max(value, kri.yellowMax * 1.5);
                      return (
                        <li key={kri.id}>
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <StatusDot status={status} />
                              <span className="truncate text-[13px] font-medium text-[var(--ds-fg)]">{kri.name}</span>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <KriTrendIcon status={status} />
                              <span className="text-[13px] font-semibold tabular-nums text-[var(--ds-fg)]">
                                {value}{kri.unit ? ` ${kri.unit}` : ''}
                              </span>
                            </div>
                          </div>
                          <KriGauge
                            value={value}
                            greenThreshold={kri.greenMax}
                            yellowThreshold={kri.yellowMax}
                            redThreshold={maxVal}
                            status={status}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardInner>
            </Card>

            {/* Actividad reciente — col-span-5 */}
            <Card className="lg:col-span-5">
              <CardInner>
                <SectionLabel>Actividad reciente</SectionLabel>
                {feed.length === 0 ? (
                  <div className="flex h-[160px] flex-col items-center justify-center gap-2 text-[var(--ds-fg-muted)]">
                    <Shield className="size-8 opacity-30" />
                    <p className="text-[13px]">Sin actividad registrada.</p>
                  </div>
                ) : (
                  <ul className="max-h-[260px] space-y-3 overflow-y-auto pr-1">
                    {feed.slice(0, 15).map((item) => (
                      <li key={item.id} className="flex items-start gap-2.5">
                        <div
                          className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full"
                          style={{ background: 'rgb(27 58 92 / 0.08)' }}
                        >
                          <Activity className="size-3 text-[var(--ds-primary)]" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[12.5px] text-[var(--ds-fg)]">{item.text}</p>
                          <p className="text-[11.5px] text-[var(--ds-fg-muted)]">
                            {item.user} · {relativeTime(item.date)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {alerts.length > 0 && (
                  <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--ds-border)' }}>
                    <SectionLabel>Alertas activas ({alerts.length})</SectionLabel>
                    <ul className="space-y-2">
                      {alerts.slice(0, 3).map((a, idx) => (
                        <li
                          key={`${a.entityId}-${idx}`}
                          className="flex items-start gap-2 rounded-lg p-2 text-[12px]"
                          style={{
                            background: a.severity === 'critical' ? 'rgb(239 68 68 / 0.08)' : 'rgb(245 158 11 / 0.08)',
                            color: a.severity === 'critical' ? 'var(--color-status-red)' : 'var(--color-status-yellow)',
                          }}
                        >
                          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                          <span>{a.message}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardInner>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
