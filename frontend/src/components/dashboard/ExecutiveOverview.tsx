import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Clock,
  FileWarning,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MaturityTrend } from '../../types/index.js';

// ─── Shape del endpoint /dashboard/executive ──────────────────────────────────

export interface Executive {
  maturity: {
    cpoPortfolio: number | null;
    nivelPortfolio: string;
    projectsEvaluated: number;
    projectsTotal: number;
    componentsIneficaz: number;
    deficienciasMuySig: number;
    cicloARevisar: number;
  };
  risksByLevel: Record<string, number>;
  krisByStatus: Record<string, number>;
  attention: {
    id: string;
    type: string;
    severity: 'high' | 'med';
    title: string;
    detail: string;
    link: string;
  }[];
  attentionTotal: number;
  portfolio: {
    projectId: string;
    name: string;
    status: string;
    reportStage: string;
    cpo: number | null;
    nivel: string;
    componentsTotal: number;
    componentsIneficaz: number;
    aRevisar: number;
  }[];
}

export const NIVEL_META: Record<string, { label: string; color: string }> = {
  EFICAZ: { label: 'Eficaz', color: '#16a34a' },
  EFICAZ_CON_SALVEDADES: { label: 'Eficaz con salvedades', color: '#f59e0b' },
  INEFICAZ: { label: 'Ineficaz', color: '#dc2626' },
  NO_EVALUADO: { label: 'No evaluado', color: '#94a3b8' },
};

const ATTENTION_ICON: Record<string, React.ElementType> = {
  VENCIDO: Clock,
  KRI: TrendingDown,
  CICLO: Activity,
  DEFICIENCIA: FileWarning,
};

export function cpoColor(cpo: number | null): string {
  if (cpo === null) return '#94a3b8';
  if (cpo >= 0.67) return '#16a34a';
  if (cpo >= 0.34) return '#f59e0b';
  return '#dc2626';
}

// ─── Banner de madurez COSO (CPO portafolio) ──────────────────────────────────

export function MaturityBanner({
  m,
  trend,
}: {
  m: Executive['maturity'];
  trend: MaturityTrend | null;
}) {
  const hasSeries = !!trend && trend.points.length >= 2;
  const latestPct = trend?.latestCpo == null ? null : Math.round(trend.latestCpo * 100);

  return (
    <div
      className="relative overflow-hidden rounded-[16px] p-6 text-white"
      style={{ background: 'linear-gradient(120deg, #1B3A5C 0%, #244b73 55%, #2c5a8a 100%)' }}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)',
          backgroundSize: '26px 26px',
        }}
      />
      <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        {/* Tendencia de madurez (gestión a gestión) */}
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#E8A838]">
            Tendencia de madurez · gestión a gestión
          </div>
          {hasSeries ? (
            <>
              <div className="mt-2 flex items-end gap-3">
                <span className="text-[30px] font-bold leading-none tabular-nums">
                  {latestPct === null ? '—' : `${latestPct}%`}
                </span>
                <span className="mb-1 text-[12px] text-white/60">
                  CPO · gestión {trend!.latestPeriod}
                </span>
                <DeltaPill delta={trend!.delta} />
              </div>
              <div className="mt-3 h-[64px] w-full max-w-[440px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={trend!.points}
                    margin={{ top: 6, right: 10, bottom: 0, left: 0 }}
                  >
                    <YAxis hide domain={[0, 1]} />
                    <XAxis
                      dataKey="period"
                      tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.55)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(v) => [`${Math.round(Number(v) * 100)}%`, 'CPO']}
                      labelFormatter={(l) => `Gestión ${l}`}
                      contentStyle={{
                        background: '#0f2640',
                        border: '1px solid rgba(255,255,255,0.15)',
                        borderRadius: 8,
                        fontSize: 12,
                        color: '#fff',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="cpo"
                      stroke="#E8A838"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: '#E8A838', strokeWidth: 0 }}
                      activeDot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </>
          ) : (
            <p className="mt-2 max-w-[360px] text-[12.5px] leading-relaxed text-white/70">
              Serie histórica insuficiente — se necesitan ≥2 gestiones evaluadas con el motor para
              mostrar la tendencia de madurez del portafolio.
            </p>
          )}
        </div>

        {/* Métricas únicas (no presentes en la tira de KPIs) */}
        <div className="grid grid-cols-2 gap-3">
          <MetricTile
            label="Componentes ineficaces"
            value={m.componentsIneficaz}
            icon={ShieldAlert}
            alert={m.componentsIneficaz > 0}
          />
          <MetricTile
            label="Defic. muy significativas"
            value={m.deficienciasMuySig}
            icon={FileWarning}
            alert={m.deficienciasMuySig > 0}
          />
        </div>
      </div>
    </div>
  );
}

