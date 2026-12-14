import { ACTION_LABELS } from '@components/audit/auditMeta';
import { ConsultorDashboard } from '@components/dashboard/ConsultorDashboard';
import {
  AttentionPanel,
  cpoColor,
  type Executive,
  MaturityBanner,
  NIVEL_META,
  PortfolioMaturityMap,
  RiskPosturePanel,
} from '@components/dashboard/ExecutiveOverview';
import { ErmOverviewPanel } from '@components/erm/ErmOverviewPanel';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { KpiCard } from '@components/ui/KpiCard';
import { KriGauge } from '@components/ui/KriGauge';
import { PageHead } from '@components/ui/PageHead';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@components/ui/select';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Building2,
  Calendar,
  Eye,
  FolderKanban,
  Gauge,
  Layers,
  LayoutGrid,
  Minus,
  Shield,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type {
  ApiResponse,
  AuditLog,
  AuditProject,
  DashboardActivity,
  DashboardAlert,
  DashboardHeatmap,
  DashboardRadarItem,
  DashboardStats,
  DashboardSummary,
  ErmOverview,
  KRI,
  MaturityTrend,
  PaginatedResult,
  ProjectStatus,
  Risk,
} from '../types/index.js';
import { StatusBadge } from './projects/ProjectsPage';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const HM_CLASSES = ['hm-0', 'hm-1', 'hm-2', 'hm-3', 'hm-4'] as const;

function hmClass(p: number, i: number): string {
  const s = p * i;
  if (s >= 15) return HM_CLASSES[4];
  if (s >= 9) return HM_CLASSES[3];
  if (s >= 4) return HM_CLASSES[2];
  if (s >= 1) return HM_CLASSES[1];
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
  EN_PROGRESO: 'En Progreso',
  EN_REVISION: 'En Revisión',
  APROBADO: 'Aprobado',
  CERRADO: 'Cerrado',
};

const PIPELINE_STAGES: ProjectStatus[] = [
  'PLANIFICACION',
  'EN_PROGRESO',
  'EN_REVISION',
  'APROBADO',
  'CERRADO',
];

const STATUS_COLOR: Record<ProjectStatus, string> = {
  PLANIFICACION: 'var(--color-status-slate)',
  EN_PROGRESO: 'var(--color-status-blue)',
  EN_REVISION: 'var(--color-status-yellow)',
  APROBADO: 'var(--color-status-green)',
  CERRADO: 'var(--color-fg-subtle, #8a94a4)',
};

const PROJECTS_PAGE = 50;

interface FeedItem {
  id: string;
  text: string;
  user: string;
  date: string;
}

function activityToFeed(a: DashboardActivity | null | undefined): FeedItem[] {
  if (!a) return [];
  return [
    ...a.auditLogs.map((l) => ({
      id: l.id,
      text: `${ACTION_LABELS[l.action as keyof typeof ACTION_LABELS] ?? l.action} en ${l.entityType}`,
      user: l.user.fullName,
      date: l.createdAt,
    })),
    ...a.transitions.map((t) => ({
      id: t.id,
      text: `Estado: ${t.fromStatus} → ${t.toStatus}`,
      user: t.user.fullName,
      date: t.createdAt,
    })),
  ].sort((x, y) => new Date(y.date).getTime() - new Date(x.date).getTime());
}

// ─── Tabs ───────────────────────────────────────────────────────────────────

const TABS = [
  { key: 'resumen', label: 'Resumen ejecutivo', icon: LayoutGrid },
  { key: 'cartera', label: 'Cartera de proyectos', icon: FolderKanban },
  { key: 'analisis', label: 'Análisis por proyecto', icon: Eye },
  { key: 'actividad', label: 'Actividad', icon: Activity },
] as const;
type TabKey = (typeof TABS)[number]['key'];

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

function CardInner({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`p-5 ${className}`}>{children}</div>;
}

