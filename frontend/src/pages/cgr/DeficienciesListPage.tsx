import {
  type DeficiencyType,
  fmtDate,
  formCodeBase,
  SIG_META,
  type Significatividad,
  TIPO_DEFICIENCIA_LABEL,
} from '@components/cgr/cgrLabels';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { PageHead } from '@components/ui/PageHead';
import { api } from '@lib/api';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ApiResponse, PaginatedResult } from '../../types/index.js';

interface DeficiencyRow {
  id: string;
  instanceId: string;
  numero: number | null;
  titulo: string;
  deficiencyType: DeficiencyType;
  significatividad: Significatividad;
  recomendacion: string | null;
  recomendacionAceptada: boolean | null;
  fechaImplantacion: string | null;
  component?: { name: string } | null;
  factor?: { name: string } | null;
  instance?: {
    project?: { id: string; name: string } | null;
    template?: { formCode: string } | null;
  } | null;
  createdAt: string;
}

const PAGE_SIZE = 25;
const selectCls =
  'rounded-lg border bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]';

/** Vista global de solo lectura de deficiencias CGR (todas las instancias accesibles). */
export default function DeficienciesListPage() {
  const [items, setItems] = useState<DeficiencyRow[]>([]);
  const [total, setTotal] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sig, setSig] = useState('');
  const [tipo, setTipo] = useState('');
  const [aceptada, setAceptada] = useState('');
  const [hasta, setHasta] = useState('');

  const fetchPage = useCallback(
    async (cursor: string | null) => {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE) });
      if (cursor) qs.set('cursor', cursor);
      if (sig) qs.set('significatividad', sig);
      if (tipo) qs.set('deficiencyType', tipo);
      if (aceptada) qs.set('recomendacionAceptada', aceptada);
      if (hasta) qs.set('fechaImplantacionHasta', hasta);
      const { data } = await api.get<ApiResponse<PaginatedResult<DeficiencyRow>>>(
        `/deficiencies?${qs.toString()}`,
      );
      return data.data ?? { items: [], nextCursor: null, totalCount: 0 };
    },
    [sig, tipo, aceptada, hasta],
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
        if (alive) setError('Error al cargar las deficiencias.');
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
      setError('Error al cargar más deficiencias.');
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHead
        title="Deficiencias de Control Interno"
        sub={`Vista consolidada (solo lectura) · ${total} deficiencia(s) · G/CE-018 v2 §7.2.2 y seguimiento §7.4`}
      />

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
          Significatividad
          <select
            aria-label="Filtrar por significatividad"
            value={sig}
            onChange={(e) => setSig(e.target.value)}
            className={selectCls}
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <option value="">Todas</option>
            {(Object.keys(SIG_META) as Significatividad[]).map((k) => (
              <option key={k} value={k}>
                {SIG_META[k].label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
          Tipo (Tabla Nº 5)
          <select
            aria-label="Filtrar por tipo de deficiencia"
            value={tipo}
            onChange={(e) => setTipo(e.target.value)}
            className={selectCls}
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <option value="">Todos</option>
            {(
              [
                'CONTROL_INEXISTENTE',
                'CONTROL_NO_DISENADO',
                'CONTROL_MAL_APLICADO',
              ] as DeficiencyType[]
            ).map((k) => (
              <option key={k} value={k}>
                {TIPO_DEFICIENCIA_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
          Recomendación
          <select
            aria-label="Filtrar por aceptación de la recomendación"
            value={aceptada}
            onChange={(e) => setAceptada(e.target.value)}
            className={selectCls}
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <option value="">Todas</option>
            <option value="SI">Aceptada</option>
            <option value="NO">No aceptada</option>
            <option value="PENDIENTE">Pendiente</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ds-fg-muted)]">
          Implantación hasta
          <input
            aria-label="Implantación comprometida hasta"
            type="date"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            className={selectCls}
            style={{ borderColor: 'var(--ds-border)' }}
          />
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
          <ShieldAlert className="mx-auto mb-3 size-8 text-[var(--ds-fg-subtle)]" />
          <p className="text-[13px] text-[var(--ds-fg-muted)]">
            No hay deficiencias con los filtros seleccionados.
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
                  'N°',
                  'Proyecto',
                  'Componente / factor',
                  'Deficiencia',
                  'Tipo',
                  'Significatividad',
                  'Recomendación',
                  'Implantación',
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
              {items.map((d) => {
                const m = SIG_META[d.significatividad];
                return (
                  <tr
                    key={d.id}
                    className="border-t align-top"
                    style={{ borderColor: 'var(--ds-border)' }}
                  >
                    <td className="px-3 py-2 font-bold" style={{ color: '#1B3A5C' }}>
                      {d.numero != null ? `H${d.numero}` : '—'}
                    </td>
                    <td className="px-3 py-2">
                      {d.instance?.project ? (
                        <Link
                          className="underline-offset-2 hover:underline"
                          to={`/projects/${d.instance.project.id}`}
                        >
                          {d.instance.project.name}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div>
                        {formCodeBase(d.instance?.template?.formCode)} {d.component?.name ?? '—'}
                      </div>
                      {d.factor && (
                        <div className="text-[11.5px] text-[var(--ds-fg-muted)]">
                          {d.factor.name}
                        </div>
                      )}
                    </td>
                    <td className="max-w-[360px] px-3 py-2">
                      <Link
                        to={`/questionnaires/instances/${d.instanceId}/deficiencies`}
                        className="hover:underline"
                      >
                        {d.titulo}
                      </Link>
                    </td>
                    <td className="px-3 py-2">{TIPO_DEFICIENCIA_LABEL[d.deficiencyType]}</td>
                    <td className="px-3 py-2">
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{ background: m.bg, color: m.color }}
                      >
                        {m.label}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {d.recomendacionAceptada === true
                        ? 'Aceptada'
                        : d.recomendacionAceptada === false
                          ? 'No aceptada'
                          : 'Pendiente'}
                      {!d.recomendacion?.trim() && (
                        <div className="text-[11px] text-[var(--color-status-red)]">
                          Sin recomendación
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">{fmtDate(d.fechaImplantacion)}</td>
                  </tr>
                );
              })}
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
            aria-label="Cargar más deficiencias"
          >
            {loadingMore && <Loader2 className="mr-2 size-4 animate-spin" />} Cargar más
          </Button>
        </div>
      )}
    </div>
  );
}
