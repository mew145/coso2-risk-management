import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Card, CardContent } from '@components/ui/card';
import { api } from '@lib/api';
import { Scale } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ApiResponse, ObjectiveCategory } from '../../types/index.js';

/** Respuesta de GET /appetite/:clientId/comparison (lectura informativa). */
interface ClientAppetiteComparison {
  scope: string;
  byCategory: Array<{
    category: ObjectiveCategory;
    maxResidualScore: number;
    appetiteMaxExposureScore: number | null;
    withinAppetite: boolean | null;
    solapamiento: boolean;
    projects: number;
  }>;
  breakdown: Array<{
    category: ObjectiveCategory;
    projectId: string;
    projectName: string;
    evaluationPeriod: { start: string; end: string };
    maxResidualScore: number;
  }>;
}

const CATEGORY_LABEL: Record<ObjectiveCategory, string> = {
  ESTRATEGICO: 'Estratégico',
  OPERATIVO: 'Operativo',
  REPORTE: 'Reporte',
  CUMPLIMIENTO: 'Cumplimiento',
};

function WithinBadge({ within }: { within: boolean | null }) {
  const css =
    within === null
      ? {
          bg: 'rgb(100 116 139 / 0.12)',
          color: 'var(--color-status-slate)',
          label: 'Sin apetito definido',
        }
      : within
        ? {
            bg: 'rgb(16 185 129 / 0.12)',
            color: 'var(--color-status-green)',
            label: 'Dentro del apetito',
          }
        : {
            bg: 'rgb(239 68 68 / 0.12)',
            color: 'var(--color-status-red)',
            label: 'Excede el apetito',
          };
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-medium"
      style={{ background: css.bg, color: css.color }}
    >
      {css.label}
    </span>
  );
}

/**
 * Comparación exposición residual vs apetito por categoría (solo lectura).
 * Regla del backend: escala 1-25 vs 1-25 por MÁXIMO, proyectos activos del cliente.
 */
export function AppetiteComparisonTable({ clientId }: { clientId: string }) {
  const [data, setData] = useState<ClientAppetiteComparison | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .get<ApiResponse<ClientAppetiteComparison>>(`/appetite/${clientId}/comparison`)
      .then((r) => {
        if (!cancelled) setData(r.data.data ?? null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message;
        setError(msg ?? 'Error al cargar la comparación exposición vs apetito');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex items-start gap-2">
          <Scale className="mt-0.5 size-4 text-[#1B3A5C] dark:text-[#E8A838]" />
          <div>
            <h3 className="font-semibold text-foreground">Exposición residual vs apetito</h3>
            <p className="text-xs text-muted-foreground">
              {data?.scope ??
                'Proyectos activos del cliente. Máximo residual (1-25) frente al máximo de exposición aceptado (1-25).'}
            </p>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-6">
            <LoadingSpinner size="sm" />
          </div>
        ) : error ? (
          <ErrorMessage message={error} />
        ) : !data || data.byCategory.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">
            Aún no hay riesgos vinculados a objetivos en proyectos activos de esta empresa.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">
                  Comparación de exposición residual frente al apetito por categoría
                </caption>
                <thead>
                  <tr className="border-b bg-muted/50 text-left">
                    <th scope="col" className="px-4 py-2.5 font-medium text-muted-foreground">
                      Categoría
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-2.5 text-right font-medium text-muted-foreground"
                    >
                      Máx. residual
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-2.5 text-right font-medium text-muted-foreground"
                    >
                      Apetito (máx.)
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-medium text-muted-foreground">
                      Estado
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-2.5 text-right font-medium text-muted-foreground"
                    >
                      Proyectos
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.byCategory.map((c) => (
                    <tr key={c.category} className="border-b last:border-b-0">
                      <td className="px-4 py-2.5 font-medium text-foreground">
                        {CATEGORY_LABEL[c.category] ?? c.category}
                        {c.solapamiento && (
                          <span
                            className="ml-2 rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                            style={{ background: 'rgb(232 168 56 / 0.18)', color: '#1B3A5C' }}
                            title="Hay proyectos de esta categoría con periodos de evaluación que se cruzan"
                          >
                            Periodos solapados
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{c.maxResidualScore}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {c.appetiteMaxExposureScore ?? '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <WithinBadge within={c.withinAppetite} />
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{c.projects}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {data.breakdown.length > 0 && (
              <details className="rounded-lg border px-4 py-2 text-sm">
                <summary className="cursor-pointer text-[13px] font-medium text-foreground">
                  Desglose por proyecto
                </summary>
                <ul className="mt-2 space-y-1.5">
                  {data.breakdown.map((b) => (
                    <li
                      key={`${b.category}-${b.projectId}`}
                      className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]"
                    >
                      <span className="min-w-0">
                        <span className="text-muted-foreground">
                          {CATEGORY_LABEL[b.category] ?? b.category} ·{' '}
                        </span>
                        <Link
                          to={`/projects/${b.projectId}`}
                          className="text-[#1B3A5C] hover:underline dark:text-[#E8A838]"
                        >
                          {b.projectName}
                        </Link>
                        <span className="text-muted-foreground">
                          {' '}
                          ({b.evaluationPeriod.start} — {b.evaluationPeriod.end})
                        </span>
                      </span>
                      <span className="tabular-nums font-semibold">{b.maxResidualScore}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