function KriTrendIcon({ status }: { status: 'GREEN' | 'YELLOW' | 'RED' }) {
  if (status === 'GREEN')
    return <TrendingUp className="size-3.5 text-[var(--color-status-green)]" />;
  if (status === 'RED') return <TrendingDown className="size-3.5 text-[var(--color-status-red)]" />;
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

function SectionDivider({
  icon: Icon,
  kicker,
  title,
  sub,
  action,
}: {
  icon: typeof LayoutGrid;
  kicker?: string;
  title: string;
  sub?: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      className="flex items-end justify-between gap-3 border-b pb-3"
      style={{ borderColor: 'var(--ds-border)' }}
    >
      <div className="flex items-start gap-3">
        <div
          className="flex size-10 items-center justify-center rounded-lg"
          style={{ background: 'var(--ds-primary)', color: 'white' }}
        >
          <Icon className="size-5" />
        </div>
        <div>
          {kicker && (
            <p
              className="text-[10px] font-bold uppercase tracking-[0.15em]"
              style={{ color: 'var(--color-brand-gold, #E8A838)' }}
            >
              {kicker}
            </p>
          )}
          <h2 className="text-xl font-bold text-[var(--ds-fg)]">{title}</h2>
          {sub && <p className="text-[12px] text-[var(--ds-fg-muted)]">{sub}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

// CONSULTOR (solo lectura): rama temprana por rol → no consume /stats/dashboard ni
// dashboards globales; ve solo widgets de sus proyectos asignados. Se separa en un
// componente distinto para no alterar el orden de hooks del dashboard de staff.
export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  if (user?.role === 'CONSULTOR') {
    return (
      <ConsultorDashboard firstName={user.fullName ? firstNameOf(user.fullName) : undefined} />
    );
  }
  return <StaffDashboard />;
}

function StaffDashboard() {
  const { user } = useAuthStore();

  const [tab, setTab] = useState<TabKey>('resumen');

  // Global data
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [projects, setProjects] = useState<AuditProject[]>([]);
  const [projectsCursor, setProjectsCursor] = useState<string | null>(null);
  const [loadingMoreProjects, setLoadingMoreProjects] = useState(false);
  // Conteos de riesgos calculados en backend (totalCount con filtros), no sobre una página.
  const [riskCounts, setRiskCounts] = useState<{
    total: number;
    critico: number;
    alto: number;
    abierto: number;
    mitigacion: number;
  } | null>(null);
  const [executive, setExecutive] = useState<Executive | null>(null);
  const [ermOverview, setErmOverview] = useState<ErmOverview | null>(null);
  const [maturityTrend, setMaturityTrend] = useState<MaturityTrend | null>(null);
  // Actividad: global real (GET /audit, solo ADMIN/GERENTE) o, si no hay
  // permiso, la del proyecto más reciente — rotulada con su nombre.
  const [activityFeed, setActivityFeed] = useState<{
    scope: 'global' | 'project';
    projectName?: string;
    items: FeedItem[];
  } | null>(null);
  const [loadingGlobal, setLoadingGlobal] = useState(true);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Project drill-down
  const [projectId, setProjectId] = useState<string>('');
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [radar, setRadar] = useState<DashboardRadarItem[]>([]);
  const [heatmap, setHeatmap] = useState<DashboardHeatmap | null>(null);
  const [activity, setActivity] = useState<DashboardActivity | null>(null);
  const [alerts, setAlerts] = useState<DashboardAlert[]>([]);
  const [projectKris, setProjectKris] = useState<KRI[]>([]);
  const [loadingProject, setLoadingProject] = useState(false);
  const [projectPartialError, setProjectPartialError] = useState<string | null>(null);

  // ── Load global data ─────────────────────────────────────────────────────
  // Usar Promise.allSettled — si un endpoint opcional falla (p. ej. RBAC), el resto sigue.
  // Cap de limit=100 (backend max).
  useEffect(() => {
    setLoadingGlobal(true);
    const riskCount = (qs: string) =>
      api.get<ApiResponse<PaginatedResult<Risk>>>(`/risks?limit=1${qs}`);
    Promise.allSettled([
      api.get<ApiResponse<DashboardStats>>('/stats/dashboard'),
      api.get<ApiResponse<PaginatedResult<AuditProject>>>(`/projects?limit=${PROJECTS_PAGE}`),
      Promise.all([
        riskCount(''),
        riskCount('&riskLevel=CRITICO'),
        riskCount('&riskLevel=ALTO'),
        riskCount('&status=ABIERTO'),
        riskCount('&status=EN_MITIGACION'),
      ]),
      api.get<ApiResponse<Executive>>('/dashboard/executive'),
      api.get<ApiResponse<ErmOverview>>('/dashboard/erm-overview'),
      api.get<ApiResponse<MaturityTrend>>('/dashboard/maturity-trend'),
    ])
      .then(([statsRes, projectsRes, risksRes, execRes, ermRes, trendRes]) => {
        if (
          statsRes.status === 'fulfilled' &&
          statsRes.value.data.success &&
          statsRes.value.data.data
        ) {
          setStats(statsRes.value.data.data);
        } else if (statsRes.status === 'rejected') {
          // stats es el único required — si falla, mostrar error
          setGlobalError('Error al cargar las estadísticas globales');
          return;
        }
        if (projectsRes.status === 'fulfilled') {
          setProjects(projectsRes.value.data.data?.items ?? []);
          setProjectsCursor(projectsRes.value.data.data?.nextCursor ?? null);
        }
        if (risksRes.status === 'fulfilled') {
          const [total, critico, alto, abierto, mitigacion] = risksRes.value.map(
            (r) => r.data.data?.totalCount ?? 0,
          );
          setRiskCounts({
            total: total ?? 0,
            critico: critico ?? 0,
            alto: alto ?? 0,
            abierto: abierto ?? 0,
            mitigacion: mitigacion ?? 0,
          });
        }
        if (execRes.status === 'fulfilled' && execRes.value.data.success) {
          setExecutive(execRes.value.data.data ?? null);
        }
        if (ermRes.status === 'fulfilled' && ermRes.value.data.success) {
          setErmOverview(ermRes.value.data.data ?? null);
        }
        if (trendRes.status === 'fulfilled' && trendRes.value.data.success) {
          setMaturityTrend(trendRes.value.data.data ?? null);
        }
      })
      .finally(() => setLoadingGlobal(false));
  }, []);

  // ── Actividad ────────────────────────────────────────────────────────────
  // ADMIN/GERENTE: feed global real desde /audit. Resto de roles: no hay un
  // endpoint global accesible, así que se muestra la actividad del proyecto
  // más reciente, rotulada con su nombre (no se presenta como "global").
  const canSeeGlobalAudit = user?.role === 'ADMIN' || user?.role === 'GERENTE';
  const recentProject = projects[0];
  useEffect(() => {
    let cancelled = false;
    if (canSeeGlobalAudit) {
      api
        .get<ApiResponse<PaginatedResult<AuditLog>>>('/audit?limit=20')
        .then((r) => {
          if (cancelled) return;
          const items: FeedItem[] = (r.data.data?.items ?? []).map((l) => ({
            id: l.id,
            text: `${ACTION_LABELS[l.action] ?? l.action} en ${l.entityType}`,
            user: l.actorName ?? l.user?.fullName ?? '—',
            date: l.createdAt,
          }));
          setActivityFeed({ scope: 'global', items });
        })
        .catch(() => {
          if (!cancelled) setActivityFeed(null);
        });
    } else if (recentProject) {
      api
        .get<ApiResponse<DashboardActivity>>(`/dashboard/${recentProject.id}/activity`)
        .then((r) => {
          if (cancelled) return;
          setActivityFeed({
            scope: 'project',
            projectName: recentProject.name,
            items: activityToFeed(r.data.data).slice(0, 20),
          });
        })
        .catch(() => {
          if (!cancelled) setActivityFeed(null);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [canSeeGlobalAudit, recentProject]);

  const loadMoreProjects = useCallback(async () => {
    if (!projectsCursor) return;
    setLoadingMoreProjects(true);
    try {
      const { data } = await api.get<ApiResponse<PaginatedResult<AuditProject>>>(
        `/projects?limit=${PROJECTS_PAGE}&cursor=${projectsCursor}`,
      );
      setProjects((prev) => [...prev, ...(data.data?.items ?? [])]);
      setProjectsCursor(data.data?.nextCursor ?? null);
    } catch {
      /* el selector conserva lo ya cargado */
    } finally {
      setLoadingMoreProjects(false);
    }
  }, [projectsCursor]);

  // ── Load per-project drill-down ──────────────────────────────────────────
  // allSettled: si una sección falla (RBAC, timeout), el resto se muestra y se
  // informa qué partes no se pudieron cargar.
  const loadProject = useCallback(async (pid: string) => {
    if (!pid) return;
    setLoadingProject(true);
    setProjectPartialError(null);
    const [sumRes, radRes, heatRes, actRes, alrRes, kriRes] = await Promise.allSettled([
      api.get<ApiResponse<DashboardSummary>>(`/dashboard/${pid}/summary`),
      api.get<ApiResponse<DashboardRadarItem[]>>(`/dashboard/${pid}/radar`),
      api.get<ApiResponse<DashboardHeatmap>>(`/dashboard/${pid}/heatmap`),
      api.get<ApiResponse<DashboardActivity>>(`/dashboard/${pid}/activity`),
      api.get<ApiResponse<DashboardAlert[]>>(`/dashboard/${pid}/alerts`),
      api.get<ApiResponse<PaginatedResult<KRI>>>(`/kri?projectId=${pid}&limit=5`),
    ]);
    const failed: string[] = [];
    if (sumRes.status === 'fulfilled') setSummary(sumRes.value.data.data);
    else {
      setSummary(null);
      failed.push('resumen');
    }
    if (radRes.status === 'fulfilled') setRadar(radRes.value.data.data ?? []);
    else {
      setRadar([]);
      failed.push('madurez COSO');
    }
    if (heatRes.status === 'fulfilled') setHeatmap(heatRes.value.data.data);
    else {
      setHeatmap(null);
      failed.push('mapa de calor');
    }
    if (actRes.status === 'fulfilled') setActivity(actRes.value.data.data);
    else {
      setActivity(null);
      failed.push('actividad');
    }
    if (alrRes.status === 'fulfilled') setAlerts(alrRes.value.data.data ?? []);
    else {
      setAlerts([]);
      failed.push('alertas');
    }
    if (kriRes.status === 'fulfilled') setProjectKris(kriRes.value.data.data?.items ?? []);
    else {
      setProjectKris([]);
      failed.push('KRIs');
    }
    setProjectPartialError(
      failed.length === 0
        ? null
        : failed.length === 6
          ? 'No se pudo cargar el detalle del proyecto.'
          : `Algunas secciones no se pudieron cargar: ${failed.join(', ')}.`,
    );
    setLoadingProject(false);
  }, []);

  useEffect(() => {
    if (projectId) loadProject(projectId);
  }, [projectId, loadProject]);

  // ── Derived global metrics ──────────────────────────────────────────────
  const globalMetrics = useMemo(() => {
    const totalProjects = stats?.projectsTotal ?? 0;
    const activeProjects = stats?.projectsByStatus['EN_PROGRESO'] ?? 0;
    const totalClients = stats?.clientsActive ?? 0;
    // Riesgos: totalCount del backend con filtros (no conteo sobre una página).
    const criticalRisks = riskCounts ? riskCounts.critico + riskCounts.alto : null;
    const openRisks = riskCounts ? riskCounts.abierto + riskCounts.mitigacion : null;
    // KRIs: agregados server-side del dashboard ejecutivo (todo el alcance del usuario).
    const kris = executive?.krisByStatus;
    const redKris = kris ? (kris.RED ?? 0) : null;
    const yellowKris = kris ? (kris.YELLOW ?? 0) : null;
    return {
      totalProjects,
      activeProjects,
      totalClients,
      criticalRisks,
      openRisks,
      totalRisks: riskCounts?.total ?? null,
      redKris,
      yellowKris,
    };
  }, [stats, riskCounts, executive]);

  const deadlines = [...(stats?.recentProjects ?? [])]
    .sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime())
    .slice(0, 5);

  const globalFeed = activityFeed?.items ?? [];

  const radarChartData = radar.map((r) => ({
    name: r.componentName.split(' ')[0] ?? r.componentName,
    fullName: r.componentName,
    pct: r.score !== null ? Math.round(r.score * 100) : 0,
  }));

  const selectedProject = projects.find((p) => p.id === projectId);

  // CPO portafolio (del ejecutivo) para el strip de KPIs
  const cpoPct =
    executive?.maturity.cpoPortfolio == null
      ? null
      : Math.round(executive.maturity.cpoPortfolio * 100);
  const nivelLabel = executive
    ? (NIVEL_META[executive.maturity.nivelPortfolio]?.label ?? '—')
    : '—';

  // ── Render ──────────────────────────────────────────────────────────────
  if (loadingGlobal) {
    return (
      <div className="flex items-center justify-center py-24">
        <LoadingSpinner size="lg" />
      </div>
    );
  }
  if (globalError || !stats) {
    return <ErrorMessage message={globalError ?? 'No hay datos'} />;
  }

  return (
    <div className="space-y-6">
      {/* ═══ Header ════════════════════════════════════════════════════════ */}
      <PageHead
        title={`Bienvenido${user?.fullName ? `, ${firstNameOf(user.fullName)}` : ''}`}
        sub="Resumen ejecutivo del sistema y monitoreo de proyectos"
      />

      {/* ═══ Tabs ══════════════════════════════════════════════════════════ */}
      <div
        role="tablist"
        aria-label="Vistas del dashboard"
        className="flex flex-wrap gap-1 border-b"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              role="tab"
              type="button"
              aria-selected={active}
              id={`tab-${t.key}`}
              aria-controls={`panel-${t.key}`}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-[13px] font-medium transition-colors ${
                active
                  ? 'border-[#E8A838] text-[var(--ds-fg)]'
                  : 'border-transparent text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]'
              }`}
            >
              <t.icon className="size-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ╔═══════════════════════════════════════════════════════════════════╗
          ║  TAB 1 — RESUMEN EJECUTIVO                                         ║
          ╚═══════════════════════════════════════════════════════════════════╝ */}
      {tab === 'resumen' && (
        <div role="tabpanel" id="panel-resumen" aria-labelledby="tab-resumen" className="space-y-5">
          {/* KPI strip (lo crítico arriba) */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
            <KpiCard
              label="CPO portafolio"
              value={cpoPct === null ? '—' : `${cpoPct}%`}
              valueColor={cpoColor(executive?.maturity.cpoPortfolio ?? null)}
              sub={nivelLabel}
            />
            <KpiCard
              label="Riesgos críticos/altos"
              value={globalMetrics.criticalRisks ?? '—'}
              valueColor={
                (globalMetrics.criticalRisks ?? 0) > 0 ? 'var(--color-status-red)' : undefined
              }
              sub={
                globalMetrics.openRisks === null
                  ? 'sin datos de riesgos'
                  : `${globalMetrics.openRisks} abiertos de ${globalMetrics.totalRisks ?? 0}`
              }
            />
            <KpiCard
              label="Sobre apetito (ERM)"
              value={ermOverview?.totals.cellsOverAppetite ?? 0}
              valueColor={
                (ermOverview?.totals.cellsOverAppetite ?? 0) > 0
                  ? 'var(--color-status-red)'
                  : undefined
              }
              sub={`${ermOverview?.totals.categoriesOverAppetite ?? 0} categoría(s)`}
            />
            <KpiCard
              label="KRIs en rojo"
              value={globalMetrics.redKris ?? '—'}
              valueColor={(globalMetrics.redKris ?? 0) > 0 ? 'var(--color-status-red)' : undefined}
              sub={
                globalMetrics.yellowKris === null
                  ? 'sin datos de KRIs'
                  : `${globalMetrics.yellowKris} en alerta`
              }
            />
            <KpiCard
              label="Proyectos activos"
              value={globalMetrics.activeProjects}
              sub={`${globalMetrics.totalProjects} totales`}
            />
            <KpiCard
              label="Ciclo COSO a revisar"
              value={executive?.maturity.cicloARevisar ?? 0}
              valueColor={
                (executive?.maturity.cicloARevisar ?? 0) > 0
                  ? 'var(--color-status-yellow)'
                  : undefined
              }
              sub="incoherencias"
            />
          </div>

          {/* Banner madurez COSO — tendencia + métricas únicas */}
          {executive && <MaturityBanner m={executive.maturity} trend={maturityTrend} />}

          {/* Atención (exception-first) + Postura de riesgo */}
          {executive && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <AttentionPanel
                  items={executive.attention}
                  total={executive.attentionTotal}
                  collapsible
                />
              </div>
              <RiskPosturePanel
                risksByLevel={executive.risksByLevel}
                krisByStatus={executive.krisByStatus}
                stacked
              />
            </div>
          )}

          {/* Exposición ERM vs apetito por categoría */}
          <Card>
            <CardInner>
              <div className="mb-3 flex items-center gap-2">
                <Layers className="size-4 text-[var(--ds-primary)]" />
                <SectionLabel>Exposición ERM vs apetito · portafolio</SectionLabel>
              </div>
              <ErmOverviewPanel data={ermOverview} />
            </CardInner>
          </Card>
        </div>
      )}

      {/* ╔═══════════════════════════════════════════════════════════════════╗
          ║  TAB 2 — CARTERA DE PROYECTOS                                      ║
          ╚═══════════════════════════════════════════════════════════════════╝ */}
      {tab === 'cartera' && (
        <div role="tabpanel" id="panel-cartera" aria-labelledby="tab-cartera" className="space-y-5">
          {/* Pipeline global */}
          <Card>
            <CardInner>
              <div className="mb-3 flex items-center justify-between">
                <SectionLabel>Pipeline de proyectos</SectionLabel>
                <span className="text-[11px] text-[var(--ds-fg-muted)]">
                  {globalMetrics.totalProjects} proyectos totales
                </span>
              </div>
              <div className="flex gap-2">
                {PIPELINE_STAGES.map((s, idx) => {
                  const count = stats.projectsByStatus[s] ?? 0;
                  const total = stats.projectsTotal || 1;
                  const pct = Math.round((count / total) * 100);
                  return (
                    <div key={s} className="flex-1 min-w-0">
                      <div className="text-[22px] font-semibold tabular-nums leading-none text-[var(--ds-fg)]">
                        {count}
                      </div>
                      <div className="mt-1 text-[11px] text-[var(--ds-fg-muted)]">
                        {STATUS_LABEL[s]}
                      </div>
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

          {/* Proyectos recientes + Próximos vencimientos */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card>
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
                  <p className="py-6 text-center text-[13px] text-[var(--ds-fg-muted)]">
                    No hay proyectos aún
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {stats.recentProjects.slice(0, 6).map((p) => (
                      <li
                        key={p.id}
                        className="flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-[var(--ds-hover)]"
                      >
                        <div
                          className="flex size-9 shrink-0 items-center justify-center rounded-md"
                          style={{ background: 'rgb(27 58 92 / 0.08)', color: 'var(--ds-primary)' }}
                        >
                          <FolderKanban className="size-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <Link
                            to={`/projects/${p.id}`}
                            className="block truncate text-[13px] font-medium text-[var(--ds-fg)] hover:text-[var(--ds-primary)] hover:underline"
                          >
                            {p.name}
                          </Link>
                          <p className="truncate text-[11.5px] text-[var(--ds-fg-muted)]">
                            {p.client?.businessName ?? '—'}
                          </p>
                        </div>
                        <StatusBadge status={p.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </CardInner>
            </Card>

            <Card>
              <CardInner>
                <SectionLabel>Próximos vencimientos</SectionLabel>
                {deadlines.length === 0 ? (
                  <p className="py-6 text-center text-[13px] text-[var(--ds-fg-muted)]">
                    Sin proyectos
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {deadlines.map((p) => {
                      const end = new Date(p.updatedAt);
                      const daysLeft = Math.ceil((end.getTime() - Date.now()) / 86400000);
                      const isOverdue = daysLeft < 0;
                      return (
                        <li key={p.id} className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <Calendar className="size-3.5 shrink-0 text-[var(--ds-fg-muted)]" />
                            <div className="min-w-0">
                              <Link
                                to={`/projects/${p.id}`}
                                className="block truncate text-[12.5px] font-medium text-[var(--ds-fg)] hover:underline"
                              >
                                {p.name}
                              </Link>
                              <p className="text-[11px] text-[var(--ds-fg-muted)]">
                                {p.client?.businessName ?? '—'}
                              </p>
                            </div>
                          </div>
                          <span
                            className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium"
                            style={{
                              background: isOverdue
                                ? 'rgb(239 68 68 / 0.1)'
                                : 'rgb(245 158 11 / 0.1)',
                              color: isOverdue
                                ? 'var(--color-status-red)'
                                : 'var(--color-status-yellow)',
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

          {/* Mapa de madurez por proyecto */}
          {executive && (
            <Card>
              <CardInner>
                <SectionLabel>Mapa de madurez por proyecto</SectionLabel>
                <PortfolioMaturityMap portfolio={executive.portfolio} />
              </CardInner>
            </Card>
          )}
        </div>
      )}

      {/* ╔═══════════════════════════════════════════════════════════════════╗
          ║  TAB 3 — ANÁLISIS POR PROYECTO (drill-down)                       ║
          ╚═══════════════════════════════════════════════════════════════════╝ */}
      {tab === 'analisis' && (
        <div
          role="tabpanel"
          id="panel-analisis"
          aria-labelledby="tab-analisis"
          className="space-y-5"
        >
          <SectionDivider
            icon={Eye}
            title="Análisis detallado por proyecto"
            sub="Madurez COSO, matriz P×I de riesgos, KRIs y alertas del proyecto seleccionado"
            action={
              <div className="flex items-center gap-2">
                {projectId && (
                  <button
                    type="button"
                    onClick={() => setProjectId('')}
                    className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-[11.5px] text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] transition-colors"
                    style={{ borderColor: 'var(--ds-border)' }}
                  >
                    <X className="size-3" /> Limpiar
                  </button>
                )}
                <div className="w-[280px]">
                  <Select value={projectId} onValueChange={setProjectId}>
                    <SelectTrigger aria-label="Proyecto a analizar">
                      <SelectValue
                        placeholder="Selecciona un proyecto…"
                        displayMap={(v) => {
                          const p = projects.find((pp) => pp.id === v);
                          if (!p) return '';
                          return p.name;
                        }}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {projects.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          <div className="flex flex-col">
                            <span className="font-medium">{p.name}</span>
                            <span className="text-[11px] text-muted-foreground">
                              {p.client?.businessName ?? '—'}
                            </span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {projectsCursor && (
                  <button
                    type="button"
                    onClick={loadMoreProjects}
                    disabled={loadingMoreProjects}
                    className="rounded-md border px-2 py-1.5 text-[11.5px] text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] disabled:opacity-50"
                    style={{ borderColor: 'var(--ds-border)' }}
                  >
                    {loadingMoreProjects ? 'Cargando…' : `Cargar más (${projects.length} cargados)`}
                  </button>
                )}
              </div>
            }
          />

          {!projectId && (
            <Card>
              <CardInner>
                <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                  <div
                    className="flex size-14 items-center justify-center rounded-full"
                    style={{ background: 'rgb(27 58 92 / 0.08)', color: 'var(--ds-primary)' }}
                  >
                    <Building2 className="size-7" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-[var(--ds-fg)]">
                      Selecciona un proyecto para ver el detalle
                    </h3>
                    <p className="mt-1 text-[13px] text-[var(--ds-fg-muted)] max-w-md">
                      Al elegir un proyecto verás su madurez COSO por componente, el mapa de calor
                      de riesgos P×I, KRIs bajo monitoreo, actividad reciente y alertas activas.
                    </p>
                  </div>
                </div>
              </CardInner>
            </Card>
          )}

          {projectId && loadingProject && (
            <div className="flex justify-center py-12">
              <LoadingSpinner />
            </div>
          )}

          {projectId && !loadingProject && (
            <>
              {projectPartialError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border p-3 text-[12.5px]"
                  style={{
                    borderColor: 'var(--color-status-yellow)',
                    background: 'rgb(245 158 11 / 0.08)',
                    color: 'var(--ds-fg)',
                  }}
                >
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[var(--color-status-yellow)]" />
                  <span>{projectPartialError}</span>
                </div>
              )}
              {/* Proyecto seleccionado — banner */}
              {selectedProject && (
                <div
                  className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3"
                  style={{ borderColor: 'var(--ds-border)' }}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="flex size-9 items-center justify-center rounded-md"
                      style={{
                        background: 'rgb(232 168 56 / 0.15)',
                        color: 'var(--color-brand-gold, #E8A838)',
                      }}
                    >
                      <FolderKanban className="size-4" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--ds-fg-subtle)]">
                        Proyecto seleccionado
                      </p>
                      <Link
                        to={`/projects/${selectedProject.id}`}
                        className="text-[14px] font-semibold text-[var(--ds-fg)] hover:underline"
                      >
                        {selectedProject.name}
                      </Link>
                      <span className="text-[12px] text-[var(--ds-fg-muted)]">
                        {' '}
                        · {selectedProject.client?.businessName ?? '—'}
                      </span>
                    </div>
                  </div>
                  <StatusBadge status={selectedProject.status} />
                </div>
              )}

              {/* KPIs del proyecto */}
              {summary && (
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <KpiCard
                    label="Riesgos críticos/altos"
                    value={
                      (summary.risks.byLevel['CRITICO'] ?? 0) + (summary.risks.byLevel['ALTO'] ?? 0)
                    }
                    valueColor={
                      (summary.risks.byLevel['CRITICO'] ?? 0) +
                        (summary.risks.byLevel['ALTO'] ?? 0) >
                      0
                        ? 'var(--color-status-red)'
                        : undefined
                    }
                  />
                  <KpiCard
                    label="KRIs en rojo"
                    value={summary.kris.byStatus['RED'] ?? 0}
                    valueColor={
                      (summary.kris.byStatus['RED'] ?? 0) > 0
                        ? 'var(--color-status-red)'
                        : undefined
                    }
                  />
                  <KpiCard
                    label="Cuestionarios pendientes"
                    value={
                      (summary.instances.byStatus['EN_PROGRESO'] ?? 0) +
                      (summary.instances.byStatus['PENDIENTE_REVISION'] ?? 0)
                    }
                  />
                  <KpiCard
                    label="Alertas activas"
                    value={alerts.length}
                    valueColor={alerts.length > 0 ? 'var(--color-status-yellow)' : undefined}
                  />
                </div>
              )}

              {/* Madurez COSO + Heatmap */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <Card className="lg:col-span-7">
                  <CardInner>
                    <SectionLabel>Madurez COSO por componente</SectionLabel>
                    {radarChartData.length === 0 ? (
                      <div className="flex h-[200px] flex-col items-center justify-center gap-2 text-[var(--ds-fg-muted)]">
                        <Gauge className="size-8 opacity-30" />
                        <p className="text-[13px]">Sin diagnósticos — ejecuta el motor experto.</p>
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={220}>
                        <BarChart
                          data={radarChartData}
                          layout="vertical"
                          margin={{ left: 8, right: 16 }}
                        >
                          <XAxis
                            type="number"
                            domain={[0, 100]}
                            tick={{ fontSize: 11, fill: 'var(--ds-fg-muted)' }}
                            tickFormatter={(v) => `${v}%`}
                          />
                          <YAxis
                            type="category"
                            dataKey="name"
                            tick={{ fontSize: 11, fill: 'var(--ds-fg-muted)' }}
                            width={90}
                          />
                          <Tooltip
                            formatter={(v) => [`${v}%`, 'Madurez']}
                            labelFormatter={(_, p) =>
                              (p[0]?.payload as { fullName: string })?.fullName ?? ''
                            }
                            contentStyle={{
                              background: 'var(--ds-bg-elev)',
                              border: '1px solid var(--ds-border)',
                              borderRadius: 8,
                              fontSize: 12,
                            }}
                          />
                          <Bar dataKey="pct" radius={[0, 4, 4, 0]}>
                            {radarChartData.map((entry) => (
                              <Cell
                                key={entry.name}
                                fill={
                                  entry.pct >= 70
                                    ? 'var(--color-status-green)'
                                    : entry.pct >= 40
                                      ? 'var(--color-status-yellow)'
                                      : 'var(--color-status-red)'
                                }
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </CardInner>
                </Card>

                <Card className="lg:col-span-5">
                  <CardInner>
                    <SectionLabel>Mapa de calor P × I</SectionLabel>
                    {!heatmap || heatmap.risks.length === 0 ? (
                      <div className="flex h-[200px] flex-col items-center justify-center gap-2 text-[var(--ds-fg-muted)]">
                        <AlertOctagon className="size-8 opacity-30" />
                        <p className="text-[13px]">Sin riesgos en este proyecto.</p>
                      </div>
                    ) : (
                      <div>
                        <table className="w-full border-collapse text-center text-[11px]">
                          <thead>
                            <tr>
                              <th className="pb-1 pr-1.5 text-right text-[var(--ds-fg-subtle)] font-normal">
                                P\I
                              </th>
                              {[1, 2, 3, 4, 5].map((i) => (
                                <th
                                  key={i}
                                  className="pb-1 font-semibold text-[var(--ds-fg-muted)]"
                                >
                                  {i}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {[5, 4, 3, 2, 1].map((p) => (
                              <tr key={p}>
                                <td className="pr-1.5 font-semibold text-[var(--ds-fg-muted)]">
                                  {p}
                                </td>
                                {[1, 2, 3, 4, 5].map((i) => {
                                  const count = heatmap.grid[p - 1]?.[i - 1]?.count ?? 0;
                                  return (
                                    <td
                                      key={i}
                                      className={`size-9 rounded-md border border-[var(--ds-bg)] font-bold ${hmClass(p, i)}`}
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
                          <span className="flex items-center gap-1.5">
                            <span className="hm-4 inline-block size-3 rounded" />
                            Crítico
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="hm-3 inline-block size-3 rounded" />
                            Alto
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="hm-2 inline-block size-3 rounded" />
                            Medio
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="hm-0 inline-block size-3 rounded" />
                            Bajo
                          </span>
                        </div>
                      </div>
                    )}
                  </CardInner>
                </Card>
              </div>

              {/* KRIs + Actividad + Alertas */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <Card className="lg:col-span-7">
                  <CardInner>
                    <div className="mb-3 flex items-center justify-between">
                      <SectionLabel>KRIs bajo monitoreo</SectionLabel>
                      <Link
                        to={`/kri?projectId=${projectId}`}
                        className="flex items-center gap-1 text-[12px] font-medium text-[var(--ds-primary)] hover:underline"
                      >
                        Ver todos <ArrowRight className="size-3" />
                      </Link>
                    </div>
                    {projectKris.length === 0 ? (
                      <div className="flex h-[160px] flex-col items-center justify-center gap-2 text-[var(--ds-fg-muted)]">
                        <Gauge className="size-8 opacity-30" />
                        <p className="text-[13px]">Sin KRIs en este proyecto.</p>
                      </div>
                    ) : (
                      <ul className="space-y-4">
                        {projectKris.map((kri) => {
                          const status = kri.latestMeasurement?.status ?? 'GREEN';
                          const value = kri.latestMeasurement?.value ?? 0;
                          const maxVal = Math.max(value, kri.yellowMax * 1.5);
                          return (
                            <li key={kri.id}>
                              <div className="mb-1.5 flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <StatusDot status={status} />
                                  <span className="truncate text-[13px] font-medium text-[var(--ds-fg)]">
                                    {kri.name}
                                  </span>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                  <KriTrendIcon status={status} />
                                  <span className="text-[13px] font-semibold tabular-nums text-[var(--ds-fg)]">
                                    {value}
                                    {kri.unit ? ` ${kri.unit}` : ''}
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

                <Card className="lg:col-span-5">
                  <CardInner>
                    <SectionLabel>Actividad del proyecto</SectionLabel>
                    {!activity ||
                    (activity.auditLogs.length === 0 && activity.transitions.length === 0) ? (
                      <div className="flex h-[140px] flex-col items-center justify-center gap-2 text-[var(--ds-fg-muted)]">
                        <Activity className="size-6 opacity-30" />
                        <p className="text-[12px]">Sin actividad reciente</p>
                      </div>
                    ) : (
                      <ul className="max-h-[200px] space-y-2.5 overflow-y-auto pr-1">
                        {activityToFeed(activity)
                          .slice(0, 10)
                          .map((item) => (
                            <li key={item.id} className="flex items-start gap-2">
                              <div
                                className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full"
                                style={{ background: 'rgb(27 58 92 / 0.08)' }}
                              >
                                <Activity className="size-2.5 text-[var(--ds-primary)]" />
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-[11.5px] text-[var(--ds-fg)]">
                                  {item.text}
                                </p>
                                <p className="truncate text-[10.5px] text-[var(--ds-fg-muted)]">
                                  {firstNameOf(item.user)} · {relativeTime(item.date)}
                                </p>
                              </div>
                            </li>
                          ))}
                      </ul>
                    )}

                    {alerts.length > 0 && (
                      <div
                        className="mt-4 border-t pt-4"
                        style={{ borderColor: 'var(--ds-border)' }}
                      >
                        <SectionLabel>Alertas ({alerts.length})</SectionLabel>
                        <ul className="space-y-2">
                          {alerts.slice(0, 5).map((a, idx) => (
                            <li
                              // biome-ignore lint/suspicious/noArrayIndexKey: Lista de solo lectura sin id estable; no se reordena ni mantiene estado por ítem
                              key={`${a.entityId}-${idx}`}
                              className="flex items-start gap-2 rounded-lg p-2 text-[11.5px]"
                              style={{
                                background:
                                  a.severity === 'critical'
                                    ? 'rgb(239 68 68 / 0.08)'
                                    : 'rgb(245 158 11 / 0.08)',
                                color:
                                  a.severity === 'critical'
                                    ? 'var(--color-status-red)'
                                    : 'var(--color-status-yellow)',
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
      )}

      {/* ╔═══════════════════════════════════════════════════════════════════╗
          ║  TAB 4 — ACTIVIDAD                                                 ║
          ╚═══════════════════════════════════════════════════════════════════╝ */}
      {tab === 'actividad' && (
        <div
          role="tabpanel"
          id="panel-actividad"
          aria-labelledby="tab-actividad"
          className="space-y-5"
        >
          <Card>
            <CardInner>
              <SectionLabel>
                {activityFeed?.scope === 'project'
                  ? `Actividad reciente · proyecto ${activityFeed.projectName ?? ''}`
                  : 'Actividad reciente del sistema'}
              </SectionLabel>
              {activityFeed?.scope === 'project' && (
                <p className="-mt-2 mb-3 text-[11.5px] text-[var(--ds-fg-muted)]">
                  Se muestra la actividad del proyecto más reciente. La bitácora global está
                  disponible para Administradores y Gerentes.
                </p>
              )}
              {globalFeed.length === 0 ? (
                <div className="flex h-[220px] flex-col items-center justify-center gap-2 text-[var(--ds-fg-muted)]">
                  <Shield className="size-8 opacity-30" />
                  <p className="text-[13px]">Sin actividad</p>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {globalFeed.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start gap-3 rounded-lg p-2 transition-colors hover:bg-[var(--ds-hover)]"
                    >
                      <div
                        className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full"
                        style={{ background: 'rgb(27 58 92 / 0.08)' }}
                      >
                        <Activity className="size-3 text-[var(--ds-primary)]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] text-[var(--ds-fg)]">{item.text}</p>
                        <p className="truncate text-[11px] text-[var(--ds-fg-muted)]">
                          {firstNameOf(item.user)} · {relativeTime(item.date)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardInner>
          </Card>
        </div>
      )}
    </div>
  );
}
