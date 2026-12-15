import { AuditDetailDrawer } from '@components/audit/AuditDetailDrawer';
import { AuditStatsHeader } from '@components/audit/AuditStatsHeader';
import { AuditTimeline } from '@components/audit/AuditTimeline';
import {
  ACTION_BADGE,
  ACTION_LABELS,
  ALL_ACTIONS,
  ENTITY_TYPES,
} from '@components/audit/auditMeta';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { FilterBar } from '@components/ui/FilterBar';
import { Input } from '@components/ui/input';
import { PageHead } from '@components/ui/PageHead';
import { api } from '@lib/api';
import { downloadFile } from '@lib/download';
import { toast, toastError } from '@lib/toast';
import { cn } from '@lib/utils';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  GitCommitVertical,
  List,
  Loader2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { ApiResponse, AuditLog, PaginatedResult } from '../../types/index.js';

interface Filters {
  entityType: string;
  action: string;
  actorEmail: string;
  dateFrom: string;
  dateTo: string;
}
const EMPTY: Filters = { entityType: '', action: '', actorEmail: '', dateFrom: '', dateTo: '' };
const LIMIT = 25;

// Pura (solo depende de LIMIT): a nivel de módulo para no ser dependencia de useCallback.
const buildParams = (active: Filters, cursor?: string) => {
  const p = new URLSearchParams({ limit: String(LIMIT) });
  if (cursor) p.set('cursor', cursor);
  if (active.entityType) p.set('entityType', active.entityType);
  if (active.action) p.set('action', active.action);
  if (active.actorEmail) p.set('actorEmail', active.actorEmail);
  if (active.dateFrom) p.set('dateFrom', new Date(active.dateFrom).toISOString());
  if (active.dateTo) {
    const d = new Date(active.dateTo);
    d.setHours(23, 59, 59, 999);
    p.set('dateTo', d.toISOString());
  }
  return p;
};

