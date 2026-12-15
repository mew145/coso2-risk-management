import { api } from '@lib/api';
import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ApiResponse, MetricData, WidgetType } from '../../types/index.js';

const NAVY = '#1B3A5C';
const GOLD = '#E8A838';
const FALLBACK = [
  '#1B3A5C',
  '#E8A838',
  '#3B82F6',
  '#10B981',
  '#7C3AED',
  '#64748B',
  '#F59E0B',
  '#EF4444',
];

export interface WidgetCtx {
  projectId?: string;
  projectIds?: string[];
  clientId?: string;
}

function pairsOf(d: MetricData): Array<{ name: string; value: number }> {
  const s = d.series[0];
  if (!s) return [];
  if (typeof s.data[0] === 'number') {
    return (s.data as number[]).map((v, i) => ({
      name: d.categories?.[i] ?? String(i + 1),
      value: v,
    }));
  }
  return s.data as Array<{ name: string; value: number }>;
}

export function WidgetRenderer({
  metricKey,
  type,
  ctx,
}: {
  metricKey: string;
  type: WidgetType;
  ctx: WidgetCtx;
}) {
  const [data, setData] = useState<MetricData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    const params = new URLSearchParams({ key: metricKey });
    if (ctx.projectId) params.set('projectId', ctx.projectId);
    if (ctx.clientId) params.set('clientId', ctx.clientId);
    if (ctx.projectIds?.length) params.set('projectIds', ctx.projectIds.join(','));
    api
      .get<ApiResponse<MetricData>>(`/report-templates/metric-data?${params}`)
      .then(({ data: res }) => {
        if (active && res.data) setData(res.data);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [metricKey, ctx.projectId, ctx.clientId, ctx.projectIds]);

  if (loading)
    return (
      <Centered>
        <Loader2 className="size-5 animate-spin text-[var(--ds-fg-muted)]" />
      </Centered>
    );
  if (error)
    return (
      <Centered>
        <span className="text-[12px] text-red-500">Error al cargar</span>
      </Centered>
    );
  if (!data || data.empty)
    return (
      <Centered>
        <span className="text-[12px] text-[var(--ds-fg-muted)]">Sin datos</span>
      </Centered>
    );

  // KPI
  if (type === 'kpi') {
    return (
      <div className="flex h-full flex-col items-center justify-center">
        <span className="text-[34px] font-bold tabular-nums" style={{ color: NAVY }}>
          {data.kpi?.value ?? '—'}
        </span>
        {data.kpi?.sublabel && (
          <span className="text-[12px] text-[var(--ds-fg-muted)]">{data.kpi.sublabel}</span>
        )}
      </div>
    );
  }

  if (type === 'pie' || type === 'donut') {
    const pairs = pairsOf(data);
    const colors = data.series[0]?.itemColors ?? FALLBACK;
    return (
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={pairs}
            dataKey="value"
            nameKey="name"
            innerRadius={type === 'donut' ? '50%' : 0}
            outerRadius="80%"
            label={(p: { name?: string }) => p.name ?? ''}
          >
            {pairs.map((_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: El índice es la identidad posicional del elemento (celda/posición fija)
              <Cell key={i} fill={colors[i % colors.length]} />
            ))}
          </Pie>
          <Tooltip />
        </PieChart>
      </ResponsiveContainer>
    );
  }

  if (type === 'radar') {
    const s = data.series[0];
    const rows = (data.categories ?? []).map((c, i) => ({
      subject: c,
      value: typeof s?.data[i] === 'number' ? (s!.data[i] as number) : 0,
    }));
    return (
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={rows} outerRadius="70%">
          <PolarGrid />
          <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10 }} />
          <PolarRadiusAxis domain={[0, data.max ?? 1]} tick={{ fontSize: 9 }} />
          <Radar dataKey="value" stroke={NAVY} fill={NAVY} fillOpacity={0.2} />
          <Tooltip />
        </RadarChart>
      </ResponsiveContainer>
    );
  }

  if (type === 'line') {
    const s = data.series[0];
    const rows = (data.categories ?? []).map((c, i) => ({
      name: c,
      value: typeof s?.data[i] === 'number' ? (s!.data[i] as number) : 0,
    }));
    return (
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 8, right: 12, left: -8, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
          <XAxis dataKey="name" tick={{ fontSize: 10 }} />
          <YAxis domain={[0, data.max ?? 'auto']} tick={{ fontSize: 10 }} />
          <Tooltip />
          <Line type="monotone" dataKey="value" stroke={NAVY} strokeWidth={2.5} dot />
        </LineChart>
      </ResponsiveContainer>
    );
  }

  if (type === 'heatmap' && data.heatmap) {
    const h = data.heatmap;
    const grid: number[][] = Array.from({ length: h.yLabels.length }, () =>
      Array(h.xLabels.length).fill(0),
    );
    for (const [x, y, v] of h.data) if (grid[y]) grid[y]![x] = v;
    const max = h.max ?? 1;
    return (
      <div className="flex h-full flex-col gap-0.5 p-1 text-[9px]">
        {grid.map((row, yi) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: El índice es la identidad posicional del elemento (celda/posición fija)
          <div key={yi} className="flex flex-1 gap-0.5">
            {row.map((v, xi) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: El índice es la identidad posicional del elemento (celda/posición fija)
                key={xi}
                className="flex flex-1 items-center justify-center rounded-sm text-white"
                style={{
                  background: v === 0 ? '#F1F5F9' : `rgba(239,68,68,${0.25 + 0.75 * (v / max)})`,
                  color: v === 0 ? '#94A3B8' : '#fff',
                }}
              >
                {v || ''}
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }

  // bar / table (default)
  const pairs = pairsOf(data);
  const colors = data.series[0]?.itemColors ?? [NAVY];
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={pairs}
        layout={pairs.length > 5 ? 'vertical' : 'horizontal'}
        margin={{ top: 8, right: 12, left: pairs.length > 5 ? 8 : -8, bottom: 4 }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
        {pairs.length > 5 ? (
          <>
            <XAxis type="number" tick={{ fontSize: 10 }} />
            <YAxis type="category" dataKey="name" width={90} tick={{ fontSize: 9 }} />
          </>
        ) : (
          <>
            <XAxis dataKey="name" tick={{ fontSize: 9 }} />
            <YAxis tick={{ fontSize: 10 }} />
          </>
        )}
        <Tooltip />
        <Bar dataKey="value" fill={NAVY} radius={3}>
          {pairs.map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: El índice es la identidad posicional del elemento (celda/posición fija)
            <Cell key={i} fill={colors[i % colors.length] ?? NAVY} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full items-center justify-center">{children}</div>;
}

export { GOLD };
