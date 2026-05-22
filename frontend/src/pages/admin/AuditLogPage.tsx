import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Loader2, Search, X } from 'lucide-react';
import { api } from '@lib/api';
import { downloadFile } from '@lib/download';
import { toast, toastError } from '@lib/toast';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { PageHead } from '@components/ui/PageHead';
import type { ApiResponse, AuditAction, AuditLog, PaginatedResult } from '../../types/index.js';

const ACTION_LABELS: Record<AuditAction, string> = {
  CREATE: 'Creación',
  UPDATE: 'Actualización',
  DELETE: 'Eliminación',
  LOGIN: 'Inicio sesión',
  LOGOUT: 'Cierre sesión',
  LOGIN_FAILED: 'Login fallido',
  ACCOUNT_LOCKED: 'Cuenta bloqueada',
  EXPORT: 'Exportación',
};

const ACTION_COLORS: Record<AuditAction, string> = {
  CREATE:         'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
  UPDATE:         'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  DELETE:         'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  LOGIN:          'bg-slate-100 text-slate-600 dark:bg-slate-800/50 dark:text-slate-400',
  LOGOUT:         'bg-slate-100 text-slate-600 dark:bg-slate-800/50 dark:text-slate-400',
  LOGIN_FAILED:   'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  ACCOUNT_LOCKED: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  EXPORT:         'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
};

const AUDIT_ACTIONS: AuditAction[] = [
  'CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT',
  'LOGIN_FAILED', 'ACCOUNT_LOCKED', 'EXPORT',
];

const ENTITY_TYPES = [
  'User', 'Client', 'AuditProject', 'QuestionnaireInstance',
  'QuestionnaireTemplate', 'Risk', 'KRI', 'ExpertDiagnosis', 'Report',
];

interface Filters {
  entityType: string;
  action: string;
  dateFrom: string;
  dateTo: string;
}

const EMPTY_FILTERS: Filters = { entityType: '', action: '', dateFrom: '', dateTo: '' };

