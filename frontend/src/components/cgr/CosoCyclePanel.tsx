import { api } from '@lib/api';
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ApiResponse } from '../../types/index.js';

interface CycleComponent {
  componentId: string;
  componentName: string;
  cpo: number | null;
  nivel: string;
  deficiencias: {
    total: number;
    MUY_SIGNIFICATIVAS: number;
    SIGNIFICATIVAS: number;
    NO_SIGNIFICATIVAS: number;
  };
  riesgos: { total: number; BAJO: number; MEDIO: number; ALTO: number; CRITICO: number };
  kri: { total: number; GREEN: number; YELLOW: number; RED: number };
  coherencia: 'OK' | 'REVISAR';
  alertas: string[];
}

interface CosoCycle {
  projectId: string;
  projectName: string;
  components: CycleComponent[];
  resumen: {
    componentes: number;
    aRevisar: number;
    riesgosTotal: number;
    deficienciasTotal: number;
  };
}

const NIVEL_META: Record<string, { label: string; color: string }> = {
  EFICAZ: { label: 'Eficaz', color: '#16a34a' },
  EFICAZ_CON_SALVEDADES: { label: 'Con salvedades', color: '#f59e0b' },
  INEFICAZ: { label: 'Ineficaz', color: '#dc2626' },
  NO_EVALUADO: { label: 'No evaluado', color: 'var(--ds-fg-subtle)' },
};

function cpoColor(cpo: number | null): string {
  if (cpo === null) return 'var(--ds-fg-subtle)';
  if (cpo >= 0.67) return '#16a34a';
  if (cpo >= 0.34) return '#f59e0b';
  return '#dc2626';
}