function DeltaPill({ delta }: { delta: number | null }) {
  if (delta === null) return null;
  const pp = Math.round(delta * 100);
  const up = pp >= 0;
  return (
    <span
      className="mb-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold"
      style={{
        background: up ? 'rgba(22,163,74,0.25)' : 'rgba(220,38,38,0.25)',
        color: up ? '#86efac' : '#fca5a5',
      }}
      title="Variación vs la gestión anterior"
    >
      {up ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
      {up ? '+' : ''}
      {pp} pp
    </span>
  );
}

// ─── Triage "Requiere atención" (exception-first) ─────────────────────────────

export function AttentionPanel({
  items,
  total,
  collapsible = false,
}: {
  items: Executive['attention'];
  total: number;
  collapsible?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const shown = collapsible && !expanded ? items.slice(0, 5) : items;

  return (
    <div
      className="rounded-[14px] border bg-card"
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      <div
        className="flex items-center justify-between border-b px-5 py-3"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <div className="flex items-center gap-2">
          <AlertTriangle className="size-4 text-[var(--color-status-red)]" />
          <h3 className="text-[13px] font-semibold uppercase tracking-[0.04em] text-[var(--ds-fg)]">
            Requiere atención
          </h3>
        </div>
        {total > 0 && (
          <span className="rounded-full bg-[var(--color-status-red)]/12 px-2.5 py-0.5 text-[11px] font-bold text-[var(--color-status-red)]">
            {total}
          </span>
        )}
      </div>
      {items.length === 0 ? (
        <div className="px-5 py-8 text-center text-[13px] text-[var(--ds-fg-muted)]">
          Todo en orden — sin pendientes críticos
        </div>
      ) : (
        <>
          <ul
            className="max-h-[340px] divide-y overflow-y-auto"
            style={{ borderColor: 'var(--ds-border)' }}
          >
            {shown.map((a) => {
              const Icon = ATTENTION_ICON[a.type] ?? AlertTriangle;
              const color =
                a.severity === 'high' ? 'var(--color-status-red)' : 'var(--color-status-yellow)';
              return (
                <li key={a.id}>
                  <Link
                    to={a.link}
                    className="flex items-start gap-3 px-5 py-2.5 transition-colors hover:bg-[var(--ds-hover)]"
                  >
                    <span
                      className="mt-0.5 rounded-md p-1.5"
                      style={{ background: `color-mix(in srgb, ${color} 12%, transparent)` }}
                    >
                      <Icon className="size-3.5" style={{ color }} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-medium text-[var(--ds-fg)]">
                        {a.title}
                      </div>
                      <div className="truncate text-[11.5px] text-[var(--ds-fg-muted)]">
                        {a.detail}
                      </div>
                    </div>
                    <ArrowRight className="mt-1 size-3.5 shrink-0 text-[var(--ds-fg-subtle)]" />
                  </Link>
                </li>
              );
            })}
          </ul>
          {collapsible && total > 5 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="w-full border-t px-5 py-2.5 text-[12px] font-medium text-[var(--ds-primary)] transition-colors hover:bg-[var(--ds-hover)]"
              style={{ borderColor: 'var(--ds-border)' }}
            >
              {expanded ? 'Ver menos' : `Ver todos (${total})`}
            </button>
          )}
        </>
      )}
    </div>
  );
}

// ─── Postura de riesgo (distribuciones) ───────────────────────────────────────

export function RiskPosturePanel({
  risksByLevel,
  krisByStatus,
  stacked = false,
}: {
  risksByLevel: Record<string, number>;
  krisByStatus: Record<string, number>;
  stacked?: boolean;
}) {
  return (
    <div className={stacked ? 'space-y-5' : 'grid grid-cols-1 gap-5 sm:grid-cols-2'}>
      <DonutCard
        title="Riesgos por nivel"
        data={[
          { name: 'Crítico', value: risksByLevel.CRITICO ?? 0, color: '#dc2626' },
          { name: 'Alto', value: risksByLevel.ALTO ?? 0, color: '#f97316' },
          { name: 'Medio', value: risksByLevel.MEDIO ?? 0, color: '#f59e0b' },
          { name: 'Bajo', value: risksByLevel.BAJO ?? 0, color: '#16a34a' },
        ]}
      />
      <DonutCard
        title="KRI · semáforo"
        data={[
          { name: 'Crítico', value: krisByStatus.RED ?? 0, color: '#dc2626' },
          { name: 'Alerta', value: krisByStatus.YELLOW ?? 0, color: '#f59e0b' },
          { name: 'Normal', value: krisByStatus.GREEN ?? 0, color: '#16a34a' },
        ]}
      />
    </div>
  );
}

// ─── Mapa de madurez por proyecto ─────────────────────────────────────────────

export function PortfolioMaturityMap({ portfolio }: { portfolio: Executive['portfolio'] }) {
  if (portfolio.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-[var(--ds-fg-muted)]">
        <Activity className="size-8 opacity-30" />
        <p className="text-[13px]">Sin proyectos evaluados aún.</p>
      </div>
    );
  }
  return (
    <div className="space-y-2.5">
      {portfolio.map((p) => {
        const pct = p.cpo === null ? 0 : Math.round(p.cpo * 100);
        const color = cpoColor(p.cpo);
        return (
          <Link
            key={p.projectId}
            to={`/projects/${p.projectId}`}
            className="group flex items-center gap-3"
          >
            <span className="w-48 shrink-0 truncate text-[12.5px] font-medium text-[var(--ds-fg)] group-hover:text-[var(--ds-primary)]">
              {p.name}
            </span>
            <div
              className="relative h-5 flex-1 overflow-hidden rounded-md"
              style={{ background: 'var(--ds-bg-sunken)' }}
            >
              <div
                className="h-full rounded-md transition-all"
                style={{ width: `${Math.max(pct, 2)}%`, background: color }}
              />
              <span
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[10.5px] font-bold tabular-nums"
                style={{ color: pct > 12 ? '#fff' : 'var(--ds-fg-muted)' }}
              >
                {p.cpo === null ? 's/d' : p.cpo.toFixed(2)}
              </span>
            </div>
            <span className="w-20 shrink-0 text-right text-[11px] text-[var(--ds-fg-muted)]">
              {p.aRevisar > 0 ? `${p.aRevisar} a revisar` : '—'}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

// ─── Helpers internos ─────────────────────────────────────────────────────────

function MetricTile({
  label,
  value,
  icon: Icon,
  alert,
}: {
  label: string;
  value: number;
  icon: React.ElementType;
  alert: boolean;
}) {
  return (
    <div className="rounded-xl bg-white/10 p-3 backdrop-blur-sm">
      <Icon className="size-4 text-white/70" />
      <div
        className="mt-2 text-[22px] font-bold leading-none tabular-nums"
        style={{ color: alert ? '#fca5a5' : '#fff' }}
      >
        {value}
      </div>
      <div className="mt-1 text-[10.5px] leading-tight text-white/60">{label}</div>
    </div>
  );
}

function DonutCard({
  title,
  data,
}: {
  title: string;
  data: { name: string; value: number; color: string }[];
}) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const active = data.filter((d) => d.value > 0);
  return (
    <div
      className="rounded-[14px] border bg-card p-4"
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ds-fg-muted)]">
        {title}
      </h4>
      <div className="flex items-center gap-4">
        <div className="relative size-[88px] shrink-0">
          {total === 0 ? (
            <div
              className="flex size-full items-center justify-center rounded-full border-4 text-[11px] text-[var(--ds-fg-subtle)]"
              style={{ borderColor: 'var(--ds-bg-sunken)' }}
            >
              —
            </div>
          ) : (
            <>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={active}
                    dataKey="value"
                    innerRadius={26}
                    outerRadius={42}
                    paddingAngle={2}
                    stroke="none"
                  >
                    {active.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-[18px] font-bold tabular-nums text-[var(--ds-fg)]">
                  {total}
                </span>
              </div>
            </>
          )}
        </div>
        <ul className="flex-1 space-y-1">
          {data.map((d) => (
            <li key={d.name} className="flex items-center justify-between text-[11.5px]">
              <span className="flex items-center gap-1.5 text-[var(--ds-fg-muted)]">
                <span
                  className="inline-block size-2 rounded-full"
                  style={{ background: d.color }}
                />
                {d.name}
              </span>
              <span className="font-semibold tabular-nums text-[var(--ds-fg)]">{d.value}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