export default function AuditLogPage() {
  const [items, setItems] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<Filters>(EMPTY_FILTERS);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'xlsx' | 'csv' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const LIMIT = 25;

  const fetchPage = useCallback(async (cursor: string | undefined, active: Filters) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: String(LIMIT) });
      if (cursor) params.set('cursor', cursor);
      if (active.entityType) params.set('entityType', active.entityType);
      if (active.action) params.set('action', active.action);
      if (active.dateFrom) params.set('dateFrom', new Date(active.dateFrom).toISOString());
      if (active.dateTo) {
        const d = new Date(active.dateTo);
        d.setHours(23, 59, 59, 999);
        params.set('dateTo', d.toISOString());
      }

      const { data } = await api.get<ApiResponse<PaginatedResult<AuditLog>>>(
        `/audit?${params.toString()}`,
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
    fetchPage(undefined, EMPTY_FILTERS);
  }, [fetchPage]);

  const applyFilters = () => {
    setCursorStack([]);
    setAppliedFilters(filters);
    fetchPage(undefined, filters);
  };

  const clearFilters = () => {
    const empty = EMPTY_FILTERS;
    setFilters(empty);
    setAppliedFilters(empty);
    setCursorStack([]);
    fetchPage(undefined, empty);
  };

  const goNext = () => {
    if (!nextCursor) return;
    setCursorStack((prev) => [...prev, items[0]?.id ?? '']);
    fetchPage(nextCursor, appliedFilters);
  };

  const goPrev = () => {
    const stack = [...cursorStack];
    stack.pop();
    setCursorStack(stack);
    fetchPage(stack[stack.length - 1], appliedFilters);
  };

  const hasActiveFilters = Object.values(appliedFilters).some(Boolean);
  const page = cursorStack.length + 1;

  const exportLogs = async (format: 'xlsx' | 'csv') => {
    setExporting(format);
    setExportError(null);
    try {
      const params = new URLSearchParams({ format });
      if (appliedFilters.entityType) params.set('entityType', appliedFilters.entityType);
      if (appliedFilters.action) params.set('action', appliedFilters.action);
      if (appliedFilters.dateFrom) params.set('dateFrom', new Date(appliedFilters.dateFrom).toISOString());
      if (appliedFilters.dateTo) {
        const d = new Date(appliedFilters.dateTo);
        d.setHours(23, 59, 59, 999);
        params.set('dateTo', d.toISOString());
      }
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadFile(`/audit/export?${params.toString()}`, `auditoria-${stamp}.${format}`);
      toast.success(`Exportación ${format.toUpperCase()} completada`);
    } catch (err) {
      setExportError('Error al exportar los registros.');
      toastError(err, 'Error al exportar los registros');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHead
        title="Trazabilidad"
        sub="Registro completo de todas las acciones del sistema (COSO II — Control de actividades)"
      />

      {/* Filters panel */}
      <div
        className="rounded-xl border p-5"
        style={{
          background: 'var(--ds-bg-elev)',
          borderColor: 'var(--ds-border)',
        }}
      >
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ds-fg-subtle)]">
          Filtros
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1">
            <label className="text-[11.5px] text-[var(--ds-fg-muted)]">Tipo de entidad</label>
            <select
              value={filters.entityType}
              onChange={(e) => setFilters((f) => ({ ...f, entityType: e.target.value }))}
              className="h-[34px] rounded-lg border px-3 text-[13px] focus:outline-none focus:ring-2"
              style={{
                background: 'var(--ds-bg)',
                borderColor: 'var(--ds-border)',
                color: 'var(--ds-fg)',
              }}
            >
              <option value="">Todos</option>
              {ENTITY_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11.5px] text-[var(--ds-fg-muted)]">Acción</label>
            <select
              value={filters.action}
              onChange={(e) => setFilters((f) => ({ ...f, action: e.target.value }))}
              className="h-[34px] rounded-lg border px-3 text-[13px] focus:outline-none focus:ring-2"
              style={{
                background: 'var(--ds-bg)',
                borderColor: 'var(--ds-border)',
                color: 'var(--ds-fg)',
              }}
            >
              <option value="">Todas</option>
              {AUDIT_ACTIONS.map((a) => (
                <option key={a} value={a}>{ACTION_LABELS[a]}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11.5px] text-[var(--ds-fg-muted)]">Desde</label>
            <Input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
              className="h-[34px] text-[13px]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11.5px] text-[var(--ds-fg-muted)]">Hasta</label>
            <Input
              type="date"
              value={filters.dateTo}
              onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
              className="h-[34px] text-[13px]"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            onClick={applyFilters}
            className="h-8 gap-1.5 rounded-lg bg-[#1B3A5C] px-3 text-[12.5px] text-white hover:bg-[#15304d]"
          >
            <Search className="size-3.5" />
            Buscar
          </Button>
          {hasActiveFilters && (
            <Button
              variant="outline"
              onClick={clearFilters}
              className="h-8 gap-1.5 rounded-lg px-3 text-[12.5px]"
            >
              <X className="size-3.5" />
              Limpiar
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button
              variant="outline"
              disabled={exporting !== null}
              onClick={() => exportLogs('xlsx')}
              className="h-8 gap-1.5 rounded-lg px-3 text-[12.5px]"
            >
              {exporting === 'xlsx' ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
              Exportar XLSX
            </Button>
            <Button
              variant="outline"
              disabled={exporting !== null}
              onClick={() => exportLogs('csv')}
              className="h-8 gap-1.5 rounded-lg px-3 text-[12.5px]"
            >
              {exporting === 'csv' ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
              Exportar CSV
            </Button>
          </div>
        </div>
        {exportError && (
          <p className="mt-2 text-[11.5px] text-red-600">{exportError}</p>
        )}
      </div>

      {/* Table card */}
      <div
        className="overflow-hidden rounded-xl border"
        style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
      >
        {/* Table header */}
        <div
          className="flex items-center justify-between px-5 py-3.5 border-b"
          style={{ background: 'var(--ds-bg-sunken)', borderColor: 'var(--ds-border)' }}
        >
          <span className="text-[13px] font-medium text-[var(--ds-fg)]">
            Registros
            {!loading && (
              <span className="ml-2 text-[12px] font-normal text-[var(--ds-fg-muted)]">
                ({totalCount.toLocaleString('es-BO')} total)
              </span>
            )}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <LoadingSpinner size="sm" />
          </div>
        ) : error ? (
          <div className="p-5">
            <ErrorMessage message={error} />
          </div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[var(--ds-fg-muted)]">
            No hay registros con los filtros seleccionados.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr
                    className="border-b"
                    style={{ background: 'var(--ds-bg-sunken)', borderColor: 'var(--ds-border)' }}
                  >
                    <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">Fecha</th>
                    <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">Usuario</th>
                    <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">Acción</th>
                    <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">Entidad</th>
                    <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">ID</th>
                    <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">IP</th>
                    <th className="px-4 py-3 text-right text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((log) => (
                    <>
                      <tr
                        key={log.id}
                        className="cursor-pointer border-b transition-colors hover:bg-[var(--ds-hover)]"
                        style={{ borderColor: 'var(--ds-border)' }}
                        onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                      >
                        <td className="px-4 py-3 text-[12px] text-[var(--ds-fg-muted)] whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString('es-BO', {
                            year: 'numeric', month: '2-digit', day: '2-digit',
                            hour: '2-digit', minute: '2-digit',
                          })}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[var(--ds-fg)]">{log.user.fullName}</div>
                          <div className="text-[11.5px] text-[var(--ds-fg-muted)]">{log.user.email}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11.5px] font-medium ${ACTION_COLORS[log.action]}`}>
                            {ACTION_LABELS[log.action]}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px] text-[var(--ds-fg-muted)]">{log.entityType}</td>
                        <td className="px-4 py-3 font-mono text-[12px] text-[var(--ds-fg-subtle)]">
                          {log.entityId.slice(0, 8)}…
                        </td>
                        <td className="px-4 py-3 text-[12px] text-[var(--ds-fg-muted)]">
                          {log.ipAddress ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="cursor-pointer text-[12px] font-medium text-[#1B3A5C] underline dark:text-[#8ab3dc]">
                            {expandedId === log.id ? 'Ocultar' : 'Ver cambios'}
                          </span>
                        </td>
                      </tr>
                      {expandedId === log.id && (
                        <tr key={`${log.id}-detail`}>
                          <td
                            colSpan={7}
                            className="border-b px-6 py-4"
                            style={{
                              background: 'var(--ds-bg-sunken)',
                              borderColor: 'var(--ds-border)',
                            }}
                          >
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                              {log.previousValues !== null && (
                                <div>
                                  <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ds-fg-subtle)]">
                                    Valores anteriores
                                  </p>
                                  <pre className="overflow-x-auto rounded-lg border p-3 text-[11.5px] bg-red-50 border-red-100 text-red-800 dark:bg-red-900/20 dark:border-red-900/40 dark:text-red-300">
                                    {JSON.stringify(log.previousValues, null, 2)}
                                  </pre>
                                </div>
                              )}
                              {log.newValues !== null && (
                                <div>
                                  <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ds-fg-subtle)]">
                                    Valores nuevos
                                  </p>
                                  <pre className="overflow-x-auto rounded-lg border p-3 text-[11.5px] bg-emerald-50 border-emerald-100 text-emerald-800 dark:bg-emerald-900/20 dark:border-emerald-900/40 dark:text-emerald-300">
                                    {JSON.stringify(log.newValues, null, 2)}
                                  </pre>
                                </div>
                              )}
                              {log.previousValues === null && log.newValues === null && (
                                <p className="text-[12px] text-[var(--ds-fg-muted)]">Sin datos de cambio registrados.</p>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div
              className="flex items-center justify-between border-t px-4 py-3"
              style={{ borderColor: 'var(--ds-border)' }}
            >
              <span className="text-[12px] text-[var(--ds-fg-muted)]">Página {page}</span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={cursorStack.length === 0}
                  onClick={goPrev}
                  className="h-7 gap-1 text-[12px]"
                >
                  <ChevronLeft className="size-3.5" />
                  Anterior
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!nextCursor}
                  onClick={goNext}
                  className="h-7 gap-1 text-[12px]"
                >
                  Siguiente
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
