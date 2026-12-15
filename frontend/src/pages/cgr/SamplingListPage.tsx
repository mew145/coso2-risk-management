import { fmtPct, formCodeBase, SAMPLING_TYPE_LABEL } from '@components/cgr/cgrLabels';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { PageHead } from '@components/ui/PageHead';
import { api } from '@lib/api';
import { Layers3, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ApiResponse, PaginatedResult } from '../../types/index.js';

type Num = number | string | null;

interface SamplingRow {
  id: string;
  instanceId: string;
  type: 'CRITERIO' | 'ESTADISTICO';
  universo: number;
  muestra: number;
  riesgoAceptacion: Num;
  confianza: Num;
  errorTolerable: Num;
  numeroDesvios: number | null;
  desvioMuestra: Num;
  limiteSuperior: Num;
  conclusion: 'ACEPTABLE' | 'INACEPTABLE' | null;
  metodologia: string;
  control: { numero: string | null; text: string } | null;
  instance?: {
    project?: { id: string; name: string } | null;
    template?: { formCode: string; name: string } | null;
  } | null;
}

const PAGE_SIZE = 25;
const selectCls =
  'rounded-lg border bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]';

/** Vista global de solo lectura de procedimientos de muestreo (G/CE-018 v2 §6.4). */
export default function SamplingListPage() {
  const [items, setItems] = useState<SamplingRow[]>([]);
  const [total, setTotal] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState('');
  const [conclusion, setConclusion] = useState('');

  const fetchPage = useCallback(
    async (cursor: string | null) => {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE) });
      if (cursor) qs.set('cursor', cursor);
      if (type) qs.set('type', type);
      if (conclusion) qs.set('conclusion', conclusion);
      const { data } = await api.get<ApiResponse<PaginatedResult<SamplingRow>>>(
        `/sampling?${qs.toString()}`,
      );
      return data.data ?? { items: [], nextCursor: null, totalCount: 0 };
    },
    [type, conclusion],
  );

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    fetchPage(null)
      .then((p) => {
        if (!alive) return;
        setItems(p.items);
        setNextCursor(p.nextCursor);
        setTotal(p.totalCount);
      })
      .catch(() => {
        if (alive) setError('Error al cargar los procedimientos de muestreo.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [fetchPage]);

  const loadMore = async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const p = await fetchPage(nextCursor);
      setItems((prev) => [...prev, ...p.items]);
      setNextCursor(p.nextCursor);
    } catch {
      setError('Error al cargar más procedimientos.');
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHead
        title="Procedimientos de Muestreo"
        sub={`Vista consolidada (solo lectura) · ${total} procedimiento(s) · G/CE-018 v2 §6.4`}
      />

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
          Tipo
          <select
            aria-label="Filtrar por tipo de muestreo"
            value={type}
            onChange={(e) => setType(e.target.value)}
            className={selectCls}
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <option value="">Todos</option>
            <option value="CRITERIO">{SAMPLING_TYPE_LABEL.CRITERIO}</option>
            <option value="ESTADISTICO">{SAMPLING_TYPE_LABEL.ESTADISTICO}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
          Conclusión
          <select
            aria-label="Filtrar por conclusión"
            value={conclusion}
            onChange={(e) => setConclusion(e.target.value)}
            className={selectCls}
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <option value="">Todas</option>
            <option value="ACEPTABLE">Aceptable</option>
            <option value="INACEPTABLE">Inaceptable</option>
          </select>
        </label>
      </div>

      {loading ? (
        <div className="p-6">
          <LoadingSpinner size="lg" />
        </div>
      ) : error ? (
        <ErrorMessage message={error} />
      ) : items.length === 0 ? (
        <div
          className="rounded-[var(--ds-radius-card,14px)] border bg-card p-8 text-center"
          style={{ borderColor: 'var(--ds-border)' }}
        >
          <Layers3 className="mx-auto mb-3 size-8 text-[var(--ds-fg-subtle)]" />
          <p className="text-[13px] text-[var(--ds-fg-muted)]">
            No hay procedimientos de muestreo con los filtros seleccionados.
          </p>
        </div>
      ) : (
        <div
          className="overflow-x-auto rounded-[var(--ds-radius-card,14px)] border bg-card"
          style={{ borderColor: 'var(--ds-border)' }}
        >
          <table className="w-full text-left text-[12.5px]">
            <thead style={{ background: '#1B3A5C', color: 'white' }}>
              <tr>
                {[
                  'Proyecto',
                  'Cuestionario',
                  'Control',
                  'Tipo',
                  'Universo',
                  'Muestra',
                  'Riesgo acept.',
                  'Desvío máx.',
                  'Desvíos',
                  'Lím. superior',
                  'Conclusión',
                ].map((h) => (
                  <th
                    key={h}
                    scope="col"
                    className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((s) => (
                <tr
                  key={s.id}
                  className="border-t align-top"
                  style={{ borderColor: 'var(--ds-border)' }}
                >
                  <td className="px-3 py-2">
                    {s.instance?.project ? (
                      <Link className="hover:underline" to={`/projects/${s.instance.project.id}`}>
                        {s.instance.project.name}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <Link
                      className="hover:underline"
                      to={`/questionnaires/instances/${s.instanceId}/sampling`}
                    >
                      {formCodeBase(s.instance?.template?.formCode) || '—'}
                    </Link>
                  </td>
                  <td className="max-w-[280px] px-3 py-2">
                    {s.control ? (
                      `${s.control.numero ? `${s.control.numero} · ` : ''}${s.control.text}`
                    ) : (
                      <span className="text-[var(--ds-fg-subtle)]">No vinculado</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {s.type === 'ESTADISTICO' ? 'Estadístico' : 'A criterio'}
                  </td>
                  <td className="px-3 py-2 text-right">{s.universo.toLocaleString('es-BO')}</td>
                  <td className="px-3 py-2 text-right">{s.muestra.toLocaleString('es-BO')}</td>
                  <td className="px-3 py-2 text-right">{fmtPct(s.riesgoAceptacion)}</td>
                  <td className="px-3 py-2 text-right">{fmtPct(s.errorTolerable)}</td>
                  <td className="px-3 py-2 text-right">
                    {s.numeroDesvios ?? '—'}
                    {s.desvioMuestra != null ? ` (${fmtPct(s.desvioMuestra)})` : ''}
                  </td>
                  <td className="px-3 py-2 text-right">{fmtPct(s.limiteSuperior)}</td>
                  <td className="px-3 py-2">
                    {s.conclusion ? (
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          background:
                            s.conclusion === 'ACEPTABLE'
                              ? 'rgb(16 185 129 / 0.12)'
                              : 'rgb(239 68 68 / 0.12)',
                          color:
                            s.conclusion === 'ACEPTABLE'
                              ? 'var(--color-status-green)'
                              : 'var(--color-status-red)',
                        }}
                      >
                        {s.conclusion === 'ACEPTABLE' ? 'Aceptable' : 'Inaceptable'}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {nextCursor && !loading && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            onClick={loadMore}
            disabled={loadingMore}
            aria-label="Cargar más procedimientos de muestreo"
          >
            {loadingMore && <Loader2 className="mr-2 size-4 animate-spin" />} Cargar más
          </Button>
        </div>
      )}
    </div>
  );
}
