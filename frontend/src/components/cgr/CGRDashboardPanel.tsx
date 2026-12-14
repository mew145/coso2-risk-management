import { api } from '@lib/api';
import { FileSearch, Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ApiResponse } from '../../types/index.js';

interface CGRDashboard {
  projectId: string;
  projectName: string;
  cpoProject: number | null;
  nivelProject: 'EFICAZ' | 'EFICAZ_CON_SALVEDADES' | 'INEFICAZ' | 'NO_EVALUADO';
  instancesEvaluated: number;
  instancesTotal: number;
  /** false = no están evaluados los 5 componentes (F-6209..F-6213): CPO parcial */
  pciCompleto?: boolean;
  componentesEvaluados?: number;
  formsFaltantes?: string[];
  perInstance: Array<{
    instanceId: string;
    formCode: string;
    name: string;
    cpoSystem: number;
    nivel: string;
  }>;
  byComponent?: Array<{
    componentId: string;
    name: string;
    cpo: number;
    nivel: string;
    deficiencies: number;
  }>;
  deficiencies: {
    total: number;
    significatividad: Record<'MUY_SIGNIFICATIVAS' | 'SIGNIFICATIVAS' | 'NO_SIGNIFICATIVAS', number>;
    tipoDeficiencia: Record<string, number>;
  };
  reportStage: string;
  samplingCount: number;
}

const NIVEL_META: Record<string, { label: string; color: string; bg: string }> = {
  EFICAZ: { label: 'Eficaz', color: 'var(--color-status-green)', bg: 'rgb(16 185 129 / 0.12)' },
  EFICAZ_CON_SALVEDADES: {
    label: 'Eficaz con salvedades',
    color: 'var(--color-status-yellow)',
    bg: 'rgb(245 158 11 / 0.14)',
  },
  INEFICAZ: { label: 'Ineficaz', color: 'var(--color-status-red)', bg: 'rgb(239 68 68 / 0.12)' },
  NO_EVALUADO: { label: 'No evaluado', color: 'var(--ds-fg-subtle)', bg: 'var(--ds-bg-sunken)' },
};

const SIG_META = [
  {
    key: 'MUY_SIGNIFICATIVAS' as const,
    label: 'Muy significativas',
    color: 'var(--color-status-red)',
  },
  { key: 'SIGNIFICATIVAS' as const, label: 'Significativas', color: 'var(--color-status-yellow)' },
  {
    key: 'NO_SIGNIFICATIVAS' as const,
    label: 'No significativas',
    color: 'var(--color-status-green)',
  },
];

const TIPO_LABEL: Record<string, string> = {
  CONTROL_INEXISTENTE: 'Control inexistente',
  CONTROL_NO_DISENADO: 'Control no diseñado',
  CONTROL_MAL_APLICADO: 'Control mal aplicado',
};