export default function AuditLogPage() {
  const [items, setItems] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  // Pila de cursores de las páginas anteriores ('' = primera página) + cursor de la página actual.
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [currentCursor, setCurrentCursor] = useState<string>('');
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [view, setView] = useState<'table' | 'timeline'>('timeline');
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const [exporting, setExporting] = useState<'xlsx' | 'csv' | null>(null);
  const [entityCtx, setEntityCtx] = useState<{ type: string; id: string } | null>(null);

  const fetchPage = useCallback(async (cursor: string | undefined, active: Filters) => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<PaginatedResult<AuditLog>>>(
        `/audit?${buildParams(active, cursor)}`,
      );
      if (data.success && data.data) {
        setItems(data.data.items);
        setNextCursor(data.data.nextCursor);
        setTotalCount(data.data.totalCount);
      }
    } catch {
      setError('Error al cargar registros de auditoría.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPage(undefined, EMPTY);
  }, [fetchPage]);

  const apply = (next: Filters) => {
    setApplied(next);
    setFilters(next);
    setCursorStack([]);
    setCurrentCursor('');
    setEntityCtx(null);
    fetchPage(undefined, next);
  };
  const goNext = () => {
    if (!nextCursor) return;
    setCursorStack((p) => [...p, currentCursor]);
    setCurrentCursor(nextCursor);
    fetchPage(nextCursor, applied);
  };
  const goPrev = () => {
    const s = [...cursorStack];
    const prev = s.pop() ?? '';
    setCursorStack(s);
    setCurrentCursor(prev);
    fetchPage(prev || undefined, applied);
  };

  // Detalle: se muestra de inmediato con la fila de la lista y se refresca con
  // GET /audit/:id (registro completo: valores previos/nuevos, hash, metadata).
  const openDetail = async (log: AuditLog) => {
    setSelected(log);
    try {
      const { data } = await api.get<ApiResponse<AuditLog>>(`/audit/${log.id}`);
      if (data.success && data.data) {
        setSelected((cur) => (cur?.id === log.id ? data.data! : cur));
      }
    } catch (err) {
      toastError(err, 'No se pudo cargar el detalle del registro');
    }
  };

  const openEntityHistory = async (type: string, id: string) => {
    setSelected(null);
    setLoading(true);
    setEntityCtx({ type, id });
    try {
      const { data } = await api.get<ApiResponse<PaginatedResult<AuditLog>>>(
        `/audit/entity/${type}/${id}?limit=100`,
      );
      if (data.data) {
        setItems(data.data.items);
        setNextCursor(null);
        setTotalCount(data.data.totalCount);
      }
    } catch {
      setError('Error al cargar el historial de la entidad.');
    } finally {
      setLoading(false);
    }
  };
  const exitEntityHistory = () => {
    setEntityCtx(null);
    apply(applied);
  };

  const exportLogs = async (format: 'xlsx' | 'csv') => {
    setExporting(format);
    try {
      const p = buildParams(applied);
      p.set('format', format);
      p.delete('limit');
      p.delete('cursor');
      await downloadFile(
        `/audit/export?${p}`,
        `auditoria-${new Date().toISOString().slice(0, 10)}.${format}`,
      );
      toast.success(`Exportación ${format.toUpperCase()} completada`);
    } catch (err) {
      toastError(err, 'Error al exportar');
    } finally {
      setExporting(null);
    }
  };

  const page = cursorStack.length + 1;

  return (
    <div className="space-y-5">
      <PageHead
        title="Trazabilidad"
        sub="Registro inmutable y verificable de toda actividad del sistema (cadena de hashes — COSO II)"
      />

      <AuditStatsHeader />

      {entityCtx ? (
        <div
          className="flex items-center gap-3 rounded-xl border bg-card px-4 py-2.5"
          style={{ borderColor: 'var(--ds-border)' }}
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={exitEntityHistory}
            className="h-8 gap-1.5 text-[13px]"
          >
            <ArrowLeft className="size-4" /> Volver
          </Button>
          <span className="text-[13px] text-[var(--ds-fg-muted)]">
            Historial de <span className="font-semibold text-[var(--ds-fg)]">{entityCtx.type}</span>{' '}
            · <span className="font-mono text-[11.5px]">{entityCtx.id.slice(0, 12)}…</span>
          </span>
        </div>
      ) : (
        <FilterBar
          search={filters.actorEmail}
          onSearch={(v) => setFilters((f) => ({ ...f, actorEmail: v }))}
          placeholder="Buscar por correo del actor…"
          chips={[
            { label: 'Todas', value: '' },
            ...ALL_ACTIONS.map((a) => ({ label: ACTION_LABELS[a], value: a })),
          ]}
          activeChip={filters.action}
          onChip={(v) => apply({ ...filters, action: v })}
          actions={
            <>
              <label htmlFor="audit-entity-filter" className="sr-only">
                Filtrar por tipo de entidad
              </label>
              <select
                id="audit-entity-filter"
                aria-label="Filtrar por tipo de entidad"
                value={filters.entityType}
                onChange={(e) => apply({ ...filters, entityType: e.target.value })}
                className="h-9 rounded-md border bg-card px-2 text-[13px]"
                style={{ borderColor: 'var(--ds-border)' }}
              >
                <option value="">Toda entidad</option>
                {ENTITY_TYPES.map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </select>
              <Input
                type="date"
                aria-label="Fecha desde"
                value={filters.dateFrom}
                onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                className="h-9 w-[140px] text-[12px]"
              />
              <Input
                type="date"
                aria-label="Fecha hasta"
                value={filters.dateTo}
                onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                className="h-9 w-[140px] text-[12px]"
              />
              <Button
                size="sm"
                onClick={() => apply(filters)}
                className="h-9 bg-[#1B3A5C] text-[13px] text-white hover:bg-[#15304f]"
              >
                Aplicar
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => exportLogs('xlsx')}
                disabled={exporting !== null}
                className="h-9 gap-1.5 text-[13px]"
              >
                {exporting === 'xlsx' ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Download className="size-4" />
                )}
                XLSX
              </Button>
              <Button
                size="sm"
                variant="outline"
                aria-label="Exportar CSV"
                onClick={() => exportLogs('csv')}
                disabled={exporting !== null}
                className="h-9 gap-1.5 text-[13px]"
              >
                CSV
              </Button>
            </>
          }
        />
      )}

      {/* Toggle vista */}
      {!entityCtx && (
        <div className="flex items-center justify-between">
          <span className="text-[12.5px] text-[var(--ds-fg-muted)]">
            {totalCount.toLocaleString('es-BO')} registros
          </span>
          <div
            className="flex gap-1 rounded-lg border p-0.5"
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <button
              type="button"
              aria-pressed={view === 'timeline'}
              onClick={() => setView('timeline')}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px]',
                view === 'timeline' ? 'bg-[#1B3A5C] text-white' : 'text-[var(--ds-fg-muted)]',
              )}
            >
              <GitCommitVertical className="size-3.5" />
              Línea de tiempo
            </button>
            <button
              type="button"
              aria-pressed={view === 'table'}
              onClick={() => setView('table')}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px]',
                view === 'table' ? 'bg-[#1B3A5C] text-white' : 'text-[var(--ds-fg-muted)]',
              )}
            >
              <List className="size-3.5" />
              Tabla
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <LoadingSpinner size="md" />
        </div>
      ) : error ? (
        <ErrorMessage message={error} />
      ) : items.length === 0 ? (
        <p className="py-12 text-center text-[13px] text-[var(--ds-fg-muted)]">
          No hay registros para los filtros aplicados.
        </p>
      ) : view === 'timeline' || entityCtx ? (
        <div className="rounded-xl border bg-card p-4" style={{ borderColor: 'var(--ds-border)' }}>
          <AuditTimeline items={items} onSelect={openDetail} />
        </div>
      ) : (
        <div
          className="overflow-hidden rounded-xl border bg-card"
          style={{ borderColor: 'var(--ds-border)' }}
        >
          <table className="w-full text-[13px]">
            <thead>
              <tr
                className="border-b text-left text-[11px] uppercase tracking-wide text-[var(--ds-fg-subtle)]"
                style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
              >
                <th className="px-4 py-2.5 font-medium">Fecha</th>
                <th className="px-4 py-2.5 font-medium">Actor</th>
                <th className="px-4 py-2.5 font-medium">Acción</th>
                <th className="px-4 py-2.5 font-medium">Entidad</th>
                <th className="px-4 py-2.5 font-medium">IP</th>
                <th className="px-4 py-2.5 font-medium">#</th>
              </tr>
            </thead>
            <tbody>
              {items.map((log) => (
                <tr
                  key={log.id}
                  onClick={() => openDetail(log)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openDetail(log);
                    }
                  }}
                  tabIndex={0}
                  aria-label={`Ver detalle del registro ${ACTION_LABELS[log.action]} en ${log.entityType}`}
                  className="cursor-pointer border-b last:border-0 hover:bg-[var(--ds-hover)]"
                  style={{ borderColor: 'var(--ds-border)' }}
                >
                  <td className="px-4 py-2.5 text-[12px] text-[var(--ds-fg-muted)]">
                    {new Date(log.createdAt).toLocaleString('es-BO')}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="text-[12.5px] font-medium text-[var(--ds-fg)]">
                      {log.actorName ?? log.user?.fullName ?? '—'}
                    </div>
                    <div className="text-[11px] text-[var(--ds-fg-subtle)]">
                      {log.actorEmail ?? log.user?.email ?? ''}
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-medium',
                        ACTION_BADGE[log.action],
                      )}
                    >
                      {ACTION_LABELS[log.action]}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-[12.5px] text-[var(--ds-fg)]">
                    {log.entityType}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11.5px] text-[var(--ds-fg-muted)]">
                    {log.ipAddress ?? '—'}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--ds-fg-subtle)]">
                    {log.seq ?? '·'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Paginación (solo modo lista normal) */}
      {!entityCtx && items.length > 0 && (
        <div className="flex items-center justify-between">
          <span className="text-[12px] text-[var(--ds-fg-muted)]">Página {page}</span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={cursorStack.length === 0}
              onClick={goPrev}
              className="h-8 gap-1 text-[12px]"
            >
              <ChevronLeft className="size-4" />
              Anterior
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!nextCursor}
              onClick={goNext}
              className="h-8 gap-1 text-[12px]"
            >
              Siguiente
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}

      <AuditDetailDrawer
        log={selected}
        onClose={() => setSelected(null)}
        onEntityHistory={openEntityHistory}
      />
    </div>
  );
}