export function CosoCyclePanel({ projectId }: { projectId: string }) {
  const [data, setData] = useState<CosoCycle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError(false);
    api
      .get<ApiResponse<CosoCycle>>(`/dashboard/${projectId}/coso-cycle`)
      .then((r) => {
        if (r.data.success && r.data.data) setData(r.data.data);
        else setError(true);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [projectId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-[var(--ds-fg-muted)]">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="py-8 text-center text-[13px] text-[var(--ds-fg-muted)]">
        Error al cargar el ciclo COSO
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Resumen */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard label="Componentes" value={data.resumen.componentes} />
        <SummaryCard
          label="A revisar"
          value={data.resumen.aRevisar}
          accent={data.resumen.aRevisar > 0 ? '#dc2626' : undefined}
        />
        <SummaryCard label="Riesgos" value={data.resumen.riesgosTotal} />
        <SummaryCard label="Deficiencias" value={data.resumen.deficienciasTotal} />
      </div>

      <p className="text-[12px] text-[var(--ds-fg-muted)]">
        Cruce por componente: madurez (CPO del motor) · deficiencias · riesgos · KRI. Ordenado por
        componente más débil. La bandera <strong>Revisar</strong> marca incoherencias del ciclo.
      </p>

      {/* Tabla por componente */}
      <div
        className="overflow-x-auto rounded-[12px] border bg-card"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <table className="w-full text-[12.5px]">
          <thead>
            <tr
              className="border-b text-left text-[11px] uppercase tracking-wider text-[var(--ds-fg-muted)]"
              style={{ borderColor: 'var(--ds-border)' }}
            >
              <th className="px-4 py-3 font-medium">Componente</th>
              <th className="px-4 py-3 font-medium">CPO / Nivel</th>
              <th className="px-4 py-3 font-medium">Deficiencias</th>
              <th className="px-4 py-3 font-medium">Riesgos</th>
              <th className="px-4 py-3 font-medium">KRI</th>
              <th className="px-4 py-3 font-medium">Ciclo</th>
            </tr>
          </thead>
          <tbody>
            {data.components.map((c) => {
              const nivel = NIVEL_META[c.nivel] ?? NIVEL_META.NO_EVALUADO;
              return (
                <tr
                  key={c.componentId}
                  className="border-b last:border-0"
                  style={{ borderColor: 'var(--ds-border)' }}
                >
                  <td className="px-4 py-3 font-medium text-[var(--ds-fg)]">{c.componentName}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span
                        className="font-semibold tabular-nums"
                        style={{ color: cpoColor(c.cpo) }}
                      >
                        {c.cpo === null ? '—' : c.cpo.toFixed(2)}
                      </span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                        style={{ background: nivel.color }}
                      >
                        {nivel.label}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Counters
                      total={c.deficiencias.total}
                      parts={[
                        { n: c.deficiencias.MUY_SIGNIFICATIVAS, color: '#dc2626' },
                        { n: c.deficiencias.SIGNIFICATIVAS, color: '#f59e0b' },
                        { n: c.deficiencias.NO_SIGNIFICATIVAS, color: '#16a34a' },
                      ]}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <Counters
                      total={c.riesgos.total}
                      parts={[
                        { n: c.riesgos.CRITICO, color: '#dc2626' },
                        { n: c.riesgos.ALTO, color: '#f97316' },
                        { n: c.riesgos.MEDIO, color: '#f59e0b' },
                        { n: c.riesgos.BAJO, color: '#16a34a' },
                      ]}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <Counters
                      total={c.kri.total}
                      parts={[
                        { n: c.kri.RED, color: '#dc2626' },
                        { n: c.kri.YELLOW, color: '#f59e0b' },
                        { n: c.kri.GREEN, color: '#16a34a' },
                      ]}
                    />
                  </td>
                  <td className="px-4 py-3">
                    {c.coherencia === 'OK' ? (
                      <span
                        className="inline-flex items-center gap-1 text-[var(--color-status-green)]"
                        title="Ciclo coherente"
                      >
                        <CheckCircle2 className="size-4" /> OK
                      </span>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1 text-[var(--color-status-red)]"
                        title={c.alertas.join(' · ')}
                      >
                        <AlertTriangle className="size-4" /> Revisar
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Alertas de coherencia */}
      {data.components.some((c) => c.alertas.length > 0) && (
        <div
          className="rounded-[12px] border p-4"
          style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
        >
          <h4 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
            Alertas del ciclo
          </h4>
          <ul className="space-y-1.5">
            {data.components.flatMap((c) =>
              c.alertas.map((a, i) => (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: Lista de solo lectura sin id estable; no se reordena ni mantiene estado por ítem
                  key={`${c.componentId}-${i}`}
                  className="flex items-start gap-2 text-[12.5px] text-[var(--ds-fg)]"
                >
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-[var(--color-status-red)]" />
                  <span>
                    <strong>{c.componentName}:</strong> {a}
                  </span>
                </li>
              )),
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

function SummaryCard({ label, value, accent }: { label: string; value: number; accent?: string }) {
  return (
    <div
      className="rounded-[12px] border bg-card p-4"
      style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
    >
      <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--ds-fg-muted)]">
        {label}
      </div>
      <div
        className="mt-1 text-[24px] font-semibold tabular-nums"
        style={{ color: accent ?? 'var(--ds-fg)' }}
      >
        {value}
      </div>
    </div>
  );
}

function Counters({ total, parts }: { total: number; parts: { n: number; color: string }[] }) {
  if (total === 0) return <span className="text-[var(--ds-fg-subtle)]">—</span>;
  return (
    <div className="flex items-center gap-1.5">
      <span className="font-semibold tabular-nums text-[var(--ds-fg)]">{total}</span>
      <span className="flex items-center gap-1">
        {parts
          .filter((p) => p.n > 0)
          .map((p, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: El índice es la identidad posicional del elemento (celda/posición fija)
              key={i}
              className="inline-flex items-center gap-0.5 text-[11px] tabular-nums"
              style={{ color: p.color }}
            >
              <span className="inline-block size-2 rounded-full" style={{ background: p.color }} />
              {p.n}
            </span>
          ))}
      </span>
    </div>
  );
}