export function CGRDashboardPanel({ projectId }: { projectId: string }) {
  const [data, setData] = useState<CGRDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .get<ApiResponse<CGRDashboard>>(`/dashboard/${projectId}/cgr`)
      .then(({ data: res }) => {
        if (!active) return;
        if (res.success && res.data) setData(res.data);
      })
      .catch(() => {
        if (active) setError('Error al cargar el panel CGR');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  if (loading) {
    return (
      <div
        className="flex items-center justify-center rounded-[var(--ds-radius-card,14px)] border bg-card p-8"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <Loader2 className="size-5 animate-spin text-[var(--ds-fg-muted)]" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div
        className="rounded-[var(--ds-radius-card,14px)] border bg-card p-5 text-[13px] text-[var(--ds-fg-muted)]"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        {error ?? 'Sin datos CGR'}
      </div>
    );
  }

  const nivel = NIVEL_META[data.nivelProject] ?? NIVEL_META.NO_EVALUADO!;
  const cpoPct = data.cpoProject !== null ? Math.round(data.cpoProject * 100) : 0;
  const defMax = Math.max(
    1,
    ...SIG_META.map((s) => data.deficiencies.significatividad[s.key] ?? 0),
  );

  return (
    <div className="space-y-4">
      {/* KPI row */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        {/* CPO sistema */}
        <div
          className="rounded-[var(--ds-radius-card,14px)] border bg-card p-4"
          style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
            CPO Proceso de Control Interno
            {data.pciCompleto === false && data.cpoProject !== null ? ' (parcial)' : ''}
          </div>
          <div className="mt-1 text-[28px] font-bold tabular-nums text-[var(--ds-fg)]">
            {data.cpoProject !== null ? data.cpoProject.toFixed(4) : '—'}
          </div>
          <div
            className="mt-2 h-2 w-full overflow-hidden rounded-full"
            style={{ background: 'var(--ds-bg-sunken)' }}
          >
            <div
              className="h-full rounded-full"
              style={{ width: `${cpoPct}%`, background: nivel.color }}
            />
          </div>
          <span
            className="mt-2 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold"
            style={{ background: nivel.bg, color: nivel.color }}
          >
            {nivel.label}
          </span>
          {data.pciCompleto === false && data.cpoProject !== null && (
            <p className="mt-2 text-[11px] text-[var(--color-status-red)]">
              Evaluación incompleta: {data.componentesEvaluados ?? 0} de 5 componentes. Faltan{' '}
              {(data.formsFaltantes ?? []).join(', ') || '—'}.
            </p>
          )}
        </div>

        {/* Instancias evaluadas */}
        <div
          className="rounded-[var(--ds-radius-card,14px)] border bg-card p-4"
          style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
            Instancias evaluadas
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-[28px] font-bold tabular-nums text-[var(--ds-fg)]">
              {data.instancesEvaluated}
            </span>
            <span className="text-[14px] text-[var(--ds-fg-muted)]">/ {data.instancesTotal}</span>
          </div>
          <div className="mt-1 flex items-center gap-1 text-[11.5px] text-[var(--ds-fg-muted)]">
            <ShieldCheck className="size-3.5" /> con motor CGR
          </div>
        </div>

        {/* Deficiencias */}
        <div
          className="rounded-[var(--ds-radius-card,14px)] border bg-card p-4"
          style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
            Deficiencias
          </div>
          <div className="mt-1 text-[28px] font-bold tabular-nums text-[var(--ds-fg)]">
            {data.deficiencies.total}
          </div>
          <div className="mt-1 text-[11.5px] text-[var(--ds-fg-muted)]">documentadas</div>
        </div>

        {/* Muestreos */}
        <div
          className="rounded-[var(--ds-radius-card,14px)] border bg-card p-4"
          style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
            Muestreos
          </div>
          <div className="mt-1 text-[28px] font-bold tabular-nums text-[var(--ds-fg)]">
            {data.samplingCount}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[11.5px] text-[var(--ds-fg-muted)]">
            <FileSearch className="size-3.5" /> pruebas § 6.3
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Deficiencias por significatividad */}
        <div
          className="rounded-[var(--ds-radius-card,14px)] border bg-card p-5"
          style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
        >
          <h4 className="mb-3 text-[13px] font-semibold text-[var(--ds-fg)]">
            Deficiencias por significatividad (Tabla Nº 6)
          </h4>
          <div className="space-y-2.5">
            {SIG_META.map((s) => {
              const n = data.deficiencies.significatividad[s.key] ?? 0;
              return (
                <div key={s.key}>
                  <div className="mb-1 flex items-center justify-between text-[12px]">
                    <span className="text-[var(--ds-fg-muted)]">{s.label}</span>
                    <span className="font-semibold tabular-nums text-[var(--ds-fg)]">{n}</span>
                  </div>
                  <div
                    className="h-2 w-full overflow-hidden rounded-full"
                    style={{ background: 'var(--ds-bg-sunken)' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${(n / defMax) * 100}%`, background: s.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Tipo de deficiencia (Tabla Nº 5) */}
        <div
          className="rounded-[var(--ds-radius-card,14px)] border bg-card p-5"
          style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
        >
          <h4 className="mb-3 text-[13px] font-semibold text-[var(--ds-fg)]">
            Tipo de deficiencia (Tabla Nº 5)
          </h4>
          <div className="space-y-2">
            {Object.entries(TIPO_LABEL).map(([k, label]) => (
              <div
                key={k}
                className="flex items-center justify-between border-b py-1.5 last:border-0"
                style={{ borderColor: 'var(--ds-border)' }}
              >
                <span className="text-[12.5px] text-[var(--ds-fg-muted)]">{label}</span>
                <span className="text-[13px] font-semibold tabular-nums text-[var(--ds-fg)]">
                  {data.deficiencies.tipoDeficiencia[k] ?? 0}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* CPO por componente (breakdown ampliado) */}
      {data.byComponent && data.byComponent.length > 0 && (
        <div
          className="rounded-[var(--ds-radius-card,14px)] border bg-card p-5"
          style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
        >
          <h4 className="mb-3 text-[13px] font-semibold text-[var(--ds-fg)]">
            CPO por componente · deficiencias{' '}
            <span className="font-normal text-[var(--ds-fg-muted)]">(más débiles primero)</span>
          </h4>
          <div className="space-y-2.5">
            {data.byComponent.map((c) => {
              const m = NIVEL_META[c.nivel] ?? NIVEL_META.NO_EVALUADO!;
              return (
                <div key={c.componentId}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-[12px]">
                    <span className="min-w-0 truncate text-[var(--ds-fg-muted)]">{c.name}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      {c.deficiencies > 0 && (
                        <span
                          className="rounded-full px-1.5 py-0.5 text-[10.5px] font-medium"
                          style={{
                            background: 'rgb(239 68 68 / 0.12)',
                            color: 'var(--color-status-red)',
                          }}
                        >
                          {c.deficiencies} def.
                        </span>
                      )}
                      <span className="font-semibold tabular-nums" style={{ color: m.color }}>
                        {c.cpo.toFixed(4)}
                      </span>
                    </span>
                  </div>
                  <div
                    className="h-2 w-full overflow-hidden rounded-full"
                    style={{ background: 'var(--ds-bg-sunken)' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.round(c.cpo * 100)}%`, background: m.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* CPO por instancia */}
      {data.perInstance.length > 0 && (
        <div
          className="rounded-[var(--ds-radius-card,14px)] border bg-card p-5"
          style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
        >
          <h4 className="mb-3 text-[13px] font-semibold text-[var(--ds-fg)]">
            CPO por cuestionario
          </h4>
          <div className="space-y-2.5">
            {data.perInstance.map((pi) => {
              const m = NIVEL_META[pi.nivel] ?? NIVEL_META.NO_EVALUADO!;
              return (
                <div key={pi.instanceId}>
                  <div className="mb-1 flex items-center justify-between text-[12px]">
                    <span className="text-[var(--ds-fg-muted)]">
                      <span className="font-mono text-[var(--ds-fg)]">{pi.formCode}</span> ·{' '}
                      {pi.name}
                    </span>
                    <span className="font-semibold tabular-nums" style={{ color: m.color }}>
                      {pi.cpoSystem.toFixed(4)}
                    </span>
                  </div>
                  <div
                    className="h-2 w-full overflow-hidden rounded-full"
                    style={{ background: 'var(--ds-bg-sunken)' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.round(pi.cpoSystem * 100)}%`, background: m.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
