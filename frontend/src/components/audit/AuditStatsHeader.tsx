import { KpiCard } from '@components/ui/KpiCard';
import { api } from '@lib/api';
import { Activity } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import type { ApiResponse, AuditStats } from '../../types/index.js';
import { ACTION_LABELS } from './auditMeta';
import { IntegrityBadge } from './IntegrityBadge';

const NAVY = '#1B3A5C';

export function AuditStatsHeader() {
  const [stats, setStats] = useState<AuditStats | null>(null);

  useEffect(() => {
    api
      .get<ApiResponse<AuditStats>>('/audit/stats')
      .then(({ data }) => {
        if (data.data) setStats(data.data);
      })
      .catch(() => {});
  }, []);

  const topAction = stats?.byAction.slice().sort((a, b) => b.count - a.count)[0];
  const topActor = stats?.topActors[0];

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
      <KpiCard
        label="Eventos (30 días)"
        value={stats ? stats.total.toLocaleString('es-BO') : '—'}
        valueColor={NAVY}
        sub={
          <span className="flex items-center gap-1">
            <Activity className="size-3" /> registrados
          </span>
        }
      />
      <KpiCard
        label="Acción más frecuente"
        value={topAction ? ACTION_LABELS[topAction.action] : '—'}
        sub={topAction ? `${topAction.count} veces` : ''}
      />
      <KpiCard
        label="Actor más activo"
        value={
          <span className="truncate text-[15px]">
            {topActor?.actorName ?? topActor?.actorEmail ?? '—'}
          </span>
        }
        sub={topActor ? `${topActor.count} acciones` : ''}
      />
      <div
        className="rounded-[var(--ds-radius-card,14px)] border bg-card p-4"
        style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
      >
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
            Actividad
          </span>
        </div>
        <div className="h-[42px]">
          {stats && stats.byDay.length > 1 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.byDay} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="auditSpark" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={NAVY} stopOpacity={0.4} />
                    <stop offset="100%" stopColor={NAVY} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="day" hide />
                <Tooltip
                  labelFormatter={(d) => String(d)}
                  formatter={(v) => [`${v} eventos`, '']}
                />
                <Area
                  type="monotone"
                  dataKey="count"
                  stroke={NAVY}
                  strokeWidth={2}
                  fill="url(#auditSpark)"
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center text-[11.5px] text-[var(--ds-fg-muted)]">
              Sin actividad reciente
            </div>
          )}
        </div>
        <div className="mt-2">
          <IntegrityBadge />
        </div>
      </div>
    </div>
  );
}
