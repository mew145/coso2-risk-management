import { useCallback, useEffect, useState } from 'react';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { AlertTriangle, BarChart2, CheckCircle, Clock, Shield } from 'lucide-react';
import { api } from '../../lib/api.js';
import type {
  ApiResponse,
  AuditProject,
  DashboardActivity,
  DashboardAlert,
  DashboardHeatmap,
  DashboardRadarItem,
  DashboardSummary,
  PaginatedResult,
} from '../../types/index.js';

// ─── Heatmap helpers ──────────────────────────────────────────────────────────

function cellColor(p: number, i: number): string {
  const score = p * i;
  if (score >= 15) return 'bg-red-600 text-white';
  if (score >= 9) return 'bg-orange-400 text-white';
  if (score >= 4) return 'bg-yellow-300 text-gray-800';
  return 'bg-green-300 text-gray-800';
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({
  label,
  value,
  sub,
  icon: Icon,
  accent,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ElementType;
  accent?: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5 flex items-start gap-4 shadow-sm">
      <div className={`p-2 rounded-lg ${accent ?? 'bg-[#1B3A5C]/10'}`}>
        <Icon className={`w-5 h-5 ${accent ? 'text-white' : 'text-[#1B3A5C]'}`} />
      </div>
      <div>
        <p className="text-sm text-gray-500">{label}</p>
        <p className="text-2xl font-bold text-gray-900">{value}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="bg-[#1B3A5C] px-5 py-3">
        <h3 className="text-white font-semibold text-sm">{title}</h3>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const [projects, setProjects] = useState<AuditProject[]>([]);
  const [projectId, setProjectId] = useState<string>('');

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [radar, setRadar] = useState<DashboardRadarItem[]>([]);
  const [heatmap, setHeatmap] = useState<DashboardHeatmap | null>(null);
  const [activity, setActivity] = useState<DashboardActivity | null>(null);
  const [alerts, setAlerts] = useState<DashboardAlert[]>([]);

  const [loadingProjects, setLoadingProjects] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load projects on mount
  useEffect(() => {
    api
      .get<ApiResponse<PaginatedResult<AuditProject>>>('/projects?limit=50')
      .then(({ data }) => {
        const items = data.data?.items ?? [];
        setProjects(items);
        if (items.length > 0) setProjectId(items[0]!.id);
      })
      .catch(() => setError('Error al cargar los proyectos.'))
      .finally(() => setLoadingProjects(false));
  }, []);

  // Load dashboard data when project changes
  const loadDashboard = useCallback(async (pid: string) => {
    if (!pid) return;
    setLoadingData(true);
    setError(null);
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
    } catch {
      setError('Error al cargar el dashboard.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (projectId) loadDashboard(projectId);
  }, [projectId, loadDashboard]);

  // ─── Merge & sort activity feed ───────────────────────────────────────────

  const feed = [
    ...(activity?.auditLogs.map((l) => ({
      id: l.id,
      kind: 'log' as const,
      text: `${l.action} ${l.entityType}`,
      user: l.user.fullName,
      date: l.createdAt,
    })) ?? []),
    ...(activity?.transitions.map((t) => ({
      id: t.id,
      kind: 'transition' as const,
      text: `${t.fromStatus} → ${t.toStatus}${t.comment ? `: ${t.comment}` : ''}`,
      user: t.user.fullName,
      date: t.createdAt,
    })) ?? []),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  // ─── Render ───────────────────────────────────────────────────────────────

  if (loadingProjects) {
    return (
      <div className="p-8 text-gray-500 text-sm">Cargando proyectos...</div>
    );
  }

  return (
    <div className="p-6 space-y-6 max-w-screen-xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1B3A5C]">Dashboard Ejecutivo</h1>
          <p className="text-sm text-gray-500 mt-0.5">Visión consolidada del proyecto de auditoría</p>
        </div>

        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#1B3A5C] bg-white min-w-[240px]"
        >
          {projects.length === 0 && <option value="">Sin proyectos</option>}
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {loadingData && (
        <div className="text-gray-400 text-sm py-4">Cargando datos del dashboard...</div>
      )}

      {!loadingData && summary && (
        <>
          {/* Project info strip */}
          <div className="bg-[#1B3A5C] text-white rounded-xl px-6 py-4 flex flex-wrap gap-6 text-sm">
            <div>
              <span className="opacity-60">Cliente</span>
              <p className="font-semibold mt-0.5">{summary.project.client.businessName}</p>
            </div>
            <div>
              <span className="opacity-60">Estado</span>
              <p className="font-semibold mt-0.5">{summary.project.status.replace('_', ' ')}</p>
            </div>
            <div>
              <span className="opacity-60">Período</span>
              <p className="font-semibold mt-0.5">
                {new Date(summary.project.evaluationPeriodStart).toLocaleDateString('es-BO')} —{' '}
                {new Date(summary.project.evaluationPeriodEnd).toLocaleDateString('es-BO')}
              </p>
            </div>
            <div>
              <span className="opacity-60">Progreso instancias</span>
              <p className="font-semibold mt-0.5">{summary.instances.progressPct}% aprobadas</p>
            </div>
          </div>

          {/* KPI cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              label="Instancias totales"
              value={summary.instances.total}
              sub={`${summary.instances.byStatus['APROBADO'] ?? 0} aprobadas`}
              icon={CheckCircle}
            />
            <KpiCard
              label="Riesgos críticos/altos"
              value={(summary.risks.byLevel['CRITICO'] ?? 0) + (summary.risks.byLevel['ALTO'] ?? 0)}
              sub={`${summary.risks.total} total`}
              icon={AlertTriangle}
              accent="bg-red-500"
            />
            <KpiCard
              label="KRIs en ROJO"
              value={summary.kris.byStatus['RED'] ?? 0}
              sub={`${summary.kris.total} KRIs activos`}
              icon={Shield}
              accent={summary.kris.byStatus['RED'] ? 'bg-red-500' : 'bg-green-600'}
            />
            <KpiCard
              label="KRIs en AMARILLO"
              value={summary.kris.byStatus['YELLOW'] ?? 0}
              sub={`${summary.kris.byStatus['GREEN'] ?? 0} en verde`}
              icon={Clock}
              accent="bg-[#E8A838]"
            />
          </div>

          {/* Radar + Heatmap */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* COSO Radar */}
            <SectionCard title="Madurez por Componente COSO">
              {radar.length === 0 ? (
                <p className="text-sm text-gray-400">
                  Sin diagnósticos disponibles. Ejecuta el motor experto en al menos una instancia.
                </p>
              ) : (
                <ResponsiveContainer width="100%" height={280}>
                  <RadarChart
                    data={radar.map((r) => ({
                      ...r,
                      scoreDisplay: r.score !== null ? Math.round(r.score * 100) : 0,
                    }))}
                  >
                    <PolarGrid stroke="#e5e7eb" />
                    <PolarAngleAxis
                      dataKey="componentName"
                      tick={{ fontSize: 10, fill: '#374151' }}
                    />
                    <PolarRadiusAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 9, fill: '#9ca3af' }}
                      tickCount={4}
                    />
                    <Radar
                      name="Madurez (%)"
                      dataKey="scoreDisplay"
                      stroke="#1B3A5C"
                      fill="#1B3A5C"
                      fillOpacity={0.35}
                    />
                    <Tooltip
                      formatter={(v) => [`${v ?? 0}%`, 'Madurez']}
                      labelFormatter={(label) => String(label)}
                    />
                  </RadarChart>
                </ResponsiveContainer>
              )}
            </SectionCard>

            {/* Risk Heatmap */}
            <SectionCard title="Mapa de Calor de Riesgos (P × I)">
              {!heatmap || heatmap.risks.length === 0 ? (
                <p className="text-sm text-gray-400">Sin riesgos registrados en este proyecto.</p>
              ) : (
                <div>
                  <div className="overflow-auto">
                    <table className="w-full text-center text-xs border-collapse">
                      <thead>
                        <tr>
                          <th className="p-1 text-gray-400 font-normal text-right pr-2">P\I</th>
                          {[1, 2, 3, 4, 5].map((i) => (
                            <th key={i} className="p-1 text-gray-500 font-semibold">{i}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {[5, 4, 3, 2, 1].map((p) => (
                          <tr key={p}>
                            <td className="pr-2 text-gray-500 font-semibold">{p}</td>
                            {[1, 2, 3, 4, 5].map((i) => {
                              const cell = heatmap.grid[p - 1]?.[i - 1];
                              const count = cell?.count ?? 0;
                              return (
                                <td
                                  key={i}
                                  className={`w-10 h-10 rounded font-bold ${cellColor(p, i)} border border-white`}
                                  title={`P=${p} I=${i}: ${count} riesgo(s)`}
                                >
                                  {count > 0 ? count : ''}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex gap-4 mt-3 text-xs text-gray-600 flex-wrap">
                    <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-600 inline-block" />Crítico (≥15)</span>
                    <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-orange-400 inline-block" />Alto (9-14)</span>
                    <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-yellow-300 inline-block" />Medio (4-8)</span>
                    <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-green-300 inline-block" />Bajo (1-3)</span>
                  </div>
                </div>
              )}
            </SectionCard>
          </div>

          {/* Alerts + Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Alerts */}
            <SectionCard title={`Alertas Activas (${alerts.length})`}>
              {alerts.length === 0 ? (
                <div className="flex items-center gap-2 text-green-700 text-sm">
                  <CheckCircle className="w-4 h-4" />
                  Sin alertas activas — buen estado del proyecto.
                </div>
              ) : (
                <ul className="space-y-2 max-h-64 overflow-y-auto">
                  {alerts.map((a, idx) => (
                    <li
                      key={`${a.entityId}-${idx}`}
                      className={`flex items-start gap-2 p-2 rounded-lg text-sm ${
                        a.severity === 'critical'
                          ? 'bg-red-50 text-red-800'
                          : 'bg-yellow-50 text-yellow-800'
                      }`}
                    >
                      <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                      <span>{a.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>

            {/* Activity Feed */}
            <SectionCard title="Actividad Reciente">
              {feed.length === 0 ? (
                <p className="text-sm text-gray-400">Sin actividad registrada para este proyecto.</p>
              ) : (
                <ul className="space-y-2 max-h-64 overflow-y-auto">
                  {feed.slice(0, 25).map((item) => (
                    <li key={item.id} className="flex items-start gap-2 text-sm">
                      <BarChart2 className="w-4 h-4 text-[#1B3A5C] mt-0.5 flex-shrink-0" />
                      <div>
                        <span className="text-gray-700">{item.text}</span>
                        <span className="text-gray-400 text-xs ml-1">— {item.user}</span>
                        <p className="text-gray-400 text-xs">
                          {new Date(item.date).toLocaleString('es-BO')}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          </div>
        </>
      )}

      {!loadingData && !summary && !error && projectId && (
        <p className="text-sm text-gray-400 py-4">Selecciona un proyecto para ver el dashboard.</p>
      )}
    </div>
  );
}
